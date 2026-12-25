import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { V27PlazaGlb } from '../V27VisualKit';
import { type EnvironmentThemeProps, MorningClouds, CoconutPalm, RABBIT_WHITE_MAT, CHICKEN_CHICK_MAT, CHICKEN_EYE_MAT } from './envShared';

const BOAT_WOOD_MAT = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.82 });

const FRUIT_CARGO_MATS = [
  new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.7 }),
  new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.7 }),
  new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.7 }),
];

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

const DOG_NECK_GEOM = new THREE.CapsuleGeometry(0.088, 0.16, 6, 10);

const DOG_HEAD_GEOM = new THREE.SphereGeometry(0.125, 14, 12);

const DOG_SNOUT_GEOM = new THREE.CapsuleGeometry(0.048, 0.11, 6, 10);

const DOG_EAR_GEOM = new THREE.ConeGeometry(0.05, 0.115, 6);

const DOG_LEG_GEOM = new THREE.CapsuleGeometry(0.028, 0.2, 6, 10);

const DOG_PAW_GEOM = new THREE.SphereGeometry(0.036, 10, 8);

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

export const MekongEnv: React.FC<EnvironmentThemeProps> = React.memo(
  ({ world, halfW, halfD, playerX, playerZ, lowDetail, isNearPlayer }) => {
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
);

export default MekongEnv;
