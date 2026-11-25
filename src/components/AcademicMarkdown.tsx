import React from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import type { TextbookIllustration } from '../types/document';
import { normalizeThaiAcademicMarkdown } from '../utils/thaiTypography';

export interface FigureRegenerateRequest {
  figureId: string;
  title: string;
  caption: string;
  cc0Keywords: string;
  cc0Source: string;
  aiImagePrompt?: string;
}

interface AcademicMarkdownProps {
  content: string;
  illustrations?: TextbookIllustration[];
  onRegenerateIllustration?: (req: FigureRegenerateRequest) => void;
  regeneratingFigureId?: string | null;
  variant?: 'default' | 'stage5-kanit';
}

function renderInline(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(<br\s*\/?>|\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (/^<br\s*\/?>$/i.test(token)) {
      tokens.push(<br key={match.index} />);
    } else if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={match.index} className="font-semibold text-slate-950">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={match.index}
          className="font-mono text-[0.88em] bg-slate-100 text-slate-900 px-1.5 py-0.5 rounded"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(
        <em key={match.index} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/.test(trimmed);
}

function parseTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

export const AcademicMarkdown: React.FC<AcademicMarkdownProps> = ({
  content,
  illustrations = [],
  onRegenerateIllustration,
  regeneratingFigureId,
  variant = 'default',
}) => {
  const isStage5Kanit = variant === 'stage5-kanit';
  const lines = normalizeThaiAcademicMarkdown(content).replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let keyCounter = 0;
  let figureIndex = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push(<hr key={keyCounter++} className="my-5 border-slate-200" />);
      i++;
      continue;
    }

    // Illustrated Figure Block — Supports BOTH new prompt format:
    //   > **[ตำแหน่งวางภาพที่ X.X: ชื่อภาพ]**
    //   > *คำบรรยายใต้ภาพ:* ...
    //   > *คำค้นหาภาพ CC0 (Wikimedia Commons / Rawpixel / PxHere):* `"..."`
    //   > *Prompt สำหรับสร้างภาพ (AI Image Prompt):* `"..."`
    // AND legacy format:
    //   [แทรกภาพที่ X.X: ... | คำค้นหา CC0: "..." | แหล่งแนะนำ: ...]
    const unquotedLine = trimmed.replace(/^>\s*/, '').trim();
    const newFigMatch = unquotedLine.match(/^\*{0,2}\[ตำแหน่งวางภาพที่\s*([^\]]+)\]\*{0,2}$/);
    const legacyFigMatch = trimmed.match(/^\[แทรกภาพที่\s*([^\]]+)\]$/);

    if (newFigMatch || legacyFigMatch) {
      let parsedId = `${figureIndex + 1}`;
      let parsedTitle = '';
      let captionText = '';
      let parsedKeywords = '';
      let parsedSource = 'Wikimedia Commons / Rawpixel / PxHere';
      let parsedAiPrompt = '';

      if (newFigMatch) {
        const inside = newFigMatch[1].trim();
        const idMatch = inside.match(/^(\d+(?:\.\d+)?)\s*[:：-]?\s*(.*)$/);
        parsedId = idMatch ? idMatch[1] : `${figureIndex + 1}`;
        parsedTitle = (idMatch ? idMatch[2] : inside).trim() || inside;

        let cursor = i + 1;
        while (cursor < lines.length) {
          const rawNext = lines[cursor].trim();
          if (!rawNext) break;
          const nextClean = rawNext.replace(/^>\s*/, '').trim();
          if (/^\*{0,2}\[ตำแหน่งวางภาพที่/.test(nextClean)) break;

          if (/^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ/i.test(nextClean)) {
            captionText = nextClean
              .replace(/^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ[^:：]*[:：]\*{0,2}\s*/i, '')
              .replace(/^\*+|\*+$/g, '')
              .trim();
            cursor++;
          } else if (/คำค้นหาภาพ\s*CC0|คำค้นหา\s*CC0/i.test(nextClean)) {
            const kwMatch = nextClean.match(/["“`]([^"”`]+)["”`]/);
            parsedKeywords = kwMatch
              ? kwMatch[1].replace(/^["“]|["”]$/g, '').trim()
              : nextClean.replace(/^[^:：]*[:：]\*{0,2}\s*/, '').replace(/[`*"“”]/g, '').trim();
            cursor++;
          } else if (/AI\s*Image\s*Prompt|Prompt\s*สำหรับสร้างภาพ/i.test(nextClean)) {
            const prMatch = nextClean.match(/["“`]([^"”`]+)["”`]/);
            parsedAiPrompt = prMatch
              ? prMatch[1].replace(/^["“]|["”]$/g, '').trim()
              : nextClean.replace(/^[^:：]*[:：]\*{0,2}\s*/, '').replace(/[`*"“”]/g, '').trim();
            cursor++;
          } else {
            break;
          }
        }
        i = cursor;
      } else if (legacyFigMatch) {
        const parts = legacyFigMatch[1].split('|').map((p) => p.trim());
        const firstPart = parts[0] || legacyFigMatch[1];
        const idMatch = firstPart.match(/^(\d+(?:\.\d+)?)\s*[:：-]?\s*(.*)$/);
        parsedId = idMatch ? idMatch[1] : `${figureIndex + 1}`;
        parsedTitle = (idMatch ? idMatch[2] : firstPart).trim() || firstPart;
        const searchPart = parts.find((p) => p.includes('คำค้นหา')) || parts[1] || '';
        const kwMatch = searchPart.match(/["“]([^"”]+)["”]/);
        parsedKeywords = kwMatch
          ? kwMatch[1].trim()
          : searchPart.replace(/^คำค้นหา\s*CC0\s*[:：]?\s*/i, '').trim();
        const sourcePart = parts.find((p) => p.includes('แหล่งแนะนำ')) || parts[2] || '';
        parsedSource =
          sourcePart.replace(/^แหล่งแนะนำ\s*[:：]?\s*/i, '').trim() || 'Wikimedia Commons / Rawpixel / PxHere';

        let lookAhead = i + 1;
        while (lookAhead < lines.length && lines[lookAhead].trim() === '') {
          lookAhead++;
        }
        if (lookAhead < lines.length && /^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ/.test(lines[lookAhead].trim())) {
          captionText = lines[lookAhead]
            .trim()
            .replace(/^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ[^:：]*[:：]\*{0,2}\s*/, '')
            .replace(/\*\*/g, '')
            .trim();
          i = lookAhead + 1;
        } else {
          i++;
        }
      }

      const matched =
        illustrations.find((ill) => ill.figureId === parsedId) ||
        illustrations[figureIndex] ||
        null;
      figureIndex++;

      const effectiveCaption = captionText || matched?.caption || parsedTitle;
      const effectiveAiPrompt = parsedAiPrompt || matched?.aiImagePrompt || '';
      const isRegenerating = regeneratingFigureId === parsedId;

      blocks.push(
        <figure
          key={keyCounter++}
          data-figure-id={parsedId}
          className="my-5 bg-white border border-slate-300 rounded-lg overflow-hidden break-inside-avoid"
        >
          {matched?.svgMarkup ? (
            <div className="p-3 bg-slate-50/60 border-b border-slate-200">
              <div
                data-svg-figure="true"
                className="w-full [&>svg]:w-full [&>svg]:h-auto [&>svg]:block [&>svg]:mx-auto"
                dangerouslySetInnerHTML={{ __html: matched.svgMarkup }}
              />
            </div>
          ) : (
            <div className="p-5 bg-slate-50 border-b border-dashed border-slate-300 text-xs text-slate-600 text-center">
              ยังไม่ได้สร้างภาพประกอบวิชาการสำหรับภาพที่ {parsedId}: {parsedTitle}
            </div>
          )}

          <figcaption className="px-4 py-3 bg-white space-y-1.5">
            <div className="flex items-start justify-between gap-3">
              <div
                className={`${
                  isStage5Kanit ? 'text-[12pt] leading-[1.45]' : 'text-xs leading-relaxed'
                } text-slate-800 space-y-0.5`}
              >
                <div className="font-bold text-slate-950">
                  ตำแหน่งวางภาพที่ {parsedId}: {parsedTitle}
                </div>
                {effectiveCaption && effectiveCaption !== parsedTitle && (
                  <p className="text-slate-700">
                    <span className="font-medium text-slate-800">คำบรรยายใต้ภาพ:</span> {effectiveCaption}
                  </p>
                )}
              </div>
              {onRegenerateIllustration && (
                <button
                  type="button"
                  disabled={Boolean(regeneratingFigureId)}
                  onClick={() =>
                    onRegenerateIllustration({
                      figureId: parsedId,
                      title: parsedTitle,
                      caption: effectiveCaption,
                      cc0Keywords: parsedKeywords,
                      cc0Source: parsedSource,
                      aiImagePrompt: effectiveAiPrompt,
                    })
                  }
                  className="no-print inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-blue-800 bg-slate-50 hover:bg-blue-50 border border-slate-200 rounded transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  {isRegenerating ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>กำลังวาด...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-3 h-3" />
                      <span>{matched?.svgMarkup ? 'วาดภาพใหม่' : 'สร้างภาพประกอบ'}</span>
                    </>
                  )}
                </button>
              )}
            </div>
            {(parsedKeywords || parsedSource) && (
              <div className="text-[11px] text-slate-500">
                <span className="font-medium text-slate-600">คำค้นหาภาพ CC0 ({parsedSource}):</span>{' '}
                {parsedKeywords ? `"${parsedKeywords}"` : '-'}
              </div>
            )}
            {effectiveAiPrompt && (
              <div className="text-[11px] text-slate-500 font-mono leading-relaxed">
                <span className="font-sans font-medium text-slate-600">AI Image Prompt:</span> &quot;{effectiveAiPrompt}&quot;
              </div>
            )}
          </figcaption>
        </figure>
      );
      continue;
    }

    // Headings (Left-aligned, zero indent, clear space before H1–H2)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      if (level === 1) {
        blocks.push(
          <h2
            key={keyCounter++}
            className={`${
              isStage5Kanit ? 'text-[14pt]' : 'text-[20px]'
            } font-bold text-slate-950 text-left indent-0 mt-6 mb-2 leading-snug`}
          >
            {renderInline(headingText)}
          </h2>
        );
      } else if (level === 2) {
        blocks.push(
          <h3
            key={keyCounter++}
            className={`${
              isStage5Kanit ? 'text-[14pt]' : 'text-[18px]'
            } font-bold text-slate-900 text-left indent-0 mt-5 mb-2 leading-snug`}
          >
            {renderInline(headingText)}
          </h3>
        );
      } else {
        blocks.push(
          <h4
            key={keyCounter++}
            className={`${
              isStage5Kanit ? 'text-[12pt]' : 'text-[16px]'
            } font-bold text-slate-900 text-left indent-0 mt-4 mb-1.5 leading-snug`}
          >
            {renderInline(headingText)}
          </h4>
        );
      }
      i++;
      continue;
    }

    // Markdown table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = parseTableRow(lines[i]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && !isTableSeparator(lines[i])) {
        rows.push(parseTableRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={keyCounter++} className="my-4 overflow-x-auto border border-slate-300 rounded-md">
          <table
            className={`w-full text-left border-collapse ${
              isStage5Kanit ? 'text-[12pt] leading-[1.45]' : 'text-[13px] leading-relaxed'
            }`}
          >
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-slate-800 font-semibold">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="py-2 px-3 border-r border-slate-200 last:border-r-0 align-top">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="align-top">
                  {headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className="py-2 px-3 border-r border-slate-200 last:border-r-0 text-slate-800 tabular-nums"
                    >
                      {renderInline(row[cIdx] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote (hairline border, NO thick border-l-4)
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={keyCounter++}
          className={`my-3 px-4 py-3 bg-slate-50 border border-slate-200 rounded-md ${
            isStage5Kanit ? 'text-[12pt] leading-[1.5]' : 'text-sm leading-relaxed'
          } text-slate-800 text-left indent-0 space-y-1.5`}
        >
          {quoteLines.map((ql, idx) => (
            <p key={idx} className="text-left indent-0">{renderInline(ql)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Checklist or unordered list (Left-aligned, no first-line indent)
    if (/^(\[[ xX]\]|[-*•]\s+)/.test(trimmed) || /^-\s+\[[ xX]\]/.test(trimmed)) {
      const items: Array<{ checked: boolean | null; text: string }> = [];
      while (i < lines.length) {
        const t = lines[i].trim();
        const checkMatch = t.match(/^(?:[-*]\s+)?\[([ xX])\]\s*(.+)$/);
        const ulMatch = t.match(/^[-*•]\s+(.+)$/);
        if (checkMatch) {
          items.push({ checked: checkMatch[1].toLowerCase() === 'x', text: checkMatch[2] });
          i++;
        } else if (ulMatch) {
          items.push({ checked: null, text: ulMatch[1] });
          i++;
        } else {
          break;
        }
      }
      blocks.push(
        <ul
          key={keyCounter++}
          className={`mt-0 mb-[6pt] space-y-1 ${
            isStage5Kanit ? 'text-[12pt] leading-[1.5]' : 'text-sm leading-[1.45]'
          } text-slate-800 text-left indent-0 pl-6 list-disc`}
        >
          {items.map((item, idx) => (
            <li key={idx} className={item.checked !== null ? 'list-none -ml-6 flex items-start gap-2 text-left indent-0' : 'text-left indent-0'}>
              {item.checked !== null && (
                <input
                  type="checkbox"
                  checked={item.checked}
                  readOnly
                  className="mt-1 h-3.5 w-3.5 rounded border-slate-300 text-blue-800"
                />
              )}
              <span>{renderInline(item.text)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list (Left-aligned, no first-line indent)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push(
        <ol
          key={keyCounter++}
          className={`mt-0 mb-[6pt] space-y-1 ${
            isStage5Kanit ? 'text-[12pt] leading-[1.5]' : 'text-sm leading-[1.45]'
          } text-slate-800 text-left indent-0 pl-6 list-decimal`}
        >
          {items.map((item, idx) => (
            <li key={idx} className="text-left indent-0">{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Code block
    if (trimmed.startsWith('```')) {
      i++;
      const codeLines: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre
          key={keyCounter++}
          className="my-3 p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono text-slate-900 overflow-x-auto leading-relaxed"
        >
          {codeLines.join('\n')}
        </pre>
      );
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s+|[-*•]\s+|\d+[.)]\s+|>\s?|```|---|\*\*\*|\[แทรกภาพที่|\*{0,2}\[ตำแหน่งวางภาพที่)/.test(
        lines[i].trim()
      ) &&
      !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p
        key={keyCounter++}
        className={`academic-body-para mt-0 mb-[6pt] ${
          isStage5Kanit ? 'text-[12pt] leading-[1.5]' : 'text-sm leading-[1.45]'
        } text-slate-800 indent-[1.25cm] text-justify [text-justify:inter-character]`}
      >
        {renderInline(paraLines.join(' '))}
      </p>
    );
  }

  return (
    <div
      className={
        isStage5Kanit ? "academic-markdown stage5-kanit-markdown font-['Kanit',sans-serif]" : 'academic-markdown'
      }
    >
      {blocks}
    </div>
  );
};
