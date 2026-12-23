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
import { buildStage6DemoPptxBlob } from './stage6PptxExport';
import { normalizeThaiAcademicMarkdown, normalizeThaiDigits } from './thaiTypography';
import { sanitizeStage5LearnerMarkdown, stripCloTagsFromHeading } from './stage5DocumentAudit';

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
  const bodySize = isKanitStage5 ? '14pt' : '16pt';
  const mainHeadingSize = isKanitStage5 ? '18pt' : '20pt';
  const h2Size = isKanitStage5 ? '16pt' : '18pt';
  const subHeadingSize = isKanitStage5 ? '15pt' : '18pt';
  const metaSize = isKanitStage5 ? '13pt' : '15pt';
  const tableSize = isKanitStage5 ? '13pt' : '15pt';
  const lineHeight = isKanitStage5 ? '1.5' : '1.15';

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
          const cloStackedHtml = escapeHtml(session.cloCodes).replace(/,\s*/g, ',<br/>');
          if (sIdx === 0) {
            return `
              <tr>
                <td rowspan="${rowSpan}" style="text-align: center; vertical-align: middle; font-weight: normal; white-space: nowrap;">${session.weekNumber}</td>
                <td rowspan="${rowSpan}" style="vertical-align: middle;">${escapeHtml(session.contentGroup)}</td>
                <td rowspan="${rowSpan}" style="vertical-align: middle;">${escapeHtml(session.commonCampusTopics)}</td>
                <td rowspan="${rowSpan}" style="text-align: center; vertical-align: middle;">${cloStackedHtml}</td>
                <td rowspan="${rowSpan}" style="vertical-align: middle;">${loCellHtml}</td>
                <td style="vertical-align: middle;">${escapeHtml(sloFullText)}</td>
                <td style="text-align: center; vertical-align: middle; white-space: nowrap;">${escapeHtml(shortKsec)}</td>
              </tr>
            `;
          }
          return `
            <tr>
              <td style="vertical-align: middle;">${escapeHtml(sloFullText)}</td>
              <td style="text-align: center; vertical-align: middle; white-space: nowrap;">${escapeHtml(shortKsec)}</td>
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
      size: 21.0cm 29.7cm;
      mso-page-orientation: portrait;
      margin: 1.8cm 1.8cm 1.8cm 1.8cm;
    }
    div.WordSection1 { page: WordSection1; }
    @page WordSection2 {
      size: 29.7cm 21.0cm;
      mso-page-orientation: landscape;
      margin: 1.2cm 1.4cm 1.2cm 1.4cm;
    }
    div.WordSection2 { page: WordSection2; }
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
    .landscape-heading {
      font-size: 17pt;
      font-weight: bold;
      color: #366092;
      margin: 0 0 8pt 0;
    }
    .sub-caption {
      font-size: 14.5pt;
      color: #334155;
      margin: 0 0 10pt 0;
    }
    table.plan-table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
      mso-table-lspace: 0pt;
      mso-table-rspace: 0pt;
      margin: 6pt 0 8pt 0;
      font-family: "TH Sarabun New", "Sarabun", sans-serif;
      font-size: 13.5pt;
      line-height: 1.25;
      word-wrap: break-word;
      overflow-wrap: break-word;
    }
    table.plan-table thead {
      display: table-header-group;
    }
    table.plan-table tr {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    table.plan-table th {
      background-color: #1b365d;
      color: #ffffff;
      font-weight: bold;
      border: 1pt solid #1e293b;
      padding: 5pt 6pt;
      vertical-align: middle;
      text-align: left;
      word-wrap: break-word;
      overflow-wrap: break-word;
    }
    table.plan-table td {
      border: 1pt solid #334155;
      padding: 5pt 6pt;
      color: #0f172a;
      word-wrap: break-word;
      overflow-wrap: break-word;
    }
    .legend-line {
      font-size: 13.5pt;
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
  </div>

  <br clear="all" style="page-break-before: always; mso-break-type: section-break;" />

  <div class="WordSection2">
    <div class="landscape-heading">ตารางแผนการสอนรายครั้ง</div>
    <table class="plan-table" cellspacing="0" cellpadding="0">
      <colgroup>
        <col style="width: 5%;" />
        <col style="width: 15%;" />
        <col style="width: 23%;" />
        <col style="width: 7%;" />
        <col style="width: 19%;" />
        <col style="width: 25%;" />
        <col style="width: 6%;" />
      </colgroup>
      <thead>
        <tr>
          <th style="text-align: center; width: 5%;">ครั้งที่</th>
          <th style="width: 15%;">กลุ่มเนื้อหา<br/>(คำอธิบายรายวิชาหลัก)</th>
          <th style="width: 23%;">สิ่งที่ทั้ง 3 วิทยาเขตต้องสอนพร้อมกันในสัปดาห์นี้</th>
          <th style="text-align: center; width: 7%;">CLO</th>
          <th style="width: 19%;">LO</th>
          <th style="width: 25%;">SLO</th>
          <th style="text-align: center; width: 6%;">KSEC</th>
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
  const cleanTitle = stripCloTagsFromHeading(
    sanitizeStage5ExportText(data.title || `เอกสารประกอบการสอน ${data.weekLabel}`)
  );
  const cleanedSections = data.sections.map((sec) => ({
    title: stripCloTagsFromHeading(sanitizeStage5ExportText(sec.title)),
    markdown: sanitizeStage5LearnerMarkdown(sanitizeStage5ExportText(sec.markdown || ''), {
      groundingSources: sec.groundingSources,
      preserveFigureMarkers: false,
      stripPreChapterAdmin: true,
    }),
  }));

  const sectionsHtml = cleanedSections
    .map(
      (sec) => `
      <h2>${escapeHtml(sec.title)}</h2>
      ${markdownToSimpleHtml(sec.markdown)}
    `
    )
    .join('\n');

  const md = [
    `# ${cleanTitle}`,
    `**รายวิชา:** ${courseLabel} | **${data.weekLabel}**`,
    '',
    ...cleanedSections.map((s) => `## ${s.title}\n\n${s.markdown}`),
  ].join('\n\n');

  return {
    html: buildThaiA4WordHtml({
      title: cleanTitle,
      subtitle: `${data.weekLabel} · เอกสารประกอบการสอนฉบับเต็ม (A4 ฟอนต์ Kanit หัวข้อหลักตัวหนา 16–18 pt · หัวข้อย่อยตัวหนา 15 pt · ตัวอ่าน 14 pt)`,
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
  return buildStage6DemoPptxBlob(data, courseCode, courseTitle, onProgress);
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
  scriptHtml: string;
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

  const scriptOnlyScenesHtml = clip.storyboard
    .map((sc, idx) => {
      const scNum = sc.sceneNumber || idx + 1;
      const scTitle = sc.sceneTitle || `สไลด์ที่ ${scNum}`;
      const timeMeta = [
        sc.timecode ? `ช่วงเวลา ${sc.timecode}` : '',
        `Pause ${(sc.pauseSeconds ?? 1.0).toFixed(1)} วินาที`,
      ]
        .filter(Boolean)
        .join(' · ');
      const scriptParagraphs = (sc.narrationExcerpt || '')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map(
          (line) =>
            `<p style="margin:0 0 4pt 0;text-indent:0;text-align:left;line-height:1.4;">${escapeHtml(line)}</p>`
        )
        .join('\n');

      return `
        <div style="margin-top:12pt;margin-bottom:10pt;page-break-inside:avoid;">
          <h2 style="font-size:17pt;font-weight:bold;color:#1e3a5f;border-bottom:1pt solid #cbd5e1;margin:0 0 5pt 0;padding:0 0 2pt 0;">
            ฉาก ${scNum} | ${escapeHtml(scTitle)}
          </h2>
          ${timeMeta ? `<p style="margin:0 0 5pt 0;text-indent:0;color:#475569;font-size:14pt;">${escapeHtml(timeMeta)}</p>` : ''}
          ${scriptParagraphs}
        </div>
      `;
    })
    .join('\n');

  const scriptBodyHtml = `
    <p style="font-size:16pt;color:#64748b;margin:0 0 6pt 0;text-indent:0;">
      ${escapeHtml(standardBaseName)} | สัปดาห์ ${weekPad} | คลิปสอน ${escapeHtml(clipNumDisplay)} · เอกสารบทพูดบรรยาย (Voiceover Script)
    </p>
    <p style="margin:0 0 3pt 0;text-indent:0;">${escapeHtml(sloLine)}</p>
    <p style="margin:0 0 12pt 0;text-indent:0;">${escapeHtml(timingLine)}</p>
    ${scriptOnlyScenesHtml}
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
    scriptHtml: buildThaiA4WordHtml({
      title: `${standardBaseName} — บทพูดบรรยาย (${clip.clipCode || 'C23'}: ${clip.title})`,
      bodyHtml: scriptBodyHtml,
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
