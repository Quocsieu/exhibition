/**
 * TikTok Live Stream Resolver & HLS Proxy Helpers
 *
 * Extracts public HLS (.m3u8) pull URLs from a TikTok @username/live link
 * via TikTok's public api-live room endpoint and rewrites playlists so
 * hls.js can play them inside the 3D Exhibition Live Room without CORS/Referer blocks.
 */

export interface TikTokLiveResolveResult {
  isLive: boolean;
  status: number;
  uniqueId: string | null;
  roomId: string | null;
  title: string;
  coverUrl: string | null;
  viewerCount: number;
  hlsUrl: string | null;
  reason?: string;
}

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  Referer: 'https://www.tiktok.com/',
};

const ALLOWED_CDN_HOST_SUFFIXES = [
  '.tiktokcdn.com',
  '.tiktokcdn-us.com',
  '.tiktokcdn-in.com',
  '.tiktok.com',
  '.ibytedtos.com',
  '.byteoversea.com',
];

const resolveCache = new Map<string, { expiresAt: number; result: TikTokLiveResolveResult }>();
const resolveInFlight = new Map<string, Promise<TikTokLiveResolveResult>>();
const RESOLVE_CACHE_TTL_MS = 45_000;
const RESOLVE_OFFLINE_TTL_MS = 10_000;

interface ProxyCacheEntry {
  expiresAt: number;
  status: number;
  contentType: string;
  body: Buffer;
  isPlaylist: boolean;
}

const proxyResourceCache = new Map<string, ProxyCacheEntry>();
const proxyInFlight = new Map<string, Promise<ProxyCacheEntry>>();
let proxyCacheBytes = 0;
const MAX_PROXY_CACHE_ENTRIES = 64;
const MAX_PROXY_CACHE_BYTES = 48 * 1024 * 1024;
const PLAYLIST_CACHE_TTL_MS = 2_000;
const SEGMENT_CACHE_TTL_MS = 15_000;

function evictProxyCacheIfNeeded(): void {
  const now = Date.now();
  for (const [k, v] of proxyResourceCache.entries()) {
    if (v.expiresAt <= now) {
      proxyCacheBytes -= v.body.byteLength;
      proxyResourceCache.delete(k);
    }
  }
  while (
    proxyResourceCache.size >= MAX_PROXY_CACHE_ENTRIES ||
    proxyCacheBytes > MAX_PROXY_CACHE_BYTES
  ) {
    const oldestKey = proxyResourceCache.keys().next().value;
    if (!oldestKey) break;
    const oldest = proxyResourceCache.get(oldestKey);
    if (oldest) proxyCacheBytes -= oldest.body.byteLength;
    proxyResourceCache.delete(oldestKey);
  }
}

export function extractTikTokUniqueId(rawInput: string): string | null {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return null;

  const atMatch = trimmed.match(/tiktok\.com\/@([A-Za-z0-9._-]+)/i);
  if (atMatch?.[1]) return atMatch[1];

  const plainAtMatch = trimmed.match(/^@([A-Za-z0-9._-]+)$/);
  if (plainAtMatch?.[1]) return plainAtMatch[1];

  if (/^[A-Za-z0-9._-]{2,64}$/.test(trimmed) && !trimmed.includes('://')) {
    return trimmed;
  }

  return null;
}

export function isAllowedTikTokCdnUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_CDN_HOST_SUFFIXES.some(
      (suffix) => host === suffix.slice(1) || host.endsWith(suffix)
    );
  } catch {
    return false;
  }
}

export function pickBestHlsUrlFromStreamData(rawStreamData: unknown): string | null {
  if (!rawStreamData) return null;
  let parsed: Record<string, unknown> | null = null;
  if (typeof rawStreamData === 'string') {
    try {
      parsed = JSON.parse(rawStreamData) as Record<string, unknown>;
    } catch {
      return null;
    }
  } else if (typeof rawStreamData === 'object') {
    parsed = rawStreamData as Record<string, unknown>;
  }
  const dataNode = parsed?.data as Record<string, { main?: { hls?: string } }> | undefined;
  if (!dataNode || typeof dataNode !== 'object') return null;

  const priority = ['hd', 'origin', 'uhd', 'sd', 'ld'];
  for (const key of priority) {
    const candidate = dataNode[key]?.main?.hls;
    if (typeof candidate === 'string' && candidate.startsWith('https://')) {
      return candidate;
    }
  }
  for (const val of Object.values(dataNode)) {
    const candidate = val?.main?.hls;
    if (typeof candidate === 'string' && candidate.startsWith('https://')) {
      return candidate;
    }
  }
  return null;
}

export async function resolveTikTokLiveStream(
  rawUrlOrHandle: string,
  fetchFn: typeof fetch = fetch
): Promise<TikTokLiveResolveResult> {
  const uniqueId = extractTikTokUniqueId(rawUrlOrHandle);
  if (!uniqueId) {
    return {
      isLive: false,
      status: 0,
      uniqueId: null,
      roomId: null,
      title: '',
      coverUrl: null,
      viewerCount: 0,
      hlsUrl: null,
      reason: 'Không nhận diện được @username TikTok từ Link Live.',
    };
  }

  const cacheKey = uniqueId.toLowerCase();
  const cached = resolveCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const existingFlight = resolveInFlight.get(cacheKey);
  if (existingFlight) {
    return existingFlight;
  }

  const work = (async (): Promise<TikTokLiveResolveResult> => {
    const apiUrl = `https://www.tiktok.com/api-live/user/room/?aid=1988&uniqueId=${encodeURIComponent(uniqueId)}&sourceType=54`;
    try {
      const res = await fetchFn(apiUrl, {
        headers: DEFAULT_HEADERS,
        signal: AbortSignal.timeout(6500),
      });
      if (!res.ok) {
        const errRes: TikTokLiveResolveResult = {
          isLive: false,
          status: 0,
          uniqueId,
          roomId: null,
          title: '',
          coverUrl: null,
          viewerCount: 0,
          hlsUrl: null,
          reason: `TikTok trả về HTTP ${res.status}.`,
        };
        resolveCache.set(cacheKey, {
          expiresAt: Date.now() + RESOLVE_OFFLINE_TTL_MS,
          result: errRes,
        });
        return errRes;
      }

      const json = (await res.json()) as {
        data?: {
          user?: { roomId?: string; nickname?: string };
          liveRoom?: {
            status?: number;
            title?: string;
            coverUrl?: string;
            liveRoomStats?: { userCount?: number };
            streamData?: { pull_data?: { stream_data?: unknown } };
          };
        };
      };

      const liveRoom = json.data?.liveRoom;
      const status = Number(liveRoom?.status ?? 0);
      const isLive = status === 2;
      const hlsUrl = isLive
        ? pickBestHlsUrlFromStreamData(liveRoom?.streamData?.pull_data?.stream_data)
        : null;

      const result: TikTokLiveResolveResult = {
        isLive: Boolean(isLive && hlsUrl),
        status,
        uniqueId,
        roomId: json.data?.user?.roomId ? String(json.data.user.roomId) : null,
        title: String(liveRoom?.title || ''),
        coverUrl: liveRoom?.coverUrl ? String(liveRoom.coverUrl) : null,
        viewerCount: Number(liveRoom?.liveRoomStats?.userCount || 0),
        hlsUrl,
        reason: !isLive
          ? 'Kênh TikTok hiện chưa bật phiên Live (status !== 2).'
          : !hlsUrl
            ? 'Không tìm thấy luồng HLS từ phiên Live TikTok.'
            : undefined,
      };

      resolveCache.set(cacheKey, {
        expiresAt: Date.now() + (result.isLive ? RESOLVE_CACHE_TTL_MS : RESOLVE_OFFLINE_TTL_MS),
        result,
      });
      return result;
    } catch (err) {
      const errRes: TikTokLiveResolveResult = {
        isLive: false,
        status: 0,
        uniqueId,
        roomId: null,
        title: '',
        coverUrl: null,
        viewerCount: 0,
        hlsUrl: null,
        reason: err instanceof Error ? err.message : 'Lỗi kết nối TikTok Live API.',
      };
      resolveCache.set(cacheKey, {
        expiresAt: Date.now() + RESOLVE_OFFLINE_TTL_MS,
        result: errRes,
      });
      return errRes;
    } finally {
      resolveInFlight.delete(cacheKey);
    }
  })();

  resolveInFlight.set(cacheKey, work);
  return work;
}

export function rewriteHlsPlaylistUrls(
  playlistText: string,
  baseUrl: string,
  proxyEndpointPrefix: string
): string {
  const wrapUrl = (rawTarget: string): string => {
    try {
      const resolved = new URL(rawTarget, baseUrl).toString();
      if (!isAllowedTikTokCdnUrl(resolved)) return rawTarget;
      return `${proxyEndpointPrefix}?url=${encodeURIComponent(resolved)}`;
    } catch {
      return rawTarget;
    }
  };

  return playlistText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, uri: string) => {
          return `URI="${wrapUrl(uri)}"`;
        });
      }
      return wrapUrl(trimmed);
    })
    .join('\n');
}

export function getTikTokProxyHeaders(): Record<string, string> {
  return {
    'User-Agent': DEFAULT_HEADERS['User-Agent'],
    Referer: 'https://www.tiktok.com/',
    Origin: 'https://www.tiktok.com',
  };
}

/**
 * Fetches and caches a TikTok HLS playlist (.m3u8) or media segment (.ts/.m4s)
 * with in-flight deduplication so concurrent viewers share a single upstream fetch.
 */
export async function fetchTikTokProxyResource(
  targetUrl: string,
  fetchFn: typeof fetch = fetch
): Promise<ProxyCacheEntry> {
  const now = Date.now();
  const cached = proxyResourceCache.get(targetUrl);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  const inflight = proxyInFlight.get(targetUrl);
  if (inflight) {
    return inflight;
  }

  const work = (async (): Promise<ProxyCacheEntry> => {
    try {
      const upstream = await fetchFn(targetUrl, {
        headers: getTikTokProxyHeaders(),
        signal: AbortSignal.timeout(10_000),
      });
      if (!upstream.ok) {
        return {
          expiresAt: 0,
          status: upstream.status,
          contentType: 'application/json',
          body: Buffer.alloc(0),
          isPlaylist: false,
        };
      }

      const contentType = upstream.headers.get('content-type') || '';
      const isPlaylist = /mpegurl/i.test(contentType) || /\.m3u8(\?|$)/i.test(targetUrl);
      const body = Buffer.from(await upstream.arrayBuffer());
      const ttl = isPlaylist ? PLAYLIST_CACHE_TTL_MS : SEGMENT_CACHE_TTL_MS;
      const entry: ProxyCacheEntry = {
        expiresAt: Date.now() + ttl,
        status: upstream.status,
        contentType,
        body,
        isPlaylist,
      };

      if (body.byteLength > 0 && body.byteLength <= 8 * 1024 * 1024) {
        const existing = proxyResourceCache.get(targetUrl);
        if (existing) {
          proxyCacheBytes -= existing.body.byteLength;
          proxyResourceCache.delete(targetUrl);
        }
        evictProxyCacheIfNeeded();
        proxyResourceCache.set(targetUrl, entry);
        proxyCacheBytes += body.byteLength;
      }

      return entry;
    } finally {
      proxyInFlight.delete(targetUrl);
    }
  })();

  proxyInFlight.set(targetUrl, work);
  return work;
}

