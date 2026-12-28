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
  getParam,
  getHttpStatus,
} from './context.js';

export function registerV28AiVisitorRoutes(ctx: V28RouteContext): void {
  const {
    router,
    exhibitionService,
    onLayoutPublished,
    audioCacheService,
    aiConsultantService,
    visitorJourneyService,
    rewardRedemptionService,
    checkTtsSynthRateLimit,
    resolveExhibitionWorldForAudioRequest,
  } = ctx;

  // ============================================================================
  // H. PHASE 6 — GEMINI AI CHAT & LIVE VOICE (GROUNDED + QUOTA CONTROLLED)
  // ============================================================================
  router.get('/ai/status', (req: Request, res: Response) => {
    const base = aiConsultantService.getProviderStatus();
    // V28-AUDIT-046: Only expose internal usage & cost telemetry to authenticated admins
    if (!isRequestAuthenticatedAdmin(req)) {
      res.json(base);
      return;
    }
    res.json({
      ...base,
      usage: aiConsultantService.getUsageSummary(),
      audioCacheMetrics: audioCacheService.metrics,
    });
  });

  router.post('/ai/chat', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        boothId?: string;
        productId?: string;
        userId?: string;
        message?: string;
        locale?: string;
      };
      if (!body.boothId || !body.message) {
        res.status(400).json({ error: 'Thiếu boothId hoặc nội dung câu hỏi.' });
        return;
      }
      const rawLocale = typeof body.locale === 'string' ? body.locale.trim().toLowerCase() : '';
      const locale: 'vi' | 'en' | 'zh' | undefined =
        rawLocale === 'en' || rawLocale.startsWith('en-')
          ? 'en'
          : rawLocale === 'zh' || rawLocale.startsWith('zh-')
            ? 'zh'
            : rawLocale === 'vi' || rawLocale.startsWith('vi-')
              ? 'vi'
              : undefined;
      // V28-AUDIT-014: Always key rate-limiting by server-derived IP (never trust client body.userId)
      const serverIdentity = req.ip || req.socket.remoteAddress || 'anon';
      const response = await aiConsultantService.chatWithBoothNpc({
        boothId: body.boothId,
        userId: serverIdentity,
        message: body.message,
        productId: typeof body.productId === 'string' && body.productId.trim() ? body.productId.trim() : undefined,
        locale,
      });
      res.json(response);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // Phase A: Product-Specific NPC Consultation (Audio-First + Gemini -> Vbee -> Edge Neural TTS)
  router.get('/booths/:id/products/:productId/consultation', async (req: Request, res: Response) => {
    try {
      const boothId = getParam(req.params.id);
      const productId = getParam(req.params.productId);
      if (!boothId || !productId) {
        res.status(400).json({ error: 'Thiếu boothId hoặc productId.' });
        return;
      }

      const activeWorld = resolveExhibitionWorldForAudioRequest(req, res);
      if (!activeWorld) return;
      const booth = activeWorld.booths.find((b) => b.boothId === boothId);
      if (!booth) {
        res.status(404).json({ error: 'Gian hàng không thuộc phiên bản đang công bố.' });
        return;
      }

      // Strictly resolve by exact productId (never by product name!)
      const matchedSlot = booth.slots.find((s) => s.product && s.product.id === productId);
      if (!matchedSlot || !matchedSlot.product) {
        res.status(404).json({ error: 'Sản phẩm không được trưng bày tại gian hàng này.' });
        return;
      }

      const product = matchedSlot.product;
      const cleanName = String(product.name || '')
        .split(/\s*\|\s*/)[0]
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim() || product.name;
      const priceClause =
        product.price > 0
          ? `có giá niêm yết ${product.price.toLocaleString('vi-VN')} ${product.currency || 'VND'}`
          : 'có giá liên hệ trực tiếp tại gian hàng';
      const stockClause = product.inStock
        ? 'Hiện đang còn hàng.'
        : 'Hiện tạm hết hàng, quý khách có thể liên hệ đặt trước.';
      const rawDesc = String(product.description || '')
        .split(/\s*\|\s*/)[0]
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const shortDesc =
        rawDesc && rawDesc.toLowerCase() !== cleanName.toLowerCase()
          ? rawDesc.length > 180
            ? `${rawDesc.slice(0, 177).replace(/[,;:\s]+$/, '')}...`
            : rawDesc
          : '';
      const descClause = shortDesc ? ` ${shortDesc.endsWith('.') ? shortDesc : `${shortDesc}.`}` : '';
      const hostName = (booth.companyName || booth.boothName || '').trim();
      const script = `Sản phẩm ${cleanName}${hostName ? ` tại gian hàng ${hostName}` : ''} ${priceClause}. ${stockClause}${descClause}`
        .replace(/\s+/g, ' ')
        .trim();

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

      // Priority 1: Uploaded / pre-generated / cached valid audio by exact productId (ZERO TTS/AI calls!)
      let resolved = await audioCacheService.resolveAudioFirst({
        entityType: 'product',
        entityId: product.id,
        slotKey: matchedSlot.slotId,
        logicalVoiceId: requestedVoiceId,
      });
      if (!resolved) {
        resolved = await audioCacheService.resolveAudioFirst({
          entityType: 'product',
          entityId: product.id,
          logicalVoiceId: requestedVoiceId,
        });
      }

      if (resolved) {
        const effectiveScript =
          resolved.asset.transcript && resolved.asset.transcript.trim().length > 0
            ? resolved.asset.transcript.trim()
            : script;
        res.json({
          boothId: booth.boothId,
          productId: product.id,
          slotId: matchedSlot.slotId,
          product: {
            id: product.id,
            name: product.name,
            sku: product.sku,
            price: product.price,
            currency: product.currency,
            inStock: product.inStock,
            description: product.description,
            images: product.images,
            sourceUrl: product.sourceUrl,
          },
          script: effectiveScript,
          audio: resolved.asset,
          source: resolved.source,
          cacheHit: true,
          fallbackUsed: false,
        });
        return;
      }

      // Dual Voice strict isolation: when ?voice= is explicitly requested and missing, never fall back to Priority 2 runtime synth
      if (requestedVoiceId) {
        res.json({
          boothId: booth.boothId,
          productId: product.id,
          slotId: matchedSlot.slotId,
          product: {
            id: product.id,
            name: product.name,
            sku: product.sku,
            price: product.price,
            currency: product.currency,
            inStock: product.inStock,
            description: product.description,
            images: product.images,
            sourceUrl: product.sourceUrl,
          },
          script,
          audio: null,
          source: null,
          cacheHit: false,
          fallbackUsed: false,
          legacyFallbackEnabled: false,
        });
        return;
      }

      // Priority 2: Lazy Generation for AUTO / AI_GENERATED (NEVER calls TTS when mode is RECORDED!)
      const entityAudioCfg = audioCacheService.getEntityAudioConfig('product', product.id);
      const effectiveScript =
        entityAudioCfg.customTranscript && entityAudioCfg.customTranscript.trim().length > 0
          ? entityAudioCfg.customTranscript.trim()
          : script;
      const cfg = audioCacheService.ttsService.getConfigSnapshot();
      const isAdmin = isRequestAuthenticatedAdmin(req);
      const actorKey = `${isAdmin ? 'admin' : 'pub'}:${req.ip || req.socket.remoteAddress || 'anon'}`;
      const limitPerMin = isAdmin ? Math.max(cfg.rateLimitPerMin, 60) : Math.min(cfg.rateLimitPerMin, 20);
      const canSynthesize =
        entityAudioCfg.audioMode !== 'RECORDED' &&
        audioCacheService.ttsService.hasAnyAvailableProvider() &&
        checkTtsSynthRateLimit(actorKey, limitPerMin);

      if (canSynthesize) {
        try {
          const synthRes = await audioCacheService.synthesizeRealtimeCached({
            text: effectiveScript,
            entityType: 'product',
            entityId: product.id,
            slotKey: matchedSlot.slotId,
            preferredProvider:
              entityAudioCfg.preferredProvider &&
                ['gemini', 'vbee', 'edge', 'fpt'].includes(entityAudioCfg.preferredProvider)
                ? (entityAudioCfg.preferredProvider as TtsProviderId)
                : undefined,
            modelId: entityAudioCfg.modelId || undefined,
            voiceId: entityAudioCfg.voiceId || undefined,
            speed: entityAudioCfg.speed || undefined,
            style: entityAudioCfg.style || undefined,
          });
          res.json({
            boothId: booth.boothId,
            productId: product.id,
            slotId: matchedSlot.slotId,
            product: {
              id: product.id,
              name: product.name,
              sku: product.sku,
              price: product.price,
              currency: product.currency,
              inStock: product.inStock,
              description: product.description,
              images: product.images,
              sourceUrl: product.sourceUrl,
            },
            script: effectiveScript,
            audio: synthRes.asset,
            source: synthRes.cacheHit ? 'cached' : 'synthesized',
            cacheHit: synthRes.cacheHit,
            fallbackUsed: synthRes.fallbackUsed,
          });
          return;
        } catch {
          // Graceful fallback to client TTS if all server providers are unavailable
        }
      }

      res.json({
        boothId: booth.boothId,
        productId: product.id,
        slotId: matchedSlot.slotId,
        product: {
          id: product.id,
          name: product.name,
          sku: product.sku,
          price: product.price,
          currency: product.currency,
          inStock: product.inStock,
          description: product.description,
          images: product.images,
          sourceUrl: product.sourceUrl,
        },
        script,
        audio: null,
        source: 'client_fallback',
        cacheHit: false,
        fallbackUsed: true,
        legacyFallbackEnabled: cfg.legacyFallbackEnabled,
      });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/ai/voice/start', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as { boothId?: string; userId?: string };
      if (!body.boothId) {
        res.status(400).json({ error: 'Thiếu boothId.' });
        return;
      }
      // V28-AUDIT-014: Always key voice quota by server-derived IP (never trust client body.userId)
      const serverIdentity = req.ip || req.socket.remoteAddress || 'anon';
      const session = aiConsultantService.startVoiceSession({
        boothId: body.boothId,
        userId: serverIdentity,
      });
      res.status(201).json({ session });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/ai/voice/:sessionId/turn', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as { transcript?: string };
      if (!body.transcript) {
        res.status(400).json({ error: 'Thiếu transcript giọng nói.' });
        return;
      }
      const result = await aiConsultantService.processVoiceTurn({
        sessionId: getParam(req.params.sessionId),
        transcript: body.transcript,
      });
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/ai/voice/:sessionId/end', (req: Request, res: Response) => {
    const result = aiConsultantService.endVoiceSession(getParam(req.params.sessionId));
    res.json(result);
  });

  // ============================================================================
  // PHASE 4 — SERVER-VERIFIED VISITOR JOURNEY TRACKING (HARDENED)
  // ============================================================================
  const StartBoothEngagementBodySchema = z.object({
    versionId: z.string().trim().min(1).max(120).optional(),
    boothId: z.string().trim().min(1, 'Thiếu mã gian hàng').max(120),
  });

  const RecordBoothVisitBodySchema = z.object({
    versionId: z.string().trim().min(1).max(120).optional(),
    boothId: z.string().trim().min(1, 'Thiếu mã gian hàng').max(120),
    interactionType: z.enum(['booth_focus', 'product_inspect', 'npc_consult']),
    engagementToken: z.string().trim().min(10, 'Thiếu mã phiên tương tác gian hàng').max(120).optional(),
    avatarX: z.number().finite().optional(),
    avatarZ: z.number().finite().optional(),
  });

  router.post('/visitor/session', (req: Request, res: Response) => {
    try {
      const existingToken =
        typeof req.headers['x-visitor-token'] === 'string'
          ? req.headers['x-visitor-token'].trim()
          : undefined;
      const session = visitorJourneyService.ensureSession(existingToken);
      res.status(session.resumed ? 200 : 201).json(session);
    } catch (err) {
      res.status(getHttpStatus(err, 500)).json({ error: (err as Error).message });
    }
  });

  router.get('/visitor/journey', (req: Request, res: Response) => {
    try {
      const token =
        typeof req.headers['x-visitor-token'] === 'string'
          ? req.headers['x-visitor-token'].trim()
          : '';
      const versionId =
        typeof req.query.versionId === 'string' && req.query.versionId.trim()
          ? req.query.versionId.trim()
          : undefined;
      const journey = visitorJourneyService.getJourney(token, versionId);
      res.json(journey);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/visitor/visits/engage', (req: Request, res: Response) => {
    try {
      const token =
        typeof req.headers['x-visitor-token'] === 'string'
          ? req.headers['x-visitor-token'].trim()
          : '';
      const parsed = StartBoothEngagementBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Dữ liệu bắt đầu tương tác gian hàng không hợp lệ.',
        });
        return;
      }
      const result = visitorJourneyService.startEngagement({
        visitorToken: token,
        versionId: parsed.data.versionId,
        boothId: parsed.data.boothId,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/visitor/visits', (req: Request, res: Response) => {
    try {
      const token =
        typeof req.headers['x-visitor-token'] === 'string'
          ? req.headers['x-visitor-token'].trim()
          : '';
      const parsed = RecordBoothVisitBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Dữ liệu ghi nhận tham quan không hợp lệ.',
        });
        return;
      }
      const result = visitorJourneyService.recordVisit({
        visitorToken: token,
        versionId: parsed.data.versionId,
        boothId: parsed.data.boothId,
        interactionType: parsed.data.interactionType,
        engagementToken: parsed.data.engagementToken,
      });
      res.status(result.recorded ? 201 : 200).json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  // ============================================================================
  // PHASE 5 — VISITOR REWARDS REDEMPTION & ADMIN VERIFICATION
  // ============================================================================
  const SubmitRedemptionBodySchema = z.object({
    versionId: z.string().trim().min(1).max(120).optional(),
    recipientName: z.string().trim().min(2, 'Vui lòng nhập tên người nhận').max(120),
    contactPhone: z.string().trim().max(30).optional(),
    contactEmail: z.string().trim().max(150).optional(),
    consentAccepted: z.boolean(),
  });

  const ReviewRedemptionBodySchema = z.object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    rejectionReason: z.string().trim().max(350).optional(),
  });

  const FulfillRedemptionBodySchema = z.object({
    note: z.string().trim().max(350).optional(),
  });

  router.get('/visitor/reward-status', (req: Request, res: Response) => {
    try {
      const token =
        typeof req.headers['x-visitor-token'] === 'string'
          ? req.headers['x-visitor-token'].trim()
          : '';
      const versionId =
        typeof req.query.versionId === 'string' && req.query.versionId.trim()
          ? req.query.versionId.trim()
          : undefined;
      const status = rewardRedemptionService.getVisitorRewardStatus(token, versionId);
      res.json(status);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/visitor/redemptions', (req: Request, res: Response) => {
    try {
      const token =
        typeof req.headers['x-visitor-token'] === 'string'
          ? req.headers['x-visitor-token'].trim()
          : '';
      const parsed = SubmitRedemptionBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Dữ liệu đăng ký nhận quà không hợp lệ.',
        });
        return;
      }
      const result = rewardRedemptionService.submitRedemption({
        visitorToken: token,
        versionId: parsed.data.versionId,
        recipientName: parsed.data.recipientName,
        contactPhone: parsed.data.contactPhone,
        contactEmail: parsed.data.contactEmail,
        consentAccepted: parsed.data.consentAccepted,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/admin/reward-policy', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const versionId =
        typeof req.query.versionId === 'string' && req.query.versionId.trim()
          ? req.query.versionId.trim()
          : undefined;
      const result = rewardRedemptionService.getAdminPolicy(versionId);
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.put('/admin/reward-policy', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        versionId?: unknown;
        requiredUniqueBooths?: unknown;
        enabled?: unknown;
      };
      const versionId =
        typeof body.versionId === 'string' && body.versionId.trim()
          ? body.versionId.trim()
          : undefined;
      const enabled = typeof body.enabled === 'boolean' ? body.enabled : undefined;
      const result = rewardRedemptionService.updatePolicy({
        versionId,
        requiredUniqueBooths: body.requiredUniqueBooths,
        enabled,
      });
      // Reuse existing Socket.IO layout_changed channel so live Visitors refresh reward policy without polling
      try {
        const activeWorld = exhibitionService.getActiveExhibitionWorld();
        if (activeWorld && activeWorld.versionId === result.versionId) {
          onLayoutPublished?.(activeWorld);
        }
      } catch {
        // ignore non-blocking broadcast error
      }
      res.json(result);
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/admin/redemptions', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const versionId = typeof req.query.versionId === 'string' ? req.query.versionId : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const redemptions = rewardRedemptionService.listRedemptionsForAdmin({ versionId, status });
      res.json({ redemptions });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.get('/admin/redemptions/:id', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const detail = rewardRedemptionService.getRedemptionDetailForAdmin(getParam(req.params.id));
      res.json({ redemption: detail });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/redemptions/:id/review', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const parsed = ReviewRedemptionBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Dữ liệu duyệt yêu cầu không hợp lệ.',
        });
        return;
      }
      const adminUsername = String(res.locals.adminUsername || 'admin');
      const updated = rewardRedemptionService.reviewRedemption(getParam(req.params.id), {
        decision: parsed.data.decision,
        rejectionReason: parsed.data.rejectionReason,
        adminUsername,
      });
      res.json({ redemption: updated });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });

  router.post('/admin/redemptions/:id/fulfill', requireAdminAuth, (req: Request, res: Response) => {
    try {
      const parsed = FulfillRedemptionBodySchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Ghi chú trao quà không hợp lệ.' });
        return;
      }
      const adminUsername = String(res.locals.adminUsername || 'admin');
      const updated = rewardRedemptionService.fulfillRedemption(getParam(req.params.id), {
        note: parsed.data.note,
        adminUsername,
      });
      res.json({ redemption: updated });
    } catch (err) {
      res.status(getHttpStatus(err, 400)).json({ error: (err as Error).message });
    }
  });


}
