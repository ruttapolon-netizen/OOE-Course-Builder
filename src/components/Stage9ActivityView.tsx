import React from 'react';
import {
  AlertTriangle,
  Award,
  FileSpreadsheet,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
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
  const totalRubricPoints =
    data?.rubric.reduce((sum, r) => sum + (Number(r.weightPoints) || 0), 0) ?? 0;

  const updateRubric = (index: number, patch: Partial<RubricCriterion>) => {
    if (!data) return;
    const next = [...data.rubric];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, rubric: next });
  };

  const addRubricRow = () => {
    if (!data) return;
    onChange({
      ...data,
      rubric: [
        ...data.rubric,
        {
          id: `rub-${Date.now()}`,
          criterion: 'เกณฑ์การประเมินใหม่',
          sloCode: `SLO${weekNumber}.1`,
          weightPoints: 5,
          excellent: '',
          good: '',
          fair: '',
          needsImprovement: '',
        },
      ],
    });
  };

  const removeRubricRow = (index: number) => {
    if (!data) return;
    onChange({ ...data, rubric: data.rubric.filter((_, i) => i !== index) });
  };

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
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800">
            ยังไม่ได้สร้างกิจกรรมรายสัปดาห์สำหรับสัปดาห์ที่ {weekNumber}
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            กดปุ่มด้านบนเพื่อให้ AI สร้างโจทย์กิจกรรม Active Learning ขั้นตอนการดำเนินงาน ใบงานแม่แบบ และเกณฑ์รูบริก 4 ระดับ
          </p>
        </div>
      )}

      {!isGenerating && data && (
        <div className="space-y-5">
          {/* Activity Overview & Instructions */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="space-y-2">
              {isManualEditing ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <input
                    value={data.activityTitle}
                    onChange={(e) => onChange({ ...data, activityTitle: e.target.value })}
                    placeholder="ชื่อกิจกรรม"
                    className="md:col-span-2 border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900"
                  />
                  <input
                    value={data.activityType}
                    onChange={(e) => onChange({ ...data, activityType: e.target.value })}
                    placeholder="รูปแบบกิจกรรม (เช่น PBL, Case Study)"
                    className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                  />
                  <input
                    value={data.groupMode}
                    onChange={(e) => onChange({ ...data, groupMode: e.target.value })}
                    placeholder="การจัดกลุ่ม"
                    className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min={5}
                    max={180}
                    value={data.durationMinutes}
                    onChange={(e) =>
                      onChange({ ...data, durationMinutes: Number(e.target.value) || 30 })
                    }
                    className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                  />
                  <input
                    value={data.alignedSloCodes.join(', ')}
                    onChange={(e) =>
                      onChange({
                        ...data,
                        alignedSloCodes: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="รหัส SLO ที่เชื่อมโยง (คั่นด้วยจุลภาค)"
                    className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                  />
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

            <div className="pt-4 border-t border-slate-200 space-y-2">
              <div className="text-xs font-semibold text-blue-800">โจทย์ / สถานการณ์จำลองกิจกรรม</div>
              {isManualEditing ? (
                <textarea
                  rows={4}
                  value={data.scenarioOrPrompt}
                  onChange={(e) => onChange({ ...data, scenarioOrPrompt: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800"
                />
              ) : (
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {data.scenarioOrPrompt}
                </p>
              )}
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-2">
              <div className="text-xs font-semibold text-teal-800">ขั้นตอนการดำเนินกิจกรรม</div>
              {isManualEditing ? (
                <textarea
                  rows={5}
                  value={data.stepByStepInstructions.join('\n')}
                  onChange={(e) =>
                    onChange({
                      ...data,
                      stepByStepInstructions: e.target.value.split('\n').filter((s) => s.trim()),
                    })
                  }
                  placeholder="แยกแต่ละขั้นตอนด้วยการขึ้นบรรทัดใหม่"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800"
                />
              ) : (
                <ol className="list-decimal list-inside space-y-1.5 text-sm text-slate-700 leading-relaxed">
                  {data.stepByStepInstructions.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              )}
            </div>
          </div>

          {/* Worksheet Template */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <FileSpreadsheet className="w-4 h-4 text-blue-800" />
              <span>ใบงานแม่แบบสำหรับผู้เรียน (Worksheet Template)</span>
            </div>
            <div className="p-6">
              {isManualEditing ? (
                <textarea
                  rows={10}
                  value={data.worksheetTemplateMarkdown}
                  onChange={(e) => onChange({ ...data, worksheetTemplateMarkdown: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3.5 py-2.5 text-xs font-mono text-slate-800"
                />
              ) : (
                <div className="prose-sm max-w-none">
                  <AcademicMarkdown content={data.worksheetTemplateMarkdown} />
                </div>
              )}
            </div>
          </div>

          {/* 4-Level Scoring Rubric */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Award className="w-4 h-4 text-teal-600" />
                <span className="tabular-nums">
                  เกณฑ์การให้คะแนน (Scoring Rubric 4 ระดับ · รวม {totalRubricPoints} คะแนน)
                </span>
              </div>
              {isManualEditing && (
                <button
                  type="button"
                  onClick={addRubricRow}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มเกณฑ์ประเมิน</span>
                </button>
              )}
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
                    {isManualEditing && <th className="py-3 px-2 w-10" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.rubric.map((r, idx) => (
                    <tr key={r.id || idx} className="align-top hover:bg-slate-50/50">
                      <td className="py-3 px-3.5">
                        {isManualEditing ? (
                          <div className="space-y-1">
                            <input
                              value={r.criterion}
                              onChange={(e) => updateRubric(idx, { criterion: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs font-semibold"
                            />
                            <div className="flex items-center gap-1">
                              <input
                                value={r.sloCode}
                                onChange={(e) => updateRubric(idx, { sloCode: e.target.value })}
                                className="w-24 border border-slate-300 rounded px-2 py-1 text-xs"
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
                                className="w-16 border border-slate-300 rounded px-2 py-1 text-xs text-center"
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
                      {(['excellent', 'good', 'fair', 'needsImprovement'] as const).map((level) => (
                        <td key={level} className="py-3 px-3.5 text-slate-700 leading-relaxed">
                          {isManualEditing ? (
                            <textarea
                              rows={3}
                              value={r[level]}
                              onChange={(e) => updateRubric(idx, { [level]: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            r[level]
                          )}
                        </td>
                      ))}
                      {isManualEditing && (
                        <td className="py-3 px-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeRubricRow(idx)}
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            aria-label="ลบเกณฑ์รูบริก"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
