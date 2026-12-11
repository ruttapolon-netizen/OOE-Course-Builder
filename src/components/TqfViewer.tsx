import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FileSpreadsheet,
  LayoutList,
  ListOrdered,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { TqfCloItem, TqfExtractedData, TqfWeeklyPlanItem } from '../types/document';
import { downloadTextFile, tqfToMarkdown, tqfWeeklyToCsv } from '../utils/exportHelpers';
import {
  type EditableTqfSection,
  Section1Editor,
  Section2Editor,
  Section3Editor,
  Section4Editor,
  Section5AssessmentEditor,
  Section6Editor,
  Section7Editor,
} from './TqfSectionEditors';

interface TqfViewerProps {
  data: TqfExtractedData;
  fileName: string;
  isStepConfirmed?: boolean;
  onUpdateData: (updated: TqfExtractedData) => void;
  onProceedToSyllabus?: () => void;
  onEnsureWeeklyLo?: () => Promise<void>;
  isEnsuringWeeklyLo?: boolean;
  ensureWeeklyLoMessage?: string;
  ensureWeeklyLoError?: string | null;
  onReanalyzeWeeklyFromClos?: (updatedData?: TqfExtractedData) => Promise<void>;
  isReanalyzingWeeklyFromClos?: boolean;
  reanalyzeWeeklyMessage?: string;
  reanalyzeWeeklyError?: string | null;
  reanalyzeWeeklyNotice?: string | null;
  onGenerateClos?: (currentData?: TqfExtractedData) => Promise<void>;
  isGeneratingClos?: boolean;
  generateClosMessage?: string;
  generateClosError?: string | null;
  generateClosNotice?: string | null;
}

function normalizeClosSignature(clos: TqfCloItem[] | undefined): string {
  return JSON.stringify(
    (clos || [])
      .map((c) => ({
        code: (c.code || '').trim(),
        description: (c.description || '').trim(),
        ploMapping: (c.ploMapping || '').trim(),
        domainOrLevel: (c.domainOrLevel || '').trim(),
      }))
      .filter((c) => c.code !== '' || c.description !== '')
  );
}

const FieldRow: React.FC<{ label: string; value: string | string[] | undefined }> = ({ label, value }) => {
  const display = Array.isArray(value) ? value.filter(Boolean).join(', ') : value;
  return (
    <div className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 border-b border-slate-100 last:border-b-0">
      <dt className="sm:col-span-4 text-xs font-medium text-slate-500 leading-relaxed">{label}</dt>
      <dd className="sm:col-span-8 text-sm text-slate-900 leading-relaxed whitespace-pre-line">
        {display && display.trim() !== '' ? display : <span className="text-slate-400">ไม่ระบุในเอกสาร</span>}
      </dd>
    </div>
  );
};

export const TqfViewer: React.FC<TqfViewerProps> = ({
  data,
  fileName,
  isStepConfirmed = false,
  onUpdateData,
  onProceedToSyllabus,
  onEnsureWeeklyLo,
  isEnsuringWeeklyLo = false,
  ensureWeeklyLoMessage,
  ensureWeeklyLoError,
  onReanalyzeWeeklyFromClos,
  isReanalyzingWeeklyFromClos = false,
  reanalyzeWeeklyMessage,
  reanalyzeWeeklyError,
  reanalyzeWeeklyNotice,
  onGenerateClos,
  isGeneratingClos = false,
  generateClosMessage,
  generateClosError,
  generateClosNotice,
}) => {
  const [viewMode, setViewMode] = useState<'structured' | 'json'>('structured');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedJson, setCopiedJson] = useState(false);

  // Weekly edit & add state
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [draftWeek, setDraftWeek] = useState<TqfWeeklyPlanItem | null>(null);
  const [customLoInput, setCustomLoInput] = useState('');
  const [isAddingWeek, setIsAddingWeek] = useState(false);
  const [newWeekDraft, setNewWeekDraft] = useState<TqfWeeklyPlanItem | null>(null);
  const [newWeekLoInput, setNewWeekLoInput] = useState('');
  const [lastDeleted, setLastDeleted] = useState<{ index: number; item: TqfWeeklyPlanItem } | null>(null);

  // Direct inline CLO add/edit/delete state in Stage 1
  const [editingCloIndex, setEditingCloIndex] = useState<number | null>(null);
  const [draftClo, setDraftClo] = useState<TqfCloItem | null>(null);
  const [isAddingClo, setIsAddingClo] = useState(false);
  const [newCloDraft, setNewCloDraft] = useState<TqfCloItem | null>(null);
  const [lastDeletedClo, setLastDeletedClo] = useState<{ index: number; item: TqfCloItem } | null>(null);

  // Inline editing for all 7 มคอ.3 sections
  const [editingSection, setEditingSection] = useState<EditableTqfSection | null>(null);

  const commitClosUpdate = (
    nextClos: TqfCloItem[],
    baseData: TqfExtractedData = data,
    options?: { skipReanalyze?: boolean }
  ) => {
    const cleanedClos: TqfCloItem[] = nextClos
      .map((c) => ({
        code: (c.code || '').trim(),
        description: (c.description || '').trim(),
        ploMapping: (c.ploMapping || '').trim(),
        domainOrLevel: (c.domainOrLevel || '').trim(),
        ...(c.source ? { source: c.source } : {}),
      }))
      .filter((c) => c.code !== '' || c.description !== '');

    const updated: TqfExtractedData = {
      ...baseData,
      aimsAndObjectives: {
        ...baseData.aimsAndObjectives,
        clos: cleanedClos,
      },
    };

    const closChanged =
      normalizeClosSignature(baseData.aimsAndObjectives.clos) !==
      normalizeClosSignature(cleanedClos);

    onUpdateData(updated);

    if (
      !options?.skipReanalyze &&
      closChanged &&
      onReanalyzeWeeklyFromClos &&
      updated.teachingAndAssessmentPlan.weeklyPlan.length > 0
    ) {
      void onReanalyzeWeeklyFromClos(updated);
    }
  };

  const handleSaveSection = (updated: TqfExtractedData) => {
    const closChanged =
      editingSection === 'sec2' &&
      normalizeClosSignature(data.aimsAndObjectives.clos) !==
        normalizeClosSignature(updated.aimsAndObjectives.clos);

    onUpdateData(updated);
    setEditingSection(null);

    if (
      closChanged &&
      onReanalyzeWeeklyFromClos &&
      updated.teachingAndAssessmentPlan.weeklyPlan.length > 0
    ) {
      void onReanalyzeWeeklyFromClos(updated);
    }
  };

  const openAddCloForm = () => {
    setEditingCloIndex(null);
    setDraftClo(null);
    setNewCloDraft({
      code: `CLO${data.aimsAndObjectives.clos.length + 1}`,
      description: '',
      ploMapping: '',
      domainOrLevel: '',
      source: 'manual',
    });
    setIsAddingClo(true);
  };

  const cancelAddCloForm = () => {
    setIsAddingClo(false);
    setNewCloDraft(null);
  };

  const saveNewClo = (skipReanalyze = false) => {
    if (!newCloDraft) return;
    if (!newCloDraft.code.trim() && !newCloDraft.description.trim()) return;
    const itemToAdd: TqfCloItem = {
      ...newCloDraft,
      code: newCloDraft.code.trim() || `CLO${data.aimsAndObjectives.clos.length + 1}`,
      source: newCloDraft.source || 'manual',
    };
    commitClosUpdate([...data.aimsAndObjectives.clos, itemToAdd], data, { skipReanalyze });
    cancelAddCloForm();
  };

  const startEditClo = (idx: number) => {
    const target = data.aimsAndObjectives.clos[idx];
    if (!target) return;
    cancelAddCloForm();
    setEditingCloIndex(idx);
    setDraftClo({ ...target });
  };

  const cancelEditClo = () => {
    setEditingCloIndex(null);
    setDraftClo(null);
  };

  const saveEditClo = (skipReanalyze = false) => {
    if (editingCloIndex === null || !draftClo) return;
    const nextClos = data.aimsAndObjectives.clos.map((c, idx) =>
      idx === editingCloIndex ? { ...draftClo } : c
    );
    commitClosUpdate(nextClos, data, { skipReanalyze });
    cancelEditClo();
  };

  const handleDeleteClo = (idx: number, skipReanalyze = false) => {
    const removed = data.aimsAndObjectives.clos[idx];
    if (removed) {
      setLastDeletedClo({ index: idx, item: { ...removed } });
    }
    const nextClos = data.aimsAndObjectives.clos.filter((_, i) => i !== idx);
    if (editingCloIndex === idx) {
      cancelEditClo();
    } else if (editingCloIndex !== null && editingCloIndex > idx) {
      setEditingCloIndex(editingCloIndex - 1);
    }
    commitClosUpdate(nextClos, data, { skipReanalyze });
  };

  const handleUndoDeleteClo = () => {
    if (!lastDeletedClo) return;
    const nextClos = [...data.aimsAndObjectives.clos];
    const insertAt = Math.min(Math.max(0, lastDeletedClo.index), nextClos.length);
    nextClos.splice(insertAt, 0, lastDeletedClo.item);
    setLastDeletedClo(null);
    commitClosUpdate(nextClos, data, { skipReanalyze: true });
  };

  const sectionCompleteness = useMemo(() => {
    const g = data.generalInfo;
    const sec1Fields = [
      g.courseCode,
      g.courseTitleTh || g.courseTitleEn,
      g.credits,
      g.curriculumAndType,
      g.responsibleInstructors.length > 0 ? 'ok' : '',
      g.lecturers.length > 0 ? 'ok' : '',
      g.semesterAndYear,
      g.location,
    ].filter((v) => v && v.trim() !== '').length;

    const a = data.aimsAndObjectives;
    const sec2HasData =
      Boolean(a.courseDescriptionTh || a.courseDescriptionEn) ||
      a.courseAims.length > 0 ||
      Boolean(a.developmentObjectives) ||
      a.clos.length > 0;

    const n = data.natureAndOperation;
    const sec3Count = [
      n.lectureHours,
      n.tutorialHours,
      n.labOrFieldHours,
      n.selfStudyHours,
      n.consultationHoursPerWeek,
    ].filter((v) => v && v.trim() !== '').length;

    const sec4Count = data.learningOutcomesDevelopment.domains.length;

    const wCount = data.teachingAndAssessmentPlan.weeklyPlan.length;
    const assessCount = data.teachingAndAssessmentPlan.assessmentPlan.length;

    const r = data.learningResources;
    const sec6Count =
      r.requiredTextbooks.length + r.importantDocuments.length + r.recommendedResources.length;

    const ev = data.evaluationAndImprovement;
    const sec7SubCount = [
      ev.studentEvaluationStrategies.length > 0,
      ev.teachingEvaluationStrategies.length > 0,
      ev.teachingImprovement.length > 0,
      ev.achievementVerification.length > 0,
      ev.reviewAndPlanning.length > 0,
    ].filter(Boolean).length;

    return [
      {
        num: 'หมวด 1',
        title: 'ข้อมูลทั่วไป',
        href: '#tqf-sec-1',
        ok: sec1Fields >= 3,
        detail: `${sec1Fields}/8 หัวข้อหลัก`,
      },
      {
        num: 'หมวด 2',
        title: 'จุดมุ่งหมายและวัตถุประสงค์',
        href: '#tqf-sec-2',
        ok: sec2HasData,
        detail: `${a.courseAims.length} จุดมุ่งหมาย · ${a.clos.length} CLO`,
      },
      {
        num: 'หมวด 3',
        title: 'ลักษณะและการดำเนินการ',
        href: '#tqf-sec-3',
        ok: sec3Count >= 2 || Boolean(a.courseDescriptionTh),
        detail: `${sec3Count}/5 รายการชั่วโมง`,
      },
      {
        num: 'หมวด 4',
        title: 'การพัฒนาผลการเรียนรู้',
        href: '#tqf-sec-4',
        ok: sec4Count > 0,
        detail: `${sec4Count} ด้าน`,
      },
      {
        num: 'หมวด 5',
        title: 'แผนการสอนและประเมินผล',
        href: '#tqf-weekly-lo',
        ok: wCount > 0 && assessCount > 0,
        detail: `${wCount} สัปดาห์ · ${assessCount} ประเมิน`,
      },
      {
        num: 'หมวด 6',
        title: 'ทรัพยากรประกอบการเรียน',
        href: '#tqf-sec-6',
        ok: sec6Count > 0,
        detail: `${sec6Count} รายการ`,
      },
      {
        num: 'หมวด 7',
        title: 'การประเมินและปรับปรุง',
        href: '#tqf-sec-7',
        ok: sec7SubCount > 0,
        detail: `${sec7SubCount}/5 หัวข้อย่อย`,
      },
    ];
  }, [data]);

  const query = searchQuery.trim().toLowerCase();

  const matchesQuery = (text: unknown): boolean => {
    if (!query) return true;
    return JSON.stringify(text).toLowerCase().includes(query);
  };

  const totalAssessmentPct = useMemo(() => {
    return data.teachingAndAssessmentPlan.assessmentPlan.reduce((sum, item) => {
      return sum + (typeof item.percentage === 'number' && !Number.isNaN(item.percentage) ? item.percentage : 0);
    }, 0);
  }, [data.teachingAndAssessmentPlan.assessmentPlan]);

  const weeklyRowsWithIndex = useMemo(() => {
    return data.teachingAndAssessmentPlan.weeklyPlan
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => !query || matchesQuery(item));
  }, [data.teachingAndAssessmentPlan.weeklyPlan, query]);

  const weeklyLoStats = useMemo(() => {
    const weeks = data.teachingAndAssessmentPlan.weeklyPlan || [];
    let missingCount = 0;
    let bloomCount = 0;
    let recheckCount = 0;
    let cloReanalyzedCount = 0;
    for (const w of weeks) {
      const los = (w.learningOutcomes || []).map((s) => s.trim()).filter(Boolean);
      if (los.length === 0) {
        missingCount += 1;
      } else if (w.learningOutcomeSource === 'bloom_generated') {
        bloomCount += 1;
      } else if (w.learningOutcomeSource === 'document_recheck') {
        recheckCount += 1;
      } else if (w.learningOutcomeSource === 'clo_reanalyzed') {
        cloReanalyzedCount += 1;
      }
    }
    return { total: weeks.length, missingCount, bloomCount, recheckCount, cloReanalyzedCount };
  }, [data.teachingAndAssessmentPlan.weeklyPlan]);

  const filteredClosWithIndex = useMemo(() => {
    return data.aimsAndObjectives.clos
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => !query || matchesQuery(item));
  }, [data.aimsAndObjectives.clos, query]);

  const filteredAssessment = useMemo(() => {
    if (!query) return data.teachingAndAssessmentPlan.assessmentPlan;
    return data.teachingAndAssessmentPlan.assessmentPlan.filter((a) => matchesQuery(a));
  }, [data.teachingAndAssessmentPlan.assessmentPlan, query]);

  const cloOptions = useMemo(() => {
    return data.aimsAndObjectives.clos.map((c, idx) => {
      const code = c.code?.trim() || `CLO ${idx + 1}`;
      const desc = c.description?.trim() || '';
      return desc ? `${code}: ${desc}` : code;
    });
  }, [data.aimsAndObjectives.clos]);

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 1800);
  };

  const startEditWeek = (idx: number) => {
    const target = data.teachingAndAssessmentPlan.weeklyPlan[idx];
    if (!target) return;
    setIsAddingWeek(false);
    setNewWeekDraft(null);
    setNewWeekLoInput('');
    setEditingIndex(idx);
    setDraftWeek({
      ...target,
      learningOutcomes: [...(target.learningOutcomes || [])],
    });
    setCustomLoInput('');
  };

  const cancelEditWeek = () => {
    setEditingIndex(null);
    setDraftWeek(null);
    setCustomLoInput('');
  };

  const saveEditWeek = () => {
    if (editingIndex === null || !draftWeek) return;
    const pendingLo = customLoInput.trim();
    const combinedLos = pendingLo && !draftWeek.learningOutcomes.includes(pendingLo)
      ? [...draftWeek.learningOutcomes, pendingLo]
      : draftWeek.learningOutcomes;

    const cleanedLos = combinedLos.map((l) => l.trim()).filter(Boolean);
    const nextPlan = [...data.teachingAndAssessmentPlan.weeklyPlan];
    nextPlan[editingIndex] = {
      ...draftWeek,
      week: draftWeek.week.trim() || `สัปดาห์ที่ ${editingIndex + 1}`,
      topic: draftWeek.topic.trim(),
      learningOutcomes: cleanedLos,
      ...(cleanedLos.length === 0
        ? { learningOutcomeSource: undefined, bloomTaxonomyLevel: undefined }
        : {}),
    };
    onUpdateData({
      ...data,
      teachingAndAssessmentPlan: {
        ...data.teachingAndAssessmentPlan,
        weeklyPlan: nextPlan,
      },
    });
    setEditingIndex(null);
    setDraftWeek(null);
    setCustomLoInput('');
  };

  const openAddWeekForm = () => {
    cancelEditWeek();
    const nextNumber = data.teachingAndAssessmentPlan.weeklyPlan.length + 1;
    setNewWeekDraft({
      id: `week-${Date.now()}-${nextNumber}`,
      week: `สัปดาห์ที่ ${nextNumber}`,
      topic: '',
      learningOutcomes: [],
      hours: '3',
      activitiesAndMedia: '',
      instructor: data.generalInfo.lecturers[0] || data.generalInfo.responsibleInstructors[0] || '',
    });
    setNewWeekLoInput('');
    setIsAddingWeek(true);
  };

  const cancelAddWeekForm = () => {
    setIsAddingWeek(false);
    setNewWeekDraft(null);
    setNewWeekLoInput('');
  };

  const saveNewWeek = () => {
    if (!newWeekDraft) return;
    const pendingLo = newWeekLoInput.trim();
    const combinedLos = pendingLo && !newWeekDraft.learningOutcomes.includes(pendingLo)
      ? [...newWeekDraft.learningOutcomes, pendingLo]
      : newWeekDraft.learningOutcomes;

    const nextNumber = data.teachingAndAssessmentPlan.weeklyPlan.length + 1;
    const created: TqfWeeklyPlanItem = {
      ...newWeekDraft,
      id: newWeekDraft.id || `week-${Date.now()}-${nextNumber}`,
      week: newWeekDraft.week.trim() || `สัปดาห์ที่ ${nextNumber}`,
      topic: newWeekDraft.topic.trim(),
      learningOutcomes: combinedLos.map((l) => l.trim()).filter(Boolean),
      hours: newWeekDraft.hours.trim(),
      activitiesAndMedia: newWeekDraft.activitiesAndMedia.trim(),
      instructor: newWeekDraft.instructor.trim(),
    };

    onUpdateData({
      ...data,
      teachingAndAssessmentPlan: {
        ...data.teachingAndAssessmentPlan,
        weeklyPlan: [...data.teachingAndAssessmentPlan.weeklyPlan, created],
      },
    });
    setSearchQuery('');
    cancelAddWeekForm();
  };

  const toggleNewWeekLo = (loText: string) => {
    if (!newWeekDraft) return;
    const exists = newWeekDraft.learningOutcomes.includes(loText);
    setNewWeekDraft({
      ...newWeekDraft,
      learningOutcomes: exists
        ? newWeekDraft.learningOutcomes.filter((x) => x !== loText)
        : [...newWeekDraft.learningOutcomes, loText],
    });
  };

  const addCustomLoToNewWeek = () => {
    const trimmed = newWeekLoInput.trim();
    if (!trimmed || !newWeekDraft) return;
    if (!newWeekDraft.learningOutcomes.includes(trimmed)) {
      setNewWeekDraft({
        ...newWeekDraft,
        learningOutcomes: [...newWeekDraft.learningOutcomes, trimmed],
      });
    }
    setNewWeekLoInput('');
  };

  const handleRenumberWeeks = () => {
    const nextPlan = data.teachingAndAssessmentPlan.weeklyPlan.map((item, idx) => ({
      ...item,
      week: `สัปดาห์ที่ ${idx + 1}`,
    }));
    onUpdateData({
      ...data,
      teachingAndAssessmentPlan: {
        ...data.teachingAndAssessmentPlan,
        weeklyPlan: nextPlan,
      },
    });
  };

  const handleDeleteWeek = (idx: number) => {
    const removed = data.teachingAndAssessmentPlan.weeklyPlan[idx];
    if (!removed) return;
    const nextPlan = data.teachingAndAssessmentPlan.weeklyPlan.filter((_, i) => i !== idx);
    onUpdateData({
      ...data,
      teachingAndAssessmentPlan: {
        ...data.teachingAndAssessmentPlan,
        weeklyPlan: nextPlan,
      },
    });
    setLastDeleted({ index: idx, item: removed });
    if (editingIndex === idx) {
      cancelEditWeek();
    } else if (editingIndex !== null && editingIndex > idx) {
      setEditingIndex(editingIndex - 1);
    }
  };

  const handleUndoDelete = () => {
    if (!lastDeleted) return;
    const nextPlan = [...data.teachingAndAssessmentPlan.weeklyPlan];
    const insertAt = Math.min(lastDeleted.index, nextPlan.length);
    nextPlan.splice(insertAt, 0, lastDeleted.item);
    onUpdateData({
      ...data,
      teachingAndAssessmentPlan: {
        ...data.teachingAndAssessmentPlan,
        weeklyPlan: nextPlan,
      },
    });
    setLastDeleted(null);
  };

  const toggleDraftLo = (loText: string) => {
    if (!draftWeek) return;
    const exists = draftWeek.learningOutcomes.includes(loText);
    setDraftWeek({
      ...draftWeek,
      learningOutcomes: exists
        ? draftWeek.learningOutcomes.filter((x) => x !== loText)
        : [...draftWeek.learningOutcomes, loText],
    });
  };

  const addCustomLoToDraft = () => {
    const trimmed = customLoInput.trim();
    if (!trimmed || !draftWeek) return;
    if (!draftWeek.learningOutcomes.includes(trimmed)) {
      setDraftWeek({
        ...draftWeek,
        learningOutcomes: [...draftWeek.learningOutcomes, trimmed],
      });
    }
    setCustomLoInput('');
  };

  const baseName = fileName.replace(/\.[^/.]+$/, '') || 'tqf_extracted';
  const weeksWithLoCount = data.teachingAndAssessmentPlan.weeklyPlan.filter(
    (w) => (w.learningOutcomes || []).length > 0
  ).length;
  const hasAnyAiGeneratedClo =
    data.aimsAndObjectives.cloSource === 'ai_generated' ||
    data.aimsAndObjectives.clos.some((c) => c.source === 'ai_generated');
  const isCloMissing = data.aimsAndObjectives.clos.length === 0;

  const renderCloManagerPanel = (isTopSection: boolean) => (
    <div
      id={isTopSection ? 'tqf-clos-manager' : undefined}
      className={
        isTopSection
          ? 'scroll-mt-24 pt-6 border-t border-slate-200 space-y-4'
          : 'mt-6 space-y-3'
      }
    >
      {/* Top header & action buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className={isTopSection ? 'text-lg font-semibold text-slate-900' : 'text-sm font-semibold text-slate-800'}>
              ผลลัพธ์การเรียนรู้ที่คาดหวังของรายวิชา (CLOs)
            </h3>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold tabular-nums border ${
                isCloMissing
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : hasAnyAiGeneratedClo
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-blue-50 text-blue-800 border-blue-200'
              }`}
            >
              {isCloMissing
                ? 'ไม่พบ CLO ในเอกสาร'
                : hasAnyAiGeneratedClo
                  ? `วิเคราะห์และสร้างด้วย AI (${data.aimsAndObjectives.clos.length} ข้อ)`
                  : `สกัดจากเอกสาร มคอ.3 (${data.aimsAndObjectives.clos.length} ข้อ)`}
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            {isCloMissing
              ? 'ในกรณีที่ไม่พบ CLO ในเอกสาร มคอ.3 สามารถกด "วิเคราะห์และสร้าง CLO ด้วย AI" เพื่อให้ระบบวิเคราะห์จากคำอธิบายรายวิชา จุดมุ่งหมาย หมวดที่ 4 และแผนการสอน หรือกด "เพิ่ม CLO" เพื่อสร้างด้วยตนเอง'
              : 'สามารถเพิ่ม แก้ไข หรือลบรายการ CLO ได้ทุกข้อ หรือกด "วิเคราะห์และสร้าง CLO ด้วย AI" เพื่อสังเคราะห์ชุด CLO ใหม่จากข้อมูล มคอ.3'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {lastDeletedClo && (
            <button
              type="button"
              onClick={handleUndoDeleteClo}
              disabled={isGeneratingClos || isReanalyzingWeeklyFromClos}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title={`กู้คืน ${lastDeletedClo.item.code || 'CLO'} ที่เพิ่งลบ`}
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>กู้คืน {lastDeletedClo.item.code || 'CLO'} ที่ลบ</span>
            </button>
          )}

          {onGenerateClos && (
            <button
              type="button"
              onClick={() => void onGenerateClos(data)}
              disabled={isGeneratingClos || isReanalyzingWeeklyFromClos || isEnsuringWeeklyLo}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                isCloMissing
                  ? 'text-white bg-emerald-700 hover:bg-emerald-800 shadow-xs'
                  : 'text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300'
              }`}
              title="ให้ AI วิเคราะห์คำอธิบายรายวิชา จุดมุ่งหมาย หมวดที่ 4 และแผนการสอนรายสัปดาห์ เพื่อสร้าง CLO ตามหลัก OBE, Revised Bloom's Taxonomy และ KSEC"
            >
              {isGeneratingClos ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {isGeneratingClos
                  ? 'กำลังวิเคราะห์และสร้าง CLO...'
                  : isCloMissing
                    ? 'วิเคราะห์และสร้าง CLO ด้วย AI'
                    : 'วิเคราะห์และสร้าง CLO ใหม่ด้วย AI'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={openAddCloForm}
            disabled={isGeneratingClos || isReanalyzingWeeklyFromClos}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>เพิ่ม CLO</span>
          </button>
        </div>
      </div>

      {/* Prominent Empty / Missing CLO Callout Banner */}
      {isCloMissing && !isGeneratingClos && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/75 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="text-sm font-semibold text-amber-950">
                ไม่พบผลลัพธ์การเรียนรู้ของรายวิชา (CLO) ในเอกสาร มคอ.3 ที่อัปโหลด
              </div>
              <p className="text-xs text-amber-900 leading-relaxed">
                คุณสามารถกดปุ่ม <strong>&ldquo;วิเคราะห์และสร้าง CLO ด้วย AI&rdquo;</strong> เพื่อให้ระบบวิเคราะห์จากคำอธิบายรายวิชา จุดมุ่งหมายรายวิชา หมวดที่ 4 และหัวข้อการสอนรายสัปดาห์ แล้วสร้างรายการ CLO (พร้อมเชื่อมโยงหมวดที่ 5.1 อัตโนมัติ) หรือกดปุ่ม <strong>&ldquo;เพิ่ม CLO&rdquo;</strong> เพื่อเพิ่มรายการเอง โดยสามารถแก้ไข ลบ และเพิ่มได้ทุกข้อ
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onGenerateClos && (
              <button
                type="button"
                onClick={() => void onGenerateClos(data)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>วิเคราะห์และสร้าง CLO ด้วย AI</span>
              </button>
            )}
            <button
              type="button"
              onClick={openAddCloForm}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-900 bg-white border border-blue-300 hover:bg-blue-50 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>เพิ่ม CLO ด้วยตนเอง</span>
            </button>
          </div>
        </div>
      )}

      {/* AI CLO Generation Status / Notice / Error Banner */}
      {(isGeneratingClos || generateClosError || generateClosNotice || data.aimsAndObjectives.cloAnalysisNote) && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs space-y-1.5 ${
            generateClosError
              ? 'bg-red-50/75 border-red-200 text-red-900'
              : isGeneratingClos
                ? 'bg-blue-50/75 border-blue-200 text-slate-900'
                : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isGeneratingClos ? (
                <Loader2 className="w-4 h-4 text-blue-700 animate-spin shrink-0" />
              ) : generateClosError ? (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              ) : (
                <Sparkles className="w-4 h-4 text-emerald-700 shrink-0" />
              )}
              <span className="font-semibold">
                {isGeneratingClos
                  ? generateClosMessage ||
                    'กำลังวิเคราะห์คำอธิบายรายวิชา จุดมุ่งหมาย หมวดที่ 4 และแผนการสอน เพื่อสร้าง CLO...'
                  : generateClosError
                    ? generateClosError
                    : generateClosNotice ||
                      'วิเคราะห์และสร้างผลลัพธ์การเรียนรู้ของรายวิชา (CLOs) อัตโนมัติตามหลัก OBE, Revised Bloom’s Taxonomy และกรอบ KSEC'}
              </span>
            </div>
            {!isGeneratingClos && generateClosError && onGenerateClos && (
              <button
                type="button"
                onClick={() => void onGenerateClos(data)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-md cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>ลองวิเคราะห์ใหม่</span>
              </button>
            )}
          </div>
          {!isGeneratingClos && !generateClosError && data.aimsAndObjectives.cloAnalysisNote && (
            <p className="text-xs text-emerald-900/90 leading-relaxed pl-6">
              <strong>ผลการวิเคราะห์ CLO:</strong> {data.aimsAndObjectives.cloAnalysisNote}
            </p>
          )}
        </div>
      )}

      {/* Section 5.1 Reanalysis Status Banner when CLOs change */}
      {(isReanalyzingWeeklyFromClos || reanalyzeWeeklyError || reanalyzeWeeklyNotice) && (
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
            reanalyzeWeeklyError
              ? 'bg-red-50/70 border-red-200 text-red-800'
              : isReanalyzingWeeklyFromClos
                ? 'bg-blue-50/75 border-blue-200 text-slate-800'
                : 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {isReanalyzingWeeklyFromClos ? (
              <Loader2 className="w-3.5 h-3.5 text-blue-700 animate-spin shrink-0" />
            ) : reanalyzeWeeklyError ? (
              <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            )}
            <span className="font-medium">
              {isReanalyzingWeeklyFromClos
                ? reanalyzeWeeklyMessage ||
                  'กำลังวิเคราะห์หมวดที่ 5.1 ใหม่อีกครั้งตาม CLOs ที่เพิ่ม/แก้ไข...'
                : reanalyzeWeeklyError
                  ? reanalyzeWeeklyError
                  : reanalyzeWeeklyNotice}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!isReanalyzingWeeklyFromClos && reanalyzeWeeklyError && onReanalyzeWeeklyFromClos && (
              <button
                type="button"
                onClick={() => void onReanalyzeWeeklyFromClos(data)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-md cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>ลองใหม่</span>
              </button>
            )}
            {!isReanalyzingWeeklyFromClos && !reanalyzeWeeklyError && (
              <a
                href="#tqf-weekly-lo"
                className="inline-flex items-center gap-1 font-semibold text-blue-800 hover:underline whitespace-nowrap"
              >
                <span>ดูผลหมวดที่ 5.1</span>
                <ArrowRight className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Inline Add CLO Form */}
      {isAddingClo && newCloDraft && (
        <div className="border border-blue-300 bg-blue-50/35 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900">
              เพิ่มผลลัพธ์การเรียนรู้ที่คาดหวังของรายวิชา (CLO ใหม่)
            </span>
            <button
              type="button"
              onClick={cancelAddCloForm}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="ปิดฟอร์มเพิ่ม CLO"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-2 space-y-1">
              <label className="block text-[11px] font-medium text-slate-600">รหัส CLO</label>
              <input
                type="text"
                value={newCloDraft.code}
                onChange={(e) => setNewCloDraft({ ...newCloDraft, code: e.target.value })}
                placeholder="CLO1"
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
            <div className="md:col-span-5 space-y-1">
              <label className="block text-[11px] font-medium text-slate-600">
                รายละเอียดผลลัพธ์การเรียนรู้ (Action Verb + Object + Context)
              </label>
              <textarea
                rows={2}
                value={newCloDraft.description}
                onChange={(e) =>
                  setNewCloDraft({ ...newCloDraft, description: e.target.value })
                }
                placeholder="เช่น อธิบายและประยุกต์ใช้หลักการ... ในการแก้ไขปัญหา... ได้อย่างถูกต้อง"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
              />
            </div>
            <div className="md:col-span-2 space-y-1">
              <label className="block text-[11px] font-medium text-slate-600">ความเชื่อมโยง PLO</label>
              <input
                type="text"
                value={newCloDraft.ploMapping}
                onChange={(e) =>
                  setNewCloDraft({ ...newCloDraft, ploMapping: e.target.value })
                }
                placeholder="เช่น PLO1, PLO2"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
            <div className="md:col-span-3 space-y-1">
              <label className="block text-[11px] font-medium text-slate-600">ด้าน KSEC / ระดับ Bloom</label>
              <input
                type="text"
                value={newCloDraft.domainOrLevel}
                onChange={(e) =>
                  setNewCloDraft({ ...newCloDraft, domainOrLevel: e.target.value })
                }
                placeholder="เช่น K, S / Apply (ประยุกต์ใช้)"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={cancelAddCloForm}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={() => saveNewClo(true)}
              disabled={!newCloDraft.code.trim() && !newCloDraft.description.trim()}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-900 bg-white border border-blue-300 hover:bg-blue-50 disabled:opacity-50 rounded-md cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>บันทึก CLO</span>
            </button>
            <button
              type="button"
              onClick={() => saveNewClo(false)}
              disabled={!newCloDraft.code.trim() && !newCloDraft.description.trim()}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 disabled:opacity-50 rounded-md cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>บันทึกและวิเคราะห์หมวด 5.1 ใหม่</span>
            </button>
          </div>
        </div>
      )}

      {/* CLO Table with Inline Edit & Delete */}
      {filteredClosWithIndex.length === 0 ? (
        !isCloMissing && (
          <p className="mt-2 text-sm text-slate-500">
            ไม่พบรายการ CLO ที่ตรงกับคำค้นหา
          </p>
        )
      ) : (
        <div className="mt-2 overflow-x-auto border border-slate-200 rounded-lg bg-white">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-3 w-28 whitespace-nowrap">รหัส CLO</th>
                <th className="py-2.5 px-3">รายละเอียดผลลัพธ์การเรียนรู้</th>
                <th className="py-2.5 px-3 w-40">ความเชื่อมโยง PLO</th>
                <th className="py-2.5 px-3 w-48">ด้าน KSEC / ระดับการเรียนรู้</th>
                <th className="py-2.5 px-3 w-36 text-right whitespace-nowrap">จัดการ (แก้ไข / ลบ)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredClosWithIndex.map(({ item: clo, idx }) => {
                const isEditingRow = editingCloIndex === idx && draftClo !== null;
                if (isEditingRow && draftClo) {
                  return (
                    <tr key={idx} className="bg-blue-50/35 align-top">
                      <td className="p-2.5">
                        <input
                          type="text"
                          value={draftClo.code}
                          onChange={(e) =>
                            setDraftClo({ ...draftClo, code: e.target.value })
                          }
                          className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                        />
                      </td>
                      <td className="p-2.5">
                        <textarea
                          rows={2}
                          value={draftClo.description}
                          onChange={(e) =>
                            setDraftClo({ ...draftClo, description: e.target.value })
                          }
                          className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="text"
                          value={draftClo.ploMapping}
                          onChange={(e) =>
                            setDraftClo({ ...draftClo, ploMapping: e.target.value })
                          }
                          className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="text"
                          value={draftClo.domainOrLevel}
                          onChange={(e) =>
                            setDraftClo({ ...draftClo, domainOrLevel: e.target.value })
                          }
                          className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                        />
                      </td>
                      <td className="p-2.5 text-right">
                        <div className="flex flex-col gap-1 items-end">
                          <button
                            type="button"
                            onClick={() => saveEditClo(true)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 whitespace-nowrap cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            <span>บันทึก</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => saveEditClo(false)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-900 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap cursor-pointer"
                            title="บันทึกและวิเคราะห์หมวดที่ 5.1 ใหม่ตาม CLO นี้"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>บันทึก + วิเคราะห์ 5.1</span>
                          </button>
                          <button
                            type="button"
                            onClick={cancelEditClo}
                            className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                          >
                            ยกเลิก
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr key={idx} className="hover:bg-slate-50/60 align-top">
                    <td className="py-2.5 px-3 font-mono text-xs font-semibold text-blue-800 tabular-nums whitespace-nowrap">
                      <div>{clo.code || `CLO${idx + 1}`}</div>
                      {(clo.source === 'ai_generated' ||
                        (!clo.source && data.aimsAndObjectives.cloSource === 'ai_generated')) && (
                        <span className="mt-1 inline-block px-1.5 py-0.5 text-[10px] font-sans font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                          AI วิเคราะห์
                        </span>
                      )}
                      {clo.source === 'manual' && (
                        <span className="mt-1 inline-block px-1.5 py-0.5 text-[10px] font-sans font-medium bg-blue-50 text-blue-700 border border-blue-200 rounded">
                          เพิ่มเอง
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-900 leading-relaxed">
                      {clo.description}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 text-xs leading-relaxed">
                      {clo.ploMapping || '-'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 text-xs leading-relaxed">
                      {clo.domainOrLevel || '-'}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEditClo(idx)}
                          disabled={isGeneratingClos || isReanalyzingWeeklyFromClos}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                          title="แก้ไข CLO นี้"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>แก้ไข</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteClo(idx, true)}
                          disabled={isGeneratingClos || isReanalyzingWeeklyFromClos}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 disabled:opacity-50 transition-colors cursor-pointer"
                          title="ลบ CLO นี้"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>ลบ</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <section aria-label="ข้อมูลที่สกัดจากเอกสาร มคอ." className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header Toolbar */}
      <div className="px-6 py-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-2 flex-wrap">
            <span>{data.documentType || 'เอกสาร มคอ.'}</span>
            {data.institution && (
              <>
                <span aria-hidden="true">·</span>
                <span>{data.institution}</span>
              </>
            )}
            {data.campusOrFaculty && (
              <>
                <span aria-hidden="true">·</span>
                <span>{data.campusOrFaculty}</span>
              </>
            )}
          </div>
          <h2 className="mt-1 text-xl font-semibold text-slate-900 leading-snug">
            {data.generalInfo.courseCode ? (
              <span className="font-mono tabular-nums mr-2 text-blue-800">{data.generalInfo.courseCode}</span>
            ) : null}
            <span>{data.generalInfo.courseTitleTh || data.generalInfo.courseTitleEn || fileName}</span>
          </h2>
          {data.generalInfo.courseTitleEn && data.generalInfo.courseTitleTh && (
            <p className="mt-0.5 text-sm text-slate-600">{data.generalInfo.courseTitleEn}</p>
          )}
          {data.extractionSummary && (
            <p className="mt-2 text-xs text-slate-600 leading-relaxed max-w-3xl">{data.extractionSummary}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('structured')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'structured' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>ตารางรายสัปดาห์ & หมวดหมู่</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('json')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'json' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>โครงสร้าง JSON</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopyJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedJson ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedJson ? 'คัดลอกแล้ว' : 'คัดลอก JSON'}</span>
          </button>

          <button
            type="button"
            onClick={() => downloadTextFile(JSON.stringify(data, null, 2), `${baseName}_tqf.json`, 'application/json')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>JSON</span>
          </button>

          <button
            type="button"
            onClick={() => downloadTextFile(tqfToMarkdown(data), `${baseName}_tqf.md`, 'text/markdown;charset=utf-8')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Markdown</span>
          </button>

          <button
            type="button"
            onClick={() => downloadTextFile(tqfWeeklyToCsv(data), `${baseName}_weekly_lo.csv`, 'text/csv;charset=utf-8')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>CSV รายสัปดาห์ & LO</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation & Search */}
      {viewMode === 'structured' && (
        <div className="px-6 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <nav className="flex items-center gap-4 overflow-x-auto text-xs font-medium text-slate-600 py-1">
            <a href="#tqf-clos-manager" className="text-emerald-800 font-semibold hover:text-emerald-900 whitespace-nowrap shrink-0">
              วิเคราะห์ & จัดการ CLO ({data.aimsAndObjectives.clos.length})
            </a>
            <a href="#tqf-weekly-lo" className="text-blue-800 font-semibold hover:text-blue-900 whitespace-nowrap shrink-0">
              แผนรายสัปดาห์ & LO
            </a>
            <a href="#tqf-sec-1" className="hover:text-blue-800 whitespace-nowrap shrink-0">หมวด 1 ข้อมูลทั่วไป</a>
            <a href="#tqf-sec-2" className="hover:text-blue-800 whitespace-nowrap shrink-0">หมวด 2 จุดมุ่งหมาย & CLO</a>
            <a href="#tqf-sec-3" className="hover:text-blue-800 whitespace-nowrap shrink-0">หมวด 3 ลักษณะดำเนินการ</a>
            <a href="#tqf-sec-4" className="hover:text-blue-800 whitespace-nowrap shrink-0">หมวด 4 ผลการเรียนรู้</a>
            <a href="#tqf-sec-5-assessment" className="hover:text-blue-800 whitespace-nowrap shrink-0">หมวด 5.2 ประเมินผล</a>
            <a href="#tqf-sec-6" className="hover:text-blue-800 whitespace-nowrap shrink-0">หมวด 6 ทรัพยากร</a>
            <a href="#tqf-sec-7" className="hover:text-blue-800 whitespace-nowrap shrink-0">หมวด 7 การปรับปรุง</a>
          </nav>

          <div className="relative w-full md:w-72 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาสัปดาห์ หัวข้อ หรือ LO..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>
        </div>
      )}

      {viewMode === 'json' ? (
        <div className="p-6 bg-slate-950 text-slate-100 overflow-x-auto">
          <pre className="text-xs font-mono leading-relaxed">{JSON.stringify(data, null, 2)}</pre>
        </div>
      ) : (
        <div className="p-6 md:p-8 space-y-10">
          {/* Quick numeric summary strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-6 border-b border-slate-200">
            <div>
              <div className="text-xs text-slate-500">หน่วยกิต</div>
              <div className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                {data.generalInfo.credits || '-'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">จำนวน CLOs ทั้งหมด</div>
              <div className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                {data.aimsAndObjectives.clos.length} ข้อ
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">แผนรายสัปดาห์ (ระบุ LO แล้ว)</div>
              <div className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                {data.teachingAndAssessmentPlan.weeklyPlan.length} สัปดาห์ ({weeksWithLoCount}/{data.teachingAndAssessmentPlan.weeklyPlan.length})
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">น้ำหนักคะแนนรวม</div>
              <div className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                {data.teachingAndAssessmentPlan.assessmentPlan.length > 0 ? `${totalAssessmentPct}%` : '-'}
              </div>
            </div>
          </div>

          {/* 7-Section Completeness Overview Strip */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs font-semibold text-slate-700">
                ความครบถ้วนของข้อมูล มคอ.3 ทั้ง 7 หมวด
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                สกัดข้อมูลได้แล้ว{' '}
                <span className="font-semibold text-slate-900">
                  {sectionCompleteness.filter((s) => s.ok).length}/7 หมวด
                </span>{' '}
                (คลิกเพื่อข้ามไปยังหมวดหรือกดแก้ไขได้ทุกหมวด)
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {sectionCompleteness.map((sec) => (
                <a
                  key={sec.num}
                  href={sec.href}
                  className={`block p-2.5 rounded-lg border transition-colors ${
                    sec.ok
                      ? 'bg-white border-slate-200 hover:border-blue-300 hover:bg-blue-50/20'
                      : 'bg-amber-50/40 border-amber-200 hover:border-amber-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-semibold text-slate-900">{sec.num}</span>
                    {sec.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600 truncate" title={sec.title}>
                    {sec.title}
                  </div>
                  <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 truncate">
                    {sec.detail}
                  </div>
                </a>
              ))}
            </div>
          </div>

          {/* Primary Focus 0: Course Learning Outcomes (CLO) Analysis & CRUD Panel */}
          {renderCloManagerPanel(true)}

          {/* Primary Focus 1: Weekly Breakdown & LO Editor (หมวดที่ 5.1) */}
          <div id="tqf-weekly-lo" className="scroll-mt-24 pt-6 border-t border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  หมวดที่ 5.1 แผนการสอนรายสัปดาห์และผลลัพธ์การเรียนรู้ (LO)
                </h3>
                <p className="mt-0.5 text-sm text-slate-600">
                  ตรวจสอบ แก้ไข เพิ่ม หรือลบข้อมูลแต่ละสัปดาห์และปรับรายการ LO ประจำสัปดาห์ให้ถูกต้องก่อนไปขั้นตอนถัดไป
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onReanalyzeWeeklyFromClos &&
                  data.teachingAndAssessmentPlan.weeklyPlan.length > 0 && (
                    <button
                      type="button"
                      disabled={isReanalyzingWeeklyFromClos || isEnsuringWeeklyLo}
                      onClick={() => void onReanalyzeWeeklyFromClos(data)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      title="วิเคราะห์หมวดที่ 5.1 แผนการสอนรายสัปดาห์และ LO ใหม่ให้สอดคล้องกับ CLOs ล่าสุด"
                    >
                      {isReanalyzingWeeklyFromClos ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>วิเคราะห์หมวดที่ 5.1 ใหม่ตาม CLOs</span>
                    </button>
                  )}
                {data.teachingAndAssessmentPlan.weeklyPlan.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRenumberWeeks}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title="จัดเลขลำดับสัปดาห์ที่ 1 ถึงสัปดาห์สุดท้ายใหม่"
                  >
                    <ListOrdered className="w-3.5 h-3.5" />
                    <span>เรียงเลขสัปดาห์ 1–{data.teachingAndAssessmentPlan.weeklyPlan.length}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={openAddWeekForm}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มสัปดาห์</span>
                </button>
              </div>
            </div>

            {(isReanalyzingWeeklyFromClos || reanalyzeWeeklyError || reanalyzeWeeklyNotice) && (
              <div
                className={`rounded-xl border px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  reanalyzeWeeklyError
                    ? 'bg-red-50/70 border-red-200 text-red-800'
                    : isReanalyzingWeeklyFromClos
                      ? 'bg-blue-50/75 border-blue-200 text-slate-800'
                      : 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {isReanalyzingWeeklyFromClos ? (
                    <Loader2 className="w-4 h-4 text-blue-700 animate-spin shrink-0 mt-0.5" />
                  ) : reanalyzeWeeklyError ? (
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  )}
                  <div className="leading-relaxed">
                    {isReanalyzingWeeklyFromClos ? (
                      <span className="font-medium text-slate-900">
                        {reanalyzeWeeklyMessage ||
                          'กำลังวิเคราะห์หมวดที่ 5.1 แผนการสอนรายสัปดาห์และผลลัพธ์การเรียนรู้ (LO) ใหม่ตาม CLOs ที่เพิ่ม/แก้ไข...'}
                      </span>
                    ) : reanalyzeWeeklyError ? (
                      <span className="font-medium">{reanalyzeWeeklyError}</span>
                    ) : (
                      <span className="font-medium">{reanalyzeWeeklyNotice}</span>
                    )}
                  </div>
                </div>
                {reanalyzeWeeklyError && onReanalyzeWeeklyFromClos && !isReanalyzingWeeklyFromClos && (
                  <button
                    type="button"
                    onClick={() => void onReanalyzeWeeklyFromClos(data)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>ลองวิเคราะห์ใหม่อีกครั้ง</span>
                  </button>
                )}
              </div>
            )}

            {onEnsureWeeklyLo && (weeklyLoStats.missingCount > 0 || isEnsuringWeeklyLo || ensureWeeklyLoError) && (
              <div
                className={`rounded-xl border px-4 py-3.5 space-y-2.5 ${
                  ensureWeeklyLoError
                    ? 'bg-red-50/70 border-red-200'
                    : 'bg-amber-50/70 border-amber-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    {isEnsuringWeeklyLo ? (
                      <Loader2 className="w-4 h-4 text-blue-700 animate-spin shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          ensureWeeklyLoError ? 'text-red-600' : 'text-amber-600'
                        }`}
                      />
                    )}
                    <div className="space-y-0.5 text-xs">
                      {isEnsuringWeeklyLo ? (
                        <div className="font-medium text-slate-900">
                          {ensureWeeklyLoMessage || 'กำลังตรวจสอบ LO ประจำสัปดาห์ใน มคอ.3 และสร้าง CLO ตามหลักการ Bloom\'s Taxonomy...'}
                        </div>
                      ) : (
                        <>
                          <div className="font-semibold text-slate-900">
                            พบ {weeklyLoStats.missingCount} สัปดาห์ที่ยังไม่มี LO ประจำสัปดาห์
                          </div>
                          <p className="text-slate-700 leading-relaxed">
                            ระบบจะดำเนินการตรวจสอบเอกสาร มคอ.3 ใหม่อีกครั้ง และหากยังไม่พบจะสร้าง CLO ประจำสัปดาห์โดยอาศัยหลักการ Bloom&apos;s Taxonomy ให้อัตโนมัติ
                          </p>
                        </>
                      )}
                      {ensureWeeklyLoError && (
                        <p className="text-red-700 font-medium pt-0.5">{ensureWeeklyLoError}</p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isEnsuringWeeklyLo}
                    onClick={() => void onEnsureWeeklyLo()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
                  >
                    {isEnsuringWeeklyLo ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>ตรวจสอบ LO ใหม่ / สร้าง CLO ด้วย Bloom&apos;s Taxonomy</span>
                  </button>
                </div>
              </div>
            )}

            {(weeklyLoStats.bloomCount > 0 ||
              weeklyLoStats.recheckCount > 0 ||
              weeklyLoStats.cloReanalyzedCount > 0) &&
              !isEnsuringWeeklyLo &&
              !isReanalyzingWeeklyFromClos && (
                <div className="rounded-lg border border-blue-200 bg-blue-50/55 px-4 py-2.5 flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed">
                  <Sparkles className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                  <div>
                    {weeklyLoStats.cloReanalyzedCount > 0 && (
                      <span>
                        วิเคราะห์ข้อมูลหมวดที่ 5.1 ใหม่ให้สอดคล้องกับ CLOs ล่าสุดแล้วจำนวน{' '}
                        <strong className="font-semibold text-slate-900 tabular-nums">
                          {weeklyLoStats.cloReanalyzedCount} สัปดาห์
                        </strong>
                        {weeklyLoStats.recheckCount > 0 || weeklyLoStats.bloomCount > 0 ? ' · ' : ''}
                      </span>
                    )}
                    {weeklyLoStats.recheckCount > 0 && (
                      <span>
                        ตรวจสอบ มคอ.3 ซ้ำและพบ LO ประจำสัปดาห์เพิ่มเติม{' '}
                        <strong className="font-semibold text-slate-900 tabular-nums">
                          {weeklyLoStats.recheckCount} สัปดาห์
                        </strong>
                        {weeklyLoStats.bloomCount > 0 ? ' · ' : ''}
                      </span>
                    )}
                    {weeklyLoStats.bloomCount > 0 && (
                      <span>
                        ไม่พบ LO ประจำสัปดาห์ในเอกสารต้นฉบับจำนวน{' '}
                        <strong className="font-semibold text-slate-900 tabular-nums">
                          {weeklyLoStats.bloomCount} สัปดาห์
                        </strong>{' '}
                        ระบบจึงสร้าง CLO ประจำสัปดาห์โดยอาศัยหลักการ Bloom&apos;s Taxonomy ให้เรียบร้อยแล้ว (สามารถกด &ldquo;แก้ไข&rdquo; เพื่อปรับแต่งได้ทุกสัปดาห์)
                      </span>
                    )}
                  </div>
                </div>
              )}

            {isAddingWeek && newWeekDraft && (
              <div className="border border-blue-300 bg-blue-50/35 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-sm font-semibold text-slate-900">เพิ่มข้อมูลรายสัปดาห์ใหม่</h4>
                  <button
                    type="button"
                    onClick={cancelAddWeekForm}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="ปิดฟอร์มเพิ่มสัปดาห์"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-3 space-y-1">
                    <label className="block text-xs font-medium text-slate-600">สัปดาห์ที่</label>
                    <input
                      type="text"
                      value={newWeekDraft.week}
                      onChange={(e) => setNewWeekDraft({ ...newWeekDraft, week: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      placeholder="เช่น สัปดาห์ที่ 16"
                    />
                  </div>
                  <div className="md:col-span-2 space-y-1">
                    <label className="block text-xs font-medium text-slate-600">จำนวนชั่วโมง</label>
                    <input
                      type="text"
                      value={newWeekDraft.hours}
                      onChange={(e) => setNewWeekDraft({ ...newWeekDraft, hours: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      placeholder="3"
                    />
                  </div>
                  <div className="md:col-span-7 space-y-1">
                    <label className="block text-xs font-medium text-slate-600">ผู้สอนประจำสัปดาห์</label>
                    <input
                      type="text"
                      value={newWeekDraft.instructor}
                      onChange={(e) => setNewWeekDraft({ ...newWeekDraft, instructor: e.target.value })}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      placeholder="ชื่ออาจารย์ผู้สอน"
                    />
                  </div>

                  <div className="md:col-span-6 space-y-1">
                    <label className="block text-xs font-medium text-slate-600">หัวข้อ / รายละเอียดการสอน</label>
                    <textarea
                      rows={3}
                      value={newWeekDraft.topic}
                      onChange={(e) => setNewWeekDraft({ ...newWeekDraft, topic: e.target.value })}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                      placeholder="ระบุหัวข้อหรือเนื้อหาที่สอนในสัปดาห์นี้..."
                    />
                  </div>

                  <div className="md:col-span-6 space-y-1">
                    <label className="block text-xs font-medium text-slate-600">กิจกรรมการเรียนการสอนและสื่อ</label>
                    <textarea
                      rows={3}
                      value={newWeekDraft.activitiesAndMedia}
                      onChange={(e) => setNewWeekDraft({ ...newWeekDraft, activitiesAndMedia: e.target.value })}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                      placeholder="บรรยาย / กรณีศึกษา / แบบฝึกหัด..."
                    />
                  </div>

                  <div className="md:col-span-12 space-y-2">
                    <label className="block text-xs font-medium text-slate-600">LO ประจำสัปดาห์</label>
                    {newWeekDraft.learningOutcomes.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {newWeekDraft.learningOutcomes.map((lo, loIdx) => (
                          <div
                            key={loIdx}
                            className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-md px-2.5 py-1 text-xs text-slate-800"
                          >
                            <span>{lo}</span>
                            <button
                              type="button"
                              onClick={() => toggleNewWeekLo(lo)}
                              className="text-slate-400 hover:text-red-600 cursor-pointer"
                              aria-label="ลบ LO นี้"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {cloOptions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-medium text-slate-500 mr-1">เลือกจาก CLO:</span>
                        {cloOptions.map((opt, optIdx) => {
                          const selected = newWeekDraft.learningOutcomes.includes(opt);
                          const shortCode = data.aimsAndObjectives.clos[optIdx]?.code || `CLO ${optIdx + 1}`;
                          return (
                            <button
                              key={optIdx}
                              type="button"
                              onClick={() => toggleNewWeekLo(opt)}
                              title={opt}
                              className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                                selected
                                  ? 'bg-blue-800 text-white border-blue-800'
                                  : 'bg-white text-slate-700 border-slate-300 hover:border-blue-700'
                              }`}
                            >
                              {selected ? '✓ ' : '+ '}
                              {shortCode}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex items-center gap-2 max-w-lg">
                      <input
                        type="text"
                        value={newWeekLoInput}
                        onChange={(e) => setNewWeekLoInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addCustomLoToNewWeek();
                          }
                        }}
                        placeholder="พิมพ์ LO เฉพาะสัปดาห์แล้วกดเพิ่ม..."
                        className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                      <button
                        type="button"
                        onClick={addCustomLoToNewWeek}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 shrink-0 cursor-pointer"
                      >
                        เพิ่ม LO
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-blue-200/70">
                  <button
                    type="button"
                    onClick={cancelAddWeekForm}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={saveNewWeek}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>บันทึกสัปดาห์ใหม่</span>
                  </button>
                </div>
              </div>
            )}

            {lastDeleted && (
              <div className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3 text-xs text-slate-700">
                <span>
                  ลบรายการ <strong className="font-semibold text-slate-900">{lastDeleted.item.week}</strong> ออกแล้ว
                </span>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={handleUndoDelete}
                    className="inline-flex items-center gap-1 font-medium text-blue-800 hover:text-blue-900 cursor-pointer whitespace-nowrap"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span>กู้คืนสัปดาห์นี้</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLastDeleted(null)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="ปิดการแจ้งเตือน"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {weeklyRowsWithIndex.length === 0 ? (
              <div className="border border-slate-200 rounded-lg p-8 text-center">
                <p className="text-sm text-slate-600">
                  {query ? 'ไม่พบสัปดาห์ที่ตรงกับคำค้นหา' : 'ยังไม่มีรายการแผนการสอนรายสัปดาห์'}
                </p>
                {!query && (
                  <button
                    type="button"
                    onClick={openAddWeekForm}
                    className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มสัปดาห์แรก</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                      <th className="py-3 px-3 w-28 whitespace-nowrap">สัปดาห์ที่</th>
                      <th className="py-3 px-3 min-w-[220px]">หัวข้อ / รายละเอียดการสอน</th>
                      <th className="py-3 px-3 min-w-[240px]">LO ประจำสัปดาห์</th>
                      <th className="py-3 px-3 w-20 text-right whitespace-nowrap">ชั่วโมง</th>
                      <th className="py-3 px-3 min-w-[180px]">กิจกรรมและสื่อ</th>
                      <th className="py-3 px-3 w-36">ผู้สอน</th>
                      <th className="py-3 px-3 w-28 text-right whitespace-nowrap">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {weeklyRowsWithIndex.map(({ item, idx }) => {
                      const isEditing = editingIndex === idx && draftWeek !== null;

                      if (isEditing && draftWeek) {
                        return (
                          <tr key={item.id || idx} className="bg-blue-50/35 align-top">
                            <td className="p-3">
                              <input
                                type="text"
                                value={draftWeek.week}
                                onChange={(e) => setDraftWeek({ ...draftWeek, week: e.target.value })}
                                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                                placeholder="สัปดาห์ที่ 1"
                              />
                            </td>
                            <td className="p-3">
                              <textarea
                                rows={3}
                                value={draftWeek.topic}
                                onChange={(e) => setDraftWeek({ ...draftWeek, topic: e.target.value })}
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                                placeholder="ระบุหัวข้อหรือเนื้อหาการสอน..."
                              />
                            </td>
                            <td className="p-3 space-y-2">
                              {draftWeek.learningOutcomes.length > 0 && (
                                <div className="space-y-1">
                                  {draftWeek.learningOutcomes.map((lo, loIdx) => (
                                    <div
                                      key={loIdx}
                                      className="flex items-start justify-between gap-2 bg-white border border-slate-200 rounded-md px-2 py-1 text-xs text-slate-800"
                                    >
                                      <span className="leading-snug">{lo}</span>
                                      <button
                                        type="button"
                                        onClick={() => toggleDraftLo(lo)}
                                        className="text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                                        aria-label="ลบ LO นี้"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {cloOptions.length > 0 && (
                                <div className="space-y-1">
                                  <div className="text-[11px] font-medium text-slate-500">เลือกจาก CLO ของรายวิชา:</div>
                                  <div className="flex flex-wrap gap-1">
                                    {cloOptions.map((opt, optIdx) => {
                                      const selected = draftWeek.learningOutcomes.includes(opt);
                                      const shortCode = data.aimsAndObjectives.clos[optIdx]?.code || `CLO ${optIdx + 1}`;
                                      return (
                                        <button
                                          key={optIdx}
                                          type="button"
                                          onClick={() => toggleDraftLo(opt)}
                                          title={opt}
                                          className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                                            selected
                                              ? 'bg-blue-800 text-white border-blue-800'
                                              : 'bg-white text-slate-700 border-slate-300 hover:border-blue-700'
                                          }`}
                                        >
                                          {selected ? '✓ ' : '+ '}
                                          {shortCode}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={customLoInput}
                                  onChange={(e) => setCustomLoInput(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      addCustomLoToDraft();
                                    }
                                  }}
                                  placeholder="เพิ่ม LO เฉพาะสัปดาห์..."
                                  className="flex-1 min-w-0 px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                                />
                                <button
                                  type="button"
                                  onClick={addCustomLoToDraft}
                                  className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 shrink-0 cursor-pointer"
                                >
                                  เพิ่ม
                                </button>
                              </div>
                            </td>
                            <td className="p-3">
                              <input
                                type="text"
                                value={draftWeek.hours}
                                onChange={(e) => setDraftWeek({ ...draftWeek, hours: e.target.value })}
                                className="w-full px-2 py-1.5 text-xs font-mono text-right bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                                placeholder="3"
                              />
                            </td>
                            <td className="p-3">
                              <textarea
                                rows={3}
                                value={draftWeek.activitiesAndMedia}
                                onChange={(e) => setDraftWeek({ ...draftWeek, activitiesAndMedia: e.target.value })}
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                                placeholder="บรรยาย / กรณีศึกษา..."
                              />
                            </td>
                            <td className="p-3">
                              <input
                                type="text"
                                value={draftWeek.instructor}
                                onChange={(e) => setDraftWeek({ ...draftWeek, instructor: e.target.value })}
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                                placeholder="ชื่อผู้สอน"
                              />
                            </td>
                            <td className="p-3 text-right">
                              <div className="flex flex-col gap-1.5 items-end">
                                <button
                                  type="button"
                                  onClick={saveEditWeek}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 whitespace-nowrap cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>บันทึก</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelEditWeek}
                                  className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                                >
                                  ยกเลิก
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      const rowLos = item.learningOutcomes || [];

                      return (
                        <tr key={item.id || idx} className="hover:bg-slate-50/60 align-top">
                          <td className="py-3 px-3 font-mono text-xs font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                            {item.week}
                          </td>
                          <td className="py-3 px-3 text-slate-900 leading-relaxed whitespace-pre-line">
                            {item.topic || <span className="text-slate-400">ยังไม่ได้ระบุหัวข้อ</span>}
                          </td>
                          <td className="py-3 px-3">
                            {rowLos.length > 0 ? (
                              <div className="space-y-1.5">
                                {item.learningOutcomeSource === 'clo_reanalyzed' && (
                                  <div className="text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200/80 rounded px-2 py-0.5 w-fit">
                                    วิเคราะห์ใหม่ตาม CLOs
                                    {item.bloomTaxonomyLevel ? ` (${item.bloomTaxonomyLevel})` : ''}
                                  </div>
                                )}
                                {item.learningOutcomeSource === 'bloom_generated' && (
                                  <div className="text-[11px] font-medium text-blue-800 bg-blue-50 border border-blue-200/80 rounded px-2 py-0.5 w-fit">
                                    สร้าง CLO ประจำสัปดาห์ (Bloom&apos;s Taxonomy
                                    {item.bloomTaxonomyLevel ? `: ${item.bloomTaxonomyLevel}` : ''})
                                  </div>
                                )}
                                {item.learningOutcomeSource === 'document_recheck' && (
                                  <div className="text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200/80 rounded px-2 py-0.5 w-fit">
                                    พบจากการตรวจสอบ มคอ.3 ซ้ำ
                                  </div>
                                )}
                                <ul className="space-y-1 text-xs text-slate-800 leading-relaxed">
                                  {rowLos.map((lo, loIdx) => (
                                    <li key={loIdx} className="flex items-start gap-1.5">
                                      <span className="text-blue-800 font-mono shrink-0">•</span>
                                      <span>{lo}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : (
                              <span className="text-xs text-amber-700">
                                ไม่พบ LO ประจำสัปดาห์ (กดปุ่มตรวจสอบใหม่/สร้างด้วย Bloom&apos;s Taxonomy หรือแก้ไข)
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                            {item.hours || '-'}
                          </td>
                          <td className="py-3 px-3 text-slate-700 text-xs leading-relaxed whitespace-pre-line">
                            {item.activitiesAndMedia || '-'}
                          </td>
                          <td className="py-3 px-3 text-slate-700 text-xs leading-relaxed">{item.instructor || '-'}</td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => startEditWeek(idx)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                                title="แก้ไขสัปดาห์และ LO"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>แก้ไข</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteWeek(idx)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 transition-colors cursor-pointer"
                                title="ลบสัปดาห์นี้"
                                aria-label={`ลบ ${item.week}`}
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>ลบ</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {weeklyRowsWithIndex.length > 0 && !isAddingWeek && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={openAddWeekForm}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มสัปดาห์ใหม่ต่อท้าย</span>
                </button>
              </div>
            )}

            {/* Step progression bar right below the weekly review table */}
            {onProceedToSyllabus && (
              <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-slate-200">
                <div className="text-xs text-slate-600">
                  {isStepConfirmed ? (
                    <span className="text-emerald-700 font-medium">
                      ตรวจทานข้อมูล มคอ. และแผนรายสัปดาห์เรียบร้อยแล้ว (สามารถแก้ไขเพิ่มเติมหรือไปขั้นตอนถัดไปได้ตลอด)
                    </span>
                  ) : (
                    <span>
                      เมื่อตรวจสอบข้อมูลรายสัปดาห์และ LO ครบถ้วนแล้ว คลิกเพื่อเข้าสู่ขั้นตอนอัปโหลดคอร์สซิลลาบัส
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onProceedToSyllabus}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
                >
                  <span>ตรวจทาน มคอ. เสร็จสิ้น · ไปอัปโหลดคอร์สซิลลาบัส</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* หมวดที่ 1 */}
          <div id="tqf-sec-1" className="scroll-mt-24 pt-8 border-t border-slate-200">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h3 className="text-base font-semibold text-slate-900">หมวดที่ 1 ข้อมูลทั่วไป</h3>
              {editingSection !== 'sec1' && (
                <button
                  type="button"
                  onClick={() => setEditingSection('sec1')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>แก้ไขหมวดที่ 1</span>
                </button>
              )}
            </div>
            {editingSection === 'sec1' ? (
              <Section1Editor
                data={data}
                onSave={handleSaveSection}
                onCancel={() => setEditingSection(null)}
              />
            ) : (
              <dl className="mt-3 border-t border-slate-200">
                <FieldRow label="สถาบัน / คณะ / ภาควิชา" value={[data.institution, data.campusOrFaculty].filter(Boolean).join(' · ')} />
                <FieldRow label="หลักสูตร" value={data.programName} />
                <FieldRow label="รหัสวิชา" value={data.generalInfo.courseCode} />
                <FieldRow label="ชื่อวิชา (ภาษาไทย)" value={data.generalInfo.courseTitleTh} />
                <FieldRow label="ชื่อวิชา (ภาษาอังกฤษ)" value={data.generalInfo.courseTitleEn} />
                <FieldRow label="จำนวนหน่วยกิต" value={data.generalInfo.credits} />
                <FieldRow label="หลักสูตรและประเภทของรายวิชา" value={data.generalInfo.curriculumAndType} />
                <FieldRow label="อาจารย์ผู้รับผิดชอบรายวิชา" value={data.generalInfo.responsibleInstructors} />
                <FieldRow label="อาจารย์ผู้สอน" value={data.generalInfo.lecturers} />
                <FieldRow label="ภาคการศึกษา / ชั้นปีที่เรียน" value={data.generalInfo.semesterAndYear} />
                <FieldRow label="รายวิชาที่ต้องเรียนมาก่อน (Pre-requisite)" value={data.generalInfo.prerequisites} />
                <FieldRow label="รายวิชาที่ต้องเรียนพร้อมกัน (Co-requisite)" value={data.generalInfo.corequisites} />
                <FieldRow label="สถานที่เรียน" value={data.generalInfo.location} />
                <FieldRow label="วันที่จัดทำหรือปรับปรุงล่าสุด" value={data.generalInfo.lastUpdatedDate} />
              </dl>
            )}
          </div>

          {/* หมวดที่ 2 */}
          <div id="tqf-sec-2" className="scroll-mt-24 pt-8 border-t border-slate-200">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h3 className="text-base font-semibold text-slate-900">หมวดที่ 2 จุดมุ่งหมายและวัตถุประสงค์</h3>
              {editingSection !== 'sec2' && (
                <button
                  type="button"
                  onClick={() => setEditingSection('sec2')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>แก้ไขหมวดที่ 2</span>
                </button>
              )}
            </div>
            {editingSection === 'sec2' ? (
              <Section2Editor
                data={data}
                onSave={handleSaveSection}
                onCancel={() => setEditingSection(null)}
              />
            ) : (
              <>
                <dl className="mt-3 border-t border-slate-200">
                  <FieldRow label="คำอธิบายรายวิชา (ภาษาไทย)" value={data.aimsAndObjectives.courseDescriptionTh} />
                  <FieldRow label="คำอธิบายรายวิชา (ภาษาอังกฤษ)" value={data.aimsAndObjectives.courseDescriptionEn} />
                  <FieldRow label="วัตถุประสงค์ในการพัฒนา/ปรับปรุงรายวิชา" value={data.aimsAndObjectives.developmentObjectives} />
                </dl>

                <div className="mt-5">
                  <h4 className="text-sm font-semibold text-slate-800">จุดมุ่งหมายของรายวิชา</h4>
                  {data.aimsAndObjectives.courseAims.length > 0 ? (
                    <ol className="mt-2 space-y-1.5 list-decimal list-inside text-sm text-slate-800 leading-relaxed">
                      {data.aimsAndObjectives.courseAims.map((aim, idx) => (
                        <li key={idx}>{aim}</li>
                      ))}
                    </ol>
                  ) : (
                    <p className="mt-2 text-sm text-slate-400">ไม่ระบุในเอกสาร (กด &ldquo;แก้ไขหมวดที่ 2&rdquo; เพื่อเพิ่มเติม)</p>
                  )}
                </div>

                {renderCloManagerPanel(false)}
              </>
            )}
          </div>

          {/* หมวดที่ 3 */}
          <div id="tqf-sec-3" className="scroll-mt-24 pt-8 border-t border-slate-200">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h3 className="text-base font-semibold text-slate-900">หมวดที่ 3 ลักษณะและการดำเนินการ</h3>
              {editingSection !== 'sec3' && (
                <button
                  type="button"
                  onClick={() => setEditingSection('sec3')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>แก้ไขหมวดที่ 3</span>
                </button>
              )}
            </div>
            {editingSection === 'sec3' ? (
              <Section3Editor
                data={data}
                onSave={handleSaveSection}
                onCancel={() => setEditingSection(null)}
              />
            ) : (
              <>
                <dl className="mt-3 border-t border-slate-200">
                  <FieldRow label="3.1 คำอธิบายรายวิชา (ภาษาไทย)" value={data.aimsAndObjectives.courseDescriptionTh} />
                  {data.aimsAndObjectives.courseDescriptionEn && (
                    <FieldRow label="3.1 คำอธิบายรายวิชา (ภาษาอังกฤษ)" value={data.aimsAndObjectives.courseDescriptionEn} />
                  )}
                </dl>
                <div className="mt-4">
                  <div className="text-xs font-medium text-slate-500 mb-2">3.2 จำนวนชั่วโมงที่ใช้ต่อภาคการศึกษา</div>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                          <th className="py-2.5 px-3">บรรยาย</th>
                          <th className="py-2.5 px-3">สอนเสริม</th>
                          <th className="py-2.5 px-3">ฝึกปฏิบัติ / งานภาคสนาม / สหกิจ</th>
                          <th className="py-2.5 px-3">การศึกษาด้วยตนเอง</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="tabular-nums text-slate-900">
                          <td className="py-3 px-3">{data.natureAndOperation.lectureHours || '-'}</td>
                          <td className="py-3 px-3">{data.natureAndOperation.tutorialHours || '-'}</td>
                          <td className="py-3 px-3">{data.natureAndOperation.labOrFieldHours || '-'}</td>
                          <td className="py-3 px-3">{data.natureAndOperation.selfStudyHours || '-'}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                <dl className="mt-3">
                  <FieldRow label="สรุปชั่วโมงรวมต่อภาคการศึกษา" value={data.natureAndOperation.totalHoursText} />
                  <FieldRow
                    label="3.3 จำนวนชั่วโมงต่อสัปดาห์ที่ให้คำปรึกษาแก่นักศึกษาเป็นรายบุคคล"
                    value={data.natureAndOperation.consultationHoursPerWeek}
                  />
                </dl>
              </>
            )}
          </div>

          {/* หมวดที่ 4 */}
          <div id="tqf-sec-4" className="scroll-mt-24 pt-8 border-t border-slate-200">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h3 className="text-base font-semibold text-slate-900">หมวดที่ 4 การพัฒนาผลการเรียนรู้ของนักศึกษา</h3>
              {editingSection !== 'sec4' && (
                <button
                  type="button"
                  onClick={() => setEditingSection('sec4')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>แก้ไขหมวดที่ 4</span>
                </button>
              )}
            </div>
            {editingSection === 'sec4' ? (
              <Section4Editor
                data={data}
                onSave={handleSaveSection}
                onCancel={() => setEditingSection(null)}
              />
            ) : data.learningOutcomesDevelopment.domains.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                ไม่พบรายละเอียดด้านการพัฒนาผลการเรียนรู้ในเอกสาร (กด &ldquo;แก้ไขหมวดที่ 4&rdquo; เพื่อเพิ่มข้อมูล)
              </p>
            ) : (
              <div className="mt-4 space-y-6">
                {data.learningOutcomesDevelopment.domains
                  .filter((d) => matchesQuery(d))
                  .map((domain, idx) => (
                    <div key={idx} className="border border-slate-200 rounded-lg overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-sm font-semibold text-slate-900">
                        {domain.domainName}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
                        <div className="p-4">
                          <div className="text-xs font-medium text-slate-500 mb-2">ผลการเรียนรู้</div>
                          {domain.outcomes.length > 0 ? (
                            <ul className="space-y-1.5 text-sm text-slate-800 leading-relaxed list-disc list-inside">
                              {domain.outcomes.map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xs text-slate-400">ไม่ระบุ</p>
                          )}
                        </div>
                        <div className="p-4">
                          <div className="text-xs font-medium text-slate-500 mb-2">วิธีการสอน</div>
                          {domain.teachingMethods.length > 0 ? (
                            <ul className="space-y-1.5 text-sm text-slate-800 leading-relaxed list-disc list-inside">
                              {domain.teachingMethods.map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xs text-slate-400">ไม่ระบุ</p>
                          )}
                        </div>
                        <div className="p-4">
                          <div className="text-xs font-medium text-slate-500 mb-2">วิธีการประเมินผล</div>
                          {domain.assessmentMethods.length > 0 ? (
                            <ul className="space-y-1.5 text-sm text-slate-800 leading-relaxed list-disc list-inside">
                              {domain.assessmentMethods.map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xs text-slate-400">ไม่ระบุ</p>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* หมวดที่ 5.2 แผนการประเมินผล */}
          <div id="tqf-sec-5-assessment" className="scroll-mt-24 pt-8 border-t border-slate-200 space-y-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3 flex-wrap">
                <h3 className="text-base font-semibold text-slate-900">หมวดที่ 5.2 แผนการประเมินผลการเรียนรู้</h3>
                {data.teachingAndAssessmentPlan.assessmentPlan.length > 0 && (
                  <span className="text-xs font-medium text-slate-600 tabular-nums">
                    รวมสัดส่วนคะแนน: {totalAssessmentPct}%
                  </span>
                )}
              </div>
              {editingSection !== 'sec5_2' && (
                <button
                  type="button"
                  onClick={() => setEditingSection('sec5_2')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>แก้ไขหมวดที่ 5.2</span>
                </button>
              )}
            </div>
            {editingSection === 'sec5_2' ? (
              <Section5AssessmentEditor
                data={data}
                onSave={handleSaveSection}
                onCancel={() => setEditingSection(null)}
              />
            ) : (
              <>
                {filteredAssessment.length === 0 ? (
                  <p className="text-sm text-slate-500">ไม่พบตารางแผนการประเมินผล</p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                          <th className="py-2.5 px-3">ผลการเรียนรู้ที่วัด</th>
                          <th className="py-2.5 px-3">วิธีการประเมิน</th>
                          <th className="py-2.5 px-3 w-36">สัปดาห์ที่ประเมิน</th>
                          <th className="py-2.5 px-3 w-28 text-right whitespace-nowrap">สัดส่วน (%)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredAssessment.map((item, idx) => (
                          <tr key={idx} className="hover:bg-slate-50/60 align-top">
                            <td className="py-2.5 px-3 text-slate-700 leading-relaxed">{item.learningOutcome || '-'}</td>
                            <td className="py-2.5 px-3 text-slate-900 leading-relaxed">{item.assessmentMethod}</td>
                            <td className="py-2.5 px-3 text-slate-700 text-xs tabular-nums">{item.assessmentWeek || '-'}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                              {item.percentageText || (item.percentage !== null ? `${item.percentage}%` : '-')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {data.teachingAndAssessmentPlan.gradingCriteria && (
                  <div>
                    <div className="text-xs font-medium text-slate-500">เกณฑ์การประเมินผล / การตัดเกรด</div>
                    <p className="mt-1 text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                      {data.teachingAndAssessmentPlan.gradingCriteria}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>

          {/* หมวดที่ 6 */}
          <div id="tqf-sec-6" className="scroll-mt-24 pt-8 border-t border-slate-200">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h3 className="text-base font-semibold text-slate-900">หมวดที่ 6 ทรัพยากรประกอบการเรียนการสอน</h3>
              {editingSection !== 'sec6' && (
                <button
                  type="button"
                  onClick={() => setEditingSection('sec6')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>แก้ไขหมวดที่ 6</span>
                </button>
              )}
            </div>
            {editingSection === 'sec6' ? (
              <Section6Editor
                data={data}
                onSave={handleSaveSection}
                onCancel={() => setEditingSection(null)}
              />
            ) : (
              <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-6">
                <div>
                  <h4 className="text-xs font-medium text-slate-500 mb-2">6.1 ตำราและเอกสารหลัก</h4>
                  {data.learningResources.requiredTextbooks.length > 0 ? (
                    <ul className="space-y-1.5 text-sm text-slate-800 list-disc list-inside leading-relaxed">
                      {data.learningResources.requiredTextbooks.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-400">ไม่ระบุ</p>
                  )}
                </div>
                <div>
                  <h4 className="text-xs font-medium text-slate-500 mb-2">6.2 เอกสารและข้อมูลสำคัญ</h4>
                  {data.learningResources.importantDocuments.length > 0 ? (
                    <ul className="space-y-1.5 text-sm text-slate-800 list-disc list-inside leading-relaxed">
                      {data.learningResources.importantDocuments.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-400">ไม่ระบุ</p>
                  )}
                </div>
                <div>
                  <h4 className="text-xs font-medium text-slate-500 mb-2">6.3 เอกสารและข้อมูลแนะนำ</h4>
                  {data.learningResources.recommendedResources.length > 0 ? (
                    <ul className="space-y-1.5 text-sm text-slate-800 list-disc list-inside leading-relaxed">
                      {data.learningResources.recommendedResources.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-400">ไม่ระบุ</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* หมวดที่ 7 */}
          <div id="tqf-sec-7" className="scroll-mt-24 pt-8 border-t border-slate-200">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h3 className="text-base font-semibold text-slate-900">หมวดที่ 7 การประเมินและปรับปรุงการดำเนินการของรายวิชา</h3>
              {editingSection !== 'sec7' && (
                <button
                  type="button"
                  onClick={() => setEditingSection('sec7')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>แก้ไขหมวดที่ 7</span>
                </button>
              )}
            </div>
            {editingSection === 'sec7' ? (
              <Section7Editor
                data={data}
                onSave={handleSaveSection}
                onCancel={() => setEditingSection(null)}
              />
            ) : (
              <dl className="mt-3 border-t border-slate-200">
                <FieldRow
                  label="7.1 กลยุทธ์การประเมินประสิทธิผลของรายวิชาโดยนักศึกษา"
                  value={data.evaluationAndImprovement.studentEvaluationStrategies.join('\n')}
                />
                <FieldRow
                  label="7.2 กลยุทธ์การประเมินการสอน"
                  value={data.evaluationAndImprovement.teachingEvaluationStrategies.join('\n')}
                />
                <FieldRow
                  label="7.3 การปรับปรุงการสอน"
                  value={data.evaluationAndImprovement.teachingImprovement.join('\n')}
                />
                <FieldRow
                  label="7.4 การทวนสอบมาตรฐานผลสัมฤทธิ์ของนักศึกษา"
                  value={data.evaluationAndImprovement.achievementVerification.join('\n')}
                />
                <FieldRow
                  label="7.5 การดำเนินการทบทวนและวางแผนปรับปรุง"
                  value={data.evaluationAndImprovement.reviewAndPlanning.join('\n')}
                />
              </dl>
            )}
          </div>

          {/* ข้อมูลเพิ่มเติม */}
          {data.additionalSections.length > 0 && (
            <div id="tqf-sec-extra" className="scroll-mt-24 pt-8 border-t border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">ข้อมูลเพิ่มเติมอื่น ๆ ที่พบในเอกสาร มคอ.</h3>
              <div className="mt-4 space-y-5">
                {data.additionalSections
                  .filter((sec) => matchesQuery(sec))
                  .map((sec, idx) => (
                    <div key={idx} className="border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
                      <h4 className="text-sm font-semibold text-slate-800">{sec.sectionTitle}</h4>
                      <p className="mt-1.5 text-sm text-slate-700 whitespace-pre-line leading-relaxed">{sec.content}</p>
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
