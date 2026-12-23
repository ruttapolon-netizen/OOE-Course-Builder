import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Diff,
  FileCheck2,
  History,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  StopCircle,
  Unlock,
  X,
} from 'lucide-react';
import type {
  SyllabusExtractedData,
  TextbookGeneratedData,
  TqfExtractedData,
} from '../types/document';
import type { Stage3MappingData, Stage6SlidesData } from '../types/studio';
import type {
  InstructorReviewHistoryEntry,
  InstructorReviewOptions,
  InstructorReviewReport,
  ReviewMode,
  ReviewScope,
  ReviewSeverity,
  ReviewStatus,
} from '../types/instructorReview';
import {
  applySelectedChangesWithLockProtection,
  checkSlideSyncWithDocument,
  computeDocumentContentHash,
  inferTargetDurationMinutes,
  rollbackDeckVersion,
  rollbackDocumentVersion,
} from '../utils/instructorReviewCore';
import { fetchApiJson, pollApiJob } from '../utils/apiClient';

export interface InstructorReviewPanelProps {
  context: 'stage5' | 'stage6';
  weekNumber: number;
  subtopicIndex?: number;
  tqfData: TqfExtractedData | null;
  syllabusData: SyllabusExtractedData | null;
  stage3Mapping?: Stage3MappingData | null;
  stage5Textbook: TextbookGeneratedData | null;
  stage6Slides?: Stage6SlidesData | null;
  onUpdateStage5Textbook?: (updated: TextbookGeneratedData) => void;
  onUpdateStage6Slides?: (updated: Stage6SlidesData) => void;
  onToggleSectionLock?: (sectionNumber: number) => void;
  externalTriggerCount?: number;
}

type ReportTab = 'alignment' | 'time' | 'issues' | 'changes' | 'confirmations' | 'history';

function getStatusBadgeStyle(status: ReviewStatus | 'DIRTY'): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'READY':
      return {
        label: 'พร้อมใช้',
        className: 'bg-emerald-100 text-emerald-900 border-emerald-300',
      };
    case 'NEEDS_FURTHER_REVIEW':
      return {
        label: 'ต้องตรวจเพิ่มเติม',
        className: 'bg-amber-100 text-amber-900 border-amber-300',
      };
    case 'NEEDS_USER_INPUT':
      return {
        label: 'รอข้อมูลจากผู้ใช้',
        className: 'bg-rose-100 text-rose-900 border-rose-300',
      };
    case 'DIRTY':
      return {
        label: 'ยังไม่ได้ตรวจหลังการแก้ไข',
        className: 'bg-orange-100 text-orange-900 border-orange-300',
      };
    case 'CANCELLED':
    default:
      return {
        label: 'ยกเลิกการตรวจแล้ว',
        className: 'bg-slate-100 text-slate-700 border-slate-300',
      };
  }
}

function getSeverityBadgeClass(severity: ReviewSeverity): string {
  if (severity === 'CRITICAL') return 'bg-red-100 text-red-800 border-red-200';
  if (severity === 'MAJOR') return 'bg-amber-100 text-amber-900 border-amber-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export const InstructorReviewPanel: React.FC<InstructorReviewPanelProps> = ({
  context,
  weekNumber,
  subtopicIndex = 0,
  tqfData,
  syllabusData,
  stage3Mapping = null,
  stage5Textbook,
  stage6Slides = null,
  onUpdateStage5Textbook,
  onUpdateStage6Slides,
  onToggleSectionLock,
  externalTriggerCount = 0,
}) => {
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [reportExpanded, setReportExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<ReportTab>('issues');

  // Review options state
  const [scope, setScope] = useState<ReviewScope>(
    context === 'stage6' ? 'slides_only' : 'full_document'
  );
  const [selectedSections, setSelectedSections] = useState<number[]>([]);
  const [mode, setMode] = useState<ReviewMode>('review_and_fix');
  const [maxRounds, setMaxRounds] = useState<number>(3);
  const [targetMinutes, setTargetMinutes] = useState<number>(() =>
    inferTargetDurationMinutes(stage5Textbook)
  );

  // Runtime job state (guards against duplicate runs & stale job overwrite)
  const [isRunning, setIsRunning] = useState(false);
  const [stageMessage, setStageMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [staleWarning, setStaleWarning] = useState<string | null>(null);

  const activeJobIdRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastTriggerRef = useRef<number>(externalTriggerCount);

  // Active report & change selection
  const [activeReport, setActiveReport] = useState<InstructorReviewReport | null>(null);
  const [selectedChangeIds, setSelectedChangeIds] = useState<string[]>([]);
  const [approvedLockedChangeIds, setApprovedLockedChangeIds] = useState<string[]>([]);
  const [decisionDone, setDecisionDone] = useState<
    'pending' | 'accepted_all' | 'accepted_partial' | 'rejected'
  >('pending');

  // Resolve current subtopic/document metadata
  const weekIdx = Math.max(0, weekNumber - 1);
  const activeSubRec =
    stage5Textbook?.weekRecords?.[weekIdx]?.subtopicRecords?.[subtopicIndex] ||
    stage5Textbook?.subtopicRecords?.[subtopicIndex] ||
    null;

  const activeSections = useMemo(
    () => (activeSubRec?.sections?.length ? activeSubRec.sections : stage5Textbook?.sections || []),
    [activeSubRec, stage5Textbook]
  );

  const activeBlueprintMd =
    activeSubRec?.blueprint?.blueprintMarkdown ??
    stage5Textbook?.blueprint?.blueprintMarkdown ??
    '';

  const currentDocVersion = activeSubRec?.documentVersion ?? stage5Textbook?.documentVersion ?? 1;
  const currentDocHash = useMemo(
    () =>
      activeSubRec?.documentContentHash ||
      stage5Textbook?.documentContentHash ||
      computeDocumentContentHash({
        blueprintMarkdown: activeBlueprintMd,
        sections: activeSections,
      }),
    [activeSubRec, stage5Textbook, activeBlueprintMd, activeSections]
  );

  const lockedSectionNumbers = useMemo(
    () =>
      Array.from(
        new Set([
          ...(stage5Textbook?.lockedSectionNumbers || []),
          ...(activeSubRec?.lockedSectionNumbers || []),
        ])
      ).sort((a, b) => a - b),
    [stage5Textbook, activeSubRec]
  );

  const userEditedSectionNumbers = useMemo(
    () =>
      Array.from(
        new Set([
          ...(stage5Textbook?.userEditedSectionNumbers || []),
          ...(activeSubRec?.userEditedSectionNumbers || []),
        ])
      ).sort((a, b) => a - b),
    [stage5Textbook, activeSubRec]
  );

  const versionHistory = useMemo(
    () => activeSubRec?.versionHistory || stage5Textbook?.versionHistory || [],
    [activeSubRec, stage5Textbook]
  );

  const deckVersionHistory = useMemo(
    () => stage6Slides?.deckVersionHistory || [],
    [stage6Slides]
  );

  const persistedHistory: InstructorReviewHistoryEntry[] = useMemo(() => {
    const docHist =
      activeSubRec?.instructorReviewHistory || stage5Textbook?.instructorReviewHistory || [];
    const slideHist = stage6Slides?.instructorReviewHistory || [];
    const combined = context === 'stage6' && slideHist.length > 0 ? slideHist : docHist.length > 0 ? docHist : slideHist;
    return [...combined].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [activeSubRec, stage5Textbook, stage6Slides, context]);

  // Load latest persisted report when switching week/subtopic
  useEffect(() => {
    if (persistedHistory.length > 0 && !activeReport) {
      const latest = persistedHistory[0];
      setActiveReport(latest.report);
      setDecisionDone(latest.decision || 'pending');
    }
  }, [persistedHistory, activeReport]);

  // Reset activeReport when week or subtopic changes
  useEffect(() => {
    setActiveReport(persistedHistory[0]?.report || null);
    setDecisionDone(persistedHistory[0]?.decision || 'pending');
    setErrorMessage(null);
    setStaleWarning(null);
    setTargetMinutes(inferTargetDurationMinutes(stage5Textbook));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekNumber, subtopicIndex]);

  // Support external trigger button from parent toolbar
  useEffect(() => {
    if (externalTriggerCount !== lastTriggerRef.current) {
      lastTriggerRef.current = externalTriggerCount;
      if (!isRunning) {
        setOptionsOpen(true);
      }
    }
  }, [externalTriggerCount, isRunning]);

  // Detect manual edit AFTER last review ("ยังไม่ได้ตรวจหลังการแก้ไข")
  const isDirtyAfterManualEdit = useMemo(() => {
    if (!stage5Textbook) return false;
    const lastEditAt = activeSubRec?.lastManualEditAt || stage5Textbook.lastManualEditAt;
    const lastRevAt = activeSubRec?.latestReviewAt || stage5Textbook.latestReviewAt;
    const lastRevVer = activeSubRec?.latestReviewDocVersion || stage5Textbook.latestReviewDocVersion;
    if (lastEditAt && lastRevAt && Date.parse(lastEditAt) > Date.parse(lastRevAt)) {
      return true;
    }
    if (lastRevVer !== undefined && currentDocVersion > lastRevVer) {
      return true;
    }
    if (activeReport && activeReport.baseDocumentHash !== currentDocHash && decisionDone === 'pending') {
      return true;
    }
    return false;
  }, [stage5Textbook, activeSubRec, currentDocVersion, activeReport, currentDocHash, decisionDone]);

  // Slide out-of-sync detection
  const slideSyncStatus = useMemo(
    () => checkSlideSyncWithDocument(stage5Textbook, stage6Slides),
    [stage5Textbook, stage6Slides]
  );

  const hasReviewableContent =
    activeSections.length > 0 || Boolean(activeBlueprintMd.trim()) || Boolean(stage6Slides?.slides?.length);

  const persistHistoryEntry = (
    entry: InstructorReviewHistoryEntry,
    updatedDocOverride?: TextbookGeneratedData,
    updatedSlidesOverride?: Stage6SlidesData | null
  ) => {
    const targetDoc = updatedDocOverride || stage5Textbook;
    if (targetDoc && onUpdateStage5Textbook) {
      const prevHist =
        targetDoc.weekRecords?.[weekIdx]?.subtopicRecords?.[subtopicIndex]?.instructorReviewHistory ||
        targetDoc.instructorReviewHistory ||
        [];
      const nextHist = [
        entry,
        ...prevHist.filter((h) => h.reportId !== entry.reportId),
      ].slice(0, 12);

      const nextWeekRecords = targetDoc.weekRecords
        ? {
            ...targetDoc.weekRecords,
            [weekIdx]: targetDoc.weekRecords[weekIdx]
              ? {
                  ...targetDoc.weekRecords[weekIdx],
                  subtopicRecords: {
                    ...targetDoc.weekRecords[weekIdx].subtopicRecords,
                    ...(targetDoc.weekRecords[weekIdx].subtopicRecords[subtopicIndex]
                      ? {
                          [subtopicIndex]: {
                            ...targetDoc.weekRecords[weekIdx].subtopicRecords[subtopicIndex],
                            instructorReviewHistory: nextHist,
                            latestReviewAt: entry.createdAt,
                            latestReviewDocVersion:
                              entry.appliedVersion ??
                              targetDoc.weekRecords[weekIdx].subtopicRecords[subtopicIndex]
                                .documentVersion ??
                              targetDoc.documentVersion ??
                              1,
                          },
                        }
                      : {}),
                  },
                }
              : targetDoc.weekRecords[weekIdx],
          }
        : undefined;

      onUpdateStage5Textbook({
        ...targetDoc,
        weekRecords: nextWeekRecords,
        subtopicRecords: nextWeekRecords?.[weekIdx]?.subtopicRecords ?? targetDoc.subtopicRecords,
        instructorReviewHistory: nextHist,
        latestReviewAt: entry.createdAt,
        latestReviewDocVersion: entry.appliedVersion ?? targetDoc.documentVersion ?? 1,
      });
    }

    const targetSlides = updatedSlidesOverride !== undefined ? updatedSlidesOverride : stage6Slides;
    if (targetSlides && onUpdateStage6Slides && (context === 'stage6' || updatedSlidesOverride)) {
      const prevSlideHist = targetSlides.instructorReviewHistory || [];
      const nextSlideHist = [
        entry,
        ...prevSlideHist.filter((h) => h.reportId !== entry.reportId),
      ].slice(0, 10);
      onUpdateStage6Slides({
        ...targetSlides,
        instructorReviewHistory: nextSlideHist,
      });
    }
  };

  const startReviewRun = async (customOptions?: Partial<InstructorReviewOptions>) => {
    // Prevent duplicate concurrent runs
    if (isRunning) return;
    if (!hasReviewableContent) {
      setErrorMessage('ยังไม่มีเนื้อหาเอกสารขั้นตอนที่ 5 หรือสไลด์ขั้นตอนที่ 6 สำหรับตรวจสอบ');
      return;
    }

    const runOptions: InstructorReviewOptions = {
      scope: customOptions?.scope ?? scope,
      selectedSectionNumbers:
        (customOptions?.scope ?? scope) === 'selected_sections'
          ? customOptions?.selectedSectionNumbers ??
            (selectedSections.length > 0
              ? selectedSections
              : activeSections.slice(0, 1).map((s) => s.number))
          : undefined,
      affectedSlideIds: customOptions?.affectedSlideIds,
      mode: customOptions?.mode ?? mode,
      maxRounds: customOptions?.maxRounds ?? maxRounds,
      targetDurationMinutes: customOptions?.targetDurationMinutes ?? targetMinutes,
    };

    const startDocVersion = currentDocVersion;
    const startDocHash = currentDocHash;

    setOptionsOpen(false);
    setErrorMessage(null);
    setNoticeMessage(null);
    setStaleWarning(null);
    setIsRunning(true);
    setReportExpanded(true);
    setStageMessage('กำลังส่งเอกสารให้ "อาจารย์ผู้ตรวจและปรับปรุงเนื้อหา"...');

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const startResp = await fetchApiJson<{
        jobId: string;
        status: string;
        stage: string;
      }>(
        '/api/studio/instructor-review',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tqfData,
            syllabusData,
            stage3Mapping,
            stage5Textbook,
            stage6Slides,
            weekNumber,
            subtopicIndex,
            options: runOptions,
          }),
        },
        'ไม่สามารถเริ่มงานตรวจสอบเนื้อหาได้'
      );

      activeJobIdRef.current = startResp.jobId;
      if (startResp.stage) setStageMessage(startResp.stage);

      const polled = await pollApiJob<InstructorReviewReport>(startResp.jobId, {
        fallbackError: 'เกิดข้อผิดพลาดระหว่างตรวจสอบและปรับปรุงเนื้อหา',
        maxPolls: 260,
        intervalMs: 1200,
        signal: controller.signal,
        onStageUpdate: (stage) => {
          if (activeJobIdRef.current === startResp.jobId) {
            setStageMessage(stage);
          }
        },
      });

      // Stale jobId / documentVersion guard: never overwrite if another job started or doc changed
      if (activeJobIdRef.current !== startResp.jobId) {
        return;
      }

      const report = polled.data;
      setActiveReport(report);
      setSelectedChangeIds(
        report.changes.filter((c) => !c.blockedByLock).map((c) => c.id)
      );
      setApprovedLockedChangeIds([]);
      setDecisionDone(report.changes.length > 0 ? 'pending' : 'accepted_all');
      setActiveTab(report.changes.length > 0 ? 'changes' : 'issues');

      if (
        report.baseDocumentVersion !== startDocVersion ||
        report.baseDocumentHash !== startDocHash
      ) {
        setStaleWarning(
          'เอกสารมีการเปลี่ยนแปลงระหว่างที่ระบบกำลังตรวจ กรุณาตรวจสอบ Diff อย่างละเอียดก่อนกดยอมรับ หรือสั่งตรวจใหม่อีกครั้ง'
        );
      }

      const historyEntry: InstructorReviewHistoryEntry = {
        reportId: report.reportId,
        createdAt: report.completedAt || new Date().toISOString(),
        status: report.status,
        statusLabel: report.statusLabel,
        roundsExecuted: report.roundsExecuted,
        beforeCounts: report.beforeCounts,
        afterCounts: report.afterCounts,
        baseDocumentVersion: report.baseDocumentVersion,
        decision: report.changes.length > 0 ? 'pending' : 'accepted_all',
        report,
      };
      persistHistoryEntry(historyEntry);

      setNoticeMessage(
        `ตรวจเสร็จสิ้น (${report.statusLabel}) ใน ${report.roundsExecuted} รอบ — ${report.stopReason}`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'เกิดข้อผิดพลาดระหว่างตรวจเนื้อหา (เอกสารเดิมของคุณยังคงปลอดภัยครบถ้วน)';
      if (!controller.signal.aborted) {
        setErrorMessage(msg);
      } else {
        setNoticeMessage('ยกเลิกการตรวจสอบและปรับปรุงเนื้อหาแล้ว (ไม่มีการเปลี่ยนแปลงเอกสารเดิม)');
      }
    } finally {
      activeJobIdRef.current = null;
      abortControllerRef.current = null;
      setIsRunning(false);
      setStageMessage('');
    }
  };

  const handleCancelReview = async () => {
    const jobId = activeJobIdRef.current;
    abortControllerRef.current?.abort();
    if (jobId) {
      try {
        await fetch(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, {
          method: 'POST',
          credentials: 'include',
        });
      } catch {
        // Ignore network errors during cancel
      }
    }
    setIsRunning(false);
    setStageMessage('');
    setNoticeMessage('ยกเลิกงานตรวจที่กำลังทำอยู่แล้ว (ข้อมูลเอกสารเดิมไม่ถูกเปลี่ยนแปลง)');
  };

  const handleApplyChanges = (applyMode: 'all' | 'selected') => {
    if (!activeReport) return;

    // Guard against stale document version before overwriting
    if (
      activeReport.baseDocumentVersion !== currentDocVersion ||
      activeReport.baseDocumentHash !== currentDocHash
    ) {
      setStaleWarning(
        `ไม่สามารถนำผลจากเอกสาร v${activeReport.baseDocumentVersion} มาทับเอกสารปัจจุบัน v${currentDocVersion} ได้โดยตรง เนื่องจากเอกสารมีการแก้ไขใหม่แล้ว กรุณากด "ตรวจสอบและปรับปรุงอีกครั้ง" บนฉบับล่าสุด`
      );
      return;
    }

    const idsToApply =
      applyMode === 'all'
        ? [
            ...activeReport.changes.filter((c) => !c.blockedByLock).map((c) => c.id),
            ...approvedLockedChangeIds,
          ]
        : Array.from(new Set([...selectedChangeIds, ...approvedLockedChangeIds]));

    if (idsToApply.length === 0) {
      setErrorMessage('กรุณาเลือกรายการแก้ไขอย่างน้อย 1 รายการก่อนกดยอมรับ');
      return;
    }

    if (!stage5Textbook && stage6Slides && onUpdateStage6Slides) {
      // Slides-only case when Stage 5 doc doesn't exist
      const slideChanges = activeReport.changes.filter(
        (c) => c.targetType === 'slide' && idsToApply.includes(c.id) && c.afterSlide
      );
      if (slideChanges.length > 0) {
        const nextSlides = stage6Slides.slides.map((sl) => {
          const match = slideChanges.find(
            (c) => c.slideId === sl.id || c.slideNumber === sl.slideNumber
          );
          return match?.afterSlide ? { ...sl, ...match.afterSlide } : sl;
        });
        const prevDeckVer = stage6Slides.deckVersion ?? 1;
        const nextDeck: Stage6SlidesData = {
          ...stage6Slides,
          slides: nextSlides,
          deckVersion: prevDeckVer + 1,
          deckVersionHistory: [
            ...(stage6Slides.deckVersionHistory || []).filter((h) => h.version !== prevDeckVer),
            {
              version: prevDeckVer,
              savedAt: new Date().toISOString(),
              reason: `สำรองสไลด์ก่อนอัปเดตเป็น v${prevDeckVer + 1}`,
              slides: stage6Slides.slides.map((s) => ({ ...s })),
            },
          ].slice(-10),
        };
        onUpdateStage6Slides(nextDeck);
        setDecisionDone(applyMode === 'all' ? 'accepted_all' : 'accepted_partial');
        setNoticeMessage(`นำการปรับปรุงสไลด์ไปใช้แล้ว ${slideChanges.length} หน้า (v${prevDeckVer + 1})`);
      }
      return;
    }

    if (!stage5Textbook) return;

    const result = applySelectedChangesWithLockProtection({
      currentDoc: stage5Textbook,
      currentSlides: stage6Slides,
      report: activeReport,
      selectedChangeIds: idsToApply,
      allowLockedOverrideIds: approvedLockedChangeIds,
      reason:
        applyMode === 'all'
          ? 'ยอมรับผลปรับปรุงทั้งหมดจากอาจารย์ผู้ตรวจ'
          : `ยอมรับผลปรับปรุงบางรายการ (${idsToApply.length} รายการ)`,
    });

    const decisionVal = applyMode === 'all' ? 'accepted_all' : 'accepted_partial';
    const updatedEntry: InstructorReviewHistoryEntry = {
      reportId: activeReport.reportId,
      createdAt: activeReport.completedAt || new Date().toISOString(),
      status: activeReport.status,
      statusLabel: activeReport.statusLabel,
      roundsExecuted: activeReport.roundsExecuted,
      beforeCounts: activeReport.beforeCounts,
      afterCounts: activeReport.afterCounts,
      baseDocumentVersion: activeReport.baseDocumentVersion,
      appliedVersion: result.newDocumentVersion,
      decision: decisionVal,
      report: activeReport,
    };

    if (result.updatedSlides && result.updatedSlides !== stage6Slides && onUpdateStage6Slides) {
      onUpdateStage6Slides(result.updatedSlides);
    }
    persistHistoryEntry(updatedEntry, result.updatedDoc, result.updatedSlides);

    setDecisionDone(decisionVal);
    setErrorMessage(null);
    setStaleWarning(null);
    const blockedNote =
      result.blockedProposals.length > 0
        ? ` (ข้ามส่วนที่ถูกล็อก ${result.blockedProposals.length} รายการตามการตั้งค่าป้องกัน)`
        : '';
    setNoticeMessage(
      `บันทึกการปรับปรุง ${result.appliedChangeIds.length} รายการเรียบร้อยแล้ว → เอกสารเวอร์ชัน v${result.newDocumentVersion}${
        result.newDeckVersion && result.updatedSlides !== stage6Slides
          ? ` · สไลด์ v${result.newDeckVersion}`
          : ''
      }${blockedNote}`
    );
  };

  const handleRejectChanges = () => {
    if (!activeReport) return;
    setDecisionDone('rejected');
    const updatedEntry: InstructorReviewHistoryEntry = {
      reportId: activeReport.reportId,
      createdAt: activeReport.completedAt || new Date().toISOString(),
      status: activeReport.status,
      statusLabel: activeReport.statusLabel,
      roundsExecuted: activeReport.roundsExecuted,
      beforeCounts: activeReport.beforeCounts,
      afterCounts: activeReport.afterCounts,
      baseDocumentVersion: activeReport.baseDocumentVersion,
      decision: 'rejected',
      report: activeReport,
    };
    persistHistoryEntry(updatedEntry);
    setNoticeMessage('ยกเลิกการนำผลปรับปรุงรอบนี้ไปใช้แล้ว เอกสารเดิมยังคงเหมือนเดิม');
  };

  const handleRollbackDoc = (targetVersion: number) => {
    if (!stage5Textbook || !onUpdateStage5Textbook) return;
    const restored = rollbackDocumentVersion(stage5Textbook, targetVersion);
    if (!restored) return;
    onUpdateStage5Textbook(restored);
    setNoticeMessage(
      `ย้อนกลับเนื้อหาจากเวอร์ชัน v${targetVersion} เรียบร้อยแล้ว (บันทึกเป็นเวอร์ชันปัจจุบัน v${restored.documentVersion} โดยยังคงประวัติทุกเวอร์ชันไว้)`
    );
  };

  const handleRollbackDeck = (targetVersion: number) => {
    if (!stage6Slides || !onUpdateStage6Slides) return;
    const restored = rollbackDeckVersion(stage6Slides, targetVersion);
    if (!restored) return;
    onUpdateStage6Slides(restored);
    setNoticeMessage(
      `ย้อนกลับสไลด์จากเวอร์ชัน v${targetVersion} เรียบร้อยแล้ว (สไลด์ปัจจุบัน v${restored.deckVersion})`
    );
  };

  const effectiveBadge = isDirtyAfterManualEdit
    ? getStatusBadgeStyle('DIRTY')
    : activeReport
      ? getStatusBadgeStyle(activeReport.status)
      : null;

  return (
    <section className="bg-white border border-indigo-200 rounded-xl shadow-xs overflow-hidden no-print">
      {/* Header Bar */}
      <div className="px-4 py-3.5 bg-gradient-to-r from-indigo-50/90 via-slate-50 to-white border-b border-indigo-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-indigo-700 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900">
              อาจารย์ผู้ตรวจและปรับปรุงเนื้อหา (Constructive Alignment &amp; Quality Audit)
            </h3>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
              {context === 'stage6'
                ? `สไลด์ v${stage6Slides?.deckVersion ?? 1}`
                : `เอกสาร v${currentDocVersion}`}
            </span>
            {effectiveBadge && (
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded border ${effectiveBadge.className}`}
              >
                {effectiveBadge.label}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600">
            ตรวจความสอดคล้อง CLO / LO / SLO, หัวข้อต้องสอน, ลำดับการเรียนรู้, เวลาสอนจริงคำนวณด้วยโค้ด, อ้างอิง และความพร้อมใช้ — แก้ไขเฉพาะจุดและตรวจซ้ำอัตโนมัติ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isRunning ? (
            <button
              type="button"
              onClick={() => void handleCancelReview()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer shadow-xs"
            >
              <StopCircle className="w-4 h-4" />
              <span>ยกเลิกการตรวจ</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!hasReviewableContent}
              onClick={() => setOptionsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 rounded-lg cursor-pointer shadow-xs"
            >
              <Sparkles className="w-4 h-4" />
              <span>ตรวจสอบและปรับปรุงอีกครั้ง</span>
            </button>
          )}

          {activeReport && (
            <button
              type="button"
              onClick={() => setReportExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <span>{reportExpanded ? 'ซ่อนรายงาน' : 'ดูรายงานการตรวจ'}</span>
              {reportExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Slide Out-of-Sync Warning Banner */}
      {slideSyncStatus.hasSlides && slideSyncStatus.isOutOfSync && (
        <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-start gap-2 text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">สไลด์ไม่ตรงกับเอกสารฉบับล่าสุด</div>
              <div className="text-amber-800">{slideSyncStatus.reason}</div>
            </div>
          </div>
          <button
            type="button"
            disabled={isRunning}
            onClick={() =>
              void startReviewRun({
                scope: 'slides_only',
                affectedSlideIds: slideSyncStatus.affectedSlideIds,
                mode: 'review_and_fix',
                maxRounds: 2,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>
              ปรับเฉพาะสไลด์ที่เกี่ยวข้อง ({slideSyncStatus.affectedSlideNumbers.length} หน้า)
            </span>
          </button>
        </div>
      )}

      {/* Running Progress Bar */}
      {isRunning && (
        <div className="px-4 py-3 bg-indigo-50/70 border-b border-indigo-200 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-indigo-950 font-medium">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-700 shrink-0" />
            <span>{stageMessage || 'กำลังตรวจสอบและปรับปรุงเนื้อหา...'}</span>
          </div>
          <span className="text-[11px] text-indigo-700 font-semibold whitespace-nowrap">
            กำลังทำงาน (ล็อกปุ่มกันส่งซ้ำ)
          </span>
        </div>
      )}

      {/* Error / Stale / Success Banners */}
      {errorMessage && (
        <div className="px-4 py-2.5 bg-red-50 border-b border-red-200 flex items-center justify-between gap-2 text-xs text-red-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-red-600 hover:text-red-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {staleWarning && (
        <div className="px-4 py-2.5 bg-orange-50 border-b border-orange-200 flex items-center justify-between gap-2 text-xs text-orange-900">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 text-orange-600" />
            <span>{staleWarning}</span>
          </div>
          <button
            type="button"
            onClick={() => setStaleWarning(null)}
            className="text-orange-700 hover:text-orange-950 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {noticeMessage && (
        <div className="px-4 py-2.5 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-2 text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            <span>{noticeMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setNoticeMessage(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Pre-Run Options Modal / Drawer */}
      {optionsOpen && (
        <div className="p-4 bg-slate-50 border-b border-indigo-200 space-y-4 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
              <SlidersHorizontal className="w-4 h-4 text-indigo-700" />
              <span>ตั้งค่าก่อนเริ่ม "ตรวจสอบและปรับปรุงอีกครั้ง"</span>
            </div>
            <button
              type="button"
              onClick={() => setOptionsOpen(false)}
              className="text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Scope */}
            <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-2">
              <div className="font-bold text-slate-800">1. ขอบเขตการตรวจ</div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name={`review-scope-${context}`}
                  checked={scope === 'full_document'}
                  onChange={() => setScope('full_document')}
                />
                <span>ทั้งเอกสาร (ขั้นตอนที่ 5)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name={`review-scope-${context}`}
                  checked={scope === 'selected_sections'}
                  onChange={() => {
                    setScope('selected_sections');
                    if (selectedSections.length === 0 && activeSections.length > 0) {
                      setSelectedSections([activeSections[0].number]);
                    }
                  }}
                />
                <span>เฉพาะหัวข้อ/ส่วนที่เลือก</span>
              </label>
              <label
                className={`flex items-center gap-2 ${
                  stage6Slides?.slides?.length ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'
                }`}
              >
                <input
                  type="radio"
                  name={`review-scope-${context}`}
                  disabled={!stage6Slides?.slides?.length}
                  checked={scope === 'slides_only'}
                  onChange={() => setScope('slides_only')}
                />
                <span>เฉพาะสไลด์ (ขั้นตอนที่ 6)</span>
              </label>
              <label
                className={`flex items-center gap-2 ${
                  stage6Slides?.slides?.length ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'
                }`}
              >
                <input
                  type="radio"
                  name={`review-scope-${context}`}
                  disabled={!stage6Slides?.slides?.length}
                  checked={scope === 'document_and_slides'}
                  onChange={() => setScope('document_and_slides')}
                />
                <span>ทั้งเอกสารและสไลด์</span>
              </label>
            </div>

            {/* Mode */}
            <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-2">
              <div className="font-bold text-slate-800">2. โหมดการทำงาน</div>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="radio"
                  name={`review-mode-${context}`}
                  checked={mode === 'review_and_fix'}
                  onChange={() => setMode('review_and_fix')}
                  className="mt-0.5"
                />
                <span>
                  <strong>ตรวจและแก้ไขอัตโนมัติ</strong>
                  <span className="block text-[11px] text-slate-500">
                    แก้เฉพาะส่วนที่มีปัญหาแล้วตรวจซ้ำ (ยังไม่ทับจนกว่าคุณจะกดยอมรับ)
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="radio"
                  name={`review-mode-${context}`}
                  checked={mode === 'review_only'}
                  onChange={() => setMode('review_only')}
                  className="mt-0.5"
                />
                <span>
                  <strong>ตรวจอย่างเดียว</strong>
                  <span className="block text-[11px] text-slate-500">
                    ออกรายงานประเมินความสอดคล้องและจุดบกพร่องโดยไม่แก้ข้อความ
                  </span>
                </span>
              </label>
            </div>

            {/* Max rounds & Duration */}
            <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-2.5">
              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  3. จำนวนรอบตรวจซ้ำสูงสุด (ค่าเริ่มต้น 3)
                </label>
                <select
                  value={maxRounds}
                  onChange={(e) => setMaxRounds(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-slate-900"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      สูงสุด {n} รอบ
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  4. เวลาสอนเป้าหมายไม่รวมพัก (นาที)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={15}
                    max={480}
                    step={5}
                    value={targetMinutes}
                    onChange={(e) => setTargetMinutes(Math.max(15, Number(e.target.value) || 90))}
                    className="w-24 px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-slate-900 font-mono"
                  />
                  {[90, 120, 180].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTargetMinutes(preset)}
                      className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                        targetMinutes === preset
                          ? 'bg-indigo-100 border-indigo-400 text-indigo-900'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  เกณฑ์ผ่าน: {targetMinutes}–{Math.round(targetMinutes * 1.1)} นาที (คำนวณด้วยโค้ดจริง)
                </div>
              </div>
            </div>

            {/* Section lock & selective sections */}
            <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-2">
              <div className="font-bold text-slate-800">
                5. ป้องกันส่วนที่ล็อก / เลือกหัวข้อ
              </div>
              {activeSections.length === 0 ? (
                <div className="text-[11px] text-slate-500">ไม่มีส่วนเนื้อหาเอกสารขั้นตอนที่ 5</div>
              ) : (
                <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                  {activeSections.map((sec) => {
                    const isLocked = lockedSectionNumbers.includes(sec.number);
                    const isUserEdited = userEditedSectionNumbers.includes(sec.number);
                    const isSelected = selectedSections.includes(sec.number);
                    return (
                      <div
                        key={sec.number}
                        className="flex items-center justify-between gap-1.5 text-[11px]"
                      >
                        <label className="flex items-center gap-1.5 truncate cursor-pointer">
                          {scope === 'selected_sections' && (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() =>
                                setSelectedSections((prev) =>
                                  prev.includes(sec.number)
                                    ? prev.filter((n) => n !== sec.number)
                                    : [...prev, sec.number]
                                )
                              }
                            />
                          )}
                          <span className="truncate">
                            ส่วนที่ {sec.number}: {sec.title}
                          </span>
                        </label>
                        <div className="flex items-center gap-1 shrink-0">
                          {isUserEdited && (
                            <span
                              title="ผู้ใช้แก้ไขส่วนนี้ด้วยตนเอง ระบบจะไม่เขียนทับอัตโนมัติ"
                              className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px]"
                            >
                              แก้เอง
                            </span>
                          )}
                          {onToggleSectionLock && (
                            <button
                              type="button"
                              onClick={() => onToggleSectionLock(sec.number)}
                              title={
                                isLocked
                                  ? 'ปลดล็อกส่วนนี้'
                                  : 'ล็อกส่วนนี้เพื่อไม่ให้ AI เขียนทับอัตโนมัติ'
                              }
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                                isLocked
                                  ? 'bg-amber-100 border-amber-300 text-amber-900'
                                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {isLocked ? (
                                <>
                                  <Lock className="w-2.5 h-2.5" />
                                  <span>ล็อก</span>
                                </>
                              ) : (
                                <>
                                  <Unlock className="w-2.5 h-2.5" />
                                  <span>ปกติ</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setOptionsOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              ปิด
            </button>
            <button
              type="button"
              onClick={() => void startReviewRun()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg cursor-pointer shadow-xs"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>เริ่มตรวจสอบเดี๋ยวนี้</span>
            </button>
          </div>
        </div>
      )}

      {/* Version Rollback Bar (when previous versions exist) */}
      {(versionHistory.length > 0 || deckVersionHistory.length > 0) && (
        <div className="px-4 py-2 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-2 text-slate-700 font-medium">
            <History className="w-3.5 h-3.5 text-slate-500" />
            <span>ประวัติเวอร์ชันที่สำรองไว้ (ย้อนกลับได้ทุกเวอร์ชัน):</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {versionHistory.map((vh) => (
              <button
                key={`doc-v-${vh.version}`}
                type="button"
                onClick={() => handleRollbackDoc(vh.version)}
                title={`${vh.reason} (${new Date(vh.savedAt).toLocaleString('th-TH')})`}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-slate-300 text-slate-700 hover:bg-indigo-50 hover:border-indigo-300 hover:text-indigo-900 font-mono cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>ย้อนกลับเอกสาร v{vh.version}</span>
              </button>
            ))}
            {deckVersionHistory.map((dh) => (
              <button
                key={`deck-v-${dh.version}`}
                type="button"
                onClick={() => handleRollbackDeck(dh.version)}
                title={`${dh.reason} (${new Date(dh.savedAt).toLocaleString('th-TH')})`}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-teal-300 text-teal-800 hover:bg-teal-50 font-mono cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>ย้อนกลับสไลด์ v{dh.version}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Full Review Report ("รายงานการตรวจ") */}
      {activeReport && reportExpanded && (
        <div className="p-4 space-y-4 text-xs">
          {/* 1. Summary Metrics: Status, Rounds, Before vs After Severity */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1">
              <div className="text-[11px] font-semibold text-slate-500">
                สถานะผลการตรวจ &amp; เหตุผลที่หยุด
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-2.5 py-0.5 rounded border font-bold text-xs ${
                    getStatusBadgeStyle(activeReport.status).className
                  }`}
                >
                  {activeReport.statusLabel}
                </span>
                <span className="text-[11px] font-mono text-slate-600">
                  ตรวจ {activeReport.roundsExecuted}/{activeReport.maxRounds} รอบ
                </span>
              </div>
              <div className="text-[11px] text-slate-700 leading-relaxed">
                {activeReport.stopReason}
              </div>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500">
                จำนวนประเด็นแยกตามระดับความรุนแรง (ก่อน → หลัง)
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono">
                <span className="px-2 py-0.5 rounded bg-red-100 text-red-900 border border-red-200">
                  CRITICAL: {activeReport.beforeCounts.critical} → {activeReport.afterCounts.critical}
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200">
                  MAJOR: {activeReport.beforeCounts.major} → {activeReport.afterCounts.major}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                  MINOR: {activeReport.beforeCounts.minor} → {activeReport.afterCounts.minor}
                </span>
              </div>
              {activeReport.sloNotice && (
                <div className="text-[11px] text-amber-800 font-medium">
                  ⚠ {activeReport.sloNotice}
                </div>
              )}
            </div>

            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1">
              <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                <span>เวลาการสอนจริง (คำนวณด้วยโค้ด)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold font-mono text-slate-900">
                  {activeReport.timeAudit.totalMinutes} นาที
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                    activeReport.timeAudit.status === 'pass'
                      ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                      : 'bg-red-100 text-red-900 border-red-300'
                  }`}
                >
                  {activeReport.timeAudit.status === 'pass' ? 'ผ่านเกณฑ์' : 'ไม่ผ่านเกณฑ์'}
                </span>
              </div>
              <div className="text-[11px] text-slate-600">
                เกณฑ์: {activeReport.timeAudit.minAllowedMinutes}–
                {activeReport.timeAudit.maxAllowedMinutes} นาที
              </div>
            </div>
          </div>

          {/* Pending Decision Action Bar (Accept All / Accept Selected / Reject) */}
          {activeReport.changes.length > 0 && decisionDone === 'pending' && (
            <div className="p-3.5 rounded-lg bg-indigo-50 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="font-bold text-indigo-950 flex items-center gap-1.5">
                  <Diff className="w-4 h-4 text-indigo-700" />
                  <span>
                    พบข้อเสนอปรับปรุงเนื้อหา {activeReport.changes.length} รายการ (เลือกแล้ว{' '}
                    {selectedChangeIds.length + approvedLockedChangeIds.length} รายการ)
                  </span>
                </div>
                <div className="text-[11px] text-indigo-800">
                  กรุณาตรวจเปรียบเทียบก่อน-หลังในแท็บ &ldquo;รายการแก้ไข&rdquo; แล้วเลือกยอมรับทั้งหมด ยอมรับบางรายการ หรือย้อนกลับ (ระบบจะสร้างเวอร์ชันใหม่ให้โดยไม่ลบเวอร์ชันเดิม)
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleApplyChanges('all')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>ยอมรับทั้งหมด</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyChanges('selected')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-bold cursor-pointer"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  <span>
                    ยอมรับบางรายการ ({selectedChangeIds.length + approvedLockedChangeIds.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleRejectChanges}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>ย้อนกลับ</span>
                </button>
              </div>
            </div>
          )}

          {/* Report Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2">
            {(
              [
                {
                  id: 'issues',
                  label: `ประเด็นปัญหา (${activeReport.issues.length})`,
                },
                {
                  id: 'alignment',
                  label: `ตาราง Alignment (${activeReport.alignmentMatrix.length})`,
                },
                {
                  id: 'time',
                  label: `ตารางเวลา (${activeReport.timeAudit.rows.length})`,
                },
                {
                  id: 'changes',
                  label: `รายการแก้ไข / Diff (${activeReport.changes.length})`,
                },
                {
                  id: 'confirmations',
                  label: `รายการต้องยืนยัน (${activeReport.userConfirmations.length})`,
                },
                {
                  id: 'history',
                  label: `ประวัติการตรวจ (${persistedHistory.length})`,
                },
              ] as Array<{ id: ReportTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-indigo-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* TAB 1: Alignment Table */}
          {activeTab === 'alignment' && (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 text-slate-800 text-[11px]">
                  <tr>
                    <th className="p-2.5 border-b border-slate-200">CLO</th>
                    <th className="p-2.5 border-b border-slate-200">SLO</th>
                    <th className="p-2.5 border-b border-slate-200">LO</th>
                    <th className="p-2.5 border-b border-slate-200">หัวข้อเนื้อหา</th>
                    <th className="p-2.5 border-b border-slate-200">กิจกรรม</th>
                    <th className="p-2.5 border-b border-slate-200">การประเมิน</th>
                    <th className="p-2.5 border-b border-slate-200">สถานะ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-[11px]">
                  {activeReport.alignmentMatrix.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-4 text-center text-slate-500">
                        ไม่พบข้อมูล LO/CLO สำหรับสร้างตาราง Alignment
                      </td>
                    </tr>
                  ) : (
                    activeReport.alignmentMatrix.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/60 align-top">
                        <td className="p-2.5 text-slate-800 max-w-[160px]">{row.clo}</td>
                        <td className="p-2.5 text-slate-700 max-w-[160px]">{row.slo}</td>
                        <td className="p-2.5 font-medium text-slate-900 max-w-[180px]">{row.lo}</td>
                        <td className="p-2.5 text-slate-700">{row.contentTopics}</td>
                        <td className="p-2.5 text-slate-700">{row.activity}</td>
                        <td className="p-2.5 text-slate-700">{row.assessment}</td>
                        <td className="p-2.5 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded border font-semibold ${
                              row.status === 'aligned'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                : row.status === 'partial'
                                  ? 'bg-amber-100 text-amber-900 border-amber-200'
                                  : 'bg-red-100 text-red-800 border-red-200'
                            }`}
                          >
                            {row.status === 'aligned'
                              ? 'สอดคล้องครบ'
                              : row.status === 'partial'
                                ? 'ขาดกิจกรรม'
                                : row.status === 'mismatch'
                                  ? 'Bloom ไม่ตรง'
                                  : 'ขาดเนื้อหา/ประเมิน'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 2: Teaching Time Table */}
          {activeTab === 'time' && (
            <div className="space-y-2.5">
              <div
                className={`p-3 rounded-lg border text-xs font-medium ${
                  activeReport.timeAudit.status === 'pass'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                {activeReport.timeAudit.summary}
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-100 text-slate-800 text-[11px]">
                    <tr>
                      <th className="p-2.5 border-b border-slate-200">ช่วงการสอน</th>
                      <th className="p-2.5 border-b border-slate-200">เวลา (นาที)</th>
                      <th className="p-2.5 border-b border-slate-200">เนื้อหา</th>
                      <th className="p-2.5 border-b border-slate-200">กิจกรรม</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-[11px]">
                    {activeReport.timeAudit.rows.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-4 text-center text-slate-500">
                          ไม่พบแถวตารางแบ่งเวลาการสอนใน Blueprint หรือเอกสาร
                        </td>
                      </tr>
                    ) : (
                      activeReport.timeAudit.rows.map((slot, idx) => (
                        <tr
                          key={idx}
                          className={slot.isBreak ? 'bg-slate-50 text-slate-500 italic' : ''}
                        >
                          <td className="p-2.5 font-medium text-slate-900">
                            {slot.phase} {slot.isBreak ? '(พัก - ไม่รวมในเวลาสอน)' : ''}
                          </td>
                          <td className="p-2.5 font-mono font-semibold">{slot.minutes} นาที</td>
                          <td className="p-2.5 text-slate-700">{slot.content}</td>
                          <td className="p-2.5 text-slate-700">{slot.activity}</td>
                        </tr>
                      ))
                    )}
                    <tr className="bg-slate-100 font-bold text-slate-900">
                      <td className="p-2.5">รวมเวลาสอนจริง (ไม่รวมพัก)</td>
                      <td className="p-2.5 font-mono">{activeReport.timeAudit.totalMinutes} นาที</td>
                      <td colSpan={2} className="p-2.5">
                        เกณฑ์ที่ยอมรับได้: {activeReport.timeAudit.minAllowedMinutes}–
                        {activeReport.timeAudit.maxAllowedMinutes} นาที
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: Issues Table */}
          {activeTab === 'issues' && (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 text-slate-800 text-[11px]">
                  <tr>
                    <th className="p-2.5 border-b border-slate-200">ตำแหน่ง</th>
                    <th className="p-2.5 border-b border-slate-200">ระดับ</th>
                    <th className="p-2.5 border-b border-slate-200">ปัญหา &amp; หลักฐาน</th>
                    <th className="p-2.5 border-b border-slate-200">เหตุผล</th>
                    <th className="p-2.5 border-b border-slate-200">สิ่งที่แก้</th>
                    <th className="p-2.5 border-b border-slate-200">สถานะ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-[11px]">
                  {activeReport.issues.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-4 text-center text-emerald-700 font-semibold">
                        ไม่พบข้อบกพร่อง — เอกสารผ่านเกณฑ์พร้อมใช้แล้ว
                      </td>
                    </tr>
                  ) : (
                    activeReport.issues.map((iss) => (
                      <tr key={iss.id} className="hover:bg-slate-50/60 align-top">
                        <td className="p-2.5 font-medium text-slate-900 whitespace-nowrap">
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 mr-1">
                            เกณฑ์ {iss.criterion}
                          </span>
                          {iss.location}
                        </td>
                        <td className="p-2.5 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded border font-bold text-[10px] ${getSeverityBadgeClass(
                              iss.severity
                            )}`}
                          >
                            {iss.severity}
                          </span>
                        </td>
                        <td className="p-2.5 text-slate-900 space-y-1">
                          <div className="font-semibold">{iss.problem}</div>
                          {iss.evidence && (
                            <div className="text-[10px] text-slate-500">
                              หลักฐาน: {iss.evidence}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 text-slate-700">{iss.reason}</td>
                        <td className="p-2.5 text-slate-700">{iss.fixApplied || '-'}</td>
                        <td className="p-2.5 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              iss.status === 'fixed'
                                ? 'bg-emerald-100 text-emerald-800'
                                : iss.status === 'proposed_for_user'
                                  ? 'bg-blue-100 text-blue-800'
                                  : iss.status === 'needs_user_decision'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {iss.status === 'fixed'
                              ? 'แก้ไขแล้ว'
                              : iss.status === 'proposed_for_user'
                                ? 'เสนอให้ยืนยัน'
                                : iss.status === 'needs_user_decision'
                                  ? 'รอผู้สอนตัดสินใจ'
                                  : 'รอแก้ไข'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 4: Change Log (Before vs After Diff) */}
          {activeTab === 'changes' && (
            <div className="space-y-3">
              {activeReport.changes.length === 0 ? (
                <div className="p-4 text-center text-slate-500 border border-slate-200 rounded-lg">
                  ยังไม่มีรายการแก้ไขข้อความในรอบการตรวจนี้
                </div>
              ) : (
                activeReport.changes.map((chg) => {
                  const isLocked = chg.blockedByLock;
                  const isChecked = isLocked
                    ? approvedLockedChangeIds.includes(chg.id)
                    : selectedChangeIds.includes(chg.id);

                  return (
                    <div
                      key={chg.id}
                      className={`border rounded-lg overflow-hidden ${
                        isLocked ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={decisionDone !== 'pending'}
                            checked={isChecked}
                            onChange={() => {
                              if (isLocked) {
                                setApprovedLockedChangeIds((prev) =>
                                  prev.includes(chg.id)
                                    ? prev.filter((id) => id !== chg.id)
                                    : [...prev, chg.id]
                                );
                              } else {
                                setSelectedChangeIds((prev) =>
                                  prev.includes(chg.id)
                                    ? prev.filter((id) => id !== chg.id)
                                    : [...prev, chg.id]
                                );
                              }
                            }}
                          />
                          <span className="font-bold text-slate-900">{chg.title}</span>
                          <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-mono">
                            เกณฑ์ {chg.criterion}
                          </span>
                          {isLocked && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                              <Lock className="w-3 h-3" />
                              ส่วนที่ถูกล็อก/แก้เอง (ติ๊กเพื่อยืนยันนำข้อเสนอไปใช้)
                            </span>
                          )}
                        </label>
                        <span className="text-[11px] text-slate-600">{chg.summary}</span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
                        <div className="p-3 bg-rose-50/30">
                          <div className="text-[10px] font-bold text-rose-800 uppercase mb-1">
                            ก่อนแก้ไข (Before)
                          </div>
                          <pre className="whitespace-pre-wrap font-sans text-[11px] text-slate-700 max-h-56 overflow-y-auto leading-relaxed">
                            {chg.beforeText || '(เพิ่มส่วนใหม่)'}
                          </pre>
                        </div>
                        <div className="p-3 bg-emerald-50/30">
                          <div className="text-[10px] font-bold text-emerald-800 uppercase mb-1">
                            หลังแก้ไข (After)
                          </div>
                          <pre className="whitespace-pre-wrap font-sans text-[11px] text-slate-900 max-h-56 overflow-y-auto leading-relaxed">
                            {chg.afterText}
                          </pre>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 5: Instructor Confirmations / Decisions */}
          {activeTab === 'confirmations' && (
            <div className="space-y-2.5">
              {activeReport.userConfirmations.length === 0 ? (
                <div className="p-4 text-center text-emerald-700 border border-emerald-200 bg-emerald-50/50 rounded-lg font-medium">
                  ไม่มีรายการที่ต้องรอผู้สอนยืนยันหรือตัดสินใจเพิ่มเติม
                </div>
              ) : (
                activeReport.userConfirmations.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-lg border border-amber-200 bg-amber-50/50 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-amber-950">{item.title}</span>
                      {item.aiProposalTag && (
                        <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200 text-[10px] font-bold">
                          {item.aiProposalTag}
                        </span>
                      )}
                    </div>
                    <p className="text-slate-700 leading-relaxed">{item.description}</p>
                    {item.aiProposal && (
                      <div className="p-2.5 rounded bg-white border border-slate-200 text-[11px] text-slate-800 whitespace-pre-wrap max-h-40 overflow-y-auto">
                        {item.aiProposal}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 6: Review History */}
          {activeTab === 'history' && (
            <div className="space-y-2">
              {persistedHistory.length === 0 ? (
                <div className="p-4 text-center text-slate-500 border border-slate-200 rounded-lg">
                  ยังไม่มีประวัติการตรวจก่อนหน้า
                </div>
              ) : (
                persistedHistory.map((h) => {
                  const isCurrent = activeReport?.reportId === h.reportId;
                  return (
                    <div
                      key={h.reportId}
                      className={`p-3 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                        isCurrent
                          ? 'bg-indigo-50/70 border-indigo-300'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                              getStatusBadgeStyle(h.status).className
                            }`}
                          >
                            {h.statusLabel}
                          </span>
                          <span className="font-mono text-[11px] text-slate-600">
                            {new Date(h.createdAt).toLocaleString('th-TH')}
                          </span>
                          <span className="text-[11px] text-slate-600">
                            เอกสาร v{h.baseDocumentVersion}
                            {h.appliedVersion ? ` → v${h.appliedVersion}` : ''} · {h.roundsExecuted}{' '}
                            รอบ
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 font-mono">
                          CRITICAL {h.beforeCounts.critical}→{h.afterCounts.critical} · MAJOR{' '}
                          {h.beforeCounts.major}→{h.afterCounts.major} · MINOR{' '}
                          {h.beforeCounts.minor}→{h.afterCounts.minor}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveReport(h.report);
                          setDecisionDone(h.decision || 'accepted_all');
                          setActiveTab('issues');
                        }}
                        className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-indigo-50 text-xs font-semibold text-slate-800 cursor-pointer shrink-0"
                      >
                        {isCurrent ? 'กำลังดูรายการนี้' : 'เปิดดูรายงานนี้'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Round-by-Round Audit Trail */}
          {activeReport.roundHistory.length > 0 && (
            <div className="pt-2 border-t border-slate-200">
              <div className="text-[11px] font-bold text-slate-700 mb-1.5">
                สรุปรายรอบการตรวจซ้ำ:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {activeReport.roundHistory.map((rh) => (
                  <div
                    key={rh.round}
                    className="p-2.5 rounded-md bg-slate-50 border border-slate-200 text-[11px] space-y-0.5"
                  >
                    <div className="font-bold text-slate-900">รอบที่ {rh.round}</div>
                    <div className="text-slate-600">{rh.note}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
