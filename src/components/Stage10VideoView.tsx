import React, { useState, useEffect, useRef } from 'react';
import {
  Video,
  Sparkles,
  CheckCircle2,
  Plus,
  Trash2,
  Clock,
  Copy,
  Check,
  Award,
  Layers,
  BookOpen,
  Presentation,
  CalendarClock,
  ClipboardCheck,
  Puzzle,
  Download,
  FileText,
  FileSpreadsheet,
  Eye,
  Edit3,
  RefreshCw,
  Mic,
  Sliders,
  Camera,
  Maximize2,
  Upload,
  X,
  Image as ImageIcon,
  Cloud,
  CloudUpload,
  FolderOpen,
  ExternalLink,
  Settings,
  Loader2,
  AlertCircle,
  FileUp,
} from 'lucide-react';
import {
  Stage10VideoPackageData,
  VideoClip,
  StoryboardScene,
  WeeklyStageBundle,
  TqfExtractedData,
  Stage3MappingData,
  Stage6SlidesData,
  StageStatus,
  StageNumber,
  DriveSavedRecord,
  createBus22667W02C23HeyGenExpandedClip,
  createBus22667W02C25VersionBClip,
  buildAllSlidesVersionBClip,
  synthesizeStage10VersionBFromCourseData,
  isLegacyStage10Data,
  estimateThaiWordCount,
  formatSecondsToTimecode,
} from '../types/studio';
import {
  buildStage10Export,
  buildHeyGenExpandedExport,
  buildHeyGenCsvContent,
  downloadWordFile,
} from '../utils/exportUtils';
import JSZip from 'jszip';
import {
  captureSlideSceneToDataUrl,
  captureAllClipSlidesToDataUrls,
} from '../utils/slideCaptureUtils';
import type { GoogleAccountProfile } from '../utils/googleDriveDocs';

export type Stage10DriveUploadMode =
  | 'full-package'
  | 'heygen-bundle'
  | 'storyboard-gdoc'
  | 'heygen-gdoc'
  | 'heygen-full-txt'
  | 'script-gdoc'
  | 'heygen-script-txt'
  | 'heygen-csv'
  | 'local-files';

export interface Stage10DriveUploadRequest {
  mode: Stage10DriveUploadMode;
  effectiveData: Stage10VideoPackageData;
  activeClip?: VideoClip;
  heygenCsvContent?: string;
  customFilePrefix?: string;
  includeSlideCaptures?: boolean;
  saveAllClipsHeyGen?: boolean;
  localFiles?: File[];
  onProgress?: (percent: number, statusText: string) => void;
}

interface Stage10VideoViewProps {
  data: Stage10VideoPackageData | null;
  weekNumber: number;
  weekTopic: string;
  weekBundle: WeeklyStageBundle;
  tqfData?: TqfExtractedData | null;
  stage3Mapping?: Stage3MappingData | null;
  stage6Slides?: Stage6SlidesData | null;
  courseLabel?: string;
  stage10Status?: StageStatus;
  isGenerating: boolean;
  stageMessage?: string;
  error?: string | null;
  isManualEditing?: boolean;
  onGenerate: () => void;
  onChange: (updated: Stage10VideoPackageData) => void;
  onSelectWeek?: (week: number) => void;
  onJumpToStage: (stage: StageNumber) => void;
  onSaveDrive?: () => void;
  driveAccount?: GoogleAccountProfile | null;
  driveHasToken?: boolean;
  driveAuthLoading?: boolean;
  driveTargetFolderPath?: string;
  stage10DriveRecords?: DriveSavedRecord[];
  onDriveSignIn?: (forceConsent?: boolean) => Promise<void>;
  onOpenDriveSettings?: () => void;
  onUploadToDrive?: (req: Stage10DriveUploadRequest) => Promise<void>;
  onDeleteDriveRecord?: (record: DriveSavedRecord, deleteFromDrive: boolean) => Promise<void>;
}

const REFERENCE_PDF_PATH =
  '/assets/aistudio/BUS22667-W02-C25-Storyboard-Version-B_3e1f3ac4.pdf';
const HEYGEN_EXPANDED_PDF_PATH =
  '/assets/aistudio/BUS22667_W02_C23_________________________________________HeyGen__________8314fb89.pdf';

/**
 * Renders the 16:9 Slide Screen Capture ("ภาพแคปหน้าจอสไลด์ประกอบการผลิต")
 * matching Column 1 of BUS22667-W02-C25-Storyboard-Version-B.pdf
 */
const SlideDraftThumbnailCard: React.FC<{
  scene: StoryboardScene;
  courseCode: string;
  weekPad: string;
  clipCode: string;
  onZoom?: () => void;
  onRecapture?: () => void;
  onUploadCustomImage?: (dataUrl: string) => void;
}> = ({
  scene,
  courseCode,
  weekPad,
  clipCode,
  onZoom,
  onRecapture,
  onUploadCustomImage,
}) => {
  const numPad = String(scene.slideNumber || scene.sceneNumber || 1).padStart(2, '0');
  const lines = (scene.onScreenText || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const cardTitle = (scene.sceneTitle || lines[0] || `Scene ${numPad}`).slice(0, 28);
  const kind =
    scene.draftLayoutKind ||
    (['comparison', 'weights-table', 'calculation', 'flowchart', 'checklist'][
      (scene.sceneNumber - 1) % 5
    ] as StoryboardScene['draftLayoutKind']);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUploadCustomImage) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUploadCustomImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="mt-2 w-full rounded-lg border border-slate-300 bg-[#f8fafc] overflow-hidden shadow-xs group">
      {scene.slideCaptureDataUrl ? (
        <div className="relative bg-slate-900">
          <img
            src={scene.slideCaptureDataUrl}
            alt={`Captured Slide ${numPad}: ${scene.sceneTitle || ''}`}
            onClick={onZoom}
            className="w-full aspect-video object-cover block cursor-zoom-in transition-transform duration-200 group-hover:scale-[1.01]"
          />
          <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[9px] font-bold backdrop-blur-xs flex items-center gap-1">
            <Camera className="w-2.5 h-2.5 text-amber-300" />
            <span>Slide {numPad} (16:9)</span>
          </div>
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-900/50 to-transparent p-1.5 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-end gap-1">
            {onZoom && (
              <button
                type="button"
                onClick={onZoom}
                className="px-1.5 py-0.5 rounded bg-white/90 hover:bg-white text-slate-900 text-[9px] font-bold inline-flex items-center gap-0.5 cursor-pointer shadow-xs"
                title="ขยายดูภาพแคปหน้าจอสไลด์ 16:9"
              >
                <Maximize2 className="w-2.5 h-2.5" />
                ขยาย
              </button>
            )}
            {onRecapture && (
              <button
                type="button"
                onClick={onRecapture}
                className="px-1.5 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 text-[9px] font-bold inline-flex items-center gap-0.5 cursor-pointer shadow-xs"
                title="แคปหน้าจอสไลด์นี้ใหม่จากข้อมูลปัจจุบัน"
              >
                <Camera className="w-2.5 h-2.5" />
                แคปใหม่
              </button>
            )}
            {onUploadCustomImage && (
              <label
                className="px-1.5 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-[9px] font-bold inline-flex items-center gap-0.5 cursor-pointer shadow-xs"
                title="อัปโหลดภาพแคปหน้าจอสไลด์ของคุณเอง"
              >
                <Upload className="w-2.5 h-2.5" />
                แทรกภาพ
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Top Navy Header Bar */}
          <div className="bg-[#1e3a5f] text-white px-2 py-1 flex items-center justify-between gap-1">
            <span className="text-[9px] font-semibold truncate">{cardTitle}</span>
            <span className="text-[8px] font-bold bg-[#d97706] text-white px-1.5 py-0.5 rounded-xs shrink-0">
              {numPad}
            </span>
          </div>

          {/* Graphic Body */}
          <div className="p-2 bg-white min-h-[78px] flex flex-col justify-between gap-1.5">
        {kind === 'comparison' && (
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              <div className="rounded border border-blue-200 bg-blue-50/70 p-1.5">
                <div className="text-[8px] font-bold text-[#1e3a5f] truncate">
                  {lines[1]?.split(':')[0] || 'ทางเลือก 1'}
                </div>
                <div className="mt-1 h-1.5 w-4/5 rounded-xs bg-blue-300/80" />
                <div className="mt-0.5 h-1.5 w-3/5 rounded-xs bg-blue-200" />
              </div>
              <div className="rounded border border-amber-200 bg-amber-50/70 p-1.5">
                <div className="text-[8px] font-bold text-amber-900 truncate">
                  {lines[2]?.split(':')[0] || 'ทางเลือก 2'}
                </div>
                <div className="mt-1 h-1.5 w-4/5 rounded-xs bg-amber-300/80" />
                <div className="mt-0.5 h-1.5 w-3/5 rounded-xs bg-amber-200" />
              </div>
            </div>
            <div className="rounded bg-amber-100/80 border border-amber-300 px-1.5 py-0.5 text-[7.5px] font-semibold text-amber-950 truncate text-center">
              {lines[3] || 'เกณฑ์ตัดสิน: ความเสี่ยงและหลักฐาน'}
            </div>
          </div>
        )}

        {kind === 'weights-table' && (
          <div className="border border-slate-200 rounded overflow-hidden">
            <div className="grid grid-cols-4 bg-slate-200 text-[7px] font-bold text-slate-700 px-1 py-0.5">
              <span>เกณฑ์</span>
              <span className="text-center">น้ำหนัก</span>
              <span className="text-center">ทางเลือก 1</span>
              <span className="text-center">ทางเลือก 2</span>
            </div>
            {[0, 1, 2].map((r) => (
              <div
                key={r}
                className="grid grid-cols-4 border-t border-slate-100 text-[7px] text-slate-600 px-1 py-0.5 items-center"
              >
                <span className="truncate font-medium">
                  {lines[r + 1]?.split(' ')[0] || `เกณฑ์ ${r + 1}`}
                </span>
                <span className="text-center font-mono text-[#1e3a5f] font-bold">
                  {r === 0 ? '30%' : r === 1 ? '20%' : '50%'}
                </span>
                <span className="mx-auto h-1.5 w-5 rounded-xs bg-blue-200" />
                <span className="mx-auto h-1.5 w-5 rounded-xs bg-amber-200" />
              </div>
            ))}
          </div>
        )}

        {kind === 'calculation' && (
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              <div className="rounded border border-blue-200 bg-blue-50/60 p-1">
                <div className="text-[7.5px] font-bold text-[#1e3a5f]">ห้างหุ้นส่วนจำกัด</div>
                <div className="mt-1 flex items-center gap-1">
                  <div className="h-2 w-7 bg-[#1e3a5f] rounded-xs" />
                  <span className="text-[8px] font-bold text-[#1e3a5f]">2.80</span>
                </div>
              </div>
              <div className="rounded border border-amber-300 bg-amber-50/70 p-1">
                <div className="text-[7.5px] font-bold text-amber-900">บริษัทจำกัด</div>
                <div className="mt-1 flex items-center gap-1">
                  <div className="h-2 w-10 bg-[#d97706] rounded-xs" />
                  <span className="text-[8px] font-bold text-amber-900">3.90</span>
                </div>
              </div>
            </div>
            <div className="rounded bg-slate-100 px-1.5 py-0.5 text-[7.5px] text-slate-700 truncate">
              {lines[3] || 'ผลรวม = คะแนน × น้ำหนัก'}
            </div>
          </div>
        )}

        {kind === 'flowchart' && (
          <div className="space-y-1">
            <div className="grid grid-cols-3 gap-1 items-center">
              <div className="rounded border border-blue-200 bg-blue-50 p-1 text-[7px] font-semibold text-[#1e3a5f] text-center truncate">
                เงื่อนไขใหม่
              </div>
              <div className="rounded border border-amber-300 bg-amber-50 p-1 text-[7px] font-semibold text-amber-900 text-center truncate">
                ความเสี่ยงเปลี่ยน
              </div>
              <div className="rounded border border-emerald-300 bg-emerald-50 p-1 text-[7px] font-semibold text-emerald-900 text-center truncate">
                เทียบคะแนนใหม่
              </div>
            </div>
            <div className="rounded bg-amber-100/70 border border-amber-200 px-1.5 py-0.5 text-[7.5px] text-amber-950 text-center truncate">
              {lines[2] || 'ทดสอบการเปลี่ยนเงื่อนไข 1 ข้อ'}
            </div>
          </div>
        )}

        {(kind === 'checklist' || kind === 'slide-cards') && (
          <div className="space-y-1">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50/80 px-1.5 py-0.5"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-[#1e3a5f] text-white text-[6.5px] flex items-center justify-center font-bold shrink-0">
                  {i + 1}
                </span>
                <span className="text-[7.5px] text-slate-700 truncate">
                  {lines[i + 1] || lines[i] || `รายการตรวจสอบที่ ${i + 1}`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Footer Bar */}
          <div className="bg-slate-100 border-t border-slate-200 px-2 py-0.5 flex items-center justify-between text-[7px] text-slate-500">
            <span>
              {courseCode} / W{weekPad} {clipCode} / ภาพร่างประกอบการผลิต
            </span>
            <span className="font-mono font-semibold text-slate-600">{numPad}</span>
          </div>
        </>
      )}

      {/* Action Bar Below Captured Slide */}
      <div className="bg-slate-100 border-t border-slate-200 px-2 py-1 flex items-center justify-between gap-1 text-[9.5px]">
        <button
          type="button"
          onClick={onZoom}
          className="text-[#1e3a5f] hover:underline font-bold inline-flex items-center gap-1 cursor-pointer"
        >
          <Maximize2 className="w-2.5 h-2.5" />
          ดูภาพแคปสไลด์
        </button>
        <div className="flex items-center gap-1.5">
          {onRecapture && (
            <button
              type="button"
              onClick={onRecapture}
              className="text-slate-600 hover:text-[#1e3a5f] font-semibold inline-flex items-center gap-0.5 cursor-pointer"
              title="แคปหน้าจอสไลด์นี้ใหม่"
            >
              <Camera className="w-2.5 h-2.5" />
              แคปใหม่
            </button>
          )}
          {onUploadCustomImage && (
            <label className="text-blue-700 hover:underline font-semibold inline-flex items-center gap-0.5 cursor-pointer">
              <Upload className="w-2.5 h-2.5" />
              เปลี่ยนภาพ
              <input
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          )}
        </div>
      </div>
    </div>
  );
};

export const Stage10VideoView: React.FC<Stage10VideoViewProps> = ({
  data,
  weekNumber,
  weekTopic,
  weekBundle,
  tqfData,
  stage3Mapping,
  stage6Slides,
  courseLabel = 'BUS22667 กฎหมายธุรกิจและภาษีอากร',
  isGenerating,
  onGenerate,
  onChange,
  onSelectWeek,
  onJumpToStage,
  onSaveDrive,
  driveAccount = null,
  driveHasToken = false,
  driveAuthLoading = false,
  driveTargetFolderPath = '08-Storyboard',
  stage10DriveRecords = [],
  onDriveSignIn,
  onOpenDriveSettings,
  onUploadToDrive,
  onDeleteDriveRecord,
}) => {
  const [activeClipIdx, setActiveClipIdx] = useState(0);
  const [viewMode, setViewMode] = useState<'document' | 'edit'>('document');
  const [showPdfCompare, setShowPdfCompare] = useState(false);
  const [showHeyGenPdfCompare, setShowHeyGenPdfCompare] = useState(false);
  const [includePauseTagsInHeyGen, setIncludePauseTagsInHeyGen] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isCapturingSlides, setIsCapturingSlides] = useState(false);
  const [showInlineCaptureInCol4, setShowInlineCaptureInCol4] = useState(true);
  const [zoomedSceneIdx, setZoomedSceneIdx] = useState<number | null>(null);

  // Stage 10 Dedicated Google Drive Upload State
  const driveSectionRef = useRef<HTMLDivElement | null>(null);
  const localDriveFilesInputRef = useRef<HTMLInputElement | null>(null);
  const [driveCustomPrefix, setDriveCustomPrefix] = useState('');
  const [includeSlideCapturesInDrive, setIncludeSlideCapturesInDrive] = useState(true);
  const [saveAllClipsHeyGenInDrive, setSaveAllClipsHeyGenInDrive] = useState(true);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [driveUploadPercent, setDriveUploadPercent] = useState(0);
  const [driveUploadStatus, setDriveUploadStatus] = useState('');
  const [driveUploadSuccessMsg, setDriveUploadSuccessMsg] = useState<string | null>(null);
  const [driveUploadError, setDriveUploadError] = useState<string | null>(null);
  const [pendingDeleteRecord, setPendingDeleteRecord] = useState<DriveSavedRecord | null>(null);
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null);

  // Auto-populate or upgrade legacy Stage 10 data to Storyboard Version B & HeyGen Expanded across ALL slides
  const activeStage6Slides = stage6Slides || weekBundle.stage6Slides;
  useEffect(() => {
    if (!data || isLegacyStage10Data(data, activeStage6Slides)) {
      const synthesized = synthesizeStage10VersionBFromCourseData({
        weekNumber,
        weekTopic,
        tqf: tqfData,
        stage3: stage3Mapping,
        stage6Slides: activeStage6Slides,
        existing: data,
      });
      onChange(synthesized);
    }
  }, [weekNumber, data, activeStage6Slides?.slides?.length]);

  const effectiveData: Stage10VideoPackageData =
    data && !isLegacyStage10Data(data, activeStage6Slides)
      ? data
      : synthesizeStage10VersionBFromCourseData({
          weekNumber,
          weekTopic,
          tqf: tqfData,
          stage3: stage3Mapping,
          stage6Slides: activeStage6Slides,
          existing: data,
        });

  const safeClipIdx = Math.min(activeClipIdx, Math.max(0, effectiveData.clips.length - 1));
  const activeClip: VideoClip | undefined = effectiveData.clips[safeClipIdx];

  const activeWeekNum = weekNumber || effectiveData.weekNumber || 1;
  const weekPad = String(activeWeekNum).padStart(2, '0');
  const labelCourseToken = (courseLabel || '').trim().split(/\s+/)[0] || '';
  const courseCode =
    tqfData?.generalInfo?.courseCode?.trim() ||
    (labelCourseToken && labelCourseToken !== 'COURSE' ? labelCourseToken : '') ||
    effectiveData.courseCode?.trim() ||
    labelCourseToken ||
    'COURSE';
  const safeCourseCode = courseCode.replace(/[^a-zA-Z0-9ก-๙_-]/g, '_');
  const standardBaseName = `${safeCourseCode}_week${weekPad}`;

  // Automatically capture 16:9 slide screenshots for any scene in the active clip that lacks slideCaptureDataUrl
  useEffect(() => {
    if (!activeClip) return;
    const missingCapture = activeClip.storyboard.some((sc) => !sc.slideCaptureDataUrl);
    if (!missingCapture || isCapturingSlides) return;

    let cancelled = false;
    setIsCapturingSlides(true);
    void captureAllClipSlidesToDataUrls({
      scenes: activeClip.storyboard,
      stage6Slides: stage6Slides || weekBundle.stage6Slides,
      courseCode,
      weekPad,
      clipCode: activeClip.clipCode || 'C25',
      forceRecapture: false,
    })
      .then((capturedScenes) => {
        if (cancelled) return;
        const nextClips = [...effectiveData.clips];
        if (nextClips[safeClipIdx]) {
          nextClips[safeClipIdx] = {
            ...nextClips[safeClipIdx],
            storyboard: capturedScenes,
          };
          onChange({
            ...effectiveData,
            clips: nextClips,
          });
        }
      })
      .finally(() => {
        if (!cancelled) setIsCapturingSlides(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    safeClipIdx,
    activeClip?.id,
    activeClip?.storyboard.length,
    weekNumber,
    stage6Slides?.slides?.length,
  ]);

  const handleCaptureAllSlides = async (forceRecapture = true) => {
    if (!activeClip) return;
    setIsCapturingSlides(true);
    try {
      const capturedScenes = await captureAllClipSlidesToDataUrls({
        scenes: activeClip.storyboard,
        stage6Slides: stage6Slides || weekBundle.stage6Slides,
        courseCode,
        weekPad,
        clipCode: activeClip.clipCode || 'C25',
        forceRecapture,
      });
      updateClip(safeClipIdx, { storyboard: capturedScenes }, false);
    } finally {
      setIsCapturingSlides(false);
    }
  };

  const handleRecaptureSingleSlide = async (clipIdx: number, sceneIdx: number) => {
    const clip = effectiveData.clips[clipIdx];
    const scene = clip?.storyboard[sceneIdx];
    if (!clip || !scene) return;

    const slidesDeck = (stage6Slides || weekBundle.stage6Slides)?.slides || [];
    const slideNum = scene.slideNumber || scene.sceneNumber || sceneIdx + 1;
    const matchedSlide =
      slidesDeck.find((s) => s.slideNumber === slideNum) || slidesDeck[sceneIdx] || null;

    const dataUrl = await captureSlideSceneToDataUrl({
      scene,
      matchedSlide,
      courseCode,
      weekPad,
      clipCode: clip.clipCode || 'C25',
    });
    if (dataUrl) {
      updateScene(clipIdx, sceneIdx, { slideCaptureDataUrl: dataUrl }, false);
    }
  };

  const triggerCopyFeedback = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const downloadTextFile = (content: string, filename: string, mimeType = 'text/plain;charset=utf-8') => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Recalculate clip wordCount, totalPauseSeconds, plannedTimeDisplay, and scene timecodes
  const recalculateClipTiming = (clip: VideoClip): VideoClip => {
    const wpm = clip.wordsPerMinute || 120;
    const setCode = clip.setCode || `B${24 + (clip.clipNumber || 1)}`;
    const totalScenes = clip.storyboard.length;
    const sceneRangeLabel = `Scene 01–${String(Math.max(1, totalScenes)).padStart(2, '0')}`;

    let totalWords = 0;
    let totalPause = 0;
    let elapsedSec = 5; // 5s opening title bumper

    const updatedScenes = clip.storyboard.map((sc, idx) => {
      const words = Math.max(20, estimateThaiWordCount(sc.narrationExcerpt || ''));
      totalWords += words;
      const pauseSec = typeof sc.pauseSeconds === 'number' ? sc.pauseSeconds : 1.0;
      totalPause += pauseSec;

      const speakSec = Math.round((words / wpm) * 60 * 2) / 2;
      const startSec = idx === 0 ? 0 : elapsedSec;
      const endSec =
        idx === 0
          ? speakSec + pauseSec + 5
          : idx === totalScenes - 1
            ? elapsedSec + speakSec + pauseSec + 5
            : elapsedSec + speakSec + pauseSec;
      elapsedSec = endSec;

      return {
        ...sc,
        sceneNumber: idx + 1,
        slideNumber: sc.slideNumber || idx + 1,
        sceneRangeLabel,
        timecode: `${formatSecondsToTimecode(startSec)}–${formatSecondsToTimecode(endSec)}`,
      };
    });

    const plannedTimeDisplay = formatSecondsToTimecode(elapsedSec);
    const setCodeAndTotalTime = `ชุด ${setCode} รวม ${plannedTimeDisplay}`;

    const finalScenes = updatedScenes.map((sc) => ({
      ...sc,
      setCodeAndTotalTime,
    }));

    return {
      ...clip,
      plannedTimeDisplay,
      targetDurationMinutes: Math.max(1, Math.round(elapsedSec / 60)),
      wordCount: totalWords,
      wordsPerMinute: wpm,
      totalPauseSeconds: Number(totalPause.toFixed(1)),
      titleBumperSeconds: 10,
      narrationScript: finalScenes.map((s) => s.narrationExcerpt).join('\n\n'),
      storyboard: finalScenes,
    };
  };

  const updateClip = (index: number, patch: Partial<VideoClip>, autoRecalc = false) => {
    const nextClips = [...effectiveData.clips];
    const merged = { ...nextClips[index], ...patch };
    nextClips[index] = autoRecalc ? recalculateClipTiming(merged) : merged;
    onChange({
      ...effectiveData,
      clips: nextClips,
      totalDurationMinutes: nextClips.reduce((acc, c) => acc + (c.targetDurationMinutes || 5), 0),
    });
  };

  const updateScene = (
    clipIdx: number,
    sceneIdx: number,
    patch: Partial<StoryboardScene>,
    autoRecalc = false
  ) => {
    const clip = effectiveData.clips[clipIdx];
    const nextStoryboard = [...clip.storyboard];
    nextStoryboard[sceneIdx] = { ...nextStoryboard[sceneIdx], ...patch };
    updateClip(
      clipIdx,
      {
        storyboard: nextStoryboard,
        narrationScript: nextStoryboard.map((s) => s.narrationExcerpt).join('\n\n'),
      },
      autoRecalc
    );
  };

  const addSlideScene = (clipIdx: number) => {
    const clip = effectiveData.clips[clipIdx];
    const nextNum = clip.storyboard.length + 1;
    const scPad = String(nextNum).padStart(2, '0');
    const clipCode = clip.clipCode || 'C25';
    const newScene: StoryboardScene = {
      id: `w${weekPad}-${clipCode.toLowerCase()}-s${scPad}-${Date.now()}`,
      sceneNumber: nextNum,
      slideNumber: nextNum,
      sceneCode: `W${weekPad}-${clipCode}-S${scPad}`,
      timecode: '04:31–05:15',
      shotType: 'Slide',
      mediaTypeLabel: 'การ์ดตรวจสอบ',
      setCodeAndTotalTime: `ชุด ${clip.setCode || 'B25'} รวม ${clip.plannedTimeDisplay || '05:15'}`,
      sceneRangeLabel: `Scene 01–${scPad}`,
      pauseSeconds: 1.0,
      sceneTitle: `สไลด์ที่ ${nextNum}: สรุปประเด็นและข้อสังเกตเพิ่มเติม`,
      coreEssence: 'เชื่อมโยงเกณฑ์การตัดสินใจกับหลักฐานที่ตรวจสอบย้อนกลับได้',
      sloCode: clip.alignedSlo || `SLO ${weekPad}.3`,
      narrationExcerpt:
        'ในสไลด์นี้ เราจะมาสรุปข้อเท็จจริงที่ยืนยันได้จากเอกสารเทียบกับข้อสันนิษฐานที่ต้องสอบถามเพิ่มเติม เพื่อให้การตัดสินใจทางธุรกิจโปร่งใสและลดความเสี่ยงทางกฎหมายค่ะ',
      onScreenText: `สไลด์ที่ ${nextNum}: สรุปประเด็นสำคัญ\nรายการ 1: ข้อเท็จจริงที่ยืนยันแล้ว\nรายการ 2: ข้อสันนิษฐานที่ต้องถามเพิ่ม\nรายการ 3: ผู้รับความเสี่ยงตามกฎหมาย`,
      visualDescription: `แสดงสไลด์แผ่นที่ ${nextNum} แบบการ์ดตรวจสอบสรุปประเด็นสำคัญ`,
      checkpointNote: 'ระบุแหล่งอ้างอิงและผู้รับความเสี่ยงชัดเจน',
      checkpointBadge: `[สไลด์ที่ ${nextNum}]`,
      voiceDirection:
        'Speak with a clear, confident tone at 120 WPM. Pause slightly after each checklist item.',
      pauseCueNote: 'เว้น 1.0 วินาที หลัง “ลดความเสี่ยงทางกฎหมายค่ะ”',
      reviewerNote: '',
      draftLayoutKind: 'checklist',
    };
    updateClip(clipIdx, { storyboard: [...clip.storyboard, newScene] }, true);
  };

  const removeScene = (clipIdx: number, sceneIdx: number) => {
    const clip = effectiveData.clips[clipIdx];
    if (clip.storyboard.length <= 1) return;
    const nextStoryboard = clip.storyboard.filter((_, i) => i !== sceneIdx);
    updateClip(clipIdx, { storyboard: nextStoryboard }, true);
  };

  // Load exact BUS22667 W02 C23 HeyGen ฉบับขยาย from reference PDF (expanded across ALL slides)
  const handleLoadExactW02C23HeyGenTemplate = () => {
    const slidesSource = stage6Slides || weekBundle.stage6Slides;
    const exactHeyGenClip = createBus22667W02C23HeyGenExpandedClip(slidesSource);
    const existingWithoutC23 = effectiveData.clips.filter(
      (c) => c.id !== exactHeyGenClip.id && c.clipCode !== 'C23'
    );
    const nextClips = [exactHeyGenClip, ...existingWithoutC23].map((c, i) => ({
      ...c,
      clipNumber: i + 1,
    }));
    onChange({
      ...effectiveData,
      courseCode,
      weekNumber: activeWeekNum,
      clips: nextClips,
    });
    setActiveClipIdx(0);
  };

  // Load exact BUS22667 W02 C25 Storyboard Version B from reference PDF (expanded across ALL slides)
  const handleLoadExactW02C25Template = () => {
    const slidesSource = stage6Slides || weekBundle.stage6Slides;
    const exactClip = createBus22667W02C25VersionBClip(slidesSource);
    const existingWithoutExact = effectiveData.clips.filter(
      (c) => c.id !== exactClip.id && c.clipCode !== 'C25'
    );
    const nextClips = [exactClip, ...existingWithoutExact].map((c, i) => ({
      ...c,
      clipNumber: i + 1,
    }));
    onChange({
      ...effectiveData,
      courseCode,
      weekNumber: activeWeekNum,
      clips: nextClips,
    });
    setActiveClipIdx(0);
  };

  // Build Storyboard Version B & HeyGen ฉบับขยาย for EVERY slide in Stage 6 (or full 24-slide week deck)
  const handleBuildStoryboardForAllSlides = () => {
    const slidesSource = stage6Slides || weekBundle.stage6Slides;
    const curWeek = effectiveData.weekNumber || weekNumber;
    const allSlidesClip = buildAllSlidesVersionBClip({
      weekNumber: curWeek,
      weekTopic,
      stage6Slides: slidesSource,
      stage3: stage3Mapping,
      clipNumber: 1,
      clipCode: curWeek === 2 ? 'C23' : `C${21 + curWeek}`,
      setCode: curWeek === 2 ? 'B23' : `B${21 + curWeek}`,
      preserveExactW02C23FirstFive: curWeek === 2,
    });

    const exactW02C25 = createBus22667W02C25VersionBClip(slidesSource);
    const nextClips = [
      allSlidesClip,
      {
        ...exactW02C25,
        clipNumber: 2,
      },
    ];

    onChange({
      ...effectiveData,
      clips: nextClips,
      totalDurationMinutes: nextClips.reduce((acc, c) => acc + (c.targetDurationMinutes || 5), 0),
    });
    setActiveClipIdx(0);
  };

  /* ============================================================
     HEYGEN EXPANDED SCRIPT BUILDERS & DOWNLOADERS
     ============================================================ */
  const handleDownloadHeyGenExpandedWord = (clip: VideoClip) => {
    const exported = buildHeyGenExpandedExport({
      clip,
      courseCode,
      weekNumber: activeWeekNum,
    });
    const clipCode = clip.clipCode || 'C23';
    downloadWordFile(
      exported.html,
      `${standardBaseName}_${clipCode}_HeyGen_ฉบับขยาย.doc`
    );
  };

  const handleDownloadHeyGenExpandedPlainText = (clip: VideoClip) => {
    const exported = buildHeyGenExpandedExport({
      clip,
      courseCode,
      weekNumber: activeWeekNum,
    });
    const clipCode = clip.clipCode || 'C23';
    downloadTextFile(
      exported.plainText,
      `${standardBaseName}_${clipCode}_HeyGen_ฉบับขยาย.txt`
    );
  };

  const handleDownloadHeyGenScriptOnly = (clip: VideoClip) => {
    const exported = buildHeyGenExpandedExport({
      clip,
      courseCode,
      weekNumber: activeWeekNum,
    });
    const clipCode = clip.clipCode || 'C23';
    downloadTextFile(
      exported.scriptOnlyText,
      `${standardBaseName}_${clipCode}_บทพูด_Script.txt`
    );
  };

  const handleDownloadWordVersionB = () => {
    const payload = buildStage10Export(
      { ...effectiveData, courseCode, weekNumber: activeWeekNum },
      courseLabel
    );
    downloadWordFile(
      payload.html,
      `${standardBaseName}_Storyboard.doc`
    );
  };

  const handleDownloadAllStage10BundleZip = async () => {
    const zip = new JSZip();
    const weekFolderName = `week${weekPad}`;
    const folder = zip.folder(weekFolderName) || zip;

    const storyboardPayload = buildStage10Export(
      { ...effectiveData, courseCode, weekNumber: activeWeekNum },
      courseLabel
    );
    folder.file(`${standardBaseName}_Storyboard.doc`, `\uFEFF${storyboardPayload.html}`);

    const clips = effectiveData.clips || [];
    clips.forEach((c, idx) => {
      const cCode = c.clipCode || `C${23 + idx}`;
      const clipPrefix = clips.length > 1 ? `${standardBaseName}_${cCode}` : standardBaseName;
      const exported = buildHeyGenExpandedExport({
        clip: c,
        courseCode,
        weekNumber: activeWeekNum,
      });
      const csvText = buildHeyGenCsvContent(c);

      folder.file(`${clipPrefix}_HeyGen_ฉบับขยาย.doc`, `\uFEFF${exported.html}`);
      folder.file(`${clipPrefix}_HeyGen_ฉบับขยาย.txt`, `\uFEFF${exported.plainText}`);
      folder.file(`${clipPrefix}_HeyGen.csv`, `\uFEFF${csvText}`);
      folder.file(`${clipPrefix}_บทพูด.doc`, `\uFEFF${exported.scriptHtml}`);
      folder.file(`${clipPrefix}_บทพูด_Script.txt`, `\uFEFF${exported.scriptOnlyText}`);
    });

    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${standardBaseName}_Storyboard_HeyGen_บทพูด.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleStage10DriveUpload = async (
    mode: Stage10DriveUploadMode,
    localFiles?: File[]
  ) => {
    if (!onUploadToDrive) {
      if (onSaveDrive) onSaveDrive();
      return;
    }
    setUploadingDrive(true);
    setDriveUploadPercent(5);
    setDriveUploadStatus('กำลังเตรียมข้อมูลและเชื่อมต่อ Google Drive...');
    setDriveUploadError(null);
    setDriveUploadSuccessMsg(null);
    try {
      await onUploadToDrive({
        mode,
        effectiveData,
        activeClip,
        heygenCsvContent: activeClip ? buildHeyGenCsvContent(activeClip) : undefined,
        customFilePrefix: driveCustomPrefix.trim() || undefined,
        includeSlideCaptures: includeSlideCapturesInDrive,
        saveAllClipsHeyGen: saveAllClipsHeyGenInDrive,
        localFiles,
        onProgress: (pct, statusText) => {
          setDriveUploadPercent(pct);
          setDriveUploadStatus(statusText);
        },
      });
      const clipSummaryLabel =
        saveAllClipsHeyGenInDrive && effectiveData.clips.length > 1
          ? `ครบทั้ง ${effectiveData.clips.length} คลิป`
          : `คลิป ${activeClip?.clipCode || 'C23'}`;
      const successLabels: Record<Stage10DriveUploadMode, string> = {
        'full-package':
          `บันทึกชุดงานขั้นตอนที่ 10 ครบทุกไฟล์ (Storyboard + HeyGen + บทพูด ${clipSummaryLabel}: Google Docs, ฉบับขยาย .txt, บทพูด Google Docs, เฉพาะบทพูด Script .txt, ตาราง .csv` +
          (includeSlideCapturesInDrive ? ' + ภาพแคปสไลด์ PNG' : '') +
          `) เข้าโฟลเดอร์ ${driveTargetFolderPath} เสร็จสมบูรณ์แล้ว`,
        'heygen-bundle':
          `บันทึกชุด HeyGen และบทพูดครบทุกไฟล์ (${clipSummaryLabel}: HeyGen Docs/TXT/CSV + บทพูด Docs/TXT) เข้าโฟลเดอร์ ${driveTargetFolderPath} เสร็จสมบูรณ์แล้ว`,
        'storyboard-gdoc':
          `บันทึกเอกสาร Storyboard Version B (พร้อมภาพแคปสไลด์) เข้าโฟลเดอร์ ${driveTargetFolderPath} สำเร็จแล้ว`,
        'heygen-gdoc':
          `บันทึกเอกสาร HeyGen ฉบับขยายครบทุกสไลด์เข้าโฟลเดอร์ ${driveTargetFolderPath} สำเร็จแล้ว`,
        'heygen-full-txt':
          `บันทึกไฟล์ HeyGen ฉบับขยาย (.txt) ครบทุกสไลด์เข้าโฟลเดอร์ ${driveTargetFolderPath} สำเร็จแล้ว`,
        'script-gdoc':
          `บันทึกเอกสารบทพูดบรรยาย (Google Docs) เข้าโฟลเดอร์ ${driveTargetFolderPath} สำเร็จแล้ว`,
        'heygen-script-txt':
          `บันทึกไฟล์เฉพาะบทพูดใต้ Script (.txt) เข้าโฟลเดอร์ ${driveTargetFolderPath} สำเร็จแล้ว`,
        'heygen-csv':
          `บันทึกไฟล์ตาราง HeyGen (.csv) เข้าโฟลเดอร์ ${driveTargetFolderPath} สำเร็จแล้ว`,
        'local-files':
          `อัปโหลดไฟล์สื่อ/วิดีโอจากเครื่องจำนวน ${localFiles?.length || 0} ไฟล์เข้าโฟลเดอร์ ${driveTargetFolderPath} สำเร็จแล้ว`,
      };
      setDriveUploadSuccessMsg(successLabels[mode]);
    } catch (err) {
      setDriveUploadError(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถบันทึกงานขั้นตอนที่ 10 เข้า Google Drive ได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setUploadingDrive(false);
    }
  };

  const handleConfirmDeleteDriveRecord = async (deleteFromDrive: boolean) => {
    if (!pendingDeleteRecord || !onDeleteDriveRecord) return;
    setDeletingRecordId(pendingDeleteRecord.id);
    setDriveUploadError(null);
    try {
      await onDeleteDriveRecord(pendingDeleteRecord, deleteFromDrive);
      setPendingDeleteRecord(null);
    } catch (err) {
      setDriveUploadError(
        err instanceof Error ? err.message : 'ไม่สามารถลบไฟล์บน Google Drive ได้'
      );
    } finally {
      setDeletingRecordId(null);
    }
  };

  const scrollToDrivePanel = () => {
    driveSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const slidesInStage6Count = (stage6Slides || weekBundle.stage6Slides)?.slides?.length || 0;
  const capturedSlidesCount = activeClip
    ? activeClip.storyboard.filter((s) => Boolean(s.slideCaptureDataUrl)).length
    : 0;

  // Weekly deliverable status cards for bottom dashboard
  const weeklyDeliverables = [
    {
      stage: 5 as const,
      displayStep: 5,
      title: 'เอกสารคำสอน (20+ หน้า)',
      icon: BookOpen,
      ready: !!weekBundle.stage5Textbook,
      meta: weekBundle.stage5Textbook
        ? `${weekBundle.stage5Textbook.sections?.length || 6} หัวข้อ · 20+ หน้า A4`
        : 'ยังไม่ได้สร้าง',
    },
    {
      stage: 7 as const,
      displayStep: 6,
      title: 'แผนการสอน 90 นาที',
      icon: CalendarClock,
      ready: !!weekBundle.stage7LessonPlan,
      meta: weekBundle.stage7LessonPlan
        ? `แผนการสอน 90 นาที · On-site & Online`
        : 'ยังไม่ได้สร้าง',
    },
    {
      stage: 6 as const,
      displayStep: 7,
      title: 'สไลด์ประกอบการสอน 16:9',
      icon: Presentation,
      ready: !!weekBundle.stage6Slides,
      meta: weekBundle.stage6Slides
        ? `${weekBundle.stage6Slides.slides.length} สไลด์ · พร้อมส่งออก .pptx`
        : 'ยังไม่ได้สร้าง',
    },
    {
      stage: 8 as const,
      displayStep: 8,
      title: 'ข้อสอบ Pre-test & Post-test',
      icon: ClipboardCheck,
      ready: !!weekBundle.stage8Assessment,
      meta: weekBundle.stage8Assessment
        ? `Pre ${weekBundle.stage8Assessment.preTest.length} ข้อ · Post ${weekBundle.stage8Assessment.postTest.length} ข้อ`
        : 'ยังไม่ได้สร้าง',
    },
    {
      stage: 9 as const,
      displayStep: 9,
      title: 'กิจกรรม & ใบงาน + รูบริก',
      icon: Puzzle,
      ready: !!weekBundle.stage9Activity,
      meta: weekBundle.stage9Activity
        ? `Formative & Summative · Rubric 4 ระดับ`
        : 'ยังไม่ได้สร้าง',
    },
    {
      stage: 10 as const,
      displayStep: 10,
      title: 'Storyboard Version B & บทพูด HeyGen',
      icon: Video,
      ready: true,
      meta: `${effectiveData.clips.length} ชุดคลิป · ${activeClip?.storyboard.length || 0} สไลด์/ฉาก`,
    },
  ];
  const readyCount = weeklyDeliverables.filter((d) => d.ready).length;

  return (
    <div className="space-y-6">
      {/* Week Selector & Version B Master Action Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-md bg-[#1e3a5f] text-white text-xs font-bold tracking-wide">
                STORYBOARD VERSION B
              </span>
              <span className="px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-xs font-semibold font-mono">
                รหัสชุดงาน: {standardBaseName}
              </span>
            </div>
            <h2 className="text-lg font-bold text-slate-900 mt-1.5">
              ตารางกำกับการผลิตวิดีโอการสอนครบทุกสไลด์ (5 คอลัมน์) & ชุดดาวน์โหลดบทพูดส่ง HeyGen
            </h2>
          </div>

          {/* 15-Week Quick Switcher */}
          {onSelectWeek && (
            <div className="flex items-center gap-1.5 bg-slate-100 p-1.5 rounded-xl border border-slate-200 overflow-x-auto max-w-full">
              <span className="text-[11px] font-semibold text-slate-500 px-2 shrink-0">
                เลือกสัปดาห์:
              </span>
              {Array.from({ length: 15 }, (_, i) => i + 1).map((w) => (
                <button
                  key={w}
                  onClick={() => onSelectWeek(w)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all shrink-0 ${
                    w === weekNumber
                      ? 'bg-[#1e3a5f] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  W{String(w).padStart(2, '0')}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Action Buttons Row */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
          <button
            onClick={handleBuildStoryboardForAllSlides}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
          >
            <Layers className="w-4 h-4" />
            สร้าง Storyboard ครบทุกสไลด์ (
            {slidesInStage6Count > 0
              ? `ดึงจากสไลด์ขั้นตอนที่ 7 ทั้ง ${slidesInStage6Count} สไลด์`
              : 'สร้างครบทุกสไลด์ของสัปดาห์นี้'}
            )
          </button>

          <button
            onClick={() => void handleCaptureAllSlides(true)}
            disabled={isCapturingSlides}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 text-xs font-bold shadow-xs transition-all cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            {isCapturingSlides
              ? 'กำลังแคปหน้าจอสไลด์ 16:9...'
              : 'แคปหน้าจอสไลด์มาแทรกครบทุกสไลด์ (16:9)'}
          </button>

          <button
            onClick={handleLoadExactW02C23HeyGenTemplate}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
          >
            <Mic className="w-4 h-4" />
            เปิดต้นแบบ HeyGen ฉบับขยาย (BUS22667 W02 C23)
          </button>

          <button
            onClick={handleLoadExactW02C25Template}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#1e3a5f] hover:bg-[#162c49] text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            เปิดต้นแบบ Storyboard Version B (W02 C25)
          </button>

          <button
            onClick={onGenerate}
            disabled={isGenerating}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            {isGenerating ? 'กำลังสร้างด้วย AI...' : 'สร้างด้วย AI ครบทุกสไลด์'}
          </button>

          <button
            onClick={() => activeClip && handleDownloadHeyGenExpandedWord(activeClip)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 text-xs font-bold transition-all cursor-pointer"
          >
            <Download className="w-4 h-4 text-amber-700" />
            ดาวน์โหลด HeyGen ฉบับขยาย (.doc)
          </button>

          <button
            onClick={handleDownloadWordVersionB}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-bold transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            ดาวน์โหลด Storyboard (.doc) พร้อมภาพแคปสไลด์
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadAllStage10BundleZip()}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-300 text-xs font-bold transition-all cursor-pointer"
          >
            <Download className="w-4 h-4 text-teal-700" />
            บันทึกไฟล์ทั้งหมดลงเครื่อง (.zip: Storyboard + HeyGen + บทพูด)
          </button>

          <button
            type="button"
            onClick={() => void handleStage10DriveUpload('full-package')}
            disabled={uploadingDrive || isGenerating || isCapturingSlides}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
          >
            {uploadingDrive ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CloudUpload className="w-4 h-4" />
            )}
            <span>
              {uploadingDrive
                ? `กำลังบันทึกเข้า Drive (${driveUploadPercent}%)...`
                : 'บันทึก Storyboard + HeyGen + บทพูด ทั้งหมดเข้า Google Drive'}
            </span>
            {stage10DriveRecords.length > 0 && !uploadingDrive && (
              <span className="px-1.5 py-0.5 rounded-md bg-white/20 text-[10px] font-mono">
                {stage10DriveRecords.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={scrollToDrivePanel}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-bold transition-all cursor-pointer"
            title="ไปยังแผงจัดการและดูลิงก์ไฟล์บน Google Drive"
          >
            <FolderOpen className="w-4 h-4 text-emerald-700" />
            ดูไฟล์บน Drive ({stage10DriveRecords.length})
          </button>

          <button
            onClick={() => setShowHeyGenPdfCompare((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
              showHeyGenPdfCompare
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border-indigo-300'
            }`}
          >
            <Eye className="w-4 h-4" />
            {showHeyGenPdfCompare
              ? 'ซ่อน PDF ต้นแบบ HeyGen ฉบับขยาย'
              : 'เทียบกับ PDF ต้นแบบ HeyGen ฉบับขยาย (C23)'}
          </button>

          <button
            onClick={() => setShowPdfCompare((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
              showPdfCompare
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
            }`}
          >
            <Eye className="w-4 h-4" />
            {showPdfCompare ? 'ซ่อน PDF ต้นแบบ Storyboard' : 'เทียบกับ PDF ต้นแบบ Storyboard (C25)'}
          </button>

          {/* View / Edit Mode Switcher */}
          <div className="ml-auto flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              onClick={() => setViewMode('document')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'document'
                  ? 'bg-white text-[#1e3a5f] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              ดูเอกสารตามต้นแบบ
            </button>
            <button
              onClick={() => setViewMode('edit')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'edit'
                  ? 'bg-white text-[#1e3a5f] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              แก้ไขเนื้อหา / เพิ่ม-ลบสไลด์
            </button>
          </div>
        </div>

        {/* Inline Top Feedback Banner when saving to Google Drive */}
        {(uploadingDrive || driveUploadSuccessMsg || driveUploadError) && (
          <div className="pt-2 border-t border-slate-100 space-y-2">
            {uploadingDrive && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-blue-900">
                  <span className="flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                    {driveUploadStatus || 'กำลังบันทึกงานและบทพูด HeyGen เข้า Google Drive...'}
                  </span>
                  <span className="font-mono">{driveUploadPercent}%</span>
                </div>
                <div className="w-full h-1.5 bg-blue-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-700 transition-all duration-300"
                    style={{ width: `${Math.max(5, driveUploadPercent)}%` }}
                  />
                </div>
              </div>
            )}
            {driveUploadSuccessMsg && !uploadingDrive && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-emerald-800 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{driveUploadSuccessMsg}</span>
                </span>
                <button
                  type="button"
                  onClick={scrollToDrivePanel}
                  className="text-emerald-900 underline font-bold cursor-pointer shrink-0"
                >
                  ดูลิงก์ไฟล์ทั้งหมดบน Drive
                </button>
              </div>
            )}
            {driveUploadError && !uploadingDrive && (
              <div className="bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 text-xs text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{driveUploadError}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Embedded Reference PDF Comparison Drawer: HeyGen ฉบับขยาย (BUS22667 W02 C23) */}
      {showHeyGenPdfCompare && (
        <div className="bg-white rounded-2xl border-2 border-indigo-300 shadow-sm overflow-hidden">
          <div className="bg-indigo-50 border-b border-indigo-200 px-5 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-indigo-700" />
              <span className="text-xs font-bold text-indigo-950">
                ไฟล์ต้นแบบอ้างอิง: BUS22667 W02 C23 _ งบเปิดกิจการไม่ได้มีแค่ค่าจดทะเบียน _ HeyGen
                ฉบับขยาย.pdf (3 หน้า)
              </span>
            </div>
            <a
              href={HEYGEN_EXPANDED_PDF_PATH}
              download="BUS22667_W02_C23_HeyGen_ฉบับขยาย.pdf"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
            >
              <Download className="w-3.5 h-3.5" />
              ดาวน์โหลด PDF ต้นแบบ HeyGen ฉบับขยาย
            </a>
          </div>
          <div className="p-4 bg-slate-100">
            <iframe
              src={HEYGEN_EXPANDED_PDF_PATH}
              title="BUS22667 W02 C23 _ งบเปิดกิจการไม่ได้มีแค่ค่าจดทะเบียน _ HeyGen ฉบับขยาย.pdf"
              className="w-full h-[540px] rounded-xl border border-slate-300 bg-white"
            />
          </div>
        </div>
      )}

      {/* Embedded Reference PDF Comparison Drawer: Storyboard Version B (BUS22667 W02 C25) */}
      {showPdfCompare && (
        <div className="bg-white rounded-2xl border-2 border-amber-300 shadow-sm overflow-hidden">
          <div className="bg-amber-50 border-b border-amber-200 px-5 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-amber-700" />
              <span className="text-xs font-bold text-amber-950">
                ไฟล์ต้นแบบอ้างอิง: BUS22667-W02-C25-Storyboard-Version-B.pdf (3 หน้า)
              </span>
            </div>
            <a
              href={REFERENCE_PDF_PATH}
              download="BUS22667-W02-C25-Storyboard-Version-B.pdf"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700"
            >
              <Download className="w-3.5 h-3.5" />
              ดาวน์โหลด PDF ต้นแบบ Storyboard
            </a>
          </div>
          <div className="p-4 bg-slate-100">
            <iframe
              src={REFERENCE_PDF_PATH}
              title="BUS22667-W02-C25-Storyboard-Version-B.pdf"
              className="w-full h-[540px] rounded-xl border border-slate-300 bg-white"
            />
          </div>
        </div>
      )}

      {/* ============================================================
         HEYGEN EXPANDED SCRIPT DOCUMENT & DOWNLOAD CENTER
         (Matches "BUS22667 W02 C23 _ งบเปิดกิจการไม่ได้มีแค่ค่าจดทะเบียน _ HeyGen ฉบับขยาย.pdf" for ALL slides)
         ============================================================ */}
      {activeClip && (
        <div className="bg-white rounded-2xl border-2 border-indigo-200/90 shadow-sm overflow-hidden">
          {/* Top Action & Download Banner for HeyGen ฉบับขยาย */}
          <div className="bg-gradient-to-r from-[#1e3a5f] via-[#23456e] to-[#1a3353] p-5 sm:p-6 text-white">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-white/15">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/40 text-amber-200 text-xs font-bold">
                  <Mic className="w-3.5 h-3.5" />
                  ต้นแบบ: BUS22667 W02 C23 _ งบเปิดกิจการไม่ได้มีแค่ค่าจดทะเบียน _ HeyGen ฉบับขยาย.pdf
                </div>
                <h3 className="text-lg font-bold text-white">
                  เอกสารข้อมูลที่ส่งให้ HeyGen (HeyGen ฉบับขยาย — ครบทุกสไลด์ทั้ง{' '}
                  {activeClip.storyboard.length} ฉาก)
                </h3>
                <p className="text-xs text-blue-100/90">
                  จัดทำครบทุกสไลด์ แยก <strong>ฉาก N | หัวข้อ</strong>,{' '}
                  <strong>แท็กกำกับ</strong>, <strong>Voice Director (Panda Voice Director)</strong>
                  , <strong>Pause</strong> และ <strong>Script | บทพูด</strong> พร้อมดาวน์โหลดเป็น
                  Word (.doc), Text (.txt) และ CSV
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-mono">
                  ประมาณ{' '}
                  <strong className="text-amber-300">
                    {activeClip.estimatedTimeRangeDisplay ||
                      `3:41–${(activeClip.plannedTimeDisplay || '04:27').replace(/^0/, '')}`}
                  </strong>{' '}
                  นาที | บทพูด{' '}
                  <strong className="text-amber-300">{activeClip.wordCount || 502}</strong> คำ |
                  Pause{' '}
                  <strong className="text-amber-300">
                    {activeClip.totalPauseSeconds ?? 5.5}
                  </strong>{' '}
                  วินาที
                </div>
                <button
                  type="button"
                  onClick={() => void handleStage10DriveUpload('heygen-bundle')}
                  disabled={uploadingDrive}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 text-xs font-bold shadow-xs transition-all cursor-pointer"
                >
                  {uploadingDrive ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5" />
                  )}
                  บันทึกชุดบทพูด HeyGen ทั้งหมดเข้า Google Drive
                </button>
              </div>
            </div>

            {/* 4 Download Buttons for HeyGen ฉบับขยาย */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
              {/* 1. Word (.doc) HeyGen ฉบับขยาย */}
              <button
                onClick={() => handleDownloadHeyGenExpandedWord(activeClip)}
                className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all text-left shadow-xs cursor-pointer"
              >
                <div className="p-2 rounded-lg bg-slate-900 text-amber-300 shrink-0">
                  <Download className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-950">
                    1. ดาวน์โหลดเอกสาร HeyGen ฉบับขยาย (.doc)
                  </div>
                  <div className="text-[11px] text-slate-800 mt-0.5 leading-snug">
                    ไฟล์ Word รูปแบบเดียวกับต้นแบบ PDF ครบทุกสไลด์ ({activeClip.storyboard.length}{' '}
                    ฉาก)
                  </div>
                </div>
              </button>

              {/* 2. Full Plain Text (.txt) HeyGen ฉบับขยาย */}
              <button
                onClick={() => handleDownloadHeyGenExpandedPlainText(activeClip)}
                className="flex items-start gap-3 p-3.5 rounded-xl bg-white text-[#1e3a5f] hover:bg-blue-50 transition-all text-left shadow-xs cursor-pointer"
              >
                <div className="p-2 rounded-lg bg-[#1e3a5f] text-white shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#1e3a5f]">
                    2. ดาวน์โหลดไฟล์ HeyGen ฉบับขยาย (.txt)
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                    รวมส่วนหัว แท็กกำกับ, Voice Director, Pause และ Script | บทพูด ครบทุกสไลด์
                  </div>
                </div>
              </button>

              {/* 3. Pure Script under "Script | บทพูด" (.txt) */}
              <button
                onClick={() => handleDownloadHeyGenScriptOnly(activeClip)}
                className="flex items-start gap-3 p-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-all text-left shadow-xs cursor-pointer"
              >
                <div className="p-2 rounded-lg bg-slate-900 text-emerald-300 shrink-0">
                  <Mic className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-950">
                    3. ดาวน์โหลดเฉพาะบทพูดใต้ Script (.txt)
                  </div>
                  <div className="text-[11px] text-slate-900 mt-0.5 leading-snug">
                    เฉพาะบทพูดใต้ Script ล้วนตามข้อกำหนดการนำเข้า HeyGen
                  </div>
                </div>
              </button>

              {/* 4. CSV Table for HeyGen / Panda Voice Director */}
              <button
                onClick={() =>
                  downloadTextFile(
                    buildHeyGenCsvContent(activeClip),
                    `${standardBaseName}_${activeClip.clipCode || 'C23'}_HeyGen.csv`,
                    'text/csv;charset=utf-8'
                  )
                }
                className="flex items-start gap-3 p-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white transition-all text-left cursor-pointer"
              >
                <div className="p-2 rounded-lg bg-white/20 text-white shrink-0">
                  <FileSpreadsheet className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white">
                    4. ดาวน์โหลดตาราง HeyGen (.csv)
                  </div>
                  <div className="text-[11px] text-blue-100 mt-0.5 leading-snug">
                    ตาราง CSV แยกคอลัมน์ แท็กกำกับ, Panda Voice Director, Pause และ Script
                  </div>
                </div>
              </button>
            </div>

            {/* Direct Google Drive Save Strip for HeyGen Scripts */}
            <div className="mt-3 pt-3 border-t border-white/15 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-emerald-200 inline-flex items-center gap-1.5 mr-1">
                <Cloud className="w-3.5 h-3.5" />
                บันทึกบทพูด HeyGen เข้า Google Drive ({driveTargetFolderPath}):
              </span>
              <button
                type="button"
                onClick={() => void handleStage10DriveUpload('heygen-gdoc')}
                disabled={uploadingDrive}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                <CloudUpload className="w-3 h-3 text-amber-300" />
                HeyGen ฉบับขยาย (Google Docs)
              </button>
              <button
                type="button"
                onClick={() => void handleStage10DriveUpload('heygen-full-txt')}
                disabled={uploadingDrive}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                <FileText className="w-3 h-3 text-blue-200" />
                HeyGen ฉบับขยาย (.txt)
              </button>
              <button
                type="button"
                onClick={() => void handleStage10DriveUpload('script-gdoc')}
                disabled={uploadingDrive}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                <FileText className="w-3 h-3 text-emerald-200" />
                บทพูดบรรยาย (Google Docs)
              </button>
              <button
                type="button"
                onClick={() => void handleStage10DriveUpload('heygen-script-txt')}
                disabled={uploadingDrive}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                <Mic className="w-3 h-3 text-emerald-300" />
                เฉพาะบทพูด Script (.txt)
              </button>
              <button
                type="button"
                onClick={() => void handleStage10DriveUpload('heygen-csv')}
                disabled={uploadingDrive}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3 h-3 text-amber-200" />
                ตาราง HeyGen (.csv)
              </button>
            </div>
          </div>

          {/* Paper Document View Matching "BUS22667 W02 C23 _ งบเปิดกิจการไม่ได้มีแค่ค่าจดทะเบียน _ HeyGen ฉบับขยาย.pdf" */}
          <div className="p-6 sm:p-10 bg-white text-slate-900 space-y-6">
            {/* Document Header Block */}
            <div className="border-b border-slate-200 pb-6 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-2xl sm:text-[28px] font-bold text-slate-950 tracking-tight">
                    {activeClip.title}
                  </h2>
                  <div className="text-base sm:text-lg text-slate-500 font-medium mt-1">
                    {courseCode} | สัปดาห์ {weekPad} | คลิปสอน{' '}
                    {activeClip.teachingClipNumber ||
                      (activeClip.clipCode || 'C23').replace(/\D+/g, '') ||
                      '23'}
                  </div>
                </div>

                {/* Quick Copy Entire HeyGen Expanded Document */}
                <button
                  onClick={() => {
                    const exported = buildHeyGenExpandedExport({
                      clip: activeClip,
                      courseCode,
                      weekNumber: effectiveData.weekNumber || weekNumber,
                    });
                    triggerCopyFeedback('copy-heygen-doc-full', exported.plainText);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors cursor-pointer"
                >
                  {copiedKey === 'copy-heygen-doc-full' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      คัดลอกเอกสาร HeyGen ฉบับขยายแล้ว
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      คัดลอกเอกสาร HeyGen ฉบับขยายทั้งหมด
                    </>
                  )}
                </button>
              </div>

              <div className="pt-2 space-y-1 text-xs sm:text-[13.5px] text-slate-900 leading-relaxed">
                <div>
                  <span className="font-semibold">{activeClip.alignedSlo}</span> —{' '}
                  {activeClip.alignedSloDescription ||
                    'แยกค่าเริ่มต้น ค่าใช้จ่ายประจำ ความพร้อมด้านบัญชี และภาระงานกำกับดูแล'}
                </div>
                <div>
                  {activeClip.learningEvidence ||
                    'หลักฐานการเรียนรู้: ตารางต้นทุนสองทางเลือกในหกเดือน แยกสมมติฐานจากตัวเลขที่ยืนยันได้'}
                </div>
                <div>
                  ประมาณ{' '}
                  {activeClip.estimatedTimeRangeDisplay ||
                    `3:41–${(activeClip.plannedTimeDisplay || '04:27').replace(/^0/, '')}`}{' '}
                  นาที | บทพูด {activeClip.wordCount || 502} คำ | Pause{' '}
                  {activeClip.totalPauseSeconds ?? 5.5} วินาที | ช่วงบนเผื่อไตเติล{' '}
                  {activeClip.titleBumperSeconds ?? 10} วินาที ยังไม่ใช่เวลาจากไฟล์จริง
                </div>
                <div className="text-blue-700 underline">
                  {activeClip.sourceOriginLabel ||
                    `ต้นทาง: เนื้อหาการเรียนรู้สัปดาห์ ${weekPad} (กรณีสมมติ)`}
                </div>
                <div className="text-blue-700 underline">
                  {activeClip.externalReferenceLabel ||
                    'กรมพัฒนาธุรกิจการค้า: หน้าที่ด้านบัญชีและเอกสารของกิจการ'}
                </div>
                <div className="pt-1 font-medium text-slate-900">
                  {activeClip.heygenImportInstruction ||
                    'นำเข้าเฉพาะบทพูดใต้ Script ใช้ Panda Voice Director และปุ่ม Pause แยกกัน เพดานคลิป 5:00 นาที'}
                </div>
                <div className="text-slate-800">
                  {activeClip.heygenVerifyInstruction || 'ต้องตรวจจากไฟล์จริงก่อนใช้'}
                </div>
              </div>

              {/* All-Slides Index Bar (สไลด์ที่ 1 ถึง สไลด์ที่ N ครบทุกสไลด์) */}
              <div className="mt-4 pt-3 border-t border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-bold text-[#1e3a5f]">
                    รายการข้อมูลส่งให้ HeyGen ครบทุกสไลด์ (สไลด์ที่ 1 – สไลด์ที่{' '}
                    {activeClip.storyboard.length} รวม {activeClip.storyboard.length} สไลด์):
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
                    จัดทำครบทั้ง {activeClip.storyboard.length} สไลด์ 100%
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeClip.storyboard.map((sc, idx) => {
                    const num = sc.sceneNumber || idx + 1;
                    return (
                      <a
                        key={sc.id || idx}
                        href={`#heygen-slide-${num}`}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-[#1e3a5f] hover:text-white text-slate-700 text-[11px] font-bold transition-colors border border-slate-200"
                        title={`ฉาก ${num}: ${sc.sceneTitle || `สไลด์ที่ ${num}`}`}
                      >
                        สไลด์ {num}
                      </a>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Per-Slide / Per-Scene HeyGen Expanded Blocks (ครบทุกสไลด์: ฉาก 1 .. ฉาก N) */}
            <div className="divide-y divide-slate-200">
              {activeClip.storyboard.map((scene, sIdx) => {
                const scNum = scene.sceneNumber || sIdx + 1;
                const scPad = String(scNum).padStart(2, '0');
                const copyScriptKey = `heygen-script-only-${scene.id || sIdx}`;
                const copyVoiceDirKey = `heygen-voicedir-${scene.id || sIdx}`;
                const scriptLines = (scene.narrationExcerpt || '')
                  .split('\n')
                  .map((l) => l.trim())
                  .filter(Boolean);

                return (
                  <div
                    key={scene.id || sIdx}
                    id={`heygen-slide-${scNum}`}
                    className="py-6 first:pt-2 last:pb-2 scroll-mt-24"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
                      {/* Left Column: Exact HeyGen ฉบับขยาย Scene Text */}
                      <div className="flex-1 space-y-3">
                        {/* ฉาก N | ชื่อฉาก */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-lg sm:text-xl font-bold text-slate-950">
                              ฉาก {scNum} | {scene.sceneTitle || `สไลด์ที่ ${scNum}`}
                            </h3>
                            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#1e3a5f] border border-blue-200 text-[11px] font-bold">
                              สไลด์แผ่นที่ {scNum} / {activeClip.storyboard.length}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                triggerCopyFeedback(
                                  copyVoiceDirKey,
                                  scene.voiceDirection || ''
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors cursor-pointer"
                              title="คัดลอกคำสั่ง Panda Voice Director"
                            >
                              {copiedKey === copyVoiceDirKey ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-600" />
                                  คัดลอก Voice Director แล้ว
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  คัดลอก Voice Director
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                triggerCopyFeedback(
                                  copyScriptKey,
                                  (scene.narrationExcerpt || '').trim()
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-[11px] font-bold transition-colors cursor-pointer"
                              title="คัดลอกเฉพาะบทพูดใต้ Script เพื่อวางใน HeyGen"
                            >
                              {copiedKey === copyScriptKey ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-700" />
                                  คัดลอกบทพูดใต้ Script แล้ว
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  คัดลอกเฉพาะบทพูดใต้ Script
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {/* แท็กกำกับ / Voice Director / Pause */}
                        {viewMode === 'edit' ? (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
                            <div>
                              <label className="font-bold text-slate-700">
                                ชื่อฉาก (ฉาก {scNum})
                              </label>
                              <input
                                type="text"
                                value={scene.sceneTitle || ''}
                                onChange={(e) =>
                                  updateScene(safeClipIdx, sIdx, { sceneTitle: e.target.value })
                                }
                                className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                              />
                            </div>
                            <div>
                              <label className="font-bold text-slate-700">แท็กกำกับ</label>
                              <input
                                type="text"
                                value={scene.checkpointBadge || ''}
                                onChange={(e) =>
                                  updateScene(safeClipIdx, sIdx, {
                                    checkpointBadge: e.target.value,
                                  })
                                }
                                className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
                              />
                            </div>
                            <div className="md:col-span-2">
                              <label className="font-bold text-slate-700">
                                Voice Director (Panda Voice Director)
                              </label>
                              <textarea
                                rows={2}
                                value={scene.voiceDirection || ''}
                                onChange={(e) =>
                                  updateScene(safeClipIdx, sIdx, {
                                    voiceDirection: e.target.value,
                                  })
                                }
                                className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                              />
                            </div>
                            <div className="md:col-span-2">
                              <label className="font-bold text-slate-700">Pause</label>
                              <input
                                type="text"
                                value={scene.pauseCueNote || ''}
                                onChange={(e) =>
                                  updateScene(safeClipIdx, sIdx, { pauseCueNote: e.target.value })
                                }
                                className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1 text-xs sm:text-[13.5px] text-slate-900 leading-relaxed">
                            <div>
                              <span className="font-medium">แท็กกำกับ:</span>{' '}
                              <span>{scene.checkpointBadge || `[ฉากที่ ${scNum}]`}</span>
                            </div>
                            <div>
                              <span className="font-medium">Voice Director:</span>{' '}
                              <span>
                                {scene.voiceDirection ||
                                  'Speak clearly at 120 WPM conversational pace.'}
                              </span>
                            </div>
                            <div>
                              <span className="font-medium">Pause:</span>{' '}
                              <span>
                                {scene.pauseCueNote ||
                                  `เว้น ${(scene.pauseSeconds ?? 1.0).toFixed(1)} วินาที หลังจบประเด็นหลัก`}
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Script | บทพูด */}
                        <div className="pt-1">
                          <div className="text-base font-bold text-slate-950 mb-2">
                            Script | บทพูด
                          </div>
                          {viewMode === 'edit' ? (
                            <textarea
                              rows={4}
                              value={scene.narrationExcerpt}
                              onChange={(e) =>
                                updateScene(
                                  safeClipIdx,
                                  sIdx,
                                  { narrationExcerpt: e.target.value },
                                  true
                                )
                              }
                              className="w-full p-3 text-xs sm:text-sm border border-slate-300 rounded-xl bg-white leading-relaxed"
                              placeholder="พิมพ์บทพูดแต่ละบรรทัด..."
                            />
                          ) : (
                            <div className="space-y-1.5 text-xs sm:text-[13.5px] text-slate-900 leading-relaxed">
                              {scriptLines.map((line, lIdx) => (
                                <p key={lIdx}>{line}</p>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right Column: Captured 16:9 Slide Thumbnail corresponding to this HeyGen Scene */}
                      {scene.slideCaptureDataUrl && (
                        <div className="w-full lg:w-56 shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-2">
                          <div className="flex items-center justify-between text-[10px] font-bold text-slate-600 mb-1">
                            <span>สไลด์แผ่นที่ {scPad} (16:9)</span>
                            <button
                              type="button"
                              onClick={() => setZoomedSceneIdx(sIdx)}
                              className="text-[#1e3a5f] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              <Maximize2 className="w-2.5 h-2.5" />
                              ขยาย
                            </button>
                          </div>
                          <img
                            src={scene.slideCaptureDataUrl}
                            alt={`Slide ${scPad}`}
                            onClick={() => setZoomedSceneIdx(sIdx)}
                            className="w-full aspect-video object-cover rounded-lg border border-slate-300 cursor-zoom-in"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Clip Selector Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {effectiveData.clips.map((clip, idx) => {
            const active = idx === safeClipIdx;
            const clipCode = clip.clipCode || `C${25 + idx}`;
            return (
              <button
                key={clip.id || idx}
                onClick={() => setActiveClipIdx(idx)}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                  active
                    ? 'bg-[#1e3a5f] text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Video className="w-3.5 h-3.5" />
                <span>
                  คลิป {clipCode}: {clip.title}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-mono ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {clip.storyboard.length} สไลด์ · {clip.plannedTimeDisplay || '04:31'} น.
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => addSlideScene(safeClipIdx)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            เพิ่มแถวสไลด์/ฉากใหม่
          </button>
          {activeClip && (
            <button
              onClick={() => updateClip(safeClipIdx, {}, true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all cursor-pointer"
              title="คำนวณจำนวนคำ (120 คำ/นาที) และช่วงเวลาแผนใหม่"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              คำนวณเวลาแผน 120 WPM ใหม่
            </button>
          )}
        </div>
      </div>

      {/* ============================================================
         EXACT STORYBOARD VERSION B DOCUMENT VIEW & 5-COLUMN TABLE
         (Matches BUS22667-W02-C25-Storyboard-Version-B.pdf)
         ============================================================ */}
      {activeClip && (
        <div className="bg-white rounded-2xl border border-slate-300 shadow-sm overflow-hidden">
          {/* Paper Document Header (Matches PDF Page 1 Top Header Block) */}
          <div className="p-6 sm:p-8 border-b border-slate-200 bg-white">
            {/* Running Top Header */}
            <div className="flex items-center justify-between text-xs text-slate-500 pb-2 border-b-2 border-[#1e3a5f]/80">
              <div className="font-semibold tracking-wide text-slate-600">
                <span className="font-bold text-slate-700">{courseCode}</span>
                <span className="mx-3">
                  W{weekPad} {activeClip.clipCode || 'C25'}
                </span>
                <span>Storyboard Version B</span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono">
                {activeClip.storyboard.length} สไลด์ / Scene 01–
                {String(activeClip.storyboard.length).padStart(2, '0')}
              </div>
            </div>

            {/* Main Document Heading Block */}
            <div className="mt-5 space-y-2">
              {viewMode === 'edit' ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div>
                    <label className="text-[11px] font-bold text-slate-500">รหัสคลิป (เช่น C25)</label>
                    <input
                      type="text"
                      value={activeClip.clipCode || 'C25'}
                      onChange={(e) => updateClip(safeClipIdx, { clipCode: e.target.value })}
                      className="mt-1 w-full px-3 py-1.5 text-sm font-bold border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="text-[11px] font-bold text-slate-500">
                      ชื่อคลิป / หัวข้อเรื่อง
                    </label>
                    <input
                      type="text"
                      value={activeClip.title}
                      onChange={(e) => updateClip(safeClipIdx, { title: e.target.value })}
                      className="mt-1 w-full px-3 py-1.5 text-sm font-bold border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500">รหัส SLO</label>
                    <input
                      type="text"
                      value={activeClip.alignedSlo}
                      onChange={(e) => updateClip(safeClipIdx, { alignedSlo: e.target.value })}
                      className="mt-1 w-full px-3 py-1.5 text-xs font-bold border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="text-[11px] font-bold text-slate-500">คำอธิบาย SLO</label>
                    <input
                      type="text"
                      value={activeClip.alignedSloDescription || ''}
                      onChange={(e) =>
                        updateClip(safeClipIdx, { alignedSloDescription: e.target.value })
                      }
                      className="mt-1 w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="text-[11px] font-bold text-slate-500">
                      หลักฐานการเรียนรู้
                    </label>
                    <input
                      type="text"
                      value={activeClip.learningEvidence || ''}
                      onChange={(e) => updateClip(safeClipIdx, { learningEvidence: e.target.value })}
                      className="mt-1 w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
              ) : (
                <>
                  <h1 className="text-2xl sm:text-[26px] font-extrabold text-[#1e3a5f] tracking-tight">
                    สัปดาห์ {weekPad} &nbsp; คลิป {activeClip.clipCode || 'C25'}
                  </h1>
                  <div className="text-base sm:text-lg font-bold text-[#1e3a5f]">
                    {activeClip.title}
                  </div>
                </>
              )}

              {/* Metadata Lines matching PDF */}
              <div className="pt-1 space-y-1 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                <div>
                  <span className="font-bold text-slate-900">{activeClip.alignedSlo}</span>
                  <span className="mx-2 text-slate-800">
                    {activeClip.alignedSloDescription ||
                      'สร้างตารางให้คะแนนแบบโปร่งใส และทดสอบว่าเงื่อนไขการเงินหรือการค้ำทำให้คำตอบกลับด้านหรือไม่'}
                  </span>
                </div>
                <div className="text-slate-600">
                  {activeClip.learningEvidence ||
                    'หลักฐานการเรียนรู้: ตารางถ่วงน้ำหนักก่อนและหลังเปลี่ยนเงื่อนไข ระบุเหตุผลและผู้รับความเสี่ยง'}
                </div>
                <div>
                  <span className="font-bold text-slate-900">
                    เวลาแผน {activeClip.plannedTimeDisplay || '04:31'} นาที
                  </span>
                  <span className="ml-3 text-slate-600">
                    คำนวณจาก {activeClip.wordCount || 511} คำที่ {activeClip.wordsPerMinute || 120}{' '}
                    คำต่อนาที + Pause {activeClip.totalPauseSeconds ?? 5.5} วินาที + ไตเติล{' '}
                    {activeClip.titleBumperSeconds ?? 10} วินาที (ต้น 5 / ท้าย 5) เวลารวมของชุด{' '}
                    {activeClip.setCode || 'B25'} นับครั้งเดียว ยังไม่ใช่เวลาจากวิดีโอจริง
                  </span>
                </div>
                <div>
                  <span className="font-bold text-slate-900">อ้างอิง</span>
                  <span className="ml-3 text-slate-600">
                    {activeClip.sourceReference ||
                      `บทพูดต้นฉบับ ${activeClip.clipCode || 'C25'}   /   ต้นทาง: เนื้อหาการเรียนรู้สัปดาห์ ${weekPad} (กรณีสมมติ)`}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 5-Column Storyboard Version B Table */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-[#1e3a5f] text-white text-xs font-bold">
                  <th className="py-3 px-3.5 border border-slate-300 w-[18%]">
                    ลำดับภาพและรหัสฉาก
                  </th>
                  <th className="py-3 px-3.5 border border-slate-300 w-[15%]">
                    เรื่อง สาระหลัก และ LO
                  </th>
                  <th className="py-3 px-3.5 border border-slate-300 w-[13%]">
                    Version B ประเภทสื่อและเวลา
                  </th>
                  <th className="py-3 px-3.5 border border-slate-300 w-[34%]">
                    Version B เนื้อหา
                  </th>
                  <th className="py-3 px-3.5 border border-slate-300 w-[20%]">
                    ข้อสังเกต/ข้อเสนอแนะ
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300 text-xs">
                {activeClip.storyboard.map((scene, sIdx) => {
                  const scNum = scene.sceneNumber || sIdx + 1;
                  const scPad = String(scNum).padStart(2, '0');
                  const clipCode = activeClip.clipCode || 'C25';
                  const sceneCode = scene.sceneCode || `W${weekPad}-${clipCode}-S${scPad}`;
                  const onScreenLines = (scene.onScreenText || '')
                    .split('\n')
                    .map((l) => l.trim())
                    .filter(Boolean);
                  const copySceneKey = `scene-copy-${scene.id || sIdx}`;

                  return (
                    <tr
                      key={scene.id || sIdx}
                      className="align-top bg-white hover:bg-slate-50/60 transition-colors"
                    >
                      {/* COLUMN 1: ลำดับภาพและรหัสฉาก + ภาพร่างประกอบการผลิต */}
                      <td className="p-3.5 border border-slate-300 align-top">
                        <div className="flex items-center justify-between gap-1">
                          <div className="font-bold text-slate-900 text-[13px]">
                            ภาพ {scNum} / Scene {scPad}
                          </div>
                          {viewMode === 'edit' && activeClip.storyboard.length > 1 && (
                            <button
                              onClick={() => removeScene(safeClipIdx, sIdx)}
                              className="p-1 rounded text-rose-500 hover:bg-rose-50 cursor-pointer"
                              title="ลบฉาก/สไลด์นี้"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                          {sceneCode}
                        </div>

                        {/* 16:9 Captured Slide Screenshot Card */}
                        <SlideDraftThumbnailCard
                          scene={scene}
                          courseCode={courseCode}
                          weekPad={weekPad}
                          clipCode={clipCode}
                          onZoom={() => setZoomedSceneIdx(sIdx)}
                          onRecapture={() => void handleRecaptureSingleSlide(safeClipIdx, sIdx)}
                          onUploadCustomImage={(dataUrl) =>
                            updateScene(safeClipIdx, sIdx, { slideCaptureDataUrl: dataUrl }, false)
                          }
                        />
                      </td>

                      {/* COLUMN 2: เรื่อง สาระหลัก และ LO */}
                      <td className="p-3.5 border border-slate-300 align-top space-y-2.5">
                        {viewMode === 'edit' ? (
                          <div className="space-y-2">
                            <div>
                              <div className="font-bold text-slate-900 mb-0.5">เรื่อง</div>
                              <input
                                type="text"
                                value={scene.sceneTitle || ''}
                                onChange={(e) =>
                                  updateScene(safeClipIdx, sIdx, { sceneTitle: e.target.value })
                                }
                                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              />
                            </div>
                            <div>
                              <div className="font-bold text-slate-900 mb-0.5">สาระหลัก</div>
                              <textarea
                                rows={3}
                                value={scene.coreEssence || ''}
                                onChange={(e) =>
                                  updateScene(safeClipIdx, sIdx, { coreEssence: e.target.value })
                                }
                                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              />
                            </div>
                            <div>
                              <div className="font-bold text-slate-900 mb-0.5">รหัส SLO</div>
                              <input
                                type="text"
                                value={scene.sloCode || activeClip.alignedSlo}
                                onChange={(e) =>
                                  updateScene(safeClipIdx, sIdx, { sloCode: e.target.value })
                                }
                                className="w-full px-2 py-1 text-xs font-bold border border-slate-300 rounded bg-white"
                              />
                            </div>
                          </div>
                        ) : (
                          <>
                            <div>
                              <div className="font-bold text-slate-900">เรื่อง</div>
                              <div className="text-slate-800 mt-0.5 leading-snug">
                                {scene.sceneTitle || `สไลด์ที่ ${scNum}`}
                              </div>
                            </div>
                            <div>
                              <div className="font-bold text-slate-900">สาระหลัก</div>
                              <div className="text-slate-700 mt-0.5 leading-relaxed">
                                {scene.coreEssence || scene.sceneTitle}
                              </div>
                            </div>
                            <div className="pt-1 font-bold text-slate-900">
                              {scene.sloCode || activeClip.alignedSlo || `SLO ${weekPad}.3`}
                            </div>
                          </>
                        )}
                      </td>

                      {/* COLUMN 3: Version B ประเภทสื่อและเวลา */}
                      <td className="p-3.5 border border-slate-300 align-top space-y-1.5">
                        {viewMode === 'edit' ? (
                          <div className="space-y-2">
                            <div>
                              <label className="text-[10px] font-bold text-slate-500">
                                ประเภทสื่อ
                              </label>
                              <input
                                type="text"
                                value={scene.mediaTypeLabel || 'ภาพเปรียบเทียบ'}
                                onChange={(e) =>
                                  updateScene(safeClipIdx, sIdx, { mediaTypeLabel: e.target.value })
                                }
                                className="w-full px-2 py-1 text-xs font-bold border border-slate-300 rounded bg-white"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] font-bold text-slate-500">
                                ช่วงเวลาแผน
                              </label>
                              <input
                                type="text"
                                value={scene.timecode}
                                onChange={(e) =>
                                  updateScene(safeClipIdx, sIdx, { timecode: e.target.value })
                                }
                                className="w-full px-2 py-1 text-xs font-mono font-bold text-[#1e3a5f] border border-slate-300 rounded bg-white"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] font-bold text-slate-500">
                                Pause (วินาที)
                              </label>
                              <input
                                type="number"
                                step="0.5"
                                value={scene.pauseSeconds ?? 1.0}
                                onChange={(e) =>
                                  updateScene(
                                    safeClipIdx,
                                    sIdx,
                                    { pauseSeconds: parseFloat(e.target.value) || 0 },
                                    true
                                  )
                                }
                                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              />
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="font-bold text-slate-900">
                              {scene.mediaTypeLabel || 'ภาพเปรียบเทียบ'}
                            </div>
                            <div className="text-slate-600 text-[11px]">
                              {scene.setCodeAndTotalTime ||
                                `ชุด ${activeClip.setCode || 'B25'} รวม ${activeClip.plannedTimeDisplay || '04:31'}`}
                            </div>
                            <div className="text-slate-500 text-[11px]">
                              {scene.sceneRangeLabel ||
                                `Scene 01–${String(activeClip.storyboard.length).padStart(2, '0')}`}
                            </div>
                            <div className="pt-1 text-sm font-extrabold text-[#1e3a5f] font-mono tracking-tight">
                              {scene.timecode}
                            </div>
                            <div className="text-[11px] text-slate-500">ช่วงเวลาแผน</div>
                            <div className="text-[11px] text-slate-700 pt-1">
                              Pause {(scene.pauseSeconds ?? 1.0).toFixed(1)} วินาที
                            </div>
                            {scene.titleBumperNote && (
                              <div className="text-[11px] text-slate-600">
                                {scene.titleBumperNote}
                              </div>
                            )}
                          </>
                        )}
                      </td>

                      {/* COLUMN 4: Version B เนื้อหา (เสียงบรรยาย / ข้อความบนภาพ / สื่อและโน้ตทีมผลิต) */}
                      <td className="p-3.5 border border-slate-300 align-top space-y-3">
                        {/* เสียงบรรยาย */}
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-bold text-slate-900">เสียงบรรยาย</span>
                            <button
                              onClick={() =>
                                triggerCopyFeedback(copySceneKey, scene.narrationExcerpt || '')
                              }
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-[#1e3a5f] border border-blue-200 text-[10px] font-bold transition-colors cursor-pointer"
                              title="คัดลอกบทพูดฉากนี้ส่ง HeyGen"
                            >
                              {copiedKey === copySceneKey ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-600" />
                                  คัดลอกส่ง HeyGen แล้ว
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  คัดลอกบทพูดฉากนี้ส่ง HeyGen
                                </>
                              )}
                            </button>
                          </div>
                          {viewMode === 'edit' ? (
                            <textarea
                              rows={4}
                              value={scene.narrationExcerpt}
                              onChange={(e) =>
                                updateScene(
                                  safeClipIdx,
                                  sIdx,
                                  { narrationExcerpt: e.target.value },
                                  true
                                )
                              }
                              className="w-full p-2 text-xs border border-slate-300 rounded-lg bg-white leading-relaxed"
                            />
                          ) : (
                            <p className="text-slate-800 leading-relaxed whitespace-pre-line">
                              {scene.narrationExcerpt}
                            </p>
                          )}
                        </div>

                        {/* ข้อความบนภาพ */}
                        <div>
                          <div className="font-bold text-slate-900 mb-1">ข้อความบนภาพ</div>
                          {viewMode === 'edit' ? (
                            <textarea
                              rows={4}
                              value={scene.onScreenText}
                              onChange={(e) =>
                                updateScene(safeClipIdx, sIdx, { onScreenText: e.target.value })
                              }
                              className="w-full p-2 text-xs border border-slate-300 rounded-lg bg-white leading-relaxed"
                              placeholder="คั่นแต่ละบรรทัดด้วย Enter"
                            />
                          ) : (
                            <div className="space-y-0.5 text-slate-800 leading-snug">
                              {onScreenLines.map((line, lIdx) => (
                                <div key={lIdx}>{line}</div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* สื่อและโน้ตทีมผลิต + ภาพแคปหน้าจอสไลด์ประกอบ */}
                        <div>
                          <div className="font-bold text-slate-900 mb-0.5">สื่อและโน้ตทีมผลิต</div>
                          {viewMode === 'edit' ? (
                            <textarea
                              rows={2}
                              value={scene.visualDescription}
                              onChange={(e) =>
                                updateScene(safeClipIdx, sIdx, {
                                  visualDescription: e.target.value,
                                })
                              }
                              className="w-full p-2 text-xs border border-slate-300 rounded-lg bg-white"
                            />
                          ) : (
                            <div className="text-slate-600 leading-relaxed">
                              {scene.visualDescription}
                            </div>
                          )}

                          {showInlineCaptureInCol4 && scene.slideCaptureDataUrl && (
                            <div className="mt-2.5 rounded-xl border border-slate-300 bg-slate-50 p-2 shadow-2xs">
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#1e3a5f]">
                                  <Camera className="w-3.5 h-3.5 text-amber-600" />
                                  ภาพแคปหน้าจอสไลด์ประกอบฉากที่ {scNum} (Slide {scPad} · 16:9)
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setZoomedSceneIdx(sIdx)}
                                    className="px-2 py-0.5 rounded bg-white hover:bg-slate-100 border border-slate-300 text-[10px] font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Maximize2 className="w-2.5 h-2.5" />
                                    ขยายดูสไลด์
                                  </button>
                                  <a
                                    href={scene.slideCaptureDataUrl}
                                    download={`${standardBaseName}_Slide_${scPad}.png`}
                                    className="px-2 py-0.5 rounded bg-[#1e3a5f] hover:bg-[#152a45] text-white text-[10px] font-bold inline-flex items-center gap-1"
                                  >
                                    <Download className="w-2.5 h-2.5" />
                                    บันทึก .png
                                  </a>
                                </div>
                              </div>
                              <img
                                src={scene.slideCaptureDataUrl}
                                alt={`Slide ${scPad} Screen Capture`}
                                onClick={() => setZoomedSceneIdx(sIdx)}
                                className="w-full max-w-[380px] aspect-video object-cover rounded-lg border border-slate-300 cursor-zoom-in shadow-2xs"
                              />
                            </div>
                          )}
                        </div>
                      </td>

                      {/* COLUMN 5: ข้อสังเกต/ข้อเสนอแนะ (จุดตรวจ / กำกับเสียง / จุดหยุด / ผู้ตรวจ) */}
                      <td className="p-3.5 border border-slate-300 align-top space-y-2.5">
                        {/* จุดตรวจ */}
                        <div>
                          <div className="font-bold text-slate-900">จุดตรวจ</div>
                          {viewMode === 'edit' ? (
                            <div className="space-y-1 mt-1">
                              <input
                                type="text"
                                value={scene.checkpointNote || ''}
                                onChange={(e) =>
                                  updateScene(safeClipIdx, sIdx, { checkpointNote: e.target.value })
                                }
                                placeholder="รายละเอียดจุดตรวจ"
                                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              />
                              <input
                                type="text"
                                value={scene.checkpointBadge || ''}
                                onChange={(e) =>
                                  updateScene(safeClipIdx, sIdx, {
                                    checkpointBadge: e.target.value,
                                  })
                                }
                                placeholder="[ป้ายจุดตรวจ]"
                                className="w-full px-2 py-1 text-xs font-bold border border-slate-300 rounded bg-white"
                              />
                            </div>
                          ) : (
                            <div className="text-slate-800 mt-0.5 leading-snug">
                              <div>{scene.checkpointNote}</div>
                              {scene.checkpointBadge && (
                                <div className="font-bold text-slate-900 mt-0.5">
                                  {scene.checkpointBadge}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* กำกับเสียง */}
                        <div>
                          <div className="font-bold text-slate-900">กำกับเสียง</div>
                          {viewMode === 'edit' ? (
                            <textarea
                              rows={3}
                              value={scene.voiceDirection || ''}
                              onChange={(e) =>
                                updateScene(safeClipIdx, sIdx, { voiceDirection: e.target.value })
                              }
                              className="mt-1 w-full p-1.5 text-xs border border-slate-300 rounded bg-white"
                            />
                          ) : (
                            <div className="text-slate-600 mt-0.5 leading-relaxed">
                              {scene.voiceDirection}
                            </div>
                          )}
                        </div>

                        {/* จุดหยุด */}
                        <div>
                          <div className="font-bold text-slate-900">จุดหยุด</div>
                          {viewMode === 'edit' ? (
                            <input
                              type="text"
                              value={scene.pauseCueNote || ''}
                              onChange={(e) =>
                                updateScene(safeClipIdx, sIdx, { pauseCueNote: e.target.value })
                              }
                              className="mt-1 w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                            />
                          ) : (
                            <div className="text-slate-600 mt-0.5 leading-snug">
                              {scene.pauseCueNote}
                            </div>
                          )}
                        </div>

                        {/* ผู้ตรวจ / ข้อสังเกตเพิ่มเติม */}
                        <div className="pt-1">
                          <div className="text-slate-500 text-[11px]">
                            ผู้ตรวจ / ข้อสังเกตเพิ่มเติม
                          </div>
                          <input
                            type="text"
                            value={scene.reviewerNote || ''}
                            onChange={(e) =>
                              updateScene(safeClipIdx, sIdx, { reviewerNote: e.target.value })
                            }
                            placeholder="........................................................"
                            className="mt-1 w-full border-b border-dotted border-slate-400 bg-transparent text-xs text-slate-700 focus:outline-none focus:border-[#1e3a5f] pb-0.5"
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ============================================================
         16:9 SLIDE SCREEN CAPTURE LIGHTBOX MODAL
         ============================================================ */}
      {zoomedSceneIdx !== null && activeClip && activeClip.storyboard[zoomedSceneIdx] && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomedSceneIdx(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#1e3a5f] text-white px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Camera className="w-5 h-5 text-amber-300" />
                <div>
                  <div className="text-sm font-bold">
                    ภาพแคปหน้าจอสไลด์ 16:9 — ภาพ {zoomedSceneIdx + 1} / Scene{' '}
                    {String(zoomedSceneIdx + 1).padStart(2, '0')} (
                    {activeClip.storyboard[zoomedSceneIdx].sceneCode || ''})
                  </div>
                  <div className="text-xs text-blue-100">
                    {activeClip.storyboard[zoomedSceneIdx].sceneTitle}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRecaptureSingleSlide(safeClipIdx, zoomedSceneIdx)}
                  className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  แคปสไลด์นี้ใหม่
                </button>
                {activeClip.storyboard[zoomedSceneIdx].slideCaptureDataUrl && (
                  <a
                    href={activeClip.storyboard[zoomedSceneIdx].slideCaptureDataUrl}
                    download={`${standardBaseName}_Slide_${String(
                      zoomedSceneIdx + 1
                    ).padStart(2, '0')}.png`}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    ดาวน์โหลด PNG (16:9)
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setZoomedSceneIdx(null)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 bg-slate-900 flex flex-col items-center">
              {activeClip.storyboard[zoomedSceneIdx].slideCaptureDataUrl && (
                <img
                  src={activeClip.storyboard[zoomedSceneIdx].slideCaptureDataUrl}
                  alt="Captured Slide 16:9 Full Preview"
                  className="w-full aspect-video object-contain rounded-xl border border-slate-700 shadow-lg"
                />
              )}
              <div className="mt-4 w-full bg-slate-800/90 rounded-xl p-3.5 text-xs text-slate-200 space-y-1 border border-slate-700">
                <div className="font-bold text-amber-300">
                  เสียงบรรยาย (HeyGen Script) สำหรับสไลด์นี้:
                </div>
                <p className="leading-relaxed">
                  {activeClip.storyboard[zoomedSceneIdx].narrationExcerpt}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
         STAGE 10 DEDICATED GOOGLE DRIVE SAVE & ARCHIVE PANEL
         ============================================================ */}
      <div
        ref={driveSectionRef}
        className="bg-white border-2 border-blue-200/90 rounded-2xl shadow-sm overflow-hidden scroll-mt-24"
      >
        {/* Header Bar */}
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                บันทึกงานขั้นตอนที่ 10 เข้า Google Drive (Storyboard + HeyGen + บทพูดทั้งหมด)
              </h3>
              <p className="text-xs text-slate-500">
                จัดเก็บเอกสาร Storyboard Version B พร้อมภาพแคปสไลด์, เอกสาร HeyGen ฉบับขยาย (Google Docs / TXT / CSV), เอกสารบทพูดบรรยาย (Google Docs / TXT), ภาพแคปสไลด์ PNG และไฟล์วิดีโอเข้าโฟลเดอร์ประจำสัปดาห์ (week{weekPad}) อัตโนมัติ
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {driveAccount && driveHasToken ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>เชื่อมต่อแล้ว: {driveAccount.email}</span>
              </span>
            ) : (
              onDriveSignIn && (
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
              )
            )}

            {onOpenDriveSettings && (
              <button
                type="button"
                onClick={onOpenDriveSettings}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>เปิดดูไฟล์ / ตั้งค่าโฟลเดอร์ Drive</span>
              </button>
            )}
          </div>
        </div>

        {/* Panel Body */}
        <div className="p-5 space-y-4">
          {/* Folder Path + Custom File Prefix + Slide Captures Toggle */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-4 space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <FolderOpen className="w-3.5 h-3.5 text-blue-700" />
                <span>โฟลเดอร์ปลายทางบน Google Drive</span>
              </label>
              <div className="border border-slate-200 bg-slate-50 rounded-lg px-3 py-2 text-xs text-slate-700 font-medium truncate">
                {driveTargetFolderPath}
              </div>
            </div>

            <div className="lg:col-span-4 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                คำนำหน้าชื่อไฟล์ (เว้นว่างเพื่อใช้ชื่อมาตรฐาน {standardBaseName})
              </label>
              <input
                type="text"
                value={driveCustomPrefix}
                onChange={(e) => setDriveCustomPrefix(e.target.value)}
                placeholder={standardBaseName}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="lg:col-span-4 space-y-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-950 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-1.5 w-full cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveAllClipsHeyGenInDrive}
                  onChange={(e) => setSaveAllClipsHeyGenInDrive(e.target.checked)}
                  className="rounded border-indigo-400 text-indigo-700 focus:ring-indigo-600"
                />
                <span>
                  บันทึกบทพูด HeyGen ครบทุกคลิปในสัปดาห์นี้ ({effectiveData.clips.length} คลิป)
                </span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 w-full cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSlideCapturesInDrive}
                  onChange={(e) => setIncludeSlideCapturesInDrive(e.target.checked)}
                  className="rounded border-amber-400 text-[#1e3a5f] focus:ring-[#1e3a5f]"
                />
                <span>
                  รวมไฟล์ภาพแคปสไลด์ 16:9 (.png) แยกโฟลเดอร์ย่อย ({capturedSlidesCount} ภาพ)
                </span>
              </label>
            </div>
          </div>

          {/* Primary 1-Click Package Save + HeyGen Bundle + Individual Save Actions */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => void handleStage10DriveUpload('full-package')}
              disabled={uploadingDrive || isGenerating || isCapturingSlides}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
            >
              {uploadingDrive ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4" />
              )}
              <span>
                {uploadingDrive
                  ? `กำลังบันทึกเข้า Drive (${driveUploadPercent}%)...`
                  : 'บันทึก Storyboard + HeyGen + บทพูดทั้งหมด เข้า Google Drive (ครบชุด)'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleStage10DriveUpload('heygen-bundle')}
              disabled={uploadingDrive || isGenerating || !activeClip}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>บันทึกชุด HeyGen + บทพูด ครบ 5 ไฟล์ (2 Docs + 2 TXT + CSV)</span>
            </button>

            <button
              type="button"
              onClick={() => void handleStage10DriveUpload('storyboard-gdoc')}
              disabled={uploadingDrive || isGenerating}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#1e3a5f] hover:bg-[#162c49] disabled:opacity-50 text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Storyboard Version B (Google Docs)</span>
            </button>

            <button
              type="button"
              onClick={() => void handleStage10DriveUpload('heygen-gdoc')}
              disabled={uploadingDrive || isGenerating || !activeClip}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 text-indigo-950 text-xs font-semibold transition-all cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>HeyGen ฉบับขยาย (Google Docs)</span>
            </button>

            <button
              type="button"
              onClick={() => void handleStage10DriveUpload('heygen-full-txt')}
              disabled={uploadingDrive || isGenerating || !activeClip}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-semibold transition-all cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#1e3a5f]" />
              <span>HeyGen ฉบับขยาย (.txt)</span>
            </button>

            <button
              type="button"
              onClick={() => void handleStage10DriveUpload('script-gdoc')}
              disabled={uploadingDrive || isGenerating || !activeClip}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100 disabled:opacity-50 text-teal-900 text-xs font-semibold transition-all cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>บทพูดบรรยาย (Google Docs)</span>
            </button>

            <button
              type="button"
              onClick={() => void handleStage10DriveUpload('heygen-script-txt')}
              disabled={uploadingDrive || isGenerating || !activeClip}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-900 text-xs font-semibold transition-all cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>เฉพาะบทพูด Script (.txt)</span>
            </button>

            <button
              type="button"
              onClick={() => void handleStage10DriveUpload('heygen-csv')}
              disabled={uploadingDrive || isGenerating || !activeClip}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-950 text-xs font-semibold transition-all cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>ตาราง HeyGen (.csv)</span>
            </button>

            <input
              ref={localDriveFilesInputRef}
              type="file"
              multiple
              accept="video/*,audio/*,image/*,.pdf,.doc,.docx,.ppt,.pptx,.txt,.csv,.srt,.vtt,.zip"
              onChange={(e) => {
                const picked = e.target.files ? Array.from(e.target.files) : [];
                e.target.value = '';
                if (picked.length > 0) {
                  void handleStage10DriveUpload('local-files', picked);
                }
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => localDriveFilesInputRef.current?.click()}
              disabled={uploadingDrive}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-blue-300 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 text-blue-900 text-xs font-semibold transition-all cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>อัปโหลดไฟล์วิดีโอ / สื่อที่ผลิตเสร็จแล้วเข้า Drive (หลายไฟล์)</span>
            </button>
          </div>

          {/* Live Upload Progress Bar */}
          {uploadingDrive && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-blue-900">
                <span className="flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                  {driveUploadStatus || 'กำลังบันทึกงานเข้า Google Drive...'}
                </span>
                <span className="font-mono">{driveUploadPercent}%</span>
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
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs font-semibold text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{driveUploadSuccessMsg}</span>
            </div>
          )}

          {driveUploadError && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{driveUploadError}</span>
            </div>
          )}

          {/* Saved Stage 10 Drive Records */}
          {stage10DriveRecords.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="text-xs font-bold text-slate-800">
                ไฟล์งานขั้นตอนที่ 10 สัปดาห์ที่ {weekNumber} ที่บันทึกไว้บน Google Drive แล้ว ({stage10DriveRecords.length} ไฟล์)
              </div>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {stage10DriveRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className="px-3.5 py-2.5 bg-white flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="font-semibold text-slate-900 truncate flex items-center gap-2">
                        <span className="truncate">{rec.name}</span>
                        <span
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 ${
                            rec.fileFormat === 'gdoc'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : rec.fileFormat === 'csv'
                                ? 'bg-amber-50 text-amber-900 border-amber-200'
                                : rec.fileFormat === 'txt'
                                  ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                  : 'bg-blue-50 text-blue-800 border-blue-200'
                          }`}
                        >
                          {rec.fileFormat === 'gdoc'
                            ? 'Google Docs'
                            : rec.fileFormat === 'csv'
                              ? 'CSV'
                              : rec.fileFormat === 'txt'
                                ? 'TXT'
                                : rec.fileFormat === 'media'
                                  ? 'ไฟล์สื่อ/วิดีโอ'
                                  : rec.fileFormat.toUpperCase()}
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
                      {onDeleteDriveRecord && (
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
                      )}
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
                ยืนยันการลบไฟล์ขั้นตอนที่ 10 บน Google Drive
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

      {/* ============================================================
         WEEKLY DELIVERABLE SUMMARY DASHBOARD (STAGE 5 - 10)
         ============================================================ */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
              <Award className="w-6 h-6" />
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider font-semibold text-emerald-300">
                Weekly Deliverable Summary Dashboard
              </span>
              <h3 className="text-lg font-bold">
                สรุปความพร้อมชุดสื่อการสอนประจำสัปดาห์ที่ {weekNumber}
              </h3>
            </div>
          </div>
          <div className="flex items-center gap-3 bg-white/10 px-4 py-2 rounded-xl border border-white/15">
            <span className="text-xs text-slate-300">ความคืบหน้าสัปดาห์ที่ {weekNumber}:</span>
            <span className="text-base font-bold text-emerald-300">
              {readyCount} / 6 ขั้นตอนพร้อมใช้งาน
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {weeklyDeliverables.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.stage}
                onClick={() => onJumpToStage(item.stage)}
                className={`text-left p-4 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${
                  item.ready
                    ? 'bg-white/10 border-emerald-400/30 hover:bg-white/15'
                    : 'bg-white/5 border-white/10 hover:bg-white/10 opacity-75'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    item.ready
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-white/10 text-slate-400'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-300">
                      ขั้นตอนที่ {item.displayStep}
                    </span>
                    {item.ready ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
                        <CheckCircle2 className="w-3 h-3" /> พร้อมใช้
                      </span>
                    ) : (
                      <span className="text-[10px] text-amber-300">รอสร้าง</span>
                    )}
                  </div>
                  <p className="text-sm font-bold text-white truncate mt-0.5">{item.title}</p>
                  <p className="text-xs text-slate-300 mt-1 truncate">{item.meta}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
