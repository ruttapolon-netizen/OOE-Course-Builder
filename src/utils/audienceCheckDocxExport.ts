import JSZip from 'jszip';
import type {
  AlignmentStatus,
  AudienceVersionSnapshot,
} from '../types/audienceComprehension';

function xmlEscape(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function makeRun(
  text: string,
  opts?: { bold?: boolean; italic?: boolean; sizePt?: number; color?: string }
): string {
  if (!text) return '';
  const font = 'Kanit';
  const sz = Math.round((opts?.sizePt ?? 11) * 2);
  const rPr: string[] = [
    `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}" w:eastAsia="${font}"/>`,
    `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`,
  ];
  if (opts?.bold) rPr.push('<w:b/><w:bCs/>');
  if (opts?.italic) rPr.push('<w:i/><w:iCs/>');
  if (opts?.color) rPr.push(`<w:color w:val="${opts.color}"/>`);

  const parts = text.split('\n');
  const inner = parts
    .map((seg, i) => `${i > 0 ? '<w:br/>' : ''}<w:t xml:space="preserve">${xmlEscape(seg)}</w:t>`)
    .join('');
  return `<w:r><w:rPr>${rPr.join('')}</w:rPr>${inner}</w:r>`;
}

function makePara(
  runsXml: string,
  opts?: { spaceBefore?: number; spaceAfter?: number; shadingHex?: string; leftIndent?: number }
): string {
  const pPr: string[] = [];
  if (opts?.spaceBefore !== undefined || opts?.spaceAfter !== undefined) {
    pPr.push(
      `<w:spacing w:before="${opts.spaceBefore ?? 60}" w:after="${opts.spaceAfter ?? 80}" w:line="276" w:lineRule="auto"/>`
    );
  }
  if (opts?.shadingHex) {
    pPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${opts.shadingHex}"/>`);
  }
  if (opts?.leftIndent) {
    pPr.push(`<w:ind w:left="${opts.leftIndent}"/>`);
  }
  return `<w:p>${pPr.length ? `<w:pPr>${pPr.join('')}</w:pPr>` : ''}${runsXml}</w:p>`;
}

function makeHeading(text: string, level: 1 | 2 | 3): string {
  const sizePt = level === 1 ? 18 : level === 2 ? 14 : 12;
  const color = level === 1 ? '0F172A' : level === 2 ? '0369A1' : '1E293B';
  return makePara(makeRun(text, { bold: true, sizePt, color }), {
    spaceBefore: level === 1 ? 180 : 140,
    spaceAfter: 80,
  });
}

function makeTableCell(
  text: string,
  opts?: { bold?: boolean; shadingHex?: string; widthDxa?: number; color?: string }
): string {
  const tcPr: string[] = [
    '<w:tcBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/></w:tcBorders>',
    '<w:tcMar><w:top w:w="80" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tcMar>',
  ];
  if (opts?.widthDxa) {
    tcPr.push(`<w:tcW w:w="${opts.widthDxa}" w:type="dxa"/>`);
  }
  if (opts?.shadingHex) {
    tcPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${opts.shadingHex}"/>`);
  }
  return `<w:tc><w:tcPr>${tcPr.join('')}</w:tcPr>${makePara(
    makeRun(text || '-', { bold: opts?.bold, sizePt: 9.5, color: opts?.color || '1E293B' }),
    { spaceBefore: 20, spaceAfter: 20 }
  )}</w:tc>`;
}

function makeTable(headers: string[], rows: string[][], colWidths?: number[]): string {
  const headerRow = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${headers
    .map((h, i) =>
      makeTableCell(h, {
        bold: true,
        shadingHex: 'E2E8F0',
        widthDxa: colWidths?.[i],
        color: '0F172A',
      })
    )
    .join('')}</w:tr>`;

  const bodyRows = rows
    .map(
      (row, rIdx) =>
        `<w:tr>${row
          .map((cell, i) =>
            makeTableCell(cell, {
              shadingHex: rIdx % 2 === 1 ? 'F8FAFC' : undefined,
              widthDxa: colWidths?.[i],
            })
          )
          .join('')}</w:tr>`
    )
    .join('');

  return `<w:tbl><w:tblPr><w:tblW w:w="9500" w:type="dxa"/><w:tblLayout w:type="autofit"/></w:tblPr>${headerRow}${bodyRows}</w:tbl>`;
}

function formatAlignmentStatusThai(status: AlignmentStatus): string {
  if (status === 'aligned') return '✅ สอดคล้อง';
  if (status === 'bloom_mismatch') return '⚠️ ระดับ Bloom ไม่ตรง';
  return '🔸 ไม่เกี่ยวกับผลลัพธ์ใดเลย';
}

export async function buildAudienceComprehensionDocxBlob(params: {
  courseLabel: string;
  weekNumber: number;
  activeVersion: AudienceVersionSnapshot;
  baselineVersion?: AudienceVersionSnapshot | null;
  clos: string[];
  los: string[];
  slos: string[];
}): Promise<Blob> {
  const { courseLabel, weekNumber, activeVersion, baselineVersion, clos, los, slos } = params;
  const bodyBlocks: string[] = [];

  // Title & Metadata
  bodyBlocks.push(
    makeHeading(`รายงานตรวจความเข้าใจตามกลุ่มเป้าหมาย — สัปดาห์ที่ ${weekNumber}`, 1)
  );
  bodyBlocks.push(
    makePara(
      makeRun(
        `รายวิชา: ${courseLabel || 'ไม่ระบุ'} | เวอร์ชัน: ${activeVersion.label} (รอบที่ ${activeVersion.round}) | วันที่: ${new Date(activeVersion.createdAt).toLocaleString('th-TH')}`,
        { sizePt: 10, color: '475569' }
      ),
      { spaceBefore: 0, spaceAfter: 100 }
    )
  );

  // Audience Profile
  bodyBlocks.push(makeHeading('1. ข้อมูลกลุ่มเป้าหมายและผลลัพธ์การเรียนรู้', 2));
  const aud = activeVersion.audience;
  bodyBlocks.push(
    makePara(
      makeRun(
        `ระดับชั้น/ชั้นปี: ${aud.gradeOrYear}\nสาขา: ${aud.major}\nความรู้พื้นฐานเดิม: ${aud.priorKnowledge}\nทักษะภาษา: ${aud.languageSkill}${
          aud.additionalNotes ? `\nหมายเหตุเพิ่มเติม: ${aud.additionalNotes}` : ''
        }`,
        { sizePt: 10.5 }
      ),
      { shadingHex: 'F8FAFC', spaceBefore: 40, spaceAfter: 100 }
    )
  );

  bodyBlocks.push(
    makePara(
      makeRun(
        `CLO:\n${clos.map((c, i) => `  ${i + 1}. ${c}`).join('\n') || '  -'}\nLO:\n${
          los.map((l, i) => `  ${i + 1}. ${l}`).join('\n') || '  -'
        }\nSLO:\n${slos.map((s, i) => `  ${i + 1}. ${s}`).join('\n') || '  -'}`,
        { sizePt: 10 }
      ),
      { spaceBefore: 40, spaceAfter: 120 }
    )
  );

  // Gate Summary
  bodyBlocks.push(makeHeading('2. สรุปผลการตรวจซ้ำและการตัดสินเกณฑ์ (ก่อนแก้ / หลังแก้)', 2));
  const statusBanner = activeVersion.gate.passed
    ? 'สถานะสุดท้าย: ✅ ผ่านเกณฑ์ทั้งหมด — จบการทำงาน'
    : 'สถานะสุดท้าย: ⛔ ผู้สอนต้องตัดสินใจ';
  bodyBlocks.push(
    makePara(
      makeRun(statusBanner, {
        bold: true,
        sizePt: 11.5,
        color: activeVersion.gate.passed ? '047857' : 'B91C1C',
      }),
      { spaceBefore: 40, spaceAfter: 80 }
    )
  );

  const gateRows = activeVersion.gate.criteria.map((c) => {
    const beforeCrit = baselineVersion?.gate.criteria.find((b) => b.id === c.id);
    return [
      `${c.label} (${c.targetDescription})`,
      beforeCrit ? beforeCrit.actualValue : '-',
      c.actualValue,
      c.passed ? '✅ ผ่าน' : '❌ ไม่ผ่าน',
    ];
  });
  bodyBlocks.push(
    makeTable(['เกณฑ์การตัดสิน', 'ก่อนแก้', 'หลังแก้', 'ผล'], gateRows, [3600, 2100, 2300, 1500])
  );

  if (activeVersion.decisionsForInstructor.length > 0) {
    bodyBlocks.push(makeHeading('ประเด็นที่ผู้สอนควรตัดสินใจ (Decisions for Instructor)', 3));
    for (const d of activeVersion.decisionsForInstructor) {
      bodyBlocks.push(makePara(makeRun(`• ${d}`, { sizePt: 10.5 }), { leftIndent: 280 }));
    }
  }

  // Alignment Matrix
  bodyBlocks.push(makeHeading('3. Alignment Matrix (ความสอดคล้องกับ LO / CLO / SLO)', 2));
  const alignRows = activeVersion.evaluation.alignment.map((a) => [
    `สไลด์ ${a.slide_no}`,
    a.key_idea,
    a.lo.join(', ') || '-',
    a.clo.join(', ') || '-',
    a.slo.join(', ') || '-',
    a.bloom_slide,
    a.bloom_required,
    formatAlignmentStatusThai(a.status),
  ]);
  bodyBlocks.push(
    makeTable(
      ['สไลด์', 'สาระสำคัญ', 'LO', 'CLO', 'SLO', 'Bloom สไลด์', 'Bloom กำหนด', 'สถานะ'],
      alignRows
    )
  );

  if (activeVersion.evaluation.gaps.length > 0) {
    bodyBlocks.push(makeHeading('รายการผลลัพธ์ที่ยังไม่มีสไลด์รองรับ (Gaps)', 3));
    for (const g of activeVersion.evaluation.gaps) {
      bodyBlocks.push(
        makePara(
          makeRun(`❌ [${g.outcome_type}] ${g.outcome} — เหตุผล: ${g.reason}`, {
            sizePt: 10,
            color: 'B91C1C',
          }),
          { leftIndent: 240 }
        )
      );
    }
  } else {
    bodyBlocks.push(
      makePara(makeRun('✅ ไม่มีรายการ gaps — ผลลัพธ์การเรียนรู้ครบถ้วนทุกข้อ', { sizePt: 10, color: '047857' }), {
        spaceBefore: 80,
        spaceAfter: 100,
      })
    );
  }

  // Final Slides & Speaker Notes
  bodyBlocks.push(makeHeading('4. เนื้อหาสไลด์ฉบับสุดท้ายและบันทึกผู้สอน (Speaker Notes)', 2));
  for (const slide of activeVersion.slides) {
    const badges: string[] = [];
    if (slide.is_new) badges.push('[สไลด์ใหม่]');
    if (slide.needs_verification) badges.push('[ผู้สอนต้องตรวจสอบข้อมูล]');
    const titleLine = `สไลด์ที่ ${slide.slide_no}: ${slide.title}${badges.length ? ` ${badges.join(' ')}` : ''}`;
    bodyBlocks.push(makeHeading(titleLine, 3));

    for (const line of slide.on_slide_text || []) {
      bodyBlocks.push(makePara(makeRun(`• ${line}`, { sizePt: 10.5 }), { leftIndent: 300, spaceBefore: 20, spaceAfter: 40 }));
    }

    if (slide.speaker_notes?.trim()) {
      bodyBlocks.push(
        makePara(
          makeRun('บันทึกผู้สอน: ', { bold: true, sizePt: 10, color: '0369A1' }) +
            makeRun(slide.speaker_notes.trim(), { sizePt: 10, color: '334155' }),
          { shadingHex: 'F0F9FF', leftIndent: 200, spaceBefore: 40, spaceAfter: 100 }
        )
      );
    }
  }

  // Footer disclaimer
  bodyBlocks.push(
    makePara(
      makeRun(
        'หมายเหตุ: ผลการจำลองผู้เรียนเป็นการคาดการณ์ด้วย AI ควรทดสอบกับผู้เรียนจริงก่อนใช้งาน',
        { italic: true, sizePt: 9.5, color: '64748B' }
      ),
      { spaceBefore: 160, spaceAfter: 40 }
    )
  );

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyBlocks.join('\n')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', relsXml);
  zip.file('word/document.xml', documentXml);

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}
