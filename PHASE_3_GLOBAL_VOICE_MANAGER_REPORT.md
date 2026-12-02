# GRAND EXPO V28 — PHASE 3: GLOBAL VOICE MANAGER & QUOTA PROTECTION REPORT

**Date:** 2026-12-01  
**Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`)  
**Status:** **PHASE 3 COMPLETE — STOPPED FOR USER REVIEW & PHASE 4 APPROVAL** (No 141-clip batch, no Google retries, no billing, no commit/push/deploy).

---

## 1. Task 0 — Google Quota Protection
- **Root Cause of Pilot Call #6 `429 quota_exhausted`:** `gemini-3.8-flash-tts` on the current Free Tier `GEMINI_API_KEY` hit Google's `429` quota limit after 5 consecutive requests (~25–30s window).
- **Enhancement (`BE/src/services/v28/tts/providers/geminiTtsProvider.ts`):**
  - HTTP `429` handler now parses `Retry-After` headers and structured JSON `error.details` (`RetryInfo.retryDelay`, `QuotaFailure.violations` `quotaId`/`quotaMetric`), distinguishing RPM vs RPD/TPM/project quota in `TtsProviderError.message` (redacted of secrets).
  - Keeps `retryable: false` when `quota_exhausted` (`perday|daily|quota|exhausted|billing`), preventing infinite retries.
  - Zero extra Google API calls were made; all 5 pilot clips remain preserved.

---

## 2. Task 1 — Source Audit (Before -> After)
- **Before:** Voice identity was split across `BoothPlaybackLockManager` and BE `audioCacheService`; `v28Api.getBoothAudio` / `getProductConsultation` / `resolveAudioFirst` had no `?voice=` parameter; `useNpcConsultationSession` had no global voice preference, live voice-switch cancellation, or strict Dual Voice missing-audio guard.
- **After:**
  - Single shared `globalVoiceManager` (`FE/src/services/globalVoiceManager.ts`) manages `selectedVoice`, `playbackState`, `activeNpcId`, `activeBoothId`, `activeNarrationKey`, `generationToken`, `audioIdentity`, `lastError`, and `dualVoiceStrictMode`.
  - Single shared `AudioContext` + `npcWebAudioPlayer` reused across all NPCs (zero per-NPC `AudioContext` creation).
  - Selective subscription via `useGlobalVoiceSnapshot()` (`useSyncExternalStore`) ensures `DynamicExhibitionScene` / `<Canvas>` never re-render on voice preference changes.

---

## 3. Tasks 2–7 — Global Voice Manager Architecture & Guarantees
- **Preference Persistence (`grand-expo.voice-preference.v1`):**
  - Defaults to `'vi-north'` (`V2`, `Aoede`, `gemini-3.8-flash-tts`, `isDefault: true`); `'vi-south'` (`V1`, `Aoede`).
  - Persists in `localStorage` with automatic in-memory fallback when `localStorage` is unavailable/throws (`SecurityError` / `QuotaExceededError`). Invalid stored values fall back to `'vi-north'`.
  - Never synced via Socket.IO or written to shared DB; each browser/visitor session is independent.
- **Playback State Machine:** `IDLE | LOADING | READY | PLAYING | PAUSED | SWITCHING | STOPPING | ERROR`.
- **Live Voice Switching & Cancellation:**
  - If `IDLE`: updates preference only (does not auto-play).
  - If `LOADING | READY | PLAYING | PAUSED | SWITCHING`: aborts in-flight `AbortController`, increments monotonic `generationToken`, stops active audio (`cleanupActiveAudio`), resets booth voice lock (`lockManager.resetBooth`), and replays the active booth/product narration from step 0 in the new `logicalVoiceId`.
  - Rapid switching (`vi-north -> vi-south -> vi-north`) invalidates intermediate tokens so stale callbacks cannot overwrite or overlap.
- **Missing Audio & Legacy Compatibility:**
  - When `dualVoiceStrictMode` is enabled, missing/corrupt/network/decode failures transition cleanly to `ERROR` while preserving user preference — **never** falling back to the opposite regional voice, Piper, Edge, or runtime Google synthesis.
  - Legacy production mode (`dualVoiceStrictMode: false` by default) remains 100% intact.
  - `hasValidAudioMagic` in `npcAudioFirstService.ts` rejects HTML/JSON (`<`/`{`) responses and enforces `RIFF`/`ID3`/`OggS` magic bytes for real audio payloads (`>= 1024 B`).

---

## 4. Tasks 8–10 — QA, Audio Benchmark & RC2 Hardware Status
- **Unit & Integration Coverage (`v28Phase3GlobalVoiceManager.test.ts`):** Verified default `vi-north`, `localStorage` persistence, invalid preference fallback, `SecurityError` in-memory fallback, independent visitor sessions, `IDLE` no-autoplay, rapid-switch cancellation & stale token rejection, `BoothPlaybackLockManager` reset & isolation, and strict missing-audio `ERROR` state.
- **Browser Audio Benchmark (from Phase 2 live run):** Cold MP3 48k TTFA Median `267.0 ms` (P95 `477.8 ms` ≤ `1,000 ms`); HTTP Cache Hit Median `131.55 ms`; Decoded RAM Hit Median `0.15 ms` (P95 `0.3 ms` ≤ `100 ms`).
- **Blocked / Not Tested Items (kept in Deployment Acceptance Gate):**
  - IndexedDB hit after F5, 3G throttling, and Walk+Rotate audio playback remained blocked by `chrome_devtools/evaluate_script` permission timeout.
  - Hardware GPU (`Intel Iris Xe`) & 30-min soak test: **NOT TESTED** (Chrome DevTools MCP uses `Microsoft Basic Render Driver`).

---

## 5. Task 11 — Build & Full Regression Results
- `npm run typecheck`: **PASS (`TC=0`)**
- `npm run build -w BE`: **PASS (`BE=0`)**
- `npm run build -w FE`: **PASS (`FE=0`)**
- `npx vitest run --maxWorkers=2`: **70/70 test files PASS, 287/287 tests PASS** (`70.24s`), including `v28Phase3GlobalVoiceManager.test.ts` (5/5).

---

## 6. Remaining Coverage & Files Changed
- **Remaining Audio Coverage (Local Dev DB `ver-9e7fbcfaca`):** `5` ready pilot clips (`welcome` North/South, `booth-aether-tech` North/South, `prod-aether-hub-x1` North); `141` clips remaining (including `prod-aether-hub-x1` `vi-south`).
- **Phase 3 Files Changed / Added:**
  - `BE/src/services/v28/tts/providers/geminiTtsProvider.ts` (429 `Retry-After` + `QuotaFailure` parsing)
  - `BE/src/routes/v28Routes.ts` (`?voice=` on `/booths/:id/products/:productId/consultation` & `/audio/resolve-first`)
  - `FE/src/services/globalVoiceManager.ts` (new)
  - `FE/src/services/v28Api.ts` (`voice` param on `getBoothAudio`, `getProductConsultation`, `resolveAudioFirst`)
  - `FE/src/services/npcAudioFirstService.ts` (`hasValidAudioMagic` + `logicalVoiceId` pass-through)
  - `FE/src/hooks/useNpcConsultationSession.ts` (`globalVoiceManager` wiring, live switch replay, strict missing-audio guard)
  - `FE/src/__tests__/v28Phase3GlobalVoiceManager.test.ts` (new, 5 tests)
- **Rollback Strategy:** All Phase 3 changes are additive/gated behind `dualVoiceStrictMode` (default `false`); reverting `useNpcConsultationSession.ts` or leaving `dualVoiceStrictMode=false` restores legacy behavior immediately.
