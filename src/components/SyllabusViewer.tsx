import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  FileSpreadsheet,
  LayoutList,
  ListOrdered,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type {
  ExtraSectionItem,
  SyllabusExtractedData,
  SyllabusGradeScaleItem,
  SyllabusGradingComponent,
  SyllabusRelationshipMapping,
  SyllabusScheduleItem,
  TqfCloItem,
  TqfWeeklyPlanItem,
} from '../types/document';
import { alignSyllabusWithTqfWeeklyLo, findMatchingTqfWeeklyLos } from '../utils/alignWeeklyLo';
import { downloadTextFile, syllabusToMarkdown, syllabusWeeklyToCsv } from '../utils/exportHelpers';

interface SyllabusViewerProps {
  data: SyllabusExtractedData;
  fileName: string;
  tqfWeeklyPlan?: TqfWeeklyPlanItem[];
  tqfClos?: TqfCloItem[];
  onUpdateData?: (updated: SyllabusExtractedData) => void;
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

function parsePctValue(raw: string): { percentage: number | null; percentageText: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { percentage: null, percentageText: '' };
  const numMatch = trimmed.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  const num = numMatch ? Number(numMatch[0]) : Number.NaN;
  if (Number.isFinite(num)) {
    return {
      percentage: num,
      percentageText: trimmed.includes('%') ? trimmed : `${num}%`,
    };
  }
  return { percentage: null, percentageText: trimmed };
}

function linesToArray(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export const SyllabusViewer: React.FC<SyllabusViewerProps> = ({
  data,
  fileName,
  tqfWeeklyPlan,
  tqfClos,
  onUpdateData,
}) => {
  const canEdit = Boolean(onUpdateData);
  const [viewMode, setViewMode] = useState<'structured' | 'json'>('structured');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedJson, setCopiedJson] = useState(false);

  // Course info editing
  const [isEditingCourseInfo, setIsEditingCourseInfo] = useState(false);
  const [draftDocTitle, setDraftDocTitle] = useState('');
  const [draftCourseInfo, setDraftCourseInfo] = useState<SyllabusExtractedData['courseInfo']>(data.courseInfo);

  // Weekly schedule CRUD
  const [editingWeekIdx, setEditingWeekIdx] = useState<number | null>(null);
  const [draftWeek, setDraftWeek] = useState<SyllabusScheduleItem | null>(null);
  const [editSubtopicInput, setEditSubtopicInput] = useState('');
  const [editLoInput, setEditLoInput] = useState('');

  const [isAddingWeek, setIsAddingWeek] = useState(false);
  const [newWeekDraft, setNewWeekDraft] = useState<SyllabusScheduleItem | null>(null);
  const [newSubtopicInput, setNewSubtopicInput] = useState('');
  const [newLoInput, setNewLoInput] = useState('');
  const [lastDeletedWeek, setLastDeletedWeek] = useState<{ index: number; item: SyllabusScheduleItem } | null>(null);

  // Relationship mappings CRUD
  const [editingRelIdx, setEditingRelIdx] = useState<number | null>(null);
  const [draftRel, setDraftRel] = useState<SyllabusRelationshipMapping | null>(null);
  const [isAddingRel, setIsAddingRel] = useState(false);
  const [newRelDraft, setNewRelDraft] = useState<SyllabusRelationshipMapping | null>(null);

  // Grading components CRUD
  const [editingGradeIdx, setEditingGradeIdx] = useState<number | null>(null);
  const [draftGrade, setDraftGrade] = useState<{
    item: string;
    description: string;
    alignedClosText: string;
    dueDateOrWeek: string;
    pctInput: string;
  } | null>(null);
  const [isAddingGrade, setIsAddingGrade] = useState(false);
  const [newGradeDraft, setNewGradeDraft] = useState<{
    item: string;
    description: string;
    alignedClosText: string;
    dueDateOrWeek: string;
    pctInput: string;
  } | null>(null);

  // Grade scale CRUD
  const [editingScaleIdx, setEditingScaleIdx] = useState<number | null>(null);
  const [draftScale, setDraftScale] = useState<SyllabusGradeScaleItem | null>(null);
  const [isAddingScale, setIsAddingScale] = useState(false);
  const [newScaleDraft, setNewScaleDraft] = useState<SyllabusGradeScaleItem | null>(null);

  // Evaluation notes editing
  const [isEditingEvalNotes, setIsEditingEvalNotes] = useState(false);
  const [draftEvalNotes, setDraftEvalNotes] = useState('');

  // Policies editing
  const [isEditingPolicies, setIsEditingPolicies] = useState(false);
  const [draftPolicies, setDraftPolicies] = useState<{
    attendancePolicy: string;
    lateSubmissionPolicy: string;
    academicIntegrityPolicy: string;
    aiAndDevicePolicy: string;
    makeupExamPolicy: string;
    otherPoliciesText: string;
  } | null>(null);

  // Resources editing
  const [isEditingResources, setIsEditingResources] = useState(false);
  const [draftResources, setDraftResources] = useState<{
    requiredTextbooksText: string;
    recommendedReadingsText: string;
    onlinePlatformsText: string;
  } | null>(null);

  // Additional sections CRUD
  const [editingExtraIdx, setEditingExtraIdx] = useState<number | null>(null);
  const [draftExtra, setDraftExtra] = useState<ExtraSectionItem | null>(null);
  const [isAddingExtra, setIsAddingExtra] = useState(false);
  const [newExtraDraft, setNewExtraDraft] = useState<ExtraSectionItem | null>(null);

  const alignedData = useMemo(
    () => alignSyllabusWithTqfWeeklyLo(data, tqfWeeklyPlan),
    [data, tqfWeeklyPlan]
  );

  const query = searchQuery.trim().toLowerCase();

  const matchesQuery = (text: unknown): boolean => {
    if (!query) return true;
    return JSON.stringify(text).toLowerCase().includes(query);
  };

  const totalGradingPct = useMemo(() => {
    return alignedData.gradingAndEvaluation.components.reduce((sum, item) => {
      return sum + (typeof item.percentage === 'number' && !Number.isNaN(item.percentage) ? item.percentage : 0);
    }, 0);
  }, [alignedData.gradingAndEvaluation.components]);

  const scheduleRowsWithAlignment = useMemo(() => {
    return data.weeklySchedule
      .map((row, idx) => {
        const match = findMatchingTqfWeeklyLos(row, idx, tqfWeeklyPlan);
        return { row, idx, alignedLos: match.los, matchedFromTqf: match.matchedFromTqf };
      })
      .filter(({ row, alignedLos }) => !query || matchesQuery({ ...row, learningOutcomes: alignedLos }));
  }, [data.weeklySchedule, tqfWeeklyPlan, query]);

  const gradingRowsWithIndex = useMemo(() => {
    return data.gradingAndEvaluation.components
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => !query || matchesQuery(item));
  }, [data.gradingAndEvaluation.components, query]);

  const relationshipRowsWithIndex = useMemo(() => {
    return (data.relationshipMappings || [])
      .map((rel, idx) => ({ rel, idx }))
      .filter(({ rel }) => !query || matchesQuery(rel));
  }, [data.relationshipMappings, query]);

  const extraSectionsWithIndex = useMemo(() => {
    return data.additionalSections
      .map((sec, idx) => ({ sec, idx }))
      .filter(({ sec }) => !query || matchesQuery(sec));
  }, [data.additionalSections, query]);

  const cloQuickOptions = useMemo(() => {
    return (tqfClos || []).map((c, idx) => {
      const code = c.code?.trim() || `CLO ${idx + 1}`;
      const desc = c.description?.trim() || '';
      return {
        shortCode: code,
        fullText: desc ? `${code}: ${desc}` : code,
      };
    });
  }, [tqfClos]);

  const commitUpdate = (updated: SyllabusExtractedData) => {
    onUpdateData?.(updated);
  };

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(JSON.stringify(alignedData, null, 2));
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 1800);
  };

  // --- Course Info Handlers ---
  const openEditCourseInfo = () => {
    setDraftDocTitle(data.documentTitle || '');
    setDraftCourseInfo({ ...data.courseInfo });
    setIsEditingCourseInfo(true);
  };

  const saveCourseInfo = () => {
    commitUpdate({
      ...data,
      documentTitle: draftDocTitle.trim(),
      courseInfo: {
        ...draftCourseInfo,
        courseCode: draftCourseInfo.courseCode.trim(),
        courseTitleTh: draftCourseInfo.courseTitleTh.trim(),
        courseTitleEn: draftCourseInfo.courseTitleEn.trim(),
        credits: draftCourseInfo.credits.trim(),
        semester: draftCourseInfo.semester.trim(),
        academicYear: draftCourseInfo.academicYear.trim(),
        facultyOrDepartment: draftCourseInfo.facultyOrDepartment.trim(),
        scheduleTime: draftCourseInfo.scheduleTime.trim(),
        classroomOrPlatform: draftCourseInfo.classroomOrPlatform.trim(),
        prerequisites: draftCourseInfo.prerequisites.trim(),
      },
    });
    setIsEditingCourseInfo(false);
  };

  // --- Weekly Schedule CRUD Handlers ---
  const startEditWeek = (idx: number) => {
    const target = data.weeklySchedule[idx];
    if (!target) return;
    const match = findMatchingTqfWeeklyLos(target, idx, tqfWeeklyPlan);
    setIsAddingWeek(false);
    setNewWeekDraft(null);
    setNewSubtopicInput('');
    setNewLoInput('');
    setEditingWeekIdx(idx);
    setDraftWeek({
      ...target,
      subtopics: [...(target.subtopics || [])],
      learningOutcomes: [...match.los],
    });
    setEditSubtopicInput('');
    setEditLoInput('');
  };

  const cancelEditWeek = () => {
    setEditingWeekIdx(null);
    setDraftWeek(null);
    setEditSubtopicInput('');
    setEditLoInput('');
  };

  const addSubtopicToDraft = () => {
    const val = editSubtopicInput.trim();
    if (!val || !draftWeek) return;
    const list = draftWeek.subtopics || [];
    if (!list.includes(val)) {
      setDraftWeek({ ...draftWeek, subtopics: [...list, val] });
    }
    setEditSubtopicInput('');
  };

  const removeSubtopicFromDraft = (sub: string) => {
    if (!draftWeek) return;
    setDraftWeek({
      ...draftWeek,
      subtopics: (draftWeek.subtopics || []).filter((s) => s !== sub),
    });
  };

  const toggleDraftLo = (loText: string) => {
    if (!draftWeek) return;
    const current = draftWeek.learningOutcomes || [];
    const exists = current.includes(loText);
    setDraftWeek({
      ...draftWeek,
      learningOutcomes: exists ? current.filter((l) => l !== loText) : [...current, loText],
      customLearningOutcomes: true,
    });
  };

  const addCustomLoToDraft = () => {
    const val = editLoInput.trim();
    if (!val || !draftWeek) return;
    const current = draftWeek.learningOutcomes || [];
    if (!current.includes(val)) {
      setDraftWeek({
        ...draftWeek,
        learningOutcomes: [...current, val],
        customLearningOutcomes: true,
      });
    }
    setEditLoInput('');
  };

  const resetDraftLoToTqfAuto = () => {
    if (!draftWeek || editingWeekIdx === null) return;
    const autoMatch = findMatchingTqfWeeklyLos(
      { ...draftWeek, customLearningOutcomes: false },
      editingWeekIdx,
      tqfWeeklyPlan
    );
    setDraftWeek({
      ...draftWeek,
      learningOutcomes: autoMatch.los,
      customLearningOutcomes: false,
    });
  };

  const saveEditWeek = () => {
    if (editingWeekIdx === null || !draftWeek) return;
    const pendingSub = editSubtopicInput.trim();
    const baseSubs = draftWeek.subtopics || [];
    const combinedSubs =
      pendingSub && !baseSubs.includes(pendingSub) ? [...baseSubs, pendingSub] : baseSubs;

    const pendingLo = editLoInput.trim();
    const baseLos = draftWeek.learningOutcomes || [];
    const combinedLos =
      pendingLo && !baseLos.includes(pendingLo) ? [...baseLos, pendingLo] : baseLos;

    const nextSchedule = [...data.weeklySchedule];
    nextSchedule[editingWeekIdx] = {
      ...draftWeek,
      week: draftWeek.week.trim() || `สัปดาห์ที่ ${editingWeekIdx + 1}`,
      dateRange: draftWeek.dateRange.trim(),
      topics: draftWeek.topics.trim(),
      subtopics: combinedSubs.map((s) => s.trim()).filter(Boolean),
      learningOutcomes: combinedLos.map((l) => l.trim()).filter(Boolean),
      customLearningOutcomes:
        draftWeek.customLearningOutcomes === true || Boolean(pendingLo) ? true : undefined,
      activitiesOrAssignments: draftWeek.activitiesOrAssignments.trim(),
      readings: draftWeek.readings.trim(),
      instructor: draftWeek.instructor.trim(),
    };
    commitUpdate({ ...data, weeklySchedule: nextSchedule });
    cancelEditWeek();
  };

  const openAddWeekForm = () => {
    cancelEditWeek();
    const nextNumber = data.weeklySchedule.length + 1;
    const defaultInstructor =
      data.weeklySchedule[data.weeklySchedule.length - 1]?.instructor ||
      data.instructors[0]?.name ||
      '';
    setNewWeekDraft({
      week: `สัปดาห์ที่ ${nextNumber}`,
      dateRange: '',
      topics: '',
      subtopics: [],
      learningOutcomes: [],
      activitiesOrAssignments: '',
      readings: '',
      instructor: defaultInstructor,
    });
    setNewSubtopicInput('');
    setNewLoInput('');
    setIsAddingWeek(true);
  };

  const cancelAddWeekForm = () => {
    setIsAddingWeek(false);
    setNewWeekDraft(null);
    setNewSubtopicInput('');
    setNewLoInput('');
  };

  const addSubtopicToNewWeek = () => {
    const val = newSubtopicInput.trim();
    if (!val || !newWeekDraft) return;
    const list = newWeekDraft.subtopics || [];
    if (!list.includes(val)) {
      setNewWeekDraft({ ...newWeekDraft, subtopics: [...list, val] });
    }
    setNewSubtopicInput('');
  };

  const removeSubtopicFromNewWeek = (sub: string) => {
    if (!newWeekDraft) return;
    setNewWeekDraft({
      ...newWeekDraft,
      subtopics: (newWeekDraft.subtopics || []).filter((s) => s !== sub),
    });
  };

  const toggleNewWeekLo = (loText: string) => {
    if (!newWeekDraft) return;
    const current = newWeekDraft.learningOutcomes || [];
    const exists = current.includes(loText);
    setNewWeekDraft({
      ...newWeekDraft,
      learningOutcomes: exists ? current.filter((l) => l !== loText) : [...current, loText],
      customLearningOutcomes: true,
    });
  };

  const addCustomLoToNewWeek = () => {
    const val = newLoInput.trim();
    if (!val || !newWeekDraft) return;
    const current = newWeekDraft.learningOutcomes || [];
    if (!current.includes(val)) {
      setNewWeekDraft({
        ...newWeekDraft,
        learningOutcomes: [...current, val],
        customLearningOutcomes: true,
      });
    }
    setNewLoInput('');
  };

  const saveNewWeek = () => {
    if (!newWeekDraft) return;
    const pendingSub = newSubtopicInput.trim();
    const baseSubs = newWeekDraft.subtopics || [];
    const combinedSubs =
      pendingSub && !baseSubs.includes(pendingSub) ? [...baseSubs, pendingSub] : baseSubs;

    const pendingLo = newLoInput.trim();
    const baseLos = newWeekDraft.learningOutcomes || [];
    const combinedLos =
      pendingLo && !baseLos.includes(pendingLo) ? [...baseLos, pendingLo] : baseLos;
    const cleanedLos = combinedLos.map((l) => l.trim()).filter(Boolean);

    const nextItem: SyllabusScheduleItem = {
      week: newWeekDraft.week.trim() || `สัปดาห์ที่ ${data.weeklySchedule.length + 1}`,
      dateRange: newWeekDraft.dateRange.trim(),
      topics: newWeekDraft.topics.trim(),
      subtopics: combinedSubs.map((s) => s.trim()).filter(Boolean),
      learningOutcomes: cleanedLos,
      ...(cleanedLos.length > 0 ? { customLearningOutcomes: true } : {}),
      activitiesOrAssignments: newWeekDraft.activitiesOrAssignments.trim(),
      readings: newWeekDraft.readings.trim(),
      instructor: newWeekDraft.instructor.trim(),
    };
    commitUpdate({
      ...data,
      weeklySchedule: [...data.weeklySchedule, nextItem],
    });
    cancelAddWeekForm();
  };

  const handleDeleteWeek = (idx: number) => {
    const target = data.weeklySchedule[idx];
    if (!target) return;
    if (editingWeekIdx === idx) cancelEditWeek();
    else if (editingWeekIdx !== null && editingWeekIdx > idx) setEditingWeekIdx(editingWeekIdx - 1);

    setLastDeletedWeek({ index: idx, item: target });
    commitUpdate({
      ...data,
      weeklySchedule: data.weeklySchedule.filter((_, i) => i !== idx),
    });
  };

  const handleUndoDeleteWeek = () => {
    if (!lastDeletedWeek) return;
    const next = [...data.weeklySchedule];
    const insertAt = Math.min(lastDeletedWeek.index, next.length);
    next.splice(insertAt, 0, lastDeletedWeek.item);
    commitUpdate({ ...data, weeklySchedule: next });
    setLastDeletedWeek(null);
  };

  const handleRenumberWeeks = () => {
    cancelEditWeek();
    const renumbered = data.weeklySchedule.map((item, idx) => ({
      ...item,
      week: `สัปดาห์ที่ ${idx + 1}`,
    }));
    commitUpdate({ ...data, weeklySchedule: renumbered });
  };

  // --- Relationship Mappings CRUD ---
  const openAddRel = () => {
    setEditingRelIdx(null);
    setDraftRel(null);
    setNewRelDraft({
      cloCode: '',
      ploCode: '',
      relatedWeeks: '',
      teachingStrategies: '',
      assessmentItems: '',
      weightPercentage: '',
    });
    setIsAddingRel(true);
  };

  const saveNewRel = () => {
    if (!newRelDraft) return;
    const cleaned: SyllabusRelationshipMapping = {
      cloCode: newRelDraft.cloCode.trim(),
      ploCode: newRelDraft.ploCode.trim(),
      relatedWeeks: newRelDraft.relatedWeeks.trim(),
      teachingStrategies: newRelDraft.teachingStrategies.trim(),
      assessmentItems: newRelDraft.assessmentItems.trim(),
      weightPercentage: newRelDraft.weightPercentage.trim(),
    };
    commitUpdate({
      ...data,
      relationshipMappings: [...(data.relationshipMappings || []), cleaned],
    });
    setIsAddingRel(false);
    setNewRelDraft(null);
  };

  const startEditRel = (idx: number) => {
    const target = (data.relationshipMappings || [])[idx];
    if (!target) return;
    setIsAddingRel(false);
    setNewRelDraft(null);
    setEditingRelIdx(idx);
    setDraftRel({ ...target });
  };

  const saveEditRel = () => {
    if (editingRelIdx === null || !draftRel) return;
    const next = [...(data.relationshipMappings || [])];
    next[editingRelIdx] = {
      cloCode: draftRel.cloCode.trim(),
      ploCode: draftRel.ploCode.trim(),
      relatedWeeks: draftRel.relatedWeeks.trim(),
      teachingStrategies: draftRel.teachingStrategies.trim(),
      assessmentItems: draftRel.assessmentItems.trim(),
      weightPercentage: draftRel.weightPercentage.trim(),
    };
    commitUpdate({ ...data, relationshipMappings: next });
    setEditingRelIdx(null);
    setDraftRel(null);
  };

  const deleteRel = (idx: number) => {
    if (editingRelIdx === idx) {
      setEditingRelIdx(null);
      setDraftRel(null);
    }
    commitUpdate({
      ...data,
      relationshipMappings: (data.relationshipMappings || []).filter((_, i) => i !== idx),
    });
  };

  // --- Grading Components CRUD ---
  const openAddGrade = () => {
    setEditingGradeIdx(null);
    setDraftGrade(null);
    setNewGradeDraft({
      item: '',
      description: '',
      alignedClosText: '',
      dueDateOrWeek: '',
      pctInput: '',
    });
    setIsAddingGrade(true);
  };

  const saveNewGrade = () => {
    if (!newGradeDraft) return;
    const { percentage, percentageText } = parsePctValue(newGradeDraft.pctInput);
    const nextItem: SyllabusGradingComponent = {
      item: newGradeDraft.item.trim(),
      description: newGradeDraft.description.trim(),
      alignedClos: newGradeDraft.alignedClosText
        .split(/[,،]+/)
        .map((s) => s.trim())
        .filter(Boolean),
      dueDateOrWeek: newGradeDraft.dueDateOrWeek.trim(),
      percentage,
      percentageText,
    };
    commitUpdate({
      ...data,
      gradingAndEvaluation: {
        ...data.gradingAndEvaluation,
        components: [...data.gradingAndEvaluation.components, nextItem],
      },
    });
    setIsAddingGrade(false);
    setNewGradeDraft(null);
  };

  const startEditGrade = (idx: number) => {
    const target = data.gradingAndEvaluation.components[idx];
    if (!target) return;
    setIsAddingGrade(false);
    setNewGradeDraft(null);
    setEditingGradeIdx(idx);
    setDraftGrade({
      item: target.item || '',
      description: target.description || '',
      alignedClosText: (target.alignedClos || []).join(', '),
      dueDateOrWeek: target.dueDateOrWeek || '',
      pctInput: target.percentageText || (target.percentage !== null ? `${target.percentage}%` : ''),
    });
  };

  const saveEditGrade = () => {
    if (editingGradeIdx === null || !draftGrade) return;
    const { percentage, percentageText } = parsePctValue(draftGrade.pctInput);
    const next = [...data.gradingAndEvaluation.components];
    next[editingGradeIdx] = {
      item: draftGrade.item.trim(),
      description: draftGrade.description.trim(),
      alignedClos: draftGrade.alignedClosText
        .split(/[,،]+/)
        .map((s) => s.trim())
        .filter(Boolean),
      dueDateOrWeek: draftGrade.dueDateOrWeek.trim(),
      percentage,
      percentageText,
    };
    commitUpdate({
      ...data,
      gradingAndEvaluation: {
        ...data.gradingAndEvaluation,
        components: next,
      },
    });
    setEditingGradeIdx(null);
    setDraftGrade(null);
  };

  const deleteGrade = (idx: number) => {
    if (editingGradeIdx === idx) {
      setEditingGradeIdx(null);
      setDraftGrade(null);
    }
    commitUpdate({
      ...data,
      gradingAndEvaluation: {
        ...data.gradingAndEvaluation,
        components: data.gradingAndEvaluation.components.filter((_, i) => i !== idx),
      },
    });
  };

  // --- Grade Scale CRUD ---
  const openAddScale = () => {
    setEditingScaleIdx(null);
    setDraftScale(null);
    setNewScaleDraft({ grade: '', scoreRange: '', description: '' });
    setIsAddingScale(true);
  };

  const saveNewScale = () => {
    if (!newScaleDraft) return;
    commitUpdate({
      ...data,
      gradingAndEvaluation: {
        ...data.gradingAndEvaluation,
        gradeScale: [
          ...data.gradingAndEvaluation.gradeScale,
          {
            grade: newScaleDraft.grade.trim(),
            scoreRange: newScaleDraft.scoreRange.trim(),
            description: newScaleDraft.description.trim(),
          },
        ],
      },
    });
    setIsAddingScale(false);
    setNewScaleDraft(null);
  };

  const startEditScale = (idx: number) => {
    const target = data.gradingAndEvaluation.gradeScale[idx];
    if (!target) return;
    setIsAddingScale(false);
    setNewScaleDraft(null);
    setEditingScaleIdx(idx);
    setDraftScale({ ...target });
  };

  const saveEditScale = () => {
    if (editingScaleIdx === null || !draftScale) return;
    const next = [...data.gradingAndEvaluation.gradeScale];
    next[editingScaleIdx] = {
      grade: draftScale.grade.trim(),
      scoreRange: draftScale.scoreRange.trim(),
      description: draftScale.description.trim(),
    };
    commitUpdate({
      ...data,
      gradingAndEvaluation: {
        ...data.gradingAndEvaluation,
        gradeScale: next,
      },
    });
    setEditingScaleIdx(null);
    setDraftScale(null);
  };

  const deleteScale = (idx: number) => {
    if (editingScaleIdx === idx) {
      setEditingScaleIdx(null);
      setDraftScale(null);
    }
    commitUpdate({
      ...data,
      gradingAndEvaluation: {
        ...data.gradingAndEvaluation,
        gradeScale: data.gradingAndEvaluation.gradeScale.filter((_, i) => i !== idx),
      },
    });
  };

  // --- Evaluation Notes ---
  const openEditEvalNotes = () => {
    setDraftEvalNotes(data.gradingAndEvaluation.evaluationNotes || '');
    setIsEditingEvalNotes(true);
  };

  const saveEvalNotes = () => {
    commitUpdate({
      ...data,
      gradingAndEvaluation: {
        ...data.gradingAndEvaluation,
        evaluationNotes: draftEvalNotes.trim(),
      },
    });
    setIsEditingEvalNotes(false);
  };

  // --- Policies ---
  const openEditPolicies = () => {
    setDraftPolicies({
      attendancePolicy: data.coursePolicies.attendancePolicy || '',
      lateSubmissionPolicy: data.coursePolicies.lateSubmissionPolicy || '',
      academicIntegrityPolicy: data.coursePolicies.academicIntegrityPolicy || '',
      aiAndDevicePolicy: data.coursePolicies.aiAndDevicePolicy || '',
      makeupExamPolicy: data.coursePolicies.makeupExamPolicy || '',
      otherPoliciesText: (data.coursePolicies.otherPolicies || []).join('\n'),
    });
    setIsEditingPolicies(true);
  };

  const savePolicies = () => {
    if (!draftPolicies) return;
    commitUpdate({
      ...data,
      coursePolicies: {
        attendancePolicy: draftPolicies.attendancePolicy.trim(),
        lateSubmissionPolicy: draftPolicies.lateSubmissionPolicy.trim(),
        academicIntegrityPolicy: draftPolicies.academicIntegrityPolicy.trim(),
        aiAndDevicePolicy: draftPolicies.aiAndDevicePolicy.trim(),
        makeupExamPolicy: draftPolicies.makeupExamPolicy.trim(),
        otherPolicies: linesToArray(draftPolicies.otherPoliciesText),
      },
    });
    setIsEditingPolicies(false);
    setDraftPolicies(null);
  };

  // --- Resources ---
  const openEditResources = () => {
    setDraftResources({
      requiredTextbooksText: (data.materialsAndResources.requiredTextbooks || []).join('\n'),
      recommendedReadingsText: (data.materialsAndResources.recommendedReadings || []).join('\n'),
      onlinePlatformsText: (data.materialsAndResources.onlinePlatformsAndTools || []).join('\n'),
    });
    setIsEditingResources(true);
  };

  const saveResources = () => {
    if (!draftResources) return;
    commitUpdate({
      ...data,
      materialsAndResources: {
        requiredTextbooks: linesToArray(draftResources.requiredTextbooksText),
        recommendedReadings: linesToArray(draftResources.recommendedReadingsText),
        onlinePlatformsAndTools: linesToArray(draftResources.onlinePlatformsText),
      },
    });
    setIsEditingResources(false);
    setDraftResources(null);
  };

  // --- Additional Sections CRUD ---
  const openAddExtra = () => {
    setEditingExtraIdx(null);
    setDraftExtra(null);
    setNewExtraDraft({ sectionTitle: '', content: '' });
    setIsAddingExtra(true);
  };

  const saveNewExtra = () => {
    if (!newExtraDraft) return;
    const title = newExtraDraft.sectionTitle.trim();
    const content = newExtraDraft.content.trim();
    if (!title && !content) {
      setIsAddingExtra(false);
      setNewExtraDraft(null);
      return;
    }
    commitUpdate({
      ...data,
      additionalSections: [...data.additionalSections, { sectionTitle: title || 'ข้อมูลเพิ่มเติม', content }],
    });
    setIsAddingExtra(false);
    setNewExtraDraft(null);
  };

  const startEditExtra = (idx: number) => {
    const target = data.additionalSections[idx];
    if (!target) return;
    setIsAddingExtra(false);
    setNewExtraDraft(null);
    setEditingExtraIdx(idx);
    setDraftExtra({ ...target });
  };

  const saveEditExtra = () => {
    if (editingExtraIdx === null || !draftExtra) return;
    const next = [...data.additionalSections];
    next[editingExtraIdx] = {
      sectionTitle: draftExtra.sectionTitle.trim() || 'ข้อมูลเพิ่มเติม',
      content: draftExtra.content.trim(),
    };
    commitUpdate({ ...data, additionalSections: next });
    setEditingExtraIdx(null);
    setDraftExtra(null);
  };

  const deleteExtra = (idx: number) => {
    if (editingExtraIdx === idx) {
      setEditingExtraIdx(null);
      setDraftExtra(null);
    }
    commitUpdate({
      ...data,
      additionalSections: data.additionalSections.filter((_, i) => i !== idx),
    });
  };

  const baseName = fileName.replace(/\.[^/.]+$/, '') || 'syllabus_extracted';

  return (
    <section aria-label="ข้อมูลที่สกัดจากคอร์สซิลลาบัส" className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Toolbar */}
      <div className="px-6 py-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-2 flex-wrap">
            <span>{data.documentTitle || 'ประมวลรายวิชา (Course Syllabus)'}</span>
            {data.courseInfo.facultyOrDepartment && (
              <>
                <span aria-hidden="true">·</span>
                <span>{data.courseInfo.facultyOrDepartment}</span>
              </>
            )}
            {(data.courseInfo.semester || data.courseInfo.academicYear) && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {[data.courseInfo.semester, data.courseInfo.academicYear].filter(Boolean).join(' / ')}
                </span>
              </>
            )}
          </div>
          <h2 className="mt-1 text-xl font-semibold text-slate-900 leading-snug">
            {data.courseInfo.courseCode ? (
              <span className="font-mono tabular-nums mr-2 text-blue-800">{data.courseInfo.courseCode}</span>
            ) : null}
            <span>{data.courseInfo.courseTitleTh || data.courseInfo.courseTitleEn || fileName}</span>
          </h2>
          {data.courseInfo.courseTitleEn && data.courseInfo.courseTitleTh && (
            <p className="mt-0.5 text-sm text-slate-600">{data.courseInfo.courseTitleEn}</p>
          )}
          {data.extractionSummary && (
            <p className="mt-2 text-xs text-slate-600 leading-relaxed max-w-3xl">{data.extractionSummary}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canEdit && viewMode === 'structured' && (
            <button
              type="button"
              onClick={openEditCourseInfo}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>แก้ไขข้อมูลรายวิชา</span>
            </button>
          )}

          <div className="flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('structured')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'structured' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>ข้อมูลจัดหมวดหมู่</span>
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
            onClick={() => downloadTextFile(JSON.stringify(alignedData, null, 2), `${baseName}_syllabus.json`, 'application/json')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>JSON</span>
          </button>

          <button
            type="button"
            onClick={() => downloadTextFile(syllabusToMarkdown(alignedData), `${baseName}_syllabus.md`, 'text/markdown;charset=utf-8')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Markdown</span>
          </button>

          {alignedData.weeklySchedule.length > 0 && (
            <button
              type="button"
              onClick={() => downloadTextFile(syllabusWeeklyToCsv(alignedData), `${baseName}_schedule.csv`, 'text/csv;charset=utf-8')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>CSV ตารางเรียน</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation & Search */}
      {viewMode === 'structured' && (
        <div className="px-6 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <nav className="flex items-center gap-4 overflow-x-auto text-xs font-medium text-slate-600 py-1">
            <a href="#syl-relationships" className="text-blue-800 font-semibold hover:text-blue-900 whitespace-nowrap shrink-0">ความสัมพันธ์ (CLO–ประเมินผล)</a>
            <a href="#syl-schedule" className="hover:text-blue-800 whitespace-nowrap shrink-0">3. แผนการเรียนรายสัปดาห์</a>
            <a href="#syl-grading" className="hover:text-blue-800 whitespace-nowrap shrink-0">4. สัดส่วนคะแนน & เกณฑ์เกรด</a>
            <a href="#syl-policies" className="hover:text-blue-800 whitespace-nowrap shrink-0">5. นโยบายรายวิชา</a>
            <a href="#syl-resources" className="hover:text-blue-800 whitespace-nowrap shrink-0">6. ตำรา & แหล่งเรียนรู้</a>
            <a href="#syl-extra" className="hover:text-blue-800 whitespace-nowrap shrink-0">ข้อมูลเพิ่มเติม</a>
          </nav>

          <div className="relative w-full md:w-72 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาคำสำคัญในซิลลาบัส..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>
        </div>
      )}

      {viewMode === 'json' ? (
        <div className="p-6 bg-slate-950 text-slate-100 overflow-x-auto">
          <pre className="text-xs font-mono leading-relaxed">{JSON.stringify(alignedData, null, 2)}</pre>
        </div>
      ) : (
        <div className="p-6 md:p-8 space-y-10">
          {/* Course Info Inline Editor */}
          {isEditingCourseInfo && (
            <div className="border border-blue-300 bg-blue-50/35 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-900">แก้ไขข้อมูลทั่วไปของ Course Schedule</h3>
                <button
                  type="button"
                  onClick={() => setIsEditingCourseInfo(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="ปิดฟอร์มแก้ไขข้อมูลรายวิชา"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
                <div className="md:col-span-4 space-y-1">
                  <label className="block text-xs font-medium text-slate-600">ชื่อเอกสาร</label>
                  <input
                    type="text"
                    value={draftDocTitle}
                    onChange={(e) => setDraftDocTitle(e.target.value)}
                    placeholder="Course Schedule / ประมวลรายวิชา"
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div className="md:col-span-3 space-y-1">
                  <label className="block text-xs font-medium text-slate-600">รหัสวิชา</label>
                  <input
                    type="text"
                    value={draftCourseInfo.courseCode}
                    onChange={(e) => setDraftCourseInfo({ ...draftCourseInfo, courseCode: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div className="md:col-span-2 space-y-1">
                  <label className="block text-xs font-medium text-slate-600">หน่วยกิต</label>
                  <input
                    type="text"
                    value={draftCourseInfo.credits}
                    onChange={(e) => setDraftCourseInfo({ ...draftCourseInfo, credits: e.target.value })}
                    placeholder="3 (3-0-6)"
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div className="md:col-span-3 space-y-1">
                  <label className="block text-xs font-medium text-slate-600">ภาคเรียน / ปีการศึกษา</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={draftCourseInfo.semester}
                      onChange={(e) => setDraftCourseInfo({ ...draftCourseInfo, semester: e.target.value })}
                      placeholder="1"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                    <input
                      type="text"
                      value={draftCourseInfo.academicYear}
                      onChange={(e) => setDraftCourseInfo({ ...draftCourseInfo, academicYear: e.target.value })}
                      placeholder="2568"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                </div>
                <div className="md:col-span-6 space-y-1">
                  <label className="block text-xs font-medium text-slate-600">ชื่อวิชา (ภาษาไทย)</label>
                  <input
                    type="text"
                    value={draftCourseInfo.courseTitleTh}
                    onChange={(e) => setDraftCourseInfo({ ...draftCourseInfo, courseTitleTh: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div className="md:col-span-6 space-y-1">
                  <label className="block text-xs font-medium text-slate-600">ชื่อวิชา (ภาษาอังกฤษ)</label>
                  <input
                    type="text"
                    value={draftCourseInfo.courseTitleEn}
                    onChange={(e) => setDraftCourseInfo({ ...draftCourseInfo, courseTitleEn: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div className="md:col-span-4 space-y-1">
                  <label className="block text-xs font-medium text-slate-600">คณะ / สาขาวิชา</label>
                  <input
                    type="text"
                    value={draftCourseInfo.facultyOrDepartment}
                    onChange={(e) => setDraftCourseInfo({ ...draftCourseInfo, facultyOrDepartment: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div className="md:col-span-4 space-y-1">
                  <label className="block text-xs font-medium text-slate-600">วัน-เวลาเรียน</label>
                  <input
                    type="text"
                    value={draftCourseInfo.scheduleTime}
                    onChange={(e) => setDraftCourseInfo({ ...draftCourseInfo, scheduleTime: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div className="md:col-span-4 space-y-1">
                  <label className="block text-xs font-medium text-slate-600">ห้องเรียน / แพลตฟอร์ม</label>
                  <input
                    type="text"
                    value={draftCourseInfo.classroomOrPlatform}
                    onChange={(e) => setDraftCourseInfo({ ...draftCourseInfo, classroomOrPlatform: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-blue-200/70">
                <button
                  type="button"
                  onClick={() => setIsEditingCourseInfo(false)}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={saveCourseInfo}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>บันทึกข้อมูลรายวิชา</span>
                </button>
              </div>
            </div>
          )}

          {/* Quick numeric summary strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-6 border-b border-slate-200">
            <div>
              <div className="text-xs text-slate-500">หน่วยกิต</div>
              <div className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                {data.courseInfo.credits || '-'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">จำนวนผู้สอน</div>
              <div className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                {data.instructors.length} ท่าน
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">หัวข้อแผนการเรียน</div>
              <div className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                {data.weeklySchedule.length} สัปดาห์
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">คะแนนรวมที่สกัดได้</div>
              <div className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                {data.gradingAndEvaluation.components.length > 0 ? `${totalGradingPct}%` : '-'}
              </div>
            </div>
          </div>

          {/* ตารางความสัมพันธ์เชิงโครงสร้าง (Course Alignment & Relationships) */}
          <div id="syl-relationships" className="scroll-mt-24 space-y-3">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  ตารางความสัมพันธ์ของรายวิชา (CLO ↔ PLO ↔ สัปดาห์ ↔ วิธีสอน ↔ การประเมินผล)
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  แสดงความเชื่อมโยงระหว่างผลลัพธ์การเรียนรู้ของรายวิชากับมาตรฐานหลักสูตร แผนการสอนรายสัปดาห์ กิจกรรมการเรียนรู้ และรายการประเมินผล
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {relationshipRowsWithIndex.length > 0 && (
                  <span className="text-xs font-medium text-slate-600 tabular-nums">
                    {relationshipRowsWithIndex.length} ความสัมพันธ์
                  </span>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={openAddRel}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มความสัมพันธ์</span>
                  </button>
                )}
              </div>
            </div>

            {isAddingRel && newRelDraft && (
              <div className="border border-blue-300 bg-blue-50/35 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-900">เพิ่มรายการความสัมพันธ์ใหม่</h4>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingRel(false);
                      setNewRelDraft(null);
                    }}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="ปิดฟอร์ม"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-3 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">CLO / LO</label>
                    <input
                      type="text"
                      value={newRelDraft.cloCode}
                      onChange={(e) => setNewRelDraft({ ...newRelDraft, cloCode: e.target.value })}
                      placeholder="เช่น CLO1"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="sm:col-span-3 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">เชื่อมโยง PLO</label>
                    <input
                      type="text"
                      value={newRelDraft.ploCode}
                      onChange={(e) => setNewRelDraft({ ...newRelDraft, ploCode: e.target.value })}
                      placeholder="เช่น PLO1"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="sm:col-span-4 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">สัปดาห์ที่เกี่ยวข้อง</label>
                    <input
                      type="text"
                      value={newRelDraft.relatedWeeks}
                      onChange={(e) => setNewRelDraft({ ...newRelDraft, relatedWeeks: e.target.value })}
                      placeholder="เช่น สัปดาห์ที่ 1–4"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">น้ำหนัก (%)</label>
                    <input
                      type="text"
                      value={newRelDraft.weightPercentage}
                      onChange={(e) => setNewRelDraft({ ...newRelDraft, weightPercentage: e.target.value })}
                      placeholder="20%"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="sm:col-span-6 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">กิจกรรมการสอน / การเรียนรู้</label>
                    <textarea
                      rows={2}
                      value={newRelDraft.teachingStrategies}
                      onChange={(e) => setNewRelDraft({ ...newRelDraft, teachingStrategies: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="sm:col-span-6 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">รายการวัดและประเมินผล</label>
                    <textarea
                      rows={2}
                      value={newRelDraft.assessmentItems}
                      onChange={(e) => setNewRelDraft({ ...newRelDraft, assessmentItems: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingRel(false);
                      setNewRelDraft(null);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={saveNewRel}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>บันทึก</span>
                  </button>
                </div>
              </div>
            )}

            {relationshipRowsWithIndex.length === 0 ? (
              <p className="text-sm text-slate-500">ไม่พบข้อมูลตารางความสัมพันธ์ในเอกสารนี้</p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                      <th className="py-2.5 px-3 w-24 whitespace-nowrap">CLO / LO</th>
                      <th className="py-2.5 px-3 w-28 whitespace-nowrap">เชื่อมโยง PLO</th>
                      <th className="py-2.5 px-3 w-40">สัปดาห์ที่เกี่ยวข้อง</th>
                      <th className="py-2.5 px-3">กิจกรรมการสอน / การเรียนรู้</th>
                      <th className="py-2.5 px-3">รายการวัดและประเมินผล</th>
                      <th className="py-2.5 px-3 w-28 text-right whitespace-nowrap">น้ำหนัก (%)</th>
                      {canEdit && <th className="py-2.5 px-3 w-28 text-right whitespace-nowrap">จัดการ</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {relationshipRowsWithIndex.map(({ rel, idx }) => {
                      if (canEdit && editingRelIdx === idx && draftRel) {
                        return (
                          <tr key={idx} className="bg-blue-50/35 align-top">
                            <td className="p-2.5">
                              <input
                                type="text"
                                value={draftRel.cloCode}
                                onChange={(e) => setDraftRel({ ...draftRel, cloCode: e.target.value })}
                                className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                type="text"
                                value={draftRel.ploCode}
                                onChange={(e) => setDraftRel({ ...draftRel, ploCode: e.target.value })}
                                className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                type="text"
                                value={draftRel.relatedWeeks}
                                onChange={(e) => setDraftRel({ ...draftRel, relatedWeeks: e.target.value })}
                                className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                              />
                            </td>
                            <td className="p-2.5">
                              <textarea
                                rows={2}
                                value={draftRel.teachingStrategies}
                                onChange={(e) => setDraftRel({ ...draftRel, teachingStrategies: e.target.value })}
                                className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                              />
                            </td>
                            <td className="p-2.5">
                              <textarea
                                rows={2}
                                value={draftRel.assessmentItems}
                                onChange={(e) => setDraftRel({ ...draftRel, assessmentItems: e.target.value })}
                                className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                type="text"
                                value={draftRel.weightPercentage}
                                onChange={(e) => setDraftRel({ ...draftRel, weightPercentage: e.target.value })}
                                className="w-full px-2 py-1 text-xs font-mono text-right bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                              />
                            </td>
                            <td className="p-2.5 text-right">
                              <div className="flex flex-col gap-1 items-end">
                                <button
                                  type="button"
                                  onClick={saveEditRel}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 whitespace-nowrap cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>บันทึก</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingRelIdx(null);
                                    setDraftRel(null);
                                  }}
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
                            {rel.cloCode || '-'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                            {rel.ploCode || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-700 tabular-nums">
                            {rel.relatedWeeks || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-800 leading-relaxed whitespace-pre-line">
                            {rel.teachingStrategies || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-800 leading-relaxed whitespace-pre-line">
                            {rel.assessmentItems || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {rel.weightPercentage || '-'}
                          </td>
                          {canEdit && (
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => startEditRel(idx)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>แก้ไข</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteRel(idx)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>ลบ</span>
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 3. ตารางเรียนรายสัปดาห์ */}
          <div id="syl-schedule" className="scroll-mt-24 pt-8 border-t border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">3. แผนการเรียนและหัวข้อรายสัปดาห์</h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  {canEdit
                    ? 'สามารถเพิ่ม ลบ หรือแก้ไขรายละเอียดแต่ละสัปดาห์ (วันที่ หัวข้อ หัวข้อย่อย LO/CLO กิจกรรม เอกสารอ่านประกอบ และผู้สอน) ได้โดยตรง'
                    : tqfWeeklyPlan && tqfWeeklyPlan.length > 0
                      ? 'ช่อง LO / CLO ที่สอดคล้อง เชื่อมโยงกับ LO ประจำสัปดาห์จากขั้นตอนที่ 1 โดยอัตโนมัติ'
                      : 'แผนการจัดการเรียนรู้รายสัปดาห์จาก Course Schedule'}
                </p>
              </div>
              {canEdit && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {data.weeklySchedule.length > 0 && (
                    <button
                      type="button"
                      onClick={handleRenumberWeeks}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      title="จัดเลขลำดับสัปดาห์ที่ 1 ถึงสัปดาห์สุดท้ายใหม่"
                    >
                      <ListOrdered className="w-3.5 h-3.5" />
                      <span>เรียงเลขสัปดาห์ 1–{data.weeklySchedule.length}</span>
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
              )}
            </div>

            {/* Add New Week Inline Form */}
            {canEdit && isAddingWeek && newWeekDraft && (
              <div className="border border-blue-300 bg-blue-50/35 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-sm font-semibold text-slate-900">เพิ่มสัปดาห์ใหม่ใน Course Schedule</h4>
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
                    <label className="block text-xs font-medium text-slate-600">สัปดาห์</label>
                    <input
                      type="text"
                      value={newWeekDraft.week}
                      onChange={(e) => setNewWeekDraft({ ...newWeekDraft, week: e.target.value })}
                      placeholder="เช่น สัปดาห์ที่ 16"
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="md:col-span-3 space-y-1">
                    <label className="block text-xs font-medium text-slate-600">วันที่ / ช่วงวันที่</label>
                    <input
                      type="text"
                      value={newWeekDraft.dateRange}
                      onChange={(e) => setNewWeekDraft({ ...newWeekDraft, dateRange: e.target.value })}
                      placeholder="เช่น 12 ส.ค. 2568"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="md:col-span-6 space-y-1">
                    <label className="block text-xs font-medium text-slate-600">ผู้สอนประจำสัปดาห์</label>
                    <input
                      type="text"
                      value={newWeekDraft.instructor}
                      onChange={(e) => setNewWeekDraft({ ...newWeekDraft, instructor: e.target.value })}
                      placeholder="ชื่ออาจารย์ผู้สอน"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>

                  <div className="md:col-span-6 space-y-1">
                    <label className="block text-xs font-medium text-slate-600">หัวข้อการสอน</label>
                    <textarea
                      rows={3}
                      value={newWeekDraft.topics}
                      onChange={(e) => setNewWeekDraft({ ...newWeekDraft, topics: e.target.value })}
                      placeholder="ระบุหัวข้อหลักประจำสัปดาห์..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                    />
                  </div>

                  <div className="md:col-span-6 space-y-1">
                    <label className="block text-xs font-medium text-slate-600">กิจกรรม / งาน / การประเมิน</label>
                    <textarea
                      rows={3}
                      value={newWeekDraft.activitiesOrAssignments}
                      onChange={(e) =>
                        setNewWeekDraft({ ...newWeekDraft, activitiesOrAssignments: e.target.value })
                      }
                      placeholder="บรรยาย / กรณีศึกษา / แบบฝึกหัด / สอบย่อย..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                    />
                  </div>

                  <div className="md:col-span-6 space-y-2">
                    <label className="block text-xs font-medium text-slate-600">หัวข้อย่อยประจำสัปดาห์</label>
                    {(newWeekDraft.subtopics || []).length > 0 && (
                      <div className="space-y-1">
                        {(newWeekDraft.subtopics || []).map((sub, sIdx) => (
                          <div
                            key={sIdx}
                            className="flex items-start justify-between gap-2 bg-white border border-slate-200 rounded-md px-2.5 py-1 text-xs text-slate-800"
                          >
                            <span>{sub}</span>
                            <button
                              type="button"
                              onClick={() => removeSubtopicFromNewWeek(sub)}
                              className="text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                              aria-label="ลบหัวข้อย่อย"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newSubtopicInput}
                        onChange={(e) => setNewSubtopicInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addSubtopicToNewWeek();
                          }
                        }}
                        placeholder="พิมพ์หัวข้อย่อยแล้วกดเพิ่ม..."
                        className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                      <button
                        type="button"
                        onClick={addSubtopicToNewWeek}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 shrink-0 cursor-pointer"
                      >
                        เพิ่มหัวข้อย่อย
                      </button>
                    </div>
                  </div>

                  <div className="md:col-span-6 space-y-1">
                    <label className="block text-xs font-medium text-slate-600">เอกสารอ่านประกอบ</label>
                    <textarea
                      rows={3}
                      value={newWeekDraft.readings}
                      onChange={(e) => setNewWeekDraft({ ...newWeekDraft, readings: e.target.value })}
                      placeholder="บทที่ 1–2 / บทความอ้างอิง..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                    />
                  </div>

                  <div className="md:col-span-12 space-y-2">
                    <label className="block text-xs font-medium text-slate-600">
                      LO / CLO ที่สอดคล้อง (ปล่อยว่างเพื่อให้ระบบเชื่อมโยงจาก มคอ.3 อัตโนมัติ)
                    </label>
                    {(newWeekDraft.learningOutcomes || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {(newWeekDraft.learningOutcomes || []).map((lo, loIdx) => (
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
                    {cloQuickOptions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-medium text-slate-500 mr-1">เลือกจาก CLO มคอ.3:</span>
                        {cloQuickOptions.map((opt, optIdx) => {
                          const selected = (newWeekDraft.learningOutcomes || []).includes(opt.fullText);
                          return (
                            <button
                              key={optIdx}
                              type="button"
                              onClick={() => toggleNewWeekLo(opt.fullText)}
                              title={opt.fullText}
                              className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                                selected
                                  ? 'bg-blue-800 text-white border-blue-800'
                                  : 'bg-white text-slate-700 border-slate-300 hover:border-blue-700'
                              }`}
                            >
                              {selected ? '✓ ' : '+ '}
                              {opt.shortCode}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div className="flex items-center gap-2 max-w-lg">
                      <input
                        type="text"
                        value={newLoInput}
                        onChange={(e) => setNewLoInput(e.target.value)}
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

            {/* Undo Bar for Deleted Week */}
            {lastDeletedWeek && (
              <div className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3 text-xs text-slate-700">
                <span>
                  ลบรายการ <strong className="font-semibold text-slate-900">{lastDeletedWeek.item.week}</strong> ออกแล้ว
                </span>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={handleUndoDeleteWeek}
                    className="inline-flex items-center gap-1 font-medium text-blue-800 hover:text-blue-900 cursor-pointer whitespace-nowrap"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span>กู้คืนสัปดาห์นี้</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLastDeletedWeek(null)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="ปิดการแจ้งเตือน"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {scheduleRowsWithAlignment.length === 0 ? (
              <div className="border border-slate-200 rounded-lg p-8 text-center">
                <p className="text-sm text-slate-600">
                  {query ? 'ไม่พบสัปดาห์ที่ตรงกับคำค้นหา' : 'ยังไม่มีรายการแผนการเรียนรายสัปดาห์'}
                </p>
                {canEdit && !query && (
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
                      <th className="py-2.5 px-3 w-24 whitespace-nowrap">สัปดาห์</th>
                      <th className="py-2.5 px-3 w-28">วันที่</th>
                      <th className="py-2.5 px-3 min-w-[180px]">หัวข้อการสอน</th>
                      <th className="py-2.5 px-3 min-w-[220px]">หัวข้อย่อยประจำสัปดาห์</th>
                      <th className="py-2.5 px-3 min-w-[220px]">LO / CLO ที่สอดคล้อง</th>
                      <th className="py-2.5 px-3 min-w-[160px]">กิจกรรม / งาน / การประเมิน</th>
                      <th className="py-2.5 px-3 min-w-[140px]">เอกสารอ่านประกอบ</th>
                      <th className="py-2.5 px-3 w-32">ผู้สอน</th>
                      {canEdit && <th className="py-2.5 px-3 w-28 text-right whitespace-nowrap">จัดการ</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {scheduleRowsWithAlignment.map(({ row, idx, alignedLos }) => {
                      const isEditing = canEdit && editingWeekIdx === idx && draftWeek !== null;

                      if (isEditing && draftWeek) {
                        return (
                          <tr key={idx} className="bg-blue-50/35 align-top">
                            <td className="p-2.5">
                              <input
                                type="text"
                                value={draftWeek.week}
                                onChange={(e) => setDraftWeek({ ...draftWeek, week: e.target.value })}
                                className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                                placeholder="สัปดาห์ที่ 1"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                type="text"
                                value={draftWeek.dateRange}
                                onChange={(e) => setDraftWeek({ ...draftWeek, dateRange: e.target.value })}
                                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                                placeholder="วันที่"
                              />
                            </td>
                            <td className="p-2.5">
                              <textarea
                                rows={3}
                                value={draftWeek.topics}
                                onChange={(e) => setDraftWeek({ ...draftWeek, topics: e.target.value })}
                                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                                placeholder="หัวข้อการสอน..."
                              />
                            </td>
                            <td className="p-2.5 space-y-2">
                              {(draftWeek.subtopics || []).length > 0 && (
                                <div className="space-y-1">
                                  {(draftWeek.subtopics || []).map((sub, sIdx) => (
                                    <div
                                      key={sIdx}
                                      className="flex items-start justify-between gap-1.5 bg-white border border-slate-200 rounded-md px-2 py-1 text-xs text-slate-800"
                                    >
                                      <span className="leading-snug">{sub}</span>
                                      <button
                                        type="button"
                                        onClick={() => removeSubtopicFromDraft(sub)}
                                        className="text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                                        aria-label="ลบหัวข้อย่อย"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={editSubtopicInput}
                                  onChange={(e) => setEditSubtopicInput(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      addSubtopicToDraft();
                                    }
                                  }}
                                  placeholder="เพิ่มหัวข้อย่อย..."
                                  className="flex-1 min-w-0 px-2 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                                />
                                <button
                                  type="button"
                                  onClick={addSubtopicToDraft}
                                  className="px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 shrink-0 cursor-pointer"
                                >
                                  เพิ่ม
                                </button>
                              </div>
                            </td>
                            <td className="p-2.5 space-y-2">
                              {(draftWeek.learningOutcomes || []).length > 0 && (
                                <div className="space-y-1">
                                  {(draftWeek.learningOutcomes || []).map((lo, loIdx) => (
                                    <div
                                      key={loIdx}
                                      className="flex items-start justify-between gap-1.5 bg-white border border-slate-200 rounded-md px-2 py-1 text-xs text-slate-800"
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
                              {cloQuickOptions.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {cloQuickOptions.map((opt, optIdx) => {
                                    const selected = (draftWeek.learningOutcomes || []).includes(opt.fullText);
                                    return (
                                      <button
                                        key={optIdx}
                                        type="button"
                                        onClick={() => toggleDraftLo(opt.fullText)}
                                        title={opt.fullText}
                                        className={`px-1.5 py-0.5 text-[11px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                                          selected
                                            ? 'bg-blue-800 text-white border-blue-800'
                                            : 'bg-white text-slate-700 border-slate-300 hover:border-blue-700'
                                        }`}
                                      >
                                        {selected ? '✓ ' : '+ '}
                                        {opt.shortCode}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={editLoInput}
                                  onChange={(e) => setEditLoInput(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      addCustomLoToDraft();
                                    }
                                  }}
                                  placeholder="เพิ่ม LO/CLO..."
                                  className="flex-1 min-w-0 px-2 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                                />
                                <button
                                  type="button"
                                  onClick={addCustomLoToDraft}
                                  className="px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 shrink-0 cursor-pointer"
                                >
                                  เพิ่ม
                                </button>
                              </div>
                              {tqfWeeklyPlan && tqfWeeklyPlan.length > 0 && draftWeek.customLearningOutcomes && (
                                <button
                                  type="button"
                                  onClick={resetDraftLoToTqfAuto}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>ดึง LO อัตโนมัติจาก มคอ.3</span>
                                </button>
                              )}
                            </td>
                            <td className="p-2.5">
                              <textarea
                                rows={3}
                                value={draftWeek.activitiesOrAssignments}
                                onChange={(e) =>
                                  setDraftWeek({ ...draftWeek, activitiesOrAssignments: e.target.value })
                                }
                                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                                placeholder="กิจกรรม / งาน..."
                              />
                            </td>
                            <td className="p-2.5">
                              <textarea
                                rows={3}
                                value={draftWeek.readings}
                                onChange={(e) => setDraftWeek({ ...draftWeek, readings: e.target.value })}
                                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                                placeholder="เอกสารอ่านประกอบ..."
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                type="text"
                                value={draftWeek.instructor}
                                onChange={(e) => setDraftWeek({ ...draftWeek, instructor: e.target.value })}
                                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                                placeholder="ผู้สอน"
                              />
                            </td>
                            <td className="p-2.5 text-right">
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

                      return (
                        <tr key={idx} className="hover:bg-slate-50/60 align-top">
                          <td className="py-2.5 px-3 font-mono text-xs font-medium text-slate-700 tabular-nums whitespace-nowrap">
                            {row.week}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-600 tabular-nums">{row.dateRange || '-'}</td>
                          <td className="py-2.5 px-3 font-medium text-slate-900 leading-relaxed whitespace-pre-line">
                            {row.topics || <span className="text-slate-400 font-normal">ยังไม่ได้ระบุหัวข้อ</span>}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-700 leading-relaxed">
                            {row.subtopics && row.subtopics.length > 0 ? (
                              <ul className="space-y-1">
                                {row.subtopics.map((sub, subIdx) => (
                                  <li key={subIdx} className="flex items-start gap-1.5">
                                    <span className="text-slate-400 shrink-0">•</span>
                                    <span>{sub}</span>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-800 leading-relaxed">
                            {alignedLos.length > 0 ? (
                              <ul className="space-y-1">
                                {alignedLos.map((lo, loIdx) => (
                                  <li key={loIdx} className="flex items-start gap-1.5">
                                    <span className="text-blue-800 font-mono shrink-0">•</span>
                                    <span>{lo}</span>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 text-xs leading-relaxed whitespace-pre-line">
                            {row.activitiesOrAssignments || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 text-xs leading-relaxed whitespace-pre-line">
                            {row.readings || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 text-xs">{row.instructor || '-'}</td>
                          {canEdit && (
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => startEditWeek(idx)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                                  title="แก้ไขสัปดาห์นี้"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>แก้ไข</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteWeek(idx)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 transition-colors cursor-pointer"
                                  title="ลบสัปดาห์นี้"
                                  aria-label={`ลบ ${row.week}`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>ลบ</span>
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {canEdit && scheduleRowsWithAlignment.length > 0 && !isAddingWeek && (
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
          </div>

          {/* 4. สัดส่วนคะแนนและเกณฑ์การตัดเกรด */}
          <div id="syl-grading" className="scroll-mt-24 pt-8 border-t border-slate-200 space-y-6">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3 flex-wrap">
                <h3 className="text-base font-semibold text-slate-900">4. สัดส่วนคะแนนและการประเมินผล</h3>
                {data.gradingAndEvaluation.components.length > 0 && (
                  <span className="text-xs font-medium text-slate-600 tabular-nums">
                    ผลรวมน้ำหนักคะแนน: {totalGradingPct}%
                  </span>
                )}
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={openAddGrade}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มรายการประเมิน</span>
                </button>
              )}
            </div>

            {isAddingGrade && newGradeDraft && (
              <div className="border border-blue-300 bg-blue-50/35 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-900">เพิ่มรายการประเมินผลใหม่</h4>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingGrade(false);
                      setNewGradeDraft(null);
                    }}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="ปิดฟอร์ม"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-4 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">รายการประเมิน</label>
                    <input
                      type="text"
                      value={newGradeDraft.item}
                      onChange={(e) => setNewGradeDraft({ ...newGradeDraft, item: e.target.value })}
                      placeholder="เช่น สอบกลางภาค / โครงงานกลุ่ม"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="sm:col-span-3 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">CLO / LO ที่วัด (คั่นด้วย ,)</label>
                    <input
                      type="text"
                      value={newGradeDraft.alignedClosText}
                      onChange={(e) => setNewGradeDraft({ ...newGradeDraft, alignedClosText: e.target.value })}
                      placeholder="CLO1, CLO2"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="sm:col-span-3 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">กำหนดส่ง / สัปดาห์</label>
                    <input
                      type="text"
                      value={newGradeDraft.dueDateOrWeek}
                      onChange={(e) => setNewGradeDraft({ ...newGradeDraft, dueDateOrWeek: e.target.value })}
                      placeholder="สัปดาห์ที่ 8"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">สัดส่วน (%)</label>
                    <input
                      type="text"
                      value={newGradeDraft.pctInput}
                      onChange={(e) => setNewGradeDraft({ ...newGradeDraft, pctInput: e.target.value })}
                      placeholder="20%"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="sm:col-span-12 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">รายละเอียด</label>
                    <input
                      type="text"
                      value={newGradeDraft.description}
                      onChange={(e) => setNewGradeDraft({ ...newGradeDraft, description: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingGrade(false);
                      setNewGradeDraft(null);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={saveNewGrade}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>บันทึก</span>
                  </button>
                </div>
              </div>
            )}

            {gradingRowsWithIndex.length === 0 ? (
              <p className="text-sm text-slate-500">ไม่พบรายละเอียดสัดส่วนคะแนนในเอกสาร</p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                      <th className="py-2.5 px-3">รายการประเมิน</th>
                      <th className="py-2.5 px-3">รายละเอียด</th>
                      <th className="py-2.5 px-3 w-36">CLO / LO ที่วัด</th>
                      <th className="py-2.5 px-3 w-36">กำหนดส่ง / สัปดาห์</th>
                      <th className="py-2.5 px-3 w-28 text-right whitespace-nowrap">สัดส่วน (%)</th>
                      {canEdit && <th className="py-2.5 px-3 w-28 text-right whitespace-nowrap">จัดการ</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {gradingRowsWithIndex.map(({ item, idx }) => {
                      if (canEdit && editingGradeIdx === idx && draftGrade) {
                        return (
                          <tr key={idx} className="bg-blue-50/35 align-top">
                            <td className="p-2.5">
                              <input
                                type="text"
                                value={draftGrade.item}
                                onChange={(e) => setDraftGrade({ ...draftGrade, item: e.target.value })}
                                className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                              />
                            </td>
                            <td className="p-2.5">
                              <textarea
                                rows={2}
                                value={draftGrade.description}
                                onChange={(e) => setDraftGrade({ ...draftGrade, description: e.target.value })}
                                className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                type="text"
                                value={draftGrade.alignedClosText}
                                onChange={(e) => setDraftGrade({ ...draftGrade, alignedClosText: e.target.value })}
                                placeholder="CLO1, CLO2"
                                className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                type="text"
                                value={draftGrade.dueDateOrWeek}
                                onChange={(e) => setDraftGrade({ ...draftGrade, dueDateOrWeek: e.target.value })}
                                className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                type="text"
                                value={draftGrade.pctInput}
                                onChange={(e) => setDraftGrade({ ...draftGrade, pctInput: e.target.value })}
                                className="w-full px-2 py-1 text-xs font-mono text-right bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                              />
                            </td>
                            <td className="p-2.5 text-right">
                              <div className="flex flex-col gap-1 items-end">
                                <button
                                  type="button"
                                  onClick={saveEditGrade}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 whitespace-nowrap cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>บันทึก</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingGradeIdx(null);
                                    setDraftGrade(null);
                                  }}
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
                          <td className="py-2.5 px-3 font-medium text-slate-900">{item.item || '-'}</td>
                          <td className="py-2.5 px-3 text-slate-700 leading-relaxed">{item.description || '-'}</td>
                          <td className="py-2.5 px-3 font-mono text-xs text-blue-800">
                            {item.alignedClos && item.alignedClos.length > 0 ? item.alignedClos.join(', ') : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 text-xs tabular-nums">{item.dueDateOrWeek || '-'}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {item.percentageText || (item.percentage !== null ? `${item.percentage}%` : '-')}
                          </td>
                          {canEdit && (
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => startEditGrade(idx)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>แก้ไข</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteGrade(idx)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>ลบ</span>
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Grade Scale */}
            {(data.gradingAndEvaluation.gradeScale.length > 0 || canEdit) && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-sm font-semibold text-slate-800">เกณฑ์ระดับคะแนน (Grade Scale)</h4>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={openAddScale}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>เพิ่มเกณฑ์เกรด</span>
                    </button>
                  )}
                </div>

                {isAddingScale && newScaleDraft && (
                  <div className="border border-blue-300 bg-blue-50/35 rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">เกรด</label>
                      <input
                        type="text"
                        value={newScaleDraft.grade}
                        onChange={(e) => setNewScaleDraft({ ...newScaleDraft, grade: e.target.value })}
                        placeholder="A"
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div className="sm:col-span-3 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">ช่วงคะแนน</label>
                      <input
                        type="text"
                        value={newScaleDraft.scoreRange}
                        onChange={(e) => setNewScaleDraft({ ...newScaleDraft, scoreRange: e.target.value })}
                        placeholder="80 - 100"
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div className="sm:col-span-5 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">คำอธิบายเพิ่มเติม</label>
                      <input
                        type="text"
                        value={newScaleDraft.description}
                        onChange={(e) => setNewScaleDraft({ ...newScaleDraft, description: e.target.value })}
                        placeholder="ดีเยี่ยม"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div className="sm:col-span-2 flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingScale(false);
                          setNewScaleDraft(null);
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="button"
                        onClick={saveNewScale}
                        className="px-2.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
                      >
                        บันทึก
                      </button>
                    </div>
                  </div>
                )}

                {data.gradingAndEvaluation.gradeScale.length > 0 && (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                          <th className="py-2 px-3 w-24">เกรด</th>
                          <th className="py-2 px-3 w-44">ช่วงคะแนน</th>
                          <th className="py-2 px-3">คำอธิบายเพิ่มเติม</th>
                          {canEdit && <th className="py-2 px-3 w-28 text-right whitespace-nowrap">จัดการ</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.gradingAndEvaluation.gradeScale.map((gs, idx) => {
                          if (canEdit && editingScaleIdx === idx && draftScale) {
                            return (
                              <tr key={idx} className="bg-blue-50/35">
                                <td className="p-2">
                                  <input
                                    type="text"
                                    value={draftScale.grade}
                                    onChange={(e) => setDraftScale({ ...draftScale, grade: e.target.value })}
                                    className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                                  />
                                </td>
                                <td className="p-2">
                                  <input
                                    type="text"
                                    value={draftScale.scoreRange}
                                    onChange={(e) => setDraftScale({ ...draftScale, scoreRange: e.target.value })}
                                    className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                                  />
                                </td>
                                <td className="p-2">
                                  <input
                                    type="text"
                                    value={draftScale.description}
                                    onChange={(e) => setDraftScale({ ...draftScale, description: e.target.value })}
                                    className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-md"
                                  />
                                </td>
                                <td className="p-2 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={saveEditScale}
                                      className="px-2 py-1 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
                                    >
                                      บันทึก
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingScaleIdx(null);
                                        setDraftScale(null);
                                      }}
                                      className="px-2 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                                    >
                                      ยกเลิก
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          }

                          return (
                            <tr key={idx}>
                              <td className="py-2 px-3 font-mono font-semibold text-slate-900">{gs.grade}</td>
                              <td className="py-2 px-3 font-mono text-xs text-slate-700 tabular-nums">{gs.scoreRange}</td>
                              <td className="py-2 px-3 text-slate-600 text-xs">{gs.description || '-'}</td>
                              {canEdit && (
                                <td className="py-2 px-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => startEditScale(idx)}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                                    >
                                      <Pencil className="w-3 h-3" />
                                      <span>แก้ไข</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => deleteScale(idx)}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>ลบ</span>
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Evaluation Notes */}
            {(data.gradingAndEvaluation.evaluationNotes || canEdit) && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-medium text-slate-500">หมายเหตุการประเมินผล</div>
                  {canEdit && !isEditingEvalNotes && (
                    <button
                      type="button"
                      onClick={openEditEvalNotes}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-800 hover:text-blue-900 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>{data.gradingAndEvaluation.evaluationNotes ? 'แก้ไขหมายเหตุ' : 'เพิ่มหมายเหตุ'}</span>
                    </button>
                  )}
                </div>
                {isEditingEvalNotes ? (
                  <div className="space-y-2">
                    <textarea
                      rows={3}
                      value={draftEvalNotes}
                      onChange={(e) => setDraftEvalNotes(e.target.value)}
                      placeholder="ระบุหมายเหตุหรือเงื่อนไขการประเมินผลเพิ่มเติม..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700 leading-relaxed"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setIsEditingEvalNotes(false)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="button"
                        onClick={saveEvalNotes}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>บันทึก</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                    {data.gradingAndEvaluation.evaluationNotes || (
                      <span className="text-slate-400">ไม่ระบุ</span>
                    )}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* 5. นโยบายและข้อกำหนดรายวิชา */}
          <div id="syl-policies" className="scroll-mt-24 pt-8 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-base font-semibold text-slate-900">5. นโยบายและข้อตกลงของรายวิชา</h3>
              {canEdit && !isEditingPolicies && (
                <button
                  type="button"
                  onClick={openEditPolicies}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>แก้ไขนโยบาย</span>
                </button>
              )}
            </div>

            {isEditingPolicies && draftPolicies ? (
              <div className="border border-blue-300 bg-blue-50/35 rounded-xl p-5 space-y-3.5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600">การเข้าชั้นเรียน / การขาดเรียน</label>
                    <textarea
                      rows={2}
                      value={draftPolicies.attendancePolicy}
                      onChange={(e) => setDraftPolicies({ ...draftPolicies, attendancePolicy: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600">นโยบายการส่งงานล่าช้า</label>
                    <textarea
                      rows={2}
                      value={draftPolicies.lateSubmissionPolicy}
                      onChange={(e) => setDraftPolicies({ ...draftPolicies, lateSubmissionPolicy: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600">ความซื่อสัตย์ทางวิชาการ / การคัดลอกผลงาน</label>
                    <textarea
                      rows={2}
                      value={draftPolicies.academicIntegrityPolicy}
                      onChange={(e) => setDraftPolicies({ ...draftPolicies, academicIntegrityPolicy: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600">นโยบายการใช้ AI และอุปกรณ์อิเล็กทรอนิกส์</label>
                    <textarea
                      rows={2}
                      value={draftPolicies.aiAndDevicePolicy}
                      onChange={(e) => setDraftPolicies({ ...draftPolicies, aiAndDevicePolicy: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600">นโยบายการสอบชดเชย</label>
                    <textarea
                      rows={2}
                      value={draftPolicies.makeupExamPolicy}
                      onChange={(e) => setDraftPolicies({ ...draftPolicies, makeupExamPolicy: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600">ข้อกำหนดและนโยบายอื่น ๆ (1 ข้อต่อ 1 บรรทัด)</label>
                    <textarea
                      rows={2}
                      value={draftPolicies.otherPoliciesText}
                      onChange={(e) => setDraftPolicies({ ...draftPolicies, otherPoliciesText: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-blue-200/70">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingPolicies(false);
                      setDraftPolicies(null);
                    }}
                    className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={savePolicies}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>บันทึกนโยบาย</span>
                  </button>
                </div>
              </div>
            ) : (
              <dl className="border-t border-slate-200">
                <FieldRow label="การเข้าชั้นเรียน / การขาดเรียน" value={data.coursePolicies.attendancePolicy} />
                <FieldRow label="นโยบายการส่งงานล่าช้า" value={data.coursePolicies.lateSubmissionPolicy} />
                <FieldRow label="ความซื่อสัตย์ทางวิชาการ / การคัดลอกผลงาน" value={data.coursePolicies.academicIntegrityPolicy} />
                <FieldRow label="นโยบายการใช้ AI และอุปกรณ์อิเล็กทรอนิกส์" value={data.coursePolicies.aiAndDevicePolicy} />
                <FieldRow label="นโยบายการสอบชดเชย" value={data.coursePolicies.makeupExamPolicy} />
                <FieldRow label="ข้อกำหนดและนโยบายอื่น ๆ" value={data.coursePolicies.otherPolicies.join('\n')} />
              </dl>
            )}
          </div>

          {/* 6. สื่อการสอนและแหล่งเรียนรู้ */}
          <div id="syl-resources" className="scroll-mt-24 pt-8 border-t border-slate-200 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-base font-semibold text-slate-900">6. ตำรา สื่อการสอน และแหล่งเรียนรู้</h3>
              {canEdit && !isEditingResources && (
                <button
                  type="button"
                  onClick={openEditResources}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>แก้ไขตำราและแหล่งเรียนรู้</span>
                </button>
              )}
            </div>

            {isEditingResources && draftResources ? (
              <div className="border border-blue-300 bg-blue-50/35 rounded-xl p-5 space-y-3.5">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600">ตำราหลัก / บังคับอ่าน (1 รายการต่อบรรทัด)</label>
                    <textarea
                      rows={5}
                      value={draftResources.requiredTextbooksText}
                      onChange={(e) => setDraftResources({ ...draftResources, requiredTextbooksText: e.target.value })}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600">เอกสารอ่านประกอบ (1 รายการต่อบรรทัด)</label>
                    <textarea
                      rows={5}
                      value={draftResources.recommendedReadingsText}
                      onChange={(e) => setDraftResources({ ...draftResources, recommendedReadingsText: e.target.value })}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600">แพลตฟอร์ม / เครื่องมือออนไลน์ (1 รายการต่อบรรทัด)</label>
                    <textarea
                      rows={5}
                      value={draftResources.onlinePlatformsText}
                      onChange={(e) => setDraftResources({ ...draftResources, onlinePlatformsText: e.target.value })}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-blue-200/70">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingResources(false);
                      setDraftResources(null);
                    }}
                    className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={saveResources}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>บันทึกแหล่งเรียนรู้</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div>
                  <h4 className="text-xs font-medium text-slate-500 mb-2">ตำราหลัก / บังคับอ่าน</h4>
                  {data.materialsAndResources.requiredTextbooks.length > 0 ? (
                    <ul className="space-y-1.5 text-sm text-slate-800 list-disc list-inside leading-relaxed">
                      {data.materialsAndResources.requiredTextbooks.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-400">ไม่ระบุ</p>
                  )}
                </div>
                <div>
                  <h4 className="text-xs font-medium text-slate-500 mb-2">เอกสารอ่านประกอบ</h4>
                  {data.materialsAndResources.recommendedReadings.length > 0 ? (
                    <ul className="space-y-1.5 text-sm text-slate-800 list-disc list-inside leading-relaxed">
                      {data.materialsAndResources.recommendedReadings.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-400">ไม่ระบุ</p>
                  )}
                </div>
                <div>
                  <h4 className="text-xs font-medium text-slate-500 mb-2">แพลตฟอร์ม / เครื่องมือออนไลน์</h4>
                  {data.materialsAndResources.onlinePlatformsAndTools.length > 0 ? (
                    <ul className="space-y-1.5 text-sm text-slate-800 list-disc list-inside leading-relaxed">
                      {data.materialsAndResources.onlinePlatformsAndTools.map((t, i) => (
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

          {/* ข้อมูลเพิ่มเติม */}
          {(data.additionalSections.length > 0 || canEdit) && (
            <div id="syl-extra" className="scroll-mt-24 pt-8 border-t border-slate-200 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-base font-semibold text-slate-900">ข้อมูลเพิ่มเติมอื่น ๆ ในคอร์สซิลลาบัส</h3>
                {canEdit && (
                  <button
                    type="button"
                    onClick={openAddExtra}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มข้อมูลเพิ่มเติม</span>
                  </button>
                )}
              </div>

              {isAddingExtra && newExtraDraft && (
                <div className="border border-blue-300 bg-blue-50/35 rounded-xl p-4 space-y-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600">หัวข้อ</label>
                    <input
                      type="text"
                      value={newExtraDraft.sectionTitle}
                      onChange={(e) => setNewExtraDraft({ ...newExtraDraft, sectionTitle: e.target.value })}
                      placeholder="เช่น ข้อตกลงการนำเสนอโครงงาน / หมายเหตุเพิ่มเติม"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600">รายละเอียด</label>
                    <textarea
                      rows={3}
                      value={newExtraDraft.content}
                      onChange={(e) => setNewExtraDraft({ ...newExtraDraft, content: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingExtra(false);
                        setNewExtraDraft(null);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      onClick={saveNewExtra}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>บันทึก</span>
                    </button>
                  </div>
                </div>
              )}

              {extraSectionsWithIndex.length === 0 ? (
                <p className="text-sm text-slate-400">ยังไม่มีข้อมูลเพิ่มเติม</p>
              ) : (
                <div className="space-y-4">
                  {extraSectionsWithIndex.map(({ sec, idx }) => {
                    if (canEdit && editingExtraIdx === idx && draftExtra) {
                      return (
                        <div key={idx} className="border border-blue-300 bg-blue-50/35 rounded-xl p-4 space-y-3">
                          <input
                            type="text"
                            value={draftExtra.sectionTitle}
                            onChange={(e) => setDraftExtra({ ...draftExtra, sectionTitle: e.target.value })}
                            className="w-full px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                          />
                          <textarea
                            rows={3}
                            value={draftExtra.content}
                            onChange={(e) => setDraftExtra({ ...draftExtra, content: e.target.value })}
                            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingExtraIdx(null);
                                setDraftExtra(null);
                              }}
                              className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                            >
                              ยกเลิก
                            </button>
                            <button
                              type="button"
                              onClick={saveEditExtra}
                              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>บันทึก</span>
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div key={idx} className="border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
                        <div className="flex items-start justify-between gap-3">
                          <h4 className="text-sm font-semibold text-slate-800">{sec.sectionTitle}</h4>
                          {canEdit && (
                            <div className="inline-flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => startEditExtra(idx)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>แก้ไข</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteExtra(idx)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>ลบ</span>
                              </button>
                            </div>
                          )}
                        </div>
                        <p className="mt-1.5 text-sm text-slate-700 whitespace-pre-line leading-relaxed">{sec.content}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
