import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type { SyllabusExtractedData, TqfExtractedData, TqfWeeklyPlanItem } from '../src/types/document.ts';
import { alignSyllabusWithTqfWeeklyLo } from '../src/utils/alignWeeklyLo.ts';
import { normalizeSyllabusData, normalizeTqfData } from '../src/utils/normalizeData.ts';
import { getGeminiClient } from './geminiClient.ts';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

async function generateJsonWithFallback<T>(
  ai: GoogleGenAI,
  parts: Array<Record<string, unknown>>,
  prompt: string,
  responseSchema: Record<string, unknown>,
  onStage?: (stage: string) => void,
  systemInstruction?: string
): Promise<T> {
  const attempts: Array<{ model: string; level: ThinkingLevel; label: string; delayMs: number }> = [
    { model: PRIMARY_MODEL, level: ThinkingLevel.LOW, label: 'กำลังวิเคราะห์และสกัดข้อมูลจากเอกสาร...', delayMs: 1500 },
    { model: PRIMARY_MODEL, level: ThinkingLevel.LOW, label: 'กำลังลองเชื่อมต่อโมเดลหลักอีกครั้ง...', delayMs: 2500 },
    { model: FALLBACK_MODEL, level: ThinkingLevel.MEDIUM, label: 'กำลังสลับใช้โมเดลสำรอง...', delayMs: 3000 },
    { model: FALLBACK_MODEL, level: ThinkingLevel.LOW, label: 'กำลังลองเชื่อมต่อโมเดลสำรองอีกครั้ง...', delayMs: 0 },
  ];

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const { model, level, label, delayMs } = attempts[i];
    onStage?.(label);
    try {
      const response = await ai.models.generateContent({
        model,
        contents: {
          parts: [...parts, { text: prompt }],
        },
        config: {
          ...(systemInstruction ? { systemInstruction } : {}),
          thinkingConfig: { thinkingLevel: level },
          responseMimeType: 'application/json',
          responseSchema,
        },
      });
      return parseModelJson<T>(response.text);
    } catch (err) {
      lastError = err;
      const raw = err instanceof Error ? err.message : String(err);
      console.warn(`[extractors] attempt ${i + 1} (${model}) failed:`, raw.slice(0, 260));
      const isRetryable =
        raw.includes('503') ||
        raw.includes('UNAVAILABLE') ||
        raw.includes('429') ||
        raw.includes('RESOURCE_EXHAUSTED') ||
        raw.includes('ECONNRESET') ||
        raw.includes('ETIMEDOUT') ||
        raw.includes('fetch failed') ||
        raw.includes('JSON') ||
        raw.includes('โมเดลไม่ได้ส่งคืนข้อมูล');
      if (!isRetryable || i === attempts.length - 1) {
        throw err;
      }
      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastError;
}

function parseModelJson<T>(rawText: string | undefined): T {
  let cleaned = (rawText ?? '').trim();
  if (!cleaned) {
    throw new Error('โมเดลไม่ได้ส่งคืนข้อมูล JSON');
  }
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return JSON.parse(cleaned) as T;
}

function getAiClient(): GoogleGenAI {
  return getGeminiClient();
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

export async function extractTextFromDocx(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('ไฟล์ .docx ไม่ถูกต้องหรือไม่พบเนื้อหาเอกสาร (word/document.xml)');
  }
  const xml = await docFile.async('string');
  const withBreaks = xml
    .replace(/<\/w:tr>/g, '\n')
    .replace(/<\/w:tc>/g, ' | ')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<[^>]+>/g, '');
  return decodeXmlEntities(withBreaks)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function buildDocumentParts(
  fileBuffer: Buffer,
  mimeType: string,
  fileName: string,
  ai: GoogleGenAI
): Promise<{ parts: Array<Record<string, unknown>>; uploadedFileName?: string }> {
  const lowerName = fileName.toLowerCase();

  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lowerName.endsWith('.docx')
  ) {
    const docxText = await extractTextFromDocx(fileBuffer);
    if (!docxText) {
      throw new Error('ไม่พบข้อความภายในไฟล์ .docx');
    }
    return {
      parts: [{ text: `เนื้อหาจากไฟล์เอกสาร (${fileName}):\n\n${docxText}` }],
    };
  }

  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mimeType === 'application/vnd.ms-excel' ||
    lowerName.endsWith('.xlsx') ||
    lowerName.endsWith('.xls')
  ) {
    const workbook = XLSX.read(fileBuffer, { type: 'buffer' });
    const sheetTexts: string[] = [];
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false }).trim();
      if (csv) {
        sheetTexts.push(`--- แผ่นงาน: ${sheetName} ---\n${csv}`);
      }
    }
    const excelText = sheetTexts.join('\n\n').trim();
    if (!excelText) {
      throw new Error('ไม่พบข้อมูลตารางภายในไฟล์ Excel');
    }
    return {
      parts: [{ text: `เนื้อหาตารางจากไฟล์ Excel (${fileName}):\n\n${excelText}` }],
    };
  }

  if (
    mimeType.startsWith('text/') ||
    lowerName.endsWith('.txt') ||
    lowerName.endsWith('.md') ||
    lowerName.endsWith('.csv')
  ) {
    const textContent = fileBuffer.toString('utf-8');
    return {
      parts: [{ text: `เนื้อหาจากไฟล์เอกสาร (${fileName}):\n\n${textContent}` }],
    };
  }

  const resolvedMime =
    mimeType === 'application/pdf' || lowerName.endsWith('.pdf')
      ? 'application/pdf'
      : mimeType.startsWith('image/')
        ? mimeType
        : 'application/pdf';

  const MAX_INLINE_BYTES = 18 * 1024 * 1024;
  if (fileBuffer.byteLength <= MAX_INLINE_BYTES) {
    return {
      parts: [
        {
          inlineData: {
            mimeType: resolvedMime,
            data: fileBuffer.toString('base64'),
          },
        },
      ],
    };
  }

  const blob = new Blob([new Uint8Array(fileBuffer)], { type: resolvedMime });
  let uploaded = await ai.files.upload({
    file: blob,
    config: {
      mimeType: resolvedMime,
      displayName: fileName,
    },
  });

  const uploadedName = uploaded.name;
  if (uploadedName && uploaded.state === 'PROCESSING') {
    for (let attempt = 0; attempt < 15; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const fileStatus = await ai.files.get({ name: uploadedName });
      uploaded = fileStatus;
      if (fileStatus.state !== 'PROCESSING') {
        break;
      }
    }
    if (uploaded.state === 'FAILED') {
      throw new Error('ระบบประมวลผลไฟล์ PDF ไม่สำเร็จ กรุณาลองอัปโหลดใหม่อีกครั้ง');
    }
  }

  return {
    parts: [
      {
        fileData: {
          fileUri: uploaded.uri,
          mimeType: resolvedMime,
        },
      },
    ],
    uploadedFileName: uploaded.name,
  };
}

const TQF_SYSTEM_INSTRUCTION =
  'คุณคือผู้เชี่ยวชาญการถอดข้อมูลเอกสาร มคอ. (TQF 3/4/5) ของอุดมศึกษาไทย ตอบเป็น JSON ที่ถูกต้องตาม schema เท่านั้น ดึงข้อมูลจริงจากเอกสารให้ครบถ้วนทุกหมวด ห้ามข้ามหมวด ห้ามสรุปย่อจนข้อมูลหาย และห้ามเขียนคำอธิบายภายในใจของโมเดลลงในค่า JSON';

const tqfResponseSchema = {
  type: Type.OBJECT,
  required: [
    'documentType',
    'institution',
    'campusOrFaculty',
    'programName',
    'generalInfo',
    'aimsAndObjectives',
    'natureAndOperation',
    'learningOutcomesDevelopment',
    'teachingAndAssessmentPlan',
    'learningResources',
    'evaluationAndImprovement',
    'additionalSections',
    'extractionSummary',
  ],
  properties: {
    documentType: { type: Type.STRING, description: 'ประเภทเอกสาร มคอ. เช่น มคอ. 3 (รายละเอียดของรายวิชา), มคอ. 4, มคอ. 5' },
    institution: { type: Type.STRING, description: 'ชื่อสถาบันอุดมศึกษา / มหาวิทยาลัย' },
    campusOrFaculty: { type: Type.STRING, description: 'วิทยาเขต / คณะ / ภาควิชา / สาขาวิชา' },
    programName: { type: Type.STRING, description: 'ชื่อหลักสูตร' },
    generalInfo: {
      type: Type.OBJECT,
      description: 'หมวดที่ 1 ข้อมูลทั่วไป (ข้อ 1.1 - 1.9)',
      required: [
        'courseCode',
        'courseTitleTh',
        'courseTitleEn',
        'credits',
        'curriculumAndType',
        'responsibleInstructors',
        'lecturers',
        'semesterAndYear',
        'prerequisites',
        'corequisites',
        'location',
        'lastUpdatedDate',
      ],
      properties: {
        courseCode: { type: Type.STRING, description: '1. รหัสวิชา เช่น CS101, LAW204' },
        courseTitleTh: { type: Type.STRING, description: '1. ชื่อรายวิชา (ภาษาไทย)' },
        courseTitleEn: { type: Type.STRING, description: '1. ชื่อรายวิชา (ภาษาอังกฤษ)' },
        credits: { type: Type.STRING, description: '2. จำนวนหน่วยกิต เช่น 3(3-0-6)' },
        curriculumAndType: { type: Type.STRING, description: '3. หลักสูตรและประเภทของรายวิชา เช่น หมวดวิชาเฉพาะ วิชาบังคับ' },
        responsibleInstructors: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '4. รายชื่ออาจารย์ผู้รับผิดชอบรายวิชา',
        },
        lecturers: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '4. รายชื่ออาจารย์ผู้สอน',
        },
        semesterAndYear: { type: Type.STRING, description: '5. ภาคการศึกษา / ชั้นปีที่เรียน' },
        prerequisites: { type: Type.STRING, description: '6. รายวิชาที่ต้องเรียนมาก่อน (Pre-requisite)' },
        corequisites: { type: Type.STRING, description: '7. รายวิชาที่ต้องเรียนพร้อมกัน (Co-requisite)' },
        location: { type: Type.STRING, description: '8. สถานที่เรียน' },
        lastUpdatedDate: { type: Type.STRING, description: '9. วันที่จัดทำหรือปรับปรุงรายละเอียดของรายวิชาครั้งล่าสุด' },
      },
    },
    aimsAndObjectives: {
      type: Type.OBJECT,
      description: 'หมวดที่ 2 จุดมุ่งหมายและวัตถุประสงค์ (รวมคำอธิบายรายวิชาที่อาจอยู่ในข้อ 3.1 ของหมวดที่ 3 และ CLOs)',
      required: ['courseDescriptionTh', 'courseDescriptionEn', 'courseAims', 'developmentObjectives', 'clos'],
      properties: {
        courseDescriptionTh: {
          type: Type.STRING,
          description: 'คำอธิบายรายวิชาภาษาไทย (ตรวจทั้งหมวดที่ 2 และข้อ 3.1 ในหมวดที่ 3)',
        },
        courseDescriptionEn: {
          type: Type.STRING,
          description: 'คำอธิบายรายวิชาภาษาอังกฤษ (ตรวจทั้งหมวดที่ 2 และข้อ 3.1 ในหมวดที่ 3)',
        },
        courseAims: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '2.1 จุดมุ่งหมายของรายวิชา (แยกเป็นข้อๆ ครบทุกข้อ)',
        },
        developmentObjectives: {
          type: Type.STRING,
          description: '2.2 วัตถุประสงค์ในการพัฒนา/ปรับปรุงรายวิชา',
        },
        clos: {
          type: Type.ARRAY,
          description: 'ผลลัพธ์การเรียนรู้ที่คาดหวังของรายวิชา (CLOs / ELOs) ที่ปรากฏในหมวดที่ 2 หรือหมวดที่ 4',
          items: {
            type: Type.OBJECT,
            required: ['code', 'description', 'ploMapping', 'domainOrLevel'],
            properties: {
              code: { type: Type.STRING, description: 'รหัส เช่น CLO1, CLO2, ELO1' },
              description: { type: Type.STRING, description: 'คำอธิบายผลลัพธ์การเรียนรู้' },
              ploMapping: { type: Type.STRING, description: 'รหัส PLO หรือมาตรฐานการเรียนรู้ที่เชื่อมโยง' },
              domainOrLevel: { type: Type.STRING, description: 'ด้านการเรียนรู้หรือระดับ Bloom Taxonomy' },
            },
          },
        },
      },
    },
    natureAndOperation: {
      type: Type.OBJECT,
      description: 'หมวดที่ 3 ลักษณะและการดำเนินการ (ข้อ 3.2 จำนวนชั่วโมงต่อภาคการศึกษา และข้อ 3.3 ชั่วโมงให้คำปรึกษา)',
      required: [
        'lectureHours',
        'tutorialHours',
        'labOrFieldHours',
        'selfStudyHours',
        'totalHoursText',
        'consultationHoursPerWeek',
      ],
      properties: {
        lectureHours: { type: Type.STRING, description: 'จำนวนชั่วโมงบรรยายต่อภาคการศึกษา เช่น 45 ชั่วโมง หรือ 30 ชั่วโมง' },
        tutorialHours: { type: Type.STRING, description: 'จำนวนชั่วโมงสอนเสริม เช่น ไม่มี หรือ ตามความต้องการของนักศึกษา' },
        labOrFieldHours: { type: Type.STRING, description: 'จำนวนชั่วโมงฝึกปฏิบัติ/งานภาคสนาม/การฝึกงาน' },
        selfStudyHours: { type: Type.STRING, description: 'จำนวนชั่วโมงการศึกษาด้วยตนเอง เช่น 90 ชั่วโมงต่อภาคการศึกษา' },
        totalHoursText: { type: Type.STRING, description: 'สรุปจำนวนชั่วโมงรวมต่อภาคการศึกษาหรือหมายเหตุของข้อ 3.2' },
        consultationHoursPerWeek: {
          type: Type.STRING,
          description: '3.3 จำนวนชั่วโมงต่อสัปดาห์ที่อาจารย์ให้คำปรึกษาและแนะนำทางวิชาการแก่นักศึกษาเป็นรายบุคคล',
        },
      },
    },
    learningOutcomesDevelopment: {
      type: Type.OBJECT,
      description: 'หมวดที่ 4 การพัฒนาผลการเรียนรู้ของนักศึกษา แยกครบทุกด้านตามเอกสาร',
      required: ['domains'],
      properties: {
        domains: {
          type: Type.ARRAY,
          description:
            'รายการด้านการพัฒนาผลการเรียนรู้ทุกด้าน เช่น 1. ด้านคุณธรรม จริยธรรม, 2. ด้านความรู้, 3. ด้านทักษะทางปัญญา, 4. ด้านทักษะความสัมพันธ์ระหว่างบุคคลและความรับผิดชอบ, 5. ด้านทักษะการวิเคราะห์เชิงตัวเลข การสื่อสาร และการใช้เทคโนโลยีสารสนเทศ (และด้านที่ 6 ทักษะพิสัย หรือด้านตาม OBE หากมี)',
          items: {
            type: Type.OBJECT,
            required: ['domainName', 'outcomes', 'teachingMethods', 'assessmentMethods'],
            properties: {
              domainName: { type: Type.STRING, description: 'ชื่อด้าน เช่น 1. คุณธรรม จริยธรรม' },
              outcomes: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'ผลการเรียนรู้ในด้านนี้ครบทุกข้อ (เช่น 1.1 ..., 1.2 ...)',
              },
              teachingMethods: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'วิธีการสอนที่ใช้พัฒนาผลการเรียนรู้ด้านนี้ครบทุกข้อ',
              },
              assessmentMethods: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'วิธีการประเมินผลที่ใช้ตรวจสอบผลการเรียนรู้ด้านนี้ครบทุกข้อ',
              },
            },
          },
        },
      },
    },
    teachingAndAssessmentPlan: {
      type: Type.OBJECT,
      description: 'หมวดที่ 5 แผนการสอนและการประเมินผล (ข้อ 5.1 แผนการสอนรายสัปดาห์ และข้อ 5.2 แผนการประเมินผลการเรียนรู้)',
      required: ['weeklyPlan', 'assessmentPlan', 'gradingCriteria'],
      properties: {
        weeklyPlan: {
          type: Type.ARRAY,
          description: '5.1 แผนการสอนรายสัปดาห์ (แยก 1 ออบเจ็กต์ต่อ 1 สัปดาห์)',
          items: {
            type: Type.OBJECT,
            required: ['week', 'topic', 'learningOutcomes', 'hours', 'activitiesAndMedia', 'instructor'],
            properties: {
              week: { type: Type.STRING, description: 'เฉพาะเลข/ชื่อสัปดาห์สั้นๆ เช่น "สัปดาห์ที่ 1" เท่านั้น ห้ามใส่หัวข้อลงในช่องนี้' },
              topic: { type: Type.STRING, description: 'หัวข้อและรายละเอียดเนื้อหาการสอนประจำสัปดาห์นั้น' },
              learningOutcomes: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'ผลลัพธ์การเรียนรู้ (LO / CLO) ประจำสัปดาห์นี้ เช่น ["CLO1: ..."]',
              },
              hours: { type: Type.STRING, description: 'จำนวนชั่วโมงสอนประจำสัปดาห์ เช่น "3"' },
              activitiesAndMedia: { type: Type.STRING, description: 'กิจกรรมการเรียนการสอนและสื่อที่ใช้' },
              instructor: { type: Type.STRING, description: 'ชื่อผู้สอนประจำสัปดาห์นั้น' },
            },
          },
        },
        assessmentPlan: {
          type: Type.ARRAY,
          description: '5.2 แผนการประเมินผลการเรียนรู้ครบทุกแถวในตาราง',
          items: {
            type: Type.OBJECT,
            required: ['learningOutcome', 'assessmentMethod', 'assessmentWeek', 'percentage', 'percentageText'],
            properties: {
              learningOutcome: { type: Type.STRING, description: 'ผลการเรียนรู้หรือรหัสข้อที่วัด เช่น 1.1, 2.1 หรือ CLO1' },
              assessmentMethod: { type: Type.STRING, description: 'วิธีการประเมิน เช่น สอบกลางภาค, รายงาน, สอบปลายภาค' },
              assessmentWeek: { type: Type.STRING, description: 'สัปดาห์ที่ประเมิน เช่น สัปดาห์ที่ 8, ตลอดภาคการศึกษา' },
              percentage: { type: Type.NUMBER, nullable: true, description: 'ตัวเลขสัดส่วนร้อยละ เช่น 30' },
              percentageText: { type: Type.STRING, description: 'ข้อความสัดส่วนร้อยละ เช่น "30%"' },
            },
          },
        },
        gradingCriteria: { type: Type.STRING, description: 'เกณฑ์การประเมินผล / ช่วงคะแนนตัดเกรด (หากมีในหมวด 5)' },
      },
    },
    learningResources: {
      type: Type.OBJECT,
      description: 'หมวดที่ 6 ทรัพยากรประกอบการเรียนการสอน (ข้อ 6.1, 6.2, 6.3)',
      required: ['requiredTextbooks', 'importantDocuments', 'recommendedResources'],
      properties: {
        requiredTextbooks: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '6.1 ตำราและเอกสารหลัก',
        },
        importantDocuments: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '6.2 เอกสารและข้อมูลสำคัญ',
        },
        recommendedResources: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '6.3 เอกสารและข้อมูลแนะนำ (รวมเว็บไซต์ ฐานข้อมูล และแหล่งเรียนรู้อื่นๆ)',
        },
      },
    },
    evaluationAndImprovement: {
      type: Type.OBJECT,
      description: 'หมวดที่ 7 การประเมินและปรับปรุงการดำเนินการของรายวิชา (ข้อ 7.1 - 7.5)',
      required: [
        'studentEvaluationStrategies',
        'teachingEvaluationStrategies',
        'teachingImprovement',
        'achievementVerification',
        'reviewAndPlanning',
      ],
      properties: {
        studentEvaluationStrategies: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '7.1 กลยุทธ์การประเมินประสิทธิผลของรายวิชาโดยนักศึกษา',
        },
        teachingEvaluationStrategies: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '7.2 กลยุทธ์การประเมินการสอน',
        },
        teachingImprovement: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '7.3 การปรับปรุงการสอน',
        },
        achievementVerification: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '7.4 การทวนสอบมาตรฐานผลสัมฤทธิ์ของนักศึกษาในรายวิชา',
        },
        reviewAndPlanning: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '7.5 การดำเนินการทบทวนและการวางแผนปรับปรุงประสิทธิผลของรายวิชา',
        },
      },
    },
    additionalSections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['sectionTitle', 'content'],
        properties: {
          sectionTitle: { type: Type.STRING },
          content: { type: Type.STRING },
        },
      },
    },
    extractionSummary: { type: Type.STRING },
  },
};

const tqfSections1to4Schema = {
  type: Type.OBJECT,
  required: [
    'documentType',
    'institution',
    'campusOrFaculty',
    'programName',
    'generalInfo',
    'aimsAndObjectives',
    'natureAndOperation',
    'learningOutcomesDevelopment',
  ],
  properties: {
    documentType: tqfResponseSchema.properties.documentType,
    institution: tqfResponseSchema.properties.institution,
    campusOrFaculty: tqfResponseSchema.properties.campusOrFaculty,
    programName: tqfResponseSchema.properties.programName,
    generalInfo: tqfResponseSchema.properties.generalInfo,
    aimsAndObjectives: tqfResponseSchema.properties.aimsAndObjectives,
    natureAndOperation: tqfResponseSchema.properties.natureAndOperation,
    learningOutcomesDevelopment: tqfResponseSchema.properties.learningOutcomesDevelopment,
  },
};

const tqfSections5to7Schema = {
  type: Type.OBJECT,
  required: [
    'teachingAndAssessmentPlan',
    'learningResources',
    'evaluationAndImprovement',
    'additionalSections',
    'extractionSummary',
  ],
  properties: {
    teachingAndAssessmentPlan: tqfResponseSchema.properties.teachingAndAssessmentPlan,
    learningResources: tqfResponseSchema.properties.learningResources,
    evaluationAndImprovement: tqfResponseSchema.properties.evaluationAndImprovement,
    additionalSections: tqfResponseSchema.properties.additionalSections,
    extractionSummary: tqfResponseSchema.properties.extractionSummary,
  },
};

const tqfMissingSectionsRecoverySchema = {
  type: Type.OBJECT,
  required: ['learningOutcomesDevelopment', 'assessmentPlan', 'gradingCriteria', 'learningResources', 'evaluationAndImprovement'],
  properties: {
    learningOutcomesDevelopment: tqfResponseSchema.properties.learningOutcomesDevelopment,
    assessmentPlan: tqfResponseSchema.properties.teachingAndAssessmentPlan.properties.assessmentPlan,
    gradingCriteria: tqfResponseSchema.properties.teachingAndAssessmentPlan.properties.gradingCriteria,
    learningResources: tqfResponseSchema.properties.learningResources,
    evaluationAndImprovement: tqfResponseSchema.properties.evaluationAndImprovement,
  },
};

const syllabusResponseSchema = {
  type: Type.OBJECT,
  properties: {
    documentTitle: { type: Type.STRING },
    courseInfo: {
      type: Type.OBJECT,
      properties: {
        courseCode: { type: Type.STRING },
        courseTitleTh: { type: Type.STRING },
        courseTitleEn: { type: Type.STRING },
        credits: { type: Type.STRING },
        semester: { type: Type.STRING },
        academicYear: { type: Type.STRING },
        facultyOrDepartment: { type: Type.STRING },
        scheduleTime: { type: Type.STRING },
        classroomOrPlatform: { type: Type.STRING },
        prerequisites: { type: Type.STRING },
      },
    },
    instructors: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['name', 'role', 'email', 'phoneOrContact', 'officeLocation', 'officeHours'],
        properties: {
          name: { type: Type.STRING, description: 'ชื่อ-สกุลและตำแหน่งทางวิชาการของผู้สอน' },
          role: { type: Type.STRING, description: 'บทบาทสั้นๆ เช่น ผู้สอน, ผู้ประสานงานรายวิชา (ห้ามเขียนคำอธิบายยาว)' },
          email: { type: Type.STRING, description: 'อีเมลติดต่อ' },
          phoneOrContact: { type: Type.STRING, description: 'เบอร์โทรหรือช่องทางติดต่ออื่น' },
          officeLocation: { type: Type.STRING, description: 'ห้องพักอาจารย์' },
          officeHours: { type: Type.STRING, description: 'วัน-เวลาให้คำปรึกษา (Office Hours)' },
        },
      },
    },
    courseDescription: { type: Type.STRING },
    courseObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
    learningOutcomes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['code', 'description', 'ploMapping', 'teachingMethods', 'assessmentMethods', 'relatedWeeks'],
        properties: {
          code: { type: Type.STRING, description: 'รหัสผลลัพธ์การเรียนรู้ เช่น CLO1, LO1' },
          description: { type: Type.STRING, description: 'คำอธิบายผลลัพธ์การเรียนรู้' },
          ploMapping: { type: Type.STRING, description: 'รหัส PLO หรือผลลัพธ์หลักสูตรที่เชื่อมโยง เช่น PLO1, PLO2' },
          teachingMethods: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'วิธีการสอนหรือกิจกรรมที่สอดคล้องกับ CLO นี้' },
          assessmentMethods: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'วิธีการวัดและประเมินผลที่สอดคล้องกับ CLO นี้' },
          relatedWeeks: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'สัปดาห์ที่สอน CLO นี้ เช่น ["สัปดาห์ที่ 1", "สัปดาห์ที่ 2"]' },
        },
      },
    },
    weeklySchedule: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: [
          'week',
          'dateRange',
          'topics',
          'subtopics',
          'activitiesOrAssignments',
          'readings',
          'instructor',
          'learningOutcomes',
        ],
        properties: {
          week: { type: Type.STRING, description: 'เฉพาะเลข/ชื่อสัปดาห์สั้นๆ เช่น "สัปดาห์ที่ 1" เท่านั้น ห้ามใส่หัวข้อลงในช่องนี้' },
          dateRange: { type: Type.STRING, description: 'วันที่หรือช่วงเวลาเรียน' },
          topics: { type: Type.STRING, description: 'หัวข้อหลักที่สอนในสัปดาห์นี้' },
          subtopics: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'รายการหัวข้อย่อยหรือประเด็นเนื้อหาย่อยประจำสัปดาห์นี้ เช่น ["1.1 แนวคิดพื้นฐาน", "1.2 โครงสร้างระบบ"]',
          },
          activitiesOrAssignments: { type: Type.STRING, description: 'กิจกรรม การบ้าน หรืองานที่มอบหมาย' },
          readings: { type: Type.STRING, description: 'เอกสารอ่านประกอบ' },
          instructor: { type: Type.STRING, description: 'ชื่อผู้สอนประจำสัปดาห์' },
          learningOutcomes: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'รหัส CLO/LO ที่สอดคล้องกับสัปดาห์นี้ เช่น ["CLO1"]' },
        },
      },
    },
    gradingAndEvaluation: {
      type: Type.OBJECT,
      properties: {
        components: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            required: ['item', 'description', 'percentage', 'percentageText', 'dueDateOrWeek', 'alignedClos'],
            properties: {
              item: { type: Type.STRING, description: 'ชื่อรายการวัดและประเมินผล เช่น สอบกลางภาค, รายงาน' },
              description: { type: Type.STRING, description: 'รายละเอียดของงานหรือการสอบ' },
              percentage: { type: Type.NUMBER, nullable: true, description: 'ตัวเลขค่าน้ำหนักร้อยละ เช่น 30' },
              percentageText: { type: Type.STRING, description: 'ข้อความสัดส่วนคะแนน เช่น "30%"' },
              dueDateOrWeek: { type: Type.STRING, description: 'กำหนดส่งหรือสัปดาห์ที่สอบ/ประเมิน' },
              alignedClos: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'รหัส CLO/LO ที่วัดในรายการนี้ เช่น ["CLO1", "CLO2"]' },
            },
          },
        },
        gradeScale: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            required: ['grade', 'scoreRange', 'description'],
            properties: {
              grade: { type: Type.STRING },
              scoreRange: { type: Type.STRING },
              description: { type: Type.STRING },
            },
          },
        },
        evaluationNotes: { type: Type.STRING },
      },
    },
    relationshipMappings: {
      type: Type.ARRAY,
      description: 'ตารางสรุปความสัมพันธ์เชิงโครงสร้าง (Constructive Alignment) ระหว่าง CLO, PLO, สัปดาห์ที่สอน, วิธีสอน/กิจกรรม และรายการประเมินผล',
      items: {
        type: Type.OBJECT,
        required: ['cloCode', 'ploCode', 'relatedWeeks', 'teachingStrategies', 'assessmentItems', 'weightPercentage'],
        properties: {
          cloCode: { type: Type.STRING, description: 'รหัส CLO/LO เช่น CLO1' },
          ploCode: { type: Type.STRING, description: 'รหัส PLO หรือมาตรฐานที่เชื่อมโยง เช่น PLO1' },
          relatedWeeks: { type: Type.STRING, description: 'สัปดาห์ที่สอน CLO นี้ เช่น สัปดาห์ที่ 1–2' },
          teachingStrategies: { type: Type.STRING, description: 'กิจกรรมการเรียนการสอนที่สนับสนุน CLO นี้' },
          assessmentItems: { type: Type.STRING, description: 'รายการประเมินผลที่ใช้วัด CLO นี้' },
          weightPercentage: { type: Type.STRING, description: 'สัดส่วนคะแนนที่เกี่ยวข้อง เช่น 30%' },
        },
      },
    },
    coursePolicies: {
      type: Type.OBJECT,
      properties: {
        attendancePolicy: { type: Type.STRING },
        lateSubmissionPolicy: { type: Type.STRING },
        academicIntegrityPolicy: { type: Type.STRING },
        aiAndDevicePolicy: { type: Type.STRING },
        makeupExamPolicy: { type: Type.STRING },
        otherPolicies: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
    },
    materialsAndResources: {
      type: Type.OBJECT,
      properties: {
        requiredTextbooks: { type: Type.ARRAY, items: { type: Type.STRING } },
        recommendedReadings: { type: Type.ARRAY, items: { type: Type.STRING } },
        onlinePlatformsAndTools: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
    },
    additionalSections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          sectionTitle: { type: Type.STRING },
          content: { type: Type.STRING },
        },
      },
    },
    extractionSummary: { type: Type.STRING },
  },
};

function parseGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เข้าถึง กรุณาตรวจสอบ GEMINI_API_KEY ใน Settings > Secrets',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'โควตาการใช้งาน Gemini API เต็มชั่วคราว กรุณารอสักครู่แล้วลองใหม่อีกครั้ง',
    };
  }
  if (raw.includes('UNAVAILABLE') || raw.includes('503')) {
    return {
      status: 500,
      message: 'โมเดล AI กำลังมีผู้ใช้งานหนาแน่นชั่วคราว กรุณากด "สกัดข้อมูลอีกครั้ง" ในอีกสักครู่',
    };
  }
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 500, message: raw };
  }
  return {
    status: 500,
    message: `ไม่สามารถสกัดข้อมูลจากเอกสารได้: ${raw}`,
  };
}

const tqfWeeklyOnlySchema = {
  type: Type.OBJECT,
  properties: {
    weeklyPlan: tqfResponseSchema.properties.teachingAndAssessmentPlan.properties.weeklyPlan,
  },
};

const tqfWeeklyLoRecheckSchema = {
  type: Type.OBJECT,
  required: ['items'],
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['weekIndex', 'foundInDocument', 'learningOutcomes'],
        properties: {
          weekIndex: { type: Type.INTEGER, description: 'ลำดับ index ของสัปดาห์ (เริ่มจาก 0) ตามรายการที่ส่งไปตรวจสอบ' },
          foundInDocument: {
            type: Type.BOOLEAN,
            description: 'true เฉพาะเมื่อพบ LO/CLO ประจำสัปดาห์นั้นปรากฏจริงในเอกสาร มคอ.3 เท่านั้น หากไม่พบจริงให้ใส่ false',
          },
          learningOutcomes: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'ข้อความ LO/CLO ประจำสัปดาห์ที่พบจริงในเอกสาร มคอ.3 (หากไม่พบจริงให้ใส่ [])',
          },
        },
      },
    },
  },
};

const tqfWeeklyBloomCloSchema = {
  type: Type.OBJECT,
  required: ['items'],
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['weekIndex', 'bloomLevel', 'learningOutcomes'],
        properties: {
          weekIndex: { type: Type.INTEGER, description: 'ลำดับ index ของสัปดาห์ (เริ่มจาก 0) ที่ต้องการสร้าง CLO ประจำสัปดาห์' },
          bloomLevel: {
            type: Type.STRING,
            description:
              'ระดับหลักของ Revised Bloom Taxonomy ที่เหมาะสมกับหัวข้อสัปดาห์นี้ เช่น "Remember (จำ)", "Understand (เข้าใจ)", "Apply (ประยุกต์ใช้)", "Analyze (วิเคราะห์)", "Evaluate (ประเมินค่า)", หรือ "Create (สร้างสรรค์)"',
          },
          learningOutcomes: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              'รายการ CLO ประจำสัปดาห์ที่สร้างขึ้นตามหลักการ Bloom Taxonomy (1-2 ข้อต่อสัปดาห์) ขึ้นต้นด้วยรหัส CLO-W และระบุระดับ Bloom พร้อมคำกริยาเชิงพฤติกรรมที่วัดผลได้จริง',
          },
        },
      },
    },
  },
};

const PLACEHOLDER_LO_REGEX = /^(?:[-–—.·•/]+|ไม่มี|ไม่ระบุ|ไม่ระบุในเอกสาร|n\/?a|none|null|undefined|-)$/i;

function sanitizeWeeklyLoList(items: string[] | undefined): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of items) {
    const val = String(raw ?? '').trim();
    if (!val || PLACEHOLDER_LO_REGEX.test(val)) continue;
    if (!seen.has(val)) {
      seen.add(val);
      cleaned.push(val);
    }
  }
  return cleaned;
}

async function ensureWeeklyLearningOutcomesInternal(
  ai: GoogleGenAI,
  normalized: TqfExtractedData,
  documentParts: Array<Record<string, unknown>> | null,
  onStage?: (stage: string) => void
): Promise<TqfExtractedData> {
  const weeklyPlan = normalized.teachingAndAssessmentPlan.weeklyPlan;
  if (!Array.isArray(weeklyPlan) || weeklyPlan.length === 0) {
    return normalized;
  }

  // Normalize existing weekly LOs and strip meaningless placeholders ("-", "ไม่มี", etc.)
  for (const row of weeklyPlan) {
    row.learningOutcomes = sanitizeWeeklyLoList(row.learningOutcomes);
    if (row.learningOutcomes.length > 0 && !row.learningOutcomeSource) {
      row.learningOutcomeSource = 'document';
    }
  }

  const getMissingIndices = () =>
    weeklyPlan
      .map((row, idx) => ({ row, idx }))
      .filter(({ row }) => sanitizeWeeklyLoList(row.learningOutcomes).length === 0)
      .map(({ idx }) => idx);

  const initialMissing = getMissingIndices();
  if (initialMissing.length === 0) {
    return normalized;
  }

  const closText = normalized.aimsAndObjectives.clos
    .map((c, idx) => `${c.code || `CLO${idx + 1}`}: ${c.description}${c.domainOrLevel ? ` (${c.domainOrLevel})` : ''}`)
    .join('\n');

  const domainsText = normalized.learningOutcomesDevelopment.domains
    .map((d) => `${d.domainName}: ${d.outcomes.join(' ; ')}`)
    .join('\n');

  const formatTargetWeeks = (indices: number[]) =>
    indices
      .map((idx) => {
        const w = weeklyPlan[idx];
        return `weekIndex=${idx} | ${w.week} | หัวข้อ: ${w.topic || '(ไม่ระบุหัวข้อ)'} | กิจกรรม/สื่อ: ${w.activitiesAndMedia || '-'}`;
      })
      .join('\n');

  // STEP 1: Re-check the original มคอ.3 document (or full extracted sections) for missing weekly LOs
  let recheckRecoveredCount = 0;
  onStage?.(
    `ไม่พบ LO ประจำสัปดาห์จำนวน ${initialMissing.length} สัปดาห์ — กำลังตรวจสอบเอกสาร มคอ.3 ใหม่อีกครั้งอย่างละเอียด...`
  );

  const recheckPrompt = `คุณคือผู้เชี่ยวชาญการตรวจสอบเอกสาร มคอ.3 ของอุดมศึกษาไทย
ในการสกัดรอบแรก **ไม่พบ "LO ประจำสัปดาห์"** ในแผนการสอนหมวดที่ 5.1 สำหรับสัปดาห์ต่อไปนี้:
${formatTargetWeeks(initialMissing)}

ข้อมูลอ้างอิงรายวิชา:
- รหัสและชื่อรายวิชา: ${normalized.generalInfo.courseCode} ${normalized.generalInfo.courseTitleTh} (${normalized.generalInfo.courseTitleEn})
- CLOs ของรายวิชาที่สกัดได้:\n${closText || '(ไม่มีในเอกสาร)'}
- หมวดที่ 4 ผลการเรียนรู้:\n${domainsText || '(ไม่มีในเอกสาร)'}
${!documentParts && normalized.additionalSections.length > 0 ? `- ข้อมูลเพิ่มเติม/ภาคผนวก:\n${normalized.additionalSections.map((s) => `${s.sectionTitle}: ${s.content}`).join('\n')}` : ''}

ภารกิจ (ตรวจสอบใหม่อีกครั้ง — ห้ามแต่งเติมขึ้นเองในขั้นตอนนี้):
1. ตรวจสอบเอกสาร มคอ.3 ทั้งฉบับใหม่อีกครั้งอย่างละเอียด ทุกหน้า ทุกตาราง ทุกคอลัมน์ หมายเหตุท้ายตาราง และตาราง Mapping (เช่น คอลัมน์ "ผลการเรียนรู้", "LO", "CLO", "จุดประสงค์เชิงพฤติกรรม", "วัตถุประสงค์การเรียนรู้ประจำสัปดาห์", หรือตัวเลขรหัสผลการเรียนรู้ 1.1, 2.1, CLO1 ที่ระบุไว้ในแถวของสัปดาห์นั้น)
2. หาก **พบจริงในเอกสาร** สำหรับสัปดาห์ใด ให้ตั้งค่า foundInDocument = true และใส่ข้อความ LO/CLO ประจำสัปดาห์ที่พบจริงใน learningOutcomes
3. หาก **ตรวจสอบซ้ำแล้วไม่พบจริงในเอกสาร** ให้ตั้งค่า foundInDocument = false และ learningOutcomes = [] (ห้ามสร้างหรือคาดเดาในขั้นตอนนี้ เพราะระบบจะนำไปสร้างตามหลักการ Bloom's Taxonomy ในขั้นตอนถัดไป)
4. ส่งคืนรายการครบทุก weekIndex ที่ระบุข้างต้น`;

  try {
    const recheckResult = await generateJsonWithFallback<{
      items?: Array<{ weekIndex: number; foundInDocument?: boolean; learningOutcomes?: string[] }>;
    }>(
      ai,
      documentParts ?? [],
      recheckPrompt,
      tqfWeeklyLoRecheckSchema,
      (msg) => onStage?.(`ตรวจสอบ LO ประจำสัปดาห์ซ้ำ: ${msg}`),
      TQF_SYSTEM_INSTRUCTION
    );

    const missingSet = new Set(initialMissing);
    for (const item of recheckResult?.items || []) {
      if (!missingSet.has(item.weekIndex)) continue;
      if (!item.foundInDocument) continue;
      const validLos = sanitizeWeeklyLoList(item.learningOutcomes);
      if (validLos.length > 0 && weeklyPlan[item.weekIndex]) {
        weeklyPlan[item.weekIndex].learningOutcomes = validLos;
        weeklyPlan[item.weekIndex].learningOutcomeSource = 'document_recheck';
        recheckRecoveredCount++;
      }
    }
  } catch (err) {
    console.warn('[extractors] weekly LO recheck pass warning:', err instanceof Error ? err.message : String(err));
  }

  // STEP 2: For any weeks STILL missing weekly LO after re-check, generate Weekly CLOs using Bloom's Taxonomy
  const stillMissing = getMissingIndices();
  let bloomGeneratedCount = 0;

  if (stillMissing.length > 0) {
    onStage?.(
      `ตรวจสอบซ้ำแล้วยังไม่พบ LO ประจำสัปดาห์ใน ${stillMissing.length} สัปดาห์ — กำลังสร้าง CLO ประจำสัปดาห์โดยอาศัยหลักการ Bloom's Taxonomy...`
    );

    const bloomSystemInstruction =
      'คุณคือผู้เชี่ยวชาญการออกแบบหลักสูตรอุดมศึกษาแบบ Outcome-Based Education (OBE) และ Revised Bloom’s Taxonomy ตอบเป็น JSON ตาม schema เท่านั้น สร้าง CLO ประจำสัปดาห์ที่วัดผลได้จริง ใช้คำกริยาเชิงพฤติกรรมที่ชัดเจนและสอดคล้องกับหัวข้อการสอนประจำสัปดาห์และ CLO หลักของรายวิชา';

    const bloomPrompt = `จากการตรวจสอบเอกสาร มคอ.3 ซ้ำอีกครั้งแล้ว ไม่พบการระบุ "LO ประจำสัปดาห์" ในเอกสารสำหรับสัปดาห์ต่อไปนี้ จึงต้อง **สร้าง CLO ประจำสัปดาห์โดยอาศัยหลักการ Revised Bloom's Taxonomy (6 ระดับพฤติกรรมการเรียนรู้)**

ข้อมูลรายวิชา มคอ.3:
- รหัสและชื่อรายวิชา: ${normalized.generalInfo.courseCode} ${normalized.generalInfo.courseTitleTh} (${normalized.generalInfo.courseTitleEn})
- หน่วยกิต: ${normalized.generalInfo.credits || '-'}
- คำอธิบายรายวิชา (ไทย): ${normalized.aimsAndObjectives.courseDescriptionTh || '-'}
- คำอธิบายรายวิชา (อังกฤษ): ${normalized.aimsAndObjectives.courseDescriptionEn || '-'}
- จุดมุ่งหมายรายวิชา: ${normalized.aimsAndObjectives.courseAims.join(' ; ') || '-'}
- CLO หลักของรายวิชา:\n${closText || '(ไม่มีในเอกสาร ให้สร้างโดยอิงจากคำอธิบายรายวิชาและหัวข้อรายสัปดาห์)'}
- หมวดที่ 4 ผลการเรียนรู้:\n${domainsText || '-'}

สัปดาห์ที่ต้องสร้าง CLO ประจำสัปดาห์ (${stillMissing.length} สัปดาห์):
${formatTargetWeeks(stillMissing)}

หลักเกณฑ์การสร้าง CLO ประจำสัปดาห์ตาม Revised Bloom's Taxonomy:
1. เลือกระดับ Bloom's Taxonomy ให้สอดคล้องกับเนื้อหา กิจกรรม และลำดับพัฒนาการเรียนรู้ตลอดภาคการศึกษา (Scaffolding):
   - Remember (จำ): ระบุ, บอกความหมาย, อธิบายคำนิยามพื้นฐาน
   - Understand (เข้าใจ): อธิบาย, สรุปสาระสำคัญ, เปรียบเทียบ, ยกตัวอย่าง
   - Apply (ประยุกต์ใช้): ประยุกต์ใช้, ปฏิบัติ, คำนวณ, สาธิต, แก้ปัญหาในสถานการณ์จริง
   - Analyze (วิเคราะห์): วิเคราะห์, จำแนกองค์ประกอบ, เปรียบเทียบเชิงวิพากษ์, เชื่อมโยงเหตุและผล
   - Evaluate (ประเมินค่า): ประเมิน, วิพากษ์, ตรวจสอบความเหมาะสม, ตัดสินใจเลือกแนวทางอย่างมีเหตุผล
   - Create (สร้างสรรค์): ออกแบบ, พัฒนา, สังเคราะห์, สร้างชิ้นงาน/โครงงาน/แผนงานใหม่
   *(กรณีเป็นสัปดาห์สอบกลางภาค/ปลายภาคหรือนำเสนอโครงงาน ให้ระบุระดับ Bloom ที่สอดคล้องกับการสังเคราะห์/ประเมินผลการเรียนรู้ในสัปดาห์นั้น)*
2. แต่ละสัปดาห์สร้าง CLO ประจำสัปดาห์จำนวน 1–2 ข้อ ที่วัดผลและสังเกตได้จริง (Action Verb + เนื้อหา/ทักษะ + บริบท/เกณฑ์ความสำเร็จ)
3. รูปแบบข้อความใน learningOutcomes ให้ชัดเจนและอ่านง่าย เช่น:
   "CLO-W1 [Bloom: Understand - เข้าใจ]: อธิบายแนวคิดพื้นฐานและโครงสร้างของ... ได้อย่างถูกต้อง (เชื่อมโยง CLO1)"
   *(หากมี CLO หลักของรายวิชาให้วงเล็บเชื่อมโยงรหัส CLO หลักที่เกี่ยวข้องไว้ท้ายข้อด้วย)*
4. ระบุค่า bloomLevel ให้ตรงกับระดับหลักที่ใช้ในสัปดาห์นั้น เช่น "Understand (เข้าใจ)", "Apply (ประยุกต์ใช้)", "Analyze (วิเคราะห์)", "Evaluate (ประเมินค่า)", "Create (สร้างสรรค์)"
5. ส่งคืนครบทุก weekIndex ที่ระบุข้างต้น ห้ามข้ามแม้แต่สัปดาห์เดียว`;

    const bloomResult = await generateJsonWithFallback<{
      items?: Array<{ weekIndex: number; bloomLevel?: string; learningOutcomes?: string[] }>;
    }>(
      ai,
      [],
      bloomPrompt,
      tqfWeeklyBloomCloSchema,
      (msg) => onStage?.(`สร้าง CLO ประจำสัปดาห์ (Bloom's Taxonomy): ${msg}`),
      bloomSystemInstruction
    );

    const stillMissingSet = new Set(stillMissing);
    for (const item of bloomResult?.items || []) {
      if (!stillMissingSet.has(item.weekIndex)) continue;
      const generatedClos = sanitizeWeeklyLoList(item.learningOutcomes);
      if (generatedClos.length > 0 && weeklyPlan[item.weekIndex]) {
        weeklyPlan[item.weekIndex].learningOutcomes = generatedClos;
        weeklyPlan[item.weekIndex].learningOutcomeSource = 'bloom_generated';
        if (item.bloomLevel?.trim()) {
          weeklyPlan[item.weekIndex].bloomTaxonomyLevel = item.bloomLevel.trim();
        }
        bloomGeneratedCount++;
      }
    }
  }

  // Append transparent audit note to extractionSummary
  const summaryNotes: string[] = [];
  if (recheckRecoveredCount > 0) {
    summaryNotes.push(`ตรวจสอบเอกสาร มคอ.3 ซ้ำและพบ LO ประจำสัปดาห์เพิ่มเติม ${recheckRecoveredCount} สัปดาห์`);
  }
  if (bloomGeneratedCount > 0) {
    summaryNotes.push(
      `ไม่พบ LO ประจำสัปดาห์ในเอกสาร ${bloomGeneratedCount} สัปดาห์ จึงสร้าง CLO ประจำสัปดาห์ตามหลักการ Bloom's Taxonomy ให้อัตโนมัติ`
    );
  }
  if (summaryNotes.length > 0) {
    const noteText = summaryNotes.join(' · ');
    normalized.extractionSummary = normalized.extractionSummary
      ? `${normalized.extractionSummary} (${noteText})`
      : noteText;
  }

  return normalized;
}

export async function ensureTqfWeeklyLearningOutcomes(
  tqfData: TqfExtractedData,
  options?: {
    fileBuffer?: Buffer;
    mimeType?: string;
    fileName?: string;
    onStage?: (stage: string) => void;
  }
): Promise<TqfExtractedData> {
  const ai = getAiClient();
  const normalized = normalizeTqfData(tqfData);
  let documentParts: Array<Record<string, unknown>> | null = null;
  let uploadedFileName: string | undefined;

  try {
    if (options?.fileBuffer && options.fileBuffer.byteLength > 0) {
      options.onStage?.('กำลังเตรียมเอกสาร มคอ.3 ต้นฉบับเพื่อตรวจสอบ LO ประจำสัปดาห์ใหม่อีกครั้ง...');
      const built = await buildDocumentParts(
        options.fileBuffer,
        options.mimeType || 'application/pdf',
        options.fileName || 'tqf.pdf',
        ai
      );
      documentParts = built.parts;
      uploadedFileName = built.uploadedFileName;
    }

    return await ensureWeeklyLearningOutcomesInternal(ai, normalized, documentParts, options?.onStage);
  } catch (err) {
    const parsed = parseGeminiError(err);
    const error = new Error(parsed.message) as Error & { statusCode?: number };
    error.statusCode = parsed.status;
    throw error;
  } finally {
    if (uploadedFileName) {
      await ai.files.delete({ name: uploadedFileName }).catch(() => undefined);
    }
  }
}

function normalizeThaiDigits(text: string): string {
  const thaiDigits = '๐๑๒๓๔๕๖๗๘๙';
  return text.replace(/[๐-๙]/g, (ch) => String(thaiDigits.indexOf(ch)));
}

function splitHoursPerWeek(hoursRaw: string, count: number): string {
  if (count <= 1 || !hoursRaw.trim()) return hoursRaw;
  const num = Number(normalizeThaiDigits(hoursRaw).replace(/[^\d.]/g, ''));
  if (!Number.isFinite(num) || num <= 0) return hoursRaw;
  const perWeek = num / count;
  // If total hours looks like combined block (e.g. 6 hours over 2 weeks -> 3 hrs/week)
  if (Number.isInteger(perWeek) && num >= count * 2) {
    return String(perWeek);
  }
  return hoursRaw;
}

function expandWeeklyPlanRanges(
  weeklyPlan: TqfExtractedData['teachingAndAssessmentPlan']['weeklyPlan']
): TqfExtractedData['teachingAndAssessmentPlan']['weeklyPlan'] {
  const expanded: TqfExtractedData['teachingAndAssessmentPlan']['weeklyPlan'] = [];

  for (const row of weeklyPlan) {
    const normalizedLabel = normalizeThaiDigits(row.week || '').trim();

    // Match range patterns: "สัปดาห์ที่ 1-3", "1 - 2", "Week 4–5", "สัปดาห์ 7 ถึง 8"
    const rangeMatch = normalizedLabel.match(
      /^(?:สัปดาห์(?:ที่)?|ครั้งที่|week(?:s)?|wk)?\s*(\d{1,2})\s*(?:-|–|—|ถึง|to)\s*(\d{1,2})(?:\s*\([^)]*\))?$/i
    );
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start >= 1 && end > start && end - start <= 15) {
        const count = end - start + 1;
        const perWeekHours = splitHoursPerWeek(row.hours, count);
        for (let w = start; w <= end; w++) {
          expanded.push({
            ...row,
            id: `week-${Date.now()}-${expanded.length}-${w}`,
            week: `สัปดาห์ที่ ${w}`,
            hours: perWeekHours,
            learningOutcomes: [...(row.learningOutcomes || [])],
          });
        }
        continue;
      }
    }

    // Match explicit pair: "สัปดาห์ที่ 1, 2" or "1 และ 2"
    const listMatch = normalizedLabel.match(
      /^(?:สัปดาห์(?:ที่)?|ครั้งที่|week(?:s)?|wk)?\s*(\d{1,2}(?:\s*(?:,|และ|&)\s*\d{1,2})+)$/i
    );
    if (listMatch) {
      const nums = listMatch[1]
        .split(/\s*(?:,|และ|&)\s*/)
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 30);
      if (nums.length > 1 && nums.length <= 16) {
        const perWeekHours = splitHoursPerWeek(row.hours, nums.length);
        for (const w of nums) {
          expanded.push({
            ...row,
            id: `week-${Date.now()}-${expanded.length}-${w}`,
            week: `สัปดาห์ที่ ${w}`,
            hours: perWeekHours,
            learningOutcomes: [...(row.learningOutcomes || [])],
          });
        }
        continue;
      }
    }

    // Single week normalization (preserve label if custom text, standardize bare number "1" -> "สัปดาห์ที่ 1")
    const bareNumMatch = normalizedLabel.match(/^(?:สัปดาห์(?:ที่)?\s*)?(\d{1,2})$/i);
    expanded.push({
      ...row,
      id: row.id || `week-${Date.now()}-${expanded.length}`,
      week: bareNumMatch ? `สัปดาห์ที่ ${Number(bareNumMatch[1])}` : row.week || `สัปดาห์ที่ ${expanded.length + 1}`,
      learningOutcomes: [...(row.learningOutcomes || [])],
    });
  }

  return expanded;
}

export async function extractTqfDocument(
  fileBuffer: Buffer,
  mimeType: string,
  fileName: string,
  onStage?: (stage: string) => void
): Promise<TqfExtractedData> {
  const ai = getAiClient();
  onStage?.('กำลังเตรียมไฟล์เอกสาร PDF ของ มคอ....');
  const { parts, uploadedFileName } = await buildDocumentParts(fileBuffer, mimeType, fileName, ai);

  try {
    const promptSections1to4 = `คุณคือผู้เชี่ยวชาญด้านหลักสูตรอุดมศึกษาไทยและมาตรฐานคุณวุฒิระดับอุดมศึกษา (มคอ.3 / มคอ.4 / มคอ.5)
ภารกิจรอบที่ 1: สกัดข้อมูลจากไฟล์เอกสาร มคอ. ที่แนบมาเฉพาะ **ข้อมูลหัวเอกสาร และ หมวดที่ 1, หมวดที่ 2, หมวดที่ 3, หมวดที่ 4** ให้ครบถ้วนทุกตัวอักษร ทุกตาราง และทุกข้อย่อย ห้ามข้ามและห้ามสรุปย่อ

รายละเอียดที่ต้องดึงให้ครบทุกหมวด:
1. **ข้อมูลหัวเอกสาร**: ชื่อสถาบันอุดมศึกษา (institution), วิทยาเขต/คณะ/ภาควิชา (campusOrFaculty), ชื่อหลักสูตร (programName), ประเภทเอกสาร (documentType เช่น มคอ. 3)
2. **หมวดที่ 1 ข้อมูลทั่วไป (generalInfo)**:
   - ดึงครบทุกข้อ 1.1–1.9: รหัสวิชา (courseCode), ชื่อวิชาภาษาไทย (courseTitleTh), ชื่อวิชาภาษาอังกฤษ (courseTitleEn), จำนวนหน่วยกิต (credits), หลักสูตรและประเภทของรายวิชา (curriculumAndType), อาจารย์ผู้รับผิดชอบรายวิชา (responsibleInstructors), อาจารย์ผู้สอน (lecturers), ภาคการศึกษา/ชั้นปีที่เรียน (semesterAndYear), รายวิชาที่ต้องเรียนมาก่อน (prerequisites), รายวิชาที่ต้องเรียนพร้อมกัน (corequisites), สถานที่เรียน (location), วันที่จัดทำหรือปรับปรุงล่าสุด (lastUpdatedDate)
3. **หมวดที่ 2 จุดมุ่งหมายและวัตถุประสงค์ (aimsAndObjectives)**:
   - จุดมุ่งหมายของรายวิชา (courseAims) แยกเป็นรายการครบทุกข้อ
   - วัตถุประสงค์ในการพัฒนา/ปรับปรุงรายวิชา (developmentObjectives)
   - คำอธิบายรายวิชาภาษาไทย (courseDescriptionTh) และภาษาอังกฤษ (courseDescriptionEn) — **สำคัญ: ตรวจสอบทั้งในหมวดที่ 2 และในข้อ 3.1 ของหมวดที่ 3** (แบบฟอร์ม มคอ.3 มาตรฐานมักวางคำอธิบายรายวิชาไว้ในข้อ 3.1 ของหมวดที่ 3)
   - ผลลัพธ์การเรียนรู้ที่คาดหวังของรายวิชา (clos: code, description, ploMapping, domainOrLevel) — ดึงทุก CLO/ELO ที่ปรากฏในหมวดที่ 2 หรือตาราง Curriculum Mapping/หมวดที่ 4
4. **หมวดที่ 3 ลักษณะและการดำเนินการ (natureAndOperation)**:
   - ข้อ 3.2 จำนวนชั่วโมงที่ใช้ต่อภาคการศึกษา: บรรยาย (lectureHours), สอนเสริม (tutorialHours), การฝึกปฏิบัติ/งานภาคสนาม/การฝึกงาน (labOrFieldHours), การศึกษาด้วยตนเอง (selfStudyHours), สรุปรวมชั่วโมง/หมายเหตุ (totalHoursText)
   - ข้อ 3.3 จำนวนชั่วโมงต่อสัปดาห์ที่อาจารย์ให้คำปรึกษาและแนะนำทางวิชาการแก่นักศึกษาเป็นรายบุคคล (consultationHoursPerWeek)
5. **หมวดที่ 4 การพัฒนาผลการเรียนรู้ของนักศึกษา (learningOutcomesDevelopment.domains)**:
   - ดึงครบ **ทุกด้าน** ที่ปรากฏในหมวดที่ 4 (เช่น 1. ด้านคุณธรรม จริยธรรม, 2. ด้านความรู้, 3. ด้านทักษะทางปัญญา, 4. ด้านทักษะความสัมพันธ์ระหว่างบุคคลและความรับผิดชอบ, 5. ด้านทักษะการวิเคราะห์เชิงตัวเลข การสื่อสาร และการใช้เทคโนโลยีสารสนเทศ และด้านที่ 6 ทักษะพิสัย หรือด้านตามระบบ OBE หากมี)
   - ในแต่ละด้าน ต้องแยก 3 รายการให้ครบถ้วนตามต้นฉบับ: **ผลการเรียนรู้ (outcomes)**, **วิธีการสอน (teachingMethods)**, และ **วิธีการประเมินผล (assessmentMethods)**

หากช่องใดไม่มีข้อมูลในเอกสารจริงๆ ให้ใส่ "" หรือ [] ห้ามแต่งเติมข้อมูลขึ้นเอง`;

    const promptSections5to7 = `คุณคือผู้เชี่ยวชาญด้านหลักสูตรอุดมศึกษาไทยและมาตรฐานคุณวุฒิระดับอุดมศึกษา (มคอ.3 / มคอ.4 / มคอ.5)
ภารกิจรอบที่ 2: สกัดข้อมูลจากไฟล์เอกสาร มคอ. ที่แนบมาเฉพาะ **หมวดที่ 5, หมวดที่ 6, หมวดที่ 7 และข้อมูลเพิ่มเติม** ให้ครบถ้วนทุกตาราง ทุกสัปดาห์ และทุกข้อย่อย ห้ามข้ามและห้ามสรุปย่อ

รายละเอียดที่ต้องดึงให้ครบทุกหมวด:
1. **หมวดที่ 5 แผนการสอนและการประเมินผล (teachingAndAssessmentPlan)**:
   - **5.1 แผนการสอนรายสัปดาห์ (weeklyPlan)** — ต้องแยกเป็น 1 ออบเจ็กต์ต่อ 1 สัปดาห์เสมอ:
     * ดึงทุกสัปดาห์ในตารางแผนการสอน (เช่น "สัปดาห์ที่ 1", "สัปดาห์ที่ 2", ..., "สัปดาห์ที่ 15")
     * หากในต้นฉบับรวมหลายสัปดาห์ไว้ในแถวเดียว (เช่น "1-2" หรือ "สัปดาห์ที่ 3-4") ให้แตกเป็นแถวเดี่ยวทีละสัปดาห์พร้อมแบ่งหัวข้อและชั่วโมงให้ชัดเจน
     * ช่อง week ใส่เฉพาะชื่อสัปดาห์สั้นๆ เช่น "สัปดาห์ที่ 1" ห้ามใส่หัวข้อลงในช่อง week
     * ช่อง learningOutcomes ดึงเฉพาะ LO/CLO ประจำสัปดาห์ที่ระบุไว้จริงในตารางแผนการสอนหรือในเอกสารสำหรับสัปดาห์นั้นๆ หากสัปดาห์ใดไม่มีการระบุ LO/CLO ประจำสัปดาห์ไว้ในเอกสาร ให้ใส่ [] ห้ามเดาหรือแต่งเติมขึ้นเองในขั้นตอนนี้ (ระบบจะมีขั้นตอนตรวจสอบซ้ำและสร้าง CLO ด้วย Bloom's Taxonomy แยกต่างหาก)
   - **5.2 แผนการประเมินผลการเรียนรู้ (assessmentPlan)**:
     * ดึงครบทุกแถวในตารางแผนการประเมินผล: ผลการเรียนรู้ที่วัด (learningOutcome), วิธีการประเมิน (assessmentMethod), สัปดาห์ที่ประเมิน (assessmentWeek), ตัวเลขร้อยละ (percentage เช่น 20) และข้อความร้อยละ (percentageText เช่น "20%")
   - **เกณฑ์การประเมินผล/การตัดเกรด (gradingCriteria)**: ดึงข้อความเกณฑ์การประเมินหรือช่วงคะแนนตัดเกรดหากมีในหมวดที่ 5
2. **หมวดที่ 6 ทรัพยากรประกอบการเรียนการสอน (learningResources)**:
   - 6.1 ตำราและเอกสารหลัก (requiredTextbooks) — ดึงทุกรายการ
   - 6.2 เอกสารและข้อมูลสำคัญ (importantDocuments) — ดึงทุกรายการ
   - 6.3 เอกสารและข้อมูลแนะนำ (recommendedResources) — ดึงทุกรายการ (รวมเว็บไซต์/แหล่งเรียนรู้)
3. **หมวดที่ 7 การประเมินและปรับปรุงการดำเนินการของรายวิชา (evaluationAndImprovement)**:
   - 7.1 กลยุทธ์การประเมินประสิทธิผลของรายวิชาโดยนักศึกษา (studentEvaluationStrategies)
   - 7.2 กลยุทธ์การประเมินการสอน (teachingEvaluationStrategies)
   - 7.3 การปรับปรุงการสอน (teachingImprovement)
   - 7.4 การทวนสอบมาตรฐานผลสัมฤทธิ์ของนักศึกษาในรายวิชา (achievementVerification)
   - 7.5 การดำเนินการทบทวนและการวางแผนปรับปรุงประสิทธิผลของรายวิชา (reviewAndPlanning)
   *(ดึงครบทั้ง 5 ข้อย่อย แยกเป็นข้อๆ ครบตามเอกสารต้นฉบับ)*
4. **ข้อมูลเพิ่มเติม (additionalSections)** และ **สรุปการสกัด (extractionSummary)**:
   - หากมีภาคผนวก ตาราง Curriculum Mapping หรือข้อมูลนอกหมวด 1–7 ให้นำใส่ additionalSections
   - extractionSummary สรุปสั้นๆ ว่าสกัดข้อมูลหมวดที่ 1–7 ใดบ้าง

หากช่องใดไม่มีข้อมูลในเอกสารจริงๆ ให้ใส่ "" หรือ [] ห้ามแต่งเติมข้อมูลขึ้นเอง`;

    onStage?.('ขั้นตอน 1/2: กำลังสกัดข้อมูล มคอ. หมวดที่ 1–4 (ข้อมูลทั่วไป จุดมุ่งหมาย ลักษณะดำเนินการ ผลการเรียนรู้)...');
    const part1to4 = await generateJsonWithFallback<Record<string, unknown>>(
      ai,
      parts,
      promptSections1to4,
      tqfSections1to4Schema,
      (msg) => onStage?.(`หมวดที่ 1–4: ${msg}`),
      TQF_SYSTEM_INSTRUCTION
    );

    onStage?.('ขั้นตอน 2/2: กำลังสกัดข้อมูล มคอ. หมวดที่ 5–7 (แผนการสอน แผนประเมินผล ทรัพยากร การปรับปรุง)...');
    const part5to7 = await generateJsonWithFallback<Record<string, unknown>>(
      ai,
      parts,
      promptSections5to7,
      tqfSections5to7Schema,
      (msg) => onStage?.(`หมวดที่ 5–7: ${msg}`),
      TQF_SYSTEM_INSTRUCTION
    );

    const normalized = normalizeTqfData({
      ...part1to4,
      ...part5to7,
    });

    // Recovery Pass 1: Weekly Plan (Section 5.1) if empty or malformed
    const wp = normalized.teachingAndAssessmentPlan.weeklyPlan;
    const isWeeklyPlanBroken =
      wp.length === 0 ||
      wp.every((w) => !w.topic.trim()) ||
      wp.some((w) => w.week.trim().length > 35);

    if (isWeeklyPlanBroken) {
      onStage?.('กำลังวิเคราะห์แยกแผนการสอนรายสัปดาห์ (หมวด 5.1) และ LO เพิ่มเติม...');
      const closText = normalized.aimsAndObjectives.clos
        .map((c) => `${c.code}: ${c.description}`)
        .join('\n');
      const weeklyPrompt = `จากเอกสาร มคอ. ที่แนบมาและข้อมูลที่สกัดได้เบื้องต้น:
รหัสวิชา/ชื่อวิชา: ${normalized.generalInfo.courseCode} ${normalized.generalInfo.courseTitleTh}
คำอธิบายรายวิชา: ${normalized.aimsAndObjectives.courseDescriptionTh || normalized.aimsAndObjectives.courseDescriptionEn}
CLOs:\n${closText || 'ไม่ระบุ'}

ภารกิจเฉพาะส่วน: สกัดตารางแผนการสอน หมวดที่ 5.1 **แยกรายสัปดาห์ (1 ออบเจ็กต์ต่อ 1 สัปดาห์)** ให้ครบทุกสัปดาห์ที่ปรากฏในเอกสาร:
- ช่อง week ต้องสั้นและเป็นสัปดาห์เดี่ยวเท่านั้น เช่น "สัปดาห์ที่ 1", "สัปดาห์ที่ 2", ... (ห้ามรวมช่วงเช่น "1-2" และห้ามใส่หัวข้อลงในช่อง week)
- ช่อง topic ให้ใส่หัวข้อการสอนประจำสัปดาห์นั้น
- ช่อง hours ให้ใส่ตัวเลขชั่วโมงต่อสัปดาห์ เช่น "3"
- ช่อง learningOutcomes ดึงเฉพาะ LO/CLO ประจำสัปดาห์ที่ปรากฏจริงในเอกสาร (หากไม่พบในเอกสารจริงให้ใส่ [] เพื่อให้ระบบตรวจสอบซ้ำและสร้างตาม Bloom's Taxonomy)
- ช่อง activitiesAndMedia และ instructor ให้แยกใส่ในช่องของตนเองให้ครบถ้วน`;

      try {
        const weeklyFallback = await generateJsonWithFallback<{
          weeklyPlan?: TqfExtractedData['teachingAndAssessmentPlan']['weeklyPlan'];
        }>(ai, parts, weeklyPrompt, tqfWeeklyOnlySchema, onStage, TQF_SYSTEM_INSTRUCTION);
        if (
          Array.isArray(weeklyFallback?.weeklyPlan) &&
          weeklyFallback.weeklyPlan.length > 0 &&
          weeklyFallback.weeklyPlan.some((w) => w.topic && w.topic.trim() !== '')
        ) {
          const withWeekly = normalizeTqfData({
            ...normalized,
            teachingAndAssessmentPlan: {
              ...normalized.teachingAndAssessmentPlan,
              weeklyPlan: weeklyFallback.weeklyPlan,
            },
          });
          normalized.teachingAndAssessmentPlan.weeklyPlan = withWeekly.teachingAndAssessmentPlan.weeklyPlan;
        }
      } catch {
        // Keep normalized result even if optional weekly fallback pass fails
      }
    }

    // Recovery Pass 2: Check if Section 4, Section 5.2, Section 6, or Section 7 came back completely empty
    const missingSec4 = normalized.learningOutcomesDevelopment.domains.length === 0;
    const missingSec52 = normalized.teachingAndAssessmentPlan.assessmentPlan.length === 0;
    const missingSec6 =
      normalized.learningResources.requiredTextbooks.length === 0 &&
      normalized.learningResources.importantDocuments.length === 0 &&
      normalized.learningResources.recommendedResources.length === 0;
    const missingSec7 =
      normalized.evaluationAndImprovement.studentEvaluationStrategies.length === 0 &&
      normalized.evaluationAndImprovement.teachingEvaluationStrategies.length === 0 &&
      normalized.evaluationAndImprovement.teachingImprovement.length === 0 &&
      normalized.evaluationAndImprovement.achievementVerification.length === 0 &&
      normalized.evaluationAndImprovement.reviewAndPlanning.length === 0;

    if (missingSec4 || missingSec52 || missingSec6 || missingSec7) {
      const missingLabels = [
        missingSec4 ? 'หมวดที่ 4 การพัฒนาผลการเรียนรู้ของนักศึกษา (ทุกด้าน: ผลการเรียนรู้ วิธีสอน วิธีประเมิน)' : '',
        missingSec52 ? 'หมวดที่ 5.2 แผนการประเมินผลการเรียนรู้และเกณฑ์ตัดเกรด' : '',
        missingSec6 ? 'หมวดที่ 6 ทรัพยากรประกอบการเรียนการสอน (6.1, 6.2, 6.3)' : '',
        missingSec7 ? 'หมวดที่ 7 การประเมินและปรับปรุงการดำเนินการของรายวิชา (7.1–7.5)' : '',
      ].filter(Boolean);

      onStage?.(`กำลังตรวจเก็บข้อมูลเพิ่มเติมในหมวดที่ยังไม่ครบ (${missingLabels.length} หมวด)...`);
      const recoveryPrompt = `กรุณาตรวจสอบเอกสาร มคอ. ที่แนบมาอีกครั้งอย่างละเอียดตั้งแต่ต้นจนจบหน้าสุดท้าย และดึงข้อมูลที่ยังขาดหายในหมวดต่อไปนี้ให้ครบถ้วนตามต้นฉบับ:
${missingLabels.map((l, idx) => `${idx + 1}. ${l}`).join('\n')}

ข้อกำหนด:
- อ่านทุกหน้าและทุกตารางของเอกสาร มคอ. โดยเฉพาะครึ่งหลังของเอกสาร
- ดึงข้อความจริงจากเอกสารแยกตามโครงสร้าง JSON ให้ครบทุกฟิลด์ (หากหมวดใดไม่มีในเอกสารจริงๆ จึงใส่ [])`;

      try {
        const recovered = await generateJsonWithFallback<{
          learningOutcomesDevelopment?: TqfExtractedData['learningOutcomesDevelopment'];
          assessmentPlan?: TqfExtractedData['teachingAndAssessmentPlan']['assessmentPlan'];
          gradingCriteria?: string;
          learningResources?: TqfExtractedData['learningResources'];
          evaluationAndImprovement?: TqfExtractedData['evaluationAndImprovement'];
        }>(ai, parts, recoveryPrompt, tqfMissingSectionsRecoverySchema, onStage, TQF_SYSTEM_INSTRUCTION);

        const recNorm = normalizeTqfData({
          learningOutcomesDevelopment: recovered?.learningOutcomesDevelopment,
          teachingAndAssessmentPlan: {
            assessmentPlan: recovered?.assessmentPlan,
            gradingCriteria: recovered?.gradingCriteria,
          },
          learningResources: recovered?.learningResources,
          evaluationAndImprovement: recovered?.evaluationAndImprovement,
        });

        if (missingSec4 && recNorm.learningOutcomesDevelopment.domains.length > 0) {
          normalized.learningOutcomesDevelopment = recNorm.learningOutcomesDevelopment;
        }
        if (missingSec52 && recNorm.teachingAndAssessmentPlan.assessmentPlan.length > 0) {
          normalized.teachingAndAssessmentPlan.assessmentPlan = recNorm.teachingAndAssessmentPlan.assessmentPlan;
        }
        if (!normalized.teachingAndAssessmentPlan.gradingCriteria && recNorm.teachingAndAssessmentPlan.gradingCriteria) {
          normalized.teachingAndAssessmentPlan.gradingCriteria = recNorm.teachingAndAssessmentPlan.gradingCriteria;
        }
        if (
          missingSec6 &&
          (recNorm.learningResources.requiredTextbooks.length > 0 ||
            recNorm.learningResources.importantDocuments.length > 0 ||
            recNorm.learningResources.recommendedResources.length > 0)
        ) {
          normalized.learningResources = recNorm.learningResources;
        }
        if (
          missingSec7 &&
          (recNorm.evaluationAndImprovement.studentEvaluationStrategies.length > 0 ||
            recNorm.evaluationAndImprovement.teachingEvaluationStrategies.length > 0 ||
            recNorm.evaluationAndImprovement.teachingImprovement.length > 0 ||
            recNorm.evaluationAndImprovement.achievementVerification.length > 0 ||
            recNorm.evaluationAndImprovement.reviewAndPlanning.length > 0)
        ) {
          normalized.evaluationAndImprovement = recNorm.evaluationAndImprovement;
        }
      } catch {
        // Keep previously extracted sections if recovery pass fails
      }
    }

    normalized.teachingAndAssessmentPlan.weeklyPlan = expandWeeklyPlanRanges(
      normalized.teachingAndAssessmentPlan.weeklyPlan
    );

    // Stage 1 Guarantee: If any week is missing "LO ประจำสัปดาห์", re-check the มคอ.3 document first;
    // if still not found, automatically generate Weekly CLOs using Bloom's Taxonomy.
    await ensureWeeklyLearningOutcomesInternal(ai, normalized, parts, onStage);

    return normalized;
  } catch (err) {
    const parsed = parseGeminiError(err);
    const error = new Error(parsed.message) as Error & { statusCode?: number };
    error.statusCode = parsed.status;
    throw error;
  } finally {
    if (uploadedFileName) {
      await ai.files.delete({ name: uploadedFileName }).catch(() => undefined);
    }
  }
}

const SYLLABUS_SYSTEM_INSTRUCTION =
  'ตอบเป็น JSON ที่ถูกต้องตาม schema เท่านั้น ใส่เฉพาะข้อมูลจริงจากเอกสารลงในแต่ละฟิลด์ ห้ามเขียนคำอธิบายความคิดเห็น การวิเคราะห์ขั้นตอนการทำงาน หรือหมายเหตุภายในใจของโมเดลลงในค่า JSON โดยเด็ดขาด';

const syllabusRelationsRecoverySchema = {
  type: Type.OBJECT,
  properties: {
    instructors: syllabusResponseSchema.properties.instructors,
    learningOutcomes: syllabusResponseSchema.properties.learningOutcomes,
    weeklySchedule: syllabusResponseSchema.properties.weeklySchedule,
    gradingComponents: syllabusResponseSchema.properties.gradingAndEvaluation.properties.components,
    relationshipMappings: syllabusResponseSchema.properties.relationshipMappings,
  },
};

function expandSyllabusWeeklyRanges(
  schedule: SyllabusExtractedData['weeklySchedule']
): SyllabusExtractedData['weeklySchedule'] {
  const expanded: SyllabusExtractedData['weeklySchedule'] = [];

  for (const row of schedule) {
    const normalizedLabel = normalizeThaiDigits(row.week || '').trim();

    const rangeMatch = normalizedLabel.match(
      /^(?:สัปดาห์(?:ที่)?|ครั้งที่|week(?:s)?|wk)?\s*(\d{1,2})\s*(?:-|–|—|ถึง|to)\s*(\d{1,2})(?:\s*\([^)]*\))?$/i
    );
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start >= 1 && end > start && end - start <= 15) {
        for (let w = start; w <= end; w++) {
          expanded.push({
            ...row,
            week: `สัปดาห์ที่ ${w}`,
            subtopics: [...(row.subtopics || [])],
            learningOutcomes: [...(row.learningOutcomes || [])],
          });
        }
        continue;
      }
    }

    const bareNumMatch = normalizedLabel.match(/^(?:สัปดาห์(?:ที่)?\s*)?(\d{1,2})$/i);
    expanded.push({
      ...row,
      week: bareNumMatch ? `สัปดาห์ที่ ${Number(bareNumMatch[1])}` : row.week || `สัปดาห์ที่ ${expanded.length + 1}`,
      subtopics: [...(row.subtopics || [])],
      learningOutcomes: [...(row.learningOutcomes || [])],
    });
  }

  return expanded;
}

function synthesizeSyllabusRelationships(data: SyllabusExtractedData): SyllabusExtractedData {
  // Backfill learningOutcomes.relatedWeeks and assessmentMethods if missing
  const enrichedOutcomes = data.learningOutcomes.map((lo) => {
    const codeLower = lo.code.trim().toLowerCase();
    const matchedWeeks =
      lo.relatedWeeks && lo.relatedWeeks.length > 0
        ? lo.relatedWeeks
        : data.weeklySchedule
            .filter((w) =>
              (w.learningOutcomes || []).some(
                (wLo) => wLo.toLowerCase().includes(codeLower) && codeLower !== ''
              )
            )
            .map((w) => w.week);

    const matchedAssessments =
      lo.assessmentMethods && lo.assessmentMethods.length > 0
        ? lo.assessmentMethods
        : data.gradingAndEvaluation.components
            .filter((c) =>
              (c.alignedClos || []).some(
                (cLo) => cLo.toLowerCase().includes(codeLower) && codeLower !== ''
              )
            )
            .map((c) => `${c.item}${c.percentageText ? ` (${c.percentageText})` : ''}`);

    const matchedTeaching =
      lo.teachingMethods && lo.teachingMethods.length > 0
        ? lo.teachingMethods
        : data.weeklySchedule
            .filter((w) =>
              (w.learningOutcomes || []).some(
                (wLo) => wLo.toLowerCase().includes(codeLower) && codeLower !== ''
              )
            )
            .map((w) => w.activitiesOrAssignments)
            .filter(Boolean);

    return {
      ...lo,
      relatedWeeks: matchedWeeks,
      assessmentMethods: matchedAssessments,
      teachingMethods: Array.from(new Set(matchedTeaching)),
    };
  });

  let relationshipMappings = data.relationshipMappings || [];
  if (relationshipMappings.length === 0 && enrichedOutcomes.length > 0) {
    relationshipMappings = enrichedOutcomes.map((lo) => {
      const codeLower = lo.code.trim().toLowerCase();
      const matchedComponents = data.gradingAndEvaluation.components.filter((c) =>
        (c.alignedClos || []).some((cLo) => cLo.toLowerCase().includes(codeLower) && codeLower !== '')
      );
      const totalPct = matchedComponents.reduce(
        (sum, c) => sum + (typeof c.percentage === 'number' && !Number.isNaN(c.percentage) ? c.percentage : 0),
        0
      );
      return {
        cloCode: lo.code || '-',
        ploCode: lo.ploMapping || '-',
        relatedWeeks: (lo.relatedWeeks || []).join(', ') || '-',
        teachingStrategies: (lo.teachingMethods || []).join('; ') || '-',
        assessmentItems: (lo.assessmentMethods || []).join(', ') || '-',
        weightPercentage: totalPct > 0 ? `${totalPct}%` : '-',
      };
    });
  }

  return {
    ...data,
    learningOutcomes: enrichedOutcomes,
    relationshipMappings,
  };
}

export async function extractSyllabusDocument(
  fileBuffer: Buffer,
  mimeType: string,
  fileName: string,
  onStage?: (stage: string) => void,
  tqfWeeklyPlan?: TqfWeeklyPlanItem[]
): Promise<SyllabusExtractedData> {
  const ai = getAiClient();
  onStage?.('กำลังเตรียมไฟล์เอกสารคอร์สซิลลาบัส...');
  const { parts, uploadedFileName } = await buildDocumentParts(fileBuffer, mimeType, fileName, ai);

  const tqfWeeklyReferenceText =
    tqfWeeklyPlan && tqfWeeklyPlan.length > 0
      ? `\n\nข้อมูลอ้างอิง "LO ประจำสัปดาห์" จากขั้นตอนที่ 1 (เอกสาร มคอ. ที่ผู้ใช้ตรวจทานแล้ว):\n${tqfWeeklyPlan
          .map((w) => {
            const los = (w.learningOutcomes || []).filter(Boolean).join('; ');
            return `- ${w.week} (${w.topic || '-'}) => LO ประจำสัปดาห์: ${los || 'ไม่ระบุ'}`;
          })
          .join('\n')}\n**สำคัญ**: ในช่อง weeklySchedule[].learningOutcomes ของแต่ละสัปดาห์ ให้ระบุผลลัพธ์การเรียนรู้ให้สอดคล้องตรงกับ "LO ประจำสัปดาห์" ตามเอกสาร มคอ. ด้านบนเป็นหลัก`
      : '';

  try {
    const prompt = `คุณคือผู้เชี่ยวชาญด้านการวิเคราะห์เอกสารประมวลรายวิชา (Course Syllabus) และความสัมพันธ์เชิงโครงสร้าง (Constructive Alignment)
ภารกิจ: ดึงข้อมูลทั้งหมดและความสัมพันธ์ขององค์ประกอบในคอร์สซิลลาบัสที่แนบมาให้ครบถ้วน ชัดเจน ตรงตามเอกสารต้นฉบับ${tqfWeeklyReferenceText}

ข้อกำหนดสำคัญในการสกัดข้อมูลและความสัมพันธ์:
1. อ่านเอกสารทุกหน้า (หรือทุกส่วน) อย่างละเอียดทั้งภาษาไทยและภาษาอังกฤษ
2. ดึงข้อมูลทั่วไปของรายวิชาและข้อมูลอาจารย์ผู้สอนทุกคนโดยแยกให้ตรงช่อง (name, role สั้นๆ, email, phoneOrContact, officeLocation, officeHours)
3. ดึงผลลัพธ์การเรียนรู้ (learningOutcomes / CLOs) พร้อมความสัมพันธ์กับ PLO (ploMapping), วิธีการสอน (teachingMethods), วิธีประเมิน (assessmentMethods) และสัปดาห์ที่สอน (relatedWeeks)
4. ดึงตารางแผนการสอนรายสัปดาห์ (weeklySchedule) แยก 1 รายการต่อ 1 สัปดาห์ให้ครบทุกคอลัมน์ (week สั้นๆ เช่น "สัปดาห์ที่ 1", dateRange, topics คือหัวข้อหลัก, subtopics คืออาร์เรย์หัวข้อย่อยประจำสัปดาห์ที่แจกแจงจากรายละเอียดเนื้อหาในเอกสาร เช่น ["1.1 ...", "1.2 ..."], activitiesOrAssignments, readings, instructor) และระบุ learningOutcomes ให้สอดคล้องกับ "LO ประจำสัปดาห์" ของขั้นตอนที่ 1 (มคอ.)
5. ดึงเกณฑ์การวัดและประเมินผล (gradingAndEvaluation.components) ครบทุกรายการ พร้อม percentage (ตัวเลข), percentageText, dueDateOrWeek และ alignedClos (รหัส CLO/LO ที่ประเมินในรายการนั้น) รวมถึงเกณฑ์เกรด (gradeScale)
6. สร้างตาราง relationshipMappings สรุปความสัมพันธ์เชื่อมโยงแต่ละ CLO กับ PLO, สัปดาห์ที่สอน, กิจกรรมการสอน, รายการประเมินผล และน้ำหนักคะแนนรวม
7. ดึงนโยบายรายวิชา ตำรา สื่อการสอน และหัวข้อเพิ่มเติม (additionalSections) ให้ครบถ้วน
8. ห้ามเขียนข้อความวิเคราะห์ความคิดเห็นของโมเดลลงในฟิลด์ข้อมูลเด็ดขาด ช่องใดไม่มีในเอกสารให้ใส่ "" หรือ []`;

    const rawParsed = await generateJsonWithFallback<unknown>(
      ai,
      parts,
      prompt,
      syllabusResponseSchema,
      onStage,
      SYLLABUS_SYSTEM_INSTRUCTION
    );
    let normalized = normalizeSyllabusData(rawParsed);

    const hasBrokenInstructor = normalized.instructors.some(
      (inst) => inst.role.length > 60 || (inst.name && !inst.email && !inst.officeHours && !inst.officeLocation)
    );
    const hasBrokenSchedule =
      normalized.weeklySchedule.length === 0 ||
      normalized.weeklySchedule.some((w) => w.week.length > 35 || !w.topics.trim());
    const missingSubtopics =
      normalized.weeklySchedule.length > 0 &&
      normalized.weeklySchedule.every((w) => (w.subtopics?.length ?? 0) === 0);
    const missingGrading = normalized.gradingAndEvaluation.components.length === 0;
    const missingRelations =
      (normalized.relationshipMappings?.length ?? 0) === 0 ||
      normalized.weeklySchedule.every((w) => (w.learningOutcomes?.length ?? 0) === 0) ||
      normalized.gradingAndEvaluation.components.every((c) => (c.alignedClos?.length ?? 0) === 0);

    if (hasBrokenInstructor || hasBrokenSchedule || missingSubtopics || missingGrading || missingRelations) {
      onStage?.('กำลังสกัดตารางรายสัปดาห์ หัวข้อย่อย เกณฑ์คะแนน และความสัมพันธ์ (CLO–PLO–สัปดาห์–ประเมินผล) เพิ่มเติม...');
      const recoveryPrompt = `จากเอกสารคอร์สซิลลาบัสที่แนบมา จงสกัดข้อมูลโครงสร้างและความสัมพันธ์ต่อไปนี้ให้ครบถ้วนและแยกคอลัมน์ให้ถูกต้อง:${tqfWeeklyReferenceText}
1. instructors: แยก name, role (สั้นๆ เช่น อาจารย์ผู้สอน), email, phoneOrContact, officeLocation, officeHours ให้ตรงช่อง
2. learningOutcomes: ระบุ code, description, ploMapping (ความเชื่อมโยง PLO), teachingMethods, assessmentMethods, relatedWeeks
3. weeklySchedule: แยกเป็นรายสัปดาห์ (1 ออบเจ็กต์ต่อ 1 สัปดาห์ หากต้นฉบับรวมช่วงเช่น Week 1-2 ให้แตกเป็น "สัปดาห์ที่ 1" และ "สัปดาห์ที่ 2") โดยแยก week, dateRange, topics (หัวข้อหลัก), subtopics (รายการหัวข้อย่อยประจำสัปดาห์ที่เป็นอาร์เรย์สตริง), activitiesOrAssignments, readings, instructor และ learningOutcomes (ระบุให้สอดคล้องตรงกับ "LO ประจำสัปดาห์" จาก มคอ. ขั้นตอนที่ 1) ให้ครบทุกช่อง
4. gradingComponents: ดึงรายการวัดผลและคะแนนทั้งหมด (item, description, percentage, percentageText, dueDateOrWeek) พร้อม alignedClos (รหัส CLO/LO ที่วัด)
5. relationshipMappings: สรุปความสัมพันธ์แต่ละ CLO กับ PLO, สัปดาห์ที่สอน, กลยุทธ์การสอน, รายการประเมินผล และน้ำหนักคะแนน`;

      try {
        const recovery = await generateJsonWithFallback<{
          instructors?: SyllabusExtractedData['instructors'];
          learningOutcomes?: SyllabusExtractedData['learningOutcomes'];
          weeklySchedule?: SyllabusExtractedData['weeklySchedule'];
          gradingComponents?: SyllabusExtractedData['gradingAndEvaluation']['components'];
          relationshipMappings?: SyllabusExtractedData['relationshipMappings'];
        }>(ai, parts, recoveryPrompt, syllabusRelationsRecoverySchema, onStage, SYLLABUS_SYSTEM_INSTRUCTION);

        const recNorm = normalizeSyllabusData({
          instructors: recovery.instructors,
          learningOutcomes: recovery.learningOutcomes,
          weeklySchedule: recovery.weeklySchedule,
          gradingAndEvaluation: { components: recovery.gradingComponents },
          relationshipMappings: recovery.relationshipMappings,
        });

        if (
          recNorm.instructors.length > 0 &&
          (hasBrokenInstructor || normalized.instructors.length === 0) &&
          recNorm.instructors.every((inst) => inst.role.length <= 80)
        ) {
          normalized.instructors = recNorm.instructors;
        }
        if (recNorm.learningOutcomes.length > 0) {
          normalized.learningOutcomes = recNorm.learningOutcomes;
        }
        if (
          recNorm.weeklySchedule.length > 0 &&
          recNorm.weeklySchedule.some((w) => w.topics.trim() !== '')
        ) {
          normalized.weeklySchedule = recNorm.weeklySchedule;
        }
        if (recNorm.gradingAndEvaluation.components.length > 0) {
          normalized.gradingAndEvaluation.components = recNorm.gradingAndEvaluation.components;
        }
        if ((recNorm.relationshipMappings?.length ?? 0) > 0) {
          normalized.relationshipMappings = recNorm.relationshipMappings;
        }
      } catch {
        // Proceed with Pass 1 normalized result + synthesis
      }
    }

    normalized.weeklySchedule = expandSyllabusWeeklyRanges(normalized.weeklySchedule);
    normalized = alignSyllabusWithTqfWeeklyLo(normalized, tqfWeeklyPlan);
    normalized = synthesizeSyllabusRelationships(normalized);
    return normalized;
  } catch (err) {
    const parsed = parseGeminiError(err);
    const error = new Error(parsed.message) as Error & { statusCode?: number };
    error.statusCode = parsed.status;
    throw error;
  } finally {
    if (uploadedFileName) {
      await ai.files.delete({ name: uploadedFileName }).catch(() => undefined);
    }
  }
}
