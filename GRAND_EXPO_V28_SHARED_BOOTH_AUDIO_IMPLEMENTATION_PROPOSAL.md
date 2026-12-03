# GRAND EXPO V28 — SHARED BOOTH AUDIO IMPLEMENTATION PROPOSAL (PHASE H7)

- **Date**: `2026-12-03`
- **Company**: `company-b646a2b5` (`Triển lãm số Con đường nông sản`, single company across all `27` occupied booths)
- **Gemini Calls Executed**: **0** (preflight proposal only)

## 1. Proposed 6 Shared MP3s (`878` total chars, `~$0.0185 USD`, `~124s`)

1. **`welcome`** (`144` chars × 2 voices): *"Chào mừng quý khách đến với gian hàng của Triển lãm số Con đường nông sản. Mời quý khách tham quan và chọn sản phẩm để nghe giới thiệu chi tiết."*
   - `vi-north` (`c4860e86983f`, `contentHash: e1363c867d4761f6484815184d1d0ad9`) | `vi-south` (`e43f256aff97`, `contentHash: c90b0c2d65c7dec037fb60e691a3522d`)
2. **`company_intro`** (`125` chars × 2 voices): *"Triển lãm số Con đường nông sản quy tụ các sản phẩm đặc sản vùng miền, nông sản sạch và sản phẩm OCOP tiêu biểu trên cả nước."*
   - `vi-north` (`e0fb36e177bf811461ede1a713607b9a`) | `vi-south` (`4229fa9644f11206bc25990f99bd7d60`)
3. **`closing`** (`170` chars × 2 voices): *"Cảm ơn quý khách đã tham quan gian hàng của Triển lãm số Con đường nông sản. Nếu quý khách cần tư vấn thêm, vui lòng chuyển sang tab Chat để trò chuyện trực tiếp với tôi."*
   - `vi-north` (`6ca3a29685a8f4abfbf6d9db8a80f007`) | `vi-south` (`313cbd9381ecc73b18d5407da685702e`)

## 2. Playback & Deduplication Rules

- Store once under `entityType = 'company'`, `entityId = 'company-b646a2b5'`, `slot_key IN ('welcome','company_intro','closing')` (PostgreSQL `expo_v28_audio_blobs` + `v28AudioMigrationCli` compatible).
- Play `company_intro` **once per visitor session** (at first booth entry), `welcome` at most once per cooldown (`>= 5 min`), and `closing` only on explicit booth completion so moving across the 27 booths never repeats the same intro.
