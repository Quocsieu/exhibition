import React, { useEffect, useState } from 'react';
import { useUiLocale } from '../../services/uiLocaleManager';

type Lang = 'vi' | 'en' | 'zh';
type LText = Record<Lang, string>;

export interface CotabPanelSpec {
  id: string;
  shortTitle: LText;
  title: LText;
  zone: LText;
  icon: string;
  accent: string;
}

export const COTAB_DIGITAL_PANELS: readonly CotabPanelSpec[] = [
  {
    id: 'brand_leadership_panel',
    shortTitle: { vi: 'Ban Lãnh Đạo', en: 'Leadership', zh: '领导班子' },
    title: {
      vi: 'Ban Lãnh Đạo CLB COTAB',
      en: 'COTAB Executive Leadership',
      zh: 'COTAB 俱乐部领导班子',
    },
    zone: { vi: 'TỔ CHỨC & LÃNH ĐẠO', en: 'ORGANIZATION & LEADERSHIP', zh: '组织与领导' },
    icon: '👑',
    accent: '#38bdf8',
  },
  {
    id: 'brand_hero_panel',
    shortTitle: { vi: 'Kết Nối Bền Vững', en: 'Sustainability', zh: '可持续发展' },
    title: {
      vi: 'Kết Nối · Hợp Tác · Phát Triển Bền Vững',
      en: 'Connection · Cooperation · Sustainability',
      zh: '连接 · 合作 · 可持续发展',
    },
    zone: { vi: 'KHU THƯƠNG HIỆU', en: 'BRAND ZONE', zh: '品牌展示区' },
    icon: '🌿',
    accent: '#34d399',
  },
  {
    id: 'products_matrix_panel',
    shortTitle: { vi: 'Trái Cây & XK', en: 'Tropical Exports', zh: '热带水果出口' },
    title: {
      vi: 'Trái Cây Nhiệt Đới & Xuất Khẩu',
      en: 'Tropical Fruits & Flagship Exports',
      zh: '热带水果与核心出口农产品',
    },
    zone: { vi: 'KHU 02 · NÔNG SẢN CHỦ LỰC', en: 'ZONE 02 · CORE PRODUCE', zh: '02 区 · 核心农产品' },
    icon: '🥭',
    accent: '#fbbf24',
  },
  {
    id: 'products_value_chain_panel',
    shortTitle: { vi: '4 Trụ Cột', en: '4 Pillars', zh: '四大服务支柱' },
    title: {
      vi: '4 Trụ Cột Dịch Vụ & Chuỗi Giá Trị',
      en: '4 Service Pillars & Value Chain',
      zh: '四大服务支柱与全产业链',
    },
    zone: { vi: 'NĂNG LỰC HỖ TRỢ HỘI VIÊN', en: 'MEMBER SUPPORT CAPABILITY', zh: '会员赋能体系' },
    icon: '⚡',
    accent: '#818cf8',
  },
  {
    id: 'trade_corridors_panel',
    shortTitle: { vi: 'Hành Lang XK', en: 'Trade Corridors', zh: '出口走廊' },
    title: {
      vi: 'Sự Kiện & Hành Lang Xuất Khẩu',
      en: 'Events & Export Corridors',
      zh: '重点活动与国际出口走廊',
    },
    zone: { vi: 'KHU 03 · XÚC TIẾN THƯƠNG MẠI B2B', en: 'ZONE 03 · B2B TRADE PROMOTION', zh: '03 区 · B2B 贸易促进' },
    icon: '🌐',
    accent: '#f97316',
  },
  {
    id: 'trade_members_panel',
    shortTitle: { vi: '11 Hội Viên', en: '11 Members', zh: '11家代表会员' },
    title: {
      vi: '11 Hội Viên Tiêu Biểu & Liên Hệ',
      en: '11 Featured Members & Contact',
      zh: '11 家代表会员企业与联系我们',
    },
    zone: { vi: 'MẠNG LƯỚI ĐỐI TÁC COTAB', en: 'COTAB PARTNER NETWORK', zh: 'COTAB 合作伙伴网络' },
    icon: '🏢',
    accent: '#2dd4bf',
  },
  {
    id: 'trade_totem_panel',
    shortTitle: { vi: 'Lộ Trình 3 Khu', en: '3-Zone Tour', zh: '三区导览' },
    title: {
      vi: 'Gian Hàng 3D COTABVN.COM',
      en: 'COTABVN.COM 3D Flagship Booth',
      zh: 'COTABVN.COM 3D 旗舰展馆',
    },
    zone: { vi: 'LỘ TRÌNH THAM QUAN', en: 'EXHIBITION JOURNEY', zh: '参观导览路线' },
    icon: '🧭',
    accent: '#60a5fa',
  },
];

const PANEL_BY_ID = new Map(COTAB_DIGITAL_PANELS.map((p) => [p.id, p]));

const COTAB_MEMBERS = [
  { num: '01', name: 'Vinco Agri', domain: 'vincoagri.vn' },
  { num: '02', name: 'Vegetigi', domain: 'vegetigi.com' },
  { num: '03', name: 'Special Cargos', domain: 'specialcargos.com' },
  { num: '04', name: 'Bioway Organic', domain: 'bioway-organic.com' },
  { num: '05', name: 'NNT Food', domain: 'nntfood.com.vn' },
  { num: '06', name: 'Pico AgriViet', domain: 'picoagriviet.com' },
  { num: '07', name: 'Hưng Thịnh Logistics', domain: 'hungthinhlogistics.com' },
  { num: '08', name: 'Queen Farm', domain: 'queenfarm.vn' },
  { num: '09', name: 'SATY IoT', domain: 'saty.vn' },
  { num: '10', name: 'VN Organic Food', domain: 'vietnamorganicfood.vn' },
  { num: '11', name: 'Linh Đan Group', domain: 'linhdangroup.com' },
];

interface HoverPayload {
  panelId: string | null;
  x: number;
  y: number;
}

const cardStyle: React.CSSProperties = {
  background: 'linear-gradient(155deg, rgba(255, 255, 255, 0.048) 0%, rgba(15, 23, 42, 0.52) 100%)',
  border: '1px solid rgba(148, 163, 184, 0.14)',
  borderRadius: 14,
  padding: '12px 13px',
  boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.06)',
};

const GlowingRing: React.FC<{ value: string; label: string; pct: number; id: string; c1: string; c2: string }> = ({
  value,
  label,
  pct,
  id,
  c1,
  c2,
}) => {
  const r = 30;
  const circ = 2 * Math.PI * r;
  const dash = circ * (1 - pct / 100);
  return (
    <div style={{ position: 'relative', width: 76, height: 76, flexShrink: 0 }}>
      <svg width="76" height="76" viewBox="0 0 76 76">
        <defs>
          <linearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={c1} />
            <stop offset="100%" stopColor={c2} />
          </linearGradient>
        </defs>
        <circle cx="38" cy="38" r={r} fill="none" stroke="rgba(148,163,184,0.14)" strokeWidth="6" />
        <circle
          cx="38"
          cy="38"
          r={r}
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={dash}
          transform="rotate(-90 38 38)"
          style={{ filter: `drop-shadow(0 0 6px ${c1}88)` }}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
        }}
      >
        <div style={{ fontSize: 13.5, fontWeight: 800, color: '#f8fafc', lineHeight: 1.05 }}>{value}</div>
        <div style={{ fontSize: 8.5, color: '#94a3b8', marginTop: 2 }}>{label}</div>
      </div>
    </div>
  );
};

const GlowingSparkline: React.FC<{ color: string }> = ({ color }) => (
  <svg width="100%" height="34" viewBox="0 0 220 34" preserveAspectRatio="none" style={{ display: 'block', marginTop: 6 }}>
    <defs>
      <linearGradient id="cotab-spark-fill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={color} stopOpacity="0.34" />
        <stop offset="100%" stopColor={color} stopOpacity="0" />
      </linearGradient>
    </defs>
    <path
      d="M 4 28 Q 28 24, 46 21 T 92 17 T 138 11 T 180 14 T 216 5 L 216 34 L 4 34 Z"
      fill="url(#cotab-spark-fill)"
    />
    <path
      d="M 4 28 Q 28 24, 46 21 T 92 17 T 138 11 T 180 14 T 216 5"
      fill="none"
      stroke={color}
      strokeWidth="2.2"
      strokeLinecap="round"
      style={{ filter: `drop-shadow(0 0 6px ${color})` }}
    />
    {[
      [46, 21],
      [92, 17],
      [138, 11],
      [180, 14],
      [216, 5],
    ].map(([cx, cy], i) => (
      <circle key={i} cx={cx} cy={cy} r="2.6" fill="#ffffff" stroke={color} strokeWidth="1.5" />
    ))}
  </svg>
);

export const CotabDigitalBoardOverlay: React.FC<{ isBoothFocused?: boolean }> = ({
  isBoothFocused = true,
}) => {
  const [uiLocale] = useUiLocale();
  const lang: Lang = uiLocale === 'en' ? 'en' : uiLocale === 'zh' ? 'zh' : 'vi';
  const tr = (vi: string, en: string, zh: string) => (lang === 'en' ? en : lang === 'zh' ? zh : vi);

  const [activePanelId, setActivePanelId] = useState<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<HoverPayload | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!isBoothFocused) {
      setActivePanelId(null);
      setHoverInfo(null);
      setExpanded(false);
    }
  }, [isBoothFocused]);

  useEffect(() => {
    const isBoardOpen = Boolean(activePanelId && isBoothFocused);
    const isSheetOpen = isBoardOpen && isMobile;
    window.dispatchEvent(new CustomEvent('cotab-mobile-sheet', { detail: { open: isSheetOpen } }));
    window.dispatchEvent(new CustomEvent('cotab-digital-board-open', { detail: { open: isBoardOpen } }));
    return () => {
      window.dispatchEvent(new CustomEvent('cotab-mobile-sheet', { detail: { open: false } }));
      window.dispatchEvent(new CustomEvent('cotab-digital-board-open', { detail: { open: false } }));
    };
  }, [activePanelId, isBoothFocused, isMobile]);

  useEffect(() => {
    const onOpen = (ev: Event) => {
      if (!isBoothFocused) return;
      const detail = (ev as CustomEvent<{ panelId?: string }>).detail;
      if (detail?.panelId && PANEL_BY_ID.has(detail.panelId)) {
        setActivePanelId((prev) => (prev ? detail.panelId! : 'brand_leadership_panel'));
        setHoverInfo(null);
      }
    };
    const onHover = (ev: Event) => {
      if (!isBoothFocused) {
        setHoverInfo(null);
        return;
      }
      const detail = (ev as CustomEvent<HoverPayload>).detail;
      if (!detail?.panelId || !PANEL_BY_ID.has(detail.panelId)) {
        setHoverInfo(null);
      } else {
        setHoverInfo(detail);
      }
    };
    window.addEventListener('cotab-panel-open', onOpen);
    window.addEventListener('cotab-panel-hover', onHover);
    return () => {
      window.removeEventListener('cotab-panel-open', onOpen);
      window.removeEventListener('cotab-panel-hover', onHover);
    };
  }, [isBoothFocused]);

  useEffect(() => {
    if (!activePanelId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const idx = COTAB_DIGITAL_PANELS.findIndex((p) => p.id === activePanelId);
      if (e.key === 'Escape') {
        e.preventDefault();
        setActivePanelId(null);
      } else if (e.key === 'ArrowRight' && idx >= 0) {
        e.preventDefault();
        setActivePanelId(COTAB_DIGITAL_PANELS[(idx + 1) % COTAB_DIGITAL_PANELS.length].id);
      } else if (e.key === 'ArrowLeft' && idx >= 0) {
        e.preventDefault();
        setActivePanelId(
          COTAB_DIGITAL_PANELS[(idx - 1 + COTAB_DIGITAL_PANELS.length) % COTAB_DIGITAL_PANELS.length].id
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePanelId]);

  if (!isBoothFocused) return null;

  const activePanel = activePanelId ? PANEL_BY_ID.get(activePanelId) || null : null;
  const hoveredPanel = !activePanel && hoverInfo?.panelId ? PANEL_BY_ID.get(hoverInfo.panelId) || null : null;

  const renderBentoContent = (panelId: string) => {
    switch (panelId) {
      case 'brand_leadership_panel':
        return (
          <div style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.42fr 1fr', gap: 10 }}>
              <div style={cardStyle}>
                <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 600, whiteSpace: 'nowrap' }}>
                  {tr('CHỦ TỊCH CÂU LẠC BỘ', 'CLUB CHAIRMAN', '俱乐部主席')}
                </div>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc', marginTop: 3, whiteSpace: 'nowrap' }}>
                  {tr('Ông Nguyễn Văn Mười', 'Mr. Nguyen Van Muoi', '阮文梅先生')}
                </div>
                <div style={{ fontSize: 11, color: '#7dd3fc', marginTop: 2 }}>
                  {tr(
                    '~20 năm kinh nghiệm Nông nghiệp Nhiệt đới',
                    '~20 years in Tropical Agriculture',
                    '深耕热带农业近 20 年经验'
                  )}
                </div>
                <GlowingSparkline color="#38bdf8" />
              </div>
              <div style={{ ...cardStyle, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 9.5, color: '#94a3b8', fontWeight: 600, whiteSpace: 'nowrap' }}>
                    {tr('QUY MÔ CLB', 'CLUB SCALE', '俱乐部规模')}
                  </div>
                  <div style={{ fontSize: 21, fontWeight: 800, color: '#f8fafc', marginTop: 2, lineHeight: 1.1 }}>~100</div>
                  <div style={{ fontSize: 10.5, color: '#34d399', fontWeight: 600, whiteSpace: 'nowrap' }}>
                    {tr('Hội viên DN', 'Agri Members', '企业会员')}
                  </div>
                  <div style={{ fontSize: 9.5, color: '#cbd5e1', marginTop: 4, whiteSpace: 'nowrap' }}>14/06/2026</div>
                </div>
                <GlowingRing
                  value={tr('7 Nhà', '7-House', '七方协同')}
                  label={tr('Liên kết', 'Alliance', '生态联动')}
                  pct={86}
                  id="ring-lead"
                  c1="#38bdf8"
                  c2="#a855f7"
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={cardStyle}>
                <div style={{ fontSize: 10, color: '#fbbf24', fontWeight: 700 }}>
                  {tr('HỘI ĐỒNG ĐIỀU HÀNH', 'EXECUTIVE BOARD', '执行理事会')}
                </div>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc', marginTop: 4 }}>
                  {tr('10 Phó Chủ tịch', '10 Vice Chairmen', '10 位副主席')}
                </div>
                <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 3, lineHeight: 1.4 }}>
                  {tr(
                    'Lãnh đạo doanh nghiệp sản xuất, chế biến & logistics đầu ngành.',
                    'Leaders in agricultural production, processing & logistics.',
                    '领军生产、深加工与冷链物流企业负责人。'
                  )}
                </div>
              </div>
              <div style={cardStyle}>
                <div style={{ fontSize: 10, color: '#f97316', fontWeight: 700 }}>
                  {tr('TRƯỞNG BAN TT & XTTM', 'HEAD OF COMMS & TRADE', '传播与贸促部部长')}
                </div>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc', marginTop: 4 }}>
                  {tr('Bà Tina Đỗ', 'Ms. Tina Do', 'Tina Do 女士')}
                </div>
                <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 3, lineHeight: 1.4 }}>
                  {tr(
                    'Giám đốc DODO GLOBAL · Xúc tiến B2B quốc tế.',
                    'Director of DODO GLOBAL · International B2B Trade.',
                    'DODO GLOBAL 总经理 · 国际 B2B 贸易促进。'
                  )}
                </div>
              </div>
            </div>

            <div style={cardStyle}>
              <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 700, marginBottom: 7 }}>
                {tr('BAN CHUYÊN MÔN TRỰC THUỘC', 'SPECIALIZED COMMITTEES', '下设专业委员会')}
              </div>
              <div style={{ display: 'grid', gap: 6 }}>
                {[
                  {
                    name: tr('Ban Tư vấn & Hỗ trợ Pháp lý', 'Legal Advisory & Compliance Board', '法律咨询与合规支持委员会'),
                    status: tr('Hoạt động', 'Active', '运行中'),
                    color: '#38bdf8',
                  },
                  {
                    name: tr('Ban XTTM Thị trường Trung Quốc', 'China Market Trade Promotion Board', '中国市场贸易促进委员会'),
                    status: tr('Trọng điểm', 'Priority', '重点方向'),
                    color: '#fbbf24',
                  },
                ].map((b) => (
                  <div
                    key={b.name}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '7px 10px',
                      borderRadius: 9,
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(148,163,184,0.1)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#f1f5f9', fontWeight: 600 }}>
                      <span style={{ width: 7, height: 7, borderRadius: '50%', background: b.color, boxShadow: `0 0 8px ${b.color}` }} />
                      {b.name}
                    </div>
                    <span style={{ fontSize: 10.5, color: b.color, fontWeight: 700, whiteSpace: 'nowrap' }}>{b.status}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );

      case 'brand_hero_panel':
        return (
          <div style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.4fr 1fr', gap: 10 }}>
              <div style={cardStyle}>
                <div style={{ fontSize: 10, color: '#34d399', fontWeight: 700 }}>EST. 14/06/2026 · COTABVN.COM</div>
                <div style={{ fontSize: 15.5, fontWeight: 800, color: '#f8fafc', marginTop: 4, lineHeight: 1.3 }}>
                  {tr(
                    'Kết Nối · Hợp Tác · Phát Triển Bền Vững',
                    'Connection · Cooperation · Sustainable Growth',
                    '连接 · 合作 · 可持续发展'
                  )}
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
                  {tr(
                    'Tiên phong · Đổi mới · Liên kết cộng đồng ~100 doanh nghiệp nông nghiệp nhiệt đới.',
                    'Pioneering & connecting ~100 tropical agribusiness enterprises across Vietnam.',
                    '先锋创新，汇聚约 100 家越南热带农业核心企业。'
                  )}
                </div>
                <GlowingSparkline color="#34d399" />
              </div>
              <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <GlowingRing value="Net Zero" label="ESG 2026" pct={92} id="ring-hero" c1="#34d399" c2="#38bdf8" />
                <div style={{ fontSize: 10.5, color: '#6ee7b7', fontWeight: 700 }}>
                  {tr('Chuyển đổi xanh', 'Green Transition', '绿色转型')}
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)', gap: 8 }}>
              {[
                {
                  num: '01',
                  title: tr('Chuẩn hóa chuỗi giá trị', 'Value Chain Standards', '标准化产业链'),
                  items: [
                    'VietGAP · GlobalGAP · Organic',
                    tr('Chế biến sâu & XK chính ngạch', 'Deep processing & official export', '深加工与正贸出口'),
                  ],
                  color: '#38bdf8',
                },
                {
                  num: '02',
                  title: tr('Nông nghiệp xanh Net Zero', 'Net Zero Green Agri', '净零绿色农业'),
                  items: [
                    tr('Giảm phát thải & Kinh tế tuần hoàn', 'Low-carbon & circular economy', '减碳排放与循环经济'),
                    tr('Chuẩn hóa báo cáo ESG quốc tế', 'Global ESG reporting standards', '接轨国际 ESG 报告标准'),
                  ],
                  color: '#34d399',
                },
                {
                  num: '03',
                  title: tr('Hệ sinh thái 7 Nhà', '7-House Ecosystem', '七方生态联动'),
                  items: [
                    tr('Sản xuất · Nhà máy · Thị trường', 'Farms · Factories · Markets', '种植 · 工厂 · 市场'),
                    tr('Ngân hàng · Khoa học · Chuyên gia', 'Banks · Science · Experts', '银行 · 科研 · 专家'),
                  ],
                  color: '#fbbf24',
                },
              ].map((col) => (
                <div key={col.num} style={{ ...cardStyle, padding: '10px 10px' }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: col.color }}>{col.num}</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#f8fafc', marginTop: 3, lineHeight: 1.3 }}>
                    {col.title}
                  </div>
                  <div style={{ display: 'grid', gap: 4, marginTop: 7 }}>
                    {col.items.map((it) => (
                      <div key={it} style={{ fontSize: 10.5, color: '#cbd5e1', lineHeight: 1.35 }}>
                        • {it}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );

      case 'products_matrix_panel':
        return (
          <div style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
              {[
                {
                  num: '01',
                  name: tr('Sầu Riêng', 'Durian', '榴莲'),
                  desc: tr('5 thùy múi · Cơm vàng nghệ', '5-lobe · Golden creamy flesh', '五房饱满 · 金黄绵密果肉'),
                  tag: tr('Tủ kính 1 · TQ & ASEAN', 'Vitrine 1 · China & ASEAN', '展柜 1 · 中国与东盟'),
                  color: '#fbbf24',
                },
                {
                  num: '02',
                  name: tr('Thanh Long', 'Dragon Fruit', '火龙果'),
                  desc: tr('VietGAP / GlobalGAP · Vảy xanh tươi', 'VietGAP / GlobalGAP · Fresh green fins', 'VietGAP/GlobalGAP · 鲜绿鳞片'),
                  tag: tr('Tủ kính 2 · Châu Á & EU', 'Vitrine 2 · Asia & EU', '展柜 2 · 亚洲与欧盟'),
                  color: '#f43f5e',
                },
                {
                  num: '03',
                  name: tr('Dứa & Chuối', 'Pineapple & Banana', '菠萝与香蕉'),
                  desc: tr('Dứa mắt xoắn · Chuối Cavendish', 'Spiral-eye pineapple · Cavendish', '螺旋眼菠萝 · 香芽蕉'),
                  tag: tr('Tủ kính 3 & 4 · Nhật & WinEco', 'Vitrine 3-4 · Japan & WinEco', '展柜 3-4 · 日本与 WinEco'),
                  color: '#34d399',
                },
                {
                  num: '04',
                  name: tr('Cam Sành & Gạo Xanh', 'King Orange & Green Rice', '青皮橙与绿色大米'),
                  desc: tr('OCOP Trà Ôn · Lúa gạo Net Zero', 'Tra On OCOP · Net Zero Rice', '茶温 OCOP · 净零低碳大米'),
                  tag: tr('Chuỗi lạnh · Phân bón · IoT', 'Cold Chain · Agri-Inputs · IoT', '冷链物流 · 农资 · 物联网'),
                  color: '#38bdf8',
                },
              ].map((p) => (
                <div key={p.num} style={cardStyle}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 13.5, fontWeight: 800, color: '#f8fafc' }}>
                      <span style={{ color: p.color, marginRight: 5 }}>{p.num}</span>
                      {p.name}
                    </span>
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: p.color, boxShadow: `0 0 8px ${p.color}` }} />
                  </div>
                  <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 4 }}>{p.desc}</div>
                  <div
                    style={{
                      display: 'inline-block',
                      marginTop: 7,
                      padding: '3px 8px',
                      borderRadius: 999,
                      fontSize: 10,
                      fontWeight: 700,
                      color: p.color,
                      background: `${p.color}1a`,
                      border: `1px solid ${p.color}44`,
                    }}
                  >
                    {p.tag}
                  </div>
                </div>
              ))}
            </div>

            <div style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: '#94a3b8' }}>
                  {tr('TIÊU CHUẨN CHẤT LƯỢNG XUẤT KHẨU', 'EXPORT QUALITY STANDARDS', '国际出口质量标准')}
                </span>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: '#34d399' }}>
                  {tr('100% Truy xuất nguồn gốc', '100% Traceable', '100% 全程可溯源')}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                {[
                  { label: 'VietGAP', pct: 95, c: '#38bdf8' },
                  { label: 'GlobalGAP', pct: 88, c: '#34d399' },
                  { label: 'Organic', pct: 82, c: '#a78bfa' },
                  { label: 'Net Zero', pct: 90, c: '#fbbf24' },
                ].map((bar) => (
                  <div key={bar.label} style={{ textAlign: 'center' }}>
                    <div style={{ height: 44, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: '0 10px' }}>
                      <div
                        style={{
                          width: 12,
                          height: `${bar.pct}%`,
                          borderRadius: 999,
                          background: `linear-gradient(180deg, ${bar.c}, ${bar.c}44)`,
                          boxShadow: `0 0 10px ${bar.c}77`,
                        }}
                      />
                    </div>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: '#e2e8f0', marginTop: 5 }}>{bar.label}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );

      case 'products_value_chain_panel':
        return (
          <div style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
              {[
                {
                  num: '01',
                  title: tr('Nguồn vốn & Vùng trồng', 'Capital & Growing Zones', '资本与种植基地'),
                  desc: tr('Kết nối ngân hàng & quỹ đầu tư nông nghiệp.', 'Connecting banks & agribusiness investment funds.', '对接银行与农业专项投资基金。'),
                  color: '#38bdf8',
                },
                {
                  num: '02',
                  title: tr('Pháp lý & Ngoại thương', 'Legal & Foreign Trade', '法律与国际贸易'),
                  desc: tr('Tư vấn hợp đồng & vượt rào cản kỹ thuật.', 'Contract advisory & technical barrier clearance.', '合同合规咨询与技术贸易壁垒应对。'),
                  color: '#a78bfa',
                },
                {
                  num: '03',
                  title: tr('Xúc tiến thương mại', 'Trade Promotion', '国际贸易促进'),
                  desc: tr('Hội chợ quốc tế & Cafe COTAB Doanh nhân.', 'Global expos & COTAB Business Networking.', '国际展会参展与 COTAB 企业家交流会。'),
                  color: '#fbbf24',
                },
                {
                  num: '04',
                  title: tr('Công nghệ & Chuỗi lạnh', 'AgriTech & Cold Chain', '农业科技与冷链'),
                  desc: tr('Bảo quản sau thu hoạch & giám sát IoT.', 'Post-harvest preservation & IoT monitoring.', '采后保鲜技术与物联网全程监控。'),
                  color: '#34d399',
                },
              ].map((s) => (
                <div key={s.num} style={cardStyle}>
                  <div style={{ fontSize: 10.5, fontWeight: 800, color: s.color }}>
                    {tr('TRỤ CỘT', 'PILLAR', '支柱')} {s.num}
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc', marginTop: 3 }}>{s.title}</div>
                  <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 3, lineHeight: 1.4 }}>{s.desc}</div>
                </div>
              ))}
            </div>

            <div style={cardStyle}>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', marginBottom: 8 }}>
                {tr('QUY TRÌNH CHUỖI GIÁ TRỊ KHÉP KÍN', 'END-TO-END VALUE CHAIN', '全链路闭环价值链')}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4, 1fr)', gap: 6 }}>
                {[
                  { step: tr('1. Vùng trồng', '1. Farms', '1. 基地种植'), sub: 'VietGAP · IoT', c: '#34d399' },
                  { step: tr('2. Chế biến', '2. Processing', '2. 精深加工'), sub: tr('Chuỗi lạnh', 'Cold Chain', '冷链保鲜'), c: '#38bdf8' },
                  { step: tr('3. Pháp lý', '3. Compliance', '3. 合规认证'), sub: tr('Chứng nhận', 'Certified', '国际认证'), c: '#a78bfa' },
                  { step: tr('4. Xuất khẩu', '4. Export', '4. 全球出口'), sub: tr('TQ · Nhật · EU', 'CN · JP · EU', '中 · 日 · 欧'), c: '#fbbf24' },
                ].map((st) => (
                  <div
                    key={st.step}
                    style={{
                      padding: '8px 6px',
                      borderRadius: 10,
                      textAlign: 'center',
                      background: `${st.c}14`,
                      border: `1px solid ${st.c}44`,
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 800, color: '#f8fafc' }}>{st.step}</div>
                    <div style={{ fontSize: 9.5, color: st.c, marginTop: 2, fontWeight: 600 }}>{st.sub}</div>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 8, textAlign: 'center' }}>
                {tr(
                  'Liên kết 7 Nhà: Sản xuất · Nhà máy · Thị trường · Quản lý · Ngân hàng · Khoa học · Chuyên gia',
                  '7-House Alliance: Growers · Processors · Markets · Regulators · Banks · Science · Experts',
                  '七方生态联动：生产 · 加工厂 · 市场 · 监管 · 银行 · 科研 · 专家'
                )}
              </div>
            </div>
          </div>
        );

      case 'trade_corridors_panel':
        return (
          <div style={{ display: 'grid', gap: 10 }}>
            <div style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 7 }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: '#94a3b8' }}>
                  {tr('SỰ KIỆN TIÊU BIỂU', 'FLAGSHIP EVENTS', '重点商贸活动')}
                </span>
                <span style={{ fontSize: 10, color: '#38bdf8', fontWeight: 700 }}>2026 – 2027</span>
              </div>
              <div style={{ display: 'grid', gap: 7 }}>
                {[
                  {
                    badge: '03/27',
                    title: 'HortEx Vietnam 2027',
                    sub: tr('Triển lãm Quốc tế Rau – Hoa – Quả · SECC TP.HCM', 'Intl. Horticultural & Floricultural Expo · SECC HCMC', '国际果蔬花卉技术展 · 胡志明市 SECC'),
                    color: '#38bdf8',
                  },
                  {
                    badge: '11/26',
                    title: 'VINACHEM EXPO - CAC 2026',
                    sub: tr('Vật tư nông nghiệp & Công nghệ xanh', 'Agrochemicals & Green AgriTech Expo', '农资与绿色农业科技国际博览会'),
                    color: '#fbbf24',
                  },
                  {
                    badge: 'LIVE',
                    title: tr('Cafe COTAB Doanh nhân', 'COTAB Business Cafe', 'COTAB 企业家咖啡沙龙'),
                    sub: tr('Kết nối B2B nguồn vốn, pháp lý & đầu ra', 'B2B matchmaking for capital, legal & buyers', '资本、法务与采购商 B2B 精准对接'),
                    color: '#34d399',
                  },
                ].map((ev) => (
                  <div
                    key={ev.title}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '7px 10px',
                      borderRadius: 10,
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(148,163,184,0.1)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          color: ev.color,
                          padding: '4px 7px',
                          borderRadius: 7,
                          background: `${ev.color}1a`,
                          minWidth: 42,
                          textAlign: 'center',
                        }}
                      >
                        {ev.badge}
                      </span>
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#f8fafc' }}>{ev.title}</div>
                        <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{ev.sub}</div>
                      </div>
                    </div>
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: ev.color, boxShadow: `0 0 8px ${ev.color}`, flexShrink: 0 }} />
                  </div>
                ))}
              </div>
            </div>

            <div style={cardStyle}>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: '#94a3b8', marginBottom: 8 }}>
                {tr('HÀNH LANG THỊ TRƯỜNG XUẤT KHẨU', 'EXPORT MARKET CORRIDORS', '重点国际出口走廊')}
              </div>
              <div style={{ display: 'grid', gap: 8 }}>
                {[
                  {
                    name: tr('Trung Quốc Chính ngạch', 'China Official Channel', '中国正贸出口走廊'),
                    desc: tr('Ban XTTM TQ · Đoàn tỉnh Thiểm Tây', 'China Trade Board · Shaanxi Delegation', '中国贸促委 · 陕西省代表团合作'),
                    pct: 92,
                    c: '#f97316',
                  },
                  {
                    name: tr('Nhật Bản Công nghệ cao', 'Japan High-Tech Agri', '日本高科技农业合作'),
                    desc: tr('Đối tác HIGUMA Farm (Yamagata)', 'Partner HIGUMA Farm (Yamagata)', '合作伙伴 HIGUMA Farm (山形县)'),
                    pct: 80,
                    c: '#38bdf8',
                  },
                  {
                    name: tr('Chuỗi Bán lẻ & Toàn cầu', 'Modern Retail & Global', '现代零售与全球市场'),
                    desc: tr('Hệ thống WinEco · Tiêu chuẩn EU', 'WinEco Retail · EU Standards', 'WinEco 渠道 · 欧盟高标准'),
                    pct: 85,
                    c: '#34d399',
                  },
                ].map((m) => (
                  <div key={m.name}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, gap: 6 }}>
                      <span style={{ fontWeight: 700, color: '#f8fafc' }}>{m.name}</span>
                      <span style={{ color: m.c, fontSize: 10.5, fontWeight: 600 }}>{m.desc}</span>
                    </div>
                    <div style={{ height: 5, borderRadius: 999, background: 'rgba(148,163,184,0.14)', marginTop: 5, overflow: 'hidden' }}>
                      <div style={{ width: `${m.pct}%`, height: '100%', borderRadius: 999, background: `linear-gradient(90deg, ${m.c}, #f8fafc)`, boxShadow: `0 0 8px ${m.c}` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );

      case 'trade_members_panel':
        return (
          <div style={{ display: 'grid', gap: 10 }}>
            <div style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: '#94a3b8' }}>
                  {tr('11 HỘI VIÊN TIÊU BIỂU (BẤM ĐỂ MỞ WEB)', '11 FEATURED MEMBERS (CLICK TO VISIT)', '11 家代表会员（点击访问官网）')}
                </span>
                <span style={{ fontSize: 10, color: '#2dd4bf', fontWeight: 700 }}>
                  {tr('Mạng lưới B2B', 'B2B Network', 'B2B 网络')}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                {COTAB_MEMBERS.map((m) => (
                  <a
                    key={m.num}
                    href={`https://${m.domain}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 9px',
                      borderRadius: 9,
                      background: 'rgba(255,255,255,0.035)',
                      border: '1px solid rgba(148,163,184,0.12)',
                      textDecoration: 'none',
                      color: '#f8fafc',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        <span style={{ color: '#2dd4bf', marginRight: 5 }}>{m.num}</span>
                        {m.name}
                      </div>
                      <div style={{ fontSize: 9.5, color: '#94a3b8' }}>{m.domain}</div>
                    </div>
                    <span style={{ fontSize: 11, color: '#38bdf8' }}>↗</span>
                  </a>
                ))}
              </div>
            </div>

            <div style={{ ...cardStyle, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fbbf24' }}>
                  {tr('LIÊN HỆ VĂN PHÒNG COTAB', 'COTAB OFFICE CONTACT', 'COTAB 办公室联系方式')}
                </div>
                <div style={{ fontSize: 11.5, color: '#f8fafc', fontWeight: 600, marginTop: 2 }}>
                  {tr('121 Nguyễn Bỉnh Khiêm, P. Tân Định, TP.HCM', '121 Nguyen Binh Khiem, Tan Dinh, HCMC', '胡志明市新定坊阮秉谦路 121 号')}
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                  Hotline: <strong style={{ color: '#34d399' }}>0917 879 944</strong> · vacmiennam@gmail.com
                </div>
              </div>
              <a
                href="https://cotabvn.com/"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  background: 'linear-gradient(135deg, #0ea5e9, #10b981)',
                  color: '#ffffff',
                  fontSize: 11.5,
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                cotabvn.com ↗
              </a>
            </div>
          </div>
        );

      case 'trade_totem_panel':
      default:
        return (
          <div style={{ display: 'grid', gap: 10 }}>
            <div style={{ ...cardStyle, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#60a5fa' }}>
                  {tr('CHÀO MỪNG ĐẾN VỚI GIAN HÀNG 3D', 'WELCOME TO 3D FLAGSHIP BOOTH', '欢迎莅临 3D 旗舰展馆')}
                </div>
                <div style={{ fontSize: 16, fontWeight: 800, color: '#f8fafc', marginTop: 3 }}>COTABVN.COM</div>
                <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 3 }}>
                  {tr('121 Nguyễn Bỉnh Khiêm, TP.HCM', '121 Nguyen Binh Khiem, HCMC', '胡志明市阮秉谦路 121 号')} ·{' '}
                  <strong style={{ color: '#34d399' }}>0917 879 944</strong>
                </div>
              </div>
              <GlowingRing
                value={tr('3 Khu', '3 Zones', '三大展区')}
                label={tr('Trưng bày', 'Showcase', '全景体验')}
                pct={100}
                id="ring-totem"
                c1="#60a5fa"
                c2="#34d399"
              />
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              {[
                {
                  zone: tr('KHU 01', 'ZONE 01', '01 区'),
                  title: tr('Thương hiệu & Sứ mệnh', 'Brand & Mission', '品牌与使命'),
                  desc: tr('Nhận diện COTAB · 3 Trụ cột Net Zero · Ban Lãnh Đạo', 'COTAB Identity · Net Zero Pillars · Leadership', 'COTAB 品牌形象 · 净零三大支柱 · 领导班子'),
                  targetId: 'brand_hero_panel',
                  color: '#34d399',
                },
                {
                  zone: tr('KHU 02', 'ZONE 02', '02 区'),
                  title: tr('Đảo Nông Sản 3D', '3D Produce Island', '3D 热带农产品岛'),
                  desc: tr('Sầu riêng · Thanh long · Dứa · Chuối · Cam sành & Gạo xanh', 'Durian · Dragon Fruit · Pineapple · Banana · Green Rice', '榴莲 · 火龙果 · 菠萝 · 香蕉 · 青皮橙与绿色大米'),
                  targetId: 'products_matrix_panel',
                  color: '#fbbf24',
                },
                {
                  zone: tr('KHU 03', 'ZONE 03', '03 区'),
                  title: tr('Giao thương B2B', 'B2B Trade Hub', 'B2B 商贸对接区'),
                  desc: tr('HortEx 2027 · Hành lang xuất khẩu · 11 Hội viên tiêu biểu', 'HortEx 2027 · Export Corridors · 11 Featured Members', 'HortEx 2027 · 国际出口走廊 · 11 家代表会员'),
                  targetId: 'trade_corridors_panel',
                  color: '#38bdf8',
                },
              ].map((z) => (
                <button
                  key={z.zone}
                  type="button"
                  onClick={() => setActivePanelId(z.targetId)}
                  style={{
                    ...cardStyle,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    textAlign: 'left',
                    cursor: 'pointer',
                    width: '100%',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 10, fontWeight: 800, color: z.color }}>{z.zone}</div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc', marginTop: 2 }}>{z.title}</div>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{z.desc}</div>
                  </div>
                  <span style={{ fontSize: 15, color: z.color, fontWeight: 700 }}>→</span>
                </button>
              ))}
            </div>
          </div>
        );
    }
  };

  return (
    <>
      {hoveredPanel && hoverInfo && (
        <div
          style={{
            position: 'fixed',
            left: Math.min(window.innerWidth - 255, Math.max(16, hoverInfo.x + 16)),
            top: Math.min(window.innerHeight - 68, Math.max(16, hoverInfo.y - 20)),
            zIndex: 9990,
            pointerEvents: 'none',
            padding: '8px 12px',
            borderRadius: 12,
            background: 'linear-gradient(145deg, rgba(8, 15, 30, 0.94), rgba(15, 23, 42, 0.92))',
            border: `1px solid ${hoveredPanel.accent}88`,
            boxShadow: `0 10px 28px rgba(0, 0, 0, 0.55), 0 0 18px ${hoveredPanel.accent}33`,
            color: '#f8fafc',
            backdropFilter: 'blur(12px)',
            maxWidth: 245,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 9.5, fontWeight: 800, letterSpacing: '0.08em', color: hoveredPanel.accent }}>
            <span>{hoveredPanel.icon}</span>
            <span>{hoveredPanel.zone[lang]}</span>
          </div>
          <div style={{ fontSize: 12.5, fontWeight: 700, marginTop: 2 }}>{hoveredPanel.shortTitle[lang]}</div>
          <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 1 }}>
            {tr('Bấm để mở bảng đồ họa', 'Click to open infographic board', '点击打开数字信息看板')}
          </div>
        </div>
      )}

      {activePanel && (
        <div
          role="dialog"
          aria-label={activePanel.title[lang]}
          style={{
            position: 'fixed',
            left: isMobile ? 10 : undefined,
            right: isMobile ? 10 : 16,
            bottom: isMobile ? 'max(10px, env(safe-area-inset-bottom, 10px))' : 162,
            zIndex: 10035,
            width: isMobile
              ? 'calc(100vw - 20px)'
              : expanded
                ? 'min(690px, 64vw)'
                : 'min(560px, 48vw)',
            maxWidth: 'calc(100vw - 20px)',
            maxHeight: isMobile ? (expanded ? '68dvh' : '48dvh') : expanded ? 'calc(100vh - 190px)' : 'calc(100vh - 210px)',
            display: 'flex',
            flexDirection: isMobile ? 'column' : 'row',
            borderRadius: isMobile ? 18 : 20,
            background:
              'radial-gradient(circle at 85% 75%, rgba(234, 88, 12, 0.22), transparent 48%), radial-gradient(circle at 18% 12%, rgba(56, 189, 248, 0.18), transparent 46%), linear-gradient(160deg, rgba(6, 11, 22, 0.95) 0%, rgba(9, 14, 26, 0.97) 100%)',
            border: '1px solid rgba(148, 163, 184, 0.24)',
            boxShadow: '0 24px 64px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
            backdropFilter: 'blur(18px)',
            overflow: 'hidden',
            color: '#f8fafc',
            transition: 'width 0.2s ease, max-height 0.2s ease',
          }}
        >
          {/* Icon Rail: horizontal top bar on mobile, slim vertical left rail on desktop */}
          <div
            style={
              isMobile
                ? {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '8px 10px',
                    background: 'rgba(3, 7, 16, 0.72)',
                    borderBottom: '1px solid rgba(148, 163, 184, 0.14)',
                    flexShrink: 0,
                  }
                : {
                    width: 48,
                    flexShrink: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 0',
                    background: 'rgba(3, 7, 16, 0.65)',
                    borderRight: '1px solid rgba(148, 163, 184, 0.12)',
                  }
            }
          >
            <div
              style={
                isMobile
                  ? { display: 'flex', alignItems: 'center', gap: 5, overflowX: 'auto' }
                  : { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }
              }
            >
              {COTAB_DIGITAL_PANELS.map((p) => {
                const selected = p.id === activePanel.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    title={p.shortTitle[lang]}
                    onClick={() => setActivePanelId(p.id)}
                    style={{
                      width: isMobile ? 32 : 34,
                      height: isMobile ? 32 : 34,
                      flexShrink: 0,
                      borderRadius: 10,
                      border: selected ? `1px solid ${p.accent}99` : '1px solid transparent',
                      background: selected ? `${p.accent}28` : 'transparent',
                      boxShadow: selected ? `0 0 14px ${p.accent}55` : 'none',
                      fontSize: 15,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {p.icon}
                  </button>
                );
              })}
            </div>

            <div
              style={
                isMobile
                  ? { display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }
                  : { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }
              }
            >
              <button
                type="button"
                title={expanded ? tr('Thu gọn', 'Collapse', '收起') : tr('Mở rộng', 'Expand', '展开')}
                onClick={() => setExpanded((v) => !v)}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  border: '1px solid rgba(148,163,184,0.22)',
                  background: 'rgba(255,255,255,0.06)',
                  color: '#cbd5e1',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                {expanded ? '↙' : '↗'}
              </button>
              <button
                type="button"
                title={tr('Đóng (Esc)', 'Close (Esc)', '关闭 (Esc)')}
                onClick={() => setActivePanelId(null)}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  border: '1px solid rgba(248,113,113,0.38)',
                  background: 'rgba(239,68,68,0.16)',
                  color: '#fca5a5',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {/* Right / Main Bento Content Area */}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: isMobile ? '9px 12px 8px' : '12px 15px 10px',
                borderBottom: '1px solid rgba(148, 163, 184, 0.1)',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: '0.08em', color: activePanel.accent }}>
                  {activePanel.zone[lang]}
                </div>
                <div
                  style={{
                    fontSize: isMobile ? 13.5 : 14.5,
                    fontWeight: 800,
                    color: '#f8fafc',
                    lineHeight: 1.25,
                    marginTop: 1,
                  }}
                >
                  {activePanel.title[lang]}
                </div>
              </div>
              <a
                href="https://cotabvn.com/"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  padding: '4px 9px',
                  borderRadius: 999,
                  background: 'rgba(56, 189, 248, 0.14)',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  color: '#7dd3fc',
                  fontSize: 10,
                  fontWeight: 700,
                  textDecoration: 'none',
                  flexShrink: 0,
                  whiteSpace: 'nowrap',
                }}
              >
                cotabvn.com ↗
              </a>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: isMobile ? '10px 11px 12px' : '12px 14px 14px' }}>
              {renderBentoContent(activePanel.id)}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
