import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type {
  V28BoothPlacementView,
  V28ExhibitionVersionDetail,
  V28Product,
  V28ZoneRecord,
} from '../../services/v28Api';
import { createBoothMaterialWarmupGroup, disposeBoothMaterialWarmupGroup, DynamicBooth3D, getBoothTexCacheStats } from './DynamicBooth3D';
import { preloadSharedNpcMaster } from '../SalesAssistantNpc';
import { predictiveResourceGovernor } from '../../services/predictiveAudioScheduler';
import { NavigationPath3D } from './NavigationPath3D';
import { CharacterNavigationRing3D } from './CharacterNavigationRing3D';
import { getV28BoothSlotSpec } from './v28ProductSlotLayouts';
import type {
  HighlightedBoothProduct,
  NpcSessionState,
  V28CameraMode,
  V28NpcAnimState,
  V28RemoteAvatarView,
} from '../../types/v28Contracts';
export type { V28CameraMode, V28RemoteAvatarView } from '../../types/v28Contracts';
import {
  advanceAutoWalkWaypoints,
  type GuidedRouteResult,
  type RoutePoint,
} from '../../services/v28NavigationEngine';
import { getTextureCacheStats, getV28CustomBoothGlbUrl, getV28CustomBoothSpec } from './v28BoothAssets';
import { V27VisualKitLayer, useV27TerrazzoFloorTexture } from './V27VisualKit';
import {
  getMcPersonSegmenter,
  renderSegmentedPersonFrame,
} from '../../utils/mcPersonCutout';
import {
  ExhibitionEnvironmentLayer,
  getEnvironmentLightingSpec,
} from './ExhibitionEnvironmentLayer';
import { YouthEntranceArch3D } from './YouthEntranceArch3D';
import { AmbientVisitorsLayer } from './AmbientVisitorsLayer';
import type { V28OnboardingGuideSignal } from '../../services/v28OnboardingStateMachine';
import {
  clampCameraPosition,
  clampPointToWalkable,
  computeRotatedBoothCollider,
  deriveWalkableRegions,
  isPointWalkable,
  stepSeamlessFreeMove,
} from './v28NavigationBounds';
import { computeStaticPropColliders } from './v28EnvPlacement';
import {
  computeV28BoothFocusCamera,
  computeV28CameraRelativeMove,
  computeV28ExploreCamera,
  shortestAngleDiff,
  V28_EXPLORE_FOV,
  V28_FOCUS_FOV,
  V28_OVERVIEW_FOV,
} from './v28CameraController';
import { AvatarCharacter } from '../LocalPlayer';
import { SalesAssistantNpc } from '../SalesAssistantNpc';
import { Billboard } from '@react-three/drei';
import { API_BASE_URL } from '../../config/apiConfig';
import { globalVoiceManager, useGlobalVoiceSnapshot, type LogicalVoiceId } from '../../services/globalVoiceManager';
import { npcWebAudioPlayer } from '../../services/npcWebAudioPlayer';
import { setUiLocale, useUiLocale } from '../../services/uiLocaleManager';
import { useTranslatedText } from '../../services/uiAutoTranslate';
import type { Booth as LegacyBooth } from '../../types/expo';
import type { NpcAnimationClipName } from '../../services/npcPresentationService';
import {
  DRAG_YAW_SENSITIVITY,
  DRAG_PITCH_SENSITIVITY,
  TOUCH_YAW_SENSITIVITY,
  TOUCH_PITCH_SENSITIVITY,
  MIN_CAMERA_PITCH,
  MAX_CAMERA_PITCH,
} from '../cameraConstants';
import {
  resolveV28GraphicsProfile,
  V28MultiTouchGestureController,
  type FloatingJoystickVisualState,
  type V28GraphicsQualityMode,
} from './v28MobileControls';

function toV27NpcAnim(state: V28NpcAnimState): NpcAnimationClipName {
  if (state === 'greet' || state === 'farewell') return 'WAVE';
  if (state === 'point') return 'PRESENT';
  if (state === 'talk' || state === 'listen') return 'TALKING';
  return 'IDLE';
}

const legacyBoothAdapterCache = new WeakMap<V28BoothPlacementView, LegacyBooth>();

function toLegacyBoothAdapter(b: V28BoothPlacementView): LegacyBooth {
  const cached = legacyBoothAdapterCache.get(b);
  if (cached) return cached;
  const adapted: LegacyBooth = {
    id: b.boothId,
    name: b.boothName,
    companyName: b.companyName,
    tagline: b.tagline,
    description: b.description,
    category: b.category,
    color: b.color,
    logoUrl: '',
    bannerUrl: '',
    contactEmail: '',
    contactUrl: '',
    positionX: b.positionX,
    positionZ: b.positionZ,
    rotationY: b.rotationY,
    width: b.footprintWidth,
    depth: b.footprintDepth,
  };
  legacyBoothAdapterCache.set(b, adapted);
  return adapted;
}

export interface V28PlayerState {
  x: number;
  z: number;
  rotationY: number;
}

export interface DynamicExhibitionSceneProps {
  world: V28ExhibitionVersionDetail;
  cameraMode: V28CameraMode;
  firstPersonMode?: boolean;
  immersivePortraitMode?: boolean;
  focusedBooth: V28BoothPlacementView | null;
  playerTarget: { x: number; z: number } | null;
  autoWalkRequest?: { nonce: number; waypoints: RoutePoint[] } | null;
  activeTargetBoothId?: string | null;
  activeTargetZoneId?: string | null;
  teleportNonce: number;
  teleportPos: { x: number; z: number; rotationY: number; alignCamera?: boolean } | null;
  joystickVector: { x: number; y: number };
  joystickVectorRef?: React.MutableRefObject<{ x: number; y: number }>;
  zoomRequest?: { delta: number; nonce: number };
  isMobilePortrait: boolean;
  isMobileViewport?: boolean;
  graphicsQuality?: V28GraphicsQualityMode;
  boothLodMap?: Record<string, 0 | 1 | 2>;
  remoteAvatars?: V28RemoteAvatarView[];
  npcAnimState?: V28NpcAnimState;
  isNpcSpeaking?: boolean;
  npcSessionState?: NpcSessionState;
  activeNpcBoothId?: string | null;
  activeLipSyncVideoUrl?: string | null;
  highlightedProduct?: HighlightedBoothProduct | null;
  guidedRoute?: GuidedRouteResult | null;
  activeNavWaypoints?: RoutePoint[] | null;
  onCameraYawChange?: (yaw: number) => void;
  playerName?: string;
  playerColor?: string;
  onPlayerMove?: (pos: V28PlayerState) => void;
  onFloorClick: (x: number, z: number) => void;
  onClickBoothIndicator?: (booth: V28BoothPlacementView) => void;
  onClickZoneIndicator?: (zoneId: string) => void;
  onAutoWalkComplete?: () => void;
  onAutoWalkCancel?: () => void;
  onFocusBooth: (booth: V28BoothPlacementView) => void;
  onSelectProduct: (booth: V28BoothPlacementView, product: V28Product, slotId: string) => void;
  visitedBoothIds?: ReadonlySet<string>;
  favoriteBoothIds?: ReadonlySet<string>;
  onToggleFavoriteBooth?: (booth: V28BoothPlacementView) => void;
  onClickNpc?: (booth: V28BoothPlacementView) => void;
  onboardingGuideSignal?: V28OnboardingGuideSignal | null;
  onClickWelcomeGuide?: () => void;
  onOpenDirectoryMap?: () => void;
  onFloatingJoystickVisual?: (state: FloatingJoystickVisualState) => void;
  renderRoof?: (props: { cameraMode: V28CameraMode; isMobilePortrait: boolean }) => React.ReactNode;
  renderFarProxies?: () => React.ReactNode;
  paginatedBooth?: V28BoothPlacementView | null;
}

const MC_SCENE_ASSET_VERSION = 'v=20261223';

function resolveMcSceneUrl(raw: string): string {
  if (!raw) return '';
  if (raw.includes('portrait-3d0baa65-4.jpg')) return `/mc/mc-female-portrait.jpg?${MC_SCENE_ASSET_VERSION}`;
  if (raw.includes('vid-15f57211-a.mp4') || raw.includes('vid-4f73d6c3-1.mp4')) return `/mc/mc-female-talking.mp4?${MC_SCENE_ASSET_VERSION}`;
  if (raw.startsWith('/mc/')) {
    return raw.includes('?') ? raw : `${raw}?${MC_SCENE_ASSET_VERSION}`;
  }
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) return raw;
  const base = API_BASE_URL.replace(/\/api$/, '');
  return `${base}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

const lowerVoicePillTexCache = new Map<string, THREE.CanvasTexture>();
function getCachedLowerVoicePillTexture(isSpeaking: boolean, voice: LogicalVoiceId): THREE.CanvasTexture {
  const key = `${isSpeaking ? 1 : 0}|${voice}`;
  const hit = lowerVoicePillTexCache.get(key);
  if (hit) return hit;
  const tex = createLowerVoicePillTexture(isSpeaking, voice);
  lowerVoicePillTexCache.set(key, tex);
  return tex;
}

function createLowerVoicePillTexture(isSpeaking: boolean, voice: LogicalVoiceId): THREE.CanvasTexture {
  const w = 440;
  const h = 112;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 22);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = isSpeaking ? '#10b981' : 'rgba(56, 189, 248, 0.65)';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 24px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isSpeaking ? '🔊 Đang tư vấn' : '🎙 Nghe tư vấn', w / 2, 30);

    const drawBtn = (x: number, bw: number, label: string, active: boolean) => {
      ctx.fillStyle = active ? '#0284c7' : 'rgba(51, 65, 85, 0.85)';
      ctx.beginPath();
      ctx.roundRect(x, 56, bw, 42, 14);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(label, x + bw / 2, 78);
    };
    drawBtn(20, 194, 'Miền Bắc', voice === 'vi-north');
    drawBtn(226, 194, 'Miền Nam', voice === 'vi-south');
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const HUMAN_MC_PLANE_GEOM = new THREE.PlaneGeometry(1.84, 3.28);
const HUMAN_MC_PILL_GEOM = new THREE.PlaneGeometry(1.22, 0.31);
const COTAB_DESK_LANG_GEOM = new THREE.PlaneGeometry(1.24, 0.20);

function drawFivePointStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, outerR: number, innerR: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function drawVectorFlag(ctx: CanvasRenderingContext2D, kind: 'vi' | 'en' | 'zh', x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 7);
  ctx.clip();
  if (kind === 'vi') {
    ctx.fillStyle = '#da251d';
    ctx.fillRect(x, y, w, h);
    drawFivePointStar(ctx, x + w / 2, y + h / 2 + 1, h * 0.34, h * 0.14, '#ffde00');
  } else if (kind === 'en') {
    ctx.fillStyle = '#012169';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = h * 0.22;
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + w, y + h);
    ctx.moveTo(x + w, y); ctx.lineTo(x, y + h);
    ctx.stroke();
    ctx.strokeStyle = '#c8102e';
    ctx.lineWidth = h * 0.10;
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + w, y + h);
    ctx.moveTo(x + w, y); ctx.lineTo(x, y + h);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + w * 0.38, y, w * 0.24, h);
    ctx.fillRect(x, y + h * 0.34, w, h * 0.32);
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(x + w * 0.43, y, w * 0.14, h);
    ctx.fillRect(x, y + h * 0.41, w, h * 0.18);
  } else {
    ctx.fillStyle = '#de2910';
    ctx.fillRect(x, y, w, h);
    drawFivePointStar(ctx, x + w * 0.24, y + h * 0.34, h * 0.22, h * 0.09, '#ffde00');
    drawFivePointStar(ctx, x + w * 0.43, y + h * 0.17, h * 0.08, h * 0.035, '#ffde00');
    drawFivePointStar(ctx, x + w * 0.50, y + h * 0.30, h * 0.08, h * 0.035, '#ffde00');
    drawFivePointStar(ctx, x + w * 0.50, y + h * 0.46, h * 0.08, h * 0.035, '#ffde00');
    drawFivePointStar(ctx, x + w * 0.43, y + h * 0.59, h * 0.08, h * 0.035, '#ffde00');
  }
  ctx.restore();
}

function drawVectorSpeaker(ctx: CanvasRenderingContext2D, cx: number, cy: number, muted: boolean) {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = muted ? '#f87171' : '#34d399';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 16, cy - 7);
  ctx.lineTo(cx - 7, cy - 7);
  ctx.lineTo(cx + 4, cy - 16);
  ctx.lineTo(cx + 4, cy + 16);
  ctx.lineTo(cx - 7, cy + 7);
  ctx.lineTo(cx - 16, cy + 7);
  ctx.closePath();
  ctx.fill();
  if (muted) {
    ctx.beginPath();
    ctx.moveTo(cx + 10, cy - 8); ctx.lineTo(cx + 22, cy + 8);
    ctx.moveTo(cx + 22, cy - 8); ctx.lineTo(cx + 10, cy + 8);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(cx + 6, cy, 9, -0.7, 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 6, cy, 16, -0.7, 0.7);
    ctx.stroke();
  }
  ctx.restore();
}

const cotabDeskLangTexCache = new Map<string, THREE.CanvasTexture>();
function getCotabDeskLangTexture(locale: string, muted: boolean): THREE.CanvasTexture {
  const key = `v2|${locale}|${muted ? '1' : '0'}`;
  const hit = cotabDeskLangTexCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 544;
  c.height = 88;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 544, 88);

  // Sleek dark glass strip resting cleanly along the top edge of the reception desk
  ctx.fillStyle = 'rgba(10, 18, 34, 0.90)';
  ctx.beginPath();
  ctx.roundRect(4, 4, 536, 80, 20);
  ctx.fill();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const slots: Array<'vi' | 'en' | 'zh' | 'mute'> = ['vi', 'en', 'zh', 'mute'];
  const slotW = 122;
  const gap = 8;
  const startX = 16;
  slots.forEach((id, idx) => {
    const x = startX + idx * (slotW + gap);
    const active = id === 'mute' ? !muted : locale === id;
    ctx.fillStyle = active ? 'rgba(16, 185, 129, 0.30)' : 'rgba(255, 255, 255, 0.06)';
    ctx.beginPath();
    ctx.roundRect(x, 12, slotW, 64, 14);
    ctx.fill();
    ctx.strokeStyle = active ? '#34d399' : 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = active ? 3 : 1.5;
    ctx.stroke();

    if (id === 'mute') {
      drawVectorSpeaker(ctx, x + slotW / 2 - 2, 44, muted);
    } else {
      drawVectorFlag(ctx, id, x + 22, 20, 78, 48);
    }
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cotabDeskLangTexCache.set(key, tex);
  return tex;
}

type McBgMode = 'arch' | 'transparent' | 'chroma' | 'segmented';

// Module-level shared portrait texture & mode cache so all 48 booths reuse ONE decoded GPU texture
const mcPortraitCache = new Map<string, { tex: THREE.Texture; mode: McBgMode }>();
const mcPortraitInflight = new Map<string, Promise<{ tex: THREE.Texture; mode: McBgMode } | null>>();

function loadSharedMcPortrait(src: string): Promise<{ tex: THREE.Texture; mode: McBgMode } | null> {
  const hit = mcPortraitCache.get(src);
  if (hit) return Promise.resolve(hit);
  const pending = mcPortraitInflight.get(src);
  if (pending) return pending;
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  const p = new Promise<{ tex: THREE.Texture; mode: McBgMode } | null>((resolve) => {
    loader.load(
      src,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        const mode = detectMcBackgroundMode(tex.image as CanvasImageSource | undefined);
        const entry = { tex, mode };
        mcPortraitCache.set(src, entry);
        mcPortraitInflight.delete(src);
        resolve(entry);
      },
      undefined,
      () => {
        mcPortraitInflight.delete(src);
        resolve(null);
      }
    );
  });
  mcPortraitInflight.set(src, p);
  return p;
}

function detectMcBackgroundMode(source: CanvasImageSource | null | undefined): McBgMode {
  if (!source) return 'arch';
  try {
    const sample = 24;
    const c = document.createElement('canvas');
    c.width = sample;
    c.height = sample;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return 'arch';
    ctx.drawImage(source, 0, 0, sample, sample);
    const coords = [
      [1, 1],
      [sample - 2, 1],
      [1, Math.floor(sample / 3)],
      [sample - 2, Math.floor(sample / 3)],
    ];
    let transparentCount = 0;
    let greenCount = 0;
    for (const [x, y] of coords) {
      const [r, g, b, a] = ctx.getImageData(x, y, 1, 1).data;
      if (a < 200) transparentCount++;
      else if (g > 80 && g > r * 1.18 && g > b * 1.18) greenCount++;
    }
    if (transparentCount >= 2) return 'transparent';
    if (greenCount >= 3) return 'chroma';
    return 'arch';
  } catch {
    return 'arch';
  }
}

function createMcChromaKeyMaterial(initialMap: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    toneMapped: false,
    uniforms: {
      uMap: { value: initialMap },
      uBrightness: { value: 0.58 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uBrightness;
      varying vec2 vUv;
      void main() {
        // Fast 1-tap chroma-key (5x lighter on GPU across all visible booths) with soft edge & warm natural tone
        vec4 tex = texture2D(uMap, vUv);
        float rbMax = max(tex.r, tex.b);
        float greenExcess = tex.g - rbMax;
        float alpha = 1.0 - smoothstep(0.05, 0.24, greenExcess);
        if (alpha < 0.04) discard;
        vec3 color = tex.rgb;
        if (greenExcess > 0.0) {
          color.g = min(color.g, rbMax + 0.015);
        }
        float luma = dot(color, vec3(0.299, 0.587, 0.114));
        color = mix(vec3(luma), color, 1.08);
        color = max(color, vec3(0.0));
        color *= vec3(1.02, 0.99, 0.96) * uBrightness;
        gl_FragColor = vec4(color, alpha * tex.a);
        #include <colorspace_fragment>
      }
    `,
  });
}

let cachedMcFeatherAlphaTex: THREE.CanvasTexture | null = null;
function getMcFeatherAlphaTexture(): THREE.CanvasTexture {
  if (cachedMcFeatherAlphaTex) return cachedMcFeatherAlphaTex;
  const w = 256;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    // Crisp frameless arch/pill cutout (no blurry white halo)
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(10, 10, w - 20, h - 18, [w / 2, w / 2, 18, 18]);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  cachedMcFeatherAlphaTex = tex;
  return tex;
}

function createFallbackMcTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 704;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, '#0f766e');
    grad.addColorStop(1, '#115e59');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.arc(256, 250, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(256, 540, 175, Math.PI, 0);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 38px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MC AI 24/7', 256, 610);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const MC_VOICE_OPEN_THRESHOLD = 0.045;
const MC_VOICE_CLOSE_THRESHOLD = 0.028;
const MC_SILENCE_HOLD_SEC = 0.04;
const MC_NO_WEBAUDIO_FALLBACK_SEC = 0.12;
const MC_MOUTH_LEAD_IN_SEC = 0.36;
const MC_TALK_RATE_MIN = 0.72;
const MC_TALK_RATE_MAX = 1.14;
const MC_TALK_RATE_FALLBACK = 0.92;
const MC_IDLE_BRIGHTNESS = 0.58;
const MC_TALKING_BRIGHTNESS = 0.58;

/** Calibrated from real BE/data/v28_audio syllable peak rates (vi-north 7.74/s, en 7.64/s, vi-south 7.52/s, zh 7.15/s). */
function getLocaleLipSpeedMult(uiLocale: string, selectedVoice?: string): number {
  if (uiLocale === 'en') return 1.14;
  if (uiLocale === 'zh') return 1.06;
  return selectedVoice === 'vi-north' ? 1.16 : 1.12;
}

let cachedMcBackdropShadowTex: THREE.CanvasTexture | null = null;
function getMcBackdropShadowTexture(): THREE.CanvasTexture {
  if (cachedMcBackdropShadowTex) return cachedMcBackdropShadowTex;
  const w = 256;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.52, w * 0.08, w * 0.5, h * 0.52, w * 0.48);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.46)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.18)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  cachedMcBackdropShadowTex = tex;
  return tex;
}

function resolveMcEnvTint(theme?: string): string {
  switch (theme) {
    case 'nha_trang_beach':
      return '#fff9ef';
    case 'hoi_an_old_town':
      return '#fff2dc';
    case 'da_lat_highland':
      return '#f3f9ff';
    case 'countryside_village':
    case 'mekong_floating_market':
      return '#fffaf0';
    default:
      return '#ffffff';
  }
}

const HumanAiMc3D: React.FC<{
  portraitUrl: string;
  talkingVideoUrl: string;
  lipSyncVideoUrl?: string | null;
  isSpeaking: boolean;
  lookTargetLocalX?: number | null;
  tintColor?: string;
  mcLocalOffset?: readonly [number, number, number];
  mcRotationY?: number;
  voicePillOffset?: readonly [number, number, number];
  basePosition?: [number, number, number];
  baseScale?: number;
  pillPosition?: [number, number, number];
  pillScale?: number;
  hideBackdropShadow?: boolean;
  showDeskLangControls?: boolean;
  onActivate: () => void;
}> = React.memo(({
  portraitUrl,
  talkingVideoUrl,
  lipSyncVideoUrl,
  isSpeaking,
  lookTargetLocalX = null,
  tintColor = '#ffffff',
  mcLocalOffset,
  mcRotationY,
  voicePillOffset,
  basePosition,
  baseScale = 1,
  pillPosition,
  pillScale = 1,
  hideBackdropShadow = false,
  showDeskLangControls = false,
  onActivate,
}) => {
  const resolvedBasePos: [number, number, number] = basePosition
    ? basePosition
    : mcLocalOffset
      ? [mcLocalOffset[0], mcLocalOffset[1] + 2.44, mcLocalOffset[2]]
      : [0, 2.44, -0.84];
  const resolvedPillPos: [number, number, number] = pillPosition
    ? pillPosition
    : voicePillOffset
      ? [voicePillOffset[0], voicePillOffset[1], voicePillOffset[2]]
      : [-1.25, 0.44, 0.78];

  const voiceSnapshot = useGlobalVoiceSnapshot();
  const [uiLocale] = useUiLocale();
  const [deskMuted, setDeskMuted] = useState(false);
  useEffect(() => {
    const onMuteSync = (ev: Event) => {
      const m = Boolean((ev as CustomEvent<{ muted?: boolean }>).detail?.muted);
      setDeskMuted(m);
    };
    window.addEventListener('v28-npc-mute-state', onMuteSync);
    return () => window.removeEventListener('v28-npc-mute-state', onMuteSync);
  }, []);
  const [portraitTex, setPortraitTex] = useState<THREE.Texture | null>(null);
  const [mcBgMode, setMcBgMode] = useState<McBgMode>('chroma');
  const portraitTexRef = useRef<THREE.Texture | null>(null);
  const matRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const chromaMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const mcMotionGroupRef = useRef<THREE.Group | null>(null);
  const lastTalkingActiveRef = useRef<boolean>(false);
  const transitionPulseRef = useRef<number>(1.0);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const videoTexRef = useRef<THREE.VideoTexture | null>(null);
  const videoReadyRef = useRef<boolean>(false);
  const isExactLipSyncRef = useRef<boolean>(false);

  // Automatic MediaPipe person-cutout refs (mutated in useFrame for zero React re-renders)
  const segmenterRef = useRef<Awaited<ReturnType<typeof getMcPersonSegmenter>>>(null);
  const segMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const portraitCutoutCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const portraitCutoutTexRef = useRef<THREE.CanvasTexture | null>(null);
  const videoCutoutCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoCutoutTexRef = useRef<THREE.CanvasTexture | null>(null);
  const lastVideoSegTimeRef = useRef<number>(-1);
  const lastSegClockRef = useRef<number>(0);

  // Amplitude-driven lip-sync state (mutated in useFrame to avoid React re-renders)
  const smoothedAmpRef = useRef<number>(0);
  const voiceActiveRef = useRef<boolean>(false);
  const silenceTimerRef = useRef<number>(0);
  const noWebAudioTimerRef = useRef<number>(0);

  useEffect(() => {
    const src = resolveMcSceneUrl(portraitUrl);
    if (!src) {
      portraitTexRef.current = null;
      setPortraitTex(null);
      return;
    }
    let cancelled = false;
    void loadSharedMcPortrait(src).then((entry) => {
      if (cancelled) return;
      if (!entry) {
        portraitTexRef.current = null;
        setPortraitTex(null);
        return;
      }
      const { tex, mode: detectedMode } = entry;
      portraitTexRef.current = tex;
      setMcBgMode(detectedMode);
      setPortraitTex(tex);

      // Auto-segment regular MC portraits using MediaPipe Selfie Segmenter so users don't need CapCut
      if (detectedMode === 'arch') {
        void getMcPersonSegmenter().then((seg) => {
          if (cancelled || !seg) return;
          segmenterRef.current = seg;
          if (!segMaskCanvasRef.current) segMaskCanvasRef.current = document.createElement('canvas');
          if (!portraitCutoutCanvasRef.current) portraitCutoutCanvasRef.current = document.createElement('canvas');
          const img = tex.image as HTMLImageElement | HTMLCanvasElement;
          const ok = renderSegmentedPersonFrame(
            seg,
            img,
            portraitCutoutCanvasRef.current,
            segMaskCanvasRef.current
          );
          if (!cancelled && ok) {
            portraitCutoutTexRef.current?.dispose();
            const cutTex = new THREE.CanvasTexture(portraitCutoutCanvasRef.current);
            cutTex.colorSpace = THREE.SRGBColorSpace;
            cutTex.needsUpdate = true;
            portraitCutoutTexRef.current = cutTex;
            setMcBgMode('segmented');
          }
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [portraitUrl]);

  useEffect(() => {
    const exactLipSyncSrc = lipSyncVideoUrl ? resolveMcSceneUrl(lipSyncVideoUrl) : '';
    const vSrc = exactLipSyncSrc || resolveMcSceneUrl(talkingVideoUrl);
    const exactMode = Boolean(exactLipSyncSrc);
    isExactLipSyncRef.current = exactMode;

    if (!isSpeaking || !vSrc) {
      videoElRef.current = null;
      videoTexRef.current = null;
      videoReadyRef.current = false;
      smoothedAmpRef.current = 0;
      voiceActiveRef.current = false;
      silenceTimerRef.current = 0;
      noWebAudioTimerRef.current = 0;
      return;
    }
    let cancelled = false;
    const vid = document.createElement('video');
    vid.src = vSrc;
    vid.muted = true;
    vid.loop = !exactMode;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.crossOrigin = 'anonymous';
    vid.style.position = 'fixed';
    vid.style.left = '0px';
    vid.style.top = '0px';
    vid.style.width = '4px';
    vid.style.height = '4px';
    vid.style.opacity = '0.01';
    vid.style.pointerEvents = 'none';
    vid.style.zIndex = '-1';
    document.body.appendChild(vid);

    const tex = new THREE.VideoTexture(vid);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;

    videoElRef.current = vid;
    videoTexRef.current = tex;
    videoReadyRef.current = false;
    smoothedAmpRef.current = 0;
    voiceActiveRef.current = false;
    silenceTimerRef.current = 0;
    noWebAudioTimerRef.current = 0;

    const markReady = () => {
      if (!cancelled) {
        if (!exactMode && Number.isFinite(vid.duration) && vid.duration > MC_MOUTH_LEAD_IN_SEC + 0.5) {
          try {
            vid.currentTime = MC_MOUTH_LEAD_IN_SEC;
          } catch {
            // ignore seek error
          }
        }
        videoReadyRef.current = true;
      }
    };
    vid.addEventListener('loadeddata', markReady, { once: true });
    vid.addEventListener('canplay', markReady, { once: true });
    vid.load();

    return () => {
      cancelled = true;
      videoElRef.current = null;
      videoTexRef.current = null;
      videoReadyRef.current = false;
      vid.pause();
      vid.src = '';
      vid.remove();
      tex.dispose();
    };
  }, [isSpeaking, talkingVideoUrl, lipSyncVideoUrl]);

  const pillTex = useMemo(
    () => getCachedLowerVoicePillTexture(isSpeaking, voiceSnapshot.selectedVoice),
    [isSpeaking, voiceSnapshot.selectedVoice]
  );
  const deskLangTex = useMemo(
    () => (showDeskLangControls ? getCotabDeskLangTexture(uiLocale, deskMuted) : null),
    [showDeskLangControls, uiLocale, deskMuted]
  );
  const fallbackTex = useMemo(() => createFallbackMcTexture(), []);
  const featherAlphaTex = useMemo(() => getMcFeatherAlphaTexture(), []);

  useEffect(() => () => fallbackTex.dispose(), [fallbackTex]);

  useEffect(() => {
    return () => {
      portraitCutoutTexRef.current?.dispose();
      portraitCutoutTexRef.current = null;
      videoCutoutTexRef.current?.dispose();
      videoCutoutTexRef.current = null;
    };
  }, []);

  const mcShadowTex = useMemo(() => getMcBackdropShadowTexture(), []);

  /**
   * Returns a live person-cutout CanvasTexture for the talking video when MediaPipe segmentation is active,
   * throttled to ~18 FPS so weak PCs stay smooth while hair/shoulders remain cleanly separated.
   */
  const resolveTalkingTexture = (
    vid: HTMLVideoElement,
    fallbackVTex: THREE.VideoTexture,
    elapsedSec: number
  ): THREE.Texture => {
    const seg = segmenterRef.current;
    if (mcBgMode !== 'segmented' || !seg) return fallbackVTex;
    if (!segMaskCanvasRef.current) segMaskCanvasRef.current = document.createElement('canvas');
    if (!videoCutoutCanvasRef.current) videoCutoutCanvasRef.current = document.createElement('canvas');
    if (
      elapsedSec - lastSegClockRef.current >= 0.055 ||
      Math.abs(vid.currentTime - lastVideoSegTimeRef.current) > 0.04
    ) {
      lastSegClockRef.current = elapsedSec;
      lastVideoSegTimeRef.current = vid.currentTime;
      const ok = renderSegmentedPersonFrame(
        seg,
        vid,
        videoCutoutCanvasRef.current,
        segMaskCanvasRef.current
      );
      if (ok) {
        if (!videoCutoutTexRef.current) {
          const cutTex = new THREE.CanvasTexture(videoCutoutCanvasRef.current);
          cutTex.colorSpace = THREE.SRGBColorSpace;
          videoCutoutTexRef.current = cutTex;
        }
        videoCutoutTexRef.current.needsUpdate = true;
      }
    }
    return videoCutoutTexRef.current || portraitCutoutTexRef.current || fallbackVTex;
  };

  // Synchronize talking video & portrait texture:
  // - Cách 1 (exact lipSyncVideoUrl): timecode-locked 1:1 to npcWebAudioPlayer.getCurrentOffsetSec()
  // - Cách 2 (fallback): amplitude-gated talking video at calm cadence
  const applyMcTexture = (tex: THREE.Texture, talkingNow = false) => {
    const mat = matRef.current;
    if (mat && mat.map !== tex) {
      mat.map = tex;
      mat.needsUpdate = true;
    }
    const cMat = chromaMatRef.current;
    if (cMat) {
      if (cMat.uniforms.uMap.value !== tex) {
        cMat.uniforms.uMap.value = tex;
      }
      // Gently soften brightness while talking video is playing so MC looks natural without harshness
      cMat.uniforms.uBrightness.value = talkingNow ? MC_TALKING_BRIGHTNESS : MC_IDLE_BRIGHTNESS;
    }
  };

  useFrame(({ clock }, rawDelta) => {
    const elapsed = clock.getElapsedTime();
    const safeDelta = Math.min(Math.max(rawDelta, 0.001), 0.1);

    // Group 1 Naturalism: Voice-reactive emphasis, layered organic sway/breath & product look-at
    const mg = mcMotionGroupRef.current;
    if (mg) {
      const speakingMotion = isSpeaking && voiceActiveRef.current;
      const liveAmp = speakingMotion ? THREE.MathUtils.clamp(smoothedAmpRef.current, 0, 1) : 0;
      const ampEnergy = Math.min(1, liveAmp * 1.8);
      const breath = Math.sin(elapsed * 1.9) * 0.75 + Math.sin(elapsed * 0.83 + 0.6) * 0.25;
      const sway = Math.sin(elapsed * 1.15) * 0.7 + Math.sin(elapsed * 0.47 + 1.3) * 0.3;
      const microTilt = Math.sin(elapsed * 2.7 + 0.4) * ampEnergy;
      const targetRotY =
        speakingMotion && lookTargetLocalX !== null
          ? THREE.MathUtils.clamp(lookTargetLocalX * 0.14, -0.26, 0.26)
          : sway * 0.04;
      const targetPosX =
        speakingMotion && lookTargetLocalX !== null
          ? THREE.MathUtils.clamp(lookTargetLocalX * 0.08, -0.16, 0.16)
          : sway * 0.015;
      const lookAlpha = 1 - Math.exp(-4.6 * safeDelta);
      const motionAlpha = 1 - Math.exp(-6.5 * safeDelta);
      mg.rotation.y = THREE.MathUtils.lerp(mg.rotation.y, (mcRotationY ?? 0) + targetRotY, lookAlpha);
      mg.position.x = THREE.MathUtils.lerp(mg.position.x, resolvedBasePos[0] + targetPosX * baseScale, lookAlpha);

      const targetRotX = speakingMotion ? -0.03 * ampEnergy + Math.sin(elapsed * 3.4) * 0.02 * ampEnergy : 0;
      const targetRotZ =
        sway * (speakingMotion ? 0.042 : 0.018) + microTilt * 0.03;
      const targetPosY =
        resolvedBasePos[1] +
        (speakingMotion
          ? Math.sin(elapsed * 2.8) * 0.014 + ampEnergy * 0.03
          : breath * 0.01) *
          baseScale;
      mg.rotation.x = THREE.MathUtils.lerp(mg.rotation.x, targetRotX, motionAlpha);
      mg.rotation.z = THREE.MathUtils.lerp(mg.rotation.z, targetRotZ, motionAlpha);
      mg.position.y = THREE.MathUtils.lerp(mg.position.y, targetPosY, motionAlpha);

      // Keep opacity steady so stopping speech never causes a sudden flash/jerk
      lastTalkingActiveRef.current = speakingMotion;
      transitionPulseRef.current = THREE.MathUtils.lerp(
        transitionPulseRef.current,
        1.0,
        1 - Math.exp(-12 * safeDelta)
      );
      if (matRef.current) {
        matRef.current.opacity = transitionPulseRef.current;
      }

      const targetScaleY = baseScale * (1 + breath * (speakingMotion ? 0.022 : 0.014) + ampEnergy * 0.02);
      const nextScaleY = THREE.MathUtils.lerp(mg.scale.y, targetScaleY, motionAlpha);
      mg.scale.set(baseScale, nextScaleY, baseScale);
    }

    if (!matRef.current && !chromaMatRef.current) return;

    const idleTex =
      (mcBgMode === 'segmented' && portraitCutoutTexRef.current) ||
      portraitTexRef.current ||
      fallbackTex;
    const vid = videoElRef.current;
    const vTex = videoTexRef.current;
    // Stay locked on the paused video frame once loaded so stopping/pausing NEVER shifts color or pose!
    const steadyPausedTex = videoReadyRef.current && vTex ? vTex : idleTex;

    if (!isSpeaking || npcWebAudioPlayer.isPausedByUser() || !vid || !vTex || !videoReadyRef.current) {
      voiceActiveRef.current = false;
      smoothedAmpRef.current = 0;
      silenceTimerRef.current = 0;
      noWebAudioTimerRef.current = 0;
      if (vid && !vid.paused) {
        vid.pause();
        try {
          if (vid.currentTime > 0.05) vid.currentTime = 0;
        } catch {
          // ignore
        }
      }
      applyMcTexture(steadyPausedTex, false);
      return;
    }

    const audioState = npcWebAudioPlayer.getDebugState();

    // Cách 1: Exact fal.ai lip-sync MP4 locked 1:1 to Web Audio playback timecode
    // (When foreign EN/ZH HTMLAudioElement plays, hasActiveSource is false so fall through to calm talking cadence)
    if (isExactLipSyncRef.current && audioState.hasActiveSource) {
      if (Math.abs(vid.playbackRate - 1.0) > 0.02) {
        vid.playbackRate = 1.0;
      }
      const audioOffset = npcWebAudioPlayer.getCurrentOffsetSec();
      const hasDur = Number.isFinite(vid.duration) && vid.duration > 0.1;
      if (!hasDur || audioOffset < vid.duration - 0.05) {
        if (Math.abs(vid.currentTime - audioOffset) > 0.14) {
          try {
            vid.currentTime = audioOffset;
          } catch {
            // ignore seek while buffering
          }
        }
        if (vid.paused) {
          vid.play().catch(() => {});
        }
        applyMcTexture(resolveTalkingTexture(vid, vTex, clock.getElapsedTime()), true);
        return;
      }
      if (!vid.paused) {
        vid.pause();
      }
      applyMcTexture(steadyPausedTex, false);
      return;
    }

    const delta = Math.min(Math.max(rawDelta, 0.001), 0.1);

    if (audioState.hasActiveSource && !audioState.muted) {
      noWebAudioTimerRef.current = 0;
      const inPreRoll = npcWebAudioPlayer.isInPreRoll();
      const rawAmp = inPreRoll ? 0.35 : npcWebAudioPlayer.getAudioAmplitude();
      const smoothRate = rawAmp > smoothedAmpRef.current ? 36 : 14;
      const alpha = Math.min(1, delta * smoothRate);
      const amp = smoothedAmpRef.current + (rawAmp - smoothedAmpRef.current) * alpha;
      smoothedAmpRef.current = amp;

      if (inPreRoll || amp >= MC_VOICE_OPEN_THRESHOLD) {
        silenceTimerRef.current = 0;
        voiceActiveRef.current = true;
      } else if (amp <= MC_VOICE_CLOSE_THRESHOLD) {
        silenceTimerRef.current += delta;
        if (silenceTimerRef.current >= MC_SILENCE_HOLD_SEC) {
          voiceActiveRef.current = false;
        }
      }

      const localeLipSpeedMult = getLocaleLipSpeedMult(uiLocale, voiceSnapshot.selectedVoice);

      if (voiceActiveRef.current) {
        const energyNorm = Math.pow(Math.min(1, amp * 1.35), 0.85);
        const baseTargetRate = Math.max(
          MC_TALK_RATE_MIN,
          Math.min(MC_TALK_RATE_MAX, MC_TALK_RATE_MIN + energyNorm * (MC_TALK_RATE_MAX - MC_TALK_RATE_MIN))
        );
        const targetRate = Math.min(2.2, baseTargetRate * localeLipSpeedMult);
        const smoothedRate = THREE.MathUtils.lerp(
          vid.playbackRate,
          targetRate,
          1 - Math.exp(-8.5 * delta)
        );
        if (Math.abs(vid.playbackRate - smoothedRate) > 0.015) {
          vid.playbackRate = smoothedRate;
        }
        if (vid.paused) {
          vid.play().catch(() => {});
        }
        applyMcTexture(resolveTalkingTexture(vid, vTex, clock.getElapsedTime()), true);
      } else {
        if (!vid.paused) {
          vid.pause();
        }
        applyMcTexture(steadyPausedTex, false);
      }
    } else {
      // Only allow fallback cadence for non-WebAudio HTMLAudioElement playback (foreign booths without WebAudio)
      // NEVER blindly animate lips on VI or when muted / between WebAudio clips!
      if (uiLocale === 'vi' || audioState.muted) {
        voiceActiveRef.current = false;
        smoothedAmpRef.current = 0;
        noWebAudioTimerRef.current = 0;
        if (!vid.paused) {
          vid.pause();
        }
        applyMcTexture(steadyPausedTex, false);
        return;
      }
      const localeLipSpeedMult = getLocaleLipSpeedMult(uiLocale, voiceSnapshot.selectedVoice);
      noWebAudioTimerRef.current += delta;
      if (noWebAudioTimerRef.current >= MC_NO_WEBAUDIO_FALLBACK_SEC) {
        const fallbackRate = Math.min(2.2, MC_TALK_RATE_FALLBACK * localeLipSpeedMult);
        if (Math.abs(vid.playbackRate - fallbackRate) > 0.03) {
          vid.playbackRate = fallbackRate;
        }
        if (vid.paused) {
          vid.play().catch(() => {});
        }
        applyMcTexture(resolveTalkingTexture(vid, vTex, clock.getElapsedTime()), true);
      } else {
        if (!vid.paused) {
          vid.pause();
        }
        applyMcTexture(steadyPausedTex, false);
      }
    }
  });

  const initialTex =
    (mcBgMode === 'segmented' && portraitCutoutTexRef.current) ||
    portraitTex ||
    fallbackTex;
  const chromaShaderMat = useMemo(() => {
    if (mcBgMode !== 'chroma') return null;
    return createMcChromaKeyMaterial(initialTex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mcBgMode]);

  useEffect(() => {
    chromaMatRef.current = chromaShaderMat;
    if (chromaShaderMat) {
      chromaShaderMat.uniforms.uMap.value = portraitTexRef.current || fallbackTex;
    }
    return () => {
      chromaShaderMat?.dispose();
      if (chromaMatRef.current === chromaShaderMat) {
        chromaMatRef.current = null;
      }
    };
  }, [chromaShaderMat, fallbackTex]);

  return (
    <group visible={Boolean(portraitTex)}>
      {/* Human AI MC Presenter behind the red-cloth table (auto cutout + breathing + look-at + backdrop shadow) */}
      <group
        ref={mcMotionGroupRef}
        position={resolvedBasePos}
        rotation={[0, mcRotationY ?? 0, 0]}
        scale={[baseScale, baseScale, baseScale]}
        onClick={(e) => {
          e.stopPropagation();
          onActivate();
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
        {/* Soft studio drop shadow cast on booth backdrop behind MC */}
        {!hideBackdropShadow && (
          <mesh
            position={[0.04, -0.02, -0.10]}
            scale={[1.18, 1.04, 1]}
            geometry={HUMAN_MC_PLANE_GEOM}
          >
            <meshBasicMaterial map={mcShadowTex} transparent opacity={0.48} depthWrite={false} />
          </mesh>
        )}
        <mesh key={`mc-mesh-${mcBgMode}`} position={[0, 0, 0.024]} geometry={HUMAN_MC_PLANE_GEOM}>
          {mcBgMode === 'chroma' && chromaShaderMat ? (
            <primitive object={chromaShaderMat} attach="material" />
          ) : (
            <meshBasicMaterial
              key={`mc-mat-${mcBgMode}`}
              ref={matRef}
              map={initialTex}
              color={tintColor}
              alphaMap={mcBgMode === 'transparent' || mcBgMode === 'segmented' ? undefined : featherAlphaTex}
              transparent
              alphaTest={mcBgMode === 'transparent' || mcBgMode === 'segmented' ? 0.05 : 0.5}
              toneMapped={false}
            />
          )}
        </mesh>
      </group>

      {/* Khoanh 9: Language flags (VI / EN / ZH) + Speaker mute bar mounted right on COTAB reception desk */}
      {showDeskLangControls && deskLangTex && (
        <group
          position={[resolvedPillPos[0] + 0.05, resolvedPillPos[1] + 0.27, resolvedPillPos[2] + 0.03]}
          rotation={[0, 0.30, 0]}
          scale={[pillScale, pillScale, pillScale]}
        >
          <mesh
            geometry={COTAB_DESK_LANG_GEOM}
            onClick={(e) => {
              e.stopPropagation();
              const ux = e.uv?.x ?? 0.5;
              if (ux < 0.25) {
                setUiLocale('vi');
              } else if (ux < 0.50) {
                setUiLocale('en');
              } else if (ux < 0.75) {
                setUiLocale('zh');
              } else {
                window.dispatchEvent(new CustomEvent('v28-toggle-npc-mute'));
              }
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
            <meshBasicMaterial map={deskLangTex} transparent side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
        </group>
      )}

      {/* Voice selector pill mounted flat on front-left OUTSIDE scaled red tablecloth (Vietnamese only) */}
      {uiLocale === 'vi' && (
        <group
          position={showDeskLangControls ? [resolvedPillPos[0] + 0.05, resolvedPillPos[1] + 0.02, resolvedPillPos[2] + 0.03] : resolvedPillPos}
          rotation={showDeskLangControls ? [0, 0.30, 0] : [0, mcRotationY ?? 0, 0]}
          scale={[pillScale, pillScale, pillScale]}
        >
          <mesh
            geometry={HUMAN_MC_PILL_GEOM}
            onClick={(e) => {
              if ((e.uv?.y ?? 1) < 0.48) {
                e.stopPropagation();
                npcWebAudioPlayer.unlockFromUserGesture();
                const nextVoice: LogicalVoiceId = (e.uv?.x ?? 0.5) < 0.5 ? 'vi-north' : 'vi-south';
                globalVoiceManager.switchVoice(nextVoice);
                return;
              }
              e.stopPropagation();
              onActivate();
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
            <meshBasicMaterial map={pillTex} transparent side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
        </group>
      )}
    </group>
  );
});

function createZoneBannerTexture(code: string, displayName: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(0, 0, 112, 128);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 48px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, 56, 64);
  ctx.textAlign = 'left';
  let fontSize = 34;
  const maxW = 356;
  const raw = (displayName || '').trim();
  ctx.font = `bold ${fontSize}px system-ui, sans-serif`;
  while (fontSize > 22 && ctx.measureText(raw).width > maxW) {
    fontSize -= 2;
    ctx.font = `bold ${fontSize}px system-ui, sans-serif`;
  }
  let label = raw;
  if (ctx.measureText(label).width > maxW) {
    while (label.length > 4 && ctx.measureText(`${label}…`).width > maxW) {
      label = label.slice(0, -1).trimEnd();
    }
    label = `${label}…`;
  }
  ctx.fillText(label, 134, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

const ZONE_BANNER_BACK_GEOM = new THREE.BoxGeometry(5.44, 1.39, 0.04);
const ZONE_BANNER_FACE_GEOM = new THREE.PlaneGeometry(5.4, 1.35);
const ZONE_BANNER_BACK_MAT = new THREE.MeshBasicMaterial({ color: '#0f172a', toneMapped: false });

const ZONE_NAME_I18N: Record<string, { en: string; zh: string }> = {
  'khu nông nghiệp': { en: 'Agriculture Zone', zh: '农业区' },
  'nông nghiệp': { en: 'Agriculture', zh: '农业' },
  'khu thực phẩm & đồ uống': { en: 'Food & Beverage Zone', zh: '食品饮料区' },
  'thực phẩm & đồ uống': { en: 'Food & Beverage', zh: '食品饮料' },
  'khu thủ công mỹ nghệ': { en: 'Handicrafts Zone', zh: '手工艺品区' },
  'thủ công mỹ nghệ': { en: 'Handicrafts', zh: '手工艺品' },
  'khu đặc sản vùng miền': { en: 'Regional Specialties Zone', zh: '地方特产区' },
  'đặc sản vùng miền': { en: 'Regional Specialties', zh: '地方特产' },
  'khu thương mại điện tử': { en: 'E-Commerce Zone', zh: '电商展区' },
  'thương mại điện tử': { en: 'E-Commerce', zh: '电商' },
  'khu công nghệ': { en: 'Technology Zone', zh: '科技展区' },
  'công nghệ': { en: 'Technology', zh: '科技' },
  'khu thời trang': { en: 'Fashion Zone', zh: '时尚展区' },
  'thời trang': { en: 'Fashion', zh: '时尚' },
  'khu sức khỏe & làm đẹp': { en: 'Health & Beauty Zone', zh: '健康美容区' },
  'sức khỏe & làm đẹp': { en: 'Health & Beauty', zh: '健康美容' },
  'khu gia dụng': { en: 'Home & Living Zone', zh: '家居生活区' },
  'gia dụng': { en: 'Home & Living', zh: '家居生活' },
  'khu ocop': { en: 'OCOP Zone', zh: '一乡一品区' },
  'khu du lịch': { en: 'Tourism Zone', zh: '旅游展区' },
  'du lịch': { en: 'Tourism', zh: '旅游' },
  'khu giáo dục': { en: 'Education Zone', zh: '教育展区' },
  'giáo dục': { en: 'Education', zh: '教育' },
  'khu năng lượng': { en: 'Energy Zone', zh: '能源展区' },
  'khu xanh': { en: 'Green Zone', zh: '绿色展区' },
};

function translateZoneNameFast(displayName: string, locale: string): string {
  if (locale === 'vi') return displayName;
  const key = displayName.trim().toLowerCase();
  const hit = ZONE_NAME_I18N[key];
  if (hit) return locale === 'zh' ? hit.zh : hit.en;
  // Also match without leading "Khu "
  const stripped = key.replace(/^khu\s+/i, '');
  const hit2 = ZONE_NAME_I18N[stripped];
  if (hit2) return locale === 'zh' ? `${hit2.zh}区` : `${hit2.en} Zone`;
  return '';
}

const ZoneBanner: React.FC<{ zone: V28ZoneRecord }> = React.memo(({ zone }) => {
  const [uiLocale] = useUiLocale();
  const fastName = translateZoneNameFast(zone.displayName, uiLocale);
  const autoTranslated = useTranslatedText(fastName ? '' : zone.displayName, uiLocale);
  const finalLabel =
    uiLocale === 'vi' ? zone.displayName : fastName || autoTranslated || zone.displayName;
  const tex = useMemo(
    () => createZoneBannerTexture(zone.code, finalLabel),
    [zone.code, finalLabel]
  );
  useEffect(() => () => tex.dispose(), [tex]);
  const cx = (zone.bounds.minX + zone.bounds.maxX) / 2;
  const cz = (zone.bounds.minZ + zone.bounds.maxZ) / 2;
  const matKey = `${zone.id}:${uiLocale}:${finalLabel}`;
  return (
    <group position={[cx, 6.2, cz]}>
      {/* Thin backing slab so both front and back faces read forward without mirroring */}
      <mesh geometry={ZONE_BANNER_BACK_GEOM} material={ZONE_BANNER_BACK_MAT} />
      <mesh position={[0, 0, 0.025]} geometry={ZONE_BANNER_FACE_GEOM}>
        <meshBasicMaterial key={`f:${matKey}`} map={tex} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, -0.025]} rotation={[0, Math.PI, 0]} geometry={ZONE_BANNER_FACE_GEOM}>
        <meshBasicMaterial key={`b:${matKey}`} map={tex} toneMapped={false} />
      </mesh>
    </group>
  );
});

const RemoteAvatarsLayer: React.FC<{ avatars: V28RemoteAvatarView[] }> = React.memo(({ avatars }) => {
  if (avatars.length === 0) return null;
  return (
    <group name="V28RemoteV27Visitors">
      {avatars.map((av) => (
        <AvatarCharacter
          key={av.sessionId}
          name={av.name}
          color={av.color || '#10b981'}
          position={[av.x, 0, av.z]}
          rotationY={av.rotationY}
          state="idle"
        />
      ))}
    </group>
  );
});

interface InnerSceneProps extends DynamicExhibitionSceneProps { }

const InnerDynamicScene: React.FC<InnerSceneProps> = ({
  world,
  cameraMode,
  firstPersonMode = false,
  immersivePortraitMode = false,
  focusedBooth,
  paginatedBooth = null,
  playerTarget,
  autoWalkRequest = null,
  activeTargetBoothId = null,
  activeTargetZoneId = null,
  teleportNonce,
  teleportPos,
  joystickVector,
  joystickVectorRef,
  zoomRequest,
  isMobilePortrait,
  isMobileViewport = false,
  graphicsQuality = 'auto',
  boothLodMap,
  remoteAvatars = [],
  npcAnimState = 'idle',
  isNpcSpeaking = false,
  npcSessionState = 'IDLE',
  activeNpcBoothId = null,
  activeLipSyncVideoUrl = null,
  highlightedProduct = null,
  guidedRoute = null,
  activeNavWaypoints = null,
  onCameraYawChange,
  playerName = 'Khách V28',
  playerColor = '#0ea5e9',
  onPlayerMove,
  onFloorClick,
  onClickBoothIndicator,
  onClickZoneIndicator,
  onAutoWalkComplete,
  onAutoWalkCancel,
  onFocusBooth,
  onSelectProduct,
  visitedBoothIds,
  favoriteBoothIds,
  onToggleFavoriteBooth,
  onClickNpc,
  onboardingGuideSignal = null,
  onClickWelcomeGuide,
  onOpenDirectoryMap,
  onFloatingJoystickVisual,
  renderRoof,
  renderFarProxies,
}) => {
  const { camera, gl, size, scene, setEvents } = useThree();

  // Fast 1-2s boot: when landing directly on a focused booth, render ONLY that booth first,
  // then hydrate the remaining 47 booths & decorative layers 900ms later once the booth is visible!
  // Immersive Portrait Mode (Real View 1.7m eye-level 3/4 look-around)
  const immersiveLookRef = useRef<{ panX: number; panY: number }>({ panX: -2.55, panY: 0.14 });
  useEffect(() => {
    if (!immersivePortraitMode) {
      immersiveLookRef.current = { panX: -2.55, panY: 0.14 };
      return;
    }
    const el = gl.domElement;
    let drag: { lastX: number; lastY: number } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        drag = null;
        return;
      }
      drag = { lastX: e.touches[0].clientX, lastY: e.touches[0].clientY };
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!drag || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - drag.lastX;
      const dy = t.clientY - drag.lastY;
      drag.lastX = t.clientX;
      drag.lastY = t.clientY;
      // Natural drag-to-look across reception desk, MC, fruit showcase & B2B lounge
      immersiveLookRef.current.panX = THREE.MathUtils.clamp(
        immersiveLookRef.current.panX - dx * 0.011,
        -3.10,
        2.85
      );
      immersiveLookRef.current.panY = THREE.MathUtils.clamp(
        immersiveLookRef.current.panY + dy * 0.0045,
        -0.35,
        1.15
      );
    };
    const onTouchEnd = () => {
      drag = null;
    };
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [immersivePortraitMode, gl.domElement]);

  const [sceneHydrated, setSceneHydrated] = useState<boolean>(() => !(cameraMode === 'focus' && Boolean(focusedBooth)));
  useEffect(() => {
    if (sceneHydrated) return;
    if (cameraMode !== 'focus') {
      setSceneHydrated(true);
      return;
    }
    const t = window.setTimeout(() => setSceneHydrated(true), 900);
    return () => window.clearTimeout(t);
  }, [sceneHydrated, cameraMode]);

  // Task 2: Incremental non-blocking shader prewarm & NPC master preload after initial scene mount
  useEffect(() => {
    let cancelled = false;
    const renderer = gl as THREE.WebGLRenderer & {
      compileAsync?: (s: THREE.Scene, c: THREE.Camera) => Promise<unknown>;
    };
    const timer1 = window.setTimeout(() => {
      void preloadSharedNpcMaster(0).then((npcScene) => {
        if (cancelled || typeof renderer.compileAsync !== 'function') return;
        const warmupGroup = createBoothMaterialWarmupGroup();
        warmupGroup.position.set(0, -500, 0);
        warmupGroup.traverse((o) => { o.frustumCulled = false; });
        if (npcScene) {
          npcScene.position.set(0, -500, 0);
          scene.add(npcScene);
        }
        scene.add(warmupGroup);
        void renderer.compileAsync(scene, camera).finally(() => {
          scene.remove(warmupGroup);
          disposeBoothMaterialWarmupGroup(warmupGroup);
          if (npcScene) {
            scene.remove(npcScene);
            npcScene.position.set(0, 0, 0);
          }
        }).catch(() => { });
      });
    }, 2800);
    const timer2 = window.setTimeout(() => {
      if (!cancelled && typeof renderer.compileAsync === 'function') {
        void renderer.compileAsync(scene, camera).catch(() => { });
      }
    }, 4500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
    };
  }, [gl, scene, camera, world.versionId]);
  const graphicsProfile = useMemo(
    () => resolveV28GraphicsProfile(graphicsQuality, isMobileViewport || isMobilePortrait),
    [graphicsQuality, isMobileViewport, isMobilePortrait]
  );
  const internalJoystickRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const activeJoystickRef = joystickVectorRef ?? internalJoystickRef;
  const onFloatingJoystickVisualRef = useRef(onFloatingJoystickVisual);
  onFloatingJoystickVisualRef.current = onFloatingJoystickVisual;
  const gestureControllerRef = useRef<V28MultiTouchGestureController | null>(null);
  const avatarRef = useRef<THREE.Group>(null);
  const playerPosRef = useRef<V28PlayerState & { state: 'idle' | 'walk' }>({
    x: world.spawnPoint.x,
    z: world.spawnPoint.z,
    rotationY: world.spawnPoint.rotationY,
    state: 'idle',
  });
  const keysRef = useRef<Record<string, boolean>>({});
  const jumpYRef = useRef<number>(0);
  const jumpVyRef = useRef<number>(0);
  const moveTargetRef = useRef<{ x: number; z: number } | null>(null);
  const autoWalkQueueRef = useRef<RoutePoint[]>([]);
  const onAutoWalkCompleteRef = useRef(onAutoWalkComplete);
  onAutoWalkCompleteRef.current = onAutoWalkComplete;
  const onAutoWalkCancelRef = useRef(onAutoWalkCancel);
  onAutoWalkCancelRef.current = onAutoWalkCancel;
  const lastReportRef = useRef<number>(0);
  const cameraModeRef = useRef<V28CameraMode>(cameraMode);
  cameraModeRef.current = cameraMode;
  const camOrbitRef = useRef<{
    exploreYaw: number;
    explorePitch: number;
    overviewYaw: number;
    zoomScale: number;
    isDragging: boolean;
    lastManualOrbitAt: number;
  }>({
    exploreYaw: world.spawnPoint.rotationY,
    explorePitch: 0,
    overviewYaw: 0,
    zoomScale: 1.0,
    isDragging: false,
    lastManualOrbitAt: 0,
  });
  const smoothedExploreYawRef = useRef<number>(world.spawnPoint.rotationY);
  const smoothedExplorePitchRef = useRef<number>(0);
  const smoothedOverviewYawRef = useRef<number>(0);
  const wasExploreModeRef = useRef<boolean>(false);
  const lastFocusedBoothIdRef = useRef<string | null>(null);
  const initCamX = world.spawnPoint.x - Math.sin(world.spawnPoint.rotationY) * 6.5;
  const initCamZ = world.spawnPoint.z - Math.cos(world.spawnPoint.rotationY) * 6.5;
  const smoothedCamPosRef = useRef<THREE.Vector3>(
    cameraMode === 'explore'
      ? new THREE.Vector3(initCamX, 3.2, initCamZ)
      : new THREE.Vector3(0, 32, 48)
  );
  const smoothedLookAtRef = useRef<THREE.Vector3>(
    cameraMode === 'explore'
      ? new THREE.Vector3(world.spawnPoint.x, 1.5, world.spawnPoint.z)
      : new THREE.Vector3(0, 0, 0)
  );
  const hasInitializedCamRef = useRef<boolean>(false);
  const suppressClickUntilRef = useRef<number>(0);
  const terrazzoTex = useV27TerrazzoFloorTexture(world.hallWidth, world.hallDepth);
  const fpsAccumRef = useRef<{ frames: number; lastTime: number; fps: number; frameTimeMs: number }>({
    frames: 0,
    lastTime: performance.now(),
    fps: 60,
    frameTimeMs: 16.7,
  });

  const onFocusBoothRef = useRef(onFocusBooth);
  onFocusBoothRef.current = onFocusBooth;
  const onSelectProductRef = useRef(onSelectProduct);
  onSelectProductRef.current = onSelectProduct;
  const onToggleFavoriteBoothRef = useRef(onToggleFavoriteBooth);
  onToggleFavoriteBoothRef.current = onToggleFavoriteBooth;
  const onClickNpcRef = useRef(onClickNpc);
  onClickNpcRef.current = onClickNpc;

  const shouldSuppressInteractionClick = useCallback(
    () =>
      Boolean(gestureControllerRef.current?.isJoystickActive()) ||
      Boolean(gestureControllerRef.current?.isOrbitDragging()) ||
      performance.now() < suppressClickUntilRef.current,
    []
  );

  const handleFocusBoothStable = useCallback(
    (b: V28BoothPlacementView) => {
      if (shouldSuppressInteractionClick()) return;
      onFocusBoothRef.current(b);
    },
    [shouldSuppressInteractionClick]
  );

  const handleSelectProductStable = useCallback(
    (b: V28BoothPlacementView, prod: V28Product, sId: string) => {
      if (shouldSuppressInteractionClick()) return;
      onSelectProductRef.current(b, prod, sId);
    },
    [shouldSuppressInteractionClick]
  );

  const handleToggleFavoriteStable = useCallback(
    (b: V28BoothPlacementView) => {
      if (shouldSuppressInteractionClick()) return;
      onToggleFavoriteBoothRef.current?.(b);
    },
    [shouldSuppressInteractionClick]
  );

  const getLivePlayerTransform = useCallback(
    () => ({
      x: playerPosRef.current.x,
      y: jumpYRef.current,
      z: playerPosRef.current.z,
      rotationY: playerPosRef.current.rotationY,
      state: playerPosRef.current.state,
    }),
    []
  );

  // Reset active touch gestures whenever entering Focus mode so joystick never stays stuck
  useEffect(() => {
    if (cameraMode === 'focus') {
      gestureControllerRef.current?.resetAll();
    }
  }, [cameraMode]);

  // Apply HUD Zoom + / - button requests within safe camera zoomScale bounds (locked during Focus like V27.5)
  useEffect(() => {
    if (!zoomRequest || zoomRequest.nonce === 0) return;
    if (cameraModeRef.current === 'focus') return;
    camOrbitRef.current.zoomScale = THREE.MathUtils.clamp(
      camOrbitRef.current.zoomScale + zoomRequest.delta,
      0.55,
      1.75
    );
  }, [zoomRequest]);

  // Reset spawn when world version changes
  useEffect(() => {
    playerPosRef.current = {
      x: world.spawnPoint.x,
      z: world.spawnPoint.z,
      rotationY: world.spawnPoint.rotationY,
      state: 'idle',
    };
    moveTargetRef.current = null;
    if (avatarRef.current) {
      avatarRef.current.position.set(world.spawnPoint.x, 0, world.spawnPoint.z);
    }
  }, [world.versionId, world.spawnPoint.x, world.spawnPoint.z, world.spawnPoint.rotationY]);

  // Precomputed ROTATED booth AABBs + all static world prop colliders & adaptive multi-region walkable areas
  const boothColliders = useMemo(
    () => world.booths.map((b) => computeRotatedBoothCollider(b, 0.35)),
    [world.booths]
  );
  const propColliders = useMemo(() => computeStaticPropColliders(world), [world]);
  const allColliders = useMemo(
    () => [...boothColliders, ...propColliders],
    [boothColliders, propColliders]
  );
  const walkableRegions = useMemo(() => deriveWalkableRegions(world), [world]);

  const isWalkable = (x: number, z: number) =>
    isPointWalkable(x, z, walkableRegions, allColliders);

  // Phase 8 Revision: If realtime zone compaction moves geometry over the avatar's current spot
  // or shrinks hallBounds around it, safely nudge avatar to nearest valid walkable point (never moves valid users).
  useEffect(() => {
    const p = playerPosRef.current;
    if (!isPointWalkable(p.x, p.z, walkableRegions, allColliders)) {
      const safe = clampPointToWalkable(p.x, p.z, walkableRegions, allColliders, world.spawnPoint);
      playerPosRef.current = { ...p, x: safe.x, z: safe.z, state: 'idle' };
      moveTargetRef.current = null;
      if (avatarRef.current) {
        avatarRef.current.position.set(safe.x, 0, safe.z);
      }
      onPlayerMove?.({ ...playerPosRef.current });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkableRegions, allColliders]);

  // Apply click/tap target clamped to valid walkable space (cancels any active Auto-Walk)
  useEffect(() => {
    if (playerTarget) {
      autoWalkQueueRef.current = [];
      const safe = clampPointToWalkable(
        playerTarget.x,
        playerTarget.z,
        walkableRegions,
        allColliders,
        playerPosRef.current
      );
      moveTargetRef.current = { x: safe.x, z: safe.z };
    }
  }, [playerTarget, walkableRegions, allColliders]);

  // H3: Apply multi-waypoint Auto-Walk request (strictly walk-to-target along walkwayGraph, never teleport)
  useEffect(() => {
    if (!autoWalkRequest || !autoWalkRequest.waypoints || autoWalkRequest.waypoints.length === 0) {
      autoWalkQueueRef.current = [];
      return;
    }
    moveTargetRef.current = null;
    const p = playerPosRef.current;
    const cleaned = autoWalkRequest.waypoints.filter(
      (pt, idx) => idx > 0 || Math.hypot(pt.x - p.x, pt.z - p.z) > 0.55
    );
    autoWalkQueueRef.current = cleaned;
  }, [autoWalkRequest]);

  // Apply instant teleport (strictly validated & clamped into valid walkable regions)
  useEffect(() => {
    if (teleportPos) {
      const safe = clampPointToWalkable(
        teleportPos.x,
        teleportPos.z,
        walkableRegions,
        allColliders,
        world.spawnPoint
      );
      playerPosRef.current = { x: safe.x, z: safe.z, rotationY: teleportPos.rotationY, state: 'idle' };
      moveTargetRef.current = null;
      autoWalkQueueRef.current = [];
      if (teleportPos.alignCamera) {
        camOrbitRef.current.exploreYaw = teleportPos.rotationY;
      }
      if (avatarRef.current) {
        avatarRef.current.position.set(safe.x, 0, safe.z);
        avatarRef.current.rotation.y = teleportPos.rotationY;
      }
      onPlayerMove?.({ ...playerPosRef.current });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teleportNonce]);

  // Desktop WASD + Mouse Drag-to-Rotate + Mobile Floating Joystick 360° & 2nd-Finger Multi-Touch Camera Orbit
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      keysRef.current[e.code] = true;
      if (e.code === 'Space' && cameraModeRef.current !== 'focus' && jumpYRef.current <= 0.01) {
        e.preventDefault();
        jumpVyRef.current = 5.6;
      }
    };
    const onUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    const canvasEl = gl.domElement;
    const prevTouchAction = canvasEl.style.touchAction;
    canvasEl.style.touchAction = 'none';

    const controller = new V28MultiTouchGestureController({
      getCameraMode: () => cameraModeRef.current,
      getViewportSize: () => ({
        width: canvasEl.clientWidth || window.innerWidth,
        height: canvasEl.clientHeight || window.innerHeight,
      }),
      onJoystickVector: (vec) => {
        activeJoystickRef.current.x = vec.x;
        activeJoystickRef.current.y = vec.y;
      },
      onJoystickVisual: (visual) => {
        onFloatingJoystickVisualRef.current?.(visual);
      },
      onCameraOrbitDelta: (dx, dy, pointerType) => {
        if (!camOrbitRef.current.isDragging) {
          camOrbitRef.current.isDragging = true;
          setEvents({ enabled: false });
        }
        camOrbitRef.current.lastManualOrbitAt = performance.now();
        const yawSens = pointerType === 'touch' ? TOUCH_YAW_SENSITIVITY : DRAG_YAW_SENSITIVITY;
        const pitchSens = pointerType === 'touch' ? TOUCH_PITCH_SENSITIVITY : DRAG_PITCH_SENSITIVITY;
        const safeDx = THREE.MathUtils.clamp(dx, -140, 140);
        const safeDy = THREE.MathUtils.clamp(dy, -140, 140);

        if (cameraModeRef.current === 'explore') {
          camOrbitRef.current.exploreYaw -= safeDx * yawSens;
          camOrbitRef.current.explorePitch = THREE.MathUtils.clamp(
            camOrbitRef.current.explorePitch - safeDy * pitchSens,
            MIN_CAMERA_PITCH,
            MAX_CAMERA_PITCH
          );
        } else if (cameraModeRef.current === 'overview') {
          camOrbitRef.current.overviewYaw -= safeDx * yawSens;
        }
      },
      onCameraOrbitEnd: () => {
        if (camOrbitRef.current.isDragging) {
          camOrbitRef.current.isDragging = false;
          setEvents({ enabled: true });
        }
      },
      onSuppressClickUntil: (ts) => {
        suppressClickUntilRef.current = Math.max(suppressClickUntilRef.current, ts);
      },
    });
    gestureControllerRef.current = controller;

    let activeDragStart: { id: number; x: number; y: number; dragged: boolean } | null = null;
    const onPtrDown = (e: PointerEvent) => {
      activeDragStart = { id: e.pointerId, x: e.clientX, y: e.clientY, dragged: false };
      const role = controller.handlePointerDown({
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        button: e.button,
        clientX: e.clientX,
        clientY: e.clientY,
      });
      if (role !== 'ignored' && typeof canvasEl.setPointerCapture === 'function') {
        try {
          canvasEl.setPointerCapture(e.pointerId);
        } catch {
          // ignore pointer capture failures on synthetic/unsupported events
        }
      }
    };
    const onPtrMove = (e: PointerEvent) => {
      if (activeDragStart && activeDragStart.id === e.pointerId && !activeDragStart.dragged) {
        if (Math.hypot(e.clientX - activeDragStart.x, e.clientY - activeDragStart.y) >= 8) {
          activeDragStart.dragged = true;
          suppressClickUntilRef.current = Math.max(suppressClickUntilRef.current, performance.now() + 260);
        }
      }
      controller.handlePointerMove({
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        button: e.button,
        clientX: e.clientX,
        clientY: e.clientY,
      });
    };
    const onPtrUpOrCancel = (e: PointerEvent) => {
      if (activeDragStart && activeDragStart.id === e.pointerId) {
        if (activeDragStart.dragged || Math.hypot(e.clientX - activeDragStart.x, e.clientY - activeDragStart.y) >= 8) {
          suppressClickUntilRef.current = Math.max(suppressClickUntilRef.current, performance.now() + 260);
        }
        activeDragStart = null;
      }
      controller.handlePointerEnd(e.pointerId);
      if (typeof canvasEl.hasPointerCapture === 'function' && canvasEl.hasPointerCapture(e.pointerId)) {
        try {
          canvasEl.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    };
    const onLostCapture = (e: PointerEvent) => {
      controller.handlePointerEnd(e.pointerId);
      camOrbitRef.current.isDragging = false;
      setEvents({ enabled: true });
    };
    const onBlur = () => {
      keysRef.current = {};
      controller.resetAll();
      camOrbitRef.current.isDragging = false;
      setEvents({ enabled: true });
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        keysRef.current = {};
        controller.resetAll();
        camOrbitRef.current.isDragging = false;
        setEvents({ enabled: true });
      }
    };
    let lastIsPortrait = (canvasEl.clientHeight || window.innerHeight) >= (canvasEl.clientWidth || window.innerWidth);
    const onOrientationChange = () => {
      controller.resetAll();
      lastIsPortrait = (canvasEl.clientHeight || window.innerHeight) >= (canvasEl.clientWidth || window.innerWidth);
    };
    const onResize = () => {
      const nextIsPortrait = (canvasEl.clientHeight || window.innerHeight) >= (canvasEl.clientWidth || window.innerWidth);
      if (nextIsPortrait !== lastIsPortrait) {
        lastIsPortrait = nextIsPortrait;
        controller.resetAll();
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (cameraModeRef.current === 'focus') return;
      camOrbitRef.current.zoomScale = THREE.MathUtils.clamp(
        camOrbitRef.current.zoomScale + e.deltaY * 0.0006,
        0.55,
        1.75
      );
    };

    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('orientationchange', onOrientationChange);
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibilityChange);
    canvasEl.addEventListener('pointerdown', onPtrDown);
    canvasEl.addEventListener('lostpointercapture', onLostCapture);
    window.addEventListener('pointermove', onPtrMove);
    window.addEventListener('pointerup', onPtrUpOrCancel);
    window.addEventListener('pointercancel', onPtrUpOrCancel);
    canvasEl.addEventListener('wheel', onWheel, { passive: true });

    return () => {
      controller.resetAll();
      gestureControllerRef.current = null;
      canvasEl.style.touchAction = prevTouchAction;
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('orientationchange', onOrientationChange);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      canvasEl.removeEventListener('pointerdown', onPtrDown);
      canvasEl.removeEventListener('lostpointercapture', onLostCapture);
      window.removeEventListener('pointermove', onPtrMove);
      window.removeEventListener('pointerup', onPtrUpOrCancel);
      window.removeEventListener('pointercancel', onPtrUpOrCancel);
      canvasEl.removeEventListener('wheel', onWheel);
    };
  }, [gl.domElement, activeJoystickRef]);

  const lookTargetVec = useMemo(() => new THREE.Vector3(), []);
  const desiredCamPos = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, rawDelta) => {
    predictiveResourceGovernor.recordFrameDeltaMs(rawDelta * 1000);
    const dt = Math.min(0.05, rawDelta);
    const p = playerPosRef.current;
    const speed = 11.0;

    // 1. Gather directional input (WASD + Arrows + Mobile Joystick) — disabled during Focus like V27.5
    let inputX = 0;
    let inputZ = 0;
    if (cameraMode !== 'focus') {
      const k = keysRef.current;
      if (k['KeyW'] || k['ArrowUp']) inputZ -= 1;
      if (k['KeyS'] || k['ArrowDown']) inputZ += 1;
      if (k['KeyA'] || k['ArrowLeft']) inputX -= 1;
      if (k['KeyD'] || k['ArrowRight']) inputX += 1;
      const joyX = Math.abs(activeJoystickRef.current.x) > 0.01 ? activeJoystickRef.current.x : joystickVector.x;
      const joyY = Math.abs(activeJoystickRef.current.y) > 0.01 ? activeJoystickRef.current.y : joystickVector.y;
      if (Math.abs(joyX) > 0.01 || Math.abs(joyY) > 0.01) {
        inputX += joyX;
        inputZ += joyY;
      }
    }

    // V28-AUDIT-028: Align WASD/Joystick movement to camera yaw in BOTH Explore and dragged Overview modes
    const activeMoveYaw =
      cameraMode === 'explore'
        ? smoothedExploreYawRef.current
        : Math.abs(smoothedOverviewYawRef.current) > 0.01
          ? smoothedOverviewYawRef.current
          : null;
    const moveVec = computeV28CameraRelativeMove(inputX, inputZ, activeMoveYaw);

    let moved = false;
    if (moveVec.magnitude > 0.05) {
      moveTargetRef.current = null;
      if (autoWalkQueueRef.current.length > 0) {
        autoWalkQueueRef.current = [];
        onAutoWalkCancelRef.current?.();
      }
      const nx = p.x + moveVec.moveX * speed * dt;
      const nz = p.z + moveVec.moveZ * speed * dt;
      if (isWalkable(nx, p.z)) {
        p.x = nx;
        moved = true;
      }
      if (isWalkable(p.x, nz)) {
        p.z = nz;
        moved = true;
      }
      p.rotationY = Math.atan2(moveVec.moveX, moveVec.moveZ);
    } else if (cameraMode !== 'focus' && autoWalkQueueRef.current.length > 0) {
      const stepRes = advanceAutoWalkWaypoints(p, autoWalkQueueRef.current, speed * dt, isWalkable, 0.55);
      autoWalkQueueRef.current = stepRes.remainingWaypoints;
      if (stepRes.moved) {
        p.x = stepRes.x;
        p.z = stepRes.z;
        p.rotationY = stepRes.rotationY;
        moved = true;
      }
      if (stepRes.completed) {
        autoWalkQueueRef.current = [];
        onAutoWalkCompleteRef.current?.();
      } else if (stepRes.stalled) {
        autoWalkQueueRef.current = [];
        onAutoWalkCancelRef.current?.();
      }
    } else if (cameraMode !== 'focus' && moveTargetRef.current) {
      const stepRes = stepSeamlessFreeMove(p, moveTargetRef.current, speed * dt, isWalkable);
      if (stepRes.reached || stepRes.blocked) {
        moveTargetRef.current = null;
      } else if (stepRes.moved) {
        p.x = stepRes.x;
        p.z = stepRes.z;
        if (Math.hypot(stepRes.moveX, stepRes.moveZ) > 1e-4) {
          p.rotationY = Math.atan2(stepRes.moveX, stepRes.moveZ);
        }
        moved = true;
      }
    }

    // Spacebar jump gravity physics
    if (jumpYRef.current > 0 || jumpVyRef.current > 0) {
      jumpVyRef.current -= 16.5 * dt;
      jumpYRef.current += jumpVyRef.current * dt;
      if (jumpYRef.current <= 0) {
        jumpYRef.current = 0;
        jumpVyRef.current = 0;
      }
    }

    p.state = moved ? 'walk' : 'idle';
    if (avatarRef.current) {
      avatarRef.current.position.set(p.x, jumpYRef.current, p.z);
      avatarRef.current.rotation.y = p.rotationY;
    }

    // 2. Smooth Camera Controller (Exact V27.5 Behavioral Parity on Dynamic V28 World)
    const perspCam = camera as THREE.PerspectiveCamera;
    const { zoomScale } = camOrbitRef.current;
    let targetFov = V28_OVERVIEW_FOV;
    let camLerpSpeed = 8.0;

    if (cameraMode === 'focus' && focusedBooth) {
      wasExploreModeRef.current = false;
      const focusPose = computeV28BoothFocusCamera(
        focusedBooth,
        size.width,
        size.height,
        world.hallBounds,
        boothColliders
      );
      targetFov = focusPose.fov;
      camLerpSpeed = 8.5;

      // Glide smoothly in from the booth's own front corridor when entering Focus (zero wall/roof sweep)
      if (lastFocusedBoothIdRef.current !== focusedBooth.boothId) {
        lastFocusedBoothIdRef.current = focusedBooth.boothId;
        smoothedCamPosRef.current.copy(focusPose.entryPosition);
        smoothedLookAtRef.current.copy(focusPose.lookAtTarget);
        hasInitializedCamRef.current = true;
      }

      if (immersivePortraitMode) {
        // Eye-level 1.72m First-Person 3/4 Portrait Camera (like filming inside SIAL Paris booth!)
        const fwdX = Math.sin(focusedBooth.rotationY);
        const fwdZ = Math.cos(focusedBooth.rotationY);
        const rightX = Math.cos(focusedBooth.rotationY);
        const rightZ = -Math.sin(focusedBooth.rotationY);
        const camDist = 6.15;
        const camRightOffset = -1.65;
        desiredCamPos.set(
          focusedBooth.positionX + fwdX * camDist + rightX * camRightOffset,
          1.72,
          focusedBooth.positionZ + fwdZ * camDist + rightZ * camRightOffset
        );
        const { panX, panY } = immersiveLookRef.current;
        const lookDepth = -0.55;
        lookTargetVec.set(
          focusedBooth.positionX + fwdX * lookDepth + rightX * panX,
          1.92 + panY,
          focusedBooth.positionZ + fwdZ * lookDepth + rightZ * panX
        );
        targetFov = 66;
        camLerpSpeed = 6.5;
      } else {
        desiredCamPos.copy(focusPose.cameraPosition);
        lookTargetVec.copy(focusPose.lookAtTarget);
      }
    } else {
      lastFocusedBoothIdRef.current = null;

      if (cameraMode === 'explore') {
        targetFov = firstPersonMode ? (isMobilePortrait ? 72 : 62) : (isMobilePortrait ? 68 : V28_EXPLORE_FOV);
        camLerpSpeed = firstPersonMode ? 18.0 : 12.0;

        if (!wasExploreModeRef.current) {
          wasExploreModeRef.current = true;
          smoothedExploreYawRef.current = p.rotationY;
          smoothedExplorePitchRef.current = 0;
          camOrbitRef.current.exploreYaw = p.rotationY;
          camOrbitRef.current.explorePitch = 0;
          if (firstPersonMode) {
            smoothedCamPosRef.current.set(p.x, 1.62, p.z);
            smoothedLookAtRef.current.set(
              p.x + Math.sin(p.rotationY) * 10,
              1.62,
              p.z + Math.cos(p.rotationY) * 10
            );
          } else {
            const initTp = computeV28ExploreCamera(
              p.x,
              p.z,
              smoothedExploreYawRef.current,
              smoothedExplorePitchRef.current,
              zoomScale,
              world.hallBounds,
              boothColliders
            );
            smoothedCamPosRef.current.copy(initTp.cameraPosition);
            smoothedLookAtRef.current.copy(initTp.lookAtTarget);
          }
          hasInitializedCamRef.current = true;
        } else {
          // Smoothly align yaw behind avatar during click-to-move / H3 Auto-Walk when not manually orbiting
          if (
            (moveTargetRef.current || autoWalkQueueRef.current.length > 0) &&
            moved &&
            !camOrbitRef.current.isDragging &&
            performance.now() - camOrbitRef.current.lastManualOrbitAt > 1600
          ) {
            const autoDiff = shortestAngleDiff(camOrbitRef.current.exploreYaw, p.rotationY);
            camOrbitRef.current.exploreYaw += autoDiff * (1 - Math.exp(-3.6 * dt));
          }
          const orbitAlpha = 1 - Math.exp(-18 * dt);
          smoothedExploreYawRef.current +=
            shortestAngleDiff(smoothedExploreYawRef.current, camOrbitRef.current.exploreYaw) * orbitAlpha;
          smoothedExplorePitchRef.current = THREE.MathUtils.lerp(
            smoothedExplorePitchRef.current,
            camOrbitRef.current.explorePitch,
            orbitAlpha
          );
        }

        if (firstPersonMode) {
          const yaw = smoothedExploreYawRef.current;
          const pitch = THREE.MathUtils.clamp(smoothedExplorePitchRef.current, -0.55, 0.55);
          const cosPitch = Math.cos(pitch);
          const eyeY = 1.62 + jumpYRef.current;
          desiredCamPos.set(p.x, eyeY, p.z);
          lookTargetVec.set(
            p.x + Math.sin(yaw) * cosPitch * 10,
            eyeY + Math.sin(pitch) * 10,
            p.z + Math.cos(yaw) * cosPitch * 10
          );
        } else {
          const tp = computeV28ExploreCamera(
            p.x,
            p.z,
            smoothedExploreYawRef.current,
            smoothedExplorePitchRef.current,
            zoomScale,
            world.hallBounds,
            boothColliders
          );
          desiredCamPos.copy(tp.cameraPosition);
          lookTargetVec.copy(tp.lookAtTarget);
        }
      } else {
        // MODE A — OVERVIEW
        wasExploreModeRef.current = false;
        targetFov = V28_OVERVIEW_FOV;
        camLerpSpeed = 7.5;

        const isoYawDiff = shortestAngleDiff(smoothedOverviewYawRef.current, camOrbitRef.current.overviewYaw);
        if (Math.abs(isoYawDiff) > 1e-4) {
          smoothedOverviewYawRef.current += isoYawDiff * (1 - Math.exp(-16 * dt));
        }

        const ob = world.cameraOverviewBounds;
        const portraitMult = isMobilePortrait ? 1.32 : 1.0;
        const dist = ob.recommendedDistance * portraitMult * 0.74 * zoomScale;
        const elev = ob.recommendedHeight * portraitMult * zoomScale;
        desiredCamPos.set(
          ob.centerX + Math.sin(smoothedOverviewYawRef.current) * dist,
          Math.max(18, elev),
          ob.centerZ + Math.cos(smoothedOverviewYawRef.current) * dist
        );
        lookTargetVec.set(ob.centerX, 0, ob.centerZ);
      }
    }

    const clampedCam = clampCameraPosition(
      desiredCamPos,
      world.hallBounds,
      cameraMode,
      world.cameraOverviewBounds.radius
    );
    desiredCamPos.set(clampedCam.x, clampedCam.y, clampedCam.z);

    if (!hasInitializedCamRef.current) {
      smoothedCamPosRef.current.copy(desiredCamPos);
      smoothedLookAtRef.current.copy(lookTargetVec);
      hasInitializedCamRef.current = true;
    } else {
      const alpha = 1 - Math.exp(-camLerpSpeed * dt);
      smoothedCamPosRef.current.lerp(desiredCamPos, alpha);
      smoothedLookAtRef.current.lerp(lookTargetVec, alpha);
    }

    if (typeof perspCam.fov === 'number' && Math.abs(perspCam.fov - targetFov) > 0.08) {
      perspCam.fov =
        cameraMode === 'focus'
          ? targetFov
          : THREE.MathUtils.lerp(perspCam.fov, targetFov, 1 - Math.exp(-8 * dt));
      perspCam.updateProjectionMatrix();
    }

    camera.position.copy(smoothedCamPosRef.current);
    camera.lookAt(smoothedLookAtRef.current);

    // 3. Throttled position callback & debug telemetry
    const now = performance.now();
    fpsAccumRef.current.frames++;
    if (now - fpsAccumRef.current.lastTime >= 500) {
      const elapsed = now - fpsAccumRef.current.lastTime;
      fpsAccumRef.current.fps = Math.round((fpsAccumRef.current.frames * 1000) / elapsed);
      fpsAccumRef.current.frameTimeMs = Math.round((elapsed / Math.max(1, fpsAccumRef.current.frames)) * 10) / 10;
      fpsAccumRef.current.frames = 0;
      fpsAccumRef.current.lastTime = now;
    }

    if (now - lastReportRef.current > 240) {
      lastReportRef.current = now;
      if (moved) {
        onPlayerMove?.({ ...p });
      }
      if (onCameraYawChange) {
        const activeYaw =
          cameraMode === 'explore' ? smoothedExploreYawRef.current : smoothedOverviewYawRef.current;
        onCameraYawChange(activeYaw);
      }

      // Read-only telemetry for QA & Phase 3/4/6 profiling (throttled to ~4Hz instead of 60Hz)
      const lodCounts = { near: 0, mid: 0, far: 0 };
      if (boothLodMap) {
        for (const b of world.booths) {
          const tier = boothLodMap[b.boothId] ?? 0;
          if (tier === 0) lodCounts.near++;
          else if (tier === 1) lodCounts.mid++;
          else lodCounts.far++;
        }
      } else {
        lodCounts.near = world.booths.length;
      }

      const perfMem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
      const jsHeapMB = perfMem ? Math.round((perfMem.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : null;

      (window as unknown as Record<string, unknown>).__V28_DEBUG__ = {
        versionId: world.versionId,
        boothCount: world.booths.length,
        zoneCount: world.zones.length,
        clusterCount: world.clusters?.length ?? 0,
        cameraMode,
        roofCutawayActive: cameraMode === 'overview',
        fps: fpsAccumRef.current.fps,
        frameTimeMs: fpsAccumRef.current.frameTimeMs,
        jsHeapMB,
        graphicsQuality: graphicsProfile.mode,
        graphicsTier: graphicsProfile.resolvedTier,
        dpr: gl.getPixelRatio(),
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        programs: gl.info.programs?.length ?? 0,
        textureCache: getTextureCacheStats(),
        boothTexCache: getBoothTexCacheStats(),
        lodCounts,
        walkableRegionCount: walkableRegions.length,
        player: { x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 },
        autoWalkActive: autoWalkQueueRef.current.length > 0,
        autoWalkRemainingWaypoints: autoWalkQueueRef.current.length,
        cameraPos: {
          x: Math.round(camera.position.x * 10) / 10,
          y: Math.round(camera.position.y * 10) / 10,
          z: Math.round(camera.position.z * 10) / 10,
        },
        remoteAvatarCount: remoteAvatars.length,
      };
    }
  });

  const envLighting = useMemo(
    () => getEnvironmentLightingSpec(world.environmentTheme),
    [world.environmentTheme]
  );

  return (
    <>
      {/* Dynamic Exhibition Lighting (Indoor Hall vs Morning Outdoor Environments) */}
      <color attach="background" args={[envLighting.skyColor]} />
      <fog
        attach="fog"
        args={[envLighting.fogColor, Math.max(110, world.hallDepth * 0.95), Math.max(240, world.hallDepth * 2.4)]}
      />
      <ambientLight intensity={envLighting.ambientIntensity} color="#ffffff" />
      <hemisphereLight args={[envLighting.hemiSky, envLighting.hemiGround, envLighting.hemiIntensity]} />
      <directionalLight
        position={[world.hallWidth * 0.35, 48, world.hallDepth * 0.3]}
        intensity={envLighting.sunIntensity}
        color={envLighting.sunColor}
        castShadow={graphicsProfile.shadows}
        shadow-mapSize-width={graphicsProfile.shadowMapSize}
        shadow-mapSize-height={graphicsProfile.shadowMapSize}
      />

      {/* Dynamic Hall Floor */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        receiveShadow
        onClick={(e) => {
          if (shouldSuppressInteractionClick()) return;
          e.stopPropagation();
          if (cameraMode === 'focus') {
            onFloorClick(e.point.x, e.point.z);
            return;
          }
          const safe = clampPointToWalkable(
            e.point.x,
            e.point.z,
            walkableRegions,
            allColliders,
            playerPosRef.current
          );
          onFloorClick(safe.x, safe.z);
        }}
      >
        <planeGeometry args={[world.hallWidth, world.hallDepth]} />
        {world.environmentTheme === 'nha_trang_beach' || world.environmentTheme === 'countryside_village' ? (
          <meshStandardMaterial color={envLighting.floorTint} roughness={0.94} metalness={0.0} />
        ) : (
          <meshStandardMaterial
            map={terrazzoTex}
            color={envLighting.floorTint}
            roughness={0.62}
            metalness={0.08}
          />
        )}
      </mesh>

      {/* Architectural Perimeter Floor Apron */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]}>
        <planeGeometry args={[world.hallWidth + 50, world.hallDepth + 50]} />
        <meshStandardMaterial color={envLighting.apronColor} roughness={0.88} />
      </mesh>

      {/* Morning Outdoor Environment Layer (Nguyễn Huệ / Nha Trang Beach / Làng quê) */}
      <ExhibitionEnvironmentLayer
        world={world}
        playerX={Math.round(playerPosRef.current.x / 8) * 8}
        playerZ={Math.round(playerPosRef.current.z / 8) * 8}
        isOverview={cameraMode === 'overview'}
        lowDetail={graphicsProfile.resolvedTier === 'performance'}
      />

      {/* V27.5 Visual Heritage Layer, Entrance Arch & Zone Banners (deferred 900ms during instant single-booth boot) */}
      {sceneHydrated && (
        <>
          <V27VisualKitLayer
            world={world}
            playerX={Math.round(playerPosRef.current.x / 6) * 6}
            playerZ={Math.round(playerPosRef.current.z / 6) * 6}
            isOverview={cameraMode === 'overview'}
            onOpenDirectoryMap={onOpenDirectoryMap}
          />
          <YouthEntranceArch3D
            world={world}
            leftLogoUrl="/logos/doan-tncs-hcm.png"
            rightLogoUrl="/logos/hoi-lhtn-vn.png"
          />
          {world.zones.map((z) => (
            <ZoneBanner key={z.id} zone={z} />
          ))}
        </>
      )}

      {/* Dynamic Booths (6 V27.4 GLB Archetypes reused via shared cache; V28-AUDIT-026: omit unused npcAnimState to preserve React.memo) */}
      {(sceneHydrated || !focusedBooth ? world.booths : world.booths.filter((b) => b.boothId === focusedBooth.boothId)).map((booth) => {
        const effectiveBooth =
          paginatedBooth && paginatedBooth.boothId === booth.boothId ? paginatedBooth : booth;
        const isBoothHighlighted = highlightedProduct?.boothId === booth.boothId;
        return (
          <DynamicBooth3D
            key={booth.boothId}
            booth={effectiveBooth}
            lodTier={boothLodMap ? (boothLodMap[booth.boothId] ?? 0) : 0}
            lowDetail={graphicsProfile.resolvedTier === 'performance'}
            isFocused={focusedBooth?.boothId === booth.boothId}
            isVisited={Boolean(visitedBoothIds?.has(booth.boothId))}
            isFavorite={Boolean(favoriteBoothIds?.has(booth.boothId))}
            highlightedSlotId={isBoothHighlighted ? highlightedProduct?.slotId : null}
            highlightedProductId={isBoothHighlighted ? highlightedProduct?.productId : null}
            onFocusBooth={handleFocusBoothStable}
            onSelectProduct={handleSelectProductStable}
            onToggleFavorite={onToggleFavoriteBooth ? handleToggleFavoriteStable : undefined}
          />
        );
      })}

      {/* Authentic V27.5 Sales Assistant NPCs (Mounted in booth-local space ONLY for Ring 0 Near Booths — 100% V27.5 model, rig & animations!) */}
      {world.booths
        .filter((b) => {
          if (!sceneHydrated && focusedBooth && b.boothId !== focusedBooth.boothId) return false;
          const customSpec = getV28CustomBoothSpec(b);
          const customUrl = getV28CustomBoothGlbUrl(b);
          const npcAllowed =
            !customSpec ||
            customSpec.enableConsultantNpc ||
            Boolean(customUrl && customUrl.includes('cotab_flagship_booth'));
          return npcAllowed && (boothLodMap ? (boothLodMap[b.boothId] ?? 0) === 0 : true);
        })
        .map((booth) => {
          const customSpec = getV28CustomBoothSpec(booth);
          const isThisNpcActiveBooth = activeNpcBoothId === booth.boothId;
          const isThisNpcSpeaking = isThisNpcActiveBooth && (npcSessionState === 'SPEAKING' || Boolean(isNpcSpeaking));
          const npcStatusLabel = (() => {
            if (!isThisNpcActiveBooth) return '🎙 Nghe tư vấn';
            if (npcSessionState === 'LOADING') return '⏳ Đang chuẩn bị...';
            if (npcSessionState === 'SPEAKING') return '🔊 Đang tư vấn · Tạm dừng';
            if (npcSessionState === 'PAUSED') return '⏸ Bấm để tiếp tục';
            if (npcSessionState === 'COMPLETED') return '🔄 Nghe lại tư vấn';
            if (npcSessionState === 'ERROR') return '🎙 Thử nghe lại';
            return '🎙 Nghe tư vấn';
          })();
          const lookTargetLocalX =
            isThisNpcSpeaking && highlightedProduct?.boothId === booth.boothId
              ? customSpec?.productSlots?.length
                ? (() => {
                    const matchedSlot = customSpec.productSlots.find(
                      (s) => s.slotId === highlightedProduct.slotId
                    );
                    return matchedSlot
                      ? matchedSlot.position[0] - (customSpec.mcLocalOffset?.[0] ?? 0)
                      : null;
                  })()
                : getV28BoothSlotSpec(booth.archetypeId, highlightedProduct.slotId).position[0]
              : null;

          const boothLod = boothLodMap ? (boothLodMap[booth.boothId] ?? 0) : 0;
          const isBoothFocused = focusedBooth?.boothId === booth.boothId;
          if (boothLod === 2 && !isBoothFocused && !isThisNpcSpeaking) {
            return null;
          }

          const customGlbUrl = getV28CustomBoothGlbUrl(booth);
          const isCotabCustomGlb = Boolean(customGlbUrl && customGlbUrl.includes('cotab_flagship_booth'));
          const mcAvatar = booth.liveConfig?.mcAvatarConfig;
          const useHumanAiMc = isCotabCustomGlb || mcAvatar?.mode !== '3d_npc';
          const effectivePortraitUrl =
            mcAvatar?.portraitUrl || '/mc/mc-female-portrait.jpg';
          const effectiveTalkingUrl =
            mcAvatar?.talkingVideoUrl || '/mc/mc-female-talking.mp4';

          // Position Human AI MC cleanly behind the white-and-gold reception desk in the COTAB flagship GLB booth
          const cotabScale = isCotabCustomGlb
            ? Math.min(
                ((booth.footprintWidth || 8.4) + 0.6) / 12.06,
                ((booth.footprintDepth || 6.49) - 0.1) / 8.06
              )
            : 1;
          const cotabMcScale = 0.68;
          const cotabMcBasePos: [number, number, number] | undefined = isCotabCustomGlb
            ? [
                -3.45 * cotabScale,
                1.08 * cotabScale - 0.03 + (3.28 * cotabMcScale) / 2,
                -0.32 * cotabScale,
              ]
            : undefined;
          const cotabPillPos: [number, number, number] | undefined = isCotabCustomGlb
            ? [-3.45 * cotabScale, 0.45 * cotabScale + 0.08, 1.24 * cotabScale]
            : undefined;

          return (
            <group
              key={`v27-npc-${booth.boothId}`}
              position={[booth.positionX, 0, booth.positionZ]}
              rotation={[0, booth.rotationY, 0]}
            >
              {useHumanAiMc ? (
                <HumanAiMc3D
                  portraitUrl={effectivePortraitUrl}
                  talkingVideoUrl={effectiveTalkingUrl}
                  lipSyncVideoUrl={isThisNpcActiveBooth ? activeLipSyncVideoUrl : null}
                  isSpeaking={isThisNpcSpeaking}
                  lookTargetLocalX={lookTargetLocalX}
                  tintColor={resolveMcEnvTint(world.environmentTheme)}
                  mcLocalOffset={customSpec?.mcLocalOffset}
                  mcRotationY={customSpec?.mcRotationY}
                  voicePillOffset={customSpec?.voicePillOffset}
                  basePosition={cotabMcBasePos}
                  baseScale={isCotabCustomGlb ? cotabMcScale : undefined}
                  pillPosition={cotabPillPos}
                  pillScale={isCotabCustomGlb ? 0.82 : undefined}
                  hideBackdropShadow={isCotabCustomGlb}
                  showDeskLangControls={isCotabCustomGlb}
                  onActivate={() => {
                    if (shouldSuppressInteractionClick()) return;
                    onClickNpc?.(booth);
                  }}
                />
              ) : customSpec ? (
                <group
                  position={[
                    customSpec.mcLocalOffset?.[0] ?? 0,
                    (customSpec.mcLocalOffset?.[1] ?? 0) + 0.135,
                    customSpec.mcLocalOffset?.[2] ?? -0.82,
                  ]}
                  rotation={[0, customSpec.mcRotationY ?? 0, 0]}
                >
                  <group position={[0, 0, 0.82]}>
                    <SalesAssistantNpc
                      booth={toLegacyBoothAdapter(booth)}
                      insideBooth={true}
                      isActiveSession={isThisNpcSpeaking}
                      activeAnimation={isThisNpcSpeaking ? toV27NpcAnim(npcAnimState) : 'IDLE'}
                      actionLabel="🎙 Nghe tư vấn"
                      statusLabel={npcStatusLabel}
                      lookTargetLocalX={lookTargetLocalX}
                      showVoiceSelector={focusedBooth?.boothId === booth.boothId}
                      npcSessionState={npcSessionState}
                      onRetryAudio={() => onClickNpc?.(booth)}
                      onActivate={() => {
                        if (shouldSuppressInteractionClick()) return;
                        onClickNpc?.(booth);
                      }}
                    />
                  </group>
                </group>
              ) : (
                <SalesAssistantNpc
                  booth={toLegacyBoothAdapter(booth)}
                  insideBooth={true}
                  isActiveSession={isThisNpcSpeaking}
                  activeAnimation={isThisNpcSpeaking ? toV27NpcAnim(npcAnimState) : 'IDLE'}
                  actionLabel="🎙 Nghe tư vấn"
                  statusLabel={npcStatusLabel}
                  lookTargetLocalX={lookTargetLocalX}
                  showVoiceSelector={focusedBooth?.boothId === booth.boothId}
                  npcSessionState={npcSessionState}
                  onRetryAudio={() => onClickNpc?.(booth)}
                  onActivate={() => {
                    if (shouldSuppressInteractionClick()) return;
                    onClickNpc?.(booth);
                  }}
                />
              )}
            </group>
          );
        })}

      {/* Phase 2.3 & H3: Intelligent 3D Walkway Guided Path & Arrival Beacon (supports Booth & Zone Auto-Walk) */}
      <NavigationPath3D
        route={
          activeNavWaypoints && activeNavWaypoints.length >= 2
            ? { waypoints: activeNavWaypoints }
            : guidedRoute
        }
      />

      {/* UAT Fix 01 & H3: Clickable Character-Anchored 3D World-Space Navigation Indicators */}
      <CharacterNavigationRing3D
        world={world}
        liveTransform={getLivePlayerTransform}
        visible={cameraMode !== 'focus' && !(typeof window !== 'undefined' && window.innerWidth < 768)}
        guidedRoute={guidedRoute}
        activeTargetBoothId={activeTargetBoothId}
        activeTargetZoneId={activeTargetZoneId}
        shouldSuppressClick={shouldSuppressInteractionClick}
        onClickBoothIndicator={onClickBoothIndicator}
        onClickZoneIndicator={onClickZoneIndicator}
      />

      {/* Optional Phase 3 Far Instanced Proxies & Parametric Roof */}
      {renderFarProxies?.()}
      {renderRoof?.({ cameraMode, isMobilePortrait })}

      {/* Authentic V27.5 Stylized Visitor Avatar (hidden in first-person view so camera never clips head) */}
      {!firstPersonMode && !immersivePortraitMode && (
        <AvatarCharacter
          name={playerName}
          color={playerColor}
          isSelf
          showNameTag={cameraMode !== 'focus'}
          liveTransform={getLivePlayerTransform}
          activeBoothName={focusedBooth?.boothName ?? null}
        />
      )}

      {/* Remote Visitors (Authentic V27.5 VisitorAvatar via Phase 4 Spatial AOI) */}
      <RemoteAvatarsLayer avatars={remoteAvatars} />

      {/* Client-side Ambient Visitors (10 on normal PC, 4 on weak PC; zero server load, hidden during booth Focus) */}
      <AmbientVisitorsLayer
        world={world}
        lowDetail={graphicsProfile.resolvedTier === 'performance'}
        hidden={cameraMode === 'focus'}
      />
    </>
  );
};

const CANVAS_STYLE: React.CSSProperties = {
  width: '100%',
  height: '100%',
  display: 'block',
  touchAction: 'none',
};

const handleCanvasCreated = ({ gl }: { gl: THREE.WebGLRenderer }) => {
  const canvas = gl.domElement;
  const onLost = (ev: Event) => {
    ev.preventDefault();
  };
  const onRestored = () => {
    gl.resetState();
  };
  canvas.addEventListener('webglcontextlost', onLost, false);
  canvas.addEventListener('webglcontextrestored', onRestored, false);
};

class WebGLFallbackBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            padding: 24,
            textAlign: 'center',
            background: 'linear-gradient(160deg, #003d82 0%, #0f172a 100%)',
            color: '#f8fafc',
            fontFamily: 'system-ui, sans-serif',
          }}
        >
          <div style={{ fontSize: 18, fontWeight: 800 }}>
            Trình duyệt chưa bật tăng tốc đồ họa 3D (WebGL)
          </div>
          <div style={{ fontSize: 13, color: '#cbd5e1', maxWidth: 420, lineHeight: 1.5 }}>
            Vui lòng bật Hardware Acceleration trong trình duyệt hoặc mở liên kết bằng Chrome / Safari để trải nghiệm đầy đủ không gian Triển Lãm 3D.
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: 4,
              padding: '10px 18px',
              borderRadius: 10,
              border: 'none',
              background: '#0ea5e9',
              color: '#fff',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Thử tải lại 3D
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}


const MobileBottomSheetCameraLift: React.FC = () => {
  const { camera, size } = useThree();
  const targetRatioRef = useRef(0);
  const currentRatioRef = useRef(0);
  const appliedRef = useRef(false);

  useEffect(() => {
    const onSheet = (ev: Event) => {
      const open = Boolean((ev as CustomEvent<{ open?: boolean }>).detail?.open);
      targetRatioRef.current = open ? 0.25 : 0;
    };
    window.addEventListener('cotab-mobile-sheet', onSheet);
    return () => {
      window.removeEventListener('cotab-mobile-sheet', onSheet);
      if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
        (camera as THREE.PerspectiveCamera).clearViewOffset();
      }
    };
  }, [camera]);

  useFrame((_, rawDelta) => {
    const cam = camera as THREE.PerspectiveCamera;
    if (!cam.isPerspectiveCamera) return;
    const delta = Math.min(Math.max(rawDelta, 0.001), 0.1);
    const next = THREE.MathUtils.lerp(
      currentRatioRef.current,
      targetRatioRef.current,
      1 - Math.exp(-10 * delta)
    );
    if (Math.abs(next - currentRatioRef.current) < 0.0004 && targetRatioRef.current === 0) {
      if (appliedRef.current) {
        currentRatioRef.current = 0;
        cam.clearViewOffset();
        appliedRef.current = false;
      }
      return;
    }
    currentRatioRef.current = next;
    const offsetY = Math.round(size.height * next);
    if (offsetY > 0) {
      cam.setViewOffset(size.width, size.height, 0, offsetY, size.width, size.height);
      appliedRef.current = true;
    } else if (appliedRef.current) {
      cam.clearViewOffset();
      appliedRef.current = false;
    }
  });

  return null;
};

export const DynamicExhibitionScene: React.FC<DynamicExhibitionSceneProps> = React.memo((props) => {
  const graphicsProfile = useMemo(
    () =>
      resolveV28GraphicsProfile(
        props.graphicsQuality ?? 'auto',
        Boolean(props.isMobileViewport || props.isMobilePortrait)
      ),
    [props.graphicsQuality, props.isMobileViewport, props.isMobilePortrait]
  );
  const spawnCamX = props.world.spawnPoint.x - Math.sin(props.world.spawnPoint.rotationY) * 6.5;
  const spawnCamZ = props.world.spawnPoint.z - Math.cos(props.world.spawnPoint.rotationY) * 6.5;
  const initialCamConfig = useMemo(
    () => ({
      fov: 48,
      near: 0.5,
      far: Math.max(450, props.world.hallDepth * 3.0),
      position: (props.cameraMode === 'explore'
        ? [spawnCamX, 3.2, spawnCamZ]
        : [0, 32, 48]) as [number, number, number],
    }),
    // Only compute initial camera config on world change
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.world.versionId, props.world.hallDepth]
  );
  const glConfig = useMemo(
    () => ({ antialias: graphicsProfile.antialias, powerPreference: 'high-performance' as const }),
    [graphicsProfile.antialias]
  );
  return (
    <WebGLFallbackBoundary>
      <Canvas
        shadows={graphicsProfile.shadows}
        dpr={graphicsProfile.dpr}
        camera={initialCamConfig}
        gl={glConfig}
        onCreated={handleCanvasCreated}
        style={CANVAS_STYLE}
      >
        <MobileBottomSheetCameraLift />
        <InnerDynamicScene {...props} />
      </Canvas>
    </WebGLFallbackBoundary>
  );
});
