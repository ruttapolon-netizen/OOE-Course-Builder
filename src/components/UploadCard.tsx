import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, FileText, Loader2, RefreshCw, RotateCcw, Trash2, Upload } from 'lucide-react';
import type { ExtractionStatus, UploadedDocMeta } from '../types/document';
import { formatFileSize } from '../utils/exportHelpers';

interface UploadCardProps {
  stepNumber: string;
  title: string;
  subtitle: string;
  acceptedExtensions: string;
  acceptMimeHint: string;
  status: ExtractionStatus;
  error: string | null;
  fileMeta: UploadedDocMeta | null;
  extractedHighlight?: string | null;
  isSelectedView: boolean;
  onFileSelected: (file: File) => void;
  onRetryExtract: () => void;
  onClear: () => void;
  onViewOriginal: () => void;
  onFocusResult: () => void;
  onReset?: () => void;
  resetLabel?: string;
  primaryAction?: React.ReactNode;
}

export const UploadCard: React.FC<UploadCardProps> = ({
  stepNumber,
  title,
  subtitle,
  acceptedExtensions,
  acceptMimeHint,
  status,
  error,
  fileMeta,
  extractedHighlight,
  isSelectedView,
  onFileSelected,
  onRetryExtract,
  onClear,
  onViewOriginal,
  onFocusResult,
  onReset,
  resetLabel = 'เริ่มใหม่',
  primaryAction,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      onFileSelected(dropped);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (picked) {
      onFileSelected(picked);
    }
    e.target.value = '';
  };

  return (
    <div
      className={`rounded-xl bg-white border transition-colors p-6 flex flex-col justify-between gap-5 ${
        isSelectedView && status === 'completed'
          ? 'border-blue-700/60 ring-1 ring-blue-700/15'
          : 'border-slate-200'
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-500 tabular-nums">{stepNumber}</div>
          <h2 className="mt-1 text-lg font-semibold text-slate-900 leading-snug">{title}</h2>
          <p className="mt-1 text-sm text-slate-600 leading-relaxed">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {status === 'completed' && (
            <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 shrink-0 whitespace-nowrap">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>ดึงข้อมูลสำเร็จ</span>
            </div>
          )}
          {status === 'extracting' && (
            <div className="flex items-center gap-1.5 text-xs font-medium text-amber-700 shrink-0 whitespace-nowrap">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>กำลังสกัดข้อมูล</span>
            </div>
          )}
          {status === 'error' && (
            <div className="flex items-center gap-1.5 text-xs font-medium text-red-700 shrink-0 whitespace-nowrap">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>เกิดข้อผิดพลาด</span>
            </div>
          )}
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              disabled={status === 'extracting'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-red-700 bg-white border border-slate-300 hover:border-red-300 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              title="ล้างข้อมูลเพื่อเริ่มต้นรายวิชาใหม่"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{resetLabel}</span>
            </button>
          )}
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={acceptedExtensions}
        onChange={handleInputChange}
        className="sr-only"
        aria-label={title}
      />

      {!fileMeta ? (
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`group rounded-lg border border-dashed px-5 py-8 text-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
            isDragging
              ? 'border-blue-700 bg-blue-50/60'
              : 'border-slate-300 bg-slate-50/70 hover:border-blue-600 hover:bg-slate-50'
          }`}
        >
          <div className="mx-auto w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600 group-hover:text-blue-700 group-hover:border-blue-200 transition-colors">
            <Upload className="w-5 h-5" />
          </div>
          <p className="mt-3 text-sm font-medium text-slate-900">
            ลากไฟล์มาวางที่นี่ หรือคลิกเพื่อเลือกไฟล์
          </p>
          <p className="mt-1 text-xs text-slate-500">{acceptMimeHint}</p>
        </div>
      ) : (
        <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-md bg-white border border-slate-200 flex items-center justify-center text-blue-700 shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 truncate" title={fileMeta.fileName}>
                  {fileMeta.fileName}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums flex items-center gap-1.5 flex-wrap">
                  <span>{formatFileSize(fileMeta.fileSize)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{fileMeta.mimeType || 'Document'}</span>
                  {extractedHighlight && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-700 font-medium">{extractedHighlight}</span>
                    </>
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClear}
              disabled={status === 'extracting'}
              className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors disabled:opacity-40 cursor-pointer shrink-0"
              title="นำไฟล์ออก"
              aria-label="นำไฟล์ออก"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          {status === 'extracting' && (
            <div className="pt-2 border-t border-slate-200/80 text-xs text-slate-600 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700 shrink-0" />
              <span>กำลังอ่านทุกหน้าและสกัดข้อมูลโครงสร้างทั้งหมดจากเอกสาร...</span>
            </div>
          )}

          {status === 'error' && error && (
            <div className="pt-2 border-t border-red-200 text-xs text-red-700 leading-relaxed">
              {error}
            </div>
          )}

          <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={onViewOriginal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>ดูต้นฉบับ</span>
              </button>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={status === 'extracting'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>เปลี่ยนไฟล์</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {status === 'error' && (
                <button
                  type="button"
                  onClick={onRetryExtract}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>สกัดข้อมูลอีกครั้ง</span>
                </button>
              )}
              {status === 'completed' && (
                <button
                  type="button"
                  onClick={onFocusResult}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelectedView
                      ? 'bg-blue-800 text-white'
                      : 'bg-white text-blue-800 border border-blue-200 hover:bg-blue-50'
                  }`}
                >
                  <span>{isSelectedView ? 'กำลังแสดงผลด้านล่าง' : 'ดูข้อมูลที่สกัดได้'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {primaryAction && <div className="pt-1">{primaryAction}</div>}
    </div>
  );
};
