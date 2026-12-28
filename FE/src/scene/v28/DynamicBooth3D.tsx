import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getCotabLocalizedPanelTexture } from './cotabLocalizedPanels';
const COTAB_ORIG_VI_PANELS = new Map<string, { map: THREE.Texture; flipY: boolean }>();
import { useFrame } from '@react-three/fiber';
import { Billboard } from '@react-three/drei';
import * as THREE from 'three';
import type HlsType from 'hls.js';
import type { V28BoothPlacementView, V28Product } from '../../services/v28Api';
import {
  cloneArchetypeShared,
  getCachedArchetypePrototype,
  getCachedCustomBoothGlb,
  getV28CustomBoothSpec,
  loadV28ArchetypePrototype,
  loadV28CustomBoothGlb,
} from './v28BoothAssets';
import {
  getV28BoothInstanceScale,
  getV28BoothSlotSpec,
  type V28ArchetypeSlotSpec,
} from './v28ProductSlotLayouts';
import { createArchitecturalProductDisplayTexture } from '../sceneTextures';
import { formatCurrency } from '../../components/ProductPanel';
import { API_BASE_URL } from '../../config/apiConfig';
import { getUiStrings, useUiLocale, type UiLocale } from '../../services/uiLocaleManager';
import type { V28NpcAnimState } from './DynamicBoothNpc3D';
import { buildBoothShareUrl } from '../../utils/boothSlug';

// Shared lightweight geometries & materials for V27.5-parity architectural product stands (UAT Fix 06: +8% card clarity)
const SLOT_STAND_BASE_GEOM = new THREE.BoxGeometry(1.14, 0.036, 0.38);
const SLOT_STAND_LED_TRIM_GEOM = new THREE.BoxGeometry(1.17, 0.012, 0.40);
const SLOT_STAND_STRUT_GEOM = new THREE.BoxGeometry(0.26, 0.50, 0.05);
const SLOT_CARD_FRAME_GEOM = new THREE.BoxGeometry(1.22, 1.48, 0.046);
const SLOT_CARD_BEZEL_GEOM = new THREE.BoxGeometry(1.26, 1.52, 0.03);
const SLOT_CARD_PLANE_GEOM = new THREE.PlaneGeometry(1.18, 1.43);

// Slim Wide Pill Ribbon Exhibition Signage (3.70 × 0.34m, exact 10.882:1 aspect matching 1480×136 canvas)
const SIGN_WIDTH = 3.7;
const SIGN_HEIGHT = 0.34;
const SIGN_CORNER_R = SIGN_HEIGHT / 2;

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw, hh);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + cr, -hh);
  shape.lineTo(hw - cr, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  shape.lineTo(hw, hh - cr);
  shape.quadraticCurveTo(hw, hh, hw - cr, hh);
  shape.lineTo(-hw + cr, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  shape.lineTo(-hw, -hh + cr);
  shape.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return shape;
}

const SIGN_BOARD_GEOM = new THREE.PlaneGeometry(SIGN_WIDTH, SIGN_HEIGHT);
const SIGN_BACK_GEOM = (() => {
  const pad = 0.022;
  const shape = createRoundedRectShape(SIGN_WIDTH + pad, SIGN_HEIGHT + pad, (SIGN_HEIGHT + pad) / 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geom.translate(0, 0, -0.009);
  return geom;
})();

const SIGN_FAV_SIZE = 0.34;
const SIGN_FAV_OFFSET_X = SIGN_WIDTH / 2 + SIGN_FAV_SIZE / 2 + 0.06;
const SIGN_SHARE_OFFSET_X = SIGN_FAV_OFFSET_X + SIGN_FAV_SIZE + 0.06;
const SIGN_FAV_PLANE_GEOM = new THREE.PlaneGeometry(SIGN_FAV_SIZE, SIGN_FAV_SIZE);
const SIGN_FAV_BACK_GEOM = (() => {
  const pad = 0.022;
  const shape = createRoundedRectShape(SIGN_FAV_SIZE + pad, SIGN_FAV_SIZE + pad, (SIGN_FAV_SIZE + pad) / 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 20,
  });
  geom.translate(0, 0, -0.009);
  return geom;
})();

const FOCUS_RING_GEOM = new THREE.RingGeometry(0.55, 0.72, 24);
const STANDEE_BASE_GEOM = new THREE.BoxGeometry(0.84, 0.055, 0.34);
const STANDEE_FRAME_GEOM = new THREE.BoxGeometry(0.74, 1.34, 0.04);
const STANDEE_SCREEN_GEOM = new THREE.PlaneGeometry(0.69, 1.26);
const STANDEE_BADGE_GEOM = new THREE.PlaneGeometry(0.32, 0.075);

const LIVE_TABLE_TOP_GEOM = new THREE.BoxGeometry(5.86, 0.08, 1.05);
const LIVE_TABLE_SKIRT_GEOM = new THREE.BoxGeometry(5.76, 0.68, 0.98);
const LIVE_TABLE_TRIM_GEOM = new THREE.BoxGeometry(5.80, 0.04, 1.00);
const LIVE_TABLE_RISER_GEOM = new THREE.BoxGeometry(2.06, 0.48, 0.28);
const LIVE_TABLE_RISER_TRIM_GEOM = new THREE.BoxGeometry(2.10, 0.028, 0.30);
const RED_CLOTH_MAT = new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.78, metalness: 0.04 });
const RED_CLOTH_TOP_MAT = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.72, metalness: 0.05 });
const GOLD_TRIM_MAT = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.35, metalness: 0.45 });

const BACKDROP_FRAME_GEOM = new THREE.BoxGeometry(6.0, 3.30, 0.05);

// Lightweight unit box geometry scaled dynamically to match each booth's exact floor & backdrop top
const BOOTH_UNIT_BOX_GEOM = new THREE.BoxGeometry(1, 1, 1);
const BOOTH_PILLAR_MAT = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.42, metalness: 0.18 });
const BOOTH_PILLAR_DARK_MAT = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5, metalness: 0.25 });
const BACKDROP_WALL_GEOM = new THREE.PlaneGeometry(5.96, 3.26);
const LIVE_TAG_GEOM = new THREE.PlaneGeometry(1.16, 0.34);

const TABLE_PRODUCT_OFFSETS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-2.48, 0.80, 0.16, 0.06],
  [-1.72, 0.80, 0.16, 0.03],
  [-0.96, 0.80, 0.16, 0],
  [0.96, 0.80, 0.16, 0],
  [1.72, 0.80, 0.16, -0.03],
  [2.48, 0.80, 0.16, -0.06],
];

// Way A: Stepped 2nd rear tier shelf flanking the MC (wide wings, zero overlap with front row)
const TABLE_REAR_TIER_OFFSETS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-2.14, 1.28, -0.32, 0.04],
  [-1.32, 1.28, -0.32, 0.02],
  [1.38, 1.28, -0.32, -0.02],
  [2.20, 1.28, -0.32, -0.04],
];

function resolveSceneAssetUrl(raw: string): string {
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) return raw;
  const base = API_BASE_URL.replace(/\/api$/, '');
  return `${base}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

function createLiveTagTexture(
  label: string,
  bgColor: string,
  isConfigured: boolean,
  isActivePlatform: boolean,
  iconKind?: 'ai' | 'facebook' | 'tiktok'
): THREE.CanvasTexture {
  const w = 340;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = isConfigured || isActivePlatform ? 1 : 0.78;
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(6, 6, w - 12, h - 12, 42);
    ctx.fill();

    ctx.lineWidth = isActivePlatform ? 6 : 3;
    ctx.strokeStyle = isActivePlatform ? '#fde047' : 'rgba(255,255,255,0.72)';
    ctx.stroke();

    // Draw crisp vector icon badge on the left when iconKind is provided
    if (iconKind) {
      const ix = 54;
      const iy = h / 2;
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      ctx.beginPath();
      ctx.arc(ix, iy, 22, 0, Math.PI * 2);
      ctx.fill();

      if (iconKind === 'facebook') {
        ctx.fillStyle = '#1877f2';
        ctx.font = '900 34px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('f', ix + 1, iy + 2);
      } else if (iconKind === 'tiktok') {
        // Draw TikTok-style music note with cyan/rose offset
        const drawNote = (ox: number, oy: number, color: string) => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(ix - 3 + ox, iy + 7 + oy, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillRect(ix + 1 + ox, iy - 12 + oy, 4, 20);
          ctx.beginPath();
          ctx.moveTo(ix + 1 + ox, iy - 12 + oy);
          ctx.quadraticCurveTo(ix + 11 + ox, iy - 10 + oy, ix + 12 + ox, iy - 3 + oy);
          ctx.lineTo(ix + 8 + ox, iy - 2 + oy);
          ctx.quadraticCurveTo(ix + 7 + ox, iy - 6 + oy, ix + 1 + ox, iy - 7 + oy);
          ctx.fill();
        };
        drawNote(-1.5, -1, '#25f4ee');
        drawNote(1.5, 1, '#fe2c55');
        drawNote(0, 0, '#0f172a');
      } else if (iconKind === 'ai') {
        // Draw 4-point AI sparkle star
        ctx.fillStyle = '#059669';
        ctx.beginPath();
        ctx.moveTo(ix, iy - 14);
        ctx.quadraticCurveTo(ix + 2, iy - 2, ix + 14, iy);
        ctx.quadraticCurveTo(ix + 2, iy + 2, ix, iy + 14);
        ctx.quadraticCurveTo(ix - 2, iy + 2, ix - 14, iy);
        ctx.quadraticCurveTo(ix - 2, iy - 2, ix, iy - 14);
        ctx.fill();
      }
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = iconKind ? 'left' : 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, iconKind ? 90 : w / 2, h / 2 + 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

function fitStandeeText(ctx: CanvasRenderingContext2D, raw: string, maxW: number): string {
  const cleaned = (raw || '').replace(/\s*[—-]\s*(Phiên|Live|Session)\s*$/i, '').trim();
  if (ctx.measureText(cleaned).width <= maxW) return cleaned;
  let out = cleaned;
  while (out.length > 6 && ctx.measureText(`${out}…`).width > maxW) {
    out = out.slice(0, -1).trimEnd();
  }
  return `${out}…`;
}

function createStandeeLiveTexture(
  shopName: string,
  livePlatform: string,
  liveStatus: string,
  liveTitle: string,
  locale: UiLocale = 'vi',
  boothId = '',
  logoUrl = ''
): THREE.CanvasTexture {
  const strings = getUiStrings(locale);
  // Render at 360×640 (2.25x lighter VRAM & canvas draw cost) while preserving 540×960 logical layout
  const w = 540;
  const h = 960;
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(360 / w, 640 / h);
    const isLive = liveStatus === 'live';
    const isTiktok = livePlatform === 'tiktok';
    const isFacebook = livePlatform === 'facebook';

    // Platform-specific rich brand gradient background
    const grad = ctx.createLinearGradient(0, 0, w, h);
    if (isTiktok) {
      grad.addColorStop(0, '#090a10');
      grad.addColorStop(0.5, '#131624');
      grad.addColorStop(1, '#07080d');
    } else if (isFacebook) {
      grad.addColorStop(0, '#0b2254');
      grad.addColorStop(0.52, '#1347a3');
      grad.addColorStop(1, '#0c2a69');
    } else {
      grad.addColorStop(0, isLive ? '#064e3b' : '#0f172a');
      grad.addColorStop(0.55, '#1e293b');
      grad.addColorStop(1, '#020617');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle ambient top glow
    const glow = ctx.createRadialGradient(w / 2, 220, 20, w / 2, 220, 290);
    if (isTiktok) {
      glow.addColorStop(0, 'rgba(254, 44, 85, 0.22)');
      glow.addColorStop(0.6, 'rgba(37, 244, 238, 0.08)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else if (isFacebook) {
      glow.addColorStop(0, 'rgba(96, 165, 250, 0.30)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      glow.addColorStop(0, 'rgba(16, 185, 129, 0.22)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, 520);

    // Sleek neon / brand perimeter frame
    if (isTiktok) {
      ctx.strokeStyle = '#25f4ee';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.roundRect(14, 14, w - 28, h - 28, 28);
      ctx.stroke();
      ctx.strokeStyle = '#fe2c55';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(22, 22, w - 44, h - 44, 22);
      ctx.stroke();
    } else if (isFacebook) {
      ctx.strokeStyle = 'rgba(191, 219, 254, 0.72)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.roundRect(14, 14, w - 28, h - 28, 28);
      ctx.stroke();
    } else {
      ctx.strokeStyle = isLive ? '#ef4444' : '#38bdf8';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.roundRect(14, 14, w - 28, h - 28, 28);
      ctx.stroke();
    }

    // Top LIVE / Offline status pill
    ctx.fillStyle = isLive ? '#dc2626' : isFacebook ? 'rgba(15, 23, 42, 0.62)' : 'rgba(51, 65, 85, 0.86)';
    ctx.beginPath();
    ctx.roundRect(72, 48, w - 144, 54, 27);
    ctx.fill();
    if (isLive) {
      ctx.fillStyle = '#fecaca';
      ctx.beginPath();
      ctx.arc(106, 75, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isLive ? strings.liveOnline : strings.liveOffline, w / 2, 76);

    // Vector Platform Icon Emblem
    const iconCx = w / 2;
    const iconCy = 186;
    ctx.save();
    if (isTiktok) {
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(iconCx, iconCy, 50, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 3;
      ctx.stroke();
      const drawNote = (ox: number, oy: number, color: string) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(iconCx - 11 + ox, iconCy + 16 + oy, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(iconCx - 1 + ox, iconCy - 26 + oy, 8, 42);
        ctx.beginPath();
        ctx.moveTo(iconCx - 1 + ox, iconCy - 26 + oy);
        ctx.quadraticCurveTo(iconCx + 22 + ox, iconCy - 22 + oy, iconCx + 24 + ox, iconCy - 7 + oy);
        ctx.lineTo(iconCx + 15 + ox, iconCy - 5 + oy);
        ctx.quadraticCurveTo(iconCx + 14 + ox, iconCy - 14 + oy, iconCx - 1 + ox, iconCy - 16 + oy);
        ctx.fill();
      };
      drawNote(-3, -2, '#25f4ee');
      drawNote(3, 2, '#fe2c55');
      drawNote(0, 0, '#ffffff');
    } else if (isFacebook) {
      ctx.fillStyle = '#1877f2';
      ctx.beginPath();
      ctx.arc(iconCx, iconCy, 50, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 72px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('f', iconCx + 3, iconCy + 6);
    } else {
      ctx.fillStyle = '#059669';
      ctx.beginPath();
      ctx.arc(iconCx, iconCy, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 32px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('AI', iconCx, iconCy + 2);
    }
    ctx.restore();

    // Platform label
    const platLabel = isFacebook
      ? 'FACEBOOK LIVE'
      : isTiktok
        ? 'TIKTOK LIVE STUDIO'
        : livePlatform === 'hls'
          ? 'HLS STREAM'
          : 'AI LIVE MC';
    ctx.fillStyle = isTiktok ? '#25f4ee' : isFacebook ? '#bfdbfe' : '#fbbf24';
    ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(platLabel, w / 2, 268);

    // Shop name (auto-scaled cleanly)
    ctx.fillStyle = '#ffffff';
    let shopFont = 40;
    const rawShop = (shopName || 'GIAN HÀNG').trim();
    ctx.font = `900 ${shopFont}px "Segoe UI", system-ui, sans-serif`;
    while (shopFont > 28 && ctx.measureText(rawShop).width > w - 84) {
      shopFont -= 2;
      ctx.font = `900 ${shopFont}px "Segoe UI", system-ui, sans-serif`;
    }
    ctx.fillText(fitStandeeText(ctx, rawShop, w - 84), w / 2, 336);

    // Clean subtitle (strips dangling "— Phiên")
    ctx.fillStyle = isFacebook ? '#dbeafe' : '#cbd5e1';
    ctx.font = '600 24px "Segoe UI", system-ui, sans-serif';
    const rawSub = liveTitle || (uiLocaleText(locale));
    ctx.fillText(fitStandeeText(ctx, rawSub, w - 92), w / 2, 392);

    // Brand Logo Showcase Card filling the middle space (real booth web logo when offline)
    const cardX = 112;
    const cardY = 446;
    const cardSize = w - cardX * 2;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardSize, cardSize, 26);
    ctx.fill();
    ctx.strokeStyle = isTiktok
      ? 'rgba(37, 244, 238, 0.45)'
      : isFacebook
        ? 'rgba(191, 219, 254, 0.55)'
        : 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 3;
    ctx.stroke();

    const drawLogoCard = (img: HTMLImageElement | null) => {
      const innerPad = 28;
      const lx = cardX + innerPad;
      const ly = cardY + innerPad;
      const ls = cardSize - innerPad * 2;

      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(lx, ly, ls, ls, 20);
      ctx.fill();
      ctx.clip();

      if (img) {
        const pad = 20;
        const maxW = ls - pad * 2;
        const maxH = ls - pad * 2;
        const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        let drawW = maxW;
        let drawH = maxH;
        if (aspect > 1) drawH = maxW / aspect;
        else drawW = maxH * aspect;
        ctx.drawImage(img, lx + (ls - drawW) / 2, ly + (ls - drawH) / 2, drawW, drawH);
      } else {
        // Fallback crisp monogram emblem when booth has no uploaded logo
        const bgGrad = ctx.createLinearGradient(lx, ly, lx + ls, ly + ls);
        bgGrad.addColorStop(0, isFacebook ? '#1d4ed8' : isTiktok ? '#111827' : '#0f766e');
        bgGrad.addColorStop(1, isFacebook ? '#0f2d6b' : isTiktok ? '#be123c' : '#134e4a');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(lx, ly, ls, ls);
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 84px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(computeBrandInitials(shopName || 'GE'), lx + ls / 2, ly + ls / 2 + 4);
      }
      ctx.restore();
    };

    drawLogoCard(null);

    // Caption below logo card
    ctx.fillStyle = isTiktok ? '#e2e8f0' : '#eff6ff';
    ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      locale === 'en' ? 'Tap to enter Live Room' : locale === 'zh' ? '点击进入直播间' : 'Nhấn để vào xem Live',
      w / 2,
      cardY + cardSize + 30
    );

    // Sharp CTA button
    const btnGrad = ctx.createLinearGradient(56, h - 134, w - 56, h - 46);
    if (isTiktok) {
      btnGrad.addColorStop(0, '#fe2c55');
      btnGrad.addColorStop(1, '#e11d48');
    } else if (isFacebook) {
      btnGrad.addColorStop(0, '#f59e0b');
      btnGrad.addColorStop(1, '#f97316');
    } else {
      btnGrad.addColorStop(0, '#f59e0b');
      btnGrad.addColorStop(1, '#d97706');
    }
    ctx.fillStyle = btnGrad;
    ctx.beginPath();
    ctx.roundRect(56, h - 132, w - 112, 82, 22);
    ctx.fill();
    ctx.fillStyle = isTiktok ? '#ffffff' : '#0f172a';
    ctx.font = '900 30px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(strings.enterLiveRoom, w / 2, h - 90);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 2;
    tex.needsUpdate = true;

    const standeeLogoUrl = '/logos/trienlamso-favicon.png';
    void loadSignLogoImage(standeeLogoUrl, standeeLogoUrl).then((img) => {
      if (!img) return;
      drawLogoCard(img);
      tex.needsUpdate = true;
    });
    return tex;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

function uiLocaleText(locale: UiLocale): string {
  if (locale === 'en') return 'Live product showcase & Q&A';
  if (locale === 'zh') return '实时商品展示与互动';
  return 'Xem sản phẩm & Tương tác trực tiếp';
}

const LiveStandeeScreen: React.FC<{
  boothId: string;
  platform: 'tiktok' | 'facebook';
  streamOrLinkUrl: string;
  fallbackTexture: THREE.Texture;
  fallbackKey: string;
  lodTier: 0 | 1 | 2;
}> = React.memo(({ boothId, platform, streamOrLinkUrl, fallbackTexture, fallbackKey, lodTier }) => {
  const [liveTex, setLiveTex] = useState<THREE.Texture | null>(null);
  const badgeTex = useMemo(
    () =>
      createLiveTagTexture(
        platform === 'tiktok' ? '● TIKTOK LIVE' : '● FB LIVE',
        platform === 'tiktok' ? '#fe2c55' : '#1877f2',
        true,
        true
      ),
    [platform]
  );

  useEffect(() => {
    return () => {
      badgeTex.dispose();
    };
  }, [badgeTex]);

  useEffect(() => {
    if (lodTier === 2 || !streamOrLinkUrl) {
      setLiveTex(null);
      return;
    }

    let cancelled = false;
    let videoEl: HTMLVideoElement | null = null;
    let hlsInst: HlsType | null = null;
    let createdTex: THREE.Texture | null = null;
    let pollTimer: number | null = null;
    let startedLive = false;

    const cleanupMedia = () => {
      if (hlsInst) {
        hlsInst.destroy();
        hlsInst = null;
      }
      if (videoEl) {
        videoEl.pause();
        videoEl.src = '';
        if (videoEl.parentNode) videoEl.parentNode.removeChild(videoEl);
        videoEl = null;
      }
      if (createdTex) {
        createdTex.dispose();
        createdTex = null;
      }
    };

    if (platform === 'tiktok') {
      const setupTikTok = async () => {
        if (startedLive || cancelled) return;
        try {
          const r = await fetch(
            `${API_BASE_URL}/api/v28/booths/${encodeURIComponent(boothId)}/tiktok-live/resolve`
          );
          if (!r.ok || cancelled) return;
          const data = (await r.json()) as { isLive?: boolean; proxyHlsUrl?: string | null };
          if (cancelled || !data.isLive || !data.proxyHlsUrl) return;
          startedLive = true;
          if (pollTimer !== null) {
            window.clearInterval(pollTimer);
            pollTimer = null;
          }
          const hlsSrc = resolveSceneAssetUrl(data.proxyHlsUrl);
          videoEl = document.createElement('video');
          videoEl.muted = true;
          videoEl.playsInline = true;
          videoEl.autoplay = true;
          videoEl.crossOrigin = 'anonymous';
          // Keep offscreen <video> inside viewport so Chromium/Brave actively decodes HLS frames
          videoEl.style.position = 'fixed';
          videoEl.style.left = '0px';
          videoEl.style.top = '0px';
          videoEl.style.width = '4px';
          videoEl.style.height = '4px';
          videoEl.style.opacity = '0.01';
          videoEl.style.zIndex = '-1';
          videoEl.style.pointerEvents = 'none';
          document.body.appendChild(videoEl);

          const tex = new THREE.VideoTexture(videoEl);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = false;
          createdTex = tex;

          const revealWhenReady = () => {
            if (!cancelled && createdTex) {
              setLiveTex(createdTex);
            }
          };
          videoEl.addEventListener('loadeddata', revealWhenReady, { once: true });
          videoEl.addEventListener('playing', revealWhenReady, { once: true });

          const { default: Hls } = await import('hls.js');
          if (cancelled || !videoEl) return;
          if (Hls.isSupported()) {
            hlsInst = new Hls({ enableWorker: true, lowLatencyMode: true });
            hlsInst.loadSource(hlsSrc);
            hlsInst.attachMedia(videoEl);
            hlsInst.on(Hls.Events.MANIFEST_PARSED, () => {
              videoEl?.play().catch(() => { });
            });
            hlsInst.on(Hls.Events.ERROR, (_ev, errData) => {
              if (errData?.fatal && !cancelled) {
                startedLive = false;
                setLiveTex(null);
                cleanupMedia();
              }
            });
          } else if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
            videoEl.src = hlsSrc;
            videoEl.play().catch(() => { });
          }
        } catch {
          // keep fallback canvas texture
        }
      };
      void setupTikTok();
      pollTimer = window.setInterval(() => {
        if (!startedLive && !cancelled) void setupTikTok();
      }, 15000);
    } else if (platform === 'facebook') {
      const setupFb = async () => {
        try {
          const r = await fetch(
            `${API_BASE_URL}/api/v28/booths/${encodeURIComponent(boothId)}/facebook-live/preview`
          );
          if (!r.ok || cancelled) return;
          const data = (await r.json()) as { proxyCoverUrl?: string | null };
          if (cancelled || !data.proxyCoverUrl) return;
          const loader = new THREE.TextureLoader();
          loader.setCrossOrigin('anonymous');
          loader.load(
            resolveSceneAssetUrl(data.proxyCoverUrl),
            (tex) => {
              if (cancelled) {
                tex.dispose();
                return;
              }
              tex.colorSpace = THREE.SRGBColorSpace;
              createdTex = tex;
              setLiveTex(tex);
            },
            undefined,
            () => { }
          );
        } catch {
          // keep fallback canvas texture
        }
      };
      void setupFb();
    }

    return () => {
      cancelled = true;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      cleanupMedia();
    };
  }, [boothId, platform, streamOrLinkUrl, lodTier]);

  const activeTex = liveTex || fallbackTexture;
  return (
    <>
      <mesh position={[0, 0.75, 0.028]} geometry={STANDEE_SCREEN_GEOM}>
        <meshBasicMaterial key={liveTex ? `${fallbackKey}-live` : fallbackKey} map={activeTex} toneMapped={false} />
      </mesh>
      {liveTex && (
        <mesh position={[-0.15, 1.31, 0.032]} geometry={STANDEE_BADGE_GEOM}>
          <meshBasicMaterial map={badgeTex} transparent alphaTest={0.05} toneMapped={false} />
        </mesh>
      )}
    </>
  );
});

function createDefaultBackdropTexture(
  shopName: string,
  boothName: string,
  accentColor: string
): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(0.5, 0.5);
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#042f2e');
    grad.addColorStop(0.55, '#064e3b');
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle accent bar at top & bottom
    ctx.fillStyle = accentColor || '#10b981';
    ctx.fillRect(0, 0, w, 10);
    ctx.fillRect(0, h - 10, w, 10);

    // Minimal Option 1 Studio Header: sleek single-line shop title + subtle inline kicker (no big orange pill, no duplicate subtitle)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = 'rgba(167, 243, 208, 0.82)';
    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('•  MEGA LIVE 3D  •', w / 2, 74);

    ctx.fillStyle = '#ffffff';
    const rawTitle = (shopName || boothName || 'GIAN HÀNG TRIỂN LÃM').toUpperCase().trim();
    const maxTitleW = w - 120;
    let titleFontSize = 28;
    ctx.font = `900 ${titleFontSize}px "Segoe UI", system-ui, sans-serif`;
    while (titleFontSize > 20 && ctx.measureText(rawTitle).width > maxTitleW) {
      titleFontSize -= 2;
      ctx.font = `900 ${titleFontSize}px "Segoe UI", system-ui, sans-serif`;
    }
    let fittedTitle = rawTitle;
    if (ctx.measureText(fittedTitle).width > maxTitleW) {
      while (fittedTitle.length > 10 && ctx.measureText(`${fittedTitle}…`).width > maxTitleW) {
        fittedTitle = fittedTitle.slice(0, -1).trimEnd();
      }
      fittedTitle = `${fittedTitle}…`;
    }
    ctx.fillText(fittedTitle, w / 2, 102);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

// Shared texture caches so 48 booths & 288 slots reuse decoded textures & CanvasTextures (0ms repeat zone entry)
const liveTagTexCache = new Map<string, THREE.CanvasTexture>();
function getCachedLiveTagTexture(
  label: string,
  color: string,
  enabled: boolean,
  active: boolean,
  iconKind?: 'ai' | 'facebook' | 'tiktok'
): THREE.CanvasTexture {
  const key = `${label}|${color}|${enabled ? 1 : 0}|${active ? 1 : 0}|${iconKind || ''}`;
  const hit = liveTagTexCache.get(key);
  if (hit) return hit;
  const tex = createLiveTagTexture(label, color, enabled, active, iconKind);
  liveTagTexCache.set(key, tex);
  return tex;
}

const rawProductTexCache = new Map<string, { tex: THREE.Texture; isCutout: boolean }>();
const rawProductTexInflight = new Map<string, Promise<{ tex: THREE.Texture; isCutout: boolean } | null>>();
function loadSharedRawProductTexture(url: string): Promise<{ tex: THREE.Texture; isCutout: boolean } | null> {
  const hit = rawProductTexCache.get(url);
  if (hit) return Promise.resolve(hit);
  const pending = rawProductTexInflight.get(url);
  if (pending) return pending;
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  const p = new Promise<{ tex: THREE.Texture; isCutout: boolean } | null>((resolve) => {
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapNearestFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        const entry = { tex, isCutout: hasTransparentCutoutAlpha(tex) };
        rawProductTexCache.set(url, entry);
        rawProductTexInflight.delete(url);
        resolve(entry);
      },
      undefined,
      () => {
        rawProductTexInflight.delete(url);
        resolve(null);
      }
    );
  });
  rawProductTexInflight.set(url, p);
  return p;
}

const tabletopPriceTexCache = new Map<string, THREE.CanvasTexture>();
function getCachedTabletopPriceTexture(priceText: string, brandColor: string): THREE.CanvasTexture {
  const key = `${priceText}|${brandColor}`;
  const hit = tabletopPriceTexCache.get(key);
  if (hit) return hit;
  const tex = createTabletopPriceTexture(priceText, brandColor);
  tabletopPriceTexCache.set(key, tex);
  return tex;
}

const BackdropWallWithTags: React.FC<{
  booth: V28BoothPlacementView;
  backdropImageUrl: string;
  activePlatform: string;
  hasTiktok: boolean;
  hasFacebook: boolean;
  isEmptyBooth?: boolean;
  onSelectPlatform: (platform: 'ai_247' | 'facebook' | 'tiktok') => void;
}> = React.memo(({ booth, backdropImageUrl, activePlatform, hasTiktok, hasFacebook, isEmptyBooth = false, onSelectPlatform }) => {
  const [bgTex, setBgTex] = useState<THREE.Texture | null>(null);
  const defaultBgKey = `default-bg-v2::${booth.boothId}::${booth.companyName}::${booth.boothName}::${booth.color}`;
  const defaultBgTex = useMemo(
    () =>
      getCachedSignTexture(defaultBgKey, () =>
        createDefaultBackdropTexture(
          booth.companyName || booth.boothName,
          booth.boothName,
          booth.color
        )
      ),
    [defaultBgKey, booth.companyName, booth.boothName, booth.color]
  );

  useEffect(() => {
    retainSignTexture(defaultBgKey);
    return () => {
      releaseSignTexture(defaultBgKey);
    };
  }, [defaultBgKey]);

  useEffect(() => {
    if (!backdropImageUrl) {
      setBgTex(null);
      return;
    }
    let cancelled = false;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      resolveSceneAssetUrl(backdropImageUrl),
      (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        setBgTex(tex);
      },
      undefined,
      () => {
        if (!cancelled) setBgTex(null);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [backdropImageUrl]);

  const aiTagTex = useMemo(
    () => getCachedLiveTagTexture('AI Live', '#059669', true, activePlatform === 'ai_247', 'ai'),
    [activePlatform]
  );
  const fbTagTex = useMemo(
    () => getCachedLiveTagTexture('FB Live', '#1877f2', hasFacebook, activePlatform === 'facebook', 'facebook'),
    [hasFacebook, activePlatform]
  );
  const ttTagTex = useMemo(
    () => getCachedLiveTagTexture('TikTok Live', '#fe2c55', hasTiktok, activePlatform === 'tiktok', 'tiktok'),
    [hasTiktok, activePlatform]
  );

  return (
    <group position={[0, 1.66, -1.68]}>
      <mesh geometry={BACKDROP_FRAME_GEOM} material={STAND_BASE_MAT} />
      <mesh position={[0, 0, 0.028]} geometry={BACKDROP_WALL_GEOM}>
        <meshBasicMaterial
          key={bgTex ? backdropImageUrl : defaultBgKey}
          map={bgTex || defaultBgTex}
          color={isEmptyBooth ? '#475569' : '#ffffff'}
          toneMapped={false}
        />
      </mesh>
      {/* 3 Compact Interactive Live Tags tucked neatly high on backdrop */}
      <group position={[0, 1.40, 0.04]} scale={[0.64, 0.64, 1]}>
        <mesh
          position={[-1.24, 0, 0]}
          geometry={LIVE_TAG_GEOM}
          onClick={(e) => {
            e.stopPropagation();
            onSelectPlatform('ai_247');
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'auto';
          }}
        >
          <meshBasicMaterial map={aiTagTex} transparent alphaTest={0.05} toneMapped={false} />
        </mesh>
        <mesh
          position={[0, 0, 0]}
          geometry={LIVE_TAG_GEOM}
          onClick={(e) => {
            e.stopPropagation();
            onSelectPlatform('facebook');
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'auto';
          }}
        >
          <meshBasicMaterial map={fbTagTex} transparent alphaTest={0.05} toneMapped={false} />
        </mesh>
        <mesh
          position={[1.24, 0, 0]}
          geometry={LIVE_TAG_GEOM}
          onClick={(e) => {
            e.stopPropagation();
            onSelectPlatform('tiktok');
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'auto';
          }}
        >
          <meshBasicMaterial map={ttTagTex} transparent alphaTest={0.05} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
});

const STAND_BASE_MAT = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.38, metalness: 0.28 });
const STAND_STRUT_MAT = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.35 });
const SIGN_BACK_MAT = new THREE.MeshStandardMaterial({
  color: '#1e3a52',
  emissive: '#0e7490',
  emissiveIntensity: 0.14,
  roughness: 0.28,
  metalness: 0.56,
});
const SIGN_FAV_BACK_ACTIVE_MAT = new THREE.MeshStandardMaterial({
  color: '#881337',
  emissive: '#e11d48',
  emissiveIntensity: 0.32,
  roughness: 0.26,
  metalness: 0.45,
});
const HOVER_GOLD_MAT = new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.25, metalness: 0.65 });
const HOVER_TRIM_MAT = new THREE.MeshBasicMaterial({ color: '#fbbf24' });

const HIGHLIGHT_OUTLINE_GEOM = new THREE.BoxGeometry(1.32, 1.58, 0.022);
const HIGHLIGHT_OUTLINE_MAT = new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.95 });
const HIGHLIGHT_TAG_GEOM = new THREE.PlaneGeometry(1.06, 0.26);

const MAX_PRODUCT_CARD_TEX_CACHE = 128;
interface RefCountedCanvasTex {
  tex: THREE.CanvasTexture;
  refs: number;
}
const productCardTexCache = new Map<string, RefCountedCanvasTex>();

function evictOldestUnreferenced(cache: Map<string, RefCountedCanvasTex>, maxEntries: number): void {
  if (cache.size <= maxEntries) return;
  for (const [k, entry] of cache.entries()) {
    if (cache.size <= maxEntries) break;
    if (entry.refs <= 0) {
      cache.delete(k);
      entry.tex.dispose();
    }
  }
}

function getCachedProductCardTexture(key: string, createFn: () => THREE.CanvasTexture): THREE.CanvasTexture {
  const hit = productCardTexCache.get(key);
  if (hit) {
    productCardTexCache.delete(key);
    productCardTexCache.set(key, hit);
    return hit.tex;
  }
  const tex = createFn();
  productCardTexCache.set(key, { tex, refs: 0 });
  evictOldestUnreferenced(productCardTexCache, MAX_PRODUCT_CARD_TEX_CACHE);
  return tex;
}

function retainProductCardTexture(key: string): void {
  const entry = productCardTexCache.get(key);
  if (entry) entry.refs++;
}

function releaseProductCardTexture(key: string): void {
  const entry = productCardTexCache.get(key);
  if (!entry) return;
  entry.refs = Math.max(0, entry.refs - 1);
  evictOldestUnreferenced(productCardTexCache, MAX_PRODUCT_CARD_TEX_CACHE);
}

const MAX_SIGN_TEX_CACHE = 128;
const signTexCache = new Map<string, RefCountedCanvasTex>();

function getCachedSignTexture(key: string, createFn: () => THREE.CanvasTexture): THREE.CanvasTexture {
  const hit = signTexCache.get(key);
  if (hit) {
    signTexCache.delete(key);
    signTexCache.set(key, hit);
    return hit.tex;
  }
  const tex = createFn();
  signTexCache.set(key, { tex, refs: 0 });
  evictOldestUnreferenced(signTexCache, MAX_SIGN_TEX_CACHE);
  return tex;
}

function retainSignTexture(key: string): void {
  const entry = signTexCache.get(key);
  if (entry) entry.refs++;
}

function releaseSignTexture(key: string): void {
  const entry = signTexCache.get(key);
  if (!entry) return;
  entry.refs = Math.max(0, entry.refs - 1);
  evictOldestUnreferenced(signTexCache, MAX_SIGN_TEX_CACHE);
}

const sharedSlotAccentMatCache = new Map<string, THREE.MeshStandardMaterial>();
function getSharedSlotAccentMaterial(color: string): THREE.MeshStandardMaterial {
  const key = (color || '#0ea5e9').toLowerCase();
  const existing = sharedSlotAccentMatCache.get(key);
  if (existing) return existing;
  const mat = new THREE.MeshStandardMaterial({ color: key, roughness: 0.36, metalness: 0.22 });
  sharedSlotAccentMatCache.set(key, mat);
  return mat;
}

let cachedWarmupTex: THREE.DataTexture | null = null;
export function createBoothMaterialWarmupGroup(): THREE.Group {
  if (!cachedWarmupTex) {
    cachedWarmupTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
    cachedWarmupTex.needsUpdate = true;
  }
  const group = new THREE.Group();
  group.add(new THREE.Mesh(SLOT_STAND_BASE_GEOM, getSharedSlotAccentMaterial('#0ea5e9')));
  group.add(new THREE.Mesh(SLOT_CARD_FRAME_GEOM, HIGHLIGHT_OUTLINE_MAT));
  const m1 = new THREE.MeshBasicMaterial({ map: cachedWarmupTex, toneMapped: false });
  m1.userData.__v28WarmupTempMat = true;
  const m2 = new THREE.MeshBasicMaterial({ map: cachedWarmupTex, transparent: true, alphaTest: 0.05, toneMapped: false });
  m2.userData.__v28WarmupTempMat = true;
  group.add(new THREE.Mesh(SLOT_CARD_PLANE_GEOM, m1));
  group.add(new THREE.Mesh(SLOT_CARD_PLANE_GEOM, m2));
  return group;
}

export function disposeBoothMaterialWarmupGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    const mat = (obj as THREE.Mesh).material as THREE.Material | undefined;
    if (mat && mat.userData?.__v28WarmupTempMat) {
      mat.dispose();
    }
  });
  group.clear();
}

export function getBoothTexCacheStats(): {
  productCards: number;
  productCardRefs: number;
  signs: number;
  signRefs: number;
} {
  let productCardRefs = 0;
  for (const e of productCardTexCache.values()) productCardRefs += e.refs;
  let signRefs = 0;
  for (const e of signTexCache.values()) signRefs += e.refs;
  return {
    productCards: productCardTexCache.size,
    productCardRefs,
    signs: signTexCache.size,
    signRefs,
  };
}

const signFavTextureCache = new Map<string, THREE.CanvasTexture>();
function getSignFavoriteTexture(isFavorite: boolean, hovered: boolean): THREE.CanvasTexture {
  const key = `${isFavorite ? '1' : '0'}_${hovered ? '1' : '0'}`;
  const existing = signFavTextureCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const radius = w / 2 - 5;
    ctx.clearRect(0, 0, w, h);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();

    const bg = ctx.createLinearGradient(0, 0, w, h);
    if (isFavorite) {
      bg.addColorStop(0, hovered ? '#f43f5e' : '#e11d48');
      bg.addColorStop(1, hovered ? '#be123c' : '#9f1239');
    } else {
      bg.addColorStop(0, hovered ? '#1e3a5f' : '#0f172a');
      bg.addColorStop(1, hovered ? '#164e63' : '#0f2942');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, radius - 1, 0, Math.PI * 2);
    ctx.strokeStyle = isFavorite
      ? 'rgba(255, 228, 230, 0.85)'
      : hovered
        ? 'rgba(251, 113, 133, 0.85)'
        : 'rgba(45, 212, 191, 0.65)';
    ctx.lineWidth = 4.5;
    ctx.stroke();

    // Draw crisp sleek vector heart centered in circular badge
    ctx.save();
    ctx.translate(cx, cy + 4);
    const s = 2.65;
    ctx.beginPath();
    ctx.moveTo(0, 14 * s);
    ctx.bezierCurveTo(-18 * s, 2 * s, -22 * s, -12 * s, -10 * s, -16 * s);
    ctx.bezierCurveTo(-4 * s, -18 * s, 0, -13 * s, 0, -9 * s);
    ctx.bezierCurveTo(0, -13 * s, 4 * s, -18 * s, 10 * s, -16 * s);
    ctx.bezierCurveTo(22 * s, -12 * s, 18 * s, 2 * s, 0, 14 * s);
    ctx.closePath();

    if (isFavorite) {
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(255, 255, 255, 0.4)';
      ctx.shadowBlur = 10;
      ctx.fill();
    } else {
      ctx.strokeStyle = hovered ? '#fda4af' : '#e2e8f0';
      ctx.lineWidth = 7.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  signFavTextureCache.set(key, tex);
  return tex;
}

const signShareTextureCache = new Map<string, THREE.CanvasTexture>();
function getSignShareTexture(copied: boolean, hovered: boolean): THREE.CanvasTexture {
  const key = `${copied ? 1 : 0}_${hovered ? 1 : 0}`;
  const hit = signShareTextureCache.get(key);
  if (hit) return hit;

  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const radius = w / 2 - 5;
    ctx.clearRect(0, 0, w, h);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();

    const bg = ctx.createLinearGradient(0, 0, w, h);
    if (copied) {
      bg.addColorStop(0, '#10b981');
      bg.addColorStop(1, '#047857');
    } else {
      bg.addColorStop(0, hovered ? '#0369a1' : '#0f172a');
      bg.addColorStop(1, hovered ? '#0284c7' : '#0f2942');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, radius - 1, 0, Math.PI * 2);
    ctx.strokeStyle = copied
      ? 'rgba(209, 250, 229, 0.9)'
      : hovered
        ? 'rgba(125, 211, 252, 0.95)'
        : 'rgba(45, 212, 191, 0.65)';
    ctx.lineWidth = 4.5;
    ctx.stroke();

    ctx.save();
    ctx.strokeStyle = '#f8fafc';
    ctx.fillStyle = '#f8fafc';
    ctx.lineWidth = 8.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (copied) {
      // Crisp checkmark when link copied
      ctx.beginPath();
      ctx.moveTo(cx - 26, cy + 2);
      ctx.lineTo(cx - 7, cy + 21);
      ctx.lineTo(cx + 28, cy - 18);
      ctx.stroke();
    } else {
      // Crisp 3-node share icon
      const lx = cx - 22;
      const ly = cy;
      const rx = cx + 22;
      const ty = cy - 22;
      const by = cy + 22;

      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(rx, ty);
      ctx.moveTo(lx, ly);
      ctx.lineTo(rx, by);
      ctx.stroke();

      for (const [px, py] of [
        [lx, ly],
        [rx, ty],
        [rx, by],
      ]) {
        ctx.beginPath();
        ctx.arc(px, py, 11, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  signShareTextureCache.set(key, tex);
  return tex;
}

const highlightTagTexCache = new Map<string, THREE.CanvasTexture>();
const stockedBeaconTexCache = new Map<string, THREE.CanvasTexture>();
function getStockedBeaconTexture(locale: UiLocale = 'vi'): THREE.CanvasTexture {
  const hit = stockedBeaconTexCache.get(locale);
  if (hit) return hit;

  const canvas = document.createElement('canvas');
  canvas.width = 420;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;
    const r = h / 2 - 4;
    ctx.clearRect(0, 0, w, h);

    // Emerald glow pill
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#10b981');
    grad.addColorStop(1, '#047857');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(6, 6, w - 12, h - 12, r);
    ctx.fill();

    ctx.strokeStyle = '#d1fae5';
    ctx.lineWidth = 6;
    ctx.stroke();

    const text = locale === 'en' ? '● IN STOCK' : locale === 'zh' ? '● 有货' : '● CÓ HÀNG';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px "Segoe UI", system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 8;
    ctx.fillText(text, w / 2, h / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  stockedBeaconTexCache.set(locale, tex);
  return tex;
}
function getHighlightTagTexture(locale: UiLocale = 'vi'): THREE.CanvasTexture {
  const strings = getUiStrings(locale);
  const hit = highlightTagTexCache.get(locale);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 76;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const x = 6, y = 8, w = canvas.width - 12, h = canvas.height - 16, r = 28;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#facc15';
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.font = '700 24px Inter, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(strings.featuringBadge, canvas.width / 2, y + h / 2 + 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  highlightTagTexCache.set(locale, tex);
  return tex;
}

// UAT Fix 05: Per-archetype lowered signY (-0.22..-0.33 world units) so rounded signage clears Focus HUD cleanly
// and harmonizes with arched/portal roofs without blocking entrances, products, or NPCs.
const ARCHETYPE_SIGN_THEME: Record<string, { bgTop: string; bgBottom: string; trim: string; signY: number }> = {
  signature_ring: { bgTop: '#0b192c', bgBottom: '#0f2942', trim: '#2dd4bf', signY: 3.28 },
  organic_flow: { bgTop: '#0b1e2d', bgBottom: '#0f2e3a', trim: '#2dd4bf', signY: 3.28 },
  grand_portal: { bgTop: '#0c1a33', bgBottom: '#102844', trim: '#38bdf8', signY: 3.28 },
  wave_pavilion: { bgTop: '#0a1f30', bgBottom: '#0d3145', trim: '#22d3ee', signY: 3.52 },
  gallery_arch: { bgTop: '#0e1b34', bgBottom: '#122945', trim: '#2dd4bf', signY: 3.36 },
  dynamic_frame: { bgTop: '#0d1b2e', bgBottom: '#12263d', trim: '#38bdf8', signY: 3.26 },
};

function computeBrandInitials(name: string): string {
  const words = (name || 'GE').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
  }
  return (words[0] || 'GE').slice(0, 2).toUpperCase();
}

function wrapSignText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['GIAN HÀNG TRIỂN LÃM'];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let trimmed = rest;
        while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
          trimmed = trimmed.slice(0, -1).trimEnd();
        }
        lines.push(trimmed === rest ? trimmed : `${trimmed}…`);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

const signLogoImageCache = new Map<string, Promise<HTMLImageElement | null>>();

function resolveSignLogoFetchUrl(boothId: string, rawLogoUrl?: string): string {
  const trimmed = typeof rawLogoUrl === 'string' ? rawLogoUrl.trim() : '';
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return `${API_BASE_URL}/api/v28/booths/${encodeURIComponent(boothId)}/logo`;
  }
  if (trimmed.startsWith('/api/') && API_BASE_URL) {
    return `${API_BASE_URL}${trimmed}`;
  }
  return trimmed;
}

function loadSignLogoImage(rawLogoUrl: string, fetchUrl: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined' || !fetchUrl) return Promise.resolve(null);
  const cacheKey = rawLogoUrl.trim();
  const existing = signLogoImageCache.get(cacheKey);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
    img.onerror = () => resolve(null);
    img.src = fetchUrl;
  });
  signLogoImageCache.set(cacheKey, promise);
  return promise;
}

function drawSignEmblemLogo(ctx: CanvasRenderingContext2D, img: HTMLImageElement): void {
  const boxX = 24;
  const boxY = 22;
  const boxW = 92;
  const boxH = 92;
  const boxR = 22;
  const pad = 8;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, boxR);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.clip();

  const innerW = boxW - pad * 2;
  const innerH = boxH - pad * 2;
  const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  let drawW = innerW;
  let drawH = innerH;
  if (imgAspect > 1) {
    drawH = innerW / imgAspect;
  } else {
    drawW = innerH * imgAspect;
  }
  const drawX = boxX + (boxW - drawW) / 2;
  const drawY = boxY + (boxH - drawH) / 2;
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  ctx.restore();

  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, boxR);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function createBoothSignTexture(
  boothId: string,
  boothNumber: number,
  boothName: string,
  companyName: string,
  zoneCode: string,
  brandColor: string,
  archetypeId: string,
  isVisited = false,
  logoUrl = '',
  locale = 'vi',
  productCount = 0
): THREE.CanvasTexture {
  // Exact 10.882:1 aspect ratio matching 3.70 × 0.34m wide ultra-slim pill ribbon (0% distortion on logo or text!)
  const canvas = document.createElement('canvas');
  canvas.width = 1480;
  canvas.height = 136;
  const ctx = canvas.getContext('2d')!;
  const theme = ARCHETYPE_SIGN_THEME[archetypeId] || ARCHETYPE_SIGN_THEME.signature_ring;
  const accent = brandColor || theme.trim;
  const w = canvas.width;
  const h = canvas.height;
  const radius = h / 2 - 2; // true pill radius matching SIGN_CORNER_R = SIGN_HEIGHT / 2

  ctx.clearRect(0, 0, w, h);

  // Clip & paint sleek deep-navy pill ribbon backdrop
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(2, 2, w - 4, h - 4, radius);
  ctx.clip();

  const bg = ctx.createLinearGradient(0, 0, w, h);
  if (productCount === 0) {
    bg.addColorStop(0, '#1e293b');
    bg.addColorStop(0.55, '#1e293b');
    bg.addColorStop(1, '#0f172a');
  } else {
    bg.addColorStop(0, theme.bgTop);
    bg.addColorStop(0.55, '#0f253a');
    bg.addColorStop(1, theme.bgBottom);
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle top ambient sheen
  const sheen = ctx.createLinearGradient(0, 0, 0, h * 0.52);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h * 0.52);
  ctx.restore();

  // Slim crisp perimeter border (brighter emerald/teal when stocked, muted slate when empty)
  ctx.beginPath();
  ctx.roundRect(3, 3, w - 6, h - 6, radius - 1);
  ctx.strokeStyle =
    productCount === 0
      ? 'rgba(148, 163, 184, 0.42)'
      : isVisited
        ? 'rgba(52, 211, 153, 0.85)'
        : 'rgba(45, 212, 191, 0.72)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Left Compact Brand Emblem / Monogram Square (replaced automatically by web logo when available)
  const displayBrand =
    boothId === 'v28-46a2b5-b022'
      ? locale === 'en'
        ? 'Tropical Agriculture Business Club (COTAB)'
        : locale === 'zh'
          ? '越南热带农业企业俱乐部 (COTAB)'
          : 'CLB Doanh nghiệp Nông nghiệp Nhiệt đới (COTAB)'
      : (companyName || boothName || `Gian #${boothNumber}`).trim();
  const initials = computeBrandInitials(displayBrand);
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.roundRect(24, 22, 92, 92, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 38px "Segoe UI", system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials, 70, 69);

  // Single-row compact metadata pills on the right: [#1] [KHU A] [✓]
  const pillH = 44;
  const pillY = (h - pillH) / 2;
  const pillR = pillH / 2;
  let rightCursor = w - 24;

  if (false && isVisited) {
    const checkR = 22;
    const checkCx = rightCursor - checkR;
    const checkCy = h / 2;
    const checkGrad = ctx.createLinearGradient(checkCx - checkR, checkCy - checkR, checkCx + checkR, checkCy + checkR);
    checkGrad.addColorStop(0, '#059669');
    checkGrad.addColorStop(1, '#10b981');
    ctx.fillStyle = checkGrad;
    ctx.beginPath();
    ctx.arc(checkCx, checkCy, checkR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(167, 243, 208, 0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 26px "Segoe UI", system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✓', checkCx, checkCy + 1);
    rightCursor -= checkR * 2 + 12;
  }

  // Unified clean sign bar for ALL booths: large bold booth code pill (A-5, D-22...) + inner room for ♡ and 🔗
  rightCursor -= 236;
  const compactLabel = `${zoneCode}-${boothNumber}`;
  const bigPillH = 56;
  const bigPillY = (h - bigPillH) / 2;
  const bigPillR = bigPillH / 2;
  ctx.font = '900 32px "Segoe UI", system-ui, -apple-system, sans-serif';
  const compactW = Math.max(122, Math.ceil(ctx.measureText(compactLabel).width) + 38);
  const compactX = rightCursor - compactW;
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.roundRect(compactX, bigPillY, compactW, bigPillH, bigPillR);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(compactLabel, compactX + compactW / 2, bigPillY + bigPillH / 2 + 1);
  rightCursor = compactX - 20;


  // Primary Enterprise Name — Single-Row Auto-Fitted Typography
  const textX = 136;
  const maxTextW = Math.max(180, rightCursor - textX);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(2, 6, 23, 0.45)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;

  let fontSize = 54;
  ctx.font = `800 ${fontSize}px "Segoe UI", system-ui, -apple-system, sans-serif`;
  while (fontSize > 32 && ctx.measureText(displayBrand).width > maxTextW) {
    fontSize -= 2;
    ctx.font = `800 ${fontSize}px "Segoe UI", system-ui, -apple-system, sans-serif`;
  }
  let fittedText = displayBrand;
  if (ctx.measureText(fittedText).width > maxTextW) {
    while (fittedText.length > 3 && ctx.measureText(`${fittedText}…`).width > maxTextW) {
      fittedText = fittedText.slice(0, -1).trimEnd();
    }
    fittedText = `${fittedText}…`;
  }
  ctx.fillText(fittedText, textX, h / 2 + 1);
  ctx.shadowBlur = 0;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const fetchUrl = resolveSignLogoFetchUrl(boothId, logoUrl);
  if (fetchUrl && logoUrl.trim()) {
    void loadSignLogoImage(logoUrl, fetchUrl).then((img) => {
      if (!img) return;
      drawSignEmblemLogo(ctx, img);
      tex.needsUpdate = true;
    });
  }

  return tex;
}

interface ProductDisplaySlotProps {
  spec: V28ArchetypeSlotSpec;
  product: V28Product | null;
  slotId: string;
  brandColor: string;
  isHighlighted?: boolean;
  tabletopOnly?: boolean;
  onSelect: (product: V28Product, slotId: string) => void;
}

const HighlightPulseDriver: React.FC<{ targetRef: React.RefObject<THREE.Group | null> }> = ({ targetRef }) => {
  useFrame(({ clock }) => {
    const grp = targetRef.current;
    if (!grp) return;
    const pulse = 1 + Math.sin(clock.getElapsedTime() * 4.5) * 0.025;
    grp.scale.set(pulse, pulse, pulse);
  });
  useEffect(() => {
    const grp = targetRef.current;
    return () => {
      if (grp) grp.scale.set(1, 1, 1);
    };
  }, [targetRef]);
  return null;
};

const TABLETOP_IMG_GEOM = new THREE.PlaneGeometry(0.92, 0.92);
const TABLETOP_PEDESTAL_DISC_GEOM = new THREE.CylinderGeometry(0.40, 0.44, 0.036, 24);
const TABLETOP_PEDESTAL_RIM_GEOM = new THREE.CylinderGeometry(0.415, 0.415, 0.012, 24);
const TABLETOP_PEDESTAL_DISC_MAT = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.35 });
const TABLETOP_PEDESTAL_RIM_MAT = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.25, metalness: 0.72 });

let cachedTabletopProductAlphaTex: THREE.CanvasTexture | null = null;
function getTabletopProductAlphaTexture(): THREE.CanvasTexture {
  if (cachedTabletopProductAlphaTex) return cachedTabletopProductAlphaTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);
    const cx = size / 2;
    const cy = size * 0.52;
    const r = size * 0.46;
    const grad = ctx.createRadialGradient(cx, cy, r * 0.62, cx, cy, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.76, '#ffffff');
    grad.addColorStop(0.92, '#777777');
    grad.addColorStop(1, '#000000');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  cachedTabletopProductAlphaTex = tex;
  return tex;
}

/** Checks if a loaded product image already has transparent cutout corners (e.g. background-removed PNG). */
function hasTransparentCutoutAlpha(tex: THREE.Texture): boolean {
  const img = tex.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined;
  if (!img) return false;
  try {
    const sample = 24;
    const c = document.createElement('canvas');
    c.width = sample;
    c.height = sample;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return false;
    ctx.drawImage(img as CanvasImageSource, 0, 0, sample, sample);
    const coords = [
      [1, 1],
      [sample - 2, 1],
      [1, sample - 2],
      [sample - 2, sample - 2],
    ];
    let transparentCount = 0;
    for (const [x, y] of coords) {
      const data = ctx.getImageData(x, y, 1, 1).data;
      if (data[3] < 200) transparentCount++;
    }
    return transparentCount >= 2;
  } catch {
    // Tainted cross-origin image -> keep rounded mask safely
    return false;
  }
}
const TABLETOP_PRICE_GEOM = new THREE.PlaneGeometry(1.06, 0.25);

function createTabletopPriceTexture(priceText: string, accentColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.beginPath();
    ctx.roundRect(4, 4, 248, 56, 20);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = accentColor || '#f59e0b';
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(priceText.slice(0, 18), 128, 33);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

const ProductDisplaySlot: React.FC<ProductDisplaySlotProps> = React.memo(
  ({ spec, product, slotId, brandColor, isHighlighted = false, tabletopOnly = false, onSelect }) => {
    const [hovered, setHovered] = useState(false);
    const pulseGroupRef = useRef<THREE.Group>(null);
    const [rawProductImgTex, setRawProductImgTex] = useState<THREE.Texture | null>(null);
    const [rawImgIsCutout, setRawImgIsCutout] = useState(false);
    const tabletopAlphaTex = useMemo(() => getTabletopProductAlphaTexture(), []);

    const rawImgUrl = product?.images?.[0] ? resolveSceneAssetUrl(product.images[0]) : '';
    useEffect(() => {
      if (!tabletopOnly || !rawImgUrl) {
        setRawProductImgTex(null);
        setRawImgIsCutout(false);
        return;
      }
      const cached = rawProductTexCache.get(rawImgUrl);
      if (cached) {
        setRawImgIsCutout(cached.isCutout);
        setRawProductImgTex(cached.tex);
        return;
      }
      let cancelled = false;
      void loadSharedRawProductTexture(rawImgUrl).then((entry) => {
        if (cancelled) return;
        if (!entry) {
          setRawProductImgTex(null);
          setRawImgIsCutout(false);
          return;
        }
        setRawImgIsCutout(entry.isCutout);
        setRawProductImgTex(entry.tex);
      });
      return () => {
        cancelled = true;
      };
    }, [tabletopOnly, rawImgUrl]);

    const tabletopPriceTex = useMemo(() => {
      if (!tabletopOnly || !product) return null;
      const priceText =
        product.price > 0 ? formatCurrency(product.price, product.currency || 'VND') : 'Liên hệ';
      return getCachedTabletopPriceTexture(priceText, brandColor);
    }, [tabletopOnly, product, brandColor]);

    const accentMat = useMemo(
      () => getSharedSlotAccentMaterial(brandColor || '#0ea5e9'),
      [brandColor]
    );

    const [uiLocale] = useUiLocale();
    const imagesKey = product?.images?.join('|') || '';
    const cardCacheKey = useMemo(() => {
      if (!product) return null;
      const priceText =
        product.price > 0
          ? formatCurrency(product.price, product.currency || 'VND')
          : 'Liên hệ báo giá';
      return `${product.id}|${product.name}|${priceText}|${imagesKey}|${brandColor || '#0ea5e9'}|${spec.displayStyle}`;
    }, [product, product?.id, product?.name, product?.price, product?.currency, imagesKey, brandColor, spec.displayStyle]);

    const cardTexture = useMemo(() => {
      if (!product || !cardCacheKey) return null;
      const priceText =
        product.price > 0
          ? formatCurrency(product.price, product.currency || 'VND')
          : 'Liên hệ báo giá';
      return getCachedProductCardTexture(cardCacheKey, () =>
        createArchitecturalProductDisplayTexture({
          name: product.name,
          priceText,
          imageUrl: product.images?.[0] || '',
          fallbackImageUrls: (product.images || []).slice(1),
          accentColor: brandColor || '#0ea5e9',
          selected: false,
          style: spec.displayStyle,
        })
      );
    }, [cardCacheKey, product, brandColor, spec.displayStyle]);

    useEffect(() => {
      if (!cardCacheKey) return;
      retainProductCardTexture(cardCacheKey);
      return () => releaseProductCardTexture(cardCacheKey);
    }, [cardCacheKey]);

    // Empty slots render nothing so physical GLB counters/podiums/shelves stay clean (V27.5 parity)
    if (!product) return null;

    const isEmphasized = hovered || isHighlighted;
    const renderScale = spec.shelfFitScale ?? spec.scale;
    // P1-01: Clamp hover/NPC highlight scale to real vertical shelf headroom (hlOutlineTopLocal = 1.569m + 1.5cm safety buffer)
    const maxSafeScale =
      spec.maxHeadroomM !== undefined ? Math.max(0.25, (spec.maxHeadroomM - 0.015) / 1.57) : Infinity;
    const s = isEmphasized ? Math.min(renderScale * 1.05, maxSafeScale) : renderScale;
    const renderY = spec.position[1] + (spec.surfaceYOffset ?? 0);
    const isTightShelf = spec.maxHeadroomM !== undefined;

    return (
      <group
        position={[spec.position[0], renderY, spec.position[2]]}
        rotation={[0, spec.rotationY, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(product, slotId);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered(false);
          document.body.style.cursor = 'auto';
        }}
      >
        <group scale={[s, s, s]}>
          <group ref={pulseGroupRef}>
            {isHighlighted && <HighlightPulseDriver targetRef={pulseGroupRef} />}
            {tabletopOnly ? (
              <>
                {/* Sleek 3D circular showcase pedestal resting directly on the red counter */}
                <mesh position={[0, 0.018, 0.02]} geometry={TABLETOP_PEDESTAL_DISC_GEOM} material={TABLETOP_PEDESTAL_DISC_MAT} />
                <mesh position={[0, 0.038, 0.02]} geometry={TABLETOP_PEDESTAL_RIM_GEOM} material={TABLETOP_PEDESTAL_RIM_MAT} />
                {rawProductImgTex ? (
                  <mesh
                    key={`raw-${rawImgUrl}-${rawImgIsCutout ? 'cutout' : 'studio'}`}
                    position={[0, rawImgIsCutout ? 0.46 : 0.44, rawImgIsCutout ? 0.04 : 0.03]}
                    scale={rawImgIsCutout ? [1.12, 1.12, 1] : [1, 1, 1]}
                    geometry={TABLETOP_IMG_GEOM}
                  >
                    <meshBasicMaterial
                      map={rawProductImgTex}
                      alphaMap={rawImgIsCutout ? undefined : tabletopAlphaTex}
                      transparent
                      alphaTest={0.04}
                      depthWrite={rawImgIsCutout}
                      toneMapped={false}
                    />
                  </mesh>
                ) : (
                  cardTexture && (
                    <mesh key={`card-${cardCacheKey}`} position={[0, 0.44, 0.03]} geometry={TABLETOP_IMG_GEOM}>
                      <meshBasicMaterial
                        map={cardTexture}
                        alphaMap={tabletopAlphaTex}
                        transparent
                        alphaTest={0.04}
                        depthWrite={false}
                        toneMapped={false}
                      />
                    </mesh>
                  )
                )}
                {tabletopPriceTex && (
                  <mesh position={[0, 0.06, 0.36]} geometry={TABLETOP_PRICE_GEOM}>
                    <meshBasicMaterial map={tabletopPriceTex} transparent alphaTest={0.05} toneMapped={false} />
                  </mesh>
                )}
              </>
            ) : (
              <>
                {/* Weighted Architectural Display Base resting flush on counter / podium / shelf */}
                <mesh position={[0, 0.018, 0]} geometry={SLOT_STAND_BASE_GEOM} material={STAND_BASE_MAT} />
                <mesh
                  position={[0, 0.04, 0]}
                  geometry={SLOT_STAND_LED_TRIM_GEOM}
                  material={isEmphasized ? HOVER_TRIM_MAT : accentMat}
                />
                {/* Rear Angled Structural Easel Strut */}
                <mesh
                  position={[0, 0.24, -0.10]}
                  rotation={[0.26, 0, 0]}
                  geometry={SLOT_STAND_STRUT_GEOM}
                  material={STAND_STRUT_MAT}
                />
                {/* Beveled 3D Architectural Display Frame facing visitor (+Z) */}
                <group position={[0, 0.78, 0.02]} rotation={[-0.08, 0, 0]}>
                  {isHighlighted && (
                    <mesh position={[0, 0, -0.014]} geometry={HIGHLIGHT_OUTLINE_GEOM} material={HIGHLIGHT_OUTLINE_MAT} />
                  )}
                  <mesh
                    position={[0, 0, -0.006]}
                    geometry={SLOT_CARD_BEZEL_GEOM}
                    material={isEmphasized ? HOVER_TRIM_MAT : accentMat}
                  />
                  <mesh
                    geometry={SLOT_CARD_FRAME_GEOM}
                    material={isEmphasized ? HOVER_GOLD_MAT : STAND_BASE_MAT}
                  />
                  {cardTexture && (
                    <mesh position={[0, 0, 0.026]} geometry={SLOT_CARD_PLANE_GEOM}>
                      <meshBasicMaterial map={cardTexture} toneMapped={false} />
                    </mesh>
                  )}
                </group>
              </>
            )}
            {/* Synchronized NPC narration compact label (no dynamic pointLight -> avoids WebGL shader recompile stutter) */}
            {isHighlighted && (
              <Billboard
                position={isTightShelf ? [0, -0.07, 0.34] : [0, 1.76, 0.04]}
                scale={isTightShelf ? [0.82, 0.82, 1] : [1, 1, 1]}
                follow
              >
                <mesh geometry={HIGHLIGHT_TAG_GEOM} renderOrder={15}>
                  <meshBasicMaterial map={getHighlightTagTexture(uiLocale)} transparent toneMapped={false} />
                </mesh>
              </Billboard>
            )}
          </group>
        </group>
      </group>
    );
  }
);

export interface DynamicBooth3DProps {
  booth: V28BoothPlacementView;
  lodTier: 0 | 1 | 2; // 0 = Near Full Detail, 1 = Mid Shell Only, 2 = Far (lightweight on lowDetail)
  lowDetail?: boolean;
  isFocused: boolean;
  isVisited?: boolean;
  isFavorite?: boolean;
  highlightedSlotId?: string | null;
  highlightedProductId?: string | null;
  npcAnimState?: V28NpcAnimState;
  onFocusBooth: (booth: V28BoothPlacementView) => void;
  onSelectProduct: (booth: V28BoothPlacementView, product: V28Product, slotId: string) => void;
  onToggleFavorite?: (booth: V28BoothPlacementView) => void;
  onClickNpc?: (booth: V28BoothPlacementView) => void;
  onOpenLiveRoom?: (booth: V28BoothPlacementView, platform?: 'ai_247' | 'facebook' | 'tiktok') => void;
}

export const DynamicBooth3D: React.FC<DynamicBooth3DProps> = React.memo(
  ({
    booth,
    lodTier,
    lowDetail = false,
    isFocused,
    isVisited = false,
    isFavorite = false,
    highlightedSlotId = null,
    highlightedProductId = null,
    npcAnimState = 'idle',
    onFocusBooth,
    onSelectProduct,
    onToggleFavorite,
    onClickNpc,
    onOpenLiveRoom,
  }) => {
    const [favHovered, setFavHovered] = useState(false);
    const [activeStandeePlatform, setActiveStandeePlatform] = useState<'tiktok' | 'facebook' | null>(null);
    const [shareHovered, setShareHovered] = useState(false);
    const [shareCopied, setShareCopied] = useState(false);
    const customSpec = getV28CustomBoothSpec(booth);
    const customGlbUrl = customSpec?.glbUrl ?? null;
    const isCustomGlbBooth = Boolean(customGlbUrl);

    const [modelGroup, setModelGroup] = useState<THREE.Group | null>(() => {
      if (customGlbUrl) {
        const cachedCustom = getCachedCustomBoothGlb(customGlbUrl);
        return cachedCustom ? cloneArchetypeShared(cachedCustom) : null;
      }
      const cached = getCachedArchetypePrototype(booth.archetypeId);
      return cached ? cloneArchetypeShared(cached) : null;
    });

    useEffect(() => {
      let cancelled = false;
      if (customGlbUrl) {
        const cachedCustom = getCachedCustomBoothGlb(customGlbUrl);
        if (cachedCustom) {
          setModelGroup(cloneArchetypeShared(cachedCustom));
          return;
        }
        loadV28CustomBoothGlb(customGlbUrl)
          .then((proto) => {
            if (!cancelled) {
              setModelGroup(cloneArchetypeShared(proto));
            }
          })
          .catch((err) => {
            console.error(`[V28 Booth] Failed to load custom GLB '${customGlbUrl}' for booth ${booth.boothId}:`, err);
          });
        return () => {
          cancelled = true;
        };
      }
      const cached = getCachedArchetypePrototype(booth.archetypeId);
      if (cached) {
        setModelGroup(cloneArchetypeShared(cached));
        return;
      }
      loadV28ArchetypePrototype(booth.archetypeId)
        .then((proto) => {
          if (!cancelled) {
            setModelGroup(cloneArchetypeShared(proto));
          }
        })
        .catch((err) => {
          console.error(`[V28 Booth] Failed to load GLB archetype '${booth.archetypeId}' for booth ${booth.boothId}:`, err);
        });
      return () => {
        cancelled = true;
      };
    }, [customGlbUrl, booth.archetypeId, booth.boothId]);

    const [uiLocale] = useUiLocale();
    const productCount = useMemo(
      () => booth.slots.reduce((acc, s) => acc + (s.product ? 1 : 0), 0),
      [booth.slots]
    );
    // Signage canvas texture (visible across all rings on desktop; hidden on far booths in lowDetail to save VRAM)
    useEffect(() => {
      if (!isFocused || !modelGroup) return;
      const raf = window.requestAnimationFrame(() => {
        window.dispatchEvent(new CustomEvent('v28-focused-booth-ready', { detail: { boothId: booth.boothId } }));
      });
      return () => window.cancelAnimationFrame(raf);
    }, [isFocused, modelGroup, booth.boothId]);

    const showSign = Boolean(modelGroup) && (!lowDetail || lodTier !== 2);
    useEffect(() => {
      if (!modelGroup || booth.boothId !== 'v28-46a2b5-b022') return;
      const PANEL_NAMES = new Set([
        'brand_leadership_panel',
        'brand_hero_panel',
        'products_matrix_panel',
        'products_value_chain_panel',
        'trade_corridors_panel',
        'trade_members_panel',
      ]);
      modelGroup.traverse((obj) => {
        if (!PANEL_NAMES.has(obj.name)) return;
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const firstMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
        const currentMap = firstMat?.map || null;

        // Capture the original Vietnamese GLB texture once before any swap
        if (!COTAB_ORIG_VI_PANELS.has(obj.name) && currentMap && !currentMap.userData?.__isCotabLocalized) {
          currentMap.anisotropy = 16;
          currentMap.colorSpace = THREE.SRGBColorSpace;
          COTAB_ORIG_VI_PANELS.set(obj.name, { map: currentMap, flipY: currentMap.flipY });
        }

        const orig = COTAB_ORIG_VI_PANELS.get(obj.name);
        const flipY = orig ? orig.flipY : false;
        const panelLocale = uiLocale === 'en' ? 'en' : uiLocale === 'zh' ? 'zh' : 'vi';
        const targetTex = getCotabLocalizedPanelTexture(obj.name, panelLocale, flipY) || orig?.map || null;

        if (!targetTex) return;

        // Use a dedicated anti-glare MeshBasicMaterial (never mutates shared GLB proto & zero scene-light blowout)
        let panelMat = mesh.userData.__cotabPanelBasicMat as THREE.MeshBasicMaterial | undefined;
        if (!panelMat) {
          panelMat = new THREE.MeshBasicMaterial({
            map: targetTex,
            color: new THREE.Color('#eef2ef'),
            toneMapped: false,
            side: THREE.FrontSide,
          });
          mesh.userData.__cotabPanelBasicMat = panelMat;
        } else if (panelMat.map !== targetTex) {
          panelMat.map = targetTex;
          panelMat.needsUpdate = true;
        }
        mesh.material = panelMat;
      });
    }, [modelGroup, uiLocale, booth.boothId]);

    const boothNumber = Math.max(1, (Number.isFinite(booth.slotIndex) ? booth.slotIndex : 0) + 1);
    const signKey = !showSign
      ? null
      : `${booth.boothId}|${boothNumber}|${booth.boothName}|${booth.companyName}|${booth.zoneCode}|${booth.color}|${booth.archetypeId}|${isVisited ? 1 : 0}|${booth.logoUrl || ''}|${uiLocale}|p${productCount}`;
    const signTexture = useMemo(() => {
      if (!signKey) return null;
      return getCachedSignTexture(signKey, () =>
        createBoothSignTexture(
          booth.boothId,
          boothNumber,
          booth.boothName,
          booth.companyName,
          booth.zoneCode,
          booth.color,
          booth.archetypeId,
          isVisited,
          booth.logoUrl || '',
          uiLocale,
          productCount
        )
      );
    }, [signKey, booth.boothId, boothNumber, booth.boothName, booth.companyName, booth.zoneCode, booth.color, booth.archetypeId, isVisited, booth.logoUrl, uiLocale, productCount]);

    useEffect(() => {
      if (!signKey) return;
      retainSignTexture(signKey);
      return () => releaseSignTexture(signKey);
    }, [signKey]);

    const favTexture = useMemo(() => {
      if (lodTier === 2) return null;
      return getSignFavoriteTexture(isFavorite, favHovered);
    }, [isFavorite, favHovered, lodTier]);

    const shareTexture = useMemo(() => {
      if (lodTier === 2) return null;
      return getSignShareTexture(shareCopied, shareHovered);
    }, [shareCopied, shareHovered, lodTier]);

    const handleShareBoothClick = async () => {
      const shareUrl = buildBoothShareUrl(booth, { absolute: true });
      const shareTitle = booth.companyName || booth.boothName || 'Triển Lãm 3D';
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          await navigator.share({ title: shareTitle, url: shareUrl });
          return;
        }
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(shareUrl);
        } else {
          const textarea = document.createElement('textarea');
          textarea.value = shareUrl;
          textarea.style.position = 'fixed';
          textarea.style.opacity = '0';
          document.body.appendChild(textarea);
          textarea.select();
          document.execCommand('copy');
          document.body.removeChild(textarea);
        }
        setShareCopied(true);
        window.setTimeout(() => setShareCopied(false), 2000);
      } catch {
        // ignore user cancel / share errors
      }
    };

    const livePlatform = booth.liveConfig?.livePlatform || 'off';
    const liveStatus = booth.liveConfig?.liveStatus || 'off';
    const liveTitle = booth.liveConfig?.liveTitle || '';
    const tiktokUrl =
      booth.liveConfig?.tiktokUrl ||
      (livePlatform === 'tiktok' ? booth.liveConfig?.liveUrl || '' : '');
    const facebookUrl =
      booth.liveConfig?.facebookUrl ||
      (livePlatform === 'facebook' ? booth.liveConfig?.liveUrl || '' : '');
    const backdropImageUrl = booth.liveConfig?.backdropImageUrl || '';

    const tiktokStandeeKey = `standee-tt-v4::${booth.boothId}::${booth.companyName}::${tiktokUrl}::${booth.logoUrl || ''}::${uiLocale}`;
    const fbStandeeKey = `standee-fb-v4::${booth.boothId}::${booth.companyName}::${liveStatus}::${facebookUrl}::${booth.logoUrl || ''}::${uiLocale}`;

    const tiktokStandeeTexture = useMemo(() => {
      if (lodTier === 2) return null;
      return getCachedSignTexture(tiktokStandeeKey, () =>
        createStandeeLiveTexture(
          booth.companyName || booth.boothName,
          'tiktok',
          'off',
          tiktokUrl ? `TikTok: ${tiktokUrl.replace(/^https?:\/\/(www\.)?tiktok\.com\//i, '')}` : 'TikTok Live Studio',
          uiLocale,
          booth.boothId,
          booth.logoUrl || ''
        )
      );
    }, [lodTier, tiktokStandeeKey, booth.boothId, booth.logoUrl, booth.companyName, booth.boothName, tiktokUrl, uiLocale]);

    const fbStandeeTexture = useMemo(() => {
      if (lodTier === 2) return null;
      const cleanFbTitle =
        !liveTitle || /phiên\s*live/i.test(liveTitle)
          ? uiLocale === 'en'
            ? 'Livestream session'
            : uiLocale === 'zh'
              ? '直播场次'
              : 'Phiên livestream'
          : liveTitle;
      return getCachedSignTexture(fbStandeeKey, () =>
        createStandeeLiveTexture(
          booth.companyName || booth.boothName,
          'facebook',
          facebookUrl && liveStatus === 'live' ? 'live' : 'off',
          cleanFbTitle,
          uiLocale,
          booth.boothId,
          booth.logoUrl || ''
        )
      );
    }, [lodTier, fbStandeeKey, booth.boothId, booth.logoUrl, booth.companyName, booth.boothName, liveStatus, liveTitle, facebookUrl, uiLocale]);

    useEffect(() => {
      if (lodTier === 2) return;
      retainSignTexture(tiktokStandeeKey);
      retainSignTexture(fbStandeeKey);
      return () => {
        releaseSignTexture(tiktokStandeeKey);
        releaseSignTexture(fbStandeeKey);
      };
    }, [lodTier, tiktokStandeeKey, fbStandeeKey]);

    const openLivePlatform = useCallback(
      (targetPlatform?: 'ai_247' | 'facebook' | 'tiktok') => {
        if (onOpenLiveRoom) {
          onOpenLiveRoom(booth, targetPlatform);
          return;
        }
        const suffix = targetPlatform ? `?platform=${encodeURIComponent(targetPlatform)}` : '';
        window.history.pushState({}, '', `/live/${encodeURIComponent(booth.boothId)}${suffix}`);
        window.dispatchEvent(new PopStateEvent('popstate'));
      },
      [booth, onOpenLiveRoom]
    );

    // Only cast shadows on Ring 0 near booths AND hide interior GLB clutter (side chairs/counters/back panels)
    useEffect(() => {
      if (!modelGroup || isCustomGlbBooth) return;
      const shouldCast = lodTier === 0;
      modelGroup.updateMatrixWorld(true);
      const box = new THREE.Box3();
      const center = new THREE.Vector3();
      const size = new THREE.Vector3();
      modelGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          // Keep booth interior GLB meshes off the real-time shadow pass for smooth FPS across all zones
          mesh.castShadow = false;
          void shouldCast;
          const nameLower = (mesh.name || '').toLowerCase();
          if (/(chair|seat|sofa|stool|table|desk|counter|kiosk|podium|shelf|lamp|light|panel|display|arch|ring|rib|canopy|wave|torus|ribbon)/i.test(nameLower)) {
            mesh.visible = false;
            return;
          }
          box.setFromObject(mesh);
          box.getCenter(center);
          box.getSize(size);
          modelGroup.worldToLocal(center);
          const isInteriorProp =
            Math.abs(center.x) < 3.05 &&
            center.z > -2.15 &&
            center.z < 2.15 &&
            center.y > 0.05 &&
            center.y < 3.05 &&
            size.x < 5.6 &&
            size.y < 2.85 &&
            size.z < 3.2;
          // Hide overhead/front curved arches that cut across the backdrop's Live buttons & MC
          const isObstructingArch =
            box.max.y > 2.0 &&
            size.y > 0.25 &&
            center.z > -1.45 &&
            (booth.archetypeId === 'signature_ring' ||
              booth.archetypeId === 'organic_flow' ||
              booth.archetypeId === 'wave_pavilion' ||
              booth.archetypeId === 'gallery_arch');
          if (isInteriorProp || isObstructingArch) {
            mesh.visible = false;
          }
        }
      });
    }, [modelGroup]);

    const handleSelectSlotProduct = useCallback(
      (prod: V28Product, sId: string) => onSelectProduct(booth, prod, sId),
      [booth, onSelectProduct]
    );

    const instanceScale = getV28BoothInstanceScale(booth);
    const customBoundsSize = modelGroup?.userData?.__customBoundsSize as
      | { x: number; y: number; z: number }
      | undefined;
    const customOffset =
      (modelGroup?.userData?.__customOffset as { x: number; y: number; z: number } | undefined) ?? {
        x: 0,
        y: 0.015,
        z: 0,
      };
    const customGlbScale = isCustomGlbBooth && customBoundsSize
      ? Math.min(
          ((booth.footprintWidth || 8.4) + 0.6) / customBoundsSize.x,
          ((booth.footprintDepth || 6.49) - 0.1) / customBoundsSize.z
        )
      : instanceScale;
    const modelRenderScale = isCustomGlbBooth
      ? customSpec?.scaleMode === 'native_1to1'
        ? 1
        : customGlbScale
      : instanceScale;
    const signTheme = ARCHETYPE_SIGN_THEME[booth.archetypeId] || ARCHETYPE_SIGN_THEME.signature_ring;
    const signY =
      isCustomGlbBooth && customBoundsSize
        ? customSpec?.scaleMode === 'native_1to1'
          ? Math.max(signTheme.signY * instanceScale, customBoundsSize.y * modelRenderScale + 0.42)
          : customBoundsSize.y * modelRenderScale + 0.34
        : signTheme.signY * instanceScale;
    const favScale = favHovered ? 1.1 : 1;
    const shareScale = shareHovered ? 1.1 : 1;

    // Incremental 2->4->6 slot mount over 2 rAFs when entering lodTier 0 to avoid 6x CanvasTexture spike in 1 frame
    const [visibleSlotCap, setVisibleSlotCap] = useState<number>(() => (lodTier === 0 ? 2 : 0));
    useEffect(() => {
      if (lodTier !== 0) {
        setVisibleSlotCap(0);
        return;
      }
      setVisibleSlotCap(2);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        setVisibleSlotCap(4);
        raf2 = window.requestAnimationFrame(() => {
          setVisibleSlotCap(6);
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    }, [lodTier]);

    return (
      <group
        position={[booth.positionX, 0, booth.positionZ]}
        rotation={[0, booth.rotationY, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onFocusBooth(booth);
        }}
      >
        {/* 100% Real V27.4 GLB Archetype across ALL LOD rings (V28-AUDIT-006: dispose={null} preserves shared GPU geometries & materials!) */}
        {modelGroup && (
          <primitive
            object={modelGroup}
            scale={[modelRenderScale, modelRenderScale, modelRenderScale]}
            dispose={null}
            onClick={(e: { stopPropagation: () => void; object?: THREE.Object3D }) => {
              if (!isCustomGlbBooth || !isFocused) return;
              const hitName = e.object?.name || '';
              if (hitName.endsWith('_panel')) {
                e.stopPropagation();
                window.dispatchEvent(new CustomEvent('cotab-panel-open', { detail: { panelId: hitName } }));
              }
            }}
            onPointerMove={(e: { stopPropagation: () => void; object?: THREE.Object3D; clientX?: number; clientY?: number }) => {
              if (!isCustomGlbBooth || !isFocused) return;
              const hitName = e.object?.name || '';
              if (hitName.endsWith('_panel')) {
                e.stopPropagation();
                document.body.style.cursor = 'pointer';
                window.dispatchEvent(
                  new CustomEvent('cotab-panel-hover', {
                    detail: { panelId: hitName, x: e.clientX ?? 0, y: e.clientY ?? 0 },
                  })
                );
              } else {
                document.body.style.cursor = 'auto';
                window.dispatchEvent(new CustomEvent('cotab-panel-hover', { detail: { panelId: null, x: 0, y: 0 } }));
              }
            }}
            onPointerOut={() => {
              if (!isCustomGlbBooth) return;
              document.body.style.cursor = 'auto';
              window.dispatchEvent(new CustomEvent('cotab-panel-hover', { detail: { panelId: null, x: 0, y: 0 } }));
            }}
          />
        )}

        {/* Big 360° Floating Emerald Beacon above stocked booths — unmistakable from 30-40m at any angle */}
        {false && productCount > 0 && (!lowDetail || lodTier !== 2) && (
          <sprite
            name={`booth-stocked-beacon-${booth.boothId}`}
            position={[0, signY + 0.56 * instanceScale, booth.footprintDepth / 2 + 0.08]}
            scale={[1.42 * instanceScale, 0.38 * instanceScale, 1]}
          >
            <spriteMaterial
              map={getStockedBeaconTexture(uiLocale)}
              transparent
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
        )}

        {/* Brand Signage Board + Interactive Favorite/Pin Heart Button (Ring 0 & Ring 1 — double-sided front & rear) */}
        {signTexture && (() => {
          const mobileSignBoost =
            isFocused && typeof window !== 'undefined' && window.innerWidth < 768 ? 1.24 : 1;
          return (
          <group
            position={[0, signY + (mobileSignBoost > 1 ? 0.14 : 0), booth.footprintDepth / 2 + 0.08]}
            scale={[instanceScale * mobileSignBoost, instanceScale * mobileSignBoost, instanceScale]}
          >
            <mesh geometry={SIGN_BACK_GEOM} material={SIGN_BACK_MAT} />
            <mesh
              position={[0, 0, 0.026]}
              geometry={SIGN_BOARD_GEOM}
              onClick={(e) => {
                const ux = e.uv?.x ?? 0.5;
                if (ux <= 0.14) {
                  e.stopPropagation();
                  if (booth.boothId === 'v28-46a2b5-b022') {
                    window.dispatchEvent(new CustomEvent('cotab-home-menu-toggle'));
                  } else {
                    window.dispatchEvent(new CustomEvent('v28-return-main-avenue'));
                  }
                } else if (booth.boothId === 'v28-46a2b5-b022' && ux >= 0.72 && ux <= 0.88) {
                  e.stopPropagation();
                  window.dispatchEvent(new CustomEvent('cotab-zone-menu-toggle'));
                }
              }}
              onPointerMove={(e) => {
                const ux = e.uv?.x ?? 0.5;
                if (ux <= 0.14 || (booth.boothId === 'v28-46a2b5-b022' && ux >= 0.72 && ux <= 0.88)) {
                  document.body.style.cursor = 'pointer';
                }
              }}
              onPointerOut={() => {
                document.body.style.cursor = 'auto';
              }}
            >
              <meshBasicMaterial map={signTexture} transparent alphaTest={0.05} toneMapped={false} />
            </mesh>
            <mesh position={[0, 0, -0.026]} rotation={[0, Math.PI, 0]} geometry={SIGN_BOARD_GEOM}>
              <meshBasicMaterial map={signTexture} transparent alphaTest={0.05} toneMapped={false} />
            </mesh>

            {favTexture && onToggleFavorite && (
              <group
                name={`booth-sign-favorite-${booth.boothId}`}
                position={[SIGN_WIDTH / 2 - 0.44, 0, 0.032]}
                scale={[favScale * 0.64, favScale * 0.64, favScale * 0.64]}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(booth);
                }}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  setFavHovered(true);
                  document.body.style.cursor = 'pointer';
                }}
                onPointerOut={(e) => {
                  e.stopPropagation();
                  setFavHovered(false);
                  document.body.style.cursor = 'auto';
                }}
              >
                <mesh
                  geometry={SIGN_FAV_BACK_GEOM}
                  material={isFavorite ? SIGN_FAV_BACK_ACTIVE_MAT : SIGN_BACK_MAT}
                />
                <mesh position={[0, 0, 0.026]} geometry={SIGN_FAV_PLANE_GEOM}>
                  <meshBasicMaterial map={favTexture} transparent alphaTest={0.05} toneMapped={false} />
                </mesh>
                <mesh position={[0, 0, -0.026]} rotation={[0, Math.PI, 0]} geometry={SIGN_FAV_PLANE_GEOM}>
                  <meshBasicMaterial map={favTexture} transparent alphaTest={0.05} toneMapped={false} />
                </mesh>
              </group>
            )}

            {shareTexture && (
              <group
                name={`booth-sign-share-${booth.boothId}`}
                position={[SIGN_WIDTH / 2 - 0.16, 0, 0.032]}
                scale={[shareScale * 0.64, shareScale * 0.64, shareScale * 0.64]}
                onClick={(e) => {
                  e.stopPropagation();
                  void handleShareBoothClick();
                }}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  setShareHovered(true);
                  document.body.style.cursor = 'pointer';
                }}
                onPointerOut={(e) => {
                  e.stopPropagation();
                  setShareHovered(false);
                  document.body.style.cursor = 'auto';
                }}
              >
                <mesh
                  geometry={SIGN_FAV_BACK_GEOM}
                  material={SIGN_BACK_MAT}
                />
                <mesh position={[0, 0, 0.026]} geometry={SIGN_FAV_PLANE_GEOM}>
                  <meshBasicMaterial map={shareTexture} transparent alphaTest={0.05} toneMapped={false} />
                </mesh>
                <mesh position={[0, 0, -0.026]} rotation={[0, Math.PI, 0]} geometry={SIGN_FAV_PLANE_GEOM}>
                  <meshBasicMaterial map={shareTexture} transparent alphaTest={0.05} toneMapped={false} />
                </mesh>
              </group>
            )}
          </group>
          );
        })()}

        {/* Focus Approach Indicator (Ring 0 & Ring 1) */}
        {lodTier !== 2 && (
          <mesh
            position={[0, 0.03, booth.footprintDepth / 2 + 1.15]}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={FOCUS_RING_GEOM}
          >
            <meshBasicMaterial
              color={isFocused ? '#f59e0b' : booth.color || '#0ea5e9'}
              transparent
              opacity={isFocused ? 0.95 : 0.55}
            />
          </mesh>
        )}

        {/* Clean 3D cube booth frame scaled dynamically to exact booth floor & backdrop top (visible at all distances) */}
        {!isCustomGlbBooth && (booth.archetypeId === 'signature_ring' ||
          booth.archetypeId === 'organic_flow' ||
          booth.archetypeId === 'wave_pavilion' ||
          booth.archetypeId === 'gallery_arch') && (() => {
            const frameW = Math.max(4.8, (booth.footprintWidth || 6.4) - 0.16);
            const frameD = Math.max(3.6, (booth.footprintDepth || 4.8) - 0.16);
            const frameH = 3.31 * instanceScale;
            const halfW = frameW / 2;
            const halfD = frameD / 2;
            const t = 0.14;
            return (
              <group name={`booth-cube-frame-${booth.boothId}`}>
                {([-1, 1] as const).map((sx) =>
                  ([-1, 1] as const).map((sz) => (
                    <group key={`col-${sx}-${sz}`} position={[sx * halfW, 0, sz * halfD]}>
                      <mesh position={[0, 0.03, 0]} scale={[0.26, 0.06, 0.26]} geometry={BOOTH_UNIT_BOX_GEOM} material={BOOTH_PILLAR_DARK_MAT} />
                      <mesh position={[0, frameH / 2, 0]} scale={[t, frameH, t]} geometry={BOOTH_UNIT_BOX_GEOM} material={BOOTH_PILLAR_MAT} />
                    </group>
                  ))
                )}
                <mesh position={[0, frameH, -halfD]} scale={[frameW + t, t, t]} geometry={BOOTH_UNIT_BOX_GEOM} material={BOOTH_PILLAR_DARK_MAT} />
                <mesh position={[0, frameH, halfD]} scale={[frameW + t, t, t]} geometry={BOOTH_UNIT_BOX_GEOM} material={BOOTH_PILLAR_DARK_MAT} />
                <mesh position={[-halfW, frameH, 0]} scale={[t, t, frameD + t]} geometry={BOOTH_UNIT_BOX_GEOM} material={BOOTH_PILLAR_DARK_MAT} />
                <mesh position={[halfW, frameH, 0]} scale={[t, t, frameD + t]} geometry={BOOTH_UNIT_BOX_GEOM} material={BOOTH_PILLAR_DARK_MAT} />
              </group>
            );
          })()}

        {/* Left 3D Standee: TikTok Live (aligned directly in front of left booth pillar) */}
        {!isCustomGlbBooth && lodTier !== 2 && tiktokStandeeTexture && activeStandeePlatform === 'tiktok' && (
          <group
            name={`booth-live-standee-tiktok-${booth.boothId}`}
            position={[-(booth.footprintWidth / 2 - 1.0), 0, booth.footprintDepth / 2 + 0.25]}
            rotation={[0, 0.14, 0]}
            scale={[instanceScale, instanceScale, instanceScale]}
            onClick={(e) => {
              e.stopPropagation();
              openLivePlatform('tiktok');
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={(e) => {
              e.stopPropagation();
              document.body.style.cursor = 'auto';
            }}
          >
            <mesh position={[0, 0.03, 0]} geometry={STANDEE_BASE_GEOM} material={STAND_BASE_MAT} />
            <mesh position={[0, 0.75, 0]} geometry={STANDEE_FRAME_GEOM} material={STAND_BASE_MAT} />
            <LiveStandeeScreen
              boothId={booth.boothId}
              platform="tiktok"
              streamOrLinkUrl={tiktokUrl}
              fallbackTexture={tiktokStandeeTexture}
              fallbackKey={tiktokStandeeKey}
              lodTier={lodTier}
            />
          </group>
        )}

        {/* Right 3D Standee: Facebook Live (aligned directly in front of right booth pillar) */}
        {!isCustomGlbBooth && lodTier !== 2 && fbStandeeTexture && activeStandeePlatform === 'facebook' && (
          <group
            name={`booth-live-standee-facebook-${booth.boothId}`}
            position={[booth.footprintWidth / 2 - 1.0, 0, booth.footprintDepth / 2 + 0.25]}
            rotation={[0, -0.14, 0]}
            scale={[instanceScale, instanceScale, instanceScale]}
            onClick={(e) => {
              e.stopPropagation();
              openLivePlatform('facebook');
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={(e) => {
              e.stopPropagation();
              document.body.style.cursor = 'auto';
            }}
          >
            <mesh position={[0, 0.03, 0]} geometry={STANDEE_BASE_GEOM} material={STAND_BASE_MAT} />
            <mesh position={[0, 0.75, 0]} geometry={STANDEE_FRAME_GEOM} material={STAND_BASE_MAT} />
            <LiveStandeeScreen
              boothId={booth.boothId}
              platform="facebook"
              streamOrLinkUrl={facebookUrl}
              fallbackTexture={fbStandeeTexture}
              fallbackKey={fbStandeeKey}
              lodTier={lodTier}
            />
          </group>
        )}

        {/* Center Red-Cloth Livestream Table & Back Wall Backdrop + 3 Interactive Live Tags (visible at all distances) */}
        {!isCustomGlbBooth && (
        <group scale={[instanceScale, instanceScale, instanceScale]}>
          {/* Red-cloth livestream table in center-front of booth + Way A rear stepped shelf */}
          <group name={`booth-red-table-${booth.boothId}`} position={[0, 0, -0.05]}>
            <mesh position={[0, 0.38, 0]} geometry={LIVE_TABLE_SKIRT_GEOM} material={RED_CLOTH_MAT} />
            <mesh position={[0, 0.71, 0]} geometry={LIVE_TABLE_TRIM_GEOM} material={GOLD_TRIM_MAT} />
            <mesh position={[0, 0.76, 0]} geometry={LIVE_TABLE_TOP_GEOM} material={RED_CLOTH_TOP_MAT} />
            {/* Way A: Split left & right raised rear shelf wings leaving center bay open so MC hands are fully visible */}
            <mesh position={[-1.80, 1.04, -0.32]} geometry={LIVE_TABLE_RISER_GEOM} material={RED_CLOTH_TOP_MAT} />
            <mesh position={[-1.80, 1.27, -0.32]} geometry={LIVE_TABLE_RISER_TRIM_GEOM} material={GOLD_TRIM_MAT} />
            <mesh position={[1.80, 1.04, -0.32]} geometry={LIVE_TABLE_RISER_GEOM} material={RED_CLOTH_TOP_MAT} />
            <mesh position={[1.80, 1.27, -0.32]} geometry={LIVE_TABLE_RISER_TRIM_GEOM} material={GOLD_TRIM_MAT} />
          </group>

          {/* Zero-cost floor strip in front of stocked booths so visitors spot active booths immediately while walking */}
          {productCount > 0 && (
            <mesh
              name={`booth-stocked-strip-${booth.boothId}`}
              position={[0, 0.026, 0.62]}
              rotation={[-Math.PI / 2, 0, 0]}
              renderOrder={2}
            >
              <planeGeometry args={[3.1, 0.14]} />
              <meshBasicMaterial
                color="#10b981"
                transparent
                opacity={0.82}
                depthWrite={false}
                polygonOffset
                polygonOffsetFactor={-3}
                polygonOffsetUnits={-3}
                toneMapped={false}
              />
            </mesh>
          )}

          {/* Back wall Backdrop & 3 clickable tags (AI Live, FB Live, TikTok Live) — skip on far lowDetail booths to save VRAM */}
          {(!lowDetail || lodTier !== 2) && (
            <BackdropWallWithTags
              booth={booth}
              backdropImageUrl={backdropImageUrl}
              activePlatform={livePlatform}
              hasTiktok={Boolean(tiktokUrl)}
              hasFacebook={Boolean(facebookUrl)}
              isEmptyBooth={productCount === 0}
              onSelectPlatform={(plat) => {
                if (plat === 'tiktok' || plat === 'facebook') {
                  setActiveStandeePlatform((prev) => (prev === plat ? null : plat));
                } else {
                  openLivePlatform(plat);
                }
              }}
            />
          )}
        </group>
        )}

        {/* Booth Products arranged directly on the Red-Cloth Livestream Table */}
        {!isCustomGlbBooth && lodTier === 0 && visibleSlotCap > 0 && (
          <group scale={[instanceScale, instanceScale, instanceScale]}>
            {booth.slots.slice(0, visibleSlotCap).map((slot, idx) => {
              if (!slot.product) return null;
              const offset = TABLE_PRODUCT_OFFSETS[idx % TABLE_PRODUCT_OFFSETS.length];
              const tableSpec: V28ArchetypeSlotSpec = {
                ...getV28BoothSlotSpec(booth.archetypeId, slot.slotId),
                position: [0, 0, 0],
                rotationY: offset[3],
                scale: 0.64,
              };
              const isSlotHighlighted = Boolean(
                highlightedSlotId &&
                highlightedProductId &&
                slot.slotId === highlightedSlotId &&
                slot.product.id === highlightedProductId
              );
              return (
                <group key={slot.slotId} position={[offset[0], offset[1], offset[2] - 0.05]}>
                  <ProductDisplaySlot
                    spec={tableSpec}
                    product={slot.product}
                    slotId={slot.slotId}
                    brandColor={booth.color}
                    isHighlighted={isSlotHighlighted}
                    tabletopOnly={true}
                    onSelect={handleSelectSlotProduct}
                  />
                </group>
              );
            })}
            {/* Way A: Rear 2nd tier stepped products visible from outside on near booths (single cached filledSlots filter) */}
            {visibleSlotCap >= 6 &&
              (() => {
                const filledSlots = booth.slots.filter((s) => Boolean(s.product));
                if (filledSlots.length === 0) return null;
                return TABLE_REAR_TIER_OFFSETS.map((rearOffset, rIdx) => {
                  const pick = filledSlots[(rIdx + 2) % filledSlots.length];
                  if (!pick?.product) return null;
                  const rearSpec: V28ArchetypeSlotSpec = {
                    ...getV28BoothSlotSpec(booth.archetypeId, pick.slotId),
                    position: [0, 0, 0],
                    rotationY: rearOffset[3],
                    scale: 0.56,
                  };
                  return (
                    <group
                      key={`rear-${rIdx}-${pick.slotId}`}
                      position={[rearOffset[0], rearOffset[1], rearOffset[2] - 0.05]}
                    >
                      <ProductDisplaySlot
                        spec={rearSpec}
                        product={pick.product}
                        slotId={pick.slotId}
                        brandColor={booth.color}
                        isHighlighted={false}
                        tabletopOnly={true}
                        onSelect={handleSelectSlotProduct}
                      />
                    </group>
                  );
                });
              })()}
          </group>
        )}

        {/* Custom GLB Booth Products arranged directly on the physical GLB counters/podiums */}
        {isCustomGlbBooth &&
          customSpec?.enableProductSlots &&
          customSpec.productSlots.length > 0 &&
          lodTier === 0 &&
          visibleSlotCap > 0 && (
            <group
              position={[
                customOffset.x * modelRenderScale,
                customOffset.y * modelRenderScale,
                customOffset.z * modelRenderScale,
              ]}
              scale={[modelRenderScale, modelRenderScale, modelRenderScale]}
            >
              {customSpec.productSlots.slice(0, visibleSlotCap).map((slotSpec) => {
                const matchedSlot = booth.slots.find((s) => s.slotId === slotSpec.slotId);
                const matchedProduct = matchedSlot?.product ?? null;
                if (!matchedProduct) return null;
                const slotArchetypeSpec: V28ArchetypeSlotSpec = {
                  slotId: slotSpec.slotId,
                  furnitureZone: 'counter',
                  furnitureSurface: 'Custom GLB Display',
                  position: slotSpec.position,
                  rotationY: slotSpec.rotationY,
                  scale: slotSpec.scale,
                  maxHeadroomM: slotSpec.maxHeadroomM ?? 1.5,
                  displayStyle: slotSpec.displayStyle ?? 'physical-stand',
                };
                const isSlotHighlighted = Boolean(
                  highlightedSlotId &&
                    highlightedProductId &&
                    slotSpec.slotId === highlightedSlotId &&
                    matchedProduct.id === highlightedProductId
                );
                return (
                  <ProductDisplaySlot
                    key={slotSpec.slotId}
                    spec={slotArchetypeSpec}
                    product={matchedProduct}
                    slotId={slotSpec.slotId}
                    brandColor={booth.color}
                    isHighlighted={isSlotHighlighted}
                    tabletopOnly={customSpec.productDisplayMode === 'tabletop'}
                    onSelect={handleSelectSlotProduct}
                  />
                );
              })}
            </group>
          )}
      </group>
    );
  }
);
