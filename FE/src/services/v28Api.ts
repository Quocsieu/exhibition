import { API_BASE_URL } from '../config/apiConfig';
import {
  v28Request,
  AiLiveLanguage,
  ExcelPreviewResponse,
  ImportJobReport,
  V28AdminAudioOverview,
  V28AiChatResponse,
  V28AiLiveLoopItem,
  V28AiStatusResponse,
  V28ArchetypeId,
  V28ArchetypeSpec,
  V28BoothAudioPack,
  V28BoothLiveComment,
  V28BoothLiveRoomData,
  V28BoothLiveVideoItem,
  V28BoothSummary,
  V28Category,
  V28CategoryAllocationPlan,
  V28Company,
  V28CompanyAssetProgressSnapshot,
  V28CompanyMismatchWarning,
  V28DiscoveredCategorySummary,
  V28DiscoveredWebsiteProduct,
  V28DomainOnboardingRequest,
  V28EnvironmentTheme,
  V28ExhibitionSummary,
  V28ExhibitionVersionDetail,
  V28LipSyncBatchJobState,
  V28LipSyncStatusResponse,
  V28McAvatarConfig,
  V28OwnerCompanyState,
  V28Product,
  V28ProductConsultationResponse,
  V28ProductPriceStatus,
  V28VoiceSessionInfo,
  V28WebsiteCheckpointInfo,
  V28WebsiteDiscoveryStats,
  V28WebsiteDiscoveryStatus,
  V28ZonePlanItem,
} from './v28/apiTypes';
import {
  V28AudioBatchJobStatus,
} from './v28/audioApi';

export * from './v28/apiTypes';
export * from './v28/visitorAndRewardApi';
export * from './v28/audioApi';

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
    locale?: 'vi' | 'en' | 'zh';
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
