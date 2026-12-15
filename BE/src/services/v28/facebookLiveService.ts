/**
 * Resolves Facebook share shortlinks (e.g. /share/v/... or fb.watch/...)
 * into canonical /videos/<id> or /watch/?v=<id> URLs so Facebook's
 * plugins/video.php embed iframe can play them directly inside the Live Room.
 */

const ALLOWED_FB_HOSTS = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'web.facebook.com',
  'fb.watch',
]);

export function isFacebookShortShareUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_FB_HOSTS.has(host)) return false;
    if (host === 'fb.watch') return true;
    return /^\/share\/(v|r|p)\//i.test(parsed.pathname);
  } catch {
    return false;
  }
}

export function cleanCanonicalFacebookVideoUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    if (!ALLOWED_FB_HOSTS.has(parsed.hostname.toLowerCase())) return rawUrl.trim();
    if (/\/videos\/\d+/i.test(parsed.pathname)) {
      return `https://www.facebook.com${parsed.pathname.replace(/\/+$/, '')}/`;
    }
    if (parsed.pathname === '/watch' || parsed.pathname === '/watch/') {
      const v = parsed.searchParams.get('v');
      if (v) return `https://www.facebook.com/watch/?v=${encodeURIComponent(v)}`;
    }
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

export async function resolveFacebookVideoUrl(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || !isFacebookShortShareUrl(trimmed)) {
    return trimmed;
  }

  let current = trimmed;
  for (let hop = 0; hop < 3; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetchImpl(current, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
      });
      const loc = resp.headers.get('location');
      if (!loc) break;
      const nextUrl = new URL(loc, current);
      if (!ALLOWED_FB_HOSTS.has(nextUrl.hostname.toLowerCase())) break;
      current = nextUrl.toString();
      if (/\/videos\/\d+/i.test(nextUrl.pathname) || nextUrl.searchParams.get('v')) {
        return cleanCanonicalFacebookVideoUrl(current);
      }
    } catch {
      break;
    } finally {
      clearTimeout(timer);
    }
  }

  return cleanCanonicalFacebookVideoUrl(current);
}

const ALLOWED_FB_CDN_SUFFIXES = [
  '.fbcdn.net',
  '.facebook.com',
  '.fbsbx.com',
];

export function isAllowedFacebookCdnUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_FB_CDN_SUFFIXES.some((s) => host === s.slice(1) || host.endsWith(s));
  } catch {
    return false;
  }
}

const fbCoverCache = new Map<string, { expiresAt: number; coverUrl: string | null }>();

export async function fetchFacebookLiveCoverUrl(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch
): Promise<string | null> {
  const canonical = await resolveFacebookVideoUrl(rawUrl, fetchImpl);
  if (!canonical) return null;
  const cached = fbCoverCache.get(canonical);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.coverUrl;
  }

  let coverUrl: string | null = null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetchImpl(canonical, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    if (resp.ok) {
      const html = await resp.text();
      const ogMatch =
        html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
      if (ogMatch?.[1]) {
        const candidate = ogMatch[1].replace(/&amp;/g, '&').trim();
        if (isAllowedFacebookCdnUrl(candidate)) {
          coverUrl = candidate;
        }
      }
    }
  } catch {
    coverUrl = null;
  } finally {
    clearTimeout(timer);
  }

  fbCoverCache.set(canonical, { expiresAt: Date.now() + 60_000, coverUrl });
  return coverUrl;
}
