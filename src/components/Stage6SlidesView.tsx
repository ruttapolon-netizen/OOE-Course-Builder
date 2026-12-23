import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  CloudUpload,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  FolderOpen,
  Grid2x2,
  Image as ImageIcon,
  LayoutGrid,
  LayoutTemplate,
  Layers,
  Link2,
  ListOrdered,
  Loader2,
  Mic,
  Palette,
  PanelsTopLeft,
  Plus,
  Quote,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  Table2,
  Trash2,
  Type as TypeIcon,
  Upload,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import {
  buildGoogleSitesBlueprintOutlineSections,
  buildScaledOutlineSections,
  clampStage6ContentSlideCount,
  computeStage6BlueprintTotalSlides,
  computeStage6SummarySlideCount,
  inferStage6ContentSlideCountFromTotal,
  SLIDE_OUTLINE_TEMPLATES,
  SLIDE_ROLE_LABELS,
  SLIDE_THEME_PRESETS,
  STAGE6_AUDIENCE_PROFILES,
  STAGE6_BODY_FONT_SIZE_PT,
  STAGE6_MAX_CONTENT_SLIDES,
  STAGE6_MAX_SLIDES,
  STAGE6_MIN_CONTENT_SLIDES,
  STAGE6_MIN_SLIDES,
  type Cc0ImageCandidate,
  type DriveSavedRecord,
  type SlideDesignConfig,
  type SlideFontFamily,
  type SlideGalleryItem,
  type SlideItem,
  type SlideLayoutType,
  type SlideMediaSourceType,
  type SlideOutlineSection,
  type SlideOutlineTemplateId,
  type SlidePhaseType,
  type SlideRoleType,
  type SlideThemeConfig,
  type SlideThemePresetId,
  type Stage6ExtraMediaAsset,
  type Stage6ParsedWeekOption,
  type Stage6ReadabilityAnalysisResult,
  type Stage6SlidesData,
} from '../types/studio';
import { fetchApiJson, pollApiJob } from '../utils/apiClient';
import { downloadTextFile } from '../utils/exportHelpers';
import type { GoogleAccountProfile } from '../utils/googleDriveDocs';
import {
  getStage6LayoutLabel,
  STAGE6_TEN_LAYOUTS,
} from '../utils/stage6GoogleSitesExport';
import {
  buildStage6MediaAttributionCsv,
  buildStage6MediaAttributionHtml,
  buildStage6MediaAttributionMarkdown,
  collectStage6MediaAttribution,
  parseSlideVideoUrl,
} from '../utils/stage6MediaAttribution';
import {
  auditStage6BeforeExport,
  autoArrangeStage6Layouts,
  preserveDataOnLayoutChange,
  verifyStage6ExportedBlob,
  type Stage6PostExportVerifyResult,
  type Stage6PreExportAuditResult,
} from '../utils/stage6ExportAudit';
import { buildStage6DemoPptxBlob } from '../utils/stage6PptxExport';
import { compressBackgroundImageFile } from '../utils/stage6Backgrounds';
import { Stage6Canvas10Layouts } from './Stage6Canvas10Layouts';
import { Stage6BasicAndBackgroundPanel } from './Stage6BasicAndBackgroundPanel';
import { InstructorReviewPanel } from './InstructorReviewPanel';
import { AudienceComprehensionTab } from './AudienceComprehensionTab';
import type {
  SyllabusExtractedData,
  TextbookGeneratedData,
  TqfExtractedData,
} from '../types/document';
import type { Stage3MappingData } from '../types/studio';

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
  audienceCustomRequirements?: string;
  bloomLevels?: string[];
  onStage?: (msg: string) => void;
}

export interface Stage6DriveUploadRequest {
  mode:
    | 'pptx'
    | 'gslides'
    | 'attribution-gdoc'
    | 'attribution-gsheet'
    | 'asset-folder'
    | 'media-files'
    | 'full-bundle';
  weekNumber?: number;
  slidesDataOverride?: Stage6SlidesData;
  bundleSlideFormat?: 'pptx' | 'gslides';
  customFileName?: string;
  localFile?: File;
  localFiles?: File[];
  localVideoFiles?: Map<string, File>;
  extraLocalFiles?: Map<string, File>;
  onUploadedLinks?: (links: Record<string, string>) => void;
  onBundleMeta?: (meta: { attributionSheetUrl?: string; assetFolderUrl?: string }) => void;
  onResultMeta?: (meta: {
    slidesUrl?: string;
    attributionSheetUrl?: string;
    assetFolderUrl?: string;
    uploadedCount?: number;
  }) => void;
  onProgress?: (percent: number, statusText: string) => void;
}

export interface Stage6BatchWeekResult {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  status: 'completed' | 'failed';
  slideCount?: number;
  reusedExistingSlides?: boolean;
  slidesUrl?: string;
  assetFolderUrl?: string;
  sheetUrl?: string;
  error?: string;
}

export interface Stage6BatchGenerateAndSaveRequest {
  weekNumbers: number[];
  designConfig: SlideDesignConfig;
  weekTopicsByNumber: Record<number, { mainTopic: string; subtopics: string[] }>;
  customSourceText?: string;
  skipExistingSlides: boolean;
  bundleSlideFormat: 'gslides' | 'pptx';
  shouldCancel: () => boolean;
  onProgress: (info: {
    currentIndex: number;
    totalWeeks: number;
    weekNumber: number;
    percent: number;
    phase: 'auth' | 'generating' | 'uploading' | 'done';
    message: string;
    results: Stage6BatchWeekResult[];
  }) => void;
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
  generatedWeekNumbers?: number[];
  savedDriveWeekNumbers?: number[];
  onDriveSignIn: (forceConsent?: boolean) => Promise<void>;
  onOpenDriveSettings: () => void;
  onUploadToDrive: (req: Stage6DriveUploadRequest) => Promise<void>;
  onBatchGenerateAndSaveToDrive?: (
    req: Stage6BatchGenerateAndSaveRequest
  ) => Promise<Stage6BatchWeekResult[]>;
  onDeleteDriveRecord: (record: DriveSavedRecord, deleteRemoteFile: boolean) => Promise<void>;
  tqfData?: TqfExtractedData | null;
  syllabusData?: SyllabusExtractedData | null;
  stage3Mapping?: Stage3MappingData | null;
  stage5Textbook?: TextbookGeneratedData | null;
  onUpdateStage5Textbook?: (updated: TextbookGeneratedData) => void;
}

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
  'ภาษาไทยชัดเจน สื่อสารง่าย กระชับ อ่านปราดเดียวเข้าใจ ตรงตามกลุ่มเป้าหมาย',
  'ภาษาไทยร่วมสมัย เป็นกันเอง เข้าถึงง่าย ยกตัวอย่างใกล้ตัวและโลกดิจิทัล',
  'ภาษาไทยเชิงวิชาการ ถูกต้อง เป็นระบบ พร้อมศัพท์เฉพาะทางภาษาอังกฤษกำกับ',
  'ภาษาไทยเชิงปฏิบัติการ ตรงประเด็น เชื่อมโยงการทำงานจริงและกรณีศึกษา',
];

const STUDIO_TEN_LAYOUT_IDS = new Set<SlideLayoutType>(STAGE6_TEN_LAYOUTS.map((o) => o.id));

const LAYOUT_OPTIONS: Array<{ id: SlideLayoutType; label: string }> = [
  ...STAGE6_TEN_LAYOUTS.map((o) => ({ id: o.id, label: o.label })),
  { id: 'title', label: 'หน้าปกคลาสสิก (Legacy Title)' },
  { id: 'two-column', label: '2 คอลัมน์ (Legacy 40/60)' },
  { id: 'split-screen', label: 'Split-Screen (Legacy)' },
  { id: 'card-grid', label: 'การ์ดสรุป (Legacy Card Grid)' },
  { id: 'process-steps', label: 'ขั้นตอนปฏิบัติ (Legacy Steps)' },
  { id: 'dark-focus', label: 'เน้นประเด็นพื้นเข้ม (Legacy Dark)' },
];

const OUTLINE_TEMPLATE_ORDER: SlideOutlineTemplateId[] = [
  'google-sites-blueprint',
  'academic-obe',
  'tech-seminar',
  'corporate-gray',
  'standard-4phase',
];

const CONTENT_SLIDE_COUNT_PRESETS = [5, 10, 20, 30, 50];
const SLIDE_COUNT_PRESETS = [18, 29, 40, 62, 82, 96];

const SLIDE_ROLE_OPTIONS: SlideRoleType[] = [
  'cover',
  'outcomes',
  'content',
  'case-study',
  'review',
  'summary',
  'questions',
  'back-cover',
  'image-sources',
];

const PHASE_OPTIONS: SlidePhaseType[] = [
  'Intro & Hook',
  'Core Content',
  'Case Study & Workshop',
  'Wrap-up & Q&A',
];

const FONT_OPTIONS: Array<{ id: SlideFontFamily; label: string; cssFamily: string }> = [
  { id: 'Kanit', label: 'Kanit (แนะนำ — หลักสำหรับ Google Sites)', cssFamily: "'Kanit', sans-serif" },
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
  const num = Number.isFinite(n) ? Math.round(n) : 16;
  return Math.min(STAGE6_MAX_SLIDES, Math.max(STAGE6_MIN_SLIDES, num));
}

function SlideImageBox({
  src,
  alt,
  fallbackPrompt,
  fallbackKeywords,
  surfaceHex,
  accentHex,
  className = '',
  compact = false,
}: {
  src?: string;
  alt: string;
  caption?: string;
  credit?: string;
  fallbackPrompt?: string;
  fallbackKeywords?: string;
  surfaceHex: string;
  accentHex: string;
  className?: string;
  compact?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <div
        className={`rounded-xl overflow-hidden flex items-center justify-center bg-[#181A20] ${className}`}
      >
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="max-w-full max-h-full w-auto h-auto object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl border border-dashed border-slate-300 p-3 flex flex-col items-center justify-center text-center gap-1.5 ${className}`}
      style={{ backgroundColor: surfaceHex }}
    >
      <ImageIcon className={compact ? 'w-4 h-4' : 'w-6 h-6'} style={{ color: accentHex }} />
      <div className={`${compact ? 'text-[10px]' : 'text-xs'} font-bold text-slate-800`}>
        พื้นที่ภาพประกอบ (AI / CC0)
      </div>
      {!compact && fallbackKeywords && (
        <div className="text-[10px] text-slate-700 font-medium line-clamp-1">
          {fallbackKeywords}
        </div>
      )}
      {!compact && fallbackPrompt && (
        <div className="text-[10px] text-slate-500 line-clamp-2 leading-snug max-w-[92%]">
          {fallbackPrompt}
        </div>
      )}
    </div>
  );
}

function buildInstantBlueprintDeck(params: {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  subtopics: string[];
  courseLabel: string;
  contentSlideCount: number;
  designConfig: SlideDesignConfig;
}): Stage6SlidesData {
  const {
    weekNumber,
    weekLabel,
    topicTitle,
    subtopics,
    courseLabel,
    contentSlideCount,
    designConfig,
  } = params;
  const safeN = clampStage6ContentSlideCount(contentSlideCount);
  const summaryCount = computeStage6SummarySlideCount(safeN);
  const totalSlides = computeStage6BlueprintTotalSlides(safeN, summaryCount);
  const contentEnd = 2 + safeN;
  const duration = designConfig.durationMinutes || 90;
  const perSlideMin = Number((duration / Math.max(1, totalSlides)).toFixed(1));
  const ts = Date.now();
  const slides: SlideItem[] = [];
  const layoutCycle: SlideLayoutType[] = [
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

  // Slide 1: Cover (หัวข้อในการสอน)
  slides.push({
    id: `slide-${weekNumber}-${ts}-1`,
    slideNumber: 1,
    slideRole: 'cover',
    phase: 'Intro & Hook',
    sectionTag: SLIDE_ROLE_LABELS.cover,
    layout: 'title-hero',
    splitDirection: 'image-right',
    title: topicTitle || `บทเรียนประจำสัปดาห์`,
    subtitle: topicTitle || `หัวข้อการเรียนรู้`,
    bulletPoints: [
      `เข้าใจแก่นหลักของ ${topicTitle || 'บทเรียนนี้'}`,
      `วิเคราะห์และประยุกต์ใช้จากกรณีศึกษาจริง`,
    ],
    visualCue: 'สไลด์หน้าปก Editorial ภาพเต็มจอด้านหลังคู่หัวข้อหลักและหัวข้อในการสอน',
    aiImagePrompt: `Editorial warm-lit photography representing "${topicTitle}", clean composition with natural lighting, 16:9 widescreen`,
    cc0SearchKeywords: 'desk notebook planning documents',
    imageKeywords: 'desk notebook planning documents',
    imageCaption: '',
    speakerNotes: `สวัสดีครับ ยินดีต้อนรับเข้าสู่บทเรียนเรื่อง ${topicTitle} วันนี้เราจะเรียนรู้ครบทั้งหลักการ ตัวอย่าง กรณีศึกษา และคำถามทบทวนท้ายบท`,
    durationMinutes: perSlideMin,
    alignedSlo: `SLO สัปดาห์ที่ ${weekNumber}`,
  });

  // Slide 2: What you will gain (เรียนวิชานี้แล้วได้อะไร)
  slides.push({
    id: `slide-${weekNumber}-${ts}-2`,
    slideNumber: 2,
    slideRole: 'outcomes',
    phase: 'Intro & Hook',
    sectionTag: SLIDE_ROLE_LABELS.outcomes,
    layout: 'hero-3cards',
    splitDirection: 'image-left',
    title: `เรียนวิชานี้แล้วได้อะไร? — ${topicTitle}`,
    bulletPoints: [
      `เข้าใจแก่นหลัก: อธิบายกรอบแนวคิดสำคัญของ ${topicTitle} ได้ชัดเจน`,
      `วิเคราะห์ได้จริง: แยกแยะประเด็นและแก้โจทย์จากกรณีศึกษาได้อย่างมีระบบ`,
      `นำไปประยุกต์ใช้: เลือกใช้เครื่องมือและตัดสินใจในงานจริงได้อย่างเหมาะสม`,
    ],
    visualCue: 'การ์ด 3 คอลัมน์แสดงผลลัพธ์การเรียนรู้ที่จับต้องได้หลังจบคาบ',
    aiImagePrompt: `Minimalist educational infographic illustration of three learning achievement milestones, clean icons, bright modern presentation style`,
    cc0SearchKeywords: 'goal achievement education students learning',
    imageKeywords: 'goal achievement education students learning',
    imageCaption: 'ผลลัพธ์การเรียนรู้ 3 ด้านที่จะได้รับ',
    speakerNotes: `ก่อนเริ่มเนื้อหา มาดูผลลัพธ์การเรียนรู้ 3 ด้านที่ผู้เรียนจะได้รับหลังจบคาบนี้กันครับ`,
    durationMinutes: perSlideMin,
    alignedSlo: `SLO สัปดาห์ที่ ${weekNumber}`,
  });

  // Slides 3 to (2 + N): Content slides
  for (let i = 0; i < safeN; i++) {
    const slideNo = 3 + i;
    const subtopic =
      subtopics.length > 0
        ? subtopics[i % subtopics.length]
        : `${topicTitle} — ประเด็นหลักที่ ${i + 1}`;
    const subtopicHeading =
      subtopics.length > 0 && i >= subtopics.length
        ? `${subtopic} (ส่วนที่ ${Math.floor(i / subtopics.length) + 1})`
        : subtopic;
    const layout = layoutCycle[i % layoutCycle.length];
    const splitDirection = i % 2 === 0 ? 'image-left' : 'image-right';

    const bullets =
      layout === 'timeline-steps'
        ? [
            `ขั้นที่ 1 - ตั้งเป้าหมาย: กำหนดกรอบสำคัญของ ${subtopicHeading}`,
            `ขั้นที่ 2 - วิเคราะห์: แยกแยะปัจจัยและเงื่อนไขหลัก`,
            `ขั้นที่ 3 - ลงมือทำ: ประยุกต์ใช้กับตัวอย่างงานจริง`,
            `ขั้นที่ 4 - ประเมินผล: ตรวจสอบและปรับปรุงให้ดีขึ้น`,
          ]
        : layout === 'four-col-grid'
          ? [
              `มิติที่ 1 - หลักการ: นิยามสำคัญของ ${subtopicHeading}`,
              `มิติที่ 2 - เครื่องมือ: วิธีหรือแนวทางปฏิบัติหลัก`,
              `มิติที่ 3 - ตัวอย่าง: การนำไปใช้ในบริบทจริง`,
              `มิติที่ 4 - ข้อควรระวัง: จุดที่มักพลาดและวิธีป้องกัน`,
            ]
          : layout === 'hero-3cards'
            ? [
                `แนวคิดหลัก: สรุปสาระสำคัญของ ${subtopicHeading}`,
                `องค์ประกอบสำคัญ: ปัจจัยที่ต้องพิจารณาในการใช้งาน`,
                `การนำไปใช้จริง: ตัวอย่างที่เห็นผลชัดเจน`,
              ]
            : [
                `สาระสำคัญของ ${subtopicHeading} ในบริบท ${topicTitle}`,
                `หลักเกณฑ์สำคัญที่ผู้เรียนควรจำและแยกแยะได้`,
                `ตัวอย่างการนำไปใช้ในงานจริงอย่างมีประสิทธิภาพ`,
              ];

    slides.push({
      id: `slide-${weekNumber}-${ts}-${slideNo}`,
      slideNumber: slideNo,
      slideRole: 'content',
      phase: 'Core Content',
      sectionTag: `${SLIDE_ROLE_LABELS.content} (${i + 1}/${safeN})`,
      layout,
      splitDirection,
      title: `${i + 1}. ${subtopicHeading}`,
      bulletPoints: bullets,
      bigStatValue: layout === 'big-stat' ? '85%' : undefined,
      bigStatLabel: layout === 'big-stat' ? `ประเด็นสำคัญที่พบบ่อยใน ${subtopicHeading}` : undefined,
      bigStatValue2: layout === 'big-stat' ? '3x' : undefined,
      bigStatLabel2: layout === 'big-stat' ? 'เพิ่มประสิทธิภาพเมื่อวางแผนเป็นระบบ' : undefined,
      quoteText:
        layout === 'quote-takeaway'
          ? `หัวใจสำคัญของ ${subtopicHeading} คือการเข้าใจหลักการอย่างลึกซึ้งก่อนเลือกใช้เครื่องมือให้เหมาะกับบริบท`
          : undefined,
      quoteAuthor: layout === 'quote-takeaway' ? `Key Takeaway · สไลด์ที่ ${slideNo}` : undefined,
      tableHeaders:
        layout === 'comparison-table' ? ['ข้อดี / จุดแข็ง (Pros)', 'ข้อควรระวัง / ข้อจำกัด (Cons)'] : undefined,
      tableRows:
        layout === 'comparison-table'
          ? [
              [`ช่วยให้จัดการ ${subtopicHeading} ได้รวดเร็วและชัดเจน`, 'ต้องตรวจสอบข้อเท็จจริงและเงื่อนไขประกอบทุกครั้ง'],
              ['ลดข้อผิดพลาดซ้ำซ้อนในการทำงานจริง', 'อาจไม่เหมาะหากบริบทหรือข้อจำกัดแตกต่างกัน'],
              ['ต่อยอดเป็นมาตรฐานการทำงานของทีมได้ง่าย', 'ต้องทบทวนและอัปเดตให้ทันสมัยอยู่เสมอ'],
            ]
          : undefined,
      visualCue: `ภาพประกอบสไลด์ที่ ${slideNo} เรื่อง ${subtopicHeading}`,
      aiImagePrompt: `Clean modern educational presentation illustration depicting "${subtopicHeading}" for "${topicTitle}", minimalist editorial vector aesthetic, crisp lighting, ready for Google Sites`,
      cc0SearchKeywords: `education presentation ${i % 2 === 0 ? 'teamwork discussion' : 'workspace analysis'}`,
      imageKeywords: `education presentation ${i % 2 === 0 ? 'teamwork discussion' : 'workspace analysis'}`,
      imageCaption: `ภาพประกอบ: ${subtopicHeading}`,
      speakerNotes: `ในสไลด์ที่ ${slideNo} นี้ เราเจาะลึกหัวข้อ "${subtopicHeading}" ซึ่งเป็นเนื้อหาส่วนที่ ${i + 1} จาก ${safeN} หน้า โดยเน้นประเด็นกระชับและตัวอย่างที่ใช้ได้จริง`,
      durationMinutes: perSlideMin,
      alignedSlo: `SLO สัปดาห์ที่ ${weekNumber}`,
    });
  }

  const contentOnlySlides = slides.filter((s) => s.slideRole === 'content');
  const closingSlides = buildClosing4Slides({
    weekNumber,
    weekLabel,
    topicTitle,
    courseLabel,
    contentCount: safeN,
    contentSlides: contentOnlySlides,
    startSlideNumber: contentEnd + 1,
    perSlideMin,
    ts,
  });
  slides.push(...closingSlides);

  return {
    weekNumber,
    weekLabel,
    topicTitle: topicTitle || `สัปดาห์ที่ ${weekNumber}`,
    totalDurationMinutes: duration,
    targetSlideCount: totalSlides,
    themeNote: `Slide Layout & Design Studio (10 เลย์เอาต์) · ฟอนต์ ${designConfig.theme.fontFamily} · 16:9 Widescreen`,
    designConfig: {
      ...designConfig,
      outlineTemplateId: 'google-sites-blueprint',
      contentSlideCount: safeN,
      targetSlideCount: totalSlides,
      outlineSections: buildGoogleSitesBlueprintOutlineSections(safeN, summaryCount),
    },
    slides,
    generatedAt: new Date().toISOString(),
  };
}

function buildSummarySlidesFromContent(params: {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  contentCount?: number;
  contentSlides?: SlideItem[];
  startSlideNumber: number;
  perSlideMin?: number;
  ts?: number;
}): SlideItem[] {
  const {
    weekNumber,
    weekLabel,
    topicTitle,
    contentCount,
    contentSlides = [],
    startSlideNumber,
    perSlideMin = 4,
    ts = Date.now(),
  } = params;
  const safeTopic = topicTitle?.trim() || `บทเรียนสัปดาห์ที่ ${weekNumber}`;
  const effectiveContentCount = Math.max(
    1,
    contentCount || contentSlides.length || 10
  );
  const summaryCount = computeStage6SummarySlideCount(effectiveContentCount);
  const totalPoints = summaryCount * 4;

  // Build concise, memorable numbered points distilled from actual lesson content slides
  const distilledPoints: string[] = [];
  if (contentSlides.length > 0) {
    for (let idx = 0; idx < totalPoints; idx++) {
      const srcIdx = Math.min(
        contentSlides.length - 1,
        Math.floor((idx * contentSlides.length) / totalPoints)
      );
      const src = contentSlides[srcIdx];
      const rawTitle = (src?.title || '')
        .replace(/^\d+[\.\)]\s*/, '')
        .trim();
      const firstBullet = (src?.bulletPoints?.[0] || '')
        .replace(/^(?:ข้อที่|ขั้นที่|มิติที่|ประเด็นหลักที่)?\s*\d+\s*[:：\-–—]?\s*/, '')
        .trim();
      const shortHead = rawTitle.slice(0, 42) || `แก่นสำคัญข้อที่ ${idx + 1}`;
      const shortBody = (firstBullet || `ทบทวนหลักการและวิธีประยุกต์ใช้ของ ${shortHead}`).slice(0, 95);
      distilledPoints.push(`ข้อที่ ${idx + 1} — ${shortHead}: ${shortBody}`);
    }
  } else {
    const defaultKeys = [
      ['จับแก่นหลักให้ชัด', `เข้าใจความหมายและขอบเขตสำคัญของ ${safeTopic} เพื่อวางพื้นฐานได้ถูกต้อง`],
      ['เชื่อมโยงองค์ประกอบ', `แยกแยะปัจจัยและขั้นตอนหลักที่ส่งผลต่อการตัดสินใจใน ${safeTopic}`],
      ['ถอดบทเรียนกรณีศึกษา', `นำแนวทางจากกรณีศึกษามาปรับใช้ลดความเสี่ยงและข้อผิดพลาดในงานจริง`],
      ['เช็กลิสต์พร้อมใช้งาน', `ตรวจสอบความถูกต้องตามหลักการก่อนลงมือปฏิบัติจริงทุกครั้ง`],
    ];
    for (let idx = 0; idx < totalPoints; idx++) {
      const [kw, desc] = defaultKeys[idx % defaultKeys.length];
      distilledPoints.push(`ข้อที่ ${idx + 1} — ${kw}: ${desc}`);
    }
  }

  return Array.from({ length: summaryCount }, (_, sIdx) => {
    const pageBullets = distilledPoints.slice(sIdx * 4, sIdx * 4 + 4);
    const partSuffix = summaryCount > 1 ? ` (${sIdx + 1}/${summaryCount})` : '';
    return {
      id: `slide-${weekNumber}-${ts}-closing-summary-${sIdx + 1}`,
      slideNumber: startSlideNumber + sIdx,
      slideRole: 'summary' as SlideRoleType,
      phase: 'Wrap-up & Q&A' as SlidePhaseType,
      sectionTag:
        summaryCount > 1
          ? `${SLIDE_ROLE_LABELS.summary} (${sIdx + 1}/${summaryCount})`
          : SLIDE_ROLE_LABELS.summary,
      layout: 'four-col-grid' as SlideLayoutType,
      splitDirection: (sIdx % 2 === 0 ? 'image-left' : 'image-right') as 'image-left' | 'image-right',
      title: `สรุปประเด็นสำคัญ (จำง่าย)${partSuffix}: ${safeTopic}`,
      bulletPoints: pageBullets,
      visualCue: `การ์ดสรุป 4 ข้อจำง่าย${partSuffix} พร้อมคีย์เวิร์ดหลักของบทเรียน`,
      aiImagePrompt: `Minimalist visual summary note cards highlighting key takeaways for "${safeTopic}", clean editorial infographic style, bright balanced layout`,
      cc0SearchKeywords: sIdx % 2 === 0 ? 'summary checklist study notes' : 'key points notebook highlight desk',
      imageKeywords: sIdx % 2 === 0 ? 'summary checklist study notes' : 'key points notebook highlight desk',
      imageCaption: `สรุปประเด็นสำคัญประจำ ${weekLabel}${partSuffix}`,
      speakerNotes: `หน้านี้สรุปประเด็นสำคัญของเรื่อง ${safeTopic}${partSuffix} ออกมาเป็น 4 ข้อสั้น ๆ แบบจำง่าย เพื่อให้ผู้เรียนทบทวนและนำไปใช้ได้ทันทีครับ`,
      durationMinutes: perSlideMin,
      alignedSlo: `SLO สัปดาห์ที่ ${weekNumber}`,
    };
  });
}

function buildClosing4Slides(params: {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  courseLabel: string;
  contentCount?: number;
  contentSlides?: SlideItem[];
  startSlideNumber: number;
  perSlideMin?: number;
  ts?: number;
}): SlideItem[] {
  const {
    weekNumber,
    weekLabel,
    topicTitle,
    contentCount,
    contentSlides,
    startSlideNumber,
    perSlideMin = 4,
    ts = Date.now(),
  } = params;
  const safeTopic = topicTitle?.trim() || `บทเรียนสัปดาห์ที่ ${weekNumber}`;
  const summaryCountText = contentCount ? `ครบทั้ง ${contentCount} หน้า` : 'ครบทุกประเด็นสำคัญ';

  const summarySlides = buildSummarySlidesFromContent({
    weekNumber,
    weekLabel,
    topicTitle: safeTopic,
    contentCount,
    contentSlides,
    startSlideNumber: startSlideNumber + 2,
    perSlideMin,
    ts,
  });
  const afterSummaryNo = startSlideNumber + 2 + summarySlides.length;

  return [
    // 1. สไลด์กรณีศึกษา (Case Study)
    {
      id: `slide-${weekNumber}-${ts}-closing-case`,
      slideNumber: startSlideNumber,
      slideRole: 'case-study',
      phase: 'Case Study & Workshop',
      sectionTag: SLIDE_ROLE_LABELS['case-study'],
      layout: 'split-left-right',
      splitDirection: 'image-left',
      title: `กรณีศึกษา (Case Study): ${safeTopic}`,
      bulletPoints: [
        `บริบทจริง: สถานการณ์ที่องค์กรหรือผู้ปฏิบัติงานเผชิญโจทย์ด้าน ${safeTopic}`,
        `ปัญหาหลัก: ข้อจำกัด ความเสี่ยง และข้อมูลที่ต้องตรวจสอบก่อนตัดสินใจ`,
        `แนวทางแก้ไข: นำหลักการในบทเรียนมาวิเคราะห์และแก้ไขอย่างเป็นขั้นตอน`,
        `บทเรียนสำคัญ: ข้อคิดและแนวปฏิบัติที่นำไปปรับใช้กับงานจริงได้ทันที`,
      ],
      visualCue: 'ภาพสถานการณ์กรณีศึกษาคู่กรอบวิเคราะห์แบบ Split Left/Right',
      aiImagePrompt: `Modern case study workshop scene with team analyzing strategy notes for "${safeTopic}", bright natural light, clean editorial photography`,
      cc0SearchKeywords: 'case study team meeting analysis',
      imageKeywords: 'case study team meeting analysis',
      imageCaption: `กรณีศึกษาเชิงปฏิบัติประจำ ${weekLabel}`,
      speakerNotes: `มาดูกรณีศึกษาจริงกันครับ เพื่อเชื่อมโยงเนื้อหาบทเรียนเรื่อง ${safeTopic} เข้ากับการวิเคราะห์และตัดสินใจในสถานการณ์จริง`,
      durationMinutes: perSlideMin,
      alignedSlo: `SLO สัปดาห์ที่ ${weekNumber}`,
    },
    // 2. สไลด์ทบทวนเนื้อหา (Content Review)
    {
      id: `slide-${weekNumber}-${ts}-closing-review`,
      slideNumber: startSlideNumber + 1,
      slideRole: 'review',
      phase: 'Wrap-up & Q&A',
      sectionTag: SLIDE_ROLE_LABELS.review,
      layout: 'timeline-steps',
      splitDirection: 'image-right',
      title: `ทบทวนเนื้อหาสำคัญ (Content Review): ${safeTopic}`,
      bulletPoints: [
        `1. พื้นฐานและเป้าหมาย: ทำไม ${safeTopic} จึงสำคัญต่อการเรียนรู้`,
        `2. แก่นความรู้หลัก: สรุปประเด็นสำคัญ${summaryCountText}`,
        `3. บทเรียนกรณีศึกษา: จุดตัดสินใจและข้อควรระวังในการนำไปใช้`,
        `4. พร้อมต่อยอด: นำไปประยุกต์ในกิจกรรมและบทเรียนสัปดาห์ถัดไป`,
      ],
      visualCue: 'ไทม์ไลน์สรุปทบทวน 4 ขั้นตอนเชื่อมโยงทั้งบทเรียน',
      aiImagePrompt: `Clean visual roadmap summarizing four key learning takeaways for "${safeTopic}", minimalist educational infographic, crisp layout`,
      cc0SearchKeywords: 'notebook summary checklist study',
      imageKeywords: 'notebook summary checklist study',
      imageCaption: 'เส้นทางทบทวนเนื้อหาสำคัญตลอดทั้งบทเรียน',
      speakerNotes: `ก่อนจบคาบ เรามาทบทวน 4 ประเด็นสำคัญของบทเรียนเรื่อง ${safeTopic} ร่วมกันอีกครั้งครับ`,
      durationMinutes: perSlideMin,
      alignedSlo: `SLO สัปดาห์ที่ ${weekNumber}`,
    },
    // 3. สไลด์สรุปประเด็นสำคัญแบบจำง่าย (1..K หน้า ตามปริมาณเนื้อหา)
    ...summarySlides,
    // 4. สไลด์คำถามท้ายบท พร้อมคำตอบ (End-of-Chapter Q&A)
    {
      id: `slide-${weekNumber}-${ts}-closing-qa`,
      slideNumber: afterSummaryNo,
      slideRole: 'questions',
      phase: 'Wrap-up & Q&A',
      sectionTag: SLIDE_ROLE_LABELS.questions,
      layout: 'comparison-table',
      splitDirection: 'image-left',
      title: `คำถามท้ายบท พร้อมคำตอบ: ${safeTopic}`,
      tableHeaders: ['คำถามท้ายบท (Questions)', 'คำตอบ / เฉลย (Answers)'],
      tableRows: [
        [
          `ข้อที่ 1: แก่นหลักของ ${safeTopic} คืออะไร และมีความสำคัญอย่างไร?`,
          `แนวคำตอบ: คือหลักการสำคัญที่ช่วยให้ผู้เรียนเข้าใจกรอบแนวคิด แยกแยะเงื่อนไข และวางแผนปฏิบัติงานได้อย่างถูกต้อง`,
        ],
        [
          `ข้อที่ 2: จากกรณีศึกษา ปัจจัยใดที่ต้องพิจารณาก่อนตัดสินใจเลือกแนวทางแก้ไข?`,
          `แนวคำตอบ: ต้องพิจารณาข้อเท็จจริง ข้อจำกัด ความเสี่ยง และผลกระทบระยะยาวร่วมกับหลักฐานที่ตรวจสอบได้`,
        ],
        [
          `ข้อที่ 3: ผู้เรียนจะนำความรู้เรื่อง ${safeTopic} ไปประยุกต์ใช้กับงานจริงได้อย่างไร?`,
          `แนวคำตอบ: นำไปใช้เป็นเช็กลิสต์ตรวจสอบขั้นตอน วิเคราะห์ทางเลือก และประเมินผลลัพธ์ก่อนลงมือปฏิบัติจริง`,
        ],
      ],
      bulletPoints: [
        `ข้อที่ 1: แก่นหลักของ ${safeTopic} คืออะไร? — คำตอบ: กรอบแนวคิดสำคัญที่ใช้แยกแยะเงื่อนไขและวางแผนงานอย่างเป็นระบบ`,
        `ข้อที่ 2: ปัจจัยใดต้องพิจารณาก่อนตัดสินใจในกรณีศึกษา? — คำตอบ: ข้อเท็จจริง ข้อจำกัด ความเสี่ยง และหลักฐานที่ตรวจสอบได้`,
        `ข้อที่ 3: นำไปประยุกต์ใช้กับงานจริงอย่างไร? — คำตอบ: ใช้เป็นเช็กลิสต์ตรวจสอบขั้นตอนและประเมินผลลัพธ์ก่อนปฏิบัติจริง`,
      ],
      visualCue: 'ตาราง 2 ฝั่งจับคู่คำถามท้ายบท (Q1–Q3) กับคำตอบ/เฉลย (A1–A3) ชัดเจน',
      aiImagePrompt: `Modern educational Q&A discussion board illustration showing paired question and answer cards, clean minimal Google Sites aesthetic`,
      cc0SearchKeywords: 'students discussion questions classroom',
      imageKeywords: 'students discussion questions classroom',
      imageCaption: 'คำถามท้ายบท 3 ข้อ พร้อมเฉลยและแนวคำตอบ',
      speakerNotes: `ชวนผู้เรียนตอบคำถามท้ายบททั้ง 3 ข้อก่อน แล้วค่อยเปิดเฉลยและอภิปรายแนวคำตอบทีละข้อร่วมกันครับ`,
      durationMinutes: perSlideMin,
      alignedSlo: `SLO สัปดาห์ที่ ${weekNumber}`,
    },
    // 5. สไลด์ปกหลัง (Back Cover)
    {
      id: `slide-${weekNumber}-${ts}-closing-back`,
      slideNumber: afterSummaryNo + 1,
      slideRole: 'back-cover',
      phase: 'Wrap-up & Q&A',
      sectionTag: SLIDE_ROLE_LABELS['back-cover'],
      layout: 'title-hero',
      splitDirection: 'image-right',
      title: `สรุปและนำไปใช้ได้จริง`,
      subtitle: `จบบท: ${safeTopic}`,
      quoteText: `การเรียนรู้ที่ดีที่สุด เริ่มจากการเข้าใจแก่นหลักและนำ ${safeTopic} ไปลงมือทำจริง`,
      quoteAuthor: `จบบท: ${safeTopic}`,
      bulletPoints: [
        `จบบท: ${safeTopic}`,
        `ทบทวนสไลด์และกรณีศึกษาเพิ่มเติมได้ตามลำดับบทเรียน`,
      ],
      visualCue: 'หน้าปกหลังปิดบทเรียนสไตล์ Editorial พร้อมหัวข้อในการสอน',
      aiImagePrompt: `Warm minimalist closing scene representing "${safeTopic}", natural window light, calm editorial photography, 16:9`,
      cc0SearchKeywords: 'warm desk notebook pen window light',
      imageKeywords: 'warm desk notebook pen window light',
      imageCaption: '',
      speakerNotes: `ขอบคุณผู้เรียนทุกคนที่ตั้งใจเรียนเรื่อง ${safeTopic} วันนี้ครับ แล้วพบกันใหม่ในบทเรียนถัดไปครับ`,
      durationMinutes: perSlideMin,
      alignedSlo: `SLO สัปดาห์ที่ ${weekNumber}`,
    },
    // 6. สไลด์ท้ายสุด: แหล่งที่มาของภาพ (Image Sources)
    {
      id: `slide-${weekNumber}-${ts}-image-sources`,
      slideNumber: afterSummaryNo + 2,
      slideRole: 'image-sources',
      phase: 'Wrap-up & Q&A',
      sectionTag: SLIDE_ROLE_LABELS['image-sources'],
      layout: 'quote-takeaway',
      splitDirection: 'image-right',
      title: 'แหล่งที่มาของภาพ',
      subtitle: safeTopic,
      bulletPoints: [
        'แสดงรายการแหล่งที่มาและลิขสิทธิ์ของภาพประกอบทุกสไลด์โดยอัตโนมัติ',
      ],
      visualCue: 'สไลด์ท้ายสุดแสดงรายการแหล่งที่มาของภาพประกอบทั้งหมด',
      speakerNotes: `สไลด์หน้าสุดท้ายนี้รวบรวมแหล่งที่มาและเครดิตของภาพประกอบทุกภาพที่ใช้ในบทเรียนเรื่อง ${safeTopic}`,
      durationMinutes: 1,
      alignedSlo: `SLO สัปดาห์ที่ ${weekNumber}`,
    },
  ];
}

function buildStarterDemoDeck(params: {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  courseLabel: string;
  designConfig: SlideDesignConfig;
}): Stage6SlidesData {
  const { weekNumber, weekLabel, topicTitle, courseLabel, designConfig } = params;
  const demoTopic = topicTitle?.trim() || 'แนวทางการประยุกต์ใช้ AI ในการจัดการเรียนรู้';
  const ts = Date.now();
  const slides: SlideItem[] = [
    {
      id: `demo-${ts}-1`,
      slideNumber: 1,
      slideRole: 'cover',
      phase: 'Intro & Hook',
      sectionTag: SLIDE_ROLE_LABELS.cover,
      layout: 'title-hero',
      splitDirection: 'image-right',
      title: demoTopic,
      subtitle: demoTopic,
      bulletPoints: [
        'กระชับ อ่านง่าย แบบสไลด์นำเสนอจริง',
        'รองรับ 3 โทนสี (สว่าง · พาสเทล · เข้มพรีเมียม)',
        'คัดลอก HTML ฝังใน Google Sites ได้ทันที',
      ],
      visualCue: 'ภาพหน้าปกสไลด์สไตล์โมเดิร์นคู่หัวข้อหลักขนาดใหญ่',
      aiImagePrompt: `Clean modern university classroom with educator and digital presentation screen, minimalist editorial lighting, wide 16:9 composition`,
      cc0SearchKeywords: 'modern classroom digital learning laptop',
      imageKeywords: 'modern classroom digital learning laptop',
      imageCaption: `หน้าปกตัวอย่าง: ${demoTopic}`,
      speakerNotes: `สไลด์หน้าปกสำหรับเปิดบทเรียนเรื่อง ${demoTopic} สามารถคลิกแก้ข้อความบนหน้าสไลด์หรือเปลี่ยนเลย์เอาต์ได้ทันที`,
      durationMinutes: 5,
      alignedSlo: `SLO สัปดาห์ที่ ${weekNumber}`,
    },
    {
      id: `demo-${ts}-2`,
      slideNumber: 2,
      slideRole: 'outcomes',
      phase: 'Intro & Hook',
      sectionTag: SLIDE_ROLE_LABELS.outcomes,
      layout: 'hero-3cards',
      splitDirection: 'image-left',
      title: `3 ประโยชน์หลักของการประยุกต์ใช้ในชั้นเรียน`,
      bulletPoints: [
        'ออกแบบสื่อไวขึ้น: ลดเวลาเตรียมโครงสไลด์และใบงานลงกว่าครึ่ง',
        'เรียนรู้เฉพาะบุคคล: ปรับตัวอย่างและแบบฝึกหัดให้เหมาะกับผู้เรียนแต่ละกลุ่ม',
        'วัดผลแม่นยำขึ้น: สร้างรูบริกและข้อเสนอแนะเชิงสร้างสรรค์ได้ทันที',
      ],
      visualCue: 'การ์ด 3 คอลัมน์เปรียบเทียบประโยชน์หลักอย่างกระชับ',
      aiImagePrompt: `Three minimalist educational concept icons for speed, personalization, and analytics, soft clean geometric style`,
      cc0SearchKeywords: 'students collaboration tablet study',
      imageKeywords: 'students collaboration tablet study',
      imageCaption: '3 จุดเด่นของการจัดการเรียนรู้ยุคใหม่',
      speakerNotes: `ชวนผู้เรียนเห็นภาพประโยชน์ 3 ด้านก่อนลงลึกในขั้นตอนปฏิบัติจริง`,
      durationMinutes: 10,
      alignedSlo: `SLO สัปดาห์ที่ ${weekNumber}`,
    },
    {
      id: `demo-${ts}-3`,
      slideNumber: 3,
      slideRole: 'content',
      phase: 'Core Content',
      sectionTag: SLIDE_ROLE_LABELS.content,
      layout: 'timeline-steps',
      splitDirection: 'image-left',
      title: '4 ขั้นตอนการออกแบบการเรียนรู้ร่วมกับเครื่องมือดิจิทัล',
      bulletPoints: [
        '1. กำหนดผลลัพธ์: ระบุ CLO/SLO ที่ต้องการวัดผลให้ชัด',
        '2. ร่างเนื้อหา & สื่อ: ใช้เทมเพลตสไลด์จัดโครงเรื่องทีละประเด็น',
        '3. ตรวจสอบโดยผู้สอน: คัดกรองความถูกต้องและปรับภาษาให้เหมาะกับผู้เรียน',
        '4. นำไปใช้ & สะท้อนผล: จัดกิจกรรมในห้องและเก็บฟีดแบ็กปรับปรุง',
      ],
      visualCue: 'เส้นทางขั้นตอน 1-2-3-4 แบบแนวนอนพร้อมเส้นเชื่อมโยง',
      aiImagePrompt: `Clean four-step horizontal educational workflow infographic diagram, modern flat design, crisp typography`,
      cc0SearchKeywords: 'planning whiteboard sticky notes steps',
      imageKeywords: 'planning whiteboard sticky notes steps',
      imageCaption: 'กระบวนการทำงาน 4 ขั้นตอนอย่างเป็นระบบ',
      speakerNotes: `เน้นย้ำว่าขั้นที่ 3 คือหัวใจสำคัญ ผู้สอนต้องเป็นผู้ตรวจสอบความถูกต้องเสมอ`,
      durationMinutes: 15,
      alignedSlo: `SLO สัปดาห์ที่ ${weekNumber}`,
    },
    {
      id: `demo-${ts}-4`,
      slideNumber: 4,
      slideRole: 'content',
      phase: 'Core Content',
      sectionTag: SLIDE_ROLE_LABELS.content,
      layout: 'big-stat',
      splitDirection: 'image-right',
      title: 'ผลลัพธ์เชิงประจักษ์และข้อสรุปสำคัญ',
      bigStatValue: '60%',
      bigStatLabel: 'ลดเวลาเตรียมสไลด์และโครงสร้างสื่อการสอน',
      bigStatValue2: '2.4x',
      bigStatLabel2: 'เพิ่มเวลาจัดกิจกรรม Active Learning ในชั้นเรียน',
      bulletPoints: [
        'ใช้เทคโนโลยีเป็นผู้ช่วยลดงานซ้ำซ้อน ไม่ใช่แทนที่บทบาทผู้สอน',
        'เนื้อหาบนสไลด์ควรกระชับ ชัดเจน และมีภาพประกอบเชื่อมโยงเสมอ',
        'ลองกดสลับเลย์เอาต์ด้านบนทั้ง 10 แบบเพื่อดูการปรับหน้าอัตโนมัติ',
      ],
      quoteText: 'เทคโนโลยีที่ดีที่สุดในห้องเรียน คือเทคโนโลยีที่คืนเวลาให้ครูได้ดูแลผู้เรียนมากขึ้น',
      quoteAuthor: `ข้อคิดปิดท้าย · ${demoTopic}`,
      tableHeaders: ['ข้อดี / จุดแข็ง (Pros)', 'ข้อควรระวัง (Cons)'],
      tableRows: [
        ['สร้างโครงสไลด์และตัวอย่างประกอบได้รวดเร็ว', 'ต้องตรวจสอบความถูกต้องและแหล่งอ้างอิงเสมอ'],
        ['ปรับระดับภาษาและกิจกรรมให้เหมาะกับผู้เรียน', 'ไม่ควรคัดลอกคำตอบโดยไม่ผ่านการวิเคราะห์'],
      ],
      visualCue: 'ตัวเลขสถิติเด่น 2 ค่าคู่ข้อสรุปกระชับ 3 ประเด็น',
      aiImagePrompt: `Minimalist data dashboard illustration showing upward learning engagement metrics, clean modern presentation graphics`,
      cc0SearchKeywords: 'data presentation chart classroom',
      imageKeywords: 'data presentation chart classroom',
      imageCaption: 'ตัวเลขสรุปประสิทธิภาพการจัดการเรียนรู้',
      speakerNotes: `ปิดท้ายเนื้อหาหลักด้วยตัวเลขสำคัญก่อนเข้าสู่กรณีศึกษา ทบทวน คำถามท้ายบทพร้อมคำตอบ และปกหลัง`,
      durationMinutes: 8,
      alignedSlo: `SLO สัปดาห์ที่ ${weekNumber}`,
    },
    ...buildClosing4Slides({
      weekNumber,
      weekLabel,
      topicTitle: demoTopic,
      courseLabel: courseLabel || 'ต้นแบบสไลด์การสอน 16:9',
      contentCount: 2,
      startSlideNumber: 5,
      perSlideMin: 5,
      ts,
    }),
  ];

  return {
    weekNumber,
    weekLabel,
    topicTitle: demoTopic,
    totalDurationMinutes: 60,
    targetSlideCount: slides.length,
    themeNote: `สไลด์ตัวอย่างพร้อมส่วนท้ายครบ 5 ส่วน (รวมสไลด์สรุป) · Slide Layout & Design Studio (10 เลย์เอาต์)`,
    designConfig: {
      ...designConfig,
      outlineTemplateId: 'google-sites-blueprint',
      contentSlideCount: 2,
      targetSlideCount: slides.length,
    },
    slides,
    generatedAt: new Date().toISOString(),
  };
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
  if (templateId === 'google-sites-blueprint') {
    return (
      <div className="w-full h-14 rounded-md bg-[#F8FAFC] border border-sky-200 overflow-hidden p-1.5 flex flex-col justify-between gap-1">
        <div className="h-3.5 rounded-sm bg-gradient-to-r from-[#E0F2FE] via-[#D1FAE5] to-[#FCE7F3] border border-sky-200/70 px-1.5 flex items-center justify-between">
          <div className="h-1.5 w-12 rounded-xs bg-[#0284C7]" />
          <div className="h-1.5 w-4 rounded-xs bg-[#EC4899]/70" />
        </div>
        <div className="grid grid-cols-3 gap-1 flex-1">
          <div className="rounded-sm bg-[#E0F2FE] border border-[#7DD3FC]" />
          <div className="rounded-sm bg-[#D1FAE5] border border-[#6EE7B7]" />
          <div className="rounded-sm bg-[#FCE7F3] border border-[#F9A8D4]" />
        </div>
      </div>
    );
  }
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
  const contentCount =
    slideCount && slideCount >= STAGE6_MIN_SLIDES
      ? inferStage6ContentSlideCountFromTotal(slideCount)
      : 10;
  const safeCount = computeStage6BlueprintTotalSlides(contentCount);
  const templateId: SlideOutlineTemplateId = 'google-sites-blueprint';
  const presetId = SLIDE_OUTLINE_TEMPLATES[templateId].defaultThemePreset;
  const preset = SLIDE_THEME_PRESETS[presetId];
  const defaultAudienceProfile =
    STAGE6_AUDIENCE_PROFILES.find((p) => p.id === 'Gen Z') || STAGE6_AUDIENCE_PROFILES[0];
  return {
    audience: defaultAudienceProfile.id,
    audienceCustomRequirements: '',
    languageStyle: defaultAudienceProfile.defaultLanguageStyle,
    bloomLevels: [...DEFAULT_SLIDE_BLOOM_LEVELS],
    durationMinutes: 90,
    targetSlideCount: safeCount,
    contentSlideCount: contentCount,
    outlineTemplateId: templateId,
    outlineSections: buildGoogleSitesBlueprintOutlineSections(contentCount),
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
  if (
    msg.includes('ตรวจภาษา') ||
    msg.includes('ตรวจซ้ำ') ||
    msg.includes('กลุ่มเป้าหมาย') ||
    msg.includes('วิเคราะห์ความเข้าใจง่าย') ||
    msg.includes('ปรับภาษา')
  ) {
    if (msg.includes('รอบที่ 3')) return { percent: 96, stepIndex: 3 };
    if (msg.includes('รอบที่ 2')) return { percent: 92, stepIndex: 3 };
    return { percent: 85, stepIndex: 3 };
  }
  if (msg.includes('CC0') || msg.includes('รูปภาพ') || msg.includes('Pixabay')) {
    const match = msg.match(/\((\d+)\/(\d+)/);
    if (match) {
      const done = Number(match[1]) || 0;
      const total = Math.max(1, Number(match[2]) || 1);
      return { percent: Math.min(78, 52 + Math.round((done / total) * 26)), stepIndex: 2 };
    }
    return { percent: 62, stepIndex: 2 };
  }
  if (msg.includes('ร่างเนื้อหา') || msg.includes('ออกแบบสไลด์') || msg.includes('โมเดล')) {
    return { percent: 34, stepIndex: 1 };
  }
  return { percent: 15, stepIndex: 0 };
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
  generatedWeekNumbers = [],
  savedDriveWeekNumbers = [],
  onDriveSignIn,
  onOpenDriveSettings,
  onUploadToDrive,
  onBatchGenerateAndSaveToDrive,
  onDeleteDriveRecord,
  tqfData = null,
  syllabusData = null,
  stage3Mapping = null,
  stage5Textbook = null,
  onUpdateStage5Textbook,
}: Stage6SlidesViewProps) {
  const [instructorReviewTriggerCount, setInstructorReviewTriggerCount] = useState(0);
  const [activeStage6SubTab, setActiveStage6SubTab] = useState<'studio' | 'audience-check'>('studio');
  const [audienceCheckImportCount, setAudienceCheckImportCount] = useState(0);
  // Design Configuration State
  const [designConfig, setDesignConfig] = useState<SlideDesignConfig>(() => {
    if (data?.designConfig) {
      const tplId: SlideOutlineTemplateId =
        data.designConfig.outlineTemplateId &&
        data.designConfig.outlineTemplateId in SLIDE_OUTLINE_TEMPLATES
          ? data.designConfig.outlineTemplateId
          : 'google-sites-blueprint';
      const contentCount = clampStage6ContentSlideCount(
        data.designConfig.contentSlideCount ??
          inferStage6ContentSlideCountFromTotal(
            data.designConfig.targetSlideCount || data.slides.length || 18
          )
      );
      const savedSummarySec = Array.isArray(data.designConfig.outlineSections)
        ? data.designConfig.outlineSections.find(
            (s) => s.slideRole === 'summary' || s.id === 'gsb-sec-summary'
          )
        : undefined;
      const summaryCount =
        savedSummarySec && Number.isFinite(Number(savedSummarySec.slideCount)) && Number(savedSummarySec.slideCount) >= 1
          ? Math.min(8, Math.max(1, Math.round(Number(savedSummarySec.slideCount))))
          : computeStage6SummarySlideCount(contentCount);
      const safeCount =
        tplId === 'google-sites-blueprint'
          ? computeStage6BlueprintTotalSlides(contentCount, summaryCount)
          : clampStage6SlideCount(data.designConfig.targetSlideCount || targetSlideCount || 18);
      const hasSummarySection = Boolean(savedSummarySec);
      const existingSections =
        Array.isArray(data.designConfig.outlineSections) &&
        data.designConfig.outlineSections.length > 0 &&
        (tplId !== 'google-sites-blueprint' || hasSummarySection)
          ? data.designConfig.outlineSections.map((s) => ({ ...s }))
          : tplId === 'google-sites-blueprint'
            ? buildGoogleSitesBlueprintOutlineSections(contentCount, summaryCount)
            : buildScaledOutlineSections(tplId, safeCount);
      return {
        ...data.designConfig,
        targetSlideCount: safeCount,
        contentSlideCount: contentCount,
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
    return getDefaultDesignConfig(targetSlideCount || 18);
  });

  // Content Slide Count (N) & Total Slide Count free-typing states + Outline Editor state
  const [contentCountInput, setContentCountInput] = useState<string>(() =>
    String(
      clampStage6ContentSlideCount(
        data?.designConfig?.contentSlideCount ??
          inferStage6ContentSlideCountFromTotal(
            data?.designConfig?.targetSlideCount || targetSlideCount || 18
          )
      )
    )
  );
  const [slideCountInput, setSlideCountInput] = useState<string>(() =>
    String(clampStage6SlideCount(data?.designConfig?.targetSlideCount || targetSlideCount || 18))
  );
  const [copiedField, setCopiedField] = useState<'prompt' | 'cc0' | 'text' | 'html' | null>(null);
  const [outlineEditorOpen, setOutlineEditorOpen] = useState<boolean>(false);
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
  const [refreshingAllImages, setRefreshingAllImages] = useState(false);

  // Slide Background Image Customizer State (Upload / CC0 Search / URL / Scrim)
  const [bgScope, setBgScope] = useState<'current' | 'all'>('current');
  const [bgCc0PickerOpen, setBgCc0PickerOpen] = useState(false);
  const [bgCc0Query, setBgCc0Query] = useState('minimal abstract light background');
  const [bgCc0Results, setBgCc0Results] = useState<Cc0ImageCandidate[]>([]);
  const [bgCc0Loading, setBgCc0Loading] = useState(false);
  const [bgCc0Error, setBgCc0Error] = useState<string | null>(null);

  // AI Illustration Generator State (Gemini Vector Studio)
  const [aiImageStyle, setAiImageStyle] = useState<
    'infographic' | 'editorial-vector' | 'diagram-flowchart' | 'minimal-scene'
  >('infographic');
  const [aiImageTarget, setAiImageTarget] = useState<'illustration' | 'background'>('illustration');
  const [aiImageLoading, setAiImageLoading] = useState(false);
  const [aiImageError, setAiImageError] = useState<string | null>(null);
  const [aiImageSuccess, setAiImageSuccess] = useState<string | null>(null);

  // Extra Media Attribution Form State
  const [showAddMediaForm, setShowAddMediaForm] = useState(false);
  const [newMediaTitle, setNewMediaTitle] = useState('');
  const [newMediaType, setNewMediaType] = useState<'image' | 'video' | 'document' | 'audio' | 'other'>('image');
  const [newMediaUrl, setNewMediaUrl] = useState('');
  const [newMediaCredit, setNewMediaCredit] = useState('');
  const [newMediaLicense, setNewMediaLicense] = useState('CC0 / เพื่อการศึกษา');
  const [newMediaSlideNum, setNewMediaSlideNum] = useState('');

  // PPTX Export & Pre/Post Verification State
  const [exportingPptx, setExportingPptx] = useState(false);
  const [exportPercent, setExportPercent] = useState(0);
  const [exportStatusText, setExportStatusText] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [auditingSlides, setAuditingSlides] = useState(false);
  const [preAuditReport, setPreAuditReport] = useState<Stage6PreExportAuditResult | null>(null);
  const [postVerifyReport, setPostVerifyReport] = useState<Stage6PostExportVerifyResult | null>(null);
  const [autoLayoutMsg, setAutoLayoutMsg] = useState<string | null>(null);

  // AI Target-Audience Readability Analyzer State (Stage 6)
  const [analyzingReadability, setAnalyzingReadability] = useState(false);
  const [readabilityStatusMsg, setReadabilityStatusMsg] = useState('');
  const [readabilityError, setReadabilityError] = useState<string | null>(null);
  const [readabilityResult, setReadabilityResult] =
    useState<Stage6ReadabilityAnalysisResult | null>(null);
  const [readabilityReportOpen, setReadabilityReportOpen] = useState(true);

  // Google Drive Upload Panel State (Stage 6 Only — Default to Google Slides)
  const [driveUploadMode, setDriveUploadMode] = useState<'pptx' | 'gslides'>('gslides');
  const [driveCustomFileName, setDriveCustomFileName] = useState('');
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [driveUploadPercent, setDriveUploadPercent] = useState(0);
  const [driveUploadStatus, setDriveUploadStatus] = useState('');
  const [driveUploadError, setDriveUploadError] = useState<string | null>(null);
  const [driveUploadSuccessMsg, setDriveUploadSuccessMsg] = useState<string | null>(null);
  const [pendingDeleteRecord, setPendingDeleteRecord] = useState<DriveSavedRecord | null>(null);
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null);

  // Batch Generate All Weeks + Full Bundle Save to Google Drive (Stage 6 Only)
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchSelectedWeeks, setBatchSelectedWeeks] = useState<number[]>(() =>
    Array.from({ length: 15 }, (_, i) => i + 1)
  );
  const [batchSkipExisting, setBatchSkipExisting] = useState(false);
  const [batchSlideFormat, setBatchSlideFormat] = useState<'gslides' | 'pptx'>('gslides');
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchPercent, setBatchPercent] = useState(0);
  const [batchMessage, setBatchMessage] = useState('');
  const [batchCurrentWeek, setBatchCurrentWeek] = useState<number | null>(null);
  const [batchTotalTargetWeeks, setBatchTotalTargetWeeks] = useState(0);
  const [batchResults, setBatchResults] = useState<Stage6BatchWeekResult[]>([]);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchCancelled, setBatchCancelled] = useState(false);
  const batchCancelRef = useRef(false);
  const batchProgressRef = useRef<HTMLDivElement | null>(null);

  const localImageInputRef = useRef<HTMLInputElement | null>(null);
  const localBgImageInputRef = useRef<HTMLInputElement | null>(null);
  const extraMediaFileInputRef = useRef<HTMLInputElement | null>(null);
  const multiDriveFilesInputRef = useRef<HTMLInputElement | null>(null);
  const docFileInputRef = useRef<HTMLInputElement | null>(null);
  const slideTemplateFileInputRef = useRef<HTMLInputElement | null>(null);
  const localPptxDriveInputRef = useRef<HTMLInputElement | null>(null);
  const driveSectionRef = useRef<HTMLDivElement | null>(null);
  const extraLocalFilesRef = useRef<Map<string, File>>(new Map());

  // Sync designConfig when switching weeks with saved deck
  useEffect(() => {
    if (data?.designConfig) {
      const tplId: SlideOutlineTemplateId =
        data.designConfig.outlineTemplateId &&
        data.designConfig.outlineTemplateId in SLIDE_OUTLINE_TEMPLATES
          ? data.designConfig.outlineTemplateId
          : 'google-sites-blueprint';
      const contentCount = clampStage6ContentSlideCount(
        data.designConfig.contentSlideCount ??
          inferStage6ContentSlideCountFromTotal(
            data.designConfig.targetSlideCount || data.slides.length || 18
          )
      );
      const savedSummarySec = Array.isArray(data.designConfig.outlineSections)
        ? data.designConfig.outlineSections.find(
            (s) => s.slideRole === 'summary' || s.id === 'gsb-sec-summary'
          )
        : undefined;
      const summaryCount =
        savedSummarySec && Number.isFinite(Number(savedSummarySec.slideCount)) && Number(savedSummarySec.slideCount) >= 1
          ? Math.min(8, Math.max(1, Math.round(Number(savedSummarySec.slideCount))))
          : computeStage6SummarySlideCount(contentCount);
      const safeCount =
        tplId === 'google-sites-blueprint'
          ? computeStage6BlueprintTotalSlides(contentCount, summaryCount)
          : clampStage6SlideCount(
              data.designConfig.targetSlideCount || data.slides.length || targetSlideCount || 18
            );
      const hasSummarySection = Boolean(savedSummarySec);
      const existingSections =
        Array.isArray(data.designConfig.outlineSections) &&
        data.designConfig.outlineSections.length > 0 &&
        (tplId !== 'google-sites-blueprint' || hasSummarySection)
          ? data.designConfig.outlineSections.map((s) => ({ ...s }))
          : tplId === 'google-sites-blueprint'
            ? buildGoogleSitesBlueprintOutlineSections(contentCount, summaryCount)
            : buildScaledOutlineSections(tplId, safeCount);
      setDesignConfig({
        ...data.designConfig,
        targetSlideCount: safeCount,
        contentSlideCount: contentCount,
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
      setContentCountInput(String(contentCount));
      setSlideCountInput(String(safeCount));
    }
    setActiveSlideIndex(0);
    setCc0PickerOpen(false);
    setDriveUploadSuccessMsg(null);
    setDriveUploadError(null);
    setOutlineDraftError(null);
    if (data?.autoReadabilityReport) {
      setReadabilityResult({
        ...data.autoReadabilityReport,
        slides: data.slides || [],
      });
      setReadabilityReportOpen(true);
    } else {
      setReadabilityResult(null);
    }
  }, [data?.generatedAt, weekNumber]);

  const activeTemplateId: SlideOutlineTemplateId =
    designConfig.outlineTemplateId &&
    designConfig.outlineTemplateId in SLIDE_OUTLINE_TEMPLATES
      ? designConfig.outlineTemplateId
      : 'google-sites-blueprint';

  const activeContentSlideCount = clampStage6ContentSlideCount(
    designConfig.contentSlideCount ??
      inferStage6ContentSlideCountFromTotal(designConfig.targetSlideCount || 18)
  );
  const customSummarySection = Array.isArray(designConfig.outlineSections)
    ? designConfig.outlineSections.find((s) => s.slideRole === 'summary' || s.id === 'gsb-sec-summary')
    : undefined;
  const activeSummarySlideCount =
    customSummarySection &&
    Number.isFinite(Number(customSummarySection.slideCount)) &&
    Number(customSummarySection.slideCount) >= 1
      ? Math.min(8, Math.max(1, Math.round(Number(customSummarySection.slideCount))))
      : computeStage6SummarySlideCount(activeContentSlideCount);
  const activeBlueprintTotalSlides = computeStage6BlueprintTotalSlides(
    activeContentSlideCount,
    activeSummarySlideCount
  );

  const outlineSections: SlideOutlineSection[] = useMemo(() => {
    if (Array.isArray(designConfig.outlineSections) && designConfig.outlineSections.length > 0) {
      return designConfig.outlineSections;
    }
    return buildScaledOutlineSections(activeTemplateId, designConfig.targetSlideCount || 18);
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

  // Sync diverse basic settings & deck-wide background changes into both designConfig and active Stage6SlidesData
  const updateDeckDesignConfig = (patch: Partial<SlideDesignConfig>) => {
    setDesignConfig((prev) => {
      const nextCfg: SlideDesignConfig = {
        ...prev,
        ...patch,
      };
      if (data) {
        const clearsPerSlideBg =
          'backgroundMode' in patch ||
          'backgroundColorHex' in patch ||
          'backgroundGradientId' in patch ||
          'backgroundGradientDirection' in patch ||
          'backgroundPatternId' in patch ||
          'backgroundImageUrl' in patch ||
          'backgroundImageFit' in patch ||
          'backgroundOverlayOpacity' in patch ||
          'backgroundOverlayTone' in patch;

        const nextSlides = clearsPerSlideBg
          ? data.slides.map((s) => ({
              ...s,
              ...('backgroundMode' in patch ? { backgroundMode: undefined } : {}),
              ...('backgroundColorHex' in patch ? { backgroundColorHex: undefined } : {}),
              ...('backgroundGradientId' in patch ? { backgroundGradientId: undefined } : {}),
              ...('backgroundGradientDirection' in patch
                ? { backgroundGradientDirection: undefined }
                : {}),
              ...('backgroundPatternId' in patch ? { backgroundPatternId: undefined } : {}),
              ...('backgroundImageFit' in patch ? { backgroundImageFit: undefined } : {}),
              ...('backgroundImageUrl' in patch ? { backgroundImageUrl: undefined } : {}),
              ...('backgroundImageCredit' in patch ? { backgroundImageCredit: undefined } : {}),
              ...('backgroundImageSourceType' in patch
                ? { backgroundImageSourceType: undefined }
                : {}),
              ...('backgroundImageSourceUrl' in patch
                ? { backgroundImageSourceUrl: undefined }
                : {}),
              ...('backgroundImageLicense' in patch ? { backgroundImageLicense: undefined } : {}),
              ...('backgroundImageFileName' in patch ? { backgroundImageFileName: undefined } : {}),
              ...('backgroundOverlayOpacity' in patch
                ? { backgroundOverlayOpacity: undefined }
                : {}),
              ...('backgroundOverlayTone' in patch ? { backgroundOverlayTone: undefined } : {}),
            }))
          : data.slides;

        onChange({
          ...data,
          designConfig: nextCfg,
          slides: nextSlides,
        });
      }
      return nextCfg;
    });
  };

  const applyContentSlideCount = (nextN: number) => {
    const safeN = clampStage6ContentSlideCount(nextN);
    const summaryCount = computeStage6SummarySlideCount(safeN);
    const total = computeStage6BlueprintTotalSlides(safeN, summaryCount);
    setContentCountInput(String(safeN));
    setSlideCountInput(String(total));
    setDesignConfig((prev) => ({
      ...prev,
      outlineTemplateId: 'google-sites-blueprint',
      contentSlideCount: safeN,
      targetSlideCount: total,
      outlineSections: buildGoogleSitesBlueprintOutlineSections(safeN, summaryCount),
      bodyFontSizePt: STAGE6_BODY_FONT_SIZE_PT,
    }));
    onChangeTargetSlideCount(total);
  };

  const applyTargetSlideCount = (nextCount: number) => {
    const safe = clampStage6SlideCount(nextCount);
    setSlideCountInput(String(safe));
    if (activeTemplateId === 'google-sites-blueprint') {
      const safeN = inferStage6ContentSlideCountFromTotal(safe);
      const summaryCount = computeStage6SummarySlideCount(safeN);
      const total = computeStage6BlueprintTotalSlides(safeN, summaryCount);
      setContentCountInput(String(safeN));
      setSlideCountInput(String(total));
      setDesignConfig((prev) => ({
        ...prev,
        contentSlideCount: safeN,
        targetSlideCount: total,
        outlineSections: buildGoogleSitesBlueprintOutlineSections(safeN, summaryCount),
        bodyFontSizePt: STAGE6_BODY_FONT_SIZE_PT,
      }));
      onChangeTargetSlideCount(total);
      return;
    }
    setDesignConfig((prev) => {
      const currentSections =
        Array.isArray(prev.outlineSections) && prev.outlineSections.length > 0
          ? prev.outlineSections
          : buildScaledOutlineSections(prev.outlineTemplateId || 'google-sites-blueprint', safe);
      const scaled = scaleSectionsPreservingContent(currentSections, safe);
      return {
        ...prev,
        targetSlideCount: safe,
        contentSlideCount: inferStage6ContentSlideCountFromTotal(safe),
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
      const safeN = clampStage6ContentSlideCount(
        prev.contentSlideCount ?? inferStage6ContentSlideCountFromTotal(prev.targetSlideCount || 18)
      );
      const safeCount =
        templateId === 'google-sites-blueprint'
          ? computeStage6BlueprintTotalSlides(safeN)
          : clampStage6SlideCount(prev.targetSlideCount || 18);
      const nextSections =
        templateId === 'google-sites-blueprint'
          ? buildGoogleSitesBlueprintOutlineSections(safeN)
          : buildScaledOutlineSections(templateId, safeCount);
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
        targetSlideCount: safeCount,
        contentSlideCount: safeN,
        outlineTemplateId: templateId,
        outlineSections: nextSections,
        bodyFontSizePt: STAGE6_BODY_FONT_SIZE_PT,
        theme: nextTheme,
      };
      setSlideCountInput(String(safeCount));
      setContentCountInput(String(safeN));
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
        audienceCustomRequirements: designConfig.audienceCustomRequirements,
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
        maxPolls: 360,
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

  const buildFinalDesignConfigForGeneration = (): SlideDesignConfig => {
    const isBlueprint = activeTemplateId === 'google-sites-blueprint';
    const safeN = clampStage6ContentSlideCount(activeContentSlideCount);
    const desiredCount = isBlueprint
      ? computeStage6BlueprintTotalSlides(safeN, activeSummarySlideCount)
      : clampStage6SlideCount(
          outlineTotalSlides >= STAGE6_MIN_SLIDES && outlineTotalSlides <= STAGE6_MAX_SLIDES
            ? outlineTotalSlides
            : designConfig.targetSlideCount || 18
        );
    const normalizedSections = isBlueprint
      ? buildGoogleSitesBlueprintOutlineSections(safeN, activeSummarySlideCount)
      : scaleSectionsPreservingContent(outlineSections, desiredCount);
    const finalConfig: SlideDesignConfig = {
      ...designConfig,
      targetSlideCount: desiredCount,
      contentSlideCount: safeN,
      outlineTemplateId: activeTemplateId,
      outlineSections: normalizedSections,
      bodyFontSizePt: STAGE6_BODY_FONT_SIZE_PT,
    };
    setDesignConfig(finalConfig);
    setSlideCountInput(String(desiredCount));
    setContentCountInput(String(safeN));
    onChangeTargetSlideCount(desiredCount);
    return finalConfig;
  };

  // Trigger Stage 6 AI Slide Generation
  const handleTriggerGenerate = () => {
    const finalConfig = buildFinalDesignConfigForGeneration();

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

  const generatedWeekSet = useMemo(() => new Set(generatedWeekNumbers), [generatedWeekNumbers]);
  const savedDriveWeekSet = useMemo(() => new Set(savedDriveWeekNumbers), [savedDriveWeekNumbers]);

  const openBatchGenerateModal = () => {
    const allNums = availableWeeks.map((w) => w.weekNumber);
    setBatchSelectedWeeks(allNums.length > 0 ? allNums : Array.from({ length: 15 }, (_, i) => i + 1));
    setBatchSlideFormat('gslides');
    setBatchError(null);
    setBatchModalOpen(true);
  };

  const toggleBatchWeek = (wk: number) => {
    setBatchSelectedWeeks((prev) =>
      prev.includes(wk) ? prev.filter((item) => item !== wk) : [...prev, wk].sort((a, b) => a - b)
    );
  };

  const handleConfirmBatchGenerateAndSave = async () => {
    if (!onBatchGenerateAndSaveToDrive || batchSelectedWeeks.length === 0 || batchRunning) {
      return;
    }

    const finalConfig = buildFinalDesignConfigForGeneration();
    const weekTopicsByNumber: Record<number, { mainTopic: string; subtopics: string[] }> = {};
    for (const wkOpt of availableWeeks) {
      weekTopicsByNumber[wkOpt.weekNumber] = {
        mainTopic: wkOpt.mainTopic,
        subtopics: wkOpt.subtopics || [],
      };
    }

    const orderedWeeks = [...batchSelectedWeeks].sort((a, b) => a - b);
    setBatchModalOpen(false);
    setBatchRunning(true);
    setBatchCancelled(false);
    batchCancelRef.current = false;
    setBatchError(null);
    setBatchResults([]);
    setBatchPercent(2);
    setBatchCurrentWeek(orderedWeeks[0]);
    setBatchTotalTargetWeeks(orderedWeeks.length);
    setBatchMessage(
      `กำลังเตรียมสร้างสไลด์ ${orderedWeeks.length} สัปดาห์ (${finalConfig.targetSlideCount} หน้า/สัปดาห์) และบันทึกครบชุดเข้า Google Drive...`
    );

    setTimeout(() => {
      batchProgressRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);

    try {
      const finalResults = await onBatchGenerateAndSaveToDrive({
        weekNumbers: orderedWeeks,
        designConfig: finalConfig,
        weekTopicsByNumber,
        customSourceText: customParsedDoc
          ? `${customParsedDoc.courseTitle}\n\n${customParsedDoc.extractedSummary}`
          : pastedText.trim() || undefined,
        skipExistingSlides: batchSkipExisting,
        bundleSlideFormat: batchSlideFormat,
        shouldCancel: () => batchCancelRef.current,
        onProgress: (info) => {
          setBatchPercent(info.percent);
          setBatchMessage(info.message);
          setBatchCurrentWeek(info.weekNumber);
          setBatchResults(info.results);
        },
      });
      setBatchResults(finalResults);
      const okCount = finalResults.filter((r) => r.status === 'completed').length;
      const failCount = finalResults.filter((r) => r.status === 'failed').length;
      if (batchCancelRef.current) {
        setBatchCancelled(true);
        setBatchMessage(
          `หยุดการทำงานแล้ว — ดำเนินการเสร็จและบันทึกเข้า Google Drive ไปแล้ว ${okCount}/${orderedWeeks.length} สัปดาห์`
        );
      } else {
        setBatchPercent(100);
        setBatchMessage(
          failCount > 0
            ? `เสร็จสิ้น ${okCount}/${orderedWeeks.length} สัปดาห์ (บันทึกครบชุดเข้า Google Drive แล้ว · ไม่สำเร็จ ${failCount} สัปดาห์)`
            : `สร้างสไลด์และบันทึกครบชุดเข้า Google Drive สำเร็จครบทั้ง ${okCount} สัปดาห์แล้ว (Google Slides + โฟลเดอร์ Asset ภาพ + Google Sheet แหล่งที่มา)`
        );
      }
    } catch (err) {
      setBatchError(
        err instanceof Error
          ? err.message
          : 'เกิดข้อผิดพลาดระหว่างสร้างสไลด์ทุกสัปดาห์และบันทึกลง Google Drive'
      );
    } finally {
      setBatchRunning(false);
    }
  };

  // Instant Client-Side Blueprint Deck Builder (for immediate slide-by-slide layout & text editing)
  const handleCreateInstantBlueprint = () => {
    const safeN = clampStage6ContentSlideCount(activeContentSlideCount);
    const nextDeck = buildInstantBlueprintDeck({
      weekNumber: selectedWeekOption.weekNumber,
      weekLabel: selectedWeekOption.weekLabel,
      topicTitle: selectedWeekOption.mainTopic,
      subtopics: selectedWeekOption.subtopics,
      courseLabel: customParsedDoc?.courseTitle || courseLabel || 'รายวิชาระดับอุดมศึกษา',
      contentSlideCount: safeN,
      designConfig,
    });
    if (nextDeck.designConfig) {
      setDesignConfig(nextDeck.designConfig);
      setContentCountInput(String(safeN));
      setSlideCountInput(String(nextDeck.slides.length));
      onChangeTargetSlideCount(nextDeck.slides.length);
    }
    onChange(nextDeck);
    setActiveSlideIndex(0);
    setOutlineEditorOpen(false);
  };

  // Instant 4-Slide Starter Demo Deck Builder (for testing all 10 layouts immediately)
  const handleCreateStarterDemo = () => {
    const nextDeck = buildStarterDemoDeck({
      weekNumber: selectedWeekOption.weekNumber,
      weekLabel: selectedWeekOption.weekLabel,
      topicTitle: selectedWeekOption.mainTopic || 'แนวทางการประยุกต์ใช้ AI ในการจัดการเรียนรู้',
      courseLabel: customParsedDoc?.courseTitle || courseLabel || 'รายวิชาระดับอุดมศึกษา',
      designConfig,
    });
    onChange(nextDeck);
    setActiveSlideIndex(0);
    setOutlineEditorOpen(false);
  };

  const handleCopyText = (text: string, field: 'prompt' | 'cc0' | 'text' | 'html') => {
    if (!text.trim()) return;
    if (navigator?.clipboard?.writeText) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedField(field);
    setTimeout(() => {
      setCopiedField((cur) => (cur === field ? null : cur));
    }, 1800);
  };

  const handleGallerySlotUpdate = (slotIdx: number, patch: Partial<SlideGalleryItem>) => {
    if (!activeSlide) return;
    const base: SlideGalleryItem[] =
      activeSlide.galleryItems && activeSlide.galleryItems.length >= 3
        ? activeSlide.galleryItems.slice(0, 3)
        : [
            {
              url: activeSlide.imageUrl,
              caption: activeSlide.imageCaption || activeSlide.bulletPoints[0] || 'ภาพประกอบที่ 1',
              credit: activeSlide.imageCredit,
            },
            {
              url: undefined,
              caption: activeSlide.bulletPoints[1] || 'ภาพประกอบที่ 2',
            },
            {
              url: undefined,
              caption: activeSlide.bulletPoints[2] || 'ภาพประกอบที่ 3',
            },
          ];
    const next = base.map((g, i) => (i === slotIdx ? { ...g, ...patch } : g));
    const slidePatch: Partial<SlideItem> = { galleryItems: next };
    if (slotIdx === 0) {
      if ('url' in patch) slidePatch.imageUrl = patch.url;
      if ('credit' in patch) slidePatch.imageCredit = patch.credit;
      if ('caption' in patch) slidePatch.imageCaption = patch.caption;
    }
    updateSlideAt(safeActiveIdx, slidePatch);
  };

  const handleGallerySlotFileUpload = (slotIdx: number, file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result.startsWith('data:image/')) {
        handleGallerySlotUpdate(slotIdx, {
          url: result,
          credit: `อัปโหลด (${file.name})`,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const getCardSlotCountForLayout = (layout?: SlideLayoutType, bulletLen = 3): number => {
    if (layout === 'four-col-grid') return 4;
    if (layout === 'timeline-steps' || layout === 'process-steps') {
      return Math.min(4, Math.max(3, bulletLen || 3));
    }
    return 3;
  };

  const handleCardImageSlotUpdate = (cardIdx: number, patch: Partial<SlideGalleryItem>) => {
    if (!activeSlide) return;
    const slotCount = getCardSlotCountForLayout(activeSlide.layout, activeSlide.bulletPoints.length);
    const base: SlideGalleryItem[] = Array.from({ length: slotCount }, (_, idx) => {
      const existing = activeSlide.cardImages?.[idx];
      return existing ? { ...existing } : { caption: '' };
    });
    base[cardIdx] = { ...base[cardIdx], ...patch };
    updateSlideAt(safeActiveIdx, { cardImages: base });
  };

  const handleCardImageFileUpload = (cardIdx: number, file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result.startsWith('data:image/')) {
        handleCardImageSlotUpdate(cardIdx, {
          url: result,
          credit: `อัปโหลดโดยผู้สอน (${file.name})`,
          sourceType: 'upload',
          license: 'สิทธิ์ของผู้สอน / สื่อประกอบการสอนภายในรายวิชา',
          fileName: file.name,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const [autoFillingCardImages, setAutoFillingCardImages] = useState(false);

  const handleAutoFillCardImagesForActive = async () => {
    if (!activeSlide || !data || autoFillingCardImages) return;
    setAutoFillingCardImages(true);
    setCc0Error(null);
    try {
      const slotCount = getCardSlotCountForLayout(activeSlide.layout, activeSlide.bulletPoints.length);
      const usedUrls = new Set<string>();
      const nextCards: SlideGalleryItem[] = [];

      for (let cIdx = 0; cIdx < slotCount; cIdx++) {
        const cardKeyword =
          activeSlide.cardImageKeywords?.[cIdx]?.trim() ||
          `${activeSlide.bulletPoints[cIdx] || ''} ${activeSlide.title || data.topicTitle}`.trim();
        let picked: Cc0ImageCandidate | undefined;
        try {
          const json = await fetchApiJson<{ images?: Cc0ImageCandidate[] }>(
            `/api/studio/stage6-cc0-search?q=${encodeURIComponent(cardKeyword)}&limit=8`,
            { method: 'GET' },
            'ไม่สามารถค้นหาภาพประกอบการ์ดจาก Pixabay / Pexels ได้'
          );
          const list = json.images || [];
          picked = list.find((c) => !usedUrls.has(c.url)) || list[0];
        } catch {
          picked = undefined;
        }
        if (picked) {
          usedUrls.add(picked.url);
          nextCards.push({
            url: picked.url,
            caption: '',
            credit: picked.credit || picked.source,
            sourceType: 'cc0',
            sourceUrl: picked.sourceUrl || picked.url,
            license: picked.license || `${picked.source} Free License (CC0)`,
          });
        } else {
          nextCards.push(activeSlide.cardImages?.[cIdx] || { caption: '' });
        }
      }

      updateSlideAt(safeActiveIdx, { cardImages: nextCards });
    } catch (err) {
      setCc0Error(err instanceof Error ? err.message : 'ไม่สามารถดึงภาพประจำการ์ดได้');
    } finally {
      setAutoFillingCardImages(false);
    }
  };

  // Slide editing helpers
  const slides = data?.slides || [];
  const safeActiveIdx = Math.min(Math.max(0, activeSlideIndex), Math.max(0, slides.length - 1));
  const activeSlide: SlideItem | null = slides[safeActiveIdx] || null;

  const updateSlideAt = (idx: number, patch: Partial<SlideItem>) => {
    if (!data) return;
    const nextSlides = data.slides.map((s, i) => {
      if (i !== idx) return s;
      // Preserve 100% of slide text, bullets, tables, stats, quotes & images when changing layout!
      if (patch.layout && patch.layout !== s.layout) {
        const bridged = preserveDataOnLayoutChange(s, patch.layout);
        return { ...bridged, ...patch };
      }
      return { ...s, ...patch };
    });
    onChange({ ...data, slides: nextSlides });
  };

  const handleAutoArrangeAllLayouts = () => {
    if (!data || data.slides.length === 0) return;
    const { slides: arranged, changedCount } = autoArrangeStage6Layouts(data.slides);
    onChange({ ...data, slides: arranged });
    setAutoLayoutMsg(
      changedCount > 0
        ? `AI จัด Layout อัตโนมัติให้เหมาะสมกับเนื้อหาแล้ว ${changedCount} หน้า (ข้อมูลและภาพครบ 100%)`
        : 'Layout ทุกหน้าถูกจัดให้หลากหลายและเหมาะสมกับเนื้อหาอยู่แล้ว'
    );
    setTimeout(() => setAutoLayoutMsg(null), 5000);
  };

  const addSlideAfterActive = () => {
    if (!data) return;
    const insertIdx = slides.length > 0 ? safeActiveIdx + 1 : 0;
    const newSlide: SlideItem = {
      id: `slide-${weekNumber}-${Date.now()}`,
      slideNumber: insertIdx + 1,
      slideRole: 'content',
      phase: activeSlide?.phase || 'Core Content',
      sectionTag: SLIDE_ROLE_LABELS.content,
      layout: 'split-left-right',
      splitDirection: 'image-left',
      title: 'หัวข้อสไลด์ใหม่ (คลิกแก้ไขข้อความได้ทันที)',
      bulletPoints: [
        'ประเด็นสำคัญที่ 1: สรุปแนวคิดหลักของหัวข้อนี้',
        'ประเด็นสำคัญที่ 2: ตัวอย่างการประยุกต์ใช้งานจริง',
        'ประเด็นสำคัญที่ 3: จุดเน้นที่ผู้เรียนควรจดจำ',
      ],
      visualCue: 'ภาพประกอบสอดคล้องกับเนื้อหาหน้านี้สำหรับจัดทำต่อบน Google Sites',
      aiImagePrompt: `Clean modern flat educational illustration for "${weekTopic}", pastel sky blue, mint green and blush pink accents, minimal Google Sites presentation style`,
      cc0SearchKeywords: 'university classroom students laptop',
      imageKeywords: 'university classroom students laptop',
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

  const CLOSING_4_ROLES: SlideRoleType[] = [
    'case-study',
    'review',
    'summary',
    'questions',
    'back-cover',
    'image-sources',
  ];
  const missingClosingRoles = CLOSING_4_ROLES.filter(
    (role) => !slides.some((s) => s.slideRole === role)
  );
  const missingMainClosingCount = missingClosingRoles.filter((r) => r !== 'image-sources').length;

  // Automatically ensure every loaded or generated deck ends with the Image Sources slide (แหล่งที่มาของภาพ)
  useEffect(() => {
    if (!data || data.slides.length === 0) return;
    const hasSourcesSlide = data.slides.some((s) => s.slideRole === 'image-sources');
    if (hasSourcesSlide) return;
    const sourcesSlide: SlideItem = {
      id: `slide-${data.weekNumber || weekNumber}-${Date.now()}-image-sources`,
      slideNumber: data.slides.length + 1,
      slideRole: 'image-sources',
      phase: 'Wrap-up & Q&A',
      sectionTag: SLIDE_ROLE_LABELS['image-sources'],
      layout: 'quote-takeaway',
      splitDirection: 'image-right',
      title: 'แหล่งที่มาของภาพ',
      subtitle: data.topicTitle || weekTopic,
      bulletPoints: [
        'แสดงรายการแหล่งที่มาและลิขสิทธิ์ของภาพประกอบทุกสไลด์โดยอัตโนมัติ',
      ],
      visualCue: 'สไลด์ท้ายสุดแสดงรายการแหล่งที่มาของภาพประกอบทั้งหมด',
      speakerNotes: `สไลด์หน้าสุดท้ายนี้รวบรวมแหล่งที่มาและเครดิตของภาพประกอบทุกภาพที่ใช้ในบทเรียนเรื่อง ${data.topicTitle || weekTopic}`,
      durationMinutes: 1,
      alignedSlo: `SLO สัปดาห์ที่ ${data.weekNumber || weekNumber}`,
    };
    const nextSlides = [...data.slides, sourcesSlide].map((s, idx) => ({
      ...s,
      slideNumber: idx + 1,
    }));
    onChange({
      ...data,
      slides: nextSlides,
      targetSlideCount: nextSlides.length,
    });
  }, [data, weekNumber, weekTopic, onChange]);

  const handleEnsureClosing4Slides = () => {
    if (!data) return;
    if (missingClosingRoles.length === 0) {
      const summaryIdx = slides.findIndex((s) => s.slideRole === 'summary');
      const firstClosingIdx =
        summaryIdx >= 0
          ? summaryIdx
          : slides.findIndex((s) => s.slideRole === 'case-study');
      if (firstClosingIdx >= 0) {
        setActiveSlideIndex(firstClosingIdx);
      }
      return;
    }
    const existingContentSlides = data.slides.filter((s) => s.slideRole === 'content');
    const closingTemplates = buildClosing4Slides({
      weekNumber: data.weekNumber || weekNumber,
      weekLabel: data.weekLabel || `สัปดาห์ที่ ${weekNumber}`,
      topicTitle: data.topicTitle || weekTopic,
      courseLabel: customParsedDoc?.courseTitle || courseLabel || 'รายวิชาระดับอุดมศึกษา',
      contentCount: existingContentSlides.length || activeContentSlideCount,
      contentSlides: existingContentSlides,
      startSlideNumber: data.slides.length + 1,
      perSlideMin: 4,
      ts: Date.now(),
    });

    // Separate core slides vs closing slides so missing roles (especially 'summary') are inserted in the exact canonical order:
    // ...core -> case-study -> review -> summary (1..K) -> questions -> back-cover -> image-sources
    const closingSet = new Set<SlideRoleType>(CLOSING_4_ROLES);
    const nonClosingSlides = data.slides.filter(
      (s) => !s.slideRole || !closingSet.has(s.slideRole)
    );
    const existingByRole = (role: SlideRoleType) =>
      data.slides.filter((s) => s.slideRole === role);
    const templateByRole = (role: SlideRoleType) =>
      closingTemplates.filter((s) => s.slideRole === role);

    const orderedTail: SlideItem[] = [];
    let focusSlideId: string | null = null;
    for (const role of CLOSING_4_ROLES) {
      const existing = existingByRole(role);
      if (existing.length > 0) {
        orderedTail.push(...existing);
      } else {
        const added = templateByRole(role);
        if (added.length > 0 && !focusSlideId) {
          focusSlideId = added[0].id;
        }
        orderedTail.push(...added);
      }
    }

    const merged = [...nonClosingSlides, ...orderedTail].map((s, i) => ({
      ...s,
      slideNumber: i + 1,
    }));
    const focusIdx = focusSlideId
      ? merged.findIndex((s) => s.id === focusSlideId)
      : nonClosingSlides.length;
    onChange({
      ...data,
      slides: merged,
      targetSlideCount: merged.length,
    });
    setActiveSlideIndex(Math.max(0, Math.min(focusIdx, merged.length - 1)));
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
        setCc0Error('ไม่พบรูปภาพจาก Pixabay หรือ Pexels ที่ตรงกับคำค้น ลองปรับคำค้นให้สั้นลง เช่น "warehouse logistics" หรือ "graphic design"');
      }
    } catch (err) {
      setCc0Error(err instanceof Error ? err.message : 'ไม่สามารถค้นหารูปภาพจาก Pixabay และ Pexels ได้');
    } finally {
      setCc0Loading(false);
    }
  };

  const openCc0PickerForActive = () => {
    const initialQ = (
      activeSlide?.cc0SearchKeywords ||
      activeSlide?.imageKeywords ||
      activeSlide?.title ||
      data?.topicTitle ||
      ''
    ).trim();
    setCc0Query(initialQ);
    setCc0PickerOpen(true);
    if (initialQ) {
      void runCc0Search(initialQ);
    }
  };

  // Normalize Pixabay & Pexels photo URLs to a canonical photo ID so variants never duplicate across slides
  const extractCanonicalPhotoIdClient = (rawUrl: string): string => {
    const u = (rawUrl || '').trim();
    if (!u) return '';
    const pexelsMatch = u.match(/pexels-photo-(\d+)/i) || u.match(/photos\/(\d+)\//i);
    if (pexelsMatch?.[1]) return `pexels:${pexelsMatch[1]}`;
    const pixabayMatch = u.match(/_(\d{5,})(?:_\d+)?\.[a-z]+/i) || u.match(/\/(\d{6,})(?:_|\.)/);
    if (pixabayMatch?.[1]) return `pixabay:${pixabayMatch[1]}`;
    return u.split('?')[0].toLowerCase();
  };

  // Upload Slide Template Reference image (resized to JPEG <= 1280px for multimodal Gemini layout guidance)
  const handleSlideTemplateUpload = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl.startsWith('data:image/')) return;
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 1280;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || 1280) * scale));
          const h = Math.max(1, Math.round((img.height || 720) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            const compressed = canvas.toDataURL('image/jpeg', 0.82);
            setDesignConfig((prev) => ({
              ...prev,
              slideTemplateReference: {
                fileName: file.name,
                mimeType: 'image/jpeg',
                dataUrl: compressed,
                notes: prev.slideTemplateReference?.notes || '',
              },
            }));
            return;
          }
        } catch {
          // fallback to raw data url
        }
        setDesignConfig((prev) => ({
          ...prev,
          slideTemplateReference: {
            fileName: file.name,
            mimeType: file.type || 'image/png',
            dataUrl: rawDataUrl,
            notes: prev.slideTemplateReference?.notes || '',
          },
        }));
      };
      img.onerror = () => {
        setDesignConfig((prev) => ({
          ...prev,
          slideTemplateReference: {
            fileName: file.name,
            mimeType: file.type || 'image/png',
            dataUrl: rawDataUrl,
            notes: prev.slideTemplateReference?.notes || '',
          },
        }));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  // AI Target-Audience Readability Analysis & Refinement across ALL slides
  const handleAnalyzeReadabilityForAudience = async () => {
    if (!data || !data.slides.length || analyzingReadability) return;
    setAnalyzingReadability(true);
    setReadabilityError(null);
    setReadabilityStatusMsg('กำลังส่งสไลด์ทุกหน้าให้ AI วิเคราะห์ความอ่านง่ายตามกลุ่มเป้าหมาย...');
    try {
      const start = await fetchApiJson<{ jobId: string }>(
        '/api/studio/stage6-analyze-readability',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topicTitle: data.topicTitle || courseLabel,
            courseTitle: data.topicTitle || courseLabel,
            weekNumber: data.weekNumber || weekNumber,
            audience: designConfig.audience || 'Gen Z',
            audienceCustomRequirements: designConfig.audienceCustomRequirements || '',
            languageStyle: designConfig.languageStyle || '',
            slides: data.slides,
          }),
        },
        'ไม่สามารถเริ่มวิเคราะห์ความอ่านง่ายของสไลด์ได้'
      );
      const polled = await pollApiJob<Stage6ReadabilityAnalysisResult>(start.jobId, {
        onStageUpdate: (stageText) => {
          setReadabilityStatusMsg(stageText || 'กำลังวิเคราะห์ความอ่านง่ายของสไลด์...');
        },
        fallbackError: 'ไม่สามารถวิเคราะห์ความอ่านง่ายของสไลด์ได้',
        maxPolls: Math.max(400, data.slides.length * 8),
      });
      const result = polled.data;
      setReadabilityResult(result);
      setReadabilityReportOpen(true);
      if (Array.isArray(result.slides) && result.slides.length > 0) {
        onChange({
          ...data,
          designConfig: {
            ...(data.designConfig || designConfig),
            audience: designConfig.audience,
            audienceCustomRequirements: designConfig.audienceCustomRequirements,
            languageStyle: designConfig.languageStyle,
          },
          slides: result.slides,
        });
      }
      setReadabilityStatusMsg('');
    } catch (err) {
      setReadabilityError(
        err instanceof Error ? err.message : 'ไม่สามารถวิเคราะห์ความอ่านง่ายของสไลด์ได้'
      );
    } finally {
      setAnalyzingReadability(false);
    }
  };

  // Refresh ALL slides in the current deck with strictly unique content-matched Pixabay & Pexels images
  const handleRefreshAllSlidesFromPixabayPexels = async () => {
    if (!data || refreshingAllImages) return;
    setRefreshingAllImages(true);
    setCc0Error(null);
    try {
      const usedKeys = new Set<string>();
      const queryCache = new Map<string, Cc0ImageCandidate[]>();
      const updatedSlides = [...data.slides];
      const diverseFallbackQueries = [
        'asian students classroom modern university laptop',
        'logistics warehouse container shipping port',
        'freight cargo truck highway transport industry',
        'industrial engineer safety helmet inspection factory',
        'business teamwork meeting office presentation asian',
        'supply chain digital analytics technology screen',
        'cargo train railway freight station logistics',
        'cold storage warehouse industrial pallets',
        'quality control checklist clipboard inspector',
        'university library study desk notebook coffee',
      ];
      let fallbackCursor = 0;

      const isAlreadyUsed = (cand: Cc0ImageCandidate): boolean => {
        const canon = extractCanonicalPhotoIdClient(cand.url);
        return usedKeys.has(cand.url) || (canon ? usedKeys.has(canon) : false);
      };

      const markAsUsed = (cand: Cc0ImageCandidate) => {
        usedKeys.add(cand.url);
        const canon = extractCanonicalPhotoIdClient(cand.url);
        if (canon) usedKeys.add(canon);
      };

      const searchCached = async (q: string, limit = 16): Promise<Cc0ImageCandidate[]> => {
        const cleanQ = q.trim();
        if (!cleanQ) return [];
        const key = `${cleanQ.toLowerCase()}::${limit}`;
        const existing = queryCache.get(key);
        if (existing) return existing;
        try {
          const json = await fetchApiJson<{ images?: Cc0ImageCandidate[] }>(
            `/api/studio/stage6-cc0-search?q=${encodeURIComponent(cleanQ)}&limit=${limit}`,
            { method: 'GET' },
            'ไม่สามารถค้นหารูปภาพจาก Pixabay และ Pexels ได้'
          );
          const imgs = json.images || [];
          queryCache.set(key, imgs);
          return imgs;
        } catch {
          queryCache.set(key, []);
          return [];
        }
      };

      const pickStrictlyUnique = async (
        queries: string[]
      ): Promise<Cc0ImageCandidate | undefined> => {
        for (const rawQ of queries) {
          const q = (rawQ || '').trim();
          if (!q) continue;
          const cands = await searchCached(q, 18);
          const fresh = cands.find((c) => !isAlreadyUsed(c));
          if (fresh) {
            markAsUsed(fresh);
            return fresh;
          }
        }
        // Rotate diverse safe fallback queries until a strictly unused photo is found
        for (let attempt = 0; attempt < diverseFallbackQueries.length; attempt++) {
          const fbQ =
            diverseFallbackQueries[(fallbackCursor + attempt) % diverseFallbackQueries.length];
          const fbCands = await searchCached(fbQ, 20);
          const fresh = fbCands.find((c) => !isAlreadyUsed(c));
          if (fresh) {
            fallbackCursor = (fallbackCursor + attempt + 1) % diverseFallbackQueries.length;
            markAsUsed(fresh);
            return fresh;
          }
        }
        return undefined;
      };

      for (let i = 0; i < updatedSlides.length; i++) {
        const s = updatedSlides[i];
        if (s.slideRole === 'image-sources') continue;

        const picked = await pickStrictlyUnique([
          s.cc0SearchKeywords || '',
          s.imageKeywords || '',
          `${s.title} ${s.bulletPoints?.[0] || ''}`,
          s.title || '',
          data.topicTitle || '',
        ]);

        if (picked) {
          const nextSlide: SlideItem = {
            ...s,
            imageUrl: picked.url,
            imageCredit: picked.credit || picked.source,
            imageSourceType: 'cc0',
            imageSourceUrl: picked.sourceUrl || picked.url,
            imageLicense: picked.license || `${picked.source} Free License (CC0)`,
            mediaDisplayMode: 'image',
          };

          if (s.layout === 'grid-gallery') {
            const gPicks: Cc0ImageCandidate[] = [picked];
            for (let gIdx = 1; gIdx < 3; gIdx++) {
              const gPick = await pickStrictlyUnique([
                s.cardImageKeywords?.[gIdx] || '',
                s.bulletPoints?.[gIdx] || '',
                s.cc0SearchKeywords || s.imageKeywords || '',
                s.title || '',
              ]);
              if (gPick) gPicks.push(gPick);
            }
            nextSlide.galleryItems = gPicks.map((gp) => ({
              url: gp.url,
              caption: '',
              credit: gp.credit || gp.source,
              sourceType: 'cc0',
              sourceUrl: gp.sourceUrl || gp.url,
              license: gp.license,
            }));
          }

          const isCardLayout =
            s.layout === 'hero-3cards' ||
            s.layout === 'card-grid' ||
            s.layout === 'four-col-grid' ||
            s.layout === 'timeline-steps' ||
            s.layout === 'process-steps' ||
            s.layout === 'comparison-table';
          if (isCardLayout) {
            const cardCount =
              s.layout === 'comparison-table'
                ? Math.min(2, Math.max(2, s.bulletPoints?.length || 2))
                : getCardSlotCountForLayout(s.layout, s.bulletPoints?.length || 3);
            const cardItems: SlideGalleryItem[] = [];
            for (let cIdx = 0; cIdx < cardCount; cIdx++) {
              const cardBullet = (s.bulletPoints?.[cIdx] || '').trim();
              const cardPick = await pickStrictlyUnique([
                s.cardImageKeywords?.[cIdx] || '',
                cardBullet,
                `${cardBullet} ${s.title || ''}`,
                s.cc0SearchKeywords || s.title || '',
              ]);
              if (cardPick) {
                cardItems.push({
                  url: cardPick.url,
                  caption: '',
                  credit: cardPick.credit || cardPick.source,
                  sourceType: 'cc0',
                  sourceUrl: cardPick.sourceUrl || cardPick.url,
                  license: cardPick.license || `${cardPick.source} Free License (CC0)`,
                });
              }
            }
            if (cardItems.length > 0) {
              nextSlide.cardImages = cardItems;
            }
          }

          updatedSlides[i] = nextSlide;
        }
      }

      onChange({
        ...data,
        slides: updatedSlides,
      });
    } catch (err) {
      setCc0Error(err instanceof Error ? err.message : 'ไม่สามารถดึงภาพจาก Pixabay และ Pexels ได้');
    } finally {
      setRefreshingAllImages(false);
    }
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
          imageSourceType: 'upload',
          imageLicense: 'สิทธิ์ของผู้สอน / สื่อประกอบการสอนภายในรายวิชา',
          imageFileName: file.name,
          mediaDisplayMode: 'image',
        });
      }
    };
    reader.readAsDataURL(file);
  };

  // Slide Background Customization Handlers (Current Slide or All Slides)
  const applySlideBackgroundPatch = (
    patch: {
      backgroundMode?: SlideDesignConfig['backgroundMode'];
      backgroundColorHex?: string;
      backgroundGradientId?: SlideDesignConfig['backgroundGradientId'];
      backgroundGradientDirection?: SlideDesignConfig['backgroundGradientDirection'];
      backgroundPatternId?: SlideDesignConfig['backgroundPatternId'];
      backgroundImageFit?: 'cover' | 'contain';
      backgroundImageUrl?: string | undefined;
      backgroundImageCredit?: string | undefined;
      backgroundImageSourceType?: SlideMediaSourceType | undefined;
      backgroundImageSourceUrl?: string | undefined;
      backgroundImageLicense?: string | undefined;
      backgroundImageFileName?: string | undefined;
      backgroundOverlayOpacity?: number;
      backgroundOverlayTone?: 'light' | 'dark';
    },
    forceScope?: 'current' | 'all'
  ) => {
    const normalizedPatch = { ...patch };
    if (normalizedPatch.backgroundImageUrl && !normalizedPatch.backgroundMode) {
      normalizedPatch.backgroundMode = 'image';
    } else if (
      'backgroundImageUrl' in normalizedPatch &&
      !normalizedPatch.backgroundImageUrl &&
      !normalizedPatch.backgroundMode
    ) {
      normalizedPatch.backgroundMode = 'theme';
    }

    if (!data) {
      updateDeckDesignConfig(normalizedPatch);
      return;
    }
    const scope = forceScope || bgScope;
    if (scope === 'current') {
      updateSlideAt(safeActiveIdx, normalizedPatch);
      return;
    }
    updateDeckDesignConfig(normalizedPatch);
  };

  const handleLocalBgImageUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return;
    try {
      const compressedDataUrl = await compressBackgroundImageFile(file, 1600);
      if (compressedDataUrl.startsWith('data:image/')) {
        applySlideBackgroundPatch({
          backgroundMode: 'image',
          backgroundImageUrl: compressedDataUrl,
          backgroundImageCredit: `อัปโหลดพื้นหลัง (${file.name})`,
          backgroundImageSourceType: 'upload',
          backgroundImageLicense: 'สิทธิ์ของผู้สอน / พื้นหลังสไลด์ภายในรายวิชา',
          backgroundImageFileName: file.name,
        });
      }
    } catch {
      // ignore unreadable image file
    }
  };

  const runBgCc0Search = async (queryText: string) => {
    const q = queryText.trim();
    if (!q) return;
    setBgCc0Loading(true);
    setBgCc0Error(null);
    try {
      const json = await fetchApiJson<{ images?: Cc0ImageCandidate[]; error?: string }>(
        `/api/studio/stage6-cc0-search?q=${encodeURIComponent(q)}&limit=12`,
        { method: 'GET' },
        'ไม่สามารถค้นหาภาพพื้นหลัง CC0 ได้'
      );
      setBgCc0Results(json.images || []);
      if (!json.images || json.images.length === 0) {
        setBgCc0Error(
          'ไม่พบภาพพื้นหลัง CC0 ที่ตรงกับคำค้น ลองใช้คำภาษาอังกฤษ เช่น "minimal pastel texture" หรือ "modern office background"'
        );
      }
    } catch (err) {
      setBgCc0Error(err instanceof Error ? err.message : 'ไม่สามารถค้นหาภาพพื้นหลัง CC0 ได้');
    } finally {
      setBgCc0Loading(false);
    }
  };

  const openBgCc0Picker = () => {
    const initialQ = bgCc0Query.trim() || 'minimal abstract light background';
    setBgCc0Query(initialQ);
    setBgCc0PickerOpen(true);
    void runBgCc0Search(initialQ);
  };

  // AI Image Generator Handler (Server-Side Gemini Vector Studio)
  const handleGenerateAiSlideImage = async () => {
    if (!activeSlide || aiImageLoading) return;
    setAiImageLoading(true);
    setAiImageError(null);
    setAiImageSuccess(null);
    try {
      const promptText =
        (activeSlide.aiImagePrompt || '').trim() ||
        `${activeSlide.title} — ${activeSlide.visualCue || activeSlide.bulletPoints.slice(0, 2).join(', ')}`;
      const json = await fetchApiJson<{
        imageDataUrl?: string;
        credit?: string;
        license?: string;
        promptUsed?: string;
        error?: string;
      }>(
        '/api/studio/stage6-generate-ai-image',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: promptText,
            slideTitle: activeSlide.title,
            bulletPoints: activeSlide.bulletPoints,
            courseLabel,
            weekLabel: data?.weekLabel || `สัปดาห์ที่ ${weekNumber}`,
            style: aiImageStyle,
            target: aiImageTarget,
            themeColors: {
              primaryHex: activeTheme.primaryHex,
              accentHex: activeTheme.accentHex,
              bgHex: activeTheme.bgHex,
              surfaceHex: activeTheme.surfaceHex,
              textHex: activeTheme.textHex,
            },
          }),
        },
        'ไม่สามารถสร้างภาพประกอบจาก AI ได้ในขณะนี้'
      );

      if (!json.imageDataUrl) {
        throw new Error(json.error || 'ไม่ได้รับข้อมูลภาพจาก AI');
      }

      if (aiImageTarget === 'background') {
        applySlideBackgroundPatch(
          {
            backgroundImageUrl: json.imageDataUrl,
            backgroundImageCredit: json.credit || 'AI Generated Background (Gemini)',
            backgroundImageSourceType: 'ai-generated',
            backgroundImageLicense: json.license || 'AI Generated for Educational Use',
            backgroundImageFileName: `Week${weekNumber}_Slide${String(activeSlide.slideNumber).padStart(2, '0')}_AI_Background.png`,
          },
          'current'
        );
        setAiImageSuccess(`สร้างภาพพื้นหลังจาก AI ให้สไลด์ที่ ${activeSlide.slideNumber} เรียบร้อยแล้ว`);
      } else {
        updateSlideAt(safeActiveIdx, {
          imageUrl: json.imageDataUrl,
          imageCredit: json.credit || 'AI Generated Illustration (Gemini)',
          imageSourceType: 'ai-generated',
          imageLicense: json.license || 'AI Generated for Educational Use',
          imageFileName: `Week${weekNumber}_Slide${String(activeSlide.slideNumber).padStart(2, '0')}_AI_Illustration.png`,
          aiImagePrompt: json.promptUsed || promptText,
          mediaDisplayMode: 'image',
        });
        setAiImageSuccess(`สร้างภาพประกอบจาก AI ให้สไลด์ที่ ${activeSlide.slideNumber} เรียบร้อยแล้ว`);
      }
    } catch (err) {
      setAiImageError(
        err instanceof Error ? err.message : 'ไม่สามารถสร้างภาพประกอบจาก AI ได้ในขณะนี้'
      );
    } finally {
      setAiImageLoading(false);
    }
  };

  // Extra Media Assets & Attribution Handlers
  const mediaAttributionEntries = useMemo(
    () => collectStage6MediaAttribution(data),
    [data]
  );

  const handleAddExtraMediaFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !data) return;
    const added: Stage6ExtraMediaAsset[] = [];
    Array.from(fileList).forEach((file) => {
      const id = `extra-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      extraLocalFilesRef.current.set(id, file);
      const assetType: Stage6ExtraMediaAsset['assetType'] = file.type.startsWith('image/')
        ? 'image'
        : file.type.startsWith('video/')
          ? 'video'
          : file.type.startsWith('audio/')
            ? 'audio'
            : file.type.includes('pdf') || /\.(docx?|pptx?|xlsx?|txt|md)$/i.test(file.name)
              ? 'document'
              : 'other';
      added.push({
        id,
        slideNumber: activeSlide?.slideNumber,
        title: file.name.replace(/\.[^.]+$/, ''),
        assetType,
        sourceType: 'upload',
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        credit: `ไฟล์แนบโดยผู้สอน (${file.name})`,
        license: 'สิทธิ์ของผู้สอน / สื่อประกอบการสอนภายในรายวิชา',
      });
    });
    onChange({
      ...data,
      extraMediaAssets: [...(data.extraMediaAssets || []), ...added],
    });
  };

  const handleAddManualMediaAsset = () => {
    if (!data || !newMediaTitle.trim()) return;
    const url = newMediaUrl.trim();
    const parsedVid = newMediaType === 'video' && url ? parseSlideVideoUrl(url) : null;
    const item: Stage6ExtraMediaAsset = {
      id: `extra-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      slideNumber: Number(newMediaSlideNum) > 0 ? Number(newMediaSlideNum) : undefined,
      title: newMediaTitle.trim(),
      assetType: newMediaType,
      sourceType: parsedVid ? parsedVid.provider : url ? 'url' : 'cc0',
      sourceUrl: url || undefined,
      credit: newMediaCredit.trim() || 'อ้างอิงแหล่งที่มาโดยผู้สอน',
      license: newMediaLicense.trim() || 'เพื่อการศึกษา (Educational Use)',
    };
    onChange({
      ...data,
      extraMediaAssets: [...(data.extraMediaAssets || []), item],
    });
    setNewMediaTitle('');
    setNewMediaUrl('');
    setNewMediaCredit('');
    setNewMediaSlideNum('');
    setShowAddMediaForm(false);
  };

  const handleRemoveExtraMediaAsset = (id: string) => {
    if (!data) return;
    extraLocalFilesRef.current.delete(id);
    onChange({
      ...data,
      extraMediaAssets: (data.extraMediaAssets || []).filter((item) => item.id !== id),
    });
  };

  const handleDownloadAttributionWord = () => {
    if (!data) return;
    const html = buildStage6MediaAttributionHtml({
      data,
      courseLabel,
      entries: mediaAttributionEntries,
    });
    downloadTextFile(
      html,
      `Week${weekNumber}_Media_Attribution_Sources.doc`,
      'application/msword;charset=utf-8'
    );
  };

  const handleDownloadAttributionMarkdown = () => {
    if (!data) return;
    const md = buildStage6MediaAttributionMarkdown({
      data,
      courseLabel,
      entries: mediaAttributionEntries,
    });
    downloadTextFile(
      md,
      `Week${weekNumber}_Media_Attribution_Sources.md`,
      'text/markdown;charset=utf-8'
    );
  };

  const handleDownloadAttributionCsv = () => {
    if (!data) return;
    const csv = buildStage6MediaAttributionCsv(mediaAttributionEntries);
    downloadTextFile(
      csv,
      `Week${weekNumber}_Media_Attribution_Sources.csv`,
      'text/csv;charset=utf-8'
    );
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  // Pre-Export Verification Audit (Checks copy typos, empty slides, and real image reachability)
  const handleRunPreExportAudit = async () => {
    if (!data || auditingSlides) return;
    setAuditingSlides(true);
    setExportError(null);
    setExportStatusText('กำลังตรวจสอบความครบถ้วนของข้อความและภาพประกอบทุกหน้า...');
    try {
      const report = await auditStage6BeforeExport(data, {
        verifyRemoteImages: true,
        onProgress: (msg) => setExportStatusText(msg),
      });
      setPreAuditReport(report);
      if (report.autoFixedCopyCount > 0) {
        onChange(report.sanitizedData);
      }
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบความพร้อมก่อนส่งออกได้'
      );
    } finally {
      setAuditingSlides(false);
      setExportStatusText('');
    }
  };

  // PPTX Direct Export with Pre-Export Audit, Real Progress Bar & Post-Export ZIP Verification
  const handleDownloadPptxClick = async () => {
    if (!data || exportingPptx) return;
    setExportingPptx(true);
    setExportError(null);
    setExportPercent(5);
    setExportStatusText('กำลังตรวจเช็กความครบถ้วนก่อนสร้างไฟล์ PowerPoint (.pptx)...');
    try {
      const audit = await auditStage6BeforeExport(data, { verifyRemoteImages: false });
      setPreAuditReport(audit);
      const exportData = audit.sanitizedData;
      if (audit.autoFixedCopyCount > 0) {
        onChange(exportData);
      }

      const courseCodeMatch = courseLabel.trim().split(/\s+/)[0] || 'COURSE';
      const blob = await buildStage6DemoPptxBlob(
        exportData,
        courseCodeMatch,
        courseLabel,
        (pct, msg) => {
          setExportPercent(Math.min(92, pct));
          setExportStatusText(msg);
        }
      );

      setExportPercent(95);
      setExportStatusText('กำลังตรวจสอบความสมบูรณ์ของไฟล์ PowerPoint (.pptx) หลังส่งออก...');
      const hasSourcesSlide = exportData.slides.some((s) => s.slideRole === 'image-sources');
      const expectedSlides = hasSourcesSlide
        ? exportData.slides.length
        : exportData.slides.length + 1;
      const expectedImages = exportData.slides.filter(
        (s) => s.slideRole !== 'image-sources' && Boolean(s.imageUrl)
      ).length;
      const verify = await verifyStage6ExportedBlob({
        blob,
        format: 'pptx',
        expectedSlides,
        expectedImages,
      });
      setPostVerifyReport(verify);
      setExportPercent(100);

      const safeCode = courseCodeMatch.replace(/[^a-zA-Z0-9_-]/g, '') || 'COURSE';
      const fileName = `${safeCode}_Week${String(weekNumber).padStart(2, '0')}_Slides_16x9.pptx`;
      triggerBlobDownload(blob, fileName);
    } catch (err) {
      // Fallback to parent handler if direct verification builder throws
      try {
        await onDownloadPptx((pct, msg) => {
          setExportPercent(pct);
          setExportStatusText(msg);
        });
      } catch (fallbackErr) {
        setExportError(
          fallbackErr instanceof Error
            ? fallbackErr.message
            : err instanceof Error
              ? err.message
              : 'ไม่สามารถส่งออกไฟล์ .pptx ได้'
        );
      }
    } finally {
      setTimeout(() => {
        setExportingPptx(false);
        setExportPercent(0);
        setExportStatusText('');
      }, 900);
    }
  };

  // Stage 6 Direct Google Drive Upload Handler (Google Slides, PPTX, Google Sheet, Asset Folder, Full Bundle)
  const handleUploadDriveClick = async (opts?: {
    mode?: Stage6DriveUploadRequest['mode'];
    localFile?: File;
    localFiles?: File[];
  }) => {
    if (uploadingDrive) return;
    const mode = opts?.mode || driveUploadMode;
    if (!opts?.localFile && !(opts?.localFiles && opts.localFiles.length > 0) && !data) return;

    // Run lightweight copy cleanup before uploading to Drive
    let latestData = data;
    if (data && !opts?.localFile && !(opts?.localFiles && opts.localFiles.length > 0)) {
      const audit = await auditStage6BeforeExport(data, { verifyRemoteImages: false });
      setPreAuditReport(audit);
      if (audit.autoFixedCopyCount > 0) {
        latestData = audit.sanitizedData;
        onChange(audit.sanitizedData);
      }
    }

    setUploadingDrive(true);
    setDriveUploadError(null);
    setDriveUploadSuccessMsg(null);
    setDriveUploadPercent(6);
    setDriveUploadStatus(
      mode === 'full-bundle'
        ? 'กำลังรวบรวมภาพเข้าโฟลเดอร์ Asset + สร้าง Google Sheet แหล่งที่มา + อัปโหลด Google Slides...'
        : mode === 'attribution-gsheet'
          ? 'กำลังสร้างตารางแหล่งที่มาและลิงก์ภาพเป็น Google Sheet บน Google Drive...'
          : mode === 'asset-folder'
            ? 'กำลังรวบรวมและอัปโหลดไฟล์ภาพประกอบทุกหน้าเข้าโฟลเดอร์ Asset รายวิชา...'
            : mode === 'attribution-gdoc'
              ? 'กำลังสร้างเอกสารแหล่งที่มาของภาพ วิดีโอ และสื่อประกอบเป็น Google Docs...'
              : mode === 'media-files' && opts?.localFiles
                ? `กำลังอัปโหลดไฟล์สื่อ ${opts.localFiles.length} ไฟล์เข้า Google Drive...`
                : opts?.localFile
                  ? `กำลังเตรียมอัปโหลดไฟล์ ${opts.localFile.name} เข้า Google Drive...`
                  : mode === 'gslides'
                    ? 'กำลังสร้างสไลด์ 16:9 พร้อมโลโก้ SPU และแปลงเป็น Google Slides...'
                    : 'กำลังสร้างไฟล์ PowerPoint (.pptx) เพื่ออัปโหลดเข้า Google Drive...'
    );

    try {
      await onUploadToDrive({
        mode,
        bundleSlideFormat: driveUploadMode,
        customFileName: driveCustomFileName.trim() || undefined,
        localFile: opts?.localFile,
        localFiles: opts?.localFiles,
        extraLocalFiles: extraLocalFilesRef.current,
        onBundleMeta: (meta) => {
          if (!latestData) return;
          latestData = {
            ...latestData,
            ...(meta.attributionSheetUrl ? { attributionSheetUrl: meta.attributionSheetUrl } : {}),
            ...(meta.assetFolderUrl ? { assetFolderUrl: meta.assetFolderUrl } : {}),
          };
          onChange(latestData);
        },
        onUploadedLinks: (links) => {
          if (!latestData || !links || Object.keys(links).length === 0) return;
          const nextSlides = latestData.slides.map((s) => {
            const imgLink = links[`${s.id}::img`];
            const vidLink = links[`${s.id}::video`];
            if (!imgLink && !vidLink) return s;
            return {
              ...s,
              ...(imgLink ? { imageDriveLink: imgLink } : {}),
              ...(vidLink ? { videoDriveLink: vidLink } : {}),
            };
          });
          const nextExtras = (latestData.extraMediaAssets || []).map((ex) => {
            const driveLink =
              links[`extra::${ex.id}`] || (ex.fileName ? links[ex.fileName] : undefined);
            return driveLink ? { ...ex, driveWebViewLink: driveLink } : ex;
          });
          latestData = {
            ...latestData,
            slides: nextSlides,
            extraMediaAssets: nextExtras,
          };
          onChange(latestData);
        },
        onProgress: (pct, msg) => {
          setDriveUploadPercent(pct);
          setDriveUploadStatus(msg);
        },
      });
      setDriveUploadPercent(100);
      setDriveUploadSuccessMsg(
        mode === 'full-bundle'
          ? 'บันทึกครบชุดสำเร็จ! (Google Slides + Google Sheet แหล่งที่มาภาพ + โฟลเดอร์ Asset รวมภาพพร้อมลิงก์)'
          : mode === 'attribution-gsheet'
            ? 'สร้าง Google Sheet รวมลิงก์แหล่งที่มาของภาพทุกหน้าบน Google Drive สำเร็จแล้ว'
            : mode === 'asset-folder'
              ? 'รวบรวมภาพประกอบทุกหน้าเก็บในโฟลเดอร์ Asset รายวิชาพร้อมลิงก์เรียบร้อยแล้ว'
              : mode === 'attribution-gdoc'
                ? 'บันทึกเอกสารแหล่งที่มาของสื่อประกอบเป็น Google Docs บน Google Drive สำเร็จแล้ว'
                : mode === 'media-files' && opts?.localFiles
                  ? `อัปโหลดไฟล์สื่อและเอกสาร ${opts.localFiles.length} ไฟล์เข้า Google Drive สำเร็จแล้ว`
                  : opts?.localFile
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
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-700">
            <LayoutTemplate className="w-4 h-4" />
            <span>ขั้นตอนที่ 7 · Slide Layout &amp; Design Studio (16:9 · 10 เลย์เอาต์)</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            ออกแบบสไลด์การสอน 16:9 และเลย์เอาต์ Google Sites (แก้ไขทีละหน้าแบบสด)
          </h2>
          <p className="text-sm text-slate-600">
            สลับเลย์เอาต์ได้จริง 10 รูปแบบต่อหน้า · คลิกแก้ไขข้อความสดบนสไลด์ · 3 โทนสี (สว่างสะอาดตา / พาสเทล / เข้มพรีเมียม) · ฟอนต์ Kanit · โครงสร้างครบ 7 ส่วน (ปกหน้า → เรียนแล้วได้อะไร → เนื้อหา N หน้า → กรณีศึกษา → ทบทวน → คำถามท้ายบท → ปกหลัง)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onBatchGenerateAndSaveToDrive && (
            <button
              type="button"
              onClick={openBatchGenerateModal}
              disabled={batchRunning || isGenerating || uploadingDrive || exportingPptx || !canGenerate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50 text-xs font-bold cursor-pointer shadow-sm"
              title="สร้างสไลด์ทุกสัปดาห์ตามการตั้งค่าปัจจุบัน พร้อมบันทึก Google Slides + โฟลเดอร์ Asset ภาพ + Google Sheet แหล่งที่มาเข้า Google Drive อัตโนมัติ"
            >
              {batchRunning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Layers className="w-4 h-4" />
              )}
              <span>
                {batchRunning
                  ? `กำลังสร้างและบันทึกครบทุกสัปดาห์ (${batchPercent}%)`
                  : 'สร้างสไลด์ครบทุกสัปดาห์ + บันทึกครบชุดเข้า Drive'}
              </span>
            </button>
          )}

          {(data || stage5Textbook) && (
            <button
              type="button"
              onClick={() => {
                setActiveStage6SubTab('audience-check');
                setAudienceCheckImportCount((c) => c + 1);
              }}
              disabled={isGenerating || batchRunning}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-violet-700 text-white hover:bg-violet-800 disabled:opacity-50 text-xs font-bold cursor-pointer shadow-sm"
              title="ส่งสไลด์หรือเนื้อหาปัจจุบันไปยังแท็บตรวจความเข้าใจตามกลุ่มเป้าหมาย (จำลองผู้เรียน A/B/C และปรับแก้)"
            >
              <Users className="w-4 h-4" />
              <span>ส่งเนื้อหานี้ไปตรวจสอบ</span>
            </button>
          )}

          {data && (
            <>
              <button
                type="button"
                onClick={() => void handleRunPreExportAudit()}
                disabled={auditingSlides || exportingPptx || isGenerating || batchRunning}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 disabled:opacity-50 text-xs font-bold cursor-pointer"
                title="ตรวจเช็กความครบถ้วนของข้อความ คำสะกด และภาพประกอบทุกสไลด์ก่อนส่งออก"
              >
                {auditingSlides ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                <span>ตรวจเช็กก่อนส่งออก</span>
              </button>

              <button
                type="button"
                onClick={() => setInstructorReviewTriggerCount((c) => c + 1)}
                disabled={isGenerating || batchRunning}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-indigo-700 text-white hover:bg-indigo-800 disabled:opacity-50 text-xs font-bold cursor-pointer shadow-sm"
                title="ตรวจสอบความสอดคล้องของสไลด์กับ LO/CLO/SLO และเอกสารขั้นตอนที่ 5 ฉบับล่าสุด พร้อมแก้ไขเฉพาะสไลด์ที่เกี่ยวข้อง"
              >
                <Sparkles className="w-4 h-4" />
                <span>ตรวจสอบและปรับปรุงอีกครั้ง</span>
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadPptxClick()}
                disabled={exportingPptx || uploadingDrive || isGenerating || batchRunning}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 text-xs font-bold cursor-pointer shadow-sm"
              >
                {exportingPptx ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>
                  {exportingPptx
                    ? `กำลังสร้าง .pptx (${exportPercent}%)`
                    : 'ดาวน์โหลด .pptx'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  driveSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  if (driveHasToken) {
                    void handleUploadDriveClick({ mode: 'gslides' });
                  }
                }}
                disabled={uploadingDrive || exportingPptx || isGenerating || batchRunning}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 text-xs font-bold cursor-pointer shadow-sm"
              >
                {uploadingDrive ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CloudUpload className="w-4 h-4" />
                )}
                <span>
                  {uploadingDrive
                    ? `กำลังอัปโหลด (${driveUploadPercent}%)`
                    : 'บันทึกเป็น Google Slides'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Stage 6 Sub-Navigation Tabs: Studio vs ตรวจความเข้าใจ */}
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setActiveStage6SubTab('studio')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            activeStage6SubTab === 'studio'
              ? 'bg-sky-700 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <LayoutTemplate className="w-4 h-4" />
          <span>ออกแบบสไลด์ 16:9</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveStage6SubTab('audience-check')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            activeStage6SubTab === 'audience-check'
              ? 'bg-indigo-700 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>ตรวจความเข้าใจ</span>
        </button>
      </div>

      {/* NEW MODULAR TAB: ตรวจความเข้าใจตามกลุ่มเป้าหมาย */}
      <div className={activeStage6SubTab === 'audience-check' ? '' : 'hidden'}>
        <AudienceComprehensionTab
          courseLabel={courseLabel}
          weekNumber={weekNumber}
          weekTopic={weekTopic}
          stage6Slides={data}
          stage5Textbook={stage5Textbook}
          tqfData={tqfData}
          syllabusData={syllabusData}
          stage3Mapping={stage3Mapping}
          importTriggerCount={audienceCheckImportCount}
          onApplyRevisedSlidesToStage6={(updated) => {
            onChange(updated);
            setActiveStage6SubTab('studio');
          }}
        />
      </div>

      {/* EXISTING STAGE 6 STUDIO (100% UNCHANGED) */}
      <div className={activeStage6SubTab === 'studio' ? 'space-y-5' : 'hidden'}>

      {/* Batch Multi-Week Slide Generation & Full Google Drive Bundle Save Progress / Results */}
      {(batchRunning || batchResults.length > 0 || batchError) && (
        <div
          ref={batchProgressRef}
          className={`rounded-xl border p-4 space-y-3 ${
            batchError
              ? 'bg-red-50 border-red-200'
              : batchRunning
                ? 'bg-teal-50/70 border-teal-300'
                : 'bg-emerald-50/70 border-emerald-300'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              {batchRunning ? (
                <Loader2 className="w-4 h-4 animate-spin text-teal-700 shrink-0" />
              ) : batchError ? (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              )}
              <span>
                {batchRunning
                  ? `กำลังสร้างสไลด์และบันทึกครบชุดเข้า Google Drive (${batchResults.length}/${batchTotalTargetWeeks} สัปดาห์ · กำลังทำสัปดาห์ที่ ${batchCurrentWeek || '-'})`
                  : batchCancelled
                    ? 'หยุดการสร้างสไลด์หลายสัปดาห์ชั่วคราว'
                    : batchError
                      ? 'เกิดข้อผิดพลาดระหว่างสร้างและบันทึกสไลด์หลายสัปดาห์'
                      : `ผลการสร้างสไลด์และบันทึกครบชุดเข้า Google Drive (${batchResults.filter((r) => r.status === 'completed').length}/${batchResults.length} สัปดาห์)`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {batchRunning ? (
                <button
                  type="button"
                  onClick={() => {
                    batchCancelRef.current = true;
                    setBatchMessage('กำลังหยุดการทำงานหลังจบขั้นตอนปัจจุบัน...');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white hover:bg-red-700 text-xs font-bold cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>หยุดการทำงาน</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setBatchResults([]);
                    setBatchError(null);
                    setBatchMessage('');
                    setBatchCancelled(false);
                  }}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                >
                  ปิดรายงานนี้
                </button>
              )}
            </div>
          </div>

          {(batchRunning || batchMessage) && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-700">
                <span>{batchMessage}</span>
                <span className="font-bold tabular-nums">{batchPercent}%</span>
              </div>
              <div className="w-full h-2.5 bg-white/80 border border-slate-200 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    batchRunning ? 'bg-teal-600' : 'bg-emerald-600'
                  }`}
                  style={{ width: `${Math.max(4, batchPercent)}%` }}
                />
              </div>
            </div>
          )}

          {batchError && (
            <div className="text-xs text-red-800 bg-white/80 border border-red-200 rounded-lg px-3 py-2">
              {batchError}
            </div>
          )}

          {batchResults.length > 0 && (
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg">
              {batchResults.map((res) => (
                <div
                  key={`batch-wk-${res.weekNumber}`}
                  className="px-3 py-2 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    {res.status === 'completed' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {res.weekLabel}: {res.topicTitle}
                        {res.slideCount ? (
                          <span className="ml-1.5 font-normal text-slate-500">
                            ({res.slideCount} หน้า{res.reusedExistingSlides ? ' · ใช้สไลด์เดิม' : ''})
                          </span>
                        ) : null}
                      </div>
                      {res.error && (
                        <div className="text-[11px] text-red-700">{res.error}</div>
                      )}
                    </div>
                  </div>

                  {res.status === 'completed' && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {res.slidesUrl && (
                        <a
                          href={res.slidesUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-blue-50 border border-blue-200 text-blue-800 hover:bg-blue-100 font-semibold text-[11px]"
                        >
                          <span>Google Slides</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {res.assetFolderUrl && (
                        <a
                          href={res.assetFolderUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-50 border border-sky-200 text-sky-800 hover:bg-sky-100 font-semibold text-[11px]"
                        >
                          <FolderOpen className="w-3 h-3" />
                          <span>Asset ภาพ</span>
                        </a>
                      )}
                      {res.sheetUrl && (
                        <a
                          href={res.sheetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 font-semibold text-[11px]"
                        >
                          <Table2 className="w-3 h-3" />
                          <span>Sheet แหล่งที่มา</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectWeek(res.weekNumber)}
                        className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-[11px] cursor-pointer"
                      >
                        เปิดดู
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Export / Audit Progress Bar */}
      {(exportingPptx || auditingSlides) && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-900">
            <span className="flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
              {exportStatusText || 'กำลังประมวลผลสไลด์...'}
            </span>
            {exportPercent > 0 && <span>{exportPercent}%</span>}
          </div>
          <div className="w-full h-2 bg-emerald-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${Math.max(10, exportPercent)}%` }}
            />
          </div>
        </div>
      )}

      {/* Pre-Export & Post-Export Verification Summary Banner */}
      {(postVerifyReport || preAuditReport) && (
        <div
          className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
            postVerifyReport?.passed === false ||
            (preAuditReport && (preAuditReport.emptyContentSlides.length > 0 || preAuditReport.missingImageSlides.length > 0))
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-emerald-50 border-emerald-200 text-emerald-950'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                {postVerifyReport
                  ? postVerifyReport.summary
                  : `ผลการตรวจเช็กก่อนส่งออก (${preAuditReport?.checkedAt}): ครบ ${preAuditReport?.totalSlides} หน้า · ภาพพร้อมใช้งาน ${preAuditReport?.verifiedImages}/${preAuditReport?.slidesWithImages} ภาพ · โลโก้ SPU พร้อมทุกหน้า`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setPreAuditReport(null);
                setPostVerifyReport(null);
              }}
              className="text-[11px] font-semibold underline cursor-pointer opacity-75 hover:opacity-100"
            >
              ปิดรายงาน
            </button>
          </div>
          {preAuditReport && preAuditReport.issues.length > 0 && (
            <ul className="list-disc pl-5 space-y-0.5 text-[11px] font-medium">
              {preAuditReport.issues.slice(0, 5).map((iss, idx) => (
                <li key={idx}>{iss.message}</li>
              ))}
            </ul>
          )}
          {postVerifyReport && postVerifyReport.warnings.length > 0 && (
            <ul className="list-disc pl-5 space-y-0.5 text-[11px] font-semibold text-amber-900">
              {postVerifyReport.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {(data || stage5Textbook) && (
        <InstructorReviewPanel
          context="stage6"
          weekNumber={weekNumber}
          tqfData={tqfData}
          syllabusData={syllabusData}
          stage3Mapping={stage3Mapping}
          stage5Textbook={stage5Textbook}
          stage6Slides={data}
          onUpdateStage5Textbook={onUpdateStage5Textbook}
          onUpdateStage6Slides={onChange}
          externalTriggerCount={instructorReviewTriggerCount}
        />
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
                      ? 'ใช้เอกสารที่นำเข้าในขั้นตอนที่ 7'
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

              {/* Target Audience (5 exact presets + custom requirements input) */}
              <div className="space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Users className="w-3.5 h-3.5 text-slate-500" />
                  <span>กลุ่มเป้าหมายผู้เรียน (Target Audience)</span>
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {STAGE6_AUDIENCE_PROFILES.map((profile) => {
                    const isSelected =
                      (designConfig.audience || '').trim().toLowerCase() ===
                      profile.id.toLowerCase();
                    return (
                      <button
                        key={profile.id}
                        type="button"
                        onClick={() =>
                          setDesignConfig((prev) => ({
                            ...prev,
                            audience: profile.id,
                            languageStyle: profile.defaultLanguageStyle,
                          }))
                        }
                        title={profile.shortHint}
                        className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold text-center cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {profile.label}
                      </button>
                    );
                  })}
                </div>
                {(() => {
                  const activeProfile = STAGE6_AUDIENCE_PROFILES.find(
                    (p) => p.id.toLowerCase() === (designConfig.audience || '').trim().toLowerCase()
                  );
                  return activeProfile ? (
                    <div className="text-[11px] text-blue-800 bg-blue-50/80 border border-blue-200/80 rounded-lg px-2.5 py-1.5 leading-snug">
                      <span className="font-bold">{activeProfile.label}:</span>{' '}
                      {activeProfile.shortHint}
                    </div>
                  ) : null;
                })()}
                <div className="space-y-1 pt-0.5">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    ระบุความต้องการเพิ่มเติม (ลักษณะผู้เรียน น้ำเสียง หรือเงื่อนไขภาษาที่ต้องการ)
                  </label>
                  <textarea
                    rows={2}
                    value={designConfig.audienceCustomRequirements || ''}
                    onChange={(e) =>
                      setDesignConfig((prev) => ({
                        ...prev,
                        audienceCustomRequirements: e.target.value,
                      }))
                    }
                    placeholder="เช่น เน้นตัวอย่างธุรกิจไทยใกล้ตัว, ประโยคสั้นกระชับไม่เกิน 1 บรรทัด, หลีกเลี่ยงศัพท์ยาก..."
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                  />
                </div>
              </div>

              {/* Slide Template Reference Upload (Optional Multimodal Style/Layout Guide) */}
              <div className="space-y-2 border border-slate-200 rounded-lg p-2.5 bg-slate-50/70">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <LayoutTemplate className="w-3.5 h-3.5 text-indigo-600" />
                    <span>ต้นแบบสไลด์ (Slide Template Reference)</span>
                  </label>
                  {designConfig.slideTemplateReference?.dataUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setDesignConfig((prev) => ({
                          ...prev,
                          slideTemplateReference: prev.slideTemplateReference?.notes?.trim()
                            ? {
                                fileName: 'template-notes.txt',
                                mimeType: 'text/plain',
                                notes: prev.slideTemplateReference.notes,
                              }
                            : undefined,
                        }))
                      }
                      className="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
                    >
                      ลบภาพต้นแบบ
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">
                  อัปโหลดภาพตัวอย่างสไลด์ต้นแบบ (PNG/JPG) เพื่อให้ AI สร้างโครงสร้างและจัดวางเนื้อหาให้ใกล้เคียงมาตรฐานที่ต้องการ
                </p>
                <input
                  ref={slideTemplateFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleSlideTemplateUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                {designConfig.slideTemplateReference?.dataUrl ? (
                  <div className="flex items-center gap-2.5 bg-white border border-indigo-200 rounded-lg p-2">
                    <img
                      src={designConfig.slideTemplateReference.dataUrl}
                      alt={designConfig.slideTemplateReference.fileName || 'Slide Template'}
                      className="w-20 h-12 object-cover rounded border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold text-slate-800 truncate">
                        {designConfig.slideTemplateReference.fileName || 'ภาพต้นแบบสไลด์'}
                      </div>
                      <button
                        type="button"
                        onClick={() => slideTemplateFileInputRef.current?.click()}
                        className="text-[10px] font-semibold text-indigo-600 hover:underline cursor-pointer mt-0.5"
                      >
                        เปลี่ยนภาพต้นแบบ
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => slideTemplateFileInputRef.current?.click()}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-dashed border-indigo-300 bg-white hover:bg-indigo-50/50 text-indigo-700 text-xs font-semibold cursor-pointer transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>อัปโหลดภาพต้นแบบสไลด์ (ไม่บังคับ)</span>
                  </button>
                )}
                <textarea
                  rows={2}
                  value={designConfig.slideTemplateReference?.notes || ''}
                  onChange={(e) =>
                    setDesignConfig((prev) => ({
                      ...prev,
                      slideTemplateReference: {
                        fileName: prev.slideTemplateReference?.fileName || 'template-notes.txt',
                        mimeType: prev.slideTemplateReference?.mimeType || 'text/plain',
                        dataUrl: prev.slideTemplateReference?.dataUrl,
                        notes: e.target.value,
                      },
                    }))
                  }
                  placeholder="หมายเหตุโครงสร้างต้นแบบ (เช่น เน้นการ์ดภาพ 3 ช่อง, หัวข้อใหญ่ด้านซ้าย, ไม่ใส่ข้อความแน่นเกินไป)..."
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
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

              {/* Structured 8-Section Content Slide Count (N) & Duration */}
              <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-900">
                    จำนวนสไลด์เนื้อหาหลัก (N หน้า)
                  </label>
                  <span className="text-[11px] font-semibold text-sky-800 tabular-nums">
                    รวมทั้งหมด {activeTemplateId === 'google-sites-blueprint' ? activeBlueprintTotalSlides : designConfig.targetSlideCount} สไลด์
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-700 block">
                      เนื้อหาหลัก ({STAGE6_MIN_CONTENT_SLIDES}–{STAGE6_MAX_CONTENT_SLIDES} หน้า)
                    </label>
                    <input
                      type="number"
                      min={STAGE6_MIN_CONTENT_SLIDES}
                      max={STAGE6_MAX_CONTENT_SLIDES}
                      value={contentCountInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setContentCountInput(raw);
                        const parsed = Number(raw);
                        if (
                          raw.trim() !== '' &&
                          Number.isFinite(parsed) &&
                          parsed >= STAGE6_MIN_CONTENT_SLIDES &&
                          parsed <= STAGE6_MAX_CONTENT_SLIDES
                        ) {
                          applyContentSlideCount(parsed);
                        }
                      }}
                      onBlur={() => {
                        const parsed = Number(contentCountInput);
                        applyContentSlideCount(
                          Number.isFinite(parsed) && contentCountInput.trim() !== ''
                            ? parsed
                            : activeContentSlideCount
                        );
                      }}
                      className="w-full border border-sky-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 bg-white tabular-nums"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                      <Clock className="w-3 h-3 text-slate-500" />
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
                      className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 bg-white tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1 text-[11px]">
                  <span className="text-slate-600 mr-0.5">เลือก N ด่วน:</span>
                  {CONTENT_SLIDE_COUNT_PRESETS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => applyContentSlideCount(n)}
                      className={`px-2 py-1 rounded border font-semibold cursor-pointer tabular-nums ${
                        activeContentSlideCount === n &&
                        activeTemplateId === 'google-sites-blueprint'
                          ? 'bg-sky-700 text-white border-sky-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {n} หน้า
                    </button>
                  ))}
                </div>

                {/* Live 8-Section Structure Blueprint Map */}
                <div className="bg-white border border-sky-200/80 rounded-lg p-2.5 text-[11px] text-slate-700 space-y-1">
                  <div className="font-bold text-slate-900">
                    โครงสร้างสไลด์อัตโนมัติ (N = {activeContentSlideCount} → รวม {activeBlueprintTotalSlides} หน้า):
                  </div>
                  <div className="grid grid-cols-1 gap-0.5 tabular-nums">
                    <div>
                      <span className="font-semibold text-sky-800">หน้า 1:</span> ปกหน้าเนื้อหา (หัวข้อเรื่อง + วิชา)
                    </div>
                    <div>
                      <span className="font-semibold text-emerald-700">หน้า 2:</span> เรียนวิชานี้แล้วได้อะไร (Learning Outcomes)
                    </div>
                    <div>
                      <span className="font-semibold text-slate-900">
                        หน้า 3–{2 + activeContentSlideCount}:
                      </span>{' '}
                      เนื้อหาหลักบทเรียน ({activeContentSlideCount} หน้า)
                    </div>
                    <div>
                      <span className="font-semibold text-pink-700">
                        หน้า {3 + activeContentSlideCount}:
                      </span>{' '}
                      กรณีศึกษา (Case Study)
                    </div>
                    <div>
                      <span className="font-semibold text-sky-800">
                        หน้า {4 + activeContentSlideCount}:
                      </span>{' '}
                      ทบทวนเนื้อหา (Content Review)
                    </div>
                    <div>
                      <span className="font-semibold text-amber-700">
                        {activeSummarySlideCount > 1
                          ? `หน้า ${5 + activeContentSlideCount}–${4 + activeContentSlideCount + activeSummarySlideCount}:`
                          : `หน้า ${5 + activeContentSlideCount}:`}
                      </span>{' '}
                      สรุปประเด็นสำคัญแบบจำง่าย ({activeSummarySlideCount} หน้า ตามปริมาณเนื้อหา)
                    </div>
                    <div>
                      <span className="font-semibold text-emerald-700">
                        หน้า {5 + activeContentSlideCount + activeSummarySlideCount}:
                      </span>{' '}
                      คำถามท้ายบท (End-of-Chapter Questions)
                    </div>
                    <div>
                      <span className="font-semibold text-slate-700">
                        หน้า {6 + activeContentSlideCount + activeSummarySlideCount}:
                      </span>{' '}
                      ปกหลัง (Back Cover)
                    </div>
                  </div>
                </div>
              </div>

              {activeTemplateId !== 'google-sites-blueprint' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-semibold text-slate-700">
                      จำนวนหน้าสไลด์รวม ({STAGE6_MIN_SLIDES}–{STAGE6_MAX_SLIDES} หน้า)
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
                            : designConfig.targetSlideCount || 16
                        );
                      }}
                      className="w-20 border border-slate-300 rounded-lg px-2 py-1 text-xs font-semibold text-slate-900 tabular-nums text-center"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1 text-[11px]">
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
                </div>
              )}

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

              {/* Diverse Background Modes (Solid / Gradient / Pattern / Upload Image) & Basic Slide Settings */}
              <Stage6BasicAndBackgroundPanel
                config={data?.designConfig || designConfig}
                onPatchConfig={updateDeckDesignConfig}
                onOpenCc0BackgroundSearch={
                  data
                    ? () => {
                        setBgScope('all');
                        openBgCc0Picker();
                      }
                    : undefined
                }
              />

              {/* Generate Primary CTA + Multi-Week Batch Generate & Drive Save + Instant Blueprint Builder */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleTriggerGenerate}
                  disabled={isGenerating || batchRunning || !canGenerate}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-50 text-sm font-bold cursor-pointer shadow-sm"
                >
                  {isGenerating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>
                    {isGenerating
                      ? 'กำลังสร้างสไลด์ 16:9 และตรวจปรับภาษาตามกลุ่มเป้าหมาย...'
                      : data
                        ? `สร้างสไลด์ใหม่ด้วย AI (${designConfig.targetSlideCount} หน้า)`
                        : `สร้างสไลด์ด้วย AI (${designConfig.targetSlideCount} หน้า)`}
                  </span>
                </button>

                {onBatchGenerateAndSaveToDrive && (
                  <button
                    type="button"
                    onClick={openBatchGenerateModal}
                    disabled={isGenerating || batchRunning || uploadingDrive || !canGenerate}
                    className="w-full flex flex-col items-center justify-center gap-0.5 px-4 py-2.5 rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer shadow-sm transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold">
                      {batchRunning ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Layers className="w-4 h-4" />
                      )}
                      <span>
                        {batchRunning
                          ? `กำลังสร้างและบันทึกครบทุกสัปดาห์ (${batchPercent}%)...`
                          : 'สร้างสไลด์ครบทุกสัปดาห์ตามที่กำหนด + บันทึกครบชุดเข้า Drive'}
                      </span>
                    </span>
                    <span className="text-[11px] font-medium text-teal-100">
                      Google Slides + โฟลเดอร์ Asset ภาพ + Google Sheet แหล่งที่มา (แยกโฟลเดอร์รายสัปดาห์)
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCreateInstantBlueprint}
                  disabled={isGenerating || batchRunning}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100 disabled:opacity-50 text-xs font-bold cursor-pointer"
                >
                  <LayoutTemplate className="w-4 h-4" />
                  <span>
                    สร้างโครงสไลด์ต้นแบบทันที ({activeBlueprintTotalSlides} หน้า · แก้ไขทีละหน้าได้เลย)
                  </span>
                </button>
              </div>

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
                  <div className="grid grid-cols-2 gap-1 pt-1 text-[10px]">
                    {[
                      '1. วิเคราะห์ มคอ.3',
                      '2. ร่างเนื้อหา 4 ช่วง',
                      '3. ค้นหาภาพ CC0',
                      '4. ตรวจและปรับภาษา',
                    ].map((label, idx) => (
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
                    ))}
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
            <div className="bg-white border border-slate-200 rounded-xl p-7 text-center space-y-5">
              <div className="w-12 h-12 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center mx-auto text-sky-700">
                <LayoutTemplate className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-2xl mx-auto">
                <h3 className="text-lg font-bold text-slate-900">
                  Slide Layout &amp; Design Studio (16:9 · 10 เลย์เอาต์) — สัปดาห์ที่ {selectedWeekOption.weekNumber}
                </h3>
                <p className="text-sm text-slate-600">
                  หัวข้อ: <strong className="text-slate-900">{selectedWeekOption.mainTopic}</strong>
                </p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  กำหนดจำนวนสไลด์เนื้อหา (N = {activeContentSlideCount} หน้า → หน้า 3 ถึงหน้า {2 + activeContentSlideCount}) รวมสไลด์สรุปแบบจำง่าย {activeSummarySlideCount} หน้า เป็นทั้งหมด {activeBlueprintTotalSlides} หน้า พร้อมสลับเลย์เอาต์ได้ 10 รูปแบบ คลิกแก้ไขข้อความสดบนสไลด์ และส่งออกเป็น PowerPoint (.pptx) หรือ Google Slides ได้ทันที
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 max-w-3xl mx-auto pt-1 text-left text-[11px]">
                {STAGE6_TEN_LAYOUTS.map((opt) => (
                  <div
                    key={opt.id}
                    className="border border-slate-200 rounded-lg p-2.5 bg-slate-50/70"
                  >
                    <div className="font-bold text-slate-900 truncate">{opt.shortLabel}</div>
                    <div className="text-slate-600 mt-0.5 line-clamp-2 leading-snug">
                      {opt.description}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleTriggerGenerate}
                  disabled={isGenerating || !canGenerate}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-50 text-xs font-bold cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>สร้างเนื้อหาครบ {activeBlueprintTotalSlides} หน้าด้วย AI</span>
                </button>
                <button
                  type="button"
                  onClick={handleCreateInstantBlueprint}
                  disabled={isGenerating}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100 text-xs font-bold cursor-pointer"
                >
                  <LayoutTemplate className="w-4 h-4" />
                  <span>เปิดโครงครบ 8 ส่วน ({activeBlueprintTotalSlides} หน้า) แก้ไขทันที</span>
                </button>
                <button
                  type="button"
                  onClick={handleCreateStarterDemo}
                  disabled={isGenerating}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  <span>โหลดสไลด์ตัวอย่าง 10 หน้า (ครบส่วนท้าย 5 ส่วน + สรุป)</span>
                </button>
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
                    onClick={handleEnsureClosing4Slides}
                    disabled={missingClosingRoles.length > 0 && slides.length + missingClosingRoles.length > STAGE6_MAX_SLIDES}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      missingClosingRoles.length > 0
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
                    }`}
                    title="ส่วนท้ายครบ 5 ส่วน: 1. กรณีศึกษา · 2. ทบทวนเนื้อหา · 3. สรุปประเด็นสำคัญแบบจำง่าย (ตามเนื้อหา) · 4. คำถามท้ายบท พร้อมคำตอบ · 5. ปกหลัง"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {missingMainClosingCount > 0
                        ? `เพิ่มสไลด์ส่วนท้าย (${missingMainClosingCount}/5 ส่วน)`
                        : 'สไลด์ส่วนท้ายครบ 5 ส่วน ✓'}
                    </span>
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
                  {/* PER-PAGE NAVIGATION + 10-LAYOUT SWITCHER + 3-THEME QUICK BAR */}
                  <div className="space-y-2.5 pb-2.5 border-b border-slate-100">
                    {/* Row 1: Slide Pager + Jump Selector + 3-Theme Switcher + Kanit Font */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveSlideIndex((i) => Math.max(0, i - 1))}
                          disabled={safeActiveIdx === 0}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold text-slate-700 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                          <span>หน้าก่อนหน้า</span>
                        </button>

                        <select
                          value={safeActiveIdx}
                          onChange={(e) => {
                            setActiveSlideIndex(Number(e.target.value));
                            setCc0PickerOpen(false);
                          }}
                          className="border border-sky-300 bg-sky-50/60 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 max-w-[260px]"
                        >
                          {slides.map((s, idx) => (
                            <option key={s.id} value={idx}>
                              หน้า {s.slideNumber}/{slides.length} ·{' '}
                              {s.slideRole ? SLIDE_ROLE_LABELS[s.slideRole] : s.sectionTag} —{' '}
                              {s.title.slice(0, 26)}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() =>
                            setActiveSlideIndex((i) => Math.min(slides.length - 1, i + 1))
                          }
                          disabled={safeActiveIdx >= slides.length - 1}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold text-slate-700 cursor-pointer"
                        >
                          <span>หน้าถัดไป</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Instant 3-Theme + Kanit Font Controls */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => applyPreset('minimal-clean')}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                            activeTheme.presetId === 'minimal-clean'
                              ? 'border-teal-600 bg-teal-50 text-teal-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          สว่างสะอาดตา
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPreset('pastel-tri')}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                            activeTheme.presetId === 'pastel-tri'
                              ? 'border-sky-600 bg-[#E0F2FE] text-sky-950'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="inline-flex items-center gap-0.5">
                            <span className="w-2 h-2 rounded-xs bg-[#7DD3FC]" />
                            <span className="w-2 h-2 rounded-xs bg-[#6EE7B7]" />
                            <span className="w-2 h-2 rounded-xs bg-[#F9A8D4]" />
                          </span>
                          <span>พาสเทลนุ่มนวล</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPreset('premium-dark')}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                            activeTheme.presetId === 'premium-dark'
                              ? 'border-slate-900 bg-slate-900 text-sky-300'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          เข้มพรีเมียม
                        </button>
                        <select
                          value={activeTheme.fontFamily}
                          onChange={(e) =>
                            updateTheme((t) => ({
                              ...t,
                              fontFamily: e.target.value as SlideFontFamily,
                            }))
                          }
                          className="border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-800 bg-white"
                          title="เลือกฟอนต์"
                        >
                          {FONT_OPTIONS.map((f) => (
                            <option key={f.id} value={f.id}>
                              ฟอนต์: {f.id}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Row 2: 10-Mode Slide Layout Switcher for THIS Page + AI Auto-Layout All Slides */}
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-800">
                          สลับเลย์เอาต์หน้านี้ (10 รูปแบบ · ข้อความและภาพไม่หายเมื่อสลับ) — เลื่อนสไลด์ด้วยมือเท่านั้น
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleAnalyzeReadabilityForAudience}
                            disabled={analyzingReadability || !data?.slides?.length}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-teal-400 bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-60 text-[11px] font-bold cursor-pointer shadow-xs transition-colors"
                            title="ให้ AI อ่านสไลด์ทุกหน้า วิเคราะห์ความยาก-ง่ายตามกลุ่มเป้าหมายที่เลือก และปรับภาษาให้ชัดเจนขึ้นโดยคงใจความเดิมครบถ้วน"
                          >
                            {analyzingReadability ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {analyzingReadability
                                ? 'กำลังวิเคราะห์สไลด์ทุกหน้า...'
                                : `วิเคราะห์และปรับภาษาให้อ่านง่าย (${designConfig.audience || 'Gen Z'})`}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={handleAutoArrangeAllLayouts}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-indigo-300 bg-indigo-50 text-indigo-900 hover:bg-indigo-100 text-[11px] font-bold cursor-pointer"
                            title="ให้ AI วิเคราะห์โครงสร้างข้อความทุกสไลด์และเลือก Layout ที่เหมาะที่สุดให้อัตโนมัติ"
                          >
                            <Wand2 className="w-3.5 h-3.5" />
                            <span>ให้ AI จัด Layout อัตโนมัติทุกหน้า</span>
                          </button>
                          {activeSlide.layout === 'split-left-right' && (
                            <button
                              type="button"
                              onClick={() =>
                                updateSlideAt(safeActiveIdx, {
                                  splitDirection:
                                    activeSlide.splitDirection === 'image-right'
                                      ? 'image-left'
                                      : 'image-right',
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 text-[11px] font-bold cursor-pointer"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5" />
                              <span>
                                {activeSlide.splitDirection === 'image-right'
                                  ? 'ข้อความซ้าย · ภาพขวา (สลับข้าง)'
                                  : 'ภาพซ้าย · ข้อความขวา (สลับข้าง)'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                      {readabilityStatusMsg && (
                        <div className="flex items-center gap-2 text-[11px] font-semibold text-teal-900 bg-teal-50 border border-teal-200 rounded px-2.5 py-1.5">
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          <span>{readabilityStatusMsg}</span>
                        </div>
                      )}
                      {readabilityError && (
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5">
                          <span>{readabilityError}</span>
                          <button
                            type="button"
                            onClick={() => setReadabilityError(null)}
                            className="text-rose-600 hover:text-rose-900 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      {readabilityResult && (
                        <div className="bg-teal-50/90 border border-teal-300 rounded-lg p-2.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-teal-950">
                              <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                              <span>
                                ผลการตรวจภาษาตามกลุ่มเป้าหมาย ({readabilityResult.audience}): ตรวจครบ{' '}
                                {readabilityResult.analyzedCount} หน้า · ปรับแก้จนเรียบร้อย{' '}
                                {readabilityResult.refinedCount} หน้า
                                {readabilityResult.roundsCompleted && readabilityResult.roundsCompleted > 1
                                  ? ` (ตรวจซ้ำรวม ${readabilityResult.roundsCompleted} รอบ)`
                                  : ''}{' '}
                                · คงเนื้อหาเดิม 100%
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              {readabilityResult.changes.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setReadabilityReportOpen((v) => !v)}
                                  className="text-[11px] font-semibold text-teal-800 hover:underline cursor-pointer"
                                >
                                  {readabilityReportOpen ? 'ซ่อนรายละเอียด' : 'ดูรายการที่ปรับ'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setReadabilityResult(null)}
                                className="text-teal-700 hover:text-teal-950 cursor-pointer"
                                title="ปิดรายงานนี้"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {readabilityReportOpen && readabilityResult.changes.length > 0 && (
                            <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                              {readabilityResult.changes.map((chg) => (
                                <div
                                  key={`${chg.slideId}-${chg.slideNumber}`}
                                  className="bg-white border border-teal-200 rounded-md px-2.5 py-1.5 text-[11px] flex items-start justify-between gap-2"
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="font-bold text-slate-900">
                                      สไลด์หน้า {chg.slideNumber}:{' '}
                                      {chg.refinedTitle || chg.originalTitle || `หน้า ${chg.slideNumber}`}
                                    </div>
                                    <div className="text-slate-600">
                                      <span className="font-semibold text-amber-700">ประเด็นที่พบ:</span>{' '}
                                      {chg.issueFound}
                                    </div>
                                    <div className="text-teal-800">
                                      <span className="font-semibold">สิ่งที่ปรับปรุง:</span>{' '}
                                      {chg.improvementSummary}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setActiveSlideIndex(
                                        Math.max(
                                          0,
                                          Math.min(
                                            (data?.slides?.length || 1) - 1,
                                            chg.slideNumber - 1
                                          )
                                        )
                                      )
                                    }
                                    className="shrink-0 px-2 py-1 rounded bg-teal-600 text-white hover:bg-teal-700 font-semibold text-[10px] cursor-pointer"
                                  >
                                    ไปหน้า {chg.slideNumber}
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                      {autoLayoutMsg && (
                        <div className="text-[11px] font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded px-2.5 py-1">
                          {autoLayoutMsg}
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                        {STAGE6_TEN_LAYOUTS.map((opt) => {
                          const isCurrent = activeSlide.layout === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                updateSlideAt(safeActiveIdx, {
                                  layout: opt.id,
                                  splitDirection: activeSlide.splitDirection || 'image-left',
                                })
                              }
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors truncate ${
                                isCurrent
                                  ? 'bg-sky-700 text-white border-sky-700 shadow-xs'
                                  : 'bg-white text-slate-700 border-slate-200 hover:border-sky-300 hover:bg-sky-50/50'
                              }`}
                              title={opt.label}
                            >
                              {opt.id === 'title-hero' && <LayoutTemplate className="w-3.5 h-3.5 shrink-0" />}
                              {opt.id === 'split-left-right' && <Columns2 className="w-3.5 h-3.5 shrink-0" />}
                              {opt.id === 'hero-3cards' && <LayoutGrid className="w-3.5 h-3.5 shrink-0" />}
                              {opt.id === 'four-col-grid' && <Grid2x2 className="w-3.5 h-3.5 shrink-0" />}
                              {opt.id === 'timeline-steps' && <ListOrdered className="w-3.5 h-3.5 shrink-0" />}
                              {opt.id === 'big-stat' && <BarChart3 className="w-3.5 h-3.5 shrink-0" />}
                              {opt.id === 'grid-gallery' && <ImageIcon className="w-3.5 h-3.5 shrink-0" />}
                              {opt.id === 'comparison-table' && <Table2 className="w-3.5 h-3.5 shrink-0" />}
                              {opt.id === 'quote-takeaway' && <Quote className="w-3.5 h-3.5 shrink-0" />}
                              {opt.id === 'visual-top-bottom' && <PanelsTopLeft className="w-3.5 h-3.5 shrink-0" />}
                              <span className="truncate">{opt.shortLabel}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* 16:9 WIDESCREEN PREVIEW STAGE */}
                  <Stage6Canvas10Layouts
                    slide={activeSlide}
                    allSlides={slides}
                    totalSlides={slides.length}
                    weekLabel={data.weekLabel}
                    topicTitle={data.topicTitle}
                    courseLabel={courseLabel}
                    theme={activeTheme}
                    designConfig={data.designConfig || designConfig}
                    fontCss={previewFontCss}
                    deckBackgroundUrl={data.designConfig?.backgroundImageUrl}
                    deckBackgroundCredit={data.designConfig?.backgroundImageCredit}
                    deckBackgroundSourceUrl={data.designConfig?.backgroundImageSourceUrl}
                    deckBackgroundOverlayOpacity={data.designConfig?.backgroundOverlayOpacity}
                    deckBackgroundOverlayTone={data.designConfig?.backgroundOverlayTone}
                    attributionSheetUrl={data.attributionSheetUrl}
                    assetFolderUrl={data.assetFolderUrl}
                    onUpdateSlide={(patch) => updateSlideAt(safeActiveIdx, patch)}
                  />

                  {/* SLIDE BACKGROUND IMAGE CUSTOMIZER: UPLOAD / CC0 SEARCH / URL / OVERLAY SCRIM */}
                  {(() => {
                    const deckBgUrl = data.designConfig?.backgroundImageUrl;
                    const slideBgUrl = activeSlide.backgroundImageUrl;
                    const activeBgUrl = (
                      bgScope === 'current' ? slideBgUrl ?? deckBgUrl : deckBgUrl
                    )?.trim();
                    const activeBgCredit =
                      bgScope === 'current'
                        ? activeSlide.backgroundImageCredit ?? data.designConfig?.backgroundImageCredit
                        : data.designConfig?.backgroundImageCredit;
                    const activeOverlayOpacity = Math.min(
                      95,
                      Math.max(
                        0,
                        (bgScope === 'current'
                          ? activeSlide.backgroundOverlayOpacity ??
                            data.designConfig?.backgroundOverlayOpacity
                          : data.designConfig?.backgroundOverlayOpacity) ?? 72
                      )
                    );
                    const activeOverlayTone: 'light' | 'dark' =
                      (bgScope === 'current'
                        ? activeSlide.backgroundOverlayTone ??
                          data.designConfig?.backgroundOverlayTone
                        : data.designConfig?.backgroundOverlayTone) ??
                      (activeTheme.presetId === 'premium-dark' ? 'dark' : 'light');

                    const bgQuickKeywords = [
                      { label: 'พื้นเรียบมินิมอล', q: 'minimal abstract light background' },
                      { label: 'พาสเทลนุ่มนวล', q: 'soft pastel gradient texture' },
                      { label: 'ห้องเรียน / มหาวิทยาลัย', q: 'modern university classroom bright' },
                      { label: 'กระดาษ / สมุดโน้ต', q: 'clean white paper texture minimal' },
                      { label: 'โทนเข้มพรีเมียม', q: 'dark navy abstract geometric background' },
                    ];

                    return (
                      <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                            <Palette className="w-4 h-4 text-indigo-700" />
                            <span>
                              เปลี่ยนภาพพื้นหลังสไลด์ (อัปโหลดรูปภาพ / ค้นภาพ CC0)
                            </span>
                          </div>

                          {/* Scope Toggle: Current Slide vs All Slides */}
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="inline-flex rounded-lg border border-indigo-200 bg-white overflow-hidden text-[11px] font-semibold">
                              <button
                                type="button"
                                onClick={() => setBgScope('current')}
                                className={`px-2.5 py-1 cursor-pointer ${
                                  bgScope === 'current'
                                    ? 'bg-indigo-700 text-white'
                                    : 'text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                เฉพาะหน้า #{activeSlide.slideNumber}
                              </button>
                              <button
                                type="button"
                                onClick={() => setBgScope('all')}
                                className={`px-2.5 py-1 cursor-pointer ${
                                  bgScope === 'all'
                                    ? 'bg-indigo-700 text-white'
                                    : 'text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                ทุกสไลด์ ({slides.length} หน้า)
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Action Buttons Row: CC0 Background Search, Upload Background, Apply to All, Clear */}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={openBgCc0Picker}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-700 text-white hover:bg-indigo-800 text-xs font-semibold cursor-pointer shadow-xs"
                          >
                            <Search className="w-3.5 h-3.5" />
                            <span>ค้นหาภาพพื้นหลัง CC0</span>
                          </button>

                          <input
                            ref={localBgImageInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => {
                              handleLocalBgImageUpload(e.target.files?.[0]);
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => localBgImageInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-300 bg-white hover:bg-indigo-50 text-indigo-900 text-xs font-semibold cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>อัปโหลดรูปพื้นหลัง</span>
                          </button>

                          {bgScope === 'current' && activeBgUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                applySlideBackgroundPatch(
                                  {
                                    backgroundImageUrl: activeBgUrl,
                                    backgroundImageCredit: activeBgCredit,
                                    backgroundOverlayOpacity: activeOverlayOpacity,
                                    backgroundOverlayTone: activeOverlayTone,
                                  },
                                  'all'
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>นำพื้นหลังนี้ไปใช้ทุกหน้า</span>
                            </button>
                          )}

                          {(activeBgUrl || slideBgUrl || deckBgUrl) && (
                            <button
                              type="button"
                              onClick={() =>
                                applySlideBackgroundPatch({
                                  backgroundImageUrl: undefined,
                                  backgroundImageCredit: undefined,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>
                                {bgScope === 'all' ? 'ล้างพื้นหลังทุกหน้า' : 'ล้างพื้นหลังหน้านี้'}
                              </span>
                            </button>
                          )}
                        </div>

                        {/* Active Background Preview + URL Input + Overlay Opacity Controls */}
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                          {/* URL + Preview */}
                          <div className="md:col-span-7 space-y-1.5">
                            <div className="flex items-center gap-2">
                              {activeBgUrl && (
                                <img
                                  src={activeBgUrl}
                                  alt="ตัวอย่างภาพพื้นหลัง"
                                  referrerPolicy="no-referrer"
                                  className="w-16 h-9 rounded border border-slate-300 object-contain shrink-0 bg-slate-900"
                                />
                              )}
                              <div className="flex-1 min-w-0 space-y-1">
                                <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                                  <Link2 className="w-3 h-3 text-indigo-700" />
                                  <span>
                                    วาง URL ภาพพื้นหลังโดยตรง
                                    {activeBgCredit ? ` · ${activeBgCredit}` : ''}
                                  </span>
                                </label>
                                <input
                                  type="url"
                                  value={
                                    activeBgUrl && !activeBgUrl.startsWith('data:')
                                      ? activeBgUrl
                                      : ''
                                  }
                                  onChange={(e) => {
                                    const val = e.target.value.trim();
                                    applySlideBackgroundPatch({
                                      backgroundImageUrl: val || undefined,
                                      backgroundImageCredit: val ? 'Custom Background URL' : undefined,
                                    });
                                  }}
                                  placeholder="https://images.pexels.com/photos/... หรืออัปโหลด / ค้นหาจาก CC0"
                                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                              </div>
                            </div>
                          </div>

                          {/* Readability Overlay Opacity Slider & Light/Dark Scrim */}
                          <div className="md:col-span-5 bg-white border border-indigo-200/80 rounded-lg p-2.5 space-y-1.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-slate-800">
                                ความทึบฉากกั้นให้อ่านชัด
                              </span>
                              <span className="font-bold text-indigo-800 tabular-nums">
                                {activeOverlayOpacity}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={95}
                              step={5}
                              value={activeOverlayOpacity}
                              onChange={(e) =>
                                applySlideBackgroundPatch({
                                  backgroundOverlayOpacity: Number(e.target.value),
                                })
                              }
                              className="w-full accent-indigo-700 cursor-pointer"
                            />
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <span className="text-slate-500">โทนฉากกั้นข้อความ:</span>
                              <div className="inline-flex rounded border border-slate-300 overflow-hidden font-semibold">
                                <button
                                  type="button"
                                  onClick={() =>
                                    applySlideBackgroundPatch({ backgroundOverlayTone: 'light' })
                                  }
                                  className={`px-2 py-0.5 cursor-pointer ${
                                    activeOverlayTone === 'light'
                                      ? 'bg-slate-900 text-white'
                                      : 'bg-slate-50 text-slate-600'
                                  }`}
                                >
                                  ฉากสว่าง (ตัวอักษรเข้ม)
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    applySlideBackgroundPatch({ backgroundOverlayTone: 'dark' })
                                  }
                                  className={`px-2 py-0.5 cursor-pointer ${
                                    activeOverlayTone === 'dark'
                                      ? 'bg-slate-900 text-white'
                                      : 'bg-slate-50 text-slate-600'
                                  }`}
                                >
                                  ฉากเข้ม (ตัวอักษรขาว)
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* INLINE CC0 BACKGROUND IMAGE PICKER DRAWER */}
                        {bgCc0PickerOpen && (
                          <div className="bg-white border border-indigo-300 rounded-xl p-3.5 space-y-3 shadow-xs">
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                                <ImageIcon className="w-4 h-4 text-indigo-700" />
                                <span>
                                  เลือกภาพพื้นหลัง Pixabay / Pexels (
                                  {bgScope === 'all'
                                    ? `จะนำไปใช้กับทุกสไลด์ ${slides.length} หน้า`
                                    : `จะนำไปใช้กับสไลด์หน้า #${activeSlide.slideNumber}`}
                                  )
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setBgCc0PickerOpen(false)}
                                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>

                            {/* Quick Preset Search Chips */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              {bgQuickKeywords.map((kw) => (
                                <button
                                  key={kw.q}
                                  type="button"
                                  onClick={() => {
                                    setBgCc0Query(kw.q);
                                    void runBgCc0Search(kw.q);
                                  }}
                                  className="px-2 py-1 rounded-md border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-[11px] font-semibold text-indigo-900 cursor-pointer"
                                >
                                  {kw.label}
                                </button>
                              ))}
                            </div>

                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={bgCc0Query}
                                onChange={(e) => setBgCc0Query(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void runBgCc0Search(bgCc0Query);
                                  }
                                }}
                                placeholder="พิมพ์คำค้นภาพพื้นหลังภาษาอังกฤษ เช่น minimal texture, pastel gradient, classroom..."
                                className="flex-1 border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                              />
                              <button
                                type="button"
                                onClick={() => void runBgCc0Search(bgCc0Query)}
                                disabled={bgCc0Loading}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-700 text-white hover:bg-indigo-800 disabled:opacity-50 text-xs font-semibold cursor-pointer"
                              >
                                {bgCc0Loading ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Search className="w-3.5 h-3.5" />
                                )}
                                <span>ค้นหา</span>
                              </button>
                            </div>

                            {bgCc0Error && (
                              <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                                {bgCc0Error}
                              </div>
                            )}

                            {bgCc0Loading ? (
                              <div className="py-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                                <Loader2 className="w-4 h-4 animate-spin text-indigo-700" />
                                <span>กำลังค้นหาภาพพื้นหลัง CC0...</span>
                              </div>
                            ) : (
                              bgCc0Results.length > 0 && (
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-60 overflow-y-auto pr-1">
                                  {bgCc0Results.map((img) => {
                                    const isPicked = activeBgUrl === img.url;
                                    return (
                                      <button
                                        key={img.id}
                                        type="button"
                                        onClick={() => {
                                          applySlideBackgroundPatch({
                                            backgroundImageUrl: img.url,
                                            backgroundImageCredit: `CC0 · ${img.credit || img.source}`,
                                            backgroundImageSourceType: 'cc0',
                                            backgroundImageSourceUrl: img.url,
                                            backgroundImageLicense: img.license || 'CC0 / Public Domain',
                                          });
                                          setBgCc0PickerOpen(false);
                                        }}
                                        className={`group relative rounded-lg overflow-hidden border text-left bg-white cursor-pointer ${
                                          isPicked
                                            ? 'border-indigo-600 ring-2 ring-indigo-500'
                                            : 'border-slate-200 hover:border-indigo-500'
                                        }`}
                                      >
                                        <img
                                          src={img.thumbUrl || img.url}
                                          alt={img.title || 'CC0 Background'}
                                          referrerPolicy="no-referrer"
                                          className="w-full aspect-video object-contain bg-slate-900 group-hover:scale-105 transition-transform"
                                        />
                                        <div className="p-1.5 text-[10px] text-slate-700 truncate bg-white">
                                          {img.title || img.credit || 'ภาพพื้นหลัง CC0'}
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* ILLUSTRATION + AI IMAGE GENERATOR BLOCK */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                        <ImageIcon className="w-4 h-4 text-sky-700" />
                        <span>
                          ส่วนภาพประกอบเนื้อหาสไลด์ที่ {activeSlide.slideNumber} (ค้นภาพจาก Pixabay &amp; Pexels ให้ตรงเนื้อหา · อัปโหลด)
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={openCc0PickerForActive}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 hover:bg-sky-100 text-xs font-semibold cursor-pointer"
                        >
                          <Search className="w-3.5 h-3.5" />
                          <span>ค้นภาพ Pixabay / Pexels</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleRefreshAllSlidesFromPixabayPexels()}
                          disabled={refreshingAllImages}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 text-xs font-semibold cursor-pointer"
                        >
                          {refreshingAllImages ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {refreshingAllImages
                              ? 'กำลังดึงภาพ Pixabay / Pexels...'
                              : 'ดึงภาพ Pixabay / Pexels ตรงเนื้อหาทุกหน้า'}
                          </span>
                        </button>

                        <input
                          ref={localImageInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={(e) => {
                            handleLocalImageUpload(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => localImageInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>อัปโหลดรูป</span>
                        </button>

                        {activeSlide.imageUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              updateSlideAt(safeActiveIdx, {
                                imageUrl: undefined,
                                imageCredit: undefined,
                                imageSourceType: undefined,
                                imageSourceUrl: undefined,
                                imageLicense: undefined,
                                imageFileName: undefined,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-red-600 hover:border-red-200 text-xs cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>ลบรูป</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* AI IMAGE GENERATOR BAR (Gemini Vector / Infographic Studio) */}
                    <div className="rounded-lg border border-violet-200 bg-violet-50/60 p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-violet-950">
                          <Wand2 className="w-4 h-4 text-violet-700" />
                          <span>สร้างภาพประกอบจาก AI (Gemini Vector &amp; Infographic Studio)</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            value={aiImageStyle}
                            onChange={(e) =>
                              setAiImageStyle(
                                e.target.value as
                                  | 'infographic'
                                  | 'editorial-vector'
                                  | 'diagram-flowchart'
                                  | 'minimal-scene'
                              )
                            }
                            className="border border-violet-200 rounded-lg px-2 py-1 text-[11px] font-semibold text-violet-950 bg-white"
                          >
                            <option value="infographic">สไตล์: อินโฟกราฟิกสรุปแนวคิด</option>
                            <option value="editorial-vector">สไตล์: ภาพประกอบเวกเตอร์สมัยใหม่</option>
                            <option value="diagram-flowchart">สไตล์: แผนผังขั้นตอน (Flowchart)</option>
                            <option value="minimal-scene">สไตล์: ฉากประกอบมินิมอล</option>
                          </select>

                          <select
                            value={aiImageTarget}
                            onChange={(e) =>
                              setAiImageTarget(e.target.value as 'illustration' | 'background')
                            }
                            className="border border-violet-200 rounded-lg px-2 py-1 text-[11px] font-semibold text-violet-950 bg-white"
                          >
                            <option value="illustration">ใช้เป็น: ภาพประกอบเนื้อหาหน้านี้</option>
                            <option value="background">ใช้เป็น: ภาพพื้นหลังหน้านี้</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => void handleGenerateAiSlideImage()}
                            disabled={aiImageLoading}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-700 hover:bg-violet-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shadow-xs"
                          >
                            {aiImageLoading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5" />
                            )}
                            <span>{aiImageLoading ? 'กำลังสร้างภาพด้วย AI...' : 'สร้างภาพจาก AI ทันที'}</span>
                          </button>
                        </div>
                      </div>

                      {aiImageError && (
                        <div className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
                          {aiImageError}
                        </div>
                      )}
                      {aiImageSuccess && (
                        <div className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1.5 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{aiImageSuccess}</span>
                        </div>
                      )}
                    </div>

                    {/* Direct Real Image URL Input for Instant Preview */}
                    <div className="space-y-1">
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                        <Link2 className="w-3.5 h-3.5 text-sky-700" />
                        <span>วาง URL รูปภาพใหม่เพื่อเปลี่ยนภาพบนสไลด์ทันที (รองรับ Pexels / Pixabay / Web)</span>
                      </label>
                      <input
                        type="url"
                        value={
                          activeSlide.imageUrl && !activeSlide.imageUrl.startsWith('data:')
                            ? activeSlide.imageUrl
                            : ''
                        }
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          updateSlideAt(safeActiveIdx, {
                            imageUrl: val || undefined,
                            imageCredit: val ? 'Custom Image URL' : undefined,
                            imageSourceType: val ? 'url' : undefined,
                            imageSourceUrl: val || undefined,
                            imageLicense: val ? 'ลิงก์ภาพออนไลน์ (ระบุแหล่งที่มา)' : undefined,
                            mediaDisplayMode: val ? 'image' : activeSlide.mediaDisplayMode,
                          });
                        }}
                        placeholder="https://images.pexels.com/photos/... หรือวางลิงก์รูปภาพจริงที่นี่"
                        className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>

                    {/* Per-Card Contextual Images Manager for Card-Based Layouts (auto-fills sparse-text cards) */}
                    {(activeSlide.layout === 'hero-3cards' ||
                      activeSlide.layout === 'card-grid' ||
                      activeSlide.layout === 'four-col-grid' ||
                      activeSlide.layout === 'timeline-steps' ||
                      activeSlide.layout === 'process-steps') && (
                      <div className="rounded-lg border border-indigo-200 bg-white p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-bold text-indigo-950">
                              ภาพประกอบประจำการ์ด (แสดงอัตโนมัติเมื่อพื้นที่ข้อความในการ์ดน้อย)
                            </div>
                            <div className="text-[10px] text-slate-500">
                              แต่ละการ์ดใช้ภาพเฉพาะประเด็นคงสัดส่วนจริง (Pixabay / Pexels หรืออัปโหลดเอง)
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={autoFillingCardImages}
                            onClick={handleAutoFillCardImagesForActive}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${autoFillingCardImages ? 'animate-spin' : ''}`}
                            />
                            <span>
                              {autoFillingCardImages
                                ? 'กำลังค้นหาภาพประจำการ์ด...'
                                : 'ดึงภาพประจำการ์ดอัตโนมัติ (Pixabay/Pexels)'}
                            </span>
                          </button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {Array.from(
                            {
                              length: getCardSlotCountForLayout(
                                activeSlide.layout,
                                activeSlide.bulletPoints.length
                              ),
                            },
                            (_, cIdx) => {
                              const currentCard = activeSlide.cardImages?.[cIdx] || { caption: '' };
                              return (
                                <div
                                  key={cIdx}
                                  className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-700">
                                    <span className="truncate">การ์ดที่ {cIdx + 1}</span>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <label className="inline-flex items-center gap-1 text-indigo-700 hover:underline cursor-pointer">
                                        <Upload className="w-3 h-3" />
                                        <span>อัปโหลด</span>
                                        <input
                                          type="file"
                                          accept="image/png,image/jpeg,image/webp"
                                          className="hidden"
                                          onChange={(e) => {
                                            handleCardImageFileUpload(cIdx, e.target.files?.[0]);
                                            e.target.value = '';
                                          }}
                                        />
                                      </label>
                                      {currentCard.url && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleCardImageSlotUpdate(cIdx, {
                                              url: undefined,
                                              credit: undefined,
                                              sourceUrl: undefined,
                                            })
                                          }
                                          className="text-rose-600 hover:underline cursor-pointer"
                                        >
                                          ลบภาพ
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {currentCard.url && (
                                      <img
                                        src={currentCard.url}
                                        alt={`การ์ดที่ ${cIdx + 1}`}
                                        referrerPolicy="no-referrer"
                                        className="w-12 h-9 object-contain rounded border border-slate-200 bg-white shrink-0"
                                      />
                                    )}
                                    <input
                                      type="url"
                                      value={
                                        currentCard.url && !currentCard.url.startsWith('data:')
                                          ? currentCard.url
                                          : ''
                                      }
                                      onChange={(e) =>
                                        handleCardImageSlotUpdate(cIdx, {
                                          url: e.target.value.trim() || undefined,
                                          credit: e.target.value.trim()
                                            ? 'Custom Image URL'
                                            : undefined,
                                          sourceType: e.target.value.trim() ? 'url' : undefined,
                                        })
                                      }
                                      placeholder={`วาง URL ภาพการ์ดที่ ${cIdx + 1}...`}
                                      className="w-full border border-slate-300 rounded px-2 py-1 text-[11px] bg-white"
                                    />
                                  </div>
                                </div>
                              );
                            }
                          )}
                        </div>
                      </div>
                    )}

                    {/* Multi-Image URL / Upload Helper for Layout 7 (Image Gallery + Caption) */}
                    {activeSlide.layout === 'grid-gallery' && (
                      <div className="rounded-lg border border-sky-200 bg-white p-3 space-y-2">
                        <div className="text-[11px] font-bold text-sky-900">
                          จัดการรูปภาพทั้ง 3 ช่องสำหรับเลย์เอาต์ Image Gallery + Caption
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                          {[0, 1, 2].map((slotIdx) => {
                            const currentSlot = activeSlide.galleryItems?.[slotIdx] || {
                              url: slotIdx === 0 ? activeSlide.imageUrl : undefined,
                              caption:
                                slotIdx === 0
                                  ? activeSlide.imageCaption || ''
                                  : activeSlide.bulletPoints[slotIdx] || '',
                            };
                            return (
                              <div
                                key={slotIdx}
                                className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1.5"
                              >
                                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                                  <span>ภาพที่ {slotIdx + 1}</span>
                                  <label className="inline-flex items-center gap-1 text-sky-700 hover:underline cursor-pointer">
                                    <Upload className="w-3 h-3" />
                                    <span>อัปโหลด</span>
                                    <input
                                      type="file"
                                      accept="image/png,image/jpeg,image/webp"
                                      className="hidden"
                                      onChange={(e) => {
                                        handleGallerySlotFileUpload(slotIdx, e.target.files?.[0]);
                                        e.target.value = '';
                                      }}
                                    />
                                  </label>
                                </div>
                                <input
                                  type="url"
                                  value={
                                    currentSlot.url && !currentSlot.url.startsWith('data:')
                                      ? currentSlot.url
                                      : ''
                                  }
                                  onChange={(e) =>
                                    handleGallerySlotUpdate(slotIdx, {
                                      url: e.target.value.trim() || undefined,
                                    })
                                  }
                                  placeholder={`วาง URL ภาพที่ ${slotIdx + 1}...`}
                                  className="w-full border border-slate-300 rounded px-2 py-1 text-[11px] bg-white"
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* AI Image Prompt + CC0 Search Keywords (Pexels / Pixabay) */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[11px] font-semibold text-slate-700">
                            AI Image Prompt (สำหรับนำไปสร้างภาพให้ตรงบริบทหน้านี้)
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyText(
                                activeSlide.aiImagePrompt || activeSlide.visualCue || '',
                                'prompt'
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
                          >
                            {copiedField === 'prompt' ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span className="text-emerald-700">คัดลอกแล้ว</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>คัดลอก Prompt</span>
                              </>
                            )}
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={activeSlide.aiImagePrompt || ''}
                          onChange={(e) =>
                            updateSlideAt(safeActiveIdx, { aiImagePrompt: e.target.value })
                          }
                          placeholder="ระบุ Prompt สำหรับสร้างภาพประกอบด้วย AI..."
                          className="w-full border border-slate-300 rounded-lg p-2 text-xs text-slate-800 bg-white leading-relaxed"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[11px] font-semibold text-slate-700">
                            คำค้นหารูปภาพแบบ CC0 (Pexels / Pixabay)
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyText(
                                activeSlide.cc0SearchKeywords || activeSlide.imageKeywords || '',
                                'cc0'
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
                          >
                            {copiedField === 'cc0' ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span className="text-emerald-700">คัดลอกแล้ว</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>คัดลอกคำค้น</span>
                              </>
                            )}
                          </button>
                        </div>
                        <input
                          type="text"
                          value={activeSlide.cc0SearchKeywords || activeSlide.imageKeywords || ''}
                          onChange={(e) =>
                            updateSlideAt(safeActiveIdx, {
                              cc0SearchKeywords: e.target.value,
                              imageKeywords: e.target.value,
                            })
                          }
                          placeholder="เช่น modern classroom students laptop"
                          className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 bg-white"
                        />
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <a
                            href={`https://www.pexels.com/search/${encodeURIComponent(
                              (activeSlide.cc0SearchKeywords || activeSlide.imageKeywords || 'education').trim()
                            )}/`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-semibold"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>เปิดค้นบน Pexels</span>
                          </a>
                          <a
                            href={`https://pixabay.com/images/search/${encodeURIComponent(
                              (activeSlide.cc0SearchKeywords || activeSlide.imageKeywords || 'education').trim()
                            )}/`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 font-semibold"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>เปิดค้นบน Pixabay</span>
                          </a>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* INLINE CC0 IMAGE PICKER DRAWER */}
                  {cc0PickerOpen && (
                    <div className="bg-slate-50 border border-blue-200 rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <ImageIcon className="w-4 h-4 text-blue-700" />
                          <span>คลังรูปภาพฟรีจาก Pixabay และ Pexels (คัดกรองตรงเนื้อหา)</span>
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
                          placeholder="พิมพ์คำค้นภาษาอังกฤษหรือภาษาไทย เช่น cargo container port, คลังสินค้า, graphic design..."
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
                          <span>ค้นหา Pixabay / Pexels</span>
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
                          <span>กำลังค้นหารูปภาพจาก Pixabay และ Pexels ที่ตรงกับเนื้อหา...</span>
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
                                      imageCredit: img.credit || img.source,
                                      imageSourceType: 'cc0',
                                      imageSourceUrl: img.sourceUrl || img.url,
                                      imageLicense: img.license || `${img.source} Free License (CC0)`,
                                      imageKeywords: cc0Query.trim() || activeSlide.imageKeywords,
                                      cc0SearchKeywords: cc0Query.trim() || activeSlide.cc0SearchKeywords,
                                      mediaDisplayMode: 'image',
                                    });
                                    setCc0PickerOpen(false);
                                  }}
                                  className={`group relative rounded-lg overflow-hidden border text-left bg-white cursor-pointer ${
                                    isPicked
                                      ? 'border-blue-600 ring-2 ring-blue-500'
                                      : 'border-slate-200 hover:border-blue-500'
                                  }`}
                                >
                                  <div className="w-full h-24 bg-slate-900 flex items-center justify-center overflow-hidden">
                                    <img
                                      src={img.thumbUrl}
                                      alt={img.title}
                                      referrerPolicy="no-referrer"
                                      className="max-w-full max-h-full w-auto h-auto object-contain"
                                    />
                                  </div>
                                  <div className="p-1.5 flex items-center justify-between gap-1 text-[10px]">
                                    <span
                                      className={`px-1.5 py-0.5 rounded font-bold shrink-0 ${
                                        img.source === 'Pexels'
                                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                          : 'bg-sky-50 text-sky-800 border border-sky-200'
                                      }`}
                                    >
                                      {img.source}
                                    </span>
                                    <span className="text-slate-600 truncate">{img.title}</span>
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
                      แก้ไขเนื้อหาสไลด์ที่ {activeSlide.slideNumber} แบบทันที (ทีละหน้า · อัปเดต Live Preview และ .pptx)
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={activeSlide.slideRole || 'content'}
                        onChange={(e) => {
                          const role = e.target.value as SlideRoleType;
                          updateSlideAt(safeActiveIdx, {
                            slideRole: role,
                            sectionTag: SLIDE_ROLE_LABELS[role],
                          });
                        }}
                        className="border border-slate-300 rounded-lg px-2 py-1 text-xs bg-white font-medium text-slate-800"
                      >
                        {SLIDE_ROLE_OPTIONS.map((role) => (
                          <option key={role} value={role}>
                            บทบาท: {SLIDE_ROLE_LABELS[role]}
                          </option>
                        ))}
                      </select>

                      <select
                        value={activeSlide.layout || 'split-left-right'}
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
                            className="font-bold px-1.5 py-0.5 rounded text-white tabular-nums"
                            style={{
                              backgroundColor: isSelected
                                ? activeTheme.primaryHex
                                : '#64748B',
                            }}
                          >
                            #{s.slideNumber}
                          </span>
                          <span className="text-slate-600 font-medium truncate">
                            {s.slideRole ? SLIDE_ROLE_LABELS[s.slideRole] : s.phase || s.sectionTag}
                          </span>
                        </div>

                        {s.imageUrl ? (
                          <img
                            src={s.imageUrl}
                            alt={s.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-14 object-contain bg-slate-900 rounded border border-slate-100"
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
                            {getStage6LayoutLabel(s.layout)}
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

      {/* ================= STAGE 6 MEDIA SOURCES & ATTRIBUTION DOCUMENT ================= */}
      {data && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <BookOpen className="w-5 h-5 text-emerald-700" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  เอกสารแหล่งที่มาของภาพ วิดีโอ และสื่อประกอบการสอน (Media Attribution &amp; Asset Log)
                </h3>
                <p className="text-xs text-slate-500">
                  รวบรวมเครดิต ลิขสิทธิ์ ลิงก์แหล่งที่มา และ AI Prompt จากทุกสไลด์อัตโนมัติ พร้อมแนบไฟล์สื่อเพิ่มเติมและส่งออกได้ทันที
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
              <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-800 border border-slate-200">
                ทั้งหมด {mediaAttributionEntries.length} รายการ
              </span>
              <span className="px-2.5 py-1 rounded-md bg-violet-50 text-violet-800 border border-violet-200">
                ภาพ AI {mediaAttributionEntries.filter((e) => e.sourceTypeLabel.includes('AI')).length}
              </span>
              <span className="px-2.5 py-1 rounded-md bg-rose-50 text-rose-800 border border-rose-200">
                วิดีโอ {mediaAttributionEntries.filter((e) => e.mediaKind === 'video').length}
              </span>
            </div>
          </div>

          <div className="p-5 space-y-4">
            {/* Export + Add Extra Media Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadAttributionWord}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 text-xs font-bold cursor-pointer shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>ดาวน์โหลดเอกสารแหล่งที่มา (.doc)</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadAttributionMarkdown}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-slate-600" />
                  <span>ดาวน์โหลด Markdown (.md)</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadAttributionCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer"
                >
                  <Table2 className="w-3.5 h-3.5 text-emerald-700" />
                  <span>ดาวน์โหลดตาราง CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleUploadDriveClick({ mode: 'attribution-gdoc' })}
                  disabled={uploadingDrive}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-900 disabled:opacity-50 text-xs font-bold cursor-pointer"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  <span>บันทึกเป็น Google Docs เข้า Drive</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={extraMediaFileInputRef}
                  type="file"
                  multiple
                  accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.ppt,.pptx,.xlsx,.csv,.txt,.zip"
                  onChange={(e) => {
                    handleAddExtraMediaFiles(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => extraMediaFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-xs font-semibold cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>แนบไฟล์สื่อเพิ่มเติม (เตรียมอัปโหลด Drive)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddMediaForm((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มรายการแหล่งที่มาเอง</span>
                </button>
              </div>
            </div>

            {/* Inline Form to Add Manual Media Attribution Entry */}
            {showAddMediaForm && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-emerald-950">
                  เพิ่มแหล่งที่มาของสื่อประกอบเพิ่มเติม (ภาพ / วิดีโอ / เอกสารอ้างอิง)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    value={newMediaTitle}
                    onChange={(e) => setNewMediaTitle(e.target.value)}
                    placeholder="ชื่อสื่อ / คำบรรยาย (จำเป็น)"
                    className="sm:col-span-4 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                  />
                  <select
                    value={newMediaType}
                    onChange={(e) =>
                      setNewMediaType(
                        e.target.value as 'image' | 'video' | 'document' | 'audio' | 'other'
                      )
                    }
                    className="sm:col-span-2 border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white"
                  >
                    <option value="image">ภาพประกอบ</option>
                    <option value="video">วิดีโอ</option>
                    <option value="document">เอกสาร/PDF</option>
                    <option value="audio">เสียง</option>
                    <option value="other">สื่ออื่น ๆ</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={newMediaSlideNum}
                    onChange={(e) => setNewMediaSlideNum(e.target.value)}
                    placeholder="สไลด์ที่ #"
                    className="sm:col-span-2 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                  />
                  <input
                    type="url"
                    value={newMediaUrl}
                    onChange={(e) => setNewMediaUrl(e.target.value)}
                    placeholder="ลิงก์ URL แหล่งที่มา..."
                    className="sm:col-span-4 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                  />
                  <input
                    type="text"
                    value={newMediaCredit}
                    onChange={(e) => setNewMediaCredit(e.target.value)}
                    placeholder="เครดิต / เจ้าของผลงาน / หน่วยงาน"
                    className="sm:col-span-5 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                  />
                  <input
                    type="text"
                    value={newMediaLicense}
                    onChange={(e) => setNewMediaLicense(e.target.value)}
                    placeholder="สิทธิ์การใช้งาน เช่น CC0 / CC BY 4.0 / เพื่อการศึกษา"
                    className="sm:col-span-5 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddManualMediaAsset}
                    disabled={!newMediaTitle.trim()}
                    className="sm:col-span-2 px-3 py-1.5 rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50 text-xs font-bold cursor-pointer"
                  >
                    บันทึกรายการ
                  </button>
                </div>
              </div>
            )}

            {/* Live Media Attribution Table */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-100 text-slate-700 sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2 border-b border-slate-200 font-bold w-10 text-center">#</th>
                      <th className="px-3 py-2 border-b border-slate-200 font-bold">สไลด์</th>
                      <th className="px-3 py-2 border-b border-slate-200 font-bold">ประเภทสื่อ</th>
                      <th className="px-3 py-2 border-b border-slate-200 font-bold">ชื่อสื่อ / แหล่งที่ได้มา</th>
                      <th className="px-3 py-2 border-b border-slate-200 font-bold">เครดิต &amp; สิทธิ์การใช้งาน</th>
                      <th className="px-3 py-2 border-b border-slate-200 font-bold">ลิงก์แหล่งที่มา / Drive</th>
                      <th className="px-3 py-2 border-b border-slate-200 font-bold w-12 text-center">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {mediaAttributionEntries.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                          ยังไม่มีรูปภาพหรือสื่อประกอบในชุดสไลด์นี้ — ลองสร้างภาพจาก AI ค้นภาพ CC0 หรืออัปโหลดรูปภาพในสไลด์ด้านบน แล้วตารางแหล่งที่มาจะอัปเดตให้อัตโนมัติครับ
                        </td>
                      </tr>
                    ) : (
                      mediaAttributionEntries.map((item) => {
                        const isExtra = item.id.startsWith('extra::');
                        const extraId = isExtra ? item.id.slice('extra::'.length) : '';
                        const isUrlRef = /^https?:\/\//i.test(item.sourceReference);
                        return (
                          <tr key={item.id} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2 text-center font-semibold text-slate-500 tabular-nums">
                              {item.index}
                            </td>
                            <td className="px-3 py-2">
                              <div className="font-bold text-slate-900">{item.slideLabel}</div>
                              <div className="text-[11px] text-slate-500 line-clamp-1 max-w-[160px]">
                                {item.slideTitle}
                              </div>
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  item.mediaKind === 'video'
                                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                                    : item.sourceTypeLabel.includes('AI')
                                      ? 'bg-violet-50 text-violet-800 border-violet-200'
                                      : item.mediaKind === 'background'
                                        ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                        : 'bg-sky-50 text-sky-800 border-sky-200'
                                }`}
                              >
                                {item.assetCategory}
                              </span>
                            </td>
                            <td className="px-3 py-2">
                              <div className="font-semibold text-slate-900 line-clamp-1 max-w-[200px]">
                                {item.titleOrCaption}
                              </div>
                              <div className="text-[11px] text-slate-500">{item.sourceTypeLabel}</div>
                            </td>
                            <td className="px-3 py-2">
                              <div className="text-slate-800 font-medium line-clamp-1 max-w-[180px]">
                                {item.creditOrAuthor}
                              </div>
                              <div className="text-[11px] text-emerald-700 line-clamp-1 max-w-[180px]">
                                {item.license}
                              </div>
                            </td>
                            <td className="px-3 py-2 space-y-1">
                              {isUrlRef ? (
                                <a
                                  href={item.sourceReference}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-blue-700 hover:underline max-w-[180px] truncate"
                                >
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                  <span className="truncate">{item.sourceReference}</span>
                                </a>
                              ) : (
                                <div className="text-[11px] text-slate-600 line-clamp-2 max-w-[190px]">
                                  {item.sourceReference}
                                </div>
                              )}
                              {item.driveWebViewLink && (
                                <div>
                                  <a
                                    href={item.driveWebViewLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-semibold hover:bg-emerald-100"
                                  >
                                    <Cloud className="w-2.5 h-2.5" />
                                    <span>เปิดไฟล์บน Drive</span>
                                  </a>
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {isExtra ? (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveExtraMediaAsset(extraId)}
                                  className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                  title="ลบรายการนี้"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <span className="text-[10px] text-slate-400">อัตโนมัติ</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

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
                อัปโหลดสไลด์ 16:9 เอกสารแหล่งที่มา และไฟล์สื่อทั้งหมดเข้า Google Drive (ขั้นตอนที่ 7)
              </h3>
              <p className="text-xs text-slate-500">
                บันทึกไฟล์ PowerPoint (.pptx) / Google Slides พร้อมเอกสารแหล่งที่มาสื่อ (Google Docs) และไฟล์ภาพ/วิดีโอ/สื่อแนบเข้าโฟลเดอร์รายวิชาอัตโนมัติ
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
                รูปแบบไฟล์สไลด์ที่จะบันทึกบน Google Drive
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

          {/* Primary Complete Bundle Upload + Multi-Week Batch + Individual Upload Actions */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {onBatchGenerateAndSaveToDrive && (
              <button
                type="button"
                onClick={openBatchGenerateModal}
                disabled={batchRunning || uploadingDrive || exportingPptx || isGenerating || !canGenerate}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50 text-xs font-bold cursor-pointer shadow-sm"
              >
                {batchRunning ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Layers className="w-4 h-4" />
                )}
                <span>
                  {batchRunning
                    ? `กำลังสร้างและบันทึกครบทุกสัปดาห์ (${batchPercent}%)...`
                    : 'สร้างสไลด์ครบทุกสัปดาห์ + บันทึกครบชุดเข้า Drive (Google Slides + โฟลเดอร์ Asset ภาพ + Google Sheet แหล่งที่มา)'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleUploadDriveClick({ mode: 'full-bundle' })}
              disabled={!data || uploadingDrive || exportingPptx || isGenerating || batchRunning}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50 text-xs font-bold cursor-pointer shadow-sm"
            >
              {uploadingDrive ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4" />
              )}
              <span>
                {uploadingDrive
                  ? `กำลังอัปโหลด (${driveUploadPercent}%)...`
                  : 'บันทึกครบชุดเข้า Drive (Google Slides + โฟลเดอร์ Asset ภาพ + Google Sheet แหล่งที่มา)'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleUploadDriveClick({ mode: driveUploadMode })}
              disabled={!data || uploadingDrive || exportingPptx || isGenerating}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 text-xs font-bold cursor-pointer shadow-xs"
            >
              <CloudUpload className="w-4 h-4" />
              <span>
                {driveUploadMode === 'gslides'
                  ? 'อัปโหลดเฉพาะ Google Slides'
                  : 'อัปโหลดเฉพาะสไลด์ .pptx'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleUploadDriveClick({ mode: 'asset-folder' })}
              disabled={!data || uploadingDrive || isGenerating}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 disabled:opacity-50 text-xs font-bold text-sky-900 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>รวมภาพทุกหน้าเข้าโฟลเดอร์ Asset (Drive)</span>
            </button>

            <button
              type="button"
              onClick={() => void handleUploadDriveClick({ mode: 'attribution-gsheet' })}
              disabled={!data || uploadingDrive || isGenerating}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-xs font-bold text-emerald-900 cursor-pointer"
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>บันทึกแหล่งที่มาภาพเป็น Google Sheet</span>
            </button>

            <button
              type="button"
              onClick={() => void handleUploadDriveClick({ mode: 'attribution-gdoc' })}
              disabled={!data || uploadingDrive || isGenerating}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>เอกสารแหล่งที่มา (Google Docs)</span>
            </button>

            <input
              ref={multiDriveFilesInputRef}
              type="file"
              multiple
              accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.ppt,.pptx,.xlsx,.csv,.txt,.md,.zip"
              onChange={(e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                e.target.value = '';
                if (files.length > 0) {
                  void handleUploadDriveClick({ mode: 'media-files', localFiles: files });
                }
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => multiDriveFilesInputRef.current?.click()}
              disabled={uploadingDrive}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 text-xs font-semibold text-indigo-900 cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>อัปโหลดไฟล์สื่อ/เอกสารเข้า Drive (หลายไฟล์)</span>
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
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-blue-700" />
              <span>อัปโหลด .pptx จากเครื่อง</span>
            </button>

            {!data && (
              <span className="text-xs text-slate-500">
                สร้างสไลด์ 16:9 ก่อน หรือเลือกอัปโหลดไฟล์สื่อ / .pptx จากเครื่องเข้าโฟลเดอร์รายวิชาได้ทันที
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
                ไฟล์ขั้นตอนที่ 7 สัปดาห์ที่ {weekNumber} ที่อัปโหลดเข้า Google Drive แล้ว ({stage6DriveRecords.length} ไฟล์)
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
                        <span
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 ${
                            rec.fileFormat === 'gdoc'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : rec.fileFormat === 'media'
                                ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                : 'bg-blue-50 text-blue-800 border-blue-200'
                          }`}
                        >
                          {rec.fileFormat === 'gslides'
                            ? 'Google Slides'
                            : rec.fileFormat === 'gdoc'
                              ? 'Google Docs'
                              : rec.fileFormat === 'media'
                                ? 'ไฟล์สื่อ'
                                : rec.fileFormat === 'csv'
                                  ? 'CSV'
                                  : 'PPTX'}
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

      {/* Batch Multi-Week Slide Generation & Full Google Drive Bundle Confirmation Modal */}
      {batchModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 bg-teal-50/70 border-b border-teal-200 flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-800">
                  <Layers className="w-4 h-4" />
                  <span>ขั้นตอนที่ 6 · สร้างสไลด์ครบทุกสัปดาห์ + บันทึกครบชุดเข้า Google Drive</span>
                </div>
                <h4 className="text-base font-bold text-slate-900">
                  กำหนดสัปดาห์และยืนยันการบันทึกครบชุดเข้า Google Drive
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* 1. Week Selection */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    1. เลือกสัปดาห์ที่ต้องการสร้างและบันทึก ({batchSelectedWeeks.length}/{availableWeeks.length} สัปดาห์)
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBatchSelectedWeeks(availableWeeks.map((w) => w.weekNumber))}
                      className="px-2 py-1 rounded-md border border-teal-300 bg-teal-50 text-teal-900 hover:bg-teal-100 font-semibold text-[11px] cursor-pointer"
                    >
                      เลือกทั้งหมด (1–{availableWeeks.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const missing = availableWeeks
                          .map((w) => w.weekNumber)
                          .filter((wk) => !generatedWeekSet.has(wk));
                        setBatchSelectedWeeks(missing);
                      }}
                      className="px-2 py-1 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 font-semibold text-[11px] cursor-pointer"
                    >
                      เฉพาะที่ยังไม่สร้าง
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const unsaved = availableWeeks
                          .map((w) => w.weekNumber)
                          .filter((wk) => !savedDriveWeekSet.has(wk));
                        setBatchSelectedWeeks(unsaved);
                      }}
                      className="px-2 py-1 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 font-semibold text-[11px] cursor-pointer"
                    >
                      เฉพาะที่ยังไม่บันทึก Drive
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setBatchSelectedWeeks(
                          availableWeeks.filter((w) => w.weekNumber <= 7).map((w) => w.weekNumber)
                        )
                      }
                      className="px-2 py-1 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 font-semibold text-[11px] cursor-pointer"
                    >
                      1–7
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setBatchSelectedWeeks(
                          availableWeeks.filter((w) => w.weekNumber >= 8).map((w) => w.weekNumber)
                        )
                      }
                      className="px-2 py-1 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 font-semibold text-[11px] cursor-pointer"
                    >
                      8–15
                    </button>
                    <button
                      type="button"
                      onClick={() => setBatchSelectedWeeks([])}
                      className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 font-semibold text-[11px] cursor-pointer"
                    >
                      ล้าง
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-52 overflow-y-auto p-2 bg-slate-50 border border-slate-200 rounded-xl">
                  {availableWeeks.map((wkOpt) => {
                    const checked = batchSelectedWeeks.includes(wkOpt.weekNumber);
                    const hasSlides = generatedWeekSet.has(wkOpt.weekNumber);
                    const hasDrive = savedDriveWeekSet.has(wkOpt.weekNumber);
                    return (
                      <button
                        key={`batch-select-${wkOpt.weekNumber}`}
                        type="button"
                        onClick={() => toggleBatchWeek(wkOpt.weekNumber)}
                        className={`text-left p-2 rounded-lg border transition-colors cursor-pointer flex items-start gap-2 ${
                          checked
                            ? 'bg-teal-50 border-teal-400 text-slate-900'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                            checked
                              ? 'bg-teal-600 border-teal-600 text-white'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-[11px] flex items-center justify-between gap-1">
                            <span>สัปดาห์ที่ {wkOpt.weekNumber}</span>
                            {hasDrive ? (
                              <span className="text-[10px] font-semibold text-emerald-700">
                                Drive แล้ว
                              </span>
                            ) : hasSlides ? (
                              <span className="text-[10px] font-semibold text-sky-700">
                                มีสไลด์แล้ว
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {wkOpt.mainTopic}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. User-Configured Slide Design Summary & Options */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                <div className="font-bold text-slate-900">
                  2. การตั้งค่าสไลด์ที่จะใช้กับทุกสัปดาห์ที่เลือก (ตามที่คุณกำหนดไว้)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-700">
                  <div>
                    <span className="text-slate-500">จำนวนหน้า/สัปดาห์: </span>
                    <strong className="text-slate-900">
                      {activeTemplateId === 'google-sites-blueprint'
                        ? `${activeBlueprintTotalSlides} หน้า (เนื้อหา ${activeContentSlideCount} หน้า + สรุป ${activeSummarySlideCount} หน้า + ปก/ท้ายบท)`
                        : `${designConfig.targetSlideCount} หน้า`}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">โทนสี/ฟอนต์: </span>
                    <strong className="text-slate-900">
                      {designConfig.theme.presetId === 'custom'
                        ? 'โทนสีกำหนดเอง'
                        : SLIDE_THEME_PRESETS[designConfig.theme.presetId]?.name ||
                          designConfig.theme.presetId}{' '}
                      · {designConfig.theme.fontFamily}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">กลุ่มเป้าหมาย: </span>
                    <strong className="text-slate-900">{designConfig.audience}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">ตรวจปรับข้อความ: </span>
                    <strong className="text-emerald-800">
                      ตรวจและปรับภาษาให้เหมาะกับกลุ่มเป้าหมายอัตโนมัติ
                    </strong>
                  </div>
                </div>

                {/* Reuse vs Regenerate Existing Weeks */}
                <label className="flex items-start gap-2 pt-1.5 border-t border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={batchSkipExisting}
                    onChange={(e) => setBatchSkipExisting(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span className="text-[11px] text-slate-700">
                    <strong className="text-slate-900">
                      ใช้สไลด์เดิมสำหรับสัปดาห์ที่สร้างไว้แล้ว
                    </strong>{' '}
                    (ข้ามการสร้างใหม่ด้วย AI แล้วบันทึกครบชุดเข้า Drive ทันที — หากไม่ติ๊ก ระบบจะสร้างสไลด์ใหม่ทุกสัปดาห์ที่เลือกตามการตั้งค่าปัจจุบัน)
                  </span>
                </label>

                {/* Slide Format on Drive */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200">
                  <span className="text-[11px] font-semibold text-slate-700">
                    รูปแบบไฟล์สไลด์บน Google Drive:
                  </span>
                  <div className="inline-flex border border-slate-300 rounded-lg overflow-hidden text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setBatchSlideFormat('gslides')}
                      className={`px-3 py-1.5 cursor-pointer ${
                        batchSlideFormat === 'gslides'
                          ? 'bg-teal-700 text-white'
                          : 'bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Google Slides (แนะนำ)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBatchSlideFormat('pptx')}
                      className={`px-3 py-1.5 cursor-pointer ${
                        batchSlideFormat === 'pptx'
                          ? 'bg-teal-700 text-white'
                          : 'bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      PowerPoint (.pptx)
                    </button>
                  </div>
                </div>
              </div>

              {/* 3. Explicit Google Drive Destination & Deliverables Confirmation */}
              <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl space-y-1.5 text-[11px] text-slate-700">
                <div className="font-bold text-blue-950 flex items-center gap-1.5">
                  <CloudUpload className="w-4 h-4 text-blue-700" />
                  <span>ยืนยันการบันทึกครบชุดเข้า Google Drive (แยกโฟลเดอร์รายสัปดาห์อัตโนมัติ)</span>
                </div>
                <div>
                  <span className="font-semibold text-slate-800">โฟลเดอร์ปลายทาง: </span>
                  <span className="font-mono text-slate-900">
                    {driveTargetFolderPath.replace(/week\d+$/i, '')}
                    {batchSelectedWeeks.length > 0
                      ? batchSelectedWeeks
                          .slice(0, 4)
                          .map((w) => `week${String(w).padStart(2, '0')}`)
                          .join(', ') + (batchSelectedWeeks.length > 4 ? ', ...' : '')
                      : 'week01, week02, ...'}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-800">ไฟล์ที่จะสร้างในแต่ละสัปดาห์ (3 รายการครบชุด): </span>
                  <span>
                    (1) {batchSlideFormat === 'gslides' ? 'Google Slides 16:9' : 'ไฟล์ .pptx 16:9'} + (2) โฟลเดอร์ Asset รวมภาพประกอบทุกหน้า + (3) Google Sheet ตารางแหล่งที่มาภาพและลิงก์ Asset
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-800">บัญชี Google ที่ใช้งาน: </span>
                  {driveAccount && driveHasToken ? (
                    <span className="font-mono text-emerald-800 font-semibold">
                      {driveAccount.email} (เชื่อมต่อแล้ว ใช้ได้ต่อเนื่องทุกสัปดาห์)
                    </span>
                  ) : (
                    <span className="text-blue-900">
                      ระบบจะเปิดหน้าต่าง Sign in with Google (@spu.ac.th) เพียงครั้งเดียวเมื่อกดยืนยัน
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={batchSelectedWeeks.length === 0}
                onClick={() => void handleConfirmBatchGenerateAndSave()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50 text-xs font-bold cursor-pointer shadow-sm"
              >
                <Layers className="w-4 h-4" />
                <span>
                  ยืนยันเริ่มสร้างสไลด์ {batchSelectedWeeks.length} สัปดาห์ + บันทึกครบชุดเข้า Drive
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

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
    </div>
  );
}
