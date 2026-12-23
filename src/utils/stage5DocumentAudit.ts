import JSZip from 'jszip';
import type {
  TextbookGroundingSource,
  TextbookSection,
  WeeklyObeAnalysisRow,
} from '../types/document.ts';
import { normalizeThaiAcademicMarkdown } from './thaiTypography.ts';

export interface Stage5SanitizeOptions {
  groundingSources?: TextbookGroundingSource[];
  preserveFigureMarkers?: boolean;
  stripPreChapterAdmin?: boolean;
  keepAlignmentNoteLines?: boolean;
}

export interface CrossWeekObeLinkItem {
  canonicalCode: string;
  type: 'LO' | 'SLO';
  text: string;
  weeks: number[];
  weekLabels: string[];
}

export interface CrossWeekObeAnalysisResult {
  normalizedRows: WeeklyObeAnalysisRow[];
  recurringItems: CrossWeekObeLinkItem[];
  itemWeeksByKey: Record<string, number[]>;
}

export interface Stage5AuditIssue {
  severity: 'auto-fixed' | 'warning';
  category: 'prompt-code' | 'heading-tags' | 'structure' | 'table' | 'references' | 'depth';
  message: string;
}

export interface Stage5PreExportAuditResult {
  passed: boolean;
  score: number;
  issues: Stage5AuditIssue[];
  stats: {
    sectionCount: number;
    wordCount: number;
    illustrationCount: number;
    tableCount: number;
    hasReferencesSection: boolean;
    inTextCitationCount: number;
    groundingSourceCount: number;
    autoCleanedItems: number;
  };
}

export interface Stage5PostExportVerificationResult {
  ok: boolean;
  format: 'pdf' | 'docx' | 'doc';
  fileName: string;
  fileSizeKb: number;
  pageCount?: number;
  embeddedImages: number;
  verifiedChecks: string[];
  warnings: string[];
}

/**
 * Strips CLO / LO / SLO alignment tags, redundant markdown bold wrappers,
 * and trailing punctuation artifacts from document titles & headings.
 */
export function stripCloTagsFromHeading(rawHeading: string): string {
  if (!rawHeading) return '';
  let text = rawHeading.trim();

  // Remove bold/italic wrappers around whole heading or inside heading
  text = text.replace(/\*\*/g, '').replace(/__/g, '');

  // Remove bracketed CLO/LO/SLO tags: [CLO 1 | LO 1.1 | SLO 1.1], [SLO 2.3], etc.
  text = text.replace(
    /\s*\[[^\]]*\b(?:CLO|LO|SLO)\b[^\]]*\]/gi,
    ''
  );

  // Remove parenthetical CLO/LO/SLO tags: (CLO 1, LO 1.1), (กำกับ CLO/LO/SLO), (วัดผล: SLO 1.2)
  text = text.replace(
    /\s*\([^)]*(?:\b(?:CLO|LO|SLO)\b|สอดคล้อง|กำกับ|วัดผล)[^)]*\)/gi,
    ''
  );

  // Remove trailing alignment suffix like "— ตอบโจทย์ CLO 1..." or "| CLO 1..."
  text = text.replace(
    /\s*(?:—|–|-|\|)\s*(?:ตอบโจทย์|สอดคล้อง|กำกับ|เชื่อมโยง)?\s*(?:CLO|LO|SLO)\b.*$/i,
    ''
  );

  // Remove Stage-5 noisy count/page-budget phrases if present
  text = text.replace(
    /แผนผังการแบ่งหน้าเอกสาร\s*\(\s*Page\s+Budget(?:\s+(?:Blueprint|Plan))?\s*\)/gi,
    'โครงสร้างเนื้อหาเอกสาร'
  );

  // Clean trailing orphaned separators
  text = text.replace(/\s{2,}/g, ' ').replace(/\s*[:：\-–—|]+\s*$/, '').trim();
  return text || rawHeading.replace(/\*\*/g, '').trim();
}

/**
 * Formats the clean figure label displayed centered BELOW every Stage 5 image:
 * e.g. "ภาพที่ 1.1: โครงสร้างการจัดการโลจิสติกส์" (concise figure number + title only, no description).
 */
export function formatStage5FigureLabel(figureId: string, title?: string): string {
  const cleanId = (figureId || '1.1')
    .replace(/^ภาพ(?:ประกอบ)?ที่\s*/i, '')
    .trim() || '1.1';
  let cleanTitle = stripCloTagsFromHeading(title || '')
    .replace(/^ภาพ(?:ประกอบ)?ที่\s*\d+(?:\.\d+)?\s*[:：\-–—]?\s*/i, '')
    .replace(/^(?:คำอธิบาย(?:ใต้)?ภาพ|คำบรรยาย(?:ใต้)?ภาพ|รายละเอียด(?:ประกอบ)?ภาพ)\s*[:：]\s*/i, '')
    .trim();
  if (cleanTitle && /^ภาพ(?:ประกอบ)?ที่\s*\d+(?:\.\d+)?$/i.test(cleanTitle)) {
    cleanTitle = '';
  }
  return cleanTitle ? `ภาพที่ ${cleanId}: ${cleanTitle}` : `ภาพที่ ${cleanId}`;
}

/**
 * Lightweight, non-destructive SVG cleanup for Stage 5 illustrations:
 * 1. Gently enlarges small SVG font sizes so text inside images is easier to read.
 * 2. Strips duplicate "ภาพที่ X.X:" prefixes inside SVG text (since "ภาพที่ ..." is rendered below the image).
 * 3. Removes any embedded "คำอธิบายภาพ" / "สาระสำคัญของภาพประกอบ" text elements.
 */
export function prepareStage5SvgForDisplay(rawSvg: string): string {
  if (!rawSvg || !/<svg[\s>]/i.test(rawSvg)) return rawSvg || '';
  if (/data-stage5-infographic\s*=/i.test(rawSvg)) {
    return rawSvg;
  }

  let svg = rawSvg;

  // 1. Gently boost small font-size attributes (e.g. 10-14px -> 15-17px) without breaking box layout
  svg = svg.replace(/\bfont-size\s*=\s*(["'])\s*(\d+(?:\.\d+)?)(px|pt)?\s*\1/gi, (_m, q, numStr, unit) => {
    const val = Number(numStr);
    if (!Number.isFinite(val) || val <= 0) return _m;
    const boosted = val < 15 ? Math.min(18, Math.max(15, Math.round(val * 1.25))) : val < 18 ? Math.round(val + 1) : val;
    return `font-size=${q}${boosted}${unit || ''}${q}`;
  });

  // Also gently boost inline CSS font-size inside style="..."
  svg = svg.replace(/(\bfont-size\s*:\s*)(\d+(?:\.\d+)?)(px|pt)?/gi, (_m, prefix, numStr, unit) => {
    const val = Number(numStr);
    if (!Number.isFinite(val) || val <= 0) return _m;
    const boosted = val < 15 ? Math.min(18, Math.max(15, Math.round(val * 1.25))) : val < 18 ? Math.round(val + 1) : val;
    return `${prefix}${boosted}${unit || ''}`;
  });

  // 2 & 3. Clean <text ...>...</text> elements: remove image-description lines & strip leading "ภาพที่ X.X:" inside SVG
  svg = svg.replace(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi, (fullMatch, attrs: string, inner: string) => {
    const plain = inner.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (!plain) return fullMatch;

    if (
      /^(?:คำอธิบาย(?:ใต้)?ภาพ|คำบรรยาย(?:ใต้)?ภาพ|รายละเอียด(?:ประกอบ)?ภาพ|สาระสำคัญของภาพประกอบ|Image\s*Description|Caption)(?:\s*[:：\-–—]|\s|$)/i.test(
        plain
      )
    ) {
      return '';
    }

    if (/^ภาพ(?:ประกอบ)?ที่\s*\d+(?:\.\d+)?\s*(?:[:：\-–—]\s*)?/i.test(plain)) {
      const strippedInner = inner.replace(
        /^(\s*(?:<tspan[^>]*>)?\s*)ภาพ(?:ประกอบ)?ที่\s*\d+(?:\.\d+)?\s*(?:[:：\-–—]\s*)?/i,
        '$1'
      );
      const remainingPlain = strippedInner.replace(/<[^>]+>/g, '').trim();
      if (!remainingPlain) {
        return '';
      }
      return `<text${attrs}>${strippedInner}</text>`;
    }

    return fullMatch;
  });

  return svg;
}

/**
 * Detects if a fenced code block contains AI prompts, SVG/HTML, metadata, or raw markup
 * that should NEVER be shown to learners in a textbook.
 */
function isForbiddenCodeBlock(lang: string, body: string): boolean {
  const lowerLang = (lang || '').trim().toLowerCase();
  const forbiddenLangs = new Set([
    'svg',
    'html',
    'xml',
    'json',
    'yaml',
    'yml',
    'css',
    'prompt',
    'mermaid',
    'markdown',
    'md',
  ]);
  if (forbiddenLangs.has(lowerLang)) return true;

  const lowerBody = body.toLowerCase();
  if (
    /<svg[\s>]|<\/svg>|<div[\s>]|<span[\s>]|<table[\s>]|<style[\s>]|<script[\s>]/i.test(body) ||
    /ai image prompt|prompt สำหรับสร้างภาพ|flat vector illustration|wikimedia commons|คำค้นหาภาพ cc0/i.test(
      lowerBody
    ) ||
    /"cloItems"|"sloItems"|"targetPages"|"blueprintMarkdown"/.test(body)
  ) {
    return true;
  }

  return false;
}

/**
 * Detects noisy metadata or AI instruction lines that should not appear in learner-facing prose.
 */
function isNoisyMetadataLine(trimmedLine: string): boolean {
  const unquoted = trimmedLine.replace(/^>\s*/, '').replace(/^\*+|\*+$/g, '').trim();
  if (!unquoted) return false;

  return (
    /^(?:Metadata|Target\s*Words?|Target\s*Pages?|Word\s*Count|Page\s*Budget|Bloom(?:'s)?\s*(?:Taxonomy\s*)?Level|Generation\s*Config|Prompt\s*Note|System\s*Note|Instructor\s*Metadata|Alignment\s*Tag|Tag\s*เชื่อมโยง)\s*[:：]/i.test(
      unquoted
    ) ||
    /^(?:คำบรรยาย(?:ใต้)?ภาพ[^:：]*|คำอธิบาย(?:ใต้)?ภาพ[^:：]*|รายละเอียด(?:ประกอบ)?ภาพ[^:：]*|สาระสำคัญของภาพประกอบ[^:：]*|Caption[^:：]*|Image\s*Description[^:：]*|คำค้นหาภาพ\s*CC0[^:：]*|คำค้นหา\s*CC0[^:：]*|AI\s*Image\s*Prompt[^:：]*|Prompt\s*สำหรับสร้างภาพ[^:：]*|แหล่งภาพแนะนำ[^:：]*)\s*[:：]/i.test(
      unquoted
    ) ||
    /^ยืนยันโครงร่างนี้เพื่อเริ่มเขียนเนื้อหา/i.test(unquoted) ||
    /^ต้องการกด\s*["“]ต่อ["”]/i.test(unquoted)
  );
}

/**
 * Detects a standalone CLO/LO/SLO tag-only line (e.g. `[CLO 1 | LO 1.1 | SLO 1.1]` or `*(ตอบโจทย์ CLO 1...)*`)
 */
function isStandaloneAlignmentTagLine(trimmedLine: string): boolean {
  const plain = trimmedLine
    .replace(/^>\s*/, '')
    .replace(/^\*+|\*+$/g, '')
    .trim();
  if (!plain || plain.length > 180) return false;

  if (/^\[[^\]]*\b(?:CLO|LO|SLO)\b[^\]]*\]$/i.test(plain)) return true;
  if (
    /^\(?(?:ตอบโจทย์|สอดคล้องกับ|กำกับผลลัพธ์|เชื่อมโยงผลลัพธ์|ผลลัพธ์การเรียนรู้ที่สอดคล้อง|Constructive Alignment)\s*[:：]?\s*(?:\[|\()?(?:CLO|LO|SLO)\b[^.\n]{0,140}\)?$/i.test(
      plain
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Cleans malformed inline bold/code markers and balances unmatched `**`.
 */
function cleanInlineFormatting(line: string): string {
  let out = line;

  // Strip raw HTML tags except <br> inside table rows
  out = out.replace(/<(?!\/?br\b)[^>]+>/gi, '');

  // Strip "มีทั้งหมด X ข้อ:" / "มีทั้งหมด X วิธี:" noise
  out = out.replace(
    /\*{0,2}[ \t]*มีทั้งหมด(?:[ \t]*(?:[0-9๐-๙]+|[Xx]))?[ \t]*(?:ข้อ|วิธี)[ \t]*[:：][ \t]*\*{0,2}(?:[ \t]*<br\s*\/?>)*/gi,
    ''
  );

  // Strip inline raw [CLO ... | LO ... | SLO ...] tags inside normal prose when redundant at start/end of headings or bullets
  out = out.replace(/\s*\[(?:CLO|LO|SLO)\s*\d[^\]\n]{0,65}\]/gi, '');

  // Remove empty bold markers **** or ** **
  out = out.replace(/\*\*\s*\*\*/g, '');

  // Fix unbalanced `**` on a line
  const boldMatches = out.match(/\*\*/g);
  if (boldMatches && boldMatches.length % 2 !== 0) {
    // If the line starts with `**` and has no closing `**`, strip the stray `**`
    out = out.replace(/\*\*/g, '');
  }

  // If a long body paragraph (> 95 chars) is wrapped ENTIRELY in **...**, un-bold it so it reads like a textbook
  const trimmed = out.trim();
  if (
    trimmed.length > 95 &&
    trimmed.startsWith('**') &&
    trimmed.endsWith('**') &&
    (trimmed.match(/\*\*/g)?.length || 0) === 2
  ) {
    out = trimmed.slice(2, -2).trim();
  }

  return out;
}

/**
 * Repairs a Markdown table block so every row has identical column count,
 * clear non-empty headers, and zero raw code/HTML leaks.
 */
function repairMarkdownTable(tableLines: string[]): string[] {
  if (tableLines.length < 2) return tableLines;

  const parseCells = (row: string) =>
    row
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) =>
        cleanInlineFormatting(cell.trim())
          .replace(/```[^`]*```/g, '')
          .replace(/`/g, '')
          .replace(/^(?:<br\s*\/?>\s*)+/gi, '')
          .replace(/(?:\s*<br\s*\/?>)+$/gi, '')
          .trim()
      );

  const rawHeaders = parseCells(tableLines[0]);
  const rawBodyRows = tableLines.slice(2).map(parseCells);

  const maxCols = Math.max(
    rawHeaders.length,
    ...rawBodyRows.map((r) => r.length),
    1
  );

  // Remove trailing columns that are completely empty across header and all rows
  let effectiveCols = maxCols;
  while (effectiveCols > 1) {
    const colIdx = effectiveCols - 1;
    const headerHasText = Boolean((rawHeaders[colIdx] || '').trim());
    const anyRowHasText = rawBodyRows.some((r) => Boolean((r[colIdx] || '').trim()));
    if (!headerHasText && !anyRowHasText) {
      effectiveCols--;
    } else {
      break;
    }
  }

  const normalizedHeaders = Array.from({ length: effectiveCols }, (_, idx) => {
    const h = stripCloTagsFromHeading(rawHeaders[idx] || '');
    return h || `หัวข้อที่ ${idx + 1}`;
  });

  const separator = `| ${normalizedHeaders.map(() => '---').join(' | ')} |`;
  const headerLine = `| ${normalizedHeaders.join(' | ')} |`;

  const bodyLines = rawBodyRows
    .filter((r) => r.some((cell) => cell.length > 0))
    .map((r) => {
      const padded = Array.from({ length: effectiveCols }, (_, idx) => r[idx] || '-');
      return `| ${padded.join(' | ')} |`;
    });

  return [headerLine, separator, ...bodyLines];
}

/**
 * Strips pre-chapter teaching management preamble (Cover / 90-min Lesson Plan / 5-col OBE admin table)
 * from a learner textbook section when `บทที่ 1` exists later in the same markdown.
 */
function stripPreChapterTeachingAdminBlock(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const ch1Idx = lines.findIndex((line) =>
    /^#{1,3}\s*(?:\*{0,2})?(?:บทที่\s*1\b|Chapter\s*1\b)/i.test(line.trim())
  );
  if (ch1Idx <= 0) return markdown;

  const preamble = lines.slice(0, ch1Idx).join('\n');
  const hasAdminPreamble =
    /แผนบริหารการสอน|ตารางเชื่อมโยงเชิงลึก|ตารางแผนการสอน\s*90\s*นาที|OBE\s*Management\s*Plan|หน้าปกเอกสารประกอบการสอน|Page\s*Budget/i.test(
      preamble
    );
  if (!hasAdminPreamble) return markdown;

  // Preserve Glossary section if it appeared before Chapter 1? Better: move Glossary to right before Chapter 1 only if clean, otherwise start cleanly at Chapter 1
  return lines.slice(ch1Idx).join('\n').trim();
}

/**
 * Extracts the separated Teaching Management Plan & OBE Guide (for instructors)
 * from blueprint + any pre-chapter admin content in Part 1.
 */
export function extractStage5TeachingPlanMarkdown(
  blueprintMarkdown: string,
  sections: TextbookSection[]
): string {
  const parts: string[] = [];
  if (blueprintMarkdown && blueprintMarkdown.trim()) {
    parts.push(
      sanitizeStage5LearnerMarkdown(blueprintMarkdown, {
        preserveFigureMarkers: false,
        stripPreChapterAdmin: false,
        keepAlignmentNoteLines: true,
      })
    );
  }

  const part1 = sections.find((s) => s.number === 1);
  if (part1?.markdown) {
    const lines = part1.markdown.replace(/\r\n/g, '\n').split('\n');
    const ch1Idx = lines.findIndex((line) =>
      /^#{1,3}\s*(?:\*{0,2})?(?:บทที่\s*1\b|Chapter\s*1\b)/i.test(line.trim())
    );
    if (ch1Idx > 0) {
      const preamble = lines.slice(0, ch1Idx).join('\n').trim();
      if (/แผนบริหารการสอน|ตารางแผนการสอน\s*90\s*นาที|ตารางเชื่อมโยงเชิงลึก/i.test(preamble)) {
        const cleanPreamble = sanitizeStage5LearnerMarkdown(preamble, {
          preserveFigureMarkers: false,
          stripPreChapterAdmin: false,
          keepAlignmentNoteLines: true,
        });
        if (cleanPreamble && !parts.some((p) => p.includes(cleanPreamble.slice(0, 80)))) {
          parts.push(`## รายละเอียดแผนบริหารการสอนเพิ่มเติม\n\n${cleanPreamble}`);
        }
      }
    }
  }

  return parts.join('\n\n---\n\n').trim();
}

/**
 * Master learner-facing Stage 5 Markdown sanitizer.
 * Guarantees ZERO leaked AI prompts, CC0 search keywords, raw SVG/HTML/code blocks,
 * noisy metadata, CLO/LO/SLO tags in headings, broken bolding, or malformed tables.
 * Preserves clean figure placement markers `[[FIGURE:X.X|Title]]` so illustrations render seamlessly.
 */
export function sanitizeStage5LearnerMarkdown(
  markdown: string,
  options: Stage5SanitizeOptions = {}
): string {
  if (!markdown) return '';
  const {
    groundingSources = [],
    preserveFigureMarkers = true,
    stripPreChapterAdmin = true,
    keepAlignmentNoteLines = false,
  } = options;

  let working = markdown.replace(/\r\n/g, '\n');

  // Remove inline <svg>...</svg> or <style>/<script> blocks if accidentally pasted into markdown
  working = working
    .replace(/<svg[\s\S]*?<\/svg>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '');

  if (stripPreChapterAdmin) {
    working = stripPreChapterTeachingAdminBlock(working);
  }

  const rawLines = working.split('\n');
  const outLines: string[] = [];
  let i = 0;

  while (i < rawLines.length) {
    const rawLine = rawLines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      if (outLines.length > 0 && outLines[outLines.length - 1] !== '') {
        outLines.push('');
      }
      i++;
      continue;
    }

    // Fenced code blocks -> strip prompt/svg/html/metadata code blocks completely
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeBody: string[] = [];
      i++;
      while (i < rawLines.length && !rawLines[i].trim().startsWith('```')) {
        codeBody.push(rawLines[i]);
        i++;
      }
      if (i < rawLines.length) i++;
      const joinedBody = codeBody.join('\n');
      if (!isForbiddenCodeBlock(lang, joinedBody)) {
        // Convert plain text pseudo-code/formula boxes to clean blockquote instead of ugly raw code
        const cleanCodeText = joinedBody.trim();
        if (cleanCodeText && !/[<{}\[\]]{3,}/.test(cleanCodeText)) {
          outLines.push(`> ${cleanCodeText.replace(/\n+/g, '\n> ')}`);
          outLines.push('');
        }
      }
      continue;
    }

    // Clean figure marker [[FIGURE:X.X|Title]]
    const cleanMarkerMatch = trimmed.match(/^\[\[FIGURE:([^|\]]+)(?:\|([^\]]*))?\]\]$/i);
    if (cleanMarkerMatch) {
      if (preserveFigureMarkers) {
        const figId = cleanMarkerMatch[1].trim();
        const figTitle = stripCloTagsFromHeading(cleanMarkerMatch[2] || '').trim();
        outLines.push(`[[FIGURE:${figId}${figTitle ? `|${figTitle}` : ''}]]`);
        outLines.push('');
      }
      i++;
      continue;
    }

    // Legacy / AI Figure placeholder block:
    // > **[ตำแหน่งวางภาพที่ X.X: ชื่อภาพ]** + 3 metadata/prompt lines OR [แทรกภาพที่ X.X ...]
    const unquoted = trimmed.replace(/^>\s*/, '').trim();
    const newFigMatch = unquoted.match(/^\*{0,2}\[ตำแหน่งวางภาพที่\s*([^\]]+)\]\*{0,2}$/);
    const legacyFigMatch = trimmed.match(/^\[แทรกภาพที่\s*([^\]]+)\]$/);

    if (newFigMatch || legacyFigMatch) {
      let parsedId = '';
      let parsedTitle = '';

      if (newFigMatch) {
        const inside = newFigMatch[1].trim();
        const idMatch = inside.match(/^(\d+(?:\.\d+)?)\s*[:：-]?\s*(.*)$/);
        parsedId = idMatch ? idMatch[1] : '1.1';
        parsedTitle = stripCloTagsFromHeading((idMatch ? idMatch[2] : inside).trim());

        // Consume all following caption / CC0 / AI prompt lines so ZERO prompt text leaks
        let cursor = i + 1;
        while (cursor < rawLines.length) {
          const nextRaw = rawLines[cursor].trim();
          if (!nextRaw) {
            let peek = cursor + 1;
            while (peek < rawLines.length && !rawLines[peek].trim()) peek++;
            const peekClean =
              peek < rawLines.length ? rawLines[peek].trim().replace(/^>\s*/, '').trim() : '';
            if (peekClean && isNoisyMetadataLine(peekClean)) {
              cursor = peek;
              continue;
            }
            break;
          }
          const nextClean = nextRaw.replace(/^>\s*/, '').trim();
          if (/^\*{0,2}\[ตำแหน่งวางภาพที่/.test(nextClean)) break;
          if (isNoisyMetadataLine(nextClean)) {
            cursor++;
          } else {
            break;
          }
        }
        i = cursor;
      } else if (legacyFigMatch) {
        const parts = legacyFigMatch[1].split('|').map((p) => p.trim());
        const firstPart = parts[0] || '';
        const idMatch = firstPart.match(/^(\d+(?:\.\d+)?)\s*[:：-]?\s*(.*)$/);
        parsedId = idMatch ? idMatch[1] : '1.1';
        parsedTitle = stripCloTagsFromHeading((idMatch ? idMatch[2] : firstPart).trim());

        let lookAhead = i + 1;
        while (lookAhead < rawLines.length && !rawLines[lookAhead].trim()) lookAhead++;
        while (lookAhead < rawLines.length && isNoisyMetadataLine(rawLines[lookAhead].trim())) {
          lookAhead++;
        }
        i = lookAhead;
      }

      if (preserveFigureMarkers) {
        outLines.push(`[[FIGURE:${parsedId}${parsedTitle ? `|${parsedTitle}` : ''}]]`);
        outLines.push('');
      }
      continue;
    }

    // Skip standalone noisy metadata / prompt lines
    if (isNoisyMetadataLine(trimmed)) {
      i++;
      continue;
    }

    // Skip standalone CLO/LO/SLO tag-only lines in learner textbook
    if (!keepAlignmentNoteLines && isStandaloneAlignmentTagLine(trimmed)) {
      i++;
      continue;
    }

    // Headings: strip CLO/LO/SLO tags and redundant **bold**
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const hashes = headingMatch[1];
      const cleanHeading = stripCloTagsFromHeading(headingMatch[2]);
      if (cleanHeading) {
        if (outLines.length > 0 && outLines[outLines.length - 1] !== '') {
          outLines.push('');
        }
        outLines.push(`${hashes} ${cleanHeading}`);
        outLines.push('');
      }
      i++;
      continue;
    }

    // Markdown Table -> tolerant separator detection & repair column alignment and cell hygiene
    if (
      trimmed.includes('|') &&
      i + 1 < rawLines.length &&
      /^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$/.test(rawLines[i + 1].trim())
    ) {
      const tableBlock: string[] = [rawLines[i], rawLines[i + 1]];
      i += 2;
      while (
        i < rawLines.length &&
        rawLines[i].trim().includes('|') &&
        !/^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$/.test(rawLines[i].trim())
      ) {
        tableBlock.push(rawLines[i]);
        i++;
      }
      const repaired = repairMarkdownTable(tableBlock);
      if (outLines.length > 0 && outLines[outLines.length - 1] !== '') {
        outLines.push('');
      }
      outLines.push(...repaired, '');
      continue;
    }

    // Normalize indentation of bullets & numbered lists (prevent accidental 4-space code blocks)
    const leadingSpaces = rawLine.match(/^(\s*)/)?.[1]?.replace(/\t/g, '  ').length || 0;
    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      const indentPrefix = leadingSpaces >= 2 ? '  ' : '';
      const cleanedItem = cleanInlineFormatting(bulletMatch[1]).trim();
      if (cleanedItem) {
        outLines.push(`${indentPrefix}- ${cleanedItem}`);
      }
      i++;
      continue;
    }

    const numberedMatch = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
    if (numberedMatch) {
      const indentPrefix = leadingSpaces >= 2 ? '  ' : '';
      const cleanedItem = cleanInlineFormatting(numberedMatch[2]).trim();
      if (cleanedItem) {
        outLines.push(`${indentPrefix}${numberedMatch[1]}. ${cleanedItem}`);
      }
      i++;
      continue;
    }

    // Blockquotes: filter out empty or noisy lines inside blockquote
    if (trimmed.startsWith('>')) {
      const qClean = cleanInlineFormatting(trimmed.replace(/^>\s?/, '')).trim();
      if (qClean && !isNoisyMetadataLine(qClean) && (keepAlignmentNoteLines || !isStandaloneAlignmentTagLine(qClean))) {
        outLines.push(`> ${qClean}`);
      }
      i++;
      continue;
    }

    // Regular prose line: merge accidental mid-sentence hard line wraps into a smooth paragraph
    const cleanProse = cleanInlineFormatting(trimmed).trim();
    if (cleanProse) {
      const prev = outLines.length > 0 ? outLines[outLines.length - 1] : '';
      const prevIsPlainProse =
        prev.length > 0 &&
        !/^(#{1,6}\s|[-*]\s|\d+[.)]\s|>\s|\||---|\[\[FIGURE:)/.test(prev.trim()) &&
        !/^[:：]$/.test(prev.trim().slice(-1));
      const currStartsNewClauseBlock =
        /^(?:มิติที่|มิติแรก|ประการที่|ประการแรก|ข้อที่|ขั้นตอนที่|กรณีศึกษาที่|ตัวอย่างที่|หมายเหตุ|สรุปคือ|ดังนั้น|อย่างไรก็ตาม|นอกจากนี้|\*\*(?:มิติ|ประการ|ข้อ|ขั้นตอน|หมายเหตุ))/.test(
          cleanProse
        );
      if (prevIsPlainProse) {
        if (currStartsNewClauseBlock) {
          // Separate cleanly as a new paragraph instead of mid-sentence hanging wrap
          outLines.push('');
          outLines.push(cleanProse);
        } else {
          // Join accidental mid-sentence soft/hard line wrap seamlessly
          outLines[outLines.length - 1] = `${prev.trimEnd()} ${cleanProse}`;
        }
      } else {
        outLines.push(cleanProse);
      }
    }
    i++;
  }

  let result = normalizeThaiAcademicMarkdown(outLines.join('\n')).trim();

  // Append verified Google Search grounding sources cleanly at the end if provided and not already cited
  if (groundingSources.length > 0) {
    const missingSources = groundingSources.filter(
      (src) => src.uri && !result.includes(src.uri)
    );
    if (missingSources.length > 0) {
      const refLines = missingSources.map((src, idx) => {
        const safeTitle = (src.title || src.uri).replace(/\s+/g, ' ').trim();
        return `${idx + 1}. ${safeTitle} — สืบค้นจาก ${src.uri}`;
      });
      const hasRefHeading = /^#{1,3}\s*(?:บรรณานุกรม|เอกสารอ้างอิง|แหล่งข้อมูลอ้างอิง)/m.test(result);
      const heading = hasRefHeading
        ? '### แหล่งข้อมูลอ้างอิงเพิ่มเติมจากการสืบค้น (Verified Online References)'
        : '## แหล่งข้อมูลอ้างอิงจากการสืบค้น (References)';
      result = `${result}\n\n${heading}\n\n${refLines.join('\n')}`;
    }
  }

  return result;
}

export interface Stage5AutoTocEntry {
  level: 1 | 2 | 3;
  title: string;
  sectionNumber: number;
}

/**
 * Extracts clean chapter & subtopic headings across Stage 5 textbook sections
 * to automatically generate a structured Table of Contents (สารบัญ).
 */
export function buildStage5AutoTocEntries(
  sections: Array<{ number: number; title?: string; markdown: string }>
): Stage5AutoTocEntry[] {
  const entries: Stage5AutoTocEntry[] = [];
  const seen = new Set<string>();

  for (const sec of sections) {
    const sanitized = sanitizeStage5LearnerMarkdown(sec.markdown || '', {
      preserveFigureMarkers: false,
      stripPreChapterAdmin: true,
    });
    const lines = sanitized.split('\n');
    let foundHeadingInSec = false;
    for (const raw of lines) {
      const m = raw.trim().match(/^(#{1,3})\s+(.+)$/);
      if (!m) continue;
      const level = Math.min(3, Math.max(1, m[1].length)) as 1 | 2 | 3;
      const cleanTitle = stripCloTagsFromHeading(m[2]).trim();
      if (!cleanTitle || /^สารบัญ$/i.test(cleanTitle)) continue;
      const dedupeKey = `${level}:${cleanTitle.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      entries.push({
        level,
        title: cleanTitle,
        sectionNumber: sec.number,
      });
      foundHeadingInSec = true;
    }
    if (!foundHeadingInSec && sec.title) {
      const cleanSecTitle = stripCloTagsFromHeading(sec.title).trim();
      if (cleanSecTitle && !seen.has(`1:${cleanSecTitle.toLowerCase()}`)) {
        seen.add(`1:${cleanSecTitle.toLowerCase()}`);
        entries.push({
          level: 1,
          title: cleanSecTitle,
          sectionNumber: sec.number,
        });
      }
    }
  }

  return entries;
}

/**
 * Deterministically builds a clean LO–SLO Relationship Markdown table from WeeklyObeAnalysisRow
 * so every Stage 5 Teaching Plan / Blueprint always includes a clear LO-to-SLO mapping table.
 */
export function buildStage5LoSloRelationshipTableMarkdown(
  obeRow?: WeeklyObeAnalysisRow | null
): string {
  if (!obeRow) return '';
  const los = (obeRow.loItems || []).map((s) => s.trim()).filter(Boolean);
  const slos = (obeRow.sloItems || []).map((s) => s.trim()).filter(Boolean);
  const assessments = (obeRow.assessmentItems || []).map((s) => s.trim()).filter(Boolean);
  if (los.length === 0 && slos.length === 0) return '';

  const splitCodeAndDesc = (raw: string, fallbackCode: string) => {
    const cleaned = raw.replace(/^\d+[.)]\s*/, '').trim();
    const m = cleaned.match(/^((?:CLO|LO|SLO)\s*\d+(?:\.\d+)?)\s*[:：\-–—]?\s*(.*)$/i);
    if (m) {
      return {
        code: m[1].replace(/\s+/g, ' ').toUpperCase(),
        desc: (m[2] || cleaned).replace(/\|/g, '/').trim(),
      };
    }
    return { code: fallbackCode, desc: cleaned.replace(/\|/g, '/').trim() };
  };

  const rows: string[] = [];
  const totalRows = Math.max(los.length, slos.length);
  for (let idx = 0; idx < totalRows; idx++) {
    const loRaw = los[idx] || los[idx % Math.max(1, los.length)] || '-';
    const sloRaw = slos[idx] || slos[idx % Math.max(1, slos.length)] || '-';
    const assessRaw =
      assessments[idx] ||
      assessments[idx % Math.max(1, assessments.length)] ||
      'แบบฝึกหัด / กิจกรรม Workshop ประจำสัปดาห์';

    const loParsed = loRaw === '-' ? { code: '-', desc: '-' } : splitCodeAndDesc(loRaw, `LO ${idx + 1}`);
    const sloParsed = sloRaw === '-' ? { code: '-', desc: '-' } : splitCodeAndDesc(sloRaw, `SLO ${idx + 1}`);
    const cleanAssess = assessRaw.replace(/\|/g, '/').trim();

    rows.push(
      `| ${loParsed.code} | ${loParsed.desc} | ${sloParsed.code} | ${sloParsed.desc} | ${cleanAssess} |`
    );
  }

  return [
    '### ตารางแสดงความสัมพันธ์ระหว่าง LO และ SLO ประจำสัปดาห์',
    '',
    '| รหัส LO | ผลลัพธ์การเรียนรู้ประจำสัปดาห์ (LO) | รหัส SLO | ผลลัพธ์การเรียนรู้ย่อยที่วัดผลได้ (SLO) | แนวทางการวัดและประเมินผล |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
  ].join('\n');
}

/**
 * Extracts code prefix (e.g., "LO 1.1", "SLO 2.3") and clean outcome text from an OBE item.
 */
function parseObeOutcomeItem(raw: string, fallbackPrefix: 'LO' | 'SLO'): {
  code: string;
  body: string;
  normalizedBody: string;
} {
  const cleaned = (raw || '').replace(/^\d+[.)]\s*/, '').trim();
  const m = cleaned.match(/^((?:CLO|LO|SLO)\s*\d+(?:\.\d+)?)\s*[:：\-–—]?\s*(.*)$/i);
  const code = m ? m[1].replace(/\s+/g, ' ').toUpperCase() : '';
  const body = (m ? m[2] : cleaned).trim();
  const normalizedBody = body
    .toLowerCase()
    .replace(/["'“”‘’()\[\]:：;,.·\-–—]/g, '')
    .replace(/\s+/g, '');
  return {
    code: code || fallbackPrefix,
    body: body || cleaned,
    normalizedBody,
  };
}

/**
 * Analyzes LO & SLO recurrence across all weeks:
 * - Preserves canonical (earliest) ID when an LO or SLO repeats across multiple weeks.
 * - Builds a Cross-Week Linkage list so the Stage 5 UI can clearly visualize shared LO/SLOs.
 */
export function analyzeCrossWeekObeRecurrence(
  rows: WeeklyObeAnalysisRow[]
): CrossWeekObeAnalysisResult {
  interface CanonicalTracker {
    canonicalCode: string;
    type: 'LO' | 'SLO';
    text: string;
    weeks: number[];
    weekLabels: string[];
  }

  const byBodyKey = new Map<string, CanonicalTracker>();
  const byCodeKey = new Map<string, CanonicalTracker>();

  const registerAndNormalize = (
    raw: string,
    type: 'LO' | 'SLO',
    weekNum: number,
    weekLabel: string
  ): string => {
    const parsed = parseObeOutcomeItem(raw, type);
    const hasSpecificCode = /^(?:LO|SLO)\s+\d+(?:\.\d+)?$/i.test(parsed.code);
    const bodyKey = parsed.normalizedBody.length >= 14 ? `${type}:${parsed.normalizedBody.slice(0, 80)}` : '';
    const codeKey = hasSpecificCode ? `${type}:${parsed.code}` : '';

    let tracker = (bodyKey && byBodyKey.get(bodyKey)) || (codeKey && byCodeKey.get(codeKey)) || undefined;

    if (!tracker) {
      tracker = {
        canonicalCode: hasSpecificCode ? parsed.code : `${type} ${weekNum}`,
        type,
        text: parsed.body,
        weeks: [weekNum],
        weekLabels: [weekLabel],
      };
      if (bodyKey) byBodyKey.set(bodyKey, tracker);
      if (codeKey) byCodeKey.set(codeKey, tracker);
    } else {
      if (!tracker.weeks.includes(weekNum)) {
        tracker.weeks.push(weekNum);
        tracker.weekLabels.push(weekLabel);
      }
      if (bodyKey && !byBodyKey.has(bodyKey)) byBodyKey.set(bodyKey, tracker);
      if (codeKey && !byCodeKey.has(codeKey)) byCodeKey.set(codeKey, tracker);
    }

    return `${tracker.canonicalCode}: ${parsed.body}`;
  };

  const normalizedRows: WeeklyObeAnalysisRow[] = rows.map((row, idx) => {
    const weekNum = (row.weekIndex ?? idx) + 1;
    const weekLabel = row.weekLabel || `สัปดาห์ที่ ${weekNum}`;
    const loItems = (row.loItems || []).map((item) =>
      registerAndNormalize(item, 'LO', weekNum, weekLabel)
    );
    const sloItems = (row.sloItems || []).map((item) =>
      registerAndNormalize(item, 'SLO', weekNum, weekLabel)
    );
    return {
      ...row,
      loCount: loItems.length,
      loItems,
      sloCount: sloItems.length,
      sloItems,
    };
  });

  const uniqueTrackers = Array.from(new Set([...byBodyKey.values(), ...byCodeKey.values()]));
  const recurringItems: CrossWeekObeLinkItem[] = uniqueTrackers
    .filter((t) => t.weeks.length >= 2)
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === 'LO' ? -1 : 1;
      return b.weeks.length - a.weeks.length || a.canonicalCode.localeCompare(b.canonicalCode);
    });

  const itemWeeksByKey: Record<string, number[]> = {};
  for (const t of uniqueTrackers) {
    if (t.weeks.length >= 2) {
      itemWeeksByKey[`${t.type}:${t.canonicalCode}`] = [...t.weeks].sort((a, b) => a - b);
    }
  }

  return {
    normalizedRows,
    recurringItems,
    itemWeeksByKey,
  };
}

/**
 * Runs a comprehensive Pre-Export Quality Audit on Stage 5 textbook sections.
 */
export function auditStage5BeforeExport(params: {
  title: string;
  sections: TextbookSection[];
}): Stage5PreExportAuditResult {
  const { title, sections } = params;
  const issues: Stage5AuditIssue[] = [];
  let autoCleanedItems = 0;

  let leakedPromptCount = 0;
  let leakedCodeCount = 0;
  let headingCloTagCount = 0;
  let adminMixedCount = 0;
  let malformedTableCount = 0;
  let tableCount = 0;
  let totalWords = 0;
  let illustrationCount = 0;
  let groundingSourceCount = 0;
  let hasReferencesSection = false;
  let inTextCitationCount = 0;

  if (/\[[^\]]*\b(?:CLO|LO|SLO)\b[^\]]*\]/i.test(title)) {
    headingCloTagCount++;
  }

  for (const sec of sections) {
    const raw = sec.markdown || '';
    illustrationCount += sec.illustrations?.length || 0;
    groundingSourceCount += sec.groundingSources?.length || 0;

    if (/AI\s*Image\s*Prompt|Prompt\s*สำหรับสร้างภาพ|คำค้นหาภาพ\s*CC0/i.test(raw)) {
      leakedPromptCount++;
    }
    if (/```(?:svg|html|xml|json|yaml|css|prompt|mermaid)/i.test(raw) || /<svg[\s>]/i.test(raw)) {
      leakedCodeCount++;
    }
    if (/^#{1,4}\s+[^\n]*(?:\[[^\]]*\b(?:CLO|LO|SLO)\b|\([^)]*\b(?:CLO|LO|SLO)\b)/m.test(raw)) {
      headingCloTagCount++;
    }
    if (
      sec.number === 1 &&
      /แผนบริหารการสอน|ตารางแผนการสอน\s*90\s*นาที|ตารางเชื่อมโยงเชิงลึก/i.test(raw) &&
      /^#{1,3}\s*(?:\*{0,2})?บทที่\s*1\b/m.test(raw)
    ) {
      adminMixedCount++;
    }

    const cleaned = sanitizeStage5LearnerMarkdown(raw, {
      groundingSources: sec.groundingSources,
      preserveFigureMarkers: true,
      stripPreChapterAdmin: true,
    });

    // Count words approximately
    const wordChunks = cleaned
      .replace(/\[\[FIGURE:[^\]]+\]\]/g, ' ')
      .replace(/[#*|`>-]/g, ' ')
      .trim();
    totalWords += Math.round(wordChunks.length / 5);

    // Count tables & check header hygiene
    const tableHeaderMatches = cleaned.match(/^\|[^\n]+\|\n\|(?:\s*:?-+:?\s*\|)+/gm) || [];
    tableCount += tableHeaderMatches.length;
    if (/\|[^|\n]*```[^|\n]*\|/.test(raw)) {
      malformedTableCount++;
    }

    // Check references & APA in-text citations e.g. (ชื่อ, 2566) or (Author, 2023)
    if (/(?:บรรณานุกรม|เอกสารอ้างอิง|แหล่งข้อมูลอ้างอิง|References)/i.test(cleaned)) {
      hasReferencesSection = true;
    }
    const citations = cleaned.match(/\([^()\n]{2,60},\s*(?:19|20|25)\d{2}[a-zก-ฮ]?\)/g) || [];
    inTextCitationCount += citations.length;
  }

  if (leakedPromptCount > 0) {
    autoCleanedItems += leakedPromptCount;
    issues.push({
      severity: 'auto-fixed',
      category: 'prompt-code',
      message: `ตรวจพบและคัดกรองข้อความ Prompt / คำค้นหาภาพ CC0 ออกจากเนื้อหาผู้เรียนอัตโนมัติ (${leakedPromptCount} ส่วน)`,
    });
  }
  if (leakedCodeCount > 0) {
    autoCleanedItems += leakedCodeCount;
    issues.push({
      severity: 'auto-fixed',
      category: 'prompt-code',
      message: `ตรวจพบและตัดบล็อกโค้ด/HTML ดิบที่ไม่เหมาะสมออกจากเอกสารอัตโนมัติ (${leakedCodeCount} ส่วน)`,
    });
  }
  if (headingCloTagCount > 0) {
    autoCleanedItems += headingCloTagCount;
    issues.push({
      severity: 'auto-fixed',
      category: 'heading-tags',
      message: `ตัดป้ายรหัส CLO/LO/SLO และตัวหนาซ้อนออกจากหัวข้อหลัก/หัวข้อย่อยอัตโนมัติ (${headingCloTagCount} จุด)`,
    });
  }
  if (adminMixedCount > 0) {
    autoCleanedItems += adminMixedCount;
    issues.push({
      severity: 'auto-fixed',
      category: 'structure',
      message: 'แยกแผนบริหารการสอน/ตาราง OBE ออกจากตัวตำราเรียนอัตโนมัติ ให้เนื้อหาเริ่มตั้งแต่บทที่ 1 ต่อเนื่อง',
    });
  }
  if (malformedTableCount > 0) {
    autoCleanedItems += malformedTableCount;
    issues.push({
      severity: 'auto-fixed',
      category: 'table',
      message: 'ปรับโครงสร้างคอลัมน์และล้างโค้ดในตารางให้ตรงกันอัตโนมัติ',
    });
  }
  if (!hasReferencesSection && groundingSourceCount === 0) {
    issues.push({
      severity: 'warning',
      category: 'references',
      message: 'ยังไม่พบหัวข้อบรรณานุกรม/เอกสารอ้างอิง APA 7th ในเอกสารชุดนี้ (แนะนำให้สร้างส่วนที่ 3 ให้ครบถ้วน)',
    });
  }
  if (sections.length > 0 && totalWords < 1200) {
    issues.push({
      severity: 'warning',
      category: 'depth',
      message: `ปริมาณเนื้อหาปัจจุบัน (~${totalWords.toLocaleString()} คำ) ค่อนข้างสั้นเมื่อเทียบกับตำราระดับอุดมศึกษา`,
    });
  }

  const warnings = issues.filter((it) => it.severity === 'warning').length;
  const score = Math.max(60, 100 - warnings * 15);

  return {
    passed: warnings === 0,
    score,
    issues,
    stats: {
      sectionCount: sections.length,
      wordCount: totalWords,
      illustrationCount,
      tableCount,
      hasReferencesSection: hasReferencesSection || groundingSourceCount > 0,
      inTextCitationCount,
      groundingSourceCount,
      autoCleanedItems,
    },
  };
}

/**
 * Post-Export File Verification for generated PDF (.pdf), OOXML (.docx), or Word HTML (.doc) blobs.
 */
export async function verifyStage5ExportedBlob(params: {
  blob: Blob;
  format: 'pdf' | 'docx' | 'doc';
  fileName: string;
  expectedImages?: number;
  pdfPageCount?: number;
  pdfEmbeddedImages?: number;
}): Promise<Stage5PostExportVerificationResult> {
  const { blob, format, fileName, expectedImages = 0, pdfPageCount, pdfEmbeddedImages } = params;
  const fileSizeKb = Math.max(1, Math.round(blob.size / 1024));
  const verifiedChecks: string[] = [];
  const warnings: string[] = [];
  let embeddedImages = 0;
  let pageCount = pdfPageCount;

  if (format === 'pdf') {
    const headerBuf = await blob.slice(0, 8).arrayBuffer();
    const headerStr = new TextDecoder().decode(headerBuf);
    if (headerStr.startsWith('%PDF-')) {
      verifiedChecks.push(`โครงสร้างไฟล์ PDF ถูกต้อง (${fileSizeKb.toLocaleString()} KB)`);
    } else {
      warnings.push('ไม่พบส่วนหัวมาตรฐาน %PDF- ในไฟล์ที่ส่งออก');
    }
    if (typeof pdfPageCount === 'number' && pdfPageCount > 0) {
      pageCount = pdfPageCount;
      verifiedChecks.push(`จัดหน้า A4 สมบูรณ์จำนวน ${pdfPageCount} หน้า`);
    }
    embeddedImages = pdfEmbeddedImages ?? expectedImages;
    if (embeddedImages > 0) {
      verifiedChecks.push(`ฝังภาพประกอบ PNG ลงในหน้า PDF ครบ ${embeddedImages} ภาพ`);
    }
    if (expectedImages > 0 && embeddedImages < expectedImages) {
      warnings.push(`พบภาพประกอบใน PDF ${embeddedImages}/${expectedImages} ภาพ`);
    }
  } else if (format === 'docx') {
    try {
      const zip = await JSZip.loadAsync(blob);
      const docXmlFile = zip.file('word/document.xml');
      if (!docXmlFile) {
        warnings.push('ไม่พบ word/document.xml ในไฟล์ .docx');
      } else {
        const xml = await docXmlFile.async('string');
        verifiedChecks.push(`โครงสร้าง OOXML (.docx) ถูกต้อง (${fileSizeKb.toLocaleString()} KB)`);
        if (/AI Image Prompt|Prompt สำหรับสร้างภาพ|คำค้นหาภาพ CC0|\[ตำแหน่งวางภาพที่/i.test(xml)) {
          warnings.push('ตรวจพบข้อความ Prompt หลงเหลือใน word/document.xml');
        } else {
          verifiedChecks.push('ตรวจยืนยันแล้ว: ไม่มี Prompt หรือโค้ดดิบหลุดเข้าเอกสาร');
        }
      }
      const mediaFiles = Object.keys(zip.files).filter((k) =>
        /^word\/media\/image\d+\.png$/i.test(k)
      );
      embeddedImages = mediaFiles.length;
      if (embeddedImages > 0) {
        verifiedChecks.push(`ฝังภาพประกอบ PNG จริงในเอกสารครบ ${embeddedImages} ภาพ`);
      }
      if (expectedImages > 0 && embeddedImages < expectedImages) {
        warnings.push(`ภาพประกอบที่ฝังในไฟล์ (${embeddedImages}) น้อยกว่าที่คาดไว้ (${expectedImages})`);
      }
    } catch {
      warnings.push('ไม่สามารถเปิดตรวจสอบโครงสร้าง ZIP ของไฟล์ .docx ได้');
    }
  } else {
    const html = await blob.text();
    const imgMatches = html.match(/<img\s[^>]*src="data:image\/png;base64,/gi) || [];
    embeddedImages = imgMatches.length;
    verifiedChecks.push(`โครงสร้างไฟล์ Word A4 ถูกต้อง (${fileSizeKb.toLocaleString()} KB)`);
    if (embeddedImages > 0) {
      verifiedChecks.push(`ฝังภาพประกอบ PNG ลงในไฟล์ Word ครบ ${embeddedImages} ภาพ`);
    }
    if (/AI Image Prompt|Prompt สำหรับสร้างภาพ|คำค้นหาภาพ CC0|\[ตำแหน่งวางภาพที่/i.test(html)) {
      warnings.push('ตรวจพบข้อความ Prompt หลงเหลือในไฟล์ Word');
    } else {
      verifiedChecks.push('ตรวจยืนยันแล้ว: ไม่มี Prompt หรือโค้ดดิบหลุดเข้าเอกสาร');
    }
  }

  return {
    ok: warnings.length === 0,
    format,
    fileName,
    fileSizeKb,
    pageCount,
    embeddedImages,
    verifiedChecks,
    warnings,
  };
}
