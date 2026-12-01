# PHASE 0 — FULL SOURCE AUDIT & PERFORMANCE BASELINE
**Project**: GRAND EXPO V28 — Dual Voice TTS & Zero-Wait Audio Experience  
**Audit Date**: 2026-12-01  
**Audit Mode**: Strictly Read-Only (0 source code files modified, 0 batch TTS jobs executed)

---

## 1. Repository, Environment & Hardware Snapshot

### 1.1. Git & Workspace State
- **Repository Root**: `/home/binhphan/Downloads/exhibition-v28-work`
- **Current Branch**: `main`
- **HEAD Commit**: `e35ea28` (`feat(v28): raise integrated-GPU DPR to 1.4 and archive approved V1/V2 Gemini 3.8 TTS voice samples`)
- **Uncommitted / Untracked Files Observed (untouched in Phase 0)**:
  - Modified: `BE/src/routes/v28Routes.ts`, `BE/src/services/v28/audioCacheService.ts`
  - Untracked: `BE/src/services/v28/tts/regionalVoicePresets.ts` (0 bytes), `BE/data/`, `FE/public/tts-test*.wav`, `FE/public/tts-test.html`, `FE/public/tts-tests/V3..V7.wav`, `FE/public/tts-tests/v3..v7/`
  - *Note*: Because `BE/src/routes/v28Routes.ts` currently has an uncommitted import of the empty `regionalVoicePresets.ts`, `tsx watch` dev server failed to reload on port `4000`. Phase 0 baseline benchmarks therefore ran against the clean compiled production artifacts `BE/dist/server.js` + `FE/dist` without altering any source files.

### 1.2. Hardware & Runtime
- **OS**: Linux `7.0.0-43-generic` (Ubuntu, x86_64)
- **CPU / RAM**: `16` logical cores, `14 GiB` RAM (`7.1 GiB` available)
- **GPU**: `Intel Corporation Alder Lake-S GT1 [UHD Graphics 730]` (headless Chrome benchmark ran on ANGLE/SwiftShader Vulkan software renderer; auto-classified as `graphicsTier: "performance"`, `dpr: 1`)
- **Node.js**: `v22.23.2` (native `node:sqlite`)
- **Browser**: `Google Chrome 151.0.7922.137`

### 1.3. Backend, Database & Storage Configuration (Secrets Redacted)
- **Active Exhibition**: `ver-d10c615861` (*Con Đường Nông Sản* — `23` occupied booths, `3` zones, `3` clusters, `132` products)
- **Database**: SQLite `BE/data/expo_v28_dev.db` (`audio_assets`, `audio_entity_configs`, `audio_batch_jobs`, `audio_voice_approvals`)
- **Audio Storage**: Local disk `BE/data/v28_audio/` (`601` files, `BE/data` total `79 MB`)
- **TTS Priority (`BE/.env`)**: `TTS_PROVIDER_PRIORITY=gemini,vbee,edge`
  - `TTS_GEMINI_ENABLED=true`, `GEMINI_API_KEY` present (verified live HTTP 200), `V28_GEMINI_TTS_MODEL=gemini-3.8-flash-tts`, `V28_GEMINI_TTS_VOICE=Aoede`, `V28_GEMINI_TTS_API_MODE=interactions`, `TTS_BATCH_CONCURRENCY=4`
  - `TTS_EDGE_UNOFFICIAL_ENABLED=true`, `TTS_FPT_ENABLED=false`

### 1.4. Verified User-Approved Dual Voice Configurations
Both voices were generated, listened to, and approved by the user using **the same provider voice ID (`Aoede`)** on **`gemini-3.8-flash-tts`** (`interactions` API + `speech_metadata`), differentiated by **style instructions**:

| Logical ID | Role | Provider / Model | API Mode | Provider Voice ID | Reference Archive | Acceptance Status |
|---|---|---|---|---|---|---|
| `vi-north` (**Default**) | Voice 2 — Miền Bắc (Hà Nội) | Google Gemini / `gemini-3.8-flash-tts` | `interactions` (`speech_metadata`) | `Aoede` | `FE/public/tts-tests/V2.wav` & `FE/public/tts-tests/v2/config.json` | Approved by user |
| `vi-south` (Alternative) | Voice 1 — Miền Nam | Google Gemini / `gemini-3.8-flash-tts` | `interactions` (`speech_metadata`) | `Aoede` | `FE/public/tts-tests/V1.wav` & `FE/public/tts-tests/v1/config.json` | Approved by user |

> **Critical Architectural Finding**: Voice 1 (`vi-south`) and Voice 2 (`vi-north`) share the **exact same `provider` (`gemini`), `modelId` (`gemini-3.8-flash-tts`), and `voiceId` (`Aoede`)**. Therefore, **every cache key, storage identity, and voice signature MUST include `logicalVoiceId` + `styleHash`**, otherwise Northern and Southern audio will collide.

---

## 2. Current Architecture & Complete Audio Entry-Point Audit

### 2.1. All Audio / TTS / NPC Entry Points Discovered

| Entry Point | File | Current Audio Mechanism | Supports Dual Voice? | Risk / Finding |
|---|---|---|---|---|
| **Booth Sales Consultant NPC** (welcome, company_intro, slot_01..06, closing) | `FE/src/hooks/useNpcConsultationSession.ts`, `FE/src/scene/SalesAssistantNpc.tsx` | Audio-First via `GET /api/v28/booths/:id/audio` → `NpcAudioFirstService` → `NpcWebAudioPlayer` (with 2s race to `DIRECT_TTS` Piper/Supertonic) | **No** | `21/23` booths fail `voiceReadiness` today and lock into `DIRECT_TTS` |
| **Product Narration** (click product in booth) | `FE/src/hooks/useNpcConsultationSession.ts` (`startProductConsultation`) | Same pipeline via `v28AudioApi.resolveAudioFirst` / `trySynthesizeViaBackendHybrid` | **No** | No `voiceRegion` / `logicalVoiceId` parameter |
| **Welcome Guide / Onboarding Narration** | `FE/src/components/v28/OnboardingOverlay.tsx` (lines 114–143), `FE/src/scene/v28/WelcomeGuideNpc3D.tsx` | **Calls `piperBrowserTts.synthesizeNormalizedChunk()` directly + creates its own `new Audio(url)`** | **No** | **Bypasses Audio-First, bypasses `NpcWebAudioPlayer`, uses Piper instead of Google Dual Voice** |
| **NPC Chat Modal** | `FE/src/components/v28/V28NpcChatModal.tsx` | Text-only Q&A (no TTS audio playback currently) | N/A | Confirm whether chat remains text-only |
| **Admin Audio Management** | `FE/src/components/adminV28/AudioManagementPanel.tsx` | 3-step approval + batch generation via `V28AudioBatchManager` | Partial (single voice only) | Does not yet manage `vi-north` + `vi-south` variants together |

### 2.2. Existing Reusable Components (Do Not Rewrite)
- **`NpcWebAudioPlayer`** (`FE/src/services/npcWebAudioPlayer.ts`): Single shared `AudioContext`, `GainNode`, passive `AnalyserNode`, synchronous `unlockFromUserGesture()`, bounded LRU `decodedCache` (`28` `AudioBuffer`s), `inFlightDecodes` dedupe, exact `getCurrentOffsetSec()` pause/resume.
- **`HybridPlaybackCoordinator` & `BoothVoiceLockManager`** (`FE/src/services/hybridPlaybackController.ts`): Enforces **ONE BOOTH — ONE VOICE** per session with strict generation/session token cancellation.
- **`PersistentAudioCache`** (`FE/src/services/persistentAudioCache.ts`): IndexedDB persistent store (`virtual-expo-audio-cache-v1`, `120` entries, `24 MB` cap, LRU eviction, private-browsing safe) — **currently wired ONLY to Piper (`npcHybridTtsEngine`), NOT to `NpcAudioFirstService`**.
- **`PredictiveResourceGovernor`** (`FE/src/services/predictiveAudioScheduler.ts`): Already receives live 3D frame deltas from `DynamicExhibitionScene.tsx:664` and throttles background work under FPS spikes or avatar movement.
- **`V28AudioCacheService` & `V28AudioBatchManager`** (`BE/src/services/v28/audioCacheService.ts`, `audioBatchManager.ts`): Existing SQLite metadata + local/tiered storage adapter + HTTP byte-range streaming (`/api/v28/audio/:audioId/stream`) + resumable batch jobs.
- **`GeminiTtsProvider`** (`BE/src/services/v28/tts/providers/geminiTtsProvider.ts`): Already supports `gemini-3.8-flash-tts` + `interactions` API + `annotations: [{ type: 'speech_metadata', style }]`!

---

## 3. Actual End-to-End Audio Flow (Current)

```text
[User Click NPC / Product] (Main Thread)
  └─> NpcWebAudioPlayer.unlockFromUserGesture()          [Main Thread, ~0ms]
  └─> HybridPlaybackCoordinator.start() (2,000ms timer)  [Main Thread]
        ├─> GET /api/v28/booths/:id/audio                [Network + BE SQLite + fs.exists, ~58ms]
        │     ├─ If voiceReadiness.ready === false (21/23 booths today!)
        │     │    └─> lockBoothToDirectTts() -> falls back to Piper WASM Worker!
        │     └─ If voiceReadiness.ready === true (2/23 booths today)
        │          └─> NpcAudioFirstService.fetchAudioBlobFromUrl()
        │                ├─ L1 RAM Blob Cache hit? (24 entries, lost on F5!)
        │                └─ Miss -> GET /api/v28/audio/:audioId/stream [Network + BE fs.createReadStream, ~161ms]
        │                      └─> AudioContext.decodeAudioData()      [Off-main-thread decode, ~57ms]
        │                            └─> AudioBufferSourceNode.start(0) [OS Audio Thread, ~0.1ms]
        └─> Next-step prefetch (1 clip ahead during playback)
```

### Current `audio_assets` Database Coverage (`BE/data/expo_v28_dev.db`)
- **Total active occupied booths**: `23`
- **`voiceReadiness.ready === true`**: **`2 / 23` (`8.7%`)** (currently Edge `vi-VN-HoaiMyNeural`, NOT Google `Aoede` V2/V1!)
- **Not ready breakdown**: `18` booths `missing_or_fallback`, `3` booths `mixed_voice_signatures`
- **Google `gemini-3.8-flash-tts` (`Aoede`) coverage**:
  - `vi-north` (V2): **`0 / 23` booths**, **`0 / 132` products**
  - `vi-south` (V1): **`0 / 23` booths**, **`0 / 132` products**
- **Legacy rows in DB**: `108` ready Edge MP3s, `145` ready `local-fallback` chimes, `156` failed historical Gemini rows (`Kore` from expired key), `12` ready Gemini `Kore`/`Aoede`/`Puck` rows.

---

## 4. Production-Like Baseline Benchmark (Real Chrome 151)

### 4.1. Test Environment & Measurement Methodology
- **Build**: Production minified `FE/dist` served locally with `Cache-Control: immutable` for static assets, proxied to compiled `BE/dist/server.js` (same-machine local loopback).
- **Viewport**: `1366×768` | **Browser**: Google Chrome `151.0.7922.137` | **WebGL**: ANGLE SwiftShader Vulkan (`graphicsTier: "performance"`, `dpr: 1`).
- **Audio Start Measurement Method**: Instrumented exact stages inside the page: `fetch(/booths/:id/audio)` (`lookupMs`) + `fetch(audioUrl)` (`ttfbMs` & `downloadMs`) + `AudioContext.decodeAudioData()` (`decodeMs`) + `AudioBufferSourceNode.start(0)` (`schedMs`).
  - *Known proxy limitation / error bound*: `AudioBufferSourceNode.start(0)` marks audio graph scheduling on the Web Audio render thread; actual hardware DAC output adds ~`10–35ms` (`ctx.outputLatency` / OS audio buffer), which is constant across Before and After comparisons.

### 4.2. Measured Baseline Metrics (10 Iterations)

| Metric / Scenario | Sample Count | Median | P95 | P99 | Max | Notes |
|---|---:|---:|---:|---:|---:|---|
| **First Page Load (`DOMContentLoaded`)** | 1 | 49 ms | — | — | 49 ms | Production `FE/dist` |
| **World Ready Time (cold)** | 1 | 774 ms | — | — | 774 ms | `126` reqs, `1,166 KB` |
| **World Ready Time (after F5 reload)** | 1 | 739 ms | — | — | 739 ms | HTTP cache warm |
| **AudioContext Resume** | 1 | 0.0 ms | — | — | 0.0 ms | Unlocked on gesture |
| **NPC Cold Audio-First Total** *(lookup + dl + decode + start)* | **10** | **274.9 ms** | **280.4 ms** | 280.4 ms | 280.4 ms | Avg clip `69.3 KB` (Edge MP3) |
| ↳ `lookupMs` (`/booths/:id/audio`) | 10 | 57.8 ms | 58.6 ms | 58.6 ms | 58.6 ms | Serial HTTP round-trip |
| ↳ `ttfbMs` (`/audio/:id/stream`) | 10 | 56.8 ms | 60.5 ms | 60.5 ms | 60.5 ms | Local loopback |
| ↳ `downloadMs` | 10 | 160.8 ms | 164.7 ms | 164.7 ms | 164.7 ms | **Would be ~9× slower for raw 640KB WAV on 4G** |
| ↳ `decodeMs` (`decodeAudioData`) | 10 | 57.2 ms | 59.0 ms | 59.0 ms | 59.0 ms | Off-main-thread |
| ↳ `schedMs` (`source.start(0)`) | 10 | 0.1 ms | 0.2 ms | 0.2 ms | 0.2 ms | Instant |
| **NPC Warm L1 Decoded RAM Replay** | **10** | **0.0 ms** | **0.1 ms** | 0.1 ms | 0.1 ms | Target `≤ 100ms` easily met when pre-decoded |
| **Product Cold Download + Decode** | 4 | 219.9 ms | 224.0 ms | 224.0 ms | 224.0 ms | Existing Edge MP3 clips |
| **Product Warm L1 Decoded RAM** | 4 | 0.1 ms | 0.1 ms | 0.1 ms | 0.1 ms | Instant |
| **3D Idle (Spawn)** | 1 | 19 FPS | 53.7 ms | — | — | `281` drawCalls, `199,325` tris, `31.9 MB` heap |
| **3D Walk + Camera Rotate (5s)** | 144 frames | **25.4 FPS** (33.4 ms) | **50.1 ms** | **66.7 ms** | 66.8 ms | `9` long tasks (max `66ms`), `27.8 MB` heap |
| **Console Errors / Rejections** | — | 1 / 0 | — | — | — | 1× `404 Not Found`, 0 unhandled rejections |

---

## 5. Verified Root Causes (Evidence-Backed)

1. **Root Cause #1 — Dual Voice Pre-generated Coverage Is 0% (`2/23` booths ready overall, `0/23` on approved Google `Aoede` V2/V1)**:
   - *Evidence*: Live query of all `23` occupied booths returned `voiceReadinessReadyBooths: 2` (`18` `missing_or_fallback`, `3` `mixed_voice_signatures`), and `0` booths have `vi-north` or `vi-south` `gemini-3.8-flash-tts` clips.
2. **Root Cause #2 — Raw Gemini WAV Size (~640 KB/clip) vs Compressed MP3 (~65 KB/clip)**:
   - *Evidence*: `V1.wav` is `657 KB` (`14.0s`), `V2.wav` is `629 KB` (`13.4s`) — **9.3× larger** than the `69.3 KB` MP3 baseline. Serving uncompressed WAV over 4G (~10 Mbps) adds ~`500–1,200ms` download latency per clip and ~`200 MB` disk footprint for 310 dual-voice clips.
3. **Root Cause #3 — No L2 Persistent Cache (IndexedDB) for Audio-First Clips**:
   - *Evidence*: `FE/src/services/npcAudioFirstService.ts` only caches `24` blobs in RAM (`blobCache`). `PersistentAudioCache` (IndexedDB) is only wired to Piper (`npcHybridTtsEngine.ts`) and validates only RIFF WAV headers — so every F5 reload re-downloads audio from the server.
4. **Root Cause #4 — No Proximity / Focus Preload for Audio-First Clips**:
   - *Evidence*: `GET /booths/:id/audio` (`58ms`) + download (`161ms`) + decode (`57ms`) = **`275ms` serial waterfall** happens *after* user clicks NPC, instead of pre-fetching + pre-decoding `welcome` when the user focuses or enters Ring 0 of a booth.
5. **Root Cause #5 — `OnboardingOverlay.tsx` Bypasses Audio-First & Shared `NpcWebAudioPlayer`**:
   - *Evidence*: Lines `123–133` directly call `piperBrowserTts` and construct a separate `new Audio(url)`, preventing Welcome/Onboarding narration from using Google Dual Voice and risking concurrent audio overlap.
6. **Root Cause #6 — Cache Keys & Voice Signatures Lack `logicalVoiceId` (`vi-north` / `vi-south`)**:
   - *Evidence*: `V1` and `V2` share `provider=gemini`, `model=gemini-3.8-flash-tts`, `voiceId=Aoede`. Without `logicalVoiceId` + `styleHash` in DB slot/hash keys, `NpcAudioFirstService`, and `NpcWebAudioPlayer.decodedCache`, switching between North and South will collide.
7. **Root Cause #7 — Unverified Hypotheses (To Measure in Phase 2/4)**:
   - Exact MP3 (48/64 kbps) vs Opus vs WAV decode latency & Vietnamese tone fidelity on Chrome desktop/mobile (will benchmark in Phase 2.6 before choosing format).
   - Real physical mobile device latency & memory pressure (not tested in Phase 0; headless desktop Chrome only).

---

## 6. Risks & Minimal Proposed Architecture (No Rewrite)

### Key Risks
- **Uncommitted BE edits**: `BE/src/routes/v28Routes.ts`, `BE/src/services/v28/audioCacheService.ts`, and empty `regionalVoicePresets.ts` must be cleanly resolved at the start of Phase 1 without losing any user intent.
- **No silent fallback rule**: When a Google Dual Voice clip is missing or fails, we must **NOT** silently fall back to Piper (`DIRECT_TTS`) or the opposite region; show a clean non-blocking error + retry state instead.
- **Google API Quota / Cost**: Generating 2 variants (`vi-north` + `vi-south`) × (`23` booths × 3 slots + `132` products + welcome guide steps ≈ `205` texts) = **~`410` Google Gemini TTS requests** (~`45–55 MB` compressed MP3 vs ~`260 MB` uncompressed WAV). **Requires explicit user approval before running batch in Phase 2.**

### Minimal Upgrade Plan (Reusing Existing Modules)
- **Phase 1**: Centralize `vi-north` (V2, default) & `vi-south` (V1) in `BE/src/services/v28/tts/regionalVoicePresets.ts` (single source of truth), verify exact reproduction via `gemini-3.8-flash-tts` (`interactions` + `speech_metadata`), preserve old audio untouched.
- **Phase 2**: Content-addressed dual-variant storage (`SHA-256(canonicalText + logicalVoiceId + provider + model + voiceId + styleHash + format)`), benchmark WAV vs MP3 64kbps mono (via `ffmpeg-static` if approved), `Cache-Control: public, max-age=31536000, immutable`, incremental batch generation (after user approval of exact count/size).
- **Phase 3**: Extend `useNpcConsultationSession` + lightweight Global Voice Preference store (`grand-expo.voice-preference.v1` in `localStorage`, default `vi-north`, strict session token cancellation on switch, NO Socket.IO broadcast).
- **Phase 4**: Wire `PersistentAudioCache` (IndexedDB, supporting both WAV & MP3) into `NpcAudioFirstService` (L2), keep `NpcWebAudioPlayer.decodedCache` (L1 with byte budget), add `PredictiveResourceGovernor`-gated Ring 0 / Focus proximity preloading (`Priority 0 > 1 > 2 > 3`).
- **Phase 5**: Add compact **`Miền Bắc | Miền Nam`** pill toggle in `DynamicWorldHud` Booth Focus bar (Desktop & Mobile) and unify `OnboardingOverlay.tsx` onto the Global Voice Manager + `NpcWebAudioPlayer`.
- **Phase 6 & 7**: 10-iteration Before/After benchmark on identical `FE/dist` + `BE/dist` setup, full automated test suite, Desktop + Mobile QA, 30-minute soak test, and `FINAL_DUAL_VOICE_TTS_IMPLEMENTATION_REPORT.md`.

### Missing / Confirmation Items Before Phase 1
1. **Confirm uncommitted BE files**: May I overwrite the currently empty `BE/src/services/v28/tts/regionalVoicePresets.ts` and cleanly apply Phase 1 changes on `BE/src/services/v28/audioCacheService.ts` & `BE/src/routes/v28Routes.ts`?
2. **Confirm `V28NpcChatModal` (dynamic AI Q&A)**: Should chat remain text-only, or also speak dynamically?
3. **Confirm audio compression tool**: May we benchmark WAV vs MP3 (`64 kbps` mono via `ffmpeg-static` in `BE`) in Phase 2.6 to cut audio payload by ~9×?

---
**PHASE 0 COMPLETE — STOPPED FOR USER REVIEW & APPROVAL BEFORE PHASE 1.**
