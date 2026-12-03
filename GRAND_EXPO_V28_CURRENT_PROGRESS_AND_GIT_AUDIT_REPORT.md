# GRAND EXPO V28 — CURRENT PROGRESS & GIT AUDIT REPORT

- **Audit Timestamp:** `2026-12-02 14:48 +07:00`
- **Official Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github`
- **Repository:** `https://github.com/Quocsieu/exhibition.git` (`origin`)
- **Branch & HEAD:** `main` @ `2bc78d35f3b77c7673f38f2dab6776ebf6797577` (`2bc78d3`, khớp 100% với `origin/main`)
- **Mode:** **READ-ONLY AUDIT** (không sửa source code, không tạo Gemini audio, không ghi DB/Production, không commit/push).

---

## TASK 1 — WORKSPACE & RUNTIME AUDIT

| Hạng mục | Trạng thái thực tế | Bằng chứng xác minh |
|---|---|---|
| **Workspace** | `E:\Lập trình\MatBaoWS\exhibition-github` | Working directory & Git root |
| **Git Branch / HEAD** | `main` @ `2bc78d3` (`origin/main` = `2bc78d3`) | `git branch -vv`, `git ls-remote --heads origin` |
| **Backend Process (`:4000`)** | **STOPPED** (không có process lắng nghe port `4000`) | `netstat -ano` + `Win32_Process` |
| **Frontend Preview (`:4175` / `:4176` / `:5173`)** | **STOPPED** (không có process Vite/preview) | `netstat -ano` + `Win32_Process` |
| **Audio Batch Worker** | **IDLE / NOT RUNNING** (`0` job trong `audio_batch_jobs`) | SQLite `audio_batch_jobs` = `[]` |
| **Docker / PostgreSQL (`:5432`)** | **STOPPED / NOT AVAILABLE** (Docker daemon chưa chạy, `psql` không có trong `PATH`) | `docker ps -a` (`npipe` not found), `netstat -ano` |
| **Background Tasks (Session)** | `task-696` (`npm run typecheck; npx vitest run --maxWorkers=2`) đã **DONE** | `manage_task` |

---

## TASK 2 — PHASE 6: FULL AUDIO GENERATION AUDIT

**Kết luận Phase 6:** **`NOT STARTED / BLOCKED`** tại workspace hiện tại (chưa chạy sinh 288 audio cho `trienlamso.vn`; dữ liệu vẫn ở baseline `13` Gemini MP3).

| Chỉ số | Baseline ghi nhận trên DB & Đĩa hiện tại | Ghi chú |
|---|---|---|
| **Active Booths** | `20` | `booths WHERE status = 'active'` |
| **Active Products** | `12` (demo baseline; chưa commit `144` SP từ `trienlamso.vn`) | `products WHERE status = 'active'` |
| **Active Dual Voice MP3 READY (`gemini`, `audio/mpeg`)** | **`13`** (`7` `vi-north`, `6` `vi-south`) | `9` booth (`5` N, `4` S) + `2` product (`1` N, `1` S) + `2` welcome (`1` N, `1` S) |
| **Product Audio MISSING** | `22/24` (cho `12` SP hiện tại) hoặc `286/288` (nếu tính `144` SP `trienlamso.vn`) | Chưa chạy batch mới |
| **Legacy WAV active trong DB (`local-fallback`)** | **`12`** (`7` booth + `5` product) | Bảo toàn nguyên vẹn |
| **Files trên đĩa (`BE/data/v28_audio/`)** | **`1,575` files** (`1,551` `.wav`, `13` `.mp3`, `11` `.tmp`), `175,835,665` bytes (~`167.69 MB`) | Không phát sinh WAV/MP3 mới |
| **Duplicate active (`audio_assets`)** | `0` ở Gemini MP3 (`3` cặp legacy `logical_voice_id = ''`) | Legacy cũ từ trước |
| **Batch Jobs (`audio_batch_jobs`)** | `0` records | Không có job đang chạy hoặc bị treo |
| **`ai_usage_logs`** | `0` records | `0` Gemini request phát sinh |
| **Audio Migration Package** | **CHƯA EXPORT** | Không tìm thấy `manifest.json` / gói export nào trong workspace |

---

## TASK 3 — PHASE 7: LOCAL ACCEPTANCE AUDIT

**Kết luận Phase 7:** **`PARTIAL`**

* **Đã test thật trên localhost Chrome (trước commit `2bc78d3`, ghi nhận tại [`GRAND_EXPO_V28_END_TO_END_LOCAL_ACCEPTANCE_REPORT.md`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_END_TO_END_LOCAL_ACCEPTANCE_REPORT.md) & [`GRAND_EXPO_V28_LOCAL_ACCEPTANCE_GAP_CLOSURE_REPORT.md`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_LOCAL_ACCEPTANCE_GAP_CLOSURE_REPORT.md)):**
  * Chrome Browser QA (Overview / Explore / Booth Focus, Desktop/Tablet/Mobile viewports).
  * Hardware GPU Benchmark (`Intel(R) Iris(R) Xe Graphics Direct3D11`): Idle `55.02 FPS`, WASD `50.42 FPS`, Audio+Moving `57.39 FPS` (`P95=16.8ms`, `0` long frames).
  * Dual Voice Playback & Switching (`booth-aether-tech`, `prod-aether-hub-x1`, `localStorage` persistence qua F5, `0` Gemini requests).
  * Multi-tier Cache Latency (`Cold P95=423.2ms`, `RAM P95=0.3ms`, `IndexedDB P95=194.0ms`, `Voice Switch P95=0.6ms`).
  * 30-min Soak Test (`1,803s`, `57` cycles, `0` errors, heap `11.35 -> 33.47 MB`).
  * Live `trienlamso.vn` Discovery (`28` pages, `144` URLs, `26` SP batch 1) + Audio Estimate (`52` clips, `~$0.1602`).
* **Chỉ test Mock / Chưa test:**
  * Tự động tạo Dual-Voice audio khi import (`autoPrepareAudio`) mới chỉ test bằng **mock `GeminiTtsProvider`** trong Vitest (`v28Phase7eImportToAudioPipeline.test.ts`), chưa chạy với Gemini thật.
  * Các tính năng mới từ commit `2bc78d3` (`booth logo proxy`, `empty-booth compaction prompt`, `5mb batch limit`) và **Migration rehearsal** trên DB local chưa được kiểm thử trên Chrome local.

---

## TASK 4 — PHASE 8A: POSTGRESQL & PRODUCTION READINESS AUDIT

**Kết luận Phase 8A:** **`PARTIAL (CHỈ CÓ CODE/CLI & MOCK — CHƯA CHẠY POSTGRES THẬT)`**

* **Đã có trong source (`2bc78d3`):** [`audioMigrationService.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/services/v28/tts/audioMigrationService.ts), [`v28AudioMigrationCli.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/cli/v28AudioMigrationCli.ts), [`V28_AUDIO_MIGRATION_GUIDE.md`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/docs/V28_AUDIO_MIGRATION_GUIDE.md).
* **Chưa thực hiện:**
  * Docker / PostgreSQL local chưa chạy; `BE/.env` chỉ có `GEMINI_API_KEY` (không có `DATABASE_URL` / `CLOUD_DB_URL`).
  * Test trong [`v28Phase4AudioMigration.test.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/__tests__/v28Phase4AudioMigration.test.ts#L442-L466) chỉ chạy với **`postgres-mock`**, chưa test trên PostgreSQL thật và hiện đang **FAIL 1 test** trên Windows (`EPERM: operation not permitted, symlink`).
  * **0 kết nối / 0 ghi dữ liệu** lên Neon Production.

---

## TASK 5 — GIT COMMIT & PUSH VERIFICATION

* **`git status -sb`:** `## main...origin/main` (working tree sạch, `0` uncommitted, `0` staged, `git diff --check` sạch).
* **Branch:** `main` (không có branch `release/v28-dual-voice-audio`).
* **Commits ngày `2026-12-02`:**
  1. `1bb5257` (`2026-12-02 08:41:10 +0700`) — `feat(v28): dual-voice playback, batch recovery, pagination & auto import-to-audio pipeline` (61 files, đã push `origin/main`).
  2. `2bc78d3` (`2026-12-02 11:25:18 +0700`) — `feat(v28): booth logo proxy, empty-booth compaction prompt, 5mb batch limit & audio migration tools` (12 files, `+2781 / -149`, đã push `origin/main` và vừa pull `ff-only` về máy lúc `14:45:11 +0700`).
* **Local vs Remote:** Khớp hoàn toàn (`2bc78d35f3b77c7673f38f2dab6776ebf6797577`), `0` ahead, `0` behind.
* **Lưu ý Deploy:** Vì các commit đã được push lên `origin/main`, nếu Render Auto-Deploy gắn với branch `main` của `Quocsieu/exhibition`, Render có thể tự động build/deploy theo cấu hình repo (không thể xác minh trạng thái Render dashboard từ local).

---

## TASK 6 — REGRESSION & DATA INTEGRITY AUDIT

* **`npm run typecheck` (`BE` + `FE`):** **PASS** (`0` lỗi).
* **`npx vitest run --maxWorkers=2`:** **`79/80` test files PASS, `320/321` tests PASS, `1` FAIL**:
  * **Lỗi:** `BE/src/__tests__/v28Phase4AudioMigration.test.ts:328` (`Error: EPERM: operation not permitted, symlink ...` trên Windows khi user thường tạo file symlink) kéo theo `EBUSY` tại `afterAll` line `76` (`neg_dst.db` chưa đóng).
* **Build (`BE` / `FE`):** Chưa chạy lại sau khi pull `2bc78d3` (lần build PASS gần nhất ở `1bb5257`).
* **SQLite Integrity (`BE/data/expo_v28_dev.db`):** `PRAGMA integrity_check: ok`, `PRAGMA foreign_key_check: []` (`0` vi phạm).

---

## TASK 7 & 8 — TIMELINE & BẢNG TỔNG HỢP

### Timeline ngày 02/12/2026
* **00:08 – 01:49:** Hoàn thành Workspace Hygiene, Phase 7B.3/7B.3.1 Batch Persistence & Recovery, Pagination Readiness, và End-to-End Local Acceptance trên `localhost`.
* **08:39 – 08:41:** Đóng Gap G1 (Dual Voice UI mặc định trên localhost) & G2 (Auto Import-to-Audio pipeline), commit & push `1bb5257` lên `origin/main`.
* **11:25:** Commit & push `2bc78d3` lên `origin/main` (thêm booth logo proxy, empty-booth compaction prompt, 5MB batch limit, `audioMigrationService.ts`, `v28AudioMigrationCli.ts`, `V28_AUDIO_MIGRATION_GUIDE.md`).
* **14:45 – 14:48:** Pull `2bc78d3` về workspace `exhibition-github` và thực hiện Read-Only Audit hiện tại.

### Bảng tổng hợp các Phase

| Phase | Tiến độ thực tế | Acceptance | Commit | Push | Blocker |
|---|---|---|---|---|---|
| **Phase 1** (Dual Voice Config) | Hoàn thành | **PASS** | `1bb5257` | `origin/main` | Không |
| **Phase 2** (MP3 Compression & Batch) | Hoàn thành | **PASS** | `1bb5257` | `origin/main` | Không |
| **Phase 3** (Global Voice Manager) | Hoàn thành | **PASS** | `1bb5257` | `origin/main` | Không |
| **Phase 4** (Preloading & Cache) | Hoàn thành | **PASS** | `1bb5257` | `origin/main` | Không |
| **Phase 5** (NPC Integration & UI) | Hoàn thành | **PASS** | `1bb5257` | `origin/main` | Không |
| **Phase 6** (Full Audio Generation) | Chưa chạy batch 288 SP | **NOT STARTED / BLOCKED** | Chưa có | Chưa có | Chờ xác nhận quota/budget `GEMINI_API_KEY` & commit import 144 SP |
| **Phase 7** (Local Acceptance) | Đã test Core + G1/G2; chưa test `2bc78d3` & real TTS | **PARTIAL** | `1bb5257`, `2bc78d3` | `origin/main` | Chưa test `2bc78d3` trên Chrome + 1 test symlink fail trên Windows |
| **Phase 8A** (PostgreSQL & Migration) | Đã có CLI/Service/Guide + `postgres-mock` | **PARTIAL (MOCK ONLY)** | `2bc78d3` | `origin/main` | Chưa có PostgreSQL thật chạy để test; `v28Phase4AudioMigration.test.ts` fail `EPERM` symlink trên Windows |
| **Phase 8B** (Production Rollout) | Chưa thực hiện | **NOT STARTED** | Chưa có | Chưa có | Phụ thuộc Phase 6, 7, 8A |
