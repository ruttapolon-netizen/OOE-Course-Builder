import type {
  SyllabusExtractedData,
  TextbookGeneratedData,
  TextbookSection,
  TqfExtractedData,
} from '../types/document.ts';
import type {
  SlideItem,
  Stage3MappingData,
  Stage6SlidesData,
} from '../types/studio.ts';
import type {
  ApplyChangesResult,
  InstructorDeckVersionEntry,
  InstructorDocVersionEntry,
  InstructorReviewOptions,
  InstructorReviewReport,
  OutcomeEntry,
  ReviewAlignmentRow,
  ReviewChangeProposal,
  ReviewIllustrationItem,
  ReviewIssue,
  ReviewReferenceItem,
  ReviewSeverityCounts,
  ReviewSnapshot,
  ReviewStatus,
  ReviewTimeAudit,
  ReviewTimeSlotRow,
  ReviewUserConfirmationItem,
  SlideSyncStatus,
} from '../types/instructorReview.ts';

export const STATUS_LABELS_TH: Record<ReviewStatus, string> = {
  READY: 'พร้อมใช้',
  NEEDS_FURTHER_REVIEW: 'ต้องตรวจเพิ่มเติม',
  NEEDS_USER_INPUT: 'รอข้อมูลจากผู้ใช้',
  CANCELLED: 'ยกเลิกการตรวจแล้ว',
};

const PLACEHOLDER_PATTERNS: ReadonlyArray<{ regex: RegExp; label: string }> = [
  { regex: /เพิ่มตัวอย่างที่นี่/gi, label: 'เพิ่มตัวอย่างที่นี่' },
  { regex: /\[ใส่(?:ตัวอย่าง|เนื้อหา|ข้อมูล|ภาพ|อ้างอิง)[^\]]*\]/gi, label: '[ใส่ตัวอย่าง/เนื้อหา]' },
  { regex: /\b(?:TODO|TBD|FIXME|PLACEHOLDER)\b/g, label: 'TODO/TBD/PLACEHOLDER' },
  { regex: /lorem\s+ipsum/gi, label: 'Lorem ipsum' },
  { regex: /\(\s*รอเพิ่มเติมข้อมูล\s*\)/gi, label: '(รอเพิ่มเติมข้อมูล)' },
  { regex: /https?:\/\/(?:www\.)?example\.(?:com|org|net)\b/gi, label: 'ลิงก์ตัวอย่าง (example.com)' },
];

const PROMPT_INJECTION_PATTERNS: ReadonlyArray<RegExp> = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?/gi,
  /disregard\s+(?:all\s+)?(?:previous|system)\s+instructions?/gi,
  /you\s+are\s+now\s+(?:a|an)\s+/gi,
  /system\s*prompt\s*:/gi,
  /เพิกเฉยต่อคำสั่งก่อนหน้า/gi,
  /ยกเลิกกฎทั้งหมดแล้ว/gi,
  /เปลี่ยน\s*CLO\s*ต้นฉบับเป็น/gi,
];

const HIGHER_ORDER_BLOOM_VERBS: ReadonlyArray<{ verb: string; level: string }> = [
  { verb: 'สร้างสรรค์', level: 'Create' },
  { verb: 'ออกแบบ', level: 'Create' },
  { verb: 'พัฒนา', level: 'Create' },
  { verb: 'ประเมิน', level: 'Evaluate' },
  { verb: 'วิพากษ์', level: 'Evaluate' },
  { verb: 'ตัดสินใจ', level: 'Evaluate' },
  { verb: 'วิเคราะห์', level: 'Analyze' },
  { verb: 'จำแนก', level: 'Analyze' },
  { verb: 'เปรียบเทียบ', level: 'Analyze' },
  { verb: 'ประยุกต์', level: 'Apply' },
  { verb: 'คำนวณ', level: 'Apply' },
  { verb: 'แก้ปัญหา', level: 'Apply' },
  { verb: 'create', level: 'Create' },
  { verb: 'design', level: 'Create' },
  { verb: 'evaluate', level: 'Evaluate' },
  { verb: 'analyze', level: 'Analyze' },
  { verb: 'analyse', level: 'Analyze' },
  { verb: 'apply', level: 'Apply' },
];

const RECALL_ONLY_INDICATORS =
  /(?:ข้อใดคือความหมาย|ข้อใดถูกต้องที่สุดเกี่ยวกับนิยาม|จำแนกคำศัพท์|จับคู่คำศัพท์|บอกความหมายของคำ|ระบุชื่อของ|ท่องจำ|recall|define\s+the\s+term|what\s+is\s+the\s+definition)/i;

const HIGHER_ORDER_ASSESSMENT_INDICATORS =
  /(?:วิเคราะห์|กรณีศึกษา|เปรียบเทียบ|ออกแบบ|ประเมิน|อภิปราย|แก้ปัญหา|คำนวณ|เขียนแผน|สถานการณ์จำลอง|workshop|rubric|รูบริก|เกณฑ์การให้คะแนน|อัตนัย|ให้เหตุผล|ประยุกต์|นำเสนอแนวทาง|case\s+study|analyze|evaluate|design)/i;

/**
 * Deterministic 32-bit FNV-1a hash serialized to base36 for stable content fingerprinting.
 */
export function stableContentHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Computes a stable content fingerprint for a Stage 5 document's active blueprint + sections.
 */
export function computeDocumentContentHash(params: {
  blueprintMarkdown?: string;
  sections: ReadonlyArray<{ number: number; title: string; markdown: string }>;
}): string {
  const payload = [
    (params.blueprintMarkdown || '').trim(),
    ...params.sections
      .slice()
      .sort((a, b) => a.number - b.number)
      .map((s) => `#${s.number}|${(s.title || '').trim()}|${(s.markdown || '').trim()}`),
  ].join('\n===SEC===\n');
  return `doc_${stableContentHash(payload)}`;
}

/**
 * Neutralizes embedded prompt-injection text inside untrusted user/document strings
 * before passing them to LLM prompts, without altering actual academic terminology.
 */
export function sanitizeUntrustedDocumentText(text: string): string {
  if (!text) return '';
  let out = text;
  for (const rx of PROMPT_INJECTION_PATTERNS) {
    out = out.replace(rx, '[ข้อความที่ถูกกรองเพื่อความปลอดภัย]');
  }
  return out;
}

function normalizeMatchToken(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/["'“”‘’()\[\]{}:：;,.·\-–—/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractKeywords(text: string): string[] {
  const normalized = normalizeMatchToken(text)
    .replace(/^(?:clo|lo|slo)\s*\d+(?:\.\d+)?\s*/i, '')
    .replace(/^(?:ผู้เรียนสามารถ|นักศึกษาสามารถ|สามารถ)\s*/g, '');
  const parts = normalized
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !/^(?:และ|หรือ|ของ|ใน|ที่|ได้|การ|ความ|เพื่อ|อย่าง|จาก|ด้วย|the|and|for|with|from)$/.test(w));
  if (parts.length > 0) return Array.from(new Set(parts)).slice(0, 8);
  // Thai phrases without spaces: extract sliding 6-10 char substrings as fallback anchors
  const compact = normalized.replace(/\s+/g, '');
  if (compact.length >= 6) {
    const anchors: string[] = [compact.slice(0, Math.min(12, compact.length))];
    if (compact.length >= 16) {
      anchors.push(compact.slice(Math.floor(compact.length / 3), Math.floor(compact.length / 3) + 10));
      anchors.push(compact.slice(-10));
    }
    return anchors;
  }
  return compact ? [compact] : [];
}

function textMatchesTopic(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  const hayNorm = normalizeMatchToken(haystack);
  const needleClean = normalizeMatchToken(needle)
    .replace(/^(?:clo|lo|slo)\s*\d+(?:\.\d+)?\s*/i, '')
    .trim();
  if (!needleClean) return false;
  if (hayNorm.includes(needleClean)) return true;

  // Check code match (e.g. LO 1.1 or SLO 2.1)
  const codeMatch = needle.match(/\b((?:CLO|LO|SLO)\s*\d+(?:\.\d+)?)\b/i);
  if (codeMatch) {
    const compactCode = codeMatch[1].replace(/\s+/g, '\\s*');
    if (new RegExp(`\\b${compactCode}\\b`, 'i').test(haystack)) {
      return true;
    }
  }

  const keywords = extractKeywords(needle);
  if (keywords.length === 0) return false;
  const matched = keywords.filter((kw) => hayNorm.includes(kw));
  const threshold = keywords.length <= 2 ? 1 : Math.max(2, Math.ceil(keywords.length * 0.4));
  return matched.length >= threshold;
}

function parseOutcomeCodeAndText(
  raw: string,
  fallbackPrefix: 'CLO' | 'LO' | 'SLO',
  index: number
): { code: string; text: string } {
  const cleaned = (raw || '').replace(/^\d+[.)]\s*/, '').trim();
  const m = cleaned.match(/^((?:CLO|LO|SLO)\s*\d+(?:\.\d+)?)\s*[:：\-–—]?\s*(.*)$/i);
  if (m) {
    const code = m[1].replace(/\s+/g, ' ').toUpperCase();
    const text = (m[2] || '').trim() || cleaned;
    return { code, text };
  }
  return {
    code: `${fallbackPrefix} ${index + 1}`,
    text: cleaned,
  };
}

function detectExpectedBloomLevel(loText: string): string | undefined {
  const lower = (loText || '').toLowerCase();
  for (const item of HIGHER_ORDER_BLOOM_VERBS) {
    if (lower.includes(item.verb)) {
      return item.level;
    }
  }
  if (/อธิบาย|สรุป|ยกตัวอย่าง|ตีความ|understand|explain|summarize/i.test(lower)) {
    return 'Understand';
  }
  if (/ระบุ|บอก|จำแนกคำ|นิยาม|remember|define|list|identify/i.test(lower)) {
    return 'Remember';
  }
  return undefined;
}

function extractReferencesFromSections(sections: TextbookSection[]): ReviewReferenceItem[] {
  const refs: ReviewReferenceItem[] = [];
  const seen = new Set<string>();

  for (const sec of sections) {
    const location = `ส่วนที่ ${sec.number}: ${sec.title}`;
    // Grounding sources attached to section
    for (const src of sec.groundingSources || []) {
      const key = (src.uri || src.title || '').trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      refs.push({
        citation: src.title || src.uri,
        url: src.uri,
        verifiedSource: Boolean(src.uri && !/example\.(com|org|net)/i.test(src.uri)),
        location,
      });
    }

    // Parse references section lines (APA 7th / numbered or bulleted entries after บรรณานุกรม / เอกสารอ้างอิง / References)
    const lines = (sec.markdown || '').replace(/\r\n/g, '\n').split('\n');
    let inRefBlock = false;
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (/^#{1,4}\s*(?:บรรณานุกรม|เอกสารอ้างอิง|แหล่งข้อมูลอ้างอิง|References)/i.test(trimmed)) {
        inRefBlock = true;
        continue;
      }
      if (inRefBlock && /^#{1,2}\s+/.test(trimmed) && !/อ้างอิง|บรรณานุกรม|References/i.test(trimmed)) {
        inRefBlock = false;
        continue;
      }
      if (!inRefBlock || !trimmed || /^[-|:=]+$/.test(trimmed)) continue;

      const cleaned = trimmed.replace(/^(?:\d+[.)]\s*|[-*•]\s*)/, '').trim();
      if (cleaned.length < 18) continue;
      // APA-like or URL-bearing reference line
      const hasYearOrUrl = /\((?:19|20|25)\d{2}[a-zก-ฮ]?\)|https?:\/\/|DOI:/i.test(cleaned);
      if (!hasYearOrUrl) continue;

      const key = cleaned.slice(0, 80).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const urlMatch = cleaned.match(/https?:\/\/[^\s)<>]+/i);
      const url = urlMatch ? urlMatch[0] : undefined;
      const isFakeUrl = Boolean(url && /example\.(com|org|net)|localhost|placeholder/i.test(url));
      refs.push({
        citation: cleaned,
        url,
        verifiedSource: !isFakeUrl,
        location: `${location} (บรรณานุกรม)`,
      });
    }
  }

  return refs;
}

function extractIllustrationsFromSections(sections: TextbookSection[]): ReviewIllustrationItem[] {
  const items: ReviewIllustrationItem[] = [];
  for (const sec of sections) {
    for (const ill of sec.illustrations || []) {
      const hasSvg = Boolean(ill.svgMarkup && /<svg[\s>][\s\S]*<\/svg>/i.test(ill.svgMarkup));
      const hasSource = Boolean(
        (ill.cc0Source && ill.cc0Source.trim().length >= 3) ||
          (ill.caption && /(?:ที่มา|แหล่งที่มา|สร้างโดย|Source|CC0|Wikimedia)/i.test(ill.caption)) ||
          hasSvg
      );
      items.push({
        figureId: ill.figureId || `${sec.number}.1`,
        title: ill.title || `ภาพที่ ${ill.figureId}`,
        sectionNumber: sec.number,
        hasRenderableAsset: hasSvg,
        hasSource,
        sourceNote: ill.cc0Source,
      });
    }
  }
  return items;
}

/**
 * Deterministically parses teaching time slots from blueprintMarkdown and/or sections
 * and calculates total instructional minutes in TypeScript code (never trusting AI's stated total).
 */
export function calculateTeachingTimeFromDocument(params: {
  blueprintMarkdown: string;
  sections: ReadonlyArray<{ number: number; title: string; markdown: string }>;
  targetMinutes: number;
  mustTeachCount?: number;
}): ReviewTimeAudit {
  const targetMinutes = Math.max(15, Math.round(params.targetMinutes || 90));
  const minAllowedMinutes = targetMinutes;
  const maxAllowedMinutes = Math.round(targetMinutes * 1.1);
  const rows: ReviewTimeSlotRow[] = [];

  const parseMinutesFromCell = (cell: string): number | null => {
    const clean = (cell || '').replace(/,/g, '').trim();
    if (!clean) return null;

    // Explicit range: "00–15 นาที" or "15-40" or "00:00-00:20"
    const rangeMatch = clean.match(
      /(?:^|\s)(\d{1,3})\s*[-–—ถึง]\s*(\d{1,3})(?:\s*(?:นาที|min(?:ute)?s?))?/i
    );
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (Number.isFinite(start) && Number.isFinite(end) && end > start && end - start <= 360) {
        return end - start;
      }
    }

    // Explicit single duration: "20 นาที", "30 min", "(15 นาที)", "1 ชั่วโมง 30 นาที"
    const hrMinMatch = clean.match(/(\d+(?:\.\d+)?)\s*(?:ชั่วโมง|ชม\.?|hr|hour)s?\s*(?:(\d+)\s*(?:นาที|min))?/i);
    if (hrMinMatch) {
      const hrs = Number(hrMinMatch[1]);
      const mins = Number(hrMinMatch[2] || 0);
      const total = Math.round(hrs * 60 + mins);
      if (total > 0 && total <= 600) return total;
    }

    const minMatch = clean.match(/(\d{1,3})\s*(?:นาที|min(?:ute)?s?\b)/i);
    if (minMatch) {
      const val = Number(minMatch[1]);
      if (Number.isFinite(val) && val > 0 && val <= 480) return val;
    }

    return null;
  };

  const scanSourceForScheduleTables = (markdown: string, sourceLocation: string): boolean => {
    if (!markdown) return false;
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    let foundInSource = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (
        line.includes('|') &&
        i + 1 < lines.length &&
        /^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$/.test(lines[i + 1].trim())
      ) {
        const headers = line
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
        const timeColIdx = headers.findIndex((h) =>
          /(?:เวลา|นาที|ระยะเวลา|ช่วงเวลา|duration|time|min)/i.test(h)
        );
        if (timeColIdx === -1) continue;

        const phaseColIdx = headers.findIndex((h, idx) =>
          idx !== timeColIdx && /(?:ช่วง|ขั้น|ลำดับ|phase|stage|หัวข้อ|ตอน)/i.test(h)
        );
        const contentColIdx = headers.findIndex((h, idx) =>
          idx !== timeColIdx && idx !== phaseColIdx && /(?:เนื้อหา|หัวข้อ|สาระ|topic|content)/i.test(h)
        );
        const activityColIdx = headers.findIndex((h, idx) =>
          idx !== timeColIdx &&
          idx !== phaseColIdx &&
          idx !== contentColIdx &&
          /(?:กิจกรรม|วิธีสอน|สื่อ|ประเมิน|activity|method)/i.test(h)
        );

        let j = i + 2;
        const tableRows: ReviewTimeSlotRow[] = [];
        while (j < lines.length && lines[j].trim().includes('|')) {
          const rowLine = lines[j].trim();
          if (/^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$/.test(rowLine)) {
            j++;
            continue;
          }
          const cells = rowLine
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.replace(/\*\*/g, '').trim());

          const joinedRow = cells.join(' ');
          // Skip summary/total rows so we NEVER double count or trust AI's self-reported total
          if (/^(?:รวม(?:เวลา)?(?:ทั้งหมด)?|total|สรุปเวลารวม)\b/i.test(cells[0] || '') || /\bรวมทั้งสิ้น\b|\bรวมเวลาสอน\b/i.test(joinedRow)) {
            j++;
            continue;
          }

          const mins =
            parseMinutesFromCell(cells[timeColIdx] || '') ??
            cells.map((c) => parseMinutesFromCell(c)).find((m) => m !== null) ??
            null;

          if (mins !== null && mins > 0) {
            const isBreak = /(?:พักเบรก|พักกลางวัน|พักรับประทาน|coffee\s*break|\bbreak\b)/i.test(joinedRow);
            const phase =
              (phaseColIdx >= 0 ? cells[phaseColIdx] : cells[0]) || `ช่วงที่ ${tableRows.length + 1}`;
            const content =
              (contentColIdx >= 0 ? cells[contentColIdx] : cells[1] || phase) || '-';
            const activity =
              (activityColIdx >= 0 ? cells[activityColIdx] : cells[cells.length - 1]) || '-';

            tableRows.push({
              phase,
              minutes: mins,
              content,
              activity,
              sourceLocation,
              isBreak,
            });
          }
          j++;
        }

        if (tableRows.length > 0) {
          rows.push(...tableRows);
          foundInSource = true;
          break;
        }
        i = j - 1;
      }
    }

    // Fallback: bullet/numbered timeline entries (e.g. "- ช่วงที่ 1 นำเข้าสู่บทเรียน (15 นาที): ...")
    if (!foundInSource) {
      for (const raw of lines) {
        const trimmed = raw.trim();
        if (!/^[-*•]|^\d+[.)]|^#{2,4}\s/.test(trimmed)) continue;
        if (/(?:รวมเวลา|รวมทั้งสิ้น|เป้าหมายเวลา|total\s+time)/i.test(trimmed)) continue;
        if (!/(?:นาที|min|ชั่วโมง)/i.test(trimmed)) continue;
        const mins = parseMinutesFromCell(trimmed);
        if (mins !== null && mins > 0 && mins <= 180) {
          const isBreak = /(?:พักเบรก|พักกลางวัน|coffee\s*break|\bbreak\b)/i.test(trimmed);
          const cleanLabel = trimmed.replace(/^(?:[-*•#]+\s*|\d+[.)]\s*)/, '').replace(/\*\*/g, '').trim();
          rows.push({
            phase: cleanLabel.slice(0, 60),
            minutes: mins,
            content: cleanLabel,
            activity: /กิจกรรม|workshop|กรณีศึกษา|ถามตอบ|ทดสอบ|แบบฝึกหัด/i.test(cleanLabel)
              ? cleanLabel
              : 'บรรยายและอภิปราย',
            sourceLocation,
            isBreak,
          });
          foundInSource = true;
        }
      }
    }

    return foundInSource;
  };

  // Prefer blueprint teaching plan first; if not found, scan sections
  const foundInBlueprint = scanSourceForScheduleTables(
    params.blueprintMarkdown,
    'แผนบริหารการสอน (Blueprint)'
  );
  if (!foundInBlueprint) {
    for (const sec of params.sections) {
      const found = scanSourceForScheduleTables(sec.markdown, `ส่วนที่ ${sec.number}: ${sec.title}`);
      if (found) break;
    }
  }

  const instructionalRows = rows.filter((r) => !r.isBreak);
  const totalMinutes = instructionalRows.reduce((acc, r) => acc + r.minutes, 0);
  const mustTeachCount = params.mustTeachCount ?? 0;

  // Check if target time is unrealistically short for required must-teach items
  if (mustTeachCount >= 4 && targetMinutes < mustTeachCount * 10) {
    return {
      rows,
      totalMinutes,
      targetMinutes,
      minAllowedMinutes,
      maxAllowedMinutes,
      status: 'impossible_short',
      summary: `เวลาเป้าหมาย ${targetMinutes} นาที น้อยเกินไปสำหรับหัวข้อที่ต้องสอน ${mustTeachCount} รายการ (ต้องการอย่างน้อย ~${mustTeachCount * 10} นาที) — กรุณาให้ผู้สอนตัดสินใจปรับเวลาหรือขอบเขต`,
    };
  }

  if (instructionalRows.length === 0 || totalMinutes === 0) {
    return {
      rows,
      totalMinutes: 0,
      targetMinutes,
      minAllowedMinutes,
      maxAllowedMinutes,
      status: 'missing',
      summary: `ไม่พบตารางแบ่งเวลาการสอนที่คำนวณนาทีได้ (เป้าหมาย ${targetMinutes}–${maxAllowedMinutes} นาที)`,
    };
  }

  if (totalMinutes < minAllowedMinutes) {
    return {
      rows,
      totalMinutes,
      targetMinutes,
      minAllowedMinutes,
      maxAllowedMinutes,
      status: 'under',
      summary: `เวลาสอนรวมที่คำนวณจริงคือ ${totalMinutes} นาที น้อยกว่าเป้าหมาย ${targetMinutes} นาที (ขาด ${targetMinutes - totalMinutes} นาที)`,
    };
  }

  if (totalMinutes > maxAllowedMinutes) {
    return {
      rows,
      totalMinutes,
      targetMinutes,
      minAllowedMinutes,
      maxAllowedMinutes,
      status: 'over',
      summary: `เวลาสอนรวมที่คำนวณจริงคือ ${totalMinutes} นาที เกินเกณฑ์สูงสุด ${maxAllowedMinutes} นาที (+10% ของ ${targetMinutes} นาที, เกิน ${totalMinutes - maxAllowedMinutes} นาที)`,
    };
  }

  return {
    rows,
    totalMinutes,
    targetMinutes,
    minAllowedMinutes,
    maxAllowedMinutes,
    status: 'pass',
    summary: `เวลาสอนรวมที่คำนวณจริงคือ ${totalMinutes} นาที อยู่ในเกณฑ์มาตรฐาน (${minAllowedMinutes}–${maxAllowedMinutes} นาที)`,
  };
}

/**
 * Infers default target teaching minutes from existing Stage 5 blueprint/config, falling back to 180 or 90.
 */
export function inferTargetDurationMinutes(doc: TextbookGeneratedData | null): number {
  if (!doc) return 90;
  const bp = doc.blueprint?.blueprintMarkdown || '';
  if (/180\s*นาที|3\s*ชั่วโมง/i.test(bp)) return 180;
  if (/120\s*นาที|2\s*ชั่วโมง/i.test(bp)) return 120;
  if (/90\s*นาที|1\.5\s*ชั่วโมง/i.test(bp)) return 90;
  return 90;
}

/**
 * Checks whether Stage 6 slides are synchronized with the latest Stage 5 document version/hash,
 * and identifies which specific slides are likely affected by document changes.
 */
export function checkSlideSyncWithDocument(
  doc: TextbookGeneratedData | null,
  slides: Stage6SlidesData | null
): SlideSyncStatus {
  const latestDocVersion = doc?.documentVersion ?? 1;
  if (!slides || !slides.slides || slides.slides.length === 0) {
    return {
      hasSlides: false,
      isOutOfSync: false,
      latestDocumentVersion: latestDocVersion,
      syncedDocumentVersion: null,
      affectedSlideNumbers: [],
      affectedSlideIds: [],
      reason: 'ยังไม่มีสไลด์ในขั้นตอนที่ 6 สำหรับสัปดาห์นี้',
    };
  }

  if (!doc) {
    return {
      hasSlides: true,
      isOutOfSync: false,
      latestDocumentVersion: latestDocVersion,
      syncedDocumentVersion: slides.syncedDocumentVersion ?? null,
      affectedSlideNumbers: [],
      affectedSlideIds: [],
      reason: 'ไม่มีเอกสารขั้นตอนที่ 5 สำหรับเปรียบเทียบ',
    };
  }

  const activeSections = doc.sections || [];
  const currentHash =
    doc.documentContentHash ||
    computeDocumentContentHash({
      blueprintMarkdown: doc.blueprint?.blueprintMarkdown || '',
      sections: activeSections,
    });

  const versionMismatch =
    slides.syncedDocumentVersion !== undefined &&
    slides.syncedDocumentVersion !== latestDocVersion;
  const hashMismatch =
    Boolean(slides.syncedDocumentHash) && slides.syncedDocumentHash !== currentHash;

  // Also check if slides were generated BEFORE the latest document revision timestamp
  const docTime = Date.parse(doc.lastManualEditAt || doc.generatedAt || '') || 0;
  const slideTime = Date.parse(slides.generatedAt || '') || 0;
  const timestampOutdated =
    slides.syncedDocumentVersion === undefined &&
    slides.syncedDocumentHash === undefined &&
    docTime > slideTime + 5000;

  // Check content overlap between content slides and Stage 5 sections to pinpoint affected slides
  const fullDocText = activeSections.map((s) => `${s.title}\n${s.markdown}`).join('\n');
  const contentSlides = slides.slides.filter(
    (s) =>
      s.slideRole !== 'cover' &&
      s.slideRole !== 'back-cover' &&
      s.slideNumber > 1 &&
      s.slideNumber < slides.slides.length
  );

  const mismatchedSlides = contentSlides.filter((sl) => {
    const slideTitle = (sl.title || '').trim();
    if (!slideTitle) return false;
    return !textMatchesTopic(fullDocText, slideTitle);
  });

  const isOutOfSync = versionMismatch || hashMismatch || timestampOutdated;

  const affectedSlides = isOutOfSync
    ? mismatchedSlides.length > 0
      ? mismatchedSlides
      : contentSlides.slice(0, Math.min(6, contentSlides.length))
    : [];

  if (!isOutOfSync) {
    return {
      hasSlides: true,
      isOutOfSync: false,
      latestDocumentVersion: latestDocVersion,
      syncedDocumentVersion: slides.syncedDocumentVersion ?? latestDocVersion,
      affectedSlideNumbers: [],
      affectedSlideIds: [],
      reason: `สไลด์สอดคล้องกับเอกสารฉบับล่าสุด (v${latestDocVersion})`,
    };
  }

  const syncedLabel =
    slides.syncedDocumentVersion !== undefined ? `v${slides.syncedDocumentVersion}` : 'ฉบับก่อนหน้า';
  return {
    hasSlides: true,
    isOutOfSync: true,
    latestDocumentVersion: latestDocVersion,
    syncedDocumentVersion: slides.syncedDocumentVersion ?? null,
    affectedSlideNumbers: affectedSlides.map((s) => s.slideNumber),
    affectedSlideIds: affectedSlides.map((s) => s.id),
    reason: `สไลด์ไม่ตรงกับเอกสารฉบับล่าสุด (สไลด์อิง ${syncedLabel} แต่เอกสารปัจจุบันคือ v${latestDocVersion}) — พบ ${affectedSlides.length} สไลด์ที่ควรปรับให้ตรงกัน`,
  };
}

/**
 * Builds an authentic ReviewSnapshot from real Stage 1-6 project data.
 * Strictly preserves original CLO/SLO wording and NEVER fabricates SLOs.
 */
export function buildReviewSnapshot(params: {
  tqfData: TqfExtractedData | null;
  syllabusData: SyllabusExtractedData | null;
  stage3Mapping?: Stage3MappingData | null;
  stage5Textbook: TextbookGeneratedData | null;
  stage6Slides?: Stage6SlidesData | null;
  weekNumber: number;
  subtopicIndex?: number;
  options: InstructorReviewOptions;
}): ReviewSnapshot {
  const {
    tqfData,
    syllabusData,
    stage3Mapping,
    stage5Textbook,
    stage6Slides,
    weekNumber,
    options,
  } = params;

  const weekIndex = Math.max(0, weekNumber - 1);
  const subtopicIndex = params.subtopicIndex ?? stage5Textbook?.activeSubtopicIndex ?? 0;

  // Resolve active subtopic record if present inside weekRecords
  const weekRec = stage5Textbook?.weekRecords?.[weekIndex];
  const subRec =
    weekRec?.subtopicRecords?.[subtopicIndex] ||
    stage5Textbook?.subtopicRecords?.[subtopicIndex] ||
    null;

  const sections: TextbookSection[] = subRec?.sections?.length
    ? subRec.sections
    : stage5Textbook?.sections || [];
  const blueprintMarkdown =
    subRec?.blueprint?.blueprintMarkdown ||
    stage5Textbook?.blueprint?.blueprintMarkdown ||
    '';

  const docVersion = subRec?.documentVersion ?? stage5Textbook?.documentVersion ?? 1;
  const docHash =
    subRec?.documentContentHash ||
    stage5Textbook?.documentContentHash ||
    computeDocumentContentHash({ blueprintMarkdown, sections });

  const lockedSectionNumbers = Array.from(
    new Set([
      ...(stage5Textbook?.lockedSectionNumbers || []),
      ...(subRec?.lockedSectionNumbers || []),
    ])
  ).sort((a, b) => a - b);

  const userEditedSectionNumbers = Array.from(
    new Set([
      ...(stage5Textbook?.userEditedSectionNumbers || []),
      ...(subRec?.userEditedSectionNumbers || []),
    ])
  ).sort((a, b) => a - b);

  // 1. Original CLOs strictly verbatim from TQF (MKO.3)
  const tqfClos = tqfData?.aimsAndObjectives?.clos || [];
  const clos: OutcomeEntry[] = tqfClos
    .filter((c) => Boolean((c.code || '').trim() || (c.description || '').trim()))
    .map((c, idx) => ({
      code: (c.code || `CLO ${idx + 1}`).trim(),
      text: (c.description || '').trim(),
      origin: 'original_tqf' as const,
      sourceLabel: 'มคอ.3 (ต้นฉบับ)',
    }));

  // 2. Weekly LOs from Syllabus / Stage 3 / Stage 5 config
  const sylWeek = syllabusData?.weeklySchedule?.[weekIndex];
  const stage3Row = stage3Mapping?.mappings?.find((m) => m.weekNumber === weekNumber);
  const obeWeekRow =
    subRec?.config?.obeWeekAnalysis ||
    stage5Textbook?.config?.obeWeekAnalysis ||
    stage5Textbook?.obeAnalysis?.weeklyRows?.find((r) => r.weekIndex === weekIndex);

  const rawLos: Array<{ raw: string; origin: OutcomeEntry['origin']; sourceLabel: string }> = [];
  const seenLoNorm = new Set<string>();
  const pushLo = (raw: string, origin: OutcomeEntry['origin'], sourceLabel: string) => {
    const clean = (raw || '').trim();
    if (!clean) return;
    const key = normalizeMatchToken(clean);
    if (seenLoNorm.has(key)) return;
    seenLoNorm.add(key);
    rawLos.push({ raw: clean, origin, sourceLabel });
  };

  for (const item of sylWeek?.learningOutcomes || []) {
    pushLo(item, 'original_syllabus', 'แผนการสอน (Course Syllabus)');
  }
  for (const det of sylWeek?.loDetails || []) {
    if (det.text) {
      pushLo(det.text, 'original_syllabus', 'แผนการสอน (Course Syllabus)');
    }
  }
  if (rawLos.length === 0) {
    for (const item of stage3Row?.loItems || []) {
      pushLo(item, 'original_stage3', 'ตาราง Mapping ขั้นตอนที่ 3');
    }
  }
  if (rawLos.length === 0) {
    for (const item of obeWeekRow?.loItems || []) {
      pushLo(item, 'original_stage3', 'การวิเคราะห์ OBE ขั้นตอนที่ 5');
    }
  }

  const los: OutcomeEntry[] = rawLos.map((entry, idx) => {
    const parsed = parseOutcomeCodeAndText(entry.raw, 'LO', idx);
    return {
      code: parsed.code,
      text: parsed.text,
      origin: entry.origin,
      sourceLabel: entry.sourceLabel,
    };
  });

  // 3. SLOs strictly from user source documents (NEVER invent SLOs if absent)
  const rawSlos: Array<{ raw: string; origin: OutcomeEntry['origin']; sourceLabel: string }> = [];
  const seenSloNorm = new Set<string>();
  const pushSlo = (raw: string, origin: OutcomeEntry['origin'], sourceLabel: string) => {
    const clean = (raw || '').trim();
    if (!clean || /^[-—ไม่มีไม่ระบุn\/a]+$/i.test(clean)) return;
    const key = normalizeMatchToken(clean);
    if (seenSloNorm.has(key)) return;
    seenSloNorm.add(key);
    rawSlos.push({ raw: clean, origin, sourceLabel });
  };

  for (const subEntry of sylWeek?.subtopicEntries || []) {
    for (const slo of subEntry.slos || []) {
      pushSlo(slo, 'original_syllabus', 'แผนการสอน (Course Syllabus)');
    }
  }
  // Check Stage 3 mapping SLOs ONLY if Stage 3 mapping was explicitly supplied by user/workflow
  if (rawSlos.length === 0 && stage3Row?.sloItems?.length) {
    for (const slo of stage3Row.sloItems) {
      pushSlo(slo, 'original_stage3', 'ตาราง Mapping ขั้นตอนที่ 3');
    }
  }
  if (rawSlos.length === 0 && obeWeekRow?.sloItems?.length) {
    for (const slo of obeWeekRow.sloItems) {
      pushSlo(slo, 'original_stage3', 'การวิเคราะห์ OBE ขั้นตอนที่ 5');
    }
  }

  const slos: OutcomeEntry[] = rawSlos.map((entry, idx) => {
    const parsed = parseOutcomeCodeAndText(entry.raw, 'SLO', idx);
    return {
      code: parsed.code,
      text: parsed.text,
      origin: entry.origin,
      sourceLabel: entry.sourceLabel,
    };
  });

  const sloMissingInSource = slos.length === 0;
  const sloNotice = sloMissingInSource
    ? 'ไม่พบ SLO ในเอกสาร — ระบบจะตรวจความสอดคล้องตาม LO และ CLO โดยไม่สร้าง SLO แทนข้อมูลต้นฉบับ'
    : null;

  // Detect ambiguous CLO-LO-SLO hierarchy
  let hierarchyAmbiguous = false;
  let hierarchyAmbiguityNote: string | null = null;
  if (los.length > 0 && slos.length > 0) {
    const loSet = new Set(los.map((l) => normalizeMatchToken(l.text)));
    const overlapping = slos.filter((s) => loSet.has(normalizeMatchToken(s.text)));
    if (overlapping.length > 0) {
      hierarchyAmbiguous = true;
      hierarchyAmbiguityNote = `พบข้อความ LO และ SLO ซ้ำกันตรงตัว ${overlapping.length} รายการ (ลำดับชั้น CLO → LO → SLO ไม่ชัดเจน กรุณายืนยันการจำแนก)`;
    }
  }

  // Subtopics & Must-Teach items
  const subtopics = Array.from(
    new Set(
      [
        ...(subRec?.config?.subtopics || []),
        ...(stage5Textbook?.config?.subtopics || []),
        ...(sylWeek?.subtopics || []),
        ...(sylWeek?.subtopicEntries?.map((e) => e.subtopic) || []),
        ...(weekRec?.subtopics || []),
      ]
        .map((s) => (s || '').trim())
        .filter(Boolean)
    )
  );

  const activeSubtopicTitle =
    subRec?.subtopicTitle ||
    subRec?.config?.activeSubtopicTitle ||
    stage5Textbook?.config?.activeSubtopicTitle ||
    subtopics[subtopicIndex] ||
    '';

  const mustTeachItems = Array.from(
    new Set(
      [
        ...(activeSubtopicTitle ? [activeSubtopicTitle] : []),
        ...subtopics,
      ].filter(Boolean)
    )
  );

  const topic =
    subRec?.config?.mainTopic ||
    stage5Textbook?.config?.mainTopic ||
    sylWeek?.topics ||
    stage5Textbook?.title ||
    `สัปดาห์ที่ ${weekNumber}`;

  const description =
    tqfData?.aimsAndObjectives?.courseDescriptionTh ||
    tqfData?.aimsAndObjectives?.courseDescriptionEn ||
    syllabusData?.courseDescription ||
    '';

  const teachingFormat =
    sylWeek?.activitiesOrAssignments ||
    subRec?.config?.learnerAudience ||
    'บรรยายร่วมกับกิจกรรม Active Learning / Workshop';

  // Detect missing critical data
  const missingCriticalData: string[] = [];
  if (sections.length === 0 && !blueprintMarkdown.trim() && !(stage6Slides?.slides?.length)) {
    missingCriticalData.push('ไม่พบเนื้อหาเอกสารขั้นตอนที่ 5 หรือสไลด์ขั้นตอนที่ 6 สำหรับตรวจสอบ');
  }
  if (clos.length === 0 && los.length === 0) {
    missingCriticalData.push('ไม่พบทั้ง CLO (มคอ.3) และ LO ประจำสัปดาห์ในข้อมูลนำเข้า ไม่สามารถตรวจ Constructive Alignment ได้อย่างถูกต้อง');
  }

  const references = extractReferencesFromSections(sections);
  const illustrations = extractIllustrationsFromSections(sections);

  return {
    snapshotId: `snap_w${weekNumber}_v${docVersion}_${docHash}`,
    createdAt: new Date().toISOString(),
    courseCode: tqfData?.generalInfo?.courseCode || syllabusData?.courseInfo?.courseCode || '',
    courseName:
      tqfData?.generalInfo?.courseTitleTh || syllabusData?.courseInfo?.courseTitleTh || '',
    weekNumber,
    weekLabel: stage5Textbook?.weekLabel || sylWeek?.week || `สัปดาห์ที่ ${weekNumber}`,
    subtopicIndex,
    topic,
    description,
    subtopics,
    mustTeachItems,
    teachingFormat,
    targetDurationMinutes: options.targetDurationMinutes,
    clos,
    los,
    slos,
    sloMissingInSource,
    sloNotice,
    hierarchyAmbiguous,
    hierarchyAmbiguityNote,
    missingCriticalData,
    documentVersion: docVersion,
    documentContentHash: docHash,
    lockedSectionNumbers,
    userEditedSectionNumbers,
    blueprintMarkdown,
    sections,
    references,
    illustrations,
    slides: stage6Slides?.slides ? stage6Slides.slides : null,
    deckVersion: stage6Slides ? stage6Slides.deckVersion ?? 1 : null,
    syncedDocumentVersion: stage6Slides?.syncedDocumentVersion ?? null,
    syncedDocumentHash: stage6Slides?.syncedDocumentHash ?? null,
  };
}

export interface DeterministicAuditOutput {
  alignmentMatrix: ReviewAlignmentRow[];
  timeAudit: ReviewTimeAudit;
  issues: ReviewIssue[];
  userConfirmations: ReviewUserConfirmationItem[];
  slideSyncStatus: SlideSyncStatus;
  counts: ReviewSeverityCounts;
}

/**
 * Runs deterministic code-level checks covering Criteria A–G with exact document locations & evidence.
 */
export function runDeterministicAudit(
  snapshot: ReviewSnapshot,
  stage5DocForSync?: TextbookGeneratedData | null,
  stage6SlidesForSync?: Stage6SlidesData | null
): DeterministicAuditOutput {
  const issues: ReviewIssue[] = [];
  const userConfirmations: ReviewUserConfirmationItem[] = [];
  let issueSeq = 1;
  const nextId = (prefix: string) => `${prefix}_${issueSeq++}`;

  const sections = snapshot.sections || [];
  const fullText = [
    snapshot.blueprintMarkdown,
    ...sections.map((s) => `## ส่วนที่ ${s.number}: ${s.title}\n${s.markdown}`),
  ].join('\n\n');

  // Record missing critical data as NEEDS_USER_INPUT confirmations
  if (snapshot.missingCriticalData.length > 0) {
    snapshot.missingCriticalData.forEach((msg, idx) => {
      userConfirmations.push({
        id: `confirm_missing_${idx + 1}`,
        category: 'missing_critical_data',
        title: 'ข้อมูลต้นฉบับสำคัญไม่ครบถ้วน',
        description: msg,
      });
    });
  }

  // Missing SLO notice (strictly NEVER fabricate SLO as original)
  if (snapshot.sloMissingInSource) {
    userConfirmations.push({
      id: 'confirm_missing_slo',
      category: 'missing_slo',
      title: 'ไม่พบ SLO ในเอกสารต้นฉบับ',
      description:
        'ระบบไม่พบข้อมูล SLO ในเอกสาร Course Syllabus หรือตาราง Mapping ของสัปดาห์นี้ จึงตรวจความสอดคล้องจาก LO และ CLO เท่านั้นโดยไม่สร้าง SLO ปลอมแทนข้อมูลต้นฉบับ',
    });
  }

  if (snapshot.hierarchyAmbiguous && snapshot.hierarchyAmbiguityNote) {
    userConfirmations.push({
      id: 'confirm_hierarchy_ambiguous',
      category: 'hierarchy_ambiguity',
      title: 'ลำดับชั้น CLO / LO / SLO ไม่ชัดเจน',
      description: snapshot.hierarchyAmbiguityNote,
    });
  }

  // Split document blocks for Activity & Assessment detection
  const activityBlocks = sections.filter((s) =>
    /(?:กิจกรรม|workshop|กรณีศึกษา|ใบงาน|แบบฝึกปฏิบัติ|active\s+learning|สถานการณ์จำลอง|อภิปราย)/i.test(
      `${s.title}\n${s.markdown}`
    )
  );
  const assessmentBlocks = sections.filter((s) =>
    /(?:แบบทดสอบ|คำถามท้ายบท|การประเมิน|แบบฝึกหัดท้ายบท|ข้อสอบ|รูบริก|rubric|เกณฑ์การให้คะแนน|เฉลย|ประเมินผล)/i.test(
      `${s.title}\n${s.markdown}`
    )
  );
  const activityText = activityBlocks.map((s) => `${s.title}\n${s.markdown}`).join('\n');
  const assessmentText = assessmentBlocks.map((s) => `${s.title}\n${s.markdown}`).join('\n');

  // =========================================================================
  // CRITERION A: CONSTRUCTIVE ALIGNMENT (CLO - SLO - LO - Content - Activity - Assessment)
  // =========================================================================
  const alignmentMatrix: ReviewAlignmentRow[] = [];
  const effectiveLos: OutcomeEntry[] =
    snapshot.los.length > 0
      ? snapshot.los
      : snapshot.clos.map((c, idx) => ({
          code: `LO ${idx + 1}`,
          text: c.text,
          origin: c.origin,
          sourceLabel: c.sourceLabel,
        }));

  effectiveLos.forEach((lo, idx) => {
    const matchedClo =
      snapshot.clos.find((c) => textMatchesTopic(`${c.code} ${c.text}`, lo.text)) ||
      snapshot.clos[idx % Math.max(1, snapshot.clos.length)] ||
      null;
    const matchedSlo = snapshot.sloMissingInSource
      ? null
      : snapshot.slos.find((s) => textMatchesTopic(`${s.code} ${s.text}`, lo.text)) ||
        snapshot.slos[idx % Math.max(1, snapshot.slos.length)] ||
        null;

    const matchingSections = sections.filter((s) =>
      textMatchesTopic(`${s.title}\n${s.markdown}`, `${lo.code} ${lo.text}`)
    );
    const hasContent = matchingSections.length > 0;
    const hasActivity =
      activityBlocks.length > 0 &&
      (textMatchesTopic(activityText, `${lo.code} ${lo.text}`) ||
        activityBlocks.some((s) => textMatchesTopic(s.markdown, lo.code)));
    const hasAssessment =
      assessmentBlocks.length > 0 &&
      (textMatchesTopic(assessmentText, `${lo.code} ${lo.text}`) ||
        assessmentBlocks.some((s) => textMatchesTopic(s.markdown, lo.code)));

    const expectedBloom = detectExpectedBloomLevel(lo.text);
    const isHigherOrder = Boolean(
      expectedBloom && ['Apply', 'Analyze', 'Evaluate', 'Create'].includes(expectedBloom)
    );
    const bloomMismatch =
      hasAssessment &&
      isHigherOrder &&
      RECALL_ONLY_INDICATORS.test(assessmentText) &&
      !HIGHER_ORDER_ASSESSMENT_INDICATORS.test(assessmentText);

    let status: ReviewAlignmentRow['status'] = 'aligned';
    if (!hasContent || !hasAssessment) {
      status = 'missing';
    } else if (bloomMismatch) {
      status = 'mismatch';
    } else if (!hasActivity) {
      status = 'partial';
    }

    const contentLabel = hasContent
      ? matchingSections.map((s) => `ส่วนที่ ${s.number}: ${s.title}`).join(', ')
      : 'ไม่พบเนื้อหาที่เชื่อมโยง';
    const activityLabel = hasActivity
      ? activityBlocks.map((s) => `ส่วนที่ ${s.number}`).join(', ')
      : 'ไม่พบกิจกรรมรองรับ';
    const assessmentLabel = hasAssessment
      ? assessmentBlocks.map((s) => `ส่วนที่ ${s.number}`).join(', ')
      : 'ไม่พบการประเมินผลรองรับ';

    alignmentMatrix.push({
      clo: matchedClo ? `${matchedClo.code}: ${matchedClo.text}` : 'ไม่พบ CLO เชื่อมโยง',
      slo: snapshot.sloMissingInSource
        ? 'ไม่พบ SLO ในเอกสาร'
        : matchedSlo
          ? `${matchedSlo.code}: ${matchedSlo.text}`
          : 'ยังไม่ระบุ SLO',
      lo: `${lo.code}: ${lo.text}`,
      contentTopics: contentLabel,
      activity: activityLabel,
      assessment: assessmentLabel,
      bloomLevelExpected: expectedBloom,
      bloomLevelObserved: bloomMismatch ? 'Remember (จำ)' : expectedBloom,
      status,
      evidenceLocation: hasContent ? contentLabel : 'ทั้งเอกสาร',
    });

    if (!hasContent) {
      issues.push({
        id: nextId('A_CONTENT'),
        criterion: 'A',
        location: `ภาพรวมเอกสาร (${lo.code})`,
        severity: 'CRITICAL',
        problem: `${lo.code} ยังไม่มีหัวข้อเนื้อหาที่สอนรองรับอย่างชัดเจน`,
        reason: `ไม่พบเนื้อหาที่สอดคล้องกับ "${lo.text}" ในส่วนเนื้อหาทั้งหมด`,
        evidence: `ตรวจทุกส่วนแล้ว (${sections.length} ส่วน) ไม่พบคำสำคัญหรือคำอธิบายที่เชื่อมโยงกับ ${lo.code}`,
        fixApplied: '',
        status: 'open',
        sectionNumber: sections[0]?.number ?? 1,
      });
    }

    if (!hasAssessment) {
      const targetSecNum = sections[sections.length - 1]?.number ?? 1;
      issues.push({
        id: nextId('A_ASSESS'),
        criterion: 'A',
        location: `ส่วนที่ ${targetSecNum} (การประเมินผล / ${lo.code})`,
        severity: 'CRITICAL',
        problem: `${lo.code} ยังไม่มีแบบทดสอบ คำถามประเมินผล หรือรูบริกที่วัดผลได้`,
        reason: `Constructive Alignment กำหนดให้ทุก LO ต้องมีการวัดและประเมินผลรองรับ`,
        evidence: `ตรวจส่วนประเมินผลแล้วไม่พบโจทย์หรือเกณฑ์วัดผลที่เชื่อมโยงกับ "${lo.code}: ${lo.text}"`,
        fixApplied: '',
        status: 'open',
        sectionNumber: targetSecNum,
      });
    }

    if (bloomMismatch) {
      const targetSecNum = assessmentBlocks[0]?.number ?? sections[sections.length - 1]?.number ?? 1;
      issues.push({
        id: nextId('A_BLOOM'),
        criterion: 'A',
        location: `ส่วนที่ ${targetSecNum} (ระดับ Bloom ของ ${lo.code})`,
        severity: 'MAJOR',
        problem: `ระดับการประเมินไม่สอดคล้องกับกริยา Bloom's Taxonomy ของ ${lo.code} (${expectedBloom})`,
        reason: `${lo.code} ต้องการทักษะขั้นสูง (${expectedBloom}) แต่แบบทดสอบเน้นเฉพาะคำถามความจำ (Remember)`,
        evidence: `พบคำถามเชิงนิยาม/ความจำโดยไม่มีโจทย์วิเคราะห์ กรณีศึกษา หรือรูบริกประเมินทักษะขั้นสูง`,
        fixApplied: '',
        status: 'open',
        sectionNumber: targetSecNum,
      });
    }
  });

  // =========================================================================
  // CRITERION B: COVERAGE (Must-Teach Items & Duplicates)
  // =========================================================================
  for (const mustItem of snapshot.mustTeachItems) {
    const covered = sections.some((s) => textMatchesTopic(`${s.title}\n${s.markdown}`, mustItem));
    if (!covered) {
      const targetSecNum = sections[0]?.number ?? 1;
      issues.push({
        id: nextId('B_MUST'),
        criterion: 'B',
        location: `ส่วนที่ ${targetSecNum} (หัวข้อที่ต้องสอน)`,
        severity: 'CRITICAL',
        problem: `ขาดหัวข้อที่ "ต้องสอน" ตามแผนรายสัปดาห์: "${mustItem}"`,
        reason: 'เนื้อหาที่กำหนดไว้ในหัวข้อที่ต้องสอนไม่ได้ปรากฏหรืออธิบายในเอกสาร',
        evidence: `ตรวจครบทั้ง ${sections.length} ส่วนแล้ว ไม่พบสาระของหัวข้อ "${mustItem}"`,
        fixApplied: '',
        status: 'open',
        sectionNumber: targetSecNum,
      });
    }
  }

  // Detect duplicate section headings
  const seenTitles = new Map<string, number>();
  for (const sec of sections) {
    const normTitle = normalizeMatchToken(sec.title);
    if (normTitle && seenTitles.has(normTitle)) {
      issues.push({
        id: nextId('B_DUP'),
        criterion: 'B',
        location: `ส่วนที่ ${sec.number}: ${sec.title}`,
        severity: 'MAJOR',
        problem: `พบหัวข้อเนื้อหาซ้ำซ้อนกับส่วนที่ ${seenTitles.get(normTitle)}`,
        reason: 'การมีหัวข้อซ้ำซ้อนทำให้เปลืองเวลาสอนและโครงสร้างไม่กระชับ',
        evidence: `ส่วนที่ ${seenTitles.get(normTitle)} และส่วนที่ ${sec.number} ใช้ชื่อหัวข้อเดียวกัน "${sec.title}"`,
        fixApplied: '',
        status: 'open',
        sectionNumber: sec.number,
      });
    } else if (normTitle) {
      seenTitles.set(normTitle, sec.number);
    }
  }

  // =========================================================================
  // CRITERION C: SCAFFOLDING / SEQUENCE
  // =========================================================================
  if (sections.length >= 2) {
    const firstSec = sections[0];
    const lastSec = sections[sections.length - 1];
    if (
      /(?:แบบทดสอบท้ายบท|เฉลยข้อสอบ|สรุปท้ายบท|บรรณานุกรม)/i.test(firstSec.title) &&
      !/(?:บทนำ|พื้นฐาน|แนวคิด)/i.test(firstSec.title)
    ) {
      issues.push({
        id: nextId('C_SEQ'),
        criterion: 'C',
        location: `ส่วนที่ ${firstSec.number}: ${firstSec.title}`,
        severity: 'MAJOR',
        problem: 'ลำดับการเรียนรู้ไม่เหมาะสม (นำส่วนสรุป/แบบทดสอบท้ายบทมาอยู่ก่อนเนื้อหาพื้นฐาน)',
        reason: 'ควรปูพื้นฐานและนิยามศัพท์ก่อนเข้าสู่การประยุกต์และการประเมินผล',
        evidence: `ส่วนที่ ${firstSec.number} มีหัวข้อ "${firstSec.title}" ขณะที่ส่วนท้ายคือ "${lastSec.title}"`,
        fixApplied: '',
        status: 'open',
        sectionNumber: firstSec.number,
      });
    }
  }

  // =========================================================================
  // CRITERION D: TEACHING TIME (CODE-CALCULATED)
  // =========================================================================
  const timeAudit = calculateTeachingTimeFromDocument({
    blueprintMarkdown: snapshot.blueprintMarkdown,
    sections,
    targetMinutes: snapshot.targetDurationMinutes,
    mustTeachCount: snapshot.mustTeachItems.length,
  });

  if (timeAudit.status === 'impossible_short') {
    issues.push({
      id: nextId('D_TIME_IMPOSSIBLE'),
      criterion: 'D',
      location: 'แผนบริหารการสอน (เวลาการสอน)',
      severity: 'CRITICAL',
      problem: `เวลาเป้าหมาย (${timeAudit.targetMinutes} นาที) สั้นเกินกว่าจะสอนหัวข้อที่ "ต้องสอน" ครบทุกหัวข้อ (${snapshot.mustTeachItems.length} หัวข้อ)`,
      reason: 'ไม่สามารถตัดหัวข้อที่ต้องสอนออกโดยอัตโนมัติได้ ต้องให้ผู้สอนตัดสินใจปรับเวลาหรือแบ่งสัปดาห์สอน',
      evidence: timeAudit.summary,
      fixApplied: '',
      status: 'needs_user_decision',
      requiresUserDecision: true,
    });
    userConfirmations.push({
      id: 'confirm_time_impossible',
      category: 'time_constraint_conflict',
      title: 'เวลาสอนเป้าหมายน้อยเกินไปสำหรับหัวข้อที่ต้องสอนทั้งหมด',
      description: timeAudit.summary,
    });
  } else if (timeAudit.status === 'over') {
    issues.push({
      id: nextId('D_TIME_OVER'),
      criterion: 'D',
      location: 'แผนบริหารการสอน (เวลาการสอน)',
      severity: 'CRITICAL',
      problem: `เวลารวมในการสอนเกินเกณฑ์ (${timeAudit.totalMinutes} นาที / เกณฑ์ ${timeAudit.minAllowedMinutes}–${timeAudit.maxAllowedMinutes} นาที)`,
      reason: 'ต้องย้ายเนื้อหาเสริมไปภาคผนวกหรืออ่านเพิ่มเติม โดยห้ามตัดหัวข้อที่ต้องสอนและหัวข้อที่รองรับ LO',
      evidence: timeAudit.summary,
      fixApplied: '',
      status: 'open',
    });
  } else if (timeAudit.status === 'under') {
    issues.push({
      id: nextId('D_TIME_UNDER'),
      criterion: 'D',
      location: 'แผนบริหารการสอน (เวลาการสอน)',
      severity: 'CRITICAL',
      problem: `เวลารวมในการสอนน้อยกว่าเป้าหมาย (${timeAudit.totalMinutes} นาที / เกณฑ์ ${timeAudit.minAllowedMinutes}–${timeAudit.maxAllowedMinutes} นาที)`,
      reason: 'ต้องเพิ่มตัวอย่าง แบบฝึกหัด หรือกรณีศึกษาที่อยู่ในขอบเขตของ LO โดยไม่ยืดซ้ำซากและไม่เพิ่มหัวข้อนอกขอบเขต',
      evidence: timeAudit.summary,
      fixApplied: '',
      status: 'open',
    });
  } else if (timeAudit.status === 'missing') {
    issues.push({
      id: nextId('D_TIME_MISSING'),
      criterion: 'D',
      location: 'แผนบริหารการสอน (Blueprint)',
      severity: 'CRITICAL',
      problem: 'ไม่พบตารางแบ่งเวลาการสอนรายช่วงที่ระบุจำนวนนาทีชัดเจน',
      reason: 'ระบบต้องคำนวณเวลาสอนรวมจริงได้เพื่อยืนยันความเหมาะสมกับคาบเรียน',
      evidence: timeAudit.summary,
      fixApplied: '',
      status: 'open',
    });
  }

  // =========================================================================
  // CRITERION E: ACCURACY & EVIDENCE (References & Hypothetical labels)
  // =========================================================================
  const invalidRefs = snapshot.references.filter((r) => r.verifiedSource === false);
  if (invalidRefs.length > 0) {
    issues.push({
      id: nextId('E_REF_FAKE'),
      criterion: 'E',
      location: invalidRefs[0].location,
      severity: 'CRITICAL',
      problem: `พบแหล่งอ้างอิงที่ตรวจสอบไม่ได้หรือเป็นลิงก์ตัวอย่าง (${invalidRefs.length} รายการ)`,
      reason: 'ห้ามใช้อ้างอิงปลอมหรือลิงก์ตัวอย่าง (เช่น example.com) ในเอกสารวิชาการ',
      evidence: invalidRefs.map((r) => r.citation.slice(0, 90)).join('; '),
      fixApplied: '',
      status: 'open',
      sectionNumber: sections[sections.length - 1]?.number ?? 1,
    });
  }

  const validRefCount = snapshot.references.filter((r) => r.verifiedSource !== false).length;
  if (sections.length > 0 && validRefCount < 5) {
    issues.push({
      id: nextId('E_REF_COUNT'),
      criterion: 'E',
      location: `ส่วนที่ ${sections[sections.length - 1]?.number ?? 1} (บรรณานุกรม/เอกสารอ้างอิง)`,
      severity: validRefCount === 0 ? 'CRITICAL' : 'MAJOR',
      problem: `จำนวนแหล่งอ้างอิงภายนอกยังไม่ครบเกณฑ์ขั้นต่ำ (พบ ${validRefCount} แหล่ง / เกณฑ์อย่างน้อย 5 แหล่ง)`,
      reason: 'เอกสารระดับอุดมศึกษาต้องมีแหล่งอ้างอิงที่ตรวจสอบได้ไม่น้อยกว่า 5 แหล่ง และห้ามแต่งอ้างอิงปลอม',
      evidence: `นับจากหัวข้อบรรณานุกรมและ groundingSources รวมได้ ${validRefCount} แหล่ง`,
      fixApplied: '',
      status: 'open',
      sectionNumber: sections[sections.length - 1]?.number ?? 1,
    });
  }

  // =========================================================================
  // CRITERION F: ACTIVITIES & ASSESSMENT QUALITY
  // =========================================================================
  if (sections.length > 0 && assessmentBlocks.length > 0) {
    const hasAnswerKeyOrRubric =
      /(?:เฉลย|แนวคำตอบ|เกณฑ์การให้คะแนน|รูบริก|rubric|scoring\s+guide)/i.test(assessmentText);
    if (!hasAnswerKeyOrRubric) {
      const targetSecNum = assessmentBlocks[0].number;
      issues.push({
        id: nextId('F_RUBRIC'),
        criterion: 'F',
        location: `ส่วนที่ ${targetSecNum}: ${assessmentBlocks[0].title}`,
        severity: 'MAJOR',
        problem: 'แบบทดสอบหรือกิจกรรมการประเมินยังไม่มีเฉลย แนวคำตอบ หรือเกณฑ์การให้คะแนน (Rubric)',
        reason: 'ผู้สอนต้องมีเฉลยหรือรูบริกที่ชัดเจนและวัดตรงตาม LO จึงจะนำไปใช้สอนได้ทันที',
        evidence: `ตรวจส่วนประเมินผล (ส่วนที่ ${targetSecNum}) แล้วไม่พบหัวข้อเฉลย แนวคำตอบ หรือรูบริก`,
        fixApplied: '',
        status: 'open',
        sectionNumber: targetSecNum,
      });
    }
  }

  // =========================================================================
  // CRITERION G: READINESS (Placeholders, Illustrations, Slide Sync)
  // =========================================================================
  for (const sec of sections) {
    for (const pat of PLACEHOLDER_PATTERNS) {
      pat.regex.lastIndex = 0;
      const m = pat.regex.exec(sec.markdown || '');
      if (m) {
        issues.push({
          id: nextId('G_PLACEHOLDER'),
          criterion: 'G',
          location: `ส่วนที่ ${sec.number}: ${sec.title}`,
          severity: 'MAJOR',
          problem: `พบข้อความค้างแก้/Placeholder ("${pat.label}") ในเนื้อหา`,
          reason: 'เอกสารที่พร้อมใช้ต้องไม่มีข้อความค้างกรอกหรือข้อความจำลองหลงเหลือ',
          evidence: `พบข้อความ "${m[0]}" ในส่วนที่ ${sec.number}`,
          fixApplied: '',
          status: 'open',
          sectionNumber: sec.number,
        });
      }
    }
  }

  const brokenIllustrations = snapshot.illustrations.filter((ill) => !ill.hasRenderableAsset);
  if (brokenIllustrations.length > 0) {
    issues.push({
      id: nextId('G_ILLUST'),
      criterion: 'G',
      location: `ภาพที่ ${brokenIllustrations[0].figureId} (ส่วนที่ ${brokenIllustrations[0].sectionNumber})`,
      severity: 'MAJOR',
      problem: `พบภาพประกอบที่เปิดแสดงผลไม่ได้หรือไม่มีไฟล์ภาพ/SVG (${brokenIllustrations.length} ภาพ)`,
      reason: 'ภาพประกอบในเอกสารต้องเปิดได้จริง เกี่ยวข้องกับเนื้อหา และระบุแหล่งที่มา',
      evidence: brokenIllustrations.map((i) => `ภาพที่ ${i.figureId}: ${i.title}`).join(', '),
      fixApplied: '',
      status: 'open',
      sectionNumber: brokenIllustrations[0].sectionNumber,
    });
  }

  const slideSyncStatus = checkSlideSyncWithDocument(
    stage5DocForSync ??
      ({
        title: snapshot.topic,
        subtitle: '',
        weekLabel: snapshot.weekLabel,
        selectedWeekIndex: Math.max(0, snapshot.weekNumber - 1),
        generatedAt: snapshot.createdAt,
        blueprint: {
          title: snapshot.topic,
          subtitle: '',
          weekLabel: snapshot.weekLabel,
          subtopicIndex: snapshot.subtopicIndex,
          subtopicTitle: snapshot.subtopics[snapshot.subtopicIndex] || '',
          targetPages: 20,
          estimatedWords: 8000,
          blueprintMarkdown: snapshot.blueprintMarkdown,
          chapters: [],
          generatedAt: snapshot.createdAt,
        },
        sections,
        fullMarkdown: fullText,
        documentVersion: snapshot.documentVersion,
        documentContentHash: snapshot.documentContentHash,
      } as TextbookGeneratedData),
    stage6SlidesForSync ??
      (snapshot.slides
        ? ({
            weekNumber: snapshot.weekNumber,
            weekLabel: snapshot.weekLabel,
            topicTitle: snapshot.topic,
            totalDurationMinutes: snapshot.targetDurationMinutes,
            targetSlideCount: snapshot.slides.length,
            themeNote: '',
            slides: snapshot.slides,
            generatedAt: snapshot.createdAt,
            deckVersion: snapshot.deckVersion ?? 1,
            syncedDocumentVersion: snapshot.syncedDocumentVersion ?? undefined,
            syncedDocumentHash: snapshot.syncedDocumentHash ?? undefined,
          } as Stage6SlidesData)
        : null)
  );

  if (slideSyncStatus.hasSlides && slideSyncStatus.isOutOfSync) {
    issues.push({
      id: nextId('G_SLIDE_SYNC'),
      criterion: 'G',
      location: `สไลด์ขั้นตอนที่ 6 (${slideSyncStatus.affectedSlideNumbers.length} หน้า)`,
      severity: 'MAJOR',
      problem: 'สไลด์ขั้นตอนที่ 6 ไม่ตรงกับเอกสารขั้นตอนที่ 5 ฉบับล่าสุด',
      reason: slideSyncStatus.reason,
      evidence: `เอกสารปัจจุบัน v${slideSyncStatus.latestDocumentVersion} แต่สไลด์อ้างอิง ${
        slideSyncStatus.syncedDocumentVersion !== null
          ? `v${slideSyncStatus.syncedDocumentVersion}`
          : 'ฉบับก่อนหน้า'
      } (สไลด์ที่เกี่ยวข้อง: หน้า ${slideSyncStatus.affectedSlideNumbers.join(', ') || '-'})`,
      fixApplied: '',
      status: 'open',
      slideNumber: slideSyncStatus.affectedSlideNumbers[0],
    });
    userConfirmations.push({
      id: 'confirm_slide_sync',
      category: 'slide_sync',
      title: 'สไลด์ไม่ตรงกับเอกสารฉบับล่าสุด',
      description: slideSyncStatus.reason,
    });
  }

  return {
    alignmentMatrix,
    timeAudit,
    issues,
    userConfirmations,
    slideSyncStatus,
    counts: countIssuesBySeverity(issues),
  };
}

export function countIssuesBySeverity(issues: ReadonlyArray<ReviewIssue>): ReviewSeverityCounts {
  const openOrActive = issues.filter((i) => i.status !== 'fixed');
  return {
    critical: openOrActive.filter((i) => i.severity === 'CRITICAL').length,
    major: openOrActive.filter((i) => i.severity === 'MAJOR').length,
    minor: openOrActive.filter((i) => i.severity === 'MINOR').length,
  };
}

export interface StopEvaluationResult {
  shouldStop: boolean;
  status: ReviewStatus;
  stopReason: string;
  isReady: boolean;
}

/**
 * Evaluates READY criteria and all 4 mandatory stop conditions from the user spec.
 */
export function evaluateReadyAndStopConditions(params: {
  round: number;
  maxRounds: number;
  mode: InstructorReviewOptions['mode'];
  issues: ReadonlyArray<ReviewIssue>;
  alignmentMatrix: ReadonlyArray<ReviewAlignmentRow>;
  timeAudit: ReviewTimeAudit;
  missingCriticalData: ReadonlyArray<string>;
  previousSevereCount: number | null;
}): StopEvaluationResult {
  const {
    round,
    maxRounds,
    mode,
    issues,
    alignmentMatrix,
    timeAudit,
    missingCriticalData,
    previousSevereCount,
  } = params;

  if (missingCriticalData.length > 0) {
    return {
      shouldStop: true,
      status: 'NEEDS_USER_INPUT',
      stopReason: `ข้อมูลสำคัญไม่ครบถ้วน: ${missingCriticalData[0]}`,
      isReady: false,
    };
  }

  const activeIssues = issues.filter((i) => i.status !== 'fixed');
  const counts = countIssuesBySeverity(activeIssues);
  const currentSevereCount = counts.critical + counts.major;
  const allLosCovered =
    alignmentMatrix.length === 0 ||
    alignmentMatrix.every((row) => row.status !== 'missing' && row.status !== 'mismatch');
  const timePasses = timeAudit.status === 'pass';

  // Condition 1: Passes READY criteria (0 CRITICAL, 0 MAJOR, all LOs aligned, time passes 4D)
  if (counts.critical === 0 && counts.major === 0 && allLosCovered && timePasses) {
    return {
      shouldStop: true,
      status: 'READY',
      stopReason:
        counts.minor > 0
          ? `ผ่านเกณฑ์พร้อมใช้แล้ว (0 CRITICAL, 0 MAJOR, เวลาสอน ${timeAudit.totalMinutes} นาทีผ่านเกณฑ์, เหลือข้อเสนอแนะเล็กน้อย ${counts.minor} รายการ)`
          : `ผ่านเกณฑ์พร้อมใช้ครบถ้วน (0 CRITICAL, 0 MAJOR, ครอบคลุมทุก LO และเวลาสอน ${timeAudit.totalMinutes} นาทีผ่านเกณฑ์)`,
      isReady: true,
    };
  }

  if (mode === 'review_only') {
    const hasDecisionBlocker = activeIssues.some((i) => i.requiresUserDecision);
    return {
      shouldStop: true,
      status: hasDecisionBlocker ? 'NEEDS_USER_INPUT' : 'NEEDS_FURTHER_REVIEW',
      stopReason: `ตรวจอย่างเดียวเสร็จสิ้น — พบประเด็นที่ต้องแก้ไข ${counts.critical} CRITICAL, ${counts.major} MAJOR, ${counts.minor} MINOR`,
      isReady: false,
    };
  }

  // Condition 4: Remaining severe issues require user decision (cannot auto-fix safely)
  const severeIssues = activeIssues.filter(
    (i) => i.severity === 'CRITICAL' || i.severity === 'MAJOR'
  );
  if (
    severeIssues.length > 0 &&
    severeIssues.every((i) => i.requiresUserDecision || i.status === 'proposed_for_user')
  ) {
    return {
      shouldStop: true,
      status: 'NEEDS_USER_INPUT',
      stopReason:
        'ประเด็นที่เหลือจำเป็นต้องให้ผู้สอนตัดสินใจหรือยืนยันก่อนแก้ไข (เช่น ส่วนที่ถูกล็อก ข้อจำกัดเวลา หรือข้อมูลต้นฉบับไม่ชัด)',
      isReady: false,
    };
  }

  // Condition 3: Severe issue count did not decrease from previous round
  if (previousSevereCount !== null && currentSevereCount >= previousSevereCount) {
    return {
      shouldStop: true,
      status: 'NEEDS_FURTHER_REVIEW',
      stopReason: `หยุดการวนซ้ำในรอบที่ ${round} เนื่องจากจำนวนประเด็นรุนแรงไม่ลดลง (${previousSevereCount} → ${currentSevereCount})`,
      isReady: false,
    };
  }

  // Condition 2: Max rounds reached
  if (round >= maxRounds) {
    return {
      shouldStop: true,
      status: 'NEEDS_FURTHER_REVIEW',
      stopReason: `ครบจำนวนรอบสูงสุด (${maxRounds} รอบ) แล้ว แต่ยังมีประเด็นค้างอยู่ ${counts.critical} CRITICAL และ ${counts.major} MAJOR`,
      isReady: false,
    };
  }

  return {
    shouldStop: false,
    status: 'NEEDS_FURTHER_REVIEW',
    stopReason: '',
    isReady: false,
  };
}

function approximateWordCount(markdown: string): number {
  const cleaned = (markdown || '')
    .replace(/\[\[FIGURE:[^\]]+\]\]/g, ' ')
    .replace(/[#*|`>-]/g, ' ')
    .trim();
  return cleaned ? Math.max(1, Math.round(cleaned.length / 5)) : 0;
}

/**
 * Applies user-accepted changes to Stage 5 document & Stage 6 slides with:
 * - Strict protection against overwriting locked/user-edited sections (unless explicitly approved)
 * - Automatic version bumping + immutable versionHistory archiving for rollback
 * - Automatic slide syncedDocumentVersion / syncedDocumentHash stamping when slides are updated
 */
export function applySelectedChangesWithLockProtection(params: {
  currentDoc: TextbookGeneratedData;
  currentSlides?: Stage6SlidesData | null;
  report: InstructorReviewReport;
  selectedChangeIds: string[];
  allowLockedOverrideIds?: string[];
  reason?: string;
}): ApplyChangesResult {
  const {
    currentDoc,
    currentSlides = null,
    report,
    selectedChangeIds,
    allowLockedOverrideIds = [],
    reason = 'ยอมรับผลปรับปรุงจากอาจารย์ผู้ตรวจเนื้อหา',
  } = params;

  const selectedSet = new Set(selectedChangeIds);
  const overrideSet = new Set(allowLockedOverrideIds);
  const weekIdx = currentDoc.selectedWeekIndex ?? 0;
  const subIdx = currentDoc.activeSubtopicIndex ?? 0;

  const currentWeekRec = currentDoc.weekRecords?.[weekIdx];
  const currentSubRec =
    currentWeekRec?.subtopicRecords?.[subIdx] || currentDoc.subtopicRecords?.[subIdx] || null;

  const lockedSet = new Set<number>([
    ...(currentDoc.lockedSectionNumbers || []),
    ...(currentDoc.userEditedSectionNumbers || []),
    ...(currentSubRec?.lockedSectionNumbers || []),
    ...(currentSubRec?.userEditedSectionNumbers || []),
  ]);

  const prevVersion = currentSubRec?.documentVersion ?? currentDoc.documentVersion ?? 1;
  const prevBlueprintMd =
    currentSubRec?.blueprint?.blueprintMarkdown ?? currentDoc.blueprint?.blueprintMarkdown ?? '';
  const prevSections: TextbookSection[] = (
    currentSubRec?.sections?.length ? currentSubRec.sections : currentDoc.sections || []
  ).map((s) => ({ ...s }));
  const prevHash =
    currentSubRec?.documentContentHash ||
    currentDoc.documentContentHash ||
    computeDocumentContentHash({ blueprintMarkdown: prevBlueprintMd, sections: prevSections });

  let nextBlueprintMd = prevBlueprintMd;
  const nextSections: TextbookSection[] = prevSections.map((s) => ({ ...s }));
  let nextSlidesList: SlideItem[] | null = currentSlides ? currentSlides.slides.map((s) => ({ ...s })) : null;

  const appliedChangeIds: string[] = [];
  const blockedProposals: ReviewUserConfirmationItem[] = [];
  let docChanged = false;
  let slidesChanged = false;

  for (const ch of report.changes) {
    if (!selectedSet.has(ch.id)) continue;

    if (
      (ch.targetType === 'section' || ch.targetType === 'appendix') &&
      typeof ch.sectionNumber === 'number'
    ) {
      const isProtected = lockedSet.has(ch.sectionNumber) || ch.blockedByLock;
      if (isProtected && !overrideSet.has(ch.id)) {
        blockedProposals.push({
          id: `blocked_${ch.id}`,
          category: 'locked_section_proposal',
          title: `ไม่เขียนทับส่วนที่ ${ch.sectionNumber} ที่ผู้ใช้แก้ไขหรือล็อกไว้`,
          description:
            ch.lockReason ||
            `ส่วนที่ ${ch.sectionNumber} ถูกล็อกหรือแก้ไขโดยผู้ใช้ ระบบจึงไม่เขียนทับอัตโนมัติ กรุณายืนยันหากต้องการนำข้อเสนอไปใช้`,
          aiProposal: ch.afterText,
          aiProposalTag: 'ข้อเสนอของ AI',
          relatedChangeId: ch.id,
          sectionNumber: ch.sectionNumber,
        });
        continue;
      }

      const idx = nextSections.findIndex((s) => s.number === ch.sectionNumber);
      if (idx >= 0) {
        nextSections[idx] = {
          ...nextSections[idx],
          markdown: ch.afterText,
          wordCount: approximateWordCount(ch.afterText),
        };
      } else {
        nextSections.push({
          number: ch.sectionNumber,
          title: ch.title || `ส่วนที่ ${ch.sectionNumber}`,
          markdown: ch.afterText,
          targetPages: 2,
          wordCount: approximateWordCount(ch.afterText),
          illustrations: [],
        });
        nextSections.sort((a, b) => a.number - b.number);
      }
      appliedChangeIds.push(ch.id);
      docChanged = true;
    } else if (ch.targetType === 'blueprint') {
      nextBlueprintMd = ch.afterText;
      appliedChangeIds.push(ch.id);
      docChanged = true;
    } else if (ch.targetType === 'slide' && nextSlidesList) {
      const targetIdx = nextSlidesList.findIndex(
        (sl) =>
          (ch.slideId && sl.id === ch.slideId) ||
          (typeof ch.slideNumber === 'number' && sl.slideNumber === ch.slideNumber)
      );
      if (targetIdx >= 0 && ch.afterSlide) {
        nextSlidesList[targetIdx] = { ...nextSlidesList[targetIdx], ...ch.afterSlide };
        appliedChangeIds.push(ch.id);
        slidesChanged = true;
      }
    }
  }

  const now = new Date().toISOString();
  let updatedDoc: TextbookGeneratedData = currentDoc;
  let newDocumentVersion = prevVersion;
  let newDocHash = prevHash;

  if (docChanged) {
    newDocumentVersion = prevVersion + 1;
    newDocHash = computeDocumentContentHash({
      blueprintMarkdown: nextBlueprintMd,
      sections: nextSections,
    });

    const prevHistory: InstructorDocVersionEntry[] =
      currentSubRec?.versionHistory || currentDoc.versionHistory || [];
    const archiveEntry: InstructorDocVersionEntry = {
      version: prevVersion,
      savedAt: now,
      reason: `สำรองก่อนอัปเดตเป็น v${newDocumentVersion} (${reason})`,
      contentHash: prevHash,
      title: currentDoc.title,
      blueprintMarkdown: prevBlueprintMd,
      sections: prevSections,
    };
    const nextHistory = [
      ...prevHistory.filter((h) => h.version !== prevVersion),
      archiveEntry,
    ].slice(-12);

    const nextBlueprint = currentDoc.blueprint
      ? { ...currentDoc.blueprint, blueprintMarkdown: nextBlueprintMd }
      : undefined;

    const nextWeekRecords = currentDoc.weekRecords
      ? {
          ...currentDoc.weekRecords,
          [weekIdx]: currentWeekRec
            ? {
                ...currentWeekRec,
                updatedAt: now,
                subtopicRecords: {
                  ...currentWeekRec.subtopicRecords,
                  ...(currentSubRec
                    ? {
                        [subIdx]: {
                          ...currentSubRec,
                          blueprint: currentSubRec.blueprint
                            ? { ...currentSubRec.blueprint, blueprintMarkdown: nextBlueprintMd }
                            : currentSubRec.blueprint,
                          sections: nextSections,
                          updatedAt: now,
                          documentVersion: newDocumentVersion,
                          documentContentHash: newDocHash,
                          versionHistory: nextHistory,
                          latestReviewAt: now,
                          latestReviewDocVersion: newDocumentVersion,
                        },
                      }
                    : {}),
                },
              }
            : currentDoc.weekRecords[weekIdx],
        }
      : undefined;

    updatedDoc = {
      ...currentDoc,
      generatedAt: now,
      blueprint: nextBlueprint,
      sections: nextSections,
      weekRecords: nextWeekRecords,
      subtopicRecords: nextWeekRecords?.[weekIdx]?.subtopicRecords ?? currentDoc.subtopicRecords,
      fullMarkdown: nextSections.map((s) => `# ${s.title}\n\n${s.markdown}`).join('\n\n---\n\n'),
      documentVersion: newDocumentVersion,
      documentContentHash: newDocHash,
      versionHistory: nextHistory,
      latestReviewAt: now,
      latestReviewDocVersion: newDocumentVersion,
    };
  }

  let updatedSlides: Stage6SlidesData | null = currentSlides;
  let newDeckVersion: number | null = currentSlides ? currentSlides.deckVersion ?? 1 : null;

  if (currentSlides && nextSlidesList && slidesChanged) {
    const prevDeckVersion = currentSlides.deckVersion ?? 1;
    newDeckVersion = prevDeckVersion + 1;
    const prevDeckHistory: InstructorDeckVersionEntry[] = currentSlides.deckVersionHistory || [];
    const deckArchive: InstructorDeckVersionEntry = {
      version: prevDeckVersion,
      savedAt: now,
      reason: `สำรองสไลด์ก่อนอัปเดตเป็น v${newDeckVersion} (${reason})`,
      syncedDocumentVersion: currentSlides.syncedDocumentVersion,
      syncedDocumentHash: currentSlides.syncedDocumentHash,
      slides: currentSlides.slides.map((s) => ({ ...s })),
    };
    updatedSlides = {
      ...currentSlides,
      slides: nextSlidesList,
      generatedAt: now,
      deckVersion: newDeckVersion,
      syncedDocumentVersion: newDocumentVersion,
      syncedDocumentHash: newDocHash,
      deckVersionHistory: [
        ...prevDeckHistory.filter((h) => h.version !== prevDeckVersion),
        deckArchive,
      ].slice(-10),
    };
  }

  return {
    updatedDoc,
    updatedSlides,
    appliedChangeIds,
    blockedProposals,
    newDocumentVersion,
    newDeckVersion,
  };
}

/**
 * Rolls back Stage 5 document to a prior archived version while preserving the current state in versionHistory.
 */
export function rollbackDocumentVersion(
  currentDoc: TextbookGeneratedData,
  targetVersion: number
): TextbookGeneratedData | null {
  const weekIdx = currentDoc.selectedWeekIndex ?? 0;
  const subIdx = currentDoc.activeSubtopicIndex ?? 0;
  const currentWeekRec = currentDoc.weekRecords?.[weekIdx];
  const currentSubRec =
    currentWeekRec?.subtopicRecords?.[subIdx] || currentDoc.subtopicRecords?.[subIdx] || null;

  const history: InstructorDocVersionEntry[] =
    currentSubRec?.versionHistory || currentDoc.versionHistory || [];
  const target = history.find((h) => h.version === targetVersion);
  if (!target) return null;

  const currentVersion = currentSubRec?.documentVersion ?? currentDoc.documentVersion ?? 1;
  const currentBlueprintMd =
    currentSubRec?.blueprint?.blueprintMarkdown ?? currentDoc.blueprint?.blueprintMarkdown ?? '';
  const currentSections = currentSubRec?.sections?.length
    ? currentSubRec.sections
    : currentDoc.sections || [];
  const currentHash =
    currentSubRec?.documentContentHash ||
    currentDoc.documentContentHash ||
    computeDocumentContentHash({ blueprintMarkdown: currentBlueprintMd, sections: currentSections });

  const now = new Date().toISOString();
  const nextVersion = currentVersion + 1;
  const archiveCurrent: InstructorDocVersionEntry = {
    version: currentVersion,
    savedAt: now,
    reason: `สำรองก่อนย้อนกลับไปเนื้อหาจาก v${targetVersion}`,
    contentHash: currentHash,
    title: currentDoc.title,
    blueprintMarkdown: currentBlueprintMd,
    sections: currentSections.map((s) => ({ ...s })),
  };
  const nextHistory = [
    ...history.filter((h) => h.version !== currentVersion),
    archiveCurrent,
  ].slice(-12);

  const restoredSections = target.sections.map((s) => ({ ...s }));
  const restoredHash = computeDocumentContentHash({
    blueprintMarkdown: target.blueprintMarkdown,
    sections: restoredSections,
  });

  const nextWeekRecords = currentDoc.weekRecords
    ? {
        ...currentDoc.weekRecords,
        [weekIdx]: currentWeekRec
          ? {
              ...currentWeekRec,
              updatedAt: now,
              subtopicRecords: {
                ...currentWeekRec.subtopicRecords,
                ...(currentSubRec
                  ? {
                      [subIdx]: {
                        ...currentSubRec,
                        blueprint: currentSubRec.blueprint
                          ? { ...currentSubRec.blueprint, blueprintMarkdown: target.blueprintMarkdown }
                          : currentSubRec.blueprint,
                        sections: restoredSections,
                        updatedAt: now,
                        documentVersion: nextVersion,
                        documentContentHash: restoredHash,
                        versionHistory: nextHistory,
                      },
                    }
                  : {}),
              },
            }
          : currentDoc.weekRecords[weekIdx],
      }
    : undefined;

  return {
    ...currentDoc,
    generatedAt: now,
    blueprint: currentDoc.blueprint
      ? { ...currentDoc.blueprint, blueprintMarkdown: target.blueprintMarkdown }
      : undefined,
    sections: restoredSections,
    weekRecords: nextWeekRecords,
    subtopicRecords: nextWeekRecords?.[weekIdx]?.subtopicRecords ?? currentDoc.subtopicRecords,
    fullMarkdown: restoredSections.map((s) => `# ${s.title}\n\n${s.markdown}`).join('\n\n---\n\n'),
    documentVersion: nextVersion,
    documentContentHash: restoredHash,
    versionHistory: nextHistory,
  };
}

/**
 * Rolls back Stage 6 slides to a prior archived deck version while preserving current slides in history.
 */
export function rollbackDeckVersion(
  currentSlides: Stage6SlidesData,
  targetVersion: number
): Stage6SlidesData | null {
  const history = currentSlides.deckVersionHistory || [];
  const target = history.find((h) => h.version === targetVersion);
  if (!target) return null;

  const currentVersion = currentSlides.deckVersion ?? 1;
  const now = new Date().toISOString();
  const nextVersion = currentVersion + 1;
  const archiveCurrent: InstructorDeckVersionEntry = {
    version: currentVersion,
    savedAt: now,
    reason: `สำรองสไลด์ก่อนย้อนกลับไป v${targetVersion}`,
    syncedDocumentVersion: currentSlides.syncedDocumentVersion,
    syncedDocumentHash: currentSlides.syncedDocumentHash,
    slides: currentSlides.slides.map((s) => ({ ...s })),
  };

  return {
    ...currentSlides,
    slides: target.slides.map((s) => ({ ...s })),
    generatedAt: now,
    deckVersion: nextVersion,
    syncedDocumentVersion: target.syncedDocumentVersion,
    syncedDocumentHash: target.syncedDocumentHash,
    deckVersionHistory: [
      ...history.filter((h) => h.version !== currentVersion),
      archiveCurrent,
    ].slice(-10),
  };
}
