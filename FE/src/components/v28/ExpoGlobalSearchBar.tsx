import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { V28BoothPlacementView, V28Product } from '../../services/v28Api';
import { useUiLocale } from '../../services/uiLocaleManager';

export interface ExpoGlobalSearchBarProps {
  booths: V28BoothPlacementView[];
  focusedBooth: V28BoothPlacementView | null;
  cameraMode: 'overview' | 'explore' | 'focus';
  isMobile: boolean;
  canGoBack?: boolean;
  onGoBack?: () => void;
  onSelectBooth: (booth: V28BoothPlacementView) => void;
  onSelectProduct: (booth: V28BoothPlacementView, product: V28Product, slotId: string) => void;
}

function normalizeText(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

interface BoothHit {
  kind: 'booth';
  booth: V28BoothPlacementView;
  code: string;
  title: string;
  subtitle: string;
  productCount: number;
  score: number;
}

interface ProductHit {
  kind: 'product';
  booth: V28BoothPlacementView;
  product: V28Product;
  slotId: string;
  boothCode: string;
  boothTitle: string;
  score: number;
}

export const ExpoGlobalSearchBar: React.FC<ExpoGlobalSearchBarProps> = ({
  booths,
  focusedBooth,
  cameraMode,
  isMobile,
  canGoBack = false,
  onGoBack,
  onSelectBooth,
  onSelectProduct,
}) => {
  const [uiLocale, , setUiLocale] = useUiLocale();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const tr = (vi: string, en: string, zh: string) =>
    uiLocale === 'en' ? en : uiLocale === 'zh' ? zh : vi;

  useEffect(() => {
    const onDocDown = (e: MouseEvent | TouchEvent) => {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('touchstart', onDocDown, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('touchstart', onDocDown);
    };
  }, []);

  const results = useMemo(() => {
    const q = normalizeText(query);
    const boothHits: BoothHit[] = [];
    const productHits: ProductHit[] = [];

    for (const b of booths) {
      const num = (Number.isFinite(b.slotIndex) ? b.slotIndex : 0) + 1;
      const code = `${b.zoneCode}-${num}`;
      const title = (b.companyName || b.boothName || `Gian #${num}`).trim();
      const slots = b.slots || [];
      const productCount = slots.reduce((acc, s) => acc + (s.product ? 1 : 0), 0);
      const isCotab = b.boothId === 'v28-46a2b5-b022';
      const isCurrent = focusedBooth?.boothId === b.boothId;

      if (!q) {
        boothHits.push({
          kind: 'booth',
          booth: b,
          code,
          title,
          subtitle: b.category || `${tr('Khu', 'Zone', '区域')} ${b.zoneCode}`,
          productCount,
          score: (isCotab ? 1000 : 0) + (productCount > 0 ? 100 + productCount : 0) - num * 0.01,
        });
      } else {
        const hay = normalizeText(
          `${code} ${b.zoneCode}${num} #${num} khu ${b.zoneCode} zone ${b.zoneCode} ${title} ${b.boothName || ''} ${b.category || ''} ${b.tagline || ''} ${b.description || ''}`
        );
        if (hay.includes(q)) {
          let score = 10;
          if (normalizeText(code) === q || normalizeText(`${b.zoneCode}${num}`) === q) score += 120;
          if (normalizeText(title).includes(q)) score += 60;
          if (isCotab) score += 30;
          if (productCount > 0) score += 15;
          boothHits.push({
            kind: 'booth',
            booth: b,
            code,
            title,
            subtitle: b.category || `${tr('Khu', 'Zone', '区域')} ${b.zoneCode}`,
            productCount,
            score,
          });
        }

        for (const s of slots) {
          if (!s.product) continue;
          const p = s.product;
          const pHay = normalizeText(`${p.name || ''} ${p.description || ''} ${p.category || ''}`);
          if (pHay.includes(q)) {
            let pScore = 20;
            if (normalizeText(p.name || '').includes(q)) pScore += 50;
            if (isCurrent) pScore += 40;
            productHits.push({
              kind: 'product',
              booth: b,
              product: p,
              slotId: s.slotId,
              boothCode: code,
              boothTitle: title,
              score: pScore,
            });
          }
        }
      }
    }

    boothHits.sort((a, b) => b.score - a.score);
    productHits.sort((a, b) => b.score - a.score);
    return {
      booths: boothHits.slice(0, q ? 12 : 8),
      products: productHits.slice(0, 10),
    };
  }, [booths, focusedBooth?.boothId, query, uiLocale]);

  const isCotabFocus = cameraMode === 'focus' && focusedBooth?.boothId === 'v28-46a2b5-b022';
  const showInlineFlags = isCotabFocus || (!isMobile && cameraMode === 'focus');
  const isMobileWithTopRightHud = isMobile && !isCotabFocus;

  const handlePickBooth = (b: V28BoothPlacementView) => {
    setOpen(false);
    inputRef.current?.blur();
    onSelectBooth(b);
  };

  const handlePickProduct = (hit: ProductHit) => {
    setOpen(false);
    inputRef.current?.blur();
    onSelectProduct(hit.booth, hit.product, hit.slotId);
  };

  const quickChips = [
    { label: 'COTAB', q: 'COTAB' },
    { label: tr('Nông nghiệp', 'Agriculture', '农业'), q: 'Nông nghiệp' },
    { label: tr('Khu A', 'Zone A', 'A区'), q: 'Khu A' },
    { label: tr('Khu B', 'Zone B', 'B区'), q: 'Khu B' },
    { label: tr('Khu D', 'Zone D', 'D区'), q: 'Khu D' },
  ];

  return (
    <div
      ref={containerRef}
      role="search"
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        top: isMobile ? 'max(10px, env(safe-area-inset-top, 10px))' : 14,
        left: isMobile ? 10 : 16,
        right: isMobile && isCotabFocus ? 10 : undefined,
        width: isMobile
          ? isMobileWithTopRightHud
            ? 'min(210px, calc(100vw - 182px))'
            : undefined
          : showInlineFlags
            ? 438
            : 310,
        zIndex: 10025,
        pointerEvents: 'auto',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 6 : 8, width: '100%' }}>
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          height: isMobile ? 38 : 42,
          padding: isMobile ? '0 10px' : '0 13px',
          borderRadius: 999,
          background: 'rgba(10, 18, 34, 0.86)',
          border: open
            ? '1px solid rgba(52, 211, 153, 0.85)'
            : '1px solid rgba(148, 163, 184, 0.38)',
          boxShadow: open
            ? '0 12px 32px rgba(0, 0, 0, 0.55), 0 0 0 2px rgba(16, 185, 129, 0.22)'
            : '0 8px 24px rgba(0, 0, 0, 0.36)',
          backdropFilter: 'blur(14px)',
          transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
        }}
      >
        <span style={{ fontSize: isMobile ? 13 : 14, opacity: 0.9, flexShrink: 0 }}>🔍</span>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
              setOpen(false);
              inputRef.current?.blur();
            } else if (e.key === 'Enter') {
              if (results.products.length > 0 && query.trim()) {
                handlePickProduct(results.products[0]);
              } else if (results.booths.length > 0) {
                handlePickBooth(results.booths[0].booth);
              }
            }
          }}
          placeholder={tr(
            isMobile ? 'Tìm gian, sản phẩm...' : 'Tìm gian hàng, sản phẩm, khu...',
            isMobile ? 'Search booths...' : 'Search booths, products, zones...',
            isMobile ? '搜索展位、产品...' : '搜索展位、产品、区域...'
          )}
          aria-label={tr('Tìm kiếm gian hàng và sản phẩm', 'Search booths and products', '搜索展位和产品')}
          style={{
            flex: 1,
            minWidth: 0,
            border: 'none',
            outline: 'none',
            background: 'transparent',
            color: '#f8fafc',
            fontSize: isMobile ? 12.5 : 13.5,
            fontWeight: 600,
          }}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            style={{
              width: 20,
              height: 20,
              borderRadius: '50%',
              border: 'none',
              background: 'rgba(148, 163, 184, 0.28)',
              color: '#e2e8f0',
              fontSize: 11,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            ✕
          </button>
        )}
      </div>

      {/* Inline 3-flag Language Bar right beside Search Bar (Desktop Focus on all booths + Mobile COTAB) */}
      {showInlineFlags && (
        <div
          aria-label="Language selector"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            height: isMobile ? 38 : 42,
            padding: '0 6px',
            borderRadius: 999,
            background: 'rgba(10, 18, 34, 0.86)',
            border: '1px solid rgba(148, 163, 184, 0.38)',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.36)',
            backdropFilter: 'blur(14px)',
            flexShrink: 0,
          }}
        >
          {(
            [
              { code: 'vi', label: 'Tiếng Việt' },
              { code: 'en', label: 'English' },
              { code: 'zh', label: '中文' },
            ] as const
          ).map((item) => {
            const active = uiLocale === item.code;
            return (
              <button
                key={item.code}
                type="button"
                title={item.label}
                aria-label={item.label}
                onClick={() => setUiLocale(item.code)}
                style={{
                  width: isMobile ? 32 : 34,
                  height: isMobile ? 26 : 28,
                  padding: 0,
                  borderRadius: 7,
                  border: active ? '2px solid #38bdf8' : '1px solid rgba(148,163,184,0.32)',
                  background: active ? 'rgba(56, 189, 248, 0.22)' : 'transparent',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
              >
                {item.code === 'vi' && (
                  <svg viewBox="0 0 30 20" width="24" height="16">
                    <rect width="30" height="20" rx="2" fill="#da251d" />
                    <polygon points="15,4 16.5,8.6 21.3,8.6 17.4,11.4 18.9,16 15,13.2 11.1,16 12.6,11.4 8.7,8.6 13.5,8.6" fill="#ffde00" />
                  </svg>
                )}
                {item.code === 'en' && (
                  <svg viewBox="0 0 30 20" width="24" height="16">
                    <rect width="30" height="20" rx="2" fill="#012169" />
                    <path d="M0,0 L30,20 M30,0 L0,20" stroke="#fff" strokeWidth="3.6" />
                    <path d="M0,0 L30,20 M30,0 L0,20" stroke="#c8102e" strokeWidth="1.6" />
                    <path d="M15,0 V20 M0,10 H30" stroke="#fff" strokeWidth="5.4" />
                    <path d="M15,0 V20 M0,10 H30" stroke="#c8102e" strokeWidth="3" />
                  </svg>
                )}
                {item.code === 'zh' && (
                  <svg viewBox="0 0 30 20" width="24" height="16">
                    <rect width="30" height="20" rx="2" fill="#de2910" />
                    <polygon points="6.5,4.2 7.4,6.9 10.2,6.9 7.9,8.5 8.8,11.2 6.5,9.5 4.2,11.2 5.1,8.5 2.8,6.9 5.6,6.9" fill="#ffde00" />
                    <circle cx="12.2" cy="4.2" r="0.9" fill="#ffde00" />
                    <circle cx="13.8" cy="6.2" r="0.9" fill="#ffde00" />
                    <circle cx="13.8" cy="8.9" r="0.9" fill="#ffde00" />
                    <circle cx="12.2" cy="10.9" r="0.9" fill="#ffde00" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
      </div>

      {open && (
        <div
          role="listbox"
          onTouchStart={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          style={{
            marginTop: 8,
            width: isMobile ? 'min(330px, calc(100vw - 20px))' : 350,
            maxHeight: isMobile ? '54dvh' : '60vh',
            overflowY: 'auto',
            borderRadius: 16,
            padding: 10,
            background: 'rgba(8, 15, 29, 0.96)',
            border: '1px solid rgba(52, 211, 153, 0.42)',
            boxShadow: '0 22px 54px rgba(0, 0, 0, 0.68)',
            backdropFilter: 'blur(16px)',
            color: '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {/* Quick Filter Chips */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {quickChips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => setQuery(chip.q)}
                style={{
                  padding: '4px 9px',
                  borderRadius: 999,
                  border: '1px solid rgba(52, 211, 153, 0.35)',
                  background: 'rgba(16, 185, 129, 0.14)',
                  color: '#a7f3d0',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Product Results */}
          {results.products.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ fontSize: 10.5, fontWeight: 800, color: '#38bdf8', letterSpacing: 0.4 }}>
                🛍️ {tr('SẢN PHẨM TÌM THẤY', 'MATCHING PRODUCTS', '匹配产品')} ({results.products.length})
              </div>
              {results.products.map((hit) => (
                <button
                  key={`${hit.booth.boothId}-${hit.slotId}-${hit.product.id}`}
                  type="button"
                  onClick={() => handlePickProduct(hit)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 10,
                    border: '1px solid rgba(56, 189, 248, 0.24)',
                    background: 'rgba(30, 41, 59, 0.65)',
                    color: '#f8fafc',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {hit.product.name}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: '#94a3b8',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {hit.boothCode} · {hit.boothTitle}
                    </div>
                  </div>
                  <span style={{ fontSize: 11, color: '#34d399', fontWeight: 800, flexShrink: 0 }}>
                    {tr('Xem →', 'View →', '查看 →')}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Booth Results */}
          {results.booths.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ fontSize: 10.5, fontWeight: 800, color: '#fbbf24', letterSpacing: 0.4 }}>
                🏛️{' '}
                {query.trim()
                  ? `${tr('GIAN HÀNG', 'BOOTHS', '展位')} (${results.booths.length})`
                  : tr('GIAN HÀNG NỔI BẬT', 'FEATURED BOOTHS', '热门展位')}
              </div>
              {results.booths.map((hit) => {
                const isActive = focusedBooth?.boothId === hit.booth.boothId;
                return (
                  <button
                    key={hit.booth.boothId}
                    type="button"
                    onClick={() => handlePickBooth(hit.booth)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: isActive
                        ? '1px solid rgba(52, 211, 153, 0.7)'
                        : '1px solid rgba(148, 163, 184, 0.18)',
                      background: isActive ? 'rgba(16, 185, 129, 0.18)' : 'rgba(255, 255, 255, 0.04)',
                      color: '#f8fafc',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span
                          style={{
                            padding: '2px 7px',
                            borderRadius: 999,
                            background: '#fbbf24',
                            color: '#0f172a',
                            fontSize: 10.5,
                            fontWeight: 800,
                            flexShrink: 0,
                          }}
                        >
                          {hit.code}
                        </span>
                        <span
                          style={{
                            fontSize: 12.5,
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {hit.title}
                        </span>
                      </div>
                      <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                        {hit.subtitle}
                        {hit.productCount > 0
                          ? ` · ${hit.productCount} ${tr('sản phẩm', 'products', '产品')}`
                          : ''}
                      </div>
                    </div>
                    <span style={{ fontSize: 11, color: '#38bdf8', fontWeight: 700, flexShrink: 0 }}>
                      {isActive ? tr('Đang xem', 'Active', '当前') : tr('Đi tới →', 'Go →', '前往 →')}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {results.booths.length === 0 && results.products.length === 0 && (
            <div style={{ padding: '14px 8px', textAlign: 'center', fontSize: 12.5, color: '#94a3b8' }}>
              {tr(
                'Không tìm thấy gian hàng hoặc sản phẩm phù hợp.',
                'No matching booths or products found.',
                '未找到匹配的展位或产品。'
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
