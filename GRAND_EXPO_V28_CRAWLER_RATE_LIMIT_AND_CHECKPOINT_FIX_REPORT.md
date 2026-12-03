# GRAND EXPO V28 — CRAWLER RATE LIMIT & CHECKPOINT FIX REPORT

- **Date:** `2026-12-02 22:05 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + local changes chưa commit)
- **Final Status:** **`IMPLEMENTATION_FIXED_SOURCE_ACCESS_BLOCKED`** *(Implementation R0–R8 đã hoàn tất & PASS `326/326` tests; chưa tự động crawl lại `trienlamso.vn` tại R9 khi chưa có xác nhận mở quyền truy cập / export)*

---

## 1. ROOT CAUSES ĐÃ XÁC MINH & BEFORE / AFTER

| Vấn đề | Before (`2bc78d3`) | After (R1–R6 Fix) |
|---|---|---|
| **Global Per-Origin Rate Limiter** | Không có (`DETAIL_FETCH_CONCURRENCY = 8`, `0` pacing) | [`originRateLimiter.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/integrations/originRateLimiter.ts): `40 req / 60s` rolling window, `maxConcurrency = 2`, `minSpacingMs = 1600` trong process |
| **`maxPages` & Accounting** | `pagesScanned` chỉ tăng khi `fetchHtml` thành công → `maxPages=40` vẫn bắn **`147`** requests | `pagesAttempted` tăng trên mọi lượt thử (cả `429`/error) + đếm `outboundRequests`, `pagesSucceeded`, `pagesFailed` |
| **HTTP 429 & WAF Circuit Breaker** | Không dừng khi gặp `429`/`CAPTCHA_BLOCKED`, bắn tiếp ~118 URLs | Dừng ngay lập tức (`break`), đọc `Retry-After` (seconds & HTTP-date), persist blocked state (`BE/data/.crawler_origin_state.json`), trả `RATE_LIMITED` / `ACCESS_BLOCKED` |
| **Checkpoint Recovery** | Pop hết wave lỗi, trả `hasMore: false` & `DISCOVERY_COMPLETE` sai | Giữ nguyên toàn bộ URL bị `429`/chưa chạy vào `pendingProductUrls` (`hasMore: true`), resume chỉ quét phần còn thiếu (`0` trùng, `0` re-fetch) |
| **Cache & `robots.txt`** | Fetch lại `robots.txt`/`sitemap.xml`, không check `Disallow: /` | Cache `robots.txt` & `sitemap.xml` (TTL 15 phút, không cache challenge), chặn ngay nếu `Disallow: /` |
| **API / Admin Status** | `v28Routes.ts` trả `'empty'` khi `429` có `0` SP | Trả `discoveryStatus: 'blocked'` (khi 0 SP) / `'partial'` (khi >0 SP) kèm `retryAfterSec`, `pagesAttempted`, `outboundRequests` |

---

## 2. DANH SÁCH FILE THAY ĐỔI

- **Thêm mới:**
  - [`BE/src/integrations/originRateLimiter.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/integrations/originRateLimiter.ts)
  - [`BE/src/__tests__/v28CrawlerRateLimitAndRecovery.test.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/__tests__/v28CrawlerRateLimitAndRecovery.test.ts)
- **Cập nhật:**
  - [`BE/src/integrations/productAdapter.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/integrations/productAdapter.ts)
  - [`BE/src/services/v28WebsiteCrawlerService.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/services/v28WebsiteCrawlerService.ts)
  - [`BE/src/routes/v28Routes.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/routes/v28Routes.ts)
  - [`BE/src/__tests__/v28WebsiteCrawlerPhase1.test.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/__tests__/v28WebsiteCrawlerPhase1.test.ts)
  - [`.gitignore`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/.gitignore) (ignore `BE/data/.crawler_origin_state.json`)
- **Bảo toàn từ các Phase trước:** `v28Phase4AudioMigration.test.ts`, `v28WebsiteImport.test.ts`.

---

## 3. LOCAL MOCK EVIDENCE & FULL REGRESSION

- **Before vs After (kịch bản 144 URLs, `maxPages=40`, `429` sau 27 reqs):**
  - **Before:** `147` outbound requests, `hasMore: false`, `pendingPagesCount: 0`, `stopReason: 'DISCOVERY_COMPLETE'` (sai).
  - **After:** **`<= 31`** outbound requests (dừng ngay tại wave `<= 2` gặp `429`), `stopReason: 'RATE_LIMITED'`, `retryAfterSec: 180`, `discoveredProducts: 26`, `checkpoint.hasMore: true`, `pendingPagesCount: 118`; sau khi `clearOriginBlock()` và resume -> quét đúng **`118`** URLs còn thiếu (`0` re-fetch 26 SP đầu, `0` duplicates).
- **`v28CrawlerRateLimitAndRecovery.test.ts`:** **`5/5` PASS** (rolling 40/60s, spacing `>= 1600ms`, concurrency `<= 2`, `AbortSignal`, `Retry-After` seconds/HTTP-date, persistence qua restart, WAF + `robots.txt` `Disallow: /`).
- **`npm run typecheck`, `npm run build -w BE`, `npm run build -w FE`:** **PASS** (`0` lỗi).
- **`npx vitest run --maxWorkers=2`:** **`81/81` test files PASS, `326/326` tests PASS** (`321` baseline + `5` mới, `0` failed, `0` skipped).
- **`git diff --check` & SQLite:** Sạch; `PRAGMA integrity_check: ok`, `foreign_key_check: []` (`12` demo products, `20` booths, `13` Gemini MP3, `12` Legacy WAV, `26` recovered products trong `discovered_products.json` nguyên vẹn).

---

## 4. KNOWN LIMITATIONS & SOURCE ACCESS GATE (PHASE R9)

- **Multi-instance limitation:** `OriginRateLimiter` điều phối trong 1 backend process (và persist block state qua file cục bộ `BE/data/.crawler_origin_state.json`); nếu triển khai nhiều backend instances độc lập không chia sẻ storage/Redis, mỗi instance sẽ giữ một rolling window riêng.
- **Dữ liệu đã bảo toàn:** **`26`** sản phẩm hợp lệ trong `scratch/phase6a_discovery/discovered_products.json`; **`118`** URLs còn thiếu.
- **Điều kiện tiếp tục Phase 6A/6B:** Chờ xác nhận từ người dùng rằng `https://trienlamso.vn/` đã cho phép kết nối lại (hoặc cung cấp file Excel/JSON 118–144 SP) trước khi chạy một lượt resume duy nhất qua rate limiter mới (`40 req/phút`, `concurrency = 2`, `spacing = 1,600ms`).
- **Rollback instructions:** `git checkout -- BE/src/integrations/productAdapter.ts BE/src/services/v28WebsiteCrawlerService.ts BE/src/routes/v28Routes.ts BE/src/__tests__/v28WebsiteCrawlerPhase1.test.ts .gitignore` và xóa `BE/src/integrations/originRateLimiter.ts`, `BE/src/__tests__/v28CrawlerRateLimitAndRecovery.test.ts`.
