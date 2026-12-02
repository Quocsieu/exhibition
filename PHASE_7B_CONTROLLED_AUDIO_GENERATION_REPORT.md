# GRAND EXPO V28 — PHASE 7B: CONTROLLED AUDIO GENERATION REPORT

- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`)
- **Date:** 2026-12-01
- **Final Status:** **`PARTIAL PASS`** *(6 new clips generated and validated -> `12/146` READY; stopped cleanly with 0 retries on Google Free Tier daily limit `GenerateRequestsPerDayPerProjectPerModel-FreeTier = 10` RPD; `134/146` remain pending in checkpoint).*
- **Current Status:** **`BLOCKED` (Stopped at Task 1 — Pre-Resume Quota & Budget Verification)**
- **Boundary Compliance:** Zero Google TTS calls in this run; zero billing activation; production Neon DB untouched; no commit/push/deploy.

---

## 1. BASELINE PROTECTION
## 1. BASELINE PROTECTION & PRE-RESUME BACKUP (TASK 0 — PASS)

- Preserved RC2 Performance Optimization, Phases 0–7B, Global Voice Manager, Strict Voice Isolation, Intelligent Preloading, RAM/IndexedDB/HTTP cache, 3D quality (`balanced`, `dpr: 1`), `6` previous pilot clips, and `11` remaining `local-fallback` WAV assets (`booth-ecovita-craft:welcome` was cleanly superseded by real Gemini MP3).
- Zero production Neon DB changes, zero billing activation, zero commit/push/deploy.
- **New WAL-Safe SQLite Backup (`VACUUM INTO`):** `C:\Users\QUOC SIEU\.gemini\antigravity\brain\ce413185-e4e3-4e1a-80b0-8368947f31a0\scratch\phase7b_batch_checkpoint\expo_v28_dev_pre_resume.db`
  - Size: `421,888 B` | SHA-256: `afab1a031b56e3e2eaf591da0b05c6b9356d0b8b163c0a509d392349f5aa4dc1` | `integrity_check: ok`
  - Previous backup `expo_v28_dev_pre_batch.db` preserved untouched.
- **Verified Baseline Coverage:**
  - Dual Voice MP3 READY: **`13 / 146`** (`7` `vi-north`, `6` `vi-south`) — includes `aud-0391332f9198` (`booth:booth-nordic-living:welcome` `vi-north`)
  - Dual Voice MISSING: **`133 / 146`** (`66` `vi-north`, `67` `vi-south`)
  - Legacy WAV Active: **`12 / 12`**
  - Regression Baseline: `74/74` test files (`297/297` tests) PASS (Phase 7B.2)

---

## 2. LOCAL BACKUP / CHECKPOINT
## 2. TASK 1 — COMPANY API KEY & QUOTA VALIDATION (`BLOCKED`)

- **WAL-Safe SQLite Backup (`VACUUM INTO`):** `C:\Users\QUOC SIEU\.gemini\antigravity\brain\ce413185-e4e3-4e1a-80b0-8368947f31a0\scratch\phase7b_batch_checkpoint\expo_v28_dev_pre_batch.db`
  - Size: `397,312 B` | SHA-256: `0439aebc9876ac6b5095778efb0d458b0af69dc767128618d79577e9c88c8456` | `integrity_check: ok`
- **Batch Progress Checkpoint:** `C:\Users\QUOC SIEU\.gemini\antigravity\brain\ce413185-e4e3-4e1a-80b0-8368947f31a0\scratch\phase7b_batch_checkpoint\batch_progress.json` (contains all completed, failed, and `133` remaining pending jobs).
- **Runtime Configuration:**
  - `BE/.env` (`GEMINI_API_KEY` present, `DATABASE_URL` / `CLOUD_DB_URL` absent)
  - Backend `http://localhost:4000`: `health = ok`, `storageDriver = local_fs`, `gemini.configured = true`, `gemini.enabled = true`, `defaultModel = gemini-3.8-flash-tts`.
- **Blocker (Why Batch Was Not Started):**
  - **Project Tier, RPM, RPD, TPM, and Approved Company Budget** for the new company `GEMINI_API_KEY` are currently **`UNKNOWN`** (cannot be verified without Google Cloud / AI Studio Quota & Billing Dashboard data or explicit user confirmation).
  - Per Task 1 rule (*"Nếu chưa xác minh được quota hoặc quyền sử dụng ngân sách, báo cáo blocker và dừng trước khi chạy batch"*), execution stopped before Task 2 with **0** Google TTS requests sent.

---

## 3. BATCH CONFIGURATION
## 3. RESUME READINESS (NEXT TARGET WHEN APPROVED)

- **Concurrency:** `1` (FFmpeg `TTS_TRANSCODE_CONCURRENCY=1`)
- **Pacing:** Minimum `15,000 ms` (`15s`) between start of consecutive Google TTS requests
- **Hard Cap:** `140` requests | **Retries:** `0` (`TTS_MAX_RETRIES=0`) | **Fallback:** Disabled (`allowFallback: false`)
- **Model / Voice / Codec:** `gemini-3.8-flash-tts` (`interactions`), `Aoede` (`vi-north` V2 & `vi-south` V1), MP3 48 kbps mono (`audio/mpeg`)
- **Order:** Pairwise North + South -> Booth `welcome` -> Assigned `product` -> Booth `company_intro` -> Booth `closing`.
- **Next Pending Job:** `booth:booth-nordic-living:welcome` (`vi-south`, V1, `Aoede`, `gemini-3.8-flash-tts`, MP3 48 kbps mono)
- **Estimated One-Time Cost for `133` Remaining Clips (if Paid Tier 1):** `~$0.41 USD` (estimated only, based on `12.95s` avg clip duration and `$0.50/1M` input + `$9.00/1M` audio output tokens).

---

## 4. QUOTA STATUS (VERIFIED FROM GOOGLE 429 METADATA)
## 4. REQUIRED USER CONFIRMATION TO UNBLOCK TASK 2

- **`quotaId`:** `GenerateRequestsPerDayPerProjectPerModel-FreeTier`
- **`quotaMetric`:** `generativelanguage.googleapis.com/generate_content_free_tier_requests`
- **`quotaDimensions`:** `{ location: "global", model: "gemini-3.8-flash-tts" }`
- **`quotaValue` (RPD):** **`10` requests/day** on Free Tier
- **`RetryInfo.retryDelay`:** **`57,419s`** (`15h 56m 59s` until daily reset)
- **RPM / TPM:** Not triggered (`15s` pacing stayed under RPM; daily RPD=10 was the hard ceiling).

---

## 5. ACTUAL GOOGLE REQUEST COUNT

- **Batch Run (`task-4810`):** `7` HTTP requests (`6` succeeded `200 OK`, `1` hit `429 quota_exhausted`, `0` retries).
- **Canary Run (`task-4774`):** `1` HTTP request (`200 OK`).
- **Total Phase 7B Requests Consumed:** `8` (`1` canary + `7` batch).

---

## 6. COMPLETED JOBS (`12 / 146` READY)

| # | Target | Audio ID (`vi-north`) | Size / Dur (`vi-north`) | Audio ID (`vi-south`) | Size / Dur (`vi-south`) |
|---|---|---|---|---|---|
| 1 | `welcome:welcome:welcome` (Pilot) | `aud-7acc6444b0af` | `58,797 B` / `9.9s` | `aud-fc7316b0f321` | `63,405 B` / `10.7s` |
| 2 | `booth:booth-aether-tech:welcome` (Pilot) | `aud-695143e4b469` | `50,589 B` / `8.5s` | `aud-106cb52947f4` | `57,645 B` / `9.7s` |
| 3 | `product:prod-aether-hub-x1:intro` (Pilot+Canary) | `aud-606055f0d77d` | `111,933 B` / `18.7s` | `aud-e54c8561d7eb` | `118,701 B` / `19.9s` |
| 4 | `booth:booth-ecovita-craft:welcome` (**New**) | `aud-862a03844bed` | `73,773 B` / `12.4s` | `aud-bcf6174a6053` | `67,725 B` / `11.4s` |
| 5 | `booth:booth-kinetix-robotics:welcome` (**New**) | `aud-2982221ac37a` | `69,741 B` / `11.7s` | `aud-2ae6ff1cc6c7` | `82,557 B` / `13.9s` |
| 6 | `booth:booth-lumina-design:welcome` (**New**) | `aud-5760b7a11f17` | `83,853 B` / `14.1s` | `aud-8081fedda3c1` | `86,589 B` / `14.5s` |

---

## 7. FAILED / PENDING JOBS

- **Failed at Quota Stop (`1`):** `booth:booth-nordic-living:welcome` (`vi-north`) — HTTP `429` (`GenerateRequestsPerDayPerProjectPerModel-FreeTier`, `limit: 10`).
- **Remaining Pending (`134` clips total):** `booth-nordic-living` (`vi-north`/`vi-south`) + `15` remaining booth `welcome` pairs (`30`) + `11` remaining `product` pairs (`22`) + `20` booth `company_intro` pairs (`40`) + `20` booth `closing` pairs (`40`).

---

## 8. AUDIO COVERAGE MATRIX

- **Total Required:** `146` (`73` narrations × `2` voices)
- **READY:** **`12 / 146`** (`6` `vi-north`, `6` `vi-south`)
- **MISSING:** **`134 / 146`** (`67` `vi-north`, `67` `vi-south`)
- **STALE / INVALID:** `0` / `0`

---

## 9. ACTUAL STORAGE SIZE & 10. GENERATION PERFORMANCE

- **Total Gemini MP3 Storage (`12` clips):** **`925,308 B`** (`903.6 KB`; `464,238 B` newly added in this batch).
- **Batch Performance (`6` new clips, `90s` total elapsed w/ 15s pacing):** Average **`5,667.5 ms`**, P95 **`6,297.5 ms`**.

---

## 11. AUDIO VALIDATION (`phase7b_post_batch_validate.mjs`)

- `sqliteIntegrity`: **`ok`**
- `allValidMp3`: **`true`** (`12/12` valid MP3 magic bytes & sizes)
- `allHttp200And304`: **`true`** (`12/12` return `200` + `304 Not Modified` on `If-None-Match`)
- `zeroDuplicates`: **`true`** (`0` duplicate `audioId` or `(entityType, entityId, slotKey, voice)`).

---

## 12. REGRESSION RESULTS (AFTER BATCH)

- `npm run typecheck`: **PASS** (`TC=0`)
- `npm run build -w BE`: **PASS** (`BE=0`)
- `npm run build -w FE`: **PASS** (`FE=0`)
- `VITE_API_URL=http://localhost:4000 npx vite build --outDir dist-local-qa`: **PASS** (`QA=0`)
- `npx vitest run --maxWorkers=2`: **PASS** (`VT=0`, **73/73 test files**, **296/296 tests passed**, `138.19s`).

---

## 13. LISTENING QA URL

- Interactive 12-clip selector (by Booth / Narration / North–South voice, `0` Google TTS calls): http://127.0.0.1:4176/
- 3D Local Preview: http://127.0.0.1:4175/?dualVoice=on

---

## 14. REMAINING BLOCKERS & 15. RESUME INSTRUCTIONS

- **Blocker:** Google Free Tier daily limit for `gemini-3.8-flash-tts` is **`10` requests/day** (`retryDelay: 57,419s` ~ `15h 56m 59s`). At `10` RPD, completing `134` clips on Free Tier requires `14` daily cycles, whereas **Paid Tier 1** (if approved by user) can complete all `134` clips in ~35 minutes (`15s` pacing).
- **Resume:** After quota resets (or Tier 1 billing is approved by user), re-run `scratch/run_phase7b_batch.mjs` — it automatically skips the `12` READY clips and resumes from `booth:booth-nordic-living:welcome` (`vi-north`).

---

## 16. FINAL STATUS

- **`PARTIAL PASS`** — Batch controller, validation, checkpointing, and `73/73` (`296/296`) regression all **PASS**; `12/146` READY, `134/146` pending Google daily quota reset or Paid Tier 1 approval. Stopped before Phase 7C.
Please confirm:
1. The company project's **Tier** (Free Tier vs Paid Tier 1) and **RPM / RPD / TPM** limits from Google AI Studio / GCP Dashboard.
2. Explicit authorization of the **budget** (e.g., up to `~$0.50–$1.00 USD` for Paid Tier 1, or Free Tier daily cap) and permission to resume up to `133` requests (`concurrency = 1`, `pacing >= 15s`, `0` retries).
