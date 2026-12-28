import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getV28CustomBoothGlbUrl,
  getV28CustomBoothSpec,
  type V28CustomBoothSpec,
} from '../scene/v28/v28BoothAssets';

const PUBLIC_BOOTHS_DIR = path.resolve(process.cwd(), 'FE/public/models/booths');
const DYNAMIC_BOOTH_3D_PATH = path.resolve(process.cwd(), 'FE/src/scene/v28/DynamicBooth3D.tsx');
const MAX_GLB_BYTES = 1_048_576; // 1.0 MB

interface ExpectedMemberBooth {
  boothId: string;
  slotLabel: string;
  zoneCode: 'D' | 'H';
  slotIndex: number;
  glbFile: string;
  enterpriseName: string;
}

const COTAB_BOOTH = {
  boothId: 'v28-46a2b5-b022',
  zoneCode: 'D' as const,
  slotIndex: 21,
  glbFile: 'cotab_flagship_booth.glb',
};

const FIVE_MEMBER_BOOTHS: readonly ExpectedMemberBooth[] = [
  {
    boothId: 'v28-46a2b5-b023',
    slotLabel: '#23',
    zoneCode: 'D',
    slotIndex: 22,
    glbFile: 'hung_thinh_booth.glb',
    enterpriseName: 'Hưng Thịnh Logistics',
  },
  {
    boothId: 'v28-46a2b5-b024',
    slotLabel: '#24',
    zoneCode: 'D',
    slotIndex: 23,
    glbFile: 'nnt_food_booth.glb',
    enterpriseName: 'NNT Food',
  },
  {
    boothId: 'v28-46a2b5-b046',
    slotLabel: '#46',
    zoneCode: 'H',
    slotIndex: 45,
    glbFile: 'mekong_herbals_booth.glb',
    enterpriseName: 'Mekong Herbals',
  },
  {
    boothId: 'v28-46a2b5-b047',
    slotLabel: '#47',
    zoneCode: 'H',
    slotIndex: 46,
    glbFile: 'pico_agriviet_booth.glb',
    enterpriseName: 'Pico Agriviet',
  },
  {
    boothId: 'v28-46a2b5-b048',
    slotLabel: '#48',
    zoneCode: 'H',
    slotIndex: 47,
    glbFile: 'linh_dan_booth.glb',
    enterpriseName: 'Linh Đan Group',
  },
];

function readGlbMagic(filePath: string): string {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(4);
    fs.readSync(fd, buf, 0, 4, 0);
    return buf.toString('ascii');
  } finally {
    fs.closeSync(fd);
  }
}

function assertInBoothFootprint(point: readonly [number, number, number], label: string): void {
  const [x, y, z] = point;
  expect(x, `${label} x out of [-4.2, +4.2]`).toBeGreaterThanOrEqual(-4.2);
  expect(x, `${label} x out of [-4.2, +4.2]`).toBeLessThanOrEqual(4.2);
  expect(z, `${label} z out of [-3.0, +3.0]`).toBeGreaterThanOrEqual(-3.0);
  expect(z, `${label} z out of [-3.0, +3.0]`).toBeLessThanOrEqual(3.0);
  expect(y, `${label} y must be non-negative`).toBeGreaterThanOrEqual(0);
}

describe('V28 Custom 5-Enterprise + COTAB 3D Booth Integration', () => {
  it('verifies all 5 new GLB files + COTAB exist on disk, are valid glTF 2.0, and each of the 5 new GLBs is <= 1.0 MB', () => {
    const cotabPath = path.join(PUBLIC_BOOTHS_DIR, COTAB_BOOTH.glbFile);
    expect(fs.existsSync(cotabPath), `Missing COTAB GLB: ${cotabPath}`).toBe(true);
    expect(readGlbMagic(cotabPath)).toBe('glTF');

    for (const member of FIVE_MEMBER_BOOTHS) {
      const glbPath = path.join(PUBLIC_BOOTHS_DIR, member.glbFile);
      expect(fs.existsSync(glbPath), `Missing GLB for ${member.slotLabel} (${member.enterpriseName}): ${glbPath}`).toBe(
        true
      );
      expect(readGlbMagic(glbPath), `Invalid glTF magic in ${member.glbFile}`).toBe('glTF');
      const stat = fs.statSync(glbPath);
      expect(stat.size, `${member.glbFile} is empty`).toBeGreaterThan(1_024);
      expect(stat.size, `${member.glbFile} (${stat.size} bytes) exceeds 1.0 MB limit`).toBeLessThanOrEqual(
        MAX_GLB_BYTES
      );
    }
  });

  it('resolves COTAB (#22) via getV28CustomBoothSpec with fit_footprint and NPC/slots disabled', () => {
    const expectedUrl = `/models/booths/${COTAB_BOOTH.glbFile}`;
    const byId = getV28CustomBoothSpec({ boothId: COTAB_BOOTH.boothId });
    const byZoneSlot = getV28CustomBoothSpec({
      zoneCode: COTAB_BOOTH.zoneCode,
      slotIndex: COTAB_BOOTH.slotIndex,
    });

    for (const spec of [byId, byZoneSlot]) {
      expect(spec).not.toBeNull();
      expect(spec!.glbUrl).toBe(expectedUrl);
      expect(spec!.scaleMode).toBe('fit_footprint');
      expect(spec!.enableConsultantNpc).toBe(false);
      expect(spec!.enableProductSlots).toBe(false);
    }
    expect(getV28CustomBoothGlbUrl({ boothId: COTAB_BOOTH.boothId })).toBe(expectedUrl);
    expect(getV28CustomBoothSpec({ boothId: 'v28-non-custom-slot', zoneCode: 'A', slotIndex: 0 })).toBeNull();
  });

  it.each(FIVE_MEMBER_BOOTHS)(
    'resolves $slotLabel ($boothId, $enterpriseName) with native_1to1, consultant MC bay, and 6 well-spaced product slots',
    (member) => {
      const expectedUrl = `/models/booths/${member.glbFile}`;
      const specById = getV28CustomBoothSpec({ boothId: member.boothId });
      const specBySlot = getV28CustomBoothSpec({
        zoneCode: member.zoneCode,
        slotIndex: member.slotIndex,
      });

      expect(getV28CustomBoothGlbUrl({ boothId: member.boothId })).toBe(expectedUrl);
      expect(specById).not.toBeNull();
      expect(specBySlot).not.toBeNull();

      for (const spec of [specById as V28CustomBoothSpec, specBySlot as V28CustomBoothSpec]) {
        expect(spec.glbUrl).toBe(expectedUrl);
        expect(spec.scaleMode).toBe('native_1to1');
        expect(spec.enableConsultantNpc).toBe(true);
        expect(spec.enableProductSlots).toBe(true);

        // MC Bay & Voice Pill placement inside 8.40m x 6.00m footprint
        expect(spec.mcLocalOffset).toBeDefined();
        expect(spec.voicePillOffset).toBeDefined();
        assertInBoothFootprint(spec.mcLocalOffset!, `${member.boothId}.mcLocalOffset`);
        assertInBoothFootprint(spec.voicePillOffset!, `${member.boothId}.voicePillOffset`);
        if (spec.mcRotationY !== undefined) {
          expect(Math.abs(spec.mcRotationY)).toBeLessThanOrEqual(Math.PI);
        }

        // 6 unique product slots aligned inside footprint with >= 0.78m pairwise separation & >= 1.15m headroom
        expect(spec.productSlots).toHaveLength(6);
        const slotIds = new Set(spec.productSlots.map((s) => s.slotId));
        expect(slotIds).toEqual(new Set(['slot_01', 'slot_02', 'slot_03', 'slot_04', 'slot_05', 'slot_06']));

        const [mcX] = spec.mcLocalOffset!;
        for (const slot of spec.productSlots) {
          assertInBoothFootprint(slot.position, `${member.boothId}.${slot.slotId}`);
          expect(slot.position[1], `${member.boothId}.${slot.slotId} surface Y`).toBeGreaterThanOrEqual(0.45);
          expect(slot.position[1], `${member.boothId}.${slot.slotId} surface Y`).toBeLessThanOrEqual(2.45);
          expect(Math.abs(slot.rotationY)).toBeLessThanOrEqual(Math.PI / 2);
          expect(slot.scale).toBeGreaterThan(0);
          expect(slot.scale).toBeLessThanOrEqual(0.85);
          expect(slot.maxHeadroomM ?? 1.5, `${member.boothId}.${slot.slotId} maxHeadroomM`).toBeGreaterThanOrEqual(1.15);

          // Product slot must never intrude into the MC standing clearance zone
          const [sx, , sz] = slot.position;
          const insideMcClearance = Math.abs(sx - mcX) < 1.15 && sz >= -1.4 && sz <= -0.3;
          expect(insideMcClearance, `${member.boothId}.${slot.slotId} overlaps MC bay`).toBe(false);
        }

        for (let i = 0; i < spec.productSlots.length; i++) {
          for (let j = i + 1; j < spec.productSlots.length; j++) {
            const a = spec.productSlots[i].position;
            const b = spec.productSlots[j].position;
            const dist3d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
            expect(
              dist3d,
              `${member.boothId} ${spec.productSlots[i].slotId} <-> ${spec.productSlots[j].slotId}`
            ).toBeGreaterThanOrEqual(0.78);
          }
        }
      }
    }
  );

  it('keeps standeeLogoUrl unmodified in DynamicBooth3D.tsx', () => {
    const source = fs.readFileSync(DYNAMIC_BOOTH_3D_PATH, 'utf8');
    expect(source).toContain("const standeeLogoUrl = '/logos/trienlamso-favicon.png';");
  });
});
