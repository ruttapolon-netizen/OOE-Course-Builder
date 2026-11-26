import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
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
  ListOrdered,
  Loader2,
  Mic,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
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
  buildScaledOutlineSections,
  SLIDE_OUTLINE_TEMPLATES,
  SLIDE_THEME_PRESETS,
  STAGE6_BODY_FONT_SIZE_PT,
  STAGE6_MAX_SLIDES,
  STAGE6_MIN_SLIDES,
  type Cc0ImageCandidate,
  type DriveSavedRecord,
  type SlideDesignConfig,
  type SlideFontFamily,
  type SlideItem,
  type SlideLayoutType,
  type SlideOutlineSection,
  type SlideOutlineTemplateId,
  type SlidePhaseType,
  type SlideThemeConfig,
  type SlideThemePresetId,
  type Stage6ParsedWeekOption,
  type Stage6SlidesData,
} from '../types/studio';
import { fetchApiJson, pollApiJob } from '../utils/apiClient';
import type { GoogleAccountProfile } from '../utils/googleDriveDocs';

export interface Stage6GenerateRequest {
  weekNumber: number;
  designConfig: SlideDesignConfig;
  customWeekTitle?: string;
  customSubtopics?: string[];
  customSourceText?: string;
}

export interface Stage6OutlineGenerateRequest {
  weekNumber: number;
  targetSlideCount: number;
  outlineTemplateId: SlideOutlineTemplateId;
  customWeekTitle?: string;
  customSubtopics?: string[];
  customSourceText?: string;
  audience?: string;
  bloomLevels?: string[];
  onStage?: (msg: string) => void;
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
  onGenerateOutline?: (req: Stage6OutlineGenerateRequest) => Promise<SlideOutlineSection[]>;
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
  { id: 'card-grid', label: 'การ์ดสรุป (Card Grid)' },
  { id: 'process-steps', label: 'ขั้นตอนปฏิบัติ (Steps)' },
  { id: 'dark-focus', label: 'เน้นประเด็นพื้นเข้ม (Dark)' },
];

const OUTLINE_TEMPLATE_ORDER: SlideOutlineTemplateId[] = [
  'academic-obe',
  'tech-seminar',
  'corporate-gray',
  'standard-4phase',
];

const SLIDE_COUNT_PRESETS = [15, 25, 35, 50, 70, 90];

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

function clampStage6SlideCount(n: number): number {
  const num = Number.isFinite(n) ? Math.round(n) : 26;
  return Math.min(STAGE6_MAX_SLIDES, Math.max(STAGE6_MIN_SLIDES, num));
}

function scaleSectionsPreservingContent(
  sections: SlideOutlineSection[],
  targetTotal: number
): SlideOutlineSection[] {
  const safeTotal = clampStage6SlideCount(targetTotal);
  if (!sections || sections.length === 0) {
    return buildScaledOutlineSections('academic-obe', safeTotal);
  }
  const cloned = sections.map((s) => ({
    ...s,
    slideCount: Math.max(1, Math.round(Number(s.slideCount) || 1)),
  }));
  if (cloned.length >= safeTotal) {
    return cloned.slice(0, safeTotal).map((s) => ({ ...s, slideCount: 1 }));
  }

  const totalCurrent = cloned.reduce((sum, s) => sum + s.slideCount, 0) || cloned.length;
  const raw = cloned.map((s) => Math.max(1, Math.round((s.slideCount / totalCurrent) * safeTotal)));
  let diff = safeTotal - raw.reduce((a, b) => a + b, 0);

  let guard = 0;
  while (diff !== 0 && guard < 200) {
    guard += 1;
    if (diff > 0) {
      let bestIdx = cloned.length > 2 ? 2 : 0;
      let bestScore = -1;
      for (let i = 0; i < cloned.length; i++) {
        const bonus = cloned[i].phase === 'Core Content' ? 2 : 0;
        const score = cloned[i].slideCount + bonus - raw[i] * 0.25;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      raw[bestIdx] += 1;
      diff -= 1;
    } else {
      let maxIdx = -1;
      let maxVal = 1;
      for (let i = 0; i < raw.length; i++) {
        if (raw[i] > maxVal) {
          maxVal = raw[i];
          maxIdx = i;
        }
      }
      if (maxIdx < 0) break;
      raw[maxIdx] -= 1;
      diff += 1;
    }
  }

  return cloned.map((s, idx) => ({ ...s, slideCount: Math.max(1, raw[idx] || 1) }));
}

function parsePreviewCard(line: string, fallbackHeading: string): { heading: string; body: string } {
  const cleaned = String(line || '').trim();
  const match = cleaned.match(/^([^:–—|]{2,48})[:–—|]\s*(.+)$/);
  if (match) {
    return { heading: match[1].trim(), body: match[2].trim() };
  }
  return { heading: fallbackHeading, body: cleaned };
}

function parsePreviewStep(
  line: string,
  index: number
): { stepTag: string; badge: string; body: string } {
  const cleaned = String(line || '').trim();
  const timeMatch = cleaned.match(/(\d+\s*(?:นาที|min))/i);
  const badge = timeMatch ? timeMatch[1] : `ขั้นที่ ${index + 1}`;
  const withoutStepPrefix = cleaned.replace(/^(?:STEP\s*\d+|ขั้นตอนที่\s*\d+|\d+[.)])\s*[:\-–]?\s*/i, '');
  const body = timeMatch
    ? withoutStepPrefix.replace(timeMatch[0], '').replace(/\(\s*\)/g, '').replace(/^[:\-–\s]+/, '').trim()
    : withoutStepPrefix;
  return {
    stepTag: `STEP ${index + 1}`,
    badge,
    body: body || cleaned,
  };
}

function OutlineTemplateMiniPreview({ templateId }: { templateId: SlideOutlineTemplateId }) {
  if (templateId === 'academic-obe') {
    return (
      <div className="w-full h-14 rounded-md bg-white border border-slate-200 overflow-hidden relative flex flex-col justify-between p-1.5">
        <div className="flex items-center justify-between gap-1.5 flex-1">
          <div className="space-y-1 flex-1">
            <div className="h-1.5 w-10 rounded-full bg-amber-100 border border-amber-400" />
            <div className="h-2 w-14 rounded-sm bg-slate-800" />
            <div className="h-1 w-11 rounded-sm bg-slate-300" />
          </div>
          <div className="relative w-10 h-8 shrink-0">
            <div className="absolute -top-0.5 -right-0.5 w-9 h-7 rounded-sm bg-amber-400" />
            <div className="absolute bottom-0 left-0 w-9 h-7 rounded-sm bg-sky-600/80 border border-white" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-0.5 h-1.5 mt-1">
          <div className="bg-amber-400 rounded-l-sm" />
          <div className="bg-cyan-500" />
          <div className="bg-sky-600 rounded-r-sm" />
        </div>
      </div>
    );
  }
  if (templateId === 'tech-seminar') {
    return (
      <div className="w-full h-14 rounded-md bg-[#F4F8FF] border border-blue-200 overflow-hidden p-1.5 flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <div className="h-1.5 w-14 rounded-sm bg-[#0B4A8B]" />
          <div className="w-2.5 h-2.5 rounded-full bg-[#0A2540]" />
        </div>
        <div className="grid grid-cols-3 gap-1 flex-1 items-center mt-1">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-7 rounded-sm bg-white border border-blue-200 overflow-hidden">
              <div className="h-2 bg-[#0B4A8B]" />
              <div className="p-0.5 space-y-0.5">
                <div className="h-1 w-full bg-slate-200 rounded-xs" />
                <div className="h-1 w-2/3 bg-slate-200 rounded-xs" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (templateId === 'corporate-gray') {
    return (
      <div className="w-full h-14 rounded-md bg-white border border-slate-300 overflow-hidden relative flex flex-col justify-between">
        <div className="h-2.5 w-full bg-slate-100 border-b border-slate-200 px-1.5 flex items-center">
          <div className="h-1 w-10 bg-slate-500 rounded-xs" />
        </div>
        <div className="grid grid-cols-4 flex-1">
          <div className="bg-[#5F6B7A]" />
          <div className="bg-[#7C8794]" />
          <div className="bg-[#5F6B7A]" />
          <div className="bg-[#7C8794]" />
        </div>
        <div className="h-2 bg-white flex items-center">
          <div className="w-5 h-2 bg-[#5F6B7A] rounded-tr-sm" />
        </div>
      </div>
    );
  }
  return (
    <div className="w-full h-14 rounded-md bg-white border border-slate-200 overflow-hidden flex flex-col">
      <div className="h-3.5 bg-[#EFF6FF] border-b-2 border-[#0284C7] px-1.5 flex items-center">
        <div className="h-1.5 w-14 rounded-xs bg-[#1E3A8A]" />
      </div>
      <div className="flex-1 grid grid-cols-12 gap-1 p-1.5 items-center">
        <div className="col-span-5 space-y-1">
          <div className="h-1 w-full bg-slate-300 rounded-xs" />
          <div className="h-1 w-4/5 bg-slate-300 rounded-xs" />
          <div className="h-1 w-3/4 bg-slate-300 rounded-xs" />
        </div>
        <div className="col-span-7 h-full rounded-sm bg-blue-100 border border-blue-200" />
      </div>
    </div>
  );
}

function getDefaultDesignConfig(slideCount: number): SlideDesignConfig {
  const safeCount = clampStage6SlideCount(slideCount || 26);
  const templateId: SlideOutlineTemplateId = 'academic-obe';
  const presetId = SLIDE_OUTLINE_TEMPLATES[templateId].defaultThemePreset;
  const preset = SLIDE_THEME_PRESETS[presetId];
  return {
    audience: 'Gen Z ปริญญาตรี ปี 1',
    languageStyle: SLIDE_LANGUAGE_STYLE_PRESETS[0],
    bloomLevels: [...DEFAULT_SLIDE_BLOOM_LEVELS],
    durationMinutes: 90,
    targetSlideCount: safeCount,
    outlineTemplateId: templateId,
    outlineSections: buildScaledOutlineSections(templateId, safeCount),
    bodyFontSizePt: STAGE6_BODY_FONT_SIZE_PT,
    theme: {
      presetId,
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
  onGenerateOutline,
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
  const [designConfig, setDesignConfig] = useState<SlideDesignConfig>(() => {
    if (data?.designConfig) {
      const safeCount = clampStage6SlideCount(
        data.designConfig.targetSlideCount || targetSlideCount || 26
      );
      const tplId: SlideOutlineTemplateId =
        data.designConfig.outlineTemplateId &&
        data.designConfig.outlineTemplateId in SLIDE_OUTLINE_TEMPLATES
          ? data.designConfig.outlineTemplateId
          : 'academic-obe';
      const existingSections =
        Array.isArray(data.designConfig.outlineSections) &&
        data.designConfig.outlineSections.length > 0
          ? data.designConfig.outlineSections.map((s) => ({ ...s }))
          : buildScaledOutlineSections(tplId, safeCount);
      return {
        ...data.designConfig,
        targetSlideCount: safeCount,
        outlineTemplateId: tplId,
        outlineSections: existingSections,
        bodyFontSizePt: data.designConfig.bodyFontSizePt || STAGE6_BODY_FONT_SIZE_PT,
        languageStyle: data.designConfig.languageStyle || SLIDE_LANGUAGE_STYLE_PRESETS[0],
        bloomLevels:
          Array.isArray(data.designConfig.bloomLevels) && data.designConfig.bloomLevels.length > 0
            ? [...data.designConfig.bloomLevels]
            : [...DEFAULT_SLIDE_BLOOM_LEVELS],
        theme: { ...data.designConfig.theme },
      };
    }
    return getDefaultDesignConfig(targetSlideCount || 26);
  });

  // Slide Count free-typing string state + Outline Editor state
  const [slideCountInput, setSlideCountInput] = useState<string>(() =>
    String(clampStage6SlideCount(data?.designConfig?.targetSlideCount || targetSlideCount || 26))
  );
  const [outlineEditorOpen, setOutlineEditorOpen] = useState<boolean>(
    () => !data || data.slides.length === 0
  );
  const [isDraftingOutline, setIsDraftingOutline] = useState(false);
  const [outlineDraftMsg, setOutlineDraftMsg] = useState('');
  const [outlineDraftError, setOutlineDraftError] = useState<string | null>(null);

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
      const safeCount = clampStage6SlideCount(
        data.designConfig.targetSlideCount || data.slides.length || targetSlideCount || 26
      );
      const tplId: SlideOutlineTemplateId =
        data.designConfig.outlineTemplateId &&
        data.designConfig.outlineTemplateId in SLIDE_OUTLINE_TEMPLATES
          ? data.designConfig.outlineTemplateId
          : 'academic-obe';
      const existingSections =
        Array.isArray(data.designConfig.outlineSections) &&
        data.designConfig.outlineSections.length > 0
          ? data.designConfig.outlineSections.map((s) => ({ ...s }))
          : buildScaledOutlineSections(tplId, safeCount);
      setDesignConfig({
        ...data.designConfig,
        targetSlideCount: safeCount,
        outlineTemplateId: tplId,
        outlineSections: existingSections,
        bodyFontSizePt: data.designConfig.bodyFontSizePt || STAGE6_BODY_FONT_SIZE_PT,
        languageStyle: data.designConfig.languageStyle || SLIDE_LANGUAGE_STYLE_PRESETS[0],
        bloomLevels:
          Array.isArray(data.designConfig.bloomLevels) && data.designConfig.bloomLevels.length > 0
            ? [...data.designConfig.bloomLevels]
            : [...DEFAULT_SLIDE_BLOOM_LEVELS],
        theme: { ...data.designConfig.theme },
      });
      setSlideCountInput(String(safeCount));
    }
    setActiveSlideIndex(0);
    setCc0PickerOpen(false);
    setDriveUploadSuccessMsg(null);
    setDriveUploadError(null);
    setOutlineDraftError(null);
  }, [data?.generatedAt, weekNumber]);

  const activeTemplateId: SlideOutlineTemplateId =
    designConfig.outlineTemplateId &&
    designConfig.outlineTemplateId in SLIDE_OUTLINE_TEMPLATES
      ? designConfig.outlineTemplateId
      : 'academic-obe';

  const outlineSections: SlideOutlineSection[] = useMemo(() => {
    if (Array.isArray(designConfig.outlineSections) && designConfig.outlineSections.length > 0) {
      return designConfig.outlineSections;
    }
    return buildScaledOutlineSections(activeTemplateId, designConfig.targetSlideCount || 26);
  }, [designConfig.outlineSections, activeTemplateId, designConfig.targetSlideCount]);

  const outlineTotalSlides = useMemo(
    () => outlineSections.reduce((sum, s) => sum + Math.max(1, Number(s.slideCount) || 1), 0),
    [outlineSections]
  );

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
      const nextConfig: SlideDesignConfig = {
        ...prev,
        bodyFontSizePt: prev.bodyFontSizePt || STAGE6_BODY_FONT_SIZE_PT,
        theme: nextTheme,
      };
      if (data) {
        onChange({
          ...data,
          designConfig: nextConfig,
          themeNote: `${nextTheme.presetId} · ฟอนต์ ${nextTheme.fontFamily} (${STAGE6_BODY_FONT_SIZE_PT}pt) · 16:9 Widescreen`,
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

  const applyTargetSlideCount = (nextCount: number) => {
    const safe = clampStage6SlideCount(nextCount);
    setSlideCountInput(String(safe));
    setDesignConfig((prev) => {
      const currentSections =
        Array.isArray(prev.outlineSections) && prev.outlineSections.length > 0
          ? prev.outlineSections
          : buildScaledOutlineSections(prev.outlineTemplateId || 'academic-obe', safe);
      const scaled = scaleSectionsPreservingContent(currentSections, safe);
      return {
        ...prev,
        targetSlideCount: safe,
        outlineSections: scaled,
        bodyFontSizePt: STAGE6_BODY_FONT_SIZE_PT,
      };
    });
    onChangeTargetSlideCount(safe);
  };

  const applyOutlineTemplate = (templateId: SlideOutlineTemplateId) => {
    const tpl = SLIDE_OUTLINE_TEMPLATES[templateId];
    const preset = SLIDE_THEME_PRESETS[tpl.defaultThemePreset];
    setOutlineDraftError(null);
    setDesignConfig((prev) => {
      const safeCount = clampStage6SlideCount(prev.targetSlideCount || 26);
      const nextSections = buildScaledOutlineSections(templateId, safeCount);
      const nextTheme: SlideThemeConfig = {
        ...prev.theme,
        presetId: tpl.defaultThemePreset,
        primaryHex: preset.primaryHex,
        accentHex: preset.accentHex,
        bgHex: preset.bgHex,
        surfaceHex: preset.surfaceHex,
        textHex: preset.textHex,
      };
      const nextConfig: SlideDesignConfig = {
        ...prev,
        outlineTemplateId: templateId,
        outlineSections: nextSections,
        bodyFontSizePt: STAGE6_BODY_FONT_SIZE_PT,
        theme: nextTheme,
      };
      if (data) {
        onChange({
          ...data,
          designConfig: nextConfig,
          themeNote: `${tpl.shortName} · ฟอนต์ ${nextTheme.fontFamily} (${STAGE6_BODY_FONT_SIZE_PT}pt) · 16:9 Widescreen`,
        });
      }
      return nextConfig;
    });
  };

  const commitOutlineSections = (nextSections: SlideOutlineSection[], syncCount = true) => {
    const cleaned = nextSections.map((s) => ({
      ...s,
      slideCount: Math.max(1, Math.min(STAGE6_MAX_SLIDES, Math.round(Number(s.slideCount) || 1))),
    }));
    const sum = cleaned.reduce((acc, s) => acc + s.slideCount, 0);
    setDesignConfig((prev) => {
      const nextTarget = syncCount ? clampStage6SlideCount(sum) : prev.targetSlideCount;
      const nextConfig: SlideDesignConfig = {
        ...prev,
        targetSlideCount: nextTarget,
        outlineSections: cleaned,
        bodyFontSizePt: STAGE6_BODY_FONT_SIZE_PT,
      };
      if (data) {
        onChange({ ...data, designConfig: nextConfig });
      }
      return nextConfig;
    });
    if (syncCount) {
      const clamped = clampStage6SlideCount(sum);
      setSlideCountInput(String(clamped));
      onChangeTargetSlideCount(clamped);
    }
  };

  const updateOutlineSection = (sectionId: string, patch: Partial<SlideOutlineSection>) => {
    const isCountPatch = patch.slideCount !== undefined;
    let next = outlineSections.map((s) => (s.id === sectionId ? { ...s, ...patch } : s));
    if (isCountPatch) {
      const otherSum = next
        .filter((s) => s.id !== sectionId)
        .reduce((acc, s) => acc + Math.max(1, s.slideCount), 0);
      const maxForThis = Math.max(1, STAGE6_MAX_SLIDES - otherSum);
      next = next.map((s) =>
        s.id === sectionId
          ? { ...s, slideCount: Math.max(1, Math.min(maxForThis, Math.round(Number(patch.slideCount) || 1))) }
          : s
      );
    }
    commitOutlineSections(next, isCountPatch);
  };

  const addOutlineSection = () => {
    if (outlineSections.length >= STAGE6_MAX_SLIDES) return;
    let baseSections = outlineSections.map((s) => ({ ...s }));
    const currentSum = baseSections.reduce((acc, s) => acc + s.slideCount, 0);
    let addedCount = currentSum + 2 <= STAGE6_MAX_SLIDES ? 2 : currentSum + 1 <= STAGE6_MAX_SLIDES ? 1 : 0;
    if (addedCount === 0) {
      // Borrow 1 slide from the largest section so total stays <= 90
      let maxIdx = -1;
      let maxVal = 1;
      baseSections.forEach((s, i) => {
        if (s.slideCount > maxVal) {
          maxVal = s.slideCount;
          maxIdx = i;
        }
      });
      if (maxIdx < 0) return;
      baseSections[maxIdx] = { ...baseSections[maxIdx], slideCount: baseSections[maxIdx].slideCount - 1 };
      addedCount = 1;
    }
    const newSec: SlideOutlineSection = {
      id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: `หัวข้อเพิ่มเติม ${baseSections.length + 1}`,
      phase: 'Core Content',
      slideCount: addedCount,
      recommendedLayout: 'two-column',
      description: 'ระบุประเด็นหลักหรือกิจกรรมที่ต้องการนำเสนอในส่วนนี้',
    };
    commitOutlineSections([...baseSections, newSec], true);
  };

  const removeOutlineSection = (sectionId: string) => {
    if (outlineSections.length <= 1) return;
    const next = outlineSections.filter((s) => s.id !== sectionId);
    commitOutlineSections(next, true);
  };

  const moveOutlineSection = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= outlineSections.length) return;
    const next = [...outlineSections];
    const [item] = next.splice(index, 1);
    next.splice(targetIdx, 0, item);
    commitOutlineSections(next, false);
  };

  const rescaleOutlineToTarget = () => {
    const safe = clampStage6SlideCount(designConfig.targetSlideCount || 26);
    const scaled = scaleSectionsPreservingContent(outlineSections, safe);
    commitOutlineSections(scaled, true);
  };

  const resetOutlineToTemplate = () => {
    const safe = clampStage6SlideCount(designConfig.targetSlideCount || 26);
    const fresh = buildScaledOutlineSections(activeTemplateId, safe);
    setOutlineDraftError(null);
    commitOutlineSections(fresh, true);
  };

  const handleAiDraftOutline = async () => {
    if (!onGenerateOutline || isDraftingOutline) return;
    setIsDraftingOutline(true);
    setOutlineDraftError(null);
    setOutlineDraftMsg('กำลังให้ AI ออกแบบโครงร่าง Outline ตามหัวข้อสัปดาห์นี้...');
    try {
      const safeCount = clampStage6SlideCount(designConfig.targetSlideCount || 26);
      const generated = await onGenerateOutline({
        weekNumber: selectedWeekOption.weekNumber,
        targetSlideCount: safeCount,
        outlineTemplateId: activeTemplateId,
        customWeekTitle: selectedWeekOption.mainTopic,
        customSubtopics: selectedWeekOption.subtopics,
        customSourceText: customParsedDoc
          ? `${customParsedDoc.courseTitle}\n\n${customParsedDoc.extractedSummary}`
          : pastedText.trim() || undefined,
        audience: designConfig.audience,
        bloomLevels: designConfig.bloomLevels,
        onStage: setOutlineDraftMsg,
      });
      if (Array.isArray(generated) && generated.length > 0) {
        commitOutlineSections(generated, true);
      }
    } catch (err) {
      setOutlineDraftError(
        err instanceof Error ? err.message : 'ไม่สามารถร่างโครงร่างสไลด์อัตโนมัติได้'
      );
    } finally {
      setIsDraftingOutline(false);
      setOutlineDraftMsg('');
    }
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

      const startJson = await fetchApiJson<{
        jobId?: string;
        stage?: string;
        error?: string;
      }>(
        '/api/studio/stage6-parse-source',
        {
          method: 'POST',
          body: formData,
        },
        'ไม่สามารถเริ่มวิเคราะห์เอกสารได้',
        {
          onRetry: (attempt, max) => {
            setParseStageMsg(`กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่อัตโนมัติ (${attempt}/${max})...`);
          },
        }
      );
      if (!startJson.jobId) {
        throw new Error(startJson.error || 'ไม่สามารถเริ่มวิเคราะห์เอกสารได้');
      }

      if (startJson.stage) setParseStageMsg(startJson.stage);

      const polled = await pollApiJob<{
        courseTitle: string;
        extractedSummary: string;
        weeks: Stage6ParsedWeekOption[];
      }>(startJson.jobId, {
        onStageUpdate: setParseStageMsg,
        fallbackError: 'ไม่สามารถตรวจสอบสถานะการวิเคราะห์เอกสารได้',
        maxPolls: 180,
        intervalMs: 1500,
      });

      setCustomParsedDoc(polled.data);
      if (polled.data.weeks.length > 0) {
        onSelectWeek(polled.data.weeks[0].weekNumber);
      }
      setSourcePanelOpen(false);
      return;
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'ไม่สามารถวิเคราะห์เอกสารได้');
    } finally {
      setIsParsingSource(false);
      setParseStageMsg('');
    }
  };

  // Trigger Stage 6 AI Slide Generation
  const handleTriggerGenerate = () => {
    const desiredCount = clampStage6SlideCount(
      outlineTotalSlides >= STAGE6_MIN_SLIDES && outlineTotalSlides <= STAGE6_MAX_SLIDES
        ? outlineTotalSlides
        : designConfig.targetSlideCount || 26
    );
    const normalizedSections = scaleSectionsPreservingContent(outlineSections, desiredCount);
    const finalConfig: SlideDesignConfig = {
      ...designConfig,
      targetSlideCount: desiredCount,
      outlineTemplateId: activeTemplateId,
      outlineSections: normalizedSections,
      bodyFontSizePt: STAGE6_BODY_FONT_SIZE_PT,
    };
    setDesignConfig(finalConfig);
    setSlideCountInput(String(desiredCount));
    onChangeTargetSlideCount(desiredCount);

    const req: Stage6GenerateRequest = {
      weekNumber: selectedWeekOption.weekNumber,
      designConfig: finalConfig,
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
      const json = await fetchApiJson<{ images?: Cc0ImageCandidate[]; error?: string }>(
        `/api/studio/stage6-cc0-search?q=${encodeURIComponent(q)}&limit=12`,
        { method: 'GET' },
        'ไม่สามารถค้นหารูปภาพ CC0 ได้'
      );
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
            เลือกโครงร่าง Outline ได้ 4 ต้นแบบ · กำหนดได้สูงสุด {STAGE6_MAX_SLIDES} สไลด์ · ตัวหนังสือเนื้อหาอ่านขนาด {STAGE6_BODY_FONT_SIZE_PT} pt (คงขนาดหัวข้อเดิม) · สลับเลย์เอาต์ 8 รูปแบบแล้วดาวน์โหลด .pptx ได้ทันที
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

              {/* Duration & Slide Count (5-90 slides) */}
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
                    จำนวนหน้าสไลด์ ({STAGE6_MIN_SLIDES}–{STAGE6_MAX_SLIDES} หน้า)
                  </label>
                  <input
                    type="number"
                    min={STAGE6_MIN_SLIDES}
                    max={STAGE6_MAX_SLIDES}
                    value={slideCountInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setSlideCountInput(raw);
                      const parsed = Number(raw);
                      if (
                        raw.trim() !== '' &&
                        Number.isFinite(parsed) &&
                        parsed >= STAGE6_MIN_SLIDES &&
                        parsed <= STAGE6_MAX_SLIDES
                      ) {
                        applyTargetSlideCount(parsed);
                      }
                    }}
                    onBlur={() => {
                      const parsed = Number(slideCountInput);
                      applyTargetSlideCount(
                        Number.isFinite(parsed) && slideCountInput.trim() !== ''
                          ? parsed
                          : designConfig.targetSlideCount || 26
                      );
                    }}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                <div className="flex flex-wrap items-center gap-1">
                  {SLIDE_COUNT_PRESETS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => applyTargetSlideCount(n)}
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

              {/* Outline Template Selector (Based on User Sample Decks) */}
              <div className="space-y-2 pt-1 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <ListOrdered className="w-3.5 h-3.5 text-blue-700" />
                    <span>ต้นแบบโครงร่างสไลด์ (Slide Outline)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setOutlineEditorOpen((v) => !v)}
                    className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    {outlineEditorOpen ? 'ซ่อนตัวแก้ Outline' : 'ปรับแก้ Outline'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {OUTLINE_TEMPLATE_ORDER.map((tplId) => {
                    const tpl = SLIDE_OUTLINE_TEMPLATES[tplId];
                    const selected = activeTemplateId === tplId;
                    return (
                      <button
                        key={tplId}
                        type="button"
                        onClick={() => applyOutlineTemplate(tplId)}
                        className={`p-2 rounded-lg border text-left transition-all cursor-pointer space-y-1.5 relative ${
                          selected
                            ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <OutlineTemplateMiniPreview templateId={tplId} />
                        <div>
                          <div className="text-[11px] font-bold text-slate-900 leading-tight flex items-center justify-between gap-1">
                            <span className="truncate">{tpl.shortName}</span>
                            {selected && <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
                          </div>
                          <div className="text-[10px] text-slate-500 line-clamp-2 mt-0.5 leading-snug">
                            {tpl.description}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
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
                <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 flex items-center justify-between">
                  <span>ขนาดตัวหนังสือเนื้อหาอ่าน</span>
                  <strong className="text-blue-800">{STAGE6_BODY_FONT_SIZE_PT} pt (คงขนาดหัวข้อเดิม)</strong>
                </div>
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

        {/* ================= RIGHT COLUMN: OUTLINE EDITOR + LIVE 16:9 PREVIEW & EDITOR ================= */}
        <div className="xl:col-span-8 space-y-4">
          {/* INTERACTIVE SLIDE OUTLINE EDITOR PANEL */}
          {(outlineEditorOpen || !data || slides.length === 0) && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <ListOrdered className="w-4 h-4 text-blue-700" />
                    <span>โครงร่างสไลด์ (Outline) — {SLIDE_OUTLINE_TEMPLATES[activeTemplateId].name}</span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    {SLIDE_OUTLINE_TEMPLATES[activeTemplateId].sourceLabel} · ปรับแก้ เพิ่ม ลบ หรือจัดลำดับหัวข้อก่อนสร้างสไลด์ได้ตามต้องการ
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`px-2.5 py-1 rounded-md text-xs font-bold tabular-nums border ${
                      outlineTotalSlides >= STAGE6_MIN_SLIDES &&
                      outlineTotalSlides <= STAGE6_MAX_SLIDES
                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                        : 'bg-amber-50 text-amber-800 border-amber-300'
                    }`}
                  >
                    รวม {outlineTotalSlides} / {STAGE6_MAX_SLIDES} สไลด์
                  </span>
                  {data && slides.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setOutlineEditorOpen(false)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 cursor-pointer"
                      title="ซ่อนหน้าต่างโครงร่าง"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="p-4 space-y-3">
                {/* Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {onGenerateOutline && (
                      <button
                        type="button"
                        onClick={() => void handleAiDraftOutline()}
                        disabled={isDraftingOutline || isGenerating || !canGenerate}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 text-xs font-semibold cursor-pointer"
                      >
                        {isDraftingOutline ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isDraftingOutline
                            ? outlineDraftMsg || 'กำลังร่าง Outline...'
                            : 'ให้ AI ปรับหัวข้อ Outline ตามสัปดาห์นี้'}
                        </span>
                      </button>
                    )}

                    {outlineTotalSlides !== designConfig.targetSlideCount && (
                      <button
                        type="button"
                        onClick={rescaleOutlineToTarget}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 text-xs font-semibold cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>จัดสัดส่วนให้ตรง {designConfig.targetSlideCount} หน้า</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={resetOutlineToTemplate}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>รีเซ็ตตามต้นแบบ</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={addOutlineSection}
                    disabled={outlineSections.length >= STAGE6_MAX_SLIDES}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มหัวข้อใน Outline</span>
                  </button>
                </div>

                {outlineDraftError && (
                  <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{outlineDraftError}</span>
                  </div>
                )}

                {/* Editable Outline Section Rows */}
                <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                  {outlineSections.map((sec, idx) => (
                    <div
                      key={sec.id}
                      className="border border-slate-200 rounded-lg p-2.5 bg-slate-50/50 hover:bg-white transition-colors space-y-2"
                    >
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                        <div className="md:col-span-5 flex items-center gap-1.5">
                          <div className="flex flex-col shrink-0">
                            <button
                              type="button"
                              onClick={() => moveOutlineSection(idx, -1)}
                              disabled={idx === 0}
                              className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-25 cursor-pointer"
                              title="เลื่อนขึ้น"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveOutlineSection(idx, 1)}
                              disabled={idx === outlineSections.length - 1}
                              className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-25 cursor-pointer"
                              title="เลื่อนลง"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                          <span className="w-5 h-5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                            {idx + 1}
                          </span>
                          <input
                            type="text"
                            value={sec.title}
                            onChange={(e) => updateOutlineSection(sec.id, { title: e.target.value })}
                            placeholder="ชื่อหัวข้อ/ช่วงใน Outline..."
                            className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs font-semibold text-slate-900 bg-white"
                          />
                        </div>

                        <div className="md:col-span-3">
                          <select
                            value={sec.recommendedLayout}
                            onChange={(e) =>
                              updateOutlineSection(sec.id, {
                                recommendedLayout: e.target.value as SlideLayoutType,
                              })
                            }
                            className="w-full border border-slate-300 rounded-md px-2 py-1 text-[11px] bg-white text-slate-700"
                          >
                            {LAYOUT_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="md:col-span-2">
                          <select
                            value={sec.phase}
                            onChange={(e) =>
                              updateOutlineSection(sec.id, {
                                phase: e.target.value as SlidePhaseType,
                              })
                            }
                            className="w-full border border-slate-300 rounded-md px-1.5 py-1 text-[11px] bg-white text-slate-700"
                          >
                            {PHASE_OPTIONS.map((ph) => (
                              <option key={ph} value={ph}>
                                {ph}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="md:col-span-2 flex items-center gap-1.5 justify-end">
                          <input
                            type="number"
                            min={1}
                            max={STAGE6_MAX_SLIDES}
                            value={sec.slideCount}
                            onChange={(e) =>
                              updateOutlineSection(sec.id, {
                                slideCount: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="w-14 border border-slate-300 rounded-md px-1.5 py-1 text-xs font-bold text-slate-900 text-center bg-white tabular-nums"
                            title="จำนวนสไลด์ในหัวข้อนี้"
                          />
                          <span className="text-[11px] text-slate-500 shrink-0">หน้า</span>
                          <button
                            type="button"
                            onClick={() => removeOutlineSection(sec.id)}
                            disabled={outlineSections.length <= 1}
                            className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                            title="ลบหัวข้อนี้"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={sec.description}
                        onChange={(e) =>
                          updateOutlineSection(sec.id, { description: e.target.value })
                        }
                        placeholder="รายละเอียดเนื้อหาหรือจุดเน้นในหัวข้อนี้..."
                        className="w-full border border-slate-200 rounded-md px-2.5 py-1 text-[11px] text-slate-600 bg-white"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {!data || slides.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center mx-auto text-blue-700">
                <LayoutTemplate className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-lg mx-auto">
                <h3 className="text-lg font-bold text-slate-900">
                  พร้อมสร้างสไลด์ 16:9 สำหรับสัปดาห์ที่ {selectedWeekOption.weekNumber}
                </h3>
                <p className="text-sm text-slate-600">
                  หัวข้อ: <strong className="text-slate-900">{selectedWeekOption.mainTopic}</strong>
                </p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  เลือกต้นแบบ Outline ด้านซ้าย ปรับแก้หัวข้อและจำนวนหน้าได้สูงสุด {STAGE6_MAX_SLIDES} หน้า แล้วกดปุ่ม &quot;สร้างสไลด์ 16:9 พร้อมภาพ CC0&quot; โดยตัวหนังสือเนื้อหาอ่านจะเป็นขนาด {STAGE6_BODY_FONT_SIZE_PT} pt อัตโนมัติ
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-w-2xl mx-auto pt-1 text-left text-xs">
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
                  <div className="font-bold text-blue-800">4 ต้นแบบ Outline</div>
                  <div className="text-slate-600 mt-0.5">วิชาการ · สัมมนา · เทาเรียบหรู · 4 ช่วง</div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
                  <div className="font-bold text-blue-800">สูงสุด {STAGE6_MAX_SLIDES} สไลด์</div>
                  <div className="text-slate-600 mt-0.5">แบ่งสร้างอัตโนมัติครบทุกหัวข้อ</div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
                  <div className="font-bold text-blue-800">เนื้อหาอ่าน {STAGE6_BODY_FONT_SIZE_PT} pt</div>
                  <div className="text-slate-600 mt-0.5">คมชัด อ่านง่าย คงขนาดหัวข้อเดิม</div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
                  <div className="font-bold text-blue-800">ส่งออก .pptx ทันที</div>
                  <div className="text-slate-600 mt-0.5">พร้อมภาพ CC0 และ Speaker Notes</div>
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
                    {slides.length} สไลด์ · {data.totalDurationMinutes} นาที · เนื้อหา {STAGE6_BODY_FONT_SIZE_PT} pt
                  </span>
                  <span className="text-slate-500 hidden sm:inline">
                    Intro ({deckPhaseCounts['Intro & Hook']}) · Core ({deckPhaseCounts['Core Content']}) · Workshop ({deckPhaseCounts['Case Study & Workshop']}) · Q&amp;A ({deckPhaseCounts['Wrap-up & Q&A']})
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOutlineEditorOpen((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      outlineEditorOpen
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <ListOrdered className="w-3.5 h-3.5" />
                    <span>{outlineEditorOpen ? 'ซ่อน Outline' : 'ปรับโครงร่าง Outline'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={addSlideAfterActive}
                    disabled={slides.length >= STAGE6_MAX_SLIDES}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-700 cursor-pointer"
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
                    <div className="flex flex-wrap items-center gap-2">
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
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600 font-medium">
                        ต้นแบบ: {SLIDE_OUTLINE_TEMPLATES[activeTemplateId].shortName}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[11px]">
                        อ่าน {STAGE6_BODY_FONT_SIZE_PT} pt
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
                  {(() => {
                    const isAcademic = activeTemplateId === 'academic-obe';
                    const isTech = activeTemplateId === 'tech-seminar';
                    const isCorp = activeTemplateId === 'corporate-gray';
                    const isDarkFocus = activeSlide.layout === 'dark-focus';
                    const canvasBg = isDarkFocus
                      ? isTech
                        ? '#0A2540'
                        : isCorp
                          ? '#4A5568'
                          : activeTheme.primaryHex
                      : activeSlide.layout === 'title'
                        ? isAcademic
                          ? '#FFFFFF'
                          : isTech
                            ? '#F4F8FF'
                            : isCorp
                              ? '#5F6B7A'
                              : activeTheme.primaryHex
                        : activeTheme.bgHex;
                    const canvasText =
                      isDarkFocus || (activeSlide.layout === 'title' && !isAcademic && !isTech)
                        ? '#FFFFFF'
                        : activeTheme.textHex;

                    const renderTemplateFooter = (darkBg = false) => {
                      if (isAcademic) {
                        return (
                          <div className="shrink-0">
                            <div className="px-6 py-1 flex items-center justify-between text-[10px] text-slate-400">
                              <span className="truncate">{data.weekLabel} · {data.topicTitle}</span>
                              <span>{activeSlide.slideNumber} / {slides.length}</span>
                            </div>
                            <div className="grid grid-cols-3 h-2 w-full">
                              <div className="bg-[#F59E0B]" />
                              <div className="bg-[#06B6D4]" />
                              <div className="bg-[#0284C7]" />
                            </div>
                          </div>
                        );
                      }
                      if (isCorp) {
                        return (
                          <div className="flex items-end justify-between shrink-0 pt-1">
                            <div
                              className="px-4 py-1 text-[10px] font-bold text-white rounded-tr-lg"
                              style={{ backgroundColor: activeTheme.primaryHex }}
                            >
                              {activeSlide.slideNumber} / {slides.length}
                            </div>
                            <div
                              className={`px-6 py-1 text-[10px] truncate ${
                                darkBg ? 'text-white/70' : 'text-slate-400'
                              }`}
                            >
                              {data.weekLabel} · {data.topicTitle}
                            </div>
                          </div>
                        );
                      }
                      return (
                        <div
                          className={`px-6 py-1.5 flex items-center justify-between text-[10px] shrink-0 ${
                            darkBg ? 'text-white/75' : 'text-slate-400'
                          }`}
                        >
                          <span className="truncate">{data.weekLabel} · {data.topicTitle}</span>
                          <span>{activeSlide.slideNumber} / {slides.length}</span>
                        </div>
                      );
                    };

                    const renderStandardHeader = () => (
                      <div
                        className={`px-6 py-3 shrink-0 ${
                          isAcademic || isCorp ? 'border-b border-slate-200' : 'border-b-4'
                        }`}
                        style={{
                          backgroundColor: isAcademic || isCorp ? activeTheme.bgHex : activeTheme.surfaceHex,
                          borderBottomColor: isAcademic || isCorp ? undefined : activeTheme.accentHex,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className="text-[10px] font-bold uppercase tracking-wide"
                            style={{ color: activeTheme.accentHex }}
                          >
                            {activeSlide.phase || activeSlide.sectionTag} · {activeSlide.alignedSlo} · {activeSlide.durationMinutes} นาที
                          </div>
                          {isAcademic && (
                            <span
                              className="px-2 py-0.5 rounded-full text-[9px] font-bold border"
                              style={{
                                borderColor: activeTheme.accentHex,
                                color: activeTheme.primaryHex,
                                backgroundColor: activeTheme.surfaceHex,
                              }}
                            >
                              {data.weekLabel}
                            </span>
                          )}
                        </div>
                        <h3
                          className="text-base sm:text-xl font-bold truncate"
                          style={{ color: isCorp ? activeTheme.textHex : activeTheme.primaryHex }}
                        >
                          {activeSlide.title}
                        </h3>
                      </div>
                    );

                    return (
                      <div
                        className="w-full aspect-[16/9] rounded-xl overflow-hidden border border-slate-300 shadow-sm relative select-text"
                        style={{
                          backgroundColor: canvasBg,
                          color: canvasText,
                          fontFamily: previewFontCss,
                        }}
                      >
                        {/* LAYOUT 1: TITLE SLIDE */}
                        {activeSlide.layout === 'title' && (
                          <div className="w-full h-full flex flex-col justify-between relative">
                            {isCorp && activeSlide.imageUrl && (
                              <img
                                src={activeSlide.imageUrl}
                                alt={activeSlide.imageCaption || activeSlide.title}
                                className="absolute inset-0 w-full h-full object-cover opacity-30"
                              />
                            )}
                            <div
                              className={`flex-1 min-h-0 grid grid-cols-12 gap-5 items-center p-6 sm:p-8 relative z-10 ${
                                isCorp ? 'bg-[#5F6B7A]/80 my-auto' : ''
                              }`}
                            >
                              <div
                                className={`${
                                  activeSlide.imageUrl && !isCorp ? 'col-span-7' : 'col-span-12'
                                } space-y-3`}
                              >
                                <div
                                  className={`inline-block text-[11px] sm:text-xs font-semibold px-3 py-1 rounded-full ${
                                    isAcademic
                                      ? 'bg-amber-50 text-sky-800 border border-amber-400'
                                      : isTech
                                        ? 'bg-[#0B4A8B] text-white'
                                        : 'bg-white/15 text-white'
                                  }`}
                                >
                                  {activeSlide.slideNumber === 1
                                    ? courseLabel || data.weekLabel
                                    : `${activeSlide.phase || activeSlide.sectionTag} · ${data.weekLabel}`}
                                </div>
                                <h3
                                  className="text-xl sm:text-3xl font-bold leading-snug"
                                  style={{
                                    color:
                                      isAcademic || isTech ? activeTheme.primaryHex : '#FFFFFF',
                                  }}
                                >
                                  {activeSlide.title}
                                </h3>
                                {activeSlide.bulletPoints.length > 0 && (
                                  <ul
                                    className={`space-y-1.5 pt-1 text-sm sm:text-[15px] list-disc pl-5 leading-snug ${
                                      isAcademic || isTech ? 'text-slate-700' : 'text-white/95'
                                    }`}
                                  >
                                    {activeSlide.bulletPoints.slice(0, 4).map((bp, i) => (
                                      <li key={i}>{bp}</li>
                                    ))}
                                  </ul>
                                )}
                              </div>

                              {activeSlide.imageUrl && !isCorp && (
                                <div className="col-span-5 h-full max-h-[84%] relative flex flex-col">
                                  {isAcademic && (
                                    <div className="absolute -top-2 -right-2 w-full h-full rounded-xl bg-[#F59E0B] pointer-events-none" />
                                  )}
                                  <div
                                    className={`relative z-10 flex-1 min-h-0 bg-white rounded-xl p-1.5 shadow-md flex flex-col ${
                                      isAcademic ? 'border-2 border-[#0284C7]' : ''
                                    }`}
                                  >
                                    <img
                                      src={activeSlide.imageUrl}
                                      alt={activeSlide.imageCaption || activeSlide.title}
                                      className="w-full flex-1 object-cover rounded-lg min-h-0"
                                    />
                                    <div className="text-[9px] text-slate-500 text-right truncate pt-1 px-0.5">
                                      {activeSlide.imageCaption || activeSlide.imageCredit || 'ภาพประกอบ CC0'}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>

                            {isAcademic || isCorp || isTech ? (
                              renderTemplateFooter(!isAcademic && !isTech)
                            ) : (
                              <div
                                className="h-7 px-6 flex items-center justify-between text-[10px] font-medium text-white shrink-0"
                                style={{ backgroundColor: activeTheme.accentHex }}
                              >
                                <span className="truncate">
                                  {data.weekLabel} · {data.topicTitle} · {data.totalDurationMinutes} นาที
                                </span>
                                <span>
                                  {activeSlide.slideNumber} / {slides.length}
                                </span>
                              </div>
                            )}
                          </div>
                        )}

                        {/* LAYOUT 2: SPLIT-SCREEN */}
                        {activeSlide.layout === 'split-screen' && (
                          <div className="w-full h-full flex flex-col">
                            <div className="flex-1 min-h-0 grid grid-cols-12">
                              <div
                                className={`col-span-5 h-full p-5 sm:p-6 flex flex-col justify-between ${
                                  isTech ? 'bg-[#0B4A8B] text-white' : 'border-l-8'
                                }`}
                                style={
                                  isTech
                                    ? undefined
                                    : {
                                        backgroundColor: activeTheme.surfaceHex,
                                        borderLeftColor: activeTheme.primaryHex,
                                      }
                                }
                              >
                                <div className="space-y-2.5 overflow-hidden">
                                  <div
                                    className="text-[10px] sm:text-[11px] font-bold"
                                    style={{ color: isTech ? '#93C5FD' : activeTheme.accentHex }}
                                  >
                                    {activeSlide.phase || activeSlide.sectionTag} · {activeSlide.durationMinutes} นาที
                                  </div>
                                  <h3
                                    className="text-base sm:text-xl font-bold leading-snug"
                                    style={{ color: isTech ? '#FFFFFF' : activeTheme.primaryHex }}
                                  >
                                    {activeSlide.title}
                                  </h3>
                                  <ul className="space-y-1.5 text-sm sm:text-[15px] list-disc pl-5 leading-snug">
                                    {activeSlide.bulletPoints.slice(0, 5).map((bp, i) => (
                                      <li key={i}>{bp}</li>
                                    ))}
                                  </ul>
                                </div>
                                <div
                                  className={`text-[10px] truncate pt-2 ${
                                    isTech ? 'text-blue-200' : 'text-slate-500'
                                  }`}
                                >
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
                                  <div className="flex-1 rounded-xl border border-dashed border-slate-300 flex flex-col items-center justify-center p-4 text-center text-sm text-slate-500 gap-2">
                                    <ImageIcon className="w-7 h-7 text-slate-400" />
                                    <p>{activeSlide.visualCue}</p>
                                  </div>
                                )}
                              </div>
                            </div>
                            {renderTemplateFooter()}
                          </div>
                        )}

                        {/* LAYOUT 3: BIG STAT / QUOTE */}
                        {activeSlide.layout === 'big-stat' && (
                          <div className="w-full h-full flex flex-col">
                            {renderStandardHeader()}

                            <div className="flex-1 min-h-0 grid grid-cols-12 gap-4 p-5 sm:p-6">
                              <div className="col-span-5 flex flex-col gap-3 min-h-0">
                                <div
                                  className="rounded-xl p-4 text-center text-white shrink-0"
                                  style={{ backgroundColor: activeTheme.primaryHex }}
                                >
                                  <div className="text-2xl sm:text-4xl font-extrabold leading-none">
                                    {activeSlide.bigStatValue || '100%'}
                                  </div>
                                  <div className="text-xs sm:text-[13px] text-white/90 mt-1.5">
                                    {activeSlide.bigStatLabel || activeSlide.sectionTag}
                                  </div>
                                </div>
                                <ul className="space-y-1.5 text-sm sm:text-[15px] list-disc pl-5 leading-snug overflow-hidden">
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
                                    className="flex-1 rounded-xl border border-slate-200 p-4 flex items-center justify-center text-center text-sm text-slate-600"
                                    style={{ backgroundColor: activeTheme.surfaceHex }}
                                  >
                                    {activeSlide.visualCue}
                                  </div>
                                )}
                              </div>
                            </div>

                            {renderTemplateFooter()}
                          </div>
                        )}

                        {/* LAYOUT 4: COMPARISON TABLE */}
                        {activeSlide.layout === 'comparison-table' && (
                          <div className="w-full h-full flex flex-col">
                            {renderStandardHeader()}

                            <div className="flex-1 min-h-0 px-6 py-4 flex flex-col justify-between gap-3 overflow-hidden">
                              <div className="overflow-auto rounded-lg border border-slate-200">
                                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                                  <thead>
                                    <tr
                                      className="text-white text-xs"
                                      style={{ backgroundColor: activeTheme.primaryHex }}
                                    >
                                      {(
                                        activeSlide.tableHeaders && activeSlide.tableHeaders.length >= 2
                                          ? activeSlide.tableHeaders
                                          : ['ประเด็นเปรียบเทียบ', 'แนวทางที่ 1', 'แนวทางที่ 2']
                                      ).map((h, i) => (
                                        <th
                                          key={i}
                                          className="px-3 py-2 font-bold border-r border-white/15 last:border-r-0"
                                        >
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
                                  className="text-sm font-semibold truncate"
                                  style={{ color: activeTheme.primaryHex }}
                                >
                                  สรุปสำคัญ: {activeSlide.bulletPoints.slice(0, 2).join(' · ')}
                                </div>
                              )}
                            </div>

                            {renderTemplateFooter()}
                          </div>
                        )}

                        {/* LAYOUT 5: CARD GRID (Academic 3-Card LO / Tech 6-Card Grid / Corporate 4-Column Slate Band) */}
                        {activeSlide.layout === 'card-grid' && (
                          <div className="w-full h-full flex flex-col">
                            {renderStandardHeader()}

                            <div className="flex-1 min-h-0 px-6 py-4 overflow-hidden flex items-stretch">
                              {isCorp ? (
                                <div className="w-full grid grid-cols-2 sm:grid-cols-4 rounded-xl overflow-hidden border border-slate-200">
                                  {(activeSlide.bulletPoints.length > 0
                                    ? activeSlide.bulletPoints.slice(0, 4)
                                    : ['ประเด็นที่ 1', 'ประเด็นที่ 2', 'ประเด็นที่ 3', 'ประเด็นที่ 4']
                                  ).map((bp, idx) => {
                                    const card = parsePreviewCard(bp, `หัวข้อที่ ${idx + 1}`);
                                    return (
                                      <div
                                        key={idx}
                                        className="p-4 flex flex-col justify-start gap-2 text-white"
                                        style={{
                                          backgroundColor:
                                            idx % 2 === 0
                                              ? activeTheme.primaryHex
                                              : activeTheme.accentHex,
                                        }}
                                      >
                                        <div className="text-xs font-extrabold tracking-wide opacity-80">
                                          0{idx + 1}
                                        </div>
                                        <div className="text-sm font-bold leading-snug">
                                          {card.heading}
                                        </div>
                                        <div className="text-sm leading-snug text-white/95">
                                          {card.body}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : (
                                <div
                                  className={`w-full grid gap-3 ${
                                    activeSlide.bulletPoints.length <= 2
                                      ? 'grid-cols-2'
                                      : activeSlide.bulletPoints.length <= 3
                                        ? 'grid-cols-3'
                                        : 'grid-cols-2 sm:grid-cols-3'
                                  }`}
                                >
                                  {(activeSlide.bulletPoints.length > 0
                                    ? activeSlide.bulletPoints.slice(0, 6)
                                    : ['ประเด็นที่ 1', 'ประเด็นที่ 2', 'ประเด็นที่ 3']
                                  ).map((bp, idx) => {
                                    const card = parsePreviewCard(
                                      bp,
                                      isAcademic ? `LO${idx + 1}` : `หัวข้อที่ ${idx + 1}`
                                    );
                                    const barColors = ['#F59E0B', '#06B6D4', '#0284C7'];
                                    const topColor = isAcademic
                                      ? barColors[idx % 3]
                                      : activeTheme.primaryHex;
                                    return (
                                      <div
                                        key={idx}
                                        className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col shadow-xs"
                                      >
                                        {isTech ? (
                                          <div
                                            className="px-3 py-1.5 text-xs font-bold text-white truncate"
                                            style={{ backgroundColor: activeTheme.primaryHex }}
                                          >
                                            {card.heading}
                                          </div>
                                        ) : (
                                          <div
                                            className="h-1.5 w-full"
                                            style={{ backgroundColor: topColor }}
                                          />
                                        )}
                                        <div className="p-3 flex-1 flex flex-col gap-1 overflow-hidden">
                                          {!isTech && (
                                            <div
                                              className="text-xs font-extrabold uppercase"
                                              style={{ color: topColor }}
                                            >
                                              {card.heading}
                                            </div>
                                          )}
                                          <div className="text-sm sm:text-[15px] leading-snug text-slate-800">
                                            {card.body}
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            {renderTemplateFooter()}
                          </div>
                        )}

                        {/* LAYOUT 6: PROCESS STEPS (Tech 2x2 Blue Workshop Cards / Corporate Slate Ribbon / Academic Steps) */}
                        {activeSlide.layout === 'process-steps' && (
                          <div className="w-full h-full flex flex-col">
                            {renderStandardHeader()}

                            <div className="flex-1 min-h-0 px-6 py-4 overflow-hidden flex items-center">
                              {isTech ? (
                                <div className="w-full h-full grid grid-cols-2 gap-3">
                                  {(activeSlide.bulletPoints.length > 0
                                    ? activeSlide.bulletPoints.slice(0, 4)
                                    : ['ขั้นตอนที่ 1', 'ขั้นตอนที่ 2', 'ขั้นตอนที่ 3', 'ขั้นตอนที่ 4']
                                  ).map((bp, idx) => {
                                    const st = parsePreviewStep(bp, idx);
                                    return (
                                      <div
                                        key={idx}
                                        className="rounded-xl p-3.5 text-white flex flex-col justify-between gap-2"
                                        style={{ backgroundColor: activeTheme.primaryHex }}
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="text-xs font-extrabold tracking-wider text-blue-200">
                                            {st.stepTag}
                                          </span>
                                          <span className="px-2 py-0.5 rounded-full bg-white text-[#0B4A8B] text-[10px] font-bold">
                                            {st.badge}
                                          </span>
                                        </div>
                                        <p className="text-sm sm:text-[15px] leading-snug text-white">
                                          {st.body}
                                        </p>
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : isCorp ? (
                                <div className="w-full space-y-4">
                                  <div
                                    className="w-full rounded-xl py-3 px-4 flex items-center justify-around"
                                    style={{ backgroundColor: activeTheme.primaryHex }}
                                  >
                                    {(activeSlide.bulletPoints.length > 0
                                      ? activeSlide.bulletPoints.slice(0, 4)
                                      : ['1', '2', '3', '4']
                                    ).map((_, idx) => (
                                      <div
                                        key={idx}
                                        className="w-9 h-9 rounded-full bg-white text-slate-800 font-extrabold text-sm flex items-center justify-center shadow-xs"
                                      >
                                        0{idx + 1}
                                      </div>
                                    ))}
                                  </div>
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                    {(activeSlide.bulletPoints.length > 0
                                      ? activeSlide.bulletPoints.slice(0, 4)
                                      : ['ขั้นตอนที่ 1', 'ขั้นตอนที่ 2', 'ขั้นตอนที่ 3', 'ขั้นตอนที่ 4']
                                    ).map((bp, idx) => {
                                      const st = parsePreviewStep(bp, idx);
                                      return (
                                        <div
                                          key={idx}
                                          className="text-center text-sm sm:text-[15px] leading-snug text-slate-700"
                                        >
                                          {st.body}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              ) : (
                                <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-3 h-full items-stretch">
                                  {(activeSlide.bulletPoints.length > 0
                                    ? activeSlide.bulletPoints.slice(0, 4)
                                    : ['ขั้นตอนที่ 1', 'ขั้นตอนที่ 2', 'ขั้นตอนที่ 3', 'ขั้นตอนที่ 4']
                                  ).map((bp, idx) => {
                                    const st = parsePreviewStep(bp, idx);
                                    return (
                                      <div
                                        key={idx}
                                        className="rounded-xl border border-slate-200 p-3 flex flex-col gap-2"
                                        style={{ backgroundColor: activeTheme.surfaceHex }}
                                      >
                                        <div className="flex items-center justify-between">
                                          <span
                                            className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                                            style={{ backgroundColor: activeTheme.primaryHex }}
                                          >
                                            {st.stepTag}
                                          </span>
                                          <span className="text-[10px] font-semibold text-slate-500">
                                            {st.badge}
                                          </span>
                                        </div>
                                        <p className="text-sm sm:text-[15px] leading-snug text-slate-800">
                                          {st.body}
                                        </p>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            {renderTemplateFooter()}
                          </div>
                        )}

                        {/* LAYOUT 7: DARK FOCUS (Tech Dark Pain Points with White Rounded Bars / Corporate Dark Spotlight) */}
                        {activeSlide.layout === 'dark-focus' && (
                          <div className="w-full h-full flex flex-col justify-between">
                            <div className="px-6 pt-5 pb-2 shrink-0">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                                {activeSlide.phase || activeSlide.sectionTag} · {activeSlide.durationMinutes} นาที
                              </div>
                              <h3 className="text-lg sm:text-2xl font-bold text-white truncate">
                                {activeSlide.title}
                              </h3>
                            </div>

                            <div className="flex-1 min-h-0 px-6 py-2 grid grid-cols-12 gap-4 items-center overflow-hidden">
                              <div
                                className={`${
                                  activeSlide.imageUrl ? 'col-span-8' : 'col-span-12'
                                } space-y-2`}
                              >
                                {activeSlide.bulletPoints.slice(0, 4).map((bp, idx) => (
                                  <div
                                    key={idx}
                                    className="rounded-xl bg-white text-slate-900 px-4 py-2.5 flex items-center gap-3 shadow-xs"
                                  >
                                    <span
                                      className="w-6 h-6 rounded-full text-white text-xs font-extrabold flex items-center justify-center shrink-0"
                                      style={{ backgroundColor: activeTheme.primaryHex }}
                                    >
                                      {idx + 1}
                                    </span>
                                    <span className="text-sm sm:text-[15px] leading-snug font-medium">
                                      {bp}
                                    </span>
                                  </div>
                                ))}
                              </div>

                              {activeSlide.imageUrl && (
                                <div className="col-span-4 h-full max-h-[85%] rounded-xl overflow-hidden border-2 border-white/25 bg-white/10">
                                  <img
                                    src={activeSlide.imageUrl}
                                    alt={activeSlide.imageCaption || activeSlide.title}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              )}
                            </div>

                            {renderTemplateFooter(true)}
                          </div>
                        )}

                        {/* LAYOUT 8: TWO-COLUMN (DEFAULT — 40% Text : 60% Image & Whitespace, with Academic TL;DR Box) */}
                        {(!activeSlide.layout || activeSlide.layout === 'two-column') && (
                          <div className="w-full h-full flex flex-col">
                            {renderStandardHeader()}

                            <div className="flex-1 min-h-0 grid grid-cols-12 gap-5 p-5 sm:p-6">
                              {/* Left 40% Text */}
                              <div className="col-span-5 flex flex-col justify-between gap-2 overflow-hidden">
                                <ul className="space-y-2 text-sm sm:text-[15px] list-disc pl-5 leading-snug">
                                  {activeSlide.bulletPoints
                                    .slice(0, isAcademic && activeSlide.bulletPoints.length >= 4 ? 4 : 5)
                                    .map((bp, i) => (
                                      <li key={i}>{bp}</li>
                                    ))}
                                </ul>
                                {isAcademic && activeSlide.bulletPoints.length >= 4 && (
                                  <div className="rounded-lg bg-sky-50 border-l-4 border-[#0284C7] px-3 py-1.5 text-xs sm:text-sm text-sky-950 font-medium truncate">
                                    <strong className="text-[#0284C7]">TL;DR:</strong>{' '}
                                    {activeSlide.bulletPoints[activeSlide.bulletPoints.length - 1]}
                                  </div>
                                )}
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
                                    <div className="text-sm text-slate-600">
                                      {activeSlide.visualCue}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>

                            {renderTemplateFooter()}
                          </div>
                        )}
                      </div>
                    );
                  })()}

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
                          ประเด็นบนสไลด์ (สูงสุด {activeSlide.layout === 'card-grid' ? 6 : 5} ข้อ · แยกบรรทัดละ 1 ข้อ · ขนาดอ่าน {STAGE6_BODY_FONT_SIZE_PT} pt)
                        </label>
                      </div>
                      <textarea
                        rows={activeSlide.layout === 'card-grid' ? 6 : 5}
                        value={activeSlide.bulletPoints.join('\n')}
                        onChange={(e) =>
                          updateSlideAt(safeActiveIdx, {
                            bulletPoints: e.target.value
                              .split('\n')
                              .slice(0, activeSlide.layout === 'card-grid' ? 6 : 5),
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
                                : s.layout === 'card-grid'
                                  ? 'การ์ดสรุป'
                                  : s.layout === 'process-steps'
                                    ? 'ขั้นตอนปฏิบัติ'
                                    : s.layout === 'dark-focus'
                                      ? 'พื้นเข้มเน้นประเด็น'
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
                <span>Sign in with Google (@spu.ac.th)</span>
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
