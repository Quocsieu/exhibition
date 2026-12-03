# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE
# PHASE 4 REPORT — CRASH RECOVERY, LEASE RECLAMATION & AI ACCOUNTING

- **Trạng thái Quality Gate 4**: `PASS`
- **Ngày hoàn thành**: 2026-12-03
- **Phạm vi**: Phase 4 (`V28AssetLifecycleCoordinator`, atomic lease claim & expired lease reclamation, startup crash recovery, `ai_usage_logs` persistent accounting, internal kill switch, graceful shutdown, no busy-loop).

## 1. Các thay đổi đã triển khai

1. **`BE/src/services/v28DualVoiceAudioWorker.ts`**: Ghi nhận `ai_usage_logs` (`mode = 'tts_auto_lifecycle'`, `provider = 'gemini-tts'`, `model_id`, `prompt_tokens`, `estimated_cost_usd`) cho mỗi lần tổng hợp audio thành công.
2. **`BE/src/services/v28AssetLifecycleCoordinator.ts`**:
   - `reclaimExpiredLeases()` và `recoverInterruptedJobsOnStartup()`: thu hồi các job `processing` bị treo/crash, đặt lại `pending` nếu `attempt_count < max_attempts` hoặc đánh dấu `failed` nếu đã chạm trần `max_attempts`.
   - Khôi phục Crash Point 6: nếu `audio_assets` và blob đã được ghi trước khi crash, lần chạy lại xác minh blob tồn tại và chuyển `ready` với `0` lần gọi Gemini.
   - `resumePausedJobs(companyId?)`: khôi phục các job `paused` về `pending`.
   - `getCompanyAiUsageSummary(companyId)`: tổng hợp chi phí & số lượt gọi AI bền vững từ `ai_usage_logs`.
   - `pauseAll()` / `resume()` (kill switch nội bộ), `shutdown()` (dọn dẹp timer và chờ `inFlightTick`), `notifyNewWork()` (chỉ lên lịch khi `AUTO_ASSET_WORKER_ENABLED=true` và có job `pending`, không busy-loop).

## 2. Kết quả kiểm thử Quality Gate 4

- `npx vitest run BE/src/__tests__/v28Phase4RecoveryAndAccounting.test.ts BE/src/__tests__/v28Phase7b3BatchPersistenceAndRecovery.test.ts --poolOptions.threads.maxThreads=2`: **7/7 PASS**.
- `npm --prefix BE run typecheck`: **PASS** (0 errors).
