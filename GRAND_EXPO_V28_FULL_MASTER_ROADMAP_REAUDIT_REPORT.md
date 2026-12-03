# GRAND EXPO V28 — FULL MASTER ROADMAP RE-AUDIT REPORT (PHASE 1–8)

- **Audit Timestamp:** `2026-12-02 14:55 +07:00`
- **Mode:** **READ-ONLY AUDIT & VERIFICATION** (không sửa source code, không tạo thêm audio, không gọi Gemini, không ghi đè DB/Production, không commit/push).

---

## I. PHASE 0 — WORKSPACE & ENVIRONMENT RECONCILIATION

| Hạng mục | Giá trị thực tế xác minh trên máy hiện tại |
|---|---|
| **Operating System** | `Microsoft Windows NT 10.0.26300.0` (Windows) |
| **Hostname** | `DESKTOP-N2I732A` |
| **Workspace Path** | `E:\Lập trình\MatBaoWS\exhibition-github` |
| **Git Repository** | `https://github.com/Quocsieu/exhibition.git` (`origin`) |
| **Git Branch / HEAD** | `main` @ `2bc78d35f3b77c7673f38f2dab6776ebf6797577` (`2bc78d3`) |
| **Remote HEAD (`origin/main`)** | `2bc78d35f3b77c7673f38f2dab6776ebf6797577` (`0` ahead, `0` behind) |
| **Node.js Version** | `v22.20.0` |
| **FFmpeg** | System `ffmpeg` không có trong `PATH`; Backend dùng `ffmpeg-static` (`^5.3.0`) trong `BE/package.json` |
| **Database Path** | `BE/data/expo_v28_dev.db` (`PRAGMA integrity_check: ok`, `foreign_key_check: []`) |
| **Audio Storage Path** | `BE/data/v28_audio/` (`1,575` files, `175,835,665` bytes) |
| **BE / FE Runtime** | **STOPPED** (không có process trên `:4000`, `:4175`, `:4176`, `:5173`) |
| **Background Workers** | **IDLE** (`audio_batch_jobs: 0` records) |
| **Docker / PostgreSQL** | **STOPPED / NOT AVAILABLE** (Docker daemon chưa chạy, `psql` chưa có trong `PATH`, port `:5432` không mở) |
| **Environment (`BE/.env`)** | Chỉ có `GEMINI_API_KEY` (length=53, không in secret); **không** có `DATABASE_URL` / `CLOUD_DB_URL` |

### Đối chiếu hai môi trường (Ubuntu vs Windows)
- **Ubuntu (`/home/binhphan/Downloads/exhibition-github`):** Không thể truy cập trực tiếp từ máy Windows này. Mọi số liệu Ubuntu (`144` active products, `30` active booths, `8/288` product audio READY, `599` legacy WAV trong DB, `1,567` WAV trên đĩa, `321/321` tests PASS) là dữ liệu lịch sử độc lập trên máy Ubuntu; **database, thư mục audio và runtime logs không đồng bộ qua Git**.
- **Windows (`E:\Lập trình\MatBaoWS\exhibition-github`):** Có **`12`** active demo products, **`20`** active booths, **`13`** Gemini MP3 READY (trong đó **`2`** product audio), **`12`** legacy WAV active trong DB, **`1,575`** files trên đĩa (`1,551` `.wav`, `13` `.mp3`, `11` `.tmp`), và **`320/321`** Vitest PASS (lỗi `EPERM` symlink trên Windows tại `v28Phase4AudioMigration.test.ts`).

---

## II. PHASE 1 — GEMINI PROVIDER & CANARY

- **Implementation:** Đầy đủ tại [`regionalVoicePresets.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/tts/regionalVoicePresets.ts), `geminiTtsProvider.ts`, `audioTranscoder.ts`, `audioCacheService.ts`:
  - Model `gemini-3.8-flash-tts`, voice `Aoede`, `apiMode: 'interactions'`, V1 (`vi-south`), V2 (`vi-north`, default).
  - `styleHash` (`computeVoiceStyleHash`), `contentHash`, strict `logicalVoiceId` isolation (không fallback giọng khi thiếu), FFmpeg MP3 48 kbps mono.
- **Dữ liệu Canary thực tế trên đĩa & DB (`BE/data/expo_v28_dev.db`):**
  - Toàn bộ **`13/13`** bản ghi Gemini MP3 `status = 'ready'`, `mime_type = 'audio/mpeg'`, `model_id = 'gemini-3.8-flash-tts'`, `voice_id = 'Aoede'` đều khớp file `.mp3` trên đĩa (`50,589 B` – `118,701 B`).
  - Playback HTTP `200`/`304`, `ETag`, `Cache-Control: immutable`, `0` Gemini calls khi playback đã được nghiệm thu trong Chrome ở Phase 7 trước `2bc78d3`.
- **Unit/Integration Tests:** `v28Phase1DualVoiceConfig.test.ts`, `v28Phase61StrictVoiceIsolation.test.ts` **PASS**.
- **Kết luận Phase 1:** **`PASS`**

---

## III. PHASE 2 — SMALL BATCH & GENERATION SAFETY

- **Implementation:** [`audioBatchManager.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/tts/audioBatchManager.ts), `geminiTtsProvider.ts`, `multiProviderTtsService.ts`, [`v28Database.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/database/v28Database.ts):
  - Bounded concurrency (`1..5`, mặc định cấu hình `cfg.batchConcurrency`), `requestPacingMs`, `hard_limit`, estimated cost tracking (`estimateDualVoiceProducts`), checkpoint persistence vào SQLite (`audio_batch_jobs`), duplicate prevention, idempotent resume, `pauseJob()`/`cancelJob()`, startup `recoverInterruptedJobs()`.
  - HTTP `401`/`403`/`429` (`quota_exhausted` / `rate_limit`): `retryable: false`, dừng ngay (`0` retry), không tự đổi API key, không fallback, lưu `pause_reason` + `quota_metadata_json`.
- **Tests & Thực tế:**
  - `v28Phase2AudioCompressionAndBatch.test.ts`, `v28Phase7b3BatchPersistenceAndRecovery.test.ts`, `v28ScalePaginationAndInventory.test.ts` (tới `1,000` SP / `2,000` audio): **PASS** (dùng mocked provider).
  - Thực tế trên DB Windows: `13` Gemini MP3 đã tạo trước đó trong Phase 7B; `audio_batch_jobs` hiện = `0` records.
- **Kết luận Phase 2:** **`PASS`**

---

## IV. PHASE 3 — AUDIO PORTABILITY AUDIT

- **Kiến trúc đã triển khai trong source (`2bc78d3`):**
  - [`audioStorageAdapters.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/tts/audioStorageAdapters.ts): `PostgresAudioStorageAdapter` (bảng `expo_v28_audio_blobs(storage_key, bytes, data, updated_at)`) + `TieredAudioStorageAdapter` (Local disk cache + Postgres self-heal khi disk cache miss).
  - Audio streaming URL dùng `/api/v28/audio/:audioId/stream` + `storage_key` + `content_hash` + `style_hash`.
- **Phân biệt Mock vs Thực tế:**
  - `TieredAudioStorageAdapter` + self-heal đã được test bằng **`postgres-mock`** trong `v28Phase4AudioMigration.test.ts` (`driverName: 'postgres-mock'`).
  - **Chưa test** trên PostgreSQL thật hoặc Render redeploy thực tế.
- **Kết luận Phase 3:** **`PASS` (ở mức kiến trúc & adapter + mock test; kiểm thử PostgreSQL thật thuộc Phase 8A)**

---

## V. PHASE 4 — AUDIO MIGRATION IMPLEMENTATION

- **Implementation (`2bc78d3`):**
  - [`audioMigrationService.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/tts/audioMigrationService.ts), [`v28AudioMigrationCli.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/cli/v28AudioMigrationCli.ts), [`V28_AUDIO_MIGRATION_GUIDE.md`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/docs/V28_AUDIO_MIGRATION_GUIDE.md).
  - Hỗ trợ `export`, `dry-run`, `import --confirm`, `manifest.json` (`v28-audio-migration/v1`), SHA-256, canonical URL + SKU mapping, kiểm tra owner/content/style/checksum/MP3 header, path traversal, symlink (`lstatSync`), rollback blob khi DB lỗi, `0` Gemini calls.
- **Phân tích lỗi `v28Phase4AudioMigration.test.ts` trên Windows:**
  - Test `1–15. Isolated E2E` **PASS** (`362ms`).
  - Test `Negative & Security Tests` **FAIL** tại [`v28Phase4AudioMigration.test.ts:328`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/__tests__/v28Phase4AudioMigration.test.ts#L328) với lỗi `EPERM: operation not permitted, symlink ...`, kéo theo `EBUSY` tại `afterAll` line `76` (`neg_dst.db` chưa kịp đóng).
  - **Nguyên nhân chính xác:** **Lỗi kết hợp giữa môi trường Windows và test fixture** (Windows non-admin không cho phép `fs.symlinkSync` tạo file symlink khi chưa bật Developer Mode/Admin; không phải lỗi logic `lstatSync` trong `audioMigrationService.ts`).
- **Kết luận riêng Phase 4:**
  - **Phase 4 Local (Ubuntu / Admin):** `PASS` theo cấu trúc test E2E (`321/321` lịch sử trên Ubuntu).
  - **Phase 4 Windows Compatibility:** **`FAIL`** (`1` test `EPERM` symlink trong `v28Phase4AudioMigration.test.ts`).
  - **Phase 4 PostgreSQL Mock:** **`PASS`** (trong test E2E `1–15`).
  - **Phase 4 PostgreSQL Thực tế:** **`NOT STARTED`** (chuyển sang Phase 8A).

---

## VI. PHASE 5 — AUDIO STORAGE OPTIMIZATION

- **Code & Tests:** `v28Phase5AudioStorageOptimization.test.ts` (`2/2` PASS), `v28Phase7b2LegacyIsolation.test.ts` (`PASS`). Bảo toàn `12/12` Legacy WAV active, không phát sinh WAV thừa khi playback, strict voice isolation, `0` Gemini calls khi playback.
- **Browser & Hardware GPU Benchmark (xác minh trước `2bc78d3` trên `Intel(R) Iris(R) Xe Graphics`):**
  - Idle `55.02 FPS`, WASD `50.42 FPS`, Audio+Moving `57.39 FPS` (`P95=16.8ms`, `P99=33.4ms`, `0` long frames), Cold `P95=423.2ms`, RAM `P95=0.3ms`, IndexedDB `P95=194.0ms`, Voice Switch `P95=0.6ms`.
  - *(Lưu ý: chưa benchmark lại sau commit `2bc78d3`, tuy nhiên `2bc78d3` chỉ sửa configurator/crawler/migration, không sửa audio player hay 3D loop).*
- **Kết luận Phase 5:** **`PASS`**

---

## VII. PHASE 6 — FULL AUDIO GENERATION

- **Ghi nhận phê duyệt của người dùng (phương án B):** Tối đa 280 request mới, ngân sách ước tính tối đa 1 USD, không hard USD cap, Retry = 0, Fallback = OFF. Do đó **phê duyệt ngân sách không còn là blocker**.
- **Thực trạng xác minh trực tiếp tại workspace Windows (`BE/data/expo_v28_dev.db` & `BE/data/v28_audio/`):**
  - **Active products:** **`12`** (demo baseline; chưa import `144` SP `trienlamso.vn` vào DB local).
  - **Active booths:** **`20`**.
  - **Gemini MP3 READY:** **`13`** (`7` `vi-north`, `6` `vi-south`), trong đó **chỉ có `2` product audio** (`prod-aether-hub-x1` `vi-north` + `vi-south`), còn lại `9` booth welcome + `2` welcome.
  - **Product audio còn thiếu:** **`286 / 288`** (so với mục tiêu `144` SP × 2 giọng) hoặc **`22 / 24`** (so với `12` SP hiện tại).
  - **Batch Jobs (`audio_batch_jobs`):** `0` records. **`ai_usage_logs`:** `0` records.
  - **Migration export package:** Chưa export trên máy này.
  - *(Lưu ý đối chiếu Ubuntu: Không truy cập được máy Ubuntu lúc sáng nên trạng thái batch thực tế nếu có chạy riêng trên Ubuntu là `UNKNOWN` từ góc nhìn máy Windows, nhưng chắc chắn chưa có dữ liệu/package nào được đưa về DB Windows hoặc Git).*
- **Kết luận Phase 6:** **`NOT STARTED`** (trên DB/Storage Windows hiện tại; số product audio thực sự còn thiếu so với mục tiêu 288 là **`286`**).

---

## VIII. PHASE 7 — FULL LOCAL ACCEPTANCE

- **Đã nghiệm thu thực tế trên Chrome (`1bb5257`):** Overview / Explore / Booth Focus, Global Voice Selector (Bắc mặc định, Nam lưu qua F5), Play/Pause/Resume, Rapid Switch, Missing audio handling, GPU FPS, Cache latency, 30-min Soak (`1,803s`, `0` errors), Live `trienlamso.vn` Discovery (`144` URLs) + Audio Estimate (`52` clips).
- **Chưa nghiệm thu đầy đủ:**
  - Tự động sinh Dual-Voice audio (`autoPrepareAudio`) mới chỉ test bằng **mock** (`v28Phase7eImportToAudioPipeline.test.ts`), chưa chạy end-to-end với Gemini thật (vì Phase 6 chưa chạy trên máy này).
  - Các tính năng của `2bc78d3` (`booth logo proxy`, `empty-booth compaction prompt`, `5mb batch limit`) chưa được kiểm thử trực tiếp trên Chrome local.
  - Rehearsal migration (`v28AudioMigrationCli.ts` export/dry-run/import) chưa chạy trên DB local thật với gói 288 audio.
  - Chất lượng giọng đọc thực tế của bộ 288 product audio chưa được người dùng nghe nghiệm thu.
- **Kết luận Phase 7:** **`PARTIAL`**

---

## IX. PHASE 8A & 8B — POSTGRESQL & PRODUCTION ROLLOUT

- **Phase 8A (PostgreSQL & Production Readiness):**
  - Đã có code (`PostgresAudioStorageAdapter`, `TieredAudioStorageAdapter`, `audioMigrationService.ts`, `v28AudioMigrationCli.ts`, `V28_AUDIO_MIGRATION_GUIDE.md`) và mock test (`postgres-mock`).
  - **Chưa triển khai/kiểm thử trên PostgreSQL thật:** Docker chưa chạy, không có PostgreSQL test instance, `BE/.env` không có `DATABASE_URL`/`CLOUD_DB_URL`, chưa chạy import gói 288 audio lên Postgres.
  - **Kết luận Phase 8A:** **`PARTIAL` (chỉ có code/runbook & mock test; PostgreSQL thật `NOT STARTED`)**.
- **Phase 8B (Production Rollout Audit):**
  - `FE/src/config/apiConfig.ts` trỏ mặc định `https://exhibition-xl20.onrender.com` khi `PROD` không có `VITE_API_URL`. Repo không có `.github/workflows` hay `render.yaml`.
  - Vì không có quyền truy cập Render / Vercel / Neon / Plesk dashboard trong audit này, trạng thái deploy live trên Production là **`UNKNOWN`** (có khả năng Render Auto-Deploy đã build khi push `main`, nhưng không thể xác minh nếu không truy cập dịch vụ).
  - **Kết luận Phase 8B:** **`UNKNOWN`** (chưa triển khai rollout theo kế hoạch).

---

## X. FULL REGRESSION & GIT AUDIT

- **`npm run typecheck` (`BE` + `FE`):** **`PASS`** (`0` errors).
- **`npx vitest run --maxWorkers=2`:** **`79/80` files PASS, `320/321` tests PASS, `1` FAIL**:
  - Fail duy nhất: `BE/src/__tests__/v28Phase4AudioMigration.test.ts:328` (`EPERM: operation not permitted, symlink ...` + `EBUSY` tại `afterAll:76`).
- **`npm run build -w BE` / `FE`:** Chưa chạy lại sau pull `2bc78d3` (lần chạy PASS gần nhất ở `1bb5257`).
- **SQLite Integrity:** `PRAGMA integrity_check: ok`, `PRAGMA foreign_key_check: []`.
- **Git Verification:**
  - `main` @ `2bc78d3`, khớp 100% `origin/main`, `git status` sạch (`0` uncommitted, `0` staged, `git diff --check` sạch).
  - `1bb5257` (`08:41:10 +0700`) & `2bc78d3` (`11:25:18 +0700`) đều đã push `origin/main`. Không có nguy cơ lộ secret trong Git.

---

## XI. FINAL MASTER ACCEPTANCE MATRIX

| Phase | Implementation | Unit Test | Integration | Real E2E | Data Integrity | Commit | Push | Final Status | Blocker |
|---|---|---|---|---|---|---|---|---|---|
| **Phase 1** | Có | PASS | PASS | PASS (13 Canary) | PASS | `1bb5257` | `origin/main` | **PASS** | Không |
| **Phase 2** | Có | PASS | PASS (Mock) | PASS (Small batch) | PASS | `1bb5257` | `origin/main` | **PASS** | Không |
| **Phase 3** | Có | PASS | PASS (Mock) | PARTIAL | PASS | `2bc78d3` | `origin/main` | **PASS** | Postgres thật thuộc 8A |
| **Phase 4** | Có | PASS | **FAIL (Win EPERM)** | NOT STARTED | PASS | `2bc78d3` | `origin/main` | **FAIL (Win) / PARTIAL** | `EPERM` symlink trên Windows |
| **Phase 5** | Có | PASS | PASS | PASS (Chrome+GPU) | PASS | `1bb5257` | `origin/main` | **PASS** | Không |
| **Phase 6** | Có | N/A | N/A | NOT STARTED | Baseline (2/288 SP) | N/A | N/A | **NOT STARTED** | Chưa import 144 SP & chạy batch trên máy này |
| **Phase 7** | Có | PASS | PARTIAL | PARTIAL | PASS | `1bb5257`, `2bc78d3` | `origin/main` | **PARTIAL** | Chưa test `2bc78d3`, real audio 288 & migration rehearsal |
| **Phase 8A** | Có | PASS (Mock) | NOT STARTED (Real PG) | NOT STARTED | N/A | `2bc78d3` | `origin/main` | **PARTIAL** | Docker/PostgreSQL chưa chạy |
| **Phase 8B** | N/A | N/A | N/A | UNKNOWN | N/A | N/A | N/A | **UNKNOWN** | Chưa có quyền kiểm tra Render/Neon live |

---

## XII. FINAL CONCLUSION & NEXT ACTION PLAN

1. **Dự án thực sự đã hoàn thành đến Phase nào?** Hoàn thành đầy đủ & nghiệm thu liên tục đến **Phase 5** (riêng **Phase 4** mới `PASS` trên Ubuntu/mock, đang `FAIL` 1 test symlink trên Windows).
2. **Phase cao nhất đã PASS liên tục từ Phase 1:** Nếu xét trên Windows hiện tại: **Phase 1 → Phase 3** (`PASS`), **Phase 4** đang **FAIL** do `EPERM` symlink, **Phase 5** **PASS**.
3. **Phase nào có implementation nhưng chưa nghiệm thu?** **Phase 4** (Windows + Real Postgres), **Phase 6** (chưa chạy 280 product audio), **Phase 7** (chưa nghiệm thu `2bc78d3` + full 288 audio), **Phase 8A** (chưa chạy trên PostgreSQL thật).
4. **Có bao nhiêu audio thực tế trên tổng mục tiêu 288?** **`2 / 288` product audio** (`1` Bắc + `1` Nam) trên DB Windows hiện tại (cộng thêm `11` booth/welcome MP3 = `13` Gemini MP3 tổng).
5. **Batch chạy từ sáng đã thực hiện đến đâu?** Trên máy Windows này: **chưa chạy** (`audio_batch_jobs: 0`, `ai_usage_logs: 0`). Trên máy Ubuntu lúc sáng: không truy cập được từ đây nên trạng thái đồng bộ sang máy này là **chưa có**.
6. **Có công việc nào vẫn đang chạy không?** **Không.**
7. **Source code nào đã commit/push?** Toàn bộ code của Phase 1–5, 7 (G1/G2), 8A tooling (`1bb5257` & `2bc78d3`) đã commit & push lên `origin/main`.
8. **Source code nào chưa commit/push?** **Không có** (`git status` sạch).
9. **Có lỗi regression nào không?** **Có 1 test fail trên Windows:** `BE/src/__tests__/v28Phase4AudioMigration.test.ts:328` (`EPERM: operation not permitted, symlink`).
10. **Có khác biệt dữ liệu giữa Windows và Ubuntu không?** **Có rất lớn:** Windows chỉ có `12` SP demo & `2` product MP3; Ubuntu có `144` SP & `8` product MP3 baseline (vì DB/audio không sync qua Git).
11. **Cần sửa hoặc hoàn thiện những gì?**
    1. Sửa test fixture symlink trong `v28Phase4AudioMigration.test.ts` để tương thích Windows non-admin (đạt `321/321` PASS).
    2. Thực hiện **Phase 6** (import 144 SP từ `trienlamso.vn` -> chạy batch tối đa 280 audio theo phương án B đã duyệt -> export migration package).
    3. Hoàn tất **Phase 7** (test `2bc78d3` trên Chrome + migration rehearsal + xác nhận chất lượng giọng).
    4. Thực hiện **Phase 8A** trên Docker/PostgreSQL thật.
12. **Chính xác phải tiếp tục từ Phase nào?**
    - **Bước kỹ thuật nhỏ ngay trước tiên:** Đóng lỗi Windows test ở **Phase 4** (`v28Phase4AudioMigration.test.ts`).
    - **Phase nghiệp vụ tiếp theo:** **Phase 6 (Full Audio Generation)**, sau đó **Phase 7** → **Phase 8A** → **Phase 8B**.
