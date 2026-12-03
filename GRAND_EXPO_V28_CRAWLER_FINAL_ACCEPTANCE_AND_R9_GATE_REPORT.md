# GRAND EXPO V28 — CRAWLER FINAL ACCEPTANCE & PHASE R9 SOURCE ACCESS GATE REPORT

- **Date:** `2026-12-02 22:14 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + local fixes chưa commit)
- **Final Status:** **`IMPLEMENTATION_FIXED_SOURCE_ACCESS_BLOCKED`**

---

## 1. FINAL CRAWLER ACCEPTANCE MATRIX

| Nhóm tiêu chí | Implementation (File / Line) | Test Evidence | Status | Remaining Issue |
|---|---|---|---|---|
| **2.1. Global Rate Limiter** (`≤ 40 req/60s`, `concurrency ≤ 2`, `spacing ≥ 1600ms`, shared origin, independent origins, `AbortSignal`, no post-block dispatch) | [`originRateLimiter.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/integrations/originRateLimiter.ts) (`acquire`, `checkActiveBlock`, `globalOriginRateLimiter`) | [`v28CrawlerRateLimitAndRecovery.test.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/__tests__/v28CrawlerRateLimitAndRecovery.test.ts) Tests `1–6` | **PASS** | Single-process only (multi-instance cần Redis/shared store) |
| **2.2. Request Accounting** (`pagesAttempted`, `pagesSucceeded`, `pagesFailed`, `outboundRequests`, redirects, `robots.txt`/`sitemap.xml`, `maxPages` trên lỗi) | [`v28WebsiteCrawlerService.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/services/v28WebsiteCrawlerService.ts) (`pagesAttempted`, `outboundRequests`), [`productAdapter.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/integrations/productAdapter.ts) | `v28CrawlerRateLimitAndRecovery.test.ts` Tests `12–16`, `v28WebsiteCrawlerPhase1.test.ts` | **PASS** | `pagesScanned` giữ alias `pagesAttempted` để tương thích ngược |
| **2.3. Circuit Breaker** (dừng ngay `429`/WAF, `Retry-After` seconds & HTTP-date, missing `Retry-After`, persist qua restart, `0` auto-retry) | [`originRateLimiter.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/integrations/originRateLimiter.ts) (`parseRetryAfterSec`, `markBlocked`, `persistBlocks`), [`productAdapter.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/integrations/productAdapter.ts) | `v28CrawlerRateLimitAndRecovery.test.ts` Tests `7–20`, `v28WebsiteImport.test.ts` | **PASS** | Không |
| **2.4. Checkpoint & Cache** (`26` SP hợp lệ, `118` pending URLs, resume không re-fetch, `0` dupe, không false `DISCOVERY_COMPLETE`, `robots.txt`/`sitemap.xml` TTL, SSRF) | [`v28WebsiteCrawlerService.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/services/v28WebsiteCrawlerService.ts) (`pendingProductUrls`, `blockedOrDeferredUrls`, `crawlCheckpointStore`) | `v28CrawlerRateLimitAndRecovery.test.ts` Tests `12–20`, `v28Item8ImportCoverageAndIntegrity.test.ts` | **PASS** | Không |
| **2.5. Admin UI Status** (`RATE_LIMITED`, `BLOCKED`, `PARTIAL`, `pendingPagesCount`, `Retry-After`) | [`WebsiteProductPreviewPanel.tsx:294-299`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/FE/src/components/adminV28/WebsiteProductPreviewPanel.tsx#L294-L299), [`v28Api.ts:821`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/FE/src/services/v28Api.ts#L821), [`ExhibitionConfigurator.tsx:99`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/FE/src/components/adminV28/ExhibitionConfigurator.tsx#L99), [`v28Routes.ts:938-971`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/routes/v28Routes.ts#L938-L971) | `npm run typecheck`, `npm run build -w FE`, `v28UiBAdminRefinementAndDraftGuards.test.ts` | **PASS** | Đã sửa bug uppercase/lowercase `discoveryStatus` |

---

## 2. FINAL GAP FIX & REGRESSION

- **Gap sửa thêm trong lượt kiểm tra này:** `BE/src/routes/v28Routes.ts` trả `discoveryStatus` chữ thường (`'partial'`, `'blocked'`), khiến `STATUS_META[discoveryStatus]` trong `WebsiteProductPreviewPanel.tsx` rơi về `DISCOVERY_COMPLETE`. Đã chuẩn hóa uppercase + mapping `'COMPLETE' -> 'DISCOVERY_COMPLETE'` và bổ sung `'RATE_LIMITED'` vào FE types (`v28Api.ts`, `ExhibitionConfigurator.tsx`).
- **Full Regression sau sửa cuối (`task-1252`):**
  - `npm run typecheck` (`BE` + `FE`): **PASS** (`0` lỗi).
  - `npm run build -w FE`: **PASS** (`built in 26.41s`).
  - `npx vitest run --maxWorkers=2`: **`81/81` test files PASS, `326/326` tests PASS** (`0` failed, `0` skipped).
  - SQLite (`BE/data/expo_v28_dev.db`): `PRAGMA integrity_check: ok`, `foreign_key_check: []` (`12` demo products, `20` booths, `13` Gemini MP3, `12` Legacy WAV nguyên vẹn, `0` Gemini calls).

---

## 3. PHASE R9 — SOURCE ACCESS PREFLIGHT & AUTHORIZED RESUME PLAN

- **Trạng thái trên đĩa (`0` request mới gửi tới `trienlamso.vn`):**
  - `BE/data/.crawler_origin_state.json`: chưa tồn tại (`False`), `robots.txt` / `sitemap.xml` cache trống.
  - Last HTTP 429 ghi nhận: `2026-12-02 17:28:52 +07:00` (`task-1101`, `sitemap.xml HTTP 429`, `Retry-After` không trả về -> `UNKNOWN`), trước đó có WAF PoW `/__mbws_challenge/verify` và `X-RateLimit-Limit: 60`.
  - **Dữ liệu đã bảo toàn:** **`26`** sản phẩm hợp lệ trong `scratch/phase6a_discovery/discovered_products.json`; **`118`** URLs còn thiếu (`144` tổng).
- **Điều kiện mở khóa R9:**
  1. Chủ website `trienlamso.vn` xác nhận mở quyền truy cập / whitelist IP Windows, **hoặc**
  2. Cung cấp file **Excel/CSV/JSON** export hợp lệ cho `118–144` sản phẩm.
- **Kế hoạch Resume sau khi được phép (`~118 × 1.6s ≈ ~3.2–4 phút`):**
  1. Kiểm tra kết nối 1 request giới hạn (dừng ngay nếu gặp `429`/WAF).
  2. Chạy **1 crawler job duy nhất** qua `OriginRateLimiter` (`40 req/phút`, `concurrency ≤ 2`, `spacing ≥ 1.6s`) chỉ trên `118` URLs còn thiếu (`0` re-fetch `26` SP đã có).
  3. Merge theo canonical URL, validate đủ dataset, xuất preview và chuyển sang **Phase 6B** (trước khi chạm Budget Gate Gemini).
