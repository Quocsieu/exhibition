import * as THREE from 'three';

export type CotabPanelLocale = 'vi' | 'en' | 'zh';

const panelTextureCache = new Map<string, THREE.CanvasTexture>();

interface PanelCardItem {
  badge?: string;
  title: string;
  lines: string[];
}

interface PanelSpec {
  width: number;
  height: number;
  kicker: string;
  title: string;
  subtitle?: string;
  layout: 'grid2x2' | 'hero3' | 'corridors2' | 'listPortrait';
  cards: PanelCardItem[];
  footer: string;
}

const PANEL_SPECS: Record<string, Record<CotabPanelLocale, PanelSpec>> = {
  brand_leadership_panel: {
    vi: {
      width: 1152,
      height: 1536,
      kicker: 'TỔ CHỨC & LÃNH ĐẠO',
      title: 'BAN LÃNH ĐẠO COTAB',
      layout: 'listPortrait',
      cards: [
        {
          badge: 'CHỦ TỊCH CLB',
          title: 'Ông Nguyễn Văn Mười',
          lines: ['Chủ tịch CLB Nông nghiệp Nhiệt đới', 'Định hướng chiến lược & liên kết'],
        },
        {
          badge: 'BAN CHẤP HÀNH',
          title: '10 Phó Chủ tịch',
          lines: ['Lãnh đạo DN sản xuất & xuất khẩu', 'Chuẩn hóa chuỗi giá trị toàn quốc'],
        },
        {
          badge: 'PHÁP LÝ & XTTM',
          title: 'Bà Tina Đỗ',
          lines: ['Phụ trách Tư vấn Pháp lý & XTTM', 'Kết nối chính ngạch Trung Quốc'],
        },
        {
          badge: 'BAN CHUYÊN MÔN',
          title: '4 Ban Tư vấn Chuyên sâu',
          lines: ['• Ban Tư vấn & Hỗ trợ Pháp lý', '• Ban XTTM Thị trường Quốc tế'],
        },
      ],
      footer: '~180+ HỘI VIÊN • 14/06/26 • LIÊN KẾT 7 NHÀ',
    },
    en: {
      width: 1152,
      height: 1536,
      kicker: 'ORGANIZATION & LEADERSHIP',
      title: 'COTAB EXECUTIVE BOARD',
      layout: 'listPortrait',
      cards: [
        {
          badge: 'CHAIRMAN',
          title: 'Mr. Nguyen Van Muoi',
          lines: ['Chairman of COTAB Club', 'National Strategy & Linkage'],
        },
        {
          badge: 'EXECUTIVE BOARD',
          title: '10 Vice Chairmen',
          lines: ['Leading Export & Agri-Tech CEOs', 'Value-Chain Standardization'],
        },
        {
          badge: 'TRADE & LEGAL',
          title: 'Ms. Tina Do',
          lines: ['Legal & Trade Promotion Lead', 'Official China & Global Access'],
        },
        {
          badge: 'COMMITTEES',
          title: '4 Advisory Boards',
          lines: ['• Legal & Export Compliance', '• China & Global B2B Trade'],
        },
      ],
      footer: '~180+ MEMBERS • EST. 14/06/26 • 7 PILLARS',
    },
    zh: {
      width: 1152,
      height: 1536,
      kicker: '组织架构与领导班子',
      title: 'COTAB 俱乐部执委会',
      layout: 'listPortrait',
      cards: [
        {
          badge: '俱乐部主席',
          title: '阮文梅 先生',
          lines: ['越南热带农业企业俱乐部主席', '统筹战略与全产业链协同'],
        },
        {
          badge: '核心执委团队',
          title: '10 位副主席',
          lines: ['核心种植、加工与出口企业领袖', '推动热带农产品标准升级'],
        },
        {
          badge: '贸易与法律',
          title: 'Tina Do 女士',
          lines: ['贸易促进与法律合规负责人', '专注中国正规出口准入'],
        },
        {
          badge: '专业委员会',
          title: '四大专项工作组',
          lines: ['• 法律咨询与出口合规支持', '• 中国及全球市场贸易促进'],
        },
      ],
      footer: '180+ 会员企业 • 14/06/26 • 七方联动生态',
    },
  },
  brand_hero_panel: {
    vi: {
      width: 1536,
      height: 960,
      kicker: 'CLB DOANH NGHIỆP NÔNG NGHIỆP NHIỆT ĐỚI',
      title: 'KẾT NỐI • NÂNG TẦM • PHÁT TRIỂN BỀN VỮNG',
      subtitle: 'Hệ sinh thái xuất khẩu trái cây & nông sản nhiệt đới Việt Nam chuẩn quốc tế',
      layout: 'hero3',
      cards: [
        {
          badge: '01',
          title: 'CHUẨN HÓA\nCHUỖI GIÁ TRỊ',
          lines: ['VietGAP & GlobalGAP', 'Mã số vùng trồng', 'Truy xuất nguồn gốc'],
        },
        {
          badge: '02',
          title: 'XUẤT KHẨU\nCHÍNH NGẠCH',
          lines: ['Giao thương B2B', 'Trung Quốc, EU, Nhật', 'Chuẩn kiểm dịch GACC'],
        },
        {
          badge: '03',
          title: 'LIÊN KẾT\nHỆ SINH THÁI',
          lines: ['Nhà nước • Khoa học', 'Doanh nghiệp • Nông dân', 'Ngân hàng • Thị trường'],
        },
      ],
      footer: '~180+ DOANH NGHIỆP  •  COTABVN.COM  •  0917 879 944',
    },
    en: {
      width: 1536,
      height: 960,
      kicker: 'TROPICAL AGRICULTURE BUSINESS CLUB',
      title: 'CONNECT • ELEVATE • SUSTAINABLE VALUE',
      subtitle: 'Vietnam’s premier tropical fruit & agri-export B2B ecosystem',
      layout: 'hero3',
      cards: [
        {
          badge: '01',
          title: 'VALUE CHAIN\nSTANDARDS',
          lines: ['VietGAP & GlobalGAP', 'Growing area codes', 'Digital traceability'],
        },
        {
          badge: '02',
          title: 'OFFICIAL EXPORT\n& B2B TRADE',
          lines: ['Direct B2B matching', 'China, EU, US, Japan', 'Protocol compliance'],
        },
        {
          badge: '03',
          title: '7-PILLAR\nECOSYSTEM',
          lines: ['State • Scientists', 'Firms • Farmers', 'Banks • Media • Market'],
        },
      ],
      footer: '~180+ ENTERPRISES  •  COTABVN.COM  •  0917 879 944',
    },
    zh: {
      width: 1536,
      height: 960,
      kicker: '越南热带农业企业俱乐部 (COTAB)',
      title: '连接 • 赋能 • 可持续发展',
      subtitle: '打造高标准越南热带水果与农产品国际出口生态平台',
      layout: 'hero3',
      cards: [
        {
          badge: '01',
          title: '全产业链\n标准化升级',
          lines: ['VietGAP / GlobalGAP', '种植基地与包装编码', '全程数字化溯源'],
        },
        {
          badge: '02',
          title: '正规出口\n与 B2B 对接',
          lines: ['源头直供 B2B 撮合', '中国、欧美、日本市场', '检疫与关税合规'],
        },
        {
          badge: '03',
          title: '七方联动\n产业生态',
          lines: ['政府 • 科研 • 企业', '农户 • 金融 • 媒体', '全球渠道深度协同'],
        },
      ],
      footer: '180+ 标杆会员企业  •  COTABVN.COM  •  0917 879 944',
    },
  },
  products_matrix_panel: {
    vi: {
      width: 1536,
      height: 960,
      kicker: 'KHU 02 • NÔNG SẢN CHỦ LỰC XUẤT KHẨU',
      title: 'TRÁI CÂY NHIỆT ĐỚI & XUẤT KHẨU',
      layout: 'grid2x2',
      cards: [
        {
          badge: '01 • SẦU RIÊNG',
          title: 'Sầu riêng Ri6 & Monthong',
          lines: ['5 thùy múi • Cơm vàng nghệ', 'Tươi & cấp đông • TQ & ASEAN'],
        },
        {
          badge: '02 • THANH LONG',
          title: 'Thanh long Ruột đỏ & Trắng',
          lines: ['Đạt chuẩn chiếu xạ & xử lý nhiệt', 'Xuất khẩu TQ, EU, Mỹ, Úc'],
        },
        {
          badge: '03 • DỨA & CHUỐI',
          title: 'Dứa Queen & Chuối Cavendish',
          lines: ['Độ ngọt cao • Chuỗi lạnh khép kín', 'Cung ứng Nhật, Hàn & WinEco'],
        },
        {
          badge: '04 • CAM & BƯỞI',
          title: 'Bưởi Da xanh & Cam sành',
          lines: ['Vùng trồng VietGAP / GlobalGAP', 'Tiêu thụ tươi & chế biến sâu'],
        },
      ],
      footer: 'VIETGAP  •  GLOBALGAP  •  ORGANIC  •  NET ZERO',
    },
    en: {
      width: 1536,
      height: 960,
      kicker: 'ZONE 02 • FLAGSHIP AGRICULTURAL PRODUCTS',
      title: 'TROPICAL FRUITS & EXPORT PORTFOLIO',
      layout: 'grid2x2',
      cards: [
        {
          badge: '01 • DURIAN',
          title: 'Ri6 & Monthong Durian',
          lines: ['Golden creamy flesh • Export grade', 'Fresh & frozen • China & ASEAN'],
        },
        {
          badge: '02 • DRAGON FRUIT',
          title: 'Red & White Dragon Fruit',
          lines: ['Irradiation & hot-water certified', 'China, EU, US & Australia'],
        },
        {
          badge: '03 • PINEAPPLE & BANANA',
          title: 'Queen Pineapple & Cavendish',
          lines: ['High Brix sweetness • Cold chain', 'Japan, Korea & WinEco retail'],
        },
        {
          badge: '04 • CITRUS & POMELO',
          title: 'Green Pomelo & Sweet Orange',
          lines: ['VietGAP / GlobalGAP orchards', 'Fresh export & deep processing'],
        },
      ],
      footer: 'VIETGAP  •  GLOBALGAP  •  ORGANIC  •  NET ZERO AGRI',
    },
    zh: {
      width: 1536,
      height: 960,
      kicker: '展区 02 • 核心出口热带农产品',
      title: '越南核心热带水果出口矩阵',
      layout: 'grid2x2',
      cards: [
        {
          badge: '01 • 榴莲',
          title: '干尧 Ri6 与金枕榴莲',
          lines: ['果肉金黄软糯 • 出口级标准', '鲜果与液氮冷冻 • 中国与东盟'],
        },
        {
          badge: '02 • 火龙果',
          title: '红心与白心火龙果',
          lines: ['符合辐照与热处理检疫要求', '主力市场: 中国、欧盟、美国'],
        },
        {
          badge: '03 • 菠萝与香蕉',
          title: '皇后菠萝与卡文迪许香蕉',
          lines: ['高糖度脆甜 • 全程冷链保鲜', '直供日本、韩国及 WinEco'],
        },
        {
          badge: '04 • 柑橘与青柚',
          title: '越南青皮柚与甜橙',
          lines: ['VietGAP / GlobalGAP 认证果园', '鲜果出口与深加工原料直供'],
        },
      ],
      footer: 'VIETGAP  •  GLOBALGAP  •  有机认证  •  净零绿色农业',
    },
  },
  products_value_chain_panel: {
    vi: {
      width: 1536,
      height: 960,
      kicker: 'NĂNG LỰC & HỆ SINH THÁI COTAB',
      title: '4 TRỤ CỘT DỊCH VỤ & CHUỖI GIÁ TRỊ',
      layout: 'grid2x2',
      cards: [
        {
          badge: '01 • VÙNG TRỒNG',
          title: 'Công nghệ & Truy xuất QR',
          lines: ['Tưới thông minh & mã vùng trồng', 'Minh bạch từ nông trại đến cảng'],
        },
        {
          badge: '02 • CHẾ BIẾN',
          title: 'Chế biến sâu & Chuỗi lạnh',
          lines: ['Cấp đông IQF, sấy thăng hoa', 'Kéo dài thời gian bảo quản'],
        },
        {
          badge: '03 • PHÁP LÝ',
          title: 'Chứng nhận & Chuẩn quốc tế',
          lines: ['Mã GACC, kiểm dịch thực vật', 'VietGAP, GlobalGAP, HACCP, ISO'],
        },
        {
          badge: '04 • XUẤT KHẨU',
          title: 'Giao thương B2B & Toàn cầu',
          lines: ['Kết nối trực tiếp nhà mua hàng', 'Logistics lạnh & thông quan nhanh'],
        },
      ],
      footer: '1. VÙNG TRỒNG  →  2. CHẾ BIẾN  →  3. PHÁP LÝ  →  4. XUẤT KHẨU',
    },
    en: {
      width: 1536,
      height: 960,
      kicker: 'COTAB CAPABILITIES & ECOSYSTEM',
      title: '4 SERVICE PILLARS & VALUE CHAIN',
      layout: 'grid2x2',
      cards: [
        {
          badge: '01 • GROWING AREA',
          title: 'Agri-Tech & Traceability',
          lines: ['Smart irrigation & orchard coding', 'QR traceability from farm to port'],
        },
        {
          badge: '02 • PROCESSING',
          title: 'Deep Processing & Cold Chain',
          lines: ['IQF freezing, freeze-drying & packing', 'Extended shelf-life for export'],
        },
        {
          badge: '03 • COMPLIANCE',
          title: 'Legal & Standards Advisory',
          lines: ['GACC codes, phytosanitary & MRL', 'VietGAP, GlobalGAP, HACCP, ISO'],
        },
        {
          badge: '04 • EXPORT',
          title: 'B2B Trade & Global Channels',
          lines: ['Direct buyer matching & missions', 'Cross-border logistics & customs'],
        },
      ],
      footer: '1. FARMING  →  2. PROCESSING  →  3. COMPLIANCE  →  4. EXPORT',
    },
    zh: {
      width: 1536,
      height: 960,
      kicker: 'COTAB 综合服务能力',
      title: '四大服务支柱与全产业链体系',
      layout: 'grid2x2',
      cards: [
        {
          badge: '01 • 种植基地',
          title: '智慧农业与溯源编码',
          lines: ['标准化果园与种植区编码管理', '从农场到口岸全程二维码溯源'],
        },
        {
          badge: '02 • 精深加工',
          title: '冷链保鲜与深加工技术',
          lines: ['IQF 速冻、冻干与标准化包装', '延长货架期，满足远洋出口'],
        },
        {
          badge: '03 • 法规认证',
          title: '法律合规与国际标准',
          lines: ['中国海关 GACC 注册与植检合规', 'VietGAP、GlobalGAP、HACCP'],
        },
        {
          badge: '04 • 全球出口',
          title: 'B2B 商贸对接与国际渠道',
          lines: ['精准撮合海外买家与考察团', '跨境冷链物流与一站式通关'],
        },
      ],
      footer: '1. 种植基地  →  2. 精深加工  →  3. 合规认证  →  4. 全球出口',
    },
  },
  trade_corridors_panel: {
    vi: {
      width: 1536,
      height: 960,
      kicker: 'KHU 03 • XÚC TIẾN THƯƠNG MẠI B2B',
      title: 'SỰ KIỆN & HÀNH LANG XUẤT KHẨU',
      layout: 'corridors2',
      cards: [
        {
          badge: 'SỰ KIỆN TIÊU BIỂU',
          title: 'Kết nối B2B Quanh năm',
          lines: [
            '• Triển lãm Trái cây & Nông sản',
            '• Giao thương trực tiếp 1-1 B2B',
            '• Hội thảo Nghị định thư & GACC',
            '• Khảo sát vùng trồng & nhà đóng gói',
          ],
        },
        {
          badge: 'HÀNH LANG THỊ TRƯỜNG',
          title: 'Cửa ngõ Chính ngạch Toàn cầu',
          lines: [
            '• Trung Quốc chính ngạch (GACC)',
            '• Nhật Bản & Hàn Quốc chuẩn cao',
            '• Chuỗi bán lẻ EU, Mỹ & Toàn cầu',
            '• Hệ thống bán lẻ nội địa WinEco',
          ],
        },
      ],
      footer: 'GIAO THƯƠNG B2B TRỰC TIẾP  •  ~180+ DOANH NGHIỆP HỘI VIÊN',
    },
    en: {
      width: 1536,
      height: 960,
      kicker: 'ZONE 03 • B2B TRADE PROMOTION',
      title: 'EVENTS & EXPORT CORRIDORS',
      layout: 'corridors2',
      cards: [
        {
          badge: 'FLAGSHIP TRADE EVENTS',
          title: 'Year-Round B2B Matching',
          lines: [
            '• International Fruit & Agri Expos',
            '• Direct 1-on-1 Buyer Forums',
            '• Export Protocol & GACC Workshops',
            '• Orchard & Packinghouse Tours',
          ],
        },
        {
          badge: 'KEY MARKET CORRIDORS',
          title: 'Official Global Gateways',
          lines: [
            '• China Official Protocol (GACC)',
            '• Japan & Korea High-Tech Quality',
            '• EU, US & Global Retail Chains',
            '• Domestic Premium Retail (WinEco)',
          ],
        },
      ],
      footer: 'DIRECT B2B MATCHING  •  ~180+ VERIFIED EXPORTERS',
    },
    zh: {
      width: 1536,
      height: 960,
      kicker: '展区 03 • B2B 国际贸易促进',
      title: '重点商贸活动与全球出口走廊',
      layout: 'corridors2',
      cards: [
        {
          badge: '年度重点活动',
          title: '全年 B2B 精准商贸对接',
          lines: [
            '• 国际热带水果与农产品展会',
            '• 海外采购商一对一直采对接',
            '• 正规出口协议与 GACC 研讨会',
            '• 核心产区果园与包装厂考察',
          ],
        },
        {
          badge: '主力市场走廊',
          title: '多元化国际出口通道',
          lines: [
            '• 中国正规检疫通道 (GACC)',
            '• 日本与韩国高科技高标准市场',
            '• 欧盟、美国及全球连锁商超',
            '• 越南高端现代零售 (WinEco)',
          ],
        },
      ],
      footer: 'B2B 源头直采对接  •  180+ COTAB 认证出口企业',
    },
  },
  trade_members_panel: {
    vi: {
      width: 1152,
      height: 1536,
      kicker: 'MẠNG LƯỚI HỘI VIÊN & LIÊN HỆ',
      title: '11 HỘI VIÊN TIÊU BIỂU',
      layout: 'listPortrait',
      cards: [
        {
          badge: 'XUẤT KHẨU & ĐÓNG GÓI',
          title: 'DN Trái cây Chủ lực',
          lines: ['Đóng gói Sầu riêng, Thanh long, Bưởi', 'Đạt mã GACC & chuẩn GlobalGAP'],
        },
        {
          badge: 'CHẾ BIẾN & CÔNG NGHỆ',
          title: 'Đối tác Chuỗi lạnh & IQF',
          lines: ['Trái cây cấp đông, nước ép, sấy', 'Vật tư & nông nghiệp sinh học'],
        },
        {
          badge: 'LOGISTICS & TÀI CHÍNH',
          title: 'Hỗ trợ Thương mại Xuyên biên',
          lines: ['Vận tải container lạnh & hải quan', 'Tài chính thương mại & kiểm định'],
        },
        {
          badge: 'VĂN PHÒNG COTAB',
          title: 'Kết nối Hợp tác & Hội viên',
          lines: ['101 Nguyễn Minh Khai, TP.HCM', 'Hotline / Zalo: 0917 879 944'],
        },
      ],
      footer: 'COTABVN.COM  •  0917 879 944  •  HỖ TRỢ 24/7',
    },
    en: {
      width: 1152,
      height: 1536,
      kicker: 'FEATURED NETWORK & CONTACT',
      title: '11 KEY MEMBERS & OFFICE',
      layout: 'listPortrait',
      cards: [
        {
          badge: 'EXPORT & PACKING',
          title: 'Leading Fruit Exporters',
          lines: ['Durian, Dragon Fruit & Pomelo', 'Certified GACC & GlobalGAP'],
        },
        {
          badge: 'AGRI-TECH & COLD CHAIN',
          title: 'Processing Partners',
          lines: ['IQF Frozen Fruit & Freeze-Dried', 'Smart Fertilizer & Bio-Protection'],
        },
        {
          badge: 'LOGISTICS & FINANCE',
          title: 'Cross-Border Enablers',
          lines: ['Reefer Sea/Air Freight & Customs', 'Trade Finance & Quality Testing'],
        },
        {
          badge: 'COTAB HEADQUARTERS',
          title: 'Connect With Us',
          lines: ['101 Nguyen Minh Khai, HCMC', 'Hotline/Zalo: 0917 879 944'],
        },
      ],
      footer: 'COTABVN.COM  •  0917 879 944  •  B2B 24/7',
    },
    zh: {
      width: 1152,
      height: 1536,
      kicker: '标杆会员网络与联系我们',
      title: '11家标杆会员与联系方式',
      layout: 'listPortrait',
      cards: [
        {
          badge: '出口与包装中心',
          title: '头部热带水果出口企业',
          lines: ['榴莲、火龙果与青柚包装厂', '具备 GACC 与 GlobalGAP 资质'],
        },
        {
          badge: '深加工与农业科技',
          title: '加工与冷链生态伙伴',
          lines: ['IQF 速冻果肉、果汁与冻干', '智慧农资与绿色生物植保'],
        },
        {
          badge: '物流与供应链金融',
          title: '跨境贸易全程保障',
          lines: ['海运/空运冷链与快速清关', '供应链金融与权威检测认证'],
        },
        {
          badge: 'COTAB 总部办公室',
          title: '欢迎洽谈合作与入会',
          lines: ['越南胡志明市阮明开街 101 号', '热线 / Zalo: 0917 879 944'],
        },
      ],
      footer: 'COTABVN.COM  •  0917 879 944  •  24/7 商贸支持',
    },
  },
};

function drawPanelCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  card: PanelCardItem,
  isZh: boolean,
  layout: PanelSpec['layout']
) {
  // Matte soft sage-cream card (anti-glare, crisp high contrast)
  ctx.fillStyle = '#e5efe8';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 20);
  ctx.fill();
  ctx.strokeStyle = '#c9a227';
  ctx.lineWidth = 5;
  ctx.stroke();

  const pad = 26;
  let cursorY = y + 24;

  const badgeFontSize = layout === 'corridors2' || layout === 'listPortrait' ? (isZh ? 34 : 32) : (isZh ? 32 : 30);
  const titleFontSize = layout === 'hero3' ? (isZh ? 44 : 42) : (isZh ? 50 : 48);
  const bodyFontSize = layout === 'corridors2' ? (isZh ? 40 : 38) : layout === 'hero3' ? (isZh ? 36 : 34) : (isZh ? 39 : 37);
  const titleLineH = Math.round(titleFontSize * 1.18);
  const bodyLineH = Math.round(bodyFontSize * 1.38);

  if (card.badge) {
    const badgeH = 56;
    ctx.font = `800 ${badgeFontSize}px "Segoe UI", "Microsoft YaHei", system-ui, sans-serif`;
    const measured = ctx.measureText(card.badge).width;
    const badgeW = Math.min(w - pad * 2, Math.max(120, measured + 40));
    ctx.fillStyle = '#074223';
    ctx.beginPath();
    ctx.roundRect(x + pad, cursorY, badgeW, badgeH, 12);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(card.badge, x + pad + 20, cursorY + badgeH / 2 + 1, badgeW - 36);
    cursorY += badgeH + 20;
  }

  ctx.fillStyle = '#032917';
  ctx.font = `900 ${titleFontSize}px "Segoe UI", "Microsoft YaHei", system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const titleLines = card.title.split('\n');
  for (const tl of titleLines) {
    ctx.fillText(tl, x + pad, cursorY, w - pad * 2);
    cursorY += titleLineH;
  }
  cursorY += 14;

  ctx.fillStyle = '#0f172a';
  ctx.font = `700 ${bodyFontSize}px "Segoe UI", "Microsoft YaHei", system-ui, sans-serif`;
  for (const ln of card.lines) {
    ctx.fillText(ln, x + pad, cursorY, w - pad * 2);
    cursorY += bodyLineH;
  }
}

export function getCotabLocalizedPanelTexture(
  panelName: string,
  locale: CotabPanelLocale,
  flipY: boolean
): THREE.CanvasTexture | null {
  const specByLocale = PANEL_SPECS[panelName];
  if (!specByLocale) return null;
  const spec = specByLocale[locale];
  const cacheKey = `v3-big::${panelName}::${locale}::${flipY ? 1 : 0}`;
  const existing = panelTextureCache.get(cacheKey);
  if (existing) return existing;

  const { width: w, height: h } = spec;
  const isZh = locale === 'zh';
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Deep matte COTAB emerald gradient background
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#073b20');
  bg.addColorStop(0.55, '#0b4f2c');
  bg.addColorStop(1, '#06301a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Double gold exhibition frame
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, w - 36, h - 36);
  ctx.strokeStyle = 'rgba(253, 230, 138, 0.5)';
  ctx.lineWidth = 3;
  ctx.strokeRect(34, 34, w - 68, h - 68);

  // Kicker badge
  ctx.fillStyle = '#fde047';
  ctx.font = `800 ${isZh ? 36 : 34}px "Segoe UI", "Microsoft YaHei", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(spec.kicker, w / 2, 48, w - 100);

  // Main title
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${isZh ? 68 : 62}px "Segoe UI", "Microsoft YaHei", system-ui, sans-serif`;
  ctx.fillText(spec.title, w / 2, 96, w - 96);

  // Gold divider line
  ctx.fillStyle = '#d4af37';
  ctx.fillRect(w * 0.08, 178, w * 0.84, 5);

  let contentTop = 202;
  if (spec.subtitle) {
    ctx.fillStyle = '#d1fae5';
    ctx.font = `700 ${isZh ? 35 : 33}px "Segoe UI", "Microsoft YaHei", system-ui, sans-serif`;
    ctx.fillText(spec.subtitle, w / 2, 194, w - 100);
    contentTop = 248;
  }

  const padX = 52;
  const footerH = 92;
  const availW = w - padX * 2;
  const availH = h - contentTop - footerH - 22;

  if (spec.layout === 'grid2x2') {
    const gap = 24;
    const cw = (availW - gap) / 2;
    const ch = (availH - gap) / 2;
    spec.cards.forEach((c, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      drawPanelCard(ctx, padX + col * (cw + gap), contentTop + row * (ch + gap), cw, ch, c, isZh, spec.layout);
    });
  } else if (spec.layout === 'hero3') {
    const gap = 22;
    const cw = (availW - gap * 2) / 3;
    spec.cards.forEach((c, idx) => {
      drawPanelCard(ctx, padX + idx * (cw + gap), contentTop, cw, availH, c, isZh, spec.layout);
    });
  } else if (spec.layout === 'corridors2') {
    const gap = 26;
    const cw = (availW - gap) / 2;
    spec.cards.forEach((c, idx) => {
      drawPanelCard(ctx, padX + idx * (cw + gap), contentTop, cw, availH, c, isZh, spec.layout);
    });
  } else {
    const gap = 22;
    const ch = (availH - gap * (spec.cards.length - 1)) / spec.cards.length;
    spec.cards.forEach((c, idx) => {
      drawPanelCard(ctx, padX, contentTop + idx * (ch + gap), availW, ch, c, isZh, spec.layout);
    });
  }

  // Footer ribbon
  ctx.fillStyle = 'rgba(3, 26, 14, 0.95)';
  ctx.beginPath();
  ctx.roundRect(padX, h - footerH - 10, availW, 64, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.9)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#fde047';
  ctx.font = `800 ${isZh ? 36 : 34}px "Segoe UI", "Microsoft YaHei", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.footer, w / 2, h - footerH + 22, availW - 28);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = flipY;
  tex.anisotropy = 16;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.userData = { ...(tex.userData || {}), __isCotabLocalized: true };
  tex.needsUpdate = true;

  panelTextureCache.set(cacheKey, tex);
  return tex;
}
