import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import type { V28CatalogDatabase } from '../database/v28Database.js';

export type CotabChatMode = 'concise' | 'detailed';
export type CotabChatIntent = 'sales' | 'support' | 'renewal';
export type CotabChatLocale = 'vi' | 'en' | 'zh';

export interface CotabChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface CotabSessionState {
  sessionId: string;
  mode: CotabChatMode;
  locale: CotabChatLocale;
  intent: CotabChatIntent;
  customerPhone: string | null;
  customerEmail: string | null;
  leadSyncedPhones: string[];
  isSupportOrRenewal: boolean;
  phoneConfirmedOnce: boolean;
}

export interface CotabAiChatRequest {
  messages: CotabChatMessage[];
  sessionState?: Partial<CotabSessionState>;
  mode?: CotabChatMode;
  locale?: CotabChatLocale;
  channel?: string;
}

export interface CotabAiChatResponse {
  ok: true;
  reply: string;
  chatReply: string;
  followUpChips: string[];
  mode: CotabChatMode;
  intent: CotabChatIntent;
  leadCaptured: boolean;
  sessionState: CotabSessionState;
}

const COTAB_KNOWLEDGE_BASE = `
THÔNG TIN CHÍNH THỨC — CÂU LẠC BỘ DOANH NGHIỆP NÔNG NGHIỆP NHIỆT ĐỚI (COTAB)
- Tên đầy đủ: Câu lạc bộ Doanh nghiệp Nông nghiệp Nhiệt đới (Tropical Agriculture Business Club — COTAB), trực thuộc Trung tâm Nghiên cứu và Tư vấn Nông nghiệp Nhiệt đới.
- Thành lập: 14/06/2026 | Quy mô: ~100 doanh nghiệp hội viên | Liên kết hệ sinh thái 7 Nhà (Sản xuất, Nhà máy, Thị trường, Quản lý, Ngân hàng, Khoa học, Chuyên gia).
- Website: https://cotabvn.com/ | Văn phòng: 121 Nguyễn Bỉnh Khiêm, P. Tân Định, TP.HCM | Hotline: 0917 879 944 | Email: vacmiennam@gmail.com.
- Sứ mệnh / Tôn chỉ: Kết nối – Hợp tác – Phát triển bền vững · Vì nền nông nghiệp nhiệt đới Việt Nam thịnh vượng · Tiên phong – Đổi mới – Liên kết.
- Ban Lãnh Đạo:
  + Chủ tịch CLB: Ông Nguyễn Văn Mười (~20 năm kinh nghiệm Nông nghiệp Nhiệt đới).
  + Hội đồng điều hành: 10 Phó Chủ tịch (lãnh đạo doanh nghiệp sản xuất, chế biến & logistics đầu ngành).
  + Trưởng Ban Truyền thông & XTTM: Bà Tina Đỗ (Giám đốc Công ty TNHH Thực phẩm DODO GLOBAL — xúc tiến B2B quốc tế).
  + Ban chuyên môn trực thuộc: Ban Tư vấn & Hỗ trợ Pháp lý; Ban XTTM Thị trường Trung Quốc.
- Nông sản chủ lực & Trái cây nhiệt đới xuất khẩu (Khu 02):
  1. Sầu riêng: 5 thùy múi, cơm vàng nghệ (thị trường Trung Quốc & ASEAN).
  2. Thanh long: chuẩn VietGAP / GlobalGAP, vảy xanh tươi (thị trường Châu Á & EU).
  3. Dứa mắt xoắn & Chuối Cavendish (thị trường Nhật Bản & hệ thống WinEco).
  4. Cam sành OCOP Trà Ôn & Lúa gạo xanh Net Zero (kết hợp chuỗi lạnh, phân bón, IoT).
  + Tiêu chuẩn: VietGAP, GlobalGAP, Organic, Net Zero / ESG, 100% truy xuất nguồn gốc.
- 4 Trụ cột dịch vụ & Chuỗi giá trị:
  1. Nguồn vốn & Vùng trồng (kết nối ngân hàng & quỹ đầu tư nông nghiệp).
  2. Pháp lý & Ngoại thương (hợp đồng, chứng nhận, vượt rào cản kỹ thuật xuất khẩu).
  3. Xúc tiến thương mại (Hội chợ quốc tế & Cafe COTAB Doanh nhân).
  4. Công nghệ & Chuỗi lạnh (bảo quản sau thu hoạch & giám sát IoT).
- Sự kiện & Hành lang xuất khẩu B2B (Khu 03):
  + Sự kiện tiêu biểu: HortEx Vietnam 2027 (Triển lãm Quốc tế Rau – Hoa – Quả tại SECC TP.HCM, 17–19/03/2027); VINACHEM EXPO - CAC 2026 (Vật tư NN & Công nghệ xanh); Cafe COTAB Kết nối Doanh nhân.
  + Hành lang thị trường: Trung Quốc chính ngạch (Ban XTTM TQ, kết nối đoàn tỉnh Thiểm Tây); Nhật Bản công nghệ cao (đối tác HIGUMA Farm — Yamagata); Chuỗi bán lẻ hiện đại WinEco & tiêu chuẩn EU.
- 11 Hội viên tiêu biểu: Vinco Agri (vincoagri.vn), Vegetigi (vegetigi.com), Special Cargos (specialcargos.com), Bioway Organic (bioway-organic.com), NNT Food (nntfood.com.vn), Pico AgriViet (picoagriviet.com), Hưng Thịnh Logistics (hungthinhlogistics.com), Queen Farm (queenfarm.vn), SATY IoT (saty.vn), VN Organic Food (vietnamorganicfood.vn), Linh Đan Group (linhdangroup.com).
`.trim();

/**
 * Invariant #1 (AI Worker 247): Flexible Vietnamese phone regex catching spaces/dots/dashes
 * such as 0913 639929, 0913.639.929, +84 913 639 929.
 */
export function extractContactInfo(text: string): { phone: string | null; email: string | null } {
  let phone: string | null = null;
  let email: string | null = null;

  const phoneMatch = text.match(/(?<!\d)((?:\+?84|0)(?:[\s.\-]?\d){8,10})(?!\d)/);
  if (phoneMatch && phoneMatch[1]) {
    let digits = phoneMatch[1].replace(/\D/g, '');
    if (digits.startsWith('84') && digits.length >= 10) {
      digits = `0${digits.slice(2)}`;
    }
    if (/^0[235789]\d{8,9}$/.test(digits)) {
      phone = digits;
    }
  }

  const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (emailMatch) {
    email = emailMatch[0].toLowerCase();
  }

  return { phone, email };
}

/**
 * Invariant #3 (AI Worker 247): Check ALL 3 sources for customer phone so bot NEVER asks twice.
 */
export function sessionHasCustomerPhone(
  state: Partial<CotabSessionState> | undefined,
  messages: CotabChatMessage[]
): string | null {
  if (state?.customerPhone) return state.customerPhone;
  if (Array.isArray(state?.leadSyncedPhones) && state.leadSyncedPhones.length > 0) {
    return state.leadSyncedPhones[0];
  }
  for (const m of messages) {
    if (m.role !== 'user') continue;
    const { phone } = extractContactInfo(m.content || '');
    if (phone) return phone;
  }
  return null;
}

function isSimpleGreeting(text: string): boolean {
  const cleaned = text
    .trim()
    .toLowerCase()
    .replace(/[!?.~,;:\s]+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length <= 2) return true;
  return /^(hi|hello|hey|alo|chao|chào|xin chao|xin chào|chào bạn|chào shop|chào ad|chào em|ad ơi|shop ơi|你好|您好|嗨|good morning|good afternoon|good evening)$/i.test(
    cleaned
  );
}

/**
 * Module 1 & Invariant #5: 3-Way Intent Routing (Sales / Support / Renewal)
 */
export function classifyIntent(messages: CotabChatMessage[]): CotabChatIntent {
  const userText = messages
    .filter((m) => m.role === 'user')
    .slice(-4)
    .map((m) => m.content)
    .join(' ')
    .toLowerCase();

  if (
    /(lỗi|khiếu nại|khieu nai|pháp lý|phap ly|thủ tục|thu tuc|hỗ trợ kỹ thuật|ho tro ky thuat|rào cản|rao can|giấy phép|giay phep|kiểm dịch|kiem dich|issue|complaint|legal|support|bug|技术支持|法律|投诉)/i.test(
      userText
    )
  ) {
    return 'support';
  }
  if (
    /(gia hạn|hội viên cũ|hợp đồng cũ|đóng phí|lịch họp|renewal|existing member|续费|老会员)/i.test(userText)
  ) {
    return 'renewal';
  }
  return 'sales';
}

function getDefaultChips(locale: CotabChatLocale, hasPhone: boolean, intent: CotabChatIntent): string[] {
  if (locale === 'en') {
    if (hasPhone) return ['Tropical fruit exports', '4 Service pillars', 'HortEx 2027 & B2B'];
    return ['Tropical fruit exports', 'B2B trade promotion', 'Join COTAB membership', 'Legal & AgriTech support'];
  }
  if (locale === 'zh') {
    if (hasPhone) return ['热带水果出口', '四大服务支柱', 'HortEx 2027 展会'];
    return ['热带水果出口', 'B2B 商贸对接', '申请加入 COTAB', '法律与技术支持'];
  }
  if (hasPhone) {
    return ['Trái cây xuất khẩu', '4 Trụ cột dịch vụ', 'Sự kiện HortEx 2027'];
  }
  if (intent === 'support') {
    return ['Ban Pháp lý & Ngoại thương', 'Tiêu chuẩn VietGAP/GlobalGAP', 'Gọi Hotline 0917 879 944'];
  }
  return ['Trái cây xuất khẩu', 'Kết nối XTTM B2B', 'Đăng ký hội viên COTAB', 'Hỗ trợ pháp lý & kỹ thuật'];
}

export class CotabAiWorkerService {
  private readonly v28Db: V28CatalogDatabase;
  private tablesReady = false;

  constructor(v28Db: V28CatalogDatabase) {
    this.v28Db = v28Db;
  }

  private ensureTables(): void {
    if (this.tablesReady) return;
    const conn = this.v28Db.getConnection();
    conn.exec(`
      CREATE TABLE IF NOT EXISTS cotab_ai_sessions (
        session_id TEXT PRIMARY KEY,
        channel TEXT NOT NULL DEFAULT 'website',
        locale TEXT NOT NULL DEFAULT 'vi',
        mode TEXT NOT NULL DEFAULT 'concise',
        intent TEXT NOT NULL DEFAULT 'sales',
        customer_phone TEXT,
        customer_email TEXT,
        lead_synced_phones TEXT NOT NULL DEFAULT '[]',
        is_support_or_renewal INTEGER NOT NULL DEFAULT 0,
        phone_confirmed_once INTEGER NOT NULL DEFAULT 0,
        human_paused_until TEXT,
        messages_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS cotab_ai_leads (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        channel TEXT NOT NULL DEFAULT 'website',
        intent TEXT NOT NULL DEFAULT 'sales',
        customer_phone TEXT NOT NULL,
        customer_email TEXT,
        topic TEXT,
        summary TEXT,
        relay_status TEXT NOT NULL DEFAULT 'saved',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_cotab_ai_leads_phone ON cotab_ai_leads(customer_phone);
      CREATE INDEX IF NOT EXISTS idx_cotab_ai_leads_updated ON cotab_ai_leads(updated_at DESC);
    `);
    this.tablesReady = true;
  }

  public listRecentLeads(limit = 50): Array<Record<string, unknown>> {
    this.ensureTables();
    const conn = this.v28Db.getConnection();
    return conn
      .prepare('SELECT * FROM cotab_ai_leads ORDER BY updated_at DESC LIMIT ?')
      .all(Math.max(1, Math.min(200, limit))) as Array<Record<string, unknown>>;
  }

  public async handleWebChat(req: CotabAiChatRequest): Promise<CotabAiChatResponse> {
    this.ensureTables();
    const channel = req.channel || 'website';
    const locale: CotabChatLocale =
      req.locale === 'en' || req.sessionState?.locale === 'en'
        ? 'en'
        : req.locale === 'zh' || req.sessionState?.locale === 'zh'
          ? 'zh'
          : 'vi';
    const mode: CotabChatMode =
      req.mode === 'detailed' || req.sessionState?.mode === 'detailed' ? 'detailed' : 'concise';

    const messages = Array.isArray(req.messages)
      ? req.messages
          .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
          .slice(-20)
      : [];

    const sessionId =
      (req.sessionState?.sessionId && String(req.sessionState.sessionId).slice(0, 64)) ||
      `cotab-${crypto.randomUUID().slice(0, 12)}`;

    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content?.trim() || '';
    const intent = classifyIntent(messages);
    const isSupportOrRenewal = intent === 'support' || intent === 'renewal';

    // Silent Phone & Email Capture across the entire conversation (Invariant #1 & #3)
    const latestContact = extractContactInfo(lastUserMsg);
    const existingPhone = sessionHasCustomerPhone(req.sessionState, messages);
    const phone = latestContact.phone || existingPhone;
    const email = latestContact.email || req.sessionState?.customerEmail || null;

    const syncedSet = new Set<string>(
      Array.isArray(req.sessionState?.leadSyncedPhones) ? req.sessionState!.leadSyncedPhones : []
    );
    let leadCaptured = false;
    let justCapturedNewPhone = false;

    if (phone && !syncedSet.has(phone)) {
      syncedSet.add(phone);
      leadCaptured = true;
      justCapturedNewPhone = true;
      void this.captureAndRelayLead({
        sessionId,
        channel,
        intent,
        phone,
        email,
        messages,
      }).catch((err) => {
        console.warn('[COTAB AI Worker] Lead relay warning:', (err as Error).message);
      });
    }

    const alreadyHadPhoneBefore = Boolean(phone && !justCapturedNewPhone);
    const phoneConfirmedOnce = Boolean(req.sessionState?.phoneConfirmedOnce || justCapturedNewPhone);

    const nextState: CotabSessionState = {
      sessionId,
      mode,
      locale,
      intent,
      customerPhone: phone,
      customerEmail: email,
      leadSyncedPhones: Array.from(syncedSet),
      isSupportOrRenewal,
      phoneConfirmedOnce,
    };

    let reply = '';

    // Smart Greeting Router (Module 1)
    if (!lastUserMsg || (messages.filter((m) => m.role === 'user').length === 1 && isSimpleGreeting(lastUserMsg))) {
      if (locale === 'en') {
        reply =
          'Hello! Welcome to **COTAB (Tropical Agriculture Business Club)**. Would you like info on **tropical fruit exports**, **B2B trade promotion**, **COTAB membership**, or **legal/technical support**?';
      } else if (locale === 'zh') {
        reply =
          '您好！欢迎来到 **COTAB（越南热带农业企业俱乐部）**。请问您想了解**热带水果出口**、**B2B 商贸促进**、**申请加入会员**，还是**法律与技术支持**？';
      } else {
        reply =
          'Chào anh chị! Em là trợ lý AI 24/7 của **CLB Doanh nghiệp Nông nghiệp Nhiệt đới (COTAB)**. Mình đang quan tâm **trái cây xuất khẩu**, **kết nối XTTM B2B**, **đăng ký hội viên** hay **hỗ trợ pháp lý/kỹ thuật** ạ?';
      }
    } else if (justCapturedNewPhone) {
      // Invariant #3: Confirm phone ONCE warmly, route cleanly by intent, NEVER re-ask
      if (locale === 'en') {
        reply =
          intent === 'support'
            ? `Thank you! I have recorded your contact (**${phone}**) and routed your request to **COTAB Legal & Technical Support**. Our specialist will reach out shortly.`
            : `Thank you! I have recorded your phone number (**${phone}**) for **COTAB B2B Trade & Membership**. Our specialist will contact you soon — feel free to ask any other questions in the meantime!`;
      } else if (locale === 'zh') {
        reply =
          intent === 'support'
            ? `非常感谢！我已登记您的联系方式（**${phone}**）并转交 **COTAB 法律与技术支持组**，专员将尽快与您联系。`
            : `非常感谢！我已登记您的联系电话（**${phone}**）至 **COTAB B2B 商贸与会员部**，专员将尽快联系您。您也可以随时继续咨询其他信息！`;
      } else {
        reply =
          intent === 'support'
            ? `Dạ em đã ghi nhận số điện thoại **${phone}** và chuyển yêu cầu sang **Ban Tư vấn & Hỗ trợ Pháp lý / Kỹ thuật COTAB**. Chuyên viên sẽ liên hệ hỗ trợ anh chị sớm nhất ạ!`
            : `Dạ em cảm ơn anh chị! Em đã ghi nhận số điện thoại **${phone}** và chuyển đến **Ban XTTM & Hội viên COTAB** để chuyên viên liên hệ tư vấn sớm nhất. Anh chị cần em giải đáp thêm thông tin nào về COTAB không ạ?`;
      }
    } else {
      reply = await this.generateGeminiReply({
        messages,
        mode,
        locale,
        intent,
        hasPhone: Boolean(phone || alreadyHadPhoneBefore),
      });
    }

    this.saveSessionSnapshot(nextState, channel, [...messages, { role: 'assistant', content: reply }]);

    const followUpChips = getDefaultChips(locale, Boolean(phone), intent);
    return {
      ok: true,
      reply,
      chatReply: reply,
      followUpChips,
      mode,
      intent,
      leadCaptured,
      sessionState: nextState,
    };
  }

  private async generateGeminiReply(params: {
    messages: CotabChatMessage[];
    mode: CotabChatMode;
    locale: CotabChatLocale;
    intent: CotabChatIntent;
    hasPhone: boolean;
  }): Promise<string> {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    const primaryModel = (process.env.V28_GEMINI_MODEL || 'gemini-2.5-flash').trim();
    const modelsToTry = Array.from(new Set([primaryModel, 'gemini-2.5-flash', 'gemini-2.0-flash']));

    const langDirective =
      params.locale === 'en'
        ? 'Reply strictly in natural, professional English.'
        : params.locale === 'zh'
          ? 'Reply strictly in natural, professional Simplified Chinese (简体中文).'
          : 'Trả lời bằng tiếng Việt tự nhiên, lịch sự, xưng "em" và gọi khách là "anh chị" (hoặc theo cách khách tự xưng).';

    const modeDirective =
      params.mode === 'detailed'
        ? 'Chế độ CHI TIẾT: trình bày rõ ràng theo gạch đầu dòng ngắn, đầy đủ thông tin liên quan.'
        : 'Chế độ NGẮN GỌN: trả lời súc tích trong 2–4 câu, đi thẳng trọng tâm, không dàn trải.';

    const phoneDirective = params.hasPhone
      ? 'QUAN TRỌNG: Khách hàng ĐÃ cung cấp số điện thoại trước đó. TUYỆT ĐỐI KHÔNG hỏi xin lại số điện thoại hay thông tin liên hệ nữa.'
      : 'Nếu khách hỏi sâu về kết nối giao thương / đăng ký hội viên / tư vấn pháp lý, cuối câu có thể mời nhẹ anh chị để lại SĐT hoặc gọi Hotline 0917 879 944 (không ép buộc).';

    const systemPrompt = [
      'Bạn là AI Worker 24/7 — Trợ lý tư vấn chính thức của Câu lạc bộ Doanh nghiệp Nông nghiệp Nhiệt đới (COTAB — https://cotabvn.com/).',
      langDirective,
      modeDirective,
      phoneDirective,
      'Không bịa giá hay thông tin ngoài tri thức được cung cấp. Không nhắc tên model AI hay chi tiết kỹ thuật nội bộ.',
      '',
      COTAB_KNOWLEDGE_BASE,
    ].join('\n');

    if (apiKey) {
      const contents = params.messages.slice(-10).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

      for (const model of modelsToTry) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(15_000),
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents,
              generationConfig: {
                temperature: 0.45,
                maxOutputTokens: params.mode === 'detailed' ? 1400 : 900,
              },
            }),
          });
          if (!res.ok) continue;
          const json = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
          if (text) return text;
        } catch {
          // Try next model or local grounded fallback
        }
      }
    }

    return this.buildGroundedFallback(params.messages[params.messages.length - 1]?.content || '', params.locale, params.hasPhone);
  }

  private buildGroundedFallback(query: string, locale: CotabChatLocale, hasPhone: boolean): string {
    const q = query.toLowerCase();
    if (locale === 'en') {
      return `COTAB connects ~100 Vietnamese tropical agribusinesses across durian, dragon fruit, pineapple, banana, and Net Zero rice exports (China, Japan, EU), backed by 4 service pillars and HortEx Vietnam 2027. Visit **https://cotabvn.com/** or call **0917 879 944**${hasPhone ? '.' : ', or leave your phone number here for our team!'}`;
    }
    if (locale === 'zh') {
      return `COTAB 汇聚约 100 家越南热带农业核心企业，涵盖榴莲、火龙果、菠萝、香蕉与净零大米出口（中国、日本、欧盟），并提供四大服务支柱及 HortEx 2027 商贸对接。欢迎访问 **https://cotabvn.com/** 或致电 **0917 879 944**${hasPhone ? '。' : '，或直接留下联系方式！'}`;
    }
    if (/(sầu riêng|thanh long|dứa|chuối|cam|gạo|trái cây|xuất khẩu)/i.test(q)) {
      return `COTAB tập trung xuất khẩu các dòng nông sản chủ lực đạt chuẩn **VietGAP / GlobalGAP / Organic / Net Zero** gồm: **Sầu riêng** (TQ & ASEAN), **Thanh long** (Châu Á & EU), **Dứa mắt xoắn & Chuối Cavendish** (Nhật & WinEco), và **Cam sành OCOP Trà Ôn · Gạo xanh**.${hasPhone ? '' : ' Anh chị có thể để lại SĐT hoặc gọi **0917 879 944** để Ban XTTM kết nối trực tiếp ạ!'}`;
    }
    if (/(hội viên|đăng ký|tham gia|gia nhập)/i.test(q)) {
      return `CLB COTAB quy tụ ~100 doanh nghiệp hội viên (tiêu biểu: Vinco Agri, Vegetigi, Queen Farm, Bioway Organic, SATY IoT...) cùng hệ sinh thái **7 Nhà** và **4 Trụ cột hỗ trợ** (Nguồn vốn, Pháp lý, XTTM, Công nghệ chuỗi lạnh).${hasPhone ? ' Ban Hội viên sẽ sớm liên hệ hỗ trợ anh chị ạ.' : ' Anh chị để lại SĐT tại đây hoặc truy cập **https://cotabvn.com/** để đăng ký hội viên nhanh nhé!'}`;
    }
    return `CLB Doanh nghiệp Nông nghiệp Nhiệt đới **COTAB** (https://cotabvn.com/ · Văn phòng: 121 Nguyễn Bỉnh Khiêm, TP.HCM · Hotline: **0917 879 944**) hỗ trợ kết nối XTTM B2B, xuất khẩu nông sản chính ngạch (Trung Quốc, Nhật Bản, EU) và chuyển đổi nông nghiệp xanh Net Zero.${hasPhone ? '' : ' Anh chị cần kết nối trực tiếp có thể để lại SĐT tại đây ạ!'}`;
  }

  private saveSessionSnapshot(state: CotabSessionState, channel: string, messages: CotabChatMessage[]): void {
    try {
      const conn = this.v28Db.getConnection();
      conn
        .prepare(
          `INSERT INTO cotab_ai_sessions
            (session_id, channel, locale, mode, intent, customer_phone, customer_email, lead_synced_phones, is_support_or_renewal, phone_confirmed_once, messages_json, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(session_id) DO UPDATE SET
            locale=excluded.locale,
            mode=excluded.mode,
            intent=excluded.intent,
            customer_phone=COALESCE(excluded.customer_phone, cotab_ai_sessions.customer_phone),
            customer_email=COALESCE(excluded.customer_email, cotab_ai_sessions.customer_email),
            lead_synced_phones=excluded.lead_synced_phones,
            is_support_or_renewal=excluded.is_support_or_renewal,
            phone_confirmed_once=excluded.phone_confirmed_once,
            messages_json=excluded.messages_json,
            updated_at=CURRENT_TIMESTAMP`
        )
        .run(
          state.sessionId,
          channel,
          state.locale,
          state.mode,
          state.intent,
          state.customerPhone,
          state.customerEmail,
          JSON.stringify(state.leadSyncedPhones),
          state.isSupportOrRenewal ? 1 : 0,
          state.phoneConfirmedOnce ? 1 : 0,
          JSON.stringify(messages.slice(-20))
        );
    } catch (err) {
      console.warn('[COTAB AI Worker] Session save warning:', (err as Error).message);
    }
  }

  private async captureAndRelayLead(params: {
    sessionId: string;
    channel: string;
    intent: CotabChatIntent;
    phone: string;
    email: string | null;
    messages: CotabChatMessage[];
  }): Promise<void> {
    const conn = this.v28Db.getConnection();
    const recentSummary = params.messages
      .slice(-8)
      .map((m) => `${m.role === 'user' ? 'Khách' : 'AI'}: ${m.content.slice(0, 180)}`)
      .join('\n');

    const existing = conn
      .prepare('SELECT id FROM cotab_ai_leads WHERE customer_phone = ? LIMIT 1')
      .get(params.phone) as { id: string } | undefined;

    const leadId = existing?.id || `cotab-lead-${crypto.randomUUID().slice(0, 8)}`;
    const topic =
      params.intent === 'support'
        ? 'Hỗ trợ Pháp lý / Kỹ thuật COTAB'
        : params.intent === 'renewal'
          ? 'Chăm sóc Hội viên COTAB'
          : 'Kết nối XTTM B2B / Đăng ký Hội viên COTAB';

    if (existing) {
      conn
        .prepare(
          'UPDATE cotab_ai_leads SET session_id=?, intent=?, customer_email=COALESCE(?, customer_email), topic=?, summary=?, updated_at=CURRENT_TIMESTAMP WHERE id=?'
        )
        .run(params.sessionId, params.intent, params.email, topic, recentSummary, leadId);
    } else {
      conn
        .prepare(
          'INSERT INTO cotab_ai_leads (id, session_id, channel, intent, customer_phone, customer_email, topic, summary, relay_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(leadId, params.sessionId, params.channel, params.intent, params.phone, params.email, topic, recentSummary, 'saved');
    }

    const relayResults: string[] = ['db'];

    // Optional open Webhook relay (MS Teams / Telegram / CRM)
    const webhookUrl = (process.env.COTAB_LEAD_WEBHOOK_URL || '').trim();
    if (webhookUrl) {
      try {
        await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(8_000),
          body: JSON.stringify({
            source: 'cotab_ai_worker_247',
            leadId,
            channel: params.channel,
            intent: params.intent,
            topic,
            phone: params.phone,
            email: params.email,
            summary: recentSummary,
            timestamp: new Date().toISOString(),
          }),
        });
        relayResults.push('webhook');
      } catch {
        relayResults.push('webhook_err');
      }
    }

    // Optional SMTP email notification using existing Gmail credentials in BE/.env
    const gmailUser = (process.env.GMAIL_USER || '').trim();
    const gmailPass = (process.env.GMAIL_APP_PASSWORD || '').trim();
    const targetEmail = (process.env.COTAB_LEAD_EMAIL || gmailUser).trim();
    if (gmailUser && gmailPass && targetEmail) {
      try {
        const transporter = nodemailer.createTransport({
          service: 'gmail',
          auth: { user: gmailUser, pass: gmailPass },
        });
        await transporter.sendMail({
          from: `"COTAB AI Worker 24/7" <${gmailUser}>`,
          to: targetEmail,
          subject: `[COTAB AI 24/7][${params.intent.toUpperCase()}] Lead mới: ${params.phone}`,
          text: `Lead ID: ${leadId}\nKênh: ${params.channel}\nPhân luồng: ${topic}\nSĐT: ${params.phone}\nEmail: ${params.email || '—'}\n\nTóm tắt hội thoại:\n${recentSummary}`,
        });
        relayResults.push('email');
      } catch {
        relayResults.push('email_err');
      }
    }

    conn
      .prepare('UPDATE cotab_ai_leads SET relay_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .run(relayResults.join(','), leadId);
  }
}
