import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  buildAllSlidesVersionBClip,
  buildGoogleSitesBlueprintOutlineSections,
  buildScaledOutlineSections,
  clampStage6ContentSlideCount,
  deriveCloLoSloKsecMatrix,
  parseKsecFlagsFromText,
  SLIDE_OUTLINE_TEMPLATES,
  SLIDE_ROLE_LABELS,
  SLIDE_THEME_PRESETS,
  STAGE6_BODY_FONT_SIZE_PT,
  STAGE6_MAX_SLIDES,
  STAGE6_MIN_SLIDES,
  synthesizeStage3TemplateFromCourseData,
  synthesizeStage9TemplateFromCourseData,
  type Cc0ImageCandidate,
  type ExamDifficultyLabel,
  type SlideDesignConfig,
  type SlideLayoutType,
  type SlideOutlineSection,
  type SlideOutlineTemplateId,
  type SlidePhaseType,
  type SlideRoleType,
  type SlideSplitDirection,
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
   - los: จัดหมวดหมู่ LO ย่อยตามกรอบ KSEC (K/S/E/C) พร้อมระบุ CLO ที่เชื่อมโยง (ครบทุก 15 สัปดาห์ เช่น LO1 ถึง LO15 หรือมีรายข้อก็ได้)
   - slos: สกัดและสร้าง SLO (Student/Specific Learning Outcomes) รายสัปดาห์ให้ครบทุก 15 สัปดาห์ (ครั้งที่ 1 ถึง 15) โดยแต่ละสัปดาห์มีอย่างน้อย 3 ข้อย่อย (เช่น SLO1.1, SLO1.2, SLO1.3 ... ถึง SLO15.3 รวม 45 ผลลัพธ์ย่อย) พร้อมระบุรหัส KSEC ย่อ (เช่น "K", "K, S", "K, E", "K, C", "K, S, E", "K, S, C")
3. **mappings (ตารางแผนการสอนรายครั้งครบทุก 15 สัปดาห์)**: แสดงความสัมพันธ์ครบทั้ง 15 สัปดาห์ (ครั้งที่ 1 ถึง 15) โดยแต่ละสัปดาห์ระบุ topic (กลุ่มเนื้อหาหลัก), alignmentNote (สิ่งที่ทั้ง 3 วิทยาเขตต้องสอนพร้อมกันในสัปดาห์นี้), cloItems (รหัส CLO เช่น ["CLO1"] หรือ ["CLO2", "CLO3"]), loItems (มีรายข้อได้ เช่น ["LO1: ..."]), sloItems (มีรายข้อได้ เช่น ["SLO1.1: ...", "SLO1.2: ...", "SLO1.3: ..."]) และ ksecDomains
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
    stageLabel: 'กำลังวิเคราะห์ตารางความสัมพันธ์ CLO – LO – SLO – KSEC และสร้างตารางแผนการสอนรายครั้งครบ 15 สัปดาห์...',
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

  return synthesizeStage3TemplateFromCourseData(tqf, syllabus, baseResult);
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

const GOOGLE_SITES_LAYOUTS: SlideLayoutType[] = [
  'title-hero',
  'split-left-right',
  'hero-3cards',
  'four-col-grid',
  'timeline-steps',
  'big-stat',
  'grid-gallery',
  'comparison-table',
  'quote-takeaway',
  'visual-top-bottom',
];

const VALID_LAYOUTS: SlideLayoutType[] = [
  'title-hero',
  'split-left-right',
  'hero-3cards',
  'four-col-grid',
  'timeline-steps',
  'big-stat',
  'grid-gallery',
  'comparison-table',
  'quote-takeaway',
  'visual-top-bottom',
  'title',
  'two-column',
  'split-screen',
  'card-grid',
  'process-steps',
  'dark-focus',
];

const VALID_ROLES: SlideRoleType[] = [
  'cover',
  'outcomes',
  'content',
  'case-study',
  'review',
  'questions',
  'back-cover',
];

const VALID_PHASES: SlidePhaseType[] = [
  'Intro & Hook',
  'Core Content',
  'Case Study & Workshop',
  'Wrap-up & Q&A',
];

function normalizeSlideLayout(
  val: unknown,
  index: number,
  fallback?: SlideLayoutType,
  preferGoogleSites = false
): SlideLayoutType {
  if (typeof val === 'string' && VALID_LAYOUTS.includes(val as SlideLayoutType)) {
    return val as SlideLayoutType;
  }
  if (fallback && VALID_LAYOUTS.includes(fallback)) {
    return fallback;
  }
  if (preferGoogleSites) {
    return GOOGLE_SITES_LAYOUTS[index % GOOGLE_SITES_LAYOUTS.length];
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

function normalizeSlideRole(val: unknown, fallback?: SlideRoleType): SlideRoleType {
  if (typeof val === 'string' && VALID_ROLES.includes(val as SlideRoleType)) {
    return val as SlideRoleType;
  }
  return fallback || 'content';
}

function normalizeSplitDirection(val: unknown, index: number): SlideSplitDirection {
  if (val === 'image-left' || val === 'image-right') {
    return val;
  }
  return index % 2 === 0 ? 'image-left' : 'image-right';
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
  targetCount: number,
  contentSlideCount?: number
): SlideOutlineSection[] {
  if (templateId === 'google-sites-blueprint') {
    const safeContentCount = clampStage6ContentSlideCount(
      contentSlideCount ?? Math.max(1, Math.round(targetCount) - 6)
    );
    const defaultBlueprint = buildGoogleSitesBlueprintOutlineSections(safeContentCount);
    if (!Array.isArray(rawSections) || rawSections.length === 0) {
      return defaultBlueprint;
    }
    // Preserve custom titles/descriptions if the 7 roles exist, while guaranteeing the exact 1+1+N+1+1+1+1 structure
    return defaultBlueprint.map((defSec) => {
      const match = rawSections.find(
        (r) => r.slideRole === defSec.slideRole || r.id === defSec.id
      );
      if (!match) return defSec;
      return {
        ...defSec,
        title: (match.title || defSec.title).trim(),
        description: (match.description || defSec.description).trim(),
        recommendedLayout: VALID_LAYOUTS.includes(match.recommendedLayout)
          ? match.recommendedLayout
          : defSec.recommendedLayout,
      };
    });
  }

  const safeTarget = Math.min(STAGE6_MAX_SLIDES, Math.max(STAGE6_MIN_SLIDES, Math.round(targetCount) || 16));
  if (!Array.isArray(rawSections) || rawSections.length === 0) {
    return buildScaledOutlineSections(templateId, safeTarget);
  }

  const cleaned = rawSections
    .map((sec, idx) => ({
      id: (sec.id || `sec-${idx + 1}`).trim(),
      title: (sec.title || `หัวข้อช่วงที่ ${idx + 1}`).trim(),
      phase: VALID_PHASES.includes(sec.phase) ? sec.phase : 'Core Content',
      slideRole: sec.slideRole && VALID_ROLES.includes(sec.slideRole) ? sec.slideRole : undefined,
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
        idx === 0 && (s.recommendedLayout === 'title' || s.slideRole === 'cover') && safeTarget >= 8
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

  const slideCount = Math.min(STAGE6_MAX_SLIDES, Math.max(STAGE6_MIN_SLIDES, Math.round(targetSlideCount) || 16));
  const template =
    SLIDE_OUTLINE_TEMPLATES[outlineTemplateId] || SLIDE_OUTLINE_TEMPLATES['google-sites-blueprint'];
  const baseSections = buildScaledOutlineSections(outlineTemplateId, slideCount);
  const contentSlideCount =
    outlineTemplateId === 'google-sites-blueprint'
      ? clampStage6ContentSlideCount(slideCount - 6)
      : undefined;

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
            slideRole: { type: Type.STRING },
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
        `${i + 1}. "${s.title}" | role=${s.slideRole || 'content'} | phase=${s.phase} | slideCount=${s.slideCount} | layout=${s.recommendedLayout} | แนวทาง: ${s.description}`
    )
    .join('\n');

  const isBlueprint = outlineTemplateId === 'google-sites-blueprint';

  const prompt = `จงปรับแต่งโครงร่างสไลด์ (Slide Outline) สำหรับสัปดาห์ที่ ${weekNumber} จำนวนรวมทั้งหมด **${slideCount} สไลด์พอดี** โดยยึดโครงสร้างของแม่แบบ "${template.name}" (${template.description})
กลุ่มเป้าหมาย: "${audience || 'นักศึกษาระดับปริญญาตรี'}"
ระดับ Bloom's Taxonomy: ${(bloomLevels && bloomLevels.length > 0 ? bloomLevels : ['Understand', 'Apply', 'Analyze']).join(', ')}
${customWeekTitle ? `หัวข้อหลักสัปดาห์ที่ ${weekNumber}: ${customWeekTitle}` : ''}
${customSubtopics && customSubtopics.length > 0 ? `หัวข้อย่อย: ${customSubtopics.join(' | ')}` : ''}

โครงสร้างตั้งต้นของแม่แบบ (ให้ปรับชื่อ title และ description ให้เฉพาะเจาะจงกับเนื้อหาวิชาจริงในสัปดาห์ที่ ${weekNumber} โดยผลรวม slideCount ของทุก section ต้องเท่ากับ ${slideCount} พอดี):
${baseListText}

กติกา:
${
  isBlueprint
    ? `- ต้องคงโครงสร้าง 7 ส่วนพอดี: (1) ปกหน้า 1 หน้า (slideRole="cover"), (2) เรียนวิชานี้แล้วได้อะไร 1 หน้า (slideRole="outcomes"), (3) เนื้อหาหลัก ${contentSlideCount} หน้า ตั้งแต่สไลด์ที่ 3 ถึง ${2 + (contentSlideCount || 10)} (slideRole="content"), (4) สไลด์กรณีศึกษา 1 หน้า (slideRole="case-study"), (5) สไลด์ทบทวนเนื้อหา 1 หน้า (slideRole="review"), (6) สไลด์คำถามท้ายบท พร้อมคำตอบ 1 หน้า (slideRole="questions", layout="comparison-table"), (7) สไลด์ปกหลัง 1 หน้า (slideRole="back-cover")
- ค่า recommendedLayout ให้เลือกจาก 10 เลย์เอาต์ Slide Layout & Design Studio เท่านั้น: "title-hero", "split-left-right", "hero-3cards", "four-col-grid", "timeline-steps", "big-stat", "grid-gallery", "comparison-table", "quote-takeaway", "visual-top-bottom"`
    : `- ช่วงท้ายของชุดสไลด์ต้องประกอบด้วยสไลด์ส่วนท้ายครบทั้ง 4 ส่วนตามลำดับ: (1) สไลด์กรณีศึกษา (slideRole="case-study"), (2) สไลด์ทบทวนเนื้อหา (slideRole="review"), (3) สไลด์คำถามท้ายบท พร้อมคำตอบ (slideRole="questions", layout="comparison-table"), (4) สไลด์ปกหลัง (slideRole="back-cover")
- ค่า recommendedLayout ต้องเป็น 1 ในค่านี้เท่านั้น: "title-hero", "split-left-right", "hero-3cards", "four-col-grid", "timeline-steps", "big-stat", "grid-gallery", "comparison-table", "quote-takeaway", "visual-top-bottom", "title", "two-column", "split-screen", "card-grid", "process-steps", "dark-focus"`
}
- ค่า phase ต้องเป็น 1 ใน 4 ค่านี้เท่านั้น: "Intro & Hook", "Core Content", "Case Study & Workshop", "Wrap-up & Q&A"
- ผลรวมของ slideCount ทุกช่วงต้องเท่ากับ ${slideCount} พอดี (สูงสุดไม่เกิน ${STAGE6_MAX_SLIDES})

${courseContext}
${weekMap ? `\nMapping สัปดาห์ที่ ${weekNumber}: CLO=[${weekMap.cloItems.join(', ')}] | LO=[${weekMap.loItems.join(', ')}] | SLO=[${weekMap.sloItems.join(', ')}]` : ''}
${weekModule ? `\nโมดูลจากขั้นตอนที่ 4: ${weekModule.moduleTitle} | แนวคิดหลัก: ${weekModule.coreConcepts.join(', ')}` : ''}`;

  const raw = await generateStructuredJson<{ sections: SlideOutlineSection[] }>({
    prompt,
    systemInstruction: `คุณคือผู้เชี่ยวชาญด้านการออกแบบงานนำเสนอ (Presentation Designer) และนักออกแบบเลย์เอาต์เพื่อจัดทำต่อบน Google Sites ${THAI_ACADEMIC_RULES}`,
    responseSchema: schema,
    onStage,
    stageLabel: `กำลังร่างโครงร่างสไลด์ (Outline) แบบ ${template.shortName} จำนวน ${slideCount} หน้า...`,
  });

  return normalizeOutlineSectionsForCount(
    raw.sections,
    outlineTemplateId,
    slideCount,
    contentSlideCount
  );
}

interface SlideSlotPlan {
  slideNumber: number;
  slideRole: SlideRoleType;
  sectionTitle: string;
  sectionDescription: string;
  phase: SlidePhaseType;
  recommendedLayout: SlideLayoutType;
  splitDirection: SlideSplitDirection;
}

function buildSlideSlotPlan(
  sections: SlideOutlineSection[],
  totalSlides: number,
  templateId: SlideOutlineTemplateId
): SlideSlotPlan[] {
  const slots: SlideSlotPlan[] = [];
  const isBlueprint = templateId === 'google-sites-blueprint';

  if (isBlueprint) {
    const contentCount = clampStage6ContentSlideCount(totalSlides - 6);
    const contentEnd = 2 + contentCount;
    const findSec = (role: SlideRoleType) => sections.find((s) => s.slideRole === role);

    const coverSec = findSec('cover');
    const outcomesSec = findSec('outcomes');
    const contentSec = findSec('content');
    const caseSec = findSec('case-study');
    const reviewSec = findSec('review');
    const questionsSec = findSec('questions');
    const backSec = findSec('back-cover');

    // Slide 1: Cover (หัวข้อเรื่อง + วิชา)
    slots.push({
      slideNumber: 1,
      slideRole: 'cover',
      sectionTitle: coverSec?.title || 'สไลด์ที่ 1: หน้าปกเนื้อหา (หัวข้อเรื่อง + รายวิชา)',
      sectionDescription:
        coverSec?.description || 'สไลด์หน้าปกขนาดใหญ่ แสดงหัวข้อเรื่อง ชื่อรายวิชา คำบรรยายสั้นๆ และภาพประกอบ',
      phase: 'Intro & Hook',
      recommendedLayout: 'title-hero',
      splitDirection: 'image-right',
    });

    // Slide 2: Learning Outcomes (เรียนวิชานี้แล้วได้อะไร)
    slots.push({
      slideNumber: 2,
      slideRole: 'outcomes',
      sectionTitle: outcomesSec?.title || 'สไลด์ที่ 2: เรียนวิชานี้แล้วได้อะไร',
      sectionDescription:
        outcomesSec?.description ||
        'อธิบายชัดเจนว่าผู้เรียนเรียนวิชานี้/สัปดาห์นี้แล้วจะได้ความรู้ ทักษะ และผลลัพธ์อะไรบ้าง (การ์ด 3 คอลัมน์)',
      phase: 'Intro & Hook',
      recommendedLayout: 'hero-3cards',
      splitDirection: 'image-left',
    });

    // Slides 3 to (2 + N): Core Lesson Content (cycling richly across all 9 content layouts)
    const contentLayoutCycle: SlideLayoutType[] = [
      'split-left-right',
      'hero-3cards',
      'four-col-grid',
      'timeline-steps',
      'big-stat',
      'grid-gallery',
      'comparison-table',
      'visual-top-bottom',
      'quote-takeaway',
    ];
    for (let k = 0; k < contentCount; k++) {
      const slideNo = 3 + k;
      const layout = contentLayoutCycle[k % contentLayoutCycle.length];
      slots.push({
        slideNumber: slideNo,
        slideRole: 'content',
        sectionTitle: contentSec?.title || `เนื้อหาหลักบทเรียน (หน้า ${slideNo} จาก 3–${contentEnd})`,
        sectionDescription: `เนื้อหาบทเรียนตอนที่ ${k + 1}/${contentCount} (สไลด์ที่ ${slideNo}) — ${contentSec?.description || 'ถ่ายทอดสาระสำคัญทีละประเด็นอย่างกระชับ อ่านง่ายแบบสไลด์นำเสนอจริง'}`,
        phase: 'Core Content',
        recommendedLayout: layout,
        splitDirection: k % 2 === 0 ? 'image-left' : 'image-right',
      });
    }

    // Slide N + 3: Case Study (กรณีศึกษา)
    slots.push({
      slideNumber: contentEnd + 1,
      slideRole: 'case-study',
      sectionTitle: caseSec?.title || `สไลด์ที่ ${contentEnd + 1}: กรณีศึกษา (Case Study)`,
      sectionDescription:
        caseSec?.description || 'กรณีศึกษาจริงที่เชื่อมโยงกับเนื้อหาในบทเรียน พร้อมข้อวิเคราะห์และบทเรียนสำคัญ',
      phase: 'Case Study & Workshop',
      recommendedLayout: 'split-left-right',
      splitDirection: 'image-left',
    });

    // Slide N + 4: Content Review (ทบทวนเนื้อหา)
    slots.push({
      slideNumber: contentEnd + 2,
      slideRole: 'review',
      sectionTitle: reviewSec?.title || `สไลด์ที่ ${contentEnd + 2}: ทบทวนเนื้อหา (Content Review)`,
      sectionDescription:
        reviewSec?.description || 'ทบทวนเนื้อหาสำคัญทั้งหมดแบบเรียงลำดับขั้นตอนเพื่อให้ผู้เรียนจดจำภาพรวมได้ครบ',
      phase: 'Wrap-up & Q&A',
      recommendedLayout: 'timeline-steps',
      splitDirection: 'image-right',
    });

    // Slide N + 5: End-of-Chapter Questions with Answers (คำถามท้ายบท พร้อมคำตอบ)
    slots.push({
      slideNumber: contentEnd + 3,
      slideRole: 'questions',
      sectionTitle: questionsSec?.title || `สไลด์ที่ ${contentEnd + 3}: คำถามท้ายบท พร้อมคำตอบ`,
      sectionDescription:
        questionsSec?.description ||
        'คำถามท้ายบท 3 ข้อคู่กับคำตอบ/เฉลยชัดเจนครบทุกข้อ (ฝั่งซ้าย: คำถามท้ายบท · ฝั่งขวา: คำตอบ/เฉลย)',
      phase: 'Wrap-up & Q&A',
      recommendedLayout: 'comparison-table',
      splitDirection: 'image-left',
    });

    // Slide N + 6: Back Cover (ปกหลัง)
    slots.push({
      slideNumber: contentEnd + 4,
      slideRole: 'back-cover',
      sectionTitle: backSec?.title || `สไลด์ที่ ${contentEnd + 4}: ปกหลัง (Back Cover)`,
      sectionDescription:
        backSec?.description || 'หน้าปกหลังปิดบทเรียนด้วยข้อคิดสำคัญ สรุปใจความฝากไว้ และช่องทางเรียนรู้เพิ่มเติม',
      phase: 'Wrap-up & Q&A',
      recommendedLayout: 'quote-takeaway',
      splitDirection: 'image-right',
    });

    return slots;
  }

  // Non-blueprint templates also guarantee the 4 closing slides at the end when totalSlides >= 7
  const reserveClosing4 = totalSlides >= 7;
  const mainTarget = reserveClosing4 ? totalSlides - 4 : totalSlides;
  const closingRoles = new Set<SlideRoleType>(['case-study', 'review', 'questions', 'back-cover']);
  const mainSections = reserveClosing4
    ? sections.filter((s) => !s.slideRole || !closingRoles.has(s.slideRole))
    : sections;
  const effectiveMainSections = mainSections.length > 0 ? mainSections : sections;

  for (const sec of effectiveMainSections) {
    for (let k = 0; k < sec.slideCount; k++) {
      if (slots.length >= mainTarget) break;
      const isFirstSlide = slots.length === 0;
      const inferredRole: SlideRoleType =
        sec.slideRole ||
        (isFirstSlide ? 'cover' : slots.length === 1 ? 'outcomes' : 'content');
      slots.push({
        slideNumber: slots.length + 1,
        slideRole: inferredRole,
        sectionTitle: sec.title,
        sectionDescription: sec.description,
        phase: sec.phase,
        recommendedLayout: isFirstSlide ? 'title-hero' : sec.recommendedLayout,
        splitDirection: slots.length % 2 === 0 ? 'image-left' : 'image-right',
      });
    }
  }
  while (slots.length < mainTarget) {
    const lastSec = effectiveMainSections[effectiveMainSections.length - 1] || sections[0];
    slots.push({
      slideNumber: slots.length + 1,
      slideRole: 'content',
      sectionTitle: lastSec?.title || 'เนื้อหาหลักบทเรียน',
      sectionDescription: lastSec?.description || '',
      phase: lastSec?.phase || 'Core Content',
      recommendedLayout: lastSec?.recommendedLayout || 'split-left-right',
      splitDirection: slots.length % 2 === 0 ? 'image-left' : 'image-right',
    });
  }

  if (reserveClosing4) {
    const findSec = (role: SlideRoleType) => sections.find((s) => s.slideRole === role);
    slots.push(
      {
        slideNumber: mainTarget + 1,
        slideRole: 'case-study',
        sectionTitle: findSec('case-study')?.title || `สไลด์กรณีศึกษา (Case Study)`,
        sectionDescription:
          findSec('case-study')?.description ||
          'กรณีศึกษาจากสถานการณ์จริงพร้อมประเด็นวิเคราะห์และบทเรียนสำคัญ',
        phase: 'Case Study & Workshop',
        recommendedLayout: 'split-left-right',
        splitDirection: 'image-left',
      },
      {
        slideNumber: mainTarget + 2,
        slideRole: 'review',
        sectionTitle: findSec('review')?.title || `สไลด์ทบทวนเนื้อหา (Content Review)`,
        sectionDescription:
          findSec('review')?.description ||
          'สรุปทบทวนสาระสำคัญทั้งหมดของบทเรียนแบบเรียงลำดับขั้นตอน',
        phase: 'Wrap-up & Q&A',
        recommendedLayout: 'timeline-steps',
        splitDirection: 'image-right',
      },
      {
        slideNumber: mainTarget + 3,
        slideRole: 'questions',
        sectionTitle: findSec('questions')?.title || `สไลด์คำถามท้ายบท พร้อมคำตอบ`,
        sectionDescription:
          findSec('questions')?.description ||
          'คำถามท้ายบท 3 ข้อคู่กับคำตอบ/เฉลยชัดเจนครบทุกข้อ (ฝั่งซ้าย: คำถาม · ฝั่งขวา: คำตอบ/เฉลย)',
        phase: 'Wrap-up & Q&A',
        recommendedLayout: 'comparison-table',
        splitDirection: 'image-left',
      },
      {
        slideNumber: mainTarget + 4,
        slideRole: 'back-cover',
        sectionTitle: findSec('back-cover')?.title || `สไลด์ปกหลัง (Back Cover)`,
        sectionDescription:
          findSec('back-cover')?.description ||
          'หน้าปกหลังปิดบทเรียนด้วยข้อคิดสำคัญ สรุปใจความฝากไว้ และช่องทางติดต่อผู้สอน',
        phase: 'Wrap-up & Q&A',
        recommendedLayout: 'quote-takeaway',
        splitDirection: 'image-right',
      }
    );
  }

  return slots;
}

function getTemplateStylePromptGuidance(
  templateId: SlideOutlineTemplateId,
  contentSlideCount: number
): string {
  switch (templateId) {
    case 'google-sites-blueprint':
      return `สไตล์แม่แบบ "Slide Layout & Design Studio (10 เลย์เอาต์ 16:9 พร้อมจัดหน้าต่อบน Google Sites)":
- ใช้ข้อความกระชับ อ่านง่าย แบบสไลด์นำเสนอจริง (ห้ามเขียนเป็นย่อหน้ายาว)
- ต้องสร้างครบตามโครงสร้าง 7 ส่วนอย่างเคร่งครัด:
  1) สไลด์ที่ 1 (slideRole="cover", layout="title-hero"): สไลด์หน้าปกเนื้อหา ระบุหัวข้อเรื่อง ชื่อวิชา และ subtitle สั้นๆ 1 บรรทัด
  2) สไลด์ที่ 2 (slideRole="outcomes", layout="hero-3cards"): สไลด์ที่บอกว่าคุณเรียนวิชานี้แล้วได้อะไร (bulletPoints 3 ข้อ รูปแบบ "ผลลัพธ์ที่ 1: คำอธิบายทักษะสั้นๆ")
  3) สไลด์ที่ 3 ถึง ${2 + contentSlideCount} (slideRole="content"): เนื้อหาหลักจำนวน ${contentSlideCount} หน้า สลับเลย์เอาต์ทั้ง 10 รูปแบบตามแผนรายหน้า:
     - "title-hero": หัวข้อใหญ่ + subtitle สั้นๆ + ภาพประกอบ
     - "split-left-right": ภาพซ้าย-ข้อความขวา หรือสลับข้างได้ (3–4 bulletPoints กระชับ)
     - "hero-3cards": การ์ด 3 คอลัมน์ (3 bulletPoints รูปแบบ "หัวข้อการ์ด: คำอธิบายสั้น")
     - "four-col-grid": ตาราง 4 ช่องเปรียบเทียบ 4 มิติ (4 bulletPoints รูปแบบ "มิติที่ 1: คำอธิบายสั้น")
     - "timeline-steps": เส้นทางขั้นตอน 1-2-3-4 แนวนอน (4 bulletPoints รูปแบบ "ขั้นที่ 1 - ชื่อขั้น: คำอธิบายสั้น")
     - "big-stat": ตัวเลขสถิติเด่น 1–2 ค่า (ใส่ bigStatValue, bigStatLabel และเสริม bigStatValue2, bigStatLabel2) + 2–3 bulletPoints
     - "grid-gallery": แกลเลอรีภาพประกอบ 2–3 ภาพพร้อมคำอธิบาย (3 bulletPoints สำหรับคำบรรยายแต่ละภาพ)
     - "comparison-table": ตารางเปรียบเทียบ 2 ฝั่ง ข้อดี-ข้อเสีย หรือ ก่อน-หลัง (ใส่ tableHeaders 2 ฝั่ง เช่น ["ข้อดี / จุดแข็ง", "ข้อควรระวัง / ข้อจำกัด"] และ tableRows 3 แถว x 2 คอลัมน์)
     - "quote-takeaway": คำคมหรือข้อสรุปสำคัญกลางสไลด์ (ใส่ quoteText และ quoteAuthor)
     - "visual-top-bottom": ภาพกว้างด้านบน + สรุปข้อความ 3 จุดด้านล่าง (3 bulletPoints สั้นกระชับ)
  4) สไลด์ที่ ${3 + contentSlideCount} (slideRole="case-study", layout="split-left-right"): สไลด์กรณีศึกษาจริง (Case Study) ระบุบริบท ปัญหา แนวทางแก้ไข และบทเรียนสำคัญ
  5) สไลด์ที่ ${4 + contentSlideCount} (slideRole="review", layout="timeline-steps"): สไลด์ทบทวนเนื้อหา (Content Review) สรุป 4 ขั้นตอนสำคัญของบทเรียน
  6) สไลด์ที่ ${5 + contentSlideCount} (slideRole="questions", layout="comparison-table"): สไลด์คำถามท้ายบท พร้อมคำตอบ — บังคับใส่ tableHeaders=["คำถามท้ายบท (Questions)", "คำตอบ / เฉลย (Answers)"] และ tableRows 3 แถว x 2 คอลัมน์ (คอลัมน์ซ้าย = คำถาม 1 ข้อ, คอลัมน์ขวา = คำตอบ/เฉลยชัดเจน) พร้อมใส่ bulletPoints 3 ข้อในรูปแบบ "ข้อที่ 1: [คำถาม] — คำตอบ: [เฉลยกระชับ]"
  7) สไลด์ที่ ${6 + contentSlideCount} (slideRole="back-cover", layout="quote-takeaway"): สไลด์ปกหลัง (Back Cover) สรุปข้อคิดฝากไว้ (quoteText, quoteAuthor) และช่องทางติดต่อ`;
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
- สลับเลย์เอาต์หลากหลายทั้ง hero-3cards, split-left-right, timeline-steps, grid-gallery, title, two-column, split-screen, big-stat, comparison-table, card-grid และ process-steps ให้เหมาะกับเนื้อหาแต่ละหน้า`;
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
      : 'google-sites-blueprint';
  const templateDef = SLIDE_OUTLINE_TEMPLATES[outlineTemplateId];
  const defaultPreset =
    SLIDE_THEME_PRESETS[templateDef.defaultThemePreset] || SLIDE_THEME_PRESETS['pastel-tri'];

  const defaultBloomLevels = ['Understand (เข้าใจ)', 'Apply (ประยุกต์ใช้)', 'Analyze (วิเคราะห์)'];
  const resolvedBloomLevels =
    Array.isArray(designConfig?.bloomLevels) && designConfig.bloomLevels.length > 0
      ? designConfig.bloomLevels.map((b) => String(b).trim()).filter(Boolean)
      : defaultBloomLevels;
  const resolvedLanguageStyle =
    designConfig?.languageStyle?.trim() ||
    'ภาษาไทยร่วมสมัย กระชับ เข้าใจง่าย เป็นกันเองแต่ได้สาระวิชาการ';

  const isBlueprint = outlineTemplateId === 'google-sites-blueprint';
  const resolvedContentSlideCount = clampStage6ContentSlideCount(
    designConfig?.contentSlideCount ??
      Math.max(1, Number(designConfig?.targetSlideCount || targetSlideCount || 16) - 6)
  );
  const resolvedSlideCount = isBlueprint
    ? Math.min(STAGE6_MAX_SLIDES, resolvedContentSlideCount + 6)
    : Math.min(
        STAGE6_MAX_SLIDES,
        Math.max(STAGE6_MIN_SLIDES, Number(designConfig?.targetSlideCount || targetSlideCount) || 16)
      );

  const normalizedOutline = normalizeOutlineSectionsForCount(
    designConfig?.outlineSections,
    outlineTemplateId,
    resolvedSlideCount,
    resolvedContentSlideCount
  );

  const effectiveConfig: SlideDesignConfig = {
    audience: designConfig?.audience?.trim() || 'Gen Z ปริญญาตรี ปี 1',
    languageStyle: resolvedLanguageStyle,
    bloomLevels: resolvedBloomLevels,
    durationMinutes: Math.min(240, Math.max(30, Number(designConfig?.durationMinutes) || 90)),
    targetSlideCount: resolvedSlideCount,
    contentSlideCount: resolvedContentSlideCount,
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
  const slotPlans = buildSlideSlotPlan(normalizedOutline, slideCount, outlineTemplateId);

  const slideItemSchema = {
    type: Type.OBJECT,
    required: [
      'slideNumber',
      'slideRole',
      'phase',
      'sectionTag',
      'layout',
      'splitDirection',
      'title',
      'bulletPoints',
      'visualCue',
      'aiImagePrompt',
      'cc0SearchKeywords',
      'imageKeywords',
      'imageCaption',
      'speakerNotes',
      'durationMinutes',
      'alignedSlo',
    ],
    properties: {
      slideNumber: { type: Type.INTEGER },
      slideRole: { type: Type.STRING },
      phase: { type: Type.STRING },
      sectionTag: { type: Type.STRING },
      layout: { type: Type.STRING },
      splitDirection: { type: Type.STRING },
      title: { type: Type.STRING },
      subtitle: { type: Type.STRING },
      bulletPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
      visualCue: { type: Type.STRING },
      aiImagePrompt: { type: Type.STRING },
      cc0SearchKeywords: { type: Type.STRING },
      imageKeywords: { type: Type.STRING },
      imageCaption: { type: Type.STRING },
      bigStatValue: { type: Type.STRING },
      bigStatLabel: { type: Type.STRING },
      bigStatValue2: { type: Type.STRING },
      bigStatLabel2: { type: Type.STRING },
      quoteText: { type: Type.STRING },
      quoteAuthor: { type: Type.STRING },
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
        `${idx + 1}. [${sec.slideRole || sec.phase}] ${sec.title} (${sec.slideCount} หน้า · แนะนำ layout: ${sec.recommendedLayout}) — ${sec.description}`
    )
    .join('\n');

  const templateGuidance = getTemplateStylePromptGuidance(
    outlineTemplateId,
    resolvedContentSlideCount
  );
  const speakerNoteWordRange = slideCount > 40 ? '45–80 คำต่อสไลด์' : '70–110 คำต่อสไลด์';

  // Split into safe batches (max 20 slides per AI call) so up to 96+ slides never hit output token limits
  const MAX_SLIDES_PER_BATCH = 20;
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
          `- สไลด์ที่ ${sl.slideNumber}: บทบาท="${SLIDE_ROLE_LABELS[sl.slideRole]}" (slideRole="${sl.slideRole}") | phase="${sl.phase}" | layout="${sl.recommendedLayout}" | splitDirection="${sl.splitDirection}" | ช่วง="${sl.sectionTitle}"${sl.sectionDescription ? ` | แนวทาง: ${sl.sectionDescription}` : ''}`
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

    const prompt = `จงออกแบบชุดสไลด์ประกอบการสอน 16:9 Widescreen (รูปแบบ Google Sites Blueprint & Layout Studio) สำหรับสัปดาห์ที่ ${weekNumber}
จำนวนสไลด์ทั้งหมดของบทเรียน: ${slideCount} หน้า (เนื้อหาหลัก N = ${resolvedContentSlideCount} หน้า ตั้งแต่หน้า 3 ถึงหน้า ${2 + resolvedContentSlideCount} · เวลาสอนรวม ${duration} นาที)
${batchContextNote}

กลุ่มเป้าหมายผู้เรียน: "${effectiveConfig.audience}"
ภาษาและระดับภาษาที่ใช้กับกลุ่มเป้าหมาย (บังคับใช้ตลอดทั้งข้อความบนสไลด์และ Speaker Notes): "${resolvedLanguageStyle}"
ระดับ Bloom's Taxonomy ที่ผู้สอนกำหนด: ${resolvedBloomLevels.join(' → ')}
แม่แบบโครงสร้าง: ${templateDef.name} (ฟอนต์หลัก: ${effectiveConfig.theme.fontFamily} · ตัวหนังสือเนื้อหาอ่าน 16 pt)
${customWeekTitle ? `หัวข้อหลักของสัปดาห์ที่เลือก: ${customWeekTitle}` : ''}
${customSubtopics && customSubtopics.length > 0 ? `หัวข้อย่อยที่ต้องสอนครบถ้วน:\n- ${customSubtopics.join('\n- ')}` : ''}

โครงร่างสไลด์ทั้งหมด:
${outlineOverviewText}

แผนรายหน้าสำหรับชุดนี้ (ต้องสร้างครบทุกหน้าตามลำดับและเลขหน้าต่อไปนี้จำนวน ${batchSizeCount} หน้าพอดี ห้ามข้ามหน้า):
${batchSlotInstruction}

${templateGuidance}

กติกาการออกแบบสไลด์และบล็อกภาพประกอบ (ห้ามละเมิด):
- หลัก "One Idea per Slide" แบบสไลด์นำเสนอจริง: ข้อความบนสไลด์ต้องกระชับ อ่านง่าย สบายตา (ห้ามเขียนเป็นย่อหน้ายาว 3–4 bulletPoints สั้นต่อหน้า)
- ค่า layout ให้ใช้ให้ตรงกับแผนรายหน้า (รองรับ 10 เลย์เอาต์หลัก: "title-hero", "split-left-right", "hero-3cards", "four-col-grid", "timeline-steps", "big-stat", "grid-gallery", "comparison-table", "quote-takeaway", "visual-top-bottom")
- ค่า slideRole ต้องตรงตามแผนรายหน้า ("cover", "outcomes", "content", "case-study", "review", "questions", "back-cover")
- ค่า splitDirection ต้องเป็น "image-left" หรือ "image-right" ตามแผนรายหน้า
- ถ้า layout="big-stat" ให้ระบุ bigStatValue, bigStatLabel และ (ถ้ามี) bigStatValue2, bigStatLabel2
- ถ้า layout="comparison-table" และ slideRole="questions" (สไลด์คำถามท้ายบท พร้อมคำตอบ): บังคับระบุ tableHeaders=["คำถามท้ายบท (Questions)", "คำตอบ / เฉลย (Answers)"] และ tableRows 3 แถว x 2 คอลัมน์ โดยฝั่งซ้ายคือคำถาม 3 ข้อ และฝั่งขวาคือคำตอบ/เฉลยชัดเจนครบทั้ง 3 ข้อ รวมถึงใส่ bulletPoints 3 ข้อในรูปแบบ "ข้อที่ 1: [คำถาม] — คำตอบ: [เฉลยสั้นกระชับ]"
- ถ้า layout="comparison-table" สำหรับเนื้อหาทั่วไป ให้ระบุ tableHeaders 2 ฝั่ง เช่น ["ข้อดี / จุดแข็ง", "ข้อควรระวัง / ข้อจำกัด"] และ tableRows 3 แถว x 2 คอลัมน์
- ถ้า layout="quote-takeaway" (รวมถึง slideRole="back-cover" ปกหลัง) ให้ระบุ quoteText (ข้อสรุปสำคัญ 1–2 ประโยคทรงพลัง) และ quoteAuthor
- บังคับให้สไลด์ 4 หน้าสุดท้ายของบทเรียนครบทั้ง 4 ส่วนเสมอ: (1) สไลด์กรณีศึกษา (case-study), (2) สไลด์ทบทวนเนื้อหา (review), (3) สไลด์คำถามท้ายบท พร้อมคำตอบ (questions), (4) สไลด์ปกหลัง (back-cover)
- ส่วนภาพประกอบในแต่ละบล็อก (บังคับครบทุกสไลด์):
  1) "aiImagePrompt": Prompt ภาษาอังกฤษคุณภาพสูง (18–35 คำ) สำหรับนำไปสร้างภาพด้วย AI Image Generator ให้ตรงกับบริบทของสไลด์หน้านั้น
  2) "cc0SearchKeywords": คำค้นหารูปภาพแบบ CC0 บน Pexels / Pixabay (ภาษาอังกฤษ 2–5 คำที่ตรงบริบท เช่น "modern classroom teacher presentation")
  3) "imageKeywords": คำค้นหา CC0 สั้นๆ 2–4 คำ (สอดคล้องกับ cc0SearchKeywords)
  4) "imageCaption": คำบรรยายภาพภาษาไทยสั้นๆ (ไม่เกิน 10 คำ)
- "speakerNotes": บทพูดบรรยายภาษาไทยธรรมชาติสำหรับอาจารย์ผู้สอนบนทุกสไลด์ เหมาะกับ "${effectiveConfig.audience}" (${speakerNoteWordRange})
- ระบุ phase ให้ตรงกับ 4 ค่านี้เท่านั้น: "Intro & Hook", "Core Content", "Case Study & Workshop", "Wrap-up & Q&A"

${courseContext}
${customSourceText && tqf ? `\nข้อมูลเพิ่มเติมจากเอกสารที่ผู้ใช้อัปโหลดในขั้นตอนที่ 6:\n${customSourceText.slice(0, 5000)}` : ''}
${weekMap ? `\nMapping สัปดาห์ที่ ${weekNumber}: CLO=[${weekMap.cloItems.join(', ')}] | LO=[${weekMap.loItems.join(', ')}] | SLO=[${weekMap.sloItems.join(', ')}]` : ''}
${weekModule ? `\nโมดูลจากขั้นตอนที่ 4: ${weekModule.moduleTitle} | แนวคิดหลัก: ${weekModule.coreConcepts.join(', ')}` : ''}
${textbookExcerpt}`;

    const batchStageLabel =
      batches.length > 1
        ? `กำลังออกแบบสไลด์ชุดที่ ${bIdx + 1}/${batches.length} (สไลด์ที่ ${startNo}–${endNo} จาก ${slideCount} หน้า · ${templateDef.shortName})...`
        : `กำลังออกแบบสไลด์แบบ "${templateDef.shortName}" จำนวน ${slideCount} หน้า (สัปดาห์ที่ ${weekNumber})...`;

    const raw = await generateStructuredJson<Omit<Stage6SlidesData, 'generatedAt'>>({
      prompt,
      systemInstruction: `คุณคือผู้เชี่ยวชาญด้านการออกแบบงานนำเสนอ (Presentation Designer) และนักออกแบบเลย์เอาต์ 16:9 เพื่อนำไปจัดหน้าต่อบน Google Sites สำหรับ ${effectiveConfig.audience} ${THAI_ACADEMIC_RULES}`,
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
    // Guarantee exact slot count per batch so no slides (especially Case Study / Review / Questions / Back Cover) are ever dropped
    for (let i = 0; i < batchSlots.length; i++) {
      const slot = batchSlots[i];
      const matchedRaw = batchItems[i];
      if (matchedRaw) {
        collectedRawSlides.push({ raw: matchedRaw, slot });
        if (matchedRaw.title) {
          generatedTitlesSoFar.push(String(matchedRaw.title).trim());
        }
      } else {
        const fallbackTitle =
          slot.slideRole === 'cover'
            ? `${resolvedTopicTitle}`
            : slot.slideRole === 'outcomes'
              ? `เรียนสัปดาห์ที่ ${weekNumber} แล้วได้อะไร?`
              : slot.slideRole === 'case-study'
                ? `กรณีศึกษา: การประยุกต์ใช้${resolvedTopicTitle}`
                : slot.slideRole === 'review'
                  ? `ทบทวนเนื้อหาสำคัญ: ${resolvedTopicTitle}`
                  : slot.slideRole === 'questions'
                    ? `คำถามท้ายบท พร้อมคำตอบ: ${resolvedTopicTitle}`
                    : slot.slideRole === 'back-cover'
                      ? `ปกหลัง — สรุปปิดบทเรียนและพบกันใหม่สัปดาห์หน้า`
                      : `${resolvedTopicTitle} — ประเด็นที่ ${Math.max(1, slot.slideNumber - 2)}`;
        const fallbackBullets =
          slot.slideRole === 'questions'
            ? [
                `ข้อที่ 1: หลักการสำคัญของ ${resolvedTopicTitle} คืออะไร? — คำตอบ: คือกรอบแนวคิดหลักที่ช่วยวิเคราะห์และตัดสินใจได้อย่างถูกต้องตามบริบท`,
                `ข้อที่ 2: จากกรณีศึกษา ปัจจัยใดส่งผลต่อการตัดสินใจมากที่สุด? — คำตอบ: การแยกแยะเงื่อนไข ความเสี่ยง และหลักฐานประกอบก่อนสรุปทางเลือก`,
                `ข้อที่ 3: จะนำความรู้เรื่องนี้ไปประยุกต์ในงานจริงได้อย่างไร? — คำตอบ: ใช้เป็นเช็กลิสต์ตรวจสอบขั้นตอนและประเมินผลลัพธ์ก่อนลงมือปฏิบัติ`,
              ]
            : slot.slideRole === 'case-study'
              ? [
                  `บริบทสถานการณ์: องค์กรตัวอย่างที่เผชิญโจทย์จริงด้าน ${resolvedTopicTitle}`,
                  `ปัญหาและข้อจำกัด: ความเสี่ยงและข้อมูลสำคัญที่ต้องแยกแยะให้ชัดเจน`,
                  `แนวทางแก้ไข: ประยุกต์ใช้หลักการประจำสัปดาห์ที่ ${weekNumber} อย่างเป็นขั้นตอน`,
                  `บทเรียนสำคัญ: ข้อคิดที่ผู้เรียนนำไปปรับใช้กับงานจริงได้ทันที`,
                ]
              : slot.slideRole === 'review'
                ? [
                    `1. เป้าหมายหลัก: ทำความเข้าใจแก่นสำคัญของ ${resolvedTopicTitle}`,
                    `2. เนื้อหาสำคัญ: เชื่อมโยงหลักการ องค์ประกอบ และตัวอย่างใช้งานจริง`,
                    `3. กรณีศึกษา: ถอดบทเรียนและข้อควรระวังจากสถานการณ์จริง`,
                    `4. พร้อมต่อยอด: เตรียมความพร้อมสู่กิจกรรมและบทเรียนสัปดาห์ถัดไป`,
                  ]
                : [
                    `ประเด็นหลักที่ 1: สรุปแนวคิดสำคัญของ ${fallbackTitle}`,
                    `ประเด็นหลักที่ 2: ตัวอย่างการประยุกต์ใช้ในบริบทจริง`,
                    `ประเด็นหลักที่ 3: ข้อควรระวังและจุดตรวจสอบความเข้าใจ`,
                  ];
        const fallbackSlide: RawSlide = {
          id: '',
          slideNumber: slot.slideNumber,
          slideRole: slot.slideRole,
          phase: slot.phase,
          sectionTag: SLIDE_ROLE_LABELS[slot.slideRole],
          layout: slot.recommendedLayout,
          splitDirection: slot.splitDirection,
          title: fallbackTitle,
          bulletPoints: fallbackBullets,
          tableHeaders:
            slot.slideRole === 'questions'
              ? ['คำถามท้ายบท (Questions)', 'คำตอบ / เฉลย (Answers)']
              : undefined,
          tableRows:
            slot.slideRole === 'questions'
              ? [
                  [
                    `หลักการสำคัญของ ${resolvedTopicTitle} มีแก่นอะไรบ้าง?`,
                    `การเข้าใจนิยาม องค์ประกอบหลัก และเงื่อนไขการนำไปใช้อย่างถูกต้องตามบริบท`,
                  ],
                  [
                    `จากกรณีศึกษา เหตุใดจึงต้องวิเคราะห์ข้อจำกัดก่อนตัดสินใจ?`,
                    `เพื่อลดความเสี่ยงและเลือกแนวทางที่สอดคล้องกับหลักฐานและเป้าหมายจริง`,
                  ],
                  [
                    `ผู้เรียนจะนำความรู้เรื่องนี้ไปใช้ต่อยอดในงานจริงได้อย่างไร?`,
                    `นำไปจัดทำเป็นแนวทางปฏิบัติและตรวจสอบความถูกต้องของงานอย่างเป็นระบบ`,
                  ],
                ]
              : undefined,
          quoteText:
            slot.slideRole === 'back-cover'
              ? `การเรียนรู้ที่ดีที่สุด เริ่มจากการเข้าใจแก่นหลักและนำ ${resolvedTopicTitle} ไปประยุกต์ใช้จริงได้อย่างมั่นใจ`
              : undefined,
          quoteAuthor:
            slot.slideRole === 'back-cover'
              ? `สัปดาห์ที่ ${weekNumber} · ขอบคุณและพบกันใหม่ในบทเรียนถัดไป`
              : undefined,
          visualCue: slot.sectionDescription || 'จัดวางภาพประกอบสอดคล้องกับเนื้อหาหน้านี้บน Google Sites',
          aiImagePrompt: `Clean modern flat educational illustration depicting ${resolvedTopicTitle}, soft pastel sky blue, mint green, and blush pink accents, minimal Google Sites presentation style, crisp lighting, high clarity`,
          cc0SearchKeywords: 'university students modern classroom presentation',
          imageKeywords: 'modern education presentation',
          imageCaption: `ภาพประกอบ ${fallbackTitle}`,
          speakerNotes: `ในสไลด์ที่ ${slot.slideNumber} นี้เราจะอธิบายประเด็นเรื่อง ${fallbackTitle} เพื่อให้ผู้เรียนเข้าใจภาพรวมและสามารถนำไปประยุกต์ใช้ได้จริง`,
          durationMinutes: Number((duration / Math.max(1, slideCount)).toFixed(1)),
          alignedSlo: `SLO สัปดาห์ที่ ${weekNumber}`,
        };
        collectedRawSlides.push({ raw: fallbackSlide, slot });
        generatedTitlesSoFar.push(fallbackTitle);
      }
    }
  }

  const ts = Date.now();
  const baseSlides = collectedRawSlides.slice(0, STAGE6_MAX_SLIDES).map(({ raw: s, slot }, i, arr) => {
    const slideRole = isBlueprint ? slot.slideRole : normalizeSlideRole(s.slideRole, slot.slideRole);
    const layout = isBlueprint
      ? GOOGLE_SITES_LAYOUTS.includes(s.layout as SlideLayoutType)
        ? (s.layout as SlideLayoutType)
        : slot.recommendedLayout
      : normalizeSlideLayout(s.layout, i, slot?.recommendedLayout, false);
    const splitDirection = normalizeSplitDirection(s.splitDirection, i);
    const phase = normalizeSlidePhase(s.phase, i, arr.length, slot?.phase);
    const maxBullets = layout === 'card-grid' ? 6 : 5;
    const bullets = Array.isArray(s.bulletPoints)
      ? s.bulletPoints.map((b) => String(b).trim()).filter(Boolean).slice(0, maxBullets)
      : [];
    const cc0Kw = (s.cc0SearchKeywords || s.imageKeywords || 'modern education presentation').trim();
    const aiPrompt = (
      s.aiImagePrompt ||
      `Clean modern educational editorial illustration for "${(s.title || slot.sectionTitle).trim()}", soft pastel blue, mint green and pink accents, minimalist layout ready for Google Sites, crisp vector aesthetic`
    ).trim();

    return {
      ...s,
      id: `slide-${weekNumber}-${ts}-${i + 1}`,
      slideNumber: i + 1,
      slideRole,
      phase,
      sectionTag: (s.sectionTag || SLIDE_ROLE_LABELS[slideRole] || slot?.sectionTitle || phase).trim(),
      layout,
      splitDirection,
      title: (s.title || slot?.sectionTitle || `สไลด์ที่ ${i + 1}`).trim(),
      subtitle: (s.subtitle || '').trim() || undefined,
      bulletPoints: bullets,
      visualCue: (s.visualCue || 'จัดวางภาพประกอบ CC0 สัดส่วนสมดุลพร้อมข้อความอ่านง่ายบน Google Sites').trim(),
      aiImagePrompt: aiPrompt,
      cc0SearchKeywords: cc0Kw,
      imageKeywords: (s.imageKeywords || cc0Kw).trim(),
      imageCaption: (s.imageCaption || s.title || '').trim(),
      bigStatValue: layout === 'big-stat' ? (s.bigStatValue || '85%').trim() : s.bigStatValue,
      bigStatLabel:
        layout === 'big-stat' ? (s.bigStatLabel || 'ประเด็นสำคัญประจำหัวข้อ').trim() : s.bigStatLabel,
      bigStatValue2: s.bigStatValue2?.trim() || undefined,
      bigStatLabel2: s.bigStatLabel2?.trim() || undefined,
      quoteText:
        layout === 'quote-takeaway'
          ? (s.quoteText || bullets[0] || s.title || '').trim()
          : s.quoteText?.trim() || undefined,
      quoteAuthor:
        layout === 'quote-takeaway'
          ? (s.quoteAuthor || `สรุปสาระสำคัญ · ${resolvedWeekLabel}`).trim()
          : s.quoteAuthor?.trim() || undefined,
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

  // Enrich slides with real CC0 images in parallel batches of 6 with query cache (fast even for 90+ slides)
  onStage?.(`กำลังค้นหาและแทรกรูปภาพ CC0 ถูกลิขสิทธิ์สำหรับ ${baseSlides.length} สไลด์...`);
  const usedUrls = new Set<string>();
  const queryCache = new Map<string, Cc0ImageCandidate[]>();
  const batchSize = 6;

  for (let start = 0; start < baseSlides.length; start += batchSize) {
    const batch = baseSlides.slice(start, start + batchSize);
    await Promise.all(
      batch.map(async (slide) => {
        if (slide.layout === 'comparison-table' || slide.layout === 'process-steps') return;
        const query = (slide.cc0SearchKeywords || slide.imageKeywords || slide.title).trim();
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
          // Leave imageUrl undefined so user can still pick, paste URL, or upload in Live Preview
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
  const weekPad = String(weekNumber).padStart(2, '0');

  const taskItemSchema = {
    type: Type.OBJECT,
    required: [
      'title',
      'trialWeight',
      'bloomLevel',
      'difficultyLevel',
      'formatType',
      'sloCode',
      'deliverableText',
      'criterionTitle',
      'scale4',
      'scale3',
      'scale2',
      'scale1',
    ],
    properties: {
      title: { type: Type.STRING },
      trialWeight: { type: Type.STRING },
      bloomLevel: { type: Type.STRING },
      difficultyLevel: { type: Type.STRING },
      formatType: { type: Type.STRING },
      sloCode: { type: Type.STRING },
      deliverableText: { type: Type.STRING },
      criterionTitle: { type: Type.STRING },
      weightDisclaimer: { type: Type.STRING },
      scale4: { type: Type.STRING },
      scale3: { type: Type.STRING },
      scale2: { type: Type.STRING },
      scale1: { type: Type.STRING },
      diagramTitle: { type: Type.STRING },
      diagramNodes: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: ['stepNumber', 'title', 'subtitle', 'detail'],
          properties: {
            stepNumber: { type: Type.STRING },
            title: { type: Type.STRING },
            subtitle: { type: Type.STRING },
            detail: { type: Type.STRING },
            badgeText: { type: Type.STRING },
          },
        },
      },
      comparisonTable: {
        type: Type.OBJECT,
        required: ['caption', 'headers', 'rows'],
        properties: {
          caption: { type: Type.STRING },
          headers: { type: Type.ARRAY, items: { type: Type.STRING } },
          rows: {
            type: Type.ARRAY,
            items: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          summaryRecommendation: { type: Type.STRING },
        },
      },
    },
  };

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
      'formativeTask',
      'summativeTask',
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
      formativeTask: taskItemSchema,
      summativeTask: taskItemSchema,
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
  const prompt = `จงออกแบบเอกสาร "กิจกรรมการเรียนรู้" ประจำสัปดาห์ ${weekPad} ตามต้นแบบ "BUS22667 _ สัปดาห์ 02 _ กิจกรรมการเรียนรู้.pdf" โดยต้องประกอบด้วย 2 ส่วนหลัก:

1. **Formative Task (formativeTask)**:
   - title: เช่น "แยกประเด็นจากกรณี · เลือกโครงสร้างองค์กรจากความเสี่ยง ไม่ใช่จากชื่อ" (ปรับให้ตรงกับหัวข้อสัปดาห์ที่ ${weekNumber})
   - trialWeight: "0%", bloomLevel: "Understand", difficultyLevel: "ง่าย", formatType: "วิเคราะห์กรณี", sloCode: "SLO-${weekPad}.1"
   - deliverableText: อธิบายกรณีศึกษาเป็นแผนผังสั้น (เช่น «ผู้ก่อตั้งสองคนเปิดร้านอาหารโดยมีนักลงทุนใหม่» เป็นแผนผังสั้น)
   - criterionTitle: "ความถูกต้องของประเด็นและหลักฐาน"
   - scale4..scale1: เกณฑ์ 4 ระดับ (4 แยกข้อมูลถูกต้อง ระบุแหล่งตรวจ และอธิบายข้อจำกัด / 3 แยกข้อมูลหลักและให้หลักฐานที่ตรงประเด็น / 2 แยกได้บางส่วน แต่สับสนหลักฐานกับข้อสันนิษฐาน / 1 ยังอธิบายประเด็นหลักไม่ได้ ให้ทวนแล้วส่งใหม่)
   - diagramNodes: แผนผังสั้น 4 ขั้นตอน (1. ข้อเท็จจริงจากกรณีศึกษา, 2. ประเด็นความเสี่ยง/หลักการสำคัญ, 3. แหล่งตรวจสอบและหลักฐานอ้างอิง, 4. ข้อจำกัดและข้อเท็จจริงที่ต้องถามเพิ่ม) เพื่อใช้สร้างภาพแผนผัง (Visual Diagram)

2. **Summative Task (summativeTask)**:
   - title: เช่น "ชิ้นงานประยุกต์ · <ชื่อหัวข้อสัปดาห์>"
   - trialWeight: "100%", bloomLevel: "Analyze", difficultyLevel: "ปานกลาง", formatType: "แบบฝึกหัด", sloCode: "SLO-${weekPad}.3"
   - deliverableText: ทำตารางเทียบอย่างน้อยสองทางเลือก โดยอ้างแหล่งข้อมูลทางการ (เช่น หน้า DBD / ตัวบทกฎหมาย) และระบุข้อเท็จจริงที่ยังขาดก่อนเสนอความเห็น
   - weightDisclaimer: "น้ำหนัก 100% เฉพาะคะแนนกิจกรรมทดลองสัปดาห์นี้ ไม่ใช่น้ำหนักทางการของรายวิชา"
   - scale4..scale1: เกณฑ์ 4 ระดับ (4 แสดงผลลัพธ์ชัด ตรวจสอบเหตุผล แหล่งที่มา และข้อจำกัดได้ครบ / 3 ผลลัพธ์และเหตุผลถูกต้องในส่วนหลัก มีหลักฐานตรวจได้ / 2 เข้าประเด็นบางส่วน แต่หลักฐานหรือวิธีใช้ยังไม่ครบ / 1 ชิ้นงานไม่แสดงหลักฐานหรือไม่ตอบผลลัพธ์)
   - comparisonTable: ตารางเปรียบเทียบอย่างน้อย 2 ทางเลือก (5 คอลัมน์: ประเด็นเปรียบเทียบ, ทางเลือกที่ 1, ทางเลือกที่ 2, อ้างอิงหลักฐานทางการ/หน้า DBD, ข้อเท็จจริงที่ยังขาดก่อนเสนอความเห็น) อย่างน้อย 4–5 แถว พร้อม summaryRecommendation

3. **scenarioOrPrompt, stepByStepInstructions, worksheetTemplateMarkdown, rubric**: ให้สอดคล้องกับ Formative และ Summative ข้างต้นครบถ้วน

${buildCourseContextSummary(tqf, syllabus, weekNumber)}
${weekMap ? `\nMapping สัปดาห์ที่ ${weekNumber}: SLO=[${weekMap.sloItems.join(', ')}] | การประเมิน=[${weekMap.assessmentMethods.join(', ')}]` : ''}
${stage5Textbook ? `\nหัวข้อเอกสารคำสอนขั้นตอนที่ 5: ${stage5Textbook.title}` : ''}`;

  const raw = await generateStructuredJson<Omit<Stage9ActivityData, 'generatedAt'>>({
    prompt,
    systemInstruction: `คุณคือผู้เชี่ยวชาญการออกแบบกิจกรรมการเรียนรู้ระดับอุดมศึกษาตามต้นแบบ BUS22667 (Formative แผนผังสั้น + Summative ตารางเปรียบเทียบทางเลือก + รูบริก 4 ระดับ) ${THAI_ACADEMIC_RULES}`,
    responseSchema: schema,
    onStage,
    stageLabel: `กำลังออกแบบเอกสารกิจกรรมการเรียนรู้ (Formative แผนผังสั้น + Summative ตารางเปรียบเทียบ) สัปดาห์ที่ ${weekNumber}...`,
  });

  const ts = Date.now();
  const initialData: Stage9ActivityData = {
    weekNumber,
    weekLabel: raw.weekLabel || `สัปดาห์ ${weekPad}`,
    topicTitle: raw.topicTitle || weekMap?.topic || `สัปดาห์ ${weekPad}`,
    activityTitle: raw.activityTitle || `กิจกรรมการเรียนรู้ — สัปดาห์ ${weekPad}`,
    activityType: raw.activityType || 'Formative (วิเคราะห์กรณี) & Summative (แบบฝึกหัดตารางเทียบ)',
    groupMode: raw.groupMode || 'รายบุคคล / กลุ่มย่อย',
    durationMinutes: Number(raw.durationMinutes) || 45,
    alignedSloCodes: Array.isArray(raw.alignedSloCodes) ? raw.alignedSloCodes : [`SLO-${weekPad}.1`, `SLO-${weekPad}.3`],
    scenarioOrPrompt: normalizeThaiAcademicMarkdown(raw.scenarioOrPrompt || ''),
    stepByStepInstructions: Array.isArray(raw.stepByStepInstructions) ? raw.stepByStepInstructions : [],
    worksheetTemplateMarkdown: normalizeThaiAcademicMarkdown(raw.worksheetTemplateMarkdown || ''),
    formativeTask: raw.formativeTask
      ? {
          ...raw.formativeTask,
          id: `formative-w${weekPad}`,
          kind: 'Formative',
          diagramNodes: (raw.formativeTask.diagramNodes || []).map((n, idx) => ({
            ...n,
            id: `node-${weekNumber}-${idx + 1}`,
          })),
        }
      : undefined,
    summativeTask: raw.summativeTask
      ? {
          ...raw.summativeTask,
          id: `summative-w${weekPad}`,
          kind: 'Summative',
        }
      : undefined,
    rubric: (raw.rubric || []).map((r, i) => ({
      ...r,
      id: `rub-${weekNumber}-${ts}-${i + 1}`,
      weightPoints: Number(r.weightPoints) ?? 0,
    })),
    generatedAt: new Date().toISOString(),
  };

  return synthesizeStage9TemplateFromCourseData({
    weekNumber,
    weekTopic: initialData.topicTitle,
    tqf,
    syllabus,
    stage3,
    existing: initialData,
  });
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
  const weekPad = String(weekNumber).padStart(2, '0');
  const courseCode = tqf?.generalInfo?.courseCode || 'BUS22667';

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
          required: [
            'clipNumber',
            'clipCode',
            'setCode',
            'title',
            'targetDurationMinutes',
            'alignedSlo',
            'alignedSloDescription',
            'learningEvidence',
            'sourceReference',
            'avatarPromptNote',
            'narrationScript',
            'storyboard',
          ],
          properties: {
            clipNumber: { type: Type.INTEGER },
            clipCode: { type: Type.STRING, description: 'รหัสคลิป เช่น C25, C26' },
            setCode: { type: Type.STRING, description: 'รหัสชุด เช่น B25, B26' },
            title: { type: Type.STRING },
            targetDurationMinutes: { type: Type.INTEGER },
            alignedSlo: { type: Type.STRING, description: 'เช่น SLO 02.3' },
            alignedSloDescription: { type: Type.STRING },
            learningEvidence: { type: Type.STRING, description: 'หลักฐานการเรียนรู้: ...' },
            sourceReference: { type: Type.STRING, description: 'เช่น บทพูดต้นฉบับ C25 / ต้นทาง: เนื้อหาการเรียนรู้สัปดาห์ 02 (กรณีสมมติ)' },
            avatarPromptNote: { type: Type.STRING },
            narrationScript: { type: Type.STRING },
            storyboard: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                required: [
                  'sceneNumber',
                  'slideNumber',
                  'sceneCode',
                  'sceneTitle',
                  'coreEssence',
                  'sloCode',
                  'mediaTypeLabel',
                  'timecode',
                  'pauseSeconds',
                  'shotType',
                  'narrationExcerpt',
                  'onScreenText',
                  'visualDescription',
                  'checkpointNote',
                  'checkpointBadge',
                  'voiceDirection',
                  'pauseCueNote',
                ],
                properties: {
                  sceneNumber: { type: Type.INTEGER },
                  slideNumber: { type: Type.INTEGER },
                  sceneCode: { type: Type.STRING, description: 'เช่น W02-C25-S01' },
                  sceneTitle: { type: Type.STRING, description: 'เรื่อง (คอลัมน์ 2)' },
                  coreEssence: { type: Type.STRING, description: 'สาระหลัก (คอลัมน์ 2)' },
                  sloCode: { type: Type.STRING, description: 'เช่น SLO 02.3' },
                  mediaTypeLabel: { type: Type.STRING, description: 'เช่น ภาพเปรียบเทียบ, ตารางหลักฐาน, แผนผังทางเลือก, การ์ดตรวจสอบ' },
                  timecode: { type: Type.STRING, description: 'เช่น 00:00–01:00' },
                  pauseSeconds: { type: Type.NUMBER, description: 'เช่น 1.0, 1.5, 0.5' },
                  titleBumperNote: { type: Type.STRING, description: 'ไตเติลต้น 5 วินาที หรือ ไตเติลท้าย 5 วินาที' },
                  shotType: { type: Type.STRING, description: 'Presenter, Slide, Split-Screen, B-Roll หรือ Demo' },
                  narrationExcerpt: { type: Type.STRING, description: 'เสียงบรรยายสำหรับส่ง HeyGen' },
                  onScreenText: { type: Type.STRING, description: 'ข้อความบนภาพ (คั่นบรรทัดด้วย \\n)' },
                  visualDescription: { type: Type.STRING, description: 'สื่อและโน้ตทีมผลิต' },
                  checkpointNote: { type: Type.STRING, description: 'จุดตรวจ (คอลัมน์ 5)' },
                  checkpointBadge: { type: Type.STRING, description: 'ป้ายจุดตรวจ เช่น [เปิดเห็นข้อขัดแย้ง]' },
                  voiceDirection: { type: Type.STRING, description: 'กำกับเสียง (ภาษาอังกฤษสำหรับ HeyGen / TTS เช่น Speak with a warm...)' },
                  pauseCueNote: { type: Type.STRING, description: 'จุดหยุด เช่น เว้น 1.0 วินาที หลัง “...”' },
                },
              },
            },
          },
        },
      },
      postProductionNotes: { type: Type.STRING },
    },
  };

  const slidesCount = stage6Slides?.slides?.length || 0;
  const slidesContext = stage6Slides && slidesCount > 0
    ? `\nสไลด์จากขั้นตอนที่ 6 ทั้งหมด (${slidesCount} แผ่น — ต้องสร้าง Storyboard Version B ให้ครบทุกสไลด์ แผ่นละ 1 แถว/Scene):\n${stage6Slides.slides
        .map((s) => `สไลด์ ${s.slideNumber}: ${s.title} | Bullet: ${s.bulletPoints.join('; ')} | Visual: ${s.visualCue}`)
        .join('\n')
        .slice(0, 9000)}`
    : '';

  const prompt = `จงจัดทำ "เอกสารกำกับการผลิตวิดีโอการสอน Storyboard Version B (อ้างอิงต้นแบบ BUS22667-W02-C25-Storyboard-Version-B.pdf)" สำหรับสัปดาห์ที่ ${weekNumber} (${courseCode}):
ข้อกำหนดสำคัญ:
1. ต้องสร้างตาราง Storyboard Version B ให้ "ครบทุกสไลด์" (${slidesCount > 0 ? `ทั้ง ${slidesCount} สไลด์จากขั้นตอนที่ 6 โดย 1 สไลด์ = 1 แถว Scene` : 'อย่างน้อย 6–8 สไลด์ครอบคลุมเนื้อหาทั้งสัปดาห์'})
2. อ้างอิงโครงสร้างตาราง 5 คอลัมน์ตามต้นแบบ Storyboard Version B อย่างเคร่งครัด:
   - คอลัมน์ 1 (ลำดับภาพและรหัสฉาก): ภาพ N / Scene NN, รหัสฉาก W${weekPad}-C25-SNN
   - คอลัมน์ 2 (เรื่อง สาระหลัก และ LO): เรื่อง (sceneTitle), สาระหลัก (coreEssence), รหัส SLO (sloCode เช่น SLO ${weekPad}.3)
   - คอลัมน์ 3 (Version B ประเภทสื่อและเวลา): ประเภทสื่อ (ภาพเปรียบเทียบ / ตารางหลักฐาน / แผนผังทางเลือก / การ์ดตรวจสอบ), ช่วงเวลาแผน (timecode คำนวณจาก 120 คำต่อนาที + Pause + ไตเติลต้น 5 วินาที / ท้าย 5 วินาที), Pause (วินาที)
   - คอลัมน์ 4 (Version B เนื้อหา): เสียงบรรยาย (narrationExcerpt บทพูดภาษาไทยธรรมชาติพร้อมส่งเข้า HeyGen ทันที), ข้อความบนภาพ (onScreenText 3–4 บรรทัดชัดเจน), สื่อและโน้ตทีมผลิต (visualDescription)
   - คอลัมน์ 5 (ข้อสังเกต/ข้อเสนอแนะ): จุดตรวจ (checkpointNote + checkpointBadge ในวงเล็บเหลี่ยม เช่น [เปิดเห็นข้อขัดแย้ง]), กำกับเสียง (voiceDirection ภาษาอังกฤษสำหรับกำกับน้ำเสียง HeyGen), จุดหยุด (pauseCueNote เช่น เว้น 1.0 วินาที หลัง “...”)
3. คำนวณเวลาแผนจากจำนวนคำที่ความเร็ว 120 คำต่อนาที + เวลา Pause + ไตเติล 10 วินาที (ต้น 5 / ท้าย 5)

${buildCourseContextSummary(tqf, syllabus, weekNumber)}
${stage5Textbook ? `\nหัวข้อเอกสารคำสอนขั้นตอนที่ 5: ${stage5Textbook.title}` : ''}${slidesContext}`;

  const raw = await generateStructuredJson<Omit<Stage10VideoPackageData, 'generatedAt'>>({
    prompt,
    systemInstruction: `คุณคือผู้กำกับสื่อการสอนดิจิทัล (Instructional Video Producer) และผู้ออกแบบ Storyboard Version B ตามมาตรฐาน มคอ. ${THAI_ACADEMIC_RULES}`,
    responseSchema: schema,
    onStage,
    stageLabel: `กำลังสร้าง Storyboard Version B ครบทุกสไลด์และบทพูด HeyGen สำหรับสัปดาห์ที่ ${weekNumber}...`,
  });

  const ts = Date.now();
  const validShots = new Set(['Presenter', 'Slide', 'Split-Screen', 'B-Roll', 'Demo']);
  const layoutKinds: Array<'comparison' | 'weights-table' | 'calculation' | 'flowchart' | 'checklist'> = [
    'comparison',
    'weights-table',
    'calculation',
    'flowchart',
    'checklist',
  ];

  const fallbackAllSlidesClip = buildAllSlidesVersionBClip({
    weekNumber,
    weekTopic: raw.topicTitle || stage6Slides?.topicTitle || `สัปดาห์ ${weekPad}`,
    stage6Slides,
    clipNumber: 1,
    clipCode: weekNumber === 2 ? 'C23' : `C${21 + weekNumber}`,
    setCode: weekNumber === 2 ? 'B23' : `B${21 + weekNumber}`,
    preserveExactW02C23FirstFive: weekNumber === 2,
  });

  const targetTotalSlides = fallbackAllSlidesClip.storyboard.length;

  return {
    weekNumber,
    weekLabel: raw.weekLabel || `สัปดาห์ ${weekPad}`,
    topicTitle: raw.topicTitle || stage6Slides?.topicTitle || `สัปดาห์ ${weekPad}`,
    courseCode,
    totalDurationMinutes: Number(raw.totalDurationMinutes) || 15,
    productionOverview:
      raw.productionOverview ||
      `เอกสารข้อมูลที่ส่งให้ HeyGen (HeyGen ฉบับขยาย อ้างอิงต้นแบบ BUS22667 W02 C23) และตารางกำกับการผลิตวิดีโอการสอน Storyboard Version B ครบทุกสไลด์ (${targetTotalSlides} สไลด์)`,
    clips: (raw.clips && raw.clips.length > 0 ? raw.clips : [fallbackAllSlidesClip]).map((c, ci) => {
      const clipCode = c.clipCode || (weekNumber === 2 && ci === 0 ? 'C23' : `C${23 + ci}`);
      const setCode = c.setCode || (weekNumber === 2 && ci === 0 ? 'B23' : `B${23 + ci}`);
      const rawScenes = c.storyboard || [];

      // Guarantee that every slide (1..targetTotalSlides) has a complete HeyGen Expanded scene!
      const mergedRawScenes = Array.from({ length: Math.max(targetTotalSlides, rawScenes.length) }, (_, si) => {
        const aiScene = rawScenes[si];
        const fallbackScene =
          fallbackAllSlidesClip.storyboard[si] ||
          fallbackAllSlidesClip.storyboard[fallbackAllSlidesClip.storyboard.length - 1];
        if (!aiScene) {
          return fallbackScene;
        }
        return {
          ...fallbackScene,
          ...aiScene,
          sceneNumber: si + 1,
          slideNumber: si + 1,
          sceneTitle: aiScene.sceneTitle || fallbackScene.sceneTitle,
          coreEssence: aiScene.coreEssence || fallbackScene.coreEssence,
          narrationExcerpt:
            aiScene.narrationExcerpt && aiScene.narrationExcerpt.trim().length > 30
              ? aiScene.narrationExcerpt.trim()
              : fallbackScene.narrationExcerpt,
          onScreenText: aiScene.onScreenText || fallbackScene.onScreenText,
          visualDescription: aiScene.visualDescription || fallbackScene.visualDescription,
          checkpointNote: aiScene.checkpointNote || fallbackScene.checkpointNote,
          checkpointBadge: aiScene.checkpointBadge || fallbackScene.checkpointBadge,
          voiceDirection: aiScene.voiceDirection || fallbackScene.voiceDirection,
          pauseCueNote: aiScene.pauseCueNote || fallbackScene.pauseCueNote,
          pauseSeconds:
            typeof aiScene.pauseSeconds === 'number' && aiScene.pauseSeconds > 0
              ? aiScene.pauseSeconds
              : fallbackScene.pauseSeconds,
        };
      });

      const totalScenes = mergedRawScenes.length;
      const sceneRangeLabel = `Scene 01–${String(Math.max(1, totalScenes)).padStart(2, '0')}`;

      let totalWords = 0;
      let totalPause = 0;
      let elapsedSec = 5;

      const normalizedScenes = mergedRawScenes.map((sc, si) => {
        const scNum = si + 1;
        const scPad = String(scNum).padStart(2, '0');
        const narration = (sc.narrationExcerpt || '').trim();
        const words = Math.max(35, Math.round(narration.replace(/\s+/g, '').length / 4.2));
        totalWords += words;
        const pauseSec = typeof sc.pauseSeconds === 'number' && sc.pauseSeconds > 0 ? sc.pauseSeconds : 1.0;
        totalPause += pauseSec;

        const speakSec = Math.round((words / 120) * 60 * 2) / 2;
        const startSec = si === 0 ? 0 : elapsedSec;
        const endSec =
          si === 0
            ? speakSec + pauseSec + 5
            : si === totalScenes - 1
              ? elapsedSec + speakSec + pauseSec + 5
              : elapsedSec + speakSec + pauseSec;
        elapsedSec = endSec;

        const fmtSec = (sec: number) => {
          const m = Math.floor(sec / 60);
          const r = sec - m * 60;
          const w = Math.floor(r);
          const t = Math.round((r - w) * 10);
          return `${String(m).padStart(2, '0')}:${String(w).padStart(2, '0')}${t > 0 ? `.${t}` : ''}`;
        };

        return {
          ...sc,
          id: `scene-${weekNumber}-${ts}-${ci + 1}-${si + 1}`,
          sceneNumber: scNum,
          slideNumber: scNum,
          sceneCode: `W${weekPad}-${clipCode}-S${scPad}`,
          sceneTitle: sc.sceneTitle || `สไลด์ที่ ${scNum}`,
          coreEssence: sc.coreEssence || sc.sceneTitle || '',
          sloCode: sc.sloCode || c.alignedSlo || `SLO ${weekPad}.3`,
          mediaTypeLabel: sc.mediaTypeLabel || 'ภาพเปรียบเทียบ',
          sceneRangeLabel,
          timecode: `${fmtSec(startSec)}–${fmtSec(endSec)}`,
          pauseSeconds: pauseSec,
          titleBumperNote:
            si === 0 ? 'ไตเติลต้น 5 วินาที' : si === totalScenes - 1 ? 'ไตเติลท้าย 5 วินาที' : undefined,
          shotType: (validShots.has(sc.shotType) ? sc.shotType : 'Slide') as
            | 'Presenter'
            | 'Slide'
            | 'Split-Screen'
            | 'B-Roll'
            | 'Demo',
          narrationExcerpt: narration,
          onScreenText: sc.onScreenText || '',
          visualDescription: sc.visualDescription || '',
          checkpointNote: sc.checkpointNote || 'ตรวจสอบความสอดคล้องของหลักฐานและข้อสมมติ',
          checkpointBadge: sc.checkpointBadge || `[Scene ${scPad}]`,
          voiceDirection:
            sc.voiceDirection ||
            'Speak at a clear 120 WPM conversational pace with natural emphasis on key phrases.',
          pauseCueNote: sc.pauseCueNote || `เว้น ${pauseSec.toFixed(1)} วินาที หลังจบประเด็นหลัก`,
          reviewerNote: '',
          draftLayoutKind: layoutKinds[si % layoutKinds.length],
        };
      });

      const totalMinutes = Math.floor(elapsedSec / 60);
      const remSec = Math.round(elapsedSec - totalMinutes * 60);
      const plannedTimeDisplay = `${String(totalMinutes).padStart(2, '0')}:${String(remSec).padStart(2, '0')}`;
      const minSec = Math.max(45, Math.round(elapsedSec * 0.85));
      const minMin = Math.floor(minSec / 60);
      const minRem = Math.round(minSec - minMin * 60);
      const estimatedTimeRangeDisplay = `${minMin}:${String(minRem).padStart(2, '0')}–${totalMinutes}:${String(remSec).padStart(2, '0')}`;
      const setCodeAndTotalTime = `ชุด ${setCode} รวม ${plannedTimeDisplay}`;

      const finalScenes = normalizedScenes.map((s) => ({
        ...s,
        setCodeAndTotalTime,
      }));

      return {
        ...c,
        id: `clip-${weekNumber}-${ts}-${ci + 1}`,
        clipNumber: Number(c.clipNumber) || ci + 1,
        clipCode,
        teachingClipNumber: clipCode.replace(/\D+/g, '') || '23',
        setCode,
        versionLabel: `HeyGen ฉบับขยาย + Storyboard Version B (ครบทุกสไลด์ ${finalScenes.length} สไลด์)`,
        targetDurationMinutes: Number(c.targetDurationMinutes) || Math.max(1, Math.round(elapsedSec / 60)),
        plannedTimeDisplay,
        estimatedTimeRangeDisplay,
        wordCount: totalWords,
        wordsPerMinute: 120,
        totalPauseSeconds: Number(totalPause.toFixed(1)),
        titleBumperSeconds: 10,
        alignedSlo: c.alignedSlo || `SLO ${weekPad}.3`,
        alignedSloDescription:
          c.alignedSloDescription ||
          'แยกค่าเริ่มต้น ค่าใช้จ่ายประจำ ความพร้อมด้านบัญชี และภาระงานกำกับดูแล',
        learningEvidence:
          c.learningEvidence ||
          'หลักฐานการเรียนรู้: ตารางต้นทุนสองทางเลือกในหกเดือน แยกสมมติฐานจากตัวเลขที่ยืนยันได้',
        sourceReference:
          c.sourceReference ||
          `บทพูดต้นฉบับ ${clipCode} / ต้นทาง: เนื้อหาการเรียนรู้สัปดาห์ ${weekPad} (กรณีสมมติ)`,
        sourceOriginLabel: `ต้นทาง: เนื้อหาการเรียนรู้สัปดาห์ ${weekPad} (กรณีสมมติ)`,
        externalReferenceLabel: 'กรมพัฒนาธุรกิจการค้า: หน้าที่ด้านบัญชีและเอกสารของกิจการ',
        heygenImportInstruction:
          'นำเข้าเฉพาะบทพูดใต้ Script ใช้ Panda Voice Director และปุ่ม Pause แยกกัน เพดานคลิป 5:00 นาที',
        heygenVerifyInstruction: 'ต้องตรวจจากไฟล์จริงก่อนใช้',
        avatarPromptNote:
          'นำเข้าเฉพาะบทพูดใต้ Script ใช้ Panda Voice Director และปุ่ม Pause แยกกัน เพดานคลิป 5:00 นาที',
        narrationScript:
          finalScenes.length > 0
            ? finalScenes.map((s) => s.narrationExcerpt).join('\n\n')
            : normalizeThaiAcademicMarkdown(c.narrationScript || ''),
        storyboard: finalScenes,
      };
    }),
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
