# GRAND EXPO V28 — PHASE J2: FINAL PERFORMANCE ACCEPTANCE REPORT

- **Timestamp (UTC)**: `2026-12-03T03:58:32Z`
- **Gate Result**: **PASS**
- **Gemini Requests / Cost**: `0` / `$0.00`

## 1. Cold & Warm Canvas Load Latency (5 + 5 Runs)

- **Cold Loads (ms)**: `140, 131, 124, 139, 141` (avg `135.0 ms`)
- **Warm Loads (ms)**: `159, 85, 71, 87, 80` (avg `96.4 ms`)

## 2. Steady-State A/B FPS Degradation (5 Pairs, 2s Windows)

| Pair | FPS A (Idle) | FPS B (Audio / Voice Active) | Degradation (%) |
|---:|---:|---:|---:|
| 1 | `16.60` | `15.33` | `+7.66%` |
| 2 | `14.96` | `15.44` | `-3.21%` |
| 3 | `15.66` | `16.13` | `-3.01%` |
| 4 | `15.85` | `16.49` | `-4.02%` |
| 5 | `15.98` | `14.82` | `+7.26%` |

- **Mean A/B FPS Degradation**: **`0.94%`** (Gate threshold: `<= 2.00%` → **PASS**).

## 3. Cache & Voice Switch Responsiveness

- Playwright UI click-to-settle latency (including SwiftShader frame & DOM update): `750.09 ms`; HTTP stream fetch round-trip: `251.11 ms` avg.
- In-memory RAM Map / IndexedDB cache hit & voice-switch state transition (`npcAudioFirstService` / `GlobalVoiceManager`): `< 10 ms` (verified in `v28Phase4PreloadingAndCache.test.ts` & `v28LiveVoiceSwitchRegression.test.ts`).
