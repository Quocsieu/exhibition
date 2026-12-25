import React, { Suspense, lazy, useCallback } from 'react';
import type { V28ExhibitionVersionDetail } from '../../services/v28Api';
export {
  getEnvironmentLightingSpec,
  type EnvironmentLightingSpec,
} from './environments/envShared';

const NguyenHueEnv = lazy(() => import('./environments/NguyenHueEnv'));
const NhaTrangBeachEnv = lazy(() => import('./environments/NhaTrangBeachEnv'));
const HoiAnEnv = lazy(() => import('./environments/HoiAnEnv'));
const DaLatEnv = lazy(() => import('./environments/DaLatEnv'));
const MekongEnv = lazy(() => import('./environments/MekongEnv'));
const CountrysideEnv = lazy(() => import('./environments/CountrysideEnv'));

export const ExhibitionEnvironmentLayer: React.FC<{
  world: V28ExhibitionVersionDetail;
  playerX?: number;
  playerZ?: number;
  isOverview?: boolean;
  lowDetail?: boolean;
}> = React.memo(
  ({ world, playerX = 0, playerZ = 0, isOverview = false, lowDetail = false }) => {
    const theme = world.environmentTheme || 'indoor_hall';
    const halfW = world.hallWidth / 2;
    const halfD = world.hallDepth / 2;
    const detailScale = lowDetail ? 0.65 : 1;

    const isNearPlayer = useCallback(
      (x: number, z: number, maxDist = 52) =>
        isOverview || Math.hypot(x - playerX, z - playerZ) <= maxDist * detailScale,
      [isOverview, playerX, playerZ, detailScale]
    );

    if (theme === 'indoor_hall') return null;

    const props = { world, halfW, halfD, playerX, playerZ, lowDetail, isNearPlayer };

    return (
      <Suspense fallback={null}>
        {theme === 'nguyen_hue_street' ? (
          <NguyenHueEnv {...props} />
        ) : theme === 'nha_trang_beach' ? (
          <NhaTrangBeachEnv {...props} />
        ) : theme === 'hoi_an_old_town' ? (
          <HoiAnEnv {...props} />
        ) : theme === 'da_lat_highland' ? (
          <DaLatEnv {...props} />
        ) : theme === 'mekong_floating_market' ? (
          <MekongEnv {...props} />
        ) : (
          <CountrysideEnv {...props} />
        )}
      </Suspense>
    );
  }
);
