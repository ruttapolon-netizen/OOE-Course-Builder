import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  CloLoSloAlignmentRow,
  CloLoSloAnalysisData,
  CloLoSloUnlinkedItem,
} from '../src/types/document.ts';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('ไม่พบ GEMINI_API_KEY ในระบบ กรุณาตรวจสอบการตั้งค่า Secrets');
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

function normalizeWhitespace(value: string | undefined | null): string {
  return String(value ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNotFoundValue(val: string | undefined | null): boolean {
  const s = normalizeWhitespace(val);
  return !s || s === 'ไม่พบ' || s === '-';
}

function uniqueOrdered(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const cleaned = normalizeWhitespace(raw);
    if (!cleaned || isNotFoundValue(cleaned)) continue;
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out;
}

function parseJsonResponse<T>(rawText: string | undefined): T {
  let cleaned = (rawText ?? '').trim();
  if (!cleaned) {
    throw new Error('โมเดลไม่ได้ส่งคืนผลการวิเคราะห์');
  }
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    if (startIdx >= 0 && endIdx > startIdx) {
      return JSON.parse(cleaned.slice(startIdx, endIdx + 1)) as T;
    }
    throw new Error('รูปแบบข้อมูล JSON ที่ได้รับจากโมเดลไม่สมบูรณ์');
  }
}

const CLO_LO_SLO_SYSTEM_INSTRUCTION = `คุณเป็นผู้เชี่ยวชาญด้านการออกแบบหลักสูตร การเขียนผลลัพธ์การเรียนรู้ และการวิเคราะห์ความสอดคล้องของผลลัพธ์การเรียนรู้

## เป้าหมาย
วิเคราะห์และจัดทำตารางแสดงความสัมพันธ์ระหว่าง CLO, LO และ SLO จากข้อมูลที่ผู้ใช้ให้ โดยแสดงให้เห็นว่าแต่ละผลลัพธ์เชื่อมโยงกันอย่างไร และมีจุดใดที่ยังไม่สอดคล้องหรือขาดความเชื่อมโยง

## ความหมายของคำย่อ
- CLO: Course Learning Outcomes หรือผลลัพธ์การเรียนรู้ระดับรายวิชา
- LO: Learning Outcomes หรือผลลัพธ์การเรียนรู้ตามความหมายที่ผู้ใช้หรือหลักสูตรกำหนด
- SLO: Student Learning Outcomes หรือผลลัพธ์การเรียนรู้ของผู้เรียน (รวมถึงผลลัพธ์การเรียนรู้ระดับสัปดาห์/ระดับบทเรียนของผู้เรียน หากระบุไว้ในข้อมูลนำเข้า)

หากสถาบันหรือผู้ใช้กำหนดความหมายของ CLO, LO หรือ SLO แตกต่างจากข้างต้น ให้ยึดตามนิยามที่ผู้ใช้ระบุ หากยังไม่มีนิยามและความแตกต่างนั้นอาจทำให้การวิเคราะห์คลาดเคลื่อน ให้ระบุคำถามยืนยันหรือข้อชี้แจงอย่างชัดเจนใน clarificationNotes

## ข้อมูลนำเข้า
หากข้อมูลไม่ครบ ให้ใช้เฉพาะข้อมูลที่มี และระบุช่องว่างที่ต้องการข้อมูลเพิ่มเติม ห้ามสร้างรหัสหรือข้อความผลลัพธ์การเรียนรู้ขึ้นเองเด็ดขาด

## วิธีดำเนินงาน
1. ตรวจสอบนิยามและรายการ CLO, LO และ SLO ที่ผู้ใช้ให้
2. จับคู่ผลลัพธ์ที่มีความสัมพันธ์กัน โดยพิจารณาความสอดคล้องของความรู้ ทักษะ สมรรถนะ หรือพฤติกรรมที่คาดหวัง
3. แยกความสัมพันธ์ที่ชัดเจน ความสัมพันธ์บางส่วน และรายการที่ยังไม่พบความเชื่อมโยง
4. อธิบายเหตุผลของการจับคู่โดยอ้างอิงถ้อยคำจากข้อมูลต้นฉบับ
5. ตรวจสอบว่ามี CLO, LO หรือ SLO รายการใดที่ไม่เชื่อมโยงกับรายการอื่นหรือไม่
6. สรุปข้อสังเกตและเสนอแนวทางปรับปรุง โดยแยกข้อเสนอออกจากข้อมูลต้นฉบับให้ชัดเจน

## หลักเกณฑ์
- รักษารหัสและถ้อยคำต้นฉบับของผลลัพธ์การเรียนรู้ให้ตรงกันทุกแถว (ห้ามเปลี่ยนคำหรือสะกดต่างกันระหว่างแถวของรายการเดียวกัน เพื่อให้แสดงเส้นเชื่อมโยงระหว่างตารางแยก CLO, LO และ SLO ได้อย่างแม่นยำ)
- ห้ามอนุมานความสัมพันธ์โดยไม่มีเหตุผลรองรับ
- อย่าถือว่าคำศัพท์คล้ายกันแปลว่าผลลัพธ์สอดคล้องกันโดยอัตโนมัติ
- หากความสัมพันธ์ไม่ชัดเจน ให้ระบุว่า "ต้องตรวจสอบเพิ่มเติม" แทนการฟันธง
- หากผู้ใช้ให้เกณฑ์ระดับความสัมพันธ์ ให้ใช้เกณฑ์นั้น หากไม่ได้ให้ ให้ใช้ระดับ "สูง / ปานกลาง / ต่ำ / ไม่พบ" และอธิบายความหมายโดยย่อใน scaleLegend
- หากข้อมูลมีข้อขัดแย้งหรือไม่เพียงพอ ให้แจ้งอย่างชัดเจนใน clarificationNotes
- ใช้ภาษาไทยที่ชัดเจน กระชับ และเหมาะกับงานด้านการศึกษา

## รูปแบบผลลัพธ์
1. ตารางความสัมพันธ์ (rows):
   - คอลัมน์: CLO (รหัสและข้อความ) | LO ที่เชื่อมโยง (รหัสและข้อความ) | SLO ที่เชื่อมโยง (รหัสและข้อความ) | ระดับความสัมพันธ์ | เหตุผลประกอบ
   - หนึ่งแถวต่อหนึ่งความสัมพันธ์ที่วิเคราะห์ได้
   - หาก CLO หนึ่งรายการเชื่อมโยงกับหลาย LO หรือ SLO ให้แสดงแยกเป็นหลายแถวเพื่อให้อ่านง่าย
   - หากไม่พบความสัมพันธ์ ให้ระบุ "ไม่พบ" ในช่องที่เกี่ยวข้อง ห้ามปล่อยว่างให้ผู้อ่านเข้าใจว่าเป็นข้อมูลตกหล่น
2. รายการที่ยังไม่เชื่อมโยง (unlinkedItems):
   - แสดง CLO, LO หรือ SLO ที่ไม่พบความเชื่อมโยง พร้อมเหตุผลหรือข้อมูลที่ควรตรวจสอบเพิ่มเติม หากไม่มีให้ส่ง array ว่าง
3. ข้อสังเกตและข้อเสนอแนะ:
   - observations: สรุปจุดที่สอดคล้อง จุดที่ซ้ำซ้อนหรือคลุมเครือจากข้อมูลต้นฉบับ
   - recommendations: ข้อเสนอแนะในการปรับปรุง โดยแยกให้ชัดเจนว่าเป็นข้อเสนอ ไม่ใช่ข้อมูลต้นฉบับ`;

const cloLoSloResponseSchema = {
  type: Type.OBJECT,
  required: [
    'scaleLegend',
    'clarificationNotes',
    'rows',
    'unlinkedItems',
    'observations',
    'recommendations',
  ],
  properties: {
    scaleLegend: {
      type: Type.STRING,
      description:
        'คำอธิบายเกณฑ์ระดับความสัมพันธ์ที่ใช้โดยย่อ เช่น สูง / ปานกลาง / ต่ำ / ไม่พบ (หรือเกณฑ์ตามที่ผู้ใช้กำหนด)',
    },
    clarificationNotes: {
      type: Type.STRING,
      description:
        'หมายเหตุแจ้งช่องว่างของข้อมูล ข้อขัดแย้ง หรือคำถามยืนยันนิยาม (เว้นว่างถ้าข้อมูลครบถ้วนและชัดเจน)',
    },
    rows: {
      type: Type.ARRAY,
      description: 'ตารางความสัมพันธ์ CLO, LO และ SLO (หนึ่งแถวต่อหนึ่งความสัมพันธ์)',
      items: {
        type: Type.OBJECT,
        required: ['clo', 'lo', 'slo', 'relationshipLevel', 'rationale'],
        properties: {
          clo: {
            type: Type.STRING,
            description: 'CLO (รหัสและข้อความต้นฉบับที่ตรงกันทุกแถว หรือ "ไม่พบ")',
          },
          lo: {
            type: Type.STRING,
            description: 'LO ที่เชื่อมโยง (รหัสและข้อความต้นฉบับที่ตรงกันทุกแถว หรือ "ไม่พบ")',
          },
          slo: {
            type: Type.STRING,
            description: 'SLO ที่เชื่อมโยง (รหัสและข้อความต้นฉบับที่ตรงกันทุกแถว หรือ "ไม่พบ")',
          },
          relationshipLevel: {
            type: Type.STRING,
            description: 'ระดับความสัมพันธ์ เช่น สูง, ปานกลาง, ต่ำ, ไม่พบ หรือ ต้องตรวจสอบเพิ่มเติม',
          },
          rationale: {
            type: Type.STRING,
            description: 'เหตุผลประกอบการจับคู่โดยอ้างอิงถ้อยคำจากข้อมูลต้นฉบับ',
          },
        },
      },
    },
    unlinkedItems: {
      type: Type.ARRAY,
      description: 'รายการ CLO, LO หรือ SLO ที่ไม่พบความเชื่อมโยง (หากไม่มีให้ส่งเป็น array ว่าง)',
      items: {
        type: Type.OBJECT,
        required: ['category', 'itemText', 'reason'],
        properties: {
          category: {
            type: Type.STRING,
            description: 'ประเภทผลลัพธ์: CLO, LO หรือ SLO',
          },
          itemText: {
            type: Type.STRING,
            description: 'รหัสและข้อความต้นฉบับของรายการที่ยังไม่เชื่อมโยง',
          },
          reason: {
            type: Type.STRING,
            description: 'เหตุผลหรือข้อมูลที่ควรตรวจสอบเพิ่มเติม',
          },
        },
      },
    },
    observations: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'ข้อสังเกตจากข้อมูลต้นฉบับ (จุดที่สอดคล้อง จุดที่ซ้ำซ้อนหรือคลุมเครือ)',
    },
    recommendations: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'ข้อเสนอแนะในการปรับปรุง (แยกชัดเจนว่าเป็นข้อเสนอ ไม่ใช่ข้อมูลต้นฉบับ)',
    },
  },
};

export interface AnalyzeCloLoSloInput {
  rawInputText: string;
  customDefinitions?: string;
  customScaleCriteria?: string;
}

export async function analyzeCloLoSloAlignment(
  input: AnalyzeCloLoSloInput,
  onStage?: (stage: string) => void
): Promise<CloLoSloAnalysisData> {
  const ai = getAiClient();

  const definitionsSection = input.customDefinitions?.trim()
    ? `\n## นิยามที่สถาบันหรือผู้ใช้กำหนดเพิ่มเติม\n${input.customDefinitions.trim()}\n`
    : '';

  const scaleSection = input.customScaleCriteria?.trim()
    ? `\n## เกณฑ์ระดับความสัมพันธ์ที่ผู้ใช้กำหนด\n${input.customScaleCriteria.trim()}\n`
    : '\n## เกณฑ์ระดับความสัมพันธ์\nใช้เกณฑ์มาตรฐาน: สูง / ปานกลาง / ต่ำ / ไม่พบ (และระบุ "ต้องตรวจสอบเพิ่มเติม" หากความสัมพันธ์ยังไม่ชัดเจน) พร้อมอธิบายความหมายโดยย่อ\n';

  const prompt = `${definitionsSection}${scaleSection}
## ข้อมูลสำหรับวิเคราะห์
${input.rawInputText.trim()}

โปรดวิเคราะห์ข้อมูลข้างต้นตามหลักเกณฑ์ทั้งหมดอย่างเคร่งครัด ห้ามสร้างรหัสหรือข้อความผลลัพธ์การเรียนรู้ที่ไม่มีอยู่ในข้อมูลต้นฉบับ รักษาถ้อยคำต้นฉบับให้ตรงกันทุกแถว และคืนค่าเป็น JSON ตามโครงสร้างที่กำหนด`;

  const attempts: Array<{ model: string; level: ThinkingLevel; label: string; delayMs: number }> = [
    {
      model: PRIMARY_MODEL,
      level: ThinkingLevel.LOW,
      label: 'กำลังตรวจสอบนิยามและจับคู่ความสัมพันธ์ระหว่าง CLO, LO และ SLO...',
      delayMs: 1200,
    },
    {
      model: PRIMARY_MODEL,
      level: ThinkingLevel.LOW,
      label: 'กำลังเชื่อมต่อโมเดลหลักอีกครั้งเพื่อวิเคราะห์ CLO / LO / SLO...',
      delayMs: 1800,
    },
    {
      model: FALLBACK_MODEL,
      level: ThinkingLevel.MEDIUM,
      label: 'กำลังวิเคราะห์ความสัมพันธ์ CLO, LO และ SLO ด้วยโมเดลสำรอง...',
      delayMs: 2000,
    },
    {
      model: FALLBACK_MODEL,
      level: ThinkingLevel.LOW,
      label: 'กำลังลองวิเคราะห์ด้วยโมเดลสำรองอีกครั้ง...',
      delayMs: 0,
    },
  ];

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const { model, level, label, delayMs } = attempts[i];
    onStage?.(label);

    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: CLO_LO_SLO_SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: level },
          responseMimeType: 'application/json',
          responseSchema: cloLoSloResponseSchema,
        },
      });

      const parsed = parseJsonResponse<Partial<CloLoSloAnalysisData>>(response.text);
      const nowIso = new Date().toISOString();

      const rows: CloLoSloAlignmentRow[] = Array.isArray(parsed.rows)
        ? parsed.rows.map((r, idx) => ({
            id: `rel-${Date.now()}-${idx + 1}`,
            clo: normalizeWhitespace(r?.clo) || 'ไม่พบ',
            lo: normalizeWhitespace(r?.lo) || 'ไม่พบ',
            slo: normalizeWhitespace(r?.slo) || 'ไม่พบ',
            relationshipLevel: normalizeWhitespace(r?.relationshipLevel) || 'ต้องตรวจสอบเพิ่มเติม',
            rationale: normalizeWhitespace(r?.rationale),
          }))
        : [];

      const unlinkedItems: CloLoSloUnlinkedItem[] = Array.isArray(parsed.unlinkedItems)
        ? parsed.unlinkedItems
            .filter((item) => item && normalizeWhitespace(item.itemText))
            .map((item, idx) => {
              const rawCat = normalizeWhitespace(item.category).toUpperCase();
              const category: 'CLO' | 'LO' | 'SLO' =
                rawCat === 'LO' || rawCat === 'SLO' ? rawCat : 'CLO';
              return {
                id: `unlinked-${Date.now()}-${idx + 1}`,
                category,
                itemText: normalizeWhitespace(item.itemText),
                reason: normalizeWhitespace(item.reason),
              };
            })
        : [];

      const observations = Array.isArray(parsed.observations)
        ? parsed.observations.map((s) => normalizeWhitespace(s)).filter(Boolean)
        : [];

      const recommendations = Array.isArray(parsed.recommendations)
        ? parsed.recommendations.map((s) => normalizeWhitespace(s)).filter(Boolean)
        : [];

      const cloCatalog = uniqueOrdered([
        ...rows.map((r) => r.clo),
        ...unlinkedItems.filter((u) => u.category === 'CLO').map((u) => u.itemText),
      ]);
      const loCatalog = uniqueOrdered([
        ...rows.map((r) => r.lo),
        ...unlinkedItems.filter((u) => u.category === 'LO').map((u) => u.itemText),
      ]);
      const sloCatalog = uniqueOrdered([
        ...rows.map((r) => r.slo),
        ...unlinkedItems.filter((u) => u.category === 'SLO').map((u) => u.itemText),
      ]);

      return {
        scaleLegend:
          normalizeWhitespace(parsed.scaleLegend) ||
          'สูง: สอดคล้องตรงประเด็นทั้งความรู้ ทักษะ และพฤติกรรมที่คาดหวัง | ปานกลาง: สอดคล้องบางส่วนหรือสนับสนุนทางอ้อม | ต่ำ: เชื่อมโยงเชิงบริบทเล็กน้อย | ไม่พบ: ไม่ปรากฏความเชื่อมโยงจากข้อมูลต้นฉบับ',
        clarificationNotes: String(parsed.clarificationNotes || '').trim(),
        cloCatalog,
        loCatalog,
        sloCatalog,
        rows,
        unlinkedItems,
        observations,
        recommendations,
        analyzedAt: nowIso,
      };
    } catch (err) {
      lastError = err;
      const raw = err instanceof Error ? err.message : String(err);
      console.warn(`[cloLoSloAnalyzer] attempt ${i + 1} (${model}) failed:`, raw.slice(0, 260));
      if (i === attempts.length - 1) {
        throw err;
      }
      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  throw lastError;
}
