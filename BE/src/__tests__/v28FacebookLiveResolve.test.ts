import { describe, expect, it } from 'vitest';
import {
  cleanCanonicalFacebookVideoUrl,
  isFacebookShortShareUrl,
  resolveFacebookVideoUrl,
} from '../services/v28/facebookLiveService.js';

describe('Facebook Share Shortlink Resolver', () => {
  it('detects facebook share/v and fb.watch shortlinks while rejecting canonical or non-FB URLs', () => {
    expect(isFacebookShortShareUrl('https://www.facebook.com/share/v/1ACwnQ5jwr/')).toBe(true);
    expect(isFacebookShortShareUrl('https://fb.watch/abc123XYZ/')).toBe(true);
    expect(isFacebookShortShareUrl('https://www.facebook.com/quoc.sieu.3538/videos/2675500686229332/')).toBe(false);
    expect(isFacebookShortShareUrl('https://evil.example.com/share/v/123')).toBe(false);
  });

  it('strips tracking query params from canonical /videos/<id> and /watch/?v=<id> URLs', () => {
    expect(
      cleanCanonicalFacebookVideoUrl(
        'https://www.facebook.com/quoc.sieu.3538/videos/2675500686229332/?rdid=abc&share_url=https%3A%2F%2Ffb.com'
      )
    ).toBe('https://www.facebook.com/quoc.sieu.3538/videos/2675500686229332/');

    expect(cleanCanonicalFacebookVideoUrl('https://m.facebook.com/watch/?v=99887766&rdid=xyz')).toBe(
      'https://www.facebook.com/watch/?v=99887766'
    );
  });

  it('resolves /share/v/... redirect to canonical /videos/<id> URL and ignores non-FB redirects', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(null, {
        status: 302,
        headers: {
          location:
            'https://www.facebook.com/quoc.sieu.3538/videos/2675500686229332/?rdid=p0mf&share_url=https%3A%2F%2Ffacebook.com',
        },
      });

    const resolved = await resolveFacebookVideoUrl('https://www.facebook.com/share/v/1ACwnQ5jwr/', mockFetch);
    expect(resolved).toBe('https://www.facebook.com/quoc.sieu.3538/videos/2675500686229332/');

    const ssrfMockFetch: typeof fetch = async () =>
      new Response(null, {
        status: 302,
        headers: { location: 'http://127.0.0.1:4000/internal' },
      });
    const safeResult = await resolveFacebookVideoUrl('https://www.facebook.com/share/v/1ACwnQ5jwr/', ssrfMockFetch);
    expect(safeResult).toBe('https://www.facebook.com/share/v/1ACwnQ5jwr/');
  });
});
