import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { V27PlazaGlb } from '../V27VisualKit';
import { type EnvironmentThemeProps, LOTUS_POND_MAT, HOI_AN_WOOD_MAT, HOI_AN_GOLD_MAT, MorningClouds, CHICKEN_EYE_MAT, CHICKEN_BEAK_GEOM } from './envShared';

const HOI_AN_WALL_MAT = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.78 });

const HOI_AN_ROOF_MAT = new THREE.MeshStandardMaterial({ color: '#7c2d12', roughness: 0.8 });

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

export const HoiAnEnv: React.FC<EnvironmentThemeProps> = React.memo(
  ({ world, halfW, halfD, playerX, playerZ, lowDetail, isNearPlayer }) => {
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
                        url="/models/env/hoi_an_old_town/hoian_house_opt.glb"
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
                        url="/models/env/hoi_an_old_town/hoian_house_opt.glb"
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
);

export default HoiAnEnv;
