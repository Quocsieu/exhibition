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

const MC_ASSET_VERSION = 'v=20261223';

function resolveAssetUrl(raw: string): string {
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) {
    return raw;
  }
  if (raw.includes('portrait-3d0baa65-4.jpg')) return `/mc/mc-female-portrait.jpg?${MC_ASSET_VERSION}`;
  if (raw.includes('vid-15f57211-a.mp4') || raw.includes('vid-4f73d6c3-1.mp4')) return `/mc/mc-female-talking.mp4?${MC_ASSET_VERSION}`;
  if (raw.startsWith('/mc/')) {
    return raw.includes('?') ? raw : `${raw}?${MC_ASSET_VERSION}`;
  }
  const base = API_BASE_URL.replace(/\/api$/, '');
  return `${base}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

const SHOW_ADVANCED_LIPSYNC_PANEL = false;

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
  const isUsingDefaultFemale =
    config.mode === 'human_avatar' &&
    (config.presetGender === 'female' || !config.presetGender) &&
    (!config.portraitUrl || config.portraitUrl.includes('/mc/mc-female-portrait')) &&
    (!config.talkingVideoUrl || config.talkingVideoUrl.includes('/mc/mc-female-talking'));

  const statusBadge = isUsingDefaultFemale
    ? { text: 'MC mặc định · Sẵn sàng', bg: '#dcfce7', color: '#166534' }
    : { text: 'MC riêng của gian', bg: '#e0f2fe', color: '#075985' };

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {/* Compact Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <strong style={{ fontSize: 15, color: '#0f172a' }}>Nhân viên tư vấn ảo (MC Live)</strong>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 1 }}>
            MC tự động giới thiệu sản phẩm của gian bằng giọng AI Bắc/Nam (0đ).
          </div>
        </div>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            padding: '4px 9px',
            borderRadius: 999,
            background: statusBadge.bg,
            color: statusBadge.color,
            whiteSpace: 'nowrap',
          }}
        >
          {statusBadge.text}
        </span>
      </div>

      {/* Compact single-screen 2-column layout (controls left + slim preview right; stacks cleanly on mobile) */}
      <div className="v28-mc-layout-grid">
        {/* Left column: Default info + collapsible custom upload + collapsible advanced lip-sync */}
        <div style={{ display: 'grid', gap: 8 }}>
          {/* Default MC active card */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
              padding: '10px 12px',
              borderRadius: 10,
              background: '#f0f9ff',
              border: '1px solid #bae6fd',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 9,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: '#0284c7',
                  color: '#ffffff',
                  flexShrink: 0,
                }}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M5 20a7 7 0 0 1 14 0" />
                </svg>
              </span>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>
                  MC người thật (Mặc định)
                </div>
                <div style={{ fontSize: 11.5, color: '#0369a1' }}>
                  {isUsingDefaultFemale
                    ? 'Đang hoạt động sẵn — bạn không cần cài đặt thêm gì.'
                    : 'Đang dùng ảnh/video riêng của shop.'}
                </div>
              </div>
            </div>
            {!isUsingDefaultFemale && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSave('human_avatar', 'female', MC_FEMALE_PRESET)}
                style={{
                  padding: '5px 10px',
                  borderRadius: 7,
                  border: '1px solid #0284c7',
                  background: '#ffffff',
                  color: '#0369a1',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: busy ? 'wait' : 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                Dùng lại mặc định
              </button>
            )}
          </div>

          {/* Collapsible: Custom MC Upload */}
          <details
            style={{
              borderRadius: 10,
              border: '1px solid #e2e8f0',
              background: '#ffffff',
              overflow: 'hidden',
            }}
          >
            <summary
              style={{
                padding: '9px 12px',
                cursor: 'pointer',
                fontSize: 12.5,
                fontWeight: 700,
                color: '#0f172a',
                background: '#f8fafc',
                listStyle: 'none',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span>Tùy chọn · Thay bằng MC riêng của shop</span>
              <span style={{ fontSize: 11, fontWeight: 600, color: '#64748b' }}>Mở để tải lên</span>
            </summary>

            <div style={{ padding: 12, display: 'grid', gap: 9, borderTop: '1px solid #e2e8f0' }}>
              <div
                style={{
                  padding: '7px 10px',
                  borderRadius: 7,
                  background: '#f0f9ff',
                  border: '1px solid #bae6fd',
                  fontSize: 11.5,
                  color: '#0c4a6e',
                }}
              >
                <strong>Mẹo quay:</strong> Đứng chính diện, ánh sáng đều, nền trơn/xanh lá, <strong>không zoom</strong>, dài 10–15s.
              </div>

              {/* Portrait Upload */}
              <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' }}>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '6px 10px',
                    borderRadius: 7,
                    border: '1px solid #0284c7',
                    background: '#e0f2fe',
                    color: '#0369a1',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
                  </svg>
                  Tải ảnh (≤5MB)
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleUpload('portrait', e)}
                    style={{ display: 'none' }}
                  />
                </label>
                <button
                  type="button"
                  disabled={!config.portraitUrl.trim() || busy}
                  onClick={() => void handleCutoutExistingPortrait()}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 7,
                    border: '1px solid #cbd5e1',
                    background: '#fff',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: !config.portraitUrl.trim() || busy ? 'not-allowed' : 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                  title="Dùng AI tách nền ảnh MC hiện tại"
                >
                  {cutoutBusyText || 'Tách nền'}
                </button>
                <input
                  type="text"
                  className="v28-input"
                  placeholder="Hoặc dán link ảnh..."
                  value={config.portraitUrl}
                  onChange={(e) => setConfig((prev) => ({ ...prev, portraitUrl: e.target.value }))}
                  style={{ flex: 1, minWidth: 140, padding: '6px 9px', fontSize: 12 }}
                />
              </div>

              {/* Talking Video Upload */}
              <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' }}>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '6px 10px',
                    borderRadius: 7,
                    border: '1px solid #0284c7',
                    background: '#e0f2fe',
                    color: '#0369a1',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
                  </svg>
                  Tải video (≤50MB)
                  <input
                    type="file"
                    accept="video/mp4,video/webm"
                    onChange={(e) => void handleUpload('talking', e)}
                    style={{ display: 'none' }}
                  />
                </label>
                <input
                  type="text"
                  className="v28-input"
                  placeholder="Hoặc dán link MP4 / WebM..."
                  value={config.talkingVideoUrl}
                  onChange={(e) => setConfig((prev) => ({ ...prev, talkingVideoUrl: e.target.value }))}
                  style={{ flex: 1, minWidth: 140, padding: '6px 9px', fontSize: 12 }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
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
                  Tự động tách nền AI khi tải lên
                </label>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSave('human_avatar')}
                  className="v28-btn v28-btn--primary"
                  style={{ fontSize: 12, padding: '6px 12px' }}
                >
                  {busy ? 'Đang lưu...' : 'Lưu thay đổi MC'}
                </button>
              </div>
            </div>
          </details>

          {/* Collapsible Advanced: Paid 1:1 Lip-Sync (temporarily hidden) */}
          {SHOW_ADVANCED_LIPSYNC_PANEL && lipSyncStatus && (
            <details
              style={{
                borderRadius: 10,
                border: '1px solid #e2e8f0',
                background: '#ffffff',
                overflow: 'hidden',
              }}
            >
              <summary
                style={{
                  padding: '9px 12px',
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#475569',
                  background: '#f8fafc',
                  listStyle: 'none',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span>Nâng cao · Khớp khẩu hình 1:1 (Không bắt buộc)</span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: 999,
                    background: lipSyncStatus.configured ? '#dcfce7' : '#fef3c7',
                    color: lipSyncStatus.configured ? '#166534' : '#92400e',
                  }}
                >
                  {lipSyncStatus.configured ? 'Đã kích hoạt' : 'Chưa kích hoạt'}
                </span>
              </summary>

              <div style={{ padding: 10, borderTop: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: 11.5, color: '#475569', lineHeight: 1.45 }}>
                  Render video khớp từng chữ qua API trả phí (không bật vẫn nói theo nhịp âm thanh miễn phí).
                  <br />
                  Đã tạo: <strong>{lipSyncStatus.cachedCount}</strong> /{' '}
                  <strong>{lipSyncStatus.totalReadyAudioCount}</strong> câu nói.
                </div>

                {lipSyncStatus.activeJob && (
                  <div style={{ marginTop: 6, fontSize: 11.5, color: '#0f172a' }}>
                    Tiến độ ({lipSyncStatus.activeJob.status}):{' '}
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

                <div style={{ display: 'flex', gap: 7, marginTop: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    disabled={lipSyncBusy || !lipSyncStatus.configured || lipSyncStatus.activeJob?.status === 'running'}
                    onClick={() => void handleGenerateLipSync(1)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 7,
                      border: '1px solid #0ea5e9',
                      background: '#e0f2fe',
                      color: '#0369a1',
                      fontWeight: 700,
                      fontSize: 11.5,
                      cursor: lipSyncBusy || !lipSyncStatus.configured ? 'not-allowed' : 'pointer',
                      opacity: lipSyncBusy || !lipSyncStatus.configured ? 0.55 : 1,
                    }}
                  >
                    Tạo thử 1 câu
                  </button>
                  <button
                    type="button"
                    disabled={lipSyncBusy || !lipSyncStatus.configured || lipSyncStatus.activeJob?.status === 'running'}
                    onClick={() => void handleGenerateLipSync()}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 7,
                      border: 'none',
                      background: '#0f766e',
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: 11.5,
                      cursor: lipSyncBusy || !lipSyncStatus.configured ? 'not-allowed' : 'pointer',
                      opacity: lipSyncBusy || !lipSyncStatus.configured ? 0.55 : 1,
                    }}
                  >
                    {lipSyncStatus.activeJob?.status === 'running'
                      ? 'Đang tạo...'
                      : 'Tạo cho tất cả câu nói'}
                  </button>
                </div>
              </div>
            </details>
          )}

          {msg && <div style={{ fontSize: 12, color: '#047857', fontWeight: 600 }}>{msg}</div>}
          {err && <div style={{ fontSize: 12, color: '#b91c1c', fontWeight: 600 }}>{err}</div>}
        </div>

        {/* Right column: Compact Preview Card */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
            padding: 12,
            borderRadius: 10,
            background: 'linear-gradient(180deg, #0f172a 0%, #1e293b 100%)',
            border: '1px solid #334155',
            color: '#e2e8f0',
          }}
        >
          <div style={{ fontSize: 10.5, fontWeight: 700, color: '#94a3b8', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
            Xem trước MC
          </div>

          {hasHumanClips ? (
            <>
              <div
                style={{
                  position: 'relative',
                  width: 116,
                  height: 152,
                  borderRadius: 10,
                  overflow: 'hidden',
                  background: '#0b1220',
                  border: '1px solid rgba(148,163,184,0.35)',
                }}
              >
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
                    fontSize: 9.5,
                    fontWeight: 800,
                    padding: '2px 5px',
                    borderRadius: 999,
                    background: previewTalking ? 'rgba(16,185,129,0.92)' : 'rgba(15,23,42,0.82)',
                    color: '#fff',
                  }}
                >
                  {previewTalking ? 'ĐANG NÓI' : 'ĐỨNG CHỜ'}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPreviewTalking((p) => !p)}
                style={{
                  width: '100%',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  padding: '5px 8px',
                  borderRadius: 7,
                  border: '1px solid rgba(148,163,184,0.4)',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#f8fafc',
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  {previewTalking ? (
                    <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                  ) : (
                    <path d="M8 5v14l11-7z" />
                  )}
                </svg>
                {previewTalking ? 'Đứng chờ' : 'Xem đang nói'}
              </button>

              <div style={{ fontSize: 10.5, color: '#94a3b8', textAlign: 'center', lineHeight: 1.35 }}>
                Tự tách nền xanh khi vào gian 3D.
              </div>
            </>
          ) : (
            <div style={{ fontSize: 11.5, color: '#94a3b8', textAlign: 'center', padding: '18px 6px' }}>
              Chưa có ảnh/video MC.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
