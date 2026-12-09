import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  GitCompare,
  Loader2,
  Lock,
  Menu,
  Plus,
  RotateCcw,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ApprovalGate } from './components/ApprovalGate';
import { ComparisonView } from './components/ComparisonView';
import { DriveSettingsModal } from './components/DriveSettingsModal';
import { OriginalPreviewDrawer } from './components/OriginalPreviewDrawer';
import { Stage3MappingView } from './components/Stage3MappingView';
import { Stage4CourseOutlineView } from './components/Stage4CourseOutlineView';
import {
  Stage6SlidesView,
  type Stage6DriveUploadRequest,
  type Stage6GenerateRequest,
} from './components/Stage6SlidesView';
import { Stage7LessonPlanView } from './components/Stage7LessonPlanView';
import { Stage8AssessmentView } from './components/Stage8AssessmentView';
import { Stage9ActivityView } from './components/Stage9ActivityView';
import { Stage10VideoView } from './components/Stage10VideoView';
import { SyllabusViewer } from './components/SyllabusViewer';
import { TextbookStudio } from './components/TextbookStudio';
import { TqfViewer } from './components/TqfViewer';
import { UploadCard } from './components/UploadCard';
import {
  STUDIO_STAGES,
  createEmptyWeeklyBundle,
  type DriveSavedRecord,
  type DriveSettings,
  type ExtractionStatus,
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
  type StageStatus,
  type StudioProjectState,
  type SyllabusExtractedData,
  type TextbookGeneratedData,
  type TqfExtractedData,
  type UploadedDocMeta,
  type WeeklyStageBundle,
} from './types/studio';
import { alignSyllabusWithTqfWeeklyLo } from './utils/alignWeeklyLo';
import {
  ApiHtmlResponseError,
  fetchApiJson,
  fileToBase64,
  parseApiJsonResponse,
  pollApiJob,
} from './utils/apiClient';
import { downloadTextFile } from './utils/exportHelpers';
import {
  buildSlidesPptxBlob,
  buildStage3Export,
  buildStage4Export,
  buildStage5Export,
  buildStage6Export,
  buildStage7Export,
  buildStage8Export,
  buildStage9Export,
  buildStage10Export,
  downloadSlidesPptx,
  downloadStageMarkdown,
  downloadWordFile,
} from './utils/exportUtils';
import {
  DEFAULT_DRIVE_FOLDER_ID,
  DEFAULT_DRIVE_FOLDER_URL,
  GoogleDriveUploadError,
  buildDriveFolderUrl,
  deleteGoogleDriveFile,
  ensureCourseStageDriveFolder,
  getCachedGoogleAccessToken,
  getStageDriveSubfolderName,
  normalizeDriveFolderId,
  normalizeDriveFolderInput,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  subscribeGoogleWorkspaceAuth,
  uploadBinaryFileToGoogleDrive,
  uploadHtmlAsGoogleDoc,
  type GoogleAccountProfile,
} from './utils/googleDriveDocs';
import { normalizeSyllabusData, normalizeTqfData } from './utils/normalizeData';
import { parseUploadedProjectJson, type ParsedUploadedProject } from './utils/projectFile';

const STORAGE_KEY = 'ai_course_studio_v1';

const DEFAULT_DRIVE_SETTINGS: DriveSettings = {
  rootFolderId: DEFAULT_DRIVE_FOLDER_ID,
  rootFolderInput: DEFAULT_DRIVE_FOLDER_URL,
  customClientId: '',
};

function createInitialProjectState(): StudioProjectState {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    activeStage: 1,
    selectedWeek: 1,
    tqfFileName: '',
    syllabusFileName: '',
    tqfData: null,
    syllabusData: null,
    stage3Mapping: null,
    stage4Outline: null,
    globalStatuses: {
      1: 'pending',
      2: 'pending',
      3: 'pending',
      4: 'pending',
    },
    weeklyData: {},
    driveRecords: [],
    driveSettings: { ...DEFAULT_DRIVE_SETTINGS },
  };
}

function loadInitialProjectState(): StudioProjectState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialProjectState();
    const parsed = JSON.parse(raw) as Partial<StudioProjectState>;
    if (!parsed || typeof parsed !== 'object') return createInitialProjectState();
    return {
      ...createInitialProjectState(),
      ...parsed,
      globalStatuses: {
        1: 'pending',
        2: 'pending',
        3: 'pending',
        4: 'pending',
        ...(parsed.globalStatuses || {}),
      },
      driveSettings: {
        ...DEFAULT_DRIVE_SETTINGS,
        ...(parsed.driveSettings || {}),
        rootFolderId: normalizeDriveFolderId(parsed.driveSettings?.rootFolderId),
        rootFolderInput: normalizeDriveFolderInput(parsed.driveSettings?.rootFolderInput),
      },
      weeklyData: parsed.weeklyData && typeof parsed.weeklyData === 'object' ? parsed.weeklyData : {},
      driveRecords: Array.isArray(parsed.driveRecords) ? parsed.driveRecords : [],
    };
  } catch {
    return createInitialProjectState();
  }
}

function persistProjectStateSafely(state: StudioProjectState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // QuotaExceededError fallback: strip heavy illustration SVGs & large base64 Stage 6 uploads only
    try {
      const lighterWeekly: Record<number, WeeklyStageBundle> = {};
      for (const [k, bundle] of Object.entries(state.weeklyData)) {
        const weekNum = Number(k);
        const strippedStage5 = bundle.stage5Textbook
          ? {
              ...bundle.stage5Textbook,
              sections: (bundle.stage5Textbook.sections || []).map((sec) => ({
                ...sec,
                illustrations: (sec.illustrations || []).map((ill) => ({
                  ...ill,
                  svgMarkup: '',
                })),
              })),
            }
          : null;
        const strippedStage6 = bundle.stage6Slides
          ? {
              ...bundle.stage6Slides,
              slides: (bundle.stage6Slides.slides || []).map((s) => ({
                ...s,
                imageUrl:
                  s.imageUrl && s.imageUrl.startsWith('data:image/') ? undefined : s.imageUrl,
              })),
            }
          : null;
        lighterWeekly[weekNum] = {
          ...bundle,
          stage5Textbook: strippedStage5,
          stage6Slides: strippedStage6,
        };
      }
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...state, weeklyData: lighterWeekly })
      );
    } catch {
      // Ignore if storage is completely unavailable
    }
  }
}

function isStagePassed(status: StageStatus): boolean {
  return status === 'approved' || status === 'saved_to_drive';
}

export default function App() {
  const [project, setProject] = useState<StudioProjectState>(() => loadInitialProjectState());
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Ephemeral file & extraction states for Stages 1 & 2
  const [tqfFile, setTqfFile] = useState<File | null>(null);
  const [tqfMeta, setTqfMeta] = useState<UploadedDocMeta | null>(() =>
    project.tqfData
      ? {
          fileName: project.tqfFileName || 'เอกสาร มคอ.3',
          fileSize: 0,
          mimeType: 'application/pdf',
          previewUrl: '',
        }
      : null
  );
  const [tqfStatus, setTqfStatus] = useState<ExtractionStatus>(() =>
    project.tqfData ? 'completed' : 'idle'
  );
  const [tqfStageMsg, setTqfStageMsg] = useState('กำลังอ่านไฟล์ มคอ.3 และแยกข้อมูลโครงสร้างรายวิชา...');
  const [tqfError, setTqfError] = useState<string | null>(null);
  const [tqfEnsuringLo, setTqfEnsuringLo] = useState(false);
  const [tqfEnsureLoMsg, setTqfEnsureLoMsg] = useState('');
  const [tqfEnsureLoError, setTqfEnsureLoError] = useState<string | null>(null);
  const [tqfReanalyzingWeekly, setTqfReanalyzingWeekly] = useState(false);
  const [tqfReanalyzeWeeklyMsg, setTqfReanalyzeWeeklyMsg] = useState('');
  const [tqfReanalyzeWeeklyError, setTqfReanalyzeWeeklyError] = useState<string | null>(null);
  const [tqfReanalyzeWeeklyNotice, setTqfReanalyzeWeeklyNotice] = useState<string | null>(null);

  const [sylFile, setSylFile] = useState<File | null>(null);
  const [sylMeta, setSylMeta] = useState<UploadedDocMeta | null>(() =>
    project.syllabusData
      ? {
          fileName: project.syllabusFileName || 'Course Schedule',
          fileSize: 0,
          mimeType: 'application/pdf',
          previewUrl: '',
        }
      : null
  );
  const [sylStatus, setSylStatus] = useState<ExtractionStatus>(() =>
    project.syllabusData ? 'completed' : 'idle'
  );
  const [sylStageMsg, setSylStageMsg] = useState('กำลังอ่านไฟล์ Course Schedule และจัดทำแผนรายสัปดาห์...');
  const [sylError, setSylError] = useState<string | null>(null);
  const [sylGeneratingObeLo, setSylGeneratingObeLo] = useState(false);
  const [sylObeLoMsg, setSylObeLoMsg] = useState('');
  const [sylObeLoError, setSylObeLoError] = useState<string | null>(null);
  const [sylObeLoNotice, setSylObeLoNotice] = useState<string | null>(null);
  const [sylGeneratingAssessments, setSylGeneratingAssessments] = useState(false);
  const [sylAssessmentMsg, setSylAssessmentMsg] = useState('');
  const [sylAssessmentError, setSylAssessmentError] = useState<string | null>(null);
  const [sylAssessmentNotice, setSylAssessmentNotice] = useState<string | null>(null);
  const [sylGeneratingSubtopics, setSylGeneratingSubtopics] = useState(false);
  const [sylAnalyzingWeekIdx, setSylAnalyzingWeekIdx] = useState<number | null>(null);
  const [sylSubtopicMsg, setSylSubtopicMsg] = useState('');
  const [sylSubtopicError, setSylSubtopicError] = useState<string | null>(null);
  const [sylSubtopicNotice, setSylSubtopicNotice] = useState<string | null>(null);
  const [showStage2Compare, setShowStage2Compare] = useState(false);

  const [previewTarget, setPreviewTarget] = useState<'tqf' | 'syllabus' | null>(null);
  const [textbookMountKey, setTextbookMountKey] = useState(0);

  // Stage generation & AI revision states
  const [generatingStage, setGeneratingStage] = useState<StageNumber | null>(null);
  const [genStageMsg, setGenStageMsg] = useState('');
  const [genError, setGenError] = useState<string | null>(null);
  const [targetSlideCount, setTargetSlideCount] = useState<number>(24);

  const [revisingStage, setRevisingStage] = useState<StageNumber | null>(null);
  const [reviseStageMsg, setReviseStageMsg] = useState('');
  const [reviseError, setReviseError] = useState<string | null>(null);
  const [manualEditStage, setManualEditStage] = useState<StageNumber | null>(null);

  // Google Drive Auth & Upload state
  const [driveAccount, setDriveAccount] = useState<GoogleAccountProfile | null>(null);
  const [driveHasToken, setDriveHasToken] = useState(false);
  const [driveAuthLoading, setDriveAuthLoading] = useState(false);
  const [driveAuthError, setDriveAuthError] = useState<string | null>(null);
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [savingDriveStage, setSavingDriveStage] = useState<StageNumber | null>(null);
  const [driveUploadError, setDriveUploadError] = useState<string | null>(null);

  // Import/Reset UI state
  const [projectUploadError, setProjectUploadError] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const workspaceTopRef = useRef<HTMLDivElement | null>(null);
  const projectUploadInputRef = useRef<HTMLInputElement | null>(null);

  // Persist project to localStorage
  useEffect(() => {
    persistProjectStateSafely(project);
  }, [project]);

  // Subscribe to Google Workspace Auth
  useEffect(() => {
    const unsub = subscribeGoogleWorkspaceAuth((profile, hasToken) => {
      setDriveAccount(profile);
      setDriveHasToken(hasToken);
    });
    return unsub;
  }, []);

  // Cleanup preview blob URLs
  useEffect(() => {
    return () => {
      if (tqfMeta?.previewUrl) URL.revokeObjectURL(tqfMeta.previewUrl);
      if (sylMeta?.previewUrl) URL.revokeObjectURL(sylMeta.previewUrl);
    };
  }, [tqfMeta?.previewUrl, sylMeta?.previewUrl]);

  // Derived helpers
  const activeStage = project.activeStage;
  const selectedWeek = project.selectedWeek;
  const currentWeekBundle: WeeklyStageBundle = useMemo(
    () => project.weeklyData[selectedWeek] ?? createEmptyWeeklyBundle(selectedWeek),
    [project.weeklyData, selectedWeek]
  );

  const courseCode =
    project.tqfData?.generalInfo.courseCode?.trim() ||
    project.syllabusData?.courseInfo.courseCode?.trim() ||
    'COURSE';
  const courseTitle =
    project.tqfData?.generalInfo.courseTitleTh?.trim() ||
    project.tqfData?.generalInfo.courseTitleEn?.trim() ||
    project.syllabusData?.courseInfo.courseTitleTh?.trim() ||
    project.syllabusData?.courseInfo.courseTitleEn?.trim() ||
    'รายวิชาทั่วไป';
  const courseLabel = `${courseCode} ${courseTitle}`.trim();

  const totalWeeks = useMemo(() => {
    const maxFromSyllabus = project.syllabusData?.weeklySchedule.length || 0;
    const maxFromTqf = project.tqfData?.teachingAndAssessmentPlan.weeklyPlan.length || 0;
    const maxFromStage3 = project.stage3Mapping?.mappings.length || 0;
    return Math.max(15, maxFromSyllabus, maxFromTqf, maxFromStage3);
  }, [project.syllabusData, project.tqfData, project.stage3Mapping]);

  const getWeekTopic = (weekNum: number): string => {
    const fromMap = project.stage3Mapping?.mappings.find((m) => m.weekNumber === weekNum)?.topic;
    if (fromMap) return fromMap;
    const fromMod = project.stage4Outline?.modules.find((m) => m.weekNumber === weekNum)?.moduleTitle;
    if (fromMod) return fromMod;
    const fromSyl = project.syllabusData?.weeklySchedule[weekNum - 1]?.topics;
    if (fromSyl) return fromSyl;
    const fromTqf = project.tqfData?.teachingAndAssessmentPlan.weeklyPlan[weekNum - 1]?.topic;
    return fromTqf || '';
  };

  const getStageStatus = (stage: StageNumber, weekNum = selectedWeek): StageStatus => {
    if (stage <= 4) {
      return project.globalStatuses[stage as 1 | 2 | 3 | 4] || 'pending';
    }
    const bundle = project.weeklyData[weekNum];
    return bundle?.statuses[stage as 5 | 6 | 7 | 8 | 9 | 10] || 'pending';
  };

  const canEnterStage = (stage: StageNumber): boolean => {
    if (stage === 1) return true;
    if (stage === 2) return isStagePassed(getStageStatus(1));
    if (stage === 3) return isStagePassed(getStageStatus(1)) && isStagePassed(getStageStatus(2));
    if (stage === 4) return isStagePassed(getStageStatus(3));
    if (stage === 5) return isStagePassed(getStageStatus(4));
    // Stages 6-10 require previous weekly stage to be approved for the selected week
    return isStagePassed(getStageStatus((stage - 1) as StageNumber, selectedWeek));
  };

  const setStageStatus = (stage: StageNumber, status: StageStatus, weekNum = selectedWeek) => {
    setProject((prev) => {
      const updatedAt = new Date().toISOString();
      if (stage <= 4) {
        return {
          ...prev,
          updatedAt,
          globalStatuses: {
            ...prev.globalStatuses,
            [stage]: status,
          },
        };
      }
      const existing = prev.weeklyData[weekNum] ?? createEmptyWeeklyBundle(weekNum);
      return {
        ...prev,
        updatedAt,
        weeklyData: {
          ...prev.weeklyData,
          [weekNum]: {
            ...existing,
            statuses: {
              ...existing.statuses,
              [stage]: status,
            },
          },
        },
      };
    });
  };

  const updateWeeklyBundle = (
    weekNum: number,
    updater: (bundle: WeeklyStageBundle) => WeeklyStageBundle
  ) => {
    setProject((prev) => {
      const existing = prev.weeklyData[weekNum] ?? createEmptyWeeklyBundle(weekNum);
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        weeklyData: {
          ...prev.weeklyData,
          [weekNum]: updater(existing),
        },
      };
    });
  };

  const handleGoToStage = (stage: StageNumber) => {
    if (!canEnterStage(stage)) return;
    setManualEditStage(null);
    setGenError(null);
    setReviseError(null);
    setDriveUploadError(null);
    setMobileNavOpen(false);
    setProject((prev) => ({ ...prev, activeStage: stage }));
    workspaceTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Mismatch analysis between Stage 1 (TQF) and Stage 2 (Course Schedule)
  const stage2MismatchInfo = useMemo(() => {
    if (!project.tqfData || !project.syllabusData) return null;
    const tqfWeeks = project.tqfData.teachingAndAssessmentPlan.weeklyPlan || [];
    const sylWeeks = project.syllabusData.weeklySchedule || [];
    const diffCount = Math.abs(tqfWeeks.length - sylWeeks.length);
    const mismatchedWeeks: Array<{ week: number; tqfTopic: string; sylTopic: string }> = [];
    const maxCheck = Math.min(tqfWeeks.length, sylWeeks.length);
    for (let i = 0; i < maxCheck; i++) {
      const t = (tqfWeeks[i]?.topic || '').trim().toLowerCase();
      const s = (sylWeeks[i]?.topics || '').trim().toLowerCase();
      if (t && s) {
        const tWords = t.split(/[\s,./()\-:]+/).filter((w) => w.length >= 3);
        const overlap = tWords.some((w) => s.includes(w));
        if (!overlap && t !== s) {
          mismatchedWeeks.push({
            week: i + 1,
            tqfTopic: tqfWeeks[i].topic,
            sylTopic: sylWeeks[i].topics,
          });
        }
      }
    }
    return {
      tqfCount: tqfWeeks.length,
      sylCount: sylWeeks.length,
      hasMismatch: diffCount > 0 || mismatchedWeeks.length > 0,
      diffCount,
      mismatchedWeeks,
    };
  }, [project.tqfData, project.syllabusData]);

  // API Helpers (resilient against proxy HTML interstitials / transient disconnects)
  const parseApiJson = async <T,>(response: Response, fallbackError: string): Promise<T> => {
    return parseApiJsonResponse<T>(response, fallbackError);
  };

  const pollExtractionJob = async <T,>(
    jobId: string,
    onStageUpdate: (stage: string) => void,
    maxPolls = 180
  ): Promise<{ data: T; extractedAt: string }> => {
    return pollApiJob<T>(jobId, {
      onStageUpdate,
      fallbackError: 'ไม่สามารถตรวจสอบสถานะการประมวลผลได้',
      maxPolls,
      intervalMs: 1200,
    });
  };

  const runStudioJob = async <T,>(
    endpoint: string,
    payload: unknown,
    fallbackError: string,
    onStage: (msg: string) => void,
    maxPolls = 180
  ): Promise<T> => {
    const start = await fetchApiJson<{ jobId: string; stage?: string }>(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      fallbackError,
      {
        onRetry: (attempt, max) => {
          onStage(`เซิร์ฟเวอร์กำลังเตรียมพร้อม กำลังเชื่อมต่อใหม่อัตโนมัติ (${attempt}/${max})...`);
        },
      }
    );
    if (start.stage) onStage(start.stage);
    const result = await pollExtractionJob<T>(start.jobId, onStage, maxPolls);
    return result.data;
  };

  // Stage 1: TQF Extraction
  const extractTqf = async (file: File) => {
    if (file.size > 31 * 1024 * 1024) {
      setTqfStatus('error');
      setTqfError('ไฟล์มีขนาดใหญ่เกิน 31 MB กรุณาย่อขนาดไฟล์แล้วอัปโหลดใหม่');
      return;
    }
    setTqfStatus('extracting');
    setTqfStageMsg('กำลังอัปโหลดและสกัดข้อมูล มคอ.3 ด้วย Gemini Multimodal...');
    setTqfError(null);
    setTqfEnsureLoError(null);

    try {
      const buildTqfFormData = () => {
        const fd = new FormData();
        fd.append('file', file);
        return fd;
      };

      let startPayload: { jobId: string; stage?: string };
      try {
        startPayload = await fetchApiJson<{ jobId: string; stage?: string }>(
          '/api/extract/tqf',
          () => ({ method: 'POST', body: buildTqfFormData() }),
          'ไม่สามารถเริ่มต้นสกัดข้อมูลจากไฟล์ มคอ.3 ได้',
          {
            warmSession: true,
            maxRetries: 2,
            onRetry: (attempt, max) => {
              setTqfStageMsg(`กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่อัตโนมัติ (${attempt}/${max})...`);
            },
          }
        );
      } catch (uploadErr) {
        if (uploadErr instanceof ApiHtmlResponseError && file.size <= 22 * 1024 * 1024) {
          setTqfStageMsg('กำลังสลับช่องทางอัปโหลดสำรอง (JSON) เพื่อส่งไฟล์ มคอ.3...');
          const fileBase64 = await fileToBase64(file);
          startPayload = await fetchApiJson<{ jobId: string; stage?: string }>(
            '/api/extract/tqf',
            () => ({
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                fileName: file.name,
                mimeType: file.type || 'application/pdf',
                fileBase64,
              }),
            }),
            'ไม่สามารถเริ่มต้นสกัดข้อมูลจากไฟล์ มคอ.3 ได้',
            {
              warmSession: true,
              maxRetries: 3,
              onRetry: (attempt, max) => {
                setTqfStageMsg(`กำลังส่งไฟล์ผ่านช่องทางสำรองใหม่อัตโนมัติ (${attempt}/${max})...`);
              },
            }
          );
        } else {
          throw uploadErr;
        }
      }
      if (startPayload.stage) setTqfStageMsg(startPayload.stage);
      const result = await pollExtractionJob<TqfExtractedData>(startPayload.jobId, setTqfStageMsg);
      const normalized = normalizeTqfData(result.data);

      setProject((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        tqfFileName: file.name,
        tqfData: normalized,
        globalStatuses: { ...prev.globalStatuses, 1: 'in_review' },
      }));
      setTqfMeta((prev) =>
        prev
          ? { ...prev, extractedAt: result.extractedAt }
          : {
              fileName: file.name,
              fileSize: file.size,
              mimeType: file.type,
              previewUrl: URL.createObjectURL(file),
              extractedAt: result.extractedAt,
            }
      );
      setTqfStatus('completed');
    } catch (err) {
      setTqfStatus('error');
      setTqfError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
    }
  };

  const handleSelectTqfFile = (file: File) => {
    const lower = file.name.toLowerCase();
    const valid =
      file.type === 'application/pdf' ||
      lower.endsWith('.pdf') ||
      lower.endsWith('.docx');
    if (tqfMeta?.previewUrl) URL.revokeObjectURL(tqfMeta.previewUrl);

    const previewUrl = URL.createObjectURL(file);
    setTqfFile(file);
    setTqfMeta({
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || 'application/pdf',
      previewUrl,
    });
    if (!valid) {
      setTqfStatus('error');
      setTqfError('ขั้นตอนที่ 1 รองรับไฟล์ PDF (.pdf) และ Word (.docx) เท่านั้น');
      return;
    }
    void extractTqf(file);
  };

  const handleEnsureTqfWeeklyLo = async () => {
    if (!project.tqfData) return;
    setTqfEnsuringLo(true);
    setTqfEnsureLoError(null);
    setTqfEnsureLoMsg(
      tqfFile
        ? 'กำลังตรวจสอบเอกสาร มคอ.3 ใหม่อีกครั้งเพื่อค้นหา LO ประจำสัปดาห์...'
        : 'กำลังวิเคราะห์และสร้าง CLO ประจำสัปดาห์ตามหลักการ Bloom\'s Taxonomy...'
    );

    try {
      let startPayload: { jobId: string; stage?: string };

      if (tqfFile) {
        const buildFormData = () => {
          const fd = new FormData();
          fd.append('file', tqfFile);
          fd.append('tqfData', JSON.stringify(project.tqfData));
          return fd;
        };

        try {
          startPayload = await fetchApiJson<{ jobId: string; stage?: string }>(
            '/api/tqf/ensure-weekly-lo',
            () => ({ method: 'POST', body: buildFormData() }),
            'ไม่สามารถตรวจสอบ LO ประจำสัปดาห์ได้',
            {
              warmSession: true,
              maxRetries: 2,
              onRetry: (attempt, max) => {
                setTqfEnsureLoMsg(`กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่อัตโนมัติ (${attempt}/${max})...`);
              },
            }
          );
        } catch (uploadErr) {
          if (uploadErr instanceof ApiHtmlResponseError && tqfFile.size <= 22 * 1024 * 1024) {
            setTqfEnsureLoMsg('กำลังสลับช่องทางส่งข้อมูลสำรอง (JSON) เพื่อตรวจสอบ มคอ.3 ซ้ำ...');
            const fileBase64 = await fileToBase64(tqfFile);
            startPayload = await fetchApiJson<{ jobId: string; stage?: string }>(
              '/api/tqf/ensure-weekly-lo',
              () => ({
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  tqfData: project.tqfData,
                  fileName: tqfFile.name,
                  mimeType: tqfFile.type || 'application/pdf',
                  fileBase64,
                }),
              }),
              'ไม่สามารถตรวจสอบ LO ประจำสัปดาห์ได้',
              {
                warmSession: true,
                maxRetries: 3,
                onRetry: (attempt, max) => {
                  setTqfEnsureLoMsg(`กำลังส่งข้อมูลผ่านช่องทางสำรองใหม่อัตโนมัติ (${attempt}/${max})...`);
                },
              }
            );
          } else {
            throw uploadErr;
          }
        }
      } else {
        startPayload = await fetchApiJson<{ jobId: string; stage?: string }>(
          '/api/tqf/ensure-weekly-lo',
          () => ({
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tqfData: project.tqfData }),
          }),
          'ไม่สามารถสร้าง CLO ประจำสัปดาห์ตาม Bloom\'s Taxonomy ได้',
          {
            warmSession: true,
            maxRetries: 2,
            onRetry: (attempt, max) => {
              setTqfEnsureLoMsg(`กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่อัตโนมัติ (${attempt}/${max})...`);
            },
          }
        );
      }

      if (startPayload.stage) setTqfEnsureLoMsg(startPayload.stage);
      const result = await pollExtractionJob<TqfExtractedData>(
        startPayload.jobId,
        setTqfEnsureLoMsg
      );
      const normalized = normalizeTqfData(result.data);
      setProject((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        tqfData: normalized,
      }));
    } catch (err) {
      setTqfEnsureLoError(
        err instanceof Error
          ? err.message
          : 'เกิดข้อผิดพลาดระหว่างตรวจสอบ LO และสร้าง CLO ประจำสัปดาห์'
      );
    } finally {
      setTqfEnsuringLo(false);
    }
  };

  const handleReanalyzeTqfWeeklyFromClos = async (updatedTqfData?: TqfExtractedData) => {
    const targetData = updatedTqfData || project.tqfData;
    if (
      !targetData ||
      !targetData.teachingAndAssessmentPlan?.weeklyPlan ||
      targetData.teachingAndAssessmentPlan.weeklyPlan.length === 0
    ) {
      return;
    }

    setTqfReanalyzingWeekly(true);
    setTqfReanalyzeWeeklyError(null);
    setTqfReanalyzeWeeklyNotice(null);
    setTqfReanalyzeWeeklyMsg(
      `ตรวจพบการเพิ่ม/แก้ไข CLOs — กำลังวิเคราะห์หมวดที่ 5.1 (${targetData.teachingAndAssessmentPlan.weeklyPlan.length} สัปดาห์) ใหม่อีกครั้ง...`
    );

    try {
      const startPayload = await fetchApiJson<{ jobId: string; stage?: string }>(
        '/api/tqf/reanalyze-weekly-from-clos',
        () => ({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tqfData: targetData }),
        }),
        'ไม่สามารถวิเคราะห์หมวดที่ 5.1 ใหม่ตาม CLOs ได้',
        {
          warmSession: true,
          maxRetries: 2,
          onRetry: (attempt, max) => {
            setTqfReanalyzeWeeklyMsg(`กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่อัตโนมัติ (${attempt}/${max})...`);
          },
        }
      );

      if (startPayload.stage) setTqfReanalyzeWeeklyMsg(startPayload.stage);
      const result = await pollExtractionJob<TqfExtractedData>(
        startPayload.jobId,
        setTqfReanalyzeWeeklyMsg
      );
      const normalized = normalizeTqfData(result.data);
      const analyzedWeeksCount = normalized.teachingAndAssessmentPlan.weeklyPlan.length;
      const cloCount = normalized.aimsAndObjectives.clos.length;

      setProject((prev) => {
        if (!prev.tqfData) {
          return {
            ...prev,
            updatedAt: new Date().toISOString(),
            tqfData: normalized,
          };
        }
        return {
          ...prev,
          updatedAt: new Date().toISOString(),
          tqfData: {
            ...prev.tqfData,
            extractionSummary: normalized.extractionSummary,
            teachingAndAssessmentPlan: {
              ...prev.tqfData.teachingAndAssessmentPlan,
              weeklyPlan: normalized.teachingAndAssessmentPlan.weeklyPlan,
            },
          },
        };
      });

      setTqfReanalyzeWeeklyNotice(
        `วิเคราะห์ข้อมูลหมวดที่ 5.1 แผนการสอนรายสัปดาห์และผลลัพธ์การเรียนรู้ (LO) ใหม่ครบ ${analyzedWeeksCount} สัปดาห์ ให้สอดคล้องกับ CLOs ล่าสุด (${cloCount} ข้อ) เรียบร้อยแล้ว`
      );
    } catch (err) {
      setTqfReanalyzeWeeklyError(
        err instanceof Error
          ? err.message
          : 'เกิดข้อผิดพลาดระหว่างวิเคราะห์หมวดที่ 5.1 ใหม่ตาม CLOs'
      );
    } finally {
      setTqfReanalyzingWeekly(false);
    }
  };

  const handleClearTqf = () => {
    if (tqfMeta?.previewUrl) URL.revokeObjectURL(tqfMeta.previewUrl);
    setTqfFile(null);
    setTqfMeta(null);
    setTqfStatus('idle');
    setTqfError(null);
    setTqfEnsureLoError(null);
    setTqfReanalyzeWeeklyError(null);
    setTqfReanalyzeWeeklyNotice(null);
    setProject((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      tqfFileName: '',
      tqfData: null,
      globalStatuses: { ...prev.globalStatuses, 1: 'pending' },
    }));
  };

  // Stage 2: Course Schedule Extraction (PDF / DOCX / Excel)
  const extractSyllabus = async (file: File) => {
    if (file.size > 31 * 1024 * 1024) {
      setSylStatus('error');
      setSylError('ไฟล์มีขนาดใหญ่เกิน 31 MB กรุณาย่อขนาดไฟล์แล้วอัปโหลดใหม่');
      return;
    }
    setSylStatus('extracting');
    setSylStageMsg('กำลังอัปโหลด สกัดแผนการเรียน และวิเคราะห์รายหัวข้อย่อย (CLO · LO · SLO · วิธีประเมินผล)...');
    setSylError(null);
    setSylObeLoError(null);
    setSylObeLoNotice(null);
    setSylAssessmentError(null);
    setSylAssessmentNotice(null);
    setSylSubtopicError(null);
    setSylSubtopicNotice(null);

    try {
      const tqfWeeklyPlan = project.tqfData?.teachingAndAssessmentPlan.weeklyPlan || [];
      const tqfClos = project.tqfData?.aimsAndObjectives.clos || [];
      const tqfAssessmentPlan = project.tqfData?.teachingAndAssessmentPlan.assessmentPlan || [];
      const buildSyllabusFormData = () => {
        const fd = new FormData();
        fd.append('file', file);
        if (tqfWeeklyPlan.length) {
          fd.append('tqfWeeklyPlan', JSON.stringify(tqfWeeklyPlan));
        }
        if (tqfClos.length) {
          fd.append('tqfClos', JSON.stringify(tqfClos));
        }
        if (tqfAssessmentPlan.length) {
          fd.append('tqfAssessmentPlan', JSON.stringify(tqfAssessmentPlan));
        }
        return fd;
      };

      let startPayload: { jobId: string; stage?: string };
      try {
        startPayload = await fetchApiJson<{ jobId: string; stage?: string }>(
          '/api/extract/syllabus',
          () => ({ method: 'POST', body: buildSyllabusFormData() }),
          'ไม่สามารถเริ่มต้นสกัดข้อมูลจาก Course Schedule ได้',
          {
            warmSession: true,
            maxRetries: 2,
            onRetry: (attempt, max) => {
              setSylStageMsg(`กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่อัตโนมัติ (${attempt}/${max})...`);
            },
          }
        );
      } catch (uploadErr) {
        if (uploadErr instanceof ApiHtmlResponseError && file.size <= 22 * 1024 * 1024) {
          setSylStageMsg('กำลังสลับช่องทางอัปโหลดสำรอง (JSON) เพื่อส่งไฟล์ Course Schedule...');
          const fileBase64 = await fileToBase64(file);
          startPayload = await fetchApiJson<{ jobId: string; stage?: string }>(
            '/api/extract/syllabus',
            () => ({
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                fileName: file.name,
                mimeType: file.type || 'application/octet-stream',
                fileBase64,
                tqfWeeklyPlan: tqfWeeklyPlan.length ? tqfWeeklyPlan : undefined,
                tqfClos: tqfClos.length ? tqfClos : undefined,
                tqfAssessmentPlan: tqfAssessmentPlan.length ? tqfAssessmentPlan : undefined,
              }),
            }),
            'ไม่สามารถเริ่มต้นสกัดข้อมูลจาก Course Schedule ได้',
            {
              warmSession: true,
              maxRetries: 3,
              onRetry: (attempt, max) => {
                setSylStageMsg(`กำลังส่งไฟล์ผ่านช่องทางสำรองใหม่อัตโนมัติ (${attempt}/${max})...`);
              },
            }
          );
        } else {
          throw uploadErr;
        }
      }
      if (startPayload.stage) setSylStageMsg(startPayload.stage);
      const result = await pollExtractionJob<SyllabusExtractedData>(
        startPayload.jobId,
        setSylStageMsg
      );
      const normalized = normalizeSyllabusData(result.data);
      const aligned = alignSyllabusWithTqfWeeklyLo(
        normalized,
        project.tqfData?.teachingAndAssessmentPlan.weeklyPlan
      );

      setProject((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        syllabusFileName: file.name,
        syllabusData: aligned,
        globalStatuses: { ...prev.globalStatuses, 2: 'in_review' },
      }));
      setSylMeta((prev) =>
        prev
          ? { ...prev, extractedAt: result.extractedAt }
          : {
              fileName: file.name,
              fileSize: file.size,
              mimeType: file.type,
              previewUrl: URL.createObjectURL(file),
              extractedAt: result.extractedAt,
            }
      );
      setSylStatus('completed');
    } catch (err) {
      setSylStatus('error');
      setSylError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
    }
  };

  const handleSelectSyllabusFile = (file: File) => {
    if (sylMeta?.previewUrl) URL.revokeObjectURL(sylMeta.previewUrl);
    const previewUrl = URL.createObjectURL(file);
    setSylFile(file);
    setSylMeta({
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || 'application/octet-stream',
      previewUrl,
    });
    void extractSyllabus(file);
  };

  const handleGenerateSyllabusObeLos = async () => {
    const currentSyllabus = project.syllabusData;
    if (!currentSyllabus || currentSyllabus.weeklySchedule.length === 0) return;

    setSylGeneratingObeLo(true);
    setSylObeLoError(null);
    setSylObeLoNotice(null);
    setSylObeLoMsg(
      `กำลังเขียน LO ตามแนวปฏิบัติ OBE (${currentSyllabus.weeklySchedule.length} สัปดาห์)...`
    );

    try {
      const startPayload = await fetchApiJson<{ jobId: string; stage?: string }>(
        '/api/syllabus/generate-obe-lo',
        () => ({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            syllabusData: currentSyllabus,
            tqfClos: project.tqfData?.aimsAndObjectives.clos || [],
            tqfWeeklyPlan: project.tqfData?.teachingAndAssessmentPlan.weeklyPlan || [],
          }),
        }),
        'ไม่สามารถเริ่มต้นเขียน LO ประจำสัปดาห์ตามแนวปฏิบัติ OBE ได้',
        {
          warmSession: true,
          maxRetries: 2,
          onRetry: (attempt, max) => {
            setSylObeLoMsg(`กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่อัตโนมัติ (${attempt}/${max})...`);
          },
        }
      );

      if (startPayload.stage) setSylObeLoMsg(startPayload.stage);
      const result = await pollExtractionJob<SyllabusExtractedData>(
        startPayload.jobId,
        setSylObeLoMsg
      );
      const updated = normalizeSyllabusData(result.data);
      const generatedCount = updated.weeklySchedule.filter(
        (w) => w.loSource === 'obe_guideline' && (w.learningOutcomes?.length ?? 0) > 0
      ).length;

      setProject((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        syllabusData: updated,
      }));
      setSylObeLoNotice(
        `เขียน LO ตามแนวปฏิบัติ OBE (Action Verb + Object + Context · SMART · 3 ด้าน Bloom’s Taxonomy) เพิ่มเข้าคอลัมน์ "LO" เรียบร้อยแล้วครบ ${generatedCount} สัปดาห์`
      );
    } catch (err) {
      setSylObeLoError(
        err instanceof Error
          ? err.message
          : 'เกิดข้อผิดพลาดระหว่างเขียน LO ประจำสัปดาห์ตามแนวปฏิบัติ OBE'
      );
    } finally {
      setSylGeneratingObeLo(false);
    }
  };

  const handleGenerateSyllabusAssessments = async () => {
    const currentSyllabus = project.syllabusData;
    if (!currentSyllabus || currentSyllabus.weeklySchedule.length === 0) return;

    setSylGeneratingAssessments(true);
    setSylAssessmentError(null);
    setSylAssessmentNotice(null);
    setSylAssessmentMsg(
      `กำลังเขียนวิธีการวัดและประเมินผลในช่อง "กิจกรรม / งาน / การประเมิน" (${currentSyllabus.weeklySchedule.length} สัปดาห์)...`
    );

    try {
      const startPayload = await fetchApiJson<{ jobId: string; stage?: string }>(
        '/api/syllabus/generate-assessments',
        () => ({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            syllabusData: currentSyllabus,
            tqfClos: project.tqfData?.aimsAndObjectives.clos || [],
            tqfAssessmentPlan: project.tqfData?.teachingAndAssessmentPlan.assessmentPlan || [],
          }),
        }),
        'ไม่สามารถเริ่มต้นเขียนวิธีการวัดและประเมินผลประจำสัปดาห์ได้',
        {
          warmSession: true,
          maxRetries: 2,
          onRetry: (attempt, max) => {
            setSylAssessmentMsg(`กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่อัตโนมัติ (${attempt}/${max})...`);
          },
        }
      );

      if (startPayload.stage) setSylAssessmentMsg(startPayload.stage);
      const result = await pollExtractionJob<SyllabusExtractedData>(
        startPayload.jobId,
        setSylAssessmentMsg
      );
      const updated = normalizeSyllabusData(result.data);
      const generatedCount = updated.weeklySchedule.filter(
        (w) => w.assessmentSource === 'obe_guideline' && Boolean(w.activitiesOrAssignments?.trim())
      ).length;

      setProject((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        syllabusData: updated,
      }));
      setSylAssessmentNotice(
        `เขียนวิธีการวัดและประเมินผล (Formative / Summative · Rubric / ระบบ 0-1 / Rating scale) ลงในช่อง "กิจกรรม / งาน / การประเมิน" เรียบร้อยแล้วครบ ${generatedCount} สัปดาห์`
      );
    } catch (err) {
      setSylAssessmentError(
        err instanceof Error
          ? err.message
          : 'เกิดข้อผิดพลาดระหว่างเขียนวิธีการวัดและประเมินผลประจำสัปดาห์'
      );
    } finally {
      setSylGeneratingAssessments(false);
    }
  };

  const handleGenerateSyllabusSubtopicCloLoSlo = async (weekIndex?: number) => {
    const currentSyllabus = project.syllabusData;
    if (!currentSyllabus || currentSyllabus.weeklySchedule.length === 0) return;

    const isSingleWeek =
      typeof weekIndex === 'number' &&
      weekIndex >= 0 &&
      weekIndex < currentSyllabus.weeklySchedule.length;
    const targetWeekLabel = isSingleWeek
      ? currentSyllabus.weeklySchedule[weekIndex]?.week || `สัปดาห์ที่ ${weekIndex + 1}`
      : `${currentSyllabus.weeklySchedule.length} สัปดาห์`;

    setSylGeneratingSubtopics(true);
    setSylAnalyzingWeekIdx(isSingleWeek ? weekIndex : null);
    setSylSubtopicError(null);
    setSylSubtopicNotice(null);
    setSylSubtopicMsg(
      `กำลังวิเคราะห์รายหัวข้อย่อย (CLO · LO · SLO · วิธีประเมินผล) สำหรับ ${targetWeekLabel}...`
    );

    try {
      const startPayload = await fetchApiJson<{ jobId: string; stage?: string }>(
        '/api/syllabus/generate-subtopic-clo-lo-slo',
        () => ({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            syllabusData: currentSyllabus,
            tqfClos: project.tqfData?.aimsAndObjectives.clos || [],
            tqfWeeklyPlan: project.tqfData?.teachingAndAssessmentPlan.weeklyPlan || [],
            tqfAssessmentPlan: project.tqfData?.teachingAndAssessmentPlan.assessmentPlan || [],
            ...(isSingleWeek ? { weekIndex } : {}),
          }),
        }),
        'ไม่สามารถเริ่มต้นวิเคราะห์รายหัวข้อย่อย (CLO · LO · SLO · วิธีประเมินผล) ได้',
        {
          warmSession: true,
          maxRetries: 2,
          onRetry: (attempt, max) => {
            setSylSubtopicMsg(`กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่อัตโนมัติ (${attempt}/${max})...`);
          },
        }
      );

      if (startPayload.stage) setSylSubtopicMsg(startPayload.stage);
      const result = await pollExtractionJob<SyllabusExtractedData>(
        startPayload.jobId,
        setSylSubtopicMsg
      );
      const updated = normalizeSyllabusData(result.data);

      setProject((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        syllabusData: updated,
      }));

      if (isSingleWeek) {
        const subCount = updated.weeklySchedule[weekIndex]?.subtopicEntries?.length ?? 0;
        setSylSubtopicNotice(
          `วิเคราะห์รายหัวข้อย่อย (CLO · LO · SLO · วิธีประเมินผล และรายงาน 6 หัวข้อ) ของ ${targetWeekLabel} เสร็จเรียบร้อย (${subCount} หัวข้อย่อย)`
        );
      } else {
        const analyzedWeeks = updated.weeklySchedule.filter(
          (w) => (w.subtopicEntries?.length ?? 0) > 0
        ).length;
        const totalSubtopics = updated.weeklySchedule.reduce(
          (sum, w) => sum + (w.subtopicEntries?.length ?? 0),
          0
        );
        setSylSubtopicNotice(
          `วิเคราะห์รายหัวข้อย่อย (CLO · LO · SLO · วิธีประเมินผล และรายงาน 6 หัวข้อ) ครบ ${analyzedWeeks} สัปดาห์ (${totalSubtopics} หัวข้อย่อย) โดยยึดข้อความ CLO เดิมจาก มคอ. เรียบร้อยแล้ว`
        );
      }
    } catch (err) {
      setSylSubtopicError(
        err instanceof Error
          ? err.message
          : 'เกิดข้อผิดพลาดระหว่างวิเคราะห์รายหัวข้อย่อย (CLO · LO · SLO · วิธีประเมินผล)'
      );
    } finally {
      setSylGeneratingSubtopics(false);
      setSylAnalyzingWeekIdx(null);
    }
  };

  const handleClearSyllabus = () => {
    if (sylMeta?.previewUrl) URL.revokeObjectURL(sylMeta.previewUrl);
    setSylFile(null);
    setSylMeta(null);
    setSylStatus('idle');
    setSylError(null);
    setSylGeneratingObeLo(false);
    setSylObeLoMsg('');
    setSylObeLoError(null);
    setSylObeLoNotice(null);
    setSylGeneratingAssessments(false);
    setSylAssessmentMsg('');
    setSylAssessmentError(null);
    setSylAssessmentNotice(null);
    setSylGeneratingSubtopics(false);
    setSylAnalyzingWeekIdx(null);
    setSylSubtopicMsg('');
    setSylSubtopicError(null);
    setSylSubtopicNotice(null);
    setProject((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      syllabusFileName: '',
      syllabusData: null,
      globalStatuses: { ...prev.globalStatuses, 2: 'pending' },
    }));
  };

  // Stage 3, 4, 6, 7, 8, 9, 10 AI Generators
  const handleGenerateStage3 = async () => {
    if (!project.tqfData) return;
    setGeneratingStage(3);
    setGenError(null);
    setGenStageMsg('กำลังสร้างตาราง CLO, LO, SLO และ Mapping ครบ 15 สัปดาห์...');
    try {
      const data = await runStudioJob<Stage3MappingData>(
        '/api/studio/stage3-mapping',
        { tqfData: project.tqfData, syllabusData: project.syllabusData },
        'ไม่สามารถสร้างตาราง CLO / LO / SLO Mapping ได้',
        setGenStageMsg
      );
      setProject((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        stage3Mapping: data,
        globalStatuses: { ...prev.globalStatuses, 3: 'in_review' },
      }));
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setGeneratingStage(null);
    }
  };

  const handleGenerateStage4 = async () => {
    if (!project.tqfData) return;
    setGeneratingStage(4);
    setGenError(null);
    setGenStageMsg('กำลังสังเคราะห์โครงสร้างเนื้อหาภาพรวมทั้งรายวิชา (Gen X / Y / Z)...');
    try {
      const data = await runStudioJob<Stage4CourseOutlineData>(
        '/api/studio/stage4-outline',
        {
          tqfData: project.tqfData,
          syllabusData: project.syllabusData,
          stage3Mapping: project.stage3Mapping,
        },
        'ไม่สามารถสร้างโครงสร้างเนื้อหาภาพรวมได้',
        setGenStageMsg
      );
      setProject((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        stage4Outline: data,
        globalStatuses: { ...prev.globalStatuses, 4: 'in_review' },
      }));
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setGeneratingStage(null);
    }
  };

  const handleGenerateStage6 = async (req?: Stage6GenerateRequest) => {
    const targetWeek = req?.weekNumber || selectedWeek;
    const requestedSlideCount = Math.min(
      90,
      Math.max(5, req?.designConfig?.targetSlideCount || targetSlideCount || 26)
    );
    const hasCustomSource = Boolean(req?.customSourceText?.trim());
    if (!project.tqfData && !hasCustomSource) return;

    if (targetWeek !== selectedWeek) {
      setProject((prev) => ({ ...prev, selectedWeek: targetWeek }));
    }

    const weekBundle = project.weeklyData[targetWeek] ?? createEmptyWeeklyBundle(targetWeek);
    setGeneratingStage(6);
    setGenError(null);
    setGenStageMsg(
      `กำลังวิเคราะห์ มคอ.3 และออกแบบสไลด์ 16:9 จำนวน ${requestedSlideCount} แผ่น พร้อมภาพ CC0 (สัปดาห์ที่ ${targetWeek})...`
    );
    try {
      const data = await runStudioJob<Stage6SlidesData>(
        '/api/studio/stage6-slides',
        {
          tqfData: project.tqfData,
          syllabusData: project.syllabusData,
          stage3Mapping: project.stage3Mapping,
          stage4Outline: project.stage4Outline,
          stage5Textbook: weekBundle.stage5Textbook,
          weekNumber: targetWeek,
          targetSlideCount: requestedSlideCount,
          designConfig: req?.designConfig,
          customWeekTitle: req?.customWeekTitle,
          customSubtopics: req?.customSubtopics,
          customSourceText: req?.customSourceText,
        },
        'ไม่สามารถสร้างสไลด์เนื้อหาได้',
        setGenStageMsg,
        requestedSlideCount > 45 ? 360 : 220
      );
      updateWeeklyBundle(targetWeek, (b) => ({
        ...b,
        stage6Slides: data,
        statuses: { ...b.statuses, 6: 'in_review' },
      }));
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setGeneratingStage(null);
    }
  };

  const handleGenerateStage6Outline = async (req: {
    weekNumber: number;
    targetSlideCount: number;
    outlineTemplateId: NonNullable<Stage6GenerateRequest['designConfig']['outlineTemplateId']>;
    customWeekTitle?: string;
    customSubtopics?: string[];
    customSourceText?: string;
    audience?: string;
    bloomLevels?: string[];
    onStage?: (msg: string) => void;
  }) => {
    return runStudioJob<NonNullable<Stage6GenerateRequest['designConfig']['outlineSections']>>(
      '/api/studio/stage6-outline',
      {
        tqfData: project.tqfData,
        syllabusData: project.syllabusData,
        stage3Mapping: project.stage3Mapping,
        stage4Outline: project.stage4Outline,
        weekNumber: req.weekNumber,
        targetSlideCount: Math.min(90, Math.max(5, req.targetSlideCount || 26)),
        outlineTemplateId: req.outlineTemplateId,
        customWeekTitle: req.customWeekTitle,
        customSubtopics: req.customSubtopics,
        customSourceText: req.customSourceText,
        audience: req.audience,
        bloomLevels: req.bloomLevels,
      },
      'ไม่สามารถร่างโครงร่างสไลด์ (Outline) ได้',
      req.onStage || (() => {}),
      120
    );
  };

  const handleGenerateStage7 = async () => {
    if (!project.tqfData) return;
    setGeneratingStage(7);
    setGenError(null);
    setGenStageMsg(`กำลังออกแบบแผนการสอน 90 นาที สำหรับสัปดาห์ที่ ${selectedWeek}...`);
    try {
      const data = await runStudioJob<Stage7LessonPlanData>(
        '/api/studio/stage7-lesson-plan',
        {
          tqfData: project.tqfData,
          syllabusData: project.syllabusData,
          stage3Mapping: project.stage3Mapping,
          stage5Textbook: currentWeekBundle.stage5Textbook,
          stage6Slides: currentWeekBundle.stage6Slides,
          weekNumber: selectedWeek,
        },
        'ไม่สามารถสร้างแผนการสอนประจำสัปดาห์ได้',
        setGenStageMsg
      );
      updateWeeklyBundle(selectedWeek, (b) => ({
        ...b,
        stage7LessonPlan: data,
        statuses: { ...b.statuses, 7: 'in_review' },
      }));
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setGeneratingStage(null);
    }
  };

  const handleGenerateStage8 = async (questionConfig?: Stage8QuestionConfig) => {
    if (!project.tqfData) return;
    const cfg: Stage8QuestionConfig = questionConfig || {
      easyCount: 2,
      mediumCount: 2,
      hardCount: 1,
    };
    const total = cfg.easyCount + cfg.mediumCount + cfg.hardCount;
    setGeneratingStage(8);
    setGenError(null);
    setGenStageMsg(
      `กำลังสร้างชุดข้อสอบ Pre-test และ Post-test ชุดละ ${total} ข้อ (ง่าย ${cfg.easyCount} / ปานกลาง ${cfg.mediumCount} / ยาก ${cfg.hardCount}) สัปดาห์ที่ ${selectedWeek}...`
    );
    try {
      const data = await runStudioJob<Stage8AssessmentData>(
        '/api/studio/stage8-assessment',
        {
          tqfData: project.tqfData,
          syllabusData: project.syllabusData,
          stage3Mapping: project.stage3Mapping,
          stage5Textbook: currentWeekBundle.stage5Textbook,
          weekNumber: selectedWeek,
          questionConfig: cfg,
        },
        'ไม่สามารถสร้างข้อสอบ Pre-test และ Post-test ได้',
        setGenStageMsg
      );
      updateWeeklyBundle(selectedWeek, (b) => ({
        ...b,
        stage8Assessment: data,
        statuses: { ...b.statuses, 8: 'in_review' },
      }));
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setGeneratingStage(null);
    }
  };

  const handleGenerateStage9 = async () => {
    if (!project.tqfData) return;
    setGeneratingStage(9);
    setGenError(null);
    setGenStageMsg(`กำลังออกแบบกิจกรรม Active Learning และ Rubric สัปดาห์ที่ ${selectedWeek}...`);
    try {
      const data = await runStudioJob<Stage9ActivityData>(
        '/api/studio/stage9-activity',
        {
          tqfData: project.tqfData,
          syllabusData: project.syllabusData,
          stage3Mapping: project.stage3Mapping,
          stage5Textbook: currentWeekBundle.stage5Textbook,
          weekNumber: selectedWeek,
        },
        'ไม่สามารถสร้างกิจกรรมรายสัปดาห์ได้',
        setGenStageMsg
      );
      updateWeeklyBundle(selectedWeek, (b) => ({
        ...b,
        stage9Activity: data,
        statuses: { ...b.statuses, 9: 'in_review' },
      }));
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setGeneratingStage(null);
    }
  };

  const handleGenerateStage10 = async () => {
    if (!project.tqfData) return;
    setGeneratingStage(10);
    setGenError(null);
    setGenStageMsg(`กำลังสร้างบทพูด Micro-learning และ Storyboard สัปดาห์ที่ ${selectedWeek}...`);
    try {
      const data = await runStudioJob<Stage10VideoPackageData>(
        '/api/studio/stage10-video',
        {
          tqfData: project.tqfData,
          syllabusData: project.syllabusData,
          stage5Textbook: currentWeekBundle.stage5Textbook,
          stage6Slides: currentWeekBundle.stage6Slides,
          weekNumber: selectedWeek,
        },
        'ไม่สามารถสร้างชุดผลิตวิดีโอการสอนได้',
        setGenStageMsg
      );
      updateWeeklyBundle(selectedWeek, (b) => ({
        ...b,
        stage10Video: data,
        statuses: { ...b.statuses, 10: 'in_review' },
      }));
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setGeneratingStage(null);
    }
  };

  // Universal AI Feedback Revision across ALL 10 Stages
  const getStageCurrentData = (stage: StageNumber): unknown => {
    switch (stage) {
      case 1:
        return project.tqfData;
      case 2:
        return project.syllabusData;
      case 3:
        return project.stage3Mapping;
      case 4:
        return project.stage4Outline;
      case 5:
        return currentWeekBundle.stage5Textbook;
      case 6:
        return currentWeekBundle.stage6Slides;
      case 7:
        return currentWeekBundle.stage7LessonPlan;
      case 8:
        return currentWeekBundle.stage8Assessment;
      case 9:
        return currentWeekBundle.stage9Activity;
      case 10:
        return currentWeekBundle.stage10Video;
    }
  };

  const handleReviseStageWithAI = async (stage: StageNumber, feedbackPrompt: string) => {
    const currentData = getStageCurrentData(stage);
    if (!currentData) return;

    setRevisingStage(stage);
    setReviseError(null);
    setReviseStageMsg(`กำลังส่งคำสั่งแก้ไขขั้นตอนที่ ${stage} ให้ Gemini ปรับปรุง...`);

    try {
      const revised = await runStudioJob<unknown>(
        '/api/studio/revise',
        {
          stageNumber: stage,
          currentData,
          feedbackPrompt,
          contextSummary: `${courseLabel}${stage >= 5 ? ` · สัปดาห์ที่ ${selectedWeek}: ${getWeekTopic(selectedWeek)}` : ''}`,
        },
        `ไม่สามารถให้ AI แก้ไขข้อมูลขั้นตอนที่ ${stage} ได้`,
        setReviseStageMsg
      );

      if (stage === 1) {
        setProject((prev) => ({
          ...prev,
          updatedAt: new Date().toISOString(),
          tqfData: normalizeTqfData(revised as TqfExtractedData),
          globalStatuses: { ...prev.globalStatuses, 1: 'in_review' },
        }));
      } else if (stage === 2) {
        setProject((prev) => ({
          ...prev,
          updatedAt: new Date().toISOString(),
          syllabusData: normalizeSyllabusData(revised as SyllabusExtractedData),
          globalStatuses: { ...prev.globalStatuses, 2: 'in_review' },
        }));
      } else if (stage === 3) {
        setProject((prev) => ({
          ...prev,
          updatedAt: new Date().toISOString(),
          stage3Mapping: revised as Stage3MappingData,
          globalStatuses: { ...prev.globalStatuses, 3: 'in_review' },
        }));
      } else if (stage === 4) {
        setProject((prev) => ({
          ...prev,
          updatedAt: new Date().toISOString(),
          stage4Outline: revised as Stage4CourseOutlineData,
          globalStatuses: { ...prev.globalStatuses, 4: 'in_review' },
        }));
      } else if (stage === 5) {
        updateWeeklyBundle(selectedWeek, (b) => ({
          ...b,
          stage5Textbook: revised as TextbookGeneratedData,
          statuses: { ...b.statuses, 5: 'in_review' },
        }));
        setTextbookMountKey((k) => k + 1);
      } else if (stage === 6) {
        updateWeeklyBundle(selectedWeek, (b) => ({
          ...b,
          stage6Slides: revised as Stage6SlidesData,
          statuses: { ...b.statuses, 6: 'in_review' },
        }));
      } else if (stage === 7) {
        updateWeeklyBundle(selectedWeek, (b) => ({
          ...b,
          stage7LessonPlan: revised as Stage7LessonPlanData,
          statuses: { ...b.statuses, 7: 'in_review' },
        }));
      } else if (stage === 8) {
        updateWeeklyBundle(selectedWeek, (b) => ({
          ...b,
          stage8Assessment: revised as Stage8AssessmentData,
          statuses: { ...b.statuses, 8: 'in_review' },
        }));
      } else if (stage === 9) {
        updateWeeklyBundle(selectedWeek, (b) => ({
          ...b,
          stage9Activity: revised as Stage9ActivityData,
          statuses: { ...b.statuses, 9: 'in_review' },
        }));
      } else if (stage === 10) {
        updateWeeklyBundle(selectedWeek, (b) => ({
          ...b,
          stage10Video: revised as Stage10VideoPackageData,
          statuses: { ...b.statuses, 10: 'in_review' },
        }));
      }
    } catch (err) {
      setReviseError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างให้ AI แก้ไข');
    } finally {
      setRevisingStage(null);
    }
  };

  // Google Drive Auth handlers (Sripatum University @spu.ac.th only)
  const handleDriveSignIn = async (forceConsent = false) => {
    setDriveAuthLoading(true);
    setDriveAuthError(null);
    setDriveUploadError(null);
    try {
      const { profile } = await signInWithGoogleDrive(forceConsent);
      setDriveAccount(profile);
      setDriveHasToken(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถลงชื่อเข้าใช้ Google (@spu.ac.th) ได้';
      setDriveAuthError(msg);
      setDriveUploadError(msg);
    } finally {
      setDriveAuthLoading(false);
    }
  };

  const handleDriveSignOut = async () => {
    await signOutGoogleDrive();
    setDriveAccount(null);
    setDriveHasToken(false);
  };

  // Universal Export + Google Drive Upload for Stages 3–10
  const getStageExportPayload = (stage: StageNumber): {
    docTitle: string;
    fileBaseName: string;
    html: string;
    markdown: string;
  } | null => {
    const safeCourse = courseCode.replace(/[^\wก-๙-]+/g, '_');
    if (stage === 3 && project.stage3Mapping) {
      const built = buildStage3Export(project.stage3Mapping, courseLabel);
      return {
        docTitle: `${courseCode} - ขั้นตอนที่ 3 ตาราง CLO LO SLO และ Mapping`,
        fileBaseName: `${safeCourse}_Stage3_CLO_LO_SLO_Mapping`,
        ...built,
      };
    }
    if (stage === 4 && project.stage4Outline) {
      const built = buildStage4Export(project.stage4Outline, courseLabel);
      return {
        docTitle: `${courseCode} - ขั้นตอนที่ 4 โครงสร้างเนื้อหาการสอนภาพรวม`,
        fileBaseName: `${safeCourse}_Stage4_Master_Course_Outline`,
        ...built,
      };
    }
    if (stage === 5 && currentWeekBundle.stage5Textbook) {
      const built = buildStage5Export(currentWeekBundle.stage5Textbook, courseLabel);
      return {
        docTitle: `${courseCode} สัปดาห์ที่ ${selectedWeek} - เอกสารประกอบการสอนฉบับเต็ม`,
        fileBaseName: `${safeCourse}_Week${selectedWeek}_Stage5_Textbook_A4`,
        ...built,
      };
    }
    if (stage === 6 && currentWeekBundle.stage6Slides) {
      const built = buildStage6Export(currentWeekBundle.stage6Slides, courseLabel);
      return {
        docTitle: `${courseCode} สัปดาห์ที่ ${selectedWeek} - สไลด์ประกอบการสอน 16:9`,
        fileBaseName: `${safeCourse}_Week${selectedWeek}_Stage6_Slides_16x9`,
        ...built,
      };
    }
    if (stage === 7 && currentWeekBundle.stage7LessonPlan) {
      const built = buildStage7Export(currentWeekBundle.stage7LessonPlan, courseLabel);
      return {
        docTitle: `${courseCode} สัปดาห์ที่ ${selectedWeek} - แผนการสอน 90 นาที`,
        fileBaseName: `${safeCourse}_Week${selectedWeek}_Stage7_Lesson_Plan_90min`,
        ...built,
      };
    }
    if (stage === 8 && currentWeekBundle.stage8Assessment) {
      const built = buildStage8Export(currentWeekBundle.stage8Assessment, courseLabel);
      return {
        docTitle: `${courseCode} สัปดาห์ที่ ${selectedWeek} - ข้อสอบ Pre-test และ Post-test`,
        fileBaseName: `${safeCourse}_Week${selectedWeek}_Stage8_Pre_Post_Test`,
        ...built,
      };
    }
    if (stage === 9 && currentWeekBundle.stage9Activity) {
      const built = buildStage9Export(currentWeekBundle.stage9Activity, courseLabel);
      return {
        docTitle: `${courseCode} สัปดาห์ที่ ${selectedWeek} - กิจกรรม Active Learning ใบงาน และ Rubric`,
        fileBaseName: `${safeCourse}_Week${selectedWeek}_Stage9_Activity_Rubric`,
        ...built,
      };
    }
    if (stage === 10 && currentWeekBundle.stage10Video) {
      const built = buildStage10Export(currentWeekBundle.stage10Video, courseLabel);
      return {
        docTitle: `${courseCode} สัปดาห์ที่ ${selectedWeek} - ชุดผลิตวิดีโอการสอนและ Storyboard`,
        fileBaseName: `${safeCourse}_Week${selectedWeek}_Stage10_Video_Storyboard`,
        ...built,
      };
    }
    return null;
  };

  const handleSaveStageToDrive = async (stage: StageNumber) => {
    const payload = getStageExportPayload(stage);
    if (!payload) return;

    setSavingDriveStage(stage);
    setDriveUploadError(null);

    try {
      let token = getCachedGoogleAccessToken();
      if (!token) {
        const signedIn = await signInWithGoogleDrive(false);
        setDriveAccount(signedIn.profile);
        setDriveHasToken(true);
        token = signedIn.accessToken;
      }

      const courseFolderName = courseCode ? `${courseCode}` : 'รายวิชาทั่วไป';

      const { folderId, folderPath } = await ensureCourseStageDriveFolder({
        accessToken: token,
        rootFolderId: project.driveSettings.rootFolderId || DEFAULT_DRIVE_FOLDER_ID,
        courseFolderName,
        stageNumber: stage,
      });

      let uploaded;
      let fileFormat: DriveSavedRecord['fileFormat'] = 'gdoc';

      if (stage === 6 && currentWeekBundle.stage6Slides) {
        const pptxBlob = await buildSlidesPptxBlob(
          currentWeekBundle.stage6Slides,
          courseCode,
          courseTitle
        );
        uploaded = await uploadBinaryFileToGoogleDrive({
          accessToken: token,
          fileName: `${payload.fileBaseName}.pptx`,
          blob: pptxBlob,
          mimeType:
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          folderId,
        });
        fileFormat = 'pptx';
      } else {
        uploaded = await uploadHtmlAsGoogleDoc({
          accessToken: token,
          title: payload.docTitle,
          htmlContent: payload.html,
          folderId,
        });
      }

      const newRecord: DriveSavedRecord = {
        id: `drv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        fileId: uploaded.id,
        name: uploaded.name,
        webViewLink: uploaded.webViewLink,
        folderPath,
        stageNumber: stage,
        weekNumber: stage >= 5 ? selectedWeek : undefined,
        fileFormat,
        savedAt: uploaded.uploadedAt,
      };

      setProject((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        driveRecords: [newRecord, ...prev.driveRecords],
      }));
      setStageStatus(stage, 'saved_to_drive', selectedWeek);
    } catch (err) {
      if (err instanceof GoogleDriveUploadError && err.code === 'UNAUTHENTICATED') {
        setDriveHasToken(false);
      }
      setDriveUploadError(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถบันทึกลง Google Drive ได้ (สามารถใช้ปุ่มดาวน์โหลดสำรองลงเครื่องได้ทันที)'
      );
    } finally {
      setSavingDriveStage(null);
    }
  };

  const handleUploadStage6ToDrive = async (req: Stage6DriveUploadRequest) => {
    const slidesData = currentWeekBundle.stage6Slides;
    if (!req.localFile && !slidesData) {
      throw new Error('ยังไม่มีข้อมูลสไลด์สำหรับอัปโหลด กรุณาสร้างสไลด์หรือเลือกไฟล์ .pptx จากเครื่อง');
    }

    setDriveUploadError(null);
    req.onProgress?.(8, 'กำลังตรวจสอบสิทธิ์การเชื่อมต่อ Google Drive...');

    let token = getCachedGoogleAccessToken();
    if (!token) {
      const signedIn = await signInWithGoogleDrive(false);
      setDriveAccount(signedIn.profile);
      setDriveHasToken(true);
      token = signedIn.accessToken;
    }

    const pptxMime =
      'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    const gslidesMime = 'application/vnd.google-apps.presentation';

    let uploadBlob: Blob;
    const safeCourse = (courseCode || 'Course').replace(/[^\wก-๙-]+/g, '_');
    const defaultBaseName = `${safeCourse}_Week${selectedWeek}_Stage6_Slides_16x9`;

    if (req.localFile) {
      req.onProgress?.(45, `กำลังเตรียมไฟล์ ${req.localFile.name}...`);
      uploadBlob = req.localFile;
    } else {
      uploadBlob = await buildSlidesPptxBlob(
        slidesData!,
        courseCode,
        courseTitle,
        (pct, statusText) => {
          const scaled = Math.min(76, Math.round(10 + pct * 0.66));
          req.onProgress?.(scaled, statusText);
        }
      );
    }

    const stage6FolderName = getStageDriveSubfolderName(6) || '04-สไลด์ประกอบการสอน';
    req.onProgress?.(82, `กำลังเตรียมโฟลเดอร์รายวิชาและโฟลเดอร์ ${stage6FolderName} บน Google Drive...`);
    const courseFolderName = courseCode ? `${courseCode}` : 'รายวิชาทั่วไป';

    const { folderId, folderPath } = await ensureCourseStageDriveFolder({
      accessToken: token,
      rootFolderId: project.driveSettings.rootFolderId || DEFAULT_DRIVE_FOLDER_ID,
      courseFolderName,
      stageNumber: 6,
    });

    const rawBase =
      req.customFileName?.trim() ||
      (req.localFile ? req.localFile.name.replace(/\.pptx$/i, '') : defaultBaseName);
    const targetFileName =
      req.mode === 'gslides'
        ? rawBase.replace(/\.pptx$/i, '')
        : rawBase.toLowerCase().endsWith('.pptx')
          ? rawBase
          : `${rawBase}.pptx`;

    req.onProgress?.(
      90,
      req.mode === 'gslides'
        ? 'กำลังอัปโหลดและแปลงเป็น Google Slides บน Google Drive...'
        : 'กำลังอัปโหลดไฟล์ .pptx เข้า Google Drive...'
    );

    const uploaded = await uploadBinaryFileToGoogleDrive({
      accessToken: token,
      fileName: targetFileName,
      blob: uploadBlob,
      mimeType: pptxMime,
      targetMimeType: req.mode === 'gslides' ? gslidesMime : pptxMime,
      folderId,
    });

    const newRecord: DriveSavedRecord = {
      id: `drv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fileId: uploaded.id,
      name: uploaded.name,
      webViewLink: uploaded.webViewLink,
      folderPath,
      stageNumber: 6,
      weekNumber: selectedWeek,
      fileFormat: req.mode === 'gslides' ? 'gslides' : 'pptx',
      savedAt: uploaded.uploadedAt,
    };

    setProject((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      driveRecords: [newRecord, ...prev.driveRecords],
    }));
    setStageStatus(6, 'saved_to_drive', selectedWeek);
    req.onProgress?.(100, 'อัปโหลดเข้า Google Drive เสร็จสมบูรณ์');
  };

  const handleDeleteDriveRecord = async (
    record: DriveSavedRecord,
    deleteRemoteFile: boolean
  ) => {
    setDriveUploadError(null);
    if (deleteRemoteFile) {
      let token = getCachedGoogleAccessToken();
      if (!token) {
        const signedIn = await signInWithGoogleDrive(false);
        setDriveAccount(signedIn.profile);
        setDriveHasToken(true);
        token = signedIn.accessToken;
      }
      await deleteGoogleDriveFile({ accessToken: token, fileId: record.fileId });
    }
    setProject((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      driveRecords: prev.driveRecords.filter((r) => r.id !== record.id),
    }));
  };

  // Full Project JSON Export & Import (supports Studio JSON & legacy Step 4 JSON)
  const handleExportProjectJson = () => {
    const safeCourse = courseCode.replace(/[^\wก-๙-]+/g, '_');
    downloadTextFile(
      JSON.stringify(project, null, 2),
      `${safeCourse}_AI_Course_Studio_Project.json`,
      'application/json'
    );
  };

  const restoreLegacyProject = (parsed: ParsedUploadedProject) => {
    setProject((prev) => {
      const targetWeek = prev.selectedWeek || 1;
      const existingBundle = prev.weeklyData[targetWeek] ?? createEmptyWeeklyBundle(targetWeek);
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        tqfFileName: parsed.tqfFileName,
        syllabusFileName: parsed.syllabusFileName,
        tqfData: parsed.tqfData,
        syllabusData: parsed.syllabusData,
        globalStatuses: {
          1: 'approved',
          2: 'approved',
          3: 'approved',
          4: 'approved',
        },
        activeStage: 5,
        weeklyData: {
          ...prev.weeklyData,
          [targetWeek]: {
            ...existingBundle,
            stage5Textbook: parsed.textbookData,
            statuses: {
              ...existingBundle.statuses,
              5: parsed.textbookData ? 'in_review' : existingBundle.statuses[5],
            },
          },
        },
      };
    });
    setTqfMeta({
      fileName: parsed.tqfFileName,
      fileSize: 0,
      mimeType: 'application/json',
      previewUrl: '',
    });
    setSylMeta({
      fileName: parsed.syllabusFileName,
      fileSize: 0,
      mimeType: 'application/json',
      previewUrl: '',
    });
    setTqfStatus('completed');
    setSylStatus('completed');
    setTextbookMountKey((k) => k + 1);
  };

  const handleImportProjectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProjectUploadError(null);

    try {
      const rawText = await file.text();
      const rawJson = JSON.parse(rawText) as Record<string, unknown>;

      // Detect native 10-Stage Studio JSON format
      if (rawJson && typeof rawJson === 'object' && 'globalStatuses' in rawJson && 'weeklyData' in rawJson) {
        const imported = {
          ...createInitialProjectState(),
          ...(rawJson as Partial<StudioProjectState>),
        };
        setProject(imported);
        if (imported.tqfData) {
          setTqfMeta({
            fileName: imported.tqfFileName || file.name,
            fileSize: 0,
            mimeType: 'application/json',
            previewUrl: '',
          });
          setTqfStatus('completed');
        }
        if (imported.syllabusData) {
          setSylMeta({
            fileName: imported.syllabusFileName || file.name,
            fileSize: 0,
            mimeType: 'application/json',
            previewUrl: '',
          });
          setSylStatus('completed');
        }
        setTextbookMountKey((k) => k + 1);
        return;
      }

      // Fallback: Legacy Step 4 JSON file
      const parsedLegacy = parseUploadedProjectJson(rawText, file.name, {
        existingTqf: project.tqfData,
        existingSyllabus: project.syllabusData,
        existingTqfFileName: project.tqfFileName,
        existingSyllabusFileName: project.syllabusFileName,
      });
      restoreLegacyProject(parsedLegacy);
    } catch (err) {
      setProjectUploadError(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถอ่านไฟล์งาน .json ได้ กรุณาเลือกไฟล์ที่บันทึกจากระบบนี้'
      );
    }
  };

  const handleConfirmResetProject = () => {
    if (tqfMeta?.previewUrl) URL.revokeObjectURL(tqfMeta.previewUrl);
    if (sylMeta?.previewUrl) URL.revokeObjectURL(sylMeta.previewUrl);
    localStorage.removeItem(STORAGE_KEY);
    setProject(createInitialProjectState());
    setTqfFile(null);
    setTqfMeta(null);
    setTqfStatus('idle');
    setTqfError(null);
    setSylFile(null);
    setSylMeta(null);
    setSylStatus('idle');
    setSylError(null);
    setManualEditStage(null);
    setGenError(null);
    setReviseError(null);
    setDriveUploadError(null);
    setConfirmResetOpen(false);
    setTextbookMountKey((k) => k + 1);
  };

  // Helper for Drive records scoped to active stage (+ week if stage >= 5)
  const activeStageDriveRecords = useMemo(() => {
    return project.driveRecords.filter((rec) => {
      if (rec.stageNumber !== activeStage) return false;
      if (activeStage >= 5) return rec.weekNumber === selectedWeek;
      return true;
    });
  }, [project.driveRecords, activeStage, selectedWeek]);

  // Summary Deliverables for Stage 10 End-of-Flow Dashboard
  const summaryDeliverables = useMemo(() => {
    const stagesToSummarize: StageNumber[] = [3, 4, 5, 6, 7, 8, 9, 10];
    return stagesToSummarize.map((st) => {
      const def = STUDIO_STAGES.find((s) => s.stage === st)!;
      const driveLinks = project.driveRecords.filter(
        (r) => r.stageNumber === st && (st < 5 || r.weekNumber === selectedWeek)
      );
      return {
        stage: st,
        label: def.shortTitle,
        status: getStageStatus(st, selectedWeek),
        hasData: Boolean(getStageCurrentData(st)),
        driveLinks,
      };
    });
  }, [project, selectedWeek, currentWeekBundle]);

  const activeStageMeta = STUDIO_STAGES.find((s) => s.stage === activeStage)!;
  const nextStageMeta = STUDIO_STAGES.find((s) => s.stage === activeStage + 1);
  const activeStageStatus = getStageStatus(activeStage);
  const activeStageSubfolder = getStageDriveSubfolderName(activeStage);
  const activeStageTargetFolder = activeStageSubfolder
    ? `${courseCode || 'รายวิชาทั่วไป'} / ${activeStageSubfolder}`
    : `${courseCode || 'รายวิชาทั่วไป'}`;
  const activeDriveRootFolderUrl = buildDriveFolderUrl(
    project.driveSettings.rootFolderId || DEFAULT_DRIVE_FOLDER_ID
  );

  // Stage 2: Create blank or TQF-seeded Course Schedule manually without uploading a file
  const handleCreateManualSyllabus = () => {
    const tqf = project.tqfData;
    const seededWeeks =
      tqf && tqf.teachingAndAssessmentPlan.weeklyPlan.length > 0
        ? tqf.teachingAndAssessmentPlan.weeklyPlan.map((w, idx) => ({
            week: w.week || `สัปดาห์ที่ ${idx + 1}`,
            dateRange: '',
            topics: w.topic || '',
            subtopics: [],
            learningOutcomes: [...(w.learningOutcomes || [])],
            activitiesOrAssignments: w.activitiesAndMedia || '',
            readings: '',
            instructor: w.instructor || tqf.generalInfo.lecturers[0] || '',
          }))
        : [
            {
              week: 'สัปดาห์ที่ 1',
              dateRange: '',
              topics: '',
              subtopics: [],
              learningOutcomes: [],
              activitiesOrAssignments: '',
              readings: '',
              instructor: '',
            },
          ];

    const manualData: SyllabusExtractedData = {
      documentTitle: 'Course Schedule (สร้างและแก้ไขด้วยตนเอง)',
      courseInfo: {
        courseCode: tqf?.generalInfo.courseCode || '',
        courseTitleTh: tqf?.generalInfo.courseTitleTh || '',
        courseTitleEn: tqf?.generalInfo.courseTitleEn || '',
        credits: tqf?.generalInfo.credits || '',
        semester: '',
        academicYear: '',
        facultyOrDepartment: tqf?.campusOrFaculty || '',
        scheduleTime: '',
        classroomOrPlatform: tqf?.generalInfo.location || '',
        prerequisites: tqf?.generalInfo.prerequisites || '',
      },
      instructors: (tqf?.generalInfo.lecturers || []).map((name) => ({
        name,
        role: 'อาจารย์ผู้สอน',
        email: '',
        phoneOrContact: '',
        officeLocation: '',
        officeHours: '',
      })),
      courseDescription: tqf?.aimsAndObjectives.courseDescriptionTh || '',
      courseObjectives: [...(tqf?.aimsAndObjectives.courseAims || [])],
      learningOutcomes: [],
      weeklySchedule: seededWeeks,
      gradingAndEvaluation: {
        components: [],
        gradeScale: [],
        evaluationNotes: tqf?.teachingAndAssessmentPlan.gradingCriteria || '',
      },
      relationshipMappings: [],
      coursePolicies: {
        attendancePolicy: '',
        lateSubmissionPolicy: '',
        academicIntegrityPolicy: '',
        aiAndDevicePolicy: '',
        makeupExamPolicy: '',
        otherPolicies: [],
      },
      materialsAndResources: {
        requiredTextbooks: [...(tqf?.learningResources.requiredTextbooks || [])],
        recommendedReadings: [...(tqf?.learningResources.recommendedResources || [])],
        onlinePlatformsAndTools: [],
      },
      additionalSections: [],
      extractionSummary: 'สร้างตาราง Course Schedule ด้วยตนเอง สามารถเพิ่ม ลบ และแก้ไขข้อมูลได้ทุกส่วน',
    };

    setSylStatus('completed');
    setSylError(null);
    setProject((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      syllabusFileName: prev.syllabusFileName || 'Course_Schedule_Manual',
      syllabusData: manualData,
      globalStatuses: { ...prev.globalStatuses, 2: 'in_review' },
    }));
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-4 py-4 border-b border-slate-200">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-800">
          Workflow 10 ขั้นตอน
        </div>
        <div className="mt-1 text-xs text-slate-500 truncate" title={courseLabel}>
          {project.tqfData ? courseLabel : 'ยังไม่ได้อัปโหลดเอกสาร มคอ.3'}
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {(['course', 'weekly'] as const).map((group) => (
          <div key={group} className="space-y-1">
            <div className="px-2 pb-1 text-[11px] font-semibold text-slate-400">
              {group === 'course'
                ? 'ส่วนที่ 1: โครงสร้างรายวิชา (ขั้น 1–4)'
                : `ส่วนที่ 2: สื่อรายสัปดาห์ (สัปดาห์ที่ ${selectedWeek})`}
            </div>
            {STUDIO_STAGES.filter((s) => s.group === group).map((item) => {
              const unlocked = canEnterStage(item.stage);
              const status = getStageStatus(item.stage);
              const isActive = activeStage === item.stage;

              return (
                <button
                  key={item.stage}
                  type="button"
                  disabled={!unlocked}
                  onClick={() => handleGoToStage(item.stage)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors flex items-start gap-2.5 ${
                    !unlocked
                      ? 'text-slate-400 cursor-not-allowed opacity-70'
                      : isActive
                        ? 'bg-blue-50 text-blue-950 font-semibold cursor-pointer'
                        : 'text-slate-700 hover:bg-slate-100/80 cursor-pointer'
                  }`}
                >
                  <span
                    className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 tabular-nums ${
                      status === 'saved_to_drive'
                        ? 'bg-teal-600 text-white'
                        : status === 'approved'
                          ? 'bg-emerald-600 text-white'
                          : isActive
                            ? 'bg-blue-800 text-white'
                            : unlocked
                              ? 'bg-slate-200 text-slate-700'
                              : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    {status === 'approved' || status === 'saved_to_drive' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : !unlocked ? (
                      <Lock className="w-3 h-3" />
                    ) : (
                      item.stage
                    )}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="text-xs leading-snug truncate">{item.shortTitle}</div>
                    <div className="mt-0.5 text-[10px] font-normal">
                      {status === 'saved_to_drive' ? (
                        <span className="text-teal-700 font-medium">บันทึก Drive แล้ว</span>
                      ) : status === 'approved' ? (
                        <span className="text-emerald-700 font-medium">ผ่านการอนุมัติแล้ว</span>
                      ) : status === 'in_review' ? (
                        <span className="text-amber-700 font-medium">รอตรวจสอบ / อนุมัติ</span>
                      ) : !unlocked ? (
                        <span className="text-slate-400">รอผ่านขั้นก่อนหน้า</span>
                      ) : (
                        <span className="text-slate-400">พร้อมดำเนินการ</span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Sidebar Footer: Drive Status */}
      <div className="p-3 border-t border-slate-200 bg-slate-50/70">
        <button
          type="button"
          onClick={() => setDriveModalOpen(true)}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-xs transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 min-w-0">
            {driveAccount && driveHasToken ? (
              <Cloud className="w-4 h-4 text-teal-600 shrink-0" />
            ) : (
              <CloudOff className="w-4 h-4 text-slate-400 shrink-0" />
            )}
            <span className="truncate font-medium text-slate-700">
              {driveAccount && driveHasToken ? driveAccount.email : 'ตั้งค่า Google Drive'}
            </span>
          </span>
          <Settings className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>
      </div>
    </div>
  );

  const stageExportPayload = getStageExportPayload(activeStage);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
            aria-label="เปิดเมนูขั้นตอน"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold tracking-tight text-blue-950 truncate">
              AI Course &amp; Instructional Media Production Studio
            </div>
            <div className="hidden sm:block text-[11px] text-slate-500 truncate">
              ระบบผลิตเอกสารและสื่อการสอนระดับอุดมศึกษา 10 ขั้นตอน · {activeStageMeta.title}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={projectUploadInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportProjectFile(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => projectUploadInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">อัปโหลดงาน (.json)</span>
          </button>

          <button
            type="button"
            onClick={handleExportProjectJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">บันทึกงาน (.json)</span>
          </button>

          {(!driveAccount || !driveHasToken) && (
            <button
              type="button"
              disabled={driveAuthLoading}
              onClick={() => {
                void handleDriveSignIn(false).then(() => {
                  if (!getCachedGoogleAccessToken()) {
                    setDriveModalOpen(true);
                  }
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              title="เข้าสู่ระบบด้วยอีเมลมหาวิทยาลัยศรีปทุม (@spu.ac.th)"
            >
              {driveAuthLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
              ) : (
                <svg viewBox="0 0 48 48" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
              )}
              <span className="hidden md:inline">Sign in (@spu.ac.th)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setDriveModalOpen(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              driveAccount && driveHasToken
                ? 'bg-teal-50 text-teal-800 border-teal-300 hover:bg-teal-100'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Cloud className="w-3.5 h-3.5" />
            <span className="hidden md:inline">
              {driveAccount && driveHasToken ? driveAccount.email : 'Google Drive'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700 bg-white border border-slate-200 hover:border-red-200 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="ล้างข้อมูลโปรเจกต์เพื่อเริ่มรายวิชาใหม่"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">เริ่มใหม่</span>
          </button>
        </div>
      </header>

      {/* Main Layout: 268px Left Sidebar Stepper + Scrollable Workspace */}
      <div className="flex-1 flex min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-[268px] shrink-0 bg-white border-r border-slate-200 sticky top-16 h-[calc(100vh-4rem)] no-print">
          {renderSidebarContent()}
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex no-print">
            <div
              className="fixed inset-0 bg-slate-900/40"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside className="relative w-[280px] max-w-[85vw] bg-white h-full shadow-xl z-10 flex flex-col">
              <div className="flex items-center justify-between px-4 h-14 border-b border-slate-200">
                <span className="text-sm font-semibold text-blue-950">ขั้นตอนการทำงาน</span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 min-h-0">{renderSidebarContent()}</div>
            </aside>
          </div>
        )}

        {/* Workspace Canvas */}
        <main
          ref={workspaceTopRef}
          className="flex-1 min-w-0 max-w-[1280px] mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6"
        >
          {projectUploadError && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-start justify-between gap-3 text-xs text-red-800 no-print">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{projectUploadError}</span>
              </div>
              <button
                type="button"
                onClick={() => setProjectUploadError(null)}
                className="text-red-500 hover:text-red-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Stage Title Header */}
          <div className="space-y-1 no-print">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-blue-800 tabular-nums">
              <span>ขั้นตอนที่ {activeStage} จาก 10</span>
              {activeStage >= 5 && (
                <>
                  <span className="text-slate-300">·</span>
                  <span className="text-teal-700">สัปดาห์ที่ {selectedWeek}</span>
                </>
              )}
              {project.tqfData && (
                <>
                  <span className="text-slate-300">·</span>
                  <span className="text-slate-600 font-medium">{courseLabel}</span>
                </>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
              {activeStageMeta.title}
            </h1>
            <p className="text-sm text-slate-600">{activeStageMeta.subtitle}</p>
          </div>

          {/* Persistent Week Selector (Stages 5–10) */}
          {activeStage >= 5 && (
            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 no-print">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <CalendarDays className="w-4 h-4 text-blue-800" />
                  <span>เลือกสัปดาห์สำหรับผลิตสื่อการสอน (ขั้นตอนที่ 5–10)</span>
                </div>
                <span className="text-xs text-slate-500 truncate max-w-md">
                  หัวข้อสัปดาห์ที่ {selectedWeek}:{' '}
                  <strong className="text-slate-800">
                    {getWeekTopic(selectedWeek) || 'ไม่ได้ระบุชื่อหัวข้อ'}
                  </strong>
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {Array.from({ length: totalWeeks }, (_, idx) => idx + 1).map((w) => {
                  const bundle = project.weeklyData[w];
                  const completedCount = bundle
                    ? ([5, 6, 7, 8, 9, 10] as const).filter((st) =>
                        isStagePassed(bundle.statuses[st])
                      ).length
                    : 0;
                  const isSelected = w === selectedWeek;
                  return (
                    <button
                      key={w}
                      type="button"
                      onClick={() => {
                        setProject((prev) => ({
                          ...prev,
                          selectedWeek: w,
                          // If switching to a week where activeStage is locked, step back to highest unlocked weekly stage
                          activeStage:
                            prev.activeStage > 5 &&
                            !isStagePassed(
                              (prev.weeklyData[w]?.statuses[
                                (prev.activeStage - 1) as 5 | 6 | 7 | 8 | 9 | 10
                              ] as StageStatus) || 'pending'
                            )
                              ? 5
                              : prev.activeStage,
                        }));
                        setManualEditStage(null);
                        setGenError(null);
                        setReviseError(null);
                        setDriveUploadError(null);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors tabular-nums cursor-pointer ${
                        isSelected
                          ? 'bg-blue-800 text-white border-blue-800'
                          : completedCount === 6
                            ? 'bg-teal-50 text-teal-800 border-teal-300 hover:bg-teal-100'
                            : completedCount > 0
                              ? 'bg-blue-50/60 text-blue-900 border-blue-200 hover:bg-blue-100/70'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                      title={getWeekTopic(w) || `สัปดาห์ที่ ${w}`}
                    >
                      W{w}
                      {completedCount > 0 && (
                        <span
                          className={`ml-1 text-[10px] ${
                            isSelected ? 'text-blue-200' : 'text-teal-700'
                          }`}
                        >
                          ({completedCount}/6)
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* ================= STAGE 1: UPLOAD มคอ.3 ================= */}
          {activeStage === 1 && (
            <div className="space-y-6">
              <UploadCard
                stepNumber="ขั้นตอนที่ 1 · อัปโหลด มคอ.3"
                title="อัปโหลดเอกสาร มคอ.3 (PDF หรือ DOCX)"
                subtitle="สกัดโครงสร้างรายวิชา รหัสวิชา คำอธิบายรายวิชา CLO, LO และแผนการสอนรายสัปดาห์ด้วย Gemini Multimodal"
                acceptedExtensions=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                acceptMimeHint="รองรับไฟล์ PDF (.pdf) และ Word (.docx) ขนาดไม่เกิน 31 MB"
                status={tqfStatus}
                error={tqfError}
                fileMeta={tqfMeta}
                extractedHighlight={
                  project.tqfData
                    ? `${project.tqfData.generalInfo.courseCode || 'มคอ.3'} · ${project.tqfData.teachingAndAssessmentPlan.weeklyPlan.length} สัปดาห์ · ${project.tqfData.aimsAndObjectives.clos.length} CLO`
                    : null
                }
                isSelectedView={true}
                onFileSelected={handleSelectTqfFile}
                onRetryExtract={() => tqfFile && void extractTqf(tqfFile)}
                onClear={handleClearTqf}
                onViewOriginal={() => tqfMeta?.previewUrl && setPreviewTarget('tqf')}
                onFocusResult={() => {
                  document
                    .getElementById('stage1-tqf-viewer')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              />

              {tqfStatus === 'extracting' && (
                <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5">
                  <div className="flex items-center gap-3 text-sm font-medium text-slate-800">
                    <Loader2 className="w-5 h-5 animate-spin text-blue-700 shrink-0" />
                    <span>{tqfStageMsg}</span>
                  </div>
                  <div className="space-y-3 animate-pulse">
                    <div className="h-4 bg-slate-100 rounded w-1/3" />
                    <div className="h-24 bg-slate-100 rounded w-full" />
                  </div>
                </div>
              )}

              {project.tqfData && (
                <div id="stage1-tqf-viewer">
                  <TqfViewer
                    data={project.tqfData}
                    fileName={project.tqfFileName || 'เอกสาร มคอ.3'}
                    isStepConfirmed={isStagePassed(getStageStatus(1))}
                    onEnsureWeeklyLo={handleEnsureTqfWeeklyLo}
                    isEnsuringWeeklyLo={tqfEnsuringLo}
                    ensureWeeklyLoMessage={tqfEnsureLoMsg}
                    ensureWeeklyLoError={tqfEnsureLoError}
                    onReanalyzeWeeklyFromClos={handleReanalyzeTqfWeeklyFromClos}
                    isReanalyzingWeeklyFromClos={tqfReanalyzingWeekly}
                    reanalyzeWeeklyMessage={tqfReanalyzeWeeklyMsg}
                    reanalyzeWeeklyError={tqfReanalyzeWeeklyError}
                    reanalyzeWeeklyNotice={tqfReanalyzeWeeklyNotice}
                    onUpdateData={(updated) =>
                      setProject((prev) => ({
                        ...prev,
                        updatedAt: new Date().toISOString(),
                        tqfData: updated,
                      }))
                    }
                  />
                </div>
              )}
            </div>
          )}

          {/* ================= STAGE 2: UPLOAD COURSE SCHEDULE ================= */}
          {activeStage === 2 && (
            <div className="space-y-6">
              <UploadCard
                stepNumber="ขั้นตอนที่ 2 · อัปโหลด Course Schedule"
                title="อัปโหลดตารางแผนการสอนรายสัปดาห์ (PDF / DOCX / Excel)"
                subtitle="สกัดแผนการจัดการเรียนรู้สัปดาห์ที่ 1–15 พร้อมตรวจสอบความสอดคล้องและแจ้งเตือนจุดต่างเทียบกับ มคอ.3 อัตโนมัติ"
                acceptedExtensions=".pdf,.docx,.xlsx,.xls,.txt,.md,.png,.jpg,.jpeg,.webp"
                acceptMimeHint="รองรับไฟล์ PDF, Word (.docx), Excel (.xlsx, .xls), ข้อความ และรูปภาพ ขนาดไม่เกิน 31 MB"
                status={sylStatus}
                error={sylError}
                fileMeta={sylMeta}
                extractedHighlight={
                  project.syllabusData
                    ? `${project.syllabusData.courseInfo.courseCode || 'Schedule'} · ${project.syllabusData.weeklySchedule.length} สัปดาห์`
                    : null
                }
                isSelectedView={true}
                onFileSelected={handleSelectSyllabusFile}
                onRetryExtract={() => sylFile && void extractSyllabus(sylFile)}
                onClear={handleClearSyllabus}
                onViewOriginal={() => sylMeta?.previewUrl && setPreviewTarget('syllabus')}
                onFocusResult={() => {
                  document
                    .getElementById('stage2-syllabus-viewer')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              />

              {sylStatus === 'extracting' && (
                <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5">
                  <div className="flex items-center gap-3 text-sm font-medium text-slate-800">
                    <Loader2 className="w-5 h-5 animate-spin text-blue-700 shrink-0" />
                    <span>{sylStageMsg}</span>
                  </div>
                  <div className="space-y-3 animate-pulse">
                    <div className="h-4 bg-slate-100 rounded w-1/3" />
                    <div className="h-24 bg-slate-100 rounded w-full" />
                  </div>
                </div>
              )}

              {/* Automatic Mismatch Detection & Integration Advice vs TQF */}
              {stage2MismatchInfo && (
                <div
                  className={`rounded-xl border p-5 space-y-3 ${
                    stage2MismatchInfo.hasMismatch
                      ? 'bg-amber-50/70 border-amber-300'
                      : 'bg-teal-50/60 border-teal-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      {stage2MismatchInfo.hasMismatch ? (
                        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-1">
                        <div className="text-sm font-semibold text-slate-900">
                          {stage2MismatchInfo.hasMismatch
                            ? 'ตรวจพบความแตกต่างระหว่าง Course Schedule กับ มคอ.3'
                            : 'Course Schedule สอดคล้องกับแผนการสอนใน มคอ.3'}
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed tabular-nums">
                          มคอ.3 มี {stage2MismatchInfo.tqfCount} สัปดาห์ · Course Schedule มี{' '}
                          {stage2MismatchInfo.sylCount} สัปดาห์
                          {stage2MismatchInfo.mismatchedWeeks.length > 0 &&
                            ` · พบหัวข้อที่แตกต่างกัน ${stage2MismatchInfo.mismatchedWeeks.length} สัปดาห์ — แนะนำให้ใช้หัวข้อจาก Course Schedule เป็นแกนสอนจริงและผูก CLO/LO จาก มคอ.3 ในขั้นตอนที่ 3 หรือสั่ง "AI ช่วยแก้ไข" เพื่อบูรณาการหัวข้อ`}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowStage2Compare((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer w-fit"
                    >
                      <GitCompare className="w-3.5 h-3.5" />
                      <span>
                        {showStage2Compare
                          ? 'ซ่อนตารางเทียบเคียง'
                          : 'เปิดตารางเทียบเคียง มคอ.3 vs Schedule'}
                      </span>
                    </button>
                  </div>

                  {stage2MismatchInfo.mismatchedWeeks.length > 0 && (
                    <div className="bg-white/90 border border-amber-200 rounded-lg p-3 text-xs space-y-1.5">
                      <div className="font-semibold text-amber-900">ตัวอย่างสัปดาห์ที่หัวข้อต่างกัน:</div>
                      {stage2MismatchInfo.mismatchedWeeks.slice(0, 4).map((m) => (
                        <div key={m.week} className="text-slate-700 tabular-nums">
                          <strong>สัปดาห์ที่ {m.week}:</strong> มคอ.3 (&ldquo;{m.tqfTopic}&rdquo;) vs
                          Schedule (&ldquo;{m.sylTopic}&rdquo;)
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {showStage2Compare && project.tqfData && project.syllabusData && (
                <ComparisonView tqf={project.tqfData} syllabus={project.syllabusData} />
              )}

              {!project.syllabusData && sylStatus !== 'extracting' && (
                <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 leading-relaxed">
                    หรือหากยังไม่มีไฟล์ Course Schedule สามารถสร้างตารางเพื่อเพิ่ม ลบ และแก้ไขแผนการเรียนรายสัปดาห์ด้วยตนเองได้ทันที
                  </div>
                  <button
                    type="button"
                    onClick={handleCreateManualSyllabus}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>สร้างตาราง Course Schedule ด้วยตนเอง</span>
                  </button>
                </div>
              )}

              {project.syllabusData && (
                <div
                  id="stage2-syllabus-viewer"
                  className={
                    manualEditStage === 2
                      ? 'rounded-xl ring-2 ring-teal-400/70 transition-shadow'
                      : undefined
                  }
                >
                  <SyllabusViewer
                    data={project.syllabusData}
                    fileName={project.syllabusFileName || 'Course Schedule'}
                    tqfWeeklyPlan={project.tqfData?.teachingAndAssessmentPlan.weeklyPlan}
                    tqfClos={project.tqfData?.aimsAndObjectives.clos}
                    onUpdateData={(updated) =>
                      setProject((prev) => ({
                        ...prev,
                        updatedAt: new Date().toISOString(),
                        syllabusData: updated,
                      }))
                    }
                    onGenerateObeLos={() => void handleGenerateSyllabusObeLos()}
                    isGeneratingObeLos={sylGeneratingObeLo}
                    obeLoStageMessage={sylObeLoMsg}
                    obeLoError={sylObeLoError}
                    obeLoNotice={sylObeLoNotice}
                    onGenerateAssessments={() => void handleGenerateSyllabusAssessments()}
                    isGeneratingAssessments={sylGeneratingAssessments}
                    assessmentStageMessage={sylAssessmentMsg}
                    assessmentError={sylAssessmentError}
                    assessmentNotice={sylAssessmentNotice}
                    onGenerateSubtopicAnalysis={(weekIdx) =>
                      void handleGenerateSyllabusSubtopicCloLoSlo(weekIdx)
                    }
                    isGeneratingSubtopicAnalysis={sylGeneratingSubtopics}
                    analyzingWeekIndex={sylAnalyzingWeekIdx}
                    subtopicAnalysisStageMessage={sylSubtopicMsg}
                    subtopicAnalysisError={sylSubtopicError}
                    subtopicAnalysisNotice={sylSubtopicNotice}
                  />
                </div>
              )}
            </div>
          )}

          {/* ================= STAGE 3: CLO / LO / SLO & MAPPING ================= */}
          {activeStage === 3 && (
            <Stage3MappingView
              data={project.stage3Mapping}
              isGenerating={generatingStage === 3}
              stageMessage={genStageMsg}
              error={genError}
              isManualEditing={manualEditStage === 3}
              onGenerate={() => void handleGenerateStage3()}
              onChange={(updated) =>
                setProject((prev) => ({
                  ...prev,
                  updatedAt: new Date().toISOString(),
                  stage3Mapping: updated,
                  globalStatuses:
                    prev.globalStatuses[3] === 'pending'
                      ? { ...prev.globalStatuses, 3: 'in_review' }
                      : prev.globalStatuses,
                }))
              }
            />
          )}

          {/* ================= STAGE 4: MASTER COURSE CONTENT OUTLINE ================= */}
          {activeStage === 4 && (
            <Stage4CourseOutlineView
              data={project.stage4Outline}
              isGenerating={generatingStage === 4}
              stageMessage={genStageMsg}
              error={genError}
              isManualEditing={manualEditStage === 4}
              onGenerate={() => void handleGenerateStage4()}
              onChange={(updated) =>
                setProject((prev) => ({
                  ...prev,
                  updatedAt: new Date().toISOString(),
                  stage4Outline: updated,
                  globalStatuses:
                    prev.globalStatuses[4] === 'pending'
                      ? { ...prev.globalStatuses, 4: 'in_review' }
                      : prev.globalStatuses,
                }))
              }
            />
          )}

          {/* ================= STAGE 5: WEEKLY TEXTBOOK (20+ PAGES A4) ================= */}
          {activeStage === 5 && project.tqfData && project.syllabusData && (
            <div className="space-y-4">
              <TextbookStudio
                key={`stage5-textbook-${textbookMountKey}`}
                tqf={project.tqfData}
                syllabus={project.syllabusData}
                tqfFileName={project.tqfFileName || 'เอกสาร มคอ.3'}
                syllabusFileName={project.syllabusFileName || 'Course Schedule'}
                stage3Mapping={project.stage3Mapping}
                stage4Outline={project.stage4Outline}
                sharedDriveRootFolderInput={project.driveSettings.rootFolderInput}
                sharedDriveRootFolderId={project.driveSettings.rootFolderId}
                sharedCourseFolderName={courseCode ? `${courseCode}` : 'รายวิชาทั่วไป'}
                stage5DriveRecords={project.driveRecords.filter(
                  (r) => r.stageNumber === 5 && r.fileFormat === 'gdoc'
                )}
                onDriveDocDeleted={(fileId) => {
                  setProject((prev) => ({
                    ...prev,
                    updatedAt: new Date().toISOString(),
                    driveRecords: prev.driveRecords.filter((r) => r.fileId !== fileId),
                  }));
                }}
                onDriveDocUploaded={(uploaded) => {
                  const newRecord: DriveSavedRecord = {
                    id: `drv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                    fileId: uploaded.fileId,
                    name: uploaded.name,
                    webViewLink: uploaded.webViewLink,
                    folderPath: uploaded.folderPath,
                    stageNumber: 5,
                    weekNumber: uploaded.mode === 'all' ? undefined : selectedWeek,
                    fileFormat: 'gdoc',
                    savedAt: uploaded.savedAt,
                  };
                  setProject((prev) => ({
                    ...prev,
                    updatedAt: new Date().toISOString(),
                    driveRecords: [newRecord, ...prev.driveRecords],
                  }));
                  setStageStatus(5, 'saved_to_drive', selectedWeek);
                }}
                approvedWeeksCount={
                  Object.values(project.weeklyData).filter(
                    (b) => b.stage5Textbook && isStagePassed(b.statuses[5])
                  ).length
                }
                onApproveAllGeneratedWeeks={() => {
                  setProject((prev) => {
                    const updatedAt = new Date().toISOString();
                    const nextWeeklyData: Record<number, WeeklyStageBundle> = {
                      ...prev.weeklyData,
                    };
                    Object.entries(nextWeeklyData).forEach(([k, bundle]) => {
                      if (!bundle.stage5Textbook) return;
                      const wkNum = Number(k);
                      const prevStatus = bundle.statuses[5];
                      nextWeeklyData[wkNum] = {
                        ...bundle,
                        statuses: {
                          ...bundle.statuses,
                          5: prevStatus === 'saved_to_drive' ? 'saved_to_drive' : 'approved',
                        },
                      };
                    });
                    return { ...prev, updatedAt, weeklyData: nextWeeklyData };
                  });
                }}
                generatedTextbook={
                  currentWeekBundle.stage5Textbook ||
                  Object.values(project.weeklyData).find((b) => b.stage5Textbook)?.stage5Textbook ||
                  null
                }
                externalSelectedWeekIndex={selectedWeek - 1}
                onSelectedWeekIndexChange={(weekIdx) => {
                  const nextWeek = weekIdx + 1;
                  if (nextWeek >= 1 && nextWeek !== selectedWeek) {
                    setProject((prev) => ({ ...prev, selectedWeek: nextWeek }));
                  }
                }}
                onGenerateSuccess={(data) => {
                  setProject((prev) => {
                    const updatedAt = new Date().toISOString();
                    const nextWeeklyData: Record<number, WeeklyStageBundle> = {
                      ...prev.weeklyData,
                    };

                    const weekRecordsMap = data.weekRecords;
                    if (weekRecordsMap && Object.keys(weekRecordsMap).length > 0) {
                      Object.entries(weekRecordsMap).forEach(([k, wkRec]) => {
                        const wIdx = Number(k);
                        if (Number.isNaN(wIdx) || wIdx < 0) return;
                        const subEntries = Object.values(wkRec.subtopicRecords || {});
                        const hasGenerated = subEntries.some(
                          (sr) => (sr.sections && sr.sections.length > 0) || Boolean(sr.blueprint)
                        );
                        if (!hasGenerated) return;

                        const weekNum = wIdx + 1;
                        const existing =
                          nextWeeklyData[weekNum] ?? createEmptyWeeklyBundle(weekNum);
                        const primarySub =
                          subEntries.find((sr) => sr.sections && sr.sections.length > 0) ||
                          subEntries[0];
                        const mergedSections = subEntries.flatMap((sr) => sr.sections || []);
                        const prevStatus = existing.statuses[5];

                        nextWeeklyData[weekNum] = {
                          ...existing,
                          stage5Textbook: {
                            ...data,
                            title:
                              primarySub?.blueprint?.title ||
                              wkRec.mainTopic ||
                              `เอกสารประกอบการสอน ${wkRec.weekLabel}`,
                            weekLabel: wkRec.weekLabel || `สัปดาห์ที่ ${weekNum}`,
                            selectedWeekIndex: wIdx,
                            config: primarySub?.config ?? data.config,
                            blueprint: primarySub?.blueprint ?? data.blueprint,
                            sections:
                              mergedSections.length > 0 ? mergedSections : data.sections,
                            subtopicRecords: wkRec.subtopicRecords || {},
                            weekRecords: weekRecordsMap,
                          },
                          statuses: {
                            ...existing.statuses,
                            5:
                              prevStatus === 'approved' || prevStatus === 'saved_to_drive'
                                ? prevStatus
                                : 'in_review',
                          },
                        };
                      });
                    } else {
                      const existing =
                        nextWeeklyData[selectedWeek] ?? createEmptyWeeklyBundle(selectedWeek);
                      nextWeeklyData[selectedWeek] = {
                        ...existing,
                        stage5Textbook: data,
                        statuses: {
                          ...existing.statuses,
                          5:
                            existing.statuses[5] === 'approved' ||
                            existing.statuses[5] === 'saved_to_drive'
                              ? existing.statuses[5]
                              : 'in_review',
                        },
                      };
                    }

                    return {
                      ...prev,
                      updatedAt,
                      weeklyData: nextWeeklyData,
                    };
                  });
                }}
                onRestoreFullProject={(parsed) => restoreLegacyProject(parsed)}
                parseApiJson={parseApiJson}
              />
            </div>
          )}

          {/* ================= STAGE 6: SLIDES 16:9 (90 MIN) ================= */}
          {activeStage === 6 && (
            <Stage6SlidesView
              weekNumber={selectedWeek}
              weekTopic={getWeekTopic(selectedWeek)}
              courseLabel={courseLabel}
              hasLinkedCourseDocs={Boolean(project.tqfData)}
              projectWeekOptions={Array.from({ length: 15 }, (_, i): Stage6ParsedWeekOption => {
                const wk = i + 1;
                const sylRow = project.syllabusData?.weeklySchedule?.[i];
                const tqfRow = project.tqfData?.teachingAndAssessmentPlan?.weeklyPlan?.[i];
                const mapRow = project.stage3Mapping?.mappings?.find((m) => m.weekNumber === wk);
                const rawTopics: string =
                  sylRow?.topics || tqfRow?.topic || mapRow?.topic || '';
                const topicLines = rawTopics
                  .split(/\n|;|•|·/)
                  .map((s: string) => s.trim())
                  .filter(Boolean);
                return {
                  weekNumber: wk,
                  weekLabel: `สัปดาห์ที่ ${wk}`,
                  mainTopic: topicLines[0] || getWeekTopic(wk),
                  subtopics: topicLines.slice(1, 6),
                };
              })}
              data={currentWeekBundle.stage6Slides}
              targetSlideCount={targetSlideCount}
              onChangeTargetSlideCount={setTargetSlideCount}
              onSelectWeek={(wk) =>
                setProject((prev) => ({
                  ...prev,
                  selectedWeek: wk,
                }))
              }
              isGenerating={generatingStage === 6}
              stageMessage={genStageMsg}
              error={genError}
              isManualEditing={manualEditStage === 6}
              onGenerate={(req) => void handleGenerateStage6(req)}
              onGenerateOutline={handleGenerateStage6Outline}
              onChange={(updated) =>
                updateWeeklyBundle(selectedWeek, (b) => ({ ...b, stage6Slides: updated }))
              }
              onDownloadPptx={async (onProgress) => {
                if (!currentWeekBundle.stage6Slides) return;
                await downloadSlidesPptx(
                  currentWeekBundle.stage6Slides,
                  courseCode,
                  courseTitle,
                  onProgress
                );
              }}
              driveAccount={driveAccount}
              driveHasToken={driveHasToken}
              driveAuthLoading={driveAuthLoading}
              driveTargetFolderPath={`${courseCode || 'รายวิชาทั่วไป'} / ${getStageDriveSubfolderName(6)}`}
              stage6DriveRecords={project.driveRecords.filter(
                (r) => r.stageNumber === 6 && r.weekNumber === selectedWeek
              )}
              onDriveSignIn={handleDriveSignIn}
              onOpenDriveSettings={() => setDriveModalOpen(true)}
              onUploadToDrive={handleUploadStage6ToDrive}
              onDeleteDriveRecord={handleDeleteDriveRecord}
            />
          )}

          {/* ================= STAGE 7: LESSON PLAN (90 MIN) ================= */}
          {activeStage === 7 && (
            <Stage7LessonPlanView
              weekNumber={selectedWeek}
              weekTopic={getWeekTopic(selectedWeek)}
              data={currentWeekBundle.stage7LessonPlan}
              isGenerating={generatingStage === 7}
              stageMessage={genStageMsg}
              error={genError}
              isManualEditing={manualEditStage === 7}
              onGenerate={() => void handleGenerateStage7()}
              onChange={(updated) =>
                updateWeeklyBundle(selectedWeek, (b) => ({ ...b, stage7LessonPlan: updated }))
              }
            />
          )}

          {/* ================= STAGE 8: PRE-TEST & POST-TEST ================= */}
          {activeStage === 8 && (
            <Stage8AssessmentView
              weekNumber={selectedWeek}
              weekTopic={getWeekTopic(selectedWeek)}
              data={currentWeekBundle.stage8Assessment}
              isGenerating={generatingStage === 8}
              stageMessage={genStageMsg}
              error={genError}
              isManualEditing={manualEditStage === 8}
              onGenerate={(cfg) => void handleGenerateStage8(cfg)}
              onChange={(updated) =>
                updateWeeklyBundle(selectedWeek, (b) => ({ ...b, stage8Assessment: updated }))
              }
            />
          )}

          {/* ================= STAGE 9: ACTIVE LEARNING ACTIVITY & RUBRIC ================= */}
          {activeStage === 9 && (
            <Stage9ActivityView
              weekNumber={selectedWeek}
              weekTopic={getWeekTopic(selectedWeek)}
              data={currentWeekBundle.stage9Activity}
              isGenerating={generatingStage === 9}
              stageMessage={genStageMsg}
              error={genError}
              isManualEditing={manualEditStage === 9}
              onGenerate={() => void handleGenerateStage9()}
              onChange={(updated) =>
                updateWeeklyBundle(selectedWeek, (b) => ({
                  ...b,
                  stage9Activity: updated,
                  statuses: {
                    ...b.statuses,
                    9: b.statuses[9] === 'pending' ? 'in_review' : b.statuses[9],
                  },
                }))
              }
            />
          )}

          {/* ================= STAGE 10: VIDEO PACKAGE & SUMMARY DASHBOARD ================= */}
          {activeStage === 10 && (
            <Stage10VideoView
              weekNumber={selectedWeek}
              weekTopic={getWeekTopic(selectedWeek)}
              data={currentWeekBundle.stage10Video}
              stage10Status={getStageStatus(10, selectedWeek)}
              isGenerating={generatingStage === 10}
              stageMessage={genStageMsg}
              error={genError}
              isManualEditing={manualEditStage === 10}
              onGenerate={() => void handleGenerateStage10()}
              onChange={(updated) =>
                updateWeeklyBundle(selectedWeek, (b) => ({
                  ...b,
                  stage10Video: updated,
                  statuses: {
                    ...b.statuses,
                    10: b.statuses[10] === 'pending' ? 'in_review' : b.statuses[10],
                  },
                }))
              }
              summaryDeliverables={summaryDeliverables}
              onJumpToStage={handleGoToStage}
            />
          )}

          {/* ================= UNIVERSAL HUMAN-IN-THE-LOOP APPROVAL GATE ================= */}
          <ApprovalGate
            stageNumber={activeStage}
            stageTitle={activeStageMeta.shortTitle}
            status={activeStageStatus}
            hasContent={Boolean(getStageCurrentData(activeStage))}
            hasDriveSave={activeStageMeta.hasDriveSave}
            targetFolderPath={activeStageTargetFolder}
            targetFolderUrl={activeDriveRootFolderUrl}
            driveAccountEmail={driveAccount?.email || null}
            driveHasToken={driveHasToken}
            driveAuthLoading={driveAuthLoading}
            onDriveSignIn={() => handleDriveSignIn(false)}
            isManualEditing={manualEditStage === activeStage}
            onToggleManualEdit={() =>
              setManualEditStage((prev) => (prev === activeStage ? null : activeStage))
            }
            manualEditHint={
              activeStage === 1
                ? 'คุณสามารถกดปุ่ม "แก้ไข" บนแต่ละหมวดและแต่ละสัปดาห์ในตาราง มคอ.3 ด้านบนได้โดยตรง เมื่อเสร็จแล้วกด "ผ่าน (Approve)"'
                : activeStage === 2
                  ? 'คุณสามารถกดปุ่ม "เพิ่ม", "แก้ไข" และ "ลบ" ในทุกส่วนของตาราง Course Schedule ด้านบนได้โดยตรง (แผนการเรียนรายสัปดาห์ ความสัมพันธ์ สัดส่วนคะแนน นโยบาย และแหล่งเรียนรู้) เมื่อเสร็จแล้วกด "ผ่าน (Approve)"'
                  : activeStage === 3
                    ? 'เปิดโหมดแก้ไขพร้อมกันทุกช่องแล้ว (และสามารถกดปุ่ม เพิ่ม / แก้ไข / ลบ บนทุกตาราง KSEC, Mapping, CLO, LO, SLO และ Gap Analysis ได้ตลอดเวลา)'
                    : activeStage === 4
                      ? 'เปิดโหมดแก้ไขพร้อมกันทุกช่องแล้ว (และสามารถกดปุ่ม เพิ่ม / แก้ไข / ลบ ภาพรวม กลยุทธ์ Gen X/Y/Z โมดูลรายสัปดาห์ และบรรณานุกรมได้ตลอดเวลา)'
                      : activeStage === 5
                        ? 'คุณสามารถแก้ไขเนื้อหาแต่ละบทในเครื่องมือสร้างเอกสารประกอบการสอนด้านบนได้โดยตรง เมื่อตรวจทานครบแล้วกด "ผ่าน (Approve)"'
                        : activeStage === 9
                          ? 'เปิดโหมดแก้ไขพร้อมกันทุกช่องแล้ว (และสามารถกดปุ่ม เพิ่ม / แก้ไข / ลบ ข้อมูลกิจกรรม ขั้นตอน ใบงาน และเกณฑ์รูบริกได้ตลอดเวลา)'
                          : activeStage === 10
                            ? 'เปิดโหมดแก้ไขพร้อมกันทุกช่องแล้ว (และสามารถกดปุ่ม เพิ่ม / แก้ไข / ลบ คลิป บทพูด ซีน Storyboard และหมายเหตุหลังการถ่ายทำได้ตลอดเวลา)'
                            : 'เปิดโหมดแก้ไขด้วยตนเองแล้ว สามารถพิมพ์แก้ไข เพิ่ม หรือลบรายการในตาราง/กล่องข้อความด้านบนได้ทันที'
            }
            onApprove={() => {
              setManualEditStage(null);
              setStageStatus(activeStage, 'approved', selectedWeek);
            }}
            onReopenForReview={() => {
              setStageStatus(activeStage, 'in_review', selectedWeek);
            }}
            onAiRevise={(feedback) => handleReviseStageWithAI(activeStage, feedback)}
            isRevising={revisingStage === activeStage}
            reviseStageMessage={reviseStageMsg}
            reviseError={reviseError}
            onSaveToDrive={
              activeStageMeta.hasDriveSave
                ? () => handleSaveStageToDrive(activeStage)
                : undefined
            }
            isSavingDrive={savingDriveStage === activeStage}
            driveError={driveUploadError}
            driveRecords={activeStageDriveRecords}
            onDeleteDriveRecord={handleDeleteDriveRecord}
            onOpenDriveSettings={() => setDriveModalOpen(true)}
            onExportWord={
              stageExportPayload
                ? () => downloadWordFile(stageExportPayload.html, `${stageExportPayload.fileBaseName}.doc`)
                : undefined
            }
            onExportPptx={
              activeStage === 6 && currentWeekBundle.stage6Slides
                ? () => downloadSlidesPptx(currentWeekBundle.stage6Slides!, courseCode, courseTitle)
                : undefined
            }
            onExportMarkdown={
              stageExportPayload && activeStage !== 5 && activeStage !== 9 && activeStage !== 10
                ? () =>
                    downloadStageMarkdown(
                      stageExportPayload.markdown,
                      `${stageExportPayload.fileBaseName}.md`
                    )
                : undefined
            }
            hidePrintPdf={activeStage === 5 || activeStage === 9 || activeStage === 10}
            nextStageLabel={nextStageMeta ? `ขั้นตอนที่ ${nextStageMeta.stage}: ${nextStageMeta.shortTitle}` : undefined}
            onGoToNextStage={
              nextStageMeta ? () => handleGoToStage(nextStageMeta.stage) : undefined
            }
          />
        </main>
      </div>

      {/* Original Document Preview Drawer */}
      <OriginalPreviewDrawer
        isOpen={previewTarget !== null}
        label={previewTarget === 'tqf' ? 'ต้นฉบับ มคอ.3' : 'ต้นฉบับ Course Schedule'}
        fileMeta={previewTarget === 'tqf' ? tqfMeta : sylMeta}
        rawFile={previewTarget === 'tqf' ? tqfFile : sylFile}
        onClose={() => setPreviewTarget(null)}
      />

      {/* Google Drive Settings & Read/Write Explorer Modal */}
      <DriveSettingsModal
        isOpen={driveModalOpen}
        onClose={() => setDriveModalOpen(false)}
        settings={project.driveSettings}
        onSaveSettings={(nextSettings) =>
          setProject((prev) => ({
            ...prev,
            updatedAt: new Date().toISOString(),
            driveSettings: nextSettings,
          }))
        }
        account={driveAccount}
        hasAccessToken={driveHasToken}
        isAuthenticating={driveAuthLoading}
        authError={driveAuthError}
        onSignIn={handleDriveSignIn}
        onSignOut={handleDriveSignOut}
        onTokenExpired={() => setDriveHasToken(false)}
        onImportDriveFileAsTqf={(file) => {
          handleGoToStage(1);
          void handleSelectTqfFile(file);
        }}
        onImportDriveFileAsSyllabus={(file) => {
          handleGoToStage(2);
          void handleSelectSyllabusFile(file);
        }}
      />

      {/* Reset Confirmation Modal (never window.confirm) */}
      {confirmResetOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-slate-900">
                  ยืนยันการล้างข้อมูลโปรเจกต์ทั้งหมด?
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  ข้อมูลทั้ง 10 ขั้นตอนและข้อมูลรายสัปดาห์ที่บันทึกไว้ในเบราว์เซอร์จะถูกลบออกทั้งหมด
                  (ไฟล์ที่บันทึกบน Google Drive แล้วจะไม่ถูกลบ) แนะนำให้กด &ldquo;บันทึกงาน (.json)&rdquo;
                  สำรองไว้ก่อนหากต้องการเก็บข้อมูล
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleConfirmResetProject}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                ล้างข้อมูลและเริ่มใหม่
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
