import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { V28BoothLiveVideoItem } from '../database/v28Database.js';

export const MAX_LIVE_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_VIDEOS_PER_BOOTH = 20;

export function sanitizeSegment(raw: string): string {
  return String(raw || '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'default';
}

export function detectVideoFormat(buf: Buffer): { ext: 'mp4' | 'webm'; mimeType: string } | null {
  if (buf.length < 12) return null;
  // MP4 / ISO BMFF: bytes 4..7 == 'ftyp'
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { ext: 'mp4', mimeType: 'video/mp4' };
  }
  // WebM / Matroska EBML header: 0x1A 0x45 0xDF 0xA3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { ext: 'webm', mimeType: 'video/webm' };
  }
  return null;
}

const SAFE_RELATIVE_MEDIA_URL_RE = /^\/(?:api\/v28|mc|videos)\/[a-zA-Z0-9._/%-]+$/;

export function normalizeVideoUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    throw Object.assign(new Error('Vui lòng nhập đường dẫn video.'), { statusCode: 400 });
  }
  if (
    trimmed.startsWith('/api/v28/') ||
    trimmed.startsWith('/mc/') ||
    trimmed.startsWith('/videos/')
  ) {
    if (
      !SAFE_RELATIVE_MEDIA_URL_RE.test(trimmed) ||
      trimmed.includes('..') ||
      trimmed.includes('//')
    ) {
      throw Object.assign(new Error('Đường dẫn video nội bộ không hợp lệ.'), { statusCode: 400 });
    }
    return trimmed;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw Object.assign(new Error('Đường dẫn video không hợp lệ.'), { statusCode: 400 });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw Object.assign(new Error('Chỉ hỗ trợ URL HTTP/HTTPS.'), { statusCode: 400 });
  }
  return parsed.toString();
}

export class V28LiveVideoService {
  constructor(private readonly baseDir = path.resolve(process.cwd(), 'data', 'live-videos')) {}

  getBoothDir(boothId: string): string {
    return path.join(this.baseDir, sanitizeSegment(boothId));
  }

  async saveUploadedVideo(input: {
    boothId: string;
    title: string;
    buffer: Buffer;
    aspectRatio?: '16:9' | '9:16';
    sourceType?: 'upload' | 'ai_generated';
    productId?: string | null;
  }): Promise<V28BoothLiveVideoItem> {
    if (!Buffer.isBuffer(input.buffer) || input.buffer.length === 0) {
      throw Object.assign(new Error('File video rỗng.'), { statusCode: 400 });
    }
    if (input.buffer.length > MAX_LIVE_VIDEO_BYTES) {
      throw Object.assign(new Error('File video vượt quá giới hạn 50MB.'), { statusCode: 413 });
    }
    const fmt = detectVideoFormat(input.buffer);
    if (!fmt) {
      throw Object.assign(new Error('Chỉ hỗ trợ định dạng video MP4 hoặc WebM hợp lệ.'), { statusCode: 400 });
    }

    const dir = this.getBoothDir(input.boothId);
    await fs.promises.mkdir(dir, { recursive: true });
    const id = `vid-${crypto.randomUUID().slice(0, 10)}`;
    const filename = `${id}.${fmt.ext}`;
    const targetPath = path.join(dir, filename);
    const tmpPath = `${targetPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fs.promises.writeFile(tmpPath, input.buffer);
    await fs.promises.rename(tmpPath, targetPath);

    return {
      id,
      title: (input.title || 'Video giới thiệu gian hàng').trim().slice(0, 120),
      url: `/api/v28/booths/${encodeURIComponent(input.boothId)}/live-videos/file/${filename}`,
      sourceType: input.sourceType || 'upload',
      aspectRatio: input.aspectRatio === '9:16' ? '9:16' : '16:9',
      productId: input.productId || null,
      createdAt: new Date().toISOString(),
    };
  }

  resolveVideoFilePath(boothId: string, filename: string): string | null {
    const safeName = path.basename(filename);
    if (!/^[a-zA-Z0-9_-]+\.(mp4|webm)$/i.test(safeName)) return null;
    const fullPath = path.join(this.getBoothDir(boothId), safeName);
    if (!fs.existsSync(fullPath)) return null;
    return fullPath;
  }

  async savePortraitImage(boothId: string, buffer: Buffer): Promise<string> {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw Object.assign(new Error('File ảnh chân dung rỗng.'), { statusCode: 400 });
    }
    if (buffer.length > 5 * 1024 * 1024) {
      throw Object.assign(new Error('Ảnh chân dung vượt quá giới hạn 5MB.'), { statusCode: 413 });
    }
    let ext: 'png' | 'jpg' | 'webp' | null = null;
    if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
      ext = 'png';
    } else if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      ext = 'jpg';
    } else if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      ext = 'webp';
    }
    if (!ext) {
      throw Object.assign(new Error('Chỉ hỗ trợ ảnh PNG, JPG hoặc WebP hợp lệ.'), { statusCode: 400 });
    }
    const dir = this.getBoothDir(boothId);
    await fs.promises.mkdir(dir, { recursive: true });
    const filename = `portrait-${crypto.randomUUID().slice(0, 10)}.${ext}`;
    const targetPath = path.join(dir, filename);
    const tmpPath = `${targetPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fs.promises.writeFile(tmpPath, buffer);
    await fs.promises.rename(tmpPath, targetPath);
    return `/api/v28/booths/${encodeURIComponent(boothId)}/mc-avatar/portrait/${filename}`;
  }

  resolvePortraitFilePath(boothId: string, filename: string): string | null {
    const safeName = path.basename(filename);
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|webp)$/i.test(safeName)) return null;
    const fullPath = path.join(this.getBoothDir(boothId), safeName);
    if (!fs.existsSync(fullPath)) return null;
    return fullPath;
  }

  async generateProductIntroVideo(
    input: {
      boothId: string;
      shopName: string;
      productName: string;
      priceText?: string;
      description?: string;
      aspectRatio?: '16:9' | '9:16';
      customPrompt?: string;
      productId?: string | null;
    },
    deps?: { fetchImpl?: typeof fetch; apiKey?: string }
  ): Promise<V28BoothLiveVideoItem> {
    const apiKey = deps?.apiKey ?? process.env.GEMINI_API_KEY ?? '';
    if (!apiKey) {
      throw Object.assign(
        new Error('Chưa cấu hình GEMINI_API_KEY trên server để tạo video AI (Veo / Gemini Omni).'),
        { statusCode: 400 }
      );
    }

    const ratio = input.aspectRatio === '9:16' ? '9:16' : '16:9';
    const model = process.env.GEMINI_VIDEO_MODEL || 'gemini-omni-1.2-flash';
    const prompt =
      input.customPrompt?.trim() ||
      `Professional commercial product showcase video (${ratio}) for ${input.shopName}. Featured product: ${input.productName}${
        input.priceText ? `, price ${input.priceText}` : ''
      }. ${input.description || ''} Bright studio lighting, smooth camera pan, clean retail booth presentation.`;

    const fetchFn = deps?.fetchImpl ?? fetch;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/interactions?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, input: prompt }),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw Object.assign(
        new Error(`Gemini Video API lỗi (${resp.status}): ${errText.slice(0, 200)}`),
        { statusCode: 502 }
      );
    }

    const payload = (await resp.json()) as {
      output_video?: { data?: string; mime_type?: string };
      outputs?: Array<{ type?: string; data?: string }>;
    };
    const b64 =
      payload.output_video?.data ||
      payload.outputs?.find((o) => o.type === 'video' && o.data)?.data ||
      '';
    if (!b64) {
      throw Object.assign(new Error('Gemini Video API không trả về dữ liệu video.'), { statusCode: 502 });
    }

    const buf = Buffer.from(b64, 'base64');
    return this.saveUploadedVideo({
      boothId: input.boothId,
      title: `AI Video: ${input.productName}`,
      buffer: buf,
      aspectRatio: ratio,
      sourceType: 'ai_generated',
      productId: input.productId || null,
    });
  }
}
