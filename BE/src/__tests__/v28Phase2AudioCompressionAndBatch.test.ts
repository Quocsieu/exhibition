import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  resolveFfmpegBinaryPath,
  transcodeAudioForStorage,
} from '../services/v28/tts/audioTranscoder.js';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, '..', '..', '..');
const SAMPLE_WAV = path.join(REPO_ROOT, 'FE', 'public', 'tts-tests', 'v1', 'welcome.wav');

describe('V28 Phase 2 — Audio Compression & Storage Optimization', () => {
  it('resolves bundled ffmpeg-static binary and compresses WAV -> MP3 (~8x) and Opus (~15x)', async () => {
    const ffmpegBin = resolveFfmpegBinaryPath();
    expect(ffmpegBin).toBeTruthy();
    expect(fs.existsSync(SAMPLE_WAV)).toBe(true);

    const wavBuf = fs.readFileSync(SAMPLE_WAV);
    const mp3Res = await transcodeAudioForStorage(wavBuf, 'audio/wav', {
      codec: 'mp3',
      forceInTests: true,
    });
    expect(mp3Res.compressed).toBe(true);
    expect(mp3Res.mimeType).toBe('audio/mpeg');
    expect(mp3Res.compressedBytes).toBeLessThan(wavBuf.length / 5);

    const opusRes = await transcodeAudioForStorage(wavBuf, 'audio/wav', {
      codec: 'opus',
      forceInTests: true,
    });
    expect(opusRes.compressed).toBe(true);
    expect(opusRes.mimeType).toBe('audio/ogg');
    expect(opusRes.buffer.subarray(0, 4).toString('ascii')).toBe('OggS');
    expect(opusRes.compressedBytes).toBeLessThan(wavBuf.length / 10);
  });

  it('safely falls back to original buffer when codec=wav or buffer is tiny/non-WAV', async () => {
    const wavBuf = fs.readFileSync(SAMPLE_WAV);
    const rawRes = await transcodeAudioForStorage(wavBuf, 'audio/wav', {
      codec: 'wav',
      forceInTests: true,
    });
    expect(rawRes.compressed).toBe(false);
    expect(rawRes.mimeType).toBe('audio/wav');
    expect(rawRes.compressedBytes).toBe(wavBuf.length);

    const tiny = Buffer.from('RIFF0000WAVEfmt ');
    const tinyRes = await transcodeAudioForStorage(tiny, 'audio/wav', {
      codec: 'mp3',
      forceInTests: true,
    });
    expect(tinyRes.compressed).toBe(false);
    expect(tinyRes.buffer).toEqual(tiny);
  });
});
