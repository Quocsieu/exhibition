import { describe, expect, it } from 'vitest';
import {
  PROTOTYPE_PAGINATED_BOOTH_ID,
  buildPrototypeBoothProductList,
  sliceBoothSlotsForPage,
} from '../services/v28BoothPaginationPrototype';
import type { V28BoothPlacementView, V28Product } from '../services/v28Api';

function makeProduct(id: string): V28Product {
  return {
    id,
    companyId: 'company-b646a2b5',
    boothId: PROTOTYPE_PAGINATED_BOOTH_ID,
    name: `Product ${id}`,
    price: 100000,
    currency: 'VND',
    description: 'Test',
    images: [`/api/v28/product-images/${id}.webp`],
    contactUrl: '',
    sourceUrl: '',
    sku: id,
    sourceType: 'crawler',
    status: 'active',
  } as unknown as V28Product;
}

function makeBooth(boothId: string, startIdx: number, count = 6): V28BoothPlacementView {
  const slotLen = Math.max(6, count);
  const slots = Array.from({ length: slotLen }, (_, i) => ({
    slotId: `slot_${String(i + 1).padStart(2, '0')}`,
    product: i < count ? makeProduct(`p-${startIdx + i}`) : null,
  }));
  return {
    boothId,
    boothName: boothId,
    tagline: '',
    description: '',
    category: 'OCOP',
    color: '#0ea5e9',
    archetypeId: 'signature_ring',
    zoneId: 'zone-a',
    zoneCode: 'A',
    zoneName: 'Khu A',
    slotIndex: 0,
    positionX: 0,
    positionZ: 0,
    rotationY: 0,
    footprintWidth: 6,
    footprintDepth: 6,
    companyId: 'company-b646a2b5',
    companyName: 'Test Co',
    logoUrl: '',
    contactUrl: '',
    assignedSlotCount: count,
    slots,
  } as unknown as V28BoothPlacementView;
}

describe('Grand Expo V28 Phase 2 — Real Backend Booth Product Pagination', () => {
  it('uses real backend booth.slots without cross-booth borrowing by default and paginates 20 and 50 products cleanly', () => {
    const b1 = makeBooth(PROTOTYPE_PAGINATED_BOOTH_ID, 1, 20);
    const b2 = makeBooth('v28-46a2b5-b002', 21, 6);
    const b3 = makeBooth('v28-46a2b5-b003', 31, 50);
    const b0 = makeBooth('v28-46a2b5-b000', 1, 0);
    const world = { booths: [b1, b2, b3, b0] };

    const list1 = buildPrototypeBoothProductList(b1, world);
    expect(list1).toHaveLength(20);
    expect(new Set(list1.map((p) => p.id)).size).toBe(20);

    // Booth with 6 products keeps 6 products (1 page -> no pagination bar)
    const list2 = buildPrototypeBoothProductList(b2, world);
    expect(list2).toHaveLength(6);
    expect(sliceBoothSlotsForPage(b2, list2, 0).totalPages).toBe(1);

    // Booth with 0 products keeps 0 products
    const list0 = buildPrototypeBoothProductList(b0, world);
    expect(list0).toHaveLength(0);
    expect(sliceBoothSlotsForPage(b0, list0, 0).pageBooth.slots.every((s) => s.product === null)).toBe(true);

    // Booth with 50 products -> 9 pages (last page has 2 products + 4 empty)
    const list3 = buildPrototypeBoothProductList(b3, world);
    expect(list3).toHaveLength(50);
    const p9 = sliceBoothSlotsForPage(b3, list3, 8);
    expect(p9.currentPage).toBe(9);
    expect(p9.totalPages).toBe(9);
    expect(p9.pageBooth.slots.filter((s) => s.product !== null)).toHaveLength(2);
    expect(p9.pageBooth.slots.slice(2).every((s) => s.product === null)).toBe(true);

    const p1 = sliceBoothSlotsForPage(b1, list1, 0);
    expect(p1.currentPage).toBe(1);
    expect(p1.totalPages).toBe(4);
    expect(p1.totalProducts).toBe(20);
    expect(p1.pageBooth.slots.filter((s) => s.product !== null)).toHaveLength(6);
    expect(p1.pageBooth.slots[0].product?.id).toBe('p-1');

    const p2 = sliceBoothSlotsForPage(b1, list1, 1);
    expect(p2.currentPage).toBe(2);
    expect(p2.pageBooth.slots.filter((s) => s.product !== null)).toHaveLength(6);
    expect(p2.pageBooth.slots[0].product?.id).toBe('p-7');

    const p3 = sliceBoothSlotsForPage(b1, list1, 2);
    expect(p3.currentPage).toBe(3);
    expect(p3.pageBooth.slots.filter((s) => s.product !== null)).toHaveLength(6);
    expect(p3.pageBooth.slots[0].product?.id).toBe('p-13');

    const p4 = sliceBoothSlotsForPage(b1, list1, 3);
    expect(p4.currentPage).toBe(4);
    expect(p4.pageBooth.slots.filter((s) => s.product !== null)).toHaveLength(2);
    expect(p4.pageBooth.slots.slice(2).every((s) => s.product === null)).toBe(true);
    expect(p4.pageBooth.slots[0].product?.id).toBe('p-19');
    expect(p4.pageBooth.slots[1].product?.id).toBe('p-20');
  });
});
