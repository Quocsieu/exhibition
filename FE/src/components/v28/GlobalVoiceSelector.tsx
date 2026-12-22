import React from 'react';
import {
  globalVoiceManager,
  useGlobalVoiceSnapshot,
  type LogicalVoiceId,
} from '../../services/globalVoiceManager';
import { npcWebAudioPlayer } from '../../services/npcWebAudioPlayer';
import { useUiLocale } from '../../services/uiLocaleManager';
import { V28SvgIcon } from './V28SvgIcon';

export interface GlobalVoiceSelectorProps {
  compact?: boolean;
  darkSurface?: boolean;
  npcSessionState?: 'IDLE' | 'LOADING' | 'SPEAKING' | 'PAUSED' | 'COMPLETED' | 'ERROR';
  onRetryAudio?: () => void;
}

function resolveCompactStatusLabel(
  playbackState: ReturnType<typeof useGlobalVoiceSnapshot>['playbackState'],
  npcSessionState?: GlobalVoiceSelectorProps['npcSessionState']
): { text: string; tone: 'neutral' | 'active' | 'warn' } | null {
  if (playbackState === 'SWITCHING') return { text: 'Đang chuyển giọng', tone: 'active' };
  if (npcSessionState === 'LOADING' || playbackState === 'LOADING') {
    return { text: 'Đang chuẩn bị', tone: 'active' };
  }
  if (npcSessionState === 'SPEAKING' || playbackState === 'PLAYING') {
    return { text: 'Đang giới thiệu', tone: 'active' };
  }
  if (npcSessionState === 'PAUSED' || playbackState === 'PAUSED') {
    return { text: 'Đã tạm dừng', tone: 'neutral' };
  }
  if (npcSessionState === 'ERROR' || playbackState === 'ERROR') {
    return { text: 'Audio chưa sẵn sàng', tone: 'warn' };
  }
  return null;
}

export const GlobalVoiceSelector: React.FC<GlobalVoiceSelectorProps> = ({
  compact = false,
  darkSurface = false,
  npcSessionState,
  onRetryAudio,
}) => {
  const snapshot = useGlobalVoiceSnapshot();
  const [uiLocale] = useUiLocale();

  if (!snapshot.dualVoiceStrictMode || uiLocale !== 'vi') {
    return null;
  }

  const statusInfo = resolveCompactStatusLabel(snapshot.playbackState, npcSessionState);

  const handleSelect = (voice: LogicalVoiceId, e: React.MouseEvent) => {
    e.stopPropagation();
    npcWebAudioPlayer.unlockFromUserGesture();
    globalVoiceManager.switchVoice(voice);
  };

  const stopAll = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const borderColor = darkSurface ? 'rgba(148, 163, 184, 0.48)' : '#cbd5e1';
  const containerBg = darkSurface ? 'rgba(15, 23, 42, 0.86)' : '#f1f5f9';
  const inactiveColor = darkSurface ? '#e2e8f0' : '#475569';

  return (
    <div
      data-testid="v28-global-voice-wrap"
      onClick={stopAll}
      onPointerDown={stopAll}
      onWheel={stopAll}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        flexShrink: 0,
      }}
    >
      <div
        role="group"
        aria-label="Chọn giọng đọc vùng miền"
        data-testid="v28-global-voice-selector"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 2,
          padding: 2,
          borderRadius: 11,
          border: `1px solid ${borderColor}`,
          background: containerBg,
          minHeight: compact ? 40 : 38,
          boxSizing: 'border-box',
          boxShadow: darkSurface ? '0 6px 18px rgba(15, 23, 42, 0.28)' : undefined,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            paddingLeft: 6,
            paddingRight: 2,
            color: darkSurface ? '#38bdf8' : '#0284c7',
          }}
        >
          <V28SvgIcon name="audio-on" size={compact ? 14 : 15} />
        </span>

        {(
          [
            { id: 'vi-north', label: 'Miền Bắc', testId: 'v28-voice-north' },
            { id: 'vi-south', label: 'Miền Nam', testId: 'v28-voice-south' },
          ] as const
        ).map((opt) => {
          const active = snapshot.selectedVoice === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              data-testid={opt.testId}
              aria-pressed={active}
              onClick={(e) => handleSelect(opt.id, e)}
              style={{
                border: 'none',
                borderRadius: 9,
                padding: compact ? '6px 9px' : '5px 10px',
                minHeight: compact ? 36 : 34,
                fontSize: compact ? 11.5 : 12,
                fontWeight: active ? 700 : 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                background: active ? '#0284c7' : 'transparent',
                color: active ? '#ffffff' : inactiveColor,
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {statusInfo && (
        <span
          data-testid="v28-voice-status-pill"
          role="status"
          aria-live="polite"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: compact ? '3px 7px' : '3px 8px',
            borderRadius: 999,
            fontSize: 11.5,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            background:
              statusInfo.tone === 'warn'
                ? 'rgba(239, 68, 68, 0.16)'
                : statusInfo.tone === 'active'
                  ? 'rgba(14, 165, 233, 0.16)'
                  : darkSurface
                    ? 'rgba(148, 163, 184, 0.2)'
                    : '#e2e8f0',
            color:
              statusInfo.tone === 'warn'
                ? darkSurface
                  ? '#fecaca'
                  : '#b91c1c'
                : statusInfo.tone === 'active'
                  ? darkSurface
                    ? '#bae6fd'
                    : '#0369a1'
                  : darkSurface
                    ? '#e2e8f0'
                    : '#334155',
          }}
        >
          <span>{statusInfo.text}</span>
          {statusInfo.tone === 'warn' && onRetryAudio && (
            <button
              type="button"
              data-testid="v28-voice-retry-btn"
              onClick={(e) => {
                e.stopPropagation();
                onRetryAudio();
              }}
              style={{
                border: 'none',
                borderRadius: 6,
                padding: '2px 6px',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                background: '#dc2626',
                color: '#ffffff',
              }}
            >
              Thử lại
            </button>
          )}
        </span>
      )}
    </div>
  );
};
