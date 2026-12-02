# GRAND EXPO V28 — WORKSPACE HYGIENE & BATCH PERSISTENCE AUDIT REPORT

- **Official Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`)
- **Date:** `2026-12-02`
- **Audit Mode:** Strictly read-only on runtime data, audio files, SQLite databases, and business logic (only `.gitignore` updated per Task 1 and this report created per Task 5).
- **Compliance:** Zero Google TTS calls, zero batch resume, zero API key/billing changes, zero Neon production connections, zero audio deletions, zero business logic edits, zero commit/push/deploy.

---

## 1. GIT IGNORE VERIFICATION (TASK 1)

### 1.1 Changes Applied to `.gitignore`
Verified that `BE/data/product-images/` is runtime-downloaded/mirrored image cache (`BE/src/services/v28/v28ProductImageStorage.ts`, `v28ProductImageService.ts`) and `FE/dist-local-qa/` is a local Vite preview build output (`--outDir dist-local-qa`). Added both to `.gitignore`:
- `FE/dist-local-qa/` (277 files, `53.21 MB`)
- `BE/data/product-images/` (12 `.webp` files, `0.97 MB`)

### 1.2 Verification Matrix (`git check-ignore -v` & `git ls-files`)
| Path / Pattern | Purpose | Git Ignore Rule | Tracked in Git? | Status |
|---|---|---|---|---|
| `.env`, `BE/.env`, `FE/.env` | Secrets & API keys | `.gitignore:14,16,18` | No (`0` files) | **SAFE** |
| `BE/data/*.db`, `BE/data/*.db-*` | SQLite DB, `-wal`, `-shm` | `.gitignore:10,11` | No (`0` files) | **SAFE** |
| `BE/data/v28_audio/` | Runtime TTS audio & `.tmp` | `.gitignore:12` | No (`0` files) | **SAFE** |
| `BE/data/product-images/` | Runtime mirrored product images | `.gitignore:13` *(Added)* | No (`0` files) | **SAFE** |
| `FE/dist-local-qa/` | Local QA Vite build artifacts | `.gitignore:3` *(Added)* | No (`0` files) | **SAFE** |
| `FE/public/tts-tests/`, `FE/public/tts/pregen*/` | Pre-existing static public assets | *(Already tracked)* | Yes | **PRESERVED** *(not untracked/deleted)* |

`git status -sb` confirms `BE/data/` and `FE/dist-local-qa/` no longer appear as untracked directories.

---

## 2. AUDIO STORAGE INVENTORY (TASK 2)

Audited **`1,170` files (`125.48 MB` / `131,570,293 B`)** in `BE/data/v28_audio/` against `BE/data/expo_v28_dev.db` (`audio_assets`, `booths`, `products`, `exhibition_versions`, `exhibition_version_booths`, `exhibition_version_booth_slots`, `exhibition_version_booth_meta`, `booth_faqs`).

### 2.1 File Breakdown by Category
| Category | Count | Size | SQLite `audio_assets` Status | Notes |
|---|---|---|---|---|
| **Active & Referenced — Dual Voice MP3** | **13** | `997,785 B` (`0.95 MB`) | `is_active = 1`, `status = 'ready'`, `provider = 'gemini'`, `mime_type = 'audio/mpeg'` | `7` `vi-north` + `6` `vi-south` (out of `146` required) |
| **Active & Referenced — Legacy WAV** | **12** | *(included in `.wav` total)* | `is_active = 1`, `status = 'ready'`, `provider = 'local-fallback'`, `mime_type = 'audio/wav'` | `12 / 12` Legacy WAV active (`logical_voice_id = ''`) |
| **Inactive in SQLite** | **0** | `0 B` | `is_active = 0` | No inactive rows in `audio_assets` |
| **Unreferenced — Historical WAV (Current Entities)** | **57** | *(included in `.wav` total)* | Not in `audio_assets` | Earlier content-hash `.wav` renders matching current `booths`/`products` IDs |
| **Unreferenced — Historical/Test WAV (Past Entities)** | **1,085** | *(included in `.wav` total)* | Not in `audio_assets` | UUID-suffixed IDs (e.g. `prod-00194bcf-7`, `v28-booth-013`), exact fallback sizes (`115,244 B` / `62,444 B` / `67,244 B`) |
| **Unreferenced — Temporary Files (`.tmp`)** | **3** | `345,732 B` (`0.33 MB`) | Not in `audio_assets` | Interrupted atomic writes from earlier runs (`15:21` & `15:53`) |
| **Unreferenced MP3** | **0** | `0 B` | — | Zero orphan MP3s |
| **Missing on Disk** | **0** | `0 B` | — | All `25` active SQLite `storage_key` records exist on disk |

- **Snapshot / Draft Table References:** `exhibition_versions`, `exhibition_version_booths`, `exhibition_version_booth_slots`, `exhibition_version_booth_meta`, `booths`, `products`, `booth_faqs` store `0` direct audio filenames or `aud-*` IDs; audio is resolved dynamically by `(entity_type, entity_id, slot_key, logical_voice_id)` via `audio_assets`.
- **Policy Compliance:** No files were deleted; unreferenced `.wav` files are historical/superseded local-fallback artifacts, not automatically treated as trash.

---

## 3. BATCH PERSISTENCE ARCHITECTURE (TASK 3)

### 3.1 Why `batch_progress.json` is in Antigravity Scratch & `audio_batch_jobs` has `0` Records
- **Phase 7B Batch Execution Script:** Ran as an external standalone script in Antigravity scratch (`C:\Users\QUOC SIEU\.gemini\antigravity\brain\ce413185-e4e3-4e1a-80b0-8368947f31a0\scratch\phase7b_batch_checkpoint\batch_progress.json`), invoking single-item generation rather than `V28AudioBatchManager.startBatch()`.
- **Production `V28AudioBatchManager` (`BE/src/services/v28/tts/audioBatchManager.ts`):** Uses SQLite table `audio_batch_jobs` and enforces a Voice Approval gate (`audio_voice_approvals` table, currently **`0` records**). Because Phase 7B bypassed `V28AudioBatchManager`, `audio_batch_jobs` has **`0` records**.

### 3.2 Architecture Comparison
| Aspect | Phase 7B Script (`batch_progress.json`) | Production `V28AudioBatchManager` (`audioBatchManager.ts`) |
|---|---|---|
| **Job State Storage** | Static JSON file in Antigravity scratch | SQLite `audio_batch_jobs` + `audio_assets` |
| **Voice Approval Gate** | Bypassed | Enforced (`audio_voice_approvals`) |
| **429 / `quota_exhausted` Handling** | Stopped immediately (`0` retries) | **BUG:** Not in `isFatalProviderError()`; retries 429 `2` times (`maxTransientRetries = 2`) and only pauses after `2` consecutive failed items (`6` wasted 429 calls) |
| **Dual-Voice (`logicalVoiceId`) Persistence** | Tracked per job in JSON | **BUG:** `logical_voice_id` is NOT stored in `audio_batch_jobs`; `resumeJob()` omits `logicalVoiceId` |
| **Backend / Machine Restart Recovery** | Manual script re-run | **BUG:** No startup recovery; jobs interrupted while `status = 'running'` stay `'running'` in SQLite while `activeControllers` is empty, and `resumeJob()` rejects `'running'` with HTTP `400` |
| **Scratch-Independent Resume** | Fails if scratch deleted | Independent of scratch (reads SQLite `audio_assets` + `audio_batch_jobs`) |

---

## 4. CHECKPOINT RECONCILIATION

- **Why `batch_progress.json` still lists `booth:booth-nordic-living:welcome` (`vi-north`) as `failed`:**
  - `batch_progress.json` was written at `23:02:54` when the batch hit HTTP `429`.
  - Later, at `23:39:35`, the canary run generated `aud-0391332f9198` (`booth:booth-nordic-living:welcome`, `vi-north`, `gemini`, `audio/mpeg`, `is_active = 1`) directly into SQLite `audio_assets` and `BE/data/v28_audio/` without updating `batch_progress.json`.
- **Source of Truth:** **SQLite `audio_assets` (paired with `BE/data/v28_audio/` on disk)** is the authoritative source of truth.
- **Reconciliation Result:**
  - `V28AudioBatchManager.estimateBatch()` checks `item.status === 'ready' && !item.needsUpdate` and skips already-ready assets, so it will **not** regenerate `13/146` READY assets (including `aud-0391332f9198`).
  - Remaining work is **`133 / 146`** (`66` `vi-north`, `67` `vi-south`), starting with `booth:booth-nordic-living:welcome` (`vi-south`).

---

## 5. ADMIN PRODUCTION READINESS & BASELINE PROTECTION (TASK 4)

- **Audio Baseline Preserved:** `13/146` Dual Voice MP3 READY, `133` MISSING, `12/12` Legacy WAV active.
- **SQLite Backups Preserved:** `expo_v28_dev_pre_batch.db` and `expo_v28_dev_pre_resume.db` untouched in `phase7b_batch_checkpoint`.
- **Regression Suite Verification (`npm test`):**
  - Full root run (`npm test`): `73/74` files (`296/297` tests) passed; `FE/src/__tests__/movementAndPathfinding.test.ts` had 1 timing assertion (`p99 = 20.82ms` vs `< 16ms`) under 8-worker CPU contention.
  - Re-running `npx vitest run FE/src/__tests__/movementAndPathfinding.test.ts` without parallel worker contention: **`38/38` tests PASS**.
  - Baseline `297/297` tests confirmed intact.
- **Admin Production Readiness:** **NOT READY** for unattended Dual-Voice batch resume via Admin UI until the 3 architectural gaps in `V28AudioBatchManager` (Section 6 & 7) are fixed.

---

## 6. REMAINING BLOCKERS

1. **External Quota / Billing Blocker:** Google TTS quota/tier/budget for the `GEMINI_API_KEY` in `BE/.env` is unverified (previous Free Tier key hit `RPD = 10` on `gemini-3.8-flash-tts`).
2. **Batch Manager 429 Retry Bug:** `V28AudioBatchManager` retries HTTP `429` (`quota_exhausted` / `rate_limit`) instead of pausing immediately on first `429`.
3. **Batch Manager Restart Recovery Gap:** `V28AudioBatchManager` has no startup reconciliation to transition orphaned `'running'` jobs in SQLite to `'paused'` after a Backend/machine restart.
4. **Batch Manager Dual-Voice Resume Gap:** `audio_batch_jobs` does not persist `logical_voice_id`, causing `resumeJob()` to lose `vi-north` / `vi-south` scope.

---

## 7. RECOMMENDED MINIMAL FIXES (FOR APPROVAL BEFORE EDITING)

1. **Immediate Pause on `429` (`BE/src/services/v28/tts/audioBatchManager.ts`):**
   - Update `isFatalProviderError(err)` (or add `isQuotaOrRateLimitError(err)`) to match `kind === 'quota_exhausted'`, `kind === 'rate_limit'`, `statusCode === 429`, and `msg.includes('429')` so `executeJob()` does **0 retries** and pauses immediately on the first `429`.
2. **Startup Recovery for Interrupted Jobs (`BE/src/services/v28/tts/audioBatchManager.ts`):**
   - Add a `recoverInterruptedJobs()` method called on `V28AudioBatchManager` initialization (or server boot) that marks any `audio_batch_jobs` row with `status IN ('running', 'queued')` (when not in `activeControllers`) as `status = 'paused'` with `pause_reason = 'Backend restarted while batch was running; ready to resume.'`.
3. **Persist `logical_voice_id` in `audio_batch_jobs` (`BE/src/database/v28Database.ts` & `audioBatchManager.ts`):**
   - Add additive column `logical_voice_id TEXT NOT NULL DEFAULT ''` to `audio_batch_jobs`, save `params.logicalVoiceId || ''` in `startBatch()`, and pass it back into `estimateBatch()` and `executeJob()` in `resumeJob()`.
4. **Reconcile & Retire Scratch Dependency:**
   - Run all future batches through `V28AudioBatchManager` (after seeding/approving `vi-north` and `vi-south` in `audio_voice_approvals`) so SQLite `audio_assets` + `audio_batch_jobs` remain the sole source of truth regardless of Antigravity scratch state.
