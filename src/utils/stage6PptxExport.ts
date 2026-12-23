import PptxGenJS from 'pptxgenjs';
import type { Stage6SlidesData } from '../types/studio';
import {
  collectSlideImageSources,
  hasSparseCardText,
  sanitizeSlideTeachingTopic,
} from '../components/Stage6Canvas10Layouts';
import { normalizeThaiDigits } from './thaiTypography';
import { getSpuLogoPngDataUrl } from './stage6SpuLogo';
import { sanitizeStage6SlideCopy } from './stage6ExportAudit';
import {
  renderStage6BackgroundToDataUrl,
  resolveEffectiveSlideBackground,
  type ResolvedSlideVisualStyle,
} from './stage6Backgrounds';

function stripHash(hex?: string, fallback = '181C26'): string {
  const clean = (hex || '').replace('#', '').trim().toUpperCase();
  return /^[0-9A-F]{6}$/.test(clean) ? clean : fallback;
}

// Crisp editorial palette with strong readability for PowerPoint & Google Slides
const DEMO_DARK_BG = '181C26';
const DEMO_DARK_BAND = '161922';
const DEMO_CARD_DARK = '202636';
const DEMO_FRAME_DARK = '12151E';
const DEMO_CREAM = 'FBF5EA';
const DEMO_GOLD = 'F2C96B';
const DEMO_NAVY = '1E3A8A';
const DEMO_INK = '111827';
const DEMO_MUTED_LIGHT = 'E2E8F0';
const DEMO_MUTED_DARK = '475569';

/**
 * Converts WebP/AVIF or unknown raster formats into universally supported JPEG/PNG
 * via an offscreen canvas so PowerPoint & Google Slides NEVER display broken-image errors.
 */
async function normalizeDataUrlForPptx(dataUrl: string): Promise<string | null> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  // Standard JPEG & PNG are natively supported by PptxGenJS, PowerPoint, and Google Slides
  if (/^data:image\/(?:png|jpeg|jpg);base64,/i.test(dataUrl)) {
    return dataUrl;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxW = 1400;
        const maxH = 900;
        const natW = img.naturalWidth || 1280;
        const natH = img.naturalHeight || 720;
        const scale = Math.min(1, maxW / natW, maxH / natH);
        const w = Math.max(1, Math.round(natW * scale));
        const h = Math.max(1, Math.round(natH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

async function resolveSlideImageDataUrl(imageUrl: string | undefined): Promise<string | null> {
  if (!imageUrl) return null;
  if (imageUrl.startsWith('data:image/svg+xml')) {
    const { rasterizeSvgDataUrlToPng } = await import('./stage6MediaAttribution');
    return rasterizeSvgDataUrlToPng(imageUrl, 1280, 720);
  }
  if (imageUrl.startsWith('data:image/')) {
    return normalizeDataUrlForPptx(imageUrl);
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
    if (typeof json.dataUrl === 'string' && json.dataUrl.startsWith('data:image/')) {
      return normalizeDataUrlForPptx(json.dataUrl);
    }
    return null;
  } catch {
    return null;
  }
}

function getImageDimensionsFromDataUrl(
  dataUrl: string
): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve({ w: img.naturalWidth, h: img.naturalHeight });
      } else {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/**
 * Fits an image strictly inside a bounding box while preserving its exact natural aspect ratio
 * (equivalent to CSS `object-fit: contain`) — zero stretching, zero distortion, zero cropping.
 */
function computeContainRect(
  box: { x: number; y: number; w: number; h: number },
  natural?: { w: number; h: number } | null,
  align: 'center' | 'right' | 'left' = 'center'
): { x: number; y: number; w: number; h: number } {
  if (!natural || natural.w <= 0 || natural.h <= 0) {
    return box;
  }
  const boxRatio = box.w / box.h;
  const imgRatio = natural.w / natural.h;
  let drawW = box.w;
  let drawH = box.h;
  if (imgRatio > boxRatio) {
    drawW = box.w;
    drawH = box.w / imgRatio;
  } else {
    drawH = box.h;
    drawW = box.h * imgRatio;
  }
  const drawY = box.y + (box.h - drawH) / 2;
  let drawX = box.x + (box.w - drawW) / 2;
  if (align === 'right') drawX = box.x + (box.w - drawW);
  if (align === 'left') drawX = box.x;
  return { x: drawX, y: drawY, w: drawW, h: drawH };
}

function splitCardHeadingBody(
  raw: string,
  fallbackHeading: string,
  isOutcomes = false
): { heading: string; body: string } {
  const clean = normalizeThaiDigits(sanitizeStage6SlideCopy(raw || '', isOutcomes)).trim();
  const sepMatch = clean.match(/^([^:：]{2,42})[:：]\s*(.+)$/);
  if (sepMatch) {
    return {
      heading: sepMatch[1].trim(),
      body: sepMatch[2].trim(),
    };
  }
  return {
    heading: isOutcomes ? '' : fallbackHeading,
    body: clean || fallbackHeading,
  };
}

function splitNumberedItem(raw: string, index: number): { num: string; text: string } {
  const clean = normalizeThaiDigits(sanitizeStage6SlideCopy(raw || '')).trim();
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

export async function buildStage6DemoPptxBlob(
  data: Stage6SlidesData,
  _courseCode: string,
  _courseTitle: string,
  onProgress?: (percent: number, statusText: string) => void
): Promise<Blob> {
  const FONT = data.designConfig?.theme?.fontFamily || 'Kanit';
  const cleanTopic = normalizeThaiDigits(sanitizeSlideTeachingTopic(data.topicTitle));

  // Ensure the deck ALWAYS ends with the dedicated "แหล่งที่มาของภาพและไฟล์ Asset" slide
  const hasSourcesSlide = data.slides.some((s) => s.slideRole === 'image-sources');
  const slidesForExport: Stage6SlidesData['slides'] = hasSourcesSlide
    ? data.slides
    : [
        ...data.slides,
        {
          id: 'auto-image-sources',
          slideNumber: data.slides.length + 1,
          slideRole: 'image-sources',
          phase: 'Wrap-up & Q&A',
          sectionTag: 'แหล่งที่มาของภาพและไฟล์ Asset',
          layout: 'quote-takeaway',
          title: 'แหล่งที่มาของภาพและไฟล์ Asset',
          bulletPoints: [],
          visualCue: '',
          speakerNotes: '',
          durationMinutes: 1,
          alignedSlo: '',
        },
      ];

  onProgress?.(6, 'กำลังเตรียมโลโก้มหาวิทยาลัยศรีปทุมและรูปภาพประกอบคงสัดส่วนจริง...');

  const [spuLogoDarkPng, spuLogoLightPng] = await Promise.all([
    getSpuLogoPngDataUrl('dark'),
    getSpuLogoPngDataUrl('light'),
  ]);
  const generatedBgCache = new Map<string, string | null>();

  const imageDataMap = new Map<string, string>();
  const imageDimsMap = new Map<string, { w: number; h: number } | null>();
  const galleryImageDataMap = new Map<string, string>();
  const galleryDimsMap = new Map<string, { w: number; h: number } | null>();
  const cardImageDataMap = new Map<string, string>();
  const cardDimsMap = new Map<string, { w: number; h: number } | null>();
  const bgImageDataMap = new Map<string, string>();
  const bgDimsMap = new Map<string, { w: number; h: number } | null>();

  const fetchTasks: Array<{
    key: string;
    url: string;
    kind: 'primary' | 'gallery' | 'card' | 'bg';
  }> = [];
  const seenBgUrls = new Set<string>();

  const deckBgUrl = data.designConfig?.backgroundImageUrl?.trim();
  if (deckBgUrl) {
    seenBgUrls.add(deckBgUrl);
    fetchTasks.push({ key: deckBgUrl, url: deckBgUrl, kind: 'bg' });
  }

  for (const s of slidesForExport) {
    if (s.slideRole === 'image-sources') continue;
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
    if (Array.isArray(s.cardImages)) {
      s.cardImages.slice(0, 4).forEach((item, cIdx) => {
        if (item?.url) {
          fetchTasks.push({ key: `${s.id}::card::${cIdx}`, url: item.url, kind: 'card' });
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
          const dims = await getImageDimensionsFromDataUrl(dataUrl);
          if (task.kind === 'gallery') {
            galleryImageDataMap.set(task.key, dataUrl);
            galleryDimsMap.set(task.key, dims);
          } else if (task.kind === 'card') {
            cardImageDataMap.set(task.key, dataUrl);
            cardDimsMap.set(task.key, dims);
          } else if (task.kind === 'bg') {
            bgImageDataMap.set(task.key, dataUrl);
            bgDimsMap.set(task.key, dims);
          } else {
            imageDataMap.set(task.key, dataUrl);
            imageDimsMap.set(task.key, dims);
          }
        }
        loadedImages += 1;
        const pct = 10 + Math.round((loadedImages / Math.max(1, fetchTasks.length)) * 58);
        onProgress?.(
          pct,
          `กำลังเตรียมภาพประกอบคงขนาดจริง (${loadedImages}/${fetchTasks.length} รูป)...`
        );
      })
    );
  }

  onProgress?.(74, 'กำลังจัดวางสไลด์ 16:9 พร้อมโลโก้ SPU กรอบภาพสมดุล และฟอนต์หนาอ่านชัด...');

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.author = 'Sripatum University Instructional Media Studio';
  pptx.title = cleanTopic;

  const placeSpuLogo = (
    slide: PptxGenJS.Slide,
    bgStyle?: ResolvedSlideVisualStyle,
    surfaceIsDark = true
  ) => {
    const pos = bgStyle?.logoPosition || data.designConfig?.logoPosition || 'top-right';
    if (pos === 'hidden') return;
    const logoPng = surfaceIsDark ? spuLogoDarkPng : spuLogoLightPng || spuLogoDarkPng;
    if (!logoPng) return;
    slide.addImage({
      data: logoPng,
      x: pos === 'top-left' ? 0.35 : 9.02,
      y: 0.16,
      w: 0.7,
      h: 0.42,
    });
  };

  const placePageNumber = (
    slide: PptxGenJS.Slide,
    slideNumber: number,
    totalCount: number,
    bgStyle: ResolvedSlideVisualStyle,
    surfaceIsDark: boolean
  ) => {
    if (!bgStyle.showPageNumber) return;
    slide.addText(
      `${String(slideNumber).padStart(2, '0')} / ${String(totalCount).padStart(2, '0')}`,
      {
        x: 8.85,
        y: 5.26,
        w: 0.9,
        h: 0.24,
        fontFace: FONT,
        fontSize: 9.5,
        bold: true,
        color: surfaceIsDark ? 'CBD5E1' : '475569',
        align: 'right',
        margin: 0,
      }
    );
  };

  const applyPptxSlideBackdrop = (
    slide: PptxGenJS.Slide,
    bgStyle: ResolvedSlideVisualStyle,
    bgImgData: string | undefined,
    bgImgDims: { w: number; h: number } | null | undefined,
    defaultDark: boolean
  ) => {
    const hasCustom = bgStyle.mode !== 'theme' || bgStyle.patternId !== 'none';
    if (!hasCustom) {
      slide.background = {
        color: defaultDark ? stripHash(bgStyle.heroBgHex, DEMO_DARK_BG) : stripHash(bgStyle.baseBgHex, DEMO_CREAM),
      };
      return;
    }

    slide.background = { color: stripHash(bgStyle.baseBgHex, DEMO_CREAM) };

    if (bgStyle.mode === 'image' && bgImgData) {
      if (bgStyle.imageFit === 'contain') {
        const rect = computeContainRect({ x: 0, y: 0, w: 10, h: 5.625 }, bgImgDims, 'center');
        slide.addImage({
          data: bgImgData,
          x: rect.x,
          y: rect.y,
          w: rect.w,
          h: rect.h,
          sizing: { type: 'contain', w: rect.w, h: rect.h },
        });
      } else {
        slide.addImage({
          data: bgImgData,
          x: 0,
          y: 0,
          w: 10,
          h: 5.625,
          sizing: { type: 'cover', w: 10, h: 5.625 },
        });
      }

      if (bgStyle.overlayOpacity > 0) {
        const transparencyPct = Math.max(0, Math.min(100, Math.round((1 - bgStyle.overlayOpacity) * 100)));
        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 0,
          w: 10,
          h: 5.625,
          fill: {
            color: bgStyle.overlayTone === 'dark' ? '0B1120' : 'FFFFFF',
            transparency: transparencyPct,
          },
          line: { type: 'none' },
        });
      }
      return;
    }

    if (bgStyle.mode === 'gradient' || bgStyle.patternId !== 'none') {
      const cacheKey = `${bgStyle.mode}|${bgStyle.baseBgHex}|${bgStyle.gradient?.id || ''}|${bgStyle.gradientDirection}|${bgStyle.patternId}|${bgStyle.primaryHex}`;
      let rendered = generatedBgCache.get(cacheKey);
      if (rendered === undefined) {
        rendered = renderStage6BackgroundToDataUrl(bgStyle, 1280, 720);
        generatedBgCache.set(cacheKey, rendered);
      }
      if (rendered) {
        slide.addImage({
          data: rendered,
          x: 0,
          y: 0,
          w: 10,
          h: 5.625,
        });
      }
    }
  };

  /**
   * Renders an image cleanly inside a proportional dark rounded frame (never huge/oversized)
   * while strictly preserving original aspect ratio via `computeContainRect`.
   */
  const placeFramedContainPhoto = (
    slide: PptxGenJS.Slide,
    dataUrl: string | undefined,
    dims: { w: number; h: number } | null | undefined,
    box: { x: number; y: number; w: number; h: number },
    align: 'center' | 'right' | 'left' = 'center'
  ) => {
    if (!dataUrl) return;
    slide.addShape(pptx.ShapeType.roundRect, {
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      rectRadius: 0.12,
      fill: { color: DEMO_FRAME_DARK },
      line: { color: '334155', pt: 1 },
    });
    const innerBox = {
      x: box.x + 0.1,
      y: box.y + 0.1,
      w: box.w - 0.2,
      h: box.h - 0.2,
    };
    const rect = computeContainRect(innerBox, dims, align);
    slide.addImage({
      data: dataUrl,
      x: rect.x,
      y: rect.y,
      w: rect.w,
      h: rect.h,
      sizing: { type: 'contain', w: rect.w, h: rect.h },
    });
  };

  /**
   * Renders a clean, frameless natural-aspect illustration directly inside a card's spare space.
   */
  const placeCardContainPhoto = (
    slide: PptxGenJS.Slide,
    dataUrl: string | undefined,
    dims: { w: number; h: number } | null | undefined,
    box: { x: number; y: number; w: number; h: number },
    align: 'center' | 'right' | 'left' = 'center'
  ) => {
    if (!dataUrl) return;
    const rect = computeContainRect(box, dims, align);
    slide.addImage({
      data: dataUrl,
      x: rect.x,
      y: rect.y,
      w: rect.w,
      h: rect.h,
      sizing: { type: 'contain', w: rect.w, h: rect.h },
    });
  };

  for (const s of slidesForExport) {
    const slide = pptx.addSlide();
    const bgStyle = resolveEffectiveSlideBackground({
      slide: s,
      designConfig: data.designConfig,
      theme: data.designConfig?.theme,
    });
    const hasCustomBackdrop = bgStyle.mode !== 'theme' || bgStyle.patternId !== 'none';
    const headerFillHex = stripHash(bgStyle.headerBgHex, DEMO_DARK_BAND);
    const headerTextHex = stripHash(bgStyle.headerTextHex, 'FFFFFF');
    const primaryHex = stripHash(bgStyle.primaryHex, DEMO_NAVY);
    const headerTitleX = bgStyle.logoPosition === 'top-left' ? 1.35 : 0.55;
    const headerTitleW = bgStyle.logoPosition === 'hidden' ? 8.9 : 7.45;

    const isOutcomes = s.slideRole === 'outcomes';
    const rawCleanTitle = normalizeThaiDigits(sanitizeSlideTeachingTopic(s.title, cleanTopic));
    const cleanTitle =
      isOutcomes && /ผลลัพธ์การเรียนรู้|เรียนวิชานี้แล้วได้อะไร/i.test(rawCleanTitle)
        ? 'เมื่อเรียนสไลด์นี้จบแล้ว ผู้เรียนทำอะไรได้บ้าง?'
        : rawCleanTitle;
    const cleanSubtitle = s.subtitle
      ? normalizeThaiDigits(sanitizeSlideTeachingTopic(s.subtitle, cleanTopic))
      : '';
    const layout = s.layout || 'split-left-right';

    const bgKey = s.backgroundImageUrl?.trim() || deckBgUrl;
    const resolvedBgImgData = bgKey ? bgImageDataMap.get(bgKey) : undefined;
    const resolvedBgImgDims = bgKey ? bgDimsMap.get(bgKey) : null;

    const isLightDefaultLayout =
      s.slideRole === 'image-sources' ||
      layout === 'four-col-grid' ||
      (layout === 'comparison-table' && s.slideRole === 'questions') ||
      (layout === 'hero-3cards' && Boolean(s.cardImages?.some((c) => c?.url)));
    applyPptxSlideBackdrop(slide, bgStyle, resolvedBgImgData, resolvedBgImgDims, !isLightDefaultLayout);

    // Foreground photo strictly uses slide.imageUrl so uploaded background image is never duplicated
    const photoData = imageDataMap.get(s.id);
    const photoDims = imageDimsMap.get(s.id) ?? null;

    // =========================================================================
    // FINAL SLIDE: IMAGE SOURCES & ASSET FOLDER (Compact — Zero Overflow)
    // =========================================================================
    if (s.slideRole === 'image-sources') {
      const sources = collectSlideImageSources(
        slidesForExport,
        data.designConfig?.backgroundImageUrl,
        data.designConfig?.backgroundImageCredit,
        data.designConfig?.backgroundImageSourceUrl
      );

      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 10,
        h: 1.25,
        fill: { color: headerFillHex },
        line: { type: 'none' },
      });
      if (bgStyle.headerStyle === 'minimal-clean') {
        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 1.22,
          w: 10,
          h: 0.04,
          fill: { color: primaryHex },
          line: { type: 'none' },
        });
      }
      slide.addText(`${cleanTopic} · แหล่งภาพ Pixabay & Pexels (${sources.length} ภาพ)`, {
        x: headerTitleX,
        y: 0.2,
        w: headerTitleW,
        h: 0.26,
        fontFace: FONT,
        fontSize: 12,
        bold: true,
        color: bgStyle.headerIsDark ? DEMO_GOLD : primaryHex,
        margin: 0,
      });
      slide.addText('แหล่งที่มาของภาพและไฟล์ Asset', {
        x: headerTitleX,
        y: 0.48,
        w: headerTitleW,
        h: 0.52,
        fontFace: FONT,
        fontSize: 24,
        bold: true,
        color: headerTextHex,
        margin: 0,
      });

      if (!hasCustomBackdrop) {
        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 1.25,
          w: 10,
          h: 4.375,
          fill: { color: stripHash(bgStyle.baseBgHex, DEMO_CREAM) },
          line: { type: 'none' },
        });
      }

      const displaySources = sources.slice(0, 8);
      if (displaySources.length === 0) {
        slide.addText(
          'ภาพประกอบทั้งหมดคัดเลือกจาก Pixabay และ Pexels และรวบรวมไว้ใน Google Sheet และโฟลเดอร์ Asset ประจำรายวิชา',
          {
            x: 0.55,
            y: 1.75,
            w: 8.9,
            h: 0.7,
            fontFace: FONT,
            fontSize: 15,
            bold: true,
            color: DEMO_INK,
          }
        );
      } else {
        const half = Math.ceil(displaySources.length / 2);
        const cols = [displaySources.slice(0, half), displaySources.slice(half)];

        cols.forEach((colItems, colIdx) => {
          const colX = colIdx === 0 ? 0.52 : 5.12;
          const rowH = 0.72;
          colItems.forEach((src, rIdx) => {
            const y = 1.44 + rIdx * rowH;
            slide.addShape(pptx.ShapeType.roundRect, {
              x: colX,
              y,
              w: 4.38,
              h: 0.62,
              rectRadius: 0.08,
              fill: { color: 'FFFFFF' },
              line: { color: 'E2E8F0', pt: 0.8 },
            });
            const slidePrefix = src.slideNumber > 0 ? `#${src.slideNumber} ` : 'BG ';
            slide.addText(
              [
                {
                  text: `${normalizeThaiDigits(slidePrefix + src.slideTitle)}\n`,
                  options: { fontSize: 11.5, bold: true, color: DEMO_NAVY },
                },
                {
                  text: normalizeThaiDigits(src.credit),
                  options: { fontSize: 10, bold: true, color: DEMO_MUTED_DARK },
                },
              ],
              {
                x: colX + 0.14,
                y: y + 0.06,
                w: 4.1,
                h: 0.5,
                fontFace: FONT,
                valign: 'middle',
                fit: 'shrink',
                margin: 0,
              }
            );
          });
        });
      }

      // Dedicated Google Sheet & Asset Folder Reference Box at bottom
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.52,
        y: 4.46,
        w: 8.96,
        h: 0.92,
        rectRadius: 0.1,
        fill: { color: 'FFFFFF' },
        line: { color: DEMO_NAVY, pt: 1.2 },
      });

      const sheetLine = data.attributionSheetUrl
        ? `Google Sheet แหล่งที่มาภาพฉบับเต็ม: ${data.attributionSheetUrl}`
        : `รายการแหล่งที่มาภาพและลิงก์ต้นฉบับครบทั้ง ${sources.length} ภาพ ถูกจัดเก็บในไฟล์ Google Sheet แหล่งที่มาภาพ`;
      const assetLine = data.assetFolderUrl
        ? `โฟลเดอร์รวมภาพ Asset (Google Drive): ${data.assetFolderUrl}`
        : 'รวมไฟล์ภาพประกอบทุกหน้าไว้ในโฟลเดอร์ Asset ประจำรายวิชาบน Google Drive';

      slide.addText(
        [
          {
            text: `${sheetLine}\n`,
            options: {
              fontSize: 11.5,
              bold: true,
              color: DEMO_NAVY,
              hyperlink: data.attributionSheetUrl ? { url: data.attributionSheetUrl } : undefined,
            },
          },
          {
            text: assetLine,
            options: {
              fontSize: 11,
              bold: true,
              color: DEMO_MUTED_DARK,
              hyperlink: data.assetFolderUrl ? { url: data.assetFolderUrl } : undefined,
            },
          },
        ],
        {
          x: 0.72,
          y: 4.54,
          w: 8.56,
          h: 0.76,
          fontFace: FONT,
          valign: 'middle',
          fit: 'shrink',
          margin: 0,
        }
      );

      placeSpuLogo(slide, bgStyle, bgStyle.headerIsDark);
    }

    // =========================================================================
    // 1. COVER / BACK COVER (Enlarged Centered Headline Card + Proportional Framed Photo)
    // =========================================================================
    else if (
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

      // Enlarged centered headline card on left
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.52,
        y: 0.96,
        w: photoData ? 5.25 : 8.96,
        h: 4.15,
        rectRadius: 0.14,
        fill: { color: DEMO_CARD_DARK },
        line: { color: '334155', pt: 1 },
      });
      slide.addShape(pptx.ShapeType.rect, {
        x: 0.84,
        y: 1.48,
        w: 0.76,
        h: 0.07,
        fill: { color: DEMO_GOLD },
        line: { type: 'none' },
      });
      slide.addText(cleanTitle, {
        x: 0.84,
        y: 1.72,
        w: photoData ? 4.65 : 8.2,
        h: 1.95,
        fontFace: FONT,
        fontSize: 32,
        bold: true,
        color: 'FFFFFF',
        valign: 'top',
        fit: 'shrink',
        margin: 0,
      });
      slide.addText(subLine, {
        x: 0.84,
        y: 3.76,
        w: photoData ? 4.65 : 8.2,
        h: 0.95,
        fontFace: FONT,
        fontSize: 18,
        bold: true,
        color: DEMO_GOLD,
        valign: 'top',
        fit: 'shrink',
        margin: 0,
      });

      if (photoData) {
        placeFramedContainPhoto(
          slide,
          photoData,
          photoDims,
          { x: 6.02, y: 0.96, w: 3.48, h: 4.15 },
          'center'
        );
      }

      placeSpuLogo(slide, bgStyle, hasCustomBackdrop ? bgStyle.isDarkCanvas : true);
    }

    // =========================================================================
    // 2. HERO 3-CARDS (Outcomes & 3-Point Concepts — Tall Cards with Per-Card Contextual Images)
    // =========================================================================
    else if (layout === 'hero-3cards' || layout === 'card-grid') {
      const items = (
        s.bulletPoints.length > 0
          ? s.bulletPoints
          : [
              'วิเคราะห์โครงสร้างและหลักการสำคัญได้',
              'เปรียบเทียบแนวทางปฏิบัติในสถานการณ์จริงได้',
              'ประยุกต์ใช้ความรู้กับกรณีศึกษาได้',
            ]
      ).slice(0, 3);
      const cardDataList = items.map((_, idx) => cardImageDataMap.get(`${s.id}::card::${idx}`));
      const cardDimsList = items.map((_, idx) => cardDimsMap.get(`${s.id}::card::${idx}`));
      const hasPerCardImages = cardDataList.some(Boolean);

      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 10,
        h: 0.92,
        fill: { color: headerFillHex },
        line: { type: 'none' },
      });
      if (bgStyle.headerStyle === 'minimal-clean') {
        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 0.89,
          w: 10,
          h: 0.04,
          fill: { color: primaryHex },
          line: { type: 'none' },
        });
      }
      slide.addText(cleanTitle, {
        x: headerTitleX,
        y: 0.14,
        w: headerTitleW,
        h: 0.64,
        fontFace: FONT,
        fontSize: 23,
        bold: true,
        color: headerTextHex,
        valign: 'middle',
        fit: 'shrink',
        margin: 0,
      });

      if (hasPerCardImages) {
        if (!hasCustomBackdrop) {
          slide.addShape(pptx.ShapeType.rect, {
            x: 0,
            y: 0.92,
            w: 10,
            h: 4.705,
            fill: { color: stripHash(bgStyle.baseBgHex, DEMO_CREAM) },
            line: { type: 'none' },
          });
        }

        const padX = 0.48;
        const gap = 0.24;
        const colW = (10 - padX * 2 - gap * (items.length - 1)) / items.length;
        const cardY = 1.18;
        const cardH = 4.18;

        items.forEach((bp, idx) => {
          const parsed = splitCardHeadingBody(bp, `ประเด็นที่ ${idx + 1}`, isOutcomes);
          const x = padX + idx * (colW + gap);
          const cData = cardDataList[idx];
          const cDims = cardDimsList[idx];
          const showImg = Boolean(cData) && hasSparseCardText(parsed.heading, parsed.body, 210);

          slide.addShape(pptx.ShapeType.roundRect, {
            x,
            y: cardY,
            w: colW,
            h: cardH,
            rectRadius: 0.12,
            fill: { color: 'FFFFFF' },
            line: { color: 'CBD5E1', pt: 0.9 },
          });
          slide.addShape(pptx.ShapeType.rect, {
            x: x + 0.18,
            y: cardY + 0.2,
            w: 0.48,
            h: 0.06,
            fill: { color: DEMO_NAVY },
            line: { type: 'none' },
          });

          const textAvailH = showImg ? 1.82 : cardH - 0.56;
          if (parsed.heading) {
            slide.addText(`${idx + 1}. ${parsed.heading.replace(/^\d+\.\s*/, '')}`, {
              x: x + 0.18,
              y: cardY + 0.34,
              w: colW - 0.36,
              h: 0.44,
              fontFace: FONT,
              fontSize: 15,
              bold: true,
              color: DEMO_NAVY,
              valign: 'top',
              fit: 'shrink',
              margin: 0,
            });
            slide.addText(parsed.body, {
              x: x + 0.18,
              y: cardY + 0.82,
              w: colW - 0.36,
              h: Math.max(0.85, textAvailH - 0.5),
              fontFace: FONT,
              fontSize: 13.5,
              bold: true,
              color: DEMO_INK,
              valign: 'top',
              fit: 'shrink',
              margin: 0,
            });
          } else {
            slide.addText(`${idx + 1}. ${parsed.body.replace(/^\d+\.\s*/, '')}`, {
              x: x + 0.18,
              y: cardY + 0.38,
              w: colW - 0.36,
              h: textAvailH,
              fontFace: FONT,
              fontSize: 14.5,
              bold: true,
              color: DEMO_INK,
              valign: 'top',
              fit: 'shrink',
              margin: 0,
            });
          }

          if (showImg && cData) {
            placeCardContainPhoto(
              slide,
              cData,
              cDims,
              {
                x: x + 0.24,
                y: cardY + cardH - 1.88,
                w: colW - 0.48,
                h: 1.66,
              },
              'center'
            );
          }
        });
      } else {
        // Legacy fallback: middle framed photo + bottom 3 cards
        if (photoData) {
          placeFramedContainPhoto(
            slide,
            photoData,
            photoDims,
            { x: 2.25, y: 1.04, w: 5.5, h: 1.98 },
            'center'
          );
        }

        const panelY = photoData ? 3.12 : 1.1;
        const panelH = 5.625 - panelY;
        if (!hasCustomBackdrop) {
          slide.addShape(pptx.ShapeType.rect, {
            x: 0,
            y: panelY,
            w: 10,
            h: panelH,
            fill: { color: stripHash(bgStyle.baseBgHex, DEMO_CREAM) },
            line: { type: 'none' },
          });
        }

        const padX = 0.48;
        const gap = 0.24;
        const colW = (10 - padX * 2 - gap * (items.length - 1)) / items.length;
        items.forEach((bp, idx) => {
          const parsed = splitCardHeadingBody(bp, `ประเด็นที่ ${idx + 1}`, isOutcomes);
          const x = padX + idx * (colW + gap);
          const cardY = panelY + 0.2;
          const cardH = panelH - 0.36;

          slide.addShape(pptx.ShapeType.roundRect, {
            x,
            y: cardY,
            w: colW,
            h: cardH,
            rectRadius: 0.1,
            fill: { color: 'FFFFFF' },
            line: { color: 'CBD5E1', pt: 0.9 },
          });
          slide.addShape(pptx.ShapeType.rect, {
            x: x + 0.16,
            y: cardY + 0.16,
            w: 0.44,
            h: 0.06,
            fill: { color: DEMO_NAVY },
            line: { type: 'none' },
          });

          if (parsed.heading) {
            slide.addText(parsed.heading, {
              x: x + 0.16,
              y: cardY + 0.28,
              w: colW - 0.32,
              h: 0.44,
              fontFace: FONT,
              fontSize: 15,
              bold: true,
              color: DEMO_NAVY,
              valign: 'top',
              fit: 'shrink',
              margin: 0,
            });
            slide.addText(parsed.body, {
              x: x + 0.16,
              y: cardY + 0.74,
              w: colW - 0.32,
              h: cardH - 0.86,
              fontFace: FONT,
              fontSize: 13.5,
              bold: true,
              color: DEMO_INK,
              valign: 'top',
              fit: 'shrink',
              margin: 0,
            });
          } else {
            slide.addText(`${idx + 1}. ${parsed.body}`, {
              x: x + 0.16,
              y: cardY + 0.34,
              w: colW - 0.32,
              h: cardH - 0.48,
              fontFace: FONT,
              fontSize: 14.5,
              bold: true,
              color: DEMO_INK,
              valign: 'top',
              fit: 'shrink',
              margin: 0,
            });
          }
        });
      }

      placeSpuLogo(slide, bgStyle, bgStyle.headerIsDark);
    }

    // =========================================================================
    // 3. FOUR-COL GRID (Clean 2x2 Spacious Bold Cards + Contextual Image in Spare Bottom-Right)
    // =========================================================================
    else if (layout === 'four-col-grid') {
      const items = (
        s.bulletPoints.length > 0
          ? s.bulletPoints
          : ['มิติที่ 1', 'มิติที่ 2', 'มิติที่ 3', 'มิติที่ 4']
      ).slice(0, 4);

      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 10,
        h: 0.92,
        fill: { color: headerFillHex },
        line: { type: 'none' },
      });
      if (bgStyle.headerStyle === 'minimal-clean') {
        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 0.89,
          w: 10,
          h: 0.04,
          fill: { color: primaryHex },
          line: { type: 'none' },
        });
      }
      slide.addText(cleanTitle, {
        x: headerTitleX,
        y: 0.14,
        w: headerTitleW,
        h: 0.64,
        fontFace: FONT,
        fontSize: 23,
        bold: true,
        color: headerTextHex,
        valign: 'middle',
        fit: 'shrink',
        margin: 0,
      });

      if (!hasCustomBackdrop) {
        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 0.92,
          w: 10,
          h: 4.705,
          fill: { color: stripHash(bgStyle.baseBgHex, DEMO_CREAM) },
          line: { type: 'none' },
        });
      }

      items.forEach((bp, idx) => {
        const parsed = splitCardHeadingBody(bp, `มิติที่ ${idx + 1}`);
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const x = 0.5 + col * 4.62;
        const y = 1.2 + row * 2.12;
        const w = 4.38;
        const h = 1.9;
        const barCol = idx % 2 === 0 ? DEMO_NAVY : '0284C7';
        const cData = cardImageDataMap.get(`${s.id}::card::${idx}`);
        const cDims = cardDimsMap.get(`${s.id}::card::${idx}`);
        const showImg = Boolean(cData) && hasSparseCardText(parsed.heading, parsed.body, 165);

        slide.addShape(pptx.ShapeType.roundRect, {
          x,
          y,
          w,
          h,
          rectRadius: 0.12,
          fill: { color: 'FFFFFF' },
          line: { color: 'CBD5E1', pt: 0.9 },
        });
        slide.addShape(pptx.ShapeType.rect, {
          x,
          y: y + 0.18,
          w: 0.1,
          h: h - 0.36,
          fill: { color: barCol },
          line: { type: 'none' },
        });
        slide.addText(`${idx + 1}. ${parsed.heading.replace(/^\d+\.\s*/, '')}`, {
          x: x + 0.24,
          y: y + 0.16,
          w: w - 0.38,
          h: 0.42,
          fontFace: FONT,
          fontSize: 15.5,
          bold: true,
          color: barCol,
          valign: 'top',
          fit: 'shrink',
          margin: 0,
        });
        slide.addText(parsed.body, {
          x: x + 0.24,
          y: y + 0.62,
          w: showImg ? w - 1.72 : w - 0.38,
          h: h - 0.76,
          fontFace: FONT,
          fontSize: 13.5,
          bold: true,
          color: DEMO_INK,
          valign: 'top',
          fit: 'shrink',
          margin: 0,
        });

        if (showImg && cData) {
          placeCardContainPhoto(
            slide,
            cData,
            cDims,
            {
              x: x + w - 1.4,
              y: y + 0.72,
              w: 1.24,
              h: h - 0.86,
            },
            'right'
          );
        }
      });

      placeSpuLogo(slide, bgStyle, bgStyle.headerIsDark);
    }

    // =========================================================================
    // 4. COMPARISON / Q&A (Spacious 2-Column Cards, Bold Text, Zero Overlap)
    // =========================================================================
    else if (layout === 'comparison-table') {
      const isQa = s.slideRole === 'questions';
      const leftHeader = normalizeThaiDigits(
        sanitizeStage6SlideCopy(s.tableHeaders?.[0] || (isQa ? 'คำถามท้ายบท' : 'ประเด็นฝั่งที่ 1'))
      );
      const rightHeader = normalizeThaiDigits(
        sanitizeStage6SlideCopy(s.tableHeaders?.[1] || (isQa ? 'แนวคำตอบ' : 'ประเด็นฝั่งที่ 2'))
      );
      const rows =
        s.tableRows && s.tableRows.length > 0
          ? s.tableRows.slice(0, 3)
          : [
              [s.bulletPoints[0] || '', s.bulletPoints[1] || ''],
              [s.bulletPoints[2] || '', s.bulletPoints[3] || ''],
            ].filter((r) => r[0] || r[1]);

      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 10,
        h: 0.92,
        fill: { color: headerFillHex },
        line: { type: 'none' },
      });
      if (bgStyle.headerStyle === 'minimal-clean') {
        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 0.89,
          w: 10,
          h: 0.04,
          fill: { color: primaryHex },
          line: { type: 'none' },
        });
      }
      slide.addText(cleanTitle, {
        x: headerTitleX,
        y: 0.14,
        w: headerTitleW,
        h: 0.64,
        fontFace: FONT,
        fontSize: 23,
        bold: true,
        color: headerTextHex,
        valign: 'middle',
        fit: 'shrink',
        margin: 0,
      });

      const compDark = hasCustomBackdrop ? bgStyle.isDarkCanvas : !isQa;
      const bgPanel = compDark ? DEMO_DARK_BG : stripHash(bgStyle.baseBgHex, DEMO_CREAM);
      const cardFill = compDark ? DEMO_CARD_DARK : 'FFFFFF';
      const headColor = compDark ? DEMO_GOLD : primaryHex;
      const bodyColor = compDark ? 'F8FAFC' : DEMO_INK;

      if (!hasCustomBackdrop) {
        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 0.92,
          w: 10,
          h: 4.705,
          fill: { color: bgPanel },
          line: { type: 'none' },
        });
      }

      const leftLines = rows
        .map((r, i) =>
          normalizeThaiDigits(
            sanitizeStage6SlideCopy(`${isQa ? `Q${i + 1}: ` : `${i + 1}. `}${r[0] || ''}`)
          )
        )
        .join('\n\n');
      const rightLines = rows
        .map((r, i) =>
          normalizeThaiDigits(
            sanitizeStage6SlideCopy(
              `${isQa ? `A${i + 1}: ` : `${i + 1}. `}${r[1] || r[r.length - 1] || ''}`
            )
          )
        )
        .join('\n\n');

      [
        { x: 0.52, header: leftHeader, body: leftLines, side: 0 },
        { x: 5.14, header: rightHeader, body: rightLines, side: 1 },
      ].forEach((col) => {
        const cData =
          cardImageDataMap.get(`${s.id}::card::${col.side}`) ||
          (col.side === 1 ? photoData : undefined);
        const cDims =
          cardDimsMap.get(`${s.id}::card::${col.side}`) ??
          (col.side === 1 ? photoDims : null);
        const showColImg =
          Boolean(cData) && !isQa && hasSparseCardText(col.header, col.body, 240);

        slide.addShape(pptx.ShapeType.roundRect, {
          x: col.x,
          y: 1.2,
          w: 4.36,
          h: 4.1,
          rectRadius: 0.14,
          fill: { color: cardFill },
          line: { color: isQa ? 'CBD5E1' : '334155', pt: 1 },
        });
        slide.addShape(pptx.ShapeType.rect, {
          x: col.x + 0.24,
          y: 1.44,
          w: 0.56,
          h: 0.06,
          fill: { color: headColor },
          line: { type: 'none' },
        });
        slide.addText(col.header, {
          x: col.x + 0.24,
          y: 1.58,
          w: 3.88,
          h: 0.44,
          fontFace: FONT,
          fontSize: 17,
          bold: true,
          color: headColor,
          fit: 'shrink',
          margin: 0,
        });
        slide.addText(col.body, {
          x: col.x + 0.24,
          y: 2.1,
          w: 3.88,
          h: showColImg ? 1.72 : 3.0,
          fontFace: FONT,
          fontSize: 14,
          bold: true,
          color: bodyColor,
          valign: 'top',
          fit: 'shrink',
          margin: 0,
        });
        if (showColImg && cData) {
          placeCardContainPhoto(
            slide,
            cData,
            cDims,
            {
              x: col.x + 0.34,
              y: 3.9,
              w: 3.68,
              h: 1.24,
            },
            'center'
          );
        }
      });

      placeSpuLogo(slide, bgStyle, bgStyle.headerIsDark);
    }

    // =========================================================================
    // 5. TIMELINE / PROCESS STEPS (Bold Step Cards, Centered Layout)
    // =========================================================================
    else if (layout === 'timeline-steps' || layout === 'process-steps') {
      const steps = (
        s.bulletPoints.length > 0 ? s.bulletPoints : ['ขั้นที่ 1', 'ขั้นที่ 2', 'ขั้นที่ 3']
      ).slice(0, 4);

      slide.addText(cleanTopic, {
        x: 0.55,
        y: 0.28,
        w: 6.9,
        h: 0.28,
        fontFace: FONT,
        fontSize: 13,
        bold: true,
        color: DEMO_GOLD,
        margin: 0,
      });
      slide.addText(cleanTitle, {
        x: 0.55,
        y: 0.6,
        w: 7.0,
        h: 0.84,
        fontFace: FONT,
        fontSize: 25,
        bold: true,
        color: 'FFFFFF',
        valign: 'top',
        fit: 'shrink',
        margin: 0,
      });
      slide.addShape(pptx.ShapeType.rect, {
        x: 0.55,
        y: 1.52,
        w: 0.68,
        h: 0.06,
        fill: { color: DEMO_GOLD },
        line: { type: 'none' },
      });

      const padX = 0.48;
      const gap = 0.2;
      const cardW = (10 - padX * 2 - gap * (steps.length - 1)) / steps.length;
      steps.forEach((st, idx) => {
        const item = splitNumberedItem(st, idx);
        const parsed = splitCardHeadingBody(item.text, item.text);
        const x = padX + idx * (cardW + gap);
        const cData = cardImageDataMap.get(`${s.id}::card::${idx}`);
        const cDims = cardDimsMap.get(`${s.id}::card::${idx}`);
        const showImg = Boolean(cData) && hasSparseCardText(parsed.heading, parsed.body, 155);

        slide.addShape(pptx.ShapeType.roundRect, {
          x,
          y: 1.92,
          w: cardW,
          h: 3.3,
          rectRadius: 0.14,
          fill: { color: DEMO_CARD_DARK },
          line: { color: '334155', pt: 1 },
        });
        slide.addShape(pptx.ShapeType.ellipse, {
          x: x + 0.18,
          y: 2.1,
          w: 0.44,
          h: 0.44,
          fill: { color: DEMO_GOLD },
          line: { type: 'none' },
        });
        slide.addText(item.num, {
          x: x + 0.18,
          y: 2.1,
          w: 0.44,
          h: 0.44,
          fontFace: FONT,
          fontSize: 13,
          bold: true,
          color: DEMO_DARK_BAND,
          align: 'center',
          valign: 'middle',
          margin: 0,
        });
        slide.addText(parsed.heading, {
          x: x + 0.18,
          y: 2.64,
          w: cardW - 0.36,
          h: 0.56,
          fontFace: FONT,
          fontSize: steps.length === 4 ? 13.5 : 15,
          bold: true,
          color: 'FFFFFF',
          valign: 'top',
          fit: 'shrink',
          margin: 0,
        });
        if (parsed.body !== parsed.heading) {
          slide.addText(parsed.body, {
            x: x + 0.18,
            y: 3.24,
            w: cardW - 0.36,
            h: showImg ? 0.88 : 1.78,
            fontFace: FONT,
            fontSize: 12.5,
            bold: true,
            color: DEMO_MUTED_LIGHT,
            valign: 'top',
            fit: 'shrink',
            margin: 0,
          });
        }
        if (showImg && cData) {
          placeCardContainPhoto(
            slide,
            cData,
            cDims,
            {
              x: x + 0.18,
              y: 4.18,
              w: cardW - 0.36,
              h: 0.9,
            },
            'center'
          );
        }
      });

      placeSpuLogo(slide, bgStyle, hasCustomBackdrop ? bgStyle.isDarkCanvas : true);
    }

    // =========================================================================
    // 6. IMAGE GALLERY (Natural-Aspect Framed Photos, ZERO Captions Below)
    // =========================================================================
    else if (layout === 'grid-gallery') {
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 10,
        h: 0.92,
        fill: { color: headerFillHex },
        line: { type: 'none' },
      });
      if (bgStyle.headerStyle === 'minimal-clean') {
        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 0.89,
          w: 10,
          h: 0.04,
          fill: { color: primaryHex },
          line: { type: 'none' },
        });
      }
      slide.addText(cleanTitle, {
        x: headerTitleX,
        y: 0.14,
        w: headerTitleW,
        h: 0.64,
        fontFace: FONT,
        fontSize: 23,
        bold: true,
        color: headerTextHex,
        valign: 'middle',
        fit: 'shrink',
        margin: 0,
      });

      const galleryCount =
        s.galleryItems && s.galleryItems.length > 0 ? Math.min(3, s.galleryItems.length) : 1;
      const padX = 0.45;
      const gap = 0.24;
      const slotW = (10 - padX * 2 - gap * (galleryCount - 1)) / galleryCount;

      for (let gIdx = 0; gIdx < galleryCount; gIdx++) {
        const gData =
          galleryImageDataMap.get(`${s.id}::${gIdx}`) || (gIdx === 0 ? photoData : undefined);
        const gDims =
          galleryDimsMap.get(`${s.id}::${gIdx}`) ?? (gIdx === 0 ? photoDims : null);
        placeFramedContainPhoto(
          slide,
          gData,
          gDims,
          { x: padX + gIdx * (slotW + gap), y: 1.18, w: slotW, h: 4.1 },
          'center'
        );
      }

      placeSpuLogo(slide, bgStyle, bgStyle.headerIsDark);
    }

    // =========================================================================
    // 7. BIG STAT / KEY METRIC (Centered Stat Card + Proportional Framed Photo)
    // =========================================================================
    else if (layout === 'big-stat') {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.52,
        y: 0.92,
        w: photoData ? 5.28 : 8.96,
        h: 4.3,
        rectRadius: 0.14,
        fill: { color: DEMO_CARD_DARK },
        line: { color: '334155', pt: 1 },
      });

      const textW = photoData ? 4.72 : 8.3;
      slide.addText(cleanTitle, {
        x: 0.8,
        y: 1.14,
        w: textW,
        h: 0.78,
        fontFace: FONT,
        fontSize: 23,
        bold: true,
        color: 'FFFFFF',
        valign: 'top',
        fit: 'shrink',
        margin: 0,
      });
      slide.addShape(pptx.ShapeType.rect, {
        x: 0.8,
        y: 1.98,
        w: 0.65,
        h: 0.06,
        fill: { color: DEMO_GOLD },
        line: { type: 'none' },
      });

      slide.addText(normalizeThaiDigits(s.bigStatValue || '85%'), {
        x: 0.8,
        y: 2.18,
        w: 2.35,
        h: 0.82,
        fontFace: FONT,
        fontSize: 40,
        bold: true,
        color: DEMO_GOLD,
        fit: 'shrink',
        margin: 0,
      });
      if (s.bigStatLabel) {
        slide.addText(normalizeThaiDigits(sanitizeStage6SlideCopy(s.bigStatLabel)), {
          x: 0.8,
          y: 3.0,
          w: 2.35,
          h: 0.56,
          fontFace: FONT,
          fontSize: 13.5,
          bold: true,
          color: DEMO_MUTED_LIGHT,
          fit: 'shrink',
          margin: 0,
        });
      }

      if (s.bigStatValue2) {
        slide.addText(normalizeThaiDigits(s.bigStatValue2), {
          x: 3.25,
          y: 2.22,
          w: 2.25,
          h: 0.76,
          fontFace: FONT,
          fontSize: 34,
          bold: true,
          color: 'FFFFFF',
          fit: 'shrink',
          margin: 0,
        });
        if (s.bigStatLabel2) {
          slide.addText(normalizeThaiDigits(sanitizeStage6SlideCopy(s.bigStatLabel2)), {
            x: 3.25,
            y: 3.0,
            w: 2.25,
            h: 0.56,
            fontFace: FONT,
            fontSize: 13,
            bold: true,
            color: DEMO_MUTED_LIGHT,
            fit: 'shrink',
            margin: 0,
          });
        }
      }

      const statBullets = s.bulletPoints
        .slice(0, 2)
        .map((b) => `• ${normalizeThaiDigits(sanitizeStage6SlideCopy(b))}`)
        .join('\n');
      if (statBullets) {
        slide.addText(statBullets, {
          x: 0.8,
          y: 3.68,
          w: textW,
          h: 1.36,
          fontFace: FONT,
          fontSize: 14,
          bold: true,
          color: 'F8FAFC',
          valign: 'top',
          fit: 'shrink',
          margin: 0,
        });
      }

      if (photoData) {
        placeFramedContainPhoto(
          slide,
          photoData,
          photoDims,
          { x: 6.02, y: 0.92, w: 3.48, h: 4.3 },
          'center'
        );
      }

      placeSpuLogo(slide, bgStyle, hasCustomBackdrop ? bgStyle.isDarkCanvas : true);
    }

    // =========================================================================
    // 8. QUOTE / KEY TAKEAWAY (Centered Quote Card + Proportional Framed Photo)
    // =========================================================================
    else if (layout === 'quote-takeaway') {
      const quote = normalizeThaiDigits(
        sanitizeStage6SlideCopy(s.quoteText || s.bulletPoints[0] || cleanTitle)
      );
      const subLines = s.bulletPoints
        .filter((b) => b !== s.quoteText && b !== s.bulletPoints[0])
        .slice(0, 2)
        .map((b) => normalizeThaiDigits(sanitizeStage6SlideCopy(b)))
        .join('\n\n');

      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.52,
        y: 0.92,
        w: photoData ? 5.28 : 8.96,
        h: 4.3,
        rectRadius: 0.14,
        fill: { color: DEMO_CARD_DARK },
        line: { color: '334155', pt: 1 },
      });
      slide.addShape(pptx.ShapeType.rect, {
        x: 0.52,
        y: 1.15,
        w: 0.1,
        h: 3.84,
        fill: { color: DEMO_GOLD },
        line: { type: 'none' },
      });

      const textW = photoData ? 4.66 : 8.2;
      slide.addText(cleanTitle, {
        x: 0.84,
        y: 1.24,
        w: textW,
        h: 0.82,
        fontFace: FONT,
        fontSize: 23,
        bold: true,
        color: 'FFFFFF',
        valign: 'top',
        fit: 'shrink',
        margin: 0,
      });
      slide.addText(`“${quote}”`, {
        x: 0.84,
        y: 2.18,
        w: textW,
        h: 1.72,
        fontFace: FONT,
        fontSize: 19,
        bold: true,
        color: DEMO_GOLD,
        valign: 'top',
        fit: 'shrink',
        margin: 0,
      });
      if (subLines) {
        slide.addText(subLines, {
          x: 0.84,
          y: 3.98,
          w: textW,
          h: 1.05,
          fontFace: FONT,
          fontSize: 14,
          bold: true,
          color: 'F1F5F9',
          valign: 'top',
          fit: 'shrink',
          margin: 0,
        });
      }

      if (photoData) {
        placeFramedContainPhoto(
          slide,
          photoData,
          photoDims,
          { x: 6.02, y: 0.92, w: 3.48, h: 4.3 },
          'center'
        );
      }

      placeSpuLogo(slide, bgStyle, hasCustomBackdrop ? bgStyle.isDarkCanvas : true);
    }

    // =========================================================================
    // 9. VISUAL TOP + BOTTOM SUMMARY (Proportional Framed Photo + Bold Bottom Cards)
    // =========================================================================
    else if (layout === 'visual-top-bottom') {
      const points = (s.bulletPoints.length > 0 ? s.bulletPoints : [cleanTopic]).slice(0, 3);

      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 10,
        h: 0.9,
        fill: { color: headerFillHex },
        line: { type: 'none' },
      });
      if (bgStyle.headerStyle === 'minimal-clean') {
        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 0.87,
          w: 10,
          h: 0.04,
          fill: { color: primaryHex },
          line: { type: 'none' },
        });
      }
      slide.addText(cleanTitle, {
        x: headerTitleX,
        y: 0.14,
        w: headerTitleW,
        h: 0.62,
        fontFace: FONT,
        fontSize: 22,
        bold: true,
        color: headerTextHex,
        valign: 'middle',
        fit: 'shrink',
        margin: 0,
      });

      if (photoData) {
        placeFramedContainPhoto(
          slide,
          photoData,
          photoDims,
          { x: 2.1, y: 1.02, w: 5.8, h: 2.22 },
          'center'
        );
      }

      if (!hasCustomBackdrop) {
        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 3.38,
          w: 10,
          h: 2.245,
          fill: { color: stripHash(bgStyle.baseBgHex, DEMO_CREAM) },
          line: { type: 'none' },
        });
      }

      const padX = 0.48;
      const gap = 0.24;
      const colW = (10 - padX * 2 - gap * (points.length - 1)) / points.length;
      points.forEach((bp, idx) => {
        const parsed = splitCardHeadingBody(bp, `ประเด็นที่ ${idx + 1}`);
        const x = padX + idx * (colW + gap);
        slide.addShape(pptx.ShapeType.roundRect, {
          x,
          y: 3.56,
          w: colW,
          h: 1.88,
          rectRadius: 0.1,
          fill: { color: 'FFFFFF' },
          line: { color: 'CBD5E1', pt: 0.8 },
        });
        slide.addText(parsed.heading, {
          x: x + 0.16,
          y: 3.68,
          w: colW - 0.32,
          h: 0.42,
          fontFace: FONT,
          fontSize: 14.5,
          bold: true,
          color: DEMO_NAVY,
          fit: 'shrink',
          margin: 0,
        });
        slide.addText(parsed.body, {
          x: x + 0.16,
          y: 4.14,
          w: colW - 0.32,
          h: 1.2,
          fontFace: FONT,
          fontSize: 13.5,
          bold: true,
          color: DEMO_INK,
          valign: 'top',
          fit: 'shrink',
          margin: 0,
        });
      });

      placeSpuLogo(slide, bgStyle, bgStyle.headerIsDark);
    }

    // =========================================================================
    // 10. SPLIT LEFT/RIGHT — ENLARGED CENTERED TEXT CARD + PROPORTIONAL FRAMED PHOTO
    // =========================================================================
    else {
      const imageOnLeft = s.splitDirection === 'image-left';
      const bullets = (s.bulletPoints.length > 0 ? s.bulletPoints : [cleanTopic]).slice(0, 4);

      const cardX = photoData ? (imageOnLeft ? 4.22 : 0.52) : 0.52;
      const cardW = photoData ? 5.26 : 8.96;
      const photoX = imageOnLeft ? 0.52 : 6.02;

      // Enlarged centered text card
      slide.addShape(pptx.ShapeType.roundRect, {
        x: cardX,
        y: 0.9,
        w: cardW,
        h: 4.36,
        rectRadius: 0.14,
        fill: { color: DEMO_CARD_DARK },
        line: { color: '334155', pt: 1 },
      });
      slide.addShape(pptx.ShapeType.rect, {
        x: cardX + 0.24,
        y: 0.9,
        w: cardW - 0.48,
        h: 0.07,
        fill: { color: DEMO_GOLD },
        line: { type: 'none' },
      });

      const textX = cardX + 0.28;
      const textW = cardW - 0.56;
      let cursorY = 1.12;

      const kickerText =
        s.slideRole === 'case-study'
          ? 'กรณีศึกษา'
          : s.slideRole === 'review'
            ? 'สรุปทบทวน'
            : s.slideRole === 'summary'
              ? 'สรุปประเด็นสำคัญ'
              : cleanTopic;

      slide.addText(kickerText, {
        x: textX,
        y: cursorY,
        w: textW,
        h: 0.28,
        fontFace: FONT,
        fontSize: 13,
        bold: true,
        color: DEMO_GOLD,
        margin: 0,
      });
      cursorY += 0.3;

      slide.addText(cleanTitle, {
        x: textX,
        y: cursorY,
        w: textW,
        h: 0.86,
        fontFace: FONT,
        fontSize: 23,
        bold: true,
        color: 'FFFFFF',
        valign: 'top',
        fit: 'shrink',
        margin: 0,
      });
      cursorY += 0.92;

      slide.addShape(pptx.ShapeType.rect, {
        x: textX,
        y: cursorY,
        w: 0.62,
        h: 0.055,
        fill: { color: DEMO_GOLD },
        line: { type: 'none' },
      });
      cursorY += 0.2;

      const availH = 5.08 - cursorY;
      const rowH = Math.min(0.84, availH / Math.max(1, bullets.length));
      bullets.forEach((bp, idx) => {
        const item = splitNumberedItem(bp, idx);
        const y = cursorY + idx * rowH;
        slide.addText(item.num, {
          x: textX,
          y,
          w: 0.42,
          h: 0.34,
          fontFace: FONT,
          fontSize: 14.5,
          bold: true,
          color: DEMO_GOLD,
          margin: 0,
        });
        slide.addText(item.text, {
          x: textX + 0.44,
          y,
          w: textW - 0.44,
          h: rowH - 0.04,
          fontFace: FONT,
          fontSize: 14.5,
          bold: true,
          color: 'F8FAFC',
          valign: 'top',
          fit: 'shrink',
          margin: 0,
        });
      });

      if (photoData) {
        placeFramedContainPhoto(
          slide,
          photoData,
          photoDims,
          { x: photoX, y: 0.9, w: 3.46, h: 4.36 },
          'center'
        );
      }

      placeSpuLogo(slide, bgStyle, hasCustomBackdrop ? bgStyle.isDarkCanvas : true);
    }

    // Add optional discreet page number matching live preview setting
    placePageNumber(
      slide,
      s.slideNumber,
      slidesForExport.length,
      bgStyle,
      hasCustomBackdrop ? bgStyle.isDarkCanvas : !isLightDefaultLayout
    );

    // Guarantee Speaker Notes on EVERY slide (sanitized; synthesize fallback if empty so Auto & Weekly always have notes)
    const extraNotes: string[] = [];
    const cleanedSpeakerNote = s.speakerNotes ? sanitizeStage6SlideCopy(s.speakerNotes).trim() : '';
    if (cleanedSpeakerNote) {
      extraNotes.push(cleanedSpeakerNote);
    } else if (s.slideRole !== 'image-sources') {
      const bulletDigest = (s.bulletPoints || [])
        .slice(0, 3)
        .map((b) => sanitizeStage6SlideCopy(b))
        .filter(Boolean)
        .join(' · ');
      extraNotes.push(
        bulletDigest
          ? `บทบรรยายสไลด์ที่ ${s.slideNumber} (${cleanTitle}): อธิบายประเด็นสำคัญ ได้แก่ ${bulletDigest} พร้อมยกตัวอย่างประกอบเพื่อให้ผู้เรียนเข้าใจและนำไปประยุกต์ใช้ได้จริง`
          : `บทบรรยายสไลด์ที่ ${s.slideNumber} (${cleanTitle}): สรุปประเด็นสำคัญของหัวข้อ "${cleanTopic}" และเชื่อมโยงสู่ตัวอย่างการใช้งานจริง`
      );
    } else {
      extraNotes.push(
        'สไลด์หน้าสุดท้ายนี้รวบรวมแหล่งที่มาของภาพประกอบทุกภาพจาก Pixabay และ Pexels พร้อมลิงก์ Google Sheet และโฟลเดอร์ Asset ประจำรายวิชา'
      );
    }
    if (s.aiImagePrompt) extraNotes.push(`AI Image Prompt: ${s.aiImagePrompt}`);
    if (s.cc0SearchKeywords || s.imageKeywords) {
      extraNotes.push(`Pixabay/Pexels Keywords: ${s.cc0SearchKeywords || s.imageKeywords}`);
    }
    if (extraNotes.length > 0) {
      slide.addNotes(normalizeThaiDigits(extraNotes.join('\n\n')));
    }
  }

  onProgress?.(92, 'กำลังบีบอัดและสร้างไฟล์สไลด์ 16:9...');
  const out = await pptx.write({ outputType: 'blob' });
  onProgress?.(100, 'สร้างไฟล์สไลด์เสร็จสมบูรณ์');
  return out as Blob;
}
