# GRAND EXPO V28 — FINAL API FAILURE ROOT CAUSE REPORT (PHASE G1–G2)

- **Date**: `2026-12-03`
- **Evidence**: `scratch/final_cross_platform_user_acceptance/g1_failed_requests.json`, `f9_soak_summary.json`

## 1. Root Cause of the 1,298 Soak Failures (430 at 610s)

- **No retry storm**: `~4` failed requests occurred per interaction cycle (`328` cycles × `~3.96` = `1,298` total across `1,807s`), triggered once per user action — **zero** infinite loops or retry storms.
- **Exact Breakdown (`g1_failed_requests.json`, 2-cycle trace = 8 failures)**:
  1. **`POST /api/v28/visitor/visits/engage` → `HTTP 422` (`4` in 2 cycles; ~85–90% of soak total)**: Draft Preview (`ver-d21dad3b03`) is not the Published exhibition (`"Vui lòng tham gia không gian triển lãm 3D để ghi nhận lượt tham quan hợp lệ."`). Expected security/dwell rejection when previewing an unpublished Draft.
  2. **`GET /api/v28/booths/v28-46a2b5-b001|b002/audio` & `/consultation` → `HTTP 404` (`3` in 2 cycles)**: `BE/src/routes/v28Routes.ts` (`L2085`, `L2150`, `L2295`) resolves booths only from `exhibitionService.getActiveExhibitionWorld()` (Published `ver-9e7fbcfaca`), returning `404 ("Gian hàng không thuộc phiên bản đang công bố.")` for Draft-only booths in Draft Preview (`ver-d21dad3b03`).
  3. **`GET /api/v28/booths/v28-46a2b5-b024/logo` → `HTTP 502` (`1` in 2 cycles)**: `company-b646a2b5` `logo_url` (`https://trienlamso.vn/client-assets/images/logo.png`) returns `404` upstream, so the BE logo proxy cleanly returns `502` and FE renders the `TL` monogram fallback (`ISS-02` = upstream asset issue, security policy intact).
  4. **3 External-Only Product Images (`prod-fa5108df-6`)**: Stored as `https://trienlamso.vn/client-assets/images/products/*.webp` (not in `96` local `.webp` files); requires original asset upload in Admin if `trienlamso.vn` is unreachable.
