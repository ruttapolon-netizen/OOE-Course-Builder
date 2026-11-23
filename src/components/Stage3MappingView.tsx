import React, { useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Table2,
  Trash2,
} from 'lucide-react';
import type {
  Stage3CloEntry,
  Stage3LoEntry,
  Stage3MappingData,
  Stage3MappingRow,
  Stage3SloEntry,
} from '../types/studio';

interface Stage3MappingViewProps {
  data: Stage3MappingData | null;
  isGenerating: boolean;
  stageMessage: string;
  error: string | null;
  isManualEditing: boolean;
  onGenerate: () => void;
  onChange: (updated: Stage3MappingData) => void;
}

type Stage3SubTab = 'clo' | 'lo' | 'slo' | 'mapping';

export const Stage3MappingView: React.FC<Stage3MappingViewProps> = ({
  data,
  isGenerating,
  stageMessage,
  error,
  isManualEditing,
  onGenerate,
  onChange,
}) => {
  const [activeTab, setActiveTab] = useState<Stage3SubTab>('clo');

  const updateClo = (index: number, patch: Partial<Stage3CloEntry>) => {
    if (!data) return;
    const next = [...data.clos];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, clos: next });
  };

  const addClo = () => {
    if (!data) return;
    const idx = data.clos.length + 1;
    onChange({
      ...data,
      clos: [
        ...data.clos,
        {
          id: `clo-${Date.now()}`,
          code: `CLO${idx}`,
          description: '',
          ploMapping: '',
          weightPercentage: '',
          assessmentWeeks: '',
        },
      ],
    });
  };

  const removeClo = (index: number) => {
    if (!data) return;
    onChange({ ...data, clos: data.clos.filter((_, i) => i !== index) });
  };

  const updateLo = (index: number, patch: Partial<Stage3LoEntry>) => {
    if (!data) return;
    const next = [...data.los];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, los: next });
  };

  const addLo = () => {
    if (!data) return;
    const idx = data.los.length + 1;
    onChange({
      ...data,
      los: [
        ...data.los,
        {
          id: `lo-${Date.now()}`,
          code: `LO${idx}`,
          domain: 'ความรู้ (Knowledge)',
          description: '',
          relatedCloCodes: 'CLO1',
        },
      ],
    });
  };

  const removeLo = (index: number) => {
    if (!data) return;
    onChange({ ...data, los: data.los.filter((_, i) => i !== index) });
  };

  const updateSlo = (index: number, patch: Partial<Stage3SloEntry>) => {
    if (!data) return;
    const next = [...data.slos];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, slos: next });
  };

  const addSlo = () => {
    if (!data) return;
    const nextWeek = data.slos.length > 0 ? data.slos[data.slos.length - 1].weekNumber : 1;
    onChange({
      ...data,
      slos: [
        ...data.slos,
        {
          id: `slo-${Date.now()}`,
          code: `SLO${nextWeek}.1`,
          weekNumber: nextWeek,
          bloomLevel: 'ประยุกต์ใช้ (Apply)',
          description: '',
          measurableVerb: 'ประยุกต์ใช้',
          relatedLoCodes: 'LO1',
        },
      ],
    });
  };

  const removeSlo = (index: number) => {
    if (!data) return;
    onChange({ ...data, slos: data.slos.filter((_, i) => i !== index) });
  };

  const updateMapping = (index: number, patch: Partial<Stage3MappingRow>) => {
    if (!data) return;
    const next = [...data.mappings];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, mappings: next });
  };

  const addMappingRow = () => {
    if (!data) return;
    const nextWeek = data.mappings.length + 1;
    onChange({
      ...data,
      mappings: [
        ...data.mappings,
        {
          id: `map-${Date.now()}`,
          weekNumber: nextWeek,
          weekLabel: `สัปดาห์ที่ ${nextWeek}`,
          topic: '',
          cloItems: [],
          loItems: [],
          sloItems: [],
          assessmentMethods: [],
          alignmentNote: '',
        },
      ],
    });
  };

  const removeMappingRow = (index: number) => {
    if (!data) return;
    onChange({ ...data, mappings: data.mappings.filter((_, i) => i !== index) });
  };

  return (
    <div className="space-y-5">
      {/* Header Action Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-800">
            <Table2 className="w-4 h-4 text-teal-600" />
            <span>ตาราง CLO · ตาราง LO · ตาราง SLO · ตาราง Mapping 15 สัปดาห์</span>
          </div>
          <p className="text-sm text-slate-600">
            สังเคราะห์ผลลัพธ์การเรียนรู้จาก มคอ.3 และ Course Schedule เพื่อสร้างความเชื่อมโยงเชิงระบบครบทั้ง 4 ตาราง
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
              <span>กำลังสังเคราะห์ตาราง...</span>
            </>
          ) : data ? (
            <>
              <RefreshCw className="w-4 h-4" />
              <span>สร้างตารางใหม่ด้วย AI</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>สร้างตาราง CLO / LO / SLO & Mapping</span>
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
            <span>{stageMessage || 'กำลังวิเคราะห์และสร้างตาราง CLO, LO, SLO และ Mapping 15 สัปดาห์...'}</span>
          </div>
          <div className="space-y-3 animate-pulse">
            <div className="h-4 bg-slate-100 rounded w-1/3" />
            <div className="h-24 bg-slate-100 rounded w-full" />
            <div className="h-24 bg-slate-100 rounded w-full" />
          </div>
        </div>
      )}

      {!isGenerating && !data && (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800">
            ยังไม่ได้สร้างตาราง CLO, LO, SLO และ Mapping
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            กดปุ่ม "สร้างตาราง CLO / LO / SLO & Mapping" ด้านบน เพื่อให้ Gemini วิเคราะห์ข้อมูลจากขั้นตอนที่ 1 และ 2
            แล้วสร้างตารางแยก CLO, LO, SLO พร้อมระดับ Bloom&apos;s Taxonomy และ Mapping 15 สัปดาห์โดยอัตโนมัติ
          </p>
        </div>
      )}

      {!isGenerating && data && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Summary Strip */}
          <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
              <span className="font-semibold text-slate-900">ภาพรวมความสอดคล้องของรายวิชา</span>
              <span>
                {data.clos.length} CLO · {data.los.length} LO · {data.slos.length} SLO ·{' '}
                {data.mappings.length} สัปดาห์ Mapping
              </span>
            </div>
            {isManualEditing ? (
              <textarea
                rows={2}
                value={data.courseSummary}
                onChange={(e) => onChange({ ...data, courseSummary: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            ) : (
              <p className="text-sm text-slate-700 leading-relaxed">{data.courseSummary}</p>
            )}
          </div>

          {/* 4 Sub-Tabs matching Flowchart boxes */}
          <div className="px-6 pt-3 border-b border-slate-200 flex flex-wrap gap-1 bg-white">
            {[
              { id: 'clo' as const, label: `1. ตาราง CLO (${data.clos.length})` },
              { id: 'lo' as const, label: `2. ตาราง LO (${data.los.length})` },
              { id: 'slo' as const, label: `3. ตาราง SLO (${data.slos.length})` },
              { id: 'mapping' as const, label: `4. ตาราง CLO/LO/SLO Mapping (${data.mappings.length} สัปดาห์)` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                  activeTab === tab.id
                    ? 'border-blue-800 text-blue-800'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab 1: CLO Table */}
          {activeTab === 'clo' && (
            <div className="p-6 space-y-4">
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                      <th className="py-3 px-3.5 w-24">รหัส CLO</th>
                      <th className="py-3 px-3.5">คำอธิบายผลลัพธ์การเรียนรู้ระดับรายวิชา (CLO)</th>
                      <th className="py-3 px-3.5 w-32">PLO ที่เชื่อมโยง</th>
                      <th className="py-3 px-3.5 w-28">น้ำหนักคะแนน</th>
                      <th className="py-3 px-3.5 w-36">สัปดาห์ที่ประเมิน</th>
                      {isManualEditing && <th className="py-3 px-2 w-12" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.clos.map((clo, idx) => (
                      <tr key={clo.id || idx} className="align-top hover:bg-slate-50/50">
                        <td className="py-3 px-3.5 font-semibold text-blue-800 tabular-nums">
                          {isManualEditing ? (
                            <input
                              value={clo.code}
                              onChange={(e) => updateClo(idx, { code: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            clo.code
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-slate-800 leading-relaxed">
                          {isManualEditing ? (
                            <textarea
                              rows={2}
                              value={clo.description}
                              onChange={(e) => updateClo(idx, { description: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            clo.description
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-slate-700 text-xs">
                          {isManualEditing ? (
                            <input
                              value={clo.ploMapping}
                              onChange={(e) => updateClo(idx, { ploMapping: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            clo.ploMapping || '-'
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-slate-700 text-xs tabular-nums">
                          {isManualEditing ? (
                            <input
                              value={clo.weightPercentage}
                              onChange={(e) => updateClo(idx, { weightPercentage: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            clo.weightPercentage || '-'
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-slate-700 text-xs tabular-nums">
                          {isManualEditing ? (
                            <input
                              value={clo.assessmentWeeks}
                              onChange={(e) => updateClo(idx, { assessmentWeeks: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            clo.assessmentWeeks || '-'
                          )}
                        </td>
                        {isManualEditing && (
                          <td className="py-3 px-2 text-right">
                            <button
                              type="button"
                              onClick={() => removeClo(idx)}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              aria-label="ลบแถว CLO"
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
              {isManualEditing && (
                <button
                  type="button"
                  onClick={addClo}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มรายการ CLO</span>
                </button>
              )}
            </div>
          )}

          {/* Tab 2: LO Table */}
          {activeTab === 'lo' && (
            <div className="p-6 space-y-4">
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                      <th className="py-3 px-3.5 w-24">รหัส LO</th>
                      <th className="py-3 px-3.5 w-44">ด้านผลการเรียนรู้</th>
                      <th className="py-3 px-3.5">คำอธิบายผลลัพธ์การเรียนรู้ (LO)</th>
                      <th className="py-3 px-3.5 w-36">CLO ที่เชื่อมโยง</th>
                      {isManualEditing && <th className="py-3 px-2 w-12" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.los.map((lo, idx) => (
                      <tr key={lo.id || idx} className="align-top hover:bg-slate-50/50">
                        <td className="py-3 px-3.5 font-semibold text-blue-800 tabular-nums">
                          {isManualEditing ? (
                            <input
                              value={lo.code}
                              onChange={(e) => updateLo(idx, { code: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            lo.code
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-teal-800 text-xs font-medium">
                          {isManualEditing ? (
                            <input
                              value={lo.domain}
                              onChange={(e) => updateLo(idx, { domain: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            lo.domain || '-'
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-slate-800 leading-relaxed">
                          {isManualEditing ? (
                            <textarea
                              rows={2}
                              value={lo.description}
                              onChange={(e) => updateLo(idx, { description: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            lo.description
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-slate-700 text-xs font-medium">
                          {isManualEditing ? (
                            <input
                              value={lo.relatedCloCodes}
                              onChange={(e) => updateLo(idx, { relatedCloCodes: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            lo.relatedCloCodes || '-'
                          )}
                        </td>
                        {isManualEditing && (
                          <td className="py-3 px-2 text-right">
                            <button
                              type="button"
                              onClick={() => removeLo(idx)}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              aria-label="ลบแถว LO"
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
              {isManualEditing && (
                <button
                  type="button"
                  onClick={addLo}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มรายการ LO</span>
                </button>
              )}
            </div>
          )}

          {/* Tab 3: SLO Table (Bloom's Taxonomy) */}
          {activeTab === 'slo' && (
            <div className="p-6 space-y-4">
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                      <th className="py-3 px-3.5 w-24">สัปดาห์</th>
                      <th className="py-3 px-3.5 w-28">รหัส SLO</th>
                      <th className="py-3 px-3.5 w-44">ระดับ Bloom&apos;s Taxonomy</th>
                      <th className="py-3 px-3.5">คำอธิบายผลลัพธ์การเรียนรู้เฉพาะ (SLO)</th>
                      <th className="py-3 px-3.5 w-32">LO ที่เชื่อมโยง</th>
                      {isManualEditing && <th className="py-3 px-2 w-12" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.slos.map((slo, idx) => (
                      <tr key={slo.id || idx} className="align-top hover:bg-slate-50/50">
                        <td className="py-3 px-3.5 text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap">
                          {isManualEditing ? (
                            <input
                              type="number"
                              min={1}
                              max={20}
                              value={slo.weekNumber}
                              onChange={(e) =>
                                updateSlo(idx, { weekNumber: Number(e.target.value) || 1 })
                              }
                              className="w-16 border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            `สัปดาห์ที่ ${slo.weekNumber}`
                          )}
                        </td>
                        <td className="py-3 px-3.5 font-semibold text-blue-800 text-xs tabular-nums whitespace-nowrap">
                          {isManualEditing ? (
                            <input
                              value={slo.code}
                              onChange={(e) => updateSlo(idx, { code: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            slo.code
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-xs">
                          {isManualEditing ? (
                            <div className="space-y-1">
                              <input
                                value={slo.bloomLevel}
                                onChange={(e) => updateSlo(idx, { bloomLevel: e.target.value })}
                                placeholder="ระดับ Bloom"
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                              <input
                                value={slo.measurableVerb}
                                onChange={(e) => updateSlo(idx, { measurableVerb: e.target.value })}
                                placeholder="คำกริยาที่วัดได้"
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            </div>
                          ) : (
                            <div>
                              <div className="font-medium text-teal-800">{slo.bloomLevel}</div>
                              {slo.measurableVerb && (
                                <div className="text-[11px] text-slate-500">
                                  กริยา: {slo.measurableVerb}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-slate-800 leading-relaxed">
                          {isManualEditing ? (
                            <textarea
                              rows={2}
                              value={slo.description}
                              onChange={(e) => updateSlo(idx, { description: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            slo.description
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-slate-700 text-xs font-medium">
                          {isManualEditing ? (
                            <input
                              value={slo.relatedLoCodes}
                              onChange={(e) => updateSlo(idx, { relatedLoCodes: e.target.value })}
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            slo.relatedLoCodes || '-'
                          )}
                        </td>
                        {isManualEditing && (
                          <td className="py-3 px-2 text-right">
                            <button
                              type="button"
                              onClick={() => removeSlo(idx)}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              aria-label="ลบแถว SLO"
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
              {isManualEditing && (
                <button
                  type="button"
                  onClick={addSlo}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มรายการ SLO</span>
                </button>
              )}
            </div>
          )}

          {/* Tab 4: 15-Week CLO / LO / SLO Mapping Matrix */}
          {activeTab === 'mapping' && (
            <div className="p-6 space-y-4">
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                      <th className="py-3 px-3.5 w-48">สัปดาห์ / หัวข้อ</th>
                      <th className="py-3 px-3.5">CLO</th>
                      <th className="py-3 px-3.5">LO</th>
                      <th className="py-3 px-3.5">SLO</th>
                      <th className="py-3 px-3.5">วิธีการวัดและประเมินผล</th>
                      {isManualEditing && <th className="py-3 px-2 w-10" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.mappings.map((row, idx) => (
                      <tr key={row.id || idx} className="align-top hover:bg-slate-50/50">
                        <td className="py-3 px-3.5">
                          {isManualEditing ? (
                            <div className="space-y-1.5">
                              <input
                                value={row.weekLabel}
                                onChange={(e) => updateMapping(idx, { weekLabel: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs font-semibold"
                              />
                              <textarea
                                rows={2}
                                value={row.topic}
                                onChange={(e) => updateMapping(idx, { topic: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            </div>
                          ) : (
                            <div>
                              <div className="font-semibold text-blue-800 tabular-nums">
                                {row.weekLabel}
                              </div>
                              <div className="mt-0.5 text-slate-800 font-medium leading-snug">
                                {row.topic}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-slate-700 leading-relaxed">
                          {isManualEditing ? (
                            <textarea
                              rows={3}
                              value={row.cloItems.join('\n')}
                              onChange={(e) =>
                                updateMapping(idx, {
                                  cloItems: e.target.value.split('\n').filter((s) => s.trim()),
                                })
                              }
                              placeholder="แยกแต่ละข้อด้วยการขึ้นบรรทัดใหม่"
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            <ul className="space-y-1">
                              {row.cloItems.map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-slate-700 leading-relaxed">
                          {isManualEditing ? (
                            <textarea
                              rows={3}
                              value={row.loItems.join('\n')}
                              onChange={(e) =>
                                updateMapping(idx, {
                                  loItems: e.target.value.split('\n').filter((s) => s.trim()),
                                })
                              }
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            <ul className="space-y-1">
                              {row.loItems.map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-slate-700 leading-relaxed">
                          {isManualEditing ? (
                            <textarea
                              rows={3}
                              value={row.sloItems.join('\n')}
                              onChange={(e) =>
                                updateMapping(idx, {
                                  sloItems: e.target.value.split('\n').filter((s) => s.trim()),
                                })
                              }
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            <ul className="space-y-1">
                              {row.sloItems.map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-slate-700 leading-relaxed">
                          {isManualEditing ? (
                            <textarea
                              rows={3}
                              value={row.assessmentMethods.join('\n')}
                              onChange={(e) =>
                                updateMapping(idx, {
                                  assessmentMethods: e.target.value
                                    .split('\n')
                                    .filter((s) => s.trim()),
                                })
                              }
                              className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                            />
                          ) : (
                            <ul className="space-y-1">
                              {row.assessmentMethods.map((item, i) => (
                                <li key={i}>• {item}</li>
                              ))}
                            </ul>
                          )}
                        </td>
                        {isManualEditing && (
                          <td className="py-3 px-2 text-right">
                            <button
                              type="button"
                              onClick={() => removeMappingRow(idx)}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              aria-label="ลบแถว Mapping"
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
              {isManualEditing && (
                <button
                  type="button"
                  onClick={addMappingRow}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มสัปดาห์ในตาราง Mapping</span>
                </button>
              )}
            </div>
          )}

          {/* Academic Summary Note */}
          {(data.summaryNote || isManualEditing) && (
            <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-200 space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">ข้อสังเกตเชิงวิชาการและความสอดคล้อง</div>
              {isManualEditing ? (
                <textarea
                  rows={2}
                  value={data.summaryNote}
                  onChange={(e) => onChange({ ...data, summaryNote: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                />
              ) : (
                <p className="text-xs text-slate-600 leading-relaxed">{data.summaryNote}</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
