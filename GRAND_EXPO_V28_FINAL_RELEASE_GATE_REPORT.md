# GRAND EXPO V28 — FINAL RELEASE ACCEPTANCE GATE REPORT

- **Date:** `2026-12-03 06:52 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + local fixes)
- **Production Build Verified:** `FE/dist` (`/assets/index-CFUY9rgr.js`, `VITE_API_URL=http://127.0.0.1:4000`) + `BE/dist/server.js` (`http://127.0.0.1:4000`)

---

## 1. ACCEPTANCE CONCLUSIONS

- **Production Build Acceptance:** **PASS** (`usesProdAssets: true`, `usesViteDevMain: false`, `apiHosts: ["http://127.0.0.1:4000"]`, `UX-01/02/03/05/07` verified on `FE/dist`, `0` page errors).
- **Admin State Acceptance:** **PASS** (`company-b646a2b5` active, `144` products, `288/288` READY audio clearly distinguished from `32/32 completed` recovery job, `ver-9e7fbcfaca` Published preserved, `3` historical jobs preserved).
- **Image Preload Acceptance (`warmBoothProductImages`):** **PASS** (`0` product images preloaded at cold start, `1,080ms` cold Booth #1 focus → **`240ms` warm Booth #1 focus** with **`0` duplicate network requests**, `29` unique URLs across rapid `#1→#2→#3→#1` switching, `0` errors).
- **Performance Acceptance (`FE/dist`):** **PASS**
  - **5× Cold Load (`hudReadyMs`):** `[3452, 2131, 2052, 2173, 1878]` ms → Median **`2,131 ms`**, P95 **`3,452 ms`**.
  - **5× Warm Load (`hudReadyMs`):** `[1890, 1733, 1709, 1892, 1900]` ms → Median **`1,890 ms`**, P95 **`1,900 ms`**.
  - **A/B FPS:** `59.40 FPS` (No Audio) vs `59.57 FPS` (With Audio) → **`-0.29%`** degradation, P95 frame `17.17 ms`, P99 `23.80 ms`, JS Heap `32.43 MB`, Voice Switch P95 **`0.70 ms`**.
- **Remaining Limitations:**
  - `UX-06`: Upstream `trienlamso.vn/client-assets/images/logo.png` trả non-image → `logo-proxy` trả HTTP `422` theo đúng chính sách bảo vệ MIME/SSRF và hiển thị fallback monogram `TL`.
  - `21` gian trống vẫn giữ nguyên trong Draft `ver-d21dad3b03` (đã phân biệt trực quan trên Bản đồ 2D).
- **Human Voice Acceptance:** **`PENDING_USER_LISTENING`**
- **Release Readiness:** **`READY_FOR_USER_LISTENING_AND_RELEASE_DECISION`**

---

## 2. FINAL USER ACCESS (LOCAL VERIFICATION URLS)

- **Visitor URL (Published `ver-9e7fbcfaca`):** `http://127.0.0.1:4175/?world=dynamic`
- **Draft Preview URL (`ver-d21dad3b03`, 144 SP / 288 audio — cần phiên Admin):** `http://127.0.0.1:4175/?world=dynamic&previewVersionId=ver-d21dad3b03`
- **Admin Portal URL:** `http://127.0.0.1:4175/admin`
- **Offline Human Voice Review HTML (24 SP / 48 audio):** `C:\Users\QUOC SIEU\.gemini\antigravity\brain\fb2ebc19-79e2-4a31-a15d-bdc276f7b6ed\scratch\phase12_user_experience_acceptance\voice_review.html`
- **Ghi chú khởi động lại nếu cần:**
  - Backend: `cd BE && node dist/server.js` (port `4000`)
  - Frontend Production Preview: `cd FE && npx vite preview --outDir dist --host 127.0.0.1 --port 4175 --strictPort` (port `4175`)

---

## 3. FINAL INTEGRITY CHECK

- **Active Products (`company-b646a2b5`):** `144 / 144`
- **Dual Voice Audio READY:** `144` North + `144` South = `288 / 288`
- **Legacy & Demo Audio Preserved:** `13` Gemini demo MP3 + `12` legacy WAV
- **Cumulative Gemini Requests:** `291` (`0` phát sinh thêm)
- **Exhibitions:** Published `ver-9e7fbcfaca` & Draft `ver-d21dad3b03` (`48` booths)
- **SQLite Integrity:** `PRAGMA integrity_check: ok`, `PRAGMA foreign_key_check: []`
