import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { V28AudioCacheService, LocalAudioStorageAdapter } from '../services/v28/audioCacheService.js';

describe('Grand Expo V28 Phase 5 — Audio Storage Optimization (No Dual-Voice/Visitor WAV Fallback)', () => {
  function makeBooth(prodId: string) {
    return {
      boothId: 'booth-p5-1',
      boothName: 'Gian Hàng Test P5',
      companyId: 'comp-p5-1',
      companyName: 'Công Ty Test P5',
      zoneId: 'zone-a',
      zoneName: 'Khu A',
      category: 'Nông sản',
      color: '#16a34a',
      description: 'Mô tả gian hàng test',
      tagline: 'Tagline test',
      contactEmail: '',
      contactUrl: '',
      logoUrl: '',
      bannerUrl: '',
      positionX: 0,
      positionZ: 0,
      rotationY: 0,
      width: 8,
      depth: 8,
      slots: [
        {
          slotId: 'slot_01',
          product: {
            id: prodId,
            name: 'Cà phê Arabica Cầu Đất',
            price: 250000,
            currency: 'VND',
            inStock: true,
            description: 'Hạt rang mộc nguyên chất.',
          },
        },
      ],
    } as never;
  }

  it('creates 0 WAV files, 0 DB rows, and 0 TTS calls for visitor/preload/Dual-Voice reads when audio is missing', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-p5-opt-'));
    const dbPath = path.join(tmpDir, 'test.db');
    const audioDir = path.join(tmpDir, 'audio');
    fs.mkdirSync(audioDir, { recursive: true });

    const v28Db = new V28CatalogDatabase(dbPath);
    const storage = new LocalAudioStorageAdapter(audioDir);
    const mockTts = {
      synthesizeWithFallback: vi.fn().mockRejectedValue(new Error('TTS MUST NOT BE CALLED')),
    };
    const audioCache = new V28AudioCacheService(v28Db, storage, mockTts as never);
    const booth = makeBooth('prod-p5-1');

    const t0 = performance.now();
    const northPack = await audioCache.getOrPrepareBoothAudioPack(booth, {
      allowLiveSynthesis: false,
      logicalVoiceId: 'vi-north',
    });
    const elapsedNorthMs = performance.now() - t0;

    const southPack = await audioCache.getOrPrepareBoothAudioPack(booth, {
      allowLiveSynthesis: false,
      logicalVoiceId: 'vi-south',
    });

    const visitorPack = await audioCache.getOrPrepareBoothAudioPack(booth, {
      allowLiveSynthesis: false,
      skipFallbackSynthesis: true,
    });

    expect(mockTts.synthesizeWithFallback).not.toHaveBeenCalled();
    expect(northPack.clips).toEqual([]);
    expect(northPack.generatedCount).toBe(0);
    expect(northPack.voiceReadiness.ready).toBe(false);
    expect(northPack.voiceReadiness.reason).toBe('missing_or_fallback');

    expect(southPack.clips).toEqual([]);
    expect(southPack.generatedCount).toBe(0);
    expect(visitorPack.clips).toEqual([]);
    expect(visitorPack.generatedCount).toBe(0);

    const diskFiles = fs.readdirSync(audioDir);
    const dbCount = (v28Db.getConnection().prepare('SELECT COUNT(*) AS c FROM audio_assets').get() as { c: number }).c;

    expect(diskFiles).toEqual([]);
    expect(dbCount).toBe(0);
    expect(elapsedNorthMs).toBeLessThan(200);

    v28Db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves existing ready MP3 for Dual Voice while still creating 0 WAVs for missing slots', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-p5-partial-'));
    const dbPath = path.join(tmpDir, 'test.db');
    const audioDir = path.join(tmpDir, 'audio');
    fs.mkdirSync(audioDir, { recursive: true });

    const v28Db = new V28CatalogDatabase(dbPath);
    const storage = new LocalAudioStorageAdapter(audioDir);
    const audioCache = new V28AudioCacheService(v28Db, storage, {} as never);

    const storageKey = 'product_prod-p5-2_slot_01_vi-north_abc123.mp3';
    await storage.put(storageKey, Buffer.from('ID3-fake-mp3-payload-1234567890'));
    const now = new Date().toISOString();
    v28Db.getConnection()
      .prepare(
        `INSERT INTO audio_assets (
           audio_id, entity_type, entity_id, slot_key, content_hash, language,
           voice_id, model_id, provider, source_type, speed, style, config_version,
           needs_update, is_active, logical_voice_id, style_hash, storage_key, mime_type,
           duration_sec, transcript, status, created_at, updated_at, original_filename, error_message
         ) VALUES (
           'aud-p5-mp3', 'product', 'prod-p5-2', 'slot_01', 'abc123', 'vi-VN',
           'Aoede', 'gemini-3.8-flash-tts', 'gemini', 'pre_generated', 1.0, '', 'v1',
           0, 1, 'vi-north', 'c4860e86983f', ?, 'audio/mpeg',
           12.5, 'Cà phê Arabica', 'ready', ?, ?, '', ''
         )`
      )
      .run(storageKey, now, now);

    const pack = await audioCache.getOrPrepareBoothAudioPack(makeBooth('prod-p5-2'), {
      allowLiveSynthesis: false,
      logicalVoiceId: 'vi-north',
    });

    expect(pack.clips.length).toBe(1);
    expect(pack.clips[0].audioId).toBe('aud-p5-mp3');
    expect(pack.clips[0].mimeType).toBe('audio/mpeg');
    expect(pack.cacheHits).toBe(1);
    expect(pack.generatedCount).toBe(0);
    expect(pack.voiceReadiness.ready).toBe(false);
    expect(pack.voiceReadiness.realReadyCount).toBe(1);

    const diskFiles = fs.readdirSync(audioDir);
    expect(diskFiles).toEqual([storageKey]);

    v28Db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
