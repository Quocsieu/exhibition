import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import express, { Router, type Request, type Response } from 'express';
import {
  requireAdminAuth,
  requireAuthenticatedUser,
  assertExhibitorCompanyScope,
  isRequestAuthenticatedAdmin,
  getDemoAccountCredentials,
} from '../../middleware/adminAuth.js';
import {
  MAX_PRODUCTS_PER_COMPANY,
  DEFAULT_EXHIBITOR_MAX_PRODUCTS,
  type V28CatalogDatabase,
} from '../../database/v28Database.js';
import {
  V28ProductAssetLifecycleService,
  isAutoAssetWorkerEnabled,
} from '../../services/v28ProductAssetLifecycleService.js';
import { V28ImageAssetWorker } from '../../services/v28ImageAssetWorker.js';
import { V28DualVoiceAudioWorker } from '../../services/v28DualVoiceAudioWorker.js';
import { V28AssetLifecycleCoordinator } from '../../services/v28AssetLifecycleCoordinator.js';
import { V28PublishReadinessService } from '../../services/v28PublishReadinessService.js';
import { V28ExcelImportService, MAX_EXCEL_FILE_BYTES } from '../../services/v28ExcelImportService.js';
import { V28AiLiveMcService, AI_LIVE_LANGUAGES } from '../../services/v28AiLiveMcService.js';
import { V28DomainOnboardingService } from '../../services/v28DomainOnboardingService.js';
import {
  resolveTikTokLiveStream,
  isAllowedTikTokCdnUrl,
  rewriteHlsPlaylistUrls,
  fetchTikTokProxyResource,
} from '../../services/v28/tiktokLiveStreamService.js';
import {
  isFacebookShortShareUrl,
  resolveFacebookVideoUrl,
  isAllowedFacebookCdnUrl,
  fetchFacebookLiveCoverUrl,
} from '../../services/v28/facebookLiveService.js';
import { createSlidingWindowRateLimiter } from '../../middleware/rateLimit.js';
import {
  V28LiveVideoService,
  MAX_VIDEOS_PER_BOOTH,
  normalizeVideoUrl,
} from '../../services/v28LiveVideoService.js';
import {
  CreateCompanyInputSchema,
  UpdateCompanyInputSchema,
  CreateV28ProductInputSchema,
  UpdateV28ProductInputSchema,
  ExcelDuplicateStrategySchema,
  V28UrlImportInputSchema,
  CreateExhibitionInputSchema,
  CreateDraftLayoutInputSchema,
  UpdateZoneInputSchema,
  UpdateDraftBoothPlacementInputSchema,
  RollbackVersionInputSchema,
} from '../../schemas/v28Schemas.js';
import { V28ExhibitionService, type ExhibitionVersionDetail } from '../../services/v28/exhibitionService.js';
import { V28CategoryService } from '../../services/v28/categoryService.js';
import { V28OrderService } from '../../services/v28/orderService.js';
import { registerV28OrderRoutes } from '../v28OrderRoutes.js';
import { V28AudioCacheService, MAX_ADMIN_AUDIO_UPLOAD_BYTES, type AudioMode } from '../../services/v28/audioCacheService.js';
import { V28LipSyncVideoService } from '../../services/v28/lipSyncVideoService.js';
import { V28VoiceApprovalService } from '../../services/v28/audio/voiceApprovalService.js';
import { V28AudioBatchManager } from '../../services/v28/audio/audioBatchManager.js';
import {
  isNeutralVoiceProfileId,
  NEUTRAL_VOICE_PROFILES,
  VIETNAMESE_TTS_TEST_SENTENCES,
  type NeutralVoiceProfileId,
  type TtsProviderId,
} from '../../services/v28/tts/ttsTypes.js';
import {
  DEFAULT_REGIONAL_VOICE_ID,
  parseRegionalVoiceId,
  REGIONAL_VOICE_LIST,
} from '../../services/v28/tts/regionalVoicePresets.js';
import { V28SupertonicTtsService } from '../../services/v28/supertonicTtsService.js';
import { V28AiConsultantService } from '../../services/v28/aiConsultantService.js';
import { V28VisitorJourneyService } from '../../services/v28/visitorJourneyService.js';
import { V28RewardRedemptionService } from '../../services/v28/rewardRedemptionService.js';
import {
  fetchExternalProductHtml,
  extractProductFromHtml,
  ExternalFetchError,
  validateExternalUrlSafety,
} from '../../integrations/productAdapter.js';
import {
  crawlWebsiteForProducts,
  MAX_TARGET_PRODUCTS,
  validateTargetCount,
} from '../../services/v28WebsiteCrawlerService.js';
import { V28ProductImageService } from '../../services/v28ProductImageService.js';
import {
  renderBackdropBuffer,
  renderAndPersistBoothBackdrop,
} from '../../services/v28LiveBackdropService.js';
import { z } from 'zod';
import {
  type V28RouteContext,
  sanitizePlainText,
  getParam,
  getHttpStatus,
} from './context.js';

export function registerV28AudioTtsRoutes(ctx: V28RouteContext): void {
  const {
    router,
    v28Db,
    exhibitionService,
    audioCacheService,
    supertonicTtsService,
    categoryService,
    voiceApprovalService,
    audioBatchManager,
    lipSyncVideoService,
    adminAudioUploadJsonParser,
    checkTtsSynthRateLimit,
    resolveExhibitionWorldForAudioRequest,
    resolveActiveOwnerCompany,
  } = ctx;

  // ============================================================================
  // G. PHASE 5 — PRE-GENERATED CACHED AUDIO PIPELINE & STREAMING
  // ============================================================================
  router.get('/audio/overview', requireAdminAuth, (req: Request, res: Response) => {
    const limit = Number(req.query.limit || 50);
    const activeOwner = resolveActiveOwnerCompany();
    let occupiedBoothCount = 0;
    let totalBoothSlots = 0;
    let activeProductCount = 0;
    try {
      const world = exhibitionService.getActiveExhibitionWorld();
      totalBoothSlots = world.booths.length;
      const productIds = new Set<string>();
      for (const b of world.booths) {
        const hasProduct = b.slots.some((s) => Boolean(s.product));
        if (hasProduct) occupiedBoothCount++;
        for (const s of b.slots) {
          if (s.product?.id) productIds.add(s.product.id);
        }
      }
      activeProductCount = productIds.size;
    } catch {
      // Fallback if no published world yet
    }
    res.json({
      overview: audioCacheService.getAdminAudioOverview(limit, {
        companyId: activeOwner.companyId,
        exhibitionTitle: activeOwner.companyName,
        occupiedBoothCount,
        totalBoothSlots,
        activeProductCount,
      }),
    });
  });

  router.post('/booths/:id/audio/retry', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const boothId = getParam(req.params.id);
      const activeWorld = resolveExhibitionWorldForAudioRequest(req, res);
      if (!activeWorld) return;
      const booth = activeWorld.booths.find((b) => b.boothId === boothId);
      if (!booth) {
        res.status(404).json({ error: 'Gian hàng không thuộc phiên bản đang công bố.' });
        return;
      }
      const pack = await audioCacheService.retryBoothAudio(booth);
      res.json(pack);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // Per-IP rate limiter for public audio endpoint (V28-AUDIT-013)
  const audioGetHistory = new Map<string, number[]>();
  const checkAudioGetRateLimit = (ip: string): boolean => {
    const now = Date.now();
    const recent = (audioGetHistory.get(ip) || []).filter((ts) => now - ts < 60_000);
    if (recent.length >= 40) return false;
    recent.push(now);
    audioGetHistory.set(ip, recent);
    if (audioGetHistory.size > 500) {
      for (const [k, arr] of audioGetHistory.entries()) {
        if (arr.every((ts) => now - ts >= 60_000)) audioGetHistory.delete(k);
      }
    }
    return true;
  };

  // Phase 1 Dual Voice: Read-only regional voice presets (vi-north default, vi-south alternative)
  router.get('/tts/voices', (_req: Request, res: Response) => {
    res.json({
      defaultVoiceId: DEFAULT_REGIONAL_VOICE_ID,
      voices: REGIONAL_VOICE_LIST.map((v) => ({
        logicalVoiceId: v.logicalVoiceId,
        label: v.label,
        region: v.region,
        regionLabel: v.regionLabel,
        gender: v.gender,
        provider: v.provider,
        modelId: v.modelId,
        providerVoiceId: v.providerVoiceId,
        apiMode: v.apiMode,
        language: v.language,
        isDefault: v.isDefault,
        referenceVersion: v.referenceVersion,
        styleHash: v.styleHash,
      })),
    });
  });

  router.get('/booths/:id/audio', async (req: Request, res: Response) => {
    try {
      const isAdmin = isRequestAuthenticatedAdmin(req);
      if (!isAdmin && !checkAudioGetRateLimit(req.ip || 'anon')) {
        res.status(429).json({ error: 'Quá nhiều yêu cầu tải âm thanh. Vui lòng thử lại sau ít phút.' });
        return;
      }
      const rawVoice = req.query.voice;
      const parsedVoice = parseRegionalVoiceId(rawVoice);
      if (rawVoice !== undefined && !parsedVoice.valid) {
        res.status(400).json({ error: 'Giọng vùng miền không hợp lệ. Chỉ hỗ trợ vi-north hoặc vi-south.' });
        return;
      }
      const boothId = getParam(req.params.id);
      const activeWorld = resolveExhibitionWorldForAudioRequest(req, res);
      if (!activeWorld) return;
      const booth = activeWorld.booths.find((b) => b.boothId === boothId);
      if (!booth) {
        res.status(404).json({ error: 'Gian hàng không thuộc phiên bản đang công bố.' });
        return;
      }
      // V28-AUDIT-013: Unauthenticated GET serves ready cache / local fallback without triggering paid live TTS
      const pack = await audioCacheService.getOrPrepareBoothAudioPack(booth, {
        allowLiveSynthesis: isAdmin,
        logicalVoiceId: parsedVoice.provided ? parsedVoice.logicalVoiceId : undefined,
      });
      const enrichedClips = Array.isArray(pack.clips)
        ? pack.clips.map((clip) => {
            const lipSyncVideoUrl = lipSyncVideoService.getLipSyncUrlForAudio(clip.audioId);
            return lipSyncVideoUrl ? { ...clip, lipSyncVideoUrl } : clip;
          })
        : pack.clips;
      res.json({ ...pack, clips: enrichedClips });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/lipsync/:audioId/stream', (req: Request, res: Response) => {
    try {
      const audioId = getParam(req.params.audioId);
      const source = lipSyncVideoService.getLipSyncStreamFile(audioId);
      if (!source) {
        res.status(404).json({ error: 'Chưa có video lip-sync cho clip âm thanh này.' });
        return;
      }
      const total = source.size;
      const etag = `"lipsync-${source.contentHash}"`;
      if (req.headers['if-none-match'] === etag) {
        res.status(304).end();
        return;
      }
      res.setHeader('Content-Type', source.mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

      const sendRange = (start: number, end: number, isPartial: boolean) => {
        const len = end - start + 1;
        if (isPartial) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        }
        res.setHeader('Content-Length', String(len));
        const stream = fs.createReadStream(source.filePath, { start, end });
        res.on('close', () => {
          if (!stream.destroyed) stream.destroy();
        });
        stream.on('error', () => {
          if (!res.headersSent) res.status(500).end();
          else res.end();
        });
        stream.pipe(res);
      };

      const rangeHeader = req.headers.range;
      if (rangeHeader && /^bytes=\d*-\d*$/i.test(rangeHeader.trim())) {
        const [rawStart, rawEnd] = rangeHeader.replace(/bytes=/i, '').split('-');
        let start = rawStart ? Number(rawStart) : 0;
        let end = rawEnd ? Math.min(total - 1, Number(rawEnd)) : total - 1;
        if (!rawStart && rawEnd) {
          const suffixLen = Number(rawEnd);
          start = Math.max(0, total - suffixLen);
          end = total - 1;
        }
        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= total) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        sendRange(start, end, true);
        return;
      }
      sendRange(0, total - 1, false);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/admin/lipsync/status', requireAuthenticatedUser, (_req: Request, res: Response) => {
    try {
      res.json(lipSyncVideoService.getStatus());
    } catch (err) {
      res.status(getHttpStatus(err, 500)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/lipsync/generate', requireAuthenticatedUser, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        boothId?: string;
        audioId?: string;
        limit?: number;
        forceRegenerate?: boolean;
      };
      const job = lipSyncVideoService.startBatchJob({
        boothId: typeof body.boothId === 'string' && body.boothId.trim() ? body.boothId.trim() : undefined,
        audioId: typeof body.audioId === 'string' && body.audioId.trim() ? body.audioId.trim() : undefined,
        limit: typeof body.limit === 'number' && Number.isFinite(body.limit) ? Math.floor(body.limit) : undefined,
        forceRegenerate: Boolean(body.forceRegenerate),
      });
      res.status(202).json({ job, status: lipSyncVideoService.getStatus() });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/audio/:audioId/stream', async (req: Request, res: Response) => {
    try {
      const audioId = getParam(req.params.audioId);
      const source = await audioCacheService.getAudioStreamSource(audioId);
      if (!source) {
        res.status(404).json({ error: 'Không tìm thấy tệp âm thanh hợp lệ.' });
        return;
      }
      const total = source.kind === 'file' ? source.size : source.buffer.length;
      const etag = `"${source.contentHash}-${total}-${source.mimeType}"`;
      if (req.headers['if-none-match'] === etag) {
        res.status(304).end();
        return;
      }
      res.setHeader('Content-Type', source.mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

      const sendRange = (start: number, end: number, isPartial: boolean) => {
        const len = end - start + 1;
        if (isPartial) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        }
        res.setHeader('Content-Length', String(len));
        if (source.kind === 'file') {
          // Phase 6.1 Hardening: True file streaming with backpressure & clean FD release on client disconnect
          const stream = fs.createReadStream(source.filePath, { start, end });
          res.on('close', () => {
            if (!stream.destroyed) stream.destroy();
          });
          stream.on('error', () => {
            if (!res.headersSent) res.status(500).end();
            else res.end();
          });
          stream.pipe(res);
        } else {
          res.send(isPartial ? source.buffer.subarray(start, end + 1) : source.buffer);
        }
      };

      const rangeHeader = req.headers.range;
      if (rangeHeader && /^bytes=\d*-\d*$/i.test(rangeHeader.trim())) {
        const [rawStart, rawEnd] = rangeHeader.replace(/bytes=/i, '').split('-');
        let start: number;
        let end: number;
        if (!rawStart && rawEnd) {
          // V28-AUDIT-045: RFC 9110 suffix-byte-range-spec (e.g., bytes=-500)
          const suffixLen = Number(rawEnd);
          if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
            res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
            return;
          }
          start = Math.max(0, total - suffixLen);
          end = total - 1;
        } else {
          start = rawStart ? Number(rawStart) : 0;
          end = rawEnd ? Math.min(total - 1, Number(rawEnd)) : total - 1;
        }
        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= total) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        sendRange(start, end, true);
        return;
      }

      sendRange(0, total - 1, false);
    } catch (err) {
      res.status(getHttpStatus(err, 500)).json({ error: (err as Error).message });
    }
  });


  // ============================================================================
  // G2. PHASE 1 — HYBRID MULTI-PROVIDER TTS & ADMIN AUDIO MANAGEMENT
  // ============================================================================

  router.get('/tts/providers', (_req: Request, res: Response) => {
    const cfg = audioCacheService.ttsService.getConfigSnapshot();
    res.json({
      priority: audioCacheService.ttsService.getProviderOrder(),
      providers: audioCacheService.ttsService.listProviderStatuses(),
      voices: audioCacheService.ttsService.listAllVoices(),
      voiceProfiles: NEUTRAL_VOICE_PROFILES,
      legacyFallbackEnabled: cfg.legacyFallbackEnabled,
      storageDriver: audioCacheService.storage.driverName,
    });
  });

  router.get('/tts/test-sentences', (_req: Request, res: Response) => {
    res.json({ sentences: VIETNAMESE_TTS_TEST_SENTENCES });
  });

  router.get('/audio/resolve', async (req: Request, res: Response) => {
    try {
      const entityTypeRaw = String(req.query.entityType || '').trim();
      const entityId = String(req.query.entityId || '').trim();
      const slotKey = typeof req.query.slotKey === 'string' && req.query.slotKey.trim()
        ? req.query.slotKey.trim()
        : undefined;
      if (!['product', 'booth', 'welcome', 'faq'].includes(entityTypeRaw) || !entityId) {
        res.status(400).json({ error: 'Thiếu entityType hoặc entityId hợp lệ.' });
        return;
      }
      const rawVoice = typeof req.query.voice === 'string' ? req.query.voice.trim() : '';
      let requestedVoiceId: ReturnType<typeof parseRegionalVoiceId>['logicalVoiceId'] | undefined;
      if (rawVoice) {
        const parsedVoice = parseRegionalVoiceId(rawVoice);
        if (!parsedVoice.valid) {
          res.status(400).json({ error: `Giọng đọc không hợp lệ: "${rawVoice}". Chỉ hỗ trợ vi-north hoặc vi-south.` });
          return;
        }
        requestedVoiceId = parsedVoice.logicalVoiceId;
      }
      const found = await audioCacheService.resolveAudioFirst({
        entityType: entityTypeRaw as 'product' | 'booth' | 'welcome' | 'faq',
        entityId,
        slotKey,
        logicalVoiceId: requestedVoiceId,
      });
      if (!found) {
        res.json({ found: false, asset: null, source: null });
        return;
      }
      res.json({ found: true, asset: found.asset, source: found.source });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/tts/synthesize', async (req: Request, res: Response) => {
    try {
      const isAdmin = isRequestAuthenticatedAdmin(req);
      const cfg = audioCacheService.ttsService.getConfigSnapshot();
      const actorKey = `${isAdmin ? 'admin' : 'pub'}:${req.ip || req.socket.remoteAddress || 'anon'}`;
      const limitPerMin = isAdmin ? Math.max(cfg.rateLimitPerMin, 60) : Math.min(cfg.rateLimitPerMin, 15);
      if (!checkTtsSynthRateLimit(actorKey, limitPerMin)) {
        res.status(429).json({
          error: 'Vượt quá giới hạn tần suất tạo giọng đọc. Vui lòng thử lại sau ít phút.',
          legacyFallbackEnabled: cfg.legacyFallbackEnabled,
        });
        return;
      }

      const body = (req.body || {}) as {
        text?: unknown;
        entityType?: unknown;
        entityId?: unknown;
        slotKey?: unknown;
        voiceId?: unknown;
        speed?: unknown;
        style?: unknown;
        preferredProvider?: unknown;
      };
      const text = typeof body.text === 'string' ? body.text.replace(/\s+/g, ' ').trim() : '';
      const maxLen = isAdmin ? cfg.maxTextLength : cfg.publicMaxTextLength;
      if (!text) {
        res.status(400).json({ error: 'Nội dung văn bản không được để trống.' });
        return;
      }
      if (text.length > maxLen) {
        res.status(400).json({
          error: `Nội dung vượt quá giới hạn tối đa ${maxLen} ký tự.`,
        });
        return;
      }

      const entityType =
        typeof body.entityType === 'string' && ['product', 'booth', 'welcome', 'faq'].includes(body.entityType)
          ? (body.entityType as 'product' | 'booth' | 'welcome' | 'faq')
          : 'faq';
      const entityId =
        typeof body.entityId === 'string' && body.entityId.trim() ? body.entityId.trim().slice(0, 120) : 'realtime';
      const slotKey =
        typeof body.slotKey === 'string' && body.slotKey.trim() ? body.slotKey.trim().slice(0, 60) : 'realtime';

      // Audio-first check if entityId is specific (never calls TTS when uploaded/pre-generated audio exists!)
      if (entityId !== 'realtime') {
        const preExisting = await audioCacheService.resolveAudioFirst({
          entityType,
          entityId,
          slotKey,
        });
        if (preExisting) {
          res.json({
            asset: preExisting.asset,
            source: preExisting.source,
            cacheHit: true,
            fallbackUsed: false,
          });
          return;
        }
      }

      const preferredProvider =
        isAdmin &&
          typeof body.preferredProvider === 'string' &&
          ['gemini', 'vbee', 'edge', 'fpt'].includes(body.preferredProvider)
          ? (body.preferredProvider as TtsProviderId)
          : undefined;

      const result = await audioCacheService.synthesizeRealtimeCached({
        text,
        entityType,
        entityId,
        slotKey,
        voiceId: typeof body.voiceId === 'string' ? body.voiceId.trim() : undefined,
        speed: typeof body.speed === 'number' && Number.isFinite(body.speed) ? body.speed : undefined,
        style: typeof body.style === 'string' ? body.style.trim() : undefined,
        preferredProvider,
      });

      res.json({
        asset: result.asset,
        source: result.cacheHit ? 'cached' : 'synthesized',
        cacheHit: result.cacheHit,
        fallbackUsed: result.fallbackUsed,
      });
    } catch (err) {
      const cfg = audioCacheService.ttsService.getConfigSnapshot();
      res.status(getHttpStatus(err, 503)).json({
        error: (err as Error).message || 'Không thể tạo giọng đọc tiếng Việt lúc này.',
        legacyFallbackEnabled: cfg.legacyFallbackEnabled,
      });
    }
  });

  router.post('/admin/audio/providers/check', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as { provider?: unknown; runLiveSynthesis?: unknown };
      const provider =
        typeof body.provider === 'string' && ['gemini', 'vbee', 'edge', 'fpt'].includes(body.provider)
          ? (body.provider as TtsProviderId)
          : null;
      if (!provider) {
        res.status(400).json({ error: 'Thiếu provider hợp lệ (gemini, vbee, edge, fpt).' });
        return;
      }
      const result = await audioCacheService.ttsService.checkProviderConnection({
        provider,
        runLiveSynthesis: body.runLiveSynthesis === true,
      });
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // Admin Audio Management Endpoints
  router.get('/admin/audio/items', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const rawType = String(req.query.entityType || 'product').trim();
      const entityType =
        rawType === 'product' || rawType === 'booth' || rawType === 'welcome' || rawType === 'all'
          ? rawType
          : 'product';
      const rawStatus = String(req.query.status || 'all').trim();
      const status =
        rawStatus === 'missing' ||
          rawStatus === 'generating' ||
          rawStatus === 'ready' ||
          rawStatus === 'needs_update' ||
          rawStatus === 'failed'
          ? rawStatus
          : 'all';
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const page = Number(req.query.page || 1);
      const limit = Number(req.query.limit || 25);
      const rawCompanyId = typeof req.query.companyId === 'string' ? req.query.companyId.trim() : '';
      const activeOwner = resolveActiveOwnerCompany();
      const effectiveCompanyId =
        rawCompanyId === 'all' ? undefined : rawCompanyId || activeOwner.companyId;
      const listRes = audioCacheService.listAdminAudioItems({
        entityType,
        companyId: effectiveCompanyId,
        status,
        q,
        page,
        limit,
      });
      res.json({
        ...listRes,
        scopedCompanyId: effectiveCompanyId || null,
        scopedCompanyName: activeOwner.companyName || null,
      });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/audio/generate', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        entityType?: unknown;
        entityId?: unknown;
        slotKey?: unknown;
        transcript?: unknown;
        voiceId?: unknown;
        preferredProvider?: unknown;
        speed?: unknown;
      };
      const entityType =
        body.entityType === 'product' || body.entityType === 'booth' || body.entityType === 'welcome'
          ? body.entityType
          : null;
      const entityId = typeof body.entityId === 'string' ? body.entityId.trim() : '';
      const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : '';
      if (!entityType || !entityId || !transcript) {
        res.status(400).json({ error: 'Thiếu entityType, entityId hoặc nội dung giới thiệu (transcript).' });
        return;
      }
      const preferredProvider =
        typeof body.preferredProvider === 'string' &&
          ['gemini', 'vbee', 'edge', 'fpt'].includes(body.preferredProvider)
          ? (body.preferredProvider as TtsProviderId)
          : undefined;
      const result = await audioCacheService.generateAdminAudio({
        entityType,
        entityId,
        slotKey: typeof body.slotKey === 'string' ? body.slotKey.trim() : undefined,
        transcript,
        voiceId: typeof body.voiceId === 'string' ? body.voiceId.trim() : undefined,
        preferredProvider,
        speed: typeof body.speed === 'number' && Number.isFinite(body.speed) ? body.speed : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 503)).json({ error: (err as Error).message });
    }
  });

  router.post(
    '/admin/audio/upload',
    requireAdminAuth,
    adminAudioUploadJsonParser,
    async (req: Request, res: Response) => {
      try {
        const body = (req.body || {}) as {
          entityType?: unknown;
          entityId?: unknown;
          slotKey?: unknown;
          transcript?: unknown;
          filename?: unknown;
          mimeType?: unknown;
          fileBase64?: unknown;
        };
        const entityType =
          body.entityType === 'product' || body.entityType === 'booth' || body.entityType === 'welcome'
            ? body.entityType
            : null;
        const entityId = typeof body.entityId === 'string' ? body.entityId.trim() : '';
        const rawBase64 = typeof body.fileBase64 === 'string' ? body.fileBase64 : '';
        if (!entityType || !entityId || !rawBase64) {
          res.status(400).json({ error: 'Thiếu thông tin đối tượng hoặc dữ liệu tệp âm thanh.' });
          return;
        }
        const cleaned = rawBase64.replace(/^data:[^;]+;base64,/, '');
        const fileBuffer = Buffer.from(cleaned, 'base64');
        if (fileBuffer.length > MAX_ADMIN_AUDIO_UPLOAD_BYTES) {
          res.status(413).json({ error: 'Dung lượng tệp vượt quá giới hạn tối đa 10 MB.' });
          return;
        }
        const asset = await audioCacheService.uploadAdminAudio({
          entityType,
          entityId,
          slotKey: typeof body.slotKey === 'string' ? body.slotKey.trim() : undefined,
          transcript: typeof body.transcript === 'string' ? body.transcript : '',
          filename: typeof body.filename === 'string' ? body.filename : 'recorded.mp3',
          mimeType: typeof body.mimeType === 'string' ? body.mimeType : '',
          fileBuffer,
        });
        res.status(201).json({ asset });
      } catch (err) {
        res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
      }
    }
  );

  router.post('/admin/audio/:audioId/confirm', requireAdminAuth, (req: Request, res: Response) => {
    const updated = audioCacheService.confirmUploadedAudio(getParam(req.params.audioId));
    if (!updated) {
      res.status(404).json({ error: 'Không tìm thấy bản ghi âm thanh.' });
      return;
    }
    res.json({ asset: updated });
  });

  router.delete('/admin/audio/:audioId', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const result = await audioCacheService.deleteAdminAudio(getParam(req.params.audioId));
      if (!result.deleted) {
        res.status(404).json({ error: 'Không tìm thấy bản ghi âm thanh.' });
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // Phase 1.1: Per-entity Audio Mode (AUTO | AI_GENERATED | RECORDED) & Voice Approval endpoints
  router.put('/admin/audio/mode', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        entityType?: unknown;
        entityId?: unknown;
        audioMode?: unknown;
        preferredProvider?: unknown;
        modelId?: unknown;
        voiceId?: unknown;
        speed?: unknown;
        style?: unknown;
        customTranscript?: unknown;
      };
      const entityType =
        body.entityType === 'product' || body.entityType === 'booth' || body.entityType === 'welcome'
          ? body.entityType
          : null;
      const entityId = typeof body.entityId === 'string' ? body.entityId.trim() : '';
      const rawMode = typeof body.audioMode === 'string' ? body.audioMode.trim().toUpperCase() : '';
      if (!entityType || !entityId || !['AUTO', 'AI_GENERATED', 'RECORDED'].includes(rawMode)) {
        res.status(400).json({ error: 'Thiếu entityType, entityId hoặc audioMode hợp lệ (AUTO, AI_GENERATED, RECORDED).' });
        return;
      }
      const config = audioCacheService.setEntityAudioMode({
        entityType,
        entityId,
        audioMode: rawMode as AudioMode,
        preferredProvider: typeof body.preferredProvider === 'string' ? body.preferredProvider : undefined,
        modelId: typeof body.modelId === 'string' ? body.modelId : undefined,
        voiceId: typeof body.voiceId === 'string' ? body.voiceId : undefined,
        speed: typeof body.speed === 'number' ? body.speed : undefined,
        style: typeof body.style === 'string' ? body.style : undefined,
        customTranscript: typeof body.customTranscript === 'string' ? body.customTranscript : undefined,
      });
      res.json({ config });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/audio/mode/bulk', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        entityType?: unknown;
        entityIds?: unknown;
        audioMode?: unknown;
        preferredProvider?: unknown;
        modelId?: unknown;
        voiceId?: unknown;
        speed?: unknown;
        style?: unknown;
      };
      const entityType =
        body.entityType === 'product' || body.entityType === 'booth' || body.entityType === 'welcome'
          ? body.entityType
          : 'product';
      const entityIds = Array.isArray(body.entityIds)
        ? body.entityIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [];
      const rawMode = typeof body.audioMode === 'string' ? body.audioMode.trim().toUpperCase() : '';
      if (entityIds.length === 0 || !['AUTO', 'AI_GENERATED', 'RECORDED'].includes(rawMode)) {
        res.status(400).json({ error: 'Vui lòng chọn ít nhất 1 mục và chế độ âm thanh hợp lệ.' });
        return;
      }
      const result = audioCacheService.bulkSetEntityAudioMode({
        entityType,
        entityIds,
        audioMode: rawMode as AudioMode,
        preferredProvider: typeof body.preferredProvider === 'string' ? body.preferredProvider : undefined,
        modelId: typeof body.modelId === 'string' ? body.modelId : undefined,
        voiceId: typeof body.voiceId === 'string' ? body.voiceId : undefined,
        speed: typeof body.speed === 'number' ? body.speed : undefined,
        style: typeof body.style === 'string' ? body.style : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/admin/audio/voice/approvals', requireAdminAuth, (_req: Request, res: Response) => {
    res.json({ approvals: voiceApprovalService.listApprovals(30) });
  });

  router.post('/admin/audio/voice/preview', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        provider?: unknown;
        modelId?: unknown;
        voiceId?: unknown;
        voiceProfile?: unknown;
        speed?: unknown;
        style?: unknown;
        productId?: unknown;
        transcript?: unknown;
      };
      const provider =
        typeof body.provider === 'string' && ['gemini', 'vbee', 'edge', 'fpt'].includes(body.provider)
          ? (body.provider as TtsProviderId)
          : undefined;
      const voiceProfile = isNeutralVoiceProfileId(body.voiceProfile)
        ? (body.voiceProfile as NeutralVoiceProfileId)
        : undefined;
      const result = await voiceApprovalService.createVoicePreview({
        provider,
        modelId: typeof body.modelId === 'string' ? body.modelId : undefined,
        voiceId: typeof body.voiceId === 'string' ? body.voiceId : undefined,
        voiceProfile,
        speed: typeof body.speed === 'number' && Number.isFinite(body.speed) ? body.speed : undefined,
        style: typeof body.style === 'string' ? body.style : undefined,
        productId: typeof body.productId === 'string' ? body.productId : undefined,
        transcript: typeof body.transcript === 'string' ? body.transcript : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 503)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/audio/voice/approve', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as { configSignature?: unknown };
      const configSignature = typeof body.configSignature === 'string' ? body.configSignature.trim() : '';
      const approval = voiceApprovalService.approveVoiceConfig({
        configSignature,
        adminUsername: String(res.locals.adminUsername || 'admin'),
      });
      res.json({ approval });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/audio/batch/estimate', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        entityType?: 'product' | 'booth' | 'welcome' | 'all';
        companyId?: string;
        entityIds?: string[];
        includeNeedsUpdate?: boolean;
        onlyMissing?: boolean;
        limit?: number;
        providerOverride?: TtsProviderId;
        modelId?: string;
        voiceId?: string;
        speed?: number;
        style?: string;
        logicalVoiceId?: 'vi-north' | 'vi-south';
      };
      const activeOwner = resolveActiveOwnerCompany();
      let occupiedBoothIds: string[] | undefined;
      try {
        const world = exhibitionService.getActiveExhibitionWorld();
        occupiedBoothIds = world.booths
          .filter((b) => b.slots.some((s) => Boolean(s.product)))
          .map((b) => b.boothId);
      } catch {
        // ignore if no published world yet
      }
      const estimate = audioBatchManager.estimateBatch({
        ...body,
        companyId: body.companyId || activeOwner.companyId,
        occupiedBoothIds,
      });
      res.json({ estimate });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/audio/batch/start', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        confirmed?: boolean;
        entityType?: 'product' | 'booth' | 'welcome' | 'all';
        companyId?: string;
        entityIds?: string[];
        includeNeedsUpdate?: boolean;
        onlyMissing?: boolean;
        configSignature?: string;
        approvalId?: string;
        providerOverride?: TtsProviderId;
        modelId?: string;
        voiceId?: string;
        speed?: number;
        style?: string;
        logicalVoiceId?: 'vi-north' | 'vi-south' | 'dual';
        concurrency?: number;
        requestPacingMs?: number;
        limit?: number;
      };
      const activeOwner = resolveActiveOwnerCompany();
      if (body.logicalVoiceId === 'dual') {
        if (!body.confirmed) {
          res.status(400).json({ error: 'Vui lòng xác nhận chạy tạo audio hàng loạt trước khi bắt đầu (confirmed=true).' });
          return;
        }
        const queued = audioBatchManager.enqueueProductDualVoiceBatch({
          companyId: body.companyId || activeOwner.companyId || '',
          entityIds: body.entityIds,
          autoStart: true,
          requestPacingMs: body.requestPacingMs,
          limit: body.limit,
          createdBy: String(res.locals.adminUsername || 'admin'),
        });
        res.status(202).json({ job: queued.job, estimate: queued.estimate });
        return;
      }
      let occupiedBoothIds: string[] | undefined;
      try {
        const world = exhibitionService.getActiveExhibitionWorld();
        occupiedBoothIds = world.booths
          .filter((b) => b.slots.some((s) => Boolean(s.product)))
          .map((b) => b.boothId);
      } catch {
        // ignore if no published world yet
      }
      const job = audioBatchManager.startBatch({
        confirmed: Boolean(body.confirmed),
        entityType: body.entityType,
        companyId: body.companyId || activeOwner.companyId,
        entityIds: body.entityIds,
        occupiedBoothIds,
        includeNeedsUpdate: body.includeNeedsUpdate,
        onlyMissing: body.onlyMissing,
        configSignature: typeof body.configSignature === 'string' ? body.configSignature : undefined,
        approvalId: typeof body.approvalId === 'string' ? body.approvalId : undefined,
        providerOverride: body.providerOverride,
        modelId: body.modelId,
        voiceId: body.voiceId,
        speed: body.speed,
        style: body.style,
        logicalVoiceId: body.logicalVoiceId,
        concurrency: body.concurrency,
        requestPacingMs: body.requestPacingMs,
        limit: body.limit,
        createdBy: String(res.locals.adminUsername || 'admin'),
      });
      res.status(202).json({ job });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/admin/audio/batch', requireAdminAuth, (req: Request, res: Response) => {
    const limit = Number(req.query.limit || 20);
    res.json({ jobs: audioBatchManager.listJobs(limit) });
  });

  router.get('/admin/audio/batch/:jobId', requireAdminAuth, (req: Request, res: Response) => {
    const job = audioBatchManager.getJob(getParam(req.params.jobId));
    if (!job) {
      res.status(404).json({ error: 'Không tìm thấy tác vụ tạo audio hàng loạt.' });
      return;
    }
    res.json({ job });
  });

  router.post('/admin/audio/batch/:jobId/resume', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const jobId = getParam(req.params.jobId);
      const activeOwner = resolveActiveOwnerCompany();
      let occupiedBoothIds: string[] | undefined;
      try {
        const world = exhibitionService.getActiveExhibitionWorld();
        occupiedBoothIds = world.booths
          .filter((b) => b.slots.some((s) => Boolean(s.product)))
          .map((b) => b.boothId);
      } catch {
        // ignore
      }
      const body = (req.body || {}) as { limit?: number };
      const job = audioBatchManager.resumeJob(jobId, {
        companyId: activeOwner.companyId,
        occupiedBoothIds,
        limit: typeof body.limit === 'number' && Number.isFinite(body.limit) ? body.limit : undefined,
      });
      res.status(202).json({ job });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/imports/website/audio-estimate', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        companyId?: string;
        products?: Array<{
          name?: string;
          sku?: string;
          sourceUrl?: string;
          price?: number | null;
          priceStatus?: string;
          description?: string;
        }>;
      };
      const companyId: string =
        (typeof body.companyId === 'string' && body.companyId.trim()) ||
        resolveActiveOwnerCompany()?.companyId ||
        '';
      const items = Array.isArray(body.products) ? body.products : [];

      let newProducts = 0;
      let existingProducts = 0;
      const existingIds: string[] = [];
      let newChars = 0;
      for (const raw of items) {
        const cleanSku = sanitizePlainText(raw?.sku || '', 80);
        const cleanUrl = typeof raw?.sourceUrl === 'string' ? raw.sourceUrl.trim() : '';
        const bySku = cleanSku ? v28Db.findProductByCompanyAndSku(companyId, cleanSku) : null;
        const byUrl =
          !bySku && cleanUrl ? categoryService.findDuplicateProductBySourceUrl(companyId, cleanUrl) : null;
        const existing = bySku || byUrl;
        if (existing) {
          existingProducts++;
          existingIds.push(existing.id);
        } else {
          newProducts++;
          const desc = String(raw?.description || '').trim();
          const name = String(raw?.name || '').trim();
          newChars += name.length + desc.slice(0, 320).length + 45;
        }
      }

      const existingEst =
        existingIds.length > 0
          ? audioBatchManager.estimateDualVoiceProducts({ companyId, entityIds: existingIds })
          : {
            northReady: 0,
            southReady: 0,
            northMissing: 0,
            southMissing: 0,
            totalTargets: 0,
            totalCharacters: 0,
          };

      const totalAudioIdentities = items.length * 2;
      const newAudioNeeded = newProducts * 2;
      const totalAudioNeeded = newAudioNeeded + existingEst.totalTargets;
      const totalCharacters = newChars * 2 + existingEst.totalCharacters;
      const estimatedDurationSec = Math.round((totalCharacters / 15) * 10) / 10;
      const estimatedTimeSec = Math.round(totalAudioNeeded * 20.7);
      const estimatedCostUsd = Math.round(totalAudioNeeded * 0.00308 * 10000) / 10000;
      const ttsSnap = audioCacheService.ttsService.getConfigSnapshot();
      const geminiConfigured = Boolean(ttsSnap.geminiApiKey && ttsSnap.geminiEnabled);

      res.json({
        totalProducts: items.length,
        newProducts,
        existingProducts,
        narrationPrepared: items.length,
        totalAudioIdentities,
        northReady: existingEst.northReady,
        southReady: existingEst.southReady,
        totalAudioNeeded,
        estimatedRequests: totalAudioNeeded,
        estimatedDurationSec,
        estimatedTimeSec,
        estimatedCostUsd,
        quotaStatus: {
          geminiConfigured,
          tierVerified: false,
          note: geminiConfigured
            ? 'API key đã cấu hình; quota/ngân sách thực tế cần Admin xác nhận trước khi chạy tạo audio.'
            : 'Chưa cấu hình GEMINI_API_KEY; sản phẩm vẫn được lưu và hàng đợi audio sẽ tạm dừng chờ cấu hình.',
        },
      });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/audio/batch/:jobId/pause', requireAdminAuth, (req: Request, res: Response) => {
    const job = audioBatchManager.pauseJob(getParam(req.params.jobId));
    if (!job) {
      res.status(404).json({ error: 'Không tìm thấy tác vụ tạo audio hàng loạt.' });
      return;
    }
    res.json({ job });
  });

  router.post('/admin/audio/batch/:jobId/cancel', requireAdminAuth, (req: Request, res: Response) => {
    const job = audioBatchManager.cancelJob(getParam(req.params.jobId));
    if (!job) {
      res.status(404).json({ error: 'Không tìm thấy tác vụ tạo audio hàng loạt.' });
      return;
    }
    res.json({ job });
  });

  // Supertonic 3 Vietnamese Female NPC Voice Adapter (automatic fallback to Hybrid Piper when unavailable)
  router.get('/tts/supertonic/status', (_req: Request, res: Response) => {
    res.json(supertonicTtsService.getStatus());
  });

  router.post('/tts/supertonic', async (req: Request, res: Response) => {
    const isAdmin = isRequestAuthenticatedAdmin(req);
    const actorKey = `supertonic:${isAdmin ? 'admin' : 'pub'}:${req.ip || req.socket.remoteAddress || 'anon'}`;
    const limitPerMin = isAdmin ? 60 : 15;
    if (!checkTtsSynthRateLimit(actorKey, limitPerMin)) {
      res.status(429).json({
        error: 'Vượt quá giới hạn tần suất tạo giọng đọc. Vui lòng thử lại sau ít phút.',
        fallback: 'hybrid-piper',
      });
      return;
    }
    const body = (req.body || {}) as {
      text?: unknown;
      voicePreset?: unknown;
      speed?: unknown;
      totalStep?: unknown;
    };
    if (typeof body.text !== 'string' || !body.text.trim()) {
      res.status(400).json({ error: 'Thiếu nội dung câu thoại (text).', fallback: 'hybrid-piper' });
      return;
    }
    try {
      const result = await supertonicTtsService.synthesizeVietnameseChunk({
        text: body.text,
        voicePreset: typeof body.voicePreset === 'string' ? body.voicePreset : undefined,
        speed: typeof body.speed === 'number' ? body.speed : undefined,
        totalStep: typeof body.totalStep === 'number' ? body.totalStep : undefined,
      });
      res.setHeader('Content-Type', result.mimeType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-TTS-Provider', result.provider);
      res.setHeader('X-TTS-Voice', result.voicePreset);
      res.setHeader('X-TTS-Speed', result.speed.toFixed(2));
      res.setHeader('X-TTS-Lang', result.lang);
      res.setHeader('X-TTS-Cache', result.cacheStatus);
      res.setHeader('X-TTS-Synth-Ms', String(result.synthMs));
      res.send(result.audioBuffer);
    } catch (err) {
      const status = getHttpStatus(err, 503);
      res.status(status).json({
        error: (err as Error).message || 'Supertonic 3 tạm thời không khả dụng.',
        fallback: 'hybrid-piper',
      });
    }
  });


}
