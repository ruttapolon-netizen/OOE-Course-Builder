import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  Calendar,
  Check,
  ClipboardList,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Table as TableIcon,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  BUS22667_TEMPLATE_SESSIONS,
  createBus22667Stage9TemplateData,
  isLegacyOrPlaceholderStage9Data,
  synthesizeStage9TemplateFromCourseData,
  type RubricCriterion,
  type Stage3MappingData,
  type Stage9ActivityData,
  type Stage9ComparisonTable,
  type Stage9DiagramNode,
  type Stage9TemplateTaskItem,
  type SyllabusExtractedData,
  type TqfExtractedData,
} from '../types/studio';
import { buildStage9Export, downloadWordFile } from '../utils/exportUtils';

interface Stage9ActivityViewProps {
  weekNumber: number;
  weekTopic: string;
  data: Stage9ActivityData | null;
  tqfData?: TqfExtractedData | null;
  syllabusData?: SyllabusExtractedData | null;
  stage3Mapping?: Stage3MappingData | null;
  courseLabel?: string;
  isGenerating: boolean;
  stageMessage?: string;
  error?: string | null;
  isManualEditing?: boolean;
  onGenerate: () => void;
  onChange: (updated: Stage9ActivityData) => void;
  onSelectWeek?: (week: number) => void;
  onPopulateAllWeeks?: () => void;
}

export const Stage9ActivityView: React.FC<Stage9ActivityViewProps> = ({
  weekNumber,
  weekTopic,
  data,
  tqfData,
  syllabusData,
  stage3Mapping,
  courseLabel,
  isGenerating,
  stageMessage,
  error,
  isManualEditing = false,
  onGenerate,
  onChange,
  onSelectWeek,
  onPopulateAllWeeks,
}) => {
  const [viewMode, setViewMode] = useState<'template_doc' | 'visual_and_table' | 'worksheet_rubric'>('template_doc');
  const [showOriginalPdf, setShowOriginalPdf] = useState(false);
  const [editingTaskKind, setEditingTaskKind] = useState<'Formative' | 'Summative' | null>(null);
  const [taskDraft, setTaskDraft] = useState<Stage9TemplateTaskItem | null>(null);
  const [isEditingDiagram, setIsEditingDiagram] = useState(false);
  const [isEditingComparisonTable, setIsEditingComparisonTable] = useState(false);
  const [allWeeksNotice, setAllWeeksNotice] = useState<string | null>(null);

  // Legacy rubric / scenario states
  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [metaDraft, setMetaDraft] = useState<{
    activityTitle: string;
    activityType: string;
    groupMode: string;
    durationMinutes: number;
    alignedSloCodesText: string;
  } | null>(null);
  const [editingCriterionId, setEditingCriterionId] = useState<string | null>(null);
  const [criterionDraft, setCriterionDraft] = useState<RubricCriterion | null>(null);
  const [isAddingCriterion, setIsAddingCriterion] = useState(false);
  const [newCriterion, setNewCriterion] = useState<Omit<RubricCriterion, 'id'>>({
    criterion: '',
    sloCode: `SLO-${String(weekNumber).padStart(2, '0')}.1`,
    weightPoints: 5,
    excellent: '',
    good: '',
    fair: '',
    needsImprovement: '',
  });

  const svgDiagramRef = useRef<SVGSVGElement | null>(null);

  // Sync manual editing toggle from ApprovalGate at bottom of page
  useEffect(() => {
    if (isManualEditing) {
      setIsEditingDiagram(true);
      setIsEditingComparisonTable(true);
    }
  }, [isManualEditing]);

  // Automatically populate or upgrade Stage 9 with the BUS22667 Activity PDF structure
  useEffect(() => {
    if (!isGenerating && (!data || isLegacyOrPlaceholderStage9Data(data))) {
      const synthesized = synthesizeStage9TemplateFromCourseData({
        weekNumber,
        weekTopic,
        tqf: tqfData,
        syllabus: syllabusData,
        stage3: stage3Mapping,
        existing: null,
      });
      onChange(synthesized);
    }
  }, [weekNumber, data, isGenerating]);

  const effectiveData: Stage9ActivityData =
    data && !isLegacyOrPlaceholderStage9Data(data)
      ? data
      : synthesizeStage9TemplateFromCourseData({
          weekNumber,
          weekTopic,
          tqf: tqfData,
          syllabus: syllabusData,
          stage3: stage3Mapping,
          existing: null,
        });

  const formative = effectiveData.formativeTask!;
  const summative = effectiveData.summativeTask!;
  const diagramNodes: Stage9DiagramNode[] =
    formative.diagramNodes && formative.diagramNodes.length > 0
      ? formative.diagramNodes
      : createBus22667Stage9TemplateData(weekNumber).formativeTask!.diagramNodes!;

  const comparisonTable: Stage9ComparisonTable =
    summative.comparisonTable && summative.comparisonTable.rows.length > 0
      ? summative.comparisonTable
      : createBus22667Stage9TemplateData(weekNumber).summativeTask!.comparisonTable!;

  // Extract case study quote dynamically for the SVG root node
  const extractedCaseQuote = (() => {
    const match = formative.deliverableText.match(/«([^»]+)»/);
    if (match?.[1]) return `«${match[1]}»`;
    return formative.deliverableText;
  })();

  const handleLoadExactWeek02PdfTemplate = () => {
    if (onSelectWeek && weekNumber !== 2) {
      onSelectWeek(2);
    }
    const exactWeek2 = createBus22667Stage9TemplateData(2);
    onChange(exactWeek2);
  };

  const handleLoadCurrentWeekTemplate = () => {
    const templateForWeek = synthesizeStage9TemplateFromCourseData({
      weekNumber,
      weekTopic,
      tqf: tqfData,
      syllabus: syllabusData,
      stage3: stage3Mapping,
      existing: null,
    });
    onChange(templateForWeek);
  };

  const handlePopulateAll15Weeks = () => {
    if (onPopulateAllWeeks) {
      onPopulateAllWeeks();
      setAllWeeksNotice('สร้างเอกสารกิจกรรมการเรียนรู้ (Formative แผนผังสั้น + Summative ตารางเปรียบเทียบ + รูบริก 4 ระดับ) ครบทั้ง 15 สัปดาห์เรียบร้อยแล้ว');
      setTimeout(() => setAllWeeksNotice(null), 5000);
    } else {
      handleLoadCurrentWeekTemplate();
    }
  };

  const handleExportWord = () => {
    const label =
      courseLabel ||
      `${tqfData?.generalInfo?.courseCode || 'BUS22667'} ${tqfData?.generalInfo?.courseTitleTh || 'กฎหมายธุรกิจและภาษีอากร'}`.trim();
    const { html } = buildStage9Export(effectiveData, label);
    const weekPad = String(effectiveData.weekNumber || weekNumber).padStart(2, '0');
    downloadWordFile(html, `BUS22667_สัปดาห์_${weekPad}_กิจกรรมการเรียนรู้.doc`);
  };

  const handleDownloadDiagramPng = () => {
    const svgEl = svgDiagramRef.current;
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(svgEl);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1600;
      canvas.height = 680;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (!blob) return;
          const pngUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          const weekPad = String(effectiveData.weekNumber || weekNumber).padStart(2, '0');
          a.href = pngUrl;
          a.download = `BUS22667_สัปดาห์_${weekPad}_แผนผังสั้น_Formative.png`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(pngUrl);
        }, 'image/png');
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const startEditTask = (kind: 'Formative' | 'Summative') => {
    const target = kind === 'Formative' ? formative : summative;
    setEditingTaskKind(kind);
    setTaskDraft({ ...target });
  };

  const saveEditTask = () => {
    if (!editingTaskKind || !taskDraft) return;
    const updated: Stage9ActivityData = {
      ...effectiveData,
      formativeTask: editingTaskKind === 'Formative' ? taskDraft : effectiveData.formativeTask,
      summativeTask: editingTaskKind === 'Summative' ? taskDraft : effectiveData.summativeTask,
    };
    const f = updated.formativeTask!;
    const s = updated.summativeTask!;
    updated.rubric = [
      {
        id: `rub-formative-${updated.weekNumber}`,
        criterion: `Formative: ${f.criterionTitle || 'ความถูกต้องของประเด็นและหลักฐาน'} (${f.title})`,
        sloCode: f.sloCode,
        weightPoints: 0,
        excellent: f.scale4,
        good: f.scale3,
        fair: f.scale2,
        needsImprovement: f.scale1,
      },
      {
        id: `rub-summative-${updated.weekNumber}`,
        criterion: `Summative: ${s.criterionTitle || 'ความชัดเจนของผลลัพธ์ เหตุผล แหล่งที่มา และข้อจำกัด'} (${s.title})`,
        sloCode: s.sloCode,
        weightPoints: 100,
        excellent: s.scale4,
        good: s.scale3,
        fair: s.scale2,
        needsImprovement: s.scale1,
      },
    ];
    onChange(updated);
    setEditingTaskKind(null);
    setTaskDraft(null);
  };

  const handleUpdateDiagramNode = (index: number, patch: Partial<Stage9DiagramNode>) => {
    const nextNodes = diagramNodes.map((n, idx) => (idx === index ? { ...n, ...patch } : n));
    onChange({
      ...effectiveData,
      formativeTask: {
        ...formative,
        diagramNodes: nextNodes,
      },
    });
  };

  const handleAddDiagramNode = () => {
    const nextNum = String(diagramNodes.length + 1);
    const nextNodes: Stage9DiagramNode[] = [
      ...diagramNodes,
      {
        id: `node-${Date.now()}`,
        stepNumber: nextNum,
        title: `ประเด็นที่ ${nextNum}`,
        subtitle: 'หัวข้อย่อย',
        detail: 'ระบุรายละเอียดและแหล่งตรวจสอบ',
        badgeText: `Step ${nextNum}`,
      },
    ];
    onChange({
      ...effectiveData,
      formativeTask: {
        ...formative,
        diagramNodes: nextNodes,
      },
    });
  };

  const handleDeleteDiagramNode = (index: number) => {
    if (diagramNodes.length <= 1) return;
    const nextNodes = diagramNodes
      .filter((_, idx) => idx !== index)
      .map((n, idx) => ({ ...n, stepNumber: String(idx + 1) }));
    onChange({
      ...effectiveData,
      formativeTask: {
        ...formative,
        diagramNodes: nextNodes,
      },
    });
  };

  const handleUpdateTableCell = (rowIndex: number, colIndex: number, value: string) => {
    const nextRows = comparisonTable.rows.map((r, rIdx) =>
      rIdx === rowIndex ? r.map((cell, cIdx) => (cIdx === colIndex ? value : cell)) : r
    );
    onChange({
      ...effectiveData,
      summativeTask: {
        ...summative,
        comparisonTable: {
          ...comparisonTable,
          rows: nextRows,
        },
      },
    });
  };

  const handleUpdateTableHeader = (colIndex: number, value: string) => {
    const nextHeaders = comparisonTable.headers.map((h, cIdx) => (cIdx === colIndex ? value : h));
    onChange({
      ...effectiveData,
      summativeTask: {
        ...summative,
        comparisonTable: {
          ...comparisonTable,
          headers: nextHeaders,
        },
      },
    });
  };

  const handleAddComparisonRow = () => {
    const colCount = comparisonTable.headers.length || 5;
    const nextRowNum = comparisonTable.rows.length + 1;
    const emptyRow = Array.from({ length: colCount }, (_, idx) =>
      idx === 0 ? `${nextRowNum}. ประเด็นเปรียบเทียบใหม่` : 'ระบุข้อมูล...'
    );
    onChange({
      ...effectiveData,
      summativeTask: {
        ...summative,
        comparisonTable: {
          ...comparisonTable,
          rows: [...comparisonTable.rows, emptyRow],
        },
      },
    });
  };

  const handleDeleteComparisonRow = (rowIndex: number) => {
    if (comparisonTable.rows.length <= 1) return;
    onChange({
      ...effectiveData,
      summativeTask: {
        ...summative,
        comparisonTable: {
          ...comparisonTable,
          rows: comparisonTable.rows.filter((_, idx) => idx !== rowIndex),
        },
      },
    });
  };

  // Legacy rubric helpers
  const totalRubricWeight = effectiveData.rubric.reduce((acc, r) => acc + (Number(r.weightPoints) || 0), 0);

  const openEditMeta = () => {
    setMetaDraft({
      activityTitle: effectiveData.activityTitle,
      activityType: effectiveData.activityType,
      groupMode: effectiveData.groupMode,
      durationMinutes: effectiveData.durationMinutes,
      alignedSloCodesText: effectiveData.alignedSloCodes.join(', '),
    });
    setIsEditingMeta(true);
  };

  const saveEditMeta = () => {
    if (!metaDraft) return;
    onChange({
      ...effectiveData,
      activityTitle: metaDraft.activityTitle.trim() || effectiveData.activityTitle,
      activityType: metaDraft.activityType.trim() || effectiveData.activityType,
      groupMode: metaDraft.groupMode.trim() || effectiveData.groupMode,
      durationMinutes: Math.max(5, Number(metaDraft.durationMinutes) || 45),
      alignedSloCodes: metaDraft.alignedSloCodesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setIsEditingMeta(false);
    setMetaDraft(null);
  };

  const startEditCriterion = (r: RubricCriterion) => {
    setEditingCriterionId(r.id);
    setCriterionDraft({ ...r });
  };

  const saveEditCriterion = () => {
    if (!criterionDraft) return;
    onChange({
      ...effectiveData,
      rubric: effectiveData.rubric.map((r) => (r.id === criterionDraft.id ? criterionDraft : r)),
    });
    setEditingCriterionId(null);
    setCriterionDraft(null);
  };

  const deleteCriterion = (id: string) => {
    onChange({
      ...effectiveData,
      rubric: effectiveData.rubric.filter((r) => r.id !== id),
    });
    if (editingCriterionId === id) {
      setEditingCriterionId(null);
      setCriterionDraft(null);
    }
  };

  const addCriterion = () => {
    if (!newCriterion.criterion.trim()) return;
    const item: RubricCriterion = {
      ...newCriterion,
      id: `rub-manual-${Date.now()}`,
      criterion: newCriterion.criterion.trim(),
      sloCode: newCriterion.sloCode.trim() || 'SLO-02.1',
      weightPoints: Math.max(0, Number(newCriterion.weightPoints) || 0),
    };
    onChange({
      ...effectiveData,
      rubric: [...effectiveData.rubric, item],
    });
    setNewCriterion({
      criterion: '',
      sloCode: `SLO-${String(weekNumber).padStart(2, '0')}.1`,
      weightPoints: 5,
      excellent: '',
      good: '',
      fair: '',
      needsImprovement: '',
    });
    setIsAddingCriterion(false);
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {allWeeksNotice && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{allWeeksNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setAllWeeksNotice(null)}
            className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {isGenerating && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 flex items-center gap-3 text-indigo-900">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600 shrink-0" />
          <div className="text-sm font-semibold">
            {stageMessage || `กำลังออกแบบเอกสารกิจกรรมการเรียนรู้ (Formative + Summative) สัปดาห์ที่ ${weekNumber}...`}
          </div>
        </div>
      )}

      {/* Top Control & Template Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-md bg-indigo-600 text-white text-xs font-bold">
                ขั้นตอนที่ 9
              </span>
              <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                ต้นแบบ: BUS22667 _ สัปดาห์ 02 _ กิจกรรมการเรียนรู้.pdf
              </span>
              <span className="px-2.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                สัปดาห์ปัจจุบัน: สัปดาห์ {String(effectiveData.weekNumber || weekNumber).padStart(2, '0')} ({effectiveData.topicTitle})
              </span>
            </div>
            <h2 className="text-lg font-bold text-slate-900 mt-1.5">
              กิจกรรมการเรียนรู้ — Formative (ภาพแผนผังสั้น) &amp; Summative (ตารางเปรียบเทียบทางเลือก + ตารางรูบริก 4 ระดับ)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              แสดงผลตามโครงสร้างไฟล์ต้นแบบ BUS22667 พร้อมภาพแผนผังสั้น (Visual Diagram ดาวน์โหลดเป็น .png ได้) และตารางเปรียบเทียบทางเลือกอ้างอิง DBD + ตารางเกณฑ์การประเมิน 4 ระดับ
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadExactWeek02PdfTemplate}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              title="เปิดและโหลดข้อมูลตรงตามไฟล์ BUS22667 _ สัปดาห์ 02 _ กิจกรรมการเรียนรู้.pdf"
            >
              <FileText className="w-3.5 h-3.5" />
              เปิดต้นแบบ สัปดาห์ 02 (รูปแบบองค์กรธุรกิจ)
            </button>

            <button
              type="button"
              onClick={handlePopulateAll15Weeks}
              className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              title="สร้างเนื้อหากิจกรรมการเรียนรู้ตามต้นแบบให้ครบทุก 15 สัปดาห์"
            >
              <Layers className="w-3.5 h-3.5" />
              สร้างครบทั้ง 15 สัปดาห์
            </button>

            <button
              type="button"
              onClick={handleLoadCurrentWeekTemplate}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              รีเซ็ตตามต้นแบบสัปดาห์ {String(weekNumber).padStart(2, '0')}
            </button>

            <button
              type="button"
              onClick={onGenerate}
              disabled={isGenerating}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              สร้างด้วย AI
            </button>

            <button
              type="button"
              onClick={handleExportWord}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              ดาวน์โหลด Word (.doc)
            </button>

            <button
              type="button"
              onClick={() => setShowOriginalPdf((v) => !v)}
              className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                showOriginalPdf
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              {showOriginalPdf ? 'ซ่อนไฟล์ PDF ต้นแบบ' : 'เทียบกับไฟล์ PDF ต้นแบบ'}
            </button>
          </div>
        </div>

        {/* Direct 15-Week Activity Switcher Bar inside Stage 9 */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-slate-700 flex items-center gap-1 mr-1">
            <Calendar className="w-3.5 h-3.5 text-indigo-600" />
            เลือกสัปดาห์ในขั้นตอนที่ 9:
          </span>
          {BUS22667_TEMPLATE_SESSIONS.map((sess) => {
            const w = sess.weekNumber;
            const isSelected = w === (effectiveData.weekNumber || weekNumber);
            const isWeek2Ref = w === 2;
            return (
              <button
                key={w}
                type="button"
                onClick={() => {
                  if (onSelectWeek) {
                    onSelectWeek(w);
                  } else {
                    onChange(createBus22667Stage9TemplateData(w));
                  }
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer flex items-center gap-1 ${
                  isSelected
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : isWeek2Ref
                      ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
                title={`สัปดาห์ ${String(w).padStart(2, '0')}: ${sess.contentGroup}`}
              >
                <span>สัปดาห์ {String(w).padStart(2, '0')}</span>
                {isWeek2Ref && (
                  <span
                    className={`px-1 py-0.2 rounded text-[10px] ${
                      isSelected ? 'bg-amber-400 text-slate-950' : 'bg-amber-200 text-amber-950'
                    }`}
                  >
                    ต้นแบบ PDF
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* View Mode Selector Tabs */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('template_doc')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                viewMode === 'template_doc'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              1. เอกสารตามต้นแบบ PDF + ภาพแผนผังสั้น &amp; ตารางเปรียบเทียบ/รูบริกครบชุด
            </button>
            <button
              type="button"
              onClick={() => setViewMode('visual_and_table')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                viewMode === 'visual_and_table'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              2. โหมดเน้นภาพแผนผัง (Visual) &amp; ตารางเปรียบเทียบ/รูบริก (Tables)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('worksheet_rubric')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                viewMode === 'worksheet_rubric'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              3. ใบงานแม่แบบ (Worksheet) &amp; ตารางรูบริกรวม
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setIsEditingDiagram((v) => !v);
                setIsEditingComparisonTable((v) => !v);
              }}
              className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                isEditingDiagram || isEditingComparisonTable
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              {isEditingDiagram || isEditingComparisonTable
                ? 'ปิดโหมดแก้ไขภาพแผนผัง/ตาราง'
                : 'เปิดแก้ไขภาพแผนผัง & ตารางทั้งหมด'}
            </button>

            <button
              type="button"
              onClick={handleDownloadDiagramPng}
              className="px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              ดาวน์โหลดภาพแผนผัง (.png)
            </button>
          </div>
        </div>
      </div>

      {/* Optional Embedded Original Reference PDF Preview */}
      {showOriginalPdf && (
        <div className="bg-white rounded-2xl border border-slate-300 shadow-sm overflow-hidden">
          <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold">
              <FileText className="w-4 h-4 text-amber-400" />
              <span>ไฟล์ต้นแบบอ้างอิง: BUS22667 _ สัปดาห์ 02 _ กิจกรรมการเรียนรู้.pdf</span>
            </div>
            <button
              type="button"
              onClick={() => setShowOriginalPdf(false)}
              className="text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <X className="w-4 h-4" /> ปิดหน้าต่างต้นแบบ
            </button>
          </div>
          <div className="p-4 bg-slate-100">
            <iframe
              src="/assets/aistudio/BUS22667___________02______________________95ea7666.pdf"
              title="BUS22667 สัปดาห์ 02 กิจกรรมการเรียนรู้ PDF"
              className="w-full h-[540px] rounded-xl border border-slate-300 bg-white"
            />
          </div>
        </div>
      )}

      {/* Task Editor Modal / Drawer when editing Formative or Summative */}
      {editingTaskKind && taskDraft && (
        <div className="bg-indigo-50/90 border-2 border-indigo-300 rounded-2xl p-6 shadow-md space-y-4">
          <div className="flex items-center justify-between border-b border-indigo-200 pb-3">
            <div className="flex items-center gap-2">
              <Edit3 className="w-4 h-4 text-indigo-700" />
              <h3 className="text-sm font-bold text-indigo-950">
                แก้ไขข้อมูลกิจกรรม {editingTaskKind} ({taskDraft.sloCode})
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={saveEditTask}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" /> บันทึกการแก้ไข
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingTaskKind(null);
                  setTaskDraft(null);
                }}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" /> ยกเลิก
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                ชื่อกิจกรรม ({editingTaskKind} | ...)
              </label>
              <input
                type="text"
                value={taskDraft.title}
                onChange={(e) => setTaskDraft({ ...taskDraft, title: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">รหัส SLO</label>
              <input
                type="text"
                value={taskDraft.sloCode}
                onChange={(e) => setTaskDraft({ ...taskDraft, sloCode: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm font-mono text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">น้ำหนักกิจกรรมทดลอง</label>
              <input
                type="text"
                value={taskDraft.trialWeight}
                onChange={(e) => setTaskDraft({ ...taskDraft, trialWeight: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">ระดับ Bloom</label>
              <input
                type="text"
                value={taskDraft.bloomLevel}
                onChange={(e) => setTaskDraft({ ...taskDraft, bloomLevel: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">ระดับความยาก</label>
                <input
                  type="text"
                  value={taskDraft.difficultyLevel}
                  onChange={(e) => setTaskDraft({ ...taskDraft, difficultyLevel: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">รูปแบบ</label>
                <input
                  type="text"
                  value={taskDraft.formatType}
                  onChange={(e) => setTaskDraft({ ...taskDraft, formatType: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">ชิ้นงาน (Deliverable)</label>
              <input
                type="text"
                value={taskDraft.deliverableText}
                onChange={(e) => setTaskDraft({ ...taskDraft, deliverableText: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                เกณฑ์ / หมายเหตุน้ำหนัก
              </label>
              <input
                type="text"
                value={
                  editingTaskKind === 'Formative'
                    ? taskDraft.criterionTitle || ''
                    : taskDraft.weightDisclaimer || ''
                }
                onChange={(e) =>
                  setTaskDraft(
                    editingTaskKind === 'Formative'
                      ? { ...taskDraft, criterionTitle: e.target.value }
                      : { ...taskDraft, weightDisclaimer: e.target.value }
                  )
                }
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
            <div>
              <label className="block text-[11px] font-bold text-emerald-800 mb-1">ระดับ 4 (ดีเยี่ยม)</label>
              <input
                type="text"
                value={taskDraft.scale4}
                onChange={(e) => setTaskDraft({ ...taskDraft, scale4: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-white border border-emerald-300 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-sky-800 mb-1">ระดับ 3 (ดี)</label>
              <input
                type="text"
                value={taskDraft.scale3}
                onChange={(e) => setTaskDraft({ ...taskDraft, scale3: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-white border border-sky-300 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-amber-800 mb-1">ระดับ 2 (พอใช้)</label>
              <input
                type="text"
                value={taskDraft.scale2}
                onChange={(e) => setTaskDraft({ ...taskDraft, scale2: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-white border border-amber-300 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-rose-800 mb-1">ระดับ 1 (ควรปรับปรุง)</label>
              <input
                type="text"
                value={taskDraft.scale1}
                onChange={(e) => setTaskDraft({ ...taskDraft, scale1: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-white border border-rose-300 text-sm text-slate-900"
              />
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODE 1 & 2: EXACT PDF DOCUMENT REPLICA + VISUAL DIAGRAM + TABLES
         ===================================================================== */}
      {(viewMode === 'template_doc' || viewMode === 'visual_and_table') && (
        <div className="bg-white rounded-2xl border border-slate-300 shadow-sm overflow-hidden">
          {/* Paper Sheet Container matching BUS22667 _ สัปดาห์ 02 _ กิจกรรมการเรียนรู้.pdf */}
          <div className="p-8 md:p-12 max-w-5xl mx-auto space-y-8 text-slate-900">
            {/* Document Header (Exact match to PDF page 1 top) */}
            <div className="border-b border-slate-200 pb-6 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-3xl font-bold tracking-tight text-slate-900">
                    {effectiveData.documentHeaderTitle || 'กิจกรรมการเรียนรู้'}
                  </h1>
                  <p className="text-xl text-slate-600 mt-1 font-medium">
                    {effectiveData.documentWeekSubtitle ||
                      `สัปดาห์ ${String(effectiveData.weekNumber || weekNumber).padStart(2, '0')}: ${effectiveData.topicTitle}`}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={
                      effectiveData.documentWeekSubtitle ||
                      `สัปดาห์ ${String(effectiveData.weekNumber || weekNumber).padStart(2, '0')}: ${effectiveData.topicTitle}`
                    }
                    onChange={(e) =>
                      onChange({
                        ...effectiveData,
                        documentWeekSubtitle: e.target.value,
                      })
                    }
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="แก้ไขหัวข้อย่อยสัปดาห์..."
                  />
                </div>
              </div>

              <div className="pt-2 space-y-0.5 text-sm">
                <p className="text-slate-800">
                  {effectiveData.documentCopyNote || 'สำเนาเฉพาะส่วนจากชุดเอกสารรายสัปดาห์'}
                </p>
                <button
                  type="button"
                  onClick={() => setShowOriginalPdf((v) => !v)}
                  className="text-blue-700 underline font-medium hover:text-blue-900 cursor-pointer"
                >
                  {effectiveData.documentSourceSection || 'เปิดเอกสารต้นฉบับ: Section 4'}
                </button>
              </div>

              {/* Overview Summary Table of Formative & Summative Tasks */}
              <div className="pt-4">
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-200 text-slate-700">
                        <th className="py-2 px-3 font-bold">ประเภทกิจกรรม</th>
                        <th className="py-2 px-3 font-bold">หัวข้อกิจกรรม</th>
                        <th className="py-2 px-3 font-bold text-center">น้ำหนักทดลอง</th>
                        <th className="py-2 px-3 font-bold text-center">Bloom</th>
                        <th className="py-2 px-3 font-bold text-center">ระดับ</th>
                        <th className="py-2 px-3 font-bold text-center">รูปแบบ</th>
                        <th className="py-2 px-3 font-bold text-center">รหัส SLO</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      <tr className="bg-indigo-50/30">
                        <td className="py-2 px-3 font-bold text-indigo-800">Formative</td>
                        <td className="py-2 px-3 font-medium text-slate-900">{formative.title}</td>
                        <td className="py-2 px-3 text-center font-bold">{formative.trialWeight}</td>
                        <td className="py-2 px-3 text-center">{formative.bloomLevel}</td>
                        <td className="py-2 px-3 text-center">{formative.difficultyLevel}</td>
                        <td className="py-2 px-3 text-center">{formative.formatType}</td>
                        <td className="py-2 px-3 text-center font-mono font-bold text-indigo-700">
                          {formative.sloCode}
                        </td>
                      </tr>
                      <tr className="bg-emerald-50/30">
                        <td className="py-2 px-3 font-bold text-emerald-800">Summative</td>
                        <td className="py-2 px-3 font-medium text-slate-900">{summative.title}</td>
                        <td className="py-2 px-3 text-center font-bold">{summative.trialWeight}</td>
                        <td className="py-2 px-3 text-center">{summative.bloomLevel}</td>
                        <td className="py-2 px-3 text-center">{summative.difficultyLevel}</td>
                        <td className="py-2 px-3 text-center">{summative.formatType}</td>
                        <td className="py-2 px-3 text-center font-mono font-bold text-emerald-700">
                          {summative.sloCode}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* =================================================================
                SECTION 1: FORMATIVE BLOCK (Exact PDF typography + Visual Diagram + Table)
               ================================================================= */}
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h2 className="text-2xl font-bold text-slate-900 leading-snug">
                  Formative | {formative.title}
                </h2>
                <button
                  type="button"
                  onClick={() => startEditTask('Formative')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  แก้ไขส่วน Formative
                </button>
              </div>

              {/* Exact PDF Lines for Formative */}
              {viewMode === 'template_doc' && (
                <div className="space-y-2 text-[15px] leading-relaxed text-slate-900 pl-0.5">
                  <p className="font-medium">
                    น้ำหนักกิจกรรมทดลอง: <span className="font-semibold">{formative.trialWeight}</span> | Bloom:{' '}
                    <span className="font-semibold">{formative.bloomLevel}</span> | ระดับ:{' '}
                    <span className="font-semibold">{formative.difficultyLevel}</span> | รูปแบบ:{' '}
                    <span className="font-semibold">{formative.formatType}</span> |{' '}
                    <span className="font-semibold">{formative.sloCode}</span>
                  </p>
                  <p>
                    <span className="font-semibold">ชิ้นงาน:</span> {formative.deliverableText}
                  </p>
                  {formative.criterionTitle && (
                    <p>
                      <span className="font-semibold">เกณฑ์:</span> {formative.criterionTitle}
                    </p>
                  )}
                  <div className="space-y-1.5 pt-1">
                    <p>
                      <span className="font-bold mr-2">4</span>
                      {formative.scale4}
                    </p>
                    <p>
                      <span className="font-bold mr-2">3</span>
                      {formative.scale3}
                    </p>
                    <p>
                      <span className="font-bold mr-2">2</span>
                      {formative.scale2}
                    </p>
                    <p>
                      <span className="font-bold mr-2">1</span>
                      {formative.scale1}
                    </p>
                  </div>
                </div>
              )}

              {/* VISUAL DIAGRAM IMAGE (สร้างเป็นภาพ: แผนผังสั้นสำหรับชิ้นงาน Formative) */}
              <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-slate-50 via-white to-indigo-50/40 p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="p-2 rounded-xl bg-indigo-600 text-white">
                      <GitBranch className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                          ภาพแผนผังสั้น (Visual Flowchart Diagram — สร้างเป็นภาพ)
                        </span>
                        <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[11px] font-bold">
                          {formative.sloCode}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {formative.diagramTitle ||
                          `แผนผังสั้น: ${formative.deliverableText}`}
                      </h3>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditingDiagram((v) => !v)}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {isEditingDiagram ? 'เสร็จสิ้นการแก้ไขแผนผัง' : 'แก้ไขกล่องแผนผัง'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadDiagramPng}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      บันทึกเป็นรูปภาพ (.png)
                    </button>
                  </div>
                </div>

                {/* High-Resolution SVG Visual Diagram Image */}
                <div className="w-full overflow-x-auto bg-white rounded-xl border border-slate-200 p-3">
                  <svg
                    ref={svgDiagramRef}
                    viewBox="0 0 1200 490"
                    className="w-full h-auto min-w-[780px]"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <defs>
                      <linearGradient id="headerGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#1e1b4b" />
                        <stop offset="100%" stopColor="#312e81" />
                      </linearGradient>
                      <linearGradient id="boxGrad1" x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#eff6ff" />
                        <stop offset="100%" stopColor="#dbeafe" />
                      </linearGradient>
                      <linearGradient id="boxGrad2" x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#fef3c7" />
                        <stop offset="100%" stopColor="#fde68a" />
                      </linearGradient>
                      <linearGradient id="boxGrad3" x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#ecfdf5" />
                        <stop offset="100%" stopColor="#d1fae5" />
                      </linearGradient>
                      <linearGradient id="boxGrad4" x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#f5f3ff" />
                        <stop offset="100%" stopColor="#ede9fe" />
                      </linearGradient>
                      <marker
                        id="arrowHead"
                        markerWidth="10"
                        markerHeight="8"
                        refX="8"
                        refY="4"
                        orient="auto"
                      >
                        <polygon points="0 0, 10 4, 0 8" fill="#4f46e5" />
                      </marker>
                    </defs>

                    {/* Background Canvas */}
                    <rect x="0" y="0" width="1200" height="490" rx="16" fill="#ffffff" />

                    {/* Top Banner */}
                    <rect x="24" y="18" width="1152" height="72" rx="14" fill="url(#headerGrad)" />
                    <text
                      x="48"
                      y="48"
                      fill="#a5b4fc"
                      fontSize="13"
                      fontWeight="bold"
                      fontFamily="Sarabun, sans-serif"
                    >
                      FORMATIVE VISUAL DIAGRAM · {formative.sloCode} · BLOOM: {formative.bloomLevel.toUpperCase()}
                    </text>
                    <text
                      x="48"
                      y="73"
                      fill="#ffffff"
                      fontSize="18"
                      fontWeight="bold"
                      fontFamily="Sarabun, sans-serif"
                    >
                      ชิ้นงาน: {formative.deliverableText.slice(0, 95)}
                    </text>

                    {/* Central Case Study Root Node */}
                    <rect
                      x="180"
                      y="108"
                      width="840"
                      height="56"
                      rx="12"
                      fill="#f8fafc"
                      stroke="#334155"
                      strokeWidth="2"
                    />
                    <text
                      x="600"
                      y="132"
                      textAnchor="middle"
                      fill="#0f172a"
                      fontSize="15"
                      fontWeight="bold"
                      fontFamily="Sarabun, sans-serif"
                    >
                      โจทย์กรณีศึกษา: {extractedCaseQuote.slice(0, 88)}
                    </text>
                    <text
                      x="600"
                      y="153"
                      textAnchor="middle"
                      fill="#475569"
                      fontSize="13"
                      fontFamily="Sarabun, sans-serif"
                    >
                      {formative.title.slice(0, 95)}
                    </text>

                    {/* Render up to 4 Diagram Nodes horizontally with connecting arrows */}
                    {diagramNodes.slice(0, 4).map((node, idx) => {
                      const count = Math.min(4, diagramNodes.length);
                      const cardW = 262;
                      const gap = 24;
                      const totalW = count * cardW + (count - 1) * gap;
                      const startX = (1200 - totalW) / 2;
                      const x = startX + idx * (cardW + gap);
                      const y = 205;
                      const grads = ['url(#boxGrad1)', 'url(#boxGrad2)', 'url(#boxGrad3)', 'url(#boxGrad4)'];
                      const strokes = ['#3b82f6', '#f59e0b', '#10b981', '#8b5cf6'];
                      const badgeColors = ['#1d4ed8', '#b45309', '#047857', '#6d28d9'];

                      const detailStr = node.detail || '';
                      const line1 = detailStr.slice(0, 34);
                      const line2 = detailStr.slice(34, 68);
                      const line3 = detailStr.slice(68, 104);
                      const line4 = detailStr.slice(104, 140);

                      return (
                        <g key={node.id || idx}>
                          {/* Connector from root to card */}
                          <path
                            d={`M 600 164 L ${x + cardW / 2} 200`}
                            stroke="#94a3b8"
                            strokeWidth="1.75"
                            strokeDasharray="4 3"
                            fill="none"
                          />
                          {/* Horizontal arrow between cards */}
                          {idx < count - 1 && (
                            <line
                              x1={x + cardW + 2}
                              y1={y + 100}
                              x2={x + cardW + gap - 4}
                              y2={y + 100}
                              stroke="#4f46e5"
                              strokeWidth="2.5"
                              markerEnd="url(#arrowHead)"
                            />
                          )}

                          {/* Node Card */}
                          <rect
                            x={x}
                            y={y}
                            width={cardW}
                            height="210"
                            rx="14"
                            fill={grads[idx % 4]}
                            stroke={strokes[idx % 4]}
                            strokeWidth="2"
                          />

                          {/* Step Badge Circle */}
                          <circle
                            cx={x + 28}
                            cy={y + 28}
                            r="16"
                            fill={badgeColors[idx % 4]}
                          />
                          <text
                            x={x + 28}
                            y={y + 33}
                            textAnchor="middle"
                            fill="#ffffff"
                            fontSize="14"
                            fontWeight="bold"
                            fontFamily="Sarabun, sans-serif"
                          >
                            {node.stepNumber || idx + 1}
                          </text>

                          {/* Badge Text */}
                          <text
                            x={x + 54}
                            y={y + 32}
                            fill={badgeColors[idx % 4]}
                            fontSize="12"
                            fontWeight="bold"
                            fontFamily="Sarabun, sans-serif"
                          >
                            {node.badgeText || `ขั้นตอนที่ ${idx + 1}`}
                          </text>

                          {/* Node Title */}
                          <text
                            x={x + 16}
                            y={y + 64}
                            fill="#0f172a"
                            fontSize="15.5"
                            fontWeight="bold"
                            fontFamily="Sarabun, sans-serif"
                          >
                            {node.title.slice(0, 26)}
                          </text>

                          {/* Node Subtitle */}
                          <text
                            x={x + 16}
                            y={y + 86}
                            fill="#334155"
                            fontSize="13"
                            fontWeight="bold"
                            fontFamily="Sarabun, sans-serif"
                          >
                            {node.subtitle.slice(0, 30)}
                          </text>

                          <line
                            x1={x + 16}
                            y1={y + 98}
                            x2={x + cardW - 16}
                            y2={y + 98}
                            stroke="#cbd5e1"
                            strokeWidth="1"
                          />

                          {/* Node Detail multi-line */}
                          <text
                            x={x + 16}
                            y={y + 122}
                            fill="#1e293b"
                            fontSize="12.5"
                            fontFamily="Sarabun, sans-serif"
                          >
                            {line1}
                          </text>
                          {line2 && (
                            <text
                              x={x + 16}
                              y={y + 142}
                              fill="#1e293b"
                              fontSize="12.5"
                              fontFamily="Sarabun, sans-serif"
                            >
                              {line2}
                            </text>
                          )}
                          {line3 && (
                            <text
                              x={x + 16}
                              y={y + 162}
                              fill="#1e293b"
                              fontSize="12.5"
                              fontFamily="Sarabun, sans-serif"
                            >
                              {line3}
                            </text>
                          )}
                          {line4 && (
                            <text
                              x={x + 16}
                              y={y + 182}
                              fill="#1e293b"
                              fontSize="12.5"
                              fontFamily="Sarabun, sans-serif"
                            >
                              {line4}
                            </text>
                          )}
                        </g>
                      );
                    })}

                    {/* Bottom Criterion Footer inside Diagram */}
                    <rect
                      x="24"
                      y="432"
                      width="1152"
                      height="40"
                      rx="10"
                      fill="#f1f5f9"
                      stroke="#cbd5e1"
                      strokeWidth="1"
                    />
                    <text
                      x="44"
                      y="457"
                      fill="#0f172a"
                      fontSize="13"
                      fontWeight="bold"
                      fontFamily="Sarabun, sans-serif"
                    >
                      เกณฑ์ประเมิน ({formative.criterionTitle || 'ความถูกต้องของประเด็นและหลักฐาน'}): ระดับ 4 ={' '}
                      {formative.scale4}
                    </text>
                  </svg>
                </div>

                {/* Inline Diagram Node Editor */}
                {isEditingDiagram && (
                  <div className="bg-white rounded-xl border border-indigo-200 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-indigo-950">
                        แก้ไขข้อความในแผนผังสั้น (ปรับแก้ เพิ่ม หรือลบกล่องแผนผังได้ทันที)
                      </span>
                      <button
                        type="button"
                        onClick={handleAddDiagramNode}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> เพิ่มกล่องแผนผัง
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {diagramNodes.map((node, idx) => (
                        <div
                          key={node.id || idx}
                          className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-indigo-700">
                              กล่องที่ {idx + 1}
                            </span>
                            {diagramNodes.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteDiagramNode(idx)}
                                className="text-rose-600 hover:text-rose-800 text-xs flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> ลบ
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={node.title}
                              onChange={(e) =>
                                handleUpdateDiagramNode(idx, { title: e.target.value })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-bold"
                              placeholder="หัวข้อหลัก"
                            />
                            <input
                              type="text"
                              value={node.subtitle}
                              onChange={(e) =>
                                handleUpdateDiagramNode(idx, { subtitle: e.target.value })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs"
                              placeholder="หัวข้อย่อย"
                            />
                          </div>
                          <textarea
                            rows={2}
                            value={node.detail}
                            onChange={(e) =>
                              handleUpdateDiagramNode(idx, { detail: e.target.value })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs"
                            placeholder="รายละเอียด..."
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Formative Rubric Structured Table (สร้างเป็นตาราง) */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <TableIcon className="w-3.5 h-3.5 text-indigo-600" />
                    ตารางเกณฑ์การประเมิน Formative ({formative.sloCode}) — เกณฑ์:{' '}
                    {formative.criterionTitle || 'ความถูกต้องของประเด็นและหลักฐาน'}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-600">
                    น้ำหนักกิจกรรมทดลอง: {formative.trialWeight} | Bloom: {formative.bloomLevel}
                  </span>
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                      <th className="py-2.5 px-3 font-bold w-28 border-r border-slate-200 text-center">
                        ระดับคะแนน
                      </th>
                      <th className="py-2.5 px-4 font-bold">
                        คำอธิบายเกณฑ์การประเมิน ({formative.criterionTitle || 'ความถูกต้องของประเด็นและหลักฐาน'})
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="py-2.5 px-3 font-bold text-center bg-emerald-50/70 text-emerald-900 border-r border-slate-200">
                        4
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">{formative.scale4}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3 font-bold text-center bg-sky-50/70 text-sky-900 border-r border-slate-200">
                        3
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">{formative.scale3}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3 font-bold text-center bg-amber-50/70 text-amber-900 border-r border-slate-200">
                        2
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">{formative.scale2}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3 font-bold text-center bg-rose-50/70 text-rose-900 border-r border-slate-200">
                        1
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">{formative.scale1}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <hr className="border-slate-200" />

            {/* =================================================================
                SECTION 2: SUMMATIVE BLOCK (Exact PDF typography + Comparison Table + Rubric Table)
               ================================================================= */}
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h2 className="text-2xl font-bold text-slate-900 leading-snug">
                  Summative | {summative.title}
                </h2>
                <button
                  type="button"
                  onClick={() => startEditTask('Summative')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  แก้ไขส่วน Summative
                </button>
              </div>

              {/* Exact PDF Lines for Summative */}
              {viewMode === 'template_doc' && (
                <div className="space-y-2 text-[15px] leading-relaxed text-slate-900 pl-0.5">
                  <p className="font-medium">
                    น้ำหนักกิจกรรมทดลอง: <span className="font-semibold">{summative.trialWeight}</span> | Bloom:{' '}
                    <span className="font-semibold">{summative.bloomLevel}</span> | ระดับ:{' '}
                    <span className="font-semibold">{summative.difficultyLevel}</span> | รูปแบบ:{' '}
                    <span className="font-semibold">{summative.formatType}</span> |{' '}
                    <span className="font-semibold">{summative.sloCode}</span>
                  </p>
                  <p>
                    <span className="font-semibold">ชิ้นงาน:</span> {summative.deliverableText}
                  </p>
                  {summative.weightDisclaimer && (
                    <p className="text-slate-800">{summative.weightDisclaimer}</p>
                  )}
                  <div className="space-y-1.5 pt-1">
                    <p>
                      <span className="font-bold mr-2">4</span>
                      {summative.scale4}
                    </p>
                    <p>
                      <span className="font-bold mr-2">3</span>
                      {summative.scale3}
                    </p>
                    <p>
                      <span className="font-bold mr-2">2</span>
                      {summative.scale2}
                    </p>
                    <p>
                      <span className="font-bold mr-2">1</span>
                      {summative.scale1}
                    </p>
                  </div>
                </div>
              )}

              {/* COMPARISON TABLE FOR SUMMATIVE DELIVERABLE (สร้างเป็นตาราง: ตารางเทียบอย่างน้อยสองทางเลือก โดยอ้างหน้า DBD ระบุข้อเท็จจริงที่ยังขาดก่อนเสนอความเห็น) */}
              <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/40 via-white to-slate-50 p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="p-2 rounded-xl bg-emerald-600 text-white">
                      <FileSpreadsheet className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                          ตารางชิ้นงานประยุกต์ Summative (Comparison Table — สร้างเป็นตาราง)
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                          {summative.sloCode}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {comparisonTable.caption ||
                          'ตารางเทียบอย่างน้อยสองทางเลือก โดยอ้างหน้า DBD และระบุข้อเท็จจริงที่ยังขาดก่อนเสนอความเห็น'}
                      </h3>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditingComparisonTable((v) => !v)}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {isEditingComparisonTable ? 'เสร็จสิ้นการแก้ไขตาราง' : 'แก้ไขข้อมูลในตาราง'}
                    </button>
                    <button
                      type="button"
                      onClick={handleAddComparisonRow}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      เพิ่มแถวเปรียบเทียบ
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-300 bg-white">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-900 text-white">
                        {comparisonTable.headers.map((header, cIdx) => (
                          <th
                            key={cIdx}
                            className="py-3 px-3.5 font-bold border-r border-slate-700 last:border-r-0 align-top"
                          >
                            {isEditingComparisonTable ? (
                              <input
                                type="text"
                                value={header}
                                onChange={(e) => handleUpdateTableHeader(cIdx, e.target.value)}
                                className="w-full px-2 py-1 rounded bg-slate-800 text-white border border-slate-600 text-xs font-bold"
                              />
                            ) : (
                              header
                            )}
                          </th>
                        ))}
                        {isEditingComparisonTable && (
                          <th className="py-3 px-2 font-bold text-center w-14">ลบ</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {comparisonTable.rows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className={rIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}
                        >
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className={`py-3 px-3.5 align-top border-r border-slate-200 last:border-r-0 leading-relaxed ${
                                cIdx === 0
                                  ? 'font-bold text-slate-900 bg-slate-100/70 w-44'
                                  : cIdx === 3
                                  ? 'text-indigo-900 font-medium bg-indigo-50/30'
                                  : cIdx === 4
                                  ? 'text-amber-950 font-medium bg-amber-50/40'
                                  : 'text-slate-800'
                              }`}
                            >
                              {isEditingComparisonTable ? (
                                <textarea
                                  rows={3}
                                  value={cell}
                                  onChange={(e) =>
                                    handleUpdateTableCell(rIdx, cIdx, e.target.value)
                                  }
                                  className="w-full p-2 rounded border border-slate-300 bg-white text-xs text-slate-900"
                                />
                              ) : (
                                cell
                              )}
                            </td>
                          ))}
                          {isEditingComparisonTable && (
                            <td className="py-3 px-2 text-center align-middle">
                              <button
                                type="button"
                                onClick={() => handleDeleteComparisonRow(rIdx)}
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                                title="ลบแถวนี้"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Summary Recommendation after verifying missing facts */}
                <div className="p-3.5 rounded-xl bg-amber-50/90 border border-amber-200 text-xs text-amber-950 space-y-1">
                  <div className="font-bold text-amber-900">
                    สรุปความเห็นหลังตรวจสอบข้อเท็จจริงที่ยังขาด:
                  </div>
                  {isEditingComparisonTable ? (
                    <textarea
                      rows={2}
                      value={comparisonTable.summaryRecommendation || ''}
                      onChange={(e) =>
                        onChange({
                          ...effectiveData,
                          summativeTask: {
                            ...summative,
                            comparisonTable: {
                              ...comparisonTable,
                              summaryRecommendation: e.target.value,
                            },
                          },
                        })
                      }
                      className="w-full p-2 rounded bg-white border border-amber-300 text-xs text-slate-900"
                    />
                  ) : (
                    <p className="leading-relaxed">
                      {comparisonTable.summaryRecommendation ||
                        'ระบุข้อเท็จจริงที่ยังขาดให้ครบถ้วนก่อนเสนอความเห็นเลือกโครงสร้างองค์กรธุรกิจ'}
                    </p>
                  )}
                </div>
              </div>

              {/* Summative Rubric Structured Table (สร้างเป็นตาราง) */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <TableIcon className="w-3.5 h-3.5 text-emerald-600" />
                    ตารางเกณฑ์การประเมิน Summative ({summative.sloCode}) —{' '}
                    {summative.weightDisclaimer ||
                      'น้ำหนัก 100% เฉพาะคะแนนกิจกรรมทดลองสัปดาห์นี้'}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-600">
                    น้ำหนักกิจกรรมทดลอง: {summative.trialWeight} | Bloom: {summative.bloomLevel}
                  </span>
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                      <th className="py-2.5 px-3 font-bold w-28 border-r border-slate-200 text-center">
                        ระดับคะแนน
                      </th>
                      <th className="py-2.5 px-4 font-bold">
                        คำอธิบายเกณฑ์การประเมิน (ผลลัพธ์ เหตุผล แหล่งที่มา และข้อจำกัด)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="py-2.5 px-3 font-bold text-center bg-emerald-50/70 text-emerald-900 border-r border-slate-200">
                        4
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">{summative.scale4}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3 font-bold text-center bg-sky-50/70 text-sky-900 border-r border-slate-200">
                        3
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">{summative.scale3}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3 font-bold text-center bg-amber-50/70 text-amber-900 border-r border-slate-200">
                        2
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">{summative.scale2}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3 font-bold text-center bg-rose-50/70 text-rose-900 border-r border-slate-200">
                        1
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">{summative.scale1}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODE 3: WORKSHEET TEMPLATE & COMBINED RUBRIC TABLE
         ===================================================================== */}
      {viewMode === 'worksheet_rubric' && (
        <div className="space-y-6">
          {/* Activity Meta Header */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6">
            {isEditingMeta && metaDraft ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">ชื่อกิจกรรม</label>
                    <input
                      type="text"
                      value={metaDraft.activityTitle}
                      onChange={(e) => setMetaDraft({ ...metaDraft, activityTitle: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">รูปแบบกิจกรรม</label>
                    <input
                      type="text"
                      value={metaDraft.activityType}
                      onChange={(e) => setMetaDraft({ ...metaDraft, activityType: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">การจัดกลุ่ม</label>
                    <input
                      type="text"
                      value={metaDraft.groupMode}
                      onChange={(e) => setMetaDraft({ ...metaDraft, groupMode: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">เวลา (นาที)</label>
                      <input
                        type="number"
                        value={metaDraft.durationMinutes}
                        onChange={(e) =>
                          setMetaDraft({ ...metaDraft, durationMinutes: Number(e.target.value) || 45 })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">รหัส SLO</label>
                      <input
                        type="text"
                        value={metaDraft.alignedSloCodesText}
                        onChange={(e) =>
                          setMetaDraft({ ...metaDraft, alignedSloCodesText: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                      />
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={saveEditMeta}
                    className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" /> บันทึกข้อมูลหัวกิจกรรม
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingMeta(false);
                      setMetaDraft(null);
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> ยกเลิก
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 text-xs font-bold">
                      {effectiveData.activityType}
                    </span>
                    <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> {effectiveData.groupMode}
                    </span>
                    <span className="px-2.5 py-1 rounded-md bg-amber-50 text-amber-700 text-xs font-bold">
                      {effectiveData.durationMinutes} นาที
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mt-2">
                    {effectiveData.activityTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={openEditMeta}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" /> แก้ไขหัวกิจกรรม
                </button>
              </div>
            )}
          </div>

          {/* Scenario & Worksheet Editor */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">โจทย์สถานการณ์ / กรณีศึกษา</h3>
              <textarea
                rows={4}
                value={effectiveData.scenarioOrPrompt}
                onChange={(e) => onChange({ ...effectiveData, scenarioOrPrompt: e.target.value })}
                className="w-full p-3 rounded-xl bg-amber-50/50 border border-amber-200 text-sm text-slate-800 leading-relaxed"
              />
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider pt-2">
                ขั้นตอนการดำเนินกิจกรรม
              </h4>
              <div className="space-y-2">
                {effectiveData.stepByStepInstructions.map((step, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-1">
                      {i + 1}
                    </span>
                    <input
                      type="text"
                      value={step}
                      onChange={(e) => {
                        const next = [...effectiveData.stepByStepInstructions];
                        next[i] = e.target.value;
                        onChange({ ...effectiveData, stepByStepInstructions: next });
                      }}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  ใบงานแม่แบบ (Worksheet Template Markdown)
                </h3>
                <span className="text-xs text-slate-400">แก้ไขเนื้อหาใบงานได้โดยตรง</span>
              </div>
              <textarea
                rows={12}
                value={effectiveData.worksheetTemplateMarkdown}
                onChange={(e) =>
                  onChange({ ...effectiveData, worksheetTemplateMarkdown: e.target.value })
                }
                className="w-full p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-800 leading-relaxed"
              />
            </div>
          </div>

          {/* Combined 4-Level Scoring Rubric Table */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-bold">
                  ตารางเกณฑ์การประเมินผลรวม (Scoring Rubric 4 ระดับ · น้ำหนักรวม {totalRubricWeight}%)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddingCriterion((v) => !v)}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> เพิ่มเกณฑ์ประเมิน (Rubric)
              </button>
            </div>

            {isAddingCriterion && (
              <div className="p-5 bg-amber-50/70 border-b border-amber-200 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      เกณฑ์การประเมิน
                    </label>
                    <input
                      type="text"
                      value={newCriterion.criterion}
                      onChange={(e) =>
                        setNewCriterion({ ...newCriterion, criterion: e.target.value })
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">รหัส SLO</label>
                    <input
                      type="text"
                      value={newCriterion.sloCode}
                      onChange={(e) =>
                        setNewCriterion({ ...newCriterion, sloCode: e.target.value })
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">น้ำหนัก</label>
                    <input
                      type="number"
                      value={newCriterion.weightPoints}
                      onChange={(e) =>
                        setNewCriterion({
                          ...newCriterion,
                          weightPoints: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={newCriterion.excellent}
                    onChange={(e) =>
                      setNewCriterion({ ...newCriterion, excellent: e.target.value })
                    }
                    placeholder="ระดับ 4 (ดีเยี่ยม)"
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 text-xs"
                  />
                  <input
                    type="text"
                    value={newCriterion.good}
                    onChange={(e) => setNewCriterion({ ...newCriterion, good: e.target.value })}
                    placeholder="ระดับ 3 (ดี)"
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-sky-300 text-xs"
                  />
                  <input
                    type="text"
                    value={newCriterion.fair}
                    onChange={(e) => setNewCriterion({ ...newCriterion, fair: e.target.value })}
                    placeholder="ระดับ 2 (พอใช้)"
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-xs"
                  />
                  <input
                    type="text"
                    value={newCriterion.needsImprovement}
                    onChange={(e) =>
                      setNewCriterion({ ...newCriterion, needsImprovement: e.target.value })
                    }
                    placeholder="ระดับ 1 (ควรปรับปรุง)"
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-rose-300 text-xs"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={addCriterion}
                    className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                  >
                    บันทึกเกณฑ์ใหม่
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAddingCriterion(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 font-bold w-56">เกณฑ์การประเมิน &amp; SLO</th>
                    <th className="py-3 px-4 font-bold bg-emerald-50/60 text-emerald-800">
                      ระดับ 4 (ดีเยี่ยม)
                    </th>
                    <th className="py-3 px-4 font-bold bg-sky-50/60 text-sky-800">ระดับ 3 (ดี)</th>
                    <th className="py-3 px-4 font-bold bg-amber-50/60 text-amber-800">
                      ระดับ 2 (พอใช้)
                    </th>
                    <th className="py-3 px-4 font-bold bg-rose-50/60 text-rose-800">
                      ระดับ 1 (ควรปรับปรุง)
                    </th>
                    <th className="py-3 px-3 font-bold text-center w-24">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {effectiveData.rubric.map((r) => {
                    const isEditing = editingCriterionId === r.id && criterionDraft !== null;
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/80 transition">
                        {isEditing && criterionDraft ? (
                          <>
                            <td className="py-3 px-3 align-top space-y-1.5">
                              <input
                                type="text"
                                value={criterionDraft.criterion}
                                onChange={(e) =>
                                  setCriterionDraft({
                                    ...criterionDraft,
                                    criterion: e.target.value,
                                  })
                                }
                                className="w-full px-2 py-1 rounded border border-slate-300 text-xs font-bold"
                              />
                              <div className="flex gap-1.5">
                                <input
                                  type="text"
                                  value={criterionDraft.sloCode}
                                  onChange={(e) =>
                                    setCriterionDraft({
                                      ...criterionDraft,
                                      sloCode: e.target.value,
                                    })
                                  }
                                  className="w-1/2 px-2 py-1 rounded border border-slate-300 text-[11px] font-mono"
                                />
                                <input
                                  type="number"
                                  value={criterionDraft.weightPoints}
                                  onChange={(e) =>
                                    setCriterionDraft({
                                      ...criterionDraft,
                                      weightPoints: Number(e.target.value) || 0,
                                    })
                                  }
                                  className="w-1/2 px-2 py-1 rounded border border-slate-300 text-[11px]"
                                />
                              </div>
                            </td>
                            <td className="py-3 px-2 align-top">
                              <textarea
                                rows={3}
                                value={criterionDraft.excellent}
                                onChange={(e) =>
                                  setCriterionDraft({
                                    ...criterionDraft,
                                    excellent: e.target.value,
                                  })
                                }
                                className="w-full p-1.5 rounded border border-emerald-300 text-xs"
                              />
                            </td>
                            <td className="py-3 px-2 align-top">
                              <textarea
                                rows={3}
                                value={criterionDraft.good}
                                onChange={(e) =>
                                  setCriterionDraft({ ...criterionDraft, good: e.target.value })
                                }
                                className="w-full p-1.5 rounded border border-sky-300 text-xs"
                              />
                            </td>
                            <td className="py-3 px-2 align-top">
                              <textarea
                                rows={3}
                                value={criterionDraft.fair}
                                onChange={(e) =>
                                  setCriterionDraft({ ...criterionDraft, fair: e.target.value })
                                }
                                className="w-full p-1.5 rounded border border-amber-300 text-xs"
                              />
                            </td>
                            <td className="py-3 px-2 align-top">
                              <textarea
                                rows={3}
                                value={criterionDraft.needsImprovement}
                                onChange={(e) =>
                                  setCriterionDraft({
                                    ...criterionDraft,
                                    needsImprovement: e.target.value,
                                  })
                                }
                                className="w-full p-1.5 rounded border border-rose-300 text-xs"
                              />
                            </td>
                            <td className="py-3 px-3 align-top text-center">
                              <div className="flex flex-col gap-1">
                                <button
                                  type="button"
                                  onClick={saveEditCriterion}
                                  className="px-2 py-1 rounded bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  บันทึก
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCriterionId(null);
                                    setCriterionDraft(null);
                                  }}
                                  className="px-2 py-1 rounded bg-slate-200 text-slate-700 text-[11px] cursor-pointer"
                                >
                                  ยกเลิก
                                </button>
                              </div>
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="py-3.5 px-4 align-top">
                              <div className="font-bold text-slate-900">{r.criterion}</div>
                              <div className="flex items-center gap-1.5 mt-1.5">
                                <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-mono font-bold text-[10px]">
                                  {r.sloCode}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                                  น้ำหนัก {r.weightPoints}%
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 align-top text-slate-700 leading-relaxed">
                              {r.excellent}
                            </td>
                            <td className="py-3.5 px-4 align-top text-slate-700 leading-relaxed">
                              {r.good}
                            </td>
                            <td className="py-3.5 px-4 align-top text-slate-700 leading-relaxed">
                              {r.fair}
                            </td>
                            <td className="py-3.5 px-4 align-top text-slate-700 leading-relaxed">
                              {r.needsImprovement}
                            </td>
                            <td className="py-3.5 px-3 align-top text-center">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => startEditCriterion(r)}
                                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                                  title="แก้ไข"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteCriterion(r.id)}
                                  className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                                  title="ลบ"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
