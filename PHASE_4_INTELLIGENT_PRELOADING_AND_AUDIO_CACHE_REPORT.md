# GRAND EXPO V28 — PHASE 4: INTELLIGENT PRELOADING & MULTI-LEVEL AUDIO CACHE REPORT

**Date:** 2026-12-01  
**Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`)  
**Status:** **PHASE 4 COMPLETE (INFRASTRUCTURE & REGRESSION PASS; BROWSER F5/3G/SOAK & HARDWARE GPU PENDING ACCEPTANCE GATE)**

---

## 1. Source Audit & Root Cause Analysis
1. **L1 RAM Cache (`npcWebAudioPlayer.ts`):** Previously bounded only by entry count (`28`), without PCM byte-budget tracking (`AudioBuffer.length × channels × 4`), without active/pinned buffer protection, and without a decode concurrency cap.
2. **In-Flight Download Dedup (`npcAudioFirstService.ts`):** Previously bound the underlying `fetch` `AbortSignal` directly to the first caller's signal — if a background preload aborted, a concurrent foreground consumer sharing the in-flight promise would also be aborted.
3. **Metadata Waterfall:** `useNpcConsultationSession` called `v28Api.getBoothAudio` directly without sharing a short-TTL metadata cache with predictive preloaders.
4. **Dual Voice Preloading:** Booth-focus preloading in `DynamicExhibitionPage.tsx` previously targeted only Piper/Supertonic chunks and did not schedule pre-generated Dual Voice MP3s via `predictiveResourceGovernor`.

---

## 2. Multi-Level Cache Architecture (Before -> After)
- **L1 — Decoded PCM RAM Cache (`npcWebAudioPlayer.ts`):**
  - Byte-based memory budget: **`48 MB`** desktop / **`24 MB`** on `deviceMemory <= 4 GB` (`MAX_DECODED_BUFFERS = 40`), using `estimateAudioBufferBytes(buf) = length * numberOfChannels * 4`.
  - Protects `this.activeSource?.buffer` and `pinnedHashes` from LRU eviction.
  - Priority-queued decode concurrency (`2` foreground / `1` background) + in-flight decode deduplication (`dedupedDecodes`).
- **L2 — IndexedDB Persistent Cache (`persistentAudioCache.ts`):**
  - Stores compressed MP3 (`audio/mpeg`), OGG, and WAV `ArrayBuffer`s (`virtual-expo-audio-cache-v1`, `wav_clips`, cap `120` entries / `24 MB`), validates magic bytes (`RIFF/WAVE`, `ID3`/`0xFF 0xE0`, `OggS`), handles `QuotaExceededError` / unavailable `indexedDB`, and never uses `localStorage` or Base64 JSON for audio binaries.
- **L3 — HTTP Cache (`v28Routes.ts` + `audioCacheService.ts`):**
  - Content-addressed `audioId`, `ETag: "${contentHash}-${total}-${mimeType}"`, `If-None-Match` -> `304 Not Modified`, `Cache-Control: public, max-age=31536000, immutable`, `Accept-Ranges: bytes`.
- **L0 — Ref-Counted In-Flight Dedup & Booth Metadata Cache (`npcAudioFirstService.ts`):**
  - `inFlight` tracks per-consumer `symbol` tokens; underlying `fetch` aborts **only** when `consumers.size === 0` (background cancel never aborts foreground!).
  - `getBoothAudioCached(boothId, voice)` caches booth audio packs (`60s` TTL, max `40` entries) to eliminate redundant `/booths/:id/audio` requests.

---

## 3. Predictive, Voice-Aware & Adaptive Scheduling (`predictiveAudioScheduler.ts` + `DynamicExhibitionPage.tsx`)
- **`DualVoicePreloadScheduler`** reuses `predictiveResourceGovernor` (zero duplicate governor, zero per-frame React state):
  - **Priority:** `P0` (User Intent) > `P1` (Focused Booth `welcome` + `company_intro`) > `P2` (Nearest 1 Adjacent Booth `welcome`) > `P3` (Next Narration) > `P4` (Background).
  - **Voice-Aware:** `onVoiceChanged(activeVoice)` cancels queued/in-flight `P2+` jobs for the old voice immediately.
  - **Adaptive:** Defers background jobs (`1200ms` single timer) when `user_moving`, `frame_spike_cooldown`, `foreground_active`, `tab_hidden`, `offline`, `save_data`, `slow_network_*`, `low_device_memory`, or `low_cpu_cores`. Never degrades 3D LOD/DPR/textures/shadows.

---

## 4. Audio & 3D Performance Benchmark Table

*(Local environment: `http://localhost:4000` + `http://127.0.0.1:4175/`, Chrome with `Microsoft Basic Render Driver`.)*

| Scenario | Before | After | Improvement | Target | Status |
|---|---|---|---|---|---|
| **Audio Payload Size (13.3s `V2_north`)** | `644,188 B` (WAV) | `80,157 B` (MP3 48k) | **8.0x (-87.6%)** | Compressed MP3 | **PASS** |
| **Cold Download + Decode + Schedule (`9.9s` MP3)** | Live synth `4.5–7.1s` | Median `267.0 ms` / P95 `477.8 ms` | **~17x faster** | P95 ≤ `1,000 ms` | **PASS** |
| **HTTP Cache Hit (`aud-7acc6444b0af`)** | `267.0 ms` | Median `131.55 ms` / P95 `254.9 ms` | **-50.7%** | — | **PASS** |
| **Decoded RAM Cache Hit (`AudioBuffer`)** | `133.9 ms` decode | Median `0.15 ms` / P95 `0.3 ms` | **~890x faster** | P95 ≤ `100 ms` | **PASS** |
| **IndexedDB Hit after F5** | Not measured | — | — | P95 ≤ `200 ms` | **BLOCKED** (`evaluate_script` timeout) |
| **Preloaded Voice Switch** | Not measured | — | — | P95 ≤ `200 ms` | **BLOCKED** (`evaluate_script` timeout) |
| **3G Network Throttling** | Not measured | — | — | — | **BLOCKED** (`evaluate_script` timeout) |
| **3D Hardware GPU (`Intel Iris Xe`)** | Not tested | — | — | ≤ 2% FPS delta | **NOT TESTED** (`Microsoft Basic Render Driver`) |
| **30-Min Mixed Soak Test** | Not tested | — | — | Zero unbounded leak | **NOT TESTED** |

---

## 5. Build & Full Regression Results
- `npm run typecheck`: **PASS (`TC=0`)**
- `npm run build -w BE`: **PASS (`BE=0`)**
- `npm run build -w FE`: **PASS (`FE=0`)**
- `npx vitest run --maxWorkers=2`: **71/71 test files PASS, 292/292 tests PASS** (`210.26s`), including [v28Phase4PreloadingAndCache.test.ts](file:///E:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/FE/src/__tests__/v28Phase4PreloadingAndCache.test.ts) (**5/5 PASS**).

---

## 6. Files Changed, Blockers & Rollback Strategy
- **Phase 4 Files Changed / Added:**
  - `FE/src/services/npcWebAudioPlayer.ts` (L1 byte-budgeted RAM cache, active/pinned protection, priority decode queue)
  - `FE/src/services/npcAudioFirstService.ts` (ref-counted consumer dedup, `getBoothAudioCached` metadata cache)
  - `FE/src/services/predictiveAudioScheduler.ts` (`DualVoicePreloadScheduler` with `PredictiveResourceGovernor`)
  - `FE/src/hooks/useNpcConsultationSession.ts` (`getBoothAudioCached` wiring)
  - `FE/src/pages/DynamicExhibitionPage.tsx` (P1/P2 booth-focus preload wiring under `dualVoiceStrictMode`)
  - `FE/src/__tests__/v28Phase4PreloadingAndCache.test.ts` (new, 5 tests)
- **Remaining Blockers:**
  1. Chrome `evaluate_script` permission timeout blocked live F5 IndexedDB, 3G throttling, and Walk+Rotate audio benchmarks.
  2. Hardware GPU (`Intel Iris Xe`) 3D A/B benchmark & 30-min soak test remain `NOT TESTED` in MCP browser.
- **Rollback Strategy:** `DualVoicePreloadScheduler` activates only when `globalVoiceManager.isDualVoiceStrictMode()` is `true`; leaving it `false` (default) preserves legacy preloading with zero impact.
