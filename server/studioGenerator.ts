import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  SLIDE_THEME_PRESETS,
  type ExamDifficultyLabel,
  type SlideDesignConfig,
  type SlideLayoutType,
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
import { getGeminiClient } from './geminiClient.ts';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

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
  const attempts: Array<{ model: string; level: ThinkingLevel; label: string; delayMs: number }> = [
    { model: PRIMARY_MODEL, level: ThinkingLevel.LOW, label: params.stageLabel, delayMs: 1200 },
    {
      model: PRIMARY_MODEL,
      level: ThinkingLevel.LOW,
      label: `${params.stageLabel} (ลองเชื่อมต่ออีกครั้ง)...`,
      delayMs: 2000,
    },
    {
      model: FALLBACK_MODEL,
      level: ThinkingLevel.MEDIUM,
      label: `${params.stageLabel} (สลับใช้โมเดลสำรอง)...`,
      delayMs: 2000,
    },
    {
      model: FALLBACK_MODEL,
      level: ThinkingLevel.LOW,
      label: `${params.stageLabel} (ลองโมเดลสำรองอีกครั้ง)...`,
      delayMs: 0,
    },
  ];

  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const { model, level, label, delayMs } = attempts[i];
    params.onStage?.(label);
    try {
      const response = await ai.models.generateContent({
        model,
        contents: params.prompt,
        config: {
          systemInstruction: params.systemInstruction,
          thinkingConfig: { thinkingLevel: level },
          responseMimeType: 'application/json',
          ...(params.responseSchema ? { responseSchema: params.responseSchema } : {}),
        },
      });
      const parsed = parseJsonStrict<T>(response.text);
      return sanitizeDeepArabic(parsed);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[studioGenerator] attempt ${i + 1} (${model}) failed:`, msg.slice(0, 240));
      if (i === attempts.length - 1) throw err;
      if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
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
   STAGE 3: CLO / LO / SLO & 15-WEEK MAPPING
   ============================================================ */
export async function generateStage3CloLoSloMapping(
  tqf: TqfExtractedData,
  syllabus: SyllabusExtractedData | null,
  onStage?: (stage: string) => void
): Promise<Stage3MappingData> {
  const schema = {
    type: Type.OBJECT,
    required: ['courseSummary', 'clos', 'los', 'slos', 'mappings', 'summaryNote'],
    properties: {
      courseSummary: { type: Type.STRING },
      clos: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: ['code', 'description', 'ploMapping', 'weightPercentage', 'assessmentWeeks'],
          properties: {
            code: { type: Type.STRING },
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
          required: ['code', 'domain', 'description', 'relatedCloCodes'],
          properties: {
            code: { type: Type.STRING },
            domain: { type: Type.STRING },
            description: { type: Type.STRING },
            relatedCloCodes: { type: Type.STRING },
          },
        },
      },
      slos: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: ['code', 'weekNumber', 'bloomLevel', 'description', 'measurableVerb', 'relatedLoCodes'],
          properties: {
            code: { type: Type.STRING },
            weekNumber: { type: Type.INTEGER },
            bloomLevel: { type: Type.STRING },
            description: { type: Type.STRING },
            measurableVerb: { type: Type.STRING },
            relatedLoCodes: { type: Type.STRING },
          },
        },
      },
      mappings: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: ['weekNumber', 'weekLabel', 'topic', 'cloItems', 'loItems', 'sloItems', 'assessmentMethods', 'alignmentNote'],
          properties: {
            weekNumber: { type: Type.INTEGER },
            weekLabel: { type: Type.STRING },
            topic: { type: Type.STRING },
            cloItems: { type: Type.ARRAY, items: { type: Type.STRING } },
            loItems: { type: Type.ARRAY, items: { type: Type.STRING } },
            sloItems: { type: Type.ARRAY, items: { type: Type.STRING } },
            assessmentMethods: { type: Type.ARRAY, items: { type: Type.STRING } },
            alignmentNote: { type: Type.STRING },
          },
        },
      },
      summaryNote: { type: Type.STRING },
    },
  };

  const context = buildCourseContextSummary(tqf, syllabus);
  const prompt = `จงวิเคราะห์ข้อมูล มคอ.3 และ Course Schedule ต่อไปนี้ เพื่อสร้างโครงสร้าง Stage 3 ทั้ง 4 ตารางให้ครบถ้วนสมบูรณ์:
1. clos: ตาราง CLO หลักทุกข้อ พร้อมรหัส (เช่น CLO 1), คำอธิบาย, PLO Mapping, สัดส่วนคะแนน และสัปดาห์ประเมิน
2. los: ตาราง LO ย่อยจากจุดมุ่งหมายรายวิชาและกรอบผลการเรียนรู้ 6 ด้าน พร้อมระบุด้าน (domain) และ CLO ที่เชื่อมโยง
3. slos: สกัดและเขียน SLO (Specific Learning Outcomes) ประจำแต่ละสัปดาห์ ครบทั้ง 15 สัปดาห์ (สัปดาห์ละ 2–3 ข้อ) โดยใช้คำกริยา Bloom's Taxonomy ที่วัดผลได้ชัดเจน (ระบุ bloomLevel และ measurableVerb)
4. mappings: ตาราง CLO / LO / SLO Mapping ครบทั้ง 15 สัปดาห์ (สัปดาห์ที่ 1 ถึง 15) ระบุ weekNumber, weekLabel, topic, cloItems, loItems, sloItems, assessmentMethods (รายข้อชัดเจน) และ alignmentNote

${context}`;

  const raw = await generateStructuredJson<Omit<Stage3MappingData, 'generatedAt'>>({
    prompt,
    systemInstruction: `คุณคือผู้เชี่ยวชาญด้าน Outcome-Based Education (OBE) และการออกแบบหลักสูตรระดับอุดมศึกษา (ประสบการณ์ 20+ ปี) ${THAI_ACADEMIC_RULES}`,
    responseSchema: schema,
    onStage,
    stageLabel: 'กำลังวิเคราะห์และสร้างตาราง CLO, LO, SLO และ Mapping ครบ 15 สัปดาห์...',
  });

  const ts = Date.now();
  return {
    courseSummary: raw.courseSummary || '',
    clos: (raw.clos || []).map((c, i) => ({ ...c, id: `clo-${ts}-${i + 1}` })),
    los: (raw.los || []).map((l, i) => ({ ...l, id: `lo-${ts}-${i + 1}` })),
    slos: (raw.slos || []).map((s, i) => ({ ...s, id: `slo-${ts}-${i + 1}` })),
    mappings: (raw.mappings || []).map((m, i) => ({
      ...m,
      id: `map-${ts}-${i + 1}`,
      weekNumber: Number(m.weekNumber) || i + 1,
      weekLabel: m.weekLabel || `สัปดาห์ที่ ${i + 1}`,
      cloItems: Array.isArray(m.cloItems) ? m.cloItems : [],
      loItems: Array.isArray(m.loItems) ? m.loItems : [],
      sloItems: Array.isArray(m.sloItems) ? m.sloItems : [],
      assessmentMethods: Array.isArray(m.assessmentMethods) ? m.assessmentMethods : [],
    })),
    summaryNote: raw.summaryNote || '',
    generatedAt: new Date().toISOString(),
  };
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

  const attempts = [PRIMARY_MODEL, FALLBACK_MODEL];
  let lastError: unknown;

  for (let i = 0; i < attempts.length; i++) {
    const model = attempts[i];
    onStage?.(
      i === 0
        ? 'กำลังใช้ Gemini วิเคราะห์โครงสร้างรายวิชาและดึงหัวข้อสัปดาห์ที่ 1–15...'
        : 'กำลังวิเคราะห์เอกสารด้วยโมเดลสำรอง...'
    );
    try {
      const response = await ai.models.generateContent({
        model,
        contents: {
          parts: [...contentParts, { text: prompt }],
        },
        config: {
          systemInstruction: `คุณคือผู้เชี่ยวชาญด้านหลักสูตรอุดมศึกษาและการวิเคราะห์ มคอ.3 / Course Syllabus ${THAI_ACADEMIC_RULES}`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      });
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
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('ไม่สามารถวิเคราะห์เอกสาร มคอ.3 / Syllabus ได้');
}

const VALID_LAYOUTS: SlideLayoutType[] = [
  'title',
  'two-column',
  'big-stat',
  'comparison-table',
  'split-screen',
];

const VALID_PHASES: SlidePhaseType[] = [
  'Intro & Hook',
  'Core Content',
  'Case Study & Workshop',
  'Wrap-up & Q&A',
];

function normalizeSlideLayout(val: unknown, index: number): SlideLayoutType {
  if (typeof val === 'string' && VALID_LAYOUTS.includes(val as SlideLayoutType)) {
    return val as SlideLayoutType;
  }
  if (index === 0) return 'title';
  const cycle: SlideLayoutType[] = ['two-column', 'split-screen', 'big-stat', 'comparison-table'];
  return cycle[(index - 1) % cycle.length];
}

function normalizeSlidePhase(val: unknown, index: number, total: number): SlidePhaseType {
  if (typeof val === 'string' && VALID_PHASES.includes(val as SlidePhaseType)) {
    return val as SlidePhaseType;
  }
  const ratio = index / Math.max(1, total);
  if (ratio < 0.14) return 'Intro & Hook';
  if (ratio < 0.72) return 'Core Content';
  if (ratio < 0.9) return 'Case Study & Workshop';
  return 'Wrap-up & Q&A';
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

  const defaultPreset = SLIDE_THEME_PRESETS['modern-academic'];
  const defaultBloomLevels = ['Understand (เข้าใจ)', 'Apply (ประยุกต์ใช้)', 'Analyze (วิเคราะห์)'];
  const resolvedBloomLevels =
    Array.isArray(designConfig?.bloomLevels) && designConfig.bloomLevels.length > 0
      ? designConfig.bloomLevels.map((b) => String(b).trim()).filter(Boolean)
      : defaultBloomLevels;
  const resolvedLanguageStyle =
    designConfig?.languageStyle?.trim() ||
    'ภาษาไทยร่วมสมัย กระชับ เข้าใจง่าย เป็นกันเองแต่ได้สาระวิชาการ';

  const effectiveConfig: SlideDesignConfig = {
    audience: designConfig?.audience?.trim() || 'Gen Z ปริญญาตรี ปี 1',
    languageStyle: resolvedLanguageStyle,
    bloomLevels: resolvedBloomLevels,
    durationMinutes: Math.min(240, Math.max(30, Number(designConfig?.durationMinutes) || 90)),
    targetSlideCount: Math.min(
      60,
      Math.max(5, Number(designConfig?.targetSlideCount || targetSlideCount) || 26)
    ),
    theme: {
      presetId: designConfig?.theme?.presetId || 'modern-academic',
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
  const introMin = Math.max(5, Math.round(duration * (10 / 90)));
  const workshopMin = Math.max(10, Math.round(duration * (20 / 90)));
  const wrapMin = Math.max(5, Math.round(duration * (10 / 90)));
  const coreMin = Math.max(15, duration - introMin - workshopMin - wrapMin);

  const introSlides = slideCount <= 8 ? 1 : Math.max(2, Math.round(slideCount * 0.12));
  const wrapSlides = slideCount <= 8 ? 1 : Math.max(2, Math.round(slideCount * 0.11));
  const workshopSlides = slideCount <= 8 ? 1 : Math.max(2, Math.round(slideCount * 0.22));
  const coreSlides = Math.max(2, slideCount - introSlides - workshopSlides - wrapSlides);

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
        items: {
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
        },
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

  const prompt = `จงออกแบบชุดสไลด์ประกอบการสอน 16:9 Widescreen สำหรับสัปดาห์ที่ ${weekNumber} จำนวน **${slideCount} หน้า (ต้องสร้าง slides ให้ครบตรงตามจำนวน ${slideCount} หน้าพอดี)** สำหรับเวลาสอนรวม ${duration} นาที (เฉลี่ยประมาณ ${(duration / slideCount).toFixed(1)} นาที/สไลด์)
กลุ่มเป้าหมายผู้เรียน: "${effectiveConfig.audience}"
ภาษาและระดับภาษาที่ใช้กับกลุ่มเป้าหมาย (บังคับใช้ตลอดทั้งข้อความบนสไลด์และ Speaker Notes): "${resolvedLanguageStyle}"
ระดับ Bloom's Taxonomy ที่ผู้สอนกำหนดให้เน้นในเนื้อหาสไลด์และกิจกรรม: ${resolvedBloomLevels.join(' → ')}
(ต้องออกแบบลำดับเนื้อหา กิจกรรม คำถามชวนคิด และกรณีศึกษาบนสไลด์ให้ไต่ระดับและสอดคล้องกับ Bloom's Taxonomy ที่เลือกข้างต้นอย่างชัดเจน พร้อมระบุระดับ Bloom ที่เกี่ยวข้องใน sectionTag หรือ alignedSlo และ speakerNotes)
สไตล์สีที่เลือก: ${effectiveConfig.theme.presetId} (ฟอนต์หลัก: ${effectiveConfig.theme.fontFamily})
${customWeekTitle ? `หัวข้อหลักของสัปดาห์ที่เลือก: ${customWeekTitle}` : ''}
${customSubtopics && customSubtopics.length > 0 ? `หัวข้อย่อยที่ต้องสอนครบถ้วน:\n- ${customSubtopics.join('\n- ')}` : ''}

โครงสร้างการแบ่งเวลาสอน 4 ช่วง (Instructional Flow) ต้องชัดเจนและครบถ้วนรวม ${slideCount} หน้า:
1. "Intro & Hook" (${introMin} นาที · ประมาณ ${introSlides} หน้า): สไลด์ปก + คำถามชวนคิด/สถานการณ์เปิดประเด็น + เป้าหมายการเรียนรู้ (SLO & Bloom's Taxonomy)
2. "Core Content" (${coreMin} นาที · ประมาณ ${coreSlides} หน้า): แตกเนื้อหาหลักตามหัวข้อย่อยอย่างละเอียด ชัดเจน ไล่ระดับตาม Bloom's Taxonomy (${resolvedBloomLevels.join(', ')})
3. "Case Study & Workshop" (${workshopMin} นาที · ประมาณ ${workshopSlides} หน้า): กรณีศึกษาจริง ตัวอย่างเปรียบเทียบ และโจทย์กิจกรรมลงมือทำในห้องเรียนที่วัดผลตามระดับ Bloom ที่กำหนด
4. "Wrap-up & Q&A" (${wrapMin} นาที · ประมาณ ${wrapSlides} หน้า): สรุป Key Takeaways เชิงปฏิบัติการ คำถามทบทวน และ Q&A

กติกาการออกแบบสไลด์มืออาชีพ (ห้ามละเมิด):
- หลัก "One Idea per Slide": 1 สไลด์ = 1 แนวคิดหลัก ข้อความบนสไลด์กระชับ อ่านจบใน 5 วินาที (ไม่เกิน 4–5 bulletPoints สั้นๆ ห้ามใส่ย่อหน้ายาวลงบนสไลด์!)
- สลับ Layout ให้หลากหลายไม่จำเจ โดยเลือกค่า layout จาก 5 ค่านี้เท่านั้น:
  1) "title" (สไลด์ปกหรือสไลด์เปิดช่วงสำคัญ)
  2) "two-column" (ฝั่งซ้ายข้อความ 40% + ฝั่งขวาภาพ CC0 & พื้นที่ว่าง 60%)
  3) "split-screen" (แบ่งจอซ้ายเนื้อหา + ขวาภาพเต็มกรอบเน้นอารมณ์/บริบทจริง)
  4) "big-stat" (ตัวเลขสถิติ/ข้อความเน้นขนาดใหญ่ ต้องกรอก bigStatValue เช่น "78%" หรือ "3 ขั้นตอน" และ bigStatLabel สั้นๆ ควบคู่กับ bulletPoints 2–3 ข้อ)
  5) "comparison-table" (ตารางเปรียบเทียบ ต้องกรอก tableHeaders 3–4 คอลัมน์ และ tableRows 3–4 แถวกระชับๆ พร้อม bulletPoints สรุป 1–2 ข้อ)
- รูปภาพ CC0: ทุกสไลด์ต้องระบุ "imageKeywords" เป็นคำค้นหาภาษาอังกฤษ 2–4 คำที่เห็นภาพชัดเจนสำหรับค้นภาพถ่ายจริง CC0 (เช่น "university students laptop teamwork", "modern business strategy board", "data analytics screen") และ "imageCaption" เป็นคำบรรยายภาพสั้นๆ ภาษาไทย (ไม่เกิน 8 คำ)
- "speakerNotes": บทพูดบรรยายภาษาไทยธรรมชาติสำหรับอาจารย์ผู้สอนบนทุกสไลด์ พร้อมมุก/คำถามชวนคุยและตัวอย่างจริงที่เหมาะกับ "${effectiveConfig.audience}" (80–140 คำต่อสไลด์)
- ระบุ phase ให้ตรงกับ 4 ค่านี้เท่านั้น: "Intro & Hook", "Core Content", "Case Study & Workshop", "Wrap-up & Q&A"

${courseContext}
${customSourceText && tqf ? `\nข้อมูลเพิ่มเติมจากเอกสารที่ผู้ใช้อัปโหลดในขั้นตอนที่ 6:\n${customSourceText.slice(0, 5000)}` : ''}
${weekMap ? `\nMapping สัปดาห์ที่ ${weekNumber}: CLO=[${weekMap.cloItems.join(', ')}] | LO=[${weekMap.loItems.join(', ')}] | SLO=[${weekMap.sloItems.join(', ')}]` : ''}
${weekModule ? `\nโมดูลจากขั้นตอนที่ 4: ${weekModule.moduleTitle} | แนวคิดหลัก: ${weekModule.coreConcepts.join(', ')}` : ''}
${textbookExcerpt}`;

  const raw = await generateStructuredJson<Omit<Stage6SlidesData, 'generatedAt'>>({
    prompt,
    systemInstruction: `คุณคือผู้เชี่ยวชาญการออกแบบสื่อนำเสนอ (Presentation Designer) และอาจารย์มหาวิทยาลัยประสบการณ์ 20+ ปี เชี่ยวชาญการสื่อสารกับผู้เรียน ${effectiveConfig.audience} ${THAI_ACADEMIC_RULES}`,
    responseSchema: schema,
    onStage,
    stageLabel: `กำลังร่างเนื้อหา 4 ช่วงการสอนและเลย์เอาต์ 16:9 จำนวน ${slideCount} สไลด์ (สัปดาห์ที่ ${weekNumber})...`,
  });

  const ts = Date.now();
  const baseSlides = (raw.slides || []).map((s, i, arr) => {
    const layout = normalizeSlideLayout(s.layout, i);
    const phase = normalizeSlidePhase(s.phase, i, arr.length);
    const bullets = Array.isArray(s.bulletPoints)
      ? s.bulletPoints.map((b) => String(b).trim()).filter(Boolean).slice(0, 5)
      : [];
    return {
      ...s,
      id: `slide-${weekNumber}-${ts}-${i + 1}`,
      slideNumber: i + 1,
      phase,
      sectionTag: s.sectionTag || phase,
      layout,
      title: (s.title || `สไลด์ที่ ${i + 1}`).trim(),
      bulletPoints: bullets,
      visualCue: (s.visualCue || 'จัดวางภาพประกอบ CC0 สัดส่วน 40% ข้อความ : 60% ภาพและพื้นที่ว่าง').trim(),
      imageKeywords: (s.imageKeywords || 'modern education classroom presentation').trim(),
      imageCaption: (s.imageCaption || s.title || '').trim(),
      bigStatValue: layout === 'big-stat' ? (s.bigStatValue || '100%').trim() : s.bigStatValue,
      bigStatLabel: layout === 'big-stat' ? (s.bigStatLabel || 'ประเด็นสำคัญประจำหัวข้อ').trim() : s.bigStatLabel,
      tableHeaders: Array.isArray(s.tableHeaders) ? s.tableHeaders.slice(0, 4) : undefined,
      tableRows: Array.isArray(s.tableRows)
        ? s.tableRows.slice(0, 5).map((r) => (Array.isArray(r) ? r.slice(0, 4) : []))
        : undefined,
      speakerNotes: (s.speakerNotes || '').trim(),
      durationMinutes: Number(s.durationMinutes) || Number((duration / Math.max(1, arr.length)).toFixed(1)),
      alignedSlo: (s.alignedSlo || `SLO สัปดาห์ที่ ${weekNumber}`).trim(),
    };
  });

  // Enrich slides with real CC0 images in parallel batches of 4
  onStage?.(`กำลังค้นหาและแทรกรูปภาพ CC0 ถูกลิขสิทธิ์สำหรับ ${baseSlides.length} สไลด์...`);
  const usedUrls = new Set<string>();
  const batchSize = 4;

  for (let start = 0; start < baseSlides.length; start += batchSize) {
    const batch = baseSlides.slice(start, start + batchSize);
    await Promise.all(
      batch.map(async (slide) => {
        // Comparison tables focus on tabular clarity unless user adds an image manually
        if (slide.layout === 'comparison-table') return;
        const query = slide.imageKeywords || slide.title;
        try {
          const candidates = await searchCc0Images(query, 5);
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
    weekLabel: raw.weekLabel || `สัปดาห์ที่ ${weekNumber}`,
    topicTitle:
      customWeekTitle ||
      raw.topicTitle ||
      weekMap?.topic ||
      weekModule?.moduleTitle ||
      `สัปดาห์ที่ ${weekNumber}`,
    totalDurationMinutes: duration,
    targetSlideCount: baseSlides.length || slideCount,
    themeNote:
      raw.themeNote ||
      `${effectiveConfig.theme.presetId} · ฟอนต์ ${effectiveConfig.theme.fontFamily} · 16:9 Widescreen`,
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
