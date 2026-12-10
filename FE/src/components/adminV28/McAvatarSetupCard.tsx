import React, { useCallback, useEffect, useState } from 'react';
import { API_BASE_URL } from '../../config/apiConfig';
import { V28McAvatarConfig, v28Api } from '../../services/v28Api';

interface McAvatarSetupCardProps {
  boothId: string;
}

function resolveAssetUrl(raw: string): string {
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) {
    return raw;
  }
  const base = API_BASE_URL.replace(/\/api$/, '');
  return `${base}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

export const McAvatarSetupCard: React.FC<McAvatarSetupCardProps> = ({ boothId }) => {
  const [config, setConfig] = useState<V28McAvatarConfig>({
    mode: '3d_npc',
    portraitUrl: '',
    idleVideoUrl: '',
    talkingVideoUrl: '',
    updatedAt: '',
  });
  const [previewTalking, setPreviewTalking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadConfig = useCallback(async () => {
    try {
      const res = await v28Api.getBoothMcAvatar(boothId);
      if (res.mcAvatarConfig) setConfig(res.mcAvatarConfig);
    } catch {
      // ignore initial load failure
    }
  }, [boothId]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSave = async (nextMode?: '3d_npc' | 'human_avatar') => {
    if (busy) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const modeToSave = nextMode ?? config.mode;
      const res = await v28Api.updateBoothMcAvatar(boothId, {
        mode: modeToSave,
        portraitUrl: config.portraitUrl,
        idleVideoUrl: config.idleVideoUrl,
        talkingVideoUrl: config.talkingVideoUrl,
      });
      setConfig(res.mcAvatarConfig);
      setMsg(
        res.mcAvatarConfig.mode === '3d_npc'
          ? 'Đã chuyển về Model 3D mặc định!'
          : 'Đã lưu cấu hình Nhân vật AI Video (IDLE / TALKING)!'
      );
    } catch (error) {
      setErr((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleUpload = async (
    slot: 'portrait' | 'idle' | 'talking',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || busy) return;
    const maxBytes = slot === 'portrait' ? 5 * 1024 * 1024 : 50 * 1024 * 1024;
    if (file.size > maxBytes) {
      setErr(
        slot === 'portrait'
          ? 'Ảnh chân dung vượt quá 5MB.'
          : 'File video vượt quá 50MB.'
      );
      e.target.value = '';
      return;
    }
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không đọc được file tải lên.'));
        reader.readAsDataURL(file);
      });
      const res = await v28Api.uploadBoothMcAvatarAsset(boothId, {
        slot,
        base64,
        title: file.name.replace(/\.[^.]+$/, ''),
      });
      setConfig(res.mcAvatarConfig);
      setMsg(
        slot === 'portrait'
          ? 'Đã tải lên ảnh chân dung MC!'
          : slot === 'idle'
            ? 'Đã tải lên clip Đứng chờ (IDLE)!'
            : 'Đã tải lên clip Đang nói (TALKING)!'
      );
    } catch (error) {
      setErr((error as Error).message);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const hasHumanClips = Boolean(config.idleVideoUrl || config.talkingVideoUrl);
  const idleSrc = resolveAssetUrl(config.idleVideoUrl || config.talkingVideoUrl);
  const talkingSrc = resolveAssetUrl(config.talkingVideoUrl || config.idleVideoUrl);

  return (
    <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid #e2e8f0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <strong style={{ fontSize: 15 }}>Nhân vật MC AI (Thay Model 3D bằng Người Thật)</strong>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
            Up ảnh &amp; cặp clip Đứng chờ (IDLE) / Đang nói (TALKING). Có thể quay lại Model 3D mặc định chỉ với 1 bấm.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSave('3d_npc')}
            className={`v28-btn ${config.mode === '3d_npc' ? 'v28-btn--primary' : 'v28-btn--secondary'}`}
            style={{ fontSize: 12 }}
          >
            🤖 Model 3D (Mặc định)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSave('human_avatar')}
            className={`v28-btn ${config.mode === 'human_avatar' ? 'v28-btn--primary' : 'v28-btn--secondary'}`}
            style={{ fontSize: 12 }}
          >
            🧑 Nhân vật AI Video (IDLE/TALKING)
          </button>
        </div>
      </div>

      <div
        style={{
          marginTop: 12,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: 12,
          padding: 12,
          borderRadius: 10,
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
        }}
      >
        <div style={{ display: 'grid', gap: 10 }}>
          {/* Portrait */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="v28-input"
              placeholder="Link ảnh chân dung MC (tuỳ chọn)..."
              value={config.portraitUrl}
              onChange={(e) => setConfig((prev) => ({ ...prev, portraitUrl: e.target.value }))}
              style={{ flex: 1, minWidth: 160 }}
            />
            <label
              style={{
                padding: '7px 10px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#fff',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              ⬆ Ảnh MC
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleUpload('portrait', e)}
                style={{ display: 'none' }}
              />
            </label>
          </div>

          {/* IDLE video */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="v28-input"
              placeholder="Link clip IDLE (đứng chờ, MP4/WebM)..."
              value={config.idleVideoUrl}
              onChange={(e) => setConfig((prev) => ({ ...prev, idleVideoUrl: e.target.value }))}
              style={{ flex: 1, minWidth: 160 }}
            />
            <label
              style={{
                padding: '7px 10px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#fff',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              ⬆ Clip IDLE
              <input
                type="file"
                accept="video/mp4,video/webm"
                onChange={(e) => void handleUpload('idle', e)}
                style={{ display: 'none' }}
              />
            </label>
          </div>

          {/* TALKING video */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="v28-input"
              placeholder="Link clip TALKING (đang nói, MP4/WebM)..."
              value={config.talkingVideoUrl}
              onChange={(e) => setConfig((prev) => ({ ...prev, talkingVideoUrl: e.target.value }))}
              style={{ flex: 1, minWidth: 160 }}
            />
            <label
              style={{
                padding: '7px 10px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#fff',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              ⬆ Clip TALKING
              <input
                type="file"
                accept="video/mp4,video/webm"
                onChange={(e) => void handleUpload('talking', e)}
                style={{ display: 'none' }}
              />
            </label>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSave()}
              className="v28-btn v28-btn--primary"
              style={{ fontSize: 12 }}
            >
              {busy ? 'Đang lưu...' : '💾 Lưu cấu hình Nhân vật AI'}
            </button>
            {hasHumanClips && (
              <button
                type="button"
                onClick={() => setPreviewTalking((p) => !p)}
                className="v28-btn v28-btn--secondary"
                style={{ fontSize: 12 }}
              >
                {previewTalking ? '⏸ Test về Đứng chờ (IDLE)' : '▶ Test sang Đang nói (TALKING)'}
              </button>
            )}
          </div>
        </div>

        {/* Live crossfade preview */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            justifyContent: 'center',
            background: '#0f172a',
            borderRadius: 10,
            padding: 10,
            minHeight: 150,
            color: '#e2e8f0',
          }}
        >
          {hasHumanClips ? (
            <div style={{ position: 'relative', width: 110, height: 150, borderRadius: 10, overflow: 'hidden', background: '#000' }}>
              {idleSrc && (
                <video
                  src={idleSrc}
                  autoPlay
                  muted
                  loop
                  playsInline
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    opacity: previewTalking ? 0 : 1,
                    transition: 'opacity 180ms ease',
                  }}
                />
              )}
              {talkingSrc && (
                <video
                  src={talkingSrc}
                  autoPlay
                  muted
                  loop
                  playsInline
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    opacity: previewTalking ? 1 : 0,
                    transition: 'opacity 180ms ease',
                  }}
                />
              )}
              <div
                style={{
                  position: 'absolute',
                  bottom: 6,
                  left: 6,
                  right: 6,
                  textAlign: 'center',
                  fontSize: 10,
                  fontWeight: 800,
                  padding: '2px 6px',
                  borderRadius: 999,
                  background: previewTalking ? 'rgba(16,185,129,0.9)' : 'rgba(15,23,42,0.8)',
                }}
              >
                {previewTalking ? 'TALKING' : 'IDLE'}
              </div>
            </div>
          ) : config.portraitUrl ? (
            <img
              src={resolveAssetUrl(config.portraitUrl)}
              alt="MC Portrait"
              style={{ width: 100, height: 135, objectFit: 'cover', borderRadius: 10 }}
            />
          ) : (
            <div style={{ fontSize: 12, color: '#94a3b8', textAlign: 'center' }}>
              Chưa có clip IDLE / TALKING.
              <br />
              Hiện đang dùng {config.mode === 'human_avatar' ? 'Nhân vật AI (fallback 3D)' : 'Model 3D mặc định'}.
            </div>
          )}
        </div>
      </div>

      {msg && <div style={{ marginTop: 8, fontSize: 13, color: '#047857', fontWeight: 600 }}>{msg}</div>}
      {err && <div style={{ marginTop: 8, fontSize: 13, color: '#b91c1c', fontWeight: 600 }}>{err}</div>}
    </div>
  );
};
