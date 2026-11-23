import React from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Info } from 'lucide-react';
import type { SyllabusExtractedData, TqfExtractedData } from '../types/document';

interface ComparisonViewProps {
  tqf: TqfExtractedData;
  syllabus: SyllabusExtractedData;
  onProceedToTextbook?: () => void;
}

function normalizeText(val: string | undefined): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export const ComparisonView: React.FC<ComparisonViewProps> = ({ tqf, syllabus, onProceedToTextbook }) => {
  const tqfTotalPct = tqf.teachingAndAssessmentPlan.assessmentPlan.reduce(
    (sum, item) => sum + (typeof item.percentage === 'number' ? item.percentage : 0),
    0
  );
  const sylTotalPct = syllabus.gradingAndEvaluation.components.reduce(
    (sum, item) => sum + (typeof item.percentage === 'number' ? item.percentage : 0),
    0
  );

  const comparisons = [
    {
      field: 'รหัสวิชา',
      tqfVal: tqf.generalInfo.courseCode || '-',
      sylVal: syllabus.courseInfo.courseCode || '-',
      isMatch:
        normalizeText(tqf.generalInfo.courseCode) !== '' &&
        normalizeText(tqf.generalInfo.courseCode) === normalizeText(syllabus.courseInfo.courseCode),
    },
    {
      field: 'ชื่อวิชา (ภาษาไทย)',
      tqfVal: tqf.generalInfo.courseTitleTh || '-',
      sylVal: syllabus.courseInfo.courseTitleTh || '-',
      isMatch:
        normalizeText(tqf.generalInfo.courseTitleTh) !== '' &&
        normalizeText(tqf.generalInfo.courseTitleTh) === normalizeText(syllabus.courseInfo.courseTitleTh),
    },
    {
      field: 'ชื่อวิชา (ภาษาอังกฤษ)',
      tqfVal: tqf.generalInfo.courseTitleEn || '-',
      sylVal: syllabus.courseInfo.courseTitleEn || '-',
      isMatch:
        normalizeText(tqf.generalInfo.courseTitleEn) !== '' &&
        normalizeText(tqf.generalInfo.courseTitleEn) === normalizeText(syllabus.courseInfo.courseTitleEn),
    },
    {
      field: 'หน่วยกิต',
      tqfVal: tqf.generalInfo.credits || '-',
      sylVal: syllabus.courseInfo.credits || '-',
      isMatch:
        normalizeText(tqf.generalInfo.credits) !== '' &&
        normalizeText(tqf.generalInfo.credits) === normalizeText(syllabus.courseInfo.credits),
    },
    {
      field: 'จำนวนผลลัพธ์การเรียนรู้ (CLOs)',
      tqfVal: `${tqf.aimsAndObjectives.clos.length} ข้อ`,
      sylVal: `${syllabus.learningOutcomes.length} ข้อ`,
      isMatch: tqf.aimsAndObjectives.clos.length === syllabus.learningOutcomes.length,
    },
    {
      field: 'จำนวนสัปดาห์ในแผนการสอน',
      tqfVal: `${tqf.teachingAndAssessmentPlan.weeklyPlan.length} สัปดาห์`,
      sylVal: `${syllabus.weeklySchedule.length} สัปดาห์`,
      isMatch: tqf.teachingAndAssessmentPlan.weeklyPlan.length === syllabus.weeklySchedule.length,
    },
    {
      field: 'สัดส่วนคะแนนประเมินผลรวม',
      tqfVal: `${tqfTotalPct}% (${tqf.teachingAndAssessmentPlan.assessmentPlan.length} รายการ)`,
      sylVal: `${sylTotalPct}% (${syllabus.gradingAndEvaluation.components.length} รายการ)`,
      isMatch: tqfTotalPct === sylTotalPct,
    },
  ];

  const maxWeeks = Math.max(tqf.teachingAndAssessmentPlan.weeklyPlan.length, syllabus.weeklySchedule.length);

  return (
    <section aria-label="มุมมองเทียบเคียง มคอ. และคอร์สซิลลาบัส" className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-5 border-b border-slate-200">
        <h2 className="text-lg font-semibold text-slate-900">มุมมองเทียบเคียงข้อมูลระหว่าง มคอ. และคอร์สซิลลาบัส</h2>
        <p className="mt-1 text-sm text-slate-600">
          เปรียบเทียบข้อมูล มคอ. ที่ผ่านการตรวจทานรายสัปดาห์แล้ว กับข้อมูลที่สกัดได้จากคอร์สซิลลาบัสแบบคู่ขนาน
        </p>
      </div>

      <div className="p-6 md:p-8 space-y-8">
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4 w-56">หัวข้อเปรียบเทียบ</th>
                <th className="py-2.5 px-4">ข้อมูลจาก มคอ.</th>
                <th className="py-2.5 px-4">ข้อมูลจากคอร์สซิลลาบัส</th>
                <th className="py-2.5 px-4 w-36">สถานะ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {comparisons.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50/60 align-top">
                  <td className="py-3 px-4 font-medium text-slate-700">{row.field}</td>
                  <td className="py-3 px-4 text-slate-900 tabular-nums">{row.tqfVal}</td>
                  <td className="py-3 px-4 text-slate-900 tabular-nums">{row.sylVal}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {row.tqfVal === '-' && row.sylVal === '-' ? (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                        <Info className="w-3.5 h-3.5" />
                        <span>ไม่ระบุทั้งคู่</span>
                      </span>
                    ) : row.isMatch ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>ตรงกัน</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>ข้อมูลต่างกัน</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Weekly Comparison with LO */}
        {maxWeeks > 0 && (
          <div className="pt-4 border-t border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              เทียบเคียงแผนรายสัปดาห์และ LO (มคอ. ที่ตรวจทานแล้ว เทียบกับ คอร์สซิลลาบัส)
            </h3>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                    <th className="py-2.5 px-3 w-24 whitespace-nowrap">ลำดับ</th>
                    <th className="py-2.5 px-3">หัวข้อ & LO จาก มคอ.</th>
                    <th className="py-2.5 px-3">หัวข้อ & กิจกรรมจากคอร์สซิลลาบัส</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {Array.from({ length: maxWeeks }).map((_, idx) => {
                    const tqfWeek = tqf.teachingAndAssessmentPlan.weeklyPlan[idx];
                    const sylWeek = syllabus.weeklySchedule[idx];
                    return (
                      <tr key={idx} className="hover:bg-slate-50/60 align-top">
                        <td className="py-3 px-3 font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                          {tqfWeek?.week || sylWeek?.week || `สัปดาห์ที่ ${idx + 1}`}
                        </td>
                        <td className="py-3 px-3 space-y-1.5">
                          {tqfWeek ? (
                            <>
                              <div className="text-slate-900 leading-relaxed">{tqfWeek.topic || '-'}</div>
                              {tqfWeek.learningOutcomes && tqfWeek.learningOutcomes.length > 0 && (
                                <div className="text-xs text-blue-800 leading-relaxed">
                                  LO: {tqfWeek.learningOutcomes.join(' · ')}
                                </div>
                              )}
                            </>
                          ) : (
                            <span className="text-xs text-slate-400">ไม่มีข้อมูลสัปดาห์นี้ใน มคอ.</span>
                          )}
                        </td>
                        <td className="py-3 px-3 space-y-1">
                          {sylWeek ? (
                            <>
                              <div className="text-slate-900 leading-relaxed">{sylWeek.topics || '-'}</div>
                              {sylWeek.activitiesOrAssignments && (
                                <div className="text-xs text-slate-600 leading-relaxed">
                                  กิจกรรม: {sylWeek.activitiesOrAssignments}
                                </div>
                              )}
                            </>
                          ) : (
                            <span className="text-xs text-slate-400">ไม่มีข้อมูลสัปดาห์นี้ในซิลลาบัส</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Side by side CLOs */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-slate-200">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              ผลลัพธ์การเรียนรู้ (CLOs) จาก มคอ. ({tqf.aimsAndObjectives.clos.length})
            </h3>
            {tqf.aimsAndObjectives.clos.length === 0 ? (
              <p className="text-sm text-slate-500">ไม่พบรายการ CLO ใน มคอ.</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {tqf.aimsAndObjectives.clos.map((c, idx) => (
                  <li key={idx} className="pb-2.5 border-b border-slate-100 last:border-b-0">
                    <span className="font-mono text-xs font-semibold text-blue-800 mr-2">{c.code || `CLO ${idx + 1}`}</span>
                    <span className="text-slate-800 leading-relaxed">{c.description}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              ผลลัพธ์การเรียนรู้จากคอร์สซิลลาบัส ({syllabus.learningOutcomes.length})
            </h3>
            {syllabus.learningOutcomes.length === 0 ? (
              <p className="text-sm text-slate-500">ไม่พบรายการ Learning Outcomes ในซิลลาบัส</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {syllabus.learningOutcomes.map((lo, idx) => (
                  <li key={idx} className="pb-2.5 border-b border-slate-100 last:border-b-0">
                    <span className="font-mono text-xs font-semibold text-blue-800 mr-2">{lo.code || `LO ${idx + 1}`}</span>
                    <span className="text-slate-800 leading-relaxed">{lo.description}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {onProceedToTextbook && (
          <div className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-xs text-slate-600">
              เมื่อตรวจสอบความสอดคล้องของ มคอ. และคอร์สซิลลาบัสครบถ้วนแล้ว สามารถนำข้อมูลสัปดาห์ที่ต้องการไปสร้างตำราคำสอน A4 ได้ทันที
            </p>
            <button
              type="button"
              onClick={onProceedToTextbook}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
            >
              <span>ยืนยันขั้นตอนที่ 3 · ไปขั้นตอนที่ 4 (สร้างตำราคำสอน A4)</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
