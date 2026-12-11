import PptxGenJS from 'pptxgenjs';
import {
  createBus22667Stage9TemplateData,
  deriveStage3TemplateView,
  formatShortKsecCode,
  getSessionLoItems,
  SLIDE_ROLE_LABELS,
  SLIDE_THEME_PRESETS,
  STAGE6_BODY_FONT_SIZE_PT,
  type SlideOutlineTemplateId,
  type SlideThemeConfig,
  type Stage3MappingData,
  type Stage4CourseOutlineData,
  type Stage6SlidesData,
  type Stage7LessonPlanData,
  type Stage8AssessmentData,
  type Stage9ActivityData,
  type Stage10VideoPackageData,
  type VideoClip,
  type TextbookGeneratedData,
} from '../types/studio';
import { downloadTextFile } from './exportHelpers';
import { getStage6LayoutLabel } from './stage6GoogleSitesExport';
import { normalizeThaiAcademicMarkdown, normalizeThaiDigits } from './thaiTypography';

function escapeHtml(text: string): string {
  return normalizeThaiDigits(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function markdownToSimpleHtml(markdown: string): string {
  const normalized = normalizeThaiAcademicMarkdown(markdown || '');
  const lines = normalized.split('\n');
  const htmlParts: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      htmlParts.push('</ul>');
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      continue;
    }
    if (line.startsWith('### ')) {
      closeList();
      htmlParts.push(`<h3>${escapeHtml(line.slice(4))}</h3>`);
    } else if (line.startsWith('## ')) {
      closeList();
      htmlParts.push(`<h2>${escapeHtml(line.slice(3))}</h2>`);
    } else if (line.startsWith('# ')) {
      closeList();
      htmlParts.push(`<h1>${escapeHtml(line.slice(2))}</h1>`);
    } else if (/^[-*•]\s+/.test(line)) {
      if (!inList) {
        htmlParts.push('<ul>');
        inList = true;
      }
      htmlParts.push(`<li>${escapeHtml(line.replace(/^[-*•]\s+/, ''))}</li>`);
    } else {
      closeList();
      htmlParts.push(`<p class="body-para">${escapeHtml(line)}</p>`);
    }
  }
  closeList();
  return htmlParts.join('\n');
}

/**
 * Wraps HTML body in a strict Thai academic A4 Word document template:
 * - Paper: A4 portrait, 1-inch (2.54cm) margins
 * - Font: TH Sarabun New (Headings 18-20pt bold, Body 16pt, line-height 1.15)
 * - Narrative paragraphs: first-line indent 1.25cm (0.5 in), Thai inter-character justify
 */
export function buildThaiA4WordHtml(params: {
  title: string;
  subtitle?: string;
  courseLabel?: string;
  bodyHtml: string;
  typography?: 'sarabun' | 'kanit-stage5';
}): string {
  const { title, subtitle, courseLabel, bodyHtml, typography = 'sarabun' } = params;
  const isKanitStage5 = typography === 'kanit-stage5';
  const fontFamily = isKanitStage5 ? '"Kanit", sans-serif' : '"TH Sarabun New", "Sarabun", sans-serif';
  const bodySize = isKanitStage5 ? '12pt' : '16pt';
  const mainHeadingSize = isKanitStage5 ? '14pt' : '20pt';
  const h2Size = isKanitStage5 ? '14pt' : '18pt';
  const subHeadingSize = isKanitStage5 ? '12pt' : '18pt';
  const metaSize = isKanitStage5 ? '12pt' : '15pt';
  const tableSize = isKanitStage5 ? '12pt' : '15pt';
  const lineHeight = isKanitStage5 ? '1.4' : '1.15';

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40" lang="th">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  ${
    isKanitStage5
      ? '<link href="https://fonts.googleapis.com/css2?family=Kanit:wght@400;500;600;700&display=swap" rel="stylesheet" />'
      : ''
  }
  <style>
    @page WordSection1 {
      size: 21.0cm 29.7cm;
      margin: 2.54cm 2.54cm 2.54cm 2.54cm;
      mso-header-margin: 1.27cm;
      mso-footer-margin: 1.27cm;
    }
    div.WordSection1 { page: WordSection1; }
    body {
      font-family: ${fontFamily};
      font-size: ${bodySize};
      line-height: ${lineHeight};
      color: #0f172a;
      margin: 0;
    }
    h1 {
      font-family: ${fontFamily};
      font-size: ${mainHeadingSize};
      font-weight: bold;
      line-height: ${isKanitStage5 ? '1.35' : '1.15'};
      margin: 0 0 8pt 0;
      text-align: left;
      text-indent: 0;
      color: #0f172a;
    }
    h2 {
      font-family: ${fontFamily};
      font-size: ${h2Size};
      font-weight: bold;
      line-height: ${isKanitStage5 ? '1.35' : '1.15'};
      margin: 14pt 0 6pt 0;
      text-align: left;
      text-indent: 0;
      color: #1e3a8a;
      border-bottom: 1pt solid #cbd5e1;
      padding-bottom: 3pt;
    }
    h3, h4 {
      font-family: ${fontFamily};
      font-size: ${subHeadingSize};
      font-weight: bold;
      line-height: ${lineHeight};
      margin: 10pt 0 4pt 0;
      text-align: left;
      text-indent: 0;
      color: #0f172a;
    }
    p.meta {
      font-family: ${fontFamily};
      font-size: ${metaSize};
      color: #475569;
      margin: 0 0 10pt 0;
      text-indent: 0;
      text-align: left;
    }
    p.body-para {
      font-family: ${fontFamily};
      font-size: ${bodySize};
      line-height: ${lineHeight};
      margin: 0 0 6pt 0;
      text-indent: 1.25cm;
      text-align: justify;
      text-justify: inter-character;
    }
    ul, ol {
      font-family: ${fontFamily};
      margin: 4pt 0 8pt 1.25cm;
      padding-left: 0.4cm;
    }
    li {
      font-family: ${fontFamily};
      font-size: ${bodySize};
      line-height: ${lineHeight};
      margin-bottom: 3pt;
      text-align: left;
      text-indent: 0;
    }
    table {
      font-family: ${fontFamily};
      width: 100%;
      border-collapse: collapse;
      margin: 8pt 0 12pt 0;
      font-size: ${tableSize};
      line-height: ${lineHeight};
    }
    th, td {
      font-family: ${fontFamily};
      border: 1pt solid #94a3b8;
      padding: 5pt 6pt;
      vertical-align: top;
      text-align: left;
    }
    th {
      background-color: #eff6ff;
      font-weight: bold;
      color: #1e3a8a;
    }
    .callout {
      border: 1pt solid #bae6fd;
      background-color: #f0f9ff;
      padding: 8pt 10pt;
      margin: 8pt 0;
    }
  </style>
</head>
<body>
  <div class="WordSection1">
    ${courseLabel ? `<p class="meta">${escapeHtml(courseLabel)}</p>` : ''}
    <h1>${escapeHtml(title)}</h1>
    ${subtitle ? `<p class="meta">${escapeHtml(subtitle)}</p>` : ''}
    ${bodyHtml}
  </div>
</body>
</html>`;
}

export function downloadWordFile(htmlDocument: string, filename: string) {
  const safeName = filename.endsWith('.doc') || filename.endsWith('.docx') ? filename : `${filename}.doc`;
  const blob = new Blob(['\uFEFF', htmlDocument], {
    type: 'application/msword;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* ============================================================
   STAGE-BY-STAGE HTML & MARKDOWN BUILDERS
   ============================================================ */

export function buildStage3Export(data: Stage3MappingData, courseLabel: string): {
  html: string;
  markdown: string;
} {
  const tpl = deriveStage3TemplateView(data, courseLabel);

  const cloSummaryHtml = tpl.cloSummaryGroups
    .map((group) => {
      const loItemsHtml =
        group.loItems.length > 0
          ? group.loItems
              .map(
                (lo, idx) => `
                  <div style="margin: 4pt 0 6pt 18pt; font-family: 'TH Sarabun New', 'Sarabun', sans-serif; font-size: 15pt; line-height: 1.35; color: #1e293b;">
                    <div>${idx + 1}. <strong>${escapeHtml(lo.loCode)}:</strong> ${escapeHtml(lo.loDescription)}</div>
                    <div style="margin: 2pt 0 0 18pt; color: #334155;">&#9679; ${escapeHtml(lo.sloBulletLine)}</div>
                  </div>
                `
              )
              .join('')
          : `<div style="margin: 4pt 0 6pt 18pt; color: #64748b;">-</div>`;

      return `
        <div style="margin: 10pt 0 12pt 0;">
          <div style="font-family: 'TH Sarabun New', 'Sarabun', sans-serif; font-size: 15.5pt; line-height: 1.35; color: #0f172a;">
            <strong>${escapeHtml(group.cloCode)}:</strong> ${escapeHtml(group.cloDescription)}
          </div>
          ${loItemsHtml}
        </div>
      `;
    })
    .join('');

  const sessionTableRowsHtml = tpl.sessionRows
    .map((session) => {
      const slos =
        session.sloItems.length > 0
          ? session.sloItems
          : [
              {
                id: `slo-${session.weekNumber}-1`,
                code: `SLO${session.weekNumber}.1`,
                description: session.commonCampusTopics || session.contentGroup,
                ksec: 'K',
              },
            ];
      const rowSpan = slos.length;
      const sessionLoList = getSessionLoItems(session);
      const loCellHtml =
        sessionLoList.length <= 1
          ? escapeHtml(
              sessionLoList[0]?.description
                ? `${sessionLoList[0].code}: ${sessionLoList[0].description}`
                : sessionLoList[0]?.code || session.loCode
            )
          : sessionLoList
              .map((l) =>
                escapeHtml(l.description ? `${l.code}: ${l.description}` : l.code)
              )
              .join('<br/>');

      return slos
        .map((slo, sIdx) => {
          const sloFullText = slo.description ? `${slo.code}: ${slo.description}` : slo.code;
          const shortKsec = formatShortKsecCode(slo.ksec);
          if (sIdx === 0) {
            return `
              <tr>
                <td rowspan="${rowSpan}" style="text-align: center; vertical-align: middle; font-weight: normal; width: 6%;">${session.weekNumber}</td>
                <td rowspan="${rowSpan}" style="vertical-align: middle; width: 15%;">${escapeHtml(session.contentGroup)}</td>
                <td rowspan="${rowSpan}" style="vertical-align: middle; width: 23%;">${escapeHtml(session.commonCampusTopics)}</td>
                <td rowspan="${rowSpan}" style="text-align: center; vertical-align: middle; width: 8%;">${escapeHtml(session.cloCodes)}</td>
                <td rowspan="${rowSpan}" style="vertical-align: middle; width: 17%;">${loCellHtml}</td>
                <td style="vertical-align: middle; width: 24%;">${escapeHtml(sloFullText)}</td>
                <td style="text-align: center; vertical-align: middle; width: 7%;">${escapeHtml(shortKsec)}</td>
              </tr>
            `;
          }
          return `
            <tr>
              <td style="vertical-align: middle; width: 24%;">${escapeHtml(sloFullText)}</td>
              <td style="text-align: center; vertical-align: middle; width: 7%;">${escapeHtml(shortKsec)}</td>
            </tr>
          `;
        })
        .join('');
    })
    .join('');

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40" lang="th">
<head>
  <meta charset="utf-8" />
  <title>ตารางความสัมพันธ์ CLO – LO – SLO – KSEC — ${escapeHtml(tpl.courseTitle)}</title>
  <style>
    @page WordSection1 {
      size: 29.7cm 21.0cm;
      mso-page-orientation: landscape;
      margin: 1.8cm 1.8cm 1.8cm 1.8cm;
    }
    div.WordSection1 { page: WordSection1; }
    body {
      font-family: "TH Sarabun New", "Sarabun", sans-serif;
      font-size: 15pt;
      line-height: 1.35;
      color: #1e293b;
      margin: 0;
    }
    .doc-title {
      font-size: 22pt;
      font-weight: normal;
      color: #334155;
      border-bottom: 1.5pt solid #4a7ebb;
      padding-bottom: 6pt;
      margin: 0 0 8pt 0;
    }
    .course-line {
      font-size: 15pt;
      font-style: italic;
      color: #5a7a9e;
      margin: 0 0 4pt 0;
    }
    .stats-line {
      font-size: 15pt;
      color: #1e293b;
      margin: 0 0 4pt 0;
    }
    .stats-accent {
      color: #366092;
    }
    .note-line {
      font-size: 14.5pt;
      color: #334155;
      margin: 0 0 14pt 0;
    }
    .section-heading {
      font-size: 17pt;
      font-weight: bold;
      color: #366092;
      margin: 14pt 0 6pt 0;
    }
    .sub-caption {
      font-size: 14.5pt;
      color: #334155;
      margin: 0 0 10pt 0;
    }
    table.plan-table {
      width: 100%;
      border-collapse: collapse;
      margin: 8pt 0 8pt 0;
      font-family: "TH Sarabun New", "Sarabun", sans-serif;
      font-size: 14pt;
      line-height: 1.3;
    }
    table.plan-table th {
      background-color: #1b365d;
      color: #ffffff;
      font-weight: bold;
      border: 1pt solid #1e293b;
      padding: 6pt 6pt;
      vertical-align: middle;
      text-align: left;
    }
    table.plan-table td {
      border: 1pt solid #334155;
      padding: 6pt 7pt;
      color: #0f172a;
    }
    .legend-line {
      font-size: 14pt;
      color: #334155;
      margin-top: 6pt;
    }
  </style>
</head>
<body>
  <div class="WordSection1">
    <div class="doc-title">ตารางความสัมพันธ์ CLO – LO – SLO – KSEC</div>
    <p class="course-line">${escapeHtml(tpl.courseTitle)}</p>
    <p class="stats-line">${
      tpl.teachingCountLabel.includes('•')
        ? `${escapeHtml(tpl.teachingCountLabel.split('•')[0])}<span class="stats-accent">&#8226; ${escapeHtml(tpl.teachingCountLabel.split('•').slice(1).join('•').trim())}</span>`
        : escapeHtml(tpl.teachingCountLabel)
    }</p>
    <p class="note-line">${escapeHtml(tpl.subtitleNote)}</p>

    <div class="section-heading">สรุปผลลัพธ์การเรียนรู้ระดับรายวิชา (CLO)</div>
    <p class="sub-caption">รหัส KSEC ในวงเล็บเป็นของ SLO ข้อนั้น หาก LO รองรับหลาย CLO จะแสดงใต้ CLO ที่เกี่ยวข้องทุกข้อ</p>
    ${cloSummaryHtml}

    <div class="section-heading" style="page-break-before: always;">ตารางแผนการสอนรายครั้ง</div>
    <table class="plan-table">
      <thead>
        <tr>
          <th style="text-align: center; width: 6%;">ครั้งที่</th>
          <th style="width: 15%;">กลุ่มเนื้อหา<br/>(คำอธิบายรายวิชาหลัก)</th>
          <th style="width: 23%;">สิ่งที่ทั้ง 3 วิทยาเขตต้องสอนพร้อมกันในสัปดาห์นี้</th>
          <th style="text-align: center; width: 8%;">CLO</th>
          <th style="width: 17%;">LO</th>
          <th style="width: 24%;">SLO</th>
          <th style="text-align: center; width: 7%;">KSEC</th>
        </tr>
      </thead>
      <tbody>
        ${sessionTableRowsHtml}
      </tbody>
    </table>
    <p class="legend-line">K = ความรู้ | S = ทักษะ | E = จริยธรรม | C = ลักษณะบุคคล</p>
  </div>
</body>
</html>`;

  const mdLines: string[] = [
    '# ตารางความสัมพันธ์ CLO – LO – SLO – KSEC',
    '',
    `*${tpl.courseTitle}*`,
    '',
    tpl.teachingCountLabel,
    '',
    tpl.subtitleNote,
    '',
    '## สรุปผลลัพธ์การเรียนรู้ระดับรายวิชา (CLO)',
    'รหัส KSEC ในวงเล็บเป็นของ SLO ข้อนั้น หาก LO รองรับหลาย CLO จะแสดงใต้ CLO ที่เกี่ยวข้องทุกข้อ',
    '',
    ...tpl.cloSummaryGroups.flatMap((g) => [
      `**${g.cloCode}:** ${g.cloDescription}`,
      ...g.loItems.flatMap((lo, idx) => [
        `${idx + 1}. ${lo.loCode}: ${lo.loDescription}`,
        `   - ● ${lo.sloBulletLine}`,
      ]),
      '',
    ]),
    '## ตารางแผนการสอนรายครั้ง',
    '',
    '| ครั้งที่ | กลุ่มเนื้อหา (คำอธิบายรายวิชาหลัก) | สิ่งที่ทั้ง 3 วิทยาเขตต้องสอนพร้อมกันในสัปดาห์นี้ | CLO | LO | SLO | KSEC |',
    '|:---:|---|---|:---:|---|---|:---:|',
    ...tpl.sessionRows.flatMap((s) =>
      s.sloItems.map((slo, idx) => {
        const sessionLoList = getSessionLoItems(s);
        const loText = sessionLoList
          .map((l) => (l.description ? `${l.code}: ${l.description}` : l.code))
          .join(' / ');
        const sloText = slo.description ? `${slo.code}: ${slo.description}` : slo.code;
        return `| ${idx === 0 ? s.weekNumber : ''} | ${idx === 0 ? s.contentGroup : ''} | ${idx === 0 ? s.commonCampusTopics : ''} | ${idx === 0 ? s.cloCodes : ''} | ${idx === 0 ? loText : ''} | ${sloText} | ${formatShortKsecCode(slo.ksec)} |`;
      })
    ),
    '',
    'K = ความรู้ | S = ทักษะ | E = จริยธรรม | C = ลักษณะบุคคล',
  ];

  return {
    html,
    markdown: normalizeThaiAcademicMarkdown(mdLines.join('\n')),
  };
}

export function buildStage4Export(data: Stage4CourseOutlineData, courseLabel: string): {
  html: string;
  markdown: string;
} {
  const modRows = data.modules
    .map(
      (m) =>
        `<tr><td>${escapeHtml(m.weekLabel)}</td><td><strong>${escapeHtml(m.moduleTitle)}</strong><br/>${m.coreConcepts.map((c) => `• ${escapeHtml(c)}`).join('<br/>')}</td><td>${escapeHtml(m.alignedCodes)}</td><td>${escapeHtml(m.keyTakeaway)}</td></tr>`
    )
    .join('');

  const bodyHtml = `
    <h2>ภาพรวมโครงสร้างเนื้อหารายวิชา</h2>
    <p class="body-para">${escapeHtml(data.executiveOverview)}</p>
    <h2>กลยุทธ์การสื่อสารสำหรับผู้เรียนทุกเจเนอเรชัน</h2>
    <table>
      <thead><tr><th>กลุ่มผู้เรียน</th><th>แนวทางการสื่อสารและจัดประสบการณ์การเรียนรู้</th></tr></thead>
      <tbody>
        <tr><td><strong>Gen X</strong></td><td>${escapeHtml(data.generationalStrategy.genX)}</td></tr>
        <tr><td><strong>Gen Y</strong></td><td>${escapeHtml(data.generationalStrategy.genY)}</td></tr>
        <tr><td><strong>Gen Z</strong></td><td>${escapeHtml(data.generationalStrategy.genZ)}</td></tr>
      </tbody>
    </table>
    <h2>แนวทางการจัดการเรียนรู้ (Pedagogical Approach)</h2>
    <p class="body-para">${escapeHtml(data.pedagogicalApproach)}</p>
    <h2>โครงสร้างเนื้อหาหลัก 15 สัปดาห์</h2>
    <table><thead><tr><th>สัปดาห์</th><th>โมดูลและประเด็นหลัก</th><th>รหัส CLO / LO / SLO</th><th>ผลลัพธ์สำคัญ</th></tr></thead><tbody>${modRows}</tbody></table>
    <h2>บรรณานุกรมและแหล่งอ้างอิงหลัก (APA 7th Edition)</h2>
    <ol>${data.coreReferences.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}</ol>
  `;

  const mdLines = [
    `# โครงสร้างเนื้อหาการสอนภาพรวมทั้งรายวิชา — ${courseLabel}`,
    '',
    '## ภาพรวมรายวิชา',
    data.executiveOverview,
    '',
    '## แนวทางการสื่อสารตามช่วงวัย',
    `- **Gen X:** ${data.generationalStrategy.genX}`,
    `- **Gen Y:** ${data.generationalStrategy.genY}`,
    `- **Gen Z:** ${data.generationalStrategy.genZ}`,
    '',
    '## แนวทางการสอน',
    data.pedagogicalApproach,
    '',
    '## โครงสร้างเนื้อหารายสัปดาห์ (15 สัปดาห์)',
    ...data.modules.map(
      (m) => `### ${m.weekLabel}: ${m.moduleTitle} (${m.alignedCodes})\n- ${m.coreConcepts.join('\n- ')}\n- **Key Takeaway:** ${m.keyTakeaway}`
    ),
    '',
    '## แหล่งอ้างอิงหลัก (APA 7th)',
    ...data.coreReferences.map((r, i) => `${i + 1}. ${r}`),
  ];

  return {
    html: buildThaiA4WordHtml({
      title: `โครงสร้างเนื้อหาการสอนภาพรวม — ${data.courseTitle || courseLabel}`,
      subtitle: 'เอกสารขั้นตอนที่ 4 · Master Course Content Outline',
      courseLabel,
      bodyHtml,
    }),
    markdown: normalizeThaiAcademicMarkdown(mdLines.join('\n')),
  };
}

/**
 * Cleans Stage 5 document text before exporting to Word (.doc) or Google Docs:
 * - Removes "มีทั้งหมด [X] ข้อ:" / "มีทั้งหมด  ข้อ: " and "มีทั้งหมด [X] วิธี:" / "มีทั้งหมด  วิธี:"
 *   (including optional bold/italic/HTML wrappers and trailing <br>).
 * - Replaces "แผนผังการแบ่งหน้าเอกสาร (Page Budget)" (and Blueprint/Plan variants) with "หน้าเอกสาร".
 */
export function sanitizeStage5ExportText(text: string): string {
  if (!text) return '';

  let cleaned = text;

  // 1. Remove bold/italic/HTML-wrapped count labels
  cleaned = cleaned.replace(
    /\*{1,2}[ \t]*มีทั้งหมด(?:[ \t]*(?:[0-9๐-๙]+|[Xx]))?[ \t]*(?:ข้อ|วิธี)[ \t]*[:：][ \t]*\*{1,2}(?:[ \t]*<br\s*\/?>)*[ \t]*/gi,
    ''
  );
  cleaned = cleaned.replace(
    /\*{1,2}[ \t]*มีทั้งหมด(?:[ \t]*(?:[0-9๐-๙]+|[Xx]))?[ \t]*(?:ข้อ|วิธี)[ \t]*\*{1,2}[ \t]*[:：](?:[ \t]*<br\s*\/?>)*[ \t]*/gi,
    ''
  );
  cleaned = cleaned.replace(
    /<(?:strong|b)>[ \t]*มีทั้งหมด(?:[ \t]*(?:[0-9๐-๙]+|[Xx]))?[ \t]*(?:ข้อ|วิธี)[ \t]*[:：][ \t]*<\/(?:strong|b)>(?:[ \t]*<br\s*\/?>)*[ \t]*/gi,
    ''
  );
  cleaned = cleaned.replace(
    /<(?:strong|b)>[ \t]*มีทั้งหมด(?:[ \t]*(?:[0-9๐-๙]+|[Xx]))?[ \t]*(?:ข้อ|วิธี)[ \t]*<\/(?:strong|b)>[ \t]*[:：](?:[ \t]*<br\s*\/?>)*[ \t]*/gi,
    ''
  );

  // 2. Remove plain count labels
  cleaned = cleaned.replace(
    /มีทั้งหมด(?:[ \t]*(?:[0-9๐-๙]+|[Xx]))?[ \t]*(?:ข้อ|วิธี)[ \t]*[:：](?:[ \t]*<br\s*\/?>)*[ \t]*/gi,
    ''
  );

  // 3. Clean redundant leading <br> left inside markdown table cells
  cleaned = cleaned.replace(/\|[ \t]*(?:<br\s*\/?>[ \t]*)+/gi, '| ');

  // 4. Replace "แผนผังการแบ่งหน้าเอกสาร (Page Budget)" with "หน้าเอกสาร"
  cleaned = cleaned.replace(
    /แผนผังการแบ่งหน้าเอกสาร[ \t]*\(\s*Page[ \t]+Budget(?:[ \t]+(?:Blueprint|Plan))?\s*\)/gi,
    'หน้าเอกสาร'
  );

  return cleaned;
}

export function buildStage5Export(data: TextbookGeneratedData, courseLabel: string): {
  html: string;
  markdown: string;
} {
  const cleanTitle = sanitizeStage5ExportText(data.title || `เอกสารประกอบการสอน ${data.weekLabel}`);
  const sectionsHtml = data.sections
    .map(
      (sec) => `
      <h2>${escapeHtml(sanitizeStage5ExportText(sec.title))}</h2>
      ${markdownToSimpleHtml(sanitizeStage5ExportText(sec.markdown || ''))}
    `
    )
    .join('\n');

  const md = [
    `# ${sanitizeStage5ExportText(data.title || data.weekLabel)}`,
    `**รายวิชา:** ${courseLabel} | **${data.weekLabel}**`,
    '',
    ...data.sections.map(
      (s) => `## ${sanitizeStage5ExportText(s.title)}\n\n${sanitizeStage5ExportText(s.markdown || '')}`
    ),
  ].join('\n\n');

  return {
    html: buildThaiA4WordHtml({
      title: cleanTitle,
      subtitle: `${data.weekLabel} · เอกสารประกอบการสอนฉบับเต็ม (A4 ฟอนต์ Kanit หัวข้อหลักตัวหนา 14 pt · หัวข้อย่อยตัวหนา 12 pt · ตัวอ่าน 12 pt)`,
      courseLabel,
      bodyHtml: sectionsHtml,
      typography: 'kanit-stage5',
    }),
    markdown: normalizeThaiAcademicMarkdown(md),
  };
}

export function buildStage6Export(data: Stage6SlidesData, courseLabel: string): {
  html: string;
  markdown: string;
} {
  const rows = data.slides
    .map((s) => {
      const roleLabel = s.slideRole ? SLIDE_ROLE_LABELS[s.slideRole] : '';
      const layoutLabel = getStage6LayoutLabel(s.layout || 'split-left-right');
      const aiPrompt = s.aiImagePrompt ? `<br/><strong>AI Image Prompt:</strong> ${escapeHtml(s.aiImagePrompt)}` : '';
      const cc0Keywords = s.cc0SearchKeywords || s.imageKeywords
        ? `<br/><strong>CC0 (Pexels/Pixabay):</strong> ${escapeHtml(s.cc0SearchKeywords || s.imageKeywords || '')}`
        : '';
      const subtitleHtml = s.subtitle ? `<br/><em>${escapeHtml(s.subtitle)}</em>` : '';
      const qaTableHtml =
        s.slideRole === 'questions' && s.tableRows && s.tableRows.length > 0
          ? `<div style="margin-top:4pt;"><strong>คำถามและคำตอบ:</strong><ul>${s.tableRows
              .map(
                (r, rIdx) =>
                  `<li><strong>Q${rIdx + 1}:</strong> ${escapeHtml(r[0] || '')}<br/><strong>A${rIdx + 1}:</strong> ${escapeHtml(r[1] || r[r.length - 1] || '')}</li>`
              )
              .join('')}</ul></div>`
          : '';
      return `<tr>
          <td><strong>สไลด์ที่ ${s.slideNumber}</strong><br/>${escapeHtml(roleLabel || s.sectionTag)}<br/><small>${escapeHtml(layoutLabel)}</small><br/>(${s.durationMinutes} นาที)</td>
          <td><strong>${escapeHtml(s.title)}</strong>${subtitleHtml}${qaTableHtml || `<br/><ul>${s.bulletPoints.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`}</td>
          <td>${escapeHtml(s.visualCue)}${aiPrompt}${cc0Keywords}<br/><em>SLO: ${escapeHtml(s.alignedSlo)}</em></td>
          <td>${escapeHtml(s.speakerNotes)}</td>
        </tr>`;
    })
    .join('');

  const bodyHtml = `
    <p class="body-para">ชุดสไลด์ประกอบการสอนขนาด 16:9 (Slide Layout &amp; Design Studio) สำหรับ ${escapeHtml(data.weekLabel)} เรื่อง ${escapeHtml(data.topicTitle)} จำนวน ${data.slides.length} แผ่น เวลาสอนรวม ${data.totalDurationMinutes} นาที</p>
    <table><thead><tr><th>สไลด์ / บทบาท / เลย์เอาต์</th><th>หัวข้อและประเด็นบนสไลด์</th><th>ภาพประกอบ · AI Prompt · CC0 / SLO</th><th>บทพูดบรรยาย (Speaker Notes)</th></tr></thead><tbody>${rows}</tbody></table>
  `;

  const md = [
    `# สไลด์ประกอบการสอน 16:9 — ${data.weekLabel}: ${data.topicTitle}`,
    `**รายวิชา:** ${courseLabel} | **จำนวนสไลด์:** ${data.slides.length} แผ่น | **เวลารวม:** ${data.totalDurationMinutes} นาที`,
    '',
    ...data.slides.map((s) => {
      const roleLabel = s.slideRole ? SLIDE_ROLE_LABELS[s.slideRole] : s.sectionTag;
      const layoutLabel = getStage6LayoutLabel(s.layout || 'split-left-right');
      const qaLines =
        s.slideRole === 'questions' && s.tableRows && s.tableRows.length > 0
          ? s.tableRows.flatMap((r, rIdx) => [
              `- **Q${rIdx + 1}:** ${r[0] || ''}`,
              `  - **คำตอบ (A${rIdx + 1}):** ${r[1] || r[r.length - 1] || ''}`,
            ])
          : s.bulletPoints.map((b) => `- ${b}`);
      const lines = [
        `## สไลด์ที่ ${s.slideNumber}: ${s.title} (${roleLabel} · Layout: ${layoutLabel} · ${s.durationMinutes} นาที · ${s.alignedSlo})`,
        ...(s.subtitle ? [`*${s.subtitle}*`] : []),
        qaLines.join('\n'),
        '',
        `**Visual Cue:** ${s.visualCue}`,
      ];
      if (s.aiImagePrompt) {
        lines.push(`**AI Image Prompt:** ${s.aiImagePrompt}`);
      }
      if (s.cc0SearchKeywords || s.imageKeywords) {
        lines.push(`**CC0 Search Keywords (Pexels / Pixabay):** ${s.cc0SearchKeywords || s.imageKeywords}`);
      }
      lines.push(`**Speaker Notes:** ${s.speakerNotes}`);
      return lines.join('\n');
    }),
  ].join('\n\n');

  return {
    html: buildThaiA4WordHtml({
      title: `คู่มือสไลด์ประกอบการสอน 16:9 — ${data.weekLabel}`,
      subtitle: `${data.topicTitle} (${data.slides.length} สไลด์ · ${data.totalDurationMinutes} นาที)`,
      courseLabel,
      bodyHtml,
    }),
    markdown: normalizeThaiAcademicMarkdown(md),
  };
}

function cleanHex(hex: string | undefined, fallback: string): string {
  const cleaned = (hex || fallback).replace(/^#/, '').trim();
  return /^[0-9a-fA-F]{6}$/.test(cleaned) ? cleaned.toUpperCase() : fallback;
}

async function resolveSlideImageDataUrl(imageUrl: string | undefined): Promise<string | null> {
  if (!imageUrl) return null;
  if (imageUrl.startsWith('data:image/svg+xml')) {
    const { rasterizeSvgDataUrlToPng } = await import('./stage6MediaAttribution');
    return rasterizeSvgDataUrlToPng(imageUrl, 1280, 720);
  }
  if (imageUrl.startsWith('data:image/')) {
    return imageUrl;
  }
  if (!imageUrl.startsWith('https://')) {
    return null;
  }
  try {
    const res = await fetch(`/api/studio/stage6-image-proxy?url=${encodeURIComponent(imageUrl)}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !ct.includes('application/json')) return null;
    const json = (await res.json()) as { dataUrl?: string };
    return typeof json.dataUrl === 'string' && json.dataUrl.startsWith('data:image/')
      ? json.dataUrl
      : null;
  } catch {
    return null;
  }
}

function parseCardText(raw: string, fallbackHeading: string): { heading: string; body: string } {
  const cleaned = normalizeThaiDigits(raw || '').trim();
  const sepMatch = cleaned.match(/^([^:：–-]{2,42})[:：]\s*(.+)$/);
  if (sepMatch) {
    return {
      heading: sepMatch[1].trim(),
      body: sepMatch[2].trim(),
    };
  }
  return {
    heading: fallbackHeading,
    body: cleaned,
  };
}

function parseStepBadge(raw: string, stepNum: number): {
  stepLabel: string;
  durationBadge: string;
  body: string;
} {
  const cleaned = normalizeThaiDigits(raw || '').trim();
  const timeMatch = cleaned.match(/\((\d+\s*นาที)\)/);
  const durationBadge = timeMatch ? timeMatch[1] : '15 นาที';
  const withoutTime = cleaned.replace(/\(\d+\s*นาที\)/, '').trim();
  const colonMatch = withoutTime.match(/^([^:：]{2,32})[:：]\s*(.+)$/);
  if (colonMatch) {
    return {
      stepLabel: colonMatch[1].trim(),
      durationBadge,
      body: colonMatch[2].trim(),
    };
  }
  return {
    stepLabel: `STEP ${stepNum}`,
    durationBadge,
    body: withoutTime,
  };
}

/**
 * Generates a real 16:9 PowerPoint (.pptx) presentation using pptxgenjs
 * with live theme colors, Thai fonts (Kanit / Prompt / TH Sarabun New),
 * 16pt body reading text (keeping headings unchanged), 4 visual outline templates,
 * 8 varied layouts, real PowerPoint tables, CC0/uploaded images, and Speaker Notes.
 */
export async function buildSlidesPptxBlob(
  data: Stage6SlidesData,
  courseCode: string,
  courseTitle: string,
  onProgress?: (percent: number, statusText: string) => void
): Promise<Blob> {
  const presetFallback = SLIDE_THEME_PRESETS['modern-academic'];
  const templateId: SlideOutlineTemplateId =
    data.designConfig?.outlineTemplateId || 'standard-4phase';
  const theme: SlideThemeConfig = data.designConfig?.theme || {
    presetId: 'modern-academic',
    primaryHex: presetFallback.primaryHex,
    accentHex: presetFallback.accentHex,
    bgHex: presetFallback.bgHex,
    surfaceHex: presetFallback.surfaceHex,
    textHex: presetFallback.textHex,
    fontFamily: 'Kanit',
  };

  const isPremiumDark = theme.presetId === 'premium-dark';
  const isPastelTri = theme.presetId === 'pastel-tri';
  const PRIMARY = cleanHex(theme.primaryHex, '1E3A8A');
  const ACCENT = cleanHex(theme.accentHex, '0284C7');
  const BG = cleanHex(theme.bgHex, 'FFFFFF');
  const SURFACE = cleanHex(theme.surfaceHex, 'EFF6FF');
  const TEXT = cleanHex(theme.textHex, '0F172A');
  const MUTED = isPremiumDark ? '94A3B8' : '64748B';
  const BORDER = isPremiumDark ? '334155' : 'CBD5E1';
  const CARD_BG = isPremiumDark ? SURFACE : 'FFFFFF';
  const FONT = theme.fontFamily || 'Kanit';
  const BODY_PT = data.designConfig?.bodyFontSizePt || STAGE6_BODY_FONT_SIZE_PT; // 16pt body reading text
  const DARK_NAVY = '0A2540';
  const SLATE_DARK = '5F6B7A';
  const SLATE_LIGHT = '7C8794';
  const AMBER = 'F59E0B';
  const CYAN = '06B6D4';
  const PASTEL_SKY = 'E0F2FE';
  const PASTEL_MINT = 'D1FAE5';
  const PASTEL_PINK = 'FCE7F3';
  const PASTEL_SKY_BAR = '7DD3FC';
  const PASTEL_MINT_BAR = '6EE7B7';
  const PASTEL_PINK_BAR = 'F9A8D4';

  onProgress?.(8, 'กำลังเตรียมรูปภาพ CC0 สำหรับฝังลงไฟล์ PowerPoint (.pptx)...');

  // Pre-fetch image data URLs (primary + gallery + custom slide/deck backgrounds) in parallel batches of 6
  const imageDataMap = new Map<string, string>();
  const galleryImageDataMap = new Map<string, string>();
  const bgImageDataMap = new Map<string, string>();
  const fetchTasks: Array<{ key: string; url: string; kind: 'primary' | 'gallery' | 'bg' }> = [];
  const seenBgUrls = new Set<string>();

  const deckBgUrl = data.designConfig?.backgroundImageUrl?.trim();
  if (deckBgUrl) {
    seenBgUrls.add(deckBgUrl);
    fetchTasks.push({ key: deckBgUrl, url: deckBgUrl, kind: 'bg' });
  }

  for (const s of data.slides) {
    if (s.imageUrl) {
      fetchTasks.push({ key: s.id, url: s.imageUrl, kind: 'primary' });
    }
    const slideBgUrl = s.backgroundImageUrl?.trim();
    if (slideBgUrl && !seenBgUrls.has(slideBgUrl)) {
      seenBgUrls.add(slideBgUrl);
      fetchTasks.push({ key: slideBgUrl, url: slideBgUrl, kind: 'bg' });
    }
    if (Array.isArray(s.galleryItems)) {
      s.galleryItems.slice(0, 3).forEach((item, gIdx) => {
        if (item?.url) {
          fetchTasks.push({ key: `${s.id}::${gIdx}`, url: item.url, kind: 'gallery' });
        }
      });
    }
  }
  let loadedImages = 0;

  for (let i = 0; i < fetchTasks.length; i += 6) {
    const batch = fetchTasks.slice(i, i + 6);
    await Promise.all(
      batch.map(async (task) => {
        const dataUrl = await resolveSlideImageDataUrl(task.url);
        if (dataUrl) {
          if (task.kind === 'gallery') {
            galleryImageDataMap.set(task.key, dataUrl);
          } else if (task.kind === 'bg') {
            bgImageDataMap.set(task.key, dataUrl);
          } else {
            imageDataMap.set(task.key, dataUrl);
          }
        }
        loadedImages += 1;
        const pct = 10 + Math.round((loadedImages / Math.max(1, fetchTasks.length)) * 55);
        onProgress?.(
          pct,
          `กำลังเตรียมและฝังรูปภาพประกอบและพื้นหลัง (${loadedImages}/${fetchTasks.length} รูป)...`
        );
      })
    );
  }

  onProgress?.(72, 'กำลังประกอบโครงสร้างสไลด์ 16:9 (10 เลย์เอาต์), ตาราง และ Speaker Notes...');

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.author = 'AI Course & Instructional Media Production Studio';
  pptx.title = normalizeThaiDigits(`${courseCode} ${data.weekLabel} - ${data.topicTitle}`.trim());

  const totalSlides = data.slides.length;
  const footerLabel = normalizeThaiDigits(
    `${courseCode ? `${courseCode} · ` : ''}${data.weekLabel} · ${data.topicTitle}`
  );

  const addTemplateFooter = (
    slide: PptxGenJS.Slide,
    s: Stage6SlidesData['slides'][number],
    darkBg = false
  ) => {
    const numStr = `${String(s.slideNumber).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`;

    if (templateId === 'academic-obe') {
      // Signature 3-segment Amber / Cyan / Blue bar at bottom
      slide.addShape(pptx.ShapeType.rect, { x: 0.5, y: 5.14, w: 3.0, h: 0.075, fill: { color: AMBER } });
      slide.addShape(pptx.ShapeType.rect, { x: 3.5, y: 5.14, w: 3.0, h: 0.075, fill: { color: CYAN } });
      slide.addShape(pptx.ShapeType.rect, { x: 6.5, y: 5.14, w: 3.0, h: 0.075, fill: { color: PRIMARY } });

      slide.addText(
        normalizeThaiDigits(`${s.sectionTag || s.phase || data.weekLabel} • LO: ${s.alignedSlo || 'N/A'}`),
        {
          x: 0.5,
          y: 5.25,
          w: 7.4,
          h: 0.25,
          fontFace: FONT,
          fontSize: 9.5,
          color: darkBg ? 'E0F2FE' : PRIMARY,
          bold: true,
        }
      );
      slide.addText(numStr, {
        x: 8.3,
        y: 5.25,
        w: 1.2,
        h: 0.25,
        fontFace: FONT,
        fontSize: 9.5,
        color: darkBg ? 'CBD5E1' : MUTED,
        align: 'right',
        bold: true,
      });
      return;
    }

    if (templateId === 'corporate-gray') {
      // Signature bottom-left rounded slate slide-number tab
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0,
        y: 5.2,
        w: 0.55,
        h: 0.28,
        fill: { color: SLATE_LIGHT },
      });
      slide.addText(String(s.slideNumber), {
        x: 0.04,
        y: 5.21,
        w: 0.44,
        h: 0.26,
        fontFace: FONT,
        fontSize: 10,
        color: 'FFFFFF',
        align: 'center',
        bold: true,
      });
      slide.addText(footerLabel, {
        x: 0.72,
        y: 5.24,
        w: 7.6,
        h: 0.24,
        fontFace: FONT,
        fontSize: 9,
        color: darkBg ? 'CBD5E1' : MUTED,
      });
      slide.addText(`${courseCode || 'SPU'}`, {
        x: 8.5,
        y: 5.24,
        w: 1.05,
        h: 0.24,
        fontFace: FONT,
        fontSize: 9.5,
        color: darkBg ? 'E2E8F0' : SLATE_DARK,
        align: 'right',
        bold: true,
      });
      return;
    }

    if (isPastelTri || templateId === 'google-sites-blueprint') {
      if (isPastelTri) {
        slide.addShape(pptx.ShapeType.rect, { x: 0.5, y: 5.13, w: 3.0, h: 0.06, fill: { color: PASTEL_SKY_BAR } });
        slide.addShape(pptx.ShapeType.rect, { x: 3.5, y: 5.13, w: 3.0, h: 0.06, fill: { color: PASTEL_MINT_BAR } });
        slide.addShape(pptx.ShapeType.rect, { x: 6.5, y: 5.13, w: 3.0, h: 0.06, fill: { color: PASTEL_PINK_BAR } });
      }
      const roleTag = s.slideRole ? SLIDE_ROLE_LABELS[s.slideRole] : s.sectionTag;
      slide.addText(
        normalizeThaiDigits(`${roleTag || data.weekLabel}  ·  ${footerLabel}`),
        {
          x: 0.5,
          y: 5.23,
          w: 7.8,
          h: 0.25,
          fontFace: FONT,
          fontSize: 9,
          color: darkBg ? 'CBD5E1' : MUTED,
        }
      );
      slide.addText(numStr, {
        x: 8.4,
        y: 5.23,
        w: 1.1,
        h: 0.25,
        fontFace: FONT,
        fontSize: 9.5,
        color: darkBg ? 'E2E8F0' : PRIMARY,
        align: 'right',
        bold: true,
      });
      return;
    }

    // tech-seminar & standard-4phase
    slide.addText(footerLabel, {
      x: 0.5,
      y: 5.25,
      w: 7.8,
      h: 0.25,
      fontFace: FONT,
      fontSize: 9,
      color: darkBg ? 'CBD5E1' : MUTED,
    });
    slide.addText(`${s.slideNumber} / ${totalSlides}`, {
      x: 8.5,
      y: 5.25,
      w: 1.0,
      h: 0.25,
      fontFace: FONT,
      fontSize: 9.5,
      color: darkBg ? 'E2E8F0' : MUTED,
      align: 'right',
    });
  };

  const addStandardHeader = (
    slide: PptxGenJS.Slide,
    s: Stage6SlidesData['slides'][number],
    phaseLabel: string
  ) => {
    if (templateId === 'academic-obe') {
      slide.addText(normalizeThaiDigits(s.title), {
        x: 0.5,
        y: 0.28,
        w: 9.0,
        h: 0.62,
        fontFace: FONT,
        fontSize: 20,
        color: TEXT,
        bold: true,
        align: 'center',
        valign: 'middle',
      });
      return;
    }
    if (templateId === 'corporate-gray') {
      slide.addText(normalizeThaiDigits(s.title), {
        x: 0.5,
        y: 0.24,
        w: 9.0,
        h: 0.54,
        fontFace: FONT,
        fontSize: 20,
        color: SLATE_DARK,
        bold: true,
        align: 'center',
        valign: 'middle',
      });
      slide.addText(phaseLabel, {
        x: 0.5,
        y: 0.76,
        w: 9.0,
        h: 0.24,
        fontFace: FONT,
        fontSize: 10,
        color: SLATE_LIGHT,
        align: 'center',
      });
      return;
    }
    // tech-seminar & standard-4phase
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 10, h: 0.9, fill: { color: SURFACE } });
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0.9, w: 10, h: 0.04, fill: { color: ACCENT } });
    slide.addText(phaseLabel, {
      x: 0.5,
      y: 0.1,
      w: 8.6,
      h: 0.24,
      fontFace: FONT,
      fontSize: 10,
      color: ACCENT,
      bold: true,
    });
    slide.addText(normalizeThaiDigits(s.title), {
      x: 0.5,
      y: 0.35,
      w: 8.8,
      h: 0.48,
      fontFace: FONT,
      fontSize: 20,
      color: PRIMARY,
      bold: true,
    });
  };

  for (let idx = 0; idx < totalSlides; idx++) {
    const s = data.slides[idx];
    const slide = pptx.addSlide();
    const layout = s.layout || (idx === 0 ? 'title' : 'two-column');
    const imgData = imageDataMap.get(s.id);
    const phaseLabel = normalizeThaiDigits(
      `${s.phase || s.sectionTag}  ·  ${s.alignedSlo || data.weekLabel}  ·  ${s.durationMinutes} นาที`
    );

    const roleText = s.slideRole ? SLIDE_ROLE_LABELS[s.slideRole] : s.sectionTag || s.phase;

    // Apply custom slide/deck background image + readability scrim underneath slide elements
    const resolvedBgUrl = (s.backgroundImageUrl ?? deckBgUrl ?? '').trim();
    const resolvedBgData = resolvedBgUrl ? bgImageDataMap.get(resolvedBgUrl) : undefined;
    if (resolvedBgData) {
      slide.addImage({
        data: resolvedBgData,
        x: 0,
        y: 0,
        w: 10,
        h: 5.625,
        sizing: { type: 'cover', w: 10, h: 5.625 },
      });
      const bgOp = Math.min(
        95,
        Math.max(0, s.backgroundOverlayOpacity ?? data.designConfig?.backgroundOverlayOpacity ?? 72)
      );
      const bgTone =
        s.backgroundOverlayTone ??
        data.designConfig?.backgroundOverlayTone ??
        (isPremiumDark ? 'dark' : 'light');
      if (bgOp > 0) {
        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 0,
          w: 10,
          h: 5.625,
          fill: {
            color: bgTone === 'dark' ? '0F172A' : 'FFFFFF',
            transparency: Math.max(5, Math.min(98, 100 - bgOp)),
          },
          line: { transparency: 100 },
        });
      }
    }

    if (layout === 'title-hero') {
      // 1. TITLE HERO (สไลด์หน้าปก)
      slide.background = { color: BG };
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 10, h: 0.1, fill: { color: PRIMARY } });
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.55,
        y: 0.42,
        w: 3.9,
        h: 0.38,
        fill: { color: isPastelTri ? PASTEL_SKY : SURFACE },
        line: { color: isPastelTri ? 'BAE6FD' : BORDER, width: 0.75 },
      });
      slide.addText(
        normalizeThaiDigits(`${roleText}  ·  ${s.alignedSlo || data.weekLabel}`),
        {
          x: 0.65,
          y: 0.45,
          w: 3.7,
          h: 0.32,
          fontFace: FONT,
          fontSize: 10.5,
          color: isPremiumDark ? ACCENT : PRIMARY,
          bold: true,
          valign: 'middle',
        }
      );

      const heroTextW = 5.1;
      slide.addText(normalizeThaiDigits(s.title), {
        x: 0.55,
        y: 0.96,
        w: heroTextW,
        h: 1.48,
        fontFace: FONT,
        fontSize: idx === 0 ? 30 : 26,
        color: isPremiumDark ? 'FFFFFF' : PRIMARY,
        bold: true,
        valign: 'top',
      });

      const heroSubtitle = s.subtitle || `${courseCode ? `${courseCode} ` : ''}${courseTitle || data.topicTitle}`.trim();
      if (heroSubtitle) {
        slide.addText(normalizeThaiDigits(heroSubtitle), {
          x: 0.55,
          y: 2.5,
          w: heroTextW,
          h: 0.72,
          fontFace: FONT,
          fontSize: 15,
          color: MUTED,
          valign: 'top',
        });
      }

      if (s.bulletPoints.length > 0) {
        const heroBullets = s.bulletPoints.slice(0, 3).map((bp) => ({
          text: normalizeThaiDigits(bp),
          options: { bullet: true, paraSpaceAfter: 6, color: TEXT },
        }));
        slide.addText(heroBullets, {
          x: 0.55,
          y: 3.3,
          w: heroTextW,
          h: 1.65,
          fontFace: FONT,
          fontSize: Math.min(BODY_PT, 14.5),
          valign: 'top',
        });
      }

      // Right Hero Image Panel
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 5.9,
        y: 0.52,
        w: 3.55,
        h: 4.38,
        fill: { color: isPastelTri ? PASTEL_SKY : SURFACE },
        line: { color: isPastelTri ? 'BAE6FD' : BORDER, width: 1 },
      });
      if (imgData) {
        slide.addImage({
          data: imgData,
          x: 6.0,
          y: 0.62,
          w: 3.35,
          h: 3.76,
          sizing: { type: 'cover', w: 3.35, h: 3.76 },
        });
        slide.addText(
          normalizeThaiDigits([s.imageCaption, s.imageCredit].filter(Boolean).join(' · ') || 'ภาพประกอบ CC0'),
          {
            x: 6.02,
            y: 4.44,
            w: 3.3,
            h: 0.34,
            fontFace: FONT,
            fontSize: 8.5,
            color: MUTED,
            align: 'center',
          }
        );
      } else {
        slide.addText(normalizeThaiDigits(s.visualCue || 'พื้นที่ภาพหน้าปก 16:9'), {
          x: 6.1,
          y: 1.2,
          w: 3.15,
          h: 3.0,
          fontFace: FONT,
          fontSize: 13.5,
          color: MUTED,
          align: 'center',
          valign: 'middle',
        });
      }

      addTemplateFooter(slide, s, isPremiumDark);
    } else if (layout === 'four-col-grid') {
      // 4. 4-COLUMN GRID (ตาราง 4 ช่อง)
      slide.background = { color: BG };
      addStandardHeader(slide, s, normalizeThaiDigits(`${roleText}  ·  ${s.alignedSlo || data.weekLabel}  ·  ${s.durationMinutes} นาที`));

      const cells = s.bulletPoints.slice(0, 4);
      while (cells.length < 4) {
        cells.push(`มิติที่ ${cells.length + 1}: สรุปประเด็นสำคัญ`);
      }
      const gap = 0.18;
      const cellW = (9.0 - gap * 3) / 4;
      const cellBgs = isPastelTri
        ? [PASTEL_SKY, PASTEL_MINT, PASTEL_PINK, PASTEL_SKY]
        : [CARD_BG, CARD_BG, CARD_BG, CARD_BG];
      const cellAccents = isPastelTri
        ? ['0284C7', '059669', 'DB2777', '2563EB']
        : [PRIMARY, ACCENT, PRIMARY, ACCENT];

      cells.forEach((rawCell, cIdx) => {
        const cx = 0.5 + cIdx * (cellW + gap);
        const parsed = parseCardText(rawCell, `มิติที่ ${cIdx + 1}`);
        slide.addShape(pptx.ShapeType.roundRect, {
          x: cx,
          y: 1.2,
          w: cellW,
          h: 3.74,
          fill: { color: cellBgs[cIdx] },
          line: { color: BORDER, width: 1 },
        });
        slide.addShape(pptx.ShapeType.roundRect, {
          x: cx + 0.14,
          y: 1.38,
          w: 0.48,
          h: 0.34,
          fill: { color: cellAccents[cIdx] },
        });
        slide.addText(`0${cIdx + 1}`, {
          x: cx + 0.14,
          y: 1.38,
          w: 0.48,
          h: 0.34,
          fontFace: FONT,
          fontSize: 11,
          color: 'FFFFFF',
          bold: true,
          align: 'center',
          valign: 'middle',
        });
        slide.addText(parsed.heading, {
          x: cx + 0.14,
          y: 1.84,
          w: cellW - 0.28,
          h: 0.54,
          fontFace: FONT,
          fontSize: 13.5,
          color: isPremiumDark ? 'FFFFFF' : PRIMARY,
          bold: true,
          valign: 'top',
        });
        slide.addText(parsed.body, {
          x: cx + 0.14,
          y: 2.44,
          w: cellW - 0.28,
          h: 2.34,
          fontFace: FONT,
          fontSize: 12.5,
          color: TEXT,
          valign: 'top',
        });
      });

      addTemplateFooter(slide, s, isPremiumDark);
    } else if (layout === 'quote-takeaway') {
      // 9. QUOTE / KEY TAKEAWAY (คำคมหรือข้อสรุปสำคัญ)
      slide.background = { color: BG };
      slide.addText(
        normalizeThaiDigits(`${roleText}  ·  ${s.alignedSlo || data.weekLabel}`),
        {
          x: 0.8,
          y: 0.46,
          w: 8.4,
          h: 0.32,
          fontFace: FONT,
          fontSize: 11,
          color: ACCENT,
          bold: true,
          align: 'center',
        }
      );

      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.85,
        y: 0.96,
        w: 8.3,
        h: 3.76,
        fill: { color: isPastelTri ? PASTEL_SKY : SURFACE },
        line: { color: isPastelTri ? 'BAE6FD' : BORDER, width: 1.25 },
      });
      slide.addShape(pptx.ShapeType.rect, {
        x: 0.85,
        y: 0.96,
        w: 0.14,
        h: 3.76,
        fill: { color: PRIMARY },
      });
      slide.addText('“', {
        x: 1.15,
        y: 1.02,
        w: 0.8,
        h: 0.8,
        fontFace: FONT,
        fontSize: 54,
        color: ACCENT,
        bold: true,
      });

      const quoteMain = s.quoteText || s.bulletPoints[0] || s.title;
      slide.addText(normalizeThaiDigits(quoteMain), {
        x: 1.35,
        y: 1.62,
        w: 7.35,
        h: 1.85,
        fontFace: FONT,
        fontSize: 22,
        color: isPremiumDark ? 'FFFFFF' : PRIMARY,
        bold: true,
        align: 'center',
        valign: 'middle',
      });

      const quoteAttribution = s.quoteAuthor || s.subtitle || `${s.title} · ${data.weekLabel}`;
      slide.addText(normalizeThaiDigits(`— ${quoteAttribution}`), {
        x: 1.35,
        y: 3.68,
        w: 7.35,
        h: 0.44,
        fontFace: FONT,
        fontSize: 13.5,
        color: MUTED,
        bold: true,
        align: 'center',
        valign: 'middle',
      });

      if (s.bulletPoints.length > 1) {
        slide.addText(normalizeThaiDigits(s.bulletPoints.slice(1, 3).join('  ·  ')), {
          x: 1.35,
          y: 4.18,
          w: 7.35,
          h: 0.4,
          fontFace: FONT,
          fontSize: 11.5,
          color: TEXT,
          align: 'center',
        });
      }

      addTemplateFooter(slide, s, isPremiumDark);
    } else if (layout === 'visual-top-bottom') {
      // 10. VISUAL TOP + TEXT BOTTOM (ภาพกว้างด้านบน - สรุปด้านล่าง)
      slide.background = { color: BG };
      addStandardHeader(slide, s, normalizeThaiDigits(`${roleText}  ·  ${s.alignedSlo || data.weekLabel}  ·  ${s.durationMinutes} นาที`));

      // Top wide landscape image area
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.5,
        y: 1.08,
        w: 9.0,
        h: 2.24,
        fill: { color: isPastelTri ? PASTEL_SKY : SURFACE },
        line: { color: BORDER, width: 1 },
      });
      if (imgData) {
        slide.addImage({
          data: imgData,
          x: 0.58,
          y: 1.16,
          w: 8.84,
          h: 1.82,
          sizing: { type: 'cover', w: 8.84, h: 1.82 },
        });
        slide.addText(
          normalizeThaiDigits([s.imageCaption, s.imageCredit].filter(Boolean).join(' · ') || 'ภาพกว้างประกอบหัวข้อ (CC0)'),
          {
            x: 0.64,
            y: 3.01,
            w: 8.72,
            h: 0.24,
            fontFace: FONT,
            fontSize: 8.5,
            color: MUTED,
            align: 'right',
          }
        );
      } else {
        slide.addText(normalizeThaiDigits(s.visualCue || 'ภาพกว้างแนวนอน (Landscape Visual 16:9)'), {
          x: 0.8,
          y: 1.4,
          w: 8.4,
          h: 1.6,
          fontFace: FONT,
          fontSize: 14,
          color: MUTED,
          align: 'center',
          valign: 'middle',
        });
      }

      // Bottom 3 concise summary cards
      const bottomCards = s.bulletPoints.slice(0, 3);
      while (bottomCards.length < 3) {
        bottomCards.push(`สรุปประเด็นที่ ${bottomCards.length + 1}`);
      }
      const gap = 0.22;
      const bW = (9.0 - gap * 2) / 3;
      const bBgs = isPastelTri ? [PASTEL_SKY, PASTEL_MINT, PASTEL_PINK] : [CARD_BG, CARD_BG, CARD_BG];
      bottomCards.forEach((bp, bIdx) => {
        const bx = 0.5 + bIdx * (bW + gap);
        slide.addShape(pptx.ShapeType.roundRect, {
          x: bx,
          y: 3.46,
          w: bW,
          h: 1.52,
          fill: { color: bBgs[bIdx] },
          line: { color: BORDER, width: 0.85 },
        });
        slide.addText(`0${bIdx + 1}`, {
          x: bx + 0.14,
          y: 3.55,
          w: 0.42,
          h: 0.26,
          fontFace: FONT,
          fontSize: 10,
          color: ACCENT,
          bold: true,
        });
        slide.addText(normalizeThaiDigits(bp), {
          x: bx + 0.14,
          y: 3.82,
          w: bW - 0.28,
          h: 1.08,
          fontFace: FONT,
          fontSize: 12.5,
          color: TEXT,
          valign: 'top',
        });
      });

      addTemplateFooter(slide, s, isPremiumDark);
    } else if (layout === 'hero-3cards') {
      // GOOGLE SITES BLUEPRINT: HERO + 3 CARDS
      slide.background = { color: BG };
      const heroFill = isPastelTri ? PASTEL_SKY : SURFACE;
      const heroBorder = isPastelTri ? 'BAE6FD' : BORDER;

      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.5,
        y: 0.32,
        w: 9.0,
        h: 1.98,
        fill: { color: heroFill },
        line: { color: heroBorder, width: 1 },
      });

      const heroTextW = imgData ? 5.65 : 8.5;
      slide.addText(
        normalizeThaiDigits(`${roleText}  ·  ${s.alignedSlo || data.weekLabel}  ·  ${s.durationMinutes} นาที`),
        {
          x: 0.72,
          y: 0.44,
          w: heroTextW,
          h: 0.26,
          fontFace: FONT,
          fontSize: 10,
          color: ACCENT,
          bold: true,
        }
      );
      slide.addText(normalizeThaiDigits(s.title), {
        x: 0.72,
        y: 0.74,
        w: heroTextW,
        h: 0.92,
        fontFace: FONT,
        fontSize: idx === 0 ? 24 : 21,
        color: PRIMARY,
        bold: true,
        valign: 'top',
      });
      if (s.imageCaption || s.visualCue) {
        slide.addText(normalizeThaiDigits(s.imageCaption || s.visualCue), {
          x: 0.72,
          y: 1.72,
          w: heroTextW,
          h: 0.44,
          fontFace: FONT,
          fontSize: 11,
          color: MUTED,
          valign: 'top',
        });
      }

      if (imgData) {
        slide.addImage({
          data: imgData,
          x: 6.56,
          y: 0.44,
          w: 2.76,
          h: 1.74,
          sizing: { type: 'cover', w: 2.76, h: 1.74 },
        });
      }

      const cardBgs = isPastelTri ? [PASTEL_SKY, PASTEL_MINT, PASTEL_PINK] : [SURFACE, SURFACE, SURFACE];
      const cardBorders = isPastelTri ? ['BAE6FD', 'A7F3D0', 'FBCFE8'] : [BORDER, BORDER, BORDER];
      const cardAccents = isPastelTri ? ['0284C7', '059669', 'DB2777'] : [PRIMARY, ACCENT, PRIMARY];
      const rawCards = s.bulletPoints.length > 0 ? s.bulletPoints.slice(0, 3) : [s.visualCue || 'ประเด็นสำคัญที่ 1', 'ประเด็นสำคัญที่ 2', 'ประเด็นสำคัญที่ 3'];
      while (rawCards.length < 3) {
        rawCards.push(`ประเด็นสำคัญที่ ${rawCards.length + 1}`);
      }

      rawCards.forEach((cardText, cIdx) => {
        const cx = 0.5 + cIdx * 3.08;
        slide.addShape(pptx.ShapeType.roundRect, {
          x: cx,
          y: 2.48,
          w: 2.84,
          h: 2.48,
          fill: { color: cardBgs[cIdx] },
          line: { color: cardBorders[cIdx], width: 1 },
        });
        slide.addShape(pptx.ShapeType.roundRect, {
          x: cx + 0.16,
          y: 2.64,
          w: 0.52,
          h: 0.34,
          fill: { color: cardAccents[cIdx] },
        });
        slide.addText(`0${cIdx + 1}`, {
          x: cx + 0.16,
          y: 2.64,
          w: 0.52,
          h: 0.34,
          fontFace: FONT,
          fontSize: 11,
          color: 'FFFFFF',
          bold: true,
          align: 'center',
          valign: 'middle',
        });
        slide.addText(normalizeThaiDigits(cardText), {
          x: cx + 0.16,
          y: 3.1,
          w: 2.52,
          h: 1.72,
          fontFace: FONT,
          fontSize: Math.min(BODY_PT, 14),
          color: TEXT,
          valign: 'top',
        });
      });

      addTemplateFooter(slide, s, isPremiumDark);
    } else if (layout === 'split-left-right') {
      // GOOGLE SITES BLUEPRINT: SPLIT LEFT / RIGHT (SWAPPABLE)
      slide.background = { color: BG };
      addStandardHeader(slide, s, normalizeThaiDigits(`${roleText}  ·  ${s.alignedSlo || data.weekLabel}  ·  ${s.durationMinutes} นาที`));

      const imageOnRight = s.splitDirection === 'image-right';
      const mediaX = imageOnRight ? 5.15 : 0.5;
      const textX = imageOnRight ? 0.5 : 5.05;
      const mediaW = 4.35;
      const textW = 4.45;

      // Media Column
      slide.addShape(pptx.ShapeType.roundRect, {
        x: mediaX,
        y: 1.14,
        w: mediaW,
        h: 3.84,
        fill: { color: isPastelTri ? PASTEL_SKY : SURFACE },
        line: { color: isPastelTri ? 'BAE6FD' : BORDER, width: 1 },
      });
      if (imgData) {
        slide.addImage({
          data: imgData,
          x: mediaX + 0.1,
          y: 1.24,
          w: mediaW - 0.2,
          h: 3.24,
          sizing: { type: 'cover', w: mediaW - 0.2, h: 3.24 },
        });
        slide.addText(
          normalizeThaiDigits([s.imageCaption, s.imageCredit].filter(Boolean).join(' · ') || 'ภาพประกอบ CC0'),
          {
            x: mediaX + 0.12,
            y: 4.56,
            w: mediaW - 0.24,
            h: 0.34,
            fontFace: FONT,
            fontSize: 9,
            color: MUTED,
            align: 'center',
          }
        );
      } else {
        slide.addText('ภาพประกอบ / AI Image Prompt', {
          x: mediaX + 0.22,
          y: 1.36,
          w: mediaW - 0.44,
          h: 0.34,
          fontFace: FONT,
          fontSize: 12,
          color: PRIMARY,
          bold: true,
        });
        slide.addText(
          normalizeThaiDigits(s.aiImagePrompt || s.visualCue || 'ภาพประกอบสอดคล้องกับเนื้อหาหน้านี้'),
          {
            x: mediaX + 0.22,
            y: 1.78,
            w: mediaW - 0.44,
            h: 2.15,
            fontFace: FONT,
            fontSize: 12.5,
            color: TEXT,
            valign: 'top',
          }
        );
        if (s.cc0SearchKeywords || s.imageKeywords) {
          slide.addText(
            normalizeThaiDigits(`CC0 (Pexels/Pixabay): ${s.cc0SearchKeywords || s.imageKeywords}`),
            {
              x: mediaX + 0.22,
              y: 4.05,
              w: mediaW - 0.44,
              h: 0.78,
              fontFace: FONT,
              fontSize: 10,
              color: MUTED,
              valign: 'top',
            }
          );
        }
      }

      // Text Column
      slide.addShape(pptx.ShapeType.roundRect, {
        x: textX,
        y: 1.14,
        w: textW,
        h: 3.84,
        fill: { color: isPastelTri ? 'FFFFFF' : BG },
        line: { color: isPastelTri ? 'A7F3D0' : BORDER, width: 1 },
      });
      const bulletRows = (s.bulletPoints.slice(0, 5).length > 0 ? s.bulletPoints.slice(0, 5) : [s.title]).map((bp) => ({
        text: normalizeThaiDigits(bp),
        options: { bullet: true, paraSpaceAfter: 9, color: TEXT },
      }));
      slide.addText(bulletRows, {
        x: textX + 0.2,
        y: 1.32,
        w: textW - 0.4,
        h: 3.48,
        fontFace: FONT,
        fontSize: Math.min(BODY_PT, 15),
        valign: 'top',
      });

      addTemplateFooter(slide, s, isPremiumDark);
    } else if (layout === 'timeline-steps') {
      // GOOGLE SITES BLUEPRINT: TIMELINE / STEP-BY-STEP
      slide.background = { color: BG };
      addStandardHeader(slide, s, normalizeThaiDigits(`${roleText}  ·  ${s.alignedSlo || data.weekLabel}  ·  ${s.durationMinutes} นาที`));

      const steps = s.bulletPoints.slice(0, 4);
      while (steps.length < 3) {
        steps.push(`ขั้นตอนที่ ${steps.length + 1}`);
      }
      const stepCount = steps.length;
      const gap = 0.22;
      const totalW = 9.0;
      const cardW = (totalW - gap * (stepCount - 1)) / stepCount;

      // Connecting line behind badges
      slide.addShape(pptx.ShapeType.rect, {
        x: 0.85,
        y: 1.56,
        w: 8.3,
        h: 0.06,
        fill: { color: isPastelTri ? PASTEL_MINT_BAR : ACCENT },
      });

      const stepFills = isPastelTri ? [PASTEL_SKY, PASTEL_MINT, PASTEL_PINK, PASTEL_SKY] : [SURFACE, SURFACE, SURFACE, SURFACE];
      const stepBadges = isPastelTri ? ['0284C7', '059669', 'DB2777', '0284C7'] : [PRIMARY, ACCENT, PRIMARY, ACCENT];

      steps.forEach((stepText, sIdx) => {
        const sx = 0.5 + sIdx * (cardW + gap);
        slide.addShape(pptx.ShapeType.ellipse, {
          x: sx + cardW / 2 - 0.28,
          y: 1.3,
          w: 0.56,
          h: 0.56,
          fill: { color: stepBadges[sIdx % stepBadges.length] },
        });
        slide.addText(String(sIdx + 1), {
          x: sx + cardW / 2 - 0.28,
          y: 1.3,
          w: 0.56,
          h: 0.56,
          fontFace: FONT,
          fontSize: 13,
          color: 'FFFFFF',
          bold: true,
          align: 'center',
          valign: 'middle',
        });

        slide.addShape(pptx.ShapeType.roundRect, {
          x: sx,
          y: 2.04,
          w: cardW,
          h: 2.9,
          fill: { color: stepFills[sIdx % stepFills.length] },
          line: { color: BORDER, width: 0.75 },
        });
        slide.addText(`ขั้นตอนที่ ${sIdx + 1}`, {
          x: sx + 0.14,
          y: 2.18,
          w: cardW - 0.28,
          h: 0.3,
          fontFace: FONT,
          fontSize: 11.5,
          color: stepBadges[sIdx % stepBadges.length],
          bold: true,
        });
        slide.addText(normalizeThaiDigits(stepText), {
          x: sx + 0.14,
          y: 2.54,
          w: cardW - 0.28,
          h: 2.26,
          fontFace: FONT,
          fontSize: Math.min(BODY_PT, 13.5),
          color: TEXT,
          valign: 'top',
        });
      });

      addTemplateFooter(slide, s, isPremiumDark);
    } else if (layout === 'grid-gallery') {
      // 7. IMAGE GALLERY + CAPTION (แกลเลอรีภาพประกอบ 2–3 ภาพพร้อมคำบรรยาย)
      slide.background = { color: BG };
      addStandardHeader(slide, s, normalizeThaiDigits(`${roleText}  ·  ${s.alignedSlo || data.weekLabel}  ·  ${s.durationMinutes} นาที`));

      const gallerySlots = [0, 1, 2].map((gIdx) => {
        const gItem = s.galleryItems?.[gIdx];
        const gImg =
          galleryImageDataMap.get(`${s.id}::${gIdx}`) ||
          (gIdx === 0 ? imgData : undefined);
        const caption =
          gItem?.caption ||
          (gIdx === 0
            ? s.imageCaption || s.bulletPoints[0] || 'ภาพประกอบที่ 1'
            : s.bulletPoints[gIdx] || `คำบรรยายภาพที่ ${gIdx + 1}`);
        return { img: gImg, caption };
      });
      const hasMultiGallery =
        Boolean(s.galleryItems && s.galleryItems.some((item) => Boolean(item?.url || item?.caption))) ||
        gallerySlots.filter((g) => Boolean(g.img)).length >= 2;

      if (hasMultiGallery) {
        const gap = 0.22;
        const cardW = (9.0 - gap * 2) / 3;
        const cardBgs = isPastelTri ? [PASTEL_SKY, PASTEL_MINT, PASTEL_PINK] : [CARD_BG, CARD_BG, CARD_BG];
        gallerySlots.forEach((slot, gIdx) => {
          const gx = 0.5 + gIdx * (cardW + gap);
          slide.addShape(pptx.ShapeType.roundRect, {
            x: gx,
            y: 1.14,
            w: cardW,
            h: 3.1,
            fill: { color: cardBgs[gIdx] },
            line: { color: BORDER, width: 0.85 },
          });
          if (slot.img) {
            slide.addImage({
              data: slot.img,
              x: gx + 0.08,
              y: 1.22,
              w: cardW - 0.16,
              h: 2.02,
              sizing: { type: 'cover', w: cardW - 0.16, h: 2.02 },
            });
          } else {
            slide.addShape(pptx.ShapeType.roundRect, {
              x: gx + 0.08,
              y: 1.22,
              w: cardW - 0.16,
              h: 2.02,
              fill: { color: SURFACE },
              line: { color: BORDER, width: 0.6 },
            });
            slide.addText(`ภาพประกอบ ${gIdx + 1}`, {
              x: gx + 0.12,
              y: 1.85,
              w: cardW - 0.24,
              h: 0.7,
              fontFace: FONT,
              fontSize: 12,
              color: MUTED,
              align: 'center',
              valign: 'middle',
            });
          }
          slide.addText(normalizeThaiDigits(slot.caption), {
            x: gx + 0.12,
            y: 3.32,
            w: cardW - 0.24,
            h: 0.84,
            fontFace: FONT,
            fontSize: 11.5,
            color: TEXT,
            valign: 'top',
          });
        });

        // Bottom caption strip
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 0.5,
          y: 4.38,
          w: 9.0,
          h: 0.62,
          fill: { color: SURFACE },
          line: { color: BORDER, width: 0.75 },
        });
        slide.addText(
          normalizeThaiDigits(s.subtitle || s.bulletPoints.slice(0, 2).join('  ·  ') || s.visualCue || s.title),
          {
            x: 0.68,
            y: 4.46,
            w: 8.64,
            h: 0.46,
            fontFace: FONT,
            fontSize: 11.5,
            color: TEXT,
            valign: 'middle',
          }
        );
      } else {
        // Legacy fallback: main image + prompt/CC0 tiles + bottom summary
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 0.5,
          y: 1.12,
          w: 4.55,
          h: 2.38,
          fill: { color: isPastelTri ? PASTEL_SKY : SURFACE },
          line: { color: BORDER, width: 0.75 },
        });
        if (imgData) {
          slide.addImage({
            data: imgData,
            x: 0.58,
            y: 1.2,
            w: 4.39,
            h: 1.92,
            sizing: { type: 'cover', w: 4.39, h: 1.92 },
          });
          slide.addText(normalizeThaiDigits(s.imageCaption || s.imageCredit || 'ภาพประกอบหลัก (CC0)'), {
            x: 0.62,
            y: 3.16,
            w: 4.3,
            h: 0.28,
            fontFace: FONT,
            fontSize: 9,
            color: MUTED,
          });
        } else {
          slide.addText(normalizeThaiDigits(s.visualCue || 'พื้นที่ภาพประกอบหลัก 16:9'), {
            x: 0.7,
            y: 1.35,
            w: 4.15,
            h: 1.9,
            fontFace: FONT,
            fontSize: 13,
            color: PRIMARY,
            valign: 'middle',
            align: 'center',
          });
        }

        slide.addShape(pptx.ShapeType.roundRect, {
          x: 5.25,
          y: 1.12,
          w: 4.25,
          h: 1.12,
          fill: { color: isPastelTri ? PASTEL_MINT : SURFACE },
          line: { color: BORDER, width: 0.75 },
        });
        slide.addText('AI Image Prompt', {
          x: 5.4,
          y: 1.2,
          w: 3.95,
          h: 0.26,
          fontFace: FONT,
          fontSize: 10.5,
          color: PRIMARY,
          bold: true,
        });
        slide.addText(normalizeThaiDigits(s.aiImagePrompt || s.visualCue || 'Clean educational flat illustration'), {
          x: 5.4,
          y: 1.48,
          w: 3.95,
          h: 0.68,
          fontFace: FONT,
          fontSize: 10,
          color: TEXT,
          valign: 'top',
        });

        slide.addShape(pptx.ShapeType.roundRect, {
          x: 5.25,
          y: 2.38,
          w: 4.25,
          h: 1.12,
          fill: { color: isPastelTri ? PASTEL_PINK : SURFACE },
          line: { color: BORDER, width: 0.75 },
        });
        slide.addText('CC0 Keywords (Pexels / Pixabay)', {
          x: 5.4,
          y: 2.46,
          w: 3.95,
          h: 0.26,
          fontFace: FONT,
          fontSize: 10.5,
          color: ACCENT,
          bold: true,
        });
        slide.addText(normalizeThaiDigits(s.cc0SearchKeywords || s.imageKeywords || 'education, modern classroom, infographic'), {
          x: 5.4,
          y: 2.74,
          w: 3.95,
          h: 0.68,
          fontFace: FONT,
          fontSize: 10.5,
          color: TEXT,
          valign: 'top',
        });

        slide.addShape(pptx.ShapeType.roundRect, {
          x: 0.5,
          y: 3.66,
          w: 9.0,
          h: 1.34,
          fill: { color: isPastelTri ? 'FFFFFF' : SURFACE },
          line: { color: isPastelTri ? 'BAE6FD' : BORDER, width: 1 },
        });
        slide.addText('สรุปสาระสำคัญประกอบภาพ (Summary)', {
          x: 0.68,
          y: 3.74,
          w: 8.64,
          h: 0.28,
          fontFace: FONT,
          fontSize: 11.5,
          color: PRIMARY,
          bold: true,
        });
        const summaryRows = (s.bulletPoints.slice(0, 3).length > 0 ? s.bulletPoints.slice(0, 3) : [s.title]).map((bp) => ({
          text: normalizeThaiDigits(bp),
          options: { bullet: true, paraSpaceAfter: 4, color: TEXT },
        }));
        slide.addText(summaryRows, {
          x: 0.68,
          y: 4.04,
          w: 8.64,
          h: 0.9,
          fontFace: FONT,
          fontSize: 12.5,
          valign: 'top',
        });
      }

      addTemplateFooter(slide, s, isPremiumDark);
    } else if (layout === 'title') {
      // TITLE / COVER / CLOSING SLIDE
      if (templateId === 'academic-obe') {
        // White clean cover with top-left course pill + amber/blue framed right photo
        slide.background = { color: 'FFFFFF' };
        const textWidth = imgData ? 4.95 : 8.6;

        slide.addShape(pptx.ShapeType.roundRect, {
          x: 0.55,
          y: 0.52,
          w: Math.min(4.75, textWidth),
          h: 0.46,
          fill: { color: SURFACE },
          line: { color: 'BAE6FD', width: 1 },
        });
        slide.addText(
          normalizeThaiDigits(
            idx === 0
              ? `วิชา: ${courseCode ? `${courseCode} ` : ''}${courseTitle || data.weekLabel}`.trim()
              : `${s.sectionTag || s.phase} · ${data.weekLabel}`
          ),
          {
            x: 0.65,
            y: 0.56,
            w: Math.min(4.55, textWidth - 0.2),
            h: 0.38,
            fontFace: FONT,
            fontSize: 14,
            color: PRIMARY,
            bold: true,
            align: 'center',
            valign: 'middle',
          }
        );

        slide.addText(normalizeThaiDigits(s.title), {
          x: 0.55,
          y: 1.18,
          w: textWidth,
          h: 1.45,
          fontFace: FONT,
          fontSize: idx === 0 ? 30 : 26,
          color: TEXT,
          bold: true,
          valign: 'top',
        });

        if (s.bulletPoints.length > 0) {
          const subBullets = s.bulletPoints.slice(0, 3).map((bp) => ({
            text: normalizeThaiDigits(bp),
            options: { bullet: true, paraSpaceAfter: 6, color: '334155' },
          }));
          slide.addText(subBullets, {
            x: 0.55,
            y: 2.75,
            w: textWidth,
            h: 2.1,
            fontFace: FONT,
            fontSize: BODY_PT,
            valign: 'top',
          });
        } else {
          slide.addText(
            normalizeThaiDigits(
              `${data.weekLabel} · เวลาสอน ${data.totalDurationMinutes} นาที · ${totalSlides} สไลด์`
            ),
            {
              x: 0.55,
              y: 2.95,
              w: textWidth,
              h: 0.9,
              fontFace: FONT,
              fontSize: BODY_PT,
              color: MUTED,
            }
          );
        }

        if (imgData) {
          // Offset Amber top-right & Blue bottom-left architectural frame
          slide.addShape(pptx.ShapeType.rect, { x: 6.1, y: 0.42, w: 3.4, h: 1.85, fill: { color: AMBER } });
          slide.addShape(pptx.ShapeType.rect, { x: 5.75, y: 2.35, w: 3.75, h: 2.52, fill: { color: PRIMARY } });
          slide.addImage({
            data: imgData,
            x: 5.88,
            y: 0.58,
            w: 3.48,
            h: 4.15,
            sizing: { type: 'cover', w: 3.48, h: 4.15 },
          });
        }
        addTemplateFooter(slide, s, false);
      } else if (templateId === 'corporate-gray') {
        // Full-bleed photo + semi-transparent slate overlay band
        slide.background = { color: SLATE_DARK };
        if (imgData) {
          slide.addImage({
            data: imgData,
            x: 0,
            y: 0,
            w: 10,
            h: 5.625,
            sizing: { type: 'cover', w: 10, h: 5.625 },
          });
        }
        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 2.15,
          w: 10,
          h: 3.475,
          fill: { color: SLATE_DARK, transparency: 18 },
        });
        slide.addText(
          normalizeThaiDigits(
            idx === 0
              ? `${courseCode ? `${courseCode} · ` : ''}${courseTitle || data.weekLabel}`
              : `${s.sectionTag || s.phase} · ${data.weekLabel}`
          ),
          {
            x: 0.8,
            y: 2.38,
            w: 8.4,
            h: 0.42,
            fontFace: FONT,
            fontSize: 14,
            color: 'E2E8F0',
            align: 'center',
            bold: true,
          }
        );
        slide.addText(normalizeThaiDigits(s.title), {
          x: 0.8,
          y: 2.86,
          w: 8.4,
          h: 1.15,
          fontFace: FONT,
          fontSize: idx === 0 ? 30 : 26,
          color: 'FFFFFF',
          align: 'center',
          bold: true,
          valign: 'middle',
        });
        if (s.bulletPoints.length > 0) {
          slide.addText(normalizeThaiDigits(s.bulletPoints.slice(0, 2).join('  ·  ')), {
            x: 0.8,
            y: 4.1,
            w: 8.4,
            h: 0.9,
            fontFace: FONT,
            fontSize: BODY_PT,
            color: 'F1F5F9',
            align: 'center',
            valign: 'top',
          });
        }
      } else if (templateId === 'tech-seminar') {
        // Soft ice-blue canvas + bold navy gradient headline + right image
        slide.background = { color: BG };
        const textWidth = imgData ? 5.15 : 8.6;
        slide.addText(
          normalizeThaiDigits(
            idx === 0
              ? `${courseCode || 'SEMINAR'} · ${data.weekLabel}`.toUpperCase()
              : `${s.phase || s.sectionTag} · ${data.weekLabel}`
          ),
          {
            x: 0.65,
            y: 0.72,
            w: textWidth,
            h: 0.42,
            fontFace: FONT,
            fontSize: 14,
            color: TEXT,
            bold: true,
          }
        );
        slide.addText(normalizeThaiDigits(s.title), {
          x: 0.65,
          y: 1.24,
          w: textWidth,
          h: 1.75,
          fontFace: FONT,
          fontSize: idx === 0 ? 30 : 26,
          color: PRIMARY,
          bold: true,
          valign: 'top',
        });
        if (s.bulletPoints.length > 0) {
          const subBullets = s.bulletPoints.slice(0, 3).map((bp) => ({
            text: normalizeThaiDigits(bp),
            options: { bullet: true, paraSpaceAfter: 6, color: TEXT },
          }));
          slide.addText(subBullets, {
            x: 0.65,
            y: 3.1,
            w: textWidth,
            h: 1.9,
            fontFace: FONT,
            fontSize: BODY_PT,
            valign: 'top',
          });
        }
        if (imgData) {
          slide.addShape(pptx.ShapeType.roundRect, {
            x: 6.0,
            y: 0.68,
            w: 3.55,
            h: 4.18,
            fill: { color: 'FFFFFF' },
            line: { color: BORDER, width: 1 },
          });
          slide.addImage({
            data: imgData,
            x: 6.1,
            y: 0.78,
            w: 3.35,
            h: 3.98,
            sizing: { type: 'cover', w: 3.35, h: 3.98 },
          });
        }
        addTemplateFooter(slide, s, false);
      } else {
        // Standard-4phase solid primary cover (headings unchanged, body = 16pt)
        slide.background = { color: PRIMARY };
        slide.addShape(pptx.ShapeType.rect, { x: 0, y: 5.28, w: 10, h: 0.345, fill: { color: ACCENT } });

        const textWidth = imgData ? 5.15 : 8.6;
        slide.addText(
          normalizeThaiDigits(
            idx === 0
              ? `${courseCode ? `${courseCode} ` : ''}${courseTitle || data.weekLabel}`.trim()
              : `${s.phase || s.sectionTag}  ·  ${data.weekLabel}`
          ),
          {
            x: 0.65,
            y: 0.62,
            w: textWidth,
            h: 0.42,
            fontFace: FONT,
            fontSize: 14,
            color: 'E0F2FE',
            bold: true,
          }
        );

        slide.addText(normalizeThaiDigits(s.title), {
          x: 0.65,
          y: 1.12,
          w: textWidth,
          h: 1.75,
          fontFace: FONT,
          fontSize: idx === 0 ? 30 : 26,
          color: 'FFFFFF',
          bold: true,
          valign: 'top',
        });

        if (s.bulletPoints.length > 0) {
          const subBullets = s.bulletPoints.slice(0, 4).map((bp) => ({
            text: normalizeThaiDigits(bp),
            options: { bullet: true, paraSpaceAfter: 5, color: 'F1F5F9' },
          }));
          slide.addText(subBullets, {
            x: 0.65,
            y: 2.95,
            w: textWidth,
            h: 2.15,
            fontFace: FONT,
            fontSize: BODY_PT,
            valign: 'top',
          });
        } else {
          slide.addText(
            normalizeThaiDigits(
              `${data.weekLabel}  |  เวลาสอน ${data.totalDurationMinutes} นาที  |  ${totalSlides} สไลด์`
            ),
            {
              x: 0.65,
              y: 3.35,
              w: textWidth,
              h: 0.6,
              fontFace: FONT,
              fontSize: BODY_PT,
              color: 'E2E8F0',
            }
          );
        }

        if (imgData) {
          slide.addShape(pptx.ShapeType.roundRect, {
            x: 6.05,
            y: 0.72,
            w: 3.45,
            h: 4.05,
            fill: { color: 'FFFFFF' },
            line: { color: 'FFFFFF', width: 1.5 },
          });
          slide.addImage({
            data: imgData,
            x: 6.13,
            y: 0.8,
            w: 3.29,
            h: 3.48,
            sizing: { type: 'cover', w: 3.29, h: 3.48 },
          });
          slide.addText(
            normalizeThaiDigits(s.imageCaption || s.imageCredit || 'ภาพประกอบ CC0'),
            {
              x: 6.15,
              y: 4.35,
              w: 3.25,
              h: 0.34,
              fontFace: FONT,
              fontSize: 8.5,
              color: MUTED,
              align: 'right',
            }
          );
        }

        slide.addText(`${s.slideNumber} / ${totalSlides}`, {
          x: 8.5,
          y: 5.32,
          w: 1.0,
          h: 0.26,
          fontFace: FONT,
          fontSize: 10,
          color: 'FFFFFF',
          align: 'right',
          bold: true,
        });
      }
    } else if (layout === 'card-grid') {
      // CARD GRID LAYOUT (3-card LO / 6-card Seminar Grid / 4-column Corporate Slate Band)
      slide.background = { color: BG };
      addStandardHeader(slide, s, phaseLabel);

      const items = s.bulletPoints.length > 0 ? s.bulletPoints.slice(0, 6) : [s.title];

      if (templateId === 'corporate-gray') {
        // Signature 4-column alternating slate horizontal band
        const cols = Math.min(4, Math.max(2, items.length));
        const colW = 10 / cols;
        items.slice(0, cols).forEach((rawItem, cIdx) => {
          const parsed = parseCardText(rawItem, `ประเด็นที่ ${cIdx + 1}`);
          const fillCol = cIdx % 2 === 0 ? SLATE_LIGHT : SLATE_DARK;
          slide.addShape(pptx.ShapeType.rect, {
            x: cIdx * colW,
            y: 1.32,
            w: colW,
            h: 3.55,
            fill: { color: fillCol },
          });
          slide.addShape(pptx.ShapeType.ellipse, {
            x: cIdx * colW + colW / 2 - 0.32,
            y: 1.56,
            w: 0.64,
            h: 0.64,
            fill: { color: fillCol },
            line: { color: 'FFFFFF', width: 1.5 },
          });
          slide.addText(String(cIdx + 1), {
            x: cIdx * colW + colW / 2 - 0.32,
            y: 1.56,
            w: 0.64,
            h: 0.64,
            fontFace: FONT,
            fontSize: 16,
            color: 'FFFFFF',
            bold: true,
            align: 'center',
            valign: 'middle',
          });
          slide.addText(parsed.heading, {
            x: cIdx * colW + 0.18,
            y: 2.34,
            w: colW - 0.36,
            h: 0.56,
            fontFace: FONT,
            fontSize: 14,
            color: 'FFFFFF',
            bold: true,
            align: 'center',
            valign: 'middle',
          });
          slide.addText(parsed.body, {
            x: cIdx * colW + 0.18,
            y: 2.94,
            w: colW - 0.36,
            h: 1.78,
            fontFace: FONT,
            fontSize: BODY_PT,
            color: 'F8FAFC',
            align: 'center',
            valign: 'top',
          });
        });
      } else {
        // Academic OBE (2-3 crisp cards) or Tech Seminar (up to 6 blue-header cards)
        const count = items.length;
        const cols = count <= 2 ? 2 : count === 4 ? 2 : 3;
        const rows = Math.ceil(count / cols);
        const startY = 1.12;
        const availH = 3.9;
        const gapX = 0.24;
        const gapY = 0.22;
        const cardW = (9.0 - gapX * (cols - 1)) / cols;
        const cardH = (availH - gapY * (rows - 1)) / rows;

        items.forEach((rawItem, idxCard) => {
          const r = Math.floor(idxCard / cols);
          const c = idxCard % cols;
          const x = 0.5 + c * (cardW + gapX);
          const y = startY + r * (cardH + gapY);
          const parsed = parseCardText(rawItem, `ประเด็นที่ ${idxCard + 1}`);

          slide.addShape(pptx.ShapeType.roundRect, {
            x,
            y,
            w: cardW,
            h: cardH,
            fill: { color: 'FFFFFF' },
            line: { color: BORDER, width: 1 },
          });

          if (templateId === 'tech-seminar') {
            slide.addShape(pptx.ShapeType.rect, {
              x,
              y,
              w: cardW,
              h: 0.42,
              fill: { color: PRIMARY },
            });
            slide.addText(parsed.heading, {
              x: x + 0.14,
              y: y + 0.04,
              w: cardW - 0.28,
              h: 0.34,
              fontFace: FONT,
              fontSize: 13.5,
              color: 'FFFFFF',
              bold: true,
              valign: 'middle',
            });
            slide.addText(parsed.body, {
              x: x + 0.14,
              y: y + 0.48,
              w: cardW - 0.28,
              h: cardH - 0.56,
              fontFace: FONT,
              fontSize: BODY_PT,
              color: TEXT,
              valign: 'top',
            });
          } else {
            // Academic OBE / Standard card with top accent dot + bold heading + 16pt body
            slide.addShape(pptx.ShapeType.ellipse, {
              x: x + 0.16,
              y: y + 0.2,
              w: 0.18,
              h: 0.18,
              fill: { color: PRIMARY },
            });
            slide.addText(parsed.heading, {
              x: x + 0.42,
              y: y + 0.12,
              w: cardW - 0.54,
              h: 0.46,
              fontFace: FONT,
              fontSize: 14,
              color: PRIMARY,
              bold: true,
              valign: 'middle',
            });
            slide.addText(parsed.body, {
              x: x + 0.18,
              y: y + 0.64,
              w: cardW - 0.36,
              h: cardH - 0.76,
              fontFace: FONT,
              fontSize: BODY_PT,
              color: TEXT,
              valign: 'top',
            });
          }
        });
      }
      addTemplateFooter(slide, s, false);
    } else if (layout === 'process-steps') {
      // PROCESS / WORKSHOP STEPS LAYOUT
      slide.background = { color: BG };
      addStandardHeader(slide, s, phaseLabel);

      const steps = (s.bulletPoints.length > 0 ? s.bulletPoints : [s.title]).slice(0, 4);

      if (templateId === 'corporate-gray') {
        // Signature Gray horizontal process ribbon + white circles + 16pt columns below
        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 1.48,
          w: 10,
          h: 1.15,
          fill: { color: SLATE_DARK },
        });
        const cols = Math.max(2, steps.length);
        const colW = 9.0 / cols;
        steps.forEach((rawStep, iStep) => {
          const parsed = parseStepBadge(rawStep, iStep + 1);
          const cx = 0.5 + iStep * colW + colW / 2;
          slide.addShape(pptx.ShapeType.ellipse, {
            x: cx - 0.36,
            y: 1.69,
            w: 0.72,
            h: 0.72,
            fill: { color: 'FFFFFF' },
          });
          slide.addText(String(iStep + 1), {
            x: cx - 0.36,
            y: 1.69,
            w: 0.72,
            h: 0.72,
            fontFace: FONT,
            fontSize: 18,
            color: SLATE_DARK,
            bold: true,
            align: 'center',
            valign: 'middle',
          });
          slide.addText(parsed.stepLabel, {
            x: 0.5 + iStep * colW + 0.1,
            y: 2.8,
            w: colW - 0.2,
            h: 0.42,
            fontFace: FONT,
            fontSize: 14,
            color: SLATE_DARK,
            bold: true,
            align: 'center',
          });
          slide.addText(parsed.body, {
            x: 0.5 + iStep * colW + 0.1,
            y: 3.24,
            w: colW - 0.2,
            h: 1.75,
            fontFace: FONT,
            fontSize: BODY_PT,
            color: TEXT,
            align: 'center',
            valign: 'top',
          });
        });
      } else {
        // 2x2 Workshop Step Cards (Tech Seminar blue cards with white minute circle / Academic rounded cards)
        const cols = 2;
        const rows = Math.ceil(steps.length / 2);
        const gapX = 0.26;
        const gapY = 0.22;
        const cardW = (9.0 - gapX) / cols;
        const cardH = (3.85 - gapY * Math.max(0, rows - 1)) / Math.max(1, rows);
        const isTech = templateId === 'tech-seminar';

        steps.forEach((rawStep, iStep) => {
          const r = Math.floor(iStep / 2);
          const c = iStep % 2;
          const x = 0.5 + c * (cardW + gapX);
          const y = 1.12 + r * (cardH + gapY);
          const parsed = parseStepBadge(rawStep, iStep + 1);

          slide.addShape(pptx.ShapeType.roundRect, {
            x,
            y,
            w: cardW,
            h: cardH,
            fill: { color: isTech ? PRIMARY : SURFACE },
            line: { color: isTech ? PRIMARY : BORDER, width: 1 },
          });
          slide.addText(parsed.stepLabel, {
            x: x + 0.22,
            y: y + 0.14,
            w: cardW - 1.35,
            h: 0.38,
            fontFace: FONT,
            fontSize: 14,
            color: isTech ? 'FFFFFF' : PRIMARY,
            bold: true,
          });
          slide.addText(parsed.body, {
            x: x + 0.22,
            y: y + 0.54,
            w: cardW - 1.35,
            h: cardH - 0.64,
            fontFace: FONT,
            fontSize: BODY_PT,
            color: isTech ? 'F1F5F9' : TEXT,
            valign: 'top',
          });
          // Circular time / step badge on right
          slide.addShape(pptx.ShapeType.ellipse, {
            x: x + cardW - 1.05,
            y: y + cardH / 2 - 0.44,
            w: 0.88,
            h: 0.88,
            fill: { color: isTech ? 'FFFFFF' : PRIMARY },
          });
          slide.addText(parsed.durationBadge, {
            x: x + cardW - 1.05,
            y: y + cardH / 2 - 0.44,
            w: 0.88,
            h: 0.88,
            fontFace: FONT,
            fontSize: 11.5,
            color: isTech ? DARK_NAVY : 'FFFFFF',
            bold: true,
            align: 'center',
            valign: 'middle',
          });
        });
      }
      addTemplateFooter(slide, s, false);
    } else if (layout === 'dark-focus') {
      // DARK FOCUS / PAIN POINTS / OVERLAPPING SLATE CARD
      if (templateId === 'corporate-gray') {
        // Left wide photo + right heading + overlapping dark-slate floating card
        slide.background = { color: 'FFFFFF' };
        if (imgData) {
          slide.addImage({
            data: imgData,
            x: 0.45,
            y: 0.55,
            w: 5.55,
            h: 4.35,
            sizing: { type: 'cover', w: 5.55, h: 4.35 },
          });
        } else {
          slide.addShape(pptx.ShapeType.rect, {
            x: 0.45,
            y: 0.55,
            w: 5.55,
            h: 4.35,
            fill: { color: SURFACE },
          });
        }
        slide.addText(normalizeThaiDigits(s.title), {
          x: 5.75,
          y: 0.45,
          w: 3.75,
          h: 1.05,
          fontFace: FONT,
          fontSize: 20,
          color: SLATE_DARK,
          bold: true,
          align: 'center',
          valign: 'middle',
        });
        slide.addShape(pptx.ShapeType.rect, {
          x: 5.25,
          y: 1.55,
          w: 4.25,
          h: 3.5,
          fill: { color: SLATE_DARK },
        });
        const bulletRows = s.bulletPoints.slice(0, 4).map((bp) => ({
          text: normalizeThaiDigits(bp),
          options: { bullet: true, paraSpaceAfter: 8, color: 'FFFFFF' },
        }));
        slide.addText(bulletRows.length > 0 ? bulletRows : [{ text: normalizeThaiDigits(s.title) }], {
          x: 5.5,
          y: 1.75,
          w: 3.78,
          h: 3.12,
          fontFace: FONT,
          fontSize: BODY_PT,
          valign: 'top',
        });
        addTemplateFooter(slide, s, false);
      } else {
        // Tech Seminar / Academic dark high-contrast bars (like PDF 2 p.6)
        slide.background = { color: DARK_NAVY };
        slide.addText(normalizeThaiDigits(s.title), {
          x: 0.6,
          y: 0.42,
          w: 8.8,
          h: 0.72,
          fontFace: FONT,
          fontSize: 24,
          color: 'FFFFFF',
          bold: true,
          align: 'center',
          valign: 'middle',
        });
        const pts = (s.bulletPoints.length > 0 ? s.bulletPoints : [s.title]).slice(0, 4);
        const barH = pts.length <= 3 ? 0.92 : 0.76;
        const barGap = pts.length <= 3 ? 0.24 : 0.16;
        const totalBarsH = pts.length * barH + (pts.length - 1) * barGap;
        const startY = Math.max(1.28, 1.25 + (3.65 - totalBarsH) / 2);

        pts.forEach((bp, iPt) => {
          const y = startY + iPt * (barH + barGap);
          slide.addShape(pptx.ShapeType.roundRect, {
            x: 1.0,
            y,
            w: 8.0,
            h: barH,
            fill: { color: 'FFFFFF' },
          });
          slide.addText(`•  ${normalizeThaiDigits(bp)}`, {
            x: 1.28,
            y: y + 0.08,
            w: 7.45,
            h: barH - 0.16,
            fontFace: FONT,
            fontSize: BODY_PT,
            color: DARK_NAVY,
            bold: true,
            valign: 'middle',
          });
        });
        addTemplateFooter(slide, s, true);
      }
    } else if (layout === 'split-screen') {
      // SPLIT-SCREEN: 42% LEFT CONTENT PANEL + 58% VISUAL OR NUMBERED LESSONS RIGHT
      slide.background = { color: BG };
      const isTech = templateId === 'tech-seminar';
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 4.35,
        h: 5.625,
        fill: { color: isTech ? DARK_NAVY : SURFACE },
      });
      if (!isTech) {
        slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.12, h: 5.625, fill: { color: PRIMARY } });
      }

      slide.addText(phaseLabel, {
        x: 0.38,
        y: 0.34,
        w: 3.75,
        h: 0.3,
        fontFace: FONT,
        fontSize: 10,
        color: isTech ? '93C5FD' : ACCENT,
        bold: true,
      });

      slide.addText(normalizeThaiDigits(s.title), {
        x: 0.38,
        y: 0.68,
        w: 3.75,
        h: 1.0,
        fontFace: FONT,
        fontSize: 20,
        color: isTech ? 'FFFFFF' : PRIMARY,
        bold: true,
        valign: 'top',
      });

      const bulletRows = s.bulletPoints.slice(0, 5).map((bp) => ({
        text: normalizeThaiDigits(bp),
        options: { bullet: true, paraSpaceAfter: 7, color: isTech ? 'F1F5F9' : TEXT },
      }));
      slide.addText(bulletRows.length > 0 ? bulletRows : [{ text: normalizeThaiDigits(s.title) }], {
        x: 0.38,
        y: 1.76,
        w: 3.75,
        h: 3.28,
        fontFace: FONT,
        fontSize: BODY_PT,
        valign: 'top',
      });

      if (imgData) {
        slide.addImage({
          data: imgData,
          x: 4.55,
          y: 0.35,
          w: 5.1,
          h: 4.42,
          sizing: { type: 'cover', w: 5.1, h: 4.42 },
        });
        slide.addShape(pptx.ShapeType.rect, {
          x: 4.55,
          y: 4.8,
          w: 5.1,
          h: 0.32,
          fill: { color: SURFACE },
        });
        slide.addText(
          normalizeThaiDigits(
            [s.imageCaption, s.imageCredit].filter(Boolean).join(' · ') || 'ภาพประกอบ CC0'
          ),
          {
            x: 4.65,
            y: 4.82,
            w: 4.9,
            h: 0.28,
            fontFace: FONT,
            fontSize: 8.5,
            color: MUTED,
            align: 'right',
          }
        );
      } else {
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 4.65,
          y: 0.55,
          w: 4.9,
          h: 4.4,
          fill: { color: BG },
          line: { color: BORDER, width: 1 },
        });
        slide.addText(normalizeThaiDigits(`แนวทางภาพประกอบ\n\n${s.visualCue}`), {
          x: 4.95,
          y: 1.0,
          w: 4.3,
          h: 3.4,
          fontFace: FONT,
          fontSize: BODY_PT,
          color: MUTED,
          valign: 'middle',
          align: 'center',
        });
      }

      addTemplateFooter(slide, s, false);
    } else if (layout === 'big-stat') {
      // 6. BIG NUMBER / STAT FOCUS (supports 1 or 2 highlight stats)
      slide.background = { color: BG };
      addStandardHeader(slide, s, phaseLabel);

      const isAcademic = templateId === 'academic-obe';
      const hasSecondStat = Boolean(s.bigStatValue2?.trim());

      if (hasSecondStat) {
        // Two stacked big-stat cards on the left + explanation card on the right
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 0.5,
          y: 1.15,
          w: 4.2,
          h: 1.82,
          fill: { color: isPastelTri ? PASTEL_SKY : PRIMARY },
        });
        slide.addText(normalizeThaiDigits(s.bigStatValue || '100%'), {
          x: 0.7,
          y: 1.28,
          w: 3.8,
          h: 0.88,
          fontFace: FONT,
          fontSize: 36,
          color: isPastelTri ? PRIMARY : 'FFFFFF',
          bold: true,
          align: 'center',
        });
        slide.addText(normalizeThaiDigits(s.bigStatLabel || s.sectionTag), {
          x: 0.7,
          y: 2.22,
          w: 3.8,
          h: 0.6,
          fontFace: FONT,
          fontSize: 12.5,
          color: isPastelTri ? TEXT : 'E0F2FE',
          align: 'center',
        });

        slide.addShape(pptx.ShapeType.roundRect, {
          x: 0.5,
          y: 3.16,
          w: 4.2,
          h: 1.82,
          fill: { color: isPastelTri ? PASTEL_MINT : SURFACE },
          line: { color: BORDER, width: 1 },
        });
        slide.addText(normalizeThaiDigits(s.bigStatValue2 || ''), {
          x: 0.7,
          y: 3.28,
          w: 3.8,
          h: 0.88,
          fontFace: FONT,
          fontSize: 34,
          color: isPremiumDark ? ACCENT : PRIMARY,
          bold: true,
          align: 'center',
        });
        slide.addText(normalizeThaiDigits(s.bigStatLabel2 || 'ตัวชี้วัดรอง'), {
          x: 0.7,
          y: 4.22,
          w: 3.8,
          h: 0.6,
          fontFace: FONT,
          fontSize: 12.5,
          color: TEXT,
          align: 'center',
        });

        slide.addShape(pptx.ShapeType.roundRect, {
          x: 5.0,
          y: 1.15,
          w: 4.5,
          h: 3.84,
          fill: { color: CARD_BG },
          line: { color: BORDER, width: 1 },
        });
        const bulletRows = s.bulletPoints.slice(0, 4).map((bp) => ({
          text: normalizeThaiDigits(bp),
          options: { bullet: true, paraSpaceAfter: 8, color: TEXT },
        }));
        slide.addText(bulletRows.length > 0 ? bulletRows : [{ text: normalizeThaiDigits(s.visualCue) }], {
          x: 5.25,
          y: 1.4,
          w: 4.0,
          h: 3.35,
          fontFace: FONT,
          fontSize: Math.min(BODY_PT, 15),
          valign: 'top',
        });
      } else {
        // Single Big Stat Highlight Box
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 0.5,
          y: 1.15,
          w: 4.2,
          h: isAcademic ? 3.85 : 1.78,
          fill: { color: isAcademic ? SURFACE : PRIMARY },
          line: isAcademic ? { color: 'BAE6FD', width: 1 } : undefined,
        });
        slide.addText(normalizeThaiDigits(s.bigStatValue || '100%'), {
          x: 0.7,
          y: isAcademic ? 1.85 : 1.26,
          w: 3.8,
          h: 0.95,
          fontFace: FONT,
          fontSize: 38,
          color: isAcademic ? PRIMARY : 'FFFFFF',
          bold: true,
          align: 'center',
        });
        slide.addText(normalizeThaiDigits(s.bigStatLabel || s.sectionTag), {
          x: 0.7,
          y: isAcademic ? 2.9 : 2.24,
          w: 3.8,
          h: 0.7,
          fontFace: FONT,
          fontSize: 13,
          color: isAcademic ? TEXT : 'E0F2FE',
          bold: isAcademic,
          align: 'center',
        });

        if (isAcademic) {
          slide.addShape(pptx.ShapeType.roundRect, {
            x: 5.0,
            y: 1.15,
            w: 4.5,
            h: 3.85,
            fill: { color: CARD_BG },
            line: { color: BORDER, width: 1 },
          });
          const bulletRows = s.bulletPoints.slice(0, 4).map((bp) => ({
            text: normalizeThaiDigits(bp),
            options: { bullet: true, paraSpaceAfter: 8, color: TEXT },
          }));
          slide.addText(bulletRows.length > 0 ? bulletRows : [{ text: normalizeThaiDigits(s.visualCue) }], {
            x: 5.25,
            y: 1.42,
            w: 4.0,
            h: 3.35,
            fontFace: FONT,
            fontSize: BODY_PT,
            valign: 'top',
          });
        } else {
          const bulletRows = s.bulletPoints.slice(0, 4).map((bp) => ({
            text: normalizeThaiDigits(bp),
            options: { bullet: true, paraSpaceAfter: 6, color: TEXT },
          }));
          slide.addText(bulletRows, {
            x: 0.5,
            y: 3.05,
            w: 4.2,
            h: 2.02,
            fontFace: FONT,
            fontSize: BODY_PT,
            valign: 'top',
          });

          if (imgData) {
            slide.addShape(pptx.ShapeType.roundRect, {
              x: 5.0,
              y: 1.15,
              w: 4.5,
              h: 3.88,
              fill: { color: SURFACE },
              line: { color: BORDER, width: 0.75 },
            });
            slide.addImage({
              data: imgData,
              x: 5.08,
              y: 1.23,
              w: 4.34,
              h: 3.36,
              sizing: { type: 'cover', w: 4.34, h: 3.36 },
            });
            slide.addText(
              normalizeThaiDigits([s.imageCaption, s.imageCredit].filter(Boolean).join(' · ')),
              {
                x: 5.12,
                y: 4.64,
                w: 4.26,
                h: 0.32,
                fontFace: FONT,
                fontSize: 8.5,
                color: MUTED,
                align: 'right',
              }
            );
          } else {
            slide.addShape(pptx.ShapeType.roundRect, {
              x: 5.0,
              y: 1.15,
              w: 4.5,
              h: 3.88,
              fill: { color: SURFACE },
              line: { color: BORDER, width: 1 },
            });
            slide.addText(normalizeThaiDigits(s.visualCue), {
              x: 5.25,
              y: 1.4,
              w: 4.0,
              h: 3.35,
              fontFace: FONT,
              fontSize: BODY_PT,
              color: TEXT,
              valign: 'middle',
              align: 'center',
            });
          }
        }
      }

      addTemplateFooter(slide, s, isPremiumDark);
    } else if (layout === 'comparison-table') {
      // 8. COMPARISON TABLE LAYOUT (2-column Pros/Cons or structured table)
      slide.background = { color: BG };
      addStandardHeader(slide, s, phaseLabel);

      const isQaSlide = s.slideRole === 'questions';
      const headers =
        s.tableHeaders && s.tableHeaders.length >= 2
          ? s.tableHeaders
          : isQaSlide
            ? ['คำถามท้ายบท (Questions)', 'คำตอบ / เฉลย (Answers)']
            : ['ประเด็นเปรียบเทียบ', 'ข้อดี / หลังปรับปรุง', 'ข้อจำกัด / ก่อนปรับปรุง'];
      const rawRows =
        s.tableRows && s.tableRows.length > 0
          ? s.tableRows
          : isQaSlide
            ? s.bulletPoints.slice(0, 3).map((bp, rIdx) => {
                const parts = bp.split(/—\s*คำตอบ[:：]?|\|\s*คำตอบ[:：]?/i);
                return [
                  (parts[0] || `ข้อที่ ${rIdx + 1}: ${bp}`).trim(),
                  (parts[1] || 'แนวคำตอบตามประเด็นหลักของบทเรียน').trim(),
                ];
              })
            : s.bulletPoints.slice(0, 4).map((bp, rIdx) => [
                `ประเด็นที่ ${rIdx + 1}`,
                bp,
                'ประยุกต์ใช้ในงานจริง',
              ]);

      const tableRows: PptxGenJS.TableRow[] = [
        headers.map((h) => ({
          text: normalizeThaiDigits(h),
          options: {
            bold: true,
            color: 'FFFFFF',
            fill: { color: PRIMARY },
            fontFace: FONT,
            fontSize: 12,
            margin: 5,
          },
        })),
        ...rawRows.slice(0, 4).map((row, rIdx) =>
          headers.map((_, cIdx) => ({
            text: normalizeThaiDigits(
              isQaSlide
                ? `${cIdx === 0 ? `Q${rIdx + 1}: ` : `A${rIdx + 1}: `}${row[cIdx] || '—'}`
                : row[cIdx] || '—'
            ),
            options: {
              color: TEXT,
              fill: { color: rIdx % 2 === 0 ? CARD_BG : SURFACE },
              fontFace: FONT,
              fontSize: Math.min(BODY_PT, 13.5),
              bold: cIdx === 0 && !isQaSlide,
              margin: 4,
            },
          }))
        ),
      ];

      slide.addTable(tableRows, {
        x: 0.5,
        y: 1.12,
        w: 9.0,
        border: { pt: 0.75, color: BORDER },
        valign: 'middle',
      });

      if (!isQaSlide && s.bulletPoints.length > 0) {
        slide.addText(
          normalizeThaiDigits(`สรุปสำคัญ: ${s.bulletPoints.slice(0, 2).join('  |  ')}`),
          {
            x: 0.5,
            y: 4.46,
            w: 9.0,
            h: 0.58,
            fontFace: FONT,
            fontSize: Math.min(BODY_PT, 14.5),
            color: isPremiumDark ? ACCENT : PRIMARY,
            bold: true,
          }
        );
      }

      addTemplateFooter(slide, s, isPremiumDark);
    } else {
      // TWO-COLUMN (DEFAULT): 16pt BODY TEXT + CC0 PHOTO (Corporate Gray flips image left / text right)
      slide.background = { color: BG };
      addStandardHeader(slide, s, phaseLabel);

      const isGray = templateId === 'corporate-gray';
      const isAcademic = templateId === 'academic-obe';

      // Extract TL;DR callout if present in academic-obe
      let mainBullets = s.bulletPoints.slice(0, 5);
      let tldrLine = '';
      if (isAcademic && mainBullets.length >= 2) {
        const last = mainBullets[mainBullets.length - 1];
        if (/^(สาระสำคัญ|TL;DR|สรุป)/i.test(last)) {
          tldrLine = last;
          mainBullets = mainBullets.slice(0, -1);
        }
      }

      const textX = isGray ? 5.1 : 0.5;
      const textW = isGray ? 4.4 : 4.25;
      const mediaX = isGray ? 0.5 : 4.98;
      const mediaW = isGray ? 4.35 : 4.52;

      const bulletRows = mainBullets.map((bp) => ({
        text: normalizeThaiDigits(bp),
        options: { bullet: true, paraSpaceAfter: 8, color: TEXT },
      }));
      slide.addText(bulletRows.length > 0 ? bulletRows : [{ text: normalizeThaiDigits(s.title) }], {
        x: textX,
        y: 1.16,
        w: textW,
        h: tldrLine ? 2.85 : 3.85,
        fontFace: FONT,
        fontSize: BODY_PT,
        valign: 'top',
      });

      if (tldrLine) {
        slide.addShape(pptx.ShapeType.roundRect, {
          x: textX,
          y: 4.1,
          w: textW,
          h: 0.88,
          fill: { color: SURFACE },
          line: { color: 'BAE6FD', width: 1 },
        });
        slide.addText(normalizeThaiDigits(tldrLine), {
          x: textX + 0.14,
          y: 4.16,
          w: textW - 0.28,
          h: 0.76,
          fontFace: FONT,
          fontSize: BODY_PT,
          color: PRIMARY,
          bold: true,
          valign: 'middle',
        });
      }

      // Media Column
      if (imgData) {
        slide.addShape(pptx.ShapeType.roundRect, {
          x: mediaX,
          y: 1.16,
          w: mediaW,
          h: 3.84,
          fill: { color: SURFACE },
          line: { color: BORDER, width: 0.75 },
        });
        slide.addImage({
          data: imgData,
          x: mediaX + 0.08,
          y: 1.24,
          w: mediaW - 0.16,
          h: 3.34,
          sizing: { type: 'cover', w: mediaW - 0.16, h: 3.34 },
        });
        slide.addText(
          normalizeThaiDigits(
            [s.imageCaption, s.imageCredit].filter(Boolean).join(' · ') || 'ภาพประกอบ CC0'
          ),
          {
            x: mediaX + 0.12,
            y: 4.64,
            w: mediaW - 0.24,
            h: 0.3,
            fontFace: FONT,
            fontSize: 8.5,
            color: MUTED,
            align: 'right',
          }
        );
      } else {
        slide.addShape(pptx.ShapeType.roundRect, {
          x: mediaX,
          y: 1.16,
          w: mediaW,
          h: 3.84,
          fill: { color: SURFACE },
          line: { color: BORDER, width: 1 },
        });
        slide.addText('Visual Cue / แนวทางกราฟิก 16:9', {
          x: mediaX + 0.22,
          y: 1.38,
          w: mediaW - 0.44,
          h: 0.35,
          fontFace: FONT,
          fontSize: 12,
          color: ACCENT,
          bold: true,
        });
        slide.addText(normalizeThaiDigits(s.visualCue || 'จัดวางแผนภาพสรุปแนวคิด'), {
          x: mediaX + 0.22,
          y: 1.82,
          w: mediaW - 0.44,
          h: 2.98,
          fontFace: FONT,
          fontSize: BODY_PT,
          color: TEXT,
          valign: 'top',
        });
      }

      addTemplateFooter(slide, s, false);
    }

    const extraNotes: string[] = [];
    if (s.speakerNotes) extraNotes.push(s.speakerNotes);
    if (s.aiImagePrompt) extraNotes.push(`AI Image Prompt: ${s.aiImagePrompt}`);
    if (s.cc0SearchKeywords || s.imageKeywords) {
      extraNotes.push(`CC0 Search Keywords (Pexels/Pixabay): ${s.cc0SearchKeywords || s.imageKeywords}`);
    }
    if (extraNotes.length > 0) {
      slide.addNotes(normalizeThaiDigits(extraNotes.join('\n\n')));
    }
  }

  onProgress?.(92, 'กำลังบีบอัดและสร้างไฟล์ PowerPoint (.pptx)...');
  const out = await pptx.write({ outputType: 'blob' });
  onProgress?.(100, 'สร้างไฟล์ .pptx เสร็จสมบูรณ์');
  return out as Blob;
}

export async function downloadSlidesPptx(
  data: Stage6SlidesData,
  courseCode: string,
  courseTitle: string,
  onProgress?: (percent: number, statusText: string) => void
): Promise<void> {
  const blob = await buildSlidesPptxBlob(data, courseCode, courseTitle, onProgress);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${courseCode || 'Course'}_Week${data.weekNumber}_Slides_16x9.pptx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildStage7Export(data: Stage7LessonPlanData, courseLabel: string): {
  html: string;
  markdown: string;
} {
  const rows = data.entries
    .map(
      (e) =>
        `<tr>
          <td>${escapeHtml(e.timeRange)}<br/>(${e.durationMinutes} นาที)</td>
          <td><strong>${escapeHtml(e.phase)}</strong><br/>${escapeHtml(e.topic)}</td>
          <td><strong>On-site:</strong> ${escapeHtml(e.onsiteActivity)}<br/><strong>Online:</strong> ${escapeHtml(e.onlineActivity)}</td>
          <td>${escapeHtml(e.mediaAndTools)}</td>
          <td>${escapeHtml(e.alignedSlo)}<br/><em>${escapeHtml(e.assessmentMethod)}</em></td>
        </tr>`
    )
    .join('');

  const bodyHtml = `
    <h2>จุดประสงค์การเรียนรู้ประจำสัปดาห์</h2>
    <ul>${data.learningObjectives.map((o) => `<li>${escapeHtml(o)}</li>`).join('')}</ul>
    <h2>ตารางแผนการบริหารจัดการเรียนรู้ (${data.totalDurationMinutes} นาที)</h2>
    <table><thead><tr><th>เวลา</th><th>ขั้นและหัวข้อ</th><th>กิจกรรม (On-site / Online)</th><th>สื่อและเครื่องมือ</th><th>SLO และการประเมิน</th></tr></thead><tbody>${rows}</tbody></table>
    <h2>สรุปการวัดและประเมินผล</h2>
    <p class="body-para">${escapeHtml(data.assessmentSummary)}</p>
    <h2>รายการเตรียมความพร้อมก่อนสอน</h2>
    <ul>${data.preparationChecklist.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>
  `;

  const md = [
    `# แผนการสอนประจำสัปดาห์ (${data.totalDurationMinutes} นาที) — ${data.weekLabel}: ${data.topicTitle}`,
    `**รายวิชา:** ${courseLabel}`,
    '',
    '## ตารางบริหารเวลา',
    '| เวลา | ขั้น/หัวข้อ | On-site | Online | สื่อ | SLO & การประเมิน |',
    '|---|---|---|---|---|---|',
    ...data.entries.map(
      (e) =>
        `| ${e.timeRange} (${e.durationMinutes} น.) | ${e.phase}: ${e.topic} | ${e.onsiteActivity} | ${e.onlineActivity} | ${e.mediaAndTools} | ${e.alignedSlo} · ${e.assessmentMethod} |`
    ),
    '',
    '## สรุปการประเมินผล',
    data.assessmentSummary,
  ].join('\n');

  return {
    html: buildThaiA4WordHtml({
      title: `แผนการสอนประจำสัปดาห์ — ${data.weekLabel}: ${data.topicTitle}`,
      subtitle: `ขั้นตอนที่ 7 · แผนบริหารเวลา ${data.totalDurationMinutes} นาที (On-site & Online)`,
      courseLabel,
      bodyHtml,
    }),
    markdown: normalizeThaiAcademicMarkdown(md),
  };
}

export function buildStage8Export(data: Stage8AssessmentData, courseLabel: string): {
  html: string;
  markdown: string;
} {
  const renderSet = (title: string, list: Stage8AssessmentData['preTest']) => `
    <h2>${escapeHtml(title)}</h2>
    ${list
      .map(
        (q) => `
      <div class="callout">
        <p style="margin:0 0 4pt 0;text-indent:0;"><strong>ข้อที่ ${q.questionNumber}</strong> [${q.difficulty ? `ระดับ${escapeHtml(q.difficulty)} · ` : ''}${q.type === 'mcq' ? 'ปรนัย' : 'อัตนัย'} · ${q.points} คะแนน · ${escapeHtml(q.sloCode)} · ${escapeHtml(q.bloomLevel)}]</p>
        <p style="margin:0 0 4pt 0;text-indent:0;">${escapeHtml(q.prompt)}</p>
        ${q.choices.length > 0 ? `<ul>${q.choices.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>` : ''}
        <p style="margin:4pt 0 2pt 0;text-indent:0;"><strong>เฉลย/แนวคำตอบ:</strong> ${escapeHtml(q.correctAnswer)}</p>
        <p style="margin:0;text-indent:0;"><strong>คำอธิบายเหตุผล:</strong> ${escapeHtml(q.explanation)}</p>
      </div>`
      )
      .join('')}
  `;

  const bodyHtml = `
    <p class="body-para">${escapeHtml(data.instructions)}</p>
    ${renderSet('ส่วนที่ 1: แบบทดสอบก่อนเรียน (Pre-test)', data.preTest)}
    ${renderSet('ส่วนที่ 2: แบบทดสอบหลังเรียน (Post-test)', data.postTest)}
    <h2>เกณฑ์การให้คะแนนและการแปลผล</h2>
    <p class="body-para">${escapeHtml(data.scoringGuide)}</p>
  `;

  const mdQuestion = (q: Stage8AssessmentData['preTest'][number]) =>
    `### ข้อที่ ${q.questionNumber} (${q.difficulty ? `ระดับ${q.difficulty} · ` : ''}${q.type === 'mcq' ? 'ปรนัย' : 'อัตนัย'} · ${q.points} คะแนน · ${q.sloCode} · ${q.bloomLevel})\n${q.prompt}\n${q.choices.map((c) => `- ${c}`).join('\n')}\n- **เฉลย:** ${q.correctAnswer}\n- **เหตุผล:** ${q.explanation}`;

  const md = [
    `# ชุดข้อสอบ Pre-test และ Post-test — ${data.weekLabel}: ${data.topicTitle}`,
    `**รายวิชา:** ${courseLabel}`,
    '',
    '## แบบทดสอบก่อนเรียน (Pre-test)',
    ...data.preTest.map(mdQuestion),
    '',
    '## แบบทดสอบหลังเรียน (Post-test)',
    ...data.postTest.map(mdQuestion),
  ].join('\n\n');

  return {
    html: buildThaiA4WordHtml({
      title: `ชุดข้อสอบ Pre-test และ Post-test — ${data.weekLabel}`,
      subtitle: `${data.topicTitle} · ข้อสอบคู่ขนานพร้อมเฉลยและรหัส SLO`,
      courseLabel,
      bodyHtml,
    }),
    markdown: normalizeThaiAcademicMarkdown(md),
  };
}

export function buildStage9Export(data: Stage9ActivityData, courseLabel: string): {
  html: string;
  markdown: string;
} {
  const fallback = createBus22667Stage9TemplateData(data.weekNumber || 2);
  const formative = data.formativeTask || fallback.formativeTask!;
  const summative = data.summativeTask || fallback.summativeTask!;
  const diagramNodes =
    formative.diagramNodes && formative.diagramNodes.length > 0
      ? formative.diagramNodes
      : fallback.formativeTask!.diagramNodes!;
  const compTable =
    summative.comparisonTable && summative.comparisonTable.rows.length > 0
      ? summative.comparisonTable
      : fallback.summativeTask!.comparisonTable!;

  const weekPad = String(data.weekNumber || 2).padStart(2, '0');
  const headerTitle = data.documentHeaderTitle || 'กิจกรรมการเรียนรู้';
  const weekSubtitle = data.documentWeekSubtitle || `สัปดาห์ ${weekPad}: ${data.topicTitle}`;
  const copyNote = data.documentCopyNote || 'สำเนาเฉพาะส่วนจากชุดเอกสารรายสัปดาห์';
  const sourceSection = data.documentSourceSection || 'เปิดเอกสารต้นฉบับ: Section 4';

  const diagramCellsHtml = diagramNodes
    .map(
      (node) => `
      <td style="width:${Math.floor(100 / Math.max(1, diagramNodes.length))}%;background:#f8fafc;border:1.5pt solid #3b82f6;padding:8pt;vertical-align:top;">
        <div style="font-weight:bold;color:#1d4ed8;font-size:13pt;">ขั้นตอนที่ ${escapeHtml(node.stepNumber)}: ${escapeHtml(node.title)}</div>
        <div style="font-weight:bold;color:#334155;font-size:12pt;margin-top:2pt;">${escapeHtml(node.subtitle)}</div>
        <div style="color:#0f172a;font-size:12pt;margin-top:4pt;">${escapeHtml(node.detail)}</div>
      </td>`
    )
    .join('');

  const compHeaderHtml = compTable.headers
    .map((h) => `<th style="background:#0f172a;color:#ffffff;font-weight:bold;">${escapeHtml(h)}</th>`)
    .join('');

  const compRowsHtml = compTable.rows
    .map(
      (row) =>
        `<tr>${row
          .map(
            (cell, cIdx) =>
              `<td style="${cIdx === 0 ? 'font-weight:bold;background:#f8fafc;' : ''}">${escapeHtml(cell)}</td>`
          )
          .join('')}</tr>`
    )
    .join('');

  const bodyHtml = `
    <p style="margin:0 0 2pt 0;text-indent:0;">${escapeHtml(copyNote)}</p>
    <p style="margin:0 0 14pt 0;text-indent:0;color:#1d4ed8;text-decoration:underline;">${escapeHtml(sourceSection)}</p>

    <h2>Formative | ${escapeHtml(formative.title)}</h2>
    <p style="margin:0 0 4pt 0;text-indent:0;">
      น้ำหนักกิจกรรมทดลอง: <strong>${escapeHtml(formative.trialWeight)}</strong> |
      Bloom: <strong>${escapeHtml(formative.bloomLevel)}</strong> |
      ระดับ: <strong>${escapeHtml(formative.difficultyLevel)}</strong> |
      รูปแบบ: <strong>${escapeHtml(formative.formatType)}</strong> |
      <strong>${escapeHtml(formative.sloCode)}</strong>
    </p>
    <p style="margin:0 0 4pt 0;text-indent:0;"><strong>ชิ้นงาน:</strong> ${escapeHtml(formative.deliverableText)}</p>
    <p style="margin:0 0 6pt 0;text-indent:0;"><strong>เกณฑ์:</strong> ${escapeHtml(formative.criterionTitle || 'ความถูกต้องของประเด็นและหลักฐาน')}</p>
    <p style="margin:0 0 2pt 0;text-indent:0;"><strong>4</strong> ${escapeHtml(formative.scale4)}</p>
    <p style="margin:0 0 2pt 0;text-indent:0;"><strong>3</strong> ${escapeHtml(formative.scale3)}</p>
    <p style="margin:0 0 2pt 0;text-indent:0;"><strong>2</strong> ${escapeHtml(formative.scale2)}</p>
    <p style="margin:0 0 10pt 0;text-indent:0;"><strong>1</strong> ${escapeHtml(formative.scale1)}</p>

    <h3>แผนผังสั้น (Visual Diagram — ${escapeHtml(formative.sloCode)})</h3>
    <table>
      <tbody>
        <tr>${diagramCellsHtml}</tr>
      </tbody>
    </table>

    <h3>ตารางเกณฑ์การประเมิน Formative (${escapeHtml(formative.sloCode)})</h3>
    <table>
      <thead>
        <tr><th style="width:18%;">ระดับคะแนน</th><th>คำอธิบายเกณฑ์การประเมิน (${escapeHtml(formative.criterionTitle || 'ความถูกต้องของประเด็นและหลักฐาน')})</th></tr>
      </thead>
      <tbody>
        <tr><td style="text-align:center;font-weight:bold;">4</td><td>${escapeHtml(formative.scale4)}</td></tr>
        <tr><td style="text-align:center;font-weight:bold;">3</td><td>${escapeHtml(formative.scale3)}</td></tr>
        <tr><td style="text-align:center;font-weight:bold;">2</td><td>${escapeHtml(formative.scale2)}</td></tr>
        <tr><td style="text-align:center;font-weight:bold;">1</td><td>${escapeHtml(formative.scale1)}</td></tr>
      </tbody>
    </table>

    <h2>Summative | ${escapeHtml(summative.title)}</h2>
    <p style="margin:0 0 4pt 0;text-indent:0;">
      น้ำหนักกิจกรรมทดลอง: <strong>${escapeHtml(summative.trialWeight)}</strong> |
      Bloom: <strong>${escapeHtml(summative.bloomLevel)}</strong> |
      ระดับ: <strong>${escapeHtml(summative.difficultyLevel)}</strong> |
      รูปแบบ: <strong>${escapeHtml(summative.formatType)}</strong> |
      <strong>${escapeHtml(summative.sloCode)}</strong>
    </p>
    <p style="margin:0 0 4pt 0;text-indent:0;"><strong>ชิ้นงาน:</strong> ${escapeHtml(summative.deliverableText)}</p>
    ${summative.weightDisclaimer ? `<p style="margin:0 0 6pt 0;text-indent:0;">${escapeHtml(summative.weightDisclaimer)}</p>` : ''}
    <p style="margin:0 0 2pt 0;text-indent:0;"><strong>4</strong> ${escapeHtml(summative.scale4)}</p>
    <p style="margin:0 0 2pt 0;text-indent:0;"><strong>3</strong> ${escapeHtml(summative.scale3)}</p>
    <p style="margin:0 0 2pt 0;text-indent:0;"><strong>2</strong> ${escapeHtml(summative.scale2)}</p>
    <p style="margin:0 0 10pt 0;text-indent:0;"><strong>1</strong> ${escapeHtml(summative.scale1)}</p>

    <h3>${escapeHtml(compTable.caption || 'ตารางเปรียบเทียบทางเลือก (Summative Deliverable)')}</h3>
    <table>
      <thead><tr>${compHeaderHtml}</tr></thead>
      <tbody>${compRowsHtml}</tbody>
    </table>
    ${compTable.summaryRecommendation ? `<p style="margin:6pt 0 10pt 0;text-indent:0;"><strong>สรุปข้อเสนอแนะ:</strong> ${escapeHtml(compTable.summaryRecommendation)}</p>` : ''}

    <h3>ตารางเกณฑ์การประเมิน Summative (${escapeHtml(summative.sloCode)})</h3>
    <table>
      <thead>
        <tr><th style="width:18%;">ระดับคะแนน</th><th>คำอธิบายเกณฑ์การประเมิน</th></tr>
      </thead>
      <tbody>
        <tr><td style="text-align:center;font-weight:bold;">4</td><td>${escapeHtml(summative.scale4)}</td></tr>
        <tr><td style="text-align:center;font-weight:bold;">3</td><td>${escapeHtml(summative.scale3)}</td></tr>
        <tr><td style="text-align:center;font-weight:bold;">2</td><td>${escapeHtml(summative.scale2)}</td></tr>
        <tr><td style="text-align:center;font-weight:bold;">1</td><td>${escapeHtml(summative.scale1)}</td></tr>
      </tbody>
    </table>
  `;

  const md = [
    `# ${headerTitle}`,
    `## ${weekSubtitle}`,
    copyNote,
    sourceSection,
    '',
    `## Formative | ${formative.title}`,
    `น้ำหนักกิจกรรมทดลอง: ${formative.trialWeight} | Bloom: ${formative.bloomLevel} | ระดับ: ${formative.difficultyLevel} | รูปแบบ: ${formative.formatType} | ${formative.sloCode}`,
    `ชิ้นงาน: ${formative.deliverableText}`,
    `เกณฑ์: ${formative.criterionTitle || 'ความถูกต้องของประเด็นและหลักฐาน'}`,
    `4 ${formative.scale4}`,
    `3 ${formative.scale3}`,
    `2 ${formative.scale2}`,
    `1 ${formative.scale1}`,
    '',
    '### แผนผังสั้น (Formative Visual Diagram)',
    ...diagramNodes.map((n) => `- **[${n.stepNumber}] ${n.title} (${n.subtitle}):** ${n.detail}`),
    '',
    `## Summative | ${summative.title}`,
    `น้ำหนักกิจกรรมทดลอง: ${summative.trialWeight} | Bloom: ${summative.bloomLevel} | ระดับ: ${summative.difficultyLevel} | รูปแบบ: ${summative.formatType} | ${summative.sloCode}`,
    `ชิ้นงาน: ${summative.deliverableText}`,
    summative.weightDisclaimer || '',
    `4 ${summative.scale4}`,
    `3 ${summative.scale3}`,
    `2 ${summative.scale2}`,
    `1 ${summative.scale1}`,
    '',
    `### ${compTable.caption}`,
    `| ${compTable.headers.join(' | ')} |`,
    `| ${compTable.headers.map(() => '---').join(' | ')} |`,
    ...compTable.rows.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');

  return {
    html: buildThaiA4WordHtml({
      title: headerTitle,
      subtitle: weekSubtitle,
      courseLabel,
      bodyHtml,
    }),
    markdown: normalizeThaiAcademicMarkdown(md),
  };
}

export function buildStage10Export(data: Stage10VideoPackageData, courseLabel: string): {
  html: string;
  markdown: string;
} {
  const weekPad = String(data.weekNumber || 1).padStart(2, '0');
  const labelToken = (courseLabel || '').trim().split(/\s+/)[0] || '';
  const courseCode =
    (labelToken && labelToken !== 'COURSE' ? labelToken : '') ||
    data.courseCode?.trim() ||
    labelToken ||
    'COURSE';
  const safeCourse = courseCode.replace(/[^a-zA-Z0-9ก-๙_-]/g, '_');
  const standardBaseName = `${safeCourse}_week${weekPad}`;

  const clipsHtml = data.clips
    .map((clip, cIdx) => {
      const clipCode = clip.clipCode || `C${25 + cIdx}`;
      const setCode = clip.setCode || `B${25 + cIdx}`;
      const totalScenes = clip.storyboard.length;
      const sceneRange = `Scene 01–${String(Math.max(1, totalScenes)).padStart(2, '0')}`;

      const rowsHtml = clip.storyboard
        .map((sc, sIdx) => {
          const scNum = sc.sceneNumber || sIdx + 1;
          const scPad = String(scNum).padStart(2, '0');
          const sceneCode = sc.sceneCode || `W${weekPad}-${clipCode}-S${scPad}`;
          const onScreenHtml = (sc.onScreenText || '')
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
            .map((l) => `<div>${escapeHtml(l)}</div>`)
            .join('');

          return `
            <tr>
              <td style="width:18%;vertical-align:top;">
                <div><strong>ภาพ ${scNum} / Scene ${scPad}</strong></div>
                <div style="color:#475569;font-size:13pt;">${escapeHtml(sceneCode)}</div>
                ${
                  sc.slideCaptureDataUrl
                    ? `<div style="margin-top:4pt;">
                        <img src="${sc.slideCaptureDataUrl}" width="210" height="118" style="width:210px;height:118px;border:1pt solid #94a3b8;display:block;" alt="Slide ${scPad}" />
                      </div>`
                    : `<div style="margin-top:4pt;padding:4pt;border:1pt solid #cbd5e1;background:#f8fafc;font-size:12pt;">
                        <div style="background:#1e3a5f;color:#ffffff;padding:2pt 4pt;font-weight:bold;">
                          [${scPad}] ${escapeHtml((sc.sceneTitle || `Scene ${scPad}`).slice(0, 32))}
                        </div>
                        <div style="padding:3pt 2pt;color:#334155;">
                          ${escapeHtml(courseCode)} / W${weekPad} ${escapeHtml(clipCode)} / ภาพร่างประกอบการผลิต
                        </div>
                      </div>`
                }
              </td>
              <td style="width:15%;vertical-align:top;">
                <div><strong>เรื่อง</strong></div>
                <div style="margin-bottom:4pt;">${escapeHtml(sc.sceneTitle || `สไลด์ที่ ${scNum}`)}</div>
                <div><strong>สาระหลัก</strong></div>
                <div style="margin-bottom:4pt;">${escapeHtml(sc.coreEssence || sc.sceneTitle || '')}</div>
                <div><strong>${escapeHtml(sc.sloCode || clip.alignedSlo || `SLO ${weekPad}.3`)}</strong></div>
              </td>
              <td style="width:13%;vertical-align:top;">
                <div><strong>${escapeHtml(sc.mediaTypeLabel || 'ภาพเปรียบเทียบ')}</strong></div>
                <div>${escapeHtml(sc.setCodeAndTotalTime || `ชุด ${setCode} รวม ${clip.plannedTimeDisplay || '04:31'}`)}</div>
                <div>${escapeHtml(sc.sceneRangeLabel || sceneRange)}</div>
                <div style="font-size:16pt;font-weight:bold;color:#1e3a5f;margin-top:3pt;">${escapeHtml(sc.timecode)}</div>
                <div style="color:#475569;">ช่วงเวลาแผน</div>
                <div style="margin-top:3pt;">Pause ${(sc.pauseSeconds ?? 1.0).toFixed(1)} วินาที</div>
                ${sc.titleBumperNote ? `<div>${escapeHtml(sc.titleBumperNote)}</div>` : ''}
              </td>
              <td style="width:35%;vertical-align:top;">
                <div><strong>เสียงบรรยาย</strong></div>
                <div style="margin-bottom:6pt;">${escapeHtml(sc.narrationExcerpt)}</div>
                <div><strong>ข้อความบนภาพ</strong></div>
                <div style="margin-bottom:6pt;">${onScreenHtml}</div>
                <div><strong>สื่อและโน้ตทีมผลิต</strong></div>
                <div>${escapeHtml(sc.visualDescription)}</div>
              </td>
              <td style="width:20%;vertical-align:top;">
                <div><strong>จุดตรวจ</strong></div>
                <div>${escapeHtml(sc.checkpointNote || '')}</div>
                ${sc.checkpointBadge ? `<div style="margin-bottom:4pt;"><strong>${escapeHtml(sc.checkpointBadge)}</strong></div>` : ''}
                <div><strong>กำกับเสียง</strong></div>
                <div style="margin-bottom:4pt;">${escapeHtml(sc.voiceDirection || '')}</div>
                <div><strong>จุดหยุด</strong></div>
                <div style="margin-bottom:4pt;">${escapeHtml(sc.pauseCueNote || '')}</div>
                <div style="color:#475569;">ผู้ตรวจ / ข้อสังเกตเพิ่มเติม</div>
                <div>${escapeHtml(sc.reviewerNote || '........................................')}</div>
              </td>
            </tr>
          `;
        })
        .join('\n');

      return `
        <div style="border-bottom:1.5pt solid #1e3a5f;padding-bottom:3pt;margin:14pt 0 8pt 0;color:#475569;font-size:14pt;">
          <strong>${escapeHtml(standardBaseName)}</strong> &nbsp;&nbsp; คลิป ${escapeHtml(clipCode)} &nbsp;&nbsp; Storyboard Version B
        </div>
        <h2 style="color:#1e3a5f;border:none;margin:4pt 0 2pt 0;padding:0;">สัปดาห์ ${weekPad} &nbsp; คลิป ${escapeHtml(clipCode)}</h2>
        <h3 style="color:#1e3a5f;margin:0 0 6pt 0;">${escapeHtml(clip.title)}</h3>
        <p style="margin:0 0 3pt 0;text-indent:0;">
          <strong>${escapeHtml(clip.alignedSlo)}</strong> &nbsp; ${escapeHtml(clip.alignedSloDescription || '')}
        </p>
        <p style="margin:0 0 3pt 0;text-indent:0;">
          ${escapeHtml(clip.learningEvidence || 'หลักฐานการเรียนรู้: ตารางถ่วงน้ำหนักก่อนและหลังเปลี่ยนเงื่อนไข ระบุเหตุผลและผู้รับความเสี่ยง')}
        </p>
        <p style="margin:0 0 3pt 0;text-indent:0;">
          <strong>เวลาแผน ${escapeHtml(clip.plannedTimeDisplay || '04:31')} นาที</strong> &nbsp;
          คำนวณจาก ${clip.wordCount || 511} คำที่ ${clip.wordsPerMinute || 120} คำต่อนาที + Pause ${clip.totalPauseSeconds ?? 5.5} วินาที + ไตเติล ${clip.titleBumperSeconds ?? 10} วินาที (ต้น 5 / ท้าย 5) เวลารวมของชุด ${escapeHtml(setCode)} นับครั้งเดียว ยังไม่ใช่เวลาจากวิดีโอจริง
        </p>
        <p style="margin:0 0 8pt 0;text-indent:0;">
          <strong>อ้างอิง</strong> &nbsp; ${escapeHtml(clip.sourceReference || `บทพูดต้นฉบับ ${clipCode} / ต้นทาง: เนื้อหาการเรียนรู้สัปดาห์ ${weekPad} (กรณีสมมติ)`)}
        </p>
        <table>
          <thead>
            <tr>
              <th style="background:#1e3a5f;color:#ffffff;">ลำดับภาพและรหัสฉาก</th>
              <th style="background:#1e3a5f;color:#ffffff;">เรื่อง สาระหลัก และ LO</th>
              <th style="background:#1e3a5f;color:#ffffff;">Version B ประเภทสื่อและเวลา</th>
              <th style="background:#1e3a5f;color:#ffffff;">Version B เนื้อหา</th>
              <th style="background:#1e3a5f;color:#ffffff;">ข้อสังเกต/ข้อเสนอแนะ</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      `;
    })
    .join('\n');

  const bodyHtml = `
    ${clipsHtml}
    ${data.postProductionNotes ? `<h2>หมายเหตุการผลิตและส่งต่อ HeyGen</h2><p class="body-para">${escapeHtml(data.postProductionNotes)}</p>` : ''}
  `;

  const md = [
    `# ${standardBaseName} Storyboard Version B — ${data.topicTitle}`,
    ...data.clips.map((c, cIdx) => {
      const clipCode = c.clipCode || `C${25 + cIdx}`;
      const setCode = c.setCode || `B${25 + cIdx}`;
      return [
        `\n## สัปดาห์ ${weekPad} คลิป ${clipCode}: ${c.title}`,
        `**${c.alignedSlo}** ${c.alignedSloDescription || ''}`,
        `${c.learningEvidence || ''}`,
        `**เวลาแผน ${c.plannedTimeDisplay || '04:31'} นาที** คำนวณจาก ${c.wordCount || 511} คำที่ 120 คำต่อนาที + Pause ${c.totalPauseSeconds ?? 5.5} วินาที + ไตเติล 10 วินาที (ชุด ${setCode})`,
        `**อ้างอิง** ${c.sourceReference || ''}`,
        '',
        `| ลำดับภาพและรหัสฉาก | เรื่อง สาระหลัก และ LO | Version B ประเภทสื่อและเวลา | Version B เนื้อหา | ข้อสังเกต/ข้อเสนอแนะ |`,
        `|---|---|---|---|---|`,
        ...c.storyboard.map((sc) => {
          const scPad = String(sc.sceneNumber).padStart(2, '0');
          return `| ภาพ ${sc.sceneNumber} / Scene ${scPad} (${sc.sceneCode || ''}) | **เรื่อง:** ${sc.sceneTitle || ''} <br/> **สาระหลัก:** ${sc.coreEssence || ''} <br/> **${sc.sloCode || c.alignedSlo}** | **${sc.mediaTypeLabel || ''}** <br/> ${sc.timecode} (Pause ${sc.pauseSeconds ?? 1}s) | **เสียงบรรยาย:** ${sc.narrationExcerpt} <br/> **ข้อความบนภาพ:** ${(sc.onScreenText || '').replace(/\n/g, ' / ')} <br/> **สื่อ:** ${sc.visualDescription} | **จุดตรวจ:** ${sc.checkpointNote || ''} ${sc.checkpointBadge || ''} <br/> **กำกับเสียง:** ${sc.voiceDirection || ''} <br/> **จุดหยุด:** ${sc.pauseCueNote || ''} |`;
        }),
      ].join('\n');
    }),
  ].join('\n');

  return {
    html: buildThaiA4WordHtml({
      title: `${standardBaseName}_Storyboard`,
      subtitle: `${data.topicTitle} (ครบทุกสไลด์ พร้อมบทพูดส่ง HeyGen)`,
      courseLabel,
      bodyHtml,
    }),
    markdown: normalizeThaiAcademicMarkdown(md),
  };
}

export function buildHeyGenExpandedExport(params: {
  clip: VideoClip;
  courseCode: string;
  weekNumber: number;
}): {
  html: string;
  plainText: string;
  scriptOnlyText: string;
} {
  const { clip, courseCode, weekNumber } = params;
  const weekPad = String(weekNumber || 1).padStart(2, '0');
  const safeCourse = (courseCode || 'COURSE').trim().replace(/[^a-zA-Z0-9ก-๙_-]/g, '_');
  const standardBaseName = `${safeCourse}_week${weekPad}`;
  const clipNumDisplay =
    clip.teachingClipNumber || (clip.clipCode || 'C23').replace(/\D+/g, '') || '23';
  const estRange =
    clip.estimatedTimeRangeDisplay ||
    `3:41–${(clip.plannedTimeDisplay || '04:27').replace(/^0/, '')}`;
  const wordCount = clip.wordCount || 502;
  const totalPause = clip.totalPauseSeconds ?? 5.5;
  const titleBumper = clip.titleBumperSeconds ?? 10;
  const sloLine = `${clip.alignedSlo || `SLO ${weekPad}.3`} — ${
    clip.alignedSloDescription ||
    'แยกค่าเริ่มต้น ค่าใช้จ่ายประจำ ความพร้อมด้านบัญชี และภาระงานกำกับดูแล'
  }`;
  const evidenceLine =
    clip.learningEvidence ||
    'หลักฐานการเรียนรู้: ตารางต้นทุนสองทางเลือกในหกเดือน แยกสมมติฐานจากตัวเลขที่ยืนยันได้';
  const timingLine = `ประมาณ ${estRange} นาที | บทพูด ${wordCount} คำ | Pause ${totalPause} วินาที | ช่วงบนเผื่อไตเติล ${titleBumper} วินาที ยังไม่ใช่เวลาจากไฟล์จริง`;
  const sourceOrigin =
    clip.sourceOriginLabel || `ต้นทาง: เนื้อหาการเรียนรู้สัปดาห์ ${weekPad} (กรณีสมมติ)`;
  const externalRef =
    clip.externalReferenceLabel ||
    'กรมพัฒนาธุรกิจการค้า: หน้าที่ด้านบัญชีและเอกสารของกิจการ';
  const importInstruction =
    clip.heygenImportInstruction ||
    'นำเข้าเฉพาะบทพูดใต้ Script ใช้ Panda Voice Director และปุ่ม Pause แยกกัน เพดานคลิป 5:00 นาที';
  const verifyInstruction = clip.heygenVerifyInstruction || 'ต้องตรวจจากไฟล์จริงก่อนใช้';

  const scenesHtml = clip.storyboard
    .map((sc, idx) => {
      const scNum = sc.sceneNumber || idx + 1;
      const scTitle = sc.sceneTitle || `สไลด์ที่ ${scNum}`;
      const badge = sc.checkpointBadge || `[ฉากที่ ${scNum}]`;
      const voiceDir =
        sc.voiceDirection ||
        'Speak clearly at a natural 120 WPM conversational pace.';
      const pauseNote =
        sc.pauseCueNote || `เว้น ${(sc.pauseSeconds ?? 1.0).toFixed(1)} วินาที หลังจบประเด็นหลัก`;
      const scriptParagraphs = (sc.narrationExcerpt || '')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map(
          (line) =>
            `<p style="margin:0 0 3pt 0;text-indent:0;text-align:left;line-height:1.35;">${escapeHtml(line)}</p>`
        )
        .join('\n');

      return `
        <div style="margin-top:16pt;margin-bottom:12pt;page-break-inside:avoid;">
          <h2 style="font-size:18pt;font-weight:bold;color:#0f172a;border:none;margin:0 0 6pt 0;padding:0;">
            ฉาก ${scNum} | ${escapeHtml(scTitle)}
          </h2>
          <p style="margin:0 0 3pt 0;text-indent:0;">แท็กกำกับ: ${escapeHtml(badge)}</p>
          <p style="margin:0 0 3pt 0;text-indent:0;">Voice Director: ${escapeHtml(voiceDir)}</p>
          <p style="margin:0 0 10pt 0;text-indent:0;">Pause: ${escapeHtml(pauseNote)}</p>
          <h3 style="font-size:16pt;font-weight:bold;color:#0f172a;margin:8pt 0 4pt 0;">
            Script | บทพูด
          </h3>
          ${scriptParagraphs}
        </div>
      `;
    })
    .join('\n');

  const bodyHtml = `
    <p style="font-size:16pt;color:#64748b;margin:0 0 10pt 0;text-indent:0;">
      ${escapeHtml(standardBaseName)} | สัปดาห์ ${weekPad} | คลิปสอน ${escapeHtml(clipNumDisplay)}
    </p>
    <p style="margin:0 0 3pt 0;text-indent:0;">${escapeHtml(sloLine)}</p>
    <p style="margin:0 0 3pt 0;text-indent:0;">${escapeHtml(evidenceLine)}</p>
    <p style="margin:0 0 3pt 0;text-indent:0;">${escapeHtml(timingLine)}</p>
    <p style="margin:0 0 3pt 0;text-indent:0;color:#1d4ed8;text-decoration:underline;">${escapeHtml(sourceOrigin)}</p>
    <p style="margin:0 0 4pt 0;text-indent:0;color:#1d4ed8;text-decoration:underline;">${escapeHtml(externalRef)}</p>
    <p style="margin:0 0 2pt 0;text-indent:0;font-weight:bold;">${escapeHtml(importInstruction)}</p>
    <p style="margin:0 0 14pt 0;text-indent:0;">${escapeHtml(verifyInstruction)}</p>
    ${scenesHtml}
  `;

  const plainText = [
    `${standardBaseName} — ${clip.title}`,
    `${standardBaseName} | สัปดาห์ ${weekPad} | คลิปสอน ${clipNumDisplay}`,
    '',
    sloLine,
    evidenceLine,
    timingLine,
    sourceOrigin,
    externalRef,
    importInstruction,
    verifyInstruction,
    '',
    ...clip.storyboard.flatMap((sc, idx) => {
      const scNum = sc.sceneNumber || idx + 1;
      const scTitle = sc.sceneTitle || `สไลด์ที่ ${scNum}`;
      const badge = sc.checkpointBadge || `[ฉากที่ ${scNum}]`;
      const voiceDir =
        sc.voiceDirection ||
        'Speak clearly at a natural 120 WPM conversational pace.';
      const pauseNote =
        sc.pauseCueNote || `เว้น ${(sc.pauseSeconds ?? 1.0).toFixed(1)} วินาที หลังจบประเด็นหลัก`;
      return [
        `ฉาก ${scNum} | ${scTitle}`,
        '',
        `แท็กกำกับ: ${badge}`,
        `Voice Director: ${voiceDir}`,
        `Pause: ${pauseNote}`,
        '',
        `Script | บทพูด`,
        '',
        (sc.narrationExcerpt || '').trim(),
        '',
      ];
    }),
  ].join('\n');

  const scriptOnlyText = clip.storyboard
    .map((sc, idx) => {
      const scNum = sc.sceneNumber || idx + 1;
      return `=== ฉาก ${scNum} | ${sc.sceneTitle || `สไลด์ที่ ${scNum}`} ===\n${(sc.narrationExcerpt || '').trim()}`;
    })
    .join('\n\n');

  return {
    html: buildThaiA4WordHtml({
      title: `${standardBaseName} — ${clip.title}`,
      bodyHtml,
    }),
    plainText,
    scriptOnlyText,
  };
}

export function buildHeyGenCsvContent(clip: VideoClip): string {
  const escapeCsv = (val: string | number | undefined) => {
    const str = String(val ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };
  const headers = [
    'ฉากที่ (Scene)',
    'สไลด์แผ่นที่ (Slide)',
    'รหัสฉาก (Scene_Code)',
    'ชื่อฉาก (Scene_Title)',
    'แท็กกำกับ (Tag)',
    'Panda_Voice_Director',
    'Pause_Note',
    'Pause_Seconds',
    'Script_บทพูดส่ง_HeyGen',
    'ข้อความบนสไลด์ (On_Screen_Text)',
  ];
  const rows = clip.storyboard.map((sc) =>
    [
      `ฉาก ${sc.sceneNumber}`,
      sc.slideNumber || sc.sceneNumber,
      sc.sceneCode || '',
      sc.sceneTitle || '',
      sc.checkpointBadge || '',
      sc.voiceDirection || '',
      sc.pauseCueNote || '',
      sc.pauseSeconds ?? 1.0,
      sc.narrationExcerpt || '',
      (sc.onScreenText || '').replace(/\n/g, ' | '),
    ]
      .map(escapeCsv)
      .join(',')
  );
  return '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
}

export function downloadStageMarkdown(markdown: string, filename: string) {
  downloadTextFile(markdown, filename.endsWith('.md') ? filename : `${filename}.md`, 'text/markdown;charset=utf-8');
}
