# GRAND EXPO V28 — PHASE 7B.1: QUOTA BLOCKER & DATA INTEGRITY AUDIT REPORT

- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`)
- **Date:** 2026-12-01
- **Execution Mode:** Read-only audit & planning (0 Google TTS calls, 0 DB writes, 0 code edits, 0 billing changes).

---

## 1. LEGACY WAV DISCREPANCY ROOT CAUSE (`12` -> `11`)

- **Classification:** **Metadata Deactivation (`is_active = 0`) — NOT file deletion and NOT overwrite.**
- **Exact Affected Asset:**
  - `audio_id`: `aud-2553fc87b57c`
  - `entity`: `booth:booth-ecovita-craft:welcome`
  - `provider`: `local-fallback` (`logical_voice_id: ""`)
  - `storage_key`: `booth_booth-ecovita-craft_welcome_a1664c0e1c7e8da28f81c628db33cd35.wav`
- **Verification:**
  - `expo_v28_dev_pre_batch.db`: `12` non-gemini rows (`12` with `is_active = 1`).
  - `expo_v28_dev.db`: `12` non-gemini rows (`11` with `is_active = 1`, `1` with `is_active = 0`).
  - File on disk: **`fileExistsOnDisk: true`** (WAV file is completely intact).
- **Root Cause in Code:** In [audioCacheService.ts](file:///E:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/audioCacheService.ts#L842-L850) (line 848), when `generateAdminAudio` created `aud-862a03844bed` (`vi-north`), the deactivation query ran:
  `AND (logical_voice_id = ? OR logical_voice_id = '')`
  which matched and deactivated (`is_active = 0`) the legacy `logical_voice_id = ''` row `aud-2553fc87b57c`.
- **Minimal Fix Proposal (awaiting user approval, NOT applied):** Change line 848 to `AND logical_voice_id = ?` so Dual Voice generation (`vi-north`/`vi-south`) only supersedes the same `logicalVoiceId` and preserves legacy (`''`) fallback rows as `is_active = 1`.

---

## 2. AUDIO DATA INTEGRITY

- `expo_v28_dev.db`: `PRAGMA integrity_check = ok`.
- `12 / 146` Gemini MP3 clips (`6` `vi-north`, `6` `vi-south`, `925,308 B`) are `status = 'ready'`, `is_active = 1`, `needs_update = 0`, valid MP3 magic bytes, HTTP `200`/`304`.
- `12 / 12` legacy WAV files remain intact on disk (`11` active + `1` deactivated metadata row).

---

## 3. BATCH CHECKPOINT INTEGRITY & 4. RESUME READINESS

- **Checkpoint File:** `batch_progress.json`
  - `stoppedReason`: `quota_exhausted_429`
  - `readyCountInDb`: `12`
  - `failedCount`: `1` (`booth:booth-nordic-living:welcome:vi-north`)
  - `pendingCount`: `133` (`uniquePendingCount: 133`)
  - **Math Check:** `12 READY + 1 failed + 133 pending = 146` exact.
- **Resume Readiness:** **`PASS`** — `run_phase7b_batch.mjs` builds the queue directly from SQLite `audio_assets` (`isReady(...)`), so it survives BE/machine restarts, never regenerates the `12` READY clips, never duplicates jobs, enforces `concurrency = 1` + `15s` pacing + `0` retries on `429`, and starts cleanly at `booth:booth-nordic-living:welcome:vi-north`.

---

## 5. ADMIN WORKFLOW AUDIT

| Stage | Current Support | Status / Gap |
|---|---|---|
| Import website / Add / Edit Product / Booth | Supported (`v28Routes.ts`, `v28Database.ts`) | **READY** |
| Incremental change detection (`needs_update` / `contentHash`) | Supported (`audioCacheService.ts`) | **READY** (only changed items regenerate) |
| Draft vs Published snapshot isolation | Supported (`exhibition_versions` + `publishedWorldCache`) | **READY** (preparing Draft audio does not mutate Published) |
| Dual Voice batch preparation | `V28AudioBatchManager` targets 1 `logicalVoiceId` per job | **MINOR GAP:** Requires 2 sequential jobs (`vi-north` then `vi-south`) or a thin wrapper |
| Audio readiness check before Publish | `voiceReadiness` computed per booth | **READY** (optional UI summary, no mandatory publish block added) |

---

## 6. FFMPEG PRODUCTION COMPATIBILITY

- **Verified on Windows:** `ffmpeg-static@^5.3.0` (`78.96 MB`, `ffmpeg 6.1.1`), stdin/stdout pipes (`libmp3lame -b:a 48k -ac 1 -ar 24000`), `15,000 ms` timeout, `TTS_TRANSCODE_CONCURRENCY=1`, automatic WAV fallback (`codec: 'wav'` when FFmpeg fails).
- **Linux / Render Compatibility:** **`NOT TESTED`** (this Windows host has no Linux WSL distro installed; Render Linux x64 binary is downloaded by `ffmpeg-static` postinstall at build time, ~75–80 MB, with GPL/LGPL license notice obligations).

---

## 7. FREE TIER GENERATION PLAN (OPTION A)

- **Verified Limit:** `GenerateRequestsPerDayPerProjectPerModel-FreeTier` = **`10` requests/day** (`retryDelay: 57,419s` ~ `15h 56m 59s`).
- **Remaining:** `134` clips -> **minimum `14` quota days** (`10` clips/day × 13 days + `4` clips on day 14).
- **Cost:** `$0` (uses existing checkpoint & incremental resume, `0` regeneration of READY clips).

---

## 8. PAID TIER 1 QUOTA & COST ESTIMATE (OPTION B)

*Based on Google AI Studio published documentation (`ai.google.dev`) for `gemini-3.8-flash-tts` (not activated; estimate only):*
- **Published Pricing:** `$0.50 / 1M` text input tokens; `$9.00 / 1M` audio output tokens (~`25` tokens/sec of audio).
- **Estimated Cost for `134` Remaining Clips** (~`11.5s` avg -> `~1,541s` audio ≈ `~38,525` audio tokens + `~40,500` text input tokens):
  - Text input: `~$0.02` | Audio output: `~$0.35` -> **Total: `~$0.37–$0.50 USD`** (one-time generation).
- **Visitor Playback Cost:** **`$0`** (all playback serves pre-generated MP3s from cache/storage, zero Google TTS calls).
- **Published Tier 1 Limits:** Typically `10–60 RPM`, `10,000–100,000 TPM`, and **`~100 RPD`** for specialized TTS endpoints (`134` clips may take 1–2 days on Tier 1 depending on exact project RPD).

---

## 9. REMAINING BLOCKERS & 10. RECOMMENDED NEXT STEPS

- **Blockers:**
  1. Google Free Tier `10 RPD` cap (`~15h 57m` until reset).
  2. Minor legacy-deactivation bug at `audioCacheService.ts:848` (`OR logical_voice_id = ''`).
  3. Linux/Render FFmpeg runtime `NOT TESTED`.
- **Recommended Next Steps (awaiting user approval):**
  1. Approve minimal 1-line fix in `audioCacheService.ts:848` (remove `OR logical_voice_id = ''` and re-activate `aud-2553fc87b57c` -> restores `12/12` active legacy WAVs).
  2. Choose **Option A (Free Tier, ~14 daily batches)** or **Option B (Paid Tier 1, ~$0.40 USD, 1–2 days)** to complete the remaining `134` clips.
