import {
  SLIDE_ROLE_LABELS,
  type SlideItem,
  type SlideLayoutType,
  type SlideThemeConfig,
  type Stage6SlidesData,
} from '../types/studio';
import {
  collectSlideImageSources,
  sanitizeSlideTeachingTopic,
} from '../components/Stage6Canvas10Layouts';
import { getSpuLogoSvgDataUrl } from './stage6SpuLogo';
import { sanitizeStage6SlideCopy } from './stage6ExportAudit';

export interface TenLayoutOption {
  number: number;
  id: SlideLayoutType;
  shortLabel: string;
  label: string;
  description: string;
}

export const STAGE6_TEN_LAYOUTS: TenLayoutOption[] = [
  {
    number: 1,
    id: 'title-hero',
    shortLabel: '1. Title Hero',
    label: '1. Title Hero (สไลด์หน้าปก)',
    description: 'หัวข้อหลักขนาดใหญ่ คำบรรยายหัวข้อการสอน และภาพประกอบคงสัดส่วนจริง',
  },
  {
    number: 2,
    id: 'split-left-right',
    shortLabel: '2. Split L/R',
    label: '2. Split Left/Right (ภาพซ้าย - ข้อความขวา)',
    description: 'แบ่งสัดส่วนภาพคงขนาดจริงคู่แถบเนื้อหาโทนเข้มพร้อมขีดทองเน้นประเด็น',
  },
  {
    number: 3,
    id: 'hero-3cards',
    shortLabel: '3. 3-Col Cards',
    label: '3. 3-Column Cards (การ์ด 3 คอลัมน์)',
    description: 'แถบหัวข้อด้านบน ภาพตรงกลาง และแถบครีมด้านล่างแบ่ง 3 ประเด็นสำคัญ',
  },
  {
    number: 4,
    id: 'four-col-grid',
    shortLabel: '4. 4-Col Grid',
    label: '4. 4-Column Grid (ตาราง 4 ช่อง)',
    description: 'แถบหัวข้อด้านบน ภาพตรงกลาง และแถบครีมด้านล่างแบ่ง 4 มิติสำคัญ',
  },
  {
    number: 5,
    id: 'timeline-steps',
    shortLabel: '5. Timeline',
    label: '5. Timeline / Process (เส้นทางขั้นตอน)',
    description: 'แถบหัวข้อและภาพด้านบน คู่การ์ดลำดับขั้นตอน 01-02-03-04 ด้านล่าง',
  },
  {
    number: 6,
    id: 'big-stat',
    shortLabel: '6. Big Number',
    label: '6. Big Number / Stat Focus (ตัวเลขสถิติเด่น)',
    description: 'เน้นตัวเลขสำคัญสีทองขนาดใหญ่คู่คำอธิบายและภาพประกอบคงสัดส่วนจริง',
  },
  {
    number: 7,
    id: 'grid-gallery',
    shortLabel: '7. Gallery',
    label: '7. Image Gallery (แกลเลอรีภาพประกอบ)',
    description: 'จัดวางภาพประกอบ 2-3 ภาพแบบคงสัดส่วนจริง ไม่มีข้อความใต้ภาพ',
  },
  {
    number: 8,
    id: 'comparison-table',
    shortLabel: '8. Comparison',
    label: '8. Comparison Table / Q&A (เปรียบเทียบ 2 ฝั่ง)',
    description: 'แถบหัวข้อด้านบน ภาพตรงกลาง และแถบเปรียบเทียบ 2 คอลัมน์ด้านล่าง',
  },
  {
    number: 9,
    id: 'quote-takeaway',
    shortLabel: '9. Quote',
    label: '9. Quote / Key Takeaway (ข้อสรุปสำคัญ)',
    description: 'เน้นข้อความสรุปใจความสำคัญสีทองบนแถบไล่เฉดคู่ภาพประกอบคงสัดส่วนจริง',
  },
  {
    number: 10,
    id: 'visual-top-bottom',
    shortLabel: '10. Visual Top',
    label: '10. Visual Top + Text Bottom (ภาพบน - สรุปล่าง)',
    description: 'ภาพประกอบคงสัดส่วนจริงด้านบน และแถบสรุปข้อความ 2-3 จุดด้านล่าง',
  },
];

export function getStage6LayoutLabel(layout?: SlideLayoutType): string {
  const found = STAGE6_TEN_LAYOUTS.find((o) => o.id === layout);
  if (found) return found.shortLabel;
  switch (layout) {
    case 'title':
      return 'หน้าปกคลาสสิก';
    case 'two-column':
      return '2 คอลัมน์';
    case 'split-screen':
      return 'Split-Screen';
    case 'card-grid':
      return 'การ์ดสรุป';
    case 'process-steps':
      return 'ขั้นตอนปฏิบัติ';
    case 'dark-focus':
      return 'พื้นเข้มเน้นประเด็น';
    default:
      return 'สไลด์ 16:9';
  }
}

function escapeHtml(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function splitCardHeadingBody(raw: string, fallbackHeading: string): { heading: string; body: string } {
  const clean = (raw || '').trim();
  const idx = clean.indexOf(':');
  if (idx > 0 && idx <= 44) {
    return {
      heading: clean.slice(0, idx).trim(),
      body: clean.slice(idx + 1).trim() || clean,
    };
  }
  return { heading: fallbackHeading, body: clean || fallbackHeading };
}

function splitNumberedItem(raw: string, index: number): { num: string; text: string } {
  const clean = (raw || '').trim();
  const match = clean.match(/^(\d{1,2})\s*[.)\-–—:\s]\s*(.+)$/);
  if (match) {
    return {
      num: match[1].padStart(2, '0'),
      text: match[2].trim(),
    };
  }
  return {
    num: String(index + 1).padStart(2, '0'),
    text: clean,
  };
}

export function buildStage6TextStructure(
  data: Stage6SlidesData,
  _courseLabel: string,
  singleSlideIndex?: number
): string {
  const cleanTopic = sanitizeSlideTeachingTopic(data.topicTitle);
  const targetSlides =
    typeof singleSlideIndex === 'number' && data.slides[singleSlideIndex]
      ? [data.slides[singleSlideIndex]]
      : data.slides;

  const headerLines = [
    `# ${cleanTopic}`,
    `จำนวนสไลด์ที่ส่งออก: ${targetSlides.length} หน้า (จากทั้งหมด ${data.slides.length} หน้า)`,
    '',
  ];

  const blocks = targetSlides.map((s) => {
    const roleLabel = s.slideRole ? SLIDE_ROLE_LABELS[s.slideRole] : s.sectionTag;
    const lines = [
      `---`,
      `## สไลด์ที่ ${s.slideNumber}: ${sanitizeSlideTeachingTopic(s.title, cleanTopic)}`,
      `- บทบาท: ${roleLabel} | เลย์เอาต์: ${getStage6LayoutLabel(s.layout)}`,
    ];
    if (s.subtitle) {
      lines.push(`- คำบรรยายรอง: ${sanitizeSlideTeachingTopic(s.subtitle, cleanTopic)}`);
    }
    if (s.layout === 'big-stat') {
      lines.push(`- สถิติหลัก 1: ${s.bigStatValue || '85%'} — ${s.bigStatLabel || ''}`);
      if (s.bigStatValue2) {
        lines.push(`- สถิติหลัก 2: ${s.bigStatValue2} — ${s.bigStatLabel2 || ''}`);
      }
    }
    if (s.layout === 'quote-takeaway') {
      lines.push(`- ข้อสรุปสำคัญ: "${s.quoteText || s.bulletPoints[0] || s.title}"`);
      if (s.quoteAuthor) lines.push(`- ผู้สรุป: ${s.quoteAuthor}`);
    }
    if (s.layout === 'comparison-table' && s.tableHeaders?.length) {
      const pairTitle =
        s.slideRole === 'questions' ? 'คำถามท้ายบท พร้อมคำตอบ (Q&A)' : 'เปรียบเทียบ 2 ฝั่ง';
      lines.push(`- ${pairTitle}: ${s.tableHeaders.join(' | ')}`);
      (s.tableRows || []).forEach((row, rIdx) => {
        if (s.slideRole === 'questions') {
          lines.push(`  Q${rIdx + 1}: ${row[0] || ''}`);
          lines.push(`  A${rIdx + 1}: ${row[1] || row[row.length - 1] || ''}`);
        } else {
          lines.push(`  ${rIdx + 1}. ${row.join(' | ')}`);
        }
      });
    }
    if (s.bulletPoints.length > 0) {
      lines.push(`- ประเด็นบนสไลด์:`);
      s.bulletPoints.forEach((bp, idx) => lines.push(`  ${idx + 1}. ${bp}`));
    }
    if (s.imageCredit) {
      lines.push(
        `- แหล่งที่มาภาพ: ${s.imageCredit}${s.imageLicense ? ` (${s.imageLicense})` : ''}${s.imageSourceUrl ? ` — ${s.imageSourceUrl}` : ''}`
      );
    }
    if (s.aiImagePrompt) lines.push(`- AI Image Prompt: ${s.aiImagePrompt}`);
    if (s.cc0SearchKeywords || s.imageKeywords) {
      lines.push(`- คำค้นหาภาพ CC0 (Pexels/Pixabay): ${s.cc0SearchKeywords || s.imageKeywords}`);
    }
    if (s.speakerNotes) lines.push(`- บทพูดบรรยาย (Speaker Notes): ${s.speakerNotes}`);
    return lines.join('\n');
  });

  return [...headerLines, ...blocks].join('\n\n');
}

// Editorial palette matching demo01.pdf & demo02.pdf
const DEMO_DARK_BG = '#181A20';
const DEMO_DARK_BAND = 'rgba(22, 24, 31, 0.90)';
const DEMO_DARK_CARD = 'rgba(22, 24, 31, 0.86)';
const DEMO_CREAM_BAND = 'rgba(251, 244, 232, 0.95)';
const DEMO_GOLD = '#F2C96B';
const DEMO_NAVY = '#1E3A8A';
const DEMO_INK = '#1F242D';

/**
 * Renders an image strictly preserving its natural aspect ratio (object-fit: contain).
 * Never stretches, never crops, and never prints captions below the image.
 */
function renderNaturalImageHtml(
  url: string | undefined,
  altText: string,
  align: 'center' | 'right' | 'left' = 'center'
): string {
  const justify =
    align === 'right' ? 'flex-end' : align === 'left' ? 'flex-start' : 'center';
  if (!url?.trim()) {
    return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#1C1F26;color:#64748B;font-size:12px;"></div>`;
  }
  return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:${justify};overflow:hidden;background:${DEMO_DARK_BG};">
    <img src="${escapeHtml(url.trim())}" alt="${escapeHtml(altText)}" referrerpolicy="no-referrer" style="max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;display:block;" />
  </div>`;
}

function renderNaturalBackdropHtml(
  url: string | undefined,
  altText: string,
  align: 'center' | 'right' | 'left' = 'center',
  scrimCss?: string
): string {
  const justify =
    align === 'right' ? 'flex-end' : align === 'left' ? 'flex-start' : 'center';
  const imgTag = url?.trim()
    ? `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:${justify};background:${DEMO_DARK_BG};pointer-events:none;z-index:0;">
        <img src="${escapeHtml(url.trim())}" alt="${escapeHtml(altText)}" referrerpolicy="no-referrer" style="max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;display:block;" />
      </div>`
    : `<div style="position:absolute;inset:0;background:radial-gradient(circle at 76% 36%, #2C313D 0%, #181A20 72%);pointer-events:none;z-index:0;"></div>`;
  const scrimTag = scrimCss
    ? `<div style="position:absolute;inset:0;background:${scrimCss};pointer-events:none;z-index:1;"></div>`
    : '';
  return `${imgTag}${scrimTag}`;
}

function renderSpuCornerBadgeHtml(): string {
  const logoSrc = getSpuLogoSvgDataUrl('dark');
  return `<div style="position:absolute;top:12px;right:14px;z-index:20;pointer-events:none;">
    <img src="${logoSrc}" alt="SPU มหาวิทยาลัยศรีปทุม" style="height:26px;width:auto;object-fit:contain;display:block;" />
  </div>`;
}

function renderFramedImageHtml(url: string | undefined, altText: string): string {
  if (!url?.trim()) return '';
  return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#12151E;border:1px solid rgba(255,255,255,0.16);border-radius:14px;padding:8px;box-sizing:border-box;">
    <img src="${escapeHtml(url.trim())}" alt="${escapeHtml(altText)}" referrerpolicy="no-referrer" style="max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;border-radius:10px;display:block;" />
  </div>`;
}

function renderSlideBodyForEmbed(
  s: SlideItem,
  allSlides: SlideItem[],
  topicTitle: string,
  deckBg?: {
    url?: string;
    credit?: string;
    sourceUrl?: string;
  },
  links?: { attributionSheetUrl?: string; assetFolderUrl?: string }
): string {
  const cleanTopic = sanitizeSlideTeachingTopic(topicTitle);
  const rawTitle = sanitizeSlideTeachingTopic(s.title, cleanTopic);
  const cleanTitle =
    s.slideRole === 'outcomes' && /ผลลัพธ์การเรียนรู้|เรียนวิชานี้แล้วได้อะไร/i.test(rawTitle)
      ? 'เมื่อเรียนสไลด์นี้จบแล้ว ผู้เรียนทำอะไรได้บ้าง?'
      : rawTitle;
  const cleanSubtitle = s.subtitle ? sanitizeSlideTeachingTopic(s.subtitle, cleanTopic) : '';
  const photoUrl = (s.imageUrl || s.backgroundImageUrl || deckBg?.url || '').trim();
  const layout = s.layout || 'split-left-right';
  const spuBadge = renderSpuCornerBadgeHtml();

  // Dedicated final slide: Compact Image Sources + Google Sheet / Asset Folder links (zero overflow)
  if (s.slideRole === 'image-sources') {
    const sources = collectSlideImageSources(
      allSlides,
      deckBg?.url,
      deckBg?.credit,
      deckBg?.sourceUrl
    );
    const itemsHtml =
      sources.length > 0
        ? sources
            .slice(0, 8)
            .map(
              (src) => `<div style="display:flex;align-items:flex-start;gap:8px;padding:8px 10px;border-radius:10px;background:#FFFFFF;border:1px solid #E2E8F0;font-size:12.5px;line-height:1.35;color:${DEMO_INK};">
                <span style="font-weight:800;color:#FFFFFF;background:${DEMO_NAVY};border-radius:6px;padding:2px 6px;font-size:11px;flex-shrink:0;">${src.slideNumber > 0 ? `#${src.slideNumber}` : 'BG'}</span>
                <div style="min-width:0;">
                  <div style="font-weight:700;color:${DEMO_NAVY};">${escapeHtml(src.slideTitle)}</div>
                  <div style="font-weight:600;color:#475569;font-size:11.5px;">${escapeHtml(src.credit)}</div>
                </div>
              </div>`
            )
            .join('')
        : `<div style="font-size:14px;font-weight:600;color:${DEMO_INK};">ภาพประกอบทั้งหมดจาก Pixabay และ Pexels รวบรวมไว้ใน Google Sheet และโฟลเดอร์ Asset</div>`;

    const sheetLinkHtml = links?.attributionSheetUrl
      ? `<a href="${escapeHtml(links.attributionSheetUrl)}" target="_blank" rel="noreferrer" style="color:#047857;font-weight:700;text-decoration:underline;">เปิด Google Sheet แหล่งที่มาภาพฉบับเต็ม</a>`
      : `<span>ดูรายละเอียดลิงก์ต้นฉบับครบทั้ง ${sources.length} ภาพใน Google Sheet แหล่งที่มาภาพ</span>`;
    const assetLinkHtml = links?.assetFolderUrl
      ? ` · <a href="${escapeHtml(links.assetFolderUrl)}" target="_blank" rel="noreferrer" style="color:#1D4ED8;font-weight:700;text-decoration:underline;">เปิดโฟลเดอร์ Asset บน Drive</a>`
      : '';

    return `<section class="gs-slide" style="position:relative;display:flex;flex-direction:column;width:100%;aspect-ratio:16/9;background:${DEMO_DARK_BG};border-radius:14px;overflow:hidden;box-sizing:border-box;">
      ${spuBadge}
      <div style="padding:18px 180px 14px 32px;background:${DEMO_DARK_BG};flex-shrink:0;">
        <div style="font-size:13px;font-weight:700;color:${DEMO_GOLD};margin-bottom:3px;">${escapeHtml(cleanTopic)} · Pixabay &amp; Pexels (${sources.length} ภาพ)</div>
        <h2 style="margin:0;font-size:24px;line-height:1.2;font-weight:800;color:#FFFFFF;">แหล่งที่มาของภาพและไฟล์ Asset</h2>
      </div>
      <div style="flex:1;min-height:0;background:${DEMO_CREAM_BAND};padding:14px 28px;display:flex;flex-direction:column;justify-content:space-between;gap:10px;overflow:hidden;">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px 16px;align-content:start;">
          ${itemsHtml}
        </div>
        <div style="background:#FFFFFF;border:1.5px solid rgba(30,58,138,0.25);border-radius:10px;padding:10px 14px;font-size:12.5px;font-weight:600;color:${DEMO_INK};">
          ${sheetLinkHtml}${assetLinkHtml}
        </div>
      </div>
    </section>`;
  }

  // 1. Cover / Back Cover (demo01 pages 1 & 22)
  if (
    layout === 'title-hero' ||
    layout === 'title' ||
    s.slideRole === 'cover' ||
    s.slideRole === 'back-cover'
  ) {
    const isBackCover = s.slideRole === 'back-cover';
    const subLine = isBackCover
      ? `จบบทเรียน: ${cleanTopic}`
      : cleanSubtitle && cleanSubtitle !== cleanTitle
        ? cleanSubtitle
        : cleanTopic;
    return `<section class="gs-slide" style="position:relative;display:flex;align-items:center;width:100%;aspect-ratio:16/9;background:linear-gradient(135deg,#121725 0%,#1E293B 100%);border-radius:14px;overflow:hidden;box-sizing:border-box;padding:48px 36px 28px;gap:24px;">
      ${spuBadge}
      <div style="flex:1.18;background:rgba(22,27,40,0.92);border:1px solid rgba(255,255,255,0.16);border-radius:16px;padding:28px 30px;display:flex;flex-direction:column;justify-content:center;gap:14px;">
        <div style="width:52px;height:4px;background:${DEMO_GOLD};border-radius:2px;"></div>
        <h1 style="margin:0;font-size:34px;line-height:1.2;font-weight:800;color:#FFFFFF;word-break:break-word;">${escapeHtml(cleanTitle)}</h1>
        <p style="margin:0;font-size:18px;line-height:1.45;font-weight:700;color:${DEMO_GOLD};word-break:break-word;">${escapeHtml(subLine)}</p>
      </div>
      ${photoUrl ? `<div style="flex:0.82;height:84%;">${renderFramedImageHtml(photoUrl, cleanTitle)}</div>` : ''}
    </section>`;
  }

  // 2. Card Layouts (hero-3cards / four-col-grid) — with per-card contextual images in spare space
  if (layout === 'hero-3cards' || layout === 'card-grid' || layout === 'four-col-grid') {
    const isFourGrid = layout === 'four-col-grid';
    const colCount = isFourGrid ? 4 : 3;
    const items = (
      s.bulletPoints.length > 0
        ? s.bulletPoints
        : Array.from({ length: colCount }, (_, i) => `ประเด็นที่ ${i + 1}`)
    ).slice(0, colCount);
    const hasPerCardImages = Boolean(s.cardImages?.some((c) => c?.url?.trim()));

    if (isFourGrid) {
      return `<section class="gs-slide" style="position:relative;display:flex;flex-direction:column;width:100%;aspect-ratio:16/9;background:${DEMO_CREAM_BAND};border-radius:14px;overflow:hidden;box-sizing:border-box;">
        ${spuBadge}
        <div style="background:${DEMO_DARK_BAND};padding:18px 32px;padding-right:150px;">
          <h2 style="margin:0;font-size:25px;line-height:1.22;font-weight:700;color:#FFFFFF;">${escapeHtml(cleanTitle)}</h2>
        </div>
        <div style="flex:1;min-height:0;padding:18px 28px;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:14px;">
          ${items
            .map((bp, i) => {
              const parsed = splitCardHeadingBody(bp, `มิติที่ ${i + 1}`);
              const barColor = i % 2 === 0 ? DEMO_NAVY : '#0284C7';
              const cUrl = (s.cardImages?.[i]?.url || '').trim();
              const isSparse = `${parsed.heading} ${parsed.body}`.trim().length <= 165;
              return `<div style="background:#FFFFFF;border-radius:14px;border:1px solid #CBD5E1;border-left:6px solid ${barColor};padding:14px 16px;display:flex;flex-direction:column;justify-content:space-between;gap:6px;overflow:hidden;">
                <div>
                  <div style="font-size:15px;font-weight:800;color:${barColor};line-height:1.3;">${i + 1}. ${escapeHtml(parsed.heading.replace(/^\d+\.\s*/, ''))}</div>
                  <div style="font-size:13px;font-weight:700;line-height:1.4;color:${DEMO_INK};margin-top:4px;">${escapeHtml(parsed.body)}</div>
                </div>
                ${
                  cUrl && isSparse
                    ? `<div style="flex:1;min-height:0;display:flex;align-items:flex-end;justify-content:flex-end;">
                        <img src="${escapeHtml(cUrl)}" alt="${escapeHtml(parsed.heading)}" style="max-width:110px;max-height:70px;width:auto;height:auto;object-fit:contain;border-radius:8px;" />
                      </div>`
                    : ''
                }
              </div>`;
            })
            .join('')}
        </div>
      </section>`;
    }

    if (hasPerCardImages) {
      return `<section class="gs-slide" style="position:relative;display:flex;flex-direction:column;width:100%;aspect-ratio:16/9;background:${DEMO_CREAM_BAND};border-radius:14px;overflow:hidden;box-sizing:border-box;">
        ${spuBadge}
        <div style="background:${DEMO_DARK_BAND};padding:18px 32px;padding-right:150px;">
          <h2 style="margin:0;font-size:25px;line-height:1.22;font-weight:700;color:#FFFFFF;">${escapeHtml(cleanTitle)}</h2>
        </div>
        <div style="flex:1;min-height:0;padding:18px 28px;display:grid;grid-template-columns:repeat(${items.length},1fr);gap:16px;">
          ${items
            .map((bp, i) => {
              const parsed = splitCardHeadingBody(bp, `ประเด็นที่ ${i + 1}`);
              const cUrl = (s.cardImages?.[i]?.url || '').trim();
              const isSparse = `${parsed.heading} ${parsed.body}`.trim().length <= 210;
              return `<div style="background:#FFFFFF;border-radius:14px;border:1px solid #CBD5E1;padding:16px;display:flex;flex-direction:column;justify-content:space-between;gap:10px;overflow:hidden;">
                <div style="display:flex;flex-direction:column;gap:6px;">
                  <div style="width:32px;height:4px;background:${DEMO_NAVY};border-radius:2px;"></div>
                  <div style="font-size:15px;font-weight:800;color:${DEMO_NAVY};line-height:1.3;">${i + 1}. ${escapeHtml(parsed.heading.replace(/^\d+\.\s*/, ''))}</div>
                  <div style="font-size:13px;font-weight:700;line-height:1.42;color:${DEMO_INK};">${escapeHtml(parsed.body)}</div>
                </div>
                ${
                  cUrl && isSparse
                    ? `<div style="flex:1;min-height:0;display:flex;align-items:flex-end;justify-content:center;">
                        <img src="${escapeHtml(cUrl)}" alt="${escapeHtml(parsed.heading)}" style="max-width:100%;max-height:145px;width:auto;height:auto;object-fit:contain;border-radius:8px;" />
                      </div>`
                    : ''
                }
              </div>`;
            })
            .join('')}
        </div>
      </section>`;
    }

    return `<section class="gs-slide" style="position:relative;display:flex;flex-direction:column;width:100%;aspect-ratio:16/9;background:${DEMO_DARK_BG};border-radius:14px;overflow:hidden;box-sizing:border-box;">
      ${spuBadge}
      ${renderNaturalBackdropHtml(photoUrl, cleanTitle, 'center')}
      <div style="position:relative;z-index:2;flex:1;display:flex;flex-direction:column;justify-content:space-between;min-height:0;">
        <div style="background:${DEMO_DARK_BAND};padding:18px 32px;padding-right:150px;">
          <h2 style="margin:0;font-size:25px;line-height:1.22;font-weight:700;color:#FFFFFF;">${escapeHtml(cleanTitle)}</h2>
        </div>
        <div style="flex:1;min-height:0;"></div>
        <div style="background:${DEMO_CREAM_BAND};padding:18px 30px;display:grid;grid-template-columns:repeat(${items.length},1fr);gap:18px;">
          ${items
            .map((bp, i) => {
              const parsed = splitCardHeadingBody(bp, `ประเด็นที่ ${i + 1}`);
              return `<div style="display:flex;flex-direction:column;gap:6px;">
                <div style="width:28px;height:3px;background:${DEMO_NAVY};border-radius:2px;"></div>
                <div style="font-size:15px;font-weight:700;color:${DEMO_NAVY};line-height:1.3;">${escapeHtml(parsed.heading)}</div>
                <div style="font-size:13px;line-height:1.45;color:${DEMO_INK};">${escapeHtml(parsed.body)}</div>
              </div>`;
            })
            .join('')}
        </div>
      </div>
    </section>`;
  }

  // 3. Comparison / Q&A (demo01 pages 7, 10, 17)
  if (layout === 'comparison-table') {
    const isQa = s.slideRole === 'questions';
    const leftHeader = s.tableHeaders?.[0] || (isQa ? 'คำถามทบทวน' : 'ประเด็นฝั่งที่ 1');
    const rightHeader = s.tableHeaders?.[1] || (isQa ? 'แนวคำตอบ' : 'ประเด็นฝั่งที่ 2');
    const rows =
      s.tableRows && s.tableRows.length > 0
        ? s.tableRows.slice(0, 3)
        : [
            [s.bulletPoints[0] || '', s.bulletPoints[1] || ''],
            [s.bulletPoints[2] || '', s.bulletPoints[3] || ''],
          ].filter((r) => r[0] || r[1]);

    const bottomBg = isQa ? DEMO_CREAM_BAND : DEMO_DARK_BAND;
    const accentBar = isQa ? DEMO_NAVY : DEMO_GOLD;
    const headColor = isQa ? DEMO_NAVY : DEMO_GOLD;
    const bodyColor = isQa ? DEMO_INK : '#F1F5F9';

    return `<section class="gs-slide" style="position:relative;display:flex;flex-direction:column;width:100%;aspect-ratio:16/9;background:${DEMO_DARK_BG};border-radius:14px;overflow:hidden;box-sizing:border-box;">
      ${renderNaturalBackdropHtml(photoUrl, cleanTitle, 'center')}
      <div style="position:relative;z-index:2;flex:1;display:flex;flex-direction:column;justify-content:space-between;min-height:0;">
        <div style="background:${DEMO_DARK_BAND};padding:18px 32px;">
          <h2 style="margin:0;font-size:25px;line-height:1.22;font-weight:700;color:#FFFFFF;">${escapeHtml(cleanTitle)}</h2>
        </div>
        <div style="flex:1;min-height:0;"></div>
        <div style="background:${bottomBg};padding:18px 32px;display:grid;grid-template-columns:1fr 1fr;gap:26px;">
          <div>
            <div style="width:30px;height:3px;background:${accentBar};border-radius:2px;margin-bottom:8px;"></div>
            <div style="font-size:15px;font-weight:700;color:${headColor};margin-bottom:8px;">${escapeHtml(leftHeader)}</div>
            <div style="display:flex;flex-direction:column;gap:5px;font-size:13px;line-height:1.45;color:${bodyColor};">
              ${rows.map((r, idx) => `<div>${isQa ? `<strong>Q${idx + 1}:</strong> ` : '• '}${escapeHtml(r[0] || '')}</div>`).join('')}
            </div>
          </div>
          <div>
            <div style="width:30px;height:3px;background:${accentBar};border-radius:2px;margin-bottom:8px;"></div>
            <div style="font-size:15px;font-weight:700;color:${headColor};margin-bottom:8px;">${escapeHtml(rightHeader)}</div>
            <div style="display:flex;flex-direction:column;gap:5px;font-size:13px;line-height:1.45;color:${bodyColor};">
              ${rows.map((r, idx) => `<div>${isQa ? `<strong>A${idx + 1}:</strong> ` : '• '}${escapeHtml(r[1] || r[r.length - 1] || '')}</div>`).join('')}
            </div>
          </div>
        </div>
      </div>
    </section>`;
  }

  // 4. Roadmap / Steps (demo01 page 4)
  if (layout === 'timeline-steps' || layout === 'process-steps') {
    const steps = (
      s.bulletPoints.length > 0
        ? s.bulletPoints
        : ['ขั้นที่ 1', 'ขั้นที่ 2', 'ขั้นที่ 3']
    ).slice(0, 4);

    return `<section class="gs-slide" style="position:relative;display:flex;flex-direction:column;width:100%;aspect-ratio:16/9;background:${DEMO_DARK_BG};border-radius:14px;overflow:hidden;box-sizing:border-box;">
      ${renderNaturalBackdropHtml(
        photoUrl,
        cleanTitle,
        'right',
        'linear-gradient(180deg, rgba(20,22,28,0.82) 0%, rgba(20,22,28,0.34) 48%, rgba(20,22,28,0.88) 100%)'
      )}
      <div style="position:relative;z-index:2;flex:1;display:flex;flex-direction:column;justify-content:space-between;padding:26px 32px;min-height:0;">
        <div style="max-width:68%;">
          <div style="font-size:13px;font-weight:600;color:${DEMO_GOLD};margin-bottom:4px;">${escapeHtml(cleanTopic)}</div>
          <h2 style="margin:0;font-size:26px;line-height:1.2;font-weight:700;color:#FFFFFF;">${escapeHtml(cleanTitle)}</h2>
          <div style="width:42px;height:3px;background:${DEMO_GOLD};border-radius:2px;margin-top:10px;"></div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(${steps.length},1fr);gap:14px;flex:1;min-height:0;margin-top:14px;">
          ${steps
            .map((st, idx) => {
              const item = splitNumberedItem(st, idx);
              const parsed = splitCardHeadingBody(item.text, item.text);
              const cUrl = (s.cardImages?.[idx]?.url || '').trim();
              const isSparse = `${parsed.heading} ${parsed.body}`.trim().length <= 155;
              return `<div style="background:${DEMO_DARK_CARD};padding:14px 16px;border-radius:10px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;overflow:hidden;">
                <div style="display:flex;flex-direction:column;gap:6px;">
                  <div style="width:24px;height:2.5px;background:${DEMO_GOLD};border-radius:2px;"></div>
                  <div style="font-size:14px;font-weight:700;color:${DEMO_GOLD};">${escapeHtml(item.num)} ${escapeHtml(parsed.heading)}</div>
                  ${parsed.body !== parsed.heading ? `<div style="font-size:12.5px;line-height:1.45;color:#F1F5F9;">${escapeHtml(parsed.body)}</div>` : ''}
                </div>
                ${
                  cUrl && isSparse
                    ? `<div style="flex:1;min-height:0;display:flex;align-items:flex-end;justify-content:center;">
                        <img src="${escapeHtml(cUrl)}" alt="${escapeHtml(parsed.heading)}" style="max-width:100%;max-height:92px;width:auto;height:auto;object-fit:contain;border-radius:8px;" />
                      </div>`
                    : ''
                }
              </div>`;
            })
            .join('')}
        </div>
      </div>
    </section>`;
  }

  // 5. Image Gallery (ZERO captions below images, natural aspect ratio)
  if (layout === 'grid-gallery') {
    const gallery =
      s.galleryItems && s.galleryItems.length > 0
        ? s.galleryItems.slice(0, 3)
        : [{ url: photoUrl, caption: '' }];
    return `<section class="gs-slide" style="position:relative;display:flex;flex-direction:column;width:100%;aspect-ratio:16/9;background:${DEMO_DARK_BG};border-radius:14px;overflow:hidden;box-sizing:border-box;">
      <div style="background:${DEMO_DARK_BAND};padding:18px 32px;flex-shrink:0;">
        <h2 style="margin:0;font-size:24px;line-height:1.22;font-weight:700;color:#FFFFFF;">${escapeHtml(cleanTitle)}</h2>
      </div>
      <div style="flex:1;min-height:0;padding:18px 26px 24px;display:grid;grid-template-columns:repeat(${gallery.length},1fr);gap:14px;">
        ${gallery.map((g, idx) => renderNaturalImageHtml(g.url, `${cleanTitle} ${idx + 1}`, 'center')).join('')}
      </div>
    </section>`;
  }

  // 6. Big Stat / Key Metric (demo01 editorial callout)
  if (layout === 'big-stat') {
    return `<section class="gs-slide" style="position:relative;display:flex;flex-direction:column;width:100%;aspect-ratio:16/9;background:${DEMO_DARK_BG};border-radius:14px;overflow:hidden;box-sizing:border-box;">
      ${renderNaturalBackdropHtml(
        photoUrl,
        cleanTitle,
        'right',
        'linear-gradient(90deg, rgba(20,22,28,0.96) 0%, rgba(20,22,28,0.90) 48%, rgba(20,22,28,0.38) 74%, rgba(20,22,28,0.08) 100%)'
      )}
      <div style="position:relative;z-index:2;flex:1;display:flex;flex-direction:column;justify-content:center;padding:30px 40px;max-width:58%;gap:12px;">
        <h2 style="margin:0;font-size:26px;line-height:1.2;font-weight:700;color:#FFFFFF;">${escapeHtml(cleanTitle)}</h2>
        <div style="width:42px;height:3px;background:${DEMO_GOLD};border-radius:2px;"></div>
        <div style="display:flex;align-items:baseline;gap:24px;margin-top:4px;">
          <div>
            <div style="font-size:46px;font-weight:700;line-height:1;color:${DEMO_GOLD};">${escapeHtml(s.bigStatValue || '85%')}</div>
            <div style="font-size:13.5px;color:#E2E8F0;margin-top:4px;">${escapeHtml(s.bigStatLabel || '')}</div>
          </div>
          ${
            s.bigStatValue2
              ? `<div>
                  <div style="font-size:40px;font-weight:700;line-height:1;color:#FFFFFF;">${escapeHtml(s.bigStatValue2)}</div>
                  <div style="font-size:13px;color:#CBD5E1;margin-top:4px;">${escapeHtml(s.bigStatLabel2 || '')}</div>
                </div>`
              : ''
          }
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px;">
          ${s.bulletPoints
            .slice(0, 3)
            .map((bp) => `<div style="font-size:14px;line-height:1.5;color:#F1F5F9;">${escapeHtml(bp)}</div>`)
            .join('')}
        </div>
      </div>
    </section>`;
  }

  // 7. Quote / Key Takeaway (demo01 pages 11, 18)
  if (layout === 'quote-takeaway') {
    const quote = s.quoteText || s.bulletPoints[0] || cleanTitle;
    const subLines = s.bulletPoints.filter((b) => b !== quote).slice(0, 2);
    return `<section class="gs-slide" style="position:relative;display:flex;flex-direction:column;width:100%;aspect-ratio:16/9;background:${DEMO_DARK_BG};border-radius:14px;overflow:hidden;box-sizing:border-box;">
      ${renderNaturalBackdropHtml(
        photoUrl,
        cleanTitle,
        'right',
        'linear-gradient(90deg, rgba(20,22,28,0.96) 0%, rgba(20,22,28,0.88) 46%, rgba(20,22,28,0.40) 72%, rgba(20,22,28,0.08) 100%)'
      )}
      <div style="position:relative;z-index:2;flex:1;display:flex;flex-direction:column;justify-content:center;padding:34px 44px;max-width:60%;gap:12px;">
        <h2 style="margin:0;font-size:26px;line-height:1.22;font-weight:700;color:#FFFFFF;">${escapeHtml(cleanTitle)}</h2>
        <div style="width:42px;height:3px;background:${DEMO_GOLD};border-radius:2px;"></div>
        <div style="font-size:20px;line-height:1.45;font-weight:600;color:${DEMO_GOLD};">${escapeHtml(quote)}</div>
        ${subLines.map((line) => `<div style="font-size:14px;line-height:1.55;color:#F1F5F9;">${escapeHtml(line)}</div>`).join('')}
      </div>
    </section>`;
  }

  // 8. Visual Top + Bottom Cream Summary (demo01 page 17 / visual-top-bottom)
  if (layout === 'visual-top-bottom') {
    const points = (
      s.bulletPoints.length > 0 ? s.bulletPoints : [cleanTopic]
    ).slice(0, 3);
    return `<section class="gs-slide" style="position:relative;display:flex;flex-direction:column;width:100%;aspect-ratio:16/9;background:${DEMO_DARK_BG};border-radius:14px;overflow:hidden;box-sizing:border-box;">
      <div style="background:${DEMO_DARK_BAND};padding:16px 32px;flex-shrink:0;">
        <h2 style="margin:0;font-size:24px;line-height:1.22;font-weight:700;color:#FFFFFF;">${escapeHtml(cleanTitle)}</h2>
      </div>
      <div style="flex:1;min-height:0;padding:10px 24px;">
        ${renderNaturalImageHtml(photoUrl, cleanTitle, 'center')}
      </div>
      <div style="background:${DEMO_CREAM_BAND};padding:16px 30px;display:grid;grid-template-columns:repeat(${points.length},1fr);gap:16px;flex-shrink:0;">
        ${points
          .map((bp, i) => {
            const parsed = splitCardHeadingBody(bp, `ประเด็นที่ ${i + 1}`);
            return `<div>
              <div style="width:24px;height:3px;background:${DEMO_NAVY};border-radius:2px;margin-bottom:6px;"></div>
              <div style="font-size:14px;font-weight:700;color:${DEMO_NAVY};margin-bottom:3px;">${escapeHtml(parsed.heading)}</div>
              <div style="font-size:12.5px;line-height:1.45;color:${DEMO_INK};">${escapeHtml(parsed.body)}</div>
            </div>`;
          })
          .join('')}
      </div>
    </section>`;
  }

  // 9. Default Split Left/Right — Enlarged Centered Text Card + Proportional Framed Photo + SPU Logo
  const imageOnLeft = s.splitDirection === 'image-left';
  const bullets = (s.bulletPoints.length > 0 ? s.bulletPoints : [cleanTopic]).slice(0, 4);
  const kicker =
    s.slideRole === 'case-study'
      ? 'กรณีศึกษา'
      : s.slideRole === 'summary'
        ? 'สรุปประเด็นสำคัญ'
        : cleanTopic;

  const textCardHtml = `<div style="flex:1.2;background:#202636;border:1px solid rgba(255,255,255,0.16);border-top:4px solid ${DEMO_GOLD};border-radius:16px;padding:24px 28px;display:flex;flex-direction:column;justify-content:center;gap:12px;">
    <div style="font-size:13px;font-weight:800;color:${DEMO_GOLD};">${escapeHtml(kicker)}</div>
    <h2 style="margin:0;font-size:26px;line-height:1.22;font-weight:800;color:#FFFFFF;word-break:break-word;">${escapeHtml(cleanTitle)}</h2>
    <div style="width:44px;height:3.5px;background:${DEMO_GOLD};border-radius:2px;"></div>
    <div style="display:flex;flex-direction:column;gap:9px;margin-top:2px;">
      ${bullets
        .map((bp, idx) => {
          const item = splitNumberedItem(sanitizeStage6SlideCopy(bp), idx);
          return `<div style="display:flex;align-items:flex-start;gap:10px;">
            <span style="font-size:14px;font-weight:800;color:#161922;background:${DEMO_GOLD};border-radius:6px;padding:1px 7px;flex-shrink:0;">${escapeHtml(item.num)}</span>
            <span style="font-size:15.5px;font-weight:700;line-height:1.45;color:#F8FAFC;word-break:break-word;">${escapeHtml(item.text)}</span>
          </div>`;
        })
        .join('')}
    </div>
  </div>`;

  const imgFrameHtml = photoUrl
    ? `<div style="flex:0.8;height:84%;">${renderFramedImageHtml(photoUrl, cleanTitle)}</div>`
    : '';

  return `<section class="gs-slide" style="position:relative;display:flex;align-items:center;width:100%;aspect-ratio:16/9;background:${DEMO_DARK_BG};border-radius:14px;overflow:hidden;box-sizing:border-box;padding:48px 34px 26px;gap:22px;">
    ${spuBadge}
    ${imageOnLeft ? `${imgFrameHtml}${textCardHtml}` : `${textCardHtml}${imgFrameHtml}`}
  </section>`;
}

export function buildStage6HtmlEmbedCode(
  data: Stage6SlidesData,
  _theme: SlideThemeConfig,
  _courseLabel: string,
  singleSlideIndex?: number
): string {
  const deckBg = {
    url: data.designConfig?.backgroundImageUrl,
    credit: data.designConfig?.backgroundImageCredit,
    sourceUrl: data.designConfig?.backgroundImageSourceUrl,
  };

  // Ensure full-deck export always ends with the Image Sources slide
  const hasSourcesSlide = data.slides.some((s) => s.slideRole === 'image-sources');
  const fullSlides: SlideItem[] = hasSourcesSlide
    ? data.slides
    : [
        ...data.slides,
        {
          id: 'auto-image-sources',
          slideNumber: data.slides.length + 1,
          slideRole: 'image-sources',
          phase: 'Wrap-up & Q&A',
          sectionTag: 'แหล่งที่มาของภาพ',
          layout: 'hero-3cards',
          title: 'แหล่งที่มาของภาพ',
          bulletPoints: [],
          visualCue: '',
          speakerNotes: '',
          durationMinutes: 1,
          alignedSlo: '',
        },
      ];

  const targetSlides =
    typeof singleSlideIndex === 'number' && data.slides[singleSlideIndex]
      ? [data.slides[singleSlideIndex]]
      : fullSlides;
  const isDeck = targetSlides.length > 1;
  const cleanTopic = sanitizeSlideTeachingTopic(data.topicTitle);

  const slidesMarkup = targetSlides
    .map((s, i) => {
      const inner = renderSlideBodyForEmbed(s, fullSlides, cleanTopic, deckBg, {
        attributionSheetUrl: data.attributionSheetUrl,
        assetFolderUrl: data.assetFolderUrl,
      });
      return `<div class="gs-slide-wrap" data-idx="${i}" style="${isDeck && i !== 0 ? 'display:none;' : 'display:block;'}">${inner}</div>`;
    })
    .join('\n');

  const controlsMarkup = isDeck
    ? `<div style="display:flex;align-items:center;justify-content:space-between;margin-top:10px;font-size:13px;color:#334155;">
      <button type="button" id="gs-prev" style="padding:6px 14px;border-radius:8px;border:1px solid #CBD5E1;background:#FFFFFF;color:#0F172A;font-family:'Kanit',sans-serif;font-weight:600;cursor:pointer;">← หน้าก่อนหน้า</button>
      <span id="gs-counter" style="font-weight:600;">สไลด์ที่ 1 / ${targetSlides.length}</span>
      <button type="button" id="gs-next" style="padding:6px 14px;border-radius:8px;border:1px solid #1E3A8A;background:#1E3A8A;color:#FFFFFF;font-family:'Kanit',sans-serif;font-weight:600;cursor:pointer;">หน้าถัดไป →</button>
    </div>
    <script>
      (function(){
        var idx = 0, slides = document.querySelectorAll('.gs-slide-wrap'), counter = document.getElementById('gs-counter');
        function show(n){
          idx = Math.max(0, Math.min(slides.length - 1, n));
          slides.forEach(function(el, i){ el.style.display = i === idx ? 'block' : 'none'; });
          if (counter) counter.textContent = 'สไลด์ที่ ' + (idx + 1) + ' / ' + slides.length;
        }
        var prev = document.getElementById('gs-prev'), next = document.getElementById('gs-next');
        if (prev) prev.onclick = function(){ show(idx - 1); };
        if (next) next.onclick = function(){ show(idx + 1); };
      })();
    </script>`
    : '';

  return `<!-- Google Sites Embed Code · ${escapeHtml(cleanTopic)} -->
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Kanit:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
<div style="max-width:960px;margin:0 auto;font-family:'Kanit',sans-serif;">
  ${slidesMarkup}
  ${controlsMarkup}
</div>`;
}
