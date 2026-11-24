import type {
  CourseObeAnalysisData,
  Step4ProjectPreferences,
  Step4SavedProjectFile,
  SubtopicTextbookRecord,
  SyllabusExtractedData,
  TextbookGeneratedData,
  TqfExtractedData,
  UploadedGoogleDocEntry,
  WeekTextbookRecord,
} from '../types/document';
import { DEFAULT_DRIVE_FOLDER_URL, normalizeDriveFolderInput } from './googleDriveDocs';
import { normalizeSyllabusData, normalizeTqfData } from './normalizeData';

export interface ParsedUploadedProject {
  tqfData: TqfExtractedData;
  syllabusData: SyllabusExtractedData;
  tqfFileName: string;
  syllabusFileName: string;
  textbookData: TextbookGeneratedData;
  step4Project: Step4SavedProjectFile;
  weekCount: number;
  generatedSubtopicCount: number;
  googleDocLinkCount: number;
  hasEmbeddedCourseDocs: boolean;
}

interface ParseFallbackContext {
  existingTqf?: TqfExtractedData | null;
  existingSyllabus?: SyllabusExtractedData | null;
  existingTqfFileName?: string;
  existingSyllabusFileName?: string;
}

function splitCourseLabel(label: string): { code: string; title: string } {
  const trimmed = (label || '').trim();
  if (!trimmed) return { code: '', title: 'รายวิชาจากไฟล์งานที่บันทึกไว้' };
  const match = trimmed.match(/^([A-Za-z0-9ก-ฮ.-]{3,16})\s+(.+)$/);
  if (match && /\d/.test(match[1])) {
    return { code: match[1].trim(), title: match[2].trim() };
  }
  return { code: '', title: trimmed };
}

function normalizeWeekRecordsMap(
  raw: unknown,
  fallbackTimestamp: string
): Record<number, WeekTextbookRecord> {
  const result: Record<number, WeekTextbookRecord> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;

  Object.entries(raw as Record<string, unknown>).forEach(([rawKey, val]) => {
    const idx = Number(rawKey);
    if (!Number.isFinite(idx) || !val || typeof val !== 'object') return;
    const rec = val as Partial<WeekTextbookRecord>;
    const normalizedSubRecords: Record<number, SubtopicTextbookRecord> = {};

    if (rec.subtopicRecords && typeof rec.subtopicRecords === 'object' && !Array.isArray(rec.subtopicRecords)) {
      Object.entries(rec.subtopicRecords).forEach(([subKey, subVal]) => {
        const sIdx = Number(subKey);
        if (!Number.isFinite(sIdx) || !subVal || typeof subVal !== 'object') return;
        const sub = subVal as SubtopicTextbookRecord;
        normalizedSubRecords[sIdx] = {
          ...sub,
          subtopicIndex: sIdx,
          subtopicTitle:
            typeof sub.subtopicTitle === 'string' && sub.subtopicTitle.trim()
              ? sub.subtopicTitle
              : `หัวข้อย่อยที่ ${sIdx + 1}`,
          blueprint: sub.blueprint ?? null,
          sections: Array.isArray(sub.sections) ? sub.sections : [],
          updatedAt: typeof sub.updatedAt === 'string' ? sub.updatedAt : fallbackTimestamp,
        };
      });
    }

    const subtopics = Array.isArray(rec.subtopics)
      ? rec.subtopics.map((s) => String(s || '').trim()).filter(Boolean)
      : [];

    result[idx] = {
      weekIndex: idx,
      weekLabel:
        typeof rec.weekLabel === 'string' && rec.weekLabel.trim()
          ? rec.weekLabel
          : `สัปดาห์ที่ ${idx + 1}`,
      mainTopic: typeof rec.mainTopic === 'string' ? rec.mainTopic : '',
      subtopics: subtopics.length > 0 ? subtopics : [rec.mainTopic || `หัวข้อย่อยที่ 1`],
      closAndIndicators: typeof rec.closAndIndicators === 'string' ? rec.closAndIndicators : '',
      subtopicRecords: normalizedSubRecords,
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : fallbackTimestamp,
    };
  });

  return result;
}

function normalizeGoogleDocsList(raw: unknown): UploadedGoogleDocEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is UploadedGoogleDocEntry =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as UploadedGoogleDocEntry).id === 'string' &&
            (item as UploadedGoogleDocEntry).id.trim() &&
            typeof (item as UploadedGoogleDocEntry).webViewLink === 'string' &&
            (item as UploadedGoogleDocEntry).webViewLink.trim()
        )
    )
    .map((item) => ({
      id: item.id,
      name: typeof item.name === 'string' ? item.name : 'เอกสาร Google Docs',
      webViewLink: item.webViewLink,
      folderId: typeof item.folderId === 'string' ? item.folderId : null,
      uploadedAt: typeof item.uploadedAt === 'string' ? item.uploadedAt : new Date().toISOString(),
      mode: item.mode === 'all' ? 'all' : 'active',
    }));
}

function normalizeObeAnalysis(raw: unknown): CourseObeAnalysisData | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<CourseObeAnalysisData>;
  if (!Array.isArray(candidate.weeklyRows)) return null;
  return {
    courseSummary: typeof candidate.courseSummary === 'string' ? candidate.courseSummary : '',
    cloSummaryCount:
      typeof candidate.cloSummaryCount === 'number'
        ? candidate.cloSummaryCount
        : Array.isArray(candidate.cloSummaryItems)
          ? candidate.cloSummaryItems.length
          : 0,
    cloSummaryItems: Array.isArray(candidate.cloSummaryItems)
      ? candidate.cloSummaryItems.map(String)
      : [],
    mismatchOverview:
      typeof candidate.mismatchOverview === 'string' ? candidate.mismatchOverview : '',
    weeklyRows: candidate.weeklyRows,
    generatedAt:
      typeof candidate.generatedAt === 'string' ? candidate.generatedAt : new Date().toISOString(),
  };
}

function synthesizeCourseDocsFromStep4(
  courseLabel: string,
  weekRecords: Record<number, WeekTextbookRecord>,
  obeAnalysis: CourseObeAnalysisData | null
): { tqfData: TqfExtractedData; syllabusData: SyllabusExtractedData } {
  const { code, title } = splitCourseLabel(courseLabel);
  const sortedWeeks = Object.values(weekRecords).sort((a, b) => a.weekIndex - b.weekIndex);

  const cloLines: string[] = [];
  if (obeAnalysis?.cloSummaryItems?.length) {
    obeAnalysis.cloSummaryItems.forEach((item) => {
      if (item.trim()) cloLines.push(item.trim());
    });
  } else {
    sortedWeeks.forEach((wk) => {
      (wk.closAndIndicators || '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('หมายเหตุ'))
        .forEach((line) => {
          if (!cloLines.includes(line)) cloLines.push(line);
        });
    });
  }

  const parsedClos = cloLines.slice(0, 12).map((line, i) => {
    const m = line.match(/^(CLO\s*\d+|LO\s*\d+)\s*[:\-–]?\s*(.*)$/i);
    if (m) {
      return {
        code: m[1].replace(/\s+/g, ' ').toUpperCase(),
        description: (m[2] || line).trim(),
        ploMapping: '',
        domainOrLevel: '',
      };
    }
    return {
      code: `CLO ${i + 1}`,
      description: line,
      ploMapping: '',
      domainOrLevel: '',
    };
  });

  const weeklyPlan = sortedWeeks.map((wk, idx) => {
    const weekLoLines = (wk.closAndIndicators || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 6);
    return {
      id: `restored-wk-${idx + 1}`,
      week: wk.weekLabel || `สัปดาห์ที่ ${idx + 1}`,
      topic: wk.mainTopic || wk.subtopics[0] || `หัวข้อสัปดาห์ที่ ${idx + 1}`,
      learningOutcomes: weekLoLines,
      hours: '3',
      activitiesAndMedia: '',
      instructor: '',
    };
  });

  const weeklySchedule = sortedWeeks.map((wk, idx) => {
    const weekLoLines = (wk.closAndIndicators || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 6);
    return {
      week: wk.weekLabel || `สัปดาห์ที่ ${idx + 1}`,
      dateRange: '',
      topics: wk.mainTopic || wk.subtopics[0] || `หัวข้อสัปดาห์ที่ ${idx + 1}`,
      subtopics: wk.subtopics.length > 0 ? [...wk.subtopics] : [wk.mainTopic || `หัวข้อย่อยที่ 1`],
      activitiesOrAssignments: '',
      readings: '',
      instructor: '',
      learningOutcomes: weekLoLines,
    };
  });

  const tqfData = normalizeTqfData({
    documentType: 'มคอ.3 (กู้คืนจากไฟล์งานขั้นตอนที่ 4)',
    generalInfo: {
      courseCode: code,
      courseTitleTh: title,
      courseTitleEn: '',
    },
    aimsAndObjectives: {
      clos: parsedClos,
    },
    teachingAndAssessmentPlan: {
      weeklyPlan,
    },
    extractionSummary: `กู้คืนข้อมูลรายวิชาจากไฟล์งานขั้นตอนที่ 4 (${sortedWeeks.length} สัปดาห์)`,
  });

  const syllabusData = normalizeSyllabusData({
    documentTitle: `Course Syllabus - ${courseLabel || title}`,
    courseInfo: {
      courseCode: code,
      courseTitleTh: title,
      courseTitleEn: '',
    },
    learningOutcomes: parsedClos.map((c) => ({
      code: c.code,
      description: c.description,
    })),
    weeklySchedule,
    extractionSummary: `กู้คืนแผนการเรียนรายสัปดาห์จากไฟล์งานขั้นตอนที่ 4 (${sortedWeeks.length} สัปดาห์)`,
  });

  return { tqfData, syllabusData };
}

function buildCombinedMarkdown(weekRecords: Record<number, WeekTextbookRecord>): string {
  const sortedWeeks = Object.values(weekRecords).sort((a, b) => a.weekIndex - b.weekIndex);
  const parts: string[] = [];
  sortedWeeks.forEach((wk) => {
    const subs = Object.values(wk.subtopicRecords || {}).sort(
      (a, b) => a.subtopicIndex - b.subtopicIndex
    );
    subs.forEach((sub) => {
      if (sub.blueprint?.blueprintMarkdown) {
        parts.push(sub.blueprint.blueprintMarkdown);
      }
      (sub.sections || []).forEach((sec) => {
        if (sec.markdown) parts.push(sec.markdown);
      });
    });
  });
  return parts.join('\n\n---\n\n');
}

function normalizePreferences(raw: unknown): Step4ProjectPreferences {
  const pref = (raw && typeof raw === 'object' ? raw : {}) as Partial<Step4ProjectPreferences>;
  const bloomLevels = Array.isArray(pref.bloomTaxonomyLevels)
    ? pref.bloomTaxonomyLevels.map((b) => String(b).trim()).filter(Boolean)
    : undefined;
  return {
    communicationLanguage:
      typeof pref.communicationLanguage === 'string' && pref.communicationLanguage.trim()
        ? pref.communicationLanguage
        : 'ภาษาไทย (วิชาการร่วมสมัย เข้าใจง่ายสำหรับนักศึกษายุคใหม่)',
    learnerAudience:
      typeof pref.learnerAudience === 'string' && pref.learnerAudience.trim()
        ? pref.learnerAudience
        : 'นักศึกษาระดับปริญญาตรี (Undergraduate — เน้นตัวอย่างใกล้ตัวและประยุกต์ใช้จริง)',
    bloomTaxonomyLevels:
      bloomLevels && bloomLevels.length > 0
        ? bloomLevels
        : ['Understand (เข้าใจ)', 'Apply (ประยุกต์ใช้)', 'Analyze (วิเคราะห์)'],
    targetAudienceLanguage:
      typeof pref.targetAudienceLanguage === 'string' && pref.targetAudienceLanguage.trim()
        ? pref.targetAudienceLanguage
        : 'ภาษาไทยวิชาการเข้าใจง่าย กระชับ เป็นระบบ เหมาะกับนักศึกษา',
    targetPages:
      typeof pref.targetPages === 'number' && Number.isFinite(pref.targetPages)
        ? Math.max(20, pref.targetPages)
        : 20,
    additionalNotes: typeof pref.additionalNotes === 'string' ? pref.additionalNotes : '',
    integrateTqfMismatch:
      typeof pref.integrateTqfMismatch === 'boolean' ? pref.integrateTqfMismatch : true,
    driveFolderInput: normalizeDriveFolderInput(
      typeof pref.driveFolderInput === 'string' ? pref.driveFolderInput : ''
    ),
  };
}

export function parseUploadedProjectJson(
  rawText: string,
  fileName: string,
  fallback?: ParseFallbackContext
): ParsedUploadedProject {
  let parsed: Record<string, unknown>;
  try {
    const json = JSON.parse(rawText);
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      throw new Error('โครงสร้าง JSON ไม่ถูกต้อง');
    }
    parsed = json as Record<string, unknown>;
  } catch {
    throw new Error(
      'ไม่สามารถอ่านไฟล์งาน .json ได้ ไฟล์อาจเสียหายหรือไม่ใช่ไฟล์งานที่บันทึกจากระบบนี้'
    );
  }

  const nowIso = new Date().toISOString();

  // Case 1: Full curriculum export bundle from header ("ส่งออกข้อมูล JSON" -> curriculum_intake_extracted.json)
  const rawTqfBundle = parsed.tqf as
    | { fileName?: string | null; extracted?: unknown }
    | null
    | undefined;
  const rawSylBundle = parsed.courseSyllabus as
    | { fileName?: string | null; extracted?: unknown }
    | null
    | undefined;
  const isHeaderExportBundle = Boolean(
    (rawTqfBundle && typeof rawTqfBundle === 'object' && rawTqfBundle.extracted) ||
      (rawSylBundle && typeof rawSylBundle === 'object' && rawSylBundle.extracted)
  );

  if (isHeaderExportBundle) {
    const rawTextbook = (parsed.textbook || null) as Partial<TextbookGeneratedData> | null;
    const savedAt =
      typeof parsed.exportedAt === 'string'
        ? parsed.exportedAt
        : rawTextbook?.generatedAt || nowIso;

    const weekRecords = normalizeWeekRecordsMap(rawTextbook?.weekRecords, savedAt);
    const obeAnalysis = normalizeObeAnalysis(rawTextbook?.obeAnalysis);
    const uploadedGoogleDocs = normalizeGoogleDocsList(rawTextbook?.uploadedGoogleDocs);
    const preferences = normalizePreferences(rawTextbook?.preferences || rawTextbook?.config);

    let tqfData: TqfExtractedData;
    let syllabusData: SyllabusExtractedData;

    if (rawTqfBundle?.extracted && rawSylBundle?.extracted) {
      tqfData = normalizeTqfData(rawTqfBundle.extracted);
      syllabusData = normalizeSyllabusData(rawSylBundle.extracted);
    } else if (rawTqfBundle?.extracted) {
      tqfData = normalizeTqfData(rawTqfBundle.extracted);
      const synthesized = synthesizeCourseDocsFromStep4(
        `${tqfData.generalInfo.courseCode} ${tqfData.generalInfo.courseTitleTh || tqfData.generalInfo.courseTitleEn}`.trim(),
        weekRecords,
        obeAnalysis
      );
      syllabusData =
        tqfData.teachingAndAssessmentPlan.weeklyPlan.length > 0
          ? normalizeSyllabusData({
              documentTitle: `Course Syllabus - ${tqfData.generalInfo.courseTitleTh || tqfData.generalInfo.courseCode}`,
              courseInfo: {
                courseCode: tqfData.generalInfo.courseCode,
                courseTitleTh: tqfData.generalInfo.courseTitleTh,
                courseTitleEn: tqfData.generalInfo.courseTitleEn,
                credits: tqfData.generalInfo.credits,
              },
              learningOutcomes: tqfData.aimsAndObjectives.clos.map((c) => ({
                code: c.code,
                description: c.description,
              })),
              weeklySchedule: tqfData.teachingAndAssessmentPlan.weeklyPlan.map((w) => ({
                week: w.week,
                dateRange: '',
                topics: w.topic,
                subtopics: [w.topic],
                activitiesOrAssignments: w.activitiesAndMedia,
                readings: '',
                instructor: w.instructor,
                learningOutcomes: w.learningOutcomes,
              })),
            })
          : synthesized.syllabusData;
    } else if (rawSylBundle?.extracted) {
      syllabusData = normalizeSyllabusData(rawSylBundle.extracted);
      tqfData = normalizeTqfData({
        documentType: 'มคอ.3 (อ้างอิงจากคอร์สซิลลาบัส)',
        generalInfo: {
          courseCode: syllabusData.courseInfo.courseCode,
          courseTitleTh: syllabusData.courseInfo.courseTitleTh,
          courseTitleEn: syllabusData.courseInfo.courseTitleEn,
          credits: syllabusData.courseInfo.credits,
        },
        aimsAndObjectives: {
          clos: syllabusData.learningOutcomes.map((lo) => ({
            code: lo.code,
            description: lo.description,
            ploMapping: lo.ploMapping || '',
            domainOrLevel: '',
          })),
        },
        teachingAndAssessmentPlan: {
          weeklyPlan: syllabusData.weeklySchedule.map((w, i) => ({
            id: `syl-wk-${i + 1}`,
            week: w.week,
            topic: w.topics,
            learningOutcomes: w.learningOutcomes || [],
            hours: '3',
            activitiesAndMedia: w.activitiesOrAssignments,
            instructor: w.instructor,
          })),
        },
      });
    } else {
      throw new Error('ไฟล์ JSON นี้ไม่มีข้อมูล มคอ. หรือคอร์สซิลลาบัสที่สามารถเปิดในขั้นตอนที่ 4 ได้');
    }

    const courseLabel =
      `${tqfData.generalInfo.courseCode || syllabusData.courseInfo.courseCode} ${
        tqfData.generalInfo.courseTitleTh ||
        syllabusData.courseInfo.courseTitleTh ||
        tqfData.generalInfo.courseTitleEn ||
        syllabusData.courseInfo.courseTitleEn
      }`.trim() || 'รายวิชาจากไฟล์งานที่อัปโหลด';

    const tqfFileName =
      typeof rawTqfBundle?.fileName === 'string' && rawTqfBundle.fileName.trim()
        ? rawTqfBundle.fileName
        : 'มคอ. (จากไฟล์งานที่อัปโหลด)';
    const syllabusFileName =
      typeof rawSylBundle?.fileName === 'string' && rawSylBundle.fileName.trim()
        ? rawSylBundle.fileName
        : 'คอร์สซิลลาบัส (จากไฟล์งานที่อัปโหลด)';

    const selectedWeekIndex =
      typeof rawTextbook?.selectedWeekIndex === 'number' && Number.isFinite(rawTextbook.selectedWeekIndex)
        ? rawTextbook.selectedWeekIndex
        : 0;
    const activeSubtopicIndex =
      typeof rawTextbook?.activeSubtopicIndex === 'number' && Number.isFinite(rawTextbook.activeSubtopicIndex)
        ? rawTextbook.activeSubtopicIndex
        : rawTextbook?.config?.activeSubtopicIndex ?? 0;

    const focusWeek = weekRecords[selectedWeekIndex];
    const focusSub = focusWeek?.subtopicRecords?.[activeSubtopicIndex];

    const step4Project: Step4SavedProjectFile = {
      formatVersion: 'tqf-step4-project-v1',
      savedAt,
      courseLabel,
      tqfFileName,
      syllabusFileName,
      tqfData,
      syllabusData,
      selectedWeekIndex,
      activeSubtopicIndex,
      preferences,
      weekRecords,
      uploadedGoogleDocs,
      obeAnalysis,
    };

    const textbookData: TextbookGeneratedData = {
      title: rawTextbook?.title || focusSub?.blueprint?.title || `ตำราประกอบการสอน ${courseLabel}`,
      subtitle:
        rawTextbook?.subtitle ||
        focusSub?.blueprint?.subtitle ||
        `${courseLabel} · ${focusWeek?.weekLabel || 'สัปดาห์ที่ 1'}`,
      weekLabel: rawTextbook?.weekLabel || focusWeek?.weekLabel || 'สัปดาห์ที่ 1',
      selectedWeekIndex,
      activeSubtopicIndex,
      generatedAt: savedAt,
      config: rawTextbook?.config || focusSub?.config,
      blueprint: rawTextbook?.blueprint || focusSub?.blueprint || undefined,
      sections: rawTextbook?.sections || focusSub?.sections || [],
      subtopicRecords: rawTextbook?.subtopicRecords || focusWeek?.subtopicRecords || {},
      weekRecords,
      obeAnalysis: obeAnalysis ?? undefined,
      preferences,
      uploadedGoogleDocs,
      restoredFileName: fileName,
      restoredAt: nowIso,
      fullMarkdown: rawTextbook?.fullMarkdown || buildCombinedMarkdown(weekRecords),
    };

    const weekEntries = Object.values(weekRecords);
    let generatedSubtopicCount = 0;
    weekEntries.forEach((wk) => {
      Object.values(wk.subtopicRecords || {}).forEach((sub) => {
        if (sub && (sub.blueprint || (Array.isArray(sub.sections) && sub.sections.length > 0))) {
          generatedSubtopicCount += 1;
        }
      });
    });

    return {
      tqfData,
      syllabusData,
      tqfFileName,
      syllabusFileName,
      textbookData,
      step4Project,
      weekCount: Math.max(weekEntries.length, syllabusData.weeklySchedule.length),
      generatedSubtopicCount,
      googleDocLinkCount: uploadedGoogleDocs.length,
      hasEmbeddedCourseDocs: true,
    };
  }

  // Case 2: Step 4 saved project JSON (tqf-step4-project-v1, new with tqfData/syllabusData OR legacy weekRecords-only)
  if (
    !parsed.weekRecords ||
    typeof parsed.weekRecords !== 'object' ||
    Array.isArray(parsed.weekRecords)
  ) {
    throw new Error(
      'ไฟล์ที่อัปโหลดไม่ถูกต้อง กรุณาเลือกไฟล์ .json ที่บันทึกจากปุ่ม "บันทึกงาน" หรือ "ส่งออกข้อมูล JSON"'
    );
  }

  const savedAt = typeof parsed.savedAt === 'string' ? parsed.savedAt : nowIso;
  const weekRecords = normalizeWeekRecordsMap(parsed.weekRecords, savedAt);
  const obeAnalysis = normalizeObeAnalysis(parsed.obeAnalysis);
  const uploadedGoogleDocs = normalizeGoogleDocsList(parsed.uploadedGoogleDocs);
  const preferences = normalizePreferences(parsed.preferences);

  const courseLabel =
    typeof parsed.courseLabel === 'string' && parsed.courseLabel.trim()
      ? parsed.courseLabel.trim()
      : 'รายวิชาจากไฟล์งานที่บันทึกไว้';

  const hasEmbeddedTqf = Boolean(parsed.tqfData && typeof parsed.tqfData === 'object');
  const hasEmbeddedSyl = Boolean(parsed.syllabusData && typeof parsed.syllabusData === 'object');

  let tqfData: TqfExtractedData;
  let syllabusData: SyllabusExtractedData;

  if (hasEmbeddedTqf && hasEmbeddedSyl) {
    tqfData = normalizeTqfData(parsed.tqfData);
    syllabusData = normalizeSyllabusData(parsed.syllabusData);
  } else if (fallback?.existingTqf && fallback?.existingSyllabus) {
    tqfData = hasEmbeddedTqf ? normalizeTqfData(parsed.tqfData) : fallback.existingTqf;
    syllabusData = hasEmbeddedSyl
      ? normalizeSyllabusData(parsed.syllabusData)
      : fallback.existingSyllabus;
  } else {
    const synthesized = synthesizeCourseDocsFromStep4(courseLabel, weekRecords, obeAnalysis);
    tqfData = hasEmbeddedTqf ? normalizeTqfData(parsed.tqfData) : synthesized.tqfData;
    syllabusData = hasEmbeddedSyl
      ? normalizeSyllabusData(parsed.syllabusData)
      : synthesized.syllabusData;
  }

  const tqfFileName =
    typeof parsed.tqfFileName === 'string' && parsed.tqfFileName.trim()
      ? parsed.tqfFileName
      : fallback?.existingTqfFileName || 'มคอ. (จากไฟล์งานที่บันทึกไว้)';
  const syllabusFileName =
    typeof parsed.syllabusFileName === 'string' && parsed.syllabusFileName.trim()
      ? parsed.syllabusFileName
      : fallback?.existingSyllabusFileName || 'คอร์สซิลลาบัส (จากไฟล์งานที่บันทึกไว้)';

  const availableWeekIndices = Object.keys(weekRecords)
    .map(Number)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);

  const requestedWeekIdx =
    typeof parsed.selectedWeekIndex === 'number' && Number.isFinite(parsed.selectedWeekIndex)
      ? parsed.selectedWeekIndex
      : 0;
  const selectedWeekIndex =
    weekRecords[requestedWeekIdx] !== undefined
      ? requestedWeekIdx
      : availableWeekIndices[0] ?? 0;

  const targetWeekSubs = weekRecords[selectedWeekIndex]?.subtopics || [];
  const requestedSubIdx =
    typeof parsed.activeSubtopicIndex === 'number' && Number.isFinite(parsed.activeSubtopicIndex)
      ? parsed.activeSubtopicIndex
      : 0;
  const activeSubtopicIndex = Math.max(
    0,
    Math.min(requestedSubIdx, Math.max(0, targetWeekSubs.length - 1))
  );

  const focusWeek = weekRecords[selectedWeekIndex];
  const focusSub = focusWeek?.subtopicRecords?.[activeSubtopicIndex];

  const step4Project: Step4SavedProjectFile = {
    formatVersion: 'tqf-step4-project-v1',
    savedAt,
    courseLabel,
    tqfFileName,
    syllabusFileName,
    tqfData,
    syllabusData,
    selectedWeekIndex,
    activeSubtopicIndex,
    preferences,
    weekRecords,
    uploadedGoogleDocs,
    obeAnalysis,
  };

  const textbookData: TextbookGeneratedData = {
    title: focusSub?.blueprint?.title || `ตำราประกอบการสอน ${courseLabel}`,
    subtitle:
      focusSub?.blueprint?.subtitle ||
      `${courseLabel} · ${focusWeek?.weekLabel || `สัปดาห์ที่ ${selectedWeekIndex + 1}`}`,
    weekLabel: focusWeek?.weekLabel || `สัปดาห์ที่ ${selectedWeekIndex + 1}`,
    selectedWeekIndex,
    activeSubtopicIndex,
    generatedAt: savedAt,
    config: focusSub?.config,
    blueprint: focusSub?.blueprint ?? undefined,
    sections: focusSub?.sections ?? [],
    subtopicRecords: focusWeek?.subtopicRecords || {},
    weekRecords,
    obeAnalysis: obeAnalysis ?? undefined,
    preferences,
    uploadedGoogleDocs,
    restoredFileName: fileName,
    restoredAt: nowIso,
    fullMarkdown: buildCombinedMarkdown(weekRecords),
  };

  const weekEntries = Object.values(weekRecords);
  let generatedSubtopicCount = 0;
  weekEntries.forEach((wk) => {
    Object.values(wk.subtopicRecords || {}).forEach((sub) => {
      if (sub && (sub.blueprint || (Array.isArray(sub.sections) && sub.sections.length > 0))) {
        generatedSubtopicCount += 1;
      }
    });
  });

  return {
    tqfData,
    syllabusData,
    tqfFileName,
    syllabusFileName,
    textbookData,
    step4Project,
    weekCount: Math.max(weekEntries.length, syllabusData.weeklySchedule.length),
    generatedSubtopicCount,
    googleDocLinkCount: uploadedGoogleDocs.length,
    hasEmbeddedCourseDocs: hasEmbeddedTqf && hasEmbeddedSyl,
  };
}
