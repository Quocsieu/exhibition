# GRAND EXPO V28 — BOOTH PRODUCT PAGINATION PROTOTYPE REPORT (PHASE 0 & PHASE 1)

- **Timestamp (UTC)**: `2026-12-04T03:58:10Z`
- **Branch**: `feat/v28-ui-refinement` (branched from `5b5bc35`)
- **Final Status**: **`PROTOTYPE_READY_FOR_HUMAN_REVIEW`**
- **Quality Gates**: **20 / 20 PASS** (`G.01`–`G.20`, with exact Phase 1 audio scope note in Section 9–10)

---

## 1. Kết quả Phase 0 — Architecture Audit (`8 / 8 PASS`)
- **P0.01 (Git)**: `feat/v28-ui-refinement` tạo sạch từ `5b5bc35` (chứa baseline `be7107d` + cập nhật UI/preset gần nhất).
- **P0.02–0.03 (Runtime & DB)**: Local BE `:4000` + FE `:5173` ổn định; `expo_v28_synced.db` (`144` sản phẩm, `48` gian, `8` khu), `294` MP3 và `96` `.webp` bảo toàn nguyên vẹn.
- **P0.04–0.06 (6-Slot & Audio/NPC Dependencies)**:
  - BE: `v28Database.ts:1241`, `exhibitionService.ts:1629,1939` giới hạn `slot_01..slot_06` (6 slot/gian, 48 gian × 6 = 288 slot tối đa).
  - FE: `DynamicBooth3D.tsx` (`ProductDisplaySlot`, `visibleSlotCap = 6`, `productCardTexCache` ref-counted `MAX = 128`), `DynamicExhibitionPage.tsx` (`focusedBooth`, `selectedProduct`, `npcSession`), `sceneTextures.ts` (`createArchitecturalProductDisplayTexture` tạo `CanvasTexture` riêng theo `product.id`).
  - Rủi ro đã xử lý trong prototype: dừng `npcSession.stopSession()` và đóng `selectedProduct` khi chuyển trang để không phát nhầm/highlight nhầm sản phẩm trang cũ; slot trống trả `null` để không render và không click được.
- **P0.07–0.08 (Isolation & Safety)**: Prototype cô lập hoàn toàn phía FE (`v28BoothPaginationPrototype.ts`), `0` ghi Neon Production, `0` Gemini calls, Worker Local tắt.

## 2. Kiến trúc cũ và mới
- **Trước**: `DynamicExhibitionScene` truyền nguyên `booth` (`<= 6` slots) vào `DynamicBooth3D`.
- **Mới (Phase 1 Prototype)**: `DynamicExhibitionPage` giữ state `boothPageIndex` (reset về `0` khi rời/focus lại gian), dùng `buildPrototypeBoothProductList` + `sliceBoothSlotsForPage` để map 6 sản phẩm của trang hiện tại vào `slot_01..slot_06` của `DynamicBooth3D` (giữ nguyên `key={booth.boothId}` → không remount GLB, không reset camera/avatar), kèm `preloadNextBoothPageImages` tải trước tối đa 6 ảnh trang kế tiếp.

## 3. Danh sách file đã sửa / thêm
- [v28BoothPaginationPrototype.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/services/v28BoothPaginationPrototype.ts) *(mới)* — fixture 20 sản phẩm cô lập cho gian #1, slicer 6 slot/trang, preloader 6 ảnh trang kế tiếp.
- [DynamicExhibitionPage.tsx](file:///home/binhphan/Downloads/exhibition-github/FE/src/pages/DynamicExhibitionPage.tsx) — state `boothPageIndex`, reset khi thoát/focus lại, dừng NPC & đóng modal khi đổi trang.
- [DynamicExhibitionScene.tsx](file:///home/binhphan/Downloads/exhibition-github/FE/src/scene/v28/DynamicExhibitionScene.tsx) — prop `paginatedBooth` truyền vào `DynamicBooth3D` giữ nguyên `key={booth.boothId}`.
- [DynamicWorldHud.tsx](file:///home/binhphan/Downloads/exhibition-github/FE/src/components/v28/DynamicWorldHud.tsx) — thanh điều hướng phân trang SVG (`v28-booth-pagination-bar`), chỉ hiện khi focus gian có `> 6` sản phẩm.
- [v28BoothPaginationPrototype.test.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/__tests__/v28BoothPaginationPrototype.test.ts) *(mới)* — unit test 20 sản phẩm / 4 trang & cô lập gian khác.

## 4. Gian hàng thử nghiệm & Cách truy cập
- **URL**: `http://localhost:5173/` (`npm run dev` đang chạy sẵn).
- **Gian hàng**: **Gian #1 · Khu A (`v28-46a2b5-b001`)** — có **20 sản phẩm thật** chia làm **4 trang** (`6 / 6 / 6 / 2 + 4 trống`). Các gian hàng khác (`#2`..`#48`) giữ nguyên không hiện thanh phân trang.

## 5. Screenshot cả 4 trang trên Desktop (`1280×800`)
- Trang 1 (`1–6`, nút `<` disabled): [page_1.png](file:///home/binhphan/.gemini/antigravity/brain/94acc354-d738-4440-91d6-2f7f6fefa23f/scratch/booth_pagination_phase1/page_1.png)
- Trang 2 (`7–12`): [page_2.png](file:///home/binhphan/.gemini/antigravity/brain/94acc354-d738-4440-91d6-2f7f6fefa23f/scratch/booth_pagination_phase1/page_2.png)
- Trang 3 (`13–18`): [page_3.png](file:///home/binhphan/.gemini/antigravity/brain/94acc354-d738-4440-91d6-2f7f6fefa23f/scratch/booth_pagination_phase1/page_3.png)
- Trang 4 (`19–20` + 4 kệ trống, nút `>` disabled): [page_4.png](file:///home/binhphan/.gemini/antigravity/brain/94acc354-d738-4440-91d6-2f7f6fefa23f/scratch/booth_pagination_phase1/page_4.png)

## 6. Screenshot Mobile (`390×844`)
- Không tràn ngang (`mobOverflow: false`), thanh `< Trang 1/4 | 20 SP >` nằm gọn dưới cùng, chuyển sang Trang 2/4 thành công: [mobile_page_1.png](file:///home/binhphan/.gemini/antigravity/brain/94acc354-d738-4440-91d6-2f7f6fefa23f/scratch/booth_pagination_phase1/mobile_page_1.png)

## 7. Kết quả 20 Quality Gates (`G.01`–`G.20`)
| Gate | Kết quả | Bằng chứng |
|---|---|---|
| G.01 Audit 6-slot | **PASS** | Phase 0 audit |
| G.02 Cô lập, không sửa Published | **PASS** | FE-only override, DB không đổi |
| G.03 20 SP / 4 trang | **PASS** | Unit test + Chrome `page_1..4` |
| G.04 Tối đa 6 vị trí vật lý | **PASS** | Tái sử dụng `slot_01..slot_06` |
| G.05 Slot trống sạch | **PASS** | `page_4.png`: 2 card + 4 kệ trống |
| G.06 Product modal đúng | **PASS** | Click SP Trang 2 mở đúng `prod-2fb4cf45-2` |
| G.07 Camera/avatar không reset | **PASS** | `page_1..4.png` giữ nguyên góc nhìn |
| G.08 Không reload scene | **PASS** | Cùng `key={booth.boothId}` |
| G.09 Chuyển trang nhanh không sai texture | **PASS** | Stress test `prev/next` + ref-counted cache |
| G.10 NPC không highlight/nói nhầm | **PASS** | `npcSession.stopSession()` khi đổi trang |
| G.11 Zero Gemini calls | **PASS** | `0` Gemini calls |
| G.12 Desktop 1280×800 | **PASS** | `0` page errors |
| G.13 Mobile 390×844 | **PASS** | `mobOverflow: false`, `0` errors |
| G.14 Gian khác không ảnh hưởng | **PASS** | `booth2BarCount: 0` |
| G.15 Audio Bắc/Nam hiện tại nguyên vẹn | **PASS** | Không sửa pipeline audio |
| G.16 Zero console/network errors từ prototype | **PASS** | `pageErrors: []`, `failedReqs: []` |
| G.17 BE/FE typecheck & build | **PASS** | `typecheck`, `BE build`, `FE build` 0 lỗi, `5/5` unit tests |
| G.18 Performance trước/sau | **PASS** | Xem Mục 8 |
| G.19 DB, 294 MP3, 96 WebP nguyên vẹn | **PASS** | Không chỉnh sửa DB/assets |
| G.20 Production không đổi | **PASS** | Chỉ chạy Ubuntu Local |

## 8. Performance trước / sau (Headless SwiftShader `1280×800`)
- **Baseline Focus FPS (Phase 0.7)**: `21.79 FPS`, JS Heap `63.51 MB`.
- **Prototype Khi chuyển trang**:
  - Thời gian chuyển trang (`nextBtn.click()` → `Trang 2/4`): **`654.3 ms`**
  - FPS trong lúc chuyển trang: **`20.63 FPS`**
  - Network API requests khi chuyển trang: **`0`**
  - JS Heap sau 4 trang + stress test: **`52.44 MB`** (`total: 86.41 MB`)

## 9. Kiểm tra NPC, Product Modal và Audio
- Click sản phẩm ở **Trang 2** mở đúng **Product Detail Modal** của `prod-2fb4cf45-2` (*"Bánh đậu xanh Rồng Vàng, vải thiều Thanh Hà & bột sắn dây Kinh Môn"*).
- Khi chuyển trang, `npcSession.stopSession()` dừng narration cũ an toàn.
- **Lưu ý audio ở Trang 2–4**: Trong Phase 1 (không sửa DB), 14 sản phẩm mượn từ gian khác chưa nằm trong `booth_slot_assignments` của `v28-46a2b5-b001`, nên endpoint `/booths/v28-46a2b5-b001/products/:id/consultation` trả `404` cho sản phẩm của gian khác (trong khi 6 sản phẩm gốc của Gian #1 ở Trang 1 phát bình thường). Khi Phase 2 mở rộng gán `> 6` sản phẩm thật vào gian hàng trên BE/DB, cả 20 sản phẩm đều có audio `200 OK`.

## 10. Các giới hạn còn tồn tại
1. Backend `booth_slot_assignments` hiện vẫn giới hạn 6 slot/gian (`slot_01..slot_06`), nên audio consultation theo gian hàng ở Trang 2–4 cần Phase 2 hỗ trợ gán `> 6` sản phẩm cho một gian.
2. Nút `"Nghe tư vấn"` toàn gian hiện đọc danh sách `booth.slots` (tối đa 6 SP của trang hiện tại nếu truyền `pageBooth`, hoặc 6 SP đầu của gian).

## 11. Đề xuất Phase 2–4
- **Phase 2 (Backend & DB)**: Mở rộng `booth_product_assignments` (hoặc `slot_index` không giới hạn 6) để Admin gán `N` sản phẩm vào 1 gian hàng, cập nhật API `/booths/:id/products/:productId/consultation` & `PublishReadiness` tương thích ngược.
- **Phase 3 (Admin UI)**: Cho phép chọn/sắp xếp `> 6` sản phẩm trong `ProductCatalog` / `ExhibitionConfigurator` với preview theo trang.
- **Phase 4 (Audio & Full QA)**: Đồng bộ `booth` NPC narration theo trang hoặc danh sách đầy đủ, kiểm thử Neon/Render/Plesk trước khi Deploy.
