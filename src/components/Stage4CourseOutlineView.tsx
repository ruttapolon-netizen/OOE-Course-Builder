import React, { useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  BookOpen,
  Check,
  ListOrdered,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import type { Stage4CourseOutlineData, Stage4ModuleItem } from '../types/studio';

interface Stage4CourseOutlineViewProps {
  data: Stage4CourseOutlineData | null;
  isGenerating: boolean;
  stageMessage: string;
  error: string | null;
  isManualEditing: boolean;
  onGenerate: () => void;
  onChange: (updated: Stage4CourseOutlineData) => void;
}

type Stage4UndoState =
  | { kind: 'module'; index: number; item: Stage4ModuleItem; label: string }
  | { kind: 'reference'; index: number; item: string; label: string };

function linesToArray(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export const Stage4CourseOutlineView: React.FC<Stage4CourseOutlineViewProps> = ({
  data,
  isGenerating,
  stageMessage,
  error,
  isManualEditing,
  onGenerate,
  onChange,
}) => {
  const [lastDeleted, setLastDeleted] = useState<Stage4UndoState | null>(null);

  // Overview & Pedagogical Approach editor
  const [editingOverview, setEditingOverview] = useState(false);
  const [draftOverview, setDraftOverview] = useState<{
    courseTitle: string;
    executiveOverview: string;
    pedagogicalApproach: string;
  } | null>(null);

  // Generational strategy editor
  const [editingGenStrategy, setEditingGenStrategy] = useState(false);
  const [draftGenStrategy, setDraftGenStrategy] = useState<{
    genX: string;
    genY: string;
    genZ: string;
  } | null>(null);

  // Weekly modules inline add/edit
  const [editingModIdx, setEditingModIdx] = useState<number | null>(null);
  const [draftMod, setDraftMod] = useState<{
    weekLabel: string;
    moduleTitle: string;
    coreConcepts: string[];
    alignedCodes: string;
    keyTakeaway: string;
  } | null>(null);
  const [editConceptInput, setEditConceptInput] = useState('');

  const [isAddingMod, setIsAddingMod] = useState(false);
  const [newModDraft, setNewModDraft] = useState<{
    weekLabel: string;
    moduleTitle: string;
    coreConcepts: string[];
    alignedCodes: string;
    keyTakeaway: string;
  } | null>(null);
  const [newConceptInput, setNewConceptInput] = useState('');

  // Core references inline add/edit
  const [newRefInput, setNewRefInput] = useState('');
  const [editingRefIdx, setEditingRefIdx] = useState<number | null>(null);
  const [draftRefText, setDraftRefText] = useState('');

  const handleCreateManualStage4 = () => {
    onChange({
      courseTitle: 'โครงสร้างเนื้อหาการสอนภาพรวมทั้งรายวิชา (สร้างด้วยตนเอง)',
      executiveOverview: '',
      generationalStrategy: {
        genX: '',
        genY: '',
        genZ: '',
      },
      pedagogicalApproach: '',
      modules: [
        {
          id: `mod-${Date.now()}-1`,
          weekNumber: 1,
          weekLabel: 'สัปดาห์ที่ 1',
          moduleTitle: '',
          coreConcepts: [],
          alignedCodes: '',
          keyTakeaway: '',
        },
      ],
      coreReferences: [],
      markdownOverview: '',
      generatedAt: new Date().toISOString(),
    });
  };

  // --- Undo Delete ---
  const handleUndoDelete = () => {
    if (!data || !lastDeleted) return;
    if (lastDeleted.kind === 'module') {
      const next = [...data.modules];
      next.splice(Math.min(lastDeleted.index, next.length), 0, lastDeleted.item);
      onChange({ ...data, modules: next });
    } else if (lastDeleted.kind === 'reference') {
      const next = [...data.coreReferences];
      next.splice(Math.min(lastDeleted.index, next.length), 0, lastDeleted.item);
      onChange({ ...data, coreReferences: next });
    }
    setLastDeleted(null);
  };

  // --- Overview Edit ---
  const openEditOverview = () => {
    if (!data) return;
    setDraftOverview({
      courseTitle: data.courseTitle || '',
      executiveOverview: data.executiveOverview || '',
      pedagogicalApproach: data.pedagogicalApproach || '',
    });
    setEditingOverview(true);
  };

  const saveEditOverview = () => {
    if (!data || !draftOverview) return;
    onChange({
      ...data,
      courseTitle: draftOverview.courseTitle.trim(),
      executiveOverview: draftOverview.executiveOverview.trim(),
      pedagogicalApproach: draftOverview.pedagogicalApproach.trim(),
    });
    setEditingOverview(false);
    setDraftOverview(null);
  };

  // --- Generational Strategy Edit ---
  const openEditGenStrategy = () => {
    if (!data) return;
    setDraftGenStrategy({
      genX: data.generationalStrategy?.genX || '',
      genY: data.generationalStrategy?.genY || '',
      genZ: data.generationalStrategy?.genZ || '',
    });
    setEditingGenStrategy(true);
  };

  const saveEditGenStrategy = () => {
    if (!data || !draftGenStrategy) return;
    onChange({
      ...data,
      generationalStrategy: {
        genX: draftGenStrategy.genX.trim(),
        genY: draftGenStrategy.genY.trim(),
        genZ: draftGenStrategy.genZ.trim(),
      },
    });
    setEditingGenStrategy(false);
    setDraftGenStrategy(null);
  };

  // --- Modules CRUD ---
  const updateModuleDirect = (index: number, patch: Partial<Stage4ModuleItem>) => {
    if (!data) return;
    const next = [...data.modules];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, modules: next });
  };

  const openAddModule = () => {
    if (!data) return;
    setEditingModIdx(null);
    setDraftMod(null);
    setEditConceptInput('');
    const nextWeek = data.modules.length + 1;
    setNewModDraft({
      weekLabel: `สัปดาห์ที่ ${nextWeek}`,
      moduleTitle: '',
      coreConcepts: [],
      alignedCodes: '',
      keyTakeaway: '',
    });
    setNewConceptInput('');
    setIsAddingMod(true);
  };

  const addConceptToNewMod = () => {
    const val = newConceptInput.trim();
    if (!val || !newModDraft) return;
    if (!newModDraft.coreConcepts.includes(val)) {
      setNewModDraft({ ...newModDraft, coreConcepts: [...newModDraft.coreConcepts, val] });
    }
    setNewConceptInput('');
  };

  const saveNewModule = () => {
    if (!data || !newModDraft) return;
    const pending = newConceptInput.trim();
    const concepts =
      pending && !newModDraft.coreConcepts.includes(pending)
        ? [...newModDraft.coreConcepts, pending]
        : newModDraft.coreConcepts;

    const nextWeek = data.modules.length + 1;
    onChange({
      ...data,
      modules: [
        ...data.modules,
        {
          id: `mod-${Date.now()}`,
          weekNumber: nextWeek,
          weekLabel: newModDraft.weekLabel.trim() || `สัปดาห์ที่ ${nextWeek}`,
          moduleTitle: newModDraft.moduleTitle.trim(),
          coreConcepts: concepts.map((c) => c.trim()).filter(Boolean),
          alignedCodes: newModDraft.alignedCodes.trim(),
          keyTakeaway: newModDraft.keyTakeaway.trim(),
        },
      ],
    });
    setIsAddingMod(false);
    setNewModDraft(null);
    setNewConceptInput('');
  };

  const startEditModule = (idx: number) => {
    if (!data) return;
    const mod = data.modules[idx];
    if (!mod) return;
    setIsAddingMod(false);
    setNewModDraft(null);
    setNewConceptInput('');
    setEditingModIdx(idx);
    setDraftMod({
      weekLabel: mod.weekLabel || `สัปดาห์ที่ ${idx + 1}`,
      moduleTitle: mod.moduleTitle || '',
      coreConcepts: [...(mod.coreConcepts || [])],
      alignedCodes: mod.alignedCodes || '',
      keyTakeaway: mod.keyTakeaway || '',
    });
    setEditConceptInput('');
  };

  const addConceptToDraftMod = () => {
    const val = editConceptInput.trim();
    if (!val || !draftMod) return;
    if (!draftMod.coreConcepts.includes(val)) {
      setDraftMod({ ...draftMod, coreConcepts: [...draftMod.coreConcepts, val] });
    }
    setEditConceptInput('');
  };

  const saveEditModule = () => {
    if (!data || editingModIdx === null || !draftMod) return;
    const pending = editConceptInput.trim();
    const concepts =
      pending && !draftMod.coreConcepts.includes(pending)
        ? [...draftMod.coreConcepts, pending]
        : draftMod.coreConcepts;

    const next = [...data.modules];
    next[editingModIdx] = {
      ...next[editingModIdx],
      weekLabel: draftMod.weekLabel.trim() || `สัปดาห์ที่ ${editingModIdx + 1}`,
      moduleTitle: draftMod.moduleTitle.trim(),
      coreConcepts: concepts.map((c) => c.trim()).filter(Boolean),
      alignedCodes: draftMod.alignedCodes.trim(),
      keyTakeaway: draftMod.keyTakeaway.trim(),
    };
    onChange({ ...data, modules: next });
    setEditingModIdx(null);
    setDraftMod(null);
    setEditConceptInput('');
  };

  const removeModule = (idx: number) => {
    if (!data) return;
    const target = data.modules[idx];
    if (!target) return;
    if (editingModIdx === idx) {
      setEditingModIdx(null);
      setDraftMod(null);
    } else if (editingModIdx !== null && editingModIdx > idx) {
      setEditingModIdx(editingModIdx - 1);
    }
    setLastDeleted({
      kind: 'module',
      index: idx,
      item: target,
      label: target.weekLabel || `สัปดาห์ที่ ${idx + 1}`,
    });
    onChange({ ...data, modules: data.modules.filter((_, i) => i !== idx) });
  };

  const handleRenumberModules = () => {
    if (!data) return;
    setEditingModIdx(null);
    setDraftMod(null);
    onChange({
      ...data,
      modules: data.modules.map((mod, idx) => ({
        ...mod,
        weekNumber: idx + 1,
        weekLabel: `สัปดาห์ที่ ${idx + 1}`,
      })),
    });
  };

  // --- Core References CRUD ---
  const handleAddReference = () => {
    if (!data) return;
    const val = newRefInput.trim();
    if (!val) return;
    onChange({ ...data, coreReferences: [...data.coreReferences, val] });
    setNewRefInput('');
  };

  const startEditRef = (idx: number) => {
    if (!data) return;
    setEditingRefIdx(idx);
    setDraftRefText(data.coreReferences[idx] || '');
  };

  const saveEditRef = () => {
    if (!data || editingRefIdx === null) return;
    const val = draftRefText.trim();
    if (!val) {
      removeReference(editingRefIdx);
      return;
    }
    const next = [...data.coreReferences];
    next[editingRefIdx] = val;
    onChange({ ...data, coreReferences: next });
    setEditingRefIdx(null);
    setDraftRefText('');
  };

  const removeReference = (idx: number) => {
    if (!data) return;
    const target = data.coreReferences[idx];
    if (target === undefined) return;
    if (editingRefIdx === idx) {
      setEditingRefIdx(null);
      setDraftRefText('');
    } else if (editingRefIdx !== null && editingRefIdx > idx) {
      setEditingRefIdx(editingRefIdx - 1);
    }
    setLastDeleted({
      kind: 'reference',
      index: idx,
      item: target,
      label: `รายการอ้างอิงลำดับที่ ${idx + 1}`,
    });
    onChange({ ...data, coreReferences: data.coreReferences.filter((_, i) => i !== idx) });
  };

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-800">
            <BookOpen className="w-4 h-4 text-teal-600" />
            <span>Master Course Content Outline · โครงสร้างเนื้อหาการสอนภาพรวมทั้งรายวิชา</span>
          </div>
          <p className="text-sm text-slate-600">
            วางโครงสร้างเนื้อหาหลักครบ 15 สัปดาห์ พร้อมกลยุทธ์สื่อสาร Gen X / Gen Y / Gen Z และบรรณานุกรม APA 7th · สามารถเพิ่ม ลบ และแก้ไขได้ทุกส่วน
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!data && !isGenerating && (
            <button
              type="button"
              onClick={handleCreateManualStage4}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>สร้างโครงสร้างด้วยตนเอง</span>
            </button>
          )}
          <button
            type="button"
            onClick={onGenerate}
            disabled={isGenerating}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 w-fit"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>กำลังสังเคราะห์ภาพรวมรายวิชา...</span>
              </>
            ) : data ? (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>สร้างโครงสร้างภาพรวมใหม่ด้วย AI</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>สร้างโครงสร้างเนื้อหาภาพรวมทั้งรายวิชา</span>
              </>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-red-800">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {isGenerating && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="flex items-center gap-3 text-sm font-medium text-slate-800">
            <Loader2 className="w-5 h-5 animate-spin text-blue-700 shrink-0" />
            <span>{stageMessage || 'กำลังออกแบบ Master Course Content Outline และกลยุทธ์การสอน...'}</span>
          </div>
          <div className="space-y-3 animate-pulse">
            <div className="h-4 bg-slate-100 rounded w-2/5" />
            <div className="h-24 bg-slate-100 rounded w-full" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="h-28 bg-slate-100 rounded" />
              <div className="h-28 bg-slate-100 rounded" />
              <div className="h-28 bg-slate-100 rounded" />
            </div>
          </div>
        </div>
      )}

      {!isGenerating && !data && (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800">
            ยังไม่ได้สร้างโครงสร้างเนื้อหาการสอนภาพรวมทั้งรายวิชา
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            กดปุ่มด้านบนเพื่อให้ AI สังเคราะห์ Master Course Content Outline หรือกด &ldquo;สร้างโครงสร้างด้วยตนเอง&rdquo;
            เพื่อเพิ่ม ลบ และแก้ไขโมดูลรายสัปดาห์ได้ทันที
          </p>
        </div>
      )}

      {!isGenerating && data && (
        <div className="space-y-5">
          {/* Undo Bar */}
          {lastDeleted && (
            <div className="px-4 py-2.5 bg-white border border-slate-200 rounded-xl flex items-center justify-between gap-3 text-xs text-slate-700">
              <span>
                ลบ <strong className="font-semibold text-slate-900">{lastDeleted.label}</strong> ออกแล้ว
              </span>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleUndoDelete}
                  className="inline-flex items-center gap-1 font-medium text-blue-800 hover:text-blue-900 cursor-pointer whitespace-nowrap"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>กู้คืนรายการนี้</span>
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

          {/* Executive Overview & Pedagogical Approach */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-blue-800">ภาพรวมเนื้อหาและแก่นความรู้หลัก</div>
              {!isManualEditing && !editingOverview && (
                <button
                  type="button"
                  onClick={openEditOverview}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  <span>แก้ไขภาพรวมและแนวทาง</span>
                </button>
              )}
            </div>

            {!isManualEditing && editingOverview && draftOverview ? (
              <div className="border border-blue-200 bg-blue-50/30 rounded-xl p-4 space-y-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600">ชื่อรายวิชา / หัวข้อภาพรวม</label>
                  <input
                    value={draftOverview.courseTitle}
                    onChange={(e) => setDraftOverview({ ...draftOverview, courseTitle: e.target.value })}
                    className="w-full border border-slate-300 bg-white rounded-md px-3 py-1.5 text-sm font-semibold text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600">ภาพรวมเนื้อหาและแก่นความรู้หลัก</label>
                  <textarea
                    rows={4}
                    value={draftOverview.executiveOverview}
                    onChange={(e) => setDraftOverview({ ...draftOverview, executiveOverview: e.target.value })}
                    className="w-full border border-slate-300 bg-white rounded-md px-3 py-2 text-xs text-slate-800 leading-relaxed"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600">
                    แนวทางการจัดการเรียนรู้ (Pedagogical Approach)
                  </label>
                  <textarea
                    rows={3}
                    value={draftOverview.pedagogicalApproach}
                    onChange={(e) => setDraftOverview({ ...draftOverview, pedagogicalApproach: e.target.value })}
                    className="w-full border border-slate-300 bg-white rounded-md px-3 py-2 text-xs text-slate-800 leading-relaxed"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingOverview(false);
                      setDraftOverview(null);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={saveEditOverview}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>บันทึก</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  {isManualEditing ? (
                    <div className="space-y-2">
                      <input
                        value={data.courseTitle}
                        onChange={(e) => onChange({ ...data, courseTitle: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900"
                      />
                      <textarea
                        rows={4}
                        value={data.executiveOverview}
                        onChange={(e) => onChange({ ...data, executiveOverview: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800"
                      />
                    </div>
                  ) : (
                    <>
                      <h3 className="text-lg font-semibold text-slate-900">{data.courseTitle}</h3>
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                        {data.executiveOverview || <span className="text-slate-400">ยังไม่ได้ระบุภาพรวมเนื้อหา</span>}
                      </p>
                    </>
                  )}
                </div>

                <div className="pt-4 border-t border-slate-200 space-y-2">
                  <div className="text-xs font-semibold text-teal-700">
                    แนวทางการจัดการเรียนรู้ (Pedagogical Approach)
                  </div>
                  {isManualEditing ? (
                    <textarea
                      rows={3}
                      value={data.pedagogicalApproach}
                      onChange={(e) => onChange({ ...data, pedagogicalApproach: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800"
                    />
                  ) : (
                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                      {data.pedagogicalApproach || <span className="text-slate-400">ยังไม่ได้ระบุแนวทางการจัดการเรียนรู้</span>}
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Multi-generational Communication Strategy */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Users className="w-4 h-4 text-blue-800" />
                <span>กลยุทธ์การสื่อสารและจัดประสบการณ์การเรียนรู้สำหรับผู้เรียนทุกเจเนอเรชัน</span>
              </div>
              {!isManualEditing && !editingGenStrategy && (
                <button
                  type="button"
                  onClick={openEditGenStrategy}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  <span>แก้ไขกลยุทธ์ Gen X / Y / Z</span>
                </button>
              )}
            </div>

            {!isManualEditing && editingGenStrategy && draftGenStrategy ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    { key: 'genX' as const, title: 'Gen X' },
                    { key: 'genY' as const, title: 'Gen Y (Millennials)' },
                    { key: 'genZ' as const, title: 'Gen Z' },
                  ].map((g) => (
                    <div key={g.key} className="border border-blue-200 rounded-xl p-3.5 bg-blue-50/30 space-y-1.5">
                      <label className="block text-xs font-semibold text-blue-900">{g.title}</label>
                      <textarea
                        rows={4}
                        value={draftGenStrategy[g.key]}
                        onChange={(e) =>
                          setDraftGenStrategy({ ...draftGenStrategy, [g.key]: e.target.value })
                        }
                        className="w-full border border-slate-300 bg-white rounded-md px-2.5 py-1.5 text-xs text-slate-800"
                      />
                    </div>
                  ))}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingGenStrategy(false);
                      setDraftGenStrategy(null);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={saveEditGenStrategy}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>บันทึกกลยุทธ์</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  { key: 'genX' as const, title: 'Gen X', sub: 'เน้นโครงสร้างชัดเจน ประสบการณ์จริง และการประยุกต์เชิงกลยุทธ์' },
                  { key: 'genY' as const, title: 'Gen Y (Millennials)', sub: 'เน้นความเชื่อมโยงเป้าหมาย การทำงานร่วมกัน และกรณีศึกษาร่วมสมัย' },
                  { key: 'genZ' as const, title: 'Gen Z', sub: 'เน้น Micro-learning ภาพและอินโฟกราฟิก การลงมือปฏิบัติทันที และ Interactive' },
                ].map((g) => (
                  <div key={g.key} className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-2">
                    <div>
                      <div className="text-sm font-semibold text-blue-900">{g.title}</div>
                      <div className="text-[11px] text-slate-500">{g.sub}</div>
                    </div>
                    {isManualEditing ? (
                      <textarea
                        rows={4}
                        value={data.generationalStrategy[g.key]}
                        onChange={(e) =>
                          onChange({
                            ...data,
                            generationalStrategy: {
                              ...data.generationalStrategy,
                              [g.key]: e.target.value,
                            },
                          })
                        }
                        className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-2 text-xs text-slate-800"
                      />
                    ) : (
                      <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                        {data.generationalStrategy[g.key] || '-'}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 15-Week Master Content Modules */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">
                โครงสร้างเนื้อหาหลักรายสัปดาห์ ({data.modules.length} สัปดาห์)
              </span>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {data.modules.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRenumberModules}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    <ListOrdered className="w-3.5 h-3.5" />
                    <span>เรียงเลขสัปดาห์ 1–{data.modules.length}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={openAddModule}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มสัปดาห์ / โมดูล</span>
                </button>
              </div>
            </div>

            {isAddingMod && newModDraft && (
              <div className="m-5 border border-blue-300 bg-blue-50/35 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-900">เพิ่มโมดูลรายสัปดาห์ใหม่</h4>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingMod(false);
                      setNewModDraft(null);
                      setNewConceptInput('');
                    }}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-3 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">สัปดาห์</label>
                    <input
                      value={newModDraft.weekLabel}
                      onChange={(e) => setNewModDraft({ ...newModDraft, weekLabel: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div className="md:col-span-5 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">ชื่อโมดูล</label>
                    <input
                      value={newModDraft.moduleTitle}
                      onChange={(e) => setNewModDraft({ ...newModDraft, moduleTitle: e.target.value })}
                      placeholder="ระบุชื่อโมดูลประจำสัปดาห์"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div className="md:col-span-4 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">รหัส CLO / LO / SLO</label>
                    <input
                      value={newModDraft.alignedCodes}
                      onChange={(e) => setNewModDraft({ ...newModDraft, alignedCodes: e.target.value })}
                      placeholder="เช่น CLO1, LO1, SLO1.1"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div className="md:col-span-7 space-y-2">
                    <label className="block text-[11px] font-medium text-slate-600">ประเด็นเนื้อหาหลัก (Core Concepts)</label>
                    {newModDraft.coreConcepts.length > 0 && (
                      <div className="space-y-1">
                        {newModDraft.coreConcepts.map((c, cIdx) => (
                          <div
                            key={cIdx}
                            className="flex items-start justify-between gap-2 bg-white border border-slate-200 rounded-md px-2.5 py-1 text-xs text-slate-800"
                          >
                            <span>{c}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setNewModDraft({
                                  ...newModDraft,
                                  coreConcepts: newModDraft.coreConcepts.filter((_, i) => i !== cIdx),
                                })
                              }
                              className="text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <input
                        value={newConceptInput}
                        onChange={(e) => setNewConceptInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addConceptToNewMod();
                          }
                        }}
                        placeholder="พิมพ์ประเด็นเนื้อหาแล้วกดเพิ่ม..."
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                      <button
                        type="button"
                        onClick={addConceptToNewMod}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 shrink-0 cursor-pointer"
                      >
                        เพิ่มประเด็น
                      </button>
                    </div>
                  </div>
                  <div className="md:col-span-5 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">ผลลัพธ์สำคัญ (Key Takeaway)</label>
                    <textarea
                      rows={3}
                      value={newModDraft.keyTakeaway}
                      onChange={(e) => setNewModDraft({ ...newModDraft, keyTakeaway: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingMod(false);
                      setNewModDraft(null);
                      setNewConceptInput('');
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={saveNewModule}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>บันทึกโมดูลใหม่</span>
                  </button>
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                    <th className="py-3 px-4 w-32">สัปดาห์</th>
                    <th className="py-3 px-4">ชื่อโมดูลและประเด็นเนื้อหาหลัก</th>
                    <th className="py-3 px-4 w-40">รหัส CLO / LO / SLO</th>
                    <th className="py-3 px-4 w-64">ผลลัพธ์สำคัญ (Key Takeaway)</th>
                    <th className="py-3 px-3 w-28 text-right whitespace-nowrap">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.modules.map((mod, idx) => {
                    if (!isManualEditing && editingModIdx === idx && draftMod) {
                      return (
                        <tr key={mod.id || idx} className="bg-blue-50/35 align-top">
                          <td className="p-3">
                            <input
                              value={draftMod.weekLabel}
                              onChange={(e) => setDraftMod({ ...draftMod, weekLabel: e.target.value })}
                              className="w-full border border-slate-300 bg-white rounded px-2 py-1.5 text-xs font-semibold"
                            />
                          </td>
                          <td className="p-3 space-y-2">
                            <input
                              value={draftMod.moduleTitle}
                              onChange={(e) => setDraftMod({ ...draftMod, moduleTitle: e.target.value })}
                              placeholder="ชื่อโมดูล"
                              className="w-full border border-slate-300 bg-white rounded px-2 py-1.5 text-xs font-semibold"
                            />
                            {draftMod.coreConcepts.length > 0 && (
                              <div className="space-y-1">
                                {draftMod.coreConcepts.map((c, cIdx) => (
                                  <div
                                    key={cIdx}
                                    className="flex items-start justify-between gap-2 bg-white border border-slate-200 rounded px-2 py-1 text-xs text-slate-800"
                                  >
                                    <span>{c}</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDraftMod({
                                          ...draftMod,
                                          coreConcepts: draftMod.coreConcepts.filter((_, i) => i !== cIdx),
                                        })
                                      }
                                      className="text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                            <div className="flex items-center gap-1.5">
                              <input
                                value={editConceptInput}
                                onChange={(e) => setEditConceptInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    addConceptToDraftMod();
                                  }
                                }}
                                placeholder="เพิ่มประเด็นเนื้อหาหลัก..."
                                className="flex-1 min-w-0 border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                              <button
                                type="button"
                                onClick={addConceptToDraftMod}
                                className="px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 shrink-0 cursor-pointer"
                              >
                                เพิ่ม
                              </button>
                            </div>
                          </td>
                          <td className="p-3">
                            <input
                              value={draftMod.alignedCodes}
                              onChange={(e) => setDraftMod({ ...draftMod, alignedCodes: e.target.value })}
                              className="w-full border border-slate-300 bg-white rounded px-2 py-1.5 text-xs"
                            />
                          </td>
                          <td className="p-3">
                            <textarea
                              rows={3}
                              value={draftMod.keyTakeaway}
                              onChange={(e) => setDraftMod({ ...draftMod, keyTakeaway: e.target.value })}
                              className="w-full border border-slate-300 bg-white rounded px-2 py-1.5 text-xs"
                            />
                          </td>
                          <td className="p-3 text-right">
                            <div className="flex flex-col gap-1 items-end">
                              <button
                                type="button"
                                onClick={saveEditModule}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 whitespace-nowrap cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                <span>บันทึก</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingModIdx(null);
                                  setDraftMod(null);
                                  setEditConceptInput('');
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
                      <tr key={mod.id || idx} className="align-top hover:bg-slate-50/50">
                        <td className="py-3 px-4 font-semibold text-blue-800 tabular-nums whitespace-nowrap">
                          {isManualEditing ? (
                            <input
                              value={mod.weekLabel}
                              onChange={(e) => updateModuleDirect(idx, { weekLabel: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            mod.weekLabel
                          )}
                        </td>
                        <td className="py-3 px-4 space-y-1.5">
                          {isManualEditing ? (
                            <>
                              <input
                                value={mod.moduleTitle}
                                onChange={(e) => updateModuleDirect(idx, { moduleTitle: e.target.value })}
                                placeholder="ชื่อโมดูล"
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs font-semibold"
                              />
                              <textarea
                                rows={3}
                                value={mod.coreConcepts.join('\n')}
                                onChange={(e) =>
                                  updateModuleDirect(idx, {
                                    coreConcepts: linesToArray(e.target.value),
                                  })
                                }
                                placeholder="ประเด็นเนื้อหาหลัก (แยกแต่ละข้อด้วยบรรทัดใหม่)"
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            </>
                          ) : (
                            <>
                              <div className="text-sm font-semibold text-slate-900">
                                {mod.moduleTitle || <span className="text-slate-400 font-normal">ยังไม่ได้ระบุชื่อโมดูล</span>}
                              </div>
                              {mod.coreConcepts.length > 0 && (
                                <ul className="space-y-0.5 text-slate-700 leading-relaxed">
                                  {mod.coreConcepts.map((c, i) => (
                                    <li key={i}>• {c}</li>
                                  ))}
                                </ul>
                              )}
                            </>
                          )}
                        </td>
                        <td className="py-3 px-4 text-teal-800 font-medium">
                          {isManualEditing ? (
                            <input
                              value={mod.alignedCodes}
                              onChange={(e) => updateModuleDirect(idx, { alignedCodes: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            mod.alignedCodes || '-'
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-700 leading-relaxed">
                          {isManualEditing ? (
                            <textarea
                              rows={2}
                              value={mod.keyTakeaway}
                              onChange={(e) => updateModuleDirect(idx, { keyTakeaway: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            mod.keyTakeaway || '-'
                          )}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {!isManualEditing && (
                              <button
                                type="button"
                                onClick={() => startEditModule(idx)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>แก้ไข</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => removeModule(idx)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 cursor-pointer"
                              aria-label="ลบโมดูล"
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

            {data.modules.length > 0 && !isAddingMod && (
              <div className="px-6 py-3 bg-slate-50/50 border-t border-slate-200 flex justify-end">
                <button
                  type="button"
                  onClick={openAddModule}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มสัปดาห์ / โมดูลใหม่ต่อท้าย</span>
                </button>
              </div>
            )}
          </div>

          {/* Core References (APA 7th) */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <BookMarked className="w-4 h-4 text-teal-600" />
              <span>บรรณานุกรมและแหล่งอ้างอิงหลักประจำรายวิชา (APA 7th Edition)</span>
            </div>

            {isManualEditing ? (
              <textarea
                rows={6}
                value={data.coreReferences.join('\n')}
                onChange={(e) =>
                  onChange({
                    ...data,
                    coreReferences: linesToArray(e.target.value),
                  })
                }
                placeholder="ใส่รายการอ้างอิง APA 7th แยกแต่ละรายการด้วยบรรทัดใหม่"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800"
              />
            ) : (
              <div className="space-y-3">
                {data.coreReferences.length > 0 ? (
                  <ol className="space-y-2 text-xs text-slate-700 leading-relaxed">
                    {data.coreReferences.map((ref, idx) => (
                      <li
                        key={idx}
                        className="flex items-start justify-between gap-3 py-1.5 border-b border-slate-100 last:border-b-0"
                      >
                        {editingRefIdx === idx ? (
                          <div className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <input
                              type="text"
                              value={draftRefText}
                              onChange={(e) => setDraftRefText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  saveEditRef();
                                }
                              }}
                              className="flex-1 border border-slate-300 rounded-md px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:border-blue-700"
                            />
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={saveEditRef}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                <span>บันทึก</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRefIdx(null);
                                  setDraftRefText('');
                                }}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                              >
                                ยกเลิก
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <span className="flex-1">
                              <strong className="font-mono text-slate-500 mr-2">{idx + 1}.</strong>
                              {ref}
                            </span>
                            <div className="inline-flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => startEditRef(idx)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>แก้ไข</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => removeReference(idx)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 cursor-pointer"
                                aria-label="ลบรายการอ้างอิง"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>ลบ</span>
                              </button>
                            </div>
                          </>
                        )}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-xs text-slate-400">ยังไม่มีรายการอ้างอิง</p>
                )}

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <input
                    type="text"
                    value={newRefInput}
                    onChange={(e) => setNewRefInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddReference();
                      }
                    }}
                    placeholder="เพิ่มรายการอ้างอิง APA 7th ใหม่..."
                    className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                  <button
                    type="button"
                    onClick={handleAddReference}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มอ้างอิง</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
