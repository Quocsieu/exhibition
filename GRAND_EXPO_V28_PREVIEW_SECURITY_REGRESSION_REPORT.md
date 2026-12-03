# GRAND EXPO V28 — PREVIEW SECURITY REGRESSION REPORT (PHASE H4)

- **Date**: `2026-12-03`
- **New Test File**: [v28PhaseH4PreviewApiSecurity.test.ts](file:///home/binhphan/Downloads/exhibition-github/BE/src/__tests__/v28PhaseH4PreviewApiSecurity.test.ts) (**PASS**)
- **Full Regression**: `npm run typecheck` **0 errors**, `BE/dist` & `FE/dist` builds **PASS**, `npx vitest run --maxWorkers=2` **84/84 files, 330/330 tests PASS** (`0` failed, `0` skipped), `git diff --check` **clean**.

## Security Matrix Verified

| Case | Expected | Actual | Result |
|---|---|---|---|
| Public Published booth audio | `200` | `200` | **PASS** |
| Draft-only booth without `previewVersionId` (no fallback to Draft) | `404` | `404` | **PASS** |
| Unauthorized Draft audio/consultation (`previewVersionId` without Admin token) | `401` | `401` | **PASS** |
| Invalid `previewVersionId` (with Admin token) | `404` | `404` | **PASS** |
| Authenticated Admin Draft Preview audio | `200` | `200` | **PASS** |
| Non-existent / cross-version product ID in Draft consultation | `404` | `404` | **PASS** |
