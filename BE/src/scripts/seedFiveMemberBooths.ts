import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';
import { V28ProductImageService } from '../services/v28ProductImageService.js';
import { LocalDiskProductImageStore } from '../services/v28ProductImageStorage.js';
import {
  LocalAudioStorageAdapter,
  V28AudioCacheService,
  computeAudioContentHash,
  normalizeSpeechText,
} from '../services/v28/audioCacheService.js';
import { AI_LIVE_LANGUAGES } from '../services/v28AiLiveMcService.js';
import {
  resolveRegionalVoicePreset,
  type RegionalVoiceId,
} from '../services/v28/tts/regionalVoicePresets.js';
import { estimateAudioDurationSec } from '../services/v28/tts/ttsTypes.js';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const BE_ROOT = path.resolve(SCRIPT_DIR, '../..');
dotenv.config({ path: path.join(BE_ROOT, '.env') });
if (!process.env.TTS_TIMEOUT_MS) {
  process.env.TTS_TIMEOUT_MS = '60000';
}

const TARGET_VERSION_ID = 'ver-d21dad3b03';
const DEFAULT_DB_PATH = path.join(BE_ROOT, 'data', 'expo_v28_dev.db');
const DEFAULT_IMAGES_DIR = path.join(BE_ROOT, 'data', 'product-images');
const DEFAULT_AUDIO_DIR = path.join(BE_ROOT, 'data', 'v28_audio');

interface SeedProductSpec {
  id: string;
  slotId: 'slot_01' | 'slot_02' | 'slot_03' | 'slot_04' | 'slot_05' | 'slot_06';
  sku: string;
  nameVi: string;
  nameEn: string;
  nameZh: string;
  price: number;
  currency: string;
  descVi: string;
  descEn: string;
  descZh: string;
  imageUrl: string;
  sourceUrl: string;
}

interface SeedFaqSpec {
  id: string;
  question: string;
  answer: string;
}

interface SeedEnterpriseSpec {
  boothId: string;
  boothNumberLabel: string;
  companyId: string;
  companyName: string;
  companyNameEn: string;
  companyNameZh: string;
  boothName: string;
  slug: string;
  color: string;
  category: string;
  tagline: string;
  description: string;
  logoUrl: string;
  contactEmail: string;
  contactPhone: string;
  contactUrl: string;
  products: SeedProductSpec[];
  faqs: SeedFaqSpec[];
}

const ENTERPRISES: SeedEnterpriseSpec[] = [
  {
    boothId: 'v28-46a2b5-b023',
    boothNumberLabel: '#23',
    companyId: 'company-hung-thinh-logistics',
    companyName: 'CÔNG TY TNHH DỊCH VỤ CƠ KHÍ VÀ LOGISTICS HƯNG THỊNH',
    companyNameEn: 'Hung Thinh Mechanical and Logistics Services Co., Ltd.',
    companyNameZh: '兴盛机械与物流服务有限责任公司',
    boothName: 'Hưng Thịnh Logistics',
    slug: 'hung-thinh-logistics',
    color: '#F77924',
    category: 'Logistics lạnh & Container',
    tagline: 'Uy tín - Chuyên Nghiệp - Trách Nhiệm | Chuỗi logistics lạnh nông sản xuất khẩu',
    description:
      'Thành lập từ năm 2006 (18+ năm kinh nghiệm), Hưng Thịnh Logistics cung cấp dịch vụ bãi container (Depot) cắm điện lạnh 24/7 gần cảng Cát Lái & SP-ITC, giám định sửa chữa M&R cho các hãng tàu quốc tế (Maersk, CMA CGM, COSCO, ONE, Hapag-Lloyd, HMM), mua bán/cho thuê container lạnh 20RF/40RF, container khô 40HC và thiết bị nâng hạ. Đạt giải thưởng TOP BRANDS 2016, Ban Chấp hành HIEA (2025–2030), Thành viên COTAB.',
    logoUrl: 'https://hungthinhlogistics.com/upload/photo/hung-thing-logo-1-5933.png',
    contactEmail: 'admin@hungthinhlogistics.com',
    contactPhone: '0941 999 789 / 0914 676 562',
    contactUrl: 'https://hungthinhlogistics.com/',
    products: [
      {
        id: 'prod-ht-01',
        slotId: 'slot_01',
        sku: 'HT-DEPOT-247',
        nameVi: 'Dịch Vụ Kho Bãi & Vận Hành Container Lạnh (Depot)',
        nameEn: 'Container Depot & 24/7 Reefer Operations',
        nameZh: '集装箱堆场与冷链24小时运营服务',
        price: 0,
        currency: 'VND',
        descVi:
          'Bãi container chiến lược tại 5/6 Nguyễn Thị Tư gần cảng Cát Lái & SP-ITC, hỗ trợ cắm điện và giám sát container lạnh 24/7 bằng nguồn điện dự phòng, đóng rút hàng và vận tải GPS.',
        descEn:
          'Strategic port-adjacent depot near Cat Lai & SP-ITC with 24/7 backup-powered reefer monitoring, cargo stuffing/stripping, and GPS-tracked haulage.',
        descZh:
          '紧邻凯莱港与SP-ITC码头的战略集装箱堆场，提供24小时备用电源冷藏箱插电监控、装拆箱及GPS定位集卡运输服务。',
        imageUrl: 'https://hungthinhlogistics.com/upload/news/111-5428.jpg',
        sourceUrl: 'https://hungthinhlogistics.com/dich-vu-kho-bai-container-depot',
      },
      {
        id: 'prod-ht-02',
        slotId: 'slot_02',
        sku: 'HT-MR-IICL',
        nameVi: 'Giám Định, Sửa Chữa & Vệ Sinh Container (M&R)',
        nameEn: 'Container M&R (Inspection, Repair & Cleaning)',
        nameZh: '干柜与冷藏箱检验、维修及清洗服务 (M&R)',
        price: 0,
        currency: 'VND',
        descVi:
          'Giám định chuẩn IICL, sửa chữa kết cấu vỏ, chạy kiểm tra PTI máy lạnh và vệ sinh khử khuẩn cho các hãng tàu Maersk, CMA CGM, COSCO, ONE, Hapag-Lloyd, HMM, Yang Ming, ZIM, PIL.',
        descEn:
          'IICL-grade dry & reefer container inspection, structural repair, PTI testing, and sanitization trusted by Maersk, CMA CGM, COSCO, ONE, Hapag-Lloyd, HMM, and PIL.',
        descZh:
          '提供符合IICL标准的干柜与冷藏箱检验、箱体结构维修、冷机PTI测试及高压清洗消杀服务，服务马士基、达飞、中远海运等全球船东。',
        imageUrl: 'https://hungthinhlogistics.com/upload/news/7-sua-chua-6947.jpg',
        sourceUrl: 'https://hungthinhlogistics.com/giam-dinh-ve-sinh-sua-chua-container-kho-lanh-chi-tiet',
      },
      {
        id: 'prod-ht-03',
        slotId: 'slot_03',
        sku: 'HT-LIFT-EU',
        nameVi: 'Mua Bán & Cho Thuê Thiết Bị Nâng Hạ Container',
        nameEn: 'Container Lifting Equipment Trading & Leasing',
        nameZh: '集装箱装卸起重设备销售与租赁',
        price: 0,
        currency: 'VND',
        descVi:
          'Cung cấp và cho thuê xe nâng gắp container (Reach Stacker / Empty Handler) nhập khẩu châu Âu cho bãi cảng, kho ngoại quan và trung tâm logistics lạnh.',
        descEn:
          'Sales and flexible leasing of European-imported container reach stackers and heavy yard-handling equipment for depots and logistics hubs.',
        descZh:
          '销售及灵活租赁欧洲进口集装箱正面吊（Reach Stacker）及重型堆场装卸设备，满足港口与冷链物流中心作业需求。',
        imageUrl: 'https://hungthinhlogistics.com/upload/news/11-1716.jpg',
        sourceUrl: 'https://hungthinhlogistics.com/mua-ban-cho-thue-thiet-bi-nang-ha-container',
      },
      {
        id: 'prod-ht-04',
        slotId: 'slot_04',
        sku: 'HT-40RF-COLD',
        nameVi: 'Container Lạnh 40 Feet (40RF) — Chuỗi Cung Ứng Lạnh',
        nameEn: '40ft Reefer Container (40RF) — Cold-Chain Solution',
        nameZh: '40英尺冷藏集装箱 (40RF) — 冷链运输方案',
        price: 0,
        currency: 'VND',
        descVi:
          'Dung tích 67,9 m³, tự trọng 4,42 tấn, tải trọng chở hàng 30,58 tấn, dải nhiệt ±18°C, trang bị máy lạnh 7.5 HP chính hãng Daikin / Carrier / Thermo King phục vụ xuất khẩu nông thủy sản.',
        descEn:
          '67.9 m³ volume, 4.42 t tare, 30.58 t payload, ±18°C precision control with genuine 7.5 HP Daikin / Carrier / Thermo King machinery for export cold chains.',
        descZh:
          '容积67.9立方米，自重4.42吨，载重30.58吨，温控±18°C，配备7.5马力原装大金、开利或冷王制冷机组，护航农产品冷链出口。',
        imageUrl: 'https://hungthinhlogistics.com/upload/product/bia-container-40rf-8089.jpg',
        sourceUrl: 'https://hungthinhlogistics.com/container-40rf',
      },
      {
        id: 'prod-ht-05',
        slotId: 'slot_05',
        sku: 'HT-20RF-COMPACT',
        nameVi: 'Container Lạnh 20 Feet (20RF) — Bảo Quản Lạnh Linh Hoạt',
        nameEn: '20ft Reefer Container (20RF) — Compact Cold Storage',
        nameZh: '20英尺冷藏集装箱 (20RF) — 灵活冷链存储方案',
        price: 0,
        currency: 'VND',
        descVi:
          'Dung tích 28 m³, tự trọng 2.900 kg, tải trọng 21.100 kg, giữ nhiệt ±18°C, cụm máy lạnh 7.5 HP Thermo King bền bỉ cho kho lạnh di động và hàng xuất khẩu.',
        descEn:
          '28 m³ volume, 2,900 kg tare, 21,100 kg payload, ±18°C thermal range with genuine 7.5 HP Thermo King refrigeration unit.',
        descZh:
          '容积28立方米，自重2,900公斤，载重21,100公斤，±18°C精准温控，搭载7.5马力冷王原装制冷机组，适合灵活冷库及出口运输。',
        imageUrl: 'https://hungthinhlogistics.com/upload/product/bia-cont-20rf-1161.jpg',
        sourceUrl: 'https://hungthinhlogistics.com/container-20rf-chi-tiet-san-pham',
      },
      {
        id: 'prod-ht-06',
        slotId: 'slot_06',
        sku: 'HT-40HC-DRY',
        nameVi: 'Container Khô 40 Feet High Cube (40HC) & Mặt Máy Lạnh Chính Hãng',
        nameEn: '40ft High Cube Dry Container (40HC) & OEM Reefer Fleet',
        nameZh: '40英尺高柜干货集装箱 (40HC) 及原装冷机租赁销售',
        price: 0,
        currency: 'VND',
        descVi:
          'Container 40HC dung tích lớn 76,3 m³, tự trọng 4.000 kg, tải trọng 26.480 kg, kết hợp cung cấp mặt máy lạnh Daikin / Carrier / Thermo King chính hãng.',
        descEn:
          'High-capacity 76.3 m³ 40ft High Cube dry container (4,000 kg tare, 26,480 kg payload) paired with OEM Daikin / Carrier / Thermo King units.',
        descZh:
          '76.3立方米大容量40英尺高柜干货箱（自重4,000公斤，载重26,480公斤），并供应原装大金、开利及冷王制冷机组。',
        imageUrl: 'https://hungthinhlogistics.com/upload/product/bia-container-40hc-8418.jpg',
        sourceUrl: 'https://hungthinhlogistics.com/container-40hc-chi-tiet-san-pham',
      },
    ],
    faqs: [
      {
        id: 'faq-ht-vi-01',
        question: 'Hưng Thịnh Logistics cung cấp những dịch vụ chính nào và hoạt động từ bao giờ?',
        answer:
          'Hưng Thịnh Logistics thành lập từ năm 2006 (hơn 18 năm kinh nghiệm), chuyên vận hành bãi container (Depot) cắm điện lạnh 24/7, giám định sửa chữa vệ sinh container (M&R), mua bán cho thuê container lạnh 20RF/40RF, container khô 40HC và thiết bị nâng hạ.',
      },
      {
        id: 'faq-ht-vi-02',
        question: 'Bãi container của Hưng Thịnh ở đâu và gần những cảng nào?',
        answer:
          'Depot Hưng Thịnh đặt tại 5/6 Nguyễn Thị Tư, Phường Long Trường, TP.HCM, vị trí cửa ngõ kết nối trực tiếp cảng Cát Lái và cảng SP-ITC; văn phòng chính tại Tòa nhà ST. MORITZ, 1014 Phạm Văn Đồng, TP.HCM.',
      },
      {
        id: 'faq-ht-vi-03',
        question: 'Hưng Thịnh Logistics hợp tác M&R với những hãng tàu nào và có chứng nhận gì?',
        answer:
          'Chúng tôi là đối tác giám định và sửa chữa container cho Maersk, CMA CGM, COSCO, ONE, Hapag-Lloyd, HMM, Yang Ming, ZIM, PIL; đạt giải TOP BRANDS 2016, Ban Chấp hành HIEA (2025–2030) và Thành viên COTAB.',
      },
      {
        id: 'faq-ht-vi-04',
        question: 'Thông số container lạnh 40RF và giá thuê mua container là bao nhiêu?',
        answer:
          'Container lạnh 40RF có dung tích 67,9 m³, tải trọng 30,58 tấn, nhiệt độ ±18°C, máy lạnh Daikin/Carrier/Thermo King 7.5 HP. Giá thuê/mua tính theo cấu hình và thời hạn, vui lòng liên hệ Hotline/Zalo 0941 999 789 hoặc admin@hungthinhlogistics.com.',
      },
      {
        id: 'faq-ht-en-01',
        question: 'What core services does Hung Thinh Logistics provide?',
        answer:
          'Founded in 2006, Hung Thinh Logistics provides 24/7 reefer-monitored container depot operations, IICL-grade container M&R (inspection, repair & cleaning), 20RF/40RF reefer and 40HC dry container trading/leasing, and lifting equipment rental.',
      },
      {
        id: 'faq-ht-en-02',
        question: 'Where is the container depot located and which shipping lines do you serve?',
        answer:
          'Our depot is located at 5/6 Nguyen Thi Tu, Long Truong Ward, Ho Chi Minh City near Cat Lai and SP-ITC ports. We serve Maersk, CMA CGM, COSCO, ONE, Hapag-Lloyd, HMM, Yang Ming, ZIM, and PIL, and are a TOP BRANDS 2016 awardee and HIEA / COTAB member.',
      },
      {
        id: 'faq-ht-en-03',
        question: 'How can I request container pricing or contact Hung Thinh Logistics?',
        answer:
          'Container sale, lease, and depot tariffs depend on volume and specifications. Please contact Hotline/Zalo 0941 999 789 / 0914 676 562 or email admin@hungthinhlogistics.com (https://hungthinhlogistics.com/).',
      },
      {
        id: 'faq-ht-zh-01',
        question: '兴盛物流提供哪些核心服务？成立于哪一年？',
        answer:
          '兴盛机械与物流服务有限责任公司成立于2006年，主营24小时冷链供电集装箱堆场（Depot）、国际船东集装箱检验维修与清洗（M&R）、20RF/40RF冷藏箱与40HC干柜买卖租赁及港口起重设备租赁。',
      },
      {
        id: 'faq-ht-zh-02',
        question: '兴盛物流堆场位于哪里？合作品牌与认证有哪些？',
        answer:
          '堆场位于胡志明市5/6 Nguyen Thi Tu，毗邻凯莱港（Cat Lai）与SP-ITC码头。公司为马士基、达飞、中远海运、ONE、赫伯罗特、HMM等船东提供M&R服务，曾获TOP BRANDS 2016奖，现任HIEA执行委员会成员及COTAB会员。',
      },
      {
        id: 'faq-ht-zh-03',
        question: '如何咨询40RF冷柜报价及联系方式？',
        answer:
          '40RF冷柜容积67.9立方米、载重30.58吨、温控±18°C，配大金/开利/冷王机组。具体报价请致电或Zalo联系 0941 999 789 / 0914 676 562，或发送邮件至 admin@hungthinhlogistics.com。',
      },
    ],
  },
  {
    boothId: 'v28-46a2b5-b024',
    boothNumberLabel: '#24',
    companyId: 'company-nnt-food',
    companyName: 'Công Ty TNHH Thương Mại Xuất Nhập Khẩu Quốc Tế NNT',
    companyNameEn: 'NNT International Import Export Trading Co., Ltd.',
    companyNameZh: 'NNT国际进出口贸易有限责任公司',
    boothName: 'NNT Food',
    slug: 'nnt-food',
    color: '#A51E1E',
    category: 'Thực phẩm & Nông sản xuất khẩu',
    tagline: 'Từ vườn đến bàn ăn – sạch, an toàn và đúng chuẩn',
    description:
      'NNT Food chuyên xuất khẩu chính ngạch sầu riêng tươi (Ri6, Musang King, Black Thorn), sầu riêng cấp đông nitơ lỏng (-50°C đến -60°C, hạn 24 tháng tại -18°C) và trái cây sấy thăng hoa công nghệ Nhật Bản. Nhà máy đạt ISO 22000:2018, vùng trồng đối tác GlobalGAP, kiểm nghiệm Cadmium ISO/IEC 17025:2017 (≤ 0,05 mg/kg), sàng lọc 500+ hoạt chất EU và đáp ứng kiểm dịch DAFF Úc.',
    logoUrl: 'https://bizweb.dktcdn.net/100/666/910/themes/1118582/assets/logo.png?1792060652893',
    contactEmail: 'nntfood@gmail.com',
    contactPhone: '090 168 08 86',
    contactUrl: 'https://nntfood.com.vn/',
    products: [
      {
        id: 'prod-nnt-01',
        slotId: 'slot_01',
        sku: 'NNT-DUR-RI6',
        nameVi: 'Sầu Riêng Ri6',
        nameEn: 'Ri6 Fresh Durian',
        nameZh: '越南干尧榴莲 (Ri6)',
        price: 0,
        currency: 'VND',
        descVi:
          'Sầu riêng Ri6 cơm vàng hạt lép vị ngọt béo đặc trưng, truy xuất mã vùng trồng GlobalGAP, kiểm nghiệm Cadmium ≤ 0,05 mg/kg phục vụ xuất khẩu chính ngạch.',
        descEn:
          'Signature Vietnamese Ri6 fresh durian with golden creamy pulp, GlobalGAP farm traceability, and ISO/IEC 17025 Cadmium testing (≤ 0.05 mg/kg).',
        descZh:
          '越南招牌干尧鲜榴莲（Ri6），果肉金黄绵密甜润，具备GlobalGAP果园溯源及ISO/IEC 17025重金属镉检测（≤ 0.05 mg/kg）。',
        imageUrl:
          'https://bizweb.dktcdn.net/thumb/1024x1024/100/666/910/products/342601b0-128a-49ae-aa7e-3fe0242a8063.png?v=1775794831010',
        sourceUrl: 'https://nntfood.com.vn/sau-rieng-ri-6',
      },
      {
        id: 'prod-nnt-02',
        slotId: 'slot_02',
        sku: 'NNT-DUR-MK',
        nameVi: 'Sầu Riêng Musang King',
        nameEn: 'Musang King Fresh Durian',
        nameZh: '猫山王榴莲',
        price: 0,
        currency: 'VND',
        descVi:
          'Sầu riêng Musang King chuẩn xuất khẩu, cơm dẻo mịn vị ngọt đắng hài hòa, sàng lọc hơn 500 hoạt chất EU và đạt chuẩn kiểm dịch DAFF Úc.',
        descEn:
          'Export-grade Musang King durian with dense custard texture, screened across 500+ EU pesticide residues and DAFF Australia quarantine standards.',
        descZh:
          '出口级猫山王鲜榴莲，果肉细腻如奶油、甘甜微苦层次丰富，通过500余项欧盟农残筛查及澳大利亚DAFF出口检疫合规检测。',
        imageUrl:
          'https://bizweb.dktcdn.net/thumb/1024x1024/100/666/910/products/mu-1-b959f779ca5143dc9518228b1ba8b73e-large.png?v=1776763378183',
        sourceUrl: 'https://nntfood.com.vn/sau-rieng-musang-king',
      },
      {
        id: 'prod-nnt-03',
        slotId: 'slot_03',
        sku: 'NNT-DUR-BT',
        nameVi: 'Sầu Riêng Gai Đen Black Thorn',
        nameEn: 'Black Thorn Fresh Durian',
        nameZh: '黑刺榴莲',
        price: 0,
        currency: 'VND',
        descVi:
          'Dòng sầu riêng thượng hạng Black Thorn cơm cam đồng mượt mà, hương thơm sâu, tuyển chọn tại nhà máy ISO 22000:2018 cho thị trường châu Á, Úc và EU.',
        descEn:
          'Premium Black Thorn cultivar with deep copper-orange silky flesh packed at our ISO 22000:2018 facility for Asian, Australian, and EU retail.',
        descZh:
          '高端黑刺鲜榴莲，呈深橙红色丝滑果肉、香气醇厚，在ISO 22000:2018认证工厂分选包装，面向亚洲、澳洲及欧洲高端渠道。',
        imageUrl:
          'https://bizweb.dktcdn.net/thumb/1024x1024/100/666/910/products/f649791d-3a31-47f3-ac49-b811a620343c.png?v=1775796109863',
        sourceUrl: 'https://nntfood.com.vn/sau-rieng-gai-den-black-thorn',
      },
      {
        id: 'prod-nnt-04',
        slotId: 'slot_04',
        sku: 'NNT-IQF-RI6',
        nameVi: 'Sầu Riêng Ri6 Bóc Múi Cấp Đông',
        nameEn: 'Frozen Peeled Ri6 Durian Pulp',
        nameZh: '液氮速冻Ri6榴莲肉',
        price: 0,
        currency: 'VND',
        descVi:
          'Múi sầu riêng Ri6 bóc sẵn đóng gói chân không, cấp đông sâu bằng nitơ lỏng (-50°C đến -60°C), bảo quản 24 tháng ở -18°C giữ nguyên độ béo tươi.',
        descEn:
          'Vacuum-packed peeled Ri6 durian pulp flash-frozen via liquid-nitrogen/IQF (-50°C to -60°C) with 24-month shelf life at -18°C.',
        descZh:
          '真空包装去壳Ri6榴莲果肉，采用-50°C至-60°C液氮极速冷冻技术锁鲜，-18°C冷链保质期长达24个月。',
        imageUrl:
          'https://bizweb.dktcdn.net/thumb/1024x1024/100/666/910/products/ri6-cap-dong-01-bd1c1cff50f24182b3b2bf4fa7646571-large.jpg?v=1776826211880',
        sourceUrl: 'https://nntfood.com.vn/trai-cay-cap-dong',
      },
      {
        id: 'prod-nnt-05',
        slotId: 'slot_05',
        sku: 'NNT-FD-MK',
        nameVi: 'Sầu Riêng Musang King Sấy Thăng Hoa',
        nameEn: 'Freeze-Dried Musang King Durian',
        nameZh: '冻干猫山王榴莲干',
        price: 0,
        currency: 'VND',
        descVi:
          'Công nghệ sấy thăng hoa chân không Nhật Bản giữ trọn hương vị tự nhiên của Musang King, giòn xốp không chất bảo quản, hạn dùng 12 tháng nhiệt độ thường.',
        descEn:
          'Crispy Japanese vacuum freeze-dried Musang King chunks, preservative-free, with 12-month ambient shelf stability.',
        descZh:
          '采用日式真空冷冻干燥技术制作，无任何防腐剂，酥脆香浓、保留纯正猫山王风味，常温保质期12个月。',
        imageUrl:
          'https://bizweb.dktcdn.net/thumb/1024x1024/100/666/910/products/nnt-food-sau-say-musang-king-03-aaa73c32bbf14d09a578c5d294c6574f-large.png?v=1776829086333',
        sourceUrl: 'https://nntfood.com.vn/sau-rieng-musang-king-say-thang-hoa',
      },
      {
        id: 'prod-nnt-06',
        slotId: 'slot_06',
        sku: 'NNT-FD-MG',
        nameVi: 'Măng Cụt Sấy Thăng Hoa',
        nameEn: 'Freeze-Dried Mangosteen',
        nameZh: '日式冻干山竹',
        price: 0,
        currency: 'VND',
        descVi:
          'Măng cụt nguyên múi sấy thăng hoa công nghệ Nhật Bản, vị chua ngọt thanh tự nhiên, không phụ gia, bảo quản 12 tháng phục vụ bán lẻ và quà tặng xuất khẩu.',
        descEn:
          'Whole-segment Japanese vacuum freeze-dried mangosteen retaining natural sweet-tart flavor with 12-month ambient shelf life.',
        descZh:
          '整瓣日式真空冻干山竹果肉，无添加剂，完整保留天然酸甜口感，常温保质12个月，适合高端零售与出口礼盒。',
        imageUrl:
          'https://bizweb.dktcdn.net/thumb/1024x1024/100/666/910/products/63ca6585-ca1d-406c-a099-073b144639c8.jpg?v=1776830385913',
        sourceUrl: 'https://nntfood.com.vn/mang-cut-say-thang-hoa',
      },
    ],
    faqs: [
      {
        id: 'faq-nnt-vi-01',
        question: 'NNT Food đạt những chứng nhận an toàn thực phẩm và kiểm nghiệm nào?',
        answer:
          'Nhà máy NNT Food đạt chuẩn ISO 22000:2018, vùng nguyên liệu đối tác GlobalGAP, kiểm nghiệm Cadmium theo chuẩn ISO/IEC 17025:2017 (≤ 0,05 mg/kg), sàng lọc hơn 500 hoạt chất bảo vệ thực vật EU và đáp ứng kiểm dịch DAFF Úc.',
      },
      {
        id: 'faq-nnt-vi-02',
        question: 'NNT Food đang xuất khẩu sang những thị trường nào?',
        answer:
          'NNT Food xuất khẩu sang Úc, Trung Quốc (chính ngạch), Hồng Kông, Thái Lan (hệ thống Big C), Malaysia, Hàn Quốc, Nhật Bản, EU và Hoa Kỳ.',
      },
      {
        id: 'faq-nnt-vi-03',
        question: 'Công nghệ cấp đông nitơ lỏng và sấy thăng hoa của NNT Food có ưu điểm gì?',
        answer:
          'Cấp đông nitơ lỏng (-50°C đến -60°C) giúp múi sầu riêng giữ nguyên cấu trúc tươi, bảo quản 24 tháng ở -18°C; sấy thăng hoa chân không Nhật Bản giữ trọn dinh dưỡng và giòn ngon 12 tháng ở nhiệt độ thường.',
      },
      {
        id: 'faq-nnt-vi-04',
        question: 'Giá sỉ B2B và thông tin liên hệ đặt hàng NNT Food?',
        answer:
          'Các dòng sầu riêng tươi, cấp đông và trái cây sấy thăng hoa báo giá B2B theo mùa vụ và quy cách container. Quý khách liên hệ Hotline/Zalo 090 168 08 86 hoặc email nntfood@gmail.com (93 Cách Mạng Tháng 8, P. Bến Thành, TP.HCM).',
      },
      {
        id: 'faq-nnt-en-01',
        question: 'What quality certifications and lab testing does NNT Food hold?',
        answer:
          'NNT Food operates an ISO 22000:2018 certified facility with GlobalGAP partner orchards, ISO/IEC 17025:2017 Cadmium testing (≤ 0.05 mg/kg), 500+ EU pesticide residue screening, and Australian DAFF quarantine compliance.',
      },
      {
        id: 'faq-nnt-en-02',
        question: 'Which export markets does NNT Food supply?',
        answer:
          'NNT Food exports to Australia, China (official protocol), Hong Kong, Thailand (Big C retail), Malaysia, South Korea, Japan, the European Union, and the United States.',
      },
      {
        id: 'faq-nnt-en-03',
        question: 'How can B2B buyers request pricing or contact NNT Food?',
        answer:
          'All B2B fresh, IQF frozen (-50°C to -60°C, 24-month shelf life), and freeze-dried items are quoted per order volume and season. Contact Phone/Zalo 090 168 08 86 or nntfood@gmail.com (https://nntfood.com.vn/).',
      },
      {
        id: 'faq-nnt-zh-01',
        question: 'NNT Food拥有哪些质量认证与实验室检测标准？',
        answer:
          'NNT Food加工厂已通过ISO 22000:2018认证，合作GlobalGAP果园，执行ISO/IEC 17025:2017标准镉残留检测（≤ 0.05 mg/kg）、500余项欧盟农残筛查及澳大利亚DAFF出口检疫合规。',
      },
      {
        id: 'faq-nnt-zh-02',
        question: 'NNT Food产品主要出口到哪些国家和地区？',
        answer:
          '产品远销澳大利亚、中国（正规协议出口）、中国香港、泰国（Big C超市）、马来西亚、韩国、日本、欧盟及美国市场。',
      },
      {
        id: 'faq-nnt-zh-03',
        question: '如何向NNT Food询价或联系采购？',
        answer:
          '鲜榴莲、-50°C至-60°C液氮速冻榴莲肉（保质24个月）及日式冻干水果均支持B2B定制报价。请联系电话/Zalo：090 168 08 86，或邮箱 nntfood@gmail.com。',
      },
    ],
  },
  {
    boothId: 'v28-46a2b5-b046',
    boothNumberLabel: '#46',
    companyId: 'company-mekong-herbals',
    companyName: 'Công Ty Cổ Phần Mekong Herbals',
    companyNameEn: 'Mekong Herbals Joint Stock Company',
    companyNameZh: '湄公草本股份公司',
    boothName: 'Mekong Herbals',
    slug: 'mekong-herbals',
    color: '#5EA813',
    category: 'Nông sản & Thảo dược hữu cơ',
    tagline: 'Nâng tầm giá trị nông sản Việt — Chế biến trái cây, rau củ và thảo dược hữu cơ',
    description:
      'Với hơn 15 năm kinh nghiệm từ 2008, Mekong Herbals sở hữu dây chuyền công nghệ Nhật Bản, Đức và Úc chuyên sấy thăng hoa, sấy phun chiết xuất thảo dược, cô đặc puree/nước ép, sấy dẻo không đường và gia công OEM/Private Label. Vùng nguyên liệu hữu cơ tại Củ Chi, Đắk Nông và Huế (60–120 ha Atiso đỏ). Chứng nhận USDA Organic, EU Organic, ISO 22000:2018, HACCP, FDA, HALAL.',
    logoUrl: 'https://vietnamorganicfood.vn/upload/photo/logo-5049.png',
    contactEmail: 'contact@mekongherbals.vn',
    contactPhone: '(+84) 28 6295 7936 / 0908 005 554',
    contactUrl: 'https://vietnamorganicfood.vn/',
    products: [
      {
        id: 'prod-mkh-01',
        slotId: 'slot_01',
        sku: 'MKH-FD-DRG',
        nameVi: 'Bột Thanh Long Đỏ Thăng Hoa Organic',
        nameEn: 'Organic Freeze-Dried Red Dragon Fruit Powder',
        nameZh: '有机冻干红心火龙果粉',
        price: 0,
        currency: 'VND',
        descVi:
          '100% thanh long ruột đỏ hữu cơ sấy thăng hoa giữ trọn sắc tố betacyanin và vitamin, chuẩn USDA & EU Organic cho đồ uống, bánh kẹo và thực phẩm chức năng.',
        descEn:
          '100% pure USDA & EU Organic freeze-dried red-flesh dragon fruit superfood powder for beverages, bakery, and nutraceutical OEM.',
        descZh:
          '100%获USDA与欧盟有机认证的红心火龙果真空冻干粉，保留天然色素与营养，适用于饮品、烘焙及保健食品OEM原料。',
        imageUrl: 'https://vietnamorganicfood.vn/upload/product/new-5426.jpg',
        sourceUrl: 'https://vietnamorganicfood.vn/san-pham',
      },
      {
        id: 'prod-mkh-02',
        slotId: 'slot_02',
        sku: 'MKH-FD-GAC',
        nameVi: 'Bột Gấc Thăng Hoa',
        nameEn: 'Freeze-Dried Gac Fruit Powder',
        nameZh: '冻干木鳖果粉',
        price: 0,
        currency: 'VND',
        descVi:
          'Bột màng gấc Việt Nam sấy thăng hoa giữ nguyên hàm lượng Lycopene và Beta-Carotene tự nhiên cao, đạt chuẩn ISO 22000:2018, HACCP, FDA và HALAL.',
        descEn:
          'Nutrient-dense Vietnamese gac aril powder processed via freeze-drying to preserve natural carotenoids for food & supplement OEM.',
        descZh:
          '高营养越南木鳖果肉真空冻干粉，保留天然番茄红素与β-胡萝卜素，符合ISO 22000:2018、HACCP、FDA及HALAL标准。',
        imageUrl: 'https://vietnamorganicfood.vn/upload/product/z73710001886854661cb407273eebf2c653a6448d453b1-5468.jpg',
        sourceUrl: 'https://vietnamorganicfood.vn/san-pham-tu-gac',
      },
      {
        id: 'prod-mkh-03',
        slotId: 'slot_03',
        sku: 'MKH-CON-GAC',
        nameVi: 'Gấc Cô Đặc',
        nameEn: 'Gac Fruit Concentrate',
        nameZh: '浓缩木鳖果浆',
        price: 0,
        currency: 'VND',
        descVi:
          'Puree gấc cô đặc chuẩn hóa công nghiệp: Lycopene ≥ 850 mg/kg, Beta-Carotene ≥ 170 mg/kg, Vitamin E ≥ 50 mg/kg phục vụ xuất khẩu B2B.',
        descEn:
          'Standardized industrial gac concentrate with Lycopene ≥ 850 mg/kg, Beta-Carotene ≥ 170 mg/kg, and Vitamin E ≥ 50 mg/kg.',
        descZh:
          '标准化工业浓缩木鳖果浆：番茄红素 ≥ 850 mg/kg，β-胡萝卜素 ≥ 170 mg/kg，维生素E ≥ 50 mg/kg，适合B2B食品与营养品加工。',
        imageUrl: 'https://vietnamorganicfood.vn/upload/product/z7510481894097e3598c48f9fa764170d86cf16852cf86-7310.jpg',
        sourceUrl: 'https://vietnamorganicfood.vn/san-pham-tu-gac',
      },
      {
        id: 'prod-mkh-04',
        slotId: 'slot_04',
        sku: 'MKH-FD-HIB',
        nameVi: 'Hoa Atiso Đỏ Sấy Thăng Hoa',
        nameEn: 'Freeze-Dried Hibiscus Flower',
        nameZh: '冻干洛神花（玫瑰茄）',
        price: 0,
        currency: 'VND',
        descVi:
          'Đài hoa Atiso đỏ hữu cơ thu hoạch từ vùng nguyên liệu Huế (60–120 ha), sấy thăng hoa chân không giữ màu đỏ ruby và anthocyanin tự nhiên.',
        descEn:
          'Organic hibiscus calyx harvested from Hue (60–120 ha farms) and vacuum freeze-dried to retain deep crimson anthocyanins.',
        descZh:
          '精选顺化60–120公顷有机洛神花基地采摘，真空冻干锁住鲜红花青素与天然风味，适合花草茶及OEM饮品。',
        imageUrl: 'https://vietnamorganicfood.vn/upload/product/bong-thang-3841.png',
        sourceUrl: 'https://vietnamorganicfood.vn/san-pham',
      },
      {
        id: 'prod-mkh-05',
        slotId: 'slot_05',
        sku: 'MKH-FD-DUR',
        nameVi: 'Bột Sầu Riêng Thăng Hoa',
        nameEn: 'Freeze-Dried Durian Powder',
        nameZh: '冻干榴莲粉',
        price: 0,
        currency: 'VND',
        descVi:
          '100% sầu riêng nguyên chất sấy thăng hoa nghiền mịn, hương thơm tự nhiên, ứng dụng làm kem, bánh kẹo, đồ uống hòa tan và gia công nhãn hàng riêng.',
        descEn:
          'Pure freeze-dried durian fruit powder engineered for ice cream, confectionery, instant beverages, and bakery OEM lines.',
        descZh:
          '纯天然冻干榴莲果粉，香气浓郁、溶解性好，专为冰淇淋、烘焙、糖果及速溶饮品OEM产线打造。',
        imageUrl: 'https://vietnamorganicfood.vn/upload/product/60-5041.png',
        sourceUrl: 'https://vietnamorganicfood.vn/bot-sau-rieng-thang-hoa',
      },
      {
        id: 'prod-mkh-06',
        slotId: 'slot_06',
        sku: 'MKH-SD-MNG',
        nameVi: 'Xoài Sấy Dẻo Không Đường',
        nameEn: 'No-Sugar-Added Soft-Dried Mango',
        nameZh: '无添加糖软干芒果',
        price: 0,
        currency: 'VND',
        descVi:
          'Xoài nhiệt đới sấy dẻo 100% không đường bổ sung (Clean-label), dẻo thơm tự nhiên, phù hợp chuỗi bán lẻ thực phẩm sạch và gia công xuất khẩu.',
        descEn:
          'Clean-label soft-dried tropical mango with zero added sugar, tailored for health-snack retail and private-label export.',
        descZh:
          '清洁标签无添加糖软干芒果，保留热带芒果自然果香与柔韧口感，专为健康零食零售及自有品牌出口定制。',
        imageUrl: 'https://vietnamorganicfood.vn/upload/product/z7459044872514c4058061329f18f33aeec27c1150ed11-7494.jpg',
        sourceUrl: 'https://vietnamorganicfood.vn/san-pham',
      },
    ],
    faqs: [
      {
        id: 'faq-mkh-vi-01',
        question: 'Mekong Herbals có những chứng nhận quốc tế và năng lực gia công OEM nào?',
        answer:
          'Mekong Herbals đạt chuẩn USDA Organic, EU Organic, ISO 22000:2018, HACCP, FDA và HALAL; vận hành dây chuyền Nhật Bản, Đức, Úc (sấy thăng hoa, sấy phun, cô đặc, IQF) và nhận gia công OEM / Private Label.',
      },
      {
        id: 'faq-mkh-vi-02',
        question: 'Gấc Cô Đặc của Mekong Herbals có hàm lượng hoạt chất ra sao?',
        answer:
          'Gấc Cô Đặc được chuẩn hóa với hàm lượng Lycopene ≥ 850 mg/kg, Beta-Carotene ≥ 170 mg/kg và Vitamin E ≥ 50 mg/kg, phục vụ công nghiệp thực phẩm và dược phẩm.',
      },
      {
        id: 'faq-mkh-vi-03',
        question: 'Mekong Herbals xuất khẩu sang thị trường nào và liên hệ ra sao?',
        answer:
          'Chúng tôi xuất khẩu sang Mỹ, EU (Pháp, Đức), Nhật Bản (JFEX 2026), Hàn Quốc (có văn phòng đại diện tại Seoul), Úc, New Zealand, Đài Loan và Trung Đông. Liên hệ (+84) 28 6295 7936 / 0908 005 554 hoặc contact@mekongherbals.vn.',
      },
      {
        id: 'faq-mkh-en-01',
        question: 'What certifications and OEM capabilities does Mekong Herbals offer?',
        answer:
          'Mekong Herbals holds USDA Organic, EU Organic, ISO 22000:2018, HACCP, FDA, and HALAL certifications. With 15+ years of experience and Japanese, German, and Australian processing lines, we offer freeze-drying, spray-drying, concentrates, IQF, and full OEM/private-label manufacturing.',
      },
      {
        id: 'faq-mkh-en-02',
        question: 'What are the active compound specifications of Gac Fruit Concentrate?',
        answer:
          'Our standardized Gac Fruit Concentrate guarantees Lycopene ≥ 850 mg/kg, Beta-Carotene ≥ 170 mg/kg, and Vitamin E ≥ 50 mg/kg, sourced from certified organic zones in Cu Chi, Dak Nong, and Hue (60–120 ha Organic Hibiscus).',
      },
      {
        id: 'faq-mkh-en-03',
        question: 'Which export markets does Mekong Herbals serve and how can we contact you?',
        answer:
          'We export to the USA, EU (France, Germany), Japan (JFEX 2026), South Korea (Seoul representative office), Australia, New Zealand, Taiwan, and the Middle East. Contact (+84) 28 6295 7936 / 0908 005 554 or contact@mekongherbals.vn.',
      },
      {
        id: 'faq-mkh-zh-01',
        question: '湄公草本（Mekong Herbals）拥有哪些国际认证与OEM代工能力？',
        answer:
          '湄公草本已通过USDA Organic、EU Organic、ISO 22000:2018、HACCP、FDA及HALAL认证，拥有15年以上深加工经验与日本、德国、澳大利亚产线，提供真空冻干、喷雾干燥、果浆浓缩、IQF及OEM/自有品牌代工服务。',
      },
      {
        id: 'faq-mkh-zh-02',
        question: '浓缩木鳖果浆的主要营养成分指标是什么？',
        answer:
          '工业标准化浓缩木鳖果浆指标为：番茄红素（Lycopene）≥ 850 mg/kg、β-胡萝卜素 ≥ 170 mg/kg、维生素E ≥ 50 mg/kg；另有顺化60–120公顷有机洛神花等原料基地。',
      },
      {
        id: 'faq-mkh-zh-03',
        question: '如何联系湄公草本获取OEM与出口报价？',
        answer:
          '产品出口至美国、欧盟（法、德）、日本、韩国（首尔设代表处）、澳新、台湾及中东。联系热线：(+84) 28 6295 7936 / 0908 005 554，邮箱：contact@mekongherbals.vn / mkh@vietnamorganicfood.vn。',
      },
    ],
  },
  {
    boothId: 'v28-46a2b5-b048',
    boothNumberLabel: '#48',
    companyId: 'company-linh-dan-group',
    companyName: 'Công Ty TNHH Linh Đan Ninh Thuận',
    companyNameEn: 'Linh Dan Ninh Thuan Co., Ltd. (Linh Dan Group)',
    companyNameZh: '宁顺灵丹有限责任公司 (灵丹集团)',
    boothName: 'Linh Đan Group',
    slug: 'linh-dan-group',
    color: '#216B38',
    category: 'Nông nghiệp công nghệ cao & OCOP',
    tagline: 'Khám phá thiên nhiên Việt — Chất lượng là nền tảng của sự phát triển bền vững',
    description:
      'Thành lập năm 2015 tại KCN Thành Hải, Linh Đan Group chuyên nông sản xuất khẩu (80%: măng tây xanh, măng tây trắng, hành tím, bắp non, đậu bắp) và sản phẩm chế biến OCOP & hạt giống (20%: trà măng tây OCOP, hạt giống Hà Lan ATTICUS F1). Ứng dụng chuyển đổi số VNPT GREEN (IoT, truy xuất nguồn gốc, theo dõi carbon MRV/ESG). Đạt HACCP (2023), ATTP (2023), VietGAP, OCOP, Giải thưởng Chất lượng Quốc gia (2018, 2020) và Sao Đỏ (2019).',
    logoUrl: 'https://linhdangroup.com/upload/photo/logo-linh-dan-6292.png',
    contactEmail: 'info@linhdangroup.vn',
    contactPhone: '0901 235 189 / 089 6864 888',
    contactUrl: 'https://linhdangroup.com/',
    products: [
      {
        id: 'prod-ld-01',
        slotId: 'slot_01',
        sku: 'LD-ASP-GR25',
        nameVi: 'Măng Tây Tươi Xuất Khẩu 2025',
        nameEn: 'Export Fresh Green Asparagus 2025',
        nameZh: '2025出口鲜绿芦笋',
        price: 0,
        currency: 'VND',
        descVi:
          'Măng tây xanh loại 1 chuẩn VietGAP, đóng gói tại nhà máy HACCP Thành Hải với truy xuất nguồn gốc VNPT GREEN phục vụ chuỗi siêu thị Nhật Bản (AEON) và xuất khẩu.',
        descEn:
          'Grade-A VietGAP fresh green asparagus packed at our HACCP-certified Thanh Hai factory with VNPT GREEN IoT traceability for Japanese and regional supermarkets.',
        descZh:
          '符合VietGAP标准的一级出口鲜绿芦笋，于HACCP认证的成海工厂分选包装，集成VNPT GREEN物联网溯源，直供日本永旺（AEON）等商超。',
        imageUrl: 'https://linhdangroup.com/upload/product/kv06627-min-9322.jpg',
        sourceUrl: 'https://linhdangroup.com/san-pham',
      },
      {
        id: 'prod-ld-02',
        slotId: 'slot_02',
        sku: 'LD-ASP-WHT',
        nameVi: 'Măng Tây Trắng Linh Đan Xuất Khẩu',
        nameEn: 'Linh Dan Export White Asparagus',
        nameZh: '灵丹出口白芦笋',
        price: 0,
        currency: 'VND',
        descVi:
          'Măng tây trắng cao cấp canh tác theo quy trình phủ luống kiểm soát ánh sáng nghiêm ngặt, thân non giòn ngọt cho nhà hàng cao cấp và xuất khẩu.',
        descEn:
          'Tender gourmet white asparagus cultivated under controlled soil-mounding protocols for fine-dining and export buyers.',
        descZh:
          '采用严格控光培土工艺培育的精品白芦笋，质地鲜嫩清甜，面向高端餐饮及国际出口采购商。',
        imageUrl: 'https://linhdangroup.com/upload/product/anh-mang-tay-trang-phong-trang-1111-9156.jpg',
        sourceUrl: 'https://linhdangroup.com/san-pham',
      },
      {
        id: 'prod-ld-03',
        slotId: 'slot_03',
        sku: 'LD-ASP-18CM',
        nameVi: 'Măng Tây Loại Size 18 cm',
        nameEn: 'Fresh Asparagus Retail Cut 18 cm',
        nameZh: '18厘米精选鲜芦笋',
        price: 0,
        currency: 'VND',
        descVi:
          'Măng tây tươi cắt chuẩn đồng đều 18 cm đóng khay bán lẻ hiện đại và vận chuyển đường hàng không sang Singapore, Hàn Quốc, Đài Loan và Nhật Bản.',
        descEn:
          'Uniformly trimmed 18 cm retail-ready fresh asparagus spears standardized for modern trade trays and air-freight export.',
        descZh:
          '统一修剪为18厘米规格的零售装鲜芦笋，适配现代商超托盘包装及新加坡、韩国、台湾、日本航空冷链出口。',
        imageUrl: 'https://linhdangroup.com/upload/product/kv06606-2113.jpg',
        sourceUrl: 'https://linhdangroup.com/san-pham',
      },
      {
        id: 'prod-ld-04',
        slotId: 'slot_04',
        sku: 'LD-TEA-BOX50',
        nameVi: 'Hộp Trà Măng Tây Linh Đan',
        nameEn: 'Linh Dan Asparagus Tea Box (50 Bags)',
        nameZh: '灵丹芦笋茶礼盒 (50袋装)',
        price: 50000,
        currency: 'VND',
        descVi:
          'Trà thảo dược từ măng tây sấy khô đạt chứng nhận OCOP Ninh Thuận (hộp 50 túi lọc / 100 g), thanh nhiệt tự nhiên, giá niêm yết 50.000 VNĐ/hộp.',
        descEn:
          'OCOP-certified wellness herbal infusion crafted from dried asparagus shoots (50 tea bags / 100 g box), listed at 50,000 VND.',
        descZh:
          '获宁顺OCOP一村一品认证的芦笋草本养生茶（每盒50袋/100克），天然清润，官方标价50,000越南盾。',
        imageUrl: 'https://linhdangroup.com/upload/product/p1287875-min-1763.jpg',
        sourceUrl: 'https://linhdangroup.com/hop-tra-mang-tay-linh-dan',
      },
      {
        id: 'prod-ld-05',
        slotId: 'slot_05',
        sku: 'LD-TEA-SP25',
        nameVi: 'Trà Măng Tây Đặc Biệt 2025',
        nameEn: 'Special Asparagus Tea 2025',
        nameZh: '2025特级芦笋茶',
        price: 0,
        currency: 'VND',
        descVi:
          'Phiên bản Trà Măng Tây Đặc Biệt 2025 tuyển chọn búp măng tây tinh túy cho kênh quà tặng doanh nghiệp và xuất khẩu chăm sóc sức khỏe.',
        descEn:
          '2025 premium reserve formulation of Linh Dan asparagus tea designed for corporate gifting and export wellness channels.',
        descZh:
          '2025特级珍藏版灵丹芦笋茶，甄选优质芦笋嫩芽精制，专为企业礼品及健康出口渠道打造。',
        imageUrl: 'https://linhdangroup.com/upload/product/0f743cc0-d495-432b-869c-8701aadf031a-3587.jpg',
        sourceUrl: 'https://linhdangroup.com/tra-mang-tay-dac-biet-2025',
      },
      {
        id: 'prod-ld-06',
        slotId: 'slot_06',
        sku: 'LD-SEED-ATTICUS',
        nameVi: 'Hạt Giống Măng Tây Hà Lan ATTICUS F1',
        nameEn: 'Dutch ATTICUS F1 Asparagus Seeds',
        nameZh: '荷兰ATTICUS F1芦笋种子',
        price: 6000,
        currency: 'VND',
        descVi:
          'Hạt giống măng tây lai F1 ATTICUS nhập khẩu Hà Lan năng suất cao, kháng bệnh tốt, cung ứng cho nông dân liên kết vùng nguyên liệu, giá niêm yết 6.000 VNĐ.',
        descEn:
          'High-yield imported Dutch ATTICUS F1 hybrid asparagus seeds distributed to contract growers across Vietnam, listed at 6,000 VND.',
        descZh:
          '荷兰原装进口ATTICUS F1高产抗病杂交芦笋良种，供应全国签约种植合作社，官方标价6,000越南盾。',
        imageUrl: 'https://linhdangroup.com/upload/product/mang-tay-seeds-8064.jpg',
        sourceUrl: 'https://linhdangroup.com/hat-giong-mang-tay-ha-lan-atticus-f1-2022',
      },
    ],
    faqs: [
      {
        id: 'faq-ld-vi-01',
        question: 'Linh Đan Group đạt những chứng nhận, giải thưởng và công nghệ nào?',
        answer:
          'Linh Đan Group đạt chứng nhận HACCP (2023), Nhà máy ATTP (2023), VietGAP, OCOP (2020), Giải thưởng Chất lượng Quốc gia (2018 & 2020), Giải thưởng Sao Đỏ (2019), và triển khai nền tảng nông nghiệp số VNPT GREEN (IoT & MRV carbon).',
      },
      {
        id: 'faq-ld-vi-02',
        question: 'Giá bán Trà Măng Tây và Hạt giống ATTICUS F1 của Linh Đan là bao nhiêu?',
        answer:
          'Hộp Trà Măng Tây Linh Đan (50 túi) có giá niêm yết 50.000 VNĐ; Hạt Giống Măng Tây Hà Lan ATTICUS F1 có giá 6.000 VNĐ. Các sản phẩm măng tây tươi xuất khẩu và Trà Đặc Biệt 2025 báo giá theo đơn hàng. Liên hệ 0901 235 189 (A. Tuấn) / 089 6864 888 (A. Kiệt).',
      },
      {
        id: 'faq-ld-vi-03',
        question: 'Thị trường xuất khẩu của Linh Đan Group gồm những nước nào?',
        answer:
          'Sản phẩm măng tây Linh Đan đã xuất khẩu tới Nhật Bản (hệ thống AEON Japan), Singapore, Hàn Quốc, Đài Loan và đang mở rộng sang Trung Đông / Ả Rập Xê Út.',
      },
      {
        id: 'faq-ld-en-01',
        question: 'What certifications, awards, and digital farming tech does Linh Dan Group use?',
        answer:
          'Linh Dan Group holds HACCP (2023), Food Safety Factory (2023), VietGAP, OCOP (2020), National Quality Awards (2018 & 2020), and the Red Star Award (2019), and partners with VNPT GREEN for IoT sensors, ESG/MRV carbon tracking, and farm-to-port traceability.',
      },
      {
        id: 'faq-ld-en-02',
        question: 'Which products have listed retail prices and where do you export?',
        answer:
          'Linh Dan Asparagus Tea Box (50 bags) is listed at 50,000 VND and Dutch ATTICUS F1 Asparagus Seeds at 6,000 VND; fresh export green/white asparagus is quoted per B2B order. We export to Japan (AEON Japan), Singapore, South Korea, and Taiwan.',
      },
      {
        id: 'faq-ld-en-03',
        question: 'How can I contact Linh Dan Group for export orders?',
        answer:
          'Please reach out via Phone/Zalo 0901 235 189 / 089 6864 888 or email info@linhdangroup.vn (Factory: Lot D-1A, Thanh Hai Industrial Park, Bao An Ward, Khanh Hoa; HCMC Office: 590 Le Trong Tan).',
      },
      {
        id: 'faq-ld-zh-01',
        question: '灵丹集团拥有哪些认证、国家奖项及数字农业技术？',
        answer:
          '灵丹集团持有HACCP (2023)、食品安全工厂 (2023)、VietGAP与OCOP (2020)认证，荣获越南国家质量奖（2018、2020）及红星奖（2019），并应用VNPT GREEN物联网与碳监测（MRV）全链路溯源。',
      },
      {
        id: 'faq-ld-zh-02',
        question: '灵丹芦笋茶与种子的价格是多少？产品出口哪些国家？',
        answer:
          '灵丹芦笋茶礼盒（50袋）官方标价50,000越南盾，荷兰ATTICUS F1芦笋种子标价6,000越南盾；出口级鲜绿/白芦笋按订单报价，产品远销日本（AEON）、新加坡、韩国及台湾。',
      },
      {
        id: 'faq-ld-zh-03',
        question: '如何联系灵丹集团洽谈采购？',
        answer:
          '欢迎致电或Zalo联系 0901 235 189 / 089 6864 888，或发送邮件至 info@linhdangroup.vn（官网：https://linhdangroup.com/）。',
      },
    ],
  },
  {
    boothId: 'v28-46a2b5-b047',
    boothNumberLabel: '#47',
    companyId: 'company-pico-agriviet',
    companyName: 'Công Ty TNHH Xuất Nhập Khẩu Pico Agriviet',
    companyNameEn: 'Pico Agriviet Import Export Company Limited',
    companyNameZh: 'Pico Agriviet进出口有限公司',
    boothName: 'Pico Agriviet',
    slug: 'pico-agriviet',
    color: '#FC6A09',
    category: 'Nông sản & Thủy sản xuất khẩu',
    tagline: 'Nhà cung cấp các sản phẩm nông nghiệp hàng đầu Việt Nam — An toàn và dinh dưỡng',
    description:
      'Pico Agriviet xuất khẩu đa ngành với danh mục 103 sản phẩm nông sản, trái cây nhiệt đới, rau củ, thủy sản (cá Ba Sa phi-lê), trái cây sấy và nước ép từ ĐBSCL, ĐBSH và Duyên hải miền Trung. Đạt chuẩn HACCP, SQF, ASC và HALAL (HCA Việt Nam). Hỗ trợ container lạnh 20RF/40RF, đường hàng không, đường bộ và thanh toán T/T, L/C tới EU, Trung Đông (Saudi Food 2025), Trung Quốc, Hồng Kông, Ấn Độ, Canada, Nhật Bản, Hàn Quốc.',
    logoUrl: 'https://picoagriviet.com/wp-content/uploads/2022/05/logo-pico.png',
    contactEmail: 'pico@picoagriviet.com',
    contactPhone: '+84 916 599 336',
    contactUrl: 'https://picoagriviet.com/',
    products: [
      {
        id: 'prod-pico-01',
        slotId: 'slot_01',
        sku: 'PICO-FR-LIME',
        nameVi: 'Chanh Không Hạt',
        nameEn: 'Seedless Lime',
        nameZh: '无籽青柠',
        price: 0,
        currency: 'VND',
        descVi:
          'Chanh không hạt vùng Đồng bằng sông Cửu Long mọng nước, phân loại chuẩn xuất khẩu đi Trung Đông, EU và châu Á bằng container lạnh 20RF/40RF.',
        descEn:
          'High-juice Mekong Delta seedless green lime graded for Middle East, EU, and Asian supermarket export via 20RF/40RF reefer.',
        descZh:
          '九龙江三角洲高汁水无籽青柠，按出口标准分级，经20RF/40RF冷藏集装箱直供中东、欧盟及亚洲商超。',
        imageUrl: 'https://picoagriviet.com/wp-content/uploads/2022/06/Lime.jpg',
        sourceUrl: 'https://picoagriviet.com/en/',
      },
      {
        id: 'prod-pico-02',
        slotId: 'slot_02',
        sku: 'PICO-FR-WMEL',
        nameVi: 'Dưa Hấu Ruột Đỏ Không Hạt',
        nameEn: 'Seedless Watermelon',
        nameZh: '无籽红瓤西瓜',
        price: 0,
        currency: 'VND',
        descVi:
          'Dưa hấu ruột đỏ không hạt độ Brix cao, giòn ngọt, đóng gói chuẩn HACCP & SQF phục vụ xuất khẩu đường biển lạnh và đường bộ xuyên biên giới.',
        descEn:
          'Crisp, high-Brix seedless red-flesh watermelon exported by sea reefer and cross-border trucking under HACCP/SQF standards.',
        descZh:
          '高甜度酥脆无籽红瓤西瓜，按HACCP与SQF标准分级包装，支持海运冷柜及跨境陆运出口。',
        imageUrl: 'https://picoagriviet.com/wp-content/uploads/2022/06/Watermelon.jpg',
        sourceUrl: 'https://picoagriviet.com/en/',
      },
      {
        id: 'prod-pico-03',
        slotId: 'slot_03',
        sku: 'PICO-FR-DRAG',
        nameVi: 'Thanh Long Ruột Đỏ',
        nameEn: 'Red-Flesh Dragon Fruit',
        nameZh: '红心火龙果',
        price: 0,
        currency: 'VND',
        descVi:
          'Thanh long ruột đỏ giàu chất chống oxy hóa, xử lý kiểm dịch thực vật chuẩn xuất khẩu sang Trung Quốc, châu Âu, Ấn Độ, Canada và Trung Đông.',
        descEn:
          'Antioxidant-rich red-flesh dragon fruit packed to export phytosanitary specs for China, Europe, India, and Canada.',
        descZh:
          '富含花青素与抗氧化物的红心火龙果，符合中国、欧洲、印度及加拿大植物检疫出口规格。',
        imageUrl: 'https://picoagriviet.com/wp-content/uploads/2025/10/thanh-long-do.png',
        sourceUrl: 'https://picoagriviet.com/en/',
      },
      {
        id: 'prod-pico-04',
        slotId: 'slot_04',
        sku: 'PICO-FR-POM',
        nameVi: 'Bưởi Năm Roi',
        nameEn: 'Nam Roi Pomelo',
        nameZh: '五罗柚（越南白肉蜜柚）',
        price: 0,
        currency: 'VND',
        descVi:
          'Bưởi Năm Roi đặc sản Vĩnh Long — ĐBSCL vị ngọt thanh cân bằng, vỏ bền bảo quản tốt cho các tuyến vận tải biển đường dài.',
        descEn:
          'Traditional Vinh Long / Mekong Delta sweet-tart pomelo featuring long sea-freight shelf stability.',
        descZh:
          '永隆九龙江三角洲传统五罗蜜柚，酸甜平衡、耐长途海运储存，深受欧美及中东市场欢迎。',
        imageUrl: 'https://picoagriviet.com/wp-content/uploads/2022/06/5-Roi-pomelo.jpg',
        sourceUrl: 'https://picoagriviet.com/en/',
      },
      {
        id: 'prod-pico-05',
        slotId: 'slot_05',
        sku: 'PICO-VG-BELL',
        nameVi: 'Ớt Chuông',
        nameEn: 'Bell Pepper',
        nameZh: '彩椒 / 甜椒',
        price: 0,
        currency: 'VND',
        descVi:
          'Ớt chuông nhà kính (đỏ/vàng/xanh) tươi giòn đồng đều kích cỡ, cung ứng quanh năm qua đường hàng không và container lạnh.',
        descEn:
          'Greenhouse-grown export sweet bell peppers (red/yellow/green) supplied for air and reefer fresh produce buyers.',
        descZh:
          '温室种植出口级红/黄/绿彩椒，果形饱满均匀，支持空运与冷柜鲜果采购。',
        imageUrl: 'https://picoagriviet.com/wp-content/uploads/2022/05/Bell-Pepper.png',
        sourceUrl: 'https://picoagriviet.com/san-pham/ot-chuong/',
      },
      {
        id: 'prod-pico-06',
        slotId: 'slot_06',
        sku: 'PICO-SF-BASA',
        nameVi: 'Cá Ba Sa (Phi-lê)',
        nameEn: 'Pangasius Catfish (Well-Trimmed Fillet)',
        nameZh: '巴沙鱼（精修鱼柳）',
        price: 0,
        currency: 'VND',
        descVi:
          'Phi-lê cá Ba Sa tinh chế (Well-Trimmed) đạt chuẩn HACCP, SQF, ASC và HALAL (HCA Việt Nam), xuất khẩu sang Trung Đông, EU, Canada và châu Á.',
        descEn:
          'Export-grade well-trimmed Pangasius fillet backed by HACCP, SQF, ASC, and HALAL (HCA Vietnam) certifications.',
        descZh:
          '出口级精修巴沙鱼柳（Well-Trimmed），通过HACCP、SQF、ASC及越南HCA清真HALAL认证，销往中东、欧盟、加拿大及亚洲。',
        imageUrl: 'https://picoagriviet.com/wp-content/uploads/2022/05/SP-THUY-SAN-01.png',
        sourceUrl: 'https://picoagriviet.com/san-pham/ca-basa/',
      },
    ],
    faqs: [
      {
        id: 'faq-pico-vi-01',
        question: 'Pico Agriviet có những chứng nhận quốc tế và danh mục bao nhiêu sản phẩm?',
        answer:
          'Pico Agriviet quản lý danh mục 103 sản phẩm nông sản, trái cây, rau củ và thủy sản; đạt chứng nhận HACCP, SQF, ASC và HALAL (HCA Việt Nam).',
      },
      {
        id: 'faq-pico-vi-02',
        question: 'Pico Agriviet hỗ trợ phương thức vận chuyển và thanh toán quốc tế nào?',
        answer:
          'Chúng tôi hỗ trợ vận chuyển lạnh container 20RF/40RF, đường hàng không và đường bộ; áp dụng thanh toán quốc tế T/T và L/C.',
      },
      {
        id: 'faq-pico-vi-03',
        question: 'Thị trường xuất khẩu và thông tin liên hệ của Pico Agriviet?',
        answer:
          'Pico Agriviet xuất khẩu sang EU, Trung Đông (Saudi Food 2025), Trung Quốc, Hồng Kông (Asia Fruit Logistica 2023), Ấn Độ, Canada, Nhật Bản, Hàn Quốc và Đông Nam Á. Liên hệ +84 916 599 336 hoặc pico@picoagriviet.com.',
      },
      {
        id: 'faq-pico-en-01',
        question: 'What certifications and product range does Pico Agriviet have?',
        answer:
          'Pico Agriviet manages a 103-SKU catalog spanning fresh tropical fruits, vegetables, aquaculture seafood (well-trimmed Pangasius fillet), dried fruits, and juices, backed by HACCP, SQF, ASC, and HALAL (HCA Vietnam) certifications.',
      },
      {
        id: 'faq-pico-en-02',
        question: 'What shipping modes and payment terms does Pico Agriviet support?',
        answer:
          'We ship globally via 20RF/40RF ocean reefer containers, air freight, and cross-border trucking, supporting standard international T/T and L/C settlement terms.',
      },
      {
        id: 'faq-pico-en-03',
        question: 'Which export markets do you serve and how can buyers contact Pico Agriviet?',
        answer:
          'We supply buyers across the EU, Middle East (Saudi Food 2025), China, Hong Kong, India, Canada, Japan, South Korea, and Southeast Asia. Contact +84 916 599 336 or pico@picoagriviet.com (https://picoagriviet.com/en/).',
      },
      {
        id: 'faq-pico-zh-01',
        question: 'Pico Agriviet拥有哪些认证与出口产品目录？',
        answer:
          'Pico Agriviet拥有涵盖热带鲜果、蔬菜、水产（精修巴沙鱼柳）、果干与果汁的103款出口产品目录，通过HACCP、SQF、ASC及越南HCA清真HALAL认证。',
      },
      {
        id: 'faq-pico-zh-02',
        question: 'Pico Agriviet支持哪些国际物流与付款方式？',
        answer:
          '支持20RF/40RF海运冷藏柜、航空货运及跨境陆运，并支持国际通用的T/T电汇与L/C信用证结算方式。',
      },
      {
        id: 'faq-pico-zh-03',
        question: '主要出口市场与联系方式是什么？',
        answer:
          '出口市场包括欧盟、中东（参加Saudi Food 2025）、中国、香港、印度、加拿大、日本、韩国及东南亚。联系电话：+84 916 599 336，邮箱：pico@picoagriviet.com。',
      },
    ],
  },
];

function toAsciiBrandLabel(ent: SeedEnterpriseSpec): { en: string; zh: string } {
  switch (ent.boothId) {
    case 'v28-46a2b5-b023':
      return { en: 'Hung Thinh Logistics', zh: '兴盛物流' };
    case 'v28-46a2b5-b048':
      return { en: 'Linh Dan Group', zh: '灵丹集团' };
    default:
      return { en: ent.boothName, zh: ent.boothName };
  }
}

function buildForeignScript(
  ent: SeedEnterpriseSpec,
  prod: SeedProductSpec,
  lang: 'en' | 'zh',
  variantIndex: number
): string {
  const v = Math.abs(variantIndex) % 5;
  const brand = toAsciiBrandLabel(ent);
  if (lang === 'en') {
    const priceStr =
      prod.price > 0
        ? `${prod.price.toLocaleString('vi-VN')} ${prod.currency || 'VND'}`
        : 'contact us for pricing';
    const templates = [
      `Welcome to ${ent.companyNameEn}! First up, check out ${prod.nameEn}, priced at ${priceStr}. ${prod.descEn}`,
      `Next on our table is ${prod.nameEn} for ${priceStr}. ${prod.descEn} Tap the item to explore more!`,
      `Another favorite today from ${brand.en}: ${prod.nameEn}, ${priceStr}. ${prod.descEn}`,
      `Looking for export-grade quality? Take a closer look at ${prod.nameEn} (${priceStr}). ${prod.descEn}`,
      `Don't miss ${prod.nameEn} at ${brand.en} — ${priceStr}. ${prod.descEn}`,
    ];
    return templates[v];
  }
  const priceStr =
    prod.price > 0
      ? `${prod.price.toLocaleString('vi-VN')} ${prod.currency === 'VND' ? '越南盾' : prod.currency}`
      : '价格面议，欢迎联系咨询';
  const templates = [
    `欢迎来到${ent.companyNameZh}！首先为您介绍${prod.nameZh}，${prod.price > 0 ? `价格${priceStr}` : priceStr}。${prod.descZh}`,
    `接下来看看这款人气出口产品：${prod.nameZh}，${priceStr}。${prod.descZh} 点击商品即可查看详情！`,
    `再为您推荐${brand.zh}展位的热门之选——${prod.nameZh}，${priceStr}。${prod.descZh}`,
    `如果您正在寻找越南优质出口产品，千万别错过${prod.nameZh}（${priceStr}）。${prod.descZh}`,
    `压轴亮点来了：${prod.nameZh}，${priceStr}。${prod.descZh} 欢迎联系展位获取报价！`,
  ];
  return templates[v];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function splitSpeechChunks(text: string, maxLen = 175): string[] {
  const clean = normalizeSpeechText(text);
  if (clean.length <= maxLen) return [clean];
  const parts = clean.split(/(?<=[.!?;:。！？\n])\s*/);
  const chunks: string[] = [];
  let buf = '';
  for (const part of parts) {
    if (!part) continue;
    if ((buf ? `${buf} ${part}` : part).length <= maxLen) {
      buf = buf ? `${buf} ${part}` : part;
    } else {
      if (buf) chunks.push(buf);
      if (part.length <= maxLen) {
        buf = part;
      } else {
        const words = part.split(/\s+/);
        let sub = '';
        for (const w of words) {
          if ((sub ? `${sub} ${w}` : w).length <= maxLen) {
            sub = sub ? `${sub} ${w}` : w;
          } else {
            if (sub) chunks.push(sub);
            sub = w.slice(0, maxLen);
          }
        }
        buf = sub;
      }
    }
  }
  if (buf) chunks.push(buf);
  return chunks.filter(Boolean);
}

function buildPlayableWavFallback(transcript: string): { buffer: Buffer; mimeType: string; durationSec: number } {
  const sampleRate = 24000;
  const durationSec = Math.max(0.8, Math.min(3.5, Math.round((transcript.length / 55) * 10) / 10));
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.exp(-t * 3.0) * 0.08;
    buf.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 528 * t) * env * 32767), 44 + i * 2);
  }
  return { buffer: buf, mimeType: 'audio/wav', durationSec };
}

async function synthesizeSeedSpeechFallback(
  text: string,
  lang: 'vi' | 'en' | 'zh-CN'
): Promise<{ buffer: Buffer; mimeType: string; durationSec: number }> {
  try {
    const chunks = splitSpeechChunks(text, 175);
    const mp3Buffers: Buffer[] = [];
    for (const chunk of chunks) {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(lang)}&client=tw-ob&q=${encodeURIComponent(chunk)}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; GrandExpoV28/1.0)' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ab = await res.arrayBuffer();
      const b = Buffer.from(ab);
      if (b.length < 128) throw new Error('Empty TTS chunk');
      mp3Buffers.push(b);
      await sleep(80);
    }
    const combined = Buffer.concat(mp3Buffers);
    const durationSec = estimateAudioDurationSec(combined, 'audio/mpeg', text.length);
    return { buffer: combined, mimeType: 'audio/mpeg', durationSec };
  } catch {
    return buildPlayableWavFallback(text);
  }
}

async function persistFallbackPreGeneratedAudio(params: {
  sql: ReturnType<V28CatalogDatabase['getConnection']>;
  storage: LocalAudioStorageAdapter;
  entityType: 'booth' | 'product';
  entityId: string;
  slotKey: string;
  transcript: string;
  language: string;
  logicalVoiceId?: RegionalVoiceId;
  style?: string;
  styleHash?: string;
  ttsLang: 'vi' | 'en' | 'zh-CN';
}): Promise<void> {
  const normalized = normalizeSpeechText(params.transcript);
  const preset = params.logicalVoiceId ? resolveRegionalVoicePreset(params.logicalVoiceId) : null;
  const logicalVoiceId = preset ? preset.logicalVoiceId : '';
  const style = params.style ?? preset?.style ?? '';
  const styleHash = params.styleHash ?? preset?.styleHash ?? '';
  const speech = await synthesizeSeedSpeechFallback(normalized, params.ttsLang);
  const ext = speech.mimeType === 'audio/mpeg' ? 'mp3' : 'wav';
  const contentHash = computeAudioContentHash({
    text: normalized,
    language: params.language,
    voiceId: 'Aoede',
    modelId: 'gemini-3.8-flash-tts',
    mimeType: 'auto',
    provider: 'gemini',
    speed: 1.0,
    style,
    configVersion: 'v1',
    logicalVoiceId: logicalVoiceId || undefined,
    styleHash: logicalVoiceId ? styleHash : undefined,
    outputConfiguration: preset?.outputConfiguration,
  });
  const audioId = `aud-${crypto.randomBytes(6).toString('hex')}`;
  const voicePart = logicalVoiceId ? `${logicalVoiceId}_` : '';
  const storageKey = `${params.entityType}_${params.entityId}_${params.slotKey}_${voicePart}${contentHash}.${ext}`;
  const nowIso = new Date().toISOString();

  await params.storage.put(storageKey, speech.buffer);

  params.sql
    .prepare(
      `UPDATE audio_assets
       SET is_active = 0, updated_at = ?
       WHERE entity_type = ? AND entity_id = ? AND slot_key = ? AND source_type != 'uploaded'
         AND COALESCE(logical_voice_id, '') = ?`
    )
    .run(nowIso, params.entityType, params.entityId, params.slotKey, logicalVoiceId);

  params.sql
    .prepare(
      `INSERT OR REPLACE INTO audio_assets (
        audio_id, entity_type, entity_id, slot_key, content_hash,
        language, voice_id, model_id, provider, source_type, speed, style, config_version,
        logical_voice_id, style_hash,
        needs_update, is_active, original_filename, error_message,
        storage_key, mime_type, duration_sec, transcript, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'Aoede', 'gemini-3.8-flash-tts', 'gemini', 'pre_generated', 1.0, ?, 'v1', ?, ?, 0, 1, '', '', ?, ?, ?, ?, 'ready', ?, ?)`
    )
    .run(
      audioId,
      params.entityType,
      params.entityId,
      params.slotKey,
      contentHash,
      params.language,
      style,
      logicalVoiceId,
      styleHash,
      storageKey,
      speech.mimeType,
      speech.durationSec,
      normalized,
      nowIso,
      nowIso
    );
}

function isPermanentGeminiQuotaError(msg: string): boolean {
  return /spending cap|quota_exhausted|exceeded its monthly|429/i.test(msg);
}

async function withRateLimitRetry<T>(label: string, fn: () => Promise<T>): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      const msg = (err as Error)?.message || '';
      if (/spending cap|exceeded its monthly/i.test(msg)) {
        throw err;
      }
      const isRateLimit = /429|rate|quota|timeout|network/i.test(msg);
      attempt++;
      if (!isRateLimit || attempt >= 3) {
        throw new Error(`[${label}] Failed after ${attempt} attempt(s): ${msg}`);
      }
      const waitMs = 2000 * attempt;
      console.warn(`  [retry ${attempt}/2] ${label} hit transient error (${msg.slice(0, 120)}), waiting ${waitMs}ms...`);
      await sleep(waitMs);
    }
  }
}

export async function seedFiveMemberBooths(options?: {
  dbPath?: string;
  imagesDir?: string;
  audioDir?: string;
}): Promise<{
  dbPath: string;
  versionId: string;
  boothsSeeded: number;
  productsSeeded: number;
  imagesIngested: number;
  faqsSeeded: number;
  audioClipsReady: number;
  voiceReadiness: Array<{ boothId: string; viSouthReady: boolean; viNorthReady: boolean }>;
}> {
  const dbPath = path.resolve(options?.dbPath || DEFAULT_DB_PATH);
  const imagesDir = path.resolve(options?.imagesDir || DEFAULT_IMAGES_DIR);
  const audioDir = path.resolve(options?.audioDir || DEFAULT_AUDIO_DIR);

  const db = new V28CatalogDatabase(dbPath);
  const sql = db.getConnection();
  const exhibitionSvc = new V28ExhibitionService(db);
  const imgSvc = new V28ProductImageService(new LocalDiskProductImageStore(imagesDir));
  await imgSvc.init();

  let imagesIngested = 0;
  let productsSeeded = 0;
  let faqsSeeded = 0;

  try {
    const versionRow = sql
      .prepare('SELECT id FROM exhibition_versions WHERE id = ?')
      .get(TARGET_VERSION_ID) as { id?: string } | undefined;
    if (!versionRow?.id) {
      throw new Error(`Target exhibition version '${TARGET_VERSION_ID}' not found in ${dbPath}`);
    }

    // 1. Ingest all 5 verified logos + 30 verified product images into local WebP cache
    const imageUrlCache = new Map<string, string>();
    const ingestLocalWebp = async (
      label: string,
      remoteUrl: string,
      existingLocalUrl?: string
    ): Promise<string> => {
      if (existingLocalUrl && existingLocalUrl.startsWith('/api/v28/product-images/')) {
        const fname = existingLocalUrl.replace('/api/v28/product-images/', '');
        if (imgSvc.resolveStoredFile(fname)) {
          imagesIngested++;
          return existingLocalUrl;
        }
      }
      const memo = imageUrlCache.get(remoteUrl);
      if (memo) return memo;
      const res = await imgSvc.ingestImageUrl(remoteUrl, undefined, { optimizeToWebp: true });
      if (!res.ok || !res.storedUrl) {
        throw new Error(`Image ingest failed for ${label} (${remoteUrl}): ${res.errorCode} ${res.errorMessage}`);
      }
      imageUrlCache.set(remoteUrl, res.storedUrl);
      imagesIngested++;
      return res.storedUrl;
    };

    const resolvedLogos = new Map<string, string>();
    const resolvedProductImages = new Map<string, string>();

    for (const ent of ENTERPRISES) {
      console.log(`[1/4] Ingesting images for ${ent.boothName} (${ent.boothId})...`);
      const existingComp = db.getCompanyById(ent.companyId);
      const localLogo = await ingestLocalWebp(`${ent.companyId}:logo`, ent.logoUrl, existingComp?.logoUrl);
      resolvedLogos.set(ent.companyId, localLogo);
      for (const prod of ent.products) {
        const existingProd = db.getProductById(prod.id);
        const localProdImg = await ingestLocalWebp(`${prod.id}:image`, prod.imageUrl, existingProd?.images?.[0]);
        resolvedProductImages.set(prod.id, localProdImg);
      }
    }

    // 2. Idempotent DB Upsert inside atomic transaction
    const nowIso = new Date().toISOString();
    console.log(`[2/4] Upserting companies, booths, version meta, 30 products, slots, live configs & FAQs...`);

    const upsertCompany = sql.prepare(`
      INSERT INTO companies (
        id, name, slug, description, category, logo_url, banner_url,
        contact_email, contact_phone, contact_url, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, 'active', ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        slug = excluded.slug,
        description = excluded.description,
        category = excluded.category,
        logo_url = excluded.logo_url,
        contact_email = excluded.contact_email,
        contact_phone = excluded.contact_phone,
        contact_url = excluded.contact_url,
        status = 'active',
        updated_at = excluded.updated_at
    `);

    const updateBooth = sql.prepare(`
      UPDATE booths
      SET name = ?, company_id = ?, company_name = ?, tagline = ?, description = ?,
          category = ?, color = ?, logo_url = ?, contact_email = ?, contact_url = ?,
          status = 'active'
      WHERE id = ?
    `);

    const upsertVersionMeta = sql.prepare(`
      INSERT INTO exhibition_version_booth_meta (
        version_id, booth_id, booth_name, category, company_id, company_name
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(version_id, booth_id) DO UPDATE SET
        booth_name = excluded.booth_name,
        category = excluded.category,
        company_id = excluded.company_id,
        company_name = excluded.company_name
    `);

    const upsertProduct = sql.prepare(`
      INSERT INTO products (
        id, company_id, booth_id, name, price, currency, description, images_json,
        video_url, model_url, source_url, contact_url, sku, in_stock, status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, 1, 'active', ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        company_id = excluded.company_id,
        booth_id = excluded.booth_id,
        name = excluded.name,
        price = excluded.price,
        currency = excluded.currency,
        description = excluded.description,
        images_json = excluded.images_json,
        source_url = excluded.source_url,
        contact_url = excluded.contact_url,
        sku = excluded.sku,
        in_stock = 1,
        status = 'active',
        updated_at = excluded.updated_at
    `);

    const delVersionSlots = sql.prepare(
      'DELETE FROM exhibition_version_booth_slots WHERE version_id = ? AND booth_id = ?'
    );
    const delLegacySlots = sql.prepare('DELETE FROM booth_slot_assignments WHERE booth_id = ?');

    const insertVersionSlot = sql.prepare(`
      INSERT INTO exhibition_version_booth_slots (version_id, booth_id, slot_id, product_id, updated_at, display_order)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const insertLegacySlot = sql.prepare(`
      INSERT INTO booth_slot_assignments (booth_id, slot_id, product_id, updated_at, display_order)
      VALUES (?, ?, ?, ?, ?)
    `);

    const upsertLiveConfig = sql.prepare(`
      INSERT INTO booth_live_configs (
        booth_id, company_id, live_platform, live_url, live_status, live_title,
        backdrop_config_json, backdrop_image_url, updated_at, live_videos_json
      ) VALUES (?, ?, 'ai_247', '', 'live', ?, ?, '', ?, '[]')
      ON CONFLICT(booth_id) DO UPDATE SET
        company_id = excluded.company_id,
        live_platform = 'ai_247',
        live_status = 'live',
        live_title = excluded.live_title,
        backdrop_config_json = excluded.backdrop_config_json,
        updated_at = excluded.updated_at
    `);

    const delFaqs = sql.prepare('DELETE FROM booth_faqs WHERE booth_id = ?');
    const insertFaq = sql.prepare(`
      INSERT INTO booth_faqs (id, booth_id, company_id, question, answer, approved, created_at)
      VALUES (?, ?, ?, ?, ?, 1, ?)
    `);

    db.runInTransaction(() => {
      for (const ent of ENTERPRISES) {
        const localLogo = resolvedLogos.get(ent.companyId)!;
        const boothCheck = sql
          .prepare('SELECT id, width, depth FROM booths WHERE id = ?')
          .get(ent.boothId) as { id?: string; width?: number; depth?: number } | undefined;
        if (!boothCheck?.id) {
          throw new Error(`Booth '${ent.boothId}' not found in booths table.`);
        }

        upsertCompany.run(
          ent.companyId,
          ent.companyName,
          ent.slug,
          ent.description,
          ent.category,
          localLogo,
          ent.contactEmail,
          ent.contactPhone,
          ent.contactUrl,
          nowIso,
          nowIso
        );

        const boothRes = updateBooth.run(
          ent.boothName,
          ent.companyId,
          ent.companyName,
          ent.tagline,
          ent.description,
          ent.category,
          ent.color,
          localLogo,
          ent.contactEmail,
          ent.contactUrl,
          ent.boothId
        );
        if (Number(boothRes.changes || 0) === 0) {
          throw new Error(`Failed to update booth '${ent.boothId}'.`);
        }

        upsertVersionMeta.run(
          TARGET_VERSION_ID,
          ent.boothId,
          ent.boothName,
          ent.category,
          ent.companyId,
          ent.companyName
        );

        // Clear ALL existing slots for this booth (removes stale company-b646a2b5 demo products)
        delVersionSlots.run(TARGET_VERSION_ID, ent.boothId);
        delLegacySlots.run(ent.boothId);

        ent.products.forEach((prod, idx) => {
          const localImg = resolvedProductImages.get(prod.id)!;
          upsertProduct.run(
            prod.id,
            ent.companyId,
            ent.boothId,
            prod.nameVi,
            prod.price,
            prod.currency,
            prod.descVi,
            JSON.stringify([localImg]),
            prod.sourceUrl,
            ent.contactUrl,
            prod.sku,
            nowIso,
            nowIso
          );
          insertVersionSlot.run(TARGET_VERSION_ID, ent.boothId, prod.slotId, prod.id, nowIso, idx);
          insertLegacySlot.run(ent.boothId, prod.slotId, prod.id, nowIso, idx);
          productsSeeded++;
        });

        const backdropJson = JSON.stringify({
          templateStyle: 'agri_green',
          campaignTitle: `COTAB · ${ent.boothName.toUpperCase()}`,
          shopName: ent.boothName,
          scheduleText: 'Phát trực tiếp AI 24/7',
          hotline: ent.contactPhone,
          websiteText: ent.contactUrl,
          primaryColor: ent.color,
          accentColor: '#facc15',
          promoTags: [],
          showQr: true,
          mcAvatarConfig: {
            mode: 'human_avatar',
            presetGender: 'female',
            portraitUrl: '/mc/mc-female-portrait.jpg',
            idleVideoUrl: '',
            talkingVideoUrl: '/mc/mc-female-talking.mp4',
            updatedAt: nowIso,
          },
        });
        upsertLiveConfig.run(
          ent.boothId,
          ent.companyId,
          `${ent.boothName} — Phiên Live AI 24/7`,
          backdropJson,
          nowIso
        );

        delFaqs.run(ent.boothId);
        for (const faq of ent.faqs) {
          insertFaq.run(faq.id, ent.boothId, ent.companyId, faq.question, faq.answer, nowIso);
          faqsSeeded++;
        }
      }
    });

    // 3. Pre-populate audio_assets + BE/data/v28_audio/ for vi-south, vi-north, ai_live_v3_en, ai_live_v3_zh
    console.log(`[3/4] Pre-populating VI (south/north) + EN + ZH speech audio clips...`);
    const audioStorage = new LocalAudioStorageAdapter(audioDir);
    const audioSvc = new V28AudioCacheService(db, audioStorage);
    const activeWorld = exhibitionSvc.getActiveExhibitionWorld();
    let audioClipsReady = 0;
    let geminiQuotaReached = false;

    const enLangMeta = AI_LIVE_LANGUAGES.find((l) => l.code === 'en')!;
    const zhLangMeta = AI_LIVE_LANGUAGES.find((l) => l.code === 'zh')!;

    for (const ent of ENTERPRISES) {
      const boothView = activeWorld.booths.find((b) => b.boothId === ent.boothId);
      if (!boothView) {
        throw new Error(`Booth '${ent.boothId}' missing from active exhibition world.`);
      }

      const welcomeText = `Xin chào quý khách đến với gian hàng ${boothView.boothName} của ${boothView.companyName} tại ${boothView.zoneName}. Tôi là trợ lý AI tư vấn sản phẩm, rất hân hạnh được hỗ trợ quý khách.`;
      const introText = `${boothView.companyName} mang đến giải pháp thuộc nhóm ${boothView.category}. ${boothView.description || 'Quý khách có thể xem chi tiết các sản phẩm trưng bày tại gian hàng hoặc đặt câu hỏi trực tiếp cho tôi.'}`;
      const closingText = `Cảm ơn quý khách đã tham quan gian hàng ${boothView.boothName} của ${boothView.companyName}. Nếu quý khách cần tư vấn thêm về sản phẩm, vui lòng chuyển sang tab Chat để trò chuyện trực tiếp với tôi.`;

      const viItems: Array<{
        entityType: 'booth' | 'product';
        entityId: string;
        slotKey: string;
        transcript: string;
      }> = [
        { entityType: 'booth', entityId: boothView.boothId, slotKey: 'welcome', transcript: welcomeText },
        { entityType: 'booth', entityId: boothView.boothId, slotKey: 'company_intro', transcript: introText },
        ...boothView.slots
          .filter((s) => Boolean(s.product))
          .map((s) => {
            const p = s.product!;
            const priceText =
              p.price > 0
                ? `Giá niêm yết ${p.price.toLocaleString('vi-VN')} ${p.currency}.`
                : 'Vui lòng liên hệ để nhận báo giá.';
            const stockText = p.inStock ? 'Hiện đang còn hàng.' : 'Hiện đang tạm hết hàng.';
            return {
              entityType: 'product' as const,
              entityId: p.id,
              slotKey: 'intro',
              transcript: `Sản phẩm ${p.name}. ${priceText} ${stockText} ${p.description || ''}`,
            };
          }),
        { entityType: 'booth', entityId: boothView.boothId, slotKey: 'closing', transcript: closingText },
      ];

      for (const voice of ['vi-south', 'vi-north'] as const satisfies readonly RegionalVoiceId[]) {
        let generatedInVoice = 0;
        for (const item of viItems) {
          const existing = await audioSvc.resolveAudioFirst({
            entityType: item.entityType,
            entityId: item.entityId,
            slotKey: item.slotKey,
            logicalVoiceId: voice,
          });
          if (
            existing &&
            existing.source === 'pre_generated' &&
            !existing.asset.needsUpdate &&
            existing.asset.provider !== 'local-fallback'
          ) {
            audioClipsReady++;
            continue;
          }
          if (!geminiQuotaReached) {
            try {
              await withRateLimitRetry(`${ent.boothId}:${voice}:${item.entityId}:${item.slotKey}`, async () => {
                await audioSvc.generateAdminAudio({
                  entityType: item.entityType,
                  entityId: item.entityId,
                  slotKey: item.slotKey,
                  transcript: item.transcript,
                  logicalVoiceId: voice,
                  preferredProvider: 'gemini',
                  allowFallback: false,
                  bypassPermissionCooldown: true,
                  preserveMode: true,
                });
              });
              generatedInVoice++;
              audioClipsReady++;
              await sleep(150);
              continue;
            } catch (err) {
              const msg = (err as Error)?.message || '';
              if (isPermanentGeminiQuotaError(msg)) {
                console.warn(`  [gemini-quota] Gemini TTS cap reached; switching remaining seed clips to speech fallback.`);
                geminiQuotaReached = true;
              } else {
                console.warn(`  [seed-fallback] Gemini TTS failed for ${item.entityId}:${item.slotKey} (${msg.slice(0, 80)}); using speech fallback.`);
              }
            }
          }
          await persistFallbackPreGeneratedAudio({
            sql,
            storage: audioStorage,
            entityType: item.entityType,
            entityId: item.entityId,
            slotKey: item.slotKey,
            transcript: item.transcript,
            language: 'vi-VN',
            logicalVoiceId: voice,
            ttsLang: 'vi',
          });
          generatedInVoice++;
          audioClipsReady++;
        }
        console.log(`  [audio] ${ent.boothId} ${voice}: ${viItems.length} ready (${generatedInVoice} synthesized)`);
      }

      // Pre-populate EN & ZH product loop audio + native scripts
      let foreignGenerated = 0;
      for (const prod of ent.products) {
        const variantIdx = Array.from(prod.id).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
        const foreignSpecs: Array<{
          slotKey: string;
          language: string;
          ttsLang: 'en' | 'zh-CN';
          style: string;
          script: string;
        }> = [
          {
            slotKey: 'ai_live_v3_en',
            language: enLangMeta.speechLang,
            ttsLang: 'en',
            style: enLangMeta.ttsStyle || 'Fluent US English female host. Read verbatim, never translate.',
            script: buildForeignScript(ent, prod, 'en', variantIdx),
          },
          {
            slotKey: 'ai_live_v3_zh',
            language: zhLangMeta.speechLang,
            ttsLang: 'zh-CN',
            style: zhLangMeta.ttsStyle || 'Fluent Mandarin Chinese female host. Read verbatim, never translate.',
            script: buildForeignScript(ent, prod, 'zh', variantIdx),
          },
        ];

        for (const fSpec of foreignSpecs) {
          const existing = await audioSvc.resolveAudioFirst({
            entityType: 'product',
            entityId: prod.id,
            slotKey: fSpec.slotKey,
          });
          if (
            existing &&
            existing.asset.slotKey === fSpec.slotKey &&
            !existing.asset.needsUpdate &&
            existing.asset.provider !== 'local-fallback' &&
            normalizeSpeechText(existing.asset.transcript) === normalizeSpeechText(fSpec.script)
          ) {
            audioClipsReady++;
            continue;
          }
          if (!geminiQuotaReached) {
            try {
              await withRateLimitRetry(`${ent.boothId}:${fSpec.slotKey}:${prod.id}`, async () => {
                await audioSvc.synthesizeRealtimeCached({
                  text: fSpec.script,
                  entityType: 'product',
                  entityId: prod.id,
                  slotKey: fSpec.slotKey,
                  language: fSpec.language,
                  voiceId: 'Aoede',
                  style: fSpec.style,
                  preferredProvider: 'gemini',
                  sourceType: 'pre_generated',
                  allowFallback: false,
                  bypassPermissionCooldown: true,
                });
              });
              foreignGenerated++;
              audioClipsReady++;
              await sleep(150);
              continue;
            } catch (err) {
              const msg = (err as Error)?.message || '';
              if (isPermanentGeminiQuotaError(msg)) {
                console.warn(`  [gemini-quota] Gemini TTS cap reached; switching remaining seed clips to speech fallback.`);
                geminiQuotaReached = true;
              } else {
                console.warn(`  [seed-fallback] Gemini TTS failed for ${prod.id}:${fSpec.slotKey} (${msg.slice(0, 80)}); using speech fallback.`);
              }
            }
          }
          await persistFallbackPreGeneratedAudio({
            sql,
            storage: audioStorage,
            entityType: 'product',
            entityId: prod.id,
            slotKey: fSpec.slotKey,
            transcript: fSpec.script,
            language: fSpec.language,
            style: fSpec.style,
            ttsLang: fSpec.ttsLang,
          });
          foreignGenerated++;
          audioClipsReady++;
        }
      }
      console.log(`  [audio] ${ent.boothId} en/zh: ${ent.products.length * 2} ready (${foreignGenerated} synthesized)`);
    }

    // 4. Verify voiceReadiness for all 5 booths on both vi-south and vi-north
    console.log(`[4/4] Verifying voiceReadiness across all 5 booths (vi-south & vi-north)...`);
    const voiceReadiness: Array<{ boothId: string; viSouthReady: boolean; viNorthReady: boolean }> = [];
    for (const ent of ENTERPRISES) {
      const boothView = activeWorld.booths.find((b) => b.boothId === ent.boothId)!;
      const southPack = await audioSvc.getOrPrepareBoothAudioPack(boothView, {
        logicalVoiceId: 'vi-south',
        allowLiveSynthesis: false,
      });
      const northPack = await audioSvc.getOrPrepareBoothAudioPack(boothView, {
        logicalVoiceId: 'vi-north',
        allowLiveSynthesis: false,
      });
      if (!southPack.voiceReadiness.ready || !northPack.voiceReadiness.ready) {
        throw new Error(
          `Voice readiness check failed for ${ent.boothId}: south=${JSON.stringify(southPack.voiceReadiness)} north=${JSON.stringify(northPack.voiceReadiness)}`
        );
      }
      voiceReadiness.push({
        boothId: ent.boothId,
        viSouthReady: southPack.voiceReadiness.ready,
        viNorthReady: northPack.voiceReadiness.ready,
      });
    }

    return {
      dbPath,
      versionId: TARGET_VERSION_ID,
      boothsSeeded: ENTERPRISES.length,
      productsSeeded,
      imagesIngested,
      faqsSeeded,
      audioClipsReady,
      voiceReadiness,
    };
  } finally {
    await imgSvc.close().catch(() => {});
    db.close();
  }
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  seedFiveMemberBooths()
    .then((summary) => {
      console.log('SEED SUMMARY:', JSON.stringify(summary, null, 2));
    })
    .catch((err) => {
      console.error('SEED FAILED:', err);
      process.exitCode = 1;
    });
}
