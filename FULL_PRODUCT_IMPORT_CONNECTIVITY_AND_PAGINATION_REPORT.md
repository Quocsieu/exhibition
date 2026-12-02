# GRAND EXPO V28 — FULL PRODUCT IMPORT CONNECTIVITY & PAGINATION READINESS REPORT

- **Official Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`)
- **Date:** `2026-12-02`
- **Target Website:** `https://trienlamso.vn/`
- **Summary Status:**
  - **Task 1 (Website Connectivity):** **`BLOCKED`** — Origin `203.205.31.252:443/80` is unreachable (`ERR_CONNECTION_TIMED_OUT` in Chrome, `curl`, Node `fetch`, and Website Importer).
  - **Tasks 2–5 (Pagination, Scalable Audio Inventory & Scale Tests):** **`PASS`** — `76/76` test files (`312/312` tests) PASS, including all `10/10` offline scale tests up to `1,000` products (`2,000` audio identities).

---

## 1. WEBSITE CONNECTIVITY AUDIT & ROOT CAUSE (TASK 1)

| Client / Tool | Result | Exact Observed Error / Detail |
|---|---|---|
| **DNS (`Resolve-DnsName`)** | Resolved | `trienlamso.vn` -> `A 203.205.31.252` (IPv6: none) |
| **Proxy Env (`HTTP_PROXY`/`HTTPS_PROXY`)** | None | No system/process proxy env vars set |
| **Chrome Browser (`browser` subagent)** | **FAILED** | `ERR_CONNECTION_TIMED_OUT` (`net::ERR_CONNECTION_TIMED_OUT at https://trienlamso.vn/`, `chrome-error://chromewebdata/`) |
| **PowerShell `curl.exe -4 -v`** | **FAILED** | `Trying 203.205.31.252:443... Connection timed out after 8014 milliseconds` (`curl: (28)`) |
| **Node.js `fetch`** | **FAILED** | `ERR: fetch failed` |
| **Website Importer (`crawlWebsiteForProducts`)** | **FAILED** | `CRAWL_ERR: HTTP_ERROR Không thể kết nối tới website nguồn: fetch failed.` |
| **Control (`https://www.google.com`)** | **OK** | `200 OK` (general internet HTTPS works on this host) |

- **Root Cause:** Local/origin network reachability block to `203.205.31.252` on TCP `443` and `80` (TCP SYN times out before TLS handshake). **Not** a bug in the Website Importer.

---

## 2. PAGINATION AUDIT (TASK 2)

Audited all call sites of `listProducts()`, `listAdminAudioItems()`, and `estimateBatch()`:

| Method | Cap Found | Nature of Limit | Bug Found Before Fix |
|---|---|---|---|
| `V28CatalogDatabase.listProducts()` (`v28Database.ts:1353`) | `250` (`Math.min(250, ...)`) | Per-page limit | `listAdminAudioItems()` and `v28Routes.ts` (`replaceCompanyCatalog`, `backgroundImageMirror`) only read `page: 1` -> **dropped products > 250**. |
| `V28AudioCacheService.listAdminAudioItems()` (`audioCacheService.ts:1603`) | `200` (`Math.min(200, ...)`) | Per-page limit | `estimateBatch()` only read `page: 1` -> **dropped products > 200**, plus N+1 queries took `4.26s` at 500 products and `>5s` timeout at 1,000. |
| `V28AudioBatchManager.estimateBatch()` (`audioBatchManager.ts:167`) | `200` default / `300` max | **Total target cap** | Silently truncated batch targets at `200` (or `300` with `limit`) even when Admin wanted all products. |

---

## 3. MINIMAL FIXES APPLIED (TASKS 2 & 3)

1. **[`BE/src/services/v28/audioCacheService.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/audioCacheService.ts#L1582-L1735):**
   - Added `listAllAdminAudioItems()` which paginates `v28Db.listProducts({ page, limit: 250 })` across **all pages** (`1..totalPages`), preloads `audio_entity_configs` and active `audio_assets` in 2 metadata queries (`O(N)`, zero audio binaries loaded into RAM), and preserves strict `logicalVoiceId` isolation.
   - Kept `listAdminAudioItems()` per-page `limit` (`<= 200`) intact for UI pagination while computing `summary` and `total` over all pages.
2. **[`BE/src/services/v28/tts/audioBatchManager.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/tts/audioBatchManager.ts#L164-L185):**
   - Updated `estimateBatch()` to read `this.audioCacheService.listAllAdminAudioItems(...)`.
   - Removed the silent `200/300` truncation when `limit` is omitted (`Number.POSITIVE_INFINITY`), while preserving explicit `hardLimit` when `options?.limit` is passed.
3. **[`BE/src/routes/v28Routes.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/routes/v28Routes.ts#L873-L884):**
   - Updated `backgroundImageMirror` and `replaceCompanyCatalog` (`POST /products/batch`) to loop `page = 1..totalPages` with `limit: 250` so catalogs > 250 products are never truncated.

---

## 4. OFFLINE SCALE TEST RESULTS (TASK 4)

Added [`BE/src/__tests__/v28ScalePaginationAndInventory.test.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/__tests__/v28ScalePaginationAndInventory.test.ts) (`10/10` tests **PASS** in `4.38s` total):

- **Boundary & Scale Coverage (all unassigned `booth_id = NULL` products):**
  - `199`, `200`, `201`, `250`, `251`, `300`, `301`, `500` (`345ms`), `1,000` (`1,157ms` -> **`2,000` audio identities**: `1,000` `vi-north` + `1,000` `vi-south`).
  - Zero missing items, zero duplicates, exact `Set` equality across all `listAdminAudioItems` pages (`limit: 200`).
- **READY Reconciliation & Controlled Batch at 1,000-Product Scale (`1,276ms`):**
  - Pre-seeded `250` READY `vi-north` assets -> `estimateBatch('vi-north')` reported `250` skipped, `750` targets; `estimateBatch('vi-south')` reported `0` skipped, `1,000` targets.
  - `startBatch({ limit: 3 })` with mock provider synthesized `3` items and updated inventory to `253` READY / `747` MISSING without regenerating any READY asset.

---

## 5. REGRESSION & BASELINE RESULTS (TASK 5)

- `npm run typecheck`: **PASS** (`exit 0`)
- `npm run build -w BE`: **PASS** (`exit 0`)
- `npm run build -w FE`: **PASS** (`exit 0`)
- `npx vitest run --maxWorkers=2`: **`76 / 76` files PASS, `312 / 312` tests PASS** (`0` failed, `0` skipped, `0` timeouts)
- **Preserved Production/Dev Baseline:** `13/146` Dual Voice MP3 READY, `12/12` Legacy WAV active, Published exhibition untouched, zero real Google TTS calls, zero commits/pushes/deploys.

---

## 6. REMAINING BLOCKERS

1. **Network Reachability to `https://trienlamso.vn/`:** Blocked on TCP `443`/`80` (`203.205.31.252` times out from both Chrome and CLI/Importer). Needs reachable URL, VPN/network access, or exported catalog file.
2. **Google TTS Quota & Budget:** External tier, RPM/RPD/TPM, and approved budget for `GEMINI_API_KEY` remain unverified before real batch execution.
