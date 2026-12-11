import React, { useEffect, useState } from 'react';
import { ExternalLink, Image as ImageIcon, Play, Quote, Sparkles, Video, X } from 'lucide-react';
import {
  SLIDE_ROLE_LABELS,
  type SlideGalleryItem,
  type SlideItem,
  type SlideThemeConfig,
} from '../types/studio';
import { parseSlideVideoUrl } from '../utils/stage6MediaAttribution';

interface Stage6Canvas10LayoutsProps {
  slide: SlideItem;
  totalSlides: number;
  weekLabel: string;
  topicTitle: string;
  courseLabel: string;
  theme: SlideThemeConfig;
  fontCss: string;
  deckBackgroundUrl?: string;
  deckBackgroundOverlayOpacity?: number;
  deckBackgroundOverlayTone?: 'light' | 'dark';
  onUpdateSlide: (patch: Partial<SlideItem>) => void;
}

function splitCardText(raw: string, fallbackHeading: string): { heading: string; body: string } {
  const clean = (raw || '').trim();
  const colonIdx = clean.indexOf(':');
  if (colonIdx > 0 && colonIdx <= 44) {
    return {
      heading: clean.slice(0, colonIdx).trim(),
      body: clean.slice(colonIdx + 1).trim(),
    };
  }
  return {
    heading: fallbackHeading,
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

function CanvasImageSlot({
  src,
  alt,
  caption,
  credit,
  videoUrl,
  videoTitle,
  videoStartTime,
  mediaDisplayMode,
  onToggleMediaMode,
  fallbackPrompt,
  fallbackKeywords,
  isDark,
  surfaceBg,
  accentHex,
  onCaptionChange,
  className = '',
  compact = false,
}: {
  src?: string;
  alt: string;
  caption?: string;
  credit?: string;
  videoUrl?: string;
  videoTitle?: string;
  videoStartTime?: string;
  mediaDisplayMode?: 'image' | 'video';
  onToggleMediaMode?: (mode: 'image' | 'video') => void;
  fallbackPrompt?: string;
  fallbackKeywords?: string;
  isDark: boolean;
  surfaceBg: string;
  accentHex: string;
  onCaptionChange?: (nextCaption: string) => void;
  className?: string;
  compact?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  const borderCls = isDark ? 'border-slate-700' : 'border-slate-200/90';
  const parsedVideo = videoUrl ? parseSlideVideoUrl(videoUrl, videoStartTime) : null;
  const showVideo = Boolean(parsedVideo) && (mediaDisplayMode === 'video' || !src || failed);
  const hasBoth = Boolean(src && !failed && parsedVideo);

  if (showVideo && parsedVideo) {
    return (
      <div
        className={`rounded-xl border ${borderCls} overflow-hidden flex flex-col bg-slate-950 ${className}`}
      >
        <div className="relative flex-1 min-h-0 bg-black flex items-center justify-center">
          {parsedVideo.embedUrl ? (
            <iframe
              src={parsedVideo.embedUrl}
              title={videoTitle || alt}
              className="w-full h-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : parsedVideo.directVideoUrl ? (
            <video
              src={parsedVideo.directVideoUrl}
              controls
              playsInline
              className="w-full h-full object-contain bg-black"
            />
          ) : (
            <div className="p-4 text-center text-white space-y-2">
              <Video className="w-7 h-7 mx-auto text-sky-400" />
              <div className="text-xs font-bold line-clamp-2">
                {videoTitle || 'วิดีโอประกอบเนื้อหา'}
              </div>
              <a
                href={parsedVideo.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-[11px] font-semibold text-white"
              >
                <ExternalLink className="w-3 h-3" />
                <span>เปิดดูวิดีโอ</span>
              </a>
            </div>
          )}
        </div>
        {!compact && (
          <div
            className={`px-2.5 py-1 border-t ${borderCls} flex items-center justify-between gap-2`}
            style={{ backgroundColor: surfaceBg }}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Play className="w-3 h-3 shrink-0 text-rose-600" />
              <span
                className={`text-[10px] font-semibold truncate ${
                  isDark ? 'text-slate-200' : 'text-slate-700'
                }`}
              >
                {videoTitle || parsedVideo.providerLabel}
                {videoStartTime ? ` · เริ่ม ${videoStartTime}` : ''}
              </span>
            </div>
            {hasBoth && onToggleMediaMode && (
              <button
                type="button"
                onClick={() => onToggleMediaMode('image')}
                className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-white hover:bg-slate-700 shrink-0 cursor-pointer"
              >
                ดูภาพประกอบ
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  if (src && !failed) {
    return (
      <div
        className={`rounded-xl border ${borderCls} overflow-hidden flex flex-col ${
          isDark ? 'bg-slate-900' : 'bg-white'
        } ${className}`}
      >
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full flex-1 object-cover min-h-0"
        />
        {!compact && (
          <div
            className={`px-2.5 py-1 border-t ${borderCls} flex items-center justify-between gap-2`}
            style={{ backgroundColor: surfaceBg }}
          >
            {onCaptionChange ? (
              <input
                type="text"
                value={caption || ''}
                onChange={(e) => onCaptionChange(e.target.value)}
                placeholder="คลิกเพื่อแก้ไขคำบรรยายภาพ..."
                className={`w-full bg-transparent text-[10px] sm:text-[11px] focus:outline-none focus:ring-1 focus:ring-sky-500 rounded px-1 ${
                  isDark ? 'text-slate-200 placeholder:text-slate-500' : 'text-slate-700 placeholder:text-slate-400'
                }`}
              />
            ) : (
              <span
                className={`text-[10px] truncate ${isDark ? 'text-slate-300' : 'text-slate-600'}`}
              >
                {[caption, credit].filter(Boolean).join(' · ') || 'ภาพประกอบ'}
              </span>
            )}
            {hasBoth && onToggleMediaMode && (
              <button
                type="button"
                onClick={() => onToggleMediaMode('video')}
                className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-600 text-white hover:bg-rose-700 shrink-0 cursor-pointer"
              >
                <Play className="w-2.5 h-2.5" />
                <span>เล่นวิดีโอ</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl border border-dashed ${
        isDark ? 'border-slate-600' : 'border-slate-300'
      } p-3 flex flex-col items-center justify-center text-center gap-1.5 overflow-hidden ${className}`}
      style={{ backgroundColor: surfaceBg }}
    >
      <ImageIcon className={compact ? 'w-4 h-4' : 'w-6 h-6'} style={{ color: accentHex }} />
      <div
        className={`${compact ? 'text-[10px]' : 'text-xs'} font-bold ${
          isDark ? 'text-slate-100' : 'text-slate-800'
        }`}
      >
        พื้นที่ภาพประกอบ / วิดีโอ (สร้างจาก AI · CC0 · อัปโหลด)
      </div>
      {!compact && fallbackKeywords && (
        <div
          className={`text-[10px] font-medium line-clamp-1 ${
            isDark ? 'text-sky-300' : 'text-slate-700'
          }`}
        >
          CC0: {fallbackKeywords}
        </div>
      )}
      {!compact && fallbackPrompt && (
        <div
          className={`text-[10px] line-clamp-2 leading-snug max-w-[92%] ${
            isDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          {fallbackPrompt}
        </div>
      )}
      {!compact && onCaptionChange && (
        <input
          type="text"
          value={caption || ''}
          onChange={(e) => onCaptionChange(e.target.value)}
          placeholder="คำบรรยายภาพ..."
          className={`mt-1 w-full max-w-[90%] text-center bg-transparent border-b border-dashed ${
            isDark
              ? 'border-slate-600 text-slate-200 placeholder:text-slate-500'
              : 'border-slate-300 text-slate-700 placeholder:text-slate-400'
          } text-[10px] focus:outline-none focus:border-sky-500`}
        />
      )}
    </div>
  );
}

export function Stage6Canvas10Layouts({
  slide,
  totalSlides,
  weekLabel,
  topicTitle,
  courseLabel,
  theme,
  fontCss,
  deckBackgroundUrl,
  deckBackgroundOverlayOpacity,
  deckBackgroundOverlayTone,
  onUpdateSlide,
}: Stage6Canvas10LayoutsProps) {
  const effectiveBgUrl = (slide.backgroundImageUrl ?? deckBackgroundUrl ?? '').trim();
  const [bgFailed, setBgFailed] = useState(false);
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  useEffect(() => {
    setBgFailed(false);
  }, [effectiveBgUrl]);
  useEffect(() => {
    setVideoModalOpen(false);
  }, [slide.id]);

  const layout = slide.layout || 'split-left-right';
  const parsedSlideVideo = slide.videoUrl
    ? parseSlideVideoUrl(slide.videoUrl, slide.videoStartTime)
    : null;
  const layoutHasPrimaryMediaSlot =
    layout === 'title-hero' ||
    layout === 'split-left-right' ||
    layout === 'visual-top-bottom';

  const hasBgImage = Boolean(effectiveBgUrl) && !bgFailed;
  const bgOverlayOpacity = Math.min(
    95,
    Math.max(0, slide.backgroundOverlayOpacity ?? deckBackgroundOverlayOpacity ?? 72)
  );
  const bgOverlayTone: 'light' | 'dark' =
    slide.backgroundOverlayTone ??
    deckBackgroundOverlayTone ??
    (theme.presetId === 'premium-dark' ? 'dark' : 'light');

  const isDark = hasBgImage ? bgOverlayTone === 'dark' : theme.presetId === 'premium-dark';
  const isPastel = theme.presetId === 'pastel-tri';
  const roleDisplay = slide.slideRole
    ? SLIDE_ROLE_LABELS[slide.slideRole]
    : slide.sectionTag || slide.phase || 'เนื้อหา';

  const pastelCards = [
    { bg: '#E0F2FE', border: '#7DD3FC', label: '#0369A1', badge: '#0284C7' },
    { bg: '#D1FAE5', border: '#6EE7B7', label: '#047857', badge: '#059669' },
    { bg: '#FCE7F3', border: '#F9A8D4', label: '#BE185D', badge: '#DB2777' },
    { bg: '#FEF3C7', border: '#FCD34D', label: '#B45309', badge: '#D97706' },
  ];

  const surfaceBg = isDark
    ? hasBgImage
      ? 'rgba(30, 41, 59, 0.86)'
      : '#1E293B'
    : hasBgImage
      ? 'rgba(255, 255, 255, 0.88)'
      : theme.surfaceHex;
  const cardBorder = isDark ? '#334155' : '#E2E8F0';
  const primaryText = isDark ? '#F8FAFC' : theme.textHex;
  const mutedText = isDark ? '#CBD5E1' : '#64748B';

  const inlineInputCls = `bg-transparent rounded px-1 -mx-1 border border-transparent hover:border-dashed ${
    isDark
      ? 'hover:border-sky-400/60 focus:border-sky-400 focus:bg-slate-800/70'
      : 'hover:border-sky-400/70 focus:border-sky-500 focus:bg-white/80'
  } focus:outline-none transition-colors`;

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
      {
        url: slide.imageUrl,
        caption: slide.imageCaption || slide.bulletPoints[0] || 'ภาพประกอบที่ 1 — คำอธิบายสั้นๆ',
        credit: slide.imageCredit,
      },
      {
        url: undefined,
        caption: slide.bulletPoints[1] || 'ภาพประกอบที่ 2 — คำอธิบายสั้นๆ',
      },
      {
        url: undefined,
        caption: slide.bulletPoints[2] || 'ภาพประกอบที่ 3 — คำอธิบายสั้นๆ',
      },
    ];
  };

  const updateGalleryCaption = (slotIdx: number, nextCaption: string) => {
    const current = getGalleryItems();
    const updated = current.map((item, idx) =>
      idx === slotIdx ? { ...item, caption: nextCaption } : item
    );
    const patch: Partial<SlideItem> = { galleryItems: updated };
    if (slotIdx === 0) patch.imageCaption = nextCaption;
    onUpdateSlide(patch);
  };

  const getComparisonData = () => {
    const isQaSlide = slide.slideRole === 'questions';
    const leftHeader =
      slide.tableHeaders?.[0] ||
      (isQaSlide ? 'คำถามท้ายบท (Questions)' : 'ข้อดี / จุดแข็ง (Pros)');
    const rightHeader =
      slide.tableHeaders?.[1] ||
      (isQaSlide ? 'คำตอบ / เฉลย (Answers)' : 'ข้อควรระวัง / ข้อจำกัด (Cons)');
    const baseRows =
      slide.tableRows && slide.tableRows.length > 0
        ? slide.tableRows.map((r) => [r[0] || '', r[1] || r[r.length - 1] || ''])
        : isQaSlide
          ? [
              [
                slide.bulletPoints[0] || `หลักการสำคัญของ ${topicTitle || slide.title} คืออะไร?`,
                'แนวคำตอบ: อธิบายนิยาม องค์ประกอบหลัก และเหตุผลสำคัญของหัวข้อนี้',
              ],
              [
                slide.bulletPoints[1] || 'จากกรณีศึกษา ปัจจัยใดส่งผลต่อการตัดสินใจมากที่สุด?',
                'แนวคำตอบ: การวิเคราะห์ข้อจำกัด ความเสี่ยง และหลักฐานประกอบก่อนสรุปผล',
              ],
              [
                slide.bulletPoints[2] || 'จะนำความรู้บทนี้ไปประยุกต์ใช้ในงานจริงอย่างไร?',
                'แนวคำตอบ: ใช้เป็นขั้นตอนตรวจสอบและวางแผนปฏิบัติงานอย่างเป็นระบบ',
              ],
            ]
          : [
              [
                slide.bulletPoints[0] || 'ช่วยลดเวลาทำงานและจัดระเบียบเนื้อหาชัดเจน',
                slide.bulletPoints[1] || 'ต้องตรวจสอบความถูกต้องของข้อมูลทุกครั้ง',
              ],
              [
                slide.bulletPoints[2] || 'รองรับการปรับแต่งตามบริบทผู้เรียนได้รวดเร็ว',
                slide.bulletPoints[3] || 'ไม่ควรใช้แทนการคิดวิเคราะห์ของผู้สอน',
              ],
              [
                'เพิ่มการมีส่วนร่วมในชั้นเรียนด้วยสื่อภาพที่เข้าใจง่าย',
                'ควรระบุแหล่งอ้างอิงและเงื่อนไขการใช้งานให้โปร่งใส',
              ],
            ];
    return { leftHeader, rightHeader, rows: baseRows.slice(0, 4), isQaSlide };
  };

  const renderHeader = () => (
    <div
      className="px-6 py-3 shrink-0 border-b flex items-end justify-between gap-3 backdrop-blur-[2px]"
      style={{
        backgroundColor: hasBgImage
          ? isDark
            ? 'rgba(15, 23, 42, 0.82)'
            : 'rgba(255, 255, 255, 0.84)'
          : isDark
            ? '#111C33'
            : isPastel
              ? '#FFFFFF'
              : surfaceBg,
        borderColor: cardBorder,
      }}
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <div
          className="text-[10px] sm:text-[11px] font-semibold tracking-wide truncate"
          style={{ color: isDark ? '#38BDF8' : isPastel ? '#0369A1' : theme.accentHex }}
        >
          {roleDisplay} · {slide.alignedSlo || weekLabel} · {slide.durationMinutes} นาที
        </div>
        <input
          type="text"
          value={slide.title}
          onChange={(e) => onUpdateSlide({ title: e.target.value })}
          className={`w-full text-base sm:text-xl font-bold leading-tight ${inlineInputCls}`}
          style={{ color: isDark ? '#FFFFFF' : theme.primaryHex }}
          title="คลิกเพื่อแก้ไขหัวข้อสไลด์โดยตรง"
        />
      </div>
      <span
        className="text-[10px] font-medium shrink-0 hidden sm:inline"
        style={{ color: mutedText }}
      >
        {weekLabel}
      </span>
    </div>
  );

  const renderFooter = () => (
    <div className="shrink-0">
      {parsedSlideVideo && !layoutHasPrimaryMediaSlot && (
        <div
          className="px-6 py-1.5 border-t flex items-center justify-between gap-2 text-[11px]"
          style={{
            backgroundColor: isDark ? 'rgba(30, 41, 59, 0.92)' : 'rgba(255, 241, 242, 0.92)',
            borderColor: cardBorder,
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Video className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            <span
              className="font-semibold truncate"
              style={{ color: isDark ? '#F8FAFC' : '#9F1239' }}
            >
              วิดีโอประกอบ: {slide.videoTitle || parsedSlideVideo.providerLabel}
              {slide.videoStartTime ? ` (เริ่ม ${slide.videoStartTime})` : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setVideoModalOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold shrink-0 cursor-pointer"
          >
            <Play className="w-2.5 h-2.5" />
            <span>เล่นวิดีโอบนสไลด์</span>
          </button>
        </div>
      )}
      <div
        className="px-6 py-1.5 flex items-center justify-between text-[10px] border-t backdrop-blur-[2px]"
        style={{
          backgroundColor: hasBgImage
            ? isDark
              ? 'rgba(11, 18, 32, 0.84)'
              : 'rgba(255, 255, 255, 0.84)'
            : isDark
              ? '#0B1220'
              : isPastel
                ? 'rgba(255,255,255,0.85)'
                : theme.bgHex,
          borderColor: cardBorder,
          color: mutedText,
        }}
      >
        <span className="truncate">
          {courseLabel ? `${courseLabel} · ` : ''}
          {topicTitle} · {roleDisplay}
        </span>
        <span
          className="font-semibold tabular-nums shrink-0"
          style={{ color: isDark ? '#E2E8F0' : primaryText }}
        >
          {slide.slideNumber} / {totalSlides}
        </span>
      </div>
      {isPastel && (
        <div className="grid grid-cols-3 h-1.5 w-full">
          <div className="bg-[#7DD3FC]" />
          <div className="bg-[#6EE7B7]" />
          <div className="bg-[#F9A8D4]" />
        </div>
      )}
    </div>
  );

  return (
    <div
      className="w-full aspect-[16/9] rounded-xl overflow-hidden border shadow-sm relative flex flex-col select-text"
      style={{
        backgroundColor: theme.bgHex,
        color: primaryText,
        borderColor: cardBorder,
        fontFamily: fontCss,
      }}
    >
      {/* Custom Slide Background Image + Readability Overlay Scrim */}
      {hasBgImage && (
        <>
          <img
            src={effectiveBgUrl}
            alt="ภาพพื้นหลังสไลด์"
            referrerPolicy="no-referrer"
            onError={() => setBgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover pointer-events-none z-0"
          />
          {bgOverlayOpacity > 0 && (
            <div
              className="absolute inset-0 pointer-events-none z-0 transition-colors duration-150"
              style={{
                backgroundColor:
                  bgOverlayTone === 'dark'
                    ? `rgba(15, 23, 42, ${(bgOverlayOpacity / 100).toFixed(2)})`
                    : `rgba(255, 255, 255, ${(bgOverlayOpacity / 100).toFixed(2)})`,
              }}
            />
          )}
        </>
      )}

      {/* Slide Content Foreground Layer */}
      <div className="relative z-10 w-full h-full flex flex-col min-h-0">
      {/* 1. TITLE HERO (สไลด์หน้าปก) */}
      {layout === 'title-hero' && (
        <div className="w-full h-full flex flex-col justify-between">
          <div
            className="flex-1 min-h-0 grid grid-cols-12 gap-5 items-center px-6 sm:px-9 py-6 overflow-hidden"
            style={
              hasBgImage
                ? undefined
                : {
                    background: isDark
                      ? 'linear-gradient(135deg, #0F172A 0%, #1E293B 100%)'
                      : isPastel
                        ? 'linear-gradient(120deg, #E0F2FE 0%, #D1FAE5 55%, #FCE7F3 100%)'
                        : `linear-gradient(135deg, ${surfaceBg} 0%, ${theme.bgHex} 100%)`,
                  }
            }
          >
            <div className="col-span-7 flex flex-col justify-center gap-2.5 min-w-0">
              <div
                className="text-xs sm:text-sm font-semibold truncate"
                style={{ color: isDark ? '#38BDF8' : theme.accentHex }}
              >
                {courseLabel || weekLabel} · {roleDisplay}
              </div>
              <textarea
                rows={2}
                value={slide.title}
                onChange={(e) => onUpdateSlide({ title: e.target.value })}
                className={`w-full resize-none text-xl sm:text-3xl font-bold leading-snug ${inlineInputCls}`}
                style={{ color: isDark ? '#FFFFFF' : '#0F172A' }}
                title="คลิกแก้ไขหัวข้อหน้าปก"
              />
              <textarea
                rows={2}
                value={slide.subtitle ?? slide.bulletPoints[0] ?? ''}
                onChange={(e) => onUpdateSlide({ subtitle: e.target.value })}
                placeholder="คลิกพิมพ์คำบรรยายสั้นๆ ใต้หัวข้อ..."
                className={`w-full resize-none text-xs sm:text-sm leading-relaxed ${inlineInputCls}`}
                style={{ color: isDark ? '#CBD5E1' : '#334155' }}
              />
              {slide.bulletPoints.length > 0 && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[11px] sm:text-xs">
                  {slide.bulletPoints.slice(0, 3).map((bp, idx) => (
                    <span
                      key={idx}
                      className="truncate max-w-[240px]"
                      style={{ color: isDark ? '#94A3B8' : '#475569' }}
                    >
                      • {bp}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="col-span-5 h-full max-h-[88%] flex flex-col">
              <CanvasImageSlot
                src={slide.imageUrl}
                alt={slide.imageCaption || slide.title}
                caption={slide.imageCaption}
                credit={slide.imageCredit}
                videoUrl={slide.videoUrl}
                videoTitle={slide.videoTitle}
                videoStartTime={slide.videoStartTime}
                mediaDisplayMode={slide.mediaDisplayMode}
                onToggleMediaMode={(mode) => onUpdateSlide({ mediaDisplayMode: mode })}
                fallbackPrompt={slide.aiImagePrompt}
                fallbackKeywords={slide.cc0SearchKeywords || slide.imageKeywords}
                isDark={isDark}
                surfaceBg={isDark ? '#0F172A' : '#FFFFFF'}
                accentHex={theme.primaryHex}
                onCaptionChange={(val) => onUpdateSlide({ imageCaption: val })}
                className="flex-1 min-h-0"
              />
            </div>
          </div>
          {renderFooter()}
        </div>
      )}

      {/* 2. SPLIT LEFT/RIGHT (50/50 SWAPPABLE) */}
      {layout === 'split-left-right' && (
        <div className="w-full h-full flex flex-col">
          {renderHeader()}
          <div className="flex-1 min-h-0 grid grid-cols-12 gap-5 p-5 sm:p-6 overflow-hidden">
            {(() => {
              const imageOnRight = slide.splitDirection === 'image-right';
              const mediaCol = (
                <div className="col-span-6 min-h-0 flex flex-col">
                  <CanvasImageSlot
                    src={slide.imageUrl}
                    alt={slide.imageCaption || slide.title}
                    caption={slide.imageCaption}
                    credit={slide.imageCredit}
                    videoUrl={slide.videoUrl}
                    videoTitle={slide.videoTitle}
                    videoStartTime={slide.videoStartTime}
                    mediaDisplayMode={slide.mediaDisplayMode}
                    onToggleMediaMode={(mode) => onUpdateSlide({ mediaDisplayMode: mode })}
                    fallbackPrompt={slide.aiImagePrompt}
                    fallbackKeywords={slide.cc0SearchKeywords || slide.imageKeywords}
                    isDark={isDark}
                    surfaceBg={isPastel ? '#E0F2FE' : surfaceBg}
                    accentHex={theme.primaryHex}
                    onCaptionChange={(val) => onUpdateSlide({ imageCaption: val })}
                    className="flex-1 min-h-0"
                  />
                </div>
              );
              const bullets =
                slide.bulletPoints.length > 0
                  ? slide.bulletPoints.slice(0, 4)
                  : [
                      'คลิกพิมพ์ประเด็นสำคัญที่ 1',
                      'คลิกพิมพ์ประเด็นสำคัญที่ 2',
                      'คลิกพิมพ์ประเด็นสำคัญที่ 3',
                    ];
              const textCol = (
                <div
                  className="col-span-6 min-h-0 rounded-xl border p-4 flex flex-col justify-between overflow-hidden"
                  style={{
                    backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                    borderColor: cardBorder,
                  }}
                >
                  <div className="space-y-2.5 overflow-hidden">
                    <div
                      className="text-[11px] font-semibold"
                      style={{ color: mutedText }}
                    >
                      ประเด็นสำคัญ (คลิกแก้ไขข้อความได้โดยตรง)
                    </div>
                    <div className="space-y-2">
                      {bullets.map((bp, idx) => {
                        const pStyle = pastelCards[idx % 3];
                        return (
                          <div key={idx} className="flex items-start gap-2.5">
                            <span
                              className="mt-1.5 w-2 h-2 rounded-full shrink-0"
                              style={{
                                backgroundColor: isPastel
                                  ? pStyle.badge
                                  : isDark
                                    ? '#38BDF8'
                                    : theme.primaryHex,
                              }}
                            />
                            <textarea
                              rows={2}
                              value={bp}
                              onChange={(e) => updateBulletAt(idx, e.target.value, bullets.length)}
                              className={`w-full resize-none text-xs sm:text-[14px] leading-snug ${inlineInputCls}`}
                              style={{ color: primaryText }}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div
                    className="pt-2 border-t text-[10px] truncate"
                    style={{ borderColor: cardBorder, color: mutedText }}
                  >
                    {slide.visualCue}
                  </div>
                </div>
              );
              return imageOnRight ? (
                <>
                  {textCol}
                  {mediaCol}
                </>
              ) : (
                <>
                  {mediaCol}
                  {textCol}
                </>
              );
            })()}
          </div>
          {renderFooter()}
        </div>
      )}

      {/* 3. 3-COLUMN CARDS (การ์ด 3 คอลัมน์) */}
      {layout === 'hero-3cards' && (
        <div className="w-full h-full flex flex-col">
          {renderHeader()}
          <div className="flex-1 min-h-0 px-6 py-4 grid grid-cols-3 gap-3.5 items-stretch overflow-hidden">
            {[0, 1, 2].map((idx) => {
              const raw = slide.bulletPoints[idx] || `หัวข้อที่ ${idx + 1}: คลิกเพื่อเพิ่มคำอธิบายสั้นกระชับ`;
              const parsed = splitCardText(raw, `ประเด็นที่ ${idx + 1}`);
              const pStyle = pastelCards[idx % 3];
              return (
                <div
                  key={idx}
                  className="rounded-xl border p-4 flex flex-col gap-2 overflow-hidden"
                  style={{
                    backgroundColor: isDark ? '#1E293B' : isPastel ? pStyle.bg : surfaceBg,
                    borderColor: isDark ? '#334155' : isPastel ? pStyle.border : cardBorder,
                  }}
                >
                  <div className="flex items-center gap-2">
                    <div
                      className="w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 tabular-nums"
                      style={{
                        backgroundColor: isPastel
                          ? pStyle.badge
                          : isDark
                            ? '#38BDF8'
                            : theme.primaryHex,
                        color: isDark ? '#0F172A' : '#FFFFFF',
                      }}
                    >
                      0{idx + 1}
                    </div>
                    <input
                      type="text"
                      value={parsed.heading}
                      onChange={(e) =>
                        updateBulletAt(idx, combineCardText(e.target.value, parsed.body), 3)
                      }
                      className={`w-full text-xs sm:text-sm font-bold truncate ${inlineInputCls}`}
                      style={{
                        color: isDark ? '#FFFFFF' : isPastel ? pStyle.label : theme.primaryHex,
                      }}
                    />
                  </div>
                  <textarea
                    rows={5}
                    value={parsed.body}
                    onChange={(e) =>
                      updateBulletAt(idx, combineCardText(parsed.heading, e.target.value), 3)
                    }
                    className={`w-full flex-1 resize-none text-xs sm:text-[13.5px] leading-snug ${inlineInputCls}`}
                    style={{ color: primaryText }}
                  />
                </div>
              );
            })}
          </div>
          {renderFooter()}
        </div>
      )}

      {/* 4. 4-COLUMN GRID (ตาราง 4 ช่อง) */}
      {layout === 'four-col-grid' && (
        <div className="w-full h-full flex flex-col">
          {renderHeader()}
          <div className="flex-1 min-h-0 px-6 py-4 grid grid-cols-2 sm:grid-cols-4 gap-3 items-stretch overflow-hidden">
            {[0, 1, 2, 3].map((idx) => {
              const raw = slide.bulletPoints[idx] || `มิติที่ ${idx + 1}: คลิกแก้ไขรายละเอียดสั้นๆ`;
              const parsed = splitCardText(raw, `มิติที่ ${idx + 1}`);
              const pStyle = pastelCards[idx % 4];
              return (
                <div
                  key={idx}
                  className="rounded-xl border p-3.5 flex flex-col gap-1.5 overflow-hidden"
                  style={{
                    backgroundColor: isDark ? '#1E293B' : isPastel ? pStyle.bg : surfaceBg,
                    borderColor: isDark ? '#334155' : isPastel ? pStyle.border : cardBorder,
                  }}
                >
                  <div
                    className="text-[11px] font-bold tabular-nums"
                    style={{ color: isPastel ? pStyle.badge : theme.accentHex }}
                  >
                    0{idx + 1} · หมวดหมู่
                  </div>
                  <input
                    type="text"
                    value={parsed.heading}
                    onChange={(e) =>
                      updateBulletAt(idx, combineCardText(e.target.value, parsed.body), 4)
                    }
                    className={`w-full text-xs sm:text-sm font-bold leading-snug ${inlineInputCls}`}
                    style={{ color: isDark ? '#FFFFFF' : '#0F172A' }}
                  />
                  <textarea
                    rows={5}
                    value={parsed.body}
                    onChange={(e) =>
                      updateBulletAt(idx, combineCardText(parsed.heading, e.target.value), 4)
                    }
                    className={`w-full flex-1 resize-none text-xs leading-snug ${inlineInputCls}`}
                    style={{ color: primaryText }}
                  />
                </div>
              );
            })}
          </div>
          {renderFooter()}
        </div>
      )}

      {/* 5. TIMELINE / PROCESS (เส้นทางขั้นตอน 1-2-3-4 แนวนอน) */}
      {layout === 'timeline-steps' && (
        <div className="w-full h-full flex flex-col">
          {renderHeader()}
          <div className="flex-1 min-h-0 px-6 py-4 flex flex-col justify-center overflow-hidden">
            <div className="relative">
              <div
                className="hidden sm:block absolute top-5 left-12 right-12 h-0.5 z-0"
                style={{ backgroundColor: isDark ? '#38BDF8' : theme.accentHex }}
              />
              <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-3 items-stretch">
                {[0, 1, 2, 3].map((idx) => {
                  const raw =
                    slide.bulletPoints[idx] ||
                    `ขั้นที่ ${idx + 1}: อธิบายกิจกรรมหรือขั้นตอนสั้นๆ`;
                  const parsed = splitCardText(raw, `ขั้นที่ ${idx + 1}`);
                  const pStyle = pastelCards[idx % 4];
                  return (
                    <div key={idx} className="flex flex-col items-center gap-2">
                      <div
                        className="w-10 h-10 rounded-full font-bold text-sm flex items-center justify-center shrink-0 tabular-nums border-2"
                        style={{
                          backgroundColor: isPastel
                            ? pStyle.badge
                            : isDark
                              ? '#38BDF8'
                              : theme.primaryHex,
                          color: isDark ? '#0F172A' : '#FFFFFF',
                          borderColor: theme.bgHex,
                        }}
                      >
                        0{idx + 1}
                      </div>
                      <div
                        className="w-full flex-1 rounded-xl border p-3 flex flex-col gap-1"
                        style={{
                          backgroundColor: isDark ? '#1E293B' : isPastel ? pStyle.bg : surfaceBg,
                          borderColor: isDark ? '#334155' : isPastel ? pStyle.border : cardBorder,
                        }}
                      >
                        <input
                          type="text"
                          value={parsed.heading}
                          onChange={(e) =>
                            updateBulletAt(idx, combineCardText(e.target.value, parsed.body), 4)
                          }
                          className={`w-full text-xs font-bold leading-snug ${inlineInputCls}`}
                          style={{
                            color: isDark ? '#FFFFFF' : isPastel ? pStyle.label : theme.primaryHex,
                          }}
                        />
                        <textarea
                          rows={4}
                          value={parsed.body}
                          onChange={(e) =>
                            updateBulletAt(idx, combineCardText(parsed.heading, e.target.value), 4)
                          }
                          className={`w-full flex-1 resize-none text-[11px] sm:text-xs leading-snug ${inlineInputCls}`}
                          style={{ color: primaryText }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          {renderFooter()}
        </div>
      )}

      {/* 6. BIG NUMBER / STAT FOCUS (ตัวเลขสถิติเด่น 1-2 ค่า) */}
      {layout === 'big-stat' && (
        <div className="w-full h-full flex flex-col">
          {renderHeader()}
          <div className="flex-1 min-h-0 grid grid-cols-12 gap-4 px-6 py-4 items-center overflow-hidden">
            <div className="col-span-7 grid grid-cols-2 gap-3 h-full max-h-[88%]">
              <div
                className="rounded-xl border p-4 flex flex-col items-center justify-center text-center gap-1.5"
                style={{
                  backgroundColor: isDark ? '#1E293B' : theme.primaryHex,
                  borderColor: isDark ? '#38BDF8' : theme.primaryHex,
                  color: '#FFFFFF',
                }}
              >
                <input
                  type="text"
                  value={slide.bigStatValue || '85%'}
                  onChange={(e) => onUpdateSlide({ bigStatValue: e.target.value })}
                  className="w-full text-center bg-transparent text-3xl sm:text-5xl font-extrabold leading-none tabular-nums focus:outline-none focus:ring-1 focus:ring-white/60 rounded"
                  style={{ color: isDark ? '#38BDF8' : '#FFFFFF' }}
                />
                <textarea
                  rows={2}
                  value={slide.bigStatLabel || 'อัตราความเข้าใจของผู้เรียนเมื่อใช้สื่อภาพ'}
                  onChange={(e) => onUpdateSlide({ bigStatLabel: e.target.value })}
                  className="w-full resize-none text-center bg-transparent text-xs sm:text-sm leading-snug text-white/90 focus:outline-none focus:ring-1 focus:ring-white/50 rounded"
                />
              </div>

              <div
                className="rounded-xl border p-4 flex flex-col items-center justify-center text-center gap-1.5"
                style={{
                  backgroundColor: isDark ? '#1E293B' : isPastel ? '#D1FAE5' : surfaceBg,
                  borderColor: isDark ? '#334155' : isPastel ? '#6EE7B7' : cardBorder,
                }}
              >
                <input
                  type="text"
                  value={slide.bigStatValue2 || '3x'}
                  onChange={(e) => onUpdateSlide({ bigStatValue2: e.target.value })}
                  className={`w-full text-center text-3xl sm:text-5xl font-extrabold leading-none tabular-nums ${inlineInputCls}`}
                  style={{ color: isDark ? '#FBBF24' : theme.accentHex }}
                />
                <textarea
                  rows={2}
                  value={slide.bigStatLabel2 || 'ความเร็วในการเตรียมสื่อการสอน'}
                  onChange={(e) => onUpdateSlide({ bigStatLabel2: e.target.value })}
                  className={`w-full resize-none text-center text-xs sm:text-sm leading-snug ${inlineInputCls}`}
                  style={{ color: primaryText }}
                />
              </div>
            </div>

            <div
              className="col-span-5 h-full max-h-[88%] rounded-xl border p-4 flex flex-col justify-center gap-2 overflow-hidden"
              style={{
                backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                borderColor: cardBorder,
              }}
            >
              <div className="text-[11px] font-semibold" style={{ color: mutedText }}>
                คำอธิบายประกอบสถิติ
              </div>
              {(slide.bulletPoints.length > 0
                ? slide.bulletPoints.slice(0, 3)
                : ['สรุปความหมายของตัวเลขสำคัญ', 'แหล่งที่มาหรือเงื่อนไขการวัดผล', 'ข้อเสนอแนะสำหรับนำไปปฏิบัติ']
              ).map((bp, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <span
                    className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: theme.accentHex }}
                  />
                  <textarea
                    rows={2}
                    value={bp}
                    onChange={(e) => updateBulletAt(idx, e.target.value, 3)}
                    className={`w-full resize-none text-xs sm:text-[13px] leading-snug ${inlineInputCls}`}
                    style={{ color: primaryText }}
                  />
                </div>
              ))}
            </div>
          </div>
          {renderFooter()}
        </div>
      )}

      {/* 7. IMAGE GALLERY + CAPTION (แกลเลอรีภาพประกอบ 2-3 ภาพ) */}
      {layout === 'grid-gallery' && (
        <div className="w-full h-full flex flex-col">
          {renderHeader()}
          <div className="flex-1 min-h-0 px-6 py-4 grid grid-cols-3 gap-3.5 overflow-hidden">
            {getGalleryItems().map((item, idx) => {
              const pStyle = pastelCards[idx % 3];
              return (
                <CanvasImageSlot
                  key={idx}
                  src={item.url}
                  alt={item.caption || `ภาพประกอบที่ ${idx + 1}`}
                  caption={item.caption}
                  credit={item.credit}
                  fallbackPrompt={idx === 0 ? slide.aiImagePrompt : `ภาพประกอบที่ ${idx + 1} (${topicTitle || slide.title})`}
                  fallbackKeywords={slide.cc0SearchKeywords || slide.imageKeywords}
                  isDark={isDark}
                  surfaceBg={isDark ? '#1E293B' : isPastel ? pStyle.bg : surfaceBg}
                  accentHex={isPastel ? pStyle.badge : theme.primaryHex}
                  onCaptionChange={(val) => updateGalleryCaption(idx, val)}
                  className="h-full min-h-0"
                />
              );
            })}
          </div>
          {renderFooter()}
        </div>
      )}

      {/* 8. COMPARISON TABLE / TWO-COLUMN PROS & CONS (ตารางเปรียบเทียบ 2 ฝั่ง) */}
      {layout === 'comparison-table' && (
        <div className="w-full h-full flex flex-col">
          {renderHeader()}
          {(() => {
            const comp = getComparisonData();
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
            const leftPanelBg = comp.isQaSlide
              ? isDark
                ? '#0C2D48'
                : isPastel
                  ? '#E0F2FE'
                  : '#F0F9FF'
              : isDark
                ? '#064E3B'
                : isPastel
                  ? '#D1FAE5'
                  : '#ECFDF5';
            const leftPanelBorder = comp.isQaSlide
              ? isDark
                ? '#0284C7'
                : '#7DD3FC'
              : isDark
                ? '#059669'
                : '#6EE7B7';
            const leftHeaderColor = comp.isQaSlide
              ? isDark
                ? '#7DD3FC'
                : '#0369A1'
              : isDark
                ? '#6EE7B7'
                : '#047857';
            const rightPanelBg = comp.isQaSlide
              ? isDark
                ? '#064E3B'
                : isPastel
                  ? '#D1FAE5'
                  : '#ECFDF5'
              : isDark
                ? '#4C1D3D'
                : isPastel
                  ? '#FCE7F3'
                  : '#FFF1F2';
            const rightPanelBorder = comp.isQaSlide
              ? isDark
                ? '#059669'
                : '#6EE7B7'
              : isDark
                ? '#DB2777'
                : '#FDA4AF';
            const rightHeaderColor = comp.isQaSlide
              ? isDark
                ? '#6EE7B7'
                : '#047857'
              : isDark
                ? '#F9A8D4'
                : '#BE123C';

            return (
              <div className="flex-1 min-h-0 grid grid-cols-2 gap-4 px-6 py-4 overflow-hidden">
                {/* Left Side: Questions or Pros */}
                <div
                  className="rounded-xl border p-4 flex flex-col gap-2.5 overflow-hidden"
                  style={{
                    backgroundColor: leftPanelBg,
                    borderColor: leftPanelBorder,
                  }}
                >
                  <input
                    type="text"
                    value={comp.leftHeader}
                    onChange={(e) => updateHeader(0, e.target.value)}
                    className={`w-full text-sm sm:text-base font-bold ${inlineInputCls}`}
                    style={{ color: leftHeaderColor }}
                  />
                  <div className="space-y-2 flex-1 overflow-hidden">
                    {comp.rows.map((row, rIdx) => (
                      <div key={rIdx} className="flex items-start gap-2">
                        <span
                          className="text-[11px] font-bold mt-0.5 shrink-0"
                          style={{ color: leftHeaderColor }}
                        >
                          {comp.isQaSlide ? `Q${rIdx + 1}` : '+'}
                        </span>
                        <textarea
                          rows={2}
                          value={row[0] || ''}
                          onChange={(e) => updateCell(rIdx, 0, e.target.value)}
                          className={`w-full resize-none text-xs sm:text-[13px] leading-snug ${inlineInputCls}`}
                          style={{ color: isDark ? '#F0F9FF' : '#0F172A' }}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right Side: Answers or Cons */}
                <div
                  className="rounded-xl border p-4 flex flex-col gap-2.5 overflow-hidden"
                  style={{
                    backgroundColor: rightPanelBg,
                    borderColor: rightPanelBorder,
                  }}
                >
                  <input
                    type="text"
                    value={comp.rightHeader}
                    onChange={(e) => updateHeader(1, e.target.value)}
                    className={`w-full text-sm sm:text-base font-bold ${inlineInputCls}`}
                    style={{ color: rightHeaderColor }}
                  />
                  <div className="space-y-2 flex-1 overflow-hidden">
                    {comp.rows.map((row, rIdx) => (
                      <div key={rIdx} className="flex items-start gap-2">
                        <span
                          className="text-[11px] font-bold mt-0.5 shrink-0"
                          style={{ color: rightHeaderColor }}
                        >
                          {comp.isQaSlide ? `A${rIdx + 1}` : '−'}
                        </span>
                        <textarea
                          rows={2}
                          value={row[1] || ''}
                          onChange={(e) => updateCell(rIdx, 1, e.target.value)}
                          className={`w-full resize-none text-xs sm:text-[13px] leading-snug ${inlineInputCls}`}
                          style={{ color: isDark ? '#ECFDF5' : '#0F172A' }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}
          {renderFooter()}
        </div>
      )}

      {/* 9. QUOTE / KEY TAKEAWAY (คำคมหรือข้อสรุปสำคัญ) */}
      {layout === 'quote-takeaway' && (
        <div className="w-full h-full flex flex-col">
          {renderHeader()}
          <div className="flex-1 min-h-0 px-8 sm:px-12 py-5 flex items-center justify-center overflow-hidden">
            <div
              className="w-full max-w-2xl rounded-2xl border p-6 sm:p-8 text-center flex flex-col items-center gap-3"
              style={{
                background: isDark
                  ? 'linear-gradient(135deg, #1E293B 0%, #0F172A 100%)'
                  : isPastel
                    ? 'linear-gradient(120deg, #E0F2FE 0%, #D1FAE5 55%, #FCE7F3 100%)'
                    : surfaceBg,
                borderColor: isDark ? '#38BDF8' : isPastel ? '#7DD3FC' : cardBorder,
              }}
            >
              <Quote
                className="w-7 h-7 opacity-80"
                style={{ color: isDark ? '#FBBF24' : theme.accentHex }}
              />
              <textarea
                rows={3}
                value={slide.quoteText ?? slide.bulletPoints[0] ?? slide.title}
                onChange={(e) => onUpdateSlide({ quoteText: e.target.value })}
                placeholder="คลิกพิมพ์ข้อความสรุปใจความสำคัญหรือคำคม..."
                className={`w-full resize-none text-center text-base sm:text-2xl font-semibold leading-snug ${inlineInputCls}`}
                style={{ color: isDark ? '#FFFFFF' : '#0F172A' }}
              />
              <div className="flex items-center justify-center gap-2 w-full max-w-md pt-1">
                <Sparkles
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: isDark ? '#38BDF8' : theme.primaryHex }}
                />
                <input
                  type="text"
                  value={slide.quoteAuthor ?? `ข้อสรุปสำคัญ · ${weekLabel}`}
                  onChange={(e) => onUpdateSlide({ quoteAuthor: e.target.value })}
                  className={`w-full text-center text-xs sm:text-sm font-medium ${inlineInputCls}`}
                  style={{ color: mutedText }}
                />
              </div>
            </div>
          </div>
          {renderFooter()}
        </div>
      )}

      {/* 10. VISUAL TOP + TEXT BOTTOM (ภาพกว้างด้านบน - สรุปด้านล่าง) */}
      {layout === 'visual-top-bottom' && (
        <div className="w-full h-full flex flex-col">
          {renderHeader()}
          <div className="flex-1 min-h-0 px-6 py-3.5 flex flex-col gap-3 overflow-hidden">
            <div className="h-[54%] min-h-0">
              <CanvasImageSlot
                src={slide.imageUrl}
                alt={slide.imageCaption || slide.title}
                caption={slide.imageCaption}
                credit={slide.imageCredit}
                videoUrl={slide.videoUrl}
                videoTitle={slide.videoTitle}
                videoStartTime={slide.videoStartTime}
                mediaDisplayMode={slide.mediaDisplayMode}
                onToggleMediaMode={(mode) => onUpdateSlide({ mediaDisplayMode: mode })}
                fallbackPrompt={slide.aiImagePrompt}
                fallbackKeywords={slide.cc0SearchKeywords || slide.imageKeywords}
                isDark={isDark}
                surfaceBg={isPastel ? '#E0F2FE' : surfaceBg}
                accentHex={theme.primaryHex}
                onCaptionChange={(val) => onUpdateSlide({ imageCaption: val })}
                className="w-full h-full"
              />
            </div>

            <div className="flex-1 min-h-0 grid grid-cols-3 gap-3 items-stretch">
              {[0, 1, 2].map((idx) => {
                const bp = slide.bulletPoints[idx] || `จุดสรุปสำคัญที่ ${idx + 1}`;
                const pStyle = pastelCards[idx % 3];
                return (
                  <div
                    key={idx}
                    className="rounded-xl border px-3 py-2 flex flex-col gap-1 overflow-hidden"
                    style={{
                      backgroundColor: isDark ? '#1E293B' : isPastel ? pStyle.bg : surfaceBg,
                      borderColor: isDark ? '#334155' : isPastel ? pStyle.border : cardBorder,
                    }}
                  >
                    <div
                      className="text-[10px] font-bold"
                      style={{ color: isPastel ? pStyle.label : theme.accentHex }}
                    >
                      จุดเน้นที่ {idx + 1}
                    </div>
                    <textarea
                      rows={2}
                      value={bp}
                      onChange={(e) => updateBulletAt(idx, e.target.value, 3)}
                      className={`w-full flex-1 resize-none text-xs leading-snug ${inlineInputCls}`}
                      style={{ color: primaryText }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
          {renderFooter()}
        </div>
      )}
      </div>

      {/* Inline Slide Video Overlay Player (for text-focused layouts with attached video) */}
      {videoModalOpen && parsedSlideVideo && (
        <div className="absolute inset-0 z-30 bg-slate-950/90 backdrop-blur-xs p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between text-white text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Video className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="font-bold truncate">
                {slide.videoTitle || parsedSlideVideo.providerLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setVideoModalOpen(false)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>ปิดวิดีโอ</span>
            </button>
          </div>
          <div className="flex-1 min-h-0 rounded-lg overflow-hidden bg-black flex items-center justify-center">
            {parsedSlideVideo.embedUrl ? (
              <iframe
                src={parsedSlideVideo.embedUrl}
                title={slide.videoTitle || slide.title}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : parsedSlideVideo.directVideoUrl ? (
              <video
                src={parsedSlideVideo.directVideoUrl}
                controls
                autoPlay
                playsInline
                className="w-full h-full object-contain bg-black"
              />
            ) : (
              <a
                href={parsedSlideVideo.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
              >
                <ExternalLink className="w-4 h-4" />
                <span>เปิดดูวิดีโอภายนอก</span>
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
