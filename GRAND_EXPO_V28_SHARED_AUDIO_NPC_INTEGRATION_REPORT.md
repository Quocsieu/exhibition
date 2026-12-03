# GRAND EXPO V28 — PHASE I3: SHARED AUDIO NPC & ADMIN INVENTORY INTEGRATION REPORT

- **Timestamp (UTC)**: `2026-12-03T03:55:09Z`
- **Gate Result**: **PASS**
- **Gemini Requests / Cost**: `0` / `$0.00`

## 1. Changes Implemented

1. [useNpcConsultationSession.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/hooks/useNpcConsultationSession.ts)
   - Added `playedCompanyIntroRef` (`Set<string>`) to track which `companyId`s have already played `company_intro` in the current visitor session.
   - In `startBoothSession`, inserts the `company_intro` step right after `welcome` only on the first booth visit for that `companyId`, preventing repetitive playback across the 27 booths of `company-b646a2b5`.
2. [v28Api.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/services/v28Api.ts) & [AudioManagementPanel.tsx](file:///home/binhphan/Downloads/exhibition-github/FE/src/components/adminV28/AudioManagementPanel.tsx)
   - Extended `V28AudioAsset` `entityType` union with `'company' | 'welcome'` and `getOverview` with `sharedCompanyReadyCount?`.
   - Updated Admin Audio Management overview badge to display `(Nhân viên: 11 · Dùng chung: 6 · Sản phẩm: 290)` (`Audio giọng thật sẵn sàng: 307`).
3. [v28PhaseI3SharedNpcIntegration.test.ts](file:///home/binhphan/Downloads/exhibition-github/FE/src/__tests__/v28PhaseI3SharedNpcIntegration.test.ts)
   - Unit test verifying session-once `company_intro` guard and `sharedCompanyReadyCount` Admin UI wiring.

## 2. Verification Results

- **Vitest**: `v28PhaseI3SharedNpcIntegration.test.ts` (`2/2` tests passed).
- **Production Build**: `FE/dist` rebuilt with `VITE_API_URL=http://127.0.0.1:4100` & `VITE_SOCKET_URL=http://127.0.0.1:4100`, `BE/dist` built (`typecheck` 0 errors).
- **Real Chrome (`/usr/bin/google-chrome` via Playwright)**:
  - `/admin` Audio Management badge: `Audio giọng thật sẵn sàng: 307 (Nhân viên: 11 · Dùng chung: 6 · Sản phẩm: 290)`.
  - Draft Preview (`?world=dynamic&previewVersionId=ver-d21dad3b03`) Booth 1 (`v28-46a2b5-b001`):
    - Initial playback: `vi-north` (`actualProvider: gemini, voicePreset: Aoede`, stream `HTTP 200`).
    - Live switch to `Miền Nam`: `vi-south` (`actualProvider: gemini, voicePreset: Aoede`, stream `HTTP 200`).
    - Live switch back to `Miền Bắc`: `vi-north` (instant LRU cache hit, no stuck `SWITCHING`).
  - `pageErrors: []`, `failedRequests: []` (0 unexpected API errors).
