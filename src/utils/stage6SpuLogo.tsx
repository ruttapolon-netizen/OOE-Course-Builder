import React from 'react';

/**
 * Official Sripatum University (มหาวิทยาลัยศรีปทุม · SPU) uploaded transparent logo assets.
 * Aspect ratio: 1000 × 600 (5:3 = 1.6667).
 */
export const SPU_LOGO_ASSET_PATHS = {
  /** White "SPU" + Pink "SRIPATUM UNIVERSITY" — ideal on dark slide backgrounds */
  dark: '/assets/aistudio/new_logo_spu08_c4e47739.webp',
  /** Dark Charcoal "SPU" + Pink "SRIPATUM UNIVERSITY" — ideal on light slide backgrounds */
  light: '/assets/aistudio/new_logo_spu01_75698efe.webp',
  /** Monochrome white variant */
  white: '/assets/aistudio/new_logo_spu05_e34ac9a5.webp',
  /** Monochrome SPU pink variant */
  pink: '/assets/aistudio/new_logo_spu-2_589d9cb9.webp',
  /** Monochrome charcoal variant */
  charcoal: '/assets/aistudio/new_logo_spu04_7da543b8.webp',
} as const;

export const SPU_LOGO_ASPECT_RATIO = 1000 / 600; // 1.6667 (5:3)

export function getSpuLogoAssetPath(variant: 'light' | 'dark' = 'dark'): string {
  return variant === 'light' ? SPU_LOGO_ASSET_PATHS.light : SPU_LOGO_ASSET_PATHS.dark;
}

export function getSpuLogoAbsoluteUrl(variant: 'light' | 'dark' = 'dark'): string {
  const path = getSpuLogoAssetPath(variant);
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${path}`;
  }
  return path;
}

/**
 * Compatibility helper returning the official uploaded logo URL.
 */
export function getSpuLogoSvgDataUrl(variant: 'light' | 'dark' = 'dark'): string {
  return getSpuLogoAbsoluteUrl(variant);
}

const spuPngCache: Partial<Record<'light' | 'dark', string>> = {};

/**
 * Converts the official uploaded SPU WebP logo into a crisp high-DPI transparent PNG data URL
 * (500 × 300, exact 5:3 ratio) so PowerPoint (.pptx), Google Slides, and jsPDF embed it
 * with 100% compatibility and zero distortion.
 */
export async function getSpuLogoPngDataUrl(variant: 'light' | 'dark' = 'dark'): Promise<string> {
  if (spuPngCache[variant]) return spuPngCache[variant]!;
  const assetPath = getSpuLogoAssetPath(variant);

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return assetPath;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Official SPU logo load failed'));
      el.src = assetPath;
    });

    const targetW = 500;
    const targetH = Math.round(
      img.naturalWidth > 0 && img.naturalHeight > 0
        ? targetW * (img.naturalHeight / img.naturalWidth)
        : 300
    );

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return assetPath;
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const pngUrl = canvas.toDataURL('image/png');
    spuPngCache[variant] = pngUrl;
    return pngUrl;
  } catch {
    return assetPath;
  }
}

/**
 * Compact, refined official SPU logo rendered cleanly at the top-right corner of Stage 6 slides.
 */
export const SpuSlideLogo: React.FC<{
  variant?: 'light' | 'dark';
  compact?: boolean;
  className?: string;
}> = ({ variant = 'dark', compact = false, className = '' }) => {
  const src = getSpuLogoAssetPath(variant);
  return (
    <img
      src={src}
      alt="มหาวิทยาลัยศรีปทุม (SPU)"
      draggable={false}
      className={`pointer-events-none select-none w-auto object-contain block ${
        compact ? 'h-4 sm:h-5' : 'h-6 sm:h-7'
      } ${className}`}
      style={{
        filter:
          variant === 'dark'
            ? 'drop-shadow(0 1px 3px rgba(0, 0, 0, 0.45))'
            : 'drop-shadow(0 1px 2px rgba(15, 23, 42, 0.12))',
      }}
    />
  );
};
