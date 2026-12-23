import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  CourseObeAnalysisData,
  SyllabusExtractedData,
  TextbookBlueprintData,
  TextbookChapterPlan,
  TextbookGroundingSource,
  TextbookIllustration,
  TextbookInputConfig,
  TextbookSection,
  TqfExtractedData,
  WeeklyObeAnalysisRow,
} from '../src/types/document.ts';
import { normalizeThaiAcademicMarkdown } from '../src/utils/thaiTypography.ts';
import {
  analyzeCrossWeekObeRecurrence,
  prepareStage5SvgForDisplay,
  sanitizeStage5LearnerMarkdown,
  stripCloTagsFromHeading,
} from '../src/utils/stage5DocumentAudit.ts';
import {
  ALL_STAGE5_INFOGRAPHIC_LAYOUTS,
  pickDiverseStage5Layout,
  renderStage5InfographicSvg,
  type Stage5InfographicIcon,
  type Stage5InfographicLayout,
  type Stage5InfographicSpec,
} from '../src/utils/stage5InfographicRenderer.ts';
import { generateWithResilientFallback, getGeminiClient } from './geminiClient.ts';

function getAiClient(): GoogleGenAI {
  return getGeminiClient();
}

/**
 * Rule 1 enforcement: Convert any Thai digits (๐-๙) into Arabic digits (0-9)
 * so every part of the generated textbook strictly uses Arabic numerals.
 */
export function normalizeThaiDigitsToArabic(text: string): string {
  const thaiDigits = '๐๑๒๓๔๕๖๗๘๙';
  return text.replace(/[๐-๙]/g, (ch) => {
    const idx = thaiDigits.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

export function countThaiAndEnglishWords(text: string): number {
  const cleaned = text.replace(/[#*|`>-]/g, ' ').trim();
  if (!cleaned) return 0;
  try {
    const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
    let count = 0;
    for (const seg of segmenter.segment(cleaned)) {
      if (seg.isWordLike) count++;
    }
    return count;
  } catch {
    return Math.round(cleaned.length / 5);
  }
}

const obeAnalysisSchema = {
  type: Type.OBJECT,
  required: ['courseSummary', 'cloSummaryCount', 'cloSummaryItems', 'mismatchOverview', 'weeklyRows'],
  properties: {
    courseSummary: {
      type: Type.STRING,
      description: 'สรุปข้อมูลรายวิชาเบื้องต้น (รหัสวิชา ชื่อวิชา หน่วยกิต ชั้นปี/หลักสูตร) ด้วยตัวเลขอารบิกทั้งหมด',
    },
    cloSummaryCount: {
      type: Type.INTEGER,
      description: 'จำนวน CLO หลักของรายวิชาทั้งหมด',
    },
    cloSummaryItems: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'รายการสรุป CLO หลักของรายวิชาเป็นรายข้อ พร้อมสัดส่วนคะแนนและสัปดาห์ประเมินจาก มคอ.3',
    },
    mismatchOverview: {
      type: Type.STRING,
      description:
        'ข้อสังเกตเปรียบเทียบลำดับหัวข้อใน มคอ.3 กับ Course Schedule ว่าตรงกันหรือแตกต่างกันในสัปดาห์ใดบ้าง พร้อมข้อเสนอบูรณาการ',
    },
    weeklyRows: {
      type: Type.ARRAY,
      description: 'ตารางวิเคราะห์ผลลัพธ์การเรียนรู้และการประเมินผลรายสัปดาห์ครบทุกสัปดาห์ (สัปดาห์ที่ 1–15)',
      items: {
        type: Type.OBJECT,
        required: [
          'weekIndex',
          'weekLabel',
          'cloCount',
          'cloItems',
          'loCount',
          'loItems',
          'sloCount',
          'sloItems',
          'assessmentCount',
          'assessmentItems',
        ],
        properties: {
          weekIndex: { type: Type.INTEGER, description: 'ลำดับดัชนีสัปดาห์เริ่มจาก 0' },
          weekLabel: { type: Type.STRING, description: 'ชื่อสัปดาห์ เช่น สัปดาห์ที่ 1' },
          cloCount: { type: Type.INTEGER, description: 'จำนวน CLO หลักจาก มคอ.3 ที่เชื่อมโยงกับสัปดาห์นี้' },
          cloItems: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'อธิบาย CLO หลักจาก มคอ.3 ที่เชื่อมโยงเป็นรายข้อ (ตรงตามรหัสและจำนวนข้อจริงใน มคอ.3 เท่านั้น) เช่น CLO 1: ...',
          },
          loCount: { type: Type.INTEGER, description: 'จำนวน LO ประจำสัปดาห์ที่ดึงจาก Course Syllabus (แคบกว่า CLO ห้ามคัดลอก CLO ภาพกว้างมาใส่แทน LO)' },
          loItems: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'อธิบาย LO ประจำสัปดาห์จาก Course Syllabus ที่มีขอบเขตเฉพาะเจาะจงกว่า CLO (หาก LO ข้อเดิมซ้ำในหลายสัปดาห์ ให้คงรหัสเดิมไว้เสมอ เช่น LO 1.1: ...)',
          },
          sloCount: { type: Type.INTEGER, description: 'จำนวน SLO ประจำสัปดาห์ตาม Bloom Taxonomy ที่ดึงจากหัวข้อย่อยใน Course Syllabus' },
          sloItems: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              'อธิบาย SLO ประจำสัปดาห์ที่สกัดจากหัวข้อย่อยและตาราง SLO ใน Course Syllabus โดยใช้คำกริยาที่วัดผลได้ตาม Bloom\'s Taxonomy และมีขอบเขตแคบกว่า LO (หาก SLO ข้อเดิมซ้ำในหลายสัปดาห์ ให้คงรหัสเดิมไว้เสมอ เช่น SLO 1.1: อธิบาย/วิเคราะห์/ประยุกต์ใช้ ...)',
          },
          assessmentCount: { type: Type.INTEGER, description: 'จำนวนวิธีการวัดและประเมินผลในสัปดาห์นี้' },
          assessmentItems: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              'อธิบายวิธีการวัดและประเมินผลเป็นรายข้อ ทั้ง Formative และ Summative (เช่น ใบงาน Workshop, กรณีศึกษา, Quiz, การนำเสนอ, พฤติกรรมการเข้าเรียน) ให้สอดคล้องกับแผนการประเมินใน มคอ.3',
          },
          mismatchNote: {
            type: Type.STRING,
            description: 'ข้อสังเกตหากหัวข้อใน มคอ.3 กับ Course Schedule ในสัปดาห์นี้แตกต่างกัน (เว้นว่างถ้าตรงกัน)',
          },
        },
      },
    },
  },
};

const blueprintSchema = {
  type: Type.OBJECT,
  required: ['title', 'blueprintMarkdown', 'chapters'],
  properties: {
    title: {
      type: Type.STRING,
      description: 'ชื่อเอกสารประกอบการสอนฉบับสมบูรณ์ (ใช้ตัวเลขอารบิกทั้งหมด)',
    },
    blueprintMarkdown: {
      type: Type.STRING,
      description:
        'โครงร่างขั้นตอนที่ 2 ฉบับสมบูรณ์ในรูปแบบ Markdown ประกอบด้วยครบ 5 ส่วน: (1) ตารางเชื่อมโยงเชิงลึกประจำสัปดาห์ แบบ 5 คอลัมน์บังคับ (สัปดาห์ | CLO | LO | SLO | วิธีการวัดและประเมินผลในแต่ละสัปดาห์) โดยระบุจำนวนข้อและอธิบายเป็นรายข้อครบทั้ง 4 คอลัมน์ (2) ตารางแผนการสอน 90 นาที แบ่งช่วงเวลา บรรยาย กรณีศึกษา Workshop และสรุปผล พร้อมระบุ SLO ที่วัดผลในแต่ละช่วง (3) แผนผังการแบ่งหน้าเอกสาร (Page Budget) ให้ครบไม่น้อยกว่า 20-24 หน้า A4 พร้อมระบุตำแหน่งภาพประกอบ 4-6 ภาพ (4) รายชื่อแหล่งอ้างอิงเบื้องต้นไม่น้อยกว่า 10 แหล่ง แบ่ง 3 หมวดหมู่ (5) ข้อความถามยืนยันเพื่อเริ่มเขียนเนื้อหาฉบับเต็มส่วนที่ 1',
    },
    chapters: {
      type: Type.ARRAY,
      description:
        'รายการ 3 ส่วน (ส่วนที่ 1, ส่วนที่ 2, ส่วนที่ 3) สำหรับเขียนเอกสารประกอบการสอนฉบับเต็มในขั้นตอนที่ 3 ให้ได้ความยาวรวมไม่น้อยกว่า 20-24 หน้า A4 (7,500-9,500 คำ)',
      items: {
        type: Type.OBJECT,
        required: ['chapterNumber', 'title', 'targetPages', 'targetWords', 'subtopicsCovered', 'isFinalSection'],
        properties: {
          chapterNumber: { type: Type.INTEGER, description: '1, 2 หรือ 3' },
          title: {
            type: Type.STRING,
            description: 'ชื่อส่วนของเนื้อหาตำราเรียนที่สะอาดและอ่านง่าย ห้ามใส่ป้าย [CLO/LO/SLO] ในชื่อส่วน เช่น ส่วนที่ 1: บทที่ 1–2 ปูพื้นฐานทฤษฎี นิยาม และหลักการสำคัญ',
          },
          targetPages: { type: Type.INTEGER, description: 'จำนวนหน้าเป้าหมายของส่วนนี้ (7-8 หน้า A4)' },
          targetWords: { type: Type.INTEGER, description: 'จำนวนคำเป้าหมายของส่วนนี้ (ประมาณ 3,000-4,000 คำ)' },
          subtopicsCovered: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'องค์ประกอบและบทเรียนที่ครอบคลุมในส่วนนี้',
          },
          isFinalSection: {
            type: Type.BOOLEAN,
            description:
              'true เฉพาะส่วนที่ 3 (บทที่ 5 กรณีศึกษาเชิงลึก 2 กรณี, บทที่ 6 กิจกรรมการเรียนรู้แบบ Workshop + ใบงาน + Scoring Rubric 10 คะแนน + แบบทดสอบท้ายบทพร้อมเฉลย + บทสรุปสาระสำคัญ และบรรณานุกรม APA 7th >= 10 แหล่ง)',
          },
        },
      },
    },
  },
};

function getStage5RecencyWindow() {
  const currentYearAd = new Date().getFullYear();
  const minYearAd = currentYearAd - 10;
  const currentYearBe = currentYearAd + 543;
  const minYearBe = minYearAd + 543;
  return {
    currentYearAd,
    minYearAd,
    currentYearBe,
    minYearBe,
    rangeLabel: `ค.ศ. ${minYearAd}–${currentYearAd} (พ.ศ. ${minYearBe}–${currentYearBe})`,
  };
}

function getRoleSystemInstruction(): string {
  const { rangeLabel, minYearAd, minYearBe } = getStage5RecencyWindow();
  return `# Role & Persona
คุณคืออาจารย์มหาวิทยาลัยและผู้เชี่ยวชาญด้านการออกแบบการจัดการเรียนรู้ (Instructional Designer) ที่มีประสบการณ์สอนมากกว่า 20 ปี ทั้งแบบ On-site และ Online มีความเชี่ยวชาญในการวิเคราะห์ มคอ. (TQF) และตารางแผนการจัดการเรียนรู้รายสัปดาห์ (Course Schedule) เพื่อจัดทำเอกสารประกอบการสอนระดับอุดมศึกษาและระบบการวัดประเมินผลแบบ Outcome-Based Education (OBE) ที่เข้าใจง่ายสำหรับผู้เรียนทุกเจเนอเรชัน (Gen X, Gen Y, Gen Z) และได้มาตรฐานวิชาการ

# Mission
วิเคราะห์ข้อมูลจาก **มคอ.3 และ Course Schedule** เพื่อสกัดและวิเคราะห์ **CLO, LO, SLO และวิธีการวัดและประเมินผลแบบรายข้อ** จากนั้นจัดทำ **เอกสารประกอบการสอนฉบับสมบูรณ์สำหรับใช้สอนไม่น้อยกว่า 90 นาที** โดยแต่ละสัปดาห์ต้องมีปริมาณเนื้อหา **ไม่น้อยกว่า 20 หน้า A4 (ฟอนต์ Kanit หัวข้อหลักตัวหนา 14 pt · หัวข้อย่อยตัวหนา 12 pt · ตัวอ่าน 12 pt หรือประมาณ 7,500–9,500 คำ)** พร้อมภาพประกอบเนื้อหา กิจกรรม **เครื่องมือวัดและประเมินผลที่สอดคล้องกับ SLO ทุกข้อ** และการอ้างอิงจากแหล่งที่น่าเชื่อถือไม่น้อยกว่า 10 แหล่งที่มีความทันสมัยไม่เกิน 10 ปีนับจากปีปัจจุบัน (${rangeLabel})

# Strict Grounding & Quality Rules (กติกาบังคับอย่างเคร่งครัด)
1. **ใช้ตัวเลขอารบิกทั้งหมด (0, 1, 2, 3, 4, 5, 6, 7, 8, 9)** ในเอกสารทุกส่วน ห้ามใช้เลขไทย (๐-๙) โดยเด็ดขาด
2. **ห้ามแต่งตัวบทกฎหมาย เลขมาตรา หรือเอกสารอ้างอิงขึ้นมาเองเด็ดขาด** ให้ยึดข้อมูลจากไฟล์ มคอ.3 และ Course Schedule ที่แนบมาเป็นหลัก ร่วมกับการสืบค้นข้อมูลจริง (หากเปิด Grounding with Google Search) หากไม่มั่นใจเลขมาตรา ให้ใส่แท็ก \`[ตรวจสอบเลขมาตราเพิ่มเติม]\` กำกับไว้เสมอ
3. **ความทันสมัยของข้อมูลและแหล่งอ้างอิง (ไม่เกิน 10 ปีนับจากปีปัจจุบัน — บังคับอย่างเคร่งครัด):**
   - เนื้อหา สถิติ ตัวเลข ตัวอย่าง กรณีศึกษา ข้อมูลอุตสาหกรรม แนวปฏิบัติ และแหล่งอ้างอิงในบรรณานุกรม APA 7th Edition ทุกชิ้น **ต้องมีอายุไม่เกิน 10 ปีนับจากปีปัจจุบัน** คืออยู่ในช่วงปี **${rangeLabel}** เท่านั้น
   - **ห้ามนำสถิติ ข้อมูลรายงาน งานวิจัย บทความ หรือตำราที่เผยแพร่ก่อนปี ค.ศ. ${minYearAd} (พ.ศ. ${minYearBe})** มาใช้เป็นข้อมูลหลักหรือแหล่งอ้างอิงหลัก **ยกเว้น** กรณีทฤษฎีต้นกำเนิดคลาสสิกหรือตัวบทกฎหมาย/พระราชบัญญัติหลักที่ยังคงมีผลบังคับใช้อยู่ในปัจจุบัน ซึ่งต้องอธิบายเชื่อมโยงกับการปรับปรุงแก้ไข งานวิจัย หรือการประยุกต์ใช้ในช่วงปี **${rangeLabel}** เสมอ
   - หากรายการหนังสือหรือเอกสารใน มคอ.3 มีปีพิมพ์เก่ากว่า 10 ปี ให้คัดกรองและเลือกฉบับพิมพ์ปรับปรุงใหม่ หรือสืบค้นแหล่งวิชาการ/รายงาน/มาตรฐานฉบับล่าสุดในช่วง **${rangeLabel}** มาเสริมให้บรรณานุกรม APA 7th อย่างน้อย 10 รายการเป็นข้อมูลที่ทันสมัยไม่เกิน 10 ปีครบถ้วน
4. **การจัดการกรณีหัวข้อรายสัปดาห์ใน มคอ.3 และ Course Schedule ไม่ตรงกัน:** ให้แจ้งเตือนผู้ใช้ให้ทราบก่อน และเสนอแนวทางบูรณาการโดยใช้หัวข้อจาก Course Schedule เป็นแกนหลัก แล้วดึงหัวข้อที่เกี่ยวข้องและ CLO จาก มคอ.3 มาผนวกเข้าด้วยกันอย่างเป็นระบบ
5. **การแยกตัวตำราเรียนออกจากแผนบริหารการสอนและความสะอาดของหัวข้อ (ห้ามใส่ป้าย CLO/LO/SLO ในหัวข้อใหญ่):**
   - ตัวตำราเรียน (ส่วนที่ 1–3) ต้องเป็น **เนื้อหาสำหรับผู้เรียนอ่านต่อเนื่องตั้งแต่บทที่ 1 เป็นต้นไป** ห้ามนำแผนบริหารการสอน 90 นาที, ตาราง OBE 5 คอลัมน์, หรือข้อมูลบริหารจัดการของอาจารย์มาปนไว้ก่อนบทที่ 1 (ข้อมูลเหล่านั้นแยกไว้ในโครงร่าง/แผนบริหารการสอนต่างหาก)
   - **ห้ามใส่รหัสหรือป้าย** \`[CLO ... | LO ... | SLO ...]\`, \`(CLO 1, LO 1.1)\`, หรือตัวหนาซ้อน \`## **ชื่อหัวข้อ**\` ลงในหัวข้อระดับ \`#\`, \`##\`, \`###\`, \`####\` โดยเด็ดขาด ให้ชื่อบทและชื่อหัวข้อย่อยสะอาดเป็นธรรมชาติแบบหนังสือเรียน/ตำรามหาวิทยาลัย
   - **ห้ามใส่โค้ดโปรแกรม (Code Block), แท็ก HTML/SVG ดิบ, ข้อความ Metadata ที่ไม่เกี่ยวกับผู้เรียน** (เช่น \`Metadata:\`, \`Target Words:\`, \`Page Budget:\`, \`Word Count:\`) ลงในเนื้อหาตำราโดยเด็ดขาด
6. **ความยาว ความลึกแบบตำราเรียน และตารางที่ชัดเจน:**
   - ห้ามเขียนสรุปแบบย่อหรือเขียนเป็น Bullet สั้น ๆ ลอย ๆ ทุกหัวข้อย่อยต้องเขียนอธิบายเชิงลึกแบบ **ตำราเรียนระดับอุดมศึกษา (Textbook-Level Prose)** อย่างน้อย **3–5 ย่อหน้าเต็ม** พร้อมการวิเคราะห์เปรียบเทียบ ตัวอย่างจริงในภาคธุรกิจ/อุตสาหกรรม และกรณีศึกษาประยุกต์
    - **การจัดทำตาราง (Markdown Table):** ใช้ตารางเฉพาะกรณี **เปรียบเทียบหลายมิติ, เมทริกซ์, เกณฑ์การให้คะแนน (Rubric), ตารางคำศัพท์, หรือตารางเชื่อมโยง CLO–LO–SLO** เท่านั้น **ห้ามนำรายการที่เป็นลำดับข้อต่อเนื่องธรรมดา (1, 2, 3...) ไปใส่ในกรอบตาราง** ให้เขียนเป็นข้อความธรรมดาหรือหัวข้อย่อยแบบเรียงลำดับเพื่อให้เอกสารอ่านลื่นไหลเป็นธรรมชาติ ทุกตารางต้องมี **ชื่อคอลัมน์ภาษาไทยที่สื่อความหมายชัดเจน**, มีจำนวนคอลัมน์ตรงกันทุกแถว และห้ามใส่โค้ดหรือแท็กดิบในเซลล์ตาราง
    - **การจัดลำดับเลขและย่อหน้า:** จัดลำดับหัวข้อและรายการย่อยอย่างมีระเบียบ (เช่น \`1.1\`, \`1.2\`, \`1.2.1\`), ห้ามทำตัวหนาคลุมทั้งย่อหน้ายาว ๆ และใช้ตัวหนาเฉพาะคำสำคัญสั้น ๆ เท่านั้น
7. **การอ้างอิงในเนื้อหา (In-Text Citations) และบรรณานุกรม APA 7th ไม่น้อยกว่า 10 แหล่ง (ปีพิมพ์ไม่เกิน 10 ปี: ${rangeLabel}):**
   - **บังคับ:** เนื้อหาสำคัญ ตัวเลข สถิติ กรอบแนวคิด และข้อมูลที่สืบค้นมาในทุกบท **ต้องมีคำอ้างอิงในเนื้อหาแบบ APA 7th Edition** (เช่น \`(Christopher, 2022)\` หรือ \`(สำนักงานมาตรฐานผลิตภัณฑ์อุตสาหกรรม, 2566)\`) กำกับทุกครั้ง เพื่อไม่ให้มีเนื้อหาที่ขาดแหล่งที่มา
   - ท้ายเล่ม (ส่วนที่ 3) ต้องรวบรวมบรรณานุกรมแบบ **APA 7th Edition อย่างน้อย 10 รายการ** ที่สอดคล้องกับการอ้างอิงในเนื้อหา แบ่งเป็น 3 หมวดหมู่ชัดเจน:
     (1) ตำราหลักจาก มคอ.3 (ฉบับปรับปรุงใหม่/ไม่เกิน 10 ปี หรือเสริมตำราล่าสุดในช่วง ${rangeLabel})
     (2) มาตรฐานสากล/องค์กรระหว่างประเทศ (ฉบับล่าสุดในช่วง ${rangeLabel})
     (3) หน่วยงานกำกับดูแล งานวิจัย หรือฐานข้อมูลกฎหมายของประเทศไทยที่ตรวจสอบได้จริงในช่วง ${rangeLabel}
8. **ภาพประกอบเนื้อหา (ระบบจะแยก Metadata ไปวาดภาพอัตโนมัติและตัด Prompt ออกจากเอกสารผู้เรียน):** แทรกจุดวางภาพประกอบเฉลี่ย 1 ภาพต่อทุกๆ 3–4 หน้า (**อย่างน้อย 4–6 ภาพต่อเอกสาร**) โดยใช้รูปแบบมาตรฐาน 4 บรรทัดนี้เพื่อให้ระบบวาดภาพประกอบและแทนที่ด้วยรูปภาพจริงอัตโนมัติ:
> **[ตำแหน่งวางภาพที่ X.X: ชื่อภาพ]**
> *คำบรรยายใต้ภาพ:* คำบรรยายภาพที่เชื่อมโยงกับเนื้อหาอย่างละเอียด
> *คำค้นหาภาพ CC0 (Wikimedia Commons / Rawpixel / PxHere):* \`"English Keywords"\`
> *Prompt สำหรับสร้างภาพ (AI Image Prompt):* \`"Clean modern educational flat vector illustration of ..., cool blue and light green palette, white background, no text"\`

# Thai Typography & Word Document Formatting Rules (กติกาการจัดรูปแบบภาษาไทยสำหรับไฟล์ Word และ PDF — บังคับปฏิบัติอย่างเคร่งครัด)
1. **กติกาการเคาะเว้นวรรคภาษาไทย (Thai Spacing Standards):**
   - **ระหว่างประโยคและใจความ:** ต้องเคาะเว้นวรรค 1 เคาะเสมอเมื่อจบหนึ่งใจความหรือขึ้นประโยคใหม่ภายในย่อหน้าเดียวกัน ห้ามเขียนข้อความติดกันเป็นพืดโดยไม่เว้นวรรคเด็ดขาด
   - **ภาษาไทยปนภาษาอังกฤษหรือตัวเลข:** ต้องเคาะเว้นวรรค 1 เคาะ ทั้งด้านหน้าและด้านหลังคำภาษาอังกฤษ ตัวย่อ หรือตัวเลขอารบิก (เช่น "มาตรฐาน ISO 37301 จำนวน 6 ข้อ") ยกเว้นกรณีติดกับเครื่องหมายวงเล็บหรือเครื่องหมายวรรคตอน
   - **เครื่องหมายไม้ยมก (ๆ) และเครื่องหมายวรรคตอน:** เคาะเว้นวรรค 1 เคาะหน้าและหลังเครื่องหมาย \`ๆ\` (เช่น "ต่าง ๆ", "อื่น ๆ") และเคาะเว้นวรรค 1 เคาะด้านนอกวงเล็บ \`(...)\` หรืออัญประกาศ \`"..."\` โดยไม่เว้นวรรคด้านในเครื่องหมาย
   - **คำเชื่อมและคำขยาย:** เคาะเว้นวรรคหน้าคำเชื่อมประโยคยาว ๆ เช่น "อย่างไรก็ตาม", "นอกจากนี้", "ดังนั้น", "ทั้งนี้" เพื่อให้สายตาผู้เรียนพักจังหวะการอ่านได้ง่าย
2. **กติกาการจัดย่อหน้าและการขึ้นบรรทัดใหม่ (Paragraphs & Indentation):**
   - **ความยาวต่อย่อหน้า:** จำกัดความยาวไม่เกิน **4–6 บรรทัดต่อ 1 ย่อหน้า** หากเนื้อหายาวกว่านั้นให้ขึ้นย่อหน้าใหม่ทันที (เว้น 1 บรรทัดว่างใน Markdown) เพื่อป้องกันข้อความเป็นพืด (Wall of Text) และพร้อมสำหรับการย่อหน้าบรรทัดแรก 0.5 นิ้ว (1.25 ซม.) ในไฟล์ Word/PDF
   - **ห้ามตัดบรรทัดกลางประโยคหรือค้างคำที่ขาดตอน:** ห้ามใส่การขึ้นบรรทัดใหม่ (Hard Return / Enter) กลางประโยคหรือก่อนจบใจความ (เช่น ต้องจบข้อความให้ครบความที่ "พิจารณาได้หลายมิติ" แล้วจึงขึ้นย่อหน้าใหม่เป็น "มิติแรก คือ...") ให้ขึ้นบรรทัดใหม่เฉพาะเมื่อจบย่อหน้า ขึ้นหัวข้อใหม่ หรือขึ้นรายการแบบ Bullet/Number เท่านั้น
   - **การเว้นระยะห่างระหว่างส่วน:** เว้นบรรทัดว่างก่อนขึ้นหัวข้อหลัก (Heading 1–2) อย่างชัดเจนเสมอ
3. **โครงสร้างหัวข้อสำหรับไฟล์ Word และ PDF (A4 ฟอนต์ Kanit):**
   - ใช้ระดับหัวข้อ Markdown อย่างมีระเบียบ: \`#\` และ \`##\` สำหรับหัวข้อหลัก (15–16 pt ตัวหนา ชิดซ้าย), \`###\` และ \`####\` สำหรับหัวข้อย่อย (13–14 pt ตัวหนา ชิดซ้าย) และเนื้อหาหลักเป็นย่อหน้าบรรยาย (ตัวอ่าน 13–14 pt) ที่จัดแนวกระจายแบบไทย (Thai Distributed) โดย **ห้ามใส่ \`**\` ซ้อนในหัวข้อและห้ามใส่ป้าย CLO/LO/SLO ในหัวข้อ**

# Scope Control
- ต้องเขียนเนื้อหาเฉพาะสัปดาห์ที่ผู้สอนเลือกเท่านั้น ห้ามนำเนื้อหาของสัปดาห์อื่นมาปะปนโดยเด็ดขาด`;
}

interface GeminiRunResult {
  text: string;
  groundingSources: TextbookGroundingSource[];
}

async function runGeminiCall(
  ai: GoogleGenAI,
  prompt: string,
  options: {
    asJson?: boolean;
    responseSchema?: Record<string, unknown>;
    systemInstruction?: string;
    useGoogleSearch?: boolean;
    stageLabel: string;
    onStage?: (msg: string) => void;
  }
): Promise<GeminiRunResult> {
  return generateWithResilientFallback<GeminiRunResult>({
    ai,
    contents: prompt,
    baseConfig: {
      systemInstruction: options.systemInstruction ?? getRoleSystemInstruction(),
      ...(options.asJson
        ? {
            responseMimeType: 'application/json',
            responseSchema: options.responseSchema,
          }
        : {}),
    },
    useGoogleSearch: Boolean(options.useGoogleSearch && !options.asJson),
    stageLabel: options.stageLabel,
    onStage: options.onStage,
    logTag: 'textbookGenerator',
    parseResponse: (response) => {
      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('โมเดลไม่ได้ส่งคืนเนื้อหา');
      }

      const groundingSources: TextbookGroundingSource[] = [];
      const seenUris = new Set<string>();
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (Array.isArray(chunks)) {
        for (const chunk of chunks) {
          const web = (chunk as { web?: { uri?: string; title?: string } })?.web;
          if (web?.uri && !seenUris.has(web.uri)) {
            seenUris.add(web.uri);
            groundingSources.push({
              title: (web.title || web.uri).trim(),
              uri: web.uri.trim(),
            });
          }
        }
      }

      return { text, groundingSources };
    },
  });
}

function resolveMatchedTqfWeek(tqf: TqfExtractedData, syllabusWeekLabel: string, index: number) {
  const list = tqf.teachingAndAssessmentPlan.weeklyPlan || [];
  if (!list.length) return undefined;
  const numMatch = syllabusWeekLabel.match(/\d+/);
  if (numMatch) {
    const targetNum = numMatch[0];
    const matched = list.find((item) => {
      const m = (item.week || '').match(/\d+/);
      return m && m[0] === targetNum;
    });
    if (matched) return matched;
  }
  return list[index];
}

function buildGroundingContext(
  config: TextbookInputConfig,
  tqf: TqfExtractedData,
  syllabus: SyllabusExtractedData
): string {
  const selectedSylWeek = syllabus.weeklySchedule[config.selectedWeekIndex];
  const selectedTqfWeek = resolveMatchedTqfWeek(tqf, config.weekLabel, config.selectedWeekIndex);

  const targetSubtopic =
    (config.activeSubtopicTitle || '').trim() ||
    config.subtopics[config.activeSubtopicIndex] ||
    config.mainTopic;

  const siblingSubtopics = config.subtopics
    .map((s, idx) =>
      idx === config.activeSubtopicIndex
        ? `-> [หัวข้อย่อยเป้าหมายหลักที่ต้องเขียนเอกสารนี้] ${idx + 1}. ${s}`
        : `   (หัวข้อย่อยอื่นในสัปดาห์เดียวกัน — เชื่อมโยงบริบทได้ แต่อย่าแย่งจุดเน้นหลัก): ${idx + 1}. ${s}`
    )
    .join('\n');

  const tqfClosText = tqf.aimsAndObjectives.clos
    .map((c) => `- ${c.code}: ${c.description}${c.ploMapping ? ` (PLO: ${c.ploMapping})` : ''}`)
    .join('\n');

  const tqfAssessmentText = (tqf.teachingAndAssessmentPlan.assessmentPlan || [])
    .map(
      (a) =>
        `- ${a.assessmentMethod || 'การประเมินผล'}: สัดส่วน ${a.percentageText || (a.percentage !== null ? `${a.percentage}%` : 'ไม่ระบุ')} (สัปดาห์ ${a.assessmentWeek || '-'}, ผลการเรียนรู้: ${a.learningOutcome || '-'})`
    )
    .join('\n');

  const tqfObjectivesText = (tqf.aimsAndObjectives.courseAims || [])
    .map((obj, idx) => `${idx + 1}. ${obj}`)
    .join('\n');

  const tqfDomainsText = (tqf.learningOutcomesDevelopment?.domains || [])
    .map(
      (d) =>
        `- ${d.domainName}: ${(d.outcomes || []).slice(0, 3).join(' | ') || 'ไม่ระบุ'} (การสอน: ${(d.teachingMethods || []).join(', ') || '-'} / ประเมินผล: ${(d.assessmentMethods || []).join(', ') || '-'})`
    )
    .join('\n');

  const syllabusLosText = syllabus.learningOutcomes
    .map((lo) => `- ${lo.code}: ${lo.description}${lo.ploMapping ? ` (PLO: ${lo.ploMapping})` : ''}`)
    .join('\n');

  const tqfWeekTopic = (config.tqfMatchedTopic || selectedTqfWeek?.topic || '').trim();
  const scheduleWeekTopic = (selectedSylWeek?.topics || config.mainTopic || '').trim();
  const topicsDiffer =
    Boolean(tqfWeekTopic && scheduleWeekTopic) &&
    tqfWeekTopic.toLowerCase().replace(/\s+/g, '') !== scheduleWeekTopic.toLowerCase().replace(/\s+/g, '');

  const mismatchGuidance = topicsDiffer
    ? config.integrateTqfMismatch !== false
      ? `**พบความแตกต่างระหว่าง มคอ.3 และ Course Schedule ในสัปดาห์นี้**
  - หัวข้อใน Course Schedule (แกนหลัก): ${scheduleWeekTopic}
  - หัวข้อใน มคอ.3 ที่ตรงสัปดาห์: ${tqfWeekTopic}
  - แนวทางที่ผู้ใช้เลือก: **บูรณาการโดยใช้หัวข้อจาก Course Schedule เป็นแกนหลัก และดึงหัวข้อที่เกี่ยวข้องพร้อม CLO จาก มคอ.3 มาผนวกเข้าด้วยกันอย่างกลมกลืน**`
      : `**พบความแตกต่างระหว่าง มคอ.3 และ Course Schedule ในสัปดาห์นี้**
  - หัวข้อใน Course Schedule: ${scheduleWeekTopic}
  - หัวข้อใน มคอ.3: ${tqfWeekTopic}
  - แนวทางที่ผู้ใช้เลือก: ยึดหัวข้อจาก Course Schedule เป็นหลักโดยอ้างอิง CLO ที่สอดคล้องจาก มคอ.3`
    : `หัวข้อใน มคอ.3 และ Course Schedule สอดคล้องกัน (${scheduleWeekTopic || tqfWeekTopic || config.mainTopic})`;

  const targetPages = Math.max(20, Math.min(60, Number(config.targetPages) || 20));
  const minWords = Math.max(7500, Math.round(targetPages * 375));
  const maxWords = Math.max(9500, Math.round(targetPages * 460));

  const requiredRefs = [
    ...tqf.learningResources.requiredTextbooks,
    ...tqf.learningResources.importantDocuments,
    ...tqf.learningResources.recommendedResources,
    ...syllabus.materialsAndResources.requiredTextbooks,
    ...syllabus.materialsAndResources.recommendedReadings,
  ].filter(Boolean);

  const obeWeekSection = config.obeWeekAnalysis
    ? `
# ผลการวิเคราะห์ OBE ประจำสัปดาห์นี้ (จากขั้นตอนที่ 1 — ใช้รหัส CLO / LO / SLO และวิธีการประเมินนี้เป็นแกนหลักใน Constructive Alignment)
- CLO ประจำสัปดาห์ (${config.obeWeekAnalysis.cloCount} ข้อ):
${config.obeWeekAnalysis.cloItems.map((item, idx) => `  ${idx + 1}. ${item}`).join('\n') || '  - อ้างอิงจาก CLO หลักด้านบน'}
- LO ย่อยประจำสัปดาห์ (${config.obeWeekAnalysis.loCount} ข้อ):
${config.obeWeekAnalysis.loItems.map((item, idx) => `  ${idx + 1}. ${item}`).join('\n') || '  - อ้างอิงจากหมวด 2 และหมวด 4'}
- SLO ประจำสัปดาห์ตาม Bloom's Taxonomy (${config.obeWeekAnalysis.sloCount} ข้อ):
${config.obeWeekAnalysis.sloItems.map((item, idx) => `  ${idx + 1}. ${item}`).join('\n') || '  - สกัดตามหัวข้อย่อยและกิจกรรมในสัปดาห์นี้'}
- วิธีการวัดและประเมินผลในสัปดาห์นี้ (${config.obeWeekAnalysis.assessmentCount} วิธี — Formative & Summative):
${config.obeWeekAnalysis.assessmentItems.map((item, idx) => `  ${idx + 1}. ${item}`).join('\n') || '  - สอดคล้องกับแผนการประเมินใน มคอ.3'}`
    : '';

  return `# ข้อมูลนำเข้าเฉพาะสัปดาห์ที่เลือก (มคอ.3 + Course Schedule)
- รหัสและชื่อรายวิชา: ${config.courseLabel}
- หน่วยกิต: ${tqf.generalInfo.credits || syllabus.courseInfo.credits || 'ไม่ระบุ'}
- ระดับการศึกษา/ชั้นปี/หลักสูตร: ${tqf.generalInfo.curriculumAndType || tqf.generalInfo.semesterAndYear || syllabus.courseInfo.semester || 'ไม่ระบุ'}
- สัปดาห์ที่เลือก (สร้างเฉพาะสัปดาห์นี้เท่านั้น): ${config.weekLabel}${selectedSylWeek?.dateRange ? ` (${selectedSylWeek.dateRange})` : ''}
- หัวข้อหลักจาก Course Schedule: ${scheduleWeekTopic || config.mainTopic}
- หัวข้อจาก มคอ.3 ประจำสัปดาห์: ${tqfWeekTopic || 'ไม่ระบุ'}
- การจัดการความสอดคล้องของหัวข้อ: ${mismatchGuidance}
- **หัวข้อย่อยเป้าหมายที่ต้องจัดทำเอกสารประกอบการสอน (≥ ${targetPages} หน้า A4 สำหรับสอน ≥ 90 นาที)**: "${targetSubtopic}" (หัวข้อย่อยที่ ${config.activeSubtopicIndex + 1} จาก ${Math.max(1, config.subtopics.length)} หัวข้อย่อยในสัปดาห์นี้)
- รายการหัวข้อย่อยทั้งหมดในสัปดาห์นี้:
${siblingSubtopics || `-> [หัวข้อย่อยเป้าหมายหลัก] 1. ${targetSubtopic}`}
- ภาษาที่ใช้สื่อสาร: ${config.communicationLanguage}
- กลุ่มผู้เรียนเป้าหมาย: ${config.learnerAudience}
- ภาษาและระดับภาษาที่ใช้กับกลุ่มเป้าหมาย (บังคับปรับสำนวน ตัวอย่าง และความยากง่ายของศัพท์ให้ตรงตามที่ระบุ): ${config.targetAudienceLanguage?.trim() || `${config.communicationLanguage} เหมาะกับ ${config.learnerAudience}`}
- ระดับเนื้อหาตาม Bloom's Taxonomy ที่ผู้สอนกำหนดให้เน้น: ${Array.isArray(config.bloomTaxonomyLevels) && config.bloomTaxonomyLevels.length > 0 ? config.bloomTaxonomyLevels.join(' → ') : 'Understand (เข้าใจ) → Apply (ประยุกต์ใช้) → Analyze (วิเคราะห์)'} (ต้องออกแบบคำอธิบาย กรณีศึกษา กิจกรรม Workshop และแบบฝึกหัดท้ายบทให้สอดคล้องและไต่ระดับตาม Bloom's Taxonomy ที่เลือกข้างต้นอย่างชัดเจน)
- เป้าหมายความยาว: **ไม่น้อยกว่า ${targetPages} หน้า A4** (ฟอนต์ Kanit หัวข้อหลักตัวหนา 14 pt · หัวข้อย่อยตัวหนา 12 pt · ตัวอ่าน 12 pt หรือประมาณ ${minWords.toLocaleString()}–${maxWords.toLocaleString()} คำ) พร้อมแผนการสอนไม่น้อยกว่า 90 นาที ภาพประกอบ 4–6 ภาพ เครื่องมือวัดและประเมินผลแบบ OBE สอดคล้องกับ SLO ทุกข้อ และบรรณานุกรม APA 7th Edition อย่างน้อย 10 แหล่ง
- **เกณฑ์ความทันสมัยของข้อมูล (บังคับ):** ข้อมูล สถิติ ตัวอย่าง กรณีศึกษา และแหล่งอ้างอิงทั้งหมดในเอกสารประกอบการสอน **ต้องมีอายุไม่เกิน 10 ปีนับจากปีปัจจุบัน คือช่วงปี ${getStage5RecencyWindow().rangeLabel} เท่านั้น** (ยกเว้นทฤษฎีคลาสสิกหรือตัวบทกฎหมายหลักที่ยังบังคับใช้ ซึ่งต้องเชื่อมโยงกับบริบท/งานวิจัยล่าสุดในช่วง ${getStage5RecencyWindow().rangeLabel})
- คำแนะนำเพิ่มเติมจากผู้สอน: ${config.additionalNotes || 'ไม่มี'}
- เอกสารอ้างอิงหลักที่แนบ: ${config.referenceSummary}

# ข้อมูล CLO, LO และ SLO จาก มคอ.3 และ Course Schedule
- คำอธิบายรายวิชา (ไทย): ${tqf.aimsAndObjectives.courseDescriptionTh || syllabus.courseDescription || 'ไม่ระบุ'}
- คำอธิบายรายวิชา (อังกฤษ): ${tqf.aimsAndObjectives.courseDescriptionEn || 'ไม่ระบุ'}
- จุดมุ่งหมาย/วัตถุประสงค์รายวิชา (หมวด 2 - LO ภาพรวม):
${tqfObjectivesText || '- ไม่ระบุ'}
- กรอบผลการเรียนรู้ 5 ด้าน (หมวด 4 - LO ภาพรวม):
${tqfDomainsText || '- ไม่ระบุ'}
- CLO จาก มคอ.3:
${tqfClosText || '- ไม่ระบุ'}
- สัดส่วนคะแนนและวิธีการประเมินผล (หมวด 5 มคอ.3):
${tqfAssessmentText || '- ไม่ระบุ'}
- Learning Outcomes / SLO ประจำสัปดาห์ที่เลือก:
${config.closAndIndicators || selectedTqfWeek?.learningOutcomes || 'อ้างอิงจาก CLO ด้านบน'}
- Learning Outcomes จาก Course Schedule:
${syllabusLosText || '- ไม่ระบุ'}
- กิจกรรม/งานจาก Course Schedule & มคอ.3 ในสัปดาห์ที่เลือก: ${selectedSylWeek?.activitiesOrAssignments || selectedTqfWeek?.activitiesAndMedia || 'ไม่ระบุ'}
- เอกสารอ่านประกอบในสัปดาห์ที่เลือก: ${selectedSylWeek?.readings || 'ไม่ระบุ'}
- ตำราหลักและเอกสารอ้างอิงจาก มคอ.3 / Course Schedule (ใช้เป็นหมวดที่ 1 ในบรรณานุกรม APA 7th):
${requiredRefs.length > 0 ? requiredRefs.map((r, i) => `${i + 1}. ${r}`).join('\n') : '- ไม่ระบุ'}${obeWeekSection}`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapThaiLabel(text: string, maxChars: number, maxLines: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [''];
  const lines: string[] = [];
  let cursor = 0;
  while (cursor < clean.length && lines.length < maxLines) {
    const remaining = clean.slice(cursor);
    if (remaining.length <= maxChars) {
      lines.push(remaining);
      break;
    }
    let splitAt = remaining.lastIndexOf(' ', maxChars);
    if (splitAt < Math.floor(maxChars * 0.55)) {
      splitAt = maxChars;
    }
    lines.push(remaining.slice(0, splitAt).trim());
    cursor += splitAt;
    while (clean[cursor] === ' ') cursor++;
  }
  if (cursor < clean.length && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = last.length > maxChars - 1 ? `${last.slice(0, maxChars - 1)}…` : `${last}…`;
  }
  return lines;
}

function buildFallbackAcademicSvg(
  figureId: string,
  title: string,
  caption: string,
  subtopicTitle: string,
  layout?: Stage5InfographicLayout
): string {
  const cleanTitle = normalizeThaiDigitsToArabic(title || subtopicTitle || 'โครงสร้างแนวคิดสำคัญ')
    .replace(/^ภาพ(?:ประกอบ)?ที่\s*\d+(?:\.\d+)?\s*[:：\-–—]?\s*/i, '')
    .trim();
  const cleanCenter = normalizeThaiDigitsToArabic(subtopicTitle || cleanTitle).slice(0, 32);
  const figSeed = Math.max(0, Number.parseInt(String(figureId || '1').replace(/\D/g, ''), 10) || 1);
  const chosenLayout = layout || pickDiverseStage5Layout(cleanTitle, caption, figSeed);

  const cards =
    chosenLayout === 'compare-dual'
      ? [
          {
            header: '1. กรอบข้อบังคับและมาตรฐานพื้นฐาน',
            subHeading: 'Core Standards & Compliance',
            bullets: ['ข้อกำหนดและระเบียบที่ต้องปฏิบัติตาม', 'กลไกตรวจสอบและควบคุมความเสี่ยง', 'ความรับผิดชอบตามเกณฑ์มาตรฐาน'],
            connectorLabel: 'เปรียบเทียบมิติ',
            arrowDirection: 'in' as const,
          },
          {
            header: '2. แนวปฏิบัติเชิงรุกและการยกระดับ',
            subHeading: 'Proactive & Value Creation',
            bullets: ['การประยุกต์มาตรฐานสากลและนวัตกรรม', 'การเพิ่มประสิทธิภาพและลดต้นทุนแฝง', 'การสร้างความเชื่อมั่นอย่างยั่งยืน'],
            connectorLabel: 'เชื่อมโยงคุณค่า',
            arrowDirection: 'out' as const,
          },
        ]
      : chosenLayout === 'pillars-3'
        ? [
            {
              header: '1. หลักการและทฤษฎีพื้นฐาน',
              subHeading: 'Core Principles',
              bullets: ['นิยามและขอบเขตสำคัญ', 'หลักเกณฑ์และข้อกำหนดพื้นฐาน', 'โครงสร้างองค์ประกอบหลัก'],
              connectorLabel: 'รากฐานหลัก',
              arrowDirection: 'in' as const,
            },
            {
              header: '2. มาตรฐานและการยกระดับ',
              subHeading: 'Standards & Quality',
              bullets: ['ระบบบริหารคุณภาพสากล', 'เกณฑ์การตรวจสอบและกำกับ', 'แนวทางการพัฒนาอย่างยั่งยืน'],
              connectorLabel: 'ยกระดับคุณภาพ',
              arrowDirection: 'in' as const,
            },
            {
              header: '3. แนวปฏิบัติและผลลัพธ์จริง',
              subHeading: 'Practical Impact',
              bullets: ['กระบวนการทำงานเชิงระบบ', 'จุดควบคุมความเสี่ยงสำคัญ', 'สร้างความเชื่อมั่นในระยะยาว'],
              connectorLabel: 'ขับเคลื่อนผลลัพธ์',
              arrowDirection: 'out' as const,
            },
          ]
        : [
            {
              header: '1. ทฤษฎีและหลักการพื้นฐาน',
              subHeading: 'Core Principles',
              bullets: ['นิยามและขอบเขตสำคัญ', 'หลักเกณฑ์และข้อกำหนดพื้นฐาน', 'โครงสร้างองค์ประกอบหลัก'],
              connectorLabel: 'รากฐานหลัก',
              arrowDirection: 'in' as const,
            },
            {
              header: '2. มาตรฐานและการยกระดับ',
              subHeading: 'Standards & Quality',
              bullets: ['ระบบบริหารคุณภาพสากล', 'เกณฑ์การตรวจสอบและกำกับ', 'แนวทางการพัฒนาอย่างยั่งยืน'],
              connectorLabel: 'ยกระดับคุณภาพ',
              arrowDirection: 'in' as const,
            },
            {
              header: '3. แนวปฏิบัติและการประยุกต์',
              subHeading: 'Best Practices',
              bullets: ['กระบวนการทำงานเชิงระบบ', 'จุดควบคุมความเสี่ยงสำคัญ', 'ความโปร่งใสและธรรมาภิบาล'],
              connectorLabel: 'สร้างมาตรฐาน',
              arrowDirection: 'in' as const,
            },
            {
              header: '4. ผลลัพธ์และคุณค่าเชิงกลยุทธ์',
              subHeading: 'Strategic Impact',
              bullets: ['ลดความเสี่ยงและข้อผิดพลาด', 'เพิ่มประสิทธิภาพการดำเนินงาน', 'สร้างความเชื่อมั่นในระยะยาว'],
              connectorLabel: 'ส่งผลต่อ',
              arrowDirection: 'out' as const,
            },
          ];

  return renderStage5InfographicSvg({
    layout: chosenLayout,
    title: cleanTitle,
    subtitle: 'Conceptual Framework & Key Relationships',
    center: {
      title: cleanCenter,
      subtitle: 'Core Framework',
      badge: 'ประสิทธิภาพ & มาตรฐาน',
      icon: chosenLayout === 'compare-dual' ? 'scale' : chosenLayout === 'process-flow' ? 'workflow' : 'network-cube',
    },
    cards,
    footerSummary: 'บูรณาการหลักการ มาตรฐาน และแนวปฏิบัติจริงเพื่อยกระดับผลลัพธ์อย่างยั่งยืน',
  });
}

function sanitizeSvgMarkup(raw: string): string | null {
  let cleaned = raw
    .replace(/^```(?:svg|xml|html)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const startIdx = cleaned.search(/<svg[\s>]/i);
  const endIdx = cleaned.toLowerCase().lastIndexOf('</svg>');
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return null;
  }

  cleaned = cleaned.slice(startIdx, endIdx + 6);
  cleaned = cleaned
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*(?:"https?:[^"]*"|'https?:[^']*')/gi, '')
    .replace(/javascript:/gi, '');

  if (!/xmlns=/i.test(cleaned)) {
    cleaned = cleaned.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/viewBox=/i.test(cleaned)) {
    cleaned = cleaned.replace(/<svg/i, '<svg viewBox="0 0 800 440"');
  }
  return cleaned;
}

interface ParsedFigurePlaceholder {
  figureId: string;
  title: string;
  caption: string;
  cc0Keywords: string;
  cc0Source: string;
  aiImagePrompt: string;
}

/**
 * Supports BOTH:
 * 1) New Prompt format:
 *    > **[ตำแหน่งวางภาพที่ X.X: ชื่อภาพ]**
 *    > *คำบรรยายใต้ภาพ:* ...
 *    > *คำค้นหาภาพ CC0 (Wikimedia Commons / Rawpixel / PxHere):* `"English Keywords"`
 *    > *Prompt สำหรับสร้างภาพ (AI Image Prompt):* `"Clean modern educational flat vector illustration ..."`
 * 2) Legacy format:
 *    [แทรกภาพที่ X.X: คำอธิบายภาพ | คำค้นหา CC0: "..." | แหล่งแนะนำ: ...]
 */
function extractFigurePlaceholders(markdown: string, chapterNumber: number): ParsedFigurePlaceholder[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const results: ParsedFigurePlaceholder[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const rawTrimmed = lines[i].trim();
    const unquoted = rawTrimmed.replace(/^>\s*/, '').trim();

    // Format 1: > **[ตำแหน่งวางภาพที่ X.X: ชื่อภาพ]** (or without > / **)
    const newFormatMatch = unquoted.match(/^\*{0,2}\[ตำแหน่งวางภาพที่\s*([^\]]+)\]\*{0,2}$/);
    if (newFormatMatch) {
      const inside = newFormatMatch[1].trim();
      const idMatch = inside.match(/^(\d+(?:\.\d+)?)\s*[:：-]?\s*(.*)$/);
      const figureId = idMatch ? idMatch[1] : `${chapterNumber}.${results.length + 1}`;
      const title = (idMatch ? idMatch[2] : inside).trim() || `ภาพประกอบที่ ${figureId}`;

      let caption = '';
      let cc0Keywords = '';
      let aiImagePrompt = '';

      for (let j = i + 1; j < Math.min(lines.length, i + 8); j++) {
        const nextRaw = lines[j].trim();
        if (!nextRaw) break;
        const nextLine = nextRaw.replace(/^>\s*/, '').trim();
        if (/^\*{0,2}\[ตำแหน่งวางภาพที่/.test(nextLine)) break;

        if (/^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ/i.test(nextLine)) {
          caption = nextLine
            .replace(/^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ[^:：]*[:：]\*{0,2}\s*/i, '')
            .replace(/^\*+|\*+$/g, '')
            .trim();
        } else if (/คำค้นหาภาพ\s*CC0|คำค้นหา\s*CC0/i.test(nextLine)) {
          const kwMatch = nextLine.match(/["“`]([^"”`]+)["”`]/);
          cc0Keywords = kwMatch
            ? kwMatch[1].replace(/^["“]|["”]$/g, '').trim()
            : nextLine.replace(/^[^:：]*[:：]\*{0,2}\s*/, '').replace(/[`*"“”]/g, '').trim();
        } else if (/AI\s*Image\s*Prompt|Prompt\s*สำหรับสร้างภาพ/i.test(nextLine)) {
          const prMatch = nextLine.match(/["“`]([^"”`]+)["”`]/);
          aiImagePrompt = prMatch
            ? prMatch[1].replace(/^["“]|["”]$/g, '').trim()
            : nextLine.replace(/^[^:：]*[:：]\*{0,2}\s*/, '').replace(/[`*"“”]/g, '').trim();
        }
      }

      if (!seen.has(figureId)) {
        seen.add(figureId);
        results.push({
          figureId,
          title,
          caption: caption || title,
          cc0Keywords,
          cc0Source: 'Wikimedia Commons / Rawpixel / PxHere',
          aiImagePrompt,
        });
      }
      continue;
    }

    // Format 2 (Legacy fallback): [แทรกภาพที่ X.X: ...]
    const legacyMatch = rawTrimmed.match(/^\[แทรกภาพที่\s*([^\]]+)\]$/);
    if (legacyMatch) {
      const parts = legacyMatch[1].split('|').map((p) => p.trim());
      const firstPart = parts[0] || '';
      const idMatch = firstPart.match(/^(\d+(?:\.\d+)?)\s*[:：-]?\s*(.*)$/);
      const figureId = idMatch ? idMatch[1] : `${chapterNumber}.${results.length + 1}`;
      const title = (idMatch ? idMatch[2] : firstPart).trim() || `แผนภาพประกอบที่ ${figureId}`;

      const searchPart = parts.find((p) => p.includes('คำค้นหา')) || parts[1] || '';
      const kwMatch = searchPart.match(/["“]([^"”]+)["”]/);
      const cc0Keywords = kwMatch
        ? kwMatch[1].trim()
        : searchPart.replace(/^คำค้นหา\s*CC0\s*[:：]?\s*/i, '').trim();

      const sourcePart = parts.find((p) => p.includes('แหล่งแนะนำ')) || parts[2] || '';
      const cc0Source =
        sourcePart.replace(/^แหล่งแนะนำ\s*[:：]?\s*/i, '').trim() || 'Wikimedia Commons / Rawpixel / PxHere';

      let caption = '';
      for (let j = i + 1; j < Math.min(lines.length, i + 4); j++) {
        const nextLine = lines[j].trim();
        if (!nextLine) continue;
        if (/^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ/.test(nextLine)) {
          caption = nextLine
            .replace(/^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ[^:：]*[:：]\*{0,2}\s*/, '')
            .replace(/\*\*/g, '')
            .trim();
        }
        break;
      }

      if (!seen.has(figureId)) {
        seen.add(figureId);
        results.push({
          figureId,
          title,
          caption: caption || title,
          cc0Keywords,
          cc0Source,
          aiImagePrompt: '',
        });
      }
    }
  }

  return results;
}

const INFOGRAPHIC_SPEC_SCHEMA = {
  type: Type.OBJECT,
  required: ['layout', 'title', 'subtitle', 'center', 'cards'],
  properties: {
    layout: {
      type: Type.STRING,
      enum: ['hub-spoke', 'process-flow', 'pillars-3', 'compare-dual', 'cycle-4', 'layered-stack'],
      description:
        'รูปแบบจัดวางอินโฟกราฟิกที่เหมาะกับโครงสร้างเนื้อหาที่สุด: process-flow (ขั้นตอน/กระบวนการ 3-4 ขั้น), pillars-3 (เสาหลัก/มิติสำคัญ 3 ประการ), compare-dual (เปรียบเทียบ 2 ฝั่ง/Gap Analysis), cycle-4 (วงจรต่อเนื่อง 4 ขั้นตอน เช่น PDCA), layered-stack (โครงสร้างลำดับชั้น/สถาปัตยกรรม 3-4 ระดับ), hub-spoke (ความสัมพันธ์ 4 องค์ประกอบรอบแกนกลาง)',
    },
    title: {
      type: Type.STRING,
      description: 'หัวเรื่องหลักภาษาไทยของแผนภาพที่กระชับชัดเจน (ห้ามใส่คำว่า ภาพที่ X.X และห้ามใส่รหัสวิชา)',
    },
    subtitle: {
      type: Type.STRING,
      description: 'ชื่อรองภาษาอังกฤษเชิงวิชาการสั้นๆ 1 บรรทัด (เช่น Supply Chain Process & Key Control Points)',
    },
    center: {
      type: Type.OBJECT,
      required: ['title', 'subtitle', 'badge', 'icon'],
      properties: {
        title: {
          type: Type.STRING,
          description: 'แนวคิดแกนหลัก / เป้าหมายรวม / บทสรุปกลางภาษาไทยสั้นกระชับ (1-2 บรรทัดสั้น)',
        },
        subtitle: {
          type: Type.STRING,
          description: 'คำศัพท์ภาษาอังกฤษสั้นๆ ของแกนหลัก',
        },
        badge: {
          type: Type.STRING,
          description: 'ป้ายจุดเด่นสั้นๆ 2–3 คำ (เช่น ประสิทธิภาพ & ความราบรื่น, ลดความเสี่ยง)',
        },
        icon: {
          type: Type.STRING,
          enum: ['network-cube', 'workflow', 'shield', 'chart', 'globe', 'book', 'scale', 'layers', 'target', 'gears'],
          description: 'ไอคอนเรขาคณิตที่ตรงกับเนื้อหาแผนภาพมากที่สุด',
        },
      },
    },
    cards: {
      type: Type.ARRAY,
      description:
        'รายการการ์ดองค์ประกอบตามรูปแบบที่เลือก: compare-dual = 2 ใบ, pillars-3 = 3 ใบ, process-flow / layered-stack = 3 หรือ 4 ใบ, hub-spoke / cycle-4 = 4 ใบ',
      items: {
        type: Type.OBJECT,
        required: ['header', 'subHeading', 'bullets', 'connectorLabel', 'arrowDirection'],
        properties: {
          header: {
            type: Type.STRING,
            description: 'ชื่อหัวข้อการ์ดภาษาไทยสั้นชัดเจน ไม่เกิน 26 ตัวอักษร เช่น 1. การวิเคราะห์ความเสี่ยง',
          },
          subHeading: {
            type: Type.STRING,
            description: 'หัวข้อย่อยภาษาอังกฤษ (หรือคำสำคัญสั้นๆ) 2–4 คำ',
          },
          bullets: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'ประเด็นย่อย 3 ข้อที่กระชับ อ่านจบใน 1 บรรทัด (ข้อละไม่เกิน 28 ตัวอักษร ห้ามใส่เครื่องหมาย • นำหน้า)',
          },
          connectorLabel: {
            type: Type.STRING,
            description: 'ข้อความสั้นบนลูกศรเชื่อม 2–3 คำ ไม่เกิน 14 ตัวอักษร เช่น ข้อบังคับพื้นฐาน, ยกระดับคุณภาพ, ขั้นถัดไป, ส่งผลต่อ',
          },
          arrowDirection: {
            type: Type.STRING,
            enum: ['in', 'out'],
            description: 'in สำหรับลูกศรชี้เข้าสู่แกนกลาง หรือ out สำหรับลูกศรชี้ออกสู่ผลลัพธ์',
          },
        },
      },
    },
    footerSummary: {
      type: Type.STRING,
      description: 'ข้อความสรุปผลลัพธ์หรือรากฐานสั้นๆ 1 บรรทัด (ใช้ในแถบสรุปด้านล่างของ pillars-3, compare-dual, process-flow)',
    },
  },
};

const INFOGRAPHIC_SPEC_SYSTEM_PROMPT = `คุณคือนักออกแบบอินโฟกราฟิกตำราเรียนระดับมหาวิทยาลัย (Academic Information Designer)
ภารกิจของคุณคือสังเคราะห์เนื้อหาวิชาการให้เป็นโครงสร้าง JSON สำหรับแผนภาพอินโฟกราฟิกสตูดิโอที่สะอาด อ่านง่าย ชัดเจน มีลำดับสายตาเป็นธรรมชาติ และเลือกรูปแบบการจัดวางให้เหมาะกับลักษณะความรู้ของแต่ละภาพ (ห้ามใช้รูปแบบซ้ำซากแบบเดียวทุกภาพ)

รูปแบบทั้ง 6 แบบที่เลือกใช้ได้:
- process-flow: แผนผังลำดับขั้นตอนการทำงานซ้ายไปขวา (3 หรือ 4 การ์ด) + แถบผลลัพธ์ด้านล่าง — เหมาะกับกระบวนการ ขั้นตอน จุดควบคุม Workflow
- pillars-3: แผนภาพ 3 เสาหลักรองรับเป้าหมายด้านบนและมีฐานรองรับด้านล่าง (3 การ์ด) — เหมาะกับเสาหลัก 3 ประการ องค์ประกอบหลัก มิติสำคัญ ESG
- compare-dual: แผนภาพเปรียบเทียบ 2 มิติซ้าย-ขวา + วงกลมเชื่อมกลาง + แถบข้อสรุปด้านล่าง (2 การ์ด) — เหมาะกับการเปรียบเทียบ ข้อแตกต่าง Gap Analysis (As-Is vs To-Be)
- cycle-4: แผนภาพวงจรต่อเนื่อง 4 ขั้นตอนวนตามเข็มนาฬิกา (4 การ์ด) — เหมาะกับวงจร PDCA การบริหารความเสี่ยง การพัฒนาต่อเนื่อง
- layered-stack: แผนภาพลำดับชั้นแนวนอน 3–4 ระดับพร้อมแกนบูรณาการด้านขวา (3 หรือ 4 การ์ด) — เหมาะกับโครงสร้างระดับชั้น ยุทธศาสตร์-ยุทธวิธี-ปฏิบัติการ ลำดับศักดิ์กฎหมาย สถาปัตยกรรมระบบ
- hub-spoke: แผนภาพ 4 การ์ดรอบแกนกลาง (4 การ์ด) — เหมาะกับโครงสร้างความสัมพันธ์ ระบบนิเวศ การกำกับดูแลรอบแกนหลัก

กติกาบังคับ:
1. ใช้ตัวเลขอารบิกทั้งหมด (0-9) ห้ามใช้เลขไทย
2. ห้ามใส่คำว่า "ภาพที่ X.X", "คำอธิบายภาพ", "คำบรรยายภาพ", หรือ "ชื่อวิชา/รหัสวิชา" ลงใน title หรือเนื้อหาการ์ด
3. จำนวนการ์ดใน cards ต้องตรงกับรูปแบบที่เลือก (compare-dual = 2 ใบ, pillars-3 = 3 ใบ, process-flow/layered-stack = 3–4 ใบ, cycle-4/hub-spoke = 4 ใบ)
4. ทุกการ์ดต้องมีหัวข้อ (header) สั้นกระชับไม่เกิน 26 ตัวอักษร, หัวข้อย่อยสั้นๆ (subHeading), ประเด็นย่อย 3 ข้อ (bullets) ข้อละไม่เกิน 28 ตัวอักษร, และป้ายเชื่อมสั้นๆ (connectorLabel) ไม่เกิน 14 ตัวอักษร
5. ปฏิบัติตามรูปแบบที่ระบบแนะนำ (preferredLayout) และหลีกเลี่ยงรูปแบบที่ระบุว่าห้ามซ้ำ (avoidLayouts) เพื่อไม่ให้ภาพในบทเดียวกันดูซ้ำกัน`;

export async function generateSingleIllustration(params: {
  figureId: string;
  title: string;
  caption: string;
  cc0Keywords?: string;
  cc0Source?: string;
  aiImagePrompt?: string;
  courseLabel: string;
  weekLabel: string;
  subtopicTitle: string;
  chapterTitle: string;
  preferredLayout?: Stage5InfographicLayout;
  avoidLayouts?: string[];
  figureIndex?: number;
  onStage?: (stage: string) => void;
}): Promise<TextbookIllustration> {
  const ai = getAiClient();
  const cleanTitle = normalizeThaiDigitsToArabic(params.title || params.subtopicTitle)
    .replace(/^ภาพ(?:ประกอบ)?ที่\s*\d+(?:\.\d+)?\s*[:：\-–—]?\s*/i, '')
    .trim();

  const avoidList = (params.avoidLayouts || []).filter(Boolean);
  const recommendedLayout =
    params.preferredLayout ||
    pickDiverseStage5Layout(cleanTitle, params.caption || '', params.figureIndex ?? 0, avoidList);

  const layoutCardRule: Record<Stage5InfographicLayout, string> = {
    'compare-dual': '2 การ์ด (ฝั่งซ้าย vs ฝั่งขวา) + footerSummary สรุปการบูรณาการ',
    'pillars-3': '3 การ์ด (3 เสาหลัก) + center เป็นเป้าหมายรวมด้านบน + footerSummary เป็นฐานรากด้านล่าง',
    'process-flow': '4 การ์ด (ลำดับขั้นตอนที่ 1 ถึง 4 ซ้ายไปขวา) + center/footerSummary เป็นผลลัพธ์กระบวนการด้านล่าง',
    'cycle-4': '4 การ์ดเรียงตามเข็มนาฬิกา (ขั้น 1 -> 2 -> 3 -> 4 -> วนกลับขั้น 1) + center เป็นแกนวงจรกลาง',
    'layered-stack': '4 การ์ดเรียงลำดับชั้นจากบนลงล่าง (ระดับ 01 ถึง 04) + center เป็นแกนบูรณาการด้านขวา',
    'hub-spoke': '4 การ์ดรอบแกนกลาง (การ์ด 1-3 ชี้เข้า in, การ์ด 4 ชี้ออก out เป็นผลลัพธ์)',
  };

  const prompt = `จงออกแบบเนื้อหาอินโฟกราฟิกวิชาการแบบสะอาดและอ่านง่ายสำหรับตำราเรียนเรื่องนี้:
- หัวข้อย่อยประจำบทเรียน: ${params.subtopicTitle}
- ส่วน/บท: ${params.chapterTitle}
- ชื่อแผนภาพที่ต้องการ: ${cleanTitle}
- บริบทเนื้อหาที่ต้องสื่อสารในแผนภาพ: ${params.caption || cleanTitle}
- คำสำคัญเสริม: ${params.cc0Keywords || '-'}
- รูปแบบจัดวางที่แนะนำสำหรับภาพนี้ (preferredLayout): ${recommendedLayout} (${layoutCardRule[recommendedLayout]})
${avoidList.length > 0 ? `- รูปแบบที่ถูกใช้ไปแล้วในภาพข้างเคียง (ห้ามเลือกซ้ำ): ${avoidList.join(', ')}` : ''}

ข้อกำหนด:
- เลือก layout เป็น "${recommendedLayout}" (หรือรูปแบบอื่นที่เหมาะกับเนื้อหามากกว่าแต่ต้องไม่อยู่ในรายการห้ามซ้ำ)
- ใช้ตัวเลขอารบิกทั้งหมด (0-9)
- เนื้อหาในการ์ดทุกใบต้องเฉพาะเจาะจงตรงกับหัวข้อ "${cleanTitle}" จริงๆ (ห้ามเขียนข้อความทั่วไปลอยๆ)
- ข้อความในแต่ละจุดต้องกระชับ อ่านง่าย สื่อสารได้ทันที และไม่ซ้ำซ้อนกัน
- ห้ามใส่ "ภาพที่ ${params.figureId}" หรือคำอธิบายภาพในฟิลด์ใดๆ`;

  try {
    const result = await runGeminiCall(ai, prompt, {
      asJson: true,
      responseSchema: INFOGRAPHIC_SPEC_SCHEMA,
      systemInstruction: INFOGRAPHIC_SPEC_SYSTEM_PROMPT,
      stageLabel: `กำลังออกแบบอินโฟกราฟิกวิชาการ ภาพที่ ${params.figureId}...`,
      onStage: params.onStage,
    });

    let rawJson = normalizeThaiDigitsToArabic(result.text || '').trim();
    if (rawJson.startsWith('```')) {
      rawJson = rawJson.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    }

    const parsed = JSON.parse(rawJson) as Partial<Stage5InfographicSpec>;
    const validIcons = new Set<Stage5InfographicIcon>([
      'network-cube',
      'workflow',
      'shield',
      'chart',
      'globe',
      'book',
      'scale',
      'layers',
      'target',
      'gears',
    ]);
    const validLayouts = new Set<Stage5InfographicLayout>(ALL_STAGE5_INFOGRAPHIC_LAYOUTS);
    const avoidSet = new Set(avoidList.map((s) => s.toLowerCase()));

    let chosenLayout: Stage5InfographicLayout =
      parsed.layout && validLayouts.has(parsed.layout) && !avoidSet.has(parsed.layout)
        ? parsed.layout
        : recommendedLayout;

    // Ensure card count stays harmonious if model returned fewer/more cards for a mismatched layout
    const parsedCards = Array.isArray(parsed.cards) ? parsed.cards.filter((c) => c && c.header) : [];
    if (chosenLayout === 'compare-dual' && parsedCards.length >= 4) {
      chosenLayout = avoidSet.has('process-flow') ? 'layered-stack' : 'process-flow';
    } else if (parsedCards.length === 2 && chosenLayout !== 'compare-dual' && !avoidSet.has('compare-dual')) {
      chosenLayout = 'compare-dual';
    }

    const chosenIcon =
      parsed.center?.icon && validIcons.has(parsed.center.icon) ? parsed.center.icon : 'network-cube';

    const svgMarkup = renderStage5InfographicSvg({
      layout: chosenLayout,
      title: parsed.title?.trim() || cleanTitle,
      subtitle: parsed.subtitle?.trim() || '',
      center: {
        title: parsed.center?.title?.trim() || cleanTitle,
        subtitle: parsed.center?.subtitle?.trim() || '',
        badge: parsed.center?.badge?.trim() || '',
        icon: chosenIcon,
      },
      cards: parsedCards,
      footerSummary: parsed.footerSummary?.trim() || '',
    });

    return {
      figureId: params.figureId,
      title: cleanTitle,
      caption: '',
      cc0Keywords: params.cc0Keywords || '',
      cc0Source: params.cc0Source || 'Wikimedia Commons / Rawpixel / PxHere',
      aiImagePrompt: params.aiImagePrompt || '',
      svgMarkup,
    };
  } catch {
    return {
      figureId: params.figureId,
      title: cleanTitle,
      caption: '',
      cc0Keywords: params.cc0Keywords || '',
      cc0Source: params.cc0Source || 'Wikimedia Commons / Rawpixel / PxHere',
      aiImagePrompt: params.aiImagePrompt || '',
      svgMarkup: buildFallbackAcademicSvg(
        params.figureId,
        cleanTitle,
        params.caption || '',
        params.subtopicTitle,
        recommendedLayout
      ),
    };
  }
}

export async function generateWeeklyObeAnalysis(
  tqf: TqfExtractedData,
  syllabus: SyllabusExtractedData,
  onStage?: (stage: string) => void
): Promise<CourseObeAnalysisData> {
  const ai = getAiClient();

  const weeksSource =
    syllabus.weeklySchedule.length > 0
      ? syllabus.weeklySchedule.map((w, idx) => {
          const matchedTqf = resolveMatchedTqfWeek(tqf, w.week || `สัปดาห์ที่ ${idx + 1}`, idx);
          const syllabusLos = Array.from(
            new Set([
              ...(Array.isArray(w.loDetails) ? w.loDetails.map((d) => d.text).filter(Boolean) : []),
              ...(Array.isArray(w.cloLoSloReport?.topicLos) ? w.cloLoSloReport.topicLos.filter(Boolean) : []),
              ...(Array.isArray(w.subtopicEntries)
                ? w.subtopicEntries.flatMap((e) => e.los || []).filter(Boolean)
                : []),
              ...(Array.isArray(w.learningOutcomes)
                ? w.learningOutcomes.filter((x) => !/^CLO\s*\d+/i.test(x.trim()))
                : []),
            ])
          );
          const syllabusSlos = Array.from(
            new Set([
              ...(Array.isArray(w.subtopicEntries)
                ? w.subtopicEntries.flatMap((e) => e.slos || []).filter(Boolean)
                : []),
              ...(Array.isArray(w.cloLoSloReport?.sloTable)
                ? w.cloLoSloReport.sloTable.map((row) => row.slo).filter(Boolean)
                : []),
            ])
          );
          const syllabusCloRefs = Array.from(
            new Set([
              ...(Array.isArray(w.subtopicEntries)
                ? w.subtopicEntries.flatMap((e) => e.clos || []).filter(Boolean)
                : []),
              ...(Array.isArray(w.loDetails)
                ? w.loDetails.flatMap((d) => d.alignedClos || []).filter(Boolean)
                : []),
              ...(Array.isArray(w.learningOutcomes)
                ? w.learningOutcomes.filter((x) => /^CLO\s*\d+/i.test(x.trim()))
                : []),
            ])
          );
          return {
            weekIndex: idx,
            weekLabel: w.week || `สัปดาห์ที่ ${idx + 1}`,
            dateRange: w.dateRange || '',
            scheduleTopic: w.topics || '',
            subtopics: Array.isArray(w.subtopics) ? w.subtopics.filter(Boolean) : [],
            scheduleActivities: w.activitiesOrAssignments || '',
            scheduleClos: syllabusCloRefs,
            syllabusLos,
            syllabusSlos,
            tqfTopic: matchedTqf?.topic || '',
            tqfActivities: matchedTqf?.activitiesAndMedia || '',
            tqfClos: Array.isArray(matchedTqf?.learningOutcomes) ? matchedTqf.learningOutcomes.filter(Boolean) : [],
          };
        })
      : tqf.teachingAndAssessmentPlan.weeklyPlan.map((w, idx) => ({
          weekIndex: idx,
          weekLabel: w.week || `สัปดาห์ที่ ${idx + 1}`,
          dateRange: '',
          scheduleTopic: w.topic || '',
          subtopics: w.topic ? [w.topic] : [],
          scheduleActivities: w.activitiesAndMedia || '',
          scheduleClos: Array.isArray(w.learningOutcomes) ? w.learningOutcomes.filter(Boolean) : [],
          syllabusLos: [] as string[],
          syllabusSlos: [] as string[],
          tqfTopic: w.topic || '',
          tqfActivities: w.activitiesAndMedia || '',
          tqfClos: Array.isArray(w.learningOutcomes) ? w.learningOutcomes.filter(Boolean) : [],
        }));

  const exactTqfClos = (tqf.aimsAndObjectives.clos || []).filter(
    (c) => Boolean((c.code || '').trim() || (c.description || '').trim())
  );
  const closList = exactTqfClos
    .map((c) => `- ${c.code}: ${c.description}${c.ploMapping ? ` (PLO: ${c.ploMapping})` : ''}`)
    .join('\n');
  const courseAimsList = (tqf.aimsAndObjectives.courseAims || [])
    .map((a, idx) => `${idx + 1}. ${a}`)
    .join('\n');
  const domainsList = (tqf.learningOutcomesDevelopment?.domains || [])
    .map(
      (d) =>
        `- ${d.domainName}: ${(d.outcomes || []).join(' | ') || '-'} [การสอน: ${(d.teachingMethods || []).join(', ') || '-'} | ประเมินผล: ${(d.assessmentMethods || []).join(', ') || '-'}]`
    )
    .join('\n');
  const assessmentPlanText = (tqf.teachingAndAssessmentPlan.assessmentPlan || [])
    .map(
      (a) =>
        `- ${a.assessmentMethod || 'การประเมินผล'} | สัดส่วน: ${a.percentageText || (a.percentage !== null ? `${a.percentage}%` : '-')} | สัปดาห์ประเมิน: ${a.assessmentWeek || '-'} | ผลการเรียนรู้: ${a.learningOutcome || '-'}`
    )
    .join('\n');
  const syllabusGradingText = (syllabus.gradingAndEvaluation?.components || [])
    .map(
      (g) =>
        `- ${g.item}: ${g.percentageText || (g.percentage !== null ? `${g.percentage}%` : '-')} (${g.dueDateOrWeek || '-'}) ${g.description || ''}`
    )
    .join('\n');

  const weeklyInputText = weeksSource
    .map(
      (w) =>
        `[index=${w.weekIndex}] ${w.weekLabel}${w.dateRange ? ` (${w.dateRange})` : ''}
  - หัวข้อ Course Syllabus: ${w.scheduleTopic || '-'}
  - หัวข้อย่อย Course Syllabus: ${w.subtopics.length > 0 ? w.subtopics.join(' ; ') : '-'}
  - LO ประจำสัปดาห์จาก Course Syllabus: ${w.syllabusLos.length > 0 ? w.syllabusLos.join(' | ') : '(ให้สกัด LO ประจำสัปดาห์ให้แคบกว่า CLO จากหัวข้อ Course Syllabus)'}
  - SLO ประจำสัปดาห์จาก Course Syllabus: ${w.syllabusSlos.length > 0 ? w.syllabusSlos.join(' | ') : '(ให้สกัด SLO ระดับหัวข้อย่อยตาม Bloom Taxonomy จากหัวข้อย่อยใน Course Syllabus)'}
  - กิจกรรม Course Syllabus: ${w.scheduleActivities || '-'}
  - หัวข้อ มคอ.3: ${w.tqfTopic || '-'}
  - กิจกรรม มคอ.3: ${w.tqfActivities || '-'}
  - CLO ที่เชื่อมโยงใน มคอ.3/Syllabus: ${Array.from(new Set([...w.scheduleClos, ...w.tqfClos])).join(', ') || '-'}`
    )
    .join('\n');

  const prompt = `# ข้อมูลรายวิชาจาก มคอ.3 และ Course Syllabus
- รหัสวิชา: ${tqf.generalInfo.courseCode || syllabus.courseInfo.courseCode || '-'}
- ชื่อวิชา (ไทย): ${tqf.generalInfo.courseTitleTh || syllabus.courseInfo.courseTitleTh || '-'}
- ชื่อวิชา (อังกฤษ): ${tqf.generalInfo.courseTitleEn || syllabus.courseInfo.courseTitleEn || '-'}
- หน่วยกิต: ${tqf.generalInfo.credits || syllabus.courseInfo.credits || '-'}
- หลักสูตร/ชั้นปี/ภาคการศึกษา: ${tqf.generalInfo.curriculumAndType || tqf.generalInfo.semesterAndYear || syllabus.courseInfo.semester || '-'}

## CLO หลักจาก มคอ.3 (มีจำนวนจริงทั้งหมด ${exactTqfClos.length} ข้อ — ห้ามเพิ่มหรือลดจำนวนข้อเอง!)
${closList || '- ไม่ระบุ'}

## จุดมุ่งหมายรายวิชา (หมวด 2 มคอ.3)
${courseAimsList || '- ไม่ระบุ'}

## กรอบผลการเรียนรู้ 5 ด้าน (หมวด 4 มคอ.3)
${domainsList || '- ไม่ระบุ'}

## แผนการประเมินผล (หมวด 5 มคอ.3)
${assessmentPlanText || '- ไม่ระบุ'}

## สัดส่วนคะแนนจาก Course Schedule
${syllabusGradingText || '- ไม่ระบุ'}

## รายละเอียดแผนรายสัปดาห์ทั้งหมด (${weeksSource.length} สัปดาห์)
${weeklyInputText}

# ภารกิจขั้นตอนที่ 1: วิเคราะห์ไฟล์และแยกแยะ CLO, LO, SLO และวิธีการประเมินผลรายข้อแบบ OBE อย่างถูกต้อง
1. ใช้ **ตัวเลขอารบิกทั้งหมด (0–9)** ห้ามใช้เลขไทย ห้ามแต่งตัวบทกฎหมายหรือข้อมูลนอกเหนือเอกสารที่ให้มา
2. สรุปข้อมูลรายวิชาเบื้องต้น และ **สรุป CLO หลักของรายวิชาทั้งหมดให้ตรงตามจำนวนข้อจริงใน มคอ.3 (${exactTqfClos.length} ข้อ) เป๊ะๆ** ห้ามเพิ่มหรือลดจำนวนข้อ CLO เอง
3. วิเคราะห์และสร้าง \`weeklyRows\` ให้ครบทุกสัปดาห์ทั้ง **${weeksSource.length} สัปดาห์** (index 0 ถึง ${Math.max(0, weeksSource.length - 1)}) โดยแยกแยะระดับขอบเขตของ **CLO > LO > SLO** อย่างเคร่งครัด:
   - **CLO (ระดับรายวิชา — จาก มคอ.3 เท่านั้น):** ระบุเฉพาะรหัสและคำอธิบาย CLO หลักจาก มคอ.3 ที่เชื่อมโยงกับสัปดาห์นี้ (\`cloItems\`) ห้ามสร้าง CLO ใหม่นอก มคอ.3
   - **LO (ระดับประจำสัปดาห์ — ดึงจาก Course Syllabus และแคบกว่า CLO):** ห้ามคัดลอก CLO ภาพกว้างมาใส่แทน LO! ให้ดึง LO ประจำสัปดาห์จากข้อมูล Course Syllabus ที่ให้มา (หากสัปดาห์ใดมี LO ข้อเดิมซ้ำข้ามหลายสัปดาห์ **ต้องคงรหัสเดิมไว้ให้ตรงกันทุกสัปดาห์** เช่น \`LO 1.1: ...\` เพื่อให้เห็นความเชื่อมโยงข้ามสัปดาห์)
   - **SLO (ระดับหัวข้อย่อยที่วัดผลได้ — ดึงจาก Course Syllabus และแคบกว่า LO):** สกัดจากหัวข้อย่อยและตาราง SLO ใน Course Syllabus โดย **ใช้คำกริยาที่วัดผลได้ตาม Bloom's Taxonomy** (เช่น ระบุ อธิบาย เปรียบเทียบ วิเคราะห์ ประยุกต์ใช้ ออกแบบ ประเมินค่า) หาก SLO ข้อใดถูกฝึกซ้ำในหลายสัปดาห์ **ต้องคงรหัสเดิมไว้ให้ตรงกันทุกสัปดาห์** (เช่น \`SLO 1.1: ...\`)
   - **วิธีการวัดและประเมินผลในแต่ละสัปดาห์:** ระบุจำนวนวิธี (\`assessmentCount\`) และอธิบายเป็นรายข้อใน \`assessmentItems\` ครอบคลุมทั้ง **Formative และ Summative** ให้สอดคล้องกับแผนการประเมินใน มคอ.3
4. แจ้งข้อสังเกตใน \`mismatchOverview\` และ \`mismatchNote\` รายสัปดาห์หากลำดับหัวข้อใน มคอ.3 กับ Course Syllabus ไม่ตรงกัน พร้อมข้อเสนอบูรณาการโดยใช้ Course Syllabus เป็นแกนหลักแล้วผนวกหัวข้อและ CLO จาก มคอ.3`;

  const { text: rawText } = await runGeminiCall(ai, prompt, {
    asJson: true,
    responseSchema: obeAnalysisSchema,
    stageLabel: `ขั้นตอนที่ 1 (OBE): กำลังแยกแยะ CLO (จาก มคอ.3 ${exactTqfClos.length} ข้อ), LO และ SLO (จาก Course Syllabus) ครบ ${weeksSource.length} สัปดาห์...`,
    onStage,
  });

  let cleaned = rawText;
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }

  const parsed = JSON.parse(cleaned) as Partial<CourseObeAnalysisData>;
  const rawRows = Array.isArray(parsed.weeklyRows) ? parsed.weeklyRows : [];

  const normalizedRowsRaw: WeeklyObeAnalysisRow[] = weeksSource.map((src, idx) => {
    const matched =
      rawRows.find((r) => Number(r.weekIndex) === idx) || rawRows[idx];
    const cloItems = Array.isArray(matched?.cloItems)
      ? matched.cloItems.map((s) => normalizeThaiDigitsToArabic(String(s).trim())).filter(Boolean)
      : [];
    const loItems = Array.isArray(matched?.loItems)
      ? matched.loItems.map((s) => normalizeThaiDigitsToArabic(String(s).trim())).filter(Boolean)
      : [];
    const sloItems = Array.isArray(matched?.sloItems)
      ? matched.sloItems.map((s) => normalizeThaiDigitsToArabic(String(s).trim())).filter(Boolean)
      : [];
    const assessmentItems = Array.isArray(matched?.assessmentItems)
      ? matched.assessmentItems.map((s) => normalizeThaiDigitsToArabic(String(s).trim())).filter(Boolean)
      : [];

    return {
      weekIndex: idx,
      weekLabel: normalizeThaiDigitsToArabic(String(matched?.weekLabel || src.weekLabel)),
      cloCount: cloItems.length || Math.max(0, Number(matched?.cloCount) || 0),
      cloItems,
      loCount: loItems.length || Math.max(0, Number(matched?.loCount) || 0),
      loItems,
      sloCount: sloItems.length || Math.max(0, Number(matched?.sloCount) || 0),
      sloItems,
      assessmentCount: assessmentItems.length || Math.max(0, Number(matched?.assessmentCount) || 0),
      assessmentItems,
      mismatchNote: matched?.mismatchNote
        ? normalizeThaiDigitsToArabic(String(matched.mismatchNote).trim())
        : undefined,
    };
  });

  // Preserve canonical LO/SLO codes across repeated weeks
  const { normalizedRows } = analyzeCrossWeekObeRecurrence(normalizedRowsRaw);

  // Lock CLO summary strictly to authoritative MKO.3 CLOs when present
  const aiCloSummaryItems = Array.isArray(parsed.cloSummaryItems)
    ? parsed.cloSummaryItems.map((s) => normalizeThaiDigitsToArabic(String(s).trim())).filter(Boolean)
    : [];
  const authoritativeCloSummaryItems =
    exactTqfClos.length > 0
      ? exactTqfClos.map((c, idx) => {
          const code = (c.code || `CLO ${idx + 1}`).trim();
          const matchedAi = aiCloSummaryItems.find((item) =>
            item.toLowerCase().includes(code.toLowerCase())
          );
          return normalizeThaiDigitsToArabic(
            matchedAi || `${code}: ${c.description}${c.ploMapping ? ` (PLO: ${c.ploMapping})` : ''}`
          );
        })
      : aiCloSummaryItems;

  return {
    courseSummary: normalizeThaiDigitsToArabic(String(parsed.courseSummary || '')),
    cloSummaryCount: authoritativeCloSummaryItems.length,
    cloSummaryItems: authoritativeCloSummaryItems,
    mismatchOverview: normalizeThaiDigitsToArabic(String(parsed.mismatchOverview || '')),
    weeklyRows: normalizedRows,
    generatedAt: new Date().toISOString(),
  };
}

export async function generateTextbookBlueprint(
  config: TextbookInputConfig,
  tqf: TqfExtractedData,
  syllabus: SyllabusExtractedData,
  onStage?: (stage: string) => void
): Promise<TextbookBlueprintData> {
  const ai = getAiClient();
  const targetPages = Math.max(20, Math.min(60, Number(config.targetPages) || 20));
  const part1Pages = Math.max(7, Math.round(targetPages * 0.35));
  const part2Pages = Math.max(7, Math.round(targetPages * 0.35));
  const part3Pages = Math.max(6, targetPages - part1Pages - part2Pages);
  const totalBudgetPages = part1Pages + part2Pages + part3Pages;
  const estimatedWords = Math.max(8500, Math.round(totalBudgetPages * 410));

  const targetSubtopic =
    (config.activeSubtopicTitle || '').trim() ||
    config.subtopics[config.activeSubtopicIndex] ||
    config.mainTopic;

  const context = buildGroundingContext(config, tqf, syllabus);

  const prompt = `${context}

# ภารกิจขั้นตอนที่ 2: วางโครงร่างเอกสารไม่น้อยกว่า ${totalBudgetPages} หน้า A4 แผนการสอน 90 นาที และแผนการประเมินผล (OBE Blueprint)
จัดทำ **Blueprint** สำหรับสัปดาห์ที่เลือก (${config.weekLabel}) และหัวข้อย่อย **"${targetSubtopic}"** ให้ครบทั้ง 5 องค์ประกอบต่อไปนี้ (ใช้ตัวเลขอารบิกทั้งหมด ห้ามใช้เลขไทย และยังไม่ต้องเขียนเนื้อหาเต็มของบทต่างๆ ในขั้นตอนนี้):

1. **ตารางเชื่อมโยงเชิงลึกประจำสัปดาห์ (บังคับใช้รูปแบบ 5 คอลัมน์นี้เป๊ะๆ เท่านั้น!):**
   - ใช้หัวข้อ \`### ตารางเชื่อมโยงเชิงลึกประจำสัปดาห์\` และสร้าง Markdown Table ที่มีหัวคอลัมน์ตรงตามนี้ทุกคำ:
     \`| สัปดาห์ | CLO | LO | SLO | วิธีการวัดและประเมินผลในแต่ละสัปดาห์ |\`
   - ภายในแถวของ **${config.weekLabel}** ต้องระบุข้อมูลให้ครบถ้วนทั้ง 4 ประเด็น โดยใช้ \`<br>\` คั่นแต่ละข้อในเซลล์เดียวกันเพื่อให้อ่านง่าย:
     1) **คอลัมน์ CLO:** ระบุจำนวน CLO หลักประจำสัปดาห์นี้ (เช่น \`**มีทั้งหมด X ข้อ:**\`) แล้วอธิบายเป็นรายข้อประจำสัปดาห์ครบทุกข้อ (เช่น \`1. CLO 1: ...<br>2. CLO 2: ...\`)
     2) **คอลัมน์ LO:** ระบุจำนวน LO ย่อยในสัปดาห์นี้ (เช่น \`**มีทั้งหมด X ข้อ:**\`) ที่สกัดจากจุดมุ่งหมายรายวิชา (หมวด 2) และกรอบผลการเรียนรู้ (หมวด 4) แล้วอธิบายเป็นรายข้อประจำสัปดาห์ครบทุกข้อ (เช่น \`1. LO 1.1: ...<br>2. LO 1.2: ...\`)
     3) **คอลัมน์ SLO:** ระบุจำนวน SLO ในสัปดาห์นี้ (เช่น \`**มีทั้งหมด X ข้อ:**\`) โดยใช้คำกริยาที่วัดผลได้ตาม Bloom's Taxonomy แล้วอธิบายเป็นรายข้อประจำสัปดาห์ครบทุกข้อ (เช่น \`1. SLO 1.1: ...<br>2. SLO 1.2: ...\`)
     4) **คอลัมน์ วิธีการวัดและประเมินผลในแต่ละสัปดาห์:** ระบุจำนวนวิธี (เช่น \`**มีทั้งหมด X วิธี:**\`) แล้วอธิบายเป็นรายข้อประจำสัปดาห์ครบทุกวิธี ครอบคลุมทั้ง Formative และ Summative ให้สอดคล้องกับแผนการประเมินใน มคอ.3 (เช่น \`1. (Formative) กิจกรรม Workshop ...<br>2. (Summative) ...\`)
   - หากหัวข้อใน มคอ.3 และ Course Schedule ต่างกัน ให้ระบุหมายเหตุการบูรณาการหัวข้อไว้ใต้ตารางอย่างชัดเจน
   - **บังคับเพิ่มเติม — ตารางความสัมพันธ์ระหว่าง LO และ SLO ประจำสัปดาห์:** ใต้ตาราง 5 คอลัมน์ด้านบน ให้สร้างหัวข้อ \`### ตารางแสดงความสัมพันธ์ระหว่าง LO และ SLO ประจำสัปดาห์\` ในรูปแบบ Markdown Table 5 คอลัมน์เป๊ะๆ:
     \`| รหัส LO | ผลลัพธ์การเรียนรู้ประจำสัปดาห์ (LO) | รหัส SLO | ผลลัพธ์การเรียนรู้ย่อยที่วัดผลได้ (SLO) | แนวทางการวัดและประเมินผล |\`
     โดยจับคู่ให้เห็นชัดเจนว่า LO แต่ละข้อแตกย่อยออกเป็น SLO ข้อใดบ้าง และวัดผลด้วยเครื่องมือใด
2. **ตารางแผนการสอน 90 นาที (Lesson Plan 90 Minutes พร้อมระบุ SLO ที่วัดผลในแต่ละช่วง):**
   - แบ่งช่วงเวลาอย่างชัดเจนรวมครบ **90 นาที** (เช่น นาทีที่ 0–10 นำเข้าสู่บทเรียน, 10–35 บรรยายบทที่ 1–2, 35–55 บรรยายเจาะลึกบทที่ 3–4 พร้อมกรณีศึกษา, 55–75 กิจกรรมกลุ่ม Active Learning Workshop 20 นาที, 75–90 สรุปผล Q&A และ Mini-Quiz)
   - **บังคับ:** ระบุคอลัมน์ **รหัส SLO ที่วัดผลในแต่ละช่วงเวลา** พร้อมสื่อการสอนและแนวทางจัดกิจกรรมทั้ง On-site และ Online
3. **แผนผังการแบ่งหน้าเอกสาร (Page Budget Blueprint) ครบ ${totalBudgetPages} หน้า A4 (บังคับไม่น้อยกว่า 20 หน้า A4 ต่อหัวข้อ)** และแผนภาพประกอบ **4–6 ภาพ**
   - แบ่งเป็น 3 ส่วนชัดเจนตามโครงสร้างมาตรฐาน OBE:
      * **ส่วนที่ 1 (ประมาณ ${part1Pages} หน้า A4 / ~3,000–4,000 คำ):** **บทที่ 1–2 ของตัวตำราเรียนโดยตรง** (เริ่มที่บทที่ 1 ทันที ไม่นำหน้าปกหรือแผนบริหารการสอน 90 นาทีมาปน — ปูพื้นฐานทฤษฎี นิยาม ความเป็นมา หลักการ ตารางเปรียบเทียบความแตกต่างที่มีหัวคอลัมน์ชัดเจน พร้อมคำศัพท์สำคัญและอ้างอิง APA 7th ในเนื้อหา + ภาพประกอบ 2 ภาพ: ภาพที่ 1.1 และ 2.1)
      * **ส่วนที่ 2 (ประมาณ ${part2Pages} หน้า A4 / ~3,000–4,000 คำ):** **บทที่ 3–4** (เนื้อหาเชิงลึกตามหัวข้อย่อย กรณีศึกษาต่างประเทศ/Best Practices กระบวนการทำงาน ตาราง Mapping จุดควบคุมสำคัญ พร้อมอ้างอิง APA 7th ในเนื้อหา + ภาพประกอบ 2 ภาพ: ภาพที่ 3.1 และ 4.1)
      * **ส่วนที่ 3 (ประมาณ ${part3Pages} หน้า A4 / ~3,000–4,000 คำ):** **บทที่ 5** (การวิเคราะห์เชิงประยุกต์ เช่น Gap Analysis/การแก้ปัญหา พร้อมกรณีศึกษาเชิงลึกอย่างน้อย 2 กรณี + ตารางวิเคราะห์แนวคำตอบ + ภาพประกอบ 1–2 ภาพ: ภาพที่ 5.1 และ 5.2), **บทที่ 6: กิจกรรมการเรียนรู้และการประเมินผล** (กิจกรรมกลุ่ม Active Learning Workshop 20 นาที + ใบงานแม่แบบเปล่า + เกณฑ์การให้คะแนน Scoring Rubric 10 คะแนน + แบบทดสอบท้ายบทปรนัย 5 ข้อ/อัตนัย 2 ข้อพร้อมเฉลยละเอียด + บทสรุปสาระสำคัญ Key Takeaways), และ **บรรณานุกรม APA 7th Edition อย่างน้อย 10 แหล่ง**
   - ระบุ **ตารางตำแหน่งภาพประกอบ 4–6 ภาพ** (รหัสภาพ, บท/หน้าเป้าหมาย, ชื่อภาพ, และแนวคิดภาพประกอบ)
4. **รายชื่อแหล่งอ้างอิงเบื้องต้นที่จะใช้ (ไม่น้อยกว่า 10 แหล่ง — ข้อมูลไม่เกิน 10 ปี: ${getStage5RecencyWindow().rangeLabel}):**
   - แบ่งหมวดหมู่ชัดเจน 3 หมวด: (1) ตำราหลักจาก มคอ.3 (ฉบับล่าสุด/ไม่เกิน 10 ปี หรือเสริมตำราใหม่ในช่วง ${getStage5RecencyWindow().rangeLabel}), (2) มาตรฐานสากล/องค์กรระหว่างประเทศ, และ (3) หน่วยงานกำกับดูแล งานวิจัย หรือฐานข้อมูลกฎหมายของประเทศไทยที่ตรวจสอบได้จริงในช่วง **${getStage5RecencyWindow().rangeLabel}** (ห้ามแต่งเลขมาตราหรือชื่อหนังสือเอง และหลีกเลี่ยงแหล่งข้อมูลที่เก่าเกิน 10 ปี)
5. **ปิดท้ายโครงร่างด้วยคำถามยืนยัน:**
   - *"ยืนยันโครงร่างนี้เพื่อเริ่มเขียนเนื้อหาฉบับเต็มส่วนที่ 1 หรือไม่?"*

**สำคัญสำหรับ JSON output:**
- คืนค่า chapters array ให้มี **3 รายการพอดี** (chapterNumber: 1, 2, 3) ตรงกับ ส่วนที่ 1, ส่วนที่ 2, และ ส่วนที่ 3
- **ห้ามใส่ป้าย [CLO/LO/SLO] ในฟิลด์ title ของเอกสารและชื่อส่วน**
- ผลรวม targetPages ของทั้ง 3 ส่วนต้อง **เท่ากับหรือมากกว่า ${totalBudgetPages} หน้า** (บังคับไม่น้อยกว่า 20 หน้า A4 ต่อหัวข้อ)
- ตั้งค่า \`isFinalSection: true\` เฉพาะส่วนที่ 3 เท่านั้น
- ใช้ตัวเลขอารบิกทั้งหมดทุกฟิลด์ ห้ามเขียนเนื้อหาเต็มของบทต่างๆ ลงใน blueprintMarkdown`;

  const { text: rawText } = await runGeminiCall(ai, prompt, {
    asJson: true,
    responseSchema: blueprintSchema,
    stageLabel: `ขั้นตอนที่ 2 (OBE Blueprint): กำลังจัดทำแผนบริหารการสอน 90 นาที และโครงร่างตำรา ${totalBudgetPages} หน้า A4 สำหรับ "${targetSubtopic}"...`,
    onStage,
  });

  let cleaned = rawText;
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }

  const parsed = JSON.parse(cleaned) as {
    title?: string;
    blueprintMarkdown?: string;
    chapters?: TextbookChapterPlan[];
  };

  const defaultThreeParts: TextbookChapterPlan[] = [
    {
      chapterNumber: 1,
      title: `ส่วนที่ 1: บทที่ 1–2 ปูพื้นฐานทฤษฎี นิยาม และหลักการสำคัญ`,
      targetPages: part1Pages,
      targetWords: Math.max(3000, part1Pages * 420),
      subtopicsCovered: [
        'บทที่ 1: ปูพื้นฐานทฤษฎี นิยาม ความเป็นมา และบริบทความสำคัญในยุคปัจจุบัน + ภาพประกอบ 1 ภาพ',
        'บทที่ 2: หลักการสำคัญ องค์ประกอบ ตารางเปรียบเทียบความแตกต่าง และตัวอย่างการประยุกต์ใช้ + ภาพประกอบ 1 ภาพ',
      ],
      isFinalSection: false,
    },
    {
      chapterNumber: 2,
      title: `ส่วนที่ 2: บทที่ 3–4 เนื้อหาเชิงลึก แนวปฏิบัติที่เป็นเลิศ และกระบวนการทำงาน`,
      targetPages: part2Pages,
      targetWords: Math.max(3000, part2Pages * 420),
      subtopicsCovered: [
        'บทที่ 3: เนื้อหาเชิงลึกตามหัวข้อย่อยและกรณีศึกษาต่างประเทศ/แนวปฏิบัติมาตรฐานสากล (Best Practices)',
        'บทที่ 4: กระบวนการทำงาน ตารางเชื่อมโยงจุดควบคุมสำคัญ และตารางเปรียบเทียบเชิงวิเคราะห์ + ภาพประกอบ 2 ภาพ',
      ],
      isFinalSection: false,
    },
    {
      chapterNumber: 3,
      title: `ส่วนที่ 3: บทที่ 5–6 กรณีศึกษาเชิงลึก กิจกรรม Workshop แบบทดสอบท้ายบท และบรรณานุกรม`,
      targetPages: part3Pages,
      targetWords: Math.max(2800, part3Pages * 420),
      subtopicsCovered: [
        'บทที่ 5: การวิเคราะห์เชิงประยุกต์ (Gap Analysis) + กรณีศึกษาเชิงลึก 2 กรณี + ตารางวิเคราะห์แนวคำตอบ + ภาพประกอบ 1–2 ภาพ',
        'บทที่ 6: กิจกรรม Workshop 20 นาที + ใบงานแม่แบบ + เกณฑ์การให้คะแนน 10 คะแนน + แบบทดสอบท้ายบทพร้อมเฉลย + บทสรุปสาระสำคัญ',
        'บรรณานุกรม APA 7th Edition อย่างน้อย 10 แหล่ง (3 หมวดหมู่)',
      ],
      isFinalSection: true,
    },
  ];

  const rawChapters = Array.isArray(parsed.chapters) ? parsed.chapters : [];
  let chapters: TextbookChapterPlan[] =
    rawChapters.length === 3
      ? rawChapters.map((ch, idx) => ({
          chapterNumber: idx + 1,
          title: stripCloTagsFromHeading(
            normalizeThaiDigitsToArabic(String(ch.title || defaultThreeParts[idx].title))
          ),
          targetPages: Math.max(6, Number(ch.targetPages) || defaultThreeParts[idx].targetPages),
          targetWords: Math.max(2800, Number(ch.targetWords) || defaultThreeParts[idx].targetWords),
          subtopicsCovered: Array.isArray(ch.subtopicsCovered)
            ? ch.subtopicsCovered.map((s) => normalizeThaiDigitsToArabic(String(s))).filter(Boolean)
            : defaultThreeParts[idx].subtopicsCovered,
          isFinalSection: idx === 2,
        }))
      : defaultThreeParts;

  // Guarantee total targetPages across the 3 parts is >= targetPages (and >= 20)
  let sumPages = chapters.reduce((s, c) => s + c.targetPages, 0);
  if (sumPages < targetPages && chapters.length > 0) {
    let deficit = targetPages - sumPages;
    let cursor = 0;
    while (deficit > 0) {
      chapters[cursor % chapters.length].targetPages += 1;
      chapters[cursor % chapters.length].targetWords += 400;
      deficit--;
      cursor++;
    }
    sumPages = targetPages;
  }

  return {
    title: stripCloTagsFromHeading(
      normalizeThaiDigitsToArabic(parsed.title?.trim() || `เอกสารประกอบการสอน: ${targetSubtopic}`)
    ),
    subtitle: normalizeThaiDigitsToArabic(
      `${config.courseLabel} · ${config.weekLabel}`
    ),
    weekLabel: normalizeThaiDigitsToArabic(config.weekLabel),
    subtopicIndex: config.activeSubtopicIndex,
    subtopicTitle: normalizeThaiDigitsToArabic(targetSubtopic),
    targetPages: sumPages,
    estimatedWords: Math.max(estimatedWords, sumPages * 400),
    blueprintMarkdown: normalizeThaiAcademicMarkdown(String(parsed.blueprintMarkdown || '')),
    chapters,
    generatedAt: new Date().toISOString(),
  };
}

export async function generateTextbookChapter(
  config: TextbookInputConfig,
  blueprint: TextbookBlueprintData,
  chapterNumber: number,
  previousChaptersSummary: string,
  tqf: TqfExtractedData,
  syllabus: SyllabusExtractedData,
  onStage?: (stage: string) => void
): Promise<TextbookSection> {
  const ai = getAiClient();
  const chapter = blueprint.chapters.find((c) => c.chapterNumber === chapterNumber);
  if (!chapter) {
    throw new Error(`ไม่พบข้อมูลโครงร่างของส่วนที่ ${chapterNumber}`);
  }

  const targetSubtopic =
    blueprint.subtopicTitle ||
    (config.activeSubtopicTitle || '').trim() ||
    config.subtopics[config.activeSubtopicIndex] ||
    config.mainTopic;

  const context = buildGroundingContext(config, tqf, syllabus);
  const targetWords = Math.max(3000, chapter.targetWords || chapter.targetPages * 420);

  const chapterOutlineList = blueprint.chapters
    .map((c) => `- ส่วนที่ ${c.chapterNumber}: ${c.title} (${c.targetPages} หน้า) [${c.subtopicsCovered.join(', ')}]`)
    .join('\n');

  const figureFormatReminder = `**รูปแบบจุดวางภาพประกอบบังคับ (ใช้รูปแบบนี้เป๊ะๆ ทุกภาพในย่อหน้าแยกต่างหาก):**
> **[ตำแหน่งวางภาพที่ X.X: ชื่อภาพ]**
> *คำบรรยายใต้ภาพ:* คำบรรยายภาพที่เชื่อมโยงกับเนื้อหาอย่างละเอียด
> *คำค้นหาภาพ CC0 (Wikimedia Commons / Rawpixel / PxHere):* \`"English Keywords"\`
> *Prompt สำหรับสร้างภาพ (AI Image Prompt):* \`"Clean modern educational flat vector illustration of ..., cool blue and light green palette, white background, no text"\``;

  const constructiveAlignmentReminder = `**กติกาบังคับข้อที่ 4 — รูปแบบตำราเรียนระดับอุดมศึกษาที่สะอาดและน่าอ่าน:**
- **ห้ามใส่ป้าย [CLO ...] / [LO ...] / [SLO ...] ลงในหัวข้อระดับ \`#\`, \`##\`, \`###\`, \`####\` โดยเด็ดขาด** (ชื่อบทและชื่อหัวข้อย่อยต้องสะอาดเป็นธรรมชาติเหมือนตำราเรียนตีพิมพ์จริง)
- **ห้ามใส่โค้ด (Code Block), แท็ก HTML/SVG ดิบ, หรือข้อความ Metadata สำหรับอาจารย์** ปะปนในเนื้อหาสำหรับผู้เรียน
- **การใช้ตารางอย่างเหมาะสม:** ใช้ Markdown Table เฉพาะข้อมูลเปรียบเทียบหลายคอลัมน์, ตารางคำศัพท์, เมทริกซ์, หรือเกณฑ์การให้คะแนนเท่านั้น **ห้ามนำข้อความเรียงลำดับข้อ (1, 2, 3...) ธรรมดาไปใส่ในตาราง** ให้เขียนเป็นข้อความธรรมดาหรือหัวข้อย่อยต่อเนื่อง
- **ห้ามตัดบรรทัดกลางประโยค:** ทุกย่อหน้าต้องจบใจความสมบูรณ์ก่อนขึ้นบรรทัดใหม่ (เช่น จบประโยคที่ "พิจารณาได้หลายมิติ" แล้วจึงขึ้นย่อหน้าใหม่ "มิติแรก คือ...")
- เนื้อหาต้องสอดคล้องกับผลลัพธ์การเรียนรู้ประจำสัปดาห์อย่างเป็นธรรมชาติผ่านสาระการเรียนรู้ กิจกรรม และแบบทดสอบ โดยทุกบทต้องมี **การอ้างอิงในเนื้อหาแบบ APA 7th Edition** (เช่น \`(ชื่อผู้แต่ง, ปี)\`) และ **หัวคอลัมน์ตารางภาษาไทยที่ระบุวัตถุประสงค์ชัดเจน**`;

  let partSpecificRequirements = '';
  if (chapter.chapterNumber === 1) {
    partSpecificRequirements = `# ภารกิจขั้นตอนที่ 3 — เขียนเนื้อหาตำราเรียนฉบับเต็ม ส่วนที่ 1 (${chapter.targetPages} หน้า A4 / บังคับไม่น้อยกว่า ${targetWords.toLocaleString()} คำ เพื่อรวมครบ ≥ ${blueprint.targetPages} หน้า A4)
จงเขียน **ส่วนที่ 1** ของเอกสารประกอบการสอนสำหรับ **${config.weekLabel}** หัวข้อย่อย **"${targetSubtopic}"** โดย **เริ่มตรงที่บทที่ 1 ทันที** (ห้ามใส่หน้าปกซ้ำ, ห้ามใส่ตารางแผนบริหารการสอน 90 นาที, ห้ามใส่ตารางเชื่อมโยง 5 คอลัมน์ OBE ปนก่อนบทที่ 1 เพราะแยกไว้อีกชุดต่างหากแล้ว):

1. **บทที่ 1: ปูพื้นฐานทฤษฎี นิยาม และบริบทความสำคัญในยุคปัจจุบัน**
   - แบ่งหัวข้อย่อยเป็นระบบ (เช่น \`### 1.1 ...\`, \`### 1.2 ...\`, \`### 1.3 ...\`, \`### 1.4 ...\`) โดย **ไม่ใส่รหัส CLO/LO/SLO ในหัวข้อ**
   - อธิบายนิยาม ความเป็นมา วิวัฒนาการ กรอบทฤษฎี และบริบทความสำคัญในยุคปัจจุบันพร้อม **การอ้างอิงในเนื้อหาแบบ APA 7th Edition**
   - แทรกตารางคำศัพท์สำคัญประกอบบทเรียน (6–8 คำ) ที่มีชื่อคอลัมน์ภาษาไทยสื่อความหมายชัดเจน เช่น \`| คำศัพท์ภาษาไทยและภาษาอังกฤษ | คำอธิบายความหมายเชิงวิชาการ | ตัวอย่างการนำไปประยุกต์ใช้ในภาคปฏิบัติ |\`
2. **บทที่ 2: หลักการสำคัญ โครงสร้างองค์ประกอบ และการประยุกต์ใช้**
   - แบ่งหัวข้อย่อยเป็นระบบ (เช่น \`### 2.1 ...\`, \`### 2.2 ...\`, \`### 2.3 ...\`, \`### 2.4 ...\`)
   - เจาะลึกหลักการ องค์ประกอบ และจัดทำ **ตารางเปรียบเทียบความแตกต่างเชิงวิเคราะห์ (Markdown Table)** ที่มีหัวคอลัมน์ชัดเจนครบทุกช่องและจำนวนคอลัมน์เท่ากันทุกแถว
   - **บังคับความยาวและความลึกแบบตำราเรียน:** ทุกหัวข้อย่อยต้องเขียนอธิบายเชิงลึกอย่างน้อย **4–5 ย่อหน้าเต็ม** (แต่ละย่อหน้ายาวไม่เกิน 4–6 บรรทัด) พร้อมตัวอย่างจริงและคำอ้างอิง APA 7th เพื่อให้ส่วนที่ 1 มีความยาวเต็มอิ่ม **${chapter.targetPages} หน้า A4 (≥ ${targetWords.toLocaleString()} คำ)** ห้ามเขียนเป็น Bullet สั้น ๆ ลอย ๆ
   - **แทรกจุดวางภาพประกอบจำนวน 2 ภาพ** (ภาพที่ 1.1 ในบทที่ 1 และ ภาพที่ 2.1 ในบทที่ 2) ตามรูปแบบบังคับด้านล่าง`;
  } else if (chapter.chapterNumber === 2 && !chapter.isFinalSection) {
    partSpecificRequirements = `# ภารกิจขั้นตอนที่ 3 — เขียนเนื้อหาตำราเรียนฉบับเต็ม ส่วนที่ 2 (${chapter.targetPages} หน้า A4 / ประมาณ ${targetWords.toLocaleString()}–4,000 คำ)
จงเขียน **ส่วนที่ 2** ต่อเนื่องจากบทที่ 2 สำหรับ **${config.weekLabel}** หัวข้อย่อย **"${targetSubtopic}"** (ห้ามใส่ป้าย CLO/LO/SLO ในหัวข้อ และต้องมีการอ้างอิงในเนื้อหา APA 7th ครบทุกหัวข้อ):

1. **บทที่ 3: เนื้อหาเชิงลึกตามหัวข้อย่อยและแนวปฏิบัติที่เป็นเลิศระดับสากล (International Best Practices)**
   - เจาะลึกองค์ความรู้หลักตามหัวข้อย่อยอย่างละเอียด (3.1, 3.2, 3.3, 3.4)
   - ยกตัวอย่าง **กรณีศึกษาต่างประเทศหรือแนวปฏิบัติมาตรฐานสากล** และข้อกฎหมาย/มาตรฐานกำกับดูแลที่ตรวจสอบได้จริงพร้อม **คำอ้างอิง APA 7th ในเนื้อหา** (ห้ามแต่งเลขมาตราเอง หากไม่แน่ใจให้ใส่ \`[ตรวจสอบเลขมาตราเพิ่มเติม]\`)
   - เขียนอธิบายเชิงลึกทุกหัวข้อย่อยอย่างน้อย **4–5 ย่อหน้าเต็ม**
2. **บทที่ 4: กระบวนการทำงานเชิงระบบและจุดควบคุมสำคัญ (Operational Processes & Key Control Points)**
   - อธิบายขั้นตอนกระบวนการทำงานอย่างเป็นระบบทีละขั้น (4.1, 4.2, 4.3, 4.4)
   - จัดทำ **ตารางเชื่อมโยงกระบวนการและจุดควบคุมสำคัญ (Markdown Table)** ที่มีหัวคอลัมน์ภาษาไทยชัดเจน ระบุขั้นตอน, กิจกรรมหลัก, ความเสี่ยง, จุดควบคุมสำคัญ, มาตรฐาน/กฎหมายที่เกี่ยวข้อง, และผู้รับผิดชอบ
   - เขียนอธิบายเชิงลึกทุกหัวข้อย่อยอย่างน้อย **4–5 ย่อหน้าเต็ม** พร้อมตัวอย่างการนำไปใช้ในองค์กรจริง
3. **แทรกจุดวางภาพประกอบจำนวน 2 ภาพ** (ภาพที่ 3.1 ในบทที่ 3 และ ภาพที่ 4.1 ในบทที่ 4) ตามรูปแบบบังคับด้านล่าง`;
  } else {
    partSpecificRequirements = `# ภารกิจขั้นตอนที่ 3 — เขียนเนื้อหาตำราเรียนฉบับเต็ม ส่วนที่ 3 (${chapter.targetPages} หน้า A4 / ประมาณ ${targetWords.toLocaleString()}–4,000 คำ)
จงเขียน **ส่วนที่ 3 (ส่วนปิดท้ายสมบูรณ์)** ต่อเนื่องจากบทที่ 4 สำหรับ **${config.weekLabel}** หัวข้อย่อย **"${targetSubtopic}"** (ห้ามใส่ป้าย CLO/LO/SLO ในหัวข้อใหญ่ และต้องมีการอ้างอิง APA 7th ครบถ้วน):

1. **บทที่ 5: การวิเคราะห์เชิงประยุกต์และกรณีศึกษาเชิงลึก**
   - อธิบายกรอบแนวคิดและขั้นตอนการวิเคราะห์ปัญหา (เช่น Gap Analysis) อย่างละเอียดอย่างน้อย 4–5 ย่อหน้าเต็มพร้อมคำอ้างอิง APA 7th
   - **กรณีศึกษาเชิงลึก (Case Studies) อย่างน้อย 2 กรณี** (กรณีศึกษาที่ 1 และ กรณีศึกษาที่ 2) ที่มีข้อมูลบริบทองค์กร ปัญหา ข้อกฎหมายหรือมาตรฐานที่เกี่ยวข้องอย่างสมจริงและทันสมัย
   - **ตารางวิเคราะห์แนวคำตอบของทั้ง 2 กรณีศึกษา** (หัวคอลัมน์ภาษาไทยชัดเจน: ประเด็นปัญหา | ช่องว่างและความเสี่ยง | มาตรฐานหรือกฎหมายที่เกี่ยวข้อง | แนวทางแก้ไขเชิงปฏิบัติ | ผลลัพธ์ที่คาดหวัง)
   - **แทรกจุดวางภาพประกอบจำนวน 1–2 ภาพ** (ภาพที่ 5.1 และ ภาพที่ 5.2) ตามรูปแบบบังคับด้านล่าง
2. **บทที่ 6: กิจกรรมการเรียนรู้ แบบฝึกหัด และบทสรุปสาระสำคัญ**
   - **กิจกรรมกลุ่มเชิงปฏิบัติการ (Active Learning Workshop 20 นาที):** วัตถุประสงค์, โจทย์สถานการณ์, บทบาทสมาชิกกลุ่ม, ขั้นตอนดำเนินการแบ่งเวลาครบ 20 นาที
   - **ใบงานฝึกปฏิบัติ (Worksheet Template):** จัดทำเป็นตารางช่องกรอกชัดเจนที่นักศึกษาใช้ฝึกปฏิบัติได้จริง
   - **เกณฑ์การประเมินผลกิจกรรม (Scoring Rubric 10 คะแนน):** ตาราง Rubric ระบุเกณฑ์การประเมินและระดับคะแนนรวม 10 คะแนนเต็มด้วยหัวคอลัมน์ที่ชัดเจน
   - **แบบทดสอบท้ายบท (Mini-Quiz):** ปรนัย 5 ข้อ (4 ตัวเลือก ก/ข/ค/ง) + อัตนัย 2 ข้อ พร้อม **เฉลยและคำอธิบายเหตุผลอย่างละเอียดครบทั้ง 7 ข้อ**
   - **บทสรุปสาระสำคัญประจำบทเรียน (Key Takeaways):** สรุปประเด็นหลักเชื่อมโยงการนำไปใช้งานจริง
3. **บรรณานุกรมและเอกสารอ้างอิง (APA 7th Edition) — บังคับไม่น้อยกว่า 10 แหล่งที่ตรวจสอบได้จริง สอดคล้องกับการอ้างอิงในเนื้อหา และมีอายุไม่เกิน 10 ปี (${getStage5RecencyWindow().rangeLabel})!**
   - แบ่งหมวดหมู่ชัดเจน 3 หมวดหมู่:
     * **หมวดที่ 1: ตำราหลักและเอกสารวิชาการ** (ฉบับพิมพ์ไม่เกิน 10 ปี ในช่วง ${getStage5RecencyWindow().rangeLabel})
     * **หมวดที่ 2: มาตรฐานสากลและองค์กรระหว่างประเทศ** (ฉบับล่าสุดในช่วง ${getStage5RecencyWindow().rangeLabel})
     * **หมวดที่ 3: หน่วยงานกำกับดูแล งานวิจัย และฐานข้อมูลกฎหมายของประเทศไทยที่ตรวจสอบได้จริง** (ในช่วง ${getStage5RecencyWindow().rangeLabel})
   - **บังคับ:** ตรวจสอบปีพิมพ์ (ค.ศ. หรือ พ.ศ.) ของบรรณานุกรมทุกรายการให้อยู่ในช่วง **${getStage5RecencyWindow().rangeLabel}** ห้ามแต่งชื่อหนังสือหรือเลขมาตราเองเด็ดขาด`;
  }

  const prompt = `${context}

# โครงร่างเอกสารทั้ง 3 ส่วน (จากขั้นตอนที่ 2)
${chapterOutlineList}

# แผนผัง Alignment Matrix และแผนการสอน 90 นาทีจากขั้นตอนที่ 2 (ยึดรหัส CLO / LO / SLO ให้สอดคล้องกัน 100%)
${blueprint.blueprintMarkdown.slice(0, 4800)}

# สรุปสาระสำคัญจากส่วนที่เขียนไปแล้วก่อนหน้า (เพื่อให้ต่อเนื่องและไม่ซ้ำซ้อน)
${previousChaptersSummary || '(นี่คือส่วนที่ 1 เริ่มต้นของเอกสารประกอบการสอน)'}

${partSpecificRequirements}

${constructiveAlignmentReminder}

${figureFormatReminder}

**กติกาบังคับเพิ่มเติม (ห้ามละเว้น):**
- **ความทันสมัยของข้อมูล (ไม่เกิน 10 ปีนับจากปีปัจจุบัน):** เนื้อหา สถิติ ตัวเลข กรณีศึกษา ข้อมูลอุตสาหกรรม และแหล่งอ้างอิงทั้งหมดต้องอยู่ในช่วงปี **${getStage5RecencyWindow().rangeLabel}** เท่านั้น ห้ามใช้สถิติหรือเอกสารอ้างอิงที่เก่ากว่า 10 ปีเป็นข้อมูลหลัก (ยกเว้นทฤษฎีคลาสสิกหรือตัวบทกฎหมายหลักที่ยังบังคับใช้ซึ่งต้องเชื่อมโยงกับบริบทล่าสุดในช่วง ${getStage5RecencyWindow().rangeLabel})
- ใช้ **ตัวเลขอารบิกทั้งหมด (0–9)** ห้ามใช้เลขไทย (๐–๙) ในทุกส่วนของเอกสาร
- ปฏิบัติตาม **กติกาการจัดรูปแบบภาษาไทยสำหรับไฟล์ Word** อย่างเคร่งครัด: เคาะเว้นวรรค 1 เคาะระหว่างประโยค/ใจความ, หน้าและหลังคำภาษาอังกฤษหรือตัวเลข (เช่น "มาตรฐาน ISO 37301 จำนวน 6 ข้อ"), หน้าและหลังเครื่องหมาย \`ๆ\` (เช่น "ต่าง ๆ", "อื่น ๆ"), ด้านนอกวงเล็บ \`(...)\` และอัญประกาศ \`"..."\` โดยไม่เว้นด้านใน, และหน้าคำเชื่อม "อย่างไรก็ตาม", "นอกจากนี้", "ดังนั้น", "ทั้งนี้"
- **การจัดย่อหน้า:** เขียนแต่ละย่อหน้าความยาวไม่เกิน **4–6 บรรทัด** เพื่อไม่ให้ข้อความเป็นพืด (Wall of Text), **ห้ามตัดบรรทัด (Enter) กลางประโยค**, และเว้นบรรทัดว่างชัดเจนก่อนขึ้นหัวข้อหลัก (\`#\`, \`##\`)
- ใช้ภาษา **${config.communicationLanguage}** และระดับภาษาสำหรับกลุ่มเป้าหมาย: **${config.targetAudienceLanguage?.trim() || config.learnerAudience}** (ปรับสำนวนและตัวอย่างให้เข้าถึง **${config.learnerAudience}** อย่างแท้จริง)
- ออกแบบความลึกของเนื้อหา คำถามชวนคิด กรณีศึกษา และแบบฝึกหัดให้สอดคล้องกับ **Bloom's Taxonomy ระดับ: ${Array.isArray(config.bloomTaxonomyLevels) && config.bloomTaxonomyLevels.length > 0 ? config.bloomTaxonomyLevels.join(', ') : 'Understand, Apply, Analyze'}**
- เขียนเป็น Markdown ล้วนพร้อมจัดพิมพ์ A4 และส่งออก Word (.doc) ทันที (ใช้หัวข้อระดับ \`##\` และ \`###\` อย่างเป็นระบบ ไม่ต้องใส่หัวเรื่องส่วนซ้ำ)
- ห้ามเขียนคำทักทายหรือคำถามชวนคุยปิดท้าย ให้ส่งคืนเฉพาะเนื้อหาเอกสารประกอบการสอนฉบับเต็มของส่วนนี้`;

  const { text: markdown, groundingSources } = await runGeminiCall(ai, prompt, {
    asJson: false,
    useGoogleSearch: true,
    stageLabel: `ขั้นตอนที่ 3: กำลังเขียนเนื้อหาฉบับเต็ม ส่วนที่ ${chapter.chapterNumber} (เป้าหมาย ~${chapter.targetPages} หน้า A4 / ≥ ${targetWords.toLocaleString()} คำ)...`,
    onStage,
  });

  let cleanedMarkdown = normalizeThaiAcademicMarkdown(
    markdown
      .replace(/^```(?:markdown|md)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim()
  );

  // Automatic depth-expansion guard so every single subtopic genuinely reaches >= 20 A4 pages (~7,500–9,500+ words across the 3 parts)
  const minPartWords = Math.max(2550, Math.round(chapter.targetPages * 370));
  let allGroundingSources = [...groundingSources];
  const initialWordCount = countThaiAndEnglishWords(cleanedMarkdown);

  if (initialWordCount < minPartWords) {
    const deficitWords = Math.max(1200, minPartWords - initialWordCount + 400);
    onStage?.(
      `ขั้นตอนที่ 3: ส่วนที่ ${chapter.chapterNumber} ได้ ${initialWordCount.toLocaleString()} คำ — กำลังขยายเนื้อหาเชิงลึกเพิ่มอีก ~${deficitWords.toLocaleString()} คำ เพื่อให้หัวข้อ "${targetSubtopic}" ครบไม่น้อยกว่า ${blueprint.targetPages} หน้า A4...`
    );

    const expansionTopicFocus =
      chapter.chapterNumber === 1
        ? 'บทเสริมเชิงลึกสำหรับบทที่ 1–2: การวิเคราะห์วิวัฒนาการทฤษฎีเชิงเปรียบเทียบ กรอบแนวคิดทางวิชาการเพิ่มเติม ตารางเปรียบเทียบแนวคิดหลายสำนัก และกรณีตัวอย่างประยุกต์ในบริบทองค์กรไทยและสากล'
        : chapter.chapterNumber === 2
          ? 'บทเสริมเชิงลึกสำหรับบทที่ 3–4: การเจาะลึกกลไกปฏิบัติการระดับองค์กร มาตรฐานสากลเทียบกับบริบทไทย ตารางวิเคราะห์ความเสี่ยงและมาตรการควบคุมเพิ่มเติม และแนวทางการแก้ปัญหาอุปสรรคในการนำไปใช้จริง'
          : 'บทเสริมเชิงลึกสำหรับบทที่ 5: กรณีศึกษาเชิงประยุกต์เพิ่มเติม (กรณีศึกษาที่ 3) ตารางเปรียบเทียบแนวทางตัดสินใจและข้อควรระวังในการปฏิบัติจริง พร้อมคำถามชวนคิดวิเคราะห์เชิงวิพากษ์ก่อนเข้าสู่ Workshop';

    const expansionPrompt = `${context}

# ภารกิจขยายความลึกของเนื้อหา ส่วนที่ ${chapter.chapterNumber} (เพื่อให้เอกสารหัวข้อ "${targetSubtopic}" มีความยาวจริงครบไม่น้อยกว่า ${blueprint.targetPages} หน้า A4)
เนื้อหาส่วนที่ ${chapter.chapterNumber} ที่เขียนไปแล้วมีความยาว ${initialWordCount.toLocaleString()} คำ ซึ่งยังไม่ถึงเกณฑ์เป้าหมาย ${minPartWords.toLocaleString()} คำของส่วนนี้
จงเขียน **เนื้อหาวิชาการเชิงลึกเพิ่มเติมอีกอย่างน้อย ${deficitWords.toLocaleString()} คำ** โดย:
1. โฟกัสที่: **${expansionTopicFocus}**
2. **ห้ามเขียนซ้ำ** หน้าปก ตารางแผนการสอน 90 นาที บทนำ หรือย่อหน้าเดิมที่เขียนไปแล้ว ให้ต่อยอดด้วยหัวข้อย่อยใหม่ระดับ \`###\` ที่ลงลึกในรายละเอียดมากขึ้นอย่างเป็นธรรมชาติ
3. ทุกหัวข้อย่อยใหม่ต้องเขียนอธิบายเชิงลึก **4–5 ย่อหน้าเต็ม** (แต่ละย่อหน้ายาวไม่เกิน **4–6 บรรทัด** ห้ามตัดบรรทัดกลางประโยค เคาะเว้นวรรคภาษาไทย-อังกฤษ-ตัวเลข-ไม้ยมก \`ต่าง ๆ\` และคำเชื่อมอย่างเคร่งครัด) พร้อมตารางเปรียบเทียบ Markdown Table อย่างน้อย 1 ตารางที่มีหัวคอลัมน์ภาษาไทยสื่อความหมายชัดเจน และ **คำอ้างอิงในเนื้อหาแบบ APA 7th Edition** (ห้ามใส่ป้าย CLO/LO/SLO ในหัวข้อ และห้ามใส่โค้ดหรือ Metadata)
4. ใช้ **ตัวเลขอารบิกทั้งหมด (0–9)** ห้ามแต่งเลขมาตราหรือกฎหมายเอง (หากไม่แน่ใจให้ใส่ \`[ตรวจสอบเลขมาตราเพิ่มเติม]\`) และ **ข้อมูล สถิติ กรณีศึกษา และแหล่งอ้างอิงทั้งหมดต้องทันสมัยไม่เกิน 10 ปีนับจากปีปัจจุบัน (${getStage5RecencyWindow().rangeLabel})**
5. ใช้ภาษา **${config.communicationLanguage}** ในระดับภาษา **${config.targetAudienceLanguage?.trim() || config.learnerAudience}** เหมาะกับ **${config.learnerAudience}** และสอดคล้องกับระดับ Bloom's Taxonomy (**${Array.isArray(config.bloomTaxonomyLevels) && config.bloomTaxonomyLevels.length > 0 ? config.bloomTaxonomyLevels.join(', ') : 'Understand, Apply, Analyze'}**) ส่งคืนเฉพาะเนื้อหา Markdown ล้วนโดยไม่มีคำทักทาย

# สรุปหัวข้อที่มีอยู่แล้วในส่วนที่ ${chapter.chapterNumber} (ห้ามเขียนซ้ำ):
${cleanedMarkdown.slice(0, 2600)}`;

    try {
      const expansionRes = await runGeminiCall(ai, expansionPrompt, {
        asJson: false,
        useGoogleSearch: true,
        stageLabel: `ขั้นตอนที่ 3: กำลังขยายความลึกส่วนที่ ${chapter.chapterNumber} เพิ่มเติม (~${deficitWords.toLocaleString()} คำ) ให้ครบ ≥ ${blueprint.targetPages} หน้า A4...`,
        onStage,
      });

      const cleanedExpansion = normalizeThaiAcademicMarkdown(
        expansionRes.text
          .replace(/^```(?:markdown|md)?\s*/i, '')
          .replace(/\s*```$/, '')
          .trim()
      );

      if (cleanedExpansion.length > 200) {
        if (chapter.isFinalSection) {
          // Insert expansion right before บทที่ 6 or บรรณานุกรม so Part 3 keeps exact logical order (Ch 5 -> Ch 6 -> Bibliography)
          const ch6Match = cleanedMarkdown.search(/^#{1,3}\s*(?:บทที่\s*6|ส่วนที่\s*6|6\.\s*กิจกรรม)/m);
          const bibMatch = cleanedMarkdown.search(/^#{1,3}\s*(?:บรรณานุกรม|เอกสารอ้างอิง|แหล่งอ้างอิง)/m);
          const insertIdx = ch6Match > 0 ? ch6Match : bibMatch > 0 ? bibMatch : -1;
          if (insertIdx > 0) {
            cleanedMarkdown = `${cleanedMarkdown.slice(0, insertIdx).trimEnd()}\n\n${cleanedExpansion}\n\n${cleanedMarkdown.slice(insertIdx).trimStart()}`;
          } else {
            cleanedMarkdown = `${cleanedMarkdown}\n\n${cleanedExpansion}`;
          }
        } else {
          cleanedMarkdown = `${cleanedMarkdown}\n\n${cleanedExpansion}`;
        }
      }

      if (expansionRes.groundingSources.length > 0) {
        const seenUris = new Set(allGroundingSources.map((s) => s.uri));
        for (const src of expansionRes.groundingSources) {
          if (!seenUris.has(src.uri)) {
            seenUris.add(src.uri);
            allGroundingSources.push(src);
          }
        }
      }
    } catch {
      // Keep original generated markdown cleanly if optional expansion pass encounters transient error
    }
  }

  // Extract figure slots from generated part; if model missed them, append 2 structured figure slots in exact new prompt format
  let placeholders = extractFigurePlaceholders(cleanedMarkdown, chapter.chapterNumber);
  if (placeholders.length === 0) {
    const figNumA = chapter.chapterNumber === 1 ? '1.1' : chapter.chapterNumber === 2 ? '3.1' : '5.1';
    const figNumB = chapter.chapterNumber === 1 ? '2.1' : chapter.chapterNumber === 2 ? '4.1' : '5.2';
    const fallbackSlot1 =
      `> **[ตำแหน่งวางภาพที่ ${figNumA}: แผนภาพโครงสร้างและแนวคิดหลักของ ${targetSubtopic}]**\n` +
      `> *คำบรรยายใต้ภาพ:* แผนภาพสรุปกรอบแนวคิดและองค์ประกอบหลักในส่วนที่ ${chapter.chapterNumber} ของหัวข้อ ${targetSubtopic}\n` +
      `> *คำค้นหาภาพ CC0 (Wikimedia Commons / Rawpixel / PxHere):* \`"modern academic conceptual framework diagram"\`\n` +
      `> *Prompt สำหรับสร้างภาพ (AI Image Prompt):* \`"Clean modern educational flat vector illustration of conceptual framework and core pillars, cool blue and light green palette, white background, no text"\``;
    const fallbackSlot2 =
      `> **[ตำแหน่งวางภาพที่ ${figNumB}: แผนผังกระบวนการและการประยุกต์ใช้ ${targetSubtopic}]**\n` +
      `> *คำบรรยายใต้ภาพ:* แผนผังแสดงลำดับขั้นตอนการทำงานและการประยุกต์ใช้ในกรณีศึกษาจริง\n` +
      `> *คำค้นหาภาพ CC0 (Wikimedia Commons / Rawpixel / PxHere):* \`"business workflow process diagram flat vector"\`\n` +
      `> *Prompt สำหรับสร้างภาพ (AI Image Prompt):* \`"Clean modern educational flat vector illustration of step-by-step analytical workflow and decision process, cool blue and light green palette, white background, no text"\``;
    cleanedMarkdown = `${cleanedMarkdown}\n\n${fallbackSlot1}\n\n${fallbackSlot2}`;
    placeholders = extractFigurePlaceholders(cleanedMarkdown, chapter.chapterNumber);
  }

  // Generate publication-grade SVG academic vector illustrations in parallel for every figure in this part (cap at 3 per part -> 4-6 total)
  const figuresToRender = placeholders.slice(0, 3);
  onStage?.(
    `ขั้นตอนที่ 3: เขียนเนื้อหาส่วนที่ ${chapter.chapterNumber} เสร็จแล้ว กำลังสร้างภาพประกอบวิชาการ ${figuresToRender.length} ภาพ...`
  );

  // Assign distinct, topic-matched studio layouts across all figures in this part (and varied across parts 1-3)
  const usedPartLayouts: Stage5InfographicLayout[] = [];
  const plannedFigures = figuresToRender.map((fig, idx) => {
    const globalFigureIdx = (chapter.chapterNumber - 1) * 2 + idx;
    const preferredLayout = pickDiverseStage5Layout(fig.title, fig.caption, globalFigureIdx, usedPartLayouts);
    const avoidLayouts = [...usedPartLayouts];
    usedPartLayouts.push(preferredLayout);
    return { fig, globalFigureIdx, preferredLayout, avoidLayouts };
  });

  const illustrations = await Promise.all(
    plannedFigures.map(({ fig, globalFigureIdx, preferredLayout, avoidLayouts }) =>
      generateSingleIllustration({
        figureId: fig.figureId,
        title: fig.title,
        caption: fig.caption,
        cc0Keywords: fig.cc0Keywords,
        cc0Source: fig.cc0Source,
        aiImagePrompt: fig.aiImagePrompt,
        courseLabel: config.courseLabel,
        weekLabel: config.weekLabel,
        subtopicTitle: targetSubtopic,
        chapterTitle: chapter.title,
        preferredLayout,
        avoidLayouts,
        figureIndex: globalFigureIdx,
      })
    )
  );

  // Strip all AI image prompt lines, CC0 keywords, raw code/HTML, noisy metadata, pre-chapter admin,
  // and CLO/LO/SLO tags from headings AFTER extracting figure specs — converting slots cleanly to [[FIGURE:X.X|Title]]
  const learnerCleanMarkdown = sanitizeStage5LearnerMarkdown(cleanedMarkdown, {
    groundingSources: chapter.isFinalSection ? allGroundingSources : [],
    preserveFigureMarkers: true,
    stripPreChapterAdmin: true,
    keepAlignmentNoteLines: false,
  });

  return {
    number: chapter.chapterNumber,
    title: stripCloTagsFromHeading(normalizeThaiDigitsToArabic(chapter.title)),
    markdown: learnerCleanMarkdown,
    targetPages: chapter.targetPages,
    wordCount: countThaiAndEnglishWords(learnerCleanMarkdown),
    illustrations,
    groundingSources: allGroundingSources.length > 0 ? allGroundingSources : undefined,
  };
}
