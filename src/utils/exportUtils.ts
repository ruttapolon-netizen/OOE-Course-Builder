import PptxGenJS from 'pptxgenjs';
import {
  formatKsecSummaryLabel,
  getEffectiveCloLoSloKsecMatrix,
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
  type TextbookGeneratedData,
} from '../types/studio';
import { downloadTextFile } from './exportHelpers';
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
  const ksecRows = (data.ksecAnalysis || [])
    .map(
      (k) =>
        `<tr><td><strong>${escapeHtml(k.ksecCategory)}</strong></td><td>${k.cloItems.map(escapeHtml).join('<br/>') || '-'}</td><td>${k.loItems.map(escapeHtml).join('<br/>') || '-'}</td><td>${k.sloItems.map(escapeHtml).join('<br/>') || '-'}</td><td>${escapeHtml(k.relatedWeeks || '-')}</td></tr>`
    )
    .join('');

  const relationshipMatrix = getEffectiveCloLoSloKsecMatrix(data);
  const relationshipMatrixHtmlRows = relationshipMatrix
    .map(
      (r) =>
        `<tr><td><strong>${escapeHtml(r.clo)}</strong></td><td>${escapeHtml(r.lo)}</td><td>${escapeHtml(r.slo)}</td><td style="text-align:center;">${r.ksecK ? '✓' : '-'}</td><td style="text-align:center;">${r.ksecS ? '✓' : '-'}</td><td style="text-align:center;">${r.ksecE ? '✓' : '-'}</td><td style="text-align:center;">${r.ksecC ? '✓' : '-'}</td><td>${escapeHtml(formatKsecSummaryLabel(r))}</td><td>${escapeHtml(r.relatedWeek || '-')}${r.assessmentMethod ? `<br/><em>การประเมิน: ${escapeHtml(r.assessmentMethod)}</em>` : ''}</td></tr>`
    )
    .join('');

  const cloRows = data.clos
    .map(
      (c) =>
        `<tr><td>${escapeHtml(c.code)}</td><td>${escapeHtml(c.ksecDomain || '-')}</td><td>${escapeHtml(c.description)}</td><td>${escapeHtml(c.ploMapping)}</td><td>${escapeHtml(c.weightPercentage)}</td><td>${escapeHtml(c.assessmentWeeks)}</td></tr>`
    )
    .join('');

  const loRows = data.los
    .map(
      (l) =>
        `<tr><td>${escapeHtml(l.code)}</td><td>${escapeHtml(l.domain || l.ksecCategory || '-')}</td><td>${escapeHtml(l.description)}</td><td>${escapeHtml(l.relatedCloCodes)}</td></tr>`
    )
    .join('');

  const sloRows = data.slos
    .map(
      (s) =>
        `<tr><td>สัปดาห์ที่ ${s.weekNumber}</td><td>${escapeHtml(s.code)}</td><td>${escapeHtml(s.ksecCategory || '-')}</td><td>${escapeHtml(s.bloomLevel)} (${escapeHtml(s.measurableVerb)})</td><td>${s.isAiDraft ? '<em>[ร่างโดย AI]</em> ' : ''}${escapeHtml(s.description)}</td><td>${escapeHtml(s.relatedLoCodes)}</td></tr>`
    )
    .join('');

  const mapRows = data.mappings
    .map(
      (m) =>
        `<tr><td>${escapeHtml(m.weekLabel)}</td><td><strong>${escapeHtml(m.topic)}</strong></td><td>${(m.ksecDomains || []).map(escapeHtml).join('<br/>') || '-'}</td><td>${m.cloItems.map(escapeHtml).join('<br/>')}</td><td>${m.loItems.map(escapeHtml).join('<br/>')}</td><td>${m.sloItems.map(escapeHtml).join('<br/>')}</td><td>${m.assessmentMethods.map(escapeHtml).join('<br/>')}</td></tr>`
    )
    .join('');

  const gap = data.ksecGapAnalysis;
  const gapHtml = gap
    ? `
      <p class="body-para"><strong>ความครอบคลุมด้าน E – Ethics (ด้านจริยธรรม):</strong> ${escapeHtml(gap.ethicsCoverageStatus || '-')}</p>
      <p class="body-para"><strong>ความครอบคลุมด้าน C – Character (ด้านลักษณะบุคคล):</strong> ${escapeHtml(gap.characterCoverageStatus || '-')}</p>
      ${gap.missingDataNotice ? `<p class="body-para"><strong>หมายเหตุข้อมูลต้นฉบับ / ร่างโดย AI:</strong> ${escapeHtml(gap.missingDataNotice)}</p>` : ''}
      ${gap.recommendations?.length ? `<ul>${gap.recommendations.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}</ul>` : ''}
    `
    : '';

  const bodyHtml = `
    <h2>1. ข้อมูลสรุปรายวิชา</h2>
    <p class="body-para">${escapeHtml(data.courseSummary)}</p>
    <h2>2. ตารางความสัมพันธ์ CLO – LO – SLO – KSEC</h2>
    ${
      relationshipMatrixHtmlRows
        ? `<table><thead><tr><th>CLO (ผลลัพธ์การเรียนรู้รายวิชา)</th><th>LO (ผลลัพธ์การเรียนรู้ระดับหน่วย)</th><th>SLO (ผลลัพธ์การเรียนรู้เฉพาะ)</th><th>K</th><th>S</th><th>E</th><th>C</th><th>สรุปมิติ KSEC</th><th>สัปดาห์ที่สอน / การประเมินผล</th></tr></thead><tbody>${relationshipMatrixHtmlRows}</tbody></table>`
        : '<p class="body-para">-</p>'
    }
    <h2>3. ตารางวิเคราะห์ CLO, LO และ SLO ตามกรอบ KSEC (พ.ศ. 2565)</h2>
    ${ksecRows ? `<table><thead><tr><th>KSEC</th><th>CLO</th><th>LO</th><th>SLO</th><th>แผนการสอนรายสัปดาห์</th></tr></thead><tbody>${ksecRows}</tbody></table>` : ''}
    <h3>3.1 รายละเอียดตาราง CLO</h3>
    <table><thead><tr><th>รหัส</th><th>ด้าน KSEC</th><th>คำอธิบาย CLO</th><th>PLO</th><th>น้ำหนักคะแนน</th><th>สัปดาห์ประเมิน</th></tr></thead><tbody>${cloRows}</tbody></table>
    <h3>3.2 รายละเอียดตาราง LO</h3>
    <table><thead><tr><th>รหัส</th><th>ด้าน KSEC</th><th>คำอธิบาย LO</th><th>CLO ที่เชื่อมโยง</th></tr></thead><tbody>${loRows}</tbody></table>
    <h3>3.3 รายละเอียดตาราง SLO</h3>
    <table><thead><tr><th>สัปดาห์</th><th>รหัส SLO</th><th>ด้าน KSEC</th><th>ระดับ Bloom</th><th>คำอธิบาย SLO ที่วัดผลได้</th><th>LO ที่เชื่อมโยง</th></tr></thead><tbody>${sloRows}</tbody></table>
    <h2>4. ตาราง Mapping แผนการสอนรายสัปดาห์</h2>
    <table><thead><tr><th>สัปดาห์</th><th>หัวข้อ</th><th>KSEC</th><th>CLO</th><th>LO</th><th>SLO</th><th>วิธีการวัดและประเมินผล</th></tr></thead><tbody>${mapRows}</tbody></table>
    <h2>5. ข้อสังเกตและข้อเสนอแนะในการปรับปรุงหลักสูตร (Gap Analysis)</h2>
    ${gapHtml}
    ${data.summaryNote ? `<p class="body-para">${escapeHtml(data.summaryNote)}</p>` : ''}
  `;

  const mdLines = [
    `# ตารางความสัมพันธ์ CLO – LO – SLO – KSEC และ Mapping ประจำรายวิชา — ${courseLabel}`,
    '',
    '## 1. ข้อมูลสรุปรายวิชา',
    data.courseSummary,
    '',
    '## 2. ตารางความสัมพันธ์ CLO – LO – SLO – KSEC',
    ...(relationshipMatrix.length > 0
      ? [
          '| CLO | LO | SLO | K (ความรู้) | S (ทักษะ) | E (จริยธรรม) | C (ลักษณะบุคคล) | สรุปมิติ KSEC | สัปดาห์ที่สอน / การประเมินผล |',
          '|---|---|---|:---:|:---:|:---:|:---:|---|---|',
          ...relationshipMatrix.map(
            (r) =>
              `| ${r.clo.replace(/\n/g, ' ')} | ${r.lo.replace(/\n/g, ' ')} | ${r.slo.replace(/\n/g, ' ')} | ${r.ksecK ? '✓' : '-'} | ${r.ksecS ? '✓' : '-'} | ${r.ksecE ? '✓' : '-'} | ${r.ksecC ? '✓' : '-'} | ${formatKsecSummaryLabel(r)} | ${[r.relatedWeek, r.assessmentMethod].filter(Boolean).join(' · ') || '-'} |`
          ),
          '',
        ]
      : ['-']),
    '## 3. ตารางวิเคราะห์ CLO, LO และ SLO ตามกรอบ KSEC (พ.ศ. 2565)',
    ...(data.ksecAnalysis && data.ksecAnalysis.length > 0
      ? [
          '| KSEC | CLO | LO | SLO | แผนการสอนรายสัปดาห์ |',
          '|---|---|---|---|---|',
          ...data.ksecAnalysis.map(
            (k) =>
              `| ${k.ksecCategory} | ${k.cloItems.join('; ') || '-'} | ${k.loItems.join('; ') || '-'} | ${k.sloItems.join('; ') || '-'} | ${k.relatedWeeks || '-'} |`
          ),
          '',
        ]
      : []),
    '### 3.1 ตาราง CLO',
    '| รหัส | ด้าน KSEC | คำอธิบาย | PLO | น้ำหนัก | สัปดาห์ประเมิน |',
    '|---|---|---|---|---|---|',
    ...data.clos.map(
      (c) =>
        `| ${c.code} | ${c.ksecDomain || '-'} | ${c.description} | ${c.ploMapping} | ${c.weightPercentage} | ${c.assessmentWeeks} |`
    ),
    '',
    '### 3.2 ตาราง LO',
    '| รหัส | ด้าน KSEC | คำอธิบาย | CLO ที่เชื่อมโยง |',
    '|---|---|---|---|',
    ...data.los.map(
      (l) => `| ${l.code} | ${l.domain || l.ksecCategory || '-'} | ${l.description} | ${l.relatedCloCodes} |`
    ),
    '',
    '### 3.3 ตาราง SLO',
    '| สัปดาห์ | รหัส SLO | ด้าน KSEC | ระดับ Bloom | คำอธิบาย | LO |',
    '|---|---|---|---|---|---|',
    ...data.slos.map(
      (s) =>
        `| สัปดาห์ที่ ${s.weekNumber} | ${s.code} | ${s.ksecCategory || '-'} | ${s.bloomLevel} | ${s.isAiDraft ? '[ร่างโดย AI] ' : ''}${s.description} | ${s.relatedLoCodes} |`
    ),
    '',
    '## 4. ตาราง Mapping แผนการสอนรายสัปดาห์',
    '| สัปดาห์ | หัวข้อ | KSEC | CLO | LO | SLO | วิธีการวัดและประเมินผล |',
    '|---|---|---|---|---|---|---|',
    ...data.mappings.map(
      (m) =>
        `| ${m.weekLabel} | ${m.topic} | ${(m.ksecDomains || []).join(', ') || '-'} | ${m.cloItems.join('; ')} | ${m.loItems.join('; ')} | ${m.sloItems.join('; ')} | ${m.assessmentMethods.join('; ')} |`
    ),
    '',
    '## 5. ข้อสังเกตและข้อเสนอแนะในการปรับปรุงหลักสูตร (Gap Analysis)',
    ...(gap
      ? [
          `- **ความครอบคลุมด้าน E – Ethics (ด้านจริยธรรม):** ${gap.ethicsCoverageStatus || '-'}`,
          `- **ความครอบคลุมด้าน C – Character (ด้านลักษณะบุคคล):** ${gap.characterCoverageStatus || '-'}`,
          ...(gap.missingDataNotice ? [`- **หมายเหตุข้อมูลต้นฉบับ / ร่างโดย AI:** ${gap.missingDataNotice}`] : []),
          ...(gap.recommendations || []).map((r) => `- ${r}`),
        ]
      : []),
    ...(data.summaryNote ? ['', data.summaryNote] : []),
  ];

  return {
    html: buildThaiA4WordHtml({
      title: 'ตารางความสัมพันธ์ CLO – LO – SLO – KSEC และ Mapping ประจำรายวิชา',
      subtitle: 'เอกสารขั้นตอนที่ 3 · Outcome-Based Education & KSEC Alignment Matrix (พ.ศ. 2565)',
      courseLabel,
      bodyHtml,
    }),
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
    .map(
      (s) =>
        `<tr>
          <td><strong>สไลด์ที่ ${s.slideNumber}</strong><br/>${escapeHtml(s.sectionTag)}<br/>(${s.durationMinutes} นาที)</td>
          <td><strong>${escapeHtml(s.title)}</strong><br/><ul>${s.bulletPoints.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul></td>
          <td>${escapeHtml(s.visualCue)}<br/><em>SLO: ${escapeHtml(s.alignedSlo)}</em></td>
          <td>${escapeHtml(s.speakerNotes)}</td>
        </tr>`
    )
    .join('');

  const bodyHtml = `
    <p class="body-para">ชุดสไลด์ประกอบการสอนขนาด 16:9 สำหรับ ${escapeHtml(data.weekLabel)} เรื่อง ${escapeHtml(data.topicTitle)} จำนวน ${data.slides.length} แผ่น เวลาสอนรวม ${data.totalDurationMinutes} นาที</p>
    <table><thead><tr><th>สไลด์</th><th>หัวข้อและประเด็นบนสไลด์</th><th>Visual Cue / SLO</th><th>บทพูดบรรยาย (Speaker Notes)</th></tr></thead><tbody>${rows}</tbody></table>
  `;

  const md = [
    `# สไลด์ประกอบการสอน 16:9 — ${data.weekLabel}: ${data.topicTitle}`,
    `**รายวิชา:** ${courseLabel} | **จำนวนสไลด์:** ${data.slides.length} แผ่น | **เวลารวม:** ${data.totalDurationMinutes} นาที`,
    '',
    ...data.slides.map(
      (s) =>
        `## สไลด์ที่ ${s.slideNumber}: ${s.title} (${s.sectionTag} · ${s.durationMinutes} นาที · ${s.alignedSlo})\n${s.bulletPoints.map((b) => `- ${b}`).join('\n')}\n\n**Visual Cue:** ${s.visualCue}\n\n**Speaker Notes:** ${s.speakerNotes}`
    ),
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

  const PRIMARY = cleanHex(theme.primaryHex, '1E3A8A');
  const ACCENT = cleanHex(theme.accentHex, '0284C7');
  const BG = cleanHex(theme.bgHex, 'FFFFFF');
  const SURFACE = cleanHex(theme.surfaceHex, 'EFF6FF');
  const TEXT = cleanHex(theme.textHex, '0F172A');
  const MUTED = '64748B';
  const BORDER = 'CBD5E1';
  const FONT = theme.fontFamily || 'Kanit';
  const BODY_PT = data.designConfig?.bodyFontSizePt || STAGE6_BODY_FONT_SIZE_PT; // 16pt body reading text
  const DARK_NAVY = '0A2540';
  const SLATE_DARK = '5F6B7A';
  const SLATE_LIGHT = '7C8794';
  const AMBER = 'F59E0B';
  const CYAN = '06B6D4';

  onProgress?.(8, 'กำลังเตรียมรูปภาพ CC0 สำหรับฝังลงไฟล์ PowerPoint (.pptx)...');

  // Pre-fetch image data URLs in parallel batches of 6
  const imageDataMap = new Map<string, string>();
  const slidesWithImages = data.slides.filter((s) => Boolean(s.imageUrl));
  let loadedImages = 0;

  for (let i = 0; i < slidesWithImages.length; i += 6) {
    const batch = slidesWithImages.slice(i, i + 6);
    await Promise.all(
      batch.map(async (s) => {
        const dataUrl = await resolveSlideImageDataUrl(s.imageUrl);
        if (dataUrl) {
          imageDataMap.set(s.id, dataUrl);
        }
        loadedImages += 1;
        const pct = 10 + Math.round((loadedImages / Math.max(1, slidesWithImages.length)) * 55);
        onProgress?.(
          pct,
          `กำลังเตรียมและฝังรูปภาพประกอบ (${loadedImages}/${slidesWithImages.length} รูป)...`
        );
      })
    );
  }

  onProgress?.(72, 'กำลังประกอบโครงสร้างสไลด์ 16:9 (เนื้อหาอ่าน 16 pt), ตาราง และ Speaker Notes...');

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

    if (layout === 'title') {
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
      // BIG STAT / QUOTE FOCAL LAYOUT (headings unchanged, body = 16pt)
      slide.background = { color: BG };
      addStandardHeader(slide, s, phaseLabel);

      const isAcademic = templateId === 'academic-obe';
      // Big Stat Highlight Box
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
        // Right rounded explanation card (like PDF 1 p.5)
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 5.0,
          y: 1.15,
          w: 4.5,
          h: 3.85,
          fill: { color: 'FFFFFF' },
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
        // Supporting bullets below big stat (16pt)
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

        // Right Image or Visual Card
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

      addTemplateFooter(slide, s, false);
    } else if (layout === 'comparison-table') {
      // COMPARISON TABLE LAYOUT (headers unchanged, reading body text = 16pt)
      slide.background = { color: BG };
      addStandardHeader(slide, s, phaseLabel);

      const headers =
        s.tableHeaders && s.tableHeaders.length >= 2
          ? s.tableHeaders
          : ['ประเด็นเปรียบเทียบ', 'แนวทางที่ 1', 'แนวทางที่ 2'];
      const rawRows =
        s.tableRows && s.tableRows.length > 0
          ? s.tableRows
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
            text: normalizeThaiDigits(row[cIdx] || '—'),
            options: {
              color: TEXT,
              fill: { color: rIdx % 2 === 0 ? 'FFFFFF' : SURFACE },
              fontFace: FONT,
              fontSize: BODY_PT,
              bold: cIdx === 0,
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

      if (s.bulletPoints.length > 0) {
        slide.addText(
          normalizeThaiDigits(`สรุปสำคัญ: ${s.bulletPoints.slice(0, 2).join('  |  ')}`),
          {
            x: 0.5,
            y: 4.46,
            w: 9.0,
            h: 0.58,
            fontFace: FONT,
            fontSize: BODY_PT,
            color: PRIMARY,
            bold: true,
          }
        );
      }

      addTemplateFooter(slide, s, false);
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

    if (s.speakerNotes) {
      slide.addNotes(normalizeThaiDigits(s.speakerNotes));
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
  const rubricRows = data.rubric
    .map(
      (r) =>
        `<tr>
          <td><strong>${escapeHtml(r.criterion)}</strong><br/>${escapeHtml(r.sloCode)} (${r.weightPoints} คะแนน)</td>
          <td>${escapeHtml(r.excellent)}</td>
          <td>${escapeHtml(r.good)}</td>
          <td>${escapeHtml(r.fair)}</td>
          <td>${escapeHtml(r.needsImprovement)}</td>
        </tr>`
    )
    .join('');

  const bodyHtml = `
    <p class="meta">รูปแบบ: ${escapeHtml(data.activityType)} · การจัดกลุ่ม: ${escapeHtml(data.groupMode)} · ระยะเวลา: ${data.durationMinutes} นาที · SLO: ${escapeHtml(data.alignedSloCodes.join(', '))}</p>
    <h2>โจทย์ / สถานการณ์กิจกรรม</h2>
    <p class="body-para">${escapeHtml(data.scenarioOrPrompt)}</p>
    <h2>ขั้นตอนดำเนินกิจกรรม</h2>
    <ol>${data.stepByStepInstructions.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>
    <h2>ใบงานแม่แบบ (Worksheet Template)</h2>
    ${markdownToSimpleHtml(data.worksheetTemplateMarkdown)}
    <h2>เกณฑ์การให้คะแนน (Scoring Rubric)</h2>
    <table><thead><tr><th>เกณฑ์ / SLO / คะแนน</th><th>ดีเยี่ยม (4)</th><th>ดี (3)</th><th>พอใช้ (2)</th><th>ควรปรับปรุง (1)</th></tr></thead><tbody>${rubricRows}</tbody></table>
  `;

  const md = [
    `# กิจกรรมรายสัปดาห์ — ${data.activityTitle} (${data.weekLabel})`,
    `**รายวิชา:** ${courseLabel} | **รูปแบบ:** ${data.activityType} | **กลุ่ม:** ${data.groupMode} | **เวลา:** ${data.durationMinutes} นาที`,
    '',
    '## โจทย์กิจกรรม',
    data.scenarioOrPrompt,
    '',
    '## ขั้นตอนการดำเนินกิจกรรม',
    ...data.stepByStepInstructions.map((s, i) => `${i + 1}. ${s}`),
    '',
    '## ใบงานแม่แบบ (Worksheet Template)',
    data.worksheetTemplateMarkdown,
    '',
    '## เกณฑ์การให้คะแนน (Scoring Rubric)',
    '| เกณฑ์ (SLO / คะแนน) | ดีเยี่ยม | ดี | พอใช้ | ควรปรับปรุง |',
    '|---|---|---|---|---|',
    ...data.rubric.map(
      (r) =>
        `| ${r.criterion} (${r.sloCode}, ${r.weightPoints} คะแนน) | ${r.excellent} | ${r.good} | ${r.fair} | ${r.needsImprovement} |`
    ),
  ].join('\n');

  return {
    html: buildThaiA4WordHtml({
      title: `กิจกรรม Active Learning และใบงาน — ${data.weekLabel}`,
      subtitle: data.activityTitle,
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
  const clipsHtml = data.clips
    .map(
      (clip) => `
      <h2>คลิปที่ ${clip.clipNumber}: ${escapeHtml(clip.title)} (${clip.targetDurationMinutes} นาที · ${escapeHtml(clip.alignedSlo)})</h2>
      <p class="meta">คำแนะนำ AI Avatar / น้ำเสียง: ${escapeHtml(clip.avatarPromptNote)}</p>
      <h3>บทพูดบรรยาย (Narration Script)</h3>
      ${markdownToSimpleHtml(clip.narrationScript)}
      <h3>Storyboard & Cut Scenes</h3>
      <table>
        <thead><tr><th>ซีน / เวลา</th><th>มุมภาพ</th><th>ภาพ / สไลด์ / B-Roll</th><th>On-screen Text</th><th>ช่วงบทพูด</th></tr></thead>
        <tbody>
          ${clip.storyboard
            .map(
              (sc) =>
                `<tr><td>ซีน ${sc.sceneNumber}<br/>${escapeHtml(sc.timecode)}</td><td>${escapeHtml(sc.shotType)}</td><td>${escapeHtml(sc.visualDescription)}</td><td>${escapeHtml(sc.onScreenText)}</td><td>${escapeHtml(sc.narrationExcerpt)}</td></tr>`
            )
            .join('')}
        </tbody>
      </table>`
    )
    .join('\n');

  const bodyHtml = `
    <p class="body-para">${escapeHtml(data.productionOverview)}</p>
    ${clipsHtml}
    ${data.postProductionNotes ? `<h2>ข้อแนะนำหลังการถ่ายทำ (Post-Production)</h2><p class="body-para">${escapeHtml(data.postProductionNotes)}</p>` : ''}
  `;

  const md = [
    `# ชุดผลิตวิดีโอการสอน Micro-learning — ${data.weekLabel}: ${data.topicTitle}`,
    `**รายวิชา:** ${courseLabel} | **จำนวนคลิป:** ${data.clips.length} คลิป | **เวลารวม:** ${data.totalDurationMinutes} นาที`,
    '',
    data.productionOverview,
    ...data.clips.map(
      (c) =>
        `\n## คลิปที่ ${c.clipNumber}: ${c.title} (${c.targetDurationMinutes} นาที · ${c.alignedSlo})\n**คำแนะนำผู้บรรยาย/AI Avatar:** ${c.avatarPromptNote}\n\n### บทพูดบรรยาย\n${c.narrationScript}\n\n### Storyboard\n| ซีน | เวลา | มุมภาพ | รายละเอียดภาพ | On-screen Text |\n|---|---|---|---|---|\n${c.storyboard.map((sc) => `| ${sc.sceneNumber} | ${sc.timecode} | ${sc.shotType} | ${sc.visualDescription} | ${sc.onScreenText} |`).join('\n')}`
    ),
  ].join('\n');

  return {
    html: buildThaiA4WordHtml({
      title: `ชุดผลิตวิดีโอการสอนและ Storyboard — ${data.weekLabel}`,
      subtitle: `${data.topicTitle} (${data.clips.length} คลิป Micro-learning)`,
      courseLabel,
      bodyHtml,
    }),
    markdown: normalizeThaiAcademicMarkdown(md),
  };
}

export function downloadStageMarkdown(markdown: string, filename: string) {
  downloadTextFile(markdown, filename.endsWith('.md') ? filename : `${filename}.md`, 'text/markdown;charset=utf-8');
}
