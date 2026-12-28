import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Billboard } from '@react-three/drei';
import * as THREE from 'three';
import type { PlayerTransform } from '../controls/useClickToMove';
import { createAvatarNametagTexture } from './sceneTextures';

export interface AvatarProps {
  name: string;
  color: string;
  position?: [number, number, number];
  rotationY?: number;
  state?: 'idle' | 'walk';
  liveTransform?: () => {
    x: number;
    y?: number;
    z: number;
    rotationY: number;
    state: 'idle' | 'walk';
  } | undefined;
  isSelf?: boolean;
  activeBoothName?: string | null;
  showNameTag?: boolean;
}

// ============================================================================
// Shared Module-Level Geometries across all local & remote players (PERF-04)
// Modern Stylized 3D Character Proportions & Sculpted Silhouettes
// ============================================================================
const CONTACT_SHADOW_GEOM = new THREE.CircleGeometry(0.42, 24);
const SELF_RING_GEOM = new THREE.RingGeometry(0.5, 0.64, 32);
const SELF_ARROW_GEOM = new THREE.CircleGeometry(0.14, 3);

// Legs & Stylized Sneakers
const THIGH_GEOM = new THREE.CapsuleGeometry(0.088, 0.16, 8, 14);
const CALF_GEOM = new THREE.CapsuleGeometry(0.074, 0.16, 8, 14);
const ANKLE_CUFF_GEOM = new THREE.TorusGeometry(0.074, 0.016, 8, 16);
const SHOE_COLLAR_GEOM = new THREE.CylinderGeometry(0.068, 0.076, 0.05, 14);
const SHOE_UPPER_GEOM = new THREE.CapsuleGeometry(0.078, 0.12, 8, 14);
const SHOE_STRIPE_GEOM = new THREE.BoxGeometry(0.164, 0.032, 0.11);
const SHOE_SOLE_GEOM = new THREE.CapsuleGeometry(0.086, 0.13, 8, 14);

// Pelvis, Belt & Youthful Rounded Hoodie Torso (zero z-fighting / zero clipping)
const PELVIS_GEOM = new THREE.CylinderGeometry(0.205, 0.19, 0.14, 20);
const BELT_GEOM = new THREE.CylinderGeometry(0.21, 0.21, 0.042, 20);
const BUCKLE_GEOM = new THREE.BoxGeometry(0.065, 0.048, 0.024);
const TORSO_BODY_GEOM = new THREE.CapsuleGeometry(0.215, 0.23, 12, 24);
const SHOULDER_JOINT_GEOM = new THREE.SphereGeometry(0.074, 14, 14);
const HOODIE_POCKET_GEOM = new THREE.CapsuleGeometry(0.058, 0.145, 8, 14);
const COLLAR_GEOM = new THREE.TorusGeometry(0.105, 0.028, 10, 24);
const HEM_GEOM = new THREE.TorusGeometry(0.192, 0.026, 10, 24);
const HOODIE_STRING_GEOM = new THREE.CapsuleGeometry(0.008, 0.085, 4, 8);
const CHEST_BADGE_GEOM = new THREE.BoxGeometry(0.052, 0.03, 0.012);

// Expo VIP Lanyard, ID Badge & Compact Designer Daypack
const LANYARD_STRAP_GEOM = new THREE.BoxGeometry(0.018, 0.23, 0.012);
const BADGE_HOLDER_GEOM = new THREE.BoxGeometry(0.11, 0.145, 0.018);
const BADGE_PASS_GEOM = new THREE.BoxGeometry(0.092, 0.115, 0.012);
const DAYPACK_BODY_GEOM = new THREE.CapsuleGeometry(0.122, 0.135, 10, 16);
const DAYPACK_POCKET_GEOM = new THREE.BoxGeometry(0.19, 0.115, 0.048);
const DAYPACK_TAB_GEOM = new THREE.BoxGeometry(0.075, 0.024, 0.028);

// Arms, Sleeves & Hands
const UPPER_ARM_GEOM = new THREE.CapsuleGeometry(0.072, 0.16, 8, 14);
const SLEEVE_CUFF_GEOM = new THREE.TorusGeometry(0.068, 0.015, 8, 14);
const FOREARM_GEOM = new THREE.CapsuleGeometry(0.058, 0.13, 8, 12);
const HAND_GEOM = new THREE.SphereGeometry(0.062, 12, 12);

// Neck, Sculpted Head, Facial Features & Volumetric Layered Hair
const NECK_GEOM = new THREE.CylinderGeometry(0.076, 0.088, 0.13, 14);
const HEAD_GEOM = new THREE.SphereGeometry(0.235, 24, 20);
const EAR_GEOM = new THREE.SphereGeometry(0.046, 10, 10);
const EYE_GEOM = new THREE.SphereGeometry(0.027, 12, 12);
const EYE_SHINE_GEOM = new THREE.SphereGeometry(0.009, 8, 8);
const BROW_GEOM = new THREE.CapsuleGeometry(0.011, 0.044, 4, 8);
const NOSE_GEOM = new THREE.SphereGeometry(0.022, 10, 10);
const SMILE_GEOM = new THREE.TorusGeometry(0.038, 0.008, 8, 16, Math.PI);
const BLUSH_GEOM = new THREE.CircleGeometry(0.028, 12);

const HAIR_CROWN_GEOM = new THREE.SphereGeometry(
  0.246,
  22,
  18,
  0,
  Math.PI * 2,
  0,
  Math.PI * 0.54
);
const HAIR_BACK_GEOM = new THREE.CapsuleGeometry(0.152, 0.14, 10, 16);
const HAIR_TOP_GEOM = new THREE.CapsuleGeometry(0.092, 0.16, 8, 14);
const HAIR_FRINGE_GEOM = new THREE.CapsuleGeometry(0.066, 0.2, 8, 14);
const HAIR_SIDE_GEOM = new THREE.CapsuleGeometry(0.05, 0.11, 6, 10);

export const AVATAR_NAMETAG_SIZE: [number, number] = [1.04, 0.26];
export const AVATAR_NAMETAG_OFFSET_Y = 2.02;

const NAMETAG_PLANE_GEOM = new THREE.PlaneGeometry(
  AVATAR_NAMETAG_SIZE[0],
  AVATAR_NAMETAG_SIZE[1]
);

/**
 * Computes bounded distance-aware scale and opacity for visitor nametags so they stay
 * legible up close, subtle for the local player, and compact/non-cluttered when far away.
 */
export function computeAvatarNametagVisualState(
  cameraDistance: number,
  isSelf: boolean,
  isOrthographic = false,
  orthoZoom = 34
): { scale: number; opacity: number } {
  if (isOrthographic) {
    const zoomNorm = THREE.MathUtils.clamp((orthoZoom - 14) / (46 - 14), 0, 1);
    const base = isSelf ? 0.84 : 0.9;
    const scale = Number((base * THREE.MathUtils.lerp(0.74, 1.0, zoomNorm)).toFixed(3));
    const opacity = Number(
      (orthoZoom < 22 ? 0.56 : isSelf ? 0.82 : 0.9).toFixed(3)
    );
    return { scale, opacity };
  }

  const d = Math.max(1, Number.isFinite(cameraDistance) ? cameraDistance : 6);
  const nearBase = isSelf ? 0.85 : 0.96;

  if (d <= 7) {
    return {
      scale: nearBase,
      opacity: isSelf ? 0.84 : 0.94,
    };
  }
  if (d <= 22) {
    const t = (d - 7) / (22 - 7);
    return {
      scale: Number(THREE.MathUtils.lerp(nearBase, 0.78, t).toFixed(3)),
      opacity: Number(THREE.MathUtils.lerp(isSelf ? 0.84 : 0.94, 0.84, t).toFixed(3)),
    };
  }
  const farT = THREE.MathUtils.clamp((d - 22) / (42 - 22), 0, 1);
  return {
    scale: Number(THREE.MathUtils.lerp(0.78, 0.62, farT).toFixed(3)),
    opacity: Number(THREE.MathUtils.lerp(0.84, 0.42, farT).toFixed(3)),
  };
}

// ============================================================================
// Shared Module-Level Materials across all players
// ============================================================================
const CONTACT_SHADOW_MAT = new THREE.MeshBasicMaterial({
  color: '#0f172a',
  transparent: true,
  opacity: 0.36,
});
const SELF_RING_MAT = new THREE.MeshBasicMaterial({
  color: '#38bdf8',
  transparent: true,
  opacity: 0.9,
});
const CYAN_BASIC_MAT = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
const WHITE_BASIC_MAT = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const SWIPE_ARROW_MAT = new THREE.MeshBasicMaterial({ color: '#10b981', toneMapped: false });

const SKIN_MAT = new THREE.MeshStandardMaterial({
  color: '#f5cbb0',
  roughness: 0.52,
  metalness: 0.02,
});
const HAIR_MAT = new THREE.MeshStandardMaterial({
  color: '#2b1d16',
  roughness: 0.56,
  metalness: 0.06,
});
const EYE_DARK_MAT = new THREE.MeshStandardMaterial({
  color: '#0f172a',
  roughness: 0.2,
  metalness: 0.1,
});
const SMILE_MAT = new THREE.MeshStandardMaterial({
  color: '#b45309',
  roughness: 0.5,
});
const BLUSH_MAT = new THREE.MeshBasicMaterial({
  color: '#f472b6',
  transparent: true,
  opacity: 0.28,
});

const TROUSER_MAT = new THREE.MeshStandardMaterial({
  color: '#1e293b',
  roughness: 0.64,
  metalness: 0.05,
});
const BELT_LEATHER_MAT = new THREE.MeshStandardMaterial({
  color: '#5c3a21',
  roughness: 0.48,
  metalness: 0.12,
});
const BUCKLE_METAL_MAT = new THREE.MeshStandardMaterial({
  color: '#e2e8f0',
  roughness: 0.25,
  metalness: 0.82,
});
const WHITE_SHIRT_MAT = new THREE.MeshStandardMaterial({
  color: '#f8fafc',
  roughness: 0.46,
  metalness: 0.02,
});
const DAYPACK_MAT = new THREE.MeshStandardMaterial({
  color: '#334155',
  roughness: 0.54,
  metalness: 0.12,
});
const SHOE_MAT = new THREE.MeshStandardMaterial({
  color: '#f8fafc',
  roughness: 0.38,
  metalness: 0.05,
});
const SOLE_MAT = new THREE.MeshStandardMaterial({
  color: '#cbd5e1',
  roughness: 0.55,
  metalness: 0.04,
});

export const AvatarCharacter: React.FC<AvatarProps> = React.memo(
  ({
    name,
    color,
    position = [0, 0, 17.5],
    rotationY = Math.PI,
    state = 'idle',
    liveTransform,
    isSelf = false,
    activeBoothName,
    showNameTag = true,
  }) => {
    const groupRef = useRef<THREE.Group>(null);
    const bodyRef = useRef<THREE.Group>(null);
    const headRef = useRef<THREE.Group>(null);
    const leftLegPivotRef = useRef<THREE.Group>(null);
    const rightLegPivotRef = useRef<THREE.Group>(null);
    const leftArmPivotRef = useRef<THREE.Group>(null);
    const rightArmPivotRef = useRef<THREE.Group>(null);
    const leftEyeRef = useRef<THREE.Mesh>(null);
    const rightEyeRef = useRef<THREE.Mesh>(null);
    const contactShadowRef = useRef<THREE.Mesh>(null);
    const nametagGroupRef = useRef<THREE.Group>(null);
    const nametagMatRef = useRef<THREE.MeshBasicMaterial>(null);

    const initialLive = liveTransform?.();
    const startX = initialLive ? initialLive.x : position[0];
    const startZ = initialLive ? initialLive.z : position[2];
    const targetPos = useRef(new THREE.Vector3(startX, 0, startZ));

    const outfitMat = useMemo(
      () =>
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.44,
          metalness: 0.08,
        }),
      [color]
    );

    useEffect(() => {
      return () => {
        outfitMat.dispose();
      };
    }, [outfitMat]);

    const nametagTexture = useMemo(
      () =>
        createAvatarNametagTexture({
          name,
          color,
          isSelf,
          activeBoothName,
        }),
      [name, color, isSelf, activeBoothName]
    );

    useEffect(() => {
      return () => {
        nametagTexture.dispose();
      };
    }, [nametagTexture]);

    useFrame(({ camera, clock }, delta) => {
      if (!groupRef.current) return;

      const live = liveTransform?.();
      const nextX = live ? live.x : position[0];
      const nextY = live?.y ?? 0;
      const nextZ = live ? live.z : position[2];
      const nextRotY = live ? live.rotationY : rotationY;
      const nextState = live ? live.state : state;

      targetPos.current.set(nextX, 0, nextZ);

      if (isSelf) {
        groupRef.current.position.copy(targetPos.current);
      } else {
        const distSq = groupRef.current.position.distanceToSquared(targetPos.current);
        if (distSq > 36) {
          groupRef.current.position.copy(targetPos.current);
        } else {
          groupRef.current.position.lerp(targetPos.current, Math.min(1, delta * 14));
        }
      }

      const currentRot = groupRef.current.rotation.y;
      let diff = nextRotY - currentRot;
      while (diff < -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;
      groupRef.current.rotation.y += diff * Math.min(1, delta * 16);

      const t = clock.getElapsedTime();
      const isAirborne = nextY > 0.02;
      if (isAirborne) {
        if (bodyRef.current) {
          bodyRef.current.position.y = nextY;
          bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, -0.06, 0.25);
        }
        if (leftLegPivotRef.current) leftLegPivotRef.current.rotation.x = THREE.MathUtils.lerp(leftLegPivotRef.current.rotation.x, 0.35, 0.25);
        if (rightLegPivotRef.current) rightLegPivotRef.current.rotation.x = THREE.MathUtils.lerp(rightLegPivotRef.current.rotation.x, -0.25, 0.25);
        if (leftArmPivotRef.current) leftArmPivotRef.current.rotation.x = THREE.MathUtils.lerp(leftArmPivotRef.current.rotation.x, -0.55, 0.25);
        if (rightArmPivotRef.current) rightArmPivotRef.current.rotation.x = THREE.MathUtils.lerp(rightArmPivotRef.current.rotation.x, -0.55, 0.25);
        if (contactShadowRef.current) {
          const shadowScale = Math.max(0.45, 1 - nextY * 0.48);
          contactShadowRef.current.scale.set(shadowScale, shadowScale, 1);
        }
      } else if (nextState === 'walk') {
        const cycle = t * 11.2;
        const swing = Math.sin(cycle) * 0.58;
        const bounce = Math.abs(Math.sin(cycle)) * 0.068;

        if (bodyRef.current) {
          bodyRef.current.position.y = bounce;
          bodyRef.current.rotation.x = THREE.MathUtils.lerp(
            bodyRef.current.rotation.x,
            0.065,
            0.2
          );
          bodyRef.current.rotation.y = Math.sin(cycle) * 0.045;
        }
        if (leftLegPivotRef.current) leftLegPivotRef.current.rotation.x = swing;
        if (rightLegPivotRef.current) rightLegPivotRef.current.rotation.x = -swing;
        if (leftArmPivotRef.current) leftArmPivotRef.current.rotation.x = -swing * 0.76;
        if (rightArmPivotRef.current) rightArmPivotRef.current.rotation.x = swing * 0.76;
        if (headRef.current) {
          headRef.current.rotation.y = -Math.sin(cycle) * 0.04;
        }
        if (contactShadowRef.current) {
          const shadowScale = 1 - bounce * 1.3;
          contactShadowRef.current.scale.set(shadowScale, shadowScale, 1);
        }
      } else {
        const breath = Math.sin(t * 2.4) * 0.02;
        if (bodyRef.current) {
          bodyRef.current.position.y = breath;
          bodyRef.current.rotation.x = THREE.MathUtils.lerp(
            bodyRef.current.rotation.x,
            0,
            0.18
          );
          bodyRef.current.rotation.y = THREE.MathUtils.lerp(
            bodyRef.current.rotation.y,
            0,
            0.18
          );
        }
        if (leftLegPivotRef.current) {
          leftLegPivotRef.current.rotation.x = THREE.MathUtils.lerp(
            leftLegPivotRef.current.rotation.x,
            0,
            0.2
          );
        }
        if (rightLegPivotRef.current) {
          rightLegPivotRef.current.rotation.x = THREE.MathUtils.lerp(
            rightLegPivotRef.current.rotation.x,
            0,
            0.2
          );
        }
        if (leftArmPivotRef.current) {
          leftArmPivotRef.current.rotation.x = THREE.MathUtils.lerp(
            leftArmPivotRef.current.rotation.x,
            Math.sin(t * 1.8) * 0.035,
            0.18
          );
        }
        if (rightArmPivotRef.current) {
          rightArmPivotRef.current.rotation.x = THREE.MathUtils.lerp(
            rightArmPivotRef.current.rotation.x,
            -Math.sin(t * 1.8) * 0.035,
            0.18
          );
        }
        if (headRef.current) {
          headRef.current.rotation.y = THREE.MathUtils.lerp(
            headRef.current.rotation.y,
            Math.sin(t * 1.1) * 0.1,
            0.12
          );
        }
        if (contactShadowRef.current) {
          contactShadowRef.current.scale.set(1, 1, 1);
        }
      }

      if (nametagGroupRef.current && nametagMatRef.current) {
        const isOrtho = Boolean((camera as THREE.OrthographicCamera).isOrthographicCamera);
        const orthoZoom = isOrtho ? (camera as THREE.OrthographicCamera).zoom : 34;
        const camDist = camera.position.distanceTo(groupRef.current.position);
        const visual = computeAvatarNametagVisualState(camDist, isSelf, isOrtho, orthoZoom);
        nametagGroupRef.current.scale.setScalar(visual.scale);
        nametagMatRef.current.opacity = visual.opacity;
      }

      // Friendly natural eye blink every ~3.8s
      const blinkPhase = t % 3.8;
      const eyeScaleY = blinkPhase > 3.64 && blinkPhase < 3.76 ? 0.14 : 1.15;
      if (leftEyeRef.current) leftEyeRef.current.scale.y = eyeScaleY;
      if (rightEyeRef.current) rightEyeRef.current.scale.y = eyeScaleY;
    });

    return (
      <group
        ref={groupRef}
        name={isSelf ? 'local-player-avatar' : 'remote-player-avatar'}
        position={[startX, 0, startZ]}
      >
        {/* Ground Contact Shadow Disc */}
        <mesh
          ref={contactShadowRef}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.022, 0]}
          geometry={CONTACT_SHADOW_GEOM}
          material={CONTACT_SHADOW_MAT}
        />

        {/* Self Player Selection Ring & Integrated 2-Way Swipe Arrows (front + back of ring) */}
        {isSelf && (
          <group position={[0, 0.028, 0]}>
            <mesh
              rotation={[-Math.PI / 2, 0, 0]}
              geometry={SELF_RING_GEOM}
              material={SELF_RING_MAT}
            />
            {/* Front arrow pointing UP (+Z, toward booth) */}
            <mesh
              rotation={[-Math.PI / 2, 0, -Math.PI / 2]}
              position={[0, 0.006, 0.86]}
              scale={[1.45, 1.45, 1]}
              geometry={SELF_ARROW_GEOM}
              material={SWIPE_ARROW_MAT}
            />
            {/* Rear arrow pointing DOWN (-Z, toward viewer) */}
            <mesh
              rotation={[-Math.PI / 2, 0, Math.PI / 2]}
              position={[0, 0.006, -0.86]}
              scale={[1.45, 1.45, 1]}
              geometry={SELF_ARROW_GEOM}
              material={SWIPE_ARROW_MAT}
            />
          </group>
        )}

        {/* Articulated Modern Stylized 3D Character Hierarchy (click self avatar -> recenter in front of last booth) */}
        <group
          ref={bodyRef}
          onClick={
            isSelf
              ? (e) => {
                  e.stopPropagation();
                  window.dispatchEvent(new CustomEvent('v28-recenter-last-booth'));
                }
              : undefined
          }
          onPointerOver={
            isSelf
              ? (e) => {
                  e.stopPropagation();
                  document.body.style.cursor = 'pointer';
                }
              : undefined
          }
          onPointerOut={
            isSelf
              ? () => {
                  document.body.style.cursor = 'auto';
                }
              : undefined
          }
        >
          {/* Left Leg Pivot */}
          <group ref={leftLegPivotRef} position={[-0.125, 0.62, 0]}>
            <mesh position={[0, -0.14, 0]} geometry={THIGH_GEOM} material={TROUSER_MAT} />
            <mesh position={[0, -0.34, 0]} geometry={CALF_GEOM} material={TROUSER_MAT} />
            <mesh
              position={[0, -0.44, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              geometry={ANKLE_CUFF_GEOM}
              material={TROUSER_MAT}
            />
            <mesh position={[0, -0.475, 0.005]} geometry={SHOE_COLLAR_GEOM} material={outfitMat} />
            <mesh
              position={[0, -0.515, 0.035]}
              rotation={[Math.PI / 2, 0, 0]}
              geometry={SHOE_UPPER_GEOM}
              material={SHOE_MAT}
            />
            <mesh position={[0, -0.52, 0.03]} geometry={SHOE_STRIPE_GEOM} material={outfitMat} />
            <mesh
              position={[0, -0.568, 0.035]}
              rotation={[Math.PI / 2, 0, 0]}
              scale={[1.02, 1.0, 0.44]}
              geometry={SHOE_SOLE_GEOM}
              material={SOLE_MAT}
            />
          </group>

          {/* Right Leg Pivot */}
          <group ref={rightLegPivotRef} position={[0.125, 0.62, 0]}>
            <mesh position={[0, -0.14, 0]} geometry={THIGH_GEOM} material={TROUSER_MAT} />
            <mesh position={[0, -0.34, 0]} geometry={CALF_GEOM} material={TROUSER_MAT} />
            <mesh
              position={[0, -0.44, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              geometry={ANKLE_CUFF_GEOM}
              material={TROUSER_MAT}
            />
            <mesh position={[0, -0.475, 0.005]} geometry={SHOE_COLLAR_GEOM} material={outfitMat} />
            <mesh
              position={[0, -0.515, 0.035]}
              rotation={[Math.PI / 2, 0, 0]}
              geometry={SHOE_UPPER_GEOM}
              material={SHOE_MAT}
            />
            <mesh position={[0, -0.52, 0.03]} geometry={SHOE_STRIPE_GEOM} material={outfitMat} />
            <mesh
              position={[0, -0.568, 0.035]}
              rotation={[Math.PI / 2, 0, 0]}
              scale={[1.02, 1.0, 0.44]}
              geometry={SHOE_SOLE_GEOM}
              material={SOLE_MAT}
            />
          </group>

          {/* Pelvis & Tailored Leather Belt */}
          <mesh
            position={[0, 0.62, 0]}
            scale={[1.05, 1, 0.76]}
            geometry={PELVIS_GEOM}
            material={TROUSER_MAT}
          />
          <mesh
            position={[0, 0.685, 0]}
            scale={[1.05, 1, 0.76]}
            geometry={BELT_GEOM}
            material={BELT_LEATHER_MAT}
          />
          <mesh position={[0, 0.685, 0.162]} geometry={BUCKLE_GEOM} material={BUCKLE_METAL_MAT} />

          {/* Youthful Dynamic-Color Chibi Hoodie (zero clipping / zero z-fighting) */}
          <mesh
            position={[0, 0.94, 0]}
            scale={[1.08, 1, 0.84]}
            castShadow
            geometry={TORSO_BODY_GEOM}
            material={outfitMat}
          />
          {/* Crisp White Ribbed Collar & Hem */}
          <mesh
            position={[0, 1.20, 0]}
            rotation={[Math.PI / 2 + 0.08, 0, 0]}
            scale={[1.05, 0.96, 1]}
            geometry={COLLAR_GEOM}
            material={WHITE_SHIRT_MAT}
          />
          <mesh
            position={[0, 0.72, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[1.08, 0.86, 1]}
            geometry={HEM_GEOM}
            material={WHITE_SHIRT_MAT}
          />
          {/* Hoodie Drawstrings attached neatly to collar */}
          <mesh
            position={[-0.042, 1.125, 0.184]}
            rotation={[0.08, 0, 0.05]}
            geometry={HOODIE_STRING_GEOM}
            material={WHITE_SHIRT_MAT}
          />
          <mesh
            position={[0.042, 1.125, 0.184]}
            rotation={[0.08, 0, -0.05]}
            geometry={HOODIE_STRING_GEOM}
            material={WHITE_SHIRT_MAT}
          />
          {/* Cute Rounded Front Kangaroo Pocket */}
          <mesh
            position={[0, 0.81, 0.165]}
            rotation={[0, 0, Math.PI / 2]}
            scale={[0.82, 1, 0.42]}
            geometry={HOODIE_POCKET_GEOM}
            material={outfitMat}
          />
          {/* Subtle White Chest Emblem Patch */}
          <mesh
            position={[0.09, 1.05, 0.178]}
            geometry={CHEST_BADGE_GEOM}
            material={WHITE_SHIRT_MAT}
          />

          {/* Compact Rounded Designer Daypack */}
          <mesh
            position={[0, 0.93, -0.205]}
            scale={[1.05, 1, 0.62]}
            geometry={DAYPACK_BODY_GEOM}
            material={DAYPACK_MAT}
          />
          <mesh
            position={[0, 0.85, -0.255]}
            geometry={DAYPACK_POCKET_GEOM}
            material={BELT_LEATHER_MAT}
          />
          <mesh position={[0, 0.98, -0.268]} geometry={DAYPACK_TAB_GEOM} material={outfitMat} />

          {/* Left Arm Pivot (swung cleanly OUTWARD -Z, tucked smooth shoulder) */}
          <group ref={leftArmPivotRef} position={[-0.228, 1.08, 0]} rotation={[0, 0, -0.14]}>
            <mesh position={[0.015, 0.0, 0]} geometry={SHOULDER_JOINT_GEOM} material={outfitMat} />
            <mesh position={[0, -0.105, 0]} geometry={UPPER_ARM_GEOM} material={outfitMat} />
            <mesh
              position={[0, -0.205, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              geometry={SLEEVE_CUFF_GEOM}
              material={WHITE_SHIRT_MAT}
            />
            <mesh position={[0, -0.285, 0.01]} geometry={FOREARM_GEOM} material={SKIN_MAT} />
            <mesh
              position={[0, -0.385, 0.015]}
              scale={[0.85, 1.08, 0.95]}
              geometry={HAND_GEOM}
              material={SKIN_MAT}
            />
          </group>

          {/* Right Arm Pivot (swung cleanly OUTWARD +Z, tucked smooth shoulder) */}
          <group ref={rightArmPivotRef} position={[0.228, 1.08, 0]} rotation={[0, 0, 0.14]}>
            <mesh position={[-0.015, 0.0, 0]} geometry={SHOULDER_JOINT_GEOM} material={outfitMat} />
            <mesh position={[0, -0.105, 0]} geometry={UPPER_ARM_GEOM} material={outfitMat} />
            <mesh
              position={[0, -0.205, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              geometry={SLEEVE_CUFF_GEOM}
              material={WHITE_SHIRT_MAT}
            />
            <mesh position={[0, -0.285, 0.01]} geometry={FOREARM_GEOM} material={SKIN_MAT} />
            <mesh
              position={[0, -0.385, 0.015]}
              scale={[0.85, 1.08, 0.95]}
              geometry={HAND_GEOM}
              material={SKIN_MAT}
            />
          </group>

          {/* Neck */}
          <mesh position={[0, 1.24, 0]} geometry={NECK_GEOM} material={SKIN_MAT} />

          {/* Sculpted Head, Friendly Face & Layered Stylized Hair (Primary Shadow Caster 2/2) */}
          <group ref={headRef} position={[0, 1.48, 0]}>
            <mesh
              castShadow
              scale={[0.96, 1.04, 0.96]}
              geometry={HEAD_GEOM}
              material={SKIN_MAT}
            />
            {/* Ears */}
            <mesh
              position={[-0.222, -0.01, -0.01]}
              scale={[0.55, 1.15, 0.8]}
              geometry={EAR_GEOM}
              material={SKIN_MAT}
            />
            <mesh
              position={[0.222, -0.01, -0.01]}
              scale={[0.55, 1.15, 0.8]}
              geometry={EAR_GEOM}
              material={SKIN_MAT}
            />

            {/* Expressive Friendly Eyes & Catchlights (auto-blinking) */}
            <mesh
              ref={leftEyeRef}
              position={[-0.078, 0.018, 0.218]}
              scale={[0.92, 1.15, 0.6]}
              geometry={EYE_GEOM}
              material={EYE_DARK_MAT}
            />
            <mesh
              ref={rightEyeRef}
              position={[0.078, 0.018, 0.218]}
              scale={[0.92, 1.15, 0.6]}
              geometry={EYE_GEOM}
              material={EYE_DARK_MAT}
            />
            <mesh
              position={[-0.071, 0.028, 0.232]}
              geometry={EYE_SHINE_GEOM}
              material={WHITE_BASIC_MAT}
            />
            <mesh
              position={[0.085, 0.028, 0.232]}
              geometry={EYE_SHINE_GEOM}
              material={WHITE_BASIC_MAT}
            />

            {/* Friendly Soft Eyebrows (gentle welcoming arch) */}
            <mesh
              position={[-0.078, 0.076, 0.216]}
              rotation={[0, -0.15, Math.PI / 2 + 0.06]}
              geometry={BROW_GEOM}
              material={HAIR_MAT}
            />
            <mesh
              position={[0.078, 0.076, 0.216]}
              rotation={[0, 0.15, Math.PI / 2 - 0.06]}
              geometry={BROW_GEOM}
              material={HAIR_MAT}
            />

            {/* Subtle Nose, Warm Smile & Cheek Blush */}
            <mesh
              position={[0, -0.014, 0.232]}
              scale={[0.85, 1, 1.15]}
              geometry={NOSE_GEOM}
              material={SKIN_MAT}
            />
            <mesh
              position={[0, -0.052, 0.224]}
              rotation={[Math.PI + 0.08, 0, 0]}
              geometry={SMILE_GEOM}
              material={SMILE_MAT}
            />
            <mesh
              position={[-0.128, -0.024, 0.204]}
              rotation={[0, -0.42, 0]}
              geometry={BLUSH_GEOM}
              material={BLUSH_MAT}
            />
            <mesh
              position={[0.128, -0.024, 0.204]}
              rotation={[0, 0.42, 0]}
              geometry={BLUSH_GEOM}
              material={BLUSH_MAT}
            />

            {/* Volumetric Layered Stylized Hair */}
            <mesh
              position={[0, 0.046, -0.024]}
              rotation={[-0.42, 0, 0]}
              castShadow
              geometry={HAIR_CROWN_GEOM}
              material={HAIR_MAT}
            />
            <mesh
              position={[0, -0.02, -0.105]}
              rotation={[0.22, 0, Math.PI / 2]}
              geometry={HAIR_BACK_GEOM}
              material={HAIR_MAT}
            />
            <mesh
              position={[0.01, 0.195, 0.03]}
              rotation={[0.18, 0.2, 1.42]}
              geometry={HAIR_TOP_GEOM}
              material={HAIR_MAT}
            />
            <mesh
              position={[0.02, 0.172, 0.165]}
              rotation={[0.32, 0.18, 1.38]}
              geometry={HAIR_FRINGE_GEOM}
              material={HAIR_MAT}
            />
            <mesh
              position={[-0.198, 0.025, 0.025]}
              rotation={[0.12, 0, 0.12]}
              geometry={HAIR_SIDE_GEOM}
              material={HAIR_MAT}
            />
            <mesh
              position={[0.198, 0.025, 0.025]}
              rotation={[0.12, 0, -0.12]}
              geometry={HAIR_SIDE_GEOM}
              material={HAIR_MAT}
            />
          </group>
        </group>

        {/* Compact 3D Floating Billboard Nametag */}
        {showNameTag && (
        <Billboard position={isSelf ? [0, 0.86, -0.26] : [0, AVATAR_NAMETAG_OFFSET_Y, 0]}>
          <group ref={nametagGroupRef}>
            <mesh geometry={NAMETAG_PLANE_GEOM} raycast={() => null}>
              <meshBasicMaterial
                ref={nametagMatRef}
                map={nametagTexture}
                transparent
                opacity={isSelf ? 0.84 : 0.94}
                depthWrite={false}
              />
            </mesh>
          </group>
        </Billboard>
        )}
      </group>
    );
  }
);

export interface LocalPlayerProps {
  name: string;
  color: string;
  x?: number;
  z?: number;
  rotationY?: number;
  state?: 'idle' | 'walk';
  transformRef?: React.MutableRefObject<PlayerTransform>;
  activeBoothName?: string | null;
}

export const LocalPlayer: React.FC<LocalPlayerProps> = React.memo(
  ({ name, color, x = 0, z = 17.5, rotationY = Math.PI, state = 'idle', transformRef, activeBoothName }) => {
    const readTransform = React.useCallback(
      () => transformRef?.current,
      [transformRef]
    );

    return (
      <AvatarCharacter
        name={name}
        color={color}
        position={[x, 0, z]}
        rotationY={rotationY}
        state={state}
        liveTransform={transformRef ? readTransform : undefined}
        isSelf
        activeBoothName={activeBoothName}
      />
    );
  }
);
