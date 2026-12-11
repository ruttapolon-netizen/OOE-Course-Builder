import {
  SLIDE_ROLE_LABELS,
  type SlideItem,
  type SlideLayoutType,
  type SlideThemeConfig,
  type Stage6SlidesData,
} from '../types/studio';
import { parseSlideVideoUrl } from './stage6MediaAttribution';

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
    description: 'หัวข้อหลักขนาดใหญ่ คำบรรยายสั้นๆ และภาพพื้นหลังหรือภาพประกอบด้านข้าง',
  },
  {
    number: 2,
    id: 'split-left-right',
    shortLabel: '2. Split L/R',
    label: '2. Split Left/Right (ภาพซ้าย - ข้อความขวา)',
    description: 'แบ่งครึ่ง 50/50 มีปุ่มกดสลับข้างภาพซ้ายหรือขวาได้',
  },
  {
    number: 3,
    id: 'hero-3cards',
    shortLabel: '3. 3-Col Cards',
    label: '3. 3-Column Cards (การ์ด 3 คอลัมน์)',
    description: 'แสดงประเด็นสำคัญ 3 หัวข้อ พร้อมไอคอนหรือภาพประกอบขนาดเล็กด้านบนการ์ด',
  },
  {
    number: 4,
    id: 'four-col-grid',
    shortLabel: '4. 4-Col Grid',
    label: '4. 4-Column Grid (ตาราง 4 ช่อง)',
    description: 'สำหรับเปรียบเทียบข้อมูล 4 มิติ หรือ 4 หมวดหมู่สั้นๆ',
  },
  {
    number: 5,
    id: 'timeline-steps',
    shortLabel: '5. Timeline',
    label: '5. Timeline / Process (เส้นทางขั้นตอน)',
    description: 'แสดงลำดับขั้นตอน 1-2-3-4 แบบแนวนอนพร้อมเส้นเชื่อมโยง',
  },
  {
    number: 6,
    id: 'big-stat',
    shortLabel: '6. Big Number',
    label: '6. Big Number / Stat Focus (ตัวเลขสถิติเด่น)',
    description: 'เน้นตัวเลขสำคัญขนาดใหญ่ 1-2 ค่า คู่กับคำอธิบายสั้นกระชับ',
  },
  {
    number: 7,
    id: 'grid-gallery',
    shortLabel: '7. Gallery',
    label: '7. Image Gallery + Caption (แกลเลอรีภาพประกอบ)',
    description: 'จัดวางภาพประกอบ 2-3 ภาพพร้อมคำอธิบายใต้ภาพอย่างเป็นระเบียบ',
  },
  {
    number: 8,
    id: 'comparison-table',
    shortLabel: '8. Comparison',
    label: '8. Comparison Table / Pros & Cons (เปรียบเทียบ 2 ฝั่ง)',
    description: 'แบ่ง 2 คอลัมน์เพื่อเปรียบเทียบข้อดี-ข้อเสีย หรือก่อน-หลัง',
  },
  {
    number: 9,
    id: 'quote-takeaway',
    shortLabel: '9. Quote',
    label: '9. Quote / Key Takeaway (คำคมหรือข้อสรุปสำคัญ)',
    description: 'เน้นข้อความสรุปใจความสำคัญตรงกลางสไลด์พร้อมกรอบตกแต่ง',
  },
  {
    number: 10,
    id: 'visual-top-bottom',
    shortLabel: '10. Visual Top',
    label: '10. Visual Top + Text Bottom (ภาพบน - สรุปล่าง)',
    description: 'ภาพประกอบแนวนอนขนาดใหญ่ด้านบน และแบ่งสรุปข้อความ 2-3 จุดด้านล่าง',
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

export function buildStage6TextStructure(
  data: Stage6SlidesData,
  courseLabel: string,
  singleSlideIndex?: number
): string {
  const targetSlides =
    typeof singleSlideIndex === 'number' && data.slides[singleSlideIndex]
      ? [data.slides[singleSlideIndex]]
      : data.slides;

  const headerLines = [
    `# ${data.topicTitle} (${data.weekLabel})`,
    `รายวิชา: ${courseLabel || '-'} | จำนวนสไลด์ที่ส่งออก: ${targetSlides.length} หน้า (จากทั้งหมด ${data.slides.length} หน้า)`,
    '',
  ];

  const blocks = targetSlides.map((s) => {
    const roleLabel = s.slideRole ? SLIDE_ROLE_LABELS[s.slideRole] : s.sectionTag;
    const lines = [
      `---`,
      `## สไลด์ที่ ${s.slideNumber}: ${s.title}`,
      `- บทบาท: ${roleLabel} | เลย์เอาต์: ${getStage6LayoutLabel(s.layout)}${s.layout === 'split-left-right' ? ` (${s.splitDirection === 'image-right' ? 'ข้อความซ้าย-ภาพขวา' : 'ภาพซ้าย-ข้อความขวา'})` : ''}`,
    ];
    if (s.subtitle) {
      lines.push(`- คำบรรยายรอง: ${s.subtitle}`);
    }
    if (s.layout === 'big-stat') {
      lines.push(`- สถิติหลัก 1: ${s.bigStatValue || '85%'} — ${s.bigStatLabel || ''}`);
      if (s.bigStatValue2) {
        lines.push(`- สถิติหลัก 2: ${s.bigStatValue2} — ${s.bigStatLabel2 || ''}`);
      }
    }
    if (s.layout === 'quote-takeaway') {
      lines.push(`- ข้อสรุปสำคัญ / คำคม: "${s.quoteText || s.bulletPoints[0] || s.title}"`);
      if (s.quoteAuthor) lines.push(`- ที่มา / ผู้สรุป: ${s.quoteAuthor}`);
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
    if (s.imageCaption) lines.push(`- คำบรรยายภาพ: ${s.imageCaption}`);
    if (s.imageCredit) lines.push(`- แหล่งที่มาภาพ: ${s.imageCredit}${s.imageLicense ? ` (${s.imageLicense})` : ''}`);
    if (s.videoUrl) {
      lines.push(
        `- วิดีโอประกอบเนื้อหา: ${s.videoTitle || 'วิดีโอประกอบ'} — ${s.videoDriveLink || s.videoUrl}${s.videoCredit ? ` (แหล่งที่มา: ${s.videoCredit})` : ''}`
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

function renderEmbedImageHtml(
  url: string | undefined,
  caption: string | undefined,
  fallbackText: string,
  surfaceBg: string,
  borderColor: string,
  mutedColor: string,
  video?: {
    videoUrl?: string;
    videoTitle?: string;
    videoStartTime?: string;
    mediaDisplayMode?: 'image' | 'video';
  }
): string {
  const parsedVideo = video?.videoUrl
    ? parseSlideVideoUrl(video.videoUrl, video.videoStartTime)
    : null;
  const preferVideo = Boolean(parsedVideo) && (video?.mediaDisplayMode === 'video' || !url);

  if (preferVideo && parsedVideo) {
    const playerInner = parsedVideo.embedUrl
      ? `<iframe src="${escapeHtml(parsedVideo.embedUrl)}" title="${escapeHtml(video?.videoTitle || caption || 'Video')}" style="width:100%;flex:1;min-height:0;border:0;" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`
      : parsedVideo.directVideoUrl && !parsedVideo.directVideoUrl.startsWith('blob:')
        ? `<video src="${escapeHtml(parsedVideo.directVideoUrl)}" controls style="width:100%;flex:1;min-height:0;background:#000;object-fit:contain;"></video>`
        : `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;text-align:center;background:#0F172A;color:#F8FAFC;"><div style="font-size:13px;font-weight:700;margin-bottom:6px;">▶ ${escapeHtml(video?.videoTitle || 'วิดีโอประกอบเนื้อหา')}</div><a href="${escapeHtml(parsedVideo.originalUrl)}" target="_blank" rel="noopener noreferrer" style="color:#38BDF8;font-size:12px;">เปิดชมวิดีโอ</a></div>`;
    return `<div style="width:100%;height:100%;border-radius:12px;overflow:hidden;border:1px solid ${borderColor};display:flex;flex-direction:column;background:#0F172A;">
      ${playerInner}
      <div style="padding:6px 10px;font-size:11px;color:${mutedColor};background:${surfaceBg};border-top:1px solid ${borderColor};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">▶ ${escapeHtml(video?.videoTitle || parsedVideo.providerLabel)}</div>
    </div>`;
  }

  if (url) {
    return `<div style="width:100%;height:100%;border-radius:12px;overflow:hidden;border:1px solid ${borderColor};display:flex;flex-direction:column;background:${surfaceBg};">
      <img src="${escapeHtml(url)}" alt="${escapeHtml(caption || fallbackText)}" referrerpolicy="no-referrer" style="width:100%;flex:1;min-height:0;object-fit:cover;display:block;" />
      ${caption ? `<div style="padding:6px 10px;font-size:11px;color:${mutedColor};border-top:1px solid ${borderColor};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(caption)}</div>` : ''}
    </div>`;
  }
  return `<div style="width:100%;height:100%;border-radius:12px;border:1px dashed ${borderColor};background:${surfaceBg};display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;text-align:center;color:${mutedColor};">
    <div style="font-size:12px;font-weight:600;margin-bottom:4px;">พื้นที่ภาพประกอบ / วิดีโอ 16:9</div>
    <div style="font-size:11px;line-height:1.4;">${escapeHtml(fallbackText)}</div>
  </div>`;
}

function renderSlideBodyForEmbed(
  s: SlideItem,
  theme: SlideThemeConfig,
  courseLabel: string,
  weekLabel: string,
  totalSlides: number,
  deckBg?: {
    url?: string;
    overlayOpacity?: number;
    overlayTone?: 'light' | 'dark';
  }
): string {
  const effectiveBgUrl = (s.backgroundImageUrl ?? deckBg?.url ?? '').trim();
  const hasBgImage = Boolean(effectiveBgUrl);
  const bgOverlayOpacity = Math.min(
    95,
    Math.max(0, s.backgroundOverlayOpacity ?? deckBg?.overlayOpacity ?? 72)
  );
  const bgOverlayTone: 'light' | 'dark' =
    s.backgroundOverlayTone ??
    deckBg?.overlayTone ??
    (theme.presetId === 'premium-dark' ? 'dark' : 'light');

  const isDark = hasBgImage ? bgOverlayTone === 'dark' : theme.presetId === 'premium-dark';
  const isPastel = theme.presetId === 'pastel-tri';
  const bg = theme.bgHex || (isDark ? '#0F172A' : '#FFFFFF');
  const surface = hasBgImage
    ? isDark
      ? 'rgba(30,41,59,0.88)'
      : 'rgba(255,255,255,0.88)'
    : theme.surfaceHex || (isDark ? '#1E293B' : '#F8FAFC');
  const text = isDark ? '#F8FAFC' : theme.textHex || '#0F172A';
  const primary = isDark ? '#38BDF8' : theme.primaryHex || '#0F766E';
  const accent = isDark ? '#38BDF8' : theme.accentHex || '#0284C7';
  const muted = isDark ? '#CBD5E1' : '#64748B';
  const border = isDark ? '#334155' : '#E2E8F0';
  const roleLabel = s.slideRole ? SLIDE_ROLE_LABELS[s.slideRole] : s.sectionTag;
  const layout = s.layout || 'split-left-right';

  const pastelCardStyles = [
    { bg: '#E0F2FE', border: '#7DD3FC', accent: '#0284C7' },
    { bg: '#D1FAE5', border: '#6EE7B7', accent: '#059669' },
    { bg: '#FCE7F3', border: '#F9A8D4', accent: '#DB2777' },
    { bg: '#FEF3C7', border: '#FCD34D', accent: '#D97706' },
  ];

  const headerHtml = `<div style="padding:16px 26px 12px;border-bottom:1px solid ${border};display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-shrink:0;background:${hasBgImage ? (isDark ? 'rgba(15,23,42,0.84)' : 'rgba(255,255,255,0.86)') : isDark ? '#111C33' : surface};">
    <div style="min-width:0;">
      <div style="font-size:11px;font-weight:600;color:${accent};margin-bottom:2px;">${escapeHtml(roleLabel)} · ${escapeHtml(s.alignedSlo || weekLabel)}</div>
      <h2 style="margin:0;font-size:21px;line-height:1.25;font-weight:700;color:${isDark ? '#FFFFFF' : primary};">${escapeHtml(s.title)}</h2>
    </div>
    <div style="font-size:11px;color:${muted};white-space:nowrap;">${escapeHtml(weekLabel)}</div>
  </div>`;

  const footerHtml = `<div style="padding:8px 26px;border-top:1px solid ${border};display:flex;align-items:center;justify-content:space-between;font-size:11px;color:${muted};flex-shrink:0;background:${hasBgImage ? (isDark ? 'rgba(11,18,32,0.86)' : 'rgba(255,255,255,0.86)') : isDark ? '#0B1220' : bg};">
    <span>${escapeHtml(courseLabel ? `${courseLabel} · ` : '')}${escapeHtml(roleLabel)}</span>
    <span style="font-weight:600;color:${isDark ? '#E2E8F0' : text};">${s.slideNumber} / ${totalSlides}</span>
  </div>`;

  let bodyInner = '';

  if (layout === 'title-hero' || layout === 'title') {
    const heroBg = hasBgImage
      ? 'transparent'
      : isDark
        ? 'linear-gradient(135deg,#0F172A 0%,#1E293B 100%)'
        : isPastel
          ? 'linear-gradient(120deg,#E0F2FE 0%,#D1FAE5 55%,#FCE7F3 100%)'
          : `linear-gradient(135deg,${surface} 0%,${bg} 100%)`;
    const hasHeroMedia = Boolean(s.imageUrl || s.videoUrl);
    bodyInner = `<div style="flex:1;min-height:0;display:grid;grid-template-columns:${hasHeroMedia ? '1.15fr 0.85fr' : '1fr'};gap:24px;align-items:center;padding:34px 36px;background:${heroBg};">
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div style="font-size:13px;font-weight:600;color:${accent};">${escapeHtml(courseLabel || weekLabel)} · ${escapeHtml(roleLabel)}</div>
        <h1 style="margin:0;font-size:34px;line-height:1.2;font-weight:700;color:${isDark ? '#FFFFFF' : '#0F172A'};">${escapeHtml(s.title)}</h1>
        <p style="margin:0;font-size:16px;line-height:1.5;color:${isDark ? '#CBD5E1' : '#334155'};">${escapeHtml(s.subtitle || s.bulletPoints[0] || s.imageCaption || '')}</p>
        ${s.bulletPoints.length > 1 ? `<ul style="margin:4px 0 0;padding-left:18px;font-size:14px;line-height:1.55;color:${isDark ? '#E2E8F0' : '#334155'};">${s.bulletPoints.slice(0, 3).map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}
      </div>
      ${hasHeroMedia ? `<div style="height:100%;max-height:310px;">${renderEmbedImageHtml(s.imageUrl, s.imageCaption, s.visualCue, surface, border, muted, s)}</div>` : ''}
    </div>${footerHtml}`;
  } else if (layout === 'split-left-right' || layout === 'two-column' || layout === 'split-screen') {
    const imgRight = s.splitDirection === 'image-right';
    const imgCol = `<div style="height:100%;min-height:0;">${renderEmbedImageHtml(s.imageUrl, s.imageCaption, s.aiImagePrompt || s.visualCue, surface, border, muted, s)}</div>`;
    const txtCol = `<div style="height:100%;border-radius:12px;border:1px solid ${border};background:${isDark ? '#1E293B' : '#FFFFFF'};padding:20px;display:flex;flex-direction:column;justify-content:center;gap:10px;box-sizing:border-box;">
      <ul style="margin:0;padding-left:20px;font-size:15px;line-height:1.65;color:${text};">
        ${(s.bulletPoints.length ? s.bulletPoints : [s.title]).slice(0, 5).map((b) => `<li style="margin-bottom:8px;">${escapeHtml(b)}</li>`).join('')}
      </ul>
    </div>`;
    bodyInner = `${headerHtml}<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:20px;padding:20px 26px;">
      ${imgRight ? `${txtCol}${imgCol}` : `${imgCol}${txtCol}`}
    </div>${footerHtml}`;
  } else if (layout === 'hero-3cards' || layout === 'card-grid') {
    const items = (s.bulletPoints.length ? s.bulletPoints : ['ประเด็นที่ 1', 'ประเด็นที่ 2', 'ประเด็นที่ 3']).slice(0, 3);
    bodyInner = `${headerHtml}<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(3,1fr);gap:16px;padding:22px 26px;align-items:stretch;">
      ${items
        .map((bp, i) => {
          const parsed = splitCardHeadingBody(bp, `ประเด็นที่ ${i + 1}`);
          const p = pastelCardStyles[i % 3];
          const cardBg = isPastel ? p.bg : surface;
          const cardBorder = isPastel ? p.border : border;
          const badgeBg = isPastel ? p.accent : primary;
          return `<div style="border-radius:12px;border:1px solid ${cardBorder};background:${cardBg};padding:18px;display:flex;flex-direction:column;gap:8px;">
            <div style="width:28px;height:28px;border-radius:8px;background:${badgeBg};color:${isDark ? '#0F172A' : '#FFFFFF'};font-weight:700;font-size:13px;display:flex;align-items:center;justify-content:center;">0${i + 1}</div>
            <div style="font-size:15px;font-weight:700;color:${isPastel ? p.accent : isDark ? '#FFFFFF' : primary};">${escapeHtml(parsed.heading)}</div>
            <div style="font-size:13.5px;line-height:1.5;color:${text};">${escapeHtml(parsed.body)}</div>
          </div>`;
        })
        .join('')}
    </div>${footerHtml}`;
  } else if (layout === 'four-col-grid') {
    const items = [...s.bulletPoints.slice(0, 4)];
    while (items.length < 4) items.push(`มิติที่ ${items.length + 1}: ระบุรายละเอียดสั้นๆ`);
    bodyInner = `${headerHtml}<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(4,1fr);gap:12px;padding:22px 26px;align-items:stretch;">
      ${items
        .map((bp, i) => {
          const parsed = splitCardHeadingBody(bp, `มิติที่ ${i + 1}`);
          const p = pastelCardStyles[i % 4];
          return `<div style="border-radius:12px;border:1px solid ${isPastel ? p.border : border};background:${isPastel ? p.bg : surface};padding:14px;display:flex;flex-direction:column;gap:6px;">
            <div style="font-size:11px;font-weight:700;color:${isPastel ? p.accent : accent};">0${i + 1}</div>
            <div style="font-size:14px;font-weight:700;color:${isDark ? '#FFFFFF' : '#0F172A'};">${escapeHtml(parsed.heading)}</div>
            <div style="font-size:12.5px;line-height:1.45;color:${text};">${escapeHtml(parsed.body)}</div>
          </div>`;
        })
        .join('')}
    </div>${footerHtml}`;
  } else if (layout === 'timeline-steps' || layout === 'process-steps') {
    const steps = [...s.bulletPoints.slice(0, 4)];
    while (steps.length < 4) steps.push(`ขั้นที่ ${steps.length + 1}: สรุปขั้นตอนการปฏิบัติ`);
    bodyInner = `${headerHtml}<div style="flex:1;min-height:0;padding:24px 26px;display:flex;flex-direction:column;justify-content:center;">
      <div style="display:grid;grid-template-columns:repeat(${steps.length},1fr);gap:14px;position:relative;">
        ${steps
          .map((st, i) => {
            const parsed = splitCardHeadingBody(st, `ขั้นที่ ${i + 1}`);
            const p = pastelCardStyles[i % 4];
            return `<div style="display:flex;flex-direction:column;align-items:center;gap:10px;">
              <div style="width:36px;height:36px;border-radius:50%;background:${isPastel ? p.accent : primary};color:${isDark ? '#0F172A' : '#FFFFFF'};font-weight:700;font-size:14px;display:flex;align-items:center;justify-content:center;">0${i + 1}</div>
              <div style="width:100%;flex:1;border-radius:12px;border:1px solid ${isPastel ? p.border : border};background:${isPastel ? p.bg : surface};padding:14px;box-sizing:border-box;">
                <div style="font-size:13.5px;font-weight:700;color:${isDark ? '#FFFFFF' : primary};margin-bottom:4px;">${escapeHtml(parsed.heading)}</div>
                <div style="font-size:12.5px;line-height:1.45;color:${text};">${escapeHtml(parsed.body)}</div>
              </div>
            </div>`;
          })
          .join('')}
      </div>
    </div>${footerHtml}`;
  } else if (layout === 'big-stat') {
    const hasSecond = Boolean(s.bigStatValue2?.trim());
    bodyInner = `${headerHtml}<div style="flex:1;min-height:0;display:grid;grid-template-columns:1.1fr 0.9fr;gap:20px;padding:22px 26px;align-items:center;">
      <div style="display:grid;grid-template-columns:${hasSecond ? '1fr 1fr' : '1fr'};gap:14px;">
        <div style="border-radius:14px;background:${isDark ? '#1E293B' : primary};color:#FFFFFF;padding:24px;text-align:center;border:1px solid ${border};">
          <div style="font-size:44px;font-weight:700;line-height:1;color:${isDark ? '#38BDF8' : '#FFFFFF'};">${escapeHtml(s.bigStatValue || '85%')}</div>
          <div style="font-size:13.5px;margin-top:8px;opacity:0.92;">${escapeHtml(s.bigStatLabel || 'ตัวชี้วัดสำคัญประจำบทเรียน')}</div>
        </div>
        ${
          hasSecond
            ? `<div style="border-radius:14px;background:${isPastel ? '#D1FAE5' : surface};color:${text};padding:24px;text-align:center;border:1px solid ${border};">
                <div style="font-size:44px;font-weight:700;line-height:1;color:${accent};">${escapeHtml(s.bigStatValue2 || '')}</div>
                <div style="font-size:13.5px;margin-top:8px;color:${muted};">${escapeHtml(s.bigStatLabel2 || 'ตัวเลขเปรียบเทียบ')}</div>
              </div>`
            : ''
        }
      </div>
      <div style="border-radius:12px;border:1px solid ${border};background:${surface};padding:18px;">
        <ul style="margin:0;padding-left:18px;font-size:14.5px;line-height:1.6;color:${text};">
          ${(s.bulletPoints.length ? s.bulletPoints : [s.visualCue]).slice(0, 4).map((b) => `<li style="margin-bottom:6px;">${escapeHtml(b)}</li>`).join('')}
        </ul>
      </div>
    </div>${footerHtml}`;
  } else if (layout === 'grid-gallery') {
    const gallery =
      s.galleryItems && s.galleryItems.length > 0
        ? s.galleryItems.slice(0, 3)
        : [
            { url: s.imageUrl, caption: s.imageCaption || s.bulletPoints[0] || 'ภาพประกอบที่ 1' },
            { url: undefined, caption: s.bulletPoints[1] || 'ภาพประกอบที่ 2' },
            { url: undefined, caption: s.bulletPoints[2] || 'ภาพประกอบที่ 3' },
          ];
    bodyInner = `${headerHtml}<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${gallery.length},1fr);gap:14px;padding:20px 26px;">
      ${gallery
        .map((g, i) =>
          renderEmbedImageHtml(
            g.url,
            g.caption,
            `ภาพที่ ${i + 1}: ${g.caption}`,
            isPastel ? pastelCardStyles[i % 3].bg : surface,
            border,
            muted
          )
        )
        .join('')}
    </div>${footerHtml}`;
  } else if (layout === 'comparison-table') {
    const isQa = s.slideRole === 'questions';
    const leftHeader =
      s.tableHeaders?.[0] || (isQa ? 'คำถามท้ายบท (Questions)' : 'ข้อดี / จุดแข็ง (Pros)');
    const rightHeader =
      s.tableHeaders?.[1] || (isQa ? 'คำตอบ / เฉลย (Answers)' : 'ข้อควรระวัง / ข้อจำกัด (Cons)');
    const rows =
      s.tableRows && s.tableRows.length > 0
        ? s.tableRows
        : [
            [
              s.bulletPoints[0] || (isQa ? 'คำถามข้อที่ 1' : 'ประเด็นเปรียบเทียบฝั่งซ้าย 1'),
              s.bulletPoints[1] || (isQa ? 'แนวคำตอบข้อที่ 1' : 'ประเด็นเปรียบเทียบฝั่งขวา 1'),
            ],
            [
              s.bulletPoints[2] || (isQa ? 'คำถามข้อที่ 2' : 'ประเด็นเปรียบเทียบฝั่งซ้าย 2'),
              s.bulletPoints[3] || (isQa ? 'แนวคำตอบข้อที่ 2' : 'ประเด็นเปรียบเทียบฝั่งขวา 2'),
            ],
          ];
    const leftBorder = isQa ? (isDark ? '#0284C7' : '#7DD3FC') : isDark ? '#065F46' : '#A7F3D0';
    const leftBg = isQa ? (isDark ? '#0C2D48' : '#F0F9FF') : isDark ? '#064E3B' : '#ECFDF5';
    const leftTitle = isQa ? (isDark ? '#7DD3FC' : '#0369A1') : isDark ? '#6EE7B7' : '#047857';
    const rightBorder = isQa ? (isDark ? '#059669' : '#6EE7B7') : isDark ? '#9D174D' : '#FBCFE8';
    const rightBg = isQa ? (isDark ? '#064E3B' : '#ECFDF5') : isDark ? '#4C1D3D' : '#FDF2F8';
    const rightTitle = isQa ? (isDark ? '#6EE7B7' : '#047857') : isDark ? '#F9A8D4' : '#BE185D';

    bodyInner = `${headerHtml}<div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:18px;padding:20px 26px;">
      <div style="border-radius:12px;border:1px solid ${leftBorder};background:${leftBg};padding:18px;">
        <div style="font-size:15px;font-weight:700;color:${leftTitle};margin-bottom:10px;">${escapeHtml(leftHeader)}</div>
        <ul style="margin:0;padding-left:${isQa ? '0' : '18px'};list-style:${isQa ? 'none' : 'disc'};font-size:13.5px;line-height:1.58;color:${isDark ? '#F0F9FF' : '#0F172A'};">
          ${rows.map((r, rIdx) => `<li style="margin-bottom:8px;">${isQa ? `<strong style="color:${leftTitle};">Q${rIdx + 1}:</strong> ` : ''}${escapeHtml(r[0] || '')}</li>`).join('')}
        </ul>
      </div>
      <div style="border-radius:12px;border:1px solid ${rightBorder};background:${rightBg};padding:18px;">
        <div style="font-size:15px;font-weight:700;color:${rightTitle};margin-bottom:10px;">${escapeHtml(rightHeader)}</div>
        <ul style="margin:0;padding-left:${isQa ? '0' : '18px'};list-style:${isQa ? 'none' : 'disc'};font-size:13.5px;line-height:1.58;color:${isDark ? '#ECFDF5' : '#0F172A'};">
          ${rows.map((r, rIdx) => `<li style="margin-bottom:8px;">${isQa ? `<strong style="color:${rightTitle};">A${rIdx + 1}:</strong> ` : ''}${escapeHtml(r[1] || r[r.length - 1] || '')}</li>`).join('')}
        </ul>
      </div>
    </div>${footerHtml}`;
  } else if (layout === 'quote-takeaway') {
    const quote = s.quoteText || s.bulletPoints[0] || s.title;
    const author = s.quoteAuthor || `${roleLabel} · ${weekLabel}`;
    bodyInner = `${headerHtml}<div style="flex:1;min-height:0;padding:26px 42px;display:flex;align-items:center;justify-content:center;">
      <div style="width:100%;max-width:740px;border-radius:16px;border:1px solid ${isPastel ? '#7DD3FC' : border};background:${isPastel ? 'linear-gradient(120deg,#E0F2FE 0%,#D1FAE5 55%,#FCE7F3 100%)' : surface};padding:30px 34px;text-align:center;">
        <div style="font-size:40px;line-height:0.8;color:${accent};font-weight:700;margin-bottom:10px;">“</div>
        <div style="font-size:22px;line-height:1.45;font-weight:600;color:${isDark ? '#FFFFFF' : '#0F172A'};">${escapeHtml(quote)}</div>
        <div style="margin-top:14px;font-size:13px;font-weight:500;color:${muted};">— ${escapeHtml(author)}</div>
      </div>
    </div>${footerHtml}`;
  } else {
    // 10. visual-top-bottom (and any fallback)
    const points = (s.bulletPoints.length ? s.bulletPoints : ['ประเด็นสรุปที่ 1', 'ประเด็นสรุปที่ 2', 'ประเด็นสรุปที่ 3']).slice(0, 3);
    bodyInner = `${headerHtml}<div style="flex:1;min-height:0;padding:16px 26px;display:flex;flex-direction:column;gap:14px;">
      <div style="height:56%;min-height:0;">
        ${renderEmbedImageHtml(s.imageUrl, s.imageCaption, s.aiImagePrompt || s.visualCue, surface, border, muted, s)}
      </div>
      <div style="flex:1;display:grid;grid-template-columns:repeat(${points.length},1fr);gap:12px;">
        ${points
          .map((bp, i) => {
            const p = pastelCardStyles[i % 3];
            return `<div style="border-radius:10px;border:1px solid ${isPastel ? p.border : border};background:${isPastel ? p.bg : surface};padding:12px;font-size:13px;line-height:1.45;color:${text};">
              <strong style="color:${isPastel ? p.accent : primary};display:block;margin-bottom:3px;">จุดเน้นที่ ${i + 1}</strong>
              ${escapeHtml(bp)}
            </div>`;
          })
          .join('')}
      </div>
    </div>${footerHtml}`;
  }

  const bgLayerHtml = hasBgImage
    ? `<img src="${escapeHtml(effectiveBgUrl)}" alt="Slide background" referrerpolicy="no-referrer" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;z-index:0;" />${
        bgOverlayOpacity > 0
          ? `<div style="position:absolute;inset:0;pointer-events:none;z-index:0;background:${
              bgOverlayTone === 'dark'
                ? `rgba(15,23,42,${(bgOverlayOpacity / 100).toFixed(2)})`
                : `rgba(255,255,255,${(bgOverlayOpacity / 100).toFixed(2)})`
            };"></div>`
          : ''
      }`
    : '';

  return `<section class="gs-slide" style="position:relative;display:flex;flex-direction:column;width:100%;aspect-ratio:16/9;background:${bg};color:${text};border-radius:14px;overflow:hidden;border:1px solid ${border};box-sizing:border-box;">
    ${bgLayerHtml}
    <div style="position:relative;z-index:1;display:flex;flex-direction:column;width:100%;height:100%;min-height:0;">
      ${bodyInner}
    </div>
  </section>`;
}

export function buildStage6HtmlEmbedCode(
  data: Stage6SlidesData,
  theme: SlideThemeConfig,
  courseLabel: string,
  singleSlideIndex?: number
): string {
  const targetSlides =
    typeof singleSlideIndex === 'number' && data.slides[singleSlideIndex]
      ? [data.slides[singleSlideIndex]]
      : data.slides;
  const isDeck = targetSlides.length > 1;
  const isDark = theme.presetId === 'premium-dark';
  const deckBg = {
    url: data.designConfig?.backgroundImageUrl,
    overlayOpacity: data.designConfig?.backgroundOverlayOpacity,
    overlayTone: data.designConfig?.backgroundOverlayTone,
  };

  const slidesMarkup = targetSlides
    .map((s, i) => {
      const inner = renderSlideBodyForEmbed(
        s,
        theme,
        courseLabel,
        data.weekLabel,
        data.slides.length,
        deckBg
      );
      return `<div class="gs-slide-wrap" data-idx="${i}" style="${isDeck && i !== 0 ? 'display:none;' : 'display:block;'}">${inner}</div>`;
    })
    .join('\n');

  const controlsMarkup = isDeck
    ? `<div style="display:flex;align-items:center;justify-content:space-between;margin-top:10px;font-size:13px;color:${isDark ? '#E2E8F0' : '#334155'};">
      <button type="button" id="gs-prev" style="padding:6px 14px;border-radius:8px;border:1px solid #CBD5E1;background:#FFFFFF;color:#0F172A;font-family:'Kanit',sans-serif;font-weight:600;cursor:pointer;">← หน้าก่อนหน้า</button>
      <span id="gs-counter" style="font-weight:600;">สไลด์ที่ 1 / ${targetSlides.length}</span>
      <button type="button" id="gs-next" style="padding:6px 14px;border-radius:8px;border:1px solid #0284C7;background:#0284C7;color:#FFFFFF;font-family:'Kanit',sans-serif;font-weight:600;cursor:pointer;">หน้าถัดไป →</button>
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

  return `<!-- Google Sites Embed Code · ${escapeHtml(data.topicTitle)} (${escapeHtml(data.weekLabel)}) -->
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Kanit:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
<div style="max-width:960px;margin:0 auto;font-family:'Kanit',sans-serif;">
  ${slidesMarkup}
  ${controlsMarkup}
</div>`;
}
