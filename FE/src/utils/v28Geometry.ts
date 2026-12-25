export interface RectBounds2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface RotatedCollider extends RectBounds2D {
  boothId: string;
}

export interface BoothFootprintGeometry {
  boothId: string;
  positionX: number;
  positionZ: number;
  rotationY: number;
  footprintWidth: number;
  footprintDepth: number;
}

export function shortestAngleDiff(fromAngle: number, toAngle: number): number {
  return Math.atan2(Math.sin(toAngle - fromAngle), Math.cos(toAngle - fromAngle));
}

export function isPointInRect(x: number, z: number, r: RectBounds2D): boolean {
  return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
}

/**
 * Compute world-space AABB for a booth placement taking its exact rotationY into account.
 * Critical for U-shaped wings rotated ±90° where footprintWidth runs along Z and footprintDepth along X.
 */
export function computeRotatedBoothCollider(
  b: BoothFootprintGeometry,
  padding = 0.35
): RotatedCollider {
  const cos = Math.abs(Math.cos(b.rotationY));
  const sin = Math.abs(Math.sin(b.rotationY));
  const halfW = (b.footprintWidth * cos + b.footprintDepth * sin) / 2 + padding;
  const halfD = (b.footprintWidth * sin + b.footprintDepth * cos) / 2 + padding;
  return {
    boothId: b.boothId,
    minX: b.positionX - halfW,
    maxX: b.positionX + halfW,
    minZ: b.positionZ - halfD,
    maxZ: b.positionZ + halfD,
  };
}
