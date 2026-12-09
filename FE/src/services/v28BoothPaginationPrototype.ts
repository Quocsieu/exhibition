import type { V28BoothPlacementView, V28Product } from './v28Api';
import { API_BASE_URL } from '../config/apiConfig';

export const BOOTH_PAGE_SIZE = 6;
export const PROTOTYPE_PAGINATED_BOOTH_ID = 'v28-46a2b5-b001';
export const PROTOTYPE_TARGET_PRODUCT_COUNT = 20;

const SLOT_IDS = ['slot_01', 'slot_02', 'slot_03', 'slot_04', 'slot_05', 'slot_06'] as const;
const preloadedImageUrls = new Set<string>();

export interface BoothPaginationState {
  pageBooth: V28BoothPlacementView;
  currentPage: number; // 1-based
  totalPages: number;
  totalProducts: number;
}

export function isBoothPaginationPrototypeEnabled(): boolean {
  try {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('paginationProto')?.trim().toLowerCase();
      if (q === 'off' || q === '0' || q === 'false') return false;
      if (q === 'on' || q === '1' || q === 'true') return true;
    }
    const env = (import.meta as { env?: { VITE_BOOTH_PAGINATION_PROTO?: string } }).env;
    if (env?.VITE_BOOTH_PAGINATION_PROTO === 'true') return true;
  } catch {
    // ignore
  }
  return false;
}

/**
 * Resolves the ordered list of products for a booth from real Backend `booth.slots`.
 * Only borrows cross-booth prototype products when explicitly enabled via `?paginationProto=on`
 * AND the booth does not already have > 6 real products.
 */
export function buildPrototypeBoothProductList(
  booth: V28BoothPlacementView,
  world: { booths: V28BoothPlacementView[] } | null
): V28Product[] {
  const ownProducts: V28Product[] = [];
  const seenIds = new Set<string>();

  for (const s of booth.slots) {
    if (s.product && !seenIds.has(s.product.id)) {
      seenIds.add(s.product.id);
      ownProducts.push(s.product);
    }
  }

  if (
    ownProducts.length > BOOTH_PAGE_SIZE ||
    !isBoothPaginationPrototypeEnabled() ||
    booth.boothId !== PROTOTYPE_PAGINATED_BOOTH_ID ||
    !world
  ) {
    return ownProducts;
  }

  const combined = [...ownProducts];
  for (const other of world.booths) {
    if (other.boothId === booth.boothId) continue;
    for (const s of other.slots) {
      if (s.product && !seenIds.has(s.product.id)) {
        seenIds.add(s.product.id);
        combined.push(s.product);
        if (combined.length >= PROTOTYPE_TARGET_PRODUCT_COUNT) {
          return combined;
        }
      }
    }
  }
  return combined;
}

/**
 * Maps a 0-based page slice (max 6 items) onto the booth's 6 physical slots.
 * Empty slots on the final page explicitly receive `product: null`.
 */
export function sliceBoothSlotsForPage(
  booth: V28BoothPlacementView,
  allProducts: V28Product[],
  pageZeroBased: number
): BoothPaginationState {
  const totalProducts = allProducts.length;
  const totalPages = Math.max(1, Math.ceil(totalProducts / BOOTH_PAGE_SIZE));
  const safeZero = Math.min(Math.max(0, Math.floor(pageZeroBased)), totalPages - 1);
  const start = safeZero * BOOTH_PAGE_SIZE;
  const pageProducts = allProducts.slice(start, start + BOOTH_PAGE_SIZE);

  const slots = SLOT_IDS.map((slotId, idx) => {
    const existing = booth.slots[idx];
    const prod = pageProducts[idx] ?? null;
    return {
      slotId: existing?.slotId || slotId,
      product: prod,
    };
  });

  return {
    pageBooth: {
      ...booth,
      slots,
      assignedSlotCount: totalProducts,
    },
    currentPage: safeZero + 1,
    totalPages,
    totalProducts,
  };
}

/**
 * Bounded lazy preload for ONLY the next page's 6 product thumbnails.
 */
export function preloadNextBoothPageImages(allProducts: V28Product[], currentPageZeroBased: number): void {
  if (typeof Image === 'undefined') return;
  const nextStart = (currentPageZeroBased + 1) * BOOTH_PAGE_SIZE;
  if (nextStart >= allProducts.length) return;
  const nextSlice = allProducts.slice(nextStart, nextStart + BOOTH_PAGE_SIZE);
  for (const prod of nextSlice) {
    const rawUrl = prod.images?.[0];
    if (!rawUrl) continue;
    const resolved = rawUrl.startsWith('/') ? `${API_BASE_URL}${rawUrl}` : rawUrl;
    if (preloadedImageUrls.has(resolved)) continue;
    if (preloadedImageUrls.size > 128) preloadedImageUrls.clear();
    preloadedImageUrls.add(resolved);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = resolved;
  }
}
