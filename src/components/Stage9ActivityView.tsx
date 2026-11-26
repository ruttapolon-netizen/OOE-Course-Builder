import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Award,
  Check,
  FileSpreadsheet,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { RubricCriterion, Stage9ActivityData } from '../types/studio';
import { AcademicMarkdown } from './AcademicMarkdown';

interface Stage9ActivityViewProps {
  weekNumber: number;
  weekTopic: string;
  data: Stage9ActivityData | null;
  isGenerating: boolean;
  stageMessage: string;
  error: string | null;
  isManualEditing: boolean;
  onGenerate: () => void;
  onChange: (updated: Stage9ActivityData) => void;
}

export const Stage9ActivityView: React.FC<Stage9ActivityViewProps> = ({
  weekNumber,
  weekTopic,
  data,
  isGenerating,
  stageMessage,
  error,
  isManualEditing,
  onGenerate,
  onChange,
}) => {
  const [editingMeta, setEditingMeta] = useState(false);
  const [editingScenario, setEditingScenario] = useState(false);
  const [editingWorksheet, setEditingWorksheet] = useState(false);
  const [editingStepIdx, setEditingStepIdx] = useState<number | null>(null);
  const [editingRubricId, setEditingRubricId] = useState<string | null>(null);
  const [newSloInput, setNewSloInput] = useState('');
  const [newStepInput, setNewStepInput] = useState('');
  const [undoSnapshot, setUndoSnapshot] = useState<{
    label: string;
    previous: Stage9ActivityData;
  } | null>(null);

  const totalRubricPoints =
    data?.rubric.reduce((sum, r) => sum + (Number(r.weightPoints) || 0), 0) ?? 0;

  const commitWithUndo = (label: string, next: Stage9ActivityData) => {
    if (data) {
      setUndoSnapshot({ label, previous: data });
    }
    onChange(next);
  };

  const handleUndo = () => {
    if (!undoSnapshot) return;
    onChange(undoSnapshot.previous);
    setUndoSnapshot(null);
  };

  const handleCreateManual = () => {
    const manual: Stage9ActivityData = {
      weekNumber,
      weekLabel: `สัปดาห์ที่ ${weekNumber}`,
      topicTitle: weekTopic || `หัวข้อสัปดาห์ที่ ${weekNumber}`,
      activityTitle: weekTopic
        ? `กิจกรรม Active Learning: ${weekTopic}`
        : `กิจกรรม Active Learning สัปดาห์ที่ ${weekNumber}`,
      activityType: 'Case Study / Workshop',
      groupMode: 'กลุ่มละ 3–4 คน',
      durationMinutes: 30,
      alignedSloCodes: [`SLO${weekNumber}.1`],
      scenarioOrPrompt: 'ระบุสถานการณ์จำลองหรือโจทย์กิจกรรมสำหรับผู้เรียน...',
      stepByStepInstructions: [
        'แบ่งกลุ่มและศึกษากรณีศึกษาตามโจทย์ที่กำหนด (5 นาที)',
        'ร่วมกันวิเคราะห์ประเด็นสำคัญและบันทึกลงในใบงาน (15 นาที)',
        'นำเสนอข้อสรุปและแลกเปลี่ยนความคิดเห็นในชั้นเรียน (10 นาที)',
      ],
      worksheetTemplateMarkdown:
        '### ใบงานกิจกรรมประจำสัปดาห์\n\n**ชื่อ-สกุล / กลุ่ม:** __________________________\n\n| ประเด็นวิเคราะห์ | ข้อค้นพบ / แนวทางแก้ไข | เหตุผลสนับสนุน |\n| --- | --- | --- |\n| 1. | | |\n| 2. | | |',
      rubric: [
        {
          id: `rub-${Date.now()}`,
          criterion: 'ความถูกต้องและความครบถ้วนของการวิเคราะห์',
          sloCode: `SLO${weekNumber}.1`,
          weightPoints: 5,
          excellent: 'วิเคราะห์ประเด็นครบถ้วน แม่นยำ เชื่อมโยงหลักการได้ชัดเจน',
          good: 'วิเคราะห์ประเด็นหลักได้ครบถ้วนและถูกต้องเป็นส่วนใหญ่',
          fair: 'วิเคราะห์ได้บางส่วน ยังขาดรายละเอียดหรือเหตุผลสนับสนุน',
          needsImprovement: 'ไม่สามารถวิเคราะห์ประเด็นหลักได้ตรงตามโจทย์',
        },
      ],
      generatedAt: new Date().toISOString(),
    };
    onChange(manual);
    setEditingMeta(true);
  };

  // SLO tag helpers
  const handleAddSloCode = () => {
    if (!data) return;
    const trimmed = newSloInput.trim();
    if (!trimmed) return;
    if (!data.alignedSloCodes.includes(trimmed)) {
      onChange({ ...data, alignedSloCodes: [...data.alignedSloCodes, trimmed] });
    }
    setNewSloInput('');
  };

  const handleRemoveSloCode = (code: string) => {
    if (!data) return;
    commitWithUndo(`ลบรหัส ${code}`, {
      ...data,
      alignedSloCodes: data.alignedSloCodes.filter((c) => c !== code),
    });
  };

  // Step-by-step instructions helpers
  const handleAddStep = () => {
    if (!data) return;
    const text = newStepInput.trim();
    if (!text) return;
    const nextSteps = [...data.stepByStepInstructions, text];
    onChange({ ...data, stepByStepInstructions: nextSteps });
    setNewStepInput('');
  };

  const handleUpdateStep = (idx: number, value: string) => {
    if (!data) return;
    const next = [...data.stepByStepInstructions];
    next[idx] = value;
    onChange({ ...data, stepByStepInstructions: next });
  };

  const handleMoveStep = (idx: number, dir: -1 | 1) => {
    if (!data) return;
    const target = idx + dir;
    if (target < 0 || target >= data.stepByStepInstructions.length) return;
    const next = [...data.stepByStepInstructions];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange({ ...data, stepByStepInstructions: next });
    if (editingStepIdx === idx) setEditingStepIdx(target);
  };

  const handleRemoveStep = (idx: number) => {
    if (!data) return;
    commitWithUndo(`ลบขั้นตอนที่ ${idx + 1}`, {
      ...data,
      stepByStepInstructions: data.stepByStepInstructions.filter((_, i) => i !== idx),
    });
    if (editingStepIdx === idx) setEditingStepIdx(null);
  };

  // Rubric helpers
  const updateRubric = (index: number, patch: Partial<RubricCriterion>) => {
    if (!data) return;
    const next = [...data.rubric];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, rubric: next });
  };

  const addRubricRow = () => {
    if (!data) return;
    const newId = `rub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    onChange({
      ...data,
      rubric: [
        ...data.rubric,
        {
          id: newId,
          criterion: 'เกณฑ์การประเมินใหม่',
          sloCode: data.alignedSloCodes[0] || `SLO${weekNumber}.1`,
          weightPoints: 5,
          excellent: '',
          good: '',
          fair: '',
          needsImprovement: '',
        },
      ],
    });
    setEditingRubricId(newId);
  };

  const removeRubricRow = (index: number) => {
    if (!data) return;
    const removed = data.rubric[index];
    commitWithUndo(`ลบเกณฑ์ "${removed?.criterion || `#${index + 1}`}"`, {
      ...data,
      rubric: data.rubric.filter((_, i) => i !== index),
    });
    if (removed && editingRubricId === removed.id) {
      setEditingRubricId(null);
    }
  };

  const showMetaEditor = isManualEditing || editingMeta;
  const showScenarioEditor = isManualEditing || editingScenario;
  const showWorksheetEditor = isManualEditing || editingWorksheet;

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-800">
            <Layers className="w-4 h-4 text-teal-600" />
            <span className="tabular-nums">
              กิจกรรม Active Learning · ใบงานแม่แบบ (Worksheet) · Scoring Rubric · สัปดาห์ที่ {weekNumber}
            </span>
          </div>
          <p className="text-sm text-slate-600">
            {weekTopic
              ? `หัวข้อ: ${weekTopic}`
              : 'ออกแบบกิจกรรมเชิงปฏิบัติการ (PBL / Case Study / Workshop) พร้อมใบงานและรูบริกประเมินผล 4 ระดับเชื่อมโยง SLO'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!data && !isGenerating && (
            <button
              type="button"
              onClick={handleCreateManual}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4 text-blue-800" />
              <span>สร้างกิจกรรมด้วยตนเอง</span>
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
                <span>กำลังออกแบบกิจกรรมและรูบริก...</span>
              </>
            ) : data ? (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>สร้างกิจกรรมใหม่ด้วย AI</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>สร้างกิจกรรม ใบงาน และรูบริก</span>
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

      {undoSnapshot && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-900">
          <span>ดำเนินการ: {undoSnapshot.label}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex items-center gap-1 px-2.5 py-1 font-semibold text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-md cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>ย้อนกลับ</span>
            </button>
            <button
              type="button"
              onClick={() => setUndoSnapshot(null)}
              className="p-1 text-amber-700 hover:text-amber-950 cursor-pointer"
              aria-label="ปิดแถบย้อนกลับ"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {isGenerating && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="flex items-center gap-3 text-sm font-medium text-slate-800">
            <Loader2 className="w-5 h-5 animate-spin text-blue-700 shrink-0" />
            <span>
              {stageMessage || `กำลังออกแบบกิจกรรม Active Learning และ Rubric สัปดาห์ที่ ${weekNumber}...`}
            </span>
          </div>
          <div className="space-y-3 animate-pulse">
            <div className="h-24 bg-slate-100 rounded-xl" />
            <div className="h-36 bg-slate-100 rounded-xl" />
          </div>
        </div>
      )}

      {!isGenerating && !data && (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-4">
          <p className="text-sm font-medium text-slate-800">
            ยังไม่ได้สร้างกิจกรรมรายสัปดาห์สำหรับสัปดาห์ที่ {weekNumber}
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            กดปุ่มให้ AI สร้างโจทย์กิจกรรม Active Learning ขั้นตอนการดำเนินงาน ใบงานแม่แบบ และเกณฑ์รูบริก 4 ระดับ หรือกดสร้างด้วยตนเองเพื่อกรอกและแก้ไขข้อมูลได้ทันที
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleCreateManual}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>สร้างกิจกรรมด้วยตนเอง</span>
            </button>
          </div>
        </div>
      )}

      {!isGenerating && data && (
        <div className="space-y-5">
          {/* Activity Overview & Instructions */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="text-xs font-semibold text-blue-800">ข้อมูลกิจกรรมและผลลัพธ์การเรียนรู้</div>
                {!isManualEditing && (
                  <button
                    type="button"
                    onClick={() => setEditingMeta((prev) => !prev)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                      editingMeta
                        ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                        : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {editingMeta ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>เสร็จสิ้น</span>
                      </>
                    ) : (
                      <>
                        <Pencil className="w-3.5 h-3.5" />
                        <span>แก้ไขข้อมูลกิจกรรม</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {showMetaEditor ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        ชื่อกิจกรรม
                      </label>
                      <input
                        value={data.activityTitle}
                        onChange={(e) => onChange({ ...data, activityTitle: e.target.value })}
                        placeholder="ชื่อกิจกรรม"
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        รูปแบบกิจกรรม
                      </label>
                      <input
                        value={data.activityType}
                        onChange={(e) => onChange({ ...data, activityType: e.target.value })}
                        placeholder="รูปแบบกิจกรรม (เช่น PBL, Case Study)"
                        className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        การจัดกลุ่ม
                      </label>
                      <input
                        value={data.groupMode}
                        onChange={(e) => onChange({ ...data, groupMode: e.target.value })}
                        placeholder="การจัดกลุ่ม (เช่น กลุ่มละ 4 คน)"
                        className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        ระยะเวลา (นาที)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={180}
                        value={data.durationMinutes}
                        onChange={(e) =>
                          onChange({ ...data, durationMinutes: Number(e.target.value) || 30 })
                        }
                        className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        เพิ่มรหัส SLO ที่เชื่อมโยง
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          value={newSloInput}
                          onChange={(e) => setNewSloInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddSloCode();
                            }
                          }}
                          placeholder={`เช่น SLO${weekNumber}.1`}
                          className="flex-1 border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleAddSloCode}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>เพิ่ม</span>
                        </button>
                      </div>
                    </div>
                  </div>
                  {data.alignedSloCodes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {data.alignedSloCodes.map((code) => (
                        <span
                          key={code}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md"
                        >
                          <span>{code}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveSloCode(code)}
                            className="text-teal-600 hover:text-red-600 cursor-pointer"
                            aria-label={`ลบ ${code}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <h3 className="text-lg font-semibold text-slate-900">{data.activityTitle}</h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
                    <span className="font-semibold text-blue-800">{data.activityType}</span>
                    <span className="text-slate-300">·</span>
                    <span>{data.groupMode}</span>
                    <span className="text-slate-300">·</span>
                    <span>ระยะเวลา {data.durationMinutes} นาที</span>
                    <span className="text-slate-300">·</span>
                    <span className="font-semibold text-teal-700">
                      SLO: {data.alignedSloCodes.join(', ') || '-'}
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Scenario / Prompt */}
            <div className="pt-4 border-t border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-blue-800">โจทย์ / สถานการณ์จำลองกิจกรรม</div>
                {!isManualEditing && (
                  <button
                    type="button"
                    onClick={() => setEditingScenario((prev) => !prev)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                      editingScenario
                        ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                        : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {editingScenario ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>เสร็จสิ้น</span>
                      </>
                    ) : (
                      <>
                        <Pencil className="w-3.5 h-3.5" />
                        <span>แก้ไขโจทย์</span>
                      </>
                    )}
                  </button>
                )}
              </div>
              {showScenarioEditor ? (
                <textarea
                  rows={4}
                  value={data.scenarioOrPrompt}
                  onChange={(e) => onChange({ ...data, scenarioOrPrompt: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800"
                />
              ) : (
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {data.scenarioOrPrompt || '-'}
                </p>
              )}
            </div>

            {/* Step-by-step Instructions with Always-Visible Add / Edit / Delete */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-teal-800 tabular-nums">
                  ขั้นตอนการดำเนินกิจกรรม ({data.stepByStepInstructions.length} ขั้นตอน)
                </div>
              </div>

              <div className="space-y-2">
                {data.stepByStepInstructions.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">ยังไม่มีขั้นตอนกิจกรรม เพิ่มขั้นตอนด้านล่าง</p>
                ) : (
                  data.stepByStepInstructions.map((step, idx) => {
                    const isRowEditing = isManualEditing || editingStepIdx === idx;
                    return (
                      <div
                        key={idx}
                        className="flex items-start gap-2.5 p-2.5 bg-slate-50/70 border border-slate-200/80 rounded-lg"
                      >
                        <span className="mt-0.5 text-xs font-mono font-semibold text-teal-800 tabular-nums shrink-0 w-6">
                          {idx + 1}.
                        </span>
                        <div className="flex-1 min-w-0">
                          {isRowEditing ? (
                            <textarea
                              rows={2}
                              value={step}
                              onChange={(e) => handleUpdateStep(idx, e.target.value)}
                              className="w-full bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-xs text-slate-800"
                            />
                          ) : (
                            <p className="text-sm text-slate-700 leading-relaxed">{step}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveStep(idx, -1)}
                            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                            title="ย้ายขึ้น"
                            aria-label="ย้ายขั้นตอนขึ้น"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === data.stepByStepInstructions.length - 1}
                            onClick={() => handleMoveStep(idx, 1)}
                            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                            title="ย้ายลง"
                            aria-label="ย้ายขั้นตอนลง"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          {!isManualEditing && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingStepIdx((prev) => (prev === idx ? null : idx))
                              }
                              className="p-1 text-slate-500 hover:text-blue-800 cursor-pointer"
                              title={editingStepIdx === idx ? 'บันทึกขั้นตอน' : 'แก้ไขขั้นตอน'}
                              aria-label="แก้ไขขั้นตอน"
                            >
                              {editingStepIdx === idx ? (
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                              ) : (
                                <Pencil className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveStep(idx)}
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            title="ลบขั้นตอน"
                            aria-label="ลบขั้นตอน"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Add Step Bar */}
              <div className="flex items-center gap-2">
                <input
                  value={newStepInput}
                  onChange={(e) => setNewStepInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddStep();
                    }
                  }}
                  placeholder="พิมพ์ขั้นตอนกิจกรรมใหม่แล้วกด Enter หรือปุ่มเพิ่มขั้นตอน..."
                  className="flex-1 border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-800 bg-white"
                />
                <button
                  type="button"
                  onClick={handleAddStep}
                  disabled={!newStepInput.trim()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มขั้นตอน</span>
                </button>
              </div>
            </div>
          </div>

          {/* Worksheet Template */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <FileSpreadsheet className="w-4 h-4 text-blue-800" />
                <span>ใบงานแม่แบบสำหรับผู้เรียน (Worksheet Template)</span>
              </div>
              <div className="flex items-center gap-2">
                {!isManualEditing && (
                  <button
                    type="button"
                    onClick={() => setEditingWorksheet((prev) => !prev)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                      editingWorksheet
                        ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                        : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {editingWorksheet ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>เสร็จสิ้น</span>
                      </>
                    ) : (
                      <>
                        <Pencil className="w-3.5 h-3.5" />
                        <span>แก้ไขใบงาน</span>
                      </>
                    )}
                  </button>
                )}
                {data.worksheetTemplateMarkdown.trim() && (
                  <button
                    type="button"
                    onClick={() =>
                      commitWithUndo('ล้างเนื้อหาใบงานแม่แบบ', {
                        ...data,
                        worksheetTemplateMarkdown: '',
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>ล้างใบงาน</span>
                  </button>
                )}
              </div>
            </div>
            <div className="p-6">
              {showWorksheetEditor ? (
                <textarea
                  rows={10}
                  value={data.worksheetTemplateMarkdown}
                  onChange={(e) => onChange({ ...data, worksheetTemplateMarkdown: e.target.value })}
                  placeholder="พิมพ์หรือแก้ไขโครงสร้างใบงานสำหรับผู้เรียน..."
                  className="w-full border border-slate-300 rounded-lg px-3.5 py-2.5 text-xs font-mono text-slate-800"
                />
              ) : data.worksheetTemplateMarkdown.trim() ? (
                <div className="prose-sm max-w-none">
                  <AcademicMarkdown content={data.worksheetTemplateMarkdown} />
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">
                  ยังไม่มีเนื้อหาใบงาน กด &quot;แก้ไขใบงาน&quot; เพื่อเพิ่มเนื้อหา
                </p>
              )}
            </div>
          </div>

          {/* 4-Level Scoring Rubric with Always-Visible Add / Edit / Delete */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Award className="w-4 h-4 text-teal-600" />
                <span className="tabular-nums">
                  เกณฑ์การให้คะแนน (Scoring Rubric 4 ระดับ · รวม {totalRubricPoints} คะแนน)
                </span>
              </div>
              <button
                type="button"
                onClick={addRubricRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>เพิ่มเกณฑ์ประเมิน</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                    <th className="py-3 px-3.5 w-48">เกณฑ์ประเมิน / SLO / คะแนน</th>
                    <th className="py-3 px-3.5 text-emerald-800">ดีเยี่ยม (4)</th>
                    <th className="py-3 px-3.5 text-blue-800">ดี (3)</th>
                    <th className="py-3 px-3.5 text-amber-800">พอใช้ (2)</th>
                    <th className="py-3 px-3.5 text-slate-700">ควรปรับปรุง (1)</th>
                    <th className="py-3 px-2.5 w-20 text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.rubric.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 px-4 text-center text-xs text-slate-400">
                        ยังไม่มีเกณฑ์การประเมิน กดปุ่ม &quot;เพิ่มเกณฑ์ประเมิน&quot; ด้านบนเพื่อเพิ่มรายการ
                      </td>
                    </tr>
                  ) : (
                    data.rubric.map((r, idx) => {
                      const rowId = r.id || `rub-idx-${idx}`;
                      const isRowEditing = isManualEditing || editingRubricId === rowId;
                      return (
                        <tr key={rowId} className="align-top hover:bg-slate-50/50">
                          <td className="py-3 px-3.5">
                            {isRowEditing ? (
                              <div className="space-y-1.5">
                                <input
                                  value={r.criterion}
                                  onChange={(e) => updateRubric(idx, { criterion: e.target.value })}
                                  placeholder="ชื่อเกณฑ์ประเมิน"
                                  className="w-full border border-slate-300 rounded px-2 py-1 text-xs font-semibold bg-white"
                                />
                                <div className="flex items-center gap-1">
                                  <input
                                    value={r.sloCode}
                                    onChange={(e) => updateRubric(idx, { sloCode: e.target.value })}
                                    className="w-24 border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                                    placeholder="SLO"
                                  />
                                  <input
                                    type="number"
                                    min={1}
                                    max={100}
                                    value={r.weightPoints}
                                    onChange={(e) =>
                                      updateRubric(idx, {
                                        weightPoints: Math.max(1, Number(e.target.value) || 1),
                                      })
                                    }
                                    className="w-16 border border-slate-300 rounded px-2 py-1 text-xs text-center bg-white"
                                  />
                                </div>
                              </div>
                            ) : (
                              <div>
                                <div className="font-semibold text-slate-900">{r.criterion}</div>
                                <div className="mt-0.5 text-[11px] font-medium text-teal-700 tabular-nums">
                                  {r.sloCode} · {r.weightPoints} คะแนน
                                </div>
                              </div>
                            )}
                          </td>
                          {(['excellent', 'good', 'fair', 'needsImprovement'] as const).map(
                            (level) => (
                              <td key={level} className="py-3 px-3.5 text-slate-700 leading-relaxed">
                                {isRowEditing ? (
                                  <textarea
                                    rows={3}
                                    value={r[level]}
                                    onChange={(e) => updateRubric(idx, { [level]: e.target.value })}
                                    className="w-full border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                                  />
                                ) : (
                                  r[level] || '-'
                                )}
                              </td>
                            )
                          )}
                          <td className="py-3 px-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {!isManualEditing && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingRubricId((prev) => (prev === rowId ? null : rowId))
                                  }
                                  className="p-1 text-slate-500 hover:text-blue-800 cursor-pointer"
                                  title={editingRubricId === rowId ? 'บันทึกแถวนี้' : 'แก้ไขแถวนี้'}
                                  aria-label="แก้ไขเกณฑ์รูบริก"
                                >
                                  {editingRubricId === rowId ? (
                                    <Check className="w-4 h-4 text-emerald-700" />
                                  ) : (
                                    <Pencil className="w-4 h-4" />
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => removeRubricRow(idx)}
                                className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                title="ลบเกณฑ์ประเมินนี้"
                                aria-label="ลบเกณฑ์รูบริก"
                              >
                                <Trash2 className="w-4 h-4" />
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
        </div>
      )}
    </div>
  );
};
