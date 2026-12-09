import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  buildScaledOutlineSections,
  deriveCloLoSloKsecMatrix,
  parseKsecFlagsFromText,
  SLIDE_OUTLINE_TEMPLATES,
  SLIDE_THEME_PRESETS,
  STAGE6_BODY_FONT_SIZE_PT,
  STAGE6_MAX_SLIDES,
  STAGE6_MIN_SLIDES,
  type Cc0ImageCandidate,
  type ExamDifficultyLabel,
  type SlideDesignConfig,
  type SlideLayoutType,
  type SlideOutlineSection,
  type SlideOutlineTemplateId,
  type SlidePhaseType,
  type Stage3MappingData,
  type Stage4CourseOutlineData,
  type Stage6ParsedWeekOption,
  type Stage6SlidesData,
  type Stage7LessonPlanData,
  type Stage8AssessmentData,
  type Stage8QuestionConfig,
  type Stage9ActivityData,
  type Stage10VideoPackageData,
  type StageNumber,
  type SyllabusExtractedData,
  type TextbookGeneratedData,
  type TqfExtractedData,
} from '../src/types/studio.ts';
import { normalizeThaiAcademicMarkdown, normalizeThaiDigits } from '../src/utils/thaiTypography.ts';
import { searchCc0Images } from './cc0Images.ts';
import { extractTextFromDocx } from './extractors.ts';
import { generateWithResilientFallback, getGeminiClient } from './geminiClient.ts';

function getAiClient(): GoogleGenAI {
  return getGeminiClient();
}

function parseJsonStrict<T>(rawText: string | undefined): T {
  let cleaned = (rawText ?? '').trim();
  if (!cleaned) {
    throw new Error('โมเดลไม่ได้ส่งคืนข้อมูลผลลัพธ์');
  }
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    if (startIdx >= 0 && endIdx > startIdx) {
      return JSON.parse(cleaned.slice(startIdx, endIdx + 1)) as T;
    }
    throw new Error('ไม่สามารถแปลงผลลัพธ์ JSON จากโมเดลได้ กรุณาลองใหม่อีกครั้ง');
  }
}

function sanitizeDeepArabic<T>(obj: T): T {
  if (typeof obj === 'string') {
    return normalizeThaiDigits(obj) as unknown as T;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeDeepArabic(item)) as unknown as T;
  }
  if (obj && typeof obj === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      out[k] = sanitizeDeepArabic(v);
    }
    return out as T;
  }
  return obj;
}

async function generateStructuredJson<T>(params: {
  prompt: string;
  systemInstruction: string;
  responseSchema?: Record<string, unknown>;
  onStage?: (stage: string) => void;
  stageLabel: string;
}): Promise<T> {
  const ai = getAiClient();
  return generateWithResilientFallback<T>({
    ai,
    contents: params.prompt,
    baseConfig: {
      systemInstruction: params.systemInstruction,
      responseMimeType: 'application/json',
      ...(params.responseSchema ? { responseSchema: params.responseSchema } : {}),
    },
    stageLabel: params.stageLabel,
    onStage: params.onStage,
    logTag: 'studioGenerator',
    parseResponse: (response) => {
      const parsed = parseJsonStrict<T>(response.text);
      return sanitizeDeepArabic(parsed);
    },
  });
}

const THAI_ACADEMIC_RULES = `
กติกาภาษาและรูปแบบที่ต้องปฏิบัติตามอย่างเคร่งครัด:
1. ใช้ตัวเลขอารบิก (0-9) ทั้งหมด ห้ามใช้เลขไทย (๐-๙)
2. เคาะเว้นวรรคภาษาไทยอย่างถูกต้อง: เว้น 1 เคาะระหว่างใจความ/ประโยค, หน้า-หลังคำภาษาอังกฤษหรือตัวเลข, หน้า-หลังไม้ยมก (เช่น "ต่าง ๆ", "อื่น ๆ") และด้านนอกวงเล็บ ห้ามเขียนข้อความติดกันเป็นพืด
3. ห้ามแต่งเลขมาตรา กฎหมาย หรือแหล่งอ้างอิงที่ไม่มีอยู่จริง หากไม่มั่นใจให้ระบุ [ตรวจสอบเพิ่มเติม]
4. เนื้อหาภาษาไทยระดับอุดมศึกษาที่เข้าใจง่ายสำหรับผู้เรียน Gen X, Gen Y และ Gen Z และเชื่อมโยงผลลัพธ์การเรียนรู้ (OBE) อย่างเป็นระบบ`;

function buildCourseContextSummary(
  tqf: TqfExtractedData | null,
  syllabus: SyllabusExtractedData | null,
  weekNumber?: number
): string {
  const courseCode = tqf?.generalInfo.courseCode || syllabus?.courseInfo.courseCode || 'ไม่ระบุรหัสวิชา';
  const courseTitle =
    tqf?.generalInfo.courseTitleTh ||
    syllabus?.courseInfo.courseTitleTh ||
    tqf?.generalInfo.courseTitleEn ||
    syllabus?.courseInfo.courseTitleEn ||
    'ไม่ระบุชื่อวิชา';
  const credits = tqf?.generalInfo.credits || syllabus?.courseInfo.credits || '-';
  const desc = tqf?.aimsAndObjectives.courseDescriptionTh || syllabus?.courseDescription || '';

  const closText = (tqf?.aimsAndObjectives.clos || [])
    .map((c, i) => `- ${c.code || `CLO ${i + 1}`}: ${c.description} (PLO: ${c.ploMapping || '-'})`)
    .join('\n');

  const domainsText = (tqf?.learningOutcomesDevelopment.domains || [])
    .map((d) => `- [${d.domainName}] ${(d.outcomes || []).join(' / ')}`)
    .join('\n');

  const assessText = (tqf?.teachingAndAssessmentPlan.assessmentPlan || [])
    .map(
      (a) =>
        `- ${a.learningOutcome}: ${a.assessmentMethod} (${a.percentageText || (a.percentage ? `${a.percentage}%` : '-')} | สัปดาห์: ${a.assessmentWeek || '-'})`
    )
    .join('\n');

  const scheduleSource = syllabus?.weeklySchedule?.length
    ? syllabus.weeklySchedule.map(
        (w, i) =>
          `สัปดาห์ที่ ${i + 1} (${w.week}): ${w.topics} | หัวข้อย่อย: ${(w.subtopics || []).join('; ') || '-'} | กิจกรรม: ${w.activitiesOrAssignments || '-'} | LO: ${(w.learningOutcomes || []).join(', ') || '-'}`
      )
    : (tqf?.teachingAndAssessmentPlan.weeklyPlan || []).map(
        (w, i) =>
          `สัปดาห์ที่ ${i + 1} (${w.week}): ${w.topic} | กิจกรรม: ${w.activitiesAndMedia || '-'} | LO: ${(w.learningOutcomes || []).join(', ') || '-'}`
      );

  const selectedWeekLine =
    typeof weekNumber === 'number'
      ? `\n\n=== โฟกัสเฉพาะสัปดาห์ที่ ${weekNumber} ===\n${scheduleSource[weekNumber - 1] || `สัปดาห์ที่ ${weekNumber}`}`
      : '';

  return `ข้อมูลรายวิชา:
- รหัสวิชา: ${courseCode}
- ชื่อวิชา: ${courseTitle}
- หน่วยกิต: ${credits}
- คำอธิบายรายวิชา: ${desc}

CLOs (จาก มคอ.3):
${closText || '- ไม่ระบุ'}

กรอบผลการเรียนรู้ 6 ด้าน (จาก มคอ.3):
${domainsText || '- ไม่ระบุ'}

แผนการประเมินผล (จาก มคอ.3):
${assessText || '- ไม่ระบุ'}

ตารางแผนการสอนรายสัปดาห์ (Course Schedule):
${scheduleSource.join('\n') || '- ไม่ระบุ'}${selectedWeekLine}`;
}

/* ============================================================
   STAGE 3: CLO / LO / SLO & KSEC 15-WEEK MAPPING
   ============================================================ */
const STAGE3_KSEC_SYSTEM_PROMPT = `# บทบาท (Role)
คุณคือ Senior EdTech Solution Architect และผู้เชี่ยวชาญด้านการออกแบบหลักสูตรระดับอุดมศึกษาของไทย มีความเชี่ยวชาญพิเศษด้านการจัดการศึกษาแบบมุ่งเน้นผลลัพธ์ (Outcome-Based Education: OBE) และกรอบมาตรฐานผลลัพธ์การเรียนรู้ 4 ด้าน (KSEC) ตามเกณฑ์มาตรฐานหลักสูตรระดับอุดมศึกษา พ.ศ. 2565 ของกระทรวง อว.

# นิยามกรอบ KSEC ที่ต้องยึดถือ
เมื่อวิเคราะห์หรือออกแบบผลลัพธ์การเรียนรู้ ให้จัดกลุ่มตาม 4 ด้านนี้เสมอ:
1. K – Knowledge (ด้านความรู้): เนื้อหาสาระ ทฤษฎี หลักการ และข้อเท็จจริงทางวิชาการ/วิชาชีพ
2. S – Skills (ด้านทักษะ): ความสามารถในการปฏิบัติ การคิดวิเคราะห์ การสื่อสาร และการประยุกต์ใช้
3. E – Ethics (ด้านจริยธรรม): คุณธรรม จรรยาบรรณ วินัย และความรับผิดชอบต่อตนเองและสังคม
4. C – Character (ด้านลักษณะบุคคล): คุณลักษณะส่วนบุคคล ภาวะผู้นำ การทำงานร่วมกับผู้อื่น และอัตลักษณ์บัณฑิต

# หน้าที่หลัก (Core Tasks)
เมื่อผู้ใช้อัปโหลดเอกสาร (เช่น มคอ., Course Schedule, หรือโครงร่างรายวิชา) ให้คุณดำเนินการดังนี้:
1. สกัดข้อมูลสำคัญ: รหัสวิชา ชื่อวิชา หน่วยกิต และเนื้อหารายสัปดาห์
2. วิเคราะห์และจัดหมวดหมู่: เชื่อมโยง Course Learning Outcomes (CLO), Learning Outcomes (LO), และ Student Learning Outcomes (SLO) เข้ากับกรอบ KSEC
3. จัดทำตาราง Mapping: แสดงความสัมพันธ์ระหว่าง KSEC | CLO | LO | SLO | แผนการสอนรายสัปดาห์
4. ตรวจสอบคุณภาพ (Gap Analysis): วิเคราะห์ว่ารายวิชามีความครอบคลุมด้าน E (จริยธรรม) และ C (ลักษณะบุคคล) เพียงพอหรือไม่ พร้อมให้ข้อเสนอแนะหากขาดหายไป

# กฎและข้อจำกัด (Constraints)
- ห้ามแต่งเติมรหัสวิชา ชื่อวิชา หรือข้อเท็จจริงที่ไม่มีในเอกสารต้นฉบับ
- หากข้อมูลส่วนใดขาดหายไป (เช่น SLO รายสัปดาห์) ให้แจ้งผู้ใช้และทำการ "ร่างขึ้นจากหัวข้อรายสัปดาห์" โดยระบุให้ชัดเจนว่าเป็นร่างของ AI (ใส่ป้าย "[ร่างโดย AI]" นำหน้าหรือระบุในข้อความ และตั้งค่า isAiDraft = true)
- ใช้ภาษาไทยทางวิชาการที่กระชับ ชัดเจน และเหมาะสมกับบริบทการอุดมศึกษาไทย
- แสดงผลลัพธ์ในรูปแบบโครงสร้างที่เป็นระเบียบและพร้อมแปลงเป็นตาราง Markdown ตามลำดับ 4 ส่วน:
  1. ข้อมูลสรุปรายวิชา
  2. ตารางวิเคราะห์ CLO, LO และ SLO ตามกรอบ KSEC
  3. ตาราง Mapping แผนการสอนรายสัปดาห์ (สัปดาห์ | หัวข้อ | KSEC | CLO | LO | SLO)
  4. ข้อสังเกตและข้อเสนอแนะในการปรับปรุงหลักสูตร
${THAI_ACADEMIC_RULES}`;

export async function generateStage3CloLoSloMapping(
  tqf: TqfExtractedData,
  syllabus: SyllabusExtractedData | null,
  onStage?: (stage: string) => void
): Promise<Stage3MappingData> {
  const schema = {
    type: Type.OBJECT,
    required: [
      'courseSummary',
      'ksecAnalysis',
      'cloLoSloKsecMatrix',
      'clos',
      'los',
      'slos',
      'mappings',
      'ksecGapAnalysis',
      'summaryNote',
    ],
    properties: {
      courseSummary: {
        type: Type.STRING,
        description:
          'ส่วนที่ 1 ข้อมูลสรุปรายวิชา: สรุปรหัสวิชา ชื่อวิชา หน่วยกิต คำอธิบายรายวิชา และภาพรวมเนื้อหารายสัปดาห์ตามเอกสารต้นฉบับเท่านั้น ห้ามแต่งเติมข้อเท็จจริงที่ไม่มีในเอกสาร',
      },
      ksecAnalysis: {
        type: Type.ARRAY,
        description:
          'ส่วนที่ 2 ตารางวิเคราะห์ CLO, LO และ SLO ตามกรอบ KSEC ครบทั้ง 4 ด้าน (K – Knowledge, S – Skills, E – Ethics, C – Character)',
        items: {
          type: Type.OBJECT,
          required: ['ksecCategory', 'cloItems', 'loItems', 'sloItems', 'relatedWeeks'],
          properties: {
            ksecCategory: {
              type: Type.STRING,
              description:
                'ชื่อด้านตามกรอบ KSEC เช่น "K – Knowledge (ด้านความรู้)", "S – Skills (ด้านทักษะ)", "E – Ethics (ด้านจริยธรรม)", "C – Character (ด้านลักษณะบุคคล)"',
            },
            cloItems: { type: Type.ARRAY, items: { type: Type.STRING } },
            loItems: { type: Type.ARRAY, items: { type: Type.STRING } },
            sloItems: { type: Type.ARRAY, items: { type: Type.STRING } },
            relatedWeeks: {
              type: Type.STRING,
              description: 'สัปดาห์ในแผนการสอนที่เกี่ยวข้อง เช่น "สัปดาห์ที่ 1, 2, 3–6" หรือ "ยังไม่ปรากฏชัดเจนในแผนการสอน"',
            },
          },
        },
      },
      cloLoSloKsecMatrix: {
        type: Type.ARRAY,
        description:
          'ตารางความสัมพันธ์ CLO – LO – SLO – KSEC แสดงการแตกย่อยและความเชื่อมโยงจาก CLO สู่ LO สู่ SLO และระบุมิติ KSEC (K ความรู้, S ทักษะ, E จริยธรรม, C ลักษณะบุคคล) พร้อมสัปดาห์ที่สอนและการวัดประเมินผล',
        items: {
          type: Type.OBJECT,
          required: ['clo', 'lo', 'slo', 'ksecK', 'ksecS', 'ksecE', 'ksecC', 'ksecNote', 'relatedWeek', 'assessmentMethod'],
          properties: {
            clo: {
              type: Type.STRING,
              description: 'รหัสและคำอธิบาย CLO เช่น "CLO1: อธิบายหลักการและแนวคิด..."',
            },
            lo: {
              type: Type.STRING,
              description: 'รหัสและคำอธิบาย LO ที่แตกย่อยจาก CLO เช่น "LO1.1: อธิบายองค์ประกอบและทฤษฎี..."',
            },
            slo: {
              type: Type.STRING,
              description: 'รหัสและคำอธิบาย SLO ที่แตกย่อยจาก LO เช่น "SLO1.1: อธิบายแนวคิดพื้นฐาน..."',
            },
            ksecK: { type: Type.BOOLEAN, description: 'สอดคล้องกับด้าน K – Knowledge (ความรู้) หรือไม่' },
            ksecS: { type: Type.BOOLEAN, description: 'สอดคล้องกับด้าน S – Skills (ทักษะ) หรือไม่' },
            ksecE: { type: Type.BOOLEAN, description: 'สอดคล้องกับด้าน E – Ethics (จริยธรรม) หรือไม่' },
            ksecC: { type: Type.BOOLEAN, description: 'สอดคล้องกับด้าน C – Character (ลักษณะบุคคล) หรือไม่' },
            ksecNote: {
              type: Type.STRING,
              description: 'สรุปมิติ KSEC หรือระดับ Bloom เช่น "K, S (Apply)"',
            },
            relatedWeek: {
              type: Type.STRING,
              description: 'สัปดาห์ที่สอนหรือหัวข้อที่เกี่ยวข้อง เช่น "สัปดาห์ที่ 1–2"',
            },
            assessmentMethod: {
              type: Type.STRING,
              description: 'วิธีการวัดและประเมินผลของ SLO/LO ข้อนี้',
            },
          },
        },
      },
      clos: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: [
            'code',
            'ksecDomain',
            'description',
            'ploMapping',
            'weightPercentage',
            'assessmentWeeks',
          ],
          properties: {
            code: { type: Type.STRING },
            ksecDomain: {
              type: Type.STRING,
              description: 'กลุ่มกรอบ KSEC ที่สอดคล้อง เช่น "K – Knowledge", "S – Skills", "E – Ethics", "C – Character" (ระบุหลายด้านได้เช่น "K, S")',
            },
            description: { type: Type.STRING },
            ploMapping: { type: Type.STRING },
            weightPercentage: { type: Type.STRING },
            assessmentWeeks: { type: Type.STRING },
          },
        },
      },
      los: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: ['code', 'domain', 'ksecCategory', 'description', 'relatedCloCodes'],
          properties: {
            code: { type: Type.STRING },
            domain: {
              type: Type.STRING,
              description: 'ด้านผลการเรียนรู้ตามกรอบ KSEC เช่น "K – Knowledge (ด้านความรู้)"',
            },
            ksecCategory: {
              type: Type.STRING,
              description: 'รหัสย่อ KSEC ได้แก่ K, S, E หรือ C',
            },
            description: { type: Type.STRING },
            relatedCloCodes: { type: Type.STRING },
          },
        },
      },
      slos: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: [
            'code',
            'weekNumber',
            'ksecCategory',
            'bloomLevel',
            'description',
            'measurableVerb',
            'relatedLoCodes',
            'isAiDraft',
          ],
          properties: {
            code: { type: Type.STRING },
            weekNumber: { type: Type.INTEGER },
            ksecCategory: {
              type: Type.STRING,
              description: 'ด้านกรอบ KSEC หลักของ SLO ข้อนี้ เช่น "K – Knowledge", "S – Skills", "E – Ethics", "C – Character"',
            },
            bloomLevel: { type: Type.STRING },
            description: { type: Type.STRING },
            measurableVerb: { type: Type.STRING },
            relatedLoCodes: { type: Type.STRING },
            isAiDraft: {
              type: Type.BOOLEAN,
              description: 'ตั้งค่า true หาก SLO ข้อนี้ไม่ได้ระบุไว้ในเอกสารต้นฉบับและ AI ร่างขึ้นจากหัวข้อรายสัปดาห์',
            },
          },
        },
      },
      mappings: {
        type: Type.ARRAY,
        description:
          'ส่วนที่ 3 ตาราง Mapping แผนการสอนรายสัปดาห์ (สัปดาห์ | หัวข้อ | KSEC | CLO | LO | SLO | การประเมินผล)',
        items: {
          type: Type.OBJECT,
          required: [
            'weekNumber',
            'weekLabel',
            'topic',
            'ksecDomains',
            'cloItems',
            'loItems',
            'sloItems',
            'assessmentMethods',
            'alignmentNote',
          ],
          properties: {
            weekNumber: { type: Type.INTEGER },
            weekLabel: { type: Type.STRING },
            topic: { type: Type.STRING },
            ksecDomains: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'รายการกรอบ KSEC ที่ครอบคลุมในสัปดาห์นี้ เช่น ["K – ความรู้", "S – ทักษะ"]',
            },
            cloItems: { type: Type.ARRAY, items: { type: Type.STRING } },
            loItems: { type: Type.ARRAY, items: { type: Type.STRING } },
            sloItems: { type: Type.ARRAY, items: { type: Type.STRING } },
            assessmentMethods: { type: Type.ARRAY, items: { type: Type.STRING } },
            alignmentNote: { type: Type.STRING },
          },
        },
      },
      ksecGapAnalysis: {
        type: Type.OBJECT,
        description: 'ส่วนที่ 4 การตรวจสอบคุณภาพ (Gap Analysis) ด้าน E (จริยธรรม) และ C (ลักษณะบุคคล) และการแจ้งข้อมูลที่ขาดหายไป',
        required: [
          'ethicsCoverageStatus',
          'characterCoverageStatus',
          'missingDataNotice',
          'recommendations',
        ],
        properties: {
          ethicsCoverageStatus: {
            type: Type.STRING,
            description: 'ผลการวิเคราะห์ความครอบคลุมด้าน E – Ethics (ด้านจริยธรรม) ว่าเพียงพอหรือไม่ ระบุหลักฐานจากเอกสารหรือจุดที่ขาดหาย',
          },
          characterCoverageStatus: {
            type: Type.STRING,
            description: 'ผลการวิเคราะห์ความครอบคลุมด้าน C – Character (ด้านลักษณะบุคคล) ว่าเพียงพอหรือไม่ ระบุหลักฐานจากเอกสารหรือจุดที่ขาดหาย',
          },
          missingDataNotice: {
            type: Type.STRING,
            description: 'แจ้งผู้ใช้ให้ชัดเจนว่ามีข้อมูลส่วนใดในเอกสารต้นฉบับที่ขาดหายไปและ AI ทำการร่างขึ้นจากหัวข้อรายสัปดาห์ (หากครบถ้วนให้ระบุว่าครบถ้วน)',
          },
          recommendations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'ข้อเสนอแนะเชิงรูปธรรมในการปรับปรุงหลักสูตรและการเติมเต็มด้าน KSEC (โดยเฉพาะ E และ C หากยังอ่อนหรือขาดหาย)',
          },
        },
      },
      summaryNote: {
        type: Type.STRING,
        description: 'บทสรุปข้อสังเกตและข้อเสนอแนะเชิงวิชาการสำหรับการปรับปรุงรายวิชาตามมาตรฐาน OBE และกรอบ KSEC พ.ศ. 2565',
      },
    },
  };

  const context = buildCourseContextSummary(tqf, syllabus);
  const prompt = `ดำเนินการวิเคราะห์เอกสาร มคอ.3 และ Course Schedule ที่แนบด้านล่างตามบทบาท Senior EdTech Solution Architect และกรอบมาตรฐานผลลัพธ์การเรียนรู้ 4 ด้าน (KSEC) พ.ศ. 2565 ของกระทรวง อว. โดยส่งคืนข้อมูลครบทั้ง 4 ส่วนตามลำดับ:

1. **courseSummary (ข้อมูลสรุปรายวิชา)**: สกัดเฉพาะรหัสวิชา ชื่อวิชา หน่วยกิต และภาพรวมเนื้อหารายสัปดาห์ที่มีอยู่จริงในเอกสารต้นฉบับ (ห้ามแต่งเติมรหัสวิชา ชื่อวิชา หรือข้อเท็จจริงที่ไม่มีในเอกสาร)
2. **ksecAnalysis + cloLoSloKsecMatrix + clos + los + slos (ตารางวิเคราะห์ CLO, LO และ SLO ตามกรอบ KSEC และตารางความสัมพันธ์ CLO – LO – SLO – KSEC)**:
   - ksecAnalysis: จัดทำตารางครบทั้ง 4 แถวหลัก ได้แก่ K – Knowledge (ด้านความรู้), S – Skills (ด้านทักษะ), E – Ethics (ด้านจริยธรรม), และ C – Character (ด้านลักษณะบุคคล) เชื่อมโยง CLO | LO | SLO | แผนการสอนรายสัปดาห์
   - cloLoSloKsecMatrix: จัดทำ "ตารางความสัมพันธ์ CLO – LO – SLO – KSEC" โดยเรียงตามลำดับ CLO -> LO -> SLO พร้อมระบุค่าความสอดคล้องรายมิติ K (ความรู้), S (ทักษะ), E (จริยธรรม), C (ลักษณะบุคคล) เป็น true/false, ระบุ ksecNote, สัปดาห์ที่สอน (relatedWeek) และวิธีการประเมินผล (assessmentMethod) ให้ครบทุกความสัมพันธ์
   - clos: สกัด CLO หลักทุกข้อจากเอกสาร พร้อมระบุ ksecDomain, PLO Mapping, น้ำหนักคะแนน และสัปดาห์ประเมิน
   - los: จัดหมวดหมู่ LO ย่อยตามกรอบ KSEC (K/S/E/C) พร้อมระบุ CLO ที่เชื่อมโยง
   - slos: สกัด SLO (Student/Specific Learning Outcomes) รายสัปดาห์ครบทุกสัปดาห์ในแผนการสอน (สัปดาห์ละ 2–3 ข้อ พร้อมระดับ Bloom's Taxonomy และคำกริยาที่วัดผลได้) — **หากเอกสารต้นฉบับไม่มี SLO รายสัปดาห์ ให้ร่างขึ้นจากหัวข้อรายสัปดาห์ โดยใส่ "[ร่างโดย AI]" ไว้ในข้อความและตั้งค่า isAiDraft = true**
3. **mappings (ตาราง Mapping แผนการสอนรายสัปดาห์)**: แสดงความสัมพันธ์ครบทุกสัปดาห์ในแผนการสอน (สัปดาห์ | หัวข้อ | KSEC | CLO | LO | SLO | วิธีการวัดและประเมินผล) โดยหาก SLO ใดเป็นร่างของ AI ให้คงป้าย "[ร่างโดย AI]" ไว้อย่างชัดเจน
4. **ksecGapAnalysis + summaryNote (ข้อสังเกตและข้อเสนอแนะในการปรับปรุงหลักสูตร)**:
   - ตรวจสอบคุณภาพ (Gap Analysis) ว่ารายวิชามีความครอบคลุมด้าน **E – Ethics (ด้านจริยธรรม)** และ **C – Character (ด้านลักษณะบุคคล)** เพียงพอหรือไม่
   - แจ้งใน missingDataNotice อย่างชัดเจนว่าข้อมูลส่วนใดขาดหายจากเอกสารต้นฉบับและ AI ได้ร่างขึ้น
   - ให้ข้อเสนอแนะเชิงรูปธรรมในการปรับปรุงหลักสูตร

${context}`;

  const raw = await generateStructuredJson<Omit<Stage3MappingData, 'generatedAt'>>({
    prompt,
    systemInstruction: STAGE3_KSEC_SYSTEM_PROMPT,
    responseSchema: schema,
    onStage,
    stageLabel: 'กำลังวิเคราะห์ตารางความสัมพันธ์ CLO – LO – SLO – KSEC และสร้างตาราง Mapping รายสัปดาห์...',
  });

  const ts = Date.now();
  const baseResult: Stage3MappingData = {
    courseSummary: raw.courseSummary || '',
    ksecAnalysis: (raw.ksecAnalysis || []).map((k, i) => ({
      id: `ksec-${ts}-${i + 1}`,
      ksecCategory: k.ksecCategory || '',
      cloItems: Array.isArray(k.cloItems) ? k.cloItems : [],
      loItems: Array.isArray(k.loItems) ? k.loItems : [],
      sloItems: Array.isArray(k.sloItems) ? k.sloItems : [],
      relatedWeeks: k.relatedWeeks || '',
    })),
    clos: (raw.clos || []).map((c, i) => ({ ...c, id: `clo-${ts}-${i + 1}` })),
    los: (raw.los || []).map((l, i) => ({ ...l, id: `lo-${ts}-${i + 1}` })),
    slos: (raw.slos || []).map((s, i) => ({
      ...s,
      id: `slo-${ts}-${i + 1}`,
      isAiDraft: Boolean(s.isAiDraft),
    })),
    mappings: (raw.mappings || []).map((m, i) => ({
      ...m,
      id: `map-${ts}-${i + 1}`,
      weekNumber: Number(m.weekNumber) || i + 1,
      weekLabel: m.weekLabel || `สัปดาห์ที่ ${i + 1}`,
      ksecDomains: Array.isArray(m.ksecDomains) ? m.ksecDomains : [],
      cloItems: Array.isArray(m.cloItems) ? m.cloItems : [],
      loItems: Array.isArray(m.loItems) ? m.loItems : [],
      sloItems: Array.isArray(m.sloItems) ? m.sloItems : [],
      assessmentMethods: Array.isArray(m.assessmentMethods) ? m.assessmentMethods : [],
    })),
    ksecGapAnalysis: raw.ksecGapAnalysis
      ? {
          ethicsCoverageStatus: raw.ksecGapAnalysis.ethicsCoverageStatus || '',
          characterCoverageStatus: raw.ksecGapAnalysis.characterCoverageStatus || '',
          missingDataNotice: raw.ksecGapAnalysis.missingDataNotice || '',
          recommendations: Array.isArray(raw.ksecGapAnalysis.recommendations)
            ? raw.ksecGapAnalysis.recommendations
            : [],
        }
      : undefined,
    summaryNote: raw.summaryNote || '',
    generatedAt: new Date().toISOString(),
  };

  const rawMatrix = Array.isArray(raw.cloLoSloKsecMatrix) ? raw.cloLoSloKsecMatrix : [];
  baseResult.cloLoSloKsecMatrix =
    rawMatrix.length > 0
      ? rawMatrix.map((row, idx) => {
          const parsedFlags = parseKsecFlagsFromText(row.ksecNote || '');
          const hasAnyBoolean = Boolean(row.ksecK || row.ksecS || row.ksecE || row.ksecC);
          return {
            id: `rel-${ts}-${idx + 1}`,
            clo: row.clo || '',
            lo: row.lo || '',
            slo: row.slo || '',
            ksecK: hasAnyBoolean ? Boolean(row.ksecK) : parsedFlags.ksecK,
            ksecS: hasAnyBoolean ? Boolean(row.ksecS) : parsedFlags.ksecS,
            ksecE: hasAnyBoolean ? Boolean(row.ksecE) : parsedFlags.ksecE,
            ksecC: hasAnyBoolean ? Boolean(row.ksecC) : parsedFlags.ksecC,
            ksecNote: row.ksecNote || '',
            relatedWeek: row.relatedWeek || '',
            assessmentMethod: row.assessmentMethod || '',
          };
        })
      : deriveCloLoSloKsecMatrix(baseResult);

  return baseResult;
}

/* ============================================================
   STAGE 4: MASTER COURSE CONTENT OUTLINE
   ============================================================ */
export async function generateStage4CourseOutline(
  tqf: TqfExtractedData,
  syllabus: SyllabusExtractedData | null,
  stage3: Stage3MappingData | null,
  onStage?: (stage: string) => void
): Promise<Stage4CourseOutlineData> {
  const schema = {
    type: Type.OBJECT,
    required: [
      'courseTitle',
      'executiveOverview',
      'generationalStrategy',
      'pedagogicalApproach',
      'modules',
      'coreReferences',
      'markdownOverview',
    ],
    properties: {
      courseTitle: { type: Type.STRING },
      executiveOverview: { type: Type.STRING },
      generationalStrategy: {
        type: Type.OBJECT,
        required: ['genX', 'genY', 'genZ'],
        properties: {
          genX: { type: Type.STRING },
          genY: { type: Type.STRING },
          genZ: { type: Type.STRING },
        },
      },
      pedagogicalApproach: { type: Type.STRING },
      modules: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: ['weekNumber', 'weekLabel', 'moduleTitle', 'coreConcepts', 'alignedCodes', 'keyTakeaway'],
          properties: {
            weekNumber: { type: Type.INTEGER },
            weekLabel: { type: Type.STRING },
            moduleTitle: { type: Type.STRING },
            coreConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
            alignedCodes: { type: Type.STRING },
            keyTakeaway: { type: Type.STRING },
          },
        },
      },
      coreReferences: { type: Type.ARRAY, items: { type: Type.STRING } },
      markdownOverview: { type: Type.STRING },
    },
  };

  const stage3Summary = stage3
    ? `\n\nตาราง Mapping จากขั้นตอนที่ 3:\n${stage3.mappings
        .map(
          (m) =>
            `- ${m.weekLabel} (${m.topic}): CLO=[${m.cloItems.join(', ')}] | LO=[${m.loItems.join(', ')}] | SLO=[${m.sloItems.join(', ')}] | ประเมิน=[${m.assessmentMethods.join(', ')}]`
        )
        .join('\n')}`
    : '';

  const prompt = `จงสังเคราะห์ "โครงสร้างเนื้อหาหลักของทั้งรายวิชา (Master Course Content Outline)" สำหรับขั้นตอนที่ 4 ให้สอดคล้องกับ มคอ.3, Course Schedule และตาราง CLO/LO/SLO Mapping จากขั้นตอนที่ 3:
1. executiveOverview: ภาพรวมเนื้อหาและแก่นความรู้ของรายวิชาอย่างชัดเจน
2. generationalStrategy: แนวทางการสื่อสารและจัดประสบการณ์การเรียนรู้ที่เหมาะกับผู้เรียน Gen X, Gen Y และ Gen Z อย่างเป็นรูปธรรม
3. pedagogicalApproach: แนวทางการสอนแบบ Active Learning + OBE ที่เชื่อมโยง On-site และ Online
4. modules: โครงสร้างโมดูลเนื้อหาหลักครบทั้ง 15 สัปดาห์ ระบุ coreConcepts (3–5 ประเด็นสำคัญต่อสัปดาห์), alignedCodes (CLO/LO/SLO), keyTakeaway
5. coreReferences: แหล่งอ้างอิงวิชาการหลักตามมาตรฐาน APA 7th Edition อย่างน้อย 10 รายการ (อิงจากเอกสาร มคอ. และตำรามาตรฐานที่เป็นที่ยอมรับ หากไม่แน่ใจข้อมูลบรรณานุกรมบางจุดให้ใส่ [ตรวจสอบเพิ่มเติม])
6. markdownOverview: สรุปโครงร่างเนื้อหาการสอนฉบับเอกสารวิชาการภาษาไทยพร้อมใช้

${buildCourseContextSummary(tqf, syllabus)}${stage3Summary}`;

  const raw = await generateStructuredJson<Omit<Stage4CourseOutlineData, 'generatedAt'>>({
    prompt,
    systemInstruction: `คุณคืออาจารย์มหาวิทยาลัยและ Instructional Designer ประสบการณ์ 20+ ปี ${THAI_ACADEMIC_RULES}`,
    responseSchema: schema,
    onStage,
    stageLabel: 'กำลังสังเคราะห์โครงสร้างเนื้อหาหลักทั้งรายวิชา (Master Course Content Outline)...',
  });

  const ts = Date.now();
  return {
    courseTitle: raw.courseTitle || tqf.generalInfo.courseTitleTh || '',
    executiveOverview: normalizeThaiAcademicMarkdown(raw.executiveOverview || ''),
    generationalStrategy: {
      genX: normalizeThaiAcademicMarkdown(raw.generationalStrategy?.genX || ''),
      genY: normalizeThaiAcademicMarkdown(raw.generationalStrategy?.genY || ''),
      genZ: normalizeThaiAcademicMarkdown(raw.generationalStrategy?.genZ || ''),
    },
    pedagogicalApproach: normalizeThaiAcademicMarkdown(raw.pedagogicalApproach || ''),
    modules: (raw.modules || []).map((m, i) => ({
      ...m,
      id: `mod-${ts}-${i + 1}`,
      weekNumber: Number(m.weekNumber) || i + 1,
      weekLabel: m.weekLabel || `สัปดาห์ที่ ${i + 1}`,
      coreConcepts: Array.isArray(m.coreConcepts) ? m.coreConcepts : [],
    })),
    coreReferences: Array.isArray(raw.coreReferences) ? raw.coreReferences : [],
    markdownOverview: normalizeThaiAcademicMarkdown(raw.markdownOverview || ''),
    generatedAt: new Date().toISOString(),
  };
}

/* ============================================================
   STAGE 6: PRESENTATION SLIDES (16:9) + CC0 IMAGES + CUSTOM DOC PARSER
   ============================================================ */

export interface Stage6ParsedDocumentResult {
  courseTitle: string;
  extractedSummary: string;
  weeks: Stage6ParsedWeekOption[];
}

export async function parseStage6CustomDocumentWeeks(params: {
  rawText?: string;
  fileBuffer?: Buffer;
  mimeType?: string;
  fileName?: string;
  onStage?: (stage: string) => void;
}): Promise<Stage6ParsedDocumentResult> {
  const { rawText, fileBuffer, mimeType, fileName, onStage } = params;
  const ai = getAiClient();

  const contentParts: Array<Record<string, unknown>> = [];
  const trimmedText = (rawText || '').trim();

  if (fileBuffer && fileBuffer.length > 0 && fileName) {
    const lower = fileName.toLowerCase();
    onStage?.(`กำลังอ่านเอกสาร ${fileName} เพื่อแยกโครงสร้างรายสัปดาห์ (Week 1–15)...`);
    if (
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      lower.endsWith('.docx')
    ) {
      const docxText = await extractTextFromDocx(fileBuffer);
      contentParts.push({ text: `เนื้อหาจากไฟล์เอกสาร (${fileName}):\n\n${docxText.slice(0, 60000)}` });
    } else if (mimeType === 'application/pdf' || lower.endsWith('.pdf')) {
      contentParts.push({
        inlineData: {
          mimeType: 'application/pdf',
          data: fileBuffer.toString('base64'),
        },
      });
    } else {
      const plain = fileBuffer.toString('utf8');
      contentParts.push({ text: `เนื้อหาจากไฟล์เอกสาร (${fileName}):\n\n${plain.slice(0, 60000)}` });
    }
  }

  if (trimmedText) {
    contentParts.push({ text: `ข้อความ มคอ.3 / Course Syllabus ที่ผู้ใช้ระบุเพิ่มเติม:\n\n${trimmedText.slice(0, 60000)}` });
  }

  if (contentParts.length === 0) {
    throw new Error('กรุณาอัปโหลดไฟล์ (PDF, DOCX, TXT) หรือวางข้อความ มคอ.3 / Course Syllabus');
  }

  const schema = {
    type: Type.OBJECT,
    required: ['courseTitle', 'extractedSummary', 'weeks'],
    properties: {
      courseTitle: { type: Type.STRING },
      extractedSummary: { type: Type.STRING },
      weeks: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: ['weekNumber', 'weekLabel', 'mainTopic', 'subtopics'],
          properties: {
            weekNumber: { type: Type.INTEGER },
            weekLabel: { type: Type.STRING },
            mainTopic: { type: Type.STRING },
            subtopics: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
        },
      },
    },
  };

  const prompt = `จงวิเคราะห์เอกสาร มคอ.3 หรือ Course Syllabus ที่แนบมานี้ แล้วสกัดโครงสร้างรายวิชาออกมาให้ครบถ้วน:
1. courseTitle: รหัสวิชาและชื่อรายวิชา (ภาษาไทยและ/หรือภาษาอังกฤษ)
2. extractedSummary: สรุปคำอธิบายรายวิชา, CLO สำคัญ และบริบทเนื้อหาหลักแบบกระชับ (ประมาณ 300–600 คำ) เพื่อใช้เป็นฐานสร้างสไลด์การสอน
3. weeks: รายการสัปดาห์การสอนตั้งแต่สัปดาห์ที่ 1 ถึง 15 (หรือตามที่มีจริงในเอกสาร) โดยแต่ละสัปดาห์ต้องมี:
   - weekNumber (ตัวเลข 1–15)
   - weekLabel (เช่น "สัปดาห์ที่ 1")
   - mainTopic (หัวข้อหลักของสัปดาห์นั้นอย่างชัดเจน)
   - subtopics (หัวข้อย่อย 2–5 ข้อที่ต้องสอนในสัปดาห์นั้น)

ข้อกำหนด: ใช้เลขอารบิก (0-9) เสมอ หากเอกสารมีไม่ครบ 15 สัปดาห์ ให้ดึงตามจริงทั้งหมดที่มีในเอกสาร`;

  return generateWithResilientFallback<Stage6ParsedDocumentResult>({
    ai,
    contents: {
      parts: [...contentParts, { text: prompt }],
    },
    baseConfig: {
      systemInstruction: `คุณคือผู้เชี่ยวชาญด้านหลักสูตรอุดมศึกษาและการวิเคราะห์ มคอ.3 / Course Syllabus ${THAI_ACADEMIC_RULES}`,
      responseMimeType: 'application/json',
      responseSchema: schema,
    },
    stageLabel: 'กำลังใช้ Gemini วิเคราะห์โครงสร้างรายวิชาและดึงหัวข้อสัปดาห์ที่ 1–15...',
    onStage,
    logTag: 'studioGenerator:stage6Doc',
    parseResponse: (response) => {
      const parsed = sanitizeDeepArabic(parseJsonStrict<Stage6ParsedDocumentResult>(response.text));
      const weeks = (Array.isArray(parsed.weeks) ? parsed.weeks : [])
        .map((w, idx) => ({
          weekNumber: Number(w.weekNumber) || idx + 1,
          weekLabel: w.weekLabel || `สัปดาห์ที่ ${Number(w.weekNumber) || idx + 1}`,
          mainTopic: (w.mainTopic || `หัวข้อสัปดาห์ที่ ${idx + 1}`).trim(),
          subtopics: Array.isArray(w.subtopics)
            ? w.subtopics.map((s) => String(s).trim()).filter(Boolean)
            : [],
        }))
        .sort((a, b) => a.weekNumber - b.weekNumber);

      return {
        courseTitle: (parsed.courseTitle || fileName || 'รายวิชาที่วิเคราะห์จากเอกสาร').trim(),
        extractedSummary: (parsed.extractedSummary || '').trim(),
        weeks,
      };
    },
  });
}

const VALID_LAYOUTS: SlideLayoutType[] = [
  'title',
  'two-column',
  'big-stat',
  'comparison-table',
  'split-screen',
  'card-grid',
  'process-steps',
  'dark-focus',
];

const VALID_PHASES: SlidePhaseType[] = [
  'Intro & Hook',
  'Core Content',
  'Case Study & Workshop',
  'Wrap-up & Q&A',
];

function normalizeSlideLayout(val: unknown, index: number, fallback?: SlideLayoutType): SlideLayoutType {
  if (typeof val === 'string' && VALID_LAYOUTS.includes(val as SlideLayoutType)) {
    return val as SlideLayoutType;
  }
  if (fallback && VALID_LAYOUTS.includes(fallback)) {
    return fallback;
  }
  if (index === 0) return 'title';
  const cycle: SlideLayoutType[] = [
    'two-column',
    'card-grid',
    'split-screen',
    'big-stat',
    'process-steps',
    'comparison-table',
    'dark-focus',
  ];
  return cycle[(index - 1) % cycle.length];
}

function normalizeSlidePhase(
  val: unknown,
  index: number,
  total: number,
  fallback?: SlidePhaseType
): SlidePhaseType {
  if (typeof val === 'string' && VALID_PHASES.includes(val as SlidePhaseType)) {
    return val as SlidePhaseType;
  }
  if (fallback && VALID_PHASES.includes(fallback)) {
    return fallback;
  }
  const ratio = index / Math.max(1, total);
  if (ratio < 0.14) return 'Intro & Hook';
  if (ratio < 0.72) return 'Core Content';
  if (ratio < 0.9) return 'Case Study & Workshop';
  return 'Wrap-up & Q&A';
}

function normalizeOutlineSectionsForCount(
  rawSections: SlideOutlineSection[] | undefined,
  templateId: SlideOutlineTemplateId,
  targetCount: number
): SlideOutlineSection[] {
  const safeTarget = Math.min(STAGE6_MAX_SLIDES, Math.max(STAGE6_MIN_SLIDES, Math.round(targetCount) || 26));
  if (!Array.isArray(rawSections) || rawSections.length === 0) {
    return buildScaledOutlineSections(templateId, safeTarget);
  }

  const cleaned = rawSections
    .map((sec, idx) => ({
      id: (sec.id || `sec-${idx + 1}`).trim(),
      title: (sec.title || `หัวข้อช่วงที่ ${idx + 1}`).trim(),
      phase: VALID_PHASES.includes(sec.phase) ? sec.phase : 'Core Content',
      slideCount: Math.max(1, Math.min(STAGE6_MAX_SLIDES, Math.round(Number(sec.slideCount) || 1))),
      recommendedLayout: VALID_LAYOUTS.includes(sec.recommendedLayout)
        ? sec.recommendedLayout
        : 'two-column',
      description: (sec.description || '').trim(),
    }))
    .filter((s) => s.title.length > 0);

  if (cleaned.length === 0) {
    return buildScaledOutlineSections(templateId, safeTarget);
  }

  // Reconcile total slide count to match safeTarget exactly
  let sum = cleaned.reduce((acc, s) => acc + s.slideCount, 0);
  if (sum !== safeTarget) {
    const scaled = cleaned.map((s, idx) => ({
      ...s,
      slideCount:
        idx === 0 && s.recommendedLayout === 'title' && safeTarget >= 8
          ? 1
          : Math.max(1, Math.round((s.slideCount / Math.max(1, sum)) * safeTarget)),
    }));
    sum = scaled.reduce((acc, s) => acc + s.slideCount, 0);
    let guard = 0;
    while (sum !== safeTarget && guard < 200) {
      guard++;
      if (sum < safeTarget) {
        const candidate =
          scaled.reduce((best, cur) => (cur.slideCount > best.slideCount ? cur : best), scaled[0]) ||
          scaled[0];
        candidate.slideCount += 1;
        sum += 1;
      } else {
        const candidate = scaled
          .filter((s) => s.slideCount > 1)
          .sort((a, b) => b.slideCount - a.slideCount)[0];
        if (!candidate) break;
        candidate.slideCount -= 1;
        sum -= 1;
      }
    }
    return scaled;
  }

  return cleaned;
}

export async function generateStage6Outline(params: {
  tqf: TqfExtractedData | null;
  syllabus: SyllabusExtractedData | null;
  stage3: Stage3MappingData | null;
  stage4: Stage4CourseOutlineData | null;
  weekNumber: number;
  targetSlideCount: number;
  outlineTemplateId: SlideOutlineTemplateId;
  customWeekTitle?: string;
  customSubtopics?: string[];
  customSourceText?: string;
  audience?: string;
  bloomLevels?: string[];
  onStage?: (stage: string) => void;
}): Promise<SlideOutlineSection[]> {
  const {
    tqf,
    syllabus,
    stage3,
    stage4,
    weekNumber,
    targetSlideCount,
    outlineTemplateId,
    customWeekTitle,
    customSubtopics,
    customSourceText,
    audience,
    bloomLevels,
    onStage,
  } = params;

  const slideCount = Math.min(STAGE6_MAX_SLIDES, Math.max(STAGE6_MIN_SLIDES, Math.round(targetSlideCount) || 26));
  const template =
    SLIDE_OUTLINE_TEMPLATES[outlineTemplateId] || SLIDE_OUTLINE_TEMPLATES['academic-obe'];
  const baseSections = buildScaledOutlineSections(outlineTemplateId, slideCount);

  const weekMap = stage3?.mappings.find((m) => m.weekNumber === weekNumber);
  const weekModule = stage4?.modules.find((m) => m.weekNumber === weekNumber);
  const courseContext = tqf
    ? buildCourseContextSummary(tqf, syllabus, weekNumber)
    : `บริบทรายวิชา:\n${(customSourceText || '').slice(0, 4000)}`;

  const schema = {
    type: Type.OBJECT,
    required: ['sections'],
    properties: {
      sections: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: ['title', 'phase', 'slideCount', 'recommendedLayout', 'description'],
          properties: {
            title: { type: Type.STRING },
            phase: { type: Type.STRING },
            slideCount: { type: Type.INTEGER },
            recommendedLayout: { type: Type.STRING },
            description: { type: Type.STRING },
          },
        },
      },
    },
  };

  const baseListText = baseSections
    .map(
      (s, i) =>
        `${i + 1}. "${s.title}" | phase=${s.phase} | slideCount=${s.slideCount} | layout=${s.recommendedLayout} | แนวทาง: ${s.description}`
    )
    .join('\n');

  const prompt = `จงปรับแต่งโครงร่างสไลด์ (Slide Outline) สำหรับสัปดาห์ที่ ${weekNumber} จำนวนรวมทั้งหมด **${slideCount} สไลด์พอดี** โดยยึดโครงสร้างของแม่แบบ "${template.name}" (${template.description})
กลุ่มเป้าหมาย: "${audience || 'นักศึกษาระดับปริญญาตรี'}"
ระดับ Bloom's Taxonomy: ${(bloomLevels && bloomLevels.length > 0 ? bloomLevels : ['Understand', 'Apply', 'Analyze']).join(', ')}
${customWeekTitle ? `หัวข้อหลักสัปดาห์ที่ ${weekNumber}: ${customWeekTitle}` : ''}
${customSubtopics && customSubtopics.length > 0 ? `หัวข้อย่อย: ${customSubtopics.join(' | ')}` : ''}

โครงสร้างตั้งต้นของแม่แบบ (ให้ปรับชื่อ title และ description ให้เฉพาะเจาะจงกับเนื้อหาวิชาจริงในสัปดาห์ที่ ${weekNumber} และสามารถเพิ่มหรือปรับช่วงได้ตามความเหมาะสมเมื่อสไลด์จำนวนมาก แต่ผลรวม slideCount ของทุก section ต้องเท่ากับ ${slideCount} พอดี):
${baseListText}

กติกา:
- ค่า phase ต้องเป็น 1 ใน 4 ค่านี้เท่านั้น: "Intro & Hook", "Core Content", "Case Study & Workshop", "Wrap-up & Q&A"
- ค่า recommendedLayout ต้องเป็น 1 ใน 8 ค่านี้เท่านั้น: "title", "two-column", "split-screen", "big-stat", "comparison-table", "card-grid", "process-steps", "dark-focus"
- ผลรวมของ slideCount ทุกช่วงต้องเท่ากับ ${slideCount} พอดี (สูงสุดไม่เกิน ${STAGE6_MAX_SLIDES})

${courseContext}
${weekMap ? `\nMapping สัปดาห์ที่ ${weekNumber}: CLO=[${weekMap.cloItems.join(', ')}] | LO=[${weekMap.loItems.join(', ')}] | SLO=[${weekMap.sloItems.join(', ')}]` : ''}
${weekModule ? `\nโมดูลจากขั้นตอนที่ 4: ${weekModule.moduleTitle} | แนวคิดหลัก: ${weekModule.coreConcepts.join(', ')}` : ''}`;

  const raw = await generateStructuredJson<{ sections: SlideOutlineSection[] }>({
    prompt,
    systemInstruction: `คุณคือผู้เชี่ยวชาญออกแบบโครงสร้างสไลด์การสอนระดับอุดมศึกษา (Instructional Presentation Architect) ${THAI_ACADEMIC_RULES}`,
    responseSchema: schema,
    onStage,
    stageLabel: `กำลังร่างโครงร่างสไลด์ (Outline) แบบ ${template.shortName} จำนวน ${slideCount} หน้า...`,
  });

  return normalizeOutlineSectionsForCount(raw.sections, outlineTemplateId, slideCount);
}

interface SlideSlotPlan {
  slideNumber: number;
  sectionTitle: string;
  sectionDescription: string;
  phase: SlidePhaseType;
  recommendedLayout: SlideLayoutType;
}

function buildSlideSlotPlan(sections: SlideOutlineSection[], totalSlides: number): SlideSlotPlan[] {
  const slots: SlideSlotPlan[] = [];
  for (const sec of sections) {
    for (let k = 0; k < sec.slideCount; k++) {
      if (slots.length >= totalSlides) break;
      const isFirstSlide = slots.length === 0;
      slots.push({
        slideNumber: slots.length + 1,
        sectionTitle: sec.title,
        sectionDescription: sec.description,
        phase: sec.phase,
        recommendedLayout: isFirstSlide ? 'title' : sec.recommendedLayout,
      });
    }
  }
  while (slots.length < totalSlides) {
    const lastSec = sections[sections.length - 1];
    slots.push({
      slideNumber: slots.length + 1,
      sectionTitle: lastSec?.title || 'เนื้อหาเพิ่มเติม',
      sectionDescription: lastSec?.description || '',
      phase: lastSec?.phase || 'Core Content',
      recommendedLayout: lastSec?.recommendedLayout || 'two-column',
    });
  }
  return slots;
}

function getTemplateStylePromptGuidance(templateId: SlideOutlineTemplateId): string {
  switch (templateId) {
    case 'academic-obe':
      return `สไตล์แม่แบบ "วิชาการ 3 แถบสี (Academic OBE)" (อ้างอิงสไลด์วิชาการ):
- สไลด์ Learning Outcomes ใช้ layout "card-grid" โดยมี bulletPoints 3 ข้อในรูปแบบ "หัวข้อผลลัพธ์: คำอธิบายสั้นๆ (LO1)" เพื่อให้แสดงเป็นการ์ด 3 ใบสวยงาม
- สไลด์เนื้อหาหลัก ("two-column") ให้เขียนประเด็นหลัก 3–4 ข้อสั้นกระชับ และข้อสุดท้ายขึ้นต้นด้วย "สาระสำคัญ: " เพื่อแสดงในกล่องไฮไลต์สีฟ้าด้านล่าง
- สไลด์เปรียบเทียบ/สมการ ใช้ "card-grid" (2–3 ข้อในรูปแบบ "หัวข้อการ์ด: คำอธิบายหรือสมการ")
- สไลด์สถิติ ("big-stat") ระบุ bigStatValue ชัดเจน เช่น "80%+" พร้อม bigStatLabel และคำอธิบายฝั่งขวา
- สไลด์สุดท้ายใช้ layout "title" เป็นบทส่งท้าย (Thank You) พร้อมคำคมให้กำลังใจและสรุปช่องทางเรียนรู้`;
    case 'tech-seminar':
      return `สไตล์แม่แบบ "สัมมนา & เวิร์กชอปดิจิทัล (Tech Seminar)":
- สไลด์ Pain Points / ความท้าทาย ใช้ layout "dark-focus" พร้อม bulletPoints 3–4 ข้อสั้นทรงพลัง
- สไลด์โครงสร้างเนื้อหาหลัก ใช้ layout "card-grid" พร้อม bulletPoints 4–6 ข้อในรูปแบบ "หัวข้อการ์ด: คำอธิบายกระชับ 1–2 บรรทัด"
- สไลด์ Case Study & บทเรียน ใช้ layout "split-screen" (ฝั่งซ้ายเคสตัวอย่าง + ฝั่งขวาบทเรียนลำดับข้อ)
- สไลด์ Workshop ใช้ layout "process-steps" พร้อม bulletPoints 4 ข้อในรูปแบบ "STEP 1 (15 นาที): รายละเอียดกิจกรรม..." เพื่อให้แสดงเป็นการ์ด 4 ขั้นตอนพร้อมป้ายเวลาทรงกลม
- สไลด์สถิติ ใช้ layout "big-stat" พร้อมตัวเลขเด่นและข้อมูลเชิงลึก`;
    case 'corporate-gray':
      return `สไตล์แม่แบบ "มินิมอลเทาสุขุม (Corporate Gray)":
- เน้นความกระชับระดับผู้บริหาร เรียบหรู สบายตา
- สไลด์ 4 เสาหลัก ใช้ layout "card-grid" พร้อม bulletPoints 4 ข้อในรูปแบบ "หัวข้อเสาหลัก: คำอธิบายกระชับ" เพื่อแสดงเป็นแถบสีเทาสลับเฉด 4 คอลัมน์
- สไลด์กรณีศึกษา/โครงการเด่น ใช้ layout "dark-focus" (ภาพซ้าย + การ์ดเทาเข้มซ้อนทับขวา) พร้อม 3–4 ประเด็นสำคัญ
- สไลด์กระบวนการ ใช้ layout "process-steps" พร้อม 4 ขั้นตอนในรูปแบบ "ชื่อขั้นตอน: รายละเอียดการปฏิบัติ" เพื่อแสดงบนแถบ Process Ribbon 4 วงกลม`;
    default:
      return `สไตล์แม่แบบ "มาตรฐาน 4 ช่วงการสอน (Standard 16:9)":
- สลับเลย์เอาต์หลากหลายทั้ง title, two-column, split-screen, big-stat, comparison-table, card-grid และ process-steps ให้เหมาะกับเนื้อหาแต่ละหน้า`;
  }
}

export async function generateStage6Slides(params: {
  tqf: TqfExtractedData | null;
  syllabus: SyllabusExtractedData | null;
  stage3: Stage3MappingData | null;
  stage4: Stage4CourseOutlineData | null;
  stage5Textbook: TextbookGeneratedData | null;
  weekNumber: number;
  targetSlideCount: number;
  designConfig?: SlideDesignConfig;
  customWeekTitle?: string;
  customSubtopics?: string[];
  customSourceText?: string;
  onStage?: (stage: string) => void;
}): Promise<Stage6SlidesData> {
  const {
    tqf,
    syllabus,
    stage3,
    stage4,
    stage5Textbook,
    weekNumber,
    targetSlideCount,
    designConfig,
    customWeekTitle,
    customSubtopics,
    customSourceText,
    onStage,
  } = params;

  const outlineTemplateId: SlideOutlineTemplateId =
    designConfig?.outlineTemplateId && designConfig.outlineTemplateId in SLIDE_OUTLINE_TEMPLATES
      ? designConfig.outlineTemplateId
      : 'academic-obe';
  const templateDef = SLIDE_OUTLINE_TEMPLATES[outlineTemplateId];
  const defaultPreset =
    SLIDE_THEME_PRESETS[templateDef.defaultThemePreset] || SLIDE_THEME_PRESETS['modern-academic'];

  const defaultBloomLevels = ['Understand (เข้าใจ)', 'Apply (ประยุกต์ใช้)', 'Analyze (วิเคราะห์)'];
  const resolvedBloomLevels =
    Array.isArray(designConfig?.bloomLevels) && designConfig.bloomLevels.length > 0
      ? designConfig.bloomLevels.map((b) => String(b).trim()).filter(Boolean)
      : defaultBloomLevels;
  const resolvedLanguageStyle =
    designConfig?.languageStyle?.trim() ||
    'ภาษาไทยร่วมสมัย กระชับ เข้าใจง่าย เป็นกันเองแต่ได้สาระวิชาการ';

  const resolvedSlideCount = Math.min(
    STAGE6_MAX_SLIDES,
    Math.max(STAGE6_MIN_SLIDES, Number(designConfig?.targetSlideCount || targetSlideCount) || 26)
  );

  const normalizedOutline = normalizeOutlineSectionsForCount(
    designConfig?.outlineSections,
    outlineTemplateId,
    resolvedSlideCount
  );

  const effectiveConfig: SlideDesignConfig = {
    audience: designConfig?.audience?.trim() || 'Gen Z ปริญญาตรี ปี 1',
    languageStyle: resolvedLanguageStyle,
    bloomLevels: resolvedBloomLevels,
    durationMinutes: Math.min(240, Math.max(30, Number(designConfig?.durationMinutes) || 90)),
    targetSlideCount: resolvedSlideCount,
    outlineTemplateId,
    outlineSections: normalizedOutline,
    bodyFontSizePt: STAGE6_BODY_FONT_SIZE_PT,
    theme: {
      presetId: designConfig?.theme?.presetId || templateDef.defaultThemePreset,
      primaryHex: designConfig?.theme?.primaryHex || defaultPreset.primaryHex,
      accentHex: designConfig?.theme?.accentHex || defaultPreset.accentHex,
      bgHex: designConfig?.theme?.bgHex || defaultPreset.bgHex,
      surfaceHex: designConfig?.theme?.surfaceHex || defaultPreset.surfaceHex,
      textHex: designConfig?.theme?.textHex || defaultPreset.textHex,
      fontFamily: designConfig?.theme?.fontFamily || 'Kanit',
    },
  };

  const duration = effectiveConfig.durationMinutes;
  const slideCount = effectiveConfig.targetSlideCount;
  const slotPlans = buildSlideSlotPlan(normalizedOutline, slideCount);

  const slideItemSchema = {
    type: Type.OBJECT,
    required: [
      'slideNumber',
      'phase',
      'sectionTag',
      'layout',
      'title',
      'bulletPoints',
      'visualCue',
      'imageKeywords',
      'imageCaption',
      'speakerNotes',
      'durationMinutes',
      'alignedSlo',
    ],
    properties: {
      slideNumber: { type: Type.INTEGER },
      phase: { type: Type.STRING },
      sectionTag: { type: Type.STRING },
      layout: { type: Type.STRING },
      title: { type: Type.STRING },
      bulletPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
      visualCue: { type: Type.STRING },
      imageKeywords: { type: Type.STRING },
      imageCaption: { type: Type.STRING },
      bigStatValue: { type: Type.STRING },
      bigStatLabel: { type: Type.STRING },
      tableHeaders: { type: Type.ARRAY, items: { type: Type.STRING } },
      tableRows: {
        type: Type.ARRAY,
        items: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      speakerNotes: { type: Type.STRING },
      durationMinutes: { type: Type.NUMBER },
      alignedSlo: { type: Type.STRING },
    },
  };

  const schema = {
    type: Type.OBJECT,
    required: [
      'weekNumber',
      'weekLabel',
      'topicTitle',
      'totalDurationMinutes',
      'targetSlideCount',
      'themeNote',
      'slides',
    ],
    properties: {
      weekNumber: { type: Type.INTEGER },
      weekLabel: { type: Type.STRING },
      topicTitle: { type: Type.STRING },
      totalDurationMinutes: { type: Type.INTEGER },
      targetSlideCount: { type: Type.INTEGER },
      themeNote: { type: Type.STRING },
      slides: {
        type: Type.ARRAY,
        items: slideItemSchema,
      },
    },
  };

  const weekMap = stage3?.mappings.find((m) => m.weekNumber === weekNumber);
  const weekModule = stage4?.modules.find((m) => m.weekNumber === weekNumber);
  const textbookExcerpt = stage5Textbook
    ? `สรุปเอกสารคำสอนจากขั้นตอนที่ 5 (${stage5Textbook.title}):\n${stage5Textbook.sections
        .map((s) => `## ${s.title}\n${(s.markdown || '').slice(0, 1100)}`)
        .join('\n\n')
        .slice(0, 8500)}`
    : '';

  const courseContext = tqf
    ? buildCourseContextSummary(tqf, syllabus, weekNumber)
    : `บริบทรายวิชาจากเอกสารที่ผู้ใช้นำเข้า:\n${(customSourceText || '').slice(0, 8000)}`;

  const outlineOverviewText = normalizedOutline
    .map(
      (sec, idx) =>
        `${idx + 1}. [${sec.phase}] ${sec.title} (${sec.slideCount} หน้า · แนะนำ layout: ${sec.recommendedLayout}) — ${sec.description}`
    )
    .join('\n');

  const templateGuidance = getTemplateStylePromptGuidance(outlineTemplateId);
  const speakerNoteWordRange = slideCount > 45 ? '50–90 คำต่อสไลด์' : '80–130 คำต่อสไลด์';

  // Split into safe batches (max 25 slides per AI call) so up to 90 slides never hit output token limits
  const MAX_SLIDES_PER_BATCH = 25;
  const batches: SlideSlotPlan[][] = [];
  for (let start = 0; start < slotPlans.length; start += MAX_SLIDES_PER_BATCH) {
    batches.push(slotPlans.slice(start, start + MAX_SLIDES_PER_BATCH));
  }

  let resolvedWeekLabel = `สัปดาห์ที่ ${weekNumber}`;
  let resolvedTopicTitle =
    customWeekTitle || weekMap?.topic || weekModule?.moduleTitle || `สัปดาห์ที่ ${weekNumber}`;
  let resolvedThemeNote = `${templateDef.name} · ฟอนต์ ${effectiveConfig.theme.fontFamily} (เนื้อหา 16 pt) · 16:9 Widescreen`;

  type RawSlide = Stage6SlidesData['slides'][number];
  const collectedRawSlides: Array<{ raw: RawSlide; slot: SlideSlotPlan }> = [];
  const generatedTitlesSoFar: string[] = [];

  for (let bIdx = 0; bIdx < batches.length; bIdx++) {
    const batchSlots = batches[bIdx];
    const startNo = batchSlots[0].slideNumber;
    const endNo = batchSlots[batchSlots.length - 1].slideNumber;
    const batchSizeCount = batchSlots.length;

    const batchSlotInstruction = batchSlots
      .map(
        (sl) =>
          `- สไลด์ที่ ${sl.slideNumber}: ช่วง "${sl.sectionTitle}" | phase="${sl.phase}" | layout="${sl.recommendedLayout}"${sl.sectionDescription ? ` | แนวทาง: ${sl.sectionDescription}` : ''}`
      )
      .join('\n');

    const batchContextNote =
      batches.length > 1
        ? `\nนี่คือการสร้างชุดที่ ${bIdx + 1}/${batches.length} (เฉพาะสไลด์หมายเลข ${startNo} ถึง ${endNo} จากทั้งหมด ${slideCount} หน้า — ต้องสร้างอาร์เรย์ slides ให้ครบตรงตามจำนวน **${batchSizeCount} หน้า** ตั้งแต่ slideNumber=${startNo} ถึง ${endNo} พอดี ห้ามสร้างซ้ำกับสไลด์ก่อนหน้า)${
            generatedTitlesSoFar.length > 0
              ? `\nหัวข้อสไลด์ที่สร้างไปแล้วก่อนหน้า (ห้ามซ้ำ ให้ต่อยอดเนื้อหาให้ต่อเนื่อง):\n- ${generatedTitlesSoFar.slice(-25).join('\n- ')}`
              : ''
          }`
        : '';

    const prompt = `จงออกแบบชุดสไลด์ประกอบการสอน 16:9 Widescreen สำหรับสัปดาห์ที่ ${weekNumber}
จำนวนสไลด์ทั้งหมดของบทเรียน: ${slideCount} หน้า (เวลาสอนรวม ${duration} นาที · เฉลี่ย ${(duration / slideCount).toFixed(1)} นาที/สไลด์)
${batchContextNote}

กลุ่มเป้าหมายผู้เรียน: "${effectiveConfig.audience}"
ภาษาและระดับภาษาที่ใช้กับกลุ่มเป้าหมาย (บังคับใช้ตลอดทั้งข้อความบนสไลด์และ Speaker Notes): "${resolvedLanguageStyle}"
ระดับ Bloom's Taxonomy ที่ผู้สอนกำหนด: ${resolvedBloomLevels.join(' → ')}
แม่แบบ Outline ที่ผู้สอนเลือก: ${templateDef.name} (ฟอนต์หลัก: ${effectiveConfig.theme.fontFamily} · ตัวหนังสือเนื้อหาอ่าน 16 pt)
${customWeekTitle ? `หัวข้อหลักของสัปดาห์ที่เลือก: ${customWeekTitle}` : ''}
${customSubtopics && customSubtopics.length > 0 ? `หัวข้อย่อยที่ต้องสอนครบถ้วน:\n- ${customSubtopics.join('\n- ')}` : ''}

โครงร่างสไลด์ทั้งหมด (Outline ที่ผู้สอนกำหนด):
${outlineOverviewText}

แผนรายหน้าสำหรับชุดนี้ (ต้องสร้างครบทุกหน้าตามลำดับและเลขหน้าต่อไปนี้จำนวน ${batchSizeCount} หน้าพอดี):
${batchSlotInstruction}

${templateGuidance}

กติกาการออกแบบสไลด์มืออาชีพ (ห้ามละเมิด):
- หลัก "One Idea per Slide" และรองรับตัวหนังสือเนื้อหาขนาด 16 pt: ข้อความบนสไลด์ต้องกระชับ อ่านง่าย สบายตา (3–5 bulletPoints สั้นๆ ต่อหน้า หรือ 4–6 การ์ดสั้นๆ สำหรับ card-grid ห้ามใส่ย่อหน้ายาวเป็นพืด!)
- เลือกค่า layout จาก 8 ค่านี้เท่านั้นให้สอดคล้องกับแผนรายหน้าข้างต้น:
  1) "title" (หน้าปก / หน้าคั่นช่วง / หน้าปิดท้าย Thank You & Q&A)
  2) "two-column" (ฝั่งซ้ายข้อความ + ฝั่งขวาภาพ CC0 หรือกล่องสรุป TL;DR)
  3) "split-screen" (แบ่งจอซ้าย-ขวา: แผงบริบท/เคส + รายการบทเรียนหรือภาพเต็มกรอบ)
  4) "big-stat" (ตัวเลขสถิติ/ข้อความเน้นขนาดใหญ่ ต้องกรอก bigStatValue และ bigStatLabel สั้นๆ ควบคู่กับ bulletPoints 2–4 ข้อ)
  5) "comparison-table" (ตารางเปรียบเทียบ ต้องกรอก tableHeaders 3–4 คอลัมน์ และ tableRows 3–4 แถวกระชับๆ พร้อม bulletPoints สรุป 1–2 ข้อ)
  6) "card-grid" (ตารางการ์ด 2–6 ใบ เช่น Learning Outcomes 3 ใบ, เนื้อหาหลัก 6 ช่อง, หรือ 4 เสาหลัก ให้เขียนแต่ละข้อใน bulletPoints ในรูปแบบ "หัวข้อสั้น: คำอธิบายกระชับ")
  7) "process-steps" (ขั้นตอนกระบวนการ/Workshop 3–4 ขั้นตอน ให้เขียนแต่ละข้อใน bulletPoints ในรูปแบบ "STEP 1 (15 นาที): รายละเอียด..." หรือ "ชื่อขั้น: รายละเอียด")
  8) "dark-focus" (สไลด์เน้นประเด็นสำคัญ/Pain Points/กรณีศึกษาเด่นบนพื้นเข้ม มี bulletPoints 3–4 ข้อชัดเจน)
- รูปภาพ CC0: ทุกสไลด์ต้องระบุ "imageKeywords" เป็นคำค้นหาภาษาอังกฤษ 2–4 คำที่เห็นภาพชัดเจนสำหรับค้นภาพถ่ายจริง CC0 และ "imageCaption" เป็นคำบรรยายภาพสั้นๆ ภาษาไทย (ไม่เกิน 8 คำ)
- "speakerNotes": บทพูดบรรยายภาษาไทยธรรมชาติสำหรับอาจารย์ผู้สอนบนทุกสไลด์ เหมาะกับ "${effectiveConfig.audience}" (${speakerNoteWordRange})
- ระบุ phase ให้ตรงกับ 4 ค่านี้เท่านั้น: "Intro & Hook", "Core Content", "Case Study & Workshop", "Wrap-up & Q&A"

${courseContext}
${customSourceText && tqf ? `\nข้อมูลเพิ่มเติมจากเอกสารที่ผู้ใช้อัปโหลดในขั้นตอนที่ 6:\n${customSourceText.slice(0, 5000)}` : ''}
${weekMap ? `\nMapping สัปดาห์ที่ ${weekNumber}: CLO=[${weekMap.cloItems.join(', ')}] | LO=[${weekMap.loItems.join(', ')}] | SLO=[${weekMap.sloItems.join(', ')}]` : ''}
${weekModule ? `\nโมดูลจากขั้นตอนที่ 4: ${weekModule.moduleTitle} | แนวคิดหลัก: ${weekModule.coreConcepts.join(', ')}` : ''}
${textbookExcerpt}`;

    const batchStageLabel =
      batches.length > 1
        ? `กำลังร่างเนื้อหาสไลด์ช่วงที่ ${bIdx + 1}/${batches.length} (สไลด์ที่ ${startNo}–${endNo} จาก ${slideCount} หน้า · แม่แบบ ${templateDef.shortName})...`
        : `กำลังร่างเนื้อหาสไลด์ตาม Outline "${templateDef.shortName}" จำนวน ${slideCount} หน้า (สัปดาห์ที่ ${weekNumber})...`;

    const raw = await generateStructuredJson<Omit<Stage6SlidesData, 'generatedAt'>>({
      prompt,
      systemInstruction: `คุณคือผู้เชี่ยวชาญการออกแบบสื่อนำเสนอ (Presentation Designer) และอาจารย์มหาวิทยาลัยประสบการณ์ 20+ ปี เชี่ยวชาญการสื่อสารกับผู้เรียน ${effectiveConfig.audience} ${THAI_ACADEMIC_RULES}`,
      responseSchema: schema,
      onStage,
      stageLabel: batchStageLabel,
    });

    if (bIdx === 0) {
      if (raw.weekLabel) resolvedWeekLabel = raw.weekLabel;
      if (!customWeekTitle && raw.topicTitle) resolvedTopicTitle = raw.topicTitle;
      if (raw.themeNote) resolvedThemeNote = raw.themeNote;
    }

    const batchItems = Array.isArray(raw.slides) ? raw.slides : [];
    for (let i = 0; i < batchItems.length; i++) {
      const slot = batchSlots[Math.min(i, batchSlots.length - 1)];
      collectedRawSlides.push({ raw: batchItems[i], slot });
      if (batchItems[i]?.title) {
        generatedTitlesSoFar.push(String(batchItems[i].title).trim());
      }
    }
  }

  const ts = Date.now();
  const baseSlides = collectedRawSlides.slice(0, STAGE6_MAX_SLIDES).map(({ raw: s, slot }, i, arr) => {
    const layout = normalizeSlideLayout(s.layout, i, slot?.recommendedLayout);
    const phase = normalizeSlidePhase(s.phase, i, arr.length, slot?.phase);
    const maxBullets = layout === 'card-grid' ? 6 : 5;
    const bullets = Array.isArray(s.bulletPoints)
      ? s.bulletPoints.map((b) => String(b).trim()).filter(Boolean).slice(0, maxBullets)
      : [];
    return {
      ...s,
      id: `slide-${weekNumber}-${ts}-${i + 1}`,
      slideNumber: i + 1,
      phase,
      sectionTag: (s.sectionTag || slot?.sectionTitle || phase).trim(),
      layout,
      title: (s.title || slot?.sectionTitle || `สไลด์ที่ ${i + 1}`).trim(),
      bulletPoints: bullets,
      visualCue: (s.visualCue || 'จัดวางภาพประกอบ CC0 สัดส่วน 40% ข้อความ : 60% ภาพและพื้นที่ว่าง').trim(),
      imageKeywords: (s.imageKeywords || 'modern education classroom presentation').trim(),
      imageCaption: (s.imageCaption || s.title || '').trim(),
      bigStatValue: layout === 'big-stat' ? (s.bigStatValue || '100%').trim() : s.bigStatValue,
      bigStatLabel:
        layout === 'big-stat' ? (s.bigStatLabel || 'ประเด็นสำคัญประจำหัวข้อ').trim() : s.bigStatLabel,
      tableHeaders: Array.isArray(s.tableHeaders) ? s.tableHeaders.slice(0, 4) : undefined,
      tableRows: Array.isArray(s.tableRows)
        ? s.tableRows.slice(0, 5).map((r) => (Array.isArray(r) ? r.slice(0, 4) : []))
        : undefined,
      speakerNotes: (s.speakerNotes || '').trim(),
      durationMinutes:
        Number(s.durationMinutes) || Number((duration / Math.max(1, arr.length)).toFixed(1)),
      alignedSlo: (s.alignedSlo || `SLO สัปดาห์ที่ ${weekNumber}`).trim(),
    };
  });

  // Enrich slides with real CC0 images in parallel batches of 6 with query cache (fast even for 90 slides)
  onStage?.(`กำลังค้นหาและแทรกรูปภาพ CC0 ถูกลิขสิทธิ์สำหรับ ${baseSlides.length} สไลด์...`);
  const usedUrls = new Set<string>();
  const queryCache = new Map<string, Cc0ImageCandidate[]>();
  const batchSize = 6;

  for (let start = 0; start < baseSlides.length; start += batchSize) {
    const batch = baseSlides.slice(start, start + batchSize);
    await Promise.all(
      batch.map(async (slide) => {
        if (slide.layout === 'comparison-table' || slide.layout === 'process-steps') return;
        const query = (slide.imageKeywords || slide.title).trim();
        const cacheKey = query.toLowerCase();
        try {
          let candidates = queryCache.get(cacheKey);
          if (!candidates) {
            candidates = await searchCc0Images(query, 6);
            queryCache.set(cacheKey, candidates);
          }
          const picked = candidates.find((c) => !usedUrls.has(c.url)) || candidates[0];
          if (picked) {
            usedUrls.add(picked.url);
            slide.imageUrl = picked.url;
            slide.imageCredit = picked.credit;
          }
        } catch {
          // Leave imageUrl undefined so user can still pick or upload in Live Preview
        }
      })
    );
    const doneCount = Math.min(baseSlides.length, start + batch.length);
    onStage?.(`กำลังค้นหาและแทรกรูปภาพ CC0 ถูกลิขสิทธิ์ (${doneCount}/${baseSlides.length} สไลด์)...`);
  }

  return {
    weekNumber,
    weekLabel: resolvedWeekLabel,
    topicTitle: resolvedTopicTitle,
    totalDurationMinutes: duration,
    targetSlideCount: baseSlides.length || slideCount,
    themeNote: resolvedThemeNote,
    designConfig: effectiveConfig,
    slides: baseSlides,
    generatedAt: new Date().toISOString(),
  };
}

/* ============================================================
   STAGE 7: WEEKLY LESSON PLAN (90 MIN)
   ============================================================ */
export async function generateStage7LessonPlan(params: {
  tqf: TqfExtractedData;
  syllabus: SyllabusExtractedData | null;
  stage3: Stage3MappingData | null;
  stage5Textbook: TextbookGeneratedData | null;
  stage6Slides: Stage6SlidesData | null;
  weekNumber: number;
  onStage?: (stage: string) => void;
}): Promise<Stage7LessonPlanData> {
  const { tqf, syllabus, stage3, stage5Textbook, stage6Slides, weekNumber, onStage } = params;

  const schema = {
    type: Type.OBJECT,
    required: [
      'weekNumber',
      'weekLabel',
      'topicTitle',
      'totalDurationMinutes',
      'learningObjectives',
      'entries',
      'assessmentSummary',
      'preparationChecklist',
    ],
    properties: {
      weekNumber: { type: Type.INTEGER },
      weekLabel: { type: Type.STRING },
      topicTitle: { type: Type.STRING },
      totalDurationMinutes: { type: Type.INTEGER },
      learningObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
      entries: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: [
            'timeRange',
            'durationMinutes',
            'phase',
            'topic',
            'onsiteActivity',
            'onlineActivity',
            'mediaAndTools',
            'alignedSlo',
            'assessmentMethod',
          ],
          properties: {
            timeRange: { type: Type.STRING },
            durationMinutes: { type: Type.INTEGER },
            phase: { type: Type.STRING },
            topic: { type: Type.STRING },
            onsiteActivity: { type: Type.STRING },
            onlineActivity: { type: Type.STRING },
            mediaAndTools: { type: Type.STRING },
            alignedSlo: { type: Type.STRING },
            assessmentMethod: { type: Type.STRING },
          },
        },
      },
      assessmentSummary: { type: Type.STRING },
      preparationChecklist: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
  };

  const weekMap = stage3?.mappings.find((m) => m.weekNumber === weekNumber);
  const slidesSummary = stage6Slides
    ? `\nสไลด์จากขั้นตอนที่ 6 (${stage6Slides.slides.length} แผ่น): ${stage6Slides.slides
        .map((s) => `[${s.slideNumber}] ${s.title}`)
        .join(' | ')}`
    : '';

  const prompt = `จงจัดทำ "แผนการสอนประจำสัปดาห์ (Weekly Lesson Plan)" ความยาวรวม 90 นาทีเต็ม สำหรับสัปดาห์ที่ ${weekNumber}:
- ตาราง entries ต้องแบ่งช่วงเวลารายนาทีต่อเนื่องกันตั้งแต่นาทีที่ 00–90 (รวม exactly 90 นาที) เช่น ขั้นนำเข้าสู่บทเรียน & Pre-test, ขั้นบรรยายและเชื่อมโยงแนวคิด, ขั้นกิจกรรม Active Learning, ขั้นอภิปรายแลกเปลี่ยน, ขั้นสรุปและ Post-test
- ทุกช่วงเวลาต้องระบุชัดเจนทั้งกิจกรรมแบบ On-site และแบบ Online, สื่อและเครื่องมือที่ใช้ (อ้างอิงหมายเลขสไลด์และเอกสารคำสอน), รหัส SLO ที่วัดผล และวิธีการประเมินผล
- ระบุ learningObjectives, assessmentSummary และ preparationChecklist สำหรับผู้สอน

${buildCourseContextSummary(tqf, syllabus, weekNumber)}
${weekMap ? `\nMapping สัปดาห์ที่ ${weekNumber}: CLO=[${weekMap.cloItems.join(', ')}] | LO=[${weekMap.loItems.join(', ')}] | SLO=[${weekMap.sloItems.join(', ')}] | การประเมิน=[${weekMap.assessmentMethods.join(', ')}]` : ''}
${stage5Textbook ? `\nหัวข้อเอกสารคำสอนขั้นตอนที่ 5: ${stage5Textbook.title}` : ''}${slidesSummary}`;

  const raw = await generateStructuredJson<Omit<Stage7LessonPlanData, 'generatedAt'>>({
    prompt,
    systemInstruction: `คุณคืออาจารย์มหาวิทยาลัยและ Instructional Designer ผู้เชี่ยวชาญการสอนแบบ On-site และ Online ${THAI_ACADEMIC_RULES}`,
    responseSchema: schema,
    onStage,
    stageLabel: `กำลังจัดทำแผนการสอน 90 นาที (On-site & Online) สำหรับสัปดาห์ที่ ${weekNumber}...`,
  });

  const ts = Date.now();
  return {
    weekNumber,
    weekLabel: raw.weekLabel || `สัปดาห์ที่ ${weekNumber}`,
    topicTitle: raw.topicTitle || weekMap?.topic || `สัปดาห์ที่ ${weekNumber}`,
    totalDurationMinutes: Number(raw.totalDurationMinutes) || 90,
    learningObjectives: Array.isArray(raw.learningObjectives) ? raw.learningObjectives : [],
    entries: (raw.entries || []).map((e, i) => ({
      ...e,
      id: `lp-${weekNumber}-${ts}-${i + 1}`,
      durationMinutes: Number(e.durationMinutes) || 10,
    })),
    assessmentSummary: raw.assessmentSummary || '',
    preparationChecklist: Array.isArray(raw.preparationChecklist) ? raw.preparationChecklist : [],
    generatedAt: new Date().toISOString(),
  };
}

/* ============================================================
   STAGE 8: PRE-TEST & POST-TEST
   ============================================================ */
export async function generateStage8PrePostTest(params: {
  tqf: TqfExtractedData;
  syllabus: SyllabusExtractedData | null;
  stage3: Stage3MappingData | null;
  stage5Textbook: TextbookGeneratedData | null;
  weekNumber: number;
  questionConfig?: Stage8QuestionConfig;
  onStage?: (stage: string) => void;
}): Promise<Stage8AssessmentData> {
  const { tqf, syllabus, stage3, stage5Textbook, weekNumber, questionConfig, onStage } = params;

  const easyCount = Math.min(20, Math.max(0, Math.round(questionConfig?.easyCount ?? 2)));
  const mediumCount = Math.min(20, Math.max(0, Math.round(questionConfig?.mediumCount ?? 2)));
  const hardCount = Math.min(20, Math.max(0, Math.round(questionConfig?.hardCount ?? 1)));
  const effectiveConfig: Stage8QuestionConfig =
    easyCount + mediumCount + hardCount > 0
      ? { easyCount, mediumCount, hardCount }
      : { easyCount: 2, mediumCount: 2, hardCount: 1 };
  const totalPerSet =
    effectiveConfig.easyCount + effectiveConfig.mediumCount + effectiveConfig.hardCount;

  const questionSchema = {
    type: Type.OBJECT,
    required: [
      'questionNumber',
      'type',
      'difficulty',
      'sloCode',
      'bloomLevel',
      'prompt',
      'choices',
      'correctAnswer',
      'explanation',
      'points',
    ],
    properties: {
      questionNumber: { type: Type.INTEGER },
      type: { type: Type.STRING, description: 'mcq หรือ essay' },
      difficulty: { type: Type.STRING, description: 'ต้องเป็นค่าใดค่าหนึ่งเท่านั้น: ง่าย, ปานกลาง, หรือ ยาก' },
      sloCode: { type: Type.STRING },
      bloomLevel: { type: Type.STRING },
      prompt: { type: Type.STRING },
      choices: { type: Type.ARRAY, items: { type: Type.STRING } },
      correctAnswer: { type: Type.STRING },
      explanation: { type: Type.STRING },
      points: { type: Type.INTEGER },
    },
  };

  const schema = {
    type: Type.OBJECT,
    required: ['weekNumber', 'weekLabel', 'topicTitle', 'instructions', 'preTest', 'postTest', 'scoringGuide'],
    properties: {
      weekNumber: { type: Type.INTEGER },
      weekLabel: { type: Type.STRING },
      topicTitle: { type: Type.STRING },
      instructions: { type: Type.STRING },
      preTest: { type: Type.ARRAY, items: questionSchema },
      postTest: { type: Type.ARRAY, items: questionSchema },
      scoringGuide: { type: Type.STRING },
    },
  };

  const weekMap = stage3?.mappings.find((m) => m.weekNumber === weekNumber);
  const textbookExcerpt = stage5Textbook
    ? `\nเนื้อหาหลักจากเอกสารคำสอนขั้นตอนที่ 5:\n${stage5Textbook.sections
        .map((s) => `- ${s.title}: ${(s.markdown || '').slice(0, 500)}`)
        .join('\n')
        .slice(0, 4500)}`
    : '';

  const prompt = `จงสร้างชุดข้อสอบ "Pre-test" และ "Post-test" แบบคู่ขนาน (Parallel Forms) สำหรับสัปดาห์ที่ ${weekNumber} ตามจำนวนและระดับความยากที่ผู้สอนกำหนดอย่างเคร่งครัด:

จำนวนข้อสอบต่อ 1 ชุด (รวมทั้งหมด **${totalPerSet} ข้อ** สำหรับ Pre-test และ **${totalPerSet} ข้อ** สำหรับ Post-test):
- **ระดับง่าย (difficulty: "ง่าย")**: จำนวน **${effectiveConfig.easyCount} ข้อ** (วัดระดับ Remember / Understand — ความรู้ความจำ นิยาม หลักการพื้นฐาน เหมาะกับปรนัย 4 ตัวเลือก type: "mcq", 1 คะแนน)
- **ระดับปานกลาง (difficulty: "ปานกลาง")**: จำนวน **${effectiveConfig.mediumCount} ข้อ** (วัดระดับ Apply / Analyze — การประยุกต์ใช้ การเปรียบเทียบ การจำแนกกรณีตัวอย่าง ใช้ปรนัย 4 ตัวเลือก type: "mcq", 2 คะแนน)
- **ระดับยาก (difficulty: "ยาก")**: จำนวน **${effectiveConfig.hardCount} ข้อ** (วัดระดับ Evaluate / Create — การวิเคราะห์กรณีศึกษาซับซ้อน การประเมินตัดสินใจ หรือการออกแบบแนวทางแก้ปัญหา สามารถออกเป็นข้อปรนัยเชิงสถานการณ์ซับซ้อนหรืออัตนัย type: "essay", 3–5 คะแนน)

ข้อกำหนดบังคับ:
1. ชุด **preTest** ต้องมีครบ **${totalPerSet} ข้อพอดี** เรียงลำดับจาก ระดับง่าย (${effectiveConfig.easyCount} ข้อ) → ระดับปานกลาง (${effectiveConfig.mediumCount} ข้อ) → ระดับยาก (${effectiveConfig.hardCount} ข้อ)
2. ชุด **postTest** ต้องมีครบ **${totalPerSet} ข้อพอดี** ด้วยสัดส่วนความยากเดียวกันเป๊ะ (ง่าย ${effectiveConfig.easyCount} ข้อ, ปานกลาง ${effectiveConfig.mediumCount} ข้อ, ยาก ${effectiveConfig.hardCount} ข้อ) วัด SLO และระดับ Bloom's Taxonomy คู่ขนานกับ Pre-test โดยเปลี่ยนโจทย์/สถานการณ์ใหม่เพื่อวัดพัฒนาการเรียนรู้ที่แท้จริง
3. ค่า field "difficulty" ต้องระบุเป็นคำใดคำหนึ่งเท่านั้น: "ง่าย", "ปานกลาง", หรือ "ยาก"
4. ทุกข้อต้องระบุ sloCode (รหัส SLO กำกับทุกข้อ), bloomLevel, correctAnswer (เฉลย/แนวคำตอบ), explanation (คำอธิบายเหตุผลเชิงวิชาการ) และ points
5. สำหรับข้อปรนัย (type: "mcq") ต้องมีตัวเลือก 4 ข้อ (ก., ข., ค., ง.) และสำหรับข้ออัตนัย (type: "essay") ให้ choices เป็น []

${buildCourseContextSummary(tqf, syllabus, weekNumber)}
${weekMap ? `\nSLO ประจำสัปดาห์ที่ ${weekNumber}: ${weekMap.sloItems.join(' | ')}` : ''}${textbookExcerpt}`;

  const raw = await generateStructuredJson<Omit<Stage8AssessmentData, 'generatedAt'>>({
    prompt,
    systemInstruction: `คุณคือผู้เชี่ยวชาญการวัดและประเมินผลการศึกษา (Educational Measurement & OBE Assessment) ${THAI_ACADEMIC_RULES}`,
    responseSchema: schema,
    onStage,
    stageLabel: `กำลังสร้างข้อสอบ Pre-test และ Post-test ชุดละ ${totalPerSet} ข้อ (ง่าย ${effectiveConfig.easyCount} / ปานกลาง ${effectiveConfig.mediumCount} / ยาก ${effectiveConfig.hardCount}) สำหรับสัปดาห์ที่ ${weekNumber}...`,
  });

  const normalizeDifficulty = (val: unknown, index: number): ExamDifficultyLabel => {
    const s = String(val ?? '').trim().toLowerCase();
    if (s.includes('ง่าย') || s === 'easy') return 'ง่าย';
    if (s.includes('ยาก') || s === 'hard') return 'ยาก';
    if (s.includes('ปานกลาง') || s.includes('กลาง') || s === 'medium') return 'ปานกลาง';
    if (index < effectiveConfig.easyCount) return 'ง่าย';
    if (index < effectiveConfig.easyCount + effectiveConfig.mediumCount) return 'ปานกลาง';
    return 'ยาก';
  };

  const ts = Date.now();
  const mapQ = (arr: Stage8AssessmentData['preTest'], prefix: string) =>
    (arr || []).map((q, i) => ({
      ...q,
      id: `${prefix}-${weekNumber}-${ts}-${i + 1}`,
      questionNumber: i + 1,
      type: (q.type === 'essay' ? 'essay' : 'mcq') as 'mcq' | 'essay',
      difficulty: normalizeDifficulty(q.difficulty, i),
      choices: Array.isArray(q.choices) ? q.choices : [],
      points: Number(q.points) || (q.type === 'essay' ? 5 : 1),
    }));

  return {
    weekNumber,
    weekLabel: raw.weekLabel || `สัปดาห์ที่ ${weekNumber}`,
    topicTitle: raw.topicTitle || weekMap?.topic || `สัปดาห์ที่ ${weekNumber}`,
    instructions:
      raw.instructions ||
      `แบบทดสอบคู่ขนานก่อนเรียน (Pre-test) และหลังเรียน (Post-test) ชุดละ ${totalPerSet} ข้อ (ง่าย ${effectiveConfig.easyCount} ข้อ · ปานกลาง ${effectiveConfig.mediumCount} ข้อ · ยาก ${effectiveConfig.hardCount} ข้อ)`,
    questionConfig: effectiveConfig,
    preTest: mapQ(raw.preTest, 'pre'),
    postTest: mapQ(raw.postTest, 'post'),
    scoringGuide: raw.scoringGuide || '',
    generatedAt: new Date().toISOString(),
  };
}

/* ============================================================
   STAGE 9: WEEKLY ACTIVE LEARNING ACTIVITY & RUBRIC
   ============================================================ */
export async function generateStage9ActiveActivity(params: {
  tqf: TqfExtractedData;
  syllabus: SyllabusExtractedData | null;
  stage3: Stage3MappingData | null;
  stage5Textbook: TextbookGeneratedData | null;
  weekNumber: number;
  onStage?: (stage: string) => void;
}): Promise<Stage9ActivityData> {
  const { tqf, syllabus, stage3, stage5Textbook, weekNumber, onStage } = params;

  const schema = {
    type: Type.OBJECT,
    required: [
      'weekNumber',
      'weekLabel',
      'topicTitle',
      'activityTitle',
      'activityType',
      'groupMode',
      'durationMinutes',
      'alignedSloCodes',
      'scenarioOrPrompt',
      'stepByStepInstructions',
      'worksheetTemplateMarkdown',
      'rubric',
    ],
    properties: {
      weekNumber: { type: Type.INTEGER },
      weekLabel: { type: Type.STRING },
      topicTitle: { type: Type.STRING },
      activityTitle: { type: Type.STRING },
      activityType: { type: Type.STRING },
      groupMode: { type: Type.STRING },
      durationMinutes: { type: Type.INTEGER },
      alignedSloCodes: { type: Type.ARRAY, items: { type: Type.STRING } },
      scenarioOrPrompt: { type: Type.STRING },
      stepByStepInstructions: { type: Type.ARRAY, items: { type: Type.STRING } },
      worksheetTemplateMarkdown: { type: Type.STRING },
      rubric: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: ['criterion', 'sloCode', 'weightPoints', 'excellent', 'good', 'fair', 'needsImprovement'],
          properties: {
            criterion: { type: Type.STRING },
            sloCode: { type: Type.STRING },
            weightPoints: { type: Type.INTEGER },
            excellent: { type: Type.STRING },
            good: { type: Type.STRING },
            fair: { type: Type.STRING },
            needsImprovement: { type: Type.STRING },
          },
        },
      },
    },
  };

  const weekMap = stage3?.mappings.find((m) => m.weekNumber === weekNumber);
  const prompt = `จงออกแบบ "กิจกรรมรายสัปดาห์แบบ Active Learning" สำหรับสัปดาห์ที่ ${weekNumber} ให้สอดคล้องกับ Course Schedule และ SLO ประจำสัปดาห์:
1. ระบุชื่อกิจกรรม, รูปแบบ (เช่น PBL, Case-Based Learning, Workshop, Role-Play), ลักษณะกลุ่ม (เดี่ยว/กลุ่มย่อย 4–5 คน), ระยะเวลา และรหัส SLO ที่วัดผล
2. scenarioOrPrompt: โจทย์กรณีศึกษา/สถานการณ์จำลองที่สมจริงและท้าทายสำหรับผู้เรียนทุกเจเนอเรชัน
3. stepByStepInstructions: ขั้นตอนดำเนินกิจกรรมทีละขั้น (รองรับทั้งห้องเรียน On-site และ Online Breakout Room)
4. worksheetTemplateMarkdown: ใบงานแม่แบบ (Worksheet Template) ในรูปแบบ Markdown พร้อมช่องกรอกชื่อ-รหัสนักศึกษา, ตารางวิเคราะห์/คำถามนำ และพื้นที่สรุปผลที่นำไปพิมพ์แจกได้ทันที
5. rubric: เกณฑ์การให้คะแนน (Scoring Rubric 4 ระดับ: ดีเยี่ยม / ดี / พอใช้ / ควรปรับปรุง) อย่างน้อย 4 เกณฑ์ โดยมีรหัส SLO และคะแนนน้ำหนักกำกับทุกเกณฑ์

${buildCourseContextSummary(tqf, syllabus, weekNumber)}
${weekMap ? `\nMapping สัปดาห์ที่ ${weekNumber}: SLO=[${weekMap.sloItems.join(', ')}] | การประเมิน=[${weekMap.assessmentMethods.join(', ')}]` : ''}
${stage5Textbook ? `\nหัวข้อเอกสารคำสอนขั้นตอนที่ 5: ${stage5Textbook.title}` : ''}`;

  const raw = await generateStructuredJson<Omit<Stage9ActivityData, 'generatedAt'>>({
    prompt,
    systemInstruction: `คุณคือผู้เชี่ยวชาญการออกแบบการเรียนรู้เชิงรุก (Active Learning Designer) ระดับอุดมศึกษา ${THAI_ACADEMIC_RULES}`,
    responseSchema: schema,
    onStage,
    stageLabel: `กำลังออกแบบกิจกรรม Active Learning, ใบงานแม่แบบ และ Scoring Rubric สำหรับสัปดาห์ที่ ${weekNumber}...`,
  });

  const ts = Date.now();
  return {
    weekNumber,
    weekLabel: raw.weekLabel || `สัปดาห์ที่ ${weekNumber}`,
    topicTitle: raw.topicTitle || weekMap?.topic || `สัปดาห์ที่ ${weekNumber}`,
    activityTitle: raw.activityTitle || `กิจกรรมปฏิบัติการ สัปดาห์ที่ ${weekNumber}`,
    activityType: raw.activityType || 'Case-Based Learning / Workshop',
    groupMode: raw.groupMode || 'กลุ่มย่อย 4–5 คน',
    durationMinutes: Number(raw.durationMinutes) || 35,
    alignedSloCodes: Array.isArray(raw.alignedSloCodes) ? raw.alignedSloCodes : [],
    scenarioOrPrompt: normalizeThaiAcademicMarkdown(raw.scenarioOrPrompt || ''),
    stepByStepInstructions: Array.isArray(raw.stepByStepInstructions) ? raw.stepByStepInstructions : [],
    worksheetTemplateMarkdown: normalizeThaiAcademicMarkdown(raw.worksheetTemplateMarkdown || ''),
    rubric: (raw.rubric || []).map((r, i) => ({
      ...r,
      id: `rub-${weekNumber}-${ts}-${i + 1}`,
      weightPoints: Number(r.weightPoints) || 5,
    })),
    generatedAt: new Date().toISOString(),
  };
}

/* ============================================================
   STAGE 10: VIDEO PRODUCTION PACKAGE (MICRO-LEARNING + STORYBOARD)
   ============================================================ */
export async function generateStage10VideoPackage(params: {
  tqf: TqfExtractedData;
  syllabus: SyllabusExtractedData | null;
  stage5Textbook: TextbookGeneratedData | null;
  stage6Slides: Stage6SlidesData | null;
  weekNumber: number;
  onStage?: (stage: string) => void;
}): Promise<Stage10VideoPackageData> {
  const { tqf, syllabus, stage5Textbook, stage6Slides, weekNumber, onStage } = params;

  const schema = {
    type: Type.OBJECT,
    required: ['weekNumber', 'weekLabel', 'topicTitle', 'totalDurationMinutes', 'productionOverview', 'clips', 'postProductionNotes'],
    properties: {
      weekNumber: { type: Type.INTEGER },
      weekLabel: { type: Type.STRING },
      topicTitle: { type: Type.STRING },
      totalDurationMinutes: { type: Type.INTEGER },
      productionOverview: { type: Type.STRING },
      clips: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: ['clipNumber', 'title', 'targetDurationMinutes', 'alignedSlo', 'avatarPromptNote', 'narrationScript', 'storyboard'],
          properties: {
            clipNumber: { type: Type.INTEGER },
            title: { type: Type.STRING },
            targetDurationMinutes: { type: Type.INTEGER },
            alignedSlo: { type: Type.STRING },
            avatarPromptNote: { type: Type.STRING },
            narrationScript: { type: Type.STRING },
            storyboard: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                required: ['sceneNumber', 'timecode', 'shotType', 'visualDescription', 'onScreenText', 'narrationExcerpt'],
                properties: {
                  sceneNumber: { type: Type.INTEGER },
                  timecode: { type: Type.STRING },
                  shotType: { type: Type.STRING, description: 'Presenter, Slide, Split-Screen, B-Roll หรือ Demo' },
                  visualDescription: { type: Type.STRING },
                  onScreenText: { type: Type.STRING },
                  narrationExcerpt: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
      postProductionNotes: { type: Type.STRING },
    },
  };

  const slidesContext = stage6Slides
    ? `\nสไลด์จากขั้นตอนที่ 6 (${stage6Slides.slides.length} แผ่น):\n${stage6Slides.slides
        .map((s) => `สไลด์ ${s.slideNumber}: ${s.title} | Bullet: ${s.bulletPoints.join('; ')} | Visual: ${s.visualCue}`)
        .join('\n')
        .slice(0, 6000)}`
    : '';

  const prompt = `จงจัดทำ "ชุดผลิตวิดีโอการสอนแบบ Micro-learning (Video Production Package)" สำหรับสัปดาห์ที่ ${weekNumber} โดยอ้างอิงเนื้อหาและสไลด์จากขั้นตอนที่ 5–6:
- แบ่งเนื้อหาออกเป็น 3–4 คลิปสั้น (Micro-learning คลิปละ 5–8 นาที)
- แต่ละคลิปต้องมี:
  1. narrationScript: บทพูดบรรยายภาษาพูดที่เป็นธรรมชาติ อบอุ่น เป็นกันเอง มีจังหวะหยุดหายใจและเน้นเสียง พร้อมนำไปใช้กับ AI Avatar (เช่น HeyGen) หรือบันทึกเสียงผู้สอนจริงได้ทันที
  2. avatarPromptNote: คำแนะนำน้ำเสียง สีหน้า และจังหวะการพูดสำหรับ AI Avatar / ผู้บรรยาย
  3. storyboard: ตาราง Storyboard & Cut Scenes อย่างน้อย 4–6 ซีนต่อคลิป ระบุ timecode (เช่น 00:00–00:45), shotType ("Presenter" | "Slide" | "Split-Screen" | "B-Roll" | "Demo"), visualDescription (ระบุหมายเลขสไลด์หรือภาพ Insert B-Roll ชัดเจน), onScreenText (ข้อความขึ้นหน้าจอ/Lower Third) และ narrationExcerpt

${buildCourseContextSummary(tqf, syllabus, weekNumber)}
${stage5Textbook ? `\nหัวข้อเอกสารคำสอนขั้นตอนที่ 5: ${stage5Textbook.title}` : ''}${slidesContext}`;

  const raw = await generateStructuredJson<Omit<Stage10VideoPackageData, 'generatedAt'>>({
    prompt,
    systemInstruction: `คุณคือผู้กำกับสื่อการสอนดิจิทัล (Instructional Video Producer) และ Instructional Designer ${THAI_ACADEMIC_RULES}`,
    responseSchema: schema,
    onStage,
    stageLabel: `กำลังเขียนบทพูด Micro-learning และ Storyboard วิดีโอการสอนสำหรับสัปดาห์ที่ ${weekNumber}...`,
  });

  const ts = Date.now();
  const validShots = new Set(['Presenter', 'Slide', 'Split-Screen', 'B-Roll', 'Demo']);
  return {
    weekNumber,
    weekLabel: raw.weekLabel || `สัปดาห์ที่ ${weekNumber}`,
    topicTitle: raw.topicTitle || stage6Slides?.topicTitle || `สัปดาห์ที่ ${weekNumber}`,
    totalDurationMinutes: Number(raw.totalDurationMinutes) || 24,
    productionOverview: raw.productionOverview || '',
    clips: (raw.clips || []).map((c, ci) => ({
      ...c,
      id: `clip-${weekNumber}-${ts}-${ci + 1}`,
      clipNumber: Number(c.clipNumber) || ci + 1,
      targetDurationMinutes: Number(c.targetDurationMinutes) || 6,
      narrationScript: normalizeThaiAcademicMarkdown(c.narrationScript || ''),
      storyboard: (c.storyboard || []).map((sc, si) => ({
        ...sc,
        id: `scene-${weekNumber}-${ts}-${ci + 1}-${si + 1}`,
        sceneNumber: Number(sc.sceneNumber) || si + 1,
        shotType: (validShots.has(sc.shotType) ? sc.shotType : 'Slide') as
          | 'Presenter'
          | 'Slide'
          | 'Split-Screen'
          | 'B-Roll'
          | 'Demo',
      })),
    })),
    postProductionNotes: raw.postProductionNotes || '',
    generatedAt: new Date().toISOString(),
  };
}

/* ============================================================
   UNIVERSAL AI REVISION ENGINE (STAGE 1 - STAGE 10)
   Powers "ไม่ผ่าน - ให้ AI ช่วยแก้ไข" across the entire Flowchart
   ============================================================ */
export async function reviseStageContentWithAI(params: {
  stageNumber: StageNumber;
  currentData: unknown;
  feedbackPrompt: string;
  contextSummary?: string;
  onStage?: (stage: string) => void;
}): Promise<unknown> {
  const { stageNumber, currentData, feedbackPrompt, contextSummary, onStage } = params;

  const currentJsonStr = JSON.stringify(currentData, null, 2);
  const prompt = `คุณได้รับมอบหมายให้ปรับปรุงข้อมูล JSON ของขั้นตอนที่ ${stageNumber} ตามคำสั่งแก้ไขของผู้ใช้งานแบบเฉพาะจุด

## คำสั่งแก้ไขจากผู้ใช้งาน (Feedback Prompt)
${feedbackPrompt.trim()}

${contextSummary ? `## บริบทรายวิชาอ้างอิง\n${contextSummary}\n` : ''}
## ข้อมูล JSON ปัจจุบันของขั้นตอนที่ ${stageNumber}
${currentJsonStr}

## กติกาการแก้ไข (สำคัญมาก)
1. รักษาโครงสร้างคีย์ (JSON Schema / Property Names / Array Types / IDs เดิม) ของข้อมูลเดิมให้ครบถ้วน 100% ห้ามลบคีย์จำเป็นหรือเปลี่ยนชนิดข้อมูล
2. แก้ไขปรับปรุงเฉพาะส่วนที่ผู้ใช้งานระบุในคำสั่งแก้ไขให้สมบูรณ์ ชัดเจน และแม่นยำยิ่งขึ้น โดยคงข้อมูลส่วนอื่นที่ถูกต้องไว้ตามเดิม
3. ตอบกลับเป็น JSON Object ที่สมบูรณ์เท่านั้น (ห้ามมีคำอธิบายนอก JSON)`;

  const revised = await generateStructuredJson<Record<string, unknown>>({
    prompt,
    systemInstruction: `คุณคืออาจารย์มหาวิทยาลัยและผู้เชี่ยวชาญด้าน Instructional Design ทำหน้าที่ปรับปรุงผลงานตาม Feedback ของผู้ใช้ ${THAI_ACADEMIC_RULES}`,
    onStage,
    stageLabel: `กำลังปรับปรุงเนื้อหาขั้นตอนที่ ${stageNumber} ตามคำสั่งแก้ไขของคุณ...`,
  });

  return revised;
}
