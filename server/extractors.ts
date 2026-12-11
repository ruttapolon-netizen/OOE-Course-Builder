import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type {
  SyllabusExtractedData,
  SyllabusSubtopicEntry,
  SyllabusWeekCloLoSloReport,
  SyllabusWeeklyAssessmentDetail,
  SyllabusWeeklyLoDetail,
  TqfAssessmentItem,
  TqfCloItem,
  TqfExtractedData,
  TqfWeeklyPlanItem,
} from '../src/types/document.ts';
import { alignSyllabusWithTqfWeeklyLo } from '../src/utils/alignWeeklyLo.ts';
import { normalizeSyllabusData, normalizeTqfData } from '../src/utils/normalizeData.ts';
import { generateWithResilientFallback, getGeminiClient } from './geminiClient.ts';

async function generateJsonWithFallback<T>(
  ai: GoogleGenAI,
  parts: Array<Record<string, unknown>>,
  prompt: string,
  responseSchema: Record<string, unknown>,
  onStage?: (stage: string) => void,
  systemInstruction?: string
): Promise<T> {
  return generateWithResilientFallback<T>({
    ai,
    contents: {
      parts: [...parts, { text: prompt }],
    },
    baseConfig: {
      ...(systemInstruction ? { systemInstruction } : {}),
      responseMimeType: 'application/json',
      responseSchema,
    },
    stageLabel: 'กำลังวิเคราะห์และสกัดข้อมูลจากเอกสาร...',
    onStage,
    logTag: 'extractors',
    parseResponse: (response) => parseModelJson<T>(response.text),
  });
}

function parseModelJson<T>(rawText: string | undefined): T {
  let cleaned = (rawText ?? '').trim();
  if (!cleaned) {
    throw new Error('โมเดลไม่ได้ส่งคืนข้อมูล JSON');
  }
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch (err) {
    const objStart = cleaned.indexOf('{');
    const objEnd = cleaned.lastIndexOf('}');
    if (objStart >= 0 && objEnd > objStart) {
      try {
        return JSON.parse(cleaned.slice(objStart, objEnd + 1)) as T;
      } catch {
        // Fall through to array / original error
      }
    }
    const arrStart = cleaned.indexOf('[');
    const arrEnd = cleaned.lastIndexOf(']');
    if (arrStart >= 0 && arrEnd > arrStart) {
      try {
        return JSON.parse(cleaned.slice(arrStart, arrEnd + 1)) as T;
      } catch {
        // Fall through
      }
    }
    throw err;
  }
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

const tqfReanalyzeSection51Schema = {
  type: Type.OBJECT,
  required: ['items', 'summaryNote'],
  properties: {
    summaryNote: {
      type: Type.STRING,
      description: 'สรุปสั้นๆ 1-2 ประโยคเกี่ยวกับการปรับปรุงหมวดที่ 5.1 ให้สอดคล้องกับ CLOs ที่เพิ่มหรือแก้ไขใหม่',
    },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['weekIndex', 'bloomLevel', 'learningOutcomes', 'activitiesAndMedia'],
        properties: {
          weekIndex: {
            type: Type.INTEGER,
            description: 'ลำดับ index ของสัปดาห์ (เริ่มจาก 0) ตามรายการหมวดที่ 5.1 ที่ส่งไป',
          },
          bloomLevel: {
            type: Type.STRING,
            description:
              'ระดับหลักของ Revised Bloom Taxonomy ที่เหมาะสมกับสัปดาห์นี้ เช่น "Remember (จำ)", "Understand (เข้าใจ)", "Apply (ประยุกต์ใช้)", "Analyze (วิเคราะห์)", "Evaluate (ประเมินค่า)", หรือ "Create (สร้างสรรค์)"',
          },
          learningOutcomes: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              'รายการผลลัพธ์การเรียนรู้ประจำสัปดาห์ (LO) ที่วิเคราะห์และปรับปรุงใหม่ให้สอดคล้องกับ CLOs ล่าสุดของรายวิชา (1-3 ข้อต่อสัปดาห์) โดยระบุรหัส CLO ที่เชื่อมโยงและคำกริยาเชิงพฤติกรรมที่วัดผลได้ตามหลัก Bloom Taxonomy',
          },
          activitiesAndMedia: {
            type: Type.STRING,
            description:
              'กิจกรรมการเรียนการสอนและสื่อที่สอดคล้องกับหัวข้อและ CLO/LO ที่ปรับปรุงใหม่ (คงสาระเดิมที่ดีอยู่แล้วและปรับเสริมเฉพาะส่วนที่ช่วยให้บรรลุ CLO ที่เพิ่ม/แก้ไข)',
          },
        },
      },
    },
  },
};

export async function reanalyzeTqfWeeklyPlanFromClos(
  tqfData: TqfExtractedData,
  options?: {
    onStage?: (stage: string) => void;
  }
): Promise<TqfExtractedData> {
  const ai = getAiClient();
  const normalized = normalizeTqfData(tqfData);
  const weeklyPlan = normalized.teachingAndAssessmentPlan.weeklyPlan;

  if (!Array.isArray(weeklyPlan) || weeklyPlan.length === 0) {
    const error = new Error('ไม่พบข้อมูลแผนการสอนรายสัปดาห์ในหมวดที่ 5.1 สำหรับวิเคราะห์ใหม่') as Error & {
      statusCode?: number;
    };
    error.statusCode = 400;
    throw error;
  }

  const clos = normalized.aimsAndObjectives.clos || [];
  const closText =
    clos.length > 0
      ? clos
          .map(
            (c, idx) =>
              `- ${c.code || `CLO ${idx + 1}`}: ${c.description || '(ไม่ระบุคำอธิบาย)'}${
                c.ploMapping ? ` | PLO: ${c.ploMapping}` : ''
              }${c.domainOrLevel ? ` | ด้าน/ระดับ: ${c.domainOrLevel}` : ''}`
          )
          .join('\n')
      : '(ยังไม่มีรายการ CLO ในหมวดที่ 2 ให้วิเคราะห์อิงจากคำอธิบายรายวิชา จุดมุ่งหมาย และหมวดที่ 4 ตามหลัก Bloom’s Taxonomy)';

  const domainsText = normalized.learningOutcomesDevelopment.domains
    .map((d) => `- ${d.domainName}: ${d.outcomes.join(' ; ')}`)
    .join('\n');

  const weeksText = weeklyPlan
    .map((w, idx) => {
      const existingLos = sanitizeWeeklyLoList(w.learningOutcomes).join(' ; ') || '(ยังไม่มี LO)';
      return `weekIndex=${idx} | ${w.week} | ชั่วโมง: ${w.hours || '-'} | หัวข้อ: ${
        w.topic || '(ไม่ระบุหัวข้อ)'
      } | LO เดิม: ${existingLos} | กิจกรรม/สื่อเดิม: ${w.activitiesAndMedia || '-'}`;
    })
    .join('\n');

  options?.onStage?.(
    `กำลังวิเคราะห์หมวดที่ 5.1 (${weeklyPlan.length} สัปดาห์) ใหม่ให้สอดคล้องกับ CLOs ล่าสุด (${clos.length} ข้อ)...`
  );

  const systemInstruction =
    'คุณคือผู้เชี่ยวชาญการออกแบบหลักสูตรอุดมศึกษาแบบ Outcome-Based Education (OBE) และ Constructive Alignment ของไทย ตอบเป็น JSON ที่ถูกต้องตาม schema เท่านั้น วิเคราะห์และปรับปรุงหมวดที่ 5.1 แผนการสอนรายสัปดาห์และผลลัพธ์การเรียนรู้ (LO) ให้สอดคล้องครบถ้วนกับรายการ CLOs ล่าสุดที่ผู้สอนเพิ่มหรือแก้ไข';

  const prompt = `ผู้สอนได้เพิ่มหรือแก้ไข "ผลลัพธ์การเรียนรู้ที่คาดหวังของรายวิชา (CLOs)" ในขั้นตอนที่ 1 (เอกสาร มคอ.3) กรุณาวิเคราะห์ข้อมูลใน **"หมวดที่ 5.1 แผนการสอนรายสัปดาห์และผลลัพธ์การเรียนรู้ (LO)"** ใหม่อีกครั้งทั้งตารางเพื่อให้สอดคล้องกับ CLOs ล่าสุดอย่างครบถ้วนและแม่นยำ

ข้อมูลรายวิชา มคอ.3:
- รหัสและชื่อรายวิชา: ${normalized.generalInfo.courseCode} ${normalized.generalInfo.courseTitleTh} (${normalized.generalInfo.courseTitleEn})
- หน่วยกิต: ${normalized.generalInfo.credits || '-'}
- คำอธิบายรายวิชา (ไทย): ${normalized.aimsAndObjectives.courseDescriptionTh || '-'}
- คำอธิบายรายวิชา (อังกฤษ): ${normalized.aimsAndObjectives.courseDescriptionEn || '-'}
- จุดมุ่งหมายรายวิชา: ${normalized.aimsAndObjectives.courseAims.join(' ; ') || '-'}

รายการ CLOs ล่าสุดของรายวิชา (ฉบับที่เพิ่ม/แก้ไขแล้ว — ยึดชุดนี้เป็นหลัก):
${closText}

หมวดที่ 4 การพัฒนาผลการเรียนรู้:
${domainsText || '-'}

ข้อมูลหมวดที่ 5.1 แผนการสอนรายสัปดาห์ปัจจุบัน (${weeklyPlan.length} สัปดาห์):
${weeksText}

ข้อกำหนดในการวิเคราะห์หมวดที่ 5.1 ใหม่:
1. วิเคราะห์ใหม่ครบทุกสัปดาห์ตั้งแต่ weekIndex=0 ถึง weekIndex=${weeklyPlan.length - 1} ห้ามข้ามสัปดาห์ใด
2. กำหนดและปรับปรุงรายการ \`learningOutcomes\` (LO ประจำสัปดาห์) ของแต่ละสัปดาห์จำนวน 1–3 ข้อ ให้เชื่อมโยงตรงกับ **CLOs ล่าสุด** ที่สอดคล้องกับหัวข้อการสอนของสัปดาห์นั้นอย่างชัดเจน
   - หากมี CLO ที่ถูกเพิ่มใหม่หรือแก้ไขเนื้อหา ต้องจัดสรรและสะท้อนลงในสัปดาห์ที่เกี่ยวข้องให้ครบ **100% ของ CLOs ทั้งหมด** (ห้ามมี CLO ใดหลุดจากการสอนในหมวดที่ 5.1)
   - หากมีรหัส CLO เดิมที่ถูกลบหรือเปลี่ยนความหมาย ให้ปรับ LO ประจำสัปดาห์ออก/แก้ไขให้ตรงตามรายการ CLOs ปัจจุบันเท่านั้น
   - เขียน LO ประจำสัปดาห์ด้วยคำกริยาเชิงพฤติกรรมที่วัดผลได้ตาม Revised Bloom's Taxonomy พร้อมระบุรหัส CLO ที่เชื่อมโยง เช่น "LO-W1 (เชื่อมโยง CLO1): อธิบายหลักการและองค์ประกอบของ... ได้อย่างถูกต้อง"
3. เลือก \`bloomLevel\` ที่เหมาะสมกับระดับพัฒนาการของแต่ละสัปดาห์ (Scaffolding ตั้งแต่ Remember/Understand ไปจนถึง Apply/Analyze/Evaluate/Create)
4. ตรวจสอบ \`activitiesAndMedia\` (กิจกรรมการเรียนการสอนและสื่อ) ของแต่ละสัปดาห์ ให้สอดคล้องกับ CLO/LO ใหม่ (คงสาระกิจกรรมเดิมที่ดีอยู่แล้วไว้ และปรับเสริมให้รองรับการบรรลุ CLO ที่เพิ่มหรือแก้ไขอย่างเป็นรูปธรรม)
5. เขียน \`summaryNote\` สั้นๆ 1–2 ประโยค สรุปการปรับความสอดคล้องของหมวดที่ 5.1 กับ CLOs ล่าสุด`;

  try {
    const result = await generateJsonWithFallback<{
      summaryNote?: string;
      items?: Array<{
        weekIndex: number;
        bloomLevel?: string;
        learningOutcomes?: string[];
        activitiesAndMedia?: string;
      }>;
    }>(
      ai,
      [],
      prompt,
      tqfReanalyzeSection51Schema,
      (msg) => options?.onStage?.(`วิเคราะห์หมวดที่ 5.1 ใหม่ตาม CLOs: ${msg}`),
      systemInstruction
    );

    let updatedWeeks = 0;
    for (const item of result?.items || []) {
      const idx = item.weekIndex;
      if (typeof idx !== 'number' || idx < 0 || idx >= weeklyPlan.length) continue;
      const target = weeklyPlan[idx];
      const nextLos = sanitizeWeeklyLoList(item.learningOutcomes);
      if (nextLos.length > 0) {
        target.learningOutcomes = nextLos;
        target.learningOutcomeSource = 'clo_reanalyzed';
        if (item.bloomLevel?.trim()) {
          target.bloomTaxonomyLevel = item.bloomLevel.trim();
        }
        if (item.activitiesAndMedia?.trim()) {
          target.activitiesAndMedia = item.activitiesAndMedia.trim();
        }
        updatedWeeks += 1;
      }
    }

    if (updatedWeeks === 0) {
      throw new Error('โมเดลไม่สามารถวิเคราะห์ผลลัพธ์การเรียนรู้ประจำสัปดาห์ใหม่ได้ กรุณาลองใหม่อีกครั้ง');
    }

    const cleanBaseSummary = (normalized.extractionSummary || '')
      .replace(/\s*\(วิเคราะห์หมวดที่ 5\.1 ใหม่ตาม CLOs[^)]*\)\s*$/g, '')
      .trim();
    const note =
      result?.summaryNote?.trim() ||
      `วิเคราะห์หมวดที่ 5.1 ใหม่ครบ ${updatedWeeks} สัปดาห์ให้สอดคล้องกับ CLOs ล่าสุด (${clos.length} ข้อ)`;
    normalized.extractionSummary = cleanBaseSummary
      ? `${cleanBaseSummary} (วิเคราะห์หมวดที่ 5.1 ใหม่ตาม CLOs: ${note})`
      : `วิเคราะห์หมวดที่ 5.1 ใหม่ตาม CLOs: ${note}`;

    return normalized;
  } catch (err) {
    const parsed = parseGeminiError(err);
    const error = new Error(parsed.message) as Error & { statusCode?: number };
    error.statusCode = parsed.status;
    throw error;
  }
}

const tqfGenerateClosSchema = {
  type: Type.OBJECT,
  required: ['analysisNote', 'clos'],
  properties: {
    analysisNote: {
      type: Type.STRING,
      description:
        'สรุปการวิเคราะห์โครงสร้างรายวิชา คำอธิบายรายวิชา จุดมุ่งหมาย หมวดที่ 4 และแผนการสอนรายสัปดาห์ เพื่อสังเคราะห์เป็นผลลัพธ์การเรียนรู้ของรายวิชา (CLOs) ตามหลัก OBE, Revised Bloom Taxonomy และ KSEC (2-3 ประโยค)',
    },
    clos: {
      type: Type.ARRAY,
      description: 'รายการผลลัพธ์การเรียนรู้ที่คาดหวังของรายวิชา (CLOs) จำนวน 4–6 ข้อ ที่ครอบคลุมเนื้อหาและทักษะตลอดรายวิชา',
      items: {
        type: Type.OBJECT,
        required: ['code', 'description', 'ploMapping', 'domainOrLevel'],
        properties: {
          code: {
            type: Type.STRING,
            description: 'รหัส CLO เรียงลำดับ เช่น "CLO1", "CLO2", "CLO3", "CLO4", "CLO5"',
          },
          description: {
            type: Type.STRING,
            description:
              'รายละเอียดผลลัพธ์การเรียนรู้ระดับรายวิชา (Course Learning Outcome) เขียนตามหลัก OBE (Action Verb ที่วัดผลได้ตาม Revised Bloom Taxonomy + Object สิ่งที่เรียนรู้/ปฏิบัติ + Context/Criterion บริบทหรือเกณฑ์มาตรฐาน) ใช้ภาษาไทยเชิงวิชาการที่ชัดเจน',
          },
          ploMapping: {
            type: Type.STRING,
            description:
              'ความเชื่อมโยงกับ PLO หรือด้านผลการเรียนรู้ตามมาตรฐานคุณวุฒิ (มคอ. หมวดที่ 4) เช่น "PLO1, PLO2 (ด้านความรู้และทักษะทางปัญญา)"',
          },
          domainOrLevel: {
            type: Type.STRING,
            description:
              'มิติ KSEC และระดับการเรียนรู้ตาม Revised Bloom Taxonomy เช่น "K, S / Understand & Apply (เข้าใจและประยุกต์ใช้)", "S, C / Analyze (วิเคราะห์)", "E, C / Evaluate & Create (ประเมินค่าและสร้างสรรค์)"',
          },
        },
      },
    },
  },
};

async function generateTqfClosInternal(
  ai: GoogleGenAI,
  normalized: TqfExtractedData,
  onStage?: (stage: string) => void
): Promise<boolean> {
  onStage?.(
    'กำลังวิเคราะห์คำอธิบายรายวิชา จุดมุ่งหมาย หมวดที่ 4 และแผนการสอน เพื่อสังเคราะห์และสร้าง CLO ของรายวิชา...'
  );

  const domainsText = normalized.learningOutcomesDevelopment.domains
    .map(
      (d) =>
        `- ${d.domainName}: ผลการเรียนรู้=[${d.outcomes.join(' ; ')}] | วิธีสอน=[${d.teachingMethods.join(
          ' ; '
        )}] | วิธีประเมิน=[${d.assessmentMethods.join(' ; ')}]`
    )
    .join('\n');

  const weeklyTopicsText = normalized.teachingAndAssessmentPlan.weeklyPlan
    .map(
      (w, idx) =>
        `- ${w.week || `สัปดาห์ที่ ${idx + 1}`}: ${w.topic || '(ไม่ระบุหัวข้อ)'}${
          w.learningOutcomes?.length ? ` (LO: ${w.learningOutcomes.join(' ; ')})` : ''
        }`
    )
    .join('\n');

  const assessmentText = normalized.teachingAndAssessmentPlan.assessmentPlan
    .map(
      (a) =>
        `- ${a.learningOutcome || '-'} | วิธีประเมิน: ${a.assessmentMethod || '-'} | สัปดาห์: ${
          a.assessmentWeek || '-'
        } | สัดส่วน: ${a.percentageText || (a.percentage !== null ? `${a.percentage}%` : '-')}`
    )
    .join('\n');

  const existingClosText =
    normalized.aimsAndObjectives.clos.length > 0
      ? normalized.aimsAndObjectives.clos
          .map((c) => `- ${c.code}: ${c.description} (${c.domainOrLevel || '-'})`)
          .join('\n')
      : '(ไม่พบรายการ CLO ในเอกสาร มคอ.3)';

  const systemInstruction =
    'คุณคือผู้เชี่ยวชาญด้านการออกแบบหลักสูตรอุดมศึกษาตามแนวทาง Outcome-Based Education (OBE), มาตรฐานคุณวุฒิระดับอุดมศึกษา (มคอ.3), Revised Bloom’s Taxonomy และกรอบ KSEC (Knowledge, Skills, Ethics, Character) ตอบเป็น JSON ที่ถูกต้องตาม schema เท่านั้น';

  const prompt = `ในเอกสาร มคอ.3 ของรายวิชานี้ไม่พบรายการ "ผลลัพธ์การเรียนรู้ที่คาดหวังของรายวิชา (CLOs)" หรือผู้สอนต้องการให้วิเคราะห์และสร้างชุด CLOs ของรายวิชาใหม่จากข้อมูลใน มคอ.3
กรุณาวิเคราะห์ข้อมูลรายวิชาทั้งหมดด้านล่างอย่างละเอียด แล้วสังเคราะห์และสร้าง **ผลลัพธ์การเรียนรู้ระดับรายวิชา (CLOs)** จำนวน **4–6 ข้อ** ที่มีความถูกต้องตามหลักวิชาการ วัดผลได้จริง และครอบคลุมเนื้อหาตลอดทั้ง 15 สัปดาห์

ข้อมูลจากเอกสาร มคอ.3:
- รหัสและชื่อรายวิชา: ${normalized.generalInfo.courseCode || '-'} ${normalized.generalInfo.courseTitleTh || '-'} (${normalized.generalInfo.courseTitleEn || '-'})
- จำนวนหน่วยกิต: ${normalized.generalInfo.credits || '-'}
- หลักสูตรและประเภทรายวิชา: ${normalized.generalInfo.curriculumAndType || '-'}
- คำอธิบายรายวิชา (ภาษาไทย): ${normalized.aimsAndObjectives.courseDescriptionTh || '-'}
- คำอธิบายรายวิชา (ภาษาอังกฤษ): ${normalized.aimsAndObjectives.courseDescriptionEn || '-'}
- จุดมุ่งหมายของรายวิชา (หมวดที่ 2): ${normalized.aimsAndObjectives.courseAims.join(' ; ') || '-'}
- วัตถุประสงค์ในการพัฒนา/ปรับปรุงรายวิชา: ${normalized.aimsAndObjectives.developmentObjectives || '-'}
- รายการ CLO เดิม (หากมี):
${existingClosText}

หมวดที่ 4 การพัฒนาผลการเรียนรู้ของนักศึกษา (5–6 ด้าน):
${domainsText || '-'}

หมวดที่ 5.1 แผนการสอนรายสัปดาห์:
${weeklyTopicsText || '-'}

หมวดที่ 5.2 แผนการประเมินผลการเรียนรู้:
${assessmentText || '-'}

หลักการวิเคราะห์และออกแบบ CLO (สำคัญมาก):
1. สร้าง CLO จำนวน 4–6 ข้อ เรียงรหัสเป็น "CLO1", "CLO2", "CLO3", "CLO4", "CLO5" (ตามความเหมาะสมของขนาดและขอบเขตรายวิชา)
2. แต่ละข้อต้องเขียนด้วยโครงสร้าง **Action Verb ที่สังเกตและวัดผลได้ (ตาม Revised Bloom's Taxonomy) + สิ่งที่ผู้เรียนต้องทำได้/เนื้อหาหลัก (Object) + บริบทหรือเกณฑ์ความสำเร็จ (Context/Standard)**
   - หลีกเลี่ยงคำกริยากว้างๆ ที่วัดผลไม่ได้โดยตรง เช่น "รู้", "เข้าใจ", "มีความรู้", "ตระหนัก"
   - ใช้คำกริยาที่วัดผลได้ชัดเจน เช่น "อธิบายและจำแนก...", "ประยุกต์ใช้...", "วิเคราะห์และเปรียบเทียบ...", "ออกแบบและสร้าง...", "ประเมินและนำเสนอแนวทางแก้ไขปัญหา..."
3. จัดลำดับพัฒนาการการเรียนรู้ (Scaffolding) จากระดับพื้นฐาน (Understand / Apply) ไปสู่ระดับขั้นสูง (Analyze / Evaluate / Create) และครอบคลุมมิติ **KSEC** (Knowledge ความรู้, Skills ทักษะปฏิบัติ/วิชาชีพ, Ethics จริยธรรม/จรรยาบรรณ, Character ลักษณะบุคคล/การทำงานร่วมกัน)
4. ระบุ \`ploMapping\` ให้เชื่อมโยงกับด้านผลการเรียนรู้ในหมวดที่ 4 หรือ PLO ที่เกี่ยวข้องอย่างชัดเจน
5. ระบุ \`domainOrLevel\` ให้แสดงทั้งมิติ KSEC และระดับ Revised Bloom's Taxonomy เช่น "K, S / Understand & Apply (เข้าใจและประยุกต์ใช้)"
6. สรุปแนวทางการวิเคราะห์ไว้ใน \`analysisNote\` สั้นๆ 2–3 ประโยค เพื่ออธิบายที่มาของการสังเคราะห์ CLOs ชุดนี้`;

  const result = await generateJsonWithFallback<{
    analysisNote?: string;
    clos?: Array<{
      code?: string;
      description?: string;
      ploMapping?: string;
      domainOrLevel?: string;
    }>;
  }>(
    ai,
    [],
    prompt,
    tqfGenerateClosSchema,
    (msg) => onStage?.(`วิเคราะห์และสร้าง CLO ของรายวิชา: ${msg}`),
    systemInstruction
  );

  const generatedClos = (result?.clos || [])
    .map((item, idx) => ({
      code: (item.code || `CLO${idx + 1}`).trim() || `CLO${idx + 1}`,
      description: (item.description || '').trim(),
      ploMapping: (item.ploMapping || '').trim(),
      domainOrLevel: (item.domainOrLevel || '').trim(),
      source: 'ai_generated' as const,
    }))
    .filter((c) => c.description.length > 0);

  if (generatedClos.length === 0) {
    return false;
  }

  normalized.aimsAndObjectives.clos = generatedClos;
  normalized.aimsAndObjectives.cloSource = 'ai_generated';
  normalized.aimsAndObjectives.cloAnalysisNote =
    result?.analysisNote?.trim() ||
    `วิเคราะห์และสังเคราะห์ CLO อัตโนมัติจำนวน ${generatedClos.length} ข้อ จากคำอธิบายรายวิชา จุดมุ่งหมาย หมวดที่ 4 และแผนการสอนรายสัปดาห์ ตามหลัก OBE, Revised Bloom's Taxonomy และกรอบ KSEC`;

  const cleanBaseSummary = (normalized.extractionSummary || '')
    .replace(/\s*\(วิเคราะห์และสร้าง CLO อัตโนมัติ[^)]*\)/g, '')
    .trim();
  normalized.extractionSummary = cleanBaseSummary
    ? `${cleanBaseSummary} (วิเคราะห์และสร้าง CLO อัตโนมัติ ${generatedClos.length} ข้อ ตามหลัก OBE & Bloom's Taxonomy)`
    : `วิเคราะห์และสร้าง CLO อัตโนมัติ ${generatedClos.length} ข้อ ตามหลัก OBE & Bloom's Taxonomy`;

  return true;
}

export async function analyzeAndGenerateTqfClos(
  tqfData: TqfExtractedData,
  options?: {
    onStage?: (stage: string) => void;
  }
): Promise<TqfExtractedData> {
  const ai = getAiClient();
  const normalized = normalizeTqfData(tqfData);

  try {
    const ok = await generateTqfClosInternal(ai, normalized, options?.onStage);
    if (!ok || normalized.aimsAndObjectives.clos.length === 0) {
      throw new Error('โมเดลไม่สามารถวิเคราะห์และสร้าง CLO ได้ กรุณาลองใหม่อีกครั้ง');
    }

    // If Section 5.1 weeklyPlan exists, also re-analyze Section 5.1 weekly LOs so they link to the newly generated CLOs
    if (
      Array.isArray(normalized.teachingAndAssessmentPlan.weeklyPlan) &&
      normalized.teachingAndAssessmentPlan.weeklyPlan.length > 0
    ) {
      options?.onStage?.(
        `สร้าง CLO สำเร็จ (${normalized.aimsAndObjectives.clos.length} ข้อ) — กำลังเชื่อมโยงกับหมวดที่ 5.1 แผนการสอนรายสัปดาห์...`
      );
      try {
        const reanalyzed = await reanalyzeTqfWeeklyPlanFromClos(normalized, {
          onStage: options?.onStage,
        });
        reanalyzed.aimsAndObjectives.clos = normalized.aimsAndObjectives.clos;
        reanalyzed.aimsAndObjectives.cloSource = 'ai_generated';
        reanalyzed.aimsAndObjectives.cloAnalysisNote = normalized.aimsAndObjectives.cloAnalysisNote;
        return reanalyzed;
      } catch {
        // Return normalized with newly generated CLOs even if weekly reanalysis fallback encounters an issue
      }
    }

    return normalized;
  } catch (err) {
    const parsed = parseGeminiError(err);
    const error = new Error(parsed.message) as Error & { statusCode?: number };
    error.statusCode = parsed.status;
    throw error;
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

    // Stage 1 Guarantee (CLOs): If no CLOs were found in the มคอ.3 document, automatically analyze
    // the course description, course aims, Section 4 domains, and Section 5.1 weekly topics to synthesize CLOs.
    if (normalized.aimsAndObjectives.clos.length === 0) {
      onStage?.(
        'ไม่พบรายการ CLO ในเอกสาร มคอ.3 — กำลังวิเคราะห์คำอธิบายรายวิชา จุดมุ่งหมาย หมวดที่ 4 และแผนการสอน เพื่อสร้าง CLO อัตโนมัติ...'
      );
      try {
        await generateTqfClosInternal(ai, normalized, onStage);
      } catch {
        // Keep extraction progressing even if optional auto-CLO synthesis encounters an error
      }
    } else {
      normalized.aimsAndObjectives.cloSource = 'document';
      normalized.aimsAndObjectives.clos = normalized.aimsAndObjectives.clos.map((c) => ({
        ...c,
        source: c.source || 'document',
      }));
    }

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

const OBE_LO_GUIDELINE_RULES = `แนวปฏิบัติการเขียนผลลัพธ์การเรียนรู้ (Learning Outcomes: LO) ตามเอกสารอ้างอิง "การออกแบบการเรียนรู้และกลยุทธ์การประเมินผลการเรียนรู้เพื่อการพัฒนาผู้เรียน" (คณะวิทยาศาสตร์ มหาวิทยาลัยสยาม / แนวทาง OBE):

1. หลักการสำคัญของ Learning Outcomes (มุมมองผู้เรียน ไม่ใช่มุมมองผู้สอน):
   ต้องครบ 3 ประเด็น (OMD) เสมอ:
   - Observable (สิ่งที่สังเกตเห็นได้)
   - Measurable (สามารถวัดและประเมินผลได้)
   - Done by the learners (ผู้เรียนสามารถทำออกมาได้จริง)
   *ห้ามขึ้นต้นด้วยคำกริยาที่วัดไม่ได้หรือคลุมเครือ เช่น "เข้าใจ", "รู้", "ทราบ", "ตระหนัก", "เรียนรู้"*

2. โครงสร้างประโยคบังคับ (Formula):
   "Begin with an action verb followed by the object of the verb, then followed by a phrase that gives the context."
   รูปแบบภาษาไทย: [Action Verb] + [Object (กรรม/สิ่งที่ทำ)] + [Context (บริบท/จุดประสงค์/เงื่อนไข)]
   ตัวอย่างจากแนวปฏิบัติ:
   - "สร้างโปรแกรมคอมพิวเตอร์เพื่อประมวลผลข้อมูล"
   - "ประเมินคุณค่าทางโภชนาการของอาหารที่วัยรุ่นชอบรับประทานได้"
   - "แสดงออกถึงการยอมรับความแตกต่างระหว่างบุคคลในการทำงานร่วมกันเป็นทีม"
   - "เลือกใช้เครื่องมือ อุปกรณ์ สารเคมีทางวิทยาศาสตร์ เพื่อปฏิบัติงานและทดลองทางด้านเคมีได้อย่างถูกต้อง"

3. เกณฑ์ SMART:
   - Specific: ระบุชัดเจนว่าทำอะไรได้บ้าง
   - Measurable: วัดได้จากพฤติกรรม/ชิ้นงาน/การทดสอบ
   - Achievable: เหมาะสมทำได้จริงในสัปดาห์นั้น
   - Relevant: สัมพันธ์กับหัวข้อ หัวข้อย่อย CLOs/PLOs ของรายวิชา
   - Timely: บรรลุได้เมื่อเรียนจบในสัปดาห์นั้นๆ

4. Action Verb ต้องคำนึงถึง 3 ด้านตาม Bloom's Taxonomy (เลือกใช้คำกริยาให้ตรงตามตารางต่อไปนี้):
   [ด้านที่ 1: Cognitive outcomes (ความรู้ / พุทธิพิสัย)]
   - Remember (จำ): บอก, ชี้, ให้รายการ, จับคู่, บอกชื่อ, ให้นิยาม, ระบุ, ท่อง, เล่า
   - Understand (เข้าใจ): บรรยาย, ถอดความ, บอกความแตกต่าง, บอกความคล้ายคลึง, ขยายความ, พรรณนา, ยกตัวอย่าง, อธิบาย, สรุป, จัดเรียง, เรียงใหม่, ตีความ
   - Apply (นำไปใช้): ประยุกต์, ทำนาย, จัดระบบ, แก้ปัญหา, ใช้, จัดชั้น, เลือก, คำนวณ, จัดทำโครงการใหม่, เสนอ, สาธิต
   - Analyze (วิเคราะห์): เปรียบเทียบ, แยกแยะ, เชื่อมโยง, ทดลอง, วิเคราะห์, ตรวจสอบ, โต้แย้ง, สังเกต, ให้เหตุผล, จัดประเภท, จำแนก, สร้างแผนภาพ, วิพากษ์วิจารณ์
   - Evaluate (ประเมินค่า): ตัดสินใจ, พิจารณา, สรุป, ประเมิน, ให้น้ำหนัก, ตีราคา, เลือก, วัดผล, เปรียบเทียบ, ทบทวน, ให้คะแนน, ให้ข้อคิดเห็น, ให้ข้อโต้แย้ง
   - Create (สร้างสรรค์): ออกแบบ, พัฒนา, ผลิต, สร้าง, จัดการ, วางแผน, แก้ปัญหา

   [ด้านที่ 2: Affective outcomes (เจตคติ / ทัศนคติ / การเห็นคุณค่า)]
   - Receiving (การรับรู้): เลือก, ชี้, ติดตาม, ยอมรับ, บอก
   - Responding (การตอบสนอง): อภิปราย, เลือก, เขียน, ปฏิบัติ, เสนอ, รายงาน
   - Valuing (การเกิดค่านิยม): อธิบาย, ริเริ่ม, เลือก, แสวงหา, ประพฤติตาม, นำมาใช้, ทำตาม
   - Organizing (การจัดระบบ): จัด, จำแนก, จัดลำดับ, จัดระเบียบ, ผสมผสาน, รวม, เปรียบเทียบ
   - Characterizing (การสร้างคุณลักษณะ): สนับสนุน, ใช้เหตุผล, แสดงออก, ชักชวน, หลีกเลี่ยง, จัดการ

   [ด้านที่ 3: Psychomotor outcomes (ทักษะปฏิบัติ / ลงมือปฏิบัติ)]
   - Imitation (การทำตามแบบอย่าง): ดู, สังเกต, รู้สึก, สัมผัส, ปฏิบัติตาม
   - Manipulation (จำได้และลงมือปฏิบัติได้): ปฏิบัติ, แสดงท่าทาง, ตั้งค่า
   - Precision (ปฏิบัติได้เป็นอย่างดี ถูกต้อง): ปฏิบัติตามทักษะที่ถูกต้อง, ทดลอง, ฝึกหัด
   - Articulation (การทำอย่างต่อเนื่อง): ปฏิบัติตามขั้นตอนที่ถูกต้อง, ทำงานได้เร็วขึ้น
   - Naturalization (การทำได้อย่างเป็นธรรมชาติ): ปฏิบัติจนเป็นนิสัยหรือเป็นธรรมชาติ

5. หลัก Constructive Alignment:
   - LO ประจำสัปดาห์ต้องสอดคล้องเป็นหนึ่งเดียวกับหัวข้อ/หัวข้อย่อย กิจกรรมการเรียนรู้ (Interactive lecture, Think-pair-share, Jigsaw, Simulation, Role playing, Group discussion, Gallery walk, Practice doing) และการประเมินผล (Formative / Summative / Rubric) ของสัปดาห์นั้นๆ`;

const syllabusObeLoSchema = {
  type: Type.OBJECT,
  required: ['summaryNote', 'items'],
  properties: {
    summaryNote: {
      type: Type.STRING,
      description: 'สรุปสั้นๆ 1–2 ประโยคว่าได้เขียน LO ตามแนวปฏิบัติ OBE ครบกี่สัปดาห์และครอบคลุม 3 ด้านอย่างไร',
    },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['weekIndex', 'loDetails'],
        properties: {
          weekIndex: {
            type: Type.INTEGER,
            description: 'ดัชนีของสัปดาห์ในตารางแผนการเรียน (เริ่มจาก 0)',
          },
          loDetails: {
            type: Type.ARRAY,
            description: 'รายการ LO ประจำสัปดาห์ จำนวน 2–3 ข้อที่เขียนตามสูตร Action Verb + Object + Context และเกณฑ์ SMART/OMD',
            items: {
              type: Type.OBJECT,
              required: ['text', 'domain', 'bloomLevel', 'actionVerb', 'alignedClos'],
              properties: {
                text: {
                  type: Type.STRING,
                  description:
                    'ข้อความ LO ฉบับสมบูรณ์ที่ขึ้นต้นด้วย Action Verb + Object + Context โดยตรง (ไม่ต้องใส่คำว่า "นักศึกษาสามารถ" นำหน้า) เช่น "วิเคราะห์โครงสร้างข้อมูลเชิงสัมพันธ์เพื่อออกแบบฐานข้อมูลได้อย่างถูกต้อง"',
                },
                domain: {
                  type: Type.STRING,
                  description: 'ระบุเพียงหนึ่งในสามค่า: "Cognitive", "Affective", หรือ "Psychomotor"',
                },
                bloomLevel: {
                  type: Type.STRING,
                  description:
                    'ระดับใน Bloom’s Taxonomy ของด้านนั้น เช่น "Understand (เข้าใจ)", "Apply (นำไปใช้)", "Analyze (วิเคราะห์)", "Evaluate (ประเมินค่า)", "Create (สร้างสรรค์)", "Responding (การตอบสนอง)", "Valuing (การเกิดค่านิยม)", "Precision (ปฏิบัติได้เป็นอย่างดี ถูกต้อง)"',
                },
                actionVerb: {
                  type: Type.STRING,
                  description: 'คำกริยา Action Verb ที่ใช้ขึ้นต้นข้อความ LO นี้ เช่น "อธิบาย", "วิเคราะห์", "ออกแบบ", "ปฏิบัติ"',
                },
                alignedClos: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: 'รหัส CLO ที่เชื่อมโยง เช่น ["CLO1"] (ใส่ [] หากไม่มี CLO อ้างอิง)',
                },
              },
            },
          },
        },
      },
    },
  },
};

export async function generateSyllabusObeWeeklyLos(
  syllabusData: SyllabusExtractedData,
  options?: {
    tqfClos?: TqfCloItem[];
    tqfWeeklyPlan?: TqfWeeklyPlanItem[];
    onStage?: (stage: string) => void;
  }
): Promise<SyllabusExtractedData> {
  const ai = getAiClient();
  const normalized = normalizeSyllabusData(syllabusData);
  const schedule = normalized.weeklySchedule;

  if (!Array.isArray(schedule) || schedule.length === 0) {
    const error = new Error(
      'ไม่พบรายการสัปดาห์ในตาราง "3. แผนการเรียนและหัวข้อรายสัปดาห์" สำหรับเขียน LO'
    ) as Error & { statusCode?: number };
    error.statusCode = 400;
    throw error;
  }

  const courseClosList: string[] = [];
  if (options?.tqfClos && options.tqfClos.length > 0) {
    for (const c of options.tqfClos) {
      const code = c.code?.trim();
      const desc = c.description?.trim();
      if (code || desc) {
        courseClosList.push(`- ${code || 'CLO'}: ${desc || '-'}${c.ploMapping ? ` (PLO: ${c.ploMapping})` : ''}`);
      }
    }
  } else if (normalized.learningOutcomes.length > 0) {
    for (const lo of normalized.learningOutcomes) {
      if (lo.code || lo.description) {
        courseClosList.push(`- ${lo.code || 'CLO'}: ${lo.description || '-'}`);
      }
    }
  }

  const tqfRefByWeek =
    options?.tqfWeeklyPlan && options.tqfWeeklyPlan.length > 0
      ? options.tqfWeeklyPlan
          .map(
            (w) =>
              `- ${w.week}: ${w.topic || '-'} | LO มคอ.3: ${(w.learningOutcomes || []).filter(Boolean).join('; ') || '-'}`
          )
          .join('\n')
      : '';

  const weeksSummary = schedule
    .map((w, idx) => {
      const subs = (w.subtopics || []).filter(Boolean).join(' ; ') || '-';
      return `weekIndex=${idx} | ${w.week} (${w.dateRange || '-'}) | หัวข้อหลัก: ${
        w.topics || '(ไม่ระบุหัวข้อ)'
      } | หัวข้อย่อย: ${subs} | กิจกรรม/งาน/ประเมิน: ${w.activitiesOrAssignments || '-'} | เอกสารอ่านประกอบ: ${
        w.readings || '-'
      }`;
    })
    .join('\n');

  options?.onStage?.(
    `กำลังเขียน LO ประจำสัปดาห์ตามแนวปฏิบัติ OBE (${schedule.length} สัปดาห์)...`
  );

  const systemInstruction =
    'คุณคือผู้เชี่ยวชาญการออกแบบการเรียนรู้เชิงผลลัพธ์ (Outcome-Based Education: OBE) และ Constructive Alignment ระดับอุดมศึกษาของไทย ตอบเป็น JSON ที่ถูกต้องตาม schema เท่านั้น เขียน LO ประจำสัปดาห์ให้ปฏิบัติตามสูตร Action Verb + Object + Context เกณฑ์ SMART หลัก OMD และตารางคำกริยา Bloom’s Taxonomy ครบทั้ง 3 ด้าน (Cognitive, Affective, Psychomotor) อย่างเคร่งครัด';

  const prompt = `กรุณาเขียนผลลัพธ์การเรียนรู้ประจำสัปดาห์ (LO) สำหรับตาราง **"3. แผนการเรียนและหัวข้อรายสัปดาห์"** ในขั้นตอนที่ 2 (Course Schedule) ให้ครบทุกสัปดาห์ โดยยึดตามแนวปฏิบัติต่อไปนี้อย่างเคร่งครัด:

${OBE_LO_GUIDELINE_RULES}

ข้อมูลรายวิชา:
- รหัสและชื่อรายวิชา: ${normalized.courseInfo.courseCode || '-'} ${normalized.courseInfo.courseTitleTh || ''} ${normalized.courseInfo.courseTitleEn ? `(${normalized.courseInfo.courseTitleEn})` : ''}
- หน่วยกิต: ${normalized.courseInfo.credits || '-'}
- คณะ/สาขาวิชา: ${normalized.courseInfo.facultyOrDepartment || '-'}
- คำอธิบายรายวิชา: ${normalized.courseDescription || '-'}

ผลลัพธ์การเรียนรู้ระดับรายวิชา (CLOs) ที่ต้องเชื่อมโยง (Relevant):
${courseClosList.length > 0 ? courseClosList.join('\n') : '- อ้างอิงจากคำอธิบายรายวิชาและหัวข้อการสอนแต่ละสัปดาห์'}
${tqfRefByWeek ? `\nข้อมูลแผนการสอนอ้างอิงจาก มคอ.3:\n${tqfRefByWeek}\n` : ''}
ตาราง "3. แผนการเรียนและหัวข้อรายสัปดาห์" ปัจจุบัน (${schedule.length} สัปดาห์):
${weeksSummary}

ข้อกำหนดในการสร้าง LO สำหรับแต่ละสัปดาห์:
1. สร้างครบทุกสัปดาห์ตั้งแต่ weekIndex=0 ถึง weekIndex=${schedule.length - 1} ห้ามข้ามสัปดาห์ใด
2. สัปดาห์ปกติให้เขียน **2–3 ข้อ** (สัปดาห์สอบกลางภาค/ปลายภาค ให้เขียน **1–2 ข้อ** เป็น LO เชิงประเมินผลรวม Summative ที่วัดได้จริง เช่น "วิเคราะห์และแก้ปัญหา... ในการสอบกลางภาคได้อย่างถูกต้อง")
3. ทุกข้อต้องขึ้นต้นด้วย **Action Verb ที่สังเกตเห็นได้และวัดผลได้ (Observable & Measurable)** จากตาราง 3 ด้านข้างต้นทันที ตามด้วย **Object** และ **Context** (ไม่ต้องใส่คำขึ้นต้นว่า "นักศึกษาสามารถ" หรือ "เพื่อให้นักศึกษา" ในข้อความ text)
4. กระจายระดับ Bloom’s Taxonomy อย่างเหมาะสมตามพัฒนาการของเนื้อหาในสัปดาห์นั้นๆ:
   - ทุกสัปดาห์ที่มีเนื้อหาวิชาการต้องมีอย่างน้อย 1 ข้อด้าน **Cognitive** (ไล่ระดับจาก Remember/Understand → Apply → Analyze → Evaluate/Create ตามความก้าวหน้าของรายวิชา)
   - สัปดาห์ที่มีการลงมือปฏิบัติ ฝึกทักษะ ทดลอง เขียนโปรแกรม หรือใช้เครื่องมือ ให้เพิ่ม 1 ข้อด้าน **Psychomotor**
   - สัปดาห์ที่มีการทำงานกลุ่ม อภิปราย นำเสนอ จริยธรรม หรือวิพากษ์ร่วมกัน ให้เพิ่ม 1 ข้อด้าน **Affective**
5. ทุกข้อต้องสอดคล้องตามหลัก **Constructive Alignment** กับหัวข้อหลัก หัวข้อย่อย กิจกรรม/งาน และการประเมินผลของสัปดาห์นั้นๆ และระบุรหัส CLO ที่เชื่อมโยงใน \`alignedClos\` (หากมีรายการ CLOs ด้านบน)
6. ระบุ \`domain\` เป็นค่าตรงตัวเพียงหนึ่งในสามค่า: \`"Cognitive"\`, \`"Affective"\`, หรือ \`"Psychomotor"\` และระบุ \`bloomLevel\` + \`actionVerb\` ให้ตรงกับตารางในแนวปฏิบัติ`;

  try {
    const result = await generateJsonWithFallback<{
      summaryNote?: string;
      items?: Array<{
        weekIndex: number;
        loDetails?: Array<{
          text?: string;
          domain?: string;
          bloomLevel?: string;
          actionVerb?: string;
          alignedClos?: string[];
        }>;
      }>;
    }>(
      ai,
      [],
      prompt,
      syllabusObeLoSchema,
      (msg) => options?.onStage?.(`เขียน LO ตามแนวปฏิบัติ OBE: ${msg}`),
      systemInstruction
    );

    let updatedWeeks = 0;
    for (const item of result?.items || []) {
      const idx = item.weekIndex;
      if (typeof idx !== 'number' || idx < 0 || idx >= schedule.length) continue;
      const cleanedDetails: SyllabusWeeklyLoDetail[] = [];
      const seenText = new Set<string>();

      for (const rawDetail of item.loDetails || []) {
        let text = typeof rawDetail?.text === 'string' ? rawDetail.text.trim() : '';
        // Strip leading "นักศึกษาสามารถ" if model accidentally prepended it
        text = text.replace(/^(?:หลังจากเรียนสัปดาห์นี้แล้ว\s*)?(?:ผู้เรียน|นักศึกษา)?สามารถ/u, '').trim();
        if (!text || seenText.has(text)) continue;
        seenText.add(text);

        const rawDomain = typeof rawDetail?.domain === 'string' ? rawDetail.domain.trim() : '';
        const domain: 'Cognitive' | 'Affective' | 'Psychomotor' =
          rawDomain === 'Affective' || rawDomain === 'Psychomotor' ? rawDomain : 'Cognitive';
        const bloomLevel = typeof rawDetail?.bloomLevel === 'string' ? rawDetail.bloomLevel.trim() : '';
        const actionVerb = typeof rawDetail?.actionVerb === 'string' ? rawDetail.actionVerb.trim() : '';
        const alignedClos = Array.isArray(rawDetail?.alignedClos)
          ? rawDetail.alignedClos.map((c) => (typeof c === 'string' ? c.trim() : '')).filter(Boolean)
          : [];

        cleanedDetails.push({
          text,
          domain,
          bloomLevel,
          actionVerb,
          ...(alignedClos.length > 0 ? { alignedClos } : {}),
        });
      }

      if (cleanedDetails.length > 0) {
        schedule[idx] = {
          ...schedule[idx],
          learningOutcomes: cleanedDetails.map((d) => d.text),
          loDetails: cleanedDetails,
          loSource: 'obe_guideline',
          customLearningOutcomes: true,
        };
        updatedWeeks += 1;
      }
    }

    if (updatedWeeks === 0) {
      throw new Error('โมเดลไม่สามารถสร้าง LO ประจำสัปดาห์ตามแนวปฏิบัติ OBE ได้ กรุณาลองใหม่อีกครั้ง');
    }

    const cleanBaseSummary = (normalized.extractionSummary || '')
      .replace(/\s*\(เขียน LO ตามแนวปฏิบัติ OBE[^)]*\)\s*$/g, '')
      .trim();
    const note =
      result?.summaryNote?.trim() ||
      `เขียน LO ครบ ${updatedWeeks} สัปดาห์ตามสูตร Action Verb + Object + Context (SMART · 3 ด้าน Bloom’s Taxonomy)`;
    normalized.extractionSummary = cleanBaseSummary
      ? `${cleanBaseSummary} (เขียน LO ตามแนวปฏิบัติ OBE: ${note})`
      : `เขียน LO ตามแนวปฏิบัติ OBE: ${note}`;

    return synthesizeSyllabusRelationships(normalized);
  } catch (err) {
    const parsed = parseGeminiError(err);
    const error = new Error(parsed.message) as Error & { statusCode?: number };
    error.statusCode = parsed.status;
    throw error;
  }
}

const OBE_ASSESSMENT_GUIDELINE_RULES = `แนวปฏิบัติการออกแบบการวัดและประเมินผลการเรียนรู้เชิงผลลัพธ์ (Outcome-Based Assessment & Constructive Alignment) ตามเอกสารอ้างอิงคณะวิทยาศาสตร์ มหาวิทยาลัยสยาม:

1. หลัก Constructive Alignment:
   - วิธีการวัดและประเมินผล (Assessment method) ต้องสอดคล้องโดยตรงกับ Learning Outcomes (LO) และกิจกรรมการเรียนรู้ (Learning activities) ของสัปดาห์นั้นๆ และต้องมีความเที่ยงตรง (Validity) และความเชื่อมั่น (Reliability)
   - กิจกรรมการเรียนรู้เชิงรุก (Active Learning) ที่ส่งเสริมความคงทนของความรู้:
     * Interactive lecture, Think-Pair-Share, Jigsaw technique, Simulation, Role playing, Group discussion (คงเหลือ 50%), Practice doing (คงเหลือ 75%), Gallery walk / Teach other (คงเหลือ 90%)

2. รูปแบบการประเมิน 2 รูปแบบหลัก:
   - Formative assessment (การประเมินผลระหว่างเรียนเพื่อพัฒนาการเรียนรู้ — ใช้ตลอดภาคการศึกษาและเป็นฐานสู่ Summative):
     * Written (งานเขียน/ข้อสอบย่อย): Essays, Notes, Journals, Reports, Portfolios, Quizzes
     * Visual Tools (สื่อภาพ/แผนผัง): Concept Maps, Multimedia presentations, Diagrams, Graphs, Portfolios, Infographic
     * Oral (การพูด/อภิปราย): Debates, Interviews, การนำเสนอและตอบคำถาม (Q&A)
     * Performance / Lab (ปฏิบัติการ): การทดลอง การสาธิต การเขียนโปรแกรม หรือฝึกปฏิบัติจริง
   - Summative assessment (การประเมินผลรวมเพื่อตัดสินผลการเรียนรู้ เช่น สอบกลางภาค สอบปลายภาค โครงงานปลายภาค หรือการนำเสนอผลงานสรุป)

3. เกณฑ์และเครื่องมือให้คะแนน (Scoring Tools):
   - Rubric scoring (เกณฑ์รูบริคที่มี Criteria + Scale of points + Standards + Descriptors): เหมาะสำหรับชิ้นงาน รายงาน ปฏิบัติการ Concept Map การนำเสนอ การอภิปรายกลุ่ม และโครงงาน เพื่อความเป็นปรนัยและให้ข้อมูลป้อนกลับ (Feedback)
   - แบบถูก-ผิดชัดเจน (ระบบ 0-1): เหมาะสำหรับข้อสอบปรนัย (Multiple-choice) หรือ Quiz สั้นๆ
   - มาตรประมาณค่า (Rating scales): เหมาะสำหรับประเมินคุณภาพ พฤติกรรมการมีส่วนร่วม เจตคติ หรือคุณลักษณะ`;

const syllabusAssessmentSchema = {
  type: Type.OBJECT,
  required: ['summaryNote', 'items'],
  properties: {
    summaryNote: {
      type: Type.STRING,
      description: 'สรุปสั้นๆ 1–2 ประโยคว่าได้ออกแบบวิธีการวัดและประเมินผลครบกี่สัปดาห์และเชื่อมโยง Formative/Summative อย่างไร',
    },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: [
          'weekIndex',
          'activitiesText',
          'assessmentType',
          'methodCategory',
          'scoringTool',
          'assessmentText',
        ],
        properties: {
          weekIndex: {
            type: Type.INTEGER,
            description: 'ดัชนีของสัปดาห์ในตารางแผนการเรียน (เริ่มจาก 0)',
          },
          activitiesText: {
            type: Type.STRING,
            description:
              'กิจกรรมการเรียนการสอน/งานที่มอบหมายประจำสัปดาห์ที่คงสาระเดิมของเอกสารและสอดคล้องกับ LO เช่น "Interactive lecture และฝึกปฏิบัติกลุ่มย่อย (Think-Pair-Share)"',
          },
          assessmentType: {
            type: Type.STRING,
            description: 'ระบุเพียงหนึ่งในสามค่า: "Formative", "Summative", หรือ "Formative & Summative"',
          },
          methodCategory: {
            type: Type.STRING,
            description:
              'หมวดวิธีการวัดผล เช่น "Written (Quiz/Report)", "Visual Tools (Concept Map/Diagram)", "Oral (Discussion/Presentation)", "Performance / Lab", หรือ "Summative Exam / Project"',
          },
          scoringTool: {
            type: Type.STRING,
            description:
              'เครื่องมือ/เกณฑ์การให้คะแนนที่เหมาะสม เช่น "Rubric scoring", "ระบบ 0-1 (ปรนัย/Quiz)", "Rating scale", หรือ "Rubric scoring + ระบบ 0-1"',
          },
          assessmentText: {
            type: Type.STRING,
            description:
              'คำอธิบายวิธีการวัดและประเมินผลประจำสัปดาห์แบบชัดเจน ระบุวิธีการวัด ชิ้นงาน/ข้อสอบ และเกณฑ์ประเมินที่วัดตาม LO ของสัปดาห์นั้นโดยตรง เช่น "ประเมิน Formative ด้วยแบบทดสอบสั้นท้ายคาบ (Quiz ระบบ 0-1) และตรวจแผนผัง Concept Map ด้วยเกณฑ์ Rubric scoring"',
          },
        },
      },
    },
  },
};

function formatWeeklyActivityAndAssessment(activitiesText: string, assessmentText: string): string {
  const act = activitiesText.trim();
  const ass = assessmentText.trim();
  if (act && ass) {
    return `กิจกรรม/งาน: ${act}\nการวัดและประเมินผล: ${ass}`;
  }
  if (ass) {
    return `การวัดและประเมินผล: ${ass}`;
  }
  return act;
}

export async function generateSyllabusWeeklyAssessments(
  syllabusData: SyllabusExtractedData,
  options?: {
    tqfClos?: TqfCloItem[];
    tqfAssessmentPlan?: TqfAssessmentItem[];
    onStage?: (stage: string) => void;
  }
): Promise<SyllabusExtractedData> {
  const ai = getAiClient();
  const normalized = normalizeSyllabusData(syllabusData);
  const schedule = normalized.weeklySchedule;

  if (!Array.isArray(schedule) || schedule.length === 0) {
    const error = new Error(
      'ไม่พบรายการสัปดาห์ในตาราง "3. แผนการเรียนและหัวข้อรายสัปดาห์" สำหรับเขียนวิธีการวัดและประเมินผล'
    ) as Error & { statusCode?: number };
    error.statusCode = 400;
    throw error;
  }

  const gradingSummary =
    normalized.gradingAndEvaluation.components.length > 0
      ? normalized.gradingAndEvaluation.components
          .map(
            (c) =>
              `- ${c.item} (${c.percentageText || (c.percentage !== null ? `${c.percentage}%` : '-')}): ${
                c.description || '-'
              }${c.dueDateOrWeek ? ` | ช่วงประเมิน: ${c.dueDateOrWeek}` : ''}${
                c.alignedClos && c.alignedClos.length > 0 ? ` | CLO: ${c.alignedClos.join(', ')}` : ''
              }`
          )
          .join('\n')
      : options?.tqfAssessmentPlan && options.tqfAssessmentPlan.length > 0
        ? options.tqfAssessmentPlan
            .map(
              (a) =>
                `- ${a.assessmentMethod} (${a.percentageText || '-'}) | สัปดาห์: ${a.assessmentWeek || '-'} | LO/CLO: ${
                  a.learningOutcome || '-'
                }`
            )
            .join('\n')
        : '- ไม่ระบุสัดส่วนคะแนนเดิม ให้ออกแบบ Formative และ Summative ให้เหมาะสมกับสัปดาห์สอนและสัปดาห์สอบ';

  const closSummary =
    options?.tqfClos && options.tqfClos.length > 0
      ? options.tqfClos.map((c) => `- ${c.code}: ${c.description}`).join('\n')
      : normalized.learningOutcomes.map((lo) => `- ${lo.code}: ${lo.description}`).join('\n');

  const weeksSummary = schedule
    .map((w, idx) => {
      const subs = (w.subtopics || []).filter(Boolean).join(' ; ') || '-';
      const los =
        w.loDetails && w.loDetails.length > 0
          ? w.loDetails
              .map(
                (d) =>
                  `${d.text} [${d.domain}${d.bloomLevel ? ` · ${d.bloomLevel}` : ''}${
                    d.alignedClos && d.alignedClos.length > 0 ? ` · ${d.alignedClos.join(',')}` : ''
                  }]`
              )
              .join(' ; ')
          : (w.learningOutcomes || []).filter(Boolean).join(' ; ') || '(ยังไม่มี LO)';
      return `weekIndex=${idx} | ${w.week} (${w.dateRange || '-'}) | หัวข้อ: ${
        w.topics || '(ไม่ระบุ)'
      } | หัวข้อย่อย: ${subs} | LO: ${los} | กิจกรรม/งานเดิมในเอกสาร: ${w.activitiesOrAssignments || '(ว่าง)'}`;
    })
    .join('\n');

  options?.onStage?.(
    `กำลังเขียนวิธีการวัดและประเมินผลในช่อง "กิจกรรม / งาน / การประเมิน" (${schedule.length} สัปดาห์)...`
  );

  const systemInstruction =
    'คุณคือผู้เชี่ยวชาญการวัดและประเมินผลการเรียนรู้แบบ Outcome-Based Assessment และ Constructive Alignment ระดับอุดมศึกษาของไทย ตอบเป็น JSON ที่ถูกต้องตาม schema เท่านั้น ออกแบบวิธีการวัดและประเมินผลประจำสัปดาห์ให้สอดคล้องตรงกับ LO หัวข้อการสอน และสัดส่วนการประเมินของรายวิชาอย่างเป็นรูปธรรมและวัดผลได้จริง';

  const prompt = `กรุณาเขียน **"วิธีการวัดและประเมินผล"** (ร่วมกับกิจกรรม/งานที่สอดคล้อง) สำหรับใส่ลงในช่อง **"กิจกรรม / งาน / การประเมิน"** ของตาราง **"3. แผนการเรียนและหัวข้อรายสัปดาห์"** ในขั้นตอนที่ 2 (Course Schedule) ให้ครบทุกสัปดาห์ โดยยึดตามแนวปฏิบัติต่อไปนี้:

${OBE_ASSESSMENT_GUIDELINE_RULES}

ข้อมูลรายวิชา:
- รหัสและชื่อรายวิชา: ${normalized.courseInfo.courseCode || '-'} ${normalized.courseInfo.courseTitleTh || ''} ${normalized.courseInfo.courseTitleEn ? `(${normalized.courseInfo.courseTitleEn})` : ''}
- คำอธิบายรายวิชา: ${normalized.courseDescription || '-'}

CLOs ของรายวิชา:
${closSummary || '- อ้างอิงจาก LO ประจำสัปดาห์ด้านล่าง'}

สัดส่วนและรายการวัดประเมินผลของรายวิชา:
${gradingSummary}

ตาราง "3. แผนการเรียนและหัวข้อรายสัปดาห์" ปัจจุบัน (${schedule.length} สัปดาห์):
${weeksSummary}

ข้อกำหนดในการเขียนวิธีการวัดและประเมินผลแต่ละสัปดาห์:
1. สร้างครบทุกสัปดาห์ตั้งแต่ weekIndex=0 ถึง weekIndex=${schedule.length - 1} ห้ามข้ามสัปดาห์ใด
2. ใน \`activitiesText\`: คงสาระกิจกรรมหรือชิ้นงานเดิมจากเอกสารไว้ (ถ้ามีและดีอยู่แล้ว) และระบุกิจกรรมการเรียนรู้เชิงรุก (Active Learning) ที่สอดคล้องกับหัวข้อและ LO ประจำสัปดาห์อย่างกระชับชัดเจน (ห้ามใส่คำนำหน้า "กิจกรรม/งาน:" ซ้ำในฟิลด์นี้)
3. ใน \`assessmentText\`: เขียนวิธีการวัดและประเมินผลอย่างเฉพาะเจาะจงตามหลัก Constructive Alignment (ห้ามใส่คำนำหน้า "การวัดและประเมินผล:" ซ้ำในฟิลด์นี้):
   - สัปดาห์การเรียนการสอนปกติ: ใช้ **Formative assessment** ที่หลากหลายและเหมาะกับโดเมนของ LO (เช่น Cognitive → Quiz/Essay/Concept Map/Diagram/Case Analysis; Psychomotor → ตรวจชิ้นงานปฏิบัติการ/สาธิต/ทดลอง; Affective → อภิปรายกลุ่ม/Debate/Peer review/การสะท้อนคิด) พร้อมระบุเครื่องมือ/เกณฑ์ให้คะแนนชัดเจน (Rubric scoring / ระบบ 0-1 / Rating scale)
   - สัปดาห์สอบกลางภาค สอบปลายภาค หรือส่ง/นำเสนอโครงงานหลัก: ใช้ **Summative assessment** (หรือ Formative & Summative) ที่เชื่อมโยงกับสัดส่วนคะแนนของรายวิชาและระบุรูปแบบข้อสอบ/เกณฑ์ Rubric ชัดเจน
4. ระบุ \`assessmentType\` เป็นเพียงหนึ่งในสามค่า: \`"Formative"\`, \`"Summative"\`, หรือ \`"Formative & Summative"\`
5. ระบุ \`methodCategory\` และ \`scoringTool\` ให้สั้น กระชับ และตรงตามแนวปฏิบัติ (เช่น \`"Written (Quiz)"\`, \`"Visual Tools (Concept Map)"\`, \`"Oral (Group Discussion)"\`, \`"Performance / Lab"\`, \`"Summative Exam"\` และ \`"Rubric scoring"\`, \`"ระบบ 0-1"\`, \`"Rating scale"\`)`;

  try {
    const result = await generateJsonWithFallback<{
      summaryNote?: string;
      items?: Array<{
        weekIndex: number;
        activitiesText?: string;
        assessmentType?: string;
        methodCategory?: string;
        scoringTool?: string;
        assessmentText?: string;
      }>;
    }>(
      ai,
      [],
      prompt,
      syllabusAssessmentSchema,
      (msg) => options?.onStage?.(`เขียนวิธีการวัดและประเมินผล: ${msg}`),
      systemInstruction
    );

    let updatedWeeks = 0;
    for (const item of result?.items || []) {
      const idx = item.weekIndex;
      if (typeof idx !== 'number' || idx < 0 || idx >= schedule.length) continue;

      const activitiesText = (item.activitiesText || '')
        .replace(/^\s*กิจกรรม\s*\/?\s*งาน\s*:\s*/u, '')
        .trim();
      const assessmentText = (item.assessmentText || '')
        .replace(/^\s*(?:วิธีการวัดและประเมินผล|การวัดและประเมินผล)\s*:\s*/u, '')
        .trim();
      if (!assessmentText && !activitiesText) continue;

      const rawType = (item.assessmentType || '').trim();
      const assessmentType: SyllabusWeeklyAssessmentDetail['assessmentType'] =
        rawType === 'Summative' || rawType === 'Formative & Summative' ? rawType : 'Formative';
      const methodCategory = (item.methodCategory || '').trim();
      const scoringTool = (item.scoringTool || '').trim();

      const combinedText = formatWeeklyActivityAndAssessment(activitiesText, assessmentText);
      const assessmentDetails: SyllabusWeeklyAssessmentDetail = {
        assessmentType,
        methodCategory,
        scoringTool,
        ...(activitiesText ? { activitiesText } : {}),
        assessmentText: assessmentText || combinedText,
      };

      schedule[idx] = {
        ...schedule[idx],
        activitiesOrAssignments: combinedText,
        assessmentDetails,
        assessmentSource: 'obe_guideline',
      };
      updatedWeeks += 1;
    }

    if (updatedWeeks === 0) {
      throw new Error('โมเดลไม่สามารถเขียนวิธีการวัดและประเมินผลประจำสัปดาห์ได้ กรุณาลองใหม่อีกครั้ง');
    }

    const cleanBaseSummary = (normalized.extractionSummary || '')
      .replace(/\s*\(ออกแบบวิธีการวัดและประเมินผล[^)]*\)\s*$/g, '')
      .trim();
    const note =
      result?.summaryNote?.trim() ||
      `ออกแบบวิธีการวัดและประเมินผลครบ ${updatedWeeks} สัปดาห์ (Formative/Summative · Rubric/0-1/Rating scale)`;
    normalized.extractionSummary = cleanBaseSummary
      ? `${cleanBaseSummary} (ออกแบบวิธีการวัดและประเมินผล: ${note})`
      : `ออกแบบวิธีการวัดและประเมินผล: ${note}`;

    return synthesizeSyllabusRelationships(normalized);
  } catch (err) {
    const parsed = parseGeminiError(err);
    const error = new Error(parsed.message) as Error & { statusCode?: number };
    error.statusCode = parsed.status;
    throw error;
  }
}

const syllabusSubtopicCloLoSloBatchSchema = {
  type: Type.OBJECT,
  required: ['weeks'],
  properties: {
    weeks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['weekIndex', 'subtopicEntries', 'report'],
        properties: {
          weekIndex: {
            type: Type.INTEGER,
            description: 'ดัชนีของสัปดาห์ (ตรงกับ weekIndex ที่ระบุในอินพุต)',
          },
          subtopicEntries: {
            type: Type.ARRAY,
            description:
              'รายการแยกตามรายหัวข้อย่อยประจำสัปดาห์ (1 ออบเจ็กต์ต่อ 1 หัวข้อย่อย) หากสัปดาห์นั้นมีหัวข้อย่อยเดิมต้องแจกแจงให้ครบทุกข้อ หากไม่มีหัวข้อย่อยเดิมให้แตกจากหัวข้อหลักอย่างเหมาะสม',
            items: {
              type: Type.OBJECT,
              required: [
                'subtopic',
                'clos',
                'los',
                'slos',
                'assessmentMethod',
                'assessmentEvidence',
                'activitiesAndAssessment',
              ],
              properties: {
                subtopic: {
                  type: Type.STRING,
                  description: 'ชื่อหัวข้อย่อยประจำสัปดาห์ เช่น "1.1 แนวคิดพื้นฐาน..."',
                },
                clos: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description:
                    'CLO จากเอกสาร มคอ. ที่เชื่อมโยงกับหัวข้อย่อยนี้ (คัดลอกรหัสและข้อความเดิมห้ามแก้ไขคำ หากไม่เชื่อมโยงโดยตรงให้ใส่ ["ไม่เชื่อมโยงโดยตรงในหัวข้อนี้"])',
                },
                los: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description:
                    'LO ของหัวข้อย่อย/หัวข้อนี้ที่สนับสนุน CLO ที่เกี่ยวข้องจริง (รูปแบบ "LOx: เมื่อสิ้นสุดการเรียนหัวข้อนี้ นักศึกษาสามารถ... (สนับสนุน CLO...)" หรือข้อความ LO ที่วัดผลได้)',
                },
                slos: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description:
                    'SLO ย่อยที่เฉพาะเจาะจง สังเกตได้ และประเมินได้ เช่น ["SLO 1.1: ระบุ...", "SLO 1.2: เปรียบเทียบ...", "SLO 1.3: วิเคราะห์..."] (หลีกเลี่ยงคำกว้างๆ เช่น รู้ เข้าใจ)',
                },
                assessmentMethod: {
                  type: Type.STRING,
                  description:
                    'วิธีประเมินที่สอดคล้องกับสิ่งที่ SLO ต้องการวัด เช่น แบบทดสอบ ใบงาน การวิเคราะห์กรณีศึกษา การนำเสนอ การสังเกตการปฏิบัติ หรือชิ้นงาน',
                },
                assessmentEvidence: {
                  type: Type.STRING,
                  description:
                    'หลักฐานหรือเกณฑ์เบื้องต้นที่ใช้พิจารณาว่าผู้เรียนบรรลุ SLO หรือไม่ เช่น เกณฑ์ Rubric ผ่านระดับร้อยละ 70 ขึ้นไป / ตอบถูกอย่างน้อย 80%',
                },
                activitiesAndAssessment: {
                  type: Type.STRING,
                  description:
                    'สรุปกิจกรรม/งาน + วิธีประเมินที่เหมาะสม + หลักฐาน/เกณฑ์เบื้องต้น สำหรับแสดงในช่อง "กิจกรรม / งาน / การประเมิน" ของหัวข้อย่อยนี้',
                },
              },
            },
          },
          report: {
            type: Type.OBJECT,
            description: 'รายงานการวิเคราะห์ครบทั้ง 6 หัวข้อสำหรับสัปดาห์นี้ตามรูปแบบที่กำหนด',
            required: [
              'assumptionsAndScope',
              'cloLoLinks',
              'topicLos',
              'sloTable',
              'applicationSummary',
              'additionalSuggestions',
            ],
            properties: {
              assumptionsAndScope: {
                type: Type.STRING,
                description:
                  '## 1. ข้อสมมติฐานและขอบเขต — ระบุความหมายของ LO/SLO ที่ใช้ (LO = ผลลัพธ์ของหัวข้อ/หน่วยการเรียน, SLO = ผลลัพธ์ย่อยที่เฉพาะเจาะจงกว่า) และข้อจำกัดของหัวข้อหากมี',
              },
              cloLoLinks: {
                type: Type.ARRAY,
                description: '## 2. ตารางความเชื่อมโยง CLO กับ LO — ครบทุก CLO จาก มคอ. โดยคงข้อความ CLO เดิมทั้งหมด',
                items: {
                  type: Type.OBJECT,
                  required: ['cloOriginal', 'supportingLo', 'alignmentLevel', 'rationale'],
                  properties: {
                    cloOriginal: {
                      type: Type.STRING,
                      description: 'CLO จาก มคอ. (คงข้อความเดิมทุกตัวอักษร ห้ามแก้ไข)',
                    },
                    supportingLo: {
                      type: Type.STRING,
                      description: 'LO ที่สนับสนุน (หากไม่เชื่อมโยงให้ระบุ "ไม่เชื่อมโยงโดยตรงในหัวข้อนี้")',
                    },
                    alignmentLevel: {
                      type: Type.STRING,
                      description: 'ระบุเพียงหนึ่งในสามค่า: "โดยตรง", "ทางอ้อม", หรือ "ไม่เชื่อมโยงโดยตรง"',
                    },
                    rationale: {
                      type: Type.STRING,
                      description: 'เหตุผลประกอบความเชื่อมโยง',
                    },
                  },
                },
              },
              topicLos: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  '## 3. LO ของหัวข้อ — เขียนในรูปแบบ "เมื่อสิ้นสุดการเรียนหัวข้อนี้ นักศึกษาสามารถ..." เรียงลำดับจากความรู้พื้นฐานไปสู่การประยุกต์ใช้ พร้อมระบุ CLO ที่สนับสนุนไว้ท้ายข้อ',
              },
              sloTable: {
                type: Type.ARRAY,
                description: '## 4. ตัวอย่าง SLO ที่สอดคล้องกับ LO (เช่น LO1 มี SLO 1.1, 1.2, 1.3)',
                items: {
                  type: Type.OBJECT,
                  required: ['lo', 'slo', 'assessmentMethod', 'evidenceOrCriteria'],
                  properties: {
                    lo: { type: Type.STRING },
                    slo: { type: Type.STRING },
                    assessmentMethod: { type: Type.STRING },
                    evidenceOrCriteria: { type: Type.STRING },
                  },
                },
              },
              applicationSummary: {
                type: Type.STRING,
                description:
                  '## 5. สรุปการนำไปใช้ — สรุปสั้นๆ ว่า LO และ SLO ข้อใดเหมาะใช้กับหัวข้อนี้ และ CLO ข้อใดควรไปประเมินในหัวข้อหรือหน่วยการเรียนอื่น',
              },
              additionalSuggestions: {
                type: Type.STRING,
                description:
                  '## 6. ข้อเสนอแนะเพิ่มเติม — เสนอเฉพาะข้อเสนอแนะที่ช่วยให้ผลลัพธ์ชัดเจนหรือประเมินได้ดีขึ้น โดยแยกออกจาก CLO เดิมอย่างชัดเจน',
              },
            },
          },
        },
      },
    },
  },
};

function resolveVerbatimCloText(
  rawClo: string,
  canonicalClos: Array<{ code: string; description: string; full: string }>
): string {
  const trimmed = rawClo.trim();
  if (!trimmed) return '';
  if (/ไม่เชื่อมโยงโดยตรง/u.test(trimmed)) {
    return 'ไม่เชื่อมโยงโดยตรงในหัวข้อนี้';
  }
  if (canonicalClos.length === 0) return trimmed;
  const lower = trimmed.toLowerCase();
  for (const c of canonicalClos) {
    const codeNorm = c.code.toLowerCase().replace(/\s+/g, '');
    const rawCompact = lower.replace(/\s+/g, '');
    if (
      codeNorm &&
      (rawCompact === codeNorm ||
        rawCompact.startsWith(`${codeNorm}:`) ||
        rawCompact.startsWith(`${codeNorm}-`) ||
        rawCompact.startsWith(`${codeNorm}(`) ||
        new RegExp(`\\b${codeNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(rawCompact))
    ) {
      return c.full;
    }
  }
  return trimmed;
}

function resolveWeekTqfClos(
  tqfWeek: TqfWeeklyPlanItem | undefined,
  scheduleWeek: SyllabusExtractedData['weeklySchedule'][number] | undefined,
  canonicalClos: Array<{ code: string; description: string; full: string }>
): {
  matchedClos: Array<{ code: string; description: string; full: string }>;
  rawWeeklyOutcomes: string[];
} {
  const rawWeeklyOutcomes = Array.from(
    new Set(
      [
        ...(tqfWeek?.learningOutcomes || []),
        ...(scheduleWeek?.learningOutcomes || []),
      ]
        .map((x) => String(x || '').trim())
        .filter(Boolean)
    )
  );

  const matchedClos: Array<{ code: string; description: string; full: string }> = [];
  const combinedText = [
    ...rawWeeklyOutcomes,
    tqfWeek?.topic || '',
    scheduleWeek?.topics || '',
  ]
    .join(' ')
    .toLowerCase();
  const compactText = combinedText.replace(/\s+/g, '');

  for (const c of canonicalClos) {
    const codeNorm = c.code.toLowerCase().replace(/\s+/g, '');
    if (
      codeNorm &&
      new RegExp(`(?:^|[^a-z0-9])${codeNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^0-9])`, 'i').test(
        compactText
      )
    ) {
      matchedClos.push(c);
    }
  }

  return { matchedClos, rawWeeklyOutcomes };
}

export async function generateSyllabusSubtopicCloLoSlo(
  syllabusData: SyllabusExtractedData,
  options?: {
    tqfClos?: TqfCloItem[];
    tqfWeeklyPlan?: TqfWeeklyPlanItem[];
    tqfAssessmentPlan?: TqfAssessmentItem[];
    weekIndex?: number;
    forceMinThreeSubtopics?: boolean;
    onStage?: (stage: string) => void;
  }
): Promise<SyllabusExtractedData> {
  const ai = getAiClient();
  const normalized = normalizeSyllabusData(syllabusData);
  const schedule = normalized.weeklySchedule;

  if (!Array.isArray(schedule) || schedule.length === 0) {
    const error = new Error(
      'ไม่พบรายการสัปดาห์ในตาราง "3. แผนการเรียนและหัวข้อรายสัปดาห์" สำหรับวิเคราะห์รายหัวข้อย่อย'
    ) as Error & { statusCode?: number };
    error.statusCode = 400;
    throw error;
  }

  const canonicalClos: Array<{ code: string; description: string; full: string }> = [];
  if (options?.tqfClos && options.tqfClos.length > 0) {
    options.tqfClos.forEach((c, idx) => {
      const code = (c.code || `CLO${idx + 1}`).trim();
      const description = (c.description || '').trim();
      const full = description ? `${code}: ${description}` : code;
      if (full) canonicalClos.push({ code, description, full });
    });
  } else if (normalized.learningOutcomes.length > 0) {
    normalized.learningOutcomes.forEach((lo, idx) => {
      const code = (lo.code || `CLO${idx + 1}`).trim();
      const description = (lo.description || '').trim();
      const full = description ? `${code}: ${description}` : code;
      if (full) canonicalClos.push({ code, description, full });
    });
  }

  const cloListFormatted =
    canonicalClos.length > 0
      ? canonicalClos.map((c, idx) => `  ${idx + 1}. ${c.full}`).join('\n')
      : '  (ยังไม่ได้ระบุ CLO จาก มคอ. ในระบบ — ให้ระบุข้อสมมติฐานไว้ในหัวข้อ 1 และออกแบบ LO/SLO อ้างอิงจากคำอธิบายรายวิชา)';

  const courseName = [
    normalized.courseInfo.courseCode,
    normalized.courseInfo.courseTitleTh,
    normalized.courseInfo.courseTitleEn ? `(${normalized.courseInfo.courseTitleEn})` : '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim() || 'รายวิชาระดับอุดมศึกษา';

  const targetIndices: number[] =
    typeof options?.weekIndex === 'number' &&
    options.weekIndex >= 0 &&
    options.weekIndex < schedule.length
      ? [options.weekIndex]
      : schedule.map((_, idx) => idx);

  const gradingHint =
    normalized.gradingAndEvaluation.components.length > 0
      ? normalized.gradingAndEvaluation.components
          .map((c) => `${c.item} (${c.percentageText || '-'})`)
          .join(', ')
      : options?.tqfAssessmentPlan && options.tqfAssessmentPlan.length > 0
        ? options.tqfAssessmentPlan
            .map((a) => `${a.assessmentMethod} (${a.percentageText || '-'})`)
            .join(', ')
        : 'ไม่ระบุ';

  const systemInstruction = `คุณเป็นผู้เชี่ยวชาญด้านการออกแบบผลลัพธ์การเรียนรู้และการวัดประเมินผลในระดับอุดมศึกษา ตอบเป็น JSON ที่ถูกต้องตาม schema เท่านั้น โดยนำข้อมูลจาก มคอ. แผนการสอนรายสัปดาห์ มาวิเคราะห์เป็นรายหัวข้อ และสร้างหัวข้อเนื้อหาการสอนอย่างน้อย 3 หัวข้อต่อสัปดาห์ พร้อมทั้ง LO ที่มีความสัมพันธ์ตรงตาม CLO ของสัปดาห์นั้นตาม มคอ. ห้ามสร้าง แก้ไข หรือตีความ CLO ใหม่เอง เว้นแต่จะแยกข้อเสนอแนะไว้ในหัวข้อ "ข้อเสนอแนะเพิ่มเติม" อย่างชัดเจน`;

  const BATCH_SIZE = 4;
  const batches: number[][] = [];
  for (let i = 0; i < targetIndices.length; i += BATCH_SIZE) {
    batches.push(targetIndices.slice(i, i + BATCH_SIZE));
  }

  let updatedWeeks = 0;

  try {
    for (let bIdx = 0; bIdx < batches.length; bIdx++) {
      const batchIndices = batches[bIdx];
      const firstWeekLabel = schedule[batchIndices[0]]?.week || `สัปดาห์ที่ ${batchIndices[0] + 1}`;
      const lastWeekLabel =
        schedule[batchIndices[batchIndices.length - 1]]?.week ||
        `สัปดาห์ที่ ${batchIndices[batchIndices.length - 1] + 1}`;

      options?.onStage?.(
        batches.length > 1
          ? `กำลังวิเคราะห์แผนการสอน มคอ. และสร้างหัวข้อเนื้อหาการสอน (≥3 หัวข้อย่อย/สัปดาห์ + LO ตรงตาม CLO) ${firstWeekLabel}–${lastWeekLabel} (ชุดที่ ${bIdx + 1}/${batches.length})...`
          : `กำลังวิเคราะห์แผนการสอน มคอ. และสร้างหัวข้อเนื้อหาการสอน (≥3 หัวข้อย่อย/สัปดาห์ + LO ตรงตาม CLO) ${firstWeekLabel}...`
      );

      const batchWeeksText = batchIndices
        .map((idx) => {
          const w = schedule[idx];
          const tqfMatch = options?.tqfWeeklyPlan?.[idx];
          const mainTopic = (w.topics || tqfMatch?.topic || '').trim() || `หัวข้อการสอนสัปดาห์ที่ ${idx + 1}`;
          const existingSubs =
            !options?.forceMinThreeSubtopics &&
            w.subtopicEntries &&
            w.subtopicEntries.length >= 3
              ? w.subtopicEntries.map((s) => s.subtopic).filter(Boolean)
              : !options?.forceMinThreeSubtopics && (w.subtopics || []).filter(Boolean).length >= 3
                ? (w.subtopics || []).filter(Boolean)
                : [];
          const { matchedClos, rawWeeklyOutcomes } = resolveWeekTqfClos(tqfMatch, w, canonicalClos);
          const weekCloSummary =
            matchedClos.length > 0
              ? matchedClos.map((c) => c.full).join(' | ')
              : rawWeeklyOutcomes.length > 0
                ? rawWeeklyOutcomes.join(' | ')
                : canonicalClos.length > 0
                  ? `(พิจารณาเลือก CLO จากรายการ CLO ของ มคอ. ที่ตรงกับหัวข้อสัปดาห์ที่ ${idx + 1} ที่สุด)`
                  : '(อ้างอิงตามคำอธิบายรายวิชาและแผนการสอน มคอ.)';
          const hoursText = tqfMatch?.hours ? `${tqfMatch.hours} ชั่วโมง/สัปดาห์` : 'ตามตารางรายสัปดาห์';
          return [
            `weekIndex=${idx} | ${w.week} (${w.dateRange || '-'}) | ระยะเวลาเรียน: ${hoursText}`,
            `  หัวข้อหลักจากแผนการสอน มคอ.: ${mainTopic}`,
            `  CLO และผลลัพธ์การเรียนรู้ประจำสัปดาห์นี้ตาม มคอ.: ${weekCloSummary}`,
            `  หัวข้อย่อยเนื้อหาการสอน: ${
              existingSubs.length >= 3
                ? existingSubs.join(' | ')
                : `(ให้วิเคราะห์หัวข้อหลัก "${mainTopic}" จากแผนการสอน มคอ. แล้วแตกเป็นหัวข้อเนื้อหาการสอนย่อยอย่างน้อย 3 หัวข้อต่อสัปดาห์ เช่น "${idx + 1}.1 ...", "${idx + 1}.2 ...", "${idx + 1}.3 ...")`
            }`,
            `  กิจกรรม/สื่อจาก มคอ. หรือ Schedule เดิม: ${tqfMatch?.activitiesAndMedia || w.activitiesOrAssignments || '-'}`,
            `  เอกสารอ่านประกอบ: ${w.readings || '-'}`,
          ].join('\n');
        })
        .join('\n\n');

      const prompt = `คุณเป็นผู้เชี่ยวชาญด้านการออกแบบผลลัพธ์การเรียนรู้และการวัดประเมินผลในระดับอุดมศึกษา

ช่วยวิเคราะห์ข้อมูลจาก **แผนการสอนรายสัปดาห์ในเอกสาร มคอ.3** เป็นรายหัวข้อ แล้วสร้าง **หัวข้อเนื้อหาการสอนย่อยอย่างน้อย 3 หัวข้อต่อสัปดาห์** พร้อมทั้งออกแบบ **LO (Learning Outcome)**, **SLO (Specific Learning Outcome)** และวิธีประเมินผล โดยให้ **LO มีความสัมพันธ์ตรงตาม CLO ของสัปดาห์นั้นตาม มคอ.** อย่างเคร่งครัด
CLO เหล่านี้คัดลอกมาจากเอกสาร มคอ. ของรายวิชา ห้ามสร้าง แก้ไข หรือตีความ CLO ใหม่เอง เว้นแต่จะแยกข้อเสนอแนะไว้ในหัวข้อ “ข้อเสนอแนะเพิ่มเติม” อย่างชัดเจน

ข้อมูลรายวิชาและหัวข้อ:
- ชื่อรายวิชา: ${courseName}
- คณะ/สาขาวิชา: ${normalized.courseInfo.facultyOrDepartment || 'ระดับอุดมศึกษา'}
- หน่วยกิต: ${normalized.courseInfo.credits || 'ไม่ระบุ'}
- คำอธิบายรายวิชา: ${normalized.courseDescription || 'ไม่ระบุ'}
- เกณฑ์การประเมินภาพรวมรายวิชา: ${gradingHint}
- CLO จากเอกสาร มคอ. (คงข้อความเดิมทุกตัวอักษร ห้ามแก้ไข):
${cloListFormatted}
- ข้อกำหนดหรือแนวทางของสถาบันเกี่ยวกับ LO/SLO: ไม่ได้ระบุเฉพาะเจาะจง ให้ใช้ความหมายทั่วไป (LO = ผลลัพธ์ของหัวข้อ/หน่วยการเรียน, SLO = ผลลัพธ์ย่อยที่เฉพาะเจาะจงกว่า) และแจ้งข้อสมมติฐานอย่างชัดเจน

หลักการในการออกแบบ (ปฏิบัติตามครบทั้ง 10 ข้อ):
1. ใช้ CLO ตามที่ผู้ใช้ให้มาเป็นผลลัพธ์ระดับรายวิชา ห้ามเปลี่ยนถ้อยคำในส่วนการวิเคราะห์ความเชื่อมโยง
2. ออกแบบ LO ให้เป็นผลลัพธ์ของหัวข้อหรือหน่วยการเรียนรู้ โดยต้องมีความสัมพันธ์ตรงตาม CLO ของสัปดาห์นั้นตามที่ระบุไว้ในแผนการสอน มคอ.
3. ออกแบบ SLO ให้เป็นผลลัพธ์ย่อยที่เฉพาะเจาะจง สังเกตได้ และประเมินได้ โดยแต่ละข้อควรสนับสนุน LO อย่างชัดเจน
4. เลือกคำกริยาที่วัดผลได้ เช่น อธิบาย ระบุ จำแนก เปรียบเทียบ วิเคราะห์ คำนวณ จัดทำ หรือปฏิบัติ หลีกเลี่ยงคำกว้าง ๆ เช่น รู้ เข้าใจ หรือมีความรู้ หากไม่มีพฤติกรรมที่ใช้ตรวจสอบได้
5. เสนอวิธีประเมินที่สอดคล้องกับสิ่งที่ SLO ต้องการวัด เช่น แบบทดสอบ ใบงาน การวิเคราะห์กรณีศึกษา การนำเสนอ การสังเกตการปฏิบัติ หรือชิ้นงาน
6. ระบุหลักฐานหรือเกณฑ์เบื้องต้นที่ใช้พิจารณาว่าผู้เรียนบรรลุ SLO หรือไม่
7. หากหัวข้อที่ให้มาไม่ครอบคลุม CLO บางข้อ ให้ระบุว่า “ไม่เชื่อมโยงโดยตรงในหัวข้อนี้” ห้ามฝืนสร้าง LO หรือ SLO ให้ครอบคลุม CLO นั้น
8. หากข้อมูลไม่เพียงพอ ให้ระบุข้อสมมติฐานก่อน แล้วจึงเสนอร่างที่เหมาะสม ห้ามแต่งข้อกำหนดของสถาบันขึ้นเอง
9. ใช้ภาษาไทยเชิงวิชาการที่อ่านง่าย สามารถนำไปปรับใช้ในแผนการสอนได้
10. ใช้ความหมายทั่วไปโดยระบุในข้อสมมติฐานว่า LO เป็นผลลัพธ์ของหัวข้อ/หน่วยการเรียน และ SLO เป็นผลลัพธ์ย่อยที่เฉพาะเจาะจงกว่า

รายการสัปดาห์ที่ต้องวิเคราะห์ในชุดนี้ (ส่งคืนครบทุก weekIndex ในอาร์เรย์ weeks):
${batchWeeksText}

ข้อกำหนดการจัดโครงสร้าง JSON สำหรับแต่ละสัปดาห์ (สำคัญมาก):
1. ใน \`subtopicEntries\`: ต้องวิเคราะห์หัวข้อการสอนของสัปดาห์นั้นจากแผนการสอน มคอ. แล้วสร้าง **หัวข้อเนื้อหาการสอนย่อยอย่างน้อย 3 หัวข้อต่อสัปดาห์** (อย่างน้อย 3 รายการใน \`subtopicEntries\` สำหรับทุกสัปดาห์ เช่น 1.1 ..., 1.2 ..., 1.3 ...):
   - แต่ละหัวข้อย่อยต้องระบุ:
     * \`subtopic\`: ชื่อหัวข้อเนื้อหาการสอนย่อย (ระบุเลขหัวข้อย่อยชัดเจน เช่น "1.1 แนวคิดและหลักการพื้นฐานของ...", "1.2 องค์ประกอบและกระบวนการของ...", "1.3 การประยุกต์ใช้และกรณีศึกษาของ...")
     * \`clos\`: CLO ของสัปดาห์นั้นตาม มคอ. ที่หัวข้อย่อยนี้เชื่อมโยงโดยตรง (คัดลอกข้อความ CLO เดิมจาก มคอ. ห้ามแก้คำ)
     * \`los\`: LO ของหัวข้อย่อยนี้ (1–2 ข้อ ที่มีความสัมพันธ์ตรงตาม CLO ของสัปดาห์นั้นตาม มคอ. เขียนรูปแบบ "LOx.y: เมื่อสิ้นสุดการเรียนหัวข้อนี้ นักศึกษาสามารถ... (สอดคล้องกับ CLO...)" ด้วยคำกริยาที่วัดผลได้)
     * \`slos\`: SLO ย่อยที่เฉพาะเจาะจง 2–3 ข้อ เช่น ["SLO 1.1.1: ...", "SLO 1.1.2: ..."]
     * \`assessmentMethod\`: วิธีประเมินที่เหมาะสมกับพฤติกรรมใน SLO
     * \`assessmentEvidence\`: หลักฐานหรือเกณฑ์เบื้องต้นในการประเมิน
     * \`activitiesAndAssessment\`: สรุปกิจกรรม/งาน + วิธีประเมิน + หลักฐาน/เกณฑ์เบื้องต้น อย่างชัดเจนสำหรับแสดงในช่อง "กิจกรรม / งาน / การประเมิน"
2. ใน \`report\`: จัดทำครบทั้ง 6 หัวข้อสำหรับสัปดาห์นั้น:
   - \`assumptionsAndScope\` (## 1. ข้อสมมติฐานและขอบเขต)
   - \`cloLoLinks\` (## 2. ตารางความเชื่อมโยง CLO กับ LO — ครบทุก CLO จาก มคอ. คงข้อความเดิม ระบุระดับ โดยตรง / ทางอ้อม / ไม่เชื่อมโยงโดยตรง และเหตุผล)
   - \`topicLos\` (## 3. LO ของหัวข้อ — รูปแบบ "เมื่อสิ้นสุดการเรียนหัวข้อนี้ นักศึกษาสามารถ..." เรียงจากพื้นฐานสู่ประยุกต์ + ระบุ CLO ของสัปดาห์นั้นตาม มคอ. ท้ายข้อ)
   - \`sloTable\` (## 4. ตัวอย่าง SLO ที่สอดคล้องกับ LO — LO | SLO เช่น 1.1, 1.2, 1.3 | วิธีประเมินที่เหมาะสม | หลักฐานหรือเกณฑ์เบื้องต้น)
   - \`applicationSummary\` (## 5. สรุปการนำไปใช้)
   - \`additionalSuggestions\` (## 6. ข้อเสนอแนะเพิ่มเติม แยกจาก CLO เดิมอย่างชัดเจน)`;

      const batchResult = await generateJsonWithFallback<{
        weeks?: Array<{
          weekIndex: number;
          subtopicEntries?: Array<{
            subtopic?: string;
            clos?: string[];
            los?: string[];
            slos?: string[];
            assessmentMethod?: string;
            assessmentEvidence?: string;
            activitiesAndAssessment?: string;
          }>;
          report?: {
            assumptionsAndScope?: string;
            cloLoLinks?: Array<{
              cloOriginal?: string;
              supportingLo?: string;
              alignmentLevel?: string;
              rationale?: string;
            }>;
            topicLos?: string[];
            sloTable?: Array<{
              lo?: string;
              slo?: string;
              assessmentMethod?: string;
              evidenceOrCriteria?: string;
            }>;
            applicationSummary?: string;
            additionalSuggestions?: string;
          };
        }>;
      }>(
        ai,
        [],
        prompt,
        syllabusSubtopicCloLoSloBatchSchema,
        (msg) =>
          options?.onStage?.(
            batches.length > 1
              ? `ชุดที่ ${bIdx + 1}/${batches.length} (${firstWeekLabel}–${lastWeekLabel}): ${msg}`
              : `${firstWeekLabel}: ${msg}`
          ),
        systemInstruction
      );

      for (const weekItem of batchResult?.weeks || []) {
        const idx = weekItem.weekIndex;
        if (typeof idx !== 'number' || idx < 0 || idx >= schedule.length) continue;

        const tqfMatch = options?.tqfWeeklyPlan?.[idx];
        const { matchedClos } = resolveWeekTqfClos(tqfMatch, schedule[idx], canonicalClos);
        const defaultWeekClos =
          matchedClos.length > 0
            ? matchedClos.map((c) => c.full)
            : canonicalClos.length > 0
              ? [canonicalClos[idx % canonicalClos.length].full]
              : ['ไม่เชื่อมโยงโดยตรงในหัวข้อนี้'];
        const defaultWeekCloCode =
          matchedClos.length > 0
            ? matchedClos.map((c) => c.code).join(', ')
            : canonicalClos.length > 0
              ? canonicalClos[idx % canonicalClos.length].code
              : 'CLO1';
        const baseTopic = (schedule[idx].topics || tqfMatch?.topic || `หัวข้อประจำสัปดาห์ที่ ${idx + 1}`).trim();

        const cleanedEntries: SyllabusSubtopicEntry[] = [];
        for (let sIdx = 0; sIdx < (weekItem.subtopicEntries || []).length; sIdx++) {
          const rawSe = weekItem.subtopicEntries![sIdx];
          const subtopic = (rawSe?.subtopic || '').trim();
          const parsedClos = Array.from(
            new Set(
              (rawSe?.clos || [])
                .map((c) => resolveVerbatimCloText(String(c || ''), canonicalClos))
                .filter(Boolean)
            )
          );
          const clos =
            parsedClos.length > 0 &&
            !(parsedClos.length === 1 && parsedClos[0] === 'ไม่เชื่อมโยงโดยตรงในหัวข้อนี้' && matchedClos.length > 0)
              ? parsedClos
              : defaultWeekClos;
          const los = (rawSe?.los || []).map((l) => String(l || '').trim()).filter(Boolean);
          const slos = (rawSe?.slos || []).map((s) => String(s || '').trim()).filter(Boolean);
          const assessmentMethod = (rawSe?.assessmentMethod || '').trim();
          const assessmentEvidence = (rawSe?.assessmentEvidence || '').trim();
          let activitiesAndAssessment = (rawSe?.activitiesAndAssessment || '').trim();
          if (!activitiesAndAssessment) {
            const parts: string[] = [];
            if (assessmentMethod) parts.push(`วิธีประเมิน: ${assessmentMethod}`);
            if (assessmentEvidence) parts.push(`หลักฐาน/เกณฑ์เบื้องต้น: ${assessmentEvidence}`);
            activitiesAndAssessment = parts.join('\n');
          }

          if (!subtopic && los.length === 0 && slos.length === 0) continue;
          cleanedEntries.push({
            id: `w${idx + 1}-s${sIdx + 1}`,
            subtopic: subtopic || `${idx + 1}.${sIdx + 1} ${baseTopic}`,
            clos,
            los:
              los.length > 0
                ? los
                : [
                    `LO ${idx + 1}.${sIdx + 1}: เมื่อสิ้นสุดการเรียนหัวข้อนี้ นักศึกษาสามารถอธิบายและประยุกต์ใช้เนื้อหาเรื่อง "${
                      subtopic || baseTopic
                    }" ได้อย่างถูกต้อง (สนับสนุน ${defaultWeekCloCode})`,
                  ],
            slos:
              slos.length > 0
                ? slos
                : [
                    `SLO ${idx + 1}.${sIdx + 1}.1: อธิบายแนวคิดและองค์ประกอบสำคัญของ ${subtopic || baseTopic} ได้ถูกต้อง`,
                    `SLO ${idx + 1}.${sIdx + 1}.2: ประยุกต์ใช้ความรู้เรื่อง ${subtopic || baseTopic} ในกรณีศึกษาหรือแบบฝึกหัดได้`,
                  ],
            activitiesAndAssessment:
              activitiesAndAssessment ||
              tqfMatch?.activitiesAndMedia ||
              schedule[idx].activitiesOrAssignments ||
              'บรรยายเชิงรุก อภิปรายกรณีศึกษา และประเมินจากใบงาน/การนำเสนอตามเกณฑ์ Rubric',
            ...(assessmentMethod ? { assessmentMethod } : {}),
            ...(assessmentEvidence ? { assessmentEvidence } : {}),
          });
        }

        // Guarantee at least 3 subtopics per week aligned with that week's CLO from มคอ.3
        const aspectTemplates = [
          {
            suffix: 'แนวคิด ทฤษฎี และหลักการพื้นฐาน',
            verb: 'อธิบายและจำแนกแนวคิดหลักของ',
          },
          {
            suffix: 'องค์ประกอบ กระบวนการ และการวิเคราะห์เชิงลึก',
            verb: 'วิเคราะห์องค์ประกอบและกระบวนการของ',
          },
          {
            suffix: 'การประยุกต์ใช้ กรณีศึกษา และการฝึกปฏิบัติ',
            verb: 'ประยุกต์ใช้และแก้ปัญหาจากกรณีศึกษาเรื่อง',
          },
        ];
        while (cleanedEntries.length < 3) {
          const nextNum = cleanedEntries.length + 1;
          const tpl = aspectTemplates[(nextNum - 1) % aspectTemplates.length];
          const genSubtopic = `${idx + 1}.${nextNum} ${baseTopic} (${tpl.suffix})`;
          cleanedEntries.push({
            id: `w${idx + 1}-s${nextNum}`,
            subtopic: genSubtopic,
            clos: defaultWeekClos,
            los: [
              `LO ${idx + 1}.${nextNum}: เมื่อสิ้นสุดการเรียนหัวข้อนี้ นักศึกษาสามารถ${tpl.verb} "${baseTopic}" ได้อย่างถูกต้องตามหลักวิชาการ (สนับสนุน ${defaultWeekCloCode})`,
            ],
            slos: [
              `SLO ${idx + 1}.${nextNum}.1: ระบุและอธิบายสาระสำคัญของ ${genSubtopic} ได้อย่างถูกต้อง`,
              `SLO ${idx + 1}.${nextNum}.2: วิเคราะห์หรือประยุกต์ใช้ ${genSubtopic} ในสถานการณ์หรือใบงานที่กำหนดได้`,
            ],
            activitiesAndAssessment:
              tqfMatch?.activitiesAndMedia ||
              schedule[idx].activitiesOrAssignments ||
              'วิธีประเมิน: ใบงาน/การวิเคราะห์กรณีศึกษาและการอภิปรายในชั้นเรียน\nหลักฐาน/เกณฑ์เบื้องต้น: ความถูกต้องครบถ้วนของคำตอบและผลงานตามเกณฑ์ Rubric ไม่น้อยกว่าร้อยละ 70',
            assessmentMethod: 'ใบงาน / การวิเคราะห์กรณีศึกษา / การซักถามและอภิปราย',
            assessmentEvidence: 'ผลงานใบงานและผลการประเมินตามเกณฑ์ Rubric ผ่านเกณฑ์ร้อยละ 70 ขึ้นไป',
          });
        }

        const rawRep = weekItem.report;
        const report: SyllabusWeekCloLoSloReport | undefined = rawRep
          ? {
              assumptionsAndScope: (rawRep.assumptionsAndScope || '').trim(),
              cloLoLinks: (rawRep.cloLoLinks || [])
                .map((l) => {
                  const rawLvl = (l?.alignmentLevel || '').trim();
                  const alignmentLevel: 'โดยตรง' | 'ทางอ้อม' | 'ไม่เชื่อมโยงโดยตรง' =
                    rawLvl === 'โดยตรง' || rawLvl === 'ทางอ้อม'
                      ? rawLvl
                      : 'ไม่เชื่อมโยงโดยตรง';
                  return {
                    cloOriginal: resolveVerbatimCloText(l?.cloOriginal || '', canonicalClos),
                    supportingLo: (l?.supportingLo || '').trim() || 'ไม่เชื่อมโยงโดยตรงในหัวข้อนี้',
                    alignmentLevel,
                    rationale: (l?.rationale || '').trim(),
                  };
                })
                .filter((l) => l.cloOriginal !== ''),
              topicLos: (rawRep.topicLos || []).map((t) => String(t || '').trim()).filter(Boolean),
              sloTable: (rawRep.sloTable || [])
                .map((r) => ({
                  lo: (r?.lo || '').trim(),
                  slo: (r?.slo || '').trim(),
                  assessmentMethod: (r?.assessmentMethod || '').trim(),
                  evidenceOrCriteria: (r?.evidenceOrCriteria || '').trim(),
                }))
                .filter((r) => r.lo !== '' || r.slo !== ''),
              applicationSummary: (rawRep.applicationSummary || '').trim(),
              additionalSuggestions: (rawRep.additionalSuggestions || '').trim(),
            }
          : undefined;

        const flattenedLos = Array.from(
          new Set(cleanedEntries.flatMap((e) => e.los).filter(Boolean))
        );
        const flattenedSubs = cleanedEntries.map((e) => e.subtopic).filter(Boolean);
        const combinedActivities = cleanedEntries
          .map((e) =>
            cleanedEntries.length > 1
              ? `[${e.subtopic}] ${e.activitiesAndAssessment}`
              : e.activitiesAndAssessment
          )
          .filter(Boolean)
          .join('\n');

        schedule[idx] = {
          ...schedule[idx],
          topics: baseTopic,
          subtopics: flattenedSubs,
          subtopicEntries: cleanedEntries,
          ...(report ? { cloLoSloReport: report } : {}),
          learningOutcomes: flattenedLos.length > 0 ? flattenedLos : schedule[idx].learningOutcomes,
          activitiesOrAssignments: combinedActivities || schedule[idx].activitiesOrAssignments,
          loSource: 'obe_guideline',
          assessmentSource: 'obe_guideline',
          customLearningOutcomes: true,
        };
        updatedWeeks += 1;
      }
    }

    if (updatedWeeks === 0) {
      throw new Error(
        'โมเดลไม่สามารถวิเคราะห์รายหัวข้อย่อย (CLO · LO · SLO · การประเมิน) ได้ กรุณาลองใหม่อีกครั้ง'
      );
    }

    const cleanBaseSummary = (normalized.extractionSummary || '')
      .replace(/\s*\(วิเคราะห์รายหัวข้อย่อย CLO–LO–SLO[^)]*\)\s*$/g, '')
      .trim();
    const note = `วิเคราะห์แผนการสอน มคอ. และสร้างหัวข้อเนื้อหาการสอน (≥3 หัวข้อย่อย/สัปดาห์) พร้อม LO ที่ตรงตาม CLO ของสัปดาห์นั้นตาม มคอ. ครบ ${updatedWeeks} สัปดาห์`;
    normalized.extractionSummary = cleanBaseSummary
      ? `${cleanBaseSummary} (วิเคราะห์รายหัวข้อย่อย CLO–LO–SLO: ${note})`
      : `วิเคราะห์รายหัวข้อย่อย CLO–LO–SLO: ${note}`;

    return synthesizeSyllabusRelationships(normalized);
  } catch (err) {
    const parsed = parseGeminiError(err);
    const error = new Error(parsed.message) as Error & { statusCode?: number };
    error.statusCode = parsed.status;
    throw error;
  }
}

export async function generateCourseScheduleFromTqf(options: {
  tqfData: TqfExtractedData;
  syllabusData?: SyllabusExtractedData | null;
  weekIndex?: number;
  onStage?: (stage: string) => void;
}): Promise<SyllabusExtractedData> {
  const { tqfData, syllabusData, weekIndex, onStage } = options;
  const normTqf = normalizeTqfData(tqfData);
  const tqfWeeks = normTqf.teachingAndAssessmentPlan.weeklyPlan;

  if (!Array.isArray(tqfWeeks) || tqfWeeks.length === 0) {
    const error = new Error(
      'ไม่พบข้อมูลแผนการสอนรายสัปดาห์ (หมวดที่ 5.1) ในเอกสาร มคอ.3 กรุณาตรวจสอบข้อมูลในขั้นตอนที่ 1 ก่อน'
    ) as Error & { statusCode?: number };
    error.statusCode = 400;
    throw error;
  }

  onStage?.(
    `กำลังนำข้อมูลแผนการสอนรายสัปดาห์จาก มคอ.3 (${tqfWeeks.length} สัปดาห์) มาเตรียมโครงสร้าง Course Schedule...`
  );

  const existingSyl = syllabusData ? normalizeSyllabusData(syllabusData) : null;
  const defaultInstructor =
    normTqf.generalInfo.lecturers[0] ||
    normTqf.generalInfo.responsibleInstructors[0] ||
    existingSyl?.instructors[0]?.name ||
    '';
  const defaultReading =
    normTqf.learningResources.requiredTextbooks[0] ||
    normTqf.learningResources.importantDocuments[0] ||
    '';

  const seededWeeklySchedule: SyllabusExtractedData['weeklySchedule'] = tqfWeeks.map((tqfW, idx) => {
    const existingW = existingSyl?.weeklySchedule[idx];
    return {
      week: tqfW.week || existingW?.week || `สัปดาห์ที่ ${idx + 1}`,
      dateRange: existingW?.dateRange || '',
      topics: (tqfW.topic || existingW?.topics || `หัวข้อประจำสัปดาห์ที่ ${idx + 1}`).trim(),
      subtopics: existingW?.subtopics || [],
      subtopicEntries: existingW?.subtopicEntries || [],
      learningOutcomes:
        tqfW.learningOutcomes && tqfW.learningOutcomes.length > 0
          ? [...tqfW.learningOutcomes]
          : existingW?.learningOutcomes || [],
      activitiesOrAssignments:
        tqfW.activitiesAndMedia || existingW?.activitiesOrAssignments || '',
      readings: existingW?.readings || defaultReading,
      instructor: tqfW.instructor || existingW?.instructor || defaultInstructor,
    };
  });

  const baseSyllabus: SyllabusExtractedData = normalizeSyllabusData({
    documentTitle:
      existingSyl?.documentTitle ||
      `Course Schedule รายสัปดาห์ (วิเคราะห์และสร้างจากแผนการสอน มคอ.3 · ${
        normTqf.generalInfo.courseCode || ''
      } ${normTqf.generalInfo.courseTitleTh || ''})`.trim(),
    courseInfo: {
      courseCode: normTqf.generalInfo.courseCode || existingSyl?.courseInfo.courseCode || '',
      courseTitleTh: normTqf.generalInfo.courseTitleTh || existingSyl?.courseInfo.courseTitleTh || '',
      courseTitleEn: normTqf.generalInfo.courseTitleEn || existingSyl?.courseInfo.courseTitleEn || '',
      credits: normTqf.generalInfo.credits || existingSyl?.courseInfo.credits || '',
      semester: existingSyl?.courseInfo.semester || normTqf.generalInfo.semesterAndYear || '',
      academicYear: existingSyl?.courseInfo.academicYear || '',
      facultyOrDepartment:
        normTqf.campusOrFaculty || existingSyl?.courseInfo.facultyOrDepartment || '',
      scheduleTime: existingSyl?.courseInfo.scheduleTime || '',
      classroomOrPlatform:
        normTqf.generalInfo.location || existingSyl?.courseInfo.classroomOrPlatform || '',
      prerequisites:
        normTqf.generalInfo.prerequisites || existingSyl?.courseInfo.prerequisites || '',
    },
    instructors:
      existingSyl && existingSyl.instructors.length > 0
        ? existingSyl.instructors
        : Array.from(
            new Set([
              ...normTqf.generalInfo.lecturers,
              ...normTqf.generalInfo.responsibleInstructors,
            ])
          )
            .filter(Boolean)
            .map((name) => ({
              name,
              role: 'อาจารย์ผู้สอน',
              email: '',
              phoneOrContact: '',
              officeLocation: '',
              officeHours: normTqf.natureAndOperation.consultationHoursPerWeek || '',
            })),
    courseDescription:
      normTqf.aimsAndObjectives.courseDescriptionTh ||
      normTqf.aimsAndObjectives.courseDescriptionEn ||
      existingSyl?.courseDescription ||
      '',
    courseObjectives:
      normTqf.aimsAndObjectives.courseAims.length > 0
        ? [...normTqf.aimsAndObjectives.courseAims]
        : existingSyl?.courseObjectives || [],
    learningOutcomes:
      normTqf.aimsAndObjectives.clos.length > 0
        ? normTqf.aimsAndObjectives.clos.map((c, idx) => ({
            code: c.code || `CLO${idx + 1}`,
            description: c.description,
            ploMapping: c.ploMapping || '',
            teachingMethods: [],
            assessmentMethods: [],
            relatedWeeks: [],
          }))
        : existingSyl?.learningOutcomes || [],
    weeklySchedule: seededWeeklySchedule,
    gradingAndEvaluation:
      existingSyl && existingSyl.gradingAndEvaluation.components.length > 0
        ? existingSyl.gradingAndEvaluation
        : {
            components: normTqf.teachingAndAssessmentPlan.assessmentPlan.map((a, idx) => ({
              item: a.assessmentMethod || `รายการประเมินที่ ${idx + 1}`,
              description: a.learningOutcome ? `วัดผลการเรียนรู้: ${a.learningOutcome}` : '',
              alignedClos: a.learningOutcome ? [a.learningOutcome] : [],
              dueDateOrWeek: a.assessmentWeek || '',
              percentage: a.percentage,
              percentageText:
                a.percentageText || (a.percentage !== null ? `${a.percentage}%` : ''),
            })),
            gradeScale: existingSyl?.gradingAndEvaluation.gradeScale || [],
            evaluationNotes:
              normTqf.teachingAndAssessmentPlan.gradingCriteria ||
              existingSyl?.gradingAndEvaluation.evaluationNotes ||
              '',
          },
    relationshipMappings: existingSyl?.relationshipMappings || [],
    coursePolicies: existingSyl?.coursePolicies || {
      attendancePolicy: '',
      lateSubmissionPolicy: '',
      academicIntegrityPolicy: '',
      aiAndDevicePolicy: '',
      makeupExamPolicy: '',
      otherPolicies: [],
    },
    materialsAndResources:
      existingSyl &&
      (existingSyl.materialsAndResources.requiredTextbooks.length > 0 ||
        existingSyl.materialsAndResources.recommendedReadings.length > 0)
        ? existingSyl.materialsAndResources
        : {
            requiredTextbooks: [...normTqf.learningResources.requiredTextbooks],
            recommendedReadings: [
              ...normTqf.learningResources.importantDocuments,
              ...normTqf.learningResources.recommendedResources,
            ],
            onlinePlatformsAndTools: [],
          },
    additionalSections: existingSyl?.additionalSections || [],
    extractionSummary: `สร้างเนื้อหา Course Schedule รายสัปดาห์จากแผนการสอน มคอ.3 (${tqfWeeks.length} สัปดาห์)`,
  });

  return generateSyllabusSubtopicCloLoSlo(baseSyllabus, {
    tqfClos: normTqf.aimsAndObjectives.clos,
    tqfWeeklyPlan: tqfWeeks,
    tqfAssessmentPlan: normTqf.teachingAndAssessmentPlan.assessmentPlan,
    weekIndex,
    forceMinThreeSubtopics: true,
    onStage,
  });
}

export async function extractSyllabusDocument(
  fileBuffer: Buffer,
  mimeType: string,
  fileName: string,
  onStage?: (stage: string) => void,
  tqfWeeklyPlan?: TqfWeeklyPlanItem[],
  tqfClos?: TqfCloItem[],
  tqfAssessmentPlan?: TqfAssessmentItem[]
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
          .join('\n')}`
      : '';

  try {
    const prompt = `คุณคือผู้เชี่ยวชาญด้านการวิเคราะห์เอกสารประมวลรายวิชา (Course Syllabus) และความสัมพันธ์เชิงโครงสร้าง (Constructive Alignment)
ภารกิจ: ดึงข้อมูลทั้งหมดและความสัมพันธ์ขององค์ประกอบในคอร์สซิลลาบัสที่แนบมาให้ครบถ้วน ชัดเจน ตรงตามเอกสารต้นฉบับ${tqfWeeklyReferenceText}

ข้อกำหนดสำคัญในการสกัดข้อมูลและความสัมพันธ์:
1. อ่านเอกสารทุกหน้า (หรือทุกส่วน) อย่างละเอียดทั้งภาษาไทยและภาษาอังกฤษ
2. ดึงข้อมูลทั่วไปของรายวิชาและข้อมูลอาจารย์ผู้สอนทุกคนโดยแยกให้ตรงช่อง (name, role สั้นๆ, email, phoneOrContact, officeLocation, officeHours)
3. ดึงผลลัพธ์การเรียนรู้ (learningOutcomes / CLOs) พร้อมความสัมพันธ์กับ PLO (ploMapping), วิธีการสอน (teachingMethods), วิธีประเมิน (assessmentMethods) และสัปดาห์ที่สอน (relatedWeeks)
4. ดึงตารางแผนการสอนรายสัปดาห์ (weeklySchedule) แยก 1 รายการต่อ 1 สัปดาห์ให้ครบทุกคอลัมน์ (week สั้นๆ เช่น "สัปดาห์ที่ 1", dateRange, topics คือหัวข้อหลัก, subtopics คืออาร์เรย์หัวข้อย่อยประจำสัปดาห์ที่แจกแจงจากรายละเอียดเนื้อหาในเอกสาร เช่น ["1.1 ...", "1.2 ..."], activitiesOrAssignments, readings, instructor) และระบุ learningOutcomes ของแต่ละสัปดาห์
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
3. weeklySchedule: แยกเป็นรายสัปดาห์ (1 ออบเจ็กต์ต่อ 1 สัปดาห์ หากต้นฉบับรวมช่วงเช่น Week 1-2 ให้แตกเป็น "สัปดาห์ที่ 1" และ "สัปดาห์ที่ 2") โดยแยก week, dateRange, topics (หัวข้อหลัก), subtopics (รายการหัวข้อย่อยประจำสัปดาห์ที่เป็นอาร์เรย์สตริง), activitiesOrAssignments, readings, instructor และ learningOutcomes ให้ครบทุกช่อง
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

    // Automatically analyze per-subtopic CLO / LO / SLO / Assessment + 6-section report for table 3
    if (normalized.weeklySchedule.length > 0) {
      try {
        normalized = await generateSyllabusSubtopicCloLoSlo(normalized, {
          tqfClos,
          tqfWeeklyPlan,
          tqfAssessmentPlan,
          onStage,
        });
      } catch (subtopicErr) {
        console.warn('[extractSyllabusDocument] auto per-subtopic CLO-LO-SLO pass skipped:', subtopicErr);
        normalized = alignSyllabusWithTqfWeeklyLo(normalized, tqfWeeklyPlan);
        normalized = synthesizeSyllabusRelationships(normalized);
      }
    } else {
      normalized = synthesizeSyllabusRelationships(normalized);
    }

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
