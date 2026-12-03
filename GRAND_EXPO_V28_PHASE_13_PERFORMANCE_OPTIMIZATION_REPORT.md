# GRAND EXPO V28 — PHASE 13 PERFORMANCE OPTIMIZATION REPORT

- **Date:** `2026-12-03 02:20 +07:00`
- **Environment:** Chrome `158.0.0.0`, `Intel(R) Iris(R) Xe Graphics` (Direct3D11), `1366×768`, Draft `ver-d21dad3b03` (`48` booths, `144` products)

---

## 1. COLD START & WARM START BASELINE (`UX-08`, 5× EACH)

| Metric | Cold Browser Context (5 runs) | Warm Browser Context (5 runs) |
|---|---|---|
| **Median (`hudReadyMs`)** | **`1,886 ms`** (`~1.89s`) | **`2,008 ms`** (`~2.01s`) |
| **P95 (`hudReadyMs`)** | **`3,449 ms`** (`~3.45s`) | **`2,252 ms`** (`~2.25s`) |
| **TTFB Range** | `6 – 8 ms` | `5 – 42 ms` |
| **DOM Interactive** | `49 – 61 ms` | `46 – 86 ms` |
| **Canvas Mounted** | `597 – 937 ms` | `658 – 1,019 ms` |

### Kết luận điều tra `UX-08`
- Con số `10,165 ms` trong Phase 12 là do script `phase12_ux_walkthrough.mjs` có `waitForTimeout(3500)` + khởi tạo video recording, **không phải** thời gian tải thực tế của ứng dụng.
- Cold load thực tế của Draft `48` gian / `144` sản phẩm đã đạt **`1.89s` median (`3.45s` P95)**, vượt xa mục tiêu `5–7s`. Không cần can thiệp rủi ro vào pipeline render 3D.

---

## 2. PREDICTIVE BOOTH IMAGE WARM-UP (`UX-07`)

- **Giải pháp áp dụng:** `warmBoothProductImages(booth)` trong `FE/src/pages/DynamicExhibitionPage.tsx` — preload bất đồng bộ tối đa `6` ảnh chính của gian hàng mục tiêu ngay khi người dùng chọn đi tới hoặc focus gian hàng (deduplicated bằng `Set`, giới hạn `120` URLs, không preload toàn bộ 144 sản phẩm).
- **Ảnh hưởng:** Không tăng tải cold start, không thay đổi độ phân giải hay lifecycle `CanvasTexture` đã nghiệm thu.
