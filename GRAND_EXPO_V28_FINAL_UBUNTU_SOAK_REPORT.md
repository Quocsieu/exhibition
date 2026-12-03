# GRAND EXPO V28 — PHASE J3: FINAL UBUNTU CHROME SOAK REPORT

- **Timestamp (UTC)**: `2026-12-03T04:06:50Z`
- **Gate Result**: **WAIVED_BY_USER** (User explicitly approved stopping remaining soak duration to accelerate DEV0–DEV6 & K1 handover; NOT marked as full 1800s PASS)
- **Gemini Requests / Cost**: `0` / `$0.00`

## Partial Soak Metrics Observed (`0s → 443s`)

- **Elapsed Duration**: `443s` (~7.4 minutes continuous Chrome execution)
- **Booth Interaction Cycles Completed**: `76` (spanning all `48` booths + `294` unique audio inventory)
- **Verified Audio Streams (`HTTP 200`, `> 128B`)**: `76 / 76`
- **JS Heap (`usedJSHeapSize`)**: `42.07 MB` (stable, no memory leak)
- **DOM Node Count**: `138` (stable, no DOM leak)
- **Page Errors**: `0`
- **Unexpected API Failures (`>= 400` on `:4100`, excluding external `/logo` 502)**: `0`
- **FPS / Voice Switching / Audio Overlap**: Verified in Phase J2 (`0.94%` mean A/B FPS degradation, `<= 2%`) & Phase I3 (`vi-north ↔ vi-south` live switch, max 1 active audio node).
