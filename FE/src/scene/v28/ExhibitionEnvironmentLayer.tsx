import React, { useMemo } from 'react';
import * as THREE from 'three';
import type { V28EnvironmentTheme, V28ExhibitionVersionDetail } from '../../services/v28Api';
import { V27PlazaGlb } from './V27VisualKit';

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
        floorTint: '#f1f5f9',
        apronColor: '#f5d08a',
      };
    case 'countryside_village':
      return {
        skyColor: '#bae6fd',
        fogColor: '#ecfccb',
        ambientIntensity: 0.92,
        hemiSky: '#e0f2fe',
        hemiGround: '#d9f99d',
        hemiIntensity: 0.85,
        sunIntensity: 1.32,
        sunColor: '#fffbeb',
        floorTint: '#f5d0c5',
        apronColor: '#84cc16',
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
        hemiGround: '#a7f3d0',
        hemiIntensity: 0.86,
        sunIntensity: 1.35,
        sunColor: '#fffbeb',
        floorTint: '#fde68a',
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

const CLOUD_MAT = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.88 });
const TRUNK_MAT = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.88 });
const FOLIAGE_MAT = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.78 });
const PALM_FROND_MAT = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.72 });
const SAND_MAT = new THREE.MeshStandardMaterial({ color: '#f3d19c', roughness: 0.94 });
const OCEAN_MAT = new THREE.MeshStandardMaterial({
  color: '#0284c7',
  roughness: 0.18,
  metalness: 0.12,
  transparent: true,
  opacity: 0.92,
});
const FOAM_MAT = new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.72 });
const BAMBOO_MAT = new THREE.MeshStandardMaterial({ color: '#4d7c0f', roughness: 0.65 });
const TILE_ROOF_MAT = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.72 });
const BRICK_MAT = new THREE.MeshStandardMaterial({ color: '#c2410c', roughness: 0.86 });
const LOTUS_POND_MAT = new THREE.MeshStandardMaterial({
  color: '#0ea5e9',
  roughness: 0.2,
  metalness: 0.1,
  transparent: true,
  opacity: 0.88,
});
const LOTUS_LEAF_MAT = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.7 });
const LOTUS_FLOWER_MAT = new THREE.MeshStandardMaterial({ color: '#f472b6', roughness: 0.55 });
const CITY_WALL_MATS = [
  new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.55 }),
  new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.5 }),
  new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.45, metalness: 0.15 }),
];
const CITY_GLASS_MAT = new THREE.MeshStandardMaterial({
  color: '#38bdf8',
  roughness: 0.15,
  metalness: 0.45,
});
const LAMP_POLE_MAT = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4, metalness: 0.5 });
const HOI_AN_WALL_MAT = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.78 });
const HOI_AN_ROOF_MAT = new THREE.MeshStandardMaterial({ color: '#7c2d12', roughness: 0.8 });
const HOI_AN_WOOD_MAT = new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.7 });
const LANTERN_MATS = [
  new THREE.MeshBasicMaterial({ color: '#ef4444' }),
  new THREE.MeshBasicMaterial({ color: '#facc15' }),
  new THREE.MeshBasicMaterial({ color: '#ec4899' }),
  new THREE.MeshBasicMaterial({ color: '#22c55e' }),
];
const PINE_LEAF_MAT = new THREE.MeshStandardMaterial({ color: '#166534', roughness: 0.82 });
const DALAT_HILL_MAT = new THREE.MeshStandardMaterial({ color: '#4d7c0f', roughness: 0.9 });
const HYDRANGEA_MATS = [
  new THREE.MeshStandardMaterial({ color: '#60a5fa', roughness: 0.65 }),
  new THREE.MeshStandardMaterial({ color: '#a78bfa', roughness: 0.65 }),
  new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.65 }),
];
const MEKONG_RIVER_MAT = new THREE.MeshStandardMaterial({
  color: '#0d9488',
  roughness: 0.22,
  metalness: 0.1,
  transparent: true,
  opacity: 0.9,
});
const BOAT_WOOD_MAT = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.82 });
const FRUIT_CARGO_MATS = [
  new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.7 }),
  new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.7 }),
  new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.7 }),
];

const MorningClouds: React.FC<{ spreadX: number; spreadZ: number }> = React.memo(({ spreadX, spreadZ }) => {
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

const CoconutPalm: React.FC<{ position: [number, number, number]; scale?: number }> = React.memo(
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

const BambooCluster: React.FC<{ position: [number, number, number] }> = React.memo(({ position }) => (
  <group position={position}>
    {[
      [-0.4, 0, -0.2, 0.05],
      [0.2, 0, -0.35, -0.06],
      [0.45, 0, 0.25, 0.04],
      [-0.15, 0, 0.4, -0.03],
    ].map(([ox, oy, oz, tilt], i) => (
      <group key={i} position={[ox, oy, oz]} rotation={[tilt, 0, tilt]}>
        <mesh position={[0, 2.8, 0]} material={BAMBOO_MAT}>
          <cylinderGeometry args={[0.07, 0.09, 5.6, 6]} />
        </mesh>
        <mesh position={[0, 5.2, 0]} material={FOLIAGE_MAT}>
          <sphereGeometry args={[0.9, 8, 6]} />
        </mesh>
      </group>
    ))}
  </group>
));

export const ExhibitionEnvironmentLayer: React.FC<{
  world: V28ExhibitionVersionDetail;
  playerX?: number;
  playerZ?: number;
  isOverview?: boolean;
  lowDetail?: boolean;
}> = React.memo(
  ({ world, playerX = 0, playerZ = 0, isOverview = false, lowDetail = false }) => {
    const theme = world.environmentTheme || 'indoor_hall';
    if (theme === 'indoor_hall') return null;

    const halfW = world.hallWidth / 2;
    const halfD = world.hallDepth / 2;
    const detailScale = lowDetail ? 0.65 : 1;
    const isNearPlayer = (x: number, z: number, maxDist = 52) =>
      isOverview || Math.hypot(x - playerX, z - playerZ) <= maxDist * detailScale;

    if (theme === 'nguyen_hue_street') {
      const buildingCountPerSide = 3;
      const propCountPerSide = 4;
      return (
        <group name="EnvNguyenHueStreet">
          <MorningClouds spreadX={world.hallWidth} spreadZ={world.hallDepth} />
          {/* Streamed GLB buildings (on weak/low tier, swap 31-draw-call GLB for 1-draw-call lightweight blocks) */}
          {Array.from({ length: buildingCountPerSide }).map((_, idx) => {
            const z = -halfD + 22 + idx * ((world.hallDepth - 44) / Math.max(1, buildingCountPerSide - 1));
            const hLeft = 18 + ((idx * 5) % 6);
            const hRight = 19 + ((idx * 7) % 6);
            if (lowDetail) {
              const wMatL = CITY_WALL_MATS[idx % CITY_WALL_MATS.length];
              const wMatR = CITY_WALL_MATS[(idx + 1) % CITY_WALL_MATS.length];
              return (
                <React.Fragment key={`bldg-low-${idx}`}>
                  <mesh position={[-halfW - 14, hLeft / 2, z]} material={wMatL}>
                    <boxGeometry args={[12, hLeft, 14]} />
                  </mesh>
                  <mesh position={[halfW + 14, hRight / 2, z]} material={wMatR}>
                    <boxGeometry args={[12, hRight, 14]} />
                  </mesh>
                </React.Fragment>
              );
            }
            return (
              <React.Fragment key={`bldg-${idx}`}>
                {isNearPlayer(-halfW - 14, z, 85) && (
                  <V27PlazaGlb
                    url="/models/env/nguyen_hue_stree/pink-apartment.glb"
                    position={[-halfW - 14, 0, z]}
                    rotation={[0, Math.PI / 2, 0]}
                    targetHeight={hLeft}
                    disableShadows
                  />
                )}
                {isNearPlayer(halfW + 14, z, 85) && (
                  <V27PlazaGlb
                    url="/models/env/nguyen_hue_stree/pink-apartment.glb"
                    position={[halfW + 14, 0, z]}
                    rotation={[0, -Math.PI / 2, 0]}
                    targetHeight={hRight}
                    disableShadows
                  />
                )}
              </React.Fragment>
            );
          })}
          {/* Distance-streamed streetlamps, benches & planters (only within 52m of player) */}
          {Array.from({ length: propCountPerSide }).map((_, idx) => {
            const z = -halfD + 16 + idx * ((world.hallDepth - 32) / Math.max(1, propCountPerSide - 1));
            return (
              <React.Fragment key={`prop-${idx}`}>
                {isNearPlayer(-halfW - 1.6, z, 52) && (
                  <>
                    <V27PlazaGlb
                      url="/models/env/nguyen_hue_stree/Street_Lamp.glb"
                      position={[-halfW - 1.6, 0, z]}
                      rotation={[0, Math.PI / 2, 0]}
                      targetHeight={5.4}
                      disableShadows
                    />
                    <V27PlazaGlb
                      url="/models/env/nguyen_hue_stree/bench.glb"
                      position={[-halfW - 2.2, 0, z + 4.5]}
                      rotation={[0, Math.PI / 2, 0]}
                      targetHeight={0.95}
                      disableShadows
                    />
                    {!lowDetail && (
                      <V27PlazaGlb
                        url="/models/env/planter.glb"
                        position={[-halfW - 2.2, 0, z - 2.2]}
                        targetHeight={1.0}
                        disableShadows
                      />
                    )}
                  </>
                )}
                {isNearPlayer(halfW + 1.6, z, 52) && (
                  <>
                    <V27PlazaGlb
                      url="/models/env/nguyen_hue_stree/Street_Lamp.glb"
                      position={[halfW + 1.6, 0, z]}
                      rotation={[0, -Math.PI / 2, 0]}
                      targetHeight={5.4}
                      disableShadows
                    />
                    <V27PlazaGlb
                      url="/models/env/nguyen_hue_stree/bench.glb"
                      position={[halfW + 2.2, 0, z + 4.5]}
                      rotation={[0, -Math.PI / 2, 0]}
                      targetHeight={0.95}
                      disableShadows
                    />
                    {!lowDetail && (
                      <V27PlazaGlb
                        url="/models/env/planter.glb"
                        position={[halfW + 2.2, 0, z - 2.2]}
                        targetHeight={1.0}
                        disableShadows
                      />
                    )}
                  </>
                )}
              </React.Fragment>
            );
          })}
        </group>
      );
    }

    if (theme === 'nha_trang_beach') {
      const palmCount = Math.max(5, Math.floor(world.hallWidth / 14));
      return (
        <group name="EnvNhaTrangBeach">
          <MorningClouds spreadX={world.hallWidth} spreadZ={world.hallDepth} />
          {/* Golden Sandy Beach strip along the North/back horizon & East side */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, -halfD - 18]} material={SAND_MAT}>
            <planeGeometry args={[world.hallWidth + 160, 28]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[halfW + 18, -0.02, 0]} material={SAND_MAT}>
            <planeGeometry args={[28, world.hallDepth + 120]} />
          </mesh>
          {/* Sparkling Turquoise Ocean horizon */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.08, -halfD - 88]} material={OCEAN_MAT}>
            <planeGeometry args={[world.hallWidth + 280, 120]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[halfW + 88, -0.08, 0]} material={OCEAN_MAT}>
            <planeGeometry args={[120, world.hallDepth + 240]} />
          </mesh>
          {/* Shoreline white sea foam */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, -halfD - 29]} material={FOAM_MAT}>
            <planeGeometry args={[world.hallWidth + 160, 2.2]} />
          </mesh>
          {/* Coconut Palms & Sailboats along the coastal promenade */}
          {Array.from({ length: palmCount }).map((_, idx) => {
            const x = -halfW + 6 + idx * ((world.hallWidth - 12) / Math.max(1, palmCount - 1));
            if (lowDetail) {
              return <CoconutPalm key={`north-${idx}`} position={[x, 0, -halfD - 4]} scale={1 + (idx % 3) * 0.12} />;
            }
            return (
              <V27PlazaGlb
                key={`north-${idx}`}
                url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                position={[x, 0, -halfD - 4]}
                rotation={[0, idx * 1.1, 0]}
                targetHeight={7.2}
                disableShadows
              />
            );
          })}
          {!lowDetail && (
            <>
              <V27PlazaGlb
                url="/models/env/nha_trang_beach/sailboat.glb"
                position={[-halfW * 0.4, 0, -halfD - 52]}
                rotation={[0, 0.5, 0]}
                targetHeight={6.2}
                disableShadows
              />
              <V27PlazaGlb
                url="/models/env/nha_trang_beach/sailboat.glb"
                position={[halfW * 0.45, 0, -halfD - 62]}
                rotation={[0, -0.4, 0]}
                targetHeight={5.6}
                disableShadows
              />
              <V27PlazaGlb
                url="/models/env/nha_trang_beach/sailboat.glb"
                position={[halfW + 45, 0, 0]}
                rotation={[0, 0.2, 0]}
                targetHeight={5.8}
                disableShadows
              />
            </>
          )}
          {Array.from({ length: 4 }).map((_, idx) => {
            const z = -halfD + 10 + idx * ((world.hallDepth - 20) / 3);
            return (
              <React.Fragment key={`east-${idx}`}>
                <CoconutPalm position={[halfW + 4.5, 0, z]} scale={1.1} />
                <V27PlazaGlb
                  url="/models/env/umbrella.glb"
                  position={[halfW + 12, 0, z + 3]}
                  targetHeight={2.6}
                />
              </React.Fragment>
            );
          })}
          {Array.from({ length: 4 }).map((_, idx) => {
            const x = -halfW + 8 + idx * ((world.hallWidth - 16) / 3);
            return (
              <V27PlazaGlb
                key={`beach-umb-${idx}`}
                url="/models/env/umbrella.glb"
                position={[x, 0, -halfD - 11]}
                targetHeight={2.6}
              />
            );
          })}
        </group>
      );
    }

    if (theme === 'hoi_an_old_town') {
      const houseCount = Math.min(4, Math.max(3, Math.floor(world.hallDepth / 30)));
      return (
        <group name="EnvHoiAnOldTown">
          <MorningClouds spreadX={world.hallWidth} spreadZ={world.hallDepth} />
          {/* Hoai River & Wooden Boats along the North horizon */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, -halfD - 28]} material={LOTUS_POND_MAT}>
            <planeGeometry args={[world.hallWidth + 200, 36]} />
          </mesh>
          {!lowDetail && (
            <>
              <V27PlazaGlb
                url="/models/env/hoi_an_old_town/boat_opt.glb"
                position={[-halfW * 0.35, 0.05, -halfD - 20]}
                rotation={[0, 0.35, 0]}
                targetHeight={1.8}
                disableShadows
              />
              <V27PlazaGlb
                url="/models/env/hoi_an_old_town/boat_opt.glb"
                position={[halfW * 0.35, 0.05, -halfD - 24]}
                rotation={[0, -0.45, 0]}
                targetHeight={1.8}
                disableShadows
              />
            </>
          )}
          {/* Real GLB Hoi An Ancient Houses (fallback to stylized boxes in lowDetail) */}
          {Array.from({ length: houseCount }).map((_, idx) => {
            const z = -halfD + 16 + idx * ((world.hallDepth - 32) / Math.max(1, houseCount - 1));
            const lMat = LANTERN_MATS[idx % LANTERN_MATS.length];
            const lMat2 = LANTERN_MATS[(idx + 2) % LANTERN_MATS.length];
            if (!lowDetail) {
              return (
                <React.Fragment key={`hoian-glb-${idx}`}>
                  {isNearPlayer(-halfW - 9, z, 72) && (
                    <group>
                      <V27PlazaGlb
                        url="/models/env/hoi_an_old_town/hoian_house_opt.glb"
                        position={[-halfW - 9, 0, z]}
                        rotation={[0, Math.PI / 2, 0]}
                        targetHeight={8.5}
                        disableShadows
                      />
                      <mesh position={[-halfW - 3.4, 4.8, z - 2]} material={lMat}>
                        <sphereGeometry args={[0.38, 8, 6]} />
                      </mesh>
                      <mesh position={[-halfW - 3.4, 4.8, z + 2]} material={lMat2}>
                        <sphereGeometry args={[0.38, 8, 6]} />
                      </mesh>
                    </group>
                  )}
                  {isNearPlayer(halfW + 9, z, 72) && (
                    <group>
                      <V27PlazaGlb
                        url="/models/env/hoi_an_old_town/hoian_house_opt.glb"
                        position={[halfW + 9, 0, z]}
                        rotation={[0, -Math.PI / 2, 0]}
                        targetHeight={8.5}
                        disableShadows
                      />
                      <mesh position={[halfW + 3.4, 4.8, z - 2]} material={lMat2}>
                        <sphereGeometry args={[0.38, 8, 6]} />
                      </mesh>
                      <mesh position={[halfW + 3.4, 4.8, z + 2]} material={lMat}>
                        <sphereGeometry args={[0.38, 8, 6]} />
                      </mesh>
                    </group>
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

    if (theme === 'da_lat_highland') {
      const pineCount = Math.max(6, Math.floor(world.hallDepth / 14));
      return (
        <group name="EnvDaLatHighland">
          <MorningClouds spreadX={world.hallWidth} spreadZ={world.hallDepth} />
          {/* Rolling Green Highland Hills in the background */}
          <mesh position={[-halfW * 0.45, -2, -halfD - 36]} scale={[1.8, 0.55, 1.2]} material={DALAT_HILL_MAT}>
            <sphereGeometry args={[28, 18, 12]} />
          </mesh>
          <mesh position={[halfW * 0.45, -2, -halfD - 42]} scale={[2.0, 0.65, 1.3]} material={DALAT_HILL_MAT}>
            <sphereGeometry args={[30, 18, 12]} />
          </mesh>
          {/* Pine Trees & Sunflowers flanking the avenue (real GLBs when !lowDetail) */}
          {Array.from({ length: pineCount }).map((_, idx) => {
            const z = -halfD + 8 + idx * (world.hallDepth / pineCount);
            const flowerMat = HYDRANGEA_MATS[idx % HYDRANGEA_MATS.length];
            const hScale = 1 + (idx % 3) * 0.18;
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
                    <mesh position={[-halfW - 1.8, 0.45, z]} material={flowerMat}>
                      <sphereGeometry args={[0.65, 8, 6]} />
                    </mesh>
                    <mesh position={[halfW + 1.8, 0.45, z]} material={flowerMat}>
                      <sphereGeometry args={[0.65, 8, 6]} />
                    </mesh>
                  </>
                ) : (
                  <>
                    {isNearPlayer(-halfW - 5.5, z, 68) && (
                      <>
                        <V27PlazaGlb
                          url="/models/env/da_lat_highland/pine_opt.glb"
                          position={[-halfW - 5.5, 0, z]}
                          rotation={[0, idx * 0.9, 0]}
                          targetHeight={8.5 * hScale}
                          disableShadows
                        />
                        <V27PlazaGlb
                          url="/models/env/da_lat_highland/sunflowers.glb"
                          position={[-halfW - 2.0, 0, z]}
                          targetHeight={1.25}
                          disableShadows
                        />
                      </>
                    )}
                    {isNearPlayer(halfW + 5.5, z, 68) && (
                      <>
                        <V27PlazaGlb
                          url="/models/env/da_lat_highland/pine_opt.glb"
                          position={[halfW + 5.5, 0, z]}
                          rotation={[0, idx * 1.3, 0]}
                          targetHeight={8.5 * hScale}
                          disableShadows
                        />
                        <V27PlazaGlb
                          url="/models/env/da_lat_highland/sunflowers.glb"
                          position={[halfW + 2.0, 0, z]}
                          targetHeight={1.25}
                          disableShadows
                        />
                      </>
                    )}
                  </>
                )}
                {!lowDetail && isNearPlayer(-halfW - 2.2, z, 52) && (
                  <V27PlazaGlb
                    url="/models/env/da_lat_highland/wooden_bench_opt.glb"
                    position={[-halfW - 2.2, 0, z + 3.2]}
                    rotation={[0, Math.PI / 2, 0]}
                    targetHeight={0.95}
                    disableShadows
                  />
                )}
                {!lowDetail && isNearPlayer(halfW + 2.2, z, 52) && (
                  <V27PlazaGlb
                    url="/models/env/da_lat_highland/wooden_bench_opt.glb"
                    position={[halfW + 2.2, 0, z + 3.2]}
                    rotation={[0, -Math.PI / 2, 0]}
                    targetHeight={0.95}
                    disableShadows
                  />
                )}
              </React.Fragment>
            );
          })}
          {!lowDetail && (
            <>
              <V27PlazaGlb
                url="/models/env/da_lat_highland/wood_cabin.glb"
                position={[-halfW - 14, 0, -halfD * 0.4]}
                rotation={[0, Math.PI / 3, 0]}
                targetHeight={6.8}
                disableShadows
              />
              <V27PlazaGlb
                url="/models/env/da_lat_highland/wood_cabin.glb"
                position={[halfW + 14, 0, halfD * 0.25]}
                rotation={[0, -Math.PI / 3, 0]}
                targetHeight={6.8}
                disableShadows
              />
            </>
          )}
        </group>
      );
    }

    if (theme === 'mekong_floating_market') {
      const boatCount = Math.max(5, Math.floor(world.hallDepth / 18));
      return (
        <group name="EnvMekongFloatingMarket">
          <MorningClouds spreadX={world.hallWidth} spreadZ={world.hallDepth} />
          {/* Mekong River waters flanking left, right & north horizon */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-halfW - 35, -0.06, 0]} material={MEKONG_RIVER_MAT}>
            <planeGeometry args={[62, world.hallDepth + 160]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[halfW + 35, -0.06, 0]} material={MEKONG_RIVER_MAT}>
            <planeGeometry args={[62, world.hallDepth + 160]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.06, -halfD - 45]} material={MEKONG_RIVER_MAT}>
            <planeGeometry args={[world.hallWidth + 200, 80]} />
          </mesh>
          {/* Floating Market Wooden Boats with Fruit Baskets & Coconut Palms */}
          {Array.from({ length: boatCount }).map((_, idx) => {
            const z = -halfD + 10 + idx * (world.hallDepth / boatCount);
            const cargoL = FRUIT_CARGO_MATS[idx % FRUIT_CARGO_MATS.length];
            const cargoR = FRUIT_CARGO_MATS[(idx + 1) % FRUIT_CARGO_MATS.length];
            return (
              <React.Fragment key={idx}>
                {lowDetail ? (
                  <>
                    <group position={[-halfW - 7.5, 0.12, z]} rotation={[0, 0.12, 0]}>
                      <mesh position={[0, 0.25, 0]} material={BOAT_WOOD_MAT}>
                        <boxGeometry args={[2.2, 0.65, 6.2]} />
                      </mesh>
                      <mesh position={[0, 0.72, 0]} material={cargoL}>
                        <sphereGeometry args={[0.95, 10, 8]} />
                      </mesh>
                    </group>
                    <group position={[halfW + 7.5, 0.12, z]} rotation={[0, -0.14, 0]}>
                      <mesh position={[0, 0.25, 0]} material={BOAT_WOOD_MAT}>
                        <boxGeometry args={[2.2, 0.65, 6.2]} />
                      </mesh>
                      <mesh position={[0, 0.72, 0]} material={cargoR}>
                        <sphereGeometry args={[0.95, 10, 8]} />
                      </mesh>
                    </group>
                  </>
                ) : (
                  <>
                    {isNearPlayer(-halfW - 7.5, z, 62) && (
                      <V27PlazaGlb
                        url="/models/env/mekong_floating_market/boat_opt.glb"
                        position={[-halfW - 7.5, 0.05, z]}
                        rotation={[0, 0.15, 0]}
                        targetHeight={2.0}
                        disableShadows
                      />
                    )}
                    {isNearPlayer(halfW + 7.5, z, 62) && (
                      <V27PlazaGlb
                        url="/models/env/mekong_floating_market/boat_opt.glb"
                        position={[halfW + 7.5, 0.05, z]}
                        rotation={[0, -0.15, 0]}
                        targetHeight={2.0}
                        disableShadows
                      />
                    )}
                  </>
                )}
                <CoconutPalm position={[-halfW - 2.2, 0, z + 3]} scale={0.95} />
                <CoconutPalm position={[halfW + 2.2, 0, z - 3]} scale={0.95} />
                {!lowDetail && isNearPlayer(-halfW - 2.8, z, 52) && (
                  <V27PlazaGlb
                    url="/models/env/mekong_floating_market/dock.glb"
                    position={[-halfW - 2.8, 0, z]}
                    rotation={[0, Math.PI / 2, 0]}
                    targetHeight={1.5}
                    disableShadows
                  />
                )}
                {!lowDetail && isNearPlayer(halfW + 2.8, z, 52) && (
                  <V27PlazaGlb
                    url="/models/env/mekong_floating_market/dock.glb"
                    position={[halfW + 2.8, 0, z]}
                    rotation={[0, -Math.PI / 2, 0]}
                    targetHeight={1.5}
                    disableShadows
                  />
                )}
              </React.Fragment>
            );
          })}
        </group>
      );
    }

    // countryside_village (Làng quê / Nông thôn Việt Nam - buổi sáng)
    const propCount = Math.min(4, Math.max(3, Math.floor(world.hallDepth / 32)));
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
        {/* Streamed Bamboo Groves, Planters & Wooden Benches */}
        {Array.from({ length: propCount }).map((_, idx) => {
          const z = -halfD + 16 + idx * ((world.hallDepth - 32) / Math.max(1, propCount - 1));
          return (
            <React.Fragment key={idx}>
              {!lowDetail && isNearPlayer(-halfW - 3.5, z, 56) && (
                <>
                  <V27PlazaGlb
                    url="/models/env/countryside_village/bamboo_01_opt.glb"
                    position={[-halfW - 4.2, 0, z - 2]}
                    rotation={[0, idx * 0.8, 0]}
                    targetHeight={6.2}
                    disableShadows
                  />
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
              {!lowDetail && isNearPlayer(halfW + 3.5, z, 56) && (
                <>
                  <V27PlazaGlb
                    url="/models/env/countryside_village/bamboo_01_opt.glb"
                    position={[halfW + 4.2, 0, z - 2]}
                    rotation={[0, idx * 1.1, 0]}
                    targetHeight={6.2}
                    disableShadows
                  />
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
        {/* Lotus Pond on East Meadow */}
        <group position={[halfW + 14, 0, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} material={LOTUS_POND_MAT}>
            <circleGeometry args={[7.5, 24]} />
          </mesh>
          {[
            [-2, -1.5],
            [1.8, 2.1],
            [-1.2, 2.8],
            [2.6, -2.0],
          ].map(([lx, lz], i) => (
            <group key={i} position={[lx, 0.06, lz]}>
              <mesh rotation={[-Math.PI / 2, 0, 0]} material={LOTUS_LEAF_MAT}>
                <circleGeometry args={[0.75, 12]} />
              </mesh>
              <mesh position={[0, 0.14, 0]} material={LOTUS_FLOWER_MAT}>
                <coneGeometry args={[0.24, 0.35, 6]} />
              </mesh>
            </group>
          ))}
        </group>
      </group>
    );
  }
);
