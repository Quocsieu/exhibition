import crypto from 'node:crypto';

export type RegionalVoiceId = 'vi-north' | 'vi-south';

export interface RegionalVoicePreset {
  logicalVoiceId: RegionalVoiceId;
  label: string;
  region: 'north' | 'south';
  regionLabel: string;
  gender: 'female';
  provider: 'gemini';
  modelId: 'gemini-3.8-flash-tts';
  providerVoiceId: 'Aoede';
  apiMode: 'interactions';
  language: 'vi-VN';
  isDefault: boolean;
  referenceVersion: 'V1' | 'V2';
  style: string;
  styleHash: string;
  outputConfiguration: string;
}

export const DEFAULT_REGIONAL_VOICE_ID: RegionalVoiceId = 'vi-south';

// Verbatim approved style from FE/public/tts-tests/v1/config.json (Voice 1 — Miền Nam, Default)
const V1_SOUTH_STYLE =
  'Speak like a real young Vietnamese female sales consultant with a natural Southern Vietnamese accent. Use a bright, warm, sweet and friendly voice with clear Vietnamese pronunciation. Speak naturally as if welcoming a customer face-to-face, with a gentle smile and genuine enthusiasm. Maintain a moderately lively conversational pace, smooth rhythm, subtle breathing and natural pauses. Vary your intonation naturally while preserving accurate Vietnamese tones. Keep the voice light and youthful but not excessively breathy, high-pitched or childish. Avoid robotic delivery, foreign accents, exaggerated emotions and formal narration. Make the conversation feel spontaneous, sincere and human. Preserve the original dialogue exactly.';

// Verbatim approved style from FE/public/tts-tests/v2/config.json (Voice 2 — Miền Bắc)
const V2_NORTH_STYLE =
  'Speak like a real native Northern Vietnamese woman, aged 23–28, with a natural Hanoi accent.\n\nUse a clear, sweet, youthful and elegant female voice. Maintain authentic Northern Vietnamese pronunciation, accurate tones and natural articulation.\n\nImagine you are a professional exhibition sales consultant welcoming customers face-to-face, with a gentle smile and genuine enthusiasm.\n\nSpeak naturally and conversationally, with subtle breathing, smooth rhythm, short pauses and realistic variations in pitch and speaking speed.\n\nMaintain a moderately lively pace. Gently emphasize important information and soften sentence endings to sound polite, approachable and sincere.\n\nKeep the voice bright and expressive without sounding excessively breathy, high-pitched or childish.\n\nAvoid Southern Vietnamese pronunciation, foreign accents, robotic rhythm, exaggerated emotions, prolonged syllables and formal newsreader delivery.\n\nSound like a real Vietnamese woman having a natural conversation, rather than reading a prepared script.\n\nPreserve the original Vietnamese dialogue exactly. Do not add, omit or change any words.';

export function computeVoiceStyleHash(style: string, configVersion = 'v1'): string {
  return crypto
    .createHash('sha256')
    .update(`${style}|${configVersion}`)
    .digest('hex')
    .slice(0, 12);
}

export const REGIONAL_VOICE_PRESETS: Readonly<Record<RegionalVoiceId, RegionalVoicePreset>> = {
  'vi-north': {
    logicalVoiceId: 'vi-north',
    label: 'Nữ Miền Bắc (Hà Nội)',
    region: 'north',
    regionLabel: 'Miền Bắc',
    gender: 'female',
    provider: 'gemini',
    modelId: 'gemini-3.8-flash-tts',
    providerVoiceId: 'Aoede',
    apiMode: 'interactions',
    language: 'vi-VN',
    isDefault: false,
    referenceVersion: 'V2',
    style: V2_NORTH_STYLE,
    styleHash: computeVoiceStyleHash(V2_NORTH_STYLE, 'v1'),
    outputConfiguration: 'audio/wav;pcm16;24000',
  },
  'vi-south': {
    logicalVoiceId: 'vi-south',
    label: 'Nữ Miền Nam',
    region: 'south',
    regionLabel: 'Miền Nam',
    gender: 'female',
    provider: 'gemini',
    modelId: 'gemini-3.8-flash-tts',
    providerVoiceId: 'Aoede',
    apiMode: 'interactions',
    language: 'vi-VN',
    isDefault: true,
    referenceVersion: 'V1',
    style: V1_SOUTH_STYLE,
    styleHash: computeVoiceStyleHash(V1_SOUTH_STYLE, 'v1'),
    outputConfiguration: 'audio/wav;pcm16;24000',
  },
};

export const REGIONAL_VOICE_LIST: readonly RegionalVoicePreset[] = [
  REGIONAL_VOICE_PRESETS['vi-north'],
  REGIONAL_VOICE_PRESETS['vi-south'],
];

export function isRegionalVoiceId(value: unknown): value is RegionalVoiceId {
  return value === 'vi-north' || value === 'vi-south';
}

export function parseRegionalVoiceId(value: unknown): {
  valid: boolean;
  logicalVoiceId: RegionalVoiceId;
  provided: string | null;
} {
  if (value === undefined || value === null) {
    return { valid: true, logicalVoiceId: DEFAULT_REGIONAL_VOICE_ID, provided: null };
  }
  const trimmed = String(value).trim().toLowerCase();
  if (!trimmed) {
    return { valid: true, logicalVoiceId: DEFAULT_REGIONAL_VOICE_ID, provided: null };
  }
  if (isRegionalVoiceId(trimmed)) {
    return { valid: true, logicalVoiceId: trimmed, provided: trimmed };
  }
  return { valid: false, logicalVoiceId: DEFAULT_REGIONAL_VOICE_ID, provided: String(value).trim() };
}

export function resolveRegionalVoicePreset(logicalVoiceId?: string | null): RegionalVoicePreset {
  const parsed = parseRegionalVoiceId(logicalVoiceId);
  return REGIONAL_VOICE_PRESETS[parsed.logicalVoiceId];
}

/**
 * Infers logicalVoiceId ONLY for verified Google Gemini 3.8 Aoede V1/V2 assets.
 * NEVER mislabels legacy Edge, Piper, Kore, or local-fallback audio as Google Dual Voice.
 */
export function inferLogicalVoiceIdFromAsset(asset: {
  logicalVoiceId?: string | null;
  provider?: string | null;
  modelId?: string | null;
  voiceId?: string | null;
  style?: string | null;
  styleHash?: string | null;
  configVersion?: string | null;
}): RegionalVoiceId | null {
  const provider = String(asset.provider || '').trim().toLowerCase();
  const modelId = String(asset.modelId || '').trim();
  const voiceId = String(asset.voiceId || '').trim();
  if (provider !== 'gemini' || modelId !== 'gemini-3.8-flash-tts' || voiceId !== 'Aoede') {
    return null;
  }

  const explicit = String(asset.logicalVoiceId || '').trim().toLowerCase();
  if (isRegionalVoiceId(explicit)) {
    return explicit;
  }

  const cfgVer = String(asset.configVersion || 'v1').trim() || 'v1';
  const styleHash =
    String(asset.styleHash || '').trim() ||
    (asset.style ? computeVoiceStyleHash(String(asset.style), cfgVer) : '');
  if (!styleHash) return null;

  if (styleHash === REGIONAL_VOICE_PRESETS['vi-north'].styleHash) return 'vi-north';
  if (styleHash === REGIONAL_VOICE_PRESETS['vi-south'].styleHash) return 'vi-south';
  return null;
}

export function buildDualVoiceSignature(params: {
  logicalVoiceId?: RegionalVoiceId | null;
  provider: string;
  modelId: string;
  voiceId: string;
  speed?: number;
  style?: string;
  styleHash?: string;
  configVersion?: string;
}): string {
  const spd = Number(params.speed ?? 1.0).toFixed(2);
  const cfgVer = params.configVersion || 'v1';
  const styleHash =
    (params.styleHash && params.styleHash.trim()) ||
    computeVoiceStyleHash(params.style || '', cfgVer);
  const base = `${params.provider || 'unknown'}|${params.modelId || 'unknown'}|${params.voiceId || 'unknown'}|${spd}|${styleHash}`;
  if (params.logicalVoiceId && isRegionalVoiceId(params.logicalVoiceId)) {
    return `${params.logicalVoiceId}|${base}`;
  }
  return base;
}
