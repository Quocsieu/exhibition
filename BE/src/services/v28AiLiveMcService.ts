import crypto from 'node:crypto';
import type { V28CatalogDatabase } from '../database/v28Database.js';
import type { V28AudioCacheService } from './v28/audioCacheService.js';
import { resolveRegionalVoicePreset } from './v28/tts/regionalVoicePresets.js';

type V28Product = ReturnType<V28CatalogDatabase['listProducts']>['items'][number];

export type AiLiveLanguage = 'vi-south' | 'vi-north' | 'en' | 'zh' | 'ko' | 'th';

export const AI_LIVE_LANGUAGES: Array<{
  code: AiLiveLanguage;
  label: string;
  speechLang: string;
  edgeVoiceId: string;
  ttsStyle?: string;
}> = [
    { code: 'vi-south', label: 'Tiếng Việt (Miền Nam)', speechLang: 'vi-VN', edgeVoiceId: 'vi-VN-NamMinhNeural' },
    { code: 'vi-north', label: 'Tiếng Việt (Miền Bắc)', speechLang: 'vi-VN', edgeVoiceId: 'vi-VN-HoaiMyNeural' },
    {
      code: 'en',
      label: 'English',
      speechLang: 'en-US',
      edgeVoiceId: 'en-US-JennyNeural',
      ttsStyle: 'Fluent US English female host. Read verbatim, never translate.',
    },
    {
      code: 'zh',
      label: '中文 (Chinese)',
      speechLang: 'zh-CN',
      edgeVoiceId: 'zh-CN-XiaoxiaoNeural',
      ttsStyle: 'Fluent Mandarin Chinese female host. Read verbatim, never translate.',
    },
    {
      code: 'ko',
      label: '한국어 (Korean)',
      speechLang: 'ko-KR',
      edgeVoiceId: 'ko-KR-SunHiNeural',
      ttsStyle: 'Fluent Korean female host. Read verbatim, never translate.',
    },
    {
      code: 'th',
      label: 'ภาษาไทย (Thai)',
      speechLang: 'th-TH',
      edgeVoiceId: 'th-TH-PremwadeeNeural',
      ttsStyle: 'Fluent Thai female host. Read verbatim, never translate.',
    },
  ];

export interface AiLiveLoopItem {
  itemKey: string;
  productId: string | null;
  productName: string;
  scriptText: string;
  language: AiLiveLanguage;
  audioUrl: string | null;
  cached: boolean;
}

export interface AiLiveAskResult {
  answerText: string;
  detectedLanguage: AiLiveLanguage;
  audioUrl: string | null;
  commentId: string;
  matchedProductId: string | null;
}

const TRANSLATION_TARGET_MAP: Record<AiLiveLanguage, string | null> = {
  'vi-south': null,
  'vi-north': null,
  en: 'en',
  zh: 'zh-CN',
  ko: 'ko',
  th: 'th',
};

const translationMemoryCache = new Map<string, string>();

async function translateTextFromVi(text: string, targetLang: AiLiveLanguage): Promise<string> {
  const tl = TRANSLATION_TARGET_MAP[targetLang];
  const clean = String(text || '').trim();
  if (!tl || !clean || process.env.VITEST) return clean;

  const cacheKey = `${tl}::${clean}`;
  const cached = translationMemoryCache.get(cacheKey);
  if (cached) return cached;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2200);
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=vi&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(clean)}`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return clean;
    const json = (await res.json()) as unknown;
    if (Array.isArray(json) && Array.isArray(json[0])) {
      const translated = (json[0] as Array<unknown>)
        .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
        .join('')
        .trim();
      if (translated) {
        if (translationMemoryCache.size > 2000) translationMemoryCache.clear();
        translationMemoryCache.set(cacheKey, translated);
        return translated;
      }
    }
  } catch {
    // Fallback gracefully to original text if offline
  }
  return clean;
}

export function normalizeAiLiveLanguage(raw?: string): AiLiveLanguage {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'vi-north' || val === 'en' || val === 'zh' || val === 'ko' || val === 'th') {
    return val;
  }
  return 'vi-south';
}

export function detectVisitorLanguage(text: string, fallback: AiLiveLanguage = 'vi-south'): AiLiveLanguage {
  if (/[\u4e00-\u9fff]/.test(text)) return 'zh';
  if (/[\uac00-\ud7af\u1100-\u11ff]/.test(text)) return 'ko';
  if (/[\u0e00-\u0e7f]/.test(text)) return 'th';
  // Check English if ASCII-only and contains common English words
  if (/^[\x20-\x7e]+$/.test(text) && /\b(how|much|price|what|hello|hi|buy|ship|discount|order|this|is)\b/i.test(text)) {
    return 'en';
  }
  return fallback;
}

function formatPriceText(product: V28Product, lang: AiLiveLanguage): string {
  const numPrice = Number(product.price);
  if (!Number.isFinite(numPrice) || !(numPrice > 0)) {
    switch (lang) {
      case 'en':
        return 'contact us for pricing';
      case 'zh':
        return '面议（欢迎联系咨询）';
      case 'ko':
        return '가격 문의';
      case 'th':
        return 'กรุณาสอบถามราคา';
      default:
        return 'liên hệ để nhận báo giá';
    }
  }
  const formatted = numPrice.toLocaleString('vi-VN');
  const cur = (product.currency || 'VND').toUpperCase();
  if (lang === 'en') return `${formatted} ${cur}`;
  if (lang === 'zh') return `${formatted} ${cur === 'VND' ? '越南盾' : cur}`;
  if (lang === 'ko') return `${formatted} ${cur}`;
  if (lang === 'th') return `${formatted} ${cur}`;
  return `${formatted} đồng`;
}

export function buildProductLoopScript(
  shopName: string,
  product: V28Product,
  lang: AiLiveLanguage,
  variantIndex = 0
): string {
  const priceStr = formatPriceText(product, lang);
  const desc = (product.description || '').trim().slice(0, 320);
  const v = Math.abs(variantIndex) % 5;
  switch (lang) {
    case 'en': {
      const templates = [
        `Welcome to ${shopName}! First up, check out ${product.name}, priced at ${priceStr}. ${desc}`,
        `Next on our table is ${product.name} for ${priceStr}. ${desc} Tap the item to explore more!`,
        `Another favorite today: ${product.name}, just ${priceStr}. ${desc}`,
        `Looking for something special? Take a closer look at ${product.name} at ${priceStr}. ${desc}`,
        `Don't miss ${product.name} — available right now for ${priceStr}. ${desc}`,
      ];
      return templates[v];
    }
    case 'zh': {
      const templates = [
        `欢迎来到${shopName}！首先为您介绍${product.name}，价格${priceStr}。${desc}`,
        `接下来看看这款人气好物：${product.name}，只需${priceStr}。${desc} 点击商品即可查看详情！`,
        `再为您推荐一个热销款——${product.name}，售价${priceStr}。${desc}`,
        `想挑特色伴手礼的话，千万别错过${product.name}，${priceStr}就能带回家。${desc}`,
        `压轴亮点来了：${product.name}，现价${priceStr}。${desc} 喜欢可以直接下单哦！`,
      ];
      return templates[v];
    }
    case 'ko':
      return `${shopName} 부스에 오신 것을 환영합니다. 추천 상품 ${product.name}, 가격은 ${priceStr}입니다. ${desc}`;
    case 'th':
      return `ยินดีต้อนรับสู่ร้าน ${shopName} ขอแนะนำสินค้า ${product.name} ราคา ${priceStr} ${desc}`;
    case 'vi-north':
      return `Xin chào quý khách đến với ${shopName}. Giới thiệu sản phẩm ${product.name}, giá ${priceStr}. ${desc}`;
    case 'vi-south':
    default:
      return `Chào mừng cô chú anh chị đến với ${shopName}! Mời mình tham khảo ${product.name}, giá chỉ ${priceStr}. ${desc}`;
  }
}

function buildGroundedAnswer(
  visitorName: string,
  question: string,
  shopName: string,
  products: V28Product[],
  lang: AiLiveLanguage
): { answerText: string; matchedProduct: V28Product | null } {
  const qLower = question.toLowerCase();
  const matchedProduct =
    products.find((p) =>
      p.name
        .toLowerCase()
        .split(/\s+/)
        .some((word) => word.length >= 3 && qLower.includes(word))
    ) ||
    products[0] ||
    null;

  const prodName = matchedProduct?.name || shopName;
  const priceStr = matchedProduct ? formatPriceText(matchedProduct, lang) : '';

  switch (lang) {
    case 'en':
      return {
        matchedProduct,
        answerText: matchedProduct
          ? `Hi ${visitorName}! Thanks for asking ${shopName}. ${prodName} is currently ${priceStr} and available for direct order right here.`
          : `Hi ${visitorName}! Welcome to ${shopName}. Let us know which product you would like to check!`,
      };
    case 'zh':
      return {
        matchedProduct,
        answerText: matchedProduct
          ? `您好 ${visitorName}！感谢咨询${shopName}。${prodName}目前价格为 ${priceStr}，欢迎在直播间下单。`
          : `您好 ${visitorName}！欢迎来到${shopName}，请问您想了解哪款产品？`,
      };
    case 'ko':
      return {
        matchedProduct,
        answerText: matchedProduct
          ? `안녕하세요 ${visitorName}님! ${shopName}입니다. ${prodName} 상품 가격은 ${priceStr}이며 바로 주문 가능합니다.`
          : `안녕하세요 ${visitorName}님! ${shopName}에 오신 것을 환영합니다.`,
      };
    case 'th':
      return {
        matchedProduct,
        answerText: matchedProduct
          ? `สวัสดีคุณ ${visitorName} ค่ะ ร้าน ${shopName} ขอแจ้งว่า ${prodName} ราคา ${priceStr} พร้อมจัดส่งค่ะ`
          : `สวัสดีคุณ ${visitorName} ค่ะ ยินดีต้อนรับสู่ร้าน ${shopName} ค่ะ`,
      };
    case 'vi-north':
      return {
        matchedProduct,
        answerText: matchedProduct
          ? `Xin chào ${visitorName}, cảm ơn bạn đã quan tâm tới ${shopName}. Sản phẩm ${prodName} hiện có giá ${priceStr}, sẵn hàng giao ngay ạ.`
          : `Xin chào ${visitorName}, mời bạn xem các sản phẩm nổi bật của ${shopName} ạ.`,
      };
    case 'vi-south':
    default:
      return {
        matchedProduct,
        answerText: matchedProduct
          ? `Dạ chào ${visitorName} nha! ${shopName} báo giá ${prodName} là ${priceStr}, hàng chuẩn sẵn sàng chốt đơn ngay trên live ạ!`
          : `Dạ chào ${visitorName} nha! Mời mình xem các sản phẩm của ${shopName} ạ!`,
      };
  }
}

export class V28AiLiveMcService {
  private readonly loopAudioCache = new Map<string, string>();
  private readonly askRateMap = new Map<string, number[]>();

  constructor(
    private readonly db: V28CatalogDatabase,
    private readonly audioCacheService?: V28AudioCacheService
  ) { }

  async getBoothLoop(boothId: string, rawLang?: string): Promise<{
    boothId: string;
    language: AiLiveLanguage;
    items: AiLiveLoopItem[];
  }> {
    const booth = this.db.getBoothById(boothId);
    if (!booth) {
      throw Object.assign(new Error(`Gian hàng '${boothId}' không tồn tại.`), { statusCode: 404 });
    }
    const language = normalizeAiLiveLanguage(rawLang);
    const company = booth.companyId ? this.db.getCompanyById(booth.companyId) : null;
    const shopName = company?.name || booth.name;
    const products = booth.companyId
      ? this.db.listProducts({ companyId: booth.companyId, status: 'active', limit: 20 }).items
      : [];

    const logicalVoiceId =
      language === 'vi-north' ? 'vi-north' : language === 'vi-south' ? 'vi-south' : undefined;
    const exactSlotKey = logicalVoiceId ? `ai_live_${language}` : `ai_live_v3_${language}`;
    const hasDiacriticVi = (text: string) => {
      const stripped = text.replaceAll(shopName, '').replaceAll(booth.name, '');
      const viWordMatches = stripped.match(
        /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]+/gi
      );
      return Boolean(viWordMatches && viWordMatches.length >= 3);
    };

    // Priority 1a: Resolve pre-cached audio & offline native transcripts from DB BEFORE calling external translate API
    const preResolvedMap = new Map<string, { audioUrl: string; transcript: string }>();
    if (this.audioCacheService && products.length > 0) {
      await Promise.all(
        products.map(async (p) => {
          try {
            const existingAiLive = await this.audioCacheService!.resolveAudioFirst({
              entityType: 'product',
              entityId: p.id,
              slotKey: exactSlotKey,
              logicalVoiceId,
            });
            const matchedExactAiLive =
              existingAiLive?.asset?.slotKey === exactSlotKey ? existingAiLive : null;
            const existingProductVoice =
              matchedExactAiLive ||
              (logicalVoiceId
                ? await this.audioCacheService!.resolveAudioFirst({
                    entityType: 'product',
                    entityId: p.id,
                    logicalVoiceId,
                  })
                : null);
            const candidateTranscript = existingProductVoice?.asset?.transcript?.trim() || '';
            const hasStaleVietnamese =
              Boolean(TRANSLATION_TARGET_MAP[language]) && hasDiacriticVi(candidateTranscript);
            if (existingProductVoice?.asset?.audioUrl && !hasStaleVietnamese) {
              preResolvedMap.set(p.id, {
                audioUrl: existingProductVoice.asset.audioUrl,
                transcript: candidateTranscript,
              });
            }
          } catch {
            // ignore lookup errors
          }
        })
      );
    }

    // Translate only remaining items lacking pre-cached non-VI transcripts
    const translatedProductMap = new Map<string, { name: string; description: string }>();
    const needTranslate = products.filter((p) => {
      if (!TRANSLATION_TARGET_MAP[language]) return false;
      const pre = preResolvedMap.get(p.id);
      return !(pre && pre.transcript);
    });
    if (needTranslate.length > 0) {
      await Promise.all(
        needTranslate.map(async (p) => {
          const [tName, tDesc] = await Promise.all([
            translateTextFromVi(p.name, language),
            p.description ? translateTextFromVi(p.description.slice(0, 140), language) : Promise.resolve(''),
          ]);
          translatedProductMap.set(p.id, { name: tName, description: tDesc });
        })
      );
    }

    const items: AiLiveLoopItem[] = [];
    const displayShopName =
      TRANSLATION_TARGET_MAP[language] && needTranslate.length > 0
        ? await translateTextFromVi(shopName, language)
        : shopName;
    for (let idx = 0; idx < products.length; idx++) {
      const p = products[idx];
      const pre = preResolvedMap.get(p.id);
      const tr = translatedProductMap.get(p.id);
      let scriptText = pre?.transcript && TRANSLATION_TARGET_MAP[language]
        ? pre.transcript
        : tr
          ? buildProductLoopScript(displayShopName, { ...p, name: tr.name, description: tr.description }, language, idx)
          : buildProductLoopScript(displayShopName, p, language, idx);
      const hash = crypto.createHash('sha1').update(`${boothId}:${p.id}:${language}:${scriptText}`).digest('hex').slice(0, 12);
      const cacheKey = `${boothId}:${p.id}:${language}:${hash}`;
      let audioUrl = pre?.audioUrl || this.loopAudioCache.get(cacheKey) || null;
      let cached = Boolean(audioUrl);
      if (audioUrl) {
        this.loopAudioCache.set(cacheKey, audioUrl);
      }

      items.push({
        itemKey: `${p.id}-${language}`,
        productId: p.id,
        productName: p.name,
        scriptText,
        language,
        audioUrl,
        cached,
      });
    }

    return { boothId, language, items };
  }

  async synthesizeLoopItemAudio(
    boothId: string,
    productId: string,
    rawLang?: string
  ): Promise<{ audioUrl: string | null; scriptText: string; cached: boolean }> {
    const booth = this.db.getBoothById(boothId);
    if (!booth) {
      throw Object.assign(new Error(`Gian hàng '${boothId}' không tồn tại.`), { statusCode: 404 });
    }
    const product = this.db.getProductById(productId);
    if (!product) {
      throw Object.assign(new Error(`Sản phẩm '${productId}' không tồn tại.`), { statusCode: 404 });
    }
    const language = normalizeAiLiveLanguage(rawLang);
    const company = booth.companyId ? this.db.getCompanyById(booth.companyId) : null;
    const shopName = company?.name || booth.name;
    const variantIdx = Array.from(product.id).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

    const logicalVoiceId =
      language === 'vi-north' ? 'vi-north' : language === 'vi-south' ? 'vi-south' : undefined;
    const isVietnameseRegional = Boolean(logicalVoiceId);
    const exactSlotKey = isVietnameseRegional ? `ai_live_${language}` : `ai_live_v3_${language}`;

    // Priority 1: Serve pre-cached audio + native offline transcript directly (0ms, works offline)
    if (this.audioCacheService) {
      try {
        const existingAiLive = await this.audioCacheService.resolveAudioFirst({
          entityType: 'product',
          entityId: product.id,
          slotKey: exactSlotKey,
          logicalVoiceId,
        });
        const matchedExactAiLive =
          existingAiLive?.asset?.slotKey === exactSlotKey ? existingAiLive : null;
        const existingProductVoice =
          matchedExactAiLive ||
          (logicalVoiceId
            ? await this.audioCacheService.resolveAudioFirst({
                entityType: 'product',
                entityId: product.id,
                logicalVoiceId,
              })
            : null);
        const candidateTranscript = existingProductVoice?.asset?.transcript?.trim() || '';
        const stripped = candidateTranscript.replaceAll(shopName, '').replaceAll(booth.name, '');
        const viWordMatches = stripped.match(
          /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]+/gi
        );
        const hasStaleVietnamese =
          Boolean(TRANSLATION_TARGET_MAP[language]) && Boolean(viWordMatches && viWordMatches.length >= 3);
        if (existingProductVoice?.asset?.audioUrl && !hasStaleVietnamese) {
          const finalScript =
            candidateTranscript || buildProductLoopScript(shopName, product, language, variantIdx);
          return { audioUrl: existingProductVoice.asset.audioUrl, scriptText: finalScript, cached: true };
        }
      } catch {
        // continue to synthesis
      }
    }

    let scriptText = buildProductLoopScript(shopName, product, language, variantIdx);
    if (TRANSLATION_TARGET_MAP[language]) {
      const [tShop, tName, tDesc] = await Promise.all([
        translateTextFromVi(shopName, language),
        translateTextFromVi(product.name, language),
        product.description ? translateTextFromVi(product.description.slice(0, 320), language) : Promise.resolve(''),
      ]);
      scriptText = buildProductLoopScript(tShop, { ...product, name: tName, description: tDesc }, language, variantIdx);
    }
    const hash = crypto.createHash('sha1').update(`${boothId}:${product.id}:${language}:${scriptText}`).digest('hex').slice(0, 12);
    const cacheKey = `${boothId}:${product.id}:${language}:${hash}`;
    const memHit = this.loopAudioCache.get(cacheKey);
    if (memHit) return { audioUrl: memHit, scriptText, cached: true };

    if (!this.audioCacheService) return { audioUrl: null, scriptText, cached: false };
    const langMeta = AI_LIVE_LANGUAGES.find((l) => l.code === language);
    const regionalPreset = logicalVoiceId ? resolveRegionalVoicePreset(logicalVoiceId) : null;
    const ttsCfg = this.audioCacheService.getTtsConfigSnapshot();
    const edgeAvailable =
      ttsCfg.edgeUnofficialEnabled || (ttsCfg.azureSpeechKey.length > 8 && ttsCfg.azureSpeechRegion.length > 1);
    const preferredProvider = isVietnameseRegional ? 'gemini' : edgeAvailable ? 'edge' : 'gemini';
    const targetVoiceId = isVietnameseRegional
      ? regionalPreset?.providerVoiceId || 'Aoede'
      : edgeAvailable
        ? langMeta?.edgeVoiceId
        : 'Aoede';

    try {
      const synth = await this.audioCacheService.synthesizeRealtimeCached({
        text: scriptText,
        entityType: 'product',
        entityId: product.id,
        slotKey: exactSlotKey,
        language: langMeta?.speechLang || 'vi-VN',
        logicalVoiceId,
        voiceId: targetVoiceId,
        style: isVietnameseRegional ? regionalPreset?.style : langMeta?.ttsStyle,
        preferredProvider,
        allowFallback: true,
        bypassPermissionCooldown: true,
      });
      const url = synth?.asset?.audioUrl || null;
      if (url) this.loopAudioCache.set(cacheKey, url);
      return { audioUrl: url, scriptText, cached: Boolean(synth?.cacheHit) };
    } catch {
      return { audioUrl: null, scriptText, cached: false };
    }
  }

  async askQuestion(
    boothId: string,
    input: { visitorName: string; question: string; language?: string; clientIp?: string }
  ): Promise<AiLiveAskResult> {
    const booth = this.db.getBoothById(boothId);
    if (!booth) {
      throw Object.assign(new Error(`Gian hàng '${boothId}' không tồn tại.`), { statusCode: 404 });
    }

    const clean = (s: string) => s.replace(/<[^>]*>/g, '').trim();
    const visitorName = clean(input.visitorName || 'Khách').slice(0, 60) || 'Khách';
    const question = clean(input.question || '').slice(0, 400);
    if (!question) {
      throw Object.assign(new Error('Vui lòng nhập câu hỏi.'), { statusCode: 400 });
    }

    // Rate limit guard: max 12 questions per minute per (boothId, clientIp)
    const rateKey = `${boothId}::${input.clientIp || 'anon'}`;
    const now = Date.now();
    const recent = (this.askRateMap.get(rateKey) || []).filter((ts) => now - ts < 60_000);
    if (recent.length >= 12) {
      throw Object.assign(new Error('Bạn đang hỏi quá nhanh, vui lòng đợi vài giây.'), { statusCode: 429 });
    }
    recent.push(now);
    this.askRateMap.set(rateKey, recent);

    const fallbackLang = normalizeAiLiveLanguage(input.language);
    const detectedLanguage = input.language
      ? fallbackLang
      : detectVisitorLanguage(question, fallbackLang);
    const company = booth.companyId ? this.db.getCompanyById(booth.companyId) : null;
    const shopName = company?.name || booth.name;
    const products = booth.companyId
      ? this.db.listProducts({ companyId: booth.companyId, status: 'active', limit: 50 }).items
      : [];

    const grounded = buildGroundedAnswer(
      visitorName,
      question,
      shopName,
      products,
      detectedLanguage
    );
    const matchedProduct = grounded.matchedProduct;
    let answerText = grounded.answerText;
    if (TRANSLATION_TARGET_MAP[detectedLanguage] && matchedProduct) {
      const translatedProdName = await translateTextFromVi(matchedProduct.name, detectedLanguage);
      answerText = buildGroundedAnswer(
        visitorName,
        question,
        shopName,
        [{ ...matchedProduct, name: translatedProdName }],
        detectedLanguage
      ).answerText;
    }

    const comment = this.db.addBoothLiveComment(boothId, {
      authorName: visitorName,
      message: question,
      language: detectedLanguage,
      replyText: answerText,
    });

    let audioUrl: string | null = null;
    if (this.audioCacheService) {
      try {
        const langMeta = AI_LIVE_LANGUAGES.find((l) => l.code === detectedLanguage);
        const logicalVoiceId =
          detectedLanguage === 'vi-north'
            ? 'vi-north'
            : detectedLanguage === 'vi-south'
              ? 'vi-south'
              : undefined;
        const isVietnameseRegional = Boolean(logicalVoiceId);
        const regionalPreset = logicalVoiceId ? resolveRegionalVoicePreset(logicalVoiceId) : null;
        const ttsCfg = this.audioCacheService.getTtsConfigSnapshot();
        const edgeAvailable =
          ttsCfg.edgeUnofficialEnabled || (ttsCfg.azureSpeechKey.length > 8 && ttsCfg.azureSpeechRegion.length > 1);
        const preferredProvider = isVietnameseRegional ? 'gemini' : edgeAvailable ? 'edge' : 'gemini';
        const targetVoiceId = isVietnameseRegional
          ? regionalPreset?.providerVoiceId || 'Aoede'
          : edgeAvailable
            ? langMeta?.edgeVoiceId
            : 'Aoede';
        const synth = await this.audioCacheService.synthesizeRealtimeCached({
          text: answerText,
          entityType: 'faq',
          entityId: boothId,
          slotKey: `ai_live_ask_${detectedLanguage}`,
          language: langMeta?.speechLang || 'vi-VN',
          logicalVoiceId,
          voiceId: targetVoiceId,
          style: isVietnameseRegional ? regionalPreset?.style : langMeta?.ttsStyle,
          preferredProvider,
          allowFallback: true,
          bypassPermissionCooldown: true,
        });
        audioUrl = synth?.asset?.audioUrl || null;
      } catch {
        audioUrl = null;
      }
    }

    return {
      answerText,
      detectedLanguage,
      audioUrl,
      commentId: comment.id,
      matchedProductId: matchedProduct?.id || null,
    };
  }
}
