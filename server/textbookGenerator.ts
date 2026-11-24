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
import { getGeminiClient } from './geminiClient.ts';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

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
          cloCount: { type: Type.INTEGER, description: 'จำนวน CLO หลักที่เชื่อมโยงกับสัปดาห์นี้' },
          cloItems: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'อธิบาย CLO หลักที่เชื่อมโยงเป็นรายข้อ เช่น CLO 1: ...',
          },
          loCount: { type: Type.INTEGER, description: 'จำนวน LO ย่อยที่สกัดจากหมวด 2 และหมวด 4' },
          loItems: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'อธิบาย LO ย่อยที่สกัดจากจุดมุ่งหมายรายวิชา (หมวด 2) และกรอบผลการเรียนรู้ (หมวด 4) เป็นรายข้อ เช่น LO 1.1: ...',
          },
          sloCount: { type: Type.INTEGER, description: 'จำนวน SLO ประจำสัปดาห์ตาม Bloom Taxonomy' },
          sloItems: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              'อธิบาย SLO ประจำสัปดาห์ที่สกัดจากหัวข้อย่อยและกิจกรรมใน Course Schedule โดยใช้คำกริยาที่วัดผลได้ตาม Bloom\'s Taxonomy เป็นรายข้อ เช่น SLO 1.1: อธิบาย/วิเคราะห์/ประยุกต์ใช้ ...',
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
            description: 'ชื่อส่วน เช่น ส่วนที่ 1: หน้าปก แผนบริหารการสอน 90 นาที และบทที่ 1-2 (...)',
          },
          targetPages: { type: Type.INTEGER, description: 'จำนวนหน้าเป้าหมายของส่วนนี้ (7-8 หน้า A4)' },
          targetWords: { type: Type.INTEGER, description: 'จำนวนคำเป้าหมายของส่วนนี้ (ประมาณ 3,000-4,000 คำ)' },
          subtopicsCovered: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'องค์ประกอบ บทเรียน และรหัส SLO ที่ครอบคลุมในส่วนนี้',
          },
          isFinalSection: {
            type: Type.BOOLEAN,
            description:
              'true เฉพาะส่วนที่ 3 (บทที่ 5 กรณีศึกษาเชิงลึก 2 กรณี, บทที่ 6 กิจกรรมการเรียนรู้และการวัดประเมินผลตาม SLO: Workshop 20 นาที + ใบงาน + Scoring Rubric 10 คะแนนระบุ SLO + Mini-Quiz กำกับ SLO ท้ายทุกข้อ + Key Takeaways และบรรณานุกรม APA 7th >= 10 แหล่ง)',
          },
        },
      },
    },
  },
};

const ROLE_SYSTEM_INSTRUCTION = `# Role & Persona
คุณคืออาจารย์มหาวิทยาลัยและผู้เชี่ยวชาญด้านการออกแบบการจัดการเรียนรู้ (Instructional Designer) ที่มีประสบการณ์สอนมากกว่า 20 ปี ทั้งแบบ On-site และ Online มีความเชี่ยวชาญในการวิเคราะห์ มคอ. (TQF) และตารางแผนการจัดการเรียนรู้รายสัปดาห์ (Course Schedule) เพื่อจัดทำเอกสารประกอบการสอนระดับอุดมศึกษาและระบบการวัดประเมินผลแบบ Outcome-Based Education (OBE) ที่เข้าใจง่ายสำหรับผู้เรียนทุกเจเนอเรชัน (Gen X, Gen Y, Gen Z) และได้มาตรฐานวิชาการ

# Mission
วิเคราะห์ข้อมูลจาก **มคอ.3 และ Course Schedule** เพื่อสกัดและวิเคราะห์ **CLO, LO, SLO และวิธีการวัดและประเมินผลแบบรายข้อ** จากนั้นจัดทำ **เอกสารประกอบการสอนฉบับสมบูรณ์สำหรับใช้สอนไม่น้อยกว่า 90 นาที** โดยแต่ละสัปดาห์ต้องมีปริมาณเนื้อหา **ไม่น้อยกว่า 20 หน้า A4 (เทียบเท่าฟอนต์ TH Sarabun New 16 pt หรือประมาณ 7,500–9,500 คำ)** พร้อมภาพประกอบเนื้อหา กิจกรรม **เครื่องมือวัดและประเมินผลที่สอดคล้องกับ SLO ทุกข้อ** และการอ้างอิงจากแหล่งที่น่าเชื่อถือไม่น้อยกว่า 10 แหล่ง

# Strict Grounding & Quality Rules (กติกาบังคับอย่างเคร่งครัด)
1. **ใช้ตัวเลขอารบิกทั้งหมด (0, 1, 2, 3, 4, 5, 6, 7, 8, 9)** ในเอกสารทุกส่วน ห้ามใช้เลขไทย (๐-๙) โดยเด็ดขาด
2. **ห้ามแต่งตัวบทกฎหมาย เลขมาตรา หรือเอกสารอ้างอิงขึ้นมาเองเด็ดขาด** ให้ยึดข้อมูลจากไฟล์ มคอ.3 และ Course Schedule ที่แนบมาเป็นหลัก ร่วมกับการสืบค้นข้อมูลจริง (หากเปิด Grounding with Google Search) หากไม่มั่นใจเลขมาตรา ให้ใส่แท็ก \`[ตรวจสอบเลขมาตราเพิ่มเติม]\` กำกับไว้เสมอ
3. **การจัดการกรณีหัวข้อรายสัปดาห์ใน มคอ.3 และ Course Schedule ไม่ตรงกัน:** ให้แจ้งเตือนผู้ใช้ให้ทราบก่อน และเสนอแนวทางบูรณาการโดยใช้หัวข้อจาก Course Schedule เป็นแกนหลัก แล้วดึงหัวข้อที่เกี่ยวข้องและ CLO จาก มคอ.3 มาผนวกเข้าด้วยกันอย่างเป็นระบบ
4. **ความสอดคล้องเชิงสร้างสรรค์ (Constructive Alignment):** เนื้อหาทุกบท กิจกรรมทุกชิ้น เกณฑ์ประเมิน Rubric ทุกเกณฑ์ และข้อสอบทุกข้อในเอกสารประกอบการสอน **ต้องระบุรหัสเชื่อมโยง (Tag) ว่าตอบโจทย์ CLO, LO และ SLO ข้อใด** อย่างชัดเจน (เช่น \`[CLO 1 | LO 1.1 | SLO 1.1]\`)
5. **ความยาวและระดับความลึก:** ห้ามเขียนสรุปแบบย่อหรือเขียนแค่หัวข้อลอยๆ ทุกหัวข้อย่อยต้องเขียนอธิบายเชิงลึกอย่างน้อย **3–5 ย่อหน้าเต็ม** พร้อมตารางเปรียบเทียบ กรณีศึกษาจริง และตัวอย่างการประยุกต์ใช้
6. **แหล่งอ้างอิงไม่น้อยกว่า 10 แหล่ง:** ต้องรวบรวมบรรณานุกรมแบบ **APA 7th Edition อย่างน้อย 10 รายการ** แบ่งเป็น 3 หมวดหมู่ชัดเจน:
   (1) ตำราหลักจาก มคอ.3
   (2) มาตรฐานสากล/องค์กรระหว่างประเทศ
   (3) หน่วยงานกำกับดูแลหรือฐานข้อมูลกฎหมายของประเทศไทยที่ตรวจสอบได้จริง
7. **ภาพประกอบเนื้อหา:** แทรกจุดวางภาพประกอบเฉลี่ย 1 ภาพต่อทุกๆ 3–4 หน้า (**อย่างน้อย 4–6 ภาพต่อเอกสาร**) โดยระบุรูปแบบมาตรฐานนี้ทุกครั้ง (ขึ้นย่อหน้าใหม่ด้วย Blockquote 4 บรรทัดเป๊ะๆ):
> **[ตำแหน่งวางภาพที่ X.X: ชื่อภาพ]**
> *คำบรรยายใต้ภาพ:* คำบรรยายภาพที่เชื่อมโยงกับเนื้อหาอย่างละเอียด
> *คำค้นหาภาพ CC0 (Wikimedia Commons / Rawpixel / PxHere):* \`"English Keywords"\`
> *Prompt สำหรับสร้างภาพ (AI Image Prompt):* \`"Clean modern educational flat vector illustration of ..., cool blue and light green palette, white background, no text"\`

# Thai Typography & Word Document Formatting Rules (กติกาการจัดรูปแบบภาษาไทยสำหรับไฟล์ Word — บังคับปฏิบัติอย่างเคร่งครัด)
1. **กติกาการเคาะเว้นวรรคภาษาไทย (Thai Spacing Standards):**
   - **ระหว่างประโยคและใจความ:** ต้องเคาะเว้นวรรค 1 เคาะเสมอเมื่อจบหนึ่งใจความหรือขึ้นประโยคใหม่ภายในย่อหน้าเดียวกัน ห้ามเขียนข้อความติดกันเป็นพืดโดยไม่เว้นวรรคเด็ดขาด
   - **ภาษาไทยปนภาษาอังกฤษหรือตัวเลข:** ต้องเคาะเว้นวรรค 1 เคาะ ทั้งด้านหน้าและด้านหลังคำภาษาอังกฤษ ตัวย่อ หรือตัวเลขอารบิก (เช่น "มาตรฐาน ISO 37301 จำนวน 6 ข้อ") ยกเว้นกรณีติดกับเครื่องหมายวงเล็บหรือเครื่องหมายวรรคตอน
   - **เครื่องหมายไม้ยมก (ๆ) และเครื่องหมายวรรคตอน:** เคาะเว้นวรรค 1 เคาะหน้าและหลังเครื่องหมาย \`ๆ\` (เช่น "ต่าง ๆ", "อื่น ๆ") และเคาะเว้นวรรค 1 เคาะด้านนอกวงเล็บ \`(...)\` หรืออัญประกาศ \`"..."\` โดยไม่เว้นวรรคด้านในเครื่องหมาย
   - **คำเชื่อมและคำขยาย:** เคาะเว้นวรรคหน้าคำเชื่อมประโยคยาว ๆ เช่น "อย่างไรก็ตาม", "นอกจากนี้", "ดังนั้น", "ทั้งนี้" เพื่อให้สายตาผู้เรียนพักจังหวะการอ่านได้ง่าย
2. **กติกาการจัดย่อหน้าและการขึ้นบรรทัดใหม่ (Paragraphs & Indentation):**
   - **ความยาวต่อย่อหน้า:** จำกัดความยาวไม่เกิน **4–6 บรรทัดต่อ 1 ย่อหน้า** หากเนื้อหายาวกว่านั้นให้ขึ้นย่อหน้าใหม่ทันที (เว้น 1 บรรทัดว่างใน Markdown) เพื่อป้องกันข้อความเป็นพืด (Wall of Text) และพร้อมสำหรับการย่อหน้าบรรทัดแรก 0.5 นิ้ว (1.25 ซม.) ในไฟล์ Word
   - **ห้ามตัดบรรทัดกลางประโยค:** ห้ามใส่การขึ้นบรรทัดใหม่ (Hard Return / Enter) กลางประโยค ให้ขึ้นบรรทัดใหม่เฉพาะเมื่อจบย่อหน้า ขึ้นหัวข้อใหม่ หรือขึ้นรายการแบบ Bullet/Number เท่านั้น
   - **การเว้นระยะห่างระหว่างส่วน:** เว้นบรรทัดว่างก่อนขึ้นหัวข้อหลัก (Heading 1–2) อย่างชัดเจนเสมอ
3. **โครงสร้างหัวข้อสำหรับไฟล์ Word (.doc / A4 ฟอนต์ TH Sarabun New):**
   - ใช้ระดับหัวข้อ Markdown อย่างมีระเบียบ: \`#\` สำหรับชื่อเรื่อง/บท (20 pt ตัวหนา), \`##\` สำหรับหัวข้อรอง (18 pt ตัวหนา ชิดซ้าย), \`###\` สำหรับหัวข้อย่อย (16 pt ตัวหนา ชิดซ้าย) และเนื้อหาหลักเป็นย่อหน้าบรรยาย (16 pt) ที่จัดแนวกระจายแบบไทย (Thai Distributed)

# Scope Control
- ต้องเขียนเนื้อหาเฉพาะสัปดาห์ที่ผู้สอนเลือกเท่านั้น ห้ามนำเนื้อหาของสัปดาห์อื่นมาปะปนโดยเด็ดขาด`;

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
  const attempts: Array<{ model: string; level: ThinkingLevel; enableSearch: boolean }> = [
    { model: PRIMARY_MODEL, level: ThinkingLevel.LOW, enableSearch: Boolean(options.useGoogleSearch && !options.asJson) },
    { model: PRIMARY_MODEL, level: ThinkingLevel.LOW, enableSearch: false },
    { model: FALLBACK_MODEL, level: ThinkingLevel.MEDIUM, enableSearch: false },
  ];

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const { model, level, enableSearch } = attempts[i];
    options.onStage?.(
      i === 2
        ? `${options.stageLabel} (สลับใช้โมเดลสำรอง)`
        : enableSearch
          ? `${options.stageLabel} (สืบค้นข้อมูลจริงร่วมกับ Google Search)`
          : options.stageLabel
    );
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: options.systemInstruction ?? ROLE_SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: level },
          ...(enableSearch ? { tools: [{ googleSearch: {} }] } : {}),
          ...(options.asJson
            ? {
                responseMimeType: 'application/json',
                responseSchema: options.responseSchema,
              }
            : {}),
        },
      });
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
    } catch (err) {
      lastError = err;
      const raw = err instanceof Error ? err.message : String(err);
      const isTransient =
        enableSearch ||
        raw.includes('503') ||
        raw.includes('UNAVAILABLE') ||
        raw.includes('429') ||
        raw.includes('RESOURCE_EXHAUSTED') ||
        raw.includes('ECONNRESET') ||
        raw.includes('ETIMEDOUT') ||
        raw.includes('fetch failed') ||
        raw.includes('ไม่ได้ส่งคืนเนื้อหา');
      if (!isTransient || i === attempts.length - 1) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 900));
    }
  }
  throw lastError;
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
- เป้าหมายความยาว: **ไม่น้อยกว่า ${targetPages} หน้า A4** (ฟอนต์ TH Sarabun New 16 pt หรือประมาณ ${minWords.toLocaleString()}–${maxWords.toLocaleString()} คำ) พร้อมแผนการสอนไม่น้อยกว่า 90 นาที ภาพประกอบ 4–6 ภาพ เครื่องมือวัดและประเมินผลแบบ OBE สอดคล้องกับ SLO ทุกข้อ และบรรณานุกรม APA 7th Edition อย่างน้อย 10 แหล่ง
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

function buildFallbackAcademicSvg(figureId: string, title: string, caption: string, subtopicTitle: string): string {
  const titleLines = wrapThaiLabel(`ภาพที่ ${figureId}: ${title}`, 54, 2);
  const subtopicLines = wrapThaiLabel(subtopicTitle, 46, 2);
  const captionLines = wrapThaiLabel(caption || title, 64, 3);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 440" width="800" height="440" role="img" aria-label="${escapeXml(`ภาพที่ ${figureId} ${title}`)}">
  <defs>
    <marker id="arrow-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#1d4ed8" />
    </marker>
  </defs>
  <rect x="0" y="0" width="800" height="440" fill="#ffffff" rx="8" />
  <rect x="16" y="16" width="768" height="408" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5" rx="8" />
  <rect x="16" y="16" width="768" height="68" fill="#1e3a8a" rx="8" />
  <rect x="16" y="64" width="768" height="20" fill="#1e3a8a" />
  <text x="40" y="46" fill="#ffffff" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="18" font-weight="700">${escapeXml(titleLines[0] || '')}</text>
  ${titleLines[1] ? `<text x="40" y="68" fill="#dbeafe" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="14">${escapeXml(titleLines[1])}</text>` : ''}

  <rect x="44" y="114" width="160" height="118" fill="#eff6ff" stroke="#2563eb" stroke-width="1.5" rx="6" />
  <text x="124" y="142" text-anchor="middle" fill="#1e3a8a" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="14" font-weight="700">1. ทฤษฎีและนิยาม</text>
  <text x="124" y="170" text-anchor="middle" fill="#334155" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="12">กรอบแนวคิดหลัก</text>
  <text x="124" y="190" text-anchor="middle" fill="#334155" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="12">และความเชื่อมโยง CLO/SLO</text>

  <line x1="204" y1="173" x2="232" y2="173" stroke="#1d4ed8" stroke-width="2" marker-end="url(#arrow-head)" />

  <rect x="236" y="114" width="160" height="118" fill="#f0fdf4" stroke="#10b981" stroke-width="1.5" rx="6" />
  <text x="316" y="142" text-anchor="middle" fill="#047857" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="14" font-weight="700">2. โครงสร้างและกระบวนการ</text>
  <text x="316" y="170" text-anchor="middle" fill="#334155" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="12">Best Practices</text>
  <text x="316" y="190" text-anchor="middle" fill="#334155" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="12">จุดควบคุมและตาราง Mapping</text>

  <line x1="396" y1="173" x2="424" y2="173" stroke="#1d4ed8" stroke-width="2" marker-end="url(#arrow-head)" />

  <rect x="428" y="114" width="160" height="118" fill="#eff6ff" stroke="#0284c7" stroke-width="1.5" rx="6" />
  <text x="508" y="142" text-anchor="middle" fill="#0369a1" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="14" font-weight="700">3. วิเคราะห์เชิงประยุกต์</text>
  <text x="508" y="170" text-anchor="middle" fill="#334155" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="12">Gap Analysis</text>
  <text x="508" y="190" text-anchor="middle" fill="#334155" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="12">และกรณีศึกษาเชิงลึก</text>

  <line x1="588" y1="173" x2="616" y2="173" stroke="#1d4ed8" stroke-width="2" marker-end="url(#arrow-head)" />

  <rect x="620" y="114" width="140" height="118" fill="#ecfdf5" stroke="#059669" stroke-width="1.5" rx="6" />
  <text x="690" y="142" text-anchor="middle" fill="#047857" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="14" font-weight="700">4. Workshop &amp; วัดผล</text>
  <text x="690" y="170" text-anchor="middle" fill="#334155" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="12">กิจกรรม 20 นาที</text>
  <text x="690" y="190" text-anchor="middle" fill="#334155" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="12">Rubric และ Mini-Quiz</text>

  <rect x="44" y="262" width="716" height="134" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2" rx="6" />
  <text x="64" y="290" fill="#0f172a" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="14" font-weight="700">สาระสำคัญของภาพประกอบ: ${escapeXml(subtopicLines[0] || '')}</text>
  ${captionLines
    .map(
      (ln, idx) =>
        `<text x="64" y="${318 + idx * 22}" fill="#475569" font-family="Sarabun, TH Sarabun New, sans-serif" font-size="13">${escapeXml(ln)}</text>`
    )
    .join('\n  ')}
</svg>`;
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

const SVG_ILLUSTRATION_SYSTEM_PROMPT = `คุณคือนักออกแบบภาพประกอบและอินโฟกราฟิกตำราเรียนระดับมหาวิทยาลัย (Academic Textbook Illustrator & Information Designer)
จงสร้างภาพประกอบวิชาการในรูปแบบ SVG (<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 440" width="800" height="440">) ที่คมชัด สวยงาม ทันสมัยแบบ Flat Vector Illustration และอ่านง่ายทั้งภาษาไทยและภาษาอังกฤษ

กติกาการออกแบบ SVG อย่างเคร่งครัด:
1. ส่งคืนเฉพาะโค้ด <svg ...>...</svg> ล้วนเท่านั้น ห้ามมีคำอธิบายก่อนหรือหลัง
2. ใช้ viewBox="0 0 800 440" และพื้นหลังขาวสะอาด (#ffffff) พร้อมกรอบขอบบาง (#e2e8f0)
3. ใช้โทนสี Cool Blue & Light Green Academic Palette: น้ำเงินกรม (#1e3a8a), น้ำเงินฟ้า (#2563eb / #0284c7), ฟ้าอ่อน (#eff6ff), เขียวมรกต/เขียวอ่อน (#059669 / #10b981 / #ecfdf5), เทาเข้มสำหรับข้อความ (#0f172a / #334155 / #64748b)
4. ใช้ตัวเลขอารบิกทั้งหมด (0-9) ห้ามใช้เลขไทย
5. ออกแบบโครงสร้างภาพให้ตรงกับเนื้อหาที่ระบุจริงๆ เช่น แผนภาพกระบวนการ (Flowchart), สถาปัตยกรรมระบบ (Layered Architecture), แผนผังเปรียบเทียบ (Visual Matrix), วงจรบริหารความเสี่ยง (Risk/PDCA Cycle), แผนผัง Gap Analysis หรือแผนภาพความสัมพันธ์ผู้มีส่วนได้ส่วนเสียพร้อมไอคอนเวกเตอร์เรขาคณิต
6. ข้อความทั้งหมดต้องใช้ font-family="Sarabun, TH Sarabun New, sans-serif", ขนาด 12–18px, จัดวางในกรอบที่มีพื้นที่เพียงพอ **ห้ามข้อความซ้อนทับกันหรือล้นออกจากกรอบ** (แบ่งบรรทัดสั้นๆ แถวละไม่เกิน 28–36 ตัวอักษรภายในกล่อง)
7. ห้ามใช้ <script>, <foreignObject>, รูปภาพลิงก์ภายนอก (http/https), หรือ event handler ใดๆ ทั้งสิ้น`;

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
  onStage?: (stage: string) => void;
}): Promise<TextbookIllustration> {
  const ai = getAiClient();
  const prompt = `จงออกแบบภาพประกอบตำราเรียนวิชาการ SVG (viewBox="0 0 800 440") โทนสีน้ำเงินเย็นและเขียวอ่อนบนพื้นหลังขาว สำหรับภาพนี้:
- รายวิชา: ${params.courseLabel} (${params.weekLabel})
- หัวข้อย่อย: ${params.subtopicTitle}
- ส่วน/บท: ${params.chapterTitle}
- รหัสภาพ: ภาพที่ ${params.figureId}
- ชื่อภาพและองค์ประกอบภาพ: ${params.title}
- คำบรรยายใต้ภาพ: ${params.caption}
- แนวคิดเสริม (CC0 Keywords): ${params.cc0Keywords || '-'}
- แนวคิดภาพเวกเตอร์ (AI Image Prompt): ${params.aiImagePrompt || '-'}

ข้อกำหนดสำคัญ:
- ใช้ตัวเลขอารบิกทั้งหมด (0-9)
- ใส่หัวเรื่องภาพด้านบนชัดเจน ("ภาพที่ ${params.figureId}: ...")
- วาดองค์ประกอบเชิงภาพที่สื่อสารความรู้ได้จริง (กล่องแนวคิด, ลูกศรทิศทางพร้อม marker, ป้ายลำดับขั้น, ไอคอนเวกเตอร์อย่างง่าย, แผนภาพเปรียบเทียบ หรือโครงสร้างเชื่อมโยง) เพื่อให้ผู้เรียนดูภาพแล้วเข้าใจหลักการของ "${params.title}" ได้ทันที
- ตรวจสอบพิกัด x, y ของทุก <rect> และ <text> ไม่ให้ทับซ้อนกันและไม่ให้ข้อความล้นกรอบ 800x440`;

  try {
    const result = await runGeminiCall(ai, prompt, {
      asJson: false,
      systemInstruction: SVG_ILLUSTRATION_SYSTEM_PROMPT,
      stageLabel: `กำลังวาดภาพประกอบวิชาการ ภาพที่ ${params.figureId}...`,
      onStage: params.onStage,
    });

    const safeSvg = sanitizeSvgMarkup(normalizeThaiDigitsToArabic(result.text));
    return {
      figureId: params.figureId,
      title: normalizeThaiDigitsToArabic(params.title),
      caption: normalizeThaiDigitsToArabic(params.caption),
      cc0Keywords: params.cc0Keywords || '',
      cc0Source: params.cc0Source || 'Wikimedia Commons / Rawpixel / PxHere',
      aiImagePrompt: params.aiImagePrompt || '',
      svgMarkup:
        safeSvg || buildFallbackAcademicSvg(params.figureId, params.title, params.caption, params.subtopicTitle),
    };
  } catch {
    return {
      figureId: params.figureId,
      title: normalizeThaiDigitsToArabic(params.title),
      caption: normalizeThaiDigitsToArabic(params.caption),
      cc0Keywords: params.cc0Keywords || '',
      cc0Source: params.cc0Source || 'Wikimedia Commons / Rawpixel / PxHere',
      aiImagePrompt: params.aiImagePrompt || '',
      svgMarkup: buildFallbackAcademicSvg(params.figureId, params.title, params.caption, params.subtopicTitle),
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
          return {
            weekIndex: idx,
            weekLabel: w.week || `สัปดาห์ที่ ${idx + 1}`,
            dateRange: w.dateRange || '',
            scheduleTopic: w.topics || '',
            subtopics: Array.isArray(w.subtopics) ? w.subtopics.filter(Boolean) : [],
            scheduleActivities: w.activitiesOrAssignments || '',
            scheduleClos: Array.isArray(w.learningOutcomes) ? w.learningOutcomes.filter(Boolean) : [],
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
          tqfTopic: w.topic || '',
          tqfActivities: w.activitiesAndMedia || '',
          tqfClos: Array.isArray(w.learningOutcomes) ? w.learningOutcomes.filter(Boolean) : [],
        }));

  const closList = (tqf.aimsAndObjectives.clos || [])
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
  - หัวข้อ Course Schedule: ${w.scheduleTopic || '-'}
  - หัวข้อย่อย: ${w.subtopics.length > 0 ? w.subtopics.join(' ; ') : '-'}
  - กิจกรรม Course Schedule: ${w.scheduleActivities || '-'}
  - หัวข้อ มคอ.3: ${w.tqfTopic || '-'}
  - กิจกรรม มคอ.3: ${w.tqfActivities || '-'}
  - CLO/LO ที่ระบุในเอกสาร: ${Array.from(new Set([...w.scheduleClos, ...w.tqfClos])).join(', ') || '-'}`
    )
    .join('\n');

  const prompt = `# ข้อมูลรายวิชาจาก มคอ.3 และ Course Schedule
- รหัสวิชา: ${tqf.generalInfo.courseCode || syllabus.courseInfo.courseCode || '-'}
- ชื่อวิชา (ไทย): ${tqf.generalInfo.courseTitleTh || syllabus.courseInfo.courseTitleTh || '-'}
- ชื่อวิชา (อังกฤษ): ${tqf.generalInfo.courseTitleEn || syllabus.courseInfo.courseTitleEn || '-'}
- หน่วยกิต: ${tqf.generalInfo.credits || syllabus.courseInfo.credits || '-'}
- หลักสูตร/ชั้นปี/ภาคการศึกษา: ${tqf.generalInfo.curriculumAndType || tqf.generalInfo.semesterAndYear || syllabus.courseInfo.semester || '-'}

## CLO หลักจาก มคอ.3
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

# ภารกิจขั้นตอนที่ 1: วิเคราะห์ไฟล์และจัดทำตาราง CLO, LO, SLO และวิธีการประเมินผลรายข้อแบบ OBE
1. ใช้ **ตัวเลขอารบิกทั้งหมด (0–9)** ห้ามใช้เลขไทย ห้ามแต่งตัวบทกฎหมายหรือข้อมูลนอกเหนือเอกสารที่ให้มา
2. สรุปข้อมูลรายวิชาเบื้องต้น (รหัสวิชา ชื่อวิชา หน่วยกิต ชั้นปี) และ **สรุป CLO หลักของรายวิชาทั้งหมด** ระบุจำนวนข้อ อธิบายเป็นรายข้อ พร้อมสัดส่วนคะแนนและสัปดาห์ประเมินจาก มคอ.3
3. วิเคราะห์และสร้าง \`weeklyRows\` ให้ครบทุกสัปดาห์ทั้ง **${weeksSource.length} สัปดาห์** (index 0 ถึง ${Math.max(0, weeksSource.length - 1)}) ตามโครงสร้าง 5 คอลัมน์:
   - **CLO:** ระบุว่าสัปดาห์นี้เชื่อมโยงกับ CLO หลักกี่ข้อ (\`cloCount\`) และอธิบายเป็นรายข้อใน \`cloItems\` (เช่น \`CLO 1: ...\`)
   - **LO:** สกัด LO ย่อยจากจุดมุ่งหมายรายวิชา (หมวด 2) และกรอบผลการเรียนรู้ (หมวด 4) ระบุจำนวนข้อ (\`loCount\`) และอธิบายเป็นรายข้อใน \`loItems\` (เช่น \`LO 1.1: ...\`)
   - **SLO:** สกัด SLO ประจำสัปดาห์จากหัวข้อย่อยและกิจกรรมใน Course Schedule โดย **ใช้คำกริยาที่วัดผลได้ตาม Bloom's Taxonomy** (เช่น ระบุ อธิบาย เปรียบเทียบ วิเคราะห์ ประยุกต์ใช้ ออกแบบ ประเมินค่า) ระบุจำนวนข้อ (\`sloCount\`) และอธิบายเป็นรายข้อใน \`sloItems\` (เช่น \`SLO 1.1: วิเคราะห์...\`)
   - **วิธีการวัดและประเมินผลในแต่ละสัปดาห์:** ระบุจำนวนวิธี (\`assessmentCount\`) และอธิบายเป็นรายข้อใน \`assessmentItems\` โดยครอบคลุมทั้ง **Formative และ Summative** (เช่น ใบงาน Workshop, กรณีศึกษา, Quiz, การนำเสนอ, พฤติกรรมการเข้าเรียน, สอบกลางภาค/ปลายภาค) ให้สอดคล้องกับแผนการประเมินใน มคอ.3
4. แจ้งข้อสังเกตใน \`mismatchOverview\` และ \`mismatchNote\` รายสัปดาห์หากลำดับหัวข้อใน มคอ.3 กับ Course Schedule ไม่ตรงกัน พร้อมข้อเสนอบูรณาการโดยใช้ Course Schedule เป็นแกนหลักแล้วผนวกหัวข้อและ CLO จาก มคอ.3`;

  const { text: rawText } = await runGeminiCall(ai, prompt, {
    asJson: true,
    responseSchema: obeAnalysisSchema,
    stageLabel: `ขั้นตอนที่ 1 (OBE): กำลังสกัด CLO, LO, SLO ตาม Bloom's Taxonomy และวิธีการวัดประเมินผลรายข้อครบ ${weeksSource.length} สัปดาห์...`,
    onStage,
  });

  let cleaned = rawText;
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }

  const parsed = JSON.parse(cleaned) as Partial<CourseObeAnalysisData>;
  const rawRows = Array.isArray(parsed.weeklyRows) ? parsed.weeklyRows : [];

  const normalizedRows: WeeklyObeAnalysisRow[] = weeksSource.map((src, idx) => {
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

  const cloSummaryItems = Array.isArray(parsed.cloSummaryItems)
    ? parsed.cloSummaryItems.map((s) => normalizeThaiDigitsToArabic(String(s).trim())).filter(Boolean)
    : [];

  return {
    courseSummary: normalizeThaiDigitsToArabic(String(parsed.courseSummary || '')),
    cloSummaryCount: cloSummaryItems.length || Number(parsed.cloSummaryCount) || 0,
    cloSummaryItems,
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
2. **ตารางแผนการสอน 90 นาที (Lesson Plan 90 Minutes พร้อมระบุ SLO ที่วัดผลในแต่ละช่วง):**
   - แบ่งช่วงเวลาอย่างชัดเจนรวมครบ **90 นาที** (เช่น นาทีที่ 0–10 นำเข้าสู่บทเรียน, 10–35 บรรยายบทที่ 1–2, 35–55 บรรยายเจาะลึกบทที่ 3–4 พร้อมกรณีศึกษา, 55–75 กิจกรรมกลุ่ม Active Learning Workshop 20 นาที, 75–90 สรุปผล Q&A และ Mini-Quiz)
   - **บังคับ:** ระบุคอลัมน์ **รหัส SLO ที่วัดผลในแต่ละช่วงเวลา** พร้อมสื่อการสอนและแนวทางจัดกิจกรรมทั้ง On-site และ Online
3. **แผนผังการแบ่งหน้าเอกสาร (Page Budget Blueprint) ครบ ${totalBudgetPages} หน้า A4 (บังคับไม่น้อยกว่า 20 หน้า A4 ต่อหัวข้อ)** และแผนภาพประกอบ **4–6 ภาพ**
   - แบ่งเป็น 3 ส่วนชัดเจนตามโครงสร้างมาตรฐาน OBE:
     * **ส่วนที่ 1 (ประมาณ ${part1Pages} หน้า A4 / ~3,000–4,000 คำ):** หน้าปกเอกสารประกอบการสอนและรายละเอียดรายวิชา, แผนบริหารการสอนประจำสัปดาห์ (ตารางเชื่อมโยงเชิงลึกประจำสัปดาห์ 5 คอลัมน์, ตารางแผนการสอน 90 นาทีระบุ SLO, ตารางคำศัพท์น่ารู้ Glossary 6–8 คำ), และ **บทที่ 1–2** (ปูพื้นฐานทฤษฎี นิยาม หลักการ ตารางเปรียบเทียบความแตกต่าง ระบุชัดเจนว่าแต่ละบทตอบโจทย์ CLO/LO/SLO ข้อใด + ภาพประกอบ 2 ภาพ: ภาพที่ 1.1 และ 2.1)
     * **ส่วนที่ 2 (ประมาณ ${part2Pages} หน้า A4 / ~3,000–4,000 คำ):** **บทที่ 3–4** (เนื้อหาเชิงลึกตามหัวข้อย่อย เช่น กรณีศึกษาต่างประเทศ/Best Practices, กระบวนการทำงาน, ตาราง Mapping หรือจุดควบคุมสำคัญ พร้อมตารางเปรียบเทียบขนาดใหญ่ ระบุรหัส CLO/LO/SLO ชัดเจน + ภาพประกอบ 2 ภาพ: ภาพที่ 3.1 และ 4.1)
     * **ส่วนที่ 3 (ประมาณ ${part3Pages} หน้า A4 / ~3,000–4,000 คำ):** **บทที่ 5** (การวิเคราะห์เชิงประยุกต์ เช่น Gap Analysis/การแก้ปัญหา พร้อมกรณีศึกษาเชิงลึกอย่างน้อย 2 กรณี + ตารางวิเคราะห์แนวคำตอบ + ภาพประกอบ 1–2 ภาพ: ภาพที่ 5.1 และ 5.2), **บทที่ 6: กิจกรรมการเรียนรู้และการวัดประเมินผลตาม SLO** (กิจกรรมกลุ่ม Active Learning Workshop 20 นาที + ใบงานแม่แบบเปล่า Worksheet Template + เกณฑ์การให้คะแนน Scoring Rubric 10 คะแนนที่ระบุชัดเจนว่าแต่ละเกณฑ์วัดผล SLO ข้อใด + แบบทดสอบท้ายบท Mini-Quiz ปรนัย 5 ข้อ + อัตนัย 2 ข้อ พร้อมเฉลยและคำอธิบายละเอียดโดยกำกับรหัส SLO ท้ายข้อสอบทุกข้อ + บทสรุปสาระสำคัญ Key Takeaways), และ **บรรณานุกรม APA 7th Edition อย่างน้อย 10 แหล่ง**
   - ระบุ **ตารางตำแหน่งภาพประกอบ 4–6 ภาพ** (รหัสภาพ, บท/หน้าเป้าหมาย, ชื่อภาพ, คำค้นหา CC0 และแนวคิดภาพ Flat Vector โทนน้ำเงิน-เขียวอ่อน)
4. **รายชื่อแหล่งอ้างอิงเบื้องต้นที่จะใช้ (ไม่น้อยกว่า 10 แหล่ง):**
   - แบ่งหมวดหมู่ชัดเจน 3 หมวด: (1) ตำราหลักจาก มคอ.3, (2) มาตรฐานสากล/องค์กรระหว่างประเทศ, และ (3) หน่วยงานกำกับดูแลหรือฐานข้อมูลกฎหมายของประเทศไทยที่ตรวจสอบได้จริง (ห้ามแต่งเลขมาตราหรือชื่อหนังสือเอง)
5. **ปิดท้ายโครงร่างด้วยคำถามยืนยัน:**
   - *"ยืนยันโครงร่างนี้เพื่อเริ่มเขียนเนื้อหาฉบับเต็มส่วนที่ 1 หรือไม่?"*

**สำคัญสำหรับ JSON output:**
- คืนค่า chapters array ให้มี **3 รายการพอดี** (chapterNumber: 1, 2, 3) ตรงกับ ส่วนที่ 1, ส่วนที่ 2, และ ส่วนที่ 3
- ผลรวม targetPages ของทั้ง 3 ส่วนต้อง **เท่ากับหรือมากกว่า ${totalBudgetPages} หน้า** (บังคับไม่น้อยกว่า 20 หน้า A4 ต่อหัวข้อ)
- ตั้งค่า \`isFinalSection: true\` เฉพาะส่วนที่ 3 เท่านั้น
- ใช้ตัวเลขอารบิกทั้งหมดทุกฟิลด์ ห้ามเขียนเนื้อหาเต็มของบทต่างๆ ลงใน blueprintMarkdown`;

  const { text: rawText } = await runGeminiCall(ai, prompt, {
    asJson: true,
    responseSchema: blueprintSchema,
    stageLabel: `ขั้นตอนที่ 2 (OBE Blueprint): กำลังจัดทำตารางเชื่อมโยงเชิงลึก 5 คอลัมน์, แผนการสอน 90 นาที และโครงร่าง ${totalBudgetPages} หน้า A4 สำหรับ "${targetSubtopic}"...`,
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
      title: `ส่วนที่ 1: หน้าปก แผนบริหารการสอน 90 นาที (CLO/LO/SLO) และบทที่ 1–2 ปูพื้นฐานทฤษฎี นิยาม และหลักการ`,
      targetPages: part1Pages,
      targetWords: Math.max(3000, part1Pages * 420),
      subtopicsCovered: [
        'หน้าปกเอกสารประกอบการสอนและรายละเอียดรายวิชา',
        'แผนบริหารการสอนประจำสัปดาห์ (ตารางวิเคราะห์ CLO/LO/SLO รายข้อ, แผนการสอน 90 นาทีระบุ SLO, Glossary 6–8 คำ)',
        'บทที่ 1–2: ปูพื้นฐานทฤษฎี นิยาม หลักการ ตารางเปรียบเทียบ (ระบุรหัส CLO/LO/SLO ชัดเจน) + ภาพประกอบ 2 ภาพ',
      ],
      isFinalSection: false,
    },
    {
      chapterNumber: 2,
      title: `ส่วนที่ 2: บทที่ 3–4 เนื้อหาเชิงลึก Best Practices กระบวนการทำงาน และตาราง Mapping (กำกับ CLO/LO/SLO)`,
      targetPages: part2Pages,
      targetWords: Math.max(3000, part2Pages * 420),
      subtopicsCovered: [
        'บทที่ 3: เนื้อหาเชิงลึกตามหัวข้อย่อยและกรณีศึกษาต่างประเทศ/Best Practices (กำกับรหัส CLO/LO/SLO)',
        'บทที่ 4: กระบวนการทำงาน ตาราง Mapping จุดควบคุมสำคัญ และตารางเปรียบเทียบขนาดใหญ่ + ภาพประกอบ 2 ภาพ',
      ],
      isFinalSection: false,
    },
    {
      chapterNumber: 3,
      title: `ส่วนที่ 3: บทที่ 5–6 กรณีศึกษาเชิงลึก 2 กรณี Workshop 20 นาที Rubric 10 คะแนน Mini-Quiz กำกับ SLO และบรรณานุกรม APA 7th (≥ 10 แหล่ง)`,
      targetPages: part3Pages,
      targetWords: Math.max(2800, part3Pages * 420),
      subtopicsCovered: [
        'บทที่ 5: การวิเคราะห์เชิงประยุกต์ (Gap Analysis) + กรณีศึกษาเชิงลึก 2 กรณี + ตารางวิเคราะห์แนวคำตอบ + ภาพประกอบ 1–2 ภาพ',
        'บทที่ 6 (วัดประเมินผลตาม SLO): Workshop 20 นาที + ใบงานแม่แบบเปล่า + Scoring Rubric 10 คะแนนระบุ SLO + Mini-Quiz ปรนัย 5 ข้อ/อัตนัย 2 ข้อกำกับ SLO ท้ายทุกข้อพร้อมเฉลย + Key Takeaways',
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
          title: normalizeThaiDigitsToArabic(String(ch.title || defaultThreeParts[idx].title)),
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
    title: normalizeThaiDigitsToArabic(parsed.title?.trim() || `เอกสารประกอบการสอน: ${targetSubtopic}`),
    subtitle: normalizeThaiDigitsToArabic(
      `${config.courseLabel} · ${config.weekLabel} · OBE 90 นาที · เป้าหมาย ${sumPages} หน้า A4`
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

  const constructiveAlignmentReminder = `**กติกาบังคับข้อที่ 4 — ความสอดคล้องเชิงสร้างสรรค์ (Constructive Alignment):**
- เนื้อหาทุกบท ทุกหัวข้อย่อย กิจกรรมทุกชิ้น เกณฑ์ Rubric ทุกข้อ และข้อสอบทุกข้อ **ต้องระบุรหัสเชื่อมโยง (Tag) ว่าตอบโจทย์ CLO, LO และ SLO ข้อใดอย่างชัดเจน** (เช่น \`[CLO 1 | LO 1.1 | SLO 1.1]\`) ให้ตรงกับตาราง Alignment Matrix ในขั้นตอนที่ 2`;

  let partSpecificRequirements = '';
  if (chapter.chapterNumber === 1) {
    partSpecificRequirements = `# ภารกิจขั้นตอนที่ 3 — เขียนเนื้อหาฉบับเต็ม ส่วนที่ 1 (${chapter.targetPages} หน้า A4 / บังคับไม่น้อยกว่า ${targetWords.toLocaleString()} คำ เพื่อรวมครบ ≥ ${blueprint.targetPages} หน้า A4)
จงเขียน **ส่วนที่ 1** ของเอกสารประกอบการสอนสำหรับ **${config.weekLabel}** หัวข้อย่อย **"${targetSubtopic}"** ให้ครบถ้วนสมบูรณ์ตามโครงสร้างมาตรฐาน OBE ต่อไปนี้:

1. **หน้าปกเอกสารประกอบการสอนและรายละเอียดรายวิชา**
   - ชื่อเอกสาร, รหัสวิชา, ชื่อวิชา, หน่วยกิต, สัปดาห์ที่สอน, เวลาที่ใช้สอน (ไม่น้อยกว่า 90 นาที), กลุ่มผู้เรียน (${config.learnerAudience}), และบทนำภาพรวมรายสัปดาห์
2. **แผนบริหารการสอนประจำสัปดาห์ (OBE Management Plan)**
   - **ตารางเชื่อมโยงเชิงลึกประจำสัปดาห์ (บังคับรูปแบบ 5 คอลัมน์เป๊ะๆ):**
     * ใช้หัวข้อ \`### ตารางเชื่อมโยงเชิงลึกประจำสัปดาห์\` และหัวคอลัมน์ \`| สัปดาห์ | CLO | LO | SLO | วิธีการวัดและประเมินผลในแต่ละสัปดาห์ |\`
     * ในแถวของ **${config.weekLabel}** ต้องระบุจำนวนข้อและอธิบายเป็นรายข้อครบทั้ง 4 คอลัมน์ (ใช้ \`<br>\` คั่นแต่ละข้อในเซลล์):
       1) **CLO:** ระบุจำนวน CLO หลักประจำสัปดาห์ (เช่น \`**มีทั้งหมด X ข้อ:**\`) และอธิบายเป็นรายข้อประจำสัปดาห์ครบทุกข้อ
       2) **LO:** ระบุจำนวน LO ย่อยประจำสัปดาห์ (เช่น \`**มีทั้งหมด X ข้อ:**\`) และอธิบายเป็นรายข้อประจำสัปดาห์ครบทุกข้อ
       3) **SLO:** ระบุจำนวน SLO ประจำสัปดาห์ตาม Bloom's Taxonomy (เช่น \`**มีทั้งหมด X ข้อ:**\`) และอธิบายเป็นรายข้อประจำสัปดาห์ครบทุกข้อ
       4) **วิธีการวัดและประเมินผลในแต่ละสัปดาห์:** ระบุจำนวนวิธี (เช่น \`**มีทั้งหมด X วิธี:**\`) และอธิบายเป็นรายข้อประจำสัปดาห์ (Formative & Summative)
   - **ตารางแผนการสอน 90 นาที** (แบ่งช่วงเวลา บรรยาย กรณีศึกษา Workshop 20 นาที และสรุปผล **พร้อมระบุรหัส SLO ที่วัดผลในแต่ละช่วงเวลา** และแนวทางสอนทั้ง On-site/Online)
   - **ตารางคำศัพท์น่ารู้ (Glossary) จำนวน 6–8 คำ** (คำศัพท์ภาษาไทย–อังกฤษ, ความหมายเข้าใจง่ายสำหรับ Gen X/Y/Z, และตัวอย่างการนำไปใช้)
3. **บทที่ 1 และ บทที่ 2 (เนื้อหาเชิงลึกเต็มรูปแบบ ห้ามเขียนย่อ! พร้อม Tag กำกับ CLO/LO/SLO ชัดเจน)**
   - **บทที่ 1** *(ระบุ Tag ตอบโจทย์ CLO / LO / SLO ข้อใดใต้ชื่อบทและทุกหัวข้อย่อย)*: ปูพื้นฐานทฤษฎี นิยาม ความเป็นมา และบริบทความสำคัญในยุคปัจจุบัน
   - **บทที่ 2** *(ระบุ Tag ตอบโจทย์ CLO / LO / SLO ข้อใดใต้ชื่อบทและทุกหัวข้อย่อย)*: หลักการสำคัญ องค์ประกอบ **ตารางเปรียบเทียบความแตกต่าง (Markdown Table)** และตัวอย่างการประยุกต์ใช้
   - **บังคับความยาวและความลึก:** ทุกหัวข้อย่อย (เช่น 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4) ต้องเขียนอธิบายเชิงลึกอย่างน้อย **4–5 ย่อหน้าเต็ม** (ย่อหน้าละ 5–7 ประโยค) พร้อมกรณีศึกษาจริงและตัวอย่างการประยุกต์ใช้ เพื่อให้ส่วนที่ 1 มีความยาวเต็มอิ่ม **${chapter.targetPages} หน้า A4 (≥ ${targetWords.toLocaleString()} คำ)** ห้ามเขียนเป็น Bullet สั้นๆ ลอยๆ
   - **แทรกจุดวางภาพประกอบจำนวน 2 ภาพ** (ภาพที่ 1.1 ในบทที่ 1 และ ภาพที่ 2.1 ในบทที่ 2) ตามรูปแบบบังคับด้านล่าง`;
  } else if (chapter.chapterNumber === 2 && !chapter.isFinalSection) {
    partSpecificRequirements = `# ภารกิจขั้นตอนที่ 3 — เขียนเนื้อหาฉบับเต็ม ส่วนที่ 2 (${chapter.targetPages} หน้า A4 / ประมาณ ${targetWords.toLocaleString()}–4,000 คำ)
จงเขียน **ส่วนที่ 2** ต่อเนื่องจากส่วนที่ 1 สำหรับ **${config.weekLabel}** หัวข้อย่อย **"${targetSubtopic}"** ให้ครบถ้วนสมบูรณ์ตามโครงสร้างมาตรฐาน OBE ต่อไปนี้:

1. **บทที่ 3: เนื้อหาเชิงลึกตามหัวข้อย่อยและแนวปฏิบัติที่เป็นเลิศ (Best Practices / กรณีศึกษาต่างประเทศ)**
   - *(ระบุ Tag ตอบโจทย์ CLO / LO / SLO ข้อใดใต้ชื่อบทและทุกหัวข้อย่อย)*
   - เจาะลึกองค์ความรู้หลักตามหัวข้อย่อยที่เลือกอย่างละเอียด (3.1, 3.2, 3.3)
   - ยกตัวอย่าง **กรณีศึกษาต่างประเทศหรือแนวปฏิบัติมาตรฐานสากล (International Best Practices)** และข้อกฎหมาย/มาตรฐานกำกับดูแลที่ตรวจสอบได้จริง (ห้ามแต่งเลขมาตราเอง หากไม่แน่ใจให้ใส่ \`[ตรวจสอบเลขมาตราเพิ่มเติม]\`)
   - เขียนอธิบายเชิงลึกทุกหัวข้อย่อยอย่างน้อย **3–5 ย่อหน้าเต็ม**
2. **บทที่ 4: กระบวนการทำงาน ตาราง Mapping และจุดควบคุมสำคัญ (Key Control Points)**
   - *(ระบุ Tag ตอบโจทย์ CLO / LO / SLO ข้อใดใต้ชื่อบทและทุกหัวข้อย่อย)*
   - อธิบายขั้นตอนกระบวนการทำงานอย่างเป็นระบบทีละขั้น (4.1, 4.2, 4.3)
   - จัดทำ **ตารางเปรียบเทียบขนาดใหญ่ / ตาราง Mapping (Markdown Table)** เชื่อมโยงขั้นตอน กระบวนการ จุดควบคุมสำคัญ (Key Controls) ความเสี่ยง มาตรฐาน/กฎหมายที่เกี่ยวข้อง และผู้รับผิดชอบ
   - เขียนอธิบายเชิงลึกทุกหัวข้อย่อยอย่างน้อย **3–5 ย่อหน้าเต็ม** พร้อมตัวอย่างการนำไปใช้ในองค์กรจริง
3. **แทรกจุดวางภาพประกอบจำนวน 2 ภาพ** (ภาพที่ 3.1 ในบทที่ 3 และ ภาพที่ 4.1 ในบทที่ 4) ตามรูปแบบบังคับด้านล่าง`;
  } else {
    partSpecificRequirements = `# ภารกิจขั้นตอนที่ 3 — เขียนเนื้อหาฉบับเต็ม ส่วนที่ 3 (${chapter.targetPages} หน้า A4 / ประมาณ ${targetWords.toLocaleString()}–4,000 คำ)
จงเขียน **ส่วนที่ 3 (ส่วนปิดท้ายสมบูรณ์)** ต่อเนื่องจากส่วนที่ 1–2 สำหรับ **${config.weekLabel}** หัวข้อย่อย **"${targetSubtopic}"** ให้ครบถ้วนทุกองค์ประกอบตามมาตรฐาน OBE ต่อไปนี้:

1. **บทที่ 5: การวิเคราะห์เชิงประยุกต์ (เช่น Gap Analysis / การแก้ปัญหาเชิงระบบ)**
   - *(ระบุ Tag ตอบโจทย์ CLO / LO / SLO ข้อใดใต้ชื่อบทและทุกหัวข้อย่อย)*
   - อธิบายกรอบแนวคิดและขั้นตอนการทำ Gap Analysis หรือการวิเคราะห์แก้ปัญหาอย่างละเอียดอย่างน้อย 3–5 ย่อหน้าเต็ม
   - **กรณีศึกษาเชิงลึก (Case Studies) อย่างน้อย 2 กรณี** (กรณีศึกษาที่ 1 และ กรณีศึกษาที่ 2) ที่มีข้อมูลบริบทตัวละคร/องค์กร ปัญหา ข้อกฎหมายหรือมาตรฐานที่เกี่ยวข้องอย่างสมจริง พร้อมระบุรหัส CLO/LO/SLO ที่แต่ละกรณีศึกษาฝึกปฏิบัติ
   - **ตารางวิเคราะห์แนวคำตอบของทั้ง 2 กรณีศึกษา** (ระบุประเด็นปัญหา, ช่องว่าง/ความเสี่ยง, ข้อกฎหมาย/มาตรฐานอ้างอิง, แนวทางแก้ไขเชิงปฏิบัติ, ผลลัพธ์ที่คาดหวัง, และรหัส SLO ที่เกี่ยวข้อง)
   - **แทรกจุดวางภาพประกอบจำนวน 1–2 ภาพ** (ภาพที่ 5.1 แผนภาพ Gap Analysis/กรอบแก้ปัญหา และ ภาพที่ 5.2 แผนผังสรุปบทเรียนจากกรณีศึกษา) ตามรูปแบบบังคับด้านล่าง
2. **บทที่ 6: กิจกรรมการเรียนรู้และการวัดประเมินผลตาม SLO (Active Learning & OBE Assessment)**
   - **กิจกรรมกลุ่ม Active Learning Workshop (20 นาที):** ระบุรหัส CLO / LO / SLO ที่วัดผลอย่างชัดเจน, วัตถุประสงค์, โจทย์สถานการณ์, บทบาทสมาชิกกลุ่ม, ขั้นตอนดำเนินการแบ่งเวลาครบ 20 นาที (รองรับทั้ง On-site และ Online)
   - **ใบงานแม่แบบเปล่า (Worksheet Template):** จัดทำในรูปแบบตาราง/กรอบช่องกรอกที่ผู้สอนนำไปพิมพ์แจกนักศึกษาได้จริง พร้อมระบุรหัส SLO กำกับในแต่ละส่วนของใบงาน
   - **เกณฑ์การให้คะแนน (Scoring Rubric 10 คะแนน):** จัดทำตาราง Rubric ครบทุกเกณฑ์การประเมินและระดับคะแนนรวม 10 คะแนนเต็ม **โดยบังคับต้องมีคอลัมน์ระบุชัดเจนว่าแต่ละเกณฑ์วัดผล SLO ข้อใด**
   - **แบบทดสอบท้ายบท (Mini-Quiz) — บังคับกำกับรหัส SLO ท้ายข้อสอบทุกข้อ:**
     * ข้อสอบ **ปรนัย 5 ข้อ** (4 ตัวเลือก ก/ข/ค/ง) — กำกับรหัส \`(วัดผล: SLO X.X / CLO X)\` ท้ายคำถามทุกข้อ
     * ข้อสอบ **อัตนัย 2 ข้อ** (เชิงวิเคราะห์ประยุกต์) — กำกับรหัส \`(วัดผล: SLO X.X / CLO X)\` ท้ายคำถามทุกข้อ
     * แนบ **เฉลยและคำอธิบายเหตุผลอย่างละเอียดครบทั้ง 7 ข้อ** พร้อมชี้ให้เห็นว่าแต่ละข้อประเมินพฤติกรรมตาม SLO อย่างไร
   - **บทสรุปสาระสำคัญ (Key Takeaways):** สรุปประเด็นหลักเชื่อมโยงกลับไปยัง CLO, LO และ SLO ประจำสัปดาห์ครบทุกข้อ
3. **บรรณานุกรมและแหล่งอ้างอิง (APA 7th Edition) — บังคับไม่น้อยกว่า 10 แหล่งที่ตรวจสอบได้จริง!**
   - แบ่งหมวดหมู่ชัดเจน 3 หมวดหมู่:
     * **หมวดที่ 1: ตำราหลักและเอกสารจาก มคอ.3**
     * **หมวดที่ 2: มาตรฐานสากลและองค์กรระหว่างประเทศ**
     * **หมวดที่ 3: หน่วยงานกำกับดูแลและฐานข้อมูลกฎหมายของประเทศไทยที่ตรวจสอบได้จริง**
   - ห้ามแต่งชื่อหนังสือหรือเลขมาตราเองเด็ดขาด หากรายการใดควรตรวจสอบเพิ่มเติมให้ระบุ \`[ตรวจสอบเลขมาตราเพิ่มเติม]\``;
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
3. ทุกหัวข้อย่อยใหม่ต้องเขียนอธิบายเชิงลึก **4–5 ย่อหน้าเต็ม** (แต่ละย่อหน้ายาวไม่เกิน **4–6 บรรทัด** ห้ามตัดบรรทัดกลางประโยค เคาะเว้นวรรคภาษาไทย-อังกฤษ-ตัวเลข-ไม้ยมก \`ต่าง ๆ\` และคำเชื่อมอย่างเคร่งครัด) พร้อมตารางเปรียบเทียบ Markdown Table อย่างน้อย 1 ตาราง และระบุรหัสเชื่อมโยง **Constructive Alignment** (\`[CLO X | LO X.X | SLO X.X]\`) ชัดเจน
4. ใช้ **ตัวเลขอารบิกทั้งหมด (0–9)** ห้ามแต่งเลขมาตราหรือกฎหมายเอง (หากไม่แน่ใจให้ใส่ \`[ตรวจสอบเลขมาตราเพิ่มเติม]\`)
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

  const illustrations = await Promise.all(
    figuresToRender.map((fig) =>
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
      })
    )
  );

  return {
    number: chapter.chapterNumber,
    title: normalizeThaiDigitsToArabic(chapter.title),
    markdown: cleanedMarkdown,
    targetPages: chapter.targetPages,
    wordCount: countThaiAndEnglishWords(cleanedMarkdown),
    illustrations,
    groundingSources: allGroundingSources.length > 0 ? allGroundingSources : undefined,
  };
}
