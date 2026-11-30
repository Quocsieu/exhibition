import type { V28BoothPlacementView } from '../../services/v28Api';

/**
 * Pure 2D landscape map projection utilities shared between `WorldMinimapTopRight`
 * and lazy-loaded `InteractiveMap2D` so Vite cleanly code-splits `InteractiveMap2D`
 * out of the initial exhibition bundle.
 */
export function getBoothMapFootprint(
  booth: Pick<V28BoothPlacementView, 'positionX' | 'positionZ' | 'rotationY' | 'footprintWidth' | 'footprintDepth'>
): { x: number; y: number; width: number; height: number; cx: number; cy: number } {
  const cos = Math.abs(Math.cos(booth.rotationY));
  const sin = Math.abs(Math.sin(booth.rotationY));
  const width = booth.footprintWidth * cos + booth.footprintDepth * sin;
  const height = booth.footprintWidth * sin + booth.footprintDepth * cos;
  return {
    x: booth.positionX - width / 2,
    y: booth.positionZ - height / 2,
    width,
    height,
    cx: booth.positionX,
    cy: booth.positionZ,
  };
}

export function worldToLandscapeMapPoint(x: number, z: number): { mx: number; my: number } {
  return { mx: -z, my: x };
}

export function worldBoundsToLandscapeRect(bounds: {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}): { x: number; y: number; width: number; height: number; cx: number; cy: number } {
  const x = -bounds.maxZ;
  const y = bounds.minX;
  const width = bounds.maxZ - bounds.minZ;
  const height = bounds.maxX - bounds.minX;
  return { x, y, width, height, cx: x + width / 2, cy: y + height / 2 };
}

export function worldFootprintToLandscapeRect(fp: {
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}): { x: number; y: number; width: number; height: number; cx: number; cy: number } {
  return worldBoundsToLandscapeRect({
    minX: fp.x,
    maxX: fp.x + fp.width,
    minZ: fp.y,
    maxZ: fp.y + fp.height,
  });
}

export function worldHeadingToLandscapeDir(rotationY: number): { dx: number; dy: number } {
  return { dx: -Math.cos(rotationY), dy: Math.sin(rotationY) };
}
