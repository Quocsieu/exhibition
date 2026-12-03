# GRAND EXPO V28 — WINDOWS TRANSFER PACKAGE REPORT (FOR UBUNTU RECOVERY)

- **Date:** `2026-12-03 09:08 +07:00`
- **Source Repository & Commit:** `https://github.com/Quocsieu/exhibition.git` · Branch `release/v28-dual-voice-audio` · Commit `37e417f95274f413a0c08088513dcc11898be5b2`
- **Desktop Transfer Directory:** `C:\Users\QUOC SIEU\Desktop\GRAND_EXPO_V28_UBUNTU_TRANSFER` (`391` files, `25,889,668 bytes` / `24.69 MB`)
- **Transfer ZIP Archive:** `C:\Users\QUOC SIEU\Desktop\GRAND_EXPO_V28_UBUNTU_TRANSFER.zip` (`23,537,476 bytes` / `~22.45 MB`)
- **ZIP SHA256:** `5f936d9932b2fee4723c2f783d616c50b0ec3edb30ccd0e14888129495af83df`

---

## 1. SOURCE DATA & SNAPSHOT VERIFICATION

| Hạng mục | Kết quả xác minh |
|---|---|
| **Active Company** | `Triển lãm số Con đường nông sản` (`company-b646a2b5`) |
| **Draft / Published** | Draft `ver-d21dad3b03` (`8` zones, `48` booths: `27` occupied, `21` empty, `144` slots) / Published `ver-9e7fbcfaca` (`20` booths) |
| **Active Products** | **`144 / 144`** |
| **Audio Inventory** | **`288 / 288` READY** (`144` `vi-north` + `144` `vi-south`, `144` pairs) |
| **Audio Package (`phase6c_audio_migration_package`)** | **`290`** items (`288` `company-b646a2b5` + `2` demo), `pkgValid: 288`, `0` missing, `0` invalid, `0` duplicate |
| **Cumulative Gemini Requests** | `291` (`0` gọi mới khi export) |
| **WAL-Safe Snapshot (`win_expo_v28_snapshot.db`)** | `1,712,128 bytes`, SHA256 `f67b0be710bbef0a673812512609fed295b85c1ed2dbb5702d5b9d2d5d3b4b83`, `PRAGMA integrity_check: ok`, `foreign_key_check: []` |

---

## 2. PORTABILITY & SECRETS AUDIT

- **Windows Drive / Backslash Paths in DB & Keys:** `0` (`windowsPathHits: 0`, `backslashHits: 0`).
- **Required Local Assets (`required_assets/product-images/`):** **`96`** ảnh sản phẩm đã mirror local (`/api/v28/product-images/...`) được copy đầy đủ (`0` missing).
- **Secrets Scan:** **`0` secrets** (`secretHits: []`, không có `.env`, API keys hay credentials trong snapshot hoặc package).

---

## 3. HƯỚNG DẪN CHUYỂN & KIỂM TRA TRÊN UBUNTU

1. **Chuyển file qua USB hoặc LAN (`scp`):**
   - Copy `C:\Users\QUOC SIEU\Desktop\GRAND_EXPO_V28_UBUNTU_TRANSFER.zip` sang Ubuntu (ví dụ `~/Downloads/`).
2. **Kiểm tra SHA256 của file ZIP và giải nén trên Ubuntu:**
   ```bash
   sha256sum ~/Downloads/GRAND_EXPO_V28_UBUNTU_TRANSFER.zip
   # Khớp: 5f936d9932b2fee4723c2f783d616c50b0ec3edb30ccd0e14888129495af83df
   mkdir -p ~/Downloads/GRAND_EXPO_V28_UBUNTU_TRANSFER
   unzip ~/Downloads/GRAND_EXPO_V28_UBUNTU_TRANSFER.zip -d ~/Downloads/GRAND_EXPO_V28_UBUNTU_TRANSFER
   cd ~/Downloads/GRAND_EXPO_V28_UBUNTU_TRANSFER
   sha256sum -c SHA256SUMS.txt
   ```
3. **Đồng bộ trên Ubuntu:** Xem chi tiết trong `TRANSFER_README.md` (`required_assets/product-images/` → `BE/data/product-images/`, chạy `v28AudioMigrationCli.ts dry-run` trước rồi `import --confirm`, dùng `win_expo_v28_snapshot.db` cho preflight/đối chiếu).
