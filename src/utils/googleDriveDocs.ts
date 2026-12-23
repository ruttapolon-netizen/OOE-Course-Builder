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

export const REQUIRED_GOOGLE_EMAIL_DOMAIN = 'spu.ac.th';
export const REQUIRED_ORG_NAME_TH = 'มหาวิทยาลัยศรีปทุม (Sripatum University)';

export const STAGE_DRIVE_SUBFOLDER_NAMES: Record<number, string> = {
  3: '01-ตาราง CLO, LO, SLO และ Mapping',
  4: '02-โครงสร้างเนื้อหาการสอน',
  5: '03-สร้างเอกสารประกอบการสอนประจำสัปดาห์',
  6: '04-สไลด์ประกอบการสอน',
  7: '05-สร้างแผนการสอนประจำสัปดาห์',
  8: '06-ชุดข้อสอบ',
  9: '07-กิจกรรม',
  10: '08-Storyboard',
};

export function getStageDriveSubfolderName(stage: number): string | null {
  return STAGE_DRIVE_SUBFOLDER_NAMES[stage] ?? null;
}

export function formatDriveWeekFolderName(weekNumber: number): string {
  const safeWeek = Math.max(1, Math.floor(Number(weekNumber) || 1));
  return `week${String(safeWeek).padStart(2, '0')}`;
}

export const GOOGLE_CLOUD_PROJECT_ID = firebaseConfig.projectId;
export const OAUTH_TEST_USERS_CONSOLE_URL = `https://console.cloud.google.com/auth/audience?project=${encodeURIComponent(firebaseConfig.projectId)}`;

const LEGACY_DEFAULT_DRIVE_FOLDER_IDS = new Set(['12qBkfvrAxIeVlocGqlQC88TEgvMkim4N']);
const MULTIPART_MAX_BYTES = 4 * 1024 * 1024; // Use resumable upload above 4 MB (Drive multipart hard cap is 5 MB)

export function isAllowedSpuEmail(email?: string | null): boolean {
  const cleaned = (email || '').trim().toLowerCase();
  const atIdx = cleaned.lastIndexOf('@');
  if (atIdx <= 0) return false;
  const domain = cleaned.slice(atIdx + 1);
  return (
    domain === REQUIRED_GOOGLE_EMAIL_DOMAIN ||
    domain.endsWith(`.${REQUIRED_GOOGLE_EMAIL_DOMAIN}`)
  );
}

export function normalizeDriveFolderId(rawId?: string | null): string {
  const cleaned = rawId?.trim() || '';
  if (!cleaned || LEGACY_DEFAULT_DRIVE_FOLDER_IDS.has(cleaned)) {
    return DEFAULT_DRIVE_FOLDER_ID;
  }
  const extracted = extractDriveFolderId(cleaned);
  return extracted || DEFAULT_DRIVE_FOLDER_ID;
}

export function normalizeDriveFolderInput(rawInput?: string | null): string {
  const cleaned = rawInput?.trim() || '';
  if (!cleaned) return DEFAULT_DRIVE_FOLDER_URL;
  const extracted = extractDriveFolderId(cleaned);
  if (!extracted || LEGACY_DEFAULT_DRIVE_FOLDER_IDS.has(extracted)) {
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
let cachedVerifiedEmail: string | null = null;
let cachedProfile: GoogleAccountProfile | null = null;
let isSigningIn = false;
let inFlightSignInPromise: Promise<{
  profile: GoogleAccountProfile;
  accessToken: string;
}> | null = null;
let firebaseAppInstance: FirebaseApp | null = null;
let firebaseAuthInstance: Auth | null = null;
let firebaseAuthObserverInitialized = false;

type GoogleWorkspaceAuthListener = (
  profile: GoogleAccountProfile | null,
  hasAccessToken: boolean
) => void;

const authStateListeners = new Set<GoogleWorkspaceAuthListener>();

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
    displayName: user.displayName || user.email || 'ผู้ใช้งาน Sripatum University',
    photoURL: user.photoURL || null,
  };
}

function resolveCurrentSnapshot(): {
  profile: GoogleAccountProfile | null;
  hasAccessToken: boolean;
} {
  const auth = getFirebaseAuth();
  const currentUser = auth.currentUser;

  if (cachedProfile && isAllowedSpuEmail(cachedProfile.email)) {
    const activeToken = getCachedGoogleAccessToken();
    return {
      profile: cachedProfile,
      hasAccessToken: Boolean(activeToken),
    };
  }

  if (currentUser && isAllowedSpuEmail(currentUser.email)) {
    const base = toAccountProfile(currentUser);
    const resolvedEmail =
      cachedVerifiedEmail && isAllowedSpuEmail(cachedVerifiedEmail)
        ? cachedVerifiedEmail
        : base?.email || '';
    const profile = base ? { ...base, email: resolvedEmail } : null;
    if (profile) {
      cachedProfile = profile;
    }
    const activeToken = getCachedGoogleAccessToken();
    return {
      profile,
      hasAccessToken: Boolean(activeToken),
    };
  }

  return {
    profile: null,
    hasAccessToken: false,
  };
}

function notifyAuthStateListeners(): void {
  const { profile, hasAccessToken } = resolveCurrentSnapshot();
  authStateListeners.forEach((listener) => {
    try {
      listener(profile, hasAccessToken);
    } catch {
      // Isolate individual React subscriber failures
    }
  });
}

function ensureFirebaseAuthObserver(): void {
  if (firebaseAuthObserverInitialized) return;
  firebaseAuthObserverInitialized = true;
  const auth = getFirebaseAuth();
  onAuthStateChanged(auth, (user) => {
    // Wait until active popup sign-in finishes setting cachedAccessToken & verifying @spu.ac.th
    if (isSigningIn) {
      return;
    }
    if (!user) {
      cachedAccessToken = null;
      cachedVerifiedEmail = null;
      cachedProfile = null;
      notifyAuthStateListeners();
      return;
    }
    if (!isAllowedSpuEmail(user.email)) {
      cachedAccessToken = null;
      cachedVerifiedEmail = null;
      cachedProfile = null;
      void signOut(auth).catch(() => {});
      notifyAuthStateListeners();
      return;
    }
    const base = toAccountProfile(user);
    if (base) {
      const resolvedEmail =
        cachedVerifiedEmail && isAllowedSpuEmail(cachedVerifiedEmail)
          ? cachedVerifiedEmail
          : base.email;
      cachedProfile = { ...base, email: resolvedEmail };
    }
    notifyAuthStateListeners();
  });
}

/**
 * Returns the synchronous in-memory snapshot of the shared Google Workspace session
 * so every stage mounts immediately with the latest authenticated state.
 */
export function getGoogleWorkspaceAuthSnapshot(): {
  profile: GoogleAccountProfile | null;
  hasAccessToken: boolean;
} {
  ensureFirebaseAuthObserver();
  return resolveCurrentSnapshot();
}

function sanitizeDriveId(rawId?: string | null): string {
  const cleaned = (rawId || '').trim();
  if (!cleaned) return DEFAULT_DRIVE_FOLDER_ID;
  const extracted = extractDriveFolderId(cleaned);
  if (extracted && /^[a-zA-Z0-9_-]+$/.test(extracted)) {
    return extracted;
  }
  return DEFAULT_DRIVE_FOLDER_ID;
}

function assertAuthorizedSpuSession(): string {
  const auth = getFirebaseAuth();
  const activeEmail = cachedVerifiedEmail || cachedProfile?.email || auth.currentUser?.email || '';
  if (!isAllowedSpuEmail(activeEmail)) {
    cachedAccessToken = null;
    cachedVerifiedEmail = null;
    cachedProfile = null;
    if (auth.currentUser) {
      void signOut(auth).catch(() => {});
    }
    notifyAuthStateListeners();
    throw new GoogleDriveUploadError(
      `กรุณาเข้าสู่ระบบด้วยอีเมลของ${REQUIRED_ORG_NAME_TH} (@${REQUIRED_GOOGLE_EMAIL_DOMAIN}) ก่อนอ่านหรือบันทึกไฟล์เข้า Google Drive`,
      'UNAUTHENTICATED',
      401
    );
  }
  return activeEmail;
}

async function verifyTokenEmailWithGoogle(accessToken: string): Promise<string | null> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { email?: string };
    return typeof data.email === 'string' && data.email.trim() ? data.email.trim() : null;
  } catch {
    return null;
  }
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
    notifyAuthStateListeners();
    throw new GoogleDriveUploadError(
      `สิทธิ์การเชื่อมต่อ Google Drive หมดอายุแล้ว กรุณากด "Sign in with Google (@${REQUIRED_GOOGLE_EMAIL_DOMAIN})" เพื่อเชื่อมต่อใหม่แล้วลองอีกครั้ง`,
      'UNAUTHENTICATED',
      401
    );
  }
  if (status === 404) {
    const activeEmail = cachedVerifiedEmail || getFirebaseAuth().currentUser?.email || '';
    throw new GoogleDriveUploadError(
      `ไม่พบโฟลเดอร์หรือไฟล์ปลายทางใน Google Drive (ID: ${folderId || '-'}) หรือบัญชี ${activeEmail || `@${REQUIRED_GOOGLE_EMAIL_DOMAIN}`} ยังไม่ได้รับสิทธิ์เข้าถึงโฟลเดอร์ดังกล่าว`,
      'FOLDER_NOT_FOUND',
      404
    );
  }
  if (status === 403) {
    const activeEmail = cachedVerifiedEmail || getFirebaseAuth().currentUser?.email || '';
    throw new GoogleDriveUploadError(
      `บัญชี ${activeEmail || `@${REQUIRED_GOOGLE_EMAIL_DOMAIN}`} ไม่มีสิทธิ์อ่านหรือเขียนในโฟลเดอร์ Google Drive ปลายทาง กรุณาตรวจสอบสิทธิ์ Editor ของโฟลเดอร์ (${apiErrorMessage || '403 Forbidden'})`,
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
 * Subscribe to the unified Google Workspace auth session across all stages.
 * Emits the current snapshot immediately and broadcasts every sign-in, token expiry, or sign-out.
 */
export function subscribeGoogleWorkspaceAuth(
  onChange: (profile: GoogleAccountProfile | null, hasAccessToken: boolean) => void
): () => void {
  ensureFirebaseAuthObserver();
  authStateListeners.add(onChange);

  // Immediately deliver current shared session state to newly mounted components/stages
  const snapshot = resolveCurrentSnapshot();
  onChange(snapshot.profile, snapshot.hasAccessToken);

  return () => {
    authStateListeners.delete(onChange);
  };
}

export function getCachedGoogleAccessToken(): string | null {
  if (!cachedAccessToken) return null;
  const auth = getFirebaseAuth();
  const activeEmail = cachedVerifiedEmail || cachedProfile?.email || auth.currentUser?.email || '';
  if (!isAllowedSpuEmail(activeEmail)) {
    cachedAccessToken = null;
    cachedVerifiedEmail = null;
    cachedProfile = null;
    return null;
  }
  return cachedAccessToken;
}

export function clearCachedGoogleAccessToken(): void {
  if (cachedAccessToken !== null) {
    cachedAccessToken = null;
    notifyAuthStateListeners();
  }
}

/**
 * Ensures a valid in-memory Google Drive access token is available across any stage.
 * Reuses the existing login session without reopening a popup whenever already authenticated.
 */
export async function ensureGoogleDriveAccessToken(): Promise<string> {
  const existing = getCachedGoogleAccessToken();
  if (existing) {
    return existing;
  }
  const { accessToken } = await signInWithGoogleDrive(false);
  return accessToken;
}

/**
 * Opens the Google OAuth popup restricted to Sripatum University (@spu.ac.th),
 * requesting Google Drive scope and caching the access token strictly in memory
 * so a single sign-in is shared across all stages.
 */
export async function signInWithGoogleDrive(forceConsent = false): Promise<{
  profile: GoogleAccountProfile;
  accessToken: string;
}> {
  ensureFirebaseAuthObserver();

  // Reuse active in-memory session when already signed in (unless user explicitly requested re-consent)
  if (!forceConsent) {
    const existingToken = getCachedGoogleAccessToken();
    const { profile: existingProfile } = resolveCurrentSnapshot();
    if (existingToken && existingProfile) {
      notifyAuthStateListeners();
      return { profile: existingProfile, accessToken: existingToken };
    }
  }

  // Deduplicate concurrent sign-in requests so only one popup opens
  if (inFlightSignInPromise) {
    return inFlightSignInPromise;
  }

  isSigningIn = true;
  inFlightSignInPromise = (async () => {
    try {
      const auth = getFirebaseAuth();
      const provider = new GoogleAuthProvider();
      for (const scope of GOOGLE_DRIVE_SCOPES) {
        provider.addScope(scope);
      }

      const knownSpuEmail = [cachedVerifiedEmail, cachedProfile?.email, auth.currentUser?.email].find(
        (email): email is string => Boolean(email && isAllowedSpuEmail(email))
      );

      const customParams: Record<string, string> = {
        hd: REQUIRED_GOOGLE_EMAIL_DOMAIN,
      };
      if (forceConsent) {
        customParams.prompt = 'consent select_account';
      } else if (knownSpuEmail) {
        customParams.login_hint = knownSpuEmail;
      } else {
        customParams.prompt = 'select_account';
      }
      provider.setCustomParameters(customParams);

      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const accessToken = credential?.accessToken;

      if (!accessToken) {
        await signOut(auth).catch(() => {});
        cachedAccessToken = null;
        cachedVerifiedEmail = null;
        cachedProfile = null;
        throw new Error(
          'ไม่สามารถรับสิทธิ์เข้าถึง Google Drive (Access Token) ได้ กรุณาลองลงชื่อเข้าใช้ด้วยอีเมล @spu.ac.th และอนุญาตสิทธิ์ Google Drive อีกครั้ง'
        );
      }

      const tokenEmail = await verifyTokenEmailWithGoogle(accessToken);
      const resolvedEmail = (tokenEmail || result.user.email || '').trim();

      if (!isAllowedSpuEmail(resolvedEmail)) {
        cachedAccessToken = null;
        cachedVerifiedEmail = null;
        cachedProfile = null;
        await signOut(auth).catch(() => {});
        throw new GoogleDriveUploadError(
          `อนุญาตให้เข้าสู่ระบบและบันทึกไฟล์ด้วยอีเมลของ${REQUIRED_ORG_NAME_TH} (@${REQUIRED_GOOGLE_EMAIL_DOMAIN}) เท่านั้น — บัญชี "${resolvedEmail || 'ไม่ทราบอีเมล'}" ไม่ได้รับอนุญาต กรุณาเลือกบัญชี @${REQUIRED_GOOGLE_EMAIL_DOMAIN} แล้วลองใหม่`,
          'FORBIDDEN',
          403
        );
      }

      const baseProfile = toAccountProfile(result.user);
      if (!baseProfile) {
        throw new Error('ไม่พบข้อมูลบัญชี Google หลังลงชื่อเข้าใช้');
      }
      const profile: GoogleAccountProfile = {
        ...baseProfile,
        email: resolvedEmail,
      };

      cachedAccessToken = accessToken;
      cachedVerifiedEmail = resolvedEmail;
      cachedProfile = profile;

      // Broadcast authenticated state synchronously to App + all stages (Stage 1–10)
      notifyAuthStateListeners();
      return { profile, accessToken };
    } catch (err: unknown) {
      notifyAuthStateListeners();
      if (err instanceof GoogleDriveUploadError) {
        throw err;
      }
      const code = (err as { code?: string })?.code;
      const rawMsg = err instanceof Error ? err.message : String(err);
      if (rawMsg.toLowerCase().includes('access_denied') || code === 'auth/operation-not-allowed') {
        throw new Error(
          `บัญชีอีเมล @${REQUIRED_GOOGLE_EMAIL_DOMAIN} นี้ยังไม่ได้รับอนุญาตในรายชื่อ Test users ของโปรเจกต์ ${firebaseConfig.projectId} (Error 403: access_denied) — กรุณาเพิ่มอีเมล @${REQUIRED_GOOGLE_EMAIL_DOMAIN} ใน Google Cloud Console > Google Auth Platform > Audience > Test users (หรือกด Publish App เป็น In production) แล้วลองใหม่อีกครั้ง`
        );
      }
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        throw new Error(
          `ยกเลิกการลงชื่อเข้าใช้ Google (กรุณาเลือกบัญชี @${REQUIRED_GOOGLE_EMAIL_DOMAIN} ให้เสร็จสิ้น — หากขึ้น Error 403: access_denied กรุณาเพิ่มอีเมล @${REQUIRED_GOOGLE_EMAIL_DOMAIN} ใน Test users ของ Google Cloud Console ก่อน)`
        );
      }
      if (code === 'auth/popup-blocked') {
        throw new Error('เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป กรุณาอนุญาตป๊อปอัปแล้วลองคลิก Sign in with Google (@spu.ac.th) อีกครั้ง');
      }
      if (code === 'auth/unauthorized-domain') {
        throw new Error(
          'โดเมนปัจจุบันยังไม่ได้รับอนุญาตใน Firebase Auth (Authorized domains) กรุณาเพิ่มโดเมนของแอปใน Firebase Console > Authentication > Settings > Authorized domains'
        );
      }
      throw err instanceof Error ? err : new Error('ไม่สามารถลงชื่อเข้าใช้ Google ได้');
    } finally {
      isSigningIn = false;
      inFlightSignInPromise = null;
    }
  })();

  return inFlightSignInPromise;
}

export async function signOutGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  cachedVerifiedEmail = null;
  cachedProfile = null;
  notifyAuthStateListeners();
  const auth = getFirebaseAuth();
  await signOut(auth);
  notifyAuthStateListeners();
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
 * Checks whether the signed-in @spu.ac.th Google account can read and write inside a target Google Drive folder,
 * transparently resolving Google Drive folder shortcuts when present.
 */
export async function verifyDriveFolderAccess(params: {
  accessToken: string;
  folderId?: string | null;
}): Promise<DriveFolderAccessInfo> {
  assertAuthorizedSpuSession();
  const { accessToken } = params;
  const targetFolderId = sanitizeDriveId(params.folderId);

  const fetchMeta = async (id: string) => {
    const url =
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}` +
      '?supportsAllDrives=true&fields=id,name,mimeType,webViewLink,shortcutDetails(targetId,targetMimeType),capabilities(canListChildren,canAddChildren,canEdit)';

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!res.ok) {
      const apiErr = await extractDriveApiErrorMessage(res);
      throwMappedDriveError(res.status, apiErr, 'ไม่สามารถตรวจสอบสิทธิ์โฟลเดอร์ Google Drive ได้', id);
    }

    return (await res.json()) as {
      id: string;
      name?: string;
      mimeType?: string;
      webViewLink?: string;
      shortcutDetails?: {
        targetId?: string;
        targetMimeType?: string;
      };
      capabilities?: {
        canListChildren?: boolean;
        canAddChildren?: boolean;
        canEdit?: boolean;
      };
    };
  };

  let data = await fetchMeta(targetFolderId);
  if (
    data.mimeType === 'application/vnd.google-apps.shortcut' &&
    data.shortcutDetails?.targetId
  ) {
    data = await fetchMeta(data.shortcutDetails.targetId);
  }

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
  assertAuthorizedSpuSession();
  const { accessToken } = params;
  const targetFolderId = sanitizeDriveId(params.folderId);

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
  assertAuthorizedSpuSession();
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
  assertAuthorizedSpuSession();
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
  assertAuthorizedSpuSession();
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
  assertAuthorizedSpuSession();
  const { accessToken, folderName } = params;
  const parentId = sanitizeDriveId(params.parentFolderId);
  const cleanName = folderName.replace(/[/\\\r\n]+/g, ' ').trim();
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
 * Shared Drive v3 upload engine:
 * - Uses `uploadType=resumable` for payloads > 4 MB (Drive `multipart` has a strict 5 MB limit)
 * - Uses RFC 2387 `multipart/related` (binary Blob) for <= 4 MB and automatically retries via resumable on 413/400.
 */
async function uploadBlobViaDriveV3(params: {
  accessToken: string;
  fileName: string;
  blob: Blob;
  sourceMimeType: string;
  targetMimeType: string;
  folderId: string | null;
  errorContext: string;
}): Promise<UploadedGoogleDocResult> {
  assertAuthorizedSpuSession();
  const { accessToken, fileName, blob, sourceMimeType, targetMimeType, folderId, errorContext } = params;

  const metadata: { name: string; mimeType: string; parents?: string[] } = {
    name: fileName,
    mimeType: targetMimeType,
  };
  if (folderId) {
    metadata.parents = [folderId];
  }

  const uploadResumable = async (): Promise<Response> => {
    const initRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,webViewLink,parents',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': sourceMimeType,
          'X-Upload-Content-Length': String(blob.size),
        },
        body: JSON.stringify(metadata),
      }
    );

    if (!initRes.ok) {
      return initRes;
    }

    const uploadLocation = initRes.headers.get('location');
    if (!uploadLocation) {
      throw new GoogleDriveUploadError(
        'ไม่สามารถเริ่มต้นช่องทางอัปโหลดแบบ Resumable ของ Google Drive ได้ (ไม่พบ Location URL)',
        'UPLOAD_FAILED',
        initRes.status
      );
    }

    return fetch(uploadLocation, {
      method: 'PUT',
      headers: {
        'Content-Type': sourceMimeType,
      },
      body: blob,
    });
  };

  const uploadMultipart = async (): Promise<Response> => {
    const boundary = `-------spu_drive_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const multipartBody = new Blob(
      [
        `--${boundary}\r\n`,
        'Content-Type: application/json; charset=UTF-8\r\n\r\n',
        JSON.stringify(metadata),
        `\r\n--${boundary}\r\n`,
        `Content-Type: ${sourceMimeType}\r\n\r\n`,
        blob,
        `\r\n--${boundary}--\r\n`,
      ],
      { type: `multipart/related; boundary=${boundary}` }
    );

    return fetch(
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
  };

  let response: Response;
  if (blob.size > MULTIPART_MAX_BYTES) {
    response = await uploadResumable();
  } else {
    response = await uploadMultipart();
    if (!response.ok && (response.status === 413 || response.status === 400 || response.status >= 500)) {
      response = await uploadResumable();
    }
  }

  if (!response.ok) {
    const apiErr = await extractDriveApiErrorMessage(response);
    throwMappedDriveError(response.status, apiErr, errorContext, folderId);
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
    targetMimeType === 'application/vnd.google-apps.presentation'
      ? `https://docs.google.com/presentation/d/${created.id}/edit`
      : targetMimeType === 'application/vnd.google-apps.document'
        ? `https://docs.google.com/document/d/${created.id}/edit`
        : `https://drive.google.com/file/d/${created.id}/view`;

  return {
    id: created.id,
    name: created.name || fileName,
    webViewLink: created.webViewLink || fallbackLink,
    folderId: created.parents?.[0] || folderId,
    uploadedAt: new Date().toISOString(),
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
  const cleanFolderId = folderId === null ? null : sanitizeDriveId(folderId);
  const htmlBlob = new Blob([htmlContent], { type: 'text/html; charset=UTF-8' });

  return uploadBlobViaDriveV3({
    accessToken,
    fileName: cleanTitle,
    blob: htmlBlob,
    sourceMimeType: 'text/html; charset=UTF-8',
    targetMimeType: 'application/vnd.google-apps.document',
    folderId: cleanFolderId,
    errorContext: 'ไม่สามารถส่งเอกสารไปยัง Google Drive ได้',
  });
}

/**
 * Uploads a real OOXML `.docx` Blob (with native `word/media/imageN.png` embedded illustrations)
 * directly to Google Drive and converts it into a native Google Docs file so every generated
 * illustration renders reliably inside Google Docs.
 */
export async function uploadDocxAsGoogleDoc(params: {
  accessToken: string;
  title: string;
  docxBlob: Blob;
  folderId?: string | null;
}): Promise<UploadedGoogleDocResult> {
  const { accessToken, title, docxBlob, folderId } = params;
  const cleanTitle = title.trim() || 'เอกสารประกอบการสอน';
  const cleanFolderId = folderId === null ? null : sanitizeDriveId(folderId);

  return uploadBlobViaDriveV3({
    accessToken,
    fileName: cleanTitle,
    blob: docxBlob,
    sourceMimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    targetMimeType: 'application/vnd.google-apps.document',
    folderId: cleanFolderId,
    errorContext: 'ไม่สามารถส่งเอกสารพร้อมภาพประกอบไปยัง Google Drive ได้',
  });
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
  assertAuthorizedSpuSession();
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
      `สิทธิ์การเชื่อมต่อ Google Drive หมดอายุแล้ว กรุณากด "Sign in with Google (@${REQUIRED_GOOGLE_EMAIL_DOMAIN})" เพื่อเชื่อมต่อใหม่แล้วลองลบอีกครั้ง`,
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
        `สิทธิ์การเชื่อมต่อ Google Drive หมดอายุแล้ว กรุณากด "Sign in with Google (@${REQUIRED_GOOGLE_EMAIL_DOMAIN})" เพื่อเชื่อมต่อใหม่แล้วลองลบอีกครั้ง`,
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
  assertAuthorizedSpuSession();
  const { accessToken, folderName } = params;
  const resolvedParentId = sanitizeDriveId(params.parentFolderId);
  const cleanDisplayName = folderName.replace(/[/\\\r\n]+/g, ' ').trim() || 'รายวิชาทั่วไป';
  const safeName = cleanDisplayName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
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
      `สิทธิ์การเชื่อมต่อ Google Drive หมดอายุแล้ว กรุณากด "Sign in with Google (@${REQUIRED_GOOGLE_EMAIL_DOMAIN})" เพื่อเชื่อมต่อใหม่`,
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
    name: cleanDisplayName,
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
        `สิทธิ์การเชื่อมต่อ Google Drive หมดอายุแล้ว กรุณากด "Sign in with Google (@${REQUIRED_GOOGLE_EMAIL_DOMAIN})" เพื่อเชื่อมต่อใหม่`,
        'UNAUTHENTICATED',
        401
      );
    }
    if (createRes.status === 403 || createRes.status === 404) {
      throwMappedDriveError(
        createRes.status,
        apiErr,
        `ไม่สามารถสร้างโฟลเดอร์ย่อย "${cleanDisplayName}" ในโฟลเดอร์ปลายทางได้`,
        resolvedParentId
      );
    }
    throw new GoogleDriveUploadError(
      `ไม่สามารถสร้างโฟลเดอร์ "${cleanDisplayName}" บน Google Drive ได้ (${createRes.status}): ${apiErr || 'ไม่ทราบสาเหตุ'}`,
      'UPLOAD_FAILED',
      createRes.status
    );
  }

  const created = (await createRes.json()) as { id: string };
  return created.id;
}

/**
 * Resolves the `รหัสวิชา / สัปดาห์ที่ X` nested folder structure inside the target SPU Root Folder
 * (`DEFAULT_DRIVE_FOLDER_ID = 1n0mmreWwsAqHM-boBJQPOe279yyceRZu`), verifying folder access and
 * resolving shortcuts automatically before creating subfolders.
 */
export async function ensureCourseWeekDriveFolder(params: {
  accessToken: string;
  rootFolderId?: string | null;
  courseFolderName: string;
  weekFolderName?: string | null;
}): Promise<{ folderId: string; folderPath: string }> {
  const activeEmail = assertAuthorizedSpuSession();
  const { accessToken, courseFolderName, weekFolderName } = params;
  const requestedRootId = sanitizeDriveId(params.rootFolderId);

  const rootAccess = await verifyDriveFolderAccess({
    accessToken,
    folderId: requestedRootId,
  });

  if (!rootAccess.isFolder) {
    throw new GoogleDriveUploadError(
      `ลิงก์ปลายทาง (${requestedRootId}) ไม่ใช่โฟลเดอร์ Google Drive กรุณาตรวจสอบลิงก์โฟลเดอร์อีกครั้ง`,
      'FOLDER_NOT_FOUND',
      400
    );
  }

  if (!rootAccess.canWrite) {
    throw new GoogleDriveUploadError(
      `บัญชี ${activeEmail} มีสิทธิ์อ่านเท่านั้น ยังไม่มีสิทธิ์เขียน (Editor) ในโฟลเดอร์ "${rootAccess.name}" (${rootAccess.webViewLink}) กรุณาขอสิทธิ์ Editor ในโฟลเดอร์นี้ก่อนบันทึกไฟล์`,
      'FORBIDDEN',
      403
    );
  }

  const resolvedRootId = rootAccess.id;
  const cleanCourse = courseFolderName.replace(/[/\\\r\n]+/g, ' ').trim() || 'รายวิชาทั่วไป';
  const courseId = await ensureDriveSubfolder({
    accessToken,
    folderName: cleanCourse,
    parentFolderId: resolvedRootId,
  });

  if (weekFolderName?.trim()) {
    const cleanWeek = weekFolderName.replace(/[/\\\r\n]+/g, ' ').trim();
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
 * Ensures the course folder (e.g. `ACB`) and all standard numbered stage subfolders
 * (`01-ตาราง CLO, LO, SLO และ Mapping` .. `08-Storyboard`) exist inside the target SPU Root Folder.
 * For weekly stages (Stages 5–10) when `weekNumber` is provided, also ensures a `week01`..`week15`
 * subfolder inside that stage folder and returns its ID and display path (`ACB / 03-... / week01`).
 */
export async function ensureCourseStageDriveFolder(params: {
  accessToken: string;
  rootFolderId?: string | null;
  courseFolderName: string;
  stageNumber: number;
  weekNumber?: number | null;
}): Promise<{ folderId: string; folderPath: string; courseFolderId: string; stageFolderId?: string }> {
  const activeEmail = assertAuthorizedSpuSession();
  const { accessToken, courseFolderName, stageNumber, weekNumber } = params;
  const requestedRootId = sanitizeDriveId(params.rootFolderId);

  const rootAccess = await verifyDriveFolderAccess({
    accessToken,
    folderId: requestedRootId,
  });

  if (!rootAccess.isFolder) {
    throw new GoogleDriveUploadError(
      `ลิงก์ปลายทาง (${requestedRootId}) ไม่ใช่โฟลเดอร์ Google Drive กรุณาตรวจสอบลิงก์โฟลเดอร์อีกครั้ง`,
      'FOLDER_NOT_FOUND',
      400
    );
  }

  if (!rootAccess.canWrite) {
    throw new GoogleDriveUploadError(
      `บัญชี ${activeEmail} มีสิทธิ์อ่านเท่านั้น ยังไม่มีสิทธิ์เขียน (Editor) ในโฟลเดอร์ "${rootAccess.name}" (${rootAccess.webViewLink}) กรุณาขอสิทธิ์ Editor ในโฟลเดอร์นี้ก่อนบันทึกไฟล์`,
      'FORBIDDEN',
      403
    );
  }

  const resolvedRootId = rootAccess.id;
  const cleanCourse = courseFolderName.replace(/[/\\\r\n]+/g, ' ').trim() || 'รายวิชาทั่วไป';
  const courseFolderId = await ensureDriveSubfolder({
    accessToken,
    folderName: cleanCourse,
    parentFolderId: resolvedRootId,
  });

  // List existing subfolders inside the course folder in a single Drive API request
  const existingByName = new Map<string, string>();
  const listQuery = `mimeType = 'application/vnd.google-apps.folder' and trashed = false and '${courseFolderId}' in parents`;
  const listUrl =
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(listQuery)}` +
    '&corpora=allDrives&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=files(id,name)&pageSize=100';

  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (listRes.status === 401) {
    cachedAccessToken = null;
    throw new GoogleDriveUploadError(
      `สิทธิ์การเชื่อมต่อ Google Drive หมดอายุแล้ว กรุณากด "Sign in with Google (@${REQUIRED_GOOGLE_EMAIL_DOMAIN})" เพื่อเชื่อมต่อใหม่`,
      'UNAUTHENTICATED',
      401
    );
  }
  if (listRes.ok) {
    const data = (await listRes.json()) as { files?: Array<{ id: string; name: string }> };
    for (const f of data.files || []) {
      if (f.id && f.name && !existingByName.has(f.name)) {
        existingByName.set(f.name, f.id);
      }
    }
  }

  // Ensure all 8 standard stage subfolders (01–08) exist inside the course folder
  const orderedStageNames = Object.keys(STAGE_DRIVE_SUBFOLDER_NAMES)
    .map(Number)
    .sort((a, b) => a - b)
    .map((st) => STAGE_DRIVE_SUBFOLDER_NAMES[st]);

  for (const subName of orderedStageNames) {
    if (!existingByName.has(subName)) {
      const createdId = await ensureDriveSubfolder({
        accessToken,
        folderName: subName,
        parentFolderId: courseFolderId,
      });
      existingByName.set(subName, createdId);
    }
  }

  const targetStageSubfolder = getStageDriveSubfolderName(stageNumber);
  if (targetStageSubfolder) {
    const targetStageId =
      existingByName.get(targetStageSubfolder) ||
      (await ensureDriveSubfolder({
        accessToken,
        folderName: targetStageSubfolder,
        parentFolderId: courseFolderId,
      }));
    const stagePath = `${cleanCourse} / ${targetStageSubfolder}`;

    if (
      stageNumber >= 5 &&
      stageNumber <= 10 &&
      typeof weekNumber === 'number' &&
      Number.isFinite(weekNumber) &&
      weekNumber >= 1
    ) {
      const weekFolderName = formatDriveWeekFolderName(weekNumber);
      const weekFolderId = await ensureDriveSubfolder({
        accessToken,
        folderName: weekFolderName,
        parentFolderId: targetStageId,
      });
      return {
        folderId: weekFolderId,
        folderPath: `${stagePath} / ${weekFolderName}`,
        courseFolderId,
        stageFolderId: targetStageId,
      };
    }

    return {
      folderId: targetStageId,
      folderPath: stagePath,
      courseFolderId,
      stageFolderId: targetStageId,
    };
  }

  return { folderId: courseFolderId, folderPath: cleanCourse, courseFolderId };
}

/**
 * Uploads any binary or text file (e.g., .pptx, .pdf, .docx, .txt, .json) to Google Drive inside the target folder.
 * Automatically uses `uploadType=resumable` for payloads > 4 MB and RFC 2387 `multipart/related` for smaller files.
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
  const cleanFolderId = sanitizeDriveId(params.folderId);
  const resolvedSourceMime = mimeType || blob.type || 'application/octet-stream';
  const resolvedTargetMime = targetMimeType || resolvedSourceMime;

  return uploadBlobViaDriveV3({
    accessToken,
    fileName,
    blob,
    sourceMimeType: resolvedSourceMime,
    targetMimeType: resolvedTargetMime,
    folderId: cleanFolderId,
    errorContext: `ไม่สามารถอัปโหลดไฟล์ "${fileName}" ไปยัง Google Drive ได้`,
  });
}

/**
 * Uploads UTF-8 CSV content and converts it directly into a native Google Sheet
 * (`application/vnd.google-apps.spreadsheet`) inside the target Google Drive folder.
 */
export async function uploadCsvAsGoogleSheet(params: {
  accessToken: string;
  title: string;
  csvContent: string;
  folderId?: string | null;
}): Promise<UploadedGoogleDocResult> {
  const { accessToken, title, csvContent } = params;
  const cleanFolderId = sanitizeDriveId(params.folderId);
  const withBom = csvContent.startsWith('\uFEFF') ? csvContent : `\uFEFF${csvContent}`;
  const blob = new Blob([withBom], { type: 'text/csv;charset=utf-8' });

  return uploadBlobViaDriveV3({
    accessToken,
    fileName: title.replace(/\.csv$/i, '').trim() || 'Stage6_Media_Attribution',
    blob,
    sourceMimeType: 'text/csv',
    targetMimeType: 'application/vnd.google-apps.spreadsheet',
    folderId: cleanFolderId,
    errorContext: `ไม่สามารถสร้าง Google Sheet "${title}" บน Google Drive ได้`,
  });
}

/**
 * Exports a Google Docs file from Google Drive directly as a .docx (Word) or .pdf Blob
 * using Drive API v3 `files.export`.
 */
export async function exportGoogleDocAsBlob(params: {
  accessToken: string;
  fileId: string;
  format?: 'docx' | 'pdf';
}): Promise<Blob> {
  assertAuthorizedSpuSession();
  const { accessToken, fileId, format = 'docx' } = params;
  const cleanId = sanitizeDriveId(fileId);
  if (!cleanId) {
    throw new GoogleDriveUploadError('ไม่พบรหัสไฟล์ Google Docs ที่ต้องการดาวน์โหลด', 'UPLOAD_FAILED');
  }

  const mimeType =
    format === 'pdf'
      ? 'application/pdf'
      : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  const exportUrl =
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cleanId)}/export` +
    `?mimeType=${encodeURIComponent(mimeType)}`;

  const res = await fetch(exportUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.ok) {
    return res.blob();
  }

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new GoogleDriveUploadError(
      `สิทธิ์การเชื่อมต่อ Google Drive หมดอายุแล้ว กรุณากด "Sign in with Google (@${REQUIRED_GOOGLE_EMAIL_DOMAIN})" เพื่อเชื่อมต่อใหม่แล้วลองดาวน์โหลดอีกครั้ง`,
      'UNAUTHENTICATED',
      401
    );
  }

  const apiErr = await extractDriveApiErrorMessage(res);
  if (res.status === 404) {
    throw new GoogleDriveUploadError(
      `ไม่พบไฟล์ Google Docs รหัส ${cleanId} บน Google Drive (อาจถูกลบหรือย้ายออกไปแล้ว)`,
      'FOLDER_NOT_FOUND',
      404
    );
  }
  if (res.status === 403) {
    throw new GoogleDriveUploadError(
      `ไม่มีสิทธิ์ดาวน์โหลดไฟล์จาก Google Drive (${apiErr || '403 Forbidden'})`,
      'FORBIDDEN',
      403
    );
  }

  throw new GoogleDriveUploadError(
    `ไม่สามารถดาวน์โหลดไฟล์จาก Google Docs ได้ (${res.status}): ${apiErr || 'ไม่ทราบสาเหตุ'}`,
    'UPLOAD_FAILED',
    res.status
  );
}

