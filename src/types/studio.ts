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
  fileFormat: 'gdoc' | 'gsheet' | 'pptx' | 'gslides' | 'docx' | 'md' | 'media' | 'csv' | 'txt';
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

export interface Stage3TemplateLoItem {
  id: string;
  code: string;
  description: string;
}

export interface Stage3TemplateSloItem {
  id: string;
  code: string;
  description: string;
  ksec: string;
}

export interface Stage3TemplateSessionRow {
  id: string;
  weekNumber: number;
  contentGroup: string;
  commonCampusTopics: string;
  cloCodes: string;
  loCode: string;
  loDescription: string;
  loItems?: Stage3TemplateLoItem[];
  sloItems: Stage3TemplateSloItem[];
}

export interface Stage3TemplateCloSummaryLoItem {
  loCode: string;
  loDescription: string;
  sloBulletLine: string;
  sloItems: Stage3TemplateSloItem[];
  weekNumber: number;
}

export interface Stage3TemplateCloSummaryGroup {
  cloCode: string;
  cloDescription: string;
  loItems: Stage3TemplateCloSummaryLoItem[];
}

export interface Stage3MappingData {
  courseSummary: string;
  templateDocumentCourseTitle?: string;
  templateDocumentTeachingCountLabel?: string;
  templateDocumentSubtitleNote?: string;
  templateSessionPlan?: Stage3TemplateSessionRow[];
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

export function formatShortKsecCode(rawText: string): string {
  const flags = parseKsecFlagsFromText(rawText);
  const codes: string[] = [];
  if (flags.ksecK) codes.push('K');
  if (flags.ksecS) codes.push('S');
  if (flags.ksecE) codes.push('E');
  if (flags.ksecC) codes.push('C');
  return codes.join(', ') || 'K';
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

export const BUS22667_TEMPLATE_CLOS: Array<{ code: string; description: string }> = [
  {
    code: 'CLO1',
    description: 'อธิบายความรู้พื้นฐานเกี่ยวกับกฎหมายธุรกิจและภาษีอากร',
  },
  {
    code: 'CLO2',
    description: 'อธิบายหลักเกณฑ์และวิธีจัดเก็บภาษีอากรประเภทต่าง ๆ ที่ใช้บังคับ',
  },
  {
    code: 'CLO3',
    description: 'คำนวณภาษี กรอกและยื่นแบบแสดงรายการ และชำระภาษีอากรได้',
  },
];

export const BUS22667_TEMPLATE_SESSIONS: Stage3TemplateSessionRow[] = [
  {
    id: 'bus22667-w1',
    weekNumber: 1,
    contentGroup: 'ปฐมนิเทศและความรู้เบื้องต้น',
    commonCampusTopics: 'แนะนำรายวิชา โครงสร้าง และความรู้ทั่วไปเกี่ยวกับกฎหมายธุรกิจ',
    cloCodes: 'CLO1',
    loCode: 'LO1',
    loDescription: 'อธิบายโครงสร้างรายวิชาและความรู้ทั่วไปเกี่ยวกับกฎหมายธุรกิจ',
    sloItems: [
      {
        id: 'bus22667-slo-1-1',
        code: 'SLO1.1',
        description: 'เข้าใจข้อตกลง มคอ.3 เกณฑ์คะแนน และวิธีการเรียนการสอน',
        ksec: 'K, C',
      },
      {
        id: 'bus22667-slo-1-2',
        code: 'SLO1.2',
        description: 'อธิบายความหมาย ที่มา และความสำคัญของกฎหมายต่อการดำเนินธุรกิจ',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-1-3',
        code: 'SLO1.3',
        description: 'อธิบายระบบกฎหมายและการบังคับใช้กฎหมายที่นักบริหารควรรู้',
        ksec: 'K, E',
      },
    ],
  },
  {
    id: 'bus22667-w2',
    weekNumber: 2,
    contentGroup: 'รูปแบบองค์กรธุรกิจ',
    commonCampusTopics: 'รูปแบบองค์กรธุรกิจ การเลือกรูปแบบ ห้างหุ้นส่วน และบริษัทจำกัด',
    cloCodes: 'CLO1',
    loCode: 'LO2',
    loDescription: 'จำแนกรูปแบบและหลักเกณฑ์การจัดตั้งองค์กรธุรกิจ',
    sloItems: [
      {
        id: 'bus22667-slo-2-1',
        code: 'SLO2.1',
        description: 'จำแนกประเภทและลักษณะขององค์กรธุรกิจ (วิสาหกิจชุมชน, SME, มหาชน)',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-2-2',
        code: 'SLO2.2',
        description: 'อธิบายหลักเกณฑ์การจัดตั้งและความรับผิดชอบของห้างหุ้นส่วนและบริษัทจำกัด',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-2-3',
        code: 'SLO2.3',
        description: 'วิเคราะห์ปัจจัยและกฎหมายที่เกี่ยวข้องในการเลือกรูปแบบองค์กรธุรกิจ',
        ksec: 'K, S',
      },
    ],
  },
  {
    id: 'bus22667-w3',
    weekNumber: 3,
    contentGroup: 'นิติกรรมและสัญญา',
    commonCampusTopics: 'หลักกฎหมายนิติกรรมและสัญญา กฎหมายว่าด้วยทรัพย์',
    cloCodes: 'CLO1',
    loCode: 'LO3',
    loDescription: 'อธิบายหลักกฎหมายนิติกรรม สัญญา และกฎหมายว่าด้วยทรัพย์',
    sloItems: [
      {
        id: 'bus22667-slo-3-1',
        code: 'SLO3.1',
        description: 'อธิบายองค์ประกอบและความสมบูรณ์ของนิติกรรม (โมฆะและโมฆียะ)',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-3-2',
        code: 'SLO3.2',
        description: 'อธิบายหลักการเกิดสัญญาทั่วไปและข้อสัญญาที่ไม่เป็นธรรมในทางธุรกิจ',
        ksec: 'K, E',
      },
      {
        id: 'bus22667-slo-3-3',
        code: 'SLO3.3',
        description: 'อธิบายสิทธิและหน้าที่ตามกฎหมายว่าด้วยทรัพย์สินและทรัพยสิทธิ',
        ksec: 'K',
      },
    ],
  },
  {
    id: 'bus22667-w4',
    weekNumber: 4,
    contentGroup: 'เอกเทศสัญญาที่สำคัญ',
    commonCampusTopics:
      'สัญญาเฉพาะเรื่อง: ซื้อขาย แลกเปลี่ยน ให้ ค้ำประกัน จำนอง จำนำ เช่าทรัพย์ เช่าซื้อ จ้างแรงงาน จ้างทำของ และตั๋วสัญญาใช้เงิน',
    cloCodes: 'CLO1',
    loCode: 'LO4',
    loDescription: 'อธิบายหลักกฎหมายเอกเทศสัญญาที่สำคัญในทางธุรกิจ',
    sloItems: [
      {
        id: 'bus22667-slo-4-1',
        code: 'SLO4.1',
        description: 'อธิบายลักษณะสัญญาซื้อขาย แลกเปลี่ยน ให้ และการโอนกรรมสิทธิ์',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-4-2',
        code: 'SLO4.2',
        description: 'อธิบายลักษณะสัญญาค้ำประกัน จำนอง จำนำ เช่าทรัพย์ และเช่าซื้อ',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-4-3',
        code: 'SLO4.3',
        description: 'อธิบายลักษณะสัญญาจ้างทำของ ตัวแทน นายหน้า และตั๋วสัญญาใช้เงิน',
        ksec: 'K',
      },
    ],
  },
  {
    id: 'bus22667-w5',
    weekNumber: 5,
    contentGroup: 'กฎหมายแรงงานและประกันสังคม',
    commonCampusTopics: 'กฎหมายแรงงาน การคุ้มครองแรงงาน และระบบประกันสังคม',
    cloCodes: 'CLO1',
    loCode: 'LO5',
    loDescription: 'อธิบายกฎหมายแรงงาน การคุ้มครองแรงงาน และระบบประกันสังคม',
    sloItems: [
      {
        id: 'bus22667-slo-5-1',
        code: 'SLO5.1',
        description: 'อธิบายกฎหมายคุ้มครองแรงงาน (ค่าจ้าง วันหยุด เวลาทำงาน การเลิกจ้าง)',
        ksec: 'K, E',
      },
      {
        id: 'bus22667-slo-5-2',
        code: 'SLO5.2',
        description: 'อธิบายกฎหมายแรงงานสัมพันธ์และแนวทางการระงับข้อพิพาทแรงงาน',
        ksec: 'K, S',
      },
      {
        id: 'bus22667-slo-5-3',
        code: 'SLO5.3',
        description:
          'อธิบายสิทธิประโยชน์และหน้าที่ของนายจ้างและลูกจ้างตามระบบกองทุนประกันสังคมและกองทุนเงินทดแทน',
        ksec: 'K, E',
      },
    ],
  },
  {
    id: 'bus22667-w6',
    weekNumber: 6,
    contentGroup: 'ทรัพย์สินทางปัญญา',
    commonCampusTopics:
      'ลิขสิทธิ์และทรัพย์สินทางอุตสาหกรรม: สิทธิบัตร อนุสิทธิบัตร เครื่องหมายการค้า ความลับทางการค้า สิ่งบ่งชี้ทางภูมิศาสตร์ และแบบผังภูมิของวงจรรวม',
    cloCodes: 'CLO1',
    loCode: 'LO6',
    loDescription: 'อธิบายกฎหมายทรัพย์สินทางปัญญาและทรัพย์สินทางอุตสาหกรรม',
    sloItems: [
      {
        id: 'bus22667-slo-6-1',
        code: 'SLO6.1',
        description: 'อธิบายกฎหมายลิขสิทธิ์และการคุ้มครองผลงานสร้างสรรค์',
        ksec: 'K, E',
      },
      {
        id: 'bus22667-slo-6-2',
        code: 'SLO6.2',
        description: 'จำแนกความแตกต่างของสิทธิบัตร อนุสิทธิบัตร และเครื่องหมายการค้า',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-6-3',
        code: 'SLO6.3',
        description: 'อธิบายการคุ้มครองความลับทางการค้า สิ่งบ่งชี้ทางภูมิศาสตร์ และผังภูมิวงจรรวม',
        ksec: 'K, E',
      },
    ],
  },
  {
    id: 'bus22667-w7',
    weekNumber: 7,
    contentGroup: 'กฎหมายธุรกิจดิจิทัลและ พ.ร.บ. คอมพิวเตอร์',
    commonCampusTopics: 'กฎหมายธุรกิจดิจิทัล และ พ.ร.บ. คอมพิวเตอร์',
    cloCodes: 'CLO1',
    loCode: 'LO7',
    loDescription: 'อธิบายกฎหมายธุรกิจดิจิทัล พ.ร.บ. คอมพิวเตอร์ และ PDPA',
    sloItems: [
      {
        id: 'bus22667-slo-7-1',
        code: 'SLO7.1',
        description: 'อธิบายกฎหมายว่าด้วยธุรกรรมทางอิเล็กทรอนิกส์และลายมือชื่อดิจิทัล',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-7-2',
        code: 'SLO7.2',
        description: 'อธิบาย พ.ร.บ. คอมพิวเตอร์และการรักษาความมั่นคงปลอดภัยไซเบอร์',
        ksec: 'K, E',
      },
      {
        id: 'bus22667-slo-7-3',
        code: 'SLO7.3',
        description: 'อธิบาย พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล (PDPA) สำหรับผู้ประกอบการธุรกิจ',
        ksec: 'K, E',
      },
    ],
  },
  {
    id: 'bus22667-w8',
    weekNumber: 8,
    contentGroup: 'ทบทวนครึ่งแรก / ทดสอบย่อย',
    commonCampusTopics: 'สรุปเนื้อหากฎหมายธุรกิจและจัดทดสอบย่อยครั้งที่ 1 (อิงตามโมเดลบางเขน)',
    cloCodes: 'CLO1',
    loCode: 'LO8',
    loDescription: 'สรุปและประยุกต์ใช้ความรู้กฎหมายธุรกิจกับกรณีศึกษา',
    sloItems: [
      {
        id: 'bus22667-slo-8-1',
        code: 'SLO8.1',
        description: 'สรุปประเด็นสำคัญและข้อกฎหมายธุรกิจจากครั้งที่ 1–7',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-8-2',
        code: 'SLO8.2',
        description: 'วิเคราะห์กรณีศึกษาทางกฎหมายธุรกิจ (Case Study)',
        ksec: 'K, S',
      },
      {
        id: 'bus22667-slo-8-3',
        code: 'SLO8.3',
        description: 'ประเมินผลการเรียนรู้กฎหมายธุรกิจผ่านการทดสอบย่อยครั้งที่ 1 (Quiz 1)',
        ksec: 'K, C',
      },
    ],
  },
  {
    id: 'bus22667-w9',
    weekNumber: 9,
    contentGroup: 'โครงสร้างกฎหมายภาษีอากร',
    commonCampusTopics: 'บทบาท ความสำคัญ โครงสร้าง และความรู้เบื้องต้นเกี่ยวกับภาษีอากร',
    cloCodes: 'CLO1, CLO2',
    loCode: 'LO9',
    loDescription: 'อธิบายบทบาท โครงสร้าง และหลักเกณฑ์เบื้องต้นของกฎหมายภาษีอากร',
    sloItems: [
      {
        id: 'bus22667-slo-9-1',
        code: 'SLO9.1',
        description: 'อธิบายความหมาย วัตถุประสงค์ และบทบาทของภาษีต่อเศรษฐกิจประเทศ',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-9-2',
        code: 'SLO9.2',
        description: 'จำแนกโครงสร้างระบบภาษีอากรและประเภทของภาษี (ทางตรงและทางอ้อม)',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-9-3',
        code: 'SLO9.3',
        description: 'อธิบายสิทธิ หน้าที่ และกระบวนการทางกฎหมายของผู้เสียภาษีอากร',
        ksec: 'K, E',
      },
    ],
  },
  {
    id: 'bus22667-w10',
    weekNumber: 10,
    contentGroup: 'ภาษีเงินได้บุคคลธรรมดา',
    commonCampusTopics: 'การคำนวณภาษีเงินได้บุคคลธรรมดาและแนวคิดการวางแผนภาษี',
    cloCodes: 'CLO2, CLO3',
    loCode: 'LO10',
    loDescription: 'อธิบายหลักเกณฑ์ คำนวณ และวางแผนภาษีเงินได้บุคคลธรรมดา',
    sloItems: [
      {
        id: 'bus22667-slo-10-1',
        code: 'SLO10.1',
        description: 'อธิบายแหล่งเงินได้ หน่วยภาษี และประเภทเงินได้พึงประเมิน (มาตรา 40)',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-10-2',
        code: 'SLO10.2',
        description: 'คำนวณการหักค่าใช้จ่าย ค่าลดหย่อน และภาษีเงินได้บุคคลธรรมดา',
        ksec: 'K, S',
      },
      {
        id: 'bus22667-slo-10-3',
        code: 'SLO10.3',
        description: 'ประยุกต์ใช้แนวคิดและสิทธิประโยชน์ในการวางแผนภาษีบุคคลธรรมดา',
        ksec: 'K, S, E',
      },
    ],
  },
  {
    id: 'bus22667-w11',
    weekNumber: 11,
    contentGroup: 'ภาษีเงินได้นิติบุคคลและภาษีธุรกิจดิจิทัล',
    commonCampusTopics: 'ภาษีเงินได้นิติบุคคลและภาษีเงินได้จากธุรกิจแพลตฟอร์ม',
    cloCodes: 'CLO2, CLO3',
    loCode: 'LO11',
    loDescription: 'อธิบายหลักเกณฑ์และคำนวณภาษีเงินได้นิติบุคคลและธุรกิจดิจิทัล',
    sloItems: [
      {
        id: 'bus22667-slo-11-1',
        code: 'SLO11.1',
        description: 'อธิบายผู้มีหน้าที่เสียภาษีเงินได้นิติบุคคลและฐานภาษี (กำไรสุทธิ, ยอดรายรับ)',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-11-2',
        code: 'SLO11.2',
        description: 'คำนวณกำไรสุทธิทางภาษีตามเงื่อนไขประมวลรัษฎากร',
        ksec: 'K, S',
      },
      {
        id: 'bus22667-slo-11-3',
        code: 'SLO11.3',
        description: 'อธิบายแนวทางการจัดเก็บภาษีเงินได้จากธุรกิจแพลตฟอร์มและ e-Commerce',
        ksec: 'K',
      },
    ],
  },
  {
    id: 'bus22667-w12',
    weekNumber: 12,
    contentGroup: 'ภาษีมูลค่าเพิ่ม',
    commonCampusTopics: 'ภาษีมูลค่าเพิ่ม (VAT) สำหรับการประกอบธุรกิจ',
    cloCodes: 'CLO2, CLO3',
    loCode: 'LO12',
    loDescription: 'อธิบายหลักเกณฑ์ คำนวณ และจัดทำเอกสารภาษีมูลค่าเพิ่ม (VAT)',
    sloItems: [
      {
        id: 'bus22667-slo-12-1',
        code: 'SLO12.1',
        description: 'อธิบายผู้มีหน้าที่เสียภาษี การจดทะเบียน และการยกเว้นภาษีมูลค่าเพิ่ม',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-12-2',
        code: 'SLO12.2',
        description: 'คำนวณภาษีมูลค่าเพิ่ม (ภาษีขาย - ภาษีซื้อ) และเลือกใช้อัตราภาษีได้อย่างถูกต้อง',
        ksec: 'K, S',
      },
      {
        id: 'bus22667-slo-12-3',
        code: 'SLO12.3',
        description: 'ปฏิบัติหน้าที่ในการออกใบกำกับภาษี รายงานภาษี และการจัดทำเอกสาร',
        ksec: 'K, S, E',
      },
    ],
  },
  {
    id: 'bus22667-w13',
    weekNumber: 13,
    contentGroup: 'ภาษีหัก ณ ที่จ่ายและภาษีอื่น ๆ',
    commonCampusTopics:
      'หลักเกณฑ์ วิธีการ และการจัดเก็บภาษีเงินได้หัก ณ ที่จ่าย ภาษีป้าย ภาษีที่ดินและสิ่งปลูกสร้าง และอากรแสตมป์',
    cloCodes: 'CLO2, CLO3',
    loCode: 'LO13',
    loDescription: 'อธิบายหลักเกณฑ์และคำนวณภาษีหัก ณ ที่จ่าย และภาษีอื่น ๆ',
    sloItems: [
      {
        id: 'bus22667-slo-13-1',
        code: 'SLO13.1',
        description: 'คำนวณและระบุอัตราการหักภาษี ณ ที่จ่ายตามประเภทเงินได้',
        ksec: 'K, S',
      },
      {
        id: 'bus22667-slo-13-2',
        code: 'SLO13.2',
        description: 'อธิบายกฎหมายและวิธีประเมินภาษีป้าย ภาษีที่ดินและสิ่งปลูกสร้างสำหรับธุรกิจ',
        ksec: 'K, S',
      },
      {
        id: 'bus22667-slo-13-3',
        code: 'SLO13.3',
        description: 'อธิบายหลักการตราสารที่ต้องเสียอากร วิธีการปิดแสตมป์ และข้อยกเว้น',
        ksec: 'K, S',
      },
    ],
  },
  {
    id: 'bus22667-w14',
    weekNumber: 14,
    contentGroup: 'ภาษีทางอ้อม',
    commonCampusTopics: 'ภาษีธุรกิจเฉพาะ ภาษีสรรพสามิต และภาษีศุลกากร',
    cloCodes: 'CLO2, CLO3',
    loCode: 'LO14',
    loDescription: 'อธิบายหลักเกณฑ์และคำนวณภาษีทางอ้อมเฉพาะประเภท',
    sloItems: [
      {
        id: 'bus22667-slo-14-1',
        code: 'SLO14.1',
        description: 'ระบุกิจการ อัตราภาษี และคำนวณภาษีธุรกิจเฉพาะ',
        ksec: 'K, S',
      },
      {
        id: 'bus22667-slo-14-2',
        code: 'SLO14.2',
        description: 'อธิบายโครงสร้างและการจัดเก็บภาษีสรรพสามิตสำหรับสินค้าและบริการเฉพาะ',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-14-3',
        code: 'SLO14.3',
        description: 'อธิบายกฎหมายศุลกากรเบื้องต้น พิธีการขาเข้า-ขาออก และพิกัดอัตราศุลกากร',
        ksec: 'K',
      },
    ],
  },
  {
    id: 'bus22667-w15',
    weekNumber: 15,
    contentGroup: 'สรุปทบทวนครึ่งหลัง / ทดสอบย่อย',
    commonCampusTopics: 'สรุปเนื้อหาภาษีอากร บูรณาการกรณีศึกษา และจัดทดสอบย่อยครั้งที่ 2',
    cloCodes: 'CLO2, CLO3',
    loCode: 'LO15',
    loDescription: 'สรุปและบูรณาการการคำนวณภาษีอากรกับกรณีศึกษาเชิงธุรกิจ',
    sloItems: [
      {
        id: 'bus22667-slo-15-1',
        code: 'SLO15.1',
        description: 'สรุปประเด็นสำคัญและข้อกฎหมายภาษีอากรจากครั้งที่ 9–14',
        ksec: 'K',
      },
      {
        id: 'bus22667-slo-15-2',
        code: 'SLO15.2',
        description: 'บูรณาการวิเคราะห์โจทย์คำนวณและกรณีศึกษาทางภาษีอากรเชิงธุรกิจ',
        ksec: 'K, S',
      },
      {
        id: 'bus22667-slo-15-3',
        code: 'SLO15.3',
        description: 'ประเมินผลการเรียนรู้ภาษีอากรผ่านการทดสอบย่อยครั้งที่ 2 (Quiz 2)',
        ksec: 'K, S, C',
      },
    ],
  },
];

export function getSessionLoItems(session: Stage3TemplateSessionRow): Stage3TemplateLoItem[] {
  if (Array.isArray(session.loItems) && session.loItems.length > 0) {
    return session.loItems.map((item, idx) => ({
      id: item.id || `lo-${session.weekNumber}-${idx + 1}`,
      code:
        (item.code || '').trim() ||
        (session.loItems && session.loItems.length > 1
          ? `LO${session.weekNumber}.${idx + 1}`
          : session.loCode || `LO${session.weekNumber}`),
      description: (item.description || '').trim(),
    }));
  }
  const fallbackCode = (session.loCode || `LO${session.weekNumber}`).trim();
  const fallbackDesc = (session.loDescription || '').trim();
  return [
    {
      id: `lo-${session.weekNumber}-1`,
      code: fallbackCode,
      description: fallbackDesc,
    },
  ];
}

function parseWeekNumbersFromText(rawWeekText: string, fallbackWeek: number): number[] {
  const text = String(rawWeekText || '');
  const rangeMatch = text.match(/(\d+)\s*[-–—~ถึง]\s*(\d+)/);
  if (rangeMatch) {
    const start = Math.max(1, Math.min(30, Number(rangeMatch[1]) || fallbackWeek));
    const end = Math.max(start, Math.min(30, Number(rangeMatch[2]) || start));
    const weeks: number[] = [];
    for (let w = start; w <= end; w++) {
      weeks.push(w);
    }
    return weeks;
  }
  const singleMatches = Array.from(text.matchAll(/\d+/g))
    .map((m) => Number(m[0]))
    .filter((n) => n >= 1 && n <= 30);
  if (singleMatches.length > 0) {
    return Array.from(new Set(singleMatches));
  }
  return [fallbackWeek];
}

export function syncStage3DataFromTemplate(
  baseData: Stage3MappingData,
  closInput: Array<{ code: string; description: string }>,
  sessionsInput: Stage3TemplateSessionRow[],
  options?: {
    courseTitle?: string;
    teachingCountLabel?: string;
    subtitleNote?: string;
  }
): Stage3MappingData {
  const normalizedSessions: Stage3TemplateSessionRow[] = sessionsInput.map((s, idx) => {
    const weekNum = Number(s.weekNumber) || idx + 1;
    const loItems = getSessionLoItems({ ...s, weekNumber: weekNum });
    const primaryLo = loItems[0] || {
      id: `lo-${weekNum}-1`,
      code: `LO${weekNum}`,
      description: '',
    };
    return {
      ...s,
      weekNumber: weekNum,
      loCode: primaryLo.code,
      loDescription:
        loItems.length === 1
          ? primaryLo.description
          : loItems
              .map((l) => (l.description ? `${l.code}: ${l.description}` : l.code))
              .join(' | '),
      loItems,
      sloItems:
        Array.isArray(s.sloItems) && s.sloItems.length > 0
          ? s.sloItems.map((slo, sIdx) => ({
              id: slo.id || `slo-${weekNum}-${sIdx + 1}`,
              code: (slo.code || `SLO${weekNum}.${sIdx + 1}`).trim(),
              description: (slo.description || '').trim(),
              ksec: formatShortKsecCode(slo.ksec || 'K'),
            }))
          : [
              {
                id: `slo-${weekNum}-1`,
                code: `SLO${weekNum}.1`,
                description: s.commonCampusTopics || s.contentGroup || '',
                ksec: 'K',
              },
            ],
    };
  });

  const clos: Stage3CloEntry[] = closInput.map((c, idx) => {
    const existing = baseData.clos?.find(
      (ec) => ec.code.trim().toUpperCase() === c.code.trim().toUpperCase()
    );
    const matchingWeeks = normalizedSessions
      .filter((s) =>
        s.cloCodes
          .split(/[,;/\s]+/)
          .map((t) => t.trim().toUpperCase())
          .includes(c.code.trim().toUpperCase())
      )
      .map((s) => s.weekNumber);
    const weekSpan =
      matchingWeeks.length > 0
        ? `ครั้งที่ ${matchingWeeks[0]}–${matchingWeeks[matchingWeeks.length - 1]}`
        : existing?.assessmentWeeks || '';
    return {
      id: existing?.id || `clo-${idx + 1}`,
      code: c.code.trim() || `CLO${idx + 1}`,
      ksecDomain: existing?.ksecDomain || 'K, S, E, C',
      description: c.description.trim(),
      ploMapping: existing?.ploMapping || 'PLO1, PLO2',
      weightPercentage:
        existing?.weightPercentage ||
        `${Math.round(100 / Math.max(closInput.length, 1))}%`,
      assessmentWeeks: weekSpan,
    };
  });

  const los: Stage3LoEntry[] = normalizedSessions.flatMap((session, idx) => {
    const weekNum = session.weekNumber || idx + 1;
    const allKsecs = Array.from(
      new Set(
        session.sloItems
          .flatMap((s) => s.ksec.split(/[,;/\s]+/))
          .map((k) => k.trim().toUpperCase())
          .filter(Boolean)
      )
    );
    const sessionLoList = getSessionLoItems(session);
    return sessionLoList.map((loItem, lIdx) => ({
      id: loItem.id || `lo-${weekNum}-${lIdx + 1}`,
      code: loItem.code.trim() || `LO${weekNum}`,
      domain: allKsecs.join(', ') || 'K',
      ksecCategory: allKsecs.join(', ') || 'K',
      description: loItem.description.trim(),
      relatedCloCodes: session.cloCodes.trim() || 'CLO1',
    }));
  });

  const slos: Stage3SloEntry[] = [];
  const mappings: Stage3MappingRow[] = [];
  const cloLoSloKsecMatrix: Stage3CloLoSloKsecRow[] = [];

  normalizedSessions.forEach((session, sIdx) => {
    const weekNum = Number(session.weekNumber) || sIdx + 1;
    const sessionLoList = getSessionLoItems(session);
    const formattedLoStrings = sessionLoList.map((l) =>
      l.description ? `${l.code}: ${l.description}` : l.code
    );
    const loCombinedText = formattedLoStrings.join('\n') || `LO${weekNum}`;
    const relatedLoCodesText = sessionLoList.map((l) => l.code).join(', ') || `LO${weekNum}`;

    const cloTokens = session.cloCodes
      .split(/[,;/\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const cloFullList = cloTokens.map((code) => {
      const matched = clos.find(
        (c) => c.code.trim().toUpperCase() === code.toUpperCase()
      );
      return matched && matched.description
        ? `${matched.code}: ${matched.description}`
        : code;
    });

    const weekSloStrings: string[] = [];
    const weekKsecSet = new Set<string>();

    session.sloItems.forEach((slo, sloIdx) => {
      const sloCode = (slo.code || `SLO${weekNum}.${sloIdx + 1}`).trim();
      const shortKsec = formatShortKsecCode(slo.ksec);
      shortKsec
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
        .forEach((k) => weekKsecSet.add(k));

      const firstVerb = slo.description.trim().split(/\s+/)[0] || 'อธิบาย';
      slos.push({
        id: slo.id || `slo-${weekNum}-${sloIdx + 1}`,
        code: sloCode,
        weekNumber: weekNum,
        ksecCategory: shortKsec,
        bloomLevel: shortKsec.includes('S') ? 'ประยุกต์ใช้ (Apply)' : 'เข้าใจ (Understand)',
        description: slo.description.trim(),
        measurableVerb: firstVerb,
        relatedLoCodes: relatedLoCodesText,
        isAiDraft: false,
      });

      const sloFull = slo.description
        ? `${sloCode}: ${slo.description.trim()}`
        : sloCode;
      weekSloStrings.push(`${sloFull} (${shortKsec})`);

      const flags = parseKsecFlagsFromText(shortKsec);
      cloLoSloKsecMatrix.push({
        id: `rel-${weekNum}-${sloIdx + 1}`,
        clo: cloFullList.join('\n') || session.cloCodes || 'CLO1',
        lo: loCombinedText,
        slo: sloFull,
        ksecK: flags.ksecK,
        ksecS: flags.ksecS,
        ksecE: flags.ksecE,
        ksecC: flags.ksecC,
        ksecNote: shortKsec,
        relatedWeek: `ครั้งที่ ${weekNum}: ${session.contentGroup}`,
        assessmentMethod: session.commonCampusTopics,
      });
    });

    mappings.push({
      id: session.id || `map-${weekNum}`,
      weekNumber: weekNum,
      weekLabel: `ครั้งที่ ${weekNum}`,
      topic: session.contentGroup
        ? `${session.contentGroup} — ${session.commonCampusTopics}`
        : session.commonCampusTopics,
      ksecDomains: Array.from(weekKsecSet),
      cloItems: cloTokens.length > 0 ? cloTokens : ['CLO1'],
      loItems: formattedLoStrings,
      sloItems: weekSloStrings,
      assessmentMethods: ['การมีส่วนร่วมในชั้นเรียน / แบบฝึกหัด / ทดสอบย่อย'],
      alignmentNote: session.commonCampusTopics,
    });
  });

  const ksecCategories = [
    { code: 'K', label: 'K – Knowledge (ด้านความรู้)' },
    { code: 'S', label: 'S – Skills (ด้านทักษะ)' },
    { code: 'E', label: 'E – Ethics (ด้านจริยธรรม)' },
    { code: 'C', label: 'C – Character (ด้านลักษณะบุคคล)' },
  ];

  const ksecAnalysis: Stage3KsecAnalysisRow[] = ksecCategories.map((cat, idx) => {
    const matchedClos = new Set<string>();
    const matchedLos = new Set<string>();
    const matchedSlos: string[] = [];
    const matchedWeeks = new Set<number>();

    normalizedSessions.forEach((session) => {
      const sessionLoList = getSessionLoItems(session);
      session.sloItems.forEach((slo) => {
        const codes = formatShortKsecCode(slo.ksec)
          .split(',')
          .map((c) => c.trim());
        if (codes.includes(cat.code)) {
          session.cloCodes
            .split(/[,;/\s]+/)
            .map((t) => t.trim())
            .filter(Boolean)
            .forEach((c) => matchedClos.add(c));
          sessionLoList.forEach((l) =>
            matchedLos.add(l.description ? `${l.code}: ${l.description}` : l.code)
          );
          matchedSlos.push(`${slo.code}: ${slo.description} (${formatShortKsecCode(slo.ksec)})`);
          matchedWeeks.add(session.weekNumber);
        }
      });
    });

    return {
      id: `ksec-${idx + 1}`,
      ksecCategory: cat.label,
      cloItems: Array.from(matchedClos),
      loItems: Array.from(matchedLos),
      sloItems: matchedSlos,
      relatedWeeks:
        matchedWeeks.size > 0
          ? `ครั้งที่ ${Array.from(matchedWeeks).sort((a, b) => a - b).join(', ')}`
          : '-',
    };
  });

  const courseTitle =
    options?.courseTitle ??
    baseData.templateDocumentCourseTitle ??
    'BUS22667 กฎหมายธุรกิจและภาษีอากร';
  const defaultTeachingCountLabel = `${normalizedSessions.length} ครั้ง | ${slos.length} ผลลัพธ์ย่อย • แผนการจัดการเรียนรู้รายสัปดาห์ (3 วิทยาเขต)`;
  const teachingCountLabel =
    options?.teachingCountLabel ??
    baseData.templateDocumentTeachingCountLabel ??
    defaultTeachingCountLabel;
  const subtitleNote =
    options?.subtitleNote ??
    baseData.templateDocumentSubtitleNote ??
    'คอลัมน์สัปดาห์และเนื้อหาอิงแผน 3 วิทยาเขต โดยเรียบเรียงให้อ่านง่าย ส่วน CLO, LO, SLO และ KSEC คงตามไฟล์ Mapping';

  return {
    ...baseData,
    courseSummary: `${courseTitle} — ${teachingCountLabel}`,
    templateDocumentCourseTitle: courseTitle,
    templateDocumentTeachingCountLabel: teachingCountLabel,
    templateDocumentSubtitleNote: subtitleNote,
    templateSessionPlan: normalizedSessions,
    ksecAnalysis,
    cloLoSloKsecMatrix,
    clos,
    los,
    slos,
    mappings,
    generatedAt: new Date().toISOString(),
  };
}

export function createBus22667TemplateStage3Data(): Stage3MappingData {
  const emptyBase: Stage3MappingData = {
    courseSummary:
      'BUS22667 กฎหมายธุรกิจและภาษีอากร — 15 ครั้ง | 45 ผลลัพธ์ย่อย • แผนการจัดการเรียนรู้รายสัปดาห์ (3 วิทยาเขต)',
    templateDocumentCourseTitle: 'BUS22667 กฎหมายธุรกิจและภาษีอากร',
    templateDocumentTeachingCountLabel:
      '15 ครั้ง | 45 ผลลัพธ์ย่อย • แผนการจัดการเรียนรู้รายสัปดาห์ (3 วิทยาเขต)',
    templateDocumentSubtitleNote:
      'คอลัมน์สัปดาห์และเนื้อหาอิงแผน 3 วิทยาเขต โดยเรียบเรียงให้อ่านง่าย ส่วน CLO, LO, SLO และ KSEC คงตามไฟล์ Mapping',
    clos: [],
    los: [],
    slos: [],
    mappings: [],
    ksecGapAnalysis: {
      ethicsCoverageStatus: 'ครอบคลุมด้าน E (จริยธรรม) ในครั้งที่ 1, 3, 5, 6, 7, 9, 10 และ 12',
      characterCoverageStatus: 'ครอบคลุมด้าน C (ลักษณะบุคคล) ในครั้งที่ 1, 8 และ 15',
      missingDataNotice: '',
      recommendations: [
        'K = ความรู้ | S = ทักษะ | E = จริยธรรม | C = ลักษณะบุคคล',
      ],
    },
    summaryNote: 'K = ความรู้ | S = ทักษะ | E = จริยธรรม | C = ลักษณะบุคคล',
    generatedAt: new Date().toISOString(),
  };

  return syncStage3DataFromTemplate(
    emptyBase,
    BUS22667_TEMPLATE_CLOS,
    BUS22667_TEMPLATE_SESSIONS.map((s) => ({
      ...s,
      loItems: [
        {
          id: `bus22667-lo-${s.weekNumber}-1`,
          code: s.loCode,
          description: s.loDescription,
        },
      ],
      sloItems: s.sloItems.map((slo) => ({ ...slo })),
    })),
    {
      courseTitle: 'BUS22667 กฎหมายธุรกิจและภาษีอากร',
      teachingCountLabel:
        '15 ครั้ง | 45 ผลลัพธ์ย่อย • แผนการจัดการเรียนรู้รายสัปดาห์ (3 วิทยาเขต)',
      subtitleNote:
        'คอลัมน์สัปดาห์และเนื้อหาอิงแผน 3 วิทยาเขต โดยเรียบเรียงให้อ่านง่าย ส่วน CLO, LO, SLO และ KSEC คงตามไฟล์ Mapping',
    }
  );
}

export function synthesizeStage3TemplateFromCourseData(
  tqfData?: TqfExtractedData | null,
  syllabusData?: SyllabusExtractedData | null,
  existingData?: Stage3MappingData | null
): Stage3MappingData {
  const courseCode = (
    tqfData?.generalInfo.courseCode ||
    syllabusData?.courseInfo.courseCode ||
    ''
  ).trim();
  const courseTitleTh = (
    tqfData?.generalInfo.courseTitleTh ||
    syllabusData?.courseInfo.courseTitleTh ||
    tqfData?.generalInfo.courseTitleEn ||
    syllabusData?.courseInfo.courseTitleEn ||
    ''
  ).trim();

  const fullCourseTitle =
    [courseCode, courseTitleTh].filter(Boolean).join(' ').trim() ||
    existingData?.templateDocumentCourseTitle ||
    'BUS22667 กฎหมายธุรกิจและภาษีอากร';

  // If course is BUS22667 or no TQF/Syllabus data was uploaded yet, return the exact BUS22667 reference template
  const isBus22667 =
    /BUS\s*22667/i.test(fullCourseTitle) ||
    /กฎหมายธุรกิจและภาษีอากร/.test(fullCourseTitle) ||
    (!tqfData && !syllabusData);

  if (isBus22667) {
    const preset = createBus22667TemplateStage3Data();
    return {
      ...preset,
      templateDocumentCourseTitle: fullCourseTitle || 'BUS22667 กฎหมายธุรกิจและภาษีอากร',
    };
  }

  // Build CLOs from tqfData or existingData
  const rawClos =
    tqfData?.aimsAndObjectives?.clos && tqfData.aimsAndObjectives.clos.length > 0
      ? tqfData.aimsAndObjectives.clos.map((c, idx) => ({
          code: (c.code || `CLO${idx + 1}`).replace(/\s+/g, '').toUpperCase(),
          description: (c.description || '').trim(),
        }))
      : existingData?.clos && existingData.clos.length > 0
        ? existingData.clos.map((c, idx) => ({
            code: (c.code || `CLO${idx + 1}`).replace(/\s+/g, '').toUpperCase(),
            description: (c.description || '').trim(),
          }))
        : BUS22667_TEMPLATE_CLOS;

  const tqfWeeks = tqfData?.teachingAndAssessmentPlan?.weeklyPlan || [];
  const sylWeeks = syllabusData?.weeklySchedule || [];

  // Map TQF weeklyPlan and Syllabus weeklySchedule by week number (1..15), expanding ranges like "1-2" or "3-4"
  const tqfByWeek = new Map<number, (typeof tqfWeeks)[number]>();
  tqfWeeks.forEach((tw, idx) => {
    const nums = parseWeekNumbersFromText(tw.week || '', idx + 1);
    nums.forEach((wNum) => {
      if (!tqfByWeek.has(wNum)) tqfByWeek.set(wNum, tw);
    });
  });

  const sylByWeek = new Map<number, (typeof sylWeeks)[number]>();
  sylWeeks.forEach((sw, idx) => {
    const nums = parseWeekNumbersFromText(sw.week || '', idx + 1);
    nums.forEach((wNum) => {
      if (!sylByWeek.has(wNum)) sylByWeek.set(wNum, sw);
    });
  });

  const existingTplByWeek = new Map<number, Stage3TemplateSessionRow>();
  (existingData?.templateSessionPlan || []).forEach((s, idx) => {
    const wNum = Number(s.weekNumber) || idx + 1;
    if (!existingTplByWeek.has(wNum)) existingTplByWeek.set(wNum, s);
  });

  const existingMapByWeek = new Map<number, Stage3MappingRow>();
  (existingData?.mappings || []).forEach((m, idx) => {
    const wNum = Number(m.weekNumber) || idx + 1;
    if (!existingMapByWeek.has(wNum)) existingMapByWeek.set(wNum, m);
  });

  const maxWeekDetected = Math.max(
    15,
    ...Array.from(tqfByWeek.keys()),
    ...Array.from(sylByWeek.keys()),
    ...Array.from(existingTplByWeek.keys()),
    ...Array.from(existingMapByWeek.keys())
  );
  const totalWeeks = Math.max(15, Math.min(maxWeekDetected, 15));

  const sessions: Stage3TemplateSessionRow[] = [];

  for (let i = 0; i < totalWeeks; i++) {
    const weekNum = i + 1;
    const tqfW = tqfByWeek.get(weekNum) || tqfWeeks[i];
    const sylW = sylByWeek.get(weekNum) || sylWeeks[i];
    const existingTplW = existingTplByWeek.get(weekNum);
    const existingMapW = existingMapByWeek.get(weekNum);
    const busFallbackW = BUS22667_TEMPLATE_SESSIONS[i] || BUS22667_TEMPLATE_SESSIONS[0];

    const rawTopic = (
      sylW?.topics ||
      tqfW?.topic ||
      existingTplW?.contentGroup ||
      existingMapW?.topic ||
      (weekNum === 8
        ? 'ทบทวนครึ่งแรก / ทดสอบย่อย'
        : weekNum === 15
          ? 'สรุปทบทวนครึ่งหลัง / ทดสอบย่อย'
          : `หัวข้อการเรียนรู้ครั้งที่ ${weekNum}`)
    ).trim();

    const topicLines = rawTopic
      .split(/\r?\n|•|;/)
      .map((l) => l.replace(/^[-–—•*\d.)]+\s*/, '').trim())
      .filter(Boolean);

    const contentGroup =
      existingTplW?.contentGroup?.trim() ||
      (topicLines[0] || rawTopic).slice(0, 85) ||
      `หน่วยการเรียนรู้ครั้งที่ ${weekNum}`;

    const subtopicTexts =
      sylW?.subtopicEntries && sylW.subtopicEntries.length > 0
        ? sylW.subtopicEntries.map((st) => st.subtopic.trim()).filter(Boolean)
        : sylW?.subtopics && sylW.subtopics.length > 0
          ? sylW.subtopics.map((s) => s.trim()).filter(Boolean)
          : topicLines.length > 1
            ? topicLines.slice(1)
            : [rawTopic];

    const commonCampusTopics =
      existingTplW?.commonCampusTopics?.trim() ||
      existingMapW?.alignmentNote?.trim() ||
      subtopicTexts.join(' · ') ||
      rawTopic ||
      `เนื้อหาการจัดการเรียนรู้ครั้งที่ ${weekNum}`;

    // Determine CLO code(s) for this week
    const matchedCloCodes = new Set<string>();
    const rawCloSource = [
      existingTplW?.cloCodes || '',
      ...(existingMapW?.cloItems || []),
      ...(sylW?.loDetails || []).flatMap((d) => d.alignedClos || []),
      ...(sylW?.learningOutcomes || []),
      ...(tqfW?.learningOutcomes || []),
      ...(sylW?.subtopicEntries || []).flatMap((e) => e.clos || []),
    ]
      .filter(Boolean)
      .join(' ');

    rawClos.forEach((c) => {
      const numMatch = c.code.match(/\d+/)?.[0];
      if (
        rawCloSource.toUpperCase().includes(c.code.toUpperCase()) ||
        (numMatch && new RegExp(`CLO\\s*[-.]?\\s*${numMatch}\\b`, 'i').test(rawCloSource))
      ) {
        matchedCloCodes.add(c.code);
      }
    });

    if (matchedCloCodes.size === 0) {
      if (rawClos.length >= 3) {
        if (weekNum <= 8) {
          matchedCloCodes.add(rawClos[0].code);
        } else if (weekNum === 9) {
          matchedCloCodes.add(rawClos[0].code);
          matchedCloCodes.add(rawClos[1].code);
        } else {
          matchedCloCodes.add(rawClos[1].code);
          matchedCloCodes.add(rawClos[2].code);
        }
      } else {
        const fallbackIdx = Math.min(
          Math.floor((i / Math.max(totalWeeks, 1)) * rawClos.length),
          Math.max(rawClos.length - 1, 0)
        );
        matchedCloCodes.add(rawClos[fallbackIdx]?.code || 'CLO1');
      }
    }

    const cloCodes = Array.from(matchedCloCodes).join(', ');

    // Build LO items (supports 1 or multiple itemized LOs per week)
    const rawSylLos = (sylW?.learningOutcomes || [])
      .map((l) => l.trim())
      .filter(Boolean);
    const rawTqfLos = (tqfW?.learningOutcomes || [])
      .map((l) => l.trim())
      .filter((l) => !/^CLO\s*\d+\s*$/i.test(l));
    const rawMapLos = (existingMapW?.loItems || [])
      .map((l) => l.trim())
      .filter(Boolean);

    let loItems: Stage3TemplateLoItem[] = [];
    if (existingTplW?.loItems && existingTplW.loItems.length > 0) {
      loItems = existingTplW.loItems.map((item, lIdx) => ({
        id: item.id || `lo-${weekNum}-${lIdx + 1}`,
        code:
          item.code?.trim() ||
          (existingTplW.loItems!.length > 1 ? `LO${weekNum}.${lIdx + 1}` : `LO${weekNum}`),
        description: item.description?.trim() || '',
      }));
    } else if (rawSylLos.length > 0) {
      loItems = rawSylLos.map((rawLo, lIdx) => {
        const codeMatch = rawLo.match(/^(LO\s*\d+(?:\.\d+)?)\s*[:：-]?\s*(.*)$/i);
        const code = codeMatch
          ? codeMatch[1].replace(/\s+/g, '').toUpperCase()
          : rawSylLos.length > 1
            ? `LO${weekNum}.${lIdx + 1}`
            : `LO${weekNum}`;
        const desc = (codeMatch ? codeMatch[2] : rawLo)
          .replace(/^(?:CLO|LO)\s*\d+(?:\.\d+)?\s*[:：-]?\s*/i, '')
          .trim();
        return {
          id: `lo-${weekNum}-${lIdx + 1}`,
          code,
          description: desc || `อธิบายและประยุกต์ใช้หลักการของ${contentGroup}`,
        };
      });
    } else if (rawMapLos.length > 0) {
      loItems = rawMapLos.map((rawLo, lIdx) => {
        const codeMatch = rawLo.match(/^(LO\s*\d+(?:\.\d+)?)\s*[:：-]?\s*(.*)$/i);
        const code = codeMatch
          ? codeMatch[1].replace(/\s+/g, '').toUpperCase()
          : rawMapLos.length > 1
            ? `LO${weekNum}.${lIdx + 1}`
            : `LO${weekNum}`;
        const desc = (codeMatch ? codeMatch[2] : rawLo).trim();
        return {
          id: `lo-${weekNum}-${lIdx + 1}`,
          code,
          description: desc || `อธิบายและประยุกต์ใช้หลักการของ${contentGroup}`,
        };
      });
    } else {
      const singleLoDesc =
        existingTplW?.loDescription?.trim() ||
        rawTqfLos[0]?.replace(/^(?:CLO|LO)\s*\d+(?:\.\d+)?\s*[:：-]?\s*/i, '').trim() ||
        `อธิบายและประยุกต์ใช้หลักการของ${contentGroup}ได้อย่างถูกต้อง`;
      loItems = [
        {
          id: `lo-${weekNum}-1`,
          code: existingTplW?.loCode?.trim() || `LO${weekNum}`,
          description: singleLoDesc,
        },
      ];
    }

    const loCode = loItems[0]?.code || `LO${weekNum}`;
    const loDescription =
      loItems.length === 1
        ? loItems[0].description
        : loItems
            .map((l) => (l.description ? `${l.code}: ${l.description}` : l.code))
            .join(' | ');

    // Build itemized SLOs + KSEC for this week (at least 3 SLOs per week)
    const existingWeekSlos =
      existingTplW?.sloItems && existingTplW.sloItems.length > 0
        ? existingTplW.sloItems
        : (existingData?.slos || [])
            .filter((s) => Number(s.weekNumber) === weekNum)
            .map((s, sIdx) => ({
              id: s.id || `slo-${weekNum}-${sIdx + 1}`,
              code: s.code || `SLO${weekNum}.${sIdx + 1}`,
              description: s.description || '',
              ksec: s.ksecCategory || 'K',
            }));

    const subEntries = sylW?.subtopicEntries || [];
    const defaultKsecPattern =
      busFallbackW?.sloItems?.map((s) => s.ksec) ||
      (weekNum === 1
        ? ['K, C', 'K', 'K, E']
        : weekNum === 8 || weekNum === 15
          ? ['K', 'K, S', 'K, S, C']
          : ['K', 'K, S', 'K, E']);

    const targetSloCount = Math.max(3, existingWeekSlos.length);
    const sloItems: Stage3TemplateSloItem[] = Array.from({ length: targetSloCount }, (_, sIdx) => {
      const code = `SLO${weekNum}.${sIdx + 1}`;
      const existingSlo = existingWeekSlos[sIdx];
      const subEntry = subEntries[sIdx];
      const subTopicName =
        subtopicTexts[sIdx] ||
        subtopicTexts[0] ||
        contentGroup;

      let desc = '';
      if (existingSlo?.description) {
        desc = existingSlo.description
          .replace(/^\[ร่างโดย AI\]\s*/i, '')
          .replace(/^SLO\s*\d+(?:\.\d+)?\s*[:：-]?\s*/i, '')
          .trim();
      } else if (subEntry?.slos && subEntry.slos.length > 0) {
        desc = subEntry.slos[0]
          .replace(/^SLO\s*\d+(?:\.\d+)?\s*[:：-]?\s*/i, '')
          .trim();
      } else if (sIdx === 0) {
        desc = `อธิบายแนวคิด หลักการ และองค์ประกอบสำคัญของ${subTopicName}`;
      } else if (sIdx === 1) {
        desc = `จำแนกและวิเคราะห์หลักเกณฑ์หรือกระบวนการของ${subTopicName}`;
      } else {
        desc = `ประยุกต์ใช้ความรู้เรื่อง${subTopicName}กับกรณีศึกษาหรือสถานการณ์จริงอย่างมีจริยธรรม`;
      }

      const ksec = existingSlo?.ksec
        ? formatShortKsecCode(existingSlo.ksec)
        : defaultKsecPattern[sIdx] || 'K';

      return {
        id: existingSlo?.id || `slo-${weekNum}-${sIdx + 1}`,
        code: existingSlo?.code?.trim() || code,
        description: desc,
        ksec,
      };
    });

    sessions.push({
      id: `session-${weekNum}`,
      weekNumber: weekNum,
      contentGroup,
      commonCampusTopics,
      cloCodes,
      loCode,
      loDescription,
      loItems,
      sloItems,
    });
  }

  const totalSlosCount = sessions.reduce((sum, s) => sum + s.sloItems.length, 0);
  const teachingCountLabel = `${sessions.length} ครั้ง | ${totalSlosCount} ผลลัพธ์ย่อย • แผนการจัดการเรียนรู้รายสัปดาห์ (3 วิทยาเขต)`;

  const base: Stage3MappingData = existingData || {
    courseSummary: `${fullCourseTitle} — ${teachingCountLabel}`,
    clos: [],
    los: [],
    slos: [],
    mappings: [],
    ksecGapAnalysis: {
      ethicsCoverageStatus: 'ครอบคลุมด้าน E (จริยธรรม) ในผลลัพธ์การเรียนรู้ย่อย (SLO) ทุกหน่วยสำคัญ',
      characterCoverageStatus: 'ครอบคลุมด้าน C (ลักษณะบุคคล) ในการปฐมนิเทศและการประเมินผลย่อย',
      missingDataNotice: '',
      recommendations: ['K = ความรู้ | S = ทักษะ | E = จริยธรรม | C = ลักษณะบุคคล'],
    },
    summaryNote: 'K = ความรู้ | S = ทักษะ | E = จริยธรรม | C = ลักษณะบุคคล',
    generatedAt: new Date().toISOString(),
  };

  return syncStage3DataFromTemplate(base, rawClos, sessions, {
    courseTitle: fullCourseTitle,
    teachingCountLabel,
    subtitleNote:
      'คอลัมน์สัปดาห์และเนื้อหาอิงแผน 3 วิทยาเขต โดยเรียบเรียงให้อ่านง่าย ส่วน CLO, LO, SLO และ KSEC คงตามไฟล์ Mapping',
  });
}

export function deriveStage3TemplateView(
  data: Stage3MappingData,
  fallbackCourseLabel?: string
): {
  courseTitle: string;
  teachingCountLabel: string;
  totalSessions: number;
  totalSlos: number;
  subtitleNote: string;
  cloList: Array<{ code: string; description: string }>;
  cloSummaryGroups: Stage3TemplateCloSummaryGroup[];
  sessionRows: Stage3TemplateSessionRow[];
} {
  const courseTitle =
    (data.templateDocumentCourseTitle || fallbackCourseLabel || 'BUS22667 กฎหมายธุรกิจและภาษีอากร').trim();
  const subtitleNote =
    (
      data.templateDocumentSubtitleNote ||
      'คอลัมน์สัปดาห์และเนื้อหาอิงแผน 3 วิทยาเขต โดยเรียบเรียงให้อ่านง่าย ส่วน CLO, LO, SLO และ KSEC คงตามไฟล์ Mapping'
    ).trim();

  // Build CLO list
  const cloList: Array<{ code: string; description: string }> =
    data.clos && data.clos.length > 0
      ? data.clos.map((c, idx) => ({
          code: (c.code || `CLO${idx + 1}`).trim(),
          description: (c.description || '').trim(),
        }))
      : BUS22667_TEMPLATE_CLOS;

  // Build sessionRows from templateSessionPlan if present, or derive from mappings + los + slos
  let rawSessionRows: Stage3TemplateSessionRow[] = [];

  if (Array.isArray(data.templateSessionPlan) && data.templateSessionPlan.length > 0) {
    rawSessionRows = data.templateSessionPlan.map((s, idx) => {
      const weekNum = Number(s.weekNumber) || idx + 1;
      const loItems = getSessionLoItems({ ...s, weekNumber: weekNum });
      return {
        ...s,
        weekNumber: weekNum,
        loCode: loItems[0]?.code || s.loCode || `LO${weekNum}`,
        loDescription:
          loItems.length === 1
            ? loItems[0].description
            : loItems
                .map((l) => (l.description ? `${l.code}: ${l.description}` : l.code))
                .join(' | '),
        loItems,
        sloItems:
          Array.isArray(s.sloItems) && s.sloItems.length > 0
            ? s.sloItems.map((slo, sIdx) => ({
                id: slo.id || `slo-${weekNum}-${sIdx + 1}`,
                code: (slo.code || `SLO${weekNum}.${sIdx + 1}`).trim(),
                description: (slo.description || '').trim(),
                ksec: formatShortKsecCode(slo.ksec || 'K'),
              }))
            : [
                {
                  id: `slo-${weekNum}-1`,
                  code: `SLO${weekNum}.1`,
                  description: s.commonCampusTopics || s.contentGroup || '',
                  ksec: 'K',
                },
              ],
      };
    });
  } else if (data.mappings && data.mappings.length > 0) {
    rawSessionRows = data.mappings.map((m, idx) => {
      const weekNum = Number(m.weekNumber) || idx + 1;
      const matchedLo =
        data.los.find((l) => l.code.trim().toUpperCase() === `LO${weekNum}`) ||
        data.los[idx];

      const rawLoArray = (m.loItems || []).map((l) => l.trim()).filter(Boolean);
      const loItems: Stage3TemplateLoItem[] =
        rawLoArray.length > 0
          ? rawLoArray.map((rawLo, lIdx) => {
              const parsedLoParts = rawLo.split(/[:：]/);
              const hasLoPrefix =
                parsedLoParts.length > 1 && /^LO\s*\d+/i.test(parsedLoParts[0].trim());
              const code = hasLoPrefix
                ? parsedLoParts[0].trim()
                : rawLoArray.length > 1
                  ? `LO${weekNum}.${lIdx + 1}`
                  : matchedLo?.code || `LO${weekNum}`;
              const description = hasLoPrefix
                ? parsedLoParts.slice(1).join(':').trim()
                : rawLo.trim();
              return {
                id: `lo-${weekNum}-${lIdx + 1}`,
                code,
                description,
              };
            })
          : [
              {
                id: `lo-${weekNum}-1`,
                code: matchedLo?.code || `LO${weekNum}`,
                description: matchedLo?.description || m.topic || '',
              },
            ];

      const loCode = loItems[0]?.code || `LO${weekNum}`;
      const loDescription =
        loItems.length === 1
          ? loItems[0].description
          : loItems
              .map((l) => (l.description ? `${l.code}: ${l.description}` : l.code))
              .join(' | ');

      const cloCodes =
        (matchedLo?.relatedCloCodes ||
          (m.cloItems || [])
            .map((c) => c.split(/[:：]/)[0].trim())
            .filter(Boolean)
            .join(', ') ||
          'CLO1').trim();

      const weekSlos = (data.slos || []).filter((s) => Number(s.weekNumber) === weekNum);
      const sloItems: Stage3TemplateSloItem[] =
        weekSlos.length > 0
          ? weekSlos.map((s, sIdx) => ({
              id: s.id || `slo-${weekNum}-${sIdx + 1}`,
              code: (s.code || `SLO${weekNum}.${sIdx + 1}`).trim(),
              description: (s.description || '')
                .replace(/^\[ร่างโดย AI\]\s*/i, '')
                .replace(/^SLO\s*\d+(?:\.\d+)?\s*[:：-]?\s*/i, '')
                .trim(),
              ksec: formatShortKsecCode(s.ksecCategory || 'K'),
            }))
          : (m.sloItems || []).length > 0
            ? m.sloItems.map((rawSlo, sIdx) => {
                const cleaned = rawSlo.replace(/^\[ร่างโดย AI\]\s*/i, '').trim();
                const parts = cleaned.split(/[:：]/);
                const code =
                  parts.length > 1 && /^SLO/i.test(parts[0].trim())
                    ? parts[0].trim()
                    : `SLO${weekNum}.${sIdx + 1}`;
                const desc =
                  parts.length > 1 && /^SLO/i.test(parts[0].trim())
                    ? parts.slice(1).join(':').trim()
                    : cleaned;
                return {
                  id: `slo-${weekNum}-${sIdx + 1}`,
                  code,
                  description: desc,
                  ksec: formatShortKsecCode((m.ksecDomains || []).join(', ') || 'K'),
                };
              })
            : [
                {
                  id: `slo-${weekNum}-1`,
                  code: `SLO${weekNum}.1`,
                  description: m.topic || `ผลลัพธ์การเรียนรู้ย่อยครั้งที่ ${weekNum}`,
                  ksec: formatShortKsecCode((m.ksecDomains || []).join(', ') || 'K'),
                },
              ];

      const topicParts = (m.topic || '').split(/\s+—\s+|\s+-\s+/);
      const contentGroup = (topicParts[0] || m.topic || `หน่วยที่ ${weekNum}`).trim();
      const commonCampusTopics = (
        m.alignmentNote ||
        (topicParts.length > 1 ? topicParts.slice(1).join(' — ') : m.topic) ||
        contentGroup
      ).trim();

      return {
        id: m.id || `session-${weekNum}`,
        weekNumber: weekNum,
        contentGroup,
        commonCampusTopics,
        cloCodes,
        loCode,
        loDescription,
        loItems,
        sloItems,
      };
    });
  } else {
    rawSessionRows = BUS22667_TEMPLATE_SESSIONS.map((s) => ({
      ...s,
      loItems: [
        {
          id: `bus22667-lo-${s.weekNumber}-1`,
          code: s.loCode,
          description: s.loDescription,
        },
      ],
      sloItems: s.sloItems.map((slo) => ({ ...slo })),
    }));
  }

  // Ensure all 15 weeks (ครั้งที่ 1 - 15) are present if rawSessionRows has fewer than 15 weeks and user hasn't explicitly deleted a single week from a 15-week plan
  let sessionRows: Stage3TemplateSessionRow[] = rawSessionRows;
  if (!Array.isArray(data.templateSessionPlan) && sessionRows.length < 15) {
    const byWeek = new Map<number, Stage3TemplateSessionRow>();
    sessionRows.forEach((r) => byWeek.set(r.weekNumber, r));
    const complete15: Stage3TemplateSessionRow[] = [];
    for (let w = 1; w <= 15; w++) {
      const existing = byWeek.get(w);
      if (existing) {
        complete15.push(existing);
      } else {
        const fallback = BUS22667_TEMPLATE_SESSIONS[w - 1];
        complete15.push({
          ...fallback,
          loItems: [
            {
              id: `bus22667-lo-${w}-1`,
              code: fallback.loCode,
              description: fallback.loDescription,
            },
          ],
          sloItems: fallback.sloItems.map((slo) => ({ ...slo })),
        });
      }
    }
    sessionRows = complete15;
  }

  const totalSessions = sessionRows.length;
  const totalSlos = sessionRows.reduce((sum, s) => sum + s.sloItems.length, 0);
  const teachingCountLabel =
    data.templateDocumentTeachingCountLabel?.trim() ||
    `${totalSessions} ครั้ง | ${totalSlos} ผลลัพธ์ย่อย • แผนการจัดการเรียนรู้รายสัปดาห์ (3 วิทยาเขต)`;

  // Build Section 1: สรุปผลลัพธ์การเรียนรู้ระดับรายวิชา (CLO)
  // "หาก LO รองรับหลาย CLO จะแสดงใต้ CLO ที่เกี่ยวข้องทุกข้อ"
  const cloSummaryGroups: Stage3TemplateCloSummaryGroup[] = cloList.map((clo) => {
    const targetCode = clo.code.trim().toUpperCase();
    const matchingSessions = sessionRows.filter((session) => {
      const tokens = session.cloCodes
        .split(/[,;/\s]+/)
        .map((t) => t.trim().toUpperCase())
        .filter(Boolean);
      return tokens.includes(targetCode);
    });

    const loItems: Stage3TemplateCloSummaryLoItem[] = matchingSessions.flatMap((session) => {
      const sloBulletLine = session.sloItems
        .map((slo) => `${slo.code} (${formatShortKsecCode(slo.ksec)})`)
        .join(' · ');
      const sessionLoList = getSessionLoItems(session);
      return sessionLoList.map((loItem) => ({
        loCode: loItem.code,
        loDescription: loItem.description,
        sloBulletLine,
        sloItems: session.sloItems,
        weekNumber: session.weekNumber,
      }));
    });

    return {
      cloCode: clo.code,
      cloDescription: clo.description,
      loItems,
    };
  });

  return {
    courseTitle,
    teachingCountLabel,
    totalSessions,
    totalSlos,
    subtitleNote,
    cloList,
    cloSummaryGroups,
    sessionRows,
  };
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
  | 'title-hero'
  | 'split-left-right'
  | 'hero-3cards'
  | 'four-col-grid'
  | 'timeline-steps'
  | 'big-stat'
  | 'grid-gallery'
  | 'comparison-table'
  | 'quote-takeaway'
  | 'visual-top-bottom'
  | 'title'
  | 'two-column'
  | 'split-screen'
  | 'card-grid'
  | 'process-steps'
  | 'dark-focus';

export type SlideRoleType =
  | 'cover'
  | 'outcomes'
  | 'content'
  | 'case-study'
  | 'review'
  | 'summary'
  | 'questions'
  | 'back-cover'
  | 'image-sources';

export type SlideSplitDirection = 'image-left' | 'image-right';

export type SlidePhaseType =
  | 'Intro & Hook'
  | 'Core Content'
  | 'Case Study & Workshop'
  | 'Wrap-up & Q&A';

export type SlideThemePresetId =
  | 'minimal-clean'
  | 'pastel-tri'
  | 'premium-dark'
  | 'modern-academic'
  | 'academic-amber'
  | 'tech-navy'
  | 'corporate-gray'
  | 'genz-vibrant'
  | 'custom';

export type SlideOutlineTemplateId =
  | 'google-sites-blueprint'
  | 'academic-obe'
  | 'tech-seminar'
  | 'corporate-gray'
  | 'standard-4phase';

export type SlideFontFamily = 'Kanit' | 'Prompt' | 'TH Sarabun New';

export interface SlideOutlineSection {
  id: string;
  title: string;
  phase: SlidePhaseType;
  slideRole?: SlideRoleType;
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
    slideRole?: SlideRoleType;
    weight: number;
    recommendedLayout: SlideLayoutType;
    description: string;
  }>;
}

export const STAGE6_MAX_SLIDES = 100;
export const STAGE6_MIN_SLIDES = 8;
export const STAGE6_MAX_CONTENT_SLIDES = 88;
export const STAGE6_MIN_CONTENT_SLIDES = 1;
export const STAGE6_BODY_FONT_SIZE_PT = 16;

export const SLIDE_ROLE_LABELS: Record<SlideRoleType, string> = {
  cover: 'ปกหน้า',
  outcomes: 'ผลลัพธ์การเรียนรู้',
  content: 'เนื้อหาหลัก',
  'case-study': 'กรณีศึกษา',
  review: 'ทบทวนเนื้อหา',
  summary: 'สรุปประเด็นสำคัญ',
  questions: 'คำถามท้ายบท พร้อมคำตอบ',
  'back-cover': 'ปกหลัง',
  'image-sources': 'แหล่งที่มาของภาพ',
};

export interface SlideThemeConfig {
  presetId: SlideThemePresetId;
  primaryHex: string;
  accentHex: string;
  bgHex: string;
  surfaceHex: string;
  textHex: string;
  fontFamily: SlideFontFamily;
}

export interface Stage6AudienceProfile {
  id: 'Gen X' | 'Gen Y' | 'Gen Z' | 'Gen Alpha' | 'วิชาการ';
  label: string;
  shortHint: string;
  defaultLanguageStyle: string;
  promptGuidance: string;
}

export const STAGE6_AUDIENCE_PROFILES: Stage6AudienceProfile[] = [
  {
    id: 'Gen X',
    label: 'Gen X',
    shortHint: 'ชัดเจน ตรงประเด็น สุภาพ เชื่อมโยงประสบการณ์ทำงานจริง',
    defaultLanguageStyle:
      'ภาษาไทยชัดเจน ตรงประเด็น สุภาพ มีโครงสร้างเป็นลำดับขั้น เชื่อมโยงการทำงานจริงและผลลัพธ์ที่จับต้องได้',
    promptGuidance:
      'ผู้เรียนกลุ่ม Gen X: ใช้ภาษาไทยสุภาพ ชัดเจน ตรงประเด็น ไม่เยิ่นเย้อ ไม่มีศัพท์แสลงวัยรุ่น จัดโครงสร้างเป็นลำดับขั้นชัดเจน เชื่อมโยงกับประสบการณ์ทำงานจริง การตัดสินใจ และผลลัพธ์ที่นำไปใช้ได้ทันที',
  },
  {
    id: 'Gen Y',
    label: 'Gen Y',
    shortHint: 'ร่วมสมัย กระชับ มืออาชีพ เน้นเหตุผลและกรณีศึกษาจริง',
    defaultLanguageStyle:
      'ภาษาไทยร่วมสมัย กระชับ เป็นมืออาชีพ เข้าใจง่าย เน้นเหตุผล (Why) และกรณีศึกษาการทำงานยุคใหม่',
    promptGuidance:
      'ผู้เรียนกลุ่ม Gen Y (Millennials): ใช้ภาษาไทยร่วมสมัย กระชับ เป็นกันเองอย่างมืออาชีพ อธิบายเหตุผลความสำคัญ (Why) ชัดเจน เชื่อมโยงกับการทำงานยุคใหม่ เทคโนโลยี และกรณีศึกษาที่เกิดขึ้นจริงในองค์กร',
  },
  {
    id: 'Gen Z',
    label: 'Gen Z',
    shortHint: 'ทันสมัย สั้นคม ตรงจุด เห็นภาพไว ใกล้ตัวโลกดิจิทัล',
    defaultLanguageStyle:
      'ภาษาไทยทันสมัย กระชับ ตรงจุด อ่านปราดเดียวเข้าใจ ใช้ตัวอย่างใกล้ตัวและโลกดิจิทัล หลีกเลี่ยงศัพท์ซับซ้อน',
    promptGuidance:
      'ผู้เรียนกลุ่ม Gen Z: ใช้ภาษาไทยทันสมัย สั้นคม ตรงจุด สื่อสารแบบ Visual-first (อ่านปราดเดียวรู้เรื่องใน 3 วินาที) ยกตัวอย่างใกล้ตัวชีวิตประจำวัน ธุรกิจยุคใหม่ และโลกดิจิทัล หลีกเลี่ยงประโยคยืดเยื้อ หากมีศัพท์เทคนิคให้อธิบายสั้น ๆ เข้าใจทันที',
  },
  {
    id: 'Gen Alpha',
    label: 'Gen Alpha',
    shortHint: 'เข้าใจง่ายมาก ประโยคสั้น สนุก ชวนคิด เห็นภาพเปรียบเทียบชัด',
    defaultLanguageStyle:
      'ภาษาไทยเข้าใจง่ายมาก ประโยคสั้นกระชับ สนุก ชวนคิด ใช้คำเปรียบเทียบเห็นภาพชัด หลีกเลี่ยงศัพท์ยาก',
    promptGuidance:
      'ผู้เรียนกลุ่ม Gen Alpha: ใช้ภาษาไทยที่เข้าใจง่ายที่สุด ประโยคสั้นมาก สดใส ชวนคิดชวนตั้งคำถาม ใช้การเปรียบเทียบเห็นภาพชัด (Analogy) ในชีวิตประจำวัน หลีกเลี่ยงศัพท์วิชาการยากหรือประโยคซ้อนยาว เพื่อให้จับใจความได้ทันที',
  },
  {
    id: 'วิชาการ',
    label: 'วิชาการ',
    shortHint: 'ถูกต้องตามหลักวิชาการ เป็นระบบ ชัดเจน พร้อมศัพท์เฉพาะทาง',
    defaultLanguageStyle:
      'ภาษาไทยเชิงวิชาการที่ถูกต้อง สละสลวย ชัดเจน เป็นระบบ พร้อมศัพท์เทคนิคภาษาอังกฤษกำกับอย่างพอเหมาะ',
    promptGuidance:
      'กลุ่มเป้าหมายเชิงวิชาการ (Academic): ใช้ภาษาไทยเชิงวิชาการที่ถูกต้อง สละสลวย น่าเชื่อถือ เป็นระบบ มีคำศัพท์เฉพาะทางและศัพท์ภาษาอังกฤษกำกับอย่างแม่นยำ แต่ยังคงหลักการสื่อสารบนสไลด์ที่กระชับ อ่านเข้าใจง่าย ไม่เขียนเป็นย่อหน้ายาว',
  },
];

export function resolveStage6AudienceLanguageGuidance(
  audience?: string,
  customRequirements?: string,
  languageStyle?: string
): {
  audienceLabel: string;
  languageStyleSummary: string;
  detailedInstruction: string;
} {
  const cleanAudience = (audience || 'Gen Z').trim() || 'Gen Z';
  const cleanCustom = (customRequirements || '').trim();
  const matchedProfile = STAGE6_AUDIENCE_PROFILES.find(
    (p) => p.id.toLowerCase() === cleanAudience.toLowerCase()
  );
  const styleText =
    (languageStyle || '').trim() ||
    matchedProfile?.defaultLanguageStyle ||
    'ภาษาไทยชัดเจน สื่อสารเข้าใจง่าย กระชับ ตรงตามกลุ่มเป้าหมาย';

  const baseGuidance = matchedProfile
    ? matchedProfile.promptGuidance
    : `กลุ่มเป้าหมาย "${cleanAudience}": ปรับระดับภาษา น้ำเสียง คำศัพท์ และตัวอย่างให้สอดคล้องกับกลุ่มเป้าหมายนี้อย่างเป็นธรรมชาติ`;

  const customBlock = cleanCustom
    ? `\n- ความต้องการเพิ่มเติมจากผู้สอน (บังคับปฏิบัติตามอย่างเคร่งครัด): ${cleanCustom}`
    : '';

  const detailedInstruction = `${baseGuidance}
- หลักภาษาที่สื่อสารได้ง่ายและชัดเจน (บังคับทุกสไลด์):
  1) ใช้ประโยคสั้น กระชับ ชัดเจน 1 ประเด็นต่อ 1 ข้อความ อ่านปราดเดียวเข้าใจทันที ไม่ใช้ประโยคซ้อนยาวหรือคำฟุ่มเฟือย
  2) ใช้ภาษาไทยที่เป็นธรรมชาติ สื่อความหมายตรงไปตรงมา ไม่แปลตรงตัวแบบแข็งกระด้าง
  3) เลือกคำศัพท์ น้ำเสียง และตัวอย่างประกอบให้ตรงกับกลุ่มเป้าหมาย "${cleanAudience}" อย่างสม่ำเสมอทั้งหัวข้อ การ์ดข้อความ และ Speaker Notes${customBlock}`;

  return {
    audienceLabel: cleanAudience,
    languageStyleSummary: cleanCustom ? `${styleText} (${cleanCustom})` : styleText,
    detailedInstruction,
  };
}

export interface SlideTemplateReference {
  fileName: string;
  mimeType: string;
  /** Base64 data URL (for PNG/JPEG/WEBP template image) or extracted notes */
  dataUrl?: string;
  /** Optional text instructions describing desired layout/layers from template */
  notes?: string;
}

export interface Stage6ReadabilitySlideChange {
  slideId: string;
  slideNumber: number;
  status: 'refined' | 'ok';
  issueFound: string;
  improvementSummary: string;
  originalTitle?: string;
  refinedTitle?: string;
}

export interface Stage6ReadabilityAnalysisResult {
  audience: string;
  audienceCustomRequirements?: string;
  analyzedCount: number;
  refinedCount: number;
  roundsCompleted?: number;
  overallSummary: string;
  changes: Stage6ReadabilitySlideChange[];
  slides: SlideItem[];
  analyzedAt: string;
}

export type SlideBackgroundMode = 'theme' | 'solid' | 'gradient' | 'pattern' | 'image';
export type SlideBackgroundPatternId =
  | 'none'
  | 'dots'
  | 'grid'
  | 'diagonal'
  | 'waves'
  | 'geometric';
export type SlideBackgroundGradientId =
  | 'ocean-breeze'
  | 'sunset-warm'
  | 'emerald-mist'
  | 'royal-indigo'
  | 'spu-rose'
  | 'midnight-slate'
  | 'golden-sand'
  | 'mint-sky';
export type SlideBackgroundGradientDirection = '135deg' | '90deg' | '180deg';
export type SlideHeaderStyle = 'dark-band' | 'theme-band' | 'minimal-clean';
export type SlideLogoPosition = 'top-right' | 'top-left' | 'hidden';
export type SlideCardStyle = 'solid' | 'translucent';

export interface SlideDesignConfig {
  audience: string;
  audienceCustomRequirements?: string;
  languageStyle?: string;
  bloomLevels?: string[];
  durationMinutes: number;
  targetSlideCount: number;
  contentSlideCount?: number;
  outlineTemplateId?: SlideOutlineTemplateId;
  outlineSections?: SlideOutlineSection[];
  bodyFontSizePt?: number;
  theme: SlideThemeConfig;
  slideTemplateReference?: SlideTemplateReference;
  backgroundMode?: SlideBackgroundMode;
  backgroundColorHex?: string;
  backgroundGradientId?: SlideBackgroundGradientId;
  backgroundGradientDirection?: SlideBackgroundGradientDirection;
  backgroundPatternId?: SlideBackgroundPatternId;
  backgroundImageFit?: 'cover' | 'contain';
  backgroundImageUrl?: string;
  backgroundImageCredit?: string;
  backgroundImageSourceType?: SlideMediaSourceType;
  backgroundImageSourceUrl?: string;
  backgroundImageLicense?: string;
  backgroundImageFileName?: string;
  backgroundOverlayOpacity?: number;
  backgroundOverlayTone?: 'light' | 'dark';
  headerStyle?: SlideHeaderStyle;
  logoPosition?: SlideLogoPosition;
  showPageNumber?: boolean;
  cardStyle?: SlideCardStyle;
}

export type SlideMediaSourceType = 'ai-generated' | 'cc0' | 'upload' | 'url';
export type SlideVideoSourceType = 'youtube' | 'vimeo' | 'google-drive' | 'upload' | 'url';

export interface Stage6ExtraMediaAsset {
  id: string;
  slideNumber?: number;
  title: string;
  assetType: 'image' | 'video' | 'document' | 'audio' | 'other';
  sourceType: SlideMediaSourceType | SlideVideoSourceType;
  sourceUrl?: string;
  credit?: string;
  license?: string;
  notes?: string;
  fileName?: string;
  mimeType?: string;
  driveWebViewLink?: string;
}

export interface Cc0ImageCandidate {
  id: string;
  url: string;
  thumbUrl: string;
  title: string;
  credit: string;
  source: string;
  license: string;
  sourceUrl?: string;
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
  'minimal-clean': {
    name: 'โทนสว่างสะอาดตา (Clean Light)',
    subtitle: 'ขาวสะอาด · เทาอ่อน · เขียวหัวเป็ด',
    primaryHex: '#0F766E',
    accentHex: '#0284C7',
    bgHex: '#FFFFFF',
    surfaceHex: '#F8FAFC',
    textHex: '#0F172A',
  },
  'pastel-tri': {
    name: 'โทนพาสเทลนุ่มนวล (Soft Pastel)',
    subtitle: 'ฟ้าอ่อน · เขียวมินต์อ่อน · ชมพูพาสเทล',
    primaryHex: '#0284C7',
    accentHex: '#EC4899',
    bgHex: '#F8FAFC',
    surfaceHex: '#E0F2FE',
    textHex: '#0F172A',
  },
  'premium-dark': {
    name: 'โทนเข้มพรีเมียม (Premium Dark)',
    subtitle: 'กรมท่าเข้ม · สเลทเข้ม · ฟ้าสว่าง & ทองอำพัน',
    primaryHex: '#38BDF8',
    accentHex: '#FBBF24',
    bgHex: '#0F172A',
    surfaceHex: '#1E293B',
    textHex: '#F8FAFC',
  },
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
};

export const SLIDE_OUTLINE_TEMPLATES: Record<
  SlideOutlineTemplateId,
  SlideOutlineTemplateDefinition
> = {
  'google-sites-blueprint': {
    id: 'google-sites-blueprint',
    name: 'Slide Layout & Design Studio (10 เลย์เอาต์ + โครงสร้าง 8 ส่วน)',
    shortName: 'Slide Studio 10 เลย์เอาต์',
    sourceLabel: 'ปกหน้า · เรียนแล้วได้อะไร · เนื้อหา N หน้า · กรณีศึกษา · ทบทวนเนื้อหา · สรุป (ตามเนื้อหา) · คำถามท้ายบทพร้อมคำตอบ · ปกหลัง',
    description:
      'โครงสร้างสไลด์การสอนมาตรฐาน 8 ส่วน พร้อมสลับเลย์เอาต์ 16:9 ได้ 10 รูปแบบต่อหน้า แก้ไขข้อความสดบนสไลด์ ครบส่วนท้าย (กรณีศึกษา · ทบทวนเนื้อหา · สรุปประเด็นสำคัญแบบจำง่ายตามจำนวนเนื้อหา · คำถามท้ายบทพร้อมคำตอบ · ปกหลัง) และส่งออกได้ทันที',
    defaultThemePreset: 'minimal-clean',
    accentSwatches: ['#0F766E', '#7DD3FC', '#0F172A'],
    defaultSections: [
      {
        title: 'สไลด์ที่ 1: หน้าปกเนื้อหา (หัวข้อเรื่อง + รายวิชา)',
        phase: 'Intro & Hook',
        slideRole: 'cover',
        weight: 1,
        recommendedLayout: 'title-hero',
        description: 'สไลด์หน้าปกขนาดใหญ่ แสดงชื่อรายวิชา หัวข้อบทเรียน คำโปรย และภาพประกอบหลัก',
      },
      {
        title: 'สไลด์ที่ 2: เรียนวิชานี้แล้วได้อะไร (Learning Outcomes)',
        phase: 'Intro & Hook',
        slideRole: 'outcomes',
        weight: 1,
        recommendedLayout: 'hero-3cards',
        description: 'อธิบายผลลัพธ์การเรียนรู้และทักษะที่ผู้เรียนจะได้รับหลังจบคาบเรียนเป็นการ์ด 3 คอลัมน์ชัดเจน',
      },
      {
        title: 'สไลด์ที่ 3 เป็นต้นไป: เนื้อหาหลักบทเรียน (ตามจำนวน N หน้า)',
        phase: 'Core Content',
        slideRole: 'content',
        weight: 20,
        recommendedLayout: 'split-left-right',
        description: 'ถ่ายทอดเนื้อหาหลักทีละหน้าแบบกระชับ สลับเลย์เอาต์ 10 รูปแบบ (Split, 3-Card, 4-Grid, Timeline, Big Number, Gallery, Comparison, Quote, Visual Top) พร้อม AI Prompt และคำค้น CC0',
      },
      {
        title: 'สไลด์กรณีศึกษา (Case Study)',
        phase: 'Case Study & Workshop',
        slideRole: 'case-study',
        weight: 1,
        recommendedLayout: 'split-left-right',
        description: 'สถานการณ์ตัวอย่างจริงจากภาคธุรกิจหรือวิชาชีพ พร้อมโจทย์วิเคราะห์และจุดเรียนรู้สำคัญ',
      },
      {
        title: 'สไลด์ทบทวนเนื้อหา (Content Review)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'review',
        weight: 1,
        recommendedLayout: 'timeline-steps',
        description: 'สรุปลำดับแก่นความรู้สำคัญของบทเรียนทั้งสัปดาห์แบบเรียงลำดับขั้นตอนเพื่อทบทวนก่อนจบคาบ',
      },
      {
        title: 'สไลด์สรุปประเด็นสำคัญแบบจำง่าย (Key Takeaways)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'summary',
        weight: 2,
        recommendedLayout: 'four-col-grid',
        description: 'สรุปประเด็นสำคัญของเนื้อหาทั้งหมดออกมาเป็นข้อสั้นกระชับ แบบจำง่าย แบ่งจำนวนหน้าตามปริมาณเนื้อหาที่สรุป',
      },
      {
        title: 'สไลด์คำถามท้ายบท พร้อมคำตอบ (End-of-Chapter Q&A)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'questions',
        weight: 1,
        recommendedLayout: 'comparison-table',
        description: 'คำถามท้ายบท 3 ข้อคู่กับเฉลย/แนวคำตอบชัดเจนแบบ 2 ฝั่ง (ซ้าย: คำถาม · ขวา: คำตอบ/เฉลย)',
      },
      {
        title: 'สไลด์ปกหลัง (Back Cover)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'back-cover',
        weight: 1,
        recommendedLayout: 'quote-takeaway',
        description: 'หน้าปกหลังปิดบทเรียนด้วยข้อคิดสำคัญ สรุปใจความฝากไว้ และช่องทางเรียนรู้เพิ่มเติม',
      },
    ],
  },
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
        slideRole: 'cover',
        weight: 1,
        recommendedLayout: 'title',
        description: 'ชื่อรายวิชา หัวข้อหลักประจำสัปดาห์ กลุ่มผู้เรียน และผู้สอน พร้อมภาพประกอบกรอบสองสี',
      },
      {
        title: 'สิ่งที่จะได้รับเมื่อเรียนจบ (Learning Outcomes)',
        phase: 'Intro & Hook',
        slideRole: 'outcomes',
        weight: 2,
        recommendedLayout: 'card-grid',
        description: 'การ์ด 3 ใบแสดงผลลัพธ์การเรียนรู้ประจำสัปดาห์ (LO1, LO2, LO3) และภาพรวมการเชื่อมโยง',
      },
      {
        title: 'นิยามและหลักการสำคัญ (Core Definitions + TL;DR)',
        phase: 'Core Content',
        slideRole: 'content',
        weight: 6,
        recommendedLayout: 'two-column',
        description: 'อธิบายความหมาย ทฤษฎี และประเด็นหลัก พร้อมกล่องสรุปสาระสำคัญ (TL;DR) และภาพประกอบ',
      },
      {
        title: 'เปรียบเทียบแนวคิด องค์ประกอบ และสมการความสัมพันธ์',
        phase: 'Core Content',
        slideRole: 'content',
        weight: 6,
        recommendedLayout: 'card-grid',
        description: 'การ์ดคู่หรือการ์ดหมวดหมู่เปรียบเทียบวัตถุประสงค์ ประเภท และความสัมพันธ์ของแนวคิดหลัก',
      },
      {
        title: 'สถิติและโครงสร้างในบริบทจริง (Big Stat & Context)',
        phase: 'Core Content',
        slideRole: 'content',
        weight: 5,
        recommendedLayout: 'big-stat',
        description: 'นำเสนอตัวเลขสำคัญ โครงสร้างจริงในประเทศไทย และบทบาทการประยุกต์ใช้',
      },
      {
        title: 'สไลด์กรณีศึกษา (Case Study)',
        phase: 'Case Study & Workshop',
        slideRole: 'case-study',
        weight: 2,
        recommendedLayout: 'split-left-right',
        description: 'ตัวอย่างสถานการณ์จริง ขั้นตอนการวิเคราะห์ และบทเรียนสำคัญที่ถอดได้',
      },
      {
        title: 'สไลด์ทบทวนเนื้อหา (Content Review)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'review',
        weight: 1,
        recommendedLayout: 'timeline-steps',
        description: 'สรุปทบทวนสาระสำคัญทั้งหมดของบทเรียนแบบเรียงลำดับขั้นตอน',
      },
      {
        title: 'สไลด์สรุปประเด็นสำคัญแบบจำง่าย (Key Takeaways)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'summary',
        weight: 2,
        recommendedLayout: 'four-col-grid',
        description: 'สรุปประเด็นสำคัญของเนื้อหาออกมาเป็นข้อสั้นกระชับ แบบจำง่าย จำนวนหน้าตามเนื้อหาที่สรุป',
      },
      {
        title: 'สไลด์คำถามท้ายบท พร้อมคำตอบ (End-of-Chapter Q&A)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'questions',
        weight: 1,
        recommendedLayout: 'comparison-table',
        description: 'คำถามท้ายบท 3 ข้อคู่กับเฉลย/แนวคำตอบชัดเจนครบทุกข้อ',
      },
      {
        title: 'สไลด์ปกหลัง (Back Cover)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'back-cover',
        weight: 1,
        recommendedLayout: 'quote-takeaway',
        description: 'สรุปข้อคิดสำคัญ ช่องทางสอบถาม และปิดบทเรียน',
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
        slideRole: 'cover',
        weight: 1,
        recommendedLayout: 'title',
        description: 'หัวข้อใหญ่โทนดิจิทัล คำโปรยกลุ่มผู้เรียน และภาพประกอบแนวคิดหลัก',
      },
      {
        title: 'กำหนดการและแนะนำผู้สอน / ภาพรวมคาบเรียน',
        phase: 'Intro & Hook',
        slideRole: 'outcomes',
        weight: 2,
        recommendedLayout: 'split-screen',
        description: 'ตารางเวลาเรียนแต่ละช่วง แนะนำบริบทผู้สอน และความพร้อมก่อนเข้าสู่เนื้อหา',
      },
      {
        title: 'ทำไมเรื่องนี้จึงสำคัญตอนนี้? & สถิติเชิงลึก (Insights)',
        phase: 'Intro & Hook',
        slideRole: 'content',
        weight: 3,
        recommendedLayout: 'big-stat',
        description: 'บล็อกสถิติสำคัญ 3 ตัวเลข แนวโน้ม และความเป็นไปได้ที่เกิดขึ้นจริงในอุตสาหกรรม',
      },
      {
        title: 'ปัญหาและความท้าทายที่พบในโลกจริง (Pain Points)',
        phase: 'Core Content',
        slideRole: 'content',
        weight: 2,
        recommendedLayout: 'dark-focus',
        description: 'พื้นเข้มเน้น 3–4 ปัญหาหลักที่องค์กรหรือผู้เรียนต้องเผชิญเพื่อสร้างแรงจูงใจ',
      },
      {
        title: 'เนื้อหาหลักแบบโครงสร้างการ์ด (Core Modules Grid)',
        phase: 'Core Content',
        slideRole: 'content',
        weight: 8,
        recommendedLayout: 'card-grid',
        description: 'แตกองค์ความรู้หลักเป็นชุดการ์ดหัวแถบสีน้ำเงินเข้ม อ่านง่าย เป็นระบบ ครบทุกหัวข้อย่อย',
      },
      {
        title: 'สไลด์กรณีศึกษา (Case Study & Lessons)',
        phase: 'Case Study & Workshop',
        slideRole: 'case-study',
        weight: 2,
        recommendedLayout: 'split-left-right',
        description: 'สรุปเคสตัวอย่างจริงพร้อมถอดบทเรียนสำคัญที่นำไปใช้ได้จริง',
      },
      {
        title: 'สไลด์ทบทวนเนื้อหา (Content Review)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'review',
        weight: 1,
        recommendedLayout: 'timeline-steps',
        description: 'สรุปทบทวนขั้นตอนและประเด็นสำคัญครบทั้งบทเรียน',
      },
      {
        title: 'สไลด์สรุปประเด็นสำคัญแบบจำง่าย (Key Takeaways)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'summary',
        weight: 2,
        recommendedLayout: 'four-col-grid',
        description: 'สรุปประเด็นสำคัญของเนื้อหาออกมาเป็นข้อสั้นกระชับ แบบจำง่าย จำนวนหน้าตามเนื้อหาที่สรุป',
      },
      {
        title: 'สไลด์คำถามท้ายบท พร้อมคำตอบ (End-of-Chapter Q&A)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'questions',
        weight: 1,
        recommendedLayout: 'comparison-table',
        description: 'คำถามท้ายบท 3 ข้อคู่กับแนวคำตอบ/เฉลยชัดเจนครบทุกข้อ',
      },
      {
        title: 'สไลด์ปกหลัง (Back Cover)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'back-cover',
        weight: 1,
        recommendedLayout: 'quote-takeaway',
        description: 'สรุปข้อคิดปิดท้าย ช่องทางติดต่อ และปิดการนำเสนออย่างเป็นทางการ',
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
        slideRole: 'cover',
        weight: 1,
        recommendedLayout: 'title',
        description: 'ภาพพื้นหลังเต็มเฟรมพร้อมแถบเทาสเลทคาดกลาง แสดงชื่อบทเรียนและรายวิชาอย่างสุขุม',
      },
      {
        title: 'บทนำและภาพรวมบริบท (Overview / About Topic)',
        phase: 'Intro & Hook',
        slideRole: 'outcomes',
        weight: 2,
        recommendedLayout: 'two-column',
        description: 'ภาพประกอบด้านซ้ายคู่กับข้อความอธิบายบริบทและขอบเขตเนื้อหาด้านขวา',
      },
      {
        title: 'โครงสร้าง 4 เสาหลัก (4-Pillar Slate Band)',
        phase: 'Core Content',
        slideRole: 'content',
        weight: 5,
        recommendedLayout: 'card-grid',
        description: 'แถบแนวนอนแบ่งคอลัมน์สลับเฉดเทา 4 เสาหลัก แสดงแนวคิดสำคัญแต่ละด้านอย่างชัดเจน',
      },
      {
        title: 'กรณีศึกษา / โครงการเด่น (Overlapping Slate Card)',
        phase: 'Core Content',
        slideRole: 'case-study',
        weight: 5,
        recommendedLayout: 'dark-focus',
        description: 'ภาพประกอบขนาดใหญ่ด้านซ้ายซ้อนทับด้วยการ์ดสีเทาเข้มด้านขวาพร้อมประเด็นวิเคราะห์',
      },
      {
        title: 'สาระสำคัญและข้อพิจารณาหลัก (Minimal Key Points)',
        phase: 'Core Content',
        slideRole: 'content',
        weight: 4,
        recommendedLayout: 'two-column',
        description: 'สรุปข้อพิจารณาหลักแบบเรียบง่าย เว้นช่องไฟสบายตา อ่านชัดเจน',
      },
      {
        title: 'สไลด์กรณีศึกษา (Case Study)',
        phase: 'Case Study & Workshop',
        slideRole: 'case-study',
        weight: 2,
        recommendedLayout: 'split-left-right',
        description: 'สถานการณ์ตัวอย่างจริงพร้อมประเด็นวิเคราะห์และบทเรียนสำคัญ',
      },
      {
        title: 'สไลด์ทบทวนเนื้อหา (Content Review)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'review',
        weight: 1,
        recommendedLayout: 'timeline-steps',
        description: 'สรุปทบทวนสาระสำคัญทั้งบทเรียนแบบเรียงลำดับขั้นตอน',
      },
      {
        title: 'สไลด์สรุปประเด็นสำคัญแบบจำง่าย (Key Takeaways)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'summary',
        weight: 2,
        recommendedLayout: 'four-col-grid',
        description: 'สรุปประเด็นสำคัญของเนื้อหาออกมาเป็นข้อสั้นกระชับ แบบจำง่าย จำนวนหน้าตามเนื้อหาที่สรุป',
      },
      {
        title: 'สไลด์คำถามท้ายบท พร้อมคำตอบ (End-of-Chapter Q&A)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'questions',
        weight: 1,
        recommendedLayout: 'comparison-table',
        description: 'คำถามท้ายบท 3 ข้อคู่กับเฉลย/แนวคำตอบอย่างชัดเจนครบทุกข้อ',
      },
      {
        title: 'สไลด์ปกหลัง (Back Cover)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'back-cover',
        weight: 1,
        recommendedLayout: 'quote-takeaway',
        description: 'หน้าปกหลังสรุปข้อคิดปิดบทเรียนและช่องทางติดต่อผู้สอน',
      },
    ],
  },
  'standard-4phase': {
    id: 'standard-4phase',
    name: 'มาตรฐาน 4 ช่วงการสอน (Standard 16:9)',
    shortName: 'มาตรฐาน 4 ช่วง',
    sourceLabel: 'โครงสร้างมาตรฐานของระบบ (Intro · Core · กรณีศึกษา · ทบทวน · คำถามพร้อมคำตอบ · ปกหลัง)',
    description:
      'แบ่งการสอน 4 ช่วงอัตโนมัติพร้อมครบ 4 สไลด์ส่วนท้าย (กรณีศึกษา · ทบทวนเนื้อหา · คำถามท้ายบทพร้อมคำตอบ · ปกหลัง) และภาพประกอบ CC0',
    defaultThemePreset: 'modern-academic',
    accentSwatches: ['#1E3A8A', '#0284C7', '#EFF6FF'],
    defaultSections: [
      {
        title: 'Intro & Hook (ปกบทเรียน + คำถามชวนคิด + เป้าหมาย SLO)',
        phase: 'Intro & Hook',
        slideRole: 'cover',
        weight: 2,
        recommendedLayout: 'title-hero',
        description: 'เปิดคาบเรียนด้วยหน้าปก คำถามกระตุ้นความสนใจ และเป้าหมาย SLO ประจำสัปดาห์',
      },
      {
        title: 'Core Content (เนื้อหาหลักและทฤษฎีตามหัวข้อย่อย)',
        phase: 'Core Content',
        slideRole: 'content',
        weight: 14,
        recommendedLayout: 'split-left-right',
        description: 'ถ่ายทอดเนื้อหาหลักครบทุกหัวข้อย่อย สลับเลย์เอาต์หลากหลายอ่านง่าย',
      },
      {
        title: 'สไลด์กรณีศึกษา (Case Study)',
        phase: 'Case Study & Workshop',
        slideRole: 'case-study',
        weight: 1,
        recommendedLayout: 'split-left-right',
        description: 'กรณีศึกษาจริงพร้อมประเด็นวิเคราะห์และบทเรียนที่นำไปใช้ได้จริง',
      },
      {
        title: 'สไลด์ทบทวนเนื้อหา (Content Review)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'review',
        weight: 1,
        recommendedLayout: 'timeline-steps',
        description: 'สรุปทบทวนแก่นความรู้สำคัญของบทเรียนทั้งสัปดาห์แบบเรียงลำดับขั้นตอน',
      },
      {
        title: 'สไลด์สรุปประเด็นสำคัญแบบจำง่าย (Key Takeaways)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'summary',
        weight: 2,
        recommendedLayout: 'four-col-grid',
        description: 'สรุปประเด็นสำคัญของเนื้อหาออกมาเป็นข้อสั้นกระชับ แบบจำง่าย จำนวนหน้าตามเนื้อหาที่สรุป',
      },
      {
        title: 'สไลด์คำถามท้ายบท พร้อมคำตอบ (End-of-Chapter Q&A)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'questions',
        weight: 1,
        recommendedLayout: 'comparison-table',
        description: 'คำถามท้ายบท 3 ข้อคู่กับเฉลย/แนวคำตอบอย่างชัดเจนครบทุกข้อ',
      },
      {
        title: 'สไลด์ปกหลัง (Back Cover)',
        phase: 'Wrap-up & Q&A',
        slideRole: 'back-cover',
        weight: 1,
        recommendedLayout: 'quote-takeaway',
        description: 'หน้าปกหลังปิดบทเรียนด้วยข้อคิดสำคัญและช่องทางสอบถามเพิ่มเติม',
      },
    ],
  },
};

export function clampStage6ContentSlideCount(n: number): number {
  const num = Number.isFinite(n) ? Math.round(n) : 10;
  return Math.min(STAGE6_MAX_CONTENT_SLIDES, Math.max(STAGE6_MIN_CONTENT_SLIDES, num));
}

export function computeStage6SummarySlideCount(contentSlideCountInput: number): number {
  const safeN = clampStage6ContentSlideCount(contentSlideCountInput);
  if (safeN <= 6) return 1;
  if (safeN <= 14) return 2;
  if (safeN <= 22) return 3;
  if (safeN <= 32) return 4;
  if (safeN <= 44) return 5;
  return 6;
}

export function computeStage6BlueprintTotalSlides(
  contentSlideCountInput: number,
  explicitSummaryCount?: number
): number {
  const safeN = clampStage6ContentSlideCount(contentSlideCountInput);
  const summaryCount =
    typeof explicitSummaryCount === 'number' && Number.isFinite(explicitSummaryCount)
      ? Math.min(8, Math.max(1, Math.round(explicitSummaryCount)))
      : computeStage6SummarySlideCount(safeN);
  return Math.min(STAGE6_MAX_SLIDES, safeN + 6 + summaryCount);
}

export function inferStage6ContentSlideCountFromTotal(totalSlidesInput: number): number {
  const target = Math.min(
    STAGE6_MAX_SLIDES,
    Math.max(STAGE6_MIN_SLIDES, Math.round(totalSlidesInput) || 18)
  );
  for (let n = STAGE6_MAX_CONTENT_SLIDES; n >= STAGE6_MIN_CONTENT_SLIDES; n--) {
    if (n + 6 + computeStage6SummarySlideCount(n) <= target) {
      return n;
    }
  }
  return STAGE6_MIN_CONTENT_SLIDES;
}

export function buildGoogleSitesBlueprintOutlineSections(
  contentSlideCountInput: number,
  explicitSummaryCount?: number
): SlideOutlineSection[] {
  const contentCount = clampStage6ContentSlideCount(contentSlideCountInput);
  const summaryCount =
    typeof explicitSummaryCount === 'number' && Number.isFinite(explicitSummaryCount)
      ? Math.min(8, Math.max(1, Math.round(explicitSummaryCount)))
      : computeStage6SummarySlideCount(contentCount);
  const contentEnd = 2 + contentCount;
  const summaryStart = contentEnd + 3;
  const summaryEnd = summaryStart + summaryCount - 1;
  const summaryRangeLabel =
    summaryCount > 1 ? `สไลด์ที่ ${summaryStart}–${summaryEnd}` : `สไลด์ที่ ${summaryStart}`;
  return [
    {
      id: 'gsb-sec-cover',
      title: 'สไลด์ที่ 1: หน้าปกเนื้อหา (หัวข้อเรื่อง + รายวิชา)',
      phase: 'Intro & Hook',
      slideRole: 'cover',
      slideCount: 1,
      recommendedLayout: 'title-hero',
      description: 'สไลด์หน้าปกขนาดใหญ่ แสดงชื่อรายวิชา หัวข้อบทเรียน คำโปรย และภาพประกอบหลัก',
    },
    {
      id: 'gsb-sec-outcomes',
      title: 'สไลด์ที่ 2: เรียนวิชานี้แล้วได้อะไร (Learning Outcomes)',
      phase: 'Intro & Hook',
      slideRole: 'outcomes',
      slideCount: 1,
      recommendedLayout: 'hero-3cards',
      description: 'สรุปสิ่งที่ผู้เรียนจะได้รับและทักษะที่ทำได้จริงหลังเรียนจบ เป็นการ์ด 3 คอลัมน์',
    },
    {
      id: 'gsb-sec-content',
      title: `สไลด์ที่ 3–${contentEnd}: เนื้อหาหลักบทเรียน (${contentCount} หน้า)`,
      phase: 'Core Content',
      slideRole: 'content',
      slideCount: contentCount,
      recommendedLayout: 'split-left-right',
      description: `เนื้อหาบทเรียนจำนวน ${contentCount} หน้า (หน้า 3 ถึงหน้า ${contentEnd}) สลับเลย์เอาต์ 10 รูปแบบ (Split, 3-Card, 4-Grid, Timeline, Big Stat, Gallery, Comparison, Quote, Visual Top) พร้อม AI Image Prompt และคำค้นภาพ CC0`,
    },
    {
      id: 'gsb-sec-casestudy',
      title: `สไลด์ที่ ${contentEnd + 1}: สไลด์กรณีศึกษา (Case Study)`,
      phase: 'Case Study & Workshop',
      slideRole: 'case-study',
      slideCount: 1,
      recommendedLayout: 'split-left-right',
      description: 'กรณีศึกษาจากสถานการณ์จริงพร้อมประเด็นวิเคราะห์และบทเรียนที่ถอดได้',
    },
    {
      id: 'gsb-sec-review',
      title: `สไลด์ที่ ${contentEnd + 2}: สไลด์ทบทวนเนื้อหา (Content Review)`,
      phase: 'Wrap-up & Q&A',
      slideRole: 'review',
      slideCount: 1,
      recommendedLayout: 'timeline-steps',
      description: 'ทบทวนสาระสำคัญทั้งหมดของบทเรียนแบบเรียงลำดับขั้นตอน Step-by-Step',
    },
    {
      id: 'gsb-sec-summary',
      title: `${summaryRangeLabel}: สไลด์สรุปประเด็นสำคัญแบบจำง่าย (${summaryCount} หน้า)`,
      phase: 'Wrap-up & Q&A',
      slideRole: 'summary',
      slideCount: summaryCount,
      recommendedLayout: 'four-col-grid',
      description: `สรุปประเด็นสำคัญของเนื้อหาทั้งหมดออกมาเป็นข้อ แบบจำง่าย (${summaryCount} หน้า ตามปริมาณเนื้อหา ${contentCount} หน้า · หน้าละ 4 ข้อสั้นคมชัดพร้อมคีย์เวิร์ดช่วยจำ)`,
    },
    {
      id: 'gsb-sec-questions',
      title: `สไลด์ที่ ${summaryEnd + 1}: สไลด์คำถามท้ายบท พร้อมคำตอบ (Q&A)`,
      phase: 'Wrap-up & Q&A',
      slideRole: 'questions',
      slideCount: 1,
      recommendedLayout: 'comparison-table',
      description: 'ชุดคำถามท้ายบท 3 ข้อพร้อมเฉลย/แนวคำตอบชัดเจน (ฝั่งซ้าย: คำถาม · ฝั่งขวา: คำตอบ/เฉลย)',
    },
    {
      id: 'gsb-sec-backcover',
      title: `สไลด์ที่ ${summaryEnd + 2}: สไลด์ปกหลัง (Back Cover)`,
      phase: 'Wrap-up & Q&A',
      slideRole: 'back-cover',
      slideCount: 1,
      recommendedLayout: 'quote-takeaway',
      description: 'หน้าปกหลังปิดบทเรียน สรุปข้อคิดสำคัญ ช่องทางติดต่อ และแนวทางนำไปต่อยอดบน Google Sites',
    },
  ];
}

export function buildScaledOutlineSections(
  templateId: SlideOutlineTemplateId,
  totalSlidesInput: number
): SlideOutlineSection[] {
  const totalSlides = Math.min(
    STAGE6_MAX_SLIDES,
    Math.max(STAGE6_MIN_SLIDES, Math.round(totalSlidesInput) || 18)
  );
  if (templateId === 'google-sites-blueprint') {
    const contentCount = inferStage6ContentSlideCountFromTotal(totalSlides);
    return buildGoogleSitesBlueprintOutlineSections(contentCount);
  }
  const template = SLIDE_OUTLINE_TEMPLATES[templateId] || SLIDE_OUTLINE_TEMPLATES['google-sites-blueprint'];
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
    slideRole: d.slideRole,
    slideCount: counts[idx],
    recommendedLayout: d.recommendedLayout,
    description: d.description,
  }));
}

export interface SlideGalleryItem {
  url?: string;
  caption: string;
  credit?: string;
  sourceType?: SlideMediaSourceType;
  sourceUrl?: string;
  license?: string;
  fileName?: string;
}

export interface SlideItem {
  id: string;
  slideNumber: number;
  slideRole?: SlideRoleType;
  phase?: SlidePhaseType;
  sectionTag: string;
  layout?: SlideLayoutType;
  splitDirection?: SlideSplitDirection;
  title: string;
  subtitle?: string;
  bulletPoints: string[];
  visualCue: string;
  aiImagePrompt?: string;
  cc0SearchKeywords?: string;
  imageKeywords?: string;
  imageUrl?: string;
  imageCredit?: string;
  imageCaption?: string;
  imageSourceType?: SlideMediaSourceType;
  imageSourceUrl?: string;
  imageLicense?: string;
  imageFileName?: string;
  imageDriveLink?: string;
  backgroundMode?: SlideBackgroundMode;
  backgroundColorHex?: string;
  backgroundGradientId?: SlideBackgroundGradientId;
  backgroundGradientDirection?: SlideBackgroundGradientDirection;
  backgroundPatternId?: SlideBackgroundPatternId;
  backgroundImageFit?: 'cover' | 'contain';
  backgroundImageUrl?: string;
  backgroundImageCredit?: string;
  backgroundImageSourceType?: SlideMediaSourceType;
  backgroundImageSourceUrl?: string;
  backgroundImageLicense?: string;
  backgroundImageFileName?: string;
  backgroundOverlayOpacity?: number;
  backgroundOverlayTone?: 'light' | 'dark';
  videoUrl?: string;
  videoTitle?: string;
  videoSourceType?: SlideVideoSourceType;
  videoCredit?: string;
  videoLicense?: string;
  videoStartTime?: string;
  videoFileName?: string;
  videoDriveLink?: string;
  mediaDisplayMode?: 'image' | 'video';
  galleryItems?: SlideGalleryItem[];
  cardImages?: SlideGalleryItem[];
  cardImageKeywords?: string[];
  bigStatValue?: string;
  bigStatLabel?: string;
  bigStatValue2?: string;
  bigStatLabel2?: string;
  quoteText?: string;
  quoteAuthor?: string;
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
  extraMediaAssets?: Stage6ExtraMediaAsset[];
  attributionSheetUrl?: string;
  assetFolderUrl?: string;
  autoReadabilityReport?: Omit<Stage6ReadabilityAnalysisResult, 'slides'>;
  generatedAt: string;
  deckVersion?: number;
  syncedDocumentVersion?: number;
  syncedDocumentHash?: string;
  deckVersionHistory?: import('./instructorReview.ts').InstructorDeckVersionEntry[];
  instructorReviewHistory?: import('./instructorReview.ts').InstructorReviewHistoryEntry[];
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

export interface Stage9DiagramNode {
  id: string;
  stepNumber: string;
  title: string;
  subtitle: string;
  detail: string;
  badgeText?: string;
}

export interface Stage9ComparisonTable {
  caption: string;
  headers: string[];
  rows: string[][];
  summaryRecommendation?: string;
}

export interface Stage9TemplateTaskItem {
  id: string;
  kind: 'Formative' | 'Summative';
  title: string;
  trialWeight: string;
  bloomLevel: string;
  difficultyLevel: string;
  formatType: string;
  sloCode: string;
  deliverableText: string;
  criterionTitle?: string;
  weightDisclaimer?: string;
  scale4: string;
  scale3: string;
  scale2: string;
  scale1: string;
  diagramTitle?: string;
  diagramNodes?: Stage9DiagramNode[];
  comparisonTable?: Stage9ComparisonTable;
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
  documentHeaderTitle?: string;
  documentWeekSubtitle?: string;
  documentCopyNote?: string;
  documentSourceSection?: string;
  formativeTask?: Stage9TemplateTaskItem;
  summativeTask?: Stage9TemplateTaskItem;
  generatedAt: string;
}

interface Stage9WeeklyPresetSpec {
  weekNumber: number;
  topicTitle: string;
  formativeTitle: string;
  caseQuote: string;
  formativeSlo: string;
  summativeTitle: string;
  summativeSlo: string;
  summativeDeliverable: string;
  option1Header: string;
  option2Header: string;
  referenceHeader: string;
  diagramNodes: Array<{
    stepNumber: string;
    title: string;
    subtitle: string;
    detail: string;
    badgeText: string;
  }>;
  comparisonRows: string[][];
  summaryRecommendation: string;
}

const BUS22667_STAGE9_WEEKLY_PRESETS: Record<number, Stage9WeeklyPresetSpec> = {
  1: {
    weekNumber: 1,
    topicTitle: 'ความรู้เบื้องต้นเกี่ยวกับกฎหมายและนิติกรรมสัญญา',
    formativeTitle: 'แยกประเด็นจากกรณี · แยกความสามารถของบุคคลและความสมบูรณ์ของนิติกรรม',
    caseQuote: 'ผู้เยาว์อายุ 18 ปี นำเงินเก็บไปทำสัญญาเช่าพื้นที่เปิดคาเฟ่และสั่งซื้อเครื่องชงกาแฟราคาสูงโดยลำพัง',
    formativeSlo: 'SLO-01.1',
    summativeTitle: 'ชิ้นงานประยุกต์ · ความรู้เบื้องต้นเกี่ยวกับกฎหมายและนิติกรรมสัญญา',
    summativeSlo: 'SLO-01.3',
    summativeDeliverable:
      'ทำตารางเทียบอย่างน้อยสองทางเลือกเกี่ยวกับผลทางกฎหมายของนิติกรรมผู้เยาว์ โดยอ้างป.พ.พ. ระบุข้อเท็จจริงที่ยังขาดก่อนเสนอความเห็น',
    option1Header: 'ทางเลือกที่ 1: ให้ผู้แทนโดยชอบธรรมให้สัตยาบันรับรองสัญญา',
    option2Header: 'ทางเลือกที่ 2: บอกล้างนิติกรรมที่เป็นโมฆียะและคืนทรัพย์สิน',
    referenceHeader: 'อ้างอิง ป.พ.พ. / หลักกฎหมาย',
    diagramNodes: [
      {
        stepNumber: '1',
        title: 'ข้อเท็จจริงจากกรณีศึกษา',
        subtitle: 'ผู้เยาว์อายุ 18 ปี ทำสัญญาธุรกิจลำพัง',
        detail: 'ทำสัญญาเช่าพื้นที่และซื้อเครื่องชงกาแฟมูลค่าสูงเพื่อประกอบธุรกิจโดยยังไม่ได้รับความยินยอมล่วงหน้า',
        badgeText: 'Fact Extraction',
      },
      {
        stepNumber: '2',
        title: 'ประเด็นความสามารถและผลของนิติกรรม',
        subtitle: 'โมฆียะกรรม vs ข้อยกเว้นผู้เยาว์ทำได้เอง',
        detail: 'ไม่ได้อยู่ในข้อยกเว้นสมควรแก่ฐานานุรูปและจำเป็นในการดำรงชีพ จึงตกเป็นโมฆียะตาม ป.พ.พ. มาตรา 21',
        badgeText: 'Legal Issue',
      },
      {
        stepNumber: '3',
        title: 'แหล่งตรวจสอบและหลักฐานอ้างอิง',
        subtitle: 'ป.พ.พ. มาตรา 19, 21, 22–27, 175–179',
        detail: 'ตรวจสอบบทบัญญัติเรื่องความสามารถของผู้เยาว์ การได้รับอนุญาตให้ประกอบธุรกิจ และการบอกล้าง/ให้สัตยาบัน',
        badgeText: 'Legal Proof',
      },
      {
        stepNumber: '4',
        title: 'ข้อจำกัดและข้อเท็จจริงที่ต้องถามเพิ่ม',
        subtitle: 'ความยินยอม · การอนุญาตให้ทำธุรกิจ',
        detail: 'ผู้แทนโดยชอบธรรมเคยอนุญาตให้ประกอบธุรกิจค้าขายไว้ก่อนหรือไม่? (ป.พ.พ. มาตรา 27)',
        badgeText: 'Limitations & Decision',
      },
    ],
    comparisonRows: [
      [
        '1. สถานะความสมบูรณ์ของสัญญา',
        'สัญญาที่เคยเป็นโมฆียะกลับสมบูรณ์มาตั้งแต่เริ่มทำนิติกรรม ผูกพันคู่สัญญาทุกฝ่าย',
        'สัญญาตกเป็นโมฆะมาตั้งแต่เริ่มแรก คู่กรณีต้องกลับคืนสู่ฐานะเดิม',
        'ป.พ.พ. มาตรา 21, 176, 177',
        'ผู้ปกครองเคยให้ความยินยอมโดยปริยายหรืออนุญาตให้ผู้เยาว์ประกอบธุรกิจตาม ม.27 หรือไม่?',
      ],
      [
        '2. ผลต่อทรัพย์สินและเงินมัดจำ',
        'ร้านคาเฟ่ดำเนินกิจการต่อได้ เงินมัดจำและเครื่องชงกาแฟใช้ในกิจการตามสัญญาปกติ',
        'ต้องคืนเครื่องชงกาแฟและพื้นที่เช่า ส่วนคู่สัญญาต้องคืนเงินเท่าที่ผู้เยาว์ได้รับประโยชน์ตามหลักลาภมิควรได้',
        'ป.พ.พ. มาตรา 176 วรรคหนึ่ง',
        'เครื่องชงกาแฟถูกเปิดใช้งานจนเสื่อมสภาพแล้วหรือยัง และมีข้อตกลงริบมัดจำอย่างไร?',
      ],
      [
        '3. ผู้มีสิทธิใช้สิทธิทางกฎหมาย',
        'ผู้แทนโดยชอบธรรม หรือผู้เยาว์เมื่อบรรลุนิติภาวะแล้วเป็นผู้ให้สัตยาบัน',
        'ผู้แทนโดยชอบธรรม หรือผู้เยาว์บอกล้างได้ภายในกำหนด 1 ปีนับแต่รู้หรือบรรลุนิติภาวะ',
        'ป.พ.พ. มาตรา 175, 179, 181',
        'คู่สัญญาอีกฝ่ายทราบหรือไม่ว่าผู้ซื้อยังเป็นผู้เยาว์ในขณะทำสัญญา?',
      ],
    ],
    summaryRecommendation:
      'ข้อเสนอแนะเบื้องต้น: ต้องตรวจสอบก่อนว่าผู้แทนโดยชอบธรรมเคยอนุญาตให้ผู้เยาว์ประกอบธุรกิจตาม ป.พ.พ. มาตรา 27 หรือไม่ หากต้องการดำเนินร้านคาเฟ่ต่อควรใช้ทางเลือกที่ 1 คือให้ผู้แทนโดยชอบธรรมทำหนังสือให้สัตยาบันเป็นลายลักษณ์อักษร',
  },
  2: {
    weekNumber: 2,
    topicTitle: 'รูปแบบองค์กรธุรกิจ',
    formativeTitle: 'แยกประเด็นจากกรณี · เลือกโครงสร้างองค์กรจากความเสี่ยง ไม่ใช่จากชื่อ',
    caseQuote: 'ผู้ก่อตั้งสองคนเปิดร้านอาหารโดยมีนักลงทุนใหม่',
    formativeSlo: 'SLO-02.1',
    summativeTitle: 'ชิ้นงานประยุกต์ · รูปแบบองค์กรธุรกิจ',
    summativeSlo: 'SLO-02.3',
    summativeDeliverable:
      'ทำตารางเทียบอย่างน้อยสองทางเลือก โดยอ้างหน้า DBD ระบุข้อเท็จจริงที่ยังขาดก่อนเสนอความเห็น',
    option1Header: 'ทางเลือกที่ 1: ห้างหุ้นส่วนจำกัด (หจก.)',
    option2Header: 'ทางเลือกที่ 2: บริษัทจำกัด (บจก.)',
    referenceHeader: 'อ้างอิงหน้า DBD / กฎหมาย',
    diagramNodes: [
      {
        stepNumber: '1',
        title: 'ข้อเท็จจริงจากกรณีศึกษา',
        subtitle: 'ผู้ก่อตั้ง 2 คน + นักลงทุนใหม่ 1 คน',
        detail:
          'เปิดร้านอาหารร่วมกัน มีผู้ลงแรงบริหารหลัก 2 คน และผู้ร่วมลงเงินทุนใหม่ที่ต้องการจำกัดความเสี่ยงส่วนตัว',
        badgeText: 'Fact Extraction',
      },
      {
        stepNumber: '2',
        title: 'ประเด็นความเสี่ยงและความรับผิด',
        subtitle: 'แยกความรับผิดไม่จำกัด vs จำกัด',
        detail:
          'เปรียบเทียบห้างหุ้นส่วนสามัญ (รับผิดไม่จำกัดทุกคน) ห้างหุ้นส่วนจำกัด (มีหุ้นส่วนจำกัดความรับผิด) และบริษัทจำกัด (รับผิดไม่เกินค่าหุ้นที่ค้างชำระ)',
        badgeText: 'Risk & Liability',
      },
      {
        stepNumber: '3',
        title: 'แหล่งตรวจสอบและหลักฐานอ้างอิง',
        subtitle: 'ป.พ.พ. และคู่มือจดทะเบียน DBD',
        detail:
          'ตรวจสอบหลักเกณฑ์จากกรมพัฒนาธุรกิจการค้า (DBD) และประมวลกฎหมายแพ่งและพาณิชย์ ว่าด้วยห้างหุ้นส่วนและบริษัท',
        badgeText: 'DBD & Legal Proof',
      },
      {
        stepNumber: '4',
        title: 'ข้อจำกัดและข้อเท็จจริงที่ต้องถามเพิ่ม',
        subtitle: 'อำนาจบริหาร · สัดส่วนทุน · การโอนหุ้น',
        detail:
          'นักลงทุนใหม่ต้องการร่วมบริหารหรือไม่? (หากเป็นหุ้นส่วนจำกัดความรับผิดแล้วสอดเข้าจัดการ จะต้องรับผิดไม่จำกัด)',
        badgeText: 'Limitations & Decision',
      },
    ],
    comparisonRows: [
      [
        '1. โครงสร้างผู้ร่วมทุนและจำนวนขั้นต่ำ',
        'ผู้เป็นหุ้นส่วนตั้งแต่ 2 คนขึ้นไป แบ่งเป็นหุ้นส่วนจำกัดความรับผิด และไม่จำกัดความรับผิด',
        'ผู้เริ่มก่อการ/ผู้ถือหุ้นตั้งแต่ 2 คนขึ้นไป แบ่งทุนเป็นหุ้นมูลค่าหุ้นละเท่าๆ กัน',
        'คู่มือจดทะเบียนนิติบุคคล DBD (หน้าการจดทะเบียนห้างหุ้นส่วน/บริษัทจำกัด) · ป.พ.พ. ม.1077, ม.1097',
        'นักลงทุนใหม่ต้องการถือสัดส่วนทุนกี่เปอร์เซ็นต์ และจะมีผู้ร่วมทุนเพิ่มในอนาคตหรือไม่?',
      ],
      [
        '2. ขอบเขตความรับผิดในหนี้สินของกิจการ',
        'ผู้ก่อตั้ง (หุ้นส่วนผู้จัดการ) รับผิดไม่จำกัดและร่วมกัน ส่วนนักลงทุนใหม่ (จำกัดความรับผิด) รับผิดไม่เกินจำนวนเงินที่รับจะลงหุ้น',
        'ผู้ถือหุ้นทุกคน (รวมทั้งผู้ก่อตั้งและนักลงทุน) รับผิดจำกัดเพียงไม่เกินจำนวนเงินค่าหุ้นที่ยังส่งใช้ไม่ครบ',
        'คู่มือเปรียบเทียบรูปแบบองค์กรธุรกิจ DBD · ป.พ.พ. ม.1077, ม.1096',
        'ผู้ก่อตั้งทั้งสองคนยอมรับความเสี่ยงในการรับผิดไม่จำกัดในฐานะหุ้นส่วนผู้จัดการได้หรือไม่?',
      ],
      [
        '3. อำนาจบริหารจัดการและข้อห้ามของนักลงทุน',
        'เฉพาะหุ้นส่วนไม่จำกัดความรับผิดเป็นผู้จัดการได้ หากหุ้นส่วนจำกัดความรับผิดสอดเข้าจัดการต้องรับผิดไม่จำกัด',
        'บริหารโดยคณะกรรมการบริษัทตามข้อบังคับ นักลงทุนสามารถเป็นกรรมการได้โดยยังจำกัดความรับผิดในฐานะผู้ถือหุ้น',
        'หน้าหลักเกณฑ์อำนาจกรรมการ/หุ้นส่วนผู้จัดการ DBD · ป.พ.พ. ม.1087, ม.1088, ม.1144',
        'นักลงทุนใหม่ต้องการมีอำนาจลงนามผูกพันร้านอาหารหรือร่วมบริหารประจำวันด้วยหรือไม่?',
      ],
      [
        '4. ความคล่องตัวในการโอนหุ้นและการระดมทุนเพิ่ม',
        'การโอนส่วนลงหุ้นของหุ้นส่วนไม่จำกัดความรับผิดต้องได้รับความยินยอมจากหุ้นส่วนคนอื่น',
        'โอนหุ้นได้โดยเสรีเว้นแต่หุ้นชนิดระบุชื่อที่มีข้อบังคับจำกัดไว้ และเพิ่มทุนจดทะเบียนได้สะดวกกว่า',
        'หน้าการแก้ไขเปลี่ยนแปลงรายการทะเบียน DBD · ป.พ.พ. ม.1040, ม.1129',
        'ร้านอาหารมีแผนขยายสาขาหรือระดมทุนจากนักลงทุนรายอื่นเพิ่มภายใน 1–3 ปีหรือไม่?',
      ],
      [
        '5. หน้าที่ทางบัญชี การสอบบัญชี และต้นทุนการดูแล',
        'ต้องจัดทำงบการเงินยื่น DBD ทุกปี (กรณีกำหนดทุน/สินทรัพย์ไม่เกินเกณฑ์อาจได้รับยกเว้นผู้สอบบัญชีรับอนุญาตในบางกรณีภาษี)',
        'ต้องมีผู้สอบบัญชีรับอนุญาต (CPA) ตรวจสอบและรับรองงบการเงินทุกปี รวมถึงต้องประชุมสามัญผู้ถือหุ้นประจำปี',
        'หน้าการนำส่งงบการเงินทางอิเล็กทรอนิกส์ (DBD e-Filing) · พ.ร.บ.การบัญชี พ.ศ. 2543',
        'งบประมาณค่าใช้จ่ายด้านบัญชีและค่าสอบบัญชีต่อปีของร้านอาหารตั้งไว้เท่าใด?',
      ],
    ],
    summaryRecommendation:
      'ข้อเสนอแนะเบื้องต้น: หากผู้ก่อตั้งทั้งสองคนต้องการจำกัดความเสี่ยงส่วนตัวไม่ให้กระทบทรัพย์สินส่วนตัว และนักลงทุนใหม่ต้องการร่วมเป็นกรรมการตรวจสอบกิจการ ควรเลือก "บริษัทจำกัด (บจก.)" แต่ต้องสอบถามข้อเท็จจริงที่ยังขาด 5 ข้อข้างต้นให้ครบก่อนสรุปความเห็นสุดท้าย',
  },
  3: {
    weekNumber: 3,
    topicTitle: 'เอกเทศสัญญาทางธุรกิจ 1 (ซื้อขาย เช่าทรัพย์ เช่าซื้อ)',
    formativeTitle: 'แยกประเด็นจากกรณี · แยกความแตกต่างของสัญญาซื้อขายผ่อนชำระกับสัญญาเช่าซื้อ',
    caseQuote: 'กิจการขนส่งตกลงนำรถตู้มาใช้งานโดยผ่อนชำระ 36 งวด แต่เกิดอุบัติเหตุเสียหายก่อนผ่อนครบ',
    formativeSlo: 'SLO-03.1',
    summativeTitle: 'ชิ้นงานประยุกต์ · เอกเทศสัญญาทางธุรกิจ 1',
    summativeSlo: 'SLO-03.3',
    summativeDeliverable:
      'ทำตารางเทียบอย่างน้อยสองทางเลือก (สัญญาซื้อขายเงินผ่อน vs สัญญาเช่าซื้อ) โดยอ้าง ป.พ.พ. และระบุข้อเท็จจริงที่ยังขาดก่อนเสนอความเห็น',
    option1Header: 'ทางเลือกที่ 1: สัญญาซื้อขายผ่อนชำระ (มีเงื่อนไขโอนกรรมสิทธิ์)',
    option2Header: 'ทางเลือกที่ 2: สัญญาเช่าซื้อ (Hire-Purchase)',
    referenceHeader: 'อ้างอิง ป.พ.พ. / สคบ.',
    diagramNodes: [
      {
        stepNumber: '1',
        title: 'ข้อเท็จจริงจากกรณีศึกษา',
        subtitle: 'นำรถตู้มาใช้ธุรกิจ ผ่อน 36 งวด',
        detail: 'กิจการรับมอบรถตู้มาใช้งานแล้วเกิดความเสียหายระหว่างยังชำระค่างวดไม่ครบตามสัญญา',
        badgeText: 'Fact Extraction',
      },
      {
        stepNumber: '2',
        title: 'ประเด็นกรรมสิทธิ์และภัยพิบัติ',
        subtitle: 'เวลาโอนกรรมสิทธิ์ & การบอกเลิกสัญญา',
        detail: 'เปรียบเทียบเวลาที่กรรมสิทธิ์โอนไปยังผู้ซื้อ/ผู้เช่าซื้อ และสิทธิในการบอกเลิกสัญญาของผู้เช่าซื้อ',
        badgeText: 'Ownership & Risk',
      },
      {
        stepNumber: '3',
        title: 'แหล่งตรวจสอบและหลักฐานอ้างอิง',
        subtitle: 'ป.พ.พ. ม.453, 459, 572–574',
        detail: 'ตรวจสอบบทบัญญัติเรื่องสัญญาซื้อขายมีเงื่อนไข และแบบของสัญญาเช่าซื้อที่ต้องทำเป็นหนังสือ',
        badgeText: 'Legal Proof',
      },
      {
        stepNumber: '4',
        title: 'ข้อจำกัดและข้อเท็จจริงที่ต้องถามเพิ่ม',
        subtitle: 'แบบของสัญญา · เงื่อนไขประกันภัย',
        detail: 'สัญญาทำเป็นหนังสือหรือไม่ และมีข้อสัญญากำหนดเรื่องการรับบาปเคราะห์/ประกันภัยไว้อย่างไร?',
        badgeText: 'Missing Facts',
      },
    ],
    comparisonRows: [
      [
        '1. แบบของสัญญาและการโอนกรรมสิทธิ์',
        'กรรมสิทธิ์โอนทันทีเว้นแต่มีเงื่อนไขหน่วงเหนี่ยวตาม ม.459',
        'ต้องทำเป็นหนังสือมิฉะนั้นเป็นโมฆะ กรรมสิทธิ์ยังเป็นของผู้ให้เช่าซื้อจนกว่าจะชำระครบ',
        'ป.พ.พ. มาตรา 458, 459, 572',
        'สัญญาที่ทำไว้ได้ทำเป็นหนังสือลงลายมือชื่อคู่สัญญาทั้งสองฝ่ายหรือไม่?',
      ],
      [
        '2. สิทธิบอกเลิกสัญญาของผู้ใช้ทรัพย์',
        'ผู้ซื้อไม่สามารถบอกเลิกสัญญาฝ่ายเดียวด้วยการส่งมอบทรัพย์คืนได้ เว้นแต่ผู้ขายผิดสัญญา',
        'ผู้เช่าซื้อมีสิทธิบอกเลิกสัญญาในเวลาใดก็ได้ด้วยตนเองโดยส่งมอบทรัพย์กลับคืนแก่เจ้าของ',
        'ป.พ.พ. มาตรา 573',
        'กิจการขนส่งต้องการคืนรถเพื่อระงับภาระหนี้งวดในอนาคตหรือไม่?',
      ],
      [
        '3. การผิดนัดชำระค่างวดและการริบเงิน',
        'บังคับตามเงื่อนไขการผิดนัดในสัญญาซื้อขายและหลักเบี้ยปรับ',
        'ต้องผิดนัดชำระสองคราวติดๆ กัน หรือกระทำผิดสัญญาในข้อที่เป็นส่วนสำคัญ เจ้าของจึงบอกเลิกสัญญาได้',
        'ป.พ.พ. มาตรา 574',
        'กิจการค้างชำระค่างวดแล้วกี่งวด และมีการทำประกันภัยชั้น 1 คุ้มครองซากทรัพย์หรือไม่?',
      ],
    ],
    summaryRecommendation:
      'ข้อเสนอแนะเบื้องต้น: หากธุรกิจต้องการความยืดหยุ่นในการคืนทรัพย์เมื่อธุรกิจเปลี่ยนแผน ควรเลือกโครงสร้าง "สัญญาเช่าซื้อ" ตาม ป.พ.พ. ม.572–573 แต่ต้องตรวจสอบเงื่อนไขความรับผิดกรณีทรัพย์สูญหายและกรมธรรม์ประกันภัยก่อน',
  },
};

export function createBus22667Stage9TemplateData(weekNumber = 2): Stage9ActivityData {
  const safeWeek = Math.max(1, Math.min(15, Math.round(weekNumber || 2)));
  const weekPad = String(safeWeek).padStart(2, '0');
  const busSession =
    BUS22667_TEMPLATE_SESSIONS.find((s) => s.weekNumber === safeWeek) ||
    BUS22667_TEMPLATE_SESSIONS[1];

  const preset = BUS22667_STAGE9_WEEKLY_PRESETS[safeWeek];
  const topicClean =
    preset?.topicTitle ||
    (busSession.contentGroup || busSession.commonCampusTopics || '')
      .replace(/^สัปดาห์ที่\s*\d+\s*[:：-]?\s*/i, '')
      .trim() ||
    'รูปแบบองค์กรธุรกิจ';

  const rawSlo1 = busSession.sloItems[0]?.code || `SLO-${weekPad}.1`;
  const rawSlo3 =
    busSession.sloItems[2]?.code ||
    busSession.sloItems[busSession.sloItems.length - 1]?.code ||
    `SLO-${weekPad}.3`;

  const formatSloDash = (code: string, fallbackIdx: number) => {
    const m = code.match(/SLO[- ]?0?(\d+)\.(\d+)/i);
    if (m) return `SLO-${String(Number(m[1])).padStart(2, '0')}.${m[2]}`;
    return `SLO-${weekPad}.${fallbackIdx}`;
  };

  const slo1Code = preset?.formativeSlo || formatSloDash(rawSlo1, 1);
  const slo3Code = preset?.summativeSlo || formatSloDash(rawSlo3, 3);
  const slo1Desc = busSession.sloItems[0]?.description || `อธิบายหลักเกณฑ์สำคัญของ${topicClean}`;
  const slo2Desc = busSession.sloItems[1]?.description || `วิเคราะห์ความเสี่ยงและผลทางกฎหมายของ${topicClean}`;
  const slo3Desc =
    busSession.sloItems[2]?.description || `ประยุกต์ใช้และเปรียบเทียบทางเลือกในหัวข้อ${topicClean}`;

  const caseQuote =
    preset?.caseQuote ||
    `ผู้ประกอบการต้องตัดสินใจเลือกแนวทางปฏิบัติและประเมินความเสี่ยงด้าน${topicClean}จากข้อเท็จจริงที่จำกัด`;

  const formativeTask: Stage9TemplateTaskItem = {
    id: `formative-w${weekPad}`,
    kind: 'Formative',
    title:
      preset?.formativeTitle ||
      `แยกประเด็นจากกรณี · วิเคราะห์หลักเกณฑ์และความเสี่ยงด้าน${topicClean}`,
    trialWeight: '0%',
    bloomLevel: 'Understand',
    difficultyLevel: 'ง่าย',
    formatType: 'วิเคราะห์กรณี',
    sloCode: slo1Code,
    deliverableText: `อธิบายกรณี «${caseQuote}» เป็นแผนผังสั้น`,
    criterionTitle: 'ความถูกต้องของประเด็นและหลักฐาน',
    scale4: 'แยกข้อมูลถูกต้อง ระบุแหล่งตรวจ และอธิบายข้อจำกัด',
    scale3: 'แยกข้อมูลหลักและให้หลักฐานที่ตรงประเด็น',
    scale2: 'แยกได้บางส่วน แต่สับสนหลักฐานกับข้อสันนิษฐาน',
    scale1: 'ยังอธิบายประเด็นหลักไม่ได้ ให้ทวนแล้วส่งใหม่',
    diagramTitle: `แผนผังสั้น: การวิเคราะห์กรณี «${caseQuote}»`,
    diagramNodes: preset
      ? preset.diagramNodes.map((n, idx) => ({ ...n, id: `node-w${weekPad}-${idx + 1}` }))
      : [
          {
            id: `node-w${weekPad}-1`,
            stepNumber: '1',
            title: 'ข้อเท็จจริงจากกรณีศึกษา',
            subtitle: `บริบทกรณี: ${topicClean}`,
            detail: `แยกข้อเท็จจริงหลัก คู่กรณี และธุรกรรมจากโจทย์: ${slo1Desc}`,
            badgeText: 'Fact Extraction',
          },
          {
            id: `node-w${weekPad}-2`,
            stepNumber: '2',
            title: 'ประเด็นความเสี่ยงและผลทางกฎหมาย',
            subtitle: 'แยกข้อเท็จจริงออกจากข้อสันนิษฐาน',
            detail: `วิเคราะห์สิทธิ หน้าที่ และความรับผิด: ${slo2Desc}`,
            badgeText: 'Risk & Liability',
          },
          {
            id: `node-w${weekPad}-3`,
            stepNumber: '3',
            title: 'แหล่งตรวจสอบและหลักฐานอ้างอิง',
            subtitle: 'ตัวบทกฎหมาย / คู่มือหน่วยงานราชการ',
            detail: `ตรวจสอบหลักเกณฑ์ทางการ (ป.พ.พ. / ประมวลรัษฎากร / คู่มือ DBD / สรรพากร) ที่ใช้ยืนยันประเด็นในสัปดาห์ที่ ${weekPad}`,
            badgeText: 'Official Proof',
          },
          {
            id: `node-w${weekPad}-4`,
            stepNumber: '4',
            title: 'ข้อจำกัดและข้อเท็จจริงที่ต้องถามเพิ่ม',
            subtitle: 'ข้อมูลที่ต้องตรวจสอบก่อนตัดสินใจ',
            detail: `ระบุเงื่อนไขและข้อเท็จจริงที่ยังขาดเพื่อนำไปใช้เปรียบเทียบทางเลือกในขั้น Summative (${slo3Desc})`,
            badgeText: 'Limitations & Decision',
          },
        ],
  };

  const summativeTask: Stage9TemplateTaskItem = {
    id: `summative-w${weekPad}`,
    kind: 'Summative',
    title: preset?.summativeTitle || `ชิ้นงานประยุกต์ · ${topicClean}`,
    trialWeight: '100%',
    bloomLevel: 'Analyze',
    difficultyLevel: 'ปานกลาง',
    formatType: 'แบบฝึกหัด',
    sloCode: slo3Code,
    deliverableText:
      preset?.summativeDeliverable ||
      `ทำตารางเทียบอย่างน้อยสองทางเลือกในเรื่อง «${topicClean}» โดยอ้างแหล่งข้อมูลทางการ ระบุข้อเท็จจริงที่ยังขาดก่อนเสนอความเห็น`,
    weightDisclaimer:
      'น้ำหนัก 100% เฉพาะคะแนนกิจกรรมทดลองสัปดาห์นี้ ไม่ใช่น้ำหนักทางการของรายวิชา',
    criterionTitle: 'ความชัดเจนของผลลัพธ์ เหตุผล แหล่งที่มา และข้อจำกัด',
    scale4: 'แสดงผลลัพธ์ชัด ตรวจสอบเหตุผล แหล่งที่มา และข้อจำกัดได้ครบ',
    scale3: 'ผลลัพธ์และเหตุผลถูกต้องในส่วนหลัก มีหลักฐานตรวจได้',
    scale2: 'เข้าประเด็นบางส่วน แต่หลักฐานหรือวิธีใช้ยังไม่ครบ',
    scale1: 'ชิ้นงานไม่แสดงหลักฐานหรือไม่ตอบผลลัพธ์',
    comparisonTable: {
      caption:
        safeWeek === 2
          ? 'ตารางเปรียบเทียบทางเลือกรูปแบบองค์กรธุรกิจ (อ้างอิงข้อมูลกรมพัฒนาธุรกิจการค้า DBD)'
          : `ตารางเปรียบเทียบทางเลือกประยุกต์: ${topicClean} (${slo3Code})`,
      headers: [
        'ประเด็นเปรียบเทียบ',
        preset?.option1Header || `ทางเลือกที่ 1: แนวทางปฏิบัติตามเกณฑ์มาตรฐาน (${topicClean})`,
        preset?.option2Header || `ทางเลือกที่ 2: แนวทางทางเลือก/ข้อยกเว้นตามกฎหมาย (${topicClean})`,
        preset?.referenceHeader || 'อ้างอิงหน่วยงานทางการ / ตัวบทกฎหมาย',
        'ข้อเท็จจริงที่ยังขาดก่อนเสนอความเห็น',
      ],
      rows: preset
        ? preset.comparisonRows
        : [
            [
              `1. หลักเกณฑ์และองค์ประกอบหลัก (${slo1Code})`,
              `เข้าองค์ประกอบหลักตามแนวทางที่ 1: ${slo1Desc}`,
              `ใช้โครงสร้างหรือข้อยกเว้นทางเลือกที่ 2 ตามเงื่อนไขเฉพาะของธุรกิจ`,
              `ตัวบทกฎหมายและคู่มือปฏิบัติราชการประจำหัวข้อ ${topicClean}`,
              'สัญญาหรือข้อตกลงเบื้องต้นของคู่กรณีได้ทำเป็นหนังสือหรือจดทะเบียนต่อพนักงานเจ้าหน้าที่แล้วหรือไม่?',
            ],
            [
              '2. ขอบเขตความรับผิดและความเสี่ยงของธุรกิจ',
              `วิเคราะห์ผลผูกพันและความรับผิด: ${slo2Desc}`,
              'จำกัดขอบเขตความเสี่ยงด้วยข้อสัญญามาตรฐานหรือการแยกความรับผิด',
              'คำพิพากษาบรรทัดฐาน / แนวตอบข้อหารือหน่วยงานกำกับดูแล',
              'ผู้ประกอบการยอมรับเพดานความรับผิดและภาระผูกพันทางการเงินได้ในระดับใด?',
            ],
            [
              `3. ขั้นตอนปฏิบัติ เอกสารหลักฐาน และภาระภาษี/ค่าธรรมเนียม (${slo3Code})`,
              `ดำเนินการจัดทำเอกสารและปฏิบัติตามขั้นตอนมาตรฐาน: ${slo3Desc}`,
              'ดำเนินการผ่านช่องทางอิเล็กทรอนิกส์หรือใช้สิทธิประโยชน์/ข้อยกเว้นตามที่กฎหมายกำหนด',
              'หน้าเว็บไซต์หน่วยงานภาครัฐ (DBD / กรมสรรพากร / กระทรวงแรงงาน)',
              'กรอบระยะเวลาและเอกสารหลักฐานที่กิจการมีอยู่ในปัจจุบันครบถ้วนตามรายการตรวจสอบหรือไม่?',
            ],
          ],
      summaryRecommendation:
        preset?.summaryRecommendation ||
        `ข้อเสนอแนะเบื้องต้น: ให้เปรียบเทียบข้อดี-ข้อจำกัดของทั้งสองทางเลือกในเรื่อง "${topicClean}" โดยยึดหลักฐานจากหน่วยงานทางการ และต้องสอบถามข้อเท็จจริงที่ยังขาดให้ครบก่อนสรุปความเห็น`,
    },
  };

  return {
    weekNumber: safeWeek,
    weekLabel: `สัปดาห์ ${weekPad}`,
    topicTitle: topicClean,
    activityTitle: `กิจกรรมการเรียนรู้ — สัปดาห์ ${weekPad}: ${topicClean}`,
    activityType: 'Formative (วิเคราะห์กรณี + แผนผังสั้น) & Summative (ตารางเปรียบเทียบทางเลือก)',
    groupMode: 'รายบุคคล / กลุ่มย่อย 2–3 คน',
    durationMinutes: 45,
    alignedSloCodes: [formativeTask.sloCode, summativeTask.sloCode],
    documentHeaderTitle: 'กิจกรรมการเรียนรู้',
    documentWeekSubtitle: `สัปดาห์ ${weekPad}: ${topicClean}`,
    documentCopyNote: 'สำเนาเฉพาะส่วนจากชุดเอกสารรายสัปดาห์',
    documentSourceSection: 'เปิดเอกสารต้นฉบับ: Section 4',
    formativeTask,
    summativeTask,
    scenarioOrPrompt: `กรณีศึกษา: «${caseQuote}» ผู้เรียนต้อง (1) แยกประเด็นความเสี่ยงและหลักเกณฑ์เป็นแผนผังสั้นในขั้น Formative (${formativeTask.sloCode}) และ (2) จัดทำตารางเปรียบเทียบอย่างน้อยสองทางเลือกโดยอ้างอิงแหล่งข้อมูลทางการและระบุข้อเท็จจริงที่ยังขาดก่อนเสนอความเห็นในขั้น Summative (${summativeTask.sloCode})`,
    stepByStepInstructions: [
      `ขั้นที่ 1 (Formative · น้ำหนักกิจกรรมทดลอง 0% · ${formativeTask.sloCode}): ${formativeTask.deliverableText}`,
      `ขั้นที่ 2 (ตรวจสอบหลักฐาน): ระบุแหล่งตรวจสอบทางการ (เช่น หน้าเว็บไซต์ DBD / กรมสรรพากร / ตัวบทกฎหมาย) และแยกข้อเท็จจริงออกจากข้อสันนิษฐาน`,
      `ขั้นที่ 3 (Summative · น้ำหนักกิจกรรมทดลอง 100% · ${summativeTask.sloCode}): ${summativeTask.deliverableText}`,
      `ขั้นที่ 4 (ประเมินตามเกณฑ์ 4 ระดับ): ตรวจสอบความครบถ้วนของผลลัพธ์ เหตุผล แหล่งที่มา และข้อจำกัดตามรูบริก ระดับ 4–1`,
    ],
    worksheetTemplateMarkdown: [
      `# ใบงานกิจกรรมการเรียนรู้ — สัปดาห์ ${weekPad}: ${topicClean}`,
      `**ชื่อ-นามสกุล / กลุ่ม:** ........................................................................... **รหัสนักศึกษา:** .................................`,
      '',
      `## ส่วนที่ 1: Formative | ${formativeTask.title}`,
      `- **น้ำหนักกิจกรรมทดลอง:** ${formativeTask.trialWeight} | **Bloom:** ${formativeTask.bloomLevel} | **ระดับ:** ${formativeTask.difficultyLevel} | **รูปแบบ:** ${formativeTask.formatType} | **${formativeTask.sloCode}**`,
      `- **ชิ้นงาน:** ${formativeTask.deliverableText}`,
      '',
      '### แผนผังสั้นสรุปประเด็นจากกรณีศึกษา',
      ...(formativeTask.diagramNodes || []).map(
        (n) => `${n.stepNumber}. **${n.title} (${n.subtitle}):** ${n.detail}`
      ),
      '',
      `## ส่วนที่ 2: Summative | ${summativeTask.title}`,
      `- **น้ำหนักกิจกรรมทดลอง:** ${summativeTask.trialWeight} | **Bloom:** ${summativeTask.bloomLevel} | **ระดับ:** ${summativeTask.difficultyLevel} | **รูปแบบ:** ${summativeTask.formatType} | **${summativeTask.sloCode}**`,
      `- **ชิ้นงาน:** ${summativeTask.deliverableText}`,
      `- **หมายเหตุ:** ${summativeTask.weightDisclaimer || ''}`,
    ].join('\n'),
    rubric: [
      {
        id: `rub-formative-${safeWeek}`,
        criterion: `Formative: ${formativeTask.criterionTitle || 'ความถูกต้องของประเด็นและหลักฐาน'} (${formativeTask.title})`,
        sloCode: formativeTask.sloCode,
        weightPoints: 0,
        excellent: formativeTask.scale4,
        good: formativeTask.scale3,
        fair: formativeTask.scale2,
        needsImprovement: formativeTask.scale1,
      },
      {
        id: `rub-summative-${safeWeek}`,
        criterion: `Summative: ${summativeTask.criterionTitle || 'ความชัดเจนของผลลัพธ์ เหตุผล แหล่งที่มา และข้อจำกัด'} (${summativeTask.title})`,
        sloCode: summativeTask.sloCode,
        weightPoints: 100,
        excellent: summativeTask.scale4,
        good: summativeTask.scale3,
        fair: summativeTask.scale2,
        needsImprovement: summativeTask.scale1,
      },
    ],
    generatedAt: new Date().toISOString(),
  };
}

export function isLegacyOrPlaceholderStage9Data(data: Stage9ActivityData | null | undefined): boolean {
  if (!data) return true;
  if (!data.formativeTask || !data.summativeTask) return true;
  if (!data.formativeTask.diagramNodes || data.formativeTask.diagramNodes.length === 0) return true;
  if (!data.summativeTask.comparisonTable || data.summativeTask.comparisonTable.rows.length === 0) {
    return true;
  }
  const firstRowText = data.summativeTask.comparisonTable.rows[0]?.join(' ') || '';
  if (/ดำเนินการตามแนวทางที่ 1 ของ/.test(firstRowText)) {
    return true;
  }
  return false;
}

export function synthesizeStage9TemplateFromCourseData(params: {
  weekNumber: number;
  weekTopic?: string;
  tqf?: TqfExtractedData | null;
  syllabus?: SyllabusExtractedData | null;
  stage3?: Stage3MappingData | null;
  existing?: Stage9ActivityData | null;
}): Stage9ActivityData {
  const { weekNumber, weekTopic, tqf, stage3, existing } = params;
  const safeWeek = Math.max(1, Math.min(15, Math.round(weekNumber || 2)));
  const weekPad = String(safeWeek).padStart(2, '0');

  const courseIdent = `${tqf?.generalInfo?.courseCode || ''} ${tqf?.generalInfo?.courseTitleTh || ''} ${stage3?.templateDocumentCourseTitle || ''}`;
  const isBus22667 = /BUS22667|กฎหมายธุรกิจและภาษีอากร/i.test(courseIdent);

  const baseTemplate = createBus22667Stage9TemplateData(safeWeek);
  const weekMap = stage3?.mappings?.find((m) => m.weekNumber === safeWeek);
  const templateSession = stage3?.templateSessionPlan?.find((s) => s.weekNumber === safeWeek);

  const rawTopic =
    (isBus22667 && safeWeek === 2
      ? 'รูปแบบองค์กรธุรกิจ'
      : baseTemplate.topicTitle ||
        weekTopic ||
        templateSession?.contentGroup ||
        templateSession?.commonCampusTopics ||
        weekMap?.topic) || 'รูปแบบองค์กรธุรกิจ';
  const cleanTopic =
    rawTopic.replace(/^สัปดาห์(ที่)?\s*\d+\s*[:：-]?\s*/i, '').trim() || rawTopic;

  if (!existing || isLegacyOrPlaceholderStage9Data(existing)) {
    return {
      ...baseTemplate,
      topicTitle: safeWeek === 2 ? 'รูปแบบองค์กรธุรกิจ' : cleanTopic,
      documentWeekSubtitle: `สัปดาห์ ${weekPad}: ${safeWeek === 2 ? 'รูปแบบองค์กรธุรกิจ' : cleanTopic}`,
    };
  }

  const formativeTask: Stage9TemplateTaskItem = {
    ...baseTemplate.formativeTask!,
    ...existing.formativeTask,
    diagramNodes:
      existing.formativeTask?.diagramNodes && existing.formativeTask.diagramNodes.length > 0
        ? existing.formativeTask.diagramNodes
        : baseTemplate.formativeTask!.diagramNodes,
  };

  const summativeTask: Stage9TemplateTaskItem = {
    ...baseTemplate.summativeTask!,
    ...existing.summativeTask,
    comparisonTable:
      existing.summativeTask?.comparisonTable &&
      existing.summativeTask.comparisonTable.rows.length > 0
        ? existing.summativeTask.comparisonTable
        : baseTemplate.summativeTask!.comparisonTable,
  };

  return {
    ...baseTemplate,
    ...existing,
    weekNumber: safeWeek,
    weekLabel: `สัปดาห์ ${weekPad}`,
    topicTitle: existing.topicTitle || cleanTopic,
    documentHeaderTitle: existing.documentHeaderTitle || 'กิจกรรมการเรียนรู้',
    documentWeekSubtitle:
      existing.documentWeekSubtitle || `สัปดาห์ ${weekPad}: ${existing.topicTitle || cleanTopic}`,
    documentCopyNote: existing.documentCopyNote || 'สำเนาเฉพาะส่วนจากชุดเอกสารรายสัปดาห์',
    documentSourceSection: existing.documentSourceSection || 'เปิดเอกสารต้นฉบับ: Section 4',
    formativeTask,
    summativeTask,
    rubric:
      existing.rubric && existing.rubric.length > 0
        ? existing.rubric
        : baseTemplate.rubric,
    generatedAt: existing.generatedAt || new Date().toISOString(),
  };
}

/* ============================================================
   STAGE 10: VIDEO PRODUCTION PACKAGE (STORYBOARD VERSION B & HEYGEN)
   ============================================================ */
export interface StoryboardScene {
  id: string;
  sceneNumber: number;
  slideNumber?: number;
  sceneCode?: string;
  timecode: string;
  shotType: 'Presenter' | 'Slide' | 'Split-Screen' | 'B-Roll' | 'Demo';
  mediaTypeLabel?: string;
  setCodeAndTotalTime?: string;
  sceneRangeLabel?: string;
  pauseSeconds?: number;
  titleBumperNote?: string;
  sceneTitle?: string;
  coreEssence?: string;
  sloCode?: string;
  visualDescription: string;
  onScreenText: string;
  narrationExcerpt: string;
  checkpointNote?: string;
  checkpointBadge?: string;
  voiceDirection?: string;
  pauseCueNote?: string;
  reviewerNote?: string;
  draftLayoutKind?:
    | 'comparison'
    | 'weights-table'
    | 'calculation'
    | 'flowchart'
    | 'checklist'
    | 'slide-cards';
  slideCaptureDataUrl?: string;
  slideSourceImageUrl?: string;
}

export interface VideoClip {
  id: string;
  clipNumber: number;
  clipCode?: string;
  teachingClipNumber?: string;
  setCode?: string;
  versionLabel?: string;
  title: string;
  targetDurationMinutes: number;
  plannedTimeDisplay?: string;
  estimatedTimeRangeDisplay?: string;
  wordCount?: number;
  wordsPerMinute?: number;
  totalPauseSeconds?: number;
  titleBumperSeconds?: number;
  alignedSlo: string;
  alignedSloDescription?: string;
  learningEvidence?: string;
  sourceReference?: string;
  sourceOriginLabel?: string;
  externalReferenceLabel?: string;
  heygenImportInstruction?: string;
  heygenVerifyInstruction?: string;
  avatarPromptNote: string;
  narrationScript: string;
  storyboard: StoryboardScene[];
}

export interface Stage10VideoPackageData {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  courseCode?: string;
  totalDurationMinutes: number;
  productionOverview: string;
  clips: VideoClip[];
  postProductionNotes: string;
  generatedAt: string;
}

export function formatSecondsToTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const wholeSec = Math.floor(rem);
  const tenths = Math.round((rem - wholeSec) * 10);
  const mm = String(mins).padStart(2, '0');
  const ss = String(wholeSec).padStart(2, '0');
  return tenths > 0 ? `${mm}:${ss}.${tenths}` : `${mm}:${ss}`;
}

export function estimateThaiWordCount(text: string): number {
  const cleaned = (text || '').trim();
  if (!cleaned) return 0;
  const spaceTokens = cleaned.split(/\s+/).filter(Boolean);
  // Rough academic Thai word segmentation estimate (~4.2 chars per Thai word)
  const charCount = cleaned.replace(/\s+/g, '').length;
  return Math.max(spaceTokens.length, Math.round(charCount / 4.2));
}

export function createBus22667W02C23HeyGenExpandedClip(
  stage6Slides?: Stage6SlidesData | null
): VideoClip {
  const baseFiveScenes: StoryboardScene[] = [
    {
      id: 'w02-c23-s01',
      sceneNumber: 1,
      slideNumber: 1,
      sceneCode: 'W02-C23-S01',
      timecode: '00:00–00:52',
      shotType: 'Split-Screen',
      mediaTypeLabel: 'ภาพเปรียบเทียบ',
      setCodeAndTotalTime: 'ชุด B23 รวม 04:27',
      sceneRangeLabel: 'Scene 01–24',
      pauseSeconds: 1.0,
      titleBumperNote: 'ไตเติลต้น 5 วินาที',
      sceneTitle: 'ค่าจดต่ำกว่า แปลว่าคุ้มกว่าหรือไม่',
      coreEssence: 'แยกจ่ายครั้งเดียว จ่ายซ้ำ และภาระงานที่ต้องมีคนรับผิดชอบในตารางหกเดือน',
      sloCode: 'SLO 02.3',
      narrationExcerpt: [
        'ทีมสตูดิโอกำลังเทียบทางเลือกตั้งกิจการค่ะ คนหนึ่งเจอราคาจัดเอกสารเริ่มต้นทางแรกห้าพันบาท อีกทางหนึ่งหนึ่งหมื่นบาท จึงบอกว่าเลือกทางแรกได้เลย',
        'จ่ายวันแรกน้อยกว่าแปลว่าประหยัดกว่าไหม ยังตอบไม่ได้ค่ะ เพราะสองราคานั้นอาจเป็นเพียงค่าบริการเตรียมเอกสาร ไม่ใช่ค่าใช้ทั้งหมด',
        'วันนี้จะทำตารางหกเดือน แยกจ่ายครั้งเดียว จ่ายซ้ำ และภาระงานที่ต้องมีคนรับผิดชอบ แล้วค่อยเทียบว่าต่างกันตรงไหน',
      ].join('\n'),
      onScreenText: [
        'ค่าจดต่ำกว่า แปลว่าคุ้มกว่าหรือไม่',
        'ทางแรก: ค่าจัดเอกสารเริ่มต้น 5,000 บาท',
        'ทางที่สอง: ค่าจัดเอกสารเริ่มต้น 10,000 บาท',
        'ตาราง 6 เดือน: จ่ายครั้งเดียว · จ่ายซ้ำ · ภาระงาน',
      ].join('\n'),
      visualDescription: 'แสดงตารางเปรียบเทียบค่าจัดเอกสารเริ่มต้น 5,000 บาท กับ 10,000 บาท และกรอบเวลา 6 เดือน',
      checkpointNote: 'ไม่ตัดสินจากค่าบริการเตรียมเอกสารวันแรกเพียงอย่างเดียว',
      checkpointBadge: '[เปิดด้วยตัวเลขล่อใจ]',
      voiceDirection:
        'Start with the comparison error and pause after the cost question. Give “จ่ายวันแรกน้อยกว่าแปลว่าประหยัดกว่าไหม” a clear, conversational emphasis.',
      pauseCueNote: 'เว้น 1.0 วินาที หลัง “จ่ายวันแรกน้อยกว่าแปลว่าประหยัดกว่าไหม”',
      reviewerNote: '',
      draftLayoutKind: 'comparison',
    },
    {
      id: 'w02-c23-s02',
      sceneNumber: 2,
      slideNumber: 2,
      sceneCode: 'W02-C23-S02',
      timecode: '00:52–01:46',
      shotType: 'Slide',
      mediaTypeLabel: 'ตารางหลักฐาน',
      setCodeAndTotalTime: 'ชุด B23 รวม 04:27',
      sceneRangeLabel: 'Scene 01–24',
      pauseSeconds: 1.0,
      sceneTitle: 'ตั้งช่วงเวลาเดียวกันก่อน',
      coreEssence: 'คำนวณตัวเลขสมมติในช่วง 6 เดือนเท่ากัน แยกค่าจ่ายครั้งเดียวออกจากรายเดือน',
      sloCode: 'SLO 02.3',
      narrationExcerpt: [
        'เทียบในช่วงหกเดือนเหมือนกัน สมมติทางแรกมีค่าจัดเอกสารห้าพันและบริการบัญชีเดือนละสี่พัน รวมตัวเลขสมมติหกเดือนได้สองหมื่นเก้าพัน',
        'ทางที่สองหนึ่งหมื่นและเดือนละสองพัน รวมสองหมื่นสองพันค่ะ ตัวเลขนี้ใช้ฝึกจัดตาราง ไม่ใช่ราคามาตรฐาน',
        'ถ้าค่าบริการสองเจ้าไม่ครอบคลุมงานเหมือนกัน ต้องใส่รายการที่จะให้เขาทำเทียบข้างกันด้วย เช่น งานบันทึกข้อมูล รายงาน และงานที่คิดแยก',
        'อย่านำค่าจ่ายครั้งเดียวไปคูณหกเหมือนค่าใช้จ่ายรายเดือน',
      ].join('\n'),
      onScreenText: [
        'เทียบในช่วง 6 เดือนเหมือนกัน',
        'ทางแรก: 5,000 + (4,000 × 6) = 29,000 บาท',
        'ทางที่สอง: 10,000 + (2,000 × 6) = 22,000 บาท',
        'กติกา: แยกค่าจ่ายครั้งเดียวออกจากค่ารายเดือน',
      ].join('\n'),
      visualDescription: 'แสดงตารางคำนวณต้นทุน 6 เดือนของทั้งสองทางเลือกพร้อมรายการขอบเขตงานบัญชี',
      checkpointNote: 'ระวังการนำค่าจ่ายครั้งเดียวไปคูณจำนวนเดือน',
      checkpointBadge: '[อธิบายด้วยการคิดเลข]',
      voiceDirection:
        'Say each monthly rate and then multiply by six. Keep the estimates explicitly hypothetical. Articulate “เทียบในช่วงหกเดือนเหมือนกัน” deliberately without rushing.',
      pauseCueNote: 'เว้น 1.0 วินาที หลัง “เทียบในช่วงหกเดือนเหมือนกัน”',
      reviewerNote: '',
      draftLayoutKind: 'calculation',
    },
    {
      id: 'w02-c23-s03',
      sceneNumber: 3,
      slideNumber: 3,
      sceneCode: 'W02-C23-S03',
      timecode: '01:46–02:38',
      shotType: 'Slide',
      mediaTypeLabel: 'ตารางหลักฐาน',
      setCodeAndTotalTime: 'ชุด B23 รวม 04:27',
      sceneRangeLabel: 'Scene 01–24',
      pauseSeconds: 1.0,
      sceneTitle: 'งานที่จ่ายเงินแล้วก็ยังต้องมีคนทำ',
      coreEssence: 'ระบุผู้รับผิดชอบรวบรวมเอกสาร ตรวจสอบ และอนุมัติตามคู่มือกรมพัฒนาธุรกิจการค้า',
      sloCode: 'SLO 02.3',
      narrationExcerpt: [
        'นอกจากเงิน ให้เปิดช่องภาระงานค่ะ ใครรวบรวมเอกสาร ใครตรวจ และใครอนุมัติ สมมติบริการทางที่สองราคาต่ำกว่า',
        'แต่ทีมต้องจัดใบเสร็จและกระทบยอดเองทุกเดือน ให้ใส่เวลาและคนที่ทำได้จริง สำหรับนิติบุคคลแต่ละประเภท',
        'ให้ตรวจหน้าที่บัญชีและเอกสารจากคู่มือทางการก่อนสรุป แล้วเช็กว่าราคาที่เสนอครอบคลุมหน้าที่นั้นแค่ไหน อย่าอ่านคำว่าดูแลบัญชีแล้วคิดว่ารวมทุกงาน',
      ].join('\n'),
      onScreenText: [
        'ช่องภาระงานที่ไม่ใช่ตัวเงิน',
        'เกณฑ์ 1: ใครรวบรวมเอกสารและจัดใบเสร็จ',
        'เกณฑ์ 2: ใครตรวจสอบและกระทบยอดทุกเดือน',
        'เกณฑ์ 3: ใครอนุมัติตามหน้าที่นิติบุคคล (DBD)',
      ].join('\n'),
      visualDescription: 'เปิดคอลัมน์ภาระงานในตาราง ระบุผู้รวบรวมเอกสาร ผู้ตรวจ และผู้อนุมัติ',
      checkpointNote: 'อ้างอิงหน้าที่บัญชีและเอกสารจากคู่มือทางการ (DBD)',
      checkpointBadge: '[เปลี่ยนจังหวะไปเรื่องกำกับ]',
      voiceDirection:
        'Use the work examples to explain the non-price burden. Emphasize assigning ownership. Let “ใครรวบรวมเอกสาร ใครตรวจ และใครอนุมัติ” carry the emphasis; keep the surrounding pace natural.',
      pauseCueNote: 'เว้น 1.0 วินาที หลัง “ใครรวบรวมเอกสาร ใครตรวจ และใครอนุมัติ”',
      reviewerNote: '',
      draftLayoutKind: 'weights-table',
    },
    {
      id: 'w02-c23-s04',
      sceneNumber: 4,
      slideNumber: 4,
      sceneCode: 'W02-C23-S04',
      timecode: '02:38–03:36',
      shotType: 'Slide',
      mediaTypeLabel: 'แผนผังทางเลือก',
      setCodeAndTotalTime: 'ชุด B23 รวม 04:27',
      sceneRangeLabel: 'Scene 01–24',
      pauseSeconds: 2.0,
      sceneTitle: 'ทดสอบค่าใช้จ่ายที่ยังไม่แจ้ง',
      coreEssence: 'ห้ามใส่ศูนย์ในช่องที่ยังไม่รู้ ให้แยกคอลัมน์ราคาที่มีเอกสารกับสถานการณ์สมมติ',
      sloCode: 'SLO 02.3',
      narrationExcerpt: [
        'ถ้าทางที่สองยังไม่บอกค่าช่วยปิดงานสิ้นรอบ ใส่ศูนย์ในช่องที่ยังไม่รู้ได้ไหม ไม่ควรค่ะ ให้เขียนรอยืนยัน แล้วระบุคนที่จะขอราคา',
        'หากสมมติเพิ่มแปดพันบาทเพื่อลองความไวของการตัดสินใจ ยอดตัวอย่างของทางที่สองจะเป็นสามหมื่น สูงกว่าทางแรกหนึ่งพัน',
        'แต่ยังไม่แปลว่านี่คือราคาจริง ให้แยกคอลัมน์ราคาที่มีเอกสารกับสถานการณ์สมมติ เมื่อมีใบเสนอราคาใหม่จึงมาแทนตัวเลขทดลอง',
        'ความต่างที่ดูชัดตอนแรกอาจกลับด้านได้เมื่อเพิ่มงานที่ยังไม่รวม',
      ].join('\n'),
      onScreenText: [
        'การจัดการค่าใช้จ่ายที่ยังไม่แจ้ง',
        'ห้ามใส่ 0 ในช่องที่ยังไม่รู้ → ให้ระบุ “รอยืนยัน”',
        'ทดสอบเพิ่มค่าปิดงบสมมติ +8,000 บาท → รวม 30,000 บาท',
        'แยกคอลัมน์ “ราคาที่มีเอกสาร” กับ “สถานการณ์สมมติ”',
      ].join('\n'),
      visualDescription: 'แสดงแผนผังทดสอบความไว (Sensitivity) เมื่อเพิ่มค่าปิดงานสิ้นรอบ 8,000 บาท',
      checkpointNote: 'ไม่แทนค่าที่ไม่รู้ด้วยเลขศูนย์ และแยกตัวเลขสมมติออกจากใบเสนอราคาจริง',
      checkpointBadge: '[เว้นก่อนหาคำตอบ]',
      voiceDirection:
        'Pause at the missing service fee. Do not replace an unknown value with zero. Slow slightly through “ใส่ศูนย์ในช่องที่ยังไม่รู้ได้ไหม” without adding words.',
      pauseCueNote: 'เว้น 2.0 วินาที หลัง “ใส่ศูนย์ในช่องที่ยังไม่รู้ได้ไหม”',
      reviewerNote: '',
      draftLayoutKind: 'flowchart',
    },
    {
      id: 'w02-c23-s05',
      sceneNumber: 5,
      slideNumber: 5,
      sceneCode: 'W02-C23-S05',
      timecode: '03:36–04:27',
      shotType: 'Slide',
      mediaTypeLabel: 'การ์ดตรวจสอบ',
      setCodeAndTotalTime: 'ชุด B23 รวม 04:27',
      sceneRangeLabel: 'Scene 01–24',
      pauseSeconds: 0.5,
      sceneTitle: 'ให้ผู้อ่านเห็นว่าเงินและเวลาไปที่ไหน',
      coreEssence: 'ตรวจสอบตาราง 6 เดือน รายการที่ยังรอราคา ผู้รับผิดชอบ และจุดเปลี่ยนคำตอบ',
      sloCode: 'SLO 02.3',
      narrationExcerpt: [
        'ลองส่งตารางให้เพื่อนอ่านค่ะ จ่ายครั้งเดียว จ่ายซ้ำ และงานที่ทีมต้องทำ ให้เขาตรวจว่าทั้งสองทางใช้หกเดือนเท่ากัน มีรายการที่ยังรอราคา',
        'และรู้ว่าใครจะเก็บเอกสารหรืออนุมัติท้ายรอบ จากนั้นเขียนหนึ่งประโยคว่า จากตัวเลขสมมติทางไหนต่ำกว่า',
        'และถ้ารายการที่ยังไม่รู้เกินเท่าไรคำตอบจะเปลี่ยน งานนี้ไม่ได้ตัดสินรูปแบบกิจการจากค่าจดอย่างเดียว',
        'แต่ทำให้ทีมเห็นต้นทุนและภาระที่ต้องรับตั้งแต่วันแรกไปจนหลังเปิดค่ะ',
      ].join('\n'),
      onScreenText: [
        'รายการตรวจตารางต้นทุนและภาระงาน 6 เดือน',
        'รายการ 1: แยกจ่ายครั้งเดียว · จ่ายซ้ำ · งานที่ทีมต้องทำ',
        'รายการ 2: ระบุรายการที่ยังรอราคาและผู้รับผิดชอบเอกสาร',
        'รายการ 3: สรุปจุดเปลี่ยนเมื่อรายการที่ยังไม่รู้เกินเกณฑ์',
      ].join('\n'),
      visualDescription: 'ขึ้นการ์ดตรวจสอบ 3 ข้อก่อนส่งตารางให้เพื่อนตรวจทาน',
      checkpointNote: 'ปิดด้วยข้อสรุปแบบมีเงื่อนไขและจุดที่ทำให้คำตอบเปลี่ยน',
      checkpointBadge: '[ปิดด้วยข้อสรุปมีเงื่อนไข]',
      voiceDirection:
        'Finish with a practical checklist. Stop after clear verification criteria. Land on “จ่ายครั้งเดียว จ่ายซ้ำ และงานที่ทีมต้องทำ” as the final emphasis.',
      pauseCueNote: 'เว้น 0.5 วินาที หลัง “จ่ายครั้งเดียว จ่ายซ้ำ และงานที่ทีมต้องทำ”',
      reviewerNote: '',
      draftLayoutKind: 'checklist',
    },
  ];

  // Build full all-slides deck so C23 HeyGen Expanded always covers EVERY slide (1..N)
  const fullDeckClip = buildAllSlidesVersionBClip({
    weekNumber: 2,
    weekTopic: 'รูปแบบองค์กรธุรกิจ',
    stage6Slides,
    clipNumber: 1,
    clipCode: 'C23',
    setCode: 'B23',
    preserveExactW02C23FirstFive: true,
  });

  const combinedScenes =
    fullDeckClip.storyboard.length > baseFiveScenes.length
      ? fullDeckClip.storyboard
      : baseFiveScenes;

  const totalWords = combinedScenes.reduce(
    (sum, s) => sum + Math.max(40, estimateThaiWordCount(s.narrationExcerpt || '')),
    0
  );
  const totalPause = Number(
    combinedScenes.reduce((sum, s) => sum + (s.pauseSeconds ?? 1.0), 0).toFixed(1)
  );

  return {
    id: 'bus22667-w02-c23-heygen-expanded',
    clipNumber: 1,
    clipCode: 'C23',
    teachingClipNumber: '23',
    setCode: 'B23',
    versionLabel: `HeyGen ฉบับขยาย + Storyboard Version B (ครบทุกสไลด์ ${combinedScenes.length} สไลด์)`,
    title: 'งบเปิดกิจการไม่ได้มีแค่ค่าจดทะเบียน',
    targetDurationMinutes: fullDeckClip.targetDurationMinutes || 4,
    plannedTimeDisplay: fullDeckClip.plannedTimeDisplay || '04:27',
    estimatedTimeRangeDisplay: fullDeckClip.estimatedTimeRangeDisplay || '3:41–4:27',
    wordCount: combinedScenes.length === 5 ? 502 : totalWords,
    wordsPerMinute: 120,
    totalPauseSeconds: combinedScenes.length === 5 ? 5.5 : totalPause,
    titleBumperSeconds: 10,
    alignedSlo: 'SLO 02.3',
    alignedSloDescription:
      'แยกค่าเริ่มต้น ค่าใช้จ่ายประจำ ความพร้อมด้านบัญชี และภาระงานกำกับดูแล',
    learningEvidence:
      'หลักฐานการเรียนรู้: ตารางต้นทุนสองทางเลือกในหกเดือน แยกสมมติฐานจากตัวเลขที่ยืนยันได้',
    sourceReference: 'บทพูดต้นฉบับ C23   /   ต้นทาง: เนื้อหาการเรียนรู้สัปดาห์ 02 (กรณีสมมติ)',
    sourceOriginLabel: 'ต้นทาง: เนื้อหาการเรียนรู้สัปดาห์ 02 (กรณีสมมติ)',
    externalReferenceLabel: 'กรมพัฒนาธุรกิจการค้า: หน้าที่ด้านบัญชีและเอกสารของกิจการ',
    heygenImportInstruction:
      'นำเข้าเฉพาะบทพูดใต้ Script ใช้ Panda Voice Director และปุ่ม Pause แยกกัน เพดานคลิป 5:00 นาที',
    heygenVerifyInstruction: 'ต้องตรวจจากไฟล์จริงก่อนใช้',
    avatarPromptNote:
      'นำเข้าเฉพาะบทพูดใต้ Script ใช้ Panda Voice Director และปุ่ม Pause แยกกัน เพดานคลิป 5:00 นาที',
    narrationScript: combinedScenes.map((s) => s.narrationExcerpt).join('\n\n'),
    storyboard: combinedScenes,
  };
}

export function createBus22667W02C25VersionBClip(
  stage6Slides?: Stage6SlidesData | null
): VideoClip {
  const baseFiveC25Scenes: StoryboardScene[] = [
    {
      id: 'w02-c25-s01',
      sceneNumber: 1,
      slideNumber: 1,
      sceneCode: 'W02-C25-S01',
      timecode: '00:00–01:00',
      shotType: 'Split-Screen',
      mediaTypeLabel: 'ภาพเปรียบเทียบ',
      setCodeAndTotalTime: 'ชุด B25 รวม 04:31',
      sceneRangeLabel: 'Scene 01–05',
      pauseSeconds: 1.0,
      titleBumperNote: 'ไตเติลต้น 5 วินาที',
      sceneTitle: 'ไม่เลือกจากความชอบอย่างเดียว',
      coreEssence: 'คะแนนต้องตรวจเหตุผลได้: ทางหนึ่ง (แผนห้าง) กับ ทางสอง (แผนบริษัท)',
      sloCode: 'SLO 02.3',
      narrationExcerpt: [
        'ทีมออกแบบฉลากกำลังเลือกระหว่างห้างหุ้นส่วนที่จดทะเบียนกับบริษัทจำกัดค่ะ คนหนึ่งชอบแผนห้างเพราะเห็นขั้นตอนภายในที่คุยกันได้แล้ว อีกคนชอบแผนบริษัทเพราะเอกสารจัดการความเสี่ยงดูชัดกว่า',
        'ทำอย่างไรให้คนอื่นตรวจเหตุผลเราได้ เราจะทำตารางคะแนนแล้วบอกว่าน้ำหนักมาจากสิ่งที่ทีมให้ความสำคัญ ไม่ใช่ข้อสรุปว่ารูปแบบนั้นดีเสมอ',
        'เกณฑ์มีสี่ช่อง เงินทุน ความยืดหยุ่นในการตัดสินใจ ความต่อเนื่องของการลงนาม และความเสี่ยงด้านที่เสียหายได้มาก',
      ].join('\n'),
      onScreenText: [
        'คะแนนต้องตรวจเหตุผลได้',
        'ทางหนึ่ง: แผนห้าง',
        'ทางสอง: แผนบริษัท',
        'กติกา: ใช้ชุดเกณฑ์เดียวกัน',
      ].join('\n'),
      visualDescription: 'ขึ้นกระดานสองแผนและล็อกลำดับหัวเกณฑ์',
      checkpointNote: 'ไม่ประกาศประเภทที่ดีกว่าโดยไม่มีข้อสมมติ',
      checkpointBadge: '[เปิดเห็นข้อขัดแย้ง]',
      voiceDirection:
        'Read both preferences and pause before introducing the rubric. Give “ทำอย่างไรให้คนอื่นตรวจเหตุผลเราได้” a clear, conversational emphasis.',
      pauseCueNote: 'เว้น 1.0 วินาที หลัง “ทำอย่างไรให้คนอื่นตรวจเหตุผลเราได้”',
      reviewerNote: '',
      draftLayoutKind: 'comparison',
    },
    {
      id: 'w02-c25-s02',
      sceneNumber: 2,
      slideNumber: 2,
      sceneCode: 'W02-C25-S02',
      timecode: '01:00–01:51.5',
      shotType: 'Slide',
      mediaTypeLabel: 'ตารางหลักฐาน',
      setCodeAndTotalTime: 'ชุด B25 รวม 04:31',
      sceneRangeLabel: 'Scene 01–05',
      pauseSeconds: 1.0,
      sceneTitle: 'ตั้งน้ำหนักและอธิบายความหมายคะแนน',
      coreEssence: 'น้ำหนักตัวอย่าง 2 2 1 3: ทุนและตัดสินใจ (2 และ 2) กับ ความต่อเนื่อง (1)',
      sloCode: 'SLO 02.3',
      narrationExcerpt: [
        'สมมติทีมให้เงินทุนกับการตัดสินใจน้ำหนักอย่างละสอง ให้ความต่อเนื่องน้ำหนักหนึ่ง และให้ความเสี่ยงน้ำหนักสาม คะแนนแต่ละเกณฑ์อยู่ระหว่างหนึ่งถึงห้า ยิ่งสูงยิ่งเหมาะกับเป้าหมายค่ะ',
        'ถ้าให้ช่องความเสี่ยงห้า ต้องอธิบายว่าความเสี่ยงที่ทีมรับได้และเอกสารสนับสนุนคืออะไร ไม่ให้ห้าเพียงเพราะชื่อบริษัทดูปลอดภัย',
        'ควรเขียนสมมติฐานให้ครบทั้งสองทาง เช่นใครเป็นผู้ลงทุน ใครจะเซ็น และยังไม่มีเงื่อนไขค้ำส่วนตัวตามร่างที่มีอยู่',
      ].join('\n'),
      onScreenText: [
        'น้ำหนักตัวอย่าง 2 2 1 3',
        'ทุนและตัดสินใจ: 2 และ 2',
        'ความต่อเนื่อง: 1',
        'ความเสี่ยง: 3',
      ].join('\n'),
      visualDescription: 'เปิด 2, 2, 1, 3 ตามลำดับ พร้อมป้ายคะแนน 1–5',
      checkpointNote: 'คะแนนสูงคือเหมาะกว่าในโจทย์นี้',
      checkpointBadge: '[ค่อยอ่านเลขและเกณฑ์]',
      voiceDirection:
        'Read the weights and keep them visibly attached to their criteria. Articulate “ให้ความเสี่ยงน้ำหนักสาม” deliberately without rushing.',
      pauseCueNote: 'เว้น 1.0 วินาที หลัง “ให้ความเสี่ยงน้ำหนักสาม”',
      reviewerNote: '',
      draftLayoutKind: 'weights-table',
    },
    {
      id: 'w02-c25-s03',
      sceneNumber: 3,
      slideNumber: 3,
      sceneCode: 'W02-C25-S03',
      timecode: '01:51.5–02:41.5',
      shotType: 'Split-Screen',
      mediaTypeLabel: 'ภาพเปรียบเทียบ',
      setCodeAndTotalTime: 'ชุด B25 รวม 04:31',
      sceneRangeLabel: 'Scene 01–05',
      pauseSeconds: 1.0,
      sceneTitle: 'คำนวณครั้งแรก',
      coreEssence:
        'ผลคูณรอบแรก: ห้าง (6 + 8 + 3 + 9 = 26) กับ บริษัท (8 + 6 + 4 + 12 = 30)',
      sloCode: 'SLO 02.3',
      narrationExcerpt: [
        'สมมติแผนห้างได้คะแนนสาม สี่ สาม สาม ตามลำดับ เมื่อคูณน้ำหนักจะได้หก บวก แปด บวก สาม บวก เก้า รวมยี่สิบหก',
        'แผนบริษัทได้สี่ สาม สี่ สี่ จึงได้แปด บวกหก บวกสี่ บวกสิบสอง รวมสามสิบ คะแนนต่างกันสี่ แต่ไม่ใช่หลักฐานว่าบริษัทดีกว่าเสมอ',
        'ให้จดข้างช่องเสี่ยงว่าแผนบริษัทได้สี่เพราะร่างในโจทย์ยังไม่กำหนดให้ผู้ก่อตั้งค้ำส่วนตัว หากหลักฐานเรื่องนี้เปลี่ยน ต้องกลับมาตรวจคะแนนข้อนี้โดยเฉพาะ',
      ].join('\n'),
      onScreenText: [
        'ผลคูณรอบแรก',
        'ห้าง: 6 + 8 + 3 + 9 = 26',
        'บริษัท: 8 + 6 + 4 + 12 = 30',
        'ส่วนต่าง: 4 คะแนน',
      ].join('\n'),
      visualDescription: 'เฉลยทีละผลคูณแล้วเปิดยอดทั้งสองพร้อมกัน',
      checkpointNote: '30 ไม่ใช่คำแนะนำให้เลือกบริษัททุกกรณี',
      checkpointBadge: '[ชะลอที่ผลรวม]',
      voiceDirection:
        'Say the weighted totals clearly; note that each score ties to evidence. Let “หก บวก แปด บวก สาม บวก เก้า” carry the emphasis; keep the surrounding pace natural.',
      pauseCueNote: 'เว้น 1.0 วินาที หลัง “หก บวก แปด บวก สาม บวก เก้า”',
      reviewerNote: '',
      draftLayoutKind: 'calculation',
    },
    {
      id: 'w02-c25-s04',
      sceneNumber: 4,
      slideNumber: 4,
      sceneCode: 'W02-C25-S04',
      timecode: '02:41.5–03:39.5',
      shotType: 'Slide',
      mediaTypeLabel: 'แผนผังทางเลือก',
      setCodeAndTotalTime: 'ชุด B25 รวม 04:31',
      sceneRangeLabel: 'Scene 01–05',
      pauseSeconds: 2.0,
      sceneTitle: 'ทดสอบข้อเสนอให้ผู้ก่อตั้งค้ำ',
      coreEssence: 'คะแนนเมื่อเพิ่มข้อค้ำ: ร่างใหม่ (ขอให้ผู้ก่อตั้งค้ำ) กับ บริษัท (30 → 24)',
      sloCode: 'SLO 02.3',
      narrationExcerpt: [
        'นึกว่าผู้ให้ทุนส่งร่างใหม่ ให้ผู้ก่อตั้งค้ำส่วนตัว และทีมประเมินว่าข้อใหม่นี้ทำให้คะแนนด้านความเสี่ยงของแผนบริษัทลดลง',
        'ถ้าคะแนนด้านความเสี่ยงลดจากสี่เหลือสองจะเกิดอะไรขึ้น คำว่าลดในที่นี้คือคะแนนความเหมาะสมลด ไม่ใช่ความเสี่ยงน้อยลงค่ะ',
        'สองคะแนนคูณน้ำหนักสาม เท่ากับหก คะแนนบริษัทจากสามสิบจึงเหลือยี่สิบสี่ ต่ำกว่าแผนห้างที่ได้ยี่สิบหก หากข้ออื่นยังเหมือนเดิม ผลกลับด้าน ให้ระบุว่าใครต้องรับภาระเพิ่มและอ่านร่างค้ำจริงก่อนเลือก',
      ].join('\n'),
      onScreenText: [
        'คะแนนเมื่อเพิ่มข้อค้ำ',
        'ร่างใหม่: ขอให้ผู้ก่อตั้งค้ำ',
        'บริษัท: 30 → 24',
        'ห้าง: 26 คงเดิม',
      ].join('\n'),
      visualDescription: 'เน้นคะแนนเสี่ยง 4 → 2 และผลคูณ 12 → 6 ก่อนสลับอันดับ',
      checkpointNote: 'คะแนนลดหมายถึงความเหมาะสมลด ไม่ใช่ความเสี่ยงลด',
      checkpointBadge: '[เว้นก่อนคำนวณใหม่]',
      voiceDirection:
        'Pause on the changed term, then recompute only the one impacted score. Slow slightly through “ถ้าคะแนนด้านความเสี่ยงลดจากสี่เหลือสองจะเกิดอะไรขึ้น” without adding words.',
      pauseCueNote: 'เว้น 2.0 วินาที หลัง “ถ้าคะแนนด้านความเสี่ยงลดจากสี่เหลือสองจะเกิดอะไรขึ้น”',
      reviewerNote: '',
      draftLayoutKind: 'flowchart',
    },
    {
      id: 'w02-c25-s05',
      sceneNumber: 5,
      slideNumber: 5,
      sceneCode: 'W02-C25-S05',
      timecode: '03:39.5–04:31',
      shotType: 'Slide',
      mediaTypeLabel: 'การ์ดตรวจสอบ',
      setCodeAndTotalTime: 'ชุด B25 รวม 04:31',
      sceneRangeLabel: 'Scene 01–05',
      pauseSeconds: 0.5,
      titleBumperNote: 'ไตเติลท้าย 5 วินาที',
      sceneTitle: 'เก็บตารางสองครั้งไว้คู่กัน',
      coreEssence: 'ตารางเดิมกับตารางทดสอบ: รอบแรก (26 ต่อ 30) กับ เงื่อนไขใหม่ (26 ต่อ 24)',
      sloCode: 'SLO 02.3',
      narrationExcerpt: [
        'เก็บตารางก่อนและหลังไว้คู่กันค่ะ แล้วเขียนว่า คะแนนเปลี่ยนเพราะเงื่อนไขเปลี่ยน ไม่ต้องลบคะแนนครั้งแรกเพราะยังอธิบายที่มาได้',
        'ให้เพื่อนคำนวณใหม่จากน้ำหนักและชี้ว่าทำไมแก้แค่ช่องเดียว ถ้าคู่ค้าเปลี่ยนดอกเบี้ยหรือทำให้ผู้ลงนามไม่พร้อม คะแนนที่ต้องทบทวนอาจเป็นอีกช่อง',
        'งานนี้จบได้เมื่อทีมบอกว่าคะแนนใดยืนยันด้วยเอกสาร คะแนนใดเป็นสมมติฐาน และเงื่อนไขเดียวที่เปลี่ยนคำตอบครั้งนี้คืออะไรค่ะ',
      ].join('\n'),
      onScreenText: [
        'ตารางเดิมกับตารางทดสอบ',
        'รอบแรก: 26 ต่อ 30',
        'เงื่อนไขใหม่: 26 ต่อ 24',
        'เหตุที่ต่าง: ข้อค้ำในร่าง',
      ].join('\n'),
      visualDescription: 'ค้างทั้งสองตารางโดยเน้นเซลล์เดียวที่เปลี่ยน',
      checkpointNote: 'ไม่เปลี่ยนตัวแปรอื่นหรือคู่มือคะแนน',
      checkpointBadge: '[ปิดด้วยเงื่อนไขการตัดสิน]',
      voiceDirection:
        'Conclude with the documented reason for the flip, not an absolute choice. Land on “คะแนนเปลี่ยนเพราะเงื่อนไขเปลี่ยน” as the final emphasis.',
      pauseCueNote: 'เว้น 0.5 วินาที หลัง “คะแนนเปลี่ยนเพราะเงื่อนไขเปลี่ยน”',
      reviewerNote: '',
      draftLayoutKind: 'checklist',
    },
  ];

  // Expand C25 with remaining slides from full deck if stage6Slides or 24-slide deck is requested
  const fullDeckClip = buildAllSlidesVersionBClip({
    weekNumber: 2,
    weekTopic: 'รูปแบบองค์กรธุรกิจ',
    stage6Slides,
    clipNumber: 2,
    clipCode: 'C25',
    setCode: 'B25',
    preserveExactW02C25FirstFive: true,
  });

  const combinedScenes =
    fullDeckClip.storyboard.length > baseFiveC25Scenes.length
      ? fullDeckClip.storyboard
      : baseFiveC25Scenes;

  return {
    id: 'bus22667-w02-c25-version-b',
    clipNumber: 2,
    clipCode: 'C25',
    teachingClipNumber: '25',
    setCode: 'B25',
    versionLabel: `Storyboard Version B + HeyGen ฉบับขยาย (ครบทุกสไลด์ ${combinedScenes.length} สไลด์)`,
    title: 'ให้คะแนนสองทางเลือก แล้วลองเปลี่ยนเงื่อนไขหนึ่งข้อ',
    targetDurationMinutes: fullDeckClip.targetDurationMinutes || 5,
    plannedTimeDisplay: fullDeckClip.plannedTimeDisplay || '04:31',
    estimatedTimeRangeDisplay: fullDeckClip.estimatedTimeRangeDisplay || '3:45–4:31',
    wordCount: fullDeckClip.wordCount || 511,
    wordsPerMinute: 120,
    totalPauseSeconds: fullDeckClip.totalPauseSeconds ?? 5.5,
    titleBumperSeconds: 10,
    alignedSlo: 'SLO 02.3',
    alignedSloDescription:
      'สร้างตารางให้คะแนนแบบโปร่งใส และทดสอบว่าเงื่อนไขการเงินหรือการค้ำทำให้คำตอบกลับด้านหรือไม่',
    learningEvidence:
      'หลักฐานการเรียนรู้: ตารางถ่วงน้ำหนักก่อนและหลังเปลี่ยนเงื่อนไข ระบุเหตุผลและผู้รับความเสี่ยง',
    sourceReference: 'บทพูดต้นฉบับ C25 / ต้นทาง: เนื้อหาการเรียนรู้สัปดาห์ 02 (กรณีสมมติ)',
    sourceOriginLabel: 'ต้นทาง: เนื้อหาการเรียนรู้สัปดาห์ 02 (กรณีสมมติ)',
    externalReferenceLabel: 'กรมพัฒนาธุรกิจการค้า: หน้าที่ด้านบัญชีและเอกสารของกิจการ',
    heygenImportInstruction:
      'นำเข้าเฉพาะบทพูดใต้ Script ใช้ Panda Voice Director และปุ่ม Pause แยกกัน เพดานคลิป 5:00 นาที',
    heygenVerifyInstruction: 'ต้องตรวจจากไฟล์จริงก่อนใช้',
    avatarPromptNote:
      'นำเข้าเฉพาะบทพูดใต้ Script ใช้ Panda Voice Director และปุ่ม Pause แยกกัน เพดานคลิป 5:00 นาที',
    narrationScript: combinedScenes.map((s) => s.narrationExcerpt).join('\n\n'),
    storyboard: combinedScenes,
  };
}

export function buildAllSlidesVersionBClip(params: {
  weekNumber: number;
  weekTopic?: string;
  stage6Slides?: Stage6SlidesData | null;
  stage3?: Stage3MappingData | null;
  clipNumber?: number;
  clipCode?: string;
  setCode?: string;
  preserveExactW02C23FirstFive?: boolean;
  preserveExactW02C25FirstFive?: boolean;
}): VideoClip {
  const {
    weekNumber,
    weekTopic,
    stage6Slides,
    stage3,
    clipNumber = 1,
    clipCode = `C${21 + Math.max(1, Math.min(15, Math.round(weekNumber || 2)))}`,
    setCode = `B${21 + Math.max(1, Math.min(15, Math.round(weekNumber || 2)))}`,
    preserveExactW02C23FirstFive = false,
    preserveExactW02C25FirstFive = false,
  } = params;

  const safeWeek = Math.max(1, Math.min(15, Math.round(weekNumber || 2)));
  const weekPad = String(safeWeek).padStart(2, '0');
  const busSession =
    BUS22667_TEMPLATE_SESSIONS.find((s) => s.weekNumber === safeWeek) ||
    BUS22667_TEMPLATE_SESSIONS[1];
  const templateSession = stage3?.templateSessionPlan?.find((s) => s.weekNumber === safeWeek);

  const topicClean =
    (weekTopic ||
      stage6Slides?.topicTitle ||
      templateSession?.contentGroup ||
      busSession.contentGroup ||
      'รูปแบบองค์กรธุรกิจ')
      .replace(/^สัปดาห์(ที่)?\s*\d+\s*[:：-]?\s*/i, '')
      .trim() || 'รูปแบบองค์กรธุรกิจ';

  const sloList =
    templateSession?.sloItems && templateSession.sloItems.length > 0
      ? templateSession.sloItems
      : busSession.sloItems;
  const primarySlo = sloList[sloList.length - 1] || sloList[0];
  const formattedSloCode = (primarySlo?.code || `SLO ${weekPad}.3`).replace(
    /SLO[- ]?0?(\d+)\.(\d+)/i,
    (_, w, idx) => `SLO ${String(Number(w)).padStart(2, '0')}.${idx}`
  );

  const subTopicsList = (templateSession?.commonCampusTopics || busSession.commonCampusTopics || topicClean)
    .split(/[·•,|/]/)
    .map((t) => t.trim())
    .filter(Boolean);

  // Build default 24-slide deck when Stage 6 slides have not been generated yet,
  // or use 100% of stage6Slides.slides when Stage 6 slides exist!
  const default24SlideBlueprints: Array<{
    slideNumber: number;
    title: string;
    bullets: string[];
    sloCode: string;
    tagBadge: string;
    emphasisPhrase: string;
    voiceDirTemplate: string;
    scriptLines: string[];
  }> = [
    {
      slideNumber: 1,
      title: safeWeek === 2 ? 'ค่าจดต่ำกว่า แปลว่าคุ้มกว่าหรือไม่' : `เปิดโจทย์ปัญหาจริง: ${topicClean}`,
      bullets:
        safeWeek === 2
          ? [
              'ทางแรก: ค่าจัดเอกสารเริ่มต้น 5,000 บาท',
              'ทางที่สอง: ค่าจัดเอกสารเริ่มต้น 10,000 บาท',
              'ตาราง 6 เดือน: จ่ายครั้งเดียว · จ่ายซ้ำ · ภาระงาน',
            ]
          : [
              `โจทย์ตัดสินใจเริ่มต้นในเรื่อง ${topicClean}`,
              'แยกค่าใช้จ่ายวันแรกออกจากภาระผูกพันระยะยาว',
              'ตั้งกรอบเปรียบเทียบให้ใช้เกณฑ์เดียวกัน',
            ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[เปิดด้วยตัวเลขล่อใจ]',
      emphasisPhrase:
        safeWeek === 2
          ? 'จ่ายวันแรกน้อยกว่าแปลว่าประหยัดกว่าไหม'
          : `ดูแค่ตัวเลขวันแรกตัดสินเรื่อง${topicClean}ได้ไหม`,
      voiceDirTemplate:
        safeWeek === 2
          ? 'Start with the comparison error and pause after the cost question. Give “จ่ายวันแรกน้อยกว่าแปลว่าประหยัดกว่าไหม” a clear, conversational emphasis.'
          : `Start with the opening comparison question and pause before answering. Give “ดูแค่ตัวเลขวันแรกตัดสินเรื่อง${topicClean}ได้ไหม” a clear, conversational emphasis.`,
      scriptLines:
        safeWeek === 2
          ? [
              'ทีมสตูดิโอกำลังเทียบทางเลือกตั้งกิจการค่ะ คนหนึ่งเจอราคาจัดเอกสารเริ่มต้นทางแรกห้าพันบาท อีกทางหนึ่งหนึ่งหมื่นบาท จึงบอกว่าเลือกทางแรกได้เลย',
              'จ่ายวันแรกน้อยกว่าแปลว่าประหยัดกว่าไหม ยังตอบไม่ได้ค่ะ เพราะสองราคานั้นอาจเป็นเพียงค่าบริการเตรียมเอกสาร ไม่ใช่ค่าใช้ทั้งหมด',
              'วันนี้จะทำตารางหกเดือน แยกจ่ายครั้งเดียว จ่ายซ้ำ และภาระงานที่ต้องมีคนรับผิดชอบ แล้วค่อยเทียบว่าต่างกันตรงไหน',
            ]
          : [
              `เวลาทีมผู้ประกอบการต้องตัดสินใจเรื่อง${topicClean}ค่ะ มักจะมีคนหยิบตัวเลขหรือเงื่อนไขข้อแรกที่ดูง่ายที่สุดขึ้นมาแล้วสรุปว่าเลือกทางนั้นได้เลย`,
              `ดูแค่ตัวเลขวันแรกตัดสินเรื่อง${topicClean}ได้ไหม ยังตอบไม่ได้ค่ะ เพราะสิ่งที่เห็นตอนเริ่มต้นอาจเป็นเพียงส่วนเดียวของภาระและข้อผูกพันทางกฎหมายทั้งหมด`,
              `วันนี้เราจะมาวางตารางเปรียบเทียบทีละสไลด์ แยกต้นทุน ความเสี่ยง และหน้าที่ที่ต้องมีคนรับผิดชอบ แล้วค่อยดูว่าแต่ละทางต่างกันตรงไหนค่ะ`,
            ],
    },
    {
      slideNumber: 2,
      title: safeWeek === 2 ? 'ตั้งช่วงเวลาเดียวกันก่อน' : `ตั้งกรอบเวลาและฐานเปรียบเทียบเดียวกัน (${topicClean})`,
      bullets:
        safeWeek === 2
          ? [
              'ทางแรก: 5,000 + (4,000 × 6) = 29,000 บาท',
              'ทางที่สอง: 10,000 + (2,000 × 6) = 22,000 บาท',
              'กติกา: แยกค่าจ่ายครั้งเดียวออกจากค่ารายเดือน',
            ]
          : [
              'เทียบในช่วงเวลา 6 เดือนเหมือนกันทั้งสองทางเลือก',
              'แยกค่าใช้จ่ายครั้งเดียวออกจากค่าใช้จ่ายรายเดือน',
              'ระบุขอบเขตงานที่รวมและงานที่คิดแยกชัดเจน',
            ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[อธิบายด้วยการคิดเลข]',
      emphasisPhrase: 'เทียบในช่วงหกเดือนเหมือนกัน',
      voiceDirTemplate:
        'Say each monthly rate and then multiply by six. Keep the estimates explicitly hypothetical. Articulate “เทียบในช่วงหกเดือนเหมือนกัน” deliberately without rushing.',
      scriptLines:
        safeWeek === 2
          ? [
              'เทียบในช่วงหกเดือนเหมือนกัน สมมติทางแรกมีค่าจัดเอกสารห้าพันและบริการบัญชีเดือนละสี่พัน รวมตัวเลขสมมติหกเดือนได้สองหมื่นเก้าพัน',
              'ทางที่สองหนึ่งหมื่นและเดือนละสองพัน รวมสองหมื่นสองพันค่ะ ตัวเลขนี้ใช้ฝึกจัดตาราง ไม่ใช่ราคามาตรฐาน',
              'ถ้าค่าบริการสองเจ้าไม่ครอบคลุมงานเหมือนกัน ต้องใส่รายการที่จะให้เขาทำเทียบข้างกันด้วย เช่น งานบันทึกข้อมูล รายงาน และงานที่คิดแยก',
              'อย่านำค่าจ่ายครั้งเดียวไปคูณหกเหมือนค่าใช้จ่ายรายเดือน',
            ]
          : [
              `ขั้นแรกให้เทียบในช่วงหกเดือนเหมือนกันค่ะ สมมติทางเลือกแรกมีค่าดำเนินการตั้งต้นต่ำกว่าแต่มีค่ารายเดือนสูงกว่า เมื่อคำนวณครบหกเดือนตัวเลขรวมอาจแซงทางเลือกที่สองได้`,
              `ตัวเลขที่ใช้ในสไลด์นี้เป็นตัวเลขสมมติเพื่อฝึกจัดตารางตรวจสอบความคุ้มค่าและความเสี่ยง ไม่ใช่ราคามาตรฐานตายตัวค่ะ`,
              `ถ้าเงื่อนไขของสองทางเลือกไม่ครอบคลุมภาระงานเหมือนกัน ต้องใส่รายการย่อยเทียบข้างกันเสมอ และอย่านำค่าใช้จ่ายครั้งเดียวไปคูณจำนวนเดือนซ้ำค่ะ`,
            ],
    },
    {
      slideNumber: 3,
      title: safeWeek === 2 ? 'งานที่จ่ายเงินแล้วก็ยังต้องมีคนทำ' : `การระบุผู้รับผิดชอบและภาระงานกำกับดูแล (${topicClean})`,
      bullets: [
        'เกณฑ์ 1: ใครรวบรวมเอกสารและจัดใบเสร็จ',
        'เกณฑ์ 2: ใครตรวจสอบและกระทบยอดทุกเดือน',
        'เกณฑ์ 3: ใครอนุมัติตามหน้าที่นิติบุคคล (DBD)',
      ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[เปลี่ยนจังหวะไปเรื่องกำกับ]',
      emphasisPhrase: 'ใครรวบรวมเอกสาร ใครตรวจ และใครอนุมัติ',
      voiceDirTemplate:
        'Use the work examples to explain the non-price burden. Emphasize assigning ownership. Let “ใครรวบรวมเอกสาร ใครตรวจ และใครอนุมัติ” carry the emphasis; keep the surrounding pace natural.',
      scriptLines:
        safeWeek === 2
          ? [
              'นอกจากเงิน ให้เปิดช่องภาระงานค่ะ ใครรวบรวมเอกสาร ใครตรวจ และใครอนุมัติ สมมติบริการทางที่สองราคาต่ำกว่า',
              'แต่ทีมต้องจัดใบเสร็จและกระทบยอดเองทุกเดือน ให้ใส่เวลาและคนที่ทำได้จริง สำหรับนิติบุคคลแต่ละประเภท',
              'ให้ตรวจหน้าที่บัญชีและเอกสารจากคู่มือทางการก่อนสรุป แล้วเช็กว่าราคาที่เสนอครอบคลุมหน้าที่นั้นแค่ไหน อย่าอ่านคำว่าดูแลบัญชีแล้วคิดว่ารวมทุกงาน',
            ]
          : [
              `นอกจากตัวเงินแล้ว ให้เปิดช่องภาระงานกำกับดูแลด้วยค่ะ ใครรวบรวมเอกสาร ใครตรวจ และใครอนุมัติ เพราะต่อให้จ้างผู้ให้บริการภายนอก ทีมก็ยังต้องมีคนรับผิดชอบตรวจทาน`,
              `ให้ระบุเวลาและชื่อผู้รับผิดชอบที่ทำได้จริงในแต่ละเดือน พร้อมตรวจสอบหน้าที่ตามกฎหมายจากคู่มือทางการก่อนสรุปค่ะ`,
              `อย่าอ่านเพียงชื่อบริการสั้นๆ แล้วเหมารวมว่าครอบคลุมทุกหน้าที่ทางกฎหมายของกิจการนะคะ`,
            ],
    },
    {
      slideNumber: 4,
      title: safeWeek === 2 ? 'ทดสอบค่าใช้จ่ายที่ยังไม่แจ้ง' : `การจัดการข้อมูลที่ยังไม่รู้และการทดสอบความไว (Sensitivity Test)`,
      bullets: [
        'ห้ามใส่ 0 ในช่องที่ยังไม่รู้ → ให้ระบุ “รอยืนยัน”',
        'ทดสอบเพิ่มค่าใช้จ่ายปลายงวดสมมติ +8,000 บาท',
        'แยกคอลัมน์ “ราคาที่มีเอกสาร” กับ “สถานการณ์สมมติ”',
      ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[เว้นก่อนหาคำตอบ]',
      emphasisPhrase: 'ใส่ศูนย์ในช่องที่ยังไม่รู้ได้ไหม',
      voiceDirTemplate:
        'Pause at the missing service fee. Do not replace an unknown value with zero. Slow slightly through “ใส่ศูนย์ในช่องที่ยังไม่รู้ได้ไหม” without adding words.',
      scriptLines:
        safeWeek === 2
          ? [
              'ถ้าทางที่สองยังไม่บอกค่าช่วยปิดงานสิ้นรอบ ใส่ศูนย์ในช่องที่ยังไม่รู้ได้ไหม ไม่ควรค่ะ ให้เขียนรอยืนยัน แล้วระบุคนที่จะขอราคา',
              'หากสมมติเพิ่มแปดพันบาทเพื่อลองความไวของการตัดสินใจ ยอดตัวอย่างของทางที่สองจะเป็นสามหมื่น สูงกว่าทางแรกหนึ่งพัน',
              'แต่ยังไม่แปลว่านี่คือราคาจริง ให้แยกคอลัมน์ราคาที่มีเอกสารกับสถานการณ์สมมติ เมื่อมีใบเสนอราคาใหม่จึงมาแทนตัวเลขทดลอง',
              'ความต่างที่ดูชัดตอนแรกอาจกลับด้านได้เมื่อเพิ่มงานที่ยังไม่รวม',
            ]
          : [
              `ถ้าอีกฝ่ายยังไม่แจ้งค่าใช้จ่ายหรือเงื่อนไขท้ายสัญญา ใส่ศูนย์ในช่องที่ยังไม่รู้ได้ไหม ไม่ควรค่ะ ให้เขียนว่ารอยืนยัน แล้วระบุคนที่จะไปขอเอกสารยืนยัน`,
              `หากเราทดลองใส่ตัวเลขสมมติเพิ่มเข้าไปเพื่อดูความไวของการตัดสินใจ จะเห็นว่าทางเลือกที่เคยดูประหยัดกว่าอาจมีต้นทุนรวมสูงกว่าอีกทางทันทีค่ะ`,
              `ให้แยกคอลัมน์ข้อมูลที่มีเอกสารยืนยันออกจากสถานการณ์สมมติเสมอ เมื่อได้เอกสารจริงมาแล้วจึงค่อยนำมาแทนค่าทดลองค่ะ`,
            ],
    },
    {
      slideNumber: 5,
      title: safeWeek === 2 ? 'ให้ผู้อ่านเห็นว่าเงินและเวลาไปที่ไหน' : `รายการตรวจสอบตารางต้นทุนและภาระงานก่อนตัดสินใจ`,
      bullets: [
        'รายการ 1: แยกจ่ายครั้งเดียว · จ่ายซ้ำ · งานที่ทีมต้องทำ',
        'รายการ 2: ระบุรายการที่ยังรอราคาและผู้รับผิดชอบเอกสาร',
        'รายการ 3: สรุปจุดเปลี่ยนเมื่อรายการที่ยังไม่รู้เกินเกณฑ์',
      ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[ปิดด้วยข้อสรุปมีเงื่อนไข]',
      emphasisPhrase: 'จ่ายครั้งเดียว จ่ายซ้ำ และงานที่ทีมต้องทำ',
      voiceDirTemplate:
        'Finish with a practical checklist. Stop after clear verification criteria. Land on “จ่ายครั้งเดียว จ่ายซ้ำ และงานที่ทีมต้องทำ” as the final emphasis.',
      scriptLines:
        safeWeek === 2
          ? [
              'ลองส่งตารางให้เพื่อนอ่านค่ะ จ่ายครั้งเดียว จ่ายซ้ำ และงานที่ทีมต้องทำ ให้เขาตรวจว่าทั้งสองทางใช้หกเดือนเท่ากัน มีรายการที่ยังรอราคา',
              'และรู้ว่าใครจะเก็บเอกสารหรืออนุมัติท้ายรอบ จากนั้นเขียนหนึ่งประโยคว่า จากตัวเลขสมมติทางไหนต่ำกว่า',
              'และถ้ารายการที่ยังไม่รู้เกินเท่าไรคำตอบจะเปลี่ยน งานนี้ไม่ได้ตัดสินรูปแบบกิจการจากค่าจดอย่างเดียว',
              'แต่ทำให้ทีมเห็นต้นทุนและภาระที่ต้องรับตั้งแต่วันแรกไปจนหลังเปิดค่ะ',
            ]
          : [
              `เมื่อจัดตารางเสร็จแล้ว ลองส่งให้เพื่อนในทีมตรวจค่ะว่าแยกจ่ายครั้งเดียว จ่ายซ้ำ และงานที่ทีมต้องทำ ครบถ้วนหรือไม่`,
              `ให้ตรวจว่าทั้งสองทางใช้กรอบเวลาเท่ากัน มีการระบุรายการที่ยังรอยืนยัน และรู้ชัดว่าใครเป็นคนเก็บเอกสารและอนุมัติท้ายรอบค่ะ`,
              `สุดท้ายให้สรุปหนึ่งประโยคว่าจากข้อมูลสมมติทางไหนเหมาะสมกว่า และถ้ารายการที่ยังไม่รู้เปลี่ยนไปเท่าไรคำตอบของทีมจึงจะเปลี่ยนค่ะ`,
            ],
    },
    {
      slideNumber: 6,
      title: 'ไม่เลือกจากความชอบอย่างเดียว: สร้างเกณฑ์ให้คะแนนที่ตรวจสอบได้',
      bullets: [
        'คะแนนต้องตรวจเหตุผลย้อนกลับได้จากหลักฐาน',
        'ทางเลือกที่ 1 (แผนห้าง) เทียบกับ ทางเลือกที่ 2 (แผนบริษัท)',
        'กติกา: ใช้ชุดเกณฑ์ 4 ช่องเดียวกันทั้งสองทางเลือก',
      ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[เปิดเห็นข้อขัดแย้ง]',
      emphasisPhrase: 'ทำอย่างไรให้คนอื่นตรวจเหตุผลเราได้',
      voiceDirTemplate:
        'Read both preferences and pause before introducing the rubric. Give “ทำอย่างไรให้คนอื่นตรวจเหตุผลเราได้” a clear, conversational emphasis.',
      scriptLines: [
        'ทีมออกแบบฉลากกำลังเลือกระหว่างห้างหุ้นส่วนที่จดทะเบียนกับบริษัทจำกัดค่ะ คนหนึ่งชอบแผนห้างเพราะเห็นขั้นตอนภายในที่คุยกันได้แล้ว อีกคนชอบแผนบริษัทเพราะเอกสารจัดการความเสี่ยงดูชัดกว่า',
        'ทำอย่างไรให้คนอื่นตรวจเหตุผลเราได้ เราจะทำตารางคะแนนแล้วบอกว่าน้ำหนักมาจากสิ่งที่ทีมให้ความสำคัญ ไม่ใช่ข้อสรุปว่ารูปแบบนั้นดีเสมอ',
        'เกณฑ์มีสี่ช่อง เงินทุน ความยืดหยุ่นในการตัดสินใจ ความต่อเนื่องของการลงนาม และความเสี่ยงด้านที่เสียหายได้มาก',
      ],
    },
    {
      slideNumber: 7,
      title: 'ตั้งน้ำหนักและอธิบายความหมายคะแนน (ตัวอย่างน้ำหนัก 2 · 2 · 1 · 3)',
      bullets: [
        'เงินทุนและการตัดสินใจ: น้ำหนักอย่างละ 2',
        'ความต่อเนื่องของการลงนาม: น้ำหนัก 1',
        'ความเสี่ยงด้านที่เสียหายได้มาก: น้ำหนัก 3',
      ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[ค่อยอ่านเลขและเกณฑ์]',
      emphasisPhrase: 'ให้ความเสี่ยงน้ำหนักสาม',
      voiceDirTemplate:
        'Read the weights and keep them visibly attached to their criteria. Articulate “ให้ความเสี่ยงน้ำหนักสาม” deliberately without rushing.',
      scriptLines: [
        'สมมติทีมให้เงินทุนกับการตัดสินใจน้ำหนักอย่างละสอง ให้ความต่อเนื่องน้ำหนักหนึ่ง และให้ความเสี่ยงน้ำหนักสาม คะแนนแต่ละเกณฑ์อยู่ระหว่างหนึ่งถึงห้า ยิ่งสูงยิ่งเหมาะกับเป้าหมายค่ะ',
        'ถ้าให้ช่องความเสี่ยงห้า ต้องอธิบายว่าความเสี่ยงที่ทีมรับได้และเอกสารสนับสนุนคืออะไร ไม่ให้ห้าเพียงเพราะชื่อบริษัทดูปลอดภัย',
        'ควรเขียนสมมติฐานให้ครบทั้งสองทาง เช่นใครเป็นผู้ลงทุน ใครจะเซ็น และยังไม่มีเงื่อนไขค้ำส่วนตัวตามร่างที่มีอยู่',
      ],
    },
    {
      slideNumber: 8,
      title: 'คำนวณคะแนนถ่วงน้ำหนักรอบแรก (26 ต่อ 30 คะแนน)',
      bullets: [
        'แผนห้าง: 6 + 8 + 3 + 9 = 26 คะแนน',
        'แผนบริษัท: 8 + 6 + 4 + 12 = 30 คะแนน',
        'จดสมมติฐานกำกับข้างช่องความเสี่ยงทุกครั้ง',
      ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[ชะลอที่ผลรวม]',
      emphasisPhrase: 'หก บวก แปด บวก สาม บวก เก้า',
      voiceDirTemplate:
        'Say the weighted totals clearly; note that each score ties to evidence. Let “หก บวก แปด บวก สาม บวก เก้า” carry the emphasis; keep the surrounding pace natural.',
      scriptLines: [
        'สมมติแผนห้างได้คะแนนสาม สี่ สาม สาม ตามลำดับ เมื่อคูณน้ำหนักจะได้หก บวก แปด บวก สาม บวก เก้า รวมยี่สิบหก',
        'แผนบริษัทได้สี่ สาม สี่ สี่ จึงได้แปด บวกหก บวกสี่ บวกสิบสอง รวมสามสิบ คะแนนต่างกันสี่ แต่ไม่ใช่หลักฐานว่าบริษัทดีกว่าเสมอ',
        'ให้จดข้างช่องเสี่ยงว่าแผนบริษัทได้สี่เพราะร่างในโจทย์ยังไม่กำหนดให้ผู้ก่อตั้งค้ำส่วนตัว หากหลักฐานเรื่องนี้เปลี่ยน ต้องกลับมาตรวจคะแนนข้อนี้โดยเฉพาะ',
      ],
    },
    {
      slideNumber: 9,
      title: 'ทดสอบข้อเสนอให้ผู้ก่อตั้งค้ำประกันส่วนตัว (30 ลดเหลือ 24)',
      bullets: [
        'ร่างสัญญาใหม่: ผู้ให้ทุนขอให้ผู้ก่อตั้งค้ำประกันส่วนตัว',
        'คะแนนความเหมาะสมด้านความเสี่ยงของบริษัทลดจาก 4 เหลือ 2',
        'ผลรวมบริษัทเปลี่ยนจาก 30 เหลือ 24 (ต่ำกว่าแผนห้างที่ได้ 26)',
      ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[เว้นก่อนคำนวณใหม่]',
      emphasisPhrase: 'ถ้าคะแนนด้านความเสี่ยงลดจากสี่เหลือสองจะเกิดอะไรขึ้น',
      voiceDirTemplate:
        'Pause on the changed term, then recompute only the one impacted score. Slow slightly through “ถ้าคะแนนด้านความเสี่ยงลดจากสี่เหลือสองจะเกิดอะไรขึ้น” without adding words.',
      scriptLines: [
        'นึกว่าผู้ให้ทุนส่งร่างใหม่ ให้ผู้ก่อตั้งค้ำส่วนตัว และทีมประเมินว่าข้อใหม่นี้ทำให้คะแนนด้านความเสี่ยงของแผนบริษัทลดลง',
        'ถ้าคะแนนด้านความเสี่ยงลดจากสี่เหลือสองจะเกิดอะไรขึ้น คำว่าลดในที่นี้คือคะแนนความเหมาะสมลด ไม่ใช่ความเสี่ยงน้อยลงค่ะ',
        'สองคะแนนคูณน้ำหนักสาม เท่ากับหก คะแนนบริษัทจากสามสิบจึงเหลือยี่สิบสี่ ต่ำกว่าแผนห้างที่ได้ยี่สิบหก หากข้ออื่นยังเหมือนเดิม ผลกลับด้าน ให้ระบุว่าใครต้องรับภาระเพิ่มและอ่านร่างค้ำจริงก่อนเลือก',
      ],
    },
    {
      slideNumber: 10,
      title: 'เก็บตารางสองครั้งไว้คู่กันเพื่อแสดงเหตุผลที่คำตอบเปลี่ยน',
      bullets: [
        'ตารางรอบแรก: 26 ต่อ 30 คะแนน',
        'ตารางหลังเปลี่ยนเงื่อนไข: 26 ต่อ 24 คะแนน',
        'ระบุชัดเจนว่าคะแนนใดมีเอกสารยืนยัน คะแนนใดเป็นสมมติฐาน',
      ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[ปิดด้วยเงื่อนไขการตัดสิน]',
      emphasisPhrase: 'คะแนนเปลี่ยนเพราะเงื่อนไขเปลี่ยน',
      voiceDirTemplate:
        'Conclude with the documented reason for the flip, not an absolute choice. Land on “คะแนนเปลี่ยนเพราะเงื่อนไขเปลี่ยน” as the final emphasis.',
      scriptLines: [
        'เก็บตารางก่อนและหลังไว้คู่กันค่ะ แล้วเขียนว่า คะแนนเปลี่ยนเพราะเงื่อนไขเปลี่ยน ไม่ต้องลบคะแนนครั้งแรกเพราะยังอธิบายที่มาได้',
        'ให้เพื่อนคำนวณใหม่จากน้ำหนักและชี้ว่าทำไมแก้แค่ช่องเดียว ถ้าคู่ค้าเปลี่ยนดอกเบี้ยหรือทำให้ผู้ลงนามไม่พร้อม คะแนนที่ต้องทบทวนอาจเป็นอีกช่อง',
        'งานนี้จบได้เมื่อทีมบอกว่าคะแนนใดยืนยันด้วยเอกสาร คะแนนใดเป็นสมมติฐาน และเงื่อนไขเดียวที่เปลี่ยนคำตอบครั้งนี้คืออะไรค่ะ',
      ],
    },
    {
      slideNumber: 11,
      title: `กรอบแนวคิดหลัก: ${sloList[0]?.description || `จำแนกองค์ประกอบหลักของ${topicClean}`} (SLO ${weekPad}.1)`,
      bullets: [
        sloList[0]?.description || `แยกองค์ประกอบพื้นฐานของ${topicClean}`,
        `ประเด็นหลัก: ${subTopicsList[0] || topicClean}`,
        'แยกความแตกต่างจากโครงสร้างผู้ลงทุนและการจดทะเบียน ไม่ใช่จำแค่ชื่อเรียก',
      ],
      sloCode: `SLO ${weekPad}.1`,
      tagBadge: '[ปูพื้นฐานจากโครงสร้าง]',
      emphasisPhrase: 'อย่าจำแต่ชื่อรูปแบบกิจการโดยไม่ดูโครงสร้างผู้ร่วมลงทุน',
      voiceDirTemplate:
        'Introduce the foundational classification clearly. Give “อย่าจำแต่ชื่อรูปแบบกิจการโดยไม่ดูโครงสร้างผู้ร่วมลงทุน” a warm, instructive emphasis.',
      scriptLines: [
        `มาดูพื้นฐานในสไลด์ที่สิบเอ็ดกันต่อค่ะ เวลาเราจำแนก${topicClean} จุดที่ผู้เรียนมักพลาดคือการท่องจำชื่อรูปแบบโดยไม่ดูเงื่อนไขการร่วมทุนจริง`,
        'อย่าจำแต่ชื่อรูปแบบกิจการโดยไม่ดูโครงสร้างผู้ร่วมลงทุน เพราะทันทีที่มีผู้ร่วมทุนเพิ่มหรือมีข้อตกลงแบ่งกำไร โครงสร้างสิทธิและหน้าที่ตามกฎหมายจะเปลี่ยนทันทีค่ะ',
        'ดังนั้นในสไลด์นี้ให้ตั้งคำถามสามข้อเสมอ คือมีผู้ลงทุนกี่คน จดทะเบียนเป็นนิติบุคคลหรือไม่ และใครเป็นคนมีอำนาจจัดการค่ะ',
      ],
    },
    {
      slideNumber: 12,
      title: `กิจการเจ้าของคนเดียว (Sole Proprietorship): ความคล่องตัวกับความรับผิดไม่จำกัด`,
      bullets: [
        'ผู้ประกอบการคนเดียวตัดสินใจได้รวดเร็ว ไม่ต้องประชุมผู้ถือหุ้น',
        'ไม่มีสถานะเป็นนิติบุคคลแยกต่างหากจากตัวเจ้าของ',
        'เจ้าหนี้สามารถบังคับชำระหนี้จากทรัพย์สินส่วนตัวได้ไม่จำกัดจำนวน',
      ],
      sloCode: `SLO ${weekPad}.1`,
      tagBadge: '[ชี้ความเสี่ยงทรัพย์สินส่วนตัว]',
      emphasisPhrase: 'ทรัพย์สินของกิจการกับทรัพย์สินส่วนตัวไม่ได้แยกจากกัน',
      voiceDirTemplate:
        'Contrast operational speed with unlimited personal liability. Emphasize “ทรัพย์สินของกิจการกับทรัพย์สินส่วนตัวไม่ได้แยกจากกัน” clearly.',
      scriptLines: [
        'สำหรับกิจการเจ้าของคนเดียว ข้อดีที่เห็นชัดที่สุดคือความคล่องตัวค่ะ เจ้าของตัดสินใจซื้อของ ทำสัญญา หรือปรับเปลี่ยนหน้าร้านได้ทันทีโดยไม่ต้องรอลงมติ',
        'แต่จุดที่ต้องระวังที่สุดคือ ทรัพย์สินของกิจการกับทรัพย์สินส่วนตัวไม่ได้แยกจากกัน ในทางกฎหมายเจ้าของยังเป็นบุคคลธรรมดาคนเดิมค่ะ',
        'หากธุรกิจเกิดหนี้สินเกินกว่าเงินในร้าน เจ้าหนี้มีสิทธิเรียกร้องเอาจากทรัพย์สินส่วนตัวของเจ้าของได้ทั้งหมดโดยไม่จำกัดจำนวนค่ะ',
      ],
    },
    {
      slideNumber: 13,
      title: `ห้างหุ้นส่วนสามัญ vs ห้างหุ้นส่วนสามัญนิติบุคคล`,
      bullets: [
        'องค์ประกอบห้างหุ้นส่วน: บุคคลตั้งแต่ 2 คนขึ้นไปตกลงเข้าทุนกันเพื่อแบ่งกำไร',
        'ห้างหุ้นส่วนสามัญไม่จดทะเบียน: หุ้นส่วนทุกคนรับผิดร่วมกันโดยไม่จำกัด',
        'ห้างหุ้นส่วนสามัญจดทะเบียน: มีสภาพเป็นนิติบุคคลแยกต่างหาก แต่หุ้นส่วนยังรับผิดไม่จำกัด',
      ],
      sloCode: `SLO ${weekPad}.1`,
      tagBadge: '[เปรียบเทียบสถานะนิติบุคคล]',
      emphasisPhrase: 'จดทะเบียนเป็นนิติบุคคลแล้วแปลว่าหุ้นส่วนจำกัดความรับผิดเสมอไหม',
      voiceDirTemplate:
        'Pose the registration misconception question and pause before clarifying. Emphasize “จดทะเบียนเป็นนิติบุคคลแล้วแปลว่าหุ้นส่วนจำกัดความรับผิดเสมอไหม”.',
      scriptLines: [
        'เมื่อมีคนตั้งแต่สองคนขึ้นไปตกลงลงแรงหรือลงเงินร่วมกันเพื่อทำกิจการและแบ่งกำไร กฎหมายเรียกว่าห้างหุ้นส่วนค่ะ',
        'คำถามสำคัญคือ จดทะเบียนเป็นนิติบุคคลแล้วแปลว่าหุ้นส่วนจำกัดความรับผิดเสมอไหม คำตอบคือไม่ใช่ค่ะ หากจดเป็นห้างหุ้นส่วนสามัญนิติบุคคล หุ้นส่วนทุกคนก็ยังรับผิดในหนี้ของห้างโดยไม่จำกัดเหมือนเดิม',
        'เพียงแต่การเป็นนิติบุคคลช่วยแยกบัญชีทรัพย์สินของห้างออกมาให้ตรวจสอบและทำสัญญาในนามห้างได้ชัดเจนขึ้นค่ะ',
      ],
    },
    {
      slideNumber: 14,
      title: `ห้างหุ้นส่วนจำกัด (Limited Partnership): หุ้นส่วน 2 จำพวกและผลของการสอดเข้าจัดการ`,
      bullets: [
        'จำพวกจำกัดความรับผิด: รับผิดไม่เกินจำนวนเงินที่ตนรับจะลงหุ้น และห้ามเป็นผู้จัดการ',
        'จำพวกไม่จำกัดความรับผิด: ต้องมีอย่างน้อย 1 คน รับผิดร่วมกันไม่จำกัดและเป็นหุ้นส่วนผู้จัดการ',
        'ข้อควรระวัง: หากหุ้นส่วนจำกัดความรับผิดสอดเข้าไปจัดการงานห้าง ต้องรับผิดไม่จำกัดทันที',
      ],
      sloCode: `SLO ${weekPad}.2`,
      tagBadge: '[เตือนผลของการสอดเข้าจัดการ]',
      emphasisPhrase: 'ถ้าหุ้นส่วนจำกัดความรับผิดเผลอเข้าไปเซ็นบริหารงานจะเกิดอะไรขึ้น',
      voiceDirTemplate:
        'Highlight the legal trap for limited partners who interfere in management. Slow down on “ถ้าหุ้นส่วนจำกัดความรับผิดเผลอเข้าไปเซ็นบริหารงานจะเกิดอะไรขึ้น”.',
      scriptLines: [
        'ในห้างหุ้นส่วนจำกัด กฎหมายแบ่งหุ้นส่วนออกเป็นสองจำพวกชัดเจนค่ะ คือจำพวกที่รับผิดไม่เกินเงินที่ลงหุ้น กับจำพวกที่รับผิดไม่จำกัดซึ่งต้องเป็นหุ้นส่วนผู้จัดการ',
        'แล้วถ้าหุ้นส่วนจำกัดความรับผิดเผลอเข้าไปเซ็นบริหารงานจะเกิดอะไรขึ้น กฎหมายกำหนดให้คนที่สอดเข้าไปจัดการงานของห้างต้องเปลี่ยนมารับผิดในหนี้ของห้างโดยไม่จำกัดจำนวนค่ะ',
        'ดังนั้นถ้าผู้ลงทุนต้องการจำกัดความเสี่ยงไว้แค่เงินที่ลงหุ้น ต้องตรวจขอบเขตอำนาจการลงนามและบทบาทบริหารให้ชัดเจนตั้งแต่ต้นค่ะ',
      ],
    },
    {
      slideNumber: 15,
      title: `บริษัทจำกัด (Company Limited): โครงสร้างผู้ถือหุ้น กรรมการ และความรับผิดไม่เกินค่าหุ้นที่ค้างชำระ`,
      bullets: [
        'ทุนแบ่งเป็นหุ้น มูลค่าหุ้นละเท่าๆ กัน มีผู้เริ่มก่อการและผู้ถือหุ้นตั้งแต่ 2 คนขึ้นไป',
        'ผู้ถือหุ้นรับผิดจำกัดไม่เกินจำนวนเงินค่าหุ้นที่ยังส่งใช้ไม่ครบ',
        'บริหารงานโดยกรรมการบริษัทภายใต้ข้อบังคับและมติที่ประชุมผู้ถือหุ้น',
      ],
      sloCode: `SLO ${weekPad}.2`,
      tagBadge: '[แยกบทบาทผู้ถือหุ้นกับกรรมการ]',
      emphasisPhrase: 'ผู้ถือหุ้นรับผิดไม่เกินค่าหุ้นที่ยังค้างชำระ',
      voiceDirTemplate:
        'Explain the separation between shareholders and directors clearly. Articulate “ผู้ถือหุ้นรับผิดไม่เกินค่าหุ้นที่ยังค้างชำระ” with steady authority.',
      scriptLines: [
        'เมื่อธุรกิจต้องการแยกความเสี่ยงของผู้ลงทุนออกจากตัวกิจการให้ชัดเจน บริษัทจำกัดจึงเป็นรูปแบบที่ถูกนำมาเทียบมากที่สุดค่ะ',
        'หลักสำคัญคือ ผู้ถือหุ้นรับผิดไม่เกินค่าหุ้นที่ยังค้างชำระ ถ้าชำระค่าหุ้นเต็มมูลค่าแล้ว เจ้าหนี้ของบริษัทจะมาตามยึดทรัพย์ส่วนตัวของผู้ถือหุ้นไม่ได้ค่ะ',
        'อย่างไรก็ตาม ต้องแยกบทบาทผู้ถือหุ้นออกจากกรรมการผู้มีอำนาจลงนาม และต้องตรวจด้วยว่ามีสัญญาค้ำประกันส่วนตัวแยกต่างหากหรือไม่ค่ะ',
      ],
    },
    {
      slideNumber: 16,
      title: `ตารางเปรียบเทียบความรับผิด ผลผูกพัน และอำนาจตัวแทน (${sloList[1]?.code || `SLO ${weekPad}.2`})`,
      bullets: [
        'เปรียบเทียบ 4 มิติ: สภาพนิติบุคคล · ขอบเขตความรับผิด · ผู้มีอำนาจลงนาม · ผลเมื่อผู้ลงทุนตาย/ลาออก',
        'ความต่อเนื่องของสัญญาเมื่อเปลี่ยนตัวผู้บริหารหรือผู้ถือหุ้น',
        'จุดตรวจสอบข้อจำกัดอำนาจในหนังสือรับรองนิติบุคคล',
      ],
      sloCode: `SLO ${weekPad}.2`,
      tagBadge: '[เทียบตารางสี่มิติ]',
      emphasisPhrase: 'ดูหนังสือรับรองนิติบุคคลว่าใครมีอำนาจลงนามผูกพันกิจการ',
      voiceDirTemplate:
        'Walk through the 4 comparison columns methodically. Give “ดูหนังสือรับรองนิติบุคคลว่าใครมีอำนาจลงนามผูกพันกิจการ” clear emphasis.',
      scriptLines: [
        'ในสไลด์ที่สิบหก เรานำทั้งสี่รูปแบบมาวางเทียบกันในตารางเดียวค่ะ ได้แก่ กิจการเจ้าของคนเดียว ห้างหุ้นส่วนสามัญ ห้างหุ้นส่วนจำกัด และบริษัทจำกัด',
        'เวลาทำสัญญาจริงกับคู่ค้า อย่าดูแค่หัวกระดาษค่ะ ให้ดูหนังสือรับรองนิติบุคคลว่าใครมีอำนาจลงนามผูกพันกิจการ และต้องประทับตราสำคัญด้วยหรือไม่',
        'ตารางนี้จะช่วยให้ทีมเห็นทันทีว่าเมื่อเกิดหนี้หรือเมื่อมีคนต้องการถอนตัว รูปแบบใดกระทบความต่อเนื่องของสัญญามากที่สุดค่ะ',
      ],
    },
    {
      slideNumber: 17,
      title: `กรณีศึกษา Formative: ผู้ก่อตั้งสองคนเปิดร้านอาหารโดยมีนักลงทุนใหม่ (SLO ${weekPad}.1)`,
      bullets: [
        'ข้อเท็จจริง: ผู้ก่อตั้ง 2 คนทำสูตรและบริหารร้าน มีนักลงทุนคนที่ 3 ลงเงินแต่ไม่ต้องการบริหาร',
        'ความเสี่ยงหลัก: สัญญาเช่าพื้นที่ระยะยาว หนี้วัตถุดิบ และความรับผิดต่อผู้บริโภค',
        'แผนผังสั้น: แยกบทบาทผู้บริหารร้านออกจากผู้ลงเงินที่ต้องการจำกัดความเสี่ยง',
      ],
      sloCode: `SLO ${weekPad}.1`,
      tagBadge: '[วิเคราะห์กรณีร้านอาหาร]',
      emphasisPhrase: 'นักลงทุนใหม่ต้องการลงเงินแต่ไม่ต้องการรับผิดไม่จำกัดใช่ไหม',
      voiceDirTemplate:
        'Present the restaurant founder case study vividly. Pause after “นักลงทุนใหม่ต้องการลงเงินแต่ไม่ต้องการรับผิดไม่จำกัดใช่ไหม”.',
      scriptLines: [
        'มาดูโจทย์กิจกรรม Formative ของสัปดาห์นี้ค่ะ สมมติผู้ก่อตั้งสองคนกำลังจะเปิดร้านอาหาร และมีนักลงทุนคนใหม่สนใจใส่เงินทุนเพิ่มเข้ามา',
        'คำถามที่ต้องแยกเป็นแผนผังสั้นคือนักลงทุนใหม่ต้องการลงเงินแต่ไม่ต้องการรับผิดไม่จำกัดใช่ไหม และผู้ก่อตั้งสองคนใครจะเป็นผู้มีอำนาจเซ็นสัญญาเช่าและสั่งวัตถุดิบ',
        'ให้ผู้เรียนวาดแผนผังสั้นแยกข้อเท็จจริงที่มีอยู่ แหล่งข้อมูลที่ต้องตรวจ และข้อจำกัดของแต่ละโครงสร้างก่อนฟันธงค่ะ',
      ],
    },
    {
      slideNumber: 18,
      title: `การตรวจสอบข้อมูลทางการจากกรมพัฒนาธุรกิจการค้า (DBD) ก่อนเริ่มกิจการ`,
      bullets: [
        'ขั้นตอนการจองชื่อนิติบุคคลและตรวจเงื่อนไขการจดทะเบียนบนหน้าเว็บ DBD',
        'หน้าที่จัดทำบัญชี ยื่นงบการเงินประจำปี และเก็บรักษาเอกสารประกอบการลงบัญชี',
        'การแยกรายการค่าธรรมเนียมรัฐออกจากค่าบริการวิชาชีพเอกชน',
      ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[อ้างอิงหน้าเว็บ DBD]',
      emphasisPhrase: 'แยกค่าธรรมเนียมราชการออกจากค่าบริการวิชาชีพให้ชัดเจน',
      voiceDirTemplate:
        'Explain how to verify official DBD requirements. Emphasize “แยกค่าธรรมเนียมราชการออกจากค่าบริการวิชาชีพให้ชัดเจน” deliberately.',
      scriptLines: [
        'เวลาอ้างอิงหลักฐานในชิ้นงานประยุกต์ ให้เปิดหน้าข้อมูลของกรมพัฒนาธุรกิจการค้า หรือ DBD เป็นหลักฐานอ้างอิงค่ะ',
        'จุดที่ต้องตรวจคือ แยกค่าธรรมเนียมราชการออกจากค่าบริการวิชาชีพให้ชัดเจน รวมถึงตรวจว่านิติบุคคลแต่ละประเภทมีหน้าที่ต้องส่งงบการเงินและจัดหาผู้ทำบัญชีอย่างไร',
        'การอ้างอิงหน้าคู่มือทางการจะช่วยให้ตารางเปรียบเทียบของเราตรวจสอบย้อนกลับได้จริง ไม่ใช่การคาดเดาเอาเองค่ะ',
      ],
    },
    {
      slideNumber: 19,
      title: `ภาระภาษีอากรเบื้องต้นที่ผูกกับรูปแบบองค์กรธุรกิจ (บุคคลธรรมดา vs นิติบุคคล)`,
      bullets: [
        'กิจการไม่จดทะเบียนนิติบุคคล: เสียภาษีเงินได้บุคคลธรรมดาตามอัตราก้าวหน้า',
        'ห้างหุ้นส่วนนิติบุคคลและบริษัทจำกัด: เสียภาษีเงินได้นิติบุคคลจากกำไรสุทธิ',
        'หน้าที่หักภาษี ณ ที่จ่าย และภาษีมูลค่าเพิ่มเมื่อรายได้ถึงเกณฑ์กฎหมายกำหนด',
      ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[เชื่อมโยงภาระภาษีและบัญชี]',
      emphasisPhrase: 'ฐานภาษีและหน้าที่เอกสารเปลี่ยนไปตามสถานะนิติบุคคล',
      voiceDirTemplate:
        'Connect business structure to tax compliance obligations. Emphasize “ฐานภาษีและหน้าที่เอกสารเปลี่ยนไปตามสถานะนิติบุคคล”.',
      scriptLines: [
        'อีกมิติที่แยกไม่ออกจากรูปแบบองค์กรคือภาระด้านภาษีอากรและเอกสารทางบัญชีค่ะ',
        'ฐานภาษีและหน้าที่เอกสารเปลี่ยนไปตามสถานะนิติบุคคล กิจการเจ้าของคนเดียวคำนวณภาษีในนามบุคคลธรรมดา ส่วนห้างหุ้นส่วนจดทะเบียนและบริษัทจำกัดคำนวณจากกำไรสุทธิของนิติบุคคลค่ะ',
        'ดังนั้นในตารางหกเดือนจึงต้องรวมงานจัดเตรียมเอกสารภาษีหัก ณ ที่จ่าย และความพร้อมของระบบใบเสร็จไว้ในช่องภาระงานด้วยเสมอค่ะ',
      ],
    },
    {
      slideNumber: 20,
      title: `การระบุ “ข้อเท็จจริงที่ยังขาด” ก่อนเสนอความเห็นทางธุรกิจและกฎหมาย`,
      bullets: [
        'ไม่ด่วนสรุปเลือกทางใดทางหนึ่งหากยังไม่เห็นร่างสัญญาผู้ถือหุ้นหรือเงื่อนไขสินเชื่อ',
        'รายการคำถามที่ต้องถามผู้ก่อตั้งเพิ่ม: สัดส่วนทุน อำนาจวีโต้ แผนถอนทุน และผู้ค้ำประกัน',
        'วิธีเขียนข้อสรุปแบบมีเงื่อนไข (Conditional Recommendation)',
      ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[ฝึกตั้งคำถามหาข้อเท็จจริงที่ขาด]',
      emphasisPhrase: 'ระบุข้อเท็จจริงที่ยังขาดก่อนเสนอความเห็น',
      voiceDirTemplate:
        'Teach students how to list missing facts before giving a recommendation. Articulate “ระบุข้อเท็จจริงที่ยังขาดก่อนเสนอความเห็น” clearly.',
      scriptLines: [
        'ในการทำชิ้นงาน Summative คะแนนระดับสี่ไม่ได้วัดที่ใครฟันธงเร็วกว่ากันนะคะ แต่วัดที่ใครแยกหลักฐานกับสมมติฐานได้ครบกว่า',
        'กติกาสำคัญคือให้ระบุข้อเท็จจริงที่ยังขาดก่อนเสนอความเห็น เช่น เรายังไม่รู้ว่าธนาคารจะขอให้กรรมการค้ำประกันส่วนตัวหรือไม่ หรือผู้ถือหุ้นตกลงเงื่อนไขการโอนหุ้นไว้อย่างไร',
        'เมื่อระบุสิ่งที่ยังต้องถามเพิ่มชัดเจนแล้ว คำแนะนำของเราจะมีเงื่อนไขรองรับที่รัดกุมและใช้งานได้จริงค่ะ',
      ],
    },
    {
      slideNumber: 21,
      title: `แนวทางการทำชิ้นงาน Summative: ตารางเทียบอย่างน้อยสองทางเลือกใน 6 เดือน (SLO ${weekPad}.3)`,
      bullets: [
        'คอลัมน์ที่ต้องมี: รายการต้นทุน/ภาระงาน · ทางเลือกที่ 1 · ทางเลือกที่ 2 · อ้างอิง DBD · สถานะข้อมูล',
        'แยกรายการจ่ายครั้งเดียว รายการจ่ายรายเดือน และผู้รับผิดชอบงานเอกสาร',
        'ระบุเกณฑ์คะแนนรูบริก 4 ระดับเพื่อตรวจทานงานของทีมตนเอง',
      ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[อธิบายโครงสร้างชิ้นงาน Summative]',
      emphasisPhrase: 'แสดงผลลัพธ์ชัด ตรวจสอบเหตุผล แหล่งที่มา และข้อจำกัดได้ครบ',
      voiceDirTemplate:
        'Guide learners through the Summative deliverable rubric. Give “แสดงผลลัพธ์ชัด ตรวจสอบเหตุผล แหล่งที่มา และข้อจำกัดได้ครบ” a clear, encouraging emphasis.',
      scriptLines: [
        'สำหรับชิ้นงานประยุกต์หรือ Summative ของสัปดาห์นี้ ให้แต่ละทีมทำตารางเทียบอย่างน้อยสองทางเลือกโดยอ้างอิงหน้าข้อมูลจาก DBD ค่ะ',
        'เกณฑ์ระดับสี่คือ แสดงผลลัพธ์ชัด ตรวจสอบเหตุผล แหล่งที่มา และข้อจำกัดได้ครบ ทั้งตัวเงินในหกเดือนและน้ำหนักคะแนนความเสี่ยง',
        'อย่าลืมตรวจทานว่าทุกตัวเลขในตารางบอกได้ชัดเจนว่ามาจากเอกสารยืนยันหรือเป็นตัวเลขสมมติสำหรับทดสอบสถานการณ์ค่ะ',
      ],
    },
    {
      slideNumber: 22,
      title: `มิติจริยธรรมและธรรมาภิบาลผู้ประกอบการ (KSEC: Ethics & Character)`,
      bullets: [
        'ความโปร่งใสในการเปิดเผยความเสี่ยงและภาระค้ำประกันต่อหุ้นส่วนทุกราย',
        'การไม่ใช้ช่องว่างของรูปแบบนิติบุคคลเพื่อหลีกเลี่ยงความรับผิดโดยทุจริต',
        'การจัดทำบัญชีและเอกสารให้ตรงตามความเป็นจริงตั้งแต่วันแรกที่เปิดกิจการ',
      ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[เชื่อมโยงจริยธรรมธุรกิจ]',
      emphasisPhrase: 'ไม่ซ่อนเงื่อนไขความเสี่ยงหรือภาระค้ำประกันไว้จากผู้ร่วมทุน',
      voiceDirTemplate:
        'Speak with warmth and ethical conviction. Emphasize “ไม่ซ่อนเงื่อนไขความเสี่ยงหรือภาระค้ำประกันไว้จากผู้ร่วมทุน”.',
      scriptLines: [
        'นอกเหนือจากความรู้และทักษะการวิเคราะห์ตารางแล้ว หัวใจสำคัญของรายวิชานี้คือจริยธรรมในการทำธุรกิจร่วมกับผู้อื่นค่ะ',
        'ผู้ประกอบการที่ดีต้องไม่ซ่อนเงื่อนไขความเสี่ยงหรือภาระค้ำประกันไว้จากผู้ร่วมทุน และไม่ตั้งนิติบุคคลขึ้นมาเพื่อปัดความรับผิดชอบต่อคู่ค้าโดยไม่สุจริต',
        'การเปิดตารางต้นทุนและภาระงานให้ทุกฝ่ายเห็นตรงกันตั้งแต่วันแรก คือรากฐานของความไว้วางใจที่ยั่งยืนที่สุดค่ะ',
      ],
    },
    {
      slideNumber: 23,
      title: `ทบทวนข้อผิดพลาดที่พบบ่อยในการเลือกโครงสร้างองค์กรธุรกิจ`,
      bullets: [
        'ข้อผิดพลาดที่ 1: ดูเฉพาะค่าจดทะเบียนวันแรกโดยไม่รวมค่าบัญชีและงานกำกับดูแล 6 เดือน',
        'ข้อผิดพลาดที่ 2: ใส่เลข 0 ในช่องค่าใช้จ่ายที่ยังไม่รู้แทนที่จะเขียนว่า “รอยืนยัน”',
        'ข้อผิดพลาดที่ 3: ให้คะแนนบริษัทจำกัดสูงสุดด้านความเสี่ยงโดยไม่ตรวจเงื่อนไขค้ำประกันส่วนตัว',
      ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[ทบทวนสามจุดพลาดสำคัญ]',
      emphasisPhrase: 'ตรวจสามจุดพลาดนี้ก่อนส่งตารางเปรียบเทียบทุกครั้ง',
      voiceDirTemplate:
        'Summarize the three common pitfalls crisply. Give “ตรวจสามจุดพลาดนี้ก่อนส่งตารางเปรียบเทียบทุกครั้ง” a clear, memorable emphasis.',
      scriptLines: [
        'ก่อนที่เราจะปิดบทเรียน มาทบทวนสามข้อผิดพลาดที่พบบ่อยที่สุดเวลาทำตารางเปรียบเทียบรูปแบบกิจการกันค่ะ',
        'ข้อแรกคือดูแต่ค่าใช้จ่ายวันแรก ข้อสองคือเผลอใส่เลขศูนย์ในช่องที่ยังไม่ได้รับใบเสนอราคา และข้อสามคือลืมตรวจเงื่อนไขค้ำประกันส่วนตัวในร่างสัญญา',
        'ให้ตรวจสามจุดพลาดนี้ก่อนส่งตารางเปรียบเทียบทุกครั้ง เพื่อให้งานวิเคราะห์ของทีมแม่นยำและใช้ตัดสินใจได้จริงค่ะ',
      ],
    },
    {
      slideNumber: 24,
      title: `บทสรุปประจำสัปดาห์ ${weekPad} และการเตรียมหลักฐานการเรียนรู้เข้าสู่สัปดาห์ถัดไป`,
      bullets: [
        `สรุปความเชื่อมโยงครบทั้ง SLO ${weekPad}.1 · SLO ${weekPad}.2 · SLO ${weekPad}.3`,
        'หลักฐานการเรียนรู้ที่ได้: แผนผังสั้น Formative + ตารางต้นทุนและคะแนนถ่วงน้ำหนัก 6 เดือน',
        'เตรียมนำโครงสร้างนิติบุคคลที่เลือกไปใช้วิเคราะห์ความสามารถในการทำนิติกรรมสัญญาในสัปดาห์ถัดไป',
      ],
      sloCode: `SLO ${weekPad}.3`,
      tagBadge: '[สรุปปิดบทเรียนครบทุกสไลด์]',
      emphasisPhrase: 'เห็นทั้งต้นทุน ความเสี่ยง และภาระงานที่ต้องรับตั้งแต่วันแรกไปจนหลังเปิดกิจการ',
      voiceDirTemplate:
        'Close the full-deck lesson with a confident, encouraging wrap-up. Land on “เห็นทั้งต้นทุน ความเสี่ยง และภาระงานที่ต้องรับตั้งแต่วันแรกไปจนหลังเปิดกิจการ” as the final emphasis.',
      scriptLines: [
        `ในสไลด์สุดท้ายของสัปดาห์ที่ ${weekPad} นี้ เราได้เชื่อมโยงตั้งแต่การจำแนกประเภทองค์กร ความรับผิดตามกฎหมาย ไปจนถึงการทำตารางต้นทุนและคะแนนถ่วงน้ำหนักครบทุกขั้นตอนแล้วค่ะ`,
        'เป้าหมายสำคัญคือทำให้ทุกคนในทีมเห็นทั้งต้นทุน ความเสี่ยง และภาระงานที่ต้องรับตั้งแต่วันแรกไปจนหลังเปิดกิจการ โดยแยกหลักฐานจริงออกจากข้อสมมติได้เสมอ',
        'เก็บตารางและแผนผังของสัปดาห์นี้ไว้ให้ดีนะคะ เพราะในสัปดาห์หน้าเราจะนำโครงสร้างกิจการที่เลือกไปต่อยอดสู่วิชาการทำนิติกรรมและสัญญาทางธุรกิจค่ะ',
      ],
    },
  ];

  // If Stage 6 slides exist, map 100% of stage6Slides.slides (1..N) into rich HeyGen Expanded scenes!
  // Otherwise, use all 24 slides from default24SlideBlueprints!
  const hasStage6Slides =
    Boolean(stage6Slides && Array.isArray(stage6Slides.slides) && stage6Slides.slides.length > 0);

  const rawSlidesDeck = hasStage6Slides
    ? stage6Slides!.slides.map((s, idx) => {
        const slideNum = s.slideNumber || idx + 1;
        const blueprint = default24SlideBlueprints[idx % default24SlideBlueprints.length];

        // If user specifically requested preserving exact W02 C23 scenes 1..5 or C25 scenes 1..5 on Week 2:
        if (safeWeek === 2 && preserveExactW02C23FirstFive && idx < 5) {
          const bp = default24SlideBlueprints[idx];
          return {
            slideNumber: slideNum,
            title: bp.title,
            bullets: bp.bullets,
            speakerNotes: bp.scriptLines.join('\n'),
            visualCue: s.visualCue,
            sloCode: bp.sloCode,
            imageUrl: s.imageUrl,
            tagBadge: bp.tagBadge,
            emphasisPhrase: bp.emphasisPhrase,
            voiceDirTemplate: bp.voiceDirTemplate,
          };
        }
        if (safeWeek === 2 && preserveExactW02C25FirstFive && idx < 5) {
          const bp = default24SlideBlueprints[idx + 5];
          return {
            slideNumber: slideNum,
            title: bp.title,
            bullets: bp.bullets,
            speakerNotes: bp.scriptLines.join('\n'),
            visualCue: s.visualCue,
            sloCode: bp.sloCode,
            imageUrl: s.imageUrl,
            tagBadge: bp.tagBadge,
            emphasisPhrase: bp.emphasisPhrase,
            voiceDirTemplate: bp.voiceDirTemplate,
          };
        }

        const cleanTitle = (s.title || `สไลด์ที่ ${slideNum}`).trim();
        const bullets =
          s.bulletPoints && s.bulletPoints.length > 0
            ? s.bulletPoints.map((b) => b.trim()).filter(Boolean)
            : blueprint.bullets;
        const b1 = bullets[0] || cleanTitle;
        const b2 = bullets[1] || 'แยกข้อเท็จจริงที่มีหลักฐานยืนยันออกจากสมมติฐาน';
        const b3 = bullets[2] || 'ระบุผู้รับผิดชอบและเงื่อนไขที่ทำให้การตัดสินใจเปลี่ยน';

        // Build multi-line conversational script in the exact style of BUS22667 W02 C23 HeyGen ฉบับขยาย
        const rawNotes = (s.speakerNotes || '').trim();
        const noteLines = rawNotes
          .split(/\n+/)
          .map((l) => l.trim())
          .filter(Boolean);

        const emphasisCandidate = (
          b1.length >= 12 && b1.length <= 55 ? b1 : cleanTitle
        )
          .replace(/^[0-9]+[.)]\s*/, '')
          .slice(0, 48)
          .trim();

        const scriptParagraphs =
          noteLines.length >= 3
            ? noteLines
            : rawNotes.length > 80
              ? [
                  `ในฉากที่ ${slideNum} เรื่อง${cleanTitle} เราจะมาพิจารณาประเด็นหลักคือ ${emphasisCandidate} ค่ะ`,
                  rawNotes,
                  `เมื่อนำประเด็น ${b2} และ ${b3} มาวางเทียบในตารางเดียวกัน จะช่วยให้ทีมตรวจทานได้ชัดเจนว่าส่วนใดมีเอกสารยืนยันและส่วนใดยังต้องสอบถามเพิ่มเติมค่ะ`,
                ]
              : [
                  `ในฉากที่ ${slideNum} เรื่อง${cleanTitle} เราจะมาเริ่มต้นที่ประเด็นสำคัญคือ ${emphasisCandidate} ค่ะ`,
                  `เวลาวิเคราะห์ ${b2} ยังตัดสินจากความรู้สึกหรือดูตัวเลขเพียงจุดเดียวไม่ได้ค่ะ ต้องวางเงื่อนไขเทียบกันในช่วงเวลาและเกณฑ์เดียวกัน`,
                  `นอกจากนี้ให้ระบุให้ชัดว่า ${b3} เพื่อให้ผู้อ่านตารางเห็นทั้งต้นทุน ความเสี่ยง และผู้รับผิดชอบครบทุกด้านค่ะ`,
                ];

        const customTagBadges = [
          '[เปิดด้วยตัวเลขล่อใจ]',
          '[อธิบายด้วยการคิดเลข]',
          '[เปลี่ยนจังหวะไปเรื่องกำกับ]',
          '[เว้นก่อนหาคำตอบ]',
          '[แยกข้อเท็จจริงจากสมมติฐาน]',
          '[เปิดเห็นข้อขัดแย้ง]',
          '[ค่อยอ่านเลขและเกณฑ์]',
          '[ชะลอที่ผลรวม]',
          '[เว้นก่อนคำนวณใหม่]',
          '[อ้างอิงคู่มือทางการ DBD]',
          '[ชี้จุดตรวจความรับผิด]',
          '[ปิดด้วยข้อสรุปมีเงื่อนไข]',
        ];

        const voiceTemplates = [
          `Start with the core comparison point and pause after the key question. Give “${emphasisCandidate}” a clear, conversational emphasis.`,
          `Articulate each criterion clearly and keep assumptions explicit. Emphasize “${emphasisCandidate}” deliberately without rushing.`,
          `Use the practical examples to explain the legal and operational burden. Let “${emphasisCandidate}” carry the emphasis; keep the surrounding pace natural.`,
          `Pause before addressing the missing condition. Slow slightly through “${emphasisCandidate}” without adding extra words.`,
          `Conclude this slide with clear verification criteria. Land on “${emphasisCandidate}” as the key takeaway emphasis.`,
        ];

        return {
          slideNumber: slideNum,
          title: cleanTitle,
          bullets,
          speakerNotes: scriptParagraphs.join('\n'),
          visualCue: s.visualCue,
          sloCode: s.alignedSlo || blueprint.sloCode || formattedSloCode,
          imageUrl: s.imageUrl,
          tagBadge:
            idx === 0
              ? '[เปิดด้วยตัวเลขล่อใจ]'
              : idx === stage6Slides!.slides.length - 1
                ? '[ปิดด้วยข้อสรุปมีเงื่อนไข]'
                : customTagBadges[idx % customTagBadges.length],
          emphasisPhrase: emphasisCandidate,
          voiceDirTemplate: voiceTemplates[idx % voiceTemplates.length],
        };
      })
    : default24SlideBlueprints.map((bp, idx) => {
        // If preserveExactW02C25FirstFive is true on fallback deck, put C25 scenes 1..5 first
        if (safeWeek === 2 && preserveExactW02C25FirstFive && idx < 5) {
          const c25Bp = default24SlideBlueprints[idx + 5];
          return {
            slideNumber: idx + 1,
            title: c25Bp.title,
            bullets: c25Bp.bullets,
            speakerNotes: c25Bp.scriptLines.join('\n'),
            visualCue: undefined,
            sloCode: c25Bp.sloCode,
            imageUrl: undefined,
            tagBadge: c25Bp.tagBadge,
            emphasisPhrase: c25Bp.emphasisPhrase,
            voiceDirTemplate: c25Bp.voiceDirTemplate,
          };
        }
        if (safeWeek === 2 && preserveExactW02C25FirstFive && idx >= 5 && idx < 10) {
          const c23Bp = default24SlideBlueprints[idx - 5];
          return {
            slideNumber: idx + 1,
            title: c23Bp.title,
            bullets: c23Bp.bullets,
            speakerNotes: c23Bp.scriptLines.join('\n'),
            visualCue: undefined,
            sloCode: c23Bp.sloCode,
            imageUrl: undefined,
            tagBadge: c23Bp.tagBadge,
            emphasisPhrase: c23Bp.emphasisPhrase,
            voiceDirTemplate: c23Bp.voiceDirTemplate,
          };
        }
        return {
          slideNumber: bp.slideNumber,
          title: bp.title,
          bullets: bp.bullets,
          speakerNotes: bp.scriptLines.join('\n'),
          visualCue: undefined,
          sloCode: bp.sloCode,
          imageUrl: undefined,
          tagBadge: bp.tagBadge,
          emphasisPhrase: bp.emphasisPhrase,
          voiceDirTemplate: bp.voiceDirTemplate,
        };
      });

  const totalScenes = rawSlidesDeck.length;
  const sceneRangeLabel = `Scene 01–${String(totalScenes).padStart(2, '0')}`;
  const mediaLabels = [
    'ภาพเปรียบเทียบ',
    'ตารางหลักฐาน',
    'ตารางหลักฐาน',
    'แผนผังทางเลือก',
    'การ์ดตรวจสอบ',
  ];
  const layoutKinds: StoryboardScene['draftLayoutKind'][] = [
    'comparison',
    'calculation',
    'weights-table',
    'flowchart',
    'checklist',
  ];
  const shotTypes: StoryboardScene['shotType'][] = [
    'Split-Screen',
    'Slide',
    'Slide',
    'Slide',
    'Slide',
  ];

  let elapsedSeconds = 5; // 5s intro title bumper
  let totalWords = 0;
  let totalPause = 0;

  const tempScenes: Array<{
    slide: (typeof rawSlidesDeck)[number];
    idx: number;
    narration: string;
    pauseSec: number;
    startSec: number;
    endSec: number;
  }> = [];

  rawSlidesDeck.forEach((slide, idx) => {
    const narration = (slide.speakerNotes || '').trim();
    const words = Math.max(45, estimateThaiWordCount(narration));
    totalWords += words;
    const pauseSec =
      idx % 5 === 3 ? 2.0 : idx === totalScenes - 1 || idx % 5 === 4 ? 0.5 : 1.0;
    totalPause += pauseSec;

    const speakingSeconds = Math.round((words / 120) * 60 * 2) / 2;
    const startSec = idx === 0 ? 0 : elapsedSeconds;
    const endSec =
      idx === 0
        ? speakingSeconds + pauseSec + 5
        : idx === totalScenes - 1
          ? elapsedSeconds + speakingSeconds + pauseSec + 5
          : elapsedSeconds + speakingSeconds + pauseSec;

    elapsedSeconds = endSec;
    tempScenes.push({
      slide,
      idx,
      narration,
      pauseSec,
      startSec,
      endSec,
    });
  });

  const totalTimeFormatted = formatSecondsToTimecode(elapsedSeconds);
  const setCodeAndTotalTime = `ชุด ${setCode} รวม ${totalTimeFormatted}`;

  const scenes: StoryboardScene[] = tempScenes.map((item) => {
    const scNum = item.idx + 1;
    const scPad = String(scNum).padStart(2, '0');
    const onScreenLines = [
      item.slide.title,
      ...item.slide.bullets.slice(0, 3),
    ];
    return {
      id: `w${weekPad}-${clipCode.toLowerCase()}-s${scPad}`,
      sceneNumber: scNum,
      slideNumber: item.slide.slideNumber,
      sceneCode: `W${weekPad}-${clipCode}-S${scPad}`,
      timecode: `${formatSecondsToTimecode(item.startSec)}–${formatSecondsToTimecode(item.endSec)}`,
      shotType: shotTypes[item.idx % shotTypes.length],
      mediaTypeLabel: mediaLabels[item.idx % mediaLabels.length],
      setCodeAndTotalTime,
      sceneRangeLabel,
      pauseSeconds: item.pauseSec,
      titleBumperNote:
        item.idx === 0
          ? 'ไตเติลต้น 5 วินาที'
          : item.idx === totalScenes - 1
            ? 'ไตเติลท้าย 5 วินาที'
            : undefined,
      sceneTitle: item.slide.title,
      coreEssence: item.slide.bullets.slice(0, 2).join(' · ') || item.slide.title,
      sloCode: item.slide.sloCode || formattedSloCode,
      narrationExcerpt: item.narration,
      onScreenText: onScreenLines.join('\n'),
      visualDescription:
        item.slide.visualCue ||
        `แสดงสไลด์แผ่นที่ ${item.slide.slideNumber} (${item.slide.title}) พร้อมไฮไลต์ประเด็นสำคัญตามจังหวะเสียงบรรยาย`,
      checkpointNote:
        item.idx === 0
          ? 'ไม่ตัดสินจากตัวเลขวันแรกเพียงอย่างเดียวโดยยังไม่แยกค่าใช้จ่าย'
          : item.idx === totalScenes - 1
            ? 'ปิดด้วยข้อสรุปแบบมีเงื่อนไขและจุดที่ทำให้คำตอบเปลี่ยน'
            : 'แยกข้อมูลที่มีหลักฐานเอกสารยืนยันออกจากสมมติฐานทดลอง',
      checkpointBadge: item.slide.tagBadge,
      voiceDirection: item.slide.voiceDirTemplate,
      pauseCueNote: `เว้น ${item.pauseSec.toFixed(1)} วินาที หลัง “${item.slide.emphasisPhrase}”`,
      reviewerNote: '',
      draftLayoutKind: layoutKinds[item.idx % layoutKinds.length],
      slideSourceImageUrl: item.slide.imageUrl,
    };
  });

  const minSeconds = Math.max(45, Math.round(elapsedSeconds * 0.85));
  const estimatedRange = `${formatSecondsToTimecode(minSeconds).replace(/^0/, '')}–${totalTimeFormatted.replace(/^0/, '')}`;
  const numericClipNo = clipCode.replace(/\D+/g, '') || String(21 + safeWeek);

  return {
    id: `w${weekPad}-${clipCode.toLowerCase()}-all-slides`,
    clipNumber,
    clipCode,
    teachingClipNumber: numericClipNo,
    setCode,
    versionLabel: `HeyGen ฉบับขยาย + Storyboard Version B (ครบทุกสไลด์ ${totalScenes} สไลด์)`,
    title:
      safeWeek === 2 && preserveExactW02C23FirstFive
        ? 'งบเปิดกิจการไม่ได้มีแค่ค่าจดทะเบียน'
        : `${topicClean} (ครบทุกสไลด์ ${totalScenes} สไลด์)`,
    targetDurationMinutes: Math.max(1, Math.round(elapsedSeconds / 60)),
    plannedTimeDisplay: totalTimeFormatted,
    estimatedTimeRangeDisplay: estimatedRange,
    wordCount: totalWords,
    wordsPerMinute: 120,
    totalPauseSeconds: Number(totalPause.toFixed(1)),
    titleBumperSeconds: 10,
    alignedSlo: formattedSloCode,
    alignedSloDescription:
      safeWeek === 2
        ? 'แยกค่าเริ่มต้น ค่าใช้จ่ายประจำ ความพร้อมด้านบัญชี และภาระงานกำกับดูแล'
        : primarySlo?.description ||
          `แยกค่าเริ่มต้น ค่าใช้จ่ายประจำ ความพร้อมด้านบัญชี และภาระงานกำกับดูแลในหัวข้อ ${topicClean}`,
    learningEvidence:
      safeWeek === 2
        ? 'หลักฐานการเรียนรู้: ตารางต้นทุนสองทางเลือกในหกเดือน แยกสมมติฐานจากตัวเลขที่ยืนยันได้'
        : `หลักฐานการเรียนรู้: ตารางวิเคราะห์และชุดสไลด์ครบทั้ง ${totalScenes} สไลด์ แยกสมมติฐานจากตัวเลขที่ยืนยันได้`,
    sourceReference: `บทพูดต้นฉบับ ${clipCode}   /   ต้นทาง: เนื้อหาการเรียนรู้สัปดาห์ ${weekPad} (กรณีสมมติ)`,
    sourceOriginLabel: `ต้นทาง: เนื้อหาการเรียนรู้สัปดาห์ ${weekPad} (กรณีสมมติ)`,
    externalReferenceLabel: 'กรมพัฒนาธุรกิจการค้า: หน้าที่ด้านบัญชีและเอกสารของกิจการ',
    heygenImportInstruction:
      'นำเข้าเฉพาะบทพูดใต้ Script ใช้ Panda Voice Director และปุ่ม Pause แยกกัน เพดานคลิป 5:00 นาที',
    heygenVerifyInstruction: 'ต้องตรวจจากไฟล์จริงก่อนใช้',
    avatarPromptNote:
      'นำเข้าเฉพาะบทพูดใต้ Script ใช้ Panda Voice Director และปุ่ม Pause แยกกัน เพดานคลิป 5:00 นาที',
    narrationScript: scenes.map((s) => s.narrationExcerpt).join('\n\n'),
    storyboard: scenes,
  };
}

export function isLegacyStage10Data(
  data: Stage10VideoPackageData | null | undefined,
  stage6Slides?: Stage6SlidesData | null
): boolean {
  if (!data || !data.clips || data.clips.length === 0) return true;
  const firstClip = data.clips[0];
  if (!firstClip.storyboard || firstClip.storyboard.length === 0) return true;
  // Check if Version B & HeyGen Expanded fields are missing
  if (
    !firstClip.storyboard[0].sceneCode ||
    !firstClip.storyboard[0].voiceDirection ||
    !firstClip.heygenImportInstruction
  ) {
    return true;
  }
  // Ensure the primary clip covers ALL slides (either all Stage 6 slides or at least the 24-slide full deck)
  const expectedMinSlides =
    stage6Slides && Array.isArray(stage6Slides.slides) && stage6Slides.slides.length > 0
      ? stage6Slides.slides.length
      : 24;
  if (firstClip.storyboard.length < expectedMinSlides) {
    return true;
  }
  return false;
}

export function synthesizeStage10VersionBFromCourseData(params: {
  weekNumber: number;
  weekTopic?: string;
  tqf?: TqfExtractedData | null;
  stage3?: Stage3MappingData | null;
  stage6Slides?: Stage6SlidesData | null;
  existing?: Stage10VideoPackageData | null;
}): Stage10VideoPackageData {
  const { weekNumber, weekTopic, tqf, stage3, stage6Slides, existing } = params;
  const safeWeek = Math.max(1, Math.min(15, Math.round(weekNumber || 1)));
  const weekPad = String(safeWeek).padStart(2, '0');
  const activeCourseCode =
    tqf?.generalInfo?.courseCode?.trim() || existing?.courseCode?.trim() || 'COURSE';
  const standardBaseName = `${activeCourseCode.replace(/[^a-zA-Z0-9ก-๙_-]/g, '_')}_week${weekPad}`;

  if (existing && !isLegacyStage10Data(existing, stage6Slides)) {
    if (existing.courseCode !== activeCourseCode || existing.weekNumber !== safeWeek) {
      return {
        ...existing,
        courseCode: activeCourseCode,
        weekNumber: safeWeek,
        weekLabel: `สัปดาห์ ${weekPad}`,
      };
    }
    return existing;
  }

  const busSession =
    BUS22667_TEMPLATE_SESSIONS.find((s) => s.weekNumber === safeWeek) ||
    BUS22667_TEMPLATE_SESSIONS[1];
  const topicClean =
    (weekTopic || stage6Slides?.topicTitle || busSession.contentGroup || 'รูปแบบองค์กรธุรกิจ')
      .replace(/^สัปดาห์(ที่)?\s*\d+\s*[:：-]?\s*/i, '')
      .trim() || 'รูปแบบองค์กรธุรกิจ';

  const exactW02C23HeyGenAllSlides = createBus22667W02C23HeyGenExpandedClip(stage6Slides);
  const exactW02C25AllSlides = createBus22667W02C25VersionBClip(stage6Slides);
  const allSlidesClip = buildAllSlidesVersionBClip({
    weekNumber: safeWeek,
    weekTopic: topicClean,
    stage6Slides,
    stage3,
    clipNumber: 1,
    clipCode: safeWeek === 2 ? 'C23' : `C${21 + safeWeek}`,
    setCode: safeWeek === 2 ? 'B23' : `B${21 + safeWeek}`,
    preserveExactW02C23FirstFive: safeWeek === 2,
  });

  const clips: VideoClip[] =
    safeWeek === 2
      ? [
          {
            ...exactW02C23HeyGenAllSlides,
            clipNumber: 1,
          },
          {
            ...exactW02C25AllSlides,
            clipNumber: 2,
          },
        ]
      : [
          {
            ...allSlidesClip,
            clipNumber: 1,
          },
          {
            ...exactW02C23HeyGenAllSlides,
            clipNumber: 2,
            title: `[ต้นแบบ HeyGen ฉบับขยาย ${standardBaseName}] งบเปิดกิจการไม่ได้มีแค่ค่าจดทะเบียน`,
          },
        ];

  return {
    weekNumber: safeWeek,
    weekLabel: `สัปดาห์ ${weekPad}`,
    topicTitle: `สัปดาห์ ${weekPad}: ${topicClean}`,
    courseCode: activeCourseCode,
    totalDurationMinutes: clips.reduce((acc, c) => acc + (c.targetDurationMinutes || 5), 0),
    productionOverview: `ชุดเอกสารการผลิตวิดีโอและบทพูดส่ง HeyGen (${standardBaseName}) และตารางกำกับการผลิตวิดีโอการสอน Storyboard Version B จัดทำครบทุกสไลด์ (${clips[0].storyboard.length} สไลด์) พร้อมดาวน์โหลด Word (.doc), Text (.txt), CSV และบันทึกเข้า Google Drive`,
    clips,
    postProductionNotes:
      '1. นำเข้าเฉพาะบทพูดใต้ Script ใช้ Panda Voice Director และปุ่ม Pause แยกกัน เพดานคลิป 5:00 นาที\n2. ใช้ความเร็วการอ่านมาตรฐาน 120 คำต่อนาที (WPM) พร้อมเว้นจังหวะ Pause ตามจุดหยุดของทุกสไลด์\n3. ตรวจสอบจากไฟล์จริงก่อนใช้',
    generatedAt: new Date().toISOString(),
  };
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
    subtitle: 'เนื้อหาละเอียด ≥ 90 นาที · เป้าหมาย ≥ 20 หน้า A4 · ภาพประกอบ 4–6 ภาพ · ข้อมูลและอ้างอิง APA 7th ≥ 10 แหล่ง (ไม่เกิน 10 ปี)',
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
