import { describe, expect, it } from 'vitest';
import { resolveV28CompanyLogoUrl } from '../services/v28Api';

describe('resolveV28CompanyLogoUrl', () => {
  it('routes external company logo through matching company booth proxy, never uses another company booth, and handles loading/empty/local safely', () => {
    // 1. Empty logo -> ''
    expect(resolveV28CompanyLogoUrl({ logoUrl: '', companyId: 'comp-a', booths: [] })).toBe('');

    // 2. Local / relative logo -> preserved without requiring booths
    expect(resolveV28CompanyLogoUrl({ logoUrl: '/api/v28/product-images/logo.webp', companyId: 'comp-a', booths: undefined })).toContain('/api/v28/product-images/logo.webp');

    // 3. External URL while booths are still loading (undefined) -> '' (prevents 1st-render ORB/CORB)
    expect(resolveV28CompanyLogoUrl({ logoUrl: 'https://trienlamso.vn/client-assets/images/logo.png', companyId: 'comp-a', booths: undefined })).toBe('');

    // 4. External URL with matching company booth -> uses that booth's logo proxy
    const resolved = resolveV28CompanyLogoUrl({
      logoUrl: 'https://trienlamso.vn/client-assets/images/logo.png',
      companyId: 'comp-a',
      booths: [
        { boothId: 'booth-other', companyId: 'comp-b' },
        { boothId: 'booth-a-1', companyId: 'comp-a' },
      ],
    });
    expect(resolved).toContain('/api/v28/booths/booth-a-1/logo');
    expect(resolved).not.toContain('booth-other');

    // 5. External URL when company has 0 booths yet -> falls back to raw URL (handled by component onError)
    expect(
      resolveV28CompanyLogoUrl({
        logoUrl: 'https://example.com/logo.png',
        companyId: 'comp-new',
        booths: [{ boothId: 'booth-other', companyId: 'comp-b' }],
      })
    ).toBe('https://example.com/logo.png');
  });
});
