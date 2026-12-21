import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { V28BoothPlacementView, V28ExhibitionVersionDetail } from '../../services/v28Api';
import { AvatarCharacter } from '../LocalPlayer';

interface AmbientVisitorSpec {
  id: string;
  name: string;
  color: string;
  kind: 'stroll' | 'browse';
  waypoints: Array<{ x: number; z: number }>;
  faceTarget?: { x: number; z: number };
  speed: number;
  startIndex: number;
  pauseMin: number;
  pauseMax: number;
}

interface VisitorRuntimeState {
  x: number;
  z: number;
  rotationY: number;
  state: 'idle' | 'walk';
  targetIdx: number;
  waitTimer: number;
  browseBoothIdx: number;
}

const AMBIENT_NAMES: ReadonlyArray<string> = [
  'Minh Anh',
  'Tuấn Kiệt',
  'Thu Hà',
  'Gia Huy',
  'Bảo Ngọc',
  'Hoàng Nam',
  'Khánh Linh',
  'Đức Anh',
  'Phương Thảo',
  'Quốc Bảo',
  'Lan Anh',
  'Hải Đăng',
  'Thảo Vy',
  'Minh Quân',
];

const AMBIENT_COLORS: ReadonlyArray<string> = [
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#06b6d4',
  '#f97316',
  '#14b8a6',
  '#6366f1',
  '#e11d48',
  '#84cc16',
  '#3b82f6',
  '#a855f7',
  '#ef4444',
];

const AmbientVisitorItem: React.FC<{
  spec: AmbientVisitorSpec;
  booths: ReadonlyArray<V28BoothPlacementView>;
  visible: boolean;
}> = React.memo(({ spec, booths, visible }) => {
  const initialPt = spec.waypoints[0] || { x: 0, z: 0 };
  const stateRef = useRef<VisitorRuntimeState>({
    x: initialPt.x,
    z: initialPt.z,
    rotationY: 0,
    state: 'idle',
    targetIdx: 1 % Math.max(1, spec.waypoints.length),
    waitTimer: spec.kind === 'browse' ? 14 + (spec.startIndex % 4) * 5 : (spec.startIndex % 3) * 1.2,
    browseBoothIdx: spec.startIndex % Math.max(1, booths.length),
  });

  const liveTransform = useRef(() => ({
    x: stateRef.current.x,
    z: stateRef.current.z,
    rotationY: stateRef.current.rotationY,
    state: stateRef.current.state,
  })).current;

  useFrame((_, rawDelta) => {
    if (!visible) return;
    const dt = Math.min(Math.max(rawDelta, 0.001), 0.1);
    const st = stateRef.current;

    if (st.waitTimer > 0) {
      st.waitTimer -= dt;
      st.state = 'idle';
      if (spec.kind === 'browse' && booths.length > 0) {
        const targetBooth = booths[st.browseBoothIdx % booths.length];
        if (targetBooth) {
          const lookAngle = Math.atan2(targetBooth.positionX - st.x, targetBooth.positionZ - st.z);
          let diff = lookAngle - st.rotationY;
          while (diff < -Math.PI) diff += Math.PI * 2;
          while (diff > Math.PI) diff -= Math.PI * 2;
          st.rotationY += diff * Math.min(1, dt * 6);
        }
      }
      return;
    }

    let dest: { x: number; z: number } | undefined;
    if (spec.kind === 'browse' && booths.length > 0) {
      const b = booths[st.browseBoothIdx % booths.length];
      dest = b ? { x: b.approachPoint.x, z: b.approachPoint.z } : undefined;
    } else if (spec.waypoints.length > 0) {
      dest = spec.waypoints[st.targetIdx % spec.waypoints.length];
    }

    if (!dest) {
      st.state = 'idle';
      return;
    }

    const dx = dest.x - st.x;
    const dz = dest.z - st.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.45) {
      st.state = 'idle';
      st.waitTimer = spec.pauseMin + ((st.targetIdx * 1.7 + spec.startIndex * 2.3) % Math.max(1, spec.pauseMax - spec.pauseMin));
      if (spec.kind === 'browse' && booths.length > 1) {
        st.browseBoothIdx = (st.browseBoothIdx + 1 + (spec.startIndex % 2)) % booths.length;
      } else {
        st.targetIdx = (st.targetIdx + 1) % Math.max(1, spec.waypoints.length);
      }
      return;
    }

    const step = Math.min(dist, spec.speed * dt);
    st.x += (dx / dist) * step;
    st.z += (dz / dist) * step;
    const targetYaw = Math.atan2(dx, dz);
    let diff = targetYaw - st.rotationY;
    while (diff < -Math.PI) diff += Math.PI * 2;
    while (diff > Math.PI) diff -= Math.PI * 2;
    st.rotationY += diff * Math.min(1, dt * 10);
    st.state = 'walk';
  });

  if (!visible) return null;

  return (
    <AvatarCharacter
      name={spec.name}
      color={spec.color}
      position={[initialPt.x, 0, initialPt.z]}
      liveTransform={liveTransform}
      isSelf={false}
      showNameTag
    />
  );
});

export interface AmbientVisitorsLayerProps {
  world: V28ExhibitionVersionDetail;
  lowDetail?: boolean;
  hidden?: boolean;
}

/**
 * Pure client-side ambient visitors (strolling along the central avenue and pausing in front of booths)
 * to keep the exhibition feeling lively with zero backend/WebSocket load and zero extra GLB assets.
 */
export const AmbientVisitorsLayer: React.FC<AmbientVisitorsLayerProps> = React.memo(
  ({ world, lowDetail = false, hidden = false }) => {
    const populatedBooths = useMemo(
      () => world.booths.filter((b) => b.assignedSlotCount > 0),
      [world.booths]
    );

    const specs = useMemo<AmbientVisitorSpec[]>(() => {
      const aveMinX = (world.centralAvenueBounds?.minX ?? -7) + 1.8;
      const aveMaxX = (world.centralAvenueBounds?.maxX ?? 7) - 1.8;
      const aveCenterX = (aveMinX + aveMaxX) / 2;
      const aveMinZ = (world.centralAvenueBounds?.minZ ?? -world.hallDepth / 2) + 14;
      const aveMaxZ = (world.centralAvenueBounds?.maxZ ?? world.hallDepth / 2) - 16;
      const midZ = (aveMinZ + aveMaxZ) / 2;

      const laneLeft = aveMinX + 0.4;
      const laneRight = aveMaxX - 0.4;
      const strollLoops: Array<Array<{ x: number; z: number }>> = [
        [
          { x: laneLeft, z: aveMaxZ },
          { x: laneLeft, z: midZ },
          { x: laneLeft, z: aveMinZ },
          { x: aveCenterX - 1.1, z: aveMinZ },
          { x: laneRight, z: midZ },
          { x: laneRight, z: aveMaxZ },
        ],
        [
          { x: laneRight, z: aveMinZ + 4 },
          { x: laneRight, z: midZ + 8 },
          { x: laneRight, z: aveMaxZ - 4 },
          { x: aveCenterX + 1.0, z: aveMaxZ - 6 },
          { x: laneLeft, z: midZ - 6 },
          { x: laneLeft, z: aveMinZ + 6 },
        ],
        [
          { x: aveCenterX - 0.8, z: aveMaxZ - 10 },
          { x: aveCenterX + 0.8, z: midZ },
          { x: aveCenterX - 0.6, z: aveMinZ + 12 },
          { x: aveCenterX + 0.9, z: midZ + 12 },
        ],
      ];

      const totalCount = lowDetail ? 6 : 14;
      const strollerCount = lowDetail ? 2 : 6;
      const result: AmbientVisitorSpec[] = [];

      // Sort populated booths nearest-first from spawnPoint so browsers are immediately visible in front zones (A/B)
      const spawnZ = world.spawnPoint?.z ?? aveMaxZ;
      const spawnX = world.spawnPoint?.x ?? 0;
      const frontBooths = [...populatedBooths].sort(
        (a, b) =>
          Math.hypot(a.positionX - spawnX, a.positionZ - spawnZ) -
          Math.hypot(b.positionX - spawnX, b.positionZ - spawnZ)
      );

      for (let i = 0; i < totalCount; i++) {
        const isBrowser = frontBooths.length > 0 && i >= strollerCount;
        if (isBrowser) {
          const browserIdx = i - strollerCount;
          const b = frontBooths[browserIdx % frontBooths.length];
          const sideOffset = (browserIdx % 2 === 0 ? -0.6 : 0.6);
          result.push({
            id: `ambient-browse-${i}`,
            name: AMBIENT_NAMES[i % AMBIENT_NAMES.length],
            color: AMBIENT_COLORS[i % AMBIENT_COLORS.length],
            kind: 'browse',
            waypoints: [{ x: b.approachPoint.x + sideOffset, z: b.approachPoint.z }],
            speed: 2.3 + (i % 3) * 0.25,
            startIndex: browserIdx,
            pauseMin: 18,
            pauseMax: 32,
          });
        } else {
          const loop = strollLoops[i % strollLoops.length];
          result.push({
            id: `ambient-stroll-${i}`,
            name: AMBIENT_NAMES[i % AMBIENT_NAMES.length],
            color: AMBIENT_COLORS[i % AMBIENT_COLORS.length],
            kind: 'stroll',
            waypoints: loop,
            speed: 2.4 + (i % 4) * 0.22,
            startIndex: i,
            pauseMin: 2,
            pauseMax: 5,
          });
        }
      }
      return result;
    }, [world.centralAvenueBounds, world.hallDepth, world.spawnPoint, populatedBooths, lowDetail]);

    return (
      <group name="AmbientVisitorsLayer">
        {specs.map((spec) => (
          <AmbientVisitorItem
            key={spec.id}
            spec={spec}
            booths={populatedBooths}
            visible={!hidden}
          />
        ))}
      </group>
    );
  }
);
