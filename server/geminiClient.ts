import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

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

export function formatGeminiErrorMessage(err: unknown, fallbackMessage: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return raw;
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return 'API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เข้าถึง กรุณาตรวจสอบ GEMINI_API_KEY ใน Settings > Secrets';
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return 'โควตาการใช้งาน Gemini API เต็มชั่วคราว กรุณารอสักครู่แล้วลองใหม่อีกครั้ง หรือตรวจสอบ API Key ใน Settings > Secrets';
  }
  if (raw.includes('UNAVAILABLE') || raw.includes('503')) {
    return 'โมเดล AI กำลังมีผู้ใช้งานหนาแน่นชั่วคราว กรุณาลองใหม่อีกครั้งในอีกสักครู่';
  }
  return raw || fallbackMessage;
}
