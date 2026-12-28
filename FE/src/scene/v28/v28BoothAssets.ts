import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import type { V28ArchetypeId } from '../../services/v28Api';
import type { ArchitecturalDisplayStyle } from '../sceneTextures';
import type { V28SlotId } from './v28ProductSlotLayouts';

const ARCHETYPE_GLB_PATHS: Record<V28ArchetypeId, string> = {
  signature_ring: '/models/booths/v27_4/booth_01_signature_ring_v27_4.glb',
  organic_flow: '/models/booths/v27_4/booth_02_organic_flow_v27_4.glb',
  grand_portal: '/models/booths/v27_4/booth_03_grand_portal_v27_4.glb',
  wave_pavilion: '/models/booths/v27_4/booth_04_wave_pavilion_v27_4.glb',
  gallery_arch: '/models/booths/v27_4/booth_05_gallery_arch_v27_4.glb',
  dynamic_frame: '/models/booths/v27_4/booth_06_dynamic_frame_v27_4.glb',
};

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath(
  typeof window !== 'undefined' ? `${window.location.origin}/draco/` : '/draco/'
);
const loader = new GLTFLoader();
dracoLoader.setWorkerLimit(2);
if (typeof window !== 'undefined') {
  try { dracoLoader.preload(); } catch { /* ignore */ }
}
loader.setDRACOLoader(dracoLoader);
const prototypeCache = new Map<V28ArchetypeId, Promise<THREE.Group>>();
const resolvedPrototypes = new Map<V28ArchetypeId, THREE.Group>();

function stripInteriorSideFurniture(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const isInSideFurnitureZone = (c: THREE.Vector3): boolean => {
    const inLeftTableZone =
      c.x >= -2.55 && c.x <= -1.15 && c.y >= 0.13 && c.y <= 1.25 && c.z >= -0.85 && c.z <= 1.35;
    const inRightCounterZone =
      c.x >= 1.25 && c.x <= 2.55 && c.y >= 0.13 && c.y <= 1.25 && c.z >= -1.05 && c.z <= 1.15;
    return inLeftTableZone || inRightCounterZone;
  };

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const geom = mesh.geometry;
    const posAttr = geom?.getAttribute('position');
    if (!posAttr) return;

    const toRoot = new THREE.Matrix4().multiplyMatrices(invRoot, mesh.matrixWorld);
    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);
    if (triCount === 0) return;

    let removedAny = false;
    if (index) {
      const kept: number[] = [];
      for (let t = 0; t < triCount; t += 1) {
        const i0 = index.getX(t * 3);
        const i1 = index.getX(t * 3 + 1);
        const i2 = index.getX(t * 3 + 2);
        v0.fromBufferAttribute(posAttr, i0).applyMatrix4(toRoot);
        v1.fromBufferAttribute(posAttr, i1).applyMatrix4(toRoot);
        v2.fromBufferAttribute(posAttr, i2).applyMatrix4(toRoot);
        centroid.copy(v0).add(v1).add(v2).multiplyScalar(1 / 3);
        if (isInSideFurnitureZone(centroid)) {
          removedAny = true;
        } else {
          kept.push(i0, i1, i2);
        }
      }
      if (removedAny) {
        geom.setIndex(kept);
        geom.computeBoundingBox();
        geom.computeBoundingSphere();
      }
    }
  });
}

function stripInteriorBoothClutter(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  const isClutterCentroid = (cx: number, cy: number, cz: number): boolean => {
    // Left round table + chairs
    if (cx > -2.85 && cx < -1.15 && cz > -0.85 && cz < 1.45 && cy > 0.09 && cy < 1.25) return true;
    // Right side counter
    if (cx > 1.25 && cx < 2.85 && cz > -1.45 && cz < 0.85 && cy > 0.09 && cy < 1.35) return true;
    // Back wall shelf bars & spotlights behind backdrop
    if (Math.abs(cx) < 2.65 && cz > -2.25 && cz < -1.05 && cy > 0.85 && cy < 2.95) return true;
    return false;
  };

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const geom = mesh.geometry as THREE.BufferGeometry | undefined;
    const pos = geom?.attributes?.position;
    if (!geom || !pos) return;

    const index = geom.getIndex();
    if (!index) return;

    const arr = index.array;
    const kept: number[] = [];
    let removed = 0;

    for (let i = 0; i < arr.length; i += 3) {
      const i0 = arr[i];
      const i1 = arr[i + 1];
      const i2 = arr[i + 2];
      vA.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld);
      vB.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld);
      vC.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);

      const cx = (vA.x + vB.x + vC.x) / 3;
      const cy = (vA.y + vB.y + vC.y) / 3;
      const cz = (vA.z + vB.z + vC.z) / 3;
      if (isClutterCentroid(cx, cy, cz)) {
        removed += 1;
      } else {
        kept.push(i0, i1, i2);
      }
    }

    if (removed > 0) {
      geom.setIndex(kept);
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
    }
  });
}

/**
 * Load & cache a V27.4 booth archetype GLB once.
 * All booth instances clone the scene graph while SHARING GPU geometries & materials.
 * NEVER dispose shared prototype geometries/materials when an individual booth unmounts.
 */
function stripInteriorClutterTriangles(mesh: THREE.Mesh): void {
  const meshName = (mesh.name || '').toLowerCase();
  // Never strip floor slabs
  if (meshName.includes('floor')) return;

  const isLedOrGlassMesh =
    meshName.includes('led') || meshName.includes('glow') || meshName.includes('glass');
  const isFurnitureMesh =
    meshName.includes('boucle') ||
    meshName.includes('velvet') ||
    meshName.includes('linen') ||
    meshName.includes('travertine') ||
    meshName.includes('sandstone') ||
    meshName.includes('plumaccent');

  const geom = mesh.geometry;
  const pos = geom?.getAttribute('position');
  if (!pos) return;

  const isInClutterZone = (cx: number, cy: number, cz: number): boolean => {
    // Back-wall light panels, spotlights & smoked glass behind/on the backdrop
    if (isLedOrGlassMesh && cy > 0.25 && cz > -2.15 && cz < 1.65 && Math.abs(cx) < 2.95) {
      return true;
    }
    // Dedicated interior seating/counter/table material groups above floor level
    if (isFurnitureMesh && cy > 0.18 && cy < 1.45 && Math.abs(cx) < 2.95 && cz > -1.95 && cz < 1.85) {
      return true;
    }
    // Back-wall & side-wall protruding shelves, racks, wires & interior panels
    if (Math.abs(cx) < 2.94 && cy > 0.25 && cy < 2.95 && cz > -1.76 && cz < 0.85) {
      return true;
    }
    // Interior furniture footprint (old tables, chairs, side counters, pedestals) across all 6 archetypes
    if (Math.abs(cx) < 2.75 && cy > 0.18 && cy < 1.35 && cz > -1.58 && cz < 1.55) {
      return true;
    }
    return false;
  };

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  if (geom.index) {
    const idx = geom.index;
    const kept: number[] = [];
    let removed = 0;
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i);
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      vA.fromBufferAttribute(pos, a).applyMatrix4(mesh.matrixWorld);
      vB.fromBufferAttribute(pos, b).applyMatrix4(mesh.matrixWorld);
      vC.fromBufferAttribute(pos, c).applyMatrix4(mesh.matrixWorld);
      const cx = (vA.x + vB.x + vC.x) / 3;
      const cy = (vA.y + vB.y + vC.y) / 3;
      const cz = (vA.z + vB.z + vC.z) / 3;
      if (isInClutterZone(cx, cy, cz)) {
        removed += 1;
      } else {
        kept.push(a, b, c);
      }
    }
    if (removed > 0) {
      geom.setIndex(kept);
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
    }
  }
}

export function loadV28ArchetypePrototype(archetypeId: V28ArchetypeId): Promise<THREE.Group> {
  const existing = prototypeCache.get(archetypeId);
  if (existing) return existing;

  const url = ARCHETYPE_GLB_PATHS[archetypeId] || ARCHETYPE_GLB_PATHS.grand_portal;
  const promise = new Promise<THREE.Group>((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        // Normalize bottom to y = 0 without distorting proportions
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        if (Number.isFinite(box.min.y)) {
          root.position.y -= box.min.y;
          root.updateMatrixWorld(true);
        }
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            stripInteriorClutterTriangles(mesh);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.userData.__v28SharedAsset = true;
          }
        });
        resolvedPrototypes.set(archetypeId, root);
        resolve(root);
      },
      undefined,
      (err) => {
        prototypeCache.delete(archetypeId);
        reject(err);
      }
    );
  });

  prototypeCache.set(archetypeId, promise);
  return promise;
}

export function getCachedArchetypePrototype(archetypeId: V28ArchetypeId): THREE.Group | null {
  return resolvedPrototypes.get(archetypeId) || null;
}

export function cloneArchetypeShared(prototype: THREE.Group): THREE.Group {
  // THREE.Object3D.clone(true) clones the scene hierarchy while keeping geometry & material references shared!
  const cloned = prototype.clone(true);
  if (prototype.userData.__customBoundsSize) {
    cloned.userData.__customBoundsSize = prototype.userData.__customBoundsSize;
  }
  if (prototype.userData.__customOffset) {
    cloned.userData.__customOffset = prototype.userData.__customOffset;
  }
  return cloned;
}

// ============================================================================
// CUSTOM FULL-BOOTH GLB OVERRIDES (Replaces generic booth structure in-place)
// ============================================================================
const customGlbCache = new Map<string, Promise<THREE.Group>>();
const resolvedCustomGlbs = new Map<string, THREE.Group>();

export interface V28CustomBoothProductSlot {
  slotId: V28SlotId;
  position: readonly [number, number, number];
  rotationY: number;
  scale: number;
  maxHeadroomM?: number;
  displayStyle?: ArchitecturalDisplayStyle;
}

export interface V28CustomBoothSpec {
  glbUrl: string;
  scaleMode: 'native_1to1' | 'fit_footprint';
  enableConsultantNpc: boolean;
  mcLocalOffset?: readonly [number, number, number];
  mcRotationY?: number;
  voicePillOffset?: readonly [number, number, number];
  enableProductSlots: boolean;
  productDisplayMode: 'tabletop' | 'stand';
  productSlots: ReadonlyArray<V28CustomBoothProductSlot>;
}

const CUSTOM_BOOTH_SPECS: ReadonlyArray<{
  boothId: string;
  zoneCode: string;
  slotIndex: number;
  spec: V28CustomBoothSpec;
}> = [
  {
    boothId: 'v28-46a2b5-b022',
    zoneCode: 'D',
    slotIndex: 21,
    spec: {
      glbUrl: '/models/booths/cotab_flagship_booth.glb',
      scaleMode: 'fit_footprint',
      enableConsultantNpc: false,
      enableProductSlots: false,
      productDisplayMode: 'tabletop',
      productSlots: [],
    },
  },
  {
    boothId: 'v28-46a2b5-b023',
    zoneCode: 'D',
    slotIndex: 22,
    spec: {
      glbUrl: '/models/booths/hung_thinh_booth.glb',
      scaleMode: 'native_1to1',
      enableConsultantNpc: true,
      mcLocalOffset: [-1.85, 0.0, -0.85],
      mcRotationY: 0.14,
      voicePillOffset: [-1.85, 0.44, 0.82],
      enableProductSlots: true,
      productDisplayMode: 'stand',
      productSlots: [
        { slotId: 'slot_01', position: [0.68, 0.84, 0.75], rotationY: -0.09, scale: 0.62 },
        { slotId: 'slot_02', position: [1.95, 0.84, 0.75], rotationY: -0.17, scale: 0.62 },
        { slotId: 'slot_03', position: [3.18, 0.86, 0.72], rotationY: -0.26, scale: 0.62 },
        { slotId: 'slot_04', position: [0.15, 1.38, -0.95], rotationY: -0.07, scale: 0.62 },
        { slotId: 'slot_05', position: [1.70, 1.38, -0.95], rotationY: -0.16, scale: 0.62 },
        { slotId: 'slot_06', position: [3.25, 1.38, -0.85], rotationY: -0.24, scale: 0.62 },
      ],
    },
  },
  {
    boothId: 'v28-46a2b5-b024',
    zoneCode: 'D',
    slotIndex: 23,
    spec: {
      glbUrl: '/models/booths/nnt_food_booth.glb',
      scaleMode: 'native_1to1',
      enableConsultantNpc: true,
      mcLocalOffset: [1.35, 0.0, -0.88],
      mcRotationY: -0.10,
      voicePillOffset: [1.35, 0.44, 0.82],
      enableProductSlots: true,
      productDisplayMode: 'stand',
      productSlots: [
        { slotId: 'slot_01', position: [-0.85, 0.84, 0.75], rotationY: 0.09, scale: 0.62 },
        { slotId: 'slot_02', position: [-2.05, 0.84, 0.75], rotationY: 0.17, scale: 0.62 },
        { slotId: 'slot_03', position: [-3.22, 0.86, 0.72], rotationY: 0.26, scale: 0.62 },
        { slotId: 'slot_04', position: [-0.35, 1.38, -0.95], rotationY: 0.07, scale: 0.62 },
        { slotId: 'slot_05', position: [-1.88, 1.38, -0.95], rotationY: 0.16, scale: 0.62 },
        { slotId: 'slot_06', position: [-3.28, 1.38, -0.85], rotationY: 0.24, scale: 0.62 },
      ],
    },
  },
  {
    boothId: 'v28-46a2b5-b046',
    zoneCode: 'H',
    slotIndex: 45,
    spec: {
      glbUrl: '/models/booths/mekong_herbals_booth.glb',
      scaleMode: 'native_1to1',
      enableConsultantNpc: true,
      mcLocalOffset: [0.0, 0.0, -0.88],
      mcRotationY: 0.0,
      voicePillOffset: [-1.15, 0.44, 0.92],
      enableProductSlots: true,
      productDisplayMode: 'stand',
      productSlots: [
        { slotId: 'slot_01', position: [-2.00, 0.88, 0.55], rotationY: 0.16, scale: 0.66 },
        { slotId: 'slot_02', position: [-3.25, 1.02, -0.15], rotationY: 0.24, scale: 0.66 },
        { slotId: 'slot_03', position: [-1.85, 1.18, -0.95], rotationY: 0.14, scale: 0.66 },
        { slotId: 'slot_04', position: [1.95, 0.88, 0.55], rotationY: -0.16, scale: 0.66 },
        { slotId: 'slot_05', position: [1.80, 1.18, -0.95], rotationY: -0.14, scale: 0.66 },
        { slotId: 'slot_06', position: [3.15, 1.16, -0.85], rotationY: -0.24, scale: 0.66 },
      ],
    },
  },
  {
    boothId: 'v28-46a2b5-b048',
    zoneCode: 'H',
    slotIndex: 47,
    spec: {
      glbUrl: '/models/booths/linh_dan_booth.glb',
      scaleMode: 'native_1to1',
      enableConsultantNpc: true,
      mcLocalOffset: [1.85, 0.0, -0.85],
      mcRotationY: -0.14,
      voicePillOffset: [1.85, 0.44, 0.82],
      enableProductSlots: true,
      productDisplayMode: 'stand',
      productSlots: [
        { slotId: 'slot_01', position: [-0.68, 0.84, 0.75], rotationY: 0.09, scale: 0.62 },
        { slotId: 'slot_02', position: [-1.95, 0.84, 0.75], rotationY: 0.17, scale: 0.62 },
        { slotId: 'slot_03', position: [-3.18, 0.86, 0.72], rotationY: 0.26, scale: 0.62 },
        { slotId: 'slot_04', position: [-0.15, 1.38, -0.95], rotationY: 0.07, scale: 0.62 },
        { slotId: 'slot_05', position: [-1.70, 1.38, -0.95], rotationY: 0.16, scale: 0.62 },
        { slotId: 'slot_06', position: [-3.25, 1.38, -0.85], rotationY: 0.24, scale: 0.62 },
      ],
    },
  },
  {
    boothId: 'v28-46a2b5-b047',
    zoneCode: 'H',
    slotIndex: 46,
    spec: {
      glbUrl: '/models/booths/pico_agriviet_booth.glb',
      scaleMode: 'native_1to1',
      enableConsultantNpc: true,
      mcLocalOffset: [-1.15, 0.0, -0.88],
      mcRotationY: 0.10,
      voicePillOffset: [-1.15, 0.44, 0.82],
      enableProductSlots: true,
      productDisplayMode: 'stand',
      productSlots: [
        { slotId: 'slot_01', position: [0.92, 0.84, 0.75], rotationY: -0.09, scale: 0.62 },
        { slotId: 'slot_02', position: [2.10, 0.84, 0.75], rotationY: -0.17, scale: 0.62 },
        { slotId: 'slot_03', position: [3.25, 0.86, 0.72], rotationY: -0.26, scale: 0.62 },
        { slotId: 'slot_04', position: [0.55, 1.38, -0.95], rotationY: -0.07, scale: 0.62 },
        { slotId: 'slot_05', position: [1.95, 1.38, -0.95], rotationY: -0.16, scale: 0.62 },
        { slotId: 'slot_06', position: [3.30, 1.38, -0.85], rotationY: -0.24, scale: 0.62 },
      ],
    },
  },
];

export function getV28CustomBoothSpec(booth: {
  boothId?: string;
  zoneCode?: string;
  slotIndex?: number;
}): V28CustomBoothSpec | null {
  const hit = CUSTOM_BOOTH_SPECS.find(
    (entry) =>
      entry.boothId === booth.boothId ||
      (booth.zoneCode === entry.zoneCode && booth.slotIndex === entry.slotIndex)
  );
  return hit ? hit.spec : null;
}

export function getV28CustomBoothGlbUrl(booth: {
  boothId?: string;
  zoneCode?: string;
  slotIndex?: number;
}): string | null {
  return getV28CustomBoothSpec(booth)?.glbUrl ?? null;
}

export function getCachedCustomBoothGlb(url: string): THREE.Group | null {
  return resolvedCustomGlbs.get(url) || null;
}

export function loadV28CustomBoothGlb(url: string): Promise<THREE.Group> {
  const existing = customGlbCache.get(url);
  if (existing) return existing;

  const promise = new Promise<THREE.Group>((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        const raw = gltf.scene;
        raw.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(raw);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const wrapper = new THREE.Group();
        wrapper.name = `custom-booth-glb::${url}`;
        raw.position.set(
          Number.isFinite(center.x) ? -center.x : 0,
          Number.isFinite(box.min.y) ? -box.min.y + 0.015 : 0.015,
          Number.isFinite(center.z) ? -center.z : 0
        );
        raw.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = false;
            mesh.receiveShadow = true;
            mesh.userData.__v28SharedAsset = true;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            const meshNameLower = (mesh.name || '').toLowerCase();
            // Khoanh 3: Remove front-right totem cleanly so café lounge & 11-members wall stay unobstructed
            if (meshNameLower === 'trade_totem_panel') {
              mesh.visible = false;
              return;
            }
            if (
              url.includes('cotab_flagship_booth') &&
              !meshNameLower.startsWith('plinth') &&
              mesh.geometry
            ) {
              mesh.updateWorldMatrix(true, false);
              if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
              const worldBb = mesh.geometry.boundingBox
                ? mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld)
                : null;
              const overlapsTotem = Boolean(
                worldBb && worldBb.max.x > 3.1 && worldBb.max.y > 0.14 && worldBb.max.z > 2.25
              );
              const pos = overlapsTotem ? mesh.geometry.getAttribute('position') : null;
              if (pos && pos.count >= 3) {
                const vA = new THREE.Vector3();
                const vB = new THREE.Vector3();
                const vC = new THREE.Vector3();
                const matW = mesh.matrixWorld;
                const idx = mesh.geometry.getIndex();
                const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
                let removedAny = false;
                const keptIndices: number[] = [];
                for (let t = 0; t < triCount; t++) {
                  const a = idx ? idx.getX(t * 3) : t * 3;
                  const b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
                  const c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
                  vA.fromBufferAttribute(pos, a).applyMatrix4(matW);
                  vB.fromBufferAttribute(pos, b).applyMatrix4(matW);
                  vC.fromBufferAttribute(pos, c).applyMatrix4(matW);
                  const cx = (vA.x + vB.x + vC.x) / 3;
                  const cy = (vA.y + vB.y + vC.y) / 3;
                  const cz = (vA.z + vB.z + vC.z) / 3;
                  // Front-right totem sits at x in [3.1..5.3], y > 0.14, z > 2.25 (clear of walls/chairs/louvers)
                  const inTotem = cx > 3.1 && cy > 0.14 && cz > 2.25;
                  if (inTotem) {
                    removedAny = true;
                  } else {
                    keptIndices.push(a, b, c);
                  }
                }
                if (removedAny) {
                  const geom = mesh.geometry.clone();
                  geom.setIndex(keptIndices);
                  geom.computeBoundingBox();
                  geom.computeBoundingSphere();
                  mesh.geometry = geom;
                }
              }
            }
            const isPlinth = meshNameLower.includes('plinth');
            const isInfoPanel = meshNameLower.endsWith('_panel');
            for (const m of mats) {
              if (!m) continue;
              if (isPlinth) {
                m.polygonOffset = true;
                m.polygonOffsetFactor = -1;
                m.polygonOffsetUnits = -1;
              }
              if (isInfoPanel && 'map' in m && m.map) {
                const tex = m.map as THREE.Texture;
                tex.anisotropy = 16;
                tex.minFilter = THREE.LinearMipmapLinearFilter;
                tex.magFilter = THREE.LinearFilter;
                tex.colorSpace = THREE.SRGBColorSpace;
                tex.needsUpdate = true;
                // Render info panels crisp & glare-free so small typography stays razor-sharp at any angle
                const std = m as THREE.MeshStandardMaterial;
                std.toneMapped = false;
                std.metalness = 0;
                std.roughness = 0.96;
                std.envMapIntensity = 0.08;
                std.color = new THREE.Color('#d8dfd9');
                std.emissiveMap = tex;
                std.emissive = new THREE.Color('#ffffff');
                std.emissiveIntensity = 0.36;
                std.needsUpdate = true;
                continue;
              }
              if ('metalness' in m && typeof m.metalness === 'number' && m.metalness > 0.55) {
                m.metalness = 0.55;
                if ('roughness' in m && typeof m.roughness === 'number' && m.roughness < 0.28) {
                  m.roughness = 0.28;
                }
              }
            }
          }
        });
        wrapper.add(raw);
        wrapper.userData.__customBoundsSize = {
          x: Math.max(0.1, size.x || 12),
          y: Math.max(0.1, size.y || 5.4),
          z: Math.max(0.1, size.z || 8),
        };
        wrapper.userData.__customOffset = {
          x: raw.position.x,
          y: raw.position.y,
          z: raw.position.z,
        };
        resolvedCustomGlbs.set(url, wrapper);
        resolve(wrapper);
      },
      undefined,
      (err) => {
        customGlbCache.delete(url);
        reject(err);
      }
    );
  });

  customGlbCache.set(url, promise);
  return promise;
}

// ============================================================================
// REFERENCE-COUNTED TEXTURE CACHE WITH MEMORY BUDGET (Phase 2 + Phase 3 Ready)
// ============================================================================
interface CachedTextureEntry {
  texture: THREE.Texture;
  refCount: number;
  lastUsedAt: number;
  estimatedBytes: number;
}

const textureLoader = new THREE.TextureLoader();
textureLoader.setCrossOrigin('anonymous');

const MAX_TEXTURE_CACHE_BYTES = 48 * 1024 * 1024; // 48 MB budget
const textureCache = new Map<string, CachedTextureEntry>();

function estimateTextureBytes(tex: THREE.Texture): number {
  const img = tex.image as { width?: number; height?: number } | undefined;
  const w = img?.width || 512;
  const h = img?.height || 512;
  // RGBA 4 bytes * ~1.33 mipmaps
  return Math.round(w * h * 4 * 1.33);
}

function evictZeroRefTexturesIfOverBudget(): void {
  let totalBytes = 0;
  for (const e of textureCache.values()) totalBytes += e.estimatedBytes;
  if (totalBytes <= MAX_TEXTURE_CACHE_BYTES) return;

  const evictable = Array.from(textureCache.entries())
    .filter(([, entry]) => entry.refCount <= 0)
    .sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt);

  for (const [key, entry] of evictable) {
    if (totalBytes <= MAX_TEXTURE_CACHE_BYTES * 0.8) break;
    entry.texture.dispose();
    textureCache.delete(key);
    totalBytes -= entry.estimatedBytes;
  }
}

export function acquireSharedTexture(url: string, onError?: () => void): THREE.Texture | null {
  if (!url) return null;
  const existing = textureCache.get(url);
  if (existing) {
    existing.refCount++;
    existing.lastUsedAt = Date.now();
    return existing.texture;
  }

  const tex = textureLoader.load(
    url,
    (loaded) => {
      loaded.colorSpace = THREE.SRGBColorSpace;
      const entry = textureCache.get(url);
      if (entry) {
        entry.estimatedBytes = estimateTextureBytes(loaded);
        evictZeroRefTexturesIfOverBudget();
      }
    },
    undefined,
    () => {
      const entry = textureCache.get(url);
      if (entry) {
        entry.texture.dispose();
        textureCache.delete(url);
      }
      onError?.();
    }
  );
  tex.colorSpace = THREE.SRGBColorSpace;

  textureCache.set(url, {
    texture: tex,
    refCount: 1,
    lastUsedAt: Date.now(),
    estimatedBytes: 512 * 512 * 4,
  });
  evictZeroRefTexturesIfOverBudget();
  return tex;
}

export function releaseSharedTexture(url: string): void {
  if (!url) return;
  const entry = textureCache.get(url);
  if (!entry) return;
  entry.refCount = Math.max(0, entry.refCount - 1);
  entry.lastUsedAt = Date.now();
  evictZeroRefTexturesIfOverBudget();
}

export function getTextureCacheStats(): { count: number; activeRefs: number; estimatedMB: number } {
  let totalBytes = 0;
  let activeRefs = 0;
  for (const e of textureCache.values()) {
    totalBytes += e.estimatedBytes;
    if (e.refCount > 0) activeRefs++;
  }
  return {
    count: textureCache.size,
    activeRefs,
    estimatedMB: Math.round((totalBytes / (1024 * 1024)) * 100) / 100,
  };
}

if (typeof window !== 'undefined') {
  void loadV28CustomBoothGlb('/models/booths/cotab_flagship_booth.glb').catch(() => {});
}
