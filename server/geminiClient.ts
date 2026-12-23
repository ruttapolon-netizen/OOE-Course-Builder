import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel, type GenerateContentParameters, type GenerateContentResponse } from '@google/genai';

dotenv.config();

const PLACEHOLDER_KEYS = new Set([
  'MY_GEMINI_API_KEY',
  'YOUR_GEMINI_API_KEY',
  'GEMINI_API_KEY',
  'REPLACE_ME',
]);

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  let trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Resolves the server-side Gemini API key from environment variables.
 * Checks GEMINI_API_KEY first, then GOOGLE_API_KEY and API_KEY as fallbacks
 * for Cloud Run / container environments.
 */
export function getGeminiApiKey(): string {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY,
  ];
  for (const candidate of candidates) {
    const cleaned = cleanEnvValue(candidate);
    if (cleaned && !PLACEHOLDER_KEYS.has(cleaned)) {
      return cleaned;
    }
  }
  return '';
}

export function hasGeminiApiKey(): boolean {
  return Boolean(getGeminiApiKey());
}

/**
 * Shared server-side GoogleGenAI client factory with required AI Studio telemetry header.
 */
export function getGeminiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      'ไม่พบ GEMINI_API_KEY ในระบบ กรุณาตรวจสอบและผูกคีย์ GEMINI_API_KEY ในเมนู Settings > Secrets (หรือ Environment Variables ของ Cloud Run) แล้ว Deploy ใหม่อีกครั้ง'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ModelCascadeEntry {
  model: string;
  level: ThinkingLevel;
  label: string;
}

export const RESILIENT_MODEL_CASCADE: ReadonlyArray<ModelCascadeEntry> = [
  { model: 'gemini-4-hydrogen', level: ThinkingLevel.LOW, label: 'โมเดลหลัก' },
  { model: 'gemini-3.6-flash', level: ThinkingLevel.LOW, label: 'โมเดล Flash 3.6' },
  { model: 'gemini-3.5-flash', level: ThinkingLevel.LOW, label: 'โมเดล Flash 3.5' },
  { model: 'gemini-3.5-flash-lite', level: ThinkingLevel.LOW, label: 'โมเดล Flash Lite 3.5' },
  { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.LOW, label: 'โมเดลสำรอง Flash Lite 3.1' },
  { model: 'gemini-3.8-flash', level: ThinkingLevel.LOW, label: 'โมเดล Flash 3.8' },
  { model: 'gemini-3.7-flash', level: ThinkingLevel.LOW, label: 'โมเดล Flash 3.7' },
];

// Dedicated Stage 6 model cascades that prioritize high-quota Free Tier models
// (gemini-helium & gemini-3.5-flash-lite) and avoid hitting gemini-3.6-flash's 20 RPD Free Tier ceiling.
export const STAGE6_SLIDE_MODEL_CASCADE: ReadonlyArray<ModelCascadeEntry> = [
  { model: 'gemini-helium', level: ThinkingLevel.LOW, label: 'Gemini Helium (หลัก)' },
  { model: 'gemini-3.5-flash-lite', level: ThinkingLevel.MINIMAL, label: 'Gemini Flash Lite 3.5' },
  { model: 'gemini-4-hydrogen', level: ThinkingLevel.LOW, label: 'Gemini 4 Hydrogen' },
  { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.LOW, label: 'Gemini Flash Lite 3.1' },
  { model: 'gemini-3.8-flash', level: ThinkingLevel.LOW, label: 'Gemini Flash 3.8' },
  { model: 'gemini-3.7-flash', level: ThinkingLevel.LOW, label: 'Gemini Flash 3.7' },
  { model: 'gemini-3.5-flash', level: ThinkingLevel.LOW, label: 'Gemini Flash 3.5' },
  { model: 'gemini-3.6-flash', level: ThinkingLevel.LOW, label: 'Gemini Flash 3.6 (สำรอง)' },
];

export const STAGE6_READABILITY_MODEL_CASCADE: ReadonlyArray<ModelCascadeEntry> = [
  { model: 'gemini-3.5-flash-lite', level: ThinkingLevel.MINIMAL, label: 'Gemini Flash Lite 3.5' },
  { model: 'gemini-helium', level: ThinkingLevel.LOW, label: 'Gemini Helium' },
  { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.LOW, label: 'Gemini Flash Lite 3.1' },
  { model: 'gemini-4-hydrogen', level: ThinkingLevel.LOW, label: 'Gemini 4 Hydrogen' },
  { model: 'gemini-3.8-flash', level: ThinkingLevel.LOW, label: 'Gemini Flash 3.8' },
  { model: 'gemini-3.7-flash', level: ThinkingLevel.LOW, label: 'Gemini Flash 3.7' },
  { model: 'gemini-3.5-flash', level: ThinkingLevel.LOW, label: 'Gemini Flash 3.5' },
  { model: 'gemini-3.6-flash', level: ThinkingLevel.LOW, label: 'Gemini Flash 3.6 (สำรอง)' },
];

// Temporary in-memory cooldown per (model, search) so exhausted/overloaded models
// do not stall every batch in multi-step extractions.
const modelCooldownUntil = new Map<string, number>();

function cooldownKey(model: string, enableSearch: boolean): string {
  return `${model}:${enableSearch ? 'search' : 'std'}`;
}

function isModelInCooldown(model: string, enableSearch: boolean): boolean {
  const until = modelCooldownUntil.get(cooldownKey(model, enableSearch));
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(cooldownKey(model, enableSearch));
    return false;
  }
  return true;
}

function markModelSuccess(model: string, enableSearch: boolean): void {
  modelCooldownUntil.delete(cooldownKey(model, enableSearch));
}

function getErrorRawMessage(err: unknown): string {
  if (!err) return '';
  if (err instanceof Error) {
    const status = (err as { status?: number }).status;
    return status ? `[${status}] ${err.message}` : err.message;
  }
  return String(err);
}

export function isAuthOrInvalidKeyError(err: unknown): boolean {
  const raw = getErrorRawMessage(err);
  return (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('403') ||
    raw.includes('GEMINI_API_KEY')
  );
}

export function isRetryableGeminiError(err: unknown): boolean {
  if (isAuthOrInvalidKeyError(err)) return false;
  if (err instanceof SyntaxError) return true;
  const raw = getErrorRawMessage(err);
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('404') ||
    raw.includes('NOT_FOUND') ||
    raw.includes('500') ||
    raw.includes('502') ||
    raw.includes('504') ||
    raw.includes('INTERNAL') ||
    raw.includes('ECONNRESET') ||
    raw.includes('ETIMEDOUT') ||
    raw.includes('EAI_AGAIN') ||
    raw.includes('fetch failed') ||
    raw.includes('JSON') ||
    raw.includes('Unexpected token') ||
    raw.includes('Unterminated') ||
    raw.includes('โมเดลไม่ได้ส่งคืน') ||
    raw.includes('ไม่สามารถแปลงผลลัพธ์ JSON')
  );
}

function isDailyQuotaExhaustedError(raw: string): boolean {
  return (
    raw.includes('PerDay') ||
    raw.includes('per day') ||
    raw.includes('GenerateRequestsPerDay') ||
    raw.includes('free_tier_requests')
  );
}

function parseRetryDelayMs(raw: string): number | null {
  const hms = raw.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(\d+(?:\.\d+)?)s/i);
  if (hms) {
    const hours = Number(hms[1] || 0);
    const mins = Number(hms[2] || 0);
    const secs = Number(hms[3] || 0);
    const totalMs = Math.round((hours * 3600 + mins * 60 + secs) * 1000);
    if (totalMs > 0) return totalMs;
  }
  const jsonDelay = raw.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  if (jsonDelay) {
    const secs = Number(jsonDelay[1] || 0);
    if (secs > 0) return secs * 1000;
  }
  return null;
}

function recordModelFailureCooldown(model: string, enableSearch: boolean, err: unknown): void {
  const raw = getErrorRawMessage(err);
  const key = cooldownKey(model, enableSearch);
  if (raw.includes('404') || raw.includes('NOT_FOUND')) {
    modelCooldownUntil.set(key, Date.now() + 60 * 60 * 1000); // 1 hour for unsupported/deprecated model
  } else if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    if (isDailyQuotaExhaustedError(raw)) {
      const parsedMs = parseRetryDelayMs(raw);
      // Skip daily-exhausted models for at least 30 minutes (up to 60 minutes) so we never keep hammering them
      const cooldownMs = Math.min(60 * 60 * 1000, Math.max(30 * 60 * 1000, parsedMs || 45 * 60 * 1000));
      modelCooldownUntil.set(key, Date.now() + cooldownMs);
    } else {
      modelCooldownUntil.set(key, Date.now() + 90 * 1000); // 90s for per-minute rate/quota burst
    }
  } else if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    modelCooldownUntil.set(key, Date.now() + 30 * 1000); // 30s for demand spike
  } else if (raw.includes('ETIMEDOUT')) {
    modelCooldownUntil.set(key, Date.now() + 45 * 1000); // 45s for slow/stalled model
  }
}

export async function generateWithResilientFallback<T>(params: {
  ai: GoogleGenAI;
  contents: GenerateContentParameters['contents'];
  baseConfig?: Omit<NonNullable<GenerateContentParameters['config']>, 'thinkingConfig' | 'tools'>;
  useGoogleSearch?: boolean;
  stageLabel: string;
  onStage?: (stage: string) => void;
  logTag?: string;
  preferredThinkingLevel?: ThinkingLevel;
  attemptTimeoutMs?: number;
  modelCascade?: ReadonlyArray<ModelCascadeEntry>;
  parseResponse: (response: GenerateContentResponse) => T;
}): Promise<T> {
  const {
    ai,
    contents,
    baseConfig,
    useGoogleSearch = false,
    stageLabel,
    onStage,
    logTag = 'gemini',
    preferredThinkingLevel,
    attemptTimeoutMs,
    modelCascade,
    parseResponse,
  } = params;

  const activeCascade =
    modelCascade && modelCascade.length > 0 ? modelCascade : RESILIENT_MODEL_CASCADE;
  const usingCustomCascade = Boolean(modelCascade && modelCascade.length > 0);

  interface AttemptPlan {
    model: string;
    level: ThinkingLevel;
    enableSearch: boolean;
    stageText: string;
    delayAfterFailMs: number;
  }

  const buildAttemptList = (): AttemptPlan[] => {
    const plans: AttemptPlan[] = [];

    if (useGoogleSearch) {
      for (const item of activeCascade.slice(0, 4)) {
        if (!isModelInCooldown(item.model, true)) {
          plans.push({
            model: item.model,
            level: preferredThinkingLevel ?? item.level,
            enableSearch: true,
            stageText: `${stageLabel} (สืบค้นข้อมูลจริงร่วมกับ Google Search)`,
            delayAfterFailMs: 400,
          });
        }
      }
    }

    const healthyStandard = activeCascade.filter((item) => !isModelInCooldown(item.model, false));
    const cooledStandard = activeCascade.filter((item) => isModelInCooldown(item.model, false));
    const orderedStandard = healthyStandard.length > 0 ? healthyStandard : activeCascade;

    orderedStandard.forEach((item, idx) => {
      plans.push({
        model: item.model,
        level: preferredThinkingLevel ?? item.level,
        enableSearch: false,
        stageText:
          idx === 0 && !useGoogleSearch
            ? stageLabel
            : `${stageLabel} (สลับใช้ ${item.label})...`,
        delayAfterFailMs: idx < orderedStandard.length - 1 ? 500 : 1800,
      });
    });

    if (usingCustomCascade) {
      // For custom cascades (Stage 6), never append legacy hardcoded gemini-3.6-flash retries
      // that would re-trigger daily 20-RPD errors. Only try one brief retry on the top 2 healthy models.
      const quickRetryModels = healthyStandard.slice(0, 2);
      quickRetryModels.forEach((item, idx) => {
        plans.push({
          model: item.model,
          level: preferredThinkingLevel ?? item.level,
          enableSearch: false,
          stageText:
            idx === 0
              ? `${stageLabel} (รอจังหวะเชื่อมต่อ ${item.label} ใหม่สักครู่)...`
              : `${stageLabel} (ลองเชื่อมต่อ ${item.label} อีกครั้ง)...`,
          delayAfterFailMs: idx === 0 ? 2200 : 0,
        });
      });
    } else if (healthyStandard.length > 0 && cooledStandard.length > 0) {
      // If some models were skipped due to earlier cooldown, keep the top flash ones as a delayed final safety pass
      for (const item of activeCascade.slice(1, 5)) {
        if (isModelInCooldown(item.model, false)) {
          plans.push({
            model: item.model,
            level: item.level,
            enableSearch: false,
            stageText: `${stageLabel} (ลองเชื่อมต่อ ${item.label} อีกครั้ง)...`,
            delayAfterFailMs: 2200,
          });
        }
      }
    } else {
      // Extra backoff retry on the two most stable Flash models if all models experienced a brief spike
      plans.push(
        {
          model: 'gemini-3.6-flash',
          level: ThinkingLevel.LOW,
          enableSearch: false,
          stageText: `${stageLabel} (รอจังหวะเชื่อมต่อใหม่สักครู่)...`,
          delayAfterFailMs: 2500,
        },
        {
          model: 'gemini-3.5-flash',
          level: ThinkingLevel.LOW,
          enableSearch: false,
          stageText: `${stageLabel} (ลองเชื่อมต่อครั้งสุดท้าย)...`,
          delayAfterFailMs: 0,
        }
      );
    }

    return plans;
  };

  const plans = buildAttemptList();
  let lastError: unknown;

  for (let i = 0; i < plans.length; i++) {
    const plan = plans[i];
    onStage?.(plan.stageText);

    const runSingle = async (includeThinking: boolean): Promise<T> => {
      const apiPromise = ai.models.generateContent({
        model: plan.model,
        contents,
        config: {
          ...baseConfig,
          ...(includeThinking ? { thinkingConfig: { thinkingLevel: plan.level } } : {}),
          ...(plan.enableSearch ? { tools: [{ googleSearch: {} }] } : {}),
        },
      });
      const response =
        attemptTimeoutMs && attemptTimeoutMs > 0
          ? await new Promise<GenerateContentResponse>((resolve, reject) => {
              const timer = setTimeout(
                () =>
                  reject(
                    new Error(
                      `ETIMEDOUT: โมเดล ${plan.model} ใช้เวลาตอบกลับนานเกิน ${Math.round(attemptTimeoutMs / 1000)} วินาที`
                    )
                  ),
                attemptTimeoutMs
              );
              apiPromise.then(
                (val) => {
                  clearTimeout(timer);
                  resolve(val);
                },
                (err) => {
                  clearTimeout(timer);
                  reject(err);
                }
              );
            })
          : await apiPromise;
      return parseResponse(response);
    };

    try {
      const result = await runSingle(true);
      markModelSuccess(plan.model, plan.enableSearch);
      return result;
    } catch (err) {
      const raw = getErrorRawMessage(err);
      // If a model rejects thinkingConfig with 400, immediately retry without thinkingConfig
      if (raw.includes('400') && raw.toLowerCase().includes('thinking')) {
        try {
          const result = await runSingle(false);
          markModelSuccess(plan.model, plan.enableSearch);
          return result;
        } catch (retryErr) {
          lastError = retryErr;
        }
      } else {
        lastError = err;
      }

      const finalErr = lastError;
      const finalRaw = getErrorRawMessage(finalErr);
      console.warn(
        `[${logTag}] attempt ${i + 1}/${plans.length} (${plan.model}${plan.enableSearch ? '+search' : ''}) failed:`,
        finalRaw.slice(0, 260)
      );

      recordModelFailureCooldown(plan.model, plan.enableSearch, finalErr);

      if (isAuthOrInvalidKeyError(finalErr)) {
        throw finalErr;
      }

      const retryable = plan.enableSearch || isRetryableGeminiError(finalErr);
      if (!retryable || i === plans.length - 1) {
        throw finalErr;
      }

      if (plan.delayAfterFailMs > 0) {
        const jitter = Math.floor(Math.random() * 350);
        await new Promise((resolve) => setTimeout(resolve, plan.delayAfterFailMs + jitter));
      }
    }
  }

  throw lastError;
}

export function formatGeminiErrorMessage(err: unknown, fallbackMessage: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return raw;
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return 'API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เข้าถึง กรุณาตรวจสอบ GEMINI_API_KEY ใน Settings > Secrets';
  }
  if (
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('429') ||
    raw.toLowerCase().includes('quota')
  ) {
    if (isDailyQuotaExhaustedError(raw)) {
      const retryMs = parseRetryDelayMs(raw);
      const waitHint = retryMs
        ? retryMs >= 3600 * 1000
          ? `ประมาณ ${Math.ceil(retryMs / (60 * 1000))} นาที`
          : `ประมาณ ${Math.max(1, Math.ceil(retryMs / (60 * 1000)))} นาที`
        : 'สักครู่';
      return `โควตาการใช้งาน Gemini API แบบฟรี (Free Tier) ประจำวันเต็มชั่วคราว ระบบได้ลองสลับโมเดลสำรองทั้งหมดแล้ว กรุณารอรีเซ็ตโควตา (${waitHint}) แล้วลองใหม่อีกครั้ง หรือเลือกใช้ API Key แบบเปิด Billing ในเมนู Settings > Secrets เพื่อเพิ่มโควตาการใช้งาน`;
    }
    return 'โควตาการใช้งาน Gemini API เต็มชั่วคราว กรุณารอสักครู่แล้วลองใหม่อีกครั้ง หรือเลือกใช้ API Key แบบเปิด Billing ในเมนู Settings > Secrets';
  }
  if (raw.includes('UNAVAILABLE') || raw.includes('503')) {
    return 'โมเดล AI กำลังมีผู้ใช้งานหนาแน่นชั่วคราว กรุณาลองใหม่อีกครั้งในอีกสักครู่';
  }
  return raw || fallbackMessage;
}
