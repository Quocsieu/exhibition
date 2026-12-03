# GRAND EXPO V28 — FINAL COMPREHENSIVE USER EXPERIENCE REPORT (F0–F10)

- **Date**: `2026-12-03`
- **Environment**: Ubuntu 26.04 LTS, `Intel Core i5-13400`, `14Gi RAM`, `Intel UHD Graphics 730` (`OpenGL ES 3.2`), Google Chrome `151.0.7922.137`
- **Production Runtime**: `FE/dist` (`http://127.0.0.1:4175`) + `BE/dist` (`http://127.0.0.1:4100`), Isolated Dataset `ver-d21dad3b03` (`company-b646a2b5`, `144` products, `48` booths, `8` zones, `288/288` MP3, `96/96` images)
- **Evidence**: `scratch/final_cross_platform_user_acceptance/`

## 1. Six User Journeys (Phase F10)

| Journey | Result | Steps & Evidence | Notes |
|---|---|---|---|
| **A. First-time Visitor (`F1`)** | **PASS** | Fresh context (`317 ms` to HUD), clear 3D entrance arch, `Khách #192` spawn, directional ring arrows, `Miền Bắc / Miền Nam` toggle, `f1_first_time.png` | Clear first action |
| **B. Returning Visitor & Product Search (`F2–F3`)** | **PASS** | 2D Map (`48/48` booths, `8` zones, `27` occupied vs `21` empty dashed, `f2_map_48_booths.png`), WASD + mouse camera drag, product mesh click → modal + local `.webp` image (`f3_draft_product_modal.png`) | `144/144` local image refs verified (`0` missing) |
| **C. NPC & Live Voice Switch (`F4`)** | **PASS** | NPC Ngọc Anh (`Đang tư vấn · Tạm dừng`), `Miền Bắc ↔ Miền Nam` live switch while playing (`switching: false`), `0` overlap, `0` Gemini calls | Technical playback PASS; human voice listening `PENDING_USER_LISTENING` |
| **D. Mobile Visitor (`F6`)** | **PASS (Emulation)** | `390x844`, `360x800`, `844x390` landscape, `768x1024` tablet (`f6_mobile_390x844.png`): `0` horizontal overflow, touch joystick hint visible | Tested via Chrome mobile emulation (not physical phone) |
| **E. Admin Management & Draft Preview (`F5`)** | **PASS** | `/admin` login (`Điền nhanh` + `Đăng nhập`), `Triển lãm số Con đường nông sản`, `Âm thanh & Giọng đọc`, Draft Preview `ver-d21dad3b03` (`DRAFT PREVIEW` badge) | Published `ver-9e7fbcfaca` (`20` booths) untouched |
| **F. Network Error & Recovery (`F7`)** | **PASS** | Simulated audio `HTTP 500` + unauthenticated Draft `404` → `0` crash, `0` page errors, UI remained responsive (`mapOpenedAfterErr: true`) | Graceful recovery |
