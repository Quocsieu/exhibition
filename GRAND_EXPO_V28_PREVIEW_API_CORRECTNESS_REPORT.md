# GRAND EXPO V28 — PREVIEW API CORRECTNESS REPORT (PHASE H1–H3)

- **Date**: `2026-12-03`
- **Workspace**: `/home/binhphan/Downloads/exhibition-github`

## 1. Root Cause & Minimal Fixes

1. **Draft Audio / Consultation `404` (`H1`)**:
   - **Root Cause**: `POST /booths/:id/audio/retry`, `GET /booths/:id/audio`, and `GET /booths/:id/products/:productId/consultation` in [v28Routes.ts](file:///home/binhphan/Downloads/exhibition-github/BE/src/routes/v28Routes.ts#L2079-L2096) always called `exhibitionService.getActiveExhibitionWorld()` (Published only), ignoring `previewVersionId`; and FE [v28Api.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/services/v28Api.ts#L888-L912) did not forward `previewVersionId` from `window.location.search`.
   - **Minimal Fix**: Added `resolveExhibitionWorldForAudioRequest(req, res)` in `v28Routes.ts` (reusing `isRequestAuthenticatedAdmin(req)` + `exhibitionService.getActiveExhibitionWorld(previewVersionId)`) and forwarded `previewVersionId` in `v28Api.ts` (`retryBoothAudio`, `getBoothAudio`, `getProductConsultation`).
2. **Draft Engagement `422` (`H2`)**:
   - **Root Cause**: [DynamicExhibitionPage.tsx](file:///home/binhphan/Downloads/exhibition-github/FE/src/pages/DynamicExhibitionPage.tsx#L1010-L1013) invoked `startVisitEngagement` even when `previewVersionId` was active, hitting BE's Published-only `422` dwell guard (`~1,290` `422`s during 30m soak).
   - **Minimal Fix**: Skipped `startVisitEngagement` when `Boolean(previewVersionId)` is true while preserving full Public Visitor tracking (`pubEngageCalls: 1, pubEngage200: 1`).
3. **External Logo & Image Failures (`H3`)**:
   - `company-b646a2b5` `logo_url` (`https://trienlamso.vn/client-assets/images/logo.png`) returns `404` upstream → proxy returns `502` once per booth (`1` in 30 cycles, `0` retry storm) and FE renders `TL` monogram fallback. `3` external product image URLs on `prod-fa5108df-6` require original image upload in Admin if `trienlamso.vn` is unreachable.

## 2. 30-Cycle Chrome Production Verification (`h5_30cycles.json`)

- **Cycles**: `30` | **Total API Requests**: `283`
- **Draft Audio/Consultation `404`**: **`0`** (down from `3` per 2 cycles)
- **Draft Engagement Calls / `422`**: **`0`** / **`0`** (down from `4` per 2 cycles)
- **Unexpected API Failures**: **`0`**
- **Expected External Asset Failures**: `1` (`502 /api/v28/booths/v28-46a2b5-b024/logo`)
- **Public Visitor Engagement**: `pubEngageCalls = 1`, `pubEngage200 = 1`
- **Page Errors / Gemini Calls**: **`0`** / **`0`**
