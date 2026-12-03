# GRAND EXPO V28 — FINAL HANDOVER REPORT

- **Date:** `2026-12-03 01:36 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + local fixes)

---

## 1. PHÂN BIỆT RÕ CÁC MỐC NGHIỆM THU

1. **Technical PASS:** **ĐẠT** (`typecheck`, `BE/FE build`, `82/82` test files, `327/327` tests, `git diff --check`, SQLite `integrity_check: ok`, `foreign_key_check: []`).
2. **Real Dataset & UX Polish PASS:** **ĐẠT** (`144/144` products / `8` categories cho `company-b646a2b5`, Draft `ver-d21dad3b03`, `48` booths (`27` filled, `21` empty), Chrome A/B FPS `-0.55%`, `1,815s` soak test `60.34 FPS`, Phase 13 UX fixes `UX-01,02,03,05,07` verified).
3. **Real Audio Migration PASS:** **ĐẠT** (`288/288` Gemini Dual Voice MP3s exported, dry-run, imported vào PostgreSQL 16 `grand-expo-pg-test`, `100%` SHA256 & BYTEA, idempotency, PG/BE restart & self-healing, HTTP 200/304).
4. **Human Voice Acceptance:** **PENDING_USER_LISTENING** (người dùng cần mở Draft preview `/?world=dynamic&previewVersionId=ver-d21dad3b03` để nghe xác nhận chất lượng giọng Bắc/Nam).
5. **Production Readiness:** **READY** (đã có `V28_PRODUCTION_AUDIO_MIGRATION_RUNBOOK.md`, migration package sạch và Git release preflight).
6. **Production Deployment:** **NOT_EXECUTED** (chưa publish Draft, chưa commit/push, chưa deploy Render/Plesk, chưa chạm Neon Production).

---

## 2. KEY ARTIFACTS & PATHS

- **Audio Migration Package (`290` items = `288` company + `2` demo):** `C:\Users\QUOC SIEU\.gemini\antigravity\brain\fb2ebc19-79e2-4a31-a15d-bdc276f7b6ed\scratch\phase6c_audio_migration_package`
- **288 Audio SHA256 Manifest:** `C:\Users\QUOC SIEU\.gemini\antigravity\brain\fb2ebc19-79e2-4a31-a15d-bdc276f7b6ed\scratch\phase6c_final_sha256_manifest.json`
- **Final WAL-Safe DB Backup:** `C:\Users\QUOC SIEU\.gemini\antigravity\brain\fb2ebc19-79e2-4a31-a15d-bdc276f7b6ed\scratch\phase9_final_backup\expo_v28_dev.db` (`61bd7b21eff423a54e420cfd102d84f994c20fafba93ece069a37d50632da6b6`)
- **Production Runbook:** [V28_PRODUCTION_AUDIO_MIGRATION_RUNBOOK.md](file:///E:/Lập%20trình/MatBaoWS/exhibition-github/V28_PRODUCTION_AUDIO_MIGRATION_RUNBOOK.md)
- **Phase 6 Report:** [GRAND_EXPO_V28_PHASE_6_FULL_AUDIO_GENERATION_REPORT.md](file:///E:/Lập%20trình/MatBaoWS/exhibition-github/GRAND_EXPO_V28_PHASE_6_FULL_AUDIO_GENERATION_REPORT.md)
- **Phase 7 Report:** [GRAND_EXPO_V28_PHASE_7_FULL_REAL_DATASET_ACCEPTANCE_REPORT.md](file:///E:/Lập%20trình/MatBaoWS/exhibition-github/GRAND_EXPO_V28_PHASE_7_FULL_REAL_DATASET_ACCEPTANCE_REPORT.md)
- **Phase 8A Report:** [GRAND_EXPO_V28_PHASE_8A_FULL_REAL_AUDIO_MIGRATION_REPORT.md](file:///E:/Lập%20trình/MatBaoWS/exhibition-github/GRAND_EXPO_V28_PHASE_8A_FULL_REAL_AUDIO_MIGRATION_REPORT.md)

---

## 3. GIT RELEASE PREFLIGHT (CHƯA COMMIT/PUSH)

- **Branch hiện tại:** `main` (`2bc78d3`, `0` ahead / `0` behind `origin/main`).
- **Safe Release Branch đề xuất:** `release/v28-dual-voice-audio`
- **Commit Message đề xuất:** `feat(v28): finalize full dual-voice dataset and audio migration readiness`
- **Files được phép stage:** `11` modified source/test/config files + `originRateLimiter.ts` + `v28CrawlerRateLimitAndRecovery.test.ts` + `V28_PRODUCTION_AUDIO_MIGRATION_RUNBOOK.md` + các báo cáo `GRAND_EXPO_V28_*.md`.
- **Files TUYỆT ĐỐI KHÔNG stage:** `.env`, `.admin_token_secret`, `.crawler_origin_state.json`, `BE/data/*.db*`, `BE/data/v28_audio/`, `BE/data/product-images/`, backups, `node_modules`, `dist`, scratch files, logs.

---

## 4. ROLLBACK INSTRUCTIONS & REMAINING BLOCKERS

- **Rollback Local DB:** Dừng BE server → xóa `BE/data/expo_v28_dev.db-wal` & `-shm` → copy `expo_v28_dev.db` từ `scratch/phase9_final_backup` (hoặc `scratch/phase6b_pre_import_backup` để về trước Phase 6B) → kiểm tra `PRAGMA integrity_check`.
- **Remaining Blockers trước khi Production Go-Live:**
  1. **Human Voice Acceptance** (người dùng nghe thử trên Draft `ver-d21dad3b03`).
  2. **Explicit Authorization** để commit/push nhánh `release/v28-dual-voice-audio`, chạy Neon Production migration (Phase 8B), deploy Render/Plesk và Publish Draft.
