import type express from 'express';
import type { Request, Response, Router } from 'express';
import { z } from 'zod';
import type { V28CatalogDatabase } from '../../database/v28Database.js';
import type { V28ExcelImportService } from '../../services/v28ExcelImportService.js';
import type { V28ExhibitionService, ExhibitionVersionDetail } from '../../services/v28/exhibitionService.js';
import type { V28CategoryService } from '../../services/v28/categoryService.js';
import type { V28AudioCacheService } from '../../services/v28/audioCacheService.js';
import type { V28LipSyncVideoService } from '../../services/v28/lipSyncVideoService.js';
import type { V28VoiceApprovalService } from '../../services/v28/audio/voiceApprovalService.js';
import type { V28AudioBatchManager } from '../../services/v28/audio/audioBatchManager.js';
import type { V28SupertonicTtsService } from '../../services/v28/supertonicTtsService.js';
import type { V28AiConsultantService } from '../../services/v28/aiConsultantService.js';
import type { V28VisitorJourneyService } from '../../services/v28/visitorJourneyService.js';
import type { V28RewardRedemptionService } from '../../services/v28/rewardRedemptionService.js';
import type { V28ProductAssetLifecycleService } from '../../services/v28ProductAssetLifecycleService.js';
import type { V28AssetLifecycleCoordinator } from '../../services/v28AssetLifecycleCoordinator.js';
import type { V28PublishReadinessService } from '../../services/v28PublishReadinessService.js';
import type { V28AiLiveMcService } from '../../services/v28AiLiveMcService.js';
import type { V28DomainOnboardingService } from '../../services/v28DomainOnboardingService.js';
import type { V28LiveVideoService } from '../../services/v28LiveVideoService.js';
import type { V28ProductImageService } from '../../services/v28ProductImageService.js';
import { ExcelDuplicateStrategySchema } from '../../schemas/v28Schemas.js';

export interface PublishedWorldCacheEntry {
  versionId: string;
  jsonBody: string;
  gzipBody: Buffer;
  etag: string;
  builtAt: number;
}

export interface V28RouteContext {
  router: Router;
  v28Db: V28CatalogDatabase;
  excelService: V28ExcelImportService;
  exhibitionService: V28ExhibitionService;
  onLayoutPublished?: (version: ExhibitionVersionDetail) => void;
  audioCacheService: V28AudioCacheService;
  aiConsultantService: V28AiConsultantService;
  visitorJourneyService: V28VisitorJourneyService;
  productImageService: V28ProductImageService;
  supertonicTtsService: V28SupertonicTtsService;
  categoryService: V28CategoryService;
  rewardRedemptionService: V28RewardRedemptionService;
  voiceApprovalService: V28VoiceApprovalService;
  audioBatchManager: V28AudioBatchManager;
  assetLifecycleService: V28ProductAssetLifecycleService;
  assetCoordinator: V28AssetLifecycleCoordinator;
  publishReadinessService: V28PublishReadinessService;
  aiLiveMcService: V28AiLiveMcService;
  domainOnboardingService: V28DomainOnboardingService;
  liveVideoService: V28LiveVideoService;
  lipSyncVideoService: V28LipSyncVideoService;
  excelUploadJsonParser: ReturnType<typeof express.json>;
  adminAudioUploadJsonParser: ReturnType<typeof express.json>;
  liveVideoUploadJsonParser: ReturnType<typeof express.json>;
  getPublishedWorldCache: () => PublishedWorldCacheEntry | null;
  setPublishedWorldCache: (entry: PublishedWorldCacheEntry | null) => void;
  invalidatePublishedWorldCache: () => void;
  checkTtsSynthRateLimit: (actorKey: string, maxPerMin: number) => boolean;
  mirrorMissingProductImagesInBackground: () => Promise<{ scanned: number; mirrored: number; failed: number }>;
  resolveExhibitionWorldForAudioRequest: (req: Request, res: Response) => ExhibitionVersionDetail | null;
  resolveActiveOwnerCompany: () => { companyId?: string; companyName?: string };
}

export function sanitizePlainText(raw: string, maxLen = 2000): string {
  return String(raw || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/javascript:/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

const URL_IMPORT_RATE_WINDOW_MS = 60_000;
export const URL_IMPORT_MAX_PER_WINDOW = 15;
const urlImportHistory = new Map<string, number[]>();

export function checkUrlImportRateLimit(actorKey: string): boolean {
  const now = Date.now();
  const recent = (urlImportHistory.get(actorKey) || []).filter((ts) => now - ts < URL_IMPORT_RATE_WINDOW_MS);
  if (recent.length >= URL_IMPORT_MAX_PER_WINDOW) {
    urlImportHistory.set(actorKey, recent);
    return false;
  }
  recent.push(now);
  urlImportHistory.set(actorKey, recent);
  return true;
}

export function getParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] || '' : value || '';
}

export function getHttpStatus(err: unknown, fallback = 400): number {
  const code = (err as { statusCode?: number } | null)?.statusCode;
  return typeof code === 'number' && code >= 400 && code < 600 ? code : fallback;
}

export const ExcelPreviewBodySchema = z.object({
  companyId: z.string().trim().min(1, 'Bắt buộc chọn doanh nghiệp'),
  filename: z.string().trim().min(1).max(200).default('import.xlsx'),
  fileBase64: z.string().min(1, 'Thiếu dữ liệu tệp Excel'),
});

export const ExcelCommitBodySchema = z.object({
  previewToken: z.string().min(10, 'Thiếu previewToken'),
  duplicateStrategy: ExcelDuplicateStrategySchema.default('skip'),
});

export const AssignBoothSlotBodySchema = z.object({
  productId: z.string().trim().min(1, 'Thiếu productId'),
});
