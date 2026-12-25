import express, { Router, type Request, type Response } from 'express';
import { isRequestAuthenticatedAdmin } from '../middleware/adminAuth.js';
import type { V28CatalogDatabase } from '../database/v28Database.js';
import {
  V28ProductAssetLifecycleService,
  isAutoAssetWorkerEnabled,
} from '../services/v28ProductAssetLifecycleService.js';
import { V28ImageAssetWorker } from '../services/v28ImageAssetWorker.js';
import { V28DualVoiceAudioWorker } from '../services/v28DualVoiceAudioWorker.js';
import { V28AssetLifecycleCoordinator } from '../services/v28AssetLifecycleCoordinator.js';
import { V28PublishReadinessService } from '../services/v28PublishReadinessService.js';
import { V28ExcelImportService } from '../services/v28ExcelImportService.js';
import { V28AiLiveMcService } from '../services/v28AiLiveMcService.js';
import { V28DomainOnboardingService } from '../services/v28DomainOnboardingService.js';
import { V28LiveVideoService } from '../services/v28LiveVideoService.js';
import { V28ExhibitionService, type ExhibitionVersionDetail } from '../services/v28/exhibitionService.js';
import { V28CategoryService } from '../services/v28/categoryService.js';
import { V28OrderService } from '../services/v28/orderService.js';
import { registerV28OrderRoutes } from './v28OrderRoutes.js';
import { V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { V28LipSyncVideoService } from '../services/v28/lipSyncVideoService.js';
import { V28VoiceApprovalService } from '../services/v28/audio/voiceApprovalService.js';
import { V28AudioBatchManager } from '../services/v28/audio/audioBatchManager.js';
import { V28SupertonicTtsService } from '../services/v28/supertonicTtsService.js';
import { V28AiConsultantService } from '../services/v28/aiConsultantService.js';
import { V28VisitorJourneyService } from '../services/v28/visitorJourneyService.js';
import { V28RewardRedemptionService } from '../services/v28/rewardRedemptionService.js';
import { V28ProductImageService } from '../services/v28ProductImageService.js';
import { type PublishedWorldCacheEntry, type V28RouteContext } from './v28/context.js';
import { registerV28CatalogRoutes } from './v28/catalogRoutes.js';
import { registerV28ExhibitionRoutes } from './v28/exhibitionRoutes.js';
import { registerV28AudioTtsRoutes } from './v28/audioTtsRoutes.js';
import { registerV28AiVisitorRoutes } from './v28/aiVisitorRoutes.js';
import { registerV28ExhibitorLiveRoutes } from './v28/exhibitorLiveRoutes.js';

export { sanitizePlainText } from './v28/context.js';

export function createV28ApiRoutes(
  v28Db: V28CatalogDatabase,
  excelService = new V28ExcelImportService(v28Db),
  exhibitionService = new V28ExhibitionService(v28Db),
  onLayoutPublished?: (version: ExhibitionVersionDetail) => void,
  audioCacheService = new V28AudioCacheService(v28Db),
  aiConsultantService = new V28AiConsultantService(v28Db, exhibitionService),
  visitorJourneyService = new V28VisitorJourneyService(v28Db, exhibitionService),
  productImageService = V28ProductImageService.fromEnv(),
  supertonicTtsService = new V28SupertonicTtsService()
): Router {
  const categoryService = new V28CategoryService(v28Db);
  const rewardRedemptionService = new V28RewardRedemptionService(
    v28Db,
    exhibitionService,
    visitorJourneyService
  );
  const voiceApprovalService = new V28VoiceApprovalService(v28Db, audioCacheService);
  const audioBatchManager = new V28AudioBatchManager(v28Db, audioCacheService, voiceApprovalService);
  const assetLifecycleService = new V28ProductAssetLifecycleService(v28Db);

  let publishedWorldCache: PublishedWorldCacheEntry | null = null;
  const invalidatePublishedWorldCache = () => {
    publishedWorldCache = null;
  };

  const assetCoordinator = new V28AssetLifecycleCoordinator(
    v28Db,
    new V28ImageAssetWorker(v28Db, productImageService),
    new V28DualVoiceAudioWorker(v28Db, audioCacheService),
    () => {
      invalidatePublishedWorldCache();
    }
  );
  if (isAutoAssetWorkerEnabled() && !process.env.VITEST) {
    assetCoordinator.recoverInterruptedJobsOnStartup();
    assetCoordinator.notifyNewWork();
  }
  const publishReadinessService = new V28PublishReadinessService(
    v28Db,
    exhibitionService,
    audioCacheService
  );
  const aiLiveMcService = new V28AiLiveMcService(v28Db, audioCacheService);
  const domainOnboardingService = new V28DomainOnboardingService(v28Db, assetLifecycleService, assetCoordinator);
  const liveVideoService = new V28LiveVideoService();
  const lipSyncVideoService = new V28LipSyncVideoService(v28Db, audioCacheService);

  const router = Router();
  const excelUploadJsonParser = express.json({ limit: '8mb' });
  const adminAudioUploadJsonParser = express.json({ limit: '15mb' });
  const liveVideoUploadJsonParser = express.json({ limit: '70mb' });
  const defaultV28JsonParser = express.json({ limit: '512kb' });
  router.use((req, res, next) => {
    if (
      req.path === '/imports/excel/preview' ||
      req.path === '/admin/audio/upload' ||
      req.path.endsWith('/live-videos/upload') ||
      req.path.endsWith('/mc-avatar/upload')
    ) {
      next();
      return;
    }
    defaultV28JsonParser(req, res, next);
  });

  const ttsSynthHistory = new Map<string, number[]>();
  const checkTtsSynthRateLimit = (actorKey: string, maxPerMin: number): boolean => {
    const now = Date.now();
    const recent = (ttsSynthHistory.get(actorKey) || []).filter((ts) => now - ts < 60_000);
    if (recent.length >= maxPerMin) {
      ttsSynthHistory.set(actorKey, recent);
      return false;
    }
    recent.push(now);
    ttsSynthHistory.set(actorKey, recent);
    if (ttsSynthHistory.size > 500) {
      for (const [k, arr] of ttsSynthHistory.entries()) {
        if (arr.every((ts) => now - ts >= 60_000)) ttsSynthHistory.delete(k);
      }
    }
    return true;
  };

  let backgroundImageMirrorRunning = false;
  const mirrorMissingProductImagesInBackground = async (): Promise<{
    scanned: number;
    mirrored: number;
    failed: number;
  }> => {
    if (backgroundImageMirrorRunning) {
      return { scanned: 0, mirrored: 0, failed: 0 };
    }
    backgroundImageMirrorRunning = true;
    let scanned = 0;
    let mirrored = 0;
    let failed = 0;
    try {
      const allActive: ReturnType<typeof v28Db.listProducts>['items'] = [];
      let mirrorPage = 1;
      let mirrorTotalPages = 1;
      do {
        const productsRes = v28Db.listProducts({ status: 'active', page: mirrorPage, limit: 250 });
        mirrorTotalPages = productsRes.totalPages;
        allActive.push(...productsRes.items);
        mirrorPage++;
      } while (mirrorPage <= mirrorTotalPages);
      const candidates = allActive.filter(
        (p) => Array.isArray(p.images) && p.images[0] && /^https?:\/\//i.test(p.images[0].trim())
      );
      scanned = candidates.length;
      const CONCURRENCY = 12;
      for (let i = 0; i < candidates.length; i += CONCURRENCY) {
        const wave = candidates.slice(i, i + CONCURRENCY);
        await Promise.allSettled(
          wave.map(async (prod) => {
            const rawUrl = prod.images[0].trim();
            try {
              const ingested = await productImageService.ingestImageUrl(rawUrl);
              if (ingested.ok && ingested.storedUrl) {
                const nextImages = [ingested.storedUrl, ...prod.images.slice(1)];
                v28Db.updateProduct(prod.id, { images: nextImages });
                mirrored++;
              } else {
                failed++;
              }
            } catch {
              failed++;
            }
          })
        );
      }
      if (mirrored > 0) {
        invalidatePublishedWorldCache();
      }
    } finally {
      backgroundImageMirrorRunning = false;
    }
    return { scanned, mirrored, failed };
  };

  if (!process.env.VITEST) {
    setTimeout(() => {
      void mirrorMissingProductImagesInBackground().catch(() => { });
    }, 3_000).unref();
  }

  const resolveExhibitionWorldForAudioRequest = (req: Request, res: Response) => {
    const previewVersionId =
      typeof req.query.previewVersionId === 'string' && req.query.previewVersionId.trim()
        ? req.query.previewVersionId.trim()
        : undefined;
    if (previewVersionId && !isRequestAuthenticatedAdmin(req)) {
      res.status(401).json({ error: 'Yêu cầu quyền quản trị để xem trước bản nháp.' });
      return null;
    }
    return exhibitionService.getActiveExhibitionWorld(previewVersionId);
  };

  const resolveActiveOwnerCompany = (): { companyId?: string; companyName?: string } => {
    try {
      const activeWorld = exhibitionService.getActiveExhibitionWorld();
      let draftOwnerId: string | undefined;
      try {
        const draftRow = v28Db
          .getConnection()
          .prepare(
            `SELECT layout_config_json FROM exhibition_versions WHERE exhibition_id = ? AND status = 'draft' ORDER BY version_number DESC LIMIT 1`
          )
          .get(activeWorld.exhibitionId) as { layout_config_json: string } | undefined;
        if (draftRow?.layout_config_json) {
          const parsed = JSON.parse(draftRow.layout_config_json) as { ownerCompanyId?: string };
          if (typeof parsed.ownerCompanyId === 'string' && parsed.ownerCompanyId.trim()) {
            draftOwnerId = parsed.ownerCompanyId.trim();
          }
        }
      } catch {
        // ignore
      }
      const ownerId =
        draftOwnerId ||
        activeWorld.ownerCompanyId ||
        activeWorld.booths.find((b) => b.companyId)?.companyId ||
        undefined;
      if (!ownerId) return {};
      const comp = v28Db.getCompanyById(ownerId);
      return { companyId: ownerId, companyName: comp?.name || '' };
    } catch {
      return {};
    }
  };

  // Health & Isolation Status
  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      version: 'v28-phase1',
      migration: v28Db.lastMigrationReport,
    });
  });

  const ctx: V28RouteContext = {
    router,
    v28Db,
    excelService,
    exhibitionService,
    onLayoutPublished,
    audioCacheService,
    aiConsultantService,
    visitorJourneyService,
    productImageService,
    supertonicTtsService,
    categoryService,
    rewardRedemptionService,
    voiceApprovalService,
    audioBatchManager,
    assetLifecycleService,
    assetCoordinator,
    publishReadinessService,
    aiLiveMcService,
    domainOnboardingService,
    liveVideoService,
    lipSyncVideoService,
    excelUploadJsonParser,
    adminAudioUploadJsonParser,
    liveVideoUploadJsonParser,
    getPublishedWorldCache: () => publishedWorldCache,
    setPublishedWorldCache: (entry) => {
      publishedWorldCache = entry;
    },
    invalidatePublishedWorldCache,
    checkTtsSynthRateLimit,
    mirrorMissingProductImagesInBackground,
    resolveExhibitionWorldForAudioRequest,
    resolveActiveOwnerCompany,
  };

  registerV28CatalogRoutes(ctx);
  registerV28ExhibitionRoutes(ctx);
  registerV28AudioTtsRoutes(ctx);
  registerV28AiVisitorRoutes(ctx);
  registerV28ExhibitorLiveRoutes(ctx);

  const orderService = new V28OrderService();
  registerV28OrderRoutes(router, orderService, v28Db);

  return router;
}
