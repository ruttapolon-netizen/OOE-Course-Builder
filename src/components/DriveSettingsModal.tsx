import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  Loader2,
  LogOut,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import type { DriveSettings } from '../types/studio';
import {
  DEFAULT_DRIVE_FOLDER_ID,
  DEFAULT_DRIVE_FOLDER_URL,
  buildDriveFolderUrl,
  extractDriveFolderId,
  type GoogleAccountProfile,
} from '../utils/googleDriveDocs';

interface DriveSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: DriveSettings;
  onSaveSettings: (next: DriveSettings) => void;
  account: GoogleAccountProfile | null;
  hasAccessToken: boolean;
  isAuthenticating: boolean;
  authError: string | null;
  onSignIn: (forceConsent?: boolean) => Promise<void>;
  onSignOut: () => Promise<void>;
}

const GoogleGLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4 shrink-0' }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
    <path
      fill="#EA4335"
      d="M12 5.04c1.62 0 3.07.56 4.21 1.64l3.15-3.15C17.45 1.69 14.97.6 12 .6 7.31.6 3.25 3.29 1.28 7.21l3.66 2.84C5.8 7.45 8.65 5.04 12 5.04z"
    />
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.17-2 3.71-4.94 3.71-8.7z"
    />
    <path
      fill="#FBBC05"
      d="M4.94 14.95A6.96 6.96 0 0 1 4.58 12c0-1.03.18-2.02.36-2.95L1.28 6.21A11.4 11.4 0 0 0 .6 12c0 1.85.44 3.6 1.22 5.15l3.12-2.2z"
    />
    <path
      fill="#34A853"
      d="M12 23.4c3.24 0 5.95-1.08 7.93-2.91l-3.71-2.88c-1.08.72-2.45 1.16-4.22 1.16-3.35 0-6.2-2.41-7.06-5.56l-3.12 2.2C3.81 20.13 7.6 23.4 12 23.4z"
    />
  </svg>
);

export const DriveSettingsModal: React.FC<DriveSettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onSaveSettings,
  account,
  hasAccessToken,
  isAuthenticating,
  authError,
  onSignIn,
  onSignOut,
}) => {
  const [folderInput, setFolderInput] = useState(settings.rootFolderInput || DEFAULT_DRIVE_FOLDER_URL);
  const [customClientId, setCustomClientId] = useState(settings.customClientId || '');
  const [savedNotice, setSavedNotice] = useState(false);

  if (!isOpen) return null;

  const parsedFolderId = extractDriveFolderId(folderInput);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings({
      rootFolderInput: folderInput.trim(),
      rootFolderId: parsedFolderId,
      customClientId: customClientId.trim(),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleResetDefaultFolder = () => {
    setFolderInput(DEFAULT_DRIVE_FOLDER_URL);
    onSaveSettings({
      rootFolderInput: DEFAULT_DRIVE_FOLDER_URL,
      rootFolderId: DEFAULT_DRIVE_FOLDER_ID,
      customClientId: customClientId.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-settings-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 id="drive-settings-title" className="text-base font-semibold text-slate-900">
              ตั้งค่าการเชื่อมต่อ Google Drive
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ระบบจะสร้างโฟลเดอร์ย่อยตามโครงสร้าง รหัสวิชา / สัปดาห์ที่ X อัตโนมัติภายใต้ Root Folder
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {/* Google Account OAuth Section */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                บัญชี Google Workspace สำหรับบันทึกไฟล์
              </span>
              {account && hasAccessToken ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>เชื่อมต่อพร้อมใช้งาน</span>
                </span>
              ) : account ? (
                <span className="text-xs font-medium text-amber-700">
                  ต้องยืนยันสิทธิ์ Drive ใหม่ในเซสชันนี้
                </span>
              ) : (
                <span className="text-xs text-slate-500">ยังไม่ได้ลงชื่อเข้าใช้</span>
              )}
            </div>

            {account ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-3">
                <div className="flex items-center gap-3 min-w-0">
                  {account.photoURL ? (
                    <img
                      src={account.photoURL}
                      alt={account.displayName}
                      className="w-9 h-9 rounded-full border border-slate-200 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center text-sm font-semibold shrink-0">
                      {account.displayName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">
                      {account.displayName}
                    </div>
                    <div className="text-xs text-slate-500 truncate">{account.email}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!hasAccessToken && (
                    <button
                      type="button"
                      disabled={isAuthenticating}
                      onClick={() => void onSignIn(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      {isAuthenticating ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>เชื่อมต่อสิทธิ์ Drive</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void onSignOut()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 bg-slate-100 hover:bg-red-50 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>ออกจากระบบ</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  ลงชื่อเข้าใช้ด้วยบัญชี Google เพื่ออนุญาตให้บันทึกไฟล์ Google Docs และ PowerPoint (.pptx)
                  ไปยังโฟลเดอร์ปลายทางโดยตรง (สิทธิ์เข้าถึงเก็บในหน่วยความจำเท่านั้น ไม่บันทึกลงเบราว์เซอร์)
                </p>
                <button
                  type="button"
                  disabled={isAuthenticating}
                  onClick={() => void onSignIn(false)}
                  className="inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg shadow-xs whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {isAuthenticating ? (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                  ) : (
                    <GoogleGLogo />
                  )}
                  <span>Sign in with Google</span>
                </button>
              </div>
            )}

            {authError && (
              <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{authError}</span>
              </div>
            )}
          </div>

          {/* Folder Configuration Form */}
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="drive-root-folder" className="text-xs font-semibold text-slate-800">
                  Root Folder URL หรือ Folder ID ใน Google Drive
                </label>
                <button
                  type="button"
                  onClick={handleResetDefaultFolder}
                  className="inline-flex items-center gap-1 text-[11px] text-blue-800 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>ใช้โฟลเดอร์ค่าเริ่มต้น</span>
                </button>
              </div>
              <input
                id="drive-root-folder"
                type="text"
                value={folderInput}
                onChange={(e) => setFolderInput(e.target.value)}
                placeholder="วางลิงก์โฟลเดอร์ Google Drive หรือ Folder ID (เว้นว่างเพื่อเก็บที่ My Drive)"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5 text-teal-600" />
                  {parsedFolderId ? (
                    <span>
                      Folder ID ที่ตรวจพบ: <code className="text-slate-800">{parsedFolderId}</code>
                    </span>
                  ) : (
                    <span>ไม่ได้ระบุ Folder ID (ระบบจะสร้างโฟลเดอร์รายวิชาไว้ใน My Drive)</span>
                  )}
                </span>
                {parsedFolderId && (
                  <a
                    href={buildDriveFolderUrl(parsedFolderId)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-800 hover:underline"
                  >
                    <span>เปิดโฟลเดอร์</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="drive-client-id" className="text-xs font-semibold text-slate-800">
                Google OAuth Client ID (ตัวเลือกเสริมสำหรับองค์กร)
              </label>
              <input
                id="drive-client-id"
                type="text"
                value={customClientId}
                onChange={(e) => setCustomClientId(e.target.value)}
                placeholder="ระบบเชื่อมต่อผ่าน OAuth Client ที่ตั้งค่าไว้แล้วโดยอัตโนมัติ"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
              <p className="text-[11px] text-slate-500">
                คุณสามารถใช้งาน Google Drive ได้ทันทีโดยไม่จำเป็นต้องกรอก Client ID เพิ่มเติม
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200">
              {savedNotice ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>บันทึกการตั้งค่าแล้ว</span>
                </span>
              ) : (
                <span className="text-xs text-slate-500">
                  หากไม่สะดวกเชื่อมต่อ Google Drive สามารถใช้ปุ่มดาวน์โหลดสำรองในทุกขั้นตอนได้
                </span>
              )}

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  ปิด
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer"
                >
                  บันทึกการตั้งค่า
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
