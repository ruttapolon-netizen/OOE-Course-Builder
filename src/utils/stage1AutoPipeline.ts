import {
  STAGE6_MAX_SLIDES,
  synthesizeStage3TemplateFromCourseData,
  synthesizeStage9TemplateFromCourseData,
  synthesizeStage10VersionBFromCourseData,
  type DriveSavedRecord,
  type Stage3MappingData,
  type Stage4CourseOutlineData,
  type Stage6SlidesData,
  type Stage7LessonPlanData,
  type Stage8AssessmentData,
  type Stage9ActivityData,
  type Stage10VideoPackageData,
  type StageNumber,
  type SyllabusExtractedData,
  type TextbookBlueprintData,
  type TextbookGeneratedData,
  type TextbookInputConfig,
  type TextbookSection,
  type TqfExtractedData,
  type WeekTextbookRecord,
  type WeeklyStageBundle,
} from '../types/studio';
import { synthesizeCourseScheduleFromTqf } from './alignWeeklyLo';
import { fetchApiJson, pollApiJob } from './apiClient';
import { syllabusToMarkdown, tqfToMarkdown } from './exportHelpers';
import {
  buildHeyGenCsvContent,
  buildHeyGenExpandedExport,
  buildSlidesPptxBlob,
  buildStage3Export,
  buildStage4Export,
  buildStage5Export,
  buildStage7Export,
  buildStage8Export,
  buildStage9Export,
  buildStage10Export,
} from './exportUtils';
import {
  DEFAULT_DRIVE_FOLDER_ID,
  buildDriveFolderUrl,
  ensureCourseStageDriveFolder,
  ensureDriveSubfolder,
  formatDriveWeekFolderName,
  getCachedGoogleAccessToken,
  uploadBinaryFileToGoogleDrive,
  uploadCsvAsGoogleSheet,
  uploadHtmlAsGoogleDoc,
} from './googleDriveDocs';
import { normalizeSyllabusData } from './normalizeData';
import { buildStage5DocxBlob } from './stage5DocxBuilder';
import { auditStage6BeforeExport } from './stage6ExportAudit';
import {
  buildStage6MediaAttributionCsv,
  buildStage6UploadableMediaItems,
  collectStage6MediaAttribution,
} from './stage6MediaAttribution';

export type AutoItemStatus = 'pending' | 'running' | 'done' | 'error';

export interface AutoProduceConfig {
  /** Teaching duration per session in minutes (minimum 90 minutes) */
  durationMinutesPerWeek: number;
  /** Number of 16:9 slides per week (minimum 60 slides) */
  slidesPerWeek: number;
  /** Target A4 textbook pages per week (minimum 20 pages) */
  textbookPagesPerWeek: number;
  /** First week to generate (1–15, default 1) */
  startWeek: number;
  /** Last week to generate (1–15, default 15) */
  endWeek: number;
}

export const DEFAULT_AUTO_PRODUCE_CONFIG: AutoProduceConfig = {
  durationMinutesPerWeek: 90,
  slidesPerWeek: 60,
  textbookPagesPerWeek: 20,
  startWeek: 1,
  endWeek: 15,
};

export interface AutoGlobalStepState {
  stage: 1 | 2 | 3 | 4;
  label: string;
  status: AutoItemStatus;
  detail: string;
  driveLinks: Array<{ name: string; url: string }>;
  error?: string;
}

export interface AutoWeekStepState {
  weekNumber: number;
  topic: string;
  status: AutoItemStatus;
  activeStage?: StageNumber;
  detail: string;
  completedSubStages: StageNumber[];
  driveLinks: Array<{ name: string; url: string; stage: StageNumber }>;
  error?: string;
}

export interface AutoProduceRunParams {
  accessToken: string;
  rootFolderId?: string | null;
  config: AutoProduceConfig;
  tqfData: TqfExtractedData;
  tqfFile?: File | null;
  tqfFileName: string;
  existingSyllabusData?: SyllabusExtractedData | null;
  existingSyllabusFileName?: string;
  existingStage3?: Stage3MappingData | null;
  existingStage4?: Stage4CourseOutlineData | null;
  existingWeeklyData?: Record<number, WeeklyStageBundle>;
  shouldCancel: () => boolean;
  onCourseFolderReady: (folderUrl: string, folderName: string) => void;
  onGlobalStepUpdate: (
    stage: 1 | 2 | 3 | 4,
    patch: Partial<Omit<AutoGlobalStepState, 'stage' | 'label'>>
  ) => void;
  onWeekStepUpdate: (
    weekNumber: number,
    patch: Partial<Omit<AutoWeekStepState, 'weekNumber'>>
  ) => void;
  onOverallProgress: (percent: number, message: string) => void;
  onStageDataReady: (payload: {
    stage: StageNumber;
    weekNumber?: number;
    syllabusData?: SyllabusExtractedData;
    syllabusFileName?: string;
    stage3Mapping?: Stage3MappingData;
    stage4Outline?: Stage4CourseOutlineData;
    stage5Textbook?: TextbookGeneratedData;
    stage6Slides?: Stage6SlidesData;
    stage7LessonPlan?: Stage7LessonPlanData;
    stage8Assessment?: Stage8AssessmentData;
    stage9Activity?: Stage9ActivityData;
    stage10Video?: Stage10VideoPackageData;
  }) => void;
  onDriveRecordsAdded: (stage: StageNumber, records: DriveSavedRecord[], weekNumber?: number) => void;
}

export interface AutoProduceResult {
  cancelled: boolean;
  completedGlobalSteps: number;
  completedWeeks: number;
  totalWeeksRequested: number;
  failedItems: number;
  totalFilesSaved: number;
  courseFolderUrl: string;
}

export const INITIAL_GLOBAL_STEPS: AutoGlobalStepState[] = [
  {
    stage: 1,
    label: 'ขั้นตอนที่ 1: บันทึกเอกสาร มคอ.3 เข้า Google Drive',
    status: 'pending',
    detail: 'รอเริ่มดำเนินการ',
    driveLinks: [],
  },
  {
    stage: 2,
    label: 'ขั้นตอนที่ 2: สร้าง Course Syllabus / Schedule (15 สัปดาห์) และบันทึก Drive',
    status: 'pending',
    detail: 'รอเริ่มดำเนินการ',
    driveLinks: [],
  },
  {
    stage: 3,
    label: 'ขั้นตอนที่ 3: สร้างตาราง CLO / LO / SLO & Mapping (CSO) และบันทึก Drive',
    status: 'pending',
    detail: 'รอเริ่มดำเนินการ',
    driveLinks: [],
  },
  {
    stage: 4,
    label: 'ขั้นตอนที่ 4: สร้างโครงสร้างเนื้อหาการสอนภาพรวมและบันทึก Drive',
    status: 'pending',
    detail: 'รอเริ่มดำเนินการ',
    driveLinks: [],
  },
];

export function buildInitialWeekSteps(
  startWeek: number,
  endWeek: number,
  tqfData: TqfExtractedData | null,
  syllabusData: SyllabusExtractedData | null
): AutoWeekStepState[] {
  const s = Math.max(1, Math.min(15, Math.round(startWeek) || 1));
  const e = Math.max(s, Math.min(15, Math.round(endWeek) || 15));
  const list: AutoWeekStepState[] = [];
  for (let w = s; w <= e; w++) {
    const sylTopic = syllabusData?.weeklySchedule?.[w - 1]?.topics?.trim();
    const tqfTopic = tqfData?.teachingAndAssessmentPlan?.weeklyPlan?.[w - 1]?.topic?.trim();
    list.push({
      weekNumber: w,
      topic: sylTopic || tqfTopic || `หัวข้อการสอนสัปดาห์ที่ ${w}`,
      status: 'pending',
      detail: 'รอคิวสร้างเนื้อหาและสไลด์',
      completedSubStages: [],
      driveLinks: [],
    });
  }
  return list;
}

function escapeHtml(raw: string): string {
  return (raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function markdownToPrintableHtml(title: string, md: string): string {
  const lines = (md || '').split(/\r?\n/);
  const htmlLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      htmlLines.push('<div style="height:8px;"></div>');
      continue;
    }
    const formatInline = (txt: string) =>
      escapeHtml(txt).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

    if (line.startsWith('### ')) {
      htmlLines.push(
        `<h3 style="font-size:13pt;color:#1e3a8a;margin:14px 0 6px;font-weight:700;">${formatInline(line.slice(4))}</h3>`
      );
    } else if (line.startsWith('## ')) {
      htmlLines.push(
        `<h2 style="font-size:15pt;color:#0f172a;margin:18px 0 8px;border-bottom:1px solid #cbd5e1;padding-bottom:4px;font-weight:700;">${formatInline(line.slice(3))}</h2>`
      );
    } else if (line.startsWith('# ')) {
      htmlLines.push(
        `<h1 style="font-size:18pt;color:#0f172a;margin:0 0 12px;font-weight:800;">${formatInline(line.slice(2))}</h1>`
      );
    } else if (/^[-*•]\s+/.test(line)) {
      htmlLines.push(
        `<p style="margin:4px 0 4px 18px;font-size:11.5pt;line-height:1.6;">• ${formatInline(line.replace(/^[-*•]\s+/, ''))}</p>`
      );
    } else {
      htmlLines.push(
        `<p style="margin:5px 0;font-size:11.5pt;line-height:1.65;">${formatInline(line)}</p>`
      );
    }
  }

  return `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: 'Kanit', 'TH Sarabun New', sans-serif; color: #0f172a; padding: 28px; line-height: 1.6; }
</style>
</head>
<body>${htmlLines.join('\n')}</body>
</html>`;
}

async function runStudioJobAuto<T>(
  endpoint: string,
  payload: unknown,
  fallbackError: string,
  onStage: (msg: string) => void,
  maxPolls = 240
): Promise<T> {
  const startRes = await fetchApiJson<{ jobId: string; stage?: string }>(
    endpoint,
    () => ({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
    fallbackError,
    {
      warmSession: true,
      maxRetries: 2,
      onRetry: (attempt, max) => {
        onStage(`กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่ (${attempt}/${max})...`);
      },
    }
  );
  if (startRes.stage) onStage(startRes.stage);
  const result = await pollApiJob<T>(startRes.jobId, {
    onStageUpdate: onStage,
    fallbackError,
    maxPolls,
    intervalMs: 1500,
  });
  return result.data;
}

function makeDriveRecord(params: {
  id: string;
  name: string;
  webViewLink: string;
  uploadedAt: string;
  folderPath: string;
  stageNumber: StageNumber;
  weekNumber?: number;
  fileFormat: DriveSavedRecord['fileFormat'];
}): DriveSavedRecord {
  return {
    id: `drv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    fileId: params.id,
    name: params.name,
    webViewLink: params.webViewLink,
    folderPath: params.folderPath,
    stageNumber: params.stageNumber,
    weekNumber: params.weekNumber,
    fileFormat: params.fileFormat,
    savedAt: params.uploadedAt,
  };
}

/**
 * Full 15-Week End-to-End Automated Course Production & Direct Google Drive Save Pipeline.
 *
 * Enforces user-configured teaching duration (>= 90 mins/session), slide count (>= 60 slides/week),
 * and textbook depth (>= 20 A4 pages/week), generating:
 * - Stage 1–4 (Course Level): มคอ.3 archive, Course Syllabus (15 weeks), CLO/LO/SLO Mapping (CSO), Master Outline
 * - Stage 5–10 (Weekly Loop for startWeek..endWeek, default 1..15):
 *   Textbook (with illustrations) + 16:9 Slides (Google Slides + Asset Folder + Sources Sheet)
 *   + Lesson Plan (>= 90 min) + Pre/Post-test + Active Learning & Rubric + Storyboard & HeyGen
 */
export async function runFull15WeekAutoPipeline(
  params: AutoProduceRunParams
): Promise<AutoProduceResult> {
  const {
    rootFolderId,
    tqfData,
    tqfFile,
    tqfFileName,
    shouldCancel,
    onCourseFolderReady,
    onGlobalStepUpdate,
    onWeekStepUpdate,
    onOverallProgress,
    onStageDataReady,
    onDriveRecordsAdded,
  } = params;

  // Enforce required minimums: >= 90 mins/session, >= 60 slides/week, >= 20 textbook pages
  const safeDurationMins = Math.max(90, Math.min(240, Math.round(params.config.durationMinutesPerWeek) || 90));
  const safeSlidesPerWeek = Math.max(
    60,
    Math.min(STAGE6_MAX_SLIDES, Math.round(params.config.slidesPerWeek) || 60)
  );
  const safeTextbookPages = Math.max(20, Math.min(60, Math.round(params.config.textbookPagesPerWeek) || 20));
  const startWeek = Math.max(1, Math.min(15, Math.round(params.config.startWeek) || 1));
  const endWeek = Math.max(startWeek, Math.min(15, Math.round(params.config.endWeek) || 15));
  const totalWeeksRequested = endWeek - startWeek + 1;

  const getToken = () => getCachedGoogleAccessToken() || params.accessToken;

  const courseCode = tqfData.generalInfo.courseCode?.trim() || 'COURSE';
  const courseTitle =
    tqfData.generalInfo.courseTitleTh?.trim() ||
    tqfData.generalInfo.courseTitleEn?.trim() ||
    'รายวิชาใหม่';
  const courseLabel = `${courseCode} ${courseTitle}`.trim();
  const safeCourse = courseCode.replace(/[^\wก-๙-]+/g, '_');
  const resolvedRootId = rootFolderId || DEFAULT_DRIVE_FOLDER_ID;

  let completedGlobalSteps = 0;
  let completedWeeks = 0;
  let failedItems = 0;
  let totalFilesSaved = 0;

  // Total weighted units: 4 global steps + (totalWeeksRequested * 6 weekly stages)
  const totalUnits = 4 + totalWeeksRequested * 6;
  let completedUnits = 0;
  const calcPercent = (extraFraction = 0) =>
    Math.min(99, Math.max(2, Math.round(((completedUnits + extraFraction) / totalUnits) * 100)));

  // Prepare course root folder + standard stage folders upfront
  onOverallProgress(2, `กำลังเตรียมโฟลเดอร์รายวิชา "${courseCode}" บน Google Drive...`);
  const baseFolderInfo = await ensureCourseStageDriveFolder({
    accessToken: getToken(),
    rootFolderId: resolvedRootId,
    courseFolderName: courseCode,
    stageNumber: 3,
  });
  const courseFolderId = baseFolderInfo.courseFolderId;
  const courseFolderUrl = buildDriveFolderUrl(courseFolderId);
  onCourseFolderReady(courseFolderUrl, courseCode);

  const stageFolderCache = new Map<number, { folderId: string; folderPath: string }>();
  const getStageFolder = async (stage: StageNumber) => {
    const cached = stageFolderCache.get(stage);
    if (cached) return cached;

    if (stage === 1 || stage === 2) {
      const subName = '00-เอกสาร มคอ.3 และ Course Syllabus';
      const subId = await ensureDriveSubfolder({
        accessToken: getToken(),
        folderName: subName,
        parentFolderId: courseFolderId,
      });
      const res = { folderId: subId, folderPath: `${courseCode} / ${subName}` };
      stageFolderCache.set(1, res);
      stageFolderCache.set(2, res);
      return res;
    }

    const ensured = await ensureCourseStageDriveFolder({
      accessToken: getToken(),
      rootFolderId: resolvedRootId,
      courseFolderName: courseCode,
      stageNumber: stage,
    });
    const res = { folderId: ensured.folderId, folderPath: ensured.folderPath };
    stageFolderCache.set(stage, res);
    return res;
  };

  const stageWeekFolderCache = new Map<string, { folderId: string; folderPath: string }>();
  const getStageWeekFolder = async (
    stage: StageNumber,
    weekNum: number
  ): Promise<{ folderId: string; folderPath: string }> => {
    const weekFolderName = formatDriveWeekFolderName(weekNum);
    const cacheKey = `${stage}:${weekFolderName}`;
    const cached = stageWeekFolderCache.get(cacheKey);
    if (cached) return cached;

    const stageRoot = await getStageFolder(stage);
    const weekSubfolderId = await ensureDriveSubfolder({
      accessToken: getToken(),
      folderName: weekFolderName,
      parentFolderId: stageRoot.folderId,
    });
    const resolved = {
      folderId: weekSubfolderId,
      folderPath: `${stageRoot.folderPath} / ${weekFolderName}`,
    };
    stageWeekFolderCache.set(cacheKey, resolved);
    return resolved;
  };

  let syllabusData: SyllabusExtractedData | null = params.existingSyllabusData || null;
  let syllabusFileName = params.existingSyllabusFileName || '';
  let stage3Data: Stage3MappingData | null = params.existingStage3 || null;
  let stage4Data: Stage4CourseOutlineData | null = params.existingStage4 || null;

  const resolveWeekTopic = (wNum: number): string => {
    const sylItem = syllabusData?.weeklySchedule?.[wNum - 1];
    if (sylItem?.topics?.trim()) return sylItem.topics.trim();
    const tqfItem = tqfData.teachingAndAssessmentPlan?.weeklyPlan?.[wNum - 1];
    if (tqfItem?.topic?.trim()) return tqfItem.topic.trim();
    return `หัวข้อการสอนประจำสัปดาห์ที่ ${wNum}`;
  };

  // =========================================================================
  // GLOBAL STEP 1: Save มคอ.3 to Google Drive
  // =========================================================================
  if (shouldCancel()) {
    return {
      cancelled: true,
      completedGlobalSteps,
      completedWeeks,
      totalWeeksRequested,
      failedItems,
      totalFilesSaved,
      courseFolderUrl,
    };
  }
  try {
    onGlobalStepUpdate(1, {
      status: 'running',
      detail: 'กำลังบันทึกไฟล์ มคอ.3 และเอกสารสรุปเข้า Google Drive...',
    });
    onOverallProgress(calcPercent(0.2), 'ขั้นตอนที่ 1: กำลังบันทึกเอกสาร มคอ.3 เข้า Google Drive...');
    const folder = await getStageFolder(1);
    const records: DriveSavedRecord[] = [];
    const links: Array<{ name: string; url: string }> = [];

    if (tqfFile) {
      const uploadedOrig = await uploadBinaryFileToGoogleDrive({
        accessToken: getToken(),
        fileName: `${safeCourse}_มคอ3_ต้นฉบับ_${tqfFile.name}`,
        blob: tqfFile,
        mimeType: tqfFile.type || 'application/octet-stream',
        folderId: folder.folderId,
      });
      records.push(
        makeDriveRecord({
          ...uploadedOrig,
          folderPath: folder.folderPath,
          stageNumber: 1,
          fileFormat: 'media',
        })
      );
      links.push({ name: uploadedOrig.name, url: uploadedOrig.webViewLink });
    }

    const tqfHtml = markdownToPrintableHtml(
      `${courseCode} - ขั้นตอนที่ 1 สรุปข้อมูล มคอ.3`,
      tqfToMarkdown(tqfData)
    );
    const uploadedDoc = await uploadHtmlAsGoogleDoc({
      accessToken: getToken(),
      title: `${courseCode} - ขั้นตอนที่ 1 สรุปข้อมูล มคอ.3`,
      htmlContent: tqfHtml,
      folderId: folder.folderId,
    });
    records.push(
      makeDriveRecord({
        ...uploadedDoc,
        folderPath: folder.folderPath,
        stageNumber: 1,
        fileFormat: 'gdoc',
      })
    );
    links.push({ name: uploadedDoc.name, url: uploadedDoc.webViewLink });

    onDriveRecordsAdded(1, records);
    totalFilesSaved += records.length;
    completedGlobalSteps += 1;
    completedUnits += 1;
    onGlobalStepUpdate(1, {
      status: 'done',
      detail: `บันทึกเอกสาร มคอ.3 เข้า Google Drive แล้ว (${records.length} ไฟล์)`,
      driveLinks: links,
    });
  } catch (err) {
    failedItems += 1;
    completedUnits += 1;
    onGlobalStepUpdate(1, {
      status: 'error',
      detail: 'บันทึก มคอ.3 ไม่สำเร็จ',
      error: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในขั้นตอนที่ 1',
    });
  }

  // =========================================================================
  // GLOBAL STEP 2: Course Syllabus / Course Schedule (15 Weeks) + Save Drive
  // =========================================================================
  if (shouldCancel()) {
    return {
      cancelled: true,
      completedGlobalSteps,
      completedWeeks,
      totalWeeksRequested,
      failedItems,
      totalFilesSaved,
      courseFolderUrl,
    };
  }
  try {
    onGlobalStepUpdate(2, {
      status: 'running',
      detail: 'กำลังสร้าง Course Syllabus / แผนการสอน 15 สัปดาห์จาก มคอ.3...',
    });
    onOverallProgress(
      calcPercent(0.3),
      'ขั้นตอนที่ 2: กำลังสร้างและบันทึก Course Syllabus ครบ 15 สัปดาห์...'
    );

    if (!syllabusData) {
      const instantRaw = synthesizeCourseScheduleFromTqf(tqfData, null);
      syllabusData = normalizeSyllabusData(instantRaw);
      syllabusFileName = `${courseCode}_Course_Syllabus_15Weeks.json`;

      if ((tqfData.teachingAndAssessmentPlan?.weeklyPlan?.length || 0) > 0) {
        try {
          const refined = await runStudioJobAuto<SyllabusExtractedData>(
            '/api/syllabus/generate-from-tqf',
            { tqfData, syllabusData },
            'ไม่สามารถให้ AI วิเคราะห์ Course Syllabus เชิงลึกได้',
            (msg) => onGlobalStepUpdate(2, { detail: msg }),
            160
          );
          syllabusData = normalizeSyllabusData(refined);
        } catch {
          // Keep instant synthesized 15-week schedule
        }
      }

      onStageDataReady({
        stage: 2,
        syllabusData,
        syllabusFileName,
      });

      // Refresh week step labels with newly synthesized Course Syllabus topics
      for (let w = startWeek; w <= endWeek; w++) {
        onWeekStepUpdate(w, { topic: resolveWeekTopic(w) });
      }
    }

    const folder = await getStageFolder(2);
    const sylHtml = markdownToPrintableHtml(
      `${courseCode} - ขั้นตอนที่ 2 Course Syllabus รายสัปดาห์ (15 สัปดาห์)`,
      syllabusToMarkdown(syllabusData)
    );
    const uploadedDoc = await uploadHtmlAsGoogleDoc({
      accessToken: getToken(),
      title: `${courseCode} - ขั้นตอนที่ 2 Course Syllabus รายสัปดาห์`,
      htmlContent: sylHtml,
      folderId: folder.folderId,
    });
    const rec = makeDriveRecord({
      ...uploadedDoc,
      folderPath: folder.folderPath,
      stageNumber: 2,
      fileFormat: 'gdoc',
    });
    onDriveRecordsAdded(2, [rec]);
    totalFilesSaved += 1;
    completedGlobalSteps += 1;
    completedUnits += 1;
    onGlobalStepUpdate(2, {
      status: 'done',
      detail: `สร้างและบันทึก Course Syllabus (${syllabusData.weeklySchedule.length} สัปดาห์) เข้า Drive แล้ว`,
      driveLinks: [{ name: uploadedDoc.name, url: uploadedDoc.webViewLink }],
    });
  } catch (err) {
    failedItems += 1;
    completedUnits += 1;
    onGlobalStepUpdate(2, {
      status: 'error',
      detail: 'สร้าง Course Syllabus ไม่สำเร็จ',
      error: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในขั้นตอนที่ 2',
    });
  }

  // =========================================================================
  // GLOBAL STEP 3: CSO / CLO-LO-SLO & Mapping Table + Save Drive
  // =========================================================================
  if (shouldCancel()) {
    return {
      cancelled: true,
      completedGlobalSteps,
      completedWeeks,
      totalWeeksRequested,
      failedItems,
      totalFilesSaved,
      courseFolderUrl,
    };
  }
  try {
    onGlobalStepUpdate(3, {
      status: 'running',
      detail: 'กำลังสร้างตารางความสัมพันธ์ CLO / LO / SLO & Mapping (CSO)...',
    });
    onOverallProgress(
      calcPercent(0.3),
      'ขั้นตอนที่ 3: กำลังสร้างและบันทึกตาราง CLO / LO / SLO & Mapping (CSO)...'
    );

    if (!stage3Data) {
      const instant3 = synthesizeStage3TemplateFromCourseData(tqfData, syllabusData, null);
      try {
        const ai3 = await runStudioJobAuto<Stage3MappingData>(
          '/api/studio/stage3-mapping',
          { tqfData, syllabusData },
          'ไม่สามารถสร้างตาราง CLO / LO / SLO Mapping ได้',
          (msg) => onGlobalStepUpdate(3, { detail: msg })
        );
        stage3Data = synthesizeStage3TemplateFromCourseData(tqfData, syllabusData, ai3);
      } catch {
        stage3Data = instant3;
      }
      onStageDataReady({ stage: 3, stage3Mapping: stage3Data });
    }

    const folder = await getStageFolder(3);
    const built = buildStage3Export(stage3Data, courseLabel);
    const uploadedDoc = await uploadHtmlAsGoogleDoc({
      accessToken: getToken(),
      title: `${courseCode} - ขั้นตอนที่ 3 ตาราง CLO LO SLO และ Mapping`,
      htmlContent: built.html,
      folderId: folder.folderId,
    });
    const rec = makeDriveRecord({
      ...uploadedDoc,
      folderPath: folder.folderPath,
      stageNumber: 3,
      fileFormat: 'gdoc',
    });
    onDriveRecordsAdded(3, [rec]);
    totalFilesSaved += 1;
    completedGlobalSteps += 1;
    completedUnits += 1;
    onGlobalStepUpdate(3, {
      status: 'done',
      detail: 'สร้างและบันทึกตาราง CLO / LO / SLO & Mapping เข้า Drive แล้ว',
      driveLinks: [{ name: uploadedDoc.name, url: uploadedDoc.webViewLink }],
    });
  } catch (err) {
    failedItems += 1;
    completedUnits += 1;
    onGlobalStepUpdate(3, {
      status: 'error',
      detail: 'สร้างตาราง CLO / LO / SLO ไม่สำเร็จ',
      error: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในขั้นตอนที่ 3',
    });
  }

  // =========================================================================
  // GLOBAL STEP 4: Master Course Outline (15 Weeks) + Save Drive
  // =========================================================================
  if (shouldCancel()) {
    return {
      cancelled: true,
      completedGlobalSteps,
      completedWeeks,
      totalWeeksRequested,
      failedItems,
      totalFilesSaved,
      courseFolderUrl,
    };
  }
  try {
    onGlobalStepUpdate(4, {
      status: 'running',
      detail: `กำลังสังเคราะห์โครงสร้างเนื้อหาภาพรวมทั้ง 15 สัปดาห์ (${safeDurationMins} นาที/คาบ)...`,
    });
    onOverallProgress(
      calcPercent(0.3),
      'ขั้นตอนที่ 4: กำลังสร้างและบันทึกโครงสร้างเนื้อหาภาพรวมทั้งรายวิชา...'
    );

    if (!stage4Data) {
      stage4Data = await runStudioJobAuto<Stage4CourseOutlineData>(
        '/api/studio/stage4-outline',
        { tqfData, syllabusData, stage3Mapping: stage3Data },
        'ไม่สามารถสร้างโครงสร้างเนื้อหาภาพรวมได้',
        (msg) => onGlobalStepUpdate(4, { detail: msg })
      );
      onStageDataReady({ stage: 4, stage4Outline: stage4Data });
    }

    const folder = await getStageFolder(4);
    const built = buildStage4Export(stage4Data, courseLabel);
    const uploadedDoc = await uploadHtmlAsGoogleDoc({
      accessToken: getToken(),
      title: `${courseCode} - ขั้นตอนที่ 4 โครงสร้างเนื้อหาการสอนภาพรวม`,
      htmlContent: built.html,
      folderId: folder.folderId,
    });
    const rec = makeDriveRecord({
      ...uploadedDoc,
      folderPath: folder.folderPath,
      stageNumber: 4,
      fileFormat: 'gdoc',
    });
    onDriveRecordsAdded(4, [rec]);
    totalFilesSaved += 1;
    completedGlobalSteps += 1;
    completedUnits += 1;
    onGlobalStepUpdate(4, {
      status: 'done',
      detail: 'สร้างและบันทึกโครงสร้างเนื้อหาภาพรวมเข้า Drive แล้ว',
      driveLinks: [{ name: uploadedDoc.name, url: uploadedDoc.webViewLink }],
    });
  } catch (err) {
    failedItems += 1;
    completedUnits += 1;
    onGlobalStepUpdate(4, {
      status: 'error',
      detail: 'สร้างโครงสร้างเนื้อหาภาพรวมไม่สำเร็จ',
      error: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในขั้นตอนที่ 4',
    });
  }

  // =========================================================================
  // WEEKLY LOOP: Weeks startWeek .. endWeek (Default: ALL 15 Weeks 1..15)
  // Generates Stages 5, 6, 7, 8, 9, 10 for every week & saves directly to Drive
  // =========================================================================
  const closText = (tqfData.aimsAndObjectives?.clos || [])
    .map((c) => `${c.code}: ${c.description}`)
    .join('\n');

  for (let weekNumber = startWeek; weekNumber <= endWeek; weekNumber++) {
    if (shouldCancel()) {
      return {
        cancelled: true,
        completedGlobalSteps,
        completedWeeks,
        totalWeeksRequested,
        failedItems,
        totalFilesSaved,
        courseFolderUrl,
      };
    }

    const weekPad = String(weekNumber).padStart(2, '0');
    const weekTopic = resolveWeekTopic(weekNumber);
    const existingBundle = params.existingWeeklyData?.[weekNumber];

    let stage5Data: TextbookGeneratedData | null = existingBundle?.stage5Textbook || null;
    let stage6Data: Stage6SlidesData | null = existingBundle?.stage6Slides || null;
    let stage7Data: Stage7LessonPlanData | null = existingBundle?.stage7LessonPlan || null;
    let stage8Data: Stage8AssessmentData | null = existingBundle?.stage8Assessment || null;
    let stage9Data: Stage9ActivityData | null = existingBundle?.stage9Activity || null;
    let stage10Data: Stage10VideoPackageData | null = existingBundle?.stage10Video || null;

    const weekCompletedSubs: StageNumber[] = [];
    const weekDriveLinks: Array<{ name: string; url: string; stage: StageNumber }> = [];
    const weekErrors: string[] = [];

    const updateWeek = (patch: Partial<Omit<AutoWeekStepState, 'weekNumber'>>) => {
      onWeekStepUpdate(weekNumber, {
        topic: weekTopic,
        completedSubStages: [...weekCompletedSubs],
        driveLinks: [...weekDriveLinks],
        ...patch,
      });
    };

    updateWeek({
      status: 'running',
      activeStage: 5,
      detail: `เริ่มดำเนินการสัปดาห์ที่ ${weekNumber}/${endWeek} (${safeDurationMins} นาที · สไลด์ ${safeSlidesPerWeek} หน้า)...`,
    });

    // -----------------------------------------------------------------------
    // STAGE 5: Weekly Textbook (>= 90 mins teaching depth, user-chosen A4 pages)
    // -----------------------------------------------------------------------
    try {
      updateWeek({
        activeStage: 5,
        detail: `ขั้นที่ 5: กำลังวางโครงร่างเอกสารประกอบการสอน (${safeTextbookPages} หน้า / ≥ ${safeDurationMins} นาที)...`,
      });
      onOverallProgress(
        calcPercent(0.2),
        `สัปดาห์ที่ ${weekNumber}/${endWeek} · ขั้นตอนที่ 5: สร้างเอกสารประกอบการสอน (${safeTextbookPages} หน้า A4)...`
      );

      if (!stage5Data || (stage5Data.sections?.length || 0) === 0) {
        const weekIdx = weekNumber - 1;
        const sylWeek = syllabusData?.weeklySchedule?.[weekIdx];
        const subtopics =
          sylWeek?.subtopicEntries?.map((s) => s.subtopic).filter(Boolean) ||
          sylWeek?.subtopics?.filter(Boolean) ||
          [weekTopic];
        const activeSubtopicTitle = subtopics[0] || weekTopic;

        const textbookConfig: TextbookInputConfig = {
          selectedWeekIndex: weekIdx,
          courseLabel,
          weekLabel: sylWeek?.week || `สัปดาห์ที่ ${weekNumber}`,
          mainTopic: weekTopic,
          subtopics,
          activeSubtopicIndex: 0,
          activeSubtopicTitle,
          closAndIndicators: closText || 'สอดคล้องตามผลลัพธ์การเรียนรู้ของรายวิชา (มคอ.3)',
          communicationLanguage: 'ภาษาไทย (ทับศัพท์เทคนิคภาษาอังกฤษ)',
          learnerAudience: 'นักศึกษามหาวิทยาลัย Gen Z',
          bloomTaxonomyLevels: ['เข้าใจ (Understand)', 'ประยุกต์ใช้ (Apply)', 'วิเคราะห์ (Analyze)'],
          targetAudienceLanguage: 'ภาษาไทยชัดเจน อ่านง่าย ทันสมัย พร้อมกรณีศึกษาและภาพประกอบ',
          targetPages: safeTextbookPages,
          additionalNotes: `เนื้อหาต้องมีความลึกและละเอียดเพียงพอสำหรับการสอนอย่างน้อยคาบละ ${safeDurationMins} นาที (รองรับการนำไปสร้างสไลด์อย่างน้อย ${safeSlidesPerWeek} หน้า) พร้อมใช้ข้อมูลทันสมัยไม่เกิน 10 ปีนับจากปีปัจจุบัน`,
          referenceSummary: `มคอ.3 (${tqfFileName}) และ Course Syllabus (${syllabusFileName || 'สร้างจาก มคอ.3'})`,
          integrateTqfMismatch: true,
          tqfMatchedTopic: tqfData.teachingAndAssessmentPlan?.weeklyPlan?.[weekIdx]?.topic || '',
        };

        const blueprint = await runStudioJobAuto<TextbookBlueprintData>(
          '/api/generate/textbook/blueprint',
          { config: textbookConfig, tqfData, syllabusData },
          `ไม่สามารถวางโครงร่างเอกสารประกอบการสอนสัปดาห์ที่ ${weekNumber} ได้`,
          (msg) => updateWeek({ activeStage: 5, detail: `ขั้นที่ 5: ${msg}` }),
          200
        );

        const sections: TextbookSection[] = [];
        const chapters = blueprint.chapters || [];
        for (let i = 0; i < chapters.length; i++) {
          if (shouldCancel()) {
            return {
              cancelled: true,
              completedGlobalSteps,
              completedWeeks,
              totalWeeksRequested,
              failedItems,
              totalFilesSaved,
              courseFolderUrl,
            };
          }
          const ch = chapters[i];
          updateWeek({
            activeStage: 5,
            detail: `ขั้นที่ 5: เขียนตอนที่ ${ch.chapterNumber}/${chapters.length} (${ch.title})...`,
          });
          onOverallProgress(
            calcPercent((i + 1) / Math.max(1, chapters.length)),
            `สัปดาห์ที่ ${weekNumber}/${endWeek} · ขั้นตอนที่ 5: เขียนเนื้อหาตอนที่ ${ch.chapterNumber}/${chapters.length}...`
          );

          const prevSummary = sections
            .map((s) => `- ${s.title}: ${s.markdown.slice(0, 360).replace(/\n+/g, ' ')}...`)
            .join('\n');

          const newSection = await runStudioJobAuto<TextbookSection>(
            '/api/generate/textbook/chapter',
            {
              config: textbookConfig,
              blueprint,
              chapterNumber: ch.chapterNumber,
              previousChaptersSummary: prevSummary,
              tqfData,
              syllabusData,
            },
            `ไม่สามารถเขียนเอกสารสัปดาห์ที่ ${weekNumber} ตอนที่ ${ch.chapterNumber} ได้`,
            (msg) => updateWeek({ activeStage: 5, detail: `ขั้นที่ 5: ${msg}` }),
            240
          );
          sections.push(newSection);
        }

        const nowIso = new Date().toISOString();
        const weekRecord: WeekTextbookRecord = {
          weekIndex: weekIdx,
          weekLabel: textbookConfig.weekLabel,
          mainTopic: weekTopic,
          subtopics,
          closAndIndicators: textbookConfig.closAndIndicators,
          subtopicRecords: {
            0: {
              subtopicIndex: 0,
              subtopicTitle: activeSubtopicTitle,
              config: textbookConfig,
              blueprint,
              sections,
              updatedAt: nowIso,
            },
          },
          updatedAt: nowIso,
        };

        stage5Data = {
          title: blueprint.title || weekTopic,
          subtitle: blueprint.subtitle || courseLabel,
          weekLabel: textbookConfig.weekLabel,
          selectedWeekIndex: weekIdx,
          activeSubtopicIndex: 0,
          generatedAt: nowIso,
          config: textbookConfig,
          blueprint,
          sections,
          subtopicRecords: weekRecord.subtopicRecords,
          weekRecords: { [weekIdx]: weekRecord },
          fullMarkdown: sections.map((s) => `## ${s.title}\n\n${s.markdown}`).join('\n\n---\n\n'),
        };
        onStageDataReady({ stage: 5, weekNumber, stage5Textbook: stage5Data });
      }

      const stage5WeekFolderName = formatDriveWeekFolderName(weekNumber);
      updateWeek({
        activeStage: 5,
        detail: `ขั้นที่ 5: กำลังบันทึกเอกสารประกอบการสอนเข้าโฟลเดอร์ ${stage5WeekFolderName}...`,
      });
      const stage5WeekFolder = await getStageWeekFolder(5, weekNumber);
      const weekSubfolderId = stage5WeekFolder.folderId;
      const weekFolderPath = stage5WeekFolder.folderPath;
      const docTitle = `${courseCode} สัปดาห์ที่ ${weekNumber} - เอกสารประกอบการสอนฉบับเต็ม`;
      let uploadedDoc;
      try {
        const docxBlob = await buildStage5DocxBlob({
          title: stage5Data.title || `เอกสารประกอบการสอน สัปดาห์ที่ ${weekNumber}`,
          metaLines: [`สัปดาห์ที่ ${weekNumber}: ${stage5Data.weekLabel} (${safeDurationMins} นาที)`],
          includeAutoToc: true,
          sections: (stage5Data.sections || []).map((sec, idx) => ({
            heading: sec.title,
            markdown: sec.markdown,
            illustrations: sec.illustrations,
            groundingSources: sec.groundingSources,
            pageBreakBefore: idx > 0,
          })),
        });
        uploadedDoc = await uploadBinaryFileToGoogleDrive({
          accessToken: getToken(),
          fileName: docTitle,
          blob: docxBlob,
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          targetMimeType: 'application/vnd.google-apps.document',
          folderId: weekSubfolderId,
        });
      } catch {
        const built = buildStage5Export(stage5Data, courseLabel);
        uploadedDoc = await uploadHtmlAsGoogleDoc({
          accessToken: getToken(),
          title: docTitle,
          htmlContent: built.html,
          folderId: weekSubfolderId,
        });
      }

      onDriveRecordsAdded(
        5,
        [
          makeDriveRecord({
            ...uploadedDoc,
            folderPath: weekFolderPath,
            stageNumber: 5,
            weekNumber,
            fileFormat: 'gdoc',
          }),
        ],
        weekNumber
      );
      totalFilesSaved += 1;
      weekCompletedSubs.push(5);
      weekDriveLinks.push({ name: `เอกสาร W${weekPad}`, url: uploadedDoc.webViewLink, stage: 5 });
    } catch (err) {
      failedItems += 1;
      weekErrors.push(
        `ขั้นที่ 5: ${err instanceof Error ? err.message : 'สร้าง/บันทึกเอกสารไม่สำเร็จ'}`
      );
    }
    completedUnits += 1;

    if (shouldCancel()) {
      return {
        cancelled: true,
        completedGlobalSteps,
        completedWeeks,
        totalWeeksRequested,
        failedItems,
        totalFilesSaved,
        courseFolderUrl,
      };
    }

    // -----------------------------------------------------------------------
    // STAGE 6: 16:9 Teaching Slides (>= 60 slides, >= 90 min) + Asset Folder + Sheet + Google Slides
    // -----------------------------------------------------------------------
    try {
      updateWeek({
        activeStage: 6,
        detail: `ขั้นที่ 6: กำลังสร้างสไลด์ 16:9 จำนวน ${safeSlidesPerWeek} หน้า (${safeDurationMins} นาที) + ภาพ Pixabay/Pexels + โลโก้ SPU...`,
      });
      onOverallProgress(
        calcPercent(0.25),
        `สัปดาห์ที่ ${weekNumber}/${endWeek} · ขั้นตอนที่ 6: สร้างสไลด์ ${safeSlidesPerWeek} หน้า (${safeDurationMins} นาที)...`
      );

      if (!stage6Data || (stage6Data.slides?.length || 0) < safeSlidesPerWeek) {
        const rawSlides = await runStudioJobAuto<Stage6SlidesData>(
          '/api/studio/stage6-slides',
          {
            tqfData,
            syllabusData,
            stage3Mapping: stage3Data,
            stage4Outline: stage4Data,
            stage5Textbook: stage5Data,
            weekNumber,
            targetSlideCount: safeSlidesPerWeek,
            designConfig: {
              durationMinutes: safeDurationMins,
              targetSlideCount: safeSlidesPerWeek,
              audience: 'Gen Z',
            },
          },
          `ไม่สามารถสร้างสไลด์สัปดาห์ที่ ${weekNumber} ได้`,
          (msg) => updateWeek({ activeStage: 6, detail: `ขั้นที่ 6: ${msg}` }),
          safeSlidesPerWeek > 45 ? 450 : 260
        );
        const audited = await auditStage6BeforeExport(rawSlides, { verifyRemoteImages: false });
        stage6Data = audited.sanitizedData;
        onStageDataReady({ stage: 6, weekNumber, stage6Slides: stage6Data });
      }

      const folder = await getStageWeekFolder(6, weekNumber);
      const records: DriveSavedRecord[] = [];
      const driveLinksByKey: Record<string, string> = {};
      let mediaFolderUrl: string | undefined;

      const uploadableAssets = buildStage6UploadableMediaItems({
        data: stage6Data,
        localVideoFiles: new Map(),
        extraLocalFiles: new Map(),
        includeRemoteStockImages: true,
      });

      if (uploadableAssets.length > 0) {
        const mediaSubfolderName = `${safeCourse}_Week${weekPad}_Assets`;
        updateWeek({
          activeStage: 6,
          detail: `ขั้นที่ 6: กำลังรวบรวมภาพ ${uploadableAssets.length} ไฟล์เข้าโฟลเดอร์ Asset...`,
        });
        const mediaFolderId = await ensureDriveSubfolder({
          accessToken: getToken(),
          folderName: mediaSubfolderName,
          parentFolderId: folder.folderId,
        });
        mediaFolderUrl = buildDriveFolderUrl(mediaFolderId);
        const mediaFolderPath = `${folder.folderPath} / ${mediaSubfolderName}`;

        for (let i = 0; i < uploadableAssets.length; i++) {
          const item = uploadableAssets[i];
          try {
            const blob = await item.getBlob();
            const uploadedAsset = await uploadBinaryFileToGoogleDrive({
              accessToken: getToken(),
              fileName: item.fileName,
              blob,
              mimeType: item.mimeType || blob.type || 'image/png',
              folderId: mediaFolderId,
            });
            driveLinksByKey[item.attributionKey] = uploadedAsset.webViewLink;
            records.push(
              makeDriveRecord({
                ...uploadedAsset,
                folderPath: mediaFolderPath,
                stageNumber: 6,
                weekNumber,
                fileFormat: 'media',
              })
            );
          } catch {
            // Skip unreachable image without aborting remaining assets
          }
        }
      }

      updateWeek({ activeStage: 6, detail: 'ขั้นที่ 6: กำลังสร้าง Google Sheet แหล่งที่มาภาพ...' });
      const entries = collectStage6MediaAttribution(stage6Data, driveLinksByKey);
      const csvContent = buildStage6MediaAttributionCsv(entries);
      const uploadedSheet = await uploadCsvAsGoogleSheet({
        accessToken: getToken(),
        title: `${safeCourse}_Week${weekPad}_แหล่งที่มาภาพ_และลิงก์_Asset`,
        csvContent,
        folderId: folder.folderId,
      });
      records.push(
        makeDriveRecord({
          ...uploadedSheet,
          folderPath: folder.folderPath,
          stageNumber: 6,
          weekNumber,
          fileFormat: 'gsheet',
        })
      );

      stage6Data = {
        ...stage6Data,
        attributionSheetUrl: uploadedSheet.webViewLink,
        assetFolderUrl: mediaFolderUrl || buildDriveFolderUrl(folder.folderId),
      };
      onStageDataReady({ stage: 6, weekNumber, stage6Slides: stage6Data });

      updateWeek({ activeStage: 6, detail: 'ขั้นที่ 6: กำลังบันทึกสไลด์ 16:9 เป็น Google Slides...' });
      const pptxBlob = await buildSlidesPptxBlob(stage6Data, courseCode, courseTitle);
      const uploadedSlides = await uploadBinaryFileToGoogleDrive({
        accessToken: getToken(),
        fileName: `${safeCourse}_Week${weekPad}_Slides_${stage6Data.slides.length}หน้า_${safeDurationMins}นาที`,
        blob: pptxBlob,
        mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        targetMimeType: 'application/vnd.google-apps.presentation',
        folderId: folder.folderId,
      });
      records.unshift(
        makeDriveRecord({
          ...uploadedSlides,
          folderPath: folder.folderPath,
          stageNumber: 6,
          weekNumber,
          fileFormat: 'gslides',
        })
      );

      onDriveRecordsAdded(6, records, weekNumber);
      totalFilesSaved += records.length;
      weekCompletedSubs.push(6);
      weekDriveLinks.push({
        name: `สไลด์ W${weekPad} (${stage6Data.slides.length} หน้า)`,
        url: uploadedSlides.webViewLink,
        stage: 6,
      });
    } catch (err) {
      failedItems += 1;
      weekErrors.push(
        `ขั้นที่ 6: ${err instanceof Error ? err.message : 'สร้าง/บันทึกสไลด์ไม่สำเร็จ'}`
      );
    }
    completedUnits += 1;

    if (shouldCancel()) {
      return {
        cancelled: true,
        completedGlobalSteps,
        completedWeeks,
        totalWeeksRequested,
        failedItems,
        totalFilesSaved,
        courseFolderUrl,
      };
    }

    // -----------------------------------------------------------------------
    // STAGE 7: Lesson Plan (>= 90 minutes) + Save Drive
    // -----------------------------------------------------------------------
    try {
      updateWeek({
        activeStage: 7,
        detail: `ขั้นที่ 7: กำลังสร้างและบันทึกแผนการสอน (${safeDurationMins} นาที)...`,
      });
      onOverallProgress(
        calcPercent(0.3),
        `สัปดาห์ที่ ${weekNumber}/${endWeek} · ขั้นตอนที่ 7: สร้างแผนการสอน (${safeDurationMins} นาที)...`
      );

      if (!stage7Data) {
        stage7Data = await runStudioJobAuto<Stage7LessonPlanData>(
          '/api/studio/stage7-lesson-plan',
          {
            tqfData,
            syllabusData,
            stage3Mapping: stage3Data,
            stage5Textbook: stage5Data,
            stage6Slides: stage6Data,
            weekNumber,
          },
          `ไม่สามารถสร้างแผนการสอนสัปดาห์ที่ ${weekNumber} ได้`,
          (msg) => updateWeek({ activeStage: 7, detail: `ขั้นที่ 7: ${msg}` })
        );
        onStageDataReady({ stage: 7, weekNumber, stage7LessonPlan: stage7Data });
      }

      const folder = await getStageWeekFolder(7, weekNumber);
      const built = buildStage7Export(stage7Data, courseLabel);
      const uploadedDoc = await uploadHtmlAsGoogleDoc({
        accessToken: getToken(),
        title: `${courseCode} สัปดาห์ที่ ${weekNumber} - แผนการสอน ${safeDurationMins} นาที`,
        htmlContent: built.html,
        folderId: folder.folderId,
      });
      onDriveRecordsAdded(
        7,
        [
          makeDriveRecord({
            ...uploadedDoc,
            folderPath: folder.folderPath,
            stageNumber: 7,
            weekNumber,
            fileFormat: 'gdoc',
          }),
        ],
        weekNumber
      );
      totalFilesSaved += 1;
      weekCompletedSubs.push(7);
      weekDriveLinks.push({ name: `แผนสอน W${weekPad}`, url: uploadedDoc.webViewLink, stage: 7 });
    } catch (err) {
      failedItems += 1;
      weekErrors.push(
        `ขั้นที่ 7: ${err instanceof Error ? err.message : 'สร้าง/บันทึกแผนการสอนไม่สำเร็จ'}`
      );
    }
    completedUnits += 1;

    if (shouldCancel()) {
      return {
        cancelled: true,
        completedGlobalSteps,
        completedWeeks,
        totalWeeksRequested,
        failedItems,
        totalFilesSaved,
        courseFolderUrl,
      };
    }

    // -----------------------------------------------------------------------
    // STAGE 8: Pre-test & Post-test Assessment + Save Drive
    // -----------------------------------------------------------------------
    try {
      updateWeek({
        activeStage: 8,
        detail: 'ขั้นที่ 8: กำลังสร้างและบันทึกข้อสอบ Pre-test & Post-test...',
      });
      onOverallProgress(
        calcPercent(0.3),
        `สัปดาห์ที่ ${weekNumber}/${endWeek} · ขั้นตอนที่ 8: สร้างข้อสอบ Pre-test & Post-test...`
      );

      if (!stage8Data) {
        stage8Data = await runStudioJobAuto<Stage8AssessmentData>(
          '/api/studio/stage8-assessment',
          {
            tqfData,
            syllabusData,
            stage3Mapping: stage3Data,
            stage5Textbook: stage5Data,
            weekNumber,
            questionConfig: { easyCount: 2, mediumCount: 2, hardCount: 1 },
          },
          `ไม่สามารถสร้างข้อสอบสัปดาห์ที่ ${weekNumber} ได้`,
          (msg) => updateWeek({ activeStage: 8, detail: `ขั้นที่ 8: ${msg}` })
        );
        onStageDataReady({ stage: 8, weekNumber, stage8Assessment: stage8Data });
      }

      const folder = await getStageWeekFolder(8, weekNumber);
      const built = buildStage8Export(stage8Data, courseLabel);
      const uploadedDoc = await uploadHtmlAsGoogleDoc({
        accessToken: getToken(),
        title: `${courseCode} สัปดาห์ที่ ${weekNumber} - ข้อสอบ Pre-test และ Post-test`,
        htmlContent: built.html,
        folderId: folder.folderId,
      });
      onDriveRecordsAdded(
        8,
        [
          makeDriveRecord({
            ...uploadedDoc,
            folderPath: folder.folderPath,
            stageNumber: 8,
            weekNumber,
            fileFormat: 'gdoc',
          }),
        ],
        weekNumber
      );
      totalFilesSaved += 1;
      weekCompletedSubs.push(8);
      weekDriveLinks.push({ name: `ข้อสอบ W${weekPad}`, url: uploadedDoc.webViewLink, stage: 8 });
    } catch (err) {
      failedItems += 1;
      weekErrors.push(
        `ขั้นที่ 8: ${err instanceof Error ? err.message : 'สร้าง/บันทึกข้อสอบไม่สำเร็จ'}`
      );
    }
    completedUnits += 1;

    if (shouldCancel()) {
      return {
        cancelled: true,
        completedGlobalSteps,
        completedWeeks,
        totalWeeksRequested,
        failedItems,
        totalFilesSaved,
        courseFolderUrl,
      };
    }

    // -----------------------------------------------------------------------
    // STAGE 9: Active Learning Activity & Rubric + Save Drive
    // -----------------------------------------------------------------------
    try {
      updateWeek({
        activeStage: 9,
        detail: 'ขั้นที่ 9: กำลังสร้างและบันทึกกิจกรรม Active Learning & Rubric...',
      });
      onOverallProgress(
        calcPercent(0.3),
        `สัปดาห์ที่ ${weekNumber}/${endWeek} · ขั้นตอนที่ 9: สร้างกิจกรรมและ Rubric...`
      );

      if (!stage9Data) {
        try {
          stage9Data = await runStudioJobAuto<Stage9ActivityData>(
            '/api/studio/stage9-activity',
            {
              tqfData,
              syllabusData,
              stage3Mapping: stage3Data,
              stage5Textbook: stage5Data,
              weekNumber,
            },
            `ไม่สามารถสร้างกิจกรรมสัปดาห์ที่ ${weekNumber} ได้`,
            (msg) => updateWeek({ activeStage: 9, detail: `ขั้นที่ 9: ${msg}` })
          );
        } catch {
          stage9Data = synthesizeStage9TemplateFromCourseData({
            weekNumber,
            weekTopic,
            tqf: tqfData,
            syllabus: syllabusData,
            stage3: stage3Data,
            existing: null,
          });
        }
        onStageDataReady({ stage: 9, weekNumber, stage9Activity: stage9Data });
      }

      const folder = await getStageWeekFolder(9, weekNumber);
      const built = buildStage9Export(stage9Data, courseLabel);
      const uploadedDoc = await uploadHtmlAsGoogleDoc({
        accessToken: getToken(),
        title: `${courseCode} สัปดาห์ที่ ${weekNumber} - กิจกรรม Active Learning ใบงาน และ Rubric`,
        htmlContent: built.html,
        folderId: folder.folderId,
      });
      onDriveRecordsAdded(
        9,
        [
          makeDriveRecord({
            ...uploadedDoc,
            folderPath: folder.folderPath,
            stageNumber: 9,
            weekNumber,
            fileFormat: 'gdoc',
          }),
        ],
        weekNumber
      );
      totalFilesSaved += 1;
      weekCompletedSubs.push(9);
      weekDriveLinks.push({ name: `กิจกรรม W${weekPad}`, url: uploadedDoc.webViewLink, stage: 9 });
    } catch (err) {
      failedItems += 1;
      weekErrors.push(
        `ขั้นที่ 9: ${err instanceof Error ? err.message : 'สร้าง/บันทึกกิจกรรมไม่สำเร็จ'}`
      );
    }
    completedUnits += 1;

    if (shouldCancel()) {
      return {
        cancelled: true,
        completedGlobalSteps,
        completedWeeks,
        totalWeeksRequested,
        failedItems,
        totalFilesSaved,
        courseFolderUrl,
      };
    }

    // -----------------------------------------------------------------------
    // STAGE 10: Storyboard Version B + HeyGen Scripts + CSV + Save Drive
    // -----------------------------------------------------------------------
    try {
      updateWeek({
        activeStage: 10,
        detail: 'ขั้นที่ 10: กำลังสร้างและบันทึก Storyboard + บทพูด HeyGen...',
      });
      onOverallProgress(
        calcPercent(0.3),
        `สัปดาห์ที่ ${weekNumber}/${endWeek} · ขั้นตอนที่ 10: สร้าง Storyboard และบทพูด HeyGen...`
      );

      if (!stage10Data) {
        try {
          stage10Data = await runStudioJobAuto<Stage10VideoPackageData>(
            '/api/studio/stage10-video',
            {
              tqfData,
              syllabusData,
              stage5Textbook: stage5Data,
              stage6Slides: stage6Data,
              weekNumber,
            },
            `ไม่สามารถสร้าง Storyboard สัปดาห์ที่ ${weekNumber} ได้`,
            (msg) => updateWeek({ activeStage: 10, detail: `ขั้นที่ 10: ${msg}` })
          );
        } catch {
          stage10Data = synthesizeStage10VersionBFromCourseData({
            weekNumber,
            weekTopic,
            tqf: tqfData,
            stage3: stage3Data,
            stage6Slides: stage6Data,
            existing: null,
          });
        }
        onStageDataReady({ stage: 10, weekNumber, stage10Video: stage10Data });
      }

      const folder = await getStageWeekFolder(10, weekNumber);
      const standardBaseName = `${safeCourse}_week${weekPad}`;
      const normalized10: Stage10VideoPackageData = {
        ...stage10Data,
        courseCode,
        weekNumber,
      };
      const records: DriveSavedRecord[] = [];

      // 1. Storyboard Version B (Google Docs)
      const builtSb = buildStage10Export(normalized10, courseLabel);
      const uploadedSb = await uploadHtmlAsGoogleDoc({
        accessToken: getToken(),
        title: `${standardBaseName}_Storyboard`,
        htmlContent: builtSb.html,
        folderId: folder.folderId,
      });
      records.push(
        makeDriveRecord({
          ...uploadedSb,
          folderPath: folder.folderPath,
          stageNumber: 10,
          weekNumber,
          fileFormat: 'gdoc',
        })
      );

      // 2. HeyGen & บทพูด (Google Docs + Full TXT + บทพูด Docs + Script TXT + CSV) for ALL clips
      const clips = normalized10.clips || [];
      for (let i = 0; i < clips.length; i++) {
        const clip = clips[i];
        const clipCode = clip.clipCode || `C${23 + i}`;
        const clipPrefix = clips.length > 1 ? `${standardBaseName}_${clipCode}` : standardBaseName;
        const exportedHg = buildHeyGenExpandedExport({
          clip,
          courseCode,
          weekNumber,
        });

        // 2a. HeyGen ฉบับขยาย (Google Docs)
        const uploadedHg = await uploadHtmlAsGoogleDoc({
          accessToken: getToken(),
          title: `${clipPrefix}_HeyGen_ฉบับขยาย`,
          htmlContent: exportedHg.html,
          folderId: folder.folderId,
        });
        records.push(
          makeDriveRecord({
            ...uploadedHg,
            folderPath: folder.folderPath,
            stageNumber: 10,
            weekNumber,
            fileFormat: 'gdoc',
          })
        );

        // 2b. HeyGen ฉบับขยาย (.txt)
        const uploadedHgTxt = await uploadBinaryFileToGoogleDrive({
          accessToken: getToken(),
          fileName: `${clipPrefix}_HeyGen_ฉบับขยาย.txt`,
          blob: new Blob([exportedHg.plainText], { type: 'text/plain;charset=utf-8' }),
          mimeType: 'text/plain',
          folderId: folder.folderId,
        });
        records.push(
          makeDriveRecord({
            ...uploadedHgTxt,
            folderPath: folder.folderPath,
            stageNumber: 10,
            weekNumber,
            fileFormat: 'txt',
          })
        );

        // 2c. บทพูดบรรยาย (Google Docs)
        const uploadedScriptDoc = await uploadHtmlAsGoogleDoc({
          accessToken: getToken(),
          title: `${clipPrefix}_บทพูด`,
          htmlContent: exportedHg.scriptHtml,
          folderId: folder.folderId,
        });
        records.push(
          makeDriveRecord({
            ...uploadedScriptDoc,
            folderPath: folder.folderPath,
            stageNumber: 10,
            weekNumber,
            fileFormat: 'gdoc',
          })
        );

        // 2d. เฉพาะบทพูด Script (.txt)
        const uploadedScriptTxt = await uploadBinaryFileToGoogleDrive({
          accessToken: getToken(),
          fileName: `${clipPrefix}_บทพูด_Script.txt`,
          blob: new Blob([exportedHg.scriptOnlyText], { type: 'text/plain;charset=utf-8' }),
          mimeType: 'text/plain',
          folderId: folder.folderId,
        });
        records.push(
          makeDriveRecord({
            ...uploadedScriptTxt,
            folderPath: folder.folderPath,
            stageNumber: 10,
            weekNumber,
            fileFormat: 'txt',
          })
        );

        // 2e. ตาราง HeyGen (.csv)
        const csvStr = buildHeyGenCsvContent(clip);
        const uploadedCsv = await uploadBinaryFileToGoogleDrive({
          accessToken: getToken(),
          fileName: `${clipPrefix}_HeyGen.csv`,
          blob: new Blob([csvStr], { type: 'text/csv;charset=utf-8' }),
          mimeType: 'text/csv',
          folderId: folder.folderId,
        });
        records.push(
          makeDriveRecord({
            ...uploadedCsv,
            folderPath: folder.folderPath,
            stageNumber: 10,
            weekNumber,
            fileFormat: 'csv',
          })
        );
      }

      onDriveRecordsAdded(10, records, weekNumber);
      totalFilesSaved += records.length;
      weekCompletedSubs.push(10);
      weekDriveLinks.push({ name: `Storyboard + HeyGen + บทพูด W${weekPad}`, url: uploadedSb.webViewLink, stage: 10 });
    } catch (err) {
      failedItems += 1;
      weekErrors.push(
        `ขั้นที่ 10: ${err instanceof Error ? err.message : 'สร้าง/บันทึก Storyboard ไม่สำเร็จ'}`
      );
    }
    completedUnits += 1;

    if (weekErrors.length === 0) {
      completedWeeks += 1;
      updateWeek({
        status: 'done',
        activeStage: undefined,
        detail: `บันทึกเข้า Google Drive ครบทั้ง 6 รายการ (เอกสาร, สไลด์, แผนสอน, ข้อสอบ, กิจกรรม, Storyboard)`,
      });
    } else {
      updateWeek({
        status: 'error',
        activeStage: undefined,
        detail: `สำเร็จ ${weekCompletedSubs.length}/6 รายการในสัปดาห์นี้`,
        error: weekErrors.join(' | '),
      });
    }
  }

  onOverallProgress(
    100,
    failedItems === 0
      ? `สร้างและบันทึกครบทั้งหมด ${totalWeeksRequested} สัปดาห์เข้า Google Drive สำเร็จแล้ว (รวม ${totalFilesSaved} ไฟล์)`
      : `ดำเนินการเสร็จสิ้น ${completedWeeks}/${totalWeeksRequested} สัปดาห์ (บันทึกเข้า Drive ${totalFilesSaved} ไฟล์ · พบข้อขัดข้อง ${failedItems} รายการ)`
  );

  return {
    cancelled: false,
    completedGlobalSteps,
    completedWeeks,
    totalWeeksRequested,
    failedItems,
    totalFilesSaved,
    courseFolderUrl,
  };
}
