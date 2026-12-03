# GRAND EXPO V28 — FINAL UX IMPROVEMENT PROPOSAL

- **Date:** `2026-12-03 01:48 +07:00`
- **Status:** Đề xuất cải thiện sau Phase 12 (chưa chỉnh sửa source theo đúng quy tắc Global Hard Stop).

---

## 1. ĐỀ XUẤT XỬ LÝ 21 GIAN HÀNG TRỐNG (BOOTH LAYOUT OPTIONS)

Trong Draft `ver-d21dad3b03`, có **`48` gian** (`27` gian chứa `144` sản phẩm, **`21` gian trống**). Đánh giá 4 phương án:

| Phương án | Ưu điểm | Nhược điểm | Ảnh hưởng Navigation / Map / NPC / Hiệu năng | Khuyến nghị |
|---|---|---|---|---|
| **A. Giữ nguyên 48 gian (hiện tại)** | Không cần sửa layout/tọa độ, giữ nguyên cấu trúc 8 khu × 6 gian. | Khách dễ đi nhầm vào 21 gian trống nếu Map không đánh dấu rõ. | Map cần badge phân biệt gian có SP vs gian trống. | Dùng tạm nếu cần giữ cấu trúc đồng đều 6 gian/khu, nhưng **nên ẩn/làm mờ gian trống trên Map**. |
| **B. Chỉ hiển thị 27 gian có SP** | Không gian cô đọng, 0 gian trống. | Khu `Công nghệ` (2 gian) và `Startup` (2 gian) lệch kích thước so với `OCOP` (6 gian). | Cần chạy lại booth compaction; giảm số mesh 3D (~43% ít hơn). | Tốt cho trải nghiệm khách hàng khi chỉ có 144 sản phẩm cố định. |
| **C. Thu gọn layout theo số gian thực tế** | Tối ưu nhất về thẩm mỹ & mật độ gian hàng. | Tốn công tái tạo layout Draft. | Thay đổi đường đi & tọa độ khu vực. | Nên làm nếu triển lãm chốt cứng 144 SP. |
| **D. Giữ một số gian dự phòng có thiết kế chờ** | Tránh cảm giác "bị bỏ trống". | Vẫn tăng thời gian di chuyển. | Cần banner "Gian hàng sắp ra mắt". | Phù hợp nếu doanh nghiệp chuẩn bị thêm SP mới. |

---

## 2. THỨ TỰ ƯU TIÊN CẢI THIỆN UX (KHÔNG ĐỤNG ĐẾN LOGIC ÂM THANH/DỮ LIỆU ĐÃ PASS)

1. **Ưu tiên 1 (UX-01 — Mobile Top Bar `390×844`):** Cho phép wrap hoặc thu gọn pill `DRAFT PREVIEW` và thanh hướng dẫn touch trên màn hình `< 420px` (độ khó: Thấp, rủi ro regression: Rất thấp).
2. **Ưu tiên 2 (UX-03 — Admin Batch Status & Draft Switcher):** Sửa tab `Âm thanh & Giọng đọc` để luôn ưu tiên hiển thị job mới nhất (`batch-43c566fa5cd2 COMPLETED`) và thêm banner chuyển nhanh sang Draft đang chỉnh sửa trên `Tổng quan` (độ khó: Thấp, rủi ro: Thấp).
3. **Ưu tiên 3 (UX-02 & UX-05 — 2D Map & 3D Pill):** Đánh dấu mờ/badge cho 21 gian trống trên Bản đồ 2D, dịch chuyển watermark `KHU A..H` ra tâm chữ U để không bị ô gian hàng che, và hiển thị `Danh mục / Khu` cạnh tên doanh nghiệp trên floating pill 3D (độ khó: Thấp–Trung bình, rủi ro: Thấp).
4. **Ưu tiên 4 (UX-06 & UX-07 — Logo Fallback & Preload Ảnh Gian Hàng):** Kiểm tra lại URL logo hợp lệ của `trienlamso.vn` (hiện đang fallback `TL`) và preload ảnh 6 slot ngay khi hover/tiếp cận gian hàng (độ khó: Thấp).

### Những gì NÊN GIỮ NGUYÊN
- Toàn bộ kiến trúc âm thanh Dual Voice (`vi-north` / `vi-south`), RAM/IndexedDB cache (`0.2ms` / `13.5ms`), và NPC Thảo Vy + Chat modal (`07_npc_chat_modal.png`).
- Bố cục khung gian hàng 3D, cổng chào `CON ĐƯỜNG NÔNG SẢN`, ánh sáng, cây xanh và hiệu năng render `60.34 FPS` ổn định.
