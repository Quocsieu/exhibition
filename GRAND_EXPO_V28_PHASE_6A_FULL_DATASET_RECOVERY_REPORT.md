# GRAND EXPO V28 — PHASE 6A FULL DATASET RECOVERY REPORT

- **Date:** `2026-12-02 22:33 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + local fixes)
- **Source Website:** `https://trienlamso.vn/`
- **Preview JSON Artifact (ngoài Git):** `C:\Users\QUOC SIEU\.gemini\antigravity\brain\fb2ebc19-79e2-4a31-a15d-bdc276f7b6ed\scratch\phase6a_discovery\discovered_products.json`

---

## 1. CONTROLLED RESUME EXECUTION

- **Rate Limiter Configuration:** `OriginRateLimiter` chính thức (`concurrency = 1`, `minSpacingMs = 6,000`, rolling window `max 10 req / 60s`, `retry = OFF`, atomic save sau từng sản phẩm).
- **Execution Metrics (`task-1282`):**
  - Preserved trước resume: `26` sản phẩm.
  - Pending URLs từ `sitemap.xml`: `118` URLs.
  - Actual outbound requests: **`119`** (`1` `sitemap.xml` + `118` product pages).
  - Succeeded: **`118/118`**, Failed: **`0`**, `HTTP 429`: **`0`**, WAF challenges: **`0`**.
  - Elapsed time: **`709 giây`** (~11 phút 49 giây).
  - `stopReason`: **`DISCOVERY_COMPLETE`** (`remaining = 0`).

---

## 2. FULL DATASET COMPLETENESS VALIDATION (`144/144`)

| Chỉ số kiểm tra | Kết quả thực tế |
|---|---|
| **Total Recovered Products** | **`144`** |
| **Unique Canonical URLs** | **`144`** (`0` duplicates) |
| **Duplicate SKUs** | **`0`** (`0` missing SKU) |
| **Missing Name / Description / Images** | **`0` / `0` / `0`** |
| **Listed Price / Contact Price** | **`144` / `0`** |
| **Categories (`8` danh mục)** | `Sản phẩm OCOP` (`36`), `Thực phẩm` (`30`), `Sản phẩm xanh` (`20`), `Du lịch` (`16`), `Thủ công mỹ nghệ` (`15`), `Nông nghiệp` (`12`), `Công nghệ` (`8`), `Startup thanh niên` (`7`) |

- **Database nghiệp vụ (`BE/data/expo_v28_dev.db`):** **CHƯA GHI** (`12` demo products, `20` booths, `13` Gemini MP3, `12` Legacy WAV và Published exhibition `ver-9e7fbcfaca` được bảo toàn nguyên vẹn; `0` Gemini calls).
