import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { V27PlazaGlb } from '../V27VisualKit';
import { type EnvironmentThemeProps, TRUNK_MAT, PINE_LEAF_MAT, MorningClouds, RABBIT_WHITE_MAT, CHICKEN_EYE_MAT } from './envShared';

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

export const DaLatEnv: React.FC<EnvironmentThemeProps> = React.memo(
  ({ world, halfW, halfD, playerX, playerZ, lowDetail, isNearPlayer }) => {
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
);

export default DaLatEnv;
