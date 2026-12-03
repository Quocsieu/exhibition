# GRAND EXPO V28 — WEBSITE CRAWLER RATE LIMIT ROOT CAUSE AUDIT REPORT

- **Date:** `2026-12-02 21:47 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + 3 preserved files)
- **Mode:** **READ-ONLY AUDIT & LOCAL MOCK INSTRUMENTATION** (0 requests tới `trienlamso.vn`, 0 sửa source, 0 Gemini calls, 0 ghi DB).

---

## 1. KẾT LUẬN TỔNG QUÁT

**Status:** **`MIXED_IMPLEMENTATION_AND_SOURCE_LIMITATION`**

- `task-1094` và `task-1101` đều đã **dừng hoàn toàn** (`manage_task list` chỉ còn `task-837` BE `:4000` và `task-838` FE `:4175`).
- `26` sản phẩm trong `scratch/phase6a_discovery/discovered_products.json` đều **hợp lệ 100%** (`uniqueUrls: 26`, `dupes: 0`, `missingName/Price/Desc/Images/Sku: 0`).

---

## 2. ROOT CAUSE ĐÃ TÁI HIỆN BẰNG LOCAL INSTRUMENTATION

Khi tái hiện chính xác `task-1094` (`discoveryMode: 'full', maxPages: 40`, server giả lập trả `HTTP 429` sau `30` requests) bằng `crawlWebsiteForProducts` (`crawler_instrumentation.mjs`):

```text
totalOutboundHttpRequests: 147   (dù truyền maxPages: 40!)
maxConcurrent: 8                 (Promise.allSettled waveSize = 8)
uniqueUrls: 147, duplicatesCount: 0
pagesScannedReported: 25, discovered: 24, failedExtractionCount: 120
hasMore: false, pendingPagesCount: 0, stopReason: 'DISCOVERY_COMPLETE'
```

### 4 Lỗi Implementation trong `BE/src/services/v28WebsiteCrawlerService.ts`
1. **`maxPages` không giới hạn actual outbound HTTP requests (`line 761` vs `784`):** `pagesScanned++` chỉ tăng khi `fetchHtml` thành công (`r.status === 'fulfilled'`). Khi server bắt đầu trả `HTTP 429`, `pagesScanned` đóng băng (vd: `25` < `40`), nên vòng lặp **tiếp tục bắn toàn bộ 118–120 URLs còn lại**!
2. **Không dừng ngay khi gặp `HTTP_429` / `CAPTCHA_BLOCKED` (`line 788`):** `blockedErrors++` có đếm nhưng **không `break` vòng lặp wave**, dẫn tới burst `~118` request `429` liên tiếp ở `DETAIL_FETCH_CONCURRENCY = 8`.
3. **Checkpoint làm rơi các URL bị `429`:** Wave pop URL khỏi `candidateLinks` nhưng không đẩy các URL bị `429` vào `pendingProductUrls`, nên trả sai `hasMore: false, pendingPagesCount: 0, stopReason: 'DISCOVERY_COMPLETE'`.
4. **Thiếu Global Per-Origin Rate Limiter:** Không có bộ điều tiết `requests/minute` theo origin, không có `Retry-After` cooldown và `DETAIL_FETCH_CONCURRENCY = 8` quá cao so với `X-RateLimit-Limit: 60`.

### Giải thích vì sao `task-1101` vẫn dính `sitemap.xml HTTP 429` sau 65s
- `task-1094` kết thúc lúc `17:27:23` sau khi bắn **`~147+` outbound requests** (với `~118` lỗi `429` liên tiếp) trong ~18 giây.
- `task-1101` gọi `sitemap.xml` lúc `17:28:52` (chỉ **89 giây** sau burst `147+` requests). Website nguồn (`trienlamso.vn` nginx/Laravel throttle) áp dụng khóa tạm thời / penalty window dài hơn 65s sau burst `429` nghiêm trọng (và WAF `/__mbws_challenge/verify`), không trả header `X-RateLimit-Reset` hoặc `Retry-After` trong response đã lưu (`UNKNOWN`).

---

## 3. KIỂM TRA 15 ĐIỂM TRONG SOURCE FLOW

1. **Pacing:** Không có trong crawler; chỉ có ở script ngoài (`targetCount=1` -> `1` HTTP GET/call).
2. **Amplification:** `targetCount=1` (product URL) = **`1`** request; `discoveryMode='full'` = **`~147–174`** requests/API call.
3. **`maxPages`:** Chỉ đếm trang HTML thành công, bỏ qua `429`/`403`/`robots.txt`/`sitemap.xml`/redirects.
4. **Parallel workers:** Không có worker song song; chỉ có `DETAIL_FETCH_CONCURRENCY = 8` bên trong 1 call.
5. **Burst:** Có (`Promise.allSettled` 8 requests/wave không delay).
6. **`robots.txt` / `sitemap.xml`:** Gọi mỗi lần discovery không dùng checkpoint (`0` lặp trong 1 call).
7. **Category/homepage thừa:** Không khi gọi trực tiếp product URL với `targetCount=1`.
8. **Redirects & `HEAD`:** Không gửi `HEAD`; redirect tối đa `MAX_REDIRECTS` hop.
9. **Image downloads trong discovery:** Không (`ingestImageUrl` chỉ chạy ở `/products/batch` hoặc `/imports/url`).
10. **Retry / Duplicates:** `0` retry trên `429`; `0` duplicate URL trong cùng 1 call.

---

## 4. ĐỀ XUẤT THIẾT KẾ GLOBAL PER-ORIGIN RATE LIMITER (CHƯA SỬA SOURCE)

- **File dự kiến ảnh hưởng nếu được duyệt sửa:**
  1. [`BE/src/services/v28WebsiteCrawlerService.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/services/v28WebsiteCrawlerService.ts) (hoặc thêm helper `originRateLimiter.ts`)
  2. [`BE/src/integrations/productAdapter.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/integrations/productAdapter.ts) (trả `retryAfterSec` có cấu trúc trên `HTTP_429`)
  3. Unit/Integration tests tương ứng (`v28WebsiteCrawlerPhase1.test.ts`).
- **Cơ chế đề xuất:**
  - Rolling-window per-origin rate limiter (vd: max `40 req/phút`, `concurrency <= 2`, pacing `>= 1,500 ms`).
  - Đếm **tất cả** outbound requests (`robots.txt`, `sitemap.xml`, HTML, redirects, `429`/`403`) vào budget.
  - **Dừng ngay** wave loop khi gặp `HTTP_429` hoặc `CAPTCHA_BLOCKED`, lưu toàn bộ URL chưa hoàn thành + URL bị `429` vào `pendingProductUrls` (`hasMore: true`), tôn trọng `Retry-After`.
  - Cache `robots.txt` & `sitemap.xml` theo `origin` trong TTL ngắn (vd: 15 phút) để resume không fetch lại.

---

## 5. TRẢ LỜI 10 CÂU HỎI CHỐT

1. **Nguyên nhân thực tế gây HTTP 429:** Kết hợp **lỗi burst trong `v28WebsiteCrawlerService.ts`** (`147` requests trong 1 call dù `maxPages: 40`, không dừng khi gặp `429`) và **rate-limit/WAF cooldown của `trienlamso.vn`** (`X-RateLimit-Limit: 60`).
2. **Crawler hiện có giới hạn actual outbound HTTP requests không?** **Không** (`pagesScanned` chỉ đếm response thành công).
3. **Request amplification mỗi API call:** **`1`** (khi truyền product URL + `targetCount=1`), **`~147–174`** (khi `discoveryMode='full'` từ homepage).
4. **Lỗi concurrency / duplicate:** Có burst concurrency (`8` không pacing); không có duplicate request trong cùng 1 call.
5. **Checkpoint có hoạt động chính xác không?** **Không hoàn toàn** — bỏ qua URL đã xong nhưng **làm rơi** các URL bị `429` thay vì giữ lại trong `pendingProductUrls`.
6. **Có cần bổ sung global rate limiter không?** **Có** — bắt buộc nếu muốn crawler tự tuân thủ `60 req/min` mà không tự gây `429`.
7. **Files bị ảnh hưởng nếu sửa:** `v28WebsiteCrawlerService.ts`, `productAdapter.ts` (trả `retryAfterSec`), và test `v28WebsiteCrawlerPhase1.test.ts`.
8. **Có thể tiếp tục từ 118 sản phẩm còn thiếu không?** **Có** — `26` sản phẩm trong `discovered_products.json` đầy đủ 100%, chỉ cần lấy nốt `118` URL còn lại (qua resume hoặc export).
9. **Có còn bắt buộc xin whitelist hoặc official export không?** Nếu sửa crawler + chờ hết penalty `429`, có thể tự chạy dưới `40 req/min`; tuy nhiên **Official Export (Excel/JSON)** vẫn nhanh và chắc chắn nhất (không phụ thuộc WAF PoW).
10. **Bằng chứng còn thiếu (`UNKNOWN`):** Header `X-RateLimit-Reset` và thời gian chính xác của penalty window sau burst `429` trên `trienlamso.vn` (do response `429` không in header này).
