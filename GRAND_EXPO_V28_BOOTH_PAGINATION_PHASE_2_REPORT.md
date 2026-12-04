# GRAND EXPO V28 — BOOTH PAGINATION PHASE 2 REPORT

**Status:** `BOOTH_PAGINATION_PHASE_2_PASS`  
**Branch:** `feat/v28-ui-refinement`  
**Environment:** Ubuntu Local (`http://localhost:4000` / `http://localhost:5173`) — `V28_ENABLE_LIVE_AI=false`, Worker Local off, Neon Production untouched.

---

## 1. Phase 2.0 — Preflight & Backup
- **WAL-Safe Backup:** `/home/binhphan/.gemini/antigravity/brain/94acc354-d738-4440-91d6-2f7f6fefa23f/scratch/expo_v28_synced_phase2_preflight_20261204_110745.db`
- **Backup Integrity (`PRAGMA quick_check`):** `ok`
- **Backup SHA-256:** `ccb5077418723a0f675e2d6bc1140cbcdadc929705b5219dfbc4b619687cc903`
- **Baseline Assets & Published Snapshot Verified:**
  - Published Version: `ver-d21dad3b03` (48 booths, 8 zones)
  - Audio MP3s (`BE/data/v28_synced_dev/v28_audio`): `294`
  - WebP Images (`BE/data/v28_synced_dev/product-images`): `96`

---

## 2. Phase 2.1 — Database & Data Modeling
- **Schema Migration (`PRAGMA user_version` `5 → 6`):** [v28Database.ts](file:///home/binhphan/Downloads/exhibition-github/BE/src/database/v28Database.ts) & [expoSchemas.ts](file:///home/binhphan/Downloads/exhibition-github/BE/src/schemas/expoSchemas.ts)
  - Additive, idempotent `display_order INTEGER NOT NULL DEFAULT 0` added to `booth_slot_assignments` and `exhibition_version_booth_slots`.
  - Backfilled existing `slot_01..slot_06` to `display_order` `0..5`.
  - Added unique constraints `idx_bsa_booth_product_unique(booth_id, product_id)` and `idx_evbs_version_booth_product_unique(version_id, booth_id, product_id)` plus ordering indexes `idx_bsa_booth_order` and `idx_evbs_version_booth_order`.
  - Added slot ID helpers (`PHYSICAL_SLOTS_PER_PAGE = 6`, `formatBoothSlotId`, `parseBoothSlotOrder`, `isValidBoothSlotId`) supporting `slot_01..slot_06` and `slot_07+` without breaking existing PK/FKs.
  - Verified idempotency (`fromVersion: 6 -> toVersion: 6`), `PRAGMA foreign_key_check` (`0`), `PRAGMA integrity_check` (`ok`), and duplicate-product blocking on an isolated backup copy.

---

## 3. Phase 2.2 — Backend API & Auto-Allocation
- **Service & Snapshot Isolation:** [exhibitionService.ts](file:///home/binhphan/Downloads/exhibition-github/BE/src/services/v28/exhibitionService.ts)
  - Preserved `display_order` across Draft creation, snapshot ensuring, and live publish synchronization.
  - Updated `getVersionDetail` to load ordered slots (`display_order ASC, slot_id ASC`), emit `slot_01..slot_06` + `slot_07+`, and expose `totalProducts` and `totalPages = Math.ceil(totalProducts / 6)`.
  - Added Draft-only booth product management APIs in [v28Routes.ts](file:///home/binhphan/Downloads/exhibition-github/BE/src/routes/v28Routes.ts):
    - `GET /api/v28/exhibitions/:id/versions/:versionId/booths/:boothId/products`
    - `POST /api/v28/exhibitions/:id/versions/:versionId/booths/:boothId/products` (batch add)
    - `PUT /api/v28/exhibitions/:id/versions/:versionId/booths/:boothId/products/reorder`
    - `POST /api/v28/exhibitions/:id/versions/:versionId/booths/:boothId/products/move`
    - `DELETE /api/v28/exhibitions/:id/versions/:versionId/booths/:boothId/products/:productId` (unassigns without deleting catalog product or assets)
  - Updated `autoAllocateDraftProducts` to spill over round-robin past 6 slots/booth instead of dropping products into `overflowProductIds`, and lifted `listProducts` page limit cap from `250` to `500` in [v28Database.ts](file:///home/binhphan/Downloads/exhibition-github/BE/src/database/v28Database.ts#L1525) so all `300` active products allocate with `0` overflow.
  - Confirmed `/api/v28/booths/:id/products/:productId/consultation` resolves assigned products across all pages (`200 OK`) and rejects unassigned products (`404`).

---

## 4. Phase 2.3 — Admin UI
- **API Client & Configurator:** [v28Api.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/services/v28Api.ts), [ExhibitionConfigurator.tsx](file:///home/binhphan/Downloads/exhibition-github/FE/src/components/adminV28/ExhibitionConfigurator.tsx)
- **Booth Inspector:** [BoothInspectorPanel.tsx](file:///home/binhphan/Downloads/exhibition-github/FE/src/components/adminV28/BoothInspectorPanel.tsx)
  - Displays total product count and total pages (`totalProducts` SP · `totalPages` trang).
  - Added **"+ Thêm nhiều SP"** multi-select catalog picker (`multi_picker`), 6-per-page preview tabs (`Trang 1..N` + `Tất cả`), SVG up/down reorder buttons, and remove assignment action preserving catalog products.

---

## 5. Phase 2.4 — Visitor Real Data Integration
- **Pagination Service:** [v28BoothPaginationPrototype.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/services/v28BoothPaginationPrototype.ts)
  - Disabled default DEV cross-booth prototype borrowing (`isBoothPaginationPrototypeEnabled()` returns `false` unless explicitly enabled via `?paginationProto=on`).
  - Visitor 3D booths now paginate strictly from real Backend `booth.slots` (`sliceBoothSlotsForPage`), showing pagination HUD only when `totalPages > 1` (`> 6` products).

---

## 6. Phase 2.5 — Verification Summary
- `npm run typecheck --workspace=BE`: **PASS**
- `npm run build --workspace=BE`: **PASS**
- `npm run typecheck --workspace=FE`: **PASS**
- `npm run build --workspace=FE`: **PASS** (`vite build` 4.13s)
- `BE/src/__tests__/v28BoothPaginationPhase2.test.ts`: **1 passed (1)** (migration v6, Draft batch add 20 products, paginated query, reorder, move, delete without catalog deletion, guards `409`/`403`/`400`, consultation on page 3 -> `200`, unassigned -> `404`, `300/300` auto-allocate with `0` overflow)
- `FE/src/__tests__/v28BoothPaginationPrototype.test.ts` + `v28Phase4PreviewAndPriceFormatting.test.ts` + `v28UiBAdminRefinementAndDraftGuards.test.ts`: **3 test files, 7 passed (7)**
- Live Local API (`/api/v28/exhibitions/active`): `ver-d21dad3b03`, `48` booths, `v28-46a2b5-b001` (`assigned: 6, totalProducts: 6, totalPages: 1`), `294` MP3, `96` WebP intact.
- **Note:** Interactive Chrome DevTools MCP was unavailable in this session's browser subagent environment, so live Chrome UI inspection was not re-executed in this turn; Local dev server (`http://localhost:4000` & `http://localhost:5173`) remains running for human review.
