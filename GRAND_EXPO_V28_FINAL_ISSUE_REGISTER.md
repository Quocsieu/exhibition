# GRAND EXPO V28 — FINAL ISSUE REGISTER (PHASE F12)

- **Date**: `2026-12-03`
- **P0 (Critical)**: **0**
- **P1 (Major)**: **0** (U12 live voice switch bug was fixed in `useNpcConsultationSession.ts` and verified PASS in Chrome)
- **P2 (Moderate UX)**: **2**
- **P3 (Minor)**: **1**

| ID | Sev | Env | Description & Evidence | Proposed Minimal Fix |
|---|---|---|---|---|
| **ISS-01** | **P2** | Ubuntu & Windows | **Missing Dual Voice Booth `welcome` / `company_intro` / `closing` MP3s**: Product MP3s are `288/288`, but booth-level `welcome`/`company_intro`/`closing` have `0` Dual Voice MP3s (`404` on `/audio/resolve` during soak). | Optional future batch (`~$0.50–$0.55 USD` or shared single-company welcome clip) if approved by user. |
| **ISS-02** | **P2** | Ubuntu & Windows (`UX-06`) | **Upstream Logo Proxy `HTTP 422` & 3 External-Only Product Images**: `trienlamso.vn/client-assets/images/logo.png` returns non-image (`422`), causing repeated console warnings during 30m soak (`1,298` total across 328 cycles). | Cache negative `422` `logo-proxy` result briefly in FE/BE or upload a local company logo in Admin. |
| **ISS-03** | **P3** | Ubuntu (`F8.2`) | **Brief Frame-Time Spike During `decodeAudioData` (`-4.08%` in 2s A/B window)**: Steady-state FPS is `60.12–60.54`, while uncached `decodeAudioData` inside the 2s window momentarily nudges P99 to `35–36 ms`. | Already mitigated by `predictiveAudioScheduler` pre-decode; no blocking action required. |
