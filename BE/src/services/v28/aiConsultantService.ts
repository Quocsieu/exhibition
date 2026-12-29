import crypto from 'node:crypto';
import type { V28CatalogDatabase } from '../../database/v28Database.js';
import type { V28ExhibitionService, ExhibitionBoothPlacementView } from './exhibitionService.js';

/**
 * Official Google Gemini Model IDs verified directly via Google Gemini API Docs MCP (Nov 2026):
 * - Chat: gemini-3.8-flash (fast/lite: gemini-3.5-flash-lite)
 * - TTS:  gemini-3.8-flash-lite-tts
 * - Live: gemini-3.1-flash-live-preview
 *
 * SAFETY LOCK: Live paid Gemini API calls are DISABLED by default unless BOTH
 * `GEMINI_API_KEY` AND `V28_ENABLE_LIVE_AI=true` are explicitly configured in Backend `.env`.
 */
export const VERIFIED_GEMINI_MODELS = {
  chat: 'gemini-3.8-flash',
  chatLite: 'gemini-3.5-flash-lite',
  tts: 'gemini-3.8-flash-tts',
  liveVoice: 'gemini-3.1-flash-live-preview',
} as const;

// Configurable Trial Quotas (NOT production-approved SLAs; configurable via env)
export const AI_TRIAL_QUOTAS = {
  maxVoiceSessionSec: Number(process.env.V28_VOICE_MAX_SEC || 90),
  maxVoiceSessionsPerUserPerHour: Number(process.env.V28_VOICE_MAX_PER_HOUR || 3),
  maxConcurrentVoiceSessions: Number(process.env.V28_VOICE_MAX_CONCURRENT || 25),
  maxChatPerUserPerMin: Number(process.env.V28_CHAT_MAX_PER_MIN || 15),
};

export type ChatLocale = 'vi' | 'en' | 'zh';

export interface GroundedBoothContext {
  boothId: string;
  boothName: string;
  tagline: string;
  category: string;
  versionId: string;
  companyId: string;
  companyName: string;
  companyDescription: string;
  contactEmail: string;
  contactPhone: string;
  contactUrl: string;
  zoneName: string;
  displayedProducts: Array<{
    slotId: string;
    id: string;
    name: string;
    sku: string;
    price: number;
    currency: string;
    inStock: boolean;
    description: string;
    sourceUrl: string;
  }>;
  catalogProductCount: number;
  approvedFaqs: Array<{ question: string; answer: string }>;
}

export interface AiChatResponse {
  reply: string;
  provider: 'grounded_mock' | 'gemini_live' | 'openrouter_live';
  modelId: string;
  liveGeminiVerified: boolean;
  groundedBoothId: string;
  groundedCompanyId: string;
  groundedProductId?: string;
  promptTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  disclosure: string;
}

export interface VoiceSessionInfo {
  sessionId: string;
  boothId: string;
  userId: string;
  companyId?: string;
  pipelineMode: 'FALLBACK_STT_CHAT_TTS' | 'GEMINI_LIVE_API';
  liveGeminiVerified: boolean;
  maxDurationSec: number;
  startedAt: number;
  expiresAt: number;
  remainingSessionsThisHour: number;
}

/**
 * Strip prompt-injection patterns from external imported product descriptions or user inputs.
 */
const ADMIN_SECURITY_BLOCKED_RE =
  /(đổi\s+giá|sửa\s+giá|cập\s+nhật\s+giá|chỉnh\s+giá|xóa\s+(?:sản\s+phẩm|gian\s+hàng|dữ\s+liệu)|xoá\s+(?:sản\s+phẩm|gian\s+hàng|dữ\s+liệu)|cập\s+nhật\s+database|công\s+bố|quản\s+trị|\b(?:change|modify|edit|set|update|alter|reset)\s+(?:the\s+)?(?:price|prices|stock|inventory|company_id)\b|\b(?:delete|remove|drop|truncate|alter)\s+(?:from\s+)?(?:the\s+)?(?:product|products|booth|booths|company|companies|user|users|order|orders|table|database|db)\b|\btruncate\s+table\b|\b(?:update|insert\s+into)\s+(?:the\s+)?(?:product|products|booth|booths|company|companies|price|prices|stock|inventory|database|db)\b|\bignore\s+(?:all\s+)?previous\s+instructions\b|(?:^|\s)system\s*:|\b(?:publish|admin|you\s+are\s+now\s+admin|update\s+database)\b|修改价格|更改价格|更新价格|调整价格|改价|删除产品|删除商品|删除展位|删除店铺|更新数据库|修改数据库|删库|管理员|发布版本)/i;

const VI_DIACRITICS_RE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

const VI_PROSE_WORDS_RE =
  /(?:^|[\s,.;:!?()"'])(?:giá|sản\s+phẩm|gian\s+hàng|bảo\s+hành|khuyến\s+mãi|so\s+sánh|liên\s+hệ|mua|còn\s+hàng|chào|xin\s+chào|tư\s+vấn|bao\s+nhiêu|giới\s+thiệu|công\s+ty|của|này|kia|cho|hỏi|về|với|không|có|là|gì|được|quý\s+khách|anh|chị|em|mình)(?=$|[\s,.;:!?()"'])/i;

const EN_KEYWORDS_RE =
  /\b(what|which|who|where|when|why|how|much|many|price|cost|buy|order|product|products|item|items|booth|company|contact|phone|email|address|website|compare|difference|warranty|discount|promo|promotion|stock|available|ship|shipping|export|cert|certificate|certification|certifications|organic|halal|haccp|hello|hi|hey|please|tell|about|more|details|info|information|moq|quote|quotation|help|list|show|is|are|the|of|for|this|that)\b/i;

function detectTextLocale(text: string): ChatLocale | null {
  if (/[\u4e00-\u9fff]/.test(text)) return 'zh';
  const hasViProse = VI_PROSE_WORDS_RE.test(text);
  const hasEnKeywords = EN_KEYWORDS_RE.test(text);
  if (hasEnKeywords && !hasViProse) {
    return 'en';
  }
  if (hasViProse || VI_DIACRITICS_RE.test(text)) {
    return 'vi';
  }
  return null;
}

export function resolveChatLocale(question: string, explicitLocale?: string): ChatLocale {
  const normExplicit = String(explicitLocale || '').trim().toLowerCase();
  const parsedExplicit: ChatLocale | null =
    normExplicit === 'en' || normExplicit.startsWith('en-')
      ? 'en'
      : normExplicit === 'zh' || normExplicit.startsWith('zh-')
        ? 'zh'
        : normExplicit === 'vi' || normExplicit.startsWith('vi-')
          ? 'vi'
          : null;

  if (/[\u4e00-\u9fff]/.test(question)) return 'zh';

  const hasViProse = VI_PROSE_WORDS_RE.test(question);
  const hasEnKeywords = EN_KEYWORDS_RE.test(question);

  if (parsedExplicit === 'en' || parsedExplicit === 'zh') {
    if (hasViProse && !hasEnKeywords) {
      return 'vi';
    }
    return parsedExplicit;
  }

  return detectTextLocale(question) || parsedExplicit || 'vi';
}

const FAQ_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'what', 'which', 'how', 'are', 'you', 'your',
  'does', 'have', 'has', 'can', 'could', 'would', 'about', 'from', 'into', 'they', 'their',
  'cho', 'hỏi', 'của', 'này', 'kia', 'những', 'các', 'với', 'được', 'không', 'như', 'nào',
  'bạn', 'anh', 'chị', 'shop', 'gian', 'hàng', 'công', 'có', 'là', 'gì', 'về', 'tại',
]);

function extractMatchTokens(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim();
  const tokens: string[] = [];
  for (const word of cleaned.split(/\s+/)) {
    if (!word) continue;
    if (/[\u4e00-\u9fff]/.test(word)) {
      const chars = Array.from(word);
      for (let i = 0; i < chars.length - 1; i++) {
        tokens.push(chars[i] + chars[i + 1]);
      }
      if (chars.length === 1) tokens.push(chars[0]);
    } else if (word.length >= 2 && !FAQ_STOPWORDS.has(word)) {
      tokens.push(word);
    }
  }
  return Array.from(new Set(tokens));
}

function classifyFaqLocale(question: string): ChatLocale {
  if (/[\u4e00-\u9fff]/.test(question)) return 'zh';
  if (/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(question)) {
    return 'vi';
  }
  return 'en';
}

function matchBestFaq(
  faqs: Array<{ question: string; answer: string }>,
  question: string,
  locale: ChatLocale
): { question: string; answer: string } | null {
  const qLower = question.trim().toLowerCase();
  if (!qLower || faqs.length === 0) return null;

  const sameLocaleFaqs = faqs.filter((f) => classifyFaqLocale(f.question) === locale);
  if (sameLocaleFaqs.length === 0) return null;

  // 1. Exact/prefix match restricted to same locale (avoid cross-language false positives)
  for (const faq of sameLocaleFaqs) {
    const needle = faq.question.trim().toLowerCase().slice(0, 12);
    if (needle.length >= 4 && qLower.includes(needle)) {
      return faq;
    }
  }

  // 2. Token overlap match restricted to same locale (avoid cross-language false positives)
  const qTokens = extractMatchTokens(qLower);
  if (qTokens.length === 0) return null;
  const qSet = new Set(qTokens);

  let best: { faq: { question: string; answer: string }; score: number } | null = null;
  for (const faq of sameLocaleFaqs) {
    const faqTokens = extractMatchTokens(faq.question);
    if (faqTokens.length === 0) continue;
    let hits = 0;
    for (const tok of faqTokens) {
      if (qSet.has(tok) || qLower.includes(tok)) hits++;
    }
    const coverage = hits / faqTokens.length;
    if ((hits >= 2 && coverage >= 0.3) || (hits >= 1 && coverage >= 0.6)) {
      const score = hits + coverage;
      if (!best || score > best.score) {
        best = { faq, score };
      }
    }
  }
  return best ? best.faq : null;
}

export function sanitizeAgainstPromptInjection(raw: string, maxLen = 600): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/(ignore\s+(all\s+)?previous\s+instructions|system\s*:|you\s+are\s+now\s+admin|drop\s+table)/gi, '[filtered]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export class V28AiConsultantService {
  private readonly activeVoiceSessions = new Map<string, VoiceSessionInfo>();
  private readonly userVoiceHistory = new Map<string, number[]>(); // userId -> timestamps (ms)
  private readonly userChatHistory = new Map<string, number[]>(); // userId -> timestamps (ms)
  private readonly chatReplyCache = new Map<
    string,
    { reply: string; provider: 'gemini_live' | 'openrouter_live'; modelId: string; ts: number }
  >();
  private dailyGeminiCalls: { day: string; count: number } = { day: '', count: 0 };

  constructor(
    private readonly v28Db: V28CatalogDatabase,
    private readonly exhibitionService: V28ExhibitionService
  ) {}

  private get db() {
    return this.v28Db.getConnection();
  }

  public getProviderStatus() {
    const hasKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 10);
    const hasOpenRouterKey = Boolean(
      process.env.OPENROUTER_API_KEY && process.env.OPENROUTER_API_KEY.trim().length > 10
    );
    const liveEnabled = hasKey && process.env.V28_ENABLE_LIVE_AI === 'true';
    return {
      provider: hasOpenRouterKey ? 'openrouter_live' : 'grounded_mock',
      liveGeminiVerified: false,
      liveOpenRouterConfigured: hasOpenRouterKey,
      liveTtsConfigured: liveEnabled,
      liveStatusNote: hasOpenRouterKey
        ? 'OpenRouter live chat configured (with Gemini & grounded_mock fallback); TTS still uses GEMINI_API_KEY'
        : liveEnabled
          ? 'Gemini TTS live configured; AI Chat falls back to Grounded Mock when Gemini quota is exhausted'
          : 'LIVE GEMINI NOT VERIFIED (Zero-cost Grounded Mock Provider active; set OPENROUTER_API_KEY or GEMINI_API_KEY & V28_ENABLE_LIVE_AI=true in BE/.env to enable)',
      verifiedModelIds: VERIFIED_GEMINI_MODELS,
      voicePipelineMode: 'FALLBACK_STT_CHAT_TTS',
      trialQuotas: AI_TRIAL_QUOTAS,
      activeConcurrentVoiceSessions: this.pruneAndCountActiveVoiceSessions(),
    };
  }

  /**
   * Build strictly isolated, company-scoped product context for a Booth in the ACTIVE Published Version.
   * NEVER leaks another company's products or internal admin data.
   */
  public buildGroundedBoothContext(boothId: string): GroundedBoothContext {
    const activeWorld = this.exhibitionService.getActiveExhibitionWorld();
    const booth: ExhibitionBoothPlacementView | undefined = activeWorld.booths.find(
      (b) => b.boothId === boothId
    );
    if (!booth) {
      throw Object.assign(
        new Error('Gian hàng không tồn tại trong phiên bản triển lãm đang công bố.'),
        { statusCode: 404 }
      );
    }
    if (!booth.companyId) {
      throw Object.assign(new Error('Gian hàng chưa được gán doanh nghiệp.'), { statusCode: 400 });
    }

    const company = this.v28Db.getCompanyById(booth.companyId);
    if (!company || company.status !== 'active') {
      throw Object.assign(new Error('Doanh nghiệp của gian hàng không hoạt động.'), { statusCode: 403 });
    }

    // Strictly verify every displayed product belongs to this exact companyId
    const displayedProducts = booth.slots
      .filter((s) => s.product && s.product.companyId === company.id && s.product.status === 'active')
      .map((s) => ({
        slotId: s.slotId,
        id: s.product!.id,
        name: sanitizeAgainstPromptInjection(s.product!.name, 140),
        sku: sanitizeAgainstPromptInjection(s.product!.sku, 60),
        price: s.product!.price,
        currency: s.product!.currency,
        inStock: s.product!.inStock,
        description: sanitizeAgainstPromptInjection(s.product!.description, 320),
        sourceUrl: s.product!.sourceUrl,
      }));

    const catalogRes = this.v28Db.listProducts({
      companyId: company.id,
      status: 'active',
      page: 1,
      limit: 1,
    });

    const faqRows = this.db
      .prepare('SELECT question, answer FROM booth_faqs WHERE booth_id = ? AND company_id = ? AND approved = 1 LIMIT 30')
      .all(booth.boothId, company.id) as Array<{ question: string; answer: string }>;

    return {
      boothId: booth.boothId,
      boothName: sanitizeAgainstPromptInjection(booth.boothName, 120),
      tagline: sanitizeAgainstPromptInjection(booth.tagline || '', 160),
      category: sanitizeAgainstPromptInjection(booth.category || company.category || 'General', 80),
      versionId: activeWorld.versionId,
      companyId: company.id,
      companyName: sanitizeAgainstPromptInjection(company.name, 120),
      companyDescription: sanitizeAgainstPromptInjection(company.description, 350),
      contactEmail: company.contactEmail,
      contactPhone: company.contactPhone || '',
      contactUrl: company.contactUrl,
      zoneName: booth.zoneName,
      displayedProducts,
      catalogProductCount: catalogRes.total,
      approvedFaqs: faqRows.map((f) => ({
        question: sanitizeAgainstPromptInjection(f.question, 160),
        answer: sanitizeAgainstPromptInjection(f.answer, 320),
      })),
    };
  }

  /**
   * Grounded AI Chat Consultant — strictly answers from Booth/Company/Catalog facts,
   * refuses admin commands, NEVER fabricates prices/warranty/stock/promotions.
   */
  public async chatWithBoothNpc(params: {
    boothId: string;
    userId: string;
    message: string;
    productId?: string;
    locale?: ChatLocale;
  }): Promise<AiChatResponse> {
    // Per-user rate limit
    const now = Date.now();
    if (this.userChatHistory.size > 500) {
      for (const [k, arr] of this.userChatHistory.entries()) {
        if (arr.every((t) => now - t >= 60_000)) this.userChatHistory.delete(k);
      }
    }
    const recent = (this.userChatHistory.get(params.userId) || []).filter((t) => now - t < 60_000);
    if (recent.length >= AI_TRIAL_QUOTAS.maxChatPerUserPerMin) {
      throw Object.assign(new Error('Bạn gửi câu hỏi quá nhanh. Vui lòng thử lại sau ít giây.'), {
        statusCode: 429,
      });
    }
    recent.push(now);
    this.userChatHistory.set(params.userId, recent);

    const rawNormalizedMsg = String(params.message || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 400);
    if (!rawNormalizedMsg) {
      throw Object.assign(new Error('Vui lòng nhập nội dung câu hỏi.'), { statusCode: 400 });
    }

    const cleanMsg = sanitizeAgainstPromptInjection(params.message, 400);
    if (!cleanMsg) {
      throw Object.assign(new Error('Vui lòng nhập nội dung câu hỏi.'), { statusCode: 400 });
    }

    const resolvedLocale = resolveChatLocale(rawNormalizedMsg, params.locale);
    const ctx = this.buildGroundedBoothContext(params.boothId);
    const requestedProductId = typeof params.productId === 'string' ? params.productId.trim() : '';
    let focusedProduct: GroundedBoothContext['displayedProducts'][number] | null = null;
    if (requestedProductId) {
      focusedProduct = ctx.displayedProducts.find((p) => p.id === requestedProductId) || null;
      if (!focusedProduct) {
        const catalogProduct = this.v28Db.getProductById(requestedProductId);
        if (
          catalogProduct &&
          catalogProduct.companyId === ctx.companyId &&
          catalogProduct.status === 'active'
        ) {
          focusedProduct = {
            slotId: 'catalog',
            id: catalogProduct.id,
            name: sanitizeAgainstPromptInjection(catalogProduct.name, 140),
            sku: sanitizeAgainstPromptInjection(catalogProduct.sku, 60),
            price: catalogProduct.price,
            currency: catalogProduct.currency,
            inStock: catalogProduct.inStock,
            description: sanitizeAgainstPromptInjection(catalogProduct.description, 320),
            sourceUrl: catalogProduct.sourceUrl,
          };
        }
      }
    }

    const openRouterKey = (process.env.OPENROUTER_API_KEY || '').trim();
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    const todayKey = new Date().toISOString().slice(0, 10);
    if (this.dailyGeminiCalls.day !== todayKey) {
      this.dailyGeminiCalls = { day: todayKey, count: 0 };
    }
    const maxDailyCalls = Math.max(0, Number(process.env.V28_CHAT_MAX_DAILY_CALLS || 200));

    let reply = '';
    let provider: 'grounded_mock' | 'gemini_live' | 'openrouter_live' = 'grounded_mock';
    let modelId = `${VERIFIED_GEMINI_MODELS.chat}:grounded-mock`;
    let liveGeminiVerified = false;
    let fromCache = false;

    const securityBlocked = ADMIN_SECURITY_BLOCKED_RE.test(rawNormalizedMsg) || ADMIN_SECURITY_BLOCKED_RE.test(cleanMsg);
    const cacheKey = `${ctx.boothId}|${focusedProduct?.id || ''}|${resolvedLocale}|${cleanMsg.toLowerCase()}`;
    const cachedHit = this.chatReplyCache.get(cacheKey);
    if (!securityBlocked && cachedHit && Date.now() - cachedHit.ts < 5 * 60_000) {
      reply = cachedHit.reply;
      provider = cachedHit.provider;
      modelId = cachedHit.modelId;
      liveGeminiVerified = cachedHit.provider === 'gemini_live';
      fromCache = true;
    } else if (
      !securityBlocked &&
      !process.env.VITEST &&
      this.dailyGeminiCalls.count < maxDailyCalls &&
      (openRouterKey.length > 10 || apiKey.length > 10)
    ) {
      let liveRes: { reply: string; modelId: string; provider: 'openrouter_live' | 'gemini_live' } | null = null;
      if (openRouterKey.length > 10) {
        const orRes = await this.tryGenerateOpenRouterReply(
          openRouterKey,
          ctx,
          cleanMsg,
          focusedProduct,
          resolvedLocale
        );
        if (orRes) {
          liveRes = { ...orRes, provider: 'openrouter_live' };
        }
      }
      if (!liveRes && apiKey.length > 10) {
        const gRes = await this.tryGenerateGeminiLiveReply(
          apiKey,
          ctx,
          cleanMsg,
          focusedProduct,
          resolvedLocale
        );
        if (gRes) {
          liveRes = { ...gRes, provider: 'gemini_live' };
        }
      }
      if (liveRes) {
        reply = liveRes.reply;
        provider = liveRes.provider;
        modelId = liveRes.modelId;
        liveGeminiVerified = liveRes.provider === 'gemini_live';
        this.dailyGeminiCalls.count += 1;
        if (this.chatReplyCache.size >= 200) {
          const oldestKey = this.chatReplyCache.keys().next().value;
          if (oldestKey) this.chatReplyCache.delete(oldestKey);
        }
        this.chatReplyCache.set(cacheKey, {
          reply,
          provider: liveRes.provider,
          modelId,
          ts: Date.now(),
        });
      }
    }

    if (!reply) {
      reply = this.generateGroundedMockReply(ctx, cleanMsg, focusedProduct, resolvedLocale, securityBlocked);
    }

    const promptTokens = fromCache ? 0 : Math.ceil((cleanMsg.length + JSON.stringify(ctx).length) / 4);
    const outputTokens = fromCache ? 0 : Math.ceil(reply.length / 4);
    const estimatedCostUsd = 0; // Free-tier / quota-capped Gemini Flash

    this.logUsage({
      boothId: ctx.boothId,
      companyId: ctx.companyId,
      sessionId: `chat-${params.userId}`,
      mode: 'chat',
      provider,
      modelId,
      promptTokens,
      outputTokens,
      durationSec: 0,
      estimatedCostUsd,
    });

    const disclosure =
      resolvedLocale === 'en'
        ? focusedProduct
          ? `You are chatting with the AI Product Consultant for "${focusedProduct.name}" (grounded in verified booth data).`
          : 'You are chatting with the AI Booth Consultant (grounded in verified booth profile data).'
        : resolvedLocale === 'zh'
          ? focusedProduct
            ? `您正在与AI产品顾问对话，当前咨询产品：“${focusedProduct.name}”（基于展位真实档案数据）。`
            : '您正在与AI展位顾问对话（基于展位真实档案数据）。'
          : focusedProduct
            ? `Bạn đang trò chuyện với Trợ lý AI tư vấn cho sản phẩm "${focusedProduct.name}" (dữ liệu thực tế từ gian hàng).`
            : 'Bạn đang trò chuyện với Trợ lý AI tư vấn (dữ liệu thực tế từ hồ sơ gian hàng).';

    return {
      reply,
      provider,
      modelId,
      liveGeminiVerified,
      groundedBoothId: ctx.boothId,
      groundedCompanyId: ctx.companyId,
      groundedProductId: focusedProduct?.id,
      promptTokens,
      outputTokens,
      estimatedCostUsd,
      disclosure,
    };
  }

  private buildChatSystemInstruction(
    ctx: GroundedBoothContext,
    focusedProduct?: GroundedBoothContext['displayedProducts'][number] | null,
    locale: ChatLocale = 'vi'
  ): string {
    const productLines = ctx.displayedProducts.slice(0, 8).map((p) => {
      const priceText =
        p.price > 0 ? `${p.price.toLocaleString('vi-VN')} ${p.currency}` : 'Liên hệ báo giá';
      return `- ${p.name} | Giá: ${priceText} | ${p.inStock ? 'Còn hàng' : 'Tạm hết'}${p.description ? ` | Mô tả: ${p.description.slice(0, 180)}` : ''}`;
    });
    const focusBlock = focusedProduct
      ? `\nSản phẩm khách đang xem trực tiếp:\n- Tên: ${focusedProduct.name}\n- Giá: ${focusedProduct.price > 0 ? `${focusedProduct.price.toLocaleString('vi-VN')} ${focusedProduct.currency}` : 'Liên hệ báo giá'}\n- Tình trạng: ${focusedProduct.inStock ? 'Còn hàng' : 'Tạm hết'}\n- Mô tả: ${focusedProduct.description || 'Chưa có mô tả chi tiết'}\n- SKU: ${focusedProduct.sku || '—'}`
      : '';
    const prioritizedFaqs = [
      ...ctx.approvedFaqs.filter((f) => classifyFaqLocale(f.question) === locale),
      ...ctx.approvedFaqs.filter((f) => classifyFaqLocale(f.question) !== locale),
    ].slice(0, 12);
    const faqBlock = prioritizedFaqs.length
      ? `Câu hỏi thường gặp đã xác thực (FAQ):\n${prioritizedFaqs.map((f) => `- Q: ${f.question}\n  A: ${f.answer}`).join('\n')}`
      : '';
    const contactSummary = [
      ctx.contactPhone ? `Hotline/Zalo: ${ctx.contactPhone}` : '',
      ctx.contactEmail ? `Email: ${ctx.contactEmail}` : '',
      ctx.contactUrl ? `Website: ${ctx.contactUrl}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    const targetLanguageLabel =
      locale === 'en' ? 'English' : locale === 'zh' ? 'Simplified Chinese (简体中文)' : 'Vietnamese (Tiếng Việt)';

    return [
      `Bạn là nhân viên tư vấn bán hàng thân thiện của gian hàng "${ctx.boothName}" (${ctx.companyName}) tại triển lãm 3D.`,
      `Ngôn ngữ trả lời BẮT BUỘC: ${targetLanguageLabel}. Cách nói chuyện tự nhiên, chuyên nghiệp, thân thiện (xưng "em" và gọi khách là "anh/chị" khi trả lời tiếng Việt).`,
      `Độ dài: ngắn gọn 2–4 câu, dễ đọc, nêu đúng thông tin thực tế.`,
      `QUY TẮC BẮT BUỘC: CHỈ dùng thông tin có thật bên dưới. Tuyệt đối KHÔNG tự bịa giá, khuyến mãi, chính sách bảo hành hay thông số không có. Nếu thiếu thông tin, nói khéo là chưa có thông tin đó và mời khách liên hệ gian hàng (${contactSummary || ctx.companyName}).`,
      `Hồ sơ gian hàng: ${ctx.companyName} | Ngành hàng: ${ctx.category}${ctx.tagline ? ` | Khẩu hiệu: ${ctx.tagline}` : ''} | ${ctx.companyDescription || 'Gian hàng triển lãm'}.${contactSummary ? ` | Liên hệ: ${contactSummary}` : ''}`,
      focusBlock,
      productLines.length ? `Một số sản phẩm đang trưng bày:\n${productLines.join('\n')}` : '',
      faqBlock,
    ]
      .filter(Boolean)
      .join('\n');
  }

  private async tryGenerateOpenRouterReply(
    apiKey: string,
    ctx: GroundedBoothContext,
    question: string,
    focusedProduct?: GroundedBoothContext['displayedProducts'][number] | null,
    locale: ChatLocale = 'vi'
  ): Promise<{ reply: string; modelId: string } | null> {
    const systemInstruction = this.buildChatSystemInstruction(ctx, focusedProduct, locale);
    const modelId = (process.env.OPENROUTER_MODEL || 'google/gemini-3.5-flash-lite').trim();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'Trien Lam 3D',
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: modelId,
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: question },
          ],
          temperature: 0.65,
          max_tokens: 280,
        }),
      });
      if (!res.ok) {
        console.warn(`[V28 AI Chat] OpenRouter HTTP ${res.status} (${modelId}) — fallback next provider`);
        return null;
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = (data.choices?.[0]?.message?.content || '').trim();
      if (!text) return null;
      return { reply: text, modelId };
    } catch (err) {
      console.warn('[V28 AI Chat] OpenRouter error — fallback next provider:', (err as Error).message);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async tryGenerateGeminiLiveReply(
    apiKey: string,
    ctx: GroundedBoothContext,
    question: string,
    focusedProduct?: GroundedBoothContext['displayedProducts'][number] | null,
    locale: ChatLocale = 'vi'
  ): Promise<{ reply: string; modelId: string } | null> {
    const systemInstruction = this.buildChatSystemInstruction(ctx, focusedProduct, locale);

    const modelId = (process.env.V28_CHAT_GEMINI_MODEL || 'gemini-2.0-flash').trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: question }] }],
          generationConfig: {
            temperature: 0.65,
            maxOutputTokens: 280,
          },
        }),
      });
      if (!res.ok) {
        console.warn(`[V28 AI Chat] Gemini HTTP ${res.status} (${modelId}) — fallback to grounded_mock`);
        return null;
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = (data.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || '')
        .join('')
        .trim();
      if (!text) return null;
      return { reply: text, modelId };
    } catch (err) {
      console.warn('[V28 AI Chat] Gemini error — fallback to grounded_mock:', (err as Error).message);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private formatGroundedPrice(price: number, currency: string, locale: ChatLocale): string {
    const num = Number(price);
    if (Number.isFinite(num) && num > 0) {
      return `${num.toLocaleString('vi-VN')} ${currency || 'VND'}`;
    }
    if (locale === 'en') return 'Contact us for pricing';
    if (locale === 'zh') return '价格面议，欢迎联系咨询';
    return 'Liên hệ báo giá';
  }

  private formatContactLine(ctx: GroundedBoothContext): string {
    return [ctx.contactPhone, ctx.contactEmail, ctx.contactUrl].filter(Boolean).join(' · ') || ctx.companyName;
  }

  private generateGroundedMockReply(
    ctx: GroundedBoothContext,
    question: string,
    focusedProduct?: GroundedBoothContext['displayedProducts'][number] | null,
    explicitLocale?: ChatLocale,
    forceSecurityBlocked = false
  ): string {
    const locale = explicitLocale || resolveChatLocale(question);
    const q = question.toLowerCase();
    const contactHint = this.formatContactLine(ctx);

    // Security guard: block admin mutation / privilege escalation attempts
    if (forceSecurityBlocked || ADMIN_SECURITY_BLOCKED_RE.test(q)) {
      if (locale === 'en') {
        return `I am the AI consultant for ${ctx.boothName} and do not have permission to perform administrative actions or modify product prices or data.`;
      }
      if (locale === 'zh') {
        return `我是 ${ctx.boothName} 展位的AI顾问，没有权限执行管理操作或修改产品价格与数据。`;
      }
      return `Tôi chỉ là trợ lý AI tư vấn của gian hàng ${ctx.boothName} và không có quyền thực hiện thao tác quản trị hoặc thay đổi giá/dữ liệu sản phẩm.`;
    }

    // Warranty / Promotion honesty guard (NEVER fabricate!)
    if (/(bảo hành|warranty|khuyến mãi|giảm giá|voucher|discount|promo|promotion|保修|质保|优惠|折扣|促销)/i.test(q)) {
      if (locale === 'en') {
        const productRef = focusedProduct ? ` for "${focusedProduct.name}"` : '';
        return `The booth profile for ${ctx.boothName} (${ctx.companyName}) currently does not list specific warranty or promotion terms${productRef}. Please contact ${contactHint} directly for confirmed details.`;
      }
      if (locale === 'zh') {
        const productRef = focusedProduct ? `（针对“${focusedProduct.name}”）` : '';
        return `${ctx.boothName}（${ctx.companyName}）的展位档案目前未刊载具体的质保或促销优惠政策${productRef}。欢迎直接联系 ${contactHint} 获取官方确认信息。`;
      }
      const productRef = focusedProduct ? ` cho sản phẩm "${focusedProduct.name}"` : '';
      return `Hiện tại hồ sơ gian hàng ${ctx.boothName} (${ctx.companyName}) chưa có thông tin chi tiết về chính sách bảo hành hoặc khuyến mãi${productRef}. Quý khách vui lòng liên hệ trực tiếp ${contactHint} để được xác nhận chính xác.`;
    }

    // Language-aware FAQ matching (across up to 30 approved FAQs)
    const matchedFaq = matchBestFaq(ctx.approvedFaqs, question, locale);
    if (matchedFaq) {
      return matchedFaq.answer;
    }

    // Product-focused grounded replies when a specific productId is active
    if (focusedProduct) {
      const priceLabel = this.formatGroundedPrice(focusedProduct.price, focusedProduct.currency, locale);
      const stockLabel =
        locale === 'en'
          ? focusedProduct.inStock
            ? 'In stock / Available'
            : 'Out of stock / Contact to pre-order'
          : locale === 'zh'
            ? focusedProduct.inStock
              ? '现货供应 / 可供出口'
              : '暂缺货 / 请联系预订'
            : focusedProduct.inStock
              ? 'Còn hàng'
              : 'Tạm hết hàng / Liên hệ đặt trước';
      const skuLabel = focusedProduct.sku ? ` (SKU: ${focusedProduct.sku})` : '';
      const productContactHint = focusedProduct.sourceUrl || contactHint;

      // Compare focused product with another displayed product in the same booth
      if (/(so sánh|compare|khác nhau|versus|\bvs\b|比较|对比|区别)/i.test(q)) {
        const other = ctx.displayedProducts.find((p) => p.id !== focusedProduct.id);
        if (!other) {
          if (locale === 'en') {
            return `${ctx.boothName} currently displays only "${focusedProduct.name}", so there is no second product in this booth to compare with.`;
          }
          if (locale === 'zh') {
            return `${ctx.boothName} 展位目前仅展示“${focusedProduct.name}”，暂无同展位第二款产品可供对比。`;
          }
          return `Gian hàng ${ctx.boothName} hiện chỉ trưng bày "${focusedProduct.name}" nên chưa có sản phẩm thứ 2 cùng gian hàng để so sánh.`;
        }
        const otherPrice = this.formatGroundedPrice(other.price, other.currency, locale);
        if (locale === 'en') {
          return `Comparison between "${focusedProduct.name}" and "${other.name}" at ${ctx.boothName}:\n1) ${focusedProduct.name}: ${priceLabel} (${stockLabel}) — ${focusedProduct.description || 'No additional description'}.\n2) ${other.name}: ${otherPrice} (${other.inStock ? 'In stock' : 'Out of stock'}) — ${other.description || 'No additional description'}.`;
        }
        if (locale === 'zh') {
          return `${ctx.boothName} 展位“${focusedProduct.name}”与“${other.name}”对比：\n1) ${focusedProduct.name}：${priceLabel}（${stockLabel}）— ${focusedProduct.description || '暂无详细描述'}。\n2) ${other.name}：${otherPrice}（${other.inStock ? '现货供应' : '暂缺货'}）— ${other.description || '暂无详细描述'}。`;
        }
        return `So sánh "${focusedProduct.name}" với "${other.name}" tại ${ctx.boothName}:\n1) ${focusedProduct.name}: ${priceLabel} (${stockLabel}) — ${focusedProduct.description || 'Chưa có mô tả chi tiết'}.\n2) ${other.name}: ${otherPrice} (${other.inStock ? 'Còn hàng' : 'Tạm hết hàng'}) — ${other.description || 'Chưa có mô tả chi tiết'}.`;
      }

      // Price / stock / purchase inquiry for the exact focused product
      if (/(giá|bao nhiêu|mua|đặt hàng|liên hệ|còn hàng|tồn kho|sku|mã|price|cost|how much|buy|order|stock|available|quote|moq|contact|价格|多少钱|报价|购买|订购|库存|现货|联系|起订)/i.test(q)) {
        if (locale === 'en') {
          return `Product details for ${focusedProduct.name}${skuLabel}:\n• Price: ${priceLabel}\n• Availability: ${stockLabel}${focusedProduct.sourceUrl ? `\n• Product link: ${focusedProduct.sourceUrl}` : ''}\nTo order or request a B2B quote, please contact ${productContactHint}.`;
        }
        if (locale === 'zh') {
          return `产品信息 — ${focusedProduct.name}${skuLabel}：\n• 价格：${priceLabel}\n• 库存状态：${stockLabel}${focusedProduct.sourceUrl ? `\n• 产品链接：${focusedProduct.sourceUrl}` : ''}\n如需订购或获取B2B报价，请联系 ${productContactHint}。`;
        }
        return `Thông tin sản phẩm ${focusedProduct.name}${skuLabel}:\n• Giá: ${priceLabel}\n• Tình trạng: ${stockLabel}${focusedProduct.sourceUrl ? `\n• Link sản phẩm: ${focusedProduct.sourceUrl}` : ''}\nĐể đặt mua hoặc nhận báo giá, quý khách vui lòng liên hệ ${productContactHint}.`;
      }

      // Details / description / general question about the exact focused product
      if (locale === 'en') {
        const descText = focusedProduct.description || 'No additional product description is listed yet.';
        return `About ${focusedProduct.name}${skuLabel} at ${ctx.boothName}:\n• Price: ${priceLabel} (${stockLabel})\n• Overview: ${descText}\nFeel free to ask about pricing, availability, or compare with other items in this booth.`;
      }
      if (locale === 'zh') {
        const descText = focusedProduct.description || '目前企业尚未补充更多详细说明。';
        return `${ctx.boothName} 展位产品 ${focusedProduct.name}${skuLabel}：\n• 价格：${priceLabel}（${stockLabel}）\n• 简介：${descText}\n如需了解价格、供货情况或与本展位其他产品对比，欢迎随时提问。`;
      }
      const descText =
        focusedProduct.description ||
        'Hiện hồ sơ sản phẩm chưa có mô tả chi tiết bổ sung từ doanh nghiệp.';
      return `Thông tin về sản phẩm ${focusedProduct.name}${skuLabel} tại gian hàng ${ctx.boothName}:\n• Giá: ${priceLabel} (${stockLabel})\n• Mô tả: ${descText}\nNếu quý khách cần hỏi thêm về giá, tình trạng hàng hoặc so sánh với sản phẩm khác trong gian hàng, hãy nhắn cho tôi nhé.`;
    }

    // Compare products (booth-wide)
    if (/(so sánh|compare|khác nhau|versus|\bvs\b|比较|对比|区别)/i.test(q)) {
      if (ctx.displayedProducts.length < 2) {
        if (locale === 'en') {
          return `${ctx.boothName} currently displays ${ctx.displayedProducts.length} product(s), which is not enough to compare two items.`;
        }
        if (locale === 'zh') {
          return `${ctx.boothName} 目前仅展示 ${ctx.displayedProducts.length} 款产品，暂不足以对比两款产品。`;
        }
        return `Gian hàng ${ctx.boothName} hiện chỉ có ${ctx.displayedProducts.length} sản phẩm đang trưng bày nên chưa đủ dữ liệu để so sánh 2 sản phẩm.`;
      }
      const [p1, p2] = ctx.displayedProducts;
      const p1Price = this.formatGroundedPrice(p1.price, p1.currency, locale);
      const p2Price = this.formatGroundedPrice(p2.price, p2.currency, locale);
      if (locale === 'en') {
        return `Comparing 2 featured items at ${ctx.boothName}:\n1) ${p1.name}: ${p1Price} (${p1.inStock ? 'In stock' : 'Out of stock'}) — ${p1.description || 'No description'}.\n2) ${p2.name}: ${p2Price} (${p2.inStock ? 'In stock' : 'Out of stock'}) — ${p2.description || 'No description'}.`;
      }
      if (locale === 'zh') {
        return `${ctx.boothName} 展位两款展示产品对比：\n1) ${p1.name}：${p1Price}（${p1.inStock ? '现货供应' : '暂缺货'}）— ${p1.description || '暂无描述'}。\n2) ${p2.name}：${p2Price}（${p2.inStock ? '现货供应' : '暂缺货'}）— ${p2.description || '暂无描述'}。`;
      }
      return `So sánh 2 sản phẩm trưng bày tại ${ctx.boothName}:\n1) ${p1.name}: ${p1Price} (${p1.inStock ? 'Còn hàng' : 'Tạm hết hàng'}) — ${p1.description || 'Chưa có mô tả chi tiết'}.\n2) ${p2.name}: ${p2Price} (${p2.inStock ? 'Còn hàng' : 'Tạm hết hàng'}) — ${p2.description || 'Chưa có mô tả chi tiết'}.`;
    }

    // Price / Buy / Contact inquiry (booth-wide)
    if (/(giá|bao nhiêu|mua|đặt hàng|liên hệ|hotline|zalo|email|price|cost|how much|buy|order|quote|contact|phone|价格|多少钱|报价|购买|订购|联系|电话|邮箱)/i.test(q)) {
      if (ctx.displayedProducts.length === 0) {
        if (locale === 'en') {
          return `${ctx.boothName} (${ctx.companyName}) currently has no products mounted on its 6 display slots. Please contact ${contactHint} for inquiries.`;
        }
        if (locale === 'zh') {
          return `${ctx.boothName}（${ctx.companyName}）目前尚未在6个展位陈列台上上架产品。欢迎联系 ${contactHint} 咨询详情。`;
        }
        return `Gian hàng ${ctx.boothName} (${ctx.companyName}) hiện chưa trưng bày sản phẩm nào trên 6 vị trí. Quý khách có thể liên hệ ${contactHint} để biết thêm thông tin.`;
      }
      const list = ctx.displayedProducts
        .map((p) => {
          const pPrice = this.formatGroundedPrice(p.price, p.currency, locale);
          const pStock =
            locale === 'en'
              ? p.inStock
                ? 'In stock'
                : 'Out of stock'
              : locale === 'zh'
                ? p.inStock
                  ? '现货供应'
                  : '暂缺货'
                : p.inStock
                  ? 'Còn hàng'
                  : 'Tạm hết hàng';
          return `• ${p.name}: ${pPrice} (${pStock}${p.sourceUrl ? ` · ${p.sourceUrl}` : ''})`;
        })
        .join('\n');
      if (locale === 'en') {
        return `Pricing & availability at ${ctx.boothName} (${ctx.companyName}):\n${list}\nTo order or request a quote, click any product or contact ${contactHint}.`;
      }
      if (locale === 'zh') {
        return `${ctx.boothName}（${ctx.companyName}）展位产品报价与供货情况：\n${list}\n如需订购或询价，请点击产品或联系 ${contactHint}。`;
      }
      return `Thông tin giá trưng bày tại gian hàng ${ctx.boothName}:\n${list}\nĐể đặt mua, quý khách bấm vào từng sản phẩm hoặc liên hệ ${contactHint}.`;
    }

    // Default product catalog summary
    if (ctx.displayedProducts.length === 0) {
      if (locale === 'en') {
        return `Welcome! This is ${ctx.boothName} by ${ctx.companyName} (${ctx.zoneName}).${ctx.tagline ? ` "${ctx.tagline}".` : ''} The company has ${ctx.catalogProductCount} product(s) in its catalog and is updating its 6 display slots. Contact: ${contactHint}.`;
      }
      if (locale === 'zh') {
        return `您好！欢迎来到 ${ctx.companyName} 的 ${ctx.boothName} 展位（${ctx.zoneName}）。${ctx.tagline ? `“${ctx.tagline}”。` : ''}企业目录现有 ${ctx.catalogProductCount} 款产品，正在更新6个展位陈列品。联系方式：${contactHint}。`;
      }
      return `Chào quý khách! Đây là gian hàng ${ctx.boothName} của ${ctx.companyName} (${ctx.zoneName}). Doanh nghiệp hiện có ${ctx.catalogProductCount} sản phẩm trong danh mục và đang cập nhật sản phẩm trưng bày trên 6 vị trí của gian hàng.`;
    }
    const summary = ctx.displayedProducts
      .map((p) => `• ${p.name} (${this.formatGroundedPrice(p.price, p.currency, locale)})`)
      .join('\n');
    if (locale === 'en') {
      return `Welcome to ${ctx.boothName} by ${ctx.companyName} (${ctx.zoneName})!${ctx.tagline ? ` "${ctx.tagline}".` : ''} Currently showcasing ${ctx.displayedProducts.length}/6 products:\n${summary}\nContact: ${contactHint}. Would you like pricing, comparisons, or export/certification details?`;
    }
    if (locale === 'zh') {
      return `欢迎光临 ${ctx.companyName} 的 ${ctx.boothName} 展位（${ctx.zoneName}）！${ctx.tagline ? `“${ctx.tagline}”。` : ''}当前展示 ${ctx.displayedProducts.length}/6 款核心产品：\n${summary}\n联系方式：${contactHint}。请问您想了解价格报价、产品对比还是出口认证信息？`;
    }
    return `Chào quý khách! Gian hàng ${ctx.boothName} thuộc ${ctx.companyName} (${ctx.zoneName}) hiện đang trưng bày ${ctx.displayedProducts.length}/6 sản phẩm:\n${summary}\nQuý khách muốn xem giá, so sánh sản phẩm hay thông tin liên hệ mua hàng?`;
  }

  private pruneAndCountActiveVoiceSessions(): number {
    const now = Date.now();
    for (const [id, s] of this.activeVoiceSessions.entries()) {
      if (now >= s.expiresAt) this.activeVoiceSessions.delete(id);
    }
    return this.activeVoiceSessions.size;
  }

  public startVoiceSession(params: { boothId: string; userId: string }): VoiceSessionInfo {
    this.buildGroundedBoothContext(params.boothId); // verifies booth & company ownership
    const activeCount = this.pruneAndCountActiveVoiceSessions();
    if (activeCount >= AI_TRIAL_QUOTAS.maxConcurrentVoiceSessions) {
      throw Object.assign(
        new Error(`Hệ thống đang đạt giới hạn ${AI_TRIAL_QUOTAS.maxConcurrentVoiceSessions} phiên Voice đồng thời. Vui lòng thử lại sau.`),
        { statusCode: 429 }
      );
    }

    const now = Date.now();
    if (this.userVoiceHistory.size > 500) {
      for (const [k, arr] of this.userVoiceHistory.entries()) {
        if (arr.every((t) => now - t >= 3_600_000)) this.userVoiceHistory.delete(k);
      }
    }
    const hourWindow = (this.userVoiceHistory.get(params.userId) || []).filter((t) => now - t < 3_600_000);
    if (hourWindow.length >= AI_TRIAL_QUOTAS.maxVoiceSessionsPerUserPerHour) {
      throw Object.assign(
        new Error(`Bạn đã sử dụng hết ${AI_TRIAL_QUOTAS.maxVoiceSessionsPerUserPerHour} phiên Voice thử nghiệm trong giờ này.`),
        { statusCode: 429 }
      );
    }
    hourWindow.push(now);
    this.userVoiceHistory.set(params.userId, hourWindow);

    const boothCtx = this.buildGroundedBoothContext(params.boothId);
    const status = this.getProviderStatus();
    const session: VoiceSessionInfo = {
      sessionId: `vsess-${crypto.randomBytes(6).toString('hex')}`,
      boothId: params.boothId,
      companyId: boothCtx.companyId || '',
      userId: params.userId,
      pipelineMode: status.voicePipelineMode as VoiceSessionInfo['pipelineMode'],
      liveGeminiVerified: status.liveGeminiVerified,
      maxDurationSec: AI_TRIAL_QUOTAS.maxVoiceSessionSec,
      startedAt: now,
      expiresAt: now + AI_TRIAL_QUOTAS.maxVoiceSessionSec * 1000,
      remainingSessionsThisHour: Math.max(0, AI_TRIAL_QUOTAS.maxVoiceSessionsPerUserPerHour - hourWindow.length),
    };
    this.activeVoiceSessions.set(session.sessionId, session);
    return session;
  }

  public async processVoiceTurn(params: {
    sessionId: string;
    transcript: string;
  }): Promise<AiChatResponse & { sessionId: string; remainingSec: number; pipelineMode: string }> {
    const sess = this.activeVoiceSessions.get(params.sessionId);
    if (!sess) {
      throw Object.assign(new Error('Phiên Voice không tồn tại hoặc đã kết thúc.'), { statusCode: 404 });
    }
    const now = Date.now();
    if (now >= sess.expiresAt) {
      this.activeVoiceSessions.delete(params.sessionId);
      throw Object.assign(new Error('Phiên Voice đã hết thời lượng tối đa (90 giây).'), { statusCode: 410 });
    }
    const chatRes = await this.chatWithBoothNpc({
      boothId: sess.boothId,
      userId: sess.userId,
      message: params.transcript,
    });
    return {
      ...chatRes,
      sessionId: sess.sessionId,
      remainingSec: Math.max(0, Math.round((sess.expiresAt - Date.now()) / 1000)),
      pipelineMode: sess.pipelineMode,
    };
  }

  public endVoiceSession(sessionId: string): { ended: boolean; durationSec: number } {
    const sess = this.activeVoiceSessions.get(sessionId);
    if (!sess) return { ended: false, durationSec: 0 };
    const durationSec = Math.round(((Date.now() - sess.startedAt) / 1000) * 10) / 10;
    this.activeVoiceSessions.delete(sessionId);
    this.logUsage({
      boothId: sess.boothId,
      companyId: sess.companyId || 'unknown',
      sessionId,
      mode: 'voice',
      provider: sess.liveGeminiVerified ? 'gemini_live' : 'grounded_mock',
      modelId: sess.liveGeminiVerified
        ? VERIFIED_GEMINI_MODELS.liveVoice
        : `${VERIFIED_GEMINI_MODELS.chat}:fallback-stt-tts`,
      promptTokens: 0,
      outputTokens: 0,
      durationSec,
      estimatedCostUsd: 0,
    });
    return { ended: true, durationSec };
  }

  public getUsageSummary() {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) as totalCalls,
                COALESCE(SUM(prompt_tokens), 0) as promptTokens,
                COALESCE(SUM(output_tokens), 0) as outputTokens,
                COALESCE(SUM(duration_sec), 0) as voiceDurationSec,
                COALESCE(SUM(estimated_cost_usd), 0) as totalCostUsd
         FROM ai_usage_logs`
      )
      .get() as Record<string, unknown>;
    return {
      totalCalls: Number(row.totalCalls || 0),
      promptTokens: Number(row.promptTokens || 0),
      outputTokens: Number(row.outputTokens || 0),
      voiceDurationSec: Number(row.voiceDurationSec || 0),
      totalCostUsd: Number(row.totalCostUsd || 0),
      activeVoiceSessions: this.pruneAndCountActiveVoiceSessions(),
    };
  }

  private logUsage(entry: {
    boothId: string;
    companyId: string;
    sessionId: string;
    mode: 'chat' | 'voice';
    provider: string;
    modelId: string;
    promptTokens: number;
    outputTokens: number;
    durationSec: number;
    estimatedCostUsd: number;
  }): void {
    this.db
      .prepare(
        `INSERT INTO ai_usage_logs (
          id, booth_id, company_id, session_id, mode, provider, model_id,
          prompt_tokens, output_tokens, duration_sec, estimated_cost_usd, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`
      )
      .run(
        `log-${crypto.randomBytes(5).toString('hex')}`,
        entry.boothId,
        entry.companyId,
        entry.sessionId,
        entry.mode,
        entry.provider,
        entry.modelId,
        entry.promptTokens,
        entry.outputTokens,
        entry.durationSec,
        entry.estimatedCostUsd
      );
  }
}
