import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { V28EnvironmentTheme, V28ExhibitionVersionDetail } from '../../services/v28Api';
import { V27PlazaGlb } from './V27VisualKit';

export interface EnvironmentLightingSpec {
  skyColor: string;
  fogColor: string;
  ambientIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  sunIntensity: number;
  sunColor: string;
  floorTint: string;
  apronColor: string;
}

export function getEnvironmentLightingSpec(theme?: V28EnvironmentTheme): EnvironmentLightingSpec {
  switch (theme) {
    case 'nguyen_hue_street':
      return {
        skyColor: '#bae6fd',
        fogColor: '#dbeafe',
        ambientIntensity: 0.92,
        hemiSky: '#e0f2fe',
        hemiGround: '#cbd5e1',
        hemiIntensity: 0.85,
        sunIntensity: 1.35,
        sunColor: '#fffbeb',
        floorTint: '#e2e8f0',
        apronColor: '#94a3b8',
      };
    case 'nha_trang_beach':
      return {
        skyColor: '#7dd3fc',
        fogColor: '#bae6fd',
        ambientIntensity: 0.96,
        hemiSky: '#e0f2fe',
        hemiGround: '#fde68a',
        hemiIntensity: 0.88,
        sunIntensity: 1.42,
        sunColor: '#fffdf0',
        floorTint: '#f3d19c',
        apronColor: '#f3d19c',
      };
    case 'countryside_village':
      return {
        skyColor: '#bae6fd',
        fogColor: '#ecfccb',
        ambientIntensity: 0.92,
        hemiSky: '#e0f2fe',
        hemiGround: '#a88a62',
        hemiIntensity: 0.85,
        sunIntensity: 1.32,
        sunColor: '#fffbeb',
        floorTint: '#c29b72',
        apronColor: '#7c9a3d',
      };
    case 'hoi_an_old_town':
      return {
        skyColor: '#bae6fd',
        fogColor: '#fef3c7',
        ambientIntensity: 0.94,
        hemiSky: '#e0f2fe',
        hemiGround: '#fde68a',
        hemiIntensity: 0.84,
        sunIntensity: 1.34,
        sunColor: '#fffbeb',
        floorTint: '#f5e6c8',
        apronColor: '#d4a373',
      };
    case 'da_lat_highland':
      return {
        skyColor: '#93c5fd',
        fogColor: '#e0f2fe',
        ambientIntensity: 0.92,
        hemiSky: '#dbeafe',
        hemiGround: '#bbf7d0',
        hemiIntensity: 0.86,
        sunIntensity: 1.36,
        sunColor: '#fffdf2',
        floorTint: '#e2e8f0',
        apronColor: '#4ade80',
      };
    case 'mekong_floating_market':
      return {
        skyColor: '#bae6fd',
        fogColor: '#d9f99d',
        ambientIntensity: 0.94,
        hemiSky: '#e0f2fe',
        hemiGround: '#8b6f4e',
        hemiIntensity: 0.86,
        sunIntensity: 1.35,
        sunColor: '#fffbeb',
        floorTint: '#9c7a56',
        apronColor: '#0284c7',
      };
    case 'indoor_hall':
    default:
      return {
        skyColor: '#eef2f7',
        fogColor: '#eef2f7',
        ambientIntensity: 0.82,
        hemiSky: '#f0f6ff',
        hemiGround: '#d8dee8',
        hemiIntensity: 0.72,
        sunIntensity: 1.18,
        sunColor: '#fffbf0',
        floorTint: '#ffffff',
        apronColor: '#cfd7e3',
      };
  }
}

const CLOUD_MAT = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.88 });
const TRUNK_MAT = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.88 });
const FOLIAGE_MAT = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.78 });
const PALM_FROND_MAT = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.72 });
const SAND_MAT = new THREE.MeshStandardMaterial({ color: '#f3d19c', roughness: 0.94 });
const OCEAN_MAT = new THREE.MeshStandardMaterial({
  color: '#0284c7',
  roughness: 0.18,
  metalness: 0.12,
  transparent: true,
  opacity: 0.92,
});
const FOAM_MAT = new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.72 });
const BAMBOO_MAT = new THREE.MeshStandardMaterial({ color: '#4d7c0f', roughness: 0.65 });
const TILE_ROOF_MAT = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.72 });
const BRICK_MAT = new THREE.MeshStandardMaterial({ color: '#c2410c', roughness: 0.86 });
const LOTUS_POND_MAT = new THREE.MeshStandardMaterial({
  color: '#0ea5e9',
  roughness: 0.2,
  metalness: 0.1,
  transparent: true,
  opacity: 0.88,
});
const LOTUS_LEAF_MAT = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.68 });
const LOTUS_FLOWER_MAT = new THREE.MeshStandardMaterial({ color: '#f472b6', roughness: 0.48 });
const LOTUS_CENTER_MAT = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.55 });
const REED_STALK_MAT = new THREE.MeshStandardMaterial({ color: '#4d7c0f', roughness: 0.78 });
const REED_HEAD_MAT = new THREE.MeshStandardMaterial({ color: '#5c3317', roughness: 0.9 });
const CERAMIC_TEAPOT_MAT = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.32, metalness: 0.08 });

function createCountrysideCanvasTex(
  w: number,
  h: number,
  repeatX: number,
  repeatY: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

const VILLAGE_STRAW_TEX = createCountrysideCanvasTex(128, 128, 3, 2, (ctx, w, h) => {
  ctx.fillStyle = '#c89232';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 240; i++) {
    const x = (i * 17) % w;
    const y = (i * 29) % h;
    const len = 18 + (i % 24);
    ctx.strokeStyle = i % 3 === 0 ? '#e6ba5c' : i % 3 === 1 ? '#9e6b1d' : '#d9a441';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + ((i % 5) - 2) * 1.4, y + len);
    ctx.stroke();
  }
  // Subtle horizontal thatch tier shadows
  for (let ty = 24; ty < h; ty += 32) {
    ctx.fillStyle = 'rgba(72, 42, 10, 0.22)';
    ctx.fillRect(0, ty, w, 4);
  }
});

const VILLAGE_TILE_TEX = createCountrysideCanvasTex(128, 128, 4, 3, (ctx, w, h) => {
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(0, 0, w, h);
  const rows = 8;
  const cols = 8;
  const rh = h / rows;
  const cw = w / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const cx = c * cw + offset;
      const cy = r * rh;
      ctx.fillStyle = (r + c) % 3 === 0 ? '#c2410c' : (r + c) % 2 === 0 ? '#b91c1c' : '#a82315';
      ctx.beginPath();
      ctx.arc(cx + cw / 2, cy + rh * 0.55, cw * 0.48, 0, Math.PI, false);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + cw, cy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(69, 10, 10, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
});

const VILLAGE_BAMBOO_TEX = createCountrysideCanvasTex(64, 128, 1, 2, (ctx, w, h) => {
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#857038');
  grad.addColorStop(0.45, '#bfa55a');
  grad.addColorStop(1, '#7c6831');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Natural bamboo nodal rings (đốt tre)
  for (let y = 24; y < h; y += 36) {
    ctx.fillStyle = 'rgba(58, 45, 18, 0.55)';
    ctx.fillRect(0, y, w, 3);
    ctx.fillStyle = 'rgba(235, 220, 155, 0.45)';
    ctx.fillRect(0, y + 3, w, 2);
  }
});

const VILLAGE_CLAY_TEX = createCountrysideCanvasTex(128, 128, 2, 1, (ctx, w, h) => {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#5a2110');
  grad.addColorStop(0.28, '#9a4122');
  grad.addColorStop(0.68, '#7c3218');
  grad.addColorStop(1, '#4a1b0d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Subtle wheel-thrown ceramic rings
  for (let y = 8; y < h; y += 10) {
    ctx.fillStyle = y % 20 === 0 ? 'rgba(255, 210, 175, 0.12)' : 'rgba(30, 10, 4, 0.16)';
    ctx.fillRect(0, y, w, 2);
  }
});

const VILLAGE_RICE_RIPE_TEX = createCountrysideCanvasTex(128, 128, 4, 4, (ctx, w, h) => {
  ctx.fillStyle = '#ca8a04';
  ctx.fillRect(0, 0, w, h);
  for (let r = 0; r < h; r += 8) {
    ctx.fillStyle = r % 16 === 0 ? '#eab308' : '#d97706';
    ctx.fillRect(0, r, w, 4);
    for (let x = 2; x < w; x += 6) {
      ctx.fillStyle = '#fde047';
      ctx.fillRect(x + (r % 4), r + 1, 2.5, 3.5);
    }
  }
});

const VILLAGE_RICE_GREEN_TEX = createCountrysideCanvasTex(128, 128, 4, 4, (ctx, w, h) => {
  ctx.fillStyle = '#4d7c0f';
  ctx.fillRect(0, 0, w, h);
  for (let r = 0; r < h; r += 8) {
    ctx.fillStyle = r % 16 === 0 ? '#65a30d' : '#3f6212';
    ctx.fillRect(0, r, w, 4);
    for (let x = 2; x < w; x += 6) {
      ctx.fillStyle = '#a3e635';
      ctx.fillRect(x + (r % 4), r + 1, 2.5, 3.5);
    }
  }
});

const BAMBOO_FENCE_MAT = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  map: VILLAGE_BAMBOO_TEX ?? undefined,
  roughness: 0.72,
});
const HAYSTACK_MAT = new THREE.MeshStandardMaterial({
  color: '#f7df9c',
  map: VILLAGE_STRAW_TEX ?? undefined,
  roughness: 0.92,
});
const CLAY_JAR_MAT = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  map: VILLAGE_CLAY_TEX ?? undefined,
  roughness: 0.36,
  metalness: 0.08,
});
const THATCH_ROOF_MAT = new THREE.MeshStandardMaterial({
  color: '#e6c57a',
  map: VILLAGE_STRAW_TEX ?? undefined,
  roughness: 0.94,
});
const VILLAGE_TILE_ROOF_MAT = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  map: VILLAGE_TILE_TEX ?? undefined,
  roughness: 0.68,
});
const MOUND_SOIL_MAT = new THREE.MeshStandardMaterial({ color: '#5c4a32', roughness: 0.95 });
const WILDFLOWER_YELLOW_MAT = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.6 });
const WILDFLOWER_PINK_MAT = new THREE.MeshStandardMaterial({ color: '#fb7185', roughness: 0.6 });
const WILDFLOWER_WHITE_MAT = new THREE.MeshStandardMaterial({ color: '#fffbeb', roughness: 0.65 });
const STONE_PEBBLE_MAT = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.85 });
const RICE_FIELD_RIPE_MAT = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  map: VILLAGE_RICE_RIPE_TEX ?? undefined,
  roughness: 0.88,
});
const RICE_FIELD_GREEN_MAT = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  map: VILLAGE_RICE_GREEN_TEX ?? undefined,
  roughness: 0.86,
});
const RICE_BUND_MAT = new THREE.MeshStandardMaterial({ color: '#785c38', roughness: 0.95 });
const VILLAGE_WALL_MATS = [
  new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.82 }),
  new THREE.MeshStandardMaterial({ color: '#f5f5f4', roughness: 0.84 }),
  new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.8 }),
];
const CITY_WALL_MATS = [
  new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.55 }),
  new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.5 }),
  new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.45, metalness: 0.15 }),
];
const CITY_GLASS_MAT = new THREE.MeshStandardMaterial({
  color: '#38bdf8',
  roughness: 0.15,
  metalness: 0.45,
});
const LAMP_POLE_MAT = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4, metalness: 0.5 });
const HOI_AN_WALL_MAT = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.78 });
const HOI_AN_ROOF_MAT = new THREE.MeshStandardMaterial({ color: '#7c2d12', roughness: 0.8 });
const HOI_AN_WOOD_MAT = new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.72 });
const HOI_AN_GOLD_MAT = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.35, metalness: 0.55 });
const HOI_AN_TASSEL_MAT = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.8 });
const HOI_AN_CABLE_MAT = new THREE.MeshBasicMaterial({ color: '#292524' });

function createHoiAnLanternMaterial(baseHex: string, glowHex: string): THREE.MeshBasicMaterial {
  if (typeof document === 'undefined') {
    return new THREE.MeshBasicMaterial({ color: baseHex });
  }
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Warm silk glow gradient (brighter belly, richer top & bottom)
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, baseHex);
    grad.addColorStop(0.5, glowHex);
    grad.addColorStop(1, baseHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Delicate vertical bamboo ribs (nan tre dọc)
    const ribs = 12;
    const step = canvas.width / ribs;
    ctx.strokeStyle = 'rgba(40, 12, 4, 0.34)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < ribs; i += 1) {
      const x = i * step + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }

    // Subtle golden brocade trim bands near top & bottom caps
    ctx.fillStyle = 'rgba(253, 224, 71, 0.55)';
    ctx.fillRect(0, 4, canvas.width, 3);
    ctx.fillRect(0, canvas.height - 7, canvas.width, 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return new THREE.MeshBasicMaterial({ map: tex });
}

const LANTERN_MATS = [
  createHoiAnLanternMaterial('#dc2626', '#fb7185'), // Đỏ son Hội An
  createHoiAnLanternMaterial('#d97706', '#fde047'), // Vàng nghệ ấm
  createHoiAnLanternMaterial('#db2777', '#f9a8d4'), // Hồng sen
  createHoiAnLanternMaterial('#0f766e', '#5eead4'), // Xanh ngọc
  createHoiAnLanternMaterial('#ea580c', '#fdba74'), // Cam đào
  createHoiAnLanternMaterial('#7e22ce', '#d8b4fe'), // Tím Huế
];

const HOI_AN_LANTERN_BODY_GEOM = new THREE.SphereGeometry(0.32, 12, 10);
const HOI_AN_LANTERN_CAP_GEOM = new THREE.CylinderGeometry(0.15, 0.15, 0.06, 10);
const HOI_AN_LANTERN_RING_GEOM = new THREE.CylinderGeometry(0.17, 0.17, 0.025, 10);
const HOI_AN_LANTERN_TASSEL_GEOM = new THREE.ConeGeometry(0.065, 0.34, 8);
const HOI_AN_LANTERN_CORD_GEOM = new THREE.CylinderGeometry(0.014, 0.014, 0.38, 6);
const PINE_LEAF_MAT = new THREE.MeshStandardMaterial({ color: '#166534', roughness: 0.82 });
const DALAT_HILL_MAT = new THREE.MeshStandardMaterial({ color: '#4d7c0f', roughness: 0.9 });
const HYDRANGEA_MATS = [
  new THREE.MeshStandardMaterial({ color: '#60a5fa', roughness: 0.65 }),
  new THREE.MeshStandardMaterial({ color: '#a78bfa', roughness: 0.65 }),
  new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.65 }),
];
const MEKONG_RIVER_MAT = new THREE.MeshStandardMaterial({
  color: '#0d9488',
  roughness: 0.22,
  metalness: 0.1,
  transparent: true,
  opacity: 0.9,
});
const BOAT_WOOD_MAT = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.82 });
const FRUIT_CARGO_MATS = [
  new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.7 }),
  new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.7 }),
  new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.7 }),
];

const MorningClouds: React.FC<{ spreadX: number; spreadZ: number }> = React.memo(({ spreadX, spreadZ }) => {
  const clouds = useMemo(
    () => [
      [-spreadX * 0.6, 46, -spreadZ * 0.6, 1.3],
      [spreadX * 0.5, 52, -spreadZ * 0.55, 1.5],
      [-spreadX * 0.3, 48, spreadZ * 0.4, 1.1],
      [spreadX * 0.65, 44, spreadZ * 0.5, 1.25],
      [0, 56, -spreadZ * 0.8, 1.7],
    ],
    [spreadX, spreadZ]
  );

  return (
    <group name="MorningClouds">
      {clouds.map(([x, y, z, s], i) => (
        <group key={i} position={[x, y, z]} scale={[s, s, s]}>
          <mesh position={[0, 0, 0]} material={CLOUD_MAT}>
            <sphereGeometry args={[4.5, 12, 10]} />
          </mesh>
          <mesh position={[-3.6, -0.6, 0.5]} material={CLOUD_MAT}>
            <sphereGeometry args={[3.4, 10, 8]} />
          </mesh>
          <mesh position={[3.8, -0.5, -0.4]} material={CLOUD_MAT}>
            <sphereGeometry args={[3.6, 10, 8]} />
          </mesh>
        </group>
      ))}
    </group>
  );
});

function buildStylizedDaLatHill(
  width: number,
  depth: number,
  maxHeight: number,
  seed: number,
  baseHex: string,
  topHex: string
): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(width, depth, 64, 16);
  geom.rotateX(-Math.PI / 2);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cBase = new THREE.Color(baseHex);
  const cTop = new THREE.Color(topHex);
  const cTmp = new THREE.Color();

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const nx = x / (width * 0.5);
    const nz = z / (depth * 0.5);
    const zEnv = Math.max(0, Math.cos(nz * Math.PI * 0.5));
    const xEnv = Math.max(0, 1 - Math.pow(Math.abs(nx), 2.4));
    const env = Math.pow(zEnv, 1.3) * xEnv;
    const wave =
      0.56 * (0.5 + 0.5 * Math.sin(x * 0.036 + seed)) +
      0.3 * (0.5 + 0.5 * Math.cos(x * 0.078 + seed * 1.9)) +
      0.14 * (0.5 + 0.5 * Math.sin(x * 0.14 - seed));
    const hNorm = Math.min(1, Math.max(0, wave * env));
    pos.setY(i, hNorm * maxHeight - 0.35);

    cTmp.copy(cBase).lerp(cTop, hNorm);
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  return geom;
}

const STYLIZED_DALAT_HILL_MAT = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.92,
  metalness: 0.0,
});

const DaLatHighlandHills: React.FC<{ hallWidth: number; halfD: number }> = React.memo(({ hallWidth, halfD }) => {
  const { frontGeom, backGeom } = useMemo(() => {
    const front = buildStylizedDaLatHill(hallWidth + 130, 40, 13.5, 0.7, '#4c943a', '#357332');
    const back = buildStylizedDaLatHill(hallWidth + 200, 52, 22.0, 2.5, '#3f7c58', '#689db2');
    return { frontGeom: front, backGeom: back };
  }, [hallWidth]);

  React.useEffect(() => {
    return () => {
      frontGeom.dispose();
      backGeom.dispose();
    };
  }, [frontGeom, backGeom]);

  return (
    <group name="DaLatStylizedHills">
      <mesh geometry={frontGeom} material={STYLIZED_DALAT_HILL_MAT} position={[0, 0, -halfD - 32]} />
      <mesh geometry={backGeom} material={STYLIZED_DALAT_HILL_MAT} position={[0, 0, -halfD - 54]} />
    </group>
  );
});

const BEACH_POLE_MAT = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
const BEACH_LOUNGER_WOOD_MAT = new THREE.MeshStandardMaterial({ color: '#d4a373', roughness: 0.78 });
const BEACH_TOWEL_MATS = [
  new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.85 }),
  new THREE.MeshStandardMaterial({ color: '#fb7185', roughness: 0.85 }),
  new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.85 }),
];

function createBeachUmbrellaTexture(stripeColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const slices = 8;
    const w = canvas.width / slices;
    for (let i = 0; i < slices; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? stripeColor : '#ffffff';
      ctx.fillRect(i * w, 0, w, canvas.height);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const BEACH_UMBRELLA_COLORS = ['#ef4444', '#0284c7', '#f59e0b', '#0d9488'];

const BeachUmbrellaSet: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  variant?: number;
}> = React.memo(({ position, rotationY = 0, variant = 0 }) => {
  const color = BEACH_UMBRELLA_COLORS[variant % BEACH_UMBRELLA_COLORS.length];
  const towelMat = BEACH_TOWEL_MATS[variant % BEACH_TOWEL_MATS.length];
  const canopyTex = useMemo(() => createBeachUmbrellaTexture(color), [color]);
  const canopyMat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: canopyTex, roughness: 0.72, side: THREE.DoubleSide }),
    [canopyTex]
  );

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Slightly tilted striped beach umbrella */}
      <group rotation={[0.08, 0, -0.06]}>
        <mesh position={[0, 1.35, 0]} material={BEACH_POLE_MAT}>
          <cylinderGeometry args={[0.045, 0.055, 2.7, 8]} />
        </mesh>
        <mesh position={[0, 2.45, 0]} material={canopyMat}>
          <coneGeometry args={[1.95, 0.72, 16, 1, true]} />
        </mesh>
      </group>
      {/* Two wooden beach loungers with colorful towels */}
      {[-0.85, 0.85].map((ox, i) => (
        <group key={i} position={[ox, 0, 0.25]} rotation={[0, i === 0 ? 0.12 : -0.12, 0]}>
          <mesh position={[0, 0.26, 0]} material={BEACH_LOUNGER_WOOD_MAT}>
            <boxGeometry args={[0.72, 0.08, 1.75]} />
          </mesh>
          <mesh position={[0, 0.31, 0.08]} material={towelMat}>
            <boxGeometry args={[0.64, 0.03, 1.45]} />
          </mesh>
          <mesh position={[0, 0.48, -0.72]} rotation={[0.55, 0, 0]} material={BEACH_LOUNGER_WOOD_MAT}>
            <boxGeometry args={[0.7, 0.06, 0.65]} />
          </mesh>
          <mesh position={[-0.26, 0.13, -0.68]} material={BEACH_LOUNGER_WOOD_MAT}>
            <boxGeometry args={[0.08, 0.26, 0.08]} />
          </mesh>
          <mesh position={[0.26, 0.13, -0.68]} material={BEACH_LOUNGER_WOOD_MAT}>
            <boxGeometry args={[0.08, 0.26, 0.08]} />
          </mesh>
          <mesh position={[-0.26, 0.13, 0.68]} material={BEACH_LOUNGER_WOOD_MAT}>
            <boxGeometry args={[0.08, 0.26, 0.08]} />
          </mesh>
          <mesh position={[0.26, 0.13, 0.68]} material={BEACH_LOUNGER_WOOD_MAT}>
            <boxGeometry args={[0.08, 0.26, 0.08]} />
          </mesh>
        </group>
      ))}
    </group>
  );
});

const CoconutPalm: React.FC<{ position: [number, number, number]; scale?: number }> = React.memo(
  ({ position, scale = 1 }) => (
    <group position={position} scale={[scale, scale, scale]}>
      <mesh position={[0, 3.2, 0]} rotation={[0.06, 0, 0.04]} material={TRUNK_MAT}>
        <cylinderGeometry args={[0.16, 0.28, 6.4, 8]} />
      </mesh>
      <group position={[0.12, 6.3, 0.1]}>
        {[0, 1, 2, 3, 4, 5].map((idx) => (
          <mesh
            key={idx}
            rotation={[0.45, (idx * Math.PI) / 3, 0]}
            position={[Math.sin((idx * Math.PI) / 3) * 1.1, -0.1, Math.cos((idx * Math.PI) / 3) * 1.1]}
            material={PALM_FROND_MAT}
          >
            <boxGeometry args={[0.45, 0.08, 2.4]} />
          </mesh>
        ))}
      </group>
    </group>
  )
);

const BambooCluster: React.FC<{ position: [number, number, number] }> = React.memo(({ position }) => (
  <group position={position}>
    {[
      [-0.4, 0, -0.2, 0.05],
      [0.2, 0, -0.35, -0.06],
      [0.45, 0, 0.25, 0.04],
      [-0.15, 0, 0.4, -0.03],
    ].map(([ox, oy, oz, tilt], i) => (
      <group key={i} position={[ox, oy, oz]} rotation={[tilt, 0, tilt]}>
        <mesh position={[0, 2.8, 0]} material={BAMBOO_MAT}>
          <cylinderGeometry args={[0.07, 0.09, 5.6, 6]} />
        </mesh>
        <mesh position={[0, 5.2, 0]} material={FOLIAGE_MAT}>
          <sphereGeometry args={[0.9, 8, 6]} />
        </mesh>
      </group>
    ))}
  </group>
));

/** Mossy soil mound + pebbles + wildflowers anchoring a bamboo clump into the ground */
const VillageBambooMound: React.FC<{
  position: [number, number, number];
  radius?: number;
}> = React.memo(({ position, radius = 1.45 }) => (
  <group position={position}>
    {/* Two-tiered mossy earth mound */}
    <mesh position={[0, 0.05, 0]} material={MOUND_SOIL_MAT}>
      <cylinderGeometry args={[radius * 0.88, radius * 1.05, 0.1, 12]} />
    </mesh>
    <mesh position={[0, 0.11, 0]} material={BAMBOO_MAT}>
      <cylinderGeometry args={[radius * 0.62, radius * 0.82, 0.06, 10]} />
    </mesh>
    {/* River pebbles clustered naturally around the base */}
    {[
      [radius * 0.68, 0.1, radius * 0.32, 0.19, 1.25, 0.55, 0.9],
      [-radius * 0.62, 0.09, -radius * 0.34, 0.16, 1.0, 0.5, 1.15],
      [radius * 0.25, 0.08, radius * 0.72, 0.14, 1.1, 0.48, 0.85],
    ].map(([px, py, pz, s, sx, sy, sz], i) => (
      <mesh key={`peb-${i}`} position={[px, py, pz]} material={STONE_PEBBLE_MAT} scale={[sx, sy, sz]}>
        <dodecahedronGeometry args={[s, 0]} />
      </mesh>
    ))}
    {/* Layered grass tufts + yellow, pink & white wildflowers */}
    {[
      [radius * 0.46, -radius * 0.5, WILDFLOWER_YELLOW_MAT, 0.24],
      [-radius * 0.52, radius * 0.46, WILDFLOWER_PINK_MAT, 0.22],
      [radius * 0.12, -radius * 0.68, WILDFLOWER_WHITE_MAT, 0.19],
      [-radius * 0.66, -radius * 0.12, WILDFLOWER_YELLOW_MAT, 0.2],
    ].map(([fx, fz, fMat, bushR], i) => (
      <group key={`fl-${i}`} position={[fx as number, 0.14, fz as number]}>
        <mesh material={FOLIAGE_MAT} scale={[1.15, 0.75, 1.15]}>
          <dodecahedronGeometry args={[bushR as number, 0]} />
        </mesh>
        <mesh position={[0.06, 0.16, 0.04]} material={fMat as THREE.Material}>
          <sphereGeometry args={[0.075, 6, 5]} />
        </mesh>
        <mesh position={[-0.08, 0.14, -0.05]} material={fMat as THREE.Material}>
          <sphereGeometry args={[0.065, 6, 5]} />
        </mesh>
      </group>
    ))}
  </group>
));

// Shared materials & geometries for authentic Hoi An Lantern Canopy (#1) & Low Wooden Tea Corner (#4)
const HOIAN_WIRE_MAT = new THREE.MeshBasicMaterial({ color: '#1e293b' });
const HOIAN_LANTERN_COLORS = [
  new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 0.45, roughness: 0.55 }),
  new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#d97706', emissiveIntensity: 0.42, roughness: 0.55 }),
  new THREE.MeshStandardMaterial({ color: '#ec4899', emissive: '#db2777', emissiveIntensity: 0.42, roughness: 0.55 }),
  new THREE.MeshStandardMaterial({ color: '#14b8a6', emissive: '#0d9488', emissiveIntensity: 0.38, roughness: 0.55 }),
  new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#ea580c', emissiveIntensity: 0.44, roughness: 0.55 }),
];
const HOIAN_TASSEL_MAT = new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.85 });
const HOIAN_CAP_GOLD_MAT = new THREE.MeshStandardMaterial({ color: '#ca8a04', roughness: 0.38, metalness: 0.45 });
const HOIAN_TEAK_MAT = new THREE.MeshStandardMaterial({ color: '#6b3e21', roughness: 0.72, metalness: 0.04 });
const HOIAN_TEAK_DARK_MAT = new THREE.MeshStandardMaterial({ color: '#4a2914', roughness: 0.78, metalness: 0.04 });
const HOIAN_CERAMIC_MAT = new THREE.MeshStandardMaterial({ color: '#e7e5e4', roughness: 0.32, metalness: 0.08 });
const HOIAN_TEA_MAT = new THREE.MeshStandardMaterial({ color: '#713f12', roughness: 0.25, metalness: 0.05 });
const HOIAN_NON_LA_MAT = new THREE.MeshStandardMaterial({ color: '#e9cfa0', roughness: 0.86, metalness: 0.0 });
const HOIAN_NON_LA_BAND_MAT = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.82 });

const HOIAN_LANTERN_BODY_GEOM = new THREE.SphereGeometry(0.26, 12, 10);
const HOIAN_LANTERN_CAP_GEOM = new THREE.CylinderGeometry(0.08, 0.11, 0.06, 10);
const HOIAN_LANTERN_TASSEL_GEOM = new THREE.ConeGeometry(0.045, 0.22, 6);
const HOIAN_WIRE_SEG_GEOM = new THREE.BoxGeometry(1, 0.025, 0.025);
const HOIAN_TABLE_TOP_GEOM = new THREE.BoxGeometry(1.12, 0.06, 0.72);
const HOIAN_TABLE_LEG_GEOM = new THREE.BoxGeometry(0.07, 0.52, 0.07);
const HOIAN_STOOL_TOP_GEOM = new THREE.BoxGeometry(0.38, 0.05, 0.38);
const HOIAN_STOOL_LEG_GEOM = new THREE.BoxGeometry(0.05, 0.34, 0.05);
const HOIAN_TEAPOT_GEOM = new THREE.SphereGeometry(0.095, 10, 8);
const HOIAN_TEACUP_GEOM = new THREE.CylinderGeometry(0.036, 0.028, 0.052, 8);
const HOIAN_TRAY_GEOM = new THREE.CylinderGeometry(0.28, 0.26, 0.03, 14);
const HOIAN_NON_LA_GEOM = new THREE.ConeGeometry(0.28, 0.2, 16);

// Shared materials & geometries for authentic Nha Trang Beachfront Homestay Bungalows & Seagulls
const HOMESTAY_WALL_MAT = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.78, metalness: 0.02 });
const HOMESTAY_BLUE_TRIM_MAT = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.55, metalness: 0.08 });
const HOMESTAY_DECK_MAT = new THREE.MeshStandardMaterial({ color: '#9c6f44', roughness: 0.82, metalness: 0.02 });
const HOMESTAY_DECK_DARK_MAT = new THREE.MeshStandardMaterial({ color: '#6d4727', roughness: 0.85, metalness: 0.02 });
const HOMESTAY_THATCH_MAT = new THREE.MeshStandardMaterial({ color: '#c89b54', roughness: 0.92, metalness: 0.0 });
const HOMESTAY_THATCH_TOP_MAT = new THREE.MeshStandardMaterial({ color: '#9c7134', roughness: 0.9, metalness: 0.0 });
const HOMESTAY_GLASS_MAT = new THREE.MeshStandardMaterial({ color: '#67b7dc', roughness: 0.16, metalness: 0.35 });
const HOMESTAY_LAMP_MAT = new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#f59e0b', emissiveIntensity: 0.8, roughness: 0.3 });
const HOMESTAY_SEAGULL_MAT = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 });

const HOMESTAY_DECK_GEOM = new THREE.BoxGeometry(5.6, 0.32, 6.0);
const HOMESTAY_STEP_GEOM = new THREE.BoxGeometry(2.6, 0.14, 0.45);
const HOMESTAY_BODY_GEOM = new THREE.BoxGeometry(4.8, 3.0, 4.2);
const HOMESTAY_ROOF_GEOM = new THREE.ConeGeometry(4.6, 2.2, 4);
const HOMESTAY_DOOR_GEOM = new THREE.BoxGeometry(2.1, 2.25, 0.12);
const HOMESTAY_WIN_GEOM = new THREE.BoxGeometry(1.1, 1.05, 0.12);
const HOMESTAY_POST_GEOM = new THREE.BoxGeometry(0.16, 2.75, 0.16);
const HOMESTAY_RAIL_GEOM = new THREE.BoxGeometry(2.0, 0.08, 0.1);
const HOMESTAY_STILT_GEOM = new THREE.BoxGeometry(0.28, 0.52, 0.28);
const SEAGULL_WING_GEOM = new THREE.BoxGeometry(0.68, 0.04, 0.16);
const SEAGULL_BODY_GEOM = new THREE.ConeGeometry(0.08, 0.42, 6);

/** Multi-room 2-story coastal Nha Trang beachfront homestay (clean pitched roof, sliding door mullions, balcony dividers & potted plants) */
const NhaTrangHomestay: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  scale?: number;
}> = React.memo(({ position, rotationY = 0, scale = 1 }) => {
  const roomXs = [-4.2, 0, 4.2];
  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={[scale, scale, scale]}>
      {/* Stilt piers supporting the long beachfront deck */}
      {[-6.2, -3.1, 0, 3.1, 6.2].map((sx) =>
        [-2.6, 2.6].map((sz) => (
          <mesh
            key={`stilt-${sx}-${sz}`}
            position={[sx, 0.22, sz]}
            geometry={HOMESTAY_STILT_GEOM}
            material={HOMESTAY_DECK_DARK_MAT}
          />
        ))
      )}

      {/* Long raised timber veranda deck + wide center entry stairs */}
      <mesh position={[0, 0.48, 0]} scale={[2.46, 1, 1.04]} geometry={HOMESTAY_DECK_GEOM} material={HOMESTAY_DECK_MAT} />
      <mesh position={[0, 0.28, 3.24]} scale={[1.45, 1, 1]} geometry={HOMESTAY_STEP_GEOM} material={HOMESTAY_DECK_MAT} />
      <mesh position={[0, 0.12, 3.65]} scale={[1.45, 1, 1]} geometry={HOMESTAY_STEP_GEOM} material={HOMESTAY_DECK_DARK_MAT} />

      {/* Ground floor: 3-bay wide white-washed building with blue skirting & cornice */}
      <mesh position={[0, 2.1, -0.65]} scale={[2.75, 1, 1.02]} geometry={HOMESTAY_BODY_GEOM} material={HOMESTAY_WALL_MAT} />
      <mesh position={[0, 0.72, -0.65]} scale={[2.77, 0.08, 1.04]} geometry={HOMESTAY_BODY_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
      <mesh position={[0, 3.62, -0.65]} scale={[2.82, 0.1, 1.18]} geometry={HOMESTAY_BODY_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />

      {/* Second floor balcony slab extending forward */}
      <mesh position={[0, 3.74, 0.22]} scale={[2.48, 0.65, 0.98]} geometry={HOMESTAY_DECK_GEOM} material={HOMESTAY_DECK_MAT} />

      {/* Second floor: 3-bay ocean-view rooms */}
      <mesh position={[0, 5.26, -0.65]} scale={[2.75, 0.96, 1.02]} geometry={HOMESTAY_BODY_GEOM} material={HOMESTAY_WALL_MAT} />
      <mesh position={[0, 6.72, -0.65]} scale={[2.82, 0.09, 1.08]} geometry={HOMESTAY_BODY_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />

      {/* 3 Ground + 3 Upper rooms: crisp 2-panel sliding glass doors with white mullions, privacy walls & warm porch lamps */}
      {roomXs.map((rx, idx) => (
        <group key={`bay-${idx}`}>
          {/* Ground floor room door + center & horizontal mullions + lamp */}
          <mesh position={[rx, 1.86, 1.50]} scale={[1.12, 1.06, 0.8]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
          <mesh position={[rx, 1.86, 1.53]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_GLASS_MAT} />
          <mesh position={[rx, 1.86, 1.59]} scale={[0.04, 1.0, 0.5]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[rx, 1.86, 1.59]} scale={[1.0, 0.035, 0.5]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[rx, 3.24, 2.25]}>
            <sphereGeometry args={[0.13, 8, 8]} />
            <primitive object={HOMESTAY_LAMP_MAT} attach="material" />
          </mesh>

          {/* Ground porch wooden railings flanking the stairs */}
          {idx !== 1 && (
            <>
              <mesh position={[rx, 1.18, 2.86]} scale={[1.95, 1.0, 0.9]} geometry={HOMESTAY_RAIL_GEOM} material={HOMESTAY_DECK_DARK_MAT} />
              <mesh position={[rx, 0.92, 2.86]} scale={[1.95, 0.7, 0.7]} geometry={HOMESTAY_RAIL_GEOM} material={HOMESTAY_WALL_MAT} />
            </>
          )}

          {/* Second floor room door + mullions + lamp */}
          <mesh position={[rx, 4.96, 1.50]} scale={[1.12, 1.02, 0.8]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
          <mesh position={[rx, 4.96, 1.53]} scale={[1, 0.96, 1]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_GLASS_MAT} />
          <mesh position={[rx, 4.96, 1.59]} scale={[0.04, 0.96, 0.5]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[rx, 4.96, 1.59]} scale={[1.0, 0.035, 0.5]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[rx, 6.32, 2.25]}>
            <sphereGeometry args={[0.13, 8, 8]} />
            <primitive object={HOMESTAY_LAMP_MAT} attach="material" />
          </mesh>

          {/* Full-length upper balcony glass railing + ocean-blue handrail */}
          <mesh position={[rx, 4.24, 2.95]} scale={[1.98, 7.6, 0.45]} geometry={HOMESTAY_RAIL_GEOM} material={HOMESTAY_GLASS_MAT} />
          <mesh position={[rx, 4.58, 2.95]} scale={[2.04, 1.1, 1.1]} geometry={HOMESTAY_RAIL_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[rx, 3.88, 2.95]} scale={[2.04, 0.9, 1.1]} geometry={HOMESTAY_RAIL_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
        </group>
      ))}

      {/* Balcony privacy divider walls between adjacent rooms on both floors */}
      {[-2.15, 2.15].map((dx, i) => (
        <group key={`div-${i}`}>
          <mesh position={[dx, 2.08, 2.16]} scale={[0.05, 0.92, 0.32]} geometry={HOMESTAY_BODY_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[dx, 5.18, 2.16]} scale={[0.05, 0.92, 0.32]} geometry={HOMESTAY_BODY_GEOM} material={HOMESTAY_WALL_MAT} />
        </group>
      ))}

      {/* Small coastal potted plants flanking the center entry stairs */}
      {[-2.4, 2.4].map((px, i) => (
        <group key={`pot-${i}`} position={[px, 0.64, 2.55]}>
          <mesh position={[0, 0.22, 0]} material={CLAY_JAR_MAT}>
            <cylinderGeometry args={[0.26, 0.18, 0.44, 10]} />
          </mesh>
          <mesh position={[0, 0.56, 0]} material={PINE_LEAF_MAT}>
            <sphereGeometry args={[0.32, 8, 8]} />
          </mesh>
        </group>
      ))}

      {/* Rich Rear Facade Details (visible directly from the exhibition walkway!) */}
      {roomXs.map((rx, idx) => (
        <group key={`rear-${idx}`}>
          {/* Ground floor rear window / center lobby wooden door + awning + sconce */}
          {idx === 1 ? (
            <>
              <mesh position={[rx, 1.82, -2.82]} scale={[1.18, 1.05, 0.8]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
              <mesh position={[rx, 1.82, -2.85]} scale={[0.96, 0.96, 1]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_DECK_MAT} />
              <mesh position={[rx, 1.82, -2.90]} scale={[0.65, 0.42, 0.4]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_GLASS_MAT} />
              <mesh position={[rx, 3.08, -3.22]} rotation={[-0.22, 0, 0]} material={HOMESTAY_BLUE_TRIM_MAT}>
                <boxGeometry args={[3.1, 0.14, 0.95]} />
              </mesh>
              <mesh position={[rx, 0.62, -3.18]} material={HOMESTAY_DECK_MAT}>
                <boxGeometry args={[2.8, 0.16, 0.85]} />
              </mesh>
            </>
          ) : (
            <>
              <mesh position={[rx, 2.1, -2.82]} scale={[1.38, 1.24, 0.8]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
              <mesh position={[rx, 2.1, -2.85]} scale={[1.24, 1.1, 1]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_GLASS_MAT} />
              <mesh position={[rx, 2.1, -2.90]} scale={[0.05, 1.1, 0.5]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_WALL_MAT} />
              <mesh position={[rx, 2.1, -2.90]} scale={[1.24, 0.045, 0.5]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_WALL_MAT} />
              <mesh position={[rx, 2.9, -3.02]} rotation={[-0.18, 0, 0]} material={HOMESTAY_DECK_DARK_MAT}>
                <boxGeometry args={[1.9, 0.1, 0.46]} />
              </mesh>
            </>
          )}

          {/* Second floor rear windows with shutters, mullions & warm sconce lamps */}
          <mesh position={[rx, 5.15, -2.82]} scale={[1.45, 1.28, 0.8]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
          <mesh position={[rx, 5.15, -2.85]} scale={[1.3, 1.14, 1]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_GLASS_MAT} />
          <mesh position={[rx, 5.15, -2.90]} scale={[0.05, 1.14, 0.5]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[rx, 5.15, -2.90]} scale={[1.3, 0.045, 0.5]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_WALL_MAT} />
          {/* Wooden side shutters framing each upper rear window */}
          <mesh position={[rx - 0.96, 5.15, -2.86]} material={HOMESTAY_DECK_MAT}>
            <boxGeometry args={[0.32, 1.28, 0.06]} />
          </mesh>
          <mesh position={[rx + 0.96, 5.15, -2.86]} material={HOMESTAY_DECK_MAT}>
            <boxGeometry args={[0.32, 1.28, 0.06]} />
          </mesh>
          {/* Warm exterior wall sconce light */}
          <mesh position={[rx, 6.22, -2.96]}>
            <sphereGeometry args={[0.13, 8, 8]} />
            <primitive object={HOMESTAY_LAMP_MAT} attach="material" />
          </mesh>

          {/* Coastal flowerbed planter box lining the rear ground base */}
          {idx !== 1 && (
            <group position={[rx, 0.44, -3.12]}>
              <mesh position={[0, 0.16, 0]} material={HOMESTAY_DECK_DARK_MAT}>
                <boxGeometry args={[2.6, 0.34, 0.58]} />
              </mesh>
              <mesh position={[-0.72, 0.46, 0]} material={PINE_LEAF_MAT}>
                <sphereGeometry args={[0.3, 7, 7]} />
              </mesh>
              <mesh position={[0, 0.52, 0]} material={PINE_LEAF_MAT}>
                <sphereGeometry args={[0.36, 7, 7]} />
              </mesh>
              <mesh position={[0.72, 0.46, 0]} material={PINE_LEAF_MAT}>
                <sphereGeometry args={[0.3, 7, 7]} />
              </mesh>
            </group>
          )}
        </group>
      ))}

      {/* Vertical wooden architectural pilasters dividing the 3 rear bays */}
      {[-6.52, -2.15, 2.15, 6.52].map((px, i) => (
        <mesh
          key={`rpil-${i}`}
          position={[px, 3.68, -2.84]}
          scale={[1.15, 2.24, 0.9]}
          geometry={HOMESTAY_POST_GEOM}
          material={HOMESTAY_DECK_DARK_MAT}
        />
      ))}

      {/* Side windows on both floors with clean mullions */}
      {[-6.62, 6.62].map((wx, sIdx) => (
        <group key={`sw-${sIdx}`}>
          <mesh position={[wx, 2.15, -0.65]} rotation={[0, Math.PI / 2, 0]} scale={[1.15, 1.15, 0.8]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
          <mesh position={[wx + (sIdx === 0 ? -0.02 : 0.02), 2.15, -0.65]} rotation={[0, Math.PI / 2, 0]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_GLASS_MAT} />
          <mesh position={[wx + (sIdx === 0 ? -0.04 : 0.04), 2.15, -0.65]} rotation={[0, Math.PI / 2, 0]} scale={[0.05, 1, 0.4]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[wx, 5.15, -0.65]} rotation={[0, Math.PI / 2, 0]} scale={[1.15, 1.15, 0.8]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
          <mesh position={[wx + (sIdx === 0 ? -0.02 : 0.02), 5.15, -0.65]} rotation={[0, Math.PI / 2, 0]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_GLASS_MAT} />
          <mesh position={[wx + (sIdx === 0 ? -0.04 : 0.04), 5.15, -0.65]} rotation={[0, Math.PI / 2, 0]} scale={[0.05, 1, 0.4]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_WALL_MAT} />
        </group>
      ))}

      {/* Continuous vertical wooden columns framing all 3 bays on both stories */}
      {[-6.35, -2.15, 2.15, 6.35].map((px, i) => (
        <mesh
          key={`col-${i}`}
          position={[px, 3.68, 2.78]}
          scale={[1.05, 2.34, 1.05]}
          geometry={HOMESTAY_POST_GEOM}
          material={HOMESTAY_DECK_DARK_MAT}
        />
      ))}

      {/* Clean crisp rectangular coastal pitched gable roof (zero distorted flying wings!) */}
      <group position={[0, 6.86, 0.05]}>
        {/* Front sloped roof plane */}
        <mesh position={[0, 0.92, 1.88]} rotation={[0.42, 0, 0]} material={HOMESTAY_THATCH_MAT}>
          <boxGeometry args={[14.8, 0.22, 4.3]} />
        </mesh>
        {/* Back sloped roof plane */}
        <mesh position={[0, 0.92, -1.88]} rotation={[-0.42, 0, 0]} material={HOMESTAY_THATCH_MAT}>
          <boxGeometry args={[14.8, 0.22, 4.3]} />
        </mesh>
        {/* Solid wooden ridge beam capping the peak */}
        <mesh position={[0, 1.82, 0]} material={HOMESTAY_THATCH_TOP_MAT}>
          <boxGeometry args={[15.0, 0.28, 0.46]} />
        </mesh>
        {/* Front & back fascia edge trim */}
        <mesh position={[0, 0.05, 3.82]} material={HOMESTAY_DECK_DARK_MAT}>
          <boxGeometry args={[14.9, 0.22, 0.16]} />
        </mesh>
        <mesh position={[0, 0.05, -3.82]} material={HOMESTAY_DECK_DARK_MAT}>
          <boxGeometry args={[14.9, 0.22, 0.16]} />
        </mesh>
        {/* Subtle triangular gable walls filling the left & right roof ends */}
        {[-6.55, 6.55].map((gx, gi) => (
          <mesh key={`gable-${gi}`} position={[gx, 0.88, 0]} rotation={[0, Math.PI / 2, 0]} material={HOMESTAY_WALL_MAT}>
            <cylinderGeometry args={[0.05, 3.7, 1.72, 3]} />
          </mesh>
        ))}
      </group>
    </group>
  );
});

// Shared materials & geometries for Nha Trang Promenade Beach Props (Surfboards, Lifebuoy Post & Cute Sideways Crabs)
const SURF_CORAL_MAT = new THREE.MeshStandardMaterial({ color: '#f43f5e', roughness: 0.32, metalness: 0.08 });
const SURF_TEAL_MAT = new THREE.MeshStandardMaterial({ color: '#06b6d4', roughness: 0.32, metalness: 0.08 });
const SURF_SUN_MAT = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.32, metalness: 0.08 });
const LIFEBUOY_RED_MAT = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45, metalness: 0.05 });
const CRAB_RED_MAT = new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.52, metalness: 0.05 });
const CRAB_SHELL_MAT = new THREE.MeshStandardMaterial({ color: '#c2410c', roughness: 0.48, metalness: 0.06 });

const SURFBOARD_GEOM = new THREE.BoxGeometry(0.46, 2.25, 0.07);
const RACK_POST_GEOM = new THREE.BoxGeometry(0.1, 1.45, 0.1);
const RACK_BAR_GEOM = new THREE.BoxGeometry(2.1, 0.08, 0.1);
const LIFEBUOY_TORUS_GEOM = new THREE.TorusGeometry(0.32, 0.09, 10, 20);
const CRAB_BODY_GEOM = new THREE.SphereGeometry(0.14, 10, 8);
const CRAB_CLAW_GEOM = new THREE.SphereGeometry(0.058, 8, 6);
const CRAB_LEG_GEOM = new THREE.BoxGeometry(0.18, 0.024, 0.024);

// Shared materials & geometries for Hoi An Roaming Cats (mèo đủ màu) & Take-Off Pigeons (bồ câu biết bay)
const CAT_GINGER_MAT = new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.78 });
const CAT_WHITE_MAT = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.8 });
const CAT_GRAY_MAT = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.78 });
const CAT_BLACK_MAT = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.72 });
const CAT_PATCH_DARK_MAT = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8 });
const CAT_PINK_MAT = new THREE.MeshStandardMaterial({ color: '#f9a8d4', roughness: 0.65 });
const CAT_EYE_GOLD_MAT = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.2, metalness: 0.1 });
const PIGEON_WHITE_MAT = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.72 });
const PIGEON_SLATE_MAT = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.72 });
const PIGEON_WING_DARK_MAT = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.7 });
const PIGEON_BEAK_MAT = new THREE.MeshStandardMaterial({ color: '#fb7185', roughness: 0.55 });

const CAT_BODY_GEOM = new THREE.CapsuleGeometry(0.115, 0.28, 6, 12);
const CAT_HEAD_GEOM = new THREE.SphereGeometry(0.135, 14, 12);
const CAT_SNOUT_GEOM = new THREE.SphereGeometry(0.055, 10, 8);
const CAT_EAR_GEOM = new THREE.ConeGeometry(0.048, 0.1, 8);
const CAT_LEG_GEOM = new THREE.CapsuleGeometry(0.028, 0.16, 4, 8);
const CAT_PAW_GEOM = new THREE.SphereGeometry(0.033, 8, 6);
const CAT_TAIL_GEOM = new THREE.CapsuleGeometry(0.022, 0.11, 4, 8);
const PIGEON_BODY_GEOM = new THREE.CapsuleGeometry(0.088, 0.14, 6, 12);
const PIGEON_HEAD_GEOM = new THREE.SphereGeometry(0.062, 12, 10);
const PIGEON_WING_GEOM = new THREE.SphereGeometry(0.085, 10, 8);
const PIGEON_TAIL_GEOM = new THREE.ConeGeometry(0.068, 0.18, 6);
const PIGEON_LEG_GEOM = new THREE.CylinderGeometry(0.008, 0.008, 0.09, 6);

type HoiAnCatCoat = 'ginger' | 'calico' | 'gray' | 'black';

/** Sculpted animated Hoi An cat roaming freely across the whole map with 4 striding legs, swishing tail & flee AI */
const RoamingHoiAnCat: React.FC<{
  coat: HoiAnCatCoat;
  homeX: number;
  homeZ: number;
  roamHalfW: number;
  roamHalfD: number;
  playerX: number;
  playerZ: number;
  seed: number;
}> = React.memo(({ coat, homeX, homeZ, roamHalfW, roamHalfD, playerX, playerZ, seed }) => {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);
  const legRefs = useRef<Array<THREE.Group | null>>([]);
  const sRef = useRef({
    x: homeX,
    z: homeZ,
    yaw: seed * 1.1,
    targetX: homeX,
    targetZ: homeZ,
    nextPickAt: 0,
    pauseTimer: (seed % 3) * 0.9,
    phase: seed * 2.1,
    fleeing: false,
  });

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();
    const s = sRef.current;
    const dx = s.x - playerX;
    const dz = s.z - playerZ;
    const dist = Math.hypot(dx, dz);

    if (dist < 3.8 && dist > 0.01) {
      s.fleeing = true;
      s.pauseTimer = 0;
      s.x += (dx / dist) * 2.7 * dt;
      s.z += (dz / dist) * 2.7 * dt;
      s.yaw = Math.atan2(dx, dz);
      s.phase += dt * 19;
    } else {
      s.fleeing = false;
      if (s.pauseTimer > 0) {
        s.pauseTimer -= dt;
      } else {
        const tdx = s.targetX - s.x;
        const tdz = s.targetZ - s.z;
        const tDist = Math.hypot(tdx, tdz);
        if (tDist < 0.7 || t > s.nextPickAt) {
          s.targetX = Math.sin(t * 0.37 + seed * 3.1) * Math.max(8, roamHalfW - 4);
          s.targetZ = Math.cos(t * 0.27 + seed * 4.7) * Math.max(10, roamHalfD - 5);
          s.nextPickAt = t + 8 + (seed % 4) * 1.5;
          s.pauseTimer = 1.0 + ((seed * 29) % 10) * 0.14;
        } else {
          const speed = 0.85 + (seed % 3) * 0.12;
          s.x += (tdx / tDist) * speed * dt;
          s.z += (tdz / tDist) * speed * dt;
          const desired = Math.atan2(tdx, tdz);
          let diff = desired - s.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          s.yaw += diff * Math.min(1, dt * 6);
          s.phase += dt * 10;
        }
      }
    }

    const maxW = Math.max(8, roamHalfW - 2);
    const maxD = Math.max(10, roamHalfD - 2);
    s.x = Math.max(-maxW, Math.min(maxW, s.x));
    s.z = Math.max(-maxD, Math.min(maxD, s.z));

    const moving = s.fleeing || s.pauseTimer <= 0;
    const stride = moving ? Math.sin(s.phase) : 0;

    if (rootRef.current) {
      rootRef.current.position.set(s.x, 0, s.z);
      rootRef.current.rotation.y = s.yaw;
    }
    if (legRefs.current[0]) legRefs.current[0].rotation.x = stride * (s.fleeing ? 0.72 : 0.45);
    if (legRefs.current[1]) legRefs.current[1].rotation.x = -stride * (s.fleeing ? 0.72 : 0.45);
    if (legRefs.current[2]) legRefs.current[2].rotation.x = -stride * (s.fleeing ? 0.72 : 0.45);
    if (legRefs.current[3]) legRefs.current[3].rotation.x = stride * (s.fleeing ? 0.72 : 0.45);
    if (bodyRef.current) {
      bodyRef.current.position.y = moving ? Math.abs(stride) * 0.018 : 0;
    }
    if (tailRef.current) {
      tailRef.current.rotation.z = Math.sin(t * (s.fleeing ? 8 : 2.6) + seed) * 0.35;
      tailRef.current.rotation.x = s.fleeing ? 0.65 : 0.25;
    }
  });

  const mainMat =
    coat === 'ginger'
      ? CAT_GINGER_MAT
      : coat === 'gray'
        ? CAT_GRAY_MAT
        : coat === 'black'
          ? CAT_BLACK_MAT
          : CAT_WHITE_MAT;
  const pawMat = coat === 'black' ? CAT_BLACK_MAT : CAT_WHITE_MAT;

  return (
    <group ref={rootRef} position={[homeX, 0, homeZ]} scale={[1.18, 1.18, 1.18]}>
      <group ref={bodyRef}>
        {/* Smooth sculpted organic torso (capsule + rounded shoulders & haunches) */}
        <mesh position={[0, 0.27, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1.0, 1.0, 0.96]} geometry={CAT_BODY_GEOM} material={mainMat} />
        <mesh position={[0, 0.275, 0.13]} scale={[0.92, 0.94, 0.85]} geometry={CAT_HEAD_GEOM} material={mainMat} />
        <mesh position={[0, 0.285, -0.14]} scale={[0.94, 0.96, 0.9]} geometry={CAT_HEAD_GEOM} material={coat === 'calico' ? CAT_PATCH_DARK_MAT : mainMat} />

        {/* Calico / ginger organic coat patches */}
        {coat === 'calico' && (
          <>
            <mesh position={[0.05, 0.31, 0.07]} scale={[0.58, 0.56, 0.62]} geometry={CAT_HEAD_GEOM} material={CAT_GINGER_MAT} />
            <mesh position={[-0.05, 0.3, -0.09]} scale={[0.56, 0.54, 0.58]} geometry={CAT_HEAD_GEOM} material={CAT_PATCH_DARK_MAT} />
          </>
        )}
        {/* Soft white chest bib on ginger/gray cats */}
        {(coat === 'ginger' || coat === 'gray') && (
          <mesh position={[0, 0.25, 0.21]} scale={[0.62, 0.62, 0.42]} geometry={CAT_HEAD_GEOM} material={CAT_WHITE_MAT} />
        )}

        {/* Rounded head, soft cheeks, tapered snout, pointed ears & expressive eyes */}
        <group position={[0, 0.41, 0.24]}>
          <mesh scale={[1.06, 0.95, 0.98]} geometry={CAT_HEAD_GEOM} material={mainMat} />
          {/* Soft rounded muzzle/snout */}
          <mesh position={[0, -0.032, 0.112]} scale={[1.15, 0.82, 0.9]} geometry={CAT_SNOUT_GEOM} material={coat === 'black' ? CAT_BLACK_MAT : CAT_WHITE_MAT} />
          {/* Cute triangular ears with inner pink */}
          <mesh position={[-0.082, 0.12, -0.01]} rotation={[0.12, 0, 0.32]} geometry={CAT_EAR_GEOM} material={coat === 'calico' ? CAT_GINGER_MAT : mainMat} />
          <mesh position={[0.082, 0.12, -0.01]} rotation={[0.12, 0, -0.32]} geometry={CAT_EAR_GEOM} material={coat === 'calico' ? CAT_PATCH_DARK_MAT : mainMat} />
          <mesh position={[-0.082, 0.115, 0.012]} rotation={[0.12, 0, 0.32]} scale={[0.55, 0.62, 0.45]} geometry={CAT_EAR_GEOM} material={CAT_PINK_MAT} />
          <mesh position={[0.082, 0.115, 0.012]} rotation={[0.12, 0, -0.32]} scale={[0.55, 0.62, 0.45]} geometry={CAT_EAR_GEOM} material={CAT_PINK_MAT} />
          {/* Pink nose & bright amber eyes */}
          <mesh position={[0, -0.015, 0.16]} scale={[0.32, 0.22, 0.22]} geometry={CAT_SNOUT_GEOM} material={CAT_PINK_MAT} />
          <mesh position={[-0.052, 0.025, 0.118]} scale={[0.17, 0.17, 0.15]} geometry={CAT_HEAD_GEOM} material={CAT_EYE_GOLD_MAT} />
          <mesh position={[0.052, 0.025, 0.118]} scale={[0.17, 0.17, 0.15]} geometry={CAT_HEAD_GEOM} material={CAT_EYE_GOLD_MAT} />
          <mesh position={[-0.052, 0.025, 0.132]} scale={[0.09, 0.11, 0.08]} geometry={CAT_HEAD_GEOM} material={CHICKEN_EYE_MAT} />
          <mesh position={[0.052, 0.025, 0.132]} scale={[0.09, 0.11, 0.08]} geometry={CAT_HEAD_GEOM} material={CHICKEN_EYE_MAT} />
        </group>

        {/* Smooth 3-segment curved S-shape cat tail */}
        <group ref={tailRef} position={[0, 0.32, -0.22]}>
          <mesh position={[0, 0.06, -0.06]} rotation={[-0.78, 0, 0]} geometry={CAT_TAIL_GEOM} material={coat === 'calico' ? CAT_PATCH_DARK_MAT : mainMat} />
          <mesh position={[0, 0.17, -0.11]} rotation={[-0.18, 0, 0]} scale={[0.88, 1.0, 0.88]} geometry={CAT_TAIL_GEOM} material={coat === 'calico' ? CAT_GINGER_MAT : mainMat} />
          <mesh position={[0, 0.28, -0.09]} rotation={[0.42, 0, 0]} scale={[0.78, 0.9, 0.78]} geometry={CAT_TAIL_GEOM} material={pawMat} />
        </group>

        {/* 4 smooth rounded legs with cute little paws */}
        {[
          [-0.078, 0.155],
          [0.078, 0.155],
          [-0.078, -0.155],
          [0.078, -0.155],
        ].map(([lx, lz], i) => (
          <group key={`cleg-${i}`} ref={(el) => { legRefs.current[i] = el; }} position={[lx, 0.21, lz]}>
            <mesh position={[0, -0.1, 0]} geometry={CAT_LEG_GEOM} material={mainMat} />
            <mesh position={[0, -0.19, 0.018]} scale={[1.0, 0.72, 1.25]} geometry={CAT_PAW_GEOM} material={pawMat} />
          </group>
        ))}
      </group>
    </group>
  );
});

// Shared materials & geometries for Da Lat Hopping Rabbits (thỏ tai dài) & Fluttering Butterflies (bướm nhiều màu)
const RABBIT_WHITE_MAT = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.88 });
const RABBIT_CREAM_MAT = new THREE.MeshStandardMaterial({ color: '#f5ebd6', roughness: 0.88 });
const RABBIT_GRAY_MAT = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.86 });
const RABBIT_BROWN_MAT = new THREE.MeshStandardMaterial({ color: '#a67c52', roughness: 0.86 });
const RABBIT_PINK_MAT = new THREE.MeshStandardMaterial({ color: '#f9a8d4', roughness: 0.72 });
const BUTTERFLY_BODY_MAT = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6 });
const BUTTERFLY_WING_MATS = [
  new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#facc15', emissiveIntensity: 0.25, roughness: 0.45, side: THREE.DoubleSide }),
  new THREE.MeshStandardMaterial({ color: '#7dd3fc', emissive: '#38bdf8', emissiveIntensity: 0.25, roughness: 0.45, side: THREE.DoubleSide }),
  new THREE.MeshStandardMaterial({ color: '#f9a8d4', emissive: '#ec4899', emissiveIntensity: 0.22, roughness: 0.45, side: THREE.DoubleSide }),
  new THREE.MeshStandardMaterial({ color: '#fdba74', emissive: '#f97316', emissiveIntensity: 0.22, roughness: 0.45, side: THREE.DoubleSide }),
  new THREE.MeshStandardMaterial({ color: '#c4b5fd', emissive: '#a78bfa', emissiveIntensity: 0.22, roughness: 0.45, side: THREE.DoubleSide }),
];

const RABBIT_BODY_GEOM = new THREE.CapsuleGeometry(0.115, 0.16, 6, 12);
const RABBIT_ROUND_GEOM = new THREE.SphereGeometry(0.11, 12, 10);
const RABBIT_EAR_GEOM = new THREE.CapsuleGeometry(0.026, 0.18, 4, 8);
const RABBIT_FOOT_GEOM = new THREE.CapsuleGeometry(0.026, 0.08, 4, 8);
const RABBIT_TAIL_GEOM = new THREE.SphereGeometry(0.055, 10, 8);
const BUTTERFLY_BODY_GEOM = new THREE.CapsuleGeometry(0.012, 0.08, 4, 6);
const BUTTERFLY_UPPER_WING_GEOM = new THREE.SphereGeometry(0.085, 8, 6);
const BUTTERFLY_LOWER_WING_GEOM = new THREE.SphereGeometry(0.062, 8, 6);

type DaLatRabbitCoat = 'white' | 'cream' | 'gray' | 'brown';

// Shared materials & geometries for Mekong Running Ducks (vịt chạy đồng) & Village Dogs (chó vàng giữ bến)
const DUCK_WHITE_MAT = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.78 });
const DUCK_KHAKI_MAT = new THREE.MeshStandardMaterial({ color: '#b89467', roughness: 0.8 });
const DUCK_HEAD_GREEN_MAT = new THREE.MeshStandardMaterial({ color: '#14532d', roughness: 0.45, metalness: 0.15 });
const DUCK_BILL_MAT = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.52 });
const DUCK_WING_MAT = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.76 });
const DOG_GOLD_MAT = new THREE.MeshStandardMaterial({ color: '#d99b43', roughness: 0.8 });
const DOG_BROWN_MAT = new THREE.MeshStandardMaterial({ color: '#8c532b', roughness: 0.8 });
const DOG_BLACK_MAT = new THREE.MeshStandardMaterial({ color: '#27272a', roughness: 0.72 });
const DOG_CREAM_MAT = new THREE.MeshStandardMaterial({ color: '#f5e8cf', roughness: 0.82 });
const DOG_TONGUE_MAT = new THREE.MeshStandardMaterial({ color: '#fb7185', roughness: 0.55 });

const DUCK_BODY_GEOM = new THREE.CapsuleGeometry(0.115, 0.22, 8, 14);
const DUCK_NECK_GEOM = new THREE.CapsuleGeometry(0.048, 0.14, 6, 10);
const DUCK_HEAD_GEOM = new THREE.SphereGeometry(0.072, 14, 12);
const DUCK_BILL_GEOM = new THREE.SphereGeometry(0.055, 10, 8);
const DUCK_WING_GEOM = new THREE.SphereGeometry(0.09, 12, 10);
const DUCK_LEG_GEOM = new THREE.CylinderGeometry(0.011, 0.01, 0.12, 8);
const DUCK_FOOT_GEOM = new THREE.ConeGeometry(0.046, 0.09, 3);

const DOG_BODY_GEOM = new THREE.CapsuleGeometry(0.125, 0.3, 8, 14);
const DOG_CHEST_GEOM = new THREE.SphereGeometry(0.15, 14, 12);
const DOG_NECK_GEOM = new THREE.CapsuleGeometry(0.088, 0.16, 6, 10);
const DOG_HEAD_GEOM = new THREE.SphereGeometry(0.125, 14, 12);
const DOG_SNOUT_GEOM = new THREE.CapsuleGeometry(0.048, 0.11, 6, 10);
const DOG_EAR_GEOM = new THREE.ConeGeometry(0.05, 0.115, 6);
const DOG_LEG_GEOM = new THREE.CapsuleGeometry(0.028, 0.2, 6, 10);
const DOG_PAW_GEOM = new THREE.SphereGeometry(0.036, 10, 8);
const DOG_TAIL_GEOM = new THREE.CapsuleGeometry(0.024, 0.12, 6, 10);

type MekongDuckKind = 'white' | 'khaki' | 'duckling';
type MekongDogCoat = 'gold' | 'brown' | 'black';

/** Smooth sculpted Mekong Delta duck waddling freely across the whole map, flapping & scurrying when visitors approach */
const RoamingMekongDuck: React.FC<{
  kind: MekongDuckKind;
  homeX: number;
  homeZ: number;
  roamHalfW: number;
  roamHalfD: number;
  playerX: number;
  playerZ: number;
  seed: number;
}> = React.memo(({ kind, homeX, homeZ, roamHalfW, roamHalfD, playerX, playerZ, seed }) => {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const legLRef = useRef<THREE.Group>(null);
  const legRRef = useRef<THREE.Group>(null);
  const wingLRef = useRef<THREE.Mesh>(null);
  const wingRRef = useRef<THREE.Mesh>(null);
  const sRef = useRef({
    x: homeX,
    z: homeZ,
    yaw: seed * 1.3,
    targetX: homeX,
    targetZ: homeZ,
    nextPickAt: 0,
    pauseTimer: (seed % 3) * 0.6,
    phase: seed * 2.1,
    fleeing: false,
  });

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();
    const s = sRef.current;
    const dx = s.x - playerX;
    const dz = s.z - playerZ;
    const dist = Math.hypot(dx, dz);

    if (dist < 4.0 && dist > 0.01) {
      s.fleeing = true;
      s.pauseTimer = 0;
      s.x += (dx / dist) * 2.6 * dt;
      s.z += (dz / dist) * 2.6 * dt;
      s.yaw = Math.atan2(dx, dz);
      s.phase += dt * 18;
    } else {
      s.fleeing = false;
      if (s.pauseTimer > 0) {
        s.pauseTimer -= dt;
      } else {
        const tdx = s.targetX - s.x;
        const tdz = s.targetZ - s.z;
        const td = Math.hypot(tdx, tdz);
        if (td < 0.65 || t > s.nextPickAt) {
          s.targetX = Math.sin(t * 0.38 + seed * 3.5) * Math.max(8, roamHalfW - 4);
          s.targetZ = Math.cos(t * 0.31 + seed * 4.9) * Math.max(10, roamHalfD - 5);
          s.nextPickAt = t + 7 + (seed % 4) * 1.5;
          s.pauseTimer = 0.7 + ((seed * 19) % 10) * 0.12;
        } else {
          const speed = kind === 'duckling' ? 0.92 : 0.8;
          s.x += (tdx / td) * speed * dt;
          s.z += (tdz / td) * speed * dt;
          const desired = Math.atan2(tdx, tdz);
          let diff = desired - s.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          s.yaw += diff * Math.min(1, dt * 6);
          s.phase += dt * 11;
        }
      }
    }

    const maxW = Math.max(8, roamHalfW - 2);
    const maxD = Math.max(10, roamHalfD - 2);
    s.x = Math.max(-maxW, Math.min(maxW, s.x));
    s.z = Math.max(-maxD, Math.min(maxD, s.z));

    const moving = s.fleeing || s.pauseTimer <= 0;
    const waddle = moving ? Math.sin(s.phase) : 0;

    if (rootRef.current) {
      rootRef.current.position.set(s.x, 0, s.z);
      rootRef.current.rotation.y = s.yaw;
    }
    if (legLRef.current) legLRef.current.rotation.x = waddle * (s.fleeing ? 0.72 : 0.45);
    if (legRRef.current) legRRef.current.rotation.x = -waddle * (s.fleeing ? 0.72 : 0.45);
    if (bodyRef.current) {
      // Iconic Mekong duck side-to-side waddle roll!
      bodyRef.current.rotation.z = moving ? waddle * (s.fleeing ? 0.18 : 0.12) : 0;
      bodyRef.current.position.y = moving ? Math.abs(waddle) * 0.018 : 0;
      bodyRef.current.rotation.x = moving ? 0.06 : Math.max(0, Math.sin(t * 4 + seed) - 0.5) * 0.48;
    }
    const flap = s.fleeing ? Math.abs(Math.sin(s.phase * 1.3)) * 0.65 : 0;
    if (wingLRef.current) wingLRef.current.rotation.z = flap;
    if (wingRRef.current) wingRRef.current.rotation.z = -flap;
  });

  const bodyMat = kind === 'duckling' ? CHICKEN_CHICK_MAT : kind === 'khaki' ? DUCK_KHAKI_MAT : DUCK_WHITE_MAT;
  const headMat = kind === 'duckling' ? CHICKEN_CHICK_MAT : kind === 'khaki' ? DUCK_HEAD_GREEN_MAT : DUCK_WHITE_MAT;
  const wingMat = kind === 'duckling' ? CHICKEN_CHICK_MAT : kind === 'khaki' ? DUCK_KHAKI_MAT : DUCK_WING_MAT;
  const scale = kind === 'duckling' ? 0.62 : 1.15;

  return (
    <group ref={rootRef} position={[homeX, 0, homeZ]} scale={[scale, scale, scale]}>
      <group ref={legLRef} position={[-0.055, 0.11, 0]}>
        <mesh position={[0, -0.055, 0]} geometry={DUCK_LEG_GEOM} material={DUCK_BILL_MAT} />
        <mesh position={[0, -0.108, 0.03]} rotation={[Math.PI / 2, 0, 0]} scale={[1.1, 1.0, 0.22]} geometry={DUCK_FOOT_GEOM} material={DUCK_BILL_MAT} />
      </group>
      <group ref={legRRef} position={[0.055, 0.11, 0]}>
        <mesh position={[0, -0.055, 0]} geometry={DUCK_LEG_GEOM} material={DUCK_BILL_MAT} />
        <mesh position={[0, -0.108, 0.03]} rotation={[Math.PI / 2, 0, 0]} scale={[1.1, 1.0, 0.22]} geometry={DUCK_FOOT_GEOM} material={DUCK_BILL_MAT} />
      </group>
      <group ref={bodyRef}>
        {/* Smooth sculpted boat-shaped duck torso + full rounded breast + upturned tail curl */}
        <mesh position={[0, 0.21, 0]} rotation={[Math.PI / 2 - 0.12, 0, 0]} scale={[1.02, 1.05, 0.88]} geometry={DUCK_BODY_GEOM} material={bodyMat} />
        <mesh position={[0, 0.23, 0.13]} scale={[1.42, 1.25, 1.15]} geometry={DUCK_HEAD_GEOM} material={bodyMat} />
        <mesh position={[0, 0.265, -0.2]} rotation={[-0.95, 0, 0]} scale={[0.52, 0.95, 0.45]} geometry={DUCK_WING_GEOM} material={wingMat} />
        <mesh ref={wingLRef} position={[-0.108, 0.22, -0.015]} scale={[0.42, 0.72, 1.48]} geometry={DUCK_WING_GEOM} material={wingMat} />
        <mesh ref={wingRRef} position={[0.108, 0.22, -0.015]} scale={[0.42, 0.72, 1.48]} geometry={DUCK_WING_GEOM} material={wingMat} />
        {/* Graceful slightly arched neck + smooth oval head */}
        <mesh position={[0, 0.34, 0.125]} rotation={[0.28, 0, 0]} geometry={DUCK_NECK_GEOM} material={bodyMat} />
        <mesh position={[0, 0.44, 0.155]} scale={[0.92, 0.92, 1.08]} geometry={DUCK_HEAD_GEOM} material={headMat} />
        {/* Smooth rounded flat orange duck bill (no boxy corners!) */}
        <mesh position={[0, 0.42, 0.24]} rotation={[0.06, 0, 0]} scale={[0.72, 0.32, 1.25]} geometry={DUCK_BILL_GEOM} material={DUCK_BILL_MAT} />
        <mesh position={[0, 0.432, 0.225]} scale={[0.58, 0.26, 0.85]} geometry={DUCK_BILL_GEOM} material={DUCK_BILL_MAT} />
        <mesh position={[-0.044, 0.456, 0.195]} scale={[0.18, 0.18, 0.16]} geometry={DUCK_HEAD_GEOM} material={CHICKEN_EYE_MAT} />
        <mesh position={[0.044, 0.456, 0.195]} scale={[0.18, 0.18, 0.16]} geometry={DUCK_HEAD_GEOM} material={CHICKEN_EYE_MAT} />
      </group>
    </group>
  );
});

/** Friendly smooth-sculpted Vietnamese village dog trotting freely across Mekong Delta with wagging tail & floppy ears */
const RoamingMekongDog: React.FC<{
  coat: MekongDogCoat;
  homeX: number;
  homeZ: number;
  roamHalfW: number;
  roamHalfD: number;
  playerX: number;
  playerZ: number;
  seed: number;
}> = React.memo(({ coat, homeX, homeZ, roamHalfW, roamHalfD, playerX, playerZ, seed }) => {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);
  const earLRef = useRef<THREE.Mesh>(null);
  const earRRef = useRef<THREE.Mesh>(null);
  const legRefs = useRef<Array<THREE.Group | null>>([]);
  const sRef = useRef({
    x: homeX,
    z: homeZ,
    yaw: seed * 1.1,
    targetX: homeX,
    targetZ: homeZ,
    nextPickAt: 0,
    pauseTimer: (seed % 3) * 0.9,
    phase: seed * 2.0,
    fleeing: false,
  });

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();
    const s = sRef.current;
    const dx = s.x - playerX;
    const dz = s.z - playerZ;
    const dist = Math.hypot(dx, dz);

    if (dist < 4.0 && dist > 0.01) {
      s.fleeing = true;
      s.pauseTimer = 0;
      s.x += (dx / dist) * 3.0 * dt;
      s.z += (dz / dist) * 3.0 * dt;
      s.yaw = Math.atan2(dx, dz);
      s.phase += dt * 18;
    } else {
      s.fleeing = false;
      if (s.pauseTimer > 0) {
        s.pauseTimer -= dt;
      } else {
        const tdx = s.targetX - s.x;
        const tdz = s.targetZ - s.z;
        const td = Math.hypot(tdx, tdz);
        if (td < 0.8 || t > s.nextPickAt) {
          s.targetX = Math.sin(t * 0.34 + seed * 3.9) * Math.max(8, roamHalfW - 4);
          s.targetZ = Math.cos(t * 0.25 + seed * 5.2) * Math.max(10, roamHalfD - 5);
          s.nextPickAt = t + 8 + (seed % 4) * 1.5;
          s.pauseTimer = 0.9 + ((seed * 31) % 10) * 0.14;
        } else {
          const speed = 1.2 + (seed % 3) * 0.14;
          s.x += (tdx / td) * speed * dt;
          s.z += (tdz / td) * speed * dt;
          const desired = Math.atan2(tdx, tdz);
          let diff = desired - s.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          s.yaw += diff * Math.min(1, dt * 6);
          s.phase += dt * 11;
        }
      }
    }

    const maxW = Math.max(8, roamHalfW - 2);
    const maxD = Math.max(10, roamHalfD - 2);
    s.x = Math.max(-maxW, Math.min(maxW, s.x));
    s.z = Math.max(-maxD, Math.min(maxD, s.z));

    const moving = s.fleeing || s.pauseTimer <= 0;
    const stride = moving ? Math.sin(s.phase) : 0;

    if (rootRef.current) {
      rootRef.current.position.set(s.x, 0, s.z);
      rootRef.current.rotation.y = s.yaw;
    }
    if (legRefs.current[0]) legRefs.current[0].rotation.x = stride * (s.fleeing ? 0.78 : 0.5);
    if (legRefs.current[1]) legRefs.current[1].rotation.x = -stride * (s.fleeing ? 0.78 : 0.5);
    if (legRefs.current[2]) legRefs.current[2].rotation.x = -stride * (s.fleeing ? 0.78 : 0.5);
    if (legRefs.current[3]) legRefs.current[3].rotation.x = stride * (s.fleeing ? 0.78 : 0.5);
    if (bodyRef.current) {
      bodyRef.current.position.y = moving ? Math.abs(stride) * 0.025 : 0;
    }
    if (tailRef.current) {
      tailRef.current.rotation.z = Math.sin(t * (s.fleeing ? 12 : 6.5) + seed) * 0.42;
      tailRef.current.rotation.x = 0.42;
    }
    const earBounce = moving ? Math.abs(stride) * 0.25 : 0;
    if (earLRef.current) earLRef.current.rotation.z = 0.35 + earBounce;
    if (earRRef.current) earRRef.current.rotation.z = -0.35 - earBounce;
  });

  const mainMat = coat === 'brown' ? DOG_BROWN_MAT : coat === 'black' ? DOG_BLACK_MAT : DOG_GOLD_MAT;
  const accentMat = coat === 'black' ? DOG_BROWN_MAT : DOG_CREAM_MAT;

  return (
    <group ref={rootRef} position={[homeX, 0, homeZ]} scale={[1.22, 1.22, 1.22]}>
      <group ref={bodyRef}>
        {/* Clean continuous smooth stylized dog body (no bumpy overlapping spheres!) */}
        <mesh position={[0, 0.36, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1.05, 1.0, 0.94]} geometry={DOG_BODY_GEOM} material={mainMat} />
        {/* Smooth cream chest bib flush against front */}
        <mesh position={[0, 0.34, 0.21]} scale={[0.72, 0.72, 0.45]} geometry={DOG_HEAD_GEOM} material={accentMat} />

        {/* Clean neck & adorable smooth dog head */}
        <mesh position={[0, 0.47, 0.19]} rotation={[0.32, 0, 0]} scale={[0.92, 0.85, 0.92]} geometry={DOG_NECK_GEOM} material={mainMat} />
        <group position={[0, 0.56, 0.25]}>
          <mesh scale={[1.04, 0.98, 1.0]} geometry={DOG_HEAD_GEOM} material={mainMat} />
          {/* Cute shorter rounded muzzle & black button nose */}
          <mesh position={[0, -0.025, 0.105]} rotation={[Math.PI / 2, 0, 0]} scale={[1.0, 0.72, 0.82]} geometry={DOG_SNOUT_GEOM} material={accentMat} />
          <mesh position={[0, -0.008, 0.168]} scale={[0.24, 0.18, 0.2]} geometry={DOG_HEAD_GEOM} material={DOG_BLACK_MAT} />
          <mesh position={[0, -0.056, 0.135]} rotation={[0.45, 0, 0]} scale={[0.2, 0.1, 0.22]} geometry={DOG_HEAD_GEOM} material={DOG_TONGUE_MAT} />
          {/* Neat triangular ears tilted slightly outward */}
          <mesh ref={earLRef} position={[-0.088, 0.105, -0.01]} rotation={[0.1, 0, 0.28]} scale={[0.88, 0.92, 0.72]} geometry={DOG_EAR_GEOM} material={coat === 'gold' ? DOG_BROWN_MAT : mainMat} />
          <mesh ref={earRRef} position={[0.088, 0.105, -0.01]} rotation={[0.1, 0, -0.28]} scale={[0.88, 0.92, 0.72]} geometry={DOG_EAR_GEOM} material={coat === 'gold' ? DOG_BROWN_MAT : mainMat} />
          {/* Glossy dark eyes recessed cleanly inside face */}
          {[-0.052, 0.052].map((ex, i) => (
            <group key={`deye-${i}`} position={[ex, 0.025, 0.095]}>
              <mesh scale={[0.16, 0.16, 0.12]} geometry={DOG_HEAD_GEOM} material={CHICKEN_EYE_MAT} />
              <mesh position={[ex < 0 ? 0.006 : -0.006, 0.006, 0.012]} scale={[0.05, 0.05, 0.04]} geometry={DOG_HEAD_GEOM} material={RABBIT_WHITE_MAT} />
            </group>
          ))}
        </group>

        {/* Single smooth continuous curved tail firmly anchored into the rump */}
        <group ref={tailRef} position={[0, 0.38, -0.22]}>
          <mesh position={[0, 0.07, -0.02]} rotation={[0, Math.PI / 2, -0.9]} material={mainMat}>
            <torusGeometry args={[0.1, 0.028, 8, 14, Math.PI * 1.05]} />
          </mesh>
        </group>

        {/* 4 clean smooth legs with neat little paws (no awkward thigh bumps) */}
        {[
          [-0.082, 0.17],
          [0.082, 0.17],
          [-0.082, -0.17],
          [0.082, -0.17],
        ].map(([lx, lz], i) => (
          <group key={`dleg-${i}`} ref={(el) => { legRefs.current[i] = el; }} position={[lx, 0.28, lz]}>
            <mesh position={[0, -0.135, 0]} scale={[1.15, 1.0, 1.15]} geometry={DOG_LEG_GEOM} material={mainMat} />
            <mesh position={[0, -0.255, 0.02]} scale={[1.05, 0.72, 1.28]} geometry={DOG_PAW_GEOM} material={accentMat} />
          </group>
        ))}
      </group>
    </group>
  );
});

/** Fluffy smooth-sculpted Da Lat rabbit hopping freely across the whole highland map & fleeing visitors */
const RoamingDaLatRabbit: React.FC<{
  coat: DaLatRabbitCoat;
  homeX: number;
  homeZ: number;
  roamHalfW: number;
  roamHalfD: number;
  playerX: number;
  playerZ: number;
  seed: number;
}> = React.memo(({ coat, homeX, homeZ, roamHalfW, roamHalfD, playerX, playerZ, seed }) => {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const noseRef = useRef<THREE.Mesh>(null);
  const earLRef = useRef<THREE.Group>(null);
  const earRRef = useRef<THREE.Group>(null);
  const frontLRef = useRef<THREE.Group>(null);
  const frontRRef = useRef<THREE.Group>(null);
  const hindLRef = useRef<THREE.Group>(null);
  const hindRRef = useRef<THREE.Group>(null);
  const sRef = useRef({
    x: homeX,
    z: homeZ,
    yaw: seed * 1.3,
    targetX: homeX,
    targetZ: homeZ,
    nextPickAt: 0,
    pauseTimer: (seed % 3) * 0.7,
    hopPhase: seed * 2.0,
    fleeing: false,
  });

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();
    const s = sRef.current;
    const dx = s.x - playerX;
    const dz = s.z - playerZ;
    const dist = Math.hypot(dx, dz);

    if (dist < 4.2 && dist > 0.01) {
      s.fleeing = true;
      s.pauseTimer = 0;
      s.x += (dx / dist) * 3.1 * dt;
      s.z += (dz / dist) * 3.1 * dt;
      s.yaw = Math.atan2(dx, dz);
      s.hopPhase += dt * 15;
    } else {
      s.fleeing = false;
      if (s.pauseTimer > 0) {
        s.pauseTimer -= dt;
      } else {
        const tdx = s.targetX - s.x;
        const tdz = s.targetZ - s.z;
        const td = Math.hypot(tdx, tdz);
        if (td < 0.7 || t > s.nextPickAt) {
          s.targetX = Math.sin(t * 0.35 + seed * 3.7) * Math.max(8, roamHalfW - 4);
          s.targetZ = Math.cos(t * 0.28 + seed * 4.5) * Math.max(10, roamHalfD - 5);
          s.nextPickAt = t + 7 + (seed % 5);
          s.pauseTimer = 1.1 + ((seed * 23) % 10) * 0.14;
        } else {
          const speed = 1.05 + (seed % 3) * 0.12;
          s.x += (tdx / td) * speed * dt;
          s.z += (tdz / td) * speed * dt;
          const desired = Math.atan2(tdx, tdz);
          let diff = desired - s.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          s.yaw += diff * Math.min(1, dt * 7);
          s.hopPhase += dt * 8.5;
        }
      }
    }

    const maxW = Math.max(8, roamHalfW - 2);
    const maxD = Math.max(10, roamHalfD - 2);
    s.x = Math.max(-maxW, Math.min(maxW, s.x));
    s.z = Math.max(-maxD, Math.min(maxD, s.z));

    const hopping = s.fleeing || s.pauseTimer <= 0;
    const hopSin = hopping ? Math.abs(Math.sin(s.hopPhase)) : 0;
    const hopCos = hopping ? Math.cos(s.hopPhase) : 0;

    if (rootRef.current) {
      rootRef.current.position.set(s.x, hopSin * (s.fleeing ? 0.28 : 0.15), s.z);
      rootRef.current.rotation.y = s.yaw;
    }
    if (bodyRef.current) {
      bodyRef.current.rotation.x = hopping ? -hopCos * (s.fleeing ? 0.36 : 0.22) : 0.03;
      // Subtle stretch & squash during each real hop
      const stretch = hopping ? 1 + hopSin * 0.1 : 1 + Math.sin(t * 2.2 + seed) * 0.025;
      bodyRef.current.scale.set(1 / Math.sqrt(stretch), Math.sqrt(stretch), stretch);
    }
    // Articulated front paws reach forward on takeoff & tuck on landing
    const frontSwing = hopping ? -hopCos * (s.fleeing ? 0.92 : 0.65) : 0;
    if (frontLRef.current) frontLRef.current.rotation.x = frontSwing;
    if (frontRRef.current) frontRRef.current.rotation.x = frontSwing * 0.94;
    // Articulated powerful hind legs kick back on takeoff & pull forward under belly
    const hindSwing = hopping ? hopCos * (s.fleeing ? 1.05 : 0.72) : 0;
    if (hindLRef.current) hindLRef.current.rotation.x = hindSwing;
    if (hindRRef.current) hindRRef.current.rotation.x = hindSwing * 0.96;

    // Independent lively head sniff & ear swivel
    if (headRef.current) {
      headRef.current.rotation.x = hopping ? 0.08 : Math.sin(t * 2.8 + seed) * 0.08;
      headRef.current.rotation.y = hopping ? 0 : Math.sin(t * 1.4 + seed) * 0.16;
    }
    if (noseRef.current) {
      noseRef.current.position.y = -0.015 + Math.sin(t * 14 + seed) * 0.005;
    }
    const earBase = hopping ? -0.38 - hopSin * 0.24 : -0.14;
    if (earLRef.current) {
      earLRef.current.rotation.x = earBase + Math.sin(t * 2.3 + seed) * 0.08;
      earLRef.current.rotation.z = 0.14 + Math.sin(t * 1.7 + seed) * 0.05;
    }
    if (earRRef.current) {
      earRRef.current.rotation.x = earBase - 0.05 + Math.sin(t * 2.6 + seed + 1.0) * 0.08;
      earRRef.current.rotation.z = -0.14 - Math.sin(t * 1.9 + seed + 0.5) * 0.05;
    }
  });

  const mainMat =
    coat === 'cream'
      ? RABBIT_CREAM_MAT
      : coat === 'gray'
        ? RABBIT_GRAY_MAT
        : coat === 'brown'
          ? RABBIT_BROWN_MAT
          : RABBIT_WHITE_MAT;

  return (
    <group ref={rootRef} position={[homeX, 0, homeZ]} scale={[1.25, 1.25, 1.25]}>
      <group ref={bodyRef}>
        {/* Smooth rounded torso, soft white belly fluff & plump haunches */}
        <mesh position={[0, 0.16, 0]} rotation={[Math.PI / 2, 0, 0]} geometry={RABBIT_BODY_GEOM} material={mainMat} />
        <mesh position={[0, 0.125, 0.02]} scale={[0.92, 0.58, 1.22]} geometry={RABBIT_ROUND_GEOM} material={RABBIT_WHITE_MAT} />
        <mesh position={[0, 0.175, -0.095]} scale={[1.2, 1.14, 1.14]} geometry={RABBIT_ROUND_GEOM} material={mainMat} />
        {/* Fluffy white cotton-puff tail */}
        <mesh position={[0, 0.185, -0.23]} geometry={RABBIT_TAIL_GEOM} material={RABBIT_WHITE_MAT} />

        {/* Rounded head, fluffy cheeks, twitching pink nose, glossy eyes with catchlights & articulated ears */}
        <group ref={headRef} position={[0, 0.295, 0.14]}>
          <mesh scale={[1.0, 0.92, 1.06]} geometry={RABBIT_ROUND_GEOM} material={mainMat} />
          <mesh position={[-0.048, -0.02, 0.068]} scale={[0.52, 0.42, 0.48]} geometry={RABBIT_ROUND_GEOM} material={coat === 'white' ? RABBIT_WHITE_MAT : RABBIT_CREAM_MAT} />
          <mesh position={[0.048, -0.02, 0.068]} scale={[0.52, 0.42, 0.48]} geometry={RABBIT_ROUND_GEOM} material={coat === 'white' ? RABBIT_WHITE_MAT : RABBIT_CREAM_MAT} />
          <mesh ref={noseRef} position={[0, -0.015, 0.108]} scale={[0.26, 0.19, 0.2]} geometry={RABBIT_ROUND_GEOM} material={RABBIT_PINK_MAT} />
          {/* Glossy eyes + crisp tiny white highlight dot */}
          {[-0.068, 0.068].map((ex, i) => (
            <group key={`reye-${i}`} position={[ex, 0.026, 0.082]}>
              <mesh scale={[0.17, 0.17, 0.14]} geometry={RABBIT_ROUND_GEOM} material={CHICKEN_EYE_MAT} />
              <mesh position={[ex < 0 ? 0.008 : -0.008, 0.008, 0.014]} scale={[0.05, 0.05, 0.04]} geometry={RABBIT_ROUND_GEOM} material={RABBIT_WHITE_MAT} />
            </group>
          ))}
          {/* Articulated left & right ears with inner pink lining */}
          <group ref={earLRef} position={[-0.052, 0.075, -0.015]}>
            <mesh position={[0, 0.095, 0]} geometry={RABBIT_EAR_GEOM} material={mainMat} />
            <mesh position={[0, 0.09, 0.02]} scale={[0.55, 0.82, 0.42]} geometry={RABBIT_EAR_GEOM} material={RABBIT_PINK_MAT} />
          </group>
          <group ref={earRRef} position={[0.052, 0.075, -0.015]}>
            <mesh position={[0, 0.095, 0]} geometry={RABBIT_EAR_GEOM} material={mainMat} />
            <mesh position={[0, 0.09, 0.02]} scale={[0.55, 0.82, 0.42]} geometry={RABBIT_EAR_GEOM} material={RABBIT_PINK_MAT} />
          </group>
        </group>

        {/* Articulated front paws */}
        <group ref={frontLRef} position={[-0.062, 0.11, 0.1]}>
          <mesh position={[0, -0.065, 0.025]} rotation={[Math.PI / 2, 0, 0]} geometry={RABBIT_FOOT_GEOM} material={mainMat} />
        </group>
        <group ref={frontRRef} position={[0.062, 0.11, 0.1]}>
          <mesh position={[0, -0.065, 0.025]} rotation={[Math.PI / 2, 0, 0]} geometry={RABBIT_FOOT_GEOM} material={mainMat} />
        </group>
        {/* Articulated strong hind legs & long bunny feet */}
        <group ref={hindLRef} position={[-0.092, 0.13, -0.09]}>
          <mesh position={[0, -0.03, 0]} scale={[0.7, 0.78, 0.85]} geometry={RABBIT_ROUND_GEOM} material={mainMat} />
          <mesh position={[0, -0.088, 0.045]} rotation={[Math.PI / 2, 0, 0]} scale={[1.1, 1.45, 1.0]} geometry={RABBIT_FOOT_GEOM} material={mainMat} />
        </group>
        <group ref={hindRRef} position={[0.092, 0.13, -0.09]}>
          <mesh position={[0, -0.03, 0]} scale={[0.7, 0.78, 0.85]} geometry={RABBIT_ROUND_GEOM} material={mainMat} />
          <mesh position={[0, -0.088, 0.045]} rotation={[Math.PI / 2, 0, 0]} scale={[1.1, 1.45, 1.0]} geometry={RABBIT_FOOT_GEOM} material={mainMat} />
        </group>
      </group>
    </group>
  );
});

/** Detailed pastel butterfly with antennae, segmented body, patterned wing borders & banking flight */
const RoamingDaLatButterfly: React.FC<{
  colorIdx: number;
  homeX: number;
  homeZ: number;
  roamHalfW: number;
  roamHalfD: number;
  playerX: number;
  playerZ: number;
  seed: number;
}> = React.memo(({ colorIdx, homeX, homeZ, roamHalfW, roamHalfD, playerX, playerZ, seed }) => {
  const rootRef = useRef<THREE.Group>(null);
  const wingLRef = useRef<THREE.Group>(null);
  const wingRRef = useRef<THREE.Group>(null);
  const sRef = useRef({
    x: homeX,
    y: 1.3 + (seed % 4) * 0.35,
    z: homeZ,
    yaw: seed * 1.1,
    bank: 0,
    phase: seed * 2.4,
    angle: seed * 0.9,
  });

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();
    const s = sRef.current;
    const dx = s.x - playerX;
    const dz = s.z - playerZ;
    const dist = Math.hypot(dx, dz);
    const startled = dist < 3.6 && dist > 0.01;

    if (startled) {
      s.x += (dx / dist) * 2.8 * dt;
      s.z += (dz / dist) * 2.8 * dt;
      s.y += (3.6 - s.y) * Math.min(1, dt * 3.0);
      s.yaw = Math.atan2(dx, dz);
      s.bank = 0.28;
      s.phase += dt * 32;
    } else {
      const turnRate = Math.sin(t * 0.7 + seed) * 1.35;
      s.angle += turnRate * dt;
      const vx = Math.sin(s.angle) * 0.98;
      const vz = Math.cos(s.angle) * 0.98;
      s.x += vx * dt;
      s.z += vz * dt;
      const baseH = 1.1 + (seed % 5) * 0.32 + Math.sin(t * 2.1 + seed) * 0.32;
      s.y += (baseH - s.y) * Math.min(1, dt * 2.5);
      s.yaw = Math.atan2(vx, vz);
      s.bank = turnRate * 0.22;
      s.phase += dt * 20;
    }

    const maxW = Math.max(8, roamHalfW - 2);
    const maxD = Math.max(10, roamHalfD - 2);
    if (Math.abs(s.x) > maxW) s.angle += Math.PI * 0.5;
    if (Math.abs(s.z) > maxD) s.angle += Math.PI * 0.5;
    s.x = Math.max(-maxW, Math.min(maxW, s.x));
    s.z = Math.max(-maxD, Math.min(maxD, s.z));

    if (rootRef.current) {
      rootRef.current.position.set(s.x, s.y + Math.sin(s.phase) * 0.025, s.z);
      rootRef.current.rotation.set(0.12, s.yaw, s.bank);
    }
    const flap = Math.sin(s.phase) * 0.92;
    if (wingLRef.current) wingLRef.current.rotation.z = flap;
    if (wingRRef.current) wingRRef.current.rotation.z = -flap;
  });

  const wingMat = BUTTERFLY_WING_MATS[colorIdx % BUTTERFLY_WING_MATS.length];
  return (
    <group ref={rootRef} position={[homeX, 1.4, homeZ]} scale={[1.42, 1.42, 1.42]}>
      {/* Segmented head, thorax & slim abdomen + delicate curved antennae */}
      <mesh rotation={[Math.PI / 2, 0, 0]} geometry={BUTTERFLY_BODY_GEOM} material={BUTTERFLY_BODY_MAT} />
      <mesh position={[0, 0.008, 0.055]} scale={[0.2, 0.2, 0.2]} geometry={RABBIT_ROUND_GEOM} material={BUTTERFLY_BODY_MAT} />
      <mesh position={[-0.018, 0.032, 0.095]} rotation={[0.6, 0, 0.42]} scale={[0.28, 0.72, 0.28]} geometry={BUTTERFLY_BODY_GEOM} material={BUTTERFLY_BODY_MAT} />
      <mesh position={[0.018, 0.032, 0.095]} rotation={[0.6, 0, -0.42]} scale={[0.28, 0.72, 0.28]} geometry={BUTTERFLY_BODY_GEOM} material={BUTTERFLY_BODY_MAT} />

      {/* Patterned layered forewings & hindwings with dark border trim & white spot accents */}
      <group ref={wingLRef} position={[-0.012, 0, 0]}>
        <mesh position={[-0.088, 0.01, 0.038]} rotation={[0, -0.18, 0]} scale={[1.28, 0.09, 0.88]} geometry={BUTTERFLY_UPPER_WING_GEOM} material={BUTTERFLY_BODY_MAT} />
        <mesh position={[-0.084, 0.012, 0.036]} rotation={[0, -0.18, 0]} scale={[1.1, 0.1, 0.74]} geometry={BUTTERFLY_UPPER_WING_GEOM} material={wingMat} />
        <mesh position={[-0.125, 0.015, 0.052]} scale={[0.22, 0.12, 0.22]} geometry={BUTTERFLY_LOWER_WING_GEOM} material={RABBIT_WHITE_MAT} />
        <mesh position={[-0.064, 0.006, -0.055]} rotation={[0, 0.22, 0]} scale={[0.98, 0.09, 0.86]} geometry={BUTTERFLY_LOWER_WING_GEOM} material={wingMat} />
      </group>
      <group ref={wingRRef} position={[0.012, 0, 0]}>
        <mesh position={[0.088, 0.01, 0.038]} rotation={[0, 0.18, 0]} scale={[1.28, 0.09, 0.88]} geometry={BUTTERFLY_UPPER_WING_GEOM} material={BUTTERFLY_BODY_MAT} />
        <mesh position={[0.084, 0.012, 0.036]} rotation={[0, 0.18, 0]} scale={[1.1, 0.1, 0.74]} geometry={BUTTERFLY_UPPER_WING_GEOM} material={wingMat} />
        <mesh position={[0.125, 0.015, 0.052]} scale={[0.22, 0.12, 0.22]} geometry={BUTTERFLY_LOWER_WING_GEOM} material={RABBIT_WHITE_MAT} />
        <mesh position={[0.064, 0.006, -0.055]} rotation={[0, -0.22, 0]} scale={[0.98, 0.09, 0.86]} geometry={BUTTERFLY_LOWER_WING_GEOM} material={wingMat} />
      </group>
    </group>
  );
});

/** Hoi An pigeon/dove walking & pecking across the square, flapping up into the sky when visitors approach */
const RoamingHoiAnPigeon: React.FC<{
  white: boolean;
  homeX: number;
  homeZ: number;
  roamHalfW: number;
  roamHalfD: number;
  playerX: number;
  playerZ: number;
  seed: number;
}> = React.memo(({ white, homeX, homeZ, roamHalfW, roamHalfD, playerX, playerZ, seed }) => {
  const rootRef = useRef<THREE.Group>(null);
  const wingLRef = useRef<THREE.Mesh>(null);
  const wingRRef = useRef<THREE.Mesh>(null);
  const sRef = useRef({
    x: homeX,
    y: 0.12,
    z: homeZ,
    yaw: seed * 1.4,
    targetX: homeX,
    targetZ: homeZ,
    flying: false,
    flyTimer: 0,
    phase: seed * 2.3,
    nextPickAt: 0,
  });

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();
    const s = sRef.current;
    const dx = s.x - playerX;
    const dz = s.z - playerZ;
    const dist = Math.hypot(dx, dz);

    if (!s.flying && dist < 4.5 && dist > 0.01) {
      // Startled! Take off into the air!
      s.flying = true;
      s.flyTimer = 2.6 + (seed % 3) * 0.7;
      s.targetX = Math.max(-roamHalfW + 4, Math.min(roamHalfW - 4, s.x + (dx / dist) * 14));
      s.targetZ = Math.max(-roamHalfD + 4, Math.min(roamHalfD - 4, s.z + (dz / dist) * 14));
      s.yaw = Math.atan2(s.targetX - s.x, s.targetZ - s.z);
    }

    if (s.flying) {
      s.flyTimer -= dt;
      const tdx = s.targetX - s.x;
      const tdz = s.targetZ - s.z;
      const td = Math.hypot(tdx, tdz);
      if (td > 0.3) {
        s.x += (tdx / td) * 4.8 * dt;
        s.z += (tdz / td) * 4.8 * dt;
        s.yaw = Math.atan2(tdx, tdz);
      }
      const targetY = s.flyTimer > 0.7 ? 4.2 + (seed % 3) * 0.6 : 0.12;
      s.y += (targetY - s.y) * Math.min(1, dt * 3.2);
      s.phase += dt * 26;
      if (s.flyTimer <= 0 && s.y < 0.25) {
        s.flying = false;
        s.y = 0.12;
      }
    } else {
      const tdx = s.targetX - s.x;
      const tdz = s.targetZ - s.z;
      const td = Math.hypot(tdx, tdz);
      if (td < 0.5 || t > s.nextPickAt) {
        s.targetX = Math.sin(t * 0.39 + seed * 3.3) * Math.max(8, roamHalfW - 4);
        s.targetZ = Math.cos(t * 0.33 + seed * 4.4) * Math.max(10, roamHalfD - 5);
        s.nextPickAt = t + 6 + (seed % 4);
      } else {
        s.x += (tdx / td) * 0.68 * dt;
        s.z += (tdz / td) * 0.68 * dt;
        s.yaw = Math.atan2(tdx, tdz);
      }
      s.y = 0.12;
      s.phase += dt * 8;
    }

    if (rootRef.current) {
      rootRef.current.position.set(s.x, s.y, s.z);
      rootRef.current.rotation.y = s.yaw;
      rootRef.current.rotation.x = s.flying ? -0.18 : Math.max(0, Math.sin(t * 4.5 + seed) - 0.5) * 0.55;
    }
    const flap = s.flying ? Math.sin(s.phase) * 0.72 : 0;
    if (wingLRef.current) {
      if (s.flying) {
        wingLRef.current.position.set(-0.15, 0.06, 0.01);
        wingLRef.current.scale.set(2.2, 0.22, 1.15);
        wingLRef.current.rotation.set(0, 0.15, flap);
      } else {
        // Folded teardrop wing tucked smoothly against the body while walking!
        wingLRef.current.position.set(-0.072, 0.02, -0.02);
        wingLRef.current.scale.set(0.45, 0.85, 1.42);
        wingLRef.current.rotation.set(-0.18, -0.08, 0.1);
      }
    }
    if (wingRRef.current) {
      if (s.flying) {
        wingRRef.current.position.set(0.15, 0.06, 0.01);
        wingRRef.current.scale.set(2.2, 0.22, 1.15);
        wingRRef.current.rotation.set(0, -0.15, -flap);
      } else {
        wingRRef.current.position.set(0.072, 0.02, -0.02);
        wingRRef.current.scale.set(0.45, 0.85, 1.42);
        wingRRef.current.rotation.set(-0.18, 0.08, -0.1);
      }
    }
  });

  const bodyMat = white ? PIGEON_WHITE_MAT : PIGEON_SLATE_MAT;
  const wingMat = white ? PIGEON_WHITE_MAT : PIGEON_WING_DARK_MAT;

  return (
    <group ref={rootRef} position={[homeX, 0.12, homeZ]} scale={[1.22, 1.22, 1.22]}>
      {/* Smooth teardrop pigeon body, proud breast & slender neck */}
      <mesh rotation={[Math.PI / 2 - 0.25, 0, 0]} scale={[0.92, 1.0, 0.9]} geometry={PIGEON_BODY_GEOM} material={bodyMat} />
      <mesh position={[0, 0.095, 0.095]} scale={[0.95, 1.0, 0.95]} geometry={PIGEON_HEAD_GEOM} material={bodyMat} />
      <mesh position={[0, 0.13, 0.115]} scale={[0.82, 0.82, 0.88]} geometry={PIGEON_HEAD_GEOM} material={bodyMat} />
      {/* Tiny pink beak & dark eyes */}
      <mesh position={[0, 0.122, 0.182]} rotation={[Math.PI / 2, 0, 0]} scale={[0.38, 0.58, 0.38]} geometry={CHICKEN_BEAK_GEOM} material={PIGEON_BEAK_MAT} />
      <mesh position={[-0.036, 0.145, 0.142]} scale={[0.2, 0.2, 0.2]} geometry={PIGEON_HEAD_GEOM} material={CHICKEN_EYE_MAT} />
      <mesh position={[0.036, 0.145, 0.142]} scale={[0.2, 0.2, 0.2]} geometry={PIGEON_HEAD_GEOM} material={CHICKEN_EYE_MAT} />
      {/* Fanned tapered tail */}
      <mesh position={[0, 0.015, -0.175]} rotation={[-Math.PI / 2 + 0.12, 0, 0]} scale={[1.0, 1.0, 0.35]} geometry={PIGEON_TAIL_GEOM} material={wingMat} />
      {/* Folded / spreading wings */}
      <mesh ref={wingLRef} position={[-0.072, 0.02, -0.02]} geometry={PIGEON_WING_GEOM} material={wingMat} />
      <mesh ref={wingRRef} position={[0.072, 0.02, -0.02]} geometry={PIGEON_WING_GEOM} material={wingMat} />
      {/* Slender pink pigeon legs */}
      <mesh position={[-0.034, -0.075, 0.01]} geometry={PIGEON_LEG_GEOM} material={PIGEON_BEAK_MAT} />
      <mesh position={[0.034, -0.075, 0.01]} geometry={PIGEON_LEG_GEOM} material={PIGEON_BEAK_MAT} />
    </group>
  );
});

/** Detailed wooden coastal A-frame surfboard rack with tapered nose/tail tips, fins & cross-braces */
const BeachSurfboardRack: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = React.memo(({ position, rotationY = 0 }) => (
  <group position={position} rotation={[0, rotationY, 0]}>
    {/* Wooden ground base runners */}
    <mesh position={[-0.95, 0.05, 0]} material={HOMESTAY_DECK_DARK_MAT}>
      <boxGeometry args={[0.16, 0.1, 0.92]} />
    </mesh>
    <mesh position={[0.95, 0.05, 0]} material={HOMESTAY_DECK_DARK_MAT}>
      <boxGeometry args={[0.16, 0.1, 0.92]} />
    </mesh>
    {/* A-frame angled support posts */}
    {[-0.95, 0.95].map((px, i) => (
      <React.Fragment key={`af-${i}`}>
        <mesh position={[px, 0.72, -0.14]} rotation={[0.18, 0, 0]} geometry={RACK_POST_GEOM} material={HOMESTAY_DECK_DARK_MAT} />
        <mesh position={[px, 0.72, 0.18]} rotation={[-0.18, 0, 0]} geometry={RACK_POST_GEOM} material={HOMESTAY_DECK_DARK_MAT} />
      </React.Fragment>
    ))}
    {/* Horizontal wooden rails & bottom sand trough */}
    <mesh position={[0, 1.24, -0.02]} geometry={RACK_BAR_GEOM} material={HOMESTAY_DECK_MAT} />
    <mesh position={[0, 0.3, 0.02]} geometry={RACK_BAR_GEOM} material={HOMESTAY_DECK_MAT} />
    <mesh position={[0, 0.11, 0.06]} material={HOMESTAY_DECK_MAT}>
      <boxGeometry args={[2.0, 0.08, 0.42]} />
    </mesh>
    {/* 3 detailed tropical surfboards with tapered noses, center stringer stripe & bottom skeg fins */}
    {[
      [-0.62, SURF_CORAL_MAT, -0.06],
      [0, SURF_TEAL_MAT, 0.01],
      [0.62, SURF_SUN_MAT, 0.07],
    ].map(([sx, mat, rz], i) => (
      <group key={`sb-${i}`} position={[sx as number, 1.18, 0.1]} rotation={[-0.12, 0, rz as number]}>
        {/* Main board deck */}
        <mesh scale={[1, 0.92, 0.82]} geometry={SURFBOARD_GEOM} material={mat as THREE.Material} />
        {/* Rounded tapered nose tip */}
        <mesh position={[0, 1.05, 0]} scale={[1.0, 1.45, 0.25]} material={mat as THREE.Material}>
          <sphereGeometry args={[0.23, 10, 8]} />
        </mesh>
        {/* Crisp white center stringer stripe */}
        <mesh scale={[0.14, 0.98, 1.05]} geometry={SURFBOARD_GEOM} material={HOMESTAY_WALL_MAT} />
        {/* Accent rear fin peeking behind the tail */}
        <mesh position={[0, -0.78, -0.14]} rotation={[0.35, 0, 0]} material={HOMESTAY_BLUE_TRIM_MAT}>
          <boxGeometry args={[0.04, 0.26, 0.22]} />
        </mesh>
      </group>
    ))}
  </group>
));

/** Detailed white coastal beach post with concrete base, metal hook, lifebuoy stripes, rope & sign plaque */
const BeachLifebuoyPost: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = React.memo(({ position, rotationY = 0 }) => (
  <group position={position} rotation={[0, rotationY, 0]}>
    {/* Ground anchor footing */}
    <mesh position={[0, 0.08, 0]} material={HOMESTAY_DECK_DARK_MAT}>
      <boxGeometry args={[0.42, 0.16, 0.42]} />
    </mesh>
    {/* White painted timber post & ocean-blue cap */}
    <mesh position={[0, 1.02, 0]} material={HOMESTAY_WALL_MAT}>
      <cylinderGeometry args={[0.068, 0.085, 1.88, 10]} />
    </mesh>
    <mesh position={[0, 1.98, 0]} material={HOMESTAY_BLUE_TRIM_MAT}>
      <sphereGeometry args={[0.1, 10, 8]} />
    </mesh>
    {/* Small blue collar sign plaque near the top */}
    <mesh position={[0, 1.72, 0.09]} material={HOMESTAY_BLUE_TRIM_MAT}>
      <boxGeometry args={[0.46, 0.18, 0.04]} />
    </mesh>
    <mesh position={[0, 1.72, 0.115]} material={HOMESTAY_WALL_MAT}>
      <boxGeometry args={[0.34, 0.06, 0.02]} />
    </mesh>
    {/* Mounting peg & red-and-white striped lifebuoy ring */}
    <mesh position={[0, 1.48, 0.09]} rotation={[Math.PI / 2, 0, 0]} material={HOMESTAY_DECK_DARK_MAT}>
      <cylinderGeometry args={[0.025, 0.025, 0.16, 6]} />
    </mesh>
    <group position={[0, 1.18, 0.15]}>
      <mesh geometry={LIFEBUOY_TORUS_GEOM} material={HOMESTAY_WALL_MAT} />
      {[0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].map((a, i) => (
        <mesh
          key={`band-${i}`}
          position={[Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0]}
          rotation={[0, 0, a]}
          material={LIFEBUOY_RED_MAT}
        >
          <boxGeometry args={[0.2, 0.145, 0.2]} />
        </mesh>
      ))}
      {/* Subtle hanging grab rope loop */}
      <mesh position={[0, -0.38, 0.04]} material={HOMESTAY_THATCH_MAT}>
        <torusGeometry args={[0.12, 0.018, 6, 12, Math.PI]} />
      </mesh>
    </group>
  </group>
));

/** Detailed animated coastal red crab roaming freely across the ENTIRE beach exhibition map with jointed legs & flee AI */
const RoamingBeachCrab: React.FC<{
  homeX: number;
  homeZ: number;
  roamHalfW?: number;
  roamHalfD?: number;
  playerX: number;
  playerZ: number;
  seed: number;
}> = React.memo(({ homeX, homeZ, roamHalfW = 28, roamHalfD = 32, playerX, playerZ, seed }) => {
  const rootRef = useRef<THREE.Group>(null);
  const clawLRef = useRef<THREE.Group>(null);
  const clawRRef = useRef<THREE.Group>(null);
  const legRefs = useRef<Array<THREE.Group | null>>([]);
  const sRef = useRef({
    x: homeX,
    z: homeZ,
    targetX: homeX,
    targetZ: homeZ,
    nextPickAt: 0,
    phase: seed * 1.9,
  });

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();
    const s = sRef.current;
    const dx = s.x - playerX;
    const dz = s.z - playerZ;
    const dist = Math.hypot(dx, dz);
    const fleeing = dist < 3.8 && dist > 0.01;

    if (fleeing) {
      // Sideways dart away from visitor with raised claws!
      s.x += (dx / dist) * 2.4 * dt;
      s.z += (dz / dist) * 2.4 * dt;
      s.phase += dt * 26;
    } else {
      // Free-roaming across the whole exhibition map like ambient visitor bots
      const tdx = s.targetX - s.x;
      const tdz = s.targetZ - s.z;
      const tDist = Math.hypot(tdx, tdz);
      if (tDist < 0.8 || t > s.nextPickAt) {
        const rx = Math.sin(t * 0.43 + seed * 3.71);
        const rz = Math.cos(t * 0.31 + seed * 5.13);
        s.targetX = rx * Math.max(8, roamHalfW - 4);
        s.targetZ = rz * Math.max(10, roamHalfD - 5);
        s.nextPickAt = t + 7 + (seed % 5) * 1.5;
      } else {
        const walkSpeed = 1.05 + (seed % 3) * 0.18;
        s.x += (tdx / tDist) * walkSpeed * dt;
        s.z += (tdz / tDist) * walkSpeed * dt;
      }
      s.phase += dt * 13;
    }

    // Clamp cleanly inside beach exhibition boundaries
    const maxW = Math.max(8, roamHalfW - 2);
    const maxD = Math.max(10, roamHalfD - 2);
    s.x = Math.max(-maxW, Math.min(maxW, s.x));
    s.z = Math.max(-maxD, Math.min(maxD, s.z));

    if (rootRef.current) {
      rootRef.current.position.set(s.x, 0.1 + Math.abs(Math.sin(s.phase)) * (fleeing ? 0.028 : 0.015), s.z);
      rootRef.current.rotation.z = Math.sin(s.phase) * (fleeing ? 0.11 : 0.06);
      rootRef.current.rotation.x = Math.cos(s.phase * 0.5) * 0.04;
    }
    // Animate all 6 jointed legs in an alternating crab wave gait
    for (let i = 0; i < 6; i++) {
      const leg = legRefs.current[i];
      if (!leg) continue;
      const sideSign = i % 2 === 0 ? -1 : 1;
      const pairIdx = Math.floor(i / 2);
      const wave = Math.sin(s.phase + pairIdx * 1.15 + (sideSign > 0 ? Math.PI : 0));
      leg.rotation.z = sideSign * (0.28 + wave * (fleeing ? 0.42 : 0.24));
      leg.rotation.y = wave * 0.18;
    }
    // Animate waving pincers (raise defensively when player is close!)
    const raise = fleeing ? 0.42 : 0.06 + Math.sin(t * 2.4 + seed) * 0.1;
    if (clawLRef.current) {
      clawLRef.current.rotation.x = -raise;
      clawLRef.current.rotation.y = -0.2 + Math.sin(t * 3.8 + seed) * 0.16;
    }
    if (clawRRef.current) {
      clawRRef.current.rotation.x = -raise;
      clawRRef.current.rotation.y = 0.2 - Math.sin(t * 3.8 + seed + 0.6) * 0.16;
    }
  });

  return (
    <group ref={rootRef} position={[homeX, 0.1, homeZ]} scale={[1.25, 1.25, 1.25]}>
      {/* Domed carapace shell with slightly lighter belly ridge */}
      <mesh scale={[1.34, 0.54, 1.0]} geometry={CRAB_BODY_GEOM} material={CRAB_SHELL_MAT} />
      <mesh position={[0, -0.025, 0]} scale={[1.18, 0.28, 0.86]} geometry={CRAB_BODY_GEOM} material={CRAB_RED_MAT} />

      {/* Left & Right articulated pincer arms with curved claw tips */}
      <group ref={clawLRef} position={[-0.14, 0.02, 0.11]}>
        <mesh position={[-0.06, 0.02, 0.05]} rotation={[0, -0.5, 0]} scale={[0.8, 0.85, 0.8]} geometry={CRAB_LEG_GEOM} material={CRAB_RED_MAT} />
        <mesh position={[-0.12, 0.045, 0.11]} scale={[1.2, 0.9, 1.05]} geometry={CRAB_CLAW_GEOM} material={CRAB_RED_MAT} />
        <mesh position={[-0.09, 0.05, 0.165]} scale={[0.55, 0.45, 0.9]} geometry={CRAB_CLAW_GEOM} material={CRAB_SHELL_MAT} />
      </group>
      <group ref={clawRRef} position={[0.14, 0.02, 0.11]}>
        <mesh position={[0.06, 0.02, 0.05]} rotation={[0, 0.5, 0]} scale={[0.8, 0.85, 0.8]} geometry={CRAB_LEG_GEOM} material={CRAB_RED_MAT} />
        <mesh position={[0.12, 0.045, 0.11]} scale={[1.2, 0.9, 1.05]} geometry={CRAB_CLAW_GEOM} material={CRAB_RED_MAT} />
        <mesh position={[0.09, 0.05, 0.165]} scale={[0.55, 0.45, 0.9]} geometry={CRAB_CLAW_GEOM} material={CRAB_SHELL_MAT} />
      </group>

      {/* Raised eye stalks with glossy dark eyes */}
      {[-0.065, 0.065].map((ex, i) => (
        <group key={`eye-${i}`} position={[ex, 0.065, 0.115]}>
          <mesh position={[0, 0.022, 0]} material={CRAB_RED_MAT}>
            <cylinderGeometry args={[0.012, 0.016, 0.05, 6]} />
          </mesh>
          <mesh position={[0, 0.052, 0.008]} scale={[0.38, 0.38, 0.38]} geometry={CRAB_CLAW_GEOM} material={CHICKEN_EYE_MAT} />
        </group>
      ))}

      {/* 6 individually animated jointed legs (thigh + angled shin touching sand) */}
      {[-0.08, 0, 0.08].map((lz, pIdx) => (
        <React.Fragment key={`cl-${pIdx}`}>
          <group
            ref={(el) => { legRefs.current[pIdx * 2] = el; }}
            position={[-0.14, -0.01, lz]}
          >
            <mesh position={[-0.07, 0.01, 0]} rotation={[0, 0, 0.28]} scale={[0.8, 1.1, 1.1]} geometry={CRAB_LEG_GEOM} material={CRAB_RED_MAT} />
            <mesh position={[-0.15, -0.045, 0]} rotation={[0, 0, 0.95]} scale={[0.72, 0.95, 0.95]} geometry={CRAB_LEG_GEOM} material={CRAB_SHELL_MAT} />
          </group>
          <group
            ref={(el) => { legRefs.current[pIdx * 2 + 1] = el; }}
            position={[0.14, -0.01, lz]}
          >
            <mesh position={[0.07, 0.01, 0]} rotation={[0, 0, -0.28]} scale={[0.8, 1.1, 1.1]} geometry={CRAB_LEG_GEOM} material={CRAB_RED_MAT} />
            <mesh position={[0.15, -0.045, 0]} rotation={[0, 0, -0.95]} scale={[0.72, 0.95, 0.95]} geometry={CRAB_LEG_GEOM} material={CRAB_SHELL_MAT} />
          </group>
        </React.Fragment>
      ))}
    </group>
  );
});

/** Gently gliding white coastal seagulls circling above Nha Trang beach */
const BeachSeagulls: React.FC<{ spreadX: number; zCenter: number }> = React.memo(({ spreadX, zCenter }) => {
  const flockRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const grp = flockRef.current;
    if (!grp) return;
    const t = clock.getElapsedTime();
    grp.children.forEach((bird, idx) => {
      const a = t * (0.16 + idx * 0.025) + idx * 1.4;
      const rx = spreadX * 0.35 + idx * 4.5;
      const rz = 12 + idx * 3;
      const x = Math.cos(a) * rx;
      const z = Math.sin(a) * rz;
      bird.position.set(x, 14 + (idx % 3) * 2.2 + Math.sin(t * 0.8 + idx) * 0.6, z);
      bird.rotation.y = Math.atan2(-Math.sin(a) * rx, Math.cos(a) * rz);
      const flap = Math.sin(t * 4.6 + idx * 1.9) * 0.35;
      const wl = bird.getObjectByName('wl');
      const wr = bird.getObjectByName('wr');
      if (wl) wl.rotation.z = flap;
      if (wr) wr.rotation.z = -flap;
    });
  });

  return (
    <group ref={flockRef} position={[0, 0, zCenter]}>
      {[0, 1, 2, 3, 4].map((i) => (
        <group key={`gull-${i}`}>
          <mesh rotation={[Math.PI / 2, 0, 0]} geometry={SEAGULL_BODY_GEOM} material={HOMESTAY_SEAGULL_MAT} />
          <mesh name="wl" position={[-0.32, 0.02, 0]} geometry={SEAGULL_WING_GEOM} material={HOMESTAY_SEAGULL_MAT} />
          <mesh name="wr" position={[0.32, 0.02, 0]} geometry={SEAGULL_WING_GEOM} material={HOMESTAY_SEAGULL_MAT} />
        </group>
      ))}
    </group>
  );
});

/** Draped overhead string of glowing colorful Hoi An silk lanterns spanning across the central street */
const HoiAnLanternCanopyString: React.FC<{
  halfSpanX: number;
  z: number;
  height?: number;
  seed?: number;
}> = React.memo(({ halfSpanX, z, height = 5.6, seed = 0 }) => {
  const lanternsRef = useRef<THREE.Group>(null);
  const count = 9;
  const span = halfSpanX * 2;

  useFrame(({ clock }) => {
    const grp = lanternsRef.current;
    if (!grp) return;
    const t = clock.getElapsedTime();
    for (let i = 0; i < grp.children.length; i++) {
      grp.children[i].rotation.z = Math.sin(t * 1.15 + seed + i * 0.7) * 0.075;
    }
  });

  const items = useMemo(() => {
    const arr: Array<{ x: number; y: number; colorIdx: number }> = [];
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count;
      const x = -halfSpanX + u * span;
      const sag = Math.sin(u * Math.PI) * 0.92;
      arr.push({ x, y: height - sag, colorIdx: (i + seed) % HOIAN_LANTERN_COLORS.length });
    }
    return arr;
  }, [halfSpanX, span, height, seed]);

  return (
    <group position={[0, 0, z]}>
      {items.map((it, i) => {
        if (i === items.length - 1) return null;
        const next = items[i + 1];
        const mx = (it.x + next.x) / 2;
        const my = (it.y + next.y) / 2;
        const dx = next.x - it.x;
        const dy = next.y - it.y;
        return (
          <mesh
            key={`wire-${i}`}
            position={[mx, my + 0.24, 0]}
            rotation={[0, 0, Math.atan2(dy, dx)]}
            scale={[Math.hypot(dx, dy), 1, 1]}
            geometry={HOIAN_WIRE_SEG_GEOM}
            material={HOIAN_WIRE_MAT}
          />
        );
      })}
      <group ref={lanternsRef}>
        {items.map((it, i) => (
          <group key={`lan-${i}`} position={[it.x, it.y, 0]}>
            <mesh position={[0, 0.22, 0]} geometry={HOIAN_LANTERN_CAP_GEOM} material={HOIAN_CAP_GOLD_MAT} />
            <mesh scale={[0.88, 1.12, 0.88]} geometry={HOIAN_LANTERN_BODY_GEOM} material={HOIAN_LANTERN_COLORS[it.colorIdx]} />
            <mesh position={[0, -0.22, 0]} geometry={HOIAN_LANTERN_CAP_GEOM} material={HOIAN_CAP_GOLD_MAT} />
            <mesh position={[0, -0.37, 0]} geometry={HOIAN_LANTERN_TASSEL_GEOM} material={HOIAN_TASSEL_MAT} />
          </group>
        ))}
      </group>
    </group>
  );
});

/** Authentic Hoi An sidewalk wooden tea corner: low table, 2 stools, teapot, cups, tray & conical nón lá */
const HoiAnTeaCorner: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = React.memo(({ position, rotationY = 0 }) => (
  <group position={position} rotation={[0, rotationY, 0]}>
    <mesh position={[0, 0.52, 0]} geometry={HOIAN_TABLE_TOP_GEOM} material={HOIAN_TEAK_MAT} />
    {[
      [-0.48, -0.28],
      [0.48, -0.28],
      [-0.48, 0.28],
      [0.48, 0.28],
    ].map(([lx, lz], i) => (
      <mesh key={`tl-${i}`} position={[lx, 0.26, lz]} geometry={HOIAN_TABLE_LEG_GEOM} material={HOIAN_TEAK_DARK_MAT} />
    ))}
    <mesh position={[-0.08, 0.565, 0]} geometry={HOIAN_TRAY_GEOM} material={HOIAN_NON_LA_MAT} />
    <mesh position={[-0.14, 0.65, 0]} scale={[1.05, 0.85, 1.05]} geometry={HOIAN_TEAPOT_GEOM} material={HOIAN_CERAMIC_MAT} />
    <mesh position={[-0.14, 0.725, 0]} scale={[0.42, 0.42, 0.42]} geometry={HOIAN_TEAPOT_GEOM} material={HOIAN_CAP_GOLD_MAT} />
    <mesh position={[0.04, 0.605, 0.08]} geometry={HOIAN_TEACUP_GEOM} material={HOIAN_CERAMIC_MAT} />
    <mesh position={[0.04, 0.625, 0.08]} scale={[0.8, 0.22, 0.8]} geometry={HOIAN_TEACUP_GEOM} material={HOIAN_TEA_MAT} />
    <mesh position={[0.04, 0.605, -0.08]} geometry={HOIAN_TEACUP_GEOM} material={HOIAN_CERAMIC_MAT} />
    <mesh position={[0.04, 0.625, -0.08]} scale={[0.8, 0.22, 0.8]} geometry={HOIAN_TEACUP_GEOM} material={HOIAN_TEA_MAT} />
    <group position={[0.32, 0.62, 0.14]} rotation={[0.18, 0.4, -0.22]}>
      <mesh geometry={HOIAN_NON_LA_GEOM} material={HOIAN_NON_LA_MAT} />
      <mesh position={[0, -0.075, 0]} scale={[1.02, 0.18, 1.02]} geometry={HOIAN_NON_LA_GEOM} material={HOIAN_NON_LA_BAND_MAT} />
    </group>
    {[-0.66, 0.66].map((sx, idx) => (
      <group key={`stool-${idx}`} position={[sx, 0, idx === 0 ? 0.08 : -0.08]} rotation={[0, idx === 0 ? 0.18 : -0.14, 0]}>
        <mesh position={[0, 0.34, 0]} geometry={HOIAN_STOOL_TOP_GEOM} material={HOIAN_TEAK_MAT} />
        {[
          [-0.14, -0.14],
          [0.14, -0.14],
          [-0.14, 0.14],
          [0.14, 0.14],
        ].map(([lx, lz], i) => (
          <mesh key={`sl-${i}`} position={[lx, 0.17, lz]} geometry={HOIAN_STOOL_LEG_GEOM} material={HOIAN_TEAK_DARK_MAT} />
        ))}
      </group>
    ))}
  </group>
));

/** Traditional Vietnamese golden straw haystack (cây rơm) with tiered layers & bamboo collar */
const VillageHaystack: React.FC<{
  position: [number, number, number];
  scale?: number;
}> = React.memo(({ position, scale = 1 }) => (
  <group position={position} scale={[scale, scale, scale]}>
    {/* Scattered straw skirt at base */}
    <mesh position={[0, 0.06, 0]} material={HAYSTACK_MAT}>
      <cylinderGeometry args={[1.28, 1.48, 0.12, 14]} />
    </mesh>
    {/* Central bamboo pole peeking out the top */}
    <mesh position={[0, 1.62, 0]} material={BAMBOO_FENCE_MAT}>
      <cylinderGeometry args={[0.055, 0.07, 3.25, 8]} />
    </mesh>
    {/* Lower thick straw tier */}
    <mesh position={[0, 0.56, 0]} material={HAYSTACK_MAT}>
      <cylinderGeometry args={[1.16, 1.26, 0.96, 14]} />
    </mesh>
    {/* Middle slightly flared straw tier */}
    <mesh position={[0, 1.32, 0]} material={THATCH_ROOF_MAT}>
      <cylinderGeometry args={[1.06, 1.24, 0.72, 14]} />
    </mesh>
    {/* Woven rope/bamboo waist band */}
    <mesh position={[0, 1.66, 0]} rotation={[Math.PI / 2, 0, 0]} material={HOI_AN_WOOD_MAT}>
      <torusGeometry args={[1.07, 0.045, 6, 16]} />
    </mesh>
    {/* Steep conical thatched cap + top knot */}
    <mesh position={[0, 2.2, 0]} material={THATCH_ROOF_MAT}>
      <coneGeometry args={[1.24, 1.15, 14]} />
    </mesh>
    <mesh position={[0, 2.74, 0]} material={HOI_AN_WOOD_MAT}>
      <cylinderGeometry args={[0.14, 0.22, 0.18, 10]} />
    </mesh>
  </group>
));

// Shared materials & geometries for realistic Vietnamese countryside chickens (đàn gà quê)
const CHICKEN_ROOSTER_BODY_MAT = new THREE.MeshStandardMaterial({ color: '#8f3a1c', roughness: 0.78, metalness: 0.02 });
const CHICKEN_ROOSTER_NECK_MAT = new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.72, metalness: 0.04 });
const CHICKEN_TAIL_DARK_MAT = new THREE.MeshStandardMaterial({ color: '#14332a', roughness: 0.45, metalness: 0.18 });
const CHICKEN_HEN_BODY_MAT = new THREE.MeshStandardMaterial({ color: '#b57b3c', roughness: 0.82, metalness: 0.01 });
const CHICKEN_HEN_WING_MAT = new THREE.MeshStandardMaterial({ color: '#8c5a2b', roughness: 0.82, metalness: 0.01 });
const CHICKEN_CHICK_MAT = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.88, metalness: 0.0 });
const CHICKEN_COMB_RED_MAT = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.55, metalness: 0.0 });
const CHICKEN_BEAK_LEG_MAT = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.65, metalness: 0.0 });
const CHICKEN_EYE_MAT = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.2, metalness: 0.1 });

const CHICKEN_BODY_GEOM = new THREE.SphereGeometry(0.14, 12, 10);
const CHICKEN_NECK_GEOM = new THREE.CylinderGeometry(0.055, 0.088, 0.14, 10);
const CHICKEN_HEAD_GEOM = new THREE.SphereGeometry(0.068, 10, 8);
const CHICKEN_BEAK_GEOM = new THREE.ConeGeometry(0.022, 0.068, 6);
const CHICKEN_EYE_GEOM = new THREE.SphereGeometry(0.012, 6, 6);
const CHICKEN_WING_GEOM = new THREE.SphereGeometry(0.09, 10, 8);
const CHICKEN_LEG_GEOM = new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6);
const CHICKEN_FOOT_GEOM = new THREE.BoxGeometry(0.04, 0.014, 0.075);
const CHICKEN_COMB_GEOM = new THREE.BoxGeometry(0.018, 0.048, 0.078);
const CHICKEN_TAIL_FEATHER_GEOM = new THREE.ConeGeometry(0.036, 0.22, 6);
const CHICKEN_CHICK_BODY_GEOM = new THREE.SphereGeometry(0.068, 10, 8);
const CHICKEN_CHICK_HEAD_GEOM = new THREE.SphereGeometry(0.046, 10, 8);

/** Solo interactive Vietnamese countryside chicken roaming freely across the ENTIRE map with leg stride & flee AI */
const RoamingChicken: React.FC<{
  kind: 'rooster' | 'hen' | 'chick';
  homeX: number;
  homeZ: number;
  roamHalfW?: number;
  roamHalfD?: number;
  playerX: number;
  playerZ: number;
  seed: number;
}> = React.memo(({ kind, homeX, homeZ, roamHalfW = 28, roamHalfD = 32, playerX, playerZ, seed }) => {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const legLRef = useRef<THREE.Group>(null);
  const legRRef = useRef<THREE.Group>(null);
  const stateRef = useRef({
    x: homeX,
    z: homeZ,
    yaw: seed * 1.3,
    targetX: homeX,
    targetZ: homeZ,
    stridePhase: seed * 2.1,
    pauseTimer: (seed % 3) * 0.8,
    nextPickAt: 0,
    fleeing: false,
  });

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();
    const s = stateRef.current;

    const pdx = s.x - playerX;
    const pdz = s.z - playerZ;
    const pDist = Math.hypot(pdx, pdz);

    if (pDist < 4.2 && pDist > 0.01) {
      // Scurry away quickly when visitor gets close!
      s.fleeing = true;
      s.pauseTimer = 0;
      const fleeLen = 1 / pDist;
      const speed = kind === 'chick' ? 2.5 : 2.9;
      s.x += pdx * fleeLen * speed * dt;
      s.z += pdz * fleeLen * speed * dt;
      s.yaw = Math.atan2(pdx, pdz);
      s.stridePhase += dt * (kind === 'chick' ? 22 : 18);
    } else {
      s.fleeing = false;
      if (s.pauseTimer > 0) {
        s.pauseTimer -= dt;
      } else {
        const tdx = s.targetX - s.x;
        const tdz = s.targetZ - s.z;
        const tDist = Math.hypot(tdx, tdz);
        if (tDist < 0.6 || t > s.nextPickAt) {
          // Pick a new destination anywhere across the entire village exhibition map!
          const rx = Math.sin(t * 0.41 + seed * 3.89);
          const rz = Math.cos(t * 0.29 + seed * 4.97);
          s.targetX = rx * Math.max(8, roamHalfW - 4);
          s.targetZ = rz * Math.max(10, roamHalfD - 5);
          s.nextPickAt = t + 7 + (seed % 5) * 1.5;
          s.pauseTimer = 0.8 + ((seed * 37) % 10) * 0.14;
        } else {
          const walkSpeed = kind === 'chick' ? 1.05 : 0.92;
          s.x += (tdx / tDist) * walkSpeed * dt;
          s.z += (tdz / tDist) * walkSpeed * dt;
          const desiredYaw = Math.atan2(tdx, tdz);
          let diff = desiredYaw - s.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          s.yaw += diff * Math.min(1, dt * 6);
          s.stridePhase += dt * (kind === 'chick' ? 15 : 11);
        }
      }
    }

    // Clamp cleanly inside village exhibition boundaries
    const maxW = Math.max(8, roamHalfW - 2);
    const maxD = Math.max(10, roamHalfD - 2);
    s.x = Math.max(-maxW, Math.min(maxW, s.x));
    s.z = Math.max(-maxD, Math.min(maxD, s.z));

    const moving = s.fleeing || s.pauseTimer <= 0;
    const stride = moving ? Math.sin(s.stridePhase) : 0;

    if (rootRef.current) {
      rootRef.current.position.set(s.x, 0, s.z);
      rootRef.current.rotation.y = s.yaw;
    }
    if (legLRef.current) legLRef.current.rotation.x = stride * (s.fleeing ? 0.78 : 0.52);
    if (legRRef.current) legRRef.current.rotation.x = -stride * (s.fleeing ? 0.78 : 0.52);
    if (bodyRef.current) {
      if (moving) {
        bodyRef.current.position.y = Math.abs(stride) * (s.fleeing ? 0.032 : 0.015);
        bodyRef.current.rotation.x = s.fleeing ? 0.22 : Math.sin(s.stridePhase * 2) * 0.06;
        bodyRef.current.rotation.z = stride * (s.fleeing ? 0.08 : 0.045);
      } else {
        // Gentle grain pecking while paused
        const peck = Math.max(0, Math.sin(t * 4.5 + seed) - 0.35) * 1.15;
        bodyRef.current.position.y = 0;
        bodyRef.current.rotation.x = peck * 0.62;
        bodyRef.current.rotation.z = 0;
      }
    }
  });

  const scale = kind === 'rooster' ? 1.24 : kind === 'hen' ? 1.02 : 0.85;
  return (
    <group ref={rootRef} position={[homeX, 0, homeZ]} scale={[scale, scale, scale]}>
      {kind !== 'chick' && (
        <>
          <group ref={legLRef} position={[-0.046, 0.14, 0]}>
            <mesh position={[0, -0.07, 0]} geometry={CHICKEN_LEG_GEOM} material={CHICKEN_BEAK_LEG_MAT} />
            <mesh position={[0, -0.133, 0.02]} geometry={CHICKEN_FOOT_GEOM} material={CHICKEN_BEAK_LEG_MAT} />
          </group>
          <group ref={legRRef} position={[0.046, 0.14, 0]}>
            <mesh position={[0, -0.07, 0]} geometry={CHICKEN_LEG_GEOM} material={CHICKEN_BEAK_LEG_MAT} />
            <mesh position={[0, -0.133, 0.02]} geometry={CHICKEN_FOOT_GEOM} material={CHICKEN_BEAK_LEG_MAT} />
          </group>
        </>
      )}
      <group ref={bodyRef}>
        {kind === 'rooster' && (
          <>
            <mesh position={[0, 0.22, 0]} scale={[0.92, 0.88, 1.24]} geometry={CHICKEN_BODY_GEOM} material={CHICKEN_ROOSTER_BODY_MAT} />
            <mesh position={[-0.115, 0.225, -0.01]} scale={[0.42, 0.72, 1.15]} geometry={CHICKEN_WING_GEOM} material={CHICKEN_ROOSTER_NECK_MAT} />
            <mesh position={[0.115, 0.225, -0.01]} scale={[0.42, 0.72, 1.15]} geometry={CHICKEN_WING_GEOM} material={CHICKEN_ROOSTER_NECK_MAT} />
            <mesh position={[0, 0.32, 0.11]} rotation={[0.35, 0, 0]} geometry={CHICKEN_NECK_GEOM} material={CHICKEN_ROOSTER_NECK_MAT} />
            <mesh position={[0, 0.40, 0.145]} geometry={CHICKEN_HEAD_GEOM} material={CHICKEN_ROOSTER_NECK_MAT} />
            <mesh position={[0, 0.465, 0.145]} geometry={CHICKEN_COMB_GEOM} material={CHICKEN_COMB_RED_MAT} />
            <mesh position={[0, 0.348, 0.195]} scale={[0.55, 0.68, 0.5]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_COMB_RED_MAT} />
            <mesh position={[0, 0.39, 0.225]} rotation={[Math.PI / 2, 0, 0]} geometry={CHICKEN_BEAK_GEOM} material={CHICKEN_BEAK_LEG_MAT} />
            <mesh position={[-0.048, 0.415, 0.18]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_EYE_MAT} />
            <mesh position={[0.048, 0.415, 0.18]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_EYE_MAT} />
            <mesh position={[0, 0.34, -0.17]} rotation={[-0.55, 0, 0]} geometry={CHICKEN_TAIL_FEATHER_GEOM} material={CHICKEN_TAIL_DARK_MAT} />
            <mesh position={[-0.032, 0.33, -0.16]} rotation={[-0.78, 0, 0.18]} scale={[0.85, 0.9, 0.85]} geometry={CHICKEN_TAIL_FEATHER_GEOM} material={CHICKEN_TAIL_DARK_MAT} />
            <mesh position={[0.032, 0.33, -0.16]} rotation={[-0.78, 0, -0.18]} scale={[0.85, 0.9, 0.85]} geometry={CHICKEN_TAIL_FEATHER_GEOM} material={CHICKEN_TAIL_DARK_MAT} />
          </>
        )}
        {kind === 'hen' && (
          <>
            <mesh position={[0, 0.20, 0]} scale={[0.98, 0.9, 1.2]} geometry={CHICKEN_BODY_GEOM} material={CHICKEN_HEN_BODY_MAT} />
            <mesh position={[-0.11, 0.205, -0.01]} scale={[0.4, 0.68, 1.05]} geometry={CHICKEN_WING_GEOM} material={CHICKEN_HEN_WING_MAT} />
            <mesh position={[0.11, 0.205, -0.01]} scale={[0.4, 0.68, 1.05]} geometry={CHICKEN_WING_GEOM} material={CHICKEN_HEN_WING_MAT} />
            <mesh position={[0, 0.29, 0.105]} rotation={[0.45, 0, 0]} scale={[0.9, 0.8, 0.9]} geometry={CHICKEN_NECK_GEOM} material={CHICKEN_HEN_BODY_MAT} />
            <mesh position={[0, 0.355, 0.135]} scale={[0.92, 0.92, 0.92]} geometry={CHICKEN_HEAD_GEOM} material={CHICKEN_HEN_BODY_MAT} />
            <mesh position={[0, 0.405, 0.14]} scale={[0.7, 0.55, 0.7]} geometry={CHICKEN_COMB_GEOM} material={CHICKEN_COMB_RED_MAT} />
            <mesh position={[0, 0.345, 0.205]} rotation={[Math.PI / 2, 0, 0]} scale={[0.85, 0.85, 0.85]} geometry={CHICKEN_BEAK_GEOM} material={CHICKEN_BEAK_LEG_MAT} />
            <mesh position={[-0.044, 0.365, 0.17]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_EYE_MAT} />
            <mesh position={[0.044, 0.365, 0.17]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_EYE_MAT} />
            <mesh position={[0, 0.285, -0.155]} rotation={[-0.95, 0, 0]} scale={[0.9, 0.6, 0.9]} geometry={CHICKEN_TAIL_FEATHER_GEOM} material={CHICKEN_HEN_WING_MAT} />
          </>
        )}
        {kind === 'chick' && (
          <>
            <mesh position={[0, 0.085, 0]} scale={[1, 0.95, 1.1]} geometry={CHICKEN_CHICK_BODY_GEOM} material={CHICKEN_CHICK_MAT} />
            <mesh position={[0, 0.145, 0.042]} geometry={CHICKEN_CHICK_HEAD_GEOM} material={CHICKEN_CHICK_MAT} />
            <mesh position={[0, 0.142, 0.095]} rotation={[Math.PI / 2, 0, 0]} scale={[0.55, 0.55, 0.55]} geometry={CHICKEN_BEAK_GEOM} material={CHICKEN_BEAK_LEG_MAT} />
            <mesh position={[-0.025, 0.155, 0.072]} scale={[0.7, 0.7, 0.7]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_EYE_MAT} />
            <mesh position={[0.025, 0.155, 0.072]} scale={[0.7, 0.7, 0.7]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_EYE_MAT} />
          </>
        )}
      </group>
    </group>
  );
});

/** Sculpted animated Vietnamese countryside chicken flock (gà trống + gà mái + gà con mổ thóc) */
const VillageChickenFlock: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  seed?: number;
}> = React.memo(({ position, rotationY = 0, seed = 0 }) => {
  const walkGroupRef = useRef<THREE.Group>(null);
  const roosterRef = useRef<THREE.Group>(null);
  const henRef = useRef<THREE.Group>(null);
  const chick1Ref = useRef<THREE.Group>(null);
  const chick2Ref = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + seed * 1.7;
    if (walkGroupRef.current) {
      // Walk gently in an open circle/oval on the village yard facing travel direction
      const speed = 0.28 + (seed % 3) * 0.05;
      const angle = t * speed;
      const rx = 1.05;
      const rz = 0.72;
      const x = Math.cos(angle) * rx;
      const z = Math.sin(angle) * rz;
      const dx = -Math.sin(angle) * rx;
      const dz = Math.cos(angle) * rz;
      walkGroupRef.current.position.set(x, 0, z);
      walkGroupRef.current.rotation.y = Math.atan2(dx, dz);
    }
    if (roosterRef.current) {
      // Rooster strides proudly with gentle head-bob & occasional peck
      const peck = Math.max(0, Math.sin(t * 2.1) - 0.72) * 2.4;
      roosterRef.current.rotation.x = peck * 0.55;
      roosterRef.current.position.y = Math.abs(Math.sin(t * 4.5)) * 0.016;
    }
    if (henRef.current) {
      const peck = Math.max(0, Math.sin(t * 3.2 + 1.1) - 0.45) * 1.4;
      henRef.current.rotation.x = peck * 0.65;
      henRef.current.position.y = Math.abs(Math.sin(t * 5.0 + 0.8)) * 0.012;
    }
    if (chick1Ref.current) {
      chick1Ref.current.position.y = Math.abs(Math.sin(t * 6.2 + 0.4)) * 0.028;
      chick1Ref.current.rotation.x = Math.max(0, Math.sin(t * 4.2)) * 0.35;
    }
    if (chick2Ref.current) {
      chick2Ref.current.position.y = Math.abs(Math.sin(t * 6.6 + 1.8)) * 0.026;
      chick2Ref.current.rotation.x = Math.max(0, Math.sin(t * 3.8 + 1.2)) * 0.38;
    }
  });

  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={[1.18, 1.18, 1.18]}>
      <group ref={walkGroupRef}>
        {/* Gà trống (Rooster) */}
      <group position={[0, 0, 0]} rotation={[0, 0.35, 0]}>
        {/* Legs & feet */}
        {[-0.048, 0.048].map((lx, i) => (
          <group key={i} position={[lx, 0, 0]}>
            <mesh position={[0, 0.08, 0]} geometry={CHICKEN_LEG_GEOM} material={CHICKEN_BEAK_LEG_MAT} />
            <mesh position={[0, 0.007, 0.02]} geometry={CHICKEN_FOOT_GEOM} material={CHICKEN_BEAK_LEG_MAT} />
          </group>
        ))}
        <group ref={roosterRef}>
          {/* Plump reddish-brown body */}
          <mesh position={[0, 0.22, 0]} scale={[0.92, 0.88, 1.24]} geometry={CHICKEN_BODY_GEOM} material={CHICKEN_ROOSTER_BODY_MAT} />
          {/* Tucked wings */}
          <mesh position={[-0.115, 0.225, -0.01]} scale={[0.42, 0.72, 1.15]} geometry={CHICKEN_WING_GEOM} material={CHICKEN_ROOSTER_NECK_MAT} />
          <mesh position={[0.115, 0.225, -0.01]} scale={[0.42, 0.72, 1.15]} geometry={CHICKEN_WING_GEOM} material={CHICKEN_ROOSTER_NECK_MAT} />
          {/* Golden neck hackles & head */}
          <mesh position={[0, 0.32, 0.11]} rotation={[0.35, 0, 0]} geometry={CHICKEN_NECK_GEOM} material={CHICKEN_ROOSTER_NECK_MAT} />
          <mesh position={[0, 0.40, 0.145]} geometry={CHICKEN_HEAD_GEOM} material={CHICKEN_ROOSTER_NECK_MAT} />
          {/* Red comb (mào gà) & wattle (yếm gà) */}
          <mesh position={[0, 0.465, 0.145]} geometry={CHICKEN_COMB_GEOM} material={CHICKEN_COMB_RED_MAT} />
          <mesh position={[0, 0.348, 0.195]} scale={[0.55, 0.68, 0.5]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_COMB_RED_MAT} />
          {/* Yellow beak & eyes */}
          <mesh position={[0, 0.39, 0.225]} rotation={[Math.PI / 2, 0, 0]} geometry={CHICKEN_BEAK_GEOM} material={CHICKEN_BEAK_LEG_MAT} />
          <mesh position={[-0.048, 0.415, 0.18]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_EYE_MAT} />
          <mesh position={[0.048, 0.415, 0.18]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_EYE_MAT} />
          {/* Curved dark-green iridescent rooster tail plume */}
          <mesh position={[0, 0.34, -0.17]} rotation={[-0.55, 0, 0]} geometry={CHICKEN_TAIL_FEATHER_GEOM} material={CHICKEN_TAIL_DARK_MAT} />
          <mesh position={[-0.032, 0.33, -0.16]} rotation={[-0.78, 0, 0.18]} scale={[0.85, 0.9, 0.85]} geometry={CHICKEN_TAIL_FEATHER_GEOM} material={CHICKEN_TAIL_DARK_MAT} />
          <mesh position={[0.032, 0.33, -0.16]} rotation={[-0.78, 0, -0.18]} scale={[0.85, 0.9, 0.85]} geometry={CHICKEN_TAIL_FEATHER_GEOM} material={CHICKEN_TAIL_DARK_MAT} />
        </group>
      </group>

      {/* Gà mái (Hen) */}
      <group position={[0.56, 0, 0.22]} rotation={[0, -0.85, 0]} scale={[0.86, 0.86, 0.86]}>
        {[-0.044, 0.044].map((lx, i) => (
          <group key={i} position={[lx, 0, 0]}>
            <mesh position={[0, 0.075, 0]} geometry={CHICKEN_LEG_GEOM} material={CHICKEN_BEAK_LEG_MAT} />
            <mesh position={[0, 0.007, 0.02]} geometry={CHICKEN_FOOT_GEOM} material={CHICKEN_BEAK_LEG_MAT} />
          </group>
        ))}
        <group ref={henRef}>
          <mesh position={[0, 0.20, 0]} scale={[0.98, 0.9, 1.2]} geometry={CHICKEN_BODY_GEOM} material={CHICKEN_HEN_BODY_MAT} />
          <mesh position={[-0.11, 0.205, -0.01]} scale={[0.4, 0.68, 1.05]} geometry={CHICKEN_WING_GEOM} material={CHICKEN_HEN_WING_MAT} />
          <mesh position={[0.11, 0.205, -0.01]} scale={[0.4, 0.68, 1.05]} geometry={CHICKEN_WING_GEOM} material={CHICKEN_HEN_WING_MAT} />
          <mesh position={[0, 0.29, 0.105]} rotation={[0.45, 0, 0]} scale={[0.9, 0.8, 0.9]} geometry={CHICKEN_NECK_GEOM} material={CHICKEN_HEN_BODY_MAT} />
          <mesh position={[0, 0.355, 0.135]} scale={[0.92, 0.92, 0.92]} geometry={CHICKEN_HEAD_GEOM} material={CHICKEN_HEN_BODY_MAT} />
          <mesh position={[0, 0.405, 0.14]} scale={[0.7, 0.55, 0.7]} geometry={CHICKEN_COMB_GEOM} material={CHICKEN_COMB_RED_MAT} />
          <mesh position={[0, 0.345, 0.205]} rotation={[Math.PI / 2, 0, 0]} scale={[0.85, 0.85, 0.85]} geometry={CHICKEN_BEAK_GEOM} material={CHICKEN_BEAK_LEG_MAT} />
          <mesh position={[-0.044, 0.365, 0.17]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_EYE_MAT} />
          <mesh position={[0.044, 0.365, 0.17]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_EYE_MAT} />
          <mesh position={[0, 0.285, -0.155]} rotation={[-0.95, 0, 0]} scale={[0.9, 0.6, 0.9]} geometry={CHICKEN_TAIL_FEATHER_GEOM} material={CHICKEN_HEN_WING_MAT} />
        </group>
      </group>

      {/* 2 gà con vàng (Fluffy Chicks) */}
      <group ref={chick1Ref} position={[0.32, 0, 0.50]} rotation={[0, 0.6, 0]}>
        <mesh position={[0, 0.085, 0]} scale={[1, 0.95, 1.1]} geometry={CHICKEN_CHICK_BODY_GEOM} material={CHICKEN_CHICK_MAT} />
        <mesh position={[0, 0.145, 0.042]} geometry={CHICKEN_CHICK_HEAD_GEOM} material={CHICKEN_CHICK_MAT} />
        <mesh position={[0, 0.142, 0.095]} rotation={[Math.PI / 2, 0, 0]} scale={[0.55, 0.55, 0.55]} geometry={CHICKEN_BEAK_GEOM} material={CHICKEN_BEAK_LEG_MAT} />
        <mesh position={[-0.025, 0.155, 0.072]} scale={[0.7, 0.7, 0.7]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_EYE_MAT} />
        <mesh position={[0.025, 0.155, 0.072]} scale={[0.7, 0.7, 0.7]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_EYE_MAT} />
      </group>
      <group ref={chick2Ref} position={[0.78, 0, 0.52]} rotation={[0, -0.9, 0]}>
        <mesh position={[0, 0.085, 0]} scale={[1, 0.95, 1.1]} geometry={CHICKEN_CHICK_BODY_GEOM} material={CHICKEN_CHICK_MAT} />
        <mesh position={[0, 0.145, 0.042]} geometry={CHICKEN_CHICK_HEAD_GEOM} material={CHICKEN_CHICK_MAT} />
        <mesh position={[0, 0.142, 0.095]} rotation={[Math.PI / 2, 0, 0]} scale={[0.55, 0.55, 0.55]} geometry={CHICKEN_BEAK_GEOM} material={CHICKEN_BEAK_LEG_MAT} />
        <mesh position={[-0.025, 0.155, 0.072]} scale={[0.7, 0.7, 0.7]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_EYE_MAT} />
        <mesh position={[0.025, 0.155, 0.072]} scale={[0.7, 0.7, 0.7]} geometry={CHICKEN_EYE_GEOM} material={CHICKEN_EYE_MAT} />
      </group>
      </group>
    </group>
  );
});

/** Cluster of glazed Vietnamese terracotta clay jars (chum / vại sành) with rims, water & wooden lid */
const VillageClayJars: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = React.memo(({ position, rotationY = 0 }) => (
  <group position={position} rotation={[0, rotationY, 0]}>
    {[
      [0, 0, 1.05, true],
      [0.72, 0.26, 0.82, false],
      [-0.56, 0.48, 0.68, false],
    ].map(([jx, jz, sc, hasLid], i) => (
      <group key={i} position={[jx as number, 0, jz as number]} scale={[sc as number, sc as number, sc as number]}>
        {/* Flat base ring */}
        <mesh position={[0, 0.04, 0]} material={CLAY_JAR_MAT}>
          <cylinderGeometry args={[0.26, 0.28, 0.08, 12]} />
        </mesh>
        {/* Rounded ceramic belly */}
        <mesh position={[0, 0.46, 0]} material={CLAY_JAR_MAT} scale={[1, 1.16, 1]}>
          <sphereGeometry args={[0.39, 14, 10]} />
        </mesh>
        {/* Decorative shoulder ridge */}
        <mesh position={[0, 0.72, 0]} rotation={[Math.PI / 2, 0, 0]} material={CLAY_JAR_MAT}>
          <torusGeometry args={[0.28, 0.028, 6, 14]} />
        </mesh>
        {/* Narrow neck + flared rolled rim */}
        <mesh position={[0, 0.88, 0]} material={CLAY_JAR_MAT}>
          <cylinderGeometry args={[0.22, 0.18, 0.16, 12]} />
        </mesh>
        <mesh position={[0, 0.96, 0]} rotation={[Math.PI / 2, 0, 0]} material={CLAY_JAR_MAT}>
          <torusGeometry args={[0.22, 0.032, 6, 14]} />
        </mesh>
        {hasLid ? (
          /* Rustic round wooden lid with knob */
          <group position={[0, 0.99, 0]}>
            <mesh material={TRUNK_MAT}>
              <cylinderGeometry args={[0.25, 0.25, 0.04, 12]} />
            </mesh>
            <mesh position={[0, 0.05, 0]} material={HOI_AN_WOOD_MAT}>
              <boxGeometry args={[0.14, 0.06, 0.05]} />
            </mesh>
          </group>
        ) : (
          /* Rainwater surface glistening inside open jar */
          <mesh position={[0, 0.92, 0]} rotation={[-Math.PI / 2, 0, 0]} material={LOTUS_POND_MAT}>
            <circleGeometry args={[0.19, 12]} />
          </mesh>
        )}
      </group>
    ))}
  </group>
));

/** Rustic bamboo & thatch resting gazebo (chòi nghỉ mái lá) with corner braces, railing & tea set */
const VillageThatchedGazebo: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = React.memo(({ position, rotationY = 0 }) => (
  <group position={position} rotation={[0, rotationY, 0]}>
    {/* Stepped earthen & brick base platform */}
    <mesh position={[0, 0.07, 0]} material={BRICK_MAT}>
      <boxGeometry args={[4.15, 0.14, 4.15]} />
    </mesh>
    <mesh position={[0, 0.16, 0]} material={MOUND_SOIL_MAT}>
      <boxGeometry args={[3.78, 0.08, 3.78]} />
    </mesh>
    {/* 4 bamboo corner posts + stone post bases */}
    {[
      [-1.55, -1.55],
      [1.55, -1.55],
      [-1.55, 1.55],
      [1.55, 1.55],
    ].map(([px, pz], i) => (
      <group key={i} position={[px, 0, pz]}>
        <mesh position={[0, 0.24, 0]} material={STONE_PEBBLE_MAT}>
          <cylinderGeometry args={[0.14, 0.17, 0.16, 8]} />
        </mesh>
        <mesh position={[0, 1.48, 0]} material={BAMBOO_FENCE_MAT}>
          <cylinderGeometry args={[0.08, 0.095, 2.55, 8]} />
        </mesh>
      </group>
    ))}
    {/* Top horizontal tie beams */}
    <mesh position={[0, 2.68, -1.55]} material={BAMBOO_FENCE_MAT}>
      <boxGeometry args={[3.35, 0.11, 0.11]} />
    </mesh>
    <mesh position={[0, 2.68, 1.55]} material={BAMBOO_FENCE_MAT}>
      <boxGeometry args={[3.35, 0.11, 0.11]} />
    </mesh>
    <mesh position={[-1.55, 2.68, 0]} material={BAMBOO_FENCE_MAT}>
      <boxGeometry args={[0.11, 0.11, 3.35]} />
    </mesh>
    <mesh position={[1.55, 2.68, 0]} material={BAMBOO_FENCE_MAT}>
      <boxGeometry args={[0.11, 0.11, 3.35]} />
    </mesh>
    {/* Low bamboo railing on back & two sides (front +Z left open for entry) */}
    <mesh position={[0, 0.85, -1.55]} material={BAMBOO_FENCE_MAT}>
      <boxGeometry args={[3.1, 0.07, 0.07]} />
    </mesh>
    <mesh position={[-1.55, 0.85, 0]} material={BAMBOO_FENCE_MAT}>
      <boxGeometry args={[0.07, 0.07, 3.1]} />
    </mesh>
    <mesh position={[1.55, 0.85, 0]} material={BAMBOO_FENCE_MAT}>
      <boxGeometry args={[0.07, 0.07, 3.1]} />
    </mesh>
    {[-0.8, 0, 0.8].map((o, i) => (
      <React.Fragment key={`bal-${i}`}>
        <mesh position={[o, 0.52, -1.55]} material={BAMBOO_FENCE_MAT}>
          <cylinderGeometry args={[0.035, 0.035, 0.64, 6]} />
        </mesh>
        <mesh position={[-1.55, 0.52, o]} material={BAMBOO_FENCE_MAT}>
          <cylinderGeometry args={[0.035, 0.035, 0.64, 6]} />
        </mesh>
        <mesh position={[1.55, 0.52, o]} material={BAMBOO_FENCE_MAT}>
          <cylinderGeometry args={[0.035, 0.035, 0.64, 6]} />
        </mesh>
      </React.Fragment>
    ))}
    {/* Two-tiered overhanging thatch roof + ridge finial */}
    <mesh position={[0, 3.18, 0]} rotation={[0, Math.PI / 4, 0]} material={THATCH_ROOF_MAT}>
      <coneGeometry args={[3.45, 1.12, 4]} />
    </mesh>
    <mesh position={[0, 3.74, 0]} rotation={[0, Math.PI / 4, 0]} material={HAYSTACK_MAT}>
      <coneGeometry args={[2.15, 0.96, 4]} />
    </mesh>
    <mesh position={[0, 4.28, 0]} material={BAMBOO_FENCE_MAT}>
      <cylinderGeometry args={[0.06, 0.12, 0.28, 8]} />
    </mesh>
    {/* Rustic wooden tea table + 2 benches + ceramic teapot & cups */}
    <mesh position={[0, 0.78, 0]} material={HOI_AN_WOOD_MAT}>
      <boxGeometry args={[1.22, 0.08, 0.78]} />
    </mesh>
    {[
      [-0.48, -0.28],
      [0.48, -0.28],
      [-0.48, 0.28],
      [0.48, 0.28],
    ].map(([lx, lz], i) => (
      <mesh key={`tl-${i}`} position={[lx, 0.48, lz]} material={HOI_AN_WOOD_MAT}>
        <boxGeometry args={[0.08, 0.56, 0.08]} />
      </mesh>
    ))}
    {/* Teapot & 2 tiny teacups on table */}
    <mesh position={[-0.12, 0.9, 0]} material={CERAMIC_TEAPOT_MAT}>
      <sphereGeometry args={[0.1, 8, 6]} />
    </mesh>
    <mesh position={[0.16, 0.86, 0.1]} material={WILDFLOWER_WHITE_MAT}>
      <cylinderGeometry args={[0.045, 0.038, 0.07, 8]} />
    </mesh>
    <mesh position={[0.24, 0.86, -0.1]} material={WILDFLOWER_WHITE_MAT}>
      <cylinderGeometry args={[0.045, 0.038, 0.07, 8]} />
    </mesh>
    {/* Two rustic benches */}
    {[-0.86, 0.86].map((bz, bi) => (
      <group key={`bn-${bi}`} position={[0, 0, bz]}>
        <mesh position={[0, 0.52, 0]} material={TRUNK_MAT}>
          <boxGeometry args={[1.48, 0.09, 0.38]} />
        </mesh>
        <mesh position={[-0.55, 0.34, 0]} material={HOI_AN_WOOD_MAT}>
          <boxGeometry args={[0.1, 0.34, 0.3]} />
        </mesh>
        <mesh position={[0.55, 0.34, 0]} material={HOI_AN_WOOD_MAT}>
          <boxGeometry args={[0.1, 0.34, 0.3]} />
        </mesh>
      </group>
    ))}
  </group>
));

/** Classic Vietnamese 3-bay red-tiled rural house (nhà 3 gian mái ngói đỏ) with ridge beam, stairs & Hoành phi plaque */
const VillageThreeBayHouse: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  wallIndex?: number;
}> = React.memo(({ position, rotationY = 0, wallIndex = 0 }) => {
  const wallMat = VILLAGE_WALL_MATS[wallIndex % VILLAGE_WALL_MATS.length];
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Raised terracotta brick veranda plinth + 2 front entrance steps */}
      <mesh position={[0, 0.24, 0.65]} material={BRICK_MAT}>
        <boxGeometry args={[9.8, 0.48, 6.8]} />
      </mesh>
      <mesh position={[0, 0.14, 4.28]} material={BRICK_MAT}>
        <boxGeometry args={[2.8, 0.28, 0.55]} />
      </mesh>
      <mesh position={[0, 0.06, 4.72]} material={BRICK_MAT}>
        <boxGeometry args={[3.1, 0.12, 0.45]} />
      </mesh>
      {/* Main lime-washed 3-bay house body + lower terracotta wall trim */}
      <mesh position={[0, 2.02, 0]} material={wallMat}>
        <boxGeometry args={[8.8, 3.15, 4.8]} />
      </mesh>
      <mesh position={[0, 0.68, 0]} material={BRICK_MAT}>
        <boxGeometry args={[8.88, 0.42, 4.88]} />
      </mesh>
      {/* Center wooden double door with frame & golden Hoành phi plaque above */}
      <mesh position={[0, 1.62, 2.42]} material={HOI_AN_WOOD_MAT}>
        <boxGeometry args={[2.12, 2.28, 0.1]} />
      </mesh>
      <mesh position={[0, 1.62, 2.48]} material={TRUNK_MAT}>
        <boxGeometry args={[1.84, 2.04, 0.06]} />
      </mesh>
      <mesh position={[0, 1.62, 2.52]} material={HOI_AN_WOOD_MAT}>
        <boxGeometry args={[0.07, 2.04, 0.04]} />
      </mesh>
      {/* Red-and-gold traditional plaque above front doorway */}
      <mesh position={[0, 2.98, 2.48]} material={TILE_ROOF_MAT}>
        <boxGeometry args={[1.95, 0.44, 0.08]} />
      </mesh>
      <mesh position={[0, 2.98, 2.53]} material={HOI_AN_GOLD_MAT}>
        <boxGeometry args={[1.65, 0.24, 0.04]} />
      </mesh>
      {/* Left & Right shuttered wooden windows with sills & frames */}
      {[-2.85, 2.85].map((wx, wi) => (
        <group key={`win-${wi}`} position={[wx, 1.82, 2.43]}>
          <mesh material={HOI_AN_WOOD_MAT}>
            <boxGeometry args={[1.48, 1.48, 0.1]} />
          </mesh>
          <mesh position={[0, 0, 0.05]} material={TRUNK_MAT}>
            <boxGeometry args={[1.24, 1.24, 0.06]} />
          </mesh>
          <mesh position={[0, 0, 0.09]} material={HOI_AN_WOOD_MAT}>
            <boxGeometry args={[0.06, 1.24, 0.04]} />
          </mesh>
          <mesh position={[0, 0, 0.09]} material={HOI_AN_WOOD_MAT}>
            <boxGeometry args={[1.24, 0.06, 0.04]} />
          </mesh>
          <mesh position={[0, -0.78, 0.08]} material={BRICK_MAT}>
            <boxGeometry args={[1.64, 0.12, 0.22]} />
          </mesh>
        </group>
      ))}
      {/* 4 front veranda wooden columns with stone plinths & top crossbeam */}
      {[-4.0, -1.45, 1.45, 4.0].map((cx, i) => (
        <group key={i} position={[cx, 0, 3.55]}>
          <mesh position={[0, 0.56, 0]} material={STONE_PEBBLE_MAT}>
            <boxGeometry args={[0.36, 0.22, 0.36]} />
          </mesh>
          <mesh position={[0, 2.02, 0]} material={TRUNK_MAT}>
            <cylinderGeometry args={[0.12, 0.145, 2.75, 10]} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 3.38, 3.55]} material={HOI_AN_WOOD_MAT}>
        <boxGeometry args={[8.5, 0.18, 0.2]} />
      </mesh>
      {/* Textured overhanging red-tile roof + dark terracotta ridge beam & end finials */}
      <mesh
        position={[0, 4.62, 0.52]}
        rotation={[0, Math.PI / 4, 0]}
        scale={[1.42, 1, 1.06]}
        material={VILLAGE_TILE_ROOF_MAT}
      >
        <coneGeometry args={[5.75, 2.48, 4]} />
      </mesh>
      <mesh position={[0, 5.84, 0.52]} material={BRICK_MAT}>
        <boxGeometry args={[5.6, 0.22, 0.26]} />
      </mesh>
      <mesh position={[-2.82, 5.96, 0.52]} material={HOI_AN_GOLD_MAT}>
        <boxGeometry args={[0.24, 0.34, 0.26]} />
      </mesh>
      <mesh position={[2.82, 5.96, 0.52]} material={HOI_AN_GOLD_MAT}>
        <boxGeometry args={[0.24, 0.34, 0.26]} />
      </mesh>
    </group>
  );
});

/** Detailed Village Lotus Pond: stone-edged bank, realistic multi-petal lotus blooms, buds & lush reed clumps */
const VillageLotusPond: React.FC<{
  position: [number, number, number];
  radius?: number;
}> = React.memo(({ position, radius = 7.2 }) => (
  <group position={position}>
    {/* Soft earthen bank ring */}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]} material={RICE_BUND_MAT}>
      <ringGeometry args={[radius - 0.18, radius + 1.18, 36]} />
    </mesh>
    {/* Pond water surface + subtle inner shoreline ring */}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]} material={LOTUS_POND_MAT}>
      <circleGeometry args={[radius, 36]} />
    </mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.028, 0]}>
      <ringGeometry args={[radius - 0.55, radius - 0.02, 36]} />
      <meshStandardMaterial color="#0e7490" roughness={0.25} transparent opacity={0.45} />
    </mesh>

    {/* Smooth river stones scattered along the bank */}
    {[0.15, 0.9, 1.85, 2.25, 3.15, 3.55, 4.45, 5.55, 5.95].map((ang, si) => {
      const dist = radius + 0.25 + (si % 3) * 0.28;
      const sx = 0.24 + (si % 3) * 0.11;
      return (
        <mesh
          key={`stone-${si}`}
          position={[Math.cos(ang) * dist, 0.07, Math.sin(ang) * dist]}
          rotation={[0, ang, 0]}
          scale={[sx * 1.4, sx * 0.65, sx * 1.05]}
        >
          <sphereGeometry args={[1, 8, 6]} />
          <meshStandardMaterial color={si % 2 === 0 ? '#78716c' : '#9ca3af'} roughness={0.9} />
        </mesh>
      );
    })}

    {/* Natural lotus pads + multi-petal lotus flowers & closed buds */}
    {[
      [-2.2, -1.6],
      [1.9, 2.2],
      [-1.3, 2.9],
      [2.8, -2.1],
      [0.4, -3.2],
      [-3.1, 0.8],
      [3.3, 0.6],
      [-0.4, 0.4],
      [1.1, -0.9],
      [-1.9, -3.1],
      [2.4, 0.3],
    ].map(([lx, lz], i) => {
      const padR = 0.64 + (i % 3) * 0.15;
      const isFlower = i % 2 === 0 && i < 9;
      const isBud = i === 1 || i === 5 || i === 9;
      return (
        <group key={i} position={[lx, 0.055, lz]} rotation={[0, i * 1.18, 0]}>
          {/* V-notched lotus pad with subtle darker rim */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} material={LOTUS_LEAF_MAT}>
            <circleGeometry args={[padR, 18, 0, Math.PI * 1.84]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
            <circleGeometry args={[0.06, 8]} />
            <meshStandardMaterial color="#14532d" roughness={0.8} />
          </mesh>

          {/* Realistic 2-tier multi-petal lotus bloom */}
          {isFlower && (
            <group position={[0.14, 0.02, 0.08]}>
              {/* Stem */}
              <mesh position={[0, 0.08, 0]} material={REED_STALK_MAT}>
                <cylinderGeometry args={[0.018, 0.024, 0.18, 6]} />
              </mesh>
              <group position={[0, 0.17, 0]}>
                {/* Outer ring: 6 wide open pink petals */}
                {[0, 1, 2, 3, 4, 5].map((p) => {
                  const a = (p / 6) * Math.PI * 2;
                  return (
                    <group key={`op-${p}`} rotation={[0, a, 0]}>
                      <mesh
                        position={[0, 0.05, 0.17]}
                        rotation={[0.92, 0, 0]}
                        scale={[0.095, 0.19, 0.022]}
                      >
                        <sphereGeometry args={[1, 7, 6]} />
                        <meshStandardMaterial color="#f472b6" roughness={0.55} />
                      </mesh>
                    </group>
                  );
                })}
                {/* Inner ring: 6 cupped pale-pink petals */}
                {[0, 1, 2, 3, 4, 5].map((p) => {
                  const a = (p / 6) * Math.PI * 2 + Math.PI / 6;
                  return (
                    <group key={`ip-${p}`} rotation={[0, a, 0]}>
                      <mesh
                        position={[0, 0.09, 0.105]}
                        rotation={[0.52, 0, 0]}
                        scale={[0.072, 0.155, 0.02]}
                      >
                        <sphereGeometry args={[1, 7, 6]} />
                        <meshStandardMaterial color="#fbcfe8" roughness={0.5} />
                      </mesh>
                    </group>
                  );
                })}
                {/* Flat golden seed pod center */}
                <mesh position={[0, 0.075, 0]} material={LOTUS_CENTER_MAT}>
                  <cylinderGeometry args={[0.085, 0.055, 0.07, 10]} />
                </mesh>
              </group>
            </group>
          )}

          {/* Closed lotus bud */}
          {isBud && (
            <group position={[-0.18, 0.02, -0.14]} rotation={[0.12, i, -0.08]}>
              <mesh position={[0, 0.14, 0]} material={REED_STALK_MAT}>
                <cylinderGeometry args={[0.015, 0.02, 0.28, 6]} />
              </mesh>
              <mesh position={[0, 0.30, 0]} scale={[0.085, 0.16, 0.085]}>
                <sphereGeometry args={[1, 8, 7]} />
                <meshStandardMaterial color="#ec4899" roughness={0.5} />
              </mesh>
            </group>
          )}
        </group>
      );
    })}

    {/* Lush lakeside reeds, curved grass blades & soft cattails */}
    {[0.4, 1.35, 2.6, 3.9, 5.1].map((ang, ri) => {
      const rx = Math.cos(ang) * (radius + 0.15);
      const rz = Math.sin(ang) * (radius + 0.15);
      return (
        <group key={`reed-${ri}`} position={[rx, 0, rz]} rotation={[0, ang, 0]}>
          {[
            [0, 0, 1.48, 0.09, true],
            [0.24, 0.18, 1.28, -0.14, true],
            [-0.22, 0.22, 1.34, 0.16, false],
            [0.14, -0.22, 1.05, -0.22, false],
            [-0.3, -0.1, 0.92, 0.24, false],
          ].map(([ox, oz, h, tilt, hasHead], si) => (
            <group
              key={si}
              position={[ox as number, 0, oz as number]}
              rotation={[tilt as number, si * 0.7, (tilt as number) * 0.8]}
            >
              <mesh position={[0, (h as number) * 0.5, 0]} material={REED_STALK_MAT}>
                <cylinderGeometry args={[0.02, 0.032, h as number, 6]} />
              </mesh>
              {/* Side grass blade */}
              <mesh
                position={[0.09, (h as number) * 0.35, 0]}
                rotation={[0, 0, -0.45]}
                scale={[0.03, (h as number) * 0.42, 0.008]}
                material={LOTUS_LEAF_MAT}
              >
                <sphereGeometry args={[1, 5, 4]} />
              </mesh>
              {hasHead && (
                <mesh position={[0, (h as number) * 0.86, 0]} material={REED_HEAD_MAT}>
                  <capsuleGeometry args={[0.048, 0.22, 5, 7]} />
                </mesh>
              )}
            </group>
          ))}
        </group>
      );
    })}
  </group>
));

export const ExhibitionEnvironmentLayer: React.FC<{
  world: V28ExhibitionVersionDetail;
  playerX?: number;
  playerZ?: number;
  isOverview?: boolean;
  lowDetail?: boolean;
}> = React.memo(
  ({ world, playerX = 0, playerZ = 0, isOverview = false, lowDetail = false }) => {
    const theme = world.environmentTheme || 'indoor_hall';
    if (theme === 'indoor_hall') return null;

    const halfW = world.hallWidth / 2;
    const halfD = world.hallDepth / 2;
    const detailScale = lowDetail ? 0.65 : 1;
    const isNearPlayer = (x: number, z: number, maxDist = 52) =>
      isOverview || Math.hypot(x - playerX, z - playerZ) <= maxDist * detailScale;

    if (theme === 'nguyen_hue_street') {
      const buildingCountPerSide = Math.min(8, Math.max(5, Math.ceil(world.hallDepth / 22)));
      const propCountPerSide = Math.min(8, Math.max(5, Math.ceil(world.hallDepth / 22)));
      const nhAveMinX = world.centralAvenueBounds?.minX ?? -7;
      const nhAveMaxX = world.centralAvenueBounds?.maxX ?? 7;
      const nhAveEdgeX = Math.max(4.5, (nhAveMaxX - nhAveMinX) / 2) + 0.9;
      const nhAveMinZ = (world.centralAvenueBounds?.minZ ?? -halfD) + 10;
      const nhAveMaxZ = (world.centralAvenueBounds?.maxZ ?? halfD) - 10;
      const nhArchZ = world.welcomeAreaBounds?.minZ ?? nhAveMaxZ;
      const nhAvenueZs: number[] = [];
      for (let zPos = nhAveMinZ; zPos <= nhAveMaxZ; zPos += 16) {
        if (Math.abs(zPos - nhArchZ) < 5.5) continue;
        nhAvenueZs.push(zPos);
      }
      return (
        <group name="EnvNguyenHueStreet">
          <MorningClouds spreadX={world.hallWidth} spreadZ={world.hallDepth} />
          {/* Urban Street Trees planted directly in ground tree pits (no pot) lining the Central Main Avenue */}
          {!lowDetail &&
            nhAvenueZs.map((zPos, idx) => {
              const renderPlantedTree = (xPos: number, rotY: number, h: number) => (
                <group position={[xPos, 0, zPos]}>
                  {/* Square urban stone curb & dark soil tree pit */}
                  <mesh position={[0, 0.03, 0]} material={LAMP_POLE_MAT}>
                    <boxGeometry args={[1.32, 0.06, 1.32]} />
                  </mesh>
                  <mesh position={[0, 0.065, 0]} material={HOI_AN_WOOD_MAT}>
                    <boxGeometry args={[1.08, 0.02, 1.08]} />
                  </mesh>
                  {/* Sink pot proportionally below ground so the pot rim never pokes above the tree pit */}
                  <V27PlazaGlb
                    url="/models/env/tree-gian.glb"
                    position={[0, -h * 0.25, 0]}
                    rotation={[0, rotY, 0]}
                    targetHeight={h}
                    disableShadows
                  />
                </group>
              );
              return (
                <React.Fragment key={`nh-ave-tree-${idx}`}>
                  {isNearPlayer(-nhAveEdgeX, zPos, 64) &&
                    renderPlantedTree(-nhAveEdgeX, idx * 1.2 + 0.3, 6.4 + (idx % 3) * 0.4)}
                  {isNearPlayer(nhAveEdgeX, zPos, 64) &&
                    renderPlantedTree(nhAveEdgeX, idx * 1.7 + 1.1, 6.4 + ((idx + 1) % 3) * 0.4)}
                </React.Fragment>
              );
            })}
          {/* Hybrid LOD skyline: alternate real caooc.glb skyscrapers + pink-apartment.glb along Nguyen Hue (0 extra duplicate downloads) */}
          {Array.from({ length: buildingCountPerSide }).map((_, idx) => {
            const z = -halfD + 12 + idx * ((world.hallDepth - 24) / Math.max(1, buildingCountPerSide - 1));
            const useTowerL = idx % 2 === 1;
            const useTowerR = idx % 2 === 0;
            const hLeft = useTowerL ? 28 + ((idx * 5) % 8) : 18 + ((idx * 5) % 7);
            const hRight = useTowerR ? 29 + ((idx * 7) % 8) : 19 + ((idx * 7) % 7);
            const wMatL = CITY_WALL_MATS[idx % CITY_WALL_MATS.length];
            const wMatR = CITY_WALL_MATS[(idx + 1) % CITY_WALL_MATS.length];
            const saigonPalette = ['#cfd6de'];
            const tintL = saigonPalette[idx % saigonPalette.length];
            const tintR = saigonPalette[(idx + 2) % saigonPalette.length];
            const urlL = useTowerL
              ? '/models/env/nguyen_hue_stree/caooc.glb?v=2'
              : '/models/env/nguyen_hue_stree/pink-apartment.glb';
            const urlR = useTowerR
              ? '/models/env/nguyen_hue_stree/caooc.glb?v=2'
              : '/models/env/nguyen_hue_stree/pink-apartment.glb';
            // Keep full skyline visible on desktop; stream by distance only on low-detail weak devices
            const nearLeft = !lowDetail || isNearPlayer(-halfW - 14, z, 68);
            const nearRight = !lowDetail || isNearPlayer(halfW + 14, z, 68);
            return (
              <React.Fragment key={`bldg-${idx}`}>
                {nearLeft ? (
                  <V27PlazaGlb
                    url={urlL}
                    position={[-halfW - 14, 0, z]}
                    rotation={[0, Math.PI / 2, 0]}
                    targetHeight={hLeft}
                    disableShadows
                    tintMode="saigon_apartment"
                    tintColor={tintL}
                  />
                ) : (
                  <mesh position={[-halfW - 14, hLeft / 2, z]} material={wMatL}>
                    <boxGeometry args={[12, hLeft, 16]} />
                  </mesh>
                )}
                {nearRight ? (
                  <V27PlazaGlb
                    url={urlR}
                    position={[halfW + 14, 0, z]}
                    rotation={[0, -Math.PI / 2, 0]}
                    targetHeight={hRight}
                    disableShadows
                    tintMode="saigon_apartment"
                    tintColor={tintR}
                  />
                ) : (
                  <mesh position={[halfW + 14, hRight / 2, z]} material={wMatR}>
                    <boxGeometry args={[12, hRight, 16]} />
                  </mesh>
                )}
              </React.Fragment>
            );
          })}
          {/* Distance-streamed streetlamps, benches & planters lining both sidewalks */}
          {Array.from({ length: propCountPerSide }).map((_, idx) => {
            const z = -halfD + 12 + idx * ((world.hallDepth - 24) / Math.max(1, propCountPerSide - 1));
            return (
              <React.Fragment key={`prop-${idx}`}>
                {isNearPlayer(-halfW - 1.6, z, 52) && (
                  <>
                    <V27PlazaGlb
                      url="/models/env/nguyen_hue_stree/Street_Lamp.glb"
                      position={[-halfW - 1.6, 0, z]}
                      rotation={[0, Math.PI / 2, 0]}
                      targetHeight={5.4}
                      disableShadows
                    />
                    <V27PlazaGlb
                      url="/models/env/nguyen_hue_stree/bench.glb"
                      position={[-halfW - 2.2, 0, z + 4.5]}
                      rotation={[0, Math.PI / 2, 0]}
                      targetHeight={0.95}
                      disableShadows
                    />
                    {!lowDetail && isNearPlayer(-halfW - 2.2, z - 2.2, 38) && (
                      <V27PlazaGlb
                        url="/models/env/planter.glb"
                        position={[-halfW - 2.2, 0, z - 2.2]}
                        targetHeight={1.0}
                        disableShadows
                      />
                    )}
                  </>
                )}
                {isNearPlayer(halfW + 1.6, z, 52) && (
                  <>
                    <V27PlazaGlb
                      url="/models/env/nguyen_hue_stree/Street_Lamp.glb"
                      position={[halfW + 1.6, 0, z]}
                      rotation={[0, -Math.PI / 2, 0]}
                      targetHeight={5.4}
                      disableShadows
                    />
                    <V27PlazaGlb
                      url="/models/env/nguyen_hue_stree/bench.glb"
                      position={[halfW + 2.2, 0, z + 4.5]}
                      rotation={[0, -Math.PI / 2, 0]}
                      targetHeight={0.95}
                      disableShadows
                    />
                    {!lowDetail && isNearPlayer(halfW + 2.2, z - 2.2, 38) && (
                      <V27PlazaGlb
                        url="/models/env/planter.glb"
                        position={[halfW + 2.2, 0, z - 2.2]}
                        targetHeight={1.0}
                        disableShadows
                      />
                    )}
                  </>
                )}
              </React.Fragment>
            );
          })}
        </group>
      );
    }

    if (theme === 'nha_trang_beach') {
      const palmCount = Math.max(5, Math.floor(world.hallWidth / 14));
      return (
        <group name="EnvNhaTrangBeach">
          <MorningClouds spreadX={world.hallWidth} spreadZ={world.hallDepth} />
          {/* Golden Sandy Beach strip along the North, East & West edges */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, -halfD - 18]} material={SAND_MAT}>
            <planeGeometry args={[world.hallWidth + 160, 28]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[halfW + 18, -0.02, 0]} material={SAND_MAT}>
            <planeGeometry args={[28, world.hallDepth + 120]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-halfW - 18, -0.02, 0]} material={SAND_MAT}>
            <planeGeometry args={[28, world.hallDepth + 120]} />
          </mesh>
          {/* Sparkling Turquoise Ocean horizon (North, East & West) */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.08, -halfD - 88]} material={OCEAN_MAT}>
            <planeGeometry args={[world.hallWidth + 280, 120]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[halfW + 88, -0.08, 0]} material={OCEAN_MAT}>
            <planeGeometry args={[120, world.hallDepth + 240]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-halfW - 88, -0.08, 0]} material={OCEAN_MAT}>
            <planeGeometry args={[120, world.hallDepth + 240]} />
          </mesh>
          {/* Shoreline white sea foam */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, -halfD - 29]} material={FOAM_MAT}>
            <planeGeometry args={[world.hallWidth + 160, 2.2]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[halfW + 29, -0.01, 0]} material={FOAM_MAT}>
            <planeGeometry args={[2.2, world.hallDepth + 120]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-halfW - 29, -0.01, 0]} material={FOAM_MAT}>
            <planeGeometry args={[2.2, world.hallDepth + 120]} />
          </mesh>
          {/* Authentic 2-story 6-room beachfront Homestay complexes facing straight OUT toward the ocean */}
          <NhaTrangHomestay position={[-halfW - 14.5, 0, -halfD * 0.38]} rotationY={-Math.PI / 2} scale={1.08} />
          <NhaTrangHomestay position={[-halfW - 15.0, 0, halfD * 0.28]} rotationY={-Math.PI / 2} scale={0.98} />
          <NhaTrangHomestay position={[halfW + 14.5, 0, -halfD * 0.32]} rotationY={Math.PI / 2} scale={1.04} />
          <NhaTrangHomestay position={[halfW + 15.0, 0, halfD * 0.30]} rotationY={Math.PI / 2} scale={1.06} />
          <BeachSeagulls spreadX={world.hallWidth} zCenter={-halfD - 14} />

          {/* Lively Nha Trang beach props tucked neatly along the SIDE edges (keeping center road 100% open & clear) */}
          <BeachSurfboardRack position={[-6.4, 0, halfD * 0.36]} rotationY={Math.PI / 2 - 0.18} />
          <BeachSurfboardRack position={[6.4, 0, -halfD * 0.18]} rotationY={-Math.PI / 2 + 0.18} />
          <BeachLifebuoyPost position={[6.1, 0, halfD * 0.30]} rotationY={-Math.PI / 2} />
          <BeachLifebuoyPost position={[-6.1, 0, -halfD * 0.28]} rotationY={Math.PI / 2} />
          {!lowDetail && (
            <>
              <BeachUmbrellaSet position={[-6.8, 0, 2.5]} rotationY={0.45} variant={1} />
              <BeachUmbrellaSet position={[6.8, 0, halfD * 0.12]} rotationY={-0.45} variant={2} />
              {Array.from({ length: 14 }).map((_, ci) => {
                const startX = (Math.sin(ci * 2.3) * 0.72) * halfW;
                const startZ = (Math.cos(ci * 1.7) * 0.68) * halfD;
                return (
                  <RoamingBeachCrab
                    key={`free-crab-${ci}`}
                    homeX={startX}
                    homeZ={startZ}
                    roamHalfW={halfW + 6}
                    roamHalfD={halfD + 2}
                    playerX={playerX}
                    playerZ={playerZ}
                    seed={ci + 1}
                  />
                );
              })}
            </>
          )}

          {/* Coconut Palms & Sailboats along the coastal promenade */}
          {Array.from({ length: palmCount }).map((_, idx) => {
            const x = -halfW + 6 + idx * ((world.hallWidth - 12) / Math.max(1, palmCount - 1));
            if (lowDetail) {
              return <CoconutPalm key={`north-${idx}`} position={[x, 0, -halfD - 4]} scale={1 + (idx % 3) * 0.12} />;
            }
            return (
              <V27PlazaGlb
                key={`north-${idx}`}
                url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                position={[x, 0, -halfD - 4]}
                rotation={[0, idx * 1.1, 0]}
                targetHeight={7.2}
                disableShadows
                tintMode="coconut_palm"
              />
            );
          })}
          {!lowDetail && (
            <>
              <V27PlazaGlb
                url="/models/env/nha_trang_beach/sailboat.glb"
                position={[-halfW * 0.4, 0, -halfD - 37]}
                rotation={[0, 0.5, 0]}
                targetHeight={6.6}
                tintMode="sailboat_coral"
                disableShadows
              />
              <V27PlazaGlb
                url="/models/env/nha_trang_beach/sailboat.glb"
                position={[halfW * 0.45, 0, -halfD - 40]}
                rotation={[0, -0.4, 0]}
                targetHeight={6.4}
                tintMode="sailboat_sunny"
                disableShadows
              />
              <V27PlazaGlb
                url="/models/env/nha_trang_beach/sailboat.glb"
                position={[halfW + 36, 0, -halfD * 0.25]}
                rotation={[0, 0.25, 0]}
                targetHeight={6.6}
                tintMode="sailboat_coral"
                disableShadows
              />
              <V27PlazaGlb
                url="/models/env/nha_trang_beach/sailboat.glb"
                position={[halfW + 39, 0, halfD * 0.28]}
                rotation={[0, -0.3, 0]}
                targetHeight={6.4}
                tintMode="sailboat_azure"
                disableShadows
              />
              <V27PlazaGlb
                url="/models/env/nha_trang_beach/sailboat.glb"
                position={[-halfW - 36, 0, -halfD * 0.22]}
                rotation={[0, -0.35, 0]}
                targetHeight={6.6}
                tintMode="sailboat_sunny"
                disableShadows
              />
              <V27PlazaGlb
                url="/models/env/nha_trang_beach/sailboat.glb"
                position={[-halfW - 39, 0, halfD * 0.32]}
                rotation={[0, 0.45, 0]}
                targetHeight={6.4}
                tintMode="sailboat_azure"
                disableShadows
              />
            </>
          )}
          {Array.from({ length: 10 }).map((_, idx) => {
            const z = -halfD + 6 + idx * ((world.hallDepth - 12) / 9);
            const showPalm = idx % 2 === 0 || idx === 9;
            return (
              <React.Fragment key={`sides-${idx}`}>
                {/* East Beach dense umbrellas & palms */}
                {showPalm && (
                  lowDetail ? (
                    <CoconutPalm position={[halfW + 4.5, 0, z]} scale={1.08} />
                  ) : isNearPlayer(halfW + 4.5, z, 75) ? (
                    <V27PlazaGlb
                      url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                      position={[halfW + 4.5, 0, z]}
                      rotation={[0, idx * 1.3 + 0.4, 0]}
                      targetHeight={7.2 + (idx % 3) * 0.5}
                      disableShadows
                      tintMode="coconut_palm"
                    />
                  ) : null
                )}
                <BeachUmbrellaSet
                  position={[halfW + 12 + (idx % 2) * 3.5, 0, z + 2]}
                  rotationY={Math.PI / 2}
                  variant={idx}
                />
                {/* West Beach dense umbrellas & palms */}
                {showPalm && (
                  lowDetail ? (
                    <CoconutPalm position={[-halfW - 4.5, 0, z]} scale={1.08} />
                  ) : isNearPlayer(-halfW - 4.5, z, 75) ? (
                    <V27PlazaGlb
                      url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                      position={[-halfW - 4.5, 0, z]}
                      rotation={[0, idx * 1.1 + Math.PI, 0]}
                      targetHeight={7.2 + (idx % 3) * 0.5}
                      disableShadows
                      tintMode="coconut_palm"
                    />
                  ) : null
                )}
                <BeachUmbrellaSet
                  position={[-halfW - 12 - (idx % 2) * 3.5, 0, z + 2]}
                  rotationY={-Math.PI / 2}
                  variant={idx + 2}
                />
              </React.Fragment>
            );
          })}
          {/* Coconut palms lining both edges of the main central avenue */}
          {!lowDetail && (() => {
            const aveMinX = world.centralAvenueBounds.minX - 0.8;
            const aveMaxX = world.centralAvenueBounds.maxX + 0.8;
            const aveMinZ = world.centralAvenueBounds.minZ + 8;
            const aveMaxZ = world.centralAvenueBounds.maxZ - 12;
            const count = Math.min(6, Math.max(4, Math.floor((aveMaxZ - aveMinZ) / 22)));
            return Array.from({ length: count }).map((_, idx) => {
              const z = aveMinZ + idx * ((aveMaxZ - aveMinZ) / Math.max(1, count - 1));
              return (
                <React.Fragment key={`ave-palm-${idx}`}>
                  {isNearPlayer(aveMinX, z, 65) && (
                    <V27PlazaGlb
                      url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                      position={[aveMinX, 0, z]}
                      rotation={[0, idx * 1.2, 0]}
                      targetHeight={6.6}
                      disableShadows
                      tintMode="coconut_palm"
                    />
                  )}
                  {isNearPlayer(aveMaxX, z, 65) && (
                    <V27PlazaGlb
                      url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                      position={[aveMaxX, 0, z]}
                      rotation={[0, idx * 1.2 + Math.PI, 0]}
                      targetHeight={6.6}
                      disableShadows
                      tintMode="coconut_palm"
                    />
                  )}
                </React.Fragment>
              );
            });
          })()}
          {Array.from({ length: 8 }).map((_, idx) => {
            const x = -halfW + 6 + idx * ((world.hallWidth - 12) / 7);
            return (
              <BeachUmbrellaSet
                key={`beach-umb-${idx}`}
                position={[x, 0, -halfD - 11 - (idx % 2) * 3]}
                rotationY={Math.PI}
                variant={idx + 1}
              />
            );
          })}
        </group>
      );
    }

    if (theme === 'hoi_an_old_town') {
      const houseCount = Math.max(5, Math.floor(world.hallDepth / 20));
      const aveMinX = world.centralAvenueBounds?.minX ?? -7;
      const aveMaxX = world.centralAvenueBounds?.maxX ?? 7;
      const aveHalfW = Math.max(4.5, (aveMaxX - aveMinX) / 2);
      const aveEdgeX = aveHalfW + 0.55;
      const aveMinZ = (world.centralAvenueBounds?.minZ ?? -halfD) + 12;
      const aveMaxZ = (world.centralAvenueBounds?.maxZ ?? halfD) - 12;
      const archZ = world.welcomeAreaBounds?.minZ ?? aveMaxZ;
      const lanternSpanZs: number[] = [];
      for (let zPos = aveMinZ; zPos <= aveMaxZ; zPos += 16) {
        if (Math.abs(zPos - archZ) < 6.5) continue;
        lanternSpanZs.push(zPos);
      }

      const renderLanternBody = (x: number, y: number, zPos: number, mat: THREE.Material, scale = 1) => (
        <group position={[x, y, zPos]} scale={[scale, scale, scale]}>
          {/* Hanging cord */}
          <mesh position={[0, 0.52, 0]} geometry={HOI_AN_LANTERN_CORD_GEOM} material={HOI_AN_WOOD_MAT} />
          {/* Top wooden cap + gold ring */}
          <mesh position={[0, 0.35, 0]} geometry={HOI_AN_LANTERN_CAP_GEOM} material={HOI_AN_WOOD_MAT} />
          <mesh position={[0, 0.31, 0]} geometry={HOI_AN_LANTERN_RING_GEOM} material={HOI_AN_GOLD_MAT} />
          {/* Ribbed silk oval lantern body */}
          <mesh scale={[0.88, 1.16, 0.88]} geometry={HOI_AN_LANTERN_BODY_GEOM} material={mat} />
          {/* Bottom gold ring + wooden cap */}
          <mesh position={[0, -0.31, 0]} geometry={HOI_AN_LANTERN_RING_GEOM} material={HOI_AN_GOLD_MAT} />
          <mesh position={[0, -0.35, 0]} geometry={HOI_AN_LANTERN_CAP_GEOM} material={HOI_AN_WOOD_MAT} />
          {/* Flowing crimson silk tassel (tua rua) */}
          <mesh position={[0, -0.55, 0]} geometry={HOI_AN_LANTERN_TASSEL_GEOM} material={HOI_AN_TASSEL_MAT} />
        </group>
      );

      const renderLanternPost = (x: number, zPos: number, armDir: 1 | -1, mat: THREE.Material) => (
        <group position={[x, 0, zPos]}>
          {/* Grounded dark wood lantern post */}
          <mesh position={[0, 2.35, 0]} material={HOI_AN_WOOD_MAT}>
            <cylinderGeometry args={[0.07, 0.095, 4.7, 8]} />
          </mesh>
          {/* Decorative wooden finial cap */}
          <mesh position={[0, 4.75, 0]} material={HOI_AN_GOLD_MAT}>
            <sphereGeometry args={[0.1, 8, 6]} />
          </mesh>
          {/* Horizontal wooden hanging arm + diagonal brace */}
          <mesh position={[armDir * 0.48, 4.5, 0]} material={HOI_AN_WOOD_MAT}>
            <boxGeometry args={[1.0, 0.08, 0.08]} />
          </mesh>
          <mesh position={[armDir * 0.24, 4.28, 0]} rotation={[0, 0, armDir * 0.78]} material={HOI_AN_WOOD_MAT}>
            <boxGeometry args={[0.52, 0.055, 0.055]} />
          </mesh>
          {renderLanternBody(armDir * 0.86, 3.82, 0, mat, 1.05)}
        </group>
      );

      return (
        <group name="EnvHoiAnOldTown">
          <MorningClouds spreadX={world.hallWidth} spreadZ={world.hallDepth} />
          {/* 2 decorative sculpted realistic cats lounging near Hoi An shophouse tea corners (desktop only due to 25MB/214k-tri GLB) */}
          {!lowDetail && (
            <>
              <group position={[-halfW - 3.0, 0, 1.2]} rotation={[0, Math.PI / 2 - 0.35, 0]}>
                <V27PlazaGlb
                  url="/models/env/hoi_an_old_town/Cat+Curious+Pose_GLB/Cat%20Curious%20Pose.glb"
                  position={[0, 0, 0]}
                  targetHeight={0.58}
                  disableShadows
                />
              </group>
              <group position={[halfW + 3.0, 0, -2.2]} rotation={[0, -Math.PI / 2 + 0.35, 0]}>
                <V27PlazaGlb
                  url="/models/env/hoi_an_old_town/Cat+Curious+Pose_GLB/Cat%20Curious%20Pose.glb"
                  position={[0, 0, 0]}
                  targetHeight={0.54}
                  disableShadows
                />
              </group>
            </>
          )}
          {/* 12 diverse Hoi An cats & 14 take-off pigeons roaming freely across the entire old town map */}
          {!lowDetail && (
            <>
              {Array.from({ length: 12 }).map((_, ci) => {
                const coats: HoiAnCatCoat[] = ['ginger', 'calico', 'gray', 'black'];
                return (
                  <RoamingHoiAnCat
                    key={`ha-cat-${ci}`}
                    coat={coats[ci % coats.length]}
                    homeX={Math.sin(ci * 2.4) * 0.72 * halfW}
                    homeZ={Math.cos(ci * 1.9) * 0.68 * halfD}
                    roamHalfW={halfW + 3}
                    roamHalfD={halfD + 2}
                    playerX={playerX}
                    playerZ={playerZ}
                    seed={ci + 1}
                  />
                );
              })}
              {Array.from({ length: 14 }).map((_, pi) => (
                <RoamingHoiAnPigeon
                  key={`ha-pigeon-${pi}`}
                  white={pi % 2 === 0}
                  homeX={Math.cos(pi * 2.1) * 0.7 * halfW}
                  homeZ={Math.sin(pi * 1.8) * 0.66 * halfD}
                  roamHalfW={halfW + 4}
                  roamHalfD={halfD + 3}
                  playerX={playerX}
                  playerZ={playerZ}
                  seed={pi + 1}
                />
              ))}
            </>
          )}
          {/* Overhead Hoi An Lantern Strings spanning across the Central Main Avenue */}
          {lanternSpanZs.map((zPos, spanIdx) => {
            if (!isNearPlayer(0, zPos, 66)) return null;
            const lanternSlots = 7;
            const spanWidth = aveEdgeX * 2;
            const anchorY = 6.35;
            return (
              <group key={`hoian-span-${spanIdx}`} position={[0, 0, zPos]}>
                {/* Left & Right wooden support posts along avenue curbs */}
                <mesh position={[-aveEdgeX, anchorY / 2, 0]} material={HOI_AN_WOOD_MAT}>
                  <cylinderGeometry args={[0.08, 0.11, anchorY, 8]} />
                </mesh>
                <mesh position={[aveEdgeX, anchorY / 2, 0]} material={HOI_AN_WOOD_MAT}>
                  <cylinderGeometry args={[0.08, 0.11, anchorY, 8]} />
                </mesh>
                {/* Overhead cable */}
                <mesh position={[0, anchorY - 0.12, 0]} rotation={[0, 0, Math.PI / 2]} material={HOI_AN_CABLE_MAT}>
                  <cylinderGeometry args={[0.018, 0.018, spanWidth, 6]} />
                </mesh>
                {/* 7 Festive ribbed silk lanterns in gentle catenary sag */}
                {Array.from({ length: lanternSlots }).map((_, li) => {
                  const frac = (li + 1) / (lanternSlots + 1); // 0..1
                  const lx = -aveEdgeX + frac * spanWidth;
                  const norm = (frac - 0.5) * 2; // -1..1
                  const sag = -0.68 * (1 - norm * norm);
                  const mat = LANTERN_MATS[(spanIdx * 3 + li) % LANTERN_MATS.length];
                  return (
                    <React.Fragment key={li}>
                      {renderLanternBody(lx, anchorY - 0.62 + sag, 0, mat, 0.92)}
                    </React.Fragment>
                  );
                })}
              </group>
            );
          })}
          {/* Hoai River flush with apron edges (z: -halfD-5 to -halfD-25, width: hallWidth+50) */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, -halfD - 15]} material={LOTUS_POND_MAT}>
            <planeGeometry args={[world.hallWidth + 50, 20]} />
          </mesh>
          {!lowDetail &&
            [
              { x: -halfW * 0.68, z: -halfD - 11.5, rot: 0.25, h: 2.0 },
              { x: -halfW * 0.36, z: -halfD - 14.5, rot: -0.32, h: 2.1 },
              { x: -halfW * 0.08, z: -halfD - 10.5, rot: 0.18, h: 2.0 },
              { x: halfW * 0.18, z: -halfD - 15.0, rot: -0.4, h: 2.1 },
              { x: halfW * 0.45, z: -halfD - 11.2, rot: 0.3, h: 2.0 },
              { x: halfW * 0.72, z: -halfD - 14.2, rot: -0.22, h: 2.0 },
            ].map((b, bi) => (
              <V27PlazaGlb
                key={`hoian-boat-${bi}`}
                url="/models/env/hoi_an_old_town/boat_opt.glb"
                position={[b.x, -0.42, b.z]}
                rotation={[0, b.rot, 0]}
                targetHeight={b.h}
                disableShadows
              />
            ))}
          {/* Real GLB Hoi An Ancient Houses (fallback to stylized boxes in lowDetail) */}
          {Array.from({ length: houseCount }).map((_, idx) => {
            const z = -halfD + 12 + idx * ((world.hallDepth - 24) / Math.max(1, houseCount - 1));
            const lMat = LANTERN_MATS[idx % LANTERN_MATS.length];
            const lMat2 = LANTERN_MATS[(idx + 2) % LANTERN_MATS.length];
            const housePalette = ['#f0be46', '#e89354', '#f2dfc1', '#e0826c', '#d8c468', '#c9d6c2'];
            const leftHouseColor = housePalette[idx % housePalette.length];
            const rightHouseColor = housePalette[(idx + 3) % housePalette.length];
            if (!lowDetail) {
              return (
                <React.Fragment key={`hoian-glb-${idx}`}>
                  {isNearPlayer(-halfW - 10.5, z, 72) && (
                    <group>
                      <V27PlazaGlb
                        url="/models/env/hoi_an_old_town/hoian_house.glb"
                        position={[-halfW - 10.5, 0, z]}
                        rotation={[0, Math.PI / 2, 0]}
                        targetHeight={8.5}
                        tintMode="hoian_house"
                        tintColor={leftHouseColor}
                        disableShadows
                      />
                      {renderLanternPost(-halfW - 2.6, z - 3.2, 1, lMat)}
                      {renderLanternPost(-halfW - 2.6, z + 3.2, 1, lMat2)}
                      {/* #4: Sidewalk wooden tea corner with teapot, cups & conical nón lá */}
                      {idx % 2 === 0 && (
                        <HoiAnTeaCorner position={[-halfW - 3.8, 0, z]} rotationY={Math.PI / 2} />
                      )}
                    </group>
                  )}
                  {isNearPlayer(halfW + 10.5, z, 72) && (
                    <group>
                      <V27PlazaGlb
                        url="/models/env/hoi_an_old_town/hoian_house.glb"
                        position={[halfW + 10.5, 0, z]}
                        rotation={[0, -Math.PI / 2, 0]}
                        targetHeight={8.5}
                        tintMode="hoian_house"
                        tintColor={rightHouseColor}
                        disableShadows
                      />
                      {renderLanternPost(halfW + 2.6, z - 3.2, -1, lMat2)}
                      {renderLanternPost(halfW + 2.6, z + 3.2, -1, lMat)}
                      {idx % 2 === 1 && (
                        <HoiAnTeaCorner position={[halfW + 3.8, 0, z]} rotationY={-Math.PI / 2} />
                      )}
                    </group>
                  )}
                  {/* #1: Overhead glowing Hoi An lantern canopy draped across central street */}
                  {idx % 2 === 0 && (
                    <HoiAnLanternCanopyString halfSpanX={aveEdgeX + 0.6} z={z} height={5.6} seed={idx * 2} />
                  )}
                </React.Fragment>
              );
            }
            return (
              <React.Fragment key={idx}>
                {/* Left Old Town Shophouse */}
                <group position={[-halfW - 9, 0, z]}>
                  <mesh position={[0, 3.4, 0]} material={HOI_AN_WALL_MAT}>
                    <boxGeometry args={[9, 6.8, 12]} />
                  </mesh>
                  <mesh position={[0, 7.6, 0]} rotation={[0, Math.PI / 4, 0]} material={HOI_AN_ROOF_MAT}>
                    <coneGeometry args={[8.5, 2.4, 4]} />
                  </mesh>
                  <mesh position={[4.6, 2.4, 0]} material={HOI_AN_WOOD_MAT}>
                    <boxGeometry args={[0.3, 3.2, 4.2]} />
                  </mesh>
                  <mesh position={[5.6, 4.8, -2]} material={lMat}>
                    <sphereGeometry args={[0.42, 10, 8]} />
                  </mesh>
                  <mesh position={[5.6, 4.8, 2]} material={lMat2}>
                    <sphereGeometry args={[0.42, 10, 8]} />
                  </mesh>
                </group>
                {/* Right Old Town Shophouse */}
                <group position={[halfW + 9, 0, z]}>
                  <mesh position={[0, 3.4, 0]} material={HOI_AN_WALL_MAT}>
                    <boxGeometry args={[9, 6.8, 12]} />
                  </mesh>
                  <mesh position={[0, 7.6, 0]} rotation={[0, Math.PI / 4, 0]} material={HOI_AN_ROOF_MAT}>
                    <coneGeometry args={[8.5, 2.4, 4]} />
                  </mesh>
                  <mesh position={[-4.6, 2.4, 0]} material={HOI_AN_WOOD_MAT}>
                    <boxGeometry args={[0.3, 3.2, 4.2]} />
                  </mesh>
                  <mesh position={[-5.6, 4.8, -2]} material={lMat2}>
                    <sphereGeometry args={[0.42, 10, 8]} />
                  </mesh>
                  <mesh position={[-5.6, 4.8, 2]} material={lMat}>
                    <sphereGeometry args={[0.42, 10, 8]} />
                  </mesh>
                </group>
              </React.Fragment>
            );
          })}
        </group>
      );
    }

    if (theme === 'da_lat_highland') {
      const pineCount = Math.max(10, Math.floor(world.hallDepth / 8));
      const northPineCount = Math.max(12, Math.floor(world.hallWidth / 6));
      const cabinCountPerSide = 3;
      const cabinZs = Array.from({ length: cabinCountPerSide }).map(
        (_, ci) => -halfD * 0.62 + ci * ((world.hallDepth * 0.62) / Math.max(1, cabinCountPerSide - 1))
      );
      const dalatAveMinX = world.centralAvenueBounds?.minX ?? -7;
      const dalatAveMaxX = world.centralAvenueBounds?.maxX ?? 7;
      const dalatAveEdgeX = Math.max(4.5, (dalatAveMaxX - dalatAveMinX) / 2) + 0.9;
      const dalatAveMinZ = (world.centralAvenueBounds?.minZ ?? -halfD) + 10;
      const dalatAveMaxZ = (world.centralAvenueBounds?.maxZ ?? halfD) - 10;
      const dalatArchZ = world.welcomeAreaBounds?.minZ ?? dalatAveMaxZ;
      const dalatAvenueZs: number[] = [];
      for (let zPos = dalatAveMinZ; zPos <= dalatAveMaxZ; zPos += 16) {
        if (Math.abs(zPos - dalatArchZ) < 5.5) continue;
        dalatAvenueZs.push(zPos);
      }

      return (
        <group name="EnvDaLatHighland">
          <MorningClouds spreadX={world.hallWidth} spreadZ={world.hallDepth} />
          {/* Sculpted 60fps Two-Layer Rolling Da Lat Highland Hills with Misty Gradient */}
          <DaLatHighlandHills hallWidth={world.hallWidth} halfD={halfD} />

          {/* 14 fluffy Da Lat hopping rabbits & 18 pastel fluttering butterflies roaming the entire highland map */}
          {!lowDetail && (
            <>
              {Array.from({ length: 14 }).map((_, ri) => {
                const coats: DaLatRabbitCoat[] = ['white', 'cream', 'gray', 'brown'];
                return (
                  <RoamingDaLatRabbit
                    key={`dl-rabbit-${ri}`}
                    coat={coats[ri % coats.length]}
                    homeX={Math.sin(ri * 2.3) * 0.72 * halfW}
                    homeZ={Math.cos(ri * 1.8) * 0.68 * halfD}
                    roamHalfW={halfW + 3}
                    roamHalfD={halfD + 2}
                    playerX={playerX}
                    playerZ={playerZ}
                    seed={ri + 1}
                  />
                );
              })}
              {Array.from({ length: 18 }).map((_, bi) => (
                <RoamingDaLatButterfly
                  key={`dl-bfly-${bi}`}
                  colorIdx={bi}
                  homeX={Math.cos(bi * 2.1) * 0.74 * halfW}
                  homeZ={Math.sin(bi * 1.9) * 0.7 * halfD}
                  roamHalfW={halfW + 3}
                  roamHalfD={halfD + 2}
                  playerX={playerX}
                  playerZ={playerZ}
                  seed={bi + 1}
                />
              ))}
            </>
          )}

          {/* Pine Trees lining both sides of the Central Main Avenue */}
          {!lowDetail &&
            dalatAvenueZs.map((zPos, idx) => (
              <React.Fragment key={`dalat-ave-pine-${idx}`}>
                {isNearPlayer(-dalatAveEdgeX, zPos, 66) && (
                  <V27PlazaGlb
                    url="/models/env/da_lat_highland/pine_opt.glb"
                    position={[-dalatAveEdgeX, 0, zPos]}
                    rotation={[0, idx * 1.15 + 0.3, 0]}
                    targetHeight={7.2 + (idx % 3) * 0.6}
                    disableShadows
                  />
                )}
                {isNearPlayer(dalatAveEdgeX, zPos, 66) && (
                  <V27PlazaGlb
                    url="/models/env/da_lat_highland/pine_opt.glb"
                    position={[dalatAveEdgeX, 0, zPos]}
                    rotation={[0, idx * 1.65 + 1.1, 0]}
                    targetHeight={7.2 + ((idx + 1) % 3) * 0.6}
                    disableShadows
                  />
                )}
              </React.Fragment>
            ))}

          {/* North Highland Pine Tree Backdrop */}
          {!lowDetail &&
            Array.from({ length: northPineCount }).map((_, idx) => {
              const x = -halfW + 6 + idx * ((world.hallWidth - 12) / Math.max(1, northPineCount - 1));
              const zOff = -halfD - 8 - (idx % 2) * 5;
              if (!isNearPlayer(x, zOff, 76)) return null;
              return (
                <V27PlazaGlb
                  key={`dalat-north-pine-${idx}`}
                  url="/models/env/da_lat_highland/pine_opt.glb"
                  position={[x, 0, zOff]}
                  rotation={[0, idx * 1.4, 0]}
                  targetHeight={9.2 + (idx % 3) * 1.4}
                  disableShadows
                />
              );
            })}

          {/* Dense Two-Row Pine Forest flanking both sides (avoiding cabin footprints) */}
          {Array.from({ length: pineCount }).map((_, idx) => {
            const z = -halfD + 6 + idx * ((world.hallDepth - 12) / Math.max(1, pineCount - 1));
            const hScale = 0.95 + (idx % 4) * 0.16;
            const backScale = 1.15 + ((idx + 2) % 3) * 0.18;
            const backOffsetX = 14.5 + (idx % 3) * 2.2;
            const backZ = z + (idx % 2 === 0 ? 3.5 : -3.5);
            const nearLeftCabin = cabinZs.some((cz) => Math.abs(z - cz) < 5.5);
            const nearRightCabin = cabinZs.some((cz) => Math.abs(z - (cz + 6)) < 5.5);
            return (
              <React.Fragment key={idx}>
                {lowDetail ? (
                  <>
                    <group position={[-halfW - 5.5, 0, z]} scale={[hScale, hScale, hScale]}>
                      <mesh position={[0, 2.2, 0]} material={TRUNK_MAT}>
                        <cylinderGeometry args={[0.18, 0.28, 4.4, 7]} />
                      </mesh>
                      <mesh position={[0, 4.6, 0]} material={PINE_LEAF_MAT}>
                        <coneGeometry args={[2.1, 3.6, 8]} />
                      </mesh>
                      <mesh position={[0, 6.4, 0]} material={PINE_LEAF_MAT}>
                        <coneGeometry args={[1.55, 3.0, 8]} />
                      </mesh>
                      <mesh position={[0, 7.9, 0]} material={PINE_LEAF_MAT}>
                        <coneGeometry args={[1.0, 2.2, 8]} />
                      </mesh>
                    </group>
                    <group position={[halfW + 5.5, 0, z]} scale={[hScale, hScale, hScale]}>
                      <mesh position={[0, 2.2, 0]} material={TRUNK_MAT}>
                        <cylinderGeometry args={[0.18, 0.28, 4.4, 7]} />
                      </mesh>
                      <mesh position={[0, 4.6, 0]} material={PINE_LEAF_MAT}>
                        <coneGeometry args={[2.1, 3.6, 8]} />
                      </mesh>
                      <mesh position={[0, 6.4, 0]} material={PINE_LEAF_MAT}>
                        <coneGeometry args={[1.55, 3.0, 8]} />
                      </mesh>
                      <mesh position={[0, 7.9, 0]} material={PINE_LEAF_MAT}>
                        <coneGeometry args={[1.0, 2.2, 8]} />
                      </mesh>
                    </group>
                  </>
                ) : (
                  <>
                    {isNearPlayer(-halfW - 5.5, z, 72) && (
                      <>
                        {!nearLeftCabin && (
                          <V27PlazaGlb
                            url="/models/env/da_lat_highland/pine_opt.glb"
                            position={[-halfW - 5.2 - (idx % 2) * 1.4, 0, z]}
                            rotation={[0, idx * 0.9, 0]}
                            targetHeight={8.8 * hScale}
                            disableShadows
                          />
                        )}
                        <V27PlazaGlb
                          url="/models/env/da_lat_highland/pine_opt.glb"
                          position={[-halfW - backOffsetX, 0, backZ]}
                          rotation={[0, idx * 1.7 + 0.6, 0]}
                          targetHeight={9.4 * backScale}
                          disableShadows
                        />
                      </>
                    )}
                    {isNearPlayer(halfW + 5.5, z, 72) && (
                      <>
                        {!nearRightCabin && (
                          <V27PlazaGlb
                            url="/models/env/da_lat_highland/pine_opt.glb"
                            position={[halfW + 5.2 + (idx % 2) * 1.4, 0, z]}
                            rotation={[0, idx * 1.3, 0]}
                            targetHeight={8.8 * hScale}
                            disableShadows
                          />
                        )}
                        <V27PlazaGlb
                          url="/models/env/da_lat_highland/pine_opt.glb"
                          position={[halfW + backOffsetX, 0, backZ]}
                          rotation={[0, idx * 2.1 + 1.1, 0]}
                          targetHeight={9.4 * backScale}
                          disableShadows
                        />
                      </>
                    )}
                  </>
                )}
              </React.Fragment>
            );
          })}

          {/* 6 Cozy Da Lat Wooden Cabins brought closer, each with 2 wooden benches in front */}
          {!lowDetail &&
            cabinZs.map((cz, ci) => {
              const rz = cz + 6;
              return (
                <React.Fragment key={`dalat-cabin-${ci}`}>
                  {isNearPlayer(-halfW - 9.2, cz, 85) && (
                    <>
                      <V27PlazaGlb
                        url="/models/env/da_lat_highland/wood_cabin.glb"
                        position={[-halfW - 9.2, 0, cz]}
                        rotation={[0, Math.PI / 2, 0]}
                        targetHeight={6.8}
                        disableShadows
                      />
                      <V27PlazaGlb
                        url="/models/env/da_lat_highland/wooden_bench_opt.glb"
                        position={[-halfW - 2.6, 0, cz - 2.4]}
                        rotation={[0, Math.PI / 2, 0]}
                        targetHeight={0.95}
                        disableShadows
                      />
                      <V27PlazaGlb
                        url="/models/env/da_lat_highland/wooden_bench_opt.glb"
                        position={[-halfW - 2.6, 0, cz + 2.4]}
                        rotation={[0, Math.PI / 2, 0]}
                        targetHeight={0.95}
                        disableShadows
                      />
                    </>
                  )}
                  {isNearPlayer(halfW + 9.2, rz, 85) && (
                    <>
                      <V27PlazaGlb
                        url="/models/env/da_lat_highland/wood_cabin.glb"
                        position={[halfW + 9.2, 0, rz]}
                        rotation={[0, -Math.PI / 2, 0]}
                        targetHeight={6.8}
                        disableShadows
                      />
                      <V27PlazaGlb
                        url="/models/env/da_lat_highland/wooden_bench_opt.glb"
                        position={[halfW + 2.6, 0, rz - 2.4]}
                        rotation={[0, -Math.PI / 2, 0]}
                        targetHeight={0.95}
                        disableShadows
                      />
                      <V27PlazaGlb
                        url="/models/env/da_lat_highland/wooden_bench_opt.glb"
                        position={[halfW + 2.6, 0, rz + 2.4]}
                        rotation={[0, -Math.PI / 2, 0]}
                        targetHeight={0.95}
                        disableShadows
                      />
                    </>
                  )}
                </React.Fragment>
              );
            })}
        </group>
      );
    }

    if (theme === 'mekong_floating_market') {
      const boatCount = Math.max(5, Math.floor(world.hallDepth / 18));
      const aveMinX = world.centralAvenueBounds?.minX ?? -7;
      const aveMaxX = world.centralAvenueBounds?.maxX ?? 7;
      const aveEdgeX = Math.max(4.5, (aveMaxX - aveMinX) / 2) + 0.9;
      const aveMinZ = (world.centralAvenueBounds?.minZ ?? -halfD) + 10;
      const aveMaxZ = (world.centralAvenueBounds?.maxZ ?? halfD) - 10;
      const archZ = world.welcomeAreaBounds?.minZ ?? aveMaxZ;
      const avenuePalmZs: number[] = [];
      for (let zPos = aveMinZ; zPos <= aveMaxZ; zPos += 18) {
        if (Math.abs(zPos - archZ) < 5.5) continue;
        avenuePalmZs.push(zPos);
      }
      return (
        <group name="EnvMekongFloatingMarket">
          <MorningClouds spreadX={world.hallWidth} spreadZ={world.hallDepth} />
          {/* 14 Mekong running ducks & 6 friendly Vietnamese village dogs roaming freely across the entire map */}
          {!lowDetail && (
            <>
              {Array.from({ length: 14 }).map((_, di) => {
                const kinds: MekongDuckKind[] = ['white', 'khaki', 'duckling'];
                return (
                  <RoamingMekongDuck
                    key={`mk-duck-${di}`}
                    kind={kinds[di % kinds.length]}
                    homeX={Math.sin(di * 2.2) * 0.72 * halfW}
                    homeZ={Math.cos(di * 1.7) * 0.68 * halfD}
                    roamHalfW={halfW + 3}
                    roamHalfD={halfD + 2}
                    playerX={playerX}
                    playerZ={playerZ}
                    seed={di + 1}
                  />
                );
              })}
              {Array.from({ length: 6 }).map((_, gi) => {
                const coats: MekongDogCoat[] = ['gold', 'brown', 'black'];
                return (
                  <RoamingMekongDog
                    key={`mk-dog-${gi}`}
                    coat={coats[gi % coats.length]}
                    homeX={Math.cos(gi * 2.5) * 0.68 * halfW}
                    homeZ={Math.sin(gi * 2.0) * 0.64 * halfD}
                    roamHalfW={halfW + 3}
                    roamHalfD={halfD + 2}
                    playerX={playerX}
                    playerZ={playerZ}
                    seed={gi + 1}
                  />
                );
              })}
            </>
          )}
          {/* Floating Market Wooden Boats across the North Mekong River */}
          {!lowDetail &&
            [
              { x: -halfW * 0.82, z: -halfD - 10.5, rot: 1.35 },
              { x: -halfW * 0.56, z: -halfD - 15.5, rot: 1.82 },
              { x: -halfW * 0.3, z: -halfD - 11.2, rot: 1.48 },
              { x: -halfW * 0.06, z: -halfD - 16.8, rot: 1.72 },
              { x: halfW * 0.16, z: -halfD - 10.8, rot: 1.42 },
              { x: halfW * 0.4, z: -halfD - 16.0, rot: 1.85 },
              { x: halfW * 0.64, z: -halfD - 11.5, rot: 1.52 },
              { x: halfW * 0.86, z: -halfD - 15.2, rot: 1.75 },
            ].map((b, bi) =>
              isNearPlayer(b.x, b.z, 76) ? (
                <V27PlazaGlb
                  key={`mekong-north-boat-${bi}`}
                  url="/models/env/mekong_floating_market/boat_opt.glb"
                  position={[b.x, -0.52, b.z]}
                  rotation={[0, b.rot, 0]}
                  targetHeight={2.0}
                  disableShadows
                />
              ) : null
            )}
          {/* Coconut Palms lining the North Mekong Riverbank (avoiding North Check-In Stage) */}
          {(() => {
            const northPalmCount = Math.max(8, Math.floor(world.hallWidth / 11));
            return Array.from({ length: northPalmCount }).map((_, idx) => {
              const px = -halfW + 4 + idx * ((world.hallWidth - 8) / Math.max(1, northPalmCount - 1));
              if (Math.abs(px) < 5.5) return null;
              const pz = -halfD - 0.6;
              if (lowDetail) {
                return <CoconutPalm key={`mekong-north-palm-${idx}`} position={[px, 0, pz]} scale={0.95} />;
              }
              return isNearPlayer(px, pz, 76) ? (
                <V27PlazaGlb
                  key={`mekong-north-palm-${idx}`}
                  url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                  position={[px, 0, pz]}
                  rotation={[0, (idx * 1.45 + 0.5) % (Math.PI * 2), 0]}
                  targetHeight={8.4 + (idx % 3) * 0.5}
                  tintMode="coconut_palm"
                  disableShadows
                />
              ) : null;
            });
          })()}
          {/* South Mekong Riverfront: Wooden Docks (đồ ra xuồng), 6 Floating Boats (xuồng) & Coconut Palms */}
          {!lowDetail &&
            [-halfW * 0.72, -halfW * 0.26, halfW * 0.26, halfW * 0.72].map((dx, di) =>
              isNearPlayer(dx, halfD + 2.8, 72) ? (
                <V27PlazaGlb
                  key={`mekong-south-dock-${di}`}
                  url="/models/env/mekong_floating_market/dock.glb"
                  position={[dx, -0.35, halfD + 2.8]}
                  rotation={[0, Math.PI, 0]}
                  targetHeight={0.95}
                  tintMode="wood_brown"
                  disableShadows
                />
              ) : null
            )}
          {!lowDetail &&
            [
              { x: -halfW * 0.82, z: halfD + 13.0, rot: 1.42 },
              { x: -halfW * 0.48, z: halfD + 15.2, rot: 1.78 },
              { x: -halfW * 0.14, z: halfD + 12.8, rot: 1.5 },
              { x: halfW * 0.16, z: halfD + 15.5, rot: 1.84 },
              { x: halfW * 0.5, z: halfD + 13.2, rot: 1.38 },
              { x: halfW * 0.82, z: halfD + 15.0, rot: 1.72 },
            ].map((b, bi) =>
              isNearPlayer(b.x, b.z, 76) ? (
                <V27PlazaGlb
                  key={`mekong-south-boat-${bi}`}
                  url="/models/env/mekong_floating_market/boat_opt.glb"
                  position={[b.x, -0.52, b.z]}
                  rotation={[0, b.rot, 0]}
                  targetHeight={2.0}
                  disableShadows
                />
              ) : null
            )}
          {!lowDetail &&
            [-halfW * 0.88, -halfW * 0.48, 0, halfW * 0.48, halfW * 0.88].map((px, pi) =>
              isNearPlayer(px, halfD + 0.6, 76) ? (
                <V27PlazaGlb
                  key={`mekong-south-palm-${pi}`}
                  url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                  position={[px, 0, halfD + 0.6]}
                  rotation={[0, (pi * 1.6 + 0.7) % (Math.PI * 2), 0]}
                  targetHeight={8.5 + (pi % 2) * 0.6}
                  tintMode="coconut_palm"
                  disableShadows
                />
              ) : null
            )}
          {/* Coconut Palms lining both sides of the Central Main Avenue */}
          {avenuePalmZs.map((zPos, idx) => (
            <React.Fragment key={`mekong-ave-palm-${idx}`}>
              {lowDetail ? (
                <>
                  <CoconutPalm position={[-aveEdgeX, 0, zPos]} scale={0.85} />
                  <CoconutPalm position={[aveEdgeX, 0, zPos]} scale={0.85} />
                </>
              ) : (
                <>
                  {isNearPlayer(-aveEdgeX, zPos, 64) && (
                    <V27PlazaGlb
                      url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                      position={[-aveEdgeX, 0, zPos]}
                      rotation={[0, (idx * 1.35 + 0.4) % (Math.PI * 2), 0]}
                      targetHeight={7.6}
                      tintMode="coconut_palm"
                      disableShadows
                    />
                  )}
                  {isNearPlayer(aveEdgeX, zPos, 64) && (
                    <V27PlazaGlb
                      url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                      position={[aveEdgeX, 0, zPos]}
                      rotation={[0, (idx * 1.9 + 1.2) % (Math.PI * 2), 0]}
                      targetHeight={7.6}
                      tintMode="coconut_palm"
                      disableShadows
                    />
                  )}
                </>
              )}
            </React.Fragment>
          ))}
          {/* Floating Market Wooden Boats, Brown Wooden Docks & Real 3D Coconut Palms */}
          {Array.from({ length: boatCount }).map((_, idx) => {
            const z = -halfD + 10 + idx * (world.hallDepth / boatCount);
            const boatZLeft = z + 4.5;
            const boatZRight = z - 4.5;
            const palmZLeft = z + 7.2;
            const palmZRight = z - 7.2;
            const cargoL = FRUIT_CARGO_MATS[idx % FRUIT_CARGO_MATS.length];
            const cargoR = FRUIT_CARGO_MATS[(idx + 1) % FRUIT_CARGO_MATS.length];
            return (
              <React.Fragment key={idx}>
                {lowDetail ? (
                  <>
                    <group position={[-halfW - 13.5, 0.12, boatZLeft]} rotation={[0, 0.12, 0]}>
                      <mesh position={[0, 0.25, 0]} material={BOAT_WOOD_MAT}>
                        <boxGeometry args={[2.2, 0.65, 6.2]} />
                      </mesh>
                      <mesh position={[0, 0.72, 0]} material={cargoL}>
                        <sphereGeometry args={[0.95, 10, 8]} />
                      </mesh>
                    </group>
                    <group position={[halfW + 13.5, 0.12, boatZRight]} rotation={[0, -0.14, 0]}>
                      <mesh position={[0, 0.25, 0]} material={BOAT_WOOD_MAT}>
                        <boxGeometry args={[2.2, 0.65, 6.2]} />
                      </mesh>
                      <mesh position={[0, 0.72, 0]} material={cargoR}>
                        <sphereGeometry args={[0.95, 10, 8]} />
                      </mesh>
                    </group>
                    <CoconutPalm position={[-halfW - 0.6, 0, palmZLeft]} scale={0.95} />
                    <CoconutPalm position={[halfW + 0.6, 0, palmZRight]} scale={0.95} />
                  </>
                ) : (
                  <>
                    {isNearPlayer(-halfW - 13.5, boatZLeft, 68) && (
                      <V27PlazaGlb
                        url="/models/env/mekong_floating_market/boat_opt.glb"
                        position={[-halfW - 13.5, -0.52, boatZLeft]}
                        rotation={[0, 0.15, 0]}
                        targetHeight={2.0}
                        disableShadows
                      />
                    )}
                    {isNearPlayer(halfW + 13.5, boatZRight, 68) && (
                      <V27PlazaGlb
                        url="/models/env/mekong_floating_market/boat_opt.glb"
                        position={[halfW + 13.5, -0.52, boatZRight]}
                        rotation={[0, -0.15, 0]}
                        targetHeight={2.0}
                        disableShadows
                      />
                    )}
                    {isNearPlayer(-halfW - 0.6, palmZLeft, 72) && (
                      <V27PlazaGlb
                        url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                        position={[-halfW - 0.6, 0, palmZLeft]}
                        rotation={[0, (idx * 1.1) % (Math.PI * 2), 0]}
                        targetHeight={8.8}
                        tintMode="coconut_palm"
                        disableShadows
                      />
                    )}
                    {isNearPlayer(halfW + 0.6, palmZRight, 72) && (
                      <V27PlazaGlb
                        url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                        position={[halfW + 0.6, 0, palmZRight]}
                        rotation={[0, (idx * 1.7 + 0.8) % (Math.PI * 2), 0]}
                        targetHeight={8.8}
                        tintMode="coconut_palm"
                        disableShadows
                      />
                    )}
                  </>
                )}
                {!lowDetail && isNearPlayer(-halfW - 2.8, z, 56) && (
                  <V27PlazaGlb
                    url="/models/env/mekong_floating_market/dock.glb"
                    position={[-halfW - 2.8, -0.35, z]}
                    rotation={[0, Math.PI / 2, 0]}
                    targetHeight={0.95}
                    tintMode="wood_brown"
                    disableShadows
                  />
                )}
                {!lowDetail && isNearPlayer(halfW + 2.8, z, 56) && (
                  <V27PlazaGlb
                    url="/models/env/mekong_floating_market/dock.glb"
                    position={[halfW + 2.8, -0.35, z]}
                    rotation={[0, -Math.PI / 2, 0]}
                    targetHeight={0.95}
                    tintMode="wood_brown"
                    disableShadows
                  />
                )}
              </React.Fragment>
            );
          })}
        </group>
      );
    }

    // countryside_village (Làng quê / Nông thôn Việt Nam - buổi sáng)
    const propCount = Math.min(5, Math.max(3, Math.floor(world.hallDepth / 26)));
    const bambooGroveCount = Math.max(7, Math.floor(world.hallDepth / 14));
    const borderClumpOffsets: Array<[number, number, number, number]> = [
      [0, 0, 6.6, 0.2],
      [-0.85, -0.7, 5.8, 1.3],
      [0.8, -0.65, 6.2, 2.4],
      [-0.65, 0.85, 5.5, 3.6],
      [0.9, 0.75, 6.0, 4.8],
    ];
    const avenueClumpOffsets: Array<[number, number, number, number]> = [
      [0, 0, 5.8, 0.4],
      [-0.48, -0.42, 5.1, 1.7],
      [0.46, -0.38, 5.5, 3.1],
      [0.12, 0.52, 4.9, 4.6],
    ];
    const villageAveMinX = world.centralAvenueBounds?.minX ?? -7;
    const villageAveMaxX = world.centralAvenueBounds?.maxX ?? 7;
    const villageAveEdgeX = Math.max(4.5, (villageAveMaxX - villageAveMinX) / 2) + 0.9;
    const villageAveMinZ = (world.centralAvenueBounds?.minZ ?? -halfD) + 10;
    const villageAveMaxZ = (world.centralAvenueBounds?.maxZ ?? halfD) - 10;
    const villageArchZ = world.welcomeAreaBounds?.minZ ?? villageAveMaxZ;
    const villageAvenueZs: number[] = [];
    for (let zPos = villageAveMinZ; zPos <= villageAveMaxZ; zPos += 18) {
      if (Math.abs(zPos - villageArchZ) < 5.5) continue;
      villageAvenueZs.push(zPos);
    }

    return (
      <group name="EnvCountrysideVillage">
        <MorningClouds spreadX={world.hallWidth} spreadZ={world.hallDepth} />
        {/* Traditional Red-Tiled Village Gate / Pavilion at North Backdrop */}
        <group position={[0, 0, -halfD - 6]}>
          <mesh position={[-5.5, 2.8, 0]} material={BRICK_MAT}>
            <boxGeometry args={[1.4, 5.6, 1.4]} />
          </mesh>
          <mesh position={[5.5, 2.8, 0]} material={BRICK_MAT}>
            <boxGeometry args={[1.4, 5.6, 1.4]} />
          </mesh>
          <mesh position={[0, 6.2, 0]} material={TILE_ROOF_MAT}>
            <coneGeometry args={[9.2, 2.8, 4]} />
          </mesh>
        </group>

        {/* Lush 5-stalk Bamboo Groves + Mossy Mounds, Haystacks & Clay Jars lining both outer village borders */}
        {!lowDetail &&
          Array.from({ length: bambooGroveCount }).map((_, idx) => {
            const groveStep = (world.hallDepth - 16) / Math.max(1, bambooGroveCount - 1);
            const z = -halfD + 8 + idx * groveStep;
            const midZ = z + groveStep * 0.5;
            const leftNear = isNearPlayer(-halfW - 4.4, z, 62);
            const rightNear = isNearPlayer(halfW + 4.4, z, 62);
            return (
              <React.Fragment key={`village-grove-${idx}`}>
                {leftNear && (
                  <>
                    <VillageBambooMound position={[-halfW - 4.4, 0, z]} radius={1.55} />
                    {borderClumpOffsets.map(([dx, dz, h, rot], ci) => (
                      <V27PlazaGlb
                        key={`l-${ci}`}
                        url="/models/env/countryside_village/bamboo_01_opt.glb"
                        position={[-halfW - 4.4 + dx, 0, z + dz]}
                        rotation={[0, rot + idx * 0.7, 0]}
                        targetHeight={h}
                        disableShadows
                      />
                    ))}
                    {idx < bambooGroveCount - 1 &&
                      (idx % 2 === 0 ? (
                        <>
                          <VillageHaystack
                            position={[-halfW - 6.4, 0, midZ]}
                            scale={0.95 + (idx % 3) * 0.1}
                          />
                          <VillageChickenFlock
                            position={[-halfW - 1.5, 0, midZ + 1.0]}
                            rotationY={0.8 + idx * 0.5}
                            seed={idx}
                          />
                        </>
                      ) : (
                        <VillageClayJars position={[-halfW - 5.5, 0, midZ]} rotationY={idx * 1.1} />
                      ))}
                  </>
                )}
                {rightNear && (
                  <>
                    <VillageBambooMound position={[halfW + 4.4, 0, z]} radius={1.55} />
                    {borderClumpOffsets.map(([dx, dz, h, rot], ci) => (
                      <V27PlazaGlb
                        key={`r-${ci}`}
                        url="/models/env/countryside_village/bamboo_01_opt.glb"
                        position={[halfW + 4.4 + dx, 0, z + dz]}
                        rotation={[0, rot + idx * 1.1, 0]}
                        targetHeight={h}
                        disableShadows
                      />
                    ))}
                    {idx < bambooGroveCount - 1 &&
                      (idx % 2 === 1 ? (
                        <>
                          <VillageHaystack
                            position={[halfW + 6.4, 0, midZ]}
                            scale={0.95 + (idx % 3) * 0.1}
                          />
                          <VillageChickenFlock
                            position={[halfW + 1.5, 0, midZ - 1.0]}
                            rotationY={-1.1 + idx * 0.4}
                            seed={idx + 5}
                          />
                        </>
                      ) : (
                        <VillageClayJars position={[halfW + 5.5, 0, midZ]} rotationY={idx * 0.9} />
                      ))}
                  </>
                )}
              </React.Fragment>
            );
          })}

        {/* 14 solo interactive Vietnamese chickens roaming freely across the ENTIRE village map */}
        {!lowDetail && (
          <>
            {Array.from({ length: 14 }).map((_, ci) => {
              const kinds: Array<'rooster' | 'hen' | 'chick'> = ['rooster', 'hen', 'chick'];
              const kind = kinds[ci % 3];
              const startX = Math.sin(ci * 2.1) * 0.7 * halfW;
              const startZ = Math.cos(ci * 1.6) * 0.65 * halfD;
              return (
                <RoamingChicken
                  key={`free-chick-${ci}`}
                  kind={kind}
                  homeX={startX}
                  homeZ={startZ}
                  roamHalfW={halfW + 3}
                  roamHalfD={halfD + 1}
                  playerX={playerX}
                  playerZ={playerZ}
                  seed={ci + 1}
                />
              );
            })}
          </>
        )}

        {/* Low Rustic Bamboo Fence connecting the outer bamboo groves on both sides */}
        {[-halfW - 3.6, halfW + 3.6].map((fenceX, sideIdx) => {
          const fenceLen = Math.max(12, world.hallDepth - 12);
          const postCount = Math.max(8, Math.floor(fenceLen / 3.4));
          return (
            <group key={`village-fence-${sideIdx}`} position={[fenceX, 0, 0]}>
              <mesh position={[0, 0.42, 0]} material={BAMBOO_FENCE_MAT}>
                <boxGeometry args={[0.08, 0.08, fenceLen]} />
              </mesh>
              <mesh position={[0, 0.85, 0]} material={BAMBOO_FENCE_MAT}>
                <boxGeometry args={[0.08, 0.08, fenceLen]} />
              </mesh>
              {Array.from({ length: postCount }).map((_, pi) => {
                const pz = -fenceLen / 2 + pi * (fenceLen / Math.max(1, postCount - 1));
                return (
                  <mesh key={pi} position={[0, 0.56, pz]} material={BAMBOO_FENCE_MAT}>
                    <cylinderGeometry args={[0.055, 0.065, 1.12, 6]} />
                  </mesh>
                );
              })}
            </group>
          );
        })}

        {/* Compact 4-stalk Bamboo Clumps + Soil Mounds lining both sides of the Central Main Avenue */}
        {!lowDetail &&
          villageAvenueZs.map((zPos, idx) => (
            <React.Fragment key={`village-ave-bamboo-${idx}`}>
              {isNearPlayer(-villageAveEdgeX, zPos, 56) && (
                <>
                  <VillageBambooMound position={[-villageAveEdgeX, 0, zPos]} radius={0.92} />
                  {avenueClumpOffsets.map(([dx, dz, h, rot], ci) => (
                    <V27PlazaGlb
                      key={`al-${ci}`}
                      url="/models/env/countryside_village/bamboo_01_opt.glb"
                      position={[-villageAveEdgeX + dx, 0, zPos + dz]}
                      rotation={[0, rot + idx * 0.9, 0]}
                      targetHeight={h}
                      disableShadows
                    />
                  ))}
                </>
              )}
              {isNearPlayer(villageAveEdgeX, zPos, 56) && (
                <>
                  <VillageBambooMound position={[villageAveEdgeX, 0, zPos]} radius={0.92} />
                  {avenueClumpOffsets.map(([dx, dz, h, rot], ci) => (
                    <V27PlazaGlb
                      key={`ar-${ci}`}
                      url="/models/env/countryside_village/bamboo_01_opt.glb"
                      position={[villageAveEdgeX + dx, 0, zPos + dz]}
                      rotation={[0, rot + idx * 1.3, 0]}
                      targetHeight={h}
                      disableShadows
                    />
                  ))}
                </>
              )}
            </React.Fragment>
          ))}

        {/* Thatched Resting Gazebos (Chòi nghỉ mái lá) tucked beneath the bamboo groves */}
        <VillageThatchedGazebo position={[-halfW - 8.6, 0, -halfD * 0.34]} rotationY={Math.PI / 2} />
        <VillageThatchedGazebo position={[-halfW - 8.6, 0, halfD * 0.42]} rotationY={Math.PI / 2} />
        <VillageThatchedGazebo position={[halfW + 8.6, 0, -halfD * 0.38]} rotationY={-Math.PI / 2} />
        <VillageThatchedGazebo position={[halfW + 8.6, 0, halfD * 0.38]} rotationY={-Math.PI / 2} />

        {/* Streamed Planters & Wooden Benches along village borders */}
        {Array.from({ length: propCount }).map((_, idx) => {
          const z = -halfD + 16 + idx * ((world.hallDepth - 32) / Math.max(1, propCount - 1));
          return (
            <React.Fragment key={idx}>
              {!lowDetail && isNearPlayer(-halfW - 2.4, z, 56) && (
                <>
                  <V27PlazaGlb
                    url="/models/env/planter.glb"
                    position={[-halfW - 2.4, 0, z]}
                    targetHeight={1.1}
                    disableShadows
                  />
                  <V27PlazaGlb
                    url="/models/env/da_lat_highland/wooden_bench_opt.glb"
                    position={[-halfW - 2.4, 0, z + 4]}
                    rotation={[0, Math.PI / 2, 0]}
                    targetHeight={0.95}
                    disableShadows
                  />
                </>
              )}
              {!lowDetail && isNearPlayer(halfW + 2.4, z, 56) && (
                <>
                  <V27PlazaGlb
                    url="/models/env/planter.glb"
                    position={[halfW + 2.4, 0, z]}
                    targetHeight={1.1}
                    disableShadows
                  />
                  <V27PlazaGlb
                    url="/models/env/da_lat_highland/wooden_bench_opt.glb"
                    position={[halfW + 2.4, 0, z + 4]}
                    rotation={[0, -Math.PI / 2, 0]}
                    targetHeight={0.95}
                    disableShadows
                  />
                </>
              )}
            </React.Fragment>
          );
        })}

        {/* Traditional 3-Bay Red-Tiled Rural Houses (Nhà 3 gian mái ngói đỏ) behind the bamboo groves */}
        <VillageThreeBayHouse position={[-halfW - 15.8, 0, -halfD * 0.56]} rotationY={Math.PI / 2} wallIndex={0} />
        <VillageThreeBayHouse position={[-halfW - 15.8, 0, -4]} rotationY={Math.PI / 2} wallIndex={1} />
        <VillageThreeBayHouse position={[-halfW - 15.8, 0, halfD * 0.58]} rotationY={Math.PI / 2} wallIndex={2} />
        <VillageThreeBayHouse position={[halfW + 15.8, 0, -halfD * 0.56]} rotationY={-Math.PI / 2} wallIndex={1} />
        <VillageThreeBayHouse position={[halfW + 15.8, 0, halfD * 0.24]} rotationY={-Math.PI / 2} wallIndex={2} />
        <VillageThreeBayHouse position={[halfW + 15.8, 0, halfD * 0.62]} rotationY={-Math.PI / 2} wallIndex={0} />

        {/* Dual Village Lotus Ponds (East & West Meadows) */}
        <VillageLotusPond position={[halfW + 15.2, 0, -6]} radius={6.8} />
        <VillageLotusPond position={[-halfW - 15.2, 0, halfD * 0.24]} radius={6.4} />

        {/* Patchwork Golden Ripe & Lush Green Rice Paddy Fields (Cánh đồng lúa chia ô bờ ruộng) behind both sides */}
        {[-1, 1].map((sideSign) => {
          const plotRows = 5;
          const totalLen = world.hallDepth + 24;
          const plotLen = totalLen / plotRows;
          return (
            <group key={`rice-fields-${sideSign}`}>
              {[0, 1].map((col) => {
                const centerX = sideSign * (halfW + 31 + col * 19);
                return Array.from({ length: plotRows }).map((_, row) => {
                  const centerZ = -totalLen / 2 + (row + 0.5) * plotLen;
                  const isRipe = (row + col + (sideSign > 0 ? 1 : 0)) % 2 === 0;
                  return (
                    <group key={`paddy-${col}-${row}`} position={[centerX, 0, centerZ]}>
                      {/* Earthen paddy dike border (slightly raised for crisp depth) */}
                      <mesh position={[0, 0.06, 0]} material={RICE_BUND_MAT}>
                        <boxGeometry args={[18.5, 0.12, plotLen - 0.28]} />
                      </mesh>
                      {/* Lush green or golden ripe rice crop bed */}
                      <mesh position={[0, 0.15, 0]} material={isRipe ? RICE_FIELD_RIPE_MAT : RICE_FIELD_GREEN_MAT}>
                        <boxGeometry args={[16.8, 0.18, plotLen - 1.75]} />
                      </mesh>
                      {/* Raised crop furrow ridges so rice paddies have real texture & depth */}
                      {[-5.6, -2.8, 0, 2.8, 5.6].map((rx, ri) => (
                        <mesh
                          key={`furrow-${ri}`}
                          position={[rx, 0.28, 0]}
                        >
                          <boxGeometry args={[1.35, 0.12, plotLen - 2.3]} />
                          <meshStandardMaterial
                            color={isRipe ? (ri % 2 === 0 ? '#eab308' : '#ca8a04') : ri % 2 === 0 ? '#65a30d' : '#4d7c0f'}
                            roughness={0.95}
                          />
                        </mesh>
                      ))}
                    </group>
                  );
                });
              })}
            </group>
          );
        })}
      </group>
    );
  }
);
