import React from 'react';
import { UI_LOCALE_OPTIONS, useUiLocale, type UiLocale } from '../../services/uiLocaleManager';
import { npcWebAudioPlayer } from '../../services/npcWebAudioPlayer';

export interface UiLocaleSelectorProps {
  compact?: boolean;
  darkSurface?: boolean;
}

const LocaleFlag: React.FC<{ locale: UiLocale; width: number; height: number }> = ({
  locale,
  width,
  height,
}) => {
  if (locale === 'vi') {
    return (
      <svg
        width={width}
        height={height}
        viewBox="0 0 30 20"
        aria-hidden="true"
        style={{ display: 'block', borderRadius: 3 }}
      >
        <rect width="30" height="20" fill="#DA251D" />
        <polygon
          points="15,3.8 16.55,8.55 21.55,8.55 17.5,11.5 19.05,16.25 15,13.3 10.95,16.25 12.5,11.5 8.45,8.55 13.45,8.55"
          fill="#FFCD00"
        />
      </svg>
    );
  }
  if (locale === 'en') {
    return (
      <svg
        width={width}
        height={height}
        viewBox="0 0 30 20"
        aria-hidden="true"
        style={{ display: 'block', borderRadius: 3 }}
      >
        <rect width="30" height="20" fill="#012169" />
        <path d="M0,0 L30,20 M30,0 L0,20" stroke="#FFFFFF" strokeWidth="4" />
        <path d="M0,0 L30,20 M30,0 L0,20" stroke="#C8102E" strokeWidth="2.1" />
        <path d="M15,0 V20 M0,10 H30" stroke="#FFFFFF" strokeWidth="6.4" />
        <path d="M15,0 V20 M0,10 H30" stroke="#C8102E" strokeWidth="3.6" />
      </svg>
    );
  }
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 30 20"
      aria-hidden="true"
      style={{ display: 'block', borderRadius: 3 }}
    >
      <rect width="30" height="20" fill="#DE2910" />
      <polygon
        points="6,2.8 6.95,5.7 10,5.7 7.52,7.5 8.47,10.4 6,8.6 3.53,10.4 4.48,7.5 2,5.7 5.05,5.7"
        fill="#FFDE00"
      />
      <circle cx="12.2" cy="3.2" r="1.0" fill="#FFDE00" />
      <circle cx="14.2" cy="5.5" r="1.0" fill="#FFDE00" />
      <circle cx="14.1" cy="8.6" r="1.0" fill="#FFDE00" />
      <circle cx="12.0" cy="10.8" r="1.0" fill="#FFDE00" />
    </svg>
  );
};

export const UiLocaleSelector: React.FC<UiLocaleSelectorProps> = ({
  compact = false,
  darkSurface = true,
}) => {
  const [locale, , setLocale] = useUiLocale();

  const borderColor = darkSurface ? 'rgba(148, 163, 184, 0.42)' : '#cbd5e1';
  const containerBg = darkSurface ? 'rgba(15, 23, 42, 0.86)' : '#f1f5f9';
  const flagW = compact ? 22 : 24;
  const flagH = compact ? 15 : 16;

  const handleClick = (next: UiLocale, e: React.MouseEvent) => {
    e.stopPropagation();
    npcWebAudioPlayer.unlockFromUserGesture();
    setLocale(next);
  };

  return (
    <div
      data-testid="v28-ui-locale-selector"
      role="group"
      aria-label="Ngôn ngữ giao diện"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 3,
        padding: 3,
        borderRadius: 10,
        border: `1px solid ${borderColor}`,
        background: containerBg,
        minHeight: compact ? 34 : 36,
        boxSizing: 'border-box',
        flexShrink: 0,
      }}
    >
      {UI_LOCALE_OPTIONS.map((opt) => {
        const active = locale === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            title={opt.label}
            aria-label={opt.label}
            aria-pressed={active}
            data-testid={`v28-locale-${opt.id}`}
            onClick={(e) => handleClick(opt.id, e)}
            style={{
              border: active
                ? `1.5px solid ${darkSurface ? '#38bdf8' : '#0284c7'}`
                : '1.5px solid transparent',
              borderRadius: 7,
              padding: compact ? '3px 4px' : '4px 5px',
              minHeight: compact ? 26 : 28,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              background: active
                ? darkSurface
                  ? 'rgba(2, 132, 199, 0.35)'
                  : 'rgba(3, 105, 161, 0.14)'
                : 'transparent',
              opacity: active ? 1 : 0.72,
              boxShadow: active ? '0 0 0 1px rgba(56, 189, 248, 0.25)' : 'none',
              transition: 'opacity 140ms ease, background 140ms ease, border-color 140ms ease',
              lineHeight: 0,
            }}
          >
            <LocaleFlag locale={opt.id} width={flagW} height={flagH} />
          </button>
        );
      })}
    </div>
  );
};
