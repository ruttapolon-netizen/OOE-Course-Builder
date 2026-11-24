import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  CloudUpload,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  FolderOpen,
  Image as ImageIcon,
  LayoutTemplate,
  Loader2,
  Mic,
  Palette,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Type as TypeIcon,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  SLIDE_THEME_PRESETS,
  type Cc0ImageCandidate,
  type DriveSavedRecord,
  type SlideDesignConfig,
  type SlideFontFamily,
  type SlideItem,
  type SlideLayoutType,
  type SlidePhaseType,
  type SlideThemeConfig,
  type SlideThemePresetId,
  type Stage6ParsedWeekOption,
  type Stage6SlidesData,
} from '../types/studio';
import type { GoogleAccountProfile } from '../utils/googleDriveDocs';

export interface Stage6GenerateRequest {
  weekNumber: number;
  designConfig: SlideDesignConfig;
  customWeekTitle?: string;
  customSubtopics?: string[];
  customSourceText?: string;
}

export interface Stage6DriveUploadRequest {
  mode: 'pptx' | 'gslides';
  customFileName?: string;
  localFile?: File;
  onProgress?: (percent: number, statusText: string) => void;
}

interface Stage6SlidesViewProps {
  weekNumber: number;
  weekTopic: string;
  courseLabel: string;
  hasLinkedCourseDocs: boolean;
  projectWeekOptions: Stage6ParsedWeekOption[];
  data: Stage6SlidesData | null;
  targetSlideCount: number;
  onChangeTargetSlideCount: (count: number) => void;
  onSelectWeek: (weekNumber: number) => void;
  isGenerating: boolean;
  stageMessage: string;
  error: string | null;
  isManualEditing: boolean;
  onGenerate: (req: Stage6GenerateRequest) => void;
  onChange: (updated: Stage6SlidesData) => void;
  onDownloadPptx: (
    onProgress?: (percent: number, statusText: string) => void
  ) => Promise<void>;
  driveAccount: GoogleAccountProfile | null;
  driveHasToken: boolean;
  driveAuthLoading: boolean;
  driveTargetFolderPath: string;
  stage6DriveRecords: DriveSavedRecord[];
  onDriveSignIn: (forceConsent?: boolean) => Promise<void>;
  onOpenDriveSettings: () => void;
  onUploadToDrive: (req: Stage6DriveUploadRequest) => Promise<void>;
  onDeleteDriveRecord: (record: DriveSavedRecord, deleteRemoteFile: boolean) => Promise<void>;
}

const AUDIENCE_PRESETS = [
  'Gen Z ปริญญาตรี ปี 1',
  'นักศึกษามหาวิทยาลัย',
  'วัยทำงาน',
  'ผู้บริหาร',
];

const BLOOM_TAXONOMY_OPTIONS = [
  { id: 'Remember (จำ)', short: 'Remember', th: 'จำ' },
  { id: 'Understand (เข้าใจ)', short: 'Understand', th: 'เข้าใจ' },
  { id: 'Apply (ประยุกต์ใช้)', short: 'Apply', th: 'ประยุกต์ใช้' },
  { id: 'Analyze (วิเคราะห์)', short: 'Analyze', th: 'วิเคราะห์' },
  { id: 'Evaluate (ประเมินค่า)', short: 'Evaluate', th: 'ประเมินค่า' },
  { id: 'Create (สร้างสรรค์)', short: 'Create', th: 'สร้างสรรค์' },
];

const DEFAULT_SLIDE_BLOOM_LEVELS = [
  'Understand (เข้าใจ)',
  'Apply (ประยุกต์ใช้)',
  'Analyze (วิเคราะห์)',
];

const SLIDE_LANGUAGE_STYLE_PRESETS = [
  'ภาษาไทยร่วมสมัย กระชับ เข้าใจง่าย เหมาะกับกลุ่มเป้าหมาย',
  'ภาษาไทยเชิงวิชาการ เป็นระบบ พร้อมศัพท์เทคนิคภาษาอังกฤษกำกับ',
  'ภาษาไทยเชิงปฏิบัติการ ตรงประเด็น เหมาะกับวัยทำงาน/ผู้บริหาร',
  'สองภาษา (ไทย–อังกฤษ) เน้นคำศัพท์สากลในสายอาชีพ',
];

const LAYOUT_OPTIONS: Array<{ id: SlideLayoutType; label: string }> = [
  { id: 'title', label: 'หน้าปก (Title)' },
  { id: 'two-column', label: '2 คอลัมน์ (40/60)' },
  { id: 'split-screen', label: 'Split-Screen' },
  { id: 'big-stat', label: 'Big Stat / Quote' },
  { id: 'comparison-table', label: 'ตารางเปรียบเทียบ' },
];

const PHASE_OPTIONS: SlidePhaseType[] = [
  'Intro & Hook',
  'Core Content',
  'Case Study & Workshop',
  'Wrap-up & Q&A',
];

const FONT_OPTIONS: Array<{ id: SlideFontFamily; label: string; cssFamily: string }> = [
  { id: 'Kanit', label: 'Kanit (ทันสมัย อ่านง่าย)', cssFamily: "'Kanit', sans-serif" },
  { id: 'Prompt', label: 'Prompt (โปร่ง สบายตา)', cssFamily: "'Prompt', sans-serif" },
  {
    id: 'TH Sarabun New',
    label: 'TH Sarabun New (วิชาการมาตรฐาน)',
    cssFamily: "'Sarabun', 'IBM Plex Sans Thai', sans-serif",
  },
];

function getCssFontFamily(font: SlideFontFamily): string {
  return (
    FONT_OPTIONS.find((f) => f.id === font)?.cssFamily ||
    "'Kanit', 'IBM Plex Sans Thai', sans-serif"
  );
}

function getDefaultDesignConfig(slideCount: number): SlideDesignConfig {
  const preset = SLIDE_THEME_PRESETS['modern-academic'];
  return {
    audience: 'Gen Z ปริญญาตรี ปี 1',
    languageStyle: SLIDE_LANGUAGE_STYLE_PRESETS[0],
    bloomLevels: [...DEFAULT_SLIDE_BLOOM_LEVELS],
    durationMinutes: 90,
    targetSlideCount: Math.min(60, Math.max(5, slideCount || 26)),
    theme: {
      presetId: 'modern-academic',
      primaryHex: preset.primaryHex,
      accentHex: preset.accentHex,
      bgHex: preset.bgHex,
      surfaceHex: preset.surfaceHex,
      textHex: preset.textHex,
      fontFamily: 'Kanit',
    },
  };
}

function estimateGenerationProgress(stageMessage: string): {
  percent: number;
  stepIndex: number;
} {
  const msg = stageMessage || '';
  if (msg.includes('CC0') || msg.includes('รูปภาพ')) {
    const match = msg.match(/\((\d+)\/(\d+)/);
    if (match) {
      const done = Number(match[1]) || 0;
      const total = Math.max(1, Number(match[2]) || 1);
      return { percent: Math.min(95, 60 + Math.round((done / total) * 35)), stepIndex: 2 };
    }
    return { percent: 68, stepIndex: 2 };
  }
  if (msg.includes('ร่างเนื้อหา') || msg.includes('ออกแบบสไลด์') || msg.includes('โมเดล')) {
    return { percent: 38, stepIndex: 1 };
  }
  return { percent: 18, stepIndex: 0 };
}

export function Stage6SlidesView({
  weekNumber,
  weekTopic,
  courseLabel,
  hasLinkedCourseDocs,
  projectWeekOptions,
  data,
  targetSlideCount,
  onChangeTargetSlideCount,
  onSelectWeek,
  isGenerating,
  stageMessage,
  error,
  onGenerate,
  onChange,
  onDownloadPptx,
  driveAccount,
  driveHasToken,
  driveAuthLoading,
  driveTargetFolderPath,
  stage6DriveRecords,
  onDriveSignIn,
  onOpenDriveSettings,
  onUploadToDrive,
  onDeleteDriveRecord,
}: Stage6SlidesViewProps) {
  // Design Configuration State
  const [designConfig, setDesignConfig] = useState<SlideDesignConfig>(() =>
    data?.designConfig
      ? {
          ...data.designConfig,
          languageStyle: data.designConfig.languageStyle || SLIDE_LANGUAGE_STYLE_PRESETS[0],
          bloomLevels:
            Array.isArray(data.designConfig.bloomLevels) && data.designConfig.bloomLevels.length > 0
              ? [...data.designConfig.bloomLevels]
              : [...DEFAULT_SLIDE_BLOOM_LEVELS],
          theme: { ...data.designConfig.theme },
        }
      : getDefaultDesignConfig(targetSlideCount || 26)
  );

  // Custom Input Panel State (Upload PDF/DOCX/TXT or Paste Text inside Stage 6)
  const [sourcePanelOpen, setSourcePanelOpen] = useState(!hasLinkedCourseDocs);
  const [inputMode, setInputMode] = useState<'upload' | 'paste'>('upload');
  const [customFile, setCustomFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [isParsingSource, setIsParsingSource] = useState(false);
  const [parseStageMsg, setParseStageMsg] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [customParsedDoc, setCustomParsedDoc] = useState<{
    courseTitle: string;
    extractedSummary: string;
    weeks: Stage6ParsedWeekOption[];
  } | null>(null);

  // Active Slide & Editor State
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);

  // CC0 Image Search Picker State
  const [cc0PickerOpen, setCc0PickerOpen] = useState(false);
  const [cc0Query, setCc0Query] = useState('');
  const [cc0Results, setCc0Results] = useState<Cc0ImageCandidate[]>([]);
  const [cc0Loading, setCc0Loading] = useState(false);
  const [cc0Error, setCc0Error] = useState<string | null>(null);

  // PPTX Export Progress State
  const [exportingPptx, setExportingPptx] = useState(false);
  const [exportPercent, setExportPercent] = useState(0);
  const [exportStatusText, setExportStatusText] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);

  // Google Drive Upload Panel State (Stage 6 Only)
  const [driveUploadMode, setDriveUploadMode] = useState<'pptx' | 'gslides'>('pptx');
  const [driveCustomFileName, setDriveCustomFileName] = useState('');
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [driveUploadPercent, setDriveUploadPercent] = useState(0);
  const [driveUploadStatus, setDriveUploadStatus] = useState('');
  const [driveUploadError, setDriveUploadError] = useState<string | null>(null);
  const [driveUploadSuccessMsg, setDriveUploadSuccessMsg] = useState<string | null>(null);
  const [pendingDeleteRecord, setPendingDeleteRecord] = useState<DriveSavedRecord | null>(null);
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null);

  const localImageInputRef = useRef<HTMLInputElement | null>(null);
  const docFileInputRef = useRef<HTMLInputElement | null>(null);
  const localPptxDriveInputRef = useRef<HTMLInputElement | null>(null);
  const driveSectionRef = useRef<HTMLDivElement | null>(null);

  // Sync designConfig when switching weeks with saved deck
  useEffect(() => {
    if (data?.designConfig) {
      setDesignConfig({
        ...data.designConfig,
        languageStyle: data.designConfig.languageStyle || SLIDE_LANGUAGE_STYLE_PRESETS[0],
        bloomLevels:
          Array.isArray(data.designConfig.bloomLevels) && data.designConfig.bloomLevels.length > 0
            ? [...data.designConfig.bloomLevels]
            : [...DEFAULT_SLIDE_BLOOM_LEVELS],
        theme: { ...data.designConfig.theme },
      });
    }
    setActiveSlideIndex(0);
    setCc0PickerOpen(false);
    setDriveUploadSuccessMsg(null);
    setDriveUploadError(null);
  }, [data?.generatedAt, weekNumber]);

  const toggleBloomLevel = (levelId: string) => {
    setDesignConfig((prev) => {
      const current =
        Array.isArray(prev.bloomLevels) && prev.bloomLevels.length > 0
          ? prev.bloomLevels
          : [...DEFAULT_SLIDE_BLOOM_LEVELS];
      const exists = current.includes(levelId);
      if (exists && current.length <= 1) {
        return prev; // Keep at least 1 Bloom level selected
      }
      const next = exists ? current.filter((item) => item !== levelId) : [...current, levelId];
      // Preserve canonical Bloom's Taxonomy order
      const ordered = BLOOM_TAXONOMY_OPTIONS.map((o) => o.id).filter((id) => next.includes(id));
      return { ...prev, bloomLevels: ordered };
    });
  };

  const availableWeeks = useMemo<Stage6ParsedWeekOption[]>(() => {
    if (customParsedDoc && customParsedDoc.weeks.length > 0) {
      return customParsedDoc.weeks;
    }
    if (projectWeekOptions.length > 0) {
      return projectWeekOptions;
    }
    return Array.from({ length: 15 }, (_, i) => ({
      weekNumber: i + 1,
      weekLabel: `สัปดาห์ที่ ${i + 1}`,
      mainTopic: i + 1 === weekNumber ? weekTopic : `หัวข้อการสอนสัปดาห์ที่ ${i + 1}`,
      subtopics: [],
    }));
  }, [customParsedDoc, projectWeekOptions, weekNumber, weekTopic]);

  const selectedWeekOption = useMemo(() => {
    return (
      availableWeeks.find((w) => w.weekNumber === weekNumber) ||
      availableWeeks[0] || {
        weekNumber,
        weekLabel: `สัปดาห์ที่ ${weekNumber}`,
        mainTopic: weekTopic,
        subtopics: [],
      }
    );
  }, [availableWeeks, weekNumber, weekTopic]);

  // Apply live theme changes into existing Stage6SlidesData so Preview & PPTX stay 100% synced
  const updateTheme = (updater: (prev: SlideThemeConfig) => SlideThemeConfig) => {
    setDesignConfig((prev) => {
      const nextTheme = updater(prev.theme);
      const nextConfig: SlideDesignConfig = { ...prev, theme: nextTheme };
      if (data) {
        onChange({
          ...data,
          designConfig: nextConfig,
          themeNote: `${nextTheme.presetId} · ฟอนต์ ${nextTheme.fontFamily} · 16:9 Widescreen`,
        });
      }
      return nextConfig;
    });
  };

  const applyPreset = (presetId: SlideThemePresetId) => {
    if (presetId === 'custom') {
      updateTheme((t) => ({ ...t, presetId: 'custom' }));
      return;
    }
    const preset = SLIDE_THEME_PRESETS[presetId];
    updateTheme((t) => ({
      ...t,
      presetId,
      primaryHex: preset.primaryHex,
      accentHex: preset.accentHex,
      bgHex: preset.bgHex,
      surfaceHex: preset.surfaceHex,
      textHex: preset.textHex,
    }));
  };

  // Parse Uploaded / Pasted มคอ.3 / Course Syllabus inside Stage 6
  const handleParseCustomSource = async () => {
    if (inputMode === 'upload' && !customFile) {
      setParseError('กรุณาเลือกไฟล์ มคอ.3 หรือ Course Syllabus (PDF, DOCX, TXT)');
      return;
    }
    if (inputMode === 'paste' && !pastedText.trim()) {
      setParseError('กรุณาวางข้อความ มคอ.3 หรือ Course Syllabus');
      return;
    }

    setIsParsingSource(true);
    setParseError(null);
    setParseStageMsg('กำลังส่งเอกสารให้ Gemini วิเคราะห์โครงสร้างสัปดาห์ที่ 1–15...');

    try {
      const formData = new FormData();
      if (inputMode === 'upload' && customFile) {
        formData.append('file', customFile);
      } else {
        formData.append('pastedText', pastedText.trim());
      }

      const startRes = await fetch('/api/studio/stage6-parse-source', {
        method: 'POST',
        body: formData,
      });
      const startJson = (await startRes.json()) as {
        jobId?: string;
        stage?: string;
        error?: string;
      };
      if (!startRes.ok || !startJson.jobId) {
        throw new Error(startJson.error || 'ไม่สามารถเริ่มวิเคราะห์เอกสารได้');
      }

      if (startJson.stage) setParseStageMsg(startJson.stage);

      for (let attempt = 0; attempt < 180; attempt++) {
        await new Promise((r) => setTimeout(r, 1500));
        const pollRes = await fetch(`/api/jobs/${startJson.jobId}`);
        const pollJson = (await pollRes.json()) as {
          status?: string;
          stage?: string;
          error?: string;
          data?: {
            courseTitle: string;
            extractedSummary: string;
            weeks: Stage6ParsedWeekOption[];
          };
        };
        if (!pollRes.ok) {
          throw new Error(pollJson.error || 'ไม่สามารถตรวจสอบสถานะการวิเคราะห์เอกสารได้');
        }
        if (pollJson.stage) setParseStageMsg(pollJson.stage);
        if (pollJson.status === 'completed' && pollJson.data) {
          setCustomParsedDoc(pollJson.data);
          if (pollJson.data.weeks.length > 0) {
            onSelectWeek(pollJson.data.weeks[0].weekNumber);
          }
          setSourcePanelOpen(false);
          return;
        }
        if (pollJson.status === 'error') {
          throw new Error(pollJson.error || 'เกิดข้อผิดพลาดระหว่างวิเคราะห์เอกสาร');
        }
      }
      throw new Error('ใช้เวลาวิเคราะห์เอกสารนานเกินกำหนด กรุณาลองใหม่อีกครั้ง');
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'ไม่สามารถวิเคราะห์เอกสารได้');
    } finally {
      setIsParsingSource(false);
      setParseStageMsg('');
    }
  };

  // Trigger Stage 6 AI Slide Generation
  const handleTriggerGenerate = () => {
    const req: Stage6GenerateRequest = {
      weekNumber: selectedWeekOption.weekNumber,
      designConfig: {
        ...designConfig,
        targetSlideCount: Math.min(45, Math.max(12, designConfig.targetSlideCount || 26)),
      },
      customWeekTitle: selectedWeekOption.mainTopic,
      customSubtopics: selectedWeekOption.subtopics,
      customSourceText: customParsedDoc
        ? `${customParsedDoc.courseTitle}\n\n${customParsedDoc.extractedSummary}`
        : pastedText.trim() || undefined,
    };
    onGenerate(req);
  };

  // Slide editing helpers
  const slides = data?.slides || [];
  const safeActiveIdx = Math.min(Math.max(0, activeSlideIndex), Math.max(0, slides.length - 1));
  const activeSlide: SlideItem | null = slides[safeActiveIdx] || null;

  const updateSlideAt = (idx: number, patch: Partial<SlideItem>) => {
    if (!data) return;
    const nextSlides = data.slides.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onChange({ ...data, slides: nextSlides });
  };

  const addSlideAfterActive = () => {
    if (!data) return;
    const insertIdx = slides.length > 0 ? safeActiveIdx + 1 : 0;
    const newSlide: SlideItem = {
      id: `slide-${weekNumber}-${Date.now()}`,
      slideNumber: insertIdx + 1,
      phase: activeSlide?.phase || 'Core Content',
      sectionTag: activeSlide?.sectionTag || 'เนื้อหาเพิ่มเติม',
      layout: 'two-column',
      title: 'หัวข้อสไลด์ใหม่ (คลิกเพื่อแก้ไข)',
      bulletPoints: ['ประเด็นสำคัญที่ 1', 'ประเด็นสำคัญที่ 2', 'ประเด็นสำคัญที่ 3'],
      visualCue: 'ภาพประกอบ CC0 สัดส่วน 40% ข้อความ : 60% ภาพและพื้นที่ว่าง',
      imageKeywords: 'university classroom learning',
      imageCaption: 'ภาพประกอบบทเรียน',
      speakerNotes: 'บทพูดบรรยายสำหรับผู้สอน...',
      durationMinutes: 3,
      alignedSlo: activeSlide?.alignedSlo || `SLO สัปดาห์ที่ ${weekNumber}`,
    };
    const nextSlides = [
      ...data.slides.slice(0, insertIdx),
      newSlide,
      ...data.slides.slice(insertIdx),
    ].map((s, i) => ({ ...s, slideNumber: i + 1 }));
    onChange({ ...data, slides: nextSlides, targetSlideCount: nextSlides.length });
    setActiveSlideIndex(insertIdx);
  };

  const deleteSlideAt = (idx: number) => {
    if (!data || data.slides.length <= 1) return;
    const nextSlides = data.slides
      .filter((_, i) => i !== idx)
      .map((s, i) => ({ ...s, slideNumber: i + 1 }));
    onChange({ ...data, slides: nextSlides, targetSlideCount: nextSlides.length });
    setActiveSlideIndex(Math.max(0, Math.min(idx, nextSlides.length - 1)));
  };

  // CC0 Image Search
  const runCc0Search = async (queryText: string) => {
    const q = queryText.trim();
    if (!q) return;
    setCc0Loading(true);
    setCc0Error(null);
    try {
      const res = await fetch(
        `/api/studio/stage6-cc0-search?q=${encodeURIComponent(q)}&limit=12`
      );
      const json = (await res.json()) as { images?: Cc0ImageCandidate[]; error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'ไม่สามารถค้นหารูปภาพ CC0 ได้');
      }
      setCc0Results(json.images || []);
      if (!json.images || json.images.length === 0) {
        setCc0Error('ไม่พบรูปภาพ CC0 ที่ตรงกับคำค้น ลองใช้คำภาษาอังกฤษที่กว้างขึ้น เช่น "business meeting" หรือ "students laptop"');
      }
    } catch (err) {
      setCc0Error(err instanceof Error ? err.message : 'ไม่สามารถค้นหารูปภาพ CC0 ได้');
    } finally {
      setCc0Loading(false);
    }
  };

  const openCc0PickerForActive = () => {
    const initialQ = activeSlide?.imageKeywords || 'modern education technology';
    setCc0Query(initialQ);
    setCc0PickerOpen(true);
    void runCc0Search(initialQ);
  };

  const handleLocalImageUpload = (file: File | undefined) => {
    if (!file || !activeSlide) return;
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result.startsWith('data:image/')) {
        updateSlideAt(safeActiveIdx, {
          imageUrl: result,
          imageCredit: `อัปโหลดโดยผู้สอน (${file.name})`,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  // PPTX Direct Export with Real Progress Bar
  const handleDownloadPptxClick = async () => {
    if (!data || exportingPptx) return;
    setExportingPptx(true);
    setExportError(null);
    setExportPercent(5);
    setExportStatusText('กำลังเริ่มต้นสร้างไฟล์ PowerPoint (.pptx)...');
    try {
      await onDownloadPptx((pct, msg) => {
        setExportPercent(pct);
        setExportStatusText(msg);
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'ไม่สามารถส่งออกไฟล์ .pptx ได้');
    } finally {
      setTimeout(() => {
        setExportingPptx(false);
        setExportPercent(0);
        setExportStatusText('');
      }, 900);
    }
  };

  // Stage 6 Direct Google Drive Upload Handler
  const handleUploadDriveClick = async (opts?: {
    mode?: 'pptx' | 'gslides';
    localFile?: File;
  }) => {
    if (uploadingDrive) return;
    const mode = opts?.mode || driveUploadMode;
    if (!opts?.localFile && !data) return;

    setUploadingDrive(true);
    setDriveUploadError(null);
    setDriveUploadSuccessMsg(null);
    setDriveUploadPercent(6);
    setDriveUploadStatus(
      opts?.localFile
        ? `กำลังเตรียมอัปโหลดไฟล์ ${opts.localFile.name} เข้า Google Drive...`
        : mode === 'gslides'
          ? 'กำลังสร้างสไลด์ 16:9 และเตรียมแปลงเป็น Google Slides...'
          : 'กำลังสร้างไฟล์ PowerPoint (.pptx) เพื่ออัปโหลดเข้า Google Drive...'
    );

    try {
      await onUploadToDrive({
        mode,
        customFileName: driveCustomFileName.trim() || undefined,
        localFile: opts?.localFile,
        onProgress: (pct, msg) => {
          setDriveUploadPercent(pct);
          setDriveUploadStatus(msg);
        },
      });
      setDriveUploadPercent(100);
      setDriveUploadSuccessMsg(
        opts?.localFile
          ? `อัปโหลดไฟล์ "${opts.localFile.name}" เข้า Google Drive สำเร็จแล้ว`
          : mode === 'gslides'
            ? 'อัปโหลดและแปลงสไลด์เป็น Google Slides บน Google Drive สำเร็จแล้ว'
            : 'อัปโหลดไฟล์ PowerPoint (.pptx) เข้า Google Drive สำเร็จแล้ว'
      );
    } catch (err) {
      setDriveUploadError(
        err instanceof Error ? err.message : 'ไม่สามารถอัปโหลดไฟล์เข้า Google Drive ได้'
      );
    } finally {
      setTimeout(() => {
        setUploadingDrive(false);
        setDriveUploadPercent(0);
        setDriveUploadStatus('');
      }, 900);
    }
  };

  const handleConfirmDeleteDriveRecord = async (deleteRemoteFile: boolean) => {
    if (!pendingDeleteRecord) return;
    const target = pendingDeleteRecord;
    setDeletingRecordId(target.id);
    setDriveUploadError(null);
    try {
      await onDeleteDriveRecord(target, deleteRemoteFile);
      setPendingDeleteRecord(null);
    } catch (err) {
      setDriveUploadError(
        err instanceof Error ? err.message : 'ไม่สามารถลบรายการไฟล์บน Google Drive ได้'
      );
    } finally {
      setDeletingRecordId(null);
    }
  };

  // Compute 4-Phase Timing & Breakdown
  const durationMin = designConfig.durationMinutes || 90;
  const phaseDurations = {
    intro: Math.max(5, Math.round(durationMin * (10 / 90))),
    workshop: Math.max(10, Math.round(durationMin * (20 / 90))),
    wrap: Math.max(5, Math.round(durationMin * (10 / 90))),
    core: 0,
  };
  phaseDurations.core = Math.max(
    15,
    durationMin - phaseDurations.intro - phaseDurations.workshop - phaseDurations.wrap
  );

  const deckPhaseCounts = useMemo(() => {
    const counts: Record<SlidePhaseType, number> = {
      'Intro & Hook': 0,
      'Core Content': 0,
      'Case Study & Workshop': 0,
      'Wrap-up & Q&A': 0,
    };
    slides.forEach((s) => {
      const p = s.phase || 'Core Content';
      if (p in counts) counts[p] += 1;
    });
    return counts;
  }, [slides]);

  const genProgress = estimateGenerationProgress(stageMessage);
  const activeTheme = designConfig.theme;
  const previewFontCss = getCssFontFamily(activeTheme.fontFamily);
  const canGenerate = hasLinkedCourseDocs || Boolean(customParsedDoc) || Boolean(pastedText.trim());

  return (
    <div className="space-y-5">
      {/* Studio Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
            <LayoutTemplate className="w-4 h-4" />
            <span>ขั้นตอนที่ 6 · 16:9 PowerPoint &amp; CC0 Presentation Studio</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            สร้างสไลด์ประกอบการสอน 16:9 พร้อมภาพ CC0 และส่งออก PowerPoint (.pptx) ทันที
          </h2>
          <p className="text-sm text-slate-600">
            แบ่งเนื้อหา 4 ช่วงการสอน ({phaseDurations.intro}/{phaseDurations.core}/{phaseDurations.workshop}/{phaseDurations.wrap} นาที) · สลับเลย์เอาต์ 5 รูปแบบ · ปรับแก้ข้อความและภาพ CC0 แบบ Live Preview แล้วดาวน์โหลดไฟล์ .pptx โดยไม่ต้องใช้ VBA
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {data && (
            <>
              <button
                type="button"
                onClick={() => void handleDownloadPptxClick()}
                disabled={exportingPptx || uploadingDrive || isGenerating}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 text-sm font-semibold cursor-pointer shadow-sm"
              >
                {exportingPptx ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>
                  {exportingPptx
                    ? `กำลังสร้าง .pptx (${exportPercent}%)`
                    : 'ดาวน์โหลด PowerPoint (.pptx)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  driveSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  if (driveHasToken) {
                    void handleUploadDriveClick();
                  }
                }}
                disabled={uploadingDrive || exportingPptx || isGenerating}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 text-sm font-semibold cursor-pointer shadow-sm"
              >
                {uploadingDrive ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CloudUpload className="w-4 h-4" />
                )}
                <span>
                  {uploadingDrive
                    ? `กำลังอัปโหลด Drive (${driveUploadPercent}%)`
                    : 'อัปโหลดเข้า Google Drive'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Export Progress Bar (visible when generating .pptx) */}
      {exportingPptx && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-900">
            <span className="flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
              {exportStatusText || 'กำลังสร้างไฟล์ PowerPoint (.pptx)...'}
            </span>
            <span>{exportPercent}%</span>
          </div>
          <div className="w-full h-2 bg-emerald-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${Math.max(5, exportPercent)}%` }}
            />
          </div>
        </div>
      )}

      {exportError && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{exportError}</span>
        </div>
      )}

      {/* MAIN 2-COLUMN WORKSPACE: Left Settings (4 cols) | Right Live Preview & Editor (8 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* ================= LEFT COLUMN: INPUT & CONFIGURATION ================= */}
        <div className="xl:col-span-4 space-y-4">
          {/* 1. INPUT PANEL (Linked Docs + Upload/Paste Override) */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <FileText className="w-4 h-4 text-blue-700" />
                <span>1. แหล่งข้อมูล มคอ.3 / Syllabus</span>
              </div>
              <button
                type="button"
                onClick={() => setSourcePanelOpen((v) => !v)}
                className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                {sourcePanelOpen ? 'ซ่อนตัวอัปโหลด' : 'อัปโหลด/วางใหม่'}
              </button>
            </div>

            <div className="p-4 space-y-3">
              {/* Current Active Source Banner */}
              <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">
                    {customParsedDoc
                      ? 'ใช้เอกสารที่นำเข้าในขั้นตอนที่ 6'
                      : hasLinkedCourseDocs
                        ? 'เชื่อมโยงข้อมูล มคอ.3 & Syllabus จากระบบแล้ว'
                        : 'ยังไม่มีข้อมูล มคอ.3 — กรุณาอัปโหลดหรือวางข้อความ'}
                  </span>
                  {customParsedDoc && (
                    <button
                      type="button"
                      onClick={() => setCustomParsedDoc(null)}
                      className="text-slate-500 hover:text-red-600 underline cursor-pointer shrink-0"
                    >
                      กลับไปใช้ข้อมูลหลัก
                    </button>
                  )}
                </div>
                <p className="text-slate-600 truncate">
                  {customParsedDoc?.courseTitle || courseLabel || 'ยังไม่ระบุรายวิชา'} ·{' '}
                  {availableWeeks.length} สัปดาห์
                </p>
              </div>

              {sourcePanelOpen && (
                <div className="space-y-3 pt-1">
                  <div className="grid grid-cols-2 border border-slate-200 rounded-lg overflow-hidden text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setInputMode('upload')}
                      className={`py-2 px-2.5 flex items-center justify-center gap-1.5 cursor-pointer ${
                        inputMode === 'upload'
                          ? 'bg-blue-700 text-white'
                          : 'bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <FileUp className="w-3.5 h-3.5" />
                      <span>อัปโหลดไฟล์</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInputMode('paste')}
                      className={`py-2 px-2.5 flex items-center justify-center gap-1.5 cursor-pointer ${
                        inputMode === 'paste'
                          ? 'bg-blue-700 text-white'
                          : 'bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>วางข้อความ (Paste)</span>
                    </button>
                  </div>

                  {inputMode === 'upload' ? (
                    <div className="space-y-2">
                      <input
                        ref={docFileInputRef}
                        type="file"
                        accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                        onChange={(e) => {
                          setCustomFile(e.target.files?.[0] || null);
                          setParseError(null);
                        }}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => docFileInputRef.current?.click()}
                        className="w-full border border-dashed border-slate-300 hover:border-blue-500 rounded-lg p-3.5 text-center transition-colors cursor-pointer bg-slate-50/60"
                      >
                        <Upload className="w-5 h-5 text-blue-600 mx-auto mb-1" />
                        <div className="text-xs font-semibold text-slate-800">
                          {customFile ? customFile.name : 'คลิกเลือกไฟล์ PDF, DOCX หรือ TXT'}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          รองรับ มคอ.3 และ Course Syllabus (สูงสุด 31 MB)
                        </div>
                      </button>
                    </div>
                  ) : (
                    <textarea
                      rows={4}
                      value={pastedText}
                      onChange={(e) => {
                        setPastedText(e.target.value);
                        setParseError(null);
                      }}
                      placeholder="วางข้อความ มคอ.3, คำอธิบายรายวิชา หรือแผนการสอนสัปดาห์ที่ 1–15 ที่นี่..."
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  )}

                  {parseError && (
                    <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                      {parseError}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleParseCustomSource()}
                    disabled={isParsingSource}
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold cursor-pointer"
                  >
                    {isParsingSource ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isParsingSource
                        ? parseStageMsg || 'กำลังวิเคราะห์เอกสารด้วย AI...'
                        : 'วิเคราะห์เอกสารด้วย AI (ดึง Week 1–15)'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 2. CONFIGURATION PANEL */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2 text-sm font-bold text-slate-900">
              <Palette className="w-4 h-4 text-blue-700" />
              <span>2. ตั้งค่าการออกแบบสไลด์ 16:9</span>
            </div>

            <div className="p-4 space-y-4">
              {/* Week Dropdown */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  เลือกสัปดาห์การสอน (Week 1–{availableWeeks.length})
                </label>
                <select
                  value={selectedWeekOption.weekNumber}
                  onChange={(e) => onSelectWeek(Number(e.target.value))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {availableWeeks.map((w) => (
                    <option key={w.weekNumber} value={w.weekNumber}>
                      สัปดาห์ที่ {w.weekNumber}: {w.mainTopic.slice(0, 62)}
                    </option>
                  ))}
                </select>
                {selectedWeekOption.subtopics.length > 0 && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[11px] text-slate-600 space-y-1">
                    <div className="font-semibold text-slate-700">หัวข้อย่อยประจำสัปดาห์:</div>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {selectedWeekOption.subtopics.slice(0, 5).map((sub, i) => (
                        <li key={i}>{sub}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Target Audience */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Users className="w-3.5 h-3.5 text-slate-500" />
                  <span>กลุ่มเป้าหมายผู้เรียน (Target Audience)</span>
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {AUDIENCE_PRESETS.map((aud) => (
                    <button
                      key={aud}
                      type="button"
                      onClick={() => setDesignConfig((prev) => ({ ...prev, audience: aud }))}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium text-left truncate cursor-pointer ${
                        designConfig.audience === aud
                          ? 'bg-blue-50 border-blue-600 text-blue-800 font-semibold'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {aud}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={designConfig.audience}
                  onChange={(e) =>
                    setDesignConfig((prev) => ({ ...prev, audience: e.target.value }))
                  }
                  placeholder="หรือพิมพ์ระบุกลุ่มผู้เรียนเอง..."
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800"
                />
              </div>

              {/* Target-Audience Language Style */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  ภาษาที่ใช้กับกลุ่มเป้าหมาย
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  {SLIDE_LANGUAGE_STYLE_PRESETS.map((langStyle) => (
                    <button
                      key={langStyle}
                      type="button"
                      onClick={() =>
                        setDesignConfig((prev) => ({ ...prev, languageStyle: langStyle }))
                      }
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium text-left leading-snug cursor-pointer ${
                        (designConfig.languageStyle || SLIDE_LANGUAGE_STYLE_PRESETS[0]) === langStyle
                          ? 'bg-teal-50 border-teal-600 text-teal-900 font-semibold'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {langStyle}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={designConfig.languageStyle || ''}
                  onChange={(e) =>
                    setDesignConfig((prev) => ({ ...prev, languageStyle: e.target.value }))
                  }
                  placeholder="หรือพิมพ์ระบุระดับภาษา/น้ำเสียงที่ต้องการเอง..."
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800"
                />
              </div>

              {/* Bloom's Taxonomy Content Levels */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    กำหนดเนื้อหาตาม Bloom&apos;s Taxonomy
                  </label>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    เลือกแล้ว {(designConfig.bloomLevels || DEFAULT_SLIDE_BLOOM_LEVELS).length}/6
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {BLOOM_TAXONOMY_OPTIONS.map((opt) => {
                    const active = (
                      designConfig.bloomLevels || DEFAULT_SLIDE_BLOOM_LEVELS
                    ).includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleBloomLevel(opt.id)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] text-left cursor-pointer transition-colors ${
                          active
                            ? 'bg-blue-50 border-blue-600 text-blue-900 font-semibold'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <div className="truncate">
                          {opt.short} ({opt.th})
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Duration & Slide Count */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="flex items-center gap-1 text-xs font-semibold text-slate-700">
                    <Clock className="w-3.5 h-3.5 text-slate-500" />
                    <span>เวลาสอน (นาที)</span>
                  </label>
                  <input
                    type="number"
                    min={30}
                    max={240}
                    step={5}
                    value={designConfig.durationMinutes}
                    onChange={(e) =>
                      setDesignConfig((prev) => ({
                        ...prev,
                        durationMinutes: Math.max(30, Number(e.target.value) || 90),
                      }))
                    }
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">
                    จำนวนหน้าสไลด์ (5–60 หน้า)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={designConfig.targetSlideCount}
                    onChange={(e) => {
                      const val = Math.min(60, Math.max(5, Number(e.target.value) || 26));
                      setDesignConfig((prev) => ({ ...prev, targetSlideCount: val }));
                      onChangeTargetSlideCount(val);
                    }}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                <div className="flex flex-wrap items-center gap-1">
                  {[10, 15, 20, 25, 30].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => {
                        setDesignConfig((prev) => ({ ...prev, targetSlideCount: n }));
                        onChangeTargetSlideCount(n);
                      }}
                      className={`px-2 py-1 rounded border font-semibold cursor-pointer tabular-nums ${
                        designConfig.targetSlideCount === n
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {n} หน้า
                    </button>
                  ))}
                </div>
                <span className="text-slate-500 tabular-nums">
                  ~{(durationMin / Math.max(1, designConfig.targetSlideCount)).toFixed(1)} น./หน้า
                </span>
              </div>

              {/* 4-Phase Timing Strip */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-700">
                  สัดส่วนการสอน 4 ช่วงอัตโนมัติ ({durationMin} นาที)
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-600">
                  <div>1. Intro &amp; Hook: <strong className="text-slate-900">{phaseDurations.intro} น.</strong></div>
                  <div>2. Core Content: <strong className="text-slate-900">{phaseDurations.core} น.</strong></div>
                  <div>3. Case &amp; Workshop: <strong className="text-slate-900">{phaseDurations.workshop} น.</strong></div>
                  <div>4. Wrap-up &amp; Q&amp;A: <strong className="text-slate-900">{phaseDurations.wrap} น.</strong></div>
                </div>
              </div>

              {/* Theme Color Presets */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  โทนสีและสไตล์สไลด์ (อัปเดต Live Preview ทันที)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    Object.keys(SLIDE_THEME_PRESETS) as Array<
                      Exclude<SlideThemePresetId, 'custom'>
                    >
                  ).map((key) => {
                    const p = SLIDE_THEME_PRESETS[key];
                    const selected = activeTheme.presetId === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => applyPreset(key)}
                        className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                          selected
                            ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 mb-1">
                          <span
                            className="w-3.5 h-3.5 rounded-sm border border-black/10"
                            style={{ backgroundColor: p.primaryHex }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-sm border border-black/10"
                            style={{ backgroundColor: p.accentHex }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-sm border border-black/10"
                            style={{ backgroundColor: p.surfaceHex }}
                          />
                        </div>
                        <div className="text-xs font-bold text-slate-900 leading-tight">
                          {p.name}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">{p.subtitle}</div>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => applyPreset('custom')}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      activeTheme.presetId === 'custom'
                        ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      <span
                        className="w-3.5 h-3.5 rounded-sm border border-black/10"
                        style={{ backgroundColor: activeTheme.primaryHex }}
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-sm border border-black/10"
                        style={{ backgroundColor: activeTheme.accentHex }}
                      />
                      <Palette className="w-3.5 h-3.5 text-slate-500" />
                    </div>
                    <div className="text-xs font-bold text-slate-900 leading-tight">Custom Hex</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">เลือกโค้ดสีเอง</div>
                  </button>
                </div>

                {activeTheme.presetId === 'custom' && (
                  <div className="grid grid-cols-2 gap-2 pt-1 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    {(
                      [
                        ['primaryHex', 'สีหลัก (Primary)'],
                        ['accentHex', 'สีเน้น (Accent)'],
                        ['surfaceHex', 'สีพื้นรอง (Surface)'],
                        ['textHex', 'สีตัวอักษร (Text)'],
                      ] as const
                    ).map(([field, label]) => (
                      <label key={field} className="space-y-1 text-[11px] font-medium text-slate-700">
                        <span className="block">{label}</span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="color"
                            value={activeTheme[field]}
                            onChange={(e) =>
                              updateTheme((t) => ({ ...t, [field]: e.target.value }))
                            }
                            className="w-7 h-7 rounded border border-slate-300 cursor-pointer p-0.5 bg-white"
                          />
                          <input
                            type="text"
                            value={activeTheme[field]}
                            onChange={(e) =>
                              updateTheme((t) => ({ ...t, [field]: e.target.value }))
                            }
                            className="w-full border border-slate-300 rounded px-1.5 py-1 text-[11px] font-mono uppercase bg-white"
                          />
                        </div>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* Font Family */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <TypeIcon className="w-3.5 h-3.5 text-slate-500" />
                  <span>ฟอนต์หลักภาษาไทย (16:9 Widescreen)</span>
                </label>
                <select
                  value={activeTheme.fontFamily}
                  onChange={(e) =>
                    updateTheme((t) => ({
                      ...t,
                      fontFamily: e.target.value as SlideFontFamily,
                    }))
                  }
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium text-slate-900 bg-white"
                >
                  {FONT_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Generate Primary CTA */}
              <button
                type="button"
                onClick={handleTriggerGenerate}
                disabled={isGenerating || !canGenerate}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 text-sm font-bold cursor-pointer shadow-sm"
              >
                {isGenerating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  {isGenerating
                    ? 'กำลังสร้างสไลด์ 16:9 + ภาพ CC0...'
                    : data
                      ? `สร้างสไลด์ใหม่ (${designConfig.targetSlideCount} แผ่น)`
                      : `สร้างสไลด์ 16:9 พร้อมภาพ CC0 (${designConfig.targetSlideCount} แผ่น)`}
                </span>
              </button>

              {/* Live Progress Bar while AI is generating */}
              {isGenerating && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-blue-900">
                    <span>กำลังประมวลผล...</span>
                    <span>{genProgress.percent}%</span>
                  </div>
                  <div className="w-full h-2 bg-blue-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-700 transition-all duration-500"
                      style={{ width: `${genProgress.percent}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-blue-800 leading-relaxed">
                    {stageMessage || 'กำลังวิเคราะห์ มคอ.3 และออกแบบสไลด์...'}
                  </p>
                  <div className="grid grid-cols-3 gap-1 pt-1 text-[10px]">
                    {['1. วิเคราะห์ มคอ.3', '2. ร่างเนื้อหา 4 ช่วง', '3. ค้นหาภาพ CC0'].map(
                      (label, idx) => (
                        <div
                          key={label}
                          className={`px-1.5 py-1 rounded text-center font-semibold ${
                            idx <= genProgress.stepIndex
                              ? 'bg-blue-700 text-white'
                              : 'bg-white text-slate-400 border border-slate-200'
                          }`}
                        >
                          {label}
                        </div>
                      )
                    )}
                  </div>
                </div>
              )}

              {error && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ================= RIGHT COLUMN: LIVE 16:9 PREVIEW & EDITOR ================= */}
        <div className="xl:col-span-8 space-y-4">
          {!data || slides.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
              <div className="w-14 h-14 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center mx-auto text-blue-700">
                <LayoutTemplate className="w-7 h-7" />
              </div>
              <div className="space-y-1.5 max-w-lg mx-auto">
                <h3 className="text-lg font-bold text-slate-900">
                  พร้อมออกแบบสไลด์ 16:9 สำหรับสัปดาห์ที่ {selectedWeekOption.weekNumber}
                </h3>
                <p className="text-sm text-slate-600">
                  หัวข้อ: <strong className="text-slate-900">{selectedWeekOption.mainTopic}</strong>
                </p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  เลือกโทนสี ฟอนต์ และจำนวนสไลด์ทางฝั่งซ้าย แล้วกดปุ่ม &quot;สร้างสไลด์ 16:9 พร้อมภาพ CC0&quot; เพื่อสร้างสไลด์ครบ 4 ช่วงการสอน พร้อมภาพถ่าย CC0 ถูกลิขสิทธิ์และ Speaker Notes ที่แก้ไขได้ทันที
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-w-2xl mx-auto pt-2 text-left text-xs">
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
                  <div className="font-bold text-blue-800">4 ช่วงการสอน</div>
                  <div className="text-slate-600 mt-0.5">Intro · Core · Workshop · Q&amp;A</div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
                  <div className="font-bold text-blue-800">5 เลยเอาต์หลากหลาย</div>
                  <div className="text-slate-600 mt-0.5">Title · 2-Col · Split · Stat · Table</div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
                  <div className="font-bold text-blue-800">ภาพ CC0 อัตโนมัติ</div>
                  <div className="text-slate-600 mt-0.5">เปลี่ยนภาพหรืออัปโหลดเองได้</div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
                  <div className="font-bold text-blue-800">ส่งออก .pptx ทันที</div>
                  <div className="text-slate-600 mt-0.5">เปิดสอนได้จริง ไม่ต้องใช้ VBA</div>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Deck Overview Strip */}
              <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  <span className="font-bold text-slate-900">
                    {data.weekLabel}: {data.topicTitle}
                  </span>
                  <span className="text-slate-500">
                    {slides.length} สไลด์ · {data.totalDurationMinutes} นาที
                  </span>
                  <span className="text-slate-500 hidden sm:inline">
                    Intro ({deckPhaseCounts['Intro & Hook']}) · Core ({deckPhaseCounts['Core Content']}) · Workshop ({deckPhaseCounts['Case Study & Workshop']}) · Q&amp;A ({deckPhaseCounts['Wrap-up & Q&A']})
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={addSlideAfterActive}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มสไลด์</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteSlideAt(safeActiveIdx)}
                    disabled={slides.length <= 1}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 disabled:opacity-40 text-xs font-semibold text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>ลบสไลด์นี้</span>
                  </button>
                </div>
              </div>

              {/* LIVE 16:9 SLIDE CANVAS */}
              {activeSlide && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  {/* Canvas Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">
                        สไลด์ที่ {activeSlide.slideNumber} / {slides.length}
                      </span>
                      <span className="text-slate-400">|</span>
                      <span className="font-semibold text-blue-700">
                        {activeSlide.phase || activeSlide.sectionTag}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600">
                        {LAYOUT_OPTIONS.find((l) => l.id === activeSlide.layout)?.label || '2 คอลัมน์'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setActiveSlideIndex((i) => Math.max(0, i - 1))}
                        disabled={safeActiveIdx === 0}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        title="สไลด์ก่อนหน้า"
                      >
                        <ChevronLeft className="w-4 h-4 text-slate-700" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveSlideIndex((i) => Math.min(slides.length - 1, i + 1))
                        }
                        disabled={safeActiveIdx >= slides.length - 1}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        title="สไลด์ถัดไป"
                      >
                        <ChevronRight className="w-4 h-4 text-slate-700" />
                      </button>
                    </div>
                  </div>

                  {/* 16:9 WIDESCREEN PREVIEW STAGE */}
                  <div
                    className="w-full aspect-[16/9] rounded-xl overflow-hidden border border-slate-300 shadow-sm relative select-text"
                    style={{
                      backgroundColor:
                        activeSlide.layout === 'title'
                          ? activeTheme.primaryHex
                          : activeTheme.bgHex,
                      color:
                        activeSlide.layout === 'title' ? '#FFFFFF' : activeTheme.textHex,
                      fontFamily: previewFontCss,
                    }}
                  >
                    {/* LAYOUT 1: TITLE SLIDE */}
                    {activeSlide.layout === 'title' && (
                      <div className="w-full h-full flex flex-col justify-between p-6 sm:p-8 relative">
                        <div className="grid grid-cols-12 gap-5 items-center flex-1 min-h-0">
                          <div
                            className={`${
                              activeSlide.imageUrl ? 'col-span-7' : 'col-span-12'
                            } space-y-3`}
                          >
                            <div className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-white/80">
                              {activeSlide.slideNumber === 1
                                ? courseLabel || data.weekLabel
                                : `${activeSlide.phase || activeSlide.sectionTag} · ${data.weekLabel}`}
                            </div>
                            <h3 className="text-xl sm:text-3xl font-bold leading-snug text-white">
                              {activeSlide.title}
                            </h3>
                            {activeSlide.bulletPoints.length > 0 && (
                              <ul className="space-y-1.5 pt-1 text-xs sm:text-sm text-white/90 list-disc pl-5">
                                {activeSlide.bulletPoints.slice(0, 4).map((bp, i) => (
                                  <li key={i}>{bp}</li>
                                ))}
                              </ul>
                            )}
                          </div>

                          {activeSlide.imageUrl && (
                            <div className="col-span-5 h-full max-h-[82%] bg-white rounded-xl p-2 shadow-md flex flex-col">
                              <img
                                src={activeSlide.imageUrl}
                                alt={activeSlide.imageCaption || activeSlide.title}
                                className="w-full flex-1 object-cover rounded-lg min-h-0"
                              />
                              <div className="text-[9px] text-slate-500 text-right truncate pt-1 px-0.5">
                                {activeSlide.imageCaption || activeSlide.imageCredit || 'ภาพประกอบ CC0'}
                              </div>
                            </div>
                          )}
                        </div>

                        <div
                          className="absolute bottom-0 left-0 right-0 h-7 px-6 flex items-center justify-between text-[10px] font-medium text-white"
                          style={{ backgroundColor: activeTheme.accentHex }}
                        >
                          <span className="truncate">
                            {data.weekLabel} · {data.topicTitle} · {data.totalDurationMinutes} นาที
                          </span>
                          <span>
                            {activeSlide.slideNumber} / {slides.length}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* LAYOUT 2: SPLIT-SCREEN (42% Content Panel + 58% Visual Showcase) */}
                    {activeSlide.layout === 'split-screen' && (
                      <div className="w-full h-full grid grid-cols-12">
                        <div
                          className="col-span-5 h-full p-5 sm:p-6 flex flex-col justify-between border-l-8"
                          style={{
                            backgroundColor: activeTheme.surfaceHex,
                            borderLeftColor: activeTheme.primaryHex,
                          }}
                        >
                          <div className="space-y-2.5 overflow-hidden">
                            <div
                              className="text-[10px] sm:text-[11px] font-bold"
                              style={{ color: activeTheme.accentHex }}
                            >
                              {activeSlide.phase || activeSlide.sectionTag} · {activeSlide.durationMinutes} นาที
                            </div>
                            <h3
                              className="text-base sm:text-xl font-bold leading-snug"
                              style={{ color: activeTheme.primaryHex }}
                            >
                              {activeSlide.title}
                            </h3>
                            <ul className="space-y-1.5 text-xs sm:text-[13px] list-disc pl-4 leading-snug">
                              {activeSlide.bulletPoints.slice(0, 5).map((bp, i) => (
                                <li key={i}>{bp}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="text-[10px] text-slate-500 truncate pt-2">
                            {activeSlide.alignedSlo} · {data.weekLabel}
                          </div>
                        </div>

                        <div className="col-span-7 h-full p-4 flex flex-col justify-between bg-white">
                          {activeSlide.imageUrl ? (
                            <div className="flex-1 min-h-0 flex flex-col rounded-xl overflow-hidden border border-slate-200">
                              <img
                                src={activeSlide.imageUrl}
                                alt={activeSlide.imageCaption || activeSlide.title}
                                className="w-full flex-1 object-cover min-h-0"
                              />
                              <div
                                className="px-3 py-1.5 text-[10px] text-slate-600 text-right truncate"
                                style={{ backgroundColor: activeTheme.surfaceHex }}
                              >
                                {[activeSlide.imageCaption, activeSlide.imageCredit]
                                  .filter(Boolean)
                                  .join(' · ') || 'ภาพประกอบ CC0'}
                              </div>
                            </div>
                          ) : (
                            <div className="flex-1 rounded-xl border border-dashed border-slate-300 flex flex-col items-center justify-center p-4 text-center text-xs text-slate-500 gap-2">
                              <ImageIcon className="w-7 h-7 text-slate-400" />
                              <p>{activeSlide.visualCue}</p>
                            </div>
                          )}
                          <div className="text-[10px] text-slate-400 text-right pt-1.5">
                            {activeSlide.slideNumber} / {slides.length}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* LAYOUT 3: BIG STAT / QUOTE */}
                    {activeSlide.layout === 'big-stat' && (
                      <div className="w-full h-full flex flex-col">
                        <div
                          className="px-6 py-3 border-b-4 shrink-0"
                          style={{
                            backgroundColor: activeTheme.surfaceHex,
                            borderBottomColor: activeTheme.accentHex,
                          }}
                        >
                          <div
                            className="text-[10px] font-bold"
                            style={{ color: activeTheme.accentHex }}
                          >
                            {activeSlide.phase || activeSlide.sectionTag} · {activeSlide.alignedSlo} · {activeSlide.durationMinutes} นาที
                          </div>
                          <h3
                            className="text-base sm:text-xl font-bold truncate"
                            style={{ color: activeTheme.primaryHex }}
                          >
                            {activeSlide.title}
                          </h3>
                        </div>

                        <div className="flex-1 min-h-0 grid grid-cols-12 gap-4 p-5 sm:p-6">
                          <div className="col-span-5 flex flex-col gap-3 min-h-0">
                            <div
                              className="rounded-xl p-4 text-center text-white shrink-0"
                              style={{ backgroundColor: activeTheme.primaryHex }}
                            >
                              <div className="text-2xl sm:text-4xl font-extrabold leading-none">
                                {activeSlide.bigStatValue || '100%'}
                              </div>
                              <div className="text-[11px] sm:text-xs text-white/85 mt-1.5">
                                {activeSlide.bigStatLabel || activeSlide.sectionTag}
                              </div>
                            </div>
                            <ul className="space-y-1 text-xs sm:text-[13px] list-disc pl-4 overflow-hidden">
                              {activeSlide.bulletPoints.slice(0, 4).map((bp, i) => (
                                <li key={i}>{bp}</li>
                              ))}
                            </ul>
                          </div>

                          <div className="col-span-7 min-h-0 flex flex-col">
                            {activeSlide.imageUrl ? (
                              <div
                                className="flex-1 min-h-0 rounded-xl p-1.5 border border-slate-200 flex flex-col"
                                style={{ backgroundColor: activeTheme.surfaceHex }}
                              >
                                <img
                                  src={activeSlide.imageUrl}
                                  alt={activeSlide.imageCaption || activeSlide.title}
                                  className="w-full flex-1 object-cover rounded-lg min-h-0"
                                />
                                <div className="text-[9px] text-slate-600 text-right truncate pt-1 px-1">
                                  {[activeSlide.imageCaption, activeSlide.imageCredit]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              </div>
                            ) : (
                              <div
                                className="flex-1 rounded-xl border border-slate-200 p-4 flex items-center justify-center text-center text-xs text-slate-600"
                                style={{ backgroundColor: activeTheme.surfaceHex }}
                              >
                                {activeSlide.visualCue}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="px-6 py-1.5 flex items-center justify-between text-[10px] text-slate-400 shrink-0">
                          <span className="truncate">{data.weekLabel} · {data.topicTitle}</span>
                          <span>{activeSlide.slideNumber} / {slides.length}</span>
                        </div>
                      </div>
                    )}

                    {/* LAYOUT 4: COMPARISON TABLE */}
                    {activeSlide.layout === 'comparison-table' && (
                      <div className="w-full h-full flex flex-col">
                        <div
                          className="px-6 py-3 border-b-4 shrink-0"
                          style={{
                            backgroundColor: activeTheme.surfaceHex,
                            borderBottomColor: activeTheme.accentHex,
                          }}
                        >
                          <div
                            className="text-[10px] font-bold"
                            style={{ color: activeTheme.accentHex }}
                          >
                            {activeSlide.phase || activeSlide.sectionTag} · {activeSlide.alignedSlo} · {activeSlide.durationMinutes} นาที
                          </div>
                          <h3
                            className="text-base sm:text-xl font-bold truncate"
                            style={{ color: activeTheme.primaryHex }}
                          >
                            {activeSlide.title}
                          </h3>
                        </div>

                        <div className="flex-1 min-h-0 px-6 py-4 flex flex-col justify-between gap-3 overflow-hidden">
                          <div className="overflow-auto rounded-lg border border-slate-200">
                            <table className="w-full text-left border-collapse text-[11px] sm:text-xs">
                              <thead>
                                <tr
                                  className="text-white"
                                  style={{ backgroundColor: activeTheme.primaryHex }}
                                >
                                  {(
                                    activeSlide.tableHeaders && activeSlide.tableHeaders.length >= 2
                                      ? activeSlide.tableHeaders
                                      : ['ประเด็นเปรียบเทียบ', 'แนวทางที่ 1', 'แนวทางที่ 2']
                                  ).map((h, i) => (
                                    <th key={i} className="px-3 py-2 font-bold border-r border-white/15 last:border-r-0">
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {(
                                  activeSlide.tableRows && activeSlide.tableRows.length > 0
                                    ? activeSlide.tableRows
                                    : activeSlide.bulletPoints.slice(0, 4).map((bp, rIdx) => [
                                        `ประเด็นที่ ${rIdx + 1}`,
                                        bp,
                                        'ประยุกต์ใช้จริง',
                                      ])
                                )
                                  .slice(0, 5)
                                  .map((row, rIdx) => (
                                    <tr
                                      key={rIdx}
                                      style={{
                                        backgroundColor:
                                          rIdx % 2 === 0 ? '#FFFFFF' : activeTheme.surfaceHex,
                                      }}
                                    >
                                      {row.map((cell, cIdx) => (
                                        <td
                                          key={cIdx}
                                          className={`px-3 py-2 border-t border-slate-200 ${
                                            cIdx === 0 ? 'font-bold' : ''
                                          }`}
                                        >
                                          {cell}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                              </tbody>
                            </table>
                          </div>

                          {activeSlide.bulletPoints.length > 0 && (
                            <div
                              className="text-[11px] sm:text-xs font-semibold truncate"
                              style={{ color: activeTheme.primaryHex }}
                            >
                              สรุปสำคัญ: {activeSlide.bulletPoints.slice(0, 2).join(' · ')}
                            </div>
                          )}
                        </div>

                        <div className="px-6 py-1.5 flex items-center justify-between text-[10px] text-slate-400 shrink-0">
                          <span className="truncate">{data.weekLabel} · {data.topicTitle}</span>
                          <span>{activeSlide.slideNumber} / {slides.length}</span>
                        </div>
                      </div>
                    )}

                    {/* LAYOUT 5: TWO-COLUMN (DEFAULT — 40% Text : 60% Image & Whitespace) */}
                    {(!activeSlide.layout || activeSlide.layout === 'two-column') && (
                      <div className="w-full h-full flex flex-col">
                        <div
                          className="px-6 py-3 border-b-4 shrink-0"
                          style={{
                            backgroundColor: activeTheme.surfaceHex,
                            borderBottomColor: activeTheme.accentHex,
                          }}
                        >
                          <div
                            className="text-[10px] font-bold"
                            style={{ color: activeTheme.accentHex }}
                          >
                            {activeSlide.phase || activeSlide.sectionTag} · {activeSlide.alignedSlo} · {activeSlide.durationMinutes} นาที
                          </div>
                          <h3
                            className="text-base sm:text-xl font-bold truncate"
                            style={{ color: activeTheme.primaryHex }}
                          >
                            {activeSlide.title}
                          </h3>
                        </div>

                        <div className="flex-1 min-h-0 grid grid-cols-12 gap-5 p-5 sm:p-6">
                          {/* Left 40% Text */}
                          <div className="col-span-5 flex flex-col justify-center overflow-hidden">
                            <ul className="space-y-2 text-xs sm:text-sm list-disc pl-5 leading-snug">
                              {activeSlide.bulletPoints.slice(0, 5).map((bp, i) => (
                                <li key={i}>{bp}</li>
                              ))}
                            </ul>
                          </div>

                          {/* Right 60% Image & Whitespace */}
                          <div className="col-span-7 min-h-0 flex flex-col">
                            {activeSlide.imageUrl ? (
                              <div
                                className="flex-1 min-h-0 rounded-xl p-1.5 border border-slate-200 flex flex-col"
                                style={{ backgroundColor: activeTheme.surfaceHex }}
                              >
                                <img
                                  src={activeSlide.imageUrl}
                                  alt={activeSlide.imageCaption || activeSlide.title}
                                  className="w-full flex-1 object-cover rounded-lg min-h-0"
                                />
                                <div className="text-[9px] text-slate-600 text-right truncate pt-1 px-1">
                                  {[activeSlide.imageCaption, activeSlide.imageCredit]
                                    .filter(Boolean)
                                    .join(' · ') || 'ภาพประกอบ CC0'}
                                </div>
                              </div>
                            ) : (
                              <div
                                className="flex-1 rounded-xl border border-slate-200 p-4 flex flex-col items-center justify-center text-center gap-2"
                                style={{ backgroundColor: activeTheme.surfaceHex }}
                              >
                                <ImageIcon
                                  className="w-6 h-6"
                                  style={{ color: activeTheme.accentHex }}
                                />
                                <div className="text-xs font-semibold text-slate-700">
                                  แนวทางภาพประกอบ 16:9
                                </div>
                                <div className="text-[11px] text-slate-600">
                                  {activeSlide.visualCue}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="px-6 py-1.5 flex items-center justify-between text-[10px] text-slate-400 shrink-0">
                          <span className="truncate">{data.weekLabel} · {data.topicTitle}</span>
                          <span>{activeSlide.slideNumber} / {slides.length}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* CC0 IMAGE ACTION STRIP FOR ACTIVE SLIDE */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <div className="text-xs text-slate-600 truncate max-w-md">
                      <span className="font-semibold text-slate-800">ภาพประกอบ CC0:</span>{' '}
                      {activeSlide.imageCredit || (activeSlide.imageUrl ? 'พร้อมใช้งาน' : 'ยังไม่มีภาพประกอบ')}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={openCc0PickerForActive}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 hover:bg-blue-100 text-xs font-semibold cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>เปลี่ยนรูปภาพ CC0</span>
                      </button>

                      <input
                        ref={localImageInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => {
                          handleLocalImageUpload(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => localImageInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>อัปโหลดรูปเอง</span>
                      </button>

                      {activeSlide.imageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            updateSlideAt(safeActiveIdx, {
                              imageUrl: undefined,
                              imageCredit: undefined,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 text-xs cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>ลบรูป</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* INLINE CC0 IMAGE PICKER DRAWER */}
                  {cc0PickerOpen && (
                    <div className="bg-slate-50 border border-blue-200 rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <ImageIcon className="w-4 h-4 text-blue-700" />
                          <span>คลังรูปภาพ CC0 ถูกลิขสิทธิ์ (Openverse CC0 / Wikimedia)</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCc0PickerOpen(false)}
                          className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={cc0Query}
                          onChange={(e) => setCc0Query(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void runCc0Search(cc0Query);
                            }
                          }}
                          placeholder="พิมพ์คำค้นภาษาอังกฤษ เช่น university lecture, data analysis, teamwork..."
                          className="flex-1 border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => void runCc0Search(cc0Query)}
                          disabled={cc0Loading}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 text-xs font-semibold cursor-pointer"
                        >
                          {cc0Loading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Search className="w-3.5 h-3.5" />
                          )}
                          <span>ค้นหาภาพ CC0</span>
                        </button>
                      </div>

                      {cc0Error && (
                        <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                          {cc0Error}
                        </div>
                      )}

                      {cc0Loading ? (
                        <div className="py-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                          <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                          <span>กำลังค้นหารูปภาพ CC0 คุณภาพสูง...</span>
                        </div>
                      ) : (
                        cc0Results.length > 0 && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-60 overflow-y-auto pr-1">
                            {cc0Results.map((img) => {
                              const isPicked = activeSlide.imageUrl === img.url;
                              return (
                                <button
                                  key={img.id}
                                  type="button"
                                  onClick={() => {
                                    updateSlideAt(safeActiveIdx, {
                                      imageUrl: img.url,
                                      imageCredit: img.credit,
                                      imageKeywords: cc0Query.trim() || activeSlide.imageKeywords,
                                    });
                                    setCc0PickerOpen(false);
                                  }}
                                  className={`group relative rounded-lg overflow-hidden border text-left bg-white cursor-pointer ${
                                    isPicked
                                      ? 'border-blue-600 ring-2 ring-blue-500'
                                      : 'border-slate-200 hover:border-blue-500'
                                  }`}
                                >
                                  <img
                                    src={img.thumbUrl}
                                    alt={img.title}
                                    className="w-full h-24 object-cover"
                                  />
                                  <div className="p-1.5 text-[10px] text-slate-600 truncate">
                                    {img.license} · {img.source}
                                  </div>
                                  {isPicked && (
                                    <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-blue-700 text-white flex items-center justify-center">
                                      <Check className="w-3 h-3" />
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* DIRECT INLINE SLIDE CONTENT & SPEAKER NOTES EDITOR */}
              {activeSlide && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <div className="text-xs font-bold text-slate-900">
                      แก้ไขเนื้อหาสไลด์ที่ {activeSlide.slideNumber} แบบ Real-time (อัปเดตทันทีทั้ง Preview และไฟล์ .pptx)
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={activeSlide.layout || 'two-column'}
                        onChange={(e) =>
                          updateSlideAt(safeActiveIdx, {
                            layout: e.target.value as SlideLayoutType,
                          })
                        }
                        className="border border-slate-300 rounded-lg px-2 py-1 text-xs bg-white font-medium text-slate-800"
                      >
                        {LAYOUT_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            เลย์เอาต์: {opt.label}
                          </option>
                        ))}
                      </select>

                      <select
                        value={activeSlide.phase || 'Core Content'}
                        onChange={(e) =>
                          updateSlideAt(safeActiveIdx, {
                            phase: e.target.value as SlidePhaseType,
                            sectionTag: e.target.value,
                          })
                        }
                        className="border border-slate-300 rounded-lg px-2 py-1 text-xs bg-white font-medium text-slate-800"
                      >
                        {PHASE_OPTIONS.map((ph) => (
                          <option key={ph} value={ph}>
                            ช่วง: {ph}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-8 space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        หัวข้อสไลด์ (One Idea per Slide)
                      </label>
                      <input
                        type="text"
                        value={activeSlide.title}
                        onChange={(e) => updateSlideAt(safeActiveIdx, { title: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-900"
                      />
                    </div>
                    <div className="md:col-span-2 space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        เวลา (นาที)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        step={0.5}
                        value={activeSlide.durationMinutes}
                        onChange={(e) =>
                          updateSlideAt(safeActiveIdx, {
                            durationMinutes: Math.max(0.5, Number(e.target.value) || 2),
                          })
                        }
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
                      />
                    </div>
                    <div className="md:col-span-2 space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        SLO ที่สอดคล้อง
                      </label>
                      <input
                        type="text"
                        value={activeSlide.alignedSlo}
                        onChange={(e) =>
                          updateSlideAt(safeActiveIdx, { alignedSlo: e.target.value })
                        }
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  {/* Layout-specific Big Stat Fields */}
                  {activeSlide.layout === 'big-stat' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-blue-50/60 border border-blue-100 rounded-lg p-3">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-blue-900">
                          ตัวเลข / คำเน้นขนาดใหญ่ (Big Stat)
                        </label>
                        <input
                          type="text"
                          value={activeSlide.bigStatValue || ''}
                          onChange={(e) =>
                            updateSlideAt(safeActiveIdx, { bigStatValue: e.target.value })
                          }
                          placeholder="เช่น 85% หรือ 4 ขั้นตอน"
                          className="w-full border border-blue-200 rounded-lg px-2.5 py-1.5 text-sm font-bold text-blue-900 bg-white"
                        />
                      </div>
                      <div className="sm:col-span-2 space-y-1">
                        <label className="block text-[11px] font-semibold text-blue-900">
                          คำอธิบายใต้ตัวเลข (Stat Label)
                        </label>
                        <input
                          type="text"
                          value={activeSlide.bigStatLabel || ''}
                          onChange={(e) =>
                            updateSlideAt(safeActiveIdx, { bigStatLabel: e.target.value })
                          }
                          placeholder="อธิบายความหมายสั้นๆ..."
                          className="w-full border border-blue-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 bg-white"
                        />
                      </div>
                    </div>
                  )}

                  {/* Layout-specific Comparison Table Editor */}
                  {activeSlide.layout === 'comparison-table' && (
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                      <div className="text-[11px] font-semibold text-slate-700">
                        แก้ไขตารางเปรียบเทียบ (Comparison Table)
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          activeSlide.tableHeaders && activeSlide.tableHeaders.length > 0
                            ? activeSlide.tableHeaders
                            : ['ประเด็นเปรียบเทียบ', 'แนวทางที่ 1', 'แนวทางที่ 2']
                        ).map((hdr, cIdx) => (
                          <input
                            key={cIdx}
                            type="text"
                            value={hdr}
                            onChange={(e) => {
                              const currentHeaders =
                                activeSlide.tableHeaders && activeSlide.tableHeaders.length > 0
                                  ? [...activeSlide.tableHeaders]
                                  : ['ประเด็นเปรียบเทียบ', 'แนวทางที่ 1', 'แนวทางที่ 2'];
                              currentHeaders[cIdx] = e.target.value;
                              updateSlideAt(safeActiveIdx, { tableHeaders: currentHeaders });
                            }}
                            className="border border-slate-300 rounded px-2 py-1 text-xs font-bold bg-white"
                          />
                        ))}
                      </div>
                      {(activeSlide.tableRows || []).map((row, rIdx) => (
                        <div key={rIdx} className="grid grid-cols-3 gap-2">
                          {row.map((cell, cIdx) => (
                            <input
                              key={cIdx}
                              type="text"
                              value={cell}
                              onChange={(e) => {
                                const nextRows = (activeSlide.tableRows || []).map((r) => [...r]);
                                nextRows[rIdx][cIdx] = e.target.value;
                                updateSlideAt(safeActiveIdx, { tableRows: nextRows });
                              }}
                              className="border border-slate-200 rounded px-2 py-1 text-xs bg-white"
                            />
                          ))}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Bullet Points + Caption */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-semibold text-slate-600">
                          ประเด็นบนสไลด์ (สูงสุด 5 ข้อ · แยกบรรทัดละ 1 ข้อ)
                        </label>
                      </div>
                      <textarea
                        rows={5}
                        value={activeSlide.bulletPoints.join('\n')}
                        onChange={(e) =>
                          updateSlideAt(safeActiveIdx, {
                            bulletPoints: e.target.value.split('\n').slice(0, 5),
                          })
                        }
                        className="w-full border border-slate-300 rounded-lg p-2.5 text-xs text-slate-800 leading-relaxed"
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="space-y-1">
                        <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                          <Mic className="w-3.5 h-3.5 text-blue-700" />
                          <span>บทพูดบรรยายผู้สอน (Speaker Notes — ฝังลง PowerPoint)</span>
                        </label>
                        <textarea
                          rows={3}
                          value={activeSlide.speakerNotes}
                          onChange={(e) =>
                            updateSlideAt(safeActiveIdx, { speakerNotes: e.target.value })
                          }
                          className="w-full border border-slate-300 rounded-lg p-2.5 text-xs text-slate-800 leading-relaxed"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-slate-600">
                          คำบรรยายใต้ภาพ (Image Caption)
                        </label>
                        <input
                          type="text"
                          value={activeSlide.imageCaption || ''}
                          onChange={(e) =>
                            updateSlideAt(safeActiveIdx, { imageCaption: e.target.value })
                          }
                          placeholder="คำบรรยายภาพสั้นๆ..."
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* SLIDE FILMSTRIP NAVIGATOR */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-900">
                    รายการสไลด์ทั้งหมด ({slides.length} แผ่น) — คลิกเพื่อสลับดูและแก้ไข
                  </span>
                  <span className="text-slate-500">
                    สไลด์ที่ {safeActiveIdx + 1} จาก {slides.length}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 max-h-72 overflow-y-auto pr-1">
                  {slides.map((s, idx) => {
                    const isSelected = idx === safeActiveIdx;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setActiveSlideIndex(idx);
                          setCc0PickerOpen(false);
                        }}
                        className={`text-left rounded-lg border p-2 transition-all cursor-pointer flex flex-col gap-1.5 ${
                          isSelected
                            ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[10px]">
                          <span
                            className="font-bold px-1.5 py-0.5 rounded text-white"
                            style={{
                              backgroundColor: isSelected
                                ? activeTheme.primaryHex
                                : '#64748B',
                            }}
                          >
                            #{s.slideNumber}
                          </span>
                          <span className="text-slate-500 truncate">
                            {s.phase || s.sectionTag}
                          </span>
                        </div>

                        {s.imageUrl ? (
                          <img
                            src={s.imageUrl}
                            alt={s.title}
                            className="w-full h-14 object-cover rounded border border-slate-100"
                          />
                        ) : (
                          <div
                            className="w-full h-14 rounded border border-slate-100 flex items-center justify-center text-[10px] font-semibold px-2 text-center"
                            style={{
                              backgroundColor:
                                s.layout === 'title'
                                  ? activeTheme.primaryHex
                                  : activeTheme.surfaceHex,
                              color:
                                s.layout === 'title' ? '#FFFFFF' : activeTheme.primaryHex,
                            }}
                          >
                            {s.layout === 'comparison-table'
                              ? 'ตารางเปรียบเทียบ'
                              : s.layout === 'big-stat'
                                ? s.bigStatValue || 'Big Stat'
                                : s.layout === 'title'
                                  ? 'หน้าปก'
                                  : 'สไลด์ 16:9'}
                          </div>
                        )}

                        <div className="text-[11px] font-semibold text-slate-900 line-clamp-2 leading-tight">
                          {s.title}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* ================= STAGE 6 DEDICATED GOOGLE DRIVE UPLOAD PANEL ================= */}
      <div
        ref={driveSectionRef}
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-5 h-5 text-blue-700" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                อัปโหลดสไลด์ 16:9 เข้า Google Drive (ขั้นตอนที่ 6)
              </h3>
              <p className="text-xs text-slate-500">
                บันทึกไฟล์ PowerPoint (.pptx) หรือแปลงเป็น Google Slides พร้อมเปิดสอนออนไลน์ได้ทันที
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {driveAccount && driveHasToken ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>เชื่อมต่อแล้ว: {driveAccount.email}</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => void onDriveSignIn(false)}
                disabled={driveAuthLoading}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-xs cursor-pointer disabled:opacity-50"
              >
                {driveAuthLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                ) : (
                  <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                )}
                <span>Sign in with Google</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenDriveSettings}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>เปิดดูไฟล์ / ตั้งค่าโฟลเดอร์ Drive</span>
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            {/* Target Folder Display */}
            <div className="lg:col-span-4 space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <FolderOpen className="w-3.5 h-3.5 text-blue-700" />
                <span>โฟลเดอร์ปลายทางบน Google Drive</span>
              </label>
              <div className="border border-slate-200 bg-slate-50 rounded-lg px-3 py-2 text-xs text-slate-700 truncate">
                {driveTargetFolderPath}
              </div>
            </div>

            {/* Custom File Name */}
            <div className="lg:col-span-4 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                ชื่อไฟล์บน Google Drive (เว้นว่างเพื่อใช้ชื่อมาตรฐานอัตโนมัติ)
              </label>
              <input
                type="text"
                value={driveCustomFileName}
                onChange={(e) => setDriveCustomFileName(e.target.value)}
                placeholder={`Week${weekNumber}_Slides_16x9 — ${selectedWeekOption.mainTopic.slice(0, 28)}`}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Format Choice: PPTX vs Google Slides */}
            <div className="lg:col-span-4 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                รูปแบบไฟล์ที่จะบันทึกบน Google Drive
              </label>
              <div className="grid grid-cols-2 border border-slate-300 rounded-lg overflow-hidden text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setDriveUploadMode('pptx')}
                  className={`py-2 px-2.5 cursor-pointer ${
                    driveUploadMode === 'pptx'
                      ? 'bg-blue-700 text-white'
                      : 'bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  ไฟล์ PowerPoint (.pptx)
                </button>
                <button
                  type="button"
                  onClick={() => setDriveUploadMode('gslides')}
                  className={`py-2 px-2.5 cursor-pointer ${
                    driveUploadMode === 'gslides'
                      ? 'bg-blue-700 text-white'
                      : 'bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  แปลงเป็น Google Slides
                </button>
              </div>
            </div>
          </div>

          {/* Upload Actions Row */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => void handleUploadDriveClick({ mode: driveUploadMode })}
              disabled={!data || uploadingDrive || exportingPptx || isGenerating}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 text-xs font-bold cursor-pointer shadow-sm"
            >
              {uploadingDrive ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4" />
              )}
              <span>
                {uploadingDrive
                  ? `กำลังอัปโหลด (${driveUploadPercent}%)...`
                  : driveUploadMode === 'gslides'
                    ? 'อัปโหลดสไลด์ชุดนี้เป็น Google Slides เข้า Drive'
                    : 'อัปโหลดสไลด์ .pptx ชุดนี้เข้า Google Drive'}
              </span>
            </button>

            <input
              ref={localPptxDriveInputRef}
              type="file"
              accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                e.target.value = '';
                if (picked) {
                  void handleUploadDriveClick({ mode: driveUploadMode, localFile: picked });
                }
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => localPptxDriveInputRef.current?.click()}
              disabled={uploadingDrive}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-blue-700" />
              <span>อัปโหลดไฟล์ .pptx จากเครื่องเข้า Google Drive</span>
            </button>

            {!data && (
              <span className="text-xs text-slate-500">
                สร้างสไลด์ 16:9 ก่อน หรือเลือกอัปโหลดไฟล์ .pptx จากเครื่องเข้าโฟลเดอร์รายวิชาได้ทันที
              </span>
            )}
          </div>

          {/* Live Google Drive Upload Progress Bar */}
          {uploadingDrive && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-blue-900">
                <span className="flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                  {driveUploadStatus || 'กำลังอัปโหลดไฟล์เข้า Google Drive...'}
                </span>
                <span>{driveUploadPercent}%</span>
              </div>
              <div className="w-full h-2 bg-blue-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-700 transition-all duration-300"
                  style={{ width: `${Math.max(5, driveUploadPercent)}%` }}
                />
              </div>
            </div>
          )}

          {driveUploadSuccessMsg && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs font-semibold text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{driveUploadSuccessMsg}</span>
            </div>
          )}

          {driveUploadError && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{driveUploadError}</span>
            </div>
          )}

          {/* Uploaded Stage 6 Drive Files List */}
          {stage6DriveRecords.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="text-xs font-bold text-slate-800">
                ไฟล์สไลด์สัปดาห์ที่ {weekNumber} ที่อัปโหลดเข้า Google Drive แล้ว ({stage6DriveRecords.length} ไฟล์)
              </div>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                {stage6DriveRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className="px-3.5 py-2.5 bg-white flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="font-semibold text-slate-900 truncate flex items-center gap-2">
                        <span>{rec.name}</span>
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 shrink-0">
                          {rec.fileFormat === 'gslides' ? 'Google Slides' : 'PPTX'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        โฟลเดอร์: {rec.folderPath} · บันทึกเมื่อ{' '}
                        {new Date(rec.savedAt).toLocaleString('th-TH')}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={rec.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 hover:bg-blue-100 font-semibold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>เปิดใน Drive</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteRecord(rec)}
                        disabled={deletingRecordId === rec.id}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {deletingRecordId === rec.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        <span>ลบ</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Modal before Deleting a Google Drive File */}
      {pendingDeleteRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="space-y-1">
              <h4 className="text-base font-bold text-slate-900">
                ยืนยันการลบไฟล์สไลด์บน Google Drive
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                คุณต้องการลบไฟล์{' '}
                <strong className="text-slate-900">&quot;{pendingDeleteRecord.name}&quot;</strong>{' '}
                ออกจากประวัติในระบบเท่านั้น หรือลบไฟล์ต้นฉบับบน Google Drive ด้วย?
              </p>
            </div>
            <div className="flex flex-col sm:flex-row justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteRecord(null)}
                disabled={Boolean(deletingRecordId)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteDriveRecord(false)}
                disabled={Boolean(deletingRecordId)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-100 text-xs font-semibold text-slate-800 hover:bg-slate-200 cursor-pointer"
              >
                ลบเฉพาะประวัติในแอป
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteDriveRecord(true)}
                disabled={Boolean(deletingRecordId)}
                className="px-3.5 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                {deletingRecordId ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                <span>ยืนยันลบไฟล์บน Google Drive</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
