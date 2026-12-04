import { describe, expect, it, vi } from 'vitest';
import { globalVoiceManager } from '../services/globalVoiceManager';

describe('Grand Expo V28 Phase U19 — Live Voice Switch State Machine & Regression', () => {
  it('transitions LOADING -> PLAYING via markPlaying, switches North <-> South cleanly, and clears SWITCHING', () => {
    globalVoiceManager.resetForTests(null);
    const events: Array<{ nextVoice: string; prevVoice: string; prevState: string }> = [];
    const unsub = globalVoiceManager.registerSwitchHandler((ev) => {
      events.push({ nextVoice: ev.nextVoice, prevVoice: ev.prevVoice, prevState: ev.prevState });
      // Simulate U12 fix: handler triggers fresh fetch + markPlaying with the new generationToken
      const snap = globalVoiceManager.getSnapshot();
      expect(snap.playbackState).toBe('SWITCHING');
      const ok = globalVoiceManager.markPlaying(ev.generationToken, {
        audioId: ev.nextVoice === 'vi-south' ? 'aud-cab0e3e49315' : 'aud-bf7dd8b86e7f',
        provider: 'gemini',
        modelId: 'gemini-3.8-flash-tts',
        voiceId: 'Aoede',
        logicalVoiceId: ev.nextVoice,
        styleHash: ev.nextVoice === 'vi-south' ? 'e43f256aff97' : 'c4860e86983f',
      });
      expect(ok).toBe(true);
    });

    const session = globalVoiceManager.beginSession({
      npcId: 'booth-aether-tech',
      boothId: 'booth-aether-tech',
      narrationKey: 'product:prod-0498d24f-6',
    });
    expect(globalVoiceManager.getSnapshot().playbackState).toBe('LOADING');
    expect(globalVoiceManager.markPlaying(session.generationToken)).toBe(true);
    expect(globalVoiceManager.getSnapshot().playbackState).toBe('PLAYING');

    // Switch vi-south -> vi-north while PLAYING
    globalVoiceManager.switchVoice('vi-north');
    expect(globalVoiceManager.getSnapshot().selectedVoice).toBe('vi-north');
    expect(globalVoiceManager.getSnapshot().playbackState).toBe('PLAYING');
    expect(globalVoiceManager.getSnapshot().audioIdentity?.audioId).toBe('aud-bf7dd8b86e7f');

    // Rapid switch vi-north -> vi-south -> vi-north
    globalVoiceManager.switchVoice('vi-south');
    globalVoiceManager.switchVoice('vi-north');
    expect(events.length).toBe(3);
    expect(globalVoiceManager.getSnapshot().selectedVoice).toBe('vi-north');
    expect(globalVoiceManager.getSnapshot().playbackState).toBe('PLAYING');

    // Stale token markPlaying MUST be rejected
    expect(globalVoiceManager.markPlaying(session.generationToken)).toBe(false);

    // Target voice missing -> markError exits SWITCHING cleanly
    const nextToken = globalVoiceManager.getSnapshot().generationToken;
    expect(globalVoiceManager.markError(nextToken, 'Chưa có audio giọng này')).toBe(true);
    expect(globalVoiceManager.getSnapshot().playbackState).toBe('ERROR');

    unsub();
  });

  it('preserves PAUSED state on voice switch and does not auto-play when IDLE', () => {
    globalVoiceManager.resetForTests(null);
    const handler = vi.fn();
    const unsub = globalVoiceManager.registerSwitchHandler(handler);

    // IDLE switch -> updates preference only, handler NOT called
    globalVoiceManager.switchVoice('vi-north');
    expect(globalVoiceManager.getSnapshot().selectedVoice).toBe('vi-north');
    expect(globalVoiceManager.getSnapshot().playbackState).toBe('IDLE');
    expect(handler).not.toHaveBeenCalled();

    // PAUSED switch -> invokes handler with prevState = PAUSED
    const s = globalVoiceManager.beginSession({ boothId: 'b1', npcId: 'b1', narrationKey: 'product:p1' });
    globalVoiceManager.markPaused(s.generationToken);
    globalVoiceManager.switchVoice('vi-south');
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0].prevState).toBe('PAUSED');

    unsub();
  });
});
