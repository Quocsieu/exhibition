# GRAND EXPO V28 — FINAL USER ACCEPTANCE CHECKLIST

- **Date:** `2026-12-03 02:20 +07:00`
- **Readiness:** **`READY_FOR_FINAL_USER_APPROVAL`**

## A. HẠNG MỤC ĐÃ NGHIỆM THU KỸ THUẬT & UX (PASS)
- [x] `144/144` sản phẩm thật (`company-b646a2b5`, `8` danh mục) đã import & phân bổ vào Draft `ver-d21dad3b03`.
- [x] `288/288` Dual Voice MP3 (`144` Bắc + `144` Nam) `READY`, `291` cumulative Gemini requests (`~$0.8963 USD`).
- [x] `typecheck`, `BE/FE build`, `git diff --check`, **`82/82` test files (`327/327` tests) PASS**.
- [x] Real PostgreSQL 16 migration `288/288` PASS (`100%` SHA256, restart & self-healing, HTTP `200`/`304`).
- [x] Real dataset Chrome Soak Test `1,815s` PASS (`60.34 FPS`, `0` page errors, `0` Gemini calls).
- [x] Phase 13 UX fixes (`UX-01`, `UX-02`, `UX-03`, `UX-05`, `UX-07`) verified trên Chrome thật.
- [x] Published `ver-9e7fbcfaca`, dữ liệu cũ, `13` demo MP3, `12` legacy WAV được bảo toàn nguyên vẹn.

## B. HẠNG MỤC CHỜ NGƯỜI DÙNG QUYẾT ĐỊNH TRƯỚC KHI RELEASE
- [ ] **Human Voice Acceptance:** Nghe kiểm tra mẫu Bắc/Nam tại `scratch/phase12_user_experience_acceptance/voice_review.html` hoặc trên Draft preview `/?world=dynamic&previewVersionId=ver-d21dad3b03`.
- [ ] **21 Gian Trống:** Xác nhận giữ `48` gian (đã phân biệt nét đứt trên Bản đồ 2D) hay yêu cầu thu gọn sau.
- [ ] **Git Commit & Push:** Cho phép commit lên nhánh `release/v28-dual-voice-audio` (chỉ stage code/tests/docs, không stage DB/audio/secrets).
- [ ] **Production Migration & Deploy (Phase 8B):** Cho phép chạy migration lên Neon Production, deploy Backend (Render), Frontend (Plesk) và Publish Draft.
