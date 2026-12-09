import crypto from 'node:crypto';
import type { V28CatalogDatabase } from '../database/v28Database.js';
import type { V28AudioCacheService } from './v28/audioCacheService.js';

type V28Product = ReturnType<V28CatalogDatabase['listProducts']>['items'][number];

export type AiLiveLanguage = 'vi-south' | 'vi-north' | 'en' | 'zh' | 'ko' | 'th';

export const AI_LIVE_LANGUAGES: Array<{ code: AiLiveLanguage; label: string; speechLang: string }> = [
  { code: 'vi-south', label: 'Tiếng Việt (Miền Nam)', speechLang: 'vi-VN' },
  { code: 'vi-north', label: 'Tiếng Việt (Miền Bắc)', speechLang: 'vi-VN' },
  { code: 'en', label: 'English', speechLang: 'en-US' },
  { code: 'zh', label: '中文 (Chinese)', speechLang: 'zh-CN' },
  { code: 'ko', label: '한국어 (Korean)', speechLang: 'ko-KR' },
  { code: 'th', label: 'ภาษาไทย (Thai)', speechLang: 'th-TH' },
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
  if (product.price === null || product.price === undefined) {
    switch (lang) {
      case 'en':
        return 'contact us for pricing';
      case 'zh':
        return '价格面议';
      case 'ko':
        return '가격 문의';
      case 'th':
        return 'กรุณาสอบถามราคา';
      default:
        return 'liên hệ để biết giá ưu đãi';
    }
  }
  const formatted = product.price.toLocaleString('vi-VN');
  const cur = (product.currency || 'VND').toUpperCase();
  if (lang === 'en') return `${formatted} ${cur}`;
  if (lang === 'zh') return `${formatted} ${cur}`;
  if (lang === 'ko') return `${formatted} ${cur}`;
  if (lang === 'th') return `${formatted} ${cur}`;
  return `${formatted} đồng`;
}

export function buildProductLoopScript(
  shopName: string,
  product: V28Product,
  lang: AiLiveLanguage
): string {
  const priceStr = formatPriceText(product, lang);
  const desc = (product.description || '').trim().slice(0, 140);
  switch (lang) {
    case 'en':
      return `Welcome to ${shopName}. Featured product: ${product.name}, priced at ${priceStr}. ${desc}`;
    case 'zh':
      return `欢迎来到${shopName}。为您推荐热销产品：${product.name}，价格 ${priceStr}。${desc}`;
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
  ) {}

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

    const items: AiLiveLoopItem[] = [];
    for (const p of products) {
      const scriptText = buildProductLoopScript(shopName, p, language);
      const hash = crypto.createHash('sha1').update(`${boothId}:${p.id}:${language}:${scriptText}`).digest('hex').slice(0, 12);
      const cacheKey = `${boothId}:${p.id}:${language}:${hash}`;
      let audioUrl = this.loopAudioCache.get(cacheKey) || null;
      let cached = Boolean(audioUrl);

      if (!audioUrl && this.audioCacheService && process.env.GEMINI_API_KEY) {
        try {
          const langMeta = AI_LIVE_LANGUAGES.find((l) => l.code === language);
          const synth = await this.audioCacheService.synthesizeRealtimeCached({
            text: scriptText,
            entityType: 'product',
            entityId: p.id,
            slotKey: `ai_live_${language}`,
            language: langMeta?.speechLang || 'vi-VN',
            logicalVoiceId: language === 'vi-north' ? 'vi-north' : language === 'vi-south' ? 'vi-south' : undefined,
          });
          if (synth?.asset?.audioUrl) {
            audioUrl = synth.asset.audioUrl;
            this.loopAudioCache.set(cacheKey, audioUrl);
            cached = Boolean(synth.cacheHit);
          }
        } catch {
          audioUrl = null;
        }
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
    const detectedLanguage = detectVisitorLanguage(question, fallbackLang);
    const company = booth.companyId ? this.db.getCompanyById(booth.companyId) : null;
    const shopName = company?.name || booth.name;
    const products = booth.companyId
      ? this.db.listProducts({ companyId: booth.companyId, status: 'active', limit: 50 }).items
      : [];

    const { answerText, matchedProduct } = buildGroundedAnswer(
      visitorName,
      question,
      shopName,
      products,
      detectedLanguage
    );

    const comment = this.db.addBoothLiveComment(boothId, {
      authorName: visitorName,
      message: question,
      language: detectedLanguage,
      replyText: answerText,
    });

    let audioUrl: string | null = null;
    if (this.audioCacheService && process.env.GEMINI_API_KEY) {
      try {
        const langMeta = AI_LIVE_LANGUAGES.find((l) => l.code === detectedLanguage);
        const synth = await this.audioCacheService.synthesizeRealtimeCached({
          text: answerText,
          entityType: 'faq',
          entityId: boothId,
          slotKey: `ai_live_ask_${detectedLanguage}`,
          language: langMeta?.speechLang || 'vi-VN',
          logicalVoiceId: detectedLanguage === 'vi-north' ? 'vi-north' : detectedLanguage === 'vi-south' ? 'vi-south' : undefined,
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
