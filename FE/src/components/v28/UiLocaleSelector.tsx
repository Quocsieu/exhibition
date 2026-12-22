import React from 'react';
import { UI_LOCALE_OPTIONS, useUiLocale, type UiLocale } from '../../services/uiLocaleManager';

export interface UiLocaleSelectorProps {
  compact?: boolean;
  darkSurface?: boolean;
}

export const UiLocaleSelector: React.FC<UiLocaleSelectorProps> = ({
  compact = false,
  darkSurface = true,
}) => {
  const [locale, , setLocale] = useUiLocale();

  const borderColor = darkSurface ? 'rgba(148, 163, 184, 0.42)' : '#cbd5e1';
  const containerBg = darkSurface ? 'rgba(15, 23, 42, 0.86)' : '#f1f5f9';
  const inactiveColor = darkSurface ? '#e2e8f0' : '#475569';

  const handleClick = (next: UiLocale, e: React.MouseEvent) => {
    e.stopPropagation();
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
        gap: 2,
        padding: 2,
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
            aria-label={opt.label}
            aria-pressed={active}
            data-testid={`v28-locale-${opt.id}`}
            onClick={(e) => handleClick(opt.id, e)}
            style={{
              border: 'none',
              borderRadius: 8,
              padding: compact ? '4px 7px' : '5px 9px',
              minHeight: compact ? 28 : 30,
              fontSize: compact ? 11 : 12,
              fontWeight: active ? 800 : 600,
              cursor: 'pointer',
              background: active
                ? darkSurface
                  ? '#0284c7'
                  : '#0369a1'
                : 'transparent',
              color: active ? '#ffffff' : inactiveColor,
              whiteSpace: 'nowrap',
              lineHeight: 1,
            }}
          >
            {opt.shortLabel}
          </button>
        );
      })}
    </div>
  );
};
