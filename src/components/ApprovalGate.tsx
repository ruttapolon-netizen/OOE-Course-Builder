import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  FolderOpen,
  Loader2,
  Pencil,
  Presentation,
  Printer,
  RotateCcw,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { DriveSavedRecord, StageNumber, StageStatus } from '../types/studio';

interface ApprovalGateProps {
  stageNumber: StageNumber;
  stageTitle: string;
  status: StageStatus;
  hasContent: boolean;
  hasDriveSave: boolean;
  targetFolderPath?: string;
  targetFolderUrl?: string;
  driveAccountEmail?: string | null;
  driveHasToken?: boolean;
  driveAuthLoading?: boolean;
  onDriveSignIn?: () => Promise<void>;
  isManualEditing: boolean;
  onToggleManualEdit: () => void;
  onApprove: () => void;
  onReopenForReview: () => void;
  onAiRevise: (feedbackPrompt: string) => Promise<void>;
  isRevising: boolean;
  reviseStageMessage?: string;
  reviseError?: string | null;
  onSaveToDrive?: () => Promise<void>;
  isSavingDrive?: boolean;
  driveError?: string | null;
  driveRecords?: DriveSavedRecord[];
  onDeleteDriveRecord?: (record: DriveSavedRecord, deleteRemoteFile: boolean) => Promise<void>;
  onOpenDriveSettings?: () => void;
  onExportWord?: () => void;
  onExportPptx?: () => Promise<void> | void;
  onExportMarkdown?: () => void;
  hidePrintPdf?: boolean;
  nextStageLabel?: string;
  onGoToNextStage?: () => void;
  manualEditHint?: string;
}

export const ApprovalGate: React.FC<ApprovalGateProps> = ({
  stageNumber,
  stageTitle,
  status,
  hasContent,
  hasDriveSave,
  targetFolderPath,
  targetFolderUrl,
  driveAccountEmail,
  driveHasToken = false,
  driveAuthLoading = false,
  onDriveSignIn,
  isManualEditing,
  onToggleManualEdit,
  onApprove,
  onReopenForReview,
  onAiRevise,
  isRevising,
  reviseStageMessage,
  reviseError,
  onSaveToDrive,
  isSavingDrive = false,
  driveError,
  driveRecords = [],
  onDeleteDriveRecord,
  onOpenDriveSettings,
  onExportWord,
  onExportPptx,
  onExportMarkdown,
  hidePrintPdf = false,
  nextStageLabel,
  onGoToNextStage,
  manualEditHint,
}) => {
  const [showAiFeedback, setShowAiFeedback] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [isExportingPptx, setIsExportingPptx] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const isApproved = status === 'approved' || status === 'saved_to_drive';
  const isSavedToDrive = status === 'saved_to_drive';

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = feedbackText.trim();
    if (!trimmed) {
      setLocalError('กรุณาระบุรายละเอียดจุดที่ต้องการให้ AI แก้ไขก่อนกดส่ง');
      return;
    }
    setLocalError(null);
    await onAiRevise(trimmed);
    setFeedbackText('');
    setShowAiFeedback(false);
  };

  const handlePptxClick = async () => {
    if (!onExportPptx || isExportingPptx) return;
    setIsExportingPptx(true);
    try {
      await onExportPptx();
    } finally {
      setIsExportingPptx(false);
    }
  };

  const handleConfirmDelete = async (record: DriveSavedRecord, deleteRemote: boolean) => {
    if (!onDeleteDriveRecord) return;
    setDeletingId(record.id);
    try {
      await onDeleteDriveRecord(record, deleteRemote);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  if (!hasContent) {
    return null;
  }

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
      {/* Gate Header */}
      <div className="px-6 py-4 bg-slate-50/80 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-800">
            <span className="tabular-nums">จุดตรวจสอบและอนุมัติ · ขั้นตอนที่ {stageNumber}</span>
            <span className="text-slate-300">·</span>
            <span
              className={
                isSavedToDrive
                  ? 'text-teal-700'
                  : isApproved
                    ? 'text-emerald-700'
                    : 'text-amber-700'
              }
            >
              {isSavedToDrive
                ? 'ผ่านการอนุมัติและบันทึก Google Drive แล้ว'
                : isApproved
                  ? 'ผ่านการอนุมัติแล้ว (พร้อมบันทึกและไปขั้นถัดไป)'
                  : 'รอการตรวจทานและอนุมัติจากผู้สอน'}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-slate-600">
            ตรวจสอบความถูกต้องของ <span className="font-medium text-slate-900">{stageTitle}</span> ก่อนดำเนินการต่อตาม Flowchart
          </p>
        </div>

        {isApproved && (
          <button
            type="button"
            onClick={onReopenForReview}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>เปิดตรวจทาน/แก้ไขใหม่</span>
          </button>
        )}
      </div>

      {/* Main Decision Controls */}
      <div className="p-6 space-y-5">
        {!isApproved ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowAiFeedback((prev) => !prev);
                    setLocalError(null);
                  }}
                  disabled={isRevising}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showAiFeedback
                      ? 'bg-blue-50 text-blue-900 border-blue-300'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  } disabled:opacity-50`}
                >
                  <Sparkles className="w-4 h-4 text-blue-700" />
                  <span>ไม่ผ่าน - ให้ AI ช่วยแก้ไข</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleManualEdit}
                  disabled={isRevising}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isManualEditing
                      ? 'bg-teal-50 text-teal-900 border-teal-400'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  } disabled:opacity-50`}
                >
                  <Pencil className="w-4 h-4 text-teal-700" />
                  <span>
                    {isManualEditing ? 'เสร็จสิ้นการแก้ไขด้วยตนเอง' : 'ไม่ผ่าน - ผู้ใช้งานแก้ไขเอง'}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={onApprove}
                disabled={isRevising}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>ผ่าน (Approve) ขั้นตอนที่ {stageNumber}</span>
              </button>
            </div>

            {isManualEditing && manualEditHint && (
              <div className="bg-teal-50/70 border border-teal-200 rounded-lg px-4 py-3 text-xs text-teal-900">
                {manualEditHint}
              </div>
            )}

            {/* AI Feedback Prompt Drawer */}
            {showAiFeedback && (
              <form
                onSubmit={(e) => void handleSubmitFeedback(e)}
                className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`feedback-stage-${stageNumber}`}
                    className="text-xs font-semibold text-slate-800"
                  >
                    ระบุจุดที่ต้องการให้ AI แก้ไขหรือปรับปรุงในขั้นตอนที่ {stageNumber}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowAiFeedback(false)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="ปิดกล่องคำสั่งแก้ไข"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <textarea
                  id={`feedback-stage-${stageNumber}`}
                  rows={3}
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  placeholder="เช่น: เพิ่มกรณีศึกษาด้านธุรกิจไทยในสัปดาห์ที่ 3, ปรับภาษาให้เหมาะกับนักศึกษา Gen Z มากขึ้น, เพิ่มข้อสอบระดับวิเคราะห์ (Analyze) อีก 2 ข้อ..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                  disabled={isRevising}
                />

                {(localError || reviseError) && (
                  <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                    <span>{localError || reviseError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">
                    ระบบจะส่งข้อมูลปัจจุบันพร้อมคำสั่งของคุณให้ Gemini API ปรับปรุงโดยคงโครงสร้างและรหัส CLO/LO/SLO ไว้
                  </span>
                  <button
                    type="submit"
                    disabled={isRevising}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {isRevising ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{reviseStageMessage || 'AI กำลังปรับปรุงข้อมูล...'}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>ส่งคำสั่งให้ AI แก้ไข</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {isRevising && !showAiFeedback && (
              <div className="flex items-center gap-2.5 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-4 py-3">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>{reviseStageMessage || 'AI กำลังปรับปรุงเนื้อหาตามคำสั่งของคุณ...'}</span>
              </div>
            )}
          </>
        ) : (
          /* Approved State: Google Drive Save + Fallback Export + Next Stage */
          <div className="space-y-5">
            {hasDriveSave && (
              <div className="border border-slate-200 rounded-xl p-5 bg-slate-50/60 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <CloudUpload className="w-4 h-4 text-teal-600 shrink-0" />
                      <span>บันทึกที่ Google Drive และดาวน์โหลดสำรอง (Fallback Export)</span>
                    </div>
                    {targetFolderPath && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <FolderOpen className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                          <span>โฟลเดอร์ปลายทาง:</span>
                          <span className="font-medium text-slate-900 truncate">{targetFolderPath}</span>
                        </span>
                        {targetFolderUrl && (
                          <a
                            href={targetFolderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-800 hover:underline font-medium shrink-0"
                          >
                            <span>เปิดโฟลเดอร์หลัก</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-500">
                      {driveAccountEmail && driveHasToken ? (
                        <span className="text-teal-700 font-medium">
                          เข้าสู่ระบบ Sripatum University แล้ว: {driveAccountEmail}
                        </span>
                      ) : (
                        <span>ต้องเข้าสู่ระบบด้วยอีเมลมหาวิทยาลัยศรีปทุม (@spu.ac.th) เพื่อบันทึกไฟล์เข้า Google Drive</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!driveHasToken && onDriveSignIn && (
                      <button
                        type="button"
                        onClick={() => void onDriveSignIn()}
                        disabled={driveAuthLoading}
                        className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        {driveAuthLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                        ) : (
                          <svg viewBox="0 0 48 48" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
                            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                          </svg>
                        )}
                        <span>Sign in with Google (@spu.ac.th)</span>
                      </button>
                    )}

                    {onOpenDriveSettings && (
                      <button
                        type="button"
                        onClick={onOpenDriveSettings}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Settings className="w-3.5 h-3.5" />
                        <span>ตั้งค่า Google Drive</span>
                      </button>
                    )}

                    {onSaveToDrive && (
                      <button
                        type="button"
                        onClick={() => void onSaveToDrive()}
                        disabled={isSavingDrive}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        {isSavingDrive ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>กำลังบันทึกลง Google Drive...</span>
                          </>
                        ) : (
                          <>
                            <CloudUpload className="w-3.5 h-3.5" />
                            <span>
                              {driveRecords.length > 0
                                ? 'บันทึกเวอร์ชันใหม่ไปที่ Google Drive'
                                : 'บันทึกที่ Google Drive'}
                            </span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {driveError && (
                  <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                    <span>{driveError}</span>
                  </div>
                )}

                {/* Fallback Exports */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80">
                  <span className="text-xs font-medium text-slate-500 mr-1">ดาวน์โหลดสำรองลงเครื่อง:</span>
                  {onExportPptx && (
                    <button
                      type="button"
                      onClick={() => void handlePptxClick()}
                      disabled={isExportingPptx}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {isExportingPptx ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Presentation className="w-3.5 h-3.5" />
                      )}
                      <span>ดาวน์โหลด .pptx (16:9)</span>
                    </button>
                  )}
                  {onExportWord && (
                    <button
                      type="button"
                      onClick={onExportWord}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5 text-blue-700" />
                      <span>Word (.doc A4 TH Sarabun)</span>
                    </button>
                  )}
                  {onExportMarkdown && (
                    <button
                      type="button"
                      onClick={onExportMarkdown}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-600" />
                      <span>Markdown (.md)</span>
                    </button>
                  )}
                  {!hidePrintPdf && (
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-slate-600" />
                      <span>พิมพ์ / PDF</span>
                    </button>
                  )}
                </div>

                {/* Saved Google Drive Records for this Stage */}
                {driveRecords.length > 0 && (
                  <div className="pt-3 border-t border-slate-200/80 space-y-2">
                    <div className="text-xs font-semibold text-slate-700">
                      ลิงก์ไฟล์บน Google Drive ที่บันทึกไว้ ({driveRecords.length})
                    </div>
                    <ul className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg">
                      {driveRecords.map((rec) => {
                        const isConfirming = confirmDeleteId === rec.id;
                        const isDeleting = deletingId === rec.id;
                        return (
                          <li
                            key={rec.id}
                            className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 flex items-center gap-2">
                              <FileText className="w-4 h-4 text-teal-600 shrink-0" />
                              <div className="min-w-0">
                                <a
                                  href={rec.webViewLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-medium text-blue-800 hover:underline inline-flex items-center gap-1 max-w-full truncate"
                                >
                                  <span className="truncate">{rec.name}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </a>
                                <div className="text-[11px] text-slate-500 tabular-nums">
                                  {rec.folderPath} · บันทึกเมื่อ{' '}
                                  {new Date(rec.savedAt).toLocaleString('th-TH', {
                                    dateStyle: 'short',
                                    timeStyle: 'short',
                                  })}
                                </div>
                              </div>
                            </div>

                            {onDeleteDriveRecord && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                {isConfirming ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => void handleConfirmDelete(rec, true)}
                                      className="px-2.5 py-1 text-[11px] font-medium text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer disabled:opacity-50 whitespace-nowrap"
                                    >
                                      {isDeleting ? 'กำลังลบ...' : 'ลบไฟล์บน Drive + ลิงก์'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => void handleConfirmDelete(rec, false)}
                                      className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer whitespace-nowrap"
                                    >
                                      ลบเฉพาะลิงก์
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-2 py-1 text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                                    >
                                      ยกเลิก
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(rec.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] text-slate-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>ลบ</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Next Stage Action Row */}
            {nextStageLabel && onGoToNextStage && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2 text-xs text-emerald-700 font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    ขั้นตอนที่ {stageNumber} ผ่านการอนุมัติแล้ว คุณสามารถไปขั้นตอนถัดไปได้ทันที
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onGoToNextStage}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
                >
                  <span>ดำเนินการต่อ: {nextStageLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
