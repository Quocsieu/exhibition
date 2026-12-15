import React, { useCallback, useEffect, useState } from 'react';
import { v28Api } from '../../services/v28Api';
import { API_BASE_URL } from '../../config/apiConfig';
import { LiveVideoLoopManager } from './LiveVideoLoopManager';
import { McAvatarSetupCard } from './McAvatarSetupCard';

export const LiveBackdropStudio: React.FC<{
  boothId: string;
}> = ({ boothId }) => {
  const [livePlatform, setLivePlatform] = useState<'off' | 'facebook' | 'tiktok' | 'hls' | 'ai_247'>('off');
  const [liveStatus, setLiveStatus] = useState<'off' | 'scheduled' | 'live'>('off');
  const [liveTitle, setLiveTitle] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [tiktokUrl, setTiktokUrl] = useState('');
  const [facebookUrl, setFacebookUrl] = useState('');
  const [zaloPhone, setZaloPhone] = useState('');
  const [templateStyle, setTemplateStyle] = useState<'agri_green' | 'ocop_gold' | 'tech_blue'>('agri_green');
  const [campaignTitle, setCampaignTitle] = useState('MEGA LIVE · TRIỂN LÃM SỐ');
  const [shopName, setShopName] = useState('');
  const [scheduleText, setScheduleText] = useState('');
  const [hotline, setHotline] = useState('');
  const [websiteText, setWebsiteText] = useState('');
  const [showQr, setShowQr] = useState(true);
  const [promoTags, setPromoTags] = useState<Array<{ label: string; price: string }>>([]);
  const [backdropImageUrl, setBackdropImageUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadConfig = useCallback(async () => {
    if (!boothId) return;
    try {
      const { liveConfig } = await v28Api.getBoothLiveConfig(boothId);
      setLivePlatform(liveConfig.livePlatform);
      setLiveStatus(liveConfig.liveStatus);
      setLiveTitle(liveConfig.liveTitle);
      setLiveUrl(liveConfig.liveUrl);
      const bc = liveConfig.backdropConfig as Record<string, unknown>;
      setTiktokUrl(
        typeof bc.tiktokUrl === 'string' && bc.tiktokUrl
          ? bc.tiktokUrl
          : liveConfig.livePlatform === 'tiktok'
            ? liveConfig.liveUrl
            : ''
      );
      setFacebookUrl(
        typeof bc.facebookUrl === 'string' && bc.facebookUrl
          ? bc.facebookUrl
          : liveConfig.livePlatform === 'facebook'
            ? liveConfig.liveUrl
            : ''
      );
      setZaloPhone(
        typeof bc.zaloPhone === 'string' && bc.zaloPhone.trim()
          ? bc.zaloPhone.trim()
          : liveConfig.backdropConfig.hotline || ''
      );
      setTemplateStyle(liveConfig.backdropConfig.templateStyle);
      setCampaignTitle(liveConfig.backdropConfig.campaignTitle);
      setShopName(liveConfig.backdropConfig.shopName);
      setScheduleText(liveConfig.backdropConfig.scheduleText);
      setHotline(liveConfig.backdropConfig.hotline);
      setWebsiteText(liveConfig.backdropConfig.websiteText);
      setShowQr(liveConfig.backdropConfig.showQr);
      setPromoTags(liveConfig.backdropConfig.promoTags || []);
      setBackdropImageUrl(liveConfig.backdropImageUrl || '');
    } catch (e) {
      setErr((e as Error).message || 'Không tải được cấu hình Livestream & Backdrop.');
    }
  }, [boothId]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const buildBackdropPayload = () => {
    const cleanZalo = zaloPhone.trim() || hotline.trim();
    const cleanHotline = hotline.trim() || zaloPhone.trim();
    return {
      templateStyle,
      campaignTitle,
      shopName,
      scheduleText,
      hotline: cleanHotline,
      websiteText,
      showQr,
      tiktokUrl: tiktokUrl.trim(),
      facebookUrl: facebookUrl.trim(),
      zaloPhone: cleanZalo,
      promoTags: promoTags.filter((t) => t.label.trim() || t.price.trim()).slice(0, 4),
    };
  };

  const broadcastSync = () => {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('v28_live_config_sync');
      ch.postMessage({ boothId, ts: Date.now() });
      ch.close();
    }
  };

  const handleUploadCustomBackdrop = async (file: File) => {
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không đọc được file ảnh.'));
        reader.readAsDataURL(file);
      });
      const res = await v28Api.uploadBoothBackdrop(boothId, dataUrl);
      setBackdropImageUrl(res.imageUrl);
      setMsg('Đã tải ảnh Background riêng lên vách gian hàng 3D.');
      broadcastSync();
    } catch (e2) {
      setErr((e2 as Error).message || 'Upload ảnh nền thất bại.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndRender = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      const backdropConfig = buildBackdropPayload();
      const effectiveLiveUrl =
        livePlatform === 'tiktok'
          ? tiktokUrl.trim() || liveUrl
          : livePlatform === 'facebook'
            ? facebookUrl.trim() || liveUrl
            : liveUrl;
      await v28Api.updateBoothLiveConfig(boothId, {
        livePlatform,
        liveStatus,
        liveTitle,
        liveUrl: effectiveLiveUrl,
        backdropConfig,
      });
      if (!backdropImageUrl || !backdropImageUrl.includes('backdrop_upload_')) {
        const res = await v28Api.renderBoothBackdrop(boothId, backdropConfig);
        setBackdropImageUrl(res.rendered.imageUrl);
      }
      setMsg('Đã lưu cấu hình Livestream & đồng bộ gian hàng 3D.');
      broadcastSync();
    } catch (e2) {
      setErr((e2 as Error).message || 'Lưu thất bại.');
    } finally {
      setSaving(false);
    }
  };

  const resolveUrl = (rel: string) => (rel.startsWith('http') ? rel : `${API_BASE_URL}${rel}`);

  return (
    <form
      onSubmit={handleSaveAndRender}
      style={{
        background: '#fff',
        borderRadius: 14,
        padding: 18,
        border: '1px solid #e2e8f0',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 15, color: '#0f172a' }}>
            Live Backdrop Studio & Cấu hình Livestream
          </div>
          <div style={{ fontSize: 12, color: '#64748b' }}>
            Tự tạo phông nền 16:9 / 9:16 cho Facebook Live, TikTok Live Studio và màn hình Standee 3D.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <a
            href={resolveUrl(`/api/v28/booths/${encodeURIComponent(boothId)}/backdrop/download?ratio=16:9&format=png`)}
            target="_blank"
            rel="noreferrer"
            className="v28-btn v28-btn--secondary"
            style={{ textDecoration: 'none' }}
          >
            Tải Backdrop 16:9 (PNG)
          </a>
          <a
            href={resolveUrl(`/api/v28/booths/${encodeURIComponent(boothId)}/backdrop/download?ratio=9:16&format=png`)}
            target="_blank"
            rel="noreferrer"
            className="v28-btn v28-btn--secondary"
            style={{ textDecoration: 'none' }}
          >
            Tải Backdrop 9:16 (TikTok)
          </a>
        </div>
      </div>

      {msg && (
        <div style={{ padding: '10px 14px', borderRadius: 10, background: '#ecfdf5', color: '#065f46', fontSize: 13 }}>
          {msg}
        </div>
      )}
      {err && (
        <div style={{ padding: '10px 14px', borderRadius: 10, background: '#fef2f2', color: '#991b1b', fontSize: 13 }}>
          {err}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Nền tảng / Chế độ Live
          <select
            value={livePlatform}
            onChange={(e) => setLivePlatform(e.target.value as typeof livePlatform)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          >
            <option value="off">Tắt Livestream</option>
            <option value="facebook">Facebook Live (Link bài live)</option>
            <option value="tiktok">TikTok Live Studio (Link kênh/live)</option>
            <option value="hls">Phần mềm khác (OBS, vMix... / .m3u8)</option>
            <option value="ai_247">AI MC Live 24/24 (Đa ngôn ngữ)</option>
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Trạng thái phát
          <select
            value={liveStatus}
            onChange={(e) => setLiveStatus(e.target.value as typeof liveStatus)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          >
            <option value="off">Chưa phát</option>
            <option value="scheduled">Sắp diễn ra</option>
            <option value="live">Đang phát LIVE</option>
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Tiêu đề phiên Live
          <input
            value={liveTitle}
            onChange={(e) => setLiveTitle(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          ID / Link TikTok Live (Bảng Trái + Tag)
          <input
            value={tiktokUrl}
            onChange={(e) => {
              setTiktokUrl(e.target.value);
              if (livePlatform === 'tiktok') setLiveUrl(e.target.value);
            }}
            placeholder="vd: nguyenquoc_sieu hoặc https://www.tiktok.com/@..."
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Link Facebook Live (Bảng Phải + Tag)
          <input
            value={facebookUrl}
            onChange={(e) => {
              setFacebookUrl(e.target.value);
              if (livePlatform === 'facebook') setLiveUrl(e.target.value);
            }}
            placeholder="https://www.facebook.com/<page>/videos/<id>"
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
        {livePlatform === 'hls' && (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Link HLS (.m3u8) / OBS
          <input
            value={liveUrl}
            onChange={(e) => setLiveUrl(e.target.value)}
            placeholder="https://.../stream.m3u8"
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
        )}
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          SĐT / Link Zalo Call
          <input
            value={zaloPhone}
            onChange={(e) => setZaloPhone(e.target.value)}
            placeholder="vd: 0901234567 hoặc https://zalo.me/..."
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Ảnh Background riêng (tuỳ chọn)
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadCustomBackdrop(f);
            }}
            style={{ padding: '5px 8px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#f8fafc' }}
          />
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Mẫu giao diện Backdrop
          <select
            value={templateStyle}
            onChange={(e) => setTemplateStyle(e.target.value as typeof templateStyle)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          >
            <option value="agri_green">Nông sản Xanh (Megalive)</option>
            <option value="ocop_gold">Hội chợ OCOP Vàng-Xanh</option>
            <option value="tech_blue">Công nghệ / Doanh nghiệp</option>
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Tên chương trình (Dòng trên)
          <input
            value={campaignTitle}
            onChange={(e) => setCampaignTitle(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Tên Shop trên Backdrop
          <input
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Thời gian / Lịch phát
          <input
            value={scheduleText}
            onChange={(e) => setScheduleText(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Hotline / Zalo
          <input
            value={hotline}
            onChange={(e) => setHotline(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
          Website hiển thị
          <input
            value={websiteText}
            onChange={(e) => setWebsiteText(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
        </label>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Dải bảng giá khuyến mãi (tối đa 4 tag trên cùng)</span>
          {promoTags.length < 4 && (
            <button
              type="button"
              className="v28-btn v28-btn--secondary"
              onClick={() => setPromoTags([...promoTags, { label: 'Sản phẩm mới', price: '199k' }])}
            >
              + Thêm tag giá
            </button>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
          {promoTags.map((t, idx) => (
            <div key={idx} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                value={t.label}
                placeholder="Tên SP"
                onChange={(e) => {
                  const next = [...promoTags];
                  next[idx] = { ...next[idx], label: e.target.value };
                  setPromoTags(next);
                }}
                style={{ flex: 1, padding: '6px 8px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12 }}
              />
              <input
                value={t.price}
                placeholder="Giá"
                onChange={(e) => {
                  const next = [...promoTags];
                  next[idx] = { ...next[idx], price: e.target.value };
                  setPromoTags(next);
                }}
                style={{ width: 78, padding: '6px 8px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12 }}
              />
              <button
                type="button"
                onClick={() => setPromoTags(promoTags.filter((_, i) => i !== idx))}
                style={{ border: 'none', background: 'transparent', color: '#dc2626', cursor: 'pointer', fontWeight: 700 }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
          <input type="checkbox" checked={showQr} onChange={(e) => setShowQr(e.target.checked)} />
          Hiển thị mã QR dẫn về gian hàng 3D
        </label>
        <button type="submit" disabled={saving} className="v28-btn v28-btn--primary">
          {saving ? 'Đang lưu & Render...' : 'Lưu & Tạo ảnh Backdrop'}
        </button>
      </div>

      {backdropImageUrl && (
        <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Ảnh Backdrop đã tạo (gắn trên gian 3D):</div>
          <img
            src={resolveUrl(backdropImageUrl)}
            alt="Backdrop Preview"
            style={{ maxWidth: '100%', maxHeight: 240, borderRadius: 10, border: '1px solid #cbd5e1' }}
          />
        </div>
      )}

      <LiveVideoLoopManager boothId={boothId} />
      <McAvatarSetupCard boothId={boothId} />
    </form>
  );
};
