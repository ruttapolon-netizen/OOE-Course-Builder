import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, FolderOpen, Image as ImageIcon, Table2 } from 'lucide-react';
import type {
  SlideDesignConfig,
  SlideGalleryItem,
  SlideItem,
  SlideLayoutType,
  SlideThemeConfig,
} from '../types/studio';
import { SpuSlideLogo } from '../utils/stage6SpuLogo';
import { sanitizeStage6SlideCopy } from '../utils/stage6ExportAudit';
import {
  resolveEffectiveSlideBackground,
  ResolvedSlideVisualStyle,
} from '../utils/stage6Backgrounds';

export interface SlideImageSourceEntry {
  slideNumber: number;
  slideTitle: string;
  credit: string;
  license?: string;
  sourceUrl?: string;
}

interface Stage6Canvas10LayoutsProps {
  slide: SlideItem;
  allSlides?: SlideItem[];
  totalSlides: number;
  weekLabel: string;
  topicTitle: string;
  courseLabel: string;
  theme: SlideThemeConfig;
  designConfig?: Partial<SlideDesignConfig>;
  fontCss: string;
  deckBackgroundUrl?: string;
  deckBackgroundCredit?: string;
  deckBackgroundSourceUrl?: string;
  deckBackgroundOverlayOpacity?: number;
  deckBackgroundOverlayTone?: 'light' | 'dark';
  attributionSheetUrl?: string;
  assetFolderUrl?: string;
  onUpdateSlide: (patch: Partial<SlideItem>) => void;
}

/**
 * Auto-growing textarea that wraps Thai text cleanly with ZERO clipping or hidden lines.
 */
function AutoWrapTextarea({
  value,
  onChange,
  placeholder,
  className = '',
  style,
  title,
  minRows = 1,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  title?: string;
  minRows?: number;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={minRows}
      value={value}
      placeholder={placeholder}
      title={title}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full resize-none overflow-hidden whitespace-pre-wrap break-words ${className}`}
      style={style}
    />
  );
}

/**
 * Strips any accidental course code (e.g. "วิชา: LSM13267", "LSM13267", "CMM11367")
 * or top/bottom metadata noise so slides display ONLY clean teaching topics.
 */
export function sanitizeSlideTeachingTopic(raw?: string, fallbackTopic?: string): string {
  const cleaned = sanitizeStage6SlideCopy(raw || '')
    .replace(/(?:รายวิชา|วิชา)\s*[:：]?\s*[A-Za-z]{2,6}\s*-?\s*\d{3,6}[^\n·|]*/gi, '')
    .replace(/\b[A-Z]{2,6}\s*-?\s*\d{3,6}\b/g, '')
    .replace(/ปกหน้า\s*\([^)]*\)/g, '')
    .replace(/SLO\s*[\d.,\s-]+/gi, '')
    .replace(/\b\d+(?:\.\d+)?\s*นาที\b/g, '')
    .replace(/สัปดาห์ที่\s*\d+\s*[:：-]?\s*/g, '')
    .replace(/^\s*[·•|:\-–—]+\s*/g, '')
    .replace(/\s*[·•|:\-–—]+\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (cleaned) return cleaned;
  const cleanFallback = sanitizeStage6SlideCopy(fallbackTopic || '')
    .replace(/(?:รายวิชา|วิชา)\s*[:：]?\s*[A-Za-z]{2,6}\s*-?\s*\d{3,6}[^\n·|]*/gi, '')
    .replace(/\b[A-Z]{2,6}\s*-?\s*\d{3,6}\b/g, '')
    .replace(/สัปดาห์ที่\s*\d+\s*[:：-]?\s*/g, '')
    .trim();
  return cleanFallback || 'หัวข้อการเรียนรู้';
}

export function collectSlideImageSources(
  slides: SlideItem[],
  deckBackgroundUrl?: string,
  deckBackgroundCredit?: string,
  deckBackgroundSourceUrl?: string
): SlideImageSourceEntry[] {
  const entries: SlideImageSourceEntry[] = [];
  const seen = new Set<string>();

  if (deckBackgroundUrl?.trim()) {
    const ref =
      deckBackgroundSourceUrl?.trim() ||
      (deckBackgroundUrl.startsWith('http') ? deckBackgroundUrl.trim() : '');
    entries.push({
      slideNumber: 0,
      slideTitle: 'พื้นหลังชุดสไลด์',
      credit: deckBackgroundCredit?.trim() || 'ภาพพื้นหลังชุดสไลด์',
      sourceUrl: ref || undefined,
    });
  }

  for (const s of slides || []) {
    if (s.slideRole === 'image-sources') continue;
    const primaryUrl = s.imageUrl?.trim();
    if (primaryUrl) {
      const credit =
        s.imageCredit?.trim() ||
        (s.imageSourceType === 'ai-generated'
          ? 'AI Generated Illustration (Gemini)'
          : s.imageSourceType === 'upload'
            ? `ภาพอัปโหลดโดยผู้สอน${s.imageFileName ? ` (${s.imageFileName})` : ''}`
            : 'Pixabay / Pexels (Free License)');
      const sourceUrl =
        s.imageSourceUrl?.trim() || (primaryUrl.startsWith('http') ? primaryUrl : undefined);
      const dedupeKey = `${s.slideNumber}::${sourceUrl || credit}`;
      if (!seen.has(dedupeKey)) {
        seen.add(dedupeKey);
        entries.push({
          slideNumber: s.slideNumber,
          slideTitle: sanitizeSlideTeachingTopic(s.title, `สไลด์ที่ ${s.slideNumber}`),
          credit,
          license: s.imageLicense?.trim() || undefined,
          sourceUrl,
        });
      }
    }

    if (Array.isArray(s.galleryItems)) {
      s.galleryItems.forEach((g, gIdx) => {
        const gUrl = g?.url?.trim();
        if (!gUrl || (gIdx === 0 && gUrl === primaryUrl)) return;
        const credit = g.credit?.trim() || 'Pixabay / Pexels (Free License)';
        const sourceUrl = g.sourceUrl?.trim() || (gUrl.startsWith('http') ? gUrl : undefined);
        const dedupeKey = `${s.slideNumber}::g${gIdx}::${sourceUrl || credit}`;
        if (!seen.has(dedupeKey)) {
          seen.add(dedupeKey);
          entries.push({
            slideNumber: s.slideNumber,
            slideTitle: sanitizeSlideTeachingTopic(s.title, `สไลด์ที่ ${s.slideNumber}`),
            credit,
            license: g.license?.trim() || undefined,
            sourceUrl,
          });
        }
      });
    }

    if (Array.isArray(s.cardImages)) {
      s.cardImages.forEach((ci, cIdx) => {
        const cUrl = ci?.url?.trim();
        if (!cUrl) return;
        const credit = ci.credit?.trim() || 'Pixabay / Pexels (Free License)';
        const sourceUrl = ci.sourceUrl?.trim() || (cUrl.startsWith('http') ? cUrl : undefined);
        const dedupeKey = `${s.slideNumber}::card${cIdx}::${sourceUrl || credit}`;
        if (!seen.has(dedupeKey)) {
          seen.add(dedupeKey);
          entries.push({
            slideNumber: s.slideNumber,
            slideTitle: `${sanitizeSlideTeachingTopic(s.title, `สไลด์ที่ ${s.slideNumber}`)} (การ์ด ${cIdx + 1})`,
            credit,
            license: ci.license?.trim() || undefined,
            sourceUrl,
          });
        }
      });
    }
  }

  return entries;
}

function splitCardText(
  raw: string,
  fallbackHeading: string,
  isOutcomes = false
): { heading: string; body: string } {
  const clean = sanitizeStage6SlideCopy(raw || '', isOutcomes).trim();
  const colonIdx = clean.indexOf(':');
  if (colonIdx > 0 && colonIdx <= 44) {
    return {
      heading: clean.slice(0, colonIdx).trim(),
      body: clean.slice(colonIdx + 1).trim(),
    };
  }
  const dashIdx = clean.indexOf('—');
  if (dashIdx > 0 && dashIdx <= 44) {
    return {
      heading: clean.slice(0, dashIdx).trim(),
      body: clean.slice(dashIdx + 1).trim(),
    };
  }
  return {
    heading: isOutcomes ? '' : fallbackHeading,
    body: clean,
  };
}

function combineCardText(heading: string, body: string): string {
  const h = heading.trim();
  const b = body.trim();
  if (!h) return b;
  if (!b) return h;
  return `${h}: ${b}`;
}

function normalizeToDemoLayout(layout?: SlideLayoutType): SlideLayoutType {
  switch (layout) {
    case 'title':
      return 'title-hero';
    case 'two-column':
    case 'split-screen':
      return 'split-left-right';
    case 'card-grid':
      return 'hero-3cards';
    case 'process-steps':
      return 'timeline-steps';
    case 'dark-focus':
      return 'visual-top-bottom';
    default:
      return layout || 'split-left-right';
  }
}

/**
 * Resolves remote image URLs resiliently: if direct browser loading fails (e.g., CDN/hotlink block),
 * automatically falls back to `/api/studio/stage6-image-proxy` so slides NEVER show broken image boxes.
 */
function useResilientImageSrc(src?: string): {
  resolvedSrc: string | undefined;
  failed: boolean;
  handleError: () => void;
} {
  const [proxySrc, setProxySrc] = useState<string | undefined>(undefined);
  const [triedProxy, setTriedProxy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setProxySrc(undefined);
    setTriedProxy(false);
    setFailed(false);
  }, [src]);

  const handleError = () => {
    if (!src) {
      setFailed(true);
      return;
    }
    if (!triedProxy && /^https:\/\//i.test(src)) {
      setTriedProxy(true);
      fetch(`/api/studio/stage6-image-proxy?url=${encodeURIComponent(src)}`, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((json: { dataUrl?: string } | null) => {
          if (json?.dataUrl && json.dataUrl.startsWith('data:image/')) {
            setProxySrc(json.dataUrl);
          } else {
            setFailed(true);
          }
        })
        .catch(() => setFailed(true));
      return;
    }
    setFailed(true);
  };

  return {
    resolvedSrc: proxySrc || src,
    failed,
    handleError,
  };
}

/**
 * Renders the full-bleed background layer (Solid / Gradient / Pattern / Uploaded or CC0 Image + Scrim)
 * underneath all slide content so every layout responds live to user background settings.
 */
function SlideBackgroundLayer({
  bgStyle,
  defaultDark = false,
}: {
  bgStyle: ResolvedSlideVisualStyle;
  defaultDark?: boolean;
}) {
  const { resolvedSrc, failed, handleError } = useResilientImageSrc(bgStyle.imageUrl);
  const useCustomBg = bgStyle.mode !== 'theme' || bgStyle.patternId !== 'none';

  return (
    <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
      {/* Base solid or gradient fill */}
      {useCustomBg ? (
        <div
          className="absolute inset-0"
          style={{
            backgroundColor: bgStyle.baseBgHex,
            backgroundImage: bgStyle.gradientCss,
          }}
        />
      ) : (
        <div
          className="absolute inset-0"
          style={
            defaultDark
              ? {
                  backgroundColor: bgStyle.heroBgHex,
                  backgroundImage: `linear-gradient(135deg, ${bgStyle.heroBgHex} 0%, #1E293B 58%, #111827 100%)`,
                }
              : {
                  backgroundColor: bgStyle.baseBgHex,
                  backgroundImage: 'none',
                }
          }
        />
      )}

      {/* Uploaded or CC0 Background Image */}
      {bgStyle.mode === 'image' && resolvedSrc && !failed && (
        <img
          src={resolvedSrc}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={handleError}
          className={`absolute inset-0 w-full h-full select-none ${
            bgStyle.imageFit === 'contain' ? 'object-contain' : 'object-cover'
          }`}
        />
      )}

      {/* Translucent readability scrim over background image */}
      {bgStyle.mode === 'image' && resolvedSrc && !failed && bgStyle.overlayOpacity > 0 && (
        <div
          className="absolute inset-0"
          style={{
            backgroundColor:
              bgStyle.overlayTone === 'dark'
                ? `rgba(11, 17, 32, ${bgStyle.overlayOpacity})`
                : `rgba(255, 255, 255, ${bgStyle.overlayOpacity})`,
          }}
        />
      )}

      {/* Optional subtle vector pattern layer */}
      {bgStyle.patternCss && (
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: bgStyle.patternCss,
            backgroundRepeat: 'repeat',
          }}
        />
      )}
    </div>
  );
}

/**
 * Clean proportional framed image container:
 * Keeps natural aspect ratio (`object-contain`) inside a balanced frame so images NEVER
 * stretch, crop, or overwhelm the text card, with ZERO caption text beneath the image.
 */
function NaturalImageFrame({
  src,
  alt,
  className = '',
  lightFrame = false,
}: {
  src?: string;
  alt: string;
  className?: string;
  lightFrame?: boolean;
}) {
  const { resolvedSrc, failed, handleError } = useResilientImageSrc(src);

  if (resolvedSrc && !failed) {
    return (
      <div
        className={`w-full h-full flex items-center justify-center overflow-hidden rounded-2xl border p-2 shadow-lg ${
          lightFrame
            ? 'bg-white/95 border-slate-300/80'
            : 'bg-[#12151E]/90 border-white/15'
        } ${className}`}
      >
        <img
          src={resolvedSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={handleError}
          className="max-w-full max-h-full w-auto h-auto object-contain rounded-xl select-none"
        />
      </div>
    );
  }

  return (
    <div
      className={`w-full h-full flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed ${
        lightFrame
          ? 'border-slate-300 bg-white/70 text-slate-600'
          : 'border-white/20 bg-white/[0.04] text-slate-300'
      } ${className}`}
    >
      <ImageIcon className="w-6 h-6 text-[#F2C96B]/85" />
      <span className="text-xs font-semibold">พื้นที่ภาพประกอบ (Pixabay / Pexels)</span>
    </div>
  );
}

/**
 * Checks whether a card has concise text that leaves open space suitable for an inline contextual illustration.
 */
export function hasSparseCardText(heading: string, body: string, maxChars = 175): boolean {
  const combinedLen = `${heading || ''} ${body || ''}`.trim().length;
  return combinedLen <= maxChars;
}

/**
 * Compact aspect-ratio-preserved illustration embedded inside a card's spare space
 * (matching reference slide style: clean framing, zero distortion, zero caption text).
 */
function CardInlineIllustration({
  src,
  alt,
  className = '',
  imgClassName = '',
}: {
  src?: string;
  alt: string;
  className?: string;
  imgClassName?: string;
}) {
  const { resolvedSrc, failed, handleError } = useResilientImageSrc(src);

  if (!resolvedSrc || failed) return null;

  return (
    <div className={`flex items-center justify-center overflow-hidden ${className}`}>
      <img
        src={resolvedSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={handleError}
        className={`max-w-full max-h-full w-auto h-auto object-contain rounded-lg select-none ${imgClassName}`}
      />
    </div>
  );
}

export function Stage6Canvas10Layouts({
  slide,
  allSlides,
  totalSlides,
  topicTitle,
  theme,
  designConfig,
  fontCss,
  deckBackgroundUrl,
  deckBackgroundCredit,
  deckBackgroundSourceUrl,
  deckBackgroundOverlayOpacity,
  deckBackgroundOverlayTone,
  attributionSheetUrl,
  assetFolderUrl,
  onUpdateSlide,
}: Stage6Canvas10LayoutsProps) {
  const bgStyle = useMemo(
    () =>
      resolveEffectiveSlideBackground({
        slide,
        designConfig,
        theme,
        deckBackgroundUrl,
        deckBackgroundOverlayOpacity,
        deckBackgroundOverlayTone,
      }),
    [
      slide,
      designConfig,
      theme,
      deckBackgroundUrl,
      deckBackgroundOverlayOpacity,
      deckBackgroundOverlayTone,
    ]
  );

  // Foreground photo strictly uses slide.imageUrl (background image is rendered as actual slide backdrop)
  const effectivePhotoUrl = (slide.imageUrl || '').trim();
  const layout = normalizeToDemoLayout(slide.layout);
  const cleanTeachingTopic = sanitizeSlideTeachingTopic(topicTitle, slide.title);
  const cleanTitleValue = sanitizeStage6SlideCopy(slide.title || '');

  const hasCustomBackdrop = bgStyle.mode !== 'theme';
  const GOLD = bgStyle.heroGoldHex;
  const PRIMARY = bgStyle.primaryHex;
  const ACCENT = bgStyle.accentHex;
  const HEADER_BG = bgStyle.headerBgHex;
  const HEADER_TEXT = bgStyle.headerTextHex;
  const HEADER_IS_DARK = bgStyle.headerIsDark;
  const CARD_TRANSLUCENT_CLS = bgStyle.cardStyle === 'translucent' ? 'backdrop-blur-sm' : '';

  const darkInlineInputCls =
    'bg-transparent rounded px-1 -mx-1 border border-transparent hover:border-dashed hover:border-[#F2C96B]/60 focus:border-[#F2C96B] focus:bg-black/35 focus:outline-none transition-colors';
  const lightInlineInputCls =
    'bg-transparent rounded px-1 -mx-1 border border-transparent hover:border-dashed hover:border-[#1E3A8A]/45 focus:border-[#1E3A8A] focus:bg-white/85 focus:outline-none transition-colors';

  const headerSafePadCls =
    bgStyle.logoPosition === 'top-right'
      ? 'pr-44'
      : bgStyle.logoPosition === 'top-left'
        ? 'pl-44'
        : '';

  const updateBulletAt = (index: number, nextValue: string, minLength = 3) => {
    const next = [...slide.bulletPoints];
    while (next.length <= Math.max(index, minLength - 1)) {
      next.push('');
    }
    next[index] = nextValue;
    onUpdateSlide({ bulletPoints: next });
  };

  const getGalleryItems = (): SlideGalleryItem[] => {
    if (slide.galleryItems && slide.galleryItems.length >= 2) {
      return slide.galleryItems.slice(0, 3);
    }
    return [
      { url: slide.imageUrl, caption: '', credit: slide.imageCredit },
      { url: undefined, caption: '' },
      { url: undefined, caption: '' },
    ];
  };

  const getComparisonData = () => {
    const isQaSlide = slide.slideRole === 'questions';
    const leftHeader = sanitizeStage6SlideCopy(
      slide.tableHeaders?.[0] || (isQaSlide ? 'คำถามท้ายบท' : 'ประเด็นที่ 1')
    );
    const rightHeader = sanitizeStage6SlideCopy(
      slide.tableHeaders?.[1] || (isQaSlide ? 'แนวคำตอบ' : 'ประเด็นที่ 2')
    );
    const baseRows =
      slide.tableRows && slide.tableRows.length > 0
        ? slide.tableRows.map((r) => [
            sanitizeStage6SlideCopy(r[0] || ''),
            sanitizeStage6SlideCopy(r[1] || r[r.length - 1] || ''),
          ])
        : [
            [
              sanitizeStage6SlideCopy(
                slide.bulletPoints[0] || (isQaSlide ? 'คำถามข้อที่ 1' : 'ข้อมูลฝั่งซ้าย')
              ),
              sanitizeStage6SlideCopy(
                slide.bulletPoints[1] || (isQaSlide ? 'แนวคำตอบข้อที่ 1' : 'ข้อมูลฝั่งขวา')
              ),
            ],
            [
              sanitizeStage6SlideCopy(
                slide.bulletPoints[2] || (isQaSlide ? 'คำถามข้อที่ 2' : 'ข้อมูลเพิ่มเติม')
              ),
              sanitizeStage6SlideCopy(
                slide.bulletPoints[3] || (isQaSlide ? 'แนวคำตอบข้อที่ 2' : 'ข้อสังเกตเพิ่มเติม')
              ),
            ],
          ];
    return { leftHeader, rightHeader, rows: baseRows.slice(0, 3), isQaSlide };
  };

  const imageSourcesList = useMemo(
    () =>
      collectSlideImageSources(
        allSlides || [],
        designConfig?.backgroundImageUrl || deckBackgroundUrl,
        designConfig?.backgroundImageCredit || deckBackgroundCredit,
        designConfig?.backgroundImageSourceUrl || deckBackgroundSourceUrl
      ),
    [
      allSlides,
      designConfig?.backgroundImageUrl,
      designConfig?.backgroundImageCredit,
      designConfig?.backgroundImageSourceUrl,
      deckBackgroundUrl,
      deckBackgroundCredit,
      deckBackgroundSourceUrl,
    ]
  );

  const spuCornerBadge = (surfaceIsDark: boolean) => {
    if (bgStyle.logoPosition === 'hidden') return null;
    const posCls =
      bgStyle.logoPosition === 'top-left' ? 'top-2.5 left-3.5' : 'top-2.5 right-3.5';
    return (
      <div className={`absolute ${posCls} z-30`}>
        <SpuSlideLogo variant={surfaceIsDark ? 'dark' : 'light'} />
      </div>
    );
  };

  const pageNumberBadge = (surfaceIsDark: boolean) => {
    if (!bgStyle.showPageNumber) return null;
    return (
      <div
        className={`absolute bottom-2 right-3.5 z-30 text-[10px] sm:text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md pointer-events-none select-none ${
          surfaceIsDark
            ? 'bg-black/35 text-slate-200 border border-white/10'
            : 'bg-white/75 text-slate-600 border border-slate-300/70'
        }`}
      >
        {String(slide.slideNumber).padStart(2, '0')} / {String(totalSlides || 1).padStart(2, '0')}
      </div>
    );
  };

  const headerBandBorderStyle =
    bgStyle.headerStyle === 'minimal-clean'
      ? { borderBottom: `3px solid ${PRIMARY}` }
      : undefined;

  // Helper: card surface styling for light-canvas vs dark-canvas layouts
  const getSurfaceCardStyle = (darkCard: boolean): React.CSSProperties => {
    const baseBorder = darkCard ? 'rgba(255,255,255,0.16)' : '#CBD5E1';
    return {
      backgroundColor:
        bgStyle.cardStyle === 'translucent'
          ? darkCard
            ? 'rgba(22, 27, 40, 0.80)'
            : 'rgba(255, 255, 255, 0.86)'
          : darkCard
            ? '#202636'
            : '#FFFFFF',
      borderTopColor: baseBorder,
      borderRightColor: baseBorder,
      borderBottomColor: baseBorder,
      borderLeftColor: baseBorder,
    };
  };

  // =========================================================================
  // FINAL SLIDE: แหล่งที่มาของภาพและไฟล์ Asset (Compact — Zero Overflow + Sheet/Drive Links)
  // =========================================================================
  if (slide.slideRole === 'image-sources') {
    const displayedSources = imageSourcesList.slice(0, 8);
    const remainingCount = Math.max(0, imageSourcesList.length - displayedSources.length);
    const bodyDark = bgStyle.isDarkCanvas;
    return (
      <div
        className="w-full aspect-[16/9] rounded-xl overflow-hidden border border-slate-800 shadow-sm relative flex flex-col select-text"
        style={{ fontFamily: fontCss }}
      >
        <SlideBackgroundLayer bgStyle={bgStyle} defaultDark={false} />
        {spuCornerBadge(HEADER_IS_DARK)}
        {pageNumberBadge(bodyDark)}

        <div
          className={`relative z-10 px-7 sm:px-9 py-4 shrink-0 flex flex-col gap-0.5 ${headerSafePadCls}`}
          style={{ backgroundColor: HEADER_BG, ...headerBandBorderStyle }}
        >
          <span
            className="text-xs font-bold tracking-wide"
            style={{ color: HEADER_IS_DARK ? GOLD : PRIMARY }}
          >
            {cleanTeachingTopic} · แหล่งภาพ Pixabay &amp; Pexels ({imageSourcesList.length} ภาพ)
          </span>
          <input
            type="text"
            value={cleanTitleValue || 'แหล่งที่มาของภาพและไฟล์ Asset'}
            onChange={(e) => onUpdateSlide({ title: e.target.value })}
            className={`w-full text-xl sm:text-2xl font-extrabold leading-tight ${
              HEADER_IS_DARK ? darkInlineInputCls : lightInlineInputCls
            }`}
            style={{ color: HEADER_TEXT }}
          />
        </div>

        {/* Clean 2-column compact summary (no overflowing raw URLs) */}
        <div className="relative z-10 flex-1 min-h-0 px-7 sm:px-9 py-3.5 flex flex-col justify-between gap-2.5 overflow-hidden">
          {displayedSources.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
              {displayedSources.map((entry, idx) => (
                <div
                  key={`${entry.slideNumber}-${idx}`}
                  className={`flex items-start gap-2.5 px-3 py-2 rounded-lg border min-w-0 ${CARD_TRANSLUCENT_CLS}`}
                  style={getSurfaceCardStyle(bodyDark)}
                >
                  <span
                    className="text-xs font-extrabold tabular-nums shrink-0 px-1.5 py-0.5 rounded text-white"
                    style={{ backgroundColor: PRIMARY }}
                  >
                    {entry.slideNumber > 0 ? `#${entry.slideNumber}` : 'BG'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div
                      className="text-xs sm:text-[13px] font-bold leading-snug line-clamp-1"
                      style={{ color: bodyDark ? '#F8FAFC' : '#111827' }}
                    >
                      {entry.slideTitle}
                    </div>
                    <div
                      className="text-[11px] font-semibold line-clamp-1"
                      style={{ color: bodyDark ? '#CBD5E1' : '#475569' }}
                    >
                      {entry.credit}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-2">
              <div className="w-10 h-0.5" style={{ backgroundColor: PRIMARY }} />
              <div
                className="text-sm sm:text-base font-bold"
                style={{ color: bodyDark ? '#F8FAFC' : PRIMARY }}
              >
                แหล่งที่มาภาพประกอบจะรวบรวมไว้อัตโนมัติใน Google Sheet และโฟลเดอร์ Asset
              </div>
            </div>
          )}

          {/* Dedicated Google Sheet & Asset Folder bar */}
          <div
            className={`shrink-0 rounded-xl border-2 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 ${CARD_TRANSLUCENT_CLS}`}
            style={{
              ...getSurfaceCardStyle(bodyDark),
              borderColor: bodyDark ? 'rgba(255,255,255,0.2)' : `${PRIMARY}33`,
            }}
          >
            <div className="min-w-0 flex-1">
              <div
                className="text-xs sm:text-[13px] font-extrabold"
                style={{ color: bodyDark ? GOLD : PRIMARY }}
              >
                รายการแหล่งที่มาฉบับเต็ม (Google Sheet) และไฟล์ภาพต้นฉบับทั้งหมดในโฟลเดอร์ Asset
              </div>
              <div
                className="text-[11px] font-semibold"
                style={{ color: bodyDark ? '#CBD5E1' : '#475569' }}
              >
                {remainingCount > 0
                  ? `แสดงตัวอย่าง ${displayedSources.length} ภาพ (และอีก ${remainingCount} ภาพครบทุกหน้าใน Google Sheet)`
                  : 'บันทึก URL ต้นฉบับ ชื่อผู้สร้าง และสิทธิ์ใช้งาน Pixabay/Pexels ครบทุกภาพใน Google Sheet'}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {attributionSheetUrl ? (
                <a
                  href={attributionSheetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <Table2 className="w-3.5 h-3.5" />
                  เปิด Google Sheet
                  <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                  <Table2 className="w-3.5 h-3.5" />
                  พร้อมส่งออก Google Sheet
                </span>
              )}
              {assetFolderUrl && (
                <a
                  href={assetFolderUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-600 text-white hover:bg-blue-700"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  โฟลเดอร์ Asset
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 1. COVER / BACK COVER HERO (Centered Text Card + Proportional Framed Photo + SPU Logo)
  // =========================================================================
  const isCoverOrBackCover =
    layout === 'title-hero' ||
    slide.slideRole === 'cover' ||
    slide.slideRole === 'back-cover';

  if (isCoverOrBackCover) {
    const isBack = slide.slideRole === 'back-cover';
    const rawSub = isBack
      ? sanitizeStage6SlideCopy(slide.subtitle || `จบบทเรียน: ${cleanTeachingTopic}`)
      : sanitizeSlideTeachingTopic(slide.subtitle, cleanTeachingTopic);
    const canvasDark = hasCustomBackdrop ? bgStyle.isDarkCanvas : true;
    const cardDark = canvasDark;

    return (
      <div
        className="w-full aspect-[16/9] rounded-xl overflow-hidden border border-slate-800 shadow-sm relative flex items-center select-text"
        style={{ fontFamily: fontCss }}
      >
        <SlideBackgroundLayer bgStyle={bgStyle} defaultDark={true} />
        {spuCornerBadge(canvasDark)}
        {pageNumberBadge(canvasDark)}

        <div className="relative z-10 w-full h-full px-7 sm:px-11 py-9 pt-14 flex items-center gap-6 sm:gap-8">
          {/* Enlarged centered headline card */}
          <div
            className={`flex-[1.18] min-w-0 flex flex-col justify-center gap-4 border rounded-2xl p-6 sm:p-8 shadow-2xl ${CARD_TRANSLUCENT_CLS}`}
            style={getSurfaceCardStyle(cardDark)}
          >
            <div
              className="w-14 h-1 rounded-full shrink-0"
              style={{ backgroundColor: cardDark ? GOLD : PRIMARY }}
            />
            <AutoWrapTextarea
              minRows={2}
              value={cleanTitleValue}
              onChange={(val) => onUpdateSlide({ title: val })}
              className={`text-2xl sm:text-4xl lg:text-[40px] font-extrabold leading-[1.2] ${
                cardDark ? darkInlineInputCls : lightInlineInputCls
              }`}
              style={{ color: cardDark ? '#FFFFFF' : '#0F172A' }}
              title="คลิกเพื่อแก้ไขหัวข้อสไลด์"
            />
            <AutoWrapTextarea
              minRows={1}
              value={rawSub}
              onChange={(val) => onUpdateSlide({ subtitle: val })}
              placeholder={isBack ? `จบบทเรียน: ${cleanTeachingTopic}` : cleanTeachingTopic}
              className={`text-base sm:text-xl font-bold leading-snug ${
                cardDark ? darkInlineInputCls : lightInlineInputCls
              }`}
              style={{ color: cardDark ? GOLD : PRIMARY }}
              title="คลิกเพื่อแก้ไขหัวข้อในการสอน"
            />
          </div>

          {/* Balanced framed photo on right */}
          {effectivePhotoUrl && (
            <div className="flex-[0.82] h-[82%] min-w-0">
              <NaturalImageFrame
                src={effectivePhotoUrl}
                alt={cleanTitleValue}
                lightFrame={!canvasDark}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. HERO 3-CARDS (Outcomes & 3-Point Concepts — Tall Cards with Per-Card Contextual Images)
  // =========================================================================
  if (layout === 'hero-3cards') {
    const isOutcomes = slide.slideRole === 'outcomes';
    const items = [0, 1, 2].map((idx) => {
      const raw =
        slide.bulletPoints[idx] ||
        (isOutcomes
          ? `ประยุกต์ใช้ความรู้เรื่อง${cleanTeachingTopic}ในงานจริงได้`
          : `ประเด็นที่ ${idx + 1}: ระบุรายละเอียดสั้นกระชับ`);
      return splitCardText(raw, `ประเด็นที่ ${idx + 1}`, isOutcomes);
    });
    const cardUrls = [0, 1, 2].map((idx) => (slide.cardImages?.[idx]?.url || '').trim());
    const hasPerCardImages = cardUrls.some(Boolean);
    const bodyDark = bgStyle.isDarkCanvas;

    if (hasPerCardImages) {
      return (
        <div
          className="w-full aspect-[16/9] rounded-xl overflow-hidden border border-slate-800 shadow-sm relative flex flex-col select-text"
          style={{ fontFamily: fontCss }}
        >
          <SlideBackgroundLayer bgStyle={bgStyle} defaultDark={false} />
          {spuCornerBadge(HEADER_IS_DARK)}
          {pageNumberBadge(bodyDark)}

          <div
            className={`relative z-10 px-7 sm:px-9 py-3.5 shrink-0 ${headerSafePadCls}`}
            style={{ backgroundColor: HEADER_BG, ...headerBandBorderStyle }}
          >
            <AutoWrapTextarea
              minRows={1}
              value={
                isOutcomes && /ผลลัพธ์การเรียนรู้|เรียนวิชานี้แล้วได้อะไร/i.test(cleanTitleValue)
                  ? 'เมื่อเรียนสไลด์นี้จบแล้ว ผู้เรียนทำอะไรได้บ้าง?'
                  : cleanTitleValue
              }
              onChange={(val) => onUpdateSlide({ title: val })}
              className={`text-xl sm:text-2xl lg:text-[28px] font-extrabold leading-tight ${
                HEADER_IS_DARK ? darkInlineInputCls : lightInlineInputCls
              }`}
              style={{ color: HEADER_TEXT }}
            />
          </div>

          <div className="relative z-10 flex-1 min-h-0 px-6 sm:px-8 py-4 sm:py-5 grid grid-cols-3 gap-4 sm:gap-5">
            {items.map((item, idx) => {
              const cardImgUrl = cardUrls[idx];
              const showCardImg = Boolean(cardImgUrl) && hasSparseCardText(item.heading, item.body, 210);
              return (
                <div
                  key={idx}
                  className={`min-w-0 h-full flex flex-col justify-between gap-2.5 rounded-2xl p-4 border shadow-sm overflow-hidden ${CARD_TRANSLUCENT_CLS}`}
                  style={getSurfaceCardStyle(bodyDark)}
                >
                  <div className="flex flex-col gap-2 shrink-0">
                    <div
                      className="w-10 h-1 rounded-full"
                      style={{ backgroundColor: bodyDark ? GOLD : PRIMARY }}
                    />
                    {item.heading ? (
                      <>
                        <input
                          type="text"
                          value={`${idx + 1}. ${item.heading.replace(/^\d+\.\s*/, '')}`}
                          onChange={(e) =>
                            updateBulletAt(
                              idx,
                              combineCardText(e.target.value.replace(/^\d+\.\s*/, ''), item.body),
                              3
                            )
                          }
                          className={`w-full text-sm sm:text-base font-extrabold leading-snug ${
                            bodyDark ? darkInlineInputCls : lightInlineInputCls
                          }`}
                          style={{ color: bodyDark ? GOLD : PRIMARY }}
                        />
                        <AutoWrapTextarea
                          minRows={2}
                          value={item.body}
                          onChange={(val) =>
                            updateBulletAt(idx, combineCardText(item.heading, val), 3)
                          }
                          className={`text-xs sm:text-[15px] font-bold leading-snug ${
                            bodyDark ? darkInlineInputCls : lightInlineInputCls
                          }`}
                          style={{ color: bodyDark ? '#F8FAFC' : '#111827' }}
                        />
                      </>
                    ) : (
                      <AutoWrapTextarea
                        minRows={2}
                        value={`${idx + 1}. ${item.body.replace(/^\d+\.\s*/, '')}`}
                        onChange={(val) =>
                          updateBulletAt(idx, val.replace(/^\d+\.\s*/, ''), 3)
                        }
                        className={`text-xs sm:text-[16px] font-extrabold leading-snug ${
                          bodyDark ? darkInlineInputCls : lightInlineInputCls
                        }`}
                        style={{ color: bodyDark ? '#F8FAFC' : '#111827' }}
                      />
                    )}
                  </div>

                  {showCardImg && (
                    <div className="flex-1 min-h-0 w-full flex items-end justify-center pt-1">
                      <CardInlineIllustration
                        src={cardImgUrl}
                        alt={item.heading || item.body}
                        className="w-full h-full max-h-[150px] sm:max-h-[185px]"
                        imgClassName="shadow-sm border border-slate-200/70"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    const legacyDark = hasCustomBackdrop ? bgStyle.isDarkCanvas : true;
    return (
      <div
        className="w-full aspect-[16/9] rounded-xl overflow-hidden border border-slate-800 shadow-sm relative flex flex-col justify-between select-text"
        style={{ fontFamily: fontCss }}
      >
        <SlideBackgroundLayer bgStyle={bgStyle} defaultDark={true} />
        {spuCornerBadge(HEADER_IS_DARK)}
        {pageNumberBadge(bodyDark)}

        <div
          className={`relative z-10 px-7 sm:px-9 py-3.5 shrink-0 ${headerSafePadCls}`}
          style={{ backgroundColor: HEADER_BG, ...headerBandBorderStyle }}
        >
          <AutoWrapTextarea
            minRows={1}
            value={
              isOutcomes && /ผลลัพธ์การเรียนรู้|เรียนวิชานี้แล้วได้อะไร/i.test(cleanTitleValue)
                ? 'เมื่อเรียนสไลด์นี้จบแล้ว ผู้เรียนทำอะไรได้บ้าง?'
                : cleanTitleValue
            }
            onChange={(val) => onUpdateSlide({ title: val })}
            className={`text-xl sm:text-2xl lg:text-[28px] font-extrabold leading-tight ${
              HEADER_IS_DARK ? darkInlineInputCls : lightInlineInputCls
            }`}
            style={{ color: HEADER_TEXT }}
          />
        </div>

        {effectivePhotoUrl && (
          <div className="relative z-10 px-7 sm:px-9 py-2.5 flex-1 min-h-0 flex items-center justify-center">
            <div className="w-[62%] h-full max-h-full">
              <NaturalImageFrame
                src={effectivePhotoUrl}
                alt={cleanTitleValue}
                lightFrame={!legacyDark}
              />
            </div>
          </div>
        )}

        <div
          className="relative z-10 px-6 sm:px-8 py-4 shrink-0 grid grid-cols-3 gap-4 sm:gap-5"
          style={
            !hasCustomBackdrop && bgStyle.patternId === 'none'
              ? { backgroundColor: bgStyle.baseBgHex }
              : undefined
          }
        >
          {items.map((item, idx) => (
            <div
              key={idx}
              className={`min-w-0 flex flex-col gap-1.5 rounded-xl p-3 border shadow-sm ${CARD_TRANSLUCENT_CLS}`}
              style={getSurfaceCardStyle(bodyDark)}
            >
              <div className="flex items-center gap-2">
                <span
                  className="w-6 h-6 rounded-md text-xs font-extrabold text-white flex items-center justify-center shrink-0"
                  style={{ backgroundColor: PRIMARY }}
                >
                  {idx + 1}
                </span>
                {item.heading ? (
                  <input
                    type="text"
                    value={item.heading}
                    onChange={(e) =>
                      updateBulletAt(idx, combineCardText(e.target.value, item.body), 3)
                    }
                    className={`w-full text-sm sm:text-base font-extrabold leading-snug ${
                      bodyDark ? darkInlineInputCls : lightInlineInputCls
                    }`}
                    style={{ color: bodyDark ? GOLD : PRIMARY }}
                  />
                ) : (
                  <div
                    className="w-8 h-1 rounded-full"
                    style={{ backgroundColor: bodyDark ? GOLD : PRIMARY }}
                  />
                )}
              </div>
              <AutoWrapTextarea
                minRows={2}
                value={item.body}
                onChange={(val) =>
                  updateBulletAt(idx, item.heading ? combineCardText(item.heading, val) : val, 3)
                }
                className={`text-xs sm:text-[15px] font-bold leading-snug ${
                  bodyDark ? darkInlineInputCls : lightInlineInputCls
                }`}
                style={{ color: bodyDark ? '#F8FAFC' : '#111827' }}
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. FOUR-COLUMN GRID (2x2 Spacious Bold Cards + Contextual Image in Spare Bottom-Right Space)
  // =========================================================================
  if (layout === 'four-col-grid') {
    const items = [0, 1, 2, 3].map((idx) => {
      const raw = slide.bulletPoints[idx] || `มิติที่ ${idx + 1}: สรุปรายละเอียดสั้นกระชับ`;
      return splitCardText(raw, `มิติที่ ${idx + 1}`);
    });
    const bodyDark = bgStyle.isDarkCanvas;

    return (
      <div
        className="w-full aspect-[16/9] rounded-xl overflow-hidden border border-slate-800 shadow-sm relative flex flex-col select-text"
        style={{ fontFamily: fontCss }}
      >
        <SlideBackgroundLayer bgStyle={bgStyle} defaultDark={false} />
        {spuCornerBadge(HEADER_IS_DARK)}
        {pageNumberBadge(bodyDark)}

        <div
          className={`relative z-10 px-7 sm:px-9 py-3.5 shrink-0 ${headerSafePadCls}`}
          style={{ backgroundColor: HEADER_BG, ...headerBandBorderStyle }}
        >
          <AutoWrapTextarea
            minRows={1}
            value={cleanTitleValue}
            onChange={(val) => onUpdateSlide({ title: val })}
            className={`text-xl sm:text-2xl lg:text-[28px] font-extrabold leading-tight ${
              HEADER_IS_DARK ? darkInlineInputCls : lightInlineInputCls
            }`}
            style={{ color: HEADER_TEXT }}
          />
        </div>

        <div className="relative z-10 flex-1 min-h-0 px-7 sm:px-9 py-4 sm:py-5 flex items-stretch">
          <div className="w-full h-full grid grid-cols-2 grid-rows-2 gap-4">
            {items.map((item, idx) => {
              const accentColor =
                idx % 2 === 0 ? (bodyDark ? GOLD : PRIMARY) : ACCENT;
              const cardImgUrl = (slide.cardImages?.[idx]?.url || '').trim();
              const showCardImg = Boolean(cardImgUrl) && hasSparseCardText(item.heading, item.body, 165);
              return (
                <div
                  key={idx}
                  className={`min-w-0 h-full flex flex-col justify-between gap-1.5 rounded-2xl p-3.5 sm:p-4 pl-4 border-l-[6px] shadow-sm border overflow-hidden ${CARD_TRANSLUCENT_CLS}`}
                  style={{
                    ...getSurfaceCardStyle(bodyDark),
                    borderLeftColor: accentColor,
                  }}
                >
                  <div className="flex flex-col gap-1 min-w-0 shrink-0">
                    <input
                      type="text"
                      value={`${idx + 1}. ${item.heading.replace(/^\d+\.\s*/, '')}`}
                      onChange={(e) =>
                        updateBulletAt(
                          idx,
                          combineCardText(e.target.value.replace(/^\d+\.\s*/, ''), item.body),
                          4
                        )
                      }
                      className={`w-full text-sm sm:text-lg font-extrabold leading-snug ${
                        bodyDark ? darkInlineInputCls : lightInlineInputCls
                      }`}
                      style={{ color: accentColor }}
                    />
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="flex-1 min-w-0">
                        <AutoWrapTextarea
                          minRows={1}
                          value={item.body}
                          onChange={(val) =>
                            updateBulletAt(idx, combineCardText(item.heading, val), 4)
                          }
                          className={`text-xs sm:text-[15px] font-bold leading-snug ${
                            bodyDark ? darkInlineInputCls : lightInlineInputCls
                          }`}
                          style={{ color: bodyDark ? '#F8FAFC' : '#111827' }}
                        />
                      </div>
                    </div>
                  </div>

                  {showCardImg && (
                    <div className="flex-1 min-h-0 w-full flex items-end justify-end pt-1">
                      <CardInlineIllustration
                        src={cardImgUrl}
                        alt={item.heading}
                        className="w-[42%] max-w-[148px] h-full max-h-[82px] sm:max-h-[96px] justify-end"
                        imgClassName="border border-slate-200/70 shadow-xs"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 4. COMPARISON TABLE / Q&A (Spacious Centered 2-Col Cards + Bold Fonts)
  // =========================================================================
  if (layout === 'comparison-table') {
    const comp = getComparisonData();
    const defaultDark = !comp.isQaSlide;
    const bodyDark = hasCustomBackdrop ? bgStyle.isDarkCanvas : defaultDark;
    const updateHeader = (side: 0 | 1, val: string) => {
      const nextHeaders = [comp.leftHeader, comp.rightHeader];
      nextHeaders[side] = val;
      onUpdateSlide({ tableHeaders: nextHeaders, tableRows: comp.rows });
    };
    const updateCell = (rIdx: number, cIdx: 0 | 1, val: string) => {
      const nextRows = comp.rows.map((r) => [...r]);
      nextRows[rIdx][cIdx] = val;
      onUpdateSlide({
        tableHeaders: [comp.leftHeader, comp.rightHeader],
        tableRows: nextRows,
      });
    };

    return (
      <div
        className="w-full aspect-[16/9] rounded-xl overflow-hidden border border-slate-800 shadow-sm relative flex flex-col select-text"
        style={{ fontFamily: fontCss }}
      >
        <SlideBackgroundLayer bgStyle={bgStyle} defaultDark={defaultDark} />
        {spuCornerBadge(HEADER_IS_DARK)}
        {pageNumberBadge(bodyDark)}

        <div
          className={`relative z-10 px-7 sm:px-9 py-3.5 shrink-0 ${headerSafePadCls}`}
          style={{ backgroundColor: HEADER_BG, ...headerBandBorderStyle }}
        >
          <AutoWrapTextarea
            minRows={1}
            value={cleanTitleValue}
            onChange={(val) => onUpdateSlide({ title: val })}
            className={`text-xl sm:text-2xl lg:text-[28px] font-extrabold leading-tight ${
              HEADER_IS_DARK ? darkInlineInputCls : lightInlineInputCls
            }`}
            style={{ color: HEADER_TEXT }}
          />
        </div>

        <div className="relative z-10 flex-1 min-h-0 px-7 sm:px-9 py-4 flex items-stretch">
          <div className="w-full h-full grid grid-cols-2 gap-5 sm:gap-6">
            {[0, 1].map((side) => {
              const cIdx = side as 0 | 1;
              const colTitle = side === 0 ? comp.leftHeader : comp.rightHeader;
              const colBodyJoined = comp.rows.map((r) => r[cIdx] || '').join(' ');
              const colImgUrl = (slide.cardImages?.[side]?.url || (side === 1 ? effectivePhotoUrl : '')).trim();
              const showColImg =
                Boolean(colImgUrl) &&
                !comp.isQaSlide &&
                hasSparseCardText(colTitle, colBodyJoined, 240);
              return (
                <div
                  key={side}
                  className={`min-w-0 h-full flex flex-col justify-between gap-2.5 rounded-2xl p-5 border shadow-md overflow-hidden ${CARD_TRANSLUCENT_CLS}`}
                  style={getSurfaceCardStyle(bodyDark)}
                >
                  <div className="flex flex-col gap-2 shrink-0">
                    <div
                      className="w-10 h-1 rounded-full shrink-0"
                      style={{ backgroundColor: bodyDark ? GOLD : PRIMARY }}
                    />
                    <input
                      type="text"
                      value={colTitle}
                      onChange={(e) => updateHeader(cIdx, e.target.value)}
                      className={`w-full text-base sm:text-xl font-extrabold leading-snug ${
                        bodyDark ? darkInlineInputCls : lightInlineInputCls
                      }`}
                      style={{ color: bodyDark ? GOLD : PRIMARY }}
                    />
                    <div className="space-y-2">
                      {comp.rows.map((row, rIdx) => (
                        <div key={rIdx} className="flex items-start gap-2">
                          <span
                            className="text-xs sm:text-sm font-extrabold shrink-0 pt-0.5"
                            style={{ color: bodyDark ? GOLD : PRIMARY }}
                          >
                            {comp.isQaSlide ? (cIdx === 0 ? `Q${rIdx + 1}` : `A${rIdx + 1}`) : `${rIdx + 1}.`}
                          </span>
                          <AutoWrapTextarea
                            minRows={1}
                            value={row[cIdx] || ''}
                            onChange={(val) => updateCell(rIdx, cIdx, val)}
                            className={`text-xs sm:text-[15px] font-semibold leading-snug ${
                              bodyDark ? darkInlineInputCls : lightInlineInputCls
                            }`}
                            style={{ color: bodyDark ? '#F8FAFC' : '#111827' }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                  {showColImg && (
                    <div className="flex-1 min-h-0 w-full flex items-end justify-center pt-1.5">
                      <CardInlineIllustration
                        src={colImgUrl}
                        alt={colTitle}
                        className="w-full h-full max-h-[110px] sm:max-h-[126px]"
                        imgClassName="border border-white/15 shadow-sm"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 5. TIMELINE / PROCESS STEPS (Bold Step Cards + Contextual Images)
  // =========================================================================
  if (layout === 'timeline-steps') {
    const rawSteps = (
      slide.bulletPoints.length > 0
        ? slide.bulletPoints
        : ['ขั้นที่ 1: กำหนดกรอบ', 'ขั้นที่ 2: ตรวจสอบข้อมูล', 'ขั้นที่ 3: ยืนยันข้อสรุป']
    ).slice(0, 4);
    const canvasDark = hasCustomBackdrop ? bgStyle.isDarkCanvas : true;

    return (
      <div
        className="w-full aspect-[16/9] rounded-xl overflow-hidden border border-slate-800 shadow-sm relative flex flex-col justify-between select-text"
        style={{ fontFamily: fontCss }}
      >
        <SlideBackgroundLayer bgStyle={bgStyle} defaultDark={true} />
        {spuCornerBadge(canvasDark)}
        {pageNumberBadge(canvasDark)}

        <div className={`relative z-10 px-7 sm:px-9 pt-5 flex items-start justify-between gap-5 ${headerSafePadCls}`}>
          <div className="flex-1 min-w-0 space-y-1.5">
            <div
              className="text-xs sm:text-sm font-bold"
              style={{ color: canvasDark ? GOLD : PRIMARY }}
            >
              {cleanTeachingTopic}
            </div>
            <AutoWrapTextarea
              minRows={1}
              value={cleanTitleValue}
              onChange={(val) => onUpdateSlide({ title: val })}
              className={`text-xl sm:text-3xl font-extrabold leading-tight ${
                canvasDark ? darkInlineInputCls : lightInlineInputCls
              }`}
              style={{ color: canvasDark ? '#FFFFFF' : '#0F172A' }}
            />
            <div
              className="w-12 h-1 rounded-full"
              style={{ backgroundColor: canvasDark ? GOLD : PRIMARY }}
            />
          </div>
        </div>

        <div className="relative z-10 px-7 sm:px-9 pb-5 pt-3 flex-1 min-h-0 flex items-stretch">
          <div
            className={`w-full h-full grid gap-3.5 sm:gap-4 ${
              rawSteps.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
            }`}
          >
            {rawSteps.map((st, idx) => {
              const parsed = splitCardText(st, `ขั้นที่ ${idx + 1}`);
              const hasDistinctBody = parsed.body && parsed.body !== parsed.heading;
              const stepImgUrl = (slide.cardImages?.[idx]?.url || '').trim();
              const showStepImg =
                Boolean(stepImgUrl) && hasSparseCardText(parsed.heading, parsed.body, 155);
              return (
                <div
                  key={idx}
                  className={`px-4 py-3.5 rounded-2xl border shadow-lg flex flex-col justify-between gap-2 overflow-hidden ${CARD_TRANSLUCENT_CLS}`}
                  style={getSurfaceCardStyle(canvasDark)}
                >
                  <div className="flex flex-col gap-2 shrink-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-7 h-7 rounded-full text-xs sm:text-sm font-extrabold flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: canvasDark ? GOLD : PRIMARY,
                          color: canvasDark ? '#161922' : '#FFFFFF',
                        }}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div
                        className="flex-1 h-0.5 rounded-full"
                        style={{
                          backgroundColor: canvasDark
                            ? 'rgba(255,255,255,0.18)'
                            : 'rgba(15,23,42,0.12)',
                        }}
                      />
                    </div>
                    <AutoWrapTextarea
                      minRows={1}
                      value={parsed.heading}
                      onChange={(val) =>
                        updateBulletAt(
                          idx,
                          hasDistinctBody ? combineCardText(val, parsed.body) : val,
                          rawSteps.length
                        )
                      }
                      className={`text-sm sm:text-base font-extrabold leading-snug ${
                        canvasDark ? darkInlineInputCls : lightInlineInputCls
                      }`}
                      style={{ color: canvasDark ? '#FFFFFF' : PRIMARY }}
                    />
                    {hasDistinctBody && (
                      <AutoWrapTextarea
                        minRows={2}
                        value={parsed.body}
                        onChange={(val) =>
                          updateBulletAt(idx, combineCardText(parsed.heading, val), rawSteps.length)
                        }
                        className={`text-xs sm:text-sm font-semibold leading-snug ${
                          canvasDark ? darkInlineInputCls : lightInlineInputCls
                        }`}
                        style={{ color: canvasDark ? '#E2E8F0' : '#1E293B' }}
                      />
                    )}
                  </div>

                  {showStepImg && (
                    <div className="flex-1 min-h-0 w-full flex items-end justify-center pt-1">
                      <CardInlineIllustration
                        src={stepImgUrl}
                        alt={parsed.heading}
                        className="w-full h-full max-h-[108px] sm:max-h-[124px]"
                        imgClassName="border border-white/15"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 6. VISUAL TOP + BOTTOM SUMMARY (Proportional Framed Photo + Bold Bottom Cards)
  // =========================================================================
  if (layout === 'visual-top-bottom') {
    const items = (
      slide.bulletPoints.length > 0
        ? slide.bulletPoints
        : ['ประเด็นที่ 1', 'ประเด็นที่ 2', 'ประเด็นที่ 3']
    ).slice(0, 3);
    const canvasDark = hasCustomBackdrop ? bgStyle.isDarkCanvas : true;
    const bottomDark = bgStyle.isDarkCanvas;

    return (
      <div
        className="w-full aspect-[16/9] rounded-xl overflow-hidden border border-slate-800 shadow-sm relative flex flex-col justify-between select-text"
        style={{ fontFamily: fontCss }}
      >
        <SlideBackgroundLayer bgStyle={bgStyle} defaultDark={true} />
        {spuCornerBadge(HEADER_IS_DARK)}
        {pageNumberBadge(bottomDark)}

        <div
          className={`relative z-10 px-7 sm:px-9 py-3.5 shrink-0 ${headerSafePadCls}`}
          style={{ backgroundColor: HEADER_BG, ...headerBandBorderStyle }}
        >
          <AutoWrapTextarea
            minRows={1}
            value={cleanTitleValue}
            onChange={(val) => onUpdateSlide({ title: val })}
            className={`text-xl sm:text-2xl lg:text-[28px] font-extrabold leading-tight ${
              HEADER_IS_DARK ? darkInlineInputCls : lightInlineInputCls
            }`}
            style={{ color: HEADER_TEXT }}
          />
        </div>

        {effectivePhotoUrl && (
          <div className="relative z-10 flex-1 min-h-0 px-7 sm:px-9 py-2.5 flex items-center justify-center">
            <div className="w-[62%] h-full">
              <NaturalImageFrame
                src={effectivePhotoUrl}
                alt={cleanTitleValue}
                lightFrame={!canvasDark}
              />
            </div>
          </div>
        )}

        <div
          className="relative z-10 px-6 sm:px-8 py-4 shrink-0 grid grid-cols-3 gap-4"
          style={
            !hasCustomBackdrop && bgStyle.patternId === 'none'
              ? { backgroundColor: bgStyle.baseBgHex }
              : undefined
          }
        >
          {items.map((bp, idx) => (
            <div
              key={idx}
              className={`rounded-xl p-3 border shadow-sm flex items-start gap-2.5 ${CARD_TRANSLUCENT_CLS}`}
              style={getSurfaceCardStyle(bottomDark)}
            >
              <span
                className="text-sm sm:text-base font-extrabold tabular-nums shrink-0"
                style={{ color: bottomDark ? GOLD : PRIMARY }}
              >
                {String(idx + 1).padStart(2, '0')}
              </span>
              <AutoWrapTextarea
                minRows={2}
                value={sanitizeStage6SlideCopy(bp)}
                onChange={(val) => updateBulletAt(idx, val, items.length)}
                className={`text-xs sm:text-[15px] font-bold leading-snug ${
                  bottomDark ? darkInlineInputCls : lightInlineInputCls
                }`}
                style={{ color: bottomDark ? '#F8FAFC' : '#111827' }}
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 7. BIG STAT / GOLD FOCAL CALLOUT (Centered Enlarged Stat Card + Proportional Framed Photo)
  // =========================================================================
  if (layout === 'big-stat') {
    const focalValue = slide.bigStatValue || slide.bulletPoints[0] || '85%';
    const focalDesc = sanitizeStage6SlideCopy(
      slide.bigStatLabel || slide.bulletPoints[1] || 'ประเด็นสำคัญประจำหัวข้อนี้'
    );
    const canvasDark = hasCustomBackdrop ? bgStyle.isDarkCanvas : true;

    return (
      <div
        className="w-full aspect-[16/9] rounded-xl overflow-hidden border border-slate-800 shadow-sm relative flex items-center select-text"
        style={{ fontFamily: fontCss }}
      >
        <SlideBackgroundLayer bgStyle={bgStyle} defaultDark={true} />
        {spuCornerBadge(canvasDark)}
        {pageNumberBadge(canvasDark)}

        <div className="relative z-10 w-full h-full px-7 sm:px-10 py-8 pt-14 flex items-center gap-6">
          <div
            className={`flex-[1.18] min-w-0 border rounded-2xl p-6 sm:p-7 shadow-xl flex flex-col justify-center gap-3 ${CARD_TRANSLUCENT_CLS}`}
            style={getSurfaceCardStyle(canvasDark)}
          >
            <div
              className="text-xs sm:text-sm font-bold"
              style={{ color: canvasDark ? GOLD : PRIMARY }}
            >
              {cleanTeachingTopic}
            </div>
            <AutoWrapTextarea
              minRows={1}
              value={cleanTitleValue}
              onChange={(val) => onUpdateSlide({ title: val })}
              className={`text-xl sm:text-3xl font-extrabold leading-tight ${
                canvasDark ? darkInlineInputCls : lightInlineInputCls
              }`}
              style={{ color: canvasDark ? '#FFFFFF' : '#0F172A' }}
            />
            <div
              className="w-12 h-1 rounded-full shrink-0"
              style={{ backgroundColor: canvasDark ? GOLD : PRIMARY }}
            />

            <div className="flex flex-wrap items-baseline gap-6 pt-1">
              <input
                type="text"
                value={focalValue}
                onChange={(e) => onUpdateSlide({ bigStatValue: e.target.value })}
                className={`w-auto min-w-[110px] max-w-full text-3xl sm:text-5xl font-black tabular-nums leading-none ${
                  canvasDark ? darkInlineInputCls : lightInlineInputCls
                }`}
                style={{ color: canvasDark ? GOLD : PRIMARY }}
              />
              {slide.bigStatValue2 && (
                <input
                  type="text"
                  value={slide.bigStatValue2}
                  onChange={(e) => onUpdateSlide({ bigStatValue2: e.target.value })}
                  className={`w-auto min-w-[90px] max-w-full text-2xl sm:text-4xl font-black tabular-nums leading-none ${
                    canvasDark ? darkInlineInputCls : lightInlineInputCls
                  }`}
                  style={{ color: canvasDark ? '#FDE68A' : ACCENT }}
                />
              )}
            </div>

            <AutoWrapTextarea
              minRows={1}
              value={focalDesc}
              onChange={(val) => onUpdateSlide({ bigStatLabel: val })}
              className={`text-sm sm:text-lg font-bold leading-snug ${
                canvasDark ? darkInlineInputCls : lightInlineInputCls
              }`}
              style={{ color: canvasDark ? '#FFFFFF' : '#0F172A' }}
            />

            {slide.bulletPoints.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {slide.bulletPoints.slice(0, 2).map((bp, idx) => (
                  <AutoWrapTextarea
                    key={idx}
                    minRows={1}
                    value={sanitizeStage6SlideCopy(bp)}
                    onChange={(val) => updateBulletAt(idx, val, 2)}
                    className={`text-xs sm:text-[15px] font-semibold leading-snug ${
                      canvasDark ? darkInlineInputCls : lightInlineInputCls
                    }`}
                    style={{ color: canvasDark ? '#E2E8F0' : '#334155' }}
                  />
                ))}
              </div>
            )}
          </div>

          {effectivePhotoUrl && (
            <div className="flex-[0.82] h-[82%] min-w-0">
              <NaturalImageFrame
                src={effectivePhotoUrl}
                alt={cleanTitleValue}
                lightFrame={!canvasDark}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 8. IMAGE GALLERY (Clean Framed Natural-Ratio Photos, ZERO Captions Underneath)
  // =========================================================================
  if (layout === 'grid-gallery') {
    const gallery = getGalleryItems();
    const canvasDark = hasCustomBackdrop ? bgStyle.isDarkCanvas : true;
    return (
      <div
        className="w-full aspect-[16/9] rounded-xl overflow-hidden border border-slate-800 shadow-sm relative flex flex-col select-text"
        style={{ fontFamily: fontCss }}
      >
        <SlideBackgroundLayer bgStyle={bgStyle} defaultDark={true} />
        {spuCornerBadge(HEADER_IS_DARK)}
        {pageNumberBadge(canvasDark)}

        <div
          className={`relative z-10 px-7 sm:px-9 py-3.5 shrink-0 ${headerSafePadCls}`}
          style={{ backgroundColor: HEADER_BG, ...headerBandBorderStyle }}
        >
          <AutoWrapTextarea
            minRows={1}
            value={cleanTitleValue}
            onChange={(val) => onUpdateSlide({ title: val })}
            className={`text-xl sm:text-2xl lg:text-[28px] font-extrabold leading-tight ${
              HEADER_IS_DARK ? darkInlineInputCls : lightInlineInputCls
            }`}
            style={{ color: HEADER_TEXT }}
          />
        </div>

        <div className="relative z-10 flex-1 min-h-0 px-7 sm:px-9 py-5 grid grid-cols-3 gap-4 overflow-hidden">
          {gallery.map((item, idx) => (
            <NaturalImageFrame
              key={idx}
              src={item.url}
              alt={cleanTitleValue || `ภาพประกอบที่ ${idx + 1}`}
              lightFrame={!canvasDark}
            />
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 9. QUOTE / KEY TAKEAWAY (Enlarged Centered Quote Card + Proportional Framed Photo)
  // =========================================================================
  if (layout === 'quote-takeaway') {
    const summaryPoints = slide.bulletPoints.slice(0, 3);
    const canvasDark = hasCustomBackdrop ? bgStyle.isDarkCanvas : true;
    return (
      <div
        className="w-full aspect-[16/9] rounded-xl overflow-hidden border border-slate-800 shadow-sm relative flex items-center select-text"
        style={{ fontFamily: fontCss }}
      >
        <SlideBackgroundLayer bgStyle={bgStyle} defaultDark={true} />
        {spuCornerBadge(canvasDark)}
        {pageNumberBadge(canvasDark)}

        <div className="relative z-10 w-full h-full px-7 sm:px-10 py-8 pt-14 flex items-center gap-6">
          <div
            className={`flex-[1.18] min-w-0 border border-l-4 rounded-2xl p-6 sm:p-8 shadow-xl flex flex-col justify-center gap-3.5 ${CARD_TRANSLUCENT_CLS}`}
            style={{
              ...getSurfaceCardStyle(canvasDark),
              borderLeftColor: canvasDark ? GOLD : PRIMARY,
            }}
          >
            <AutoWrapTextarea
              minRows={1}
              value={cleanTitleValue}
              onChange={(val) => onUpdateSlide({ title: val })}
              className={`text-xl sm:text-3xl font-extrabold leading-tight ${
                canvasDark ? darkInlineInputCls : lightInlineInputCls
              }`}
              style={{ color: canvasDark ? '#FFFFFF' : '#0F172A' }}
            />
            <div
              className="w-12 h-1 rounded-full shrink-0"
              style={{ backgroundColor: canvasDark ? GOLD : PRIMARY }}
            />

            {slide.quoteText ? (
              <AutoWrapTextarea
                minRows={2}
                value={sanitizeStage6SlideCopy(slide.quoteText)}
                onChange={(val) => onUpdateSlide({ quoteText: val })}
                className={`text-base sm:text-2xl font-extrabold leading-snug ${
                  canvasDark ? darkInlineInputCls : lightInlineInputCls
                }`}
                style={{ color: canvasDark ? GOLD : PRIMARY }}
              />
            ) : (
              <div className="space-y-2.5">
                {summaryPoints.map((bp, idx) => (
                  <div key={idx} className="flex items-start gap-3">
                    <span
                      className="text-sm sm:text-lg font-extrabold tabular-nums shrink-0 leading-snug"
                      style={{ color: canvasDark ? GOLD : PRIMARY }}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <AutoWrapTextarea
                      minRows={1}
                      value={sanitizeStage6SlideCopy(bp)}
                      onChange={(val) => updateBulletAt(idx, val, summaryPoints.length)}
                      className={`text-xs sm:text-base font-bold leading-snug ${
                        canvasDark ? darkInlineInputCls : lightInlineInputCls
                      }`}
                      style={{ color: canvasDark ? '#FFFFFF' : '#0F172A' }}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {effectivePhotoUrl && (
            <div className="flex-[0.82] h-[82%] min-w-0">
              <NaturalImageFrame
                src={effectivePhotoUrl}
                alt={cleanTitleValue}
                lightFrame={!canvasDark}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 10. SPLIT LEFT/RIGHT — ENLARGED CENTERED TEXT CARD + PROPORTIONAL FRAMED PHOTO
  // =========================================================================
  const imageOnLeft = slide.splitDirection === 'image-left';
  const bullets = (
    slide.bulletPoints.length > 0
      ? slide.bulletPoints
      : ['สรุปแนวคิดสำคัญประจำหัวข้อนี้', 'ประเด็นสำคัญที่ควรตรวจสอบก่อนตัดสินใจ']
  ).slice(0, 4);
  const canvasDark = hasCustomBackdrop ? bgStyle.isDarkCanvas : true;

  const kickerLabel =
    slide.slideRole === 'case-study'
      ? 'กรณีศึกษา'
      : slide.slideRole === 'review'
        ? 'สรุปทบทวน'
        : slide.slideRole === 'summary'
          ? 'สรุปประเด็นสำคัญ (จำง่าย)'
          : cleanTeachingTopic;

  const textCardEl = (
    <div
      className={`flex-[1.22] min-w-0 border border-t-4 rounded-2xl p-6 sm:p-7 shadow-xl flex flex-col justify-center gap-3 ${CARD_TRANSLUCENT_CLS}`}
      style={{
        ...getSurfaceCardStyle(canvasDark),
        borderTopColor: canvasDark ? GOLD : PRIMARY,
      }}
    >
      <div
        className="text-xs sm:text-sm font-extrabold tracking-wide"
        style={{ color: canvasDark ? GOLD : PRIMARY }}
      >
        {kickerLabel}
      </div>
      <AutoWrapTextarea
        minRows={1}
        value={cleanTitleValue}
        onChange={(val) => onUpdateSlide({ title: val })}
        className={`text-xl sm:text-3xl font-extrabold leading-tight ${
          canvasDark ? darkInlineInputCls : lightInlineInputCls
        }`}
        style={{ color: canvasDark ? '#FFFFFF' : '#0F172A' }}
        title="คลิกเพื่อแก้ไขหัวข้อสไลด์"
      />
      <div
        className="w-12 h-1 rounded-full shrink-0"
        style={{ backgroundColor: canvasDark ? GOLD : PRIMARY }}
      />

      <div className="space-y-2.5 pt-1">
        {bullets.map((bp, idx) => (
          <div key={idx} className="flex items-start gap-2.5">
            <span
              className="w-6 h-6 rounded-md text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5"
              style={{
                backgroundColor: canvasDark ? GOLD : PRIMARY,
                color: canvasDark ? '#161922' : '#FFFFFF',
              }}
            >
              {idx + 1}
            </span>
            <AutoWrapTextarea
              minRows={1}
              value={sanitizeStage6SlideCopy(bp)}
              onChange={(val) => updateBulletAt(idx, val, bullets.length)}
              className={`text-xs sm:text-[16px] font-bold leading-snug ${
                canvasDark ? darkInlineInputCls : lightInlineInputCls
              }`}
              style={{ color: canvasDark ? '#F8FAFC' : '#111827' }}
            />
          </div>
        ))}
      </div>
    </div>
  );

  const imageFrameEl = effectivePhotoUrl ? (
    <div className="flex-[0.78] h-[82%] min-w-0">
      <NaturalImageFrame
        src={effectivePhotoUrl}
        alt={cleanTitleValue}
        lightFrame={!canvasDark}
      />
    </div>
  ) : null;

  return (
    <div
      className="w-full aspect-[16/9] rounded-xl overflow-hidden border border-slate-800 shadow-sm relative flex items-center select-text"
      style={{ fontFamily: fontCss }}
    >
      <SlideBackgroundLayer bgStyle={bgStyle} defaultDark={true} />
      {spuCornerBadge(canvasDark)}
      {pageNumberBadge(canvasDark)}

      <div className="relative z-10 w-full h-full px-7 sm:px-10 py-8 pt-14 flex items-center gap-6">
        {imageOnLeft ? (
          <>
            {imageFrameEl}
            {textCardEl}
          </>
        ) : (
          <>
            {textCardEl}
            {imageFrameEl}
          </>
        )}
      </div>
    </div>
  );
}

