import crypto from 'node:crypto';
import sharp from 'sharp';
import {
  ExternalFetchError,
  validateExternalUrlSafetyWithIp,
} from '../integrations/productAdapter.js';
import {
  createProductImageStoreFromEnv,
  LocalDiskProductImageStore,
  resolveMaxTotalImageBytesFromEnv,
  SAFE_STORED_IMAGE_FILENAME_RE,
  TieredProductImageStore,
  type ProductImageStore,
  type StoredImageRecord,
} from './v28ProductImageStorage.js';

export { SAFE_STORED_IMAGE_FILENAME_RE } from './v28ProductImageStorage.js';

export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB max per image
export const MAX_IMAGE_INPUT_PIXELS = 50_000_000; // Decompression bomb guard (~7071x7071 max)
export const TARGET_WEBP_MAX_DIMENSION = 1024;
export const TARGET_WEBP_QUALITY = 85;
const IMAGE_FETCH_TIMEOUT_MS = 10_000;
const MAX_IMAGE_REDIRECTS = 3;

export interface OptimizeWebpResult {
  ok: boolean;
  buffer?: Buffer;
  width?: number;
  height?: number;
  hasAlpha?: boolean;
  errorCode?: string;
  errorMessage?: string;
}

/**
 * Optimizes a validated JPG/PNG/WebP buffer into WebP (max 1024x1024, withoutEnlargement, quality 85, preserves alpha).
 * Protects against decompression bombs via limitInputPixels.
 */
export async function optimizeImageBufferToWebP(buf: Buffer): Promise<OptimizeWebpResult> {
  try {
    const meta = await sharp(buf, {
      limitInputPixels: MAX_IMAGE_INPUT_PIXELS,
      failOn: 'error',
    }).metadata();
    if (!meta.width || !meta.height) {
      return {
        ok: false,
        errorCode: 'INVALID_IMAGE',
        errorMessage: 'Không đọc được kích thước ảnh hợp lệ.',
      };
    }
    if (meta.width * meta.height > MAX_IMAGE_INPUT_PIXELS) {
      return {
        ok: false,
        errorCode: 'DECOMPRESSION_BOMB',
        errorMessage: `Ảnh vượt quá giới hạn pixel cho phép (${meta.width}x${meta.height}).`,
      };
    }

    const { data, info } = await sharp(buf, {
      limitInputPixels: MAX_IMAGE_INPUT_PIXELS,
      failOn: 'error',
    })
      .rotate()
      .resize({
        width: TARGET_WEBP_MAX_DIMENSION,
        height: TARGET_WEBP_MAX_DIMENSION,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({
        quality: TARGET_WEBP_QUALITY,
        alphaQuality: 100,
      })
      .toBuffer({ resolveWithObject: true });

    const outMeta = await sharp(data, { failOn: 'error' }).metadata();
    if (outMeta.format !== 'webp' || !outMeta.width || !outMeta.height) {
      return {
        ok: false,
        errorCode: 'OPTIMIZATION_FAILED',
        errorMessage: 'Không xác minh được định dạng WebP sau khi tối ưu.',
      };
    }

    return {
      ok: true,
      buffer: data,
      width: info.width,
      height: info.height,
      hasAlpha: Boolean(outMeta.hasAlpha),
    };
  } catch (err) {
    const msg = (err as Error)?.message || 'Lỗi xử lý ảnh';
    const isBomb = /pixel limit|exceeds|decompression/i.test(msg);
    return {
      ok: false,
      errorCode: isBomb ? 'DECOMPRESSION_BOMB' : 'OPTIMIZATION_FAILED',
      errorMessage: msg,
    };
  }
}

export type AllowedImageExt = 'jpg' | 'png' | 'webp';

export interface IngestedImageResult {
  ok: boolean;
  storedUrl?: string;
  filename?: string;
  mimeType?: string;
  bytes?: number;
  deduplicated?: boolean;
  sourceUrl: string;
  errorCode?: string;
  errorMessage?: string;
}

export interface ImageFetchDeps {
  fetchFn?: typeof fetch;
  validateUrl?: typeof validateExternalUrlSafetyWithIp;
}

/**
 * Verifies real binary magic bytes for JPG, PNG, and WebP (rejects HTML/SVG/scripts disguised as images).
 */
export function detectImageFormatFromBytes(buf: Buffer): { ext: AllowedImageExt; mime: string } | null {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

/**
 * SSRF-safe, content-addressed product image ingestion & persistent storage service (Phase 2 + Phase 5).
 * - Decoupled from local disk via `ProductImageStore` (PostgreSQL write-through + local disk read-through cache when DATABASE_URL is configured).
 * - Never acts as an open public proxy for arbitrary URLs (only Admin-authenticated ingestion writes files).
 * - Validates SSRF/private IPs on every redirect hop, enforces 10s timeout, 5MB limit, and real JPG/PNG/WebP magic bytes.
 * - Stores content-addressed files (`<sha256-16>.<ext>`) so existing product images are never overwritten.
 */
export class V28ProductImageService {
  private readonly store: ProductImageStore;
  private readonly localDiskStore: LocalDiskProductImageStore | null;

  constructor(storageOrDir: string | ProductImageStore) {
    if (typeof storageOrDir === 'string') {
      const local = new LocalDiskProductImageStore(storageOrDir, resolveMaxTotalImageBytesFromEnv());
      this.store = local;
      this.localDiskStore = local;
    } else {
      this.store = storageOrDir;
      this.localDiskStore =
        storageOrDir instanceof LocalDiskProductImageStore
          ? storageOrDir
          : storageOrDir instanceof TieredProductImageStore
            ? storageOrDir.getLocalCache()
            : null;
    }
  }

  public static fromEnv(): V28ProductImageService {
    return new V28ProductImageService(createProductImageStoreFromEnv());
  }

  public getStore(): ProductImageStore {
    return this.store;
  }

  public getStorageMode(): ProductImageStore['mode'] {
    return this.store.mode;
  }

  public getStorageDir(): string | null {
    return this.localDiskStore ? this.localDiskStore.getStorageDir() : null;
  }

  public async init(): Promise<void> {
    await this.store.init();
  }

  public async close(): Promise<void> {
    await this.store.close();
  }

  /**
   * Synchronous local-disk lookup (backward-compatible with legacy callers & Phase 2 tests).
   */
  public resolveStoredFile(filename: string): { filePath: string; mimeType: string } | null {
    if (!SAFE_STORED_IMAGE_FILENAME_RE.test(filename)) return null;
    return this.localDiskStore ? this.localDiskStore.resolveFilePathSync(filename) : null;
  }

  /**
   * Persistent async lookup with automatic read-through self-healing from durable storage (PostgreSQL) on cache miss.
   */
  public async getStoredImage(filename: string): Promise<StoredImageRecord | null> {
    if (!SAFE_STORED_IMAGE_FILENAME_RE.test(filename)) return null;
    return this.store.get(filename);
  }

  public async ingestImageUrl(
    rawUrl: string,
    deps?: ImageFetchDeps,
    opts?: { optimizeToWebp?: boolean }
  ): Promise<IngestedImageResult> {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) {
      return { ok: false, sourceUrl: trimmed, errorCode: 'INVALID_URL', errorMessage: 'Thiếu URL hình ảnh.' };
    }
    // Already ingested locally -> pass through without refetching
    if (trimmed.startsWith('/api/v28/product-images/')) {
      return { ok: true, storedUrl: trimmed, sourceUrl: trimmed, deduplicated: true };
    }

    const validateUrl = deps?.validateUrl ?? validateExternalUrlSafetyWithIp;
    const fetchFn = deps?.fetchFn ?? fetch;

    let currentUrl = trimmed;
    for (let hop = 0; hop <= MAX_IMAGE_REDIRECTS; hop++) {
      let validatedUrl: URL;
      try {
        const res = await validateUrl(currentUrl);
        validatedUrl = res.url;
      } catch (err) {
        return {
          ok: false,
          sourceUrl: trimmed,
          errorCode: 'SSRF_BLOCKED',
          errorMessage: (err as Error).message,
        };
      }

      let response: Response;
      try {
        response = await fetchFn(validatedUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(IMAGE_FETCH_TIMEOUT_MS),
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'image/webp,image/png,image/jpeg,*/*;q=0.8',
            Referer: `${validatedUrl.origin}/`,
          },
        });
      } catch (err) {
        const e = err as Error;
        const isTimeout = e?.name === 'TimeoutError' || e?.name === 'AbortError' || /timeout|aborted/i.test(e?.message || '');
        return {
          ok: false,
          sourceUrl: trimmed,
          errorCode: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
          errorMessage: e?.message || 'Không thể tải ảnh từ nguồn.',
        };
      }

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location || hop === MAX_IMAGE_REDIRECTS) {
          return {
            ok: false,
            sourceUrl: trimmed,
            errorCode: 'REDIRECT_ERROR',
            errorMessage: 'Quá số lần chuyển hướng khi tải ảnh.',
          };
        }
        currentUrl = new URL(location, validatedUrl).toString();
        continue;
      }

      if (!response.ok) {
        return {
          ok: false,
          sourceUrl: trimmed,
          errorCode: response.status === 403 ? 'HTTP_403' : 'HTTP_ERROR',
          errorMessage: `Ảnh nguồn trả về HTTP ${response.status}.`,
        };
      }

      const contentLength = Number(response.headers.get('content-length') || '0');
      if (Number.isFinite(contentLength) && contentLength > MAX_PRODUCT_IMAGE_BYTES) {
        await response.body?.cancel().catch(() => {});
        return {
          ok: false,
          sourceUrl: trimmed,
          errorCode: 'SIZE_LIMIT',
          errorMessage: `Ảnh vượt quá giới hạn tối đa ${MAX_PRODUCT_IMAGE_BYTES / (1024 * 1024)} MB.`,
        };
      }

      if (!response.body) {
        return { ok: false, sourceUrl: trimmed, errorCode: 'EMPTY_BODY', errorMessage: 'Dữ liệu ảnh rỗng.' };
      }

      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      try {
        while (true) {
          const step = await reader.read();
          if (step.done) break;
          if (step.value) {
            totalBytes += step.value.byteLength;
            if (totalBytes > MAX_PRODUCT_IMAGE_BYTES) {
              await reader.cancel().catch(() => {});
              return {
                ok: false,
                sourceUrl: trimmed,
                errorCode: 'SIZE_LIMIT',
                errorMessage: `Ảnh vượt quá giới hạn tối đa ${MAX_PRODUCT_IMAGE_BYTES / (1024 * 1024)} MB.`,
              };
            }
            chunks.push(step.value);
          }
        }
      } catch (err) {
        if (err instanceof ExternalFetchError) {
          return { ok: false, sourceUrl: trimmed, errorCode: err.code, errorMessage: err.message };
        }
        return { ok: false, sourceUrl: trimmed, errorCode: 'NETWORK_ERROR', errorMessage: (err as Error).message };
      }

      const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)));
      const detected = detectImageFormatFromBytes(buf);
      if (!detected) {
        return {
          ok: false,
          sourceUrl: trimmed,
          errorCode: 'UNSUPPORTED_CONTENT',
          errorMessage: 'Tệp không phải ảnh JPG, PNG hoặc WebP hợp lệ.',
        };
      }

      let finalBuf: Buffer<ArrayBufferLike> = buf;
      let finalExt = detected.ext;
      let finalMime = detected.mime;
      if (opts?.optimizeToWebp) {
        const optimized = await optimizeImageBufferToWebP(buf);
        if (!optimized.ok || !optimized.buffer) {
          return {
            ok: false,
            sourceUrl: trimmed,
            errorCode: optimized.errorCode || 'OPTIMIZATION_FAILED',
            errorMessage: optimized.errorMessage || 'Không thể tối ưu ảnh sang WebP.',
          };
        }
        finalBuf = Buffer.from(optimized.buffer);
        finalExt = 'webp';
        finalMime = 'image/webp';
      }

      const fullSha256 = crypto.createHash('sha256').update(finalBuf).digest('hex');
      const filename = `${fullSha256.slice(0, 16)}.${finalExt}`;

      try {
        const putRes = await this.store.put({
          filename,
          mimeType: finalMime,
          data: Buffer.from(finalBuf),
          bytes: finalBuf.length,
          sha256: fullSha256,
          sourceUrl: trimmed,
        });
        // Readback verification before reporting success
        const readback = await this.store.get(filename);
        if (!readback || readback.data.byteLength === 0) {
          return {
            ok: false,
            sourceUrl: trimmed,
            errorCode: 'STORAGE_READBACK_FAILED',
            errorMessage: 'Không thể đọc lại ảnh sau khi ghi vào kho lưu trữ.',
          };
        }
        return {
          ok: true,
          storedUrl: `/api/v28/product-images/${filename}`,
          filename,
          mimeType: finalMime,
          bytes: finalBuf.length,
          deduplicated: putRes.deduplicated,
          sourceUrl: trimmed,
        };
      } catch (err) {
        const msg = (err as Error).message || '';
        if (msg === 'STORAGE_QUOTA_EXCEEDED') {
          return {
            ok: false,
            sourceUrl: trimmed,
            errorCode: 'STORAGE_QUOTA_EXCEEDED',
            errorMessage: 'Kho lưu trữ ảnh sản phẩm đã đạt giới hạn dung lượng.',
          };
        }
        return {
          ok: false,
          sourceUrl: trimmed,
          errorCode: 'STORAGE_ERROR',
          errorMessage: `Lỗi lưu ảnh sản phẩm: ${msg}`,
        };
      }
    }

    return { ok: false, sourceUrl: trimmed, errorCode: 'REDIRECT_ERROR', errorMessage: 'Lỗi chuyển hướng tải ảnh.' };
  }

  /**
   * Persist a base64 data URL (e.g. client-side background-removed PNG cutout) into durable product image storage.
   */
  public async saveDataUrlImage(
    dataUrl: string,
    sourceLabel = 'cutout-upload'
  ): Promise<IngestedImageResult> {
    const trimmed = String(dataUrl || '').trim();
    const match = trimmed.match(/^data:(image\/(png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/);
    if (!match) {
      return {
        ok: false,
        sourceUrl: sourceLabel,
        errorCode: 'INVALID_DATA_URL',
        errorMessage: 'Định dạng ảnh upload không hợp lệ (chỉ hỗ trợ PNG, JPEG, WebP).',
      };
    }
    const mimeType = match[1];
    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    const buffer = Buffer.from(match[3].replace(/\s+/g, ''), 'base64');
    if (buffer.length === 0) {
      return {
        ok: false,
        sourceUrl: sourceLabel,
        errorCode: 'EMPTY_IMAGE',
        errorMessage: 'Dữ liệu ảnh trống.',
      };
    }
    if (buffer.length > MAX_PRODUCT_IMAGE_BYTES) {
      return {
        ok: false,
        sourceUrl: sourceLabel,
        errorCode: 'IMAGE_TOO_LARGE',
        errorMessage: 'Ảnh vượt quá giới hạn dung lượng cho phép.',
      };
    }

    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const filename = `${sha256.slice(0, 16)}.${ext}`;
    try {
      const putRes = await this.store.put({
        filename,
        mimeType,
        data: buffer,
        bytes: buffer.length,
        sha256,
        sourceUrl: sourceLabel,
      });
      return {
        ok: true,
        storedUrl: `/api/v28/product-images/${filename}`,
        filename,
        mimeType,
        bytes: buffer.length,
        deduplicated: putRes.deduplicated,
        sourceUrl: sourceLabel,
      };
    } catch (err) {
      const msg = (err as Error).message || '';
      return {
        ok: false,
        sourceUrl: sourceLabel,
        errorCode: msg === 'STORAGE_QUOTA_EXCEEDED' ? 'STORAGE_QUOTA_EXCEEDED' : 'STORAGE_ERROR',
        errorMessage: `Lỗi lưu ảnh sản phẩm: ${msg}`,
      };
    }
  }
}
