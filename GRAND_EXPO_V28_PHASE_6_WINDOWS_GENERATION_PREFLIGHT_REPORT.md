# GRAND EXPO V28 — PHASE 6 WINDOWS GENERATION PREFLIGHT REPORT (BUDGET GATE)

- **Date:** `2026-12-02 22:33 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + local fixes)
- **Status:** **`AWAITING_PREVIEW_AND_BUDGET_CONFIRMATION`** (`0` Gemini calls, `0` DB writes to `BE/data/expo_v28_dev.db`)

---

## 1. DATASET & OWNER PREFLIGHT

- **Owner Company:** `Triển lãm số Con đường nông sản` (`https://trienlamso.vn`)
- **Total Active Products (khi xác nhận import):** **`144`** thuộc **`8`** danh mục (`0` trùng, `0` thiếu ảnh/mô tả/giá/SKU).
- **Published Exhibition Protection:** `ver-9e7fbcfaca` được giữ nguyên, chỉ tạo Draft mới sau khi bạn xác nhận Preview & Budget.

---

## 2. DUAL VOICE AUDIO INVENTORY & EXACT COST ESTIMATE

Tính trực tiếp từ narration thực tế của **`144`** sản phẩm bằng `V28AudioBatchManager.estimateDualVoiceProducts()` trên bản sao SQLite cô lập:

| Hạng mục | Giá trị chính xác |
|---|---|
| **Total Products** | **`144`** |
| **Required North Audio (`vi-north`, V2, `Aoede`)** | **`144`** (`0` READY, `144` MISSING) |
| **Required South Audio (`vi-south`, V1, `Aoede`)** | **`144`** (`0` READY, `144` MISSING) |
| **Reusable Audio from Demo** | **`0`** (`13` MP3 demo không khớp owner/product/content_hash) |
| **Required Gemini Requests** | **`288` requests** |
| **Total Narration Characters** | **`43,990` ký tự** (cho 288 clips) |
| **Estimated Audio Duration** | **`2,932.7 giây`** (~48.9 phút audio) |
| **Estimated Batch Generation Time** (`concurrency=1`, `pacing=15s`) | **`5,962 giây`** (**`~99.4 phút`** / ~1.66 giờ) |
| **Estimated Cost (USD)** (`288 × $0.00308`) | **`$0.8870 USD`** *(ước tính theo công thức backend; chưa có hard USD cap ngoài `hardLimit=288` requests)* |
| **Estimated Cost (VND)** (~25,500 VND/USD) | **`~22,619 VND`** |
| **Estimated Disk Storage (MP3 48 kbps mono)** | **`~15 – 35 MB`** |
| **Gemini API Key & Billing/Quota Tier** | `GEMINI_API_KEY` đã cấu hình (length=53); **Billing tier / RPM / RPD / TPM: `UNKNOWN`** |

---

## 3. DATA INTEGRITY & GATE

- `BE/data/expo_v28_dev.db`: `PRAGMA integrity_check: ok`, `foreign_key_check: []`, `12` demo products, `13` Gemini MP3, `12` Legacy WAV nguyên vẹn.
- **Dừng tại Preview & Budget Gate:** Vui lòng xác nhận **cho phép import 144 sản phẩm vào Draft** và **duyệt ngân sách Windows mới `288` requests (`~$0.8870 USD`)** để tôi bắt đầu **Phase 6C** (`concurrency = 1`, `pacing = 15s`, `retry = 0`, `fallback = OFF`).
