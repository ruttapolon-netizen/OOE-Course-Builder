import {
  SLIDE_THEME_PRESETS,
  SlideBackgroundGradientDirection,
  SlideBackgroundGradientId,
  SlideBackgroundMode,
  SlideBackgroundPatternId,
  SlideCardStyle,
  SlideDesignConfig,
  SlideHeaderStyle,
  SlideItem,
  SlideLogoPosition,
  SlideThemeConfig,
} from '../types/studio';

export interface Stage6SolidBgPreset {
  id: string;
  label: string;
  hex: string;
  isDark: boolean;
}

export interface Stage6GradientPreset {
  id: SlideBackgroundGradientId;
  label: string;
  fromHex: string;
  viaHex: string;
  toHex: string;
  isDark: boolean;
}

export interface Stage6PatternPreset {
  id: SlideBackgroundPatternId;
  label: string;
  description: string;
}

export const STAGE6_SOLID_BG_PRESETS: Stage6SolidBgPreset[] = [
  { id: 'warm-cream', label: 'ครีมอบอุ่น', hex: '#FBF5EA', isDark: false },
  { id: 'pure-white', label: 'ขาวสะอาด', hex: '#FFFFFF', isDark: false },
  { id: 'soft-sky', label: 'ฟ้าอ่อนนุ่ม', hex: '#EFF6FF', isDark: false },
  { id: 'pastel-mint', label: 'เขียวมินต์อ่อน', hex: '#ECFDF5', isDark: false },
  { id: 'soft-lavender', label: 'ม่วงลาเวนเดอร์', hex: '#F5F3FF', isDark: false },
  { id: 'spu-rose', label: 'ชมพูอ่อน SPU', hex: '#FDF2F8', isDark: false },
  { id: 'modern-slate', label: 'เทาโมเดิร์น', hex: '#1E293B', isDark: true },
  { id: 'deep-midnight', label: 'กรมท่าพรีเมียม', hex: '#0F172A', isDark: true },
];

export const STAGE6_GRADIENT_PRESETS: Stage6GradientPreset[] = [
  {
    id: 'ocean-breeze',
    label: 'ฟ้ามหาสมุทร',
    fromHex: '#EFF6FF',
    viaHex: '#E0F2FE',
    toHex: '#F0FDFA',
    isDark: false,
  },
  {
    id: 'sunset-warm',
    label: 'ครีมอบอุ่นตะวัน',
    fromHex: '#FFFBEB',
    viaHex: '#FEF3C7',
    toHex: '#FCE7F3',
    isDark: false,
  },
  {
    id: 'emerald-mist',
    label: 'เขียวมินต์สดใส',
    fromHex: '#ECFDF5',
    viaHex: '#D1FAE5',
    toHex: '#E0F2FE',
    isDark: false,
  },
  {
    id: 'royal-indigo',
    label: 'น้ำเงินวิชาการเข้ม',
    fromHex: '#0F172A',
    viaHex: '#1E3A8A',
    toHex: '#0C4A6E',
    isDark: true,
  },
  {
    id: 'spu-rose',
    label: 'ชมพูพาสเทล SPU',
    fromHex: '#FFF1F2',
    viaHex: '#FCE7F3',
    toHex: '#F3E8FF',
    isDark: false,
  },
  {
    id: 'midnight-slate',
    label: 'มิดไนท์พรีเมียม',
    fromHex: '#090D16',
    viaHex: '#161F33',
    toHex: '#1E293B',
    isDark: true,
  },
  {
    id: 'golden-sand',
    label: 'ทรายทองคลาสสิก',
    fromHex: '#FBF5EA',
    viaHex: '#F7EBD5',
    toHex: '#FEF9EC',
    isDark: false,
  },
  {
    id: 'mint-sky',
    label: 'สกายมินต์คลีน',
    fromHex: '#F8FAFC',
    viaHex: '#E0F2FE',
    toHex: '#ECFEFF',
    isDark: false,
  },
];

export const STAGE6_PATTERN_PRESETS: Stage6PatternPreset[] = [
  { id: 'none', label: 'ไม่มีลวดลาย', description: 'พื้นเรียบสะอาดตา' },
  { id: 'dots', label: 'จุดมินิมอล', description: 'จุดประณีตสไตล์วิชาการ' },
  { id: 'grid', label: 'ตารางบาง', description: 'เส้นกริดสถาปัตย์โปร่งสบาย' },
  { id: 'diagonal', label: 'เส้นทแยงอ่อน', description: 'ลายเส้นเฉียงโมเดิร์น' },
  { id: 'waves', label: 'คลื่นนุ่มนวล', description: 'เส้นคลื่นโค้งเรียบหรู' },
  { id: 'geometric', label: 'เรขาคณิตมุม', description: 'เส้นขอบเรขาคณิตพรีเมียม' },
];

export function isHexDark(hex?: string): boolean {
  if (!hex) return false;
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return false;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.48;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || '#FFFFFF').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return `rgba(255,255,255,${alpha})`;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getPatternCssBackground(
  patternId: SlideBackgroundPatternId,
  isDarkSurface: boolean,
  accentHex = '#1E3A8A'
): string | undefined {
  if (!patternId || patternId === 'none') return undefined;
  const stroke = isDarkSurface ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)';
  const softAccent = isDarkSurface ? 'rgba(242,201,107,0.14)' : hexToRgba(accentHex, 0.1);

  if (patternId === 'dots') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='22' height='22' viewBox='0 0 22 22'><circle cx='3' cy='3' r='1.35' fill='${stroke}'/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }
  if (patternId === 'grid') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><path d='M 32 0 L 0 0 0 32' fill='none' stroke='${stroke}' stroke-width='0.9'/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }
  if (patternId === 'diagonal') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M-4,24 L24,-4 M-4,0 L0,-4 M20,28 L28,20' stroke='${stroke}' stroke-width='1'/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }
  if (patternId === 'waves') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='36' viewBox='0 0 120 36'><path d='M0 18 Q 30 6 60 18 T 120 18' fill='none' stroke='${softAccent}' stroke-width='1.5'/><path d='M0 30 Q 30 18 60 30 T 120 30' fill='none' stroke='${stroke}' stroke-width='1'/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }
  if (patternId === 'geometric') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64' viewBox='0 0 64 64'><polygon points='32,2 62,32 32,62 2,32' fill='none' stroke='${softAccent}' stroke-width='1'/><circle cx='32' cy='32' r='2' fill='${stroke}'/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }
  return undefined;
}

export interface ResolvedSlideVisualStyle {
  mode: SlideBackgroundMode;
  baseBgHex: string;
  gradient?: Stage6GradientPreset;
  gradientDirection: SlideBackgroundGradientDirection;
  gradientCss?: string;
  patternId: SlideBackgroundPatternId;
  patternCss?: string;
  imageUrl?: string;
  imageFit: 'cover' | 'contain';
  overlayOpacity: number;
  overlayTone: 'light' | 'dark';
  isDarkCanvas: boolean;
  headerStyle: SlideHeaderStyle;
  headerBgHex: string;
  headerTextHex: string;
  headerIsDark: boolean;
  logoPosition: SlideLogoPosition;
  showPageNumber: boolean;
  cardStyle: SlideCardStyle;
  cardBgCss: string;
  cardBgHex: string;
  cardBorderHex: string;
  cardTextHex: string;
  cardSubTextHex: string;
  canvasTextHex: string;
  canvasMutedHex: string;
  primaryHex: string;
  accentHex: string;
  heroGoldHex: string;
  heroBgHex: string;
}

export function resolveEffectiveSlideBackground(params: {
  slide?: Partial<SlideItem>;
  designConfig?: Partial<SlideDesignConfig>;
  theme?: SlideThemeConfig;
  deckBackgroundUrl?: string;
  deckBackgroundOverlayOpacity?: number;
  deckBackgroundOverlayTone?: 'light' | 'dark';
}): ResolvedSlideVisualStyle {
  const {
    slide,
    designConfig,
    theme: explicitTheme,
    deckBackgroundUrl,
    deckBackgroundOverlayOpacity,
    deckBackgroundOverlayTone,
  } = params;

  const fallbackPreset = SLIDE_THEME_PRESETS['minimal-clean'];
  const theme: SlideThemeConfig = explicitTheme ||
    designConfig?.theme || {
      presetId: 'minimal-clean',
      primaryHex: fallbackPreset.primaryHex,
      accentHex: fallbackPreset.accentHex,
      bgHex: fallbackPreset.bgHex,
      surfaceHex: fallbackPreset.surfaceHex,
      textHex: fallbackPreset.textHex,
      fontFamily: 'Kanit',
    };

  const slideBgUrl = slide?.backgroundImageUrl?.trim() || '';
  const globalBgUrl = (designConfig?.backgroundImageUrl || deckBackgroundUrl || '').trim();
  const effectiveImageUrl = slideBgUrl || globalBgUrl || undefined;

  // Determine active mode (slide-level overrides deck-level)
  let mode: SlideBackgroundMode =
    slide?.backgroundMode || designConfig?.backgroundMode || (effectiveImageUrl ? 'image' : 'theme');

  if (mode === 'image' && !effectiveImageUrl) {
    mode = 'theme';
  }
  // If a slide explicitly has its own background image and didn't set a non-image mode, prefer image
  if (slideBgUrl && !slide?.backgroundMode) {
    mode = 'image';
  }

  const overlayTone: 'light' | 'dark' =
    slide?.backgroundOverlayTone ||
    designConfig?.backgroundOverlayTone ||
    deckBackgroundOverlayTone ||
    'light';

  const rawOpacity =
    typeof slide?.backgroundOverlayOpacity === 'number'
      ? slide.backgroundOverlayOpacity
      : typeof designConfig?.backgroundOverlayOpacity === 'number'
      ? designConfig.backgroundOverlayOpacity
      : typeof deckBackgroundOverlayOpacity === 'number'
      ? deckBackgroundOverlayOpacity
      : 0.72;
  const normalizedOpacity = rawOpacity > 1 ? rawOpacity / 100 : rawOpacity;
  const overlayOpacity = Math.max(0, Math.min(0.95, normalizedOpacity));

  const imageFit: 'cover' | 'contain' =
    slide?.backgroundImageFit || designConfig?.backgroundImageFit || 'cover';

  const gradientId: SlideBackgroundGradientId =
    slide?.backgroundGradientId || designConfig?.backgroundGradientId || 'ocean-breeze';
  const gradientPreset =
    STAGE6_GRADIENT_PRESETS.find((g) => g.id === gradientId) || STAGE6_GRADIENT_PRESETS[0];
  const gradientDirection: SlideBackgroundGradientDirection =
    slide?.backgroundGradientDirection || designConfig?.backgroundGradientDirection || '135deg';

  const patternId: SlideBackgroundPatternId =
    slide?.backgroundPatternId ??
    designConfig?.backgroundPatternId ??
    (mode === 'pattern' ? 'dots' : 'none');

  // Determine base background color
  const themeCanvasBg =
    theme.presetId === 'minimal-clean' && !designConfig?.backgroundColorHex
      ? '#FBF5EA'
      : theme.bgHex || '#FBF5EA';

  let baseBgHex = themeCanvasBg;
  if (mode === 'solid' || mode === 'pattern') {
    baseBgHex = slide?.backgroundColorHex || designConfig?.backgroundColorHex || themeCanvasBg;
  } else if (mode === 'gradient') {
    baseBgHex = gradientPreset.fromHex;
  } else if (mode === 'image') {
    baseBgHex = overlayTone === 'dark' ? '#0F172A' : '#FBF5EA';
  }

  const isDarkCanvas =
    mode === 'image'
      ? overlayTone === 'dark'
      : mode === 'gradient'
      ? gradientPreset.isDark
      : isHexDark(baseBgHex);

  const primaryHex = theme.primaryHex || '#1E3A8A';
  const accentHex = theme.accentHex || '#0284C7';

  const headerStyle: SlideHeaderStyle = designConfig?.headerStyle || 'dark-band';
  let headerBgHex = '#161922';
  let headerTextHex = '#FFFFFF';
  let headerIsDark = true;

  if (headerStyle === 'theme-band') {
    headerBgHex = primaryHex;
    headerIsDark = isHexDark(primaryHex);
    headerTextHex = headerIsDark ? '#FFFFFF' : '#0F172A';
  } else if (headerStyle === 'minimal-clean') {
    headerBgHex = isDarkCanvas ? '#111827' : '#FFFFFF';
    headerIsDark = isDarkCanvas;
    headerTextHex = isDarkCanvas ? '#F8FAFC' : '#0F172A';
  } else {
    // dark-band (classic charcoal / theme dark header)
    headerBgHex = theme.presetId === 'premium-dark' ? '#0B1120' : '#161922';
    headerIsDark = true;
    headerTextHex = '#FFFFFF';
  }

  const logoPosition: SlideLogoPosition = designConfig?.logoPosition || 'top-right';
  const showPageNumber = designConfig?.showPageNumber !== false;
  const cardStyle: SlideCardStyle =
    designConfig?.cardStyle || (mode === 'image' ? 'translucent' : 'solid');

  const cardBgHex = isDarkCanvas ? '#1E293B' : '#FFFFFF';
  const cardBgCss =
    cardStyle === 'translucent'
      ? isDarkCanvas
        ? 'rgba(15, 23, 42, 0.80)'
        : 'rgba(255, 255, 255, 0.86)'
      : cardBgHex;
  const cardBorderHex = isDarkCanvas ? '#334155' : '#D5DCE6';
  const cardTextHex = isDarkCanvas ? '#F8FAFC' : '#111827';
  const cardSubTextHex = isDarkCanvas ? '#CBD5E1' : '#334155';

  const canvasTextHex = isDarkCanvas ? '#F8FAFC' : '#111827';
  const canvasMutedHex = isDarkCanvas ? '#CBD5E1' : '#475569';

  const gradientCss =
    mode === 'gradient'
      ? `linear-gradient(${gradientDirection}, ${gradientPreset.fromHex} 0%, ${gradientPreset.viaHex} 52%, ${gradientPreset.toHex} 100%)`
      : undefined;

  const patternCss =
    patternId !== 'none'
      ? getPatternCssBackground(patternId, isDarkCanvas, primaryHex)
      : undefined;

  const heroGoldHex =
    theme.presetId === 'genz-vibrant'
      ? '#FDE047'
      : theme.presetId === 'minimal-clean'
      ? '#F2C96B'
      : isHexDark(accentHex)
      ? '#F2C96B'
      : accentHex;

  const heroBgHex =
    mode === 'solid' && isDarkCanvas
      ? baseBgHex
      : theme.presetId === 'premium-dark'
      ? '#090D16'
      : '#161922';

  return {
    mode,
    baseBgHex,
    gradient: mode === 'gradient' ? gradientPreset : undefined,
    gradientDirection,
    gradientCss,
    patternId,
    patternCss,
    imageUrl: mode === 'image' ? effectiveImageUrl : undefined,
    imageFit,
    overlayOpacity,
    overlayTone,
    isDarkCanvas,
    headerStyle,
    headerBgHex,
    headerTextHex,
    headerIsDark,
    logoPosition,
    showPageNumber,
    cardStyle,
    cardBgCss,
    cardBgHex,
    cardBorderHex,
    cardTextHex,
    cardSubTextHex,
    canvasTextHex,
    canvasMutedHex,
    primaryHex,
    accentHex,
    heroGoldHex,
    heroBgHex,
  };
}

/**
 * Compress an uploaded image File into a crisp 16:9-friendly JPEG data URL (<= 1600px wide)
 * so it previews fast, survives JSON serialization, and exports cleanly to PPTX & PDF.
 */
export async function compressBackgroundImageFile(file: File, maxDim = 1600): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้'));
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        try {
          const w = img.naturalWidth || 1600;
          const h = img.naturalHeight || 900;
          const scale = Math.min(1, maxDim / Math.max(w, h));
          const targetW = Math.max(1, Math.round(w * scale));
          const targetH = Math.max(1, Math.round(h * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          resolve(canvas.toDataURL('image/jpeg', 0.86));
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Render a resolved Stage 6 background (Gradient, Pattern, or Solid+Pattern) to a 1280x720 JPEG Data URL
 * for 100% WYSIWYG PPTX / Google Slides export.
 */
export function renderStage6BackgroundToDataUrl(
  style: ResolvedSlideVisualStyle,
  width = 1280,
  height = 720
): string | null {
  if (typeof document === 'undefined') return null;
  if (style.mode !== 'gradient' && style.patternId === 'none') return null;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (style.mode === 'gradient' && style.gradient) {
      let x0 = 0;
      let y0 = 0;
      let x1 = width;
      let y1 = height;
      if (style.gradientDirection === '90deg') {
        x0 = 0;
        y0 = 0;
        x1 = width;
        y1 = 0;
      } else if (style.gradientDirection === '180deg') {
        x0 = 0;
        y0 = 0;
        x1 = 0;
        y1 = height;
      }
      const grad = ctx.createLinearGradient(x0, y0, x1, y1);
      grad.addColorStop(0, style.gradient.fromHex);
      grad.addColorStop(0.52, style.gradient.viaHex);
      grad.addColorStop(1, style.gradient.toHex);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.fillStyle = style.baseBgHex || '#FBF5EA';
      ctx.fillRect(0, 0, width, height);
    }

    // Draw subtle vector pattern directly onto canvas
    if (style.patternId && style.patternId !== 'none') {
      const stroke = style.isDarkCanvas ? 'rgba(255,255,255,0.11)' : 'rgba(15,23,42,0.075)';
      const softAccent = style.isDarkCanvas
        ? 'rgba(242,201,107,0.13)'
        : hexToRgba(style.primaryHex, 0.1);

      if (style.patternId === 'dots') {
        ctx.fillStyle = stroke;
        for (let y = 12; y < height; y += 26) {
          for (let x = 12; x < width; x += 26) {
            ctx.beginPath();
            ctx.arc(x, y, 1.7, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (style.patternId === 'grid') {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1;
        for (let x = 0; x <= width; x += 38) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
        }
        for (let y = 0; y <= height; y += 38) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }
      } else if (style.patternId === 'diagonal') {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.2;
        for (let offset = -height; offset < width + height; offset += 28) {
          ctx.beginPath();
          ctx.moveTo(offset, height);
          ctx.lineTo(offset + height, 0);
          ctx.stroke();
        }
      } else if (style.patternId === 'waves') {
        ctx.lineWidth = 1.8;
        for (let row = 36; row < height; row += 54) {
          ctx.strokeStyle = row % 108 === 36 ? softAccent : stroke;
          ctx.beginPath();
          for (let x = 0; x <= width; x += 12) {
            const y = row + Math.sin((x / 120) * Math.PI * 2) * 10;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      } else if (style.patternId === 'geometric') {
        ctx.strokeStyle = softAccent;
        ctx.lineWidth = 1.2;
        const step = 76;
        for (let y = 0; y < height + step; y += step) {
          for (let x = 0; x < width + step; x += step) {
            ctx.beginPath();
            ctx.moveTo(x, y - 34);
            ctx.lineTo(x + 34, y);
            ctx.lineTo(x, y + 34);
            ctx.lineTo(x - 34, y);
            ctx.closePath();
            ctx.stroke();
          }
        }
      }
    }

    return canvas.toDataURL('image/jpeg', 0.88);
  } catch {
    return null;
  }
}
