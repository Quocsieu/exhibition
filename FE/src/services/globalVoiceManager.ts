import { useSyncExternalStore } from 'react';

export type LogicalVoiceId = 'vi-north' | 'vi-south';

export const DEFAULT_LOGICAL_VOICE_ID: LogicalVoiceId = 'vi-south';
export const VOICE_PREFERENCE_STORAGE_KEY = 'grand-expo.voice-preference.v2';

export interface GlobalVoicePresetMeta {
  logicalVoiceId: LogicalVoiceId;
  regionLabel: string;
  provider: 'gemini';
  modelId: 'gemini-3.8-flash-tts';
  providerVoiceId: 'Aoede';
  styleVersion: 'V1' | 'V2';
  isDefault: boolean;
}

export const GLOBAL_VOICE_PRESETS: Record<LogicalVoiceId, GlobalVoicePresetMeta> = {
  'vi-north': {
    logicalVoiceId: 'vi-north',
    regionLabel: 'Miền Bắc',
    provider: 'gemini',
    modelId: 'gemini-3.8-flash-tts',
    providerVoiceId: 'Aoede',
    styleVersion: 'V2',
    isDefault: false,
  },
  'vi-south': {
    logicalVoiceId: 'vi-south',
    regionLabel: 'Miền Nam',
    provider: 'gemini',
    modelId: 'gemini-3.8-flash-tts',
    providerVoiceId: 'Aoede',
    styleVersion: 'V1',
    isDefault: true,
  },
};

export type GlobalVoicePlaybackState =
  | 'IDLE'
  | 'LOADING'
  | 'READY'
  | 'PLAYING'
  | 'PAUSED'
  | 'SWITCHING'
  | 'STOPPING'
  | 'ERROR';

export interface GlobalVoiceAudioIdentity {
  audioId: string;
  logicalVoiceId: LogicalVoiceId;
  styleHash?: string;
  contentHash?: string;
  provider?: string;
  modelId?: string;
  voiceId?: string;
}

export interface GlobalVoiceSnapshot {
  selectedVoice: LogicalVoiceId;
  playbackState: GlobalVoicePlaybackState;
  activeNpcId: string | null;
  activeBoothId: string | null;
  activeNarrationKey: string | null;
  generationToken: number;
  audioIdentity: GlobalVoiceAudioIdentity | null;
  lastError: string | null;
  dualVoiceStrictMode: boolean;
}

export interface VoicePreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isLogicalVoiceId(value: unknown): value is LogicalVoiceId {
  return value === 'vi-north' || value === 'vi-south';
}

export function parseLogicalVoiceId(value: unknown): LogicalVoiceId {
  if (typeof value !== 'string') return DEFAULT_LOGICAL_VOICE_ID;
  const trimmed = value.trim().toLowerCase();
  return isLogicalVoiceId(trimmed) ? trimmed : DEFAULT_LOGICAL_VOICE_ID;
}

export function resolveDualVoiceEnabled(): boolean {
  try {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('dualVoice')?.trim().toLowerCase();
      if (q === 'on' || q === 'true' || q === '1') return true;
      if (q === 'off' || q === 'false' || q === '0') return false;
      const stored = window.localStorage?.getItem('v28_dual_voice')?.trim().toLowerCase();
      if (stored === 'on' || stored === 'true' || stored === '1') return true;
      if (stored === 'off' || stored === 'false' || stored === '0') return false;
    }
    const env = (
      import.meta as {
        env?: { VITE_DUAL_VOICE_ENABLED?: string; MODE?: string; VITEST?: boolean | string };
      }
    ).env;
    if (env?.VITE_DUAL_VOICE_ENABLED && env.VITE_DUAL_VOICE_ENABLED.trim().toLowerCase() === 'true') {
      return true;
    }
    const isTestRuntime =
      Boolean(env?.VITEST) ||
      env?.MODE === 'test' ||
      (typeof process !== 'undefined' && Boolean(process.env?.VITEST));
    if (!isTestRuntime && typeof window !== 'undefined') {
      const host = (window.location?.hostname || '').trim().toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1') {
        return true;
      }
    }
  } catch {
    // ignore
  }
  return false;
}

function getSafeLocalStorage(custom?: VoicePreferenceStorage | null): VoicePreferenceStorage | null {
  if (custom !== undefined) return custom;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // localStorage unavailable (private mode / SecurityError)
  }
  return null;
}

export type VoiceSwitchHandler = (params: {
  nextVoice: LogicalVoiceId;
  prevVoice: LogicalVoiceId;
  prevState: GlobalVoicePlaybackState;
  generationToken: number;
}) => void;

export interface GlobalVoiceManagerOptions {
  storage?: VoicePreferenceStorage | null;
  dualVoiceStrictMode?: boolean;
}

/**
 * Centralized, framework-agnostic Global Voice Manager (Phase 3).
 *
 * Guarantees:
 * - Single source of truth for selected logical voice (`vi-north` default, `vi-south`),
 *   persisted per-browser in `localStorage` (`grand-expo.voice-preference.v1`) with
 *   automatic in-memory fallback.
 * - Never syncs preferences via Socket.IO or shared database.
 * - Monotonic `generationToken` + `AbortController` guarantees latest-user-intent-wins
 *   and prevents stale callbacks or overlapping audio across rapid voice switches.
 * - Selective subscription via `useSyncExternalStore` so `DynamicExhibitionScene` / `<Canvas>`
 *   never re-renders when voice preference changes.
 */
export class GlobalVoiceManager {
  private readonly storage: VoicePreferenceStorage | null;
  private snapshot: GlobalVoiceSnapshot;
  private activeAbortController: AbortController | null = null;
  private readonly listeners = new Set<() => void>();
  private switchHandler: VoiceSwitchHandler | null = null;

  constructor(options?: GlobalVoiceManagerOptions) {
    this.storage = getSafeLocalStorage(options?.storage);
    let initialVoice: LogicalVoiceId = DEFAULT_LOGICAL_VOICE_ID;
    if (this.storage) {
      try {
        const stored = this.storage.getItem(VOICE_PREFERENCE_STORAGE_KEY);
        if (stored !== null) {
          initialVoice = parseLogicalVoiceId(stored);
        }
      } catch {
        initialVoice = DEFAULT_LOGICAL_VOICE_ID;
      }
    }

    this.snapshot = {
      selectedVoice: initialVoice,
      playbackState: 'IDLE',
      activeNpcId: null,
      activeBoothId: null,
      activeNarrationKey: null,
      generationToken: 0,
      audioIdentity: null,
      lastError: null,
      dualVoiceStrictMode:
        options?.dualVoiceStrictMode !== undefined
          ? Boolean(options.dualVoiceStrictMode)
          : resolveDualVoiceEnabled(),
    };
  }

  public getSnapshot = (): GlobalVoiceSnapshot => this.snapshot;

  public getSelectedVoice(): LogicalVoiceId {
    return this.snapshot.selectedVoice;
  }

  public isDualVoiceStrictMode(): boolean {
    return this.snapshot.dualVoiceStrictMode;
  }

  public setDualVoiceStrictMode(enabled: boolean): void {
    if (this.snapshot.dualVoiceStrictMode === enabled) return;
    this.snapshot = { ...this.snapshot, dualVoiceStrictMode: enabled };
    this.emit();
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // isolate subscriber errors
      }
    }
  }

  public registerSwitchHandler(handler: VoiceSwitchHandler | null): () => void {
    this.switchHandler = handler;
    return () => {
      if (this.switchHandler === handler) {
        this.switchHandler = null;
      }
    };
  }

  private persistPreference(voice: LogicalVoiceId): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(VOICE_PREFERENCE_STORAGE_KEY, voice);
    } catch {
      // Ignore QuotaExceededError / SecurityError; in-memory preference remains intact
    }
  }

  public isCurrentGeneration(token: number): boolean {
    return token === this.snapshot.generationToken;
  }

  public beginSession(params: {
    npcId: string | null;
    boothId: string | null;
    narrationKey: string | null;
  }): { generationToken: number; signal: AbortSignal; voice: LogicalVoiceId } {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
    }
    const controller = new AbortController();
    this.activeAbortController = controller;
    const nextToken = this.snapshot.generationToken + 1;
    this.snapshot = {
      ...this.snapshot,
      playbackState: 'LOADING',
      activeNpcId: params.npcId,
      activeBoothId: params.boothId,
      activeNarrationKey: params.narrationKey,
      generationToken: nextToken,
      audioIdentity: null,
      lastError: null,
    };
    this.emit();
    return {
      generationToken: nextToken,
      signal: controller.signal,
      voice: this.snapshot.selectedVoice,
    };
  }

  public markReady(token: number, identity?: GlobalVoiceAudioIdentity | null): boolean {
    if (!this.isCurrentGeneration(token)) return false;
    this.snapshot = {
      ...this.snapshot,
      playbackState: 'READY',
      audioIdentity: identity ?? this.snapshot.audioIdentity,
      lastError: null,
    };
    this.emit();
    return true;
  }

  public markPlaying(token: number, identity?: GlobalVoiceAudioIdentity | null): boolean {
    if (!this.isCurrentGeneration(token)) return false;
    this.snapshot = {
      ...this.snapshot,
      playbackState: 'PLAYING',
      audioIdentity: identity ?? this.snapshot.audioIdentity,
      lastError: null,
    };
    this.emit();
    return true;
  }

  public markPaused(token?: number): void {
    if (token !== undefined && !this.isCurrentGeneration(token)) return;
    this.snapshot = { ...this.snapshot, playbackState: 'PAUSED' };
    this.emit();
  }

  public markError(token: number, message: string): boolean {
    if (!this.isCurrentGeneration(token)) return false;
    this.snapshot = {
      ...this.snapshot,
      playbackState: 'ERROR',
      lastError: message,
    };
    this.emit();
    return true;
  }

  public stopSession(options?: { keepContext?: boolean }): void {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
    const nextToken = this.snapshot.generationToken + 1;
    this.snapshot = {
      ...this.snapshot,
      playbackState: 'IDLE',
      generationToken: nextToken,
      audioIdentity: null,
      lastError: null,
      ...(options?.keepContext
        ? {}
        : { activeNpcId: null, activeBoothId: null, activeNarrationKey: null }),
    };
    this.emit();
  }

  /**
   * Switches the global logical voice (`vi-north` <-> `vi-south`).
   * - Persists preference locally (`grand-expo.voice-preference.v1`).
   * - If IDLE/STOPPING: updates preference only, does NOT auto-play.
   * - If LOADING/READY/PLAYING/PAUSED/ERROR with active booth/narration:
   *   aborts in-flight requests, increments generation token, transitions to SWITCHING,
   *   and notifies the active session handler to replay from start in the new voice.
   */
  public switchVoice(nextVoiceRaw: unknown): LogicalVoiceId {
    const nextVoice = parseLogicalVoiceId(nextVoiceRaw);
    const prevVoice = this.snapshot.selectedVoice;
    this.persistPreference(nextVoice);

    if (prevVoice === nextVoice) {
      return nextVoice;
    }

    const prevState = this.snapshot.playbackState;
    const isActive =
      prevState === 'LOADING' ||
      prevState === 'READY' ||
      prevState === 'PLAYING' ||
      prevState === 'PAUSED' ||
      prevState === 'SWITCHING';

    if (isActive && this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }

    const nextToken = this.snapshot.generationToken + 1;
    this.snapshot = {
      ...this.snapshot,
      selectedVoice: nextVoice,
      playbackState: isActive ? 'SWITCHING' : prevState === 'ERROR' ? 'IDLE' : prevState,
      generationToken: nextToken,
      audioIdentity: null,
      lastError: null,
    };
    this.emit();

    if (isActive && this.switchHandler) {
      this.switchHandler({
        nextVoice,
        prevVoice,
        prevState,
        generationToken: nextToken,
      });
    }

    return nextVoice;
  }

  public resetForTests(storage?: VoicePreferenceStorage | null): void {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
    this.switchHandler = null;
    let initialVoice: LogicalVoiceId = DEFAULT_LOGICAL_VOICE_ID;
    const targetStorage = storage !== undefined ? storage : this.storage;
    if (targetStorage) {
      try {
        const stored = targetStorage.getItem(VOICE_PREFERENCE_STORAGE_KEY);
        if (stored !== null) initialVoice = parseLogicalVoiceId(stored);
      } catch {
        initialVoice = DEFAULT_LOGICAL_VOICE_ID;
      }
    }
    this.snapshot = {
      selectedVoice: initialVoice,
      playbackState: 'IDLE',
      activeNpcId: null,
      activeBoothId: null,
      activeNarrationKey: null,
      generationToken: 0,
      audioIdentity: null,
      lastError: null,
      dualVoiceStrictMode: false,
    };
    this.emit();
  }
}

export function createGlobalVoiceManager(options?: GlobalVoiceManagerOptions): GlobalVoiceManager {
  return new GlobalVoiceManager(options);
}

export const globalVoiceManager = new GlobalVoiceManager({ storage: null });

/**
 * Selective React subscription hook — ONLY components calling this hook re-render
 * when voice preference or playback state changes.
 */
export function useGlobalVoiceSnapshot(): GlobalVoiceSnapshot {
  return useSyncExternalStore(
    globalVoiceManager.subscribe,
    globalVoiceManager.getSnapshot,
    globalVoiceManager.getSnapshot
  );
}
