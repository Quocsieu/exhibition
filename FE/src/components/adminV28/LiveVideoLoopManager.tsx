import React, { useCallback, useEffect, useState } from 'react';
import { V28BoothLiveVideoItem, v28Api } from '../../services/v28Api';

interface LiveVideoLoopManagerProps {
  boothId: string;
}

export const LiveVideoLoopManager: React.FC<LiveVideoLoopManagerProps> = ({ boothId }) => {
  const [videos, setVideos] = useState<V28BoothLiveVideoItem[]>([]);
  const [urlTitle, setUrlTitle] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');

  const [aiProductName, setAiProductName] = useState('');
  const [aiPriceText, setAiPriceText] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadVideos = useCallback(async () => {
    try {
      const res = await v28Api.getBoothLiveVideos(boothId);
      setVideos(res.videos || []);
    } catch {
      // ignore
    }
  }, [boothId]);

  useEffect(() => {
    void loadVideos();
  }, [loadVideos]);

  const handleAddUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoUrl.trim() || busy) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const next: V28BoothLiveVideoItem[] = [
        ...videos,
        {
          id: `vid-${Date.now()}`,
          title: urlTitle.trim() || `Video #${videos.length + 1}`,
          url: videoUrl.trim(),
          sourceType: 'url',
          aspectRatio,
          createdAt: new Date().toISOString(),
        },
      ];
      const res = await v28Api.updateBoothLiveVideos(boothId, next);
      setVideos(res.videos || []);
      setUrlTitle('');
      setVideoUrl('');
      setMsg('Đã thêm video vào danh sách phát lặp!');
    } catch (error) {
      setErr((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || busy) return;
    if (file.size > 50 * 1024 * 1024) {
      setErr('File video vượt quá 50MB. Vui lòng nén nhẹ hơn hoặc dán link.');
      return;
    }
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không đọc được file video.'));
        reader.readAsDataURL(file);
      });
      const res = await v28Api.uploadBoothLiveVideo(boothId, {
        title: file.name.replace(/\.[^.]+$/, ''),
        base64,
        aspectRatio,
      });
      setVideos(res.videos || []);
      setMsg(`Đã tải lên video "${res.video.title}"!`);
    } catch (error) {
      setErr((error as Error).message);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleGenerateAiVideo = async () => {
    if (!aiProductName.trim() || busy) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await v28Api.generateBoothAiVideo(boothId, {
        productName: aiProductName.trim(),
        priceText: aiPriceText.trim() || undefined,
        aspectRatio,
        customPrompt: aiPrompt.trim() || undefined,
      });
      setVideos(res.videos || []);
      setAiProductName('');
      setAiPriceText('');
      setAiPrompt('');
      setMsg(`Đã tạo xong video AI "${res.video.title}"!`);
    } catch (error) {
      setErr((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    setErr('');
    try {
      const next = videos.filter((v) => v.id !== id);
      const res = await v28Api.updateBoothLiveVideos(boothId, next);
      setVideos(res.videos || []);
    } catch (error) {
      setErr((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= videos.length || busy) return;
    const next = [...videos];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setBusy(true);
    try {
      const res = await v28Api.updateBoothLiveVideos(boothId, next);
      setVideos(res.videos || []);
    } catch (error) {
      setErr((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid #e2e8f0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <strong style={{ fontSize: 15 }}>Video Loop Quay Sẵn & Tạo Video AI (Veo / Gemini Omni)</strong>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
            Phát xoay vòng trên Phòng Live và tự động giảm âm lượng nền khi AI MC trả lời khách.
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <a
            href={`/live/${encodeURIComponent(boothId)}?mode=obs&ratio=16:9`}
            target="_blank"
            rel="noreferrer"
            className="v28-btn v28-btn--secondary"
            style={{ textDecoration: 'none', fontSize: 12 }}
          >
            📺 Sân khấu OBS 16:9
          </a>
          <a
            href={`/live/${encodeURIComponent(boothId)}?mode=obs&ratio=9:16`}
            target="_blank"
            rel="noreferrer"
            className="v28-btn v28-btn--secondary"
            style={{ textDecoration: 'none', fontSize: 12 }}
          >
            📱 Sân khấu Dọc 9:16
          </a>
          <select
            aria-label="Tỷ lệ Video Loop"
            className="v28-input"
            value={aspectRatio}
            onChange={(e) => setAspectRatio(e.target.value === '9:16' ? '9:16' : '16:9')}
            style={{ width: 130 }}
          >
            <option value="16:9">16:9 (Ngang)</option>
            <option value="9:16">9:16 (Dọc)</option>
          </select>
        </div>
      </div>

      {/* 1. Add by URL + Upload MP4 */}
      <form
        onSubmit={handleAddUrl}
        style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, alignItems: 'center' }}
      >
        <input
          type="text"
          className="v28-input"
          placeholder="Tên clip (vd: Giới thiệu Quýt Ngọt)"
          value={urlTitle}
          onChange={(e) => setUrlTitle(e.target.value)}
          style={{ flex: '1 1 160px' }}
        />
        <input
          type="text"
          className="v28-input"
          placeholder="Dán link video MP4/WebM..."
          value={videoUrl}
          onChange={(e) => setVideoUrl(e.target.value)}
          style={{ flex: '2 1 220px' }}
        />
        <button type="submit" className="v28-btn v28-btn--primary" disabled={busy || !videoUrl.trim()}>
          + Thêm Link Video
        </button>
        <label
          style={{
            padding: '8px 12px',
            borderRadius: 8,
            border: '1px solid #cbd5e1',
            background: '#f8fafc',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          ⬆ Tải MP4 (&le;50MB)
          <input
            type="file"
            accept="video/mp4,video/webm"
            onChange={(e) => void handleUploadFile(e)}
            style={{ display: 'none' }}
          />
        </label>
      </form>

      {/* 2. Generate Product Intro Video via Gemini Omni / Veo */}
      <div
        style={{
          marginTop: 12,
          padding: 12,
          borderRadius: 10,
          background: '#f0fdf4',
          border: '1px solid #bbf7d0',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          alignItems: 'center',
        }}
      >
        <input
          type="text"
          className="v28-input"
          placeholder="Tên sản phẩm để AI tạo clip..."
          value={aiProductName}
          onChange={(e) => setAiProductName(e.target.value)}
          style={{ flex: '1 1 180px' }}
        />
        <input
          type="text"
          className="v28-input"
          placeholder="Giá (vd: 200k/10kg)"
          value={aiPriceText}
          onChange={(e) => setAiPriceText(e.target.value)}
          style={{ width: 140 }}
        />
        <input
          type="text"
          className="v28-input"
          placeholder="Mô tả cảnh quay (tùy chọn)"
          value={aiPrompt}
          onChange={(e) => setAiPrompt(e.target.value)}
          style={{ flex: '2 1 200px' }}
        />
        <button
          type="button"
          className="v28-btn v28-btn--primary"
          disabled={busy || !aiProductName.trim()}
          onClick={() => void handleGenerateAiVideo()}
        >
          {busy ? 'Đang xử lý...' : '✨ Tạo Video SP bằng AI'}
        </button>
      </div>

      {msg && <div style={{ marginTop: 8, fontSize: 13, color: '#047857', fontWeight: 600 }}>{msg}</div>}
      {err && <div style={{ marginTop: 8, fontSize: 13, color: '#b91c1c', fontWeight: 600 }}>{err}</div>}

      {/* Playlist */}
      {videos.length > 0 && (
        <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
          {videos.map((v, idx) => (
            <div
              key={v.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid #e2e8f0',
                background: '#fff',
                fontSize: 13,
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <strong>
                  #{idx + 1} {v.title}
                </strong>{' '}
                <span style={{ color: '#64748b', fontSize: 12 }}>
                  ({v.sourceType} · {v.aspectRatio || '16:9'})
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="v28-btn v28-btn--secondary"
                  disabled={idx === 0 || busy}
                  onClick={() => void handleMove(idx, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="v28-btn v28-btn--secondary"
                  disabled={idx === videos.length - 1 || busy}
                  onClick={() => void handleMove(idx, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="v28-btn v28-btn--secondary"
                  disabled={busy}
                  onClick={() => void handleDelete(v.id)}
                >
                  Xóa
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
