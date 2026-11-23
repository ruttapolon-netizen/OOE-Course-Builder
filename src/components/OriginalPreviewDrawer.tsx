import React, { useEffect, useState } from 'react';
import { ExternalLink, FileText, X } from 'lucide-react';
import type { UploadedDocMeta } from '../types/document';
import { formatFileSize } from '../utils/exportHelpers';

interface OriginalPreviewDrawerProps {
  isOpen: boolean;
  label: string;
  fileMeta: UploadedDocMeta | null;
  rawFile: File | null;
  onClose: () => void;
}

export const OriginalPreviewDrawer: React.FC<OriginalPreviewDrawerProps> = ({
  isOpen,
  label,
  fileMeta,
  rawFile,
  onClose,
}) => {
  const [textPreview, setTextPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !rawFile) {
      setTextPreview(null);
      return;
    }
    const lower = rawFile.name.toLowerCase();
    if (
      rawFile.type.startsWith('text/') ||
      lower.endsWith('.txt') ||
      lower.endsWith('.md') ||
      lower.endsWith('.csv')
    ) {
      rawFile.text().then(setTextPreview).catch(() => setTextPreview('ไม่สามารถอ่านข้อความจากไฟล์ได้'));
    } else {
      setTextPreview(null);
    }
  }, [isOpen, rawFile]);

  if (!isOpen || !fileMeta) return null;

  const lower = fileMeta.fileName.toLowerCase();
  const isPdf = fileMeta.mimeType === 'application/pdf' || lower.endsWith('.pdf');
  const isImage = fileMeta.mimeType.startsWith('image/');
  const isDocx = lower.endsWith('.docx');

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px]">
      <div
        className="w-full max-w-3xl bg-white h-full border-l border-slate-200 flex flex-col shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-label={`ตัวอย่างเอกสารต้นฉบับ ${fileMeta.fileName}`}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500">{label}</div>
            <h3 className="text-base font-semibold text-slate-900 truncate">{fileMeta.fileName}</h3>
            <p className="text-xs text-slate-500 tabular-nums mt-0.5">
              {formatFileSize(fileMeta.fileSize)} · {fileMeta.mimeType || 'Document'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isPdf && (
              <a
                href={fileMeta.previewUrl}
                download={fileMeta.fileName}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>ดาวน์โหลดไฟล์</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
              aria-label="ปิดหน้าต่างตัวอย่าง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-100 p-4">
          {isPdf ? (
            <iframe
              src={fileMeta.previewUrl}
              title={fileMeta.fileName}
              className="w-full h-full min-h-[75vh] rounded-lg border border-slate-200 bg-white"
            />
          ) : isImage ? (
            <div className="flex items-center justify-center min-h-full">
              <img
                src={fileMeta.previewUrl}
                alt={fileMeta.fileName}
                referrerPolicy="no-referrer"
                className="max-w-full rounded-lg border border-slate-200 bg-white"
              />
            </div>
          ) : textPreview !== null ? (
            <pre className="bg-white border border-slate-200 rounded-lg p-5 text-sm text-slate-800 whitespace-pre-wrap font-mono leading-relaxed">
              {textPreview}
            </pre>
          ) : isDocx ? (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center max-w-md mx-auto mt-12">
              <FileText className="w-10 h-10 text-slate-400 mx-auto" />
              <h4 className="mt-3 text-sm font-semibold text-slate-900">ไฟล์เอกสาร Word (.docx)</h4>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                เบราว์เซอร์ไม่รองรับการแสดงตัวอย่างไฟล์ .docx โดยตรง แต่ระบบได้สกัดข้อความและตารางทั้งหมดออกมาแสดงในมุมมองข้อมูลแล้ว
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center max-w-md mx-auto mt-12">
              <FileText className="w-10 h-10 text-slate-400 mx-auto" />
              <p className="mt-3 text-sm text-slate-700">ไม่สามารถแสดงตัวอย่างไฟล์ประเภทนี้ในเบราว์เซอร์ได้</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
