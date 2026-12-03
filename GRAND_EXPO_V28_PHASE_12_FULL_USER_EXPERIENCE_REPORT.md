# GRAND EXPO V28 — PHASE 12 FULL USER EXPERIENCE REPORT

- **Date:** `2026-12-03 01:49 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + local fixes)
- **Tested Target:** Draft `ver-d21dad3b03` (`company-b646a2b5` — `144` products, `8` zones, `48` booths, `288` Dual Voice MP3s) & Admin `/admin`
- **Hardware & Browser:** Google Chrome `158.0.0.0`, `Intel(R) Iris(R) Xe Graphics` (Direct3D11)
- **Evidence Directory:** `C:\Users\QUOC SIEU\.gemini\antigravity\brain\fb2ebc19-79e2-4a31-a15d-bdc276f7b6ed\scratch\phase12_user_experience_acceptance\` (`13` screenshots, WebM video recording, `voice_review.html`, `phase12_ux_log.json`, `product_and_audio_audit.json`)

---

## 1. EXECUTIVE SUMMARY & ACCEPTANCE DECISION

- **Decision:** **`READY_WITH_MINOR_UX_IMPROVEMENTS`**
- **Phân biệt rõ các tầng nghiệm thu:**
  - **Technical / Automated Browser / Real Audio Migration:** **PASS**
  - **Visual & Desktop UX:** **PASS** (hình ảnh 3D sáng đẹp, Booth Focus & NPC Thảo Vy trực quan, mượt ở `60 FPS`)
  - **Mobile & Admin UX:** **PASS_WITH_MINOR_ISSUES** (`1` P1 clipping nhẹ trên top bar `390×844`, `5` P2 cải thiện Map/Admin/Label/Logo)
  - **Human Voice Acceptance:** **PENDING_USER_LISTENING** (công cụ tự động không nghe chủ quan; đã tạo `voice_review.html` 24 sản phẩm / 48 audio để người dùng nghe xác nhận)
  - **User Approval & Production Deployment:** **NOT_EXECUTED**

---

## 2. CUSTOMER JOURNEYS (PHASE 12.12)

| Journey | Scope | Result | Key Observations |
|---|---|---|---|
| **A — Khách lần đầu** | Context sạch → Spawn → Move → Map → Booth #1 → Product Card → NPC Chat | **PARTIAL** | Tải xong trong `10.16s`; Product Card (`06_product_card_open.png`) & NPC Chat (`07_npc_chat_modal.png`) mượt; **không hiện Onboarding modal** trong chế độ `previewVersionId` (UX-04). |
| **B — Khách quay lại** | Đổi giọng Nam (`vi-south`) → Reload → Kiểm tra khôi phục | **PASS** | `grand-expo.voice-preference.v1` lưu bền vững; `aria-pressed="true"` giữ nguyên sau reload. |
| **C — Khách Mobile** | `390×844`, `844×390`, `360×800`, `768×1024` | **PARTIAL** | `0` horizontal overflow trên cả 6 viewports; **top bar `390×844` cắt chữ `DRAFT PREVIEW` và đè lên cổng chào** (`09_mobile_390x844.png`, UX-01); landscape `844×390` hiển thị tốt (`10_mobile_landscape_844x390.png`). |
| **D — Quản trị viên** | `/admin` → Tổng quan → Kho SP → Tạo triển lãm → Âm thanh | **PARTIAL** | Giao diện sạch, rõ tiếng Việt; mặc định mở company Published cũ thay vì Draft mới (`11_admin_overview.png`) và tab Âm thanh hiện job `paused` cũ (`12_admin_tab_3.png`, UX-03). |
| **E — Gặp lỗi & Phục hồi** | Abort audio route → Chuyển giọng → Unroute → Phục hồi | **PASS** | `0` page errors, giao diện không treo, phục hồi bình thường sau khi khôi phục kết nối. |

---

## 3. PRODUCT QUALITY SCORECARD (PHASE 12.13)

*(Các mục `11` và `12` đánh dấu `N/A` theo quy tắc Honest Listening Acceptance và không tính vào điểm trung bình)*

| # | Tiêu chí | Điểm (/10) | Lý do & Bằng chứng |
|---|---|---|---|
| 1 | First impression | **8** | Cổng chào `CON ĐƯỜNG NÔNG SẢN`, cây xanh, ánh sáng rõ đẹp (`01_first_impression_spawn.png`). |
| 2 | Onboarding | **6** | Chế độ Draft preview không bật modal onboarding tự động (UX-04). |
| 3 | Visual quality | **8.5** | Không z-fighting, không xuyên vật thể; Booth Focus & khung SP sắc nét (`05`, `06`). |
| 4 | Exhibition layout | **7** | 8 khu chữ U rõ ràng nhưng 21 gian trống chưa phân biệt trên Map 2D (`04_2d_map_48_booths.png`). |
| 5 | Movement | **8.5** | WASD, click-to-move mượt ở `60 FPS`, joystick mobile hoạt động tốt. |
| 6 | Camera | **8.5** | Drag, zoom, chuyển Booth Focus mượt. |
| 7 | Navigation | **7** | Map 2D đầy đủ nhưng chữ `KHU A..H` bị ô gian hàng che và pill 3D trùng tên doanh nghiệp (UX-02, UX-05). |
| 8 | Product discovery | **8.5** | Đủ `144/144` sản phẩm, `0` thiếu ảnh/giá/mô tả/audio (`product_and_audio_audit.json`). |
| 9 | Product interaction | **8.5** | Card chi tiết rõ ràng, có SKU, giá, mô tả, link web bán hàng, Chat AI (`06_product_card_open.png`). |
| 10 | NPC experience | **8.5** | Thảo Vy đứng đúng vị trí, có `Nghe tư vấn`, Chat AI theo ngữ cảnh SP đang chọn (`07_npc_chat_modal.png`). |
| 11 | North voice quality | **N/A** | Chưa nghe chủ quan (cần người dùng xác nhận qua `voice_review.html`). |
| 12 | South voice quality | **N/A** | Chưa nghe chủ quan (cần người dùng xác nhận qua `voice_review.html`). |
| 13 | Audio interaction | **9** | Cache RAM `0.2ms`, IDB `13.5ms`, đổi giọng tức thì, 0 chồng âm, lưu preference sau reload. |
| 14 | Desktop UX | **8.5** | `1366×768` & `1920×1080` thoáng, dễ thao tác. |
| 15 | Mobile UX | **6.5** | `0` overflow nhưng top bar `390×844` bị cắt mép trái và pill đè cổng chào (UX-01). |
| 16 | Admin UX | **7** | Tiếng Việt dễ hiểu, đầy đủ tính năng nhưng mặc định chọn company cũ & hiện job paused cũ (UX-03). |
| 17 | Error handling | **8.5** | Không crash khi mất mạng audio; `0` pageErrors. |
| 18 | Accessibility | **7.5** | Hỗ trợ `Escape`, `aria-pressed`, label tiếng Việt rõ; chưa audit WCAG đầy đủ. |
| 19 | Performance perception | **9** | `60.34 FPS` xuyên suốt 30 phút, phản hồi click/đổi giọng gần như tức thì. |
| 20 | Overall product completeness | **8** | Đầy đủ dữ liệu thật 144 SP & 288 audio; chỉ còn một số tinh chỉnh UX nhỏ. |
| **TB** | **Điểm trung bình (18 mục chấm)** | **7.94 / 10** | Đạt mức **Tốt**, sẵn sàng trình người dùng nghiệm thu giọng đọc & quyết định tinh chỉnh nhẹ. |

---

## 4. FINAL STATE VERIFICATION (PHASE 12.15)

- **Active Products (`company-b646a2b5`):** `144 / 144` nguyên vẹn.
- **Dual Voice Audio:** `144` North READY + `144` South READY = `288 / 288` nguyên vẹn.
- **Legacy & Demo Audio:** `13` Gemini demo MP3 + `12` legacy WAV + `1,567` orphan files cũ nguyên vẹn.
- **Versions:** Published `ver-9e7fbcfaca` & Draft `ver-d21dad3b03` nguyên vẹn.
- **Ledger & Integrity:** `291` cumulative Gemini requests (`0` phát sinh thêm trong Phase 12), `PRAGMA integrity_check: ok`, `foreign_key_check: []`, `0` thay đổi source code.
