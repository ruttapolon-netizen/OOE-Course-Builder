import React from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckSquare,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { LessonPlanEntry, Stage7LessonPlanData } from '../types/studio';

interface Stage7LessonPlanViewProps {
  weekNumber: number;
  weekTopic: string;
  data: Stage7LessonPlanData | null;
  isGenerating: boolean;
  stageMessage: string;
  error: string | null;
  isManualEditing: boolean;
  onGenerate: () => void;
  onChange: (updated: Stage7LessonPlanData) => void;
}

export const Stage7LessonPlanView: React.FC<Stage7LessonPlanViewProps> = ({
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
  const totalMinutes =
    data?.entries.reduce((sum, e) => sum + (Number(e.durationMinutes) || 0), 0) ?? 0;

  const updateEntry = (index: number, patch: Partial<LessonPlanEntry>) => {
    if (!data) return;
    const next = [...data.entries];
    next[index] = { ...next[index], ...patch };
    onChange({
      ...data,
      entries: next,
      totalDurationMinutes: next.reduce((sum, e) => sum + (Number(e.durationMinutes) || 0), 0),
    });
  };

  const addEntry = () => {
    if (!data) return;
    onChange({
      ...data,
      entries: [
        ...data.entries,
        {
          id: `lp-${Date.now()}`,
          timeRange: '00:00–00:15',
          durationMinutes: 15,
          phase: 'ขั้นจัดกิจกรรมการเรียนรู้',
          topic: '',
          onsiteActivity: '',
          onlineActivity: '',
          mediaAndTools: '',
          alignedSlo: `SLO${weekNumber}.1`,
          assessmentMethod: '',
        },
      ],
    });
  };

  const removeEntry = (index: number) => {
    if (!data) return;
    const next = data.entries.filter((_, i) => i !== index);
    onChange({
      ...data,
      entries: next,
      totalDurationMinutes: next.reduce((sum, e) => sum + (Number(e.durationMinutes) || 0), 0),
    });
  };

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-800">
            <CalendarClock className="w-4 h-4 text-teal-600" />
            <span className="tabular-nums">
              แผนการสอนประจำสัปดาห์ (90 นาที) · สัปดาห์ที่ {weekNumber}
            </span>
          </div>
          <p className="text-sm text-slate-600">
            {weekTopic
              ? `หัวข้อ: ${weekTopic}`
              : 'ตารางบริหารเวลาแบบรายนาที ครบทั้งรูปแบบ On-site และ Online พร้อมสื่อการสอน รหัส SLO และการวัดประเมินผล'}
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
              <span>กำลังสร้างแผนการสอน 90 นาที...</span>
            </>
          ) : data ? (
            <>
              <RefreshCw className="w-4 h-4" />
              <span>สร้างแผนการสอนใหม่ด้วย AI</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>สร้างแผนการสอน 90 นาที</span>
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
            <span>{stageMessage || `กำลังออกแบบแผนการสอน 90 นาที สัปดาห์ที่ ${weekNumber}...`}</span>
          </div>
          <div className="space-y-3 animate-pulse">
            <div className="h-4 bg-slate-100 rounded w-1/3" />
            <div className="h-32 bg-slate-100 rounded w-full" />
          </div>
        </div>
      )}

      {!isGenerating && !data && (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800">
            ยังไม่ได้สร้างแผนการสอนประจำสัปดาห์ที่ {weekNumber}
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            กดปุ่ม "สร้างแผนการสอน 90 นาที" เพื่อให้ AI จัดทำตารางบริหารเวลารายนาทีเชื่อมโยงกับเอกสารคำสอน สไลด์ และรหัส SLO
          </p>
        </div>
      )}

      {!isGenerating && data && (
        <div className="space-y-5">
          {/* Objectives */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900">{data.topicTitle}</h3>
              <span className="text-xs font-semibold text-teal-700 tabular-nums">
                {data.weekLabel} · รวมเวลาสอน {totalMinutes} นาที
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-blue-800">จุดประสงค์การเรียนรู้ประจำคาบเรียน</div>
              {isManualEditing ? (
                <textarea
                  rows={3}
                  value={data.learningObjectives.join('\n')}
                  onChange={(e) =>
                    onChange({
                      ...data,
                      learningObjectives: e.target.value.split('\n').filter((s) => s.trim()),
                    })
                  }
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800"
                />
              ) : (
                <ul className="space-y-1 text-sm text-slate-700">
                  {data.learningObjectives.map((obj, idx) => (
                    <li key={idx}>• {obj}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Minute-by-Minute Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">
                ตารางบริหารจัดการเรียนรู้รายนาที (On-site / Online)
              </span>
              {isManualEditing && (
                <button
                  type="button"
                  onClick={addEntry}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มช่วงเวลา</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                    <th className="py-3 px-3.5 w-28">ช่วงเวลา</th>
                    <th className="py-3 px-3.5 w-44">ขั้นและหัวข้อ</th>
                    <th className="py-3 px-3.5">กิจกรรมในชั้นเรียน (On-site)</th>
                    <th className="py-3 px-3.5">กิจกรรมออนไลน์ (Online)</th>
                    <th className="py-3 px-3.5 w-40">สื่อและเครื่องมือ</th>
                    <th className="py-3 px-3.5 w-44">SLO และการประเมิน</th>
                    {isManualEditing && <th className="py-3 px-2 w-10" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.entries.map((entry, idx) => (
                    <tr key={entry.id || idx} className="align-top hover:bg-slate-50/50">
                      <td className="py-3 px-3.5 tabular-nums whitespace-nowrap">
                        {isManualEditing ? (
                          <div className="space-y-1">
                            <input
                              value={entry.timeRange}
                              onChange={(e) => updateEntry(idx, { timeRange: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                            <input
                              type="number"
                              min={1}
                              max={90}
                              value={entry.durationMinutes}
                              onChange={(e) =>
                                updateEntry(idx, {
                                  durationMinutes: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          </div>
                        ) : (
                          <div>
                            <div className="font-semibold text-blue-800">{entry.timeRange}</div>
                            <div className="text-[11px] text-slate-500">
                              {entry.durationMinutes} นาที
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3.5">
                        {isManualEditing ? (
                          <div className="space-y-1">
                            <input
                              value={entry.phase}
                              onChange={(e) => updateEntry(idx, { phase: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs font-semibold"
                            />
                            <textarea
                              rows={2}
                              value={entry.topic}
                              onChange={(e) => updateEntry(idx, { topic: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          </div>
                        ) : (
                          <div>
                            <div className="font-semibold text-teal-800">{entry.phase}</div>
                            <div className="mt-0.5 text-slate-800 leading-snug">{entry.topic}</div>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3.5 text-slate-700 leading-relaxed">
                        {isManualEditing ? (
                          <textarea
                            rows={3}
                            value={entry.onsiteActivity}
                            onChange={(e) => updateEntry(idx, { onsiteActivity: e.target.value })}
                            className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                          />
                        ) : (
                          entry.onsiteActivity
                        )}
                      </td>
                      <td className="py-3 px-3.5 text-slate-700 leading-relaxed">
                        {isManualEditing ? (
                          <textarea
                            rows={3}
                            value={entry.onlineActivity}
                            onChange={(e) => updateEntry(idx, { onlineActivity: e.target.value })}
                            className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                          />
                        ) : (
                          entry.onlineActivity
                        )}
                      </td>
                      <td className="py-3 px-3.5 text-slate-700 leading-relaxed">
                        {isManualEditing ? (
                          <textarea
                            rows={2}
                            value={entry.mediaAndTools}
                            onChange={(e) => updateEntry(idx, { mediaAndTools: e.target.value })}
                            className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                          />
                        ) : (
                          entry.mediaAndTools
                        )}
                      </td>
                      <td className="py-3 px-3.5 text-slate-700 leading-relaxed">
                        {isManualEditing ? (
                          <div className="space-y-1">
                            <input
                              value={entry.alignedSlo}
                              onChange={(e) => updateEntry(idx, { alignedSlo: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs font-semibold"
                            />
                            <textarea
                              rows={2}
                              value={entry.assessmentMethod}
                              onChange={(e) => updateEntry(idx, { assessmentMethod: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          </div>
                        ) : (
                          <div>
                            <div className="font-semibold text-blue-800">{entry.alignedSlo}</div>
                            <div className="mt-0.5 text-slate-600">{entry.assessmentMethod}</div>
                          </div>
                        )}
                      </td>
                      {isManualEditing && (
                        <td className="py-3 px-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeEntry(idx)}
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            aria-label="ลบช่วงเวลา"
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

          {/* Assessment Summary + Prep Checklist */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
              <div className="text-xs font-semibold text-blue-800">สรุปการวัดและประเมินผลประจำคาบ</div>
              {isManualEditing ? (
                <textarea
                  rows={4}
                  value={data.assessmentSummary}
                  onChange={(e) => onChange({ ...data, assessmentSummary: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800"
                />
              ) : (
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {data.assessmentSummary}
                </p>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-teal-800">
                <CheckSquare className="w-4 h-4" />
                <span>รายการเตรียมความพร้อมก่อนสอน (Preparation Checklist)</span>
              </div>
              {isManualEditing ? (
                <textarea
                  rows={4}
                  value={data.preparationChecklist.join('\n')}
                  onChange={(e) =>
                    onChange({
                      ...data,
                      preparationChecklist: e.target.value.split('\n').filter((s) => s.trim()),
                    })
                  }
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800"
                />
              ) : (
                <ul className="space-y-1.5 text-sm text-slate-700">
                  {data.preparationChecklist.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-teal-600">✓</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
