import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { V28AudioCacheService, type AudioStorageAdapter } from '../services/v28/audioCacheService.js';
import { V28VoiceApprovalService } from '../services/v28/audio/voiceApprovalService.js';
import { V28AudioBatchManager } from '../services/v28/audio/audioBatchManager.js';
import { REGIONAL_VOICE_PRESETS } from '../services/v28/tts/regionalVoicePresets.js';

describe('V28 Phase 7B.2 — Legacy, North & South Audio Metadata Isolation', () => {
  let tmpDir = '';
  let db: V28CatalogDatabase;
  let cacheService: V28AudioCacheService;
  let audioDir = '';

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-p7b2-iso-'));
    audioDir = path.join(tmpDir, 'audio');
    fs.mkdirSync(audioDir, { recursive: true });
    db = new V28CatalogDatabase(path.join(tmpDir, 'test.db'));

    const storage: AudioStorageAdapter = {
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
    cacheService = new V28AudioCacheService(db, storage);

    const fakeWav = Buffer.alloc(2048, 1);
    fakeWav.write('RIFF', 0, 'ascii');
    fakeWav.writeUInt32LE(2040, 4);
    fakeWav.write('WAVEfmt ', 8, 'ascii');

    vi.spyOn(cacheService.ttsService, 'synthesizeWithFallback').mockImplementation(async (req) => ({
      result: {
        buffer: Buffer.from(fakeWav),
        mimeType: 'audio/wav',
        durationSec: 2.5,
        provider: req.preferredProvider || 'gemini',
        modelId: req.modelId || 'gemini-3.8-flash-tts',
        voiceId: req.voiceId || 'Aoede',
        language: 'vi-VN',
      },
      fallbackUsed: false,
    }));
  });

  afterAll(() => {
    try { db.close(); } catch { /* ignore */ }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('isolates Legacy, vi-north, and vi-south active records across creation, regeneration, resolution, and batch estimate', async () => {
    const conn = db.getConnection();
    const getActive = (entityId: string) =>
      conn.prepare("SELECT audio_id, logical_voice_id, is_active, storage_key FROM audio_assets WHERE entity_type = 'booth' AND entity_id = ? AND slot_key = 'welcome' AND is_active = 1").all(entityId) as Array<{
        audio_id: string;
        logical_voice_id: string;
        is_active: number;
        storage_key: string;
      }>;

    // 1. Create Legacy (logicalVoiceId omitted -> '')
    const leg1 = await cacheService.generateAdminAudio({
      entityType: 'booth',
      entityId: 'booth-iso-1',
      slotKey: 'welcome',
      transcript: 'Xin chào bản legacy v1.',
      preferredProvider: 'local-fallback',
      allowFallback: true,
    });
    expect(getActive('booth-iso-1')).toHaveLength(1);

    // 2. Create North -> must NOT deactivate Legacy
    const n1 = await cacheService.generateAdminAudio({
      entityType: 'booth',
      entityId: 'booth-iso-1',
      slotKey: 'welcome',
      transcript: 'Xin chào bản Bắc v1.',
      logicalVoiceId: 'vi-north',
      preferredProvider: 'gemini',
      modelId: REGIONAL_VOICE_PRESETS['vi-north'].modelId,
      voiceId: REGIONAL_VOICE_PRESETS['vi-north'].providerVoiceId,
      style: REGIONAL_VOICE_PRESETS['vi-north'].style,
      allowFallback: false,
    });
    expect(getActive('booth-iso-1').map((r) => r.audio_id).sort()).toEqual([leg1.asset.audioId, n1.asset.audioId].sort());

    // 3. Explicit South missing -> must NOT fall back to Legacy or North
    const missingSouth = await cacheService.resolveAudioFirst({
      entityType: 'booth',
      entityId: 'booth-iso-1',
      slotKey: 'welcome',
      logicalVoiceId: 'vi-south',
    });
    expect(missingSouth).toBeNull();

    // 4. Create South -> must NOT deactivate North or Legacy
    const s1 = await cacheService.generateAdminAudio({
      entityType: 'booth',
      entityId: 'booth-iso-1',
      slotKey: 'welcome',
      transcript: 'Xin chào bản Nam v1.',
      logicalVoiceId: 'vi-south',
      preferredProvider: 'gemini',
      modelId: REGIONAL_VOICE_PRESETS['vi-south'].modelId,
      voiceId: REGIONAL_VOICE_PRESETS['vi-south'].providerVoiceId,
      style: REGIONAL_VOICE_PRESETS['vi-south'].style,
      allowFallback: false,
    });
    expect(getActive('booth-iso-1')).toHaveLength(3);

    // 5. Regenerate North -> only old North deactivated; South & Legacy remain active; old file preserved
    const n2 = await cacheService.generateAdminAudio({
      entityType: 'booth',
      entityId: 'booth-iso-1',
      slotKey: 'welcome',
      transcript: 'Xin chào bản Bắc v2 đã cập nhật.',
      logicalVoiceId: 'vi-north',
      preferredProvider: 'gemini',
      modelId: REGIONAL_VOICE_PRESETS['vi-north'].modelId,
      voiceId: REGIONAL_VOICE_PRESETS['vi-north'].providerVoiceId,
      style: REGIONAL_VOICE_PRESETS['vi-north'].style,
      allowFallback: false,
    });
    expect(n2.asset.audioId).not.toBe(n1.asset.audioId);
    expect(fs.existsSync(path.join(audioDir, n1.asset.storageKey))).toBe(true);
    expect(getActive('booth-iso-1').map((r) => r.audio_id).sort()).toEqual([leg1.asset.audioId, n2.asset.audioId, s1.asset.audioId].sort());

    // 6. Regenerate South -> only old South deactivated
    const s2 = await cacheService.generateAdminAudio({
      entityType: 'booth',
      entityId: 'booth-iso-1',
      slotKey: 'welcome',
      transcript: 'Xin chào bản Nam v2 đã cập nhật.',
      logicalVoiceId: 'vi-south',
      preferredProvider: 'gemini',
      modelId: REGIONAL_VOICE_PRESETS['vi-south'].modelId,
      voiceId: REGIONAL_VOICE_PRESETS['vi-south'].providerVoiceId,
      style: REGIONAL_VOICE_PRESETS['vi-south'].style,
      allowFallback: false,
    });
    expect(getActive('booth-iso-1').map((r) => r.audio_id).sort()).toEqual([leg1.asset.audioId, n2.asset.audioId, s2.asset.audioId].sort());

    // 7. Regenerate Legacy -> must NOT deactivate North or South
    const leg2 = await cacheService.generateAdminAudio({
      entityType: 'booth',
      entityId: 'booth-iso-1',
      slotKey: 'welcome',
      transcript: 'Xin chào bản legacy v2.',
      preferredProvider: 'local-fallback',
      allowFallback: true,
    });
    const finalActive = getActive('booth-iso-1');
    expect(finalActive).toHaveLength(3);
    expect(finalActive.map((r) => r.audio_id).sort()).toEqual([leg2.asset.audioId, n2.asset.audioId, s2.asset.audioId].sort());

    // 8. Legacy playback compatibility (no logicalVoiceId)
    const legacyResolved = await cacheService.resolveAudioFirst({
      entityType: 'booth',
      entityId: 'booth-iso-1',
      slotKey: 'welcome',
    });
    expect(legacyResolved).not.toBeNull();

    // 9. Batch estimate skips READY assets
    const approvalSvc = new V28VoiceApprovalService(db, cacheService);
    const batchMgr = new V28AudioBatchManager(db, cacheService, approvalSvc);
    const est = batchMgr.estimateBatch({
      entityType: 'booth',
      entityIds: ['booth-iso-1'],
      logicalVoiceId: 'vi-north',
    });
    expect(est.targets.some((t) => t.entityId === 'booth-iso-1' && t.slotKey === 'welcome')).toBe(false);
  });
});
