import JSZip from 'jszip';
import type { TextbookGroundingSource, TextbookIllustration } from '../types/document';
import { rasterizeIllustrationToPng } from './stage5IllustrationPng';
import {
  buildStage5AutoTocEntries,
  formatStage5FigureLabel,
  sanitizeStage5LearnerMarkdown,
  stripCloTagsFromHeading,
} from './stage5DocumentAudit';

export interface Stage5DocxSectionInput {
  heading?: string;
  subHeading?: string;
  markdown: string;
  illustrations?: TextbookIllustration[];
  groundingSources?: TextbookGroundingSource[];
  keepPreChapterAdmin?: boolean;
  pageBreakBefore?: boolean;
}

export interface Stage5DocxBuildInput {
  title: string;
  subtitle?: string;
  metaLines?: string[];
  orientation?: 'portrait' | 'landscape';
  fontScale?: 'standard' | 'large';
  includeAutoToc?: boolean;
  tocRows?: Array<{
    week: string;
    subtopic: string;
    parts: string;
    summary: string;
  }>;
  sections: Stage5DocxSectionInput[];
}

interface EmbeddedImageEntry {
  rId: string;
  docPrId: number;
  fileName: string;
  bytes: Uint8Array;
  cx: number;
  cy: number;
}

function xmlEscape(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildRunXml(
  text: string,
  opts?: {
    bold?: boolean;
    italic?: boolean;
    sizeHalfPt?: number;
    colorHex?: string;
    font?: string;
  }
): string {
  if (!text) return '';
  const font = opts?.font || 'Kanit';
  const sz = opts?.sizeHalfPt ?? 24; // 12pt
  const rPrParts: string[] = [
    `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}" w:eastAsia="${font}"/>`,
    `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`,
  ];
  if (opts?.bold) rPrParts.push('<w:b/><w:bCs/>');
  if (opts?.italic) rPrParts.push('<w:i/><w:iCs/>');
  if (opts?.colorHex) rPrParts.push(`<w:color w:val="${opts.colorHex}"/>`);

  // Handle explicit line breaks inside a run
  const segments = text.split('\n');
  const inner = segments
    .map((seg, idx) => {
      const prefix = idx > 0 ? '<w:br/>' : '';
      return `${prefix}<w:t xml:space="preserve">${xmlEscape(seg)}</w:t>`;
    })
    .join('');

  return `<w:r><w:rPr>${rPrParts.join('')}</w:rPr>${inner}</w:r>`;
}

function buildInlineRunsXml(
  markdownLine: string,
  baseOpts?: {
    bold?: boolean;
    italic?: boolean;
    sizeHalfPt?: number;
    colorHex?: string;
  }
): string {
  const cleaned = (markdownLine || '').replace(/<br\s*\/?>/gi, '\n');
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  const runs: string[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      runs.push(buildRunXml(cleaned.slice(lastIndex, match.index), baseOpts));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push(buildRunXml(token.slice(2, -2), { ...baseOpts, bold: true }));
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push(
        buildRunXml(token.slice(1, -1), {
          ...baseOpts,
          colorHex: baseOpts?.colorHex || '1E3A8A',
        })
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      runs.push(buildRunXml(token.slice(1, -1), { ...baseOpts, italic: true }));
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < cleaned.length) {
    runs.push(buildRunXml(cleaned.slice(lastIndex), baseOpts));
  }

  return runs.join('');
}

function buildParagraphXml(
  runsXml: string,
  opts?: {
    align?: 'left' | 'center' | 'right' | 'both';
    spaceBefore?: number;
    spaceAfter?: number;
    lineRule?: number;
    indentLeft?: number;
    keepNext?: boolean;
    pageBreakBefore?: boolean;
    bottomBorder?: boolean;
    leftBorder?: boolean;
    shadingFill?: string;
  }
): string {
  const pPr: string[] = [];
  if (opts?.pageBreakBefore) pPr.push('<w:pageBreakBefore/>');
  if (opts?.keepNext) pPr.push('<w:keepNext/>');
  if (opts?.align) pPr.push(`<w:jc w:val="${opts.align}"/>`);
  pPr.push(
    `<w:spacing w:before="${opts?.spaceBefore ?? 60}" w:after="${opts?.spaceAfter ?? 120}" w:line="${opts?.lineRule ?? 300}" w:lineRule="auto"/>`
  );
  if (opts?.indentLeft) {
    pPr.push(`<w:ind w:left="${opts.indentLeft}"/>`);
  }
  if (opts?.bottomBorder || opts?.leftBorder) {
    const borders: string[] = [];
    if (opts.bottomBorder) {
      borders.push('<w:bottom w:val="single" w:sz="8" w:space="4" w:color="CBD5E1"/>');
    }
    if (opts.leftBorder) {
      borders.push('<w:left w:val="single" w:sz="18" w:space="8" w:color="1E3A8A"/>');
    }
    pPr.push(`<w:pBdr>${borders.join('')}</w:pBdr>`);
  }
  if (opts?.shadingFill) {
    pPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${opts.shadingFill}"/>`);
  }
  return `<w:p><w:pPr>${pPr.join('')}</w:pPr>${runsXml}</w:p>`;
}

function buildImageDrawingParagraphXml(img: EmbeddedImageEntry, altText: string): string {
  const safeAlt = xmlEscape(altText || img.fileName);
  return (
    `<w:p>` +
    `<w:pPr><w:keepNext/><w:jc w:val="center"/><w:spacing w:before="140" w:after="60"/></w:pPr>` +
    `<w:r><w:drawing>` +
    `<wp:inline distT="0" distB="0" distL="0" distR="0">` +
    `<wp:extent cx="${img.cx}" cy="${img.cy}"/>` +
    `<wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:docPr id="${img.docPrId}" name="Picture ${img.docPrId}" descr="${safeAlt}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
    `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:nvPicPr>` +
    `<pic:cNvPr id="${img.docPrId}" name="${xmlEscape(img.fileName)}" descr="${safeAlt}"/>` +
    `<pic:cNvPicPr><a:picLocks noChangeAspect="1"/></pic:cNvPicPr>` +
    `</pic:nvPicPr>` +
    `<pic:blipFill>` +
    `<a:blip r:embed="${img.rId}"/>` +
    `<a:stretch><a:fillRect/></a:stretch>` +
    `</pic:blipFill>` +
    `<pic:spPr>` +
    `<a:xfrm><a:off x="0" y="0"/><a:ext cx="${img.cx}" cy="${img.cy}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` +
    `</pic:spPr>` +
    `</pic:pic>` +
    `</a:graphicData>` +
    `</a:graphic>` +
    `</wp:inline>` +
    `</w:drawing></w:r>` +
    `</w:p>`
  );
}

function buildTableXml(
  headers: string[],
  rows: string[][],
  opts?: { totalWidthTwips?: number; cellSizeHalfPt?: number }
): string {
  const colCount = Math.max(1, headers.length);
  const totalWidthTwips = opts?.totalWidthTwips ?? 9386;
  const cellSizeHalfPt = opts?.cellSizeHalfPt ?? 24; // 12pt table readability
  const colWidth = Math.floor(totalWidthTwips / colCount);

  const tblGrid = Array.from({ length: colCount })
    .map(() => `<w:gridCol w:w="${colWidth}"/>`)
    .join('');

  const buildCell = (cellText: string, isHeader: boolean) =>
    `<w:tc>` +
    `<w:tcPr>` +
    `<w:tcW w:w="${colWidth}" w:type="dxa"/>` +
    (isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="E2E8F0"/>' : '') +
    `<w:tcMar><w:top w:w="100" w:type="dxa"/><w:bottom w:w="100" w:type="dxa"/><w:left w:w="130" w:type="dxa"/><w:right w:w="130" w:type="dxa"/></w:tcMar>` +
    `</w:tcPr>` +
    buildParagraphXml(
      buildInlineRunsXml(cellText, {
        bold: isHeader,
        sizeHalfPt: cellSizeHalfPt,
        colorHex: isHeader ? '0F172A' : '1E293B',
      }),
      { spaceBefore: 25, spaceAfter: 25, lineRule: 270 }
    ) +
    `</w:tc>`;

  const headerRowXml = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${headers
    .map((h) => buildCell(h, true))
    .join('')}</w:tr>`;

  const bodyRowsXml = rows
    .map(
      (r) =>
        `<w:tr>${headers.map((_, idx) => buildCell(r[idx] ?? '', false)).join('')}</w:tr>`
    )
    .join('');

  return (
    `<w:tbl>` +
    `<w:tblPr>` +
    `<w:tblW w:w="${totalWidthTwips}" w:type="dxa"/>` +
    `<w:tblBorders>` +
    `<w:top w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>` +
    `<w:left w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>` +
    `<w:bottom w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>` +
    `<w:right w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>` +
    `<w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>` +
    `<w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>` +
    `</w:tblBorders>` +
    `</w:tblPr>` +
    `<w:tblGrid>${tblGrid}</w:tblGrid>` +
    headerRowXml +
    bodyRowsXml +
    `</w:tbl>` +
    buildParagraphXml('', { spaceBefore: 0, spaceAfter: 100 })
  );
}

/**
 * Converts Stage 5 academic markdown + generated illustrations into a real OOXML `.docx` Blob
 * where every illustration is embedded as native `word/media/imageN.png` + `<w:drawing>`.
 * Uploading this `.docx` to Google Drive converts cleanly into a native Google Doc with ALL images intact!
 */
export async function buildStage5DocxBlob(input: Stage5DocxBuildInput): Promise<Blob> {
  const isLandscape = input.orientation === 'landscape';
  const isLargeFont = input.fontScale === 'large' || isLandscape;
  const bodySizeHalfPt = isLargeFont ? 30 : 28; // 15pt large / 14pt standard
  const h1SizeHalfPt = isLargeFont ? 38 : 36; // 19pt / 18pt
  const h2SizeHalfPt = isLargeFont ? 34 : 32; // 17pt / 16pt
  const h3SizeHalfPt = isLargeFont ? 32 : 30; // 16pt / 15pt
  const tableSizeHalfPt = isLargeFont ? 28 : 26; // 14pt / 13pt
  const tableTotalWidthTwips = isLandscape ? 14678 : 9386;

  const bodyBlocks: string[] = [];
  const embeddedImages: EmbeddedImageEntry[] = [];
  let nextImageIndex = 1;

  const embedIllustrationBlock = async (params: {
    figureId: string;
    title: string;
    caption: string;
    svgMarkup?: string;
    cc0Keywords?: string;
    aiImagePrompt?: string;
  }) => {
    const { figureId, title, svgMarkup } = params;
    const figureLabel = formatStage5FigureLabel(figureId, title);

    if (!svgMarkup) return;

    const png = await rasterizeIllustrationToPng(svgMarkup, title, '');
    const imgNum = nextImageIndex++;
    // Max width: 156mm portrait (~5616000 EMU) or 220mm landscape (~7920000 EMU), preserving natural aspect ratio
    const maxWidthEmu = isLandscape ? 7200000 : 5616000;
    const maxHeightEmu = isLandscape ? 4600000 : 4320000;
    const ratio = png.width / Math.max(1, png.height);
    let cx = maxWidthEmu;
    let cy = Math.round(cx / ratio);
    if (cy > maxHeightEmu) {
      cy = maxHeightEmu;
      cx = Math.round(cy * ratio);
    }
    const entry: EmbeddedImageEntry = {
      rId: `rIdImg${imgNum}`,
      docPrId: imgNum,
      fileName: `image${imgNum}.png`,
      bytes: png.bytes,
      cx,
      cy,
    };
    embeddedImages.push(entry);
    bodyBlocks.push(buildImageDrawingParagraphXml(entry, figureLabel));
    bodyBlocks.push(
      buildParagraphXml(
        buildRunXml(figureLabel, {
          bold: true,
          sizeHalfPt: bodySizeHalfPt,
          colorHex: '1E293B',
        }),
        { align: 'center', spaceBefore: 60, spaceAfter: 160 }
      )
    );
  };

  // Clean Single-Plane Top Header Block (concise, aligned, zero redundant font/boilerplate clutter)
  const cleanMainTitle = stripCloTagsFromHeading(input.title);
  bodyBlocks.push(
    buildParagraphXml(
      buildRunXml(cleanMainTitle, {
        bold: true,
        sizeHalfPt: isLargeFont ? 36 : 34, // 18pt / 17pt
        colorHex: '0F172A',
      }),
      { align: 'left', spaceBefore: 60, spaceAfter: 60, keepNext: true }
    )
  );

  const headerMetaParts = [
    input.subtitle?.trim() || '',
    ...(input.metaLines || [])
      .map((l) => l.trim())
      .filter((l) => l && !/Kanit\s*\d+\s*pt|อ้างอิง มคอ\.3/i.test(l)),
  ].filter(Boolean);

  if (headerMetaParts.length > 0) {
    bodyBlocks.push(
      buildParagraphXml(
        buildRunXml(headerMetaParts.slice(0, 2).join('  |  '), {
          bold: false,
          sizeHalfPt: 22, // 11pt clean metadata strip on one horizontal plane
          colorHex: '475569',
        }),
        { align: 'left', spaceBefore: 0, spaceAfter: 80, bottomBorder: true }
      )
    );
  } else {
    bodyBlocks.push(buildParagraphXml('', { bottomBorder: true, spaceBefore: 20, spaceAfter: 120 }));
  }

  // Optional TOC Table (for All-Weeks export) OR Auto-generated Chapter TOC (สารบัญ) for Weekly Textbook
  if (input.tocRows && input.tocRows.length > 0) {
    bodyBlocks.push(
      buildParagraphXml(
        buildRunXml('สารบัญรวมเอกสารประกอบการสอนทั้งรายวิชา', {
          bold: true,
          sizeHalfPt: h1SizeHalfPt,
          colorHex: '0F172A',
        }),
        { spaceBefore: 120, spaceAfter: 100, keepNext: true }
      )
    );
    bodyBlocks.push(
      buildTableXml(
        ['สัปดาห์', 'หัวข้อย่อยประจำสัปดาห์', 'จำนวนตอน', 'ปริมาณเนื้อหา'],
        input.tocRows.map((r) => [r.week, r.subtopic, r.parts, r.summary]),
        { totalWidthTwips: tableTotalWidthTwips, cellSizeHalfPt: tableSizeHalfPt }
      )
    );
  } else if (
    input.includeAutoToc !== false &&
    input.sections.length > 0 &&
    !input.sections.every((s) => s.keepPreChapterAdmin)
  ) {
    const autoToc = buildStage5AutoTocEntries(
      input.sections.map((s, idx) => ({
        number: idx + 1,
        title: s.heading,
        markdown: s.markdown,
      }))
    );
    if (autoToc.length >= 2) {
      bodyBlocks.push(
        buildParagraphXml(
          buildRunXml('สารบัญ', {
            bold: true,
            sizeHalfPt: h1SizeHalfPt,
            colorHex: '0F172A',
          }),
          { spaceBefore: 120, spaceAfter: 80, keepNext: true, bottomBorder: true }
        )
      );
      for (const entry of autoToc.slice(0, 45)) {
        const isTop = entry.level <= 2;
        bodyBlocks.push(
          buildParagraphXml(
            buildRunXml(isTop ? `•  ${entry.title}` : `–  ${entry.title}`, {
              bold: isTop,
              sizeHalfPt: isTop ? bodySizeHalfPt : Math.max(22, bodySizeHalfPt - 2),
              colorHex: isTop ? '0F172A' : '334155',
            }),
            {
              indentLeft: isTop ? 180 : 480,
              spaceBefore: isTop ? 40 : 15,
              spaceAfter: 30,
              lineRule: 260,
            }
          )
        );
      }
      bodyBlocks.push(buildParagraphXml('', { bottomBorder: true, spaceBefore: 60, spaceAfter: 140 }));
    }
  }

  // Process each section's markdown + illustrations
  for (const sec of input.sections) {
    if (sec.heading) {
      bodyBlocks.push(
        buildParagraphXml(
          buildRunXml(stripCloTagsFromHeading(sec.heading), {
            bold: true,
            sizeHalfPt: h1SizeHalfPt,
            colorHex: '0F172A',
          }),
          {
            spaceBefore: 180,
            spaceAfter: 90,
            keepNext: true,
            pageBreakBefore: Boolean(sec.pageBreakBefore),
            bottomBorder: true,
          }
        )
      );
    }
    if (sec.subHeading) {
      bodyBlocks.push(
        buildParagraphXml(
          buildRunXml(stripCloTagsFromHeading(sec.subHeading), {
            bold: true,
            sizeHalfPt: bodySizeHalfPt,
            colorHex: '1E3A8A',
          }),
          { spaceBefore: 40, spaceAfter: 100, keepNext: true }
        )
      );
    }

    const illustrations = sec.illustrations || [];
    const usedIllustrationIndices = new Set<number>();
    const normalizedMd = sanitizeStage5LearnerMarkdown(sec.markdown || '', {
      groundingSources: sec.groundingSources,
      preserveFigureMarkers: true,
      stripPreChapterAdmin: !sec.keepPreChapterAdmin,
      keepAlignmentNoteLines: Boolean(sec.keepPreChapterAdmin),
    });
    const lines = normalizedMd.replace(/\r\n/g, '\n').split('\n');
    let i = 0;
    let figureIdx = 0;

    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (!trimmed) {
        i++;
        continue;
      }

      if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
        bodyBlocks.push(buildParagraphXml('', { bottomBorder: true, spaceBefore: 80, spaceAfter: 120 }));
        i++;
        continue;
      }

      const unquotedTrimmed = trimmed.replace(/^>\s*/, '').trim();
      if (
        /^\*{0,2}(?:คำบรรยาย(?:ใต้)?ภาพ|คำอธิบาย(?:ใต้)?ภาพ|รายละเอียด(?:ประกอบ)?ภาพ|สาระสำคัญของภาพประกอบ)[^:：]*[:：]/i.test(
          unquotedTrimmed
        ) ||
        /^\*{0,2}คำค้นหาภาพ\s*CC0/i.test(unquotedTrimmed) ||
        /^\*{0,2}(?:AI\s*Image\s*Prompt|Prompt\s*สำหรับสร้างภาพ)/i.test(unquotedTrimmed)
      ) {
        i++;
        continue;
      }

      const cleanFigMarker = trimmed.match(/^\[\[FIGURE:([^|\]]+)(?:\|([^\]]*))?\]\]$/i);
      const newFigMatch = unquotedTrimmed.match(/^\*{0,2}\[ตำแหน่งวางภาพที่\s*([^\]]+)\]\*{0,2}$/);
      const legacyFigMatch = trimmed.match(/^\[แทรกภาพที่\s*([^\]]+)\]$/);

      if (cleanFigMarker || newFigMatch || legacyFigMatch) {
        let parsedId = `${figureIdx + 1}`;
        let parsedTitle = '';
        let caption = '';
        let cc0Keywords = '';
        let aiImagePrompt = '';

        if (cleanFigMarker) {
          parsedId = cleanFigMarker[1].trim() || `${figureIdx + 1}`;
          parsedTitle = (cleanFigMarker[2] || '').trim();
          i++;
        } else if (newFigMatch) {
          const inside = newFigMatch[1].trim();
          const idMatch = inside.match(/^(\d+(?:\.\d+)?)\s*[:：-]?\s*(.*)$/);
          parsedId = idMatch ? idMatch[1] : `${figureIdx + 1}`;
          parsedTitle = (idMatch ? idMatch[2] : inside).trim() || inside;

          let cursor = i + 1;
          while (cursor < lines.length) {
            const rawNext = lines[cursor].trim();
            if (!rawNext) {
              let peek = cursor + 1;
              while (peek < lines.length && !lines[peek].trim()) peek++;
              const peekClean = peek < lines.length ? lines[peek].trim().replace(/^>\s*/, '').trim() : '';
              if (
                peekClean &&
                (/^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ/i.test(peekClean) ||
                  /คำค้นหาภาพ\s*CC0|คำค้นหา\s*CC0/i.test(peekClean) ||
                  /AI\s*Image\s*Prompt|Prompt\s*สำหรับสร้างภาพ/i.test(peekClean))
              ) {
                cursor = peek;
                continue;
              }
              break;
            }
            const nextClean = rawNext.replace(/^>\s*/, '').trim();
            if (/^\*{0,2}\[ตำแหน่งวางภาพที่/.test(nextClean)) break;
            if (/^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ/i.test(nextClean)) {
              caption = nextClean
                .replace(/^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ[^:：]*[:：]\*{0,2}\s*/i, '')
                .replace(/^\*+|\*+$/g, '')
                .trim();
              cursor++;
            } else if (/คำค้นหาภาพ\s*CC0|คำค้นหา\s*CC0/i.test(nextClean)) {
              const kwMatch = nextClean.match(/["“`]([^"”`]+)["”`]/);
              cc0Keywords = kwMatch
                ? kwMatch[1].replace(/^["“]|["”]$/g, '').trim()
                : nextClean.replace(/^[^:：]*[:：]\*{0,2}\s*/, '').replace(/[`*"“”]/g, '').trim();
              cursor++;
            } else if (/AI\s*Image\s*Prompt|Prompt\s*สำหรับสร้างภาพ/i.test(nextClean)) {
              const prMatch = nextClean.match(/["“`]([^"”`]+)["”`]/);
              aiImagePrompt = prMatch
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
          const firstPart = parts[0] || '';
          const idMatch = firstPart.match(/^(\d+(?:\.\d+)?)\s*[:：-]?\s*(.*)$/);
          parsedId = idMatch ? idMatch[1] : `${figureIdx + 1}`;
          parsedTitle = (idMatch ? idMatch[2] : firstPart).trim() || firstPart;

          let lookAhead = i + 1;
          while (lookAhead < lines.length && lines[lookAhead].trim() === '') lookAhead++;
          if (lookAhead < lines.length && /^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ/.test(lines[lookAhead].trim())) {
            caption = lines[lookAhead]
              .trim()
              .replace(/^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ[^:：]*[:：]\*{0,2}\s*/, '')
              .replace(/\*\*/g, '')
              .trim();
            i = lookAhead + 1;
          } else {
            i++;
          }
        }

        let matchedIdx = illustrations.findIndex((ill) => ill.figureId === parsedId);
        if (matchedIdx < 0 && figureIdx < illustrations.length) {
          matchedIdx = figureIdx;
        }
        const matched = matchedIdx >= 0 ? illustrations[matchedIdx] : undefined;
        if (matchedIdx >= 0) usedIllustrationIndices.add(matchedIdx);
        figureIdx++;

        await embedIllustrationBlock({
          figureId: parsedId,
          title: parsedTitle || matched?.title || `ภาพประกอบที่ ${parsedId}`,
          caption: caption || matched?.caption || parsedTitle,
          svgMarkup: matched?.svgMarkup,
          cc0Keywords: cc0Keywords || matched?.cc0Keywords,
          aiImagePrompt: aiImagePrompt || matched?.aiImagePrompt,
        });
        continue;
      }

      // Headings
      const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        const level = hMatch[1].length;
        const sizeHalfPt = level === 1 ? h1SizeHalfPt : level === 2 ? h2SizeHalfPt : h3SizeHalfPt;
        bodyBlocks.push(
          buildParagraphXml(
            buildInlineRunsXml(stripCloTagsFromHeading(hMatch[2]), {
              bold: true,
              sizeHalfPt,
              colorHex: level <= 2 ? '0F172A' : '1E293B',
            }),
            {
              spaceBefore: level <= 2 ? 180 : 120,
              spaceAfter: 80,
              keepNext: true,
            }
          )
        );
        i++;
        continue;
      }

      // Markdown Table (resilient separator check)
      if (
        trimmed.includes('|') &&
        i + 1 < lines.length &&
        /^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$/.test(lines[i + 1].trim())
      ) {
        const parseRow = (row: string) =>
          row
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim());
        const headers = parseRow(lines[i]);
        i += 2;
        const bodyRows: string[][] = [];
        while (i < lines.length && lines[i].trim().includes('|')) {
          bodyRows.push(parseRow(lines[i]));
          i++;
        }
        bodyBlocks.push(
          buildTableXml(headers, bodyRows, {
            totalWidthTwips: tableTotalWidthTwips,
            cellSizeHalfPt: tableSizeHalfPt,
          })
        );
        continue;
      }

      // Bullet list
      if (/^[-*•]\s+/.test(trimmed)) {
        while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
          const itemText = lines[i].trim().replace(/^[-*•]\s+/, '');
          bodyBlocks.push(
            buildParagraphXml(
              buildRunXml('•  ', { bold: true, sizeHalfPt: bodySizeHalfPt, colorHex: '1E3A8A' }) +
                buildInlineRunsXml(itemText, { sizeHalfPt: bodySizeHalfPt, colorHex: '0F172A' }),
              { indentLeft: 360, spaceBefore: 30, spaceAfter: 60 }
            )
          );
          i++;
        }
        continue;
      }

      // Numbered list
      if (/^\d+[.)]\s+/.test(trimmed)) {
        while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
          const m = lines[i].trim().match(/^(\d+[.)])\s+(.+)$/);
          if (m) {
            bodyBlocks.push(
              buildParagraphXml(
                buildRunXml(`${m[1]} `, {
                  bold: true,
                  sizeHalfPt: bodySizeHalfPt,
                  colorHex: '1E3A8A',
                }) +
                  buildInlineRunsXml(m[2], { sizeHalfPt: bodySizeHalfPt, colorHex: '0F172A' }),
                { indentLeft: 360, spaceBefore: 30, spaceAfter: 60 }
              )
            );
          }
          i++;
        }
        continue;
      }

      // Blockquote
      if (trimmed.startsWith('>')) {
        const qLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          qLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        bodyBlocks.push(
          buildParagraphXml(
            buildInlineRunsXml(qLines.join('\n'), {
              sizeHalfPt: bodySizeHalfPt,
              colorHex: '334155',
            }),
            {
              indentLeft: 360,
              leftBorder: true,
              shadingFill: 'F8FAFC',
              spaceBefore: 80,
              spaceAfter: 120,
            }
          )
        );
        continue;
      }

      // Code block
      if (trimmed.startsWith('```')) {
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        bodyBlocks.push(
          buildParagraphXml(
            buildRunXml(codeLines.join('\n'), {
              sizeHalfPt: Math.max(20, bodySizeHalfPt - 4),
              colorHex: '1E293B',
            }),
            {
              indentLeft: 240,
              shadingFill: 'F1F5F9',
              spaceBefore: 80,
              spaceAfter: 120,
            }
          )
        );
        continue;
      }

      // Regular paragraph
      const para: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() !== '' &&
        !/^(#{1,4}\s+|[-*•]\s+|\d+[.)]\s+|>\s?|```|---|\*\*\*|\[\[FIGURE:|\[แทรกภาพที่|\*{0,2}\[ตำแหน่งวางภาพที่)/.test(
          lines[i].trim()
        ) &&
        !(
          lines[i].trim().includes('|') &&
          i + 1 < lines.length &&
          /^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$/.test(lines[i + 1].trim())
        )
      ) {
        para.push(lines[i].trim());
        i++;
      }
      if (para.length > 0) {
        bodyBlocks.push(
          buildParagraphXml(
            buildInlineRunsXml(para.join(' '), {
              sizeHalfPt: bodySizeHalfPt,
              colorHex: '0F172A',
            }),
            {
              align: 'left',
              spaceBefore: 40,
              spaceAfter: 120,
            }
          )
        );
      }
    }

    // Guarantee ANY generated illustrations not matched by a markdown placeholder are ALSO embedded!
    for (let uIdx = 0; uIdx < illustrations.length; uIdx++) {
      if (usedIllustrationIndices.has(uIdx)) continue;
      const ill = illustrations[uIdx];
      if (!ill?.svgMarkup) continue;
      await embedIllustrationBlock({
        figureId: ill.figureId || `${uIdx + 1}`,
        title: ill.title || `ภาพประกอบที่ ${uIdx + 1}`,
        caption: ill.caption || ill.title || '',
        svgMarkup: ill.svgMarkup,
        cc0Keywords: ill.cc0Keywords,
        aiImagePrompt: ill.aiImagePrompt,
      });
    }
  }

  // Assemble valid OOXML .docx zip package
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  const imageRelXml = embeddedImages
    .map(
      (img) =>
        `  <Relationship Id="${img.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${img.fileName}"/>`
    )
    .join('\n');

  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
${imageRelXml}
</Relationships>`
  );

  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Kanit" w:hAnsi="Kanit" w:cs="Kanit" w:eastAsia="Kanit"/>
        <w:sz w:val="${bodySizeHalfPt}"/>
        <w:szCs w:val="${bodySizeHalfPt}"/>
        <w:color w:val="0F172A"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
</w:styles>`
  );

  const sectPrXml = isLandscape
    ? `<w:sectPr>
      <w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>
      <w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>`
    : `<w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1260" w:right="1260" w:bottom="1260" w:left="1260" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>`;

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document
  xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
${bodyBlocks.join('\n')}
    ${sectPrXml}
  </w:body>
</w:document>`
  );

  for (const img of embeddedImages) {
    zip.file(`word/media/${img.fileName}`, img.bytes);
  }

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}
