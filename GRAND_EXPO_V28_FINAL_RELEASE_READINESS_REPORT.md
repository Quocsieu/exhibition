# GRAND EXPO V28 — FINAL RELEASE READINESS REPORT (PHASE F14–F15)

- **Date**: `2026-12-03`
- **Final Status**: **`READY_FOR_USER_APPROVAL`** (Technical Acceptance, `288/288` Audio, `96/96` Images, Live Voice Switch, `83/83` Files / `329/329` Vitest, Production Build, and **1,807s Soak Test** PASS; Human Voice Acceptance remains **`PENDING_USER_LISTENING`**)
- **Additional Gemini Calls**: **`0`** (`$0.00`)

## 1. Final Integrity (Phase F14)

- **Isolated Runtime (`:4100` / `:4175`)**: `144` products, `48` booths, `8` zones, `288/288` MP3 (`144` North + `144` South), `96/96` local `.webp` images, `PRAGMA integrity_check = ok`, `FK = 0`.
- **Original Ubuntu DB (`:4000` / `:5173`)**: Untouched (`90` MP3, `599` WAV, `ver-855da84256`, `PRAGMA integrity_check = ok`, `FK = 0`).
- **Regression**: `npm run typecheck` `0` errors, `BE` & `FE` builds PASS, `83/83` test files (`329/329` tests) PASS.

## 2. User Acceptance Access (Currently Running)

- **Visitor URL (Published `ver-9e7fbcfaca`)**: `http://127.0.0.1:4175/?world=dynamic`
- **Draft Preview URL (`ver-d21dad3b03`, 144 products / 288 audio — log in to Admin first)**: `http://127.0.0.1:4175/?world=dynamic&previewVersionId=ver-d21dad3b03`
- **Admin Portal URL**: `http://127.0.0.1:4175/admin`
- **Offline 24-Product / 48-Audio Voice Review Page**: `/home/binhphan/.gemini/antigravity/brain/94acc354-d738-4440-91d6-2f7f6fefa23f/scratch/final_cross_platform_user_acceptance/voice_review_24x48.html`
