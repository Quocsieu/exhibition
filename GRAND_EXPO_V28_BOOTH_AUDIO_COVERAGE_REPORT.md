# GRAND EXPO V28 — BOOTH AUDIO COVERAGE REPORT (PHASE U13)

- **Date**: `2026-12-03`
- **Scope**: Separate from the `288` product audio migration package (`0` Gemini calls executed).

| Audio Category | Supported in Source | Ubuntu DB Metadata | Audio Files | Dual Voice (Bắc/Nam) | Notes & Cost if Generated |
|---|---|---|---|---|---|
| **Welcome Guide** | Yes | Static manifest (`FE/public/tts/pregen_v2/manifest.json`) | `6` `.wav` entries (`14.7 MB`) | Single pre-generated voice | Already working locally, **$0** |
| **Product Narration** | Yes | `90/288` MP3 (`45` North, `45` South) | `90` `.mp3` | Yes (`Aoede` V1/V2) | Covered by Windows `288` MP3 migration (**$0** via migration) |
| **Booth `welcome`** | Yes | `85` `local-fallback` `.wav` (`0` MP3) | `85` legacy `.wav` | **0 / 30** (or 0 / 27 occupied) | Not in 288 product migration |
| **Booth `company_intro`** | Yes | `85` `local-fallback` `.wav` (`0` MP3) | `85` legacy `.wav` | **0 / 30** | Not in 288 product migration |
| **Booth `closing`** | Yes | `85` `local-fallback` `.wav` (`0` MP3) | `85` legacy `.wav` | **0 / 30** | Not in 288 product migration |

- **Estimate if Dual Voice Booth Clips Requested Later** (for `30` active booths × 3 slots × 2 voices = `180` clips, `~20,528` chars): **`~$0.5544 USD`** (or `~$0.499 USD` for `27` occupied booths in Windows `ver-d21dad3b03`). **Requires separate user approval; 0 Gemini calls made.**
