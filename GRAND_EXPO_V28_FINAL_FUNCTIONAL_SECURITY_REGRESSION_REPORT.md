# GRAND EXPO V28 — PHASE J1: FINAL FUNCTIONAL & SECURITY REGRESSION REPORT

- **Timestamp (UTC)**: `2026-12-03T03:58:32Z`
- **Gate Result**: **PASS**
- **Gemini Requests / Cost**: `0` / `$0.00`

## 1. Static & Automated Test Suite Verification

- `npm run typecheck`: **0 errors** (`BE` & `FE`).
- `npx vitest run --maxWorkers=2`: **86/86 test files passed, 333/333 tests passed** (`25.05s`).
- `git diff --check`: **0 whitespace/conflict issues**.
- `BE/dist` & `FE/dist`: built cleanly (`VITE_API_URL=http://127.0.0.1:4100`).

## 2. Security & Context Isolation Gate (`:4100`)

- Unauthenticated Draft Preview (`GET /api/v28/exhibitions/active?previewVersionId=ver-d21dad3b03`): **HTTP 401** (blocked).
- Authenticated invalid `previewVersionId=ver-nonexistent`: **HTTP 404** (rejected).
- Authenticated Admin Draft Preview (`ver-d21dad3b03`): **HTTP 200** (`48` booths, `company-b646a2b5` shared audio + 288 target product MP3s + 96 local images).

## 3. Real Chrome 30-Cycle Regression (`http://127.0.0.1:4175`)

- Executed **30 consecutive interaction cycles** (2D Map open → Booth select → Live voice switch `vi-north ↔ vi-south` → Exit booth) across Draft Preview booths.
- `cyclesCompleted`: **30 / 30**
- `pageErrors`: **0**
- `failedRequests` (`>= 400` on `:4100`, excluding external `/logo` 502): **0**
