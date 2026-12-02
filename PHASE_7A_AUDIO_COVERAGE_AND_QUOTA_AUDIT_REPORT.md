# GRAND EXPO V28 — PHASE 7A: AUDIO COVERAGE & QUOTA AUDIT REPORT

- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`)
- **Date:** 2026-12-01
- **Phase Status:** **PHASE 7A COMPLETE — STOPPED FOR PHASE 7B USER APPROVAL**
- **Boundary Compliance:** Zero Google TTS calls, clip #6 not retried, 141 missing clips not generated, billing not activated, production Neon DB untouched, no commit/push/deploy.

---

## 1. EXECUTIVE SUMMARY

- **Local Exhibition Scope (`BE/data/expo_v28_dev.db`):** `1` active published exhibition (`ver-9e7fbcfaca`, `20` booths, `12` assigned unique products, `0` unassigned/archived products, `0` FAQs, `0` draft versions) = **`73` unique narrations** (`1` global welcome + `60` booth narrations + `12` product intros) = **`146` Dual Voice clips required** (`73` `vi-north` + `73` `vi-south`).
- **Local Audio Coverage:** **`5` READY** (`342,369 B`, `57.5 s`, MP3 48 kbps mono) and **`141` MISSING** (`70` `vi-north`, `71` `vi-south`). `12` legacy `local-fallback` WAV assets remain untouched.
- **Production Neon DB Audit:** **`BLOCKED`** — `DATABASE_URL` is not configured in `exhibition-github` (`ENV_DATABASE_URL_SET: False`, no `BE/.env`).
- **Google TTS Quota Status:** **`UNKNOWN`** — Pilot call #6 hit `429 quota_exhausted` on Free Tier; exact RPM/RPD/TPM limits cannot be verified without calling the API or inspecting the AI Studio / GCP Quota Dashboard (`ENV_GEMINI_API_KEY_SET: False` in `exhibition-github`).
- **Human Listening Acceptance:** **`USER ACCEPTANCE PENDING`** — QA Listening Page is live at `http://127.0.0.1:4176/` with all 5 pilot clips.

---

## 2. REPOSITORY & ENVIRONMENT BASELINE

- **Git HEAD:** `9ed4c7b` (`main`), `42` uncommitted/untracked items (Phase 0–6.1).
- **Recovery Checkpoints:** `phase6_checkpoint/` and `phase6_1_checkpoint/` (`SHA256SUMS.txt` verified).
- **Environment Config (`exhibition-github`):**
  - `BE/.env`: Absent (`ENV_DATABASE_URL_SET: False`, `ENV_GEMINI_API_KEY_SET: False`). Local BE defaults to SQLite (`BE/data/expo_v28_dev.db`) and `LocalAudioStorageAdapter` (`BE/data/v28_audio`).
  - `FE/.env`: Absent. Dual Voice Strict Mode is activated via `?dualVoice=on`, `localStorage`, or `VITE_DUAL_VOICE_ENABLED=true`.
- **Verified Baseline (Phase 6.1):** `73/73` test files (`296/296` tests) PASS; Walk+Rotate `58.2 FPS`, Walk+Rotate+Audio `58.8 FPS`, 30-min soak `1816 s` (`1025` cycles, `0` errors).

---

## 3. LOCAL AUDIO COVERAGE (`expo_v28_dev.db`)

| Category | Unique Narrations | Required Clips (×2 Voices) | North Ready | South Ready | Missing |
|---|---:|---:|---:|---:|---:|
| **Global Welcome** (shared w/ Onboarding `welcome`) | `1` | `2` | `1` | `1` | `0` |
| **Booth Welcome** (`20` booths) | `20` | `40` | `1` | `1` | `38` |
| **Booth Company Intro** (`20` booths) | `20` | `40` | `0` | `0` | `40` |
| **Booth Closing** (`20` booths) | `20` | `40` | `0` | `0` | `40` |
| **Assigned Product Intro** (`12` products) | `12` | `24` | `1` | `0` | `23` |
| **Unassigned / Draft / Archived / FAQ** | `0` | `0` | `0` | `0` | `0` |
| **TOTAL** | **`73`** | **`146`** | **`3`** | **`2`** | **`141`** |

---

## 4. PRODUCTION AUDIO COVERAGE (READ-ONLY AUDIT)

- **Status:** **`BLOCKED`**
- `exhibition-github` has no `BE/.env` or `DATABASE_URL` configured (`ENV_DATABASE_URL_SET: False`). Per Phase 7A boundary rules, credentials were not copied from other workspaces and production counts are not guessed from the `146` local count.

---

## 5. COMPLETE NARRATION INVENTORY & COVERAGE MATRIX (SAMPLE + SUMMARY)

| Content ID | Content Type | Published Status | North Audio | South Audio | Content Hash | Style Hash | Codec | Readiness | Required Action |
|---|---|---|---|---|---|---|---|---|---|
| `welcome:welcome:welcome` | `global_welcome` | `PUBLISHED` | `READY (aud-7acc6444b0af)` | `READY (aud-fc7316b0f321)` | `a3bbdb63...` / `978b4c39...` | `c4860e86983f` / `e43f256aff97` | `audio/mpeg` | `READY` | `NONE` |
| `booth:booth-aether-tech:welcome` | `booth_welcome` | `PUBLISHED` | `READY (aud-695143e4b469)` | `READY (aud-106cb52947f4)` | `b9ebd7dd...` / `597bec7b...` | `c4860e86983f` / `e43f256aff97` | `audio/mpeg` | `READY` | `NONE` |
| `product:prod-aether-hub-x1:intro` | `product_intro` | `PUBLISHED` | `READY (aud-606055f0d77d)` | `LEGACY_ONLY` | `6160b6c3...` | `c4860e86983f` | `audio/mpeg` | `PARTIAL` | `GENERATE_SOUTH` |
| `booth:booth-aether-tech:company_intro` | `booth_company_intro` | `PUBLISHED` | `LEGACY_ONLY` | `LEGACY_ONLY` | `pending` | `pending` | `audio/wav` | `LEGACY ONLY` | `GENERATE_NORTH_AND_SOUTH` |
| `booth:booth-aether-tech:closing` | `booth_closing` | `PUBLISHED` | `LEGACY_ONLY` | `LEGACY_ONLY` | `pending` | `pending` | `audio/wav` | `LEGACY ONLY` | `GENERATE_NORTH_AND_SOUTH` |
| `booth:booth-ecovita-craft:*` (3) | `booth_*` | `PUBLISHED` | `LEGACY_ONLY` | `LEGACY_ONLY` | `pending` | `pending` | `audio/wav` | `LEGACY ONLY` | `GENERATE_NORTH_AND_SOUTH` |
| Remaining `18` booths × 3 slots (`54`) | `booth_*` | `PUBLISHED` | `MISSING` | `MISSING` | `pending` | `pending` | `none` | `MISSING` | `GENERATE_NORTH_AND_SOUTH` |
| Remaining `11` products (`11`) | `product_intro` | `PUBLISHED` | `MISSING` | `MISSING` | `pending` | `pending` | `none` | `MISSING` | `GENERATE_NORTH_AND_SOUTH` |

---

## 6. EXISTING REUSABLE AUDIO & 7. MISSING / STALE / INVALID AUDIO

- **Reusable Pilot Clips (`5` READY, `0` STALE, `0` INVALID):**
  1. `aud-7acc6444b0af` (`welcome` / `vi-north`, `9.9 s`, `58,797 B`)
  2. `aud-fc7316b0f321` (`welcome` / `vi-south`, `10.7 s`, `63,405 B`)
  3. `aud-695143e4b469` (`booth-aether-tech:welcome` / `vi-north`, `8.5 s`, `50,589 B`)
  4. `aud-106cb52947f4` (`booth-aether-tech:welcome` / `vi-south`, `9.7 s`, `57,645 B`)
  5. `aud-606055f0d77d` (`prod-aether-hub-x1:intro` / `vi-north`, `18.7 s`, `111,933 B`)
- **Missing:** `141` clips (`70` `vi-north`, `71` `vi-south`).
- **Disk Hygiene Note:** `BE/data/v28_audio` contains `990` files (`5` `.mp3`, `982` `.wav` legacy/test artifacts, `3` `.tmp` leftover temp files).

---

## 8. GOOGLE QUOTA STATUS

- **Configured Model/API/Voice:** `gemini-3.8-flash-tts`, Interactions REST API, `Aoede`, `vi-north` (V2) & `vi-south` (V1) with exact verified style instructions.
- **Observed Pilot Failure:** Call #6 returned `429 quota_exhausted` after 5 consecutive calls (~25–30s window) on Free Tier.
- **RPM / RPD / TPM / Reset Window:** **`UNKNOWN`** (cannot be verified without calling Google API or checking Google AI Studio / Cloud Quota Dashboard).

---

## 9. BATCH GENERATION STRATEGY

Reuse `V28AudioBatchManager` (`BE/src/services/v28/tts/audioBatchManager.ts`) with:
- Incremental deduplication (`skippedAlreadyReady`, `skippedManualUploaded`, `contentHash` + `styleHash` + `logicalVoiceId` + `mp3` codec isolation).
- Strict `allowFallback: false` (no silent Piper/Edge fallback), pause cleanly on `quota_exhausted`, resume from persisted `audio_batch_jobs` checkpoint.
- **Priority Order for `141` Missing Clips:**
  1. Booth `welcome` (`38` missing clips)
  2. `prod-aether-hub-x1` `vi-south` + `11` remaining products × 2 voices (`23` clips)
  3. Booth `company_intro` (`40` clips)
  4. Booth `closing` (`40` clips)

---

## 10. ADMIN WORKFLOW AUDIT

- **Already Supported:** `estimateBatch`, `voiceApprovalService` gate, automatic MP3 48 kbps mono transcoding, SQLite + storage persistence, incremental `needsUpdate` detection, progress tracking, pause/resume.
- **Small Gap Identified (Proposal Only):** `estimateBatch`/`startBatch` currently targets one `logicalVoiceId` per job; Phase 7B will either run 2 sequential jobs (`vi-north` then `vi-south`) or add a thin dual-voice loop without modifying Published snapshots.

---

## 11. STORAGE READINESS & 12. FFMPEG PRODUCTION COMPATIBILITY

- **Storage (`audioCacheService.ts`):** `createAudioStorageAdapterFromEnv` uses `LocalAudioStorageAdapter` locally and `TieredAudioStorageAdapter(local, pg)` (`PostgresAudioStorageAdapter`) when `DATABASE_URL` is set. `/api/v28/audio/:audioId/stream` enforces `ETag: "${contentHash}-${total}-${mimeType}"`, `Cache-Control: public, max-age=31536000, immutable`, `Accept-Ranges: bytes`, `304 Not Modified`, and backpressure-safe `fs.createReadStream`.
- **FFmpeg (`audioTranscoder.ts`):** `ffmpeg-static@^5.3.0`, Windows binary `78.96 MB` (`ffmpeg 6.1.1-essentials_build-www.gyan.dev`), stdin/stdout pipes (`-c:a libmp3lame -b:a 48k -ac 1 -ar 24000`), `15,000 ms` timeout, semaphore (`TTS_TRANSCODE_CONCURRENCY=1`, max 4), automatic WAV fallback on error.
- **Production Compatibility:** Linux/Render runtime compatibility is **`NOT TESTED`** directly on this Windows host (requires verification on target Linux container).

---

## 13. ESTIMATED GENERATION TIME, 14. STORAGE SIZE, 15. QUOTA & COST

*Reference sample: 5 pilot clips (`57.5 s` audio, `342,369 B` MP3, avg `5,281 ms` gen+encode/clip, avg `68.5 KB`/clip). Estimates carry uncertainty due to small sample size (`n = 5`).*

- **Missing Clips:** `141` (`~27 min` total audio) -> `141` Google TTS requests.
- **Estimated Processing Time:** `~12.4 min` pure gen+encode (`141 × 5.28 s`), or `~47 min` with `15 s` RPM pacing (if daily quota permits).
- **Estimated Storage (all `146` MP3 clips):** `~10.0 MB` (`~10.0 MB` max full-exhibition cold transfer; `< 1–2 MB` per typical visitor session).
- **Estimated Cost:** **`UNKNOWN`** (not `$0` until quota & billing tier are verified).
- **Execution Options:**
  - **Option A (Free Tier single batch):** Likely blocked by daily/RPM quota (`429` at call #6).
  - **Option B (Split batches across quota resets):** Zero billing, slower multi-day completion.
  - **Option C (Paid Tier 1 with explicit user approval):** Recommended for reliable single-pass `141`-clip generation.

---

## 16. HUMAN LISTENING ACCEPTANCE

- **QA Listening Page:** Live at http://127.0.0.1:4176/ (PID `21416`).
- **Status:** **`USER ACCEPTANCE PENDING`** for the 5 pilot clips (`Welcome North`, `Welcome South`, `Aether Tech Lab North`, `Aether Tech Lab South`, `AetherSense X1 North`).

---

## 17. REMAINING PERFORMANCE LIMITATIONS

1. Immediate click at `0 ms` on `world_ready`: P95 `800.1 ms` (Three.js/IDB startup contention).
2. Walk + Rotate P99: `34.0 ms` (slightly above `33.3 ms` target).
3. 30-min soak test covered 5 pilot clips only; full 146-clip soak & physical mobile remain for Phase 7C.

---

## 18. PHASE 7B EXECUTION PLAN, 19. RISKS & 20. REQUIRED USER APPROVALS

- **Phase 7B Plan:** Configure `GEMINI_API_KEY` (and read-only/target DB if applicable), retry clip #6 (`prod-aether-hub-x1` `vi-south`), run prioritized incremental batch for `141` clips (`welcome -> booth welcome -> products -> company_intro -> closing`), validate MP3 bytes + playback, and achieve `146/146` (`100%`) local coverage.
- **Blockers:** (1) Google Free Tier `429 quota_exhausted` limit, (2) missing `BE/.env` (`GEMINI_API_KEY`, `DATABASE_URL`) in `exhibition-github`.
- **Required User Approvals Before Phase 7B:**
  1. Confirm Human Listening Acceptance of the 5 pilot clips at http://127.0.0.1:4176/.
  2. Choose Quota Option (**B: Multi-batch Free Tier** vs **C: Paid Tier 1**).
  3. Provide/confirm `GEMINI_API_KEY` (and `DATABASE_URL` if production audit is desired) and approve starting **Phase 7B**.
