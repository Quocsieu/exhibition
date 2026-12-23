import React, { useEffect, useState } from 'react';
import {
  listBoothOwnerAccounts,
  updateBoothOwnerAccount,
  upsertBoothOwnerAccount,
  type V28BoothOwnerAccount,
} from '../../services/v28OrderApi';

export interface BoothOwnerAccountsPanelProps {
  adminHeaders: Record<string, string>;
  booths: Array<{ boothId: string; boothName: string; companyName?: string }>;
}

export const BoothOwnerAccountsPanel: React.FC<BoothOwnerAccountsPanelProps> = ({
  adminHeaders,
  booths,
}) => {
  const [accounts, setAccounts] = useState<V28BoothOwnerAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [boothId, setBoothId] = useState(booths[0]?.boothId || '');
  const [username, setUsername] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const reload = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await listBoothOwnerAccounts(adminHeaders);
      setAccounts(list);
    } catch (err) {
      setError((err as Error).message || 'Không thể tải danh sách tài khoản.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    const chosen = booths.find((b) => b.boothId === boothId);
    try {
      await upsertBoothOwnerAccount(adminHeaders, {
        boothId,
        boothName: chosen?.companyName || chosen?.boothName || boothId,
        username,
        ownerEmail,
        password,
      });
      setNotice('Đã cấp/cập nhật tài khoản gian hàng thành công.');
      setUsername('');
      setOwnerEmail('');
      setPassword('');
      await reload();
    } catch (err) {
      setError((err as Error).message || 'Không thể lưu tài khoản.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (acc: V28BoothOwnerAccount) => {
    const nextStatus = acc.status === 'active' ? 'disabled' : 'active';
    try {
      await updateBoothOwnerAccount(adminHeaders, acc.id, { status: nextStatus });
      await reload();
    } catch (err) {
      setError((err as Error).message || 'Không thể cập nhật trạng thái.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14 }}>
        <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>🔑 Cấp tài khoản Admin gian hàng</h3>
        <p style={{ margin: '0 0 12px', fontSize: 12.5, color: '#475569' }}>
          Chủ gian hàng đăng nhập tại <strong>/booth-orders</strong> để chỉ xem và xử lý đơn hàng của đúng gian mình.
          Đơn mới sẽ gửi thông báo về email nhận đơn dưới đây.
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
          <select
            value={boothId}
            onChange={(e) => setBoothId(e.target.value)}
            required
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
          >
            {booths.map((b) => (
              <option key={b.boothId} value={b.boothId}>
                {b.companyName || b.boothName} ({b.boothId})
              </option>
            ))}
          </select>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Tên đăng nhập (vd: gian01)"
            required
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
          />
          <input
            type="email"
            value={ownerEmail}
            onChange={(e) => setOwnerEmail(e.target.value)}
            placeholder="Email nhận đơn chủ gian"
            required
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mật khẩu (≥ 6 ký tự)"
            required
            minLength={6}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
          />
          <button
            type="submit"
            disabled={saving}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              border: 'none',
              background: '#0284c7',
              color: '#fff',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            {saving ? 'Đang lưu...' : 'Cấp tài khoản'}
          </button>
        </form>
        {error && <div style={{ color: '#dc2626', fontSize: 12.5, marginTop: 8 }}>{error}</div>}
        {notice && <div style={{ color: '#047857', fontSize: 12.5, marginTop: 8, fontWeight: 700 }}>{notice}</div>}
      </div>

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14 }}>
        <h4 style={{ margin: '0 0 10px', fontSize: 14 }}>Danh sách tài khoản đã cấp ({accounts.length})</h4>
        {loading ? (
          <div style={{ color: '#64748b', fontSize: 13 }}>Đang tải...</div>
        ) : accounts.length === 0 ? (
          <div style={{ color: '#64748b', fontSize: 13 }}>Chưa cấp tài khoản cho gian hàng nào.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {accounts.map((acc) => (
              <div
                key={acc.id}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '9px 12px',
                  border: '1px solid #e2e8f0',
                  borderRadius: 10,
                }}
              >
                <div style={{ fontSize: 13 }}>
                  <strong>{acc.boothName || acc.boothId}</strong> · <code>{acc.username}</code> · {acc.ownerEmail}
                  <div style={{ fontSize: 11.5, color: '#64748b' }}>
                    Tổng đơn: {acc.orderCount} · Chờ xác nhận: {acc.pendingCount}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleStatus(acc)}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: acc.status === 'active' ? '#ecfdf5' : '#fef2f2',
                    color: acc.status === 'active' ? '#047857' : '#b91c1c',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {acc.status === 'active' ? 'Đang mở (bấm để khóa)' : 'Đã khóa (bấm để mở)'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
