import { describe, expect, it } from 'vitest';
import {
  extractTikTokUniqueId,
  isAllowedTikTokCdnUrl,
  pickBestHlsUrlFromStreamData,
  resolveTikTokLiveStream,
  rewriteHlsPlaylistUrls,
} from '../services/v28/tiktokLiveStreamService.js';

describe('TikTok Live Stream Resolver & Proxy Helpers', () => {
  it('extracts uniqueId from TikTok live URLs and @handles', () => {
    expect(extractTikTokUniqueId('https://www.tiktok.com/@nongsandemo/live')).toBe('nongsandemo');
    expect(extractTikTokUniqueId('https://tiktok.com/@shop_247?lang=vi')).toBe('shop_247');
    expect(extractTikTokUniqueId('@myshop.vn')).toBe('myshop.vn');
    expect(extractTikTokUniqueId('myshop_handle')).toBe('myshop_handle');
    expect(extractTikTokUniqueId('https://www.facebook.com/live/123')).toBeNull();
  });

  it('enforces strict HTTPS TikTok CDN allowlist for SSRF protection', () => {
    expect(isAllowedTikTokCdnUrl('https://pull-hls-f16-tt01.tiktokcdn.com/stage/stream/index.m3u8')).toBe(true);
    expect(isAllowedTikTokCdnUrl('https://pull-f5.tiktokcdn-us.com/live/seg.ts')).toBe(true);
    expect(isAllowedTikTokCdnUrl('http://pull-hls-f16-tt01.tiktokcdn.com/stream.m3u8')).toBe(false);
    expect(isAllowedTikTokCdnUrl('https://127.0.0.1:4000/internal')).toBe(false);
    expect(isAllowedTikTokCdnUrl('https://evil.example.com/tiktokcdn.com/stream.m3u8')).toBe(false);
  });

  it('picks best HLS url from pull_data.stream_data and rewrites HLS playlist URLs', () => {
    const streamData = JSON.stringify({
      data: {
        sd: { main: { hls: 'https://pull-hls-f16-tt01.tiktokcdn.com/sd/index.m3u8' } },
        hd: { main: { hls: 'https://pull-hls-f16-tt01.tiktokcdn.com/hd/index.m3u8?expire=123' } },
      },
    });
    expect(pickBestHlsUrlFromStreamData(streamData)).toBe(
      'https://pull-hls-f16-tt01.tiktokcdn.com/hd/index.m3u8?expire=123'
    );

    const playlist = [
      '#EXTM3U',
      '#EXT-X-MAP:URI="init.mp4"',
      'chunk_001.ts',
      'https://pull-hls-f16-tt01.tiktokcdn.com/hd/chunk_002.ts',
    ].join('\n');
    const rewritten = rewriteHlsPlaylistUrls(
      playlist,
      'https://pull-hls-f16-tt01.tiktokcdn.com/hd/index.m3u8?expire=123',
      '/api/v28/booths/b001/tiktok-live/proxy'
    );
    expect(rewritten).toContain(
      '#EXT-X-MAP:URI="/api/v28/booths/b001/tiktok-live/proxy?url=https%3A%2F%2Fpull-hls-f16-tt01.tiktokcdn.com%2Fhd%2Finit.mp4"'
    );
    expect(rewritten).toContain(
      '/api/v28/booths/b001/tiktok-live/proxy?url=https%3A%2F%2Fpull-hls-f16-tt01.tiktokcdn.com%2Fhd%2Fchunk_001.ts'
    );
    expect(rewritten).toContain(
      '/api/v28/booths/b001/tiktok-live/proxy?url=https%3A%2F%2Fpull-hls-f16-tt01.tiktokcdn.com%2Fhd%2Fchunk_002.ts'
    );
  });

  it('resolves live vs offline state from TikTok api-live response', async () => {
    const mockLiveFetch = (async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          user: { roomId: '999001' },
          liveRoom: {
            status: 2,
            title: 'Live Nông Sản',
            coverUrl: 'https://p16.tiktokcdn.com/cover.jpg',
            liveRoomStats: { userCount: 42 },
            streamData: {
              pull_data: {
                stream_data: JSON.stringify({
                  data: {
                    origin: { main: { hls: 'https://pull-hls-f16-tt01.tiktokcdn.com/live/index.m3u8' } },
                  },
                }),
              },
            },
          },
        },
      }),
    })) as unknown as typeof fetch;

    const liveRes = await resolveTikTokLiveStream('https://www.tiktok.com/@live_demo_unit/live', mockLiveFetch);
    expect(liveRes.isLive).toBe(true);
    expect(liveRes.roomId).toBe('999001');
    expect(liveRes.viewerCount).toBe(42);
    expect(liveRes.hlsUrl).toBe('https://pull-hls-f16-tt01.tiktokcdn.com/live/index.m3u8');

    const mockOfflineFetch = (async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          user: { roomId: '999002' },
          liveRoom: { status: 4, title: 'Ended' },
        },
      }),
    })) as unknown as typeof fetch;

    const offRes = await resolveTikTokLiveStream('https://www.tiktok.com/@offline_demo_unit/live', mockOfflineFetch);
    expect(offRes.isLive).toBe(false);
    expect(offRes.hlsUrl).toBeNull();
  });
});

