import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { V28EnvironmentTheme, V28ExhibitionVersionDetail } from '../../../services/v28Api';

export interface EnvironmentThemeProps {
  world: V28ExhibitionVersionDetail;
  halfW: number;
  halfD: number;
  playerX: number;
  playerZ: number;
  lowDetail: boolean;
  isNearPlayer: (x: number, z: number, maxDist?: number) => boolean;
}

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

export const CLOUD_MAT = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.88 });

export const TRUNK_MAT = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.88 });

export const PALM_FROND_MAT = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.72 });

export const LOTUS_POND_MAT = new THREE.MeshStandardMaterial({
  color: '#0ea5e9',
  roughness: 0.2,
  metalness: 0.1,
  transparent: true,
  opacity: 0.88,
});

export function createCountrysideCanvasTex(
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

export const VILLAGE_CLAY_TEX = createCountrysideCanvasTex(128, 128, 2, 1, (ctx, w, h) => {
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

export const CLAY_JAR_MAT = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  map: VILLAGE_CLAY_TEX ?? undefined,
  roughness: 0.36,
  metalness: 0.08,
});

export const HOI_AN_WOOD_MAT = new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.72 });

export const HOI_AN_GOLD_MAT = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.35, metalness: 0.55 });

export const PINE_LEAF_MAT = new THREE.MeshStandardMaterial({ color: '#166534', roughness: 0.82 });

export const MorningClouds: React.FC<{ spreadX: number; spreadZ: number }> = React.memo(({ spreadX, spreadZ }) => {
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

export const CoconutPalm: React.FC<{ position: [number, number, number]; scale?: number }> = React.memo(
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

export const RABBIT_WHITE_MAT = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.88 });

export const CHICKEN_CHICK_MAT = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.88, metalness: 0.0 });

export const CHICKEN_EYE_MAT = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.2, metalness: 0.1 });

export const CHICKEN_BEAK_GEOM = new THREE.ConeGeometry(0.022, 0.068, 6);
