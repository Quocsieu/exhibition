# GRAND EXPO V28 — PHASE 2 PILOT EXECUTION & PERFORMANCE ACCEPTANCE REPORT

**Date:** 2026-12-01  
**Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`, uncommitted Phase 1 + 1.5 + 2)  
**Status:** **PILOT EXECUTED (5/6 READY, 1 QUOTA_EXHAUSTED AT CALL #6) — STOPPED FOR USER LISTENING REVIEW**

---

## 1. Pilot Generation Results (Local/Dev Only, Hard Cap = 6 Google Calls)

Executed via `gemini-3.8-flash-tts` (`interactions` API, `Aoede`, `allowFallback: false`, `TTS_STORAGE_CODEC=mp3`, Neon/Cloud DB disconnected):

| # | Entity / Slot | Logical Voice | Style Hash | Audio ID | Content Hash | Duration | Size (MP3 48k) | Gen+Encode | Status |
|---|---|---|---|---|---|---:|---:|---:|---|
| 1 | `welcome` / `welcome` | `vi-north` (V2) | `c4860e86983f` | `aud-7acc6444b0af` | `a3bbdb63c517060b05c2b12b7176276e` | 9.9s | 58,797 B | 5,314.3 ms | **ready** |
| 2 | `welcome` / `welcome` | `vi-south` (V1) | `e43f256aff97` | `aud-fc7316b0f321` | `978b4c3991ddd2c8d8abe66cc2345498` | 10.7s | 63,405 B | 4,918.5 ms | **ready** |
| 3 | `booth-aether-tech` / `welcome` | `vi-north` (V2) | `c4860e86983f` | `aud-695143e4b469` | `b9ebd7ddfbd47c70cc94657510e2bf30` | 8.5s | 50,589 B | 4,504.2 ms | **ready** |
| 4 | `booth-aether-tech` / `welcome` | `vi-south` (V1) | `e43f256aff97` | `aud-106cb52947f4` | `597bec7b646c8ea797be76f392a65fec` | 9.7s | 57,645 B | 4,540.4 ms | **ready** |
| 5 | `prod-aether-hub-x1` / `intro` | `vi-north` (V2) | `c4860e86983f` | `aud-606055f0d77d` | `6160b6c394251a7ac2ff3bbad00426e1` | 18.7s | 111,933 B | 7,129.6 ms | **ready** |
| 6 | `prod-aether-hub-x1` / `intro` | `vi-south` (V1) | `e43f256aff97` | — | — | — | — | — | **FAILED (`gemini:quota_exhausted`)** |

- **Total Google API Calls Used:** `6` (stopped at hard cap; zero retries, zero fallback to Piper/Edge).
- **Provider / Model / Voice / MIME:** `gemini` / `gemini-3.8-flash-tts` / `Aoede` / `audio/mpeg` (`BE/data/v28_audio/`).

---

## 2. Audio Listening Samples
- **Local QA Page (NOT in production FE):** **http://127.0.0.1:4176/**
- Includes all **5 real Pilot MP3 clips** (`welcome_vi-north.mp3`, `welcome_vi-south.mp3`, `booth_vi-north.mp3`, `booth_vi-south.mp3`, `product_vi-north.mp3`) plus the V1/V2 codec comparison cards. All 5 loaded with HTTP `200`.
- *Regional voice quality (`vi-north` vs `vi-south`) awaits your manual listening sign-off.*

---

## 3. Codec Validation
- **MP3 48 kbps mono (24 kHz):** Verified **8.0x (-87.5%)** size reduction vs 24 kHz 16-bit PCM WAV (`~6 KB/sec`), zero clipping (`max_volume` `-1.2 dB` to `-2.3 dB`), zero truncated speech, universal browser decode (`AudioContext.decodeAudioData` + `<audio>`).

---

## 4. Cache Integrity & Reuse Verification
- **Content-Bound ETag (`audioCacheService.ts` + `v28Routes.ts`):** Updated `getAudioStreamSource` to return `contentHash`, and `GET /api/v28/audio/:audioId/stream` now emits `ETag: "${source.contentHash}-${total}-${source.mimeType}"`, `Cache-Control: public, max-age=31536000, immutable`, and HTTP `304 Not Modified` on `If-None-Match`.
- **Verified Live against `http://localhost:4000`:**
  - `GET /api/v28/audio/aud-7acc6444b0af/stream`: `200`, `audio/mpeg`, `58,797 B`, `304` on `If-None-Match`; 10-round BE stream: `200` Median **`8.99 ms`** (P95 `14.85 ms`), `304` Median **`5.96 ms`** (P95 `7.21 ms`).
  - `GET /api/v28/booths/booth-aether-tech/audio?voice=vi-north` -> `aud-695143e4b469` (`styleHash: c4860e86983f`); `?voice=vi-south` -> `aud-106cb52947f4` (`styleHash: e43f256aff97`) — zero collision, zero legacy audio.

---

## 5. Browser Audio Benchmark (Chrome, 10 rounds/scenario)

| Scenario | Sample | TTFB Median | Download Median | Decode Median | Schedule Median | Total TTFA Median | Total TTFA P95 | Total TTFA Max | Target |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| **Cold Download** | `aud-7acc6444b0af` (9.9s MP3, 58.8 KB) | 119.9 ms | 126.9 ms | 133.9 ms | 0.3 ms | **267.0 ms** | **477.8 ms** | 477.8 ms | ≤ 1,000 ms (**PASS**) |
| **Cold Download** | `aud-606055f0d77d` (18.7s MP3, 111.9 KB) | 125.85 ms | 130.85 ms | 130.85 ms | 0.3 ms | **260.95 ms** | **384.6 ms** | 384.6 ms | ≤ 1,000 ms (**PASS**) |
| **Cold Download** | `V2_north_wav.wav` (13.3s WAV, 644.2 KB) | 121.55 ms | 129.05 ms | 127.45 ms | 0.35 ms | **259.6 ms** | **386.2 ms** | 386.2 ms | Baseline |
| **HTTP Cache Hit** | `aud-7acc6444b0af` (58.8 KB) | 5.95 ms | 7.75 ms | 123.15 ms | 0.3 ms | **131.55 ms** | **254.9 ms** | 254.9 ms | — |
| **HTTP Cache Hit** | `aud-606055f0d77d` (111.9 KB) | 6.8 ms | 124.0 ms | 125.15 ms | 0.3 ms | **251.75 ms** | **381.0 ms** | 381.0 ms | — |
| **Decoded RAM Hit** | `aud-7acc6444b0af` | — | — | — | 0.15 ms | **0.15 ms** | **0.3 ms** | 0.3 ms | ≤ 100 ms (**PASS**) |
| **Decoded RAM Hit** | `aud-606055f0d77d` | — | — | — | 0.15 ms | **0.15 ms** | **0.3 ms** | 0.3 ms | ≤ 100 ms (**PASS**) |

- **Blocked Scenarios:** **(c) IndexedDB Hit after F5 reload**, **(e) Network throttling (Fast/Slow 3G)**, and **(f) Walk+Rotate audio playback** were **BLOCKED** after reload by `chrome_devtools/evaluate_script` timing out at 60s waiting for IDE user permission.

---

## 6. TTFA Before / After Summary
- **Before (Uncached WAV / Runtime Synth):** 644 KB WAV download (large mobile transfer) or multi-second live TTS synthesis (`4.5–7.1s` observed in pilot).
- **After (Pre-Generated MP3 48 kbps + Pre-decoded RAM Cache):**
  - Cold MP3 48k TTFA: **~261–267 ms median** (`477.8 ms` P95 on localhost).
  - HTTP Cache Hit: **131.55 ms median**.
  - Predecoded RAM Hit: **0.15 ms median / 0.3 ms P95** scheduling latency.

---

## 7. RC2 Hardware Verification, GPU Lifecycle & Soak Test
- **Hardware GPU (`Intel Iris Xe`):** **NOT TESTED** — Chrome DevTools MCP WebGL context reported `ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)`.
- **GPU Lifecycle (from Phase 1.5 20-booth check):** `geometries` flat at `234`, `jsHeapMB` returned to `35.7 MB` baseline, `productCardRefs: 0`.
- **30-Minute Soak Test:** **NOT TESTED** in this session.

---

## 8. FFmpeg Safety
- `ffmpeg-static@5.3.0` (`78.96 MB`, `GPL-3.0-or-later`), `execFile` stdin/stdout pipe (0 temp files), `15s` timeout, `16 MB` `maxBuffer`, `TTS_TRANSCODE_CONCURRENCY=1` semaphore (`+4.15 MB` Node RSS delta, `~101–401 ms` encode). Production Render (512 MB RAM Linux) compatibility is **inferred** (local Windows tested only; Linux binary must be verified on Render build).

---

## 9. Controlled Regression Results (`--maxWorkers=2`)
- `npm run typecheck`: **PASS (`TC=0`)**
- `npm run build -w BE`: **PASS (`BE=0`)**
- `npm run build -w FE`: **PASS (`FE=0`)**
- `npx vitest run --maxWorkers=2`: **69/69 test files PASS, 282/282 tests PASS** (`146.83s`), including `movementAndPathfinding.test.ts` (38/38) and `v28BoothIntegrationPhase4.test.ts`!

---

## 10. Updated Batch Estimate (Based on Real Pilot Metrics)
- **Pilot Observed Averages (5 ready clips):** `5.28 s` generation+encode per clip; `~5.96 KB/sec` MP3 48k (`68,474 B` average per clip for ~11.5s average duration).
- **Local Dev DB (`expo_v28_dev.db`, `ver-9e7fbcfaca`):**
  - Total needed: `146` clips (`73` per voice).
  - Already valid & reusable: **`5`** pilot clips.
  - Remaining: **`141`** clips (`141` net requests assuming no retries).
  - Estimated total local storage (146 MP3s): **~10.0 MB** (vs ~80 MB WAV).
  - Estimated generation time: `~12.4 min` at `concurrency=1` (or **~30–35 min** if paced 12–15s/call for Free Tier RPM!).
- **Quota / Cost Warning:** Pilot call #6 hit `gemini:quota_exhausted` (429) on the current `GEMINI_API_KEY` (Free Tier RPM/RPD limit). Running 141 remaining clips requires either **Tier 1 paid quota** or **strict `concurrency=1` + 12–15s pacing** with resume.
- **Production Dataset Note:** Phase 0 audited `23 booths / 132 products` on Production Neon DB (up to `404` clips for 2 voices if all 132 products are assigned). Production batch size must be audited directly on the live Neon snapshot before running there.

---

## 11. Remaining Blockers & User Acceptance Checklist
1. **Manual Listening Sign-Off:** Listen to the 5 Pilot MP3s at `http://127.0.0.1:4176/` and confirm `vi-north` (V2) & `vi-south` (V1) quality + MP3 48 kbps approval.
2. **Gemini API Quota (429):** Decide whether to retry Pilot #6 (`product / vi-south`) and how to pace/upgrade quota before full batch.
3. **Browser Benchmark Remainder & Hardware GPU:** `evaluate_script` permission timeout blocked scenarios (c), (e), (f) after reload; Chrome DevTools MCP lacked Intel Iris Xe hardware acceleration (`Microsoft Basic Render Driver`); 30-min soak test not run.
