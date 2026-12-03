# GRAND EXPO V28 — PHASE 13 FINAL UX POLISH REPORT

- **Date:** `2026-12-03 02:20 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + local fixes)
- **Final Decision:** **`READY_FOR_FINAL_USER_APPROVAL`** *(Human Voice Acceptance vẫn `PENDING_USER_LISTENING`)*

---

## 1. EXECUTIVE SUMMARY

- **Issues Fixed:** `5` (`UX-01`, `UX-02`, `UX-03`, `UX-05`, `UX-07`)
- **Expected Behavior (No Hack/Weakening):** `2` (`UX-04` Onboarding trong Draft preview, `UX-06` Logo proxy MIME/SSRF 422)
- **Baseline Already Optimal (`UX-08`):** Cold load đo 5× thực tế đạt **`1,886 ms` median** (`3,449 ms` P95) — đạt mục tiêu `5–7s` mà không cần thay đổi rủi ro.
- **Technical Regression:** `npm run typecheck`, `build -w BE`, `build -w FE`, `git diff --check` **PASS**; **`82/82` test files (`327/327` tests) PASS** (`0` failed, `0` skipped).
- **Updated UX Scorecard:** **`8.67 / 10`** (tăng từ `7.94 / 10`; `North/South voice quality` giữ `N/A`).

---

## 2. BEFORE / AFTER EVIDENCE SUMMARY

- **Mobile `390×844` & `360×800` (`UX-01`):** `draftBadgeLeft` từ `-68px` / `-98px` (bị cắt mép trái) → **`+58px` / `+28px`** (`draftBadgeNotClipped: true`, `0` overflow); touch hint chuyển xuống đáy trên portrait mobile (`04_after_mobile_390x844.png`).
- **2D Map (`UX-02`):** `27` gian có SP hiển thị rõ vs `21` gian trống nét đứt mờ (`occupied: 27, empty: 21, total: 48`), watermark `KHU A..H` thu gọn `4.6px` nằm gọn giữa sân chữ U (`02_after_2d_map_empty_vs_occupied.png`).
- **Admin State (`UX-03`):** `/admin` tự chọn `latestDraftCompany` (`Triển lãm số Con đường nông sản`, `144` SP), tab `Âm thanh & Giọng đọc` hiển thị `completed — 100% (32/32)` (`06_after_admin_products_144.png`, `07_after_admin_audio_completed.png`) trong khi Published `ver-9e7fbcfaca` giữ nguyên.
- **3D Floating Pills (`UX-05`):** Hiển thị danh mục thực tế của gian (`D#20 Du lịch 40m`, `H#44 Startup thanh n... 40m`) thay vì lặp tên công ty (`01_after_spawn_pills.png`).
- **Product Image Preload (`UX-07`):** Thêm `warmBoothProductImages` (tối đa 6 ảnh của gian đích khi focus/navigate), loại bỏ độ trễ tải ảnh khi teleport (`03_after_booth_focus.png`).

---

## 3. DATA PRESERVATION (PHASE 13.8)

- `144/144` active products (`company-b646a2b5`), `288/288` audio READY (`144` North + `144` South), `13` demo MP3, `12` legacy WAV, Draft `ver-d21dad3b03`, Published `ver-9e7fbcfaca`, `291` cumulative Gemini requests (`0` phát sinh mới), `PRAGMA integrity_check: ok`, `foreign_key_check: []`.
