import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, FileSpreadsheet, LayoutList, Search } from 'lucide-react';
import type { SyllabusExtractedData, TqfWeeklyPlanItem } from '../types/document';
import { alignSyllabusWithTqfWeeklyLo, findMatchingTqfWeeklyLos } from '../utils/alignWeeklyLo';
import { downloadTextFile, syllabusToMarkdown, syllabusWeeklyToCsv } from '../utils/exportHelpers';

interface SyllabusViewerProps {
  data: SyllabusExtractedData;
  fileName: string;
  tqfWeeklyPlan?: TqfWeeklyPlanItem[];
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

export const SyllabusViewer: React.FC<SyllabusViewerProps> = ({ data, fileName, tqfWeeklyPlan }) => {
  const [viewMode, setViewMode] = useState<'structured' | 'json'>('structured');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedJson, setCopiedJson] = useState(false);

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
    return alignedData.weeklySchedule
      .map((row, idx) => {
        const match = findMatchingTqfWeeklyLos(row, idx, tqfWeeklyPlan);
        return { row, idx, alignedLos: match.los, matchedFromTqf: match.matchedFromTqf };
      })
      .filter(({ row, alignedLos }) => !query || matchesQuery({ ...row, learningOutcomes: alignedLos }));
  }, [alignedData.weeklySchedule, tqfWeeklyPlan, query]);

  const filteredGrading = useMemo(() => {
    if (!query) return alignedData.gradingAndEvaluation.components;
    return alignedData.gradingAndEvaluation.components.filter((g) => matchesQuery(g));
  }, [alignedData.gradingAndEvaluation.components, query]);

  const filteredRelationships = useMemo(() => {
    const list = alignedData.relationshipMappings || [];
    if (!query) return list;
    return list.filter((r) => matchesQuery(r));
  }, [alignedData.relationshipMappings, query]);

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(JSON.stringify(alignedData, null, 2));
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 1800);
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
            {alignedData.additionalSections.length > 0 && (
              <a href="#syl-extra" className="hover:text-blue-800 whitespace-nowrap shrink-0">ข้อมูลเพิ่มเติม</a>
            )}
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
              {filteredRelationships.length > 0 && (
                <span className="text-xs font-medium text-slate-600 tabular-nums">
                  {filteredRelationships.length} ความสัมพันธ์
                </span>
              )}
            </div>

            {filteredRelationships.length === 0 ? (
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
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRelationships.map((rel, idx) => (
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 3. ตารางเรียนรายสัปดาห์ */}
          <div id="syl-schedule" className="scroll-mt-24 pt-8 border-t border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900">3. แผนการเรียนและหัวข้อรายสัปดาห์</h3>
                {tqfWeeklyPlan && tqfWeeklyPlan.length > 0 && (
                  <p className="mt-0.5 text-xs text-slate-600">
                    ช่อง <span className="font-medium text-slate-800">LO / CLO ที่สอดคล้อง</span> เชื่อมโยงให้ตรงกับ{' '}
                    <span className="font-medium text-blue-800">LO ประจำสัปดาห์</span> จากขั้นตอนที่ 1 (รับเข้าเอกสาร มคอ.) โดยอัตโนมัติ
                  </p>
                )}
              </div>
            </div>
            {scheduleRowsWithAlignment.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">ไม่พบตารางแผนการเรียนรายสัปดาห์</p>
            ) : (
              <div className="mt-3 overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                      <th className="py-2.5 px-3 w-24 whitespace-nowrap">สัปดาห์</th>
                      <th className="py-2.5 px-3 w-28">วันที่</th>
                      <th className="py-2.5 px-3 min-w-[180px]">หัวข้อการสอน</th>
                      <th className="py-2.5 px-3 min-w-[220px]">หัวข้อย่อยประจำสัปดาห์</th>
                      <th className="py-2.5 px-3 min-w-[220px]">LO / CLO ที่สอดคล้อง</th>
                      <th className="py-2.5 px-3 min-w-[160px]">กิจกรรม / งาน / การประเมิน</th>
                      <th className="py-2.5 px-3">เอกสารอ่านประกอบ</th>
                      <th className="py-2.5 px-3 w-32">ผู้สอน</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {scheduleRowsWithAlignment.map(({ row, idx, alignedLos }) => (
                      <tr key={idx} className="hover:bg-slate-50/60 align-top">
                        <td className="py-2.5 px-3 font-mono text-xs font-medium text-slate-700 tabular-nums whitespace-nowrap">
                          {row.week}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600 tabular-nums">{row.dateRange || '-'}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 leading-relaxed whitespace-pre-line">
                          {row.topics}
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
                        <td className="py-2.5 px-3 text-slate-700 leading-relaxed whitespace-pre-line">
                          {row.activitiesOrAssignments || '-'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 text-xs leading-relaxed whitespace-pre-line">
                          {row.readings || '-'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 text-xs">{row.instructor || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 4. สัดส่วนคะแนนและเกณฑ์การตัดเกรด */}
          <div id="syl-grading" className="scroll-mt-24 pt-8 border-t border-slate-200 space-y-6">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <h3 className="text-base font-semibold text-slate-900">4. สัดส่วนคะแนนและการประเมินผล</h3>
              {data.gradingAndEvaluation.components.length > 0 && (
                <span className="text-xs font-medium text-slate-600 tabular-nums">
                  ผลรวมน้ำหนักคะแนน: {totalGradingPct}%
                </span>
              )}
            </div>

            {filteredGrading.length === 0 ? (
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
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredGrading.map((item, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/60 align-top">
                        <td className="py-2.5 px-3 font-medium text-slate-900">{item.item}</td>
                        <td className="py-2.5 px-3 text-slate-700 leading-relaxed">{item.description || '-'}</td>
                        <td className="py-2.5 px-3 font-mono text-xs text-blue-800">
                          {item.alignedClos && item.alignedClos.length > 0 ? item.alignedClos.join(', ') : '-'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 text-xs tabular-nums">{item.dueDateOrWeek || '-'}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {item.percentageText || (item.percentage !== null ? `${item.percentage}%` : '-')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {data.gradingAndEvaluation.gradeScale.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold text-slate-800">เกณฑ์ระดับคะแนน (Grade Scale)</h4>
                <div className="mt-2 overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                        <th className="py-2 px-3 w-24">เกรด</th>
                        <th className="py-2 px-3 w-44">ช่วงคะแนน</th>
                        <th className="py-2 px-3">คำอธิบายเพิ่มเติม</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.gradingAndEvaluation.gradeScale.map((gs, idx) => (
                        <tr key={idx}>
                          <td className="py-2 px-3 font-mono font-semibold text-slate-900">{gs.grade}</td>
                          <td className="py-2 px-3 font-mono text-xs text-slate-700 tabular-nums">{gs.scoreRange}</td>
                          <td className="py-2 px-3 text-slate-600 text-xs">{gs.description || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {data.gradingAndEvaluation.evaluationNotes && (
              <div>
                <div className="text-xs font-medium text-slate-500">หมายเหตุการประเมินผล</div>
                <p className="mt-1 text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                  {data.gradingAndEvaluation.evaluationNotes}
                </p>
              </div>
            )}
          </div>

          {/* 5. นโยบายและข้อกำหนดรายวิชา */}
          <div id="syl-policies" className="scroll-mt-24 pt-8 border-t border-slate-200">
            <h3 className="text-base font-semibold text-slate-900">5. นโยบายและข้อตกลงของรายวิชา</h3>
            <dl className="mt-3 border-t border-slate-200">
              <FieldRow label="การเข้าชั้นเรียน / การขาดเรียน" value={data.coursePolicies.attendancePolicy} />
              <FieldRow label="นโยบายการส่งงานล่าช้า" value={data.coursePolicies.lateSubmissionPolicy} />
              <FieldRow label="ความซื่อสัตย์ทางวิชาการ / การคัดลอกผลงาน" value={data.coursePolicies.academicIntegrityPolicy} />
              <FieldRow label="นโยบายการใช้ AI และอุปกรณ์อิเล็กทรอนิกส์" value={data.coursePolicies.aiAndDevicePolicy} />
              <FieldRow label="นโยบายการสอบชดเชย" value={data.coursePolicies.makeupExamPolicy} />
              <FieldRow label="ข้อกำหนดและนโยบายอื่น ๆ" value={data.coursePolicies.otherPolicies.join('\n')} />
            </dl>
          </div>

          {/* 6. สื่อการสอนและแหล่งเรียนรู้ */}
          <div id="syl-resources" className="scroll-mt-24 pt-8 border-t border-slate-200">
            <h3 className="text-base font-semibold text-slate-900">6. ตำรา สื่อการสอน และแหล่งเรียนรู้</h3>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-6">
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
          </div>

          {/* ข้อมูลเพิ่มเติม */}
          {data.additionalSections.length > 0 && (
            <div id="syl-extra" className="scroll-mt-24 pt-8 border-t border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">ข้อมูลเพิ่มเติมอื่น ๆ ที่พบในคอร์สซิลลาบัส</h3>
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
