import type { V28BoothPlacementView } from '../services/v28Api';

type BoothSlugInput = Pick<V28BoothPlacementView, 'boothId'> & {
  companyName?: string | null;
  boothName?: string | null;
  zoneCode?: string | null;
  slotIndex?: number | null;
};

const CANONICAL_BOOTH_SLUGS: Record<string, string> = {
  'v28-46a2b5-b022': 'cotab',
  'v28-46a2b5-b023': 'hung-thinh-logistics',
  'v28-46a2b5-b024': 'nnt-food',
  'v28-46a2b5-b046': 'mekong-herbals',
  'v28-46a2b5-b047': 'pico-agriviet',
  'v28-46a2b5-b048': 'linh-dan-group',
};

const BOOTH_SLUG_ALIASES: Record<string, string> = {
  cotabvn: 'v28-46a2b5-b022',
  'clb-cotab': 'v28-46a2b5-b022',
  'hung-thinh': 'v28-46a2b5-b023',
  hungthinhlogistics: 'v28-46a2b5-b023',
  nnt: 'v28-46a2b5-b024',
  nntfood: 'v28-46a2b5-b024',
  'vietnam-organic-food': 'v28-46a2b5-b046',
  vietnamorganicfood: 'v28-46a2b5-b046',
  mekong: 'v28-46a2b5-b046',
  pico: 'v28-46a2b5-b047',
  picoagriviet: 'v28-46a2b5-b047',
  'linh-dan': 'v28-46a2b5-b048',
  linhdangroup: 'v28-46a2b5-b048',
};

export function slugifyBoothLabel(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

/**
 * Returns a clean, URL-friendly slug for a booth based on its enterprise name.
 * Falls back to boothId when no readable name is available.
 */
export function getBoothSlug(booth: BoothSlugInput): string {
  const canonical = CANONICAL_BOOTH_SLUGS[booth.boothId];
  if (canonical) return canonical;

  const rawLabel = (booth.companyName || booth.boothName || '').trim();
  const base = slugifyBoothLabel(rawLabel);
  if (!base) return booth.boothId;

  const slotNum =
    typeof booth.slotIndex === 'number' && Number.isFinite(booth.slotIndex)
      ? booth.slotIndex + 1
      : null;
  if (slotNum && /con-duong-nong-san/.test(base)) {
    return `${base}-${slotNum}`;
  }
  return base;
}

/**
 * Resolves a booth from a `?booth=` or `#b=` URL param.
 * Supports readable slugs, aliases, legacy boothIds (`v28-46a2b5-b024`),
 * zone-number codes (`D-24`, `24`), and full company name slugs.
 */
export function findBoothByUrlParam<T extends BoothSlugInput>(
  booths: readonly T[],
  rawParam: string | null | undefined
): T | null {
  const cleaned = (rawParam || '').trim();
  if (!cleaned || booths.length === 0) return null;

  const lower = cleaned.toLowerCase();
  const normalized = slugifyBoothLabel(cleaned);

  // 1. Exact slug match (canonical or generated)
  const bySlug = booths.find((b) => {
    const slug = getBoothSlug(b);
    return slug === lower || (normalized && slug === normalized);
  });
  if (bySlug) return bySlug;

  // 2. Known short alias match
  const aliasBoothId = BOOTH_SLUG_ALIASES[lower] || (normalized ? BOOTH_SLUG_ALIASES[normalized] : undefined);
  if (aliasBoothId) {
    const byAlias = booths.find((b) => b.boothId === aliasBoothId);
    if (byAlias) return byAlias;
  }

  // 3. Exact legacy boothId match
  const byId = booths.find((b) => b.boothId.toLowerCase() === lower);
  if (byId) return byId;

  // 4. Zone-number code match (e.g., D-24, D24, 24)
  const byCode = booths.find((b) => {
    const num = (typeof b.slotIndex === 'number' && Number.isFinite(b.slotIndex) ? b.slotIndex : 0) + 1;
    const zone = (b.zoneCode || '').toLowerCase();
    return `${zone}-${num}` === lower || `${zone}${num}` === lower || String(num) === lower;
  });
  if (byCode) return byCode;

  // 5. Fallback: normalized companyName / boothName match
  if (normalized) {
    const byName = booths.find(
      (b) =>
        slugifyBoothLabel(b.companyName || '') === normalized ||
        slugifyBoothLabel(b.boothName || '') === normalized
    );
    if (byName) return byName;
  }

  return null;
}

export function buildBoothShareUrl(
  booth: BoothSlugInput,
  options?: { productId?: string; absolute?: boolean }
): string {
  const slug = encodeURIComponent(getBoothSlug(booth));
  const prefix = options?.absolute && typeof window !== 'undefined' ? window.location.origin : '';
  const prodSuffix = options?.productId ? `&product=${encodeURIComponent(options.productId)}` : '';
  return `${prefix}/?booth=${slug}${prodSuffix}`;
}
