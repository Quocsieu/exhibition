# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE
# PHASE 3 REPORT — DUAL-VOICE AUDIO WORKER (`vi-north` + `vi-south`)

- **Trạng thái Quality Gate 3**: `PASS`
- **Ngày hoàn thành**: 2026-12-03
- **Phạm vi**: Phase 3 (`V28DualVoiceAudioWorker`, concurrency = 1, `requestPacingMs = 15000`, `vi-north` + `vi-south`, bảo toàn `RECORDED`/`uploaded`, xác minh blob tồn tại trước `ready`, phân loại lỗi `429`/`503`/`quota_exhausted`/`permanent`).

## 1. Các thay đổi đã triển khai

1. **`BE/src/services/v28/audioCacheService.ts`**: Thêm `verifyAssetBlobExists(storageKey)` để xác minh blob âm thanh thực sự tồn tại trong storage trước khi chuyển job sang `ready`.
2. **`BE/src/services/v28DualVoiceAudioWorker.ts`**:
   - Triển khai `V28DualVoiceAudioWorker` với `AUDIO_WORKER_CONCURRENCY = 1` và `DEFAULT_AUDIO_PACING_MS = 15_000`.
   - Sử dụng `resolveRegionalVoicePreset('vi-north' | 'vi-south')` (`gemini-3.8-flash-tts`, `Aoede`, style prompt chuẩn Bắc/Nam).
   - Bảo toàn audio `RECORDED` (`source_type = 'uploaded'`) và bỏ qua tổng hợp nếu audio `ready` (`needs_update = 0`) đã tồn tại trong storage.
   - Phân loại lỗi `classifyAudioError`: `quota_or_billing` tạm dừng (`paused`) toàn bộ batch còn lại; `rate_limit` (`429 Retry-After`) / `transient` (`503`) lên lịch retry; lỗi vĩnh viễn đánh dấu `failed`.

## 2. Kết quả kiểm thử Quality Gate 3

- `npx vitest run BE/src/__tests__/v28Phase3DualVoiceWorker.test.ts --poolOptions.threads.maxThreads=2`: **2/2 PASS** (mock provider + fake sleep, 0 real Gemini calls).
- `npx vitest run BE/src/__tests__/v28Phase1DualVoiceConfig.test.ts BE/src/__tests__/v28Phase61StrictVoiceIsolation.test.ts --poolOptions.threads.maxThreads=2`: **5/5 PASS**.
- `npm --prefix BE run typecheck`: **PASS** (0 errors).
