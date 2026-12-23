import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { analyzeCloLoSloAlignment } from './server/cloLoSloAnalyzer.ts';
import {
  analyzeAndGenerateTqfClos,
  ensureTqfWeeklyLearningOutcomes,
  extractSyllabusDocument,
  extractTqfDocument,
  generateCourseScheduleFromTqf,
  generateSyllabusObeWeeklyLos,
  generateSyllabusSubtopicCloLoSlo,
  generateSyllabusWeeklyAssessments,
  reanalyzeTqfWeeklyPlanFromClos,
} from './server/extractors.ts';
import { formatGeminiErrorMessage, hasGeminiApiKey } from './server/geminiClient.ts';
import {
  generateSingleIllustration,
  generateTextbookBlueprint,
  generateTextbookChapter,
  generateWeeklyObeAnalysis,
} from './server/textbookGenerator.ts';
import {
  analyzeAndRefineStage6Readability,
  generateStage3CloLoSloMapping,
  generateStage4CourseOutline,
  generateStage6Outline,
  generateStage6Slides,
  generateStage7LessonPlan,
  generateStage8PrePostTest,
  generateStage9ActiveActivity,
  generateStage10VideoPackage,
  parseStage6CustomDocumentWeeks,
  reviseStageContentWithAI,
} from './server/studioGenerator.ts';
import { fetchSafeImageAsDataUrl, searchCc0Images } from './server/cc0Images.ts';
import {
  generateStage6AiIllustration,
  type Stage6AiImageRequest,
} from './server/stage6AiImage.ts';
import {
  ReviewCancelledError,
  runInstructorReviewCycle,
} from './server/instructorReviewer.ts';
import type { InstructorReviewOptions } from './src/types/instructorReview.ts';
import {
  evaluateSingleSlideAndDeckAlignment,
  evaluateSlidesForAudience,
  extractSlidesFromPdfForAudienceCheck,
  reviseSlidesForAudience,
} from './server/audienceComprehensionService.ts';
import type {
  AudienceEvaluateResponse,
  AudienceSlideDraft,
  SlideSimulationResult,
  TargetAudienceProfile,
} from './src/types/audienceComprehension.ts';
import {
  STAGE6_MAX_SLIDES,
  STAGE6_MIN_SLIDES,
  type SlideDesignConfig,
  type SlideOutlineTemplateId,
  type Stage3MappingData,
  type Stage4CourseOutlineData,
  type Stage6SlidesData,
  type Stage8QuestionConfig,
  type StageNumber,
  type SyllabusExtractedData,
  type TextbookBlueprintData,
  type TextbookGeneratedData,
  type TextbookInputConfig,
  type TqfAssessmentItem,
  type TqfCloItem,
  type TqfExtractedData,
  type TqfWeeklyPlanItem,
} from './src/types/studio.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT =
  process.env.NODE_ENV === 'production' ? Number(process.env.PORT) || 3000 : 3000;

const MAX_UPLOAD_BYTES = 31 * 1024 * 1024; // Just under nginx 32M limit

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
  },
});

const optionalSingleFileUpload: express.RequestHandler = (req, res, next) => {
  if (req.is('multipart/form-data')) {
    upload.single('file')(req, res, next);
    return;
  }
  next();
};

interface ResolvedUploadedFile {
  buffer: Buffer;
  mimeType: string;
  originalName: string;
  fileSize: number;
}

function resolveUploadedFile(
  req: express.Request
): { file: ResolvedUploadedFile } | { error: string; status: number } | null {
  if (req.file) {
    const originalName = /[^\u0000-\u00ff]/.test(req.file.originalname)
      ? req.file.originalname
      : Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    return {
      file: {
        buffer: req.file.buffer,
        mimeType: req.file.mimetype || 'application/octet-stream',
        originalName: path.basename(originalName) || 'document',
        fileSize: req.file.size,
      },
    };
  }

  const body = req.body as {
    fileName?: unknown;
    mimeType?: unknown;
    fileBase64?: unknown;
  } | null;

  if (!body || typeof body.fileBase64 !== 'string' || !body.fileBase64.trim()) {
    return null;
  }

  const rawName = typeof body.fileName === 'string' ? body.fileName.trim() : '';
  const safeName = path.basename(rawName.replace(/[\0\r\n]/g, '')).slice(0, 255) || 'document';
  const safeMime =
    typeof body.mimeType === 'string' && body.mimeType.trim()
      ? body.mimeType.trim().slice(0, 150)
      : 'application/octet-stream';

  const cleanedBase64 = body.fileBase64.includes(',')
    ? body.fileBase64.slice(body.fileBase64.indexOf(',') + 1)
    : body.fileBase64;

  const buffer = Buffer.from(cleanedBase64.trim(), 'base64');
  if (buffer.length === 0) {
    return { error: 'ไฟล์ที่ส่งมาไม่มีข้อมูล กรุณาเลือกไฟล์ใหม่อีกครั้ง', status: 400 };
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    return { error: 'ไฟล์มีขนาดใหญ่เกิน 31 MB', status: 413 };
  }

  return {
    file: {
      buffer,
      mimeType: safeMime,
      originalName: safeName,
      fileSize: buffer.length,
    },
  };
}

interface ExtractionJob {
  jobId: string;
  kind: 'tqf' | 'syllabus' | 'textbook' | 'alignment';
  status: 'processing' | 'completed' | 'error';
  stage: string;
  fileName: string;
  fileSize: number;
  createdAt: number;
  extractedAt?: string;
  data?: unknown;
  error?: string;
}

const jobs = new Map<string, ExtractionJob>();
const cancelledJobs = new Set<string>();

function cleanupOldJobs() {
  const finishedCutoff = Date.now() - 30 * 60 * 1000;
  const activeStuckCutoff = Date.now() - 60 * 60 * 1000;
  for (const [id, job] of jobs.entries()) {
    const cutoff = job.status === 'processing' ? activeStuckCutoff : finishedCutoff;
    if (job.createdAt < cutoff) {
      jobs.delete(id);
      cancelledJobs.delete(id);
    }
  }
}

app.use(express.json({ limit: '31mb' }));

// Prevent browsers/proxies from caching API responses or sniffing HTML
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, hasApiKey: hasGeminiApiKey() });
});

app.get('/api/jobs/:jobId', (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'ไม่พบรายการประมวลผลนี้ (อาจหมดอายุแล้ว กรุณาอัปโหลดใหม่อีกครั้ง)' });
    return;
  }
  res.json(job);
});

app.post('/api/jobs/:jobId/cancel', (req, res) => {
  const { jobId } = req.params;
  cancelledJobs.add(jobId);
  const job = jobs.get(jobId);
  if (job && job.status === 'processing') {
    job.status = 'error';
    job.stage = 'ยกเลิกการประมวลผลแล้ว';
    job.error = 'ผู้ใช้ยกเลิกการตรวจและปรับปรุงเนื้อหาแล้ว';
  }
  res.json({ ok: true, jobId, cancelled: true });
});

app.post('/api/extract/tqf', optionalSingleFileUpload, (req, res) => {
  cleanupOldJobs();
  const resolved = resolveUploadedFile(req);
  if (!resolved) {
    res.status(400).json({ error: 'กรุณาอัปโหลดไฟล์ PDF ของ มคอ.' });
    return;
  }
  if ('error' in resolved) {
    res.status(resolved.status).json({ error: resolved.error });
    return;
  }

  const { buffer: fileBuffer, mimeType, originalName, fileSize } = resolved.file;
  const lowerName = originalName.toLowerCase();
  const isPdfOrDocx =
    mimeType === 'application/pdf' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lowerName.endsWith('.pdf') ||
    lowerName.endsWith('.docx');

  if (!isPdfOrDocx) {
    res.status(400).json({ error: 'เอกสาร มคอ. รองรับไฟล์ PDF (.pdf) หรือ Word (.docx) เท่านั้น' });
    return;
  }

  const jobId = crypto.randomUUID();

  const job: ExtractionJob = {
    jobId,
    kind: 'tqf',
    status: 'processing',
    stage: 'รับไฟล์สำเร็จ กำลังเริ่มสกัดข้อมูล มคอ....',
    fileName: originalName,
    fileSize,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  // Run extraction asynchronously so HTTP upload returns immediately (prevents proxy 502/504 timeouts)
  void extractTqfDocument(fileBuffer, mimeType, originalName, (stage) => {
    const current = jobs.get(jobId);
    if (current && current.status === 'processing') {
      current.stage = stage;
    }
  })
    .then((data) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.stage = 'สกัดข้อมูลเสร็จสมบูรณ์';
        current.extractedAt = new Date().toISOString();
        current.data = data;
      }
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'error';
        current.error = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างการดึงข้อมูล มคอ.';
      }
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
    fileName: originalName,
    fileSize,
  });
});

app.post('/api/tqf/ensure-weekly-lo', optionalSingleFileUpload, (req, res) => {
  cleanupOldJobs();

  let tqfData: TqfExtractedData | null = null;
  const rawTqfData = req.body?.tqfData;
  if (rawTqfData && typeof rawTqfData === 'object' && !Array.isArray(rawTqfData)) {
    tqfData = rawTqfData as TqfExtractedData;
  } else if (typeof rawTqfData === 'string' && rawTqfData.trim()) {
    try {
      const parsed = JSON.parse(rawTqfData);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        tqfData = parsed as TqfExtractedData;
      }
    } catch {
      res.status(400).json({ error: 'รูปแบบข้อมูล มคอ.3 ไม่ถูกต้อง (JSON ไม่สมบูรณ์)' });
      return;
    }
  }

  if (
    !tqfData ||
    !tqfData.teachingAndAssessmentPlan ||
    !Array.isArray(tqfData.teachingAndAssessmentPlan.weeklyPlan) ||
    tqfData.teachingAndAssessmentPlan.weeklyPlan.length === 0
  ) {
    res.status(400).json({ error: 'ไม่พบข้อมูลแผนการสอนรายสัปดาห์ใน มคอ.3 สำหรับตรวจสอบ LO ประจำสัปดาห์' });
    return;
  }

  const resolved = resolveUploadedFile(req);
  if (resolved && 'error' in resolved) {
    res.status(resolved.status).json({ error: resolved.error });
    return;
  }

  const uploadedFile = resolved ? resolved.file : undefined;
  const jobId = crypto.randomUUID();
  const job: ExtractionJob = {
    jobId,
    kind: 'tqf',
    status: 'processing',
    stage: uploadedFile
      ? 'กำลังตรวจสอบเอกสาร มคอ.3 ซ้ำเพื่อค้นหา LO ประจำสัปดาห์...'
      : 'กำลังวิเคราะห์และสร้าง CLO ประจำสัปดาห์ตามหลักการ Bloom\'s Taxonomy...',
    fileName: uploadedFile?.originalName || 'tqf_weekly_lo.json',
    fileSize: uploadedFile?.fileSize || 0,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  void ensureTqfWeeklyLearningOutcomes(tqfData, {
    fileBuffer: uploadedFile?.buffer,
    mimeType: uploadedFile?.mimeType,
    fileName: uploadedFile?.originalName,
    onStage: (stage) => {
      const current = jobs.get(jobId);
      if (current && current.status === 'processing') {
        current.stage = stage;
      }
    },
  })
    .then((updated) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.stage = 'ตรวจสอบ LO และสร้าง CLO ประจำสัปดาห์ตาม Bloom\'s Taxonomy เสร็จสมบูรณ์';
        current.extractedAt = new Date().toISOString();
        current.data = updated;
      }
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'error';
        current.error =
          err instanceof Error
            ? err.message
            : 'เกิดข้อผิดพลาดระหว่างตรวจสอบ LO และสร้าง CLO ประจำสัปดาห์';
      }
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
  });
});

app.post('/api/tqf/reanalyze-weekly-from-clos', (req, res) => {
  cleanupOldJobs();

  let tqfData: TqfExtractedData | null = null;
  const rawTqfData = req.body?.tqfData;
  if (rawTqfData && typeof rawTqfData === 'object' && !Array.isArray(rawTqfData)) {
    tqfData = rawTqfData as TqfExtractedData;
  } else if (typeof rawTqfData === 'string' && rawTqfData.trim()) {
    try {
      const parsed = JSON.parse(rawTqfData);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        tqfData = parsed as TqfExtractedData;
      }
    } catch {
      res.status(400).json({ error: 'รูปแบบข้อมูล มคอ.3 ไม่ถูกต้อง (JSON ไม่สมบูรณ์)' });
      return;
    }
  }

  if (
    !tqfData ||
    !tqfData.teachingAndAssessmentPlan ||
    !Array.isArray(tqfData.teachingAndAssessmentPlan.weeklyPlan) ||
    tqfData.teachingAndAssessmentPlan.weeklyPlan.length === 0
  ) {
    res.status(400).json({
      error: 'ไม่พบข้อมูลแผนการสอนรายสัปดาห์ในหมวดที่ 5.1 สำหรับวิเคราะห์ใหม่ตาม CLOs',
    });
    return;
  }

  const cloCount = Array.isArray(tqfData.aimsAndObjectives?.clos)
    ? tqfData.aimsAndObjectives.clos.length
    : 0;
  const jobId = crypto.randomUUID();
  const job: ExtractionJob = {
    jobId,
    kind: 'tqf',
    status: 'processing',
    stage: `กำลังวิเคราะห์หมวดที่ 5.1 ใหม่อีกครั้งให้สอดคล้องกับ CLOs ล่าสุด (${cloCount} ข้อ)...`,
    fileName: 'tqf_section51_reanalysis.json',
    fileSize: 0,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  void reanalyzeTqfWeeklyPlanFromClos(tqfData, {
    onStage: (stage) => {
      const current = jobs.get(jobId);
      if (current && current.status === 'processing') {
        current.stage = stage;
      }
    },
  })
    .then((updated) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.stage = 'วิเคราะห์หมวดที่ 5.1 ใหม่ตาม CLOs เสร็จสมบูรณ์';
        current.extractedAt = new Date().toISOString();
        current.data = updated;
      }
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'error';
        current.error =
          err instanceof Error
            ? err.message
            : 'เกิดข้อผิดพลาดระหว่างวิเคราะห์หมวดที่ 5.1 ใหม่ตาม CLOs';
      }
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
  });
});

app.post('/api/tqf/generate-clos', (req, res) => {
  cleanupOldJobs();

  let tqfData: TqfExtractedData | null = null;
  const rawTqfData = req.body?.tqfData;
  if (rawTqfData && typeof rawTqfData === 'object' && !Array.isArray(rawTqfData)) {
    tqfData = rawTqfData as TqfExtractedData;
  } else if (typeof rawTqfData === 'string' && rawTqfData.trim()) {
    try {
      const parsed = JSON.parse(rawTqfData);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        tqfData = parsed as TqfExtractedData;
      }
    } catch {
      res.status(400).json({ error: 'รูปแบบข้อมูล มคอ.3 ไม่ถูกต้อง (JSON ไม่สมบูรณ์)' });
      return;
    }
  }

  if (!tqfData || typeof tqfData !== 'object') {
    res.status(400).json({
      error: 'ไม่พบข้อมูลเอกสาร มคอ.3 สำหรับวิเคราะห์และสร้าง CLO',
    });
    return;
  }

  const jobId = crypto.randomUUID();
  const job: ExtractionJob = {
    jobId,
    kind: 'tqf',
    status: 'processing',
    stage:
      'กำลังวิเคราะห์คำอธิบายรายวิชา จุดมุ่งหมาย หมวดที่ 4 และแผนการสอน เพื่อสังเคราะห์และสร้าง CLO อัตโนมัติ...',
    fileName: 'tqf_clos_generation.json',
    fileSize: 0,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  void analyzeAndGenerateTqfClos(tqfData, {
    onStage: (stage) => {
      const current = jobs.get(jobId);
      if (current && current.status === 'processing') {
        current.stage = stage;
      }
    },
  })
    .then((updated) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.stage = 'วิเคราะห์และสร้าง CLO ของรายวิชาเสร็จสมบูรณ์';
        current.extractedAt = new Date().toISOString();
        current.data = updated;
      }
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'error';
        current.error =
          err instanceof Error
            ? err.message
            : 'เกิดข้อผิดพลาดระหว่างวิเคราะห์และสร้าง CLO ของรายวิชา';
      }
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
  });
});

app.post('/api/extract/syllabus', optionalSingleFileUpload, (req, res) => {
  cleanupOldJobs();
  const resolved = resolveUploadedFile(req);
  if (!resolved) {
    res.status(400).json({ error: 'กรุณาอัปโหลดไฟล์คอร์สซิลลาบัส' });
    return;
  }
  if ('error' in resolved) {
    res.status(resolved.status).json({ error: resolved.error });
    return;
  }

  const { buffer: fileBuffer, mimeType, originalName, fileSize } = resolved.file;
  const jobId = crypto.randomUUID();

  const job: ExtractionJob = {
    jobId,
    kind: 'syllabus',
    status: 'processing',
    stage: 'รับไฟล์สำเร็จ กำลังเริ่มสกัดข้อมูลคอร์สซิลลาบัส...',
    fileName: originalName,
    fileSize,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  let tqfWeeklyPlan: TqfWeeklyPlanItem[] | undefined;
  const rawTqfWeekly = req.body?.tqfWeeklyPlan;
  if (Array.isArray(rawTqfWeekly)) {
    tqfWeeklyPlan = rawTqfWeekly as TqfWeeklyPlanItem[];
  } else if (typeof rawTqfWeekly === 'string' && rawTqfWeekly.trim()) {
    try {
      const parsed = JSON.parse(rawTqfWeekly);
      if (Array.isArray(parsed)) {
        tqfWeeklyPlan = parsed as TqfWeeklyPlanItem[];
      }
    } catch {
      // Ignore malformed optional reference payload
    }
  }

  let tqfClos: TqfCloItem[] | undefined;
  const rawTqfClos = req.body?.tqfClos;
  if (Array.isArray(rawTqfClos)) {
    tqfClos = rawTqfClos as TqfCloItem[];
  } else if (typeof rawTqfClos === 'string' && rawTqfClos.trim()) {
    try {
      const parsed = JSON.parse(rawTqfClos);
      if (Array.isArray(parsed)) {
        tqfClos = parsed as TqfCloItem[];
      }
    } catch {
      // Ignore malformed optional reference payload
    }
  }

  let tqfAssessmentPlan: TqfAssessmentItem[] | undefined;
  const rawTqfAssessment = req.body?.tqfAssessmentPlan;
  if (Array.isArray(rawTqfAssessment)) {
    tqfAssessmentPlan = rawTqfAssessment as TqfAssessmentItem[];
  } else if (typeof rawTqfAssessment === 'string' && rawTqfAssessment.trim()) {
    try {
      const parsed = JSON.parse(rawTqfAssessment);
      if (Array.isArray(parsed)) {
        tqfAssessmentPlan = parsed as TqfAssessmentItem[];
      }
    } catch {
      // Ignore malformed optional reference payload
    }
  }

  void extractSyllabusDocument(
    fileBuffer,
    mimeType,
    originalName,
    (stage) => {
      const current = jobs.get(jobId);
      if (current && current.status === 'processing') {
        current.stage = stage;
      }
    },
    tqfWeeklyPlan,
    tqfClos,
    tqfAssessmentPlan
  )
    .then((data) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.stage = 'สกัดข้อมูล เขียน LO และวิธีการวัดประเมินผลเสร็จสมบูรณ์';
        current.extractedAt = new Date().toISOString();
        current.data = data;
      }
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'error';
        current.error = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างการดึงข้อมูลคอร์สซิลลาบัส';
      }
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
    fileName: originalName,
    fileSize,
  });
});

app.post('/api/syllabus/generate-obe-lo', (req, res) => {
  cleanupOldJobs();

  const body = req.body as {
    syllabusData?: SyllabusExtractedData | string;
    tqfClos?: TqfCloItem[];
    tqfWeeklyPlan?: TqfWeeklyPlanItem[];
  };

  let syllabusData: SyllabusExtractedData | null = null;
  if (body?.syllabusData && typeof body.syllabusData === 'object' && !Array.isArray(body.syllabusData)) {
    syllabusData = body.syllabusData;
  } else if (typeof body?.syllabusData === 'string' && body.syllabusData.trim()) {
    try {
      const parsed = JSON.parse(body.syllabusData);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        syllabusData = parsed as SyllabusExtractedData;
      }
    } catch {
      res.status(400).json({ error: 'รูปแบบข้อมูล Course Schedule ไม่ถูกต้อง (JSON ไม่สมบูรณ์)' });
      return;
    }
  }

  if (!syllabusData || !Array.isArray(syllabusData.weeklySchedule) || syllabusData.weeklySchedule.length === 0) {
    res.status(400).json({
      error: 'ไม่พบรายการสัปดาห์ในตาราง "3. แผนการเรียนและหัวข้อรายสัปดาห์" สำหรับเขียน LO',
    });
    return;
  }

  const tqfClos = Array.isArray(body?.tqfClos) ? body.tqfClos : undefined;
  const tqfWeeklyPlan = Array.isArray(body?.tqfWeeklyPlan) ? body.tqfWeeklyPlan : undefined;

  const jobId = crypto.randomUUID();
  const job: ExtractionJob = {
    jobId,
    kind: 'syllabus',
    status: 'processing',
    stage: `กำลังเขียน LO ตามแนวปฏิบัติ OBE (${syllabusData.weeklySchedule.length} สัปดาห์)...`,
    fileName: 'syllabus_obe_lo.json',
    fileSize: 0,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  void generateSyllabusObeWeeklyLos(syllabusData, {
    tqfClos,
    tqfWeeklyPlan,
    onStage: (stage) => {
      const current = jobs.get(jobId);
      if (current && current.status === 'processing') {
        current.stage = stage;
      }
    },
  })
    .then((updated) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.stage = 'เขียน LO ประจำสัปดาห์ตามแนวปฏิบัติ OBE เสร็จสมบูรณ์';
        current.extractedAt = new Date().toISOString();
        current.data = updated;
      }
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'error';
        current.error =
          err instanceof Error
            ? err.message
            : 'เกิดข้อผิดพลาดระหว่างเขียน LO ประจำสัปดาห์ตามแนวปฏิบัติ OBE';
      }
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
  });
});

app.post('/api/syllabus/generate-assessments', (req, res) => {
  cleanupOldJobs();

  const body = req.body as {
    syllabusData?: SyllabusExtractedData | string;
    tqfClos?: TqfCloItem[];
    tqfAssessmentPlan?: TqfAssessmentItem[];
  };

  let syllabusData: SyllabusExtractedData | null = null;
  if (body?.syllabusData && typeof body.syllabusData === 'object' && !Array.isArray(body.syllabusData)) {
    syllabusData = body.syllabusData;
  } else if (typeof body?.syllabusData === 'string' && body.syllabusData.trim()) {
    try {
      const parsed = JSON.parse(body.syllabusData);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        syllabusData = parsed as SyllabusExtractedData;
      }
    } catch {
      res.status(400).json({ error: 'รูปแบบข้อมูล Course Schedule ไม่ถูกต้อง (JSON ไม่สมบูรณ์)' });
      return;
    }
  }

  if (!syllabusData || !Array.isArray(syllabusData.weeklySchedule) || syllabusData.weeklySchedule.length === 0) {
    res.status(400).json({
      error: 'ไม่พบรายการสัปดาห์ในตาราง "3. แผนการเรียนและหัวข้อรายสัปดาห์" สำหรับเขียนวิธีการวัดและประเมินผล',
    });
    return;
  }

  const tqfClos = Array.isArray(body?.tqfClos) ? body.tqfClos : undefined;
  const tqfAssessmentPlan = Array.isArray(body?.tqfAssessmentPlan) ? body.tqfAssessmentPlan : undefined;

  const jobId = crypto.randomUUID();
  const job: ExtractionJob = {
    jobId,
    kind: 'syllabus',
    status: 'processing',
    stage: `กำลังเขียนวิธีการวัดและประเมินผล (${syllabusData.weeklySchedule.length} สัปดาห์)...`,
    fileName: 'syllabus_assessments.json',
    fileSize: 0,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  void generateSyllabusWeeklyAssessments(syllabusData, {
    tqfClos,
    tqfAssessmentPlan,
    onStage: (stage) => {
      const current = jobs.get(jobId);
      if (current && current.status === 'processing') {
        current.stage = stage;
      }
    },
  })
    .then((updated) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.stage = 'เขียนวิธีการวัดและประเมินผลประจำสัปดาห์เสร็จสมบูรณ์';
        current.extractedAt = new Date().toISOString();
        current.data = updated;
      }
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'error';
        current.error =
          err instanceof Error
            ? err.message
            : 'เกิดข้อผิดพลาดระหว่างเขียนวิธีการวัดและประเมินผลประจำสัปดาห์';
      }
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
  });
});

app.post('/api/syllabus/generate-subtopic-clo-lo-slo', (req, res) => {
  cleanupOldJobs();
  const body = req.body as {
    syllabusData?: SyllabusExtractedData;
    tqfClos?: TqfCloItem[];
    tqfWeeklyPlan?: TqfWeeklyPlanItem[];
    tqfAssessmentPlan?: TqfAssessmentItem[];
    weekIndex?: number;
  };
  const syllabusData = body?.syllabusData;

  if (
    !syllabusData ||
    !Array.isArray(syllabusData.weeklySchedule) ||
    syllabusData.weeklySchedule.length === 0
  ) {
    res.status(400).json({
      error: 'ไม่พบข้อมูลตาราง "3. แผนการเรียนและหัวข้อรายสัปดาห์" สำหรับวิเคราะห์รายหัวข้อย่อย',
    });
    return;
  }

  const tqfClos = Array.isArray(body?.tqfClos) ? body.tqfClos : undefined;
  const tqfWeeklyPlan = Array.isArray(body?.tqfWeeklyPlan) ? body.tqfWeeklyPlan : undefined;
  const tqfAssessmentPlan = Array.isArray(body?.tqfAssessmentPlan) ? body.tqfAssessmentPlan : undefined;
  const weekIndex =
    typeof body?.weekIndex === 'number' &&
    Number.isInteger(body.weekIndex) &&
    body.weekIndex >= 0 &&
    body.weekIndex < syllabusData.weeklySchedule.length
      ? body.weekIndex
      : undefined;

  const jobId = crypto.randomUUID();
  const targetLabel =
    weekIndex !== undefined
      ? syllabusData.weeklySchedule[weekIndex]?.week || `สัปดาห์ที่ ${weekIndex + 1}`
      : `${syllabusData.weeklySchedule.length} สัปดาห์`;
  const job: ExtractionJob = {
    jobId,
    kind: 'syllabus',
    status: 'processing',
    stage: `กำลังวิเคราะห์รายหัวข้อย่อย (CLO · LO · SLO · วิธีประเมินผล) สำหรับ ${targetLabel}...`,
    fileName: 'syllabus_subtopic_clo_lo_slo.json',
    fileSize: 0,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  void generateSyllabusSubtopicCloLoSlo(syllabusData, {
    tqfClos,
    tqfWeeklyPlan,
    tqfAssessmentPlan,
    weekIndex,
    onStage: (stage) => {
      const current = jobs.get(jobId);
      if (current && current.status === 'processing') {
        current.stage = stage;
      }
    },
  })
    .then((updated) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.stage = 'วิเคราะห์รายหัวข้อย่อย (CLO · LO · SLO · วิธีประเมินผล) เสร็จสมบูรณ์';
        current.extractedAt = new Date().toISOString();
        current.data = updated;
      }
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'error';
        current.error =
          err instanceof Error
            ? err.message
            : 'เกิดข้อผิดพลาดระหว่างวิเคราะห์รายหัวข้อย่อย (CLO · LO · SLO · วิธีประเมินผล)';
      }
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
  });
});

app.post('/api/syllabus/generate-from-tqf', (req, res) => {
  cleanupOldJobs();
  const body = req.body as {
    tqfData?: TqfExtractedData;
    syllabusData?: SyllabusExtractedData | null;
    weekIndex?: number;
  };
  const tqfData = body?.tqfData;
  const syllabusData = body?.syllabusData || null;

  if (
    !tqfData ||
    !tqfData.teachingAndAssessmentPlan ||
    !Array.isArray(tqfData.teachingAndAssessmentPlan.weeklyPlan) ||
    tqfData.teachingAndAssessmentPlan.weeklyPlan.length === 0
  ) {
    res.status(400).json({
      error:
        'ไม่พบข้อมูลแผนการสอนรายสัปดาห์ในเอกสาร มคอ.3 (ขั้นตอนที่ 1) กรุณาอัปโหลดหรือตรวจสอบข้อมูล มคอ.3 ก่อนสร้างเนื้อหา Course Schedule รายสัปดาห์',
    });
    return;
  }

  const weekCount = tqfData.teachingAndAssessmentPlan.weeklyPlan.length;
  const weekIndex =
    typeof body?.weekIndex === 'number' &&
    Number.isInteger(body.weekIndex) &&
    body.weekIndex >= 0 &&
    body.weekIndex < weekCount
      ? body.weekIndex
      : undefined;

  const targetLabel =
    weekIndex !== undefined
      ? tqfData.teachingAndAssessmentPlan.weeklyPlan[weekIndex]?.week || `สัปดาห์ที่ ${weekIndex + 1}`
      : `${weekCount} สัปดาห์`;

  const jobId = crypto.randomUUID();
  const job: ExtractionJob = {
    jobId,
    kind: 'syllabus',
    status: 'processing',
    stage: `กำลังนำแผนการสอนรายสัปดาห์จาก มคอ.3 มาวิเคราะห์เป็นรายหัวข้อ สร้างหัวข้อเนื้อหาการสอนอย่างน้อย 3 หัวข้อต่อสัปดาห์ พร้อม LO ที่ตรงตาม CLO ของสัปดาห์นั้น (${targetLabel})...`,
    fileName: 'syllabus_from_tqf.json',
    fileSize: 0,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  void generateCourseScheduleFromTqf({
    tqfData,
    syllabusData,
    weekIndex,
    onStage: (stage) => {
      const current = jobs.get(jobId);
      if (current && current.status === 'processing') {
        current.stage = stage;
      }
    },
  })
    .then((updated) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.stage =
          'สร้างเนื้อหา Course Schedule รายสัปดาห์จาก มคอ.3 (≥3 หัวข้อย่อย/สัปดาห์ + LO ตรงตาม CLO) เสร็จสมบูรณ์';
        current.extractedAt = new Date().toISOString();
        current.data = updated;
      }
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'error';
        current.error =
          err instanceof Error
            ? err.message
            : 'เกิดข้อผิดพลาดระหว่างสร้างเนื้อหา Course Schedule รายสัปดาห์จาก มคอ.3';
      }
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
  });
});

app.post('/api/analyze/clo-lo-slo', (req, res) => {
  cleanupOldJobs();
  const body = req.body as {
    rawInputText?: string;
    customDefinitions?: string;
    customScaleCriteria?: string;
  };

  if (!body?.rawInputText || !body.rawInputText.trim()) {
    res.status(400).json({
      error: 'กรุณากรอกหรือวางข้อมูล CLO, LO และ SLO ก่อนเริ่มการวิเคราะห์',
    });
    return;
  }

  const jobId = crypto.randomUUID();
  const job: ExtractionJob = {
    jobId,
    kind: 'alignment',
    status: 'processing',
    stage: 'กำลังตรวจสอบนิยามและรายการ CLO, LO และ SLO...',
    fileName: 'clo_lo_slo_alignment.json',
    fileSize: 0,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  void analyzeCloLoSloAlignment(
    {
      rawInputText: body.rawInputText,
      customDefinitions: body.customDefinitions,
      customScaleCriteria: body.customScaleCriteria,
    },
    (stage) => {
      const current = jobs.get(jobId);
      if (current && current.status === 'processing') {
        current.stage = stage;
      }
    }
  )
    .then((data) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.stage = 'วิเคราะห์ตารางความสัมพันธ์ CLO, LO และ SLO เสร็จสมบูรณ์';
        current.extractedAt = new Date().toISOString();
        current.data = data;
      }
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'error';
        current.error =
          err instanceof Error
            ? err.message
            : 'เกิดข้อผิดพลาดระหว่างวิเคราะห์ความสัมพันธ์ CLO, LO และ SLO';
      }
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
  });
});

app.post('/api/generate/textbook/obe-analysis', (req, res) => {
  cleanupOldJobs();
  const body = req.body as {
    tqfData?: TqfExtractedData;
    syllabusData?: SyllabusExtractedData;
  };

  if (!body?.tqfData || !body?.syllabusData) {
    res.status(400).json({
      error: 'ข้อมูลไม่ครบถ้วนสำหรับวิเคราะห์ตาราง CLO, LO, SLO และวิธีการประเมินผล (ต้องมีข้อมูล มคอ.3 และ Course Schedule)',
    });
    return;
  }

  const jobId = crypto.randomUUID();
  const job: ExtractionJob = {
    jobId,
    kind: 'textbook',
    status: 'processing',
    stage: 'ขั้นตอนที่ 1 (OBE): กำลังวิเคราะห์ CLO, LO, SLO ตาม Bloom\'s Taxonomy และวิธีการประเมินผลรายข้อ...',
    fileName: 'obe_analysis.json',
    fileSize: 0,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  void generateWeeklyObeAnalysis(body.tqfData, body.syllabusData, (stage) => {
    const current = jobs.get(jobId);
    if (current && current.status === 'processing') {
      current.stage = stage;
    }
  })
    .then((data) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.stage = 'วิเคราะห์ตาราง CLO / LO / SLO และวิธีการประเมินผลรายข้อเสร็จสมบูรณ์';
        current.extractedAt = new Date().toISOString();
        current.data = data;
      }
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'error';
        current.error =
          err instanceof Error
            ? err.message
            : 'เกิดข้อผิดพลาดระหว่างวิเคราะห์ตาราง CLO / LO / SLO แบบ OBE';
      }
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
  });
});

app.post('/api/generate/textbook/blueprint', (req, res) => {
  cleanupOldJobs();
  const body = req.body as {
    config?: TextbookInputConfig;
    tqfData?: TqfExtractedData;
    syllabusData?: SyllabusExtractedData;
  };

  if (!body?.config || !body?.tqfData || !body?.syllabusData) {
    res.status(400).json({ error: 'ข้อมูลไม่ครบถ้วนสำหรับวางโครงร่างเอกสารคำสอน (ต้องมีข้อมูล มคอ. ซิลลาบัส และสัปดาห์ที่เลือก)' });
    return;
  }

  const jobId = crypto.randomUUID();
  const job: ExtractionJob = {
    jobId,
    kind: 'textbook',
    status: 'processing',
    stage: 'ขั้นตอนที่ 2 (OBE Blueprint): กำลังจัดทำ Alignment Matrix, แผนการสอน 90 นาที และโครงร่าง ≥ 20 หน้า A4...',
    fileName: body.config.weekLabel || 'blueprint.md',
    fileSize: 0,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  void generateTextbookBlueprint(body.config, body.tqfData, body.syllabusData, (stage) => {
    const current = jobs.get(jobId);
    if (current && current.status === 'processing') {
      current.stage = stage;
    }
  })
    .then((data) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.stage = 'วางโครงร่างเฟสที่ 1 เสร็จสมบูรณ์';
        current.extractedAt = new Date().toISOString();
        current.data = data;
      }
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'error';
        current.error = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างการวางโครงร่างเอกสารคำสอน';
      }
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
  });
});

app.post('/api/generate/textbook/chapter', (req, res) => {
  cleanupOldJobs();
  const body = req.body as {
    config?: TextbookInputConfig;
    blueprint?: TextbookBlueprintData;
    chapterNumber?: number;
    previousChaptersSummary?: string;
    tqfData?: TqfExtractedData;
    syllabusData?: SyllabusExtractedData;
  };

  if (
    !body?.config ||
    !body?.blueprint ||
    typeof body?.chapterNumber !== 'number' ||
    !body?.tqfData ||
    !body?.syllabusData
  ) {
    res.status(400).json({ error: 'ข้อมูลไม่ครบถ้วนสำหรับการเขียนเนื้อหาบทเรียนในเฟสที่ 2' });
    return;
  }

  const jobId = crypto.randomUUID();
  const job: ExtractionJob = {
    jobId,
    kind: 'textbook',
    status: 'processing',
    stage: `เฟสที่ 2: กำลังเริ่มเขียนเนื้อหาฉบับเต็มบทที่ ${body.chapterNumber}...`,
    fileName: `chapter_${body.chapterNumber}.md`,
    fileSize: 0,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  void generateTextbookChapter(
    body.config,
    body.blueprint,
    body.chapterNumber,
    body.previousChaptersSummary || '',
    body.tqfData,
    body.syllabusData,
    (stage) => {
      const current = jobs.get(jobId);
      if (current && current.status === 'processing') {
        current.stage = stage;
      }
    }
  )
    .then((data) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.stage = `เขียนเนื้อหาบทที่ ${body.chapterNumber} เสร็จสมบูรณ์`;
        current.extractedAt = new Date().toISOString();
        current.data = data;
      }
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'error';
        current.error = err instanceof Error ? err.message : `เกิดข้อผิดพลาดระหว่างการเขียนบทที่ ${body.chapterNumber}`;
      }
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
  });
});

app.post('/api/generate/textbook/illustration', (req, res) => {
  cleanupOldJobs();
  const body = req.body as {
    figureId?: string;
    title?: string;
    caption?: string;
    cc0Keywords?: string;
    cc0Source?: string;
    aiImagePrompt?: string;
    courseLabel?: string;
    weekLabel?: string;
    subtopicTitle?: string;
    chapterTitle?: string;
    previousLayout?: string;
    avoidLayouts?: string[];
  };

  if (!body?.figureId || !body?.title) {
    res.status(400).json({ error: 'ข้อมูลภาพประกอบไม่ครบถ้วน (ต้องระบุ figureId และ title)' });
    return;
  }

  const jobId = crypto.randomUUID();
  const job: ExtractionJob = {
    jobId,
    kind: 'textbook',
    status: 'processing',
    stage: `กำลังสร้างภาพประกอบวิชาการ ภาพที่ ${body.figureId}...`,
    fileName: `figure_${body.figureId}.svg`,
    fileSize: 0,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  const avoidLayouts = [
    ...(Array.isArray(body.avoidLayouts) ? body.avoidLayouts : []),
    ...(body.previousLayout ? [body.previousLayout] : []),
  ].filter(Boolean);

  void generateSingleIllustration({
    figureId: body.figureId,
    title: body.title,
    caption: body.caption || body.title,
    cc0Keywords: body.cc0Keywords,
    cc0Source: body.cc0Source,
    aiImagePrompt: body.aiImagePrompt,
    courseLabel: body.courseLabel || '',
    weekLabel: body.weekLabel || '',
    subtopicTitle: body.subtopicTitle || '',
    chapterTitle: body.chapterTitle || '',
    avoidLayouts,
    figureIndex: Math.floor(Date.now() / 1000) % 6,
    onStage: (stage) => {
      const current = jobs.get(jobId);
      if (current && current.status === 'processing') {
        current.stage = stage;
      }
    },
  })
    .then((data) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.stage = `สร้างภาพที่ ${body.figureId} เสร็จสมบูรณ์`;
        current.extractedAt = new Date().toISOString();
        current.data = data;
      }
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'error';
        current.error = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างสร้างภาพประกอบ';
      }
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
  });
});

// ============================================================
// 10-STAGE AI COURSE & INSTRUCTIONAL MEDIA PRODUCTION STUDIO
// ============================================================

function startStudioAsyncJob<T>(
  res: express.Response,
  fileName: string,
  initialStage: string,
  runner: (onStage: (stage: string) => void) => Promise<T>,
  fallbackError: string
) {
  cleanupOldJobs();
  const jobId = crypto.randomUUID();
  const job: ExtractionJob = {
    jobId,
    kind: 'textbook',
    status: 'processing',
    stage: initialStage,
    fileName,
    fileSize: 0,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  void runner((stage) => {
    const current = jobs.get(jobId);
    if (current && current.status === 'processing') {
      current.stage = stage;
    }
  })
    .then((data) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.stage = 'ดำเนินการเสร็จสมบูรณ์';
        current.extractedAt = new Date().toISOString();
        current.data = data;
      }
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (current) {
        current.status = 'error';
        current.error = err instanceof Error ? err.message : fallbackError;
      }
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
  });
}

app.post('/api/studio/stage3-mapping', (req, res) => {
  const body = req.body as { tqfData?: TqfExtractedData; syllabusData?: SyllabusExtractedData | null };
  if (!body?.tqfData) {
    res.status(400).json({ error: 'ต้องมีข้อมูล มคอ. จากขั้นตอนที่ 1 ก่อนสร้างตาราง CLO / LO / SLO Mapping' });
    return;
  }
  startStudioAsyncJob(
    res,
    'stage3_clo_lo_slo_mapping.json',
    'กำลังวิเคราะห์และสร้างตาราง CLO, LO, SLO และ Mapping ครบ 15 สัปดาห์...',
    (onStage) => generateStage3CloLoSloMapping(body.tqfData!, body.syllabusData ?? null, onStage),
    'เกิดข้อผิดพลาดในการสร้างตาราง CLO / LO / SLO Mapping'
  );
});

app.post('/api/studio/stage4-outline', (req, res) => {
  const body = req.body as {
    tqfData?: TqfExtractedData;
    syllabusData?: SyllabusExtractedData | null;
    stage3Mapping?: Stage3MappingData | null;
  };
  if (!body?.tqfData) {
    res.status(400).json({ error: 'ต้องมีข้อมูล มคอ. ก่อนสร้างโครงสร้างเนื้อหาภาพรวมทั้งรายวิชา' });
    return;
  }
  startStudioAsyncJob(
    res,
    'stage4_course_outline.json',
    'กำลังสังเคราะห์โครงสร้างเนื้อหาการสอนภาพรวมทั้งรายวิชา...',
    (onStage) =>
      generateStage4CourseOutline(
        body.tqfData!,
        body.syllabusData ?? null,
        body.stage3Mapping ?? null,
        onStage
      ),
    'เกิดข้อผิดพลาดในการสร้างโครงสร้างเนื้อหาภาพรวมทั้งรายวิชา'
  );
});

app.post('/api/studio/stage6-parse-source', upload.single('file'), (req, res) => {
  const pastedText = typeof req.body?.pastedText === 'string' ? req.body.pastedText : '';
  const hasFile = Boolean(req.file && req.file.buffer.length > 0);
  if (!hasFile && !pastedText.trim()) {
    res.status(400).json({
      error: 'กรุณาอัปโหลดไฟล์ มคอ.3 / Syllabus (PDF, DOCX, TXT) หรือวางข้อความก่อนเริ่มวิเคราะห์',
    });
    return;
  }

  let originalName = 'pasted_syllabus.txt';
  if (req.file) {
    originalName = /[^\u0000-\u00ff]/.test(req.file.originalname)
      ? req.file.originalname
      : Buffer.from(req.file.originalname, 'latin1').toString('utf8');
  }

  startStudioAsyncJob(
    res,
    originalName,
    'กำลังวิเคราะห์เอกสาร มคอ.3 / Course Syllabus เพื่อดึงรายการสัปดาห์ที่ 1–15...',
    (onStage) =>
      parseStage6CustomDocumentWeeks({
        rawText: pastedText,
        fileBuffer: req.file?.buffer,
        mimeType: req.file?.mimetype,
        fileName: req.file ? originalName : undefined,
        onStage,
      }).catch((err) => {
        throw new Error(
          formatGeminiErrorMessage(err, 'เกิดข้อผิดพลาดระหว่างวิเคราะห์เอกสาร มคอ.3 / Syllabus')
        );
      }),
    'เกิดข้อผิดพลาดระหว่างวิเคราะห์เอกสาร มคอ.3 / Syllabus'
  );
});

app.get('/api/studio/stage6-cc0-search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const limit = Math.min(16, Math.max(1, Number(req.query.limit) || 12));
  if (!q) {
    res.json({ images: [] });
    return;
  }
  try {
    const images = await searchCc0Images(q, limit);
    res.json({ images });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'ไม่สามารถค้นหารูปภาพ CC0 ได้',
      images: [],
    });
  }
});

app.get('/api/studio/stage6-image-proxy', async (req, res) => {
  const url = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!url) {
    res.status(400).json({ error: 'กรุณาระบุ URL รูปภาพ' });
    return;
  }
  try {
    const result = await fetchSafeImageAsDataUrl(url);
    res.json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'ไม่สามารถโหลดรูปภาพสำหรับฝังลงไฟล์ PowerPoint ได้',
    });
  }
});

app.post('/api/studio/stage6-generate-ai-image', async (req, res) => {
  const body = (req.body || {}) as Partial<Stage6AiImageRequest>;
  const slideTitle = typeof body.slideTitle === 'string' ? body.slideTitle.trim() : '';
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  if (!slideTitle && !prompt) {
    res.status(400).json({ error: 'กรุณาระบุหัวข้อสไลด์หรือ Prompt สำหรับสร้างภาพจาก AI' });
    return;
  }
  try {
    const result = await generateStage6AiIllustration({
      prompt: prompt || slideTitle,
      slideTitle: slideTitle || prompt,
      bulletPoints: Array.isArray(body.bulletPoints) ? body.bulletPoints : [],
      courseLabel: typeof body.courseLabel === 'string' ? body.courseLabel : '',
      weekLabel: typeof body.weekLabel === 'string' ? body.weekLabel : '',
      style: body.style,
      target: body.target,
      themeColors: body.themeColors,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: formatGeminiErrorMessage(
        err,
        'ไม่สามารถสร้างภาพประกอบจาก AI ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง'
      ),
    });
  }
});

app.post('/api/studio/stage6-outline', (req, res) => {
  const body = req.body as {
    tqfData?: TqfExtractedData | null;
    syllabusData?: SyllabusExtractedData | null;
    stage3Mapping?: Stage3MappingData | null;
    stage4Outline?: Stage4CourseOutlineData | null;
    weekNumber?: number;
    targetSlideCount?: number;
    outlineTemplateId?: SlideOutlineTemplateId;
    customWeekTitle?: string;
    customSubtopics?: string[];
    customSourceText?: string;
    audience?: string;
    audienceCustomRequirements?: string;
    bloomLevels?: string[];
  };
  if (!body?.weekNumber) {
    res.status(400).json({ error: 'กรุณาเลือกสัปดาห์การสอนก่อนร่างโครงร่างสไลด์ (Outline)' });
    return;
  }
  const slideCount = Math.min(
    STAGE6_MAX_SLIDES,
    Math.max(STAGE6_MIN_SLIDES, Number(body.targetSlideCount) || 26)
  );
  const templateId: SlideOutlineTemplateId = body.outlineTemplateId || 'academic-obe';
  startStudioAsyncJob(
    res,
    `week_${body.weekNumber}_outline.json`,
    `กำลังร่างโครงร่างสไลด์ (Outline) จำนวน ${slideCount} หน้า สำหรับสัปดาห์ที่ ${body.weekNumber}...`,
    (onStage) =>
      generateStage6Outline({
        tqf: body.tqfData ?? null,
        syllabus: body.syllabusData ?? null,
        stage3: body.stage3Mapping ?? null,
        stage4: body.stage4Outline ?? null,
        weekNumber: body.weekNumber!,
        targetSlideCount: slideCount,
        outlineTemplateId: templateId,
        customWeekTitle: body.customWeekTitle,
        customSubtopics: body.customSubtopics,
        customSourceText: body.customSourceText,
        audience: body.audience,
        audienceCustomRequirements: body.audienceCustomRequirements,
        bloomLevels: body.bloomLevels,
        onStage,
      }).catch((err) => {
        throw new Error(formatGeminiErrorMessage(err, 'เกิดข้อผิดพลาดในการร่างโครงร่างสไลด์ (Outline)'));
      }),
    'เกิดข้อผิดพลาดในการร่างโครงร่างสไลด์ (Outline)'
  );
});

app.post('/api/studio/stage6-slides', (req, res) => {
  const body = req.body as {
    tqfData?: TqfExtractedData | null;
    syllabusData?: SyllabusExtractedData | null;
    stage3Mapping?: Stage3MappingData | null;
    stage4Outline?: Stage4CourseOutlineData | null;
    stage5Textbook?: TextbookGeneratedData | null;
    weekNumber?: number;
    targetSlideCount?: number;
    designConfig?: SlideDesignConfig;
    customWeekTitle?: string;
    customSubtopics?: string[];
    customSourceText?: string;
  };
  const hasSource = Boolean(body?.tqfData || body?.customSourceText?.trim());
  if (!hasSource || !body?.weekNumber) {
    res.status(400).json({
      error: 'กรุณามีข้อมูล มคอ.3 หรือวาง/อัปโหลดเอกสารในขั้นตอนที่ 6 และเลือกสัปดาห์ที่ต้องการก่อนสร้างสไลด์',
    });
    return;
  }
  const slideCount = Math.min(
    STAGE6_MAX_SLIDES,
    Math.max(STAGE6_MIN_SLIDES, Number(body.designConfig?.targetSlideCount || body.targetSlideCount) || 26)
  );
  startStudioAsyncJob(
    res,
    `week_${body.weekNumber}_slides.json`,
    `กำลังออกแบบสไลด์ 16:9 จำนวน ${slideCount} หน้า พร้อมภาพ CC0 สำหรับสัปดาห์ที่ ${body.weekNumber}...`,
    (onStage) =>
      generateStage6Slides({
        tqf: body.tqfData ?? null,
        syllabus: body.syllabusData ?? null,
        stage3: body.stage3Mapping ?? null,
        stage4: body.stage4Outline ?? null,
        stage5Textbook: body.stage5Textbook ?? null,
        weekNumber: body.weekNumber!,
        targetSlideCount: slideCount,
        designConfig: body.designConfig,
        customWeekTitle: body.customWeekTitle,
        customSubtopics: body.customSubtopics,
        customSourceText: body.customSourceText,
        onStage,
      }).catch((err) => {
        throw new Error(formatGeminiErrorMessage(err, 'เกิดข้อผิดพลาดในการสร้างสไลด์เนื้อหาประจำสัปดาห์'));
      }),
    'เกิดข้อผิดพลาดในการสร้างสไลด์เนื้อหาประจำสัปดาห์'
  );
});

app.post('/api/studio/stage6-analyze-readability', (req, res) => {
  const body = req.body as {
    slides?: Stage6SlidesData['slides'];
    topicTitle?: string;
    courseTitle?: string;
    audience?: string;
    audienceCustomRequirements?: string;
  };
  if (!Array.isArray(body?.slides) || body.slides.length === 0) {
    res.status(400).json({ error: 'ไม่พบข้อมูลสไลด์สำหรับวิเคราะห์และปรับภาษา' });
    return;
  }
  const audienceLabel = (body.audience || 'Gen Z').trim();
  startStudioAsyncJob(
    res,
    `stage6_readability_analysis.json`,
    `กำลังวิเคราะห์ความเข้าใจง่ายของสไลด์ทั้ง ${body.slides.length} หน้า สำหรับกลุ่มเป้าหมาย "${audienceLabel}"...`,
    (onStage) =>
      analyzeAndRefineStage6Readability({
        slides: body.slides!,
        topicTitle: (body.topicTitle || body.courseTitle || 'บทเรียนประจำสัปดาห์').trim(),
        audience: audienceLabel,
        audienceCustomRequirements: body.audienceCustomRequirements,
        onStage,
      }).catch((err) => {
        throw new Error(formatGeminiErrorMessage(err, 'เกิดข้อผิดพลาดในการวิเคราะห์และปรับภาษาของสไลด์'));
      }),
    'เกิดข้อผิดพลาดในการวิเคราะห์และปรับภาษาของสไลด์'
  );
});

app.post('/api/studio/stage6-audience/extract-pdf', (req, res) => {
  const body = req.body as {
    fileBase64?: unknown;
    fileName?: unknown;
  };
  if (typeof body?.fileBase64 !== 'string' || !body.fileBase64.trim()) {
    res.status(400).json({ error: 'กรุณาแนบไฟล์ PDF เพื่อแยกข้อความสไลด์' });
    return;
  }
  const rawName = typeof body.fileName === 'string' ? body.fileName.trim() : 'slides.pdf';
  const safeName = path.basename(rawName.replace(/[\0\r\n]/g, '')).slice(0, 200) || 'slides.pdf';
  const cleanedBase64 = body.fileBase64.includes(',')
    ? body.fileBase64.slice(body.fileBase64.indexOf(',') + 1).trim()
    : body.fileBase64.trim();

  const byteSize = Math.floor((cleanedBase64.length * 3) / 4);
  if (byteSize <= 0) {
    res.status(400).json({ error: 'ไฟล์ PDF ไม่มีข้อมูล กรุณาเลือกไฟล์ใหม่' });
    return;
  }
  if (byteSize > 20 * 1024 * 1024) {
    res.status(413).json({ error: 'ไฟล์ PDF มีขนาดใหญ่เกิน 20 MB กรุณาย่อขนาดไฟล์ก่อนอัปโหลด' });
    return;
  }

  startStudioAsyncJob(
    res,
    safeName,
    `กำลังอ่านไฟล์ PDF "${safeName}" และแยกเนื้อหาเป็นรายสไลด์...`,
    () =>
      extractSlidesFromPdfForAudienceCheck({
        pdfBase64: cleanedBase64,
        fileName: safeName,
      }).catch((err) => {
        throw new Error(formatGeminiErrorMessage(err, 'เกิดข้อผิดพลาดในการอ่านไฟล์ PDF'));
      }),
    'เกิดข้อผิดพลาดในการอ่านไฟล์ PDF'
  );
});

app.post('/api/studio/stage6-audience/evaluate', (req, res) => {
  const body = req.body as {
    audience?: TargetAudienceProfile;
    clos?: string[];
    los?: string[];
    slos?: string[];
    slides?: AudienceSlideDraft[];
  };
  if (!body?.audience || !Array.isArray(body?.slides) || body.slides.length === 0) {
    res.status(400).json({ error: 'ข้อมูลไม่ครบถ้วนสำหรับการจำลองผู้เรียนกลุ่มเป้าหมาย' });
    return;
  }
  const slides = body.slides.slice(0, 60);
  startStudioAsyncJob(
    res,
    'stage6_audience_evaluate.json',
    `กำลังจำลองผู้เรียน A/B/C และตรวจความสอดคล้อง LO/CLO/SLO (${slides.length} สไลด์)...`,
    () =>
      evaluateSlidesForAudience({
        audience: body.audience!,
        clos: Array.isArray(body.clos) ? body.clos : [],
        los: Array.isArray(body.los) ? body.los : [],
        slos: Array.isArray(body.slos) ? body.slos : [],
        slides,
      }).catch((err) => {
        throw new Error(
          formatGeminiErrorMessage(err, 'เกิดข้อผิดพลาดระหว่างจำลองผู้เรียนและตรวจความสอดคล้อง')
        );
      }),
    'เกิดข้อผิดพลาดระหว่างจำลองผู้เรียนและตรวจความสอดคล้อง'
  );
});

app.post('/api/studio/stage6-audience/evaluate-single', (req, res) => {
  const body = req.body as {
    audience?: TargetAudienceProfile;
    clos?: string[];
    los?: string[];
    slos?: string[];
    slides?: AudienceSlideDraft[];
    targetSlideNo?: number;
    existingSimulation?: SlideSimulationResult[];
  };
  const targetSlideNo = Number(body?.targetSlideNo);
  if (
    !body?.audience ||
    !Array.isArray(body?.slides) ||
    body.slides.length === 0 ||
    !Number.isFinite(targetSlideNo) ||
    targetSlideNo < 1 ||
    targetSlideNo > body.slides.length
  ) {
    res.status(400).json({ error: 'ข้อมูลไม่ครบถ้วนสำหรับการตรวจซ้ำเฉพาะสไลด์' });
    return;
  }
  startStudioAsyncJob(
    res,
    `stage6_audience_eval_slide_${targetSlideNo}.json`,
    `กำลังตรวจซ้ำสไลด์ที่ ${targetSlideNo} และตรวจ Alignment ทั้งชุดอีกครั้ง...`,
    () =>
      evaluateSingleSlideAndDeckAlignment({
        audience: body.audience!,
        clos: Array.isArray(body.clos) ? body.clos : [],
        los: Array.isArray(body.los) ? body.los : [],
        slos: Array.isArray(body.slos) ? body.slos : [],
        slides: body.slides!,
        targetSlideNo,
        existingSimulation: Array.isArray(body.existingSimulation) ? body.existingSimulation : [],
      }).catch((err) => {
        throw new Error(
          formatGeminiErrorMessage(err, 'เกิดข้อผิดพลาดระหว่างตรวจซ้ำเฉพาะสไลด์')
        );
      }),
    'เกิดข้อผิดพลาดระหว่างตรวจซ้ำเฉพาะสไลด์'
  );
});

app.post('/api/studio/stage6-audience/revise', (req, res) => {
  const body = req.body as {
    audience?: TargetAudienceProfile;
    clos?: string[];
    los?: string[];
    slos?: string[];
    slides?: AudienceSlideDraft[];
    evaluation?: AudienceEvaluateResponse;
    remainingIssues?: string[];
    additionalFeedback?: string;
    alreadyPassed?: boolean;
    targetSlideNo?: number;
  };
  if (
    !body?.audience ||
    !Array.isArray(body?.slides) ||
    body.slides.length === 0 ||
    !body?.evaluation
  ) {
    res.status(400).json({ error: 'ข้อมูลไม่ครบถ้วนสำหรับการปรับแก้เนื้อหาสไลด์' });
    return;
  }
  const targetSlideNo =
    body.targetSlideNo !== undefined && Number.isFinite(Number(body.targetSlideNo))
      ? Number(body.targetSlideNo)
      : undefined;
  startStudioAsyncJob(
    res,
    targetSlideNo
      ? `stage6_audience_revise_slide_${targetSlideNo}.json`
      : 'stage6_audience_revise.json',
    targetSlideNo
      ? `กำลังปรับแก้เฉพาะสไลด์ที่ ${targetSlideNo} ให้เหมาะกับกลุ่มเป้าหมาย...`
      : `กำลังปรับแก้เนื้อหาสไลด์ทั้ง ${body.slides.length} หน้าให้กลุ่มเป้าหมายเข้าใจมากที่สุด...`,
    () =>
      reviseSlidesForAudience({
        audience: body.audience!,
        clos: Array.isArray(body.clos) ? body.clos : [],
        los: Array.isArray(body.los) ? body.los : [],
        slos: Array.isArray(body.slos) ? body.slos : [],
        slides: body.slides!,
        evaluation: body.evaluation!,
        remainingIssues: Array.isArray(body.remainingIssues) ? body.remainingIssues : [],
        additionalFeedback:
          typeof body.additionalFeedback === 'string' ? body.additionalFeedback : undefined,
        alreadyPassed: Boolean(body.alreadyPassed),
        targetSlideNo,
      }).catch((err) => {
        throw new Error(formatGeminiErrorMessage(err, 'เกิดข้อผิดพลาดระหว่างปรับแก้เนื้อหาสไลด์'));
      }),
    'เกิดข้อผิดพลาดระหว่างปรับแก้เนื้อหาสไลด์'
  );
});

app.post('/api/studio/stage7-lesson-plan', (req, res) => {
  const body = req.body as {
    tqfData?: TqfExtractedData;
    syllabusData?: SyllabusExtractedData | null;
    stage3Mapping?: Stage3MappingData | null;
    stage5Textbook?: TextbookGeneratedData | null;
    stage6Slides?: Stage6SlidesData | null;
    weekNumber?: number;
  };
  if (!body?.tqfData || !body?.weekNumber) {
    res.status(400).json({ error: 'ข้อมูลไม่ครบถ้วนสำหรับสร้างแผนการสอนประจำสัปดาห์' });
    return;
  }
  startStudioAsyncJob(
    res,
    `week_${body.weekNumber}_lesson_plan.json`,
    `กำลังสร้างแผนการสอน 90 นาที สำหรับสัปดาห์ที่ ${body.weekNumber}...`,
    (onStage) =>
      generateStage7LessonPlan({
        tqf: body.tqfData!,
        syllabus: body.syllabusData ?? null,
        stage3: body.stage3Mapping ?? null,
        stage5Textbook: body.stage5Textbook ?? null,
        stage6Slides: body.stage6Slides ?? null,
        weekNumber: body.weekNumber!,
        onStage,
      }),
    'เกิดข้อผิดพลาดในการสร้างแผนการสอนประจำสัปดาห์'
  );
});

app.post('/api/studio/stage8-assessment', (req, res) => {
  const body = req.body as {
    tqfData?: TqfExtractedData;
    syllabusData?: SyllabusExtractedData | null;
    stage3Mapping?: Stage3MappingData | null;
    stage5Textbook?: TextbookGeneratedData | null;
    weekNumber?: number;
    questionConfig?: Stage8QuestionConfig;
  };
  if (!body?.tqfData || !body?.weekNumber) {
    res.status(400).json({ error: 'ข้อมูลไม่ครบถ้วนสำหรับสร้างชุดข้อสอบ Pre-test และ Post-test' });
    return;
  }

  const clampQ = (val: unknown, fallback: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(20, Math.max(0, Math.round(n)));
  };
  const rawCfg = body.questionConfig;
  const easyCount = rawCfg ? clampQ(rawCfg.easyCount, 2) : 2;
  const mediumCount = rawCfg ? clampQ(rawCfg.mediumCount, 2) : 2;
  const hardCount = rawCfg ? clampQ(rawCfg.hardCount, 1) : 1;
  const totalQ = easyCount + mediumCount + hardCount;
  if (totalQ < 1) {
    res.status(400).json({ error: 'กรุณาระบุจำนวนข้อสอบอย่างน้อย 1 ข้อ (ง่าย ปานกลาง หรือยาก)' });
    return;
  }

  const normalizedConfig: Stage8QuestionConfig = { easyCount, mediumCount, hardCount };

  startStudioAsyncJob(
    res,
    `week_${body.weekNumber}_pre_post_test.json`,
    `กำลังสร้างข้อสอบ Pre-test และ Post-test ชุดละ ${totalQ} ข้อ (ง่าย ${easyCount} / ปานกลาง ${mediumCount} / ยาก ${hardCount}) สำหรับสัปดาห์ที่ ${body.weekNumber}...`,
    (onStage) =>
      generateStage8PrePostTest({
        tqf: body.tqfData!,
        syllabus: body.syllabusData ?? null,
        stage3: body.stage3Mapping ?? null,
        stage5Textbook: body.stage5Textbook ?? null,
        weekNumber: body.weekNumber!,
        questionConfig: normalizedConfig,
        onStage,
      }),
    'เกิดข้อผิดพลาดในการสร้างชุดข้อสอบ Pre-test และ Post-test'
  );
});

app.post('/api/studio/stage9-activity', (req, res) => {
  const body = req.body as {
    tqfData?: TqfExtractedData;
    syllabusData?: SyllabusExtractedData | null;
    stage3Mapping?: Stage3MappingData | null;
    stage5Textbook?: TextbookGeneratedData | null;
    weekNumber?: number;
  };
  if (!body?.tqfData || !body?.weekNumber) {
    res.status(400).json({ error: 'ข้อมูลไม่ครบถ้วนสำหรับสร้างกิจกรรมรายสัปดาห์และรูบริก' });
    return;
  }
  startStudioAsyncJob(
    res,
    `week_${body.weekNumber}_activity_rubric.json`,
    `กำลังออกแบบกิจกรรม Active Learning ใบงาน และ Rubric สำหรับสัปดาห์ที่ ${body.weekNumber}...`,
    (onStage) =>
      generateStage9ActiveActivity({
        tqf: body.tqfData!,
        syllabus: body.syllabusData ?? null,
        stage3: body.stage3Mapping ?? null,
        stage5Textbook: body.stage5Textbook ?? null,
        weekNumber: body.weekNumber!,
        onStage,
      }),
    'เกิดข้อผิดพลาดในการสร้างกิจกรรมรายสัปดาห์'
  );
});

app.post('/api/studio/stage10-video', (req, res) => {
  const body = req.body as {
    tqfData?: TqfExtractedData;
    syllabusData?: SyllabusExtractedData | null;
    stage5Textbook?: TextbookGeneratedData | null;
    stage6Slides?: Stage6SlidesData | null;
    weekNumber?: number;
  };
  if (!body?.tqfData || !body?.weekNumber) {
    res.status(400).json({ error: 'ข้อมูลไม่ครบถ้วนสำหรับสร้างชุดผลิตวิดีโอการสอน' });
    return;
  }
  startStudioAsyncJob(
    res,
    `week_${body.weekNumber}_video_package.json`,
    `กำลังเขียนบทพูด Micro-learning และ Storyboard สำหรับสัปดาห์ที่ ${body.weekNumber}...`,
    (onStage) =>
      generateStage10VideoPackage({
        tqf: body.tqfData!,
        syllabus: body.syllabusData ?? null,
        stage5Textbook: body.stage5Textbook ?? null,
        stage6Slides: body.stage6Slides ?? null,
        weekNumber: body.weekNumber!,
        onStage,
      }),
    'เกิดข้อผิดพลาดในการสร้างชุดผลิตวิดีโอการสอน'
  );
});

app.post('/api/studio/revise', (req, res) => {
  const body = req.body as {
    stageNumber?: StageNumber;
    currentData?: unknown;
    feedbackPrompt?: string;
    contextSummary?: string;
  };
  if (!body?.stageNumber || !body?.currentData || !body?.feedbackPrompt?.trim()) {
    res.status(400).json({ error: 'กรุณาระบุรายละเอียดจุดที่ต้องการให้ AI แก้ไข' });
    return;
  }
  startStudioAsyncJob(
    res,
    `stage_${body.stageNumber}_revised.json`,
    `กำลังปรับปรุงข้อมูลขั้นตอนที่ ${body.stageNumber} ตามคำสั่งแก้ไขของคุณ...`,
    (onStage) =>
      reviseStageContentWithAI({
        stageNumber: body.stageNumber!,
        currentData: body.currentData,
        feedbackPrompt: body.feedbackPrompt!,
        contextSummary: body.contextSummary,
        onStage,
      }),
    `เกิดข้อผิดพลาดระหว่างปรับปรุงข้อมูลขั้นตอนที่ ${body.stageNumber}`
  );
});

app.post('/api/studio/instructor-review', (req, res) => {
  const body = req.body as {
    tqfData?: TqfExtractedData | null;
    syllabusData?: SyllabusExtractedData | null;
    stage3Mapping?: Stage3MappingData | null;
    stage5Textbook?: TextbookGeneratedData | null;
    stage6Slides?: Stage6SlidesData | null;
    weekNumber?: number;
    subtopicIndex?: number;
    options?: Partial<InstructorReviewOptions>;
  };

  if (!body?.stage5Textbook && !body?.stage6Slides) {
    res.status(400).json({
      error: 'ต้องมีเอกสารจากขั้นตอนที่ 5 หรือสไลด์จากขั้นตอนที่ 6 ก่อนเริ่มการตรวจสอบเนื้อหา',
    });
    return;
  }

  cleanupOldJobs();
  const jobId = crypto.randomUUID();
  const weekNumber = Math.max(1, Number(body.weekNumber || 1));
  const options: InstructorReviewOptions = {
    scope: body.options?.scope || 'full_document',
    selectedSectionNumbers: body.options?.selectedSectionNumbers,
    affectedSlideIds: body.options?.affectedSlideIds,
    mode: body.options?.mode || 'review_and_fix',
    maxRounds: Math.min(5, Math.max(1, Number(body.options?.maxRounds || 3))),
    targetDurationMinutes: Math.max(15, Number(body.options?.targetDurationMinutes || 90)),
  };

  const fallbackDoc: TextbookGeneratedData = body.stage5Textbook || {
    title: body.stage6Slides?.topicTitle || `สัปดาห์ที่ ${weekNumber}`,
    subtitle: body.stage6Slides?.weekLabel || `สัปดาห์ที่ ${weekNumber}`,
    weekLabel: body.stage6Slides?.weekLabel || `สัปดาห์ที่ ${weekNumber}`,
    selectedWeekIndex: weekNumber - 1,
    generatedAt: new Date().toISOString(),
    sections: [],
    fullMarkdown: '',
  };

  const job: ExtractionJob = {
    jobId,
    kind: 'alignment',
    status: 'processing',
    stage: 'รอบที่ 1: อาจารย์ผู้ตรวจกำลังเตรียม ReviewSnapshot และตรวจสอบความสอดคล้อง...',
    fileName: `week_${weekNumber}_instructor_review.json`,
    fileSize: 0,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  void runInstructorReviewCycle({
    tqfData: body.tqfData ?? null,
    syllabusData: body.syllabusData ?? null,
    stage3Mapping: body.stage3Mapping ?? null,
    stage5Textbook: fallbackDoc,
    stage6Slides: body.stage6Slides ?? null,
    weekNumber,
    subtopicIndex: body.subtopicIndex,
    options,
    jobId,
    isCancelled: () => cancelledJobs.has(jobId),
    onStage: (stage) => {
      const current = jobs.get(jobId);
      if (current && current.status === 'processing' && !cancelledJobs.has(jobId)) {
        current.stage = stage;
      }
    },
  })
    .then((report) => {
      const current = jobs.get(jobId);
      if (!current || cancelledJobs.has(jobId)) return;
      current.status = 'completed';
      current.stage = `ตรวจและปรับปรุงเสร็จสมบูรณ์ (${report.statusLabel})`;
      current.extractedAt = new Date().toISOString();
      current.data = report;
    })
    .catch((err) => {
      const current = jobs.get(jobId);
      if (!current) return;
      current.status = 'error';
      if (err instanceof ReviewCancelledError || cancelledJobs.has(jobId)) {
        current.stage = 'ยกเลิกการประมวลผลแล้ว';
        current.error = 'ผู้ใช้ยกเลิกการตรวจและปรับปรุงเนื้อหาแล้ว';
      } else {
        current.error = formatGeminiErrorMessage(
          err,
          'เกิดข้อผิดพลาดระหว่างตรวจสอบและปรับปรุงเนื้อหา (ข้อมูลเอกสารเดิมของคุณยังคงปลอดภัย)'
        );
      }
    })
    .finally(() => {
      // Keep cancellation marker briefly so late callbacks cannot overwrite status
      setTimeout(() => cancelledJobs.delete(jobId), 60_000);
    });

  res.status(202).json({
    jobId,
    status: 'processing',
    stage: job.stage,
  });
});

// Ensure unmatched /api/* routes always return JSON, never fall through to HTML SPA fallback
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'ไม่พบ API endpoint ที่ร้องขอ' });
});

// Global JSON error handler for /api/* and upload errors
app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'ไฟล์มีขนาดใหญ่เกิน 31 MB' });
      return;
    }
    res.status(400).json({ error: `ข้อผิดพลาดในการอัปโหลดไฟล์: ${err.message}` });
    return;
  }
  const errObj = err as { type?: string; status?: number; statusCode?: number; message?: string } | null;
  const isApiReq = req.path.startsWith('/api') || req.originalUrl.startsWith('/api');
  if (isApiReq) {
    if (errObj?.type === 'entity.too.large' || errObj?.status === 413 || errObj?.statusCode === 413) {
      res.status(413).json({ error: 'ข้อมูลที่ส่งมีขนาดใหญ่เกิน 31 MB กรุณาลดขนาดไฟล์หรือข้อมูลแล้วลองใหม่' });
      return;
    }
    if (errObj?.status === 400 || errObj?.statusCode === 400) {
      res.status(400).json({ error: `รูปแบบข้อมูลที่ส่งไม่ถูกต้อง: ${errObj.message || 'Bad Request'}` });
      return;
    }
    const message = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์';
    res.status(500).json({ error: message });
    return;
  }
  next(err);
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    // Guard so no /api request can ever be served index.html by Vite SPA fallback
    app.use((req, res, next) => {
      if (req.path.startsWith('/api') || req.originalUrl.startsWith('/api')) {
        res.status(404).json({ error: 'ไม่พบ API endpoint ที่ร้องขอ' });
        return;
      }
      vite.middlewares(req, res, next);
    });
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api') || req.originalUrl.startsWith('/api')) {
        res.status(404).json({ error: 'ไม่พบ API endpoint ที่ร้องขอ' });
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
