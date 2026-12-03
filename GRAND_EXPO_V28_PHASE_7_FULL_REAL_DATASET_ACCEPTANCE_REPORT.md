# GRAND EXPO V28 — PHASE 7 FULL REAL DATASET ACCEPTANCE REPORT

- **Date:** `2026-12-03 01:27 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + local fixes)
- **Tested Draft Version:** `ver-d21dad3b03` (`company-b646a2b5` — `Triển lãm số Con đường nông sản`, `144` products, `8` zones, `48` booths, `288` real Dual Voice MP3s)
- **Published Version Preserved:** `ver-9e7fbcfaca` (`20` booths, untouched)

---

## 1. BROWSER & HARDWARE ENVIRONMENT (7.1)

- **Browser:** Google Chrome `158.0.0.0` (Hardware Acceleration enabled, `--enable-webgl --ignore-gpu-blocklist`)
- **GPU Renderer:** `ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x0000A7A1) Direct3D11 vs_5_0 ps_5_0, D3D11)` (`Google Inc. (Intel)`)
- **CPU / RAM:** `12` logical cores, `16 GB` device memory
- **Dataset Loaded in Draft:** `144` products, `48` booths (`27` filled, `21` empty), `144` allocated slots, `288` Gemini Dual Voice MP3s.

---

## 2. FUNCTIONAL, DRAFT/PUBLISHED ISOLATION & 21 EMPTY BOOTHS (7.2, 7.6)

- **Draft/Published Isolation:**
  - `GET /api/v28/exhibitions/active` returns Published `ver-9e7fbcfaca` (`20` booths).
  - `GET /api/v28/exhibitions/active?previewVersionId=ver-d21dad3b03` (authenticated Admin) returns Draft `ver-d21dad3b03` (`48` booths, `ownerCompanyId: company-b646a2b5`).
- **21 Empty Booths & Compaction Check:**
  - `27` booths contain all `144` products (`0` overflow, `0` unallocated).
  - `21` remaining booths (`v28-46a2b5-b012`, `b017`, `b018`, `b022`, `b023`, ...) are cleanly marked empty without breaking zone layout or visitor navigation.
- **Visitor Interactive Flows:**
  - Draft 3D preview loaded, Booth Focus entered, NPC Chat button visible & modal opened, voice preference persisted, **0 `pageErrors`**, **0 `generativelanguage.googleapis.com` requests** from visitor runtime.
  - Admin portal (`/admin`) loaded (`textLength: 1318`, `audio/overview` HTTP `200`).

---

## 3. RESPONSIVE ACCEPTANCE (7.3)

| Viewport | `innerWidth` | `scrollWidth` | Horizontal Overflow | Voice Selector Visible |
|---|---|---|---|---|
| `1920 × 1080` | `1920` | `1920` | **No** | **Yes** |
| `1366 × 768` | `1366` | `1366` | **No** | **Yes** |
| `768 × 1024` | `768` | `768` | **No** | **Yes** |
| `390 × 844` | `390` | `390` | **No** | **Yes** |
| `360 × 800` | `360` | `360` | **No** | **Yes** |

---

## 4. PERFORMANCE BENCHMARKS ON REAL 144-PRODUCT DRAFT (7.4)

### 4.1 Paired A/B FPS Benchmark (5× interleaved, `1366×768`)
- **Condition A (Movement WITHOUT Audio):** Avg **`59.90 FPS`**, P95 **`16.98 ms`**, P99 **`22.60 ms`**
- **Condition B (Movement WITH Real MP3 Audio):** Avg **`60.23 FPS`**, P95 **`16.92 ms`**, P99 **`18.50 ms`**
- **FPS Degradation:** **`-0.55%`** (ngưỡng `≤ 2%` → **PASS**)

### 4.2 Audio Cache & Playback Latency (Real `aud-88b06728f58d` / `aud-7d042cb7c4f7`)
- **RAM Audio Cache P95:** **`0.20 ms`** (ngưỡng `≤ 100 ms` → **PASS**)
- **IndexedDB Cache P95:** **`13.50 ms`** (ngưỡng `≤ 200 ms` → **PASS**)
- **Cold Audio Playback P95:** **`96.70 ms`** (ngưỡng `≤ 1000 ms` → **PASS**)
- **Voice Switching P95:** **`0.20 ms`** (ngưỡng `≤ 200 ms` → **PASS**)
- **Max Concurrent Audio Nodes:** **`1`** (không chồng âm)

---

## 5. REAL DATASET SOAK TEST (`>= 1800s`) (7.5)

- **Wall-Clock Duration:** **`1,815 giây`** (~30 phút 15 giây, `61` cycles trên Draft `ver-d21dad3b03`)
- **Average / Min FPS:** **`60.34 FPS`** / **`59.19 FPS`**
- **Max Frame-Time P95:** **`17.20 ms`**
- **JS Heap Trend:** Start **`29.96 MB`** → End **`30.65 MB`** (`+0.69 MB`, max `42.32 MB` → không rò rỉ bộ nhớ)
- **Errors & Network:** **`0` page errors**, **`0` network failures**, **`0` Gemini API requests**.
