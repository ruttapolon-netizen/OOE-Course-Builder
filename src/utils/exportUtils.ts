import PptxGenJS from 'pptxgenjs';
import {
  SLIDE_THEME_PRESETS,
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
  const cloRows = data.clos
    .map(
      (c) =>
        `<tr><td>${escapeHtml(c.code)}</td><td>${escapeHtml(c.description)}</td><td>${escapeHtml(c.ploMapping)}</td><td>${escapeHtml(c.weightPercentage)}</td><td>${escapeHtml(c.assessmentWeeks)}</td></tr>`
    )
    .join('');

  const loRows = data.los
    .map(
      (l) =>
        `<tr><td>${escapeHtml(l.code)}</td><td>${escapeHtml(l.domain)}</td><td>${escapeHtml(l.description)}</td><td>${escapeHtml(l.relatedCloCodes)}</td></tr>`
    )
    .join('');

  const sloRows = data.slos
    .map(
      (s) =>
        `<tr><td>สัปดาห์ที่ ${s.weekNumber}</td><td>${escapeHtml(s.code)}</td><td>${escapeHtml(s.bloomLevel)} (${escapeHtml(s.measurableVerb)})</td><td>${escapeHtml(s.description)}</td><td>${escapeHtml(s.relatedLoCodes)}</td></tr>`
    )
    .join('');

  const mapRows = data.mappings
    .map(
      (m) =>
        `<tr><td>${escapeHtml(m.weekLabel)}<br/><strong>${escapeHtml(m.topic)}</strong></td><td>${m.cloItems.map(escapeHtml).join('<br/>')}</td><td>${m.loItems.map(escapeHtml).join('<br/>')}</td><td>${m.sloItems.map(escapeHtml).join('<br/>')}</td><td>${m.assessmentMethods.map(escapeHtml).join('<br/>')}</td></tr>`
    )
    .join('');

  const bodyHtml = `
    <p class="body-para">${escapeHtml(data.courseSummary)}</p>
    <h2>1. ตาราง CLO (Course Learning Outcomes)</h2>
    <table><thead><tr><th>รหัส</th><th>คำอธิบาย CLO</th><th>PLO</th><th>น้ำหนักคะแนน</th><th>สัปดาห์ประเมิน</th></tr></thead><tbody>${cloRows}</tbody></table>
    <h2>2. ตาราง LO (Learning Outcomes)</h2>
    <table><thead><tr><th>รหัส</th><th>ด้านผลการเรียนรู้</th><th>คำอธิบาย LO</th><th>CLO ที่เชื่อมโยง</th></tr></thead><tbody>${loRows}</tbody></table>
    <h2>3. ตาราง SLO (Specific Learning Outcomes)</h2>
    <table><thead><tr><th>สัปดาห์</th><th>รหัส SLO</th><th>ระดับ Bloom</th><th>คำอธิบาย SLO ที่วัดผลได้</th><th>LO ที่เชื่อมโยง</th></tr></thead><tbody>${sloRows}</tbody></table>
    <h2>4. ตาราง CLO / LO / SLO Mapping ครบ 15 สัปดาห์</h2>
    <table><thead><tr><th>สัปดาห์ / หัวข้อ</th><th>CLO</th><th>LO</th><th>SLO</th><th>วิธีการวัดและประเมินผล</th></tr></thead><tbody>${mapRows}</tbody></table>
    ${data.summaryNote ? `<h2>ข้อสังเกตเชิงวิชาการ</h2><p class="body-para">${escapeHtml(data.summaryNote)}</p>` : ''}
  `;

  const mdLines = [
    `# ตาราง CLO, LO, SLO และ Mapping — ${courseLabel}`,
    '',
    data.courseSummary,
    '',
    '## 1. ตาราง CLO',
    '| รหัส | คำอธิบาย | PLO | น้ำหนัก | สัปดาห์ประเมิน |',
    '|---|---|---|---|---|',
    ...data.clos.map((c) => `| ${c.code} | ${c.description} | ${c.ploMapping} | ${c.weightPercentage} | ${c.assessmentWeeks} |`),
    '',
    '## 2. ตาราง LO',
    '| รหัส | ด้าน | คำอธิบาย | CLO ที่เชื่อมโยง |',
    '|---|---|---|---|',
    ...data.los.map((l) => `| ${l.code} | ${l.domain} | ${l.description} | ${l.relatedCloCodes} |`),
    '',
    '## 3. ตาราง SLO',
    '| สัปดาห์ | รหัส SLO | ระดับ Bloom | คำอธิบาย | LO |',
    '|---|---|---|---|---|',
    ...data.slos.map((s) => `| สัปดาห์ที่ ${s.weekNumber} | ${s.code} | ${s.bloomLevel} | ${s.description} | ${s.relatedLoCodes} |`),
    '',
    '## 4. ตาราง CLO / LO / SLO Mapping (15 สัปดาห์)',
    '| สัปดาห์ | CLO | LO | SLO | วิธีการวัดและประเมินผล |',
    '|---|---|---|---|---|',
    ...data.mappings.map(
      (m) =>
        `| ${m.weekLabel}: ${m.topic} | ${m.cloItems.join('; ')} | ${m.loItems.join('; ')} | ${m.sloItems.join('; ')} | ${m.assessmentMethods.join('; ')} |`
    ),
  ];

  return {
    html: buildThaiA4WordHtml({
      title: 'ตาราง CLO, LO, SLO และ Mapping ประจำรายวิชา',
      subtitle: 'เอกสารขั้นตอนที่ 3 · Outcome-Based Education Alignment Matrix',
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

export function buildStage5Export(data: TextbookGeneratedData, courseLabel: string): {
  html: string;
  markdown: string;
} {
  const sectionsHtml = data.sections
    .map(
      (sec) => `
      <h2>${escapeHtml(sec.title)}</h2>
      ${markdownToSimpleHtml(sec.markdown || '')}
    `
    )
    .join('\n');

  const md = [
    `# ${data.title || data.weekLabel}`,
    `**รายวิชา:** ${courseLabel} | **${data.weekLabel}**`,
    '',
    ...data.sections.map((s) => `## ${s.title}\n\n${s.markdown || ''}`),
  ].join('\n\n');

  return {
    html: buildThaiA4WordHtml({
      title: data.title || `เอกสารประกอบการสอน ${data.weekLabel}`,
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

/**
 * Generates a real 16:9 PowerPoint (.pptx) presentation using pptxgenjs
 * with live theme colors, Thai fonts (Kanit / Prompt / TH Sarabun New),
 * 5 varied layouts, real PowerPoint tables, CC0/uploaded images, and Speaker Notes.
 */
export async function buildSlidesPptxBlob(
  data: Stage6SlidesData,
  courseCode: string,
  courseTitle: string,
  onProgress?: (percent: number, statusText: string) => void
): Promise<Blob> {
  const presetFallback = SLIDE_THEME_PRESETS['modern-academic'];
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

  onProgress?.(8, 'กำลังเตรียมรูปภาพ CC0 สำหรับฝังลงไฟล์ PowerPoint (.pptx)...');

  // Pre-fetch image data URLs in parallel batches of 4
  const imageDataMap = new Map<string, string>();
  const slidesWithImages = data.slides.filter((s) => Boolean(s.imageUrl));
  let loadedImages = 0;

  for (let i = 0; i < slidesWithImages.length; i += 4) {
    const batch = slidesWithImages.slice(i, i + 4);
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

  onProgress?.(72, 'กำลังประกอบโครงสร้างสไลด์ 16:9, ตาราง และ Speaker Notes...');

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.author = 'AI Course & Instructional Media Production Studio';
  pptx.title = normalizeThaiDigits(`${courseCode} ${data.weekLabel} - ${data.topicTitle}`.trim());

  const totalSlides = data.slides.length;
  const footerLabel = normalizeThaiDigits(
    `${courseCode ? `${courseCode} · ` : ''}${data.weekLabel} · ${data.topicTitle}`
  );

  for (let idx = 0; idx < totalSlides; idx++) {
    const s = data.slides[idx];
    const slide = pptx.addSlide();
    const layout = s.layout || (idx === 0 ? 'title' : 'two-column');
    const imgData = imageDataMap.get(s.id);
    const phaseLabel = normalizeThaiDigits(
      `${s.phase || s.sectionTag}  ·  ${s.alignedSlo || data.weekLabel}  ·  ${s.durationMinutes} นาที`
    );

    if (layout === 'title') {
      // TITLE / COVER SLIDE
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
          y: 0.72,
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
        y: 1.25,
        w: textWidth,
        h: 1.95,
        fontFace: FONT,
        fontSize: idx === 0 ? 30 : 26,
        color: 'FFFFFF',
        bold: true,
        valign: 'top',
      });

      if (s.bulletPoints.length > 0) {
        const subBullets = s.bulletPoints.slice(0, 4).map((bp) => ({
          text: normalizeThaiDigits(bp),
          options: { bullet: true, paraSpaceAfter: 6, color: 'F1F5F9' },
        }));
        slide.addText(subBullets, {
          x: 0.65,
          y: 3.3,
          w: textWidth,
          h: 1.65,
          fontFace: FONT,
          fontSize: 13.5,
          valign: 'top',
        });
      } else {
        slide.addText(
          normalizeThaiDigits(
            `${data.weekLabel}  |  เวลาสอน ${data.totalDurationMinutes} นาที  |  ${totalSlides} สไลด์`
          ),
          {
            x: 0.65,
            y: 3.55,
            w: textWidth,
            h: 0.5,
            fontFace: FONT,
            fontSize: 15,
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
    } else if (layout === 'split-screen') {
      // SPLIT-SCREEN: 42% LEFT CONTENT PANEL + 58% FULL-HEIGHT PHOTO RIGHT
      slide.background = { color: BG };
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 4.35, h: 5.625, fill: { color: SURFACE } });
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.12, h: 5.625, fill: { color: PRIMARY } });

      slide.addText(phaseLabel, {
        x: 0.38,
        y: 0.36,
        w: 3.75,
        h: 0.3,
        fontFace: FONT,
        fontSize: 10,
        color: ACCENT,
        bold: true,
      });

      slide.addText(normalizeThaiDigits(s.title), {
        x: 0.38,
        y: 0.72,
        w: 3.75,
        h: 1.05,
        fontFace: FONT,
        fontSize: 20,
        color: PRIMARY,
        bold: true,
        valign: 'top',
      });

      const bulletRows = s.bulletPoints.slice(0, 5).map((bp) => ({
        text: normalizeThaiDigits(bp),
        options: { bullet: true, paraSpaceAfter: 9, color: TEXT },
      }));
      slide.addText(bulletRows.length > 0 ? bulletRows : [{ text: normalizeThaiDigits(s.title) }], {
        x: 0.38,
        y: 1.88,
        w: 3.75,
        h: 3.15,
        fontFace: FONT,
        fontSize: 13.5,
        valign: 'top',
      });

      if (imgData) {
        slide.addImage({
          data: imgData,
          x: 4.55,
          y: 0.35,
          w: 5.1,
          h: 4.48,
          sizing: { type: 'cover', w: 5.1, h: 4.48 },
        });
        slide.addShape(pptx.ShapeType.rect, {
          x: 4.55,
          y: 4.86,
          w: 5.1,
          h: 0.34,
          fill: { color: SURFACE },
        });
        slide.addText(
          normalizeThaiDigits(
            [s.imageCaption, s.imageCredit].filter(Boolean).join(' · ') || 'ภาพประกอบ CC0'
          ),
          {
            x: 4.65,
            y: 4.88,
            w: 4.9,
            h: 0.3,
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
          y: 1.1,
          w: 4.3,
          h: 3.3,
          fontFace: FONT,
          fontSize: 14,
          color: MUTED,
          valign: 'middle',
          align: 'center',
        });
      }

      slide.addText(footerLabel, {
        x: 0.38,
        y: 5.26,
        w: 3.7,
        h: 0.25,
        fontFace: FONT,
        fontSize: 9,
        color: MUTED,
      });
      slide.addText(`${s.slideNumber} / ${totalSlides}`, {
        x: 8.65,
        y: 5.26,
        w: 1.0,
        h: 0.25,
        fontFace: FONT,
        fontSize: 9.5,
        color: MUTED,
        align: 'right',
      });
    } else if (layout === 'big-stat') {
      // BIG STAT / QUOTE FOCAL LAYOUT
      slide.background = { color: BG };
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 10, h: 0.88, fill: { color: SURFACE } });
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0.88, w: 10, h: 0.04, fill: { color: ACCENT } });

      slide.addText(phaseLabel, {
        x: 0.5,
        y: 0.1,
        w: 8.2,
        h: 0.24,
        fontFace: FONT,
        fontSize: 10,
        color: ACCENT,
        bold: true,
      });
      slide.addText(normalizeThaiDigits(s.title), {
        x: 0.5,
        y: 0.34,
        w: 8.4,
        h: 0.46,
        fontFace: FONT,
        fontSize: 20,
        color: PRIMARY,
        bold: true,
      });

      // Big Stat Highlight Box
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.5,
        y: 1.15,
        w: 4.2,
        h: 1.8,
        fill: { color: PRIMARY },
      });
      slide.addText(normalizeThaiDigits(s.bigStatValue || '100%'), {
        x: 0.7,
        y: 1.28,
        w: 3.8,
        h: 0.95,
        fontFace: FONT,
        fontSize: 38,
        color: 'FFFFFF',
        bold: true,
        align: 'center',
      });
      slide.addText(normalizeThaiDigits(s.bigStatLabel || s.sectionTag), {
        x: 0.7,
        y: 2.25,
        w: 3.8,
        h: 0.55,
        fontFace: FONT,
        fontSize: 13,
        color: 'E0F2FE',
        align: 'center',
      });

      // Supporting bullets below big stat
      const bulletRows = s.bulletPoints.slice(0, 4).map((bp) => ({
        text: normalizeThaiDigits(bp),
        options: { bullet: true, paraSpaceAfter: 7, color: TEXT },
      }));
      slide.addText(bulletRows, {
        x: 0.5,
        y: 3.12,
        w: 4.2,
        h: 1.98,
        fontFace: FONT,
        fontSize: 13,
        valign: 'top',
      });

      // Right Image or Visual Card
      if (imgData) {
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 5.0,
          y: 1.15,
          w: 4.5,
          h: 3.92,
          fill: { color: SURFACE },
          line: { color: BORDER, width: 0.75 },
        });
        slide.addImage({
          data: imgData,
          x: 5.08,
          y: 1.23,
          w: 4.34,
          h: 3.4,
          sizing: { type: 'cover', w: 4.34, h: 3.4 },
        });
        slide.addText(
          normalizeThaiDigits([s.imageCaption, s.imageCredit].filter(Boolean).join(' · ')),
          {
            x: 5.12,
            y: 4.68,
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
          h: 3.92,
          fill: { color: SURFACE },
          line: { color: BORDER, width: 1 },
        });
        slide.addText(normalizeThaiDigits(s.visualCue), {
          x: 5.25,
          y: 1.45,
          w: 4.0,
          h: 3.3,
          fontFace: FONT,
          fontSize: 14,
          color: TEXT,
          valign: 'middle',
          align: 'center',
        });
      }

      slide.addText(footerLabel, {
        x: 0.5,
        y: 5.25,
        w: 7.8,
        h: 0.25,
        fontFace: FONT,
        fontSize: 9,
        color: MUTED,
      });
      slide.addText(`${s.slideNumber} / ${totalSlides}`, {
        x: 8.5,
        y: 5.25,
        w: 1.0,
        h: 0.25,
        fontFace: FONT,
        fontSize: 9.5,
        color: MUTED,
        align: 'right',
      });
    } else if (layout === 'comparison-table') {
      // COMPARISON TABLE LAYOUT
      slide.background = { color: BG };
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 10, h: 0.88, fill: { color: SURFACE } });
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0.88, w: 10, h: 0.04, fill: { color: ACCENT } });

      slide.addText(phaseLabel, {
        x: 0.5,
        y: 0.1,
        w: 8.2,
        h: 0.24,
        fontFace: FONT,
        fontSize: 10,
        color: ACCENT,
        bold: true,
      });
      slide.addText(normalizeThaiDigits(s.title), {
        x: 0.5,
        y: 0.34,
        w: 8.4,
        h: 0.46,
        fontFace: FONT,
        fontSize: 20,
        color: PRIMARY,
        bold: true,
      });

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
            margin: 6,
          },
        })),
        ...rawRows.slice(0, 5).map((row, rIdx) =>
          headers.map((_, cIdx) => ({
            text: normalizeThaiDigits(row[cIdx] || '—'),
            options: {
              color: TEXT,
              fill: { color: rIdx % 2 === 0 ? 'FFFFFF' : SURFACE },
              fontFace: FONT,
              fontSize: 11.5,
              bold: cIdx === 0,
              margin: 6,
            },
          }))
        ),
      ];

      slide.addTable(tableRows, {
        x: 0.5,
        y: 1.15,
        w: 9.0,
        border: { pt: 0.75, color: BORDER },
        valign: 'middle',
      });

      if (s.bulletPoints.length > 0) {
        slide.addText(
          normalizeThaiDigits(`สรุปสำคัญ: ${s.bulletPoints.slice(0, 2).join('  |  ')}`),
          {
            x: 0.5,
            y: 4.55,
            w: 9.0,
            h: 0.55,
            fontFace: FONT,
            fontSize: 12,
            color: PRIMARY,
            bold: true,
          }
        );
      }

      slide.addText(footerLabel, {
        x: 0.5,
        y: 5.25,
        w: 7.8,
        h: 0.25,
        fontFace: FONT,
        fontSize: 9,
        color: MUTED,
      });
      slide.addText(`${s.slideNumber} / ${totalSlides}`, {
        x: 8.5,
        y: 5.25,
        w: 1.0,
        h: 0.25,
        fontFace: FONT,
        fontSize: 9.5,
        color: MUTED,
        align: 'right',
      });
    } else {
      // TWO-COLUMN (DEFAULT): 40% TEXT LEFT + 60% CC0 PHOTO & WHITESPACE RIGHT
      slide.background = { color: BG };
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 10, h: 0.9, fill: { color: SURFACE } });
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0.9, w: 10, h: 0.04, fill: { color: ACCENT } });

      slide.addText(phaseLabel, {
        x: 0.5,
        y: 0.1,
        w: 8.2,
        h: 0.24,
        fontFace: FONT,
        fontSize: 10,
        color: ACCENT,
        bold: true,
      });
      slide.addText(normalizeThaiDigits(s.title), {
        x: 0.5,
        y: 0.35,
        w: 8.4,
        h: 0.48,
        fontFace: FONT,
        fontSize: 20,
        color: PRIMARY,
        bold: true,
      });

      // Left 40% Text Column
      const bulletRows = s.bulletPoints.slice(0, 5).map((bp) => ({
        text: normalizeThaiDigits(bp),
        options: { bullet: true, paraSpaceAfter: 10, color: TEXT },
      }));
      slide.addText(bulletRows.length > 0 ? bulletRows : [{ text: normalizeThaiDigits(s.title) }], {
        x: 0.5,
        y: 1.2,
        w: 4.15,
        h: 3.85,
        fontFace: FONT,
        fontSize: 14,
        valign: 'top',
      });

      // Right 60% Image & Whitespace Column
      if (imgData) {
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 4.95,
          y: 1.18,
          w: 4.55,
          h: 3.88,
          fill: { color: SURFACE },
          line: { color: BORDER, width: 0.75 },
        });
        slide.addImage({
          data: imgData,
          x: 5.03,
          y: 1.26,
          w: 4.39,
          h: 3.36,
          sizing: { type: 'cover', w: 4.39, h: 3.36 },
        });
        slide.addText(
          normalizeThaiDigits(
            [s.imageCaption, s.imageCredit].filter(Boolean).join(' · ') || 'ภาพประกอบ CC0'
          ),
          {
            x: 5.08,
            y: 4.68,
            w: 4.3,
            h: 0.32,
            fontFace: FONT,
            fontSize: 8.5,
            color: MUTED,
            align: 'right',
          }
        );
      } else {
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 4.95,
          y: 1.18,
          w: 4.55,
          h: 3.88,
          fill: { color: SURFACE },
          line: { color: BORDER, width: 1 },
        });
        slide.addText('Visual Cue / แนวทางกราฟิก 16:9', {
          x: 5.2,
          y: 1.4,
          w: 4.05,
          h: 0.35,
          fontFace: FONT,
          fontSize: 12,
          color: ACCENT,
          bold: true,
        });
        slide.addText(normalizeThaiDigits(s.visualCue || 'จัดวางแผนภาพสรุปแนวคิด'), {
          x: 5.2,
          y: 1.85,
          w: 4.05,
          h: 2.95,
          fontFace: FONT,
          fontSize: 13.5,
          color: TEXT,
          valign: 'top',
        });
      }

      slide.addText(footerLabel, {
        x: 0.5,
        y: 5.25,
        w: 7.8,
        h: 0.25,
        fontFace: FONT,
        fontSize: 9,
        color: MUTED,
      });
      slide.addText(`${s.slideNumber} / ${totalSlides}`, {
        x: 8.5,
        y: 5.25,
        w: 1.0,
        h: 0.25,
        fontFace: FONT,
        fontSize: 9.5,
        color: MUTED,
        align: 'right',
      });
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
