export class ApiHtmlResponseError extends Error {
  status: number;
  retryable: boolean;
  isAuthRedirect: boolean;

  constructor(
    message: string,
    opts: { status: number; retryable: boolean; isAuthRedirect: boolean }
  ) {
    super(message);
    this.name = 'ApiHtmlResponseError';
    this.status = opts.status;
    this.retryable = opts.retryable;
    this.isAuthRedirect = opts.isAuthRedirect;
  }
}

let lastHealthyApiAt = 0;

function isOwnAppHtml(html: string, response: Response): boolean {
  const lower = html.toLowerCase();
  const hasRootDiv = lower.includes('id="root"') || lower.includes("id='root'");
  if (!hasRootDiv) return false;
  if (typeof window === 'undefined' || !response.url) return true;
  try {
    const finalUrl = new URL(response.url, window.location.href);
    return finalUrl.origin === window.location.origin;
  } catch {
    return false;
  }
}

function isLikelyExternalAuthHtml(html: string, response: Response): boolean {
  if (isOwnAppHtml(html, response)) {
    return false;
  }
  const lower = html.toLowerCase();
  const urlLower = (response.url || '').toLowerCase();
  return (
    urlLower.includes('accounts.google.com') ||
    urlLower.includes('servicelogin') ||
    urlLower.includes('/_gcp_iap/') ||
    lower.includes('accounts.google.com/servicelogin') ||
    lower.includes('google sign-in') ||
    lower.includes('sign in - google accounts')
  );
}

function isLikelyTransientProxyStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504 || status === 520 || status === 524;
}

export async function fileToBase64(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('ไม่สามารถอ่านข้อมูลไฟล์เพื่อเตรียมอัปโหลดได้'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => {
      reject(new Error('ไม่สามารถอ่านไฟล์จากเครื่องของคุณได้ กรุณาลองเลือกไฟล์ใหม่อีกครั้ง'));
    };
    reader.readAsDataURL(file);
  });
}

export async function parseApiJsonResponse<T>(
  response: Response,
  fallbackError: string
): Promise<T> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const rawText = await response.text();
  const trimmed = rawText.trim();

  let parsed: unknown = null;
  if (trimmed) {
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      const looksHtml =
        contentType.includes('text/html') ||
        trimmed.startsWith('<!doctype') ||
        trimmed.startsWith('<!DOCTYPE') ||
        trimmed.startsWith('<html') ||
        trimmed.startsWith('<');

      if (looksHtml) {
        if (response.status === 413) {
          throw new Error('ไฟล์หรือข้อมูลที่ส่งมีขนาดใหญ่เกินขีดจำกัด (แนะนำไม่เกิน 20 MB)');
        }
        if (isLikelyTransientProxyStatus(response.status)) {
          throw new ApiHtmlResponseError(
            'เซิร์ฟเวอร์ประมวลผลนานเกินกำหนดหรือกำลังเริ่มต้นใหม่ชั่วคราว (Timeout) กรุณาลองใหม่อีกครั้ง',
            { status: response.status, retryable: true, isAuthRedirect: false }
          );
        }
        if (isLikelyExternalAuthHtml(trimmed, response)) {
          throw new ApiHtmlResponseError(
            'เซสชันการเชื่อมต่อหน้าเว็บหมดอายุ (Proxy ส่งหน้าเข้าสู่ระบบกลับมาแทน JSON) กรุณารีเฟรชหน้าเว็บแล้วลองใหม่อีกครั้ง',
            { status: response.status, retryable: true, isAuthRedirect: true }
          );
        }
        throw new ApiHtmlResponseError(
          `เซิร์ฟเวอร์ API กำลังรีเฟรชการเชื่อมต่อหรือได้รับหน้า HTML แทน JSON (HTTP ${response.status}) กรุณารอสักครู่แล้วลองใหม่อีกครั้ง`,
          { status: response.status, retryable: true, isAuthRedirect: false }
        );
      }

      throw new Error(`รูปแบบข้อมูลตอบกลับไม่ถูกต้อง: ${trimmed.slice(0, 120)}`);
    }
  }

  if (!response.ok) {
    const errMsg =
      typeof parsed === 'object' &&
      parsed !== null &&
      'error' in parsed &&
      typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `${fallbackError} (HTTP ${response.status})`;
    if (isLikelyTransientProxyStatus(response.status)) {
      throw new ApiHtmlResponseError(errMsg, {
        status: response.status,
        retryable: true,
        isAuthRedirect: false,
      });
    }
    throw new Error(errMsg);
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error(fallbackError);
  }

  lastHealthyApiAt = Date.now();
  return parsed as T;
}

function buildApiHeaders(init?: RequestInit): Headers {
  const headers = new Headers(init?.headers || undefined);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }
  return headers;
}

export async function probeApiHealth(): Promise<boolean> {
  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !ct.includes('application/json')) return false;
    const data = (await res.json()) as { ok?: boolean };
    if (data?.ok) {
      lastHealthyApiAt = Date.now();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function ensureApiSessionReady(force = false): Promise<void> {
  const isStale = Date.now() - lastHealthyApiAt > 15_000;
  if (!force && !isStale) return;
  const ok = await probeApiHealth();
  if (!ok) {
    // One quick follow-up GET allows a 302 cookie-refresh redirect to settle before POST
    await new Promise((resolve) => setTimeout(resolve, 400));
    await probeApiHealth();
  }
}

export async function fetchApiJson<T>(
  url: string,
  initOrFactory: RequestInit | (() => RequestInit) | undefined,
  fallbackError: string,
  options?: {
    maxRetries?: number;
    warmSession?: boolean;
    onRetry?: (attempt: number, maxRetries: number) => void;
  }
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 4;
  const retryDelays = [900, 1800, 2800, 4200];
  let lastError: unknown = null;

  const firstInit = typeof initOrFactory === 'function' ? initOrFactory() : initOrFactory;
  const method = (firstInit?.method || 'GET').toUpperCase();
  if (options?.warmSession || method !== 'GET') {
    await ensureApiSessionReady(Boolean(options?.warmSession));
  }

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const init =
      attempt === 0
        ? firstInit
        : typeof initOrFactory === 'function'
          ? initOrFactory()
          : initOrFactory;

    try {
      const response = await fetch(url, {
        ...init,
        credentials: 'include',
        cache: 'no-store',
        headers: buildApiHeaders(init),
      });
      return await parseApiJsonResponse<T>(response, fallbackError);
    } catch (err) {
      lastError = err;
      const isRetryableHtml = err instanceof ApiHtmlResponseError && err.retryable;
      const isNetworkFailure =
        err instanceof TypeError ||
        (err instanceof Error && /failed to fetch|networkerror|load failed/i.test(err.message));

      if ((!isRetryableHtml && !isNetworkFailure) || attempt >= maxRetries) {
        throw err;
      }

      options?.onRetry?.(attempt + 1, maxRetries);
      const waitMs = retryDelays[Math.min(attempt, retryDelays.length - 1)];
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      // Probe GET /api/health to complete any proxy 302 session refresh or wait for server restart
      await ensureApiSessionReady(true);
    }
  }

  throw lastError instanceof Error ? lastError : new Error(fallbackError);
}

export async function pollApiJob<T>(
  jobId: string,
  options: {
    onStageUpdate?: (stage: string) => void;
    fallbackError: string;
    maxPolls?: number;
    intervalMs?: number;
    signal?: AbortSignal;
  }
): Promise<{ data: T; extractedAt: string }> {
  const maxPolls = options.maxPolls ?? 180;
  const intervalMs = options.intervalMs ?? 1200;
  let consecutiveTransientErrors = 0;
  const maxTransientErrors = 6;

  for (let i = 0; i < maxPolls; i++) {
    if (options.signal?.aborted) {
      throw new Error('ผู้ใช้ยกเลิกการประมวลผลแล้ว');
    }
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, intervalMs);
      if (options.signal) {
        const onAbort = () => {
          clearTimeout(timer);
          resolve();
        };
        if (options.signal.aborted) {
          clearTimeout(timer);
          resolve();
        } else {
          options.signal.addEventListener('abort', onAbort, { once: true });
        }
      }
    });
    if (options.signal?.aborted) {
      throw new Error('ผู้ใช้ยกเลิกการประมวลผลแล้ว');
    }
    try {
      const job = await fetchApiJson<{
        status: 'processing' | 'completed' | 'error';
        stage?: string;
        data?: T;
        extractedAt?: string;
        error?: string;
      }>(
        `/api/jobs/${encodeURIComponent(jobId)}`,
        { method: 'GET' },
        options.fallbackError,
        {
          maxRetries: 2,
          onRetry: () => {
            options.onStageUpdate?.('กำลังเชื่อมต่อเซิร์ฟเวอร์อีกครั้ง เพื่อติดตามสถานะงาน...');
          },
        }
      );

      consecutiveTransientErrors = 0;

      if (job.stage) options.onStageUpdate?.(job.stage);
      if (job.status === 'completed' && job.data !== undefined) {
        return {
          data: job.data,
          extractedAt: job.extractedAt || new Date().toISOString(),
        };
      }
      if (job.status === 'error') {
        throw new Error(job.error || 'เกิดข้อผิดพลาดระหว่างประมวลผล');
      }
    } catch (err) {
      const isTransient =
        (err instanceof ApiHtmlResponseError && err.retryable) ||
        err instanceof TypeError ||
        (err instanceof Error && /failed to fetch|networkerror|load failed/i.test(err.message));

      if (isTransient && consecutiveTransientErrors < maxTransientErrors) {
        consecutiveTransientErrors++;
        options.onStageUpdate?.(
          `การเชื่อมต่อสะดุดชั่วคราว กำลังเชื่อมต่อใหม่ (${consecutiveTransientErrors}/${maxTransientErrors})...`
        );
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }
      throw err;
    }
  }

  throw new Error('การประมวลผลใช้เวลานานเกินกำหนด กรุณาลองใหม่อีกครั้ง');
}
