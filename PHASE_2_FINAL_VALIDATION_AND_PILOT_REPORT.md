# GRAND EXPO V28 — PHASE 2 FINAL VALIDATION & PILOT BATCH REPORT

**Date:** 2026-12-01  
**Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`, uncommitted Phase 1 + Phase 1.5 + Phase 2 changes)  
**Status:** **READY FOR USER LISTENING REVIEW & PILOT APPROVAL** (No Google TTS batch or 6-audio pilot executed yet; no commit/push/deploy).

---

## 1. Task 1 — Baseline Protection
- `E:\Lập trình\MatBaoWS\exhibition_backup` (`9a0abe8`) was **not modified**.
- All RC2 Phase 1.5, Dual Voice Phase 1, and Phase 2 changes remain intact in `E:\Lập trình\MatBaoWS\exhibition-github`.

---

## 2. Task 2 — Dual Voice Compression Validation (V1 Miền Nam & V2 Miền Bắc)

Benchmarked against real Gemini 3.8 Flash TTS Aoede WAV samples in `FE/public/tts-tests/` (`V1.wav`, `V2.wav`, `v1/welcome.wav`, `v1/product.wav`, `v1/closing.wav`) using `ffmpeg-static@5.3.0` (`libmp3lame`, mono, `24000 Hz`):

| Sample | WAV (384 kbps) | MP3 48 kbps mono | MP3 64 kbps mono | MP3 96 kbps mono |
|---|---:|---:|---:|---:|
| **`V2_north` (`V2.wav`, 13.26s)** | `644,188 B` (max `-1.9 dB`) | **`80,157 B` (`8.0x`, 101ms)** (max `-2.2 dB`) | `106,797 B` (`6.0x`, 103.2ms) (max `-2.2 dB`) | `160,173 B` (`4.0x`, 96.1ms) (max `-2.3 dB`) |
| **`V1_south` (`V1.wav`, 13.85s)** | `672,508 B` (max `-1.0 dB`) | **`83,757 B` (`8.0x`, 110.5ms)** (max `-1.2 dB`) | `111,597 B` (`6.0x`, 98.9ms) (max `-1.6 dB`) | `167,373 B` (`4.0x`, 97.2ms) (max `-1.5 dB`) |
| **`V1_welcome` (`9.20s`)** | `449,308 B` (max `-1.4 dB`) | **`55,821 B` (`8.0x`, 80.8ms)** (max `-1.7 dB`) | `74,349 B` (`6.0x`, 83.0ms) (max `-1.8 dB`) | `111,501 B` (`4.0x`, 111.8ms) (max `-1.9 dB`) |
| **`V1_closing` (`12.27s`)** | `596,668 B` (max `-1.8 dB`) | **`74,253 B` (`8.0x`, 131.3ms)** (max `-2.1 dB`) | `98,925 B` (`6.0x`, 159.9ms) (max `-2.2 dB`) | `148,365 B` (`4.0x`, 131.3ms) (max `-2.0 dB`) |

- **Clipping / Distortion / Truncation:** Zero clipping (`max_volume` `-1.2 dB` to `-2.3 dB` across all bitrates). Container duration `+0.06s` to `+0.07s` from MP3 frame padding (no truncated speech). Pitch, speed, and style untouched.
- **Local-Only Listening QA Page (NOT in production FE):**
  - URL: `http://127.0.0.1:4176/` (served from `scratch/phase2_listening_qa/index.html`, verified HTTP 200/206 across WAV, MP3 48k, MP3 64k, MP3 96k).
- **Codec Recommendation:** **MP3 48 kbps mono (24 kHz)** as storage default (**8.0x / -87.5% reduction**, universal browser + iOS Safari support), pending your listening sign-off (or **MP3 64 kbps mono** if you prefer extra headroom at 6.0x reduction).

---

## 3. Task 3 — Cache Correctness Audit & Fixes Applied

Audited and hardened the end-to-end cache pipeline:
1. **Hash & URL Isolation by Codec/Pipeline Version (`audioCacheService.ts`):** `computeAudioContentHash` in `synthesizeRealtimeCached` now includes `pipelineVersion: params.pipelineVersion || 'p2-' + resolveConfiguredStorageCodec()`, alongside `logicalVoiceId`, `styleHash`, `voiceId`, `modelId`, `speed`, and `style`. Changing any of these generates a new `contentHash` -> new `audioId` -> new `audioUrl`.
2. **FFmpeg Fallback Safety (`audioCacheService.ts`):** When `TTS_STORAGE_CODEC != 'wav'` and FFmpeg falls back to WAV (`transcoded.compressed === false`), the asset is stored with `mime_type = 'audio/wav'`, `.wav` extension, and `config_version = '${cfg.configVersion}-wav-fallback'` — never stored as WAV under MP3 metadata or marked as compressed MP3.
3. **ETag & Immutable Public Caching (`v28Routes.ts`):** `GET /api/v28/audio/:audioId/stream` sets `ETag: "${audioId}-${total}-${source.mimeType}"`, handles `If-None-Match` -> `304 Not Modified`, and uses `Cache-Control: public, max-age=31536000, immutable` strictly on public exhibition audio streams.
4. **Dual Voice Lock Isolation (`useNpcConsultationSession.ts`):** `buildAudioVoiceSignature` now includes `logicalVoiceId` so `vi-north` and `vi-south` (both `gemini` / `gemini-3.8-flash-tts` / `Aoede`) never collide in `lockManager`.
5. **IndexedDB Validation & Quota (`persistentAudioCache.ts`):** `isValidStoredAudio` enforces RIFF/WAVE for WAV, `ID3` or MPEG frame sync (`0xFF 0xE0`) for MP3, and `OggS` for OGG, alongside bounded LRU eviction (`120` entries / `24 MB` cap).

---

## 4. Task 4 — Audio Coverage Reconciliation

Verified directly against `BE/data/expo_v28_dev.db` (read-only):
- **Active Exhibition Version:** `ver-9e7fbcfaca` (`status: 'published'`, `version_number: 1`), `0` draft versions.
- **Reconciling Phase 0 (`23 booths / 132 products`) vs Local Dev DB (`20 booths / 12 products`):**
  - Local `expo_v28_dev.db` contains the seeded baseline: **20** active booths (all 20 in `ver-9e7fbcfaca`), **12** active products (all 12 assigned to `exhibition_version_booth_slots`), `0` draft booths, `0` unassigned inventory products, `0` `booth_faqs`.
  - Phase 0's `23 booths / 132 products` reflected the larger **production/Neon PostgreSQL dataset** (where 23 booths + 132 products existed).

### Coverage Matrix (Local Dev DB `ver-9e7fbcfaca`)
| Entity Type | Count | Slots / Voice | `vi-north` (V2) | `vi-south` (V1) | Notes |
|---|---:|---:|---:|---:|---|
| **Welcome NPC** | 1 | `welcome` | 1 | 1 | Welcome Plaza greeting |
| **Published Booths** | 20 | `welcome`, `company_intro`, `closing` | 60 | 60 | 3 slots × 20 booths |
| **Assigned Products** | 12 | `intro` | 12 | 12 | Only assigned products (`0` unassigned) |
| **Onboarding / FAQ** | 0 | — | 0 | 0 | `booth_faqs = 0`; onboarding uses static UI/Piper |
| **Total (Local DB)** | **33** | — | **73** | **73** | **146 total clips** |

*(Note: On Production Neon DB with 23 booths & 132 products, total would be up to `1 + 23×3 + 132 = 202` clips/voice = `404` total if all 132 products are assigned to published booths.)*

---

## 5. Task 5 — Google API Quota & Cost Validation
- **Model & Endpoint:** `gemini-3.8-flash-tts` via `POST https://generativelanguage.googleapis.com/v1beta/interactions` (when `GEMINI_API_MODE=interactions`) or `:generateContent` (`geminiTtsProvider.ts`).
- **Request Count:** `146` clips ≠ strictly `146` requests:
  - Cache hits (`content_hash` match, including reused 6 pilot clips) = **0 API requests**.
  - Transient retries (`maxTransientRetries = 2` in `V28AudioBatchManager`) = up to **3 requests** per failed clip on 429/5xx.
- **Quota & Rate Limit:** Exact per-account RPM/RPD is visible only in Google AI Studio / Cloud Console (cannot be queried offline without calling the API). Recommended safe batch concurrency: **`concurrency = 1` or `2`** with retry backoff (`1s`, `2s`) and pause-on-fatal-error (`401/403/budget_exceeded`).
- **Resume & Dedup:** `V28AudioBatchManager` skips `ready` (`needs_update = 0`) and `RECORDED`/`uploaded` items, and `synthesizeRealtimeCached` deduplicates by `content_hash` + `inFlight` map.

---

## 6. Task 6 — Prepared 6-Audio Pilot Batch Plan (Pending Approval)

| # | Entity | ID / SlotKey | `vi-north` (V2, Default) | `vi-south` (V1) |
|---|---|---|---|---|
| 1–2 | **Welcome NPC** | `welcome` / `welcome` | `gemini-3.8-flash-tts` / `Aoede` / V2 | `gemini-3.8-flash-tts` / `Aoede` / V1 |
| 3–4 | **Published Booth** | `booth-aether-tech` (`Aether Tech Lab`) / `welcome` | `gemini-3.8-flash-tts` / `Aoede` / V2 | `gemini-3.8-flash-tts` / `Aoede` / V1 |
| 5–6 | **Assigned Product** | `prod-aether-hub-x1` (`Trạm Cảm Biến Môi Trường AetherSense X1`) / `intro` | `gemini-3.8-flash-tts` / `Aoede` / V2 | `gemini-3.8-flash-tts` / `Aoede` / V1 |

*(All 6 pilot clips will be reused automatically by `content_hash` / `resolveAudioFirst` if full batch is later approved.)*

---

## 7. Task 7 & Task 8 — Audio Benchmark, Hardware GPU & Soak Test Status
- **Task 7 (In-Browser Real Audio Performance Benchmark):** **BLOCKED** — `http://127.0.0.1:4176/` smoke-tested cleanly (HTTP 200/206 on all codecs), and `http://127.0.0.1:4175/` loaded, but `chrome_devtools/evaluate_script` timed out after 60s waiting for user permission approval in the IDE, blocking the 10-round `AudioContext` / `IndexedDB` / `fetch` / throttled measurements.
- **Task 8 (RC2 Hardware GPU Intel Iris Xe & 30-min Soak Test):** **NOT TESTED** — Chrome DevTools MCP in this environment falls back to `Microsoft Basic Render Driver` (software rasterizer), and a 30-minute soak test was not executed. Prior Phase 1.5 check confirmed zero `799.7ms` spikes (max `75.0ms`) and flat `geometries: 234` / `jsHeapMB: 35.7 MB` across 20 booths.

---

## 8. Task 9 — FFmpeg Runtime Safety
- **Binary:** `ffmpeg-static@5.3.0` (`ffmpeg.exe`, FFmpeg `6.1.1-essentials_build`), size **`78.96 MB`** (`82,797,568` bytes).
- **License:** `GPL-3.0-or-later` (`--enable-gpl --enable-version3`). Invoked via subprocess CLI boundary (`execFile`), not linked into Node.js; distribution of the binary requires GPL-3.0 notice/source compliance.
- **Security:** `npm audit --omit=dev -w BE` reported **0 vulnerabilities** from `ffmpeg-static` (4 pre-existing advisories in `engine.io`, `uuid`/`exceljs`, `zod`). `audioTranscoder.ts` uses `execFile` (no shell), fixed args, `pipe:0`/`pipe:1` (0 temp files), `15,000 ms` timeout, `16 MB` `maxBuffer`, and a **`withTranscodeSemaphore` (`TTS_TRANSCODE_CONCURRENCY=1` default)** so batch transcoding never starves Render's 512 MB RAM / visitor HTTP traffic.
- **Runtime Overhead (`V2.wav` -> MP3 48 kbps):** `401.2 ms` wall time, `+4.15 MB` Node RSS delta.

---

## 9. Task 10 — Regression Verification
- `npm run typecheck`: **PASS (`TC=0`)**
- `npm run build -w BE`: **PASS (`BE=0`)**
- `npm run build -w FE` (and `dist-local-qa`): **PASS (`FE=0`)**
- `npx vitest run --maxWorkers=4`: **68/69 test files PASS (281/282 tests)**; `v28BoothIntegrationPhase4.test.ts` passed inside the full suite; `FE/src/__tests__/movementAndPathfinding.test.ts` failed 1 timing assertion (`p99 = 24.53ms` vs `< 16ms`) under 4-worker CPU contention, and **PASSES 38/38 in `1202ms`** when rerun standalone.
