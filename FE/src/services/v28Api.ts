import { API_BASE_URL } from '../config/apiConfig';

export interface V28Company {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  logoUrl: string;
  bannerUrl: string;
  contactEmail: string;
  contactPhone?: string;
  contactUrl: string;
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
  boothCount?: number;
  productCount?: number;
}

export interface V28BoothSummary {
  id: string;
  name: string;
  companyName: string;
  companyId: string | null;
  category: string;
  status: 'active' | 'archived';
}

export type V28ProductPriceStatus = 'listed' | 'contact' | 'unknown';
export type V28WebsiteDiscoveryStatus =
  | 'DISCOVERY_COMPLETE'
  | 'PARTIAL'
  | 'BLOCKED'
  | 'FAILED'
  | 'EMPTY';

export interface V28Product {
  id: string;
  companyId: string;
  boothId: string | null;
  name: string;
  sku: string;
  price: number;
  priceAmount?: number | null;
  priceStatus?: V28ProductPriceStatus;
  priceDisplay?: string;
  currency: string;
  category?: string;
  description: string;
  images: string[];
  videoUrl: string;
  modelUrl: string;
  sourceUrl: string;
  contactUrl: string;
  inStock: boolean;
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export function resolveV28ProductImageUrl(rawUrl?: string | null): string {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/') && API_BASE_URL) {
    return `${API_BASE_URL}${trimmed}`;
  }
  return trimmed;
}

/**
 * Resolves a company/brand logo URL safely through the matching company's booth logo proxy
 * when available, avoiding direct cross-origin requests to dead external URLs.
 */
export function resolveV28CompanyLogoUrl(params: {
  logoUrl?: string | null;
  companyId?: string | null;
  booths?: Array<{ boothId: string; companyId?: string | null }> | null;
}): string {
  const raw = typeof params.logoUrl === 'string' ? params.logoUrl.trim() : '';
  if (!raw) return '';
  if (!/^https?:\/\//i.test(raw)) {
    return resolveV28ProductImageUrl(raw);
  }
  const targetCompanyId = typeof params.companyId === 'string' ? params.companyId.trim() : '';
  if (!Array.isArray(params.booths)) {
    return '';
  }
  if (targetCompanyId) {
    const matchingBooth = params.booths.find(
      (b) => b && b.boothId && String(b.companyId || '').trim() === targetCompanyId
    );
    if (matchingBooth) {
      return resolveV28ProductImageUrl(`/api/v28/booths/${encodeURIComponent(matchingBooth.boothId)}/logo`);
    }
  }
  return resolveV28ProductImageUrl(raw);
}

export function getSafeV28HttpUrl(rawUrl?: string | null): string | null {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // ignore invalid URL
  }
  return null;
}

export function buildZaloChatUrl(rawPhone?: string | null): string | null {
  const trimmed = typeof rawPhone === 'string' ? rawPhone.trim() : '';
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  return `https://zalo.me/${digits}`;
}

export function formatV28ProductPrice(item: {
  price?: number | null;
  priceAmount?: number | null;
  priceStatus?: V28ProductPriceStatus;
  priceDisplay?: string;
  currency?: string;
}): string {
  if (
    item.priceStatus === 'contact' ||
    item.priceStatus === 'unknown' ||
    item.price === null ||
    item.priceAmount === null
  ) {
    return 'Liên hệ';
  }
  const num =
    typeof item.priceAmount === 'number'
      ? item.priceAmount
      : typeof item.price === 'number'
        ? item.price
        : NaN;
  if (!Number.isFinite(num) || num <= 0) {
    return 'Liên hệ';
  }
  const curr = (item.currency || 'VND').trim().toUpperCase() || 'VND';
  try {
    return new Intl.NumberFormat('vi-VN', {
      style: 'currency',
      currency: curr,
      maximumFractionDigits: curr === 'VND' ? 0 : 2,
    }).format(num);
  } catch {
    return `${num.toLocaleString('vi-VN')} ${curr}`;
  }
}

export interface V28WebsiteDiscoveryStats {
  pagesScanned: number;
  categoryUrlsDiscovered: number;
  paginationUrlsDiscovered: number;
  productUrlsDiscovered: number;
  extractedValidCount: number;
  failedExtractionCount: number;
  uniqueProductCount: number;
  duplicatesSkipped: number;
  missingImageCount: number;
  contactPriceCount: number;
  listedPriceCount: number;
  pendingPagesCount: number;
  limitOrErrorReason: string | null;
}

export interface V28WebsiteCheckpointInfo {
  hasMore: boolean;
  checkpointToken: string | null;
  batchIndex: number;
  pendingPagesCount: number;
  expiresAt: string | null;
}

export interface V28CompanyMismatchWarning {
  code: 'COMPANY_DOMAIN_MISMATCH';
  detectedDomain: string;
  detectedSellerName: string | null;
  boundCompanyId: string;
  boundCompanyName: string;
  message: string;
}

export interface V28DiscoveredWebsiteProduct {
  name: string;
  brand?: string;
  sku: string;
  price: number | null;
  priceStatus?: V28ProductPriceStatus;
  priceDisplay?: string;
  currency: string;
  description: string;
  images: string[];
  videoUrl?: string;
  modelUrl?: string;
  category?: string;
  categorySource?: 'product_page' | 'breadcrumb' | 'listing_section' | 'json_ld' | 'keyword' | 'unknown';
  categoryConfidence?: 'high' | 'medium' | 'low';
  sourceUrl: string;
  inStock: boolean;
  alreadyInCatalog: boolean;
}

export interface V28DiscoveredCategorySummary {
  key: string;
  name: string;
  productCount: number;
  sources: Array<'product_page' | 'breadcrumb' | 'listing_section' | 'json_ld' | 'keyword' | 'unknown'>;
  confidence: 'high' | 'medium' | 'low';
  suggestedBoothCount: number;
  suggestedZoneName: string;
}

export interface V28ZonePlanItem {
  displayName: string;
  categories: string[];
  boothCount: number;
  isManualName?: boolean;
}

export interface ExcelRowValidationItem {
  rowNumber: number;
  status: 'valid' | 'duplicate_in_file' | 'duplicate_in_db' | 'error';
  errors: string[];
  existingProductId?: string;
  data?: {
    name: string;
    sku: string;
    price: number;
    currency: string;
    description: string;
    imageUrl: string;
    sourceUrl: string;
    inStock?: boolean;
  };
  raw?: Record<string, string>;
}

export interface ExcelPreviewResponse {
  jobId: string;
  previewToken: string;
  expiresAt: string;
  companyId: string;
  filename: string;
  summary: {
    totalRows: number;
    validCount: number;
    duplicateInFileCount: number;
    duplicateInDbCount: number;
    errorCount: number;
  };
  rows: ExcelRowValidationItem[];
}

export interface ImportJobReport {
  jobId: string;
  companyId: string;
  sourceType: 'excel' | 'url';
  filename: string;
  status: 'committed' | 'failed';
  duplicateStrategy: 'skip' | 'update' | 'create';
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  failedCount: number;
  durationMs: number;
  errors: Array<{ rowNumber: number; sku?: string; reason: string }>;
  createdAt: string;
}

async function v28Request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('expo_admin_token') : null;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE_URL}/api/v28${path}`, {
    ...init,
    headers,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((body as { error?: string }).error || `Lỗi máy chủ (${res.status})`);
  }
  return body as T;
}

export interface V28OwnerCompanyState {
  state: 'empty' | 'bound' | 'selection_required';
  exhibitionId: string | null;
  exhibitionName: string | null;
  company: (V28Company & { boothCount: number; productCount: number }) | null;
  currentPublishedOwnerId: string | null;
  latestDraftVersionId?: string | null;
  latestDraftVersionNumber?: number | null;
  latestDraftOwnerCompanyId?: string | null;
  latestDraftCompany?: (V28Company & { boothCount: number; productCount: number }) | null;
  candidateCompanies: Array<V28Company & { boothCount: number; productCount: number }>;
}

export const v28Api = {
  // Single-Company Exhibition Owner Management (with graceful fallback for older deployed BE without /api/v28/company)
  getOwnerCompany: async (exhibitionId?: string): Promise<V28OwnerCompanyState> => {
    const qs = exhibitionId ? `?exhibitionId=${encodeURIComponent(exhibitionId)}` : '';
    try {
      return await v28Request<V28OwnerCompanyState>(`/company${qs}`);
    } catch (err) {
      const msg = (err as Error)?.message || '';
      if (!msg.includes('404')) throw err;
      const [compRes, activeRes] = await Promise.all([
        v28Request<{ companies: Array<V28Company & { boothCount?: number; productCount?: number }> }>('/companies'),
        v28Request<{ world: V28ExhibitionVersionDetail }>('/exhibitions/active').catch(() => null),
      ]);
      const activeCompanies = (compRes.companies || []).filter((c) => c.status === 'active');
      const world = activeRes?.world || null;
      const ownerId =
        world?.ownerCompanyId ||
        world?.booths?.find((b) => b.companyId)?.companyId ||
        activeCompanies[0]?.id ||
        null;
      const matched = activeCompanies.find((c) => c.id === ownerId) || activeCompanies[0] || null;
      return {
        state: matched ? 'bound' : 'empty',
        exhibitionId: world?.exhibitionId || exhibitionId || null,
        exhibitionName: world?.exhibitionName || null,
        company: matched ? { ...matched, boothCount: matched.boothCount ?? 0, productCount: matched.productCount ?? 0 } : null,
        currentPublishedOwnerId: matched?.id || null,
        candidateCompanies: activeCompanies.map((c) => ({
          ...c,
          boothCount: c.boothCount ?? 0,
          productCount: c.productCount ?? 0,
        })),
      };
    }
  },
  selectOwnerCompany: (payload: { companyId: string; exhibitionId?: string }) =>
    v28Request<V28OwnerCompanyState>('/company/select-owner', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  replaceOwnerCompany: (payload: {
    exhibitionId?: string;
    name: string;
    slug?: string;
    category?: string;
    description?: string;
    logoUrl?: string;
    bannerUrl?: string;
    contactEmail?: string;
    contactPhone?: string;
    contactUrl?: string;
  }) =>
    v28Request<
      V28OwnerCompanyState & {
        replaced: boolean;
        previousCompanyId: string | null;
        previousCompanyName: string | null;
      }
    >('/company/replace', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Companies
  listCompanies: (params?: { q?: string; status?: 'all' | 'active' | 'inactive' }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return v28Request<{ companies: V28Company[] }>(`/companies${suffix}`);
  },
  getCompany: (id: string) =>
    v28Request<{ company: V28Company & { booths: V28BoothSummary[]; productCount: number } }>(
      `/companies/${encodeURIComponent(id)}`
    ),
  createCompany: (payload: {
    exhibitionId?: string;
    replaceCurrent?: boolean;
    name: string;
    slug?: string;
    category?: string;
    description?: string;
    logoUrl?: string;
    bannerUrl?: string;
    contactEmail?: string;
    contactPhone?: string;
    contactUrl?: string;
  }) =>
    v28Request<{
      company: V28Company;
      exhibitionId?: string;
      replaced?: boolean;
      previousCompanyId?: string | null;
      previousCompanyName?: string | null;
    }>('/companies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCompany: (id: string, patch: Partial<V28Company>, exhibitionId?: string) => {
    const qs = exhibitionId ? `?exhibitionId=${encodeURIComponent(exhibitionId)}` : '';
    return v28Request<{ company: V28Company }>(`/companies/${encodeURIComponent(id)}${qs}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  // Independent Product Catalog
  listProducts: (params?: {
    companyId?: string;
    q?: string;
    status?: 'all' | 'active' | 'inactive';
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.companyId) qs.set('companyId', params.companyId);
    if (params?.q) qs.set('q', params.q);
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return v28Request<{
      items: V28Product[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    }>(`/products${suffix}`);
  },
  createProduct: (payload: {
    companyId: string;
    exhibitionId?: string;
    boothId?: string | null;
    name: string;
    sku?: string;
    price: number | null;
    priceStatus?: V28ProductPriceStatus;
    currency?: string;
    category?: string;
    description?: string;
    images?: string[];
    sourceUrl?: string;
    contactUrl?: string;
    inStock?: boolean;
  }) =>
    v28Request<{ product: V28Product }>('/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  estimateWebsiteImportAudio: (payload: {
    companyId?: string;
    products: Array<{
      name?: string;
      sku?: string;
      sourceUrl?: string;
      price?: number | null;
      priceStatus?: string;
      description?: string;
    }>;
  }) =>
    v28Request<{
      totalProducts: number;
      newProducts: number;
      existingProducts: number;
      narrationPrepared: number;
      totalAudioIdentities: number;
      northReady: number;
      southReady: number;
      totalAudioNeeded: number;
      estimatedRequests: number;
      estimatedDurationSec: number;
      estimatedTimeSec: number;
      estimatedCostUsd: number;
      quotaStatus: {
        geminiConfigured: boolean;
        tierVerified: boolean;
        note: string;
      };
    }>('/imports/website/audio-estimate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  batchCreateProducts: (payload: {
    companyId: string;
    exhibitionId?: string;
    replaceCompanyCatalog?: boolean;
    duplicateStrategy?: 'skip' | 'update';
    autoPrepareAudio?: boolean;
    audioBudgetConfirmed?: boolean;
    audioRequestPacingMs?: number;
    products: Array<{
      name: string;
      sku?: string;
      price?: number | null;
      priceStatus?: V28ProductPriceStatus;
      currency?: string;
      category?: string;
      description?: string;
      images?: string[];
      videoUrl?: string;
      modelUrl?: string;
      sourceUrl?: string;
      contactUrl?: string;
      inStock?: boolean;
    }>;
  }) =>
    v28Request<{
      createdCount: number;
      updatedCount: number;
      skippedCount: number;
      failedCount: number;
      createdProductIds: string[];
      productIds: string[];
      errors: Array<{ index: number; name?: string; reason: string }>;
      audioPipeline?: {
        narrationPrepared: number;
        job: V28AudioBatchJobStatus | null;
        estimate: {
          totalProducts: number;
          northReady: number;
          southReady: number;
          northMissing: number;
          southMissing: number;
          totalTargets: number;
        };
      } | null;
    }>('/products/batch', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateProduct: (
    id: string,
    patch: Omit<Partial<V28Product>, 'price'> & { price?: number | null },
    exhibitionId?: string
  ) => {
    const qs = exhibitionId ? `?exhibitionId=${encodeURIComponent(exhibitionId)}` : '';
    return v28Request<{ product: V28Product }>(`/products/${encodeURIComponent(id)}${qs}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  // Booths & Slots
  listBooths: (companyId?: string) => {
    const qs = companyId ? `?companyId=${encodeURIComponent(companyId)}&includeArchived=true` : '?includeArchived=true';
    return v28Request<{
      booths: V28BoothSummary[];
      slots: Array<{ boothId: string; slotId: string; productId: string }>;
    }>(`/booths${qs}`);
  },
  assignSlot: (boothId: string, slotId: string, productId: string) =>
    v28Request<{ assignment: { boothId: string; slotId: string; productId: string } }>(
      `/booths/${encodeURIComponent(boothId)}/slots/${encodeURIComponent(slotId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ productId }),
      }
    ),
  clearSlot: (boothId: string, slotId: string) =>
    v28Request<{ cleared: boolean }>(
      `/booths/${encodeURIComponent(boothId)}/slots/${encodeURIComponent(slotId)}`,
      {
        method: 'DELETE',
      }
    ),
  fillMissingBoothSlots: (body?: { targetSlotsPerBooth?: number; versionId?: string; dryRun?: boolean }) =>
    v28Request<{
      targetSlotsPerBooth: number;
      poolSize: number;
      cachedAudioPoolSize: number;
      versionSlotsAdded: number;
      legacySlotsAdded: number;
      boothsUpdated: number;
      dryRun: boolean;
    }>('/booths/fill-missing-slots', {
      method: 'POST',
      body: JSON.stringify(body || {}),
    }),
  assignDraftSlot: (
    exhibitionId: string,
    versionId: string,
    boothId: string,
    slotId: string,
    productId: string
  ) =>
    v28Request<{ version: V28ExhibitionVersionDetail }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/booths/${encodeURIComponent(boothId)}/slots/${encodeURIComponent(slotId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ productId }),
      }
    ),
  clearDraftSlot: (exhibitionId: string, versionId: string, boothId: string, slotId: string) =>
    v28Request<{ version: V28ExhibitionVersionDetail }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/booths/${encodeURIComponent(boothId)}/slots/${encodeURIComponent(slotId)}`,
      {
        method: 'DELETE',
      }
    ),
  getDraftBoothProducts: (
    exhibitionId: string,
    versionId: string,
    boothId: string,
    options?: { page?: number; limit?: number }
  ) => {
    const qs = new URLSearchParams();
    if (options?.page) qs.set('page', String(options.page));
    if (options?.limit) qs.set('limit', String(options.limit));
    const qStr = qs.toString();
    return v28Request<{
      versionId: string;
      boothId: string;
      totalProducts: number;
      totalPages: number;
      page: number;
      limit: number;
      items: Array<{
        slotId: string;
        displayOrder: number;
        pageIndex: number;
        physicalSlotIndex: number;
        product: V28Product;
      }>;
    }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/booths/${encodeURIComponent(boothId)}/products${qStr ? `?${qStr}` : ''}`
    );
  },
  addProductsToDraftBooth: (
    exhibitionId: string,
    versionId: string,
    boothId: string,
    productIds: string[]
  ) =>
    v28Request<{ version: V28ExhibitionVersionDetail; addedCount: number; skippedCount: number }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/booths/${encodeURIComponent(boothId)}/products`,
      {
        method: 'POST',
        body: JSON.stringify({ productIds }),
      }
    ),
  removeProductFromDraftBooth: (
    exhibitionId: string,
    versionId: string,
    boothId: string,
    productId: string
  ) =>
    v28Request<{ version: V28ExhibitionVersionDetail }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/booths/${encodeURIComponent(boothId)}/products/${encodeURIComponent(productId)}`,
      {
        method: 'DELETE',
      }
    ),
  reorderDraftBoothProducts: (
    exhibitionId: string,
    versionId: string,
    boothId: string,
    productIds: string[]
  ) =>
    v28Request<{ version: V28ExhibitionVersionDetail }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/booths/${encodeURIComponent(boothId)}/products/reorder`,
      {
        method: 'PUT',
        body: JSON.stringify({ productIds }),
      }
    ),
  moveProductBetweenDraftBooths: (
    exhibitionId: string,
    versionId: string,
    boothId: string,
    productId: string,
    targetBoothId: string
  ) =>
    v28Request<{ version: V28ExhibitionVersionDetail }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/booths/${encodeURIComponent(boothId)}/products/move`,
      {
        method: 'POST',
        body: JSON.stringify({ productId, targetBoothId }),
      }
    ),

  // Excel Import
  previewExcel: (payload: { companyId: string; filename: string; fileBase64: string }) =>
    v28Request<ExcelPreviewResponse>('/imports/excel/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  commitExcel: (payload: { previewToken: string; duplicateStrategy: 'skip' | 'update' | 'create' }) =>
    v28Request<{ report: ImportJobReport }>('/imports/excel/commit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getErrorCsvUrl: (jobId: string) =>
    `${API_BASE_URL}/api/v28/imports/${encodeURIComponent(jobId)}/report?format=csv`,

  // URL Import into Company Catalog (Preview-first by default: saveToCatalog = false)
  importFromUrl: (payload: { companyId?: string; exhibitionId?: string; url: string; saveToCatalog?: boolean }) =>
    v28Request<{
      product?: V28Product;
      companyId?: string;
      draft: {
        name: string;
        sku?: string;
        price?: number;
        currency?: string;
        description?: string;
        images?: string[];
        videoUrl?: string;
        sourceUrl?: string;
        inStock?: boolean;
        warnings?: string[];
      };
      saved: boolean;
      duplicateWarning?: { existingProductId: string; existingProductName: string } | null;
    }>('/imports/url', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Phase 2: Dynamic Exhibitions, Versions, Zones, Placements & Publish
  listArchetypes: () => v28Request<{ archetypes: V28ArchetypeSpec[] }>('/archetypes'),
  getDemoConfig: () =>
    v28Request<{ demoEnabled: boolean; label?: string; username?: string; password?: string }>('/auth/demo-config'),
  getActiveWorld: (previewVersionId?: string | null, bypassCache = false) => {
    const qs = previewVersionId ? `?previewVersionId=${encodeURIComponent(previewVersionId)}` : '';
    return v28Request<{ world: V28ExhibitionVersionDetail }>(
      `/exhibitions/active${qs}`,
      bypassCache ? { cache: 'no-store' } : undefined
    );
  },
  listExhibitions: () => v28Request<{ exhibitions: V28ExhibitionSummary[] }>('/exhibitions'),
  createExhibition: (payload: {
    name: string;
    targetBoothCount?: number;
    preferredZoneCapacity?: number;
    environmentTheme?: V28EnvironmentTheme;
  }) =>
    v28Request<{ exhibition: V28ExhibitionSummary }>('/exhibitions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateExhibitionEnvironmentTheme: (exhibitionId: string, environmentTheme: V28EnvironmentTheme) =>
    v28Request<{ exhibitionId: string; environmentTheme: V28EnvironmentTheme }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/environment-theme`,
      {
        method: 'PUT',
        body: JSON.stringify({ environmentTheme }),
      }
    ),
  createDraftVersion: (
    exhibitionId: string,
    payload: {
      targetBoothCount?: number;
      zoneCount?: number;
      boothsPerZone?: number;
      preferredZoneCapacity?: number;
      layoutSeed?: number;
      baseVersionId?: string;
      requireProductSource?: boolean;
      productSource?: 'url' | 'excel';
      sourceUrl?: string;
      sourceFilename?: string;
      ownerCompanyId?: string;
      cleanSlots?: boolean;
      zonePlan?: V28ZonePlanItem[];
      environmentTheme?: V28EnvironmentTheme;
    }
  ) =>
    v28Request<{ version: V28ExhibitionVersionDetail }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/drafts`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  autoAllocateDraftProducts: (
    exhibitionId: string,
    versionId: string,
    payload?: {
      companyId?: string;
      productIds?: string[];
      categoryHints?: Record<string, string>;
      organizeZonesByCategory?: boolean;
      zonePlan?: V28ZonePlanItem[];
      respectManualZoneNames?: boolean;
      strictCategoryZones?: boolean;
    }
  ) =>
    v28Request<{
      version: V28ExhibitionVersionDetail;
      assignedSlots: number;
      boothsFilled: number;
      totalSlotCapacity?: number;
      totalOccupiedSlots?: number;
      emptySlotsRemaining?: number;
      assignedProductIds: string[];
      overflowProductIds: string[];
      overflowSummary?: string;
      uncertainProducts: Array<{ productId: string; name: string; reason: string }>;
      classifiedCount: number;
      zoneDecisions?: Array<{
        zoneId: string;
        zoneCode: string;
        displayName: string;
        categoryName: string;
        productCount: number;
        status: 'assigned_category' | 'merged_general' | 'unassigned_empty';
      }>;
    }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/auto-allocate`,
      {
        method: 'POST',
        body: JSON.stringify(payload || {}),
      }
    ),
  getVersionDetail: (exhibitionId: string, versionId: string) =>
    v28Request<{ version: V28ExhibitionVersionDetail }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}`
    ),
  ensureWorkingDraft: (exhibitionId: string) =>
    v28Request<{
      version: V28ExhibitionVersionDetail;
      createdFromPublished: boolean;
      sourcePublishedVersionId: string | null;
    }>(`/exhibitions/${encodeURIComponent(exhibitionId)}/working-draft`, {
      method: 'POST',
    }),
  saveAndPublishExhibition: (exhibitionId: string, versionId?: string) =>
    v28Request<{ version: V28ExhibitionVersionDetail; publishedNow: boolean }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/save-and-publish`,
      {
        method: 'POST',
        body: JSON.stringify(versionId ? { versionId } : {}),
      }
    ),
  updateDraftZone: (
    exhibitionId: string,
    versionId: string,
    zoneId: string,
    patch: { displayName?: string; categoryTag?: string }
  ) =>
    v28Request<{ version: V28ExhibitionVersionDetail }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/zones/${encodeURIComponent(zoneId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    ),
  updateDraftBooth: (
    exhibitionId: string,
    versionId: string,
    boothId: string,
    patch: {
      positionX?: number;
      positionZ?: number;
      rotationY?: number;
      archetypeId?: V28ArchetypeId;
      companyId?: string;
      boothName?: string;
    }
  ) =>
    v28Request<{ version: V28ExhibitionVersionDetail }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/booths/${encodeURIComponent(boothId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    ),
  deleteDraftBooth: (
    exhibitionId: string,
    versionId: string,
    boothId: string,
    forceUnassign = false
  ) =>
    v28Request<{ version: V28ExhibitionVersionDetail }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/booths/${encodeURIComponent(boothId)}?forceUnassign=${forceUnassign ? 'true' : 'false'}`,
      {
        method: 'DELETE',
      }
    ),
  publishVersion: (exhibitionId: string, versionId: string) =>
    v28Request<{ version: V28ExhibitionVersionDetail }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/publish`,
      {
        method: 'POST',
      }
    ),
  rollbackVersion: (exhibitionId: string, targetVersionId: string) =>
    v28Request<{ version: V28ExhibitionVersionDetail }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/rollback`,
      {
        method: 'POST',
        body: JSON.stringify({ targetVersionId }),
      }
    ),

  // Phase 4.2: Categories & Allocation Planner
  listCategories: () => v28Request<{ categories: V28Category[] }>('/categories'),
  createCategory: (payload: { name: string; description?: string; color?: string }) =>
    v28Request<{ category: V28Category }>('/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  planCategoryZones: (payload: {
    targetBoothCount: number;
    allocations?: Array<{ categoryId: string; boothCount: number }>;
  }) =>
    v28Request<{ plan: V28CategoryAllocationPlan }>('/categories/plan', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Phase 5 + Phase 9 + Phase 3/4 Unified Website Discovery Import
  discoverWebsiteProducts: (payload: {
    companyId?: string;
    exhibitionId?: string;
    url: string;
    discoveryMode?: 'full' | 'target';
    targetCount?: number;
    maxPages?: number;
    checkpointToken?: string;
    autoDetectCompany?: boolean;
  }) =>
    v28Request<{
      siteUrl: string;
      entryPageType?: 'homepage' | 'category' | 'product_detail' | 'unknown';
      discoveryMode?: 'full' | 'target';
      discoveryStatus: V28WebsiteDiscoveryStatus;
      discoveryStats?: V28WebsiteDiscoveryStats;
      checkpoint?: V28WebsiteCheckpointInfo;
      pagesScanned: number;
      totalBytesRead?: number;
      detectedCompany?: {
        companyId: string | null;
        companyName: string;
        canonicalDomain: string;
        confidence: 'verified' | 'needs_confirmation';
        evidence: string;
        created: boolean;
        matchedBy: string;
      };
      companyMismatchWarning?: V28CompanyMismatchWarning | null;
      coverageReport?: {
        targetCount?: number;
        shortfall?: number;
        stopReason?:
          | 'TARGET_REACHED'
          | 'DISCOVERY_COMPLETE'
          | 'SOURCE_EXHAUSTED'
          | 'RESOURCE_LIMIT'
          | 'RATE_LIMITED'
          | 'ACCESS_BLOCKED'
          | 'NETWORK_ERROR';
        pagesScanned: number;
        maxPagesBudget?: number;
        productUrlsDiscovered: number;
        extractedValidCount: number;
        failedExtractionCount?: number;
        uniqueProductCount?: number;
        pendingPagesCount?: number;
        newCount: number;
        duplicateCount: number;
        inCrawlDuplicatesSkipped?: number;
        errorCount: number;
        totalBytesRead: number;
        stopReasons: string[];
        coverageStatus:
          | 'IMPORT_COMPLETED'
          | 'DISCOVERY_COMPLETE'
          | 'TARGET_REACHED'
          | 'PARTIAL'
          | 'BLOCKED'
          | 'FAILED'
          | 'EMPTY';
        fullCatalogVerified: boolean;
      };
      discoveredProducts: V28DiscoveredWebsiteProduct[];
      discoveredCategories?: V28DiscoveredCategorySummary[];
      note: string;
    }>('/imports/website', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  importProductFromUrl: (payload: {
    companyId?: string;
    exhibitionId?: string;
    boothId?: string;
    url: string;
    saveToCatalog?: boolean;
  }) =>
    v28Request<{
      draft: {
        name: string;
        sku?: string;
        price?: number;
        currency?: string;
        description?: string;
        images?: string[];
        videoUrl?: string;
        sourceUrl?: string;
        inStock?: boolean;
        warnings?: string[];
      };
      companyId?: string;
      product?: V28Product;
      saved: boolean;
      duplicateWarning?: { existingProductId: string; existingProductName: string } | null;
    }>('/imports/url', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAudioOverview: (limit = 50) =>
    v28Request<{ overview: V28AdminAudioOverview }>(`/audio/overview?limit=${limit}`),
  retryBoothAudio: (boothId: string, previewVersionId?: string | null) => {
    const pv = previewVersionId ?? (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('previewVersionId') : null);
    const qs = pv ? `?previewVersionId=${encodeURIComponent(pv)}` : '';
    return v28Request<V28BoothAudioPack>(`/booths/${encodeURIComponent(boothId)}/audio/retry${qs}`, {
      method: 'POST',
    });
  },
  getBoothAudio: (boothId: string, voice?: string, previewVersionId?: string | null) => {
    const params = new URLSearchParams();
    if (voice) params.set('voice', voice);
    const pv = previewVersionId ?? (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('previewVersionId') : null);
    if (pv) params.set('previewVersionId', pv);
    const qs = params.toString();
    return v28Request<V28BoothAudioPack>(
      `/booths/${encodeURIComponent(boothId)}/audio${qs ? `?${qs}` : ''}`
    );
  },
  getProductConsultation: (boothId: string, productId: string, signal?: AbortSignal, voice?: string, previewVersionId?: string | null) => {
    const params = new URLSearchParams();
    if (voice) params.set('voice', voice);
    const pv = previewVersionId ?? (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('previewVersionId') : null);
    if (pv) params.set('previewVersionId', pv);
    const qs = params.toString();
    return v28Request<V28ProductConsultationResponse>(
      `/booths/${encodeURIComponent(boothId)}/products/${encodeURIComponent(productId)}/consultation${qs ? `?${qs}` : ''}`,
      { signal }
    );
  },

  // Lip-Sync Video Generation (fal.ai MuseTalk / LatentSync)
  getLipSyncStatus: () => v28Request<V28LipSyncStatusResponse>('/admin/lipsync/status'),
  generateLipSyncVideos: (payload?: {
    boothId?: string;
    audioId?: string;
    limit?: number;
    forceRegenerate?: boolean;
  }) =>
    v28Request<{ job: V28LipSyncBatchJobState; status: V28LipSyncStatusResponse }>(
      '/admin/lipsync/generate',
      {
        method: 'POST',
        body: JSON.stringify(payload || {}),
      }
    ),

  // Phase 6: AI Chat & Voice Consultant
  getAiStatus: () => v28Request<V28AiStatusResponse>('/ai/status'),
  chatWithBoothNpc: (payload: {
    boothId: string;
    productId?: string;
    userId: string;
    message: string;
  }) =>
    v28Request<V28AiChatResponse>('/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  startVoiceSession: (payload: { boothId: string; userId: string }) =>
    v28Request<{ session: V28VoiceSessionInfo }>('/ai/voice/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  sendVoiceTurn: (sessionId: string, transcript: string) =>
    v28Request<V28AiChatResponse & { sessionId: string; remainingSec: number; pipelineMode: string }>(
      `/ai/voice/${encodeURIComponent(sessionId)}/turn`,
      {
        method: 'POST',
        body: JSON.stringify({ transcript }),
      }
    ),
  endVoiceSession: (sessionId: string) =>
    v28Request<{ ended: boolean; durationSec: number }>(
      `/ai/voice/${encodeURIComponent(sessionId)}/end`,
      { method: 'POST' }
    ),
  removeEmptyBooths: (
    exhibitionId: string,
    versionId: string,
    input: { mode: 'single' | 'zone' | 'all'; boothId?: string; zoneId?: string }
  ) =>
    v28Request<{
      version: V28ExhibitionVersionDetail;
      removedBoothIds: string[];
      removedCount: number;
      removedZoneCodes: string[];
      compacted: boolean;
      remainingBoothCount: number;
      remainingZoneCount: number;
    }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/empty-booths/remove`,
      { method: 'POST', body: JSON.stringify(input) }
    ),

  // Phase 6: Automatic Asset Lifecycle Progress & Retry
  getCompanyAssetProgress: (companyId: string) =>
    v28Request<{ progress: V28CompanyAssetProgressSnapshot }>(
      `/companies/${encodeURIComponent(companyId)}/asset-progress`
    ),
  retryFailedCompanyAssets: (
    companyId: string,
    payload?: { productIds?: string[]; assetTypes?: Array<'image' | 'audio_north' | 'audio_south'> }
  ) =>
    v28Request<{ retriedCount: number; progress: V28CompanyAssetProgressSnapshot }>(
      `/companies/${encodeURIComponent(companyId)}/asset-progress/retry`,
      {
        method: 'POST',
        body: JSON.stringify(payload || {}),
      }
    ),

  // Multi-Shop Phase 1: Admin Exhibitor Accounts & Exhibitor Portal
  listAdminExhibitors: () =>
    v28Request<{
      accounts: Array<{
        id: string;
        username: string;
        companyId: string;
        companyName?: string;
        boothId: string | null;
        boothName?: string | null;
        maxProducts: number;
        status: 'active' | 'disabled';
        createdAt: string;
        updatedAt: string;
      }>;
      booths: Array<{ id: string; name: string; companyId: string | null; companyName: string }>;
    }>('/admin/exhibitors'),

  createAdminExhibitor: (payload: {
    companyId?: string;
    companyName?: string;
    category?: string;
    boothId?: string | null;
    username: string;
    password: string;
    maxProducts?: number;
  }) =>
    v28Request<{ account: unknown }>('/admin/exhibitors', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAdminExhibitor: (
    id: string,
    payload: { status?: 'active' | 'disabled'; password?: string; boothId?: string | null; maxProducts?: number }
  ) =>
    v28Request<{ account: unknown }>(`/admin/exhibitors/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listAdminSubmissions: (status?: 'pending' | 'approved' | 'rejected') =>
    v28Request<{
      submissions: Array<{
        id: string;
        companyId: string;
        companyName?: string;
        boothId: string;
        boothName?: string;
        submittedBy: string;
        status: 'pending' | 'approved' | 'rejected';
        payload: {
          boothName?: string;
          tagline?: string;
          description?: string;
          color?: string;
          logoUrl?: string;
          slotProductIds?: Array<string | null>;
        };
        reviewerNote: string;
        createdAt: string;
        reviewedAt: string | null;
      }>;
    }>(`/admin/submissions${status ? `?status=${encodeURIComponent(status)}` : ''}`),

  reviewAdminSubmission: (id: string, decision: 'approved' | 'rejected', reviewerNote = '') =>
    v28Request<{ submission: unknown }>(`/admin/submissions/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, reviewerNote }),
    }),

  getExhibitorBooth: (companyId?: string) =>
    v28Request<{
      company: V28Company;
      booth: {
        id: string;
        name: string;
        tagline: string;
        description: string;
        color: string;
        logoUrl: string;
        contactEmail: string;
        contactUrl: string;
      } | null;
      slots: Array<{ slotId: string; productId: string }>;
      quota: { max: number; activeCount: number; remaining: number };
      submissions: Array<{
        id: string;
        status: 'pending' | 'approved' | 'rejected';
        reviewerNote: string;
        createdAt: string;
        reviewedAt: string | null;
      }>;
    }>(`/exhibitor/booth${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ''}`),

  submitExhibitorBooth: (payload: {
    companyId?: string;
    boothId?: string;
    boothName?: string;
    tagline?: string;
    description?: string;
    color?: string;
    logoUrl?: string;
    contactEmail?: string;
    contactUrl?: string;
    slotProductIds?: Array<string | null>;
    autoApply?: boolean;
  }) =>
    v28Request<{ submission: unknown; appliedImmediately?: boolean }>('/exhibitor/booth/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Phase 2: Live Backdrop Studio & Live Config
  getBoothLiveConfig: (boothId: string) =>
    v28Request<{
      liveConfig: {
        boothId: string;
        companyId: string | null;
        livePlatform: 'off' | 'facebook' | 'tiktok' | 'hls' | 'ai_247';
        liveUrl: string;
        liveStatus: 'off' | 'scheduled' | 'live';
        liveTitle: string;
        backdropConfig: {
          templateStyle: 'agri_green' | 'ocop_gold' | 'tech_blue';
          campaignTitle: string;
          shopName: string;
          scheduleText: string;
          hotline: string;
          websiteText: string;
          primaryColor: string;
          accentColor: string;
          promoTags: Array<{ label: string; price: string }>;
          showQr: boolean;
        };
        backdropImageUrl: string;
        updatedAt: string;
      };
    }>(`/booths/${encodeURIComponent(boothId)}/live-config`),

  updateBoothLiveConfig: (
    boothId: string,
    payload: {
      livePlatform?: 'off' | 'facebook' | 'tiktok' | 'hls' | 'ai_247';
      liveUrl?: string;
      liveStatus?: 'off' | 'scheduled' | 'live';
      liveTitle?: string;
      backdropConfig?: Record<string, unknown>;
    }
  ) =>
    v28Request<{ liveConfig: unknown }>(`/booths/${encodeURIComponent(boothId)}/live-config`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  renderBoothBackdrop: (boothId: string, backdropConfig?: Record<string, unknown>) =>
    v28Request<{ liveConfig: { backdropImageUrl: string }; rendered: { imageUrl: string; bytes: number } }>(
      `/booths/${encodeURIComponent(boothId)}/backdrop/render`,
      {
        method: 'POST',
        body: JSON.stringify(backdropConfig ? { backdropConfig } : {}),
      }
    ),

  uploadProductImage: (dataUrl: string, sourceLabel?: string) =>
    v28Request<{ imageUrl: string; filename?: string; bytes?: number; deduplicated?: boolean }>(
      '/product-images/upload',
      {
        method: 'POST',
        body: JSON.stringify({ dataUrl, sourceLabel }),
      }
    ),

  uploadBoothBackdrop: (boothId: string, dataUrl: string) =>
    v28Request<{ imageUrl: string; liveConfig: { backdropImageUrl: string } }>(
      `/booths/${encodeURIComponent(boothId)}/backdrop/upload`,
      {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      }
    ),

  resolveBoothFacebookLive: (boothId: string, url?: string) =>
    v28Request<{ hasUrl: boolean; liveUrl: string; coverUrl: string | null; proxyCoverUrl: string | null }>(
      `/booths/${encodeURIComponent(boothId)}/facebook-live/preview${url ? `?url=${encodeURIComponent(url)}` : ''}`
    ),

  // Phase 3: Booth Live Room & Comments
  getBoothLiveRoom: (boothId: string) =>
    v28Request<V28BoothLiveRoomData>(`/booths/${encodeURIComponent(boothId)}/live-room`),

  pulseBoothLiveRoom: (boothId: string, viewerId: string) =>
    v28Request<{ boothId: string; viewerCount: number; comments: V28BoothLiveComment[] }>(
      `/booths/${encodeURIComponent(boothId)}/live-room/pulse?viewerId=${encodeURIComponent(viewerId)}`
    ),

  resolveBoothTikTokLive: (boothId: string, url?: string) =>
    v28Request<{
      isLive: boolean;
      status: number;
      uniqueId: string | null;
      roomId: string | null;
      title: string;
      coverUrl: string | null;
      viewerCount: number;
      hlsUrl: string | null;
      proxyHlsUrl: string | null;
      reason?: string;
    }>(
      `/booths/${encodeURIComponent(boothId)}/tiktok-live/resolve${url ? `?url=${encodeURIComponent(url)}` : ''}`
    ),

  listBoothLiveComments: (boothId: string) =>
    v28Request<{ comments: V28BoothLiveComment[] }>(`/booths/${encodeURIComponent(boothId)}/live-comments`),

  postBoothLiveComment: (
    boothId: string,
    payload: { authorName: string; message: string; language?: string }
  ) =>
    v28Request<{ comment: V28BoothLiveComment }>(`/booths/${encodeURIComponent(boothId)}/live-comments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Phase 4: AI Live 24/24 Multilingual MC
  getBoothAiLiveLoop: (boothId: string, lang: AiLiveLanguage = 'vi-south') =>
    v28Request<{
      boothId: string;
      language: AiLiveLanguage;
      items: V28AiLiveLoopItem[];
    }>(`/booths/${encodeURIComponent(boothId)}/ai-live/loop?lang=${encodeURIComponent(lang)}`),

  getBoothAiLiveItemAudio: (boothId: string, productId: string, lang: AiLiveLanguage = 'vi-south') =>
    v28Request<{ audioUrl: string | null; scriptText?: string; cached: boolean }>(
      `/booths/${encodeURIComponent(boothId)}/ai-live/item?productId=${encodeURIComponent(productId)}&lang=${encodeURIComponent(lang)}`
    ),

  askBoothAiLiveMc: (
    boothId: string,
    payload: { visitorName: string; question: string; language?: AiLiveLanguage }
  ) =>
    v28Request<{
      answerText: string;
      detectedLanguage: AiLiveLanguage;
      audioUrl: string | null;
      commentId: string;
      matchedProductId: string | null;
    }>(`/booths/${encodeURIComponent(boothId)}/ai-live/ask`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Phase 5: Domain Onboarding & Pending Approval Queue
  scanDomainOnboarding: (payload: {
    domainUrl: string;
    companyName?: string;
    targetCount?: number;
    companyId?: string;
    boothId?: string;
  }) =>
    v28Request<{ request: V28DomainOnboardingRequest }>('/onboarding/scan', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listDomainOnboarding: (status?: 'pending_approval' | 'approved' | 'rejected') =>
    v28Request<{ requests: V28DomainOnboardingRequest[] }>(
      `/admin/onboarding${status ? `?status=${encodeURIComponent(status)}` : ''}`
    ),

  approveDomainOnboarding: (
    id: string,
    payload?: { assignBoothId?: string; reviewNote?: string }
  ) =>
    v28Request<{
      request: V28DomainOnboardingRequest;
      companyId: string;
      boothId: string | null;
      createdCount: number;
      skippedCount: number;
      placementStatus?: 'placed' | 'waiting_assets' | 'catalog_only';
    }>(`/admin/onboarding/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),

  rejectDomainOnboarding: (id: string, reviewNote: string) =>
    v28Request<{ request: V28DomainOnboardingRequest }>(
      `/admin/onboarding/${encodeURIComponent(id)}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({ reviewNote }),
      }
    ),

  // Phase A1: Video Loop Manager & AI Video Generator
  getBoothLiveVideos: (boothId: string) =>
    v28Request<{ videos: V28BoothLiveVideoItem[] }>(
      `/booths/${encodeURIComponent(boothId)}/live-videos`
    ),

  updateBoothLiveVideos: (boothId: string, videos: V28BoothLiveVideoItem[]) =>
    v28Request<{ videos: V28BoothLiveVideoItem[] }>(
      `/booths/${encodeURIComponent(boothId)}/live-videos`,
      {
        method: 'PUT',
        body: JSON.stringify({ videos }),
      }
    ),

  uploadBoothLiveVideo: (
    boothId: string,
    payload: { title: string; base64: string; aspectRatio?: '16:9' | '9:16' }
  ) =>
    v28Request<{ video: V28BoothLiveVideoItem; videos: V28BoothLiveVideoItem[] }>(
      `/booths/${encodeURIComponent(boothId)}/live-videos/upload`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  generateBoothAiVideo: (
    boothId: string,
    payload: {
      productId?: string;
      productName?: string;
      priceText?: string;
      description?: string;
      aspectRatio?: '16:9' | '9:16';
      customPrompt?: string;
    }
  ) =>
    v28Request<{ video: V28BoothLiveVideoItem; videos: V28BoothLiveVideoItem[] }>(
      `/booths/${encodeURIComponent(boothId)}/live-videos/generate`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getBoothMcAvatar: (boothId: string) =>
    v28Request<{ mcAvatarConfig: V28McAvatarConfig }>(
      `/booths/${encodeURIComponent(boothId)}/mc-avatar`
    ),

  updateBoothMcAvatar: (
    boothId: string,
    patch: Partial<
      Pick<V28McAvatarConfig, 'mode' | 'presetGender' | 'portraitUrl' | 'idleVideoUrl' | 'talkingVideoUrl'>
    >
  ) =>
    v28Request<{ mcAvatarConfig: V28McAvatarConfig }>(
      `/booths/${encodeURIComponent(boothId)}/mc-avatar`,
      {
        method: 'PUT',
        body: JSON.stringify(patch),
      }
    ),

  uploadBoothMcAvatarAsset: (
    boothId: string,
    payload: { slot: 'portrait' | 'idle' | 'talking'; base64: string; title?: string }
  ) =>
    v28Request<{ url: string; mcAvatarConfig: V28McAvatarConfig }>(
      `/booths/${encodeURIComponent(boothId)}/mc-avatar/upload`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
};

export interface V28McAvatarConfig {
  mode: '3d_npc' | 'human_avatar';
  presetGender?: 'female' | 'male' | 'custom';
  portraitUrl: string;
  idleVideoUrl: string;
  talkingVideoUrl: string;
  updatedAt: string;
}

export interface V28BoothLiveVideoItem {
  id: string;
  title: string;
  url: string;
  sourceType: 'url' | 'upload' | 'ai_generated';
  aspectRatio?: '16:9' | '9:16';
  productId?: string | null;
  createdAt: string;
}

export interface V28DomainOnboardingRequest {
  id: string;
  domainUrl: string;
  companyName: string;
  companyIntro: string;
  companyId: string | null;
  boothId: string | null;
  submittedBy: string;
  requestedProductsCount: number;
  extractedProducts: Array<{
    name: string;
    sku: string;
    price: number;
    currency: string;
    description: string;
    images: string[];
    sourceUrl: string;
  }>;
  status: 'pending_approval' | 'approved' | 'rejected';
  reviewNote: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export type AiLiveLanguage = 'vi-south' | 'vi-north' | 'en' | 'zh' | 'ko' | 'th';

export interface V28AiLiveLoopItem {
  itemKey: string;
  productId: string | null;
  productName: string;
  scriptText: string;
  language: AiLiveLanguage;
  audioUrl: string | null;
  cached: boolean;
}

export interface V28BoothLiveComment {
  id: string;
  boothId: string;
  authorName: string;
  message: string;
  replyText: string | null;
  language: string;
  createdAt: string;
}

export interface V28BoothLiveRoomData {
  booth: {
    id: string;
    name: string;
    tagline: string;
    description: string;
    category: string;
    color: string;
    logoUrl?: string;
    contactUrl?: string;
    contactEmail?: string;
    contactPhone?: string;
    companyId: string | null;
  };
  company: {
    id: string;
    name: string;
    logoUrl: string;
    contactUrl: string;
    contactEmail: string;
    contactPhone: string;
  } | null;
  liveConfig: {
    boothId: string;
    companyId: string | null;
    livePlatform: 'off' | 'facebook' | 'tiktok' | 'hls' | 'ai_247';
    liveUrl: string;
    liveStatus: 'off' | 'scheduled' | 'live';
    liveTitle: string;
    backdropConfig: {
      templateStyle: 'agri_green' | 'ocop_gold' | 'tech_blue';
      campaignTitle: string;
      shopName: string;
      scheduleText: string;
      hotline: string;
      websiteText: string;
      primaryColor: string;
      accentColor: string;
      promoTags: Array<{ label: string; price: string }>;
      showQr: boolean;
    };
    backdropImageUrl: string;
    liveVideos?: V28BoothLiveVideoItem[];
    mcAvatarConfig?: V28McAvatarConfig;
    updatedAt: string;
  } | null;
  products: V28Product[];
  comments: V28BoothLiveComment[];
}

export interface V28AssetProgressStatusBreakdown {
  pending: number;
  processing: number;
  retryWait: number;
  ready: number;
  failed: number;
  paused: number;
  cancelled: number;
  superseded: number;
}

export interface V28CompanyAssetProgressSnapshot {
  companyId: string;
  maxProducts: number;
  activeProducts: number;
  remainingQuota: number;
  unallocatedOverflowCount: number;
  overall: V28AssetProgressStatusBreakdown;
  byAssetType: Record<'image' | 'audio_north' | 'audio_south', V28AssetProgressStatusBreakdown>;
  productCounts: {
    totalActive: number;
    ready: number;
    processing: number;
    failed: number;
  };
  errors: Array<{
    jobId: string;
    productId: string;
    productName: string;
    assetType: 'image' | 'audio_north' | 'audio_south';
    status: 'failed' | 'paused';
    errorCode: string;
    errorMessage: string;
    attemptCount: number;
    maxAttempts: number;
    updatedAt: string;
  }>;
}

export interface V28Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  color: string;
  sortOrder: number;
}

export interface V28CategoryAllocationPlan {
  targetBoothCount: number;
  allocatedTotal: number;
  mismatch: number;
  warnings: string[];
  canPublish: boolean;
  zones: Array<{
    code: string;
    categoryId: string;
    categoryName: string;
    displayName: string;
    boothCount: number;
    color: string;
  }>;
}

export interface V28AudioClip {
  audioId: string;
  entityType: 'booth' | 'product' | 'faq' | 'company' | 'welcome';
  entityId: string;
  slotKey: string;
  contentHash: string;
  language: string;
  provider?: string;
  voiceId: string;
  modelId: string;
  durationSec: number;
  transcript: string;
  status: string;
  needsUpdate?: boolean;
  audioUrl: string;
  lipSyncVideoUrl?: string;
}

export interface V28LipSyncBatchJobState {
  jobId: string;
  status: 'idle' | 'running' | 'completed' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  total: number;
  completed: number;
  skipped: number;
  failed: number;
  currentAudioId: string | null;
  lastError: string | null;
}

export interface V28LipSyncStatusResponse {
  configured: boolean;
  provider: 'fal.ai';
  model: string;
  storageDir: string;
  sourceVideoFound: boolean;
  cachedCount: number;
  totalReadyAudioCount: number;
  recentCached?: Array<{ audioId: string; lipSyncVideoUrl: string; createdAt: string; sizeBytes: number }>;
  activeJob: V28LipSyncBatchJobState | null;
}

export interface V28BoothVoiceReadiness {
  ready: boolean;
  reason: 'consistent_ready' | 'missing_or_fallback' | 'stale_needs_update' | 'mixed_voice_signatures' | 'empty_booth';
  totalRequired: number;
  realReadyCount: number;
  dominantProvider: string | null;
  dominantModelId: string | null;
  dominantVoiceId: string | null;
  voiceSignature: string | null;
}

export interface V28BoothAudioPack {
  boothId: string;
  storageDriver: string;
  liveGeminiTtsEnabled: boolean;
  clips: V28AudioClip[];
  cacheHits: number;
  generatedCount: number;
  voiceReadiness?: V28BoothVoiceReadiness;
}

export interface V28AdminAudioOverview {
  totalAssets: number;
  readyCount: number;
  pendingCount: number;
  failedCount: number;
  liveGeminiTtsEnabled: boolean;
  providerLabel: string;
  storageDriver: string;
  metrics: { cacheHits: number; cacheMisses: number; generationFailures: number };
  recentAssets: V28AudioClip[];
}

export interface V28AiStatusResponse {
  provider: string;
  liveGeminiVerified: boolean;
  liveStatusNote: string;
  verifiedModelIds: Record<string, string>;
  voicePipelineMode: string;
  trialQuotas: {
    maxVoiceSessionSec: number;
    maxVoiceSessionsPerUserPerHour: number;
    maxConcurrentVoiceSessions: number;
  };
}

export interface V28AiChatResponse {
  reply: string;
  provider: string;
  modelId: string;
  liveGeminiVerified: boolean;
  groundedBoothId: string;
  groundedCompanyId: string;
  groundedProductId?: string;
  disclosure: string;
}

export interface V28ProductConsultationResponse {
  boothId: string;
  productId: string;
  slotId: string;
  product: {
    id: string;
    name: string;
    sku: string;
    price: number;
    currency: string;
    inStock: boolean;
    description: string;
    images: string[];
    sourceUrl: string;
  };
  script: string;
  audio: V28AudioAssetRecord | null;
  source: 'uploaded' | 'pre_generated' | 'pregenerated' | 'cached' | 'synthesized' | 'client_fallback';
  cacheHit: boolean;
  fallbackUsed: boolean;
  legacyFallbackEnabled?: boolean;
}

export interface V28VoiceSessionInfo {
  sessionId: string;
  boothId: string;
  pipelineMode: 'FALLBACK_STT_CHAT_TTS' | 'GEMINI_LIVE_API';
  liveGeminiVerified: boolean;
  maxDurationSec: number;
  remainingSessionsThisHour: number;
}

export type V28ArchetypeId =
  | 'signature_ring'
  | 'organic_flow'
  | 'grand_portal'
  | 'wave_pavilion'
  | 'gallery_arch'
  | 'dynamic_frame';

export interface V28ArchetypeSpec {
  id: V28ArchetypeId;
  theme: 'living' | 'design' | 'tech' | 'energy' | 'coffee' | 'robotics';
  label: string;
  glbPath: string;
  width: number;
  depth: number;
  height: number;
}

export interface V28RectBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface V28ExhibitionSummary {
  id: string;
  name: string;
  status: string;
  activeVersionId: string | null;
  activeVersionNumber: number | null;
  activeBoothCount: number;
  activeZoneCount: number;
  latestDraftVersionId: string | null;
  latestDraftVersionNumber: number | null;
  versions: Array<{
    id: string;
    versionNumber: number;
    status: 'draft' | 'published' | 'archived';
    targetBoothCount: number;
    createdAt: string;
    publishedAt: string | null;
  }>;
}

export interface V28ZoneRecord {
  id: string;
  versionId: string;
  code: string;
  categoryId?: string | null;
  displayName: string;
  categoryTag: string;
  bounds: V28RectBounds;
  sortOrder: number;
  boothCount: number;
}

export interface V28ClusterSpec {
  clusterId: string;
  clusterIndex: number;
  zoneCode: string;
  zoneName: string;
  categoryId: string | null;
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
  boothCount: number;
  variationSeed: number;
  centerpieceKind: 'medallion_oasis' | 'landscape_lounge' | 'interactive_corner' | 'cafe_rest';
}

export interface V28BoothPlacementView {
  versionId: string;
  boothId: string;
  boothName: string;
  tagline: string;
  description: string;
  category: string;
  color: string;
  logoUrl?: string;
  contactUrl?: string;
  contactEmail?: string;
  contactPhone?: string;
  companyId: string | null;
  companyName: string;
  zoneId: string;
  zoneCode: string;
  zoneName: string;
  zoneCategoryTag?: string;
  slotIndex: number;
  positionX: number;
  positionZ: number;
  rotationY: number;
  archetypeId: V28ArchetypeId;
  archetypeLabel: string;
  archetypeTheme: string;
  glbPath: string;
  footprintWidth: number;
  footprintDepth: number;
  approachPoint: { x: number; z: number };
  focusCameraPoint: { x: number; z: number };
  placementStatus: string;
  slots: Array<{ slotId: string; displayOrder?: number; product: V28Product | null }>;
  assignedSlotCount: number;
  totalProducts?: number;
  totalPages?: number;
  liveConfig?: {
    livePlatform: string;
    liveStatus: string;
    liveTitle: string;
    liveUrl: string;
    tiktokUrl?: string;
    facebookUrl?: string;
    zaloPhone?: string;
    backdropImageUrl: string;
    promoTags?: Array<{ label: string; price: string }>;
    mcAvatarConfig?: V28McAvatarConfig;
  } | null;
}

export type V28EnvironmentTheme =
  | 'indoor_hall'
  | 'nguyen_hue_street'
  | 'nha_trang_beach'
  | 'countryside_village'
  | 'hoi_an_old_town'
  | 'da_lat_highland'
  | 'mekong_floating_market';

export const V28_ENVIRONMENT_THEMES: ReadonlyArray<{
  id: V28EnvironmentTheme;
  label: string;
  icon: string;
  description: string;
}> = [
  {
    id: 'indoor_hall',
    label: 'Hội chợ trong nhà',
    icon: '🏛️',
    description: 'Mái vòm kính triển lãm tiêu chuẩn',
  },
  {
    id: 'nguyen_hue_street',
    label: 'Phố đi bộ Nguyễn Huệ',
    icon: '🌆',
    description: 'Ngoài trời buổi sáng, lát đá granite, hàng cây & tòa nhà đô thị',
  },
  {
    id: 'nha_trang_beach',
    label: 'Quảng trường biển Nha Trang',
    icon: '🏖️',
    description: 'Quảng trường nắng sáng, bãi cát, biển xanh & hàng dừa',
  },
  {
    id: 'countryside_village',
    label: 'Khuôn viên Làng quê / Nông thôn',
    icon: '🌾',
    description: 'Sân gạch đỏ, cổng làng mái ngói, lũy tre xanh & ao sen',
  },
  {
    id: 'hoi_an_old_town',
    label: 'Phố cổ Hội An',
    icon: '🏮',
    description: 'Nhà tường vàng mái ngói, đèn lồng nhiều màu & sông Hoài buổi sáng',
  },
  {
    id: 'da_lat_highland',
    label: 'Đồi thông Đà Lạt',
    icon: '🌲',
    description: 'Rừng thông cao nguyên, đồi cỏ xanh & thảm hoa rực rỡ buổi sáng',
  },
  {
    id: 'mekong_floating_market',
    label: 'Miền Tây Sông Nước',
    icon: '⛵',
    description: 'Bến sông miền Tây, thuyền ghe chở nông sản & dừa nước buổi sáng',
  },
];

export interface V28ExhibitionVersionDetail {
  exhibitionId: string;
  exhibitionName: string;
  versionId: string;
  versionNumber: number;
  status: 'draft' | 'published' | 'archived';
  environmentTheme?: V28EnvironmentTheme;
  targetBoothCount: number;
  ownerCompanyId?: string | null;
  ownerCompany?: {
    id: string;
    name: string;
    logoUrl: string;
    contactUrl: string;
    contactEmail: string;
  } | null;
  createdAt: string;
  publishedAt: string | null;
  hallWidth: number;
  hallDepth: number;
  hallBounds: V28RectBounds;
  walkableBounds: V28RectBounds;
  walkableRegions?: V28RectBounds[];
  centralAvenueBounds: V28RectBounds;
  welcomeAreaBounds: V28RectBounds;
  spawnPoint: { x: number; z: number; rotationY: number };
  directoryPoint: { x: number; z: number };
  cameraOverviewBounds: {
    centerX: number;
    centerZ: number;
    radius: number;
    recommendedHeight: number;
    recommendedDistance: number;
  };
  roofBounds: {
    hallWidth: number;
    hallDepth: number;
    bounds: V28RectBounds;
    eaveHeight: number;
    roofRise: number;
    ribSpacing: number;
    skylightRatio: number;
  };
  clusters?: V28ClusterSpec[];
  zones: V28ZoneRecord[];
  booths: V28BoothPlacementView[];
  validation: {
    valid: boolean;
    errors: string[];
    stats: {
      boothCount: number;
      zoneCount: number;
      overlapCount: number;
      outOfBoundsCount: number;
      blockedWalkwayCount: number;
      unreachableBoothCount: number;
      focusClipCount: number;
    };
  };
}

export type V28VisitorInteractionType = 'booth_focus' | 'product_inspect' | 'npc_consult';

export interface V28VisitorSessionResponse {
  visitorToken: string;
  expiresAt: string;
  resumed: boolean;
}

export interface V28VisitorJourneyResponse {
  exhibitionId: string;
  versionId: string;
  totalBooths: number;
  visitedCount: number;
  visitedBoothIds: string[];
  visits: Array<{
    boothId: string;
    interactionType: V28VisitorInteractionType;
    firstVisitedAt: string;
  }>;
}

export interface V28RecordBoothVisitResponse extends V28VisitorJourneyResponse {
  boothId: string;
  recorded: boolean;
  duplicate: boolean;
  firstVisitedAt: string;
}

export interface V28StartBoothEngagementResponse {
  engagementToken: string;
  boothId: string;
  versionId: string;
  expiresAt: string;
  minDwellFocusMs: number;
  minDwellInteractMs: number;
  alreadyVisited: boolean;
}

const VISITOR_TOKEN_STORAGE_KEY = 'v28_visitor_token';

export function getStoredVisitorToken(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(VISITOR_TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

function readStoredVisitorToken(): string | null {
  return getStoredVisitorToken();
}

function saveStoredVisitorToken(token: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(VISITOR_TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // ignore storage errors
  }
}

export const v28VisitorApi = {
  async ensureSession(): Promise<V28VisitorSessionResponse> {
    const existing = readStoredVisitorToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (existing) headers['X-Visitor-Token'] = existing;
    const res = await fetch(`${API_BASE_URL}/api/v28/visitor/session`, {
      method: 'POST',
      headers,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((body as { error?: string }).error || `Lỗi phiên khách tham quan (${res.status})`);
    }
    const data = body as V28VisitorSessionResponse;
    saveStoredVisitorToken(data.visitorToken);
    return data;
  },

  async getJourney(versionId: string): Promise<V28VisitorJourneyResponse> {
    let token = readStoredVisitorToken();
    if (!token) {
      const s = await v28VisitorApi.ensureSession();
      token = s.visitorToken;
    }
    const qs = versionId ? `?versionId=${encodeURIComponent(versionId)}` : '';
    let res = await fetch(`${API_BASE_URL}/api/v28/visitor/journey${qs}`, {
      headers: { 'X-Visitor-Token': token },
    });
    if (res.status === 401) {
      const s = await v28VisitorApi.ensureSession();
      token = s.visitorToken;
      res = await fetch(`${API_BASE_URL}/api/v28/visitor/journey${qs}`, {
        headers: { 'X-Visitor-Token': token },
      });
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((body as { error?: string }).error || `Không thể tải tiến độ tham quan (${res.status})`);
    }
    return body as V28VisitorJourneyResponse;
  },

  async startVisitEngagement(input: {
    versionId: string;
    boothId: string;
  }): Promise<V28StartBoothEngagementResponse> {
    let token = readStoredVisitorToken();
    if (!token) {
      const s = await v28VisitorApi.ensureSession();
      token = s.visitorToken;
    }
    const res = await fetch(`${API_BASE_URL}/api/v28/visitor/visits/engage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Visitor-Token': token,
      },
      body: JSON.stringify(input),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((body as { error?: string }).error || `Không thể khởi tạo phiên tương tác (${res.status})`);
    }
    return body as V28StartBoothEngagementResponse;
  },

  async recordVisit(input: {
    versionId: string;
    boothId: string;
    interactionType: V28VisitorInteractionType;
    engagementToken: string;
  }): Promise<V28RecordBoothVisitResponse> {
    let token = readStoredVisitorToken();
    if (!token) {
      const s = await v28VisitorApi.ensureSession();
      token = s.visitorToken;
    }
    const res = await fetch(`${API_BASE_URL}/api/v28/visitor/visits`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Visitor-Token': token,
      },
      body: JSON.stringify(input),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((body as { error?: string }).error || `Không thể ghi nhận lượt tham quan (${res.status})`);
    }
    return body as V28RecordBoothVisitResponse;
  },
};

export type V28RedemptionStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'FULFILLED';
export type V28RewardRiskLevel = 'low' | 'medium' | 'high';

export interface V28VisitorRedemptionSummary {
  id: string;
  redemptionCode: string;
  status: V28RedemptionStatus;
  recipientName: string;
  maskedContact: string;
  recordedUniqueBooths: number;
  requiredUniqueBooths: number;
  rejectionReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  fulfilledAt: string | null;
}

export interface V28VisitorRewardStatusResponse {
  exhibitionId: string;
  versionId: string;
  totalBooths: number;
  recordedUniqueBooths: number;
  requiredUniqueBooths: number;
  rewardTitle: string;
  rewardDescription: string;
  policyEnabled: boolean;
  eligibleToSubmit: boolean;
  redemption: V28VisitorRedemptionSummary | null;
}

export interface V28AdminRedemptionListItem {
  id: string;
  redemptionCode: string;
  exhibitionId: string;
  versionId: string;
  recipientName: string;
  contactPhone: string | null;
  contactEmail: string | null;
  recordedUniqueBooths: number;
  requiredUniqueBooths: number;
  status: V28RedemptionStatus;
  riskLevel: V28RewardRiskLevel;
  riskFlags: string[];
  reviewedBy: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  fulfilledBy: string | null;
  fulfilledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface V28AdminRedemptionDetail extends V28AdminRedemptionListItem {
  visitDurationSec: number;
  visits: Array<{
    boothId: string;
    boothNumber: number;
    zoneCode: string;
    interactionType: string;
    firstVisitedAt: string;
  }>;
  auditLogs: Array<{
    id: number;
    action: string;
    fromStatus: string | null;
    toStatus: string;
    actor: string;
    note: string;
    createdAt: string;
  }>;
}

export interface V28AdminRewardPolicyResponse {
  exhibitionId: string;
  versionId: string;
  totalActiveBooths: number;
  policy: {
    versionId: string;
    requiredUniqueBooths: number;
    rewardTitle: string;
    rewardDescription: string;
    enabled: boolean;
  };
  policyExceedsActiveBooths: boolean;
}

export const v28RewardApi = {
  async getVisitorRewardStatus(versionId: string): Promise<V28VisitorRewardStatusResponse> {
    let token = readStoredVisitorToken();
    if (!token) {
      const s = await v28VisitorApi.ensureSession();
      token = s.visitorToken;
    }
    const qs = versionId ? `?versionId=${encodeURIComponent(versionId)}` : '';
    const res = await fetch(`${API_BASE_URL}/api/v28/visitor/reward-status${qs}`, {
      headers: { 'X-Visitor-Token': token },
      cache: 'no-store',
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((body as { error?: string }).error || `Không thể kiểm tra điều kiện nhận quà (${res.status})`);
    }
    return body as V28VisitorRewardStatusResponse;
  },

  getAdminRewardPolicy: (versionId?: string) => {
    const qs = versionId ? `?versionId=${encodeURIComponent(versionId)}` : '';
    return v28Request<V28AdminRewardPolicyResponse>(`/admin/reward-policy${qs}`, {
      cache: 'no-store',
    });
  },

  updateAdminRewardPolicy: (input: {
    versionId?: string;
    requiredUniqueBooths: number;
    enabled?: boolean;
  }) =>
    v28Request<V28AdminRewardPolicyResponse>('/admin/reward-policy', {
      method: 'PUT',
      body: JSON.stringify(input),
    }),

  async submitRedemption(input: {
    versionId: string;
    recipientName: string;
    contactPhone?: string;
    contactEmail?: string;
    consentAccepted: boolean;
  }): Promise<V28VisitorRewardStatusResponse> {
    let token = readStoredVisitorToken();
    if (!token) {
      const s = await v28VisitorApi.ensureSession();
      token = s.visitorToken;
    }
    const res = await fetch(`${API_BASE_URL}/api/v28/visitor/redemptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Visitor-Token': token,
      },
      body: JSON.stringify(input),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((body as { error?: string }).error || `Không thể gửi yêu cầu nhận quà (${res.status})`);
    }
    return body as V28VisitorRewardStatusResponse;
  },

  listAdminRedemptions: (params?: { versionId?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.versionId) qs.set('versionId', params.versionId);
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return v28Request<{ redemptions: V28AdminRedemptionListItem[] }>(`/admin/redemptions${suffix}`);
  },

  getAdminRedemptionDetail: (id: string) =>
    v28Request<{ redemption: V28AdminRedemptionDetail }>(`/admin/redemptions/${encodeURIComponent(id)}`),

  reviewRedemption: (id: string, input: { decision: 'APPROVED' | 'REJECTED'; rejectionReason?: string }) =>
    v28Request<{ redemption: V28AdminRedemptionDetail }>(
      `/admin/redemptions/${encodeURIComponent(id)}/review`,
      { method: 'POST', body: JSON.stringify(input) }
    ),

  fulfillRedemption: (id: string, note?: string) =>
    v28Request<{ redemption: V28AdminRedemptionDetail }>(
      `/admin/redemptions/${encodeURIComponent(id)}/fulfill`,
      { method: 'POST', body: JSON.stringify({ note }) }
    ),

  setBoothVisibility: (exhibitionId: string, versionId: string, boothId: string, hidden: boolean) =>
    v28Request<{ version: V28ExhibitionVersionDetail; activeBoothCount: number }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/booths/${encodeURIComponent(boothId)}/visibility`,
      { method: 'PATCH', body: JSON.stringify({ hidden }) }
    ),

  removeEmptyBooths: (
    exhibitionId: string,
    versionId: string,
    input: { mode: 'single' | 'zone' | 'all'; boothId?: string; zoneId?: string }
  ) =>
    v28Request<{
      version: V28ExhibitionVersionDetail;
      removedBoothIds: string[];
      removedCount: number;
      removedZoneCodes: string[];
      compacted: boolean;
      remainingBoothCount: number;
      remainingZoneCount: number;
    }>(
      `/exhibitions/${encodeURIComponent(exhibitionId)}/versions/${encodeURIComponent(versionId)}/empty-booths/remove`,
      { method: 'POST', body: JSON.stringify(input) }
    ),

  // Phase 6: Automatic Asset Lifecycle Progress & Retry
  getCompanyAssetProgress: (companyId: string) =>
    v28Request<{ progress: V28CompanyAssetProgressSnapshot }>(
      `/companies/${encodeURIComponent(companyId)}/asset-progress`
    ),
  retryFailedCompanyAssets: (
    companyId: string,
    payload?: { productIds?: string[]; assetTypes?: Array<'image' | 'audio_north' | 'audio_south'> }
  ) =>
    v28Request<{ retriedCount: number; progress: V28CompanyAssetProgressSnapshot }>(
      `/companies/${encodeURIComponent(companyId)}/asset-progress/retry`,
      {
        method: 'POST',
        body: JSON.stringify(payload || {}),
      }
    ),

  // Multi-Shop Phase 1: Admin Exhibitor Accounts & Exhibitor Portal
  listAdminExhibitors: () =>
    v28Request<{
      accounts: Array<{
        id: string;
        username: string;
        companyId: string;
        companyName?: string;
        boothId: string | null;
        boothName?: string | null;
        maxProducts: number;
        status: 'active' | 'disabled';
        createdAt: string;
        updatedAt: string;
      }>;
      booths: Array<{ id: string; name: string; companyId: string | null; companyName: string }>;
    }>('/admin/exhibitors'),

  createAdminExhibitor: (payload: {
    companyId?: string;
    companyName?: string;
    category?: string;
    boothId?: string | null;
    username: string;
    password: string;
    maxProducts?: number;
  }) =>
    v28Request<{ account: unknown }>('/admin/exhibitors', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAdminExhibitor: (
    id: string,
    payload: { status?: 'active' | 'disabled'; password?: string; boothId?: string | null; maxProducts?: number }
  ) =>
    v28Request<{ account: unknown }>(`/admin/exhibitors/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listAdminSubmissions: (status?: 'pending' | 'approved' | 'rejected') =>
    v28Request<{
      submissions: Array<{
        id: string;
        companyId: string;
        companyName?: string;
        boothId: string;
        boothName?: string;
        submittedBy: string;
        status: 'pending' | 'approved' | 'rejected';
        payload: {
          boothName?: string;
          tagline?: string;
          description?: string;
          color?: string;
          logoUrl?: string;
          slotProductIds?: Array<string | null>;
        };
        reviewerNote: string;
        createdAt: string;
        reviewedAt: string | null;
      }>;
    }>(`/admin/submissions${status ? `?status=${encodeURIComponent(status)}` : ''}`),

  reviewAdminSubmission: (id: string, decision: 'approved' | 'rejected', reviewerNote = '') =>
    v28Request<{ submission: unknown }>(`/admin/submissions/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, reviewerNote }),
    }),

  getExhibitorBooth: (companyId?: string) =>
    v28Request<{
      company: V28Company;
      booth: {
        id: string;
        name: string;
        tagline: string;
        description: string;
        color: string;
        logoUrl: string;
        contactEmail: string;
        contactUrl: string;
      } | null;
      slots: Array<{ slotId: string; productId: string }>;
      quota: { max: number; activeCount: number; remaining: number };
      submissions: Array<{
        id: string;
        status: 'pending' | 'approved' | 'rejected';
        reviewerNote: string;
        createdAt: string;
        reviewedAt: string | null;
      }>;
    }>(`/exhibitor/booth${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ''}`),

  submitExhibitorBooth: (payload: {
    companyId?: string;
    boothId?: string;
    boothName?: string;
    tagline?: string;
    description?: string;
    color?: string;
    logoUrl?: string;
    contactEmail?: string;
    contactUrl?: string;
    slotProductIds?: Array<string | null>;
    autoApply?: boolean;
  }) =>
    v28Request<{ submission: unknown; appliedImmediately?: boolean }>('/exhibitor/booth/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Phase 2: Live Backdrop Studio & Live Config
  getBoothLiveConfig: (boothId: string) =>
    v28Request<{
      liveConfig: {
        boothId: string;
        companyId: string | null;
        livePlatform: 'off' | 'facebook' | 'tiktok' | 'hls' | 'ai_247';
        liveUrl: string;
        liveStatus: 'off' | 'scheduled' | 'live';
        liveTitle: string;
        backdropConfig: {
          templateStyle: 'agri_green' | 'ocop_gold' | 'tech_blue';
          campaignTitle: string;
          shopName: string;
          scheduleText: string;
          hotline: string;
          websiteText: string;
          primaryColor: string;
          accentColor: string;
          promoTags: Array<{ label: string; price: string }>;
          showQr: boolean;
        };
        backdropImageUrl: string;
        updatedAt: string;
      };
    }>(`/booths/${encodeURIComponent(boothId)}/live-config`),

  updateBoothLiveConfig: (
    boothId: string,
    payload: {
      livePlatform?: 'off' | 'facebook' | 'tiktok' | 'hls' | 'ai_247';
      liveUrl?: string;
      liveStatus?: 'off' | 'scheduled' | 'live';
      liveTitle?: string;
      backdropConfig?: Record<string, unknown>;
    }
  ) =>
    v28Request<{ liveConfig: unknown }>(`/booths/${encodeURIComponent(boothId)}/live-config`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  renderBoothBackdrop: (boothId: string, backdropConfig?: Record<string, unknown>) =>
    v28Request<{ liveConfig: { backdropImageUrl: string }; rendered: { imageUrl: string; bytes: number } }>(
      `/booths/${encodeURIComponent(boothId)}/backdrop/render`,
      {
        method: 'POST',
        body: JSON.stringify(backdropConfig ? { backdropConfig } : {}),
      }
    ),

  uploadProductImage: (dataUrl: string, sourceLabel?: string) =>
    v28Request<{ imageUrl: string; filename?: string; bytes?: number; deduplicated?: boolean }>(
      '/product-images/upload',
      {
        method: 'POST',
        body: JSON.stringify({ dataUrl, sourceLabel }),
      }
    ),

  uploadBoothBackdrop: (boothId: string, dataUrl: string) =>
    v28Request<{ imageUrl: string; liveConfig: { backdropImageUrl: string } }>(
      `/booths/${encodeURIComponent(boothId)}/backdrop/upload`,
      {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      }
    ),

  resolveBoothFacebookLive: (boothId: string, url?: string) =>
    v28Request<{ hasUrl: boolean; liveUrl: string; coverUrl: string | null; proxyCoverUrl: string | null }>(
      `/booths/${encodeURIComponent(boothId)}/facebook-live/preview${url ? `?url=${encodeURIComponent(url)}` : ''}`
    ),

  // Phase 3: Booth Live Room & Comments
  getBoothLiveRoom: (boothId: string) =>
    v28Request<V28BoothLiveRoomData>(`/booths/${encodeURIComponent(boothId)}/live-room`),

  pulseBoothLiveRoom: (boothId: string, viewerId: string) =>
    v28Request<{ boothId: string; viewerCount: number; comments: V28BoothLiveComment[] }>(
      `/booths/${encodeURIComponent(boothId)}/live-room/pulse?viewerId=${encodeURIComponent(viewerId)}`
    ),

  resolveBoothTikTokLive: (boothId: string, url?: string) =>
    v28Request<{
      isLive: boolean;
      status: number;
      uniqueId: string | null;
      roomId: string | null;
      title: string;
      coverUrl: string | null;
      viewerCount: number;
      hlsUrl: string | null;
      proxyHlsUrl: string | null;
      reason?: string;
    }>(
      `/booths/${encodeURIComponent(boothId)}/tiktok-live/resolve${url ? `?url=${encodeURIComponent(url)}` : ''}`
    ),

  listBoothLiveComments: (boothId: string) =>
    v28Request<{ comments: V28BoothLiveComment[] }>(`/booths/${encodeURIComponent(boothId)}/live-comments`),

  postBoothLiveComment: (
    boothId: string,
    payload: { authorName: string; message: string; language?: string }
  ) =>
    v28Request<{ comment: V28BoothLiveComment }>(`/booths/${encodeURIComponent(boothId)}/live-comments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Phase 4: AI Live 24/24 Multilingual MC
  getBoothAiLiveLoop: (boothId: string, lang: AiLiveLanguage = 'vi-south') =>
    v28Request<{
      boothId: string;
      language: AiLiveLanguage;
      items: V28AiLiveLoopItem[];
    }>(`/booths/${encodeURIComponent(boothId)}/ai-live/loop?lang=${encodeURIComponent(lang)}`),

  getBoothAiLiveItemAudio: (boothId: string, productId: string, lang: AiLiveLanguage = 'vi-south') =>
    v28Request<{ audioUrl: string | null; scriptText?: string; cached: boolean }>(
      `/booths/${encodeURIComponent(boothId)}/ai-live/item?productId=${encodeURIComponent(productId)}&lang=${encodeURIComponent(lang)}`
    ),

  askBoothAiLiveMc: (
    boothId: string,
    payload: { visitorName: string; question: string; language?: AiLiveLanguage }
  ) =>
    v28Request<{
      answerText: string;
      detectedLanguage: AiLiveLanguage;
      audioUrl: string | null;
      commentId: string;
      matchedProductId: string | null;
    }>(`/booths/${encodeURIComponent(boothId)}/ai-live/ask`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export interface V28AssetProgressStatusBreakdown {
  pending: number;
  processing: number;
  retryWait: number;
  ready: number;
  failed: number;
  paused: number;
  cancelled: number;
  superseded: number;
}

export interface V28CompanyAssetProgressSnapshot {
  companyId: string;
  maxProducts: number;
  activeProducts: number;
  remainingQuota: number;
  unallocatedOverflowCount: number;
  overall: V28AssetProgressStatusBreakdown;
  byAssetType: Record<'image' | 'audio_north' | 'audio_south', V28AssetProgressStatusBreakdown>;
  productCounts: {
    totalActive: number;
    ready: number;
    processing: number;
    failed: number;
  };
  errors: Array<{
    jobId: string;
    productId: string;
    productName: string;
    assetType: 'image' | 'audio_north' | 'audio_south';
    status: 'failed' | 'paused';
    errorCode: string;
    errorMessage: string;
    attemptCount: number;
    maxAttempts: number;
    updatedAt: string;
  }>;
}


// ============================================================================
// PHASE 1 — HYBRID MULTI-PROVIDER TTS & ADMIN AUDIO MANAGEMENT API CLIENT
// ============================================================================

export type V28TtsProviderId = 'gemini' | 'vbee' | 'edge' | 'fpt' | 'local-fallback';
export type V28AudioSourceType = 'uploaded' | 'pre_generated' | 'cached';
export type V28AudioBusinessStatus = 'missing' | 'generating' | 'ready' | 'needs_update' | 'failed';
export type V28AudioMode = 'AUTO' | 'AI_GENERATED' | 'RECORDED';

export interface V28VoiceApprovalRecord {
  approvalId: string;
  configSignature: string;
  provider: V28TtsProviderId;
  modelId: string;
  voiceId: string;
  speed: number;
  style: string;
  sampleAudioId: string;
  sampleAudioUrl: string;
  sampleTranscript: string;
  status: 'previewed' | 'approved' | 'revoked';
  approvedBy: string;
  approvedAt: string;
  createdAt: string;
}

export interface V28TtsVoiceOption {
  id: string;
  label: string;
  provider: V28TtsProviderId;
  language: string;
  gender: 'female' | 'male';
  region?: 'north' | 'south' | 'central' | 'neutral';
  description: string;
  recommended?: boolean;
}

export type V28TtsProviderHealthState =
  | 'unconfigured'
  | 'configured_unverified'
  | 'ready_verified'
  | 'permission_denied'
  | 'quota_exhausted'
  | 'cooldown_locked'
  | 'unavailable'
  | 'disabled';

export interface V28TtsProviderStatus {
  id: V28TtsProviderId;
  displayName: string;
  enabled: boolean;
  configured: boolean;
  available: boolean;
  healthState?: V28TtsProviderHealthState;
  healthLabel?: string;
  cooldownRemainingSec?: number;
  lastError?: string;
  lastCheckedAt?: string;
  defaultModel: string;
  defaultVoice: string;
  audioFormat: 'wav' | 'mp3';
  priorityRank: number;
  paidApi: boolean;
  notes: string;
  reason?: string;
  voices: V28TtsVoiceOption[];
}

export interface V28AdminAudioItem {
  entityType: 'product' | 'booth' | 'welcome';
  entityId: string;
  slotKey: string;
  entityName: string;
  imageUrl: string;
  subtitle: string;
  audioMode: V28AudioMode;
  preferredProvider: string;
  configuredModelId: string;
  configuredVoiceId: string;
  configuredSpeed: number;
  configuredStyle: string;
  defaultTranscript: string;
  transcript: string;
  status: V28AudioBusinessStatus;
  sourceType: V28AudioSourceType | null;
  provider: string | null;
  modelId: string | null;
  voiceId: string | null;
  mimeType: string | null;
  durationSec: number;
  needsUpdate: boolean;
  originalFilename: string;
  errorMessage: string;
  audioId: string | null;
  audioUrl: string | null;
  updatedAt: string | null;
}

export interface V28AudioBatchEstimate {
  totalTargets: number;
  skippedAlreadyReady: number;
  skippedManualUploaded: number;
  totalCharacters: number;
  estimatedDurationSec: number;
  estimatedCostNote: string;
  concurrency: number;
  voiceApproved: boolean;
  approvedConfigSignature: string | null;
  targets: Array<{
    entityType: 'product' | 'booth' | 'welcome';
    entityId: string;
    slotKey: string;
    label: string;
    chars: number;
    reason: 'missing' | 'needs_update' | 'failed';
  }>;
}

export interface V28AudioBatchJobStatus {
  jobId: string;
  status: 'queued' | 'running' | 'paused' | 'completed' | 'cancelled' | 'failed';
  totalItems: number;
  completedItems: number;
  succeededItems: number;
  failedItems: number;
  skippedItems: number;
  concurrency: number;
  providerOverride: string;
  voiceId: string;
  logicalVoiceId?: string;
  approvalId: string;
  pauseReason: string;
  createdBy: string;
  errors: Array<{ entityType: string; entityId: string; label: string; error: string }>;
  pendingItems?: Array<{ entityType: string; entityId: string; slotKey: string; label: string; logicalVoiceId?: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface V28HybridAudioAsset {
  audioId: string;
  entityType: string;
  entityId: string;
  slotKey: string;
  provider: string;
  sourceType: V28AudioSourceType;
  modelId: string;
  voiceId: string;
  mimeType: string;
  durationSec: number;
  transcript: string;
  needsUpdate: boolean;
  status: string;
  audioUrl: string;
}

export type V28AudioAssetRecord = V28HybridAudioAsset;

export type V28NeutralVoiceProfileId = 'female_standard' | 'male_standard' | 'female_warm';

export interface V28NeutralVoiceProfile {
  id: V28NeutralVoiceProfileId;
  label: string;
  gender: 'female' | 'male';
  description: string;
  recommended?: boolean;
}

export const v28AudioApi = {
  getProviders: () =>
    v28Request<{
      priority: V28TtsProviderId[];
      providers: V28TtsProviderStatus[];
      voices: V28TtsVoiceOption[];
      voiceProfiles?: V28NeutralVoiceProfile[];
      legacyFallbackEnabled: boolean;
      storageDriver: string;
    }>('/tts/providers'),

  getOverview: (limit = 30) =>
    v28Request<{
      overview: {
        totalAssets: number;
        readyCount: number;
        realReadyCount?: number;
        boothReadyCount?: number;
        productReadyCount?: number;
        sharedCompanyReadyCount?: number;
        legacyChimeCount?: number;
        pendingCount: number;
        failedCount: number;
        currentFailedEntities?: number;
        historicalFailedRows?: number;
        needsUpdateCount: number;
        uploadedCount: number;
        scope?: {
          companyId?: string;
          exhibitionTitle?: string;
          occupiedBoothCount: number;
          totalBoothSlots: number;
          activeProductCount: number;
        };
        providerLabel: string;
        storageDriver: string;
        providers: V28TtsProviderStatus[];
        metrics: {
          cacheHits: number;
          cacheMisses: number;
          generationFailures: number;
          inFlightDeduplicated: number;
          uploadedHits: number;
          pregeneratedHits: number;
        };
      };
    }>(`/audio/overview?limit=${limit}`),

  resolveAudioFirst: (params: {
    entityType: 'product' | 'booth' | 'welcome' | 'faq';
    entityId: string;
    slotKey?: string;
    voice?: string;
  }) => {
    const qs = new URLSearchParams({
      entityType: params.entityType,
      entityId: params.entityId,
    });
    if (params.slotKey) qs.set('slotKey', params.slotKey);
    if (params.voice) qs.set('voice', params.voice);
    return v28Request<{
      found: boolean;
      source: 'uploaded' | 'pre_generated' | 'cached' | null;
      asset: V28HybridAudioAsset | null;
    }>(`/audio/resolve?${qs.toString()}`);
  },

  synthesizeRealtime: (
    payload: {
      text: string;
      entityType?: 'product' | 'booth' | 'welcome' | 'faq';
      entityId?: string;
      slotKey?: string;
      voiceId?: string;
      speed?: number;
    },
    signal?: AbortSignal
  ) =>
    v28Request<{
      asset: V28HybridAudioAsset;
      source: 'uploaded' | 'pre_generated' | 'cached' | 'synthesized';
      cacheHit: boolean;
      fallbackUsed: boolean;
    }>('/tts/synthesize', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  checkProviderConnection: (provider: V28TtsProviderId, runLiveSynthesis = false) =>
    v28Request<{
      provider: V28TtsProviderId;
      ok: boolean;
      mode: 'config_only' | 'live_synthesis';
      status: V28TtsProviderStatus;
      message: string;
    }>('/admin/audio/providers/check', {
      method: 'POST',
      body: JSON.stringify({ provider, runLiveSynthesis }),
    }),

  listAdminItems: (params?: {
    entityType?: 'product' | 'booth' | 'welcome' | 'all';
    companyId?: string;
    status?: V28AudioBusinessStatus | 'all';
    q?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.entityType) qs.set('entityType', params.entityType);
    if (params?.companyId) qs.set('companyId', params.companyId);
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.q) qs.set('q', params.q);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    return v28Request<{
      items: V28AdminAudioItem[];
      total: number;
      page: number;
      totalPages: number;
      summary: Record<V28AudioBusinessStatus, number>;
      scopedCompanyId?: string | null;
      scopedCompanyName?: string | null;
    }>(`/admin/audio/items?${qs.toString()}`);
  },

  generateAdminAudio: (payload: {
    entityType: 'product' | 'booth' | 'welcome';
    entityId: string;
    slotKey?: string;
    transcript: string;
    voiceId?: string;
    preferredProvider?: V28TtsProviderId;
    speed?: number;
  }) =>
    v28Request<{ asset: V28HybridAudioAsset; fallbackUsed: boolean }>('/admin/audio/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  uploadAdminAudio: (payload: {
    entityType: 'product' | 'booth' | 'welcome';
    entityId: string;
    slotKey?: string;
    transcript?: string;
    filename: string;
    mimeType: string;
    fileBase64: string;
  }) =>
    v28Request<{ asset: V28HybridAudioAsset }>('/admin/audio/upload', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  confirmUploadedAudio: (audioId: string) =>
    v28Request<{ asset: V28HybridAudioAsset }>(`/admin/audio/${encodeURIComponent(audioId)}/confirm`, {
      method: 'POST',
    }),

  deleteAdminAudio: (audioId: string) =>
    v28Request<{ deleted: boolean; blobDeleted: boolean }>(`/admin/audio/${encodeURIComponent(audioId)}`, {
      method: 'DELETE',
    }),

  setEntityMode: (payload: {
    entityType: 'product' | 'booth' | 'welcome';
    entityId: string;
    audioMode: V28AudioMode;
    preferredProvider?: string;
    modelId?: string;
    voiceId?: string;
    speed?: number;
    style?: string;
    customTranscript?: string;
  }) =>
    v28Request<{ config: { entityId: string; audioMode: V28AudioMode } }>('/admin/audio/mode', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  bulkSetEntityMode: (payload: {
    entityType: 'product' | 'booth' | 'welcome';
    entityIds: string[];
    audioMode: V28AudioMode;
    preferredProvider?: string;
    modelId?: string;
    voiceId?: string;
    speed?: number;
    style?: string;
  }) =>
    v28Request<{ updatedCount: number }>('/admin/audio/mode/bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listVoiceApprovals: () =>
    v28Request<{ approvals: V28VoiceApprovalRecord[] }>('/admin/audio/voice/approvals'),

  previewVoice: (payload: {
    provider?: V28TtsProviderId;
    modelId?: string;
    voiceId?: string;
    voiceProfile?: V28NeutralVoiceProfileId;
    speed?: number;
    style?: string;
    productId?: string;
    transcript?: string;
  }) =>
    v28Request<{
      preview: V28VoiceApprovalRecord;
      voiceProfile?: V28NeutralVoiceProfileId;
      limitations?: string[];
      durationSec: number;
      mimeType: string;
      cacheHit: boolean;
    }>('/admin/audio/voice/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  approveVoice: (configSignature: string) =>
    v28Request<{ approval: V28VoiceApprovalRecord }>('/admin/audio/voice/approve', {
      method: 'POST',
      body: JSON.stringify({ configSignature }),
    }),

  estimateBatch: (payload: {
    entityType?: 'product' | 'booth' | 'welcome' | 'all';
    entityIds?: string[];
    includeNeedsUpdate?: boolean;
    onlyMissing?: boolean;
    limit?: number;
    providerOverride?: V28TtsProviderId;
    modelId?: string;
    voiceId?: string;
    speed?: number;
    style?: string;
  }) =>
    v28Request<{ estimate: V28AudioBatchEstimate }>('/admin/audio/batch/estimate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  startBatch: (payload: {
    confirmed: boolean;
    entityType?: 'product' | 'booth' | 'welcome' | 'all';
    entityIds?: string[];
    includeNeedsUpdate?: boolean;
    onlyMissing?: boolean;
    configSignature?: string;
    approvalId?: string;
    providerOverride?: V28TtsProviderId;
    modelId?: string;
    voiceId?: string;
    speed?: number;
    style?: string;
    concurrency?: number;
    limit?: number;
  }) =>
    v28Request<{ job: V28AudioBatchJobStatus }>('/admin/audio/batch/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listBatchJobs: (limit = 10) =>
    v28Request<{ jobs: V28AudioBatchJobStatus[] }>(`/admin/audio/batch?limit=${limit}`),

  getBatchJob: (jobId: string) =>
    v28Request<{ job: V28AudioBatchJobStatus }>(`/admin/audio/batch/${encodeURIComponent(jobId)}`),

  resumeBatchJob: (jobId: string, limit?: number) =>
    v28Request<{ job: V28AudioBatchJobStatus }>(`/admin/audio/batch/${encodeURIComponent(jobId)}/resume`, {
      method: 'POST',
      body: JSON.stringify(limit ? { limit } : {}),
    }),

  pauseBatchJob: (jobId: string) =>
    v28Request<{ job: V28AudioBatchJobStatus }>(`/admin/audio/batch/${encodeURIComponent(jobId)}/pause`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  cancelBatchJob: (jobId: string) =>
    v28Request<{ job: V28AudioBatchJobStatus }>(`/admin/audio/batch/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST',
    }),
};
