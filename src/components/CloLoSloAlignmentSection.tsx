import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  GitBranch,
  Link2,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CloLoSloAlignmentRow,
  CloLoSloAnalysisData,
  CloLoSloUnlinkedItem,
  SyllabusExtractedData,
  TqfExtractedData,
} from '../types/document';
import { fetchApiJson } from '../utils/apiClient';
import { downloadTextFile } from '../utils/exportHelpers';

interface CloLoSloAlignmentSectionProps {
  tqf: TqfExtractedData | null;
  syllabus: SyllabusExtractedData | null;
  data: CloLoSloAnalysisData | null;
  onChangeData: (next: CloLoSloAnalysisData) => void;
  parseApiJson: <T>(response: Response, fallbackError: string) => Promise<T>;
  pollExtractionJob: <T>(
    jobId: string,
    onStageUpdate: (stage: string) => void
  ) => Promise<{ data: T; extractedAt: string }>;
}

type NodeCategory = 'CLO' | 'LO' | 'SLO';

interface ConnectorSegment {
  key: string;
  rowId: string;
  kind: 'clo-lo' | 'lo-slo' | 'clo-slo';
  fromCategory: NodeCategory;
  fromText: string;
  toCategory: NodeCategory;
  toText: string;
  level: string;
  rationale: string;
  pathD: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface ExtractedDocSeed {
  cloCatalog: string[];
  loCatalog: string[];
  sloCatalog: string[];
  sourceText: string;
}

const DEFAULT_LEVEL_OPTIONS = ['สูง', 'ปานกลาง', 'ต่ำ', 'ต้องตรวจสอบเพิ่มเติม', 'ไม่พบ'];

function normalizeNodeText(val: string | undefined | null): string {
  return String(val ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNotFoundValue(val: string | undefined | null): boolean {
  const s = normalizeNodeText(val);
  return !s || s === 'ไม่พบ' || s === '-';
}

function uniqueOrdered(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  items.forEach((raw) => {
    const cleaned = normalizeNodeText(raw);
    if (!cleaned || isNotFoundValue(cleaned)) return;
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  });
  return out;
}

function extractSeedFromDocs(
  tqf: TqfExtractedData | null,
  syllabus: SyllabusExtractedData | null
): ExtractedDocSeed {
  const parts: string[] = [];

  const courseCode = tqf?.generalInfo.courseCode || syllabus?.courseInfo.courseCode || '';
  const courseTitle =
    tqf?.generalInfo.courseTitleTh ||
    syllabus?.courseInfo.courseTitleTh ||
    tqf?.generalInfo.courseTitleEn ||
    syllabus?.courseInfo.courseTitleEn ||
    '';
  const program = tqf?.programName || tqf?.generalInfo.curriculumAndType || '';

  if (courseCode || courseTitle || program) {
    parts.push(
      `บริบทรายวิชา:\n- รายวิชา: ${[courseCode, courseTitle].filter(Boolean).join(' ')}${
        program ? `\n- หลักสูตร/ระดับ: ${program}` : ''
      }`
    );
  }

  const cloCatalogRaw: string[] = [];
  if (tqf?.aimsAndObjectives.clos?.length) {
    tqf.aimsAndObjectives.clos.forEach((c, idx) => {
      const code = normalizeNodeText(c.code) || `CLO ${idx + 1}`;
      const desc = normalizeNodeText(c.description);
      const label = desc ? `${code}: ${desc}` : code;
      cloCatalogRaw.push(label);
    });
  }
  const cloCatalog = uniqueOrdered(cloCatalogRaw);
  if (cloCatalog.length > 0) {
    parts.push(`รายการ CLO (จากเอกสาร มคอ.):\n${cloCatalog.join('\n')}`);
  }

  const loCatalogRaw: string[] = [];
  if (syllabus?.learningOutcomes?.length) {
    syllabus.learningOutcomes.forEach((lo, idx) => {
      const code = normalizeNodeText(lo.code) || `LO ${idx + 1}`;
      const desc = normalizeNodeText(lo.description);
      loCatalogRaw.push(desc ? `${code}: ${desc}` : code);
    });
  }
  if (tqf?.aimsAndObjectives.courseAims?.length) {
    tqf.aimsAndObjectives.courseAims.forEach((aim, idx) => {
      const cleaned = normalizeNodeText(aim);
      if (cleaned) loCatalogRaw.push(`จุดมุ่งหมายรายวิชา ${idx + 1}: ${cleaned}`);
    });
  }
  if (tqf?.learningOutcomesDevelopment?.domains?.length) {
    tqf.learningOutcomesDevelopment.domains.forEach((d) => {
      const domainName = normalizeNodeText(d.domainName);
      (d.outcomes || []).forEach((o) => {
        const cleaned = normalizeNodeText(o);
        if (cleaned) {
          loCatalogRaw.push(domainName ? `[${domainName}] ${cleaned}` : cleaned);
        }
      });
    });
  }
  const loCatalog = uniqueOrdered(loCatalogRaw);
  if (loCatalog.length > 0) {
    parts.push(`รายการ LO (จากเอกสาร มคอ. และคอร์สซิลลาบัส):\n${loCatalog.join('\n')}`);
  }

  const sloCatalogRaw: string[] = [];
  const weeklyLines: string[] = [];
  if (syllabus?.weeklySchedule?.length) {
    syllabus.weeklySchedule.forEach((w, idx) => {
      const weekLabel = normalizeNodeText(w.week) || `สัปดาห์ที่ ${idx + 1}`;
      const los = (w.learningOutcomes || []).map(normalizeNodeText).filter(Boolean);
      const subs = (w.subtopics || []).map(normalizeNodeText).filter(Boolean);
      const topic = normalizeNodeText(w.topics);

      if (los.length > 0) {
        los.forEach((loItem) => {
          sloCatalogRaw.push(loItem);
        });
      }
      if (los.length > 0 || subs.length > 0 || topic) {
        weeklyLines.push(
          `${weekLabel}: ${topic || '-'}${
            subs.length ? ` | หัวข้อย่อย: ${subs.join('; ')}` : ''
          }${los.length ? ` | SLO/ผลลัพธ์ประจำสัปดาห์: ${los.join(', ')}` : ''}`
        );
      }
    });
  } else if (tqf?.teachingAndAssessmentPlan.weeklyPlan?.length) {
    tqf.teachingAndAssessmentPlan.weeklyPlan.forEach((w, idx) => {
      const weekLabel = normalizeNodeText(w.week) || `สัปดาห์ที่ ${idx + 1}`;
      const los = (w.learningOutcomes || []).map(normalizeNodeText).filter(Boolean);
      const topic = normalizeNodeText(w.topic);

      if (los.length > 0) {
        los.forEach((loItem) => {
          sloCatalogRaw.push(loItem);
        });
      }
      if (los.length > 0 || topic) {
        weeklyLines.push(
          `${weekLabel}: ${topic || '-'}${
            los.length ? ` | SLO/ผลลัพธ์ประจำสัปดาห์: ${los.join(', ')}` : ''
          }`
        );
      }
    });
  }

  if (syllabus?.courseObjectives?.length) {
    syllabus.courseObjectives.forEach((obj, idx) => {
      const cleaned = normalizeNodeText(obj);
      if (cleaned) {
        sloCatalogRaw.push(`วัตถุประสงค์ผู้เรียน ${idx + 1}: ${cleaned}`);
      }
    });
  }

  const sloCatalog = uniqueOrdered(sloCatalogRaw);
  if (sloCatalog.length > 0) {
    parts.push(
      `รายการ SLO / ผลลัพธ์การเรียนรู้ของผู้เรียนประจำสัปดาห์ (จากแผนการสอน):\n${sloCatalog.join('\n')}`
    );
  }
  if (weeklyLines.length > 0) {
    parts.push(`บริบทแผนการเรียนรายสัปดาห์:\n${weeklyLines.join('\n')}`);
  }

  if (syllabus?.relationshipMappings?.length) {
    const mapLines = syllabus.relationshipMappings
      .map((m) =>
        [
          m.cloCode ? `CLO: ${m.cloCode}` : '',
          m.ploCode ? `PLO: ${m.ploCode}` : '',
          m.relatedWeeks ? `สัปดาห์: ${m.relatedWeeks}` : '',
          m.assessmentItems ? `การประเมิน: ${m.assessmentItems}` : '',
        ]
          .filter(Boolean)
          .join(' | ')
      )
      .filter(Boolean);
    if (mapLines.length > 0) {
      parts.push(`ตารางความสัมพันธ์อ้างอิงจากคอร์สซิลลาบัส:\n${mapLines.join('\n')}`);
    }
  }

  return {
    cloCatalog,
    loCatalog,
    sloCatalog,
    sourceText: parts.join('\n\n'),
  };
}

function createEmptyAnalysisData(seed?: ExtractedDocSeed): CloLoSloAnalysisData {
  return {
    scaleLegend:
      'สูง: สอดคล้องตรงประเด็นทั้งความรู้ ทักษะ และพฤติกรรมที่คาดหวัง | ปานกลาง: สอดคล้องบางส่วนหรือสนับสนุนทางอ้อม | ต่ำ: เชื่อมโยงเชิงบริบทเล็กน้อย | ไม่พบ: ไม่ปรากฏความเชื่อมโยงจากข้อมูลต้นฉบับ',
    clarificationNotes: '',
    cloCatalog: seed?.cloCatalog ?? [],
    loCatalog: seed?.loCatalog ?? [],
    sloCatalog: seed?.sloCatalog ?? [],
    rows: [],
    unlinkedItems: [],
    observations: [],
    recommendations: [],
    analyzedAt: new Date().toISOString(),
  };
}

function escapeCsvCell(value: string): string {
  const s = (value ?? '').replace(/\r?\n/g, ' ').trim();
  if (/[",]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function buildMarkdownReport(data: CloLoSloAnalysisData): string {
  const escapePipe = (v: string) => (v || '').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');

  const lines: string[] = [];
  lines.push('### 1. ตารางความสัมพันธ์ CLO, LO และ SLO');
  lines.push('');
  if (data.scaleLegend) {
    lines.push(`> **เกณฑ์ระดับความสัมพันธ์:** ${data.scaleLegend}`);
    lines.push('');
  }
  lines.push(
    '| CLO (รหัสและข้อความ) | LO ที่เชื่อมโยง (รหัสและข้อความ) | SLO ที่เชื่อมโยง (รหัสและข้อความ) | ระดับความสัมพันธ์ | เหตุผลประกอบ |'
  );
  lines.push('|---|---|---|---|---|');
  data.rows.forEach((r) => {
    lines.push(
      `| ${escapePipe(r.clo || 'ไม่พบ')} | ${escapePipe(r.lo || 'ไม่พบ')} | ${escapePipe(
        r.slo || 'ไม่พบ'
      )} | ${escapePipe(r.relationshipLevel || 'ต้องตรวจสอบเพิ่มเติม')} | ${escapePipe(
        r.rationale || '-'
      )} |`
    );
  });

  lines.push('');
  lines.push('### 2. รายการที่ยังไม่เชื่อมโยง');
  lines.push('');
  if (data.unlinkedItems.length === 0) {
    lines.push('ไม่พบรายการที่ยังไม่เชื่อมโยงจากข้อมูลที่ให้มา');
  } else {
    data.unlinkedItems.forEach((item, idx) => {
      lines.push(
        `${idx + 1}. **[${item.category}]** ${item.itemText} — ${item.reason || 'ต้องตรวจสอบเพิ่มเติม'}`
      );
    });
  }

  lines.push('');
  lines.push('### 3. ข้อสังเกตและข้อเสนอแนะ');
  lines.push('');
  lines.push('**ข้อสังเกตจากข้อมูลต้นฉบับ:**');
  if (data.observations.length === 0) {
    lines.push('- ไม่มีข้อสังเกตเพิ่มเติม');
  } else {
    data.observations.forEach((obs) => lines.push(`- ${obs}`));
  }

  lines.push('');
  lines.push('**ข้อเสนอแนะในการปรับปรุง (ข้อเสนอ ไม่ใช่ข้อมูลต้นฉบับ):**');
  if (data.recommendations.length === 0) {
    lines.push('- ไม่มีข้อเสนอแนะเพิ่มเติม');
  } else {
    data.recommendations.forEach((rec) => lines.push(`- ${rec}`));
  }

  return lines.join('\n');
}

function getStrokeStyleForLevel(level: string): {
  stroke: string;
  dashArray?: string;
  badgeClass: string;
} {
  const normalized = normalizeNodeText(level);
  if (normalized === 'สูง') {
    return {
      stroke: '#059669',
      badgeClass: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    };
  }
  if (normalized === 'ปานกลาง') {
    return {
      stroke: '#1d4ed8',
      badgeClass: 'text-blue-800 bg-blue-50 border-blue-200',
    };
  }
  if (normalized === 'ต่ำ') {
    return {
      stroke: '#d97706',
      dashArray: '6 4',
      badgeClass: 'text-amber-800 bg-amber-50 border-amber-200',
    };
  }
  if (normalized === 'ไม่พบ') {
    return {
      stroke: '#94a3b8',
      dashArray: '3 4',
      badgeClass: 'text-slate-600 bg-slate-100 border-slate-200',
    };
  }
  return {
    stroke: '#ea580c',
    dashArray: '4 4',
    badgeClass: 'text-orange-800 bg-orange-50 border-orange-200',
  };
}

export const CloLoSloAlignmentSection: React.FC<CloLoSloAlignmentSectionProps> = ({
  tqf,
  syllabus,
  data,
  onChangeData,
  parseApiJson,
  pollExtractionJob,
}) => {
  const docSeed = useMemo(() => extractSeedFromDocs(tqf, syllabus), [tqf, syllabus]);
  const autoExtractedText = docSeed.sourceText;

  const [rawInputText, setRawInputText] = useState<string>(autoExtractedText);
  const [hasManuallyEditedInput, setHasManuallyEditedInput] = useState<boolean>(false);
  const [customDefinitions, setCustomDefinitions] = useState<string>('');
  const [customScaleCriteria, setCustomScaleCriteria] = useState<string>('');
  const [showAdvancedInput, setShowAdvancedInput] = useState<boolean>(false);

  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analyzeStage, setAnalyzeStage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedMd, setCopiedMd] = useState<boolean>(false);

  // Interactive focus for 3-table SVG connector board
  const [focusedNode, setFocusedNode] = useState<{ category: NodeCategory; text: string } | null>(
    null
  );
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [hoveredRowId, setHoveredRowId] = useState<string | null>(null);

  // Add / Edit individual items inside CLO, LO, or SLO dedicated tables
  const [addingNodeCategory, setAddingNodeCategory] = useState<NodeCategory | null>(null);
  const [newNodeText, setNewNodeText] = useState<string>('');
  const [editingNode, setEditingNode] = useState<{
    category: NodeCategory;
    originalText: string;
    draftText: string;
  } | null>(null);

  // Add / Edit relationship link (line)
  const [isAddingLink, setIsAddingLink] = useState<boolean>(false);
  const [newLinkDraft, setNewLinkDraft] = useState<Omit<CloLoSloAlignmentRow, 'id'>>({
    clo: '',
    lo: '',
    slo: '',
    relationshipLevel: 'สูง',
    rationale: '',
  });
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [linkDraft, setLinkDraft] = useState<Omit<CloLoSloAlignmentRow, 'id'>>({
    clo: '',
    lo: '',
    slo: '',
    relationshipLevel: 'สูง',
    rationale: '',
  });

  // Unlinked items add/edit
  const [isAddingUnlinked, setIsAddingUnlinked] = useState<boolean>(false);
  const [newUnlinkedDraft, setNewUnlinkedDraft] = useState<Omit<CloLoSloUnlinkedItem, 'id'>>({
    category: 'SLO',
    itemText: '',
    reason: '',
  });
  const [editingUnlinkedId, setEditingUnlinkedId] = useState<string | null>(null);
  const [unlinkedDraft, setUnlinkedDraft] = useState<Omit<CloLoSloUnlinkedItem, 'id'>>({
    category: 'SLO',
    itemText: '',
    reason: '',
  });

  // Observations & Recommendations add/edit
  const [newObservation, setNewObservation] = useState<string>('');
  const [newRecommendation, setNewRecommendation] = useState<string>('');
  const [editingObsIdx, setEditingObsIdx] = useState<number | null>(null);
  const [editingObsText, setEditingObsText] = useState<string>('');
  const [editingRecIdx, setEditingRecIdx] = useState<number | null>(null);
  const [editingRecText, setEditingRecText] = useState<string>('');

  // DOM measurement refs for pixel-accurate SVG connector lines between the 3 tables
  const boardRef = useRef<HTMLDivElement | null>(null);
  const cloTableRef = useRef<HTMLDivElement | null>(null);
  const loTableRef = useRef<HTMLDivElement | null>(null);
  const sloTableRef = useRef<HTMLDivElement | null>(null);
  const cloRowRefs = useRef<Map<string, HTMLTableRowElement>>(new Map());
  const loRowRefs = useRef<Map<string, HTMLTableRowElement>>(new Map());
  const sloRowRefs = useRef<Map<string, HTMLTableRowElement>>(new Map());
  const [boardSize, setBoardSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [connectorSegments, setConnectorSegments] = useState<ConnectorSegment[]>([]);
  const addLinkPanelRef = useRef<HTMLDivElement | null>(null);
  const hasAutoAnalyzedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!hasManuallyEditedInput && autoExtractedText) {
      setRawInputText(autoExtractedText);
    }
  }, [autoExtractedText, hasManuallyEditedInput]);

  // Immediately seed the 3 tables from Step 1 & Step 2 when arriving with no data yet
  const currentData: CloLoSloAnalysisData = useMemo(() => {
    if (data) return data;
    return createEmptyAnalysisData(docSeed);
  }, [data, docSeed]);

  // Derive the 3 independent tables' items cleanly (catalog + linked rows + unlinked items)
  const cloItems = useMemo(
    () =>
      uniqueOrdered([
        ...(currentData.cloCatalog || []),
        ...currentData.rows.map((r) => r.clo),
        ...currentData.unlinkedItems.filter((u) => u.category === 'CLO').map((u) => u.itemText),
      ]),
    [currentData.cloCatalog, currentData.rows, currentData.unlinkedItems]
  );

  const loItems = useMemo(
    () =>
      uniqueOrdered([
        ...(currentData.loCatalog || []),
        ...currentData.rows.map((r) => r.lo),
        ...currentData.unlinkedItems.filter((u) => u.category === 'LO').map((u) => u.itemText),
      ]),
    [currentData.loCatalog, currentData.rows, currentData.unlinkedItems]
  );

  const sloItems = useMemo(
    () =>
      uniqueOrdered([
        ...(currentData.sloCatalog || []),
        ...currentData.rows.map((r) => r.slo),
        ...currentData.unlinkedItems.filter((u) => u.category === 'SLO').map((u) => u.itemText),
      ]),
    [currentData.sloCatalog, currentData.rows, currentData.unlinkedItems]
  );

  // Run AI analysis against /api/analyze/clo-lo-slo
  const runAnalysis = useCallback(
    async (sourceToAnalyze: string) => {
      const trimmedInput = sourceToAnalyze.trim();
      if (!trimmedInput) {
        setErrorMessage('กรุณากรอกหรือวางข้อมูล CLO, LO และ SLO ก่อนเริ่มการวิเคราะห์');
        return;
      }

      setErrorMessage(null);
      setIsAnalyzing(true);
      setAnalyzeStage('กำลังส่งข้อมูล CLO, LO และ SLO เพื่อวิเคราะห์ความสัมพันธ์...');

      try {
        const started = await fetchApiJson<{ jobId: string; stage?: string }>(
          '/api/analyze/clo-lo-slo',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              rawInputText: trimmedInput,
              customDefinitions,
              customScaleCriteria,
            }),
          },
          'ไม่สามารถเริ่มต้นการวิเคราะห์ความสัมพันธ์ CLO, LO และ SLO ได้',
          {
            onRetry: (attempt, max) => {
              setAnalyzeStage(`กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่อัตโนมัติ (${attempt}/${max})...`);
            },
          }
        );
        if (started.stage) setAnalyzeStage(started.stage);

        const result = await pollExtractionJob<CloLoSloAnalysisData>(
          started.jobId,
          setAnalyzeStage
        );

        const analyzed = result.data;
        const normalizedRows = (analyzed.rows || []).map((r, idx) => ({
          ...r,
          id: r.id || `rel-${Date.now()}-${idx + 1}`,
          clo: normalizeNodeText(r.clo) || 'ไม่พบ',
          lo: normalizeNodeText(r.lo) || 'ไม่พบ',
          slo: normalizeNodeText(r.slo) || 'ไม่พบ',
          relationshipLevel: normalizeNodeText(r.relationshipLevel) || 'ต้องตรวจสอบเพิ่มเติม',
          rationale: normalizeNodeText(r.rationale),
        }));

        const normalizedUnlinked = (analyzed.unlinkedItems || []).map((u, idx) => ({
          ...u,
          id: u.id || `unlinked-${Date.now()}-${idx + 1}`,
          itemText: normalizeNodeText(u.itemText),
          reason: normalizeNodeText(u.reason),
        }));

        onChangeData({
          ...analyzed,
          rows: normalizedRows,
          unlinkedItems: normalizedUnlinked,
          cloCatalog: uniqueOrdered([
            ...(analyzed.cloCatalog || []),
            ...normalizedRows.map((r) => r.clo),
            ...normalizedUnlinked.filter((u) => u.category === 'CLO').map((u) => u.itemText),
          ]),
          loCatalog: uniqueOrdered([
            ...(analyzed.loCatalog || []),
            ...normalizedRows.map((r) => r.lo),
            ...normalizedUnlinked.filter((u) => u.category === 'LO').map((u) => u.itemText),
          ]),
          sloCatalog: uniqueOrdered([
            ...(analyzed.sloCatalog || []),
            ...normalizedRows.map((r) => r.slo),
            ...normalizedUnlinked.filter((u) => u.category === 'SLO').map((u) => u.itemText),
          ]),
        });

        setFocusedNode(null);
        setSelectedRowId(null);
        setEditingNode(null);
        setAddingNodeCategory(null);
        setEditingLinkId(null);
        setIsAddingLink(false);
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'เกิดข้อผิดพลาดระหว่างวิเคราะห์ความสัมพันธ์ CLO, LO และ SLO'
        );
      } finally {
        setIsAnalyzing(false);
      }
    },
    [customDefinitions, customScaleCriteria, onChangeData, parseApiJson, pollExtractionJob]
  );

  // Auto-run analysis once on first visit to Pre-Step 3 when Step 1 / Step 2 data are already extracted
  useEffect(() => {
    if (
      !hasAutoAnalyzedRef.current &&
      !data &&
      !isAnalyzing &&
      autoExtractedText.trim().length > 0 &&
      (docSeed.cloCatalog.length > 0 || docSeed.loCatalog.length > 0)
    ) {
      hasAutoAnalyzedRef.current = true;
      void runAnalysis(autoExtractedText);
    }
  }, [data, isAnalyzing, autoExtractedText, docSeed.cloCatalog.length, docSeed.loCatalog.length, runAnalysis]);

  // Measure row DOM coordinates and compute smooth cubic Bezier curves between CLO -> LO -> SLO
  const recomputeConnectors = useCallback(() => {
    const boardEl = boardRef.current;
    if (!boardEl) return;

    const boardRect = boardEl.getBoundingClientRect();
    if (boardRect.width === 0 || boardRect.height === 0) return;
    setBoardSize({ width: boardRect.width, height: boardRect.height });

    const segments: ConnectorSegment[] = [];
    const offsetCounts = new Map<string, number>();

    const nextJitter = (endpointKey: string): number => {
      const count = offsetCounts.get(endpointKey) ?? 0;
      offsetCounts.set(endpointKey, count + 1);
      if (count === 0) return 0;
      const step = Math.ceil(count / 2) * 5;
      return count % 2 === 1 ? -step : step;
    };

    const getAnchor = (category: NodeCategory, rawText: string, side: 'left' | 'right') => {
      const text = normalizeNodeText(rawText);
      const map =
        category === 'CLO'
          ? cloRowRefs.current
          : category === 'LO'
            ? loRowRefs.current
            : sloRowRefs.current;
      const el = map.get(text);
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const x = (side === 'right' ? rect.right : rect.left) - boardRect.left;
      const baseY = rect.top - boardRect.top + rect.height / 2;
      const jitter = nextJitter(`${category}:${side}:${text}`);
      const clampedY = Math.max(
        rect.top - boardRect.top + 8,
        Math.min(rect.bottom - boardRect.top - 8, baseY + jitter)
      );
      return { x, y: clampedY };
    };

    currentData.rows.forEach((row) => {
      const cloText = normalizeNodeText(row.clo);
      const loText = normalizeNodeText(row.lo);
      const sloText = normalizeNodeText(row.slo);
      const hasClo = !isNotFoundValue(cloText);
      const hasLo = !isNotFoundValue(loText);
      const hasSlo = !isNotFoundValue(sloText);

      if (hasClo && hasLo) {
        const start = getAnchor('CLO', cloText, 'right');
        const end = getAnchor('LO', loText, 'left');
        if (start && end) {
          const dx = Math.max(28, Math.abs(end.x - start.x) * 0.48);
          const pathD = `M ${start.x} ${start.y} C ${start.x + dx} ${start.y}, ${end.x - dx} ${end.y}, ${end.x} ${end.y}`;
          segments.push({
            key: `${row.id}:clo-lo`,
            rowId: row.id,
            kind: 'clo-lo',
            fromCategory: 'CLO',
            fromText: cloText,
            toCategory: 'LO',
            toText: loText,
            level: row.relationshipLevel,
            rationale: row.rationale,
            pathD,
            x1: start.x,
            y1: start.y,
            x2: end.x,
            y2: end.y,
          });
        }
      }

      if (hasLo && hasSlo) {
        const start = getAnchor('LO', loText, 'right');
        const end = getAnchor('SLO', sloText, 'left');
        if (start && end) {
          const dx = Math.max(28, Math.abs(end.x - start.x) * 0.48);
          const pathD = `M ${start.x} ${start.y} C ${start.x + dx} ${start.y}, ${end.x - dx} ${end.y}, ${end.x} ${end.y}`;
          segments.push({
            key: `${row.id}:lo-slo`,
            rowId: row.id,
            kind: 'lo-slo',
            fromCategory: 'LO',
            fromText: loText,
            toCategory: 'SLO',
            toText: sloText,
            level: row.relationshipLevel,
            rationale: row.rationale,
            pathD,
            x1: start.x,
            y1: start.y,
            x2: end.x,
            y2: end.y,
          });
        }
      }

      // Direct CLO -> SLO arc when LO is "ไม่พบ"
      if (hasClo && !hasLo && hasSlo) {
        const start = getAnchor('CLO', cloText, 'right');
        const end = getAnchor('SLO', sloText, 'left');
        if (start && end) {
          const midX = (start.x + end.x) / 2;
          const arcY = Math.max(8, Math.min(start.y, end.y) - 26);
          const pathD = `M ${start.x} ${start.y} Q ${midX} ${arcY}, ${end.x} ${end.y}`;
          segments.push({
            key: `${row.id}:clo-slo`,
            rowId: row.id,
            kind: 'clo-slo',
            fromCategory: 'CLO',
            fromText: cloText,
            toCategory: 'SLO',
            toText: sloText,
            level: row.relationshipLevel,
            rationale: row.rationale,
            pathD,
            x1: start.x,
            y1: start.y,
            x2: end.x,
            y2: end.y,
          });
        }
      }
    });

    setConnectorSegments(segments);
  }, [currentData.rows]);

  useLayoutEffect(() => {
    recomputeConnectors();
    const rafId = requestAnimationFrame(recomputeConnectors);
    const timerId = window.setTimeout(recomputeConnectors, 160);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => recomputeConnectors());
      [boardRef.current, cloTableRef.current, loTableRef.current, sloTableRef.current].forEach(
        (el) => {
          if (el) observer?.observe(el);
        }
      );
    }

    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.ready.then(() => recomputeConnectors());
    }

    const onResize = () => recomputeConnectors();
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      observer?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [recomputeConnectors, cloItems, loItems, sloItems, editingNode, addingNodeCategory, isAddingLink]);

  // Determine which row IDs & nodes are highlighted when user hovers/selects a node or line
  const activeRowIds = useMemo(() => {
    const ids = new Set<string>();
    if (hoveredRowId) {
      ids.add(hoveredRowId);
      return ids;
    }
    if (selectedRowId) {
      ids.add(selectedRowId);
      return ids;
    }
    if (focusedNode) {
      currentData.rows.forEach((r) => {
        if (
          (focusedNode.category === 'CLO' && normalizeNodeText(r.clo) === focusedNode.text) ||
          (focusedNode.category === 'LO' && normalizeNodeText(r.lo) === focusedNode.text) ||
          (focusedNode.category === 'SLO' && normalizeNodeText(r.slo) === focusedNode.text)
        ) {
          ids.add(r.id);
        }
      });
    }
    return ids;
  }, [hoveredRowId, selectedRowId, focusedNode, currentData.rows]);

  const hasActiveFilter = Boolean(hoveredRowId || selectedRowId || focusedNode);

  const isNodeHighlighted = (category: NodeCategory, text: string): boolean => {
    if (!hasActiveFilter) return false;
    if (focusedNode && focusedNode.category === category && focusedNode.text === text) return true;
    return currentData.rows.some((r) => {
      if (!activeRowIds.has(r.id)) return false;
      if (category === 'CLO') return normalizeNodeText(r.clo) === text;
      if (category === 'LO') return normalizeNodeText(r.lo) === text;
      return normalizeNodeText(r.slo) === text;
    });
  };

  const updateData = (updater: (prev: CloLoSloAnalysisData) => CloLoSloAnalysisData) => {
    const base = data ?? createEmptyAnalysisData(docSeed);
    const withCatalogs: CloLoSloAnalysisData = {
      ...base,
      cloCatalog: uniqueOrdered([
        ...(base.cloCatalog || []),
        ...base.rows.map((r) => r.clo),
        ...base.unlinkedItems.filter((u) => u.category === 'CLO').map((u) => u.itemText),
      ]),
      loCatalog: uniqueOrdered([
        ...(base.loCatalog || []),
        ...base.rows.map((r) => r.lo),
        ...base.unlinkedItems.filter((u) => u.category === 'LO').map((u) => u.itemText),
      ]),
      sloCatalog: uniqueOrdered([
        ...(base.sloCatalog || []),
        ...base.rows.map((r) => r.slo),
        ...base.unlinkedItems.filter((u) => u.category === 'SLO').map((u) => u.itemText),
      ]),
    };
    onChangeData({
      ...updater(withCatalogs),
      analyzedAt: base.analyzedAt || new Date().toISOString(),
    });
  };

  const handleReloadFromDocs = () => {
    setRawInputText(autoExtractedText);
    setHasManuallyEditedInput(false);
    setErrorMessage(null);
    updateData((prev) => ({
      ...prev,
      cloCatalog: uniqueOrdered([...(prev.cloCatalog || []), ...docSeed.cloCatalog]),
      loCatalog: uniqueOrdered([...(prev.loCatalog || []), ...docSeed.loCatalog]),
      sloCatalog: uniqueOrdered([...(prev.sloCatalog || []), ...docSeed.sloCatalog]),
    }));
  };

  // CRUD for Individual Items in CLO / LO / SLO Tables
  const handleAddNodeItem = (category: NodeCategory) => {
    const cleaned = normalizeNodeText(newNodeText);
    if (!cleaned) return;
    updateData((prev) => {
      const key =
        category === 'CLO' ? 'cloCatalog' : category === 'LO' ? 'loCatalog' : 'sloCatalog';
      return {
        ...prev,
        [key]: uniqueOrdered([...(prev[key] || []), cleaned]),
      };
    });
    setNewNodeText('');
    setAddingNodeCategory(null);
    setErrorMessage(null);
  };

  const handleSaveEditNodeItem = () => {
    if (!editingNode) return;
    const { category, originalText, draftText } = editingNode;
    const nextText = normalizeNodeText(draftText);
    if (!nextText) return;

    updateData((prev) => {
      const catalogKey =
        category === 'CLO' ? 'cloCatalog' : category === 'LO' ? 'loCatalog' : 'sloCatalog';
      const fieldKey = category === 'CLO' ? 'clo' : category === 'LO' ? 'lo' : 'slo';
      return {
        ...prev,
        [catalogKey]: uniqueOrdered(
          (prev[catalogKey] || []).map((item) => (item === originalText ? nextText : item))
        ),
        rows: prev.rows.map((r) =>
          normalizeNodeText(r[fieldKey]) === originalText ? { ...r, [fieldKey]: nextText } : r
        ),
        unlinkedItems: prev.unlinkedItems.map((u) =>
          u.category === category && normalizeNodeText(u.itemText) === originalText
            ? { ...u, itemText: nextText }
            : u
        ),
      };
    });

    if (focusedNode && focusedNode.category === category && focusedNode.text === originalText) {
      setFocusedNode({ category, text: nextText });
    }
    setEditingNode(null);
  };

  const handleDeleteNodeItem = (category: NodeCategory, text: string) => {
    updateData((prev) => {
      const catalogKey =
        category === 'CLO' ? 'cloCatalog' : category === 'LO' ? 'loCatalog' : 'sloCatalog';
      const fieldKey = category === 'CLO' ? 'clo' : category === 'LO' ? 'lo' : 'slo';

      const nextRows = prev.rows
        .map((r) =>
          normalizeNodeText(r[fieldKey]) === text ? { ...r, [fieldKey]: 'ไม่พบ' } : r
        )
        .filter(
          (r) =>
            !(isNotFoundValue(r.clo) && isNotFoundValue(r.lo) && isNotFoundValue(r.slo))
        );

      return {
        ...prev,
        [catalogKey]: (prev[catalogKey] || []).filter((item) => item !== text),
        rows: nextRows,
        unlinkedItems: prev.unlinkedItems.filter(
          (u) => !(u.category === category && normalizeNodeText(u.itemText) === text)
        ),
      };
    });

    if (focusedNode && focusedNode.category === category && focusedNode.text === text) {
      setFocusedNode(null);
    }
    if (editingNode && editingNode.category === category && editingNode.originalText === text) {
      setEditingNode(null);
    }
  };

  const handleQuickStartLinkFromNode = (category: NodeCategory, text: string) => {
    setIsAddingLink(true);
    setNewLinkDraft((prev) => ({
      ...prev,
      clo: category === 'CLO' ? text : prev.clo || cloItems[0] || '',
      lo: category === 'LO' ? text : prev.lo || loItems[0] || '',
      slo: category === 'SLO' ? text : prev.slo || sloItems[0] || '',
    }));
    setTimeout(() => {
      addLinkPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 40);
  };

  // CRUD for Relationship Connector Lines (rows)
  const handleAddLink = () => {
    const clo = normalizeNodeText(newLinkDraft.clo) || 'ไม่พบ';
    const lo = normalizeNodeText(newLinkDraft.lo) || 'ไม่พบ';
    const slo = normalizeNodeText(newLinkDraft.slo) || 'ไม่พบ';
    const activeCount = [clo, lo, slo].filter((v) => !isNotFoundValue(v)).length;
    if (activeCount < 2) {
      setErrorMessage(
        'กรุณาเลือกอย่างน้อย 2 ตาราง (เช่น CLO กับ LO, LO กับ SLO หรือ CLO กับ SLO) เพื่อสร้างเส้นความสัมพันธ์'
      );
      return;
    }

    const created: CloLoSloAlignmentRow = {
      id: `rel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      clo,
      lo,
      slo,
      relationshipLevel: normalizeNodeText(newLinkDraft.relationshipLevel) || 'ต้องตรวจสอบเพิ่มเติม',
      rationale: normalizeNodeText(newLinkDraft.rationale),
    };

    updateData((prev) => ({
      ...prev,
      cloCatalog: uniqueOrdered([...(prev.cloCatalog || []), clo]),
      loCatalog: uniqueOrdered([...(prev.loCatalog || []), lo]),
      sloCatalog: uniqueOrdered([...(prev.sloCatalog || []), slo]),
      rows: [...prev.rows, created],
    }));

    setNewLinkDraft({
      clo: '',
      lo: '',
      slo: '',
      relationshipLevel: 'สูง',
      rationale: '',
    });
    setIsAddingLink(false);
    setSelectedRowId(created.id);
    setFocusedNode(null);
    setErrorMessage(null);
  };

  const handleStartEditLink = (row: CloLoSloAlignmentRow) => {
    setEditingLinkId(row.id);
    setLinkDraft({
      clo: isNotFoundValue(row.clo) ? '' : normalizeNodeText(row.clo),
      lo: isNotFoundValue(row.lo) ? '' : normalizeNodeText(row.lo),
      slo: isNotFoundValue(row.slo) ? '' : normalizeNodeText(row.slo),
      relationshipLevel: normalizeNodeText(row.relationshipLevel) || 'สูง',
      rationale: normalizeNodeText(row.rationale),
    });
  };

  const handleSaveEditLink = (id: string) => {
    const clo = normalizeNodeText(linkDraft.clo) || 'ไม่พบ';
    const lo = normalizeNodeText(linkDraft.lo) || 'ไม่พบ';
    const slo = normalizeNodeText(linkDraft.slo) || 'ไม่พบ';
    updateData((prev) => ({
      ...prev,
      cloCatalog: uniqueOrdered([...(prev.cloCatalog || []), clo]),
      loCatalog: uniqueOrdered([...(prev.loCatalog || []), lo]),
      sloCatalog: uniqueOrdered([...(prev.sloCatalog || []), slo]),
      rows: prev.rows.map((r) =>
        r.id === id
          ? {
              ...r,
              clo,
              lo,
              slo,
              relationshipLevel:
                normalizeNodeText(linkDraft.relationshipLevel) || 'ต้องตรวจสอบเพิ่มเติม',
              rationale: normalizeNodeText(linkDraft.rationale),
            }
          : r
      ),
    }));
    setEditingLinkId(null);
  };

  const handleDeleteLink = (id: string) => {
    updateData((prev) => ({
      ...prev,
      rows: prev.rows.filter((r) => r.id !== id),
    }));
    if (selectedRowId === id) setSelectedRowId(null);
    if (editingLinkId === id) setEditingLinkId(null);
  };

  // Unlinked items CRUD
  const handleAddUnlinked = () => {
    if (!newUnlinkedDraft.itemText.trim()) return;
    const item: CloLoSloUnlinkedItem = {
      id: `unlinked-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: newUnlinkedDraft.category,
      itemText: normalizeNodeText(newUnlinkedDraft.itemText),
      reason: normalizeNodeText(newUnlinkedDraft.reason) || 'ต้องตรวจสอบเพิ่มเติม',
    };
    updateData((prev) => ({
      ...prev,
      unlinkedItems: [...prev.unlinkedItems, item],
    }));
    setNewUnlinkedDraft({ category: 'SLO', itemText: '', reason: '' });
    setIsAddingUnlinked(false);
  };

  const handleSaveEditUnlinked = (id: string) => {
    updateData((prev) => ({
      ...prev,
      unlinkedItems: prev.unlinkedItems.map((it) =>
        it.id === id
          ? {
              ...it,
              category: unlinkedDraft.category,
              itemText: normalizeNodeText(unlinkedDraft.itemText) || it.itemText,
              reason: normalizeNodeText(unlinkedDraft.reason),
            }
          : it
      ),
    }));
    setEditingUnlinkedId(null);
  };

  const handleDeleteUnlinked = (id: string) => {
    updateData((prev) => ({
      ...prev,
      unlinkedItems: prev.unlinkedItems.filter((it) => it.id !== id),
    }));
    if (editingUnlinkedId === id) setEditingUnlinkedId(null);
  };

  // Observations & Recommendations CRUD
  const handleAddObservation = () => {
    if (!newObservation.trim()) return;
    updateData((prev) => ({
      ...prev,
      observations: [...prev.observations, newObservation.trim()],
    }));
    setNewObservation('');
  };

  const handleSaveObservation = (idx: number) => {
    if (!editingObsText.trim()) return;
    updateData((prev) => ({
      ...prev,
      observations: prev.observations.map((o, i) => (i === idx ? editingObsText.trim() : o)),
    }));
    setEditingObsIdx(null);
  };

  const handleDeleteObservation = (idx: number) => {
    updateData((prev) => ({
      ...prev,
      observations: prev.observations.filter((_, i) => i !== idx),
    }));
    if (editingObsIdx === idx) setEditingObsIdx(null);
  };

  const handleAddRecommendation = () => {
    if (!newRecommendation.trim()) return;
    updateData((prev) => ({
      ...prev,
      recommendations: [...prev.recommendations, newRecommendation.trim()],
    }));
    setNewRecommendation('');
  };

  const handleSaveRecommendation = (idx: number) => {
    if (!editingRecText.trim()) return;
    updateData((prev) => ({
      ...prev,
      recommendations: prev.recommendations.map((r, i) => (i === idx ? editingRecText.trim() : r)),
    }));
    setEditingRecIdx(null);
  };

  const handleDeleteRecommendation = (idx: number) => {
    updateData((prev) => ({
      ...prev,
      recommendations: prev.recommendations.filter((_, i) => i !== idx),
    }));
    if (editingRecIdx === idx) setEditingRecIdx(null);
  };

  // Exports
  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(buildMarkdownReport(currentData));
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 2000);
    } catch {
      setErrorMessage('ไม่สามารถคัดลอก Markdown ได้อัตโนมัติ กรุณาใช้ปุ่มดาวน์โหลดแทน');
    }
  };

  const handleDownloadMarkdown = () => {
    downloadTextFile(
      buildMarkdownReport(currentData),
      'ตารางความสัมพันธ์_CLO_LO_SLO.md',
      'text/markdown;charset=utf-8'
    );
  };

  const handleDownloadCsv = () => {
    const header = [
      'CLO (รหัสและข้อความ)',
      'LO ที่เชื่อมโยง (รหัสและข้อความ)',
      'SLO ที่เชื่อมโยง (รหัสและข้อความ)',
      'ระดับความสัมพันธ์',
      'เหตุผลประกอบ',
    ];
    const rows = currentData.rows.map((r) => [
      escapeCsvCell(r.clo || 'ไม่พบ'),
      escapeCsvCell(r.lo || 'ไม่พบ'),
      escapeCsvCell(r.slo || 'ไม่พบ'),
      escapeCsvCell(r.relationshipLevel || 'ต้องตรวจสอบเพิ่มเติม'),
      escapeCsvCell(r.rationale || ''),
    ]);
    const csv =
      '\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
    downloadTextFile(csv, 'ตารางความสัมพันธ์_CLO_LO_SLO.csv', 'text/csv;charset=utf-8');
  };

  const selectedRowsForInspector = useMemo(() => {
    if (selectedRowId) {
      return currentData.rows.filter((r) => r.id === selectedRowId);
    }
    if (focusedNode) {
      return currentData.rows.filter((r) => activeRowIds.has(r.id));
    }
    return [];
  }, [selectedRowId, focusedNode, currentData.rows, activeRowIds]);

  const buildSelectOptions = (catalog: string[], currentValue: string) => {
    const cleaned = normalizeNodeText(currentValue);
    if (cleaned && !isNotFoundValue(cleaned) && !catalog.includes(cleaned)) {
      return [cleaned, ...catalog];
    }
    return catalog;
  };

  // Helper to render one of the 3 dedicated tables (CLO / LO / SLO)
  const renderDedicatedTable = (params: {
    category: NodeCategory;
    title: string;
    subtitle: string;
    accentClass: string;
    dotColorClass: string;
    items: string[];
    tableRef: React.RefObject<HTMLDivElement | null>;
    rowRefMap: React.MutableRefObject<Map<string, HTMLTableRowElement>>;
    showLeftDot: boolean;
    showRightDot: boolean;
  }) => {
    const {
      category,
      title,
      subtitle,
      accentClass,
      dotColorClass,
      items,
      tableRef,
      rowRefMap,
      showLeftDot,
      showRightDot,
    } = params;

    return (
      <div
        ref={tableRef}
        className="bg-white border border-slate-200 rounded-xl flex flex-col relative z-20 overflow-visible"
      >
        <div className={`px-4 py-3 border-b border-slate-200 rounded-t-xl ${accentClass}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold tracking-tight text-slate-900">{title}</div>
              <div className="text-[11px] text-slate-600 tabular-nums">
                {subtitle} · {items.length} รายการ
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setAddingNodeCategory((prev) => (prev === category ? null : category));
                setNewNodeText('');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>เพิ่ม {category}</span>
            </button>
          </div>
        </div>

        {addingNodeCategory === category && (
          <div className="p-3 bg-blue-50/40 border-b border-slate-200 space-y-2">
            <textarea
              value={newNodeText}
              onChange={(e) => setNewNodeText(e.target.value)}
              rows={2}
              placeholder={`พิมพ์รหัสและข้อความ ${category} เช่น ${category} 1: ...`}
              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
            />
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setAddingNodeCategory(null)}
                className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => handleAddNodeItem(category)}
                disabled={!newNodeText.trim()}
                className="px-2.5 py-1 text-[11px] font-medium text-white bg-blue-800 rounded hover:bg-blue-900 disabled:opacity-40 cursor-pointer"
              >
                บันทึก
              </button>
            </div>
          </div>
        )}

        <div className="flex-1">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 font-semibold">
                <th className="py-2 px-3 w-8 tabular-nums">#</th>
                <th className="py-2 px-2">รหัสและข้อความ {category}</th>
                <th className="py-2 px-2 w-[74px] text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-6 px-3 text-center text-[11px] text-slate-400">
                    ยังไม่มีรายการ {category} — กด &quot;เพิ่ม {category}&quot; หรือกดวิเคราะห์ด้านบน
                  </td>
                </tr>
              ) : (
                items.map((text, idx) => {
                  const isEditingThis =
                    editingNode?.category === category && editingNode.originalText === text;
                  const highlighted = isNodeHighlighted(category, text);
                  const isDirectFocus =
                    focusedNode?.category === category && focusedNode.text === text;
                  const linkCount = currentData.rows.filter((r) => {
                    const val =
                      category === 'CLO' ? r.clo : category === 'LO' ? r.lo : r.slo;
                    return normalizeNodeText(val) === text;
                  }).length;

                  return (
                    <tr
                      key={text}
                      ref={(el) => {
                        if (el) {
                          rowRefMap.current.set(text, el);
                        } else {
                          rowRefMap.current.delete(text);
                        }
                      }}
                      onClick={() => {
                        if (isEditingThis) return;
                        setSelectedRowId(null);
                        setFocusedNode((prev) =>
                          prev && prev.category === category && prev.text === text
                            ? null
                            : { category, text }
                        );
                      }}
                      className={`relative align-top transition-colors ${
                        isEditingThis
                          ? 'bg-blue-50/40'
                          : isDirectFocus
                            ? 'bg-blue-50 ring-1 ring-inset ring-blue-600 cursor-pointer'
                            : highlighted
                              ? 'bg-emerald-50/60 cursor-pointer'
                              : hasActiveFilter
                                ? 'opacity-55 hover:opacity-100 cursor-pointer'
                                : 'hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      <td className="py-2.5 px-3 text-[11px] font-semibold text-slate-500 tabular-nums relative">
                        {showLeftDot && linkCount > 0 && (
                          <span
                            aria-hidden="true"
                            className={`absolute -left-1.5 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-white shadow-xs ${dotColorClass}`}
                          />
                        )}
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-2 text-slate-900 leading-relaxed">
                        {isEditingThis ? (
                          <div
                            className="space-y-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <textarea
                              value={editingNode.draftText}
                              onChange={(e) =>
                                setEditingNode((prev) =>
                                  prev ? { ...prev, draftText: e.target.value } : null
                                )
                              }
                              rows={3}
                              className="w-full rounded border border-slate-300 bg-white p-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                            />
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingNode(null)}
                                className="px-2 py-0.5 text-[11px] text-slate-700 bg-white border border-slate-300 rounded cursor-pointer"
                              >
                                ยกเลิก
                              </button>
                              <button
                                type="button"
                                onClick={handleSaveEditNodeItem}
                                className="px-2 py-0.5 text-[11px] text-white bg-blue-800 rounded cursor-pointer"
                              >
                                บันทึก
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="whitespace-pre-line break-words">{text}</div>
                            <div className="mt-1 text-[10px] text-slate-500 tabular-nums">
                              {linkCount > 0 ? `เชื่อมโยง ${linkCount} เส้น` : 'ยังไม่เชื่อมโยง'}
                            </div>
                          </div>
                        )}
                      </td>
                      <td
                        className="py-2.5 px-2 text-right whitespace-nowrap relative"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {!isEditingThis && (
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleQuickStartLinkFromNode(category, text)}
                              title={`สร้างเส้นเชื่อมโยงจาก ${category} นี้`}
                              className="p-1 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingNode({
                                  category,
                                  originalText: text,
                                  draftText: text,
                                })
                              }
                              title={`แก้ไข ${category}`}
                              className="p-1 text-slate-400 hover:text-blue-800 hover:bg-blue-50 rounded cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteNodeItem(category, text)}
                              title={`ลบ ${category}`}
                              className="p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        {showRightDot && linkCount > 0 && (
                          <span
                            aria-hidden="true"
                            className={`absolute -right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-white shadow-xs ${dotColorClass}`}
                          />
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
    );
  };

  return (
    <div className="space-y-6">
      {/* INPUT & AI ANALYSIS PANEL */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="max-w-3xl space-y-1">
            <div className="text-xs font-medium text-blue-800">
              ก่อนขั้นตอนที่ 3 · ตาราง CLO / LO / SLO พร้อมเส้นแสดงความสัมพันธ์
            </div>
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900">
              ตาราง CLO / LO / SLO
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              แสดงข้อมูลแยกเป็น 3 ตาราง (
              <strong className="font-semibold text-slate-800">ตารางเฉพาะ CLO</strong>,{' '}
              <strong className="font-semibold text-slate-800">ตารางเฉพาะ LO</strong>,{' '}
              <strong className="font-semibold text-slate-800">ตารางเฉพาะ SLO</strong>) พร้อม{' '}
              <strong className="font-semibold text-slate-800">เส้นแสดงความสัมพันธ์</strong>{' '}
              ระหว่างแต่ละรายการ สามารถวิเคราะห์ด้วย AI หรือแก้ไข เพิ่ม และลบรายการ/เส้นเชื่อมได้โดยตรง
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {autoExtractedText && (
              <button
                type="button"
                onClick={handleReloadFromDocs}
                disabled={isAnalyzing}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>ดึงข้อมูลจาก มคอ. / ซิลลาบัส</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void runAnalysis(rawInputText)}
              disabled={isAnalyzing || !rawInputText.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>กำลังวิเคราะห์...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>วิเคราะห์ความสัมพันธ์ CLO / LO / SLO</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="clo-lo-slo-source-input"
              className="text-xs font-semibold text-slate-800"
            >
              ข้อมูลสำหรับวิเคราะห์ (ดึงอัตโนมัติจากขั้นตอนที่ 1–2 หรือวาง/แก้ไขรายการ CLO, LO และ SLO ได้ที่นี่)
            </label>
            <button
              type="button"
              onClick={() => setShowAdvancedInput((prev) => !prev)}
              className="text-xs font-medium text-blue-800 hover:underline cursor-pointer"
            >
              {showAdvancedInput
                ? 'ซ่อนตัวเลือกนิยามและเกณฑ์ระดับความสัมพันธ์'
                : '+ กำหนดนิยาม CLO/LO/SLO หรือเกณฑ์ระดับความสัมพันธ์เพิ่มเติม'}
            </button>
          </div>

          <textarea
            id="clo-lo-slo-source-input"
            value={rawInputText}
            onChange={(e) => {
              setRawInputText(e.target.value);
              setHasManuallyEditedInput(true);
            }}
            rows={6}
            placeholder={
              'วางข้อมูล CLO, LO และ SLO พร้อมรหัสและคำอธิบายที่นี่ เช่น:\nCLO 1: ...\nLO 1.1: ...\nSLO 1.1: ...'
            }
            className="w-full rounded-lg border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 leading-relaxed focus:bg-white focus:border-blue-700 focus:outline-none"
          />
        </div>

        {showAdvancedInput && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
            <div className="space-y-1.5">
              <label
                htmlFor="clo-lo-slo-definitions"
                className="text-xs font-semibold text-slate-700"
              >
                นิยามของ CLO / LO / SLO ตามที่สถาบันกำหนด (ถ้าแตกต่างจากมาตรฐาน)
              </label>
              <textarea
                id="clo-lo-slo-definitions"
                value={customDefinitions}
                onChange={(e) => setCustomDefinitions(e.target.value)}
                rows={3}
                placeholder="เช่น LO หมายถึง ผลลัพธ์การเรียนรู้ระดับหมวดวิชา (เว้นว่างหากใช้นิยามมาตรฐาน)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="clo-lo-slo-scale"
                className="text-xs font-semibold text-slate-700"
              >
                เกณฑ์ระดับความสัมพันธ์ที่สถาบันกำหนด (ถ้ามี)
              </label>
              <textarea
                id="clo-lo-slo-scale"
                value={customScaleCriteria}
                onChange={(e) => setCustomScaleCriteria(e.target.value)}
                rows={3}
                placeholder="ค่าเริ่มต้น: สูง / ปานกลาง / ต่ำ / ไม่พบ"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>
        )}

        {isAnalyzing && (
          <div className="flex items-center gap-2.5 p-3.5 bg-blue-50/70 border border-blue-200 rounded-lg text-xs text-blue-900">
            <Loader2 className="w-4 h-4 animate-spin text-blue-700 shrink-0" />
            <span>{analyzeStage || 'กำลังวิเคราะห์ความสัมพันธ์ CLO, LO และ SLO...'}</span>
          </div>
        )}

        {errorMessage && (
          <div className="flex items-start justify-between gap-3 p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-red-500 hover:text-red-800 cursor-pointer"
              aria-label="ปิดข้อความผิดพลาด"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </section>

      {currentData.clarificationNotes && (
        <section className="bg-amber-50/80 border border-amber-200 rounded-xl px-5 py-4 space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>หมายเหตุช่องว่างข้อมูล / ข้อควรยืนยันเพิ่มเติม</span>
          </div>
          <p className="text-xs sm:text-sm text-amber-950 leading-relaxed whitespace-pre-line">
            {currentData.clarificationNotes}
          </p>
        </section>
      )}

      {/* SECTION 1: 3 SEPARATE TABLES (CLO | LO | SLO) WITH VISUAL SVG RELATIONSHIP LINES */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-blue-800 shrink-0" />
              <span>1. ตาราง CLO / LO / SLO และเส้นแสดงความสัมพันธ์</span>
            </h3>
            <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
              CLO {cloItems.length} รายการ · LO {loItems.length} รายการ · SLO {sloItems.length}{' '}
              รายการ · เส้นความสัมพันธ์ {currentData.rows.length} เส้น (คลิกแถวหรือเส้นเชื่อมเพื่อเน้นดูรายละเอียด)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setFocusedNode(null);
                  setSelectedRowId(null);
                  setHoveredRowId(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>แสดงเส้นทั้งหมด</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIsAddingLink((prev) => {
                  const next = !prev;
                  if (next) {
                    setNewLinkDraft({
                      clo: cloItems[0] || '',
                      lo: loItems[0] || '',
                      slo: sloItems[0] || '',
                      relationshipLevel: 'สูง',
                      rationale: '',
                    });
                  }
                  return next;
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 transition-colors cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>เพิ่มเส้นความสัมพันธ์</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyMarkdown()}
              disabled={currentData.rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              {copiedMd ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedMd ? 'คัดลอกแล้ว' : 'คัดลอก Markdown'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              disabled={currentData.rows.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.md</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={currentData.rows.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.csv</span>
            </button>
          </div>
        </div>

        {/* Color Legend for Relationship Lines */}
        <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-semibold text-slate-900">สัญลักษณ์เส้นความสัมพันธ์:</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-6 h-0.5 bg-emerald-600" />
              <span>สูง</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-6 h-0.5 bg-blue-700" />
              <span>ปานกลาง</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-6 border-t-2 border-dashed border-amber-600" />
              <span>ต่ำ</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-6 border-t-2 border-dotted border-orange-600" />
              <span>ต้องตรวจสอบเพิ่มเติม</span>
            </span>
          </div>
          {currentData.scaleLegend && (
            <div className="text-[11px] text-slate-500">{currentData.scaleLegend}</div>
          )}
        </div>

        {/* Inline Add Relationship Link Form (with clean <select> dropdowns) */}
        {isAddingLink && (
          <div
            ref={addLinkPanelRef}
            className="p-5 bg-blue-50/40 border-b border-slate-200 space-y-3"
          >
            <div className="text-xs font-semibold text-blue-900">
              เพิ่มเส้นแสดงความสัมพันธ์ใหม่ (เลือกจับคู่รายการระหว่างตาราง CLO, LO และ SLO)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-700">
                  ตารางที่ 1: CLO (ต้นทาง)
                </label>
                <select
                  value={newLinkDraft.clo}
                  onChange={(e) => setNewLinkDraft((p) => ({ ...p, clo: e.target.value }))}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  <option value="">-- ไม่พบ / ไม่เชื่อมโยง CLO --</option>
                  {buildSelectOptions(cloItems, newLinkDraft.clo).map((it) => (
                    <option key={it} value={it}>
                      {it}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-700">
                  ตารางที่ 2: LO ที่เชื่อมโยง
                </label>
                <select
                  value={newLinkDraft.lo}
                  onChange={(e) => setNewLinkDraft((p) => ({ ...p, lo: e.target.value }))}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  <option value="">-- ไม่พบ / ไม่เชื่อมโยง LO --</option>
                  {buildSelectOptions(loItems, newLinkDraft.lo).map((it) => (
                    <option key={it} value={it}>
                      {it}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-700">
                  ตารางที่ 3: SLO ที่เชื่อมโยง
                </label>
                <select
                  value={newLinkDraft.slo}
                  onChange={(e) => setNewLinkDraft((p) => ({ ...p, slo: e.target.value }))}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  <option value="">-- ไม่พบ / ไม่เชื่อมโยง SLO --</option>
                  {buildSelectOptions(sloItems, newLinkDraft.slo).map((it) => (
                    <option key={it} value={it}>
                      {it}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-700">ระดับความสัมพันธ์</label>
                <select
                  value={newLinkDraft.relationshipLevel}
                  onChange={(e) =>
                    setNewLinkDraft((p) => ({ ...p, relationshipLevel: e.target.value }))
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  {DEFAULT_LEVEL_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-3 space-y-1">
                <label className="text-[11px] font-medium text-slate-700">เหตุผลประกอบ</label>
                <input
                  type="text"
                  value={newLinkDraft.rationale}
                  onChange={(e) => setNewLinkDraft((p) => ({ ...p, rationale: e.target.value }))}
                  placeholder="อธิบายเหตุผลความเชื่อมโยงโดยอ้างอิงถ้อยคำต้นฉบับ..."
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAddingLink(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleAddLink}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>สร้างเส้นความสัมพันธ์</span>
              </button>
            </div>
          </div>
        )}

        {/* 3-TABLE VISUAL DIAGRAM WITH SVG RELATIONSHIP LINES */}
        <div className="p-5 overflow-x-auto bg-slate-50/40">
          <div ref={boardRef} className="relative min-w-[960px] py-2">
            {/* SVG Connector Overlay spanning the gaps between the 3 tables */}
            {boardSize.width > 0 && boardSize.height > 0 && (
              <svg
                width={boardSize.width}
                height={boardSize.height}
                viewBox={`0 0 ${boardSize.width} ${boardSize.height}`}
                className="absolute inset-0 pointer-events-none z-30 overflow-visible"
                aria-label="เส้นแสดงความสัมพันธ์ระหว่าง CLO, LO และ SLO"
              >
                {connectorSegments.map((seg) => {
                  const style = getStrokeStyleForLevel(seg.level);
                  const isActive = activeRowIds.has(seg.rowId);
                  const opacity = hasActiveFilter ? (isActive ? 1 : 0.14) : 0.82;
                  const strokeWidth = isActive ? 3.2 : 2.1;
                  const dashArray =
                    seg.kind === 'clo-slo'
                      ? style.dashArray || '6 3'
                      : style.dashArray;

                  return (
                    <g key={seg.key}>
                      {/* Invisible wide hit target for easy click/hover on relationship lines */}
                      <path
                        d={seg.pathD}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={14}
                        className="pointer-events-auto cursor-pointer"
                        onMouseEnter={() => setHoveredRowId(seg.rowId)}
                        onMouseLeave={() => setHoveredRowId(null)}
                        onClick={() => {
                          setFocusedNode(null);
                          setSelectedRowId((prev) => (prev === seg.rowId ? null : seg.rowId));
                        }}
                      >
                        <title>
                          {`${seg.fromText} -> ${seg.toText} (ระดับ: ${seg.level})${
                            seg.rationale ? `\nเหตุผล: ${seg.rationale}` : ''
                          }`}
                        </title>
                      </path>

                      {/* Visible Bezier connector line */}
                      <path
                        d={seg.pathD}
                        fill="none"
                        stroke={style.stroke}
                        strokeWidth={strokeWidth}
                        strokeDasharray={dashArray}
                        strokeLinecap="round"
                        opacity={opacity}
                        className="transition-opacity duration-150"
                      />

                      {/* Endpoint anchors */}
                      <circle
                        cx={seg.x1}
                        cy={seg.y1}
                        r={isActive ? 3.8 : 2.8}
                        fill={style.stroke}
                        opacity={opacity}
                      />
                      <circle
                        cx={seg.x2}
                        cy={seg.y2}
                        r={isActive ? 3.8 : 2.8}
                        fill={style.stroke}
                        opacity={opacity}
                      />
                    </g>
                  );
                })}
              </svg>
            )}

            {/* 3 Dedicated Tables Grid */}
            <div className="grid grid-cols-3 gap-14 lg:gap-20 items-start">
              {renderDedicatedTable({
                category: 'CLO',
                title: 'ตารางที่ 1: เฉพาะ CLO',
                subtitle: 'Course Learning Outcomes',
                accentClass: 'bg-blue-50/70',
                dotColorClass: 'bg-blue-700',
                items: cloItems,
                tableRef: cloTableRef,
                rowRefMap: cloRowRefs,
                showLeftDot: false,
                showRightDot: true,
              })}

              {renderDedicatedTable({
                category: 'LO',
                title: 'ตารางที่ 2: เฉพาะ LO',
                subtitle: 'Learning Outcomes',
                accentClass: 'bg-emerald-50/70',
                dotColorClass: 'bg-emerald-600',
                items: loItems,
                tableRef: loTableRef,
                rowRefMap: loRowRefs,
                showLeftDot: true,
                showRightDot: true,
              })}

              {renderDedicatedTable({
                category: 'SLO',
                title: 'ตารางที่ 3: เฉพาะ SLO',
                subtitle: 'Student Learning Outcomes',
                accentClass: 'bg-slate-100/90',
                dotColorClass: 'bg-slate-700',
                items: sloItems,
                tableRef: sloTableRef,
                rowRefMap: sloRowRefs,
                showLeftDot: true,
                showRightDot: false,
              })}
            </div>
          </div>
        </div>

        {/* ACTIVE SELECTION INSPECTOR BAR (with inline edit right in place) */}
        {selectedRowsForInspector.length > 0 && (
          <div className="px-6 py-4 bg-blue-50/50 border-t border-blue-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-blue-950">
                รายละเอียดเส้นความสัมพันธ์ที่เลือก ({selectedRowsForInspector.length} รายการ)
              </div>
              <button
                type="button"
                onClick={() => {
                  setFocusedNode(null);
                  setSelectedRowId(null);
                  setEditingLinkId(null);
                }}
                className="text-xs text-blue-800 hover:underline cursor-pointer"
              >
                ปิดการเลือก
              </button>
            </div>
            <div className="space-y-2">
              {selectedRowsForInspector.map((r) => {
                const style = getStrokeStyleForLevel(r.relationshipLevel);
                const isEditingHere = editingLinkId === r.id;

                if (isEditingHere) {
                  return (
                    <div
                      key={r.id}
                      className="p-4 bg-white border border-blue-300 rounded-lg space-y-3 text-xs"
                    >
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-slate-700">CLO</label>
                          <select
                            value={linkDraft.clo}
                            onChange={(e) => setLinkDraft((p) => ({ ...p, clo: e.target.value }))}
                            className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                          >
                            <option value="">-- ไม่พบ --</option>
                            {buildSelectOptions(cloItems, linkDraft.clo).map((it) => (
                              <option key={it} value={it}>
                                {it}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-slate-700">LO</label>
                          <select
                            value={linkDraft.lo}
                            onChange={(e) => setLinkDraft((p) => ({ ...p, lo: e.target.value }))}
                            className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                          >
                            <option value="">-- ไม่พบ --</option>
                            {buildSelectOptions(loItems, linkDraft.lo).map((it) => (
                              <option key={it} value={it}>
                                {it}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-slate-700">SLO</label>
                          <select
                            value={linkDraft.slo}
                            onChange={(e) => setLinkDraft((p) => ({ ...p, slo: e.target.value }))}
                            className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                          >
                            <option value="">-- ไม่พบ --</option>
                            {buildSelectOptions(sloItems, linkDraft.slo).map((it) => (
                              <option key={it} value={it}>
                                {it}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-slate-700">
                            ระดับความสัมพันธ์
                          </label>
                          <select
                            value={linkDraft.relationshipLevel}
                            onChange={(e) =>
                              setLinkDraft((p) => ({ ...p, relationshipLevel: e.target.value }))
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                          >
                            {buildSelectOptions(
                              DEFAULT_LEVEL_OPTIONS,
                              linkDraft.relationshipLevel
                            ).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="md:col-span-3 space-y-1">
                          <label className="text-[11px] font-medium text-slate-700">
                            เหตุผลประกอบ
                          </label>
                          <input
                            type="text"
                            value={linkDraft.rationale}
                            onChange={(e) =>
                              setLinkDraft((p) => ({ ...p, rationale: e.target.value }))
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingLinkId(null)}
                          className="px-3 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEditLink(r.id)}
                          className="px-3 py-1 text-xs font-medium text-white bg-blue-800 rounded cursor-pointer"
                        >
                          บันทึกการแก้ไข
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={r.id}
                    className="p-3 bg-white border border-blue-200 rounded-lg flex flex-col md:flex-row md:items-start justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-slate-900">
                        <span className="font-semibold">CLO:</span> <span>{r.clo}</span>
                        <span className="text-slate-400">→</span>
                        <span className="font-semibold">LO:</span> <span>{r.lo}</span>
                        <span className="text-slate-400">→</span>
                        <span className="font-semibold">SLO:</span> <span>{r.slo}</span>
                        <span
                          className={`ml-1 inline-block px-2 py-0.5 text-[11px] font-medium border rounded ${style.badgeClass}`}
                        >
                          {r.relationshipLevel}
                        </span>
                      </div>
                      {r.rationale && (
                        <p className="text-slate-600 leading-relaxed">
                          <strong className="text-slate-800">เหตุผลประกอบ:</strong> {r.rationale}
                        </p>
                      )}
                    </div>
                    <div className="inline-flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEditLink(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>แก้ไขเส้นนี้</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteLink(r.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-white border border-red-200 rounded hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>ลบ</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* RELATIONSHIP LINKS DETAIL LIST (for direct editing of level & rationale of every line) */}
        <div className="border-t border-slate-200">
          <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">
              รายการเส้นความสัมพันธ์และเหตุผลประกอบทั้งหมด ({currentData.rows.length} เส้น)
            </span>
            <span className="text-[11px] text-slate-500">
              แก้ไขระดับความสัมพันธ์หรือเหตุผลประกอบของแต่ละเส้นได้ที่นี่
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-white border-b border-slate-200 text-[11px] text-slate-600 font-semibold">
                  <th className="py-2.5 px-4 w-[19%]">CLO</th>
                  <th className="py-2.5 px-4 w-[19%]">LO ที่เชื่อมโยง</th>
                  <th className="py-2.5 px-4 w-[19%]">SLO ที่เชื่อมโยง</th>
                  <th className="py-2.5 px-4 w-[13%]">ระดับความสัมพันธ์</th>
                  <th className="py-2.5 px-4 w-[22%]">เหตุผลประกอบ</th>
                  <th className="py-2.5 px-3 w-[8%] text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {currentData.rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 px-6 text-center text-xs text-slate-500">
                      {isAnalyzing ? (
                        <span className="inline-flex items-center gap-2 text-blue-800">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>กำลังวิเคราะห์และสร้างเส้นแสดงความสัมพันธ์ระหว่างตารางทั้ง 3...</span>
                        </span>
                      ) : (
                        <>
                          ยังไม่มีเส้นความสัมพันธ์ — กดปุ่ม{' '}
                          <strong className="text-slate-700">
                            &quot;วิเคราะห์ความสัมพันธ์ CLO / LO / SLO&quot;
                          </strong>{' '}
                          หรือ{' '}
                          <strong className="text-slate-700">&quot;เพิ่มเส้นความสัมพันธ์&quot;</strong>{' '}
                          เพื่อเชื่อมโยงระหว่างตารางทั้ง 3
                        </>
                      )}
                    </td>
                  </tr>
                ) : (
                  currentData.rows.map((row) => {
                    const isEditing = editingLinkId === row.id;
                    const style = getStrokeStyleForLevel(row.relationshipLevel);
                    if (isEditing) {
                      return (
                        <tr key={row.id} className="bg-blue-50/30 align-top">
                          <td className="p-2">
                            <select
                              value={linkDraft.clo}
                              onChange={(e) => setLinkDraft((p) => ({ ...p, clo: e.target.value }))}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                            >
                              <option value="">-- ไม่พบ --</option>
                              {buildSelectOptions(cloItems, linkDraft.clo).map((it) => (
                                <option key={it} value={it}>
                                  {it}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2">
                            <select
                              value={linkDraft.lo}
                              onChange={(e) => setLinkDraft((p) => ({ ...p, lo: e.target.value }))}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                            >
                              <option value="">-- ไม่พบ --</option>
                              {buildSelectOptions(loItems, linkDraft.lo).map((it) => (
                                <option key={it} value={it}>
                                  {it}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2">
                            <select
                              value={linkDraft.slo}
                              onChange={(e) => setLinkDraft((p) => ({ ...p, slo: e.target.value }))}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                            >
                              <option value="">-- ไม่พบ --</option>
                              {buildSelectOptions(sloItems, linkDraft.slo).map((it) => (
                                <option key={it} value={it}>
                                  {it}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2">
                            <select
                              value={linkDraft.relationshipLevel}
                              onChange={(e) =>
                                setLinkDraft((p) => ({
                                  ...p,
                                  relationshipLevel: e.target.value,
                                }))
                              }
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                            >
                              {buildSelectOptions(
                                DEFAULT_LEVEL_OPTIONS,
                                linkDraft.relationshipLevel
                              ).map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2">
                            <textarea
                              value={linkDraft.rationale}
                              onChange={(e) =>
                                setLinkDraft((p) => ({ ...p, rationale: e.target.value }))
                              }
                              rows={2}
                              className="w-full rounded border border-slate-300 bg-white p-1.5 text-xs"
                            />
                          </td>
                          <td className="p-2 text-right whitespace-nowrap">
                            <div className="inline-flex flex-col gap-1">
                              <button
                                type="button"
                                onClick={() => handleSaveEditLink(row.id)}
                                className="px-2.5 py-1 text-[11px] font-medium text-white bg-blue-800 rounded cursor-pointer"
                              >
                                บันทึก
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingLinkId(null)}
                                className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer"
                              >
                                ยกเลิก
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    const isRowFocused = activeRowIds.has(row.id);
                    return (
                      <tr
                        key={row.id}
                        onMouseEnter={() => setHoveredRowId(row.id)}
                        onMouseLeave={() => setHoveredRowId(null)}
                        onClick={() => {
                          setFocusedNode(null);
                          setSelectedRowId((prev) => (prev === row.id ? null : row.id));
                        }}
                        className={`align-top cursor-pointer transition-colors ${
                          isRowFocused ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 px-4 text-slate-900 leading-relaxed">{row.clo}</td>
                        <td className="py-2.5 px-4 text-slate-800 leading-relaxed">{row.lo}</td>
                        <td className="py-2.5 px-4 text-slate-800 leading-relaxed">{row.slo}</td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 text-[11px] font-medium border rounded ${style.badgeClass}`}
                          >
                            {row.relationshipLevel}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 leading-relaxed">
                          {row.rationale || '-'}
                        </td>
                        <td
                          className="py-2.5 px-3 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleStartEditLink(row)}
                              title="แก้ไขเส้นความสัมพันธ์"
                              className="p-1 text-slate-500 hover:text-blue-800 hover:bg-blue-50 rounded cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteLink(row.id)}
                              title="ลบเส้นความสัมพันธ์"
                              className="p-1 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* SECTION 2: UNLINKED ITEMS */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">2. รายการที่ยังไม่เชื่อมโยง</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              แสดง CLO, LO หรือ SLO ที่ไม่พบความเชื่อมโยงพร้อมเหตุผลหรือข้อมูลที่ควรตรวจสอบเพิ่มเติม
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsAddingUnlinked((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>เพิ่มรายการที่ยังไม่เชื่อมโยง</span>
          </button>
        </div>

        {isAddingUnlinked && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
              <div>
                <label className="text-[11px] font-medium text-slate-700">ประเภท</label>
                <select
                  value={newUnlinkedDraft.category}
                  onChange={(e) =>
                    setNewUnlinkedDraft((p) => ({
                      ...p,
                      category: e.target.value as NodeCategory,
                    }))
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option value="CLO">CLO</option>
                  <option value="LO">LO</option>
                  <option value="SLO">SLO</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="text-[11px] font-medium text-slate-700">รหัสและข้อความต้นฉบับ</label>
                <input
                  type="text"
                  value={newUnlinkedDraft.itemText}
                  onChange={(e) =>
                    setNewUnlinkedDraft((p) => ({ ...p, itemText: e.target.value }))
                  }
                  placeholder="เช่น SLO 3.2: ..."
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
              <div className="md:col-span-3">
                <label className="text-[11px] font-medium text-slate-700">
                  เหตุผลหรือข้อมูลที่ควรตรวจสอบเพิ่มเติม
                </label>
                <input
                  type="text"
                  value={newUnlinkedDraft.reason}
                  onChange={(e) => setNewUnlinkedDraft((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="ระบุเหตุผลหรือจุดที่ควรตรวจสอบ..."
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAddingUnlinked(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleAddUnlinked}
                disabled={!newUnlinkedDraft.itemText.trim()}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 disabled:opacity-50 cursor-pointer"
              >
                บันทึก
              </button>
            </div>
          </div>
        )}

        {currentData.unlinkedItems.length === 0 ? (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs sm:text-sm text-slate-600">
            ไม่พบรายการที่ยังไม่เชื่อมโยงจากข้อมูลที่ให้มา
          </div>
        ) : (
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
            {currentData.unlinkedItems.map((item) => {
              const isEditing = editingUnlinkedId === item.id;
              if (isEditing) {
                return (
                  <div key={item.id} className="p-3.5 bg-blue-50/30 space-y-2.5">
                    <div className="grid grid-cols-1 md:grid-cols-6 gap-2.5">
                      <select
                        value={unlinkedDraft.category}
                        onChange={(e) =>
                          setUnlinkedDraft((p) => ({
                            ...p,
                            category: e.target.value as NodeCategory,
                          }))
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                      >
                        <option value="CLO">CLO</option>
                        <option value="LO">LO</option>
                        <option value="SLO">SLO</option>
                      </select>
                      <input
                        type="text"
                        value={unlinkedDraft.itemText}
                        onChange={(e) =>
                          setUnlinkedDraft((p) => ({ ...p, itemText: e.target.value }))
                        }
                        className="md:col-span-2 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={unlinkedDraft.reason}
                        onChange={(e) =>
                          setUnlinkedDraft((p) => ({ ...p, reason: e.target.value }))
                        }
                        className="md:col-span-3 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingUnlinkedId(null)}
                        className="px-2.5 py-1 text-xs text-slate-700 bg-white border border-slate-300 rounded cursor-pointer"
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEditUnlinked(item.id)}
                        className="px-2.5 py-1 text-xs text-white bg-blue-800 rounded cursor-pointer"
                      >
                        บันทึก
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={item.id}
                  className="p-3.5 flex items-start justify-between gap-3 text-xs sm:text-sm"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-start gap-2">
                      <span className="px-1.5 py-0.5 text-[11px] font-semibold bg-slate-100 border border-slate-300 text-slate-800 rounded shrink-0">
                        {item.category}
                      </span>
                      <span className="font-medium text-slate-900">{item.itemText}</span>
                    </div>
                    {item.reason && (
                      <p className="text-xs text-slate-600 leading-relaxed pl-1">{item.reason}</p>
                    )}
                  </div>
                  <div className="inline-flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingUnlinkedId(item.id);
                        setUnlinkedDraft({
                          category: item.category,
                          itemText: item.itemText,
                          reason: item.reason,
                        });
                      }}
                      className="p-1.5 text-slate-500 hover:text-blue-800 hover:bg-blue-50 rounded cursor-pointer"
                      title="แก้ไข"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteUnlinked(item.id)}
                      className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                      title="ลบ"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* SECTION 3: OBSERVATIONS & RECOMMENDATIONS */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h3 className="text-base font-semibold text-slate-900">3. ข้อสังเกตและข้อเสนอแนะ</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            แยกชัดเจนระหว่างข้อสังเกตจากข้อมูลต้นฉบับ และข้อเสนอแนะในการปรับปรุง
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="text-xs font-semibold text-slate-900">
              ข้อสังเกตจากข้อมูลต้นฉบับ (จุดที่สอดคล้อง / ซ้ำซ้อน / คลุมเครือ)
            </div>
            {currentData.observations.length === 0 ? (
              <p className="text-xs text-slate-500">ยังไม่มีรายการข้อสังเกต</p>
            ) : (
              <ul className="space-y-2 text-xs sm:text-[13px] text-slate-800">
                {currentData.observations.map((obs, idx) => (
                  <li
                    key={idx}
                    className="p-2.5 bg-slate-50 border border-slate-200 rounded-md flex items-start justify-between gap-2"
                  >
                    {editingObsIdx === idx ? (
                      <div className="flex-1 space-y-2">
                        <textarea
                          value={editingObsText}
                          onChange={(e) => setEditingObsText(e.target.value)}
                          rows={2}
                          className="w-full rounded border border-slate-300 bg-white p-2 text-xs"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingObsIdx(null)}
                            className="px-2 py-1 text-xs border border-slate-300 bg-white rounded cursor-pointer"
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveObservation(idx)}
                            className="px-2 py-1 text-xs text-white bg-blue-800 rounded cursor-pointer"
                          >
                            บันทึก
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <span className="leading-relaxed">{obs}</span>
                        <div className="inline-flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingObsIdx(idx);
                              setEditingObsText(obs);
                            }}
                            className="p-1 text-slate-400 hover:text-blue-800 rounded cursor-pointer"
                            title="แก้ไข"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteObservation(idx)}
                            className="p-1 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                            title="ลบ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={newObservation}
                onChange={(e) => setNewObservation(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddObservation();
                  }
                }}
                placeholder="เพิ่มข้อสังเกตจากข้อมูลต้นฉบับ..."
                className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddObservation}
                disabled={!newObservation.trim()}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>เพิ่ม</span>
              </button>
            </div>
          </div>

          <div className="border border-blue-200 bg-blue-50/25 rounded-lg p-4 space-y-3">
            <div>
              <div className="text-xs font-semibold text-blue-950">ข้อเสนอแนะในการปรับปรุง</div>
              <div className="text-[11px] text-blue-800">
                หมายเหตุ: ส่วนนี้เป็นข้อเสนอแนะเพื่อพัฒนาหลักสูตร ไม่ใช่ข้อมูลต้นฉบับ
              </div>
            </div>
            {currentData.recommendations.length === 0 ? (
              <p className="text-xs text-slate-500">ยังไม่มีรายการข้อเสนอแนะ</p>
            ) : (
              <ul className="space-y-2 text-xs sm:text-[13px] text-slate-800">
                {currentData.recommendations.map((rec, idx) => (
                  <li
                    key={idx}
                    className="p-2.5 bg-white border border-blue-100 rounded-md flex items-start justify-between gap-2"
                  >
                    {editingRecIdx === idx ? (
                      <div className="flex-1 space-y-2">
                        <textarea
                          value={editingRecText}
                          onChange={(e) => setEditingRecText(e.target.value)}
                          rows={2}
                          className="w-full rounded border border-slate-300 bg-white p-2 text-xs"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingRecIdx(null)}
                            className="px-2 py-1 text-xs border border-slate-300 bg-white rounded cursor-pointer"
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveRecommendation(idx)}
                            className="px-2 py-1 text-xs text-white bg-blue-800 rounded cursor-pointer"
                          >
                            บันทึก
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <span className="leading-relaxed">{rec}</span>
                        <div className="inline-flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRecIdx(idx);
                              setEditingRecText(rec);
                            }}
                            className="p-1 text-slate-400 hover:text-blue-800 rounded cursor-pointer"
                            title="แก้ไข"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRecommendation(idx)}
                            className="p-1 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                            title="ลบ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={newRecommendation}
                onChange={(e) => setNewRecommendation(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddRecommendation();
                  }
                }}
                placeholder="เพิ่มข้อเสนอแนะในการปรับปรุง..."
                className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddRecommendation}
                disabled={!newRecommendation.trim()}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>เพิ่ม</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
