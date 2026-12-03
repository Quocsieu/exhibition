# GRAND EXPO V28 — FINAL PRODUCT QUALITY SCORECARD (PHASE F11)

- **Date**: `2026-12-03`
- **Evaluated On**: `http://127.0.0.1:4175` (`FE/dist`) + `http://127.0.0.1:4100` (`BE/dist`), Draft `ver-d21dad3b03`

| # | Category | Score (/10) | Evidence & Rationale |
|---|---|---:|---|
| 1 | First impression | **9.0** | Clean 3D entrance arch, crisp Vietnamese typography, fast load (`176.4 ms` cold HUD median) (`f1_first_time.png`) |
| 2 | Visual quality | **8.5** | Sharp lighting, clean booth arches, zero Z-fighting or broken textures (`f3_draft_product_modal.png`) |
| 3 | Scene detail | **8.5** | Trees, planters, street lamps, seating, navigation arrows, NPC (`f1_first_time.png`, `f3_draft_product_modal.png`) |
| 4 | Booth layout | **8.5** | U-shaped 8-zone (`Khu A–H`), clear occupied vs empty booth distinction on 2D map (`f2_map_48_booths.png`) |
| 5 | Navigation | **9.0** | WASD, click-to-move, 2D map teleport, directional floor arrows (`f1_first_time.png`, `f2_map_48_booths.png`) |
| 6 | Camera controls | **8.5** | Smooth mouse drag, zoom `+ / -`, `Esc` back to hall |
| 7 | Onboarding | **8.0** | Clear directional ring and mobile touch hint (`f6_mobile_390x844.png`) |
| 8 | Welcome Guide | **8.0** | Pre-generated static WAVs (`14.7 MB`, `$0`), non-blocking |
| 9 | NPC interaction | **8.5** | NPC Ngọc Anh animated, product highlight (`★ Đang giới thiệu`), pause/resume pill (`f3_draft_product_modal.png`) |
| 10 | Product presentation | **9.0** | Clear modal with SKU, VND price, description, website & AI chat buttons (`f3_draft_product_modal.png`) |
| 11 | Product images | **9.0** | `144/144` local refs valid, `96/96` `.webp` `HTTP 200`, `0` missing (`f3_draft_product_modal.png`) |
| 12 | Audio technical quality | **9.5** | `288/288` MP3 `HTTP 200/304`, valid MP3 headers, `decodeAudioData` PASS, `AudioContext: running`, PipeWire output verified |
| 13 | Voice naturalness | **NOT_VERIFIED** | Excluded from average — awaiting human listening (`PENDING_USER_LISTENING`) |
| 14 | North/South pronunciation quality | **NOT_VERIFIED** | Excluded from average — awaiting human listening (`PENDING_USER_LISTENING`) |
| 15 | Voice switching | **9.0** | U12 fix verified in Chrome (`switching: false`, RAM cache hit, `0` overlap) |
| 16 | Mobile UX | **8.5** | Tested across `390x844`, `360x800`, `844x390`, `768x1024`: `0` horizontal overflow (`f6_mobile_390x844.png`) |
| 17 | Admin UX | **8.5** | Clean `/admin` login, `Điền nhanh`, company/audio tabs, Draft Preview isolation (`f5_admin_dashboard.png`) |
| 18 | Error handling | **9.0** | Survives simulated audio `500`, unauthorized Draft `404`, `0` page errors (`f1_f7_ux_suite.json`) |
| 19 | Performance | **9.0** | `176.4 ms` cold / `186.4 ms` warm HUD median; `60.12 FPS` steady-state with audio (`f4_f8_perf_and_voice.json`) |
| 20 | Stability | **9.0** | **1,807s (30m) soak**: `328` cycles, `60.45 FPS` end, `0` page errors, `0` memory leak (`f9_soak_timeseries.jsonl`) |
| — | **Verified Technical Average (18 scored criteria)** | **8.72 / 10** | Excludes 2 `NOT_VERIFIED` subjective listening criteria |
