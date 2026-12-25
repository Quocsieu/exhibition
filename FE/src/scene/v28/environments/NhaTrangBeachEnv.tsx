import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { V27PlazaGlb } from '../V27VisualKit';
import { type EnvironmentThemeProps, CLAY_JAR_MAT, PINE_LEAF_MAT, MorningClouds, CoconutPalm, CHICKEN_EYE_MAT } from './envShared';

const SAND_MAT = new THREE.MeshStandardMaterial({ color: '#f3d19c', roughness: 0.94 });

const OCEAN_MAT = new THREE.MeshStandardMaterial({
  color: '#0284c7',
  roughness: 0.18,
  metalness: 0.12,
  transparent: true,
  opacity: 0.92,
});

const FOAM_MAT = new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.72 });

const BEACH_POLE_MAT = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });

const BEACH_LOUNGER_WOOD_MAT = new THREE.MeshStandardMaterial({ color: '#d4a373', roughness: 0.78 });

const BEACH_TOWEL_MATS = [
  new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.85 }),
  new THREE.MeshStandardMaterial({ color: '#fb7185', roughness: 0.85 }),
  new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.85 }),
];

function createBeachUmbrellaTexture(stripeColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const slices = 8;
    const w = canvas.width / slices;
    for (let i = 0; i < slices; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? stripeColor : '#ffffff';
      ctx.fillRect(i * w, 0, w, canvas.height);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const BEACH_UMBRELLA_COLORS = ['#ef4444', '#0284c7', '#f59e0b', '#0d9488'];

const BeachUmbrellaSet: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  variant?: number;
}> = React.memo(({ position, rotationY = 0, variant = 0 }) => {
  const color = BEACH_UMBRELLA_COLORS[variant % BEACH_UMBRELLA_COLORS.length];
  const towelMat = BEACH_TOWEL_MATS[variant % BEACH_TOWEL_MATS.length];
  const canopyTex = useMemo(() => createBeachUmbrellaTexture(color), [color]);
  const canopyMat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: canopyTex, roughness: 0.72, side: THREE.DoubleSide }),
    [canopyTex]
  );

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Slightly tilted striped beach umbrella */}
      <group rotation={[0.08, 0, -0.06]}>
        <mesh position={[0, 1.35, 0]} material={BEACH_POLE_MAT}>
          <cylinderGeometry args={[0.045, 0.055, 2.7, 8]} />
        </mesh>
        <mesh position={[0, 2.45, 0]} material={canopyMat}>
          <coneGeometry args={[1.95, 0.72, 16, 1, true]} />
        </mesh>
      </group>
      {/* Two wooden beach loungers with colorful towels */}
      {[-0.85, 0.85].map((ox, i) => (
        <group key={i} position={[ox, 0, 0.25]} rotation={[0, i === 0 ? 0.12 : -0.12, 0]}>
          <mesh position={[0, 0.26, 0]} material={BEACH_LOUNGER_WOOD_MAT}>
            <boxGeometry args={[0.72, 0.08, 1.75]} />
          </mesh>
          <mesh position={[0, 0.31, 0.08]} material={towelMat}>
            <boxGeometry args={[0.64, 0.03, 1.45]} />
          </mesh>
          <mesh position={[0, 0.48, -0.72]} rotation={[0.55, 0, 0]} material={BEACH_LOUNGER_WOOD_MAT}>
            <boxGeometry args={[0.7, 0.06, 0.65]} />
          </mesh>
          <mesh position={[-0.26, 0.13, -0.68]} material={BEACH_LOUNGER_WOOD_MAT}>
            <boxGeometry args={[0.08, 0.26, 0.08]} />
          </mesh>
          <mesh position={[0.26, 0.13, -0.68]} material={BEACH_LOUNGER_WOOD_MAT}>
            <boxGeometry args={[0.08, 0.26, 0.08]} />
          </mesh>
          <mesh position={[-0.26, 0.13, 0.68]} material={BEACH_LOUNGER_WOOD_MAT}>
            <boxGeometry args={[0.08, 0.26, 0.08]} />
          </mesh>
          <mesh position={[0.26, 0.13, 0.68]} material={BEACH_LOUNGER_WOOD_MAT}>
            <boxGeometry args={[0.08, 0.26, 0.08]} />
          </mesh>
        </group>
      ))}
    </group>
  );
});

const HOMESTAY_WALL_MAT = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.78, metalness: 0.02 });

const HOMESTAY_BLUE_TRIM_MAT = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.55, metalness: 0.08 });

const HOMESTAY_DECK_MAT = new THREE.MeshStandardMaterial({ color: '#9c6f44', roughness: 0.82, metalness: 0.02 });

const HOMESTAY_DECK_DARK_MAT = new THREE.MeshStandardMaterial({ color: '#6d4727', roughness: 0.85, metalness: 0.02 });

const HOMESTAY_THATCH_MAT = new THREE.MeshStandardMaterial({ color: '#c89b54', roughness: 0.92, metalness: 0.0 });

const HOMESTAY_THATCH_TOP_MAT = new THREE.MeshStandardMaterial({ color: '#9c7134', roughness: 0.9, metalness: 0.0 });

const HOMESTAY_GLASS_MAT = new THREE.MeshStandardMaterial({ color: '#67b7dc', roughness: 0.16, metalness: 0.35 });

const HOMESTAY_LAMP_MAT = new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#f59e0b', emissiveIntensity: 0.8, roughness: 0.3 });

const HOMESTAY_SEAGULL_MAT = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 });

const HOMESTAY_DECK_GEOM = new THREE.BoxGeometry(5.6, 0.32, 6.0);

const HOMESTAY_STEP_GEOM = new THREE.BoxGeometry(2.6, 0.14, 0.45);

const HOMESTAY_BODY_GEOM = new THREE.BoxGeometry(4.8, 3.0, 4.2);

const HOMESTAY_DOOR_GEOM = new THREE.BoxGeometry(2.1, 2.25, 0.12);

const HOMESTAY_WIN_GEOM = new THREE.BoxGeometry(1.1, 1.05, 0.12);

const HOMESTAY_POST_GEOM = new THREE.BoxGeometry(0.16, 2.75, 0.16);

const HOMESTAY_RAIL_GEOM = new THREE.BoxGeometry(2.0, 0.08, 0.1);

const HOMESTAY_STILT_GEOM = new THREE.BoxGeometry(0.28, 0.52, 0.28);

const SEAGULL_WING_GEOM = new THREE.BoxGeometry(0.68, 0.04, 0.16);

const SEAGULL_BODY_GEOM = new THREE.ConeGeometry(0.08, 0.42, 6);

/** Multi-room 2-story coastal Nha Trang beachfront homestay (clean pitched roof, sliding door mullions, balcony dividers & potted plants) */

const NhaTrangHomestay: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  scale?: number;
}> = React.memo(({ position, rotationY = 0, scale = 1 }) => {
  const roomXs = [-4.2, 0, 4.2];
  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={[scale, scale, scale]}>
      {/* Stilt piers supporting the long beachfront deck */}
      {[-6.2, -3.1, 0, 3.1, 6.2].map((sx) =>
        [-2.6, 2.6].map((sz) => (
          <mesh
            key={`stilt-${sx}-${sz}`}
            position={[sx, 0.22, sz]}
            geometry={HOMESTAY_STILT_GEOM}
            material={HOMESTAY_DECK_DARK_MAT}
          />
        ))
      )}

      {/* Long raised timber veranda deck + wide center entry stairs */}
      <mesh position={[0, 0.48, 0]} scale={[2.46, 1, 1.04]} geometry={HOMESTAY_DECK_GEOM} material={HOMESTAY_DECK_MAT} />
      <mesh position={[0, 0.28, 3.24]} scale={[1.45, 1, 1]} geometry={HOMESTAY_STEP_GEOM} material={HOMESTAY_DECK_MAT} />
      <mesh position={[0, 0.12, 3.65]} scale={[1.45, 1, 1]} geometry={HOMESTAY_STEP_GEOM} material={HOMESTAY_DECK_DARK_MAT} />

      {/* Ground floor: 3-bay wide white-washed building with blue skirting & cornice */}
      <mesh position={[0, 2.1, -0.65]} scale={[2.75, 1, 1.02]} geometry={HOMESTAY_BODY_GEOM} material={HOMESTAY_WALL_MAT} />
      <mesh position={[0, 0.72, -0.65]} scale={[2.77, 0.08, 1.04]} geometry={HOMESTAY_BODY_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
      <mesh position={[0, 3.62, -0.65]} scale={[2.82, 0.1, 1.18]} geometry={HOMESTAY_BODY_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />

      {/* Second floor balcony slab extending forward */}
      <mesh position={[0, 3.74, 0.22]} scale={[2.48, 0.65, 0.98]} geometry={HOMESTAY_DECK_GEOM} material={HOMESTAY_DECK_MAT} />

      {/* Second floor: 3-bay ocean-view rooms */}
      <mesh position={[0, 5.26, -0.65]} scale={[2.75, 0.96, 1.02]} geometry={HOMESTAY_BODY_GEOM} material={HOMESTAY_WALL_MAT} />
      <mesh position={[0, 6.72, -0.65]} scale={[2.82, 0.09, 1.08]} geometry={HOMESTAY_BODY_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />

      {/* 3 Ground + 3 Upper rooms: crisp 2-panel sliding glass doors with white mullions, privacy walls & warm porch lamps */}
      {roomXs.map((rx, idx) => (
        <group key={`bay-${idx}`}>
          {/* Ground floor room door + center & horizontal mullions + lamp */}
          <mesh position={[rx, 1.86, 1.50]} scale={[1.12, 1.06, 0.8]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
          <mesh position={[rx, 1.86, 1.53]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_GLASS_MAT} />
          <mesh position={[rx, 1.86, 1.59]} scale={[0.04, 1.0, 0.5]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[rx, 1.86, 1.59]} scale={[1.0, 0.035, 0.5]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[rx, 3.24, 2.25]}>
            <sphereGeometry args={[0.13, 8, 8]} />
            <primitive object={HOMESTAY_LAMP_MAT} attach="material" />
          </mesh>

          {/* Ground porch wooden railings flanking the stairs */}
          {idx !== 1 && (
            <>
              <mesh position={[rx, 1.18, 2.86]} scale={[1.95, 1.0, 0.9]} geometry={HOMESTAY_RAIL_GEOM} material={HOMESTAY_DECK_DARK_MAT} />
              <mesh position={[rx, 0.92, 2.86]} scale={[1.95, 0.7, 0.7]} geometry={HOMESTAY_RAIL_GEOM} material={HOMESTAY_WALL_MAT} />
            </>
          )}

          {/* Second floor room door + mullions + lamp */}
          <mesh position={[rx, 4.96, 1.50]} scale={[1.12, 1.02, 0.8]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
          <mesh position={[rx, 4.96, 1.53]} scale={[1, 0.96, 1]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_GLASS_MAT} />
          <mesh position={[rx, 4.96, 1.59]} scale={[0.04, 0.96, 0.5]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[rx, 4.96, 1.59]} scale={[1.0, 0.035, 0.5]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[rx, 6.32, 2.25]}>
            <sphereGeometry args={[0.13, 8, 8]} />
            <primitive object={HOMESTAY_LAMP_MAT} attach="material" />
          </mesh>

          {/* Full-length upper balcony glass railing + ocean-blue handrail */}
          <mesh position={[rx, 4.24, 2.95]} scale={[1.98, 7.6, 0.45]} geometry={HOMESTAY_RAIL_GEOM} material={HOMESTAY_GLASS_MAT} />
          <mesh position={[rx, 4.58, 2.95]} scale={[2.04, 1.1, 1.1]} geometry={HOMESTAY_RAIL_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[rx, 3.88, 2.95]} scale={[2.04, 0.9, 1.1]} geometry={HOMESTAY_RAIL_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
        </group>
      ))}

      {/* Balcony privacy divider walls between adjacent rooms on both floors */}
      {[-2.15, 2.15].map((dx, i) => (
        <group key={`div-${i}`}>
          <mesh position={[dx, 2.08, 2.16]} scale={[0.05, 0.92, 0.32]} geometry={HOMESTAY_BODY_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[dx, 5.18, 2.16]} scale={[0.05, 0.92, 0.32]} geometry={HOMESTAY_BODY_GEOM} material={HOMESTAY_WALL_MAT} />
        </group>
      ))}

      {/* Small coastal potted plants flanking the center entry stairs */}
      {[-2.4, 2.4].map((px, i) => (
        <group key={`pot-${i}`} position={[px, 0.64, 2.55]}>
          <mesh position={[0, 0.22, 0]} material={CLAY_JAR_MAT}>
            <cylinderGeometry args={[0.26, 0.18, 0.44, 10]} />
          </mesh>
          <mesh position={[0, 0.56, 0]} material={PINE_LEAF_MAT}>
            <sphereGeometry args={[0.32, 8, 8]} />
          </mesh>
        </group>
      ))}

      {/* Rich Rear Facade Details (visible directly from the exhibition walkway!) */}
      {roomXs.map((rx, idx) => (
        <group key={`rear-${idx}`}>
          {/* Ground floor rear window / center lobby wooden door + awning + sconce */}
          {idx === 1 ? (
            <>
              <mesh position={[rx, 1.82, -2.82]} scale={[1.18, 1.05, 0.8]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
              <mesh position={[rx, 1.82, -2.85]} scale={[0.96, 0.96, 1]} geometry={HOMESTAY_DOOR_GEOM} material={HOMESTAY_DECK_MAT} />
              <mesh position={[rx, 1.82, -2.90]} scale={[0.65, 0.42, 0.4]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_GLASS_MAT} />
              <mesh position={[rx, 3.08, -3.22]} rotation={[-0.22, 0, 0]} material={HOMESTAY_BLUE_TRIM_MAT}>
                <boxGeometry args={[3.1, 0.14, 0.95]} />
              </mesh>
              <mesh position={[rx, 0.62, -3.18]} material={HOMESTAY_DECK_MAT}>
                <boxGeometry args={[2.8, 0.16, 0.85]} />
              </mesh>
            </>
          ) : (
            <>
              <mesh position={[rx, 2.1, -2.82]} scale={[1.38, 1.24, 0.8]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
              <mesh position={[rx, 2.1, -2.85]} scale={[1.24, 1.1, 1]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_GLASS_MAT} />
              <mesh position={[rx, 2.1, -2.90]} scale={[0.05, 1.1, 0.5]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_WALL_MAT} />
              <mesh position={[rx, 2.1, -2.90]} scale={[1.24, 0.045, 0.5]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_WALL_MAT} />
              <mesh position={[rx, 2.9, -3.02]} rotation={[-0.18, 0, 0]} material={HOMESTAY_DECK_DARK_MAT}>
                <boxGeometry args={[1.9, 0.1, 0.46]} />
              </mesh>
            </>
          )}

          {/* Second floor rear windows with shutters, mullions & warm sconce lamps */}
          <mesh position={[rx, 5.15, -2.82]} scale={[1.45, 1.28, 0.8]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
          <mesh position={[rx, 5.15, -2.85]} scale={[1.3, 1.14, 1]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_GLASS_MAT} />
          <mesh position={[rx, 5.15, -2.90]} scale={[0.05, 1.14, 0.5]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[rx, 5.15, -2.90]} scale={[1.3, 0.045, 0.5]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_WALL_MAT} />
          {/* Wooden side shutters framing each upper rear window */}
          <mesh position={[rx - 0.96, 5.15, -2.86]} material={HOMESTAY_DECK_MAT}>
            <boxGeometry args={[0.32, 1.28, 0.06]} />
          </mesh>
          <mesh position={[rx + 0.96, 5.15, -2.86]} material={HOMESTAY_DECK_MAT}>
            <boxGeometry args={[0.32, 1.28, 0.06]} />
          </mesh>
          {/* Warm exterior wall sconce light */}
          <mesh position={[rx, 6.22, -2.96]}>
            <sphereGeometry args={[0.13, 8, 8]} />
            <primitive object={HOMESTAY_LAMP_MAT} attach="material" />
          </mesh>

          {/* Coastal flowerbed planter box lining the rear ground base */}
          {idx !== 1 && (
            <group position={[rx, 0.44, -3.12]}>
              <mesh position={[0, 0.16, 0]} material={HOMESTAY_DECK_DARK_MAT}>
                <boxGeometry args={[2.6, 0.34, 0.58]} />
              </mesh>
              <mesh position={[-0.72, 0.46, 0]} material={PINE_LEAF_MAT}>
                <sphereGeometry args={[0.3, 7, 7]} />
              </mesh>
              <mesh position={[0, 0.52, 0]} material={PINE_LEAF_MAT}>
                <sphereGeometry args={[0.36, 7, 7]} />
              </mesh>
              <mesh position={[0.72, 0.46, 0]} material={PINE_LEAF_MAT}>
                <sphereGeometry args={[0.3, 7, 7]} />
              </mesh>
            </group>
          )}
        </group>
      ))}

      {/* Vertical wooden architectural pilasters dividing the 3 rear bays */}
      {[-6.52, -2.15, 2.15, 6.52].map((px, i) => (
        <mesh
          key={`rpil-${i}`}
          position={[px, 3.68, -2.84]}
          scale={[1.15, 2.24, 0.9]}
          geometry={HOMESTAY_POST_GEOM}
          material={HOMESTAY_DECK_DARK_MAT}
        />
      ))}

      {/* Side windows on both floors with clean mullions */}
      {[-6.62, 6.62].map((wx, sIdx) => (
        <group key={`sw-${sIdx}`}>
          <mesh position={[wx, 2.15, -0.65]} rotation={[0, Math.PI / 2, 0]} scale={[1.15, 1.15, 0.8]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
          <mesh position={[wx + (sIdx === 0 ? -0.02 : 0.02), 2.15, -0.65]} rotation={[0, Math.PI / 2, 0]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_GLASS_MAT} />
          <mesh position={[wx + (sIdx === 0 ? -0.04 : 0.04), 2.15, -0.65]} rotation={[0, Math.PI / 2, 0]} scale={[0.05, 1, 0.4]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_WALL_MAT} />
          <mesh position={[wx, 5.15, -0.65]} rotation={[0, Math.PI / 2, 0]} scale={[1.15, 1.15, 0.8]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_BLUE_TRIM_MAT} />
          <mesh position={[wx + (sIdx === 0 ? -0.02 : 0.02), 5.15, -0.65]} rotation={[0, Math.PI / 2, 0]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_GLASS_MAT} />
          <mesh position={[wx + (sIdx === 0 ? -0.04 : 0.04), 5.15, -0.65]} rotation={[0, Math.PI / 2, 0]} scale={[0.05, 1, 0.4]} geometry={HOMESTAY_WIN_GEOM} material={HOMESTAY_WALL_MAT} />
        </group>
      ))}

      {/* Continuous vertical wooden columns framing all 3 bays on both stories */}
      {[-6.35, -2.15, 2.15, 6.35].map((px, i) => (
        <mesh
          key={`col-${i}`}
          position={[px, 3.68, 2.78]}
          scale={[1.05, 2.34, 1.05]}
          geometry={HOMESTAY_POST_GEOM}
          material={HOMESTAY_DECK_DARK_MAT}
        />
      ))}

      {/* Clean crisp rectangular coastal pitched gable roof (zero distorted flying wings!) */}
      <group position={[0, 6.86, 0.05]}>
        {/* Front sloped roof plane */}
        <mesh position={[0, 0.92, 1.88]} rotation={[0.42, 0, 0]} material={HOMESTAY_THATCH_MAT}>
          <boxGeometry args={[14.8, 0.22, 4.3]} />
        </mesh>
        {/* Back sloped roof plane */}
        <mesh position={[0, 0.92, -1.88]} rotation={[-0.42, 0, 0]} material={HOMESTAY_THATCH_MAT}>
          <boxGeometry args={[14.8, 0.22, 4.3]} />
        </mesh>
        {/* Solid wooden ridge beam capping the peak */}
        <mesh position={[0, 1.82, 0]} material={HOMESTAY_THATCH_TOP_MAT}>
          <boxGeometry args={[15.0, 0.28, 0.46]} />
        </mesh>
        {/* Front & back fascia edge trim */}
        <mesh position={[0, 0.05, 3.82]} material={HOMESTAY_DECK_DARK_MAT}>
          <boxGeometry args={[14.9, 0.22, 0.16]} />
        </mesh>
        <mesh position={[0, 0.05, -3.82]} material={HOMESTAY_DECK_DARK_MAT}>
          <boxGeometry args={[14.9, 0.22, 0.16]} />
        </mesh>
        {/* Subtle triangular gable walls filling the left & right roof ends */}
        {[-6.55, 6.55].map((gx, gi) => (
          <mesh key={`gable-${gi}`} position={[gx, 0.88, 0]} rotation={[0, Math.PI / 2, 0]} material={HOMESTAY_WALL_MAT}>
            <cylinderGeometry args={[0.05, 3.7, 1.72, 3]} />
          </mesh>
        ))}
      </group>
    </group>
  );
});

// Shared materials & geometries for Nha Trang Promenade Beach Props (Surfboards, Lifebuoy Post & Cute Sideways Crabs)

const SURF_CORAL_MAT = new THREE.MeshStandardMaterial({ color: '#f43f5e', roughness: 0.32, metalness: 0.08 });

const SURF_TEAL_MAT = new THREE.MeshStandardMaterial({ color: '#06b6d4', roughness: 0.32, metalness: 0.08 });

const SURF_SUN_MAT = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.32, metalness: 0.08 });

const LIFEBUOY_RED_MAT = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45, metalness: 0.05 });

const CRAB_RED_MAT = new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.52, metalness: 0.05 });

const CRAB_SHELL_MAT = new THREE.MeshStandardMaterial({ color: '#c2410c', roughness: 0.48, metalness: 0.06 });

const SURFBOARD_GEOM = new THREE.BoxGeometry(0.46, 2.25, 0.07);

const RACK_POST_GEOM = new THREE.BoxGeometry(0.1, 1.45, 0.1);

const RACK_BAR_GEOM = new THREE.BoxGeometry(2.1, 0.08, 0.1);

const LIFEBUOY_TORUS_GEOM = new THREE.TorusGeometry(0.32, 0.09, 10, 20);

const CRAB_BODY_GEOM = new THREE.SphereGeometry(0.14, 10, 8);

const CRAB_CLAW_GEOM = new THREE.SphereGeometry(0.058, 8, 6);

const CRAB_LEG_GEOM = new THREE.BoxGeometry(0.18, 0.024, 0.024);

// Shared materials & geometries for Hoi An Roaming Cats (mèo đủ màu) & Take-Off Pigeons (bồ câu biết bay)

const BeachSurfboardRack: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = React.memo(({ position, rotationY = 0 }) => (
  <group position={position} rotation={[0, rotationY, 0]}>
    {/* Wooden ground base runners */}
    <mesh position={[-0.95, 0.05, 0]} material={HOMESTAY_DECK_DARK_MAT}>
      <boxGeometry args={[0.16, 0.1, 0.92]} />
    </mesh>
    <mesh position={[0.95, 0.05, 0]} material={HOMESTAY_DECK_DARK_MAT}>
      <boxGeometry args={[0.16, 0.1, 0.92]} />
    </mesh>
    {/* A-frame angled support posts */}
    {[-0.95, 0.95].map((px, i) => (
      <React.Fragment key={`af-${i}`}>
        <mesh position={[px, 0.72, -0.14]} rotation={[0.18, 0, 0]} geometry={RACK_POST_GEOM} material={HOMESTAY_DECK_DARK_MAT} />
        <mesh position={[px, 0.72, 0.18]} rotation={[-0.18, 0, 0]} geometry={RACK_POST_GEOM} material={HOMESTAY_DECK_DARK_MAT} />
      </React.Fragment>
    ))}
    {/* Horizontal wooden rails & bottom sand trough */}
    <mesh position={[0, 1.24, -0.02]} geometry={RACK_BAR_GEOM} material={HOMESTAY_DECK_MAT} />
    <mesh position={[0, 0.3, 0.02]} geometry={RACK_BAR_GEOM} material={HOMESTAY_DECK_MAT} />
    <mesh position={[0, 0.11, 0.06]} material={HOMESTAY_DECK_MAT}>
      <boxGeometry args={[2.0, 0.08, 0.42]} />
    </mesh>
    {/* 3 detailed tropical surfboards with tapered noses, center stringer stripe & bottom skeg fins */}
    {[
      [-0.62, SURF_CORAL_MAT, -0.06],
      [0, SURF_TEAL_MAT, 0.01],
      [0.62, SURF_SUN_MAT, 0.07],
    ].map(([sx, mat, rz], i) => (
      <group key={`sb-${i}`} position={[sx as number, 1.18, 0.1]} rotation={[-0.12, 0, rz as number]}>
        {/* Main board deck */}
        <mesh scale={[1, 0.92, 0.82]} geometry={SURFBOARD_GEOM} material={mat as THREE.Material} />
        {/* Rounded tapered nose tip */}
        <mesh position={[0, 1.05, 0]} scale={[1.0, 1.45, 0.25]} material={mat as THREE.Material}>
          <sphereGeometry args={[0.23, 10, 8]} />
        </mesh>
        {/* Crisp white center stringer stripe */}
        <mesh scale={[0.14, 0.98, 1.05]} geometry={SURFBOARD_GEOM} material={HOMESTAY_WALL_MAT} />
        {/* Accent rear fin peeking behind the tail */}
        <mesh position={[0, -0.78, -0.14]} rotation={[0.35, 0, 0]} material={HOMESTAY_BLUE_TRIM_MAT}>
          <boxGeometry args={[0.04, 0.26, 0.22]} />
        </mesh>
      </group>
    ))}
  </group>
));

/** Detailed white coastal beach post with concrete base, metal hook, lifebuoy stripes, rope & sign plaque */

const BeachLifebuoyPost: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = React.memo(({ position, rotationY = 0 }) => (
  <group position={position} rotation={[0, rotationY, 0]}>
    {/* Ground anchor footing */}
    <mesh position={[0, 0.08, 0]} material={HOMESTAY_DECK_DARK_MAT}>
      <boxGeometry args={[0.42, 0.16, 0.42]} />
    </mesh>
    {/* White painted timber post & ocean-blue cap */}
    <mesh position={[0, 1.02, 0]} material={HOMESTAY_WALL_MAT}>
      <cylinderGeometry args={[0.068, 0.085, 1.88, 10]} />
    </mesh>
    <mesh position={[0, 1.98, 0]} material={HOMESTAY_BLUE_TRIM_MAT}>
      <sphereGeometry args={[0.1, 10, 8]} />
    </mesh>
    {/* Small blue collar sign plaque near the top */}
    <mesh position={[0, 1.72, 0.09]} material={HOMESTAY_BLUE_TRIM_MAT}>
      <boxGeometry args={[0.46, 0.18, 0.04]} />
    </mesh>
    <mesh position={[0, 1.72, 0.115]} material={HOMESTAY_WALL_MAT}>
      <boxGeometry args={[0.34, 0.06, 0.02]} />
    </mesh>
    {/* Mounting peg & red-and-white striped lifebuoy ring */}
    <mesh position={[0, 1.48, 0.09]} rotation={[Math.PI / 2, 0, 0]} material={HOMESTAY_DECK_DARK_MAT}>
      <cylinderGeometry args={[0.025, 0.025, 0.16, 6]} />
    </mesh>
    <group position={[0, 1.18, 0.15]}>
      <mesh geometry={LIFEBUOY_TORUS_GEOM} material={HOMESTAY_WALL_MAT} />
      {[0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].map((a, i) => (
        <mesh
          key={`band-${i}`}
          position={[Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0]}
          rotation={[0, 0, a]}
          material={LIFEBUOY_RED_MAT}
        >
          <boxGeometry args={[0.2, 0.145, 0.2]} />
        </mesh>
      ))}
      {/* Subtle hanging grab rope loop */}
      <mesh position={[0, -0.38, 0.04]} material={HOMESTAY_THATCH_MAT}>
        <torusGeometry args={[0.12, 0.018, 6, 12, Math.PI]} />
      </mesh>
    </group>
  </group>
));

/** Detailed animated coastal red crab roaming freely across the ENTIRE beach exhibition map with jointed legs & flee AI */

const RoamingBeachCrab: React.FC<{
  homeX: number;
  homeZ: number;
  roamHalfW?: number;
  roamHalfD?: number;
  playerX: number;
  playerZ: number;
  seed: number;
}> = React.memo(({ homeX, homeZ, roamHalfW = 28, roamHalfD = 32, playerX, playerZ, seed }) => {
  const rootRef = useRef<THREE.Group>(null);
  const clawLRef = useRef<THREE.Group>(null);
  const clawRRef = useRef<THREE.Group>(null);
  const legRefs = useRef<Array<THREE.Group | null>>([]);
  const sRef = useRef({
    x: homeX,
    z: homeZ,
    targetX: homeX,
    targetZ: homeZ,
    nextPickAt: 0,
    phase: seed * 1.9,
  });

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();
    const s = sRef.current;
    const dx = s.x - playerX;
    const dz = s.z - playerZ;
    const dist = Math.hypot(dx, dz);
    const fleeing = dist < 3.8 && dist > 0.01;

    if (fleeing) {
      // Sideways dart away from visitor with raised claws!
      s.x += (dx / dist) * 2.4 * dt;
      s.z += (dz / dist) * 2.4 * dt;
      s.phase += dt * 26;
    } else {
      // Free-roaming across the whole exhibition map like ambient visitor bots
      const tdx = s.targetX - s.x;
      const tdz = s.targetZ - s.z;
      const tDist = Math.hypot(tdx, tdz);
      if (tDist < 0.8 || t > s.nextPickAt) {
        const rx = Math.sin(t * 0.43 + seed * 3.71);
        const rz = Math.cos(t * 0.31 + seed * 5.13);
        s.targetX = rx * Math.max(8, roamHalfW - 4);
        s.targetZ = rz * Math.max(10, roamHalfD - 5);
        s.nextPickAt = t + 7 + (seed % 5) * 1.5;
      } else {
        const walkSpeed = 1.05 + (seed % 3) * 0.18;
        s.x += (tdx / tDist) * walkSpeed * dt;
        s.z += (tdz / tDist) * walkSpeed * dt;
      }
      s.phase += dt * 13;
    }

    // Clamp cleanly inside beach exhibition boundaries
    const maxW = Math.max(8, roamHalfW - 2);
    const maxD = Math.max(10, roamHalfD - 2);
    s.x = Math.max(-maxW, Math.min(maxW, s.x));
    s.z = Math.max(-maxD, Math.min(maxD, s.z));

    if (rootRef.current) {
      rootRef.current.position.set(s.x, 0.1 + Math.abs(Math.sin(s.phase)) * (fleeing ? 0.028 : 0.015), s.z);
      rootRef.current.rotation.z = Math.sin(s.phase) * (fleeing ? 0.11 : 0.06);
      rootRef.current.rotation.x = Math.cos(s.phase * 0.5) * 0.04;
    }
    // Animate all 6 jointed legs in an alternating crab wave gait
    for (let i = 0; i < 6; i++) {
      const leg = legRefs.current[i];
      if (!leg) continue;
      const sideSign = i % 2 === 0 ? -1 : 1;
      const pairIdx = Math.floor(i / 2);
      const wave = Math.sin(s.phase + pairIdx * 1.15 + (sideSign > 0 ? Math.PI : 0));
      leg.rotation.z = sideSign * (0.28 + wave * (fleeing ? 0.42 : 0.24));
      leg.rotation.y = wave * 0.18;
    }
    // Animate waving pincers (raise defensively when player is close!)
    const raise = fleeing ? 0.42 : 0.06 + Math.sin(t * 2.4 + seed) * 0.1;
    if (clawLRef.current) {
      clawLRef.current.rotation.x = -raise;
      clawLRef.current.rotation.y = -0.2 + Math.sin(t * 3.8 + seed) * 0.16;
    }
    if (clawRRef.current) {
      clawRRef.current.rotation.x = -raise;
      clawRRef.current.rotation.y = 0.2 - Math.sin(t * 3.8 + seed + 0.6) * 0.16;
    }
  });

  return (
    <group ref={rootRef} position={[homeX, 0.1, homeZ]} scale={[1.25, 1.25, 1.25]}>
      {/* Domed carapace shell with slightly lighter belly ridge */}
      <mesh scale={[1.34, 0.54, 1.0]} geometry={CRAB_BODY_GEOM} material={CRAB_SHELL_MAT} />
      <mesh position={[0, -0.025, 0]} scale={[1.18, 0.28, 0.86]} geometry={CRAB_BODY_GEOM} material={CRAB_RED_MAT} />

      {/* Left & Right articulated pincer arms with curved claw tips */}
      <group ref={clawLRef} position={[-0.14, 0.02, 0.11]}>
        <mesh position={[-0.06, 0.02, 0.05]} rotation={[0, -0.5, 0]} scale={[0.8, 0.85, 0.8]} geometry={CRAB_LEG_GEOM} material={CRAB_RED_MAT} />
        <mesh position={[-0.12, 0.045, 0.11]} scale={[1.2, 0.9, 1.05]} geometry={CRAB_CLAW_GEOM} material={CRAB_RED_MAT} />
        <mesh position={[-0.09, 0.05, 0.165]} scale={[0.55, 0.45, 0.9]} geometry={CRAB_CLAW_GEOM} material={CRAB_SHELL_MAT} />
      </group>
      <group ref={clawRRef} position={[0.14, 0.02, 0.11]}>
        <mesh position={[0.06, 0.02, 0.05]} rotation={[0, 0.5, 0]} scale={[0.8, 0.85, 0.8]} geometry={CRAB_LEG_GEOM} material={CRAB_RED_MAT} />
        <mesh position={[0.12, 0.045, 0.11]} scale={[1.2, 0.9, 1.05]} geometry={CRAB_CLAW_GEOM} material={CRAB_RED_MAT} />
        <mesh position={[0.09, 0.05, 0.165]} scale={[0.55, 0.45, 0.9]} geometry={CRAB_CLAW_GEOM} material={CRAB_SHELL_MAT} />
      </group>

      {/* Raised eye stalks with glossy dark eyes */}
      {[-0.065, 0.065].map((ex, i) => (
        <group key={`eye-${i}`} position={[ex, 0.065, 0.115]}>
          <mesh position={[0, 0.022, 0]} material={CRAB_RED_MAT}>
            <cylinderGeometry args={[0.012, 0.016, 0.05, 6]} />
          </mesh>
          <mesh position={[0, 0.052, 0.008]} scale={[0.38, 0.38, 0.38]} geometry={CRAB_CLAW_GEOM} material={CHICKEN_EYE_MAT} />
        </group>
      ))}

      {/* 6 individually animated jointed legs (thigh + angled shin touching sand) */}
      {[-0.08, 0, 0.08].map((lz, pIdx) => (
        <React.Fragment key={`cl-${pIdx}`}>
          <group
            ref={(el) => { legRefs.current[pIdx * 2] = el; }}
            position={[-0.14, -0.01, lz]}
          >
            <mesh position={[-0.07, 0.01, 0]} rotation={[0, 0, 0.28]} scale={[0.8, 1.1, 1.1]} geometry={CRAB_LEG_GEOM} material={CRAB_RED_MAT} />
            <mesh position={[-0.15, -0.045, 0]} rotation={[0, 0, 0.95]} scale={[0.72, 0.95, 0.95]} geometry={CRAB_LEG_GEOM} material={CRAB_SHELL_MAT} />
          </group>
          <group
            ref={(el) => { legRefs.current[pIdx * 2 + 1] = el; }}
            position={[0.14, -0.01, lz]}
          >
            <mesh position={[0.07, 0.01, 0]} rotation={[0, 0, -0.28]} scale={[0.8, 1.1, 1.1]} geometry={CRAB_LEG_GEOM} material={CRAB_RED_MAT} />
            <mesh position={[0.15, -0.045, 0]} rotation={[0, 0, -0.95]} scale={[0.72, 0.95, 0.95]} geometry={CRAB_LEG_GEOM} material={CRAB_SHELL_MAT} />
          </group>
        </React.Fragment>
      ))}
    </group>
  );
});

/** Gently gliding white coastal seagulls circling above Nha Trang beach */

const BeachSeagulls: React.FC<{ spreadX: number; zCenter: number }> = React.memo(({ spreadX, zCenter }) => {
  const flockRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const grp = flockRef.current;
    if (!grp) return;
    const t = clock.getElapsedTime();
    grp.children.forEach((bird, idx) => {
      const a = t * (0.16 + idx * 0.025) + idx * 1.4;
      const rx = spreadX * 0.35 + idx * 4.5;
      const rz = 12 + idx * 3;
      const x = Math.cos(a) * rx;
      const z = Math.sin(a) * rz;
      bird.position.set(x, 14 + (idx % 3) * 2.2 + Math.sin(t * 0.8 + idx) * 0.6, z);
      bird.rotation.y = Math.atan2(-Math.sin(a) * rx, Math.cos(a) * rz);
      const flap = Math.sin(t * 4.6 + idx * 1.9) * 0.35;
      const wl = bird.getObjectByName('wl');
      const wr = bird.getObjectByName('wr');
      if (wl) wl.rotation.z = flap;
      if (wr) wr.rotation.z = -flap;
    });
  });

  return (
    <group ref={flockRef} position={[0, 0, zCenter]}>
      {[0, 1, 2, 3, 4].map((i) => (
        <group key={`gull-${i}`}>
          <mesh rotation={[Math.PI / 2, 0, 0]} geometry={SEAGULL_BODY_GEOM} material={HOMESTAY_SEAGULL_MAT} />
          <mesh name="wl" position={[-0.32, 0.02, 0]} geometry={SEAGULL_WING_GEOM} material={HOMESTAY_SEAGULL_MAT} />
          <mesh name="wr" position={[0.32, 0.02, 0]} geometry={SEAGULL_WING_GEOM} material={HOMESTAY_SEAGULL_MAT} />
        </group>
      ))}
    </group>
  );
});

/** Draped overhead string of glowing colorful Hoi An silk lanterns spanning across the central street */

export const NhaTrangBeachEnv: React.FC<EnvironmentThemeProps> = React.memo(
  ({ world, halfW, halfD, playerX, playerZ, lowDetail, isNearPlayer }) => {
      const palmCount = Math.max(5, Math.floor(world.hallWidth / 14));
      return (
        <group name="EnvNhaTrangBeach">
          <MorningClouds spreadX={world.hallWidth} spreadZ={world.hallDepth} />
          {/* Golden Sandy Beach strip along the North, East & West edges */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, -halfD - 18]} material={SAND_MAT}>
            <planeGeometry args={[world.hallWidth + 160, 28]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[halfW + 18, -0.02, 0]} material={SAND_MAT}>
            <planeGeometry args={[28, world.hallDepth + 120]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-halfW - 18, -0.02, 0]} material={SAND_MAT}>
            <planeGeometry args={[28, world.hallDepth + 120]} />
          </mesh>
          {/* Sparkling Turquoise Ocean horizon (North, East & West) */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.08, -halfD - 88]} material={OCEAN_MAT}>
            <planeGeometry args={[world.hallWidth + 280, 120]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[halfW + 88, -0.08, 0]} material={OCEAN_MAT}>
            <planeGeometry args={[120, world.hallDepth + 240]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-halfW - 88, -0.08, 0]} material={OCEAN_MAT}>
            <planeGeometry args={[120, world.hallDepth + 240]} />
          </mesh>
          {/* Shoreline white sea foam */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, -halfD - 29]} material={FOAM_MAT}>
            <planeGeometry args={[world.hallWidth + 160, 2.2]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[halfW + 29, -0.01, 0]} material={FOAM_MAT}>
            <planeGeometry args={[2.2, world.hallDepth + 120]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-halfW - 29, -0.01, 0]} material={FOAM_MAT}>
            <planeGeometry args={[2.2, world.hallDepth + 120]} />
          </mesh>
          {/* Authentic 2-story 6-room beachfront Homestay complexes facing straight OUT toward the ocean */}
          <NhaTrangHomestay position={[-halfW - 14.5, 0, -halfD * 0.38]} rotationY={-Math.PI / 2} scale={1.08} />
          <NhaTrangHomestay position={[-halfW - 15.0, 0, halfD * 0.28]} rotationY={-Math.PI / 2} scale={0.98} />
          <NhaTrangHomestay position={[halfW + 14.5, 0, -halfD * 0.32]} rotationY={Math.PI / 2} scale={1.04} />
          <NhaTrangHomestay position={[halfW + 15.0, 0, halfD * 0.30]} rotationY={Math.PI / 2} scale={1.06} />
          <BeachSeagulls spreadX={world.hallWidth} zCenter={-halfD - 14} />

          {/* Lively Nha Trang beach props tucked neatly along the SIDE edges (keeping center road 100% open & clear) */}
          <BeachSurfboardRack position={[-6.4, 0, halfD * 0.36]} rotationY={Math.PI / 2 - 0.18} />
          <BeachSurfboardRack position={[6.4, 0, -halfD * 0.18]} rotationY={-Math.PI / 2 + 0.18} />
          <BeachLifebuoyPost position={[6.1, 0, halfD * 0.30]} rotationY={-Math.PI / 2} />
          <BeachLifebuoyPost position={[-6.1, 0, -halfD * 0.28]} rotationY={Math.PI / 2} />
          {!lowDetail && (
            <>
              <BeachUmbrellaSet position={[-6.8, 0, 2.5]} rotationY={0.45} variant={1} />
              <BeachUmbrellaSet position={[6.8, 0, halfD * 0.12]} rotationY={-0.45} variant={2} />
              {Array.from({ length: 14 }).map((_, ci) => {
                const startX = (Math.sin(ci * 2.3) * 0.72) * halfW;
                const startZ = (Math.cos(ci * 1.7) * 0.68) * halfD;
                return (
                  <RoamingBeachCrab
                    key={`free-crab-${ci}`}
                    homeX={startX}
                    homeZ={startZ}
                    roamHalfW={halfW + 6}
                    roamHalfD={halfD + 2}
                    playerX={playerX}
                    playerZ={playerZ}
                    seed={ci + 1}
                  />
                );
              })}
            </>
          )}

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
                tintMode="coconut_palm"
              />
            );
          })}
          {!lowDetail && (
            <>
              <V27PlazaGlb
                url="/models/env/nha_trang_beach/sailboat.glb"
                position={[-halfW * 0.4, 0, -halfD - 37]}
                rotation={[0, 0.5, 0]}
                targetHeight={6.6}
                tintMode="sailboat_coral"
                disableShadows
              />
              <V27PlazaGlb
                url="/models/env/nha_trang_beach/sailboat.glb"
                position={[halfW * 0.45, 0, -halfD - 40]}
                rotation={[0, -0.4, 0]}
                targetHeight={6.4}
                tintMode="sailboat_sunny"
                disableShadows
              />
              <V27PlazaGlb
                url="/models/env/nha_trang_beach/sailboat.glb"
                position={[halfW + 36, 0, -halfD * 0.25]}
                rotation={[0, 0.25, 0]}
                targetHeight={6.6}
                tintMode="sailboat_coral"
                disableShadows
              />
              <V27PlazaGlb
                url="/models/env/nha_trang_beach/sailboat.glb"
                position={[halfW + 39, 0, halfD * 0.28]}
                rotation={[0, -0.3, 0]}
                targetHeight={6.4}
                tintMode="sailboat_azure"
                disableShadows
              />
              <V27PlazaGlb
                url="/models/env/nha_trang_beach/sailboat.glb"
                position={[-halfW - 36, 0, -halfD * 0.22]}
                rotation={[0, -0.35, 0]}
                targetHeight={6.6}
                tintMode="sailboat_sunny"
                disableShadows
              />
              <V27PlazaGlb
                url="/models/env/nha_trang_beach/sailboat.glb"
                position={[-halfW - 39, 0, halfD * 0.32]}
                rotation={[0, 0.45, 0]}
                targetHeight={6.4}
                tintMode="sailboat_azure"
                disableShadows
              />
            </>
          )}
          {Array.from({ length: 10 }).map((_, idx) => {
            const z = -halfD + 6 + idx * ((world.hallDepth - 12) / 9);
            const showPalm = idx % 2 === 0 || idx === 9;
            return (
              <React.Fragment key={`sides-${idx}`}>
                {/* East Beach dense umbrellas & palms */}
                {showPalm && (
                  lowDetail ? (
                    <CoconutPalm position={[halfW + 4.5, 0, z]} scale={1.08} />
                  ) : isNearPlayer(halfW + 4.5, z, 75) ? (
                    <V27PlazaGlb
                      url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                      position={[halfW + 4.5, 0, z]}
                      rotation={[0, idx * 1.3 + 0.4, 0]}
                      targetHeight={7.2 + (idx % 3) * 0.5}
                      disableShadows
                      tintMode="coconut_palm"
                    />
                  ) : null
                )}
                <BeachUmbrellaSet
                  position={[halfW + 12 + (idx % 2) * 3.5, 0, z + 2]}
                  rotationY={Math.PI / 2}
                  variant={idx}
                />
                {/* West Beach dense umbrellas & palms */}
                {showPalm && (
                  lowDetail ? (
                    <CoconutPalm position={[-halfW - 4.5, 0, z]} scale={1.08} />
                  ) : isNearPlayer(-halfW - 4.5, z, 75) ? (
                    <V27PlazaGlb
                      url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                      position={[-halfW - 4.5, 0, z]}
                      rotation={[0, idx * 1.1 + Math.PI, 0]}
                      targetHeight={7.2 + (idx % 3) * 0.5}
                      disableShadows
                      tintMode="coconut_palm"
                    />
                  ) : null
                )}
                <BeachUmbrellaSet
                  position={[-halfW - 12 - (idx % 2) * 3.5, 0, z + 2]}
                  rotationY={-Math.PI / 2}
                  variant={idx + 2}
                />
              </React.Fragment>
            );
          })}
          {/* Coconut palms lining both edges of the main central avenue */}
          {!lowDetail && (() => {
            const aveMinX = world.centralAvenueBounds.minX - 0.8;
            const aveMaxX = world.centralAvenueBounds.maxX + 0.8;
            const aveMinZ = world.centralAvenueBounds.minZ + 8;
            const aveMaxZ = world.centralAvenueBounds.maxZ - 12;
            const count = Math.min(6, Math.max(4, Math.floor((aveMaxZ - aveMinZ) / 22)));
            return Array.from({ length: count }).map((_, idx) => {
              const z = aveMinZ + idx * ((aveMaxZ - aveMinZ) / Math.max(1, count - 1));
              return (
                <React.Fragment key={`ave-palm-${idx}`}>
                  {isNearPlayer(aveMinX, z, 65) && (
                    <V27PlazaGlb
                      url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                      position={[aveMinX, 0, z]}
                      rotation={[0, idx * 1.2, 0]}
                      targetHeight={6.6}
                      disableShadows
                      tintMode="coconut_palm"
                    />
                  )}
                  {isNearPlayer(aveMaxX, z, 65) && (
                    <V27PlazaGlb
                      url="/models/env/nha_trang_beach/coconut_palm_opt.glb"
                      position={[aveMaxX, 0, z]}
                      rotation={[0, idx * 1.2 + Math.PI, 0]}
                      targetHeight={6.6}
                      disableShadows
                      tintMode="coconut_palm"
                    />
                  )}
                </React.Fragment>
              );
            });
          })()}
          {Array.from({ length: 8 }).map((_, idx) => {
            const x = -halfW + 6 + idx * ((world.hallWidth - 12) / 7);
            return (
              <BeachUmbrellaSet
                key={`beach-umb-${idx}`}
                position={[x, 0, -halfD - 11 - (idx % 2) * 3]}
                rotationY={Math.PI}
                variant={idx + 1}
              />
            );
          })}
        </group>
      );
  }
);

export default NhaTrangBeachEnv;
