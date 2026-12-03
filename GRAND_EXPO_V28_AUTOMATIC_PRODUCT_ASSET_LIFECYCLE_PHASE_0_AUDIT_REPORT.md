# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE: PHASE 0 DEEP AUDIT & ARCHITECTURE REPORT (REVISED D1)

**Ngày cập nhật:** 2026-12-03  
**Baseline:** Commit `3f28573` (FE Production) · `532e9d5` (BE Render) · `BASELINE_READY_FOR_AUTOMATION` · `LOCAL_FULL_ACCEPTANCE_PASS` · `Human Voice Acceptance: PASS`  
**Phạm vi Phase 0:** Chỉ audit, nghiên cứu và thiết kế kiến trúc theo nghiệp vụ D1 mới; **0** thay đổi source, **0** migration, **0** Gemini calls.

---

## 1. EXECUTIVE SUMMARY

Hệ thống hiện tại đã có **nền tảng lõi mạnh** (SSRF-safe `V28ProductImageService`, `TieredProductImageStore`, `V28AudioCacheService`, `V28AudioBatchManager` dùng SQLite `audio_batch_jobs`, `TieredAudioStorageAdapter` ghi Postgres trước local sau, và `pruneStaleAudioCache` đã được vá ở `532e9d5`).  
Tuy nhiên, vòng đời tự động khi **tạo/sửa/import sản phẩm** mới chỉ dừng ở mức **PARTIAL**:
- **Tạo/sửa sản phẩm đơn lẻ** (`POST /products`, `PATCH /products/:id`) **NOT_IMPLEMENTED** cả tự động tải ảnh lẫn tự động xếp hàng tạo audio Bắc/Nam.
- **Import từ Exhibition Wizard** (`ExhibitionConfigurator.tsx` → `POST /products/batch`) **NOT_IMPLEMENTED** cờ `autoPrepareAudio`, nên không tạo job audio sau khi import website.
- **Import từ ProductCatalog** (`ProductCatalog.tsx` → `POST /products/batch`) đang ở mức **PARTIAL**: đang phụ thuộc checkbox `audioBudgetConfirmed` thủ công, nếu không tick job bị treo ở `paused`.
- **WebP conversion** cho ảnh JPG/PNG tải về **NOT_IMPLEMENTED** (`V28ProductImageService` giữ nguyên đuôi `.jpg`/`.png`/`.webp`, chưa có thư viện như `sharp`).
- **Publish Readiness** mới kiểm tra layout/ownership/active status và warm non-blocking giới hạn **20 gian hàng** (`syncVersionAudioIncremental(version, 20)`), chưa kiểm tra đủ audio Bắc/Nam & ảnh trước khi cho Publish.
- **Giới hạn `MAX_PRODUCTS_PER_COMPANY = 300`**: Hiện tại `MAX_TARGET_PRODUCTS = 1800` ở crawler/batch; cần thay bằng enforcement `<= 300` sản phẩm `status = 'active'` theo từng doanh nghiệp ngay trong DB transaction.

---

## 2. CURRENT ARCHITECTURE & BASELINE (PHASE 0.1)

- **Git HEAD**: `3f28573` trên `release/v28-dual-voice-audio` và `main`.
- **Database**: SQLite (`BE/data/expo_v28_dev.db` local, `CloudDbSyncManager` đồng bộ gzip snapshot lên Neon `expo_sqlite_snapshots` trên Render).
- **Audio Storage**: `LocalAudioStorageAdapter` (local) / `TieredAudioStorageAdapter` (Production: ghi `PostgresAudioStorageAdapter` `expo_v28_audio_blobs` trước, cache đĩa local sau).
- **Image Storage**: `LocalProductImageStore` (local) / `TieredProductImageStore` (Production: `expo_v28_product_images` BYTEA + cache đĩa local).
- **Feature Flags**: `VITE_DUAL_VOICE_ENABLED=true`, `V28_ENABLE_LIVE_AI=false` (visitor không gọi Gemini live).

---

## 3. PRODUCT TRIGGER COVERAGE MATRIX (PHASE 0.2)

| Luồng nghiệp vụ | File · Function · Line | DB Mutation | Image Trigger | Audio / Queue Trigger | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Create Product (lẻ)** | `BE/src/routes/v28Routes.ts` (`POST /products`, L431–442)<br>`FE: ProductCatalog.tsx` L308, `BoothInspectorPanel.tsx` L299 | `v28Db.createProduct()` | **Không** | **Không** | **NOT_IMPLEMENTED** |
| **Update Product (lẻ)** | `v28Routes.ts` (`PATCH /products/:id`, L445–473)<br>`FE: ProductCatalog.tsx` L291/839, `BoothInspectorPanel.tsx` L261 | `v28Db.updateProduct()` | **Không** | Chỉ gọi `markEntityAudioNeedsUpdate('product', id)` nếu đổi `name/price/currency/description`; **không** enqueue tạo lại | **PARTIAL** |
| **Delete / Deactivate Product** | V28 không xóa cứng; `replaceCompanyCatalog` set `status='inactive'` (`v28Routes.ts` L1361); V27 `apiRoutes.ts` L38 | `status='inactive'` | Không | Không tự hủy pending job item cho sản phẩm bị deactivate | **PARTIAL** |
| **Batch Create/Update (`ProductCatalog`)** | `ProductCatalog.tsx` L431–436 → `v28Routes.ts` (`POST /products/batch`, L1159–1406) | `v28Db.runInTransaction()` | Mirror `images[0]` (budget 35s, concurrency 16) + `mirrorMissingProductImagesInBackground()` | `autoPrepareAudio: true`, phụ thuộc `audioBudgetConfirmed` (false → `paused`) | **PARTIAL** |
| **Homepage/Category/Product Import (`ExhibitionConfigurator`)** | `ExhibitionConfigurator.tsx` L532–551, L756 → `POST /products/batch` | `v28Db.runInTransaction()` | Mirror `images[0]` | **Không truyền `autoPrepareAudio`** → không tạo job audio | **NOT_IMPLEMENTED** |
| **URL Import Preview & Confirm** | `v28Routes.ts` (`POST /imports/website`, L857; `POST /imports/url`, L756) | Preview: **0 DB mutation** (0 Gemini). Confirm: qua `/products/batch` | `/imports/url` mirror `images[0]`; `/imports/website` preview chưa mirror | Không gọi Gemini khi Preview | **IMPLEMENTED** (Preview) / **PARTIAL** (Confirm) |
| **Excel Import Commit** | `v28Routes.ts` (`POST /imports/excel/commit`, L719–736) | `excelService.commitPreview()` | **Không** | **Không** | **NOT_IMPLEMENTED** |
| **Auto Allocation** | `v28Routes.ts` (`auto-allocate`) → `exhibitionService.autoAllocateDraftProducts()` | Gán sản phẩm vào Draft slots | Không | Không | **IMPLEMENTED** (Allocation) |
| **Replace Company** | `CompanyManagement.tsx` → `POST /companies` + `replaceCompanyCatalog` | Tạo company mới + deactivate SP cũ | Mirror `images[0]` qua batch | Không tự enqueue 6 shared company MP3 (`welcome`, `company_intro`, `closing` × 2) | **PARTIAL** |
| **Draft Preview & Publish** | `v28Routes.ts` (`L1912–1929`) → `exhibitionService.publishVersion()` (`exhibitionService.ts` L1731) | Chuyển Draft → Published, bảo vệ Published cũ | Không | `syncVersionAudioIncremental(version, 20)` giới hạn **20 gian**, **không** chặn Publish khi thiếu audio/ảnh | **PARTIAL** |

---

## 4. AUDIO LIFECYCLE AUDIT (PHASE 0.3)

1. **Thêm SP mới hiện tại có tạo audio không?** — **Không** (`POST /products` không gọi `audioBatchManager`).
2. **Import URL có tự động enqueue 2 giọng không?** — **Chỉ 1 phần**: `ProductCatalog.tsx` truyền `autoPrepareAudio: true`, nhưng `ExhibitionConfigurator.tsx` không truyền.
3. **Batch import có phụ thuộc `autoPrepareAudio` & `audioBudgetConfirmed` không?** — **Có** (`v28Routes.ts` L1372–1376). Theo yêu cầu mới, cần **bỏ** `audioBudgetConfirmed` thủ công; sau khi lưu SP thành công thì tự động chạy trong phạm vi kỹ thuật an toàn.
4. **Update tên, giá, mô tả xử lý audio thế nào?** — `PATCH /products/:id` mới chỉ gọi `markEntityAudioNeedsUpdate('product', id)` (`v28Routes.ts` L467), chưa tự enqueue.
5. **Chỉ thay ảnh có làm audio mất hiệu lực không?** — **Không** (`speechChanged` tại L459–465 chỉ kiểm tra `name`, `price`, `currency`, `description`).
6. **Import trùng có gọi Gemini lại không?** — **Không**: `estimateDualVoiceProducts()` & `ensureCachedAudio()` kiểm tra `ready` + `contentHash` + `styleHash` + `storage.exists()`.
7. **Một giọng READY, một giọng thiếu xử lý thế nào?** — `estimateDualVoiceProducts()` (`audioBatchManager.ts` L966–1001) tính riêng `northEst` và `southEst`, chỉ enqueue giọng còn thiếu.
8. **Queue có tồn tại sau restart không?** — **Có** (`audio_batch_jobs` lưu SQLite + `CloudDbSyncManager`).
9. **Worker crash phục hồi thế nào?** — `recoverInterruptedJobs()` (`audioBatchManager.ts` L105–137) chuyển job `running`/`queued` có PID chết sang `paused`; với job tự động cần hỗ trợ auto-resume an toàn.
10. **Publish còn giới hạn 20 gian hàng không?** — **Có**: `syncVersionAudioIncremental(version, 20)` (`v28Routes.ts` L1924).
11. **Visitor còn đường gọi live synthesis không?** — **Không**: `allowLiveSynthesis: isAdmin` (`v28Routes.ts` L2169).
12. **Published cũ được bảo vệ thế nào?** — Immutable versions + `pruneStaleAudioCache()` (`532e9d5`).

---

## 5. IMAGE LIFECYCLE AUDIT (PHASE 0.4)

- `V28ProductImageService.ingestImageUrl()` (`BE/src/services/v28ProductImageService.ts` L146–295) đã có SSRF protection trên mọi redirect hop (`MAX_IMAGE_REDIRECTS = 3`), timeout `10,000 ms`, giới hạn `5 MB`, kiểm tra magic bytes JPG/PNG/WebP, lưu content-addressed `<sha256-16>.<ext>` qua `TieredProductImageStore` (Postgres `expo_v28_product_images` + local disk).
- **Khoảng trống**:
  1. **WebP conversion (`NOT_IMPLEMENTED`)**: Hiện chưa nén JPG/PNG sang WebP (chưa có `sharp`).
  2. **Manual Create/Update & Excel Commit (`NOT_IMPLEMENTED`)**: Chưa gọi `ingestImageUrl()`.
  3. **Secondary images `images[1..5]` (`PARTIAL`)**: Hiện mới mirror `images[0]`.
  4. **Retry tải ảnh (`NOT_IMPLEMENTED`)**: Chưa có retry backoff khi tải ảnh lỗi/timeout.

---

## 6. QUEUE & RECOVERY AUDIT (PHASE 0.5)

- **Kiến trúc đề xuất**: Tái sử dụng SQLite (`product_asset_jobs` + `audio_batch_jobs`) + `CloudDbSyncManager` (không cần Redis/BullMQ/RabbitMQ).
- **Bảo vệ đồng thời & sự cố**:
  - **Transactional Outbox**: Ghi intent tải ảnh & tạo audio trong cùng `BEGIN IMMEDIATE` transaction khi lưu SP (chống crash sau khi lưu SP nhưng chưa kịp enqueue).
  - **Stale job guard**: Lưu `content_hash` / `generation_seq` trên job; worker kiểm tra `product.status === 'active'` và `content_hash` hiện tại trước khi gọi Gemini và trước khi commit.
  - **Replace Company**: Tự động cancel pending jobs của company cũ.
  - **429 / Quota / Billing error**: Auto-pause ngay lập tức (không retry vô hạn), giữ nguyên cơ chế `concurrency = 1`, `requestPacingMs >= 15000`, `killSwitch` nội bộ, và `ai_usage_logs` accounting.

---

## 7. ASSET IDENTITY & DEDUPLICATION (PHASE 0.6)

- SP mới → tạo ảnh + 2 giọng Bắc/Nam.
- Đổi `name/price/currency/description` → mark `needs_update`, chỉ tạo lại giọng có `contentHash` đổi.
- Chỉ đổi ảnh → giữ 100% audio cũ. Đổi slot/gian → tái sử dụng ảnh + audio. Import trùng → 0 job trùng. Thiếu 1 giọng → chỉ tạo giọng thiếu. SP inactive → hủy job pending, giữ blob nếu Published cũ còn dùng. Thay company → chuẩn bị 6 shared company audio + product audio riêng.

---

## 8. PUBLISHED PROTECTION & 9. PUBLISH READINESS (PHASE 0.7)

- Cho phép sửa Draft khi queue đang chạy, nhưng **Publish Readiness Gate** phải kiểm tra:
  - Đủ shared company audio (`welcome`, `company_intro`, `closing` × `vi-north`/`vi-south`) + đủ product audio Bắc/Nam (`status = 'ready'`, `needs_update = 0`, `storage.exists() === true`) cho toàn bộ SP được phân bổ trong Draft (bỏ cap 20 gian).
  - **Chính sách ảnh lỗi (chờ duyệt)**: Retry tối đa 3 lần với backoff; nếu vẫn lỗi thì đánh dấu `FAILED` + placeholder sạch (Lựa chọn 1: cảnh báo cho Publish; hoặc Lựa chọn 2: chặn Publish).

---

## 10. COST, PERFORMANCE & `MAX_PRODUCTS_PER_COMPANY = 300` IMPACT AUDIT (PHASE 0.8 & REVISION)

### 10.1. Chính sách D1 mới (Bỏ xác nhận ngân sách thủ công + `MAX_PRODUCTS_PER_COMPANY = 300`)
- **Bỏ hoàn toàn**: Giao diện cấu hình ngân sách Gemini, yêu cầu nhập ngân sách, checkbox `audioBudgetConfirmed`, popup xác nhận chi phí, nút `Generate Audio` bắt buộc sau import, và các ngưỡng `300 req/job` hay `500 req/ngày` cũ.
- **Giới hạn cố định `MAX_PRODUCTS_PER_COMPANY = 300`** trên tổng số SP `status = 'active'` của doanh nghiệp hiện tại:
  - Chưa có SP: thêm tối đa `300`. Đã có `250`: thêm tối đa `50` SP mới. Đã có `300`: chặn thêm SP mới (`409`), **vẫn cho phép cập nhật SP hiện có**, **import trùng không tăng số lượng**, **không tự động xóa SP cũ** để nhường chỗ.
  - Khi thay doanh nghiệp, doanh nghiệp mới có hạn mức riêng `300` SP; `Published` cũ và tài nguyên liên quan được bảo vệ.

### 10.2. Chi phí & Thời gian tham chiếu (tối đa 300 SP mới)
Dựa trên `audioBatchManager.ts` (L1010–1011: **`$0.00308` / MP3 request**, `~20.7s` / request ở `concurrency = 1`, pacing `15s`):

| Kịch bản | Số Gemini Requests | Chi phí ước tính (USD) | Thời gian ước tính |
| :--- | :---: | :---: | :---: |
| **1 SP mới** (Bắc + Nam) | `2` | **`$0.0062`** | `~41 giây` |
| **10 SP mới** | `20` | **`$0.0616`** | `~6.9 phút` |
| **50 SP mới** | `100` | **`$0.3080`** | `~34.5 phút` |
| **100 SP mới** | `200` | **`$0.6160`** | `~69 phút` |
| **300 SP mới** (+ tối đa 6 shared company MP3) | `600` (`+ 6`) | **`$1.8480`** (`$1.8665`) | `~3.45 giờ` |
| **SP trùng / chỉ đổi ảnh / đổi slot** | `0` | **`$0`** | `0 giây` |
| **SP thiếu 1 giọng** | `1` | **`$0.0031`** | `~21 giây` |

### 10.3. Audit ảnh hưởng của `MAX_PRODUCTS_PER_COMPANY = 300` trên 11 thành phần
1. **Crawler (`v28WebsiteCrawlerService.ts`)**: `MAX_TARGET_PRODUCTS` hiện là `1800` (L22). Cập nhật tính `remainingQuota = Math.max(0, 300 - activeCount)` để dừng thu thập đúng hạn mức SP mới hợp lệ, không trùng.
2. **Import Preview (`POST /imports/website`, `WebsiteProductPreviewPanel.tsx`)**: Phân loại rõ từng dòng `NEW` / `UPDATE` / `DUPLICATE_SKIP`; hiển thị `Hiện có: X / 300 · Có thể thêm mới: (300 - X)`.
3. **Product Service & DB Transactions (`v28Database.ts`, `POST /products`)**: Kiểm tra `COUNT(*)` SP `active` của company **bên trong SQLite `BEGIN IMMEDIATE` transaction** để chống race condition.
4. **Batch Import (`POST /products/batch`) & Excel Import (`POST /imports/excel/commit`)**: Trong transaction, cho phép `UPDATE`/`SKIP`, chỉ đếm `CREATE` mới vào `activeCount + createdSoFar <= 300`.
5. **Company Replacement**: Doanh nghiệp mới có `activeCount = 0` → đủ `300` SP quota riêng.
6. **Auto Allocation (`exhibitionService.ts` L1904) — Phân bổ 300 SP với sức chứa `48` gian × `6` slot = `288` slots**:
   - Không tự ý thay đổi bố cục 48 gian hiện tại.
   - Trong bố cục 48 gian (`288` slots): `autoAllocateDraftProducts()` phân bổ tối đa `288` SP vào 48 gian, tối đa `12` SP dư (`overflowProductIds`) nằm an toàn trong Kho sản phẩm.
   - Nếu Admin chủ động muốn trưng bày đủ `300/300` SP, có thể chọn `50` gian (vd `5 khu × 10 gian` hoặc `10 khu × 5 gian`) khi tạo Draft mới trong `ExhibitionConfigurator` (đã nằm trong giới hạn `<= 300` gian).
7. **Audio Queue & Image Queue**: Tối đa 300 SP active/company; `concurrency = 1`, pacing `15s` (audio) và bounded concurrency `<= 4` (ảnh) không ảnh hưởng Visitor FPS/World Load.
8. **Publish Readiness**: Kiểm tra đủ audio & ảnh cho các SP được phân bổ trong Draft (`<= 288` hoặc `<= 300`).

### 10.4. Admin UX đơn giản hóa
- Hiển thị: `Tổng sản phẩm hiện tại / 300`, tiến độ Hình ảnh, tiến độ Audio Miền Bắc, tiến độ Audio Miền Nam, số SP **READY** / **Đang xử lý** / **Lỗi**, nguyên nhân lỗi và nút **Retry**. Không có trang quản lý ngân sách.

---

## 11. PROPOSED ARCHITECTURE, SOURCE PLAN & ROADMAP (PHASE 0.9)

- **Thứ tự Roadmap tối ưu**: Gộp **Phase 4 (Persistent Queue/Outbox + `300`-product DB transaction guard)** vào ngay **Phase 1 (Automatic Trigger)** để mọi lane Image (Phase 2) & Dual-Voice Audio (Phase 3) chạy trên nền Outbox bền vững ngay từ đầu:
  - **Phase 1**: Outbox `product_asset_jobs` + `MAX_PRODUCTS_PER_COMPANY = 300` backend enforcement + hooks tại `POST /products`, `PATCH /products/:id`, `POST /products/batch`, `POST /imports/excel/commit`, `ExhibitionConfigurator`. *(1–1.5 ngày)*
  - **Phase 2**: Image Worker (tải `images[]`, WebP conversion nếu duyệt `sharp`, retry backoff 3 lần). *(1 ngày)*
  - **Phase 3**: Dual-Voice Audio Worker (auto-enqueue thiếu Bắc/Nam & 6 shared company audio, bỏ `audioBudgetConfirmed`, giữ `concurrency=1`, pacing `15s`, auto-pause 429/billing). *(1 ngày)*
  - **Phase 4**: Asset Lifecycle & Deduplication (cross-source dedup, skip audio khi chỉ đổi ảnh, cancel khi inactive/đổi company, `pruneStaleAudioCache`). *(0.5–1 ngày)*
  - **Phase 5**: Admin Progress Tracking UI (`X/300`, tiến độ Ảnh/Bắc/Nam, READY/Đang xử lý/Lỗi, Retry). *(1 ngày)*
  - **Phase 6**: Publish Readiness Gate (đủ Bắc/Nam + shared company + storage exists, bỏ cap 20 gian). *(0.5–1 ngày)*
  - **Phase 7**: Storage, Cloud Sync & Portability verification. *(0.5 ngày)*
  - **Phase 8**: Mocked E2E & Concurrency Tests. *(1 ngày)*
  - **Phase 9**: Final Local & Production Acceptance. *(0.5 ngày)*

---

## 12. CÁC QUYẾT ĐỊNH CẦN BẠN PHÊ DUYỆT TRƯỚC KHI BẮT ĐẦU PHASE 1

*(Quyết định D1 đã chốt theo yêu cầu mới: bỏ xác nhận ngân sách thủ công + `MAX_PRODUCTS_PER_COMPANY = 300`)*:
1. **Chuyển đổi WebP cho ảnh JPG/PNG**: Đồng ý thêm thư viện `sharp` vào `BE/package.json` ở Phase 2 để nén ảnh JPG/PNG tải về sang `.webp`, hay giữ nguyên định dạng JPG/PNG như hiện tại?
2. **Chính sách ảnh lỗi khi Publish**: Chọn **Lựa chọn 1** (retry 3 lần, lỗi thì dùng placeholder sạch + cảnh báo cho Publish) hay **Lựa chọn 2** (chặn cứng Publish nếu còn ảnh `FAILED`)?
3. **Phân bổ 300 SP trên bố cục 48 gian (288 slots)**: Đồng ý giữ nguyên bố cục 48 gian (`288` slots + tối đa `12` SP `overflowProductIds` trong Kho sản phẩm, trừ khi Admin tự chọn 50 gian ở Draft mới)?
4. **Phê duyệt bắt đầu Phase 1** (Outbox + `MAX_PRODUCTS_PER_COMPANY = 300` + Automatic Triggers).
