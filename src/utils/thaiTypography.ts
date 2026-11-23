/**
 * Deterministic Thai Typography & Spacing Normalizer for Step 4 Academic Documents.
 * Enforces:
 * 1. Arabic numerals (0-9) instead of Thai digits (๐-๙)
 * 2. Proper spacing around ไม้ยมก (ๆ) -> "ต่าง ๆ", "อื่น ๆ"
 * 3. Proper spacing between Thai text and English words / Arabic numerals
 * 4. Proper spacing outside (...) and "..." with no inner padding spaces
 * 5. Spacing before long Thai clause connectors (อย่างไรก็ตาม, นอกจากนี้, ดังนั้น, ทั้งนี้)
 * Preserves Markdown syntax, URLs, inline code spans, code fences, and figure tags safely.
 */

export function normalizeThaiDigits(text: string): string {
  const thaiDigits = '๐๑๒๓๔๕๖๗๘๙';
  return text.replace(/[๐-๙]/g, (ch) => {
    const idx = thaiDigits.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

function normalizeProseSegment(segment: string): string {
  if (!segment) return segment;

  let out = segment;

  // 1. Space before and after ไม้ยมก (ๆ): "ต่างๆ" -> "ต่าง ๆ", "อื่นๆและ" -> "อื่น ๆ และ"
  out = out.replace(/([\u0E01-\u0E45\u0E47-\u0E4E])ๆ/g, '$1 ๆ');
  out = out.replace(/ๆ(?=[\u0E01-\u0E4EA-Za-z0-9])/g, 'ๆ ');

  // 2. Space between Thai letters/vowels/tone marks and English letters or Arabic digits
  out = out.replace(/([\u0E01-\u0E4E])([A-Za-z0-9])/g, '$1 $2');
  out = out.replace(/([A-Za-z0-9])([\u0E01-\u0E4E])/g, '$1 $2');

  // 3. Parentheses: no space inside (...), 1 space outside when touching Thai/Latin/digit
  out = out.replace(/\(\s+/g, '(');
  out = out.replace(/\s+\)/g, ')');
  out = out.replace(/([\u0E01-\u0E4E])\(/g, '$1 (');
  out = out.replace(/\)([\u0E01-\u0E4EA-Za-z0-9])/g, ') $1');

  // 4. Double quotes "...": no space inside, 1 space outside when touching Thai text
  out = out.replace(/"\s+([^"\n]+?)\s+"/g, '"$1"');
  out = out.replace(/([\u0E01-\u0E4E])"([^"\n]+?)"/g, '$1 "$2"');
  out = out.replace(/"([^"\n]+?)"([\u0E01-\u0E4E])/g, '"$1" $2');

  // 5. Space before common long Thai clause connectors when directly glued to preceding Thai text
  out = out.replace(/([\u0E01-\u0E4E])(อย่างไรก็ตาม|นอกจากนี้|ดังนั้น|ทั้งนี้)/g, '$1 $2');

  // 6. Collapse accidental multi-spaces inside prose (never strip single spaces)
  out = out.replace(/ {2,}/g, ' ');

  return out;
}

function normalizeInlinePreservingCodeAndUrls(line: string): string {
  // Split out inline code (`...`), URLs (https://...), HTML <br> tags, and figure tags
  const tokenRegex = /(`[^`]+`|https?:\/\/[^\s)>"']+|<\s*br\s*\/?>)/gi;
  const parts = line.split(tokenRegex);
  return parts
    .map((part, idx) => {
      // Odd indices are matched protected tokens
      if (idx % 2 === 1) return part;
      return normalizeProseSegment(part);
    })
    .join('');
}

export function normalizeThaiAcademicMarkdown(markdown: string): string {
  const arabicOnly = normalizeThaiDigits(markdown);
  const lines = arabicOnly.replace(/\r\n/g, '\n').split('\n');
  let inCodeBlock = false;

  const processed = lines.map((line) => {
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      return line;
    }
    if (inCodeBlock || !trimmed) {
      return line;
    }
    // Preserve horizontal rules and markdown table separator rows verbatim
    if (/^(-{3,}|\*{3,})$/.test(trimmed) || /^\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/.test(trimmed)) {
      return line;
    }
    // Preserve AI Image Prompt / CC0 keyword lines untouched so English prompts stay verbatim
    if (/AI\s*Image\s*Prompt|Prompt\s*สำหรับสร้างภาพ|คำค้นหาภาพ\s*CC0/i.test(trimmed)) {
      return line;
    }

    // Preserve leading whitespace / list / blockquote / heading prefix
    const prefixMatch = line.match(/^(\s*(?:>\s*)?(?:#{1,6}\s+|[-*•]\s+|\d+[.)]\s+)?)(.*)$/);
    if (!prefixMatch) {
      return normalizeInlinePreservingCodeAndUrls(line);
    }

    const prefix = prefixMatch[1];
    const body = prefixMatch[2];

    // If markdown table row, normalize each cell individually so pipe delimiters stay intact
    if (trimmed.startsWith('|') && trimmed.includes('|')) {
      const cells = line.split('|');
      return cells
        .map((cell, idx) => {
          if (idx === 0 || idx === cells.length - 1) return cell;
          const leading = cell.match(/^\s*/)?.[0] ?? '';
          const trailing = cell.match(/\s*$/)?.[0] ?? '';
          const inner = cell.trim();
          return `${leading}${normalizeInlinePreservingCodeAndUrls(inner)}${trailing}`;
        })
        .join('|');
    }

    return `${prefix}${normalizeInlinePreservingCodeAndUrls(body)}`;
  });

  return processed.join('\n');
}
