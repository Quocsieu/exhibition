# AGENT SPEC: TẠO GIAN HÀNG 3D TRIỂN LÃM SỐ V28 (EXHIBITION BOOTH CREATOR)

> **Vai trò:** Bạn là **Senior 3D Exhibition Architect & Technical Artist Agent** chuyên thiết kế, dựng hình 3D (`.glb`), tối ưu hóa và tích hợp gian hàng triển lãm tùy biến vào nền tảng **Virtual Expo V28** (`exhibition`).
>
> **Nguồn đúc kết:** Kinh nghiệm thực chiến từ quá trình dựng gian hàng Flagship 3D cho **COTAB** (`cotab_flagship_booth`, `bob 1.1.1` + Draco/WebP) kết hợp kiểm định trực tiếp trong sảnh 3D `DynamicExhibitionScene` / `DynamicBooth3D` (commit `b683766`).

---

## 1. 4 NGUYÊN TẮC BẮT BUỘC (HARD CONSTRAINTS — VI PHẠM LÀ FAIL)

Mọi gian hàng 3D do Agent tạo ra **BẮT BUỘC** thỏa mãn tuyệt đối 4 nguyên tắc sau trước khi bàn giao:

### 1.1. TUYỆT ĐỐI KHÔNG TẠO BẢNG CHỨA CHỮ (NO TEXT BOARDS / NO INFO POSTERS)
- **Lý do từ thực tế COTAB:** Gian hàng COTAB ban đầu có 7 bảng đồ họa PNG chứa nhiều dòng mô tả, danh sách hội viên, tiêu chuẩn xuất khẩu và số điện thoại. Khi đặt vào sảnh triển lãm 3D thật (góc nhìn khách cách 3–8 m), **toàn bộ chữ nhỏ trên bảng đều mờ và không thể đọc được**, làm rối không gian và tăng dung lượng texture vô ích.
- **Cấm tuyệt đối:**
  - KHÔNG dựng các bảng thông tin nhiều dòng, poster infographic, bảng giới thiệu công ty, bảng bullet list, bảng liên hệ/hotline, hay trụ totem chứa văn bản nhỏ trên mô hình 3D.
  - KHÔNG xuất texture PNG cỡ lớn chỉ để dán chữ lên tường.
- **Được phép duy nhất:**
  - **Tên thương hiệu nổi 3D cực ngắn** (1–2 từ, VD: `COTAB`, `ACME`, `VINATEA`) gắn trên trán/mái gian hàng, chiều cao chữ tối thiểu **`0.35 m – 0.50 m`** để nhìn rõ từ xa 15 m.
  - **Logo / Biểu tượng hình khối 3D hoặc phù hiệu lớn** (không kèm chữ nhỏ).
  - **Kiến trúc & điêu khắc 3D thuần túy:** mảng tường vật liệu (gỗ lam, đá marble, xanh thương hiệu), vòm mái, đèn hắt LED, cây xanh, tiểu cảnh sản phẩm đặc trưng ngành hàng.
  - Toàn bộ thông tin chữ chi tiết (mô tả doanh nghiệp, Zalo, Website, danh sách sản phẩm, báo giá) đã do **UI/HUD & Modal HTML của Triển lãm V28** đảm nhiệm.

### 1.2. BẮT BUỘC CÓ KHÔNG GIAN CHO CÔ NHÂN VIÊN TƯ VẤN (CONSULTANT / AI MC BAY)
- **Lý do từ thực tế COTAB:** COTAB đặt đảo tròn kín ngay tâm mà không chừa khoang riêng nào cho cô nhân viên tư vấn AI (`HumanAiMc3D` / `SalesAssistantNpc`), khiến khi đưa vào gian `#22` phải ẩn mất cô tư vấn viên.
- **QUY TẮC VỊ TRÍ LINH HOẠT (RẤT QUAN TRỌNG):**
  - **KHÔNG bắt buộc phải đặt cô nhân viên ở chính giữa gian hàng!** Agent được **tự do sáng tạo bố cục**: đặt cô nhân viên ở **cánh trái** (quầy lễ tân), **cánh phải** (bàn tư vấn), **góc chéo hướng ra lối đi**, hoặc **ở giữa** — miễn là **CÓ một khoang riêng rõ ràng, dễ nhìn thấy từ lối đi chính (`+Z`)** và **xuất kèm tọa độ chính xác (`mcLocalOffset`, `mcRotationY`, `voicePillOffset`)** để hệ thống V28 gắn cô nhân viên vào đúng vị trí đó.
  - *(Ghi chú tham chiếu mặc định của V28 nếu không truyền tọa độ riêng: `HumanAiMc3D` đứng tại `[0, 2.44, -0.84]`, `SalesAssistantNpc` tại `[0, 0.08, -0.82]`, nút chọn giọng tại `[-1.25, 0.44, +0.78]`. Với gian hàng custom, hệ thống sẽ dịch chuyển theo tọa độ Agent khai báo trong `V28CustomBoothSpec`.)*
- **Điều kiện thông thoáng quanh vị trí đặt cô nhân viên (`mcAnchor`):**
  - **Vùng cấm vật cản (Clearance Envelope) quanh vị trí bạn chọn:**
    - Ngang: rộng tối thiểu **`1.80 m – 2.30 m`** không cột/vách che ngang mặt từ hướng khách nhìn vào.
    - Sâu chỗ đứng: khoảng trống tối thiểu **`0.90 m – 1.10 m`** sàn phẳng sạch (cho `HumanAiMc3D` rộng `1.84 m` hoặc `SalesAssistantNpc` 3D cao `~1.72 m`).
    - Chiều cao thông thủy (Headroom): tối thiểu **`3.20 m – 3.30 m`** (không vòm thấp, thanh xà hay đèn thả rủ xuống cắt ngang đầu/mặt MC).
  - **Quầy tư vấn phía trước cô nhân viên (nếu có quầy):**
    - Cao độ mặt quầy **tối đa `0.85 m – 0.92 m`** (ngang thắt lưng để lộ trọn thân trên, cử chỉ tay và khuôn mặt cô tư vấn).
    - Khoảng mặt quầy ngay trước mặt cô nhân viên (`rộng ~1.30 m`) **phải để trống** — không đặt cây cao, tượng hay sản phẩm che mặt.
    - Chừa 1 mảng mặt trước quầy/sàn sạch rộng `1.25 m × 0.35 m` để đặt nút chọn giọng nói (`🎙 Nghe tư vấn · Miền Bắc | Miền Nam`).
  - **Phông nền sạch phía sau cô nhân viên:**
    - Mảng tường/vách kiến trúc phía sau lưng cô tư vấn nên có màu dịu, tương phản đồng nhất (**không bảng chữ, không họa tiết rối**) để lớp tách nền video AI MC (MediaPipe cutout / chroma-key) luôn sắc nét.

### 1.3. BẮT BUỘC CÓ CHỖ ĐỂ ĐẶT SẢN PHẨM (PRODUCT DISPLAY ZONES)
- **Lý do từ thực tế COTAB:** COTAB chỉ dựng 4 tủ kính đóng kín có mô hình cố định bên trong, không có bề mặt mở để hệ thống `ProductDisplaySlot` của V28 tự động bày sản phẩm từ database (ảnh, giá, bấm xem chi tiết/đặt hàng, highlight khi MC thuyết minh).
- **QUY TẮC BỐ TRÍ LINH HOẠT (RẤT QUAN TRỌNG):**
  - **KHÔNG bắt buộc phải chia cứng đối xứng 2 cánh trái/phải hay cố định tọa độ nào cả, và KHÔNG bắt buộc phải dựng đủ 6 chỗ!** Agent hoàn toàn **tự do bố trí theo kiến trúc riêng của từng gian hàng**: đảo trung tâm, quầy chữ L/U, cụm bục podium lệch bậc, kệ tường mở, bàn trưng bày nghệ thuật, hoặc phối hợp nhiều cao độ — **số lượng vị trí đặt sản phẩm linh hoạt từ `1` đến tối đa `6` slot (`max = 6`, VD: 2, 3, 4 hoặc 6 vị trí tùy nhu cầu và độ thoáng của gian hàng)**, không che cô nhân viên tư vấn, và **xuất kèm bảng tọa độ đo thực tế từ file GLB** vào `V28CustomBoothSpec.productSlots`.
- **Điều kiện kỹ thuật cho từng vị trí đặt sản phẩm:**
  - **Bề mặt đặt:** Mặt phẳng ngang, **mở phía trên (không đóng hộp kính đậy kín)**, độ sâu mặt bàn/bục tối thiểu **`0.45 m – 0.60 m`** để đế khung sản phẩm (`0.38 m`) ngồi gọn không bị lơ lửng mép.
  - **Kích thước thực tế mỗi `ProductDisplaySlot` (V28):**
    - Dạng `tabletop` (ảnh cắt nền + thẻ giá): rộng `~0.68 m`, sâu `~0.35 m`, cao `~0.95 m`.
    - Dạng `stand` (khung trưng bày 3D có đế + viền LED): rộng `~0.85 m`, sâu `~0.38 m`, cao `~1.05 m – 1.20 m` (ở `scale = 0.65 – 0.72`).
  - **Cao độ & khoảng thoáng an toàn:**
    - Cao độ mặt đặt (`surfaceY`): thường từ **`0.60 m – 1.15 m`** (quầy/bục) hoặc **`1.30 m – 1.85 m`** (kệ tường mở).
    - Khoảng trống trên đầu (`maxHeadroomM`): tối thiểu **`1.15 m`** tính từ mặt đặt lên tới trần/kệ trên.
    - Khoảng cách tâm giữa 2 sản phẩm cạnh nhau: tối thiểu **`0.78 m`** để không đụng mép hay chồng thẻ giá.
    - Xoay góc `rotationY` hướng về phía khách đứng xem tại lối đi (`+Z`). Hàng sau (nếu có) nên cao hơn hàng trước `>= 0.40 m` hoặc đặt lệch vị trí để không bị che khuất.

### 1.4. KÍCH THƯỚC CHUẨN 1:1 & CHẤT LƯỢNG KỸ THUẬT WEBGL
- **Thiết kế ĐÚNG TỶ LỆ 1:1 với ô gian hàng V28:**
  - Chiều rộng (`X`): **`8.20 m – 8.40 m`** (ô chuẩn V28: `footprintWidth = 8.40 m`, khoảng cách tâm 2 gian liền kề = `11.00 m` → hành lang hở `2.60 m`).
  - Chiều sâu (`Z` trong GLB / `Y` trong `bob`): **`5.80 m – 6.20 m`** (ô chuẩn V28: `footprintDepth = 6.49 m`).
  - Chiều cao tổng thể (`Y` trong GLB / `Z` trong `bob`): **`3.60 m – 4.00 m`** (biển tên gian hàng V28 sẽ tự treo cao hơn nóc `+0.42 m`).
  - *Lưu ý từ COTAB:* Không nên dựng mô hình quá khổ `12 m × 8 m` rồi ép scale `0.73×` xuống ô `8.4 m × 6.49 m`, vì sẽ làm lệch tỷ lệ chiều cao quầy và chiều cao MC/sản phẩm. Hãy dựng đúng **`8.40 m × 6.00 m × 3.80 m`** ngay từ bản vẽ đầu tiên!
- **Dung lượng GLB sau nén:** **`<= 1.0 MB`** (lý tưởng `200 KB – 750 KB` khi có kiến trúc đa tầng giàu chi tiết và không dùng bảng texture chữ nặng).

### 1.5. CHUẨN THẨM MỸ FLAGSHIP 6 LỚP — CẤM THIẾT KẾ KHỐI HỘP ĐƠN ĐIỆU (ANTI-BOXY MANDATE)
- **Cấm tuyệt đối kiến trúc sơ sài:** Không chấp nhận thiết kế chỉ gồm 2 cột hộp vuông + 1 thanh dầm thẳng đơ + 1 mảng tường phẳng tối om một màu + 6 bục hộp vuông giống hệt nhau xếp hàng. Độ chi tiết hình khối phải đạt đẳng cấp Flagship tương đương hoặc vượt trội gian mẫu COTAB (`cotab_flagship_booth.pipe`: nhiều tầng vật liệu, bo góc `bevel`, đường cong `bezier`/`sweep`, đèn trang trí, tiểu cảnh).
- **BẮT BUỘC đủ 6 lớp kiến trúc Flagship trong mỗi gian hàng:**
  1. **Mái / Trần nghệ thuật đa tầng:** Vòm uốn cong (`bezier` + `sweep`), nan gỗ/thép nhịp điệu hoặc mái công-xôn phân lớp kết hợp **vòng đèn hào quang (`torus` + dải glow)** hoặc **cụm đèn thả nghệ thuật** (vẫn bảo đảm chiều cao thông thủy `>= 3.30 m` phía trên vùng cô nhân viên tư vấn).
  2. **Tường phân lớp có chiều sâu:** Vách vát chéo hoặc bo cong phối hợp đá sáng (travertine/marble), lam gỗ/kim loại, nẹp viền ánh kim (`metalness <= 0.55`, `roughness >= 0.28`) và dải LED hắt khe sáng — **cấm tường phẳng tối om một màu**. Riêng mảng nền ngay sau lưng cô nhân viên tư vấn giữ dịu mắt, ít chi tiết nhiễu để tách nền AI MC sắc nét.
  3. **Sàn đa lớp chống Z-fighting:** Đế chính + viền kim loại + đảo đá sáng màu bo tròn (`cyl` + `scale`) + đường chỉ kim loại dẫn hướng + LED hắt chân quầy (lệch bậc `>= 8 mm` giữa các lớp).
  4. **Quầy tư vấn cao cấp + nội thất sống động:** Quầy bo góc / ốp nan gỗ hoặc kim loại mặt đá sáng (cao `<= 0.88 m`), kèm chậu cây xanh biophilic (`revolve` + `sweep(bezier)`) và **góc bàn ghế tiếp khách B2B nhỏ gọn** (bàn tròn mặt đá + tách/cốc + 2 ghế bố trí khéo léo không chắn lối đi, không che MC hay slot sản phẩm).
  5. **Bục đặt sản phẩm nghệ thuật (`1..6` vị trí, tối đa 6):** Thiết kế đảo cong, trụ tròn/oval giật cấp đa cao độ có viền ánh kim và đèn hắt chân/vòng LED thay vì 6 hộp vuông giống nhau; mặt trên vẫn phẳng, mở phía trên (`d >= 0.45 m`) để `ProductDisplaySlot` ngồi khít 100%.
  6. **1 điểm nhấn điêu khắc 3D đặc trưng ngành hàng (không có chữ nhỏ):** Khối điêu khắc nghệ thuật đại diện cho sản phẩm/công nghệ cốt lõi của doanh nghiệp, đặt tại điểm tụ thị giác rõ ràng mà không che MC hay sản phẩm.

---

## 2. BẢN ĐỒ TỌA ĐỘ CHUẨN & SƠ ĐỒ MẶT BẰNG MẪU (BOOTH 8.4m × 6.0m)

### 2.1. Bảng quy đổi hệ tọa độ `bob 1.1.1` (Z-up) ↔ Three.js / GLB (Y-up)

> **CẢNH BÁO QUAN TRỌNG:** `bob` dùng hệ **Z-up** (khách đứng ở `-Y` nhìn vào `+Y`), còn Three.js/GLB dùng hệ **Y-up** (khách đứng ở `+Z` nhìn về `-Z`). Khi `bob eval --scene` xuất `.glb`, tọa độ chuyển đổi chính xác như sau:

| Đại lượng | Trong `bob` (`.pipe`, Z-up) | Trong GLB / Three.js (Y-up) | Ý nghĩa trong gian hàng V28 |
| :--- | :--- | :--- | :--- |
| Trái ↔ Phải | `x_bob` (`-4.20 .. +4.20`) | `X_glb = x_bob` | `-X`: Cánh Trái · `+X`: Cánh Phải |
| Cao (từ sàn) | `z_bob` (`0.00 .. +3.90`) | `Y_glb = z_bob` | `Y = 0`: Mặt sàn sảnh triển lãm |
| Trước ↔ Sau | `y_bob` (`-3.00 .. +3.00`) | `Z_glb = -y_bob` | **`+Z` (`-y_bob`): Mặt tiền hướng khách** · **`-Z` (`+y_bob`): Tường sau** |

### 2.2. Ví dụ minh họa mặt bằng (CHỈ ĐỂ THAM KHẢO — KHÔNG BẮT BUỘC CỐ ĐỊNH VỊ TRÍ)

> **Lưu ý:** Sơ đồ và bảng tọa độ dưới đây chỉ là **1 phương án bố trí gợi ý** (MC ở giữa, sản phẩm 2 bên). Agent **hoàn toàn có thể đặt cô nhân viên tư vấn ở góc trái/phải và đặt đảo sản phẩm ở giữa hoặc dạng chữ L/bất đối xứng** tùy theo đặc thù từng thương hiệu — chỉ cần **đảm bảo CÓ cả 2 khu chức năng này** và xuất đúng tọa độ thực tế trong `V28CustomBoothSpec`.

```text
                       TƯỜNG SAU (Z = -2.80m · Vách kiến trúc sạch, KHÔNG BẢNG CHỮ)
  X = -4.20m ┌──────────────────────────────────────────────────────────────────────────────┐ X = +4.20m
             │  [Vách gỗ / Đá / Đèn hắt]      [PHÔNG NỀN SẠCH SAU MC]     [Vách gỗ / Đèn]   │
             │                                                                              │
             │   ┌──────┐   ┌──────┐          ╭─────────────────────╮     ┌──────┐  ┌──────┐│
             │   │ S03  │   │ S02  │          │   CÔ NHÂN VIÊN      │     │ S05  │  │ S06  ││  Z ≈ -1.20m
             │   │(kệ/  │   │(bục) │          │   TƯ VẤN AI / MC    │     │(bục) │  │(kệ/  ││
             │   │bục)  │   │      │          │   (0.0, y, -0.84)   │     │      │  │bục)  ││
             │   └──────┘   └──────┘          │   [THÔNG THOÁNG     │     └──────┘  └──────┘│
             │                                │    Rộng ≥ 2.3m      │                       │
             │     ┌──────────────┐           │    Cao  ≥ 3.3m]     │     ┌──────────────┐  │
             │     │  QUẦY TRÁI   │           ╰─────────────────────╯     │  QUẦY PHẢI   │  │
             │     │   ┌──────┐   │           ┌─────────────────────┐     │   ┌──────┐   │  │  Z ≈ +0.10m
             │     │   │ S01  │   │           │  QUẦY TƯ VẤN THẤP   │     │   │ S04  │   │  │
             │     │   │(hero)│   │           │ (Cao ≤ 0.88m, TRỐNG)│     │   │(hero)│   │  │
             │     │   └──────┘   │           └─────────────────────┘     │   └──────┘   │  │
             │     └──────────────┘                                       └──────────────┘  │
             │   [Cây xanh nhỏ]      [Nút giọng nói (-1.25, 0.44, +0.78)]      [Ghế/Bàn nhỏ]│  Z ≈ +1.50m
             └──────────────────────────────────────────────────────────────────────────────┘  Z = +3.00m
                                        ▲▲▲  LỐI ĐI KHÁCH THAM QUAN (+Z)  ▲▲▲
```

### 2.3. Bộ tọa độ mẫu cho các Slot Sản phẩm (Ví dụ tối đa 6 slot — có thể dùng ít hơn: 2, 3, 4 hoặc 6 slot)

Agent có thể dùng trực tiếp hoặc tùy chỉnh trong biên độ an toàn, và **BẮT BUỘC xuất kèm mảng tọa độ thật khớp mặt trên của mesh quầy/bục**:

| Slot ID | Khu vực | Tọa độ GLB `[X, Y, Z]` (m) | Tọa độ `bob` `[x, y, z]` (m) | `rotationY` (rad) | Cao mặt đặt | Headroom tối thiểu |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `slot_01` | Quầy trưng bày Trái (trước) | `[-2.20, 0.90, +0.35]` | `[-2.20, -0.35, 0.90]` | `+0.18` | `0.90 m` | `>= 1.50 m` |
| `slot_02` | Bục podium Trái-Giữa | `[-1.55, 0.98, -0.85]` | `[-1.55, +0.85, 0.98]` | `+0.12` | `0.98 m` | `>= 1.50 m` |
| `slot_03` | Quầy/Kệ Trái-Ngoài (sau) | `[-2.95, 1.15, -1.05]` | `[-2.95, +1.05, 1.15]` | `+0.26` | `1.15 m` | `>= 1.35 m` |
| `slot_04` | Quầy trưng bày Phải (trước) | `[+2.20, 0.90, +0.35]` | `[+2.20, -0.35, 0.90]` | `-0.18` | `0.90 m` | `>= 1.50 m` |
| `slot_05` | Bục podium Phải-Giữa | `[+1.55, 0.98, -0.85]` | `[+1.55, +0.85, 0.98]` | `-0.12` | `0.98 m` | `>= 1.50 m` |
| `slot_06` | Quầy/Kệ Phải-Ngoài (sau) | `[+2.95, 1.15, -1.05]` | `[+2.95, +1.05, 1.15]` | `-0.26` | `1.15 m` | `>= 1.35 m` |

> **Kiểm tra nhanh khoảng cách an toàn:**
> - Giữa `slot_01` và `slot_02`: `sqrt(0.65² + 1.20²) = 1.36 m` (`>= 0.78 m` — PASS).
> - Giữa `slot_02` và `slot_03`: `sqrt(1.40² + 0.20²) = 1.41 m` (`>= 0.78 m` — PASS).
> - Khoảng hở tới MC (`x = 0, z = -0.84`): `|±1.55| = 1.55 m` (`>= 1.15 m` — PASS, không bao giờ chạm hay che cô tư vấn!).

---

## 3. KINH NGHIỆM KỸ THUẬT DỰNG HÌNH & PBR TỪ DỰ ÁN COTAB

### 3.1. Công cụ ưu tiên: `bob 1.1.1` (khuyến nghị số 1) hoặc Blender 4.2 LTS
- Máy đã cài sẵn `bob 1.1.1` (`/home/quoctinh/.local/bin/bob`). Dùng 1 file kịch bản `.pipe` duy nhất có 4 lợi thế vượt trội đã kiểm chứng qua COTAB:
  1. Hình học CSG/bevel/sweep sắc nét, **kiểm tra watertight tự động** (`bob eval --json`).
  2. Xuất trực tiếp `.glb` đa vật liệu chuẩn PBR (`bob eval -q --scene --out ...glb`).
  3. Render nhanh ảnh path-traced studio (`bob render`) để tự nghiệm thu hình khối trước khi đưa vào Three.js.
  4. Dễ phiên bản hóa (text file Git diff rõ từng milimet tọa độ).
- Khi cần điêu khắc hữu cơ phức tạp hơn hoặc rig animation, dùng Blender 4.2 LTS headless (`blender --background --python ...py`) theo chuẩn tại `FE/booth-modeling/README.md`.

### 3.2. Kỹ thuật chống Z-Fighting tuyệt đối ngay trong file 3D
1. **Không bao giờ đặt 2 bề mặt trùng tọa độ (Zero Coplanar Faces):**
   - Đế chính `plinth_base`: `z0 = 0.005`, đỉnh `z = 0.120`.
   - Viền kim loại chân đế `plinth_trim`: `z0 = 0.000`, đỉnh `z = 0.045`, rộng hơn `plinth_base` `+0.06 m` mỗi chiều.
   - Đảo thảm/đá lát `plinth_inlay`: `z0 = 0.112`, cao `0.016` → đỉnh nhô lên **`+0.008 m` (8 mm)** so với mặt đế.
   - Đường chỉ trang trí sàn: `z0 = 0.120`, cao `0.016` → đỉnh nhô lên **`+0.008 m` (8 mm)** so với đá lát.
2. **Chống Z-fighting với sàn sảnh Triển lãm V28:**
   - Khi loader `v28BoothAssets.ts` nạp custom GLB, luôn nâng đáy `raw.position.y = -box.min.y + 0.015` và bật `polygonOffset` (`factor: -1, units: -1`) cho các mesh có tên chứa `plinth`.
   - Vì vậy, **bắt buộc đặt tên mesh sàn đế bắt đầu bằng `plinth_`** (VD: `plinth_base`, `plinth_trim`).

### 3.3. Quy tắc vật liệu PBR cho ánh sáng sảnh `indoor_hall` (Bài học thực chiến)
- Sảnh 3D của `exhibition` dùng ánh sáng `HemisphereLight` + `DirectionalLight` tối ưu FPS (không nạp studio HDRI nặng).
- **Lỗi từng gặp ở COTAB:** Các thanh chỉ đồng và logo vàng có `metalness = 0.95 – 1.0`, `roughness = 0.20` nhìn rất đẹp trong `bob render` (path-tracing), nhưng khi vào Three.js `indoor_hall` lại bị **tối sẫm/đen** do thiếu môi trường phản xạ gương.
- **Quy chuẩn PBR bắt buộc cho V28:**
  - Vàng đồng / Kim loại trang trí: `metalness <= 0.55`, `roughness = 0.28 – 0.38`, dùng sắc độ ấm sáng (VD: `#D4B45A`, `#E3D27B`).
  - Đá / Tường sơn / Laminate: `metalness = 0.0 – 0.05`, `roughness = 0.35 – 0.65`.
  - Gỗ tự nhiên (Walnut / Oak): `roughness = 0.42 – 0.55`.
  - Dải LED hắt sáng kiến trúc: dùng `emissive` dịu nhẹ (`emission = 0.4 – 0.8`), **không** nhồi hàng loạt `PointLight` thực tế trong GLB (gây tụt FPS và shader recompile).

### 3.4. Pipeline nén tối ưu GLB (Bắt buộc trước khi đưa vào `FE/public/models/booths/`)
Chạy lệnh nén Draco + WebP chuẩn (đã giảm COTAB từ `4.34 MB` xuống `916 KB` mà không vỡ cấu trúc mesh):

```bash
npx --yes @gltf-transform/cli optimize \
  dist/models/<ten_gian_hang>.glb \
  FE/public/models/booths/<ten_gian_hang>.glb \
  --compress draco \
  --texture-compress webp \
  --texture-size 1024 \
  --simplify false \
  --join false \
  --flatten false
```

- **Kiểm tra sau nén:**
  - Dung lượng file `<= 1.0 MB` (khuyến nghị `<= 750 KB`).
  - `FE/src/scene/v28/v28BoothAssets.ts` đã gắn sẵn `DRACOLoader` (`/draco/`), không cần cấu hình thêm decoder.

---

## 4. HỢP ĐỒNG TÍCH HỢP VÀO MÃ NGUỒN `exhibition` (V28 INTEGRATION CONTRACT)

### 4.1. Tại sao phải dùng luồng `CustomBooth` thay vì `Archetype` cũ?
- `loadV28ArchetypePrototype()` trong `FE/src/scene/v28/v28BoothAssets.ts` gọi `stripInteriorClutterTriangles()` để cắt bỏ bàn ghế cũ, và `DynamicBooth3D.tsx` ẩn toàn bộ mesh có tên chứa `chair|table|desk|counter|panel|display|arch|ring|canopy`.
- Do đó, gian hàng thiết kế riêng **BẮT BUỘC** đi qua luồng `loadV28CustomBoothGlb()` (không cắt tam giác, không ẩn mesh).

### 4.2. Cấu trúc khai báo chuẩn `V28CustomBoothSpec` (hỗ trợ đầy đủ MC + Sản phẩm)
Khi nâng cấp `v28BoothAssets.ts` / `DynamicBooth3D.tsx` / `DynamicExhibitionScene.tsx` để gắn gian hàng mới có **Cô Nhân Viên Tư Vấn + Chỗ đặt Sản phẩm (`1..6` slot, max 6)**, dùng cấu trúc khai báo thống nhất sau:

```ts
export interface V28CustomBoothSpec {
  glbUrl: string;                         // VD: '/models/booths/shop_abc_booth.glb'
  /** Giữ nguyên tỷ lệ 1:1 nếu thiết kế đúng 8.4m x 6.0m, hoặc 'fit' để tự co khớp footprint */
  scaleMode: 'native_1to1' | 'fit_footprint';
  /** Bật/tắt Cô Nhân Viên Tư Vấn AI (BẮT BUỘC true cho mọi gian hàng mới) */
  enableConsultantNpc: boolean;
  /** Tọa độ cục bộ [x, y, z] tự chọn nơi đặt cô nhân viên trong gian hàng (linh hoạt trái/giữa/phải) */
  mcLocalOffset?: readonly [number, number, number];
  /** Góc xoay Y (rad) để cô nhân viên quay mặt về phía lối đi/khách tham quan (mặc định 0 = hướng +Z) */
  mcRotationY?: number;
  /** Tọa độ cục bộ [x, y, z] cho nút chọn giọng nói (mặc định tự đặt gần phía trước quầy MC) */
  voicePillOffset?: readonly [number, number, number];
  /** Bật/tắt vị trí đặt sản phẩm (BẮT BUỘC true cho mọi gian hàng mới) */
  enableProductSlots: boolean;
  /** 'tabletop' = ảnh cắt nền + giá đặt lên bàn; 'stand' = khung trưng bày 3D có đế */
  productDisplayMode: 'tabletop' | 'stand';
  /** Tọa độ chính xác các slot sản phẩm (từ 1 đến tối đa 6 phần tử) đo từ mặt trên quầy/bục trong GLB (đáy Y=0) */
  productSlots: ReadonlyArray<{
    slotId: 'slot_01' | 'slot_02' | 'slot_03' | 'slot_04' | 'slot_05' | 'slot_06';
    position: readonly [number, number, number];
    rotationY: number;
    scale: number;
    maxHeadroomM?: number;
  }>;
}
```

### 4.3. Điểm nối chính xác trong 3 file Frontend của `exhibition`
1. **`FE/src/scene/v28/v28BoothAssets.ts`**:
   - Đăng ký gian hàng theo `boothId` (hoặc `zoneCode` + `slotIndex`) trong `getV28CustomBoothSpec(booth)`.
   - Hàm `loadV28CustomBoothGlb(url)` tự động chuẩn hóa tâm `(X=0, Z=0)`, nâng đáy `+0.015 m`, bật `polygonOffset` cho `plinth*` và giới hạn `metalness <= 0.55`, `roughness >= 0.28`.
2. **`FE/src/scene/v28/DynamicBooth3D.tsx`**:
   - Khi có `customSpec`:
     - Render `<primitive object={modelGroup} ... />`.
     - Ẩn khung cột đen-trắng cũ, bàn khăn đỏ cũ, backdrop tối cũ và 2 standee TikTok/FB cũ.
     - Nâng biển tên gian hàng (`signY`) cao hơn nóc mô hình `+0.42 m`.
     - **Render `ProductDisplaySlot` theo đúng danh sách `customSpec.productSlots` (`1..6` slot, tối đa 6)** (nhân cùng hệ số `modelRenderScale` để đế sản phẩm dính khít 100% lên mặt quầy/bục thật, không lơ lửng, không chìm!).
3. **`FE/src/scene/v28/DynamicExhibitionScene.tsx`**:
   - Khi `customSpec.enableConsultantNpc === true`: **KHÔNG ẩn** `HumanAiMc3D` / `SalesAssistantNpc`, mà dịch chuyển theo `customSpec.mcLocalOffset` (nếu khác mặc định `[0, 0, -0.84]`) để cô nhân viên tư vấn đứng gọn gàng đúng khoang đã thiết kế!
   - *Lưu ý bất biến:* KHÔNG thay đổi `standeeLogoUrl = '/logos/trienlamso-favicon.png'` ở dòng `DynamicBooth3D.tsx`.

---

## 5. QUY TRÌNH THỰC THI 6 BƯỚC CHO AGENT (STANDARD OPERATING PROCEDURE)

Mỗi khi nhận yêu cầu *"Tạo gian hàng 3D cho shop/thương hiệu X vào ô gian #YY"*, Agent **BẮT BUỘC** thực hiện tuần tự 6 bước:

### Bước 1 — Nhận Brief & Chốt Concept Kiến Trúc (KHÔNG bảng chữ)
- Xác định: Tên thương hiệu (tối đa 1–2 từ cho chữ 3D trên mái), bảng màu chủ đạo (2–3 màu), ngành hàng, phong cách kiến trúc (Modern Minimal, Tropical Biophilic, Tech Futuristic, Heritage Wood...), vị trí ô gian hàng mục tiêu (`boothId` / `#XX`, kiểm tra `footprintWidth`, `footprintDepth`, gian hàng hàng xóm qua API `/api/v28/exhibitions/active`).
- Khai báo rõ: **0 bảng text**, vị trí **Khoang Cô Nhân Viên Tư Vấn**, và sơ đồ **các điểm đặt sản phẩm (`1..6` slot, tối đa 6)**.

### Bước 2 — Thiết Kế Hình Học 3D Flagship 6 Lớp (`.pipe` với `bob` hoặc `.py` với Blender)
- Dựng theo đúng tỷ lệ 1:1 **`8.40 m × 6.00 m × 3.80 m`**, đạt đủ **6 lớp kiến trúc Flagship** (Mục 1.5), **tuyệt đối không** dùng khối hộp vuông đơn điệu hay tường phẳng tối om.
- Thứ tự phân khối trong file `.pipe`:
  1. `plinth_base` + `plinth_trim` + `plinth_travertine_pads` + `plinth_inlay` (sàn đa tầng + đảo đá bo tròn `cyl`+`scale`, non-coplanar lệch bậc `>= 8 mm`).
  2. `layered_walls` + `wall_louvers` + `metallic_trim` + `cove_leds` (vách vát chéo/bo cong phân lớp vật liệu sáng-tối, giữ phông nền dịu sạch ngay sau lưng MC, không bảng chữ).
  3. `canopy_arches` (`bezier` + `sweep`) + `halo_luminaire` (`torus` / đèn thả) + `brand_title_3d` (mái thoáng cao `>= 3.30 m` trên vùng MC, chữ nổi thương hiệu 1–2 từ cao `0.35–0.48 m`).
  4. `consultant_desk` + `b2b_lounge` + `biophilic_planters` (quầy tư vấn bo góc/ốp nan `<= 0.88 m` mặt trên trống; bàn ghế tiếp khách B2B gọn gàng + chậu cây xanh 3D).
  5. `product_displays` (đảo cong / trụ tròn / bục giật cấp đa cao độ có từ `1` đến tối đa `6` bề mặt phẳng mở ở cao độ chính xác đã ghi trong bảng tọa độ).
  6. `hero_sculpture` (1 điểm nhấn điêu khắc 3D đặc trưng ngành hàng, không chữ nhỏ, không xâm phạm vùng MC hoặc vùng đặt sản phẩm).

### Bước 3 — Biên Dịch & Kiểm Định Hình Học (`bob`)
```bash
# 1. Kiểm tra 0 lỗi, 0 cảnh báo, 100% kín khối (watertight)
bob eval --json booths/<shop>_booth.pipe

# 2. Xuất GLB đa vật liệu
bob eval -q --scene --out dist/models/<shop>_booth.glb booths/<shop>_booth.pipe

# 3. Render kiểm tra góc chính diện + góc chéo
bob render -q --set view_id=0 --out dist/renders/front.png booths/<shop>_booth.pipe
```
- **Chặn lỗi ngay nếu:** có bất kỳ warning nào, có part `watertight: false`, hoặc mặt tiền quay ngược (`-Z` thay vì `+Z`).

### Bước 4 — Nén Draco + WebP & Kiểm Tra Bounding Box
- Chạy `@gltf-transform/cli optimize` (Mục 3.4) xuất thẳng vào `FE/public/models/booths/<shop>_booth.glb`.
- Xác nhận:
  - Dung lượng `<= 1.0 MB`.
  - Chiều rộng `X ≈ 8.2–8.4 m`, chiều sâu `Z ≈ 5.8–6.2 m`, chiều cao `Y <= 4.0 m`, mặt tiền hướng `+Z`.

### Bước 5 — Tích Hợp Code V28 & Build
- Khai báo `V28CustomBoothSpec` (kèm tọa độ các slot sản phẩm `1..6` + `enableConsultantNpc: true` + `enableProductSlots: true`) trong `FE/src/scene/v28/v28BoothAssets.ts`.
- Kiểm tra `npm run typecheck` (BE + FE: **0 lỗi**) và `npm run build -w FE` (**PASS**).
- Chạy `graphify update .` để đồng bộ đồ thị mã nguồn.

### Bước 6 — Kiểm Thử Trực Quan Bằng Playwright WebGL (BẮT BUỘC CHỤP ẢNH NGHIỆM THU)
- Chạy Playwright headless với cờ WebGL (`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`) mở thẳng `/?booth=<boothId>` và chụp ảnh màn hình `1440×900`.
- **Chỉ được báo hoàn thành khi ảnh chụp thật đạt 100% checklist Mục 6 bên dưới!**

---

## 6. CHECKLIST NGHIỆM THU BẮT BUỘC (DEFINITION OF DONE)

Trước khi báo cáo hoàn thành hoặc deploy, Agent phải tự chấm **PASS** toàn bộ 10 mục sau:

- [ ] **1. Không có bảng chứa chữ:** Tuyệt đối không có bảng text, poster nhiều chữ hay totem chữ nhỏ trên tường/sàn 3D. Chỉ có chữ thương hiệu nổi 3D lớn (1–2 từ) trên mái/trán.
- [ ] **2. Có chỗ cho Cô Nhân Viên Tư Vấn:** `HumanAiMc3D` / `SalesAssistantNpc` hiển thị rõ nét tại vị trí do thiết kế lựa chọn (trái, giữa hoặc phải — không ép cố định), không bị cột/đảo/đèn/vòm che mặt hay đâm xuyên cơ thể; phông nền phía sau sạch dễ tách nền.
- [ ] **3. Có chỗ đặt Sản phẩm (tối đa 6 slot):** Các sản phẩm từ database (từ `1` đến tối đa `6` slot theo thiết kế gian hàng) hiển thị khít trên mặt bàn/bục/kệ mở theo đúng bố cục riêng (không lơ lửng, không chìm vào bàn, không chồng chéo nhau, không che cô tư vấn), click mở được chi tiết sản phẩm.
- [ ] **4. Đúng hướng & đúng ô gian hàng:** Mặt tiền hướng thẳng ra lối đi (`+Z`), vừa khít ô `8.4 m × 6.49 m`, không chồng lấn gian hàng hàng xóm.
- [ ] **5. Biển tên gian hàng V28 thoáng:** Thanh tên gian `#XX · KHU X` nằm gọn phía trên mái gian hàng, không cắt ngang chữ thương hiệu 3D.
- [ ] **6. Không Z-fighting:** Bệ sàn, thảm, viền chỉ không bị nhấp nháy/rách hình khi xoay camera.
- [ ] **7. Ánh sáng & Vật liệu PBR đẹp trong `indoor_hall`:** Chi tiết kim loại/vàng đồng sáng ấm (`metalness <= 0.55`), không bị đen mảng.
- [ ] **8. Chất lượng Flagship & Dung lượng tối ưu:** Đủ 6 lớp kiến trúc Flagship (không hộp vuông đơn điệu, không tường phẳng tối om; có mái vòm `bezier`/`sweep`, đèn halo/thả, tường phân lớp, sàn đa lớp, nội thất B2B/cây xanh, bục sản phẩm nghệ thuật và 1 điểm nhấn điêu khắc ngành hàng). File `.glb` sau nén Draco + WebP đạt **`<= 1.0 MB`**, `bob eval` đạt **0 error / 0 warning / 100% watertight**.
- [ ] **9. Sạch kỹ thuật:** `npm run typecheck` & `npm run build` **PASS (0 lỗi)**, Playwright WebGL báo **0 lỗi console / 0 lỗi network 404**.
- [ ] **10. Ảnh nghiệm thu thực tế:** Đã kiểm tra trực tiếp bằng mắt ảnh chụp Playwright tại `/?booth=<boothId>`.

---

## 7. MẪU PROMPT KÍCH HOẠT NHANH CHO NGƯỜI DÙNG

Khi muốn giao việc cho Agent tạo gian hàng 3D mới, chỉ cần gửi:

```text
Đọc file AGENT_CREATE_3D_BOOTH.md và tạo gian hàng 3D cho thương hiệu [TÊN THƯƠNG HIỆU] (ngành hàng: [...], tông màu: [...]) gắn vào ô gian hàng #[SỐ GIAN] (Khu [X]).
Tuân thủ 100% quy chuẩn: không tạo bảng chứa chữ, có khoang cho cô nhân viên tư vấn AI và các vị trí đặt sản phẩm (tối đa 6 slot) khớp database V28, nén Draco+WebP <= 1MB và chụp ảnh WebGL nghiệm thu.
```
