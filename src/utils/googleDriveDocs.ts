import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const DEFAULT_DRIVE_FOLDER_ID = '1n0mmreWwsAqHM-boBJQPOe279yyceRZu';
export const DEFAULT_DRIVE_FOLDER_URL =
  'https://drive.google.com/drive/folders/1n0mmreWwsAqHM-boBJQPOe279yyceRZu?usp=sharing';

export const GOOGLE_CLOUD_PROJECT_ID = firebaseConfig.projectId;
export const OAUTH_TEST_USERS_CONSOLE_URL = `https://console.cloud.google.com/auth/audience?project=${encodeURIComponent(firebaseConfig.projectId)}`;

const LEGACY_DEFAULT_DRIVE_FOLDER_IDS = new Set(['12qBkfvrAxIeVlocGqlQC88TEgvMkim4N']);

export function normalizeDriveFolderId(rawId?: string | null): string {
  const cleaned = rawId?.trim() || '';
  if (!cleaned || LEGACY_DEFAULT_DRIVE_FOLDER_IDS.has(cleaned)) {
    return DEFAULT_DRIVE_FOLDER_ID;
  }
  return cleaned;
}

export function normalizeDriveFolderInput(rawInput?: string | null): string {
  const cleaned = rawInput?.trim() || '';
  if (!cleaned) return DEFAULT_DRIVE_FOLDER_URL;
  const extracted = extractDriveFolderId(cleaned);
  if (extracted && LEGACY_DEFAULT_DRIVE_FOLDER_IDS.has(extracted)) {
    return DEFAULT_DRIVE_FOLDER_URL;
  }
  return cleaned;
}

export const GOOGLE_DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive'] as const;

export interface GoogleAccountProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
}

export interface UploadedGoogleDocResult {
  id: string;
  name: string;
  webViewLink: string;
  folderId: string | null;
  uploadedAt: string;
}

export interface DriveFolderAccessInfo {
  id: string;
  name: string;
  webViewLink: string;
  isFolder: boolean;
  canRead: boolean;
  canWrite: boolean;
  canEdit: boolean;
}

export interface DriveFileEntry {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  isFolder: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

export class GoogleDriveUploadError extends Error {
  code: 'UNAUTHENTICATED' | 'FORBIDDEN' | 'FOLDER_NOT_FOUND' | 'UPLOAD_FAILED';
  status?: number;

  constructor(
    message: string,
    code: 'UNAUTHENTICATED' | 'FORBIDDEN' | 'FOLDER_NOT_FOUND' | 'UPLOAD_FAILED',
    status?: number
  ) {
    super(message);
    this.name = 'GoogleDriveUploadError';
    this.code = code;
    this.status = status;
  }
}

// Strict in-memory OAuth access token cache (never persisted to localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let isSigningIn = false;
let firebaseAppInstance: FirebaseApp | null = null;
let firebaseAuthInstance: Auth | null = null;

function getFirebaseAuth(): Auth {
  if (!firebaseAppInstance) {
    firebaseAppInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  if (!firebaseAuthInstance) {
    firebaseAuthInstance = getAuth(firebaseAppInstance);
  }
  return firebaseAuthInstance;
}

function toAccountProfile(user: User | null): GoogleAccountProfile | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || user.email || 'ผู้ใช้งาน Google',
    photoURL: user.photoURL || null,
  };
}

async function extractDriveApiErrorMessage(response: Response): Promise<string> {
  try {
    const errJson = (await response.json()) as { error?: { message?: string } };
    return errJson?.error?.message || '';
  } catch {
    return await response.text().catch(() => '');
  }
}

function throwMappedDriveError(
  status: number,
  apiErrorMessage: string,
  contextLabel: string,
  folderId?: string | null
): never {
  if (status === 401) {
    cachedAccessToken = null;
    throw new GoogleDriveUploadError(
      'สิทธิ์การเชื่อมต่อ Google Drive หมดอายุแล้ว กรุณากด "Sign in with Google" เพื่อเชื่อมต่อใหม่แล้วลองอีกครั้ง',
      'UNAUTHENTICATED',
      401
    );
  }
  if (status === 404) {
    throw new GoogleDriveUploadError(
      `ไม่พบโฟลเดอร์หรือไฟล์ปลายทางใน Google Drive (ID: ${folderId || '-'}) หรือบัญชี Google นี้ยังไม่ได้รับสิทธิ์เข้าถึงโฟลเดอร์ดังกล่าว`,
      'FOLDER_NOT_FOUND',
      404
    );
  }
  if (status === 403) {
    throw new GoogleDriveUploadError(
      `บัญชี Google นี้ไม่มีสิทธิ์อ่านหรือเขียนในโฟลเดอร์ Google Drive ปลายทาง กรุณาตรวจสอบสิทธิ์ Editor ของโฟลเดอร์ (${apiErrorMessage || '403 Forbidden'})`,
      'FORBIDDEN',
      403
    );
  }
  throw new GoogleDriveUploadError(
    `${contextLabel} (${status}): ${apiErrorMessage || 'เกิดข้อผิดพลาดไม่ทราบสาเหตุ'}`,
    'UPLOAD_FAILED',
    status
  );
}

/**
 * Subscribe to Firebase Auth state. Automatically clears the in-memory OAuth access token on sign-out.
 */
export function subscribeGoogleWorkspaceAuth(
  onChange: (profile: GoogleAccountProfile | null, hasAccessToken: boolean) => void
): () => void {
  const auth = getFirebaseAuth();
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedAccessToken = null;
      onChange(null, false);
      return;
    }
    onChange(toAccountProfile(user), Boolean(cachedAccessToken));
  });
}

export function getCachedGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedGoogleAccessToken(): void {
  cachedAccessToken = null;
}

/**
 * Opens the Google OAuth popup requesting Google Drive scope and caches the access token in memory.
 */
export async function signInWithGoogleDrive(forceConsent = false): Promise<{
  profile: GoogleAccountProfile;
  accessToken: string;
}> {
  if (isSigningIn) {
    throw new Error('กำลังเปิดหน้าต่างลงชื่อเข้าใช้ Google อยู่ กรุณารอสักครู่');
  }
  isSigningIn = true;
  try {
    const auth = getFirebaseAuth();
    const provider = new GoogleAuthProvider();
    for (const scope of GOOGLE_DRIVE_SCOPES) {
      provider.addScope(scope);
    }
    provider.setCustomParameters({
      prompt: forceConsent ? 'consent select_account' : 'select_account',
    });

    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken;

    if (!accessToken) {
      throw new Error(
        'ไม่สามารถรับสิทธิ์เข้าถึง Google Drive (Access Token) ได้ กรุณาลองลงชื่อเข้าใช้และอนุญาตสิทธิ์ Google Drive อีกครั้ง'
      );
    }

    cachedAccessToken = accessToken;
    const profile = toAccountProfile(result.user);
    if (!profile) {
      throw new Error('ไม่พบข้อมูลบัญชี Google หลังลงชื่อเข้าใช้');
    }
    return { profile, accessToken };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (rawMsg.toLowerCase().includes('access_denied') || code === 'auth/operation-not-allowed') {
      throw new Error(
        `บัญชีอีเมลนี้ยังไม่ได้รับอนุญาตในรายชื่อ Test users ของโปรเจกต์ ${firebaseConfig.projectId} (Error 403: access_denied) — กรุณาเพิ่มอีเมลใน Google Cloud Console > Google Auth Platform > Audience > Test users หรือใช้บัญชีผู้สร้างโปรเจกต์ที่ได้รับอนุญาตแล้ว`
      );
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('ยกเลิกการลงชื่อเข้าใช้ Google (หน้าต่างถูกปิดก่อนเสร็จสิ้น — หากขึ้น Error 403: access_denied กรุณาเพิ่มอีเมลใน Test users ของ Google Cloud Console ก่อน)');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป กรุณาอนุญาตป๊อปอัปแล้วลองคลิก Sign in with Google อีกครั้ง');
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        'โดเมนปัจจุบันยังไม่ได้รับอนุญาตใน Firebase Auth (Authorized domains) กรุณาเพิ่มโดเมนของแอปใน Firebase Console > Authentication > Settings > Authorized domains'
      );
    }
    throw err instanceof Error ? err : new Error('ไม่สามารถลงชื่อเข้าใช้ Google ได้');
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  const auth = getFirebaseAuth();
  await signOut(auth);
}

/**
 * Extracts a Google Drive Folder ID from a shared folder URL or raw folder ID string.
 */
export function extractDriveFolderId(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  // Matches https://drive.google.com/drive/folders/<ID> or /drive/u/0/folders/<ID>
  const foldersMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (foldersMatch?.[1]) {
    return foldersMatch[1];
  }

  // Matches ?id=<ID> or &id=<ID>
  const queryIdMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryIdMatch?.[1]) {
    return queryIdMatch[1];
  }

  // Raw folder ID
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) {
    return trimmed;
  }

  return '';
}

export function buildDriveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
}

/**
 * Checks whether the signed-in Google account can read and write inside a target Google Drive folder.
 */
export async function verifyDriveFolderAccess(params: {
  accessToken: string;
  folderId?: string | null;
}): Promise<DriveFolderAccessInfo> {
  const { accessToken } = params;
  const targetFolderId = params.folderId?.trim() || DEFAULT_DRIVE_FOLDER_ID;

  const url =
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(targetFolderId)}` +
    '?supportsAllDrives=true&fields=id,name,mimeType,webViewLink,capabilities(canListChildren,canAddChildren,canEdit)';

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const apiErr = await extractDriveApiErrorMessage(res);
    throwMappedDriveError(res.status, apiErr, 'ไม่สามารถตรวจสอบสิทธิ์โฟลเดอร์ Google Drive ได้', targetFolderId);
  }

  const data = (await res.json()) as {
    id: string;
    name?: string;
    mimeType?: string;
    webViewLink?: string;
    capabilities?: {
      canListChildren?: boolean;
      canAddChildren?: boolean;
      canEdit?: boolean;
    };
  };

  const isFolder = data.mimeType === 'application/vnd.google-apps.folder';
  return {
    id: data.id,
    name: data.name || targetFolderId,
    webViewLink: data.webViewLink || buildDriveFolderUrl(data.id),
    isFolder,
    canRead: data.capabilities?.canListChildren ?? true,
    canWrite: data.capabilities?.canAddChildren ?? data.capabilities?.canEdit ?? false,
    canEdit: data.capabilities?.canEdit ?? false,
  };
}

/**
 * Lists subfolders and files inside a Google Drive folder (supports shared folders & Shared Drives).
 */
export async function listDriveFolderFiles(params: {
  accessToken: string;
  folderId?: string | null;
}): Promise<DriveFileEntry[]> {
  const { accessToken } = params;
  const targetFolderId = params.folderId?.trim() || DEFAULT_DRIVE_FOLDER_ID;

  const query = `'${targetFolderId}' in parents and trashed = false`;
  const url =
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}` +
    '&corpora=allDrives&supportsAllDrives=true&includeItemsFromAllDrives=true' +
    '&orderBy=folder,modifiedTime%20desc&pageSize=100' +
    '&fields=files(id,name,mimeType,size,modifiedTime,webViewLink,capabilities(canEdit,canDelete,canTrash))';

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const apiErr = await extractDriveApiErrorMessage(res);
    throwMappedDriveError(res.status, apiErr, 'ไม่สามารถอ่านรายการไฟล์ในโฟลเดอร์ Google Drive ได้', targetFolderId);
  }

  const payload = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType: string;
      size?: string;
      modifiedTime?: string;
      webViewLink?: string;
      capabilities?: {
        canEdit?: boolean;
        canDelete?: boolean;
        canTrash?: boolean;
      };
    }>;
  };

  return (payload.files || []).map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    size: f.size,
    modifiedTime: f.modifiedTime,
    webViewLink:
      f.webViewLink ||
      (f.mimeType === 'application/vnd.google-apps.folder'
        ? buildDriveFolderUrl(f.id)
        : `https://drive.google.com/file/d/${f.id}/view`),
    isFolder: f.mimeType === 'application/vnd.google-apps.folder',
    canEdit: f.capabilities?.canEdit ?? false,
    canDelete: Boolean(f.capabilities?.canDelete || f.capabilities?.canTrash),
  }));
}

export function isTextReadableDriveFile(mimeType: string, fileName: string): boolean {
  const lower = fileName.toLowerCase();
  if (
    mimeType === 'application/vnd.google-apps.document' ||
    mimeType === 'application/vnd.google-apps.presentation' ||
    mimeType === 'application/vnd.google-apps.spreadsheet' ||
    mimeType.startsWith('text/') ||
    mimeType === 'application/json' ||
    mimeType === 'application/xml'
  ) {
    return true;
  }
  return /\.(txt|md|json|csv|html|htm|xml|ts|js|css)$/i.test(lower);
}

/**
 * Reads the textual content of a Google Drive file (supports native Google Docs/Slides/Sheets via export,
 * and plain text/JSON/HTML/Markdown files via alt=media).
 */
export async function readDriveFileText(params: {
  accessToken: string;
  fileId: string;
  mimeType: string;
}): Promise<string> {
  const { accessToken, fileId, mimeType } = params;
  let url = '';
  if (
    mimeType === 'application/vnd.google-apps.document' ||
    mimeType === 'application/vnd.google-apps.presentation'
  ) {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=text/plain&supportsAllDrives=true`;
  } else if (mimeType === 'application/vnd.google-apps.spreadsheet') {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=text/csv&supportsAllDrives=true`;
  } else {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  }

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const apiErr = await extractDriveApiErrorMessage(res);
    throwMappedDriveError(res.status, apiErr, 'ไม่สามารถอ่านเนื้อหาไฟล์จาก Google Drive ได้', fileId);
  }

  return await res.text();
}

/**
 * Downloads a file from Google Drive as a Blob (exports native Google Docs/Slides/Sheets to Office formats).
 */
export async function downloadDriveFileBlob(params: {
  accessToken: string;
  fileId: string;
  fileName: string;
  mimeType: string;
}): Promise<{ blob: Blob; downloadName: string; resolvedMimeType: string }> {
  const { accessToken, fileId, fileName, mimeType } = params;
  let url = '';
  let downloadName = fileName;
  let resolvedMimeType = mimeType;

  if (mimeType === 'application/vnd.google-apps.document') {
    resolvedMimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(resolvedMimeType)}&supportsAllDrives=true`;
    if (!downloadName.toLowerCase().endsWith('.docx')) downloadName = `${downloadName}.docx`;
  } else if (mimeType === 'application/vnd.google-apps.presentation') {
    resolvedMimeType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(resolvedMimeType)}&supportsAllDrives=true`;
    if (!downloadName.toLowerCase().endsWith('.pptx')) downloadName = `${downloadName}.pptx`;
  } else if (mimeType === 'application/vnd.google-apps.spreadsheet') {
    resolvedMimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(resolvedMimeType)}&supportsAllDrives=true`;
    if (!downloadName.toLowerCase().endsWith('.xlsx')) downloadName = `${downloadName}.xlsx`;
  } else {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  }

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const apiErr = await extractDriveApiErrorMessage(res);
    throwMappedDriveError(res.status, apiErr, `ไม่สามารถดาวน์โหลดไฟล์ "${fileName}" จาก Google Drive ได้`, fileId);
  }

  const blob = await res.blob();
  return { blob, downloadName, resolvedMimeType };
}

/**
 * Updates the content of an existing file on Google Drive (call only after explicit user confirmation).
 */
export async function updateDriveFileContent(params: {
  accessToken: string;
  fileId: string;
  content: string;
  mimeType?: string;
}): Promise<{ id: string; name: string; modifiedTime?: string }> {
  const { accessToken, fileId, content, mimeType = 'text/plain; charset=UTF-8' } = params;
  const url =
    `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}` +
    '?uploadType=media&supportsAllDrives=true&fields=id,name,modifiedTime';

  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': mimeType,
    },
    body: content,
  });

  if (!res.ok) {
    const apiErr = await extractDriveApiErrorMessage(res);
    throwMappedDriveError(res.status, apiErr, 'ไม่สามารถบันทึกการแก้ไขไฟล์บน Google Drive ได้', fileId);
  }

  return (await res.json()) as { id: string; name: string; modifiedTime?: string };
}

/**
 * Creates a new subfolder inside the target Google Drive folder.
 */
export async function createDriveSubfolder(params: {
  accessToken: string;
  parentFolderId?: string | null;
  folderName: string;
}): Promise<{ id: string; name: string; webViewLink: string }> {
  const { accessToken, folderName } = params;
  const parentId = params.parentFolderId?.trim() || DEFAULT_DRIVE_FOLDER_ID;
  const cleanName = folderName.trim();
  if (!cleanName) {
    throw new GoogleDriveUploadError('กรุณาระบุชื่อโฟลเดอร์ย่อย', 'UPLOAD_FAILED');
  }

  const res = await fetch(
    'https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: cleanName,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [parentId],
      }),
    }
  );

  if (!res.ok) {
    const apiErr = await extractDriveApiErrorMessage(res);
    throwMappedDriveError(res.status, apiErr, `ไม่สามารถสร้างโฟลเดอร์ "${cleanName}" บน Google Drive ได้`, parentId);
  }

  const created = (await res.json()) as { id: string; name?: string; webViewLink?: string };
  return {
    id: created.id,
    name: created.name || cleanName,
    webViewLink: created.webViewLink || buildDriveFolderUrl(created.id),
  };
}

/**
 * Uploads A4 formatted HTML (including embedded base64 PNG illustrations) directly to Google Drive
 * as a native Google Docs file (`application/vnd.google-apps.document`) inside the target folder,
 * and returns the Google Docs webViewLink URL.
 */
export async function uploadHtmlAsGoogleDoc(params: {
  accessToken: string;
  title: string;
  htmlContent: string;
  folderId?: string | null;
}): Promise<UploadedGoogleDocResult> {
  const { accessToken, title, htmlContent, folderId } = params;
  const cleanTitle = title.trim() || 'เอกสารประกอบการสอน';
  const cleanFolderId =
    folderId === null ? null : folderId?.trim() || DEFAULT_DRIVE_FOLDER_ID;

  const metadata: {
    name: string;
    mimeType: string;
    parents?: string[];
  } = {
    name: cleanTitle,
    mimeType: 'application/vnd.google-apps.document',
  };

  if (cleanFolderId) {
    metadata.parents = [cleanFolderId];
  }

  const boundary = `-------tqf_gdocs_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    '',
    htmlContent,
    `--${boundary}--`,
    '',
  ].join('\r\n');

  const uploadUrl =
    'https://www.googleapis.com/upload/drive/v3/files' +
    '?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink,parents';

  const response = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  if (!response.ok) {
    const apiErrorMessage = await extractDriveApiErrorMessage(response);
    throwMappedDriveError(
      response.status,
      apiErrorMessage,
      'ไม่สามารถส่งเอกสารไปยัง Google Drive ได้',
      cleanFolderId
    );
  }

  const created = (await response.json()) as {
    id: string;
    name?: string;
    webViewLink?: string;
    parents?: string[];
  };

  if (!created?.id) {
    throw new GoogleDriveUploadError(
      'Google Drive ไม่ได้ส่งรหัสเอกสาร (Document ID) กลับมา',
      'UPLOAD_FAILED',
      response.status
    );
  }

  const webViewLink =
    created.webViewLink || `https://docs.google.com/document/d/${created.id}/edit`;

  return {
    id: created.id,
    name: created.name || cleanTitle,
    webViewLink,
    folderId: created.parents?.[0] || cleanFolderId,
    uploadedAt: new Date().toISOString(),
  };
}

/**
 * Deletes (or moves to Trash if permanent delete is restricted in a Shared Drive)
 * a file on Google Drive using the user's OAuth access token.
 * Must only be invoked after explicit user confirmation.
 */
export async function deleteGoogleDriveFile(params: {
  accessToken: string;
  fileId: string;
}): Promise<{ outcome: 'deleted' | 'trashed' | 'already_missing' }> {
  const { accessToken, fileId } = params;
  const cleanId = fileId.trim();
  if (!cleanId) {
    throw new GoogleDriveUploadError('ไม่พบรหัสไฟล์ Google Drive ที่ต้องการลบ', 'UPLOAD_FAILED');
  }

  const fileUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cleanId)}?supportsAllDrives=true`;

  const deleteRes = await fetch(fileUrl, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (deleteRes.ok || deleteRes.status === 204) {
    return { outcome: 'deleted' };
  }

  if (deleteRes.status === 404) {
    return { outcome: 'already_missing' };
  }

  if (deleteRes.status === 401) {
    cachedAccessToken = null;
    throw new GoogleDriveUploadError(
      'สิทธิ์การเชื่อมต่อ Google Drive หมดอายุแล้ว กรุณากด "Sign in with Google" เพื่อเชื่อมต่อใหม่แล้วลองลบอีกครั้ง',
      'UNAUTHENTICATED',
      401
    );
  }

  // If permanent delete is restricted (e.g., Shared Drive organizer policy), try moving to Trash
  if (deleteRes.status === 403) {
    const trashRes = await fetch(fileUrl, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    });

    if (trashRes.ok) {
      return { outcome: 'trashed' };
    }
    if (trashRes.status === 404) {
      return { outcome: 'already_missing' };
    }
    if (trashRes.status === 401) {
      cachedAccessToken = null;
      throw new GoogleDriveUploadError(
        'สิทธิ์การเชื่อมต่อ Google Drive หมดอายุแล้ว กรุณากด "Sign in with Google" เพื่อเชื่อมต่อใหม่แล้วลองลบอีกครั้ง',
        'UNAUTHENTICATED',
        401
      );
    }

    const trashErrMsg = await extractDriveApiErrorMessage(trashRes);
    throw new GoogleDriveUploadError(
      `บัญชี Google นี้ไม่มีสิทธิ์ลบไฟล์บน Google Drive (${trashErrMsg || '403 Forbidden'}) — คุณสามารถเลือก "ลบเฉพาะลิงก์ออกจากหน้าจอ" แทนได้`,
      'FORBIDDEN',
      403
    );
  }

  const errMsg = await extractDriveApiErrorMessage(deleteRes);
  throw new GoogleDriveUploadError(
    `ไม่สามารถลบไฟล์บน Google Drive ได้ (${deleteRes.status}): ${errMsg || 'เกิดข้อผิดพลาดไม่ทราบสาเหตุ'}`,
    'UPLOAD_FAILED',
    deleteRes.status
  );
}

/**
 * Finds or creates a subfolder inside a parent Google Drive folder (supports nested `รหัสวิชา / สัปดาห์ที่ X`).
 */
export async function ensureDriveSubfolder(params: {
  accessToken: string;
  folderName: string;
  parentFolderId?: string | null;
}): Promise<string> {
  const { accessToken, folderName } = params;
  const resolvedParentId = params.parentFolderId?.trim() || DEFAULT_DRIVE_FOLDER_ID;
  const safeName = folderName.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const parentClause = resolvedParentId ? ` and '${resolvedParentId}' in parents` : '';
  const query = `mimeType = 'application/vnd.google-apps.folder' and name = '${safeName}' and trashed = false${parentClause}`;

  const searchUrl =
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}` +
    '&corpora=allDrives&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=files(id,name)&pageSize=1';

  const searchRes = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (searchRes.status === 401) {
    cachedAccessToken = null;
    throw new GoogleDriveUploadError(
      'สิทธิ์การเชื่อมต่อ Google Drive หมดอายุแล้ว กรุณากด "Sign in with Google" เพื่อเชื่อมต่อใหม่',
      'UNAUTHENTICATED',
      401
    );
  }

  if (searchRes.ok) {
    const found = (await searchRes.json()) as { files?: Array<{ id: string }> };
    if (found.files?.[0]?.id) {
      return found.files[0].id;
    }
  }

  const createBody: { name: string; mimeType: string; parents?: string[] } = {
    name: folderName.trim(),
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (resolvedParentId) {
    createBody.parents = [resolvedParentId];
  }

  const createRes = await fetch(
    'https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(createBody),
    }
  );

  if (!createRes.ok) {
    const apiErr = await extractDriveApiErrorMessage(createRes);
    if (createRes.status === 401) {
      cachedAccessToken = null;
      throw new GoogleDriveUploadError(
        'สิทธิ์การเชื่อมต่อ Google Drive หมดอายุแล้ว กรุณากด "Sign in with Google" เพื่อเชื่อมต่อใหม่',
        'UNAUTHENTICATED',
        401
      );
    }
    if (createRes.status === 403 || createRes.status === 404) {
      throwMappedDriveError(
        createRes.status,
        apiErr,
        `ไม่สามารถสร้างโฟลเดอร์ย่อย "${folderName}" ในโฟลเดอร์ปลายทางได้`,
        resolvedParentId
      );
    }
    throw new GoogleDriveUploadError(
      `ไม่สามารถสร้างโฟลเดอร์ "${folderName}" บน Google Drive ได้ (${createRes.status}): ${apiErr || 'ไม่ทราบสาเหตุ'}`,
      'UPLOAD_FAILED',
      createRes.status
    );
  }

  const created = (await createRes.json()) as { id: string };
  return created.id;
}

/**
 * Resolves the `รหัสวิชา / สัปดาห์ที่ X` nested folder structure inside the user's Root Folder
 * (defaults to DEFAULT_DRIVE_FOLDER_ID when rootFolderId is not specified).
 */
export async function ensureCourseWeekDriveFolder(params: {
  accessToken: string;
  rootFolderId?: string | null;
  courseFolderName: string;
  weekFolderName?: string | null;
}): Promise<{ folderId: string; folderPath: string }> {
  const { accessToken, courseFolderName, weekFolderName } = params;
  const resolvedRootId = params.rootFolderId?.trim() || DEFAULT_DRIVE_FOLDER_ID;
  const cleanCourse = courseFolderName.trim() || 'รายวิชาทั่วไป';
  const courseId = await ensureDriveSubfolder({
    accessToken,
    folderName: cleanCourse,
    parentFolderId: resolvedRootId,
  });

  if (weekFolderName?.trim()) {
    const cleanWeek = weekFolderName.trim();
    const weekId = await ensureDriveSubfolder({
      accessToken,
      folderName: cleanWeek,
      parentFolderId: courseId,
    });
    return { folderId: weekId, folderPath: `${cleanCourse} / ${cleanWeek}` };
  }

  return { folderId: courseId, folderPath: cleanCourse };
}

/**
 * Uploads any binary or text file (e.g., .pptx, .pdf, .docx, .txt, .json) to Google Drive inside the target folder
 * using spec-compliant RFC 2387 `multipart/related` framing (required by Drive REST API v3 uploadType=multipart).
 * Optionally set `targetMimeType` (e.g. 'application/vnd.google-apps.presentation') to convert on Drive.
 */
export async function uploadBinaryFileToGoogleDrive(params: {
  accessToken: string;
  fileName: string;
  blob: Blob;
  mimeType: string;
  targetMimeType?: string;
  folderId?: string | null;
}): Promise<UploadedGoogleDocResult> {
  const { accessToken, fileName, blob, mimeType, targetMimeType } = params;
  const cleanFolderId = params.folderId?.trim() || DEFAULT_DRIVE_FOLDER_ID;
  const resolvedSourceMime = mimeType || blob.type || 'application/octet-stream';
  const resolvedTargetMime = targetMimeType || resolvedSourceMime;

  const metadata: { name: string; mimeType: string; parents?: string[] } = {
    name: fileName,
    mimeType: resolvedTargetMime,
  };
  if (cleanFolderId) {
    metadata.parents = [cleanFolderId];
  }

  const boundary = `-------drive_bin_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const multipartBody = new Blob(
    [
      `--${boundary}\r\n`,
      'Content-Type: application/json; charset=UTF-8\r\n\r\n',
      JSON.stringify(metadata),
      `\r\n--${boundary}\r\n`,
      `Content-Type: ${resolvedSourceMime}\r\n\r\n`,
      blob,
      `\r\n--${boundary}--\r\n`,
    ],
    { type: `multipart/related; boundary=${boundary}` }
  );

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink,parents',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (!response.ok) {
    const apiErr = await extractDriveApiErrorMessage(response);
    throwMappedDriveError(
      response.status,
      apiErr,
      `ไม่สามารถอัปโหลดไฟล์ "${fileName}" ไปยัง Google Drive ได้`,
      cleanFolderId
    );
  }

  const created = (await response.json()) as {
    id: string;
    name?: string;
    webViewLink?: string;
    parents?: string[];
  };

  if (!created?.id) {
    throw new GoogleDriveUploadError(
      'Google Drive ไม่ได้ส่งรหัสไฟล์กลับมาหลังอัปโหลด',
      'UPLOAD_FAILED',
      response.status
    );
  }

  const fallbackLink =
    resolvedTargetMime === 'application/vnd.google-apps.presentation'
      ? `https://docs.google.com/presentation/d/${created.id}/edit`
      : resolvedTargetMime === 'application/vnd.google-apps.document'
        ? `https://docs.google.com/document/d/${created.id}/edit`
        : `https://drive.google.com/file/d/${created.id}/view`;

  return {
    id: created.id,
    name: created.name || fileName,
    webViewLink: created.webViewLink || fallbackLink,
    folderId: created.parents?.[0] || cleanFolderId,
    uploadedAt: new Date().toISOString(),
  };
}
