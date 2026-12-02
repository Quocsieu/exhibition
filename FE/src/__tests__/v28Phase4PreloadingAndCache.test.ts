import { afterEach, describe, expect, it, vi } from 'vitest';
import { NpcAudioFirstService } from '../services/npcAudioFirstService';
import { estimateAudioBufferBytes } from '../services/npcWebAudioPlayer';
import {
  DualVoicePreloadScheduler,
  PredictiveResourceGovernor,
} from '../services/predictiveAudioScheduler';

describe('V28 Phase 4 — Intelligent Preloading & Multi-Level Audio Cache', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('estimates decoded PCM AudioBuffer memory accurately (length * channels * 4 bytes)', () => {
    // 10s @ 48kHz stereo = 480,000 * 2 * 4 = 3,840,000 bytes (~3.66 MB)
    expect(estimateAudioBufferBytes({ length: 480_000, numberOfChannels: 2 })).toBe(3_840_000);
    // 10s @ 24kHz mono = 240,000 * 1 * 4 = 960,000 bytes (~0.92 MB)
    expect(estimateAudioBufferBytes({ length: 240_000, numberOfChannels: 1 })).toBe(960_000);
  });

  it('deduplicates concurrent downloads and protects foreground consumer when background consumer aborts', async () => {
    const svc = new NpcAudioFirstService();
    let fetchCalls = 0;
    let capturedSignal: AbortSignal | undefined;
    let resolveFetch!: (res: Response) => void;

    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        fetchCalls += 1;
        capturedSignal = init?.signal as AbortSignal | undefined;
        return new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        });
      })
    );

    const bgCtrl = new AbortController();
    const fgCtrl = new AbortController();

    const pBg = svc.fetchAudioBlobFromUrl({
      audioId: 'aud-shared-1',
      audioUrl: '/api/v28/audio/aud-shared-1/stream',
      source: 'pre_generated',
      provider: 'gemini',
      voiceId: 'Aoede',
      signal: bgCtrl.signal,
    });
    const pFg = svc.fetchAudioBlobFromUrl({
      audioId: 'aud-shared-1',
      audioUrl: '/api/v28/audio/aud-shared-1/stream',
      source: 'pre_generated',
      provider: 'gemini',
      voiceId: 'Aoede',
      signal: fgCtrl.signal,
    });

    await new Promise((r) => setTimeout(r, 0));
    expect(fetchCalls).toBe(1);
    expect(svc.getMetrics().duplicateDownloadsPrevented).toBe(1);

    // Background preload cancels, but foreground still needs the audio -> underlying fetch stays alive!
    bgCtrl.abort();
    expect(capturedSignal?.aborted).toBe(false);

    resolveFetch(
      new Response(new Uint8Array(256).fill(1), {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg' },
      })
    );

    const [bgRes, fgRes] = await Promise.all([pBg, pFg]);
    expect(bgRes).toBeNull();
    expect(fgRes?.audioId).toBe('aud-shared-1');
  });

  it('aborts underlying fetch only when ALL consumers cancel', async () => {
    const svc = new NpcAudioFirstService();
    let capturedSignal: AbortSignal | undefined;

    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        capturedSignal = init?.signal as AbortSignal | undefined;
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          }, { once: true });
        });
      })
    );

    const c1 = new AbortController();
    const c2 = new AbortController();
    const p1 = svc.fetchAudioBlobFromUrl({
      audioId: 'aud-abort-all',
      audioUrl: '/api/v28/audio/aud-abort-all/stream',
      source: 'pre_generated',
      provider: 'gemini',
      voiceId: 'Aoede',
      signal: c1.signal,
    });
    const p2 = svc.fetchAudioBlobFromUrl({
      audioId: 'aud-abort-all',
      audioUrl: '/api/v28/audio/aud-abort-all/stream',
      source: 'pre_generated',
      provider: 'gemini',
      voiceId: 'Aoede',
      signal: c2.signal,
    });

    await new Promise((r) => setTimeout(r, 0));
    c1.abort();
    expect(capturedSignal?.aborted).toBe(false);
    c2.abort();
    expect(capturedSignal?.aborted).toBe(true);
    expect(await p1).toBeNull();
    expect(await p2).toBeNull();
  });

  it('caches booth audio metadata pack to eliminate redundant lookups between preload and click', async () => {
    const svc = new NpcAudioFirstService();
    let fetchCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        fetchCount += 1;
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
    expect(fetchCount).toBe(1);
    expect(svc.getMetrics().boothMetaHits).toBe(1);

    // Different logical voice -> distinct metadata entry
    await svc.getBoothAudioCached('booth-aether-tech', 'vi-south');
    expect(fetchCount).toBe(2);
  });

  it('enforces priority order, adaptive governor deferral, and voice-aware cancellation in DualVoicePreloadScheduler', async () => {
    const gov = new PredictiveResourceGovernor();
    const executed: string[] = [];
    let releaseFirst!: () => void;

    const scheduler = new DualVoicePreloadScheduler({
      governor: gov,
      executeFn: async (job, signal) => {
        executed.push(`${job.id}:${job.priority}:${job.logicalVoiceId}`);
        if (job.id === 'job-1') {
          await new Promise<void>((resolve) => {
            releaseFirst = resolve;
            signal.addEventListener('abort', () => resolve(), { once: true });
          });
        }
      },
    });

    // Block via userMoving -> deferred, not started
    gov.setUserMoving(true);
    scheduler.enqueue({
      id: 'job-p2-old',
      boothId: 'b2',
      logicalVoiceId: 'vi-north',
      priority: 2,
      slotKeys: ['welcome'],
    });
    expect(scheduler.getStats().governorDeferred).toBe(1);
    expect(executed).toEqual([]);

    // Switching voice cancels stale P2 vi-north job
    scheduler.onVoiceChanged('vi-south');
    expect(scheduler.getStats().cancelled).toBe(1);
    expect(scheduler.getStats().queued).toBe(0);

    // Unblock governor and test priority P1 > P3
    gov.resetForTests();
    scheduler.enqueue({
      id: 'job-1',
      boothId: 'b1',
      logicalVoiceId: 'vi-south',
      priority: 1,
      slotKeys: ['welcome'],
    });
    scheduler.enqueue({
      id: 'job-p3',
      boothId: 'b3',
      logicalVoiceId: 'vi-south',
      priority: 3,
      slotKeys: ['closing'],
    });
    scheduler.enqueue({
      id: 'job-p1-next',
      boothId: 'b1',
      logicalVoiceId: 'vi-south',
      priority: 1,
      slotKeys: ['company_intro'],
    });
    releaseFirst();
    await new Promise((r) => setTimeout(r, 20));
    expect(executed).toEqual([
      'job-1:1:vi-south',
      'job-p1-next:1:vi-south',
      'job-p3:3:vi-south',
    ]);
    scheduler.resetForTests();
  });
});
