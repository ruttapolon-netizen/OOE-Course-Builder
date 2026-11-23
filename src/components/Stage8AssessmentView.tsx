import React, { useState } from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ExamQuestion, Stage8AssessmentData } from '../types/studio';

interface Stage8AssessmentViewProps {
  weekNumber: number;
  weekTopic: string;
  data: Stage8AssessmentData | null;
  isGenerating: boolean;
  stageMessage: string;
  error: string | null;
  isManualEditing: boolean;
  onGenerate: () => void;
  onChange: (updated: Stage8AssessmentData) => void;
}

type ExamTab = 'pre' | 'post' | 'both';

export const Stage8AssessmentView: React.FC<Stage8AssessmentViewProps> = ({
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
  const [activeTab, setActiveTab] = useState<ExamTab>('pre');
  const [showAnswers, setShowAnswers] = useState(true);

  const updateQuestion = (
    setKey: 'preTest' | 'postTest',
    index: number,
    patch: Partial<ExamQuestion>
  ) => {
    if (!data) return;
    const next = [...data[setKey]];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, [setKey]: next });
  };

  const addQuestion = (setKey: 'preTest' | 'postTest', type: 'mcq' | 'essay') => {
    if (!data) return;
    const list = data[setKey];
    const nextNum = list.length + 1;
    onChange({
      ...data,
      [setKey]: [
        ...list,
        {
          id: `${setKey}-${Date.now()}`,
          questionNumber: nextNum,
          type,
          sloCode: `SLO${weekNumber}.1`,
          bloomLevel: type === 'mcq' ? 'เข้าใจ (Understand)' : 'วิเคราะห์ (Analyze)',
          prompt: '',
          choices: type === 'mcq' ? ['ก. ', 'ข. ', 'ค. ', 'ง. '] : [],
          correctAnswer: '',
          explanation: '',
          points: type === 'mcq' ? 1 : 5,
        },
      ],
    });
  };

  const removeQuestion = (setKey: 'preTest' | 'postTest', index: number) => {
    if (!data) return;
    const next = data[setKey]
      .filter((_, i) => i !== index)
      .map((q, i) => ({ ...q, questionNumber: i + 1 }));
    onChange({ ...data, [setKey]: next });
  };

  const renderQuestionList = (setKey: 'preTest' | 'postTest', title: string) => {
    if (!data) return null;
    const list = data[setKey];
    const totalPoints = list.reduce((sum, q) => sum + (Number(q.points) || 0), 0);

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
            <p className="text-xs text-slate-500 tabular-nums">
              จำนวน {list.length} ข้อ · คะแนนรวม {totalPoints} คะแนน
            </p>
          </div>
          {isManualEditing && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => addQuestion(setKey, 'mcq')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>เพิ่มข้อปรนัย</span>
              </button>
              <button
                type="button"
                onClick={() => addQuestion(setKey, 'essay')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>เพิ่มข้ออัตนัย</span>
              </button>
            </div>
          )}
        </div>

        <div className="space-y-3">
          {list.map((q, idx) => (
            <div
              key={q.id || idx}
              className="border border-slate-200 rounded-xl p-5 bg-white space-y-3"
            >
              {/* Meta line */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                {isManualEditing ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-blue-800 tabular-nums">
                      ข้อที่ {q.questionNumber}
                    </span>
                    <select
                      value={q.type}
                      onChange={(e) =>
                        updateQuestion(setKey, idx, {
                          type: e.target.value as 'mcq' | 'essay',
                          choices:
                            e.target.value === 'mcq' && q.choices.length === 0
                              ? ['ก. ', 'ข. ', 'ค. ', 'ง. ']
                              : e.target.value === 'essay'
                                ? []
                                : q.choices,
                        })
                      }
                      className="border border-slate-300 rounded px-2 py-1 text-xs"
                    >
                      <option value="mcq">ปรนัย (MCQ)</option>
                      <option value="essay">อัตนัย (Essay)</option>
                    </select>
                    <input
                      value={q.sloCode}
                      onChange={(e) => updateQuestion(setKey, idx, { sloCode: e.target.value })}
                      placeholder="SLO"
                      className="w-24 border border-slate-300 rounded px-2 py-1 text-xs"
                    />
                    <input
                      value={q.bloomLevel}
                      onChange={(e) => updateQuestion(setKey, idx, { bloomLevel: e.target.value })}
                      placeholder="ระดับ Bloom"
                      className="w-36 border border-slate-300 rounded px-2 py-1 text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={q.points}
                      onChange={(e) =>
                        updateQuestion(setKey, idx, { points: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="w-16 border border-slate-300 rounded px-2 py-1 text-xs text-center"
                    />
                    <span className="text-slate-500">คะแนน</span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 tabular-nums">
                    <span className="font-semibold text-blue-800">ข้อที่ {q.questionNumber}</span>
                    <span className="text-slate-300">·</span>
                    <span className="font-medium text-slate-700">
                      {q.type === 'mcq' ? 'ปรนัย (MCQ)' : 'อัตนัย (Essay)'}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="font-semibold text-teal-700">{q.sloCode}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-600">{q.bloomLevel}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-600">{q.points} คะแนน</span>
                  </div>
                )}

                {isManualEditing && (
                  <button
                    type="button"
                    onClick={() => removeQuestion(setKey, idx)}
                    className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                    aria-label="ลบข้อสอบ"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Prompt */}
              {isManualEditing ? (
                <textarea
                  rows={2}
                  value={q.prompt}
                  onChange={(e) => updateQuestion(setKey, idx, { prompt: e.target.value })}
                  placeholder="โจทย์คำถาม"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
                />
              ) : (
                <p className="text-sm font-medium text-slate-900 leading-relaxed whitespace-pre-line">
                  {q.prompt}
                </p>
              )}

              {/* Choices */}
              {q.type === 'mcq' && (
                <div>
                  {isManualEditing ? (
                    <textarea
                      rows={4}
                      value={q.choices.join('\n')}
                      onChange={(e) =>
                        updateQuestion(setKey, idx, {
                          choices: e.target.value.split('\n'),
                        })
                      }
                      placeholder="ตัวเลือก (1 บรรทัดต่อ 1 ตัวเลือก ก. ข. ค. ง.)"
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800"
                    />
                  ) : (
                    <ul className="space-y-1.5 pl-2 text-sm text-slate-700">
                      {q.choices.map((ch, cIdx) => (
                        <li key={cIdx} className="leading-relaxed">
                          {ch}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Answer Key & Explanation */}
              {(showAnswers || isManualEditing) && (
                <div className="bg-teal-50/60 border border-teal-200/80 rounded-lg px-4 py-3 space-y-2 text-xs">
                  <div>
                    <span className="font-semibold text-teal-900">เฉลย / แนวคำตอบ: </span>
                    {isManualEditing ? (
                      <textarea
                        rows={2}
                        value={q.correctAnswer}
                        onChange={(e) =>
                          updateQuestion(setKey, idx, { correctAnswer: e.target.value })
                        }
                        className="mt-1 w-full border border-teal-200 bg-white rounded px-2.5 py-1.5 text-xs text-slate-800"
                      />
                    ) : (
                      <span className="text-slate-900 font-medium">{q.correctAnswer}</span>
                    )}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">คำอธิบายเหตุผล: </span>
                    {isManualEditing ? (
                      <textarea
                        rows={2}
                        value={q.explanation}
                        onChange={(e) => updateQuestion(setKey, idx, { explanation: e.target.value })}
                        className="mt-1 w-full border border-teal-200 bg-white rounded px-2.5 py-1.5 text-xs text-slate-800"
                      />
                    ) : (
                      <span className="text-slate-700 leading-relaxed">{q.explanation}</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-800">
            <ClipboardCheck className="w-4 h-4 text-teal-600" />
            <span className="tabular-nums">
              แบบทดสอบก่อนเรียน (Pre-test) และหลังเรียน (Post-test) · สัปดาห์ที่ {weekNumber}
            </span>
          </div>
          <p className="text-sm text-slate-600">
            {weekTopic
              ? `หัวข้อ: ${weekTopic}`
              : 'ข้อสอบคู่ขนาน (ปรนัย + อัตนัย) พร้อมเฉลย คำอธิบายเหตุผล และรหัส SLO กำกับครบทุกข้อ'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {data && (
            <button
              type="button"
              onClick={() => setShowAnswers((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {showAnswers ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showAnswers ? 'ซ่อนเฉลย (โหมดแจกผู้เรียน)' : 'แสดงเฉลยและเหตุผล'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onGenerate}
            disabled={isGenerating}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>กำลังสร้างชุดข้อสอบ...</span>
              </>
            ) : data ? (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>สร้างข้อสอบใหม่ด้วย AI</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>สร้างข้อสอบ Pre-test & Post-test</span>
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
            <span>
              {stageMessage || `กำลังออกข้อสอบคู่ขนาน Pre-test / Post-test สัปดาห์ที่ ${weekNumber}...`}
            </span>
          </div>
          <div className="space-y-3 animate-pulse">
            <div className="h-24 bg-slate-100 rounded-xl" />
            <div className="h-24 bg-slate-100 rounded-xl" />
          </div>
        </div>
      )}

      {!isGenerating && !data && (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800">
            ยังไม่ได้สร้างข้อสอบ Pre-test และ Post-test สำหรับสัปดาห์ที่ {weekNumber}
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            กดปุ่มด้านบนเพื่อให้ AI สร้างชุดข้อสอบก่อนเรียนและหลังเรียนแบบคู่ขนาน (Parallel Form) ที่วัด SLO เดียวกันพร้อมเฉลยละเอียด
          </p>
        </div>
      )}

      {!isGenerating && data && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 space-y-1.5">
            <h3 className="text-base font-semibold text-slate-900">{data.topicTitle}</h3>
            {isManualEditing ? (
              <textarea
                rows={2}
                value={data.instructions}
                onChange={(e) => onChange({ ...data, instructions: e.target.value })}
                className="w-full border border-slate-300 bg-white rounded-lg px-3 py-1.5 text-xs text-slate-800"
              />
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed">{data.instructions}</p>
            )}
          </div>

          {/* Sub-tabs */}
          <div className="px-6 pt-3 border-b border-slate-200 flex flex-wrap gap-1 bg-white">
            {[
              { id: 'pre' as const, label: `Pre-test (${data.preTest.length} ข้อ)` },
              { id: 'post' as const, label: `Post-test (${data.postTest.length} ข้อ)` },
              { id: 'both' as const, label: 'แสดงทั้ง Pre-test และ Post-test' },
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

          <div className="p-6 space-y-8">
            {(activeTab === 'pre' || activeTab === 'both') &&
              renderQuestionList('preTest', 'ส่วนที่ 1: แบบทดสอบก่อนเรียน (Pre-test)')}
            {(activeTab === 'post' || activeTab === 'both') &&
              renderQuestionList('postTest', 'ส่วนที่ 2: แบบทดสอบหลังเรียน (Post-test)')}

            {/* Scoring Guide */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-1.5">
              <div className="text-xs font-semibold text-blue-800">
                เกณฑ์การให้คะแนนและการแปลผลพัฒนาการผู้เรียน (Scoring Guide)
              </div>
              {isManualEditing ? (
                <textarea
                  rows={3}
                  value={data.scoringGuide}
                  onChange={(e) => onChange({ ...data, scoringGuide: e.target.value })}
                  className="w-full border border-slate-300 bg-white rounded-lg px-3 py-2 text-xs text-slate-800"
                />
              ) : (
                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                  {data.scoringGuide}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
