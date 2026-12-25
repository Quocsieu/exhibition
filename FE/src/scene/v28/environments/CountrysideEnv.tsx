import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { V27PlazaGlb } from '../V27VisualKit';
import { type EnvironmentThemeProps, TRUNK_MAT, LOTUS_POND_MAT, createCountrysideCanvasTex, CLAY_JAR_MAT, HOI_AN_WOOD_MAT, HOI_AN_GOLD_MAT, MorningClouds, CHICKEN_CHICK_MAT, CHICKEN_EYE_MAT, CHICKEN_BEAK_GEOM } from './envShared';

const FOLIAGE_MAT = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.78 });

const BAMBOO_MAT = new THREE.MeshStandardMaterial({ color: '#4d7c0f', roughness: 0.65 });

const TILE_ROOF_MAT = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.72 });

const BRICK_MAT = new THREE.MeshStandardMaterial({ color: '#c2410c', roughness: 0.86 });

const LOTUS_LEAF_MAT = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.68 });

const LOTUS_CENTER_MAT = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.55 });

const REED_STALK_MAT = new THREE.MeshStandardMaterial({ color: '#4d7c0f', roughness: 0.78 });

const REED_HEAD_MAT = new THREE.MeshStandardMaterial({ color: '#5c3317', roughness: 0.9 });

const CERAMIC_TEAPOT_MAT = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.32, metalness: 0.08 });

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

const CHICKEN_COMB_RED_MAT = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.55, metalness: 0.0 });

const CHICKEN_BEAK_LEG_MAT = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.65, metalness: 0.0 });

const CHICKEN_BODY_GEOM = new THREE.SphereGeometry(0.14, 12, 10);

const CHICKEN_NECK_GEOM = new THREE.CylinderGeometry(0.055, 0.088, 0.14, 10);

const CHICKEN_HEAD_GEOM = new THREE.SphereGeometry(0.068, 10, 8);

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

export const CountrysideEnv: React.FC<EnvironmentThemeProps> = React.memo(
  ({ world, halfW, halfD, playerX, playerZ, lowDetail, isNearPlayer }) => {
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

export default CountrysideEnv;
