import type { V28ExhibitionVersionDetail } from '../../services/v28Api';
import { computeRotatedBoothCollider, isPointInRect } from './v28NavigationBounds';

export type V28EnvAssetKind =
  | 'street_lamp'
  | 'planter'
  | 'planter_accent'
  | 'bench'
  | 'umbrella'
  | 'trash_bin';

export const V28_ENV_ASSET_PATHS: Record<V28EnvAssetKind, string> = {
  street_lamp: '/models/env/Street_Lamp.glb',
  planter: '/models/env/planter.glb',
  planter_accent: '/models/env/planter-near-ch.glb',
  bench: '/models/env/bench.glb',
  umbrella: '/models/env/umbrella.glb',
  trash_bin: '/models/env/trash_opt.glb',
};

/**
 * Target world-space max heights (meters) for normalizing each env GLB cleanly onto y = 0
 * without modifying the original GLB files.
 */
export const V28_ENV_TARGET_HEIGHT: Record<V28EnvAssetKind, number> = {
  street_lamp: 4.4,
  planter: 1.35,
  planter_accent: 1.55,
  bench: 0.9,
  umbrella: 2.85,
  trash_bin: 0.95,
};

export interface V28EnvPlacementItem {
  id: string;
  kind: V28EnvAssetKind;
  url: string;
  position: [number, number, number];
  rotationY: number;
  targetHeight: number;
}

const MAX_ENV_PROPS = 44;

/**
 * Deterministically computes safe, aesthetically balanced environment prop placements
 * for any dynamic V28 exhibition layout (6 booths -> 200+ booths):
 *  - Strictly inside `world.hallBounds` (margin >= 1.8m)
 *  - Zero overlap with any rotated booth collider (padded by 1.3m)
 *  - Zero obstruction of any booth front corridor (approachPoint & focusCameraPoint)
 *  - Zero obstruction of visitor spawnPoint or directoryPoint
 *  - Zero overlap between neighboring env props (min separation >= 2.2m)
 */
export function computeDynamicEnvPlacements(
  world: Pick<
    V28ExhibitionVersionDetail,
    'hallBounds' | 'centralAvenueBounds' | 'welcomeAreaBounds' | 'spawnPoint' | 'directoryPoint' | 'booths'
  >
): V28EnvPlacementItem[] {
  const { hallBounds, centralAvenueBounds, welcomeAreaBounds, spawnPoint, directoryPoint, booths } = world;
  const boothColliders = booths.map((b) => computeRotatedBoothCollider(b, 1.35));

  const accepted: V28EnvPlacementItem[] = [];
  const margin = 1.8;

  const isSpotSafe = (x: number, z: number): boolean => {
    if (
      x < hallBounds.minX + margin ||
      x > hallBounds.maxX - margin ||
      z < hallBounds.minZ + margin ||
      z > hallBounds.maxZ - margin
    ) {
      return false;
    }
    if (Math.hypot(x - spawnPoint.x, z - spawnPoint.z) < 4.2) return false;
    if (directoryPoint && Math.hypot(x - directoryPoint.x, z - directoryPoint.z) < 2.8) return false;

    for (let i = 0; i < boothColliders.length; i++) {
      if (isPointInRect(x, z, boothColliders[i])) return false;
    }

    for (let i = 0; i < booths.length; i++) {
      const b = booths[i];
      if (Math.hypot(x - b.approachPoint.x, z - b.approachPoint.z) < 3.6) return false;
      if (Math.hypot(x - b.focusCameraPoint.x, z - b.focusCameraPoint.z) < 3.4) return false;
    }

    for (let i = 0; i < accepted.length; i++) {
      const p = accepted[i].position;
      if (Math.hypot(x - p[0], z - p[2]) < 2.2) return false;
    }
    return true;
  };

  const tryAdd = (id: string, kind: V28EnvAssetKind, x: number, z: number, rotationY = 0) => {
    if (accepted.length >= MAX_ENV_PROPS) return;
    if (!isSpotSafe(x, z)) return;
    accepted.push({
      id,
      kind,
      url: V28_ENV_ASSET_PATHS[kind],
      position: [Math.round(x * 100) / 100, 0, Math.round(z * 100) / 100],
      rotationY,
      targetHeight: V28_ENV_TARGET_HEIGHT[kind],
    });
  };

  // 1. Grand Central Avenue Boulevard Edges: alternating Street Lamps & Planters along curb
  const aveHalfW = Math.max(3.8, (centralAvenueBounds.maxX - centralAvenueBounds.minX) / 2);
  const curbX = aveHalfW + 0.55;
  const startZ = centralAvenueBounds.minZ + 6.0;
  const endZ = centralAvenueBounds.maxZ - 6.0;
  const stepZ = Math.max(12, Math.min(18, (endZ - startZ) / 4));
  let aveIdx = 0;
  for (let z = startZ; z <= endZ; z += stepZ) {
    const kind: V28EnvAssetKind = aveIdx % 2 === 0 ? 'street_lamp' : 'planter';
    tryAdd(`ave-l-${aveIdx}`, kind, -curbX, z, Math.PI / 2);
    tryAdd(`ave-r-${aveIdx}`, kind, curbX, z, -Math.PI / 2);
    aveIdx++;
  }

  // 2. South Welcome Plaza Decorative Flanking (Accent Planters, Rest Benches, Lounge Umbrellas, Waste Bins)
  const welcomeZ = (welcomeAreaBounds.minZ + welcomeAreaBounds.maxZ) / 2;
  const welcomeSpanX = Math.min(20, Math.max(10, (hallBounds.maxX - hallBounds.minX) * 0.34));
  tryAdd('welcome-planter-l', 'planter_accent', -welcomeSpanX * 0.62, welcomeZ + 2.8, 0);
  tryAdd('welcome-planter-r', 'planter_accent', welcomeSpanX * 0.62, welcomeZ + 2.8, Math.PI);
  tryAdd('welcome-bench-l', 'bench', -welcomeSpanX * 0.92, welcomeZ + 2.6, Math.PI / 2);
  tryAdd('welcome-bench-r', 'bench', welcomeSpanX * 0.92, welcomeZ + 2.6, -Math.PI / 2);
  tryAdd('welcome-umbrella-l', 'umbrella', -welcomeSpanX * 1.15, welcomeZ - 2.6, 0);
  tryAdd('welcome-umbrella-r', 'umbrella', welcomeSpanX * 1.15, welcomeZ - 2.6, 0);
  tryAdd('welcome-trash-l', 'trash_bin', -welcomeSpanX * 0.85, welcomeZ - 3.0, 0);
  tryAdd('welcome-trash-r', 'trash_bin', welcomeSpanX * 0.85, welcomeZ - 3.0, 0);

  // 3. Architectural Hall Perimeter Corners (Planters & Street Lamps framing the hall)
  const cornerInset = 3.2;
  const corners: Array<[string, number, number, number]> = [
    ['nw', hallBounds.minX + cornerInset, hallBounds.minZ + cornerInset, Math.PI / 4],
    ['ne', hallBounds.maxX - cornerInset, hallBounds.minZ + cornerInset, -Math.PI / 4],
    ['sw', hallBounds.minX + cornerInset, hallBounds.maxZ - cornerInset, (3 * Math.PI) / 4],
    ['se', hallBounds.maxX - cornerInset, hallBounds.maxZ - cornerInset, -(3 * Math.PI) / 4],
  ];
  for (const [tag, cx, cz, rot] of corners) {
    tryAdd(`corner-planter-${tag}`, 'planter_accent', cx, cz, rot);
    tryAdd(`corner-lamp-${tag}`, 'street_lamp', cx + (cx < 0 ? 2.6 : -2.6), cz, rot);
  }

  return accepted;
}

// Include avatar body radius (~0.35m) + asymmetric GLB bounding-box center offset (lamp arm / curved palm)
const ENV_KIND_HALF_EXTENTS: Record<V28EnvAssetKind, [number, number]> = {
  street_lamp: [1.35, 1.35],
  planter: [1.25, 1.25],
  planter_accent: [1.25, 1.25],
  bench: [1.35, 0.95],
  umbrella: [1.2, 1.2],
  trash_bin: [0.85, 0.85],
};

/**
 * Generates solid AABB colliders for all non-booth objects placed in the exhibition world
 * (Welcome Plaza desks/monuments/cafés/lounges/trees, North Check-in Stage, cluster center
 * mini-cafés, dynamic environment props, and Nha Trang beach avenue coconut palms) so the
 * visitor avatar can never walk or clip through any object.
 */
export function computeStaticPropColliders(
  world: Pick<
    V28ExhibitionVersionDetail,
    | 'hallWidth'
    | 'hallDepth'
    | 'hallBounds'
    | 'centralAvenueBounds'
    | 'welcomeAreaBounds'
    | 'spawnPoint'
    | 'directoryPoint'
    | 'booths'
    | 'clusters'
    | 'environmentTheme'
  >
): Array<{ boothId: string; minX: number; maxX: number; minZ: number; maxZ: number }> {
  const colliders: Array<{ boothId: string; minX: number; maxX: number; minZ: number; maxZ: number }> = [];
  const spawnX = world.spawnPoint?.x ?? 0;
  const spawnZ = world.spawnPoint?.z ?? 0;

  const pushBox = (id: string, cx: number, cz: number, halfX: number, halfZ: number) => {
    const rect = {
      boothId: id,
      minX: cx - halfX,
      maxX: cx + halfX,
      minZ: cz - halfZ,
      maxZ: cz + halfZ,
    };
    // Never trap the spawn point inside a prop collider
    if (isPointInRect(spawnX, spawnZ, rect)) return;
    colliders.push(rect);
  };

  const theme = world.environmentTheme || 'indoor_hall';
  const halfW = world.hallWidth / 2;
  const halfD = world.hallDepth / 2;
  const welcomeZ = (world.welcomeAreaBounds.minZ + world.welcomeAreaBounds.maxZ) / 2;
  const wingPropX = Math.min(18.5, Math.max(12.5, halfW - 5.2));
  const isSixBoothParity = (world.clusters?.length || 0) === 1 && world.booths.length === 6;
  const isBeachTheme = theme === 'nha_trang_beach';

  // 0. Youth Entrance Arch Left & Right Pillars (exact positions matching YouthEntranceArch3D.tsx)
  const aveMinXRaw = world.centralAvenueBounds?.minX ?? -7;
  const aveMaxXRaw = world.centralAvenueBounds?.maxX ?? 7;
  const aveCenterX = (aveMinXRaw + aveMaxXRaw) / 2;
  const aveWidth = Math.max(8, aveMaxXRaw - aveMinXRaw);
  const archPillarOffsetX = aveWidth / 2 + 0.35;
  const archPillarZ = (world.welcomeAreaBounds?.minZ ?? 126.92) - 5.0;
  pushBox('prop-arch-pillar-l', aveCenterX - archPillarOffsetX, archPillarZ, 1.05, 1.05);
  pushBox('prop-arch-pillar-r', aveCenterX + archPillarOffsetX, archPillarZ, 1.05, 1.05);

  // 1. South Welcome Plaza Heritage GLBs (exact positions matching V27VisualKit.tsx, +player body margin)
  pushBox('prop-welcome-desk', -9.6, welcomeZ + 0.3, 2.35, 1.45);
  pushBox('prop-directory-monument', 9.6, welcomeZ + 0.3, 1.75, 1.35);
  pushBox('prop-welcome-cafe', -wingPropX, welcomeZ - 0.4, 2.75, 2.35);
  pushBox('prop-welcome-lounge', wingPropX, welcomeZ - 0.4, 2.65, 2.15);

  if (!isSixBoothParity && !isBeachTheme) {
    pushBox('prop-welcome-tree-l', -9.2, welcomeZ - 4.6, 1.15, 1.15);
    pushBox('prop-welcome-planter-l', -7.8, welcomeZ - 3.4, 1.1, 1.1);
    pushBox('prop-welcome-tree-r', 9.2, welcomeZ - 4.6, 1.15, 1.15);
    pushBox('prop-welcome-planter-r', 7.8, welcomeZ - 3.4, 1.1, 1.1);
  }

  // 2. North Focal Check-In Photo Stage
  const northStageZ = world.hallBounds.minZ + 4.0;
  pushBox('prop-north-checkin-stage', 0, northStageZ, 4.45, 2.2);

  // 3. Every Cluster Centerpiece (Barista Mini Café Corner + umbrella & chairs, rotated ±90°)
  for (const c of world.clusters || []) {
    pushBox(`prop-cluster-cafe-${c.clusterId}`, c.centerX, c.centerZ, 2.35, 2.85);
  }

  // 3b. Booth Left/Right Live Standees (TikTok & Facebook stands flanking every booth front)
  for (const b of world.booths) {
    const cos = Math.cos(b.rotationY);
    const sin = Math.sin(b.rotationY);
    const localStandees: Array<[string, number, number]> = [
      ['tt', -(b.footprintWidth / 2 + 0.15), b.footprintDepth / 2 + 0.35],
      ['fb', b.footprintWidth / 2 + 0.15, b.footprintDepth / 2 + 0.35],
    ];
    for (const [tag, lx, lz] of localStandees) {
      const wx = b.positionX + lx * cos + lz * sin;
      const wz = b.positionZ - lx * sin + lz * cos;
      pushBox(`prop-standee-${tag}-${b.boothId}`, wx, wz, 0.72, 0.62);
    }
  }

  // 4. Dynamic Environment Props (lamps, planters, benches, umbrellas, trash bins)
  if (!isBeachTheme) {
    const envItems = computeDynamicEnvPlacements(world);
    for (const item of envItems) {
      const [hx, hz] = ENV_KIND_HALF_EXTENTS[item.kind] || [0.65, 0.65];
      // Swap extents when rotated ~90° (bench along avenue/plaza)
      const cos = Math.abs(Math.cos(item.rotationY));
      const sin = Math.abs(Math.sin(item.rotationY));
      const halfX = hx * cos + hz * sin;
      const halfZ = hx * sin + hz * cos;
      pushBox(`prop-env-${item.id}`, item.position[0], item.position[2], halfX, halfZ);
    }
  }

  // 5. Theme-specific Central Avenue & Perimeter Props (exact coordinates matching ExhibitionEnvironmentLayer.tsx)
  const aveHalfW = Math.max(4.5, (aveMaxXRaw - aveMinXRaw) / 2);
  const aveMinZ = (world.centralAvenueBounds?.minZ ?? -halfD) + 10;
  const aveMaxZ = (world.centralAvenueBounds?.maxZ ?? halfD) - 10;
  const archSkipZ = world.welcomeAreaBounds?.minZ ?? aveMaxZ;

  if (theme === 'nha_trang_beach') {
    const aveMinX = world.centralAvenueBounds.minX - 0.8;
    const aveMaxX = world.centralAvenueBounds.maxX + 0.8;
    const beachMinZ = world.centralAvenueBounds.minZ + 8;
    const beachMaxZ = world.centralAvenueBounds.maxZ - 12;
    const count = Math.min(6, Math.max(4, Math.floor((beachMaxZ - beachMinZ) / 22)));
    for (let idx = 0; idx < count; idx++) {
      const z = beachMinZ + idx * ((beachMaxZ - beachMinZ) / Math.max(1, count - 1));
      pushBox(`prop-beach-palm-l-${idx}`, aveMinX, z, 1.45, 1.45);
      pushBox(`prop-beach-palm-r-${idx}`, aveMaxX, z, 1.45, 1.45);
    }
  } else if (theme === 'mekong_floating_market') {
    const aveEdgeX = aveHalfW + 0.9;
    let idx = 0;
    for (let zPos = aveMinZ; zPos <= aveMaxZ; zPos += 18) {
      if (Math.abs(zPos - archSkipZ) < 5.5) continue;
      // Curved coconut palm trunk base sits offset from crown bounding-box center
      pushBox(`prop-mekong-ave-palm-l-${idx}`, -aveEdgeX, zPos, 1.45, 1.45);
      pushBox(`prop-mekong-ave-palm-r-${idx}`, aveEdgeX, zPos, 1.45, 1.45);
      idx += 1;
    }
    const boatCount = Math.max(5, Math.floor(world.hallDepth / 18));
    for (let i = 0; i < boatCount; i++) {
      const z = -halfD + 10 + i * (world.hallDepth / boatCount);
      pushBox(`prop-mekong-bank-palm-l-${i}`, -halfW - 0.6, z + 7.2, 1.45, 1.45);
      pushBox(`prop-mekong-bank-palm-r-${i}`, halfW + 0.6, z - 7.2, 1.45, 1.45);
      // Brown wooden docks jutting inward onto both riverbanks (dock.glb)
      pushBox(`prop-mekong-dock-l-${i}`, -halfW - 2.8, z, 4.4, 2.2);
      pushBox(`prop-mekong-dock-r-${i}`, halfW + 2.8, z, 4.4, 2.2);
    }
    const northPalmCount = Math.max(8, Math.floor(world.hallWidth / 11));
    for (let i = 0; i < northPalmCount; i++) {
      const px = -halfW + 4 + i * ((world.hallWidth - 8) / Math.max(1, northPalmCount - 1));
      if (Math.abs(px) < 5.5) continue;
      pushBox(`prop-mekong-north-palm-${i}`, px, -halfD - 0.6, 1.45, 1.45);
    }
    const southDockXs = [-halfW * 0.72, -halfW * 0.26, halfW * 0.26, halfW * 0.72];
    for (let i = 0; i < southDockXs.length; i++) {
      pushBox(`prop-mekong-south-dock-${i}`, southDockXs[i], halfD + 2.8, 2.2, 4.4);
    }
    const southPalmXs = [-halfW * 0.88, -halfW * 0.48, 0, halfW * 0.48, halfW * 0.88];
    for (let i = 0; i < southPalmXs.length; i++) {
      pushBox(`prop-mekong-south-palm-${i}`, southPalmXs[i], halfD + 0.6, 1.45, 1.45);
    }
  } else if (theme === 'countryside_village') {
    const aveEdgeX = aveHalfW + 0.9;
    let idx = 0;
    for (let zPos = aveMinZ; zPos <= aveMaxZ; zPos += 18) {
      if (Math.abs(zPos - archSkipZ) < 5.5) continue;
      pushBox(`prop-village-ave-bamboo-l-${idx}`, -aveEdgeX, zPos, 1.05, 1.05);
      pushBox(`prop-village-ave-bamboo-r-${idx}`, aveEdgeX, zPos, 1.05, 1.05);
      idx += 1;
    }
    const fenceHalfLen = Math.max(6, (world.hallDepth - 12) / 2);
    pushBox('prop-village-fence-l', -halfW - 3.6, 0, 0.35, fenceHalfLen);
    pushBox('prop-village-fence-r', halfW + 3.6, 0, 0.35, fenceHalfLen);
  } else if (theme === 'hoi_an_old_town') {
    const aveEdgeX = aveHalfW + 0.55;
    const spanMinZ = (world.centralAvenueBounds?.minZ ?? -halfD) + 12;
    const spanMaxZ = (world.centralAvenueBounds?.maxZ ?? halfD) - 12;
    let idx = 0;
    for (let zPos = spanMinZ; zPos <= spanMaxZ; zPos += 16) {
      if (Math.abs(zPos - archSkipZ) < 6.5) continue;
      pushBox(`prop-hoian-post-l-${idx}`, -aveEdgeX, zPos, 0.52, 0.52);
      pushBox(`prop-hoian-post-r-${idx}`, aveEdgeX, zPos, 0.52, 0.52);
      idx += 1;
    }
  } else if (theme === 'da_lat_highland') {
    const aveEdgeX = aveHalfW + 0.9;
    let idx = 0;
    for (let zPos = aveMinZ; zPos <= aveMaxZ; zPos += 16) {
      if (Math.abs(zPos - archSkipZ) < 5.5) continue;
      pushBox(`prop-dalat-ave-pine-l-${idx}`, -aveEdgeX, zPos, 0.75, 0.75);
      pushBox(`prop-dalat-ave-pine-r-${idx}`, aveEdgeX, zPos, 0.75, 0.75);
      idx += 1;
    }
  } else if (theme === 'nguyen_hue_street') {
    const aveEdgeX = aveHalfW + 0.9;
    let idx = 0;
    for (let zPos = aveMinZ; zPos <= aveMaxZ; zPos += 16) {
      if (Math.abs(zPos - archSkipZ) < 5.5) continue;
      pushBox(`prop-nh-ave-tree-l-${idx}`, -aveEdgeX, zPos, 0.85, 0.85);
      pushBox(`prop-nh-ave-tree-r-${idx}`, aveEdgeX, zPos, 0.85, 0.85);
      idx += 1;
    }
  }

  return colliders;
}

