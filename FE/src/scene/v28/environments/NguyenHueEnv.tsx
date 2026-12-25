import React from 'react';
import * as THREE from 'three';
import { V27PlazaGlb } from '../V27VisualKit';
import { type EnvironmentThemeProps, HOI_AN_WOOD_MAT, MorningClouds } from './envShared';

const CITY_WALL_MATS = [
  new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.55 }),
  new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.5 }),
  new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.45, metalness: 0.15 }),
];

const LAMP_POLE_MAT = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4, metalness: 0.5 });

export const NguyenHueEnv: React.FC<EnvironmentThemeProps> = React.memo(
  ({ world, halfW, halfD, lowDetail, isNearPlayer }) => {
      const buildingCountPerSide = Math.min(8, Math.max(5, Math.ceil(world.hallDepth / 22)));
      const propCountPerSide = Math.min(8, Math.max(5, Math.ceil(world.hallDepth / 22)));
      const nhAveMinX = world.centralAvenueBounds?.minX ?? -7;
      const nhAveMaxX = world.centralAvenueBounds?.maxX ?? 7;
      const nhAveEdgeX = Math.max(4.5, (nhAveMaxX - nhAveMinX) / 2) + 0.9;
      const nhAveMinZ = (world.centralAvenueBounds?.minZ ?? -halfD) + 10;
      const nhAveMaxZ = (world.centralAvenueBounds?.maxZ ?? halfD) - 10;
      const nhArchZ = world.welcomeAreaBounds?.minZ ?? nhAveMaxZ;
      const nhAvenueZs: number[] = [];
      for (let zPos = nhAveMinZ; zPos <= nhAveMaxZ; zPos += 16) {
        if (Math.abs(zPos - nhArchZ) < 5.5) continue;
        nhAvenueZs.push(zPos);
      }
      return (
        <group name="EnvNguyenHueStreet">
          <MorningClouds spreadX={world.hallWidth} spreadZ={world.hallDepth} />
          {/* Urban Street Trees planted directly in ground tree pits (no pot) lining the Central Main Avenue */}
          {!lowDetail &&
            nhAvenueZs.map((zPos, idx) => {
              const renderPlantedTree = (xPos: number, rotY: number, h: number) => (
                <group position={[xPos, 0, zPos]}>
                  {/* Square urban stone curb & dark soil tree pit */}
                  <mesh position={[0, 0.03, 0]} material={LAMP_POLE_MAT}>
                    <boxGeometry args={[1.32, 0.06, 1.32]} />
                  </mesh>
                  <mesh position={[0, 0.065, 0]} material={HOI_AN_WOOD_MAT}>
                    <boxGeometry args={[1.08, 0.02, 1.08]} />
                  </mesh>
                  {/* Sink pot proportionally below ground so the pot rim never pokes above the tree pit */}
                  <V27PlazaGlb
                    url="/models/env/tree-gian.glb"
                    position={[0, -h * 0.25, 0]}
                    rotation={[0, rotY, 0]}
                    targetHeight={h}
                    disableShadows
                  />
                </group>
              );
              return (
                <React.Fragment key={`nh-ave-tree-${idx}`}>
                  {isNearPlayer(-nhAveEdgeX, zPos, 64) &&
                    renderPlantedTree(-nhAveEdgeX, idx * 1.2 + 0.3, 6.4 + (idx % 3) * 0.4)}
                  {isNearPlayer(nhAveEdgeX, zPos, 64) &&
                    renderPlantedTree(nhAveEdgeX, idx * 1.7 + 1.1, 6.4 + ((idx + 1) % 3) * 0.4)}
                </React.Fragment>
              );
            })}
          {/* Hybrid LOD skyline: alternate real caooc.glb skyscrapers + pink-apartment.glb along Nguyen Hue (0 extra duplicate downloads) */}
          {Array.from({ length: buildingCountPerSide }).map((_, idx) => {
            const z = -halfD + 12 + idx * ((world.hallDepth - 24) / Math.max(1, buildingCountPerSide - 1));
            const useTowerL = idx % 2 === 1;
            const useTowerR = idx % 2 === 0;
            const hLeft = useTowerL ? 28 + ((idx * 5) % 8) : 18 + ((idx * 5) % 7);
            const hRight = useTowerR ? 29 + ((idx * 7) % 8) : 19 + ((idx * 7) % 7);
            const wMatL = CITY_WALL_MATS[idx % CITY_WALL_MATS.length];
            const wMatR = CITY_WALL_MATS[(idx + 1) % CITY_WALL_MATS.length];
            const saigonPalette = ['#cfd6de'];
            const tintL = saigonPalette[idx % saigonPalette.length];
            const tintR = saigonPalette[(idx + 2) % saigonPalette.length];
            const urlL = useTowerL
              ? '/models/env/nguyen_hue_stree/caooc.glb?v=2'
              : '/models/env/nguyen_hue_stree/pink-apartment.glb';
            const urlR = useTowerR
              ? '/models/env/nguyen_hue_stree/caooc.glb?v=2'
              : '/models/env/nguyen_hue_stree/pink-apartment.glb';
            // Keep full skyline visible on desktop; stream by distance only on low-detail weak devices
            const nearLeft = !lowDetail || isNearPlayer(-halfW - 14, z, 68);
            const nearRight = !lowDetail || isNearPlayer(halfW + 14, z, 68);
            return (
              <React.Fragment key={`bldg-${idx}`}>
                {nearLeft ? (
                  <V27PlazaGlb
                    url={urlL}
                    position={[-halfW - 14, 0, z]}
                    rotation={[0, Math.PI / 2, 0]}
                    targetHeight={hLeft}
                    disableShadows
                    tintMode="saigon_apartment"
                    tintColor={tintL}
                  />
                ) : (
                  <mesh position={[-halfW - 14, hLeft / 2, z]} material={wMatL}>
                    <boxGeometry args={[12, hLeft, 16]} />
                  </mesh>
                )}
                {nearRight ? (
                  <V27PlazaGlb
                    url={urlR}
                    position={[halfW + 14, 0, z]}
                    rotation={[0, -Math.PI / 2, 0]}
                    targetHeight={hRight}
                    disableShadows
                    tintMode="saigon_apartment"
                    tintColor={tintR}
                  />
                ) : (
                  <mesh position={[halfW + 14, hRight / 2, z]} material={wMatR}>
                    <boxGeometry args={[12, hRight, 16]} />
                  </mesh>
                )}
              </React.Fragment>
            );
          })}
          {/* Distance-streamed streetlamps, benches & planters lining both sidewalks */}
          {Array.from({ length: propCountPerSide }).map((_, idx) => {
            const z = -halfD + 12 + idx * ((world.hallDepth - 24) / Math.max(1, propCountPerSide - 1));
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
                    {!lowDetail && isNearPlayer(-halfW - 2.2, z - 2.2, 38) && (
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
                    {!lowDetail && isNearPlayer(halfW + 2.2, z - 2.2, 38) && (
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
);

export default NguyenHueEnv;
