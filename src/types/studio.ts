export * from './document.ts';

import type {
  SyllabusExtractedData,
  TextbookGeneratedData,
  TqfExtractedData,
} from './document.ts';

export type StageNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type StageStatus = 'pending' | 'in_review' | 'approved' | 'saved_to_drive';

export interface DriveSavedRecord {
  id: string;
  fileId: string;
  name: string;
  webViewLink: string;
  folderPath: string;
  stageNumber: StageNumber;
  weekNumber?: number;
  fileFormat: 'gdoc' | 'pptx' | 'gslides' | 'docx' | 'md';
  savedAt: string;
}

export interface DriveSettings {
  rootFolderId: string;
  rootFolderInput: string;
  customClientId: string;
}

/* ============================================================
   STAGE 3: CLO / LO / SLO & KSEC 15-WEEK MAPPING
   ============================================================ */
export interface Stage3CloEntry {
  id: string;
  code: string;
  ksecDomain?: string;
  description: string;
  ploMapping: string;
  weightPercentage: string;
  assessmentWeeks: string;
}

export interface Stage3LoEntry {
  id: string;
  code: string;
  domain: string;
  ksecCategory?: string;
  description: string;
  relatedCloCodes: string;
}

export interface Stage3SloEntry {
  id: string;
  code: string;
  weekNumber: number;
  ksecCategory?: string;
  bloomLevel: string;
  description: string;
  measurableVerb: string;
  relatedLoCodes: string;
  isAiDraft?: boolean;
}

export interface Stage3KsecAnalysisRow {
  id: string;
  ksecCategory: string;
  cloItems: string[];
  loItems: string[];
  sloItems: string[];
  relatedWeeks: string;
}

export interface Stage3KsecGapAnalysis {
  ethicsCoverageStatus: string;
  characterCoverageStatus: string;
  missingDataNotice: string;
  recommendations: string[];
}

export interface Stage3MappingRow {
  id: string;
  weekNumber: number;
  weekLabel: string;
  topic: string;
  ksecDomains?: string[];
  cloItems: string[];
  loItems: string[];
  sloItems: string[];
  assessmentMethods: string[];
  alignmentNote: string;
}

export interface Stage3CloLoSloKsecRow {
  id: string;
  clo: string;
  lo: string;
  slo: string;
  ksecK: boolean;
  ksecS: boolean;
  ksecE: boolean;
  ksecC: boolean;
  ksecNote?: string;
  relatedWeek?: string;
  assessmentMethod?: string;
}

export interface Stage3MappingData {
  courseSummary: string;
  ksecAnalysis?: Stage3KsecAnalysisRow[];
  cloLoSloKsecMatrix?: Stage3CloLoSloKsecRow[];
  clos: Stage3CloEntry[];
  los: Stage3LoEntry[];
  slos: Stage3SloEntry[];
  mappings: Stage3MappingRow[];
  ksecGapAnalysis?: Stage3KsecGapAnalysis;
  summaryNote: string;
  generatedAt: string;
}

export function parseKsecFlagsFromText(rawText: string): {
  ksecK: boolean;
  ksecS: boolean;
  ksecE: boolean;
  ksecC: boolean;
} {
  const text = String(rawText || '');
  const ksecK = /(?:^|[\s,;/|(\[-])K(?:$|[\s,;/|)\]-–—:])|Knowledge|ด้านความรู้|ความรู้/i.test(text);
  const ksecS = /(?:^|[\s,;/|(\[-])S(?:$|[\s,;/|)\]-–—:])|Skills?|ด้านทักษะ|ทักษะ/i.test(text);
  const ksecE = /(?:^|[\s,;/|(\[-])E(?:$|[\s,;/|)\]-–—:])|Ethics?|ด้านจริยธรรม|จริยธรรม|คุณธรรม/i.test(text);
  const ksecC =
    /(?:^|[\s,;/|(\[-])C(?:$|[\s,;/|)\]-–—:])|Character|ด้านลักษณะบุคคล|ลักษณะบุคคล|คุณลักษณะ/i.test(text);
  if (!ksecK && !ksecS && !ksecE && !ksecC) {
    return { ksecK: true, ksecS: false, ksecE: false, ksecC: false };
  }
  return { ksecK, ksecS, ksecE, ksecC };
}

export function formatKsecSummaryLabel(row: {
  ksecK: boolean;
  ksecS: boolean;
  ksecE: boolean;
  ksecC: boolean;
  ksecNote?: string;
}): string {
  const parts: string[] = [];
  if (row.ksecK) parts.push('K (ความรู้)');
  if (row.ksecS) parts.push('S (ทักษะ)');
  if (row.ksecE) parts.push('E (จริยธรรม)');
  if (row.ksecC) parts.push('C (ลักษณะบุคคล)');
  const base = parts.join(', ') || '-';
  return row.ksecNote && row.ksecNote.trim() ? `${base} — ${row.ksecNote.trim()}` : base;
}

export function deriveCloLoSloKsecMatrix(data: Stage3MappingData): Stage3CloLoSloKsecRow[] {
  const clos = data.clos || [];
  const los = data.los || [];
  const slos = data.slos || [];
  const mappings = data.mappings || [];

  const formatCloText = (c: Stage3CloEntry) =>
    c.description ? `${c.code}: ${c.description}` : c.code;
  const formatLoText = (l: Stage3LoEntry) =>
    l.description ? `${l.code}: ${l.description}` : l.code;
  const formatSloText = (s: Stage3SloEntry) => {
    const draftPrefix = s.isAiDraft && !s.description.includes('[ร่างโดย AI]') ? '[ร่างโดย AI] ' : '';
    return s.description ? `${s.code}: ${draftPrefix}${s.description}` : s.code;
  };

  const rows: Stage3CloLoSloKsecRow[] = [];

  if (slos.length > 0) {
    slos.forEach((slo, idx) => {
      const relatedLoTokens = (slo.relatedLoCodes || '')
        .split(/[,;/\s]+/)
        .map((t) => t.trim().toUpperCase())
        .filter(Boolean);

      const matchedLo =
        los.find((l) => relatedLoTokens.includes(l.code.trim().toUpperCase())) ||
        los.find((l) => (slo.relatedLoCodes || '').toUpperCase().includes(l.code.trim().toUpperCase())) ||
        los[idx % Math.max(los.length, 1)];

      const relatedCloTokens = (matchedLo?.relatedCloCodes || '')
        .split(/[,;/\s]+/)
        .map((t) => t.trim().toUpperCase())
        .filter(Boolean);

      const matchedClo =
        clos.find((c) => relatedCloTokens.includes(c.code.trim().toUpperCase())) ||
        clos.find((c) =>
          (matchedLo?.relatedCloCodes || '').toUpperCase().includes(c.code.trim().toUpperCase())
        ) ||
        clos[idx % Math.max(clos.length, 1)];

      const weekMap = mappings.find((m) => m.weekNumber === slo.weekNumber);

      const combinedKsecText = [
        slo.ksecCategory,
        matchedLo?.ksecCategory,
        matchedLo?.domain,
        matchedClo?.ksecDomain,
        ...(weekMap?.ksecDomains || []),
      ]
        .filter(Boolean)
        .join(' | ');

      const flags = parseKsecFlagsFromText(combinedKsecText);

      rows.push({
        id: `rel-derived-${idx + 1}`,
        clo: matchedClo ? formatCloText(matchedClo) : slo.relatedLoCodes || 'CLO1',
        lo: matchedLo ? formatLoText(matchedLo) : slo.relatedLoCodes || 'LO1',
        slo: formatSloText(slo),
        ksecK: flags.ksecK,
        ksecS: flags.ksecS,
        ksecE: flags.ksecE,
        ksecC: flags.ksecC,
        ksecNote: slo.bloomLevel ? `Bloom: ${slo.bloomLevel}` : '',
        relatedWeek: weekMap
          ? `${weekMap.weekLabel}${weekMap.topic ? ` (${weekMap.topic})` : ''}`
          : `สัปดาห์ที่ ${slo.weekNumber || idx + 1}`,
        assessmentMethod:
          weekMap && weekMap.assessmentMethods.length > 0
            ? weekMap.assessmentMethods.join(', ')
            : matchedClo?.assessmentWeeks || '',
      });
    });
  } else if (mappings.length > 0) {
    mappings.forEach((m, idx) => {
      const flags = parseKsecFlagsFromText((m.ksecDomains || []).join(' | '));
      rows.push({
        id: `rel-map-${idx + 1}`,
        clo: m.cloItems.join('\n') || '-',
        lo: m.loItems.join('\n') || '-',
        slo: m.sloItems.join('\n') || '-',
        ksecK: flags.ksecK,
        ksecS: flags.ksecS,
        ksecE: flags.ksecE,
        ksecC: flags.ksecC,
        ksecNote: '',
        relatedWeek: `${m.weekLabel}${m.topic ? ` (${m.topic})` : ''}`,
        assessmentMethod: m.assessmentMethods.join(', ') || '-',
      });
    });
  }

  return rows;
}

export function getEffectiveCloLoSloKsecMatrix(data: Stage3MappingData): Stage3CloLoSloKsecRow[] {
  if (Array.isArray(data.cloLoSloKsecMatrix) && data.cloLoSloKsecMatrix.length > 0) {
    return data.cloLoSloKsecMatrix;
  }
  return deriveCloLoSloKsecMatrix(data);
}

/* ============================================================
   STAGE 4: MASTER COURSE CONTENT OUTLINE
   ============================================================ */
export interface Stage4ModuleItem {
  id: string;
  weekNumber: number;
  weekLabel: string;
  moduleTitle: string;
  coreConcepts: string[];
  alignedCodes: string;
  keyTakeaway: string;
}

export interface Stage4CourseOutlineData {
  courseTitle: string;
  executiveOverview: string;
  generationalStrategy: {
    genX: string;
    genY: string;
    genZ: string;
  };
  pedagogicalApproach: string;
  modules: Stage4ModuleItem[];
  coreReferences: string[];
  markdownOverview: string;
  generatedAt: string;
}

/* ============================================================
   STAGE 6: PRESENTATION SLIDES (16:9) + CC0 + DESIGN PRESETS
   ============================================================ */
export type SlideLayoutType =
  | 'title'
  | 'two-column'
  | 'big-stat'
  | 'comparison-table'
  | 'split-screen'
  | 'card-grid'
  | 'process-steps'
  | 'dark-focus';

export type SlidePhaseType =
  | 'Intro & Hook'
  | 'Core Content'
  | 'Case Study & Workshop'
  | 'Wrap-up & Q&A';

export type SlideThemePresetId =
  | 'modern-academic'
  | 'academic-amber'
  | 'tech-navy'
  | 'corporate-gray'
  | 'genz-vibrant'
  | 'minimal-clean'
  | 'custom';

export type SlideOutlineTemplateId =
  | 'academic-obe'
  | 'tech-seminar'
  | 'corporate-gray'
  | 'standard-4phase';

export type SlideFontFamily = 'Kanit' | 'Prompt' | 'TH Sarabun New';

export interface SlideOutlineSection {
  id: string;
  title: string;
  phase: SlidePhaseType;
  slideCount: number;
  recommendedLayout: SlideLayoutType;
  description: string;
}

export interface SlideOutlineTemplateDefinition {
  id: SlideOutlineTemplateId;
  name: string;
  shortName: string;
  sourceLabel: string;
  description: string;
  defaultThemePreset: Exclude<SlideThemePresetId, 'custom'>;
  accentSwatches: [string, string, string];
  defaultSections: Array<{
    title: string;
    phase: SlidePhaseType;
    weight: number;
    recommendedLayout: SlideLayoutType;
    description: string;
  }>;
}

export const STAGE6_MAX_SLIDES = 90;
export const STAGE6_MIN_SLIDES = 5;
export const STAGE6_BODY_FONT_SIZE_PT = 16;

export interface SlideThemeConfig {
  presetId: SlideThemePresetId;
  primaryHex: string;
  accentHex: string;
  bgHex: string;
  surfaceHex: string;
  textHex: string;
  fontFamily: SlideFontFamily;
}

export interface SlideDesignConfig {
  audience: string;
  languageStyle?: string;
  bloomLevels?: string[];
  durationMinutes: number;
  targetSlideCount: number;
  outlineTemplateId?: SlideOutlineTemplateId;
  outlineSections?: SlideOutlineSection[];
  bodyFontSizePt?: number;
  theme: SlideThemeConfig;
}

export interface Cc0ImageCandidate {
  id: string;
  url: string;
  thumbUrl: string;
  title: string;
  credit: string;
  source: string;
  license: string;
}

export interface Stage6ParsedWeekOption {
  weekNumber: number;
  weekLabel: string;
  mainTopic: string;
  subtopics: string[];
}

export const SLIDE_THEME_PRESETS: Record<
  Exclude<SlideThemePresetId, 'custom'>,
  {
    name: string;
    subtitle: string;
    primaryHex: string;
    accentHex: string;
    bgHex: string;
    surfaceHex: string;
    textHex: string;
  }
> = {
  'modern-academic': {
    name: 'Modern Academic',
    subtitle: 'ขาว · น้ำเงินกรมท่า · ฟ้า',
    primaryHex: '#1E3A8A',
    accentHex: '#0284C7',
    bgHex: '#FFFFFF',
    surfaceHex: '#EFF6FF',
    textHex: '#0F172A',
  },
  'academic-amber': {
    name: 'Academic 3-Bar',
    subtitle: 'ขาว · ฟ้าสด · เหลืองอำพัน',
    primaryHex: '#0284C7',
    accentHex: '#F59E0B',
    bgHex: '#FFFFFF',
    surfaceHex: '#F0F9FF',
    textHex: '#0F172A',
  },
  'tech-navy': {
    name: 'Tech Seminar',
    subtitle: 'ฟ้าน้ำแข็ง · น้ำเงินเข้ม · กรมท่า',
    primaryHex: '#0B4A8B',
    accentHex: '#1D63B8',
    bgHex: '#F4F8FF',
    surfaceHex: '#E8F1FD',
    textHex: '#0A2540',
  },
  'corporate-gray': {
    name: 'Corporate Gray',
    subtitle: 'ขาว · เทาสเลท · เทาเข้มสุขุม',
    primaryHex: '#5F6B7A',
    accentHex: '#7C8794',
    bgHex: '#FFFFFF',
    surfaceHex: '#F1F3F5',
    textHex: '#334155',
  },
  'genz-vibrant': {
    name: 'Gen Z Vibrant',
    subtitle: 'ขาว · ชมพู · ส้ม · พาสเทล',
    primaryHex: '#DB2777',
    accentHex: '#F97316',
    bgHex: '#FFFFFF',
    surfaceHex: '#FDF2F8',
    textHex: '#1E1B4B',
  },
  'minimal-clean': {
    name: 'Minimal Clean',
    subtitle: 'ขาว · เทาอ่อน · เขียวมินต์',
    primaryHex: '#0F766E',
    accentHex: '#14B8A6',
    bgHex: '#FFFFFF',
    surfaceHex: '#F1F5F9',
    textHex: '#0F172A',
  },
};

export const SLIDE_OUTLINE_TEMPLATES: Record<
  SlideOutlineTemplateId,
  SlideOutlineTemplateDefinition
> = {
  'academic-obe': {
    id: 'academic-obe',
    name: 'วิชาการ 3 แถบสี (Academic OBE)',
    shortName: 'วิชาการ 3 แถบสี',
    sourceLabel: 'ต้นแบบจากสไลด์วิชาการ (แถบสีเหลือง-ฟ้า-น้ำเงิน + การ์ด LO + TL;DR)',
    description:
      'พื้นหลังขาวสะอาด ปกภาพกรอบสองสี การ์ด Learning Outcomes 3 ใบ กล่องสรุปสาระสำคัญ TL;DR การ์ดเปรียบเทียบคู่ และตัวเลขสถิติพร้อมแถบความคืบหน้า 3 สีด้านล่าง',
    defaultThemePreset: 'academic-amber',
    accentSwatches: ['#F59E0B', '#06B6D4', '#0284C7'],
    defaultSections: [
      {
        title: 'ปกบทเรียน (Title Cover)',
        phase: 'Intro & Hook',
        weight: 1,
        recommendedLayout: 'title',
        description: 'ชื่อรายวิชา หัวข้อหลักประจำสัปดาห์ กลุ่มผู้เรียน และผู้สอน พร้อมภาพประกอบกรอบสองสี',
      },
      {
        title: 'สิ่งที่จะได้รับเมื่อเรียนจบ (Learning Outcomes)',
        phase: 'Intro & Hook',
        weight: 2,
        recommendedLayout: 'card-grid',
        description: 'การ์ด 3 ใบแสดงผลลัพธ์การเรียนรู้ประจำสัปดาห์ (LO1, LO2, LO3) และภาพรวมการเชื่อมโยง',
      },
      {
        title: 'นิยามและหลักการสำคัญ (Core Definitions + TL;DR)',
        phase: 'Core Content',
        weight: 6,
        recommendedLayout: 'two-column',
        description: 'อธิบายความหมาย ทฤษฎี และประเด็นหลัก พร้อมกล่องสรุปสาระสำคัญ (TL;DR) และภาพประกอบ',
      },
      {
        title: 'เปรียบเทียบแนวคิด องค์ประกอบ และสมการความสัมพันธ์',
        phase: 'Core Content',
        weight: 6,
        recommendedLayout: 'card-grid',
        description: 'การ์ดคู่หรือการ์ดหมวดหมู่เปรียบเทียบวัตถุประสงค์ ประเภท และความสัมพันธ์ของแนวคิดหลัก',
      },
      {
        title: 'สถิติและโครงสร้างในบริบทจริง (Big Stat & Context)',
        phase: 'Core Content',
        weight: 5,
        recommendedLayout: 'big-stat',
        description: 'นำเสนอตัวเลขสำคัญ โครงสร้างจริงในประเทศไทย และบทบาทการประยุกต์ใช้',
      },
      {
        title: 'กรณีศึกษาและกระบวนการประยุกต์ใช้',
        phase: 'Case Study & Workshop',
        weight: 4,
        recommendedLayout: 'process-steps',
        description: 'ตัวอย่างสถานการณ์จริง ขั้นตอนการวิเคราะห์ และโจทย์ฝึกปฏิบัติตามระดับ Bloom',
      },
      {
        title: 'บทส่งท้ายและข้อคิดสำคัญ (Thank You & Key Quote)',
        phase: 'Wrap-up & Q&A',
        weight: 2,
        recommendedLayout: 'title',
        description: 'สรุปสาระสำคัญ คำคมสร้างแรงบันดาลใจ ช่องทางสอบถาม และปิดบทเรียน',
      },
    ],
  },
  'tech-seminar': {
    id: 'tech-seminar',
    name: 'สัมมนา & เวิร์กชอปดิจิทัล (Tech Seminar)',
    shortName: 'สัมมนา & เวิร์กชอป',
    sourceLabel: 'ต้นแบบจากสไลด์สัมมนา AI (การ์ด 6 ช่อง + ปัญหาพื้นเข้ม + Workshop 4 ขั้น)',
    description:
      'โทนฟ้าน้ำแข็งตัดน้ำเงินเข้ม มีหน้ากำหนดการ แนะนำผู้สอน 3 บล็อกสถิติใหญ่ หน้า Pain Points พื้นเข้ม การ์ดเนื้อหา 6 ช่อง กรณีศึกษา+บทเรียนที่ถอดได้ และ Workshop STEP 1–4 พร้อมป้ายเวลา',
    defaultThemePreset: 'tech-navy',
    accentSwatches: ['#0A2540', '#0B4A8B', '#60A5FA'],
    defaultSections: [
      {
        title: 'ปกหัวข้อการบรรยาย (Seminar Cover)',
        phase: 'Intro & Hook',
        weight: 1,
        recommendedLayout: 'title',
        description: 'หัวข้อใหญ่โทนดิจิทัล คำโปรยกลุ่มผู้เรียน และภาพประกอบแนวคิดหลัก',
      },
      {
        title: 'กำหนดการและแนะนำผู้สอน / ภาพรวมคาบเรียน',
        phase: 'Intro & Hook',
        weight: 2,
        recommendedLayout: 'split-screen',
        description: 'ตารางเวลาเรียนแต่ละช่วง แนะนำบริบทผู้สอน และความพร้อมก่อนเข้าสู่เนื้อหา',
      },
      {
        title: 'ทำไมเรื่องนี้จึงสำคัญตอนนี้? & สถิติเชิงลึก (Insights)',
        phase: 'Intro & Hook',
        weight: 3,
        recommendedLayout: 'big-stat',
        description: 'บล็อกสถิติสำคัญ 3 ตัวเลข แนวโน้ม และความเป็นไปได้ที่เกิดขึ้นจริงในอุตสาหกรรม',
      },
      {
        title: 'ปัญหาและความท้าทายที่พบในโลกจริง (Pain Points)',
        phase: 'Core Content',
        weight: 2,
        recommendedLayout: 'dark-focus',
        description: 'พื้นเข้มเน้น 3–4 ปัญหาหลักที่องค์กรหรือผู้เรียนต้องเผชิญเพื่อสร้างแรงจูงใจ',
      },
      {
        title: 'เนื้อหาหลักแบบโครงสร้างการ์ด (Core Modules Grid)',
        phase: 'Core Content',
        weight: 8,
        recommendedLayout: 'card-grid',
        description: 'แตกองค์ความรู้หลักเป็นชุดการ์ดหัวแถบสีน้ำเงินเข้ม อ่านง่าย เป็นระบบ ครบทุกหัวข้อย่อย',
      },
      {
        title: 'กรณีศึกษาจริงและบทเรียนที่ถอดได้ (Case Study & Lessons)',
        phase: 'Case Study & Workshop',
        weight: 4,
        recommendedLayout: 'split-screen',
        description: 'ฝั่งซ้ายพื้นเข้มสรุปเคสตัวอย่างจริง ฝั่งขวาถอดบทเรียนเป็นข้อ 1–5 พร้อมตัวชี้วัด',
      },
      {
        title: 'กิจกรรม Workshop 4 ขั้นตอน (STEP 1–4)',
        phase: 'Case Study & Workshop',
        weight: 4,
        recommendedLayout: 'process-steps',
        description: 'แบ่งกิจกรรมเป็น 4 ขั้นตอนชัดเจนพร้อมเวลาดำเนินการแต่ละขั้นและการนำเสนอแลกเปลี่ยน',
      },
      {
        title: 'ช่วงถาม-ตอบ (Q&A) และขอขอบคุณปิดการนำเสนอ',
        phase: 'Wrap-up & Q&A',
        weight: 2,
        recommendedLayout: 'title',
        description: 'เปิดช่วงถาม-ตอบ ระบุช่องทางติดต่อ และสไลด์ปิดการนำเสนออย่างเป็นทางการ',
      },
    ],
  },
  'corporate-gray': {
    id: 'corporate-gray',
    name: 'มินิมอลเทาสุขุม (Corporate Gray)',
    shortName: 'มินิมอลเทาสุขุม',
    sourceLabel: 'ต้นแบบจากสไลด์ Gray Theme (แถบเทา 4 คอลัมน์ + การ์ดซ้อนภาพ + Process Ribbon)',
    description:
      'พื้นขาวมินิมอลตัดแถบสีเทาสเลท ปกภาพเต็มเฟรมพร้อมแถบโปร่งแสง แถบ 4 เสาหลักสลับเฉดเทา การ์ดเข้มซ้อนทับภาพถ่าย รายการมีเส้นประคั่น และแถบกระบวนการ 4 ขั้นตอน',
    defaultThemePreset: 'corporate-gray',
    accentSwatches: ['#5F6B7A', '#7C8794', '#CBD5E1'],
    defaultSections: [
      {
        title: 'ปกนำเสนอภาพเต็มเฟรมแถบเทาโปร่งแสง (Hero Overlay)',
        phase: 'Intro & Hook',
        weight: 1,
        recommendedLayout: 'title',
        description: 'ภาพพื้นหลังเต็มเฟรมพร้อมแถบเทาสเลทคาดกลาง แสดงชื่อบทเรียนและรายวิชาอย่างสุขุม',
      },
      {
        title: 'บทนำและภาพรวมบริบท (Overview / About Topic)',
        phase: 'Intro & Hook',
        weight: 2,
        recommendedLayout: 'two-column',
        description: 'ภาพประกอบด้านซ้ายคู่กับข้อความอธิบายบริบทและขอบเขตเนื้อหาด้านขวา',
      },
      {
        title: 'โครงสร้าง 4 เสาหลัก (4-Pillar Slate Band)',
        phase: 'Core Content',
        weight: 5,
        recommendedLayout: 'card-grid',
        description: 'แถบแนวนอนแบ่งคอลัมน์สลับเฉดเทา 4 เสาหลัก แสดงแนวคิดสำคัญแต่ละด้านอย่างชัดเจน',
      },
      {
        title: 'กรณีศึกษา / โครงการเด่น (Overlapping Slate Card)',
        phase: 'Core Content',
        weight: 5,
        recommendedLayout: 'dark-focus',
        description: 'ภาพประกอบขนาดใหญ่ด้านซ้ายซ้อนทับด้วยการ์ดสีเทาเข้มด้านขวาพร้อมประเด็นวิเคราะห์',
      },
      {
        title: 'สาระสำคัญและข้อพิจารณาหลัก (Minimal Key Points)',
        phase: 'Core Content',
        weight: 4,
        recommendedLayout: 'two-column',
        description: 'สรุปข้อพิจารณาหลักแบบเรียบง่าย เว้นช่องไฟสบายตา อ่านชัดเจน',
      },
      {
        title: 'กระบวนการดำเนินงาน 4 ขั้นตอน (4-Step Process Ribbon)',
        phase: 'Case Study & Workshop',
        weight: 4,
        recommendedLayout: 'process-steps',
        description: 'แถบสีเทาด้านบนพร้อมวงกลมลำดับขั้นตอน 1–4 ชี้ลงสู่คำอธิบายกิจกรรมแต่ละขั้น',
      },
      {
        title: 'วิเคราะห์ข้อมูลและตารางเปรียบเทียบ (Data & Comparison)',
        phase: 'Case Study & Workshop',
        weight: 3,
        recommendedLayout: 'comparison-table',
        description: 'เปรียบเทียบตัวชี้วัด ข้อมูลเชิงปริมาณ และทางเลือกเชิงกลยุทธ์อย่างเป็นระบบ',
      },
      {
        title: 'สรุปข้อเสนอแนะและประเด็นสำคัญ (Executive Summary)',
        phase: 'Wrap-up & Q&A',
        weight: 2,
        recommendedLayout: 'big-stat',
        description: 'ตัวเลข/ข้อสรุปหลักพร้อมประเด็นนำไปประยุกต์ใช้จริงและคำถามปิดท้าย',
      },
    ],
  },
  'standard-4phase': {
    id: 'standard-4phase',
    name: 'มาตรฐาน 4 ช่วงการสอน (Standard 16:9)',
    shortName: 'มาตรฐาน 4 ช่วง',
    sourceLabel: 'โครงสร้างมาตรฐานของระบบ (Intro · Core · Workshop · Wrap-up)',
    description:
      'แบ่งการสอน 4 ช่วงอัตโนมัติ (Intro & Hook, Core Content, Case Study & Workshop, Wrap-up & Q&A) สลับเลย์เอาต์หลากหลายพร้อมภาพประกอบ CC0',
    defaultThemePreset: 'modern-academic',
    accentSwatches: ['#1E3A8A', '#0284C7', '#EFF6FF'],
    defaultSections: [
      {
        title: 'Intro & Hook (ปกบทเรียน + คำถามชวนคิด + เป้าหมาย SLO)',
        phase: 'Intro & Hook',
        weight: 3,
        recommendedLayout: 'title',
        description: 'เปิดคาบเรียนด้วยหน้าปก คำถามกระตุ้นความสนใจ และเป้าหมาย SLO ประจำสัปดาห์',
      },
      {
        title: 'Core Content (เนื้อหาหลักและทฤษฎีตามหัวข้อย่อย)',
        phase: 'Core Content',
        weight: 15,
        recommendedLayout: 'two-column',
        description: 'ถ่ายทอดเนื้อหาหลักครบทุกหัวข้อย่อย สลับ 2 คอลัมน์, Split-Screen, Big Stat และตาราง',
      },
      {
        title: 'Case Study & Workshop (กรณีศึกษาและกิจกรรมลงมือทำ)',
        phase: 'Case Study & Workshop',
        weight: 5,
        recommendedLayout: 'comparison-table',
        description: 'กรณีศึกษาจริง เปรียบเทียบแนวทาง และโจทย์เวิร์กชอปในชั้นเรียนตามระดับ Bloom',
      },
      {
        title: 'Wrap-up & Q&A (สรุป Key Takeaways และคำถามทบทวน)',
        phase: 'Wrap-up & Q&A',
        weight: 3,
        recommendedLayout: 'big-stat',
        description: 'สรุปประเด็นสำคัญ คำถามทบทวนความเข้าใจ และเปิดช่วงถาม-ตอบ',
      },
    ],
  },
};

export function buildScaledOutlineSections(
  templateId: SlideOutlineTemplateId,
  totalSlidesInput: number
): SlideOutlineSection[] {
  const totalSlides = Math.min(
    STAGE6_MAX_SLIDES,
    Math.max(STAGE6_MIN_SLIDES, Math.round(totalSlidesInput) || 26)
  );
  const template = SLIDE_OUTLINE_TEMPLATES[templateId] || SLIDE_OUTLINE_TEMPLATES['academic-obe'];
  const defs = template.defaultSections;

  // If totalSlides is smaller than the number of default sections, take the most essential subset
  const activeDefs =
    totalSlides < defs.length
      ? [
          defs[0],
          ...defs.slice(1, Math.max(2, totalSlides - 1)),
          defs[defs.length - 1],
        ].slice(0, totalSlides)
      : defs;

  const weightSum = activeDefs.reduce((acc, d) => acc + Math.max(1, d.weight), 0);
  const counts = activeDefs.map((d, idx) => {
    if (idx === 0 && d.recommendedLayout === 'title' && totalSlides >= 8) {
      return 1; // Keep cover slide as 1 page when scaling
    }
    return Math.max(1, Math.round((d.weight / weightSum) * totalSlides));
  });

  // Reconcile rounding difference so sum === totalSlides exactly
  let currentSum = counts.reduce((a, b) => a + b, 0);
  const adjustableIndices = activeDefs
    .map((d, idx) => ({ idx, weight: d.weight, isCover: idx === 0 && d.recommendedLayout === 'title' }))
    .sort((a, b) => b.weight - a.weight);

  let guard = 0;
  while (currentSum !== totalSlides && guard < 200) {
    guard++;
    if (currentSum < totalSlides) {
      const target =
        adjustableIndices.find((item) => !item.isCover) || adjustableIndices[0];
      counts[target.idx] += 1;
      currentSum += 1;
    } else {
      const target = adjustableIndices.find((item) => counts[item.idx] > 1);
      if (!target) break;
      counts[target.idx] -= 1;
      currentSum -= 1;
    }
  }

  return activeDefs.map((d, idx) => ({
    id: `${templateId}-sec-${idx + 1}`,
    title: d.title,
    phase: d.phase,
    slideCount: counts[idx],
    recommendedLayout: d.recommendedLayout,
    description: d.description,
  }));
}

export interface SlideItem {
  id: string;
  slideNumber: number;
  phase?: SlidePhaseType;
  sectionTag: string;
  layout?: SlideLayoutType;
  title: string;
  bulletPoints: string[];
  visualCue: string;
  imageKeywords?: string;
  imageUrl?: string;
  imageCredit?: string;
  imageCaption?: string;
  bigStatValue?: string;
  bigStatLabel?: string;
  tableHeaders?: string[];
  tableRows?: string[][];
  speakerNotes: string;
  durationMinutes: number;
  alignedSlo: string;
}

export interface Stage6SlidesData {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  totalDurationMinutes: number;
  targetSlideCount: number;
  themeNote: string;
  designConfig?: SlideDesignConfig;
  slides: SlideItem[];
  generatedAt: string;
}

/* ============================================================
   STAGE 7: WEEKLY LESSON PLAN (90 MIN)
   ============================================================ */
export interface LessonPlanEntry {
  id: string;
  timeRange: string;
  durationMinutes: number;
  phase: string;
  topic: string;
  onsiteActivity: string;
  onlineActivity: string;
  mediaAndTools: string;
  alignedSlo: string;
  assessmentMethod: string;
}

export interface Stage7LessonPlanData {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  totalDurationMinutes: number;
  learningObjectives: string[];
  entries: LessonPlanEntry[];
  assessmentSummary: string;
  preparationChecklist: string[];
  generatedAt: string;
}

/* ============================================================
   STAGE 8: PRE-TEST & POST-TEST
   ============================================================ */
export type ExamDifficultyLabel = 'ง่าย' | 'ปานกลาง' | 'ยาก';

export interface Stage8QuestionConfig {
  easyCount: number;
  mediumCount: number;
  hardCount: number;
}

export interface ExamQuestion {
  id: string;
  questionNumber: number;
  type: 'mcq' | 'essay';
  difficulty?: ExamDifficultyLabel;
  sloCode: string;
  bloomLevel: string;
  prompt: string;
  choices: string[];
  correctAnswer: string;
  explanation: string;
  points: number;
}

export interface Stage8AssessmentData {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  instructions: string;
  questionConfig?: Stage8QuestionConfig;
  preTest: ExamQuestion[];
  postTest: ExamQuestion[];
  scoringGuide: string;
  generatedAt: string;
}

/* ============================================================
   STAGE 9: WEEKLY ACTIVE LEARNING ACTIVITY & RUBRIC
   ============================================================ */
export interface RubricCriterion {
  id: string;
  criterion: string;
  sloCode: string;
  weightPoints: number;
  excellent: string;
  good: string;
  fair: string;
  needsImprovement: string;
}

export interface Stage9ActivityData {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  activityTitle: string;
  activityType: string;
  groupMode: string;
  durationMinutes: number;
  alignedSloCodes: string[];
  scenarioOrPrompt: string;
  stepByStepInstructions: string[];
  worksheetTemplateMarkdown: string;
  rubric: RubricCriterion[];
  generatedAt: string;
}

/* ============================================================
   STAGE 10: VIDEO PRODUCTION PACKAGE
   ============================================================ */
export interface StoryboardScene {
  id: string;
  sceneNumber: number;
  timecode: string;
  shotType: 'Presenter' | 'Slide' | 'Split-Screen' | 'B-Roll' | 'Demo';
  visualDescription: string;
  onScreenText: string;
  narrationExcerpt: string;
}

export interface VideoClip {
  id: string;
  clipNumber: number;
  title: string;
  targetDurationMinutes: number;
  alignedSlo: string;
  avatarPromptNote: string;
  narrationScript: string;
  storyboard: StoryboardScene[];
}

export interface Stage10VideoPackageData {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  totalDurationMinutes: number;
  productionOverview: string;
  clips: VideoClip[];
  postProductionNotes: string;
  generatedAt: string;
}

/* ============================================================
   WEEKLY PRODUCTION CONTAINER (STAGE 5 - 10)
   ============================================================ */
export interface WeeklyStageBundle {
  weekNumber: number;
  stage5Textbook: TextbookGeneratedData | null;
  stage6Slides: Stage6SlidesData | null;
  stage7LessonPlan: Stage7LessonPlanData | null;
  stage8Assessment: Stage8AssessmentData | null;
  stage9Activity: Stage9ActivityData | null;
  stage10Video: Stage10VideoPackageData | null;
  statuses: Record<5 | 6 | 7 | 8 | 9 | 10, StageStatus>;
}

/* ============================================================
   COMPLETE STUDIO PROJECT STATE (LOCALSTORAGE PERSISTED)
   ============================================================ */
export interface StudioProjectState {
  version: number;
  updatedAt: string;
  activeStage: StageNumber;
  selectedWeek: number;
  tqfFileName: string;
  syllabusFileName: string;
  tqfData: TqfExtractedData | null;
  syllabusData: SyllabusExtractedData | null;
  stage3Mapping: Stage3MappingData | null;
  stage4Outline: Stage4CourseOutlineData | null;
  globalStatuses: Record<1 | 2 | 3 | 4, StageStatus>;
  weeklyData: Record<number, WeeklyStageBundle>;
  driveRecords: DriveSavedRecord[];
  driveSettings: DriveSettings;
}

export interface StageMetaDefinition {
  stage: StageNumber;
  shortTitle: string;
  title: string;
  subtitle: string;
  group: 'course' | 'weekly';
  hasDriveSave: boolean;
}

export const STUDIO_STAGES: StageMetaDefinition[] = [
  {
    stage: 1,
    shortTitle: 'Upload มคอ.',
    title: 'ขั้นตอนที่ 1: อัปโหลดเอกสาร มคอ.3',
    subtitle: 'สกัดโครงสร้างรายวิชา CLO, LO และแผนการสอนด้วย Gemini Multimodal',
    group: 'course',
    hasDriveSave: false,
  },
  {
    stage: 2,
    shortTitle: 'Upload Course Schedule',
    title: 'ขั้นตอนที่ 2: อัปโหลด Course Schedule',
    subtitle: 'สกัดแผนจัดการเรียนรู้รายสัปดาห์ 1–15 พร้อมตรวจสอบความสอดคล้องกับ มคอ.3',
    group: 'course',
    hasDriveSave: false,
  },
  {
    stage: 3,
    shortTitle: 'ตาราง CLO / LO / SLO & Mapping',
    title: 'ขั้นตอนที่ 3: ตาราง CLO, LO, SLO และ Mapping',
    subtitle: 'ตาราง CLO · ตาราง LO · ตาราง SLO (Bloom) · ตาราง Mapping ครบ 15 สัปดาห์',
    group: 'course',
    hasDriveSave: true,
  },
  {
    stage: 4,
    shortTitle: 'สร้างเนื้อหาการสอน (ภาพรวม)',
    title: 'ขั้นตอนที่ 4: โครงสร้างเนื้อหาการสอนภาพรวมทั้งรายวิชา',
    subtitle: 'Master Course Content Outline · แนวทางสื่อสาร Gen X / Y / Z · แหล่งอ้างอิงหลัก',
    group: 'course',
    hasDriveSave: true,
  },
  {
    stage: 5,
    shortTitle: 'เนื้อหาแต่ละสัปดาห์ (20+ หน้า)',
    title: 'ขั้นตอนที่ 5: สร้างเอกสารประกอบการสอนประจำสัปดาห์',
    subtitle: 'เนื้อหาละเอียด ≥ 90 นาที · เป้าหมาย ≥ 20 หน้า A4 · ภาพประกอบ 4–6 ภาพ · APA 7th ≥ 10 แหล่ง',
    group: 'weekly',
    hasDriveSave: true,
  },
  {
    stage: 6,
    shortTitle: 'สไลด์เนื้อหา (16:9)',
    title: 'ขั้นตอนที่ 6: สร้างสไลด์ประกอบการสอน 16:9',
    subtitle: 'โครงสร้างสไลด์ 90 นาที · Bullet Points กระชับ · Visual Cue · Speaker Notes · ส่งออก .pptx',
    group: 'weekly',
    hasDriveSave: true,
  },
  {
    stage: 7,
    shortTitle: 'แผนการสอนรายสัปดาห์',
    title: 'ขั้นตอนที่ 7: สร้างแผนการสอนประจำสัปดาห์ (90 นาที)',
    subtitle: 'ตารางบริหารเวลารายนาที · กิจกรรม On-site / Online · สื่อการสอน · SLO และการประเมินผล',
    group: 'weekly',
    hasDriveSave: true,
  },
  {
    stage: 8,
    shortTitle: 'คำถามก่อน และ หลัง',
    title: 'ขั้นตอนที่ 8: ชุดข้อสอบ Pre-test และ Post-test',
    subtitle: 'ข้อสอบคู่ขนาน (ปรนัย + อัตนัย) พร้อมเฉลย คำอธิบายเหตุผล และรหัส SLO กำกับทุกข้อ',
    group: 'weekly',
    hasDriveSave: true,
  },
  {
    stage: 9,
    shortTitle: 'กิจกรรมรายสัปดาห์',
    title: 'ขั้นตอนที่ 9: กิจกรรม Active Learning & ใบงาน + รูบริก',
    subtitle: 'กิจกรรม PBL / Case / Workshop · ใบงานแม่แบบ (Worksheet) · Scoring Rubric เชื่อมโยง SLO',
    group: 'weekly',
    hasDriveSave: true,
  },
  {
    stage: 10,
    shortTitle: 'จัดทำวิดีโอ & สรุปผล',
    title: 'ขั้นตอนที่ 10: ชุดผลิตวิดีโอการสอน & สรุปผลประจำสัปดาห์',
    subtitle: 'บทพูดบรรยาย Micro-learning (AI Avatar) · Storyboard & Cut Scenes · Summary Dashboard',
    group: 'weekly',
    hasDriveSave: true,
  },
];

export function createEmptyWeeklyBundle(weekNumber: number): WeeklyStageBundle {
  return {
    weekNumber,
    stage5Textbook: null,
    stage6Slides: null,
    stage7LessonPlan: null,
    stage8Assessment: null,
    stage9Activity: null,
    stage10Video: null,
    statuses: {
      5: 'pending',
      6: 'pending',
      7: 'pending',
      8: 'pending',
      9: 'pending',
      10: 'pending',
    },
  };
}
