import crypto from 'node:crypto';
import sharp from 'sharp';
import type { V28BoothLiveConfig } from '../database/v28Database.js';
import type { ProductImageStore } from './v28ProductImageStorage.js';

function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const THEME_PALETTES: Record<
  V28BoothLiveConfig['backdropConfig']['templateStyle'],
  { bgTop: string; bgBottom: string; badgeBg: string; badgeText: string; tagBg: string; tagText: string }
> = {
  agri_green: {
    bgTop: '#064e3b',
    bgBottom: '#14532d',
    badgeBg: '#facc15',
    badgeText: '#14532d',
    tagBg: '#fef08a',
    tagText: '#14532d',
  },
  ocop_gold: {
    bgTop: '#0284c7',
    bgBottom: '#0f172a',
    badgeBg: '#fde047',
    badgeText: '#7c2d12',
    tagBg: '#fffbeb',
    tagText: '#9a3412',
  },
  tech_blue: {
    bgTop: '#0f172a',
    bgBottom: '#1e3a8a',
    badgeBg: '#38bdf8',
    badgeText: '#0f172a',
    tagBg: '#e0f2fe',
    tagText: '#0c4a6e',
  },
};

export function buildBackdropSvg(
  cfg: V28BoothLiveConfig['backdropConfig'],
  ratio: '16:9' | '9:16' = '16:9'
): { svg: string; width: number; height: number } {
  const width = ratio === '9:16' ? 720 : 1280;
  const height = ratio === '9:16' ? 1280 : 720;
  const pal = THEME_PALETTES[cfg.templateStyle] || THEME_PALETTES.agri_green;

  const tags = (cfg.promoTags || []).slice(0, 4);
  const tagWidth = ratio === '9:16' ? 155 : 240;
  const tagGap = 16;
  const totalTagsW = tags.length * tagWidth + Math.max(0, tags.length - 1) * tagGap;
  const tagsStartX = Math.round((width - totalTagsW) / 2);
  const tagsY = ratio === '9:16' ? 190 : 126;

  const promoTagsSvg = tags
    .map((t, i) => {
      const x = tagsStartX + i * (tagWidth + tagGap);
      return `
        <g transform="translate(${x}, ${tagsY})">
          <rect width="${tagWidth}" height="56" rx="12" fill="${pal.tagBg}" stroke="${pal.badgeBg}" stroke-width="2" />
          <text x="${tagWidth / 2}" y="22" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="${pal.tagText}">${escapeXml(t.label.slice(0, 20))}</text>
          <text x="${tagWidth / 2}" y="44" text-anchor="middle" font-family="Arial, sans-serif" font-size="19" font-weight="800" fill="#dc2626">${escapeXml(t.price.slice(0, 14))}</text>
        </g>
      `;
    })
    .join('');

  // Keep middle ~48% clean so the live host / AI avatar never covers text
  const headerH = ratio === '9:16' ? 270 : 200;
  const footerY = ratio === '9:16' ? 1080 : 570;
  const footerH = height - footerY;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${pal.bgTop}" />
      <stop offset="100%" stop-color="${pal.bgBottom}" />
    </linearGradient>
    <radialGradient id="centerGlow" cx="50%" cy="52%" r="46%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.14" />
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
    </radialGradient>
  </defs>

  <rect width="${width}" height="${height}" fill="url(#bgGrad)" />
  <rect width="${width}" height="${height}" fill="url(#centerGlow)" />

  <!-- Top Header Band -->
  <rect x="0" y="0" width="${width}" height="${headerH}" fill="#000000" fill-opacity="0.22" />
  <rect x="${Math.round(width / 2 - 120)}" y="18" width="240" height="32" rx="16" fill="${pal.badgeBg}" />
  <text x="${Math.round(width / 2)}" y="39" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="800" fill="${pal.badgeText}">
    ${escapeXml((cfg.campaignTitle || 'MEGA LIVE · TRIỂN LÃM SỐ').slice(0, 36))}
  </text>
  <text x="${Math.round(width / 2)}" y="${ratio === '9:16' ? 105 : 95}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${ratio === '9:16' ? 34 : 42}" font-weight="900" fill="#ffffff">
    ${escapeXml((cfg.shopName || 'GIAN HÀNG TRIỂN LÃM').toUpperCase().slice(0, 32))}
  </text>
  ${
    cfg.scheduleText
      ? `<text x="${Math.round(width / 2)}" y="${ratio === '9:16' ? 142 : 118}" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="600" fill="#e2e8f0">${escapeXml(cfg.scheduleText.slice(0, 60))}</text>`
      : ''
  }
  ${promoTagsSvg}

  <!-- Bottom Footer Band -->
  <rect x="0" y="${footerY}" width="${width}" height="${footerH}" fill="#000000" fill-opacity="0.32" />
  <text x="36" y="${footerY + 46}" font-family="Arial, sans-serif" font-size="22" font-weight="800" fill="#ffffff">
    ${escapeXml((cfg.shopName || '').slice(0, 34))}
  </text>
  <text x="36" y="${footerY + 78}" font-family="Arial, sans-serif" font-size="16" font-weight="600" fill="#fde047">
    ${escapeXml(cfg.hotline ? `Hotline / Zalo: ${cfg.hotline}` : 'Đặt mua trực tiếp tại Triển lãm 3D')}
  </text>
  <text x="36" y="${footerY + 106}" font-family="Arial, sans-serif" font-size="14" fill="#cbd5e1">
    ${escapeXml(cfg.websiteText || '3dtrienlamso.mbws.vn')}
  </text>

  ${
    cfg.showQr
      ? `<g transform="translate(${width - 134}, ${footerY + 18})">
           <rect width="98" height="98" rx="10" fill="#ffffff" />
           <rect x="12" y="12" width="24" height="24" fill="#0f172a" />
           <rect x="62" y="12" width="24" height="24" fill="#0f172a" />
           <rect x="12" y="62" width="24" height="24" fill="#0f172a" />
           <rect x="44" y="44" width="14" height="14" fill="#0f172a" />
           <rect x="64" y="64" width="20" height="20" fill="#0f172a" />
           <text x="49" y="114" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" fill="#e2e8f0">Quét vào gian 3D</text>
         </g>`
      : ''
  }
</svg>`;

  return { svg, width, height };
}

export async function renderBackdropBuffer(
  cfg: V28BoothLiveConfig['backdropConfig'],
  options?: { ratio?: '16:9' | '9:16'; format?: 'webp' | 'png' }
): Promise<{ buffer: Buffer; mimeType: string; ext: 'webp' | 'png'; width: number; height: number; sha256: string }> {
  const ratio = options?.ratio === '9:16' ? '9:16' : '16:9';
  const format = options?.format === 'png' ? 'png' : 'webp';
  const { svg, width, height } = buildBackdropSvg(cfg, ratio);
  const pipeline = sharp(Buffer.from(svg, 'utf8'));
  const buffer =
    format === 'png'
      ? await pipeline.png({ compressionLevel: 8 }).toBuffer()
      : await pipeline.webp({ quality: 88 }).toBuffer();
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  return {
    buffer,
    mimeType: format === 'png' ? 'image/png' : 'image/webp',
    ext: format,
    width,
    height,
    sha256,
  };
}

export async function renderAndPersistBoothBackdrop(
  boothId: string,
  cfg: V28BoothLiveConfig['backdropConfig'],
  store: ProductImageStore
): Promise<{ imageUrl: string; filename: string; bytes: number; sha256: string }> {
  const rendered = await renderBackdropBuffer(cfg, { ratio: '16:9', format: 'webp' });
  const filename = `${rendered.sha256.slice(0, 16)}.webp`;
  await store.put({
    filename,
    mimeType: rendered.mimeType,
    bytes: rendered.buffer.length,
    data: rendered.buffer,
    sha256: rendered.sha256,
    sourceUrl: `backdrop://${boothId}`,
  });
  return {
    imageUrl: `/api/v28/product-images/${filename}`,
    filename,
    bytes: rendered.buffer.length,
    sha256: rendered.sha256,
  };
}
