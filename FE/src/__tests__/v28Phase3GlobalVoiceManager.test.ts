import { describe, expect, it, vi } from 'vitest';
import {
  createGlobalVoiceManager,
  DEFAULT_LOGICAL_VOICE_ID,
  GLOBAL_VOICE_PRESETS,
  parseLogicalVoiceId,
  VOICE_PREFERENCE_STORAGE_KEY,
  type VoicePreferenceStorage,
} from '../services/globalVoiceManager';
import { BoothPlaybackLockManager } from '../services/hybridPlaybackController';

function createMemoryStorage(initial?: Record<string, string>): VoicePreferenceStorage {
  const map = new Map<string, string>(Object.entries(initial || {}));
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

describe('V28 Phase 3 — Global Voice Manager & Preference Persistence', () => {
  it('defaults to vi-south (V1, Aoede), persists valid preferences, and falls back to vi-south on invalid values', () => {
    expect(DEFAULT_LOGICAL_VOICE_ID).toBe('vi-south');
    expect(GLOBAL_VOICE_PRESETS['vi-south'].isDefault).toBe(true);
    expect(GLOBAL_VOICE_PRESETS['vi-north'].isDefault).toBe(false);
    expect(GLOBAL_VOICE_PRESETS['vi-north'].styleVersion).toBe('V2');
    expect(GLOBAL_VOICE_PRESETS['vi-south'].styleVersion).toBe('V1');
    expect(parseLogicalVoiceId('invalid-voice')).toBe('vi-south');
    expect(parseLogicalVoiceId(null)).toBe('vi-south');

    const storage = createMemoryStorage();
    const mgr = createGlobalVoiceManager({ storage });
    expect(mgr.getSelectedVoice()).toBe('vi-south');

    mgr.switchVoice('vi-north');
    expect(mgr.getSelectedVoice()).toBe('vi-north');
    expect(storage.getItem(VOICE_PREFERENCE_STORAGE_KEY)).toBe('vi-north');

    // Simulate F5 reload with same storage
    const reloadedMgr = createGlobalVoiceManager({ storage });
    expect(reloadedMgr.getSelectedVoice()).toBe('vi-north');

    // Corrupt stored preference -> falls back safely to vi-south
    const corruptStorage = createMemoryStorage({ [VOICE_PREFERENCE_STORAGE_KEY]: 'vi-central-bad' });
    const corruptMgr = createGlobalVoiceManager({ storage: corruptStorage });
    expect(corruptMgr.getSelectedVoice()).toBe('vi-south');
  });

  it('falls back to in-memory preference when localStorage is unavailable or throws', () => {
    const throwingStorage: VoicePreferenceStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const mgr = createGlobalVoiceManager({ storage: throwingStorage });
    expect(mgr.getSelectedVoice()).toBe('vi-south');
    expect(() => mgr.switchVoice('vi-north')).not.toThrow();
    expect(mgr.getSelectedVoice()).toBe('vi-north');
  });

  it('keeps independent browser sessions isolated and does not auto-play when IDLE', () => {
    const visitorA = createGlobalVoiceManager({ storage: createMemoryStorage() });
    const visitorB = createGlobalVoiceManager({ storage: createMemoryStorage() });

    const switchSpyA = vi.fn();
    visitorA.registerSwitchHandler(switchSpyA);

    visitorA.switchVoice('vi-north');
    expect(visitorA.getSelectedVoice()).toBe('vi-north');
    expect(visitorB.getSelectedVoice()).toBe('vi-south');
    // When IDLE, switching voice updates preference without auto-playing
    expect(switchSpyA).not.toHaveBeenCalled();
  });

  it('cancels active request, prevents stale callbacks, and resolves latest intent on rapid switching', () => {
    const mgr = createGlobalVoiceManager({ storage: createMemoryStorage(), dualVoiceStrictMode: true });
    const switchCalls: string[] = [];
    mgr.registerSwitchHandler(({ nextVoice, generationToken }) => {
      switchCalls.push(`${nextVoice}:${generationToken}`);
    });

    const s1 = mgr.beginSession({ npcId: 'booth-1', boothId: 'booth-1', narrationKey: 'booth:booth-1' });
    expect(s1.voice).toBe('vi-south');
    expect(s1.signal.aborted).toBe(false);
    expect(mgr.markPlaying(s1.generationToken, { audioId: 'aud-1', logicalVoiceId: 'vi-south' })).toBe(true);

    // Rapid switch: vi-south -> vi-north -> vi-south
    mgr.switchVoice('vi-north');
    expect(s1.signal.aborted).toBe(true);
    expect(mgr.markPlaying(s1.generationToken)).toBe(false); // stale callback blocked

    const tNorth = mgr.getSnapshot().generationToken;
    mgr.switchVoice('vi-south');
    const tFinal = mgr.getSnapshot().generationToken;
    expect(tFinal).toBeGreaterThan(tNorth);
    expect(mgr.isCurrentGeneration(tNorth)).toBe(false);
    expect(mgr.isCurrentGeneration(tFinal)).toBe(true);
    expect(mgr.getSelectedVoice()).toBe('vi-south');
    expect(switchCalls.length).toBe(2);
  });

  it('preserves ONE BOOTH ONE VOICE lock compatibility and strict missing-audio error state without fallback', () => {
    const mgr = createGlobalVoiceManager({ storage: createMemoryStorage(), dualVoiceStrictMode: true });
    const lockMgr = new BoothPlaybackLockManager();

    lockMgr.lockBoothToAudioTts('booth-aether-tech', {
      engine: 'backend-audio-tts',
      provider: 'gemini',
      modelId: 'gemini-3.8-flash-tts',
      voiceId: 'Aoede',
      voiceSignature: 'gemini|gemini-3.8-flash-tts|Aoede|1.00|vi-north',
    });
    expect(
      lockMgr.matchesLockedAudioSignature(
        'booth-aether-tech',
        'gemini|gemini-3.8-flash-tts|Aoede|1.00|vi-south'
      )
    ).toBe(false);

    // Explicit voice switch resets booth lock safely
    lockMgr.resetBooth('booth-aether-tech');
    expect(lockMgr.getLockState('booth-aether-tech')).toBe('UNLOCKED');

    // Missing audio sets ERROR while preserving user voice preference
    mgr.switchVoice('vi-south');
    const s = mgr.beginSession({ npcId: 'booth-x', boothId: 'booth-x', narrationKey: 'booth:booth-x' });
    expect(mgr.markError(s.generationToken, 'Missing vi-south audio')).toBe(true);
    expect(mgr.getSnapshot().playbackState).toBe('ERROR');
    expect(mgr.getSelectedVoice()).toBe('vi-south');

    mgr.stopSession();
    expect(mgr.getSnapshot().playbackState).toBe('IDLE');
    expect(mgr.getSelectedVoice()).toBe('vi-south');
  });
});
