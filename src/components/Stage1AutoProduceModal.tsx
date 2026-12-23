import React, { useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Cloud,
  Layers,
  Presentation,
  Sparkles,
  X,
} from 'lucide-react';
import { STAGE6_MAX_SLIDES } from '../types/studio';
import {
  DEFAULT_AUTO_PRODUCE_CONFIG,
  type AutoProduceConfig,
} from '../utils/stage1AutoPipeline';

interface Stage1AutoProduceModalProps {
  open: boolean;
  courseLabel: string;
  initialConfig?: AutoProduceConfig;
  isRunning?: boolean;
  onClose: () => void;
  onConfirmStart: (config: AutoProduceConfig) => void;
}

export const Stage1AutoProduceModal: React.FC<Stage1AutoProduceModalProps> = ({
  open,
  courseLabel,
  initialConfig = DEFAULT_AUTO_PRODUCE_CONFIG,
  isRunning = false,
  onClose,
  onConfirmStart,
}) => {
  const [durationMinutes, setDurationMinutes] = useState<number>(
    Math.max(90, initialConfig.durationMinutesPerWeek)
  );
  const [slidesPerWeek, setSlidesPerWeek] = useState<number>(
    Math.max(60, Math.min(STAGE6_MAX_SLIDES, initialConfig.slidesPerWeek))
  );
  const [textbookPages, setTextbookPages] = useState<number>(
    Math.max(20, Math.min(60, initialConfig.textbookPagesPerWeek))
  );
  const [startWeek, setStartWeek] = useState<number>(initialConfig.startWeek || 1);
  const [endWeek, setEndWeek] = useState<number>(initialConfig.endWeek || 15);
  const [validationError, setValidationError] = useState<string | null>(null);

  if (!open) return null;

  const totalWeeks = Math.max(1, endWeek - startWeek + 1);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (durationMinutes < 90) {
      setValidationError('ระยะเวลาการสอนต่อคาบต้องไม่น้อยกว่า 90 นาที');
      return;
    }
    if (slidesPerWeek < 60) {
      setValidationError('จำนวนหน้าสไลด์ต่อสัปดาห์ต้องไม่น้อยกว่า 60 หน้า');
      return;
    }
    if (slidesPerWeek > STAGE6_MAX_SLIDES) {
      setValidationError(`จำนวนหน้าสไลด์ต่อสัปดาห์รองรับสูงสุด ${STAGE6_MAX_SLIDES} หน้า`);
      return;
    }
    if (textbookPages < 20) {
      setValidationError('จำนวนหน้าเอกสารประกอบการสอนควรไม่น้อยกว่า 20 หน้าต่อสัปดาห์');
      return;
    }
    if (startWeek > endWeek) {
      setValidationError('สัปดาห์เริ่มต้นต้องไม่มากกว่าสัปดาห์สิ้นสุด');
      return;
    }

    setValidationError(null);
    onConfirmStart({
      durationMinutesPerWeek: durationMinutes,
      slidesPerWeek,
      textbookPagesPerWeek: textbookPages,
      startWeek,
      endWeek,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stage1-auto-produce-title"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
              <Sparkles className="w-3.5 h-3.5" />
              <span>ระบบสร้างเนื้อหาอัตโนมัติครบ 15 สัปดาห์ + บันทึก Google Drive</span>
            </div>
            <h3
              id="stage1-auto-produce-title"
              className="text-lg font-bold text-slate-900 leading-snug"
            >
              ตั้งค่าจำนวนนาทีและจำนวนหน้าสไลด์ก่อนเริ่มสร้างทั้งหมด
            </h3>
            <p className="text-xs text-slate-600">{courseLabel}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isRunning}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* 1. Teaching Duration per Session (>= 90 mins) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="auto-duration-input"
                className="flex items-center gap-2 text-sm font-semibold text-slate-900"
              >
                <Clock className="w-4 h-4 text-blue-700 shrink-0" />
                <span>ระยะเวลาสอนต่อคาบ / สัปดาห์ (นาที)</span>
              </label>
              <span className="text-[11px] font-medium text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
                ขั้นต่ำ 90 นาที/คาบ
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                id="auto-duration-input"
                type="number"
                min={90}
                max={240}
                step={5}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value) || 90)}
                className="w-28 px-3 py-2 text-sm font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
              />
              <span className="text-xs text-slate-600 mr-2">นาที / คาบ</span>
              {[90, 120, 150, 180].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDurationMinutes(preset)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    durationMinutes === preset
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {preset} นาที
                </button>
              ))}
            </div>
          </div>

          {/* 2. Slide Count per Week (>= 60 slides) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="auto-slides-input"
                className="flex items-center gap-2 text-sm font-semibold text-slate-900"
              >
                <Presentation className="w-4 h-4 text-indigo-700 shrink-0" />
                <span>จำนวนหน้าสไลด์ประกอบการสอน 16:9 ต่อสัปดาห์ (แผ่น)</span>
              </label>
              <span className="text-[11px] font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md">
                ไม่น้อยกว่า 60 หน้า
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                id="auto-slides-input"
                type="number"
                min={60}
                max={STAGE6_MAX_SLIDES}
                step={1}
                value={slidesPerWeek}
                onChange={(e) => setSlidesPerWeek(Number(e.target.value) || 60)}
                className="w-28 px-3 py-2 text-sm font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600 tabular-nums"
              />
              <span className="text-xs text-slate-600 mr-2">หน้า / สัปดาห์</span>
              {[60, 65, 70, 80].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSlidesPerWeek(preset)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    slidesPerWeek === preset
                      ? 'bg-indigo-700 text-white border-indigo-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {preset} หน้า
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">
              เฉลี่ยประมาณ {(durationMinutes / Math.max(1, slidesPerWeek)).toFixed(1)} นาทีต่อสไลด์ ·
              รวม {slidesPerWeek * totalWeeks} หน้าสำหรับ {totalWeeks} สัปดาห์
            </p>
          </div>

          {/* 3. Textbook Pages per Week & Week Range (Default 1–15) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5">
              <label
                htmlFor="auto-textbook-pages"
                className="flex items-center gap-2 text-sm font-semibold text-slate-900"
              >
                <BookOpen className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>เอกสารประกอบการสอน (หน้า A4)</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="auto-textbook-pages"
                  type="number"
                  min={20}
                  max={60}
                  step={5}
                  value={textbookPages}
                  onChange={(e) => setTextbookPages(Number(e.target.value) || 20)}
                  className="w-24 px-3 py-2 text-sm font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 tabular-nums"
                />
                <span className="text-xs text-slate-600">หน้า / สัปดาห์</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[20, 25, 30, 40].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setTextbookPages(p)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                      textbookPages === p
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {p} หน้า
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <CalendarDays className="w-4 h-4 text-amber-700 shrink-0" />
                <span>ขอบเขตสัปดาห์ที่จะสร้าง</span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={startWeek}
                  onChange={(e) => {
                    const nextStart = Number(e.target.value);
                    setStartWeek(nextStart);
                    if (nextStart > endWeek) setEndWeek(nextStart);
                  }}
                  aria-label="สัปดาห์เริ่มต้น"
                  className="flex-1 px-2.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {Array.from({ length: 15 }, (_, idx) => idx + 1).map((w) => (
                    <option key={w} value={w}>
                      สัปดาห์ที่ {w}
                    </option>
                  ))}
                </select>
                <span className="text-xs text-slate-500">ถึง</span>
                <select
                  value={endWeek}
                  onChange={(e) => setEndWeek(Number(e.target.value))}
                  aria-label="สัปดาห์สิ้นสุด"
                  className="flex-1 px-2.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {Array.from({ length: 15 }, (_, idx) => idx + 1).map((w) => (
                    <option key={w} value={w} disabled={w < startWeek}>
                      สัปดาห์ที่ {w}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] text-slate-600">
                ค่าเริ่มต้น: <strong>ครบทั้งหมด 15 สัปดาห์ (สัปดาห์ที่ 1–15)</strong> · เลือกช่วงได้หากต้องการทำต่อ
              </p>
            </div>
          </div>

          {/* 4. Automated Output Summary */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
              <Layers className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>รายการที่จะสร้างและบันทึกเข้า Google Drive อัตโนมัติ (ไม่ต้องกดเซฟทีละขั้น)</span>
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-700">
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>บันทึก มคอ.3 และสร้าง Course Syllabus (15 สัปดาห์)</span>
              </li>
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>สร้างตาราง CLO / LO / SLO &amp; Mapping (CSO)</span>
              </li>
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>โครงสร้างภาพรวม + เอกสารประกอบการสอน ({textbookPages} หน้า/สัปดาห์)</span>
              </li>
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>สไลด์ 16:9 ({slidesPerWeek} หน้า · {durationMinutes} นาที) + โฟลเดอร์ Asset</span>
              </li>
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>แผนการสอน {durationMinutes} นาที + ข้อสอบ Pre/Post-test</span>
              </li>
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>กิจกรรม Active Learning + Storyboard &amp; บทพูด HeyGen</span>
              </li>
            </ul>
          </div>

          {validationError && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {validationError}
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-2 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isRunning}
              className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl cursor-pointer disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={isRunning}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-blue-800 via-indigo-700 to-emerald-700 hover:from-blue-900 hover:via-indigo-800 hover:to-emerald-800 rounded-xl shadow-sm transition-all cursor-pointer disabled:opacity-60"
            >
              <Cloud className="w-4 h-4 shrink-0" />
              <span>
                ยืนยันและเริ่มสร้างเนื้อหาทั้งหมด ({totalWeeks} สัปดาห์) + บันทึกเข้า Google Drive
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
