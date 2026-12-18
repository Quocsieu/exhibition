import React from 'react';
import { V28_ENVIRONMENT_THEMES, type V28EnvironmentTheme } from '../../services/v28Api';

export const EnvironmentThemeSvgIcon: React.FC<{
  theme: V28EnvironmentTheme;
  size?: number;
  color?: string;
}> = ({ theme, size = 16, color = 'currentColor' }) => {
  switch (theme) {
    case 'nguyen_hue_street':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 21h18" />
          <path d="M5 21V7l4-2v16" />
          <path d="M13 21V3l6 3v15" />
          <path d="M9 11h1" />
          <path d="M9 15h1" />
          <path d="M16 9h1" />
          <path d="M16 13h1" />
          <path d="M16 17h1" />
        </svg>
      );
    case 'nha_trang_beach':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="17" cy="6" r="3" />
          <path d="M3 16c2.5-1.8 5-1.8 7.5 0s5 1.8 7.5 0 2.5-1.8 3-1.4" />
          <path d="M3 20c2.5-1.5 5-1.5 7.5 0s5 1.5 7.5 0 2.5-1.5 3-1.2" />
          <path d="M7 14V7" />
          <path d="M7 7c-2 0-3.5 1-4 2.5" />
          <path d="M7 7c2 0 3.5 1 4 2.5" />
        </svg>
      );
    case 'countryside_village':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 11l9-7 9 7" />
          <path d="M5 10v10h14V10" />
          <path d="M10 20v-5h4v5" />
          <path d="M2 20h20" />
        </svg>
      );
    case 'hoi_an_old_town':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 2v3" />
          <path d="M9 5h6" />
          <ellipse cx="12" cy="11.5" rx="5.5" ry="6.5" />
          <path d="M9.5 5.4c-1.2 3.8-1.2 8.4 0 12.2" />
          <path d="M14.5 5.4c1.2 3.8 1.2 8.4 0 12.2" />
          <path d="M9 18h6" />
          <path d="M12 18v4" />
        </svg>
      );
    case 'da_lat_highland':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3l-5 7h3l-4 6h12l-4-6h3l-5-7z" />
          <path d="M12 16v5" />
          <path d="M3 21h18" />
        </svg>
      );
    case 'mekong_floating_market':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 14h18l-2 4H5l-2-4z" />
          <path d="M8 14V8l4 2 4-2v6" />
          <path d="M2 20c2.5-1.4 5-1.4 7.5 0s5 1.4 7.5 0 2.5-1.4 3-1" />
        </svg>
      );
    case 'indoor_hall':
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 21h18" />
          <path d="M4 10h16" />
          <path d="M3 10l9-6 9 6" />
          <path d="M6 10v11" />
          <path d="M10 10v11" />
          <path d="M14 10v11" />
          <path d="M18 10v11" />
        </svg>
      );
  }
};

export const EnvironmentThemeSelector: React.FC<{
  value: V28EnvironmentTheme;
  disabled?: boolean;
  compact?: boolean;
  onChange: (nextTheme: V28EnvironmentTheme) => void;
}> = ({ value, disabled = false, compact = false, onChange }) => {
  return (
    <div
      role="radiogroup"
      aria-label="Chọn không gian triển lãm 3D"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: compact ? 6 : 8,
        alignItems: 'center',
      }}
    >
      {V28_ENVIRONMENT_THEMES.map((theme) => {
        const active = value === theme.id;
        return (
          <button
            key={theme.id}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            title={theme.description}
            onClick={() => {
              if (!active) onChange(theme.id);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: compact ? '6px 10px' : '8px 12px',
              borderRadius: 9,
              border: active ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
              background: active ? '#e0f2fe' : '#ffffff',
              color: active ? '#0369a1' : '#334155',
              fontSize: compact ? 12 : 12.5,
              fontWeight: active ? 700 : 600,
              cursor: disabled ? 'not-allowed' : 'pointer',
              opacity: disabled ? 0.65 : 1,
              transition: 'all 120ms ease',
            }}
          >
            <EnvironmentThemeSvgIcon
              theme={theme.id}
              size={compact ? 14 : 16}
              color={active ? '#0284c7' : '#64748b'}
            />
            <span>{theme.label}</span>
          </button>
        );
      })}
    </div>
  );
};
