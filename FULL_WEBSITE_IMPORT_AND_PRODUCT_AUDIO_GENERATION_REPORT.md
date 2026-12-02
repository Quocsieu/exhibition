# GRAND EXPO V28 — FULL WEBSITE IMPORT & AUTOMATIC PRODUCT AUDIO GENERATION REPORT

- **Official Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `9ed4c7b`)
- **Target Website:** `https://trienlamso.vn/`
- **Date:** `2026-12-02`
- **Status:** **`BLOCKED` at Website Discovery & Quota Preflight** — *Stopped cleanly per policy before any DB import or Google TTS call.*
- **Baseline Protection:**
  - WAL-safe SQLite backup created: `C:\Users\QUOC SIEU\.gemini\antigravity\brain\fb2ebc19-79e2-4a31-a15d-bdc276f7b6ed\scratch\phase7c_backup\expo_v28_dev_pre_discovery.db` (`421,888 B`, SHA-256 `02737dba99802b242fc02a13dac2d8ba127c39c62e3bc172fe3fa685be9f8260`).
  - `302/302` regression tests (`75/75` files), `13/146` Dual Voice MP3 READY, `12/12` Legacy WAV active, and Published exhibition preserved untouched.

---

## 1. WEBSITE DISCOVERY COVERAGE (`https://trienlamso.vn/`)

- **Network Reachability Audit (Directly Observed):**
  - DNS Resolution: `trienlamso.vn` -> `A 203.205.31.252`.
  - `fetch('https://trienlamso.vn/robots.txt')`, `sitemap.xml`, `sitemap_index.xml`: `ERR: fetch failed`.
  - `curl.exe --max-time 10 https://trienlamso.vn/`: `curl: (28) Failed to connect to trienlamso.vn:443 after 21095 ms: Could not connect to server`.
  - `Invoke-WebRequest https://trienlamso.vn/`: `The operation has timed out`.
  - `Test-NetConnection trienlamso.vn -Port 443` & `-Port 80`: `PingSucceeded: False (TimedOut)`, `TcpTestSucceeded: False` on both ports `443` and `80`.
  - Control check (`https://www.google.com`): `200 OK` (general internet HTTPS works on this host; `203.205.31.252` is unreachable/down/firewalled).
- **Existing Website Importer Capabilities (`BE/src/services/v28WebsiteCrawlerService.ts`):**
  - Supports homepage, category pages, HTML pagination (`?page=N`, `/page/N`, `rel="next"`), `sitemap.xml`, structured data (`JSON-LD` / `OpenGraph`), `MAX_TARGET_PRODUCTS = 1800`, `MAX_CRAWL_PAGES_CAP = 300`, `MAX_TARGET_CRAWL_BYTES = 36 MB`, `MAX_CRAWL_DURATION_MS = 50s`, and SSRF protection.
  - Note: Does not execute JS-only infinite scroll without HTML links/API endpoints.

---

## 2. TỔNG SẢN PHẨM THỰC TẾ

- **`UNKNOWN / BLOCKED`:** Cannot be enumerated because `https://trienlamso.vn/` (`203.205.31.252:443/80`) is unreachable from this host. Zero data fabricated.

---

## 3. TỔNG DOANH NGHIỆP VÀ GIAN HÀNG NGUỒN

- **`UNKNOWN / BLOCKED`:** Cannot be enumerated while `https://trienlamso.vn/` is unreachable.

---

## 4. IMPORT PREVIEW

- **`BLOCKED`:** No live crawl preview could be generated; `BE/data/expo_v28_dev.db` was not modified.

---

## 5. OWNERSHIP COMPATIBILITY

- Current V28 policy (`resolveActiveOwnerCompany()` in `BE/src/routes/v28Routes.ts`) assigns imported products and `/admin/audio/batch/*` scope to **one active owner company** (`companyId`).
- **Compatibility Finding:**
  - If `trienlamso.vn` represents a single organizer/catalog, importing under the active `companyId` works out of the box.
  - If `trienlamso.vn` hosts **multiple distinct exhibitor companies/booths**, importing all products under a single `companyId` works for catalog & audio generation, **but** source exhibitor/booth identity should be preserved in product metadata (e.g. `brand` / `sourceUrl` / category) rather than mixing or overwriting existing demo companies, and without creating fake booths.

---

## 6. DUPLICATE DETECTION

- Verified in `v28WebsiteCrawlerService.ts` and `v28Routes.ts` (`POST /products/batch`):
  - **In-crawl deduplication:** `normalizeDiscoveryUrl()` strips `#hash` and tracking params (`utm_*`, `fbclid`, `gclid`, `mc_cid`, `mc_eid`, `ref`).
  - **DB-level deduplication:** Matches by `SKU` (`findProductByCompanyAndSku`) -> `sourceUrl` (`findDuplicateProductBySourceUrl`) with `duplicateStrategy: 'skip' | 'update'`.

---

## 7. NARRATION READINESS

- Verified `buildDefaultProductTranscript()` in [`BE/src/services/v28/audioCacheService.ts`](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/audioCacheService.ts#L1371-L1384):
  - Generates natural Vietnamese consultant speech: `Sản phẩm ${name}. ${pricePart} ${desc}`.
  - Handles `priceStatus === 'contact' || !price || price <= 0` -> `'Quý khách vui lòng liên hệ gian hàng để nhận báo giá.'` (never fabricates price).
  - Strips whitespace, normalizes text via `normalizeSpeechText()`, reads real data only, and never reads raw HTML/URLs.

---

## 8. NORTH / SOUTH AUDIO INVENTORY & ARCHITECTURAL GAPS

- **Product-Level Generation Independence:**
  - `V28AudioCacheService.listAdminAudioItems({ entityType: 'product' })` queries `v28Db.listProducts({ companyId, status: 'active' })` directly — it does **NOT** require `booth_slot_assignments` (unassigned catalog products are included without creating fake booths).
- **Pagination / Cap Findings (if `N > 200` products):**
  1. `v28Database.ts:1353`: `listProducts()` caps `limit` at **`250`** (`Math.min(250, ...)`), so `listAdminAudioItems` calling `limit: 500` only gets page 1 (`<= 250` items).
  2. `audioCacheService.ts:1603`: `listAdminAudioItems()` caps `limit` at **`200`** (`Math.min(200, ...)`), so `estimateBatch()` calling `limit: 500` only sees **`<= 200`** products.
  3. `audioBatchManager.ts:167`: `estimateBatch()` caps `maxItems` at **`300`** (`Math.min(300, options?.limit ?? 200)`).
  - **Minimal Fix Needed (if `N > 200`):** Paginate `listProducts()` / `listAdminAudioItems()` inside `listAdminAudioItems()` and `estimateBatch()` instead of single-page `limit: 500`.

---

## 9. ESTIMATED COST, TIME & STORAGE (PARAMETRIC FORMULA)

For `N` valid imported products (`Required Audio = 2 × N` MP3 clips: `vi-north` V2 + `vi-south` V1, `gemini-3.8-flash-tts`, `Aoede`, MP3 48 kbps mono):
- **Max API Requests:** `2 × N` (`0` auto-retries on HTTP `429`)
- **Estimated Duration:** `~13s/clip` -> `~26 × N` seconds of audio
- **Estimated Storage:** `~78 KB/clip` -> `~0.156 × N MB`
- **Estimated Generation Time (at `15s` pacing + `~5.7s` synth):** `~20.7s/clip` -> `~41.4 × N` seconds (`~0.69 × N` minutes)
- **Estimated Paid Tier 1 Cost (`~$0.00308/clip`):** `~$0.00616 × N USD`

| Example `N` | Clips (`2×N`) | Est. Storage | Est. Time (`15s` pacing) | Est. Cost (Paid Tier 1) |
|---|---|---|---|---|
| `50` | `100` | `~7.8 MB` | `~34.5 min` | `~$0.31 USD` |
| `100` | `200` | `~15.6 MB` | `~69 min` | `~$0.62 USD` |
| `200` | `400` | `~31.2 MB` | `~138 min` | `~$1.23 USD` |

*(Actual `N` for `https://trienlamso.vn/` is `UNKNOWN` until the site is reachable.)*

---

## 10. QUOTA VERIFICATION

- **External Google TTS Quota & Budget:** **`UNKNOWN / UNVERIFIED`** — RPM, RPD, TPM, tier, and approved budget for the `GEMINI_API_KEY` in `BE/.env` have not been confirmed (prior Free Tier check hit `RPD = 10` on `gemini-3.8-flash-tts`).
- **Execution Gate:** No real Google TTS calls will be made until both Website Import and Generation Budget are explicitly approved.

---

## 11. ADMIN AUTOMATION READINESS

- **End-to-End Flow:** `URL -> Discovery -> Preview -> Admin Confirm Import -> Save Products -> Prepare Narration -> Estimate Batch -> Admin Confirm Budget -> Generate North/South MP3 -> Ready -> Admin Publish` is supported by existing routes (`/imports/website`, `/products/batch`, `/admin/audio/batch/estimate`, `/admin/audio/batch/start`, `/admin/audio/batch/:jobId/resume`).
- **Re-import Behavior:** New products generate new audio; unchanged `contentHash` + `styleHash` reuse READY audio; edited descriptions mark `needs_update = 1` for incremental regeneration; never auto-publishes.
- **Storage & Delivery:** Served via `/api/v28/audio/:audioId` (HTTP `200`, `ETag` / `304 Not Modified`, zero API key in URLs, on-demand preload + RAM/IndexedDB/HTTP cache).

---

## 12. REMAINING BLOCKERS

1. **Origin Unreachable:** `https://trienlamso.vn/` (`203.205.31.252:443` and `:80`) timed out from this host (`PingSucceeded: False`, `TcpTestSucceeded: False`). Need either network/firewall access to `trienlamso.vn`, an alternate reachable mirror/staging URL, or an exported HTML/JSON/Excel catalog file from the site.
2. **Quota & Budget Unverified:** Need confirmed Google Cloud / AI Studio tier, RPM/RPD/TPM, and approved budget before running real TTS batch generation.
3. **Batch Pagination Cap (>200 Products):** If `trienlamso.vn` has `> 200` products, approve minimal pagination fix in `listAdminAudioItems()` and `estimateBatch()` so all `N` products are covered.
