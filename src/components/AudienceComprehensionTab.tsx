import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileText,
  FileUp,
  History,
  Info,
  Layers,
  Loader2,
  MessageSquare,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Square,
  Table2,
  Users,
  X,
} from 'lucide-react';
import type {
  AlignmentStatus,
  AudienceComprehensionPersistedState,
  AudienceEvaluateResponse,
  AudienceReviseResponse,
  AudienceSlideDraft,
  AudienceVersionSnapshot,
  LearnerSimulationEntry,
  PriorKnowledgeLevel,
  TargetAudienceProfile,
  WorkflowPhase,
} from '../types/audienceComprehension';
import type {
  SyllabusExtractedData,
  TextbookGeneratedData,
  TqfExtractedData,
} from '../types/document';
import type { Stage3MappingData, Stage6SlidesData } from '../types/studio';
import { fetchApiJson, fileToBase64, pollApiJob } from '../utils/apiClient';
import { buildAudienceComprehensionDocxBlob } from '../utils/audienceCheckDocxExport';
import {
  applyAudienceDraftsToStage6Slides,
  buildAudienceStorageKey,
  computeSlideLineDiff,
  convertStage6SlidesToDrafts,
  DEFAULT_TARGET_AUDIENCE,
  evaluateComprehensionGate,
  getMissingInputFields,
  MAX_AUDIENCE_ROUNDS,
  parseOutcomeLines,
  parseSlidesFromDelimitedText,
  serializeSlidesToDelimitedText,
  trimVersionsForStorage,
} from '../utils/audienceComprehensionCore';

type ResultSubTab = 'simulation' | 'alignment' | 'diff' | 'reeval' | 'history';

interface AudienceComprehensionTabProps {
  courseLabel: string;
  weekNumber: number;
  weekTopic: string;
  stage6Slides: Stage6SlidesData | null;
  stage5Textbook?: TextbookGeneratedData | null;
  tqfData?: TqfExtractedData | null;
  syllabusData?: SyllabusExtractedData | null;
  stage3Mapping?: Stage3MappingData | null;
  /** Increment to immediately import current Stage 6 slides + outcomes into this tab */
  importTriggerCount?: number;
  onApplyRevisedSlidesToStage6: (updated: Stage6SlidesData) => void;
}

const PRIOR_KNOWLEDGE_OPTIONS: PriorKnowledgeLevel[] = ['ไม่มี', 'พื้นฐาน', 'ปานกลาง', 'ดี'];

function scoreCellClasses(score: number): string {
  if (score < 3) return 'bg-red-100 text-red-900 border-red-300 hover:bg-red-200';
  if (score < 4) return 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200';
  return 'bg-emerald-100 text-emerald-900 border-emerald-300 hover:bg-emerald-200';
}

function alignmentBadge(status: AlignmentStatus): { label: string; className: string } {
  if (status === 'aligned') {
    return {
      label: '✅ สอดคล้อง',
      className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  if (status === 'bloom_mismatch') {
    return {
      label: '⚠️ ระดับ Bloom ไม่ตรง',
      className: 'bg-amber-50 text-amber-900 border-amber-300',
    };
  }
  return {
    label: '🔸 สไลด์ที่ไม่เกี่ยวกับผลลัพธ์ใดเลย',
    className: 'bg-orange-50 text-orange-800 border-orange-200',
  };
}

function extractDefaultOutcomes(params: {
  weekNumber: number;
  tqfData?: TqfExtractedData | null;
  syllabusData?: SyllabusExtractedData | null;
  stage3Mapping?: Stage3MappingData | null;
}): { cloText: string; loText: string; sloText: string } {
  const { weekNumber, tqfData, syllabusData, stage3Mapping } = params;

  const weekMap = stage3Mapping?.mappings?.find((m) => m.weekNumber === weekNumber);
  const sylWeek = syllabusData?.weeklySchedule?.[weekNumber - 1];
  const tqfWeek = tqfData?.teachingAndAssessmentPlan?.weeklyPlan?.[weekNumber - 1];

  const cloLines: string[] = [];
  if (tqfData?.aimsAndObjectives?.clos?.length) {
    for (const c of tqfData.aimsAndObjectives.clos) {
      const line = `${c.code ? `${c.code}: ` : ''}${c.description || ''}`.trim();
      if (line) cloLines.push(line);
    }
  } else if (weekMap?.cloItems?.length) {
    cloLines.push(...weekMap.cloItems);
  }

  const loLines: string[] = [];
  if (weekMap?.loItems?.length) {
    for (const l of weekMap.loItems) {
      if (l?.trim() && !loLines.includes(l.trim())) loLines.push(l.trim());
    }
  }
  if (sylWeek?.learningOutcomes?.length) {
    for (const l of sylWeek.learningOutcomes) {
      if (l?.trim() && !loLines.includes(l.trim())) loLines.push(l.trim());
    }
  }
  if (tqfWeek?.learningOutcomes?.length) {
    for (const l of tqfWeek.learningOutcomes) {
      if (l?.trim() && !loLines.includes(l.trim())) loLines.push(l.trim());
    }
  }

  const sloLines: string[] = [];
  if (weekMap?.sloItems?.length) {
    for (const s of weekMap.sloItems) {
      if (s?.trim() && !sloLines.includes(s.trim())) sloLines.push(s.trim());
    }
  }
  if (sylWeek?.subtopicEntries?.length) {
    for (const sub of sylWeek.subtopicEntries) {
      for (const s of sub.slos || []) {
        if (s?.trim() && !sloLines.includes(s.trim())) sloLines.push(s.trim());
      }
    }
  }

  return {
    cloText: cloLines.join('\n'),
    loText: loLines.join('\n'),
    sloText: sloLines.join('\n'),
  };
}

function extractSlidesFromStage5Textbook(textbook: TextbookGeneratedData): string {
  const sections = textbook.sections || [];
  if (sections.length === 0) return '';
  return sections
    .map((sec, idx) => {
      const heading = sec.title || `หัวข้อที่ ${idx + 1}`;
      const rawLines = (sec.markdown || '')
        .replace(/[#*_`]/g, '')
        .split(/\r?\n/)
        .map((l: string) => l.trim())
        .filter((l: string) => l.length > 0);
      const previewBullets = rawLines.slice(0, 6).map((l: string) => `- ${l.slice(0, 140)}`);
      const rest = rawLines.slice(6, 14).join(' ');
      return [
        `สไลด์ที่ ${idx + 1}: ${heading}`,
        ...previewBullets,
        rest ? `บันทึกผู้สอน: ${rest.slice(0, 500)}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n---\n\n');
}

function buildAudienceFromStage6(
  stage6Slides: Stage6SlidesData | null,
  tqfData?: TqfExtractedData | null
): TargetAudienceProfile {
  const cfg = stage6Slides?.designConfig;
  const program = tqfData?.programName || tqfData?.campusOrFaculty || '';
  return {
    gradeOrYear: cfg?.audience
      ? `นักศึกษาระดับอุดมศึกษา (กลุ่ม ${cfg.audience})`
      : DEFAULT_TARGET_AUDIENCE.gradeOrYear,
    major: program || DEFAULT_TARGET_AUDIENCE.major,
    priorKnowledge: 'พื้นฐาน',
    languageSkill: cfg?.languageStyle
      ? cfg.languageStyle.slice(0, 120)
      : DEFAULT_TARGET_AUDIENCE.languageSkill,
    additionalNotes: cfg?.audienceCustomRequirements || '',
  };
}

export const AudienceComprehensionTab: React.FC<AudienceComprehensionTabProps> = ({
  courseLabel,
  weekNumber,
  weekTopic,
  stage6Slides,
  stage5Textbook,
  tqfData,
  syllabusData,
  stage3Mapping,
  importTriggerCount = 0,
  onApplyRevisedSlidesToStage6,
}) => {
  const storageKey = useMemo(
    () => buildAudienceStorageKey(courseLabel, weekNumber),
    [courseLabel, weekNumber]
  );

  // Inputs
  const [audience, setAudience] = useState<TargetAudienceProfile>(() =>
    buildAudienceFromStage6(stage6Slides, tqfData)
  );
  const [cloText, setCloText] = useState('');
  const [loText, setLoText] = useState('');
  const [sloText, setSloText] = useState('');
  const [rawSlidesText, setRawSlidesText] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [sourceSlideIds, setSourceSlideIds] = useState<string[]>([]);

  // Version & workflow state
  const [versions, setVersions] = useState<AudienceVersionSnapshot[]>([]);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [baselineVersionId, setBaselineVersionId] = useState<string | null>(null);
  const [resultSubTab, setResultSubTab] = useState<ResultSubTab>('simulation');

  // Execution state
  const [isRunning, setIsRunning] = useState(false);
  const [phase, setPhase] = useState<WorkflowPhase>('idle');
  const [currentRound, setCurrentRound] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [pdfExtracting, setPdfExtracting] = useState(false);

  // Think-aloud detail selection
  const [selectedThinkAloud, setSelectedThinkAloud] = useState<{
    slideNo: number;
    slideTitle: string;
    learner: LearnerSimulationEntry;
  } | null>(null);

  // "🔄 แก้ไขปรับตามกลุ่มเป้าหมาย" modal state
  const [refineModalOpen, setRefineModalOpen] = useState(false);
  const [refineScope, setRefineScope] = useState<'full' | 'single-slide'>('full');
  const [refineTargetSlideNo, setRefineTargetSlideNo] = useState<number | undefined>(undefined);
  const [refineAudienceDraft, setRefineAudienceDraft] = useState<TargetAudienceProfile>(audience);
  const [refineFeedback, setRefineFeedback] = useState('');

  // Confirm apply-back modal
  const [confirmApplyBackOpen, setConfirmApplyBackOpen] = useState(false);

  // Last runnable action for "ลองใหม่" button
  const lastActionRef = useRef<(() => Promise<void>) | null>(null);
  const stopRequestedRef = useRef(false);
  const activeJobIdRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const lastImportTriggerRef = useRef(0);
  const hydratedKeyRef = useRef<string>('');

  // Hydrate from localStorage when course/week changes
  useEffect(() => {
    if (hydratedKeyRef.current === storageKey) return;
    hydratedKeyRef.current = storageKey;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AudienceComprehensionPersistedState>;
        if (parsed.audience) setAudience(parsed.audience);
        if (typeof parsed.cloText === 'string') setCloText(parsed.cloText);
        if (typeof parsed.loText === 'string') setLoText(parsed.loText);
        if (typeof parsed.sloText === 'string') setSloText(parsed.sloText);
        if (typeof parsed.rawSlidesText === 'string') setRawSlidesText(parsed.rawSlidesText);
        if (typeof parsed.sourceLabel === 'string') setSourceLabel(parsed.sourceLabel);
        if (Array.isArray(parsed.sourceSlideIds)) setSourceSlideIds(parsed.sourceSlideIds);
        if (Array.isArray(parsed.versions)) setVersions(parsed.versions);
        setActiveVersionId(parsed.activeVersionId || null);
        setBaselineVersionId(parsed.baselineVersionId || null);
        return;
      }
    } catch {
      // Ignore corrupt localStorage entry
    }

    // Seed defaults from current project docs if no saved state yet
    const defaults = extractDefaultOutcomes({ weekNumber, tqfData, syllabusData, stage3Mapping });
    setAudience(buildAudienceFromStage6(stage6Slides, tqfData));
    setCloText(defaults.cloText);
    setLoText(defaults.loText);
    setSloText(defaults.sloText);
    if (stage6Slides?.slides?.length) {
      const converted = convertStage6SlidesToDrafts(stage6Slides);
      setRawSlidesText(converted.delimitedText);
      setSourceSlideIds(converted.sourceSlideIds);
      setSourceLabel(`ดึงอัตโนมัติจากสไลด์สัปดาห์ที่ ${weekNumber} (${converted.drafts.length} หน้า)`);
    } else {
      setRawSlidesText('');
      setSourceSlideIds([]);
      setSourceLabel('');
    }
    setVersions([]);
    setActiveVersionId(null);
    setBaselineVersionId(null);
  }, [storageKey, weekNumber, tqfData, syllabusData, stage3Mapping, stage6Slides]);

  // Persist inputs + version history into localStorage
  useEffect(() => {
    if (hydratedKeyRef.current !== storageKey) return;
    try {
      const payload: AudienceComprehensionPersistedState = {
        audience,
        cloText,
        loText,
        sloText,
        rawSlidesText,
        sourceLabel,
        sourceSlideIds,
        versions: trimVersionsForStorage(versions, 12),
        activeVersionId,
        baselineVersionId,
        updatedAt: new Date().toISOString(),
      };
      localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [
    storageKey,
    audience,
    cloText,
    loText,
    sloText,
    rawSlidesText,
    sourceLabel,
    sourceSlideIds,
    versions,
    activeVersionId,
    baselineVersionId,
  ]);

  const handleImportFromStage6 = useCallback(() => {
    if (!stage6Slides?.slides?.length) {
      setErrorMessage('ยังไม่มีสไลด์ในขั้นตอนที่ 6 สำหรับสัปดาห์นี้ กรุณาสร้างสไลด์ก่อน หรืออัปโหลด PDF / วางข้อความเอง');
      return;
    }
    const converted = convertStage6SlidesToDrafts(stage6Slides);
    setRawSlidesText(converted.delimitedText);
    setSourceSlideIds(converted.sourceSlideIds);
    setSourceLabel(`ดึงจากสไลด์ขั้นตอนที่ 6 สัปดาห์ที่ ${weekNumber} (${converted.drafts.length} หน้า)`);

    const defaults = extractDefaultOutcomes({ weekNumber, tqfData, syllabusData, stage3Mapping });
    if (!cloText.trim() && defaults.cloText) setCloText(defaults.cloText);
    if (!loText.trim() && defaults.loText) setLoText(defaults.loText);
    if (!sloText.trim() && defaults.sloText) setSloText(defaults.sloText);
    setAudience((prev) => {
      const built = buildAudienceFromStage6(stage6Slides, tqfData);
      return {
        ...built,
        gradeOrYear: prev.gradeOrYear || built.gradeOrYear,
        major: prev.major || built.major,
        priorKnowledge: prev.priorKnowledge || built.priorKnowledge,
        languageSkill: prev.languageSkill || built.languageSkill,
      };
    });
    setErrorMessage(null);
    setInfoNotice(`นำเข้าสไลด์ขั้นตอนที่ 6 จำนวน ${converted.drafts.length} หน้าเรียบร้อยแล้ว พร้อมกด "▶ เริ่มตรวจสอบ"`);
  }, [stage6Slides, weekNumber, tqfData, syllabusData, stage3Mapping, cloText, loText, sloText]);

  const handleImportFromStage5 = useCallback(() => {
    if (!stage5Textbook?.sections?.length) {
      setErrorMessage('ยังไม่มีเอกสารประกอบการสอนจากขั้นตอนที่ 5 สำหรับสัปดาห์นี้');
      return;
    }
    const text = extractSlidesFromStage5Textbook(stage5Textbook);
    setRawSlidesText(text);
    setSourceSlideIds([]);
    setSourceLabel(`ดึงจากเอกสารขั้นตอนที่ 5 สัปดาห์ที่ ${weekNumber} (${stage5Textbook.sections.length} ส่วน)`);
    const defaults = extractDefaultOutcomes({ weekNumber, tqfData, syllabusData, stage3Mapping });
    if (!cloText.trim() && defaults.cloText) setCloText(defaults.cloText);
    if (!loText.trim() && defaults.loText) setLoText(defaults.loText);
    if (!sloText.trim() && defaults.sloText) setSloText(defaults.sloText);
    setErrorMessage(null);
    setInfoNotice(`นำเข้าเนื้อหาจากเอกสารขั้นตอนที่ 5 เรียบร้อยแล้ว`);
  }, [stage5Textbook, weekNumber, tqfData, syllabusData, stage3Mapping, cloText, loText, sloText]);

  // Respond to external "ส่งเนื้อหานี้ไปตรวจสอบ" trigger from Stage 6 header
  useEffect(() => {
    if (importTriggerCount > 0 && importTriggerCount !== lastImportTriggerRef.current) {
      lastImportTriggerRef.current = importTriggerCount;
      if (stage6Slides?.slides?.length) {
        handleImportFromStage6();
      } else if (stage5Textbook?.sections?.length) {
        handleImportFromStage5();
      }
    }
  }, [importTriggerCount, stage6Slides, stage5Textbook, handleImportFromStage6, handleImportFromStage5]);

  const parsedSlidesPreview = useMemo(
    () => parseSlidesFromDelimitedText(rawSlidesText, sourceSlideIds),
    [rawSlidesText, sourceSlideIds]
  );

  const missingFields = useMemo(
    () =>
      getMissingInputFields({
        audience,
        cloText,
        loText,
        sloText,
        rawSlidesText,
      }),
    [audience, cloText, loText, sloText, rawSlidesText]
  );

  const activeVersion = useMemo(
    () => versions.find((v) => v.id === activeVersionId) || versions[versions.length - 1] || null,
    [versions, activeVersionId]
  );

  const baselineVersion = useMemo(
    () => versions.find((v) => v.id === baselineVersionId) || versions[0] || null,
    [versions, baselineVersionId]
  );

  // Helper to run an async studio job with cancellation support
  const runAsyncEndpoint = useCallback(
    async <T,>(
      url: string,
      payload: Record<string, unknown>,
      fallbackError: string
    ): Promise<T> => {
      if (stopRequestedRef.current) {
        throw new Error('USER_CANCELLED');
      }
      const started = await fetchApiJson<{ jobId: string; stage?: string }>(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        fallbackError
      );
      activeJobIdRef.current = started.jobId;
      if (started.stage) setStatusMessage(started.stage);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const polled = await pollApiJob<T>(started.jobId, {
          fallbackError,
          maxPolls: 300,
          intervalMs: 1200,
          signal: controller.signal,
          onStageUpdate: (st: string) => {
            if (st) setStatusMessage(st);
          },
        });
        return polled.data;
      } catch (err) {
        if (stopRequestedRef.current || controller.signal.aborted) {
          throw new Error('USER_CANCELLED');
        }
        throw err;
      } finally {
        activeJobIdRef.current = null;
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    []
  );

  const handleStopWorkflow = useCallback(() => {
    stopRequestedRef.current = true;
    setStatusMessage('กำลังหยุดการทำงาน...');
    abortControllerRef.current?.abort();
    if (activeJobIdRef.current) {
      const jobId = activeJobIdRef.current;
      void fetch(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' }).catch(() => {});
    }
  }, []);

  // Upload PDF -> inline data extraction
  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setErrorMessage('กรุณาเลือกไฟล์ PDF (.pdf) เท่านั้น');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setErrorMessage('ไฟล์ PDF มีขนาดใหญ่เกิน 20 MB');
      return;
    }

    stopRequestedRef.current = false;
    setPdfExtracting(true);
    setIsRunning(true);
    setPhase('extract_pdf');
    setErrorMessage(null);
    setInfoNotice(null);
    setStatusMessage(`กำลังอ่านไฟล์ PDF "${file.name}" และแยกเป็นรายสไลด์...`);

    try {
      const base64 = await fileToBase64(file);
      const res = await runAsyncEndpoint<{ slides: AudienceSlideDraft[]; modelUsed: string }>(
        '/api/studio/stage6-audience/extract-pdf',
        { fileBase64: base64, fileName: file.name },
        'เกิดข้อผิดพลาดในการอ่านไฟล์ PDF'
      );
      const delimited = serializeSlidesToDelimitedText(res.slides);
      setRawSlidesText(delimited);
      setSourceSlideIds([]);
      setSourceLabel(`อัปโหลดจากไฟล์ PDF: ${file.name} (${res.slides.length} หน้า)`);
      setInfoNotice(`แยกข้อความจากไฟล์ PDF "${file.name}" ได้ทั้งหมด ${res.slides.length} สไลด์เรียบร้อยแล้ว`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'USER_CANCELLED') {
        setInfoNotice('หยุดการอ่านไฟล์ PDF แล้ว');
      } else {
        setErrorMessage(msg || 'ไม่สามารถแยกข้อความจากไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setPdfExtracting(false);
      setIsRunning(false);
      setPhase('idle');
      setStatusMessage('');
    }
  };

  // CORE WORKFLOW: Full Start Check (Step 1 -> Step 4, then loop Step 2 -> 3 -> 4 up to 3 rounds)
  const executeFullCheck = useCallback(async () => {
    const clos = parseOutcomeLines(cloText);
    const los = parseOutcomeLines(loText);
    const slos = parseOutcomeLines(sloText);
    const initialSlides = parseSlidesFromDelimitedText(rawSlidesText, sourceSlideIds);
    if (initialSlides.length === 0) return;

    stopRequestedRef.current = false;
    setIsRunning(true);
    setErrorMessage(null);
    setInfoNotice(null);
    setCurrentRound(1);
    setPhase('evaluate_initial');
    setStatusMessage('รอบที่ 1/3 — ขั้นที่ 1: กำลังจำลองผู้เรียน A/B/C และตรวจ Alignment Matrix...');

    let nextVersionNum = versions.length + 1;
    const appendVersion = (snap: AudienceVersionSnapshot, isBaseline = false) => {
      setVersions((prev) => [...prev, snap]);
      setActiveVersionId(snap.id);
      if (isBaseline) setBaselineVersionId(snap.id);
    };

    try {
      // STEP 1: Initial Evaluate (fresh)
      const eval1 = await runAsyncEndpoint<{
        evaluation: AudienceEvaluateResponse;
        modelUsed: string;
      }>(
        '/api/studio/stage6-audience/evaluate',
        { audience, clos, los, slos, slides: initialSlides },
        'เกิดข้อผิดพลาดระหว่างจำลองผู้เรียนกลุ่มเป้าหมาย'
      );

      // STEP 4: Code-computed gate check on initial slides
      setPhase('decide');
      const initialGate = evaluateComprehensionGate(eval1.evaluation);
      const initialSnap: AudienceVersionSnapshot = {
        id: `aud-v-${Date.now()}-${nextVersionNum}`,
        versionNumber: nextVersionNum++,
        label: initialGate.passed
          ? `เวอร์ชันเริ่มต้น (ผ่านเกณฑ์ทันที)`
          : `เวอร์ชันเริ่มต้น (ก่อนปรับแก้)`,
        createdAt: new Date().toISOString(),
        round: 0,
        scope: 'full',
        audience: { ...audience },
        slides: initialSlides,
        evaluation: eval1.evaluation,
        gate: initialGate,
        decisionsForInstructor: [],
        status: initialGate.passed ? 'passed' : 'initial',
      };
      appendVersion(initialSnap, true);

      if (initialGate.passed) {
        setPhase('done');
        setInfoNotice('✅ เนื้อหาฉบับปัจจุบันผ่านเกณฑ์ความเข้าใจและความสอดคล้องทั้งหมดแล้ว!');
        setResultSubTab('reeval');
        return;
      }

      // Loop Step 2 -> Step 3 -> Step 4 (max 3 rounds)
      let workingSlides = initialSlides;
      let workingEval = eval1.evaluation;
      let workingGate = initialGate;
      let lastDecisions: string[] = [];

      for (let round = 1; round <= MAX_AUDIENCE_ROUNDS; round++) {
        if (stopRequestedRef.current) throw new Error('USER_CANCELLED');

        setCurrentRound(round);
        setPhase('revise');
        setStatusMessage(`รอบที่ ${round}/${MAX_AUDIENCE_ROUNDS} — ขั้นที่ 2: กำลังปรับแก้เนื้อหาให้กลุ่มเป้าหมายเข้าใจมากที่สุด...`);

        const revRes = await runAsyncEndpoint<{
          revision: AudienceReviseResponse;
          modelUsed: string;
        }>(
          '/api/studio/stage6-audience/revise',
          {
            audience,
            clos,
            los,
            slos,
            slides: workingSlides,
            evaluation: workingEval,
            remainingIssues: workingGate.remainingIssues,
          },
          'เกิดข้อผิดพลาดระหว่างปรับแก้เนื้อหาสไลด์'
        );

        const prevSlidesBeforeRound = workingSlides;
        const revisedSlides = revRes.revision.revised_slides;
        lastDecisions = revRes.revision.decisions_for_instructor || [];

        if (stopRequestedRef.current) throw new Error('USER_CANCELLED');

        // STEP 3: Independent unbiased RE-EVALUATE (only send revisedSlides, NEVER prior evaluation)
        setPhase('reevaluate');
        setStatusMessage(`รอบที่ ${round}/${MAX_AUDIENCE_ROUNDS} — ขั้นที่ 3: กำลังให้ผู้เรียนจำลองอ่านฉบับที่แก้แล้วใหม่โดยไม่มีอคติ...`);

        const reEvalRes = await runAsyncEndpoint<{
          evaluation: AudienceEvaluateResponse;
          modelUsed: string;
        }>(
          '/api/studio/stage6-audience/evaluate',
          {
            audience,
            clos,
            los,
            slos,
            slides: revisedSlides,
          },
          'เกิดข้อผิดพลาดระหว่างตรวจซ้ำฉบับที่แก้แล้ว'
        );

        // STEP 4: Code-computed gate decision
        setPhase('decide');
        setStatusMessage(`รอบที่ ${round}/${MAX_AUDIENCE_ROUNDS} — ขั้นที่ 4: กำลังคำนวณเกณฑ์ตัดสินผลทั้ง 6 ข้อ...`);

        const nextGate = evaluateComprehensionGate(reEvalRes.evaluation);
        const isLastRound = round === MAX_AUDIENCE_ROUNDS;
        const snapStatus = nextGate.passed
          ? 'passed'
          : isLastRound
            ? 'instructor_decision'
            : 'needs_revision';

        const roundSnap: AudienceVersionSnapshot = {
          id: `aud-v-${Date.now()}-${nextVersionNum}`,
          versionNumber: nextVersionNum++,
          label: `รอบที่ ${round}/${MAX_AUDIENCE_ROUNDS}${nextGate.passed ? ' (ผ่านเกณฑ์)' : isLastRound ? ' (ผู้สอนต้องตัดสินใจ)' : ' (กำลังปรับต่อ)'}`,
          createdAt: new Date().toISOString(),
          round,
          scope: 'full',
          audience: { ...audience },
          slides: revisedSlides,
          previousSlides: prevSlidesBeforeRound,
          evaluation: reEvalRes.evaluation,
          gate: nextGate,
          decisionsForInstructor: lastDecisions,
          status: snapStatus,
        };
        appendVersion(roundSnap, false);

        workingSlides = revisedSlides;
        workingEval = reEvalRes.evaluation;
        workingGate = nextGate;

        if (nextGate.passed) {
          setPhase('done');
          setInfoNotice(`✅ ผ่านเกณฑ์ทั้งหมดในรอบที่ ${round}/${MAX_AUDIENCE_ROUNDS} — จบการทำงาน`);
          setResultSubTab('diff');
          return;
        }
      }

      // Finished all 3 rounds without passing all 6 criteria
      setPhase('done');
      setResultSubTab('reeval');
      setInfoNotice('⛔ ครบ 3 รอบแล้วยังมีบางเกณฑ์ที่ไม่ผ่าน กรุณาตรวจสอบรายการปัญหาและประเด็นที่ผู้สอนต้องตัดสินใจ');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'USER_CANCELLED') {
        setInfoNotice('หยุดการทำงานตามคำสั่งผู้ใช้แล้ว (ยังคงเก็บผลรอบที่ทำเสร็จไว้ให้)');
        setPhase('idle');
      } else {
        setErrorMessage(msg || 'เกิดข้อผิดพลาดระหว่างการตรวจสอบ กรุณากด "ลองใหม่"');
        setPhase('idle');
      }
    } finally {
      setIsRunning(false);
      setStatusMessage('');
    }
  }, [audience, cloText, loText, sloText, rawSlidesText, sourceSlideIds, versions.length, runAsyncEndpoint]);

  const handleStartCheckClick = () => {
    lastActionRef.current = executeFullCheck;
    void executeFullCheck();
  };

  // Open "🔄 แก้ไขปรับตามกลุ่มเป้าหมาย" Modal (full or single-slide)
  const openRefineModal = (scope: 'full' | 'single-slide', slideNo?: number) => {
    setRefineScope(scope);
    setRefineTargetSlideNo(slideNo);
    setRefineAudienceDraft({ ...(activeVersion?.audience || audience) });
    setRefineFeedback('');
    setRefineModalOpen(true);
  };

  // Execute "🔄 แก้ไขปรับตามกลุ่มเป้าหมาย" (Step 2 -> 3 -> 4 up to 3 rounds)
  const executeAudienceRefinement = useCallback(
    async (opts: {
      scope: 'full' | 'single-slide';
      targetSlideNo?: number;
      targetAudience: TargetAudienceProfile;
      additionalFeedback: string;
    }) => {
      if (!activeVersion) return;

      const clos = parseOutcomeLines(cloText);
      const los = parseOutcomeLines(loText);
      const slos = parseOutcomeLines(sloText);
      const originalVersion = activeVersion;
      const wasAlreadyPassed = originalVersion.gate.passed;

      // Also sync main audience form state to updated audience profile
      setAudience({ ...opts.targetAudience });
      stopRequestedRef.current = false;
      setIsRunning(true);
      setErrorMessage(null);
      setInfoNotice(null);

      let workingSlides = originalVersion.slides;
      let workingEval = originalVersion.evaluation;
      let workingGate = originalVersion.gate;
      let lastDecisions: string[] = [];
      let latestCandidateSnap: AudienceVersionSnapshot | null = null;
      let nextVersionNum = versions.length + 1;

      try {
        for (let round = 1; round <= MAX_AUDIENCE_ROUNDS; round++) {
          if (stopRequestedRef.current) throw new Error('USER_CANCELLED');

          setCurrentRound(round);
          setPhase('revise');
          setStatusMessage(
            opts.scope === 'single-slide' && opts.targetSlideNo
              ? `รอบที่ ${round}/${MAX_AUDIENCE_ROUNDS} — ปรับแก้เฉพาะสไลด์ที่ ${opts.targetSlideNo} ตามกลุ่มเป้าหมาย...`
              : `รอบที่ ${round}/${MAX_AUDIENCE_ROUNDS} — ปรับแก้ทุกสไลด์ตามกลุ่มเป้าหมายและข้อเสนอแนะ...`
          );

          const revRes = await runAsyncEndpoint<{
            revision: AudienceReviseResponse;
            modelUsed: string;
          }>(
            '/api/studio/stage6-audience/revise',
            {
              audience: opts.targetAudience,
              clos,
              los,
              slos,
              slides: workingSlides,
              evaluation: workingEval,
              remainingIssues: workingGate.remainingIssues,
              additionalFeedback: opts.additionalFeedback.trim() || undefined,
              alreadyPassed: wasAlreadyPassed && round === 1,
              targetSlideNo: opts.scope === 'single-slide' ? opts.targetSlideNo : undefined,
            },
            'เกิดข้อผิดพลาดระหว่างปรับแก้เนื้อหาตามกลุ่มเป้าหมาย'
          );

          const prevSlidesBeforeRound = workingSlides;
          const revisedSlides = revRes.revision.revised_slides;
          lastDecisions = revRes.revision.decisions_for_instructor || [];

          if (stopRequestedRef.current) throw new Error('USER_CANCELLED');

          setPhase('reevaluate');
          let reEvalRes: { evaluation: AudienceEvaluateResponse; modelUsed: string };

          if (opts.scope === 'single-slide' && opts.targetSlideNo) {
            setStatusMessage(
              `รอบที่ ${round}/${MAX_AUDIENCE_ROUNDS} — ตรวจซ้ำเฉพาะสไลด์ที่ ${opts.targetSlideNo} และตรวจ Alignment ทั้งชุดอีกครั้ง...`
            );
            reEvalRes = await runAsyncEndpoint<{
              evaluation: AudienceEvaluateResponse;
              modelUsed: string;
            }>(
              '/api/studio/stage6-audience/evaluate-single',
              {
                audience: opts.targetAudience,
                clos,
                los,
                slos,
                slides: revisedSlides,
                targetSlideNo: opts.targetSlideNo,
                existingSimulation: workingEval.simulation,
              },
              'เกิดข้อผิดพลาดระหว่างตรวจซ้ำเฉพาะสไลด์'
            );
          } else {
            setStatusMessage(
              `รอบที่ ${round}/${MAX_AUDIENCE_ROUNDS} — ให้ผู้เรียนจำลองอ่านฉบับที่ปรับแก้ใหม่โดยไม่มีอคติ...`
            );
            reEvalRes = await runAsyncEndpoint<{
              evaluation: AudienceEvaluateResponse;
              modelUsed: string;
            }>(
              '/api/studio/stage6-audience/evaluate',
              {
                audience: opts.targetAudience,
                clos,
                los,
                slos,
                slides: revisedSlides,
              },
              'เกิดข้อผิดพลาดระหว่างตรวจซ้ำฉบับปรับแก้'
            );
          }

          setPhase('decide');
          const nextGate = evaluateComprehensionGate(reEvalRes.evaluation);
          const isLastRound = round === MAX_AUDIENCE_ROUNDS;

          const snap: AudienceVersionSnapshot = {
            id: `aud-v-${Date.now()}-${nextVersionNum}`,
            versionNumber: nextVersionNum++,
            label:
              opts.scope === 'single-slide' && opts.targetSlideNo
                ? `ปรับเฉพาะสไลด์ ${opts.targetSlideNo} · รอบ ${round}/${MAX_AUDIENCE_ROUNDS}`
                : `ปรับตามกลุ่มเป้าหมาย · รอบ ${round}/${MAX_AUDIENCE_ROUNDS}`,
            createdAt: new Date().toISOString(),
            round,
            scope: opts.scope,
            targetSlideNo: opts.targetSlideNo,
            audience: { ...opts.targetAudience },
            additionalFeedback: opts.additionalFeedback.trim() || undefined,
            slides: revisedSlides,
            previousSlides: prevSlidesBeforeRound,
            evaluation: reEvalRes.evaluation,
            gate: nextGate,
            decisionsForInstructor: lastDecisions,
            status: nextGate.passed
              ? 'passed'
              : isLastRound
                ? 'instructor_decision'
                : 'needs_revision',
          };

          latestCandidateSnap = snap;
          workingSlides = revisedSlides;
          workingEval = reEvalRes.evaluation;
          workingGate = nextGate;

          if (nextGate.passed) {
            setVersions((prev) => [...prev, snap]);
            setActiveVersionId(snap.id);
            setPhase('done');
            setResultSubTab('diff');
            setInfoNotice(
              opts.scope === 'single-slide' && opts.targetSlideNo
                ? `✅ ปรับแก้เฉพาะสไลด์ที่ ${opts.targetSlideNo} สำเร็จและผ่านเกณฑ์ครบทั้งหมดแล้ว (รอบที่ ${round}/3)`
                : `✅ ปรับแก้ตามกลุ่มเป้าหมายสำเร็จและผ่านเกณฑ์ครบทั้งหมดแล้ว (รอบที่ ${round}/3)`
            );
            return;
          } else if (!wasAlreadyPassed) {
            // Save intermediate progress when improving a non-passing draft
            setVersions((prev) => [...prev, snap]);
            setActiveVersionId(snap.id);
          }
        }

        // Did NOT pass within 3 rounds
        setPhase('done');
        if (wasAlreadyPassed) {
          // Rule from Section 4: If content was already passing and the new version did not pass all criteria, KEEP original version and inform user!
          setActiveVersionId(originalVersion.id);
          setInfoNotice(
            `⚠️ ฉบับเดิม (${originalVersion.label}) ผ่านเกณฑ์ครบทุกข้ออยู่แล้ว แต่ฉบับที่ปรับใหม่ครบ 3 รอบยังไม่ผ่านเกณฑ์ครบทั้งหมด (ปัญหาที่เหลือ: ${
              latestCandidateSnap?.gate.remainingIssues.slice(0, 2).join(' ; ') || 'บางเกณฑ์ยังไม่ถึงเป้า'
            }) ระบบจึงเก็บฉบับเดิมที่ผ่านเกณฑ์ไว้ให้โดยไม่ทับข้อมูลเดิม`
          );
        } else {
          setResultSubTab('reeval');
          setInfoNotice(
            '⛔ ปรับแก้ครบ 3 รอบแล้วยังไม่ผ่านเกณฑ์ครบทุกข้อ กรุณาพิจารณาประเด็นสำหรับผู้สอนด้านล่าง'
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg === 'USER_CANCELLED') {
          setInfoNotice('หยุดการปรับแก้ตามคำสั่งผู้ใช้แล้ว');
          setPhase('idle');
        } else {
          setErrorMessage(msg || 'เกิดข้อผิดพลาดระหว่างการปรับแก้ตามกลุ่มเป้าหมาย กรุณาลองใหม่');
          setPhase('idle');
        }
      } finally {
        setIsRunning(false);
        setStatusMessage('');
      }
    },
    [activeVersion, cloText, loText, sloText, versions.length, runAsyncEndpoint]
  );

  const handleConfirmRefineModal = () => {
    const opts = {
      scope: refineScope,
      targetSlideNo: refineTargetSlideNo,
      targetAudience: { ...refineAudienceDraft },
      additionalFeedback: refineFeedback,
    };
    setRefineModalOpen(false);
    lastActionRef.current = () => executeAudienceRefinement(opts);
    void executeAudienceRefinement(opts);
  };

  // Copy final slides text
  const handleCopyFinal = async () => {
    if (!activeVersion) return;
    const text = serializeSlidesToDelimitedText(activeVersion.slides);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2400);
    } catch {
      setErrorMessage('ไม่สามารถคัดลอกลงคลิปบอร์ดได้ กรุณาลองใหม่อีกครั้ง');
    }
  };

  // Download .docx report
  const handleDownloadDocx = async () => {
    if (!activeVersion) return;
    setExportingDocx(true);
    try {
      const blob = await buildAudienceComprehensionDocxBlob({
        courseLabel,
        weekNumber,
        activeVersion,
        baselineVersion,
        clos: parseOutcomeLines(cloText),
        los: parseOutcomeLines(loText),
        slos: parseOutcomeLines(sloText),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ตรวจความเข้าใจ_สัปดาห์ที่${weekNumber}_v${activeVersion.versionNumber}.docx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'ไม่สามารถสร้างไฟล์ .docx ได้');
    } finally {
      setExportingDocx(false);
    }
  };

  // Apply revised slides back into Stage 6 slides deck
  const handleConfirmApplyBack = () => {
    if (!activeVersion || !stage6Slides) return;
    const updated = applyAudienceDraftsToStage6Slides(stage6Slides, activeVersion.slides);
    onApplyRevisedSlidesToStage6(updated);
    setConfirmApplyBackOpen(false);
    setInfoNotice(
      `↩ ส่งสไลด์ฉบับที่แก้แล้ว (${activeVersion.slides.length} หน้า) กลับไปยังแท็บ "ออกแบบสไลด์ 16:9" เรียบร้อยแล้ว`
    );
  };

  const progressSteps: Array<{ id: WorkflowPhase[]; label: string }> = [
    { id: ['evaluate_initial'], label: 'จำลองผู้เรียน' },
    { id: ['revise'], label: 'ปรับแก้' },
    { id: ['reevaluate'], label: 'ตรวจซ้ำ' },
    { id: ['decide', 'done'], label: 'ตัดสินผล' },
  ];

  return (
    <div className="space-y-5">
      {/* Intro & Quick Import Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-700">
              <Users className="w-4 h-4" />
              <span>ตรวจความเข้าใจตามกลุ่มเป้าหมาย (OBE + Cognitive Load + Learner Simulation)</span>
            </div>
            <h3 className="text-lg font-bold text-slate-900 mt-0.5">
              จำลองผู้เรียน A / B / C อ่านสไลด์ทีละหน้า ตรวจ Alignment และปรับแก้จนพร้อมสอน
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              สัปดาห์ที่ {weekNumber}{weekTopic ? ` · ${weekTopic}` : ''} · ข้อมูลนำเข้าและประวัติเวอร์ชันถูกบันทึกอัตโนมัติในเบราว์เซอร์
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {stage6Slides && stage6Slides.slides.length > 0 && (
              <button
                type="button"
                onClick={handleImportFromStage6}
                disabled={isRunning}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 hover:bg-sky-100 disabled:opacity-50 text-xs font-bold cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>ดึงจากสไลด์ขั้นตอนที่ 6</span>
              </button>
            )}
            {stage5Textbook && stage5Textbook.sections.length > 0 && (
              <button
                type="button"
                onClick={handleImportFromStage5}
                disabled={isRunning}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 text-xs font-bold cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>ดึงจากตำราขั้นตอนที่ 5</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              disabled={isRunning}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50 text-xs font-bold cursor-pointer"
            >
              {pdfExtracting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileUp className="w-3.5 h-3.5" />
              )}
              <span>อัปโหลดไฟล์ PDF</span>
            </button>
            <input
              ref={pdfInputRef}
              type="file"
              accept=".pdf,application/pdf"
              onChange={handlePdfUpload}
              className="hidden"
            />
          </div>
        </div>

        {/* Section 1: Input Form */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-slate-100">
          {/* Left 5 cols: Target Audience */}
          <div className="lg:col-span-5 space-y-3 bg-slate-50/80 border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-indigo-600" />
              <span>1. ข้อมูลกลุ่มเป้าหมาย</span>
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  ระดับชั้น / ชั้นปี <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={audience.gradeOrYear}
                  disabled={isRunning}
                  onChange={(e) => setAudience((p) => ({ ...p, gradeOrYear: e.target.value }))}
                  placeholder="เช่น นักศึกษาปริญญาตรี ชั้นปีที่ 1"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  สาขา / คณะ <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={audience.major}
                  disabled={isRunning}
                  onChange={(e) => setAudience((p) => ({ ...p, major: e.target.value }))}
                  placeholder="เช่น การตลาดดิจิทัล / วิศวกรรมซอฟต์แวร์"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  ความรู้พื้นฐานเดิม <span className="text-red-600">*</span>
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {PRIOR_KNOWLEDGE_OPTIONS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      disabled={isRunning}
                      onClick={() => setAudience((p) => ({ ...p, priorKnowledge: lvl }))}
                      className={`px-2 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                        audience.priorKnowledge === lvl
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  ทักษะภาษา <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={audience.languageSkill}
                  disabled={isRunning}
                  onChange={(e) => setAudience((p) => ({ ...p, languageSkill: e.target.value }))}
                  placeholder="เช่น ภาษาไทยดี อ่านศัพท์เทคนิคภาษาอังกฤษพื้นฐานได้"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  หมายเหตุเพิ่มเติม (ไม่บังคับ)
                </label>
                <textarea
                  rows={2}
                  value={audience.additionalNotes}
                  disabled={isRunning}
                  onChange={(e) => setAudience((p) => ({ ...p, additionalNotes: e.target.value }))}
                  placeholder="เช่น ชอบตัวอย่างธุรกิจไทย ไม่ชอบเนื้อหาที่มีศัพท์วิชาการแน่นเกินไป"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                />
              </div>
            </div>
          </div>

          {/* Right 7 cols: CLO / LO / SLO + Slides Text */}
          <div className="lg:col-span-7 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-800 mb-1">
                  CLO (บรรทัดละ 1 ข้อ) <span className="text-red-600">*</span>
                </label>
                <textarea
                  rows={4}
                  value={cloText}
                  disabled={isRunning}
                  onChange={(e) => setCloText(e.target.value)}
                  placeholder="CLO1: อธิบายหลักการ..."
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                />
                <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                  {parseOutcomeLines(cloText).length} ข้อ
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-800 mb-1">
                  LO (บรรทัดละ 1 ข้อ) <span className="text-red-600">*</span>
                </label>
                <textarea
                  rows={4}
                  value={loText}
                  disabled={isRunning}
                  onChange={(e) => setLoText(e.target.value)}
                  placeholder="LO1: วิเคราะห์กรณีศึกษา..."
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                />
                <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                  {parseOutcomeLines(loText).length} ข้อ
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-800 mb-1">
                  SLO (บรรทัดละ 1 ข้อ) <span className="text-red-600">*</span>
                </label>
                <textarea
                  rows={4}
                  value={sloText}
                  disabled={isRunning}
                  onChange={(e) => setSloText(e.target.value)}
                  placeholder="SLO1: ผู้เรียนสามารถจำแนก..."
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                />
                <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                  {parseOutcomeLines(sloText).length} ข้อ
                </div>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="text-[11px] font-bold text-slate-800">
                  เนื้อหาสไลด์ (คั่นแต่ละสไลด์ด้วย <code className="px-1 py-0.5 bg-slate-100 rounded">---</code>){' '}
                  <span className="text-red-600">*</span>
                </label>
                <span className="text-[11px] font-semibold text-sky-700 tabular-nums">
                  พบ {parsedSlidesPreview.length} สไลด์{sourceLabel ? ` · ${sourceLabel}` : ''}
                </span>
              </div>
              <textarea
                rows={7}
                value={rawSlidesText}
                disabled={isRunning}
                onChange={(e) => {
                  setRawSlidesText(e.target.value);
                  if (sourceLabel && !sourceLabel.includes('แก้ไขเอง')) {
                    setSourceLabel('วาง/แก้ไขข้อความเอง');
                  }
                }}
                placeholder={`สไลด์ที่ 1: หัวข้อบทเรียน\n- ประเด็นสำคัญที่ 1\n- ประเด็นสำคัญที่ 2\nบันทึกผู้สอน: คำอธิบายเพิ่มเติม...\n\n---\n\nสไลด์ที่ 2: แนวคิดหลัก\n- ประเด็นสำคัญ...`}
                className="w-full px-3 py-2 text-xs font-mono leading-relaxed bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
              />
            </div>
          </div>
        </div>

        {/* Action Bar: Start / Stop + Missing Fields Guidance */}
        <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs">
            {missingFields.length > 0 ? (
              <div className="flex items-start gap-1.5 text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  <strong>ยังขาดข้อมูลที่จำเป็น:</strong> {missingFields.join(' · ')}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-emerald-700 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  ข้อมูลครบถ้วนพร้อมตรวจสอบ ({parsedSlidesPreview.length} สไลด์
                  {parsedSlidesPreview.length > 15 ? ' · ระบบจะแบ่งตรวจอัตโนมัติทีละไม่เกิน 15 หน้า' : ''})
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isRunning ? (
              <button
                type="button"
                onClick={handleStopWorkflow}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-red-600 text-white hover:bg-red-700 text-xs font-bold cursor-pointer shadow-sm"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>⏹ หยุดการทำงาน</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartCheckClick}
                disabled={missingFields.length > 0}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-indigo-700 text-white hover:bg-indigo-800 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold cursor-pointer shadow-sm"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>▶ เริ่มตรวจสอบ</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Progress Bar */}
      {(isRunning || phase !== 'idle') && (
        <div className="bg-indigo-50/80 border border-indigo-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
              {isRunning ? (
                <Loader2 className="w-4 h-4 animate-spin text-indigo-700 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
              <span>
                รอบที่ {Math.max(1, currentRound)}/{MAX_AUDIENCE_ROUNDS} — จำลองผู้เรียน → ปรับแก้ → ตรวจซ้ำ → ตัดสินผล
              </span>
            </div>
            {statusMessage && <span className="text-xs text-indigo-800">{statusMessage}</span>}
          </div>

          <div className="grid grid-cols-4 gap-2">
            {progressSteps.map((step, idx) => {
              const active = step.id.includes(phase);
              return (
                <div
                  key={step.label}
                  className={`px-2.5 py-1.5 rounded-lg border text-center text-[11px] font-bold transition-colors ${
                    active
                      ? 'bg-indigo-700 text-white border-indigo-700 shadow-xs'
                      : 'bg-white text-slate-600 border-indigo-100'
                  }`}
                >
                  {idx + 1}. {step.label}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Error Box with Retry Button */}
      {errorMessage && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>{errorMessage}</span>
          </div>
          {lastActionRef.current && !isRunning && (
            <button
              type="button"
              onClick={() => {
                setErrorMessage(null);
                void lastActionRef.current?.();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-600 text-white hover:bg-red-700 text-xs font-bold cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>ลองใหม่</span>
            </button>
          )}
        </div>
      )}

      {/* Info Notice */}
      {infoNotice && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl px-4 py-3 text-xs text-sky-900 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-sky-700 shrink-0" />
            <span>{infoNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setInfoNotice(null)}
            className="text-sky-700 hover:text-sky-900 cursor-pointer"
            aria-label="ปิดการแจ้งเตือน"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* RESULTS SECTION */}
      {activeVersion && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden space-y-0">
          {/* Status Banner & Top Utility Actions */}
          <div
            className={`p-4 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
              activeVersion.gate.passed
                ? 'bg-emerald-50/80 border-emerald-200'
                : activeVersion.status === 'instructor_decision'
                  ? 'bg-red-50/80 border-red-200'
                  : 'bg-amber-50/80 border-amber-200'
            }`}
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                {activeVersion.gate.passed ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-bold">
                    ✅ ผ่านเกณฑ์ทั้งหมด — จบการทำงาน
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-600 text-white text-xs font-bold">
                    ⛔ ผู้สอนต้องตัดสินใจ
                  </span>
                )}
                <span className="text-xs font-bold text-slate-800">
                  v{activeVersion.versionNumber}: {activeVersion.label}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700 tabular-nums">
                <span>
                  เฉลี่ย A: <strong>{activeVersion.gate.avgScoreA.toFixed(2)}</strong>
                </span>
                <span>
                  เฉลี่ย B: <strong>{activeVersion.gate.avgScoreB.toFixed(2)}</strong> (เกณฑ์ ≥ 4.0)
                </span>
                <span>
                  เฉลี่ย C: <strong>{activeVersion.gate.avgScoreC.toFixed(2)}</strong> (เกณฑ์ ≥ 3.5)
                </span>
                <span>
                  Gaps: <strong>{activeVersion.gate.gapsCount}</strong>
                </span>
                <span>
                  Bloom ⚠️: <strong>{activeVersion.gate.bloomMismatchCount}</strong>
                </span>
                <span>
                  Misconceptions: <strong>{activeVersion.gate.misconceptionCount}</strong>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isRunning}
                onClick={() => void handleCopyFinal()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 disabled:opacity-50 text-xs font-bold cursor-pointer"
              >
                {copiedNotice ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <ClipboardCopy className="w-3.5 h-3.5" />
                )}
                <span>{copiedNotice ? 'คัดลอกแล้ว!' : '📋 คัดลอกฉบับสุดท้าย'}</span>
              </button>

              <button
                type="button"
                disabled={isRunning || exportingDocx}
                onClick={() => void handleDownloadDocx()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 text-xs font-bold cursor-pointer"
              >
                {exportingDocx ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>⬇ ดาวน์โหลด .docx</span>
              </button>

              {stage6Slides && (
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => setConfirmApplyBackOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-50 text-xs font-bold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>↩ ส่งฉบับที่แก้แล้วกลับไปยังแอปเดิม</span>
                </button>
              )}
            </div>
          </div>

          {/* Remaining Issues & Instructor Decisions Banner (when not passed or decisions exist) */}
          {(!activeVersion.gate.passed || activeVersion.decisionsForInstructor.length > 0) && (
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {!activeVersion.gate.passed && activeVersion.gate.remainingIssues.length > 0 && (
                <div className="bg-red-50/70 border border-red-200 rounded-lg p-3 space-y-1">
                  <div className="font-bold text-red-900 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>รายการปัญหาที่ยังเหลืออยู่</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5 text-red-800">
                    {activeVersion.gate.remainingIssues.map((iss, idx) => (
                      <li key={idx}>{iss}</li>
                    ))}
                  </ul>
                </div>
              )}
              {activeVersion.decisionsForInstructor.length > 0 && (
                <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 space-y-1">
                  <div className="font-bold text-amber-950 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>ประเด็นที่ผู้สอนควรตัดสินใจ (Decisions for Instructor)</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5 text-amber-900">
                    {activeVersion.decisionsForInstructor.map((d, idx) => (
                      <li key={idx}>{d}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* 5 Sub-Tabs Navigation */}
          <div className="px-4 pt-3 border-b border-slate-200 flex flex-wrap gap-1.5 bg-white">
            {[
              { id: 'simulation' as ResultSubTab, label: '1. ผลการจำลองผู้เรียน', icon: Users },
              { id: 'alignment' as ResultSubTab, label: '2. Alignment Matrix', icon: Table2 },
              { id: 'diff' as ResultSubTab, label: '3. ก่อนแก้ / หลังแก้', icon: ArrowLeftRight },
              { id: 'reeval' as ResultSubTab, label: '4. ผลการตรวจซ้ำ', icon: CheckCircle2 },
              {
                id: 'history' as ResultSubTab,
                label: `5. ประวัติเวอร์ชัน (${versions.length})`,
                icon: History,
              },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = resultSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setResultSubTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-t-lg text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'border-indigo-700 text-indigo-800 bg-indigo-50/70'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* SUB-TAB 1: Learner Simulation Table */}
          {resultSubTab === 'simulation' && (
            <div className="p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  คลิกที่ช่องคะแนน <strong>A / B / C</strong> ของแต่ละสไลด์เพื่ออ่านบันทึก think-aloud จุดสงสัย และความเข้าใจผิด
                </span>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-red-100 text-red-900 font-semibold">
                    แดง &lt; 3
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                    เหลือง 3–3.9
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-semibold">
                    เขียว ≥ 4
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3 font-bold w-16">สไลด์</th>
                      <th className="py-2.5 px-3 font-bold">หัวข้อสไลด์</th>
                      <th className="py-2.5 px-3 font-bold text-center w-24">ผู้เรียน A (พื้นฐานดี)</th>
                      <th className="py-2.5 px-3 font-bold text-center w-28">ผู้เรียน B (กลาง/หลัก)</th>
                      <th className="py-2.5 px-3 font-bold text-center w-24">ผู้เรียน C (พื้นฐานอ่อน)</th>
                      <th className="py-2.5 px-3 font-bold text-center w-24">เข้าใจผิด</th>
                      <th className="py-2.5 px-3 font-bold text-right w-48">ปรับแก้เฉพาะหน้า</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeVersion.evaluation.simulation.map((sim) => {
                      const lA = sim.learners.find((l) => l.id === 'A');
                      const lB = sim.learners.find((l) => l.id === 'B');
                      const lC = sim.learners.find((l) => l.id === 'C');
                      const totalMis = sim.learners.reduce(
                        (sum, l) => sum + (l.misconceptions?.length || 0),
                        0
                      );
                      return (
                        <tr key={sim.slide_no} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-bold text-slate-900 tabular-nums">
                            #{sim.slide_no}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-slate-800">
                            {sim.slide_title}
                          </td>
                          {[lA, lB, lC].map((learner, idx) => {
                            const id = (['A', 'B', 'C'] as const)[idx];
                            if (!learner) {
                              return (
                                <td key={id} className="py-2 px-3 text-center text-slate-400">
                                  -
                                </td>
                              );
                            }
                            return (
                              <td key={id} className="py-2 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedThinkAloud({
                                      slideNo: sim.slide_no,
                                      slideTitle: sim.slide_title,
                                      learner,
                                    })
                                  }
                                  className={`w-14 py-1 rounded-lg border font-bold tabular-nums cursor-pointer transition-colors ${scoreCellClasses(
                                    learner.score
                                  )}`}
                                  title={`คลิกเพื่อดูบันทึก think-aloud ของผู้เรียน ${id}`}
                                >
                                  {learner.score.toFixed(1)}
                                </button>
                              </td>
                            );
                          })}
                          <td className="py-2.5 px-3 text-center">
                            {totalMis > 0 ? (
                              <span className="px-2 py-0.5 rounded bg-red-100 text-red-800 font-bold">
                                {totalMis} จุด
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-semibold">0</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              disabled={isRunning}
                              onClick={() => openRefineModal('single-slide', sim.slide_no)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 text-[11px] font-bold cursor-pointer"
                            >
                              <span>🔄 แก้ไขปรับตามกลุ่มเป้าหมาย</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Think-Aloud Drawer / Card */}
              {selectedThinkAloud && (
                <div className="bg-slate-50 border border-indigo-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-indigo-700 shrink-0" />
                      <div className="text-xs font-bold text-slate-900">
                        บันทึก Think-Aloud · สไลด์ที่ {selectedThinkAloud.slideNo} ({selectedThinkAloud.slideTitle}) — ผู้เรียน{' '}
                        {selectedThinkAloud.learner.id} (คะแนน {selectedThinkAloud.learner.score.toFixed(1)}/5)
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedThinkAloud(null)}
                      className="text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs text-slate-800">
                    <div className="text-[11px] font-bold text-indigo-700 mb-1">
                      สิ่งที่ผู้เรียนเข้าใจ (Think-Aloud):
                    </div>
                    <p className="leading-relaxed">{selectedThinkAloud.learner.understood_as}</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="bg-white border border-amber-200 rounded-lg p-3">
                      <div className="text-[11px] font-bold text-amber-800 mb-1">
                        จุดที่ไม่เข้าใจ / สะดุด ({selectedThinkAloud.learner.confusing_points.length})
                      </div>
                      {selectedThinkAloud.learner.confusing_points.length > 0 ? (
                        <ul className="list-disc pl-4 space-y-1 text-slate-700">
                          {selectedThinkAloud.learner.confusing_points.map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-slate-400">ไม่พบจุดที่ไม่เข้าใจ</p>
                      )}
                    </div>

                    <div className="bg-white border border-sky-200 rounded-lg p-3">
                      <div className="text-[11px] font-bold text-sky-800 mb-1">
                        คำถามที่ผู้เรียนน่าจะมี ({selectedThinkAloud.learner.questions.length})
                      </div>
                      {selectedThinkAloud.learner.questions.length > 0 ? (
                        <ul className="list-disc pl-4 space-y-1 text-slate-700">
                          {selectedThinkAloud.learner.questions.map((q, i) => (
                            <li key={i}>{q}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-slate-400">ไม่มีคำถามเพิ่มเติม</p>
                      )}
                    </div>

                    <div className="bg-white border border-red-200 rounded-lg p-3">
                      <div className="text-[11px] font-bold text-red-800 mb-1">
                        ความเข้าใจผิดที่อาจเกิด ({selectedThinkAloud.learner.misconceptions.length})
                      </div>
                      {selectedThinkAloud.learner.misconceptions.length > 0 ? (
                        <ul className="list-disc pl-4 space-y-1 text-red-800">
                          {selectedThinkAloud.learner.misconceptions.map((m, i) => (
                            <li key={i}>{m}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-emerald-700">ไม่พบความเข้าใจผิด</p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SUB-TAB 2: Alignment Matrix & Gaps */}
          {resultSubTab === 'alignment' && (
            <div className="p-4 space-y-4">
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3 font-bold w-16">สไลด์</th>
                      <th className="py-2.5 px-3 font-bold">สาระสำคัญ</th>
                      <th className="py-2.5 px-3 font-bold">LO</th>
                      <th className="py-2.5 px-3 font-bold">CLO</th>
                      <th className="py-2.5 px-3 font-bold">SLO</th>
                      <th className="py-2.5 px-3 font-bold">Bloom ของสไลด์</th>
                      <th className="py-2.5 px-3 font-bold">Bloom ที่กำหนด</th>
                      <th className="py-2.5 px-3 font-bold">สถานะ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeVersion.evaluation.alignment.map((row) => {
                      const badge = alignmentBadge(row.status);
                      return (
                        <tr key={row.slide_no} className="hover:bg-slate-50/70 align-top">
                          <td className="py-2.5 px-3 font-bold text-slate-900 tabular-nums">
                            #{row.slide_no}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800">
                            <div className="font-medium">{row.key_idea}</div>
                            {row.note && (
                              <div className="text-[11px] text-slate-500 mt-0.5">{row.note}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            {row.lo.length > 0 ? row.lo.join(', ') : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            {row.clo.length > 0 ? row.clo.join(', ') : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            {row.slo.length > 0 ? row.slo.join(', ') : '-'}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-800">
                            {row.bloom_slide}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-indigo-800">
                            {row.bloom_required}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Gaps Section */}
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-2">
                <div className="text-xs font-bold text-slate-900">
                  รายการผลลัพธ์การเรียนรู้ที่ยังไม่มีสไลด์รองรับ (Gaps: {activeVersion.evaluation.gaps.length})
                </div>
                {activeVersion.evaluation.gaps.length === 0 ? (
                  <div className="text-xs text-emerald-700 font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>ครบถ้วน — LO, CLO และ SLO ทุกข้อมีสไลด์รองรับแล้ว</span>
                  </div>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {activeVersion.evaluation.gaps.map((g, i) => (
                      <li
                        key={i}
                        className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-red-900"
                      >
                        <strong>❌ [{g.outcome_type}]</strong> {g.outcome}
                        {g.reason && (
                          <div className="text-[11px] text-red-700 mt-0.5">เหตุผล: {g.reason}</div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* SUB-TAB 3: Before / After Slide-by-Slide Diff */}
          {resultSubTab === 'diff' && (
            <div className="p-4 space-y-4">
              {activeVersion.slides.map((slide, idx) => {
                const comparePool = activeVersion.previousSlides || baselineVersion?.slides || [];
                const beforeSlide = !slide.is_new ? comparePool[idx] : undefined;
                const diff = computeSlideLineDiff(
                  beforeSlide?.on_slide_text || [],
                  slide.on_slide_text || []
                );
                return (
                  <div
                    key={`${slide.slide_no}-${idx}`}
                    className="border border-slate-200 rounded-xl overflow-hidden bg-white"
                  >
                    <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          สไลด์ที่ {slide.slide_no}: {slide.title}
                        </span>
                        {slide.is_new && (
                          <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-900 border border-sky-300 text-[11px] font-bold">
                            [สไลด์ใหม่]
                          </span>
                        )}
                        {slide.needs_verification && (
                          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-950 border border-amber-300 text-[11px] font-bold">
                            [ผู้สอนต้องตรวจสอบข้อมูล]
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => openRefineModal('single-slide', slide.slide_no)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 text-[11px] font-bold cursor-pointer"
                      >
                        <span>🔄 แก้ไขปรับตามกลุ่มเป้าหมาย</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 text-xs">
                      {/* BEFORE */}
                      <div className="p-3.5 space-y-2 bg-slate-50/40">
                        <div className="text-[11px] font-bold text-slate-500">ก่อนแก้</div>
                        {beforeSlide ? (
                          <>
                            <div className="font-bold text-slate-800">{beforeSlide.title}</div>
                            <ul className="space-y-1">
                              {diff.before.map((seg, i) => (
                                <li
                                  key={i}
                                  className={`px-2 py-1 rounded ${
                                    seg.kind === 'removed'
                                      ? 'bg-red-50 text-red-900 line-through decoration-red-400'
                                      : 'text-slate-700'
                                  }`}
                                >
                                  • {seg.text}
                                </li>
                              ))}
                            </ul>
                            {beforeSlide.speaker_notes && (
                              <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-200">
                                <strong>บันทึกผู้สอนเดิม:</strong> {beforeSlide.speaker_notes}
                              </div>
                            )}
                          </>
                        ) : (
                          <div className="text-slate-400 italic">
                            (สไลด์ใหม่ที่เพิ่มเพื่อปิดช่องว่างผลลัพธ์การเรียนรู้)
                          </div>
                        )}
                      </div>

                      {/* AFTER */}
                      <div className="p-3.5 space-y-2 bg-white">
                        <div className="text-[11px] font-bold text-emerald-700">หลังแก้</div>
                        <div className="font-bold text-slate-900">{slide.title}</div>
                        <ul className="space-y-1">
                          {diff.after.map((seg, i) => (
                            <li
                              key={i}
                              className={`px-2 py-1 rounded ${
                                seg.kind === 'added'
                                  ? 'bg-emerald-50 text-emerald-950 font-medium border border-emerald-200'
                                  : 'text-slate-800'
                              }`}
                            >
                              • {seg.text}
                            </li>
                          ))}
                        </ul>
                        {slide.speaker_notes && (
                          <div className="text-[11px] text-sky-900 bg-sky-50/70 border border-sky-100 rounded-lg p-2 mt-1">
                            <strong>บันทึกผู้สอน:</strong> {slide.speaker_notes}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Reasons for changes */}
                    {slide.changes && slide.changes.length > 0 && (
                      <div className="px-4 py-2.5 bg-indigo-50/50 border-t border-slate-200 text-[11px] space-y-1">
                        <div className="font-bold text-indigo-900">รายการแก้ไขและเหตุผล:</div>
                        <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                          {slide.changes.map((chg, ci) => (
                            <li key={ci}>
                              <strong>{chg.what}</strong>
                              {chg.why ? ` — เหตุผล: ${chg.why}` : ''}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* SUB-TAB 4: Re-evaluation Gate Table (Before vs After) */}
          {resultSubTab === 'reeval' && (
            <div className="p-4 space-y-4">
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3 font-bold">เกณฑ์การตัดสิน (คำนวณโดยโค้ดของแอป)</th>
                      <th className="py-2.5 px-3 font-bold">ก่อนแก้ (เริ่มต้น)</th>
                      <th className="py-2.5 px-3 font-bold">หลังแก้ (เวอร์ชันที่เลือก)</th>
                      <th className="py-2.5 px-3 font-bold text-center w-28">ผ่าน / ไม่ผ่าน</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeVersion.gate.criteria.map((crit) => {
                      const beforeCrit = baselineVersion?.gate.criteria.find(
                        (c) => c.id === crit.id
                      );
                      return (
                        <tr key={crit.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{crit.label}</div>
                            <div className="text-[11px] text-slate-500">
                              เกณฑ์ที่กำหนด: {crit.targetDescription}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 tabular-nums">
                            {beforeCrit ? beforeCrit.actualValue : '-'}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900 tabular-nums">
                            <div>{crit.actualValue}</div>
                            {crit.details && (
                              <div className="text-[11px] font-normal text-red-700 mt-0.5">
                                {crit.details}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {crit.passed ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                                ✅ ผ่าน
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 font-bold">
                                ❌ ไม่ผ่าน
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUB-TAB 5: Version History */}
          {resultSubTab === 'history' && (
            <div className="p-4 space-y-2.5">
              <div className="text-xs text-slate-600">
                คลิกที่เวอร์ชันใดก็ได้เพื่อสลับดูผลลัพธ์และย้อนกลับไปใช้เวอร์ชันนั้นเป็นฉบับหลัก
              </div>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {[...versions].reverse().map((v) => {
                  const isCurrent = v.id === activeVersion.id;
                  return (
                    <div
                      key={v.id}
                      className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs transition-colors ${
                        isCurrent ? 'bg-indigo-50/70' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900">
                            v{v.versionNumber} · {v.label}
                          </span>
                          {isCurrent && (
                            <span className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold">
                              กำลังใช้งาน
                            </span>
                          )}
                          {v.gate.passed ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              ✅ ผ่านเกณฑ์ทั้งหมด
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                              ยังไม่ผ่าน ({v.gate.remainingIssues.length} เกณฑ์)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-600 tabular-nums">
                          {new Date(v.createdAt).toLocaleString('th-TH')} · {v.slides.length} สไลด์ ·
                          เฉลี่ย A={v.gate.avgScoreA.toFixed(2)}, B={v.gate.avgScoreB.toFixed(2)},
                          C={v.gate.avgScoreC.toFixed(2)} · Gaps={v.gate.gapsCount}
                          {v.additionalFeedback ? ` · ข้อเสนอแนะ: "${v.additionalFeedback}"` : ''}
                        </div>
                      </div>
                      {!isCurrent && (
                        <button
                          type="button"
                          disabled={isRunning}
                          onClick={() => {
                            setActiveVersionId(v.id);
                            setInfoNotice(`ย้อนกลับไปใช้งานเวอร์ชัน v${v.versionNumber} (${v.label}) แล้ว`);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-indigo-300 bg-white text-indigo-800 hover:bg-indigo-50 font-bold cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>ใช้เวอร์ชันนี้</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* PRIMARY BUTTON UNDER RESULTS: "🔄 แก้ไขปรับตามกลุ่มเป้าหมาย" */}
          <div className="px-4 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              ต้องการเปลี่ยนกลุ่มเป้าหมาย (เช่น ปรับจากปี 3 เป็นปี 1) หรือใส่ข้อเสนอแนะเพิ่มเติมให้ AI ปรับแก้ทุกสไลด์อีกรอบ?
            </div>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => openRefineModal('full')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-700 text-white hover:bg-indigo-800 disabled:opacity-50 text-xs font-bold cursor-pointer shadow-sm shrink-0"
            >
              <Sparkles className="w-4 h-4" />
              <span>🔄 แก้ไขปรับตามกลุ่มเป้าหมาย</span>
            </button>
          </div>
        </div>
      )}

      {/* Footer Note (Section 8) */}
      <div className="text-center text-xs text-slate-500 py-2">
        ผลการจำลองผู้เรียนเป็นการคาดการณ์ด้วย AI ควรทดสอบกับผู้เรียนจริงก่อนใช้งาน
      </div>

      {/* MODAL: "🔄 แก้ไขปรับตามกลุ่มเป้าหมาย" */}
      {refineModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="audience-refine-modal-title"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 id="audience-refine-modal-title" className="text-sm font-bold text-slate-900">
                  🔄 แก้ไขปรับตามกลุ่มเป้าหมาย
                  {refineScope === 'single-slide' && refineTargetSlideNo
                    ? ` (เฉพาะสไลด์ที่ ${refineTargetSlideNo})`
                    : ' (ปรับทุกสไลด์ทั้งชุด)'}
                </h4>
                <p className="text-xs text-slate-600 mt-0.5">
                  ระบบจะนำฉบับล่าสุดไปปรับแก้และตรวจซ้ำใหม่ (สูงสุด 3 รอบ)
                  {activeVersion?.gate.passed
                    ? ' โดยยกระดับให้ดีขึ้นและคงการผ่านเกณฑ์เดิมไว้'
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRefineModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    ระดับชั้น / ชั้นปี
                  </label>
                  <input
                    type="text"
                    value={refineAudienceDraft.gradeOrYear}
                    onChange={(e) =>
                      setRefineAudienceDraft((p) => ({ ...p, gradeOrYear: e.target.value }))
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    สาขา / คณะ
                  </label>
                  <input
                    type="text"
                    value={refineAudienceDraft.major}
                    onChange={(e) =>
                      setRefineAudienceDraft((p) => ({ ...p, major: e.target.value }))
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  ความรู้พื้นฐานเดิม
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {PRIOR_KNOWLEDGE_OPTIONS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() =>
                        setRefineAudienceDraft((p) => ({ ...p, priorKnowledge: lvl }))
                      }
                      className={`px-2 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        refineAudienceDraft.priorKnowledge === lvl
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  ทักษะภาษา
                </label>
                <input
                  type="text"
                  value={refineAudienceDraft.languageSkill}
                  onChange={(e) =>
                    setRefineAudienceDraft((p) => ({ ...p, languageSkill: e.target.value }))
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-indigo-800 mb-1">
                  ข้อเสนอแนะเพิ่มเติม (ไม่บังคับกรอก)
                </label>
                <textarea
                  rows={3}
                  value={refineFeedback}
                  onChange={(e) => setRefineFeedback(e.target.value)}
                  placeholder='เช่น "ใช้ตัวอย่างร้านกาแฟ", "ลดศัพท์อังกฤษ", "เพิ่มคำถามชวนคิดก่อนจบหน้า"'
                  className="w-full px-2.5 py-2 border border-indigo-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRefineModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={
                  !refineAudienceDraft.gradeOrYear.trim() || !refineAudienceDraft.major.trim()
                }
                onClick={handleConfirmRefineModal}
                className="px-4 py-2 rounded-lg bg-indigo-700 text-white hover:bg-indigo-800 disabled:opacity-50 text-xs font-bold cursor-pointer"
              >
                ยืนยันและปรับแก้
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Confirm Apply Revised Slides back to Stage 6 */}
      {confirmApplyBackOpen && activeVersion && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl p-5 space-y-4">
            <h4 className="text-sm font-bold text-slate-900">
              ยืนยันการส่งฉบับที่แก้แล้วกลับไปยังสไลด์ขั้นตอนที่ 6
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              ระบบจะนำข้อความสไลด์และบันทึกผู้สอนจากเวอร์ชัน{' '}
              <strong>
                v{activeVersion.versionNumber} ({activeVersion.label})
              </strong>{' '}
              จำนวน <strong>{activeVersion.slides.length} หน้า</strong>{' '}
              ไปแทนที่เนื้อหาสไลด์ในขั้นตอนที่ 6 (โดยคงธีมสี ภาพประกอบ และเลย์เอาต์เดิมของแต่ละหน้าไว้ให้มากที่สุด)
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setConfirmApplyBackOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleConfirmApplyBack}
                className="px-4 py-2 rounded-lg bg-sky-700 text-white hover:bg-sky-800 text-xs font-bold cursor-pointer"
              >
                ยืนยันส่งกลับไปยังแอปเดิม
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
