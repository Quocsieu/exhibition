import React, { useCallback, useEffect, useState } from 'react';
import { API_BASE_URL } from '../../config/apiConfig';
import { V28LipSyncStatusResponse, V28McAvatarConfig, v28Api } from '../../services/v28Api';
import {
  isImageAlreadyTransparent,
  removeProductImageBackground,
} from '../../utils/productImageCutout';

interface McAvatarSetupCardProps {
  boothId: string;
}

function resolveAssetUrl(raw: string): string {
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) {
    return raw;
  }
  if (raw.includes('portrait-3d0baa65-4.jpg')) return '/mc/mc-female-portrait.jpg';
  if (raw.includes('vid-15f57211-a.mp4') || raw.includes('vid-4f73d6c3-1.mp4')) return '/mc/mc-female-talking.mp4';
  if (raw.startsWith('/mc/')) return raw;
  const base = API_BASE_URL.replace(/\/api$/, '');
  return `${base}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

const MC_FEMALE_PRESET = {
  portraitUrl: '/mc/mc-female-portrait.jpg',
  idleVideoUrl: '',
  talkingVideoUrl: '/mc/mc-female-talking.mp4',
};

export const McAvatarSetupCard: React.FC<McAvatarSetupCardProps> = ({ boothId }) => {
  const [config, setConfig] = useState<V28McAvatarConfig>({
    mode: 'human_avatar',
    presetGender: 'female',
    portraitUrl: '',
    idleVideoUrl: '',
    talkingVideoUrl: '',
    updatedAt: '',
  });
  const [previewTalking, setPreviewTalking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [lipSyncStatus, setLipSyncStatus] = useState<V28LipSyncStatusResponse | null>(null);
  const [lipSyncBusy, setLipSyncBusy] = useState(false);
  const [autoCutoutPortrait, setAutoCutoutPortrait] = useState(true);
  const [cutoutBusyText, setCutoutBusyText] = useState('');

  const loadConfig = useCallback(async () => {
    try {
      const res = await v28Api.getBoothMcAvatar(boothId);
      if (res.mcAvatarConfig) setConfig(res.mcAvatarConfig);
    } catch {
      // ignore initial load failure
    }
  }, [boothId]);

  const loadLipSyncStatus = useCallback(async () => {
    try {
      const st = await v28Api.getLipSyncStatus();
      setLipSyncStatus(st);
    } catch {
      // ignore if user is not admin or endpoint unavailable
    }
  }, []);

  useEffect(() => {
    void loadConfig();
    void loadLipSyncStatus();
  }, [loadConfig, loadLipSyncStatus]);

  useEffect(() => {
    if (lipSyncStatus?.activeJob?.status !== 'running') return;
    const timer = window.setInterval(() => {
      void loadLipSyncStatus();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [lipSyncStatus?.activeJob?.status, loadLipSyncStatus]);

  const handleGenerateLipSync = async (limit?: number) => {
    if (lipSyncBusy) return;
    setLipSyncBusy(true);
    setMsg('');
    setErr('');
    try {
      const res = await v28Api.generateLipSyncVideos({ limit });
      setLipSyncStatus(res.status);
      if (res.job.total === 0) {
        setMsg('Tất cả clip audio đã có sẵn video Lip-Sync khớp miệng!');
      } else {
        setMsg(`Đang render ${res.job.total} video Lip-Sync bằng fal.ai (${res.status.model})...`);
      }
    } catch (e) {
      setErr((e as Error).message || 'Không thể khởi chạy render Lip-Sync');
    } finally {
      setLipSyncBusy(false);
    }
  };

  const handleSave = async (
    nextMode?: '3d_npc' | 'human_avatar',
    presetGender?: 'female' | 'male' | 'custom',
    overrideUrls?: { portraitUrl: string; idleVideoUrl: string; talkingVideoUrl: string }
  ) => {
    if (busy) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const modeToSave = nextMode ?? config.mode;
      const genderToSave = presetGender ?? config.presetGender ?? 'female';
      const urls = overrideUrls ?? {
        portraitUrl: config.portraitUrl,
        idleVideoUrl: config.idleVideoUrl,
        talkingVideoUrl: config.talkingVideoUrl,
      };
      const res = await v28Api.updateBoothMcAvatar(boothId, {
        mode: modeToSave,
        presetGender: genderToSave,
        portraitUrl: urls.portraitUrl,
        idleVideoUrl: urls.idleVideoUrl,
        talkingVideoUrl: urls.talkingVideoUrl,
      });
      setConfig(res.mcAvatarConfig);
      setMsg(
        res.mcAvatarConfig.mode === '3d_npc'
          ? 'Đã chuyển về Model 3D!'
          : res.mcAvatarConfig.presetGender === 'male'
            ? 'Đã chọn MC AI Nam (Video người thật)!'
            : 'Đã chọn MC AI Nữ (Mặc định)!'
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
      let base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không đọc được file tải lên.'));
        reader.readAsDataURL(file);
      });
      if (slot === 'portrait' && autoCutoutPortrait) {
        const alreadyCutout = await isImageAlreadyTransparent(base64);
        if (!alreadyCutout) {
          setCutoutBusyText('Đang tự tách nền MC...');
          try {
            base64 = await removeProductImageBackground(base64, (p) => {
              const stageLabel =
                p.stage === 'loading_model'
                  ? 'Đang tải model AI'
                  : p.stage === 'removing'
                    ? 'Đang tách nền MC'
                    : 'Đang cắt sát đáy';
              setCutoutBusyText(`${stageLabel} (${p.percent}%)`);
            });
          } catch (cutErr) {
            console.warn('[McAvatarSetupCard] Auto cutout failed, uploading original:', cutErr);
          }
        }
      }
      setCutoutBusyText('Đang lưu...');
      const res = await v28Api.uploadBoothMcAvatarAsset(boothId, {
        slot,
        base64,
        title: file.name.replace(/\.[^.]+$/, ''),
      });
      setConfig(res.mcAvatarConfig);
      setMsg(
        slot === 'portrait'
          ? autoCutoutPortrait
            ? 'Đã tự động tách nền & tải lên ảnh chân dung MC!'
            : 'Đã tải lên ảnh chân dung MC!'
          : slot === 'idle'
            ? 'Đã tải lên clip Đứng chờ (IDLE)!'
            : 'Đã tải lên clip Đang nói (TALKING)!'
      );
    } catch (error) {
      setErr((error as Error).message);
    } finally {
      setCutoutBusyText('');
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleCutoutExistingPortrait = async () => {
    const rawUrl = config.portraitUrl.trim();
    if (!rawUrl || busy) return;
    setBusy(true);
    setErr('');
    setMsg('');
    setCutoutBusyText('Đang khởi tạo AI tách nền MC...');
    try {
      const resolvedUrl = resolveAssetUrl(rawUrl);
      const pngDataUrl = await removeProductImageBackground(resolvedUrl, (p) => {
        const stageLabel =
          p.stage === 'loading_model'
            ? 'Đang tải model AI'
            : p.stage === 'removing'
              ? 'Đang tách nền MC'
              : 'Đang cắt sát đáy';
        setCutoutBusyText(`${stageLabel} (${p.percent}%)`);
      });
      setCutoutBusyText('Đang lưu ảnh MC...');
      const res = await v28Api.uploadBoothMcAvatarAsset(boothId, {
        slot: 'portrait',
        base64: pngDataUrl,
        title: 'mc-portrait-cutout',
      });
      setConfig(res.mcAvatarConfig);
      setMsg('Đã tách nền ảnh chân dung MC thành công! Vào web 3D để xem ngay.');
    } catch (error) {
      setErr(`Tách nền ảnh MC thất bại: ${(error as Error).message}`);
    } finally {
      setCutoutBusyText('');
      setBusy(false);
    }
  };

  const hasHumanClips = Boolean(config.talkingVideoUrl || config.portraitUrl);
  const portraitSrc = resolveAssetUrl(config.portraitUrl);
  const talkingSrc = resolveAssetUrl(config.talkingVideoUrl);

  return (
    <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid #e2e8f0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <strong style={{ fontSize: 15 }}>Nhân viên tư vấn ảo (MC Live)</strong>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
            Tải ảnh chân dung và video đang nói của nhân viên. Hệ thống tự tách nền và phát đúng lúc đọc giới thiệu sản phẩm.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSave('human_avatar', 'female', MC_FEMALE_PRESET)}
            className={`v28-btn ${
              config.mode === 'human_avatar'
                ? 'v28-btn--primary'
                : 'v28-btn--secondary'
            }`}
            style={{ fontSize: 12 }}
          >
            👩 MC người thật (Mặc định)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSave('3d_npc')}
            className={`v28-btn ${config.mode === '3d_npc' ? 'v28-btn--primary' : 'v28-btn--secondary'}`}
            style={{ fontSize: 12 }}
          >
            🤖 Nhân vật 3D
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
            <button
              type="button"
              disabled={!config.portraitUrl.trim() || busy}
              onClick={() => void handleCutoutExistingPortrait()}
              style={{
                padding: '7px 10px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#fff',
                fontSize: 12,
                fontWeight: 600,
                cursor: !config.portraitUrl.trim() || busy ? 'not-allowed' : 'pointer',
                whiteSpace: 'nowrap',
              }}
              title="Dùng AI tách nền ảnh MC hiện tại (tự động lưu PNG trong suốt)"
            >
              {cutoutBusyText || 'Tách nền'}
            </button>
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
              ⬆ Tải ảnh MC
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleUpload('portrait', e)}
                style={{ display: 'none' }}
              />
            </label>
          </div>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              color: '#475569',
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            <input
              type="checkbox"
              checked={autoCutoutPortrait}
              onChange={(e) => setAutoCutoutPortrait(e.target.checked)}
            />
            Tự động tách nền AI khi tải ảnh hoặc video nhân viên (không cần chỉnh bằng CapCut)
          </label>

          {/* TALKING video */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="v28-input"
              placeholder="Link video nhân viên đang nói (MP4 / WebM)..."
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
              ⬆ Tải video nói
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
              {busy ? 'Đang lưu...' : '💾 Lưu nhân viên MC'}
            </button>
            {hasHumanClips && (
              <button
                type="button"
                onClick={() => setPreviewTalking((p) => !p)}
                className="v28-btn v28-btn--secondary"
                style={{ fontSize: 12 }}
              >
                {previewTalking ? '⏸ Xem lúc đứng chờ' : '▶ Xem thử lúc đang nói'}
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
              {portraitSrc && (
                <img
                  src={portraitSrc}
                  alt="MC Portrait"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    opacity: previewTalking && talkingSrc ? 0 : 1,
                    transition: 'opacity 140ms ease',
                  }}
                />
              )}
              {talkingSrc && previewTalking && (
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
                {previewTalking ? 'ĐANG NÓI' : 'ĐỨNG CHỜ'}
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

      {lipSyncStatus && (
        <div
          style={{
            marginTop: 12,
            padding: 12,
            borderRadius: 10,
            border: '1px solid #cbd5e1',
            background: '#f8fafc',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>
              🎬 Khớp khẩu hình miệng tự động theo lời nói
            </div>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 999,
                background: lipSyncStatus.configured ? '#dcfce7' : '#fef3c7',
                color: lipSyncStatus.configured ? '#166534' : '#92400e',
              }}
            >
              {lipSyncStatus.configured ? 'Sẵn sàng' : 'Chưa kích hoạt'}
            </span>
          </div>

          <div style={{ marginTop: 6, fontSize: 12, color: '#475569' }}>
            Đã tạo video khớp miệng: <strong>{lipSyncStatus.cachedCount}</strong> /{' '}
            <strong>{lipSyncStatus.totalReadyAudioCount}</strong> câu nói.
            {!lipSyncStatus.configured && (
              <div style={{ marginTop: 4, color: '#92400e' }}>
                Hệ thống chưa được cấu hình khóa tạo video khớp miệng.
              </div>
            )}
          </div>

          {lipSyncStatus.activeJob && (
            <div style={{ marginTop: 6, fontSize: 12, color: '#0f172a' }}>
              Tiến độ batch ({lipSyncStatus.activeJob.status}):{' '}
              <strong>
                {lipSyncStatus.activeJob.completed + lipSyncStatus.activeJob.skipped} / {lipSyncStatus.activeJob.total}
              </strong>
              {lipSyncStatus.activeJob.failed > 0 && (
                <span style={{ color: '#b91c1c' }}> · Lỗi: {lipSyncStatus.activeJob.failed}</span>
              )}
              {lipSyncStatus.activeJob.lastError && (
                <div style={{ color: '#b91c1c', marginTop: 2 }}>{lipSyncStatus.activeJob.lastError}</div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={lipSyncBusy || !lipSyncStatus.configured || lipSyncStatus.activeJob?.status === 'running'}
              onClick={() => void handleGenerateLipSync(1)}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: '1px solid #0ea5e9',
                background: '#e0f2fe',
                color: '#0369a1',
                fontWeight: 700,
                fontSize: 12,
                cursor: lipSyncBusy || !lipSyncStatus.configured ? 'not-allowed' : 'pointer',
                opacity: lipSyncBusy || !lipSyncStatus.configured ? 0.55 : 1,
              }}
            >
              ▶ Tạo thử 1 câu
            </button>
            <button
              type="button"
              disabled={lipSyncBusy || !lipSyncStatus.configured || lipSyncStatus.activeJob?.status === 'running'}
              onClick={() => void handleGenerateLipSync()}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: 'none',
                background: '#0f766e',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: 12,
                cursor: lipSyncBusy || !lipSyncStatus.configured ? 'not-allowed' : 'pointer',
                opacity: lipSyncBusy || !lipSyncStatus.configured ? 0.55 : 1,
              }}
            >
              {lipSyncStatus.activeJob?.status === 'running'
                ? '⏳ Đang tạo video khớp miệng...'
                : '⚡ Tạo cho tất cả câu nói'}
            </button>
          </div>
        </div>
      )}

      {msg && <div style={{ marginTop: 8, fontSize: 13, color: '#047857', fontWeight: 600 }}>{msg}</div>}
      {err && <div style={{ marginTop: 8, fontSize: 13, color: '#b91c1c', fontWeight: 600 }}>{err}</div>}
    </div>
  );
};
