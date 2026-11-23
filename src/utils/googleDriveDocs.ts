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

export const DEFAULT_DRIVE_FOLDER_ID = '12qBkfvrAxIeVlocGqlQC88TEgvMkim4N';
export const DEFAULT_DRIVE_FOLDER_URL =
  'https://drive.google.com/drive/folders/12qBkfvrAxIeVlocGqlQC88TEgvMkim4N?usp=sharing';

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
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('ยกเลิกการลงชื่อเข้าใช้ Google (หน้าต่างถูกปิดก่อนเสร็จสิ้น)');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป กรุณาอนุญาตป๊อปอัปแล้วลองคลิก Sign in with Google อีกครั้ง');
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
  const cleanFolderId = folderId?.trim() || null;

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
    let apiErrorMessage = '';
    try {
      const errJson = (await response.json()) as { error?: { message?: string } };
      apiErrorMessage = errJson?.error?.message || '';
    } catch {
      apiErrorMessage = await response.text().catch(() => '');
    }

    if (response.status === 401) {
      cachedAccessToken = null;
      throw new GoogleDriveUploadError(
        'สิทธิ์การเชื่อมต่อ Google Drive หมดอายุแล้ว กรุณากด "Sign in with Google" เพื่อเชื่อมต่อใหม่แล้วส่งอีกครั้ง',
        'UNAUTHENTICATED',
        401
      );
    }

    if (response.status === 404) {
      throw new GoogleDriveUploadError(
        `ไม่พบโฟลเดอร์ปลายทางใน Google Drive (ID: ${cleanFolderId || '-'}) หรือบัญชี Google นี้ยังไม่ได้รับสิทธิ์เข้าถึงโฟลเดอร์ดังกล่าว`,
        'FOLDER_NOT_FOUND',
        404
      );
    }

    if (response.status === 403) {
      throw new GoogleDriveUploadError(
        `บัญชี Google นี้ไม่มีสิทธิ์แก้ไข/เพิ่มไฟล์ในโฟลเดอร์ Google Drive ปลายทาง กรุณาตรวจสอบสิทธิ์ Editor ของโฟลเดอร์ (${apiErrorMessage || '403 Forbidden'})`,
        'FORBIDDEN',
        403
      );
    }

    throw new GoogleDriveUploadError(
      `ไม่สามารถส่งเอกสารไปยัง Google Drive ได้ (${response.status}): ${apiErrorMessage || 'เกิดข้อผิดพลาดไม่ทราบสาเหตุ'}`,
      'UPLOAD_FAILED',
      response.status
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
 * a Google Docs file on Google Drive using the user's OAuth access token.
 */
export async function deleteGoogleDriveFile(params: {
  accessToken: string;
  fileId: string;
}): Promise<{ outcome: 'deleted' | 'trashed' | 'already_missing' }> {
  const { accessToken, fileId } = params;
  const cleanId = fileId.trim();
  if (!cleanId) {
    throw new GoogleDriveUploadError('ไม่พบรหัสไฟล์ Google Docs ที่ต้องการลบ', 'UPLOAD_FAILED');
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

    let trashErrMsg = '';
    try {
      const errJson = (await trashRes.json()) as { error?: { message?: string } };
      trashErrMsg = errJson?.error?.message || '';
    } catch {
      trashErrMsg = await trashRes.text().catch(() => '');
    }

    throw new GoogleDriveUploadError(
      `บัญชี Google นี้ไม่มีสิทธิ์ลบไฟล์บน Google Drive (${trashErrMsg || '403 Forbidden'}) — คุณสามารถเลือก "ลบเฉพาะลิงก์ออกจากหน้าจอ" แทนได้`,
      'FORBIDDEN',
      403
    );
  }

  let errMsg = '';
  try {
    const errJson = (await deleteRes.json()) as { error?: { message?: string } };
    errMsg = errJson?.error?.message || '';
  } catch {
    errMsg = await deleteRes.text().catch(() => '');
  }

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
  const { accessToken, folderName, parentFolderId } = params;
  const safeName = folderName.trim().replace(/'/g, "\\'");
  const parentClause = parentFolderId?.trim()
    ? ` and '${parentFolderId.trim()}' in parents`
    : '';
  const query = `mimeType = 'application/vnd.google-apps.folder' and name = '${safeName}' and trashed = false${parentClause}`;

  const searchUrl =
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}` +
    '&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=files(id,name)&pageSize=1';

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
  if (parentFolderId?.trim()) {
    createBody.parents = [parentFolderId.trim()];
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
    if (createRes.status === 401) {
      cachedAccessToken = null;
      throw new GoogleDriveUploadError(
        'สิทธิ์การเชื่อมต่อ Google Drive หมดอายุแล้ว กรุณากด "Sign in with Google" เพื่อเชื่อมต่อใหม่',
        'UNAUTHENTICATED',
        401
      );
    }
    // Fallback to parentFolderId if subfolder creation is restricted
    if (parentFolderId?.trim()) return parentFolderId.trim();
    throw new GoogleDriveUploadError(
      `ไม่สามารถสร้างโฟลเดอร์ "${folderName}" บน Google Drive ได้ (${createRes.status})`,
      'UPLOAD_FAILED',
      createRes.status
    );
  }

  const created = (await createRes.json()) as { id: string };
  return created.id;
}

/**
 * Resolves the `รหัสวิชา / สัปดาห์ที่ X` nested folder structure inside the user's Root Folder.
 */
export async function ensureCourseWeekDriveFolder(params: {
  accessToken: string;
  rootFolderId?: string | null;
  courseFolderName: string;
  weekFolderName?: string | null;
}): Promise<{ folderId: string; folderPath: string }> {
  const { accessToken, rootFolderId, courseFolderName, weekFolderName } = params;
  const cleanCourse = courseFolderName.trim() || 'รายวิชาทั่วไป';
  const courseId = await ensureDriveSubfolder({
    accessToken,
    folderName: cleanCourse,
    parentFolderId: rootFolderId,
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
 * Uploads a binary file (e.g., .pptx presentation) to Google Drive inside the target folder.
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
  const { accessToken, fileName, blob, mimeType, targetMimeType, folderId } = params;
  const resolvedTargetMime = targetMimeType || mimeType;
  const metadata: { name: string; mimeType: string; parents?: string[] } = {
    name: fileName,
    mimeType: resolvedTargetMime,
  };
  if (folderId?.trim()) {
    metadata.parents = [folderId.trim()];
  }

  const uploadBlob = blob.type === mimeType ? blob : new Blob([blob], { type: mimeType });
  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json; charset=UTF-8' })
  );
  form.append('file', uploadBlob, fileName);

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink,parents',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );

  if (!response.ok) {
    if (response.status === 401) {
      cachedAccessToken = null;
      throw new GoogleDriveUploadError(
        'สิทธิ์การเชื่อมต่อ Google Drive หมดอายุแล้ว กรุณากด "Sign in with Google" เพื่อเชื่อมต่อใหม่',
        'UNAUTHENTICATED',
        401
      );
    }
    throw new GoogleDriveUploadError(
      `ไม่สามารถอัปโหลดไฟล์ "${fileName}" ไปยัง Google Drive ได้ (${response.status})`,
      'UPLOAD_FAILED',
      response.status
    );
  }

  const created = (await response.json()) as {
    id: string;
    name?: string;
    webViewLink?: string;
    parents?: string[];
  };
  const fallbackLink =
    resolvedTargetMime === 'application/vnd.google-apps.presentation'
      ? `https://docs.google.com/presentation/d/${created.id}/edit`
      : `https://drive.google.com/file/d/${created.id}/view`;
  return {
    id: created.id,
    name: created.name || fileName,
    webViewLink: created.webViewLink || fallbackLink,
    folderId: created.parents?.[0] || folderId || null,
    uploadedAt: new Date().toISOString(),
  };
}


