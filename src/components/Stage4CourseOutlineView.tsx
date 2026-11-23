import React from 'react';
import {
  AlertTriangle,
  BookMarked,
  BookOpen,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Users,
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

export const Stage4CourseOutlineView: React.FC<Stage4CourseOutlineViewProps> = ({
  data,
  isGenerating,
  stageMessage,
  error,
  isManualEditing,
  onGenerate,
  onChange,
}) => {
  const updateModule = (index: number, patch: Partial<Stage4ModuleItem>) => {
    if (!data) return;
    const next = [...data.modules];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, modules: next });
  };

  const addModule = () => {
    if (!data) return;
    const nextWeek = data.modules.length + 1;
    onChange({
      ...data,
      modules: [
        ...data.modules,
        {
          id: `mod-${Date.now()}`,
          weekNumber: nextWeek,
          weekLabel: `สัปดาห์ที่ ${nextWeek}`,
          moduleTitle: '',
          coreConcepts: [],
          alignedCodes: '',
          keyTakeaway: '',
        },
      ],
    });
  };

  const removeModule = (index: number) => {
    if (!data) return;
    onChange({ ...data, modules: data.modules.filter((_, i) => i !== index) });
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
            วางโครงสร้างเนื้อหาหลักครบ 15 สัปดาห์ พร้อมกลยุทธ์สื่อสารสำหรับผู้เรียน Gen X / Gen Y / Gen Z และบรรณานุกรม APA 7th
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
            กดปุ่มด้านบนเพื่อให้ AI สังเคราะห์ Master Course Content Outline โดยอ้างอิงจากตาราง CLO/LO/SLO Mapping ในขั้นตอนที่ 3
          </p>
        </div>
      )}

      {!isGenerating && data && (
        <div className="space-y-5">
          {/* Executive Overview & Pedagogical Approach */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-blue-800">ภาพรวมเนื้อหาและแก่นความรู้หลัก</div>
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
                    {data.executiveOverview}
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
                  {data.pedagogicalApproach}
                </p>
              )}
            </div>
          </div>

          {/* Multi-generational Communication Strategy */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Users className="w-4 h-4 text-blue-800" />
              <span>กลยุทธ์การสื่อสารและจัดประสบการณ์การเรียนรู้สำหรับผู้เรียนทุกเจเนอเรชัน</span>
            </div>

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
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {data.generationalStrategy[g.key]}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* 15-Week Master Content Modules */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">
                โครงสร้างเนื้อหาหลักรายสัปดาห์ ({data.modules.length} สัปดาห์)
              </span>
              {isManualEditing && (
                <button
                  type="button"
                  onClick={addModule}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มสัปดาห์</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                    <th className="py-3 px-4 w-32">สัปดาห์</th>
                    <th className="py-3 px-4">ชื่อโมดูลและประเด็นเนื้อหาหลัก</th>
                    <th className="py-3 px-4 w-40">รหัส CLO / LO / SLO</th>
                    <th className="py-3 px-4 w-64">ผลลัพธ์สำคัญ (Key Takeaway)</th>
                    {isManualEditing && <th className="py-3 px-2 w-10" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.modules.map((mod, idx) => (
                    <tr key={mod.id || idx} className="align-top hover:bg-slate-50/50">
                      <td className="py-3 px-4 font-semibold text-blue-800 tabular-nums whitespace-nowrap">
                        {isManualEditing ? (
                          <input
                            value={mod.weekLabel}
                            onChange={(e) => updateModule(idx, { weekLabel: e.target.value })}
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
                              onChange={(e) => updateModule(idx, { moduleTitle: e.target.value })}
                              placeholder="ชื่อโมดูล"
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs font-semibold"
                            />
                            <textarea
                              rows={3}
                              value={mod.coreConcepts.join('\n')}
                              onChange={(e) =>
                                updateModule(idx, {
                                  coreConcepts: e.target.value
                                    .split('\n')
                                    .filter((s) => s.trim()),
                                })
                              }
                              placeholder="ประเด็นเนื้อหาหลัก (แยกแต่ละข้อด้วยบรรทัดใหม่)"
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          </>
                        ) : (
                          <>
                            <div className="text-sm font-semibold text-slate-900">
                              {mod.moduleTitle}
                            </div>
                            <ul className="space-y-0.5 text-slate-700 leading-relaxed">
                              {mod.coreConcepts.map((c, i) => (
                                <li key={i}>• {c}</li>
                              ))}
                            </ul>
                          </>
                        )}
                      </td>
                      <td className="py-3 px-4 text-teal-800 font-medium">
                        {isManualEditing ? (
                          <input
                            value={mod.alignedCodes}
                            onChange={(e) => updateModule(idx, { alignedCodes: e.target.value })}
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
                            onChange={(e) => updateModule(idx, { keyTakeaway: e.target.value })}
                            className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                          />
                        ) : (
                          mod.keyTakeaway
                        )}
                      </td>
                      {isManualEditing && (
                        <td className="py-3 px-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeModule(idx)}
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            aria-label="ลบโมดูล"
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

          {/* Core References (APA 7th) */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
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
                    coreReferences: e.target.value.split('\n').filter((s) => s.trim()),
                  })
                }
                placeholder="ใส่รายการอ้างอิง APA 7th แยกแต่ละรายการด้วยบรรทัดใหม่"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800"
              />
            ) : (
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-700 leading-relaxed">
                {data.coreReferences.map((ref, idx) => (
                  <li key={idx}>{ref}</li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
