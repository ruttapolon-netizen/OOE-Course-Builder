import { getGeminiClient } from './geminiClient.ts';
import type {
  AlignmentGapItem,
  AlignmentMatrixRow,
  AlignmentStatus,
  AudienceEvaluateResponse,
  AudienceReviseResponse,
  AudienceSlideDraft,
  IssueSummaryItem,
  LearnerSimulationEntry,
  SlideSimulationResult,
  TargetAudienceProfile,
} from '../src/types/audienceComprehension.ts';

/**
 * System Instruction verbatim from user specification (Section 6).
 * Used for EVERY EVALUATE and REVISE call in this feature.
 */
export const AUDIENCE_COMPREHENSION_SYSTEM_INSTRUCTION = `คุณเป็นผู้ตรวจสอบคุณภาพสื่อการสอนตามแนวคิด Outcome-Based Education (OBE)
เชี่ยวชาญ Instructional Design, Revised Bloom's Taxonomy และ Cognitive Load Theory
และสวมบทบาทเป็นผู้เรียนกลุ่มเป้าหมายได้อย่างสมจริง

[EVALUATE]
- อ่านจากมุมมองผู้เรียนตามพื้นฐานที่กำหนด ห้ามใช้ความรู้ของผู้เชี่ยวชาญมาช่วยตีความ
- ผู้เรียน C ต้องสะดุดเมื่อเจอศัพท์เฉพาะที่ไม่มีคำอธิบาย ประโยคยาวซ้อนกัน หรือการข้ามขั้นตอน
- ระบุระดับ Bloom จากสิ่งที่สไลด์ทำให้ผู้เรียนทำได้จริง ไม่ใช่จากชื่อหัวข้อ
- ให้คะแนนตามจริง ห้ามให้คะแนนสูงเพื่อให้ผ่านเกณฑ์

[REVISE]
- ใช้ภาษาตรงกับระดับผู้เรียน และอธิบายศัพท์เฉพาะเมื่อใช้ครั้งแรก
- 1 สไลด์มี 1 แนวคิดหลัก ข้อความบนสไลด์ไม่เกิน 6 บรรทัด และไม่เกินประมาณ 12 คำต่อบรรทัด
- เรียงจากสิ่งที่ผู้เรียนรู้อยู่แล้วไปสู่สิ่งใหม่ และใช้ตัวอย่างใกล้ตัวในบริบทไทย
- ถ้าผลลัพธ์กำหนด Bloom สูงกว่าเนื้อหา ให้เพิ่มคำถามหรือกิจกรรมที่พาผู้เรียนไปถึงระดับนั้น
- เพิ่มสไลด์ใหม่สำหรับ gaps และตั้ง is_new = true
- ย้ายรายละเอียดยาวไปไว้ใน speaker_notes
- ห้ามเพิ่มข้อเท็จจริงหรือตัวเลขใหม่ที่ไม่มีแหล่งอ้างอิง ถ้าจำเป็นต้องเพิ่ม ให้ตั้ง needs_verification = true
- ห้ามเปลี่ยนความหมายของ LO, CLO และ SLO และห้ามตัดเนื้อหาที่ผลลัพธ์กำหนดไว้
- ทำตามข้อเสนอแนะเพิ่มเติมของผู้ใช้ก่อนกฎทั่วไป ยกเว้นข้อห้าม

ตอบเป็น JSON ตาม schema เท่านั้น เขียนข้อความทั้งหมดเป็นภาษาไทย`;

const EVALUATE_SIMULATION_ITEM_SCHEMA = {
  type: 'object',
  required: ['slide_no', 'slide_title', 'learners'],
  properties: {
    slide_no: { type: 'integer' },
    slide_title: { type: 'string' },
    learners: {
      type: 'array',
      items: {
        type: 'object',
        required: [
          'id',
          'understood_as',
          'confusing_points',
          'questions',
          'misconceptions',
          'score',
        ],
        properties: {
          id: { type: 'string', enum: ['A', 'B', 'C'] },
          understood_as: { type: 'string' },
          confusing_points: { type: 'array', items: { type: 'string' } },
          questions: { type: 'array', items: { type: 'string' } },
          misconceptions: { type: 'array', items: { type: 'string' } },
          score: { type: 'number' },
        },
      },
    },
  },
};

const EVALUATE_ALIGNMENT_ITEM_SCHEMA = {
  type: 'object',
  required: [
    'slide_no',
    'key_idea',
    'lo',
    'clo',
    'slo',
    'bloom_slide',
    'bloom_required',
    'status',
    'note',
  ],
  properties: {
    slide_no: { type: 'integer' },
    key_idea: { type: 'string' },
    lo: { type: 'array', items: { type: 'string' } },
    clo: { type: 'array', items: { type: 'string' } },
    slo: { type: 'array', items: { type: 'string' } },
    bloom_slide: { type: 'string' },
    bloom_required: { type: 'string' },
    status: { type: 'string', enum: ['aligned', 'bloom_mismatch', 'irrelevant'] },
    note: { type: 'string' },
  },
};

const EVALUATE_GAP_ITEM_SCHEMA = {
  type: 'object',
  required: ['outcome_type', 'outcome', 'reason'],
  properties: {
    outcome_type: { type: 'string', enum: ['LO', 'CLO', 'SLO'] },
    outcome: { type: 'string' },
    reason: { type: 'string' },
  },
};

const EVALUATE_ISSUE_ITEM_SCHEMA = {
  type: 'object',
  required: ['priority', 'slide_no', 'issue'],
  properties: {
    priority: { type: 'string', enum: ['high', 'medium', 'low'] },
    slide_no: { type: 'integer' },
    issue: { type: 'string' },
  },
};

export const EVALUATE_FULL_SCHEMA = {
  type: 'object',
  required: ['simulation', 'alignment', 'gaps', 'issues_summary'],
  properties: {
    simulation: { type: 'array', items: EVALUATE_SIMULATION_ITEM_SCHEMA },
    alignment: { type: 'array', items: EVALUATE_ALIGNMENT_ITEM_SCHEMA },
    gaps: { type: 'array', items: EVALUATE_GAP_ITEM_SCHEMA },
    issues_summary: { type: 'array', items: EVALUATE_ISSUE_ITEM_SCHEMA },
  },
};

const EVALUATE_SIMULATION_ONLY_SCHEMA = {
  type: 'object',
  required: ['simulation'],
  properties: {
    simulation: { type: 'array', items: EVALUATE_SIMULATION_ITEM_SCHEMA },
  },
};

const EVALUATE_ALIGNMENT_ONLY_SCHEMA = {
  type: 'object',
  required: ['alignment', 'gaps', 'issues_summary'],
  properties: {
    alignment: { type: 'array', items: EVALUATE_ALIGNMENT_ITEM_SCHEMA },
    gaps: { type: 'array', items: EVALUATE_GAP_ITEM_SCHEMA },
    issues_summary: { type: 'array', items: EVALUATE_ISSUE_ITEM_SCHEMA },
  },
};

export const REVISE_SCHEMA = {
  type: 'object',
  required: ['revised_slides', 'decisions_for_instructor'],
  properties: {
    revised_slides: {
      type: 'array',
      items: {
        type: 'object',
        required: [
          'slide_no',
          'title',
          'on_slide_text',
          'speaker_notes',
          'changes',
          'is_new',
          'needs_verification',
        ],
        properties: {
          slide_no: { type: 'integer' },
          title: { type: 'string' },
          on_slide_text: { type: 'array', items: { type: 'string' } },
          speaker_notes: { type: 'string' },
          changes: {
            type: 'array',
            items: {
              type: 'object',
              required: ['what', 'why'],
              properties: {
                what: { type: 'string' },
                why: { type: 'string' },
              },
            },
          },
          is_new: { type: 'boolean' },
          needs_verification: { type: 'boolean' },
        },
      },
    },
    decisions_for_instructor: { type: 'array', items: { type: 'string' } },
  },
};

const PDF_SLIDE_EXTRACT_SCHEMA = {
  type: 'object',
  required: ['slides'],
  properties: {
    slides: {
      type: 'array',
      items: {
        type: 'object',
        required: ['slide_no', 'title', 'on_slide_text', 'speaker_notes'],
        properties: {
          slide_no: { type: 'integer' },
          title: { type: 'string' },
          on_slide_text: { type: 'array', items: { type: 'string' } },
          speaker_notes: { type: 'string' },
        },
      },
    },
  },
};

// Free-tier-compatible Gemini 4 model cascade (user declined paid API key flow)
const AUDIENCE_MODEL_CASCADE: ReadonlyArray<{
  model: string;
  thinkingLevel: 'medium' | 'low' | 'minimal';
}> = [
  { model: 'gemini-helium', thinkingLevel: 'low' },
  { model: 'gemini-4-hydrogen', thinkingLevel: 'low' },
  { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
];

const CHUNK_SIZE = 15;

function parseJsonStrictly<T>(rawText: string | undefined): T {
  if (!rawText || !rawText.trim()) {
    throw new Error('โมเดลไม่ได้ส่งคืนข้อมูล JSON');
  }
  let cleaned = rawText.trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    cleaned = fenced[1].trim();
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const startObj = cleaned.indexOf('{');
    const endObj = cleaned.lastIndexOf('}');
    if (startObj !== -1 && endObj > startObj) {
      return JSON.parse(cleaned.slice(startObj, endObj + 1)) as T;
    }
    throw new SyntaxError('ไม่สามารถแปลงผลลัพธ์ JSON จาก Gemini ได้');
  }
}

/**
 * Calls Gemini Interactions API with structured JSON schema and automatic retry (at least 1 retry
 * on failure or invalid JSON, plus fallback across models if needed).
 */
async function callAudienceGeminiJson<T>(params: {
  input: string | Array<Record<string, unknown>>;
  systemInstruction: string;
  schema: Record<string, unknown>;
  logTag: string;
  timeoutMs?: number;
}): Promise<{ data: T; modelUsed: string }> {
  const ai = getGeminiClient();
  const timeoutMs = params.timeoutMs ?? 180_000;
  let lastError: unknown;

  // Build plan: primary model + 1 automatic retry on primary, then fallback models
  const attempts: Array<{ model: string; thinkingLevel: 'medium' | 'low' | 'minimal'; label: string }> = [
    { ...AUDIENCE_MODEL_CASCADE[0], label: 'primary-1' },
    { ...AUDIENCE_MODEL_CASCADE[0], label: 'primary-retry' },
    { ...AUDIENCE_MODEL_CASCADE[1], label: 'fallback-1' },
    { ...AUDIENCE_MODEL_CASCADE[2], label: 'fallback-2' },
  ];

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    try {
      const apiPromise = ai.interactions.create({
        model: attempt.model,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        input: params.input as any,
        system_instruction: params.systemInstruction,
        store: false,
        generation_config: {
          thinking_level: attempt.thinkingLevel,
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: params.schema,
        },
      });

      const interaction = await new Promise<Awaited<typeof apiPromise>>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`ETIMEDOUT: การเรียก ${attempt.model} ใช้เวลานานเกินกำหนด`)),
          timeoutMs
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
      });

      const parsed = parseJsonStrictly<T>(interaction.output_text);
      return { data: parsed, modelUsed: attempt.model };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[${params.logTag}] attempt ${i + 1}/${attempts.length} (${attempt.model}) failed:`, msg.slice(0, 220));
      if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('GEMINI_API_KEY')) {
        throw err;
      }
      if (i < attempts.length - 1) {
        await new Promise((r) => setTimeout(r, 700));
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('ไม่สามารถเรียกใช้ Gemini API ได้');
}

function formatAudienceBlock(audience: TargetAudienceProfile): string {
  return [
    `- ระดับชั้น/ชั้นปี: ${audience.gradeOrYear}`,
    `- สาขา: ${audience.major}`,
    `- ความรู้พื้นฐานเดิม: ${audience.priorKnowledge}`,
    `- ทักษะภาษา: ${audience.languageSkill}`,
    audience.additionalNotes?.trim() ? `- หมายเหตุเพิ่มเติม: ${audience.additionalNotes.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function formatOutcomesBlock(clos: string[], los: string[], slos: string[]): string {
  const fmt = (title: string, items: string[]) =>
    `${title}:\n${items.length > 0 ? items.map((x, i) => `${i + 1}. ${x}`).join('\n') : '(ไม่มี)'}`;
  return [
    fmt('CLO (Course Learning Outcomes)', clos),
    fmt('LO (Lesson Learning Outcomes)', los),
    fmt('SLO (Student/Session Learning Outcomes)', slos),
  ].join('\n\n');
}

function formatSlidesBlock(slides: AudienceSlideDraft[]): string {
  return slides
    .map((s) => {
      const bullets = (s.on_slide_text || []).map((t) => `  - ${t}`).join('\n');
      const notes = s.speaker_notes?.trim() ? `\n  บันทึกผู้สอน: ${s.speaker_notes.trim()}` : '';
      return `สไลด์ที่ ${s.slide_no}: ${s.title}\n${bullets}${notes}`;
    })
    .join('\n\n---\n\n');
}

function normalizeSimulation(rawSim: SlideSimulationResult[] | undefined, slides: AudienceSlideDraft[]): SlideSimulationResult[] {
  const byNo = new Map<number, SlideSimulationResult>();
  for (const item of Array.isArray(rawSim) ? rawSim : []) {
    const no = Number(item.slide_no);
    if (!Number.isFinite(no)) continue;
    const rawLearners = Array.isArray(item.learners) ? item.learners : [];
    const learnersById = new Map<'A' | 'B' | 'C', LearnerSimulationEntry>();
    for (const l of rawLearners) {
      const id = l.id === 'A' || l.id === 'B' || l.id === 'C' ? l.id : null;
      if (!id) continue;
      const numericScore = Number(l.score);
      learnersById.set(id, {
        id,
        understood_as: String(l.understood_as || '').trim(),
        confusing_points: Array.isArray(l.confusing_points)
          ? l.confusing_points.map((x) => String(x || '').trim()).filter(Boolean)
          : [],
        questions: Array.isArray(l.questions)
          ? l.questions.map((x) => String(x || '').trim()).filter(Boolean)
          : [],
        misconceptions: Array.isArray(l.misconceptions)
          ? l.misconceptions.map((x) => String(x || '').trim()).filter(Boolean)
          : [],
        score: Number.isFinite(numericScore) ? Math.min(5, Math.max(1, Math.round(numericScore * 10) / 10)) : 3,
      });
    }
    const orderedLearners: LearnerSimulationEntry[] = (['A', 'B', 'C'] as const).map(
      (id) =>
        learnersById.get(id) || {
          id,
          understood_as: 'ยังไม่ได้รับคำอธิบายจากระบบจำลอง',
          confusing_points: [],
          questions: [],
          misconceptions: [],
          score: 3,
        }
    );
    byNo.set(no, {
      slide_no: no,
      slide_title: String(item.slide_title || '').trim(),
      learners: orderedLearners,
    });
  }

  return slides.map((s) => {
    const found = byNo.get(s.slide_no);
    if (found) {
      return {
        ...found,
        slide_title: found.slide_title || s.title,
      };
    }
    return {
      slide_no: s.slide_no,
      slide_title: s.title,
      learners: (['A', 'B', 'C'] as const).map((id) => ({
        id,
        understood_as: 'ไม่สามารถจำลองการอ่านของสไลด์นี้ได้ครบถ้วน',
        confusing_points: ['ขาดข้อมูลจำลองผู้เรียน'],
        questions: [],
        misconceptions: [],
        score: 2,
      })),
    };
  });
}

function normalizeAlignment(
  rawAlign: AlignmentMatrixRow[] | undefined,
  slides: AudienceSlideDraft[]
): AlignmentMatrixRow[] {
  const byNo = new Map<number, AlignmentMatrixRow>();
  for (const row of Array.isArray(rawAlign) ? rawAlign : []) {
    const no = Number(row.slide_no);
    if (!Number.isFinite(no)) continue;
    const status: AlignmentStatus =
      row.status === 'aligned' || row.status === 'bloom_mismatch' || row.status === 'irrelevant'
        ? row.status
        : 'aligned';
    byNo.set(no, {
      slide_no: no,
      key_idea: String(row.key_idea || '').trim(),
      lo: Array.isArray(row.lo) ? row.lo.map((x) => String(x || '').trim()).filter(Boolean) : [],
      clo: Array.isArray(row.clo) ? row.clo.map((x) => String(x || '').trim()).filter(Boolean) : [],
      slo: Array.isArray(row.slo) ? row.slo.map((x) => String(x || '').trim()).filter(Boolean) : [],
      bloom_slide: String(row.bloom_slide || '-').trim(),
      bloom_required: String(row.bloom_required || '-').trim(),
      status,
      note: String(row.note || '').trim(),
    });
  }

  return slides.map((s) => {
    const found = byNo.get(s.slide_no);
    if (found) return found;
    return {
      slide_no: s.slide_no,
      key_idea: s.title,
      lo: [],
      clo: [],
      slo: [],
      bloom_slide: '-',
      bloom_required: '-',
      status: 'irrelevant',
      note: 'ไม่พบการเชื่อมโยงกับผลลัพธ์การเรียนรู้',
    };
  });
}

function normalizeGaps(rawGaps: AlignmentGapItem[] | undefined): AlignmentGapItem[] {
  if (!Array.isArray(rawGaps)) return [];
  return rawGaps
    .filter((g) => g && String(g.outcome || '').trim())
    .map((g) => ({
      outcome_type:
        g.outcome_type === 'LO' || g.outcome_type === 'CLO' || g.outcome_type === 'SLO'
          ? g.outcome_type
          : 'LO',
      outcome: String(g.outcome || '').trim(),
      reason: String(g.reason || '').trim(),
    }));
}

function normalizeIssues(rawIssues: IssueSummaryItem[] | undefined): IssueSummaryItem[] {
  if (!Array.isArray(rawIssues)) return [];
  return rawIssues
    .filter((it) => it && String(it.issue || '').trim())
    .map((it) => ({
      priority:
        it.priority === 'high' || it.priority === 'medium' || it.priority === 'low'
          ? it.priority
          : 'medium',
      slide_no: Number.isFinite(Number(it.slide_no)) ? Number(it.slide_no) : 0,
      issue: String(it.issue || '').trim(),
    }));
}

/**
 * Extracts slides from an uploaded PDF via inline base64 document block before evaluation.
 */
export async function extractSlidesFromPdfForAudienceCheck(params: {
  pdfBase64: string;
  fileName: string;
}): Promise<{ slides: AudienceSlideDraft[]; modelUsed: string }> {
  const prompt = `อ่านไฟล์ PDF ชื่อ "${params.fileName}" ที่แนบมานี้ แล้วแยกข้อความออกเป็นรายสไลด์ทีละหน้าตามลำดับจริง
สำหรับแต่ละสไลด์ให้ระบุ:
- slide_no: หมายเลขสไลด์ (เริ่มจาก 1)
- title: หัวข้อหลักของสไลด์
- on_slide_text: อาร์เรย์ข้อความหรือประเด็นที่ปรากฏบนสไลด์นั้น (ทีละบรรทัด/ประเด็น)
- speaker_notes: บันทึกผู้สอนหรือรายละเอียดประกอบเพิ่มเติม (ถ้าไม่มีให้ใส่สตริงว่าง "")

ตอบเป็น JSON ตาม schema เท่านั้น`;

  const { data, modelUsed } = await callAudienceGeminiJson<{
    slides: Array<{
      slide_no: number;
      title: string;
      on_slide_text: string[];
      speaker_notes: string;
    }>;
  }>({
    input: [
      {
        type: 'document',
        mime_type: 'application/pdf',
        data: params.pdfBase64,
      },
      {
        type: 'text',
        text: prompt,
      },
    ],
    systemInstruction:
      'คุณเป็นผู้เชี่ยวชาญการถอดข้อความจากสไลด์ PDF อย่างแม่นยำ คงข้อความต้นฉบับครบถ้วนเป็นรายสไลด์และตอบเป็น JSON ตาม schema เท่านั้น',
    schema: PDF_SLIDE_EXTRACT_SCHEMA,
    logTag: 'stage6-audience-pdf',
  });

  const slides: AudienceSlideDraft[] = (Array.isArray(data?.slides) ? data.slides : []).map(
    (s, idx) => ({
      slide_no: idx + 1,
      title: String(s.title || `สไลด์ที่ ${idx + 1}`).trim(),
      on_slide_text: Array.isArray(s.on_slide_text)
        ? s.on_slide_text.map((x) => String(x || '').trim()).filter(Boolean)
        : [],
      speaker_notes: String(s.speaker_notes || '').trim(),
      is_new: false,
      needs_verification: false,
    })
  );

  if (slides.length === 0) {
    throw new Error('ไม่สามารถแยกข้อความสไลด์ออกจากไฟล์ PDF นี้ได้ กรุณาตรวจสอบไฟล์หรือลองวางข้อความเอง');
  }

  return { slides, modelUsed };
}

/**
 * [EVALUATE] Full-deck evaluation (automatically splits into chunks of ≤15 slides when slides.length > 15,
 * merges learner simulations, then evaluates whole-deck Alignment Matrix + gaps).
 * NOTE: Never receives any prior round's evaluation so re-evaluation is completely unbiased.
 */
export async function evaluateSlidesForAudience(params: {
  audience: TargetAudienceProfile;
  clos: string[];
  los: string[];
  slos: string[];
  slides: AudienceSlideDraft[];
}): Promise<{ evaluation: AudienceEvaluateResponse; modelUsed: string }> {
  const { audience, clos, los, slos, slides } = params;
  const numberedSlides = slides.map((s, idx) => ({ ...s, slide_no: idx + 1 }));

  if (numberedSlides.length <= CHUNK_SIZE) {
    const prompt = `[โหมด: EVALUATE — จำลองผู้เรียนกลุ่มเป้าหมายและตรวจความสอดคล้อง LO/CLO/SLO]

ข้อมูลกลุ่มเป้าหมาย:
${formatAudienceBlock(audience)}

ผู้เรียนจำลอง 3 คนที่ต้องสวมบทบาทอ่านทีละสไลด์:
- ผู้เรียน A: พื้นฐานดี เรียนรู้เร็ว แต่อาจตั้งคำถามเชิงลึกหรือจับความคลุมเครือได้
- ผู้เรียน B: พื้นฐานระดับกลาง (ตัวแทนคนส่วนใหญ่ของชั้นเรียน)
- ผู้เรียน C: พื้นฐานอ่อน สะดุดง่ายเมื่อเจอศัพท์เฉพาะที่ไม่อธิบาย ประโยคยาวซ้อน หรือข้ามขั้นตอน

ผลลัพธ์การเรียนรู้ที่กำหนด:
${formatOutcomesBlock(clos, los, slos)}

เนื้อหาสไลด์ทั้งหมด (${numberedSlides.length} หน้า):
${formatSlidesBlock(numberedSlides)}

คำสั่ง:
1. ให้ผู้เรียนจำลองทั้ง 3 คน (A, B, C) อ่านทีละสไลด์ครบทุกหน้า (1 ถึง ${numberedSlides.length}) พร้อมบันทึก think-aloud:
   - understood_as: เริ่มด้วย "ฉันเข้าใจว่าสไลด์นี้บอกว่า..."
   - confusing_points: จุดที่ไม่เข้าใจหรืออ่านยาก (ถ้าไม่มีให้ส่งอาร์เรย์ว่าง [])
   - questions: คำถามที่น่าจะสงสัย (ถ้าไม่มีให้ส่ง [])
   - misconceptions: ความเข้าใจผิดที่อาจเกิดขึ้น (ถ้าไม่มีให้ส่ง [])
   - score: คะแนนความเข้าใจ 1 ถึง 5 (ให้ตามจริง ห้ามให้สูงเพื่อให้ผ่านเกณฑ์)
2. สร้าง alignment ครบทุกสไลด์ (1 ถึง ${numberedSlides.length}) ระบุ key_idea, lo, clo, slo, bloom_slide (จากสิ่งที่สไลด์ทำให้ทำได้จริง), bloom_required, status ("aligned" | "bloom_mismatch" | "irrelevant"), และ note
3. ระบุ gaps สำหรับ LO, CLO หรือ SLO ข้อใดก็ตามที่ยังไม่มีสไลด์รองรับอย่างแท้จริง (ถ้าครบทั้งหมดให้ส่ง [])
4. สรุป issues_summary เรียงลำดับความสำคัญ (high/medium/low)`;

    const { data, modelUsed } = await callAudienceGeminiJson<AudienceEvaluateResponse>({
      input: prompt,
      systemInstruction: AUDIENCE_COMPREHENSION_SYSTEM_INSTRUCTION,
      schema: EVALUATE_FULL_SCHEMA,
      logTag: 'stage6-audience-evaluate',
      timeoutMs: 180_000,
    });

    return {
      evaluation: {
        simulation: normalizeSimulation(data.simulation, numberedSlides),
        alignment: normalizeAlignment(data.alignment, numberedSlides),
        gaps: normalizeGaps(data.gaps),
        issues_summary: normalizeIssues(data.issues_summary),
      },
      modelUsed,
    };
  }

  // > 15 slides: Split simulation into chunks of max 15 slides, merge simulation, then evaluate full alignment
  const mergedSimulations: SlideSimulationResult[] = [];
  let lastModelUsed = AUDIENCE_MODEL_CASCADE[0].model;

  for (let start = 0; start < numberedSlides.length; start += CHUNK_SIZE) {
    const chunk = numberedSlides.slice(start, start + CHUNK_SIZE);
    const chunkPrompt = `[โหมด: EVALUATE — จำลองผู้เรียนกลุ่มเป้าหมาย (ชุดสไลด์ที่ ${chunk[0].slide_no}–${chunk[chunk.length - 1].slide_no} จากทั้งหมด ${numberedSlides.length} หน้า)]

ข้อมูลกลุ่มเป้าหมาย:
${formatAudienceBlock(audience)}

ผู้เรียนจำลอง 3 คน:
- ผู้เรียน A: พื้นฐานดี
- ผู้เรียน B: พื้นฐานระดับกลาง (คนส่วนใหญ่ของชั้นเรียน)
- ผู้เรียน C: พื้นฐานอ่อน

เนื้อหาสไลด์ในช่วงนี้:
${formatSlidesBlock(chunk)}

คำสั่ง:
ให้ผู้เรียน A, B, C อ่านทีละสไลด์ในชุดนี้ (slide_no ${chunk[0].slide_no} ถึง ${chunk[chunk.length - 1].slide_no}) แล้วบันทึก think-aloud (understood_as, confusing_points, questions, misconceptions, score 1–5) ให้ครบทุกหน้าตามจริง`;

    const chunkRes = await callAudienceGeminiJson<{ simulation: SlideSimulationResult[] }>({
      input: chunkPrompt,
      systemInstruction: AUDIENCE_COMPREHENSION_SYSTEM_INSTRUCTION,
      schema: EVALUATE_SIMULATION_ONLY_SCHEMA,
      logTag: `stage6-audience-eval-chunk-${start + 1}`,
      timeoutMs: 180_000,
    });
    lastModelUsed = chunkRes.modelUsed;
    mergedSimulations.push(...normalizeSimulation(chunkRes.data.simulation, chunk));
  }

  const alignPrompt = `[โหมด: EVALUATE — ตรวจ Alignment Matrix และ Gaps ทั้งชุด (${numberedSlides.length} สไลด์)]

ข้อมูลกลุ่มเป้าหมาย:
${formatAudienceBlock(audience)}

ผลลัพธ์การเรียนรู้ที่กำหนด:
${formatOutcomesBlock(clos, los, slos)}

สรุปเนื้อหาสไลด์ทั้งชุดและคะแนนจำลองผู้เรียน:
${numberedSlides
  .map((s) => {
    const sim = mergedSimulations.find((m) => m.slide_no === s.slide_no);
    const scoreStr = sim
      ? sim.learners.map((l) => `${l.id}=${l.score}`).join(', ')
      : '';
    return `สไลด์ที่ ${s.slide_no} (${scoreStr}): ${s.title}\n  - ${(s.on_slide_text || []).join(' | ')}${
      s.speaker_notes ? `\n  บันทึกผู้สอน: ${s.speaker_notes.slice(0, 260)}` : ''
    }`;
  })
  .join('\n\n')}

คำสั่ง:
1. สร้าง alignment ครบทุกสไลด์ (1 ถึง ${numberedSlides.length}) โดยระบุ key_idea, lo, clo, slo, bloom_slide (จากสิ่งที่สไลด์ทำให้ทำได้จริง), bloom_required, status ("aligned" | "bloom_mismatch" | "irrelevant"), note
2. ระบุ gaps สำหรับ LO/CLO/SLO ที่ยังไม่มีสไลด์รองรับครบถ้วน
3. สรุป issues_summary เรียงตาม priority (high/medium/low)`;

  const alignRes = await callAudienceGeminiJson<{
    alignment: AlignmentMatrixRow[];
    gaps: AlignmentGapItem[];
    issues_summary: IssueSummaryItem[];
  }>({
    input: alignPrompt,
    systemInstruction: AUDIENCE_COMPREHENSION_SYSTEM_INSTRUCTION,
    schema: EVALUATE_ALIGNMENT_ONLY_SCHEMA,
    logTag: 'stage6-audience-eval-align',
    timeoutMs: 120_000,
  });

  return {
    evaluation: {
      simulation: mergedSimulations,
      alignment: normalizeAlignment(alignRes.data.alignment, numberedSlides),
      gaps: normalizeGaps(alignRes.data.gaps),
      issues_summary: normalizeIssues(alignRes.data.issues_summary),
    },
    modelUsed: alignRes.modelUsed || lastModelUsed,
  };
}

/**
 * Targeted re-evaluation for a single revised slide + full-deck Alignment Matrix check.
 * Used when clicking the per-slide "🔄 แก้ไขปรับตามกลุ่มเป้าหมาย" button.
 */
export async function evaluateSingleSlideAndDeckAlignment(params: {
  audience: TargetAudienceProfile;
  clos: string[];
  los: string[];
  slos: string[];
  slides: AudienceSlideDraft[];
  targetSlideNo: number;
  existingSimulation: SlideSimulationResult[];
}): Promise<{ evaluation: AudienceEvaluateResponse; modelUsed: string }> {
  const { audience, clos, los, slos, slides, targetSlideNo, existingSimulation } = params;
  const numberedSlides = slides.map((s, idx) => ({ ...s, slide_no: idx + 1 }));
  const targetSlide = numberedSlides.find((s) => s.slide_no === targetSlideNo);
  if (!targetSlide) {
    throw new Error(`ไม่พบสไลด์หมายเลข ${targetSlideNo}`);
  }

  // 1. Evaluate ONLY the revised slide (fresh, unbiased)
  const simPrompt = `[โหมด: EVALUATE — ตรวจซ้ำเฉพาะสไลด์ที่ ${targetSlide.slide_no} โดยไม่มีอคติ]

ข้อมูลกลุ่มเป้าหมาย:
${formatAudienceBlock(audience)}

ผู้เรียนจำลอง 3 คน: A (พื้นฐานดี), B (พื้นฐานกลาง), C (พื้นฐานอ่อน)

เนื้อหาสไลด์ที่ต้องการตรวจซ้ำ:
${formatSlidesBlock([targetSlide])}

คำสั่ง:
ให้ผู้เรียน A, B, C อ่านเฉพาะสไลด์ที่ ${targetSlide.slide_no} นี้ใหม่ทั้งหมด แล้วบันทึก think-aloud (understood_as, confusing_points, questions, misconceptions, score 1–5) ตามจริง`;

  const simRes = await callAudienceGeminiJson<{ simulation: SlideSimulationResult[] }>({
    input: simPrompt,
    systemInstruction: AUDIENCE_COMPREHENSION_SYSTEM_INSTRUCTION,
    schema: EVALUATE_SIMULATION_ONLY_SCHEMA,
    logTag: `stage6-audience-eval-single-${targetSlide.slide_no}`,
    timeoutMs: 90_000,
  });

  const normalizedTargetSim = normalizeSimulation(simRes.data.simulation, [targetSlide])[0];

  // Merge updated slide simulation into existing deck simulations
  const existingByNo = new Map(existingSimulation.map((s) => [s.slide_no, s]));
  const mergedSimulation: SlideSimulationResult[] = numberedSlides.map((s) => {
    if (s.slide_no === targetSlide.slide_no) return normalizedTargetSim;
    return (
      existingByNo.get(s.slide_no) || {
        slide_no: s.slide_no,
        slide_title: s.title,
        learners: (['A', 'B', 'C'] as const).map((id) => ({
          id,
          understood_as: `สไลด์ที่ ${s.slide_no}: ${s.title}`,
          confusing_points: [],
          questions: [],
          misconceptions: [],
          score: 4,
        })),
      }
    );
  });

  // 2. Re-check Alignment Matrix for the ENTIRE deck
  const alignPrompt = `[โหมด: EVALUATE — ตรวจ Alignment Matrix และ Gaps ของทั้งชุดอีกครั้งหลังปรับแก้สไลด์ที่ ${targetSlide.slide_no}]

ข้อมูลกลุ่มเป้าหมาย:
${formatAudienceBlock(audience)}

ผลลัพธ์การเรียนรู้ที่กำหนด:
${formatOutcomesBlock(clos, los, slos)}

เนื้อหาสไลด์ทั้งชุด (${numberedSlides.length} หน้า):
${formatSlidesBlock(numberedSlides)}

คำสั่ง:
ตรวจ Alignment Matrix ของทุกสไลด์ (1 ถึง ${numberedSlides.length}) ระบุ gaps ที่ยังขาด และสรุป issues_summary ทั้งชุด`;

  const alignRes = await callAudienceGeminiJson<{
    alignment: AlignmentMatrixRow[];
    gaps: AlignmentGapItem[];
    issues_summary: IssueSummaryItem[];
  }>({
    input: alignPrompt,
    systemInstruction: AUDIENCE_COMPREHENSION_SYSTEM_INSTRUCTION,
    schema: EVALUATE_ALIGNMENT_ONLY_SCHEMA,
    logTag: 'stage6-audience-eval-single-align',
    timeoutMs: 110_000,
  });

  return {
    evaluation: {
      simulation: mergedSimulation,
      alignment: normalizeAlignment(alignRes.data.alignment, numberedSlides),
      gaps: normalizeGaps(alignRes.data.gaps),
      issues_summary: normalizeIssues(alignRes.data.issues_summary),
    },
    modelUsed: alignRes.modelUsed || simRes.modelUsed,
  };
}

/**
 * [REVISE] Full-deck or single-slide revision guided by Step 1 evaluation + optional user feedback.
 */
export async function reviseSlidesForAudience(params: {
  audience: TargetAudienceProfile;
  clos: string[];
  los: string[];
  slos: string[];
  slides: AudienceSlideDraft[];
  evaluation: AudienceEvaluateResponse;
  remainingIssues?: string[];
  additionalFeedback?: string;
  alreadyPassed?: boolean;
  targetSlideNo?: number;
}): Promise<{ revision: AudienceReviseResponse; modelUsed: string }> {
  const {
    audience,
    clos,
    los,
    slos,
    slides,
    evaluation,
    remainingIssues = [],
    additionalFeedback,
    alreadyPassed = false,
    targetSlideNo,
  } = params;

  const numberedSlides = slides.map((s, idx) => ({ ...s, slide_no: idx + 1 }));
  const isSingleSlide = Boolean(targetSlideNo && targetSlideNo >= 1 && targetSlideNo <= numberedSlides.length);

  const feedbackBlock = additionalFeedback?.trim()
    ? `\nข้อเสนอแนะเพิ่มเติมจากผู้สอน (สำคัญสูงสุด — ต้องทำตามก่อนกฎทั่วไป ยกเว้นข้อห้าม):\n"${additionalFeedback.trim()}"\n`
    : '';

  const elevationBlock = alreadyPassed
    ? `\nหมายเหตุสำคัญ: เนื้อหาฉบับปัจจุบันผ่านเกณฑ์ทุกข้อแล้ว แต่ผู้สอนต้องการปรับให้ดียิ่งขึ้นอีกระดับ (เช่น ยกตัวอย่างที่จับต้องได้มากขึ้นในบริบทไทย เพิ่มคำถามชวนคิด หรือทำให้ผู้เรียน C เข้าใจง่ายและเห็นภาพชัดกว่าเดิม) โดยต้องคงคุณภาพให้ผ่านเกณฑ์ทั้ง 6 ข้อต่อไป ห้ามทำให้คะแนนลดลงหรือเกิด misconceptions ใหม่\n`
    : '';

  let prompt = '';
  if (isSingleSlide && targetSlideNo) {
    const targetSlide = numberedSlides[targetSlideNo - 1];
    const targetSim = evaluation.simulation.find((s) => s.slide_no === targetSlideNo);
    const targetAlign = evaluation.alignment.find((a) => a.slide_no === targetSlideNo);

    prompt = `[โหมด: REVISE — ปรับแก้เฉพาะสไลด์ที่ ${targetSlideNo}]

ข้อมูลกลุ่มเป้าหมาย:
${formatAudienceBlock(audience)}
${feedbackBlock}${elevationBlock}
ผลลัพธ์การเรียนรู้ที่กำหนด:
${formatOutcomesBlock(clos, los, slos)}

บริบทหัวข้อสไลด์ข้างเคียง:
${numberedSlides
  .map((s) => `- สไลด์ที่ ${s.slide_no}: ${s.title}${s.slide_no === targetSlideNo ? '  <-- [สไลด์ที่ต้องปรับแก้]' : ''}`)
  .join('\n')}

เนื้อหาปัจจุบันของสไลด์ที่ ${targetSlideNo}:
${formatSlidesBlock([targetSlide])}

ผลการประเมินปัจจุบันของสไลด์ที่ ${targetSlideNo}:
${JSON.stringify({ simulation: targetSim, alignment: targetAlign, gaps: evaluation.gaps }, null, 2)}

คำสั่ง:
ปรับแก้เฉพาะสไลด์ที่ ${targetSlideNo} ให้ดีที่สุดสำหรับกลุ่มเป้าหมาย ส่งคืนใน revised_slides เพียง 1 รายการ (slide_no = ${targetSlideNo}) พร้อมระบุ changes (what, why), is_new = false, needs_verification ตามจริง และ decisions_for_instructor หากมีประเด็นที่ผู้สอนควรตัดสินใจ`;
  } else {
    prompt = `[โหมด: REVISE — ปรับแก้เนื้อหาสไลด์ทั้งชุดให้กลุ่มเป้าหมายเข้าใจมากที่สุด]

ข้อมูลกลุ่มเป้าหมาย:
${formatAudienceBlock(audience)}
${feedbackBlock}${elevationBlock}
ผลลัพธ์การเรียนรู้ที่กำหนด:
${formatOutcomesBlock(clos, los, slos)}

เนื้อหาสไลด์ฉบับปัจจุบัน (${numberedSlides.length} หน้า):
${formatSlidesBlock(numberedSlides)}

ผลการประเมินจากขั้นที่ 1 (จำลองผู้เรียน A/B/C + Alignment + Gaps + Issues):
${JSON.stringify(evaluation, null, 2)}

${remainingIssues.length > 0 ? `ปัญหาที่ยังไม่ผ่านเกณฑ์และต้องแก้ไขให้หมด:\n${remainingIssues.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n` : ''}
คำสั่ง:
1. ปรับแก้ทุกปัญหาที่พบในทุกสไลด์ โดยเฉพาะจุดที่ผู้เรียน B/C สะดุด, misconceptions ทุกจุด, bloom_mismatch ทุกหน้า และ gaps ทุกข้อ
2. คงกติกา: 1 สไลด์มี 1 แนวคิดหลัก, on_slide_text ไม่เกิน 6 บรรทัด บรรทัดละไม่เกิน ~12 คำ, ย้ายรายละเอียดยาวไปไว้ใน speaker_notes, อธิบายศัพท์เฉพาะเมื่อใช้ครั้งแรก, ใช้ตัวอย่างใกล้ตัวในบริบทไทย
3. ถ้ามี gaps ให้เพิ่มสไลด์ใหม่รองรับและตั้ง is_new = true
4. ห้ามแต่งข้อเท็จจริงหรือตัวเลขใหม่โดยไม่มีแหล่งอ้างอิง ถ้าจำเป็นต้องใส่ให้ตั้ง needs_verification = true
5. สำหรับแต่ละสไลด์ที่แก้ไข ให้ระบุ changes: [{ what, why }] อย่างชัดเจน (ถ้าสไลด์ใดไม่ได้แก้ให้ส่ง changes: [])
6. ระบุ decisions_for_instructor สำหรับประเด็นที่อาจารย์ควรพิจารณาเพิ่มเติม`;
  }

  const { data, modelUsed } = await callAudienceGeminiJson<AudienceReviseResponse>({
    input: prompt,
    systemInstruction: AUDIENCE_COMPREHENSION_SYSTEM_INSTRUCTION,
    schema: REVISE_SCHEMA,
    logTag: isSingleSlide ? `stage6-audience-revise-single-${targetSlideNo}` : 'stage6-audience-revise',
    timeoutMs: 180_000,
  });

  const rawRevised = Array.isArray(data?.revised_slides) ? data.revised_slides : [];
  if (rawRevised.length === 0) {
    throw new Error('AI ไม่ได้ส่งคืนเนื้อหาสไลด์ฉบับปรับแก้ กรุณาลองใหม่อีกครั้ง');
  }

  let finalSlides: AudienceSlideDraft[];
  if (isSingleSlide && targetSlideNo) {
    const rev = rawRevised[0];
    const orig = numberedSlides[targetSlideNo - 1];
    const updatedSlide: AudienceSlideDraft = {
      slide_no: targetSlideNo,
      title: String(rev.title || orig.title).trim(),
      on_slide_text: Array.isArray(rev.on_slide_text)
        ? rev.on_slide_text.map((x) => String(x || '').trim()).filter(Boolean)
        : orig.on_slide_text,
      speaker_notes: String(rev.speaker_notes ?? orig.speaker_notes ?? '').trim(),
      changes: Array.isArray(rev.changes)
        ? rev.changes
            .map((c) => ({ what: String(c?.what || '').trim(), why: String(c?.why || '').trim() }))
            .filter((c) => c.what || c.why)
        : [],
      is_new: Boolean(orig.is_new),
      needs_verification: Boolean(rev.needs_verification),
      sourceSlideId: orig.sourceSlideId,
    };

    finalSlides = numberedSlides.map((s, idx) =>
      idx === targetSlideNo - 1 ? updatedSlide : { ...s, changes: [] }
    );
  } else {
    finalSlides = rawRevised.map((rev, idx) => {
      const isNew = Boolean(rev.is_new);
      const orig = !isNew ? numberedSlides[idx] : undefined;
      return {
        slide_no: idx + 1,
        title: String(rev.title || orig?.title || `สไลด์ที่ ${idx + 1}`).trim(),
        on_slide_text: Array.isArray(rev.on_slide_text)
          ? rev.on_slide_text.map((x) => String(x || '').trim()).filter(Boolean)
          : [],
        speaker_notes: String(rev.speaker_notes || '').trim(),
        changes: Array.isArray(rev.changes)
          ? rev.changes
              .map((c) => ({ what: String(c?.what || '').trim(), why: String(c?.why || '').trim() }))
              .filter((c) => c.what || c.why)
          : [],
        is_new: isNew,
        needs_verification: Boolean(rev.needs_verification),
        sourceSlideId: orig?.sourceSlideId,
      };
    });
  }

  return {
    revision: {
      revised_slides: finalSlides,
      decisions_for_instructor: Array.isArray(data?.decisions_for_instructor)
        ? data.decisions_for_instructor.map((x) => String(x || '').trim()).filter(Boolean)
        : [],
    },
    modelUsed,
  };
}
