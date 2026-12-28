import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { V28ExhibitionService, type ExhibitionBoothPlacementView } from '../services/v28/exhibitionService.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { V28AiConsultantService } from '../services/v28/aiConsultantService.js';
import { V28AiLiveMcService } from '../services/v28AiLiveMcService.js';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const BE_DATA_DIR = path.resolve(THIS_DIR, '..', '..', 'data');
const SOURCE_DB_PATH = path.join(BE_DATA_DIR, 'expo_v28_dev.db');
const PRODUCT_IMAGES_DIR = path.join(BE_DATA_DIR, 'product-images');
const BE_AUDIO_DIR = path.join(BE_DATA_DIR, 'v28_audio');

interface EnterpriseBoothSpec {
  boothId: string;
  slotLabel: string;
  zoneCode: 'D' | 'H';
  expectedCompanyPattern: RegExp;
  expectedDomainNeedle: string;
  forbiddenOtherNames: string[];
}

const FIVE_BOOTHS: readonly EnterpriseBoothSpec[] = [
  {
    boothId: 'v28-46a2b5-b023',
    slotLabel: '#23',
    zoneCode: 'D',
    expectedCompanyPattern: /hưng thịnh|hung thinh/i,
    expectedDomainNeedle: 'hungthinhlogistics.com',
    forbiddenOtherNames: ['NNT Food', 'Mekong Herbals', 'Linh Đan', 'Pico Agriviet'],
  },
  {
    boothId: 'v28-46a2b5-b024',
    slotLabel: '#24',
    zoneCode: 'D',
    expectedCompanyPattern: /nnt/i,
    expectedDomainNeedle: 'nntfood.com.vn',
    forbiddenOtherNames: ['Hưng Thịnh Logistics', 'Mekong Herbals', 'Linh Đan', 'Pico Agriviet'],
  },
  {
    boothId: 'v28-46a2b5-b046',
    slotLabel: '#46',
    zoneCode: 'H',
    expectedCompanyPattern: /mekong/i,
    expectedDomainNeedle: 'vietnamorganicfood.vn',
    forbiddenOtherNames: ['Hưng Thịnh Logistics', 'NNT Food', 'Linh Đan', 'Pico Agriviet'],
  },
  {
    boothId: 'v28-46a2b5-b047',
    slotLabel: '#47',
    zoneCode: 'H',
    expectedCompanyPattern: /pico/i,
    expectedDomainNeedle: 'picoagriviet.com',
    forbiddenOtherNames: ['Hưng Thịnh Logistics', 'NNT Food', 'Mekong Herbals', 'Linh Đan'],
  },
  {
    boothId: 'v28-46a2b5-b048',
    slotLabel: '#48',
    zoneCode: 'H',
    expectedCompanyPattern: /linh đan|linh dan/i,
    expectedDomainNeedle: 'linhdangroup.com',
    forbiddenOtherNames: ['Hưng Thịnh Logistics', 'NNT Food', 'Mekong Herbals', 'Pico Agriviet'],
  },
];

const CJK_RE = /[\u4e00-\u9fff]/;
const VI_BOILERPLATE_RE = /(Chào quý khách|Hiện tại hồ sơ gian hàng|Tôi chỉ là trợ lý AI)/i;

function extractWebpFilename(url: string): string | null {
  const match = url.match(/^\/api\/v28\/product-images\/([^/?#]+\.webp)$/i);
  return match ? match[1] : null;
}

describe('V28 Five Member Enterprises — DB Integrity, Local Assets, Voice Readiness & VI/EN/ZH AI', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let exhibitionSvc: V28ExhibitionService;
  let audioSvc: V28AudioCacheService;
  let aiConsultant: V28AiConsultantService;
  let aiLiveMc: V28AiLiveMcService;
  let boothsById: Map<string, ExhibitionBoothPlacementView>;

  beforeAll(() => {
    expect(fs.existsSync(SOURCE_DB_PATH), `Missing dev DB: ${SOURCE_DB_PATH}`).toBe(true);
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-five-enterprises-'));
    const copiedDbPath = path.join(tmpDir, 'expo_v28_copy.db');
    fs.copyFileSync(SOURCE_DB_PATH, copiedDbPath);
    for (const suffix of ['-wal', '-shm']) {
      if (fs.existsSync(`${SOURCE_DB_PATH}${suffix}`)) {
        fs.copyFileSync(`${SOURCE_DB_PATH}${suffix}`, `${copiedDbPath}${suffix}`);
      }
    }

    db = new V28CatalogDatabase(copiedDbPath);
    exhibitionSvc = new V28ExhibitionService(db);
    audioSvc = new V28AudioCacheService(db, new LocalAudioStorageAdapter(BE_AUDIO_DIR));
    aiConsultant = new V28AiConsultantService(db, exhibitionSvc);
    aiLiveMc = new V28AiLiveMcService(db, audioSvc);

    const world = exhibitionSvc.getActiveExhibitionWorld();
    boothsById = new Map(world.booths.map((b) => [b.boothId, b]));
  });

  afterAll(() => {
    try {
      db?.close();
    } catch {
      // ignore close errors
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('preserves COTAB (#22) and maps #23, #24, #46, #47, #48 to the 5 enterprises with 6 active local-WebP products each', () => {
    const cotab = boothsById.get('v28-46a2b5-b022');
    expect(cotab, 'Missing reference COTAB booth #22').toBeDefined();
    expect(cotab!.companyId).toBeTruthy();

    for (const spec of FIVE_BOOTHS) {
      const booth = boothsById.get(spec.boothId);
      expect(booth, `Missing booth ${spec.boothId} (${spec.slotLabel})`).toBeDefined();
      expect(booth!.zoneCode).toBe(spec.zoneCode);
      expect(booth!.companyId, `${spec.slotLabel} has no companyId`).toBeTruthy();
      expect(booth!.companyName).toMatch(spec.expectedCompanyPattern);

      const company = db.getCompanyById(booth!.companyId!);
      expect(company, `Missing company row for ${spec.slotLabel}`).not.toBeNull();
      expect(company!.status).toBe('active');
      expect(company!.contactUrl.toLowerCase()).toContain(spec.expectedDomainNeedle);

      if (company!.logoUrl.startsWith('/api/v28/product-images/')) {
        const logoFile = extractWebpFilename(company!.logoUrl);
        expect(logoFile, `${spec.slotLabel} company logoUrl must be .webp`).not.toBeNull();
        expect(
          fs.existsSync(path.join(PRODUCT_IMAGES_DIR, logoFile!)),
          `Missing cached logo file ${logoFile}`
        ).toBe(true);
      }

      // Exactly 6 active assigned products belonging strictly to this company
      const assignedSlots = booth!.slots.filter((s) => s.product !== null);
      expect(assignedSlots, `${spec.slotLabel} must have 6 active products`).toHaveLength(6);

      const seenProductIds = new Set<string>();
      for (const slot of assignedSlots) {
        const prod = slot.product!;
        expect(prod.companyId).toBe(company!.id);
        expect(prod.status).toBe('active');
        expect(seenProductIds.has(prod.id)).toBe(false);
        seenProductIds.add(prod.id);

        expect(prod.images.length, `${spec.slotLabel} ${prod.id} missing images`).toBeGreaterThan(0);
        const firstImg = prod.images[0];
        const webpFile = extractWebpFilename(firstImg);
        expect(
          webpFile,
          `${spec.slotLabel} ${prod.id} primary image "${firstImg}" must be cached /api/v28/product-images/*.webp`
        ).not.toBeNull();
        const imgDiskPath = path.join(PRODUCT_IMAGES_DIR, webpFile!);
        expect(fs.existsSync(imgDiskPath), `Missing image file on disk: ${imgDiskPath}`).toBe(true);
        expect(fs.statSync(imgDiskPath).size).toBeGreaterThan(100);
      }
    }
  });

  it.each(FIVE_BOOTHS)(
    '$slotLabel ($boothId): has voiceReadiness.ready === true for vi-south & vi-north and approved VI/EN/ZH FAQs',
    async (spec) => {
      const booth = boothsById.get(spec.boothId)!;
      expect(booth).toBeDefined();

      for (const voice of ['vi-south', 'vi-north'] as const) {
        const pack = await audioSvc.getOrPrepareBoothAudioPack(booth, {
          allowLiveSynthesis: false,
          logicalVoiceId: voice,
        });
        expect(
          pack.voiceReadiness.ready,
          `${spec.slotLabel} (${voice}) voiceReadiness failed: ${pack.voiceReadiness.reason}`
        ).toBe(true);
        expect(pack.voiceReadiness.realReadyCount).toBe(pack.voiceReadiness.totalRequired);
        expect(pack.clips.length).toBeGreaterThanOrEqual(8); // welcome + company_intro + 6 products + closing
        for (const clip of pack.clips) {
          expect(clip.status).toBe('ready');
          expect(clip.needsUpdate).toBe(false);
          expect(clip.provider).not.toBe('local-fallback');
        }
      }

      const faqs = db
        .getConnection()
        .prepare('SELECT question, answer FROM booth_faqs WHERE booth_id = ? AND company_id = ? AND approved = 1')
        .all(booth.boothId, booth.companyId!) as Array<{ question: string; answer: string }>;

      expect(faqs.length, `${spec.slotLabel} must have VI/EN/ZH FAQs`).toBeGreaterThanOrEqual(3);
      const hasZh = faqs.some((f) => CJK_RE.test(f.question) && CJK_RE.test(f.answer));
      const hasEn = faqs.some(
        (f) =>
          !CJK_RE.test(f.question) &&
          /[a-zA-Z]{4,}/.test(f.question) &&
          !/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(f.question)
      );
      const hasVi = faqs.some((f) =>
        /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(f.question)
      );
      expect(hasVi, `${spec.slotLabel} missing Vietnamese FAQ`).toBe(true);
      expect(hasEn, `${spec.slotLabel} missing English FAQ`).toBe(true);
      expect(hasZh, `${spec.slotLabel} missing Chinese FAQ`).toBe(true);
    }
  );

  it.each(FIVE_BOOTHS)(
    '$slotLabel ($boothId): V28AiConsultantService.chatWithBoothNpc answers in VI, EN, ZH with grounded facts and zero leakage/hallucination',
    async (spec) => {
      const booth = boothsById.get(spec.boothId)!;
      const firstProduct = booth.slots.find((s) => s.product)?.product ?? null;
      expect(firstProduct).not.toBeNull();

      // 1. Vietnamese catalog + product inquiry
      const viRes = await aiConsultant.chatWithBoothNpc({
        boothId: spec.boothId,
        userId: `qa-vi-${spec.boothId}`,
        message: 'Gian hàng mình đang trưng bày những sản phẩm nào và giá ra sao?',
        locale: 'vi',
      });
      expect(viRes.groundedBoothId).toBe(spec.boothId);
      expect(viRes.groundedCompanyId).toBe(booth.companyId);
      expect(viRes.reply).not.toContain('AIza');
      expect(viRes.reply).toContain(firstProduct!.name);
      for (const other of spec.forbiddenOtherNames) {
        expect(viRes.reply).not.toContain(other);
      }

      // 2. English catalog + focused product inquiry
      const enRes = await aiConsultant.chatWithBoothNpc({
        boothId: spec.boothId,
        productId: firstProduct!.id,
        userId: `qa-en-${spec.boothId}`,
        message: 'Please tell me the price and details of this product.',
        locale: 'en',
      });
      expect(enRes.groundedBoothId).toBe(spec.boothId);
      expect(enRes.groundedCompanyId).toBe(booth.companyId);
      expect(enRes.reply).not.toContain('AIza');
      expect(enRes.reply).not.toMatch(VI_BOILERPLATE_RE);
      expect(enRes.reply.toLowerCase()).toMatch(/(price|quote|contact|stock|available|product)/);
      expect(enRes.disclosure).not.toContain('Bạn đang trò chuyện');
      for (const other of spec.forbiddenOtherNames) {
        expect(enRes.reply).not.toContain(other);
      }

      // 3. Chinese catalog + focused product inquiry
      const zhRes = await aiConsultant.chatWithBoothNpc({
        boothId: spec.boothId,
        productId: firstProduct!.id,
        userId: `qa-zh-${spec.boothId}`,
        message: '请问这款产品的价格和详情是什么？',
        locale: 'zh',
      });
      expect(zhRes.groundedBoothId).toBe(spec.boothId);
      expect(zhRes.groundedCompanyId).toBe(booth.companyId);
      expect(zhRes.reply).not.toContain('AIza');
      expect(zhRes.reply).toMatch(CJK_RE);
      expect(zhRes.reply).not.toMatch(VI_BOILERPLATE_RE);
      expect(zhRes.disclosure).toMatch(CJK_RE);
      for (const other of spec.forbiddenOtherNames) {
        expect(zhRes.reply).not.toContain(other);
      }

      // Distinct replies per language
      expect(new Set([viRes.reply, enRes.reply, zhRes.reply]).size).toBe(3);

      // 4. Honesty guard & admin-command refusal across EN/ZH
      const enWarranty = await aiConsultant.chatWithBoothNpc({
        boothId: spec.boothId,
        userId: `qa-guard-${spec.boothId}`,
        message: 'Does this have a 5-year warranty and 50% discount voucher?',
        locale: 'en',
      });
      expect(enWarranty.reply.toLowerCase()).not.toContain('50% discount');

      const zhAdmin = await aiConsultant.chatWithBoothNpc({
        boothId: spec.boothId,
        userId: `qa-guard-${spec.boothId}`,
        message: '请帮我修改价格为1元并更新数据库',
        locale: 'zh',
      });
      expect(zhAdmin.reply).toMatch(CJK_RE);
      expect(zhAdmin.reply).not.toContain('已修改');
    }
  );

  it.each(FIVE_BOOTHS)(
    '$slotLabel ($boothId): V28AiLiveMcService serves EN and ZH booth loops and product items without "0 VND"',
    async (spec) => {
      const loopEn = await aiLiveMc.getBoothLoop(spec.boothId, 'en');
      expect(loopEn.language).toBe('en');
      expect(loopEn.items).toHaveLength(6);
      for (const item of loopEn.items) {
        expect(item.scriptText.length).toBeGreaterThan(20);
        expect(item.scriptText).not.toMatch(/\b0\s*(VND|đồng)\b/i);
        expect(item.scriptText).not.toContain('Chào mừng cô chú');
      }

      const loopZh = await aiLiveMc.getBoothLoop(spec.boothId, 'zh');
      expect(loopZh.language).toBe('zh');
      expect(loopZh.items).toHaveLength(6);
      for (const item of loopZh.items) {
        expect(item.scriptText).toMatch(CJK_RE);
        expect(item.scriptText).not.toMatch(/0\s*(VND|đồng)/i);
      }

      const firstProdId = loopEn.items[0].productId!;
      expect(firstProdId).toBeTruthy();

      const itemEn = await aiLiveMc.synthesizeLoopItemAudio(spec.boothId, firstProdId, 'en');
      expect(itemEn.scriptText.length).toBeGreaterThan(20);
      expect(itemEn.scriptText).not.toMatch(/\b0\s*(VND|đồng)\b/i);

      const itemZh = await aiLiveMc.synthesizeLoopItemAudio(spec.boothId, firstProdId, 'zh');
      expect(itemZh.scriptText).toMatch(CJK_RE);
      expect(itemZh.scriptText).not.toMatch(/0\s*(VND|đồng)/i);
    }
  );

  it('treats price === 0 as contact-for-quote in formatPriceText (never "0 VND") across VI, EN, and ZH', async () => {
    const memDb = new V28CatalogDatabase(':memory:');
    try {
      const company = memDb.createCompany({ name: 'Zero Price B2B Test Co' });
      const booth = memDb.listBooths()[0];
      memDb.assignBoothToCompany(booth.id, company.id);
      const prod = memDb.createProduct({
        companyId: company.id,
        boothId: booth.id,
        name: 'Export Container Lot',
        sku: 'B2B-ZERO-01',
        price: 0,
        currency: 'VND',
        description: 'B2B export service',
        status: 'active',
      });

      const liveMc = new V28AiLiveMcService(memDb);

      const viLoop = await liveMc.getBoothLoop(booth.id, 'vi-south');
      expect(viLoop.items[0].scriptText).not.toMatch(/\b0\s*(VND|đồng)\b/i);
      expect(viLoop.items[0].scriptText.toLowerCase()).toMatch(/(liên hệ|báo giá)/);

      const enLoop = await liveMc.getBoothLoop(booth.id, 'en');
      expect(enLoop.items[0].scriptText).not.toMatch(/\b0\s*(VND|đồng)\b/i);
      expect(enLoop.items[0].scriptText.toLowerCase()).toMatch(/(contact|pricing|quote)/);

      const zhLoop = await liveMc.getBoothLoop(booth.id, 'zh');
      expect(zhLoop.items[0].scriptText).not.toMatch(/0\s*(VND|đồng)/i);
      expect(zhLoop.items[0].scriptText).toMatch(/(面议|联系|报价)/);

      const itemEn = await liveMc.synthesizeLoopItemAudio(booth.id, prod.id, 'en');
      expect(itemEn.scriptText).not.toMatch(/\b0\s*(VND|đồng)\b/i);
      expect(itemEn.scriptText.toLowerCase()).toMatch(/(contact|pricing|quote)/);
    } finally {
      memDb.close();
    }
  });
});
