import React, { useCallback, useEffect, useState } from 'react';
import { API_BASE_URL } from '../../config/apiConfig';
import { v28Api, type V28LipSyncStatusResponse } from '../../services/v28Api';

export const LipSyncGeneratorCard: React.FC = () => {
  const [status, setStatus] = useState<V28LipSyncStatusResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadStatus = useCallback(async () => {
    try {
      const st = await v28Api.getLipSyncStatus();
      setStatus(st);
      setErr('');
    } catch (e) {
      setErr((e as Error).message || 'Không tải được trạng thái Lip-Sync từ máy chủ.');
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (status?.activeJob?.status !== 'running') return;
    const timer = window.setInterval(() => {
      void loadStatus();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [status?.activeJob?.status, loadStatus]);

  const handleGenerate = async (limit?: number) => {
    if (busy) return;
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      const res = await v28Api.generateLipSyncVideos({ limit });
      setStatus(res.status);
      if (res.job.total === 0) {
        setMsg('Tất cả clip audio đã có sẵn video Lip-Sync khớp miệng!');
      } else {
        setMsg(`Đang render ${res.job.total} video Lip-Sync qua fal.ai (${res.status.model})...`);
      }
    } catch (e) {
      setErr((e as Error).message || 'Không thể chạy render Lip-Sync');
    } finally {
      setBusy(false);
    }
  };

  if (!status) {
    return (
      <div
        style={{
          background: '#fff',
          borderRadius: 14,
          border: '1px solid #cbd5e1',
          padding: 16,
          fontSize: 13,
          color: err ? '#b91c1c' : '#475569',
        }}
      >
        <strong>🎬 Đồng bộ khẩu hình MC AI 1:1 (Lip-Sync · fal.ai):</strong>{' '}
        {err || 'Đang tải trạng thái kết nối...'}
      </div>
    );
  }

  const isRunning = status.activeJob?.status === 'running';

  return (
    <div
      style={{
        background: '#fff',
        borderRadius: 14,
        border: '1px solid #cbd5e1',
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
            🎬 Đồng bộ khẩu hình MC AI 1:1 (Lip-Sync · {status.provider} / {status.model})
          </div>
          <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
            Render video MC khớp từng chữ với các clip audio Aoede rồi lưu cache vĩnh viễn.
          </div>
        </div>
        <span
          style={{
            fontSize: 12,
            fontWeight: 700,
            padding: '4px 10px',
            borderRadius: 999,
            background: status.configured ? '#dcfce7' : '#fef3c7',
            color: status.configured ? '#166534' : '#92400e',
          }}
        >
          {status.configured ? '● Đã kết nối FAL_KEY' : '● Chưa có FAL_KEY trong BE/.env'}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontSize: 13, color: '#334155' }}>
        <span>
          Đã render &amp; lưu cache: <strong>{status.cachedCount}</strong> /{' '}
          <strong>{status.totalReadyAudioCount}</strong> clip audio
        </span>
        {status.activeJob && (
          <span>
            · Tiến độ ({status.activeJob.status}):{' '}
            <strong>
              {status.activeJob.completed + status.activeJob.skipped} / {status.activeJob.total}
            </strong>
            {status.activeJob.failed > 0 && (
              <span style={{ color: '#b91c1c' }}> · Lỗi: {status.activeJob.failed}</span>
            )}
          </span>
        )}
      </div>

      {status.activeJob?.lastError && (
        <div style={{ fontSize: 12.5, color: '#b91c1c', fontWeight: 600 }}>
          Lỗi gần nhất: {status.activeJob.lastError}
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button
          type="button"
          disabled={busy || !status.configured || isRunning}
          onClick={() => void handleGenerate(1)}
          style={{
            padding: '8px 14px',
            borderRadius: 8,
            border: '1px solid #0284c7',
            background: '#e0f2fe',
            color: '#0369a1',
            fontWeight: 700,
            fontSize: 13,
            cursor: busy || !status.configured || isRunning ? 'not-allowed' : 'pointer',
            opacity: busy || !status.configured || isRunning ? 0.55 : 1,
          }}
        >
          ▶ Render thử 1 clip
        </button>
        <button
          type="button"
          disabled={busy || !status.configured || isRunning}
          onClick={() => void handleGenerate()}
          style={{
            padding: '8px 14px',
            borderRadius: 8,
            border: 'none',
            background: '#0f766e',
            color: '#ffffff',
            fontWeight: 700,
            fontSize: 13,
            cursor: busy || !status.configured || isRunning ? 'not-allowed' : 'pointer',
            opacity: busy || !status.configured || isRunning ? 0.55 : 1,
          }}
        >
          {isRunning ? '⏳ Đang render Lip-Sync...' : '⚡ Render hàng loạt tất cả clip'}
        </button>
      </div>

      {msg && <div style={{ fontSize: 13, color: '#047857', fontWeight: 600 }}>{msg}</div>}
      {err && <div style={{ fontSize: 13, color: '#b91c1c', fontWeight: 600 }}>{err}</div>}

      {status.recentCached && status.recentCached.length > 0 && (
        <div
          style={{
            marginTop: 4,
            padding: 12,
            borderRadius: 10,
            background: '#0f172a',
            color: '#e2e8f0',
            display: 'flex',
            gap: 14,
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          <video
            key={status.recentCached[0].lipSyncVideoUrl}
            src={`${API_BASE_URL.replace(/\/api$/, '')}${status.recentCached[0].lipSyncVideoUrl}`}
            controls
            playsInline
            style={{
              width: 200,
              maxHeight: 240,
              borderRadius: 10,
              background: '#000',
            }}
          />
          <div style={{ flex: 1, minWidth: 200, fontSize: 12.5, lineHeight: 1.5 }}>
            <div style={{ fontWeight: 700, color: '#34d399', fontSize: 13 }}>
              ✅ Video Lip-Sync mới render xong (bấm Play để kiểm tra khớp miệng ngay!)
            </div>
            <div style={{ marginTop: 4, color: '#cbd5e1' }}>
              Clip: <code>{status.recentCached[0].audioId}</code> (
              {(status.recentCached[0].sizeBytes / 1024 / 1024).toFixed(2)} MB)
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
