import React, { useState } from 'react';
import { submitBoothRegistration } from '../../services/v28OrderApi';

export interface BoothRegistrationFormProps {
  onBackToLogin: () => void;
}

export const BoothRegistrationForm: React.FC<BoothRegistrationFormProps> = ({ onBackToLogin }) => {
  const [companyName, setCompanyName] = useState('');
  const [category, setCategory] = useState('Đặc sản & Nông sản');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await submitBoothRegistration({
        companyName,
        category,
        ownerEmail,
        contactPhone,
        username,
        password,
        note,
      });
      setDone(true);
    } catch (err) {
      setError((err as Error).message || 'Không thể gửi đăng ký.');
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          background: '#fff',
          borderRadius: 16,
          padding: 26,
          boxShadow: '0 24px 60px rgba(15,23,42,0.35)',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          color: '#0f172a',
        }}
      >
        <h2 style={{ margin: 0, fontSize: 19, color: '#047857' }}>✅ Đã gửi đăng ký gian hàng!</h2>
        <p style={{ margin: 0, fontSize: 13.5, color: '#334155', lineHeight: 1.5 }}>
          Yêu cầu của bạn đang ở trạng thái <strong>Chờ Ban tổ chức duyệt</strong>. Sau khi được duyệt,
          bạn đăng nhập bằng tên đăng nhập <strong>{username}</strong> và mật khẩu đã đặt để quản lý
          gian hàng, sản phẩm và đơn hàng.
        </p>
        <button
          type="button"
          onClick={onBackToLogin}
          style={{
            padding: '10px 14px',
            borderRadius: 10,
            border: 'none',
            background: '#0f172a',
            color: '#fff',
            fontWeight: 700,
            cursor: 'pointer',
            fontSize: 14,
          }}
        >
          ← Quay lại đăng nhập
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        width: '100%',
        maxWidth: 440,
        background: '#fff',
        borderRadius: 16,
        padding: 24,
        boxShadow: '0 24px 60px rgba(15,23,42,0.35)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        color: '#0f172a',
      }}
    >
      <h2 style={{ margin: 0, fontSize: 19 }}>🏪 Đăng ký mở gian hàng</h2>
      <p style={{ margin: 0, fontSize: 12.5, color: '#64748b' }}>
        Gửi thông tin để Admin tổng xem xét và duyệt cấp gian hàng.
      </p>
      <input
        required
        value={companyName}
        onChange={(e) => setCompanyName(e.target.value)}
        placeholder="Tên doanh nghiệp / gian hàng *"
        style={{ padding: '9px 11px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13.5 }}
      />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <input
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="Ngành hàng"
          style={{ padding: '9px 11px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
        />
        <input
          value={contactPhone}
          onChange={(e) => setContactPhone(e.target.value)}
          placeholder="SĐT Zalo nhận đơn hàng"
          style={{ padding: '9px 11px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
        />
      </div>
      <input
        required
        type="email"
        value={ownerEmail}
        onChange={(e) => setOwnerEmail(e.target.value)}
        placeholder="Email nhận thông báo đơn hàng *"
        style={{ padding: '9px 11px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13.5 }}
      />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <input
          required
          minLength={3}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Tên đăng nhập (không dấu) *"
          style={{ padding: '9px 11px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
        />
        <input
          required
          type="password"
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Mật khẩu (≥ 6 ký tự) *"
          style={{ padding: '9px 11px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
        />
      </div>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Ghi chú thêm (không bắt buộc)"
        style={{ padding: '9px 11px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
      />
      {error && <div style={{ color: '#dc2626', fontSize: 12.5, fontWeight: 600 }}>{error}</div>}
      <button
        type="submit"
        disabled={submitting}
        style={{
          padding: '10px 16px',
          borderRadius: 10,
          border: 'none',
          background: '#0284c7',
          color: '#fff',
          fontWeight: 800,
          cursor: 'pointer',
          fontSize: 14,
        }}
      >
        {submitting ? 'Đang gửi...' : 'Gửi đăng ký gian hàng'}
      </button>
      <button
        type="button"
        onClick={onBackToLogin}
        style={{
          padding: '8px 14px',
          borderRadius: 10,
          border: '1px solid #cbd5e1',
          background: '#f8fafc',
          color: '#334155',
          cursor: 'pointer',
          fontSize: 13,
        }}
      >
        ← Đã có tài khoản? Đăng nhập
      </button>
    </form>
  );
};
