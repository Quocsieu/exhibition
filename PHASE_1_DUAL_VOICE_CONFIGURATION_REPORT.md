# PHASE 1 — DUAL VOICE CONFIGURATION REPORT

**Dự án:** GRAND EXPO V28 — Google Dual Voice TTS & Zero-Wait Audio Experience  
**Repository:** `e:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`)  
**Trạng thái:** **PHASE 1 COMPLETE — AWAITING USER APPROVAL FOR PHASE 2**  
*(Không batch generate Google audio, không tiêu tốn quota, không bật billing, không xóa audio cũ, không deploy, không commit/push).*

---

## 1. Git Status Trước và Sau Phase 1
- **Trước Phase 1 (`9ed4c7b`):** Working tree sạch (`0` modified, `0` untracked). `BE/src/services/v28/tts/regionalVoicePresets.ts` chưa tồn tại.
- **Sau Phase 1:**
  - `M BE/src/database/v28Database.ts` (thêm 2 cột additive `logical_voice_id`, `style_hash` + index `idx_audio_logical_voice`)
  - `M BE/src/services/v28/audioCacheService.ts` (Dual Voice identity, cache isolation, ref-safe `pre_generated` coexistence)
  - `M BE/src/routes/v28Routes.ts` (`GET /api/v28/tts/voices` + `?voice=` trên `GET /api/v28/booths/:id/audio`)
  - `?? BE/src/services/v28/tts/regionalVoicePresets.ts` (Single source of truth V1/V2)
  - `?? BE/src/__tests__/v28Phase1DualVoiceConfig.test.ts` (4 unit/integration tests)
  - `?? BE/data/` (phát sinh khi chạy build/test local)
  - *Lưu ý:* `V28NpcChatModal.tsx` giữ nguyên text-only (không thêm TTS).

---

## 2. Official Voice Configuration (`BE/src/services/v28/tts/regionalVoicePresets.ts`)
Xác minh đối chiếu trực tiếp với `FE/public/tts-tests/v1/config.json` và `FE/public/tts-tests/v2/config.json`:

| Logical Voice ID | Region | Gender | Provider | Model | Provider Voice ID | API Mode | Default | Ref | `styleHash` (SHA-256 12-hex) |
|---|---|---|---|---|---|---|---|---|---|
| **`vi-north`** | Miền Bắc (Hà Nội) | Female | `gemini` | `gemini-3.8-flash-tts` | `Aoede` | `interactions` | **TRUE** | `V2` | `computeVoiceStyleHash(V2_NORTH_STYLE, 'v1')` |
| **`vi-south`** | Miền Nam | Female | `gemini` | `gemini-3.8-flash-tts` | `Aoede` | `interactions` | `false` | `V1` | `computeVoiceStyleHash(V1_SOUTH_STYLE, 'v1')` |

- Nội dung `style` được giữ **nguyên văn** từ `v1/config.json` và `v2/config.json`.

---

## 3. Voice Identity, Cache Key Architecture & Legacy Compatibility
- **Voice Signature (`buildDualVoiceSignature`):**
  - Với Google Dual Voice `Aoede`: `${logicalVoiceId}|${provider}|${modelId}|${voiceId}|${speed}|${styleHash}` (phân tách tuyệt đối `vi-north|...` và `vi-south|...` dù cùng `Aoede`).
  - Với audio cũ (Edge/Piper/Kore/local-fallback): `inferLogicalVoiceIdFromAsset()` trả `null`, giữ nguyên signature cũ và **không bao giờ tự động gắn nhãn Edge/Piper thành Google Aoede**.
- **Cache Key (`computeAudioContentHash`):**
  - Khi có `logicalVoiceId` / `styleHash` / `outputConfiguration` / `pipelineVersion`, SHA-256 băm thêm `|lv:...|sh:...|oc:...|pv:...` → cùng text + cùng `Aoede` nhưng khác vùng hoặc đổi style luôn tạo `contentHash`, `storageKey` (`..._${logicalVoiceId}_${contentHash}.${ext}`), và `dedupeKey` khác nhau.
  - Khi bỏ trống các trường Dual Voice: hash giữ nguyên **100% tương thích ngược** với toàn bộ audio cũ.
- **SQLite Additive Migration (`v28Database.ts`):**
  - Thêm cột `logical_voice_id TEXT NOT NULL DEFAULT ''` và `style_hash TEXT NOT NULL DEFAULT ''` + index `idx_audio_logical_voice`; không xóa hay ghi đè dữ liệu cũ.
  - Khi pre-generate (`sourceType === 'pre_generated'`) có `logicalVoiceId`, chỉ deactivate bản cũ cùng `logical_voice_id`, cho phép `vi-north` và `vi-south` cùng `is_active = 1` song song.
- **API Routes (`v28Routes.ts`):**
  - `GET /api/v28/tts/voices`: Trả metadata 2 preset chính thức (`defaultVoiceId: 'vi-north'`), không lộ API key.
  - `GET /api/v28/booths/:id/audio?voice=vi-north|vi-south`: Chấp nhận `voice` tùy chọn; trả HTTP `400` an toàn nếu `voice` không hợp lệ; giữ nguyên hành vi cũ nếu không truyền `voice`.

---

## 4. Test & Build Results
- `BE/src/__tests__/v28Phase1DualVoiceConfig.test.ts`: **PASS 4/4 tests** (`513 ms`).
- `npm run typecheck` (`BE` + `FE`): **PASS** (`TC=0`).
- `npm run build -w BE`: **PASS** (`BE=0`).
- `npm run build -w FE`: **PASS** (`FE=0`, `56.39 s`).
- `npx vitest run --maxWorkers=2`: `67/68` files (`279/280` tests) pass trong lần chạy song song; `BE/src/__tests__/v28BatchImportPhase3.test.ts` vượt 5000ms timeout (`5022 ms`) khi tranh CPU, sau đó chạy riêng lẻ **PASS (`1605 ms`, `BATCH_TEST=0`)**.

---

## 5. Performance Baseline & Audio Latency Verification
### 5.1. Giải thích chênh lệch Walk + Rotate (`25.4 FPS` ở Phase 0 vs `60.1 FPS` ở RC2)
- **Phase 0 (`25.4 FPS`, `P95: 50.1 ms`, `P99: 66.7 ms`):** Chạy trên Linux headless Chrome dùng **ANGLE/SwiftShader Vulkan software renderer** (`graphicsTier: "performance"`, `dpr: 1`, `1366x768`).
- **Xác minh thực tế trên `exhibition-github` (`9ed4c7b`) với GPU phần cứng (`ANGLE Intel(R) Iris(R) Xe Graphics`, `1366x768`, `dpr: 1.0`, `graphicsTier: "balanced"`):**
  - `worldReadyMs`: `4133 ms` | Idle spawn: **`67 FPS`** (`232` drawCalls, `175,424` tris, `29.2 MB` heap).
  - `Walk + Rotate` (`n=352`): **`56.3 FPS`**, `P50: 16.6 ms`, `P95: 25.0 ms` (không regression so với Phase 0 — chênh lệch `25.4` vs `56.3 FPS` là do SwiftShader software rendering).
  - Ghi nhận `maxMs: 799.7 ms` (`gt100: 4`, `1% low: 10.9 FPS`) trên nhánh `exhibition-github` (`9ed4c7b`) do nhánh này chưa gộp các bản vá micro-stutter RC2 (`compileAsync`, progressive slot mount, `Skeleton.boneTexture` disposal).

### 5.2. Audio Latency Breakdown (`V2.wav`, `AudioContext`)
- `dlMs` (tải WAV 629 KB qua loopback): `48.2 – 55.6 ms` (Phase 0: `160.8 ms`).
- `decMs` (`decodeAudioData` off-main-thread): `66.6 – 92.3 ms` (Phase 0: `57.2 ms`).
- `schMs` (`AudioBufferSourceNode.start(0)`): `0.0 – 0.1 ms` (đây là mốc **lên lịch Web Audio graph**, chưa gồm `baseLatency: 10.0 ms` và `outputLatency` DAC phần cứng `~10–35 ms` mà driver không expose trên virtual sink `0 ms`).

---

## 6. `ffmpeg-static` Readiness Check (Cho Phase 2.6 — Chưa cài trong Phase 1)
- Package npm: `ffmpeg-static@5.3.0`, wrapper `48,195 bytes` (postinstall tải static binary nền tảng ~75–100 MB), tương thích Windows x64 / Ubuntu Linux / Render runtime, không ảnh hưởng FE bundle, rollback bằng `npm uninstall ffmpeg-static`.
- Lưu ý bản quyền: **`GPL-3.0-or-later`** (cần kiểm tra tuân thủ nếu phân phối binary kèm ứng dụng).

---

## 7. Những vấn đề còn tồn tại & Đề xuất Phase 2
- Coverage Google Dual Voice trong DB hiện vẫn là `0/23` gian hàng (theo đúng phạm vi Phase 1 chưa batch generate).
- `PersistentAudioCache` (IndexedDB), Proximity/Focus Preload, và `OnboardingOverlay.tsx` sẽ được xử lý ở Phase 3–5 theo lộ trình.
- **Đề xuất Phase 2:** Chạy benchmark nén âm thanh (`Original WAV` vs `MP3 48/64/96 kbps` mono vs `Opus`), chuẩn hóa storage key dual-variant, và xin phê duyệt quota trước khi batch generate `vi-north` + `vi-south`.
