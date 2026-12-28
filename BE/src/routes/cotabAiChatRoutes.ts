import fs from 'fs';
import path from 'path';
import { Router, type Request, type Response } from 'express';
import type { V28CatalogDatabase } from '../database/v28Database.js';
import { requireAdminAuth } from '../middleware/adminAuth.js';
import { CotabAiWorkerService, type CotabAiChatRequest } from '../services/cotabAiWorkerService.js';

const ALLOWED_ORIGINS = new Set([
  'https://3dtrienlamso.mbws.vn',
  'https://trienlam.webwow.vn',
  'https://cotabvn.com',
  'https://www.cotabvn.com',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

export function createCotabAiChatRoutes(v28Db: V28CatalogDatabase): Router {
  const router = Router();
  const service = new CotabAiWorkerService(v28Db);

  // Open CORS for cotabvn.com & exhibition domains so standalone widget embeds cleanly
  router.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && ALLOWED_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    } else if (!origin) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Simple per-IP rate limiter for paid Gemini chat endpoint (30 req / 60s)
  const chatRateBuckets = new Map<string, { count: number; resetAt: number }>();
  const CHAT_RATE_LIMIT = 30;
  const CHAT_RATE_WINDOW_MS = 60_000;

  // POST /api/cotab-ai-chat — Web Chat API (returns both `reply` and `chatReply` + `followUpChips`)
  router.post('/', async (req: Request, res: Response) => {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    const now = Date.now();
    const bucket = chatRateBuckets.get(ip);
    if (!bucket || now >= bucket.resetAt) {
      if (chatRateBuckets.size > 2000) chatRateBuckets.clear();
      chatRateBuckets.set(ip, { count: 1, resetAt: now + CHAT_RATE_WINDOW_MS });
    } else if (bucket.count >= CHAT_RATE_LIMIT) {
      res.status(429).json({ ok: false, error: 'Quá nhiều yêu cầu, vui lòng thử lại sau ít phút.' });
      return;
    } else {
      bucket.count++;
    }
    try {
      const body = (req.body || {}) as Partial<CotabAiChatRequest>;
      const result = await service.handleWebChat({
        messages: Array.isArray(body.messages) ? body.messages : [],
        sessionState: body.sessionState,
        mode: body.mode,
        locale: body.locale,
        channel: typeof body.channel === 'string' ? body.channel : 'website',
      });
      res.json(result);
    } catch {
      res.json({
        ok: true,
        reply:
          'Dạ hệ thống AI COTAB đang bận giây lát, anh chị vui lòng thử lại hoặc gọi Hotline **0917 879 944** (https://cotabvn.com/) để được hỗ trợ ngay ạ!',
        chatReply:
          'Dạ hệ thống AI COTAB đang bận giây lát, anh chị vui lòng thử lại hoặc gọi Hotline **0917 879 944** (https://cotabvn.com/) để được hỗ trợ ngay ạ!',
        followUpChips: ['Trái cây xuất khẩu', 'Kết nối XTTM B2B', 'Đăng ký hội viên COTAB'],
        mode: 'concise',
        intent: 'sales',
        leadCaptured: false,
        sessionState: {},
      });
    }
  });

  // GET /api/cotab-ai-chat/leads — Admin inspection of captured COTAB leads
  router.get('/leads', requireAdminAuth, (req: Request, res: Response) => {
    const limit = Number(req.query.limit) || 50;
    res.json({ ok: true, leads: service.listRecentLeads(limit) });
  });


  // Fast in-memory edge cache for active-world JSON from local BE (stale-while-revalidate, ~5ms response)
  const LOCAL_API_BASE = `http://127.0.0.1:${process.env.PORT || 4000}`;
  let cachedWorldJson: string | null = null;
  let cachedWorldAt = 0;
  let worldRefreshPromise: Promise<string | null> | null = null;
  const WORLD_CACHE_TTL_MS = 30_000;
  const LOCAL_ACTIVE_WORLD_URL = `${LOCAL_API_BASE}/api/v28/exhibitions/active`;

  const refreshWorldCache = async (): Promise<string | null> => {
    if (worldRefreshPromise) return worldRefreshPromise;
    worldRefreshPromise = (async () => {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 12000);
        const resp = await fetch(LOCAL_ACTIVE_WORLD_URL, {
          headers: { 'User-Agent': 'ExhibitionFastCache/1.0', Accept: 'application/json' },
          signal: ctrl.signal,
        });
        clearTimeout(t);
        if (!resp.ok) return cachedWorldJson;
        const text = await resp.text();
        if (text && text.includes('"booths"')) {
          cachedWorldJson = text;
          cachedWorldAt = Date.now();
        }
        return cachedWorldJson;
      } catch {
        return cachedWorldJson;
      } finally {
        worldRefreshPromise = null;
      }
    })();
    return worldRefreshPromise;
  };

  setTimeout(() => {
    void refreshWorldCache();
  }, 1500);

  router.get('/world-fast', async (_req: Request, res: Response) => {
    const now = Date.now();
    if (cachedWorldJson) {
      if (now - cachedWorldAt > WORLD_CACHE_TTL_MS) {
        void refreshWorldCache();
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=300');
      res.setHeader('X-World-Cache', 'HIT');
      return res.status(200).send(cachedWorldJson);
    }
    const fresh = await refreshWorldCache();
    if (fresh) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=300');
      res.setHeader('X-World-Cache', 'MISS');
      return res.status(200).send(fresh);
    }
    return res.status(503).json({ ok: false, error: 'World cache warming up' });
  });


  // Fast Vietnam disk+RAM cache for EN/ZH product narration audio (eliminates 3-6s Render TTS latency)
  const FOREIGN_AUDIO_DIR = path.resolve(process.cwd(), 'data', 'foreign_audio_cache');
  try { fs.mkdirSync(FOREIGN_AUDIO_DIR, { recursive: true }); } catch { /* ignore */ }
  const MAX_FOREIGN_AUDIO_MEM = 64;
  const foreignAudioMem = new Map<string, { buf: Buffer; contentType: string }>();
  const foreignAudioInFlight = new Map<string, Promise<{ buf: Buffer; contentType: string } | null>>();

  router.get('/foreign-product-audio', async (req: Request, res: Response) => {
    const boothId = String(req.query.boothId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const productId = String(req.query.productId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const lang = String(req.query.lang || '') === 'zh' ? 'zh' : 'en';
    if (!boothId || !productId) {
      return res.status(400).json({ ok: false, error: 'Missing boothId or productId' });
    }
    const key = `${boothId}__${productId}__${lang}`;
    const memHit = foreignAudioMem.get(key);
    if (memHit) {
      res.setHeader('Content-Type', memHit.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
      res.setHeader('X-Audio-Cache', 'MEM');
      return res.status(200).send(memHit.buf);
    }
    const diskPath = path.join(FOREIGN_AUDIO_DIR, `${key}.bin`);
    const metaPath = path.join(FOREIGN_AUDIO_DIR, `${key}.ct`);
    if (fs.existsSync(diskPath)) {
      try {
        const buf = fs.readFileSync(diskPath);
        const contentType = fs.existsSync(metaPath) ? fs.readFileSync(metaPath, 'utf8').trim() : 'audio/mpeg';
        if (buf.length > 512) {
          foreignAudioMem.set(key, { buf, contentType });
          res.setHeader('Content-Type', contentType);
          res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
          res.setHeader('X-Audio-Cache', 'DISK');
          return res.status(200).send(buf);
        }
      } catch { /* ignore */ }
    }

    let task = foreignAudioInFlight.get(key);
    if (!task) {
      task = (async () => {
        try {
          const itemUrl = `${LOCAL_API_BASE}/api/v28/booths/${encodeURIComponent(boothId)}/ai-live/item?productId=${encodeURIComponent(productId)}&lang=${encodeURIComponent(lang)}`;
          const itemResp = await fetch(itemUrl, { headers: { 'User-Agent': 'ExhibitionFastAudio/1.0' } });
          if (!itemResp.ok) return null;
          const itemJson = (await itemResp.json()) as { audioUrl?: string | null };
          if (!itemJson.audioUrl) return null;
          const fullAudioUrl = itemJson.audioUrl.startsWith('http')
            ? itemJson.audioUrl
            : `${LOCAL_API_BASE}${itemJson.audioUrl.startsWith('/') ? '' : '/'}${itemJson.audioUrl}`;
          const audioResp = await fetch(fullAudioUrl, { headers: { 'User-Agent': 'ExhibitionFastAudio/1.0' } });
          if (!audioResp.ok) return null;
          const arrBuf = await audioResp.arrayBuffer();
          const buf = Buffer.from(arrBuf);
          if (buf.length < 512) return null;
          const contentType = audioResp.headers.get('content-type') || 'audio/mpeg';
          if (foreignAudioMem.size >= MAX_FOREIGN_AUDIO_MEM) {
            const oldestKey = foreignAudioMem.keys().next().value;
            if (oldestKey) foreignAudioMem.delete(oldestKey);
          }
          foreignAudioMem.set(key, { buf, contentType });
          void Promise.all([
            fs.promises.writeFile(diskPath, buf),
            fs.promises.writeFile(metaPath, contentType, 'utf8'),
          ]).catch(() => {});
          return { buf, contentType };
        } catch {
          return null;
        } finally {
          foreignAudioInFlight.delete(key);
        }
      })();
      foreignAudioInFlight.set(key, task);
    }
    const result = await task;
    if (!result) {
      return res.status(404).json({ ok: false, error: 'Audio unavailable' });
    }
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.setHeader('X-Audio-Cache', 'MISS');
    return res.status(200).send(result.buf);
  });

  return router;
}
