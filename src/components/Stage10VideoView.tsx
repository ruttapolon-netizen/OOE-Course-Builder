import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clapperboard,
  Copy,
  ExternalLink,
  Film,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type {
  DriveSavedRecord,
  Stage10VideoPackageData,
  StageNumber,
  StageStatus,
  StoryboardScene,
  VideoClip,
} from '../types/studio';

interface DeliverableSummaryItem {
  stage: StageNumber;
  label: string;
  status: StageStatus;
  hasData: boolean;
  driveLinks: DriveSavedRecord[];
}

interface Stage10VideoViewProps {
  weekNumber: number;
  weekTopic: string;
  data: Stage10VideoPackageData | null;
  stage10Status: StageStatus;
  isGenerating: boolean;
  stageMessage: string;
  error: string | null;
  isManualEditing: boolean;
  onGenerate: () => void;
  onChange: (updated: Stage10VideoPackageData) => void;
  summaryDeliverables: DeliverableSummaryItem[];
  onJumpToStage: (stage: StageNumber) => void;
}

const SHOT_TYPES: StoryboardScene['shotType'][] = [
  'Presenter',
  'Slide',
  'Split-Screen',
  'B-Roll',
  'Demo',
];

export const Stage10VideoView: React.FC<Stage10VideoViewProps> = ({
  weekNumber,
  weekTopic,
  data,
  stage10Status,
  isGenerating,
  stageMessage,
  error,
  isManualEditing,
  onGenerate,
  onChange,
  summaryDeliverables,
  onJumpToStage,
}) => {
  const [activeClipIndex, setActiveClipIndex] = useState(0);
  const [copiedClipId, setCopiedClipId] = useState<string | null>(null);
  const [editingOverview, setEditingOverview] = useState(false);
  const [editingClipMeta, setEditingClipMeta] = useState(false);
  const [editingScript, setEditingScript] = useState(false);
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null);
  const [editingPostNotes, setEditingPostNotes] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<{
    label: string;
    previous: Stage10VideoPackageData;
  } | null>(null);

  const isCompleted = stage10Status === 'approved' || stage10Status === 'saved_to_drive';
  const safeClipIdx =
    data && data.clips.length > 0 ? Math.min(activeClipIndex, data.clips.length - 1) : 0;
  const activeClip = data?.clips[safeClipIdx] ?? null;

  const commitWithUndo = (label: string, next: Stage10VideoPackageData) => {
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
    const now = Date.now();
    const manual: Stage10VideoPackageData = {
      weekNumber,
      weekLabel: `สัปดาห์ที่ ${weekNumber}`,
      topicTitle: weekTopic || `หัวข้อสัปดาห์ที่ ${weekNumber}`,
      totalDurationMinutes: 6,
      productionOverview:
        'ชุดวิดีโอการสอนแบบ Micro-learning เน้นการอธิบายแนวคิดสำคัญพร้อมตัวอย่างประยุกต์ใช้งานจริง',
      clips: [
        {
          id: `clip-${now}`,
          clipNumber: 1,
          title: weekTopic ? `แนะนำแนวคิดหลัก: ${weekTopic}` : 'คลิปที่ 1: แนวคิดหลักประจำบทเรียน',
          targetDurationMinutes: 6,
          alignedSlo: `SLO${weekNumber}.1`,
          avatarPromptNote: 'โทนเสียงเป็นกันเอง ชัดเจน จังหวะการพูดสม่ำเสมอระดับผู้เชี่ยวชาญ',
          narrationScript:
            'สวัสดีครับนักศึกษาทุกท่าน ในคลิปนี้เราจะมาเรียนรู้แนวคิดสำคัญและตัวอย่างการประยุกต์ใช้...',
          storyboard: [
            {
              id: `scene-${now}-1`,
              sceneNumber: 1,
              timecode: '00:00–00:45',
              shotType: 'Presenter',
              visualDescription: 'ผู้บรรยายปรากฏตัวกลางจอพร้อมกราฟิกชื่อหัวข้อ',
              onScreenText: weekTopic || `สัปดาห์ที่ ${weekNumber}`,
              narrationExcerpt: 'สวัสดีครับนักศึกษาทุกท่าน ยินดีต้อนรับเข้าสู่บทเรียน...',
            },
          ],
        },
      ],
      postProductionNotes:
        'ใส่คำบรรยายภาษาไทย (Thai Subtitles) และกราฟิกเน้นคีย์เวิร์ดสำคัญทุกช่วงเปลี่ยนหัวข้อ',
      generatedAt: new Date().toISOString(),
    };
    onChange(manual);
    setActiveClipIndex(0);
    setEditingClipMeta(true);
  };

  const updateClip = (clipIndex: number, patch: Partial<VideoClip>) => {
    if (!data) return;
    const next = [...data.clips];
    next[clipIndex] = { ...next[clipIndex], ...patch };
    onChange({
      ...data,
      clips: next,
      totalDurationMinutes: next.reduce((s, c) => s + (Number(c.targetDurationMinutes) || 0), 0),
    });
  };

  const addClip = () => {
    if (!data) return;
    const nextNum = data.clips.length + 1;
    const newClipId = `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newClip: VideoClip = {
      id: newClipId,
      clipNumber: nextNum,
      title: `คลิปที่ ${nextNum}: หัวข้อใหม่`,
      targetDurationMinutes: 5,
      alignedSlo: `SLO${weekNumber}.${nextNum}`,
      avatarPromptNote: 'น้ำเสียงชัดเจน เป็นธรรมชาติ เน้นคำสำคัญ',
      narrationScript: '',
      storyboard: [
        {
          id: `scene-${Date.now()}-1`,
          sceneNumber: 1,
          timecode: '00:00–00:30',
          shotType: 'Presenter',
          visualDescription: '',
          onScreenText: '',
          narrationExcerpt: '',
        },
      ],
    };
    const nextClips = [...data.clips, newClip];
    onChange({
      ...data,
      clips: nextClips,
      totalDurationMinutes: nextClips.reduce(
        (s, c) => s + (Number(c.targetDurationMinutes) || 0),
        0
      ),
    });
    setActiveClipIndex(nextClips.length - 1);
    setEditingClipMeta(true);
  };

  const removeClip = (clipIndex: number) => {
    if (!data) return;
    const target = data.clips[clipIndex];
    const nextClips = data.clips
      .filter((_, i) => i !== clipIndex)
      .map((c, i) => ({ ...c, clipNumber: i + 1 }));
    commitWithUndo(`ลบคลิปที่ ${target?.clipNumber ?? clipIndex + 1}`, {
      ...data,
      clips: nextClips,
      totalDurationMinutes: nextClips.reduce(
        (s, c) => s + (Number(c.targetDurationMinutes) || 0),
        0
      ),
    });
    setActiveClipIndex((prev) => Math.max(0, Math.min(prev, nextClips.length - 1)));
    setEditingClipMeta(false);
    setEditingScript(false);
    setEditingSceneId(null);
  };

  const updateScene = (
    clipIndex: number,
    sceneIndex: number,
    patch: Partial<StoryboardScene>
  ) => {
    if (!data) return;
    const clip = data.clips[clipIndex];
    if (!clip) return;
    const nextScenes = [...clip.storyboard];
    nextScenes[sceneIndex] = { ...nextScenes[sceneIndex], ...patch };
    updateClip(clipIndex, { storyboard: nextScenes });
  };

  const addScene = (clipIndex: number) => {
    if (!data) return;
    const clip = data.clips[clipIndex];
    if (!clip) return;
    const nextNum = clip.storyboard.length + 1;
    const newId = `scene-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    updateClip(clipIndex, {
      storyboard: [
        ...clip.storyboard,
        {
          id: newId,
          sceneNumber: nextNum,
          timecode: '00:00–00:30',
          shotType: 'Split-Screen',
          visualDescription: '',
          onScreenText: '',
          narrationExcerpt: '',
        },
      ],
    });
    setEditingSceneId(newId);
  };

  const removeScene = (clipIndex: number, sceneIndex: number) => {
    if (!data) return;
    const clip = data.clips[clipIndex];
    if (!clip) return;
    const removed = clip.storyboard[sceneIndex];
    const nextScenes = clip.storyboard
      .filter((_, i) => i !== sceneIndex)
      .map((sc, i) => ({ ...sc, sceneNumber: i + 1 }));
    const nextClips = [...data.clips];
    nextClips[clipIndex] = { ...clip, storyboard: nextScenes };
    commitWithUndo(`ลบซีนที่ ${removed?.sceneNumber ?? sceneIndex + 1}`, {
      ...data,
      clips: nextClips,
    });
    if (removed && editingSceneId === removed.id) {
      setEditingSceneId(null);
    }
  };

  const handleCopyScript = async (clip: VideoClip) => {
    try {
      await navigator.clipboard.writeText(clip.narrationScript);
      setCopiedClipId(clip.id);
      setTimeout(() => setCopiedClipId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const statusText = (st: StageStatus) => {
    if (st === 'saved_to_drive') return 'บันทึก Google Drive แล้ว';
    if (st === 'approved') return 'ผ่านการอนุมัติแล้ว';
    if (st === 'in_review') return 'รอตรวจสอบ/อนุมัติ';
    return 'ยังไม่ดำเนินการ';
  };

  const showOverviewEditor = isManualEditing || editingOverview;
  const showClipMetaEditor = isManualEditing || editingClipMeta;
  const showScriptEditor = isManualEditing || editingScript;
  const showPostNotesEditor = isManualEditing || editingPostNotes;

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-800">
            <Video className="w-4 h-4 text-teal-600" />
            <span className="tabular-nums">
              ชุดผลิตวิดีโอการสอน Micro-learning & Storyboard · สัปดาห์ที่ {weekNumber}
            </span>
          </div>
          <p className="text-sm text-slate-600">
            {weekTopic
              ? `หัวข้อ: ${weekTopic}`
              : 'บทพูดบรรยายธรรมชาติพร้อมใช้งานกับ AI Avatar (HeyGen / Synthesia) คู่กับตาราง Storyboard และ Cut Scenes'}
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
              <span>สร้างชุดผลิตวิดีโอด้วยตนเอง</span>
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
                <span>กำลังเขียนบทพูดและ Storyboard...</span>
              </>
            ) : data ? (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>สร้างชุดผลิตวิดีโอใหม่ด้วย AI</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>สร้างบทพูดวิดีโอ & Storyboard</span>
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
              {stageMessage || `กำลังเขียนสคริปต์ Micro-learning และ Storyboard สัปดาห์ที่ ${weekNumber}...`}
            </span>
          </div>
          <div className="space-y-3 animate-pulse">
            <div className="h-24 bg-slate-100 rounded-xl" />
            <div className="h-40 bg-slate-100 rounded-xl" />
          </div>
        </div>
      )}

      {!isGenerating && !data && (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-4">
          <p className="text-sm font-medium text-slate-800">
            ยังไม่ได้สร้างชุดผลิตวิดีโอการสอนสำหรับสัปดาห์ที่ {weekNumber}
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            กดปุ่มเพื่อให้ AI แปลงเนื้อหาและสไลด์เป็นคลิป Micro-learning (5–8 นาทีต่อคลิป) พร้อมบทพูดสำหรับ AI Avatar และตาราง Storyboard หรือกดสร้างด้วยตนเองเพื่อกรอกและแก้ไขได้ทันที
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleCreateManual}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>สร้างชุดผลิตวิดีโอด้วยตนเอง</span>
            </button>
          </div>
        </div>
      )}

      {!isGenerating && data && (
        <div className="space-y-5">
          {/* Production Overview */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                {!showOverviewEditor && (
                  <h3 className="text-base font-semibold text-slate-900">{data.topicTitle}</h3>
                )}
                <span className="text-xs font-semibold text-teal-700 tabular-nums">
                  {data.clips.length} คลิป Micro-learning · เวลารวม {data.totalDurationMinutes} นาที
                </span>
              </div>
              {!isManualEditing && (
                <button
                  type="button"
                  onClick={() => setEditingOverview((prev) => !prev)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                    editingOverview
                      ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                      : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {editingOverview ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>เสร็จสิ้น</span>
                    </>
                  ) : (
                    <>
                      <Pencil className="w-3.5 h-3.5" />
                      <span>แก้ไขภาพรวม</span>
                    </>
                  )}
                </button>
              )}
            </div>
            {showOverviewEditor ? (
              <div className="space-y-2.5">
                <input
                  value={data.topicTitle}
                  onChange={(e) => onChange({ ...data, topicTitle: e.target.value })}
                  placeholder="ชื่อหัวข้อชุดวิดีโอ"
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-900"
                />
                <textarea
                  rows={3}
                  value={data.productionOverview}
                  onChange={(e) => onChange({ ...data, productionOverview: e.target.value })}
                  placeholder="ภาพรวมแนวทางการผลิตวิดีโอ"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800"
                />
              </div>
            ) : (
              <p className="text-sm text-slate-700 leading-relaxed">{data.productionOverview}</p>
            )}
          </div>

          {/* Clip Selector & Active Clip Editor/Viewer */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 pt-3 pb-2 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
              <div className="flex flex-wrap items-center gap-1">
                {data.clips.map((clip, idx) => (
                  <button
                    key={clip.id || idx}
                    type="button"
                    onClick={() => {
                      setActiveClipIndex(idx);
                      setEditingSceneId(null);
                    }}
                    className={`px-4 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                      safeClipIdx === idx
                        ? 'border-blue-800 text-blue-800 bg-white rounded-t-md'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    คลิปที่ {clip.clipNumber} ({clip.targetDurationMinutes} น.)
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={addClip}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>เพิ่มคลิป</span>
              </button>
            </div>

            {!activeClip ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-xs text-slate-500">ยังไม่มีคลิปวิดีโอในชุดนี้</p>
                <button
                  type="button"
                  onClick={addClip}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มคลิปแรก</span>
                </button>
              </div>
            ) : (
              <div className="p-6 space-y-6">
                {/* Clip Meta */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-blue-800">
                      ข้อมูลคลิปที่ {activeClip.clipNumber}
                    </div>
                    <div className="flex items-center gap-2">
                      {!isManualEditing && (
                        <button
                          type="button"
                          onClick={() => setEditingClipMeta((prev) => !prev)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                            editingClipMeta
                              ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                              : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {editingClipMeta ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>เสร็จสิ้น</span>
                            </>
                          ) : (
                            <>
                              <Pencil className="w-3.5 h-3.5" />
                              <span>แก้ไขข้อมูลคลิป</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => removeClip(safeClipIdx)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>ลบคลิปนี้</span>
                      </button>
                    </div>
                  </div>

                  {showClipMetaEditor ? (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <input
                        value={activeClip.title}
                        onChange={(e) => updateClip(safeClipIdx, { title: e.target.value })}
                        placeholder="ชื่อคลิป"
                        className="md:col-span-2 border border-slate-300 rounded-lg px-3 py-1.5 text-sm font-semibold"
                      />
                      <input
                        value={activeClip.alignedSlo}
                        onChange={(e) => updateClip(safeClipIdx, { alignedSlo: e.target.value })}
                        placeholder="SLO"
                        className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                      />
                      <input
                        value={activeClip.avatarPromptNote}
                        onChange={(e) =>
                          updateClip(safeClipIdx, { avatarPromptNote: e.target.value })
                        }
                        placeholder="คำแนะนำ AI Avatar / น้ำเสียง"
                        className="md:col-span-2 border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                      />
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={activeClip.targetDurationMinutes}
                        onChange={(e) =>
                          updateClip(safeClipIdx, {
                            targetDurationMinutes: Math.max(1, Number(e.target.value) || 5),
                          })
                        }
                        className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                      />
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-base font-semibold text-slate-900">
                          คลิปที่ {activeClip.clipNumber}: {activeClip.title}
                        </h4>
                        <span className="text-xs font-medium text-teal-700 tabular-nums">
                          {activeClip.targetDurationMinutes} นาที · {activeClip.alignedSlo}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        <span className="font-semibold text-blue-800">
                          คำแนะนำ AI Avatar / โทนเสียง:
                        </span>{' '}
                        {activeClip.avatarPromptNote || '-'}
                      </p>
                    </>
                  )}
                </div>

                {/* Narration Script */}
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                      <Film className="w-4 h-4 text-blue-800" />
                      <span>บทพูดบรรยาย (Narration Script — พร้อมวางใน AI Avatar)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {!isManualEditing && (
                        <button
                          type="button"
                          onClick={() => setEditingScript((prev) => !prev)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
                            editingScript
                              ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                              : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {editingScript ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>เสร็จสิ้น</span>
                            </>
                          ) : (
                            <>
                              <Pencil className="w-3.5 h-3.5" />
                              <span>แก้ไขบทพูด</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCopyScript(activeClip)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        {copiedClipId === activeClip.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-teal-600" />
                            <span>คัดลอกแล้ว</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>คัดลอกบทพูด</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="p-4">
                    {showScriptEditor ? (
                      <textarea
                        rows={8}
                        value={activeClip.narrationScript}
                        onChange={(e) =>
                          updateClip(safeClipIdx, { narrationScript: e.target.value })
                        }
                        placeholder="พิมพ์บทพูดบรรยายสำหรับคลิปนี้..."
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800 leading-relaxed"
                      />
                    ) : (
                      <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                        {activeClip.narrationScript || '-'}
                      </p>
                    )}
                  </div>
                </div>

                {/* Storyboard & Cut Scenes Table with Always-Visible Add / Edit / Delete */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                      <Clapperboard className="w-4 h-4 text-teal-600" />
                      <span>Storyboard & Cut Scenes ({activeClip.storyboard.length} ซีน)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => addScene(safeClipIdx)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>เพิ่มซีน</span>
                    </button>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                          <th className="py-2.5 px-3 w-28">ซีน / เวลา</th>
                          <th className="py-2.5 px-3 w-32">มุมภาพ (Cut)</th>
                          <th className="py-2.5 px-3">รายละเอียดภาพ / สไลด์ / B-Roll</th>
                          <th className="py-2.5 px-3 w-48">On-screen Text</th>
                          <th className="py-2.5 px-3">ช่วงบทพูดกำกับ</th>
                          <th className="py-2.5 px-2.5 w-20 text-right">จัดการ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {activeClip.storyboard.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-6 px-4 text-center text-xs text-slate-400">
                              ยังไม่มีซีนใน Storyboard กดปุ่ม &quot;เพิ่มซีน&quot; ด้านบนเพื่อเพิ่มรายการ
                            </td>
                          </tr>
                        ) : (
                          activeClip.storyboard.map((sc, scIdx) => {
                            const rowId = sc.id || `scene-idx-${scIdx}`;
                            const isRowEditing = isManualEditing || editingSceneId === rowId;
                            return (
                              <tr key={rowId} className="align-top hover:bg-slate-50/50">
                                <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                                  <div className="font-semibold text-blue-800">
                                    ซีน {sc.sceneNumber}
                                  </div>
                                  {isRowEditing ? (
                                    <input
                                      value={sc.timecode}
                                      onChange={(e) =>
                                        updateScene(safeClipIdx, scIdx, {
                                          timecode: e.target.value,
                                        })
                                      }
                                      className="mt-1 w-full border border-slate-300 rounded px-1.5 py-0.5 text-[11px] bg-white"
                                    />
                                  ) : (
                                    <div className="text-[11px] text-slate-500">{sc.timecode}</div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 font-semibold text-teal-800">
                                  {isRowEditing ? (
                                    <select
                                      value={sc.shotType}
                                      onChange={(e) =>
                                        updateScene(safeClipIdx, scIdx, {
                                          shotType: e.target.value as StoryboardScene['shotType'],
                                        })
                                      }
                                      className="w-full border border-slate-300 rounded px-1.5 py-1 text-xs bg-white"
                                    >
                                      {SHOT_TYPES.map((st) => (
                                        <option key={st} value={st}>
                                          {st}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    sc.shotType
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-slate-700 leading-relaxed">
                                  {isRowEditing ? (
                                    <textarea
                                      rows={2}
                                      value={sc.visualDescription}
                                      onChange={(e) =>
                                        updateScene(safeClipIdx, scIdx, {
                                          visualDescription: e.target.value,
                                        })
                                      }
                                      className="w-full border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                                    />
                                  ) : (
                                    sc.visualDescription || '-'
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-slate-900 font-medium leading-relaxed">
                                  {isRowEditing ? (
                                    <textarea
                                      rows={2}
                                      value={sc.onScreenText}
                                      onChange={(e) =>
                                        updateScene(safeClipIdx, scIdx, {
                                          onScreenText: e.target.value,
                                        })
                                      }
                                      className="w-full border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                                    />
                                  ) : (
                                    sc.onScreenText || '-'
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600 leading-relaxed">
                                  {isRowEditing ? (
                                    <textarea
                                      rows={2}
                                      value={sc.narrationExcerpt}
                                      onChange={(e) =>
                                        updateScene(safeClipIdx, scIdx, {
                                          narrationExcerpt: e.target.value,
                                        })
                                      }
                                      className="w-full border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                                    />
                                  ) : (
                                    sc.narrationExcerpt || '-'
                                  )}
                                </td>
                                <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    {!isManualEditing && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditingSceneId((prev) =>
                                            prev === rowId ? null : rowId
                                          )
                                        }
                                        className="p-1 text-slate-500 hover:text-blue-800 cursor-pointer"
                                        title={editingSceneId === rowId ? 'บันทึกซีน' : 'แก้ไขซีน'}
                                        aria-label="แก้ไขซีน"
                                      >
                                        {editingSceneId === rowId ? (
                                          <Check className="w-4 h-4 text-emerald-700" />
                                        ) : (
                                          <Pencil className="w-4 h-4" />
                                        )}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => removeScene(safeClipIdx, scIdx)}
                                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                      title="ลบซีนนี้"
                                      aria-label="ลบซีน"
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

          {/* Post-production notes */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-blue-800">
                ข้อแนะนำการตัดต่อและหลังการถ่ายทำ (Post-Production Notes)
              </div>
              <div className="flex items-center gap-2">
                {!isManualEditing && (
                  <button
                    type="button"
                    onClick={() => setEditingPostNotes((prev) => !prev)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                      editingPostNotes
                        ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                        : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {editingPostNotes ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>เสร็จสิ้น</span>
                      </>
                    ) : (
                      <>
                        <Pencil className="w-3.5 h-3.5" />
                        <span>แก้ไขหมายเหตุ</span>
                      </>
                    )}
                  </button>
                )}
                {data.postProductionNotes.trim() && (
                  <button
                    type="button"
                    onClick={() =>
                      commitWithUndo('ลบข้อแนะนำหลังการถ่ายทำ', {
                        ...data,
                        postProductionNotes: '',
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>ลบ</span>
                  </button>
                )}
              </div>
            </div>
            {showPostNotesEditor ? (
              <textarea
                rows={3}
                value={data.postProductionNotes}
                onChange={(e) => onChange({ ...data, postProductionNotes: e.target.value })}
                placeholder="พิมพ์ข้อแนะนำการตัดต่อ ซับไตเติล หรือกราฟิกประกอบ..."
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800"
              />
            ) : (
              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                {data.postProductionNotes || 'ยังไม่มีหมายเหตุการตัดต่อ กด "แก้ไขหมายเหตุ" เพื่อเพิ่ม'}
              </p>
            )}
          </div>
        </div>
      )}

      {/* END OF FLOWCHART: Summary Dashboard */}
      {isCompleted && (
        <section className="bg-white border border-teal-300 rounded-xl overflow-hidden">
          <div className="px-6 py-4 bg-teal-50/70 border-b border-teal-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-teal-700 shrink-0" />
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  จบกระบวนการผลิตสื่อการสอน — สรุปผลงานทั้งหมด (สัปดาห์ที่ {weekNumber})
                </h3>
                <p className="text-xs text-slate-600">
                  สรุปรายการเอกสารและสื่อการสอนทั้งหมดพร้อมสถานะการอนุมัติและลิงก์ Google Drive
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                  <th className="py-3 px-4 w-24">ขั้นตอน</th>
                  <th className="py-3 px-4">ชิ้นงาน / เอกสารการสอน</th>
                  <th className="py-3 px-4 w-44">สถานะ</th>
                  <th className="py-3 px-4">ลิงก์ Google Drive</th>
                  <th className="py-3 px-4 w-28 text-right">เปิดดู</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {summaryDeliverables.map((item) => (
                  <tr key={item.stage} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4 font-semibold text-blue-800 tabular-nums">
                      ขั้นตอนที่ {item.stage}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{item.label}</td>
                    <td className="py-3 px-4">
                      <span
                        className={
                          item.status === 'saved_to_drive'
                            ? 'font-semibold text-teal-700'
                            : item.status === 'approved'
                              ? 'font-semibold text-emerald-700'
                              : 'text-slate-500'
                        }
                      >
                        {statusText(item.status)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {item.driveLinks.length > 0 ? (
                        <div className="space-y-1">
                          {item.driveLinks.map((lnk) => (
                            <a
                              key={lnk.id}
                              href={lnk.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-blue-800 hover:underline mr-3"
                            >
                              <span className="truncate max-w-[260px]">{lnk.name}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400">ยังไม่ได้บันทึกลง Google Drive</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onJumpToStage(item.stage)}
                        className="text-blue-800 hover:underline font-medium cursor-pointer whitespace-nowrap"
                      >
                        ไปที่ขั้นตอนนี้
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
