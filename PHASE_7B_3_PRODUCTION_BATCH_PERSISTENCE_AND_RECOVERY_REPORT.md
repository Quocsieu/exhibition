# GRAND EXPO V28 — PHASE 7B.3: PRODUCTION BATCH PERSISTENCE & RECOVERY REPORT

- **Official Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`)
- **Date:** `2026-12-02`
- **Status:** **`PASS` (Architecture Fixed, Built & Verified with Mock Provider)** — *Batch production execution remains gated on external Google TTS quota/billing confirmation.*
- **Execution Boundary Compliance:** Zero real Google TTS calls, zero real batch resume of `133` clips, zero API key/billing changes, zero Neon production connections, zero audio deletions, zero UI redesign, zero commit/push/deploy.

---

## 1. BASELINE PROTECTION & PRE-7B.3 BACKUP (TASK 0)

- **WAL-Safe SQLite Backup (`VACUUM INTO`):**
  - Path: `C:\Users\QUOC SIEU\.gemini\antigravity\brain\fb2ebc19-79e2-4a31-a15d-bdc276f7b6ed\scratch\phase7b3_backup\expo_v28_dev_pre_7b3.db`
  - Size: `421,888 B` | SHA-256: `02737dba99802b242fc02a13dac2d8ba127c39c62e3bc172fe3fa685be9f8260` | `PRAGMA integrity_check: ok`
- **Preserved Production/Dev State:**
  - `13 / 146` Dual Voice MP3 READY (`7` `vi-north`, `6` `vi-south`)
  - `133 / 146` MISSING (`66` `vi-north`, `67` `vi-south`)
  - `12 / 12` Legacy WAV active (`local-fallback`)
  - `1,170` files in `BE/data/v28_audio/` untouched
  - `.gitignore` rules (`FE/dist-local-qa/`, `BE/data/product-images/`) preserved

---

## 2. ROOT CAUSE OF THE 3 ARCHITECTURAL BUGS (TASK 1)

1. **HTTP 429 (`quota_exhausted` / `rate_limit`) Automatic Retry & Masking:**
   - `GeminiTtsProvider` set `retryable: !isQuota` (so `rate_limit` was `retryable: true`) and sliced error JSON to `220` chars before `JSON.parse()`, truncating Google's `details` (`retryDelay`, `quotaId`).
   - `MultiProviderTtsService.synthesizeWithFallback()` retried `rate_limit` and wrapped `429` into `kind: 'unavailable', statusCode: 503` even when `allowFallback === false`.
   - `V28AudioBatchManager.isFatalProviderError()` did not match `quota_exhausted`, `rate_limit`, or `429`, causing `executeJob()` to retry `2` times (`maxTransientRetries = 2`) and only pause after `2` consecutive failed items (`6` wasted 429 calls).
2. **No Startup Recovery for Interrupted `running` Jobs:**
   - `V28AudioBatchManager` held `AbortController`s only in memory (`activeControllers`). After a Backend/machine restart, SQLite `audio_batch_jobs` remained `status = 'running'`, while `resumeJob()` rejected `'running'` with HTTP `400`.
3. **Missing `logical_voice_id` & Config Context Persistence:**
   - `audio_batch_jobs` did not persist `logical_voice_id`, `model_id`, `speed`, `style`, `entity_type`, `company_id`, `pending_items_json`, `quota_metadata_json`, `worker_pid`, `request_pacing_ms`, or `hard_limit`.
   - `resumeJob()` omitted `logicalVoiceId`, and `V28AudioCacheService.listAdminAudioItems()` did not filter `findLatestAssetForEntity()` by `logicalVoiceId`.

---

## 3. CODE CHANGES & DATABASE MIGRATION (TASKS 2–6)

### 3.1 Code Changes
- [`BE/src/services/v28/tts/ttsTypes.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/tts/ttsTypes.ts): Added `TtsQuotaMetadata` interface and optional `quotaMetadata` property on `TtsProviderError`.
- [`BE/src/services/v28/tts/providers/geminiTtsProvider.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/tts/providers/geminiTtsProvider.ts): Parsed full raw 429 JSON body for `retryDelay`, `quotaId`, `quotaMetric`, `Retry-After`; set `retryable: false` for all HTTP `429` (`quota_exhausted` and `rate_limit`) and attached `quotaMetadata`.
- [`BE/src/services/v28/tts/multiProviderTtsService.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/tts/multiProviderTtsService.ts): When `allowFallback === false` and error is `quota_exhausted` / `rate_limit` / `429`, re-throws original `TtsProviderError` immediately without retrying or masking as `503`.
- [`BE/src/database/v28Database.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/database/v28Database.ts): Added idempotent `ALTER TABLE audio_batch_jobs ADD COLUMN` migration for `logical_voice_id`, `model_id`, `speed`, `style`, `config_signature`, `entity_type`, `company_id`, `pending_items_json`, `quota_metadata_json`, `worker_pid`, `request_pacing_ms`, `hard_limit` (preserving all existing records with safe defaults, never guessing `'vi-north'` for legacy rows).
- [`BE/src/services/v28/tts/audioBatchManager.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/tts/audioBatchManager.ts):
  - Added `isQuotaOrRateLimitError()` and integrated into `isFatalProviderError()` -> `0` retries, immediate pause, persists `pending_items_json` & `quota_metadata_json`, releases `activeControllers` lock & clears `worker_pid`.
  - Added `recoverInterruptedJobs()` called on constructor startup and before `startBatch()`/`resumeJob()`: transitions orphaned `'running'`/`'queued'` jobs (dead `worker_pid` and not in `activeControllers`) to `'paused'` with zero TTS calls, while protecting live worker PIDs.
  - Persisted `logical_voice_id` and full voice config; added `STALE_BATCH_JOB` (`409`) detection on `resumeJob()` if approval/voice config changed.
  - Added configurable `requestPacingMs` and `hardLimit` persistence.
- [`BE/src/services/v28/audioCacheService.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/audioCacheService.ts): Added optional `logicalVoiceId` filtering to `findLatestAssetForEntity()` and `getAdminAudioItem()` when called from `listAdminAudioItems({ logicalVoiceId })`.
- [`BE/src/routes/v28Routes.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/routes/v28Routes.ts): Forwarded `logicalVoiceId` and `requestPacingMs` on `/admin/audio/batch/estimate` and `/admin/audio/batch/start`.

### 3.2 Job State Transitions
- `running` -> `paused` (on HTTP 429 `quota_exhausted`/`rate_limit`, fatal provider error, or `recoverInterruptedJobs()` after crash/restart)
- `running` -> `completed` (all targets settled)
- `running` / `paused` -> `cancelled` (`cancelJob()`)
- `paused` / `failed` -> `running` (`resumeJob()`, reconciled against SQLite `audio_assets`)

---

## 4. CHECKPOINT RECONCILIATION & AUDIO COVERAGE (TASK 5)

Verified all `146` required audio identities (`73` narrations × `2` voices) in `BE/data/expo_v28_dev.db` + `BE/data/v28_audio/`:
- **READY:** **`13 / 146`** (`7` `vi-north`, `6` `vi-south`) — includes `aud-0391332f9198` (`booth:booth-nordic-living:welcome` `vi-north`), so it is **not** treated as failed/pending.
- **MISSING:** **`133 / 146`** (`66` `vi-north`, `67` `vi-south`).
- **Next Pending Item:** `booth:booth-nordic-living:welcome` — `vi-south`.
- **Legacy WAV Active:** **`12 / 12`**.
- **Disk Integrity:** `25 / 25` active assets exist on disk (`0` missing).

---

## 5. ADMIN WORKFLOW & MOCK EXECUTION RESULTS (TASK 7 & 8)

Added [`BE/src/__tests__/v28Phase7b3BatchPersistenceAndRecovery.test.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/__tests__/v28Phase7b3BatchPersistenceAndRecovery.test.ts) (`4` comprehensive integration tests, all **PASS** in `332ms` with mock `GeminiTtsProvider`):
- HTTP 429 `quota_exhausted` & `rate_limit` stop batch immediately with `0` retries (`fetchCalls === 2` for 1 success + 1 429; `rateCalls === 1`), saving `pendingItems` & `quotaMetadata` (`httpStatus: 429`, `retryDelay: '57419s'`, `retryAfter: '3600'`).
- Startup recovery transitions dead-PID `'running'` jobs to `'paused'` with `0` TTS calls, blocks duplicate concurrent resumes (`409`), and reconciles crash between `audio_assets` storage and `audio_batch_jobs` checkpoint (`prod-test-1` skipped, only `2` remaining synthesized).
- Preserves `vi-north`, `vi-south`, and legacy (`''`) isolation, migration idempotency, and `STALE_BATCH_JOB` (`409`) detection.
- End-to-end Admin workflow with mock provider preserves Draft/Published isolation, does not auto-publish on batch completion, and performs `0` TTS calls on READY visitor playback.

---

## 6. BUILD & REGRESSION RESULTS

- `npm run typecheck`: **PASS** (`exit 0`)
- `npm run build -w BE`: **PASS** (`exit 0`)
- `npm run build -w FE`: **PASS** (`exit 0`)
- `FE` `npx vite build --outDir dist-local-qa`: **PASS** (`exit 0`, built in `8.50s`)
- `npx vitest run --maxWorkers=2`: **`74 / 75` test files PASS (`300 / 301` tests PASS)**
  - `FE/src/__tests__/movementAndPathfinding.test.ts`: **PASS (`38/38`, `942ms`)** in full-suite run with `--maxWorkers=2`.
  - `BE/src/__tests__/v28Phase7b3BatchPersistenceAndRecovery.test.ts`: **PASS (`4/4`)** in both full-suite and isolated runs.
  - `BE/src/__tests__/v28BatchImportPhase3.test.ts`: Timed out at `5005ms` vs `5000ms` default `it()` timeout in both `--maxWorkers=2` and isolated rerun (`7.39s` total, `5005ms` test duration — threshold/timeout untouched per Task 8 rule).

---

## 7. ROLLBACK INSTRUCTIONS

1. Restore SQLite from WAL-safe backup if ever needed:
   - Stop Backend, replace `BE/data/expo_v28_dev.db` (and remove `-wal`/`-shm`) with `C:\Users\QUOC SIEU\.gemini\antigravity\brain\fb2ebc19-79e2-4a31-a15d-bdc276f7b6ed\scratch\phase7b3_backup\expo_v28_dev_pre_7b3.db`.
2. Revert code changes (additive DB columns in `audio_batch_jobs` are backward-compatible and non-destructive):
   - `git checkout -- BE/src/services/v28/tts/ttsTypes.ts BE/src/services/v28/tts/providers/geminiTtsProvider.ts BE/src/services/v28/tts/multiProviderTtsService.ts BE/src/database/v28Database.ts BE/src/services/v28/tts/audioBatchManager.ts BE/src/services/v28/audioCacheService.ts BE/src/routes/v28Routes.ts`

---

## 8. REMAINING BLOCKERS & OFFICIAL BATCH RESUME READINESS

- **Code & Persistence Readiness:** **READY** — `V28AudioBatchManager` now supports concurrency=1, FFmpeg concurrency=1, configurable `requestPacingMs`, `hardLimit`, zero auto-retry on 429, persistent SQLite checkpointing, startup recovery, duplicate prevention, and strict `vi-north`/`vi-south`/legacy isolation without any dependency on Antigravity scratch.
- **Remaining External Blocker:** Google Cloud / AI Studio quota tier, RPM/RPD, and approved budget for the `GEMINI_API_KEY` in `BE/.env` must be confirmed before executing the remaining `133` clips (`booth:booth-nordic-living:welcome` `vi-south` next).
