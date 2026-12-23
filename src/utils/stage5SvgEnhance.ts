/**
 * Shared Stage 5 illustration readability & figure-label utilities.
 * Pure TypeScript (zero DOM dependency) so it runs identically on both
 * Node 22 native ESM server (`server/textbookGenerator.ts`) and browser client
 * (`AcademicMarkdown.tsx`, `stage5IllustrationPng.ts`, `stage5DocxBuilder.ts`, `TextbookStudio.tsx`).
 */

import { wrapThaiWordsCleanly } from './stage5DiagramRenderer.ts';

/**
 * Formats the clean figure label displayed BELOW each Stage 5 image:
 * e.g. `ภาพที่ 1.1: แผนภาพโครงสร้างและแนวคิดหลัก` (or `ภาพที่ 1.1` when no title exists).
 * Strictly omits image descriptions, AI prompts, CLO tags, and duplicated `ภาพที่` prefixes.
 */
export function formatStage5FigureLabel(figureId: string, rawTitle?: string): string {
  const cleanId = (figureId || '').trim().replace(/^ภาพที่\s*/i, '').trim() || '1';
  let title = (rawTitle || '')
    .replace(/\*\*/g, '')
    .replace(/\[(?:CLO|LO|SLO)\s*\d[^\]]*\]/gi, '')
    .replace(/^\s*(?:ตำแหน่งวาง)?ภาพที่\s*\d+(?:\.\d+)?\s*[:：\-–—]?\s*/i, '')
    .replace(/^\s*(?:Figure|Fig\.?)\s*\d+(?:\.\d+)?\s*[:：\-–—]?\s*/i, '')
    .replace(/^\s*(?:คำอธิบาย(?:ใต้)?ภาพ|คำบรรยาย(?:ใต้)?ภาพ)\s*[:：]?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Keep label concise so it acts strictly as a figure title — never a long paragraph description
  if (title.length > 95) {
    const cut = title.lastIndexOf(' ', 92);
    title = `${title.slice(0, cut > 50 ? cut : 92).trim()}…`;
  }

  return title ? `ภาพที่ ${cleanId}: ${title}` : `ภาพที่ ${cleanId}`;
}

/**
 * Strips course code and course name (รหัสวิชา / ชื่อวิชา) from Stage 5 subtitle/header strings
 * while keeping week number or subtopic metadata intact.
 */
export function stripCourseInfoFromStage5Text(text?: string, courseLabel?: string): string {
  let out = (text || '').trim();
  if (!out) return '';

  if (courseLabel && courseLabel.trim()) {
    const cleanCourse = courseLabel.trim();
    const escapedFull = cleanCourse.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escapedFull, 'gi'), '');

    const codeMatch = cleanCourse.match(/^[A-Za-z]{2,6}[\s-]?\d{3,6}[A-Za-z]?/);
    if (codeMatch) {
      const escapedCode = codeMatch[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(`\\b${escapedCode}\\b`, 'gi'), '');
    }
    const afterCode = cleanCourse.replace(/^[A-Za-z]{2,6}[\s-]?\d{3,6}[A-Za-z]?\s*[-–—:|]?\s*/, '').trim();
    if (afterCode.length >= 4) {
      const escapedTitle = afterCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(escapedTitle, 'gi'), '');
    }
  }

  out = out
    .replace(/(?:รหัสวิชา|ชื่อวิชา|รายวิชา)\s*[:：]?\s*[^|·\n]+/gi, '')
    .replace(/\b[A-Z]{2,6}[\s-]?\d{3,6}[A-Z]?\b/g, '')
    .replace(/^[\s|·\-–—:：]+/, '')
    .replace(/[\s|·\-–—:：]+$/, '')
    .replace(/\s*[|·]\s*[|·]\s*/g, ' · ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return out;
}

interface ParsedSvgTextNode {
  fullMatch: string;
  start: number;
  end: number;
  openTag: string;
  innerHtml: string;
  plainText: string;
  x: number;
  y: number;
  fontSize: number;
  isBold: boolean;
  remove: boolean;
  canHoist: boolean;
}

function decodeBasicXml(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function escapeXmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseNumericAttr(tag: string, attrName: string): number | null {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*["']\\s*([+-]?\\d+(?:\\.\\d+)?)`, 'i');
  const m = tag.match(re);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function parseFontSize(openTag: string, innerHtml: string): number {
  const attrSize = parseNumericAttr(openTag, 'font-size');
  if (attrSize !== null && attrSize > 0) return attrSize;
  const styleMatch = openTag.match(/font-size\s*:\s*(\d+(?:\.\d+)?)/i);
  if (styleMatch) {
    const n = Number(styleMatch[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const innerSize = parseNumericAttr(innerHtml, 'font-size');
  if (innerSize !== null && innerSize > 0) return innerSize;
  return 14;
}

function setOrReplaceAttr(tag: string, attrName: string, value: string): string {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"[^"]*"|'[^']*')`, 'i');
  if (re.test(tag)) {
    return tag.replace(re, `${attrName}="${value}"`);
  }
  return tag.replace(/>$/, ` ${attrName}="${value}">`);
}

function isCourseOrDescriptionNoiseText(plainText: string, courseLabel?: string): boolean {
  const t = plainText.replace(/\s+/g, ' ').trim();
  if (!t) return false;

  if (
    /^(?:คำอธิบาย(?:ใต้)?ภาพ|คำบรรยาย(?:ใต้)?ภาพ|สาระสำคัญของภาพประกอบ|หมายเหตุประกอบภาพ)\s*[:：]?/i.test(t)
  ) {
    return true;
  }

  if (/^(?:รหัสวิชา|ชื่อวิชา|รายวิชา)\s*[:：]/i.test(t)) {
    return true;
  }
  if (/^[A-Z]{2,6}[\s-]?\d{3,6}[A-Z]?(?:\s+[-–—:]?\s*.*)?$/.test(t) && t.length <= 90) {
    return true;
  }
  if (courseLabel && courseLabel.trim().length >= 4) {
    const cleanCourse = courseLabel.trim().toLowerCase();
    const lowerT = t.toLowerCase();
    if (lowerT.includes(cleanCourse)) return true;
    const codeMatch = cleanCourse.match(/^[a-z]{2,6}[\s-]?\d{3,6}[a-z]?/);
    if (codeMatch && lowerT.includes(codeMatch[0])) return true;
  }

  if (/^(?:ภาพที่|Figure|Fig\.?)\s*\d+(?:\.\d+)?\s*[:：\-–—]?\s*$/i.test(t)) {
    return true;
  }

  return false;
}

/**
 * Checks whether the byte offset `pos` in an SVG string sits inside a transformed `<g>`
 * or non-visual container (`<defs>`, `<clipPath>`, `<mask>`, `<pattern>`), so we only
 * hoist `<text>` elements whose coordinates are safe in root SVG space.
 */
function isSafeToHoistToTopLayer(svg: string, pos: number): boolean {
  const before = svg.slice(0, pos);
  const tagRegex = /<\/?(defs|clipPath|mask|pattern|g)\b([^>]*)>/gi;
  const stack: Array<{ tag: string; blocksHoist: boolean }> = [];
  let m: RegExpExecArray | null;

  while ((m = tagRegex.exec(before)) !== null) {
    const full = m[0];
    const tagName = m[1].toLowerCase();
    const attrs = m[2] || '';
    if (full.startsWith('</')) {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === tagName) {
          stack.splice(i, 1);
          break;
        }
      }
    } else if (!full.endsWith('/>')) {
      const blocksHoist =
        tagName !== 'g' || /\btransform\s*=|\bclip-path\s*=|\bopacity\s*=/i.test(attrs);
      stack.push({ tag: tagName, blocksHoist });
    }
  }

  return !stack.some((entry) => entry.blocksHoist);
}

/**
 * Enhances any Stage 5 SVG illustration (both newly generated and previously saved) so that:
 * 1. Structured 3-layer diagrams (`<g id="layer-text">`) pass straight through untouched.
 * 2. Legacy freeform SVGs have all root-space `<text>` elements hoisted to the TOPMOST layer
 *    (right before `</svg>`) so boxes, shapes, icons, and arrows NEVER cover text.
 * 3. Text is enlarged for effortless A4 readability and overly long single-line labels are
 *    wrapped cleanly along real Thai word boundaries (`Intl.Segmenter`).
 * 4. Overlapping vertical `<text>` lines in the same column/card are separated cleanly.
 * 5. Any in-image `ภาพที่ X.X:` prefix, image description banner, or course code/name is removed.
 */
export function enhanceStage5SvgForReadability(
  rawSvg: string,
  options?: { courseLabel?: string }
): string {
  const trimmed = (rawSvg || '').trim();
  if (!trimmed || !/<svg[\s>]/i.test(trimmed)) return rawSvg;

  // Fast-path: deterministic 3-layer Stage 5 diagrams already guarantee topmost text, Thai word wrapping & sizing
  if (/<g\b[^>]*\bid\s*=\s*["']layer-text["']/i.test(trimmed)) {
    return trimmed;
  }

  let vbX = 0;
  let vbY = 0;
  let vbW = 800;
  let vbH = 440;
  const vbMatch = trimmed.match(
    /viewBox\s*=\s*["']\s*([+-]?[\d.]+)\s+([+-]?[\d.]+)\s+([\d.]+)\s+([\d.]+)\s*["']/i
  );
  if (vbMatch) {
    vbX = Number(vbMatch[1]) || 0;
    vbY = Number(vbMatch[2]) || 0;
    vbW = Number(vbMatch[3]) || 800;
    vbH = Number(vbMatch[4]) || 440;
  }

  const minBodyFont = Math.max(15, Math.min(18, Math.round(vbW * 0.0185)));
  const minHeadingFont = Math.max(18, Math.min(23, Math.round(vbW * 0.023)));
  const maxSafeFont = Math.max(25, Math.round(vbW * 0.032));

  // Detect and drop legacy bottom description box from older fallback SVGs
  let working = trimmed.replace(
    /<rect\b[^>]*\by\s*=\s*["']2[5-9]\d["'][^>]*\bheight\s*=\s*["']1[1-6]\d["'][^>]*\/>(?=\s*<text[^>]*>[^<]*สาระสำคัญของภาพประกอบ)/gi,
    ''
  );

  const textRegex = /(<text\b[^>]*>)([\s\S]*?)(<\/text>)/gi;
  const nodes: ParsedSvgTextNode[] = [];
  let match: RegExpExecArray | null;

  while ((match = textRegex.exec(working)) !== null) {
    const openTag = match[1];
    let innerHtml = match[2];
    const plainText = decodeBasicXml(innerHtml.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    const x = parseNumericAttr(openTag, 'x') ?? 0;
    const y = parseNumericAttr(openTag, 'y') ?? 0;
    const origSize = parseFontSize(openTag, innerHtml);
    const isBold =
      /font-weight\s*=\s*["']?(?:bold|[6-9]00)["']?/i.test(openTag) ||
      /font-weight\s*:\s*(?:bold|[6-9]00)/i.test(openTag);

    let remove = isCourseOrDescriptionNoiseText(plainText, options?.courseLabel);

    if (!remove && /^(?:ภาพที่|Figure|Fig\.?)\s*\d+(?:\.\d+)?\s*[:：\-–—]\s*/i.test(plainText)) {
      innerHtml = innerHtml.replace(
        /^(\s*(?:<tspan\b[^>]*>)?\s*)(?:ภาพที่|Figure|Fig\.?)\s*\d+(?:\.\d+)?\s*[:：\-–—]\s*/i,
        '$1'
      );
      const strippedPlain = decodeBasicXml(innerHtml.replace(/<[^>]+>/g, ' ')).trim();
      if (!strippedPlain) {
        remove = true;
      }
    }

    if (!remove && vbH <= 460 && y >= 305 && working.includes('สาระสำคัญของภาพประกอบ')) {
      remove = true;
    }

    let targetSize = origSize;
    if (origSize < minBodyFont) {
      targetSize = Math.min(minBodyFont, Math.round(origSize * 1.28 + 1));
    } else if (isBold && origSize < minHeadingFont) {
      targetSize = Math.min(minHeadingFont, Math.round(origSize * 1.18));
    }
    targetSize = Math.min(maxSafeFont, Math.max(minBodyFont, targetSize));

    const canHoist =
      !remove &&
      !/\btransform\s*=/i.test(openTag) &&
      isSafeToHoistToTopLayer(working, match.index);

    nodes.push({
      fullMatch: match[0],
      start: match.index,
      end: match.index + match[0].length,
      openTag,
      innerHtml,
      plainText,
      x,
      y,
      fontSize: targetSize,
      isBold,
      remove,
      canHoist,
    });
  }

  // Anti-overlap vertical solver across active text nodes
  const activeNodes = nodes.filter((n) => !n.remove);
  const sortedByY = [...activeNodes].sort((a, b) => a.y - b.y);
  const xBucketTolerance = Math.max(90, vbW * 0.14);
  let maxObservedY = vbH;

  for (let idx = 0; idx < sortedByY.length; idx++) {
    const curr = sortedByY[idx];
    if (curr.y <= 0) continue;

    for (let prevIdx = idx - 1; prevIdx >= 0; prevIdx--) {
      const prev = sortedByY[prevIdx];
      if (prev.y <= 0) continue;
      if (curr.y - prev.y > 96) break;
      if (Math.abs(curr.x - prev.x) <= xBucketTolerance) {
        const minGap = Math.max(prev.fontSize, curr.fontSize) * 1.38;
        if (curr.y - prev.y < minGap) {
          curr.y = Math.round((prev.y + minGap) * 10) / 10;
          if (curr.y + curr.fontSize > maxObservedY) {
            maxObservedY = curr.y + curr.fontSize;
          }
        }
        break;
      }
    }
  }

  // Build updated text elements; collect hoistable ones to place on the TOPMOST layer!
  const hoistedTextElements: Array<{ order: number; svg: string }> = [];
  let result = working;

  for (let idx = nodes.length - 1; idx >= 0; idx--) {
    const node = nodes[idx];
    if (node.remove) {
      result = result.slice(0, node.start) + result.slice(node.end);
      continue;
    }

    let nextOpenTag = node.openTag;
    nextOpenTag = nextOpenTag.replace(/font-size\s*:\s*[\d.]+(?:px|pt|em)?\s*;?/gi, '');
    nextOpenTag = setOrReplaceAttr(nextOpenTag, 'font-size', String(node.fontSize));
    if (!/\bfont-family\s*=/i.test(nextOpenTag)) {
      nextOpenTag = setOrReplaceAttr(nextOpenTag, 'font-family', 'Kanit, sans-serif');
    }
    if (node.y > 0 && /\by\s*=/i.test(nextOpenTag)) {
      nextOpenTag = setOrReplaceAttr(nextOpenTag, 'y', String(node.y));
    }

    const minTspanDy = Math.round(node.fontSize * 1.42);
    let nextInner = node.innerHtml
      .replace(/\bdy\s*=\s*["'](\d+(?:\.\d+)?)(px)?["']/gi, (full, numStr, unit) => {
        const val = Number(numStr);
        if (Number.isFinite(val) && val > 0 && val < minTspanDy) {
          return `dy="${minTspanDy}${unit || ''}"`;
        }
        return full;
      })
      .replace(/\bfont-size\s*=\s*["'](\d+(?:\.\d+)?)(px)?["']/gi, (full, numStr, unit) => {
        const val = Number(numStr);
        if (Number.isFinite(val) && val > 0 && val < minBodyFont) {
          return `font-size="${minBodyFont}${unit || ''}"`;
        }
        return full;
      });

    // If a single-line plain text (no <tspan>) is overly wide for the canvas, wrap cleanly at Thai word boundaries
    const hasTspan = /<tspan\b/i.test(nextInner);
    if (!hasTspan) {
      const cleanPlain = decodeBasicXml(nextInner).replace(/\s+/g, ' ').trim();
      const maxUnitsForCanvas = Math.max(24, Math.floor((vbW - 72) / (node.fontSize * 0.54)));
      if (cleanPlain.length > maxUnitsForCanvas + 4) {
        const wrapped = wrapThaiWordsCleanly(cleanPlain, maxUnitsForCanvas, 2);
        if (wrapped.length > 1) {
          nextInner = wrapped
            .map((ln, lIdx) =>
              lIdx === 0
                ? `<tspan x="${node.x}" dy="0">${escapeXmlText(ln)}</tspan>`
                : `<tspan x="${node.x}" dy="${minTspanDy}">${escapeXmlText(ln)}</tspan>`
            )
            .join('');
        }
      }
    }

    const rebuilt = `${nextOpenTag}${nextInner}</text>`;
    if (node.canHoist) {
      // Remove from original lower layer and queue for TOPMOST layer!
      result = result.slice(0, node.start) + result.slice(node.end);
      hoistedTextElements.push({ order: idx, svg: rebuilt });
    } else {
      result = result.slice(0, node.start) + rebuilt + result.slice(node.end);
    }
  }

  // Append all hoisted text elements at the VERY END of <svg> so text is ALWAYS on top!
  if (hoistedTextElements.length > 0) {
    hoistedTextElements.sort((a, b) => a.order - b.order);
    const topLayerXml = `\n  <g data-stage5-top-text="true">\n    ${hoistedTextElements
      .map((item) => item.svg)
      .join('\n    ')}\n  </g>\n`;
    const closeIdx = result.toLowerCase().lastIndexOf('</svg>');
    if (closeIdx >= 0) {
      result = result.slice(0, closeIdx) + topLayerXml + result.slice(closeIdx);
    }
  }

  if (maxObservedY > vbH - 8 && vbMatch) {
    const expandedH = Math.ceil(maxObservedY + 18);
    result = result.replace(
      /viewBox\s*=\s*["'][^"']+["']/i,
      `viewBox="${vbX} ${vbY} ${vbW} ${expandedH}"`
    );
    result = result.replace(
      /(<svg\b[^>]*\bheight\s*=\s*["'])\d+(?:\.\d+)?(["'])/i,
      `$1${expandedH}$2`
    );
  }

  return result;
}
