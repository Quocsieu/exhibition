import React, { useMemo } from 'react';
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
        hemiGround: '#d9f99d',
        hemiIntensity: 0.85,
        sunIntensity: 1.32,
        sunColor: '#fffbeb',
        floorTint: '#f5d0c5',
        apronColor: '#84cc16',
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
        hemiGround: '#a7f3d0',
        hemiIntensity: 0.86,
        sunIntensity: 1.35,
        sunColor: '#fffbeb',
        floorTint: '#fde68a',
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

/** Village lotus pond with raised earthen bank, multi-petal lotus blooms & lakeside reeds */
const VillageLotusPond: React.FC<{
  position: [number, number, number];
  radius?: number;
}> = React.memo(({ position, radius = 7.2 }) => (
  <group position={position}>
    {/* Soft earthen bank ring + accent river rocks */}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]} material={RICE_BUND_MAT}>
      <ringGeometry args={[radius - 0.15, radius + 1.05, 28]} />
    </mesh>
    {/* Pond water surface */}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]} material={LOTUS_POND_MAT}>
      <circleGeometry args={[radius, 28]} />
    </mesh>
    {/* Multi-layered lotus pads & pink-gold lotus blossoms */}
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
    ].map(([lx, lz], i) => (
      <group key={i} position={[lx, 0.06, lz]} rotation={[0, i * 1.1, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} material={LOTUS_LEAF_MAT}>
          <circleGeometry args={[0.68 + (i % 3) * 0.14, 14, 0, Math.PI * 1.85]} />
        </mesh>
        {i % 2 === 0 && (
          <group position={[0.12, 0.08, 0.08]}>
            <mesh position={[0, 0.06, 0]} material={LOTUS_FLOWER_MAT}>
              <coneGeometry args={[0.28, 0.24, 7]} />
            </mesh>
            <mesh position={[0, 0.14, 0]} rotation={[0, 0.45, 0]} material={LOTUS_FLOWER_MAT}>
              <coneGeometry args={[0.19, 0.22, 7]} />
            </mesh>
            <mesh position={[0, 0.22, 0]} material={LOTUS_CENTER_MAT}>
              <sphereGeometry args={[0.075, 6, 5]} />
            </mesh>
          </group>
        )}
      </group>
    ))}
    {/* Lakeside reeds & cattails framing the pond bank */}
    {[0.4, 1.35, 2.6, 3.9, 5.1].map((ang, ri) => {
      const rx = Math.cos(ang) * (radius + 0.15);
      const rz = Math.sin(ang) * (radius + 0.15);
      return (
        <group key={`reed-${ri}`} position={[rx, 0, rz]}>
          {[
            [0, 0, 1.35, 0.08],
            [0.24, 0.18, 1.15, -0.1],
            [-0.2, 0.22, 1.25, 0.12],
          ].map(([ox, oz, h, tilt], si) => (
            <group key={si} position={[ox, 0, oz]} rotation={[tilt, 0, tilt * 0.7]}>
              <mesh position={[0, h * 0.5, 0]} material={REED_STALK_MAT}>
                <cylinderGeometry args={[0.025, 0.035, h, 5]} />
              </mesh>
              {si === 0 && (
                <mesh position={[0, h * 0.88, 0]} material={REED_HEAD_MAT}>
                  <cylinderGeometry args={[0.052, 0.052, 0.26, 6]} />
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
          {/* Hybrid LOD skyline: detailed GLB within 68m, 1-draw-call matching blocks farther down */}
          {Array.from({ length: buildingCountPerSide }).map((_, idx) => {
            const z = -halfD + 12 + idx * ((world.hallDepth - 24) / Math.max(1, buildingCountPerSide - 1));
            const hLeft = 18 + ((idx * 5) % 8);
            const hRight = 19 + ((idx * 7) % 8);
            const wMatL = CITY_WALL_MATS[idx % CITY_WALL_MATS.length];
            const wMatR = CITY_WALL_MATS[(idx + 1) % CITY_WALL_MATS.length];
            const nearLeft = !lowDetail && isNearPlayer(-halfW - 14, z, 68);
            const nearRight = !lowDetail && isNearPlayer(halfW + 14, z, 68);
            return (
              <React.Fragment key={`bldg-${idx}`}>
                {nearLeft ? (
                  <V27PlazaGlb
                    url="/models/env/nguyen_hue_stree/pink-apartment.glb"
                    position={[-halfW - 14, 0, z]}
                    rotation={[0, Math.PI / 2, 0]}
                    targetHeight={hLeft}
                    disableShadows
                  />
                ) : (
                  <mesh position={[-halfW - 14, hLeft / 2, z]} material={wMatL}>
                    <boxGeometry args={[12, hLeft, 16]} />
                  </mesh>
                )}
                {nearRight ? (
                  <V27PlazaGlb
                    url="/models/env/nguyen_hue_stree/pink-apartment.glb"
                    position={[halfW + 14, 0, z]}
                    rotation={[0, -Math.PI / 2, 0]}
                    targetHeight={hRight}
                    disableShadows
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
                    </group>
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
                        <VillageHaystack
                          position={[-halfW - 6.4, 0, midZ]}
                          scale={0.95 + (idx % 3) * 0.1}
                        />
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
                        <VillageHaystack
                          position={[halfW + 6.4, 0, midZ]}
                          scale={0.95 + (idx % 3) * 0.1}
                        />
                      ) : (
                        <VillageClayJars position={[halfW + 5.5, 0, midZ]} rotationY={idx * 0.9} />
                      ))}
                  </>
                )}
              </React.Fragment>
            );
          })}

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
                      {/* Earthen paddy dike border */}
                      <mesh position={[0, 0.04, 0]} material={RICE_BUND_MAT}>
                        <boxGeometry args={[18.2, 0.08, plotLen - 0.35]} />
                      </mesh>
                      {/* Lush green or golden ripe rice crop bed */}
                      <mesh position={[0, 0.14, 0]} material={isRipe ? RICE_FIELD_RIPE_MAT : RICE_FIELD_GREEN_MAT}>
                        <boxGeometry args={[16.8, 0.2, plotLen - 1.75]} />
                      </mesh>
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
