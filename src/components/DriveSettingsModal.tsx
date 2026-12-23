import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FileInput,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Loader2,
  LogOut,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { DriveSettings } from '../types/studio';
import {
  DEFAULT_DRIVE_FOLDER_ID,
  DEFAULT_DRIVE_FOLDER_URL,
  GOOGLE_CLOUD_PROJECT_ID,
  GoogleDriveUploadError,
  OAUTH_TEST_USERS_CONSOLE_URL,
  buildDriveFolderUrl,
  createDriveSubfolder,
  deleteGoogleDriveFile,
  downloadDriveFileBlob,
  extractDriveFolderId,
  getCachedGoogleAccessToken,
  isTextReadableDriveFile,
  listDriveFolderFiles,
  normalizeDriveFolderInput,
  readDriveFileText,
  updateDriveFileContent,
  uploadBinaryFileToGoogleDrive,
  verifyDriveFolderAccess,
  type DriveFileEntry,
  type DriveFolderAccessInfo,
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
  onTokenExpired?: () => void;
  onImportDriveFileAsTqf?: (file: File) => void;
  onImportDriveFileAsSyllabus?: (file: File) => void;
}

interface FolderBreadcrumbItem {
  id: string;
  name: string;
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

function formatFileSize(sizeStr?: string): string {
  const bytes = Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getDriveMimeLabel(mimeType: string): string {
  if (mimeType === 'application/vnd.google-apps.folder') return 'โฟลเดอร์';
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Docs';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'Google Slides';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Sheets';
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.includes('presentationml')) return 'PPTX';
  if (mimeType.includes('wordprocessingml')) return 'DOCX';
  if (mimeType.includes('spreadsheetml')) return 'XLSX';
  if (mimeType.startsWith('text/')) return 'Text';
  if (mimeType === 'application/json') return 'JSON';
  return 'ไฟล์';
}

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
  onTokenExpired,
  onImportDriveFileAsTqf,
  onImportDriveFileAsSyllabus,
}) => {
  const [folderInput, setFolderInput] = useState(
    normalizeDriveFolderInput(settings.rootFolderInput)
  );
  const [savedNotice, setSavedNotice] = useState(false);

  // Live Folder Verification & Read/Write Explorer state
  const [folderInfo, setFolderInfo] = useState<DriveFolderAccessInfo | null>(null);
  const [checkingAccess, setCheckingAccess] = useState(false);
  const [explorerError, setExplorerError] = useState<string | null>(null);
  const [explorerSuccess, setExplorerSuccess] = useState<string | null>(null);

  const [breadcrumbs, setBreadcrumbs] = useState<FolderBreadcrumbItem[]>([]);
  const [files, setFiles] = useState<DriveFileEntry[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);

  // Write: Upload file / Create folder / Create text note
  const [uploadingFile, setUploadingFile] = useState(false);
  const [showNewFolderForm, setShowNewFolderForm] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);

  const [showNewNoteForm, setShowNewNoteForm] = useState(false);
  const [newNoteName, setNewNoteName] = useState('');
  const [newNoteContent, setNewNoteContent] = useState('');
  const [creatingNote, setCreatingNote] = useState(false);

  // Read / Edit file pane
  const [readingFile, setReadingFile] = useState<DriveFileEntry | null>(null);
  const [readingContent, setReadingContent] = useState('');
  const [loadingReadContent, setLoadingReadContent] = useState(false);
  const [savingEditedFile, setSavingEditedFile] = useState(false);
  const [downloadingFileId, setDownloadingFileId] = useState<string | null>(null);
  const [importingFileId, setImportingFileId] = useState<string | null>(null);

  // Explicit confirmation modals for mutating / destructive operations
  const [confirmOverwriteOpen, setConfirmOverwriteOpen] = useState(false);
  const [pendingDeleteFile, setPendingDeleteFile] = useState<DriveFileEntry | null>(null);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);

  const fileUploadInputRef = useRef<HTMLInputElement | null>(null);

  const parsedFolderId = extractDriveFolderId(folderInput) || DEFAULT_DRIVE_FOLDER_ID;
  const activeBrowseFolderId =
    breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1].id : parsedFolderId;

  useEffect(() => {
    setFolderInput(normalizeDriveFolderInput(settings.rootFolderInput));
  }, [settings.rootFolderInput, isOpen]);

  const handleDriveError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof GoogleDriveUploadError && err.code === 'UNAUTHENTICATED') {
        onTokenExpired?.();
      }
      setExplorerError(err instanceof Error ? err.message : fallback);
    },
    [onTokenExpired]
  );

  const loadFolderContents = useCallback(
    async (targetId: string, resetRootName?: string) => {
      const token = getCachedGoogleAccessToken();
      if (!token) {
        setExplorerError('กรุณากด "Sign in with Google" เพื่อเชื่อมต่อสิทธิ์อ่าน/เขียน Google Drive ก่อน');
        return;
      }

      setLoadingFiles(true);
      setExplorerError(null);
      try {
        const listed = await listDriveFolderFiles({
          accessToken: token,
          folderId: targetId,
        });
        setFiles(listed);
        if (resetRootName) {
          setBreadcrumbs([{ id: targetId, name: resetRootName }]);
        }
      } catch (err) {
        handleDriveError(err, 'ไม่สามารถโหลดรายการไฟล์จาก Google Drive ได้');
      } finally {
        setLoadingFiles(false);
      }
    },
    [handleDriveError]
  );

  const handleVerifyAndLoadRoot = useCallback(
    async (targetRootId: string) => {
      const token = getCachedGoogleAccessToken();
      if (!token) {
        setExplorerError('กรุณากด "Sign in with Google" เพื่อทดสอบสิทธิ์และเปิดดูไฟล์ในโฟลเดอร์');
        return;
      }

      setCheckingAccess(true);
      setExplorerError(null);
      setExplorerSuccess(null);
      setReadingFile(null);
      try {
        const info = await verifyDriveFolderAccess({
          accessToken: token,
          folderId: targetRootId,
        });
        setFolderInfo(info);
        if (!info.isFolder) {
          setExplorerError('ลิงก์ที่ระบุไม่ใช่โฟลเดอร์ Google Drive กรุณาตรวจสอบลิงก์โฟลเดอร์อีกครั้ง');
          setFiles([]);
          return;
        }
        setBreadcrumbs([{ id: info.id, name: info.name }]);
        await loadFolderContents(info.id);
      } catch (err) {
        setFolderInfo(null);
        setFiles([]);
        handleDriveError(err, 'ไม่สามารถตรวจสอบสิทธิ์โฟลเดอร์ Google Drive ได้');
      } finally {
        setCheckingAccess(false);
      }
    },
    [handleDriveError, loadFolderContents]
  );

  // Automatically verify and load target folder when modal opens with an active OAuth token
  useEffect(() => {
    if (isOpen && hasAccessToken && getCachedGoogleAccessToken()) {
      void handleVerifyAndLoadRoot(parsedFolderId);
    }
  }, [isOpen, hasAccessToken, parsedFolderId, handleVerifyAndLoadRoot]);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveId = extractDriveFolderId(folderInput) || DEFAULT_DRIVE_FOLDER_ID;
    const effectiveInput = folderInput.trim() || DEFAULT_DRIVE_FOLDER_URL;
    onSaveSettings({
      rootFolderInput: effectiveInput,
      rootFolderId: effectiveId,
      customClientId: settings.customClientId || '',
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
    if (hasAccessToken && getCachedGoogleAccessToken()) {
      void handleVerifyAndLoadRoot(effectiveId);
    }
  };

  const handleResetDefaultFolder = () => {
    setFolderInput(DEFAULT_DRIVE_FOLDER_URL);
    onSaveSettings({
      rootFolderInput: DEFAULT_DRIVE_FOLDER_URL,
      rootFolderId: DEFAULT_DRIVE_FOLDER_ID,
      customClientId: settings.customClientId || '',
    });
    if (hasAccessToken && getCachedGoogleAccessToken()) {
      void handleVerifyAndLoadRoot(DEFAULT_DRIVE_FOLDER_ID);
    }
  };

  const handleOpenSubfolder = async (entry: DriveFileEntry) => {
    setReadingFile(null);
    setExplorerSuccess(null);
    setBreadcrumbs((prev) => {
      const base = prev.length > 0 ? prev : [{ id: parsedFolderId, name: folderInfo?.name || 'Root Folder' }];
      return [...base, { id: entry.id, name: entry.name }];
    });
    await loadFolderContents(entry.id);
  };

  const handleBreadcrumbClick = async (idx: number) => {
    const target = breadcrumbs[idx];
    if (!target) return;
    setReadingFile(null);
    setExplorerSuccess(null);
    setBreadcrumbs((prev) => prev.slice(0, idx + 1));
    await loadFolderContents(target.id);
  };

  const handleUploadLocalFile = async (file: File) => {
    const token = getCachedGoogleAccessToken();
    if (!token) {
      setExplorerError('กรุณากด "Sign in with Google" ก่อนอัปโหลดไฟล์');
      return;
    }

    setUploadingFile(true);
    setExplorerError(null);
    setExplorerSuccess(null);
    try {
      const uploaded = await uploadBinaryFileToGoogleDrive({
        accessToken: token,
        fileName: file.name,
        blob: file,
        mimeType: file.type || 'application/octet-stream',
        folderId: activeBrowseFolderId,
      });
      setExplorerSuccess(`อัปโหลดไฟล์ "${uploaded.name}" เข้าโฟลเดอร์ Google Drive สำเร็จแล้ว`);
      await loadFolderContents(activeBrowseFolderId);
    } catch (err) {
      handleDriveError(err, `ไม่สามารถอัปโหลดไฟล์ "${file.name}" ได้`);
    } finally {
      setUploadingFile(false);
    }
  };

  const handleCreateSubfolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getCachedGoogleAccessToken();
    if (!token) {
      setExplorerError('กรุณากด "Sign in with Google" ก่อนสร้างโฟลเดอร์');
      return;
    }
    if (!newFolderName.trim()) return;

    setCreatingFolder(true);
    setExplorerError(null);
    setExplorerSuccess(null);
    try {
      const created = await createDriveSubfolder({
        accessToken: token,
        parentFolderId: activeBrowseFolderId,
        folderName: newFolderName.trim(),
      });
      setNewFolderName('');
      setShowNewFolderForm(false);
      setExplorerSuccess(`สร้างโฟลเดอร์ย่อย "${created.name}" บน Google Drive สำเร็จแล้ว`);
      await loadFolderContents(activeBrowseFolderId);
    } catch (err) {
      handleDriveError(err, 'ไม่สามารถสร้างโฟลเดอร์ย่อยได้');
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleCreateTextNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getCachedGoogleAccessToken();
    if (!token) {
      setExplorerError('กรุณากด "Sign in with Google" ก่อนเขียนไฟล์ลง Drive');
      return;
    }
    const cleanName = newNoteName.trim();
    if (!cleanName) return;
    const finalName = /\.[a-z0-9]{2,5}$/i.test(cleanName) ? cleanName : `${cleanName}.txt`;

    setCreatingNote(true);
    setExplorerError(null);
    setExplorerSuccess(null);
    try {
      const blob = new Blob([newNoteContent], { type: 'text/plain; charset=UTF-8' });
      const uploaded = await uploadBinaryFileToGoogleDrive({
        accessToken: token,
        fileName: finalName,
        blob,
        mimeType: 'text/plain',
        folderId: activeBrowseFolderId,
      });
      setNewNoteName('');
      setNewNoteContent('');
      setShowNewNoteForm(false);
      setExplorerSuccess(`เขียนและบันทึกไฟล์ "${uploaded.name}" ลงโฟลเดอร์ Google Drive สำเร็จแล้ว`);
      await loadFolderContents(activeBrowseFolderId);
    } catch (err) {
      handleDriveError(err, 'ไม่สามารถสร้างไฟล์ข้อความบน Google Drive ได้');
    } finally {
      setCreatingNote(false);
    }
  };

  const handleReadFile = async (entry: DriveFileEntry) => {
    const token = getCachedGoogleAccessToken();
    if (!token) {
      setExplorerError('กรุณากด "Sign in with Google" ก่อนอ่านไฟล์');
      return;
    }
    setReadingFile(entry);
    setReadingContent('');
    setLoadingReadContent(true);
    setExplorerError(null);
    setExplorerSuccess(null);
    try {
      const content = await readDriveFileText({
        accessToken: token,
        fileId: entry.id,
        mimeType: entry.mimeType,
      });
      setReadingContent(content);
    } catch (err) {
      setReadingFile(null);
      handleDriveError(err, `ไม่สามารถอ่านเนื้อหาไฟล์ "${entry.name}" ได้`);
    } finally {
      setLoadingReadContent(false);
    }
  };

  const handleConfirmSaveEditedFile = async () => {
    if (!readingFile) return;
    const token = getCachedGoogleAccessToken();
    if (!token) {
      setConfirmOverwriteOpen(false);
      setExplorerError('สิทธิ์เชื่อมต่อหมดอายุ กรุณากด "Sign in with Google" ใหม่');
      return;
    }

    setSavingEditedFile(true);
    setExplorerError(null);
    setExplorerSuccess(null);
    try {
      await updateDriveFileContent({
        accessToken: token,
        fileId: readingFile.id,
        content: readingContent,
        mimeType: readingFile.mimeType.startsWith('text/') || readingFile.mimeType === 'application/json'
          ? `${readingFile.mimeType}; charset=UTF-8`
          : 'text/plain; charset=UTF-8',
      });
      setConfirmOverwriteOpen(false);
      setExplorerSuccess(`บันทึกการแก้ไขไฟล์ "${readingFile.name}" ลง Google Drive สำเร็จแล้ว`);
      await loadFolderContents(activeBrowseFolderId);
    } catch (err) {
      setConfirmOverwriteOpen(false);
      handleDriveError(err, `ไม่สามารถบันทึกการแก้ไขไฟล์ "${readingFile.name}" ได้`);
    } finally {
      setSavingEditedFile(false);
    }
  };

  const handleDownloadFile = async (entry: DriveFileEntry) => {
    const token = getCachedGoogleAccessToken();
    if (!token) {
      setExplorerError('กรุณากด "Sign in with Google" ก่อนดาวน์โหลดไฟล์');
      return;
    }
    setDownloadingFileId(entry.id);
    setExplorerError(null);
    try {
      const { blob, downloadName } = await downloadDriveFileBlob({
        accessToken: token,
        fileId: entry.id,
        fileName: entry.name,
        mimeType: entry.mimeType,
      });
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = downloadName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(blobUrl);
      setExplorerSuccess(`ดาวน์โหลดไฟล์ "${downloadName}" เรียบร้อยแล้ว`);
    } catch (err) {
      handleDriveError(err, `ไม่สามารถดาวน์โหลดไฟล์ "${entry.name}" ได้`);
    } finally {
      setDownloadingFileId(null);
    }
  };

  const handleImportFile = async (entry: DriveFileEntry, target: 'tqf' | 'syllabus') => {
    const token = getCachedGoogleAccessToken();
    if (!token) {
      setExplorerError('กรุณากด "Sign in with Google" ก่อนนำเข้าไฟล์');
      return;
    }
    setImportingFileId(entry.id);
    setExplorerError(null);
    try {
      const { blob, downloadName, resolvedMimeType } = await downloadDriveFileBlob({
        accessToken: token,
        fileId: entry.id,
        fileName: entry.name,
        mimeType: entry.mimeType,
      });
      const importedFile = new File([blob], downloadName, { type: resolvedMimeType });
      if (target === 'tqf' && onImportDriveFileAsTqf) {
        onImportDriveFileAsTqf(importedFile);
        onClose();
      } else if (target === 'syllabus' && onImportDriveFileAsSyllabus) {
        onImportDriveFileAsSyllabus(importedFile);
        onClose();
      }
    } catch (err) {
      handleDriveError(err, `ไม่สามารถอ่านไฟล์ "${entry.name}" จาก Google Drive เพื่อนำเข้าได้`);
    } finally {
      setImportingFileId(null);
    }
  };

  const handleConfirmDeleteFile = async () => {
    if (!pendingDeleteFile) return;
    const token = getCachedGoogleAccessToken();
    if (!token) {
      setPendingDeleteFile(null);
      setExplorerError('สิทธิ์เชื่อมต่อหมดอายุ กรุณากด "Sign in with Google" ใหม่');
      return;
    }
    setDeletingFileId(pendingDeleteFile.id);
    setExplorerError(null);
    setExplorerSuccess(null);
    try {
      await deleteGoogleDriveFile({
        accessToken: token,
        fileId: pendingDeleteFile.id,
      });
      if (readingFile?.id === pendingDeleteFile.id) {
        setReadingFile(null);
      }
      setExplorerSuccess(`ลบ "${pendingDeleteFile.name}" ออกจาก Google Drive เรียบร้อยแล้ว`);
      setPendingDeleteFile(null);
      await loadFolderContents(activeBrowseFolderId);
    } catch (err) {
      setPendingDeleteFile(null);
      handleDriveError(err, `ไม่สามารถลบ "${pendingDeleteFile.name}" ได้`);
    } finally {
      setDeletingFileId(null);
    }
  };

  const canDirectlyEditReadFile =
    Boolean(readingFile) &&
    readingFile!.canEdit &&
    !readingFile!.mimeType.startsWith('application/vnd.google-apps.');

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-settings-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 id="drive-settings-title" className="text-base font-semibold text-slate-900">
              จัดการและเชื่อมต่อ Google Drive (อ่าน / เขียน / อัปโหลดไฟล์)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              โฟลเดอร์หลักปลายทาง: <code className="text-slate-700">{parsedFolderId}</code> — รองรับการอ่าน เขียน แก้ไข อัปโหลด และสร้างโฟลเดอร์รายวิชาพร้อมโฟลเดอร์ย่อย 01–08 ตามขั้นตอนอัตโนมัติ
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

        {/* Scrollable Content */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          {/* 1. Google Account OAuth Section */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <span className="text-xs font-semibold text-slate-800 block">
                  บัญชี Google Workspace มหาวิทยาลัยศรีปทุม (Sripatum University · @spu.ac.th)
                </span>
                <span className="text-[11px] text-blue-800 font-medium block">
                  บังคับเข้าสู่ระบบด้วยอีเมล @spu.ac.th เท่านั้น เพื่ออ่าน เขียน และบันทึกไฟล์เข้าโฟลเดอร์ปลายทาง
                </span>
              </div>
              {account && hasAccessToken ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>เชื่อมต่อ @spu.ac.th พร้อมใช้งาน</span>
                </span>
              ) : account ? (
                <span className="text-xs font-medium text-amber-700">
                  ต้องยืนยันสิทธิ์ Drive ใหม่ในเซสชันนี้
                </span>
              ) : (
                <span className="text-xs text-slate-500">ยังไม่ได้ลงชื่อเข้าใช้ (@spu.ac.th)</span>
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
                  <button
                    type="button"
                    disabled={isAuthenticating}
                    onClick={() => void onSignIn(hasAccessToken)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    {isAuthenticating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>{hasAccessToken ? 'ขอสิทธิ์ใหม่' : 'เชื่อมต่อสิทธิ์ Drive'}</span>
                  </button>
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
                  กรุณาลงชื่อเข้าใช้ด้วยอีเมลมหาวิทยาลัยศรีปทุม (<strong>@spu.ac.th</strong>) ที่มีสิทธิ์ Editor ในโฟลเดอร์{' '}
                  <a
                    href={DEFAULT_DRIVE_FOLDER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-800 font-semibold hover:underline"
                  >
                    {DEFAULT_DRIVE_FOLDER_ID}
                  </a>{' '}
                  เพื่ออ่าน เขียน แก้ไข และอัปโหลดไฟล์โดยตรง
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
                  <span>Sign in with Google (@spu.ac.th)</span>
                </button>
              </div>
            )}

            {authError && (
              <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{authError}</span>
              </div>
            )}

            {(!account || !hasAccessToken) && (
              <details className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2">
                <summary className="font-semibold text-slate-700 cursor-pointer select-none">
                  กรณีเข้าสู่ระบบด้วย @spu.ac.th แล้วขึ้น &quot;Error 403: access_denied&quot;
                </summary>
                <div className="mt-2 space-y-1.5 leading-relaxed">
                  <p>
                    หากแอปยังอยู่ในสถานะ <strong>Testing</strong> ระบบจะอนุญาตเฉพาะอีเมล <strong>@spu.ac.th</strong> ที่อยู่ในรายชื่อ <strong>Test users</strong> เท่านั้น กรุณาตั้งค่าครั้งเดียวใน Google Cloud Console:
                  </p>
                  <ol className="list-decimal pl-4 space-y-1">
                    <li>
                      เปิดหน้า{' '}
                      <a
                        href={OAUTH_TEST_USERS_CONSOLE_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-800 font-semibold hover:underline inline-flex items-center gap-0.5"
                      >
                        <span>Google Cloud Console ({GOOGLE_CLOUD_PROJECT_ID})</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>{' '}
                      → หัวข้อ <strong>Test users</strong> → กด <strong>+ Add users</strong> → ใส่อีเมลอาจารย์/ผู้ใช้งาน <code>@spu.ac.th</code> (เช่น <code>ruttapol.on@spu.ac.th</code>) แล้วกด <strong>Save</strong>
                    </li>
                    <li>
                      หากต้องการให้บุคลากร <code>@spu.ac.th</code> ทุกคนใช้งานได้โดยไม่ต้องเพิ่มทีละคน ให้เปลี่ยนสถานะในหน้า Audience เป็น <strong>Publish App (In production)</strong>
                    </li>
                  </ol>
                </div>
              </details>
            )}
          </div>

          {/* 2. Target Folder Configuration */}
          <form onSubmit={handleSave} className="border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="drive-root-folder" className="text-xs font-semibold text-slate-800">
                ลิงก์โฟลเดอร์หลักปลายทาง (Root Folder URL หรือ Folder ID)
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

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="drive-root-folder"
                type="text"
                value={folderInput}
                onChange={(e) => setFolderInput(e.target.value)}
                placeholder={DEFAULT_DRIVE_FOLDER_URL}
                className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer shrink-0"
              >
                บันทึกโฟลเดอร์
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5 text-teal-600" />
                  <span>
                    Folder ID: <code className="text-slate-900 font-semibold">{parsedFolderId}</code>
                  </span>
                </span>
                <a
                  href={buildDriveFolderUrl(parsedFolderId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-800 hover:underline font-medium"
                >
                  <span>เปิดใน Google Drive</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                {savedNotice && (
                  <span className="inline-flex items-center gap-1 text-teal-700 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>บันทึกแล้ว</span>
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={checkingAccess || !hasAccessToken}
                onClick={() => void handleVerifyAndLoadRoot(parsedFolderId)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold text-xs cursor-pointer disabled:opacity-50"
              >
                {checkingAccess ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                <span>ทดสอบสิทธิ์อ่าน/เขียน</span>
              </button>
            </div>

            {folderInfo && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-slate-100 text-xs">
                <span className="font-semibold text-slate-800">
                  โฟลเดอร์: {folderInfo.name}
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    folderInfo.canRead ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{folderInfo.canRead ? 'อ่านข้อมูลได้ (Read)' : 'ไม่มีสิทธิ์อ่าน'}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    folderInfo.canWrite ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {folderInfo.canWrite
                      ? 'เขียนและอัปโหลดได้ (Write)'
                      : 'ไม่มีสิทธิ์เขียน (กรุณาขอสิทธิ์ Editor ในโฟลเดอร์นี้)'}
                  </span>
                </span>
              </div>
            )}
          </form>

          {/* 3. Live Read / Write Folder Explorer */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 text-xs font-semibold text-slate-800 min-w-0">
                <FolderOpen className="w-4 h-4 text-blue-700 shrink-0 mr-1" />
                {breadcrumbs.length > 0 ? (
                  breadcrumbs.map((crumb, idx) => (
                    <React.Fragment key={crumb.id}>
                      {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                      <button
                        type="button"
                        onClick={() => void handleBreadcrumbClick(idx)}
                        className={`hover:underline truncate max-w-[180px] cursor-pointer ${
                          idx === breadcrumbs.length - 1 ? 'text-blue-900 font-bold' : 'text-slate-600'
                        }`}
                      >
                        {crumb.name}
                      </button>
                    </React.Fragment>
                  ))
                ) : (
                  <span>สำรวจและอ่าน/เขียนไฟล์ในโฟลเดอร์ Google Drive</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={fileUploadInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const picked = e.target.files?.[0];
                    e.target.value = '';
                    if (picked) void handleUploadLocalFile(picked);
                  }}
                />
                <button
                  type="button"
                  disabled={!hasAccessToken || uploadingFile}
                  onClick={() => fileUploadInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {uploadingFile ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>อัปโหลดไฟล์</span>
                </button>

                <button
                  type="button"
                  disabled={!hasAccessToken}
                  onClick={() => {
                    setShowNewFolderForm((v) => !v);
                    setShowNewNoteForm(false);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>สร้างโฟลเดอร์</span>
                </button>

                <button
                  type="button"
                  disabled={!hasAccessToken}
                  onClick={() => {
                    setShowNewNoteForm((v) => !v);
                    setShowNewFolderForm(false);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>เขียนไฟล์ใหม่</span>
                </button>

                <button
                  type="button"
                  disabled={!hasAccessToken || loadingFiles}
                  onClick={() => void loadFolderContents(activeBrowseFolderId)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  title="รีเฟรชรายการไฟล์"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Inline Create Subfolder Form */}
            {showNewFolderForm && (
              <form
                onSubmit={handleCreateSubfolderSubmit}
                className="px-4 py-3 bg-blue-50/60 border-b border-blue-200 flex flex-wrap items-center gap-2"
              >
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="ชื่อโฟลเดอร์ย่อยใหม่ เช่น LSM13267 หรือ สัปดาห์ที่ 1"
                  className="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                />
                <button
                  type="submit"
                  disabled={creatingFolder || !newFolderName.trim()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {creatingFolder ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderPlus className="w-3.5 h-3.5" />}
                  <span>สร้างโฟลเดอร์</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewFolderForm(false)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-600 cursor-pointer"
                >
                  ยกเลิก
                </button>
              </form>
            )}

            {/* Inline Write New Text File Form */}
            {showNewNoteForm && (
              <form
                onSubmit={handleCreateTextNoteSubmit}
                className="px-4 py-3 bg-blue-50/60 border-b border-blue-200 space-y-2"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={newNoteName}
                    onChange={(e) => setNewNoteName(e.target.value)}
                    placeholder="ชื่อไฟล์ใหม่ เช่น course_note.txt หรือ summary.md"
                    className="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={creatingNote || !newNoteName.trim()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {creatingNote ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>บันทึกลง Drive</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewNoteForm(false)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-600 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={newNoteContent}
                  onChange={(e) => setNewNoteContent(e.target.value)}
                  placeholder="พิมพ์เนื้อหาที่ต้องการเขียนลงไฟล์ในโฟลเดอร์ Google Drive..."
                  className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-900 font-mono"
                />
              </form>
            )}

            {/* Status Alerts */}
            {explorerError && (
              <div className="mx-4 mt-3 flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{explorerError}</span>
              </div>
            )}

            {explorerSuccess && (
              <div className="mx-4 mt-3 flex items-start gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                <span>{explorerSuccess}</span>
              </div>
            )}

            {/* Inline File Reader / Editor Pane */}
            {readingFile && (
              <div className="m-4 border border-blue-200 rounded-xl bg-blue-50/40 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-blue-100/70 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 text-xs font-bold text-blue-950">
                    <FileText className="w-4 h-4 text-blue-700 shrink-0" />
                    <span className="truncate">อ่านไฟล์: {readingFile.name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {canDirectlyEditReadFile && (
                      <button
                        type="button"
                        disabled={savingEditedFile || loadingReadContent}
                        onClick={() => setConfirmOverwriteOpen(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>บันทึกทับลง Drive</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setReadingFile(null)}
                      className="p-1 text-slate-600 hover:text-slate-900 rounded cursor-pointer"
                      aria-label="ปิดหน้าต่างอ่านไฟล์"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="p-3">
                  {loadingReadContent ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-600">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                      <span>กำลังอ่านเนื้อหาไฟล์จาก Google Drive...</span>
                    </div>
                  ) : (
                    <>
                      <textarea
                        rows={8}
                        value={readingContent}
                        readOnly={!canDirectlyEditReadFile}
                        onChange={(e) => setReadingContent(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white p-3 text-xs text-slate-900 font-mono leading-relaxed"
                      />
                      {!canDirectlyEditReadFile && (
                        <p className="text-[11px] text-slate-500 mt-1.5">
                          โหมดอ่านอย่างเดียว (สำหรับไฟล์ Google Docs / Slides / Sheets สามารถกด &quot;เปิดใน Drive&quot; เพื่อแก้ไขเอกสารต้นฉบับได้ทันที)
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Files & Subfolders Table */}
            <div className="p-4">
              {!hasAccessToken ? (
                <div className="text-center py-8 space-y-2">
                  <p className="text-xs text-slate-600">
                    ลงชื่อเข้าใช้ด้วยบัญชี Google ด้านบนเพื่อเปิดดู อ่าน เขียน และอัปโหลดไฟล์ในโฟลเดอร์ปลายทาง
                  </p>
                </div>
              ) : loadingFiles ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-600">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                  <span>กำลังโหลดรายการไฟล์จาก Google Drive...</span>
                </div>
              ) : files.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">
                  ยังไม่มีไฟล์หรือโฟลเดอร์ย่อยภายในโฟลเดอร์นี้ — กด &quot;อัปโหลดไฟล์&quot; หรือ &quot;เขียนไฟล์ใหม่&quot; เพื่อเริ่มต้นใช้งานได้ทันที
                </div>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden max-h-72 overflow-y-auto">
                  {files.map((item) => {
                    const readable = !item.isFolder && isTextReadableDriveFile(item.mimeType, item.name);
                    const isTqfImportable =
                      !item.isFolder &&
                      (item.mimeType === 'application/pdf' ||
                        item.mimeType.includes('wordprocessingml') ||
                        item.mimeType === 'application/vnd.google-apps.document' ||
                        /\.(pdf|docx)$/i.test(item.name));
                    const isSyllabusImportable =
                      !item.isFolder &&
                      (isTqfImportable ||
                        item.mimeType.includes('spreadsheetml') ||
                        item.mimeType === 'application/vnd.google-apps.spreadsheet' ||
                        /\.(xlsx|xls|csv)$/i.test(item.name));

                    return (
                      <div
                        key={item.id}
                        className="px-3.5 py-2.5 bg-white hover:bg-slate-50/80 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          {item.isFolder ? (
                            <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                          )}
                          <div className="min-w-0">
                            {item.isFolder ? (
                              <button
                                type="button"
                                onClick={() => void handleOpenSubfolder(item)}
                                className="font-semibold text-blue-900 hover:underline truncate block text-left cursor-pointer"
                              >
                                {item.name}
                              </button>
                            ) : (
                              <div className="font-semibold text-slate-900 truncate">
                                {item.name}
                              </div>
                            )}
                            <div className="text-[11px] text-slate-500">
                              {getDriveMimeLabel(item.mimeType)}
                              {item.size ? ` · ${formatFileSize(item.size)}` : ''}
                              {item.modifiedTime
                                ? ` · แก้ไขเมื่อ ${new Date(item.modifiedTime).toLocaleString('th-TH')}`
                                : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {item.isFolder ? (
                            <button
                              type="button"
                              onClick={() => void handleOpenSubfolder(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-medium cursor-pointer"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              <span>เปิดโฟลเดอร์</span>
                            </button>
                          ) : (
                            <>
                              {readable && (
                                <button
                                  type="button"
                                  onClick={() => void handleReadFile(item)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 font-medium cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>อ่าน</span>
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={downloadingFileId === item.id}
                                onClick={() => void handleDownloadFile(item)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-medium cursor-pointer disabled:opacity-50"
                              >
                                {downloadingFileId === item.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                                <span>โหลด</span>
                              </button>

                              {isTqfImportable && onImportDriveFileAsTqf && (
                                <button
                                  type="button"
                                  disabled={importingFileId === item.id}
                                  onClick={() => void handleImportFile(item, 'tqf')}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 font-medium cursor-pointer disabled:opacity-50"
                                  title="อ่านไฟล์นี้จาก Google Drive เข้าสู่ขั้นตอนที่ 1 (มคอ.3)"
                                >
                                  {importingFileId === item.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <FileInput className="w-3.5 h-3.5" />
                                  )}
                                  <span>ใช้เป็น มคอ.3</span>
                                </button>
                              )}

                              {isSyllabusImportable && onImportDriveFileAsSyllabus && !isTqfImportable && (
                                <button
                                  type="button"
                                  disabled={importingFileId === item.id}
                                  onClick={() => void handleImportFile(item, 'syllabus')}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 font-medium cursor-pointer disabled:opacity-50"
                                  title="อ่านไฟล์นี้จาก Google Drive เข้าสู่ขั้นตอนที่ 2 (Course Schedule)"
                                >
                                  <FileInput className="w-3.5 h-3.5" />
                                  <span>ใช้เป็น Syllabus</span>
                                </button>
                              )}
                            </>
                          )}

                          {item.webViewLink && (
                            <a
                              href={item.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-medium"
                              title="เปิดใน Google Drive"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}

                          {item.canDelete && (
                            <button
                              type="button"
                              onClick={() => setPendingDeleteFile(item)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-red-200 bg-white hover:bg-red-50 text-red-700 font-medium cursor-pointer"
                              title="ลบออกจาก Google Drive"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-500">
            สิทธิ์การเข้าถึง (OAuth Token) เก็บเฉพาะในหน่วยความจำของเซสชันนี้ ไม่บันทึกลงเบราว์เซอร์
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>

      {/* Explicit Confirmation Modal: Overwrite File on Google Drive */}
      {confirmOverwriteOpen && readingFile && (
        <div className="fixed inset-0 z-[60] bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">
                ยืนยันการบันทึกทับไฟล์บน Google Drive?
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                คุณกำลังจะแก้ไขและเขียนทับเนื้อหาของไฟล์{' '}
                <strong className="text-slate-900">&quot;{readingFile.name}&quot;</strong> บน Google Drive
                ต้องการดำเนินการต่อหรือไม่?
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={savingEditedFile}
                onClick={() => setConfirmOverwriteOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={savingEditedFile}
                onClick={() => void handleConfirmSaveEditedFile()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingEditedFile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>ยืนยันบันทึกทับ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal: Delete File from Google Drive */}
      {pendingDeleteFile && (
        <div className="fixed inset-0 z-[60] bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">
                ยืนยันการลบไฟล์บน Google Drive?
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                คุณต้องการลบ{pendingDeleteFile.isFolder ? 'โฟลเดอร์' : 'ไฟล์'}{' '}
                <strong className="text-slate-900">&quot;{pendingDeleteFile.name}&quot;</strong>{' '}
                ออกจาก Google Drive หรือไม่? การกระทำนี้อาจไม่สามารถย้อนกลับได้
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(deletingFileId)}
                onClick={() => setPendingDeleteFile(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={Boolean(deletingFileId)}
                onClick={() => void handleConfirmDeleteFile()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {deletingFileId && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>ยืนยันลบออกจาก Drive</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
