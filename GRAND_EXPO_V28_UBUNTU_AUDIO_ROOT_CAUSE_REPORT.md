# GRAND EXPO V28 — UBUNTU AUDIO ROOT CAUSE REPORT

- **Date**: `2026-12-03`
- **Workspace**: `/home/binhphan/Downloads/exhibition-github`
- **Evidence Directory**: `/home/binhphan/.gemini/antigravity/brain/94acc354-d738-4440-91d6-2f7f6fefa23f/scratch/ubuntu_cross_platform_acceptance/`
- **Classification**: **`MIXED_ROOT_CAUSE`** (`DATASET_NOT_SYNCHRONIZED` + `AUDIO_FILES_MISSING` [primary]; `FRONTEND_AUDIO_PIPELINE_ERROR` on live voice switch [secondary])

## 1. Executive Answers (13 Questions)

1. **Ubuntu đang chạy source phiên bản nào?** Branch `release/v28-dual-voice-audio`, commit `37e417f` (`feat(v28): finalize full dual-voice dataset and audio migration readiness`), Vite dev (`:5173`) + `tsx watch` (`:4000`). *(Không truy cập trực tiếp máy Windows nên không đối chiếu được local uncommitted changes trên Windows).*
2. **Ubuntu đang mở triển lãm nào?** Published version `ver-855da84256` (`version_number = 4`, `exhibition_id = exh-68ae9845`), `30` active/occupied booths, `26` zones, company `company-booth-aether-tech` ("Con Đường Nông Sản").
3. **Ubuntu thực tế có bao nhiêu sản phẩm?** `154` active products (`2` inactive), trong đó **`144` active products** đang gắn vào 30 gian hàng active.
4. **Ubuntu thực tế có bao nhiêu audio Bắc/Nam?** **`90 / 288` product MP3 READY** (`45` `vi-north`, `45` `vi-south`, `44` cặp hoàn chỉnh), **`198` MISSING**, `0` stale, `0` invalid, `0` duplicate, `0` non-product MP3 (`welcome`/`company_intro`/`closing`), `599` legacy WAV trong DB (`1,571` WAV trên đĩa, `972` orphan).
5. **288 audio Windows đã được đồng bộ chưa?** **CHƯA.** Batch `batch-8c3a49aaf14b` trên Ubuntu dừng ở `83/280` (`gemini:network_error` lúc `2026-12-03T01:31:56.855Z`) và chưa nhận migration package từ Windows.
6. **Backend có trả MP3 hợp lệ không?** **CÓ** với `90` audio sẵn có (`HTTP 200`, `Content-Type: audio/mpeg`, `60,524 bytes`, `ETag`, `ID3`/MP3 header hợp lệ). Với `198` audio thiếu, `/api/v28/audio/resolve` trả `{"found":false,"asset":null,"source":null}`.
7. **Frontend có decode được audio không?** **CÓ** (`AudioContext.decodeAudioData` giải mã thành công `10.08s`, `48000 Hz`, `1` channel).
8. **AudioContext có chạy không?** **CÓ** (`AudioContext.state === 'running'`).
9. **System audio output có hoạt động không?** **CÓ** (PipeWire `1.6.2`, `Headset H340 Analog Stereo [vol: 0.41]`, `gst-play-1.0` phát MP3 local thành công).
10. **Chính xác tại sao người dùng không nghe được audio?**
    - **Nguyên nhân chính (`DATASET_NOT_SYNCHRONIZED` / `AUDIO_FILES_MISSING`)**: `198/288` product MP3 và `100%` booth welcome/closing trên Ubuntu bị thiếu; người dùng mở phải gian hàng/sản phẩm chưa có MP3 (ví dụ `v28-ertech-b009` / `prod-f22acc4e-b`) nên không có audio phát.
    - **Nguyên nhân phụ (`FRONTEND_AUDIO_PIPELINE_ERROR`)**: Khi đang phát sản phẩm có sẵn MP3 Bắc (`prod-0498d24f-6`, `aud-bf7dd8b86e7f`), bấm chuyển sang `Miền Nam` khiến UI hiện `"Đang chuyển giọng"` (`SWITCHING`) nhưng không gọi lại `/consultation?voice=vi-south` hay stream `aud-cab0e3e49315` để phát lại ngay sản phẩm đang mở.
11. **Cần sửa source, cấu hình hay đồng bộ dữ liệu?** Chủ yếu là **đồng bộ dữ liệu** (import audio migration package 288 audio từ Windows sang Ubuntu), cộng kiểm tra/sửa nhỏ luồng chuyển giọng đang phát trên FE nếu cần đổi giọng tức thì.
12. **Có thể khắc phục mà không gọi Gemini không?** **CÓ** — dùng `V28AudioMigrationCli` để export 288 audio từ Windows và import vào Ubuntu với **0 Gemini request**.
13. **Những chức năng khác trên Ubuntu có hoạt động đúng không?** **CÓ** trên dataset `ver-855da84256` (3D scene GPU `Intel UHD 730`, bản đồ 2D, focus gian hàng, product modal & ảnh, NPC panel, mobile `390x844`, `0` page errors).

## 2. Root Cause Details

### RC-1: `DATASET_NOT_SYNCHRONIZED` & `AUDIO_FILES_MISSING` (Primary)
- **Evidence**: `u1_inventory.json`, `u2_full_playback_test.json`, `u2_08_booth9_missing_product.png`.
- **Actual vs Expected**: Expected `288/288` READY on `ver-9e7fbcfaca`; actual `90/288` READY on `ver-855da84256` (`198` missing).
- **Proposed Minimal Fix**: Import Windows 288-audio migration package + dataset snapshot via `v28AudioMigrationCli.ts` (0 Gemini cost).
- **Regression Risk**: Low (read-only/additive import with SHA-256 verification).

### RC-2: `FRONTEND_AUDIO_PIPELINE_ERROR` on Live Voice Switch (Secondary)
- **Evidence**: `u2_full_playback_test.json` + `u2_07_booth1_npc_click.png` (`GlobalVoiceSelector` showed `Đang chuyển giọng`, yet `audioNet` recorded no `consultation?voice=vi-south` or `aud-cab0e3e49315/stream` call).
- **Affected Files**: [globalVoiceManager.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/services/globalVoiceManager.ts), [DynamicExhibitionPage.tsx](file:///home/binhphan/Downloads/exhibition-github/FE/src/pages/DynamicExhibitionPage.tsx).
- **Proposed Minimal Fix**: Ensure `onVoiceChanged` re-fetches and restarts active product consultation clip with the newly selected voice and clears `SWITCHING` state.
- **Estimated Cost**: `$0`.
