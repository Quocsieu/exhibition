import { API_BASE_URL } from '../../config/apiConfig';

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

export async function v28Request<T>(path: string, init?: RequestInit): Promise<T> {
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

export type V28AudioSourceType = 'uploaded' | 'pre_generated' | 'cached';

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

export const VISITOR_TOKEN_STORAGE_KEY = 'v28_visitor_token';

