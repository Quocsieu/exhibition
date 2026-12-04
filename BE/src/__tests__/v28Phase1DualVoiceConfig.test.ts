import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { describe, expect, it, vi } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';
import { computeAudioContentHash, V28AudioCacheService, type AudioStorageAdapter } from '../services/v28/audioCacheService.js';
import {
  buildDualVoiceSignature,
  computeVoiceStyleHash,
  DEFAULT_REGIONAL_VOICE_ID,
  inferLogicalVoiceIdFromAsset,
  parseRegionalVoiceId,
  REGIONAL_VOICE_PRESETS,
  resolveRegionalVoicePreset,
} from '../services/v28/tts/regionalVoicePresets.js';
import { createV28ApiRoutes } from '../routes/v28Routes.js';

function readVerifiedPresetConfig(relPath: string): { voice: string; model: string; apiMode: string; style: string } {
  const fullPath = path.resolve(process.cwd(), relPath);
  const altPath = path.resolve(process.cwd(), '..', relPath);
  const target = fs.existsSync(fullPath) ? fullPath : altPath;
  return JSON.parse(fs.readFileSync(target, 'utf8'));
}

describe('V28 Phase 1 — Google Dual Voice Configuration & Cache Isolation', () => {
  it('enforces vi-south as default and matches exact verified V1/V2 style configs', () => {
    expect(DEFAULT_REGIONAL_VOICE_ID).toBe('vi-south');
    expect(REGIONAL_VOICE_PRESETS['vi-north'].isDefault).toBe(false);
    expect(REGIONAL_VOICE_PRESETS['vi-south'].isDefault).toBe(true);

    const v1Cfg = readVerifiedPresetConfig('FE/public/tts-tests/v1/config.json');
    const v2Cfg = readVerifiedPresetConfig('FE/public/tts-tests/v2/config.json');

    const south = REGIONAL_VOICE_PRESETS['vi-south'];
    expect(south.provider).toBe('gemini');
    expect(south.modelId).toBe(v1Cfg.model);
    expect(south.providerVoiceId).toBe(v1Cfg.voice);
    expect(south.apiMode).toBe(v1Cfg.apiMode);
    expect(south.style).toBe(v1Cfg.style);

    const north = REGIONAL_VOICE_PRESETS['vi-north'];
    expect(north.provider).toBe('gemini');
    expect(north.modelId).toBe(v2Cfg.model);
    expect(north.providerVoiceId).toBe(v2Cfg.voice);
    expect(north.apiMode).toBe(v2Cfg.apiMode);
    expect(north.style).toBe(v2Cfg.style);

    expect(north.styleHash).not.toBe(south.styleHash);
  });

  it('produces distinct voice signatures, style hashes, and content hashes for same Aoede voice + text', () => {
    const north = REGIONAL_VOICE_PRESETS['vi-north'];
    const south = REGIONAL_VOICE_PRESETS['vi-south'];

    const sigNorth = buildDualVoiceSignature({
      logicalVoiceId: 'vi-north',
      provider: north.provider,
      modelId: north.modelId,
      voiceId: north.providerVoiceId,
      style: north.style,
      styleHash: north.styleHash,
    });
    const sigSouth = buildDualVoiceSignature({
      logicalVoiceId: 'vi-south',
      provider: south.provider,
      modelId: south.modelId,
      voiceId: south.providerVoiceId,
      style: south.style,
      styleHash: south.styleHash,
    });
    expect(sigNorth).not.toBe(sigSouth);
    expect(sigNorth).toContain('vi-north|');
    expect(sigSouth).toContain('vi-south|');

    const text = 'Xin chào quý khách đến với gian hàng Triển lãm Số.';
    const hashNorth = computeAudioContentHash({
      text,
      language: 'vi-VN',
      voiceId: 'Aoede',
      modelId: 'gemini-3.8-flash-tts',
      mimeType: 'audio/wav',
      provider: 'gemini',
      speed: 1.0,
      style: north.style,
      logicalVoiceId: 'vi-north',
      styleHash: north.styleHash,
      outputConfiguration: north.outputConfiguration,
    });
    const hashSouth = computeAudioContentHash({
      text,
      language: 'vi-VN',
      voiceId: 'Aoede',
      modelId: 'gemini-3.8-flash-tts',
      mimeType: 'audio/wav',
      provider: 'gemini',
      speed: 1.0,
      style: south.style,
      logicalVoiceId: 'vi-south',
      styleHash: south.styleHash,
      outputConfiguration: south.outputConfiguration,
    });
    expect(hashNorth).not.toBe(hashSouth);

    const modifiedStyleHash = computeVoiceStyleHash(`${north.style} (nhấn mạnh hơn)`, 'v1');
    expect(modifiedStyleHash).not.toBe(north.styleHash);

    // Legacy hash compatibility when dual-voice fields are omitted
    const legacyA = computeAudioContentHash({
      text,
      language: 'vi-VN',
      voiceId: 'vi-VN-HoaiMyNeural',
      modelId: 'azure-edge-neural',
      mimeType: 'audio/mpeg',
    });
    const legacyB = computeAudioContentHash({
      text,
      language: 'vi-VN',
      voiceId: 'vi-VN-HoaiMyNeural',
      modelId: 'azure-edge-neural',
      mimeType: 'audio/mpeg',
    });
    expect(legacyA).toBe(legacyB);
  });

  it('handles invalid logicalVoiceId safely and never mislabels legacy Edge/Piper/Kore audio', () => {
    expect(parseRegionalVoiceId(undefined)).toEqual({ valid: true, logicalVoiceId: 'vi-south', provided: null });
    expect(parseRegionalVoiceId('')).toEqual({ valid: true, logicalVoiceId: 'vi-south', provided: null });
    expect(parseRegionalVoiceId('vi-south')).toEqual({ valid: true, logicalVoiceId: 'vi-south', provided: 'vi-south' });
    expect(parseRegionalVoiceId('vi-central')).toEqual({
      valid: false,
      logicalVoiceId: 'vi-south',
      provided: 'vi-central',
    });
    expect(resolveRegionalVoicePreset('invalid-voice').logicalVoiceId).toBe('vi-south');

    expect(
      inferLogicalVoiceIdFromAsset({
        provider: 'edge',
        modelId: 'azure-edge-neural',
        voiceId: 'vi-VN-HoaiMyNeural',
        style: REGIONAL_VOICE_PRESETS['vi-north'].style,
      })
    ).toBeNull();
    expect(
      inferLogicalVoiceIdFromAsset({
        provider: 'gemini',
        modelId: 'gemini-3.8-flash-tts',
        voiceId: 'Kore',
        style: REGIONAL_VOICE_PRESETS['vi-north'].style,
      })
    ).toBeNull();
    expect(
      inferLogicalVoiceIdFromAsset({
        provider: 'gemini',
        modelId: 'gemini-3.8-flash-tts',
        voiceId: 'Aoede',
        style: REGIONAL_VOICE_PRESETS['vi-south'].style,
      })
    ).toBe('vi-south');
  });

  it('isolates vi-north and vi-south in SQLite + storage and preserves legacy API compatibility', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-p1-dual-'));
    const dbPath = path.join(tmpDir, 'test.db');
    const audioDir = path.join(tmpDir, 'audio');
    const db = new V28CatalogDatabase(dbPath);
    const exService = new V28ExhibitionService(db);
    fs.mkdirSync(audioDir, { recursive: true });
    const testStorage: AudioStorageAdapter = {
      driverName: 'test-fs',
      async exists(key) { return fs.existsSync(path.join(audioDir, key)); },
      async get(key) {
        const p = path.join(audioDir, key);
        return fs.existsSync(p) ? fs.readFileSync(p) : null;
      },
      async put(key, buf) { fs.writeFileSync(path.join(audioDir, key), buf); },
      async delete(key) {
        const p = path.join(audioDir, key);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      },
      async getFileStreamInfo(key, mimeType) {
        const p = path.join(audioDir, key);
        return fs.existsSync(p) ? { kind: 'file', filePath: p, size: fs.statSync(p).size, mimeType } : null;
      },
    };
    const cacheService = new V28AudioCacheService(db, testStorage);

    // Mock provider synthesis without network/quota (valid RIFF/WAVE header)
    const fakeWav = Buffer.alloc(2048, 1);
    fakeWav.write('RIFF', 0, 'ascii');
    fakeWav.writeUInt32LE(2040, 4);
    fakeWav.write('WAVEfmt ', 8, 'ascii');
    const synthSpy = vi.spyOn(cacheService.ttsService, 'synthesizeWithFallback').mockImplementation(async (req) => ({
      result: {
        buffer: Buffer.from(fakeWav),
        mimeType: 'audio/wav',
        durationSec: 2.5,
        provider: 'gemini',
        modelId: req.modelId || 'gemini-3.8-flash-tts',
        voiceId: req.voiceId || 'Aoede',
        language: 'vi-VN',
      },
      fallbackUsed: false,
    }));

    const sharedText = 'Xin chào quý khách đến với gian hàng sản phẩm nông sản OCOP.';
    const resNorth = await cacheService.synthesizeRealtimeCached({
      text: sharedText,
      entityType: 'booth',
      entityId: 'booth-dual-1',
      slotKey: 'welcome',
      logicalVoiceId: 'vi-north',
      sourceType: 'pre_generated',
    });
    const resSouth = await cacheService.synthesizeRealtimeCached({
      text: sharedText,
      entityType: 'booth',
      entityId: 'booth-dual-1',
      slotKey: 'welcome',
      logicalVoiceId: 'vi-south',
      sourceType: 'pre_generated',
    });

    expect(synthSpy).toHaveBeenCalledTimes(2);
    expect(resNorth.asset.contentHash).not.toBe(resSouth.asset.contentHash);
    expect(resNorth.asset.storageKey).not.toBe(resSouth.asset.storageKey);
    expect(resNorth.asset.logicalVoiceId).toBe('vi-north');
    expect(resSouth.asset.logicalVoiceId).toBe('vi-south');

    const hitNorth = await cacheService.resolveAudioFirst({
      entityType: 'booth',
      entityId: 'booth-dual-1',
      slotKey: 'welcome',
      logicalVoiceId: 'vi-north',
    });
    const hitSouth = await cacheService.resolveAudioFirst({
      entityType: 'booth',
      entityId: 'booth-dual-1',
      slotKey: 'welcome',
      logicalVoiceId: 'vi-south',
    });
    expect(hitNorth?.asset.audioId).toBe(resNorth.asset.audioId);
    expect(hitSouth?.asset.audioId).toBe(resSouth.asset.audioId);

    // Route checks: /tts/voices and /booths/:id/audio?voice=...
    const app = express();
    app.use(express.json());
    app.use('/api/v28', createV28ApiRoutes(db, undefined, exService, undefined, cacheService));

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}/api/v28`;

    try {
      const voicesRes = await fetch(`${baseUrl}/tts/voices`);
      expect(voicesRes.status).toBe(200);
      const voicesJson = await voicesRes.json() as { defaultVoiceId: string; voices: unknown[] };
      expect(voicesJson.defaultVoiceId).toBe('vi-south');
      expect(voicesJson.voices).toHaveLength(2);

      const activeWorld = exService.getActiveExhibitionWorld();
      const firstBoothId = activeWorld.booths[0].boothId;
      const badVoiceRes = await fetch(`${baseUrl}/booths/${firstBoothId}/audio?voice=invalid_region`);
      expect(badVoiceRes.status).toBe(400);

      const defaultAudioRes = await fetch(`${baseUrl}/booths/${firstBoothId}/audio`);
      const defaultAudioJson = await defaultAudioRes.json() as { boothId?: string; error?: string };
      expect(defaultAudioRes.status, JSON.stringify(defaultAudioJson)).toBe(200);
      expect(defaultAudioJson.boothId).toBe(firstBoothId);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    synthSpy.mockRestore();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
