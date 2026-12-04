import { describe, expect, it, vi } from 'vitest';
import {
  createGlobalVoiceManager,
  resolveDualVoiceEnabled,
  type VoicePreferenceStorage,
} from '../services/globalVoiceManager';
import { NpcAudioFirstService } from '../services/npcAudioFirstService';

function memStorage(initial?: Record<string, string>): VoicePreferenceStorage {
  const m = new Map<string, string>(Object.entries(initial || {}));
  return {
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    setItem: (k, v) => {
      m.set(k, v);
    },
  };
}

describe('V28 Phase 5 — NPC Integration & Global Voice Switching UI', () => {
  it('gates Dual Voice Strict Mode safely off by default unless explicitly enabled', () => {
    expect(resolveDualVoiceEnabled()).toBe(false);
    const mgr = createGlobalVoiceManager({ storage: memStorage() });
    expect(mgr.isDualVoiceStrictMode()).toBe(false);
  });

  it('preserves PAUSED intent when switching voices while paused', () => {
    const mgr = createGlobalVoiceManager({
      storage: memStorage(),
      dualVoiceStrictMode: true,
    });
    const handlerCalls: Array<{ nextVoice: string; prevState: string }> = [];
    mgr.registerSwitchHandler(({ nextVoice, prevState, generationToken }) => {
      handlerCalls.push({ nextVoice, prevState });
      if (prevState === 'PAUSED') {
        mgr.markPaused(generationToken);
      }
    });

    const s = mgr.beginSession({
      npcId: 'booth-aether-tech',
      boothId: 'booth-aether-tech',
      narrationKey: 'booth:booth-aether-tech',
    });
    mgr.markPlaying(s.generationToken, {
      audioId: 'aud-695143e4b469',
      logicalVoiceId: 'vi-south',
    });
    mgr.markPaused(s.generationToken);
    expect(mgr.getSnapshot().playbackState).toBe('PAUSED');

    mgr.switchVoice('vi-north');
    expect(mgr.getSelectedVoice()).toBe('vi-north');
    expect(handlerCalls).toEqual([{ nextVoice: 'vi-north', prevState: 'PAUSED' }]);
    expect(mgr.getSnapshot().playbackState).toBe('PAUSED');
  });

  it('invalidates cached booth metadata on Admin edit or publish so stale audio is never served', async () => {
    const svc = new NpcAudioFirstService();
    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls += 1;
        return new Response(
          JSON.stringify({
            boothId: 'booth-aether-tech',
            storageDriver: 'local',
            liveGeminiTtsEnabled: true,
            clips: [],
            cacheHits: 0,
            generatedCount: 0,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    await svc.getBoothAudioCached('booth-aether-tech', 'vi-north');
    await svc.getBoothAudioCached('booth-aether-tech', 'vi-north');
    expect(calls).toBe(1);

    svc.invalidateBoothMetaCache('booth-aether-tech');
    await svc.getBoothAudioCached('booth-aether-tech', 'vi-north');
    expect(calls).toBe(2);
    vi.restoreAllMocks();
  });
});
