import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createGrandExpoMedallionTexture } from '../sceneTextures';
import type { V28ClusterSpec, V28ExhibitionVersionDetail } from '../../services/v28Api';
import { computeDynamicEnvPlacements } from './v28EnvPlacement';

const plazaDracoLoader = new DRACOLoader();
plazaDracoLoader.setDecoderPath(
  typeof window !== 'undefined' ? `${window.location.origin}/draco/` : '/draco/'
);
const plazaLoader = new GLTFLoader();
plazaLoader.setDRACOLoader(plazaDracoLoader);
const plazaProtoPromises = new Map<string, Promise<THREE.Group>>();
const plazaProtoResolved = new Map<string, THREE.Group>();

// Shared materials for planter-near-ch.glb so mergeStaticPrototypeByMaterial merges 12 meshes -> 3 draw calls (zero Z-fighting!)
const PLANTER_WOOD_MAT = new THREE.MeshStandardMaterial({
  color: '#8c532b',
  roughness: 0.62,
  metalness: 0.04,
  side: THREE.FrontSide,
  polygonOffset: true,
  polygonOffsetFactor: 1,
  polygonOffsetUnits: 1,
});
const PLANTER_SOIL_MAT = new THREE.MeshStandardMaterial({
  color: '#2c2219',
  roughness: 0.95,
  metalness: 0.0,
});
const PLANTER_LEAF_MAT = new THREE.MeshStandardMaterial({
  color: '#2d6a4f',
  roughness: 0.68,
  metalness: 0.0,
  emissive: new THREE.Color(0.02, 0.05, 0.02),
  side: THREE.DoubleSide,
});

/**
 * Merges static meshes sharing the same material inside a loaded plaza/env GLB prototype
 * (e.g. umbrella.glb 42 meshes -> 4, planter-near-ch.glb 12 meshes -> 3) with 100% identical visuals.
 */
function mergeStaticPrototypeByMaterial(root: THREE.Group): THREE.Group {
  root.updateMatrixWorld(true);
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  let totalMeshes = 0;

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh || Array.isArray(mesh.material)) return;
      totalMeshes++;
      let geom = mesh.geometry.clone();
      geom.applyMatrix4(mesh.matrixWorld);
      if (geom.index) {
        geom = geom.toNonIndexed();
      }
      // Keep only standard attributes so mergeGeometries never fails on mismatched tangent/uv2
      for (const attrName of Object.keys(geom.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
          geom.deleteAttribute(attrName);
        }
      }
      if (!geom.getAttribute('normal')) {
        geom.computeVertexNormals();
      }
      const list = buckets.get(mesh.material) || [];
      list.push(geom);
      buckets.set(mesh.material, list);
    }
  });

  // Only replace if merging actually reduces draw calls
  if (totalMeshes <= buckets.size || buckets.size === 0) {
    for (const list of buckets.values()) {
      for (const g of list) g.dispose();
    }
    return root;
  }

  const mergedGroup = new THREE.Group();
  for (const [mat, geoms] of buckets.entries()) {
    // Ensure consistent UV presence within the same material bucket
    const allHaveUv = geoms.every((g) => Boolean(g.getAttribute('uv')));
    if (!allHaveUv) {
      for (const g of geoms) {
        if (g.getAttribute('uv')) g.deleteAttribute('uv');
      }
    }
    const merged = mergeGeometries(geoms, false);
    for (const g of geoms) g.dispose();
    if (!merged) {
      // Fallback safely to original unmerged prototype if any bucket fails
      return root;
    }
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mergedGroup.add(mesh);
  }
  return mergedGroup;
}

/**
 * Read-only shared GLB prototype loader for V27.4 / V27.5 Plaza Heritage Assets.
 * NEVER modifies or disposes shared V27.5 prototypes when a cluster unmounts.
 */
function loadV27PlazaPrototype(url: string): Promise<THREE.Group> {
  const existing = plazaProtoPromises.get(url);
  if (existing) return existing;
  const p = new Promise<THREE.Group>((resolve, reject) => {
    plazaLoader.load(
      url,
      (gltf) => {
        const rawRoot = gltf.scene;
        const isPlanterBench = url.includes('planter-near-ch.glb');
        rawRoot.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = false;
            mesh.receiveShadow = true;
            if (isPlanterBench) {
              if (mesh.name.startsWith('Component')) {
                mesh.material = PLANTER_WOOD_MAT;
              } else if (mesh.name.includes('009')) {
                mesh.material = PLANTER_SOIL_MAT;
              } else {
                mesh.material = PLANTER_LEAF_MAT;
              }
            }
          }
        });
        const root = mergeStaticPrototypeByMaterial(rawRoot);
        plazaProtoResolved.set(url, root);
        resolve(root);
      },
      undefined,
      (err) => {
        plazaProtoPromises.delete(url);
        reject(err);
      }
    );
  });
  plazaProtoPromises.set(url, p);
  return p;
}

const plazaProtoNormalized = new Map<string, THREE.Group>();

function getNormalizedPlazaClone(url: string, proto: THREE.Group, targetHeight?: number): THREE.Group {
  if (!targetHeight) {
    return proto.clone(true);
  }
  const cacheKey = `${url}|${targetHeight.toFixed(3)}`;
  let normalizedProto = plazaProtoNormalized.get(cacheKey);
  if (!normalizedProto) {
    const wrapper = new THREE.Group();
    const cloned = proto.clone(true);
    cloned.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const h = Math.max(0.0001, size.y);
    const scale = THREE.MathUtils.clamp(targetHeight / h, 0.0002, 5000.0);
    cloned.scale.setScalar(scale);
    cloned.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    wrapper.add(cloned);
    plazaProtoNormalized.set(cacheKey, wrapper);
    normalizedProto = wrapper;
  }
  return normalizedProto.clone(true);
}

let cachedWoodPlankTex: THREE.CanvasTexture | null = null;
function getSharedWoodPlankTexture(): THREE.CanvasTexture | null {
  if (cachedWoodPlankTex) return cachedWoodPlankTex;
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Base warm natural wood tone
  ctx.fillStyle = '#9c6b3b';
  ctx.fillRect(0, 0, size, size);

  // Horizontal wooden plank seams + alternating plank tones
  const planks = 8;
  const plankH = size / planks;
  for (let p = 0; p < planks; p += 1) {
    const y0 = p * plankH;
    ctx.fillStyle = p % 2 === 0 ? 'rgba(255, 224, 180, 0.14)' : 'rgba(62, 32, 10, 0.14)';
    ctx.fillRect(0, y0, size, plankH);

    // Fine wood grain fibers along each plank
    for (let g = 0; g < 18; g += 1) {
      const gy = y0 + 2 + ((g * 7 + p * 11) % Math.max(4, Math.floor(plankH - 4)));
      ctx.strokeStyle = g % 3 === 0 ? 'rgba(55, 28, 8, 0.28)' : 'rgba(240, 200, 145, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(size * 0.33, gy + ((g % 3) - 1) * 2.2, size * 0.66, gy - ((g % 2) - 0.5) * 2.2, size, gy);
      ctx.stroke();
    }

    // Dark plank seam line
    ctx.fillStyle = 'rgba(42, 20, 6, 0.55)';
    ctx.fillRect(0, y0, size, 1.8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  cachedWoodPlankTex = tex;
  return tex;
}

export const V27PlazaGlb: React.FC<{
  url: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  targetHeight?: number;
  disableShadows?: boolean;
  tintMode?: 'coconut_palm' | 'wood_brown' | 'hoian_house' | 'saigon_apartment' | 'sailboat_coral' | 'sailboat_azure' | 'sailboat_sunny';
  tintColor?: string;
}> = React.memo(({ url, position = [0, 0, 0], rotation = [0, 0, 0], targetHeight, disableShadows = false, tintMode, tintColor }) => {
  const [group, setGroup] = useState<THREE.Group | null>(() => {
    const cached = plazaProtoResolved.get(url);
    return cached ? getNormalizedPlazaClone(url, cached, targetHeight) : null;
  });

  useEffect(() => {
    let cancelled = false;
    const cached = plazaProtoResolved.get(url);
    if (cached) {
      setGroup(getNormalizedPlazaClone(url, cached, targetHeight));
      return;
    }
    loadV27PlazaPrototype(url)
      .then((proto) => {
        if (!cancelled) setGroup(getNormalizedPlazaClone(url, proto, targetHeight));
      })
      .catch((err) => {
        console.warn(`[V28 Env] Failed to load GLB ${url}:`, err);
      });
    return () => {
      cancelled = true;
    };
  }, [url, targetHeight]);

  useEffect(() => {
    if (!group) return;
    group.position.set(position[0], position[1], position[2]);
    group.rotation.set(rotation[0], rotation[1], rotation[2]);
    group.updateMatrixWorld(true);
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (disableShadows) {
          mesh.castShadow = false;
          mesh.receiveShadow = false;
        }
        if (tintMode === 'coconut_palm' && mesh.material) {
          const applyPalmTint = (m: THREE.Material) => {
            const std = m as THREE.MeshStandardMaterial;
            if (!std || !std.color) return std;
            if (std.userData?.__palmTinted) return std;
            const cloned = std.clone();
            const matName = (cloned.name || '').toLowerCase();
            if (matName.includes('bark') || matName.includes('cap_')) {
              cloned.color.set('#7a4b2a');
              cloned.roughness = 0.88;
            } else if (matName.includes('coconutskin')) {
              cloned.color.set('#558b2f');
              cloned.roughness = 0.58;
            } else if (matName.includes('frondstem')) {
              cloned.color.set('#3f6212');
              cloned.roughness = 0.78;
            } else if (matName.includes('leaflet_1')) {
              cloned.color.set('#1e7e34');
              cloned.roughness = 0.7;
              cloned.side = THREE.DoubleSide;
            } else if (matName.includes('leaflet_2')) {
              cloned.color.set('#228b22');
              cloned.roughness = 0.7;
              cloned.side = THREE.DoubleSide;
            } else if (matName.includes('leaflet_3')) {
              cloned.color.set('#2e7d32');
              cloned.roughness = 0.72;
              cloned.side = THREE.DoubleSide;
            } else if (matName.includes('leaflet') || matName.includes('clip')) {
              cloned.color.set('#166534');
              cloned.roughness = 0.72;
              cloned.side = THREE.DoubleSide;
            }
            cloned.userData.__palmTinted = true;
            cloned.needsUpdate = true;
            return cloned;
          };
          mesh.material = Array.isArray(mesh.material)
            ? mesh.material.map(applyPalmTint)
            : applyPalmTint(mesh.material);
        } else if (tintMode === 'wood_brown' && mesh.material) {
          const woodTex = getSharedWoodPlankTexture();
          const applyWoodTint = (m: THREE.Material) => {
            const std = m as THREE.MeshStandardMaterial;
            if (!std || !std.color) return std;
            if (std.userData?.__woodTinted) return std;
            const cloned = std.clone();
            cloned.color.set('#b88450');
            if (woodTex) {
              cloned.map = woodTex;
            }
            cloned.roughness = 0.86;
            cloned.metalness = 0.03;
            cloned.userData.__woodTinted = true;
            cloned.needsUpdate = true;
            return cloned;
          };
          mesh.material = Array.isArray(mesh.material)
            ? mesh.material.map(applyWoodTint)
            : applyWoodTint(mesh.material);
        } else if (tintMode === 'hoian_house' && mesh.material) {
          const resolvedColor = tintColor || '#f2c14e';
          const applyHoiAnTint = (m: THREE.Material) => {
            const std = m as THREE.MeshStandardMaterial;
            if (!std || !std.color) return std;
            if (std.userData?.__hoiAnTinted === resolvedColor) return std;
            const cloned = std.clone();
            const matName = (cloned.name || '').toLowerCase();
            // Clear flat yellow baked FBX map so each architectural part renders with crisp distinct colors
            cloned.map = null;
            if (matName.includes('rooftiles')) {
              cloned.color.set('#8c3824'); // Ngói âm dương nâu đỏ cổ
              cloned.roughness = 0.86;
            } else if (matName.includes('roofbase')) {
              cloned.color.set('#5c2a18'); // Diềm / khung mái gỗ nâu đậm
              cloned.roughness = 0.85;
            } else if (matName.includes('door')) {
              cloned.color.set('#4e2712'); // Cửa gỗ & cửa chớp nâu gụ
              cloned.roughness = 0.78;
            } else if (matName.includes('railing') || matName.includes('clumn') || matName.includes('column')) {
              cloned.color.set('#6b3b1e'); // Cột hiên & lan can gỗ ấm
              cloned.roughness = 0.8;
            } else if (matName.includes('base')) {
              cloned.color.set('#948c7e'); // Nền bậc thềm đá xám cổ
              cloned.roughness = 0.92;
            } else {
              // Tường nhà: mỗi căn một màu phố cổ riêng nổi bật
              cloned.color.set(resolvedColor);
              cloned.roughness = 0.88;
            }
            cloned.metalness = 0.03;
            cloned.transparent = false;
            cloned.opacity = 1.0;
            cloned.userData.__hoiAnTinted = resolvedColor;
            cloned.needsUpdate = true;
            return cloned;
          };
          mesh.material = Array.isArray(mesh.material)
            ? mesh.material.map(applyHoiAnTint)
            : applyHoiAnTint(mesh.material);
        } else if (tintMode === 'saigon_apartment' && mesh.material) {
          const facadeColor = tintColor || '#cfd6de';
          const applySaigonTint = (m: THREE.Material) => {
            const std = m as THREE.MeshStandardMaterial;
            if (!std || !std.color) return std;
            if (std.userData?.__saigonTinted === facadeColor) return std;
            const matName = (std.name || '').toLowerCase();
            // Keep caooc.glb's own authentic green foliage, water, wood & gray structural materials intact
            if (matName === 'green' || matName === 'water' || matName === 'brown' || matName === 'darkgrey' || matName === 'grey') {
              return std;
            }
            const cloned = std.clone();
            cloned.map = null;
            if (matName === 'cam' || /glass|window/i.test(matName)) {
              // Turkish 'Cam' = window glass -> crisp sky-blue glass
              cloned.color.set('#5ca4d6');
              cloned.roughness = 0.18;
              cloned.metalness = 0.35;
              cloned.transparent = false;
            } else if (matName.includes('kirmizi') || matName.includes('pano')) {
              // Small facade accent panels -> soft light blue
              cloned.color.set('#7fb3d5');
              cloned.roughness = 0.68;
              cloned.metalness = 0.06;
            } else if (matName.includes('siyah') || matName.includes('metal')) {
              // Railings, pipes & dark metal trim -> cool slate gray
              cloned.color.set('#475569');
              cloned.roughness = 0.48;
              cloned.metalness = 0.25;
            } else if (matName.includes('beyaz') || matName.includes('pvc') || matName.includes('marble')) {
              // Window frames & crisp trims -> bright cool white-gray
              cloned.color.set('#e8edf2');
              cloned.roughness = 0.66;
              cloned.metalness = 0.04;
            } else {
              // Main wall ('Pembe duvar', 'Duvar') -> clean modern gray
              cloned.color.set(facadeColor);
              cloned.roughness = 0.78;
              cloned.metalness = 0.02;
            }
            cloned.userData.__saigonTinted = facadeColor;
            cloned.needsUpdate = true;
            return cloned;
          };
          mesh.material = Array.isArray(mesh.material)
            ? mesh.material.map(applySaigonTint)
            : applySaigonTint(mesh.material);
        } else if (
          (tintMode === 'sailboat_coral' || tintMode === 'sailboat_azure' || tintMode === 'sailboat_sunny') &&
          mesh.material
        ) {
          const palette =
            tintMode === 'sailboat_coral'
              ? { mainSail: '#ffffff', accentSail: '#ef4444', hull: '#dc2626' }
              : tintMode === 'sailboat_azure'
                ? { mainSail: '#ffffff', accentSail: '#0284c7', hull: '#1d4ed8' }
                : { mainSail: '#fffbeb', accentSail: '#f59e0b', hull: '#0d9488' };
          const applySailboatTint = (m: THREE.Material) => {
            const std = m as THREE.MeshStandardMaterial;
            if (!std || !std.color) return std;
            if (std.userData?.__sailboatTinted === tintMode) return std;
            const matName = (std.name || '').toLowerCase();
            const isMainSail = matName === 'dbl_group_001';
            const isAccentSail = matName === 'dbl_group_002';
            const isHullAccent = matName === 'dbl_cilnuevos_005' || matName === 'dbl_cilnuevos_006';
            if (!isMainSail && !isAccentSail && !isHullAccent) return std;
            const cloned = std.clone();
            if (isMainSail) {
              cloned.color.set(palette.mainSail);
              cloned.roughness = 0.65;
            } else if (isAccentSail) {
              cloned.color.set(palette.accentSail);
              cloned.roughness = 0.62;
            } else {
              cloned.color.set(palette.hull);
              cloned.roughness = 0.45;
            }
            cloned.userData.__sailboatTinted = tintMode;
            cloned.needsUpdate = true;
            return cloned;
          };
          mesh.material = Array.isArray(mesh.material)
            ? mesh.material.map(applySailboatTint)
            : applySailboatTint(mesh.material);
        }
      }
      obj.matrixAutoUpdate = false;
      obj.updateMatrix();
    });
  }, [group, position[0], position[1], position[2], rotation[0], rotation[1], rotation[2], disableShadows, tintMode, tintColor]);

  if (!group) return null;
  return <primitive object={group} dispose={null} />;
});

/**
 * Exact V27.5 Satin Architectural Terrazzo Floor Texture (from GrandExpoHall.tsx palette).
 */
export function useV27TerrazzoFloorTexture(hallWidth: number, hallDepth: number): THREE.CanvasTexture {
  const tex = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#e4e8ee';
      ctx.fillRect(0, 0, 512, 512);
      const tones = ['#e6eaf0', '#e0e5ec', '#e2e7ee', '#e7ebf1'];
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 2; c++) {
          ctx.fillStyle = tones[r * 2 + c];
          ctx.fillRect(c * 256 + 2, r * 256 + 2, 252, 252);
        }
      }
      for (let i = 0; i < 380; i++) {
        const fx = ((i * 197 + 31) % 508) + 2;
        const fy = ((i * 313 + 67) % 508) + 2;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(148, 163, 184, 0.14)' : 'rgba(255, 255, 255, 0.22)';
        ctx.fillRect(fx, fy, 2, 2);
      }
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.30)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 256);
      ctx.lineTo(512, 256);
      ctx.moveTo(256, 0);
      ctx.lineTo(256, 512);
      ctx.stroke();
    }
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(Math.max(8, Math.round(hallWidth / 6)), Math.max(8, Math.round(hallDepth / 6)));
    t.anisotropy = 4;
    return t;
  }, [hallWidth, hallDepth]);

  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

const CHAMPAGNE_MAT = new THREE.MeshStandardMaterial({
  color: '#d6be96',
  roughness: 0.28,
  metalness: 0.78,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
});

const COURTYARD_PAD_MAT = new THREE.MeshStandardMaterial({
  color: '#dce2ea',
  roughness: 0.56,
  metalness: 0.06,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
});

const AVENUE_STRIP_MAT = new THREE.MeshStandardMaterial({
  color: '#d7e2ee',
  roughness: 0.55,
  metalness: 0.08,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
});

const BEACH_COURTYARD_PAD_MAT = new THREE.MeshStandardMaterial({
  color: '#f1d6a7',
  roughness: 0.92,
  metalness: 0.0,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
});

const BEACH_AVENUE_STRIP_MAT = new THREE.MeshStandardMaterial({
  color: '#eed09a',
  roughness: 0.9,
  metalness: 0.0,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
});

const MEKONG_COURTYARD_PAD_MAT = new THREE.MeshStandardMaterial({
  color: '#ecd88e',
  roughness: 0.72,
  metalness: 0.04,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
});

const MEKONG_AVENUE_STRIP_MAT = new THREE.MeshStandardMaterial({
  color: '#e5cf82',
  roughness: 0.72,
  metalness: 0.04,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
});

export interface V27VisualKitLayerProps {
  world: V28ExhibitionVersionDetail;
  playerX: number;
  playerZ: number;
  isOverview: boolean;
  onOpenDirectoryMap?: () => void;
}

function createDirectoryMonumentTexture(world: V28ExhibitionVersionDetail): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 512;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Deep navy digital kiosk background
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0b192c');
  bg.addColorStop(0.55, '#102542');
  bg.addColorStop(1, '#091526');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle glowing cyan frame border
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  // Header pill badge
  ctx.fillStyle = '#0ea5e9';
  ctx.beginPath();
  ctx.roundRect(110, 30, w - 220, 38, 19);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 18px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🗺  BẢN ĐỒ TRIỂN LÃM', w / 2, 50);

  // Main title
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 28px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('CON ĐƯỜNG NÔNG SẢN', w / 2, 102);

  // Subtitle stats
  const zones = world.zones || [];
  const boothCount = world.booths?.length ?? 0;
  ctx.fillStyle = '#93c5fd';
  ctx.font = '600 17px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`${zones.length} Khu vực  •  ${boothCount} Gian hàng 3D`, w / 2, 134);

  // Divider line
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(34, 156);
  ctx.lineTo(w - 34, 156);
  ctx.stroke();

  // Zone directory cards (2 columns, up to 8 zones)
  const displayZones = zones.slice(0, 8);
  const badgeColors = ['#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#f97316', '#3b82f6'];
  const cardW = 212;
  const cardH = 74;
  const startX = 34;
  const startY = 178;
  const gapX = 20;
  const gapY = 16;

  displayZones.forEach((z, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = startX + col * (cardW + gapX);
    const y = startY + row * (cardH + gapY);

    ctx.fillStyle = 'rgba(30, 41, 59, 0.88)';
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Zone code pill
    ctx.fillStyle = badgeColors[idx % badgeColors.length];
    ctx.beginPath();
    ctx.roundRect(x + 12, y + 14, 44, 44, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 22px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(z.code || String.fromCharCode(65 + idx), x + 34, y + 37);

    // Zone name
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
    const rawName = (z.displayName || `Khu ${z.code}`).trim();
    const label = rawName.length > 15 ? `${rawName.slice(0, 14)}…` : rawName;
    ctx.fillText(label, x + 66, y + 30);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`Khu ${z.code || ''}`, x + 66, y + 51);
  });

  // Bottom glowing CTA button
  const btnY = h - 84;
  const btnGrad = ctx.createLinearGradient(56, btnY, w - 56, btnY);
  btnGrad.addColorStop(0, '#0284c7');
  btnGrad.addColorStop(1, '#10b981');
  ctx.fillStyle = btnGrad;
  ctx.beginPath();
  ctx.roundRect(56, btnY, w - 112, 50, 25);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 19px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('👆 Bấm để mở Sơ đồ 2D', w / 2, btnY + 26);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Full V27.5 Environment Heritage Layer for V28:
 * - Main Welcome Plaza (Welcome Desk, Clickable Directory Monument, Mini Café, Rest Lounge, Planter Islands)
 * - North Focal Check-In Photo Stage
 * - Streamed U-Shaped Courtyard Plazas with Medallion & Deterministic V27.5 Centerpiece Variations
 */
export const V27VisualKitLayer: React.FC<V27VisualKitLayerProps> = React.memo(
  ({ world, playerX, playerZ, isOverview, onOpenDirectoryMap }) => {
    const medallionTex = useMemo(() => createGrandExpoMedallionTexture(), []);
    useEffect(() => () => medallionTex.dispose(), [medallionTex]);
    const directoryTex = useMemo(
      () => createDirectoryMonumentTexture(world),
      [world.zones, world.booths.length]
    );
    useEffect(() => () => { directoryTex?.dispose(); }, [directoryTex]);

    const welcomeZ = (world.welcomeAreaBounds.minZ + world.welcomeAreaBounds.maxZ) / 2;
    const clusters: V28ClusterSpec[] = world.clusters || [];
    const avenueW = world.centralAvenueBounds.maxX - world.centralAvenueBounds.minX;
    const entryLen = world.centralAvenueBounds.maxZ - world.centralAvenueBounds.minZ;
    const entryCenterZ = (world.centralAvenueBounds.minZ + world.centralAvenueBounds.maxZ) / 2;
    const wingPropX = Math.min(18.5, Math.max(12.5, world.hallWidth / 2 - 5.2));
    const isSixBoothParity = clusters.length === 1 && world.booths.length === 6;
    const isBeachTheme = world.environmentTheme === 'nha_trang_beach';
    const isMekongTheme = world.environmentTheme === 'mekong_floating_market';
    const useSeamlessGroundPaving =
      world.environmentTheme === 'nguyen_hue_street' ||
      world.environmentTheme === 'countryside_village' ||
      world.environmentTheme === 'hoi_an_old_town' ||
      world.environmentTheme === 'da_lat_highland' ||
      world.environmentTheme === 'mekong_floating_market';
    const avenueMat = isBeachTheme
      ? BEACH_AVENUE_STRIP_MAT
      : isMekongTheme
        ? MEKONG_AVENUE_STRIP_MAT
        : AVENUE_STRIP_MAT;
    const courtyardMat = isBeachTheme
      ? BEACH_COURTYARD_PAD_MAT
      : isMekongTheme
        ? MEKONG_COURTYARD_PAD_MAT
        : COURTYARD_PAD_MAT;

    const envPlacements = useMemo(() => computeDynamicEnvPlacements(world), [world]);

    // Quantize streaming anchor to 6m buckets so walking does not churn React reconciliation every frame
    const qX = Math.round(playerX / 6) * 6;
    const qZ = Math.round(playerZ / 6) * 6;

    const northStageZ = world.hallBounds.minZ + 4.0;
    const mountNorthStage = isOverview || Math.hypot(qX, northStageZ - qZ) <= 78;

    const visibleEnvPlacements = useMemo(() => {
      if (isBeachTheme) return [];
      const maxDist = isOverview ? 64 : 46;
      return envPlacements.filter(
        (item) => Math.hypot(item.position[0] - qX, item.position[2] - qZ) <= maxDist
      );
    }, [envPlacements, qX, qZ, isOverview, isBeachTheme]);

    return (
      <group name="V27VisualKitHeritageLayer">
        {/* North-South Central Main Avenue Spine matching world.centralAvenueBounds */}
        {!useSeamlessGroundPaving && (
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.015, entryCenterZ]}
            receiveShadow
            material={avenueMat}
          >
            <planeGeometry args={[avenueW - 0.6, entryLen]} />
          </mesh>
        )}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-avenueW / 2 + 0.35, 0.021, entryCenterZ]} material={CHAMPAGNE_MAT}>
          <planeGeometry args={[0.26, entryLen]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[avenueW / 2 - 0.35, 0.021, entryCenterZ]} material={CHAMPAGNE_MAT}>
          <planeGeometry args={[0.26, entryLen]} />
        </mesh>

        {/* Main Entrance Plaza Heritage GLBs (South Welcome Area) */}
        <group position={[0, 0, welcomeZ]}>
          <V27PlazaGlb url="/models/plaza/v27_4/welcome_desk_v27_4.glb" position={[-9.6, 0, 0.3]} />
          {/* Clickable V27.5 Directory Monument -> opens Interactive 2D Exhibition Map */}
          <group
            position={[9.6, 0, 0.3]}
            onClick={(e) => {
              e.stopPropagation();
              onOpenDirectoryMap?.();
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={(e) => {
              e.stopPropagation();
              document.body.style.cursor = 'auto';
            }}
          >
            <V27PlazaGlb url="/models/plaza/v27_4/directory_monument_v27_4.glb" />
            {directoryTex && (
              <>
                <mesh position={[0, 1.38, 0.205]}>
                  <planeGeometry args={[1.62, 2.02]} />
                  <meshBasicMaterial map={directoryTex} toneMapped={false} />
                </mesh>
                <mesh position={[0, 1.38, -0.205]} rotation={[0, Math.PI, 0]}>
                  <planeGeometry args={[1.62, 2.02]} />
                  <meshBasicMaterial map={directoryTex} toneMapped={false} />
                </mesh>
              </>
            )}
          </group>
          <V27PlazaGlb url="/models/plaza/v27_4/mini_cafe_corner_v27_4.glb" position={[-wingPropX, 0, -0.4]} />
          <V27PlazaGlb url="/models/plaza/v27_4/rest_lounge_v27_4.glb" position={[wingPropX, 0, -0.4]} />
          {!isSixBoothParity && !isBeachTheme && (
            <>
              {/* Phase 5: Realistic tree & lush planter replacing geometric sphere placeholder */}
              <V27PlazaGlb
                url="/models/env/tree-gian.glb"
                position={[-9.2, 0, -4.6]}
                targetHeight={3.65}
              />
              <V27PlazaGlb
                url="/models/env/planter-near-ch.glb"
                position={[-7.8, 0, -3.4]}
                targetHeight={1.25}
              />
              <V27PlazaGlb
                url="/models/env/tree-gian.glb"
                position={[9.2, 0, -4.6]}
                rotation={[0, Math.PI, 0]}
                targetHeight={3.65}
              />
              <V27PlazaGlb
                url="/models/env/planter-near-ch.glb"
                position={[7.8, 0, -3.4]}
                rotation={[0, Math.PI, 0]}
                targetHeight={1.25}
              />
            </>
          )}
        </group>

        {/* North Focal Check-In Photo Stage (progressively streamed as visitor approaches north hall) */}
        {mountNorthStage && (
          <V27PlazaGlb
            url="/models/plaza/v27_4/checkin_stage_v27_4.glb"
            position={[0, 0, northStageZ]}
          />
        )}

        {/* 6-Booth U-Shaped Cluster Courtyard Plazas + Streamed V27.5 Centerpiece Variations */}
        {clusters.map((c) => {
          const dist = Math.hypot(c.centerX - qX, c.centerZ - qZ);
          // Stream heavy V27.5 plaza GLB centerpieces for nearby clusters (<= 50m, or nearest 4 in Overview)
          const mountCenterpieceGlb = isOverview ? c.clusterIndex < 4 : dist <= 50;
          return (
            <group key={c.clusterId} position={[c.centerX, 0, c.centerZ]}>
              {/* Architectural Courtyard Pad + Champagne Perimeter Inlay */}
              {!useSeamlessGroundPaving && (
                <mesh
                  rotation={[-Math.PI / 2, 0, 0]}
                  position={[0, 0.012, 0]}
                  receiveShadow
                  material={courtyardMat}
                >
                  <planeGeometry args={[c.width - 1.5, c.depth - 1.5]} />
                </mesh>
              )}
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.022, 0]} renderOrder={1}>
                <circleGeometry args={[5.4, 32]} />
                <meshBasicMaterial
                  map={medallionTex}
                  transparent
                  opacity={0.85}
                  depthWrite={false}
                  polygonOffset
                  polygonOffsetFactor={-3}
                  polygonOffsetUnits={-3}
                />
              </mesh>

              {/* Barista Mini Café Corner copied inside every zone's center circle */}
              {mountCenterpieceGlb && (
                <V27PlazaGlb
                  url="/models/plaza/v27_4/mini_cafe_corner_v27_4.glb"
                  position={[0, 0, 0]}
                  rotation={[0, c.centerX < 0 ? Math.PI / 2 : -Math.PI / 2, 0]}
                  disableShadows
                />
              )}
            </group>
          );
        })}

        {/* Phase 4 + B.4: Distance-Streamed Landscaping & Street Furniture from /models/env/ */}
        <group name="V28DynamicEnvPropsLayer">
          {visibleEnvPlacements.map((item) => (
            <V27PlazaGlb
              key={item.id}
              url={item.url}
              position={item.position}
              rotation={[0, item.rotationY, 0]}
              targetHeight={item.targetHeight}
            />
          ))}
        </group>
      </group>
    );
  }
);
