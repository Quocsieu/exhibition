import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { createV28ApiRoutes } from '../routes/v28Routes.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';
import { LocalAudioStorageAdapter, V28AudioCacheService } from '../services/v28/audioCacheService.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { V28ExcelImportService } from '../services/v28ExcelImportService.js';
import { V28ProductImageService } from '../services/v28ProductImageService.js';
import { LocalDiskProductImageStore } from '../services/v28ProductImageStorage.js';

describe('Phase 4 — AI Live 24/24 Multilingual MC (6 Languages & 2-Way Q&A)', () => {
  let tmpDir: string;
  let db: V28CatalogDatabase;
  let server: ReturnType<express.Express['listen']>;
  let baseUrl: string;
  let boothId: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-phase4-'));
    db = new V28CatalogDatabase(path.join(tmpDir, 'v28.db'));
    const audioCache = new V28AudioCacheService(
      db,
      new LocalAudioStorageAdapter(path.join(tmpDir, 'audio')),
      new MultiProviderTtsService()
    );
    const exhSvc = new V28ExhibitionService(db);
    const excelSvc = new V28ExcelImportService(db);
    const imgSvc = new V28ProductImageService(new LocalDiskProductImageStore(path.join(tmpDir, 'images')));

    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/v28', createV28ApiRoutes(db, excelSvc, exhSvc, undefined, audioCache, undefined, undefined, imgSvc));

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}/api/v28`;

    const company = db.createCompany({ name: 'Đặc Sản Vĩnh Long' });
    const booths = db.listBooths();
    boothId = booths[0].id;
    db.assignBoothToCompany(boothId, company.id);
    db.createProduct({
      companyId: company.id,
      boothId,
      name: 'Bưởi Năm Roi OCOP',
      sku: 'VL-BUOI-01',
      price: 150000,
      currency: 'VND',
      description: 'Bưởi ngọt thanh chuẩn OCOP 4 sao',
      status: 'active',
    });
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves 6-language loop scripts, auto-detects visitor language in 2-way Q&A, persists reply, and enforces rate limit', async () => {
    for (const lang of ['vi-south', 'vi-north', 'en', 'zh', 'ko', 'th'] as const) {
      const res = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/ai-live/loop?lang=${lang}`);
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        language: string;
        items: Array<{ scriptText: string; productName: string }>;
      };
      expect(data.language).toBe(lang);
      expect(data.items).toHaveLength(1);
      expect(data.items[0].scriptText).toContain('Bưởi Năm Roi OCOP');
    }

    // 2-way Q&A language detection (Chinese, Korean, Thai, English, Vietnamese)
    const cases: Array<{ visitorName: string; question: string; expectedLang: string }> = [
      { visitorName: 'Mei', question: '这个柚子多少钱？', expectedLang: 'zh' },
      { visitorName: 'Minjun', question: '이 상품 가격 얼마예요?', expectedLang: 'ko' },
      { visitorName: 'Somchai', question: 'สินค้านี้ราคาเท่าไหร่คะ', expectedLang: 'th' },
      { visitorName: 'John', question: 'How much is this product?', expectedLang: 'en' },
      { visitorName: 'Lan', question: 'Bưởi này giá bao nhiêu vậy shop?', expectedLang: 'vi-south' },
    ];

    for (const tc of cases) {
      const askRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/ai-live/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorName: tc.visitorName, question: tc.question }),
      });
      expect(askRes.status).toBe(201);
      const askData = (await askRes.json()) as {
        detectedLanguage: string;
        answerText: string;
        commentId: string;
      };
      expect(askData.detectedLanguage).toBe(tc.expectedLang);
      expect(askData.answerText).toContain(tc.visitorName);
      expect(askData.answerText).toContain('150');
    }

    // Verify comments were persisted with AI MC replies
    const commentsRes = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/live-comments`);
    const commentsData = (await commentsRes.json()) as { comments: Array<{ replyText: string | null }> };
    expect(commentsData.comments).toHaveLength(5);
    expect(commentsData.comments.every((c) => Boolean(c.replyText))).toBe(true);

    // Rate limit check (already 5 requests; 8 more -> 13th returns 429)
    let hit429 = false;
    for (let i = 0; i < 9; i++) {
      const r = await fetch(`${baseUrl}/booths/${encodeURIComponent(boothId)}/ai-live/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorName: 'Spam', question: 'Price?' }),
      });
      if (r.status === 429) {
        hit429 = true;
        break;
      }
    }
    expect(hit429).toBe(true);
  });
});
