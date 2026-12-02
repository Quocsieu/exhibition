import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

export type StorageAudioCodec = 'mp3' | 'opus' | 'wav';

export interface TranscodeAudioResult {
  buffer: Buffer;
  mimeType: string;
  compressed: boolean;
  codec: StorageAudioCodec;
  originalBytes: number;
  compressedBytes: number;
}

let cachedFfmpegPath: string | null | undefined;
let activeTranscodes = 0;
const transcodeWaiters: Array<() => void> = [];
const MAX_CONCURRENT_TRANSCODES = Math.max(
  1,
  Math.min(4, Number(process.env.TTS_TRANSCODE_CONCURRENCY || 1) || 1)
);

async function withTranscodeSemaphore<T>(fn: () => Promise<T>): Promise<T> {
  if (activeTranscodes >= MAX_CONCURRENT_TRANSCODES) {
    await new Promise<void>((resolve) => transcodeWaiters.push(resolve));
  }
  activeTranscodes += 1;
  try {
    return await fn();
  } finally {
    activeTranscodes -= 1;
    const next = transcodeWaiters.shift();
    if (next) next();
  }
}

export function resolveFfmpegBinaryPath(): string | null {
  if (cachedFfmpegPath !== undefined) return cachedFfmpegPath;
  try {
    const mod = require('ffmpeg-static') as string | { default?: string } | null;
    const bin = typeof mod === 'string' ? mod : mod?.default;
    cachedFfmpegPath = bin && typeof bin === 'string' ? bin : null;
  } catch {
    cachedFfmpegPath = null;
  }
  return cachedFfmpegPath;
}

export function resolveConfiguredStorageCodec(): StorageAudioCodec {
  const raw = String(process.env.TTS_STORAGE_CODEC || 'mp3').trim().toLowerCase();
  if (raw === 'wav' || raw === 'none' || raw === 'raw') return 'wav';
  if (raw === 'opus' || raw === 'ogg') return 'opus';
  return 'mp3';
}

function isWavMime(mimeType: string): boolean {
  const m = String(mimeType || '').toLowerCase();
  return m.includes('wav') || m.includes('pcm');
}

function isValidRiffWavBuffer(buf: Buffer): boolean {
  return (
    buf.length > 44 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WAVE'
  );
}

/**
 * Compresses uncompressed PCM/WAV TTS output into universal MP3 (48 kbps mono 24 kHz, ~8x smaller)
 * or OGG Opus (24 kbps mono, ~16x smaller) using `ffmpeg-static` via stdin/stdout pipes.
 * Falls back safely to the original buffer if ffmpeg is unavailable, input is already compressed,
 * or in synthetic test environments.
 */
export async function transcodeAudioForStorage(
  buffer: Buffer,
  mimeType: string,
  options?: { codec?: StorageAudioCodec; forceInTests?: boolean }
): Promise<TranscodeAudioResult> {
  const originalBytes = buffer.length;
  const codec = options?.codec ?? resolveConfiguredStorageCodec();
  const fallback: TranscodeAudioResult = {
    buffer,
    mimeType,
    compressed: false,
    codec: 'wav',
    originalBytes,
    compressedBytes: originalBytes,
  };

  if (codec === 'wav') return fallback;
  if (process.env.VITEST && !options?.forceInTests) return fallback;
  if (!isWavMime(mimeType) || !isValidRiffWavBuffer(buffer) || originalBytes < 2048) {
    return fallback;
  }

  const ffmpegBin = resolveFfmpegBinaryPath();
  if (!ffmpegBin) return fallback;

  const targetMime = codec === 'opus' ? 'audio/ogg' : 'audio/mpeg';
  const codecArgs =
    codec === 'opus'
      ? ['-c:a', 'libopus', '-b:a', '24k', '-vbr', 'on', '-application', 'voip', '-ac', '1', '-f', 'ogg', 'pipe:1']
      : ['-c:a', 'libmp3lame', '-b:a', '48k', '-ac', '1', '-ar', '24000', '-f', 'mp3', 'pipe:1'];

  try {
    return await withTranscodeSemaphore(async () => {
      const child = execFileAsync(
        ffmpegBin,
        ['-hide_banner', '-loglevel', 'error', '-f', 'wav', '-i', 'pipe:0', ...codecArgs],
        { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024, timeout: 15_000 }
      );
      const proc = child.child;
      if (proc.stdin) {
        proc.stdin.end(buffer);
      }
      const { stdout } = await child;
      if (Buffer.isBuffer(stdout) && stdout.length > 128 && stdout.length < originalBytes) {
        return {
          buffer: stdout,
          mimeType: targetMime,
          compressed: true,
          codec,
          originalBytes,
          compressedBytes: stdout.length,
        };
      }
      return fallback;
    });
  } catch {
    // Safe fallback to original WAV
  }
  return fallback;
}
