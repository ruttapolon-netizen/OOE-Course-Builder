import { prepareStage5SvgForDisplay } from './stage5DocumentAudit';

export interface RasterizedPngResult {
  dataUrl: string;
  bytes: Uint8Array;
  width: number;
  height: number;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return base64ToUint8Array(b64);
}

/**
 * Sanitizes AI-generated SVG markup so XML parsing in browser Image/Canvas never fails
 * (fixes unescaped '&', ensures xmlns, parses viewBox aspect ratio, strips external @import).
 */
function sanitizeSvgForRaster(rawSvg: string): {
  svg: string;
  width: number;
  height: number;
} {
  let svg = (rawSvg || '').trim();
  const startIdx = svg.search(/<svg[\s>]/i);
  const endIdx = svg.toLowerCase().lastIndexOf('</svg>');
  if (startIdx >= 0 && endIdx > startIdx) {
    svg = svg.slice(startIdx, endIdx + 6);
  }

  // Apply safe Stage 5 display cleanup (larger SVG text, no in-image "ภาพที่" or image descriptions)
  svg = prepareStage5SvgForDisplay(svg);

  // Strip external CSS @import that could block or taint canvas
  svg = svg.replace(/@import\s+[^;]+;/gi, '');

  // Escape stray ampersands not part of a valid XML entity
  svg = svg.replace(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/g, '&amp;');

  // Parse viewBox to preserve the illustration's true natural aspect ratio at crisp 1400px width
  let width = 1400;
  let height = 820;
  const vbMatch = svg.match(/viewBox\s*=\s*["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
  if (vbMatch) {
    const vbW = Number(vbMatch[1]);
    const vbH = Number(vbMatch[2]);
    if (vbW > 0 && vbH > 0) {
      const ratio = vbW / vbH;
      width = Math.max(1200, Math.min(1600, Math.round(vbW)));
      height = Math.max(360, Math.min(1400, Math.round(width / ratio)));
    }
  }

  // Ensure xmlns and explicit pixel width/height attributes on root <svg>
  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/<svg[^>]*\bwidth\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, `<svg width="${width}"`);
  }
  if (!/<svg[^>]*\bheight\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, `<svg height="${height}"`);
  }

  return { svg, width, height };
}

function drawFallbackCanvasPng(
  title: string,
  _caption: string,
  width = 1200,
  height = 520
): RasterizedPngResult {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, width - 40, height - 40);

    ctx.fillStyle = '#1E3A8A';
    ctx.fillRect(20, 20, width - 40, 110);

    const cleanTitle = (title || 'แผนภาพประกอบการสอน')
      .replace(/^ภาพ(?:ประกอบ)?ที่\s*\d+(?:\.\d+)?\s*[:：\-–—]?\s*/i, '')
      .trim();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 34px Kanit, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanTitle.slice(0, 52), width / 2, 75);

    ctx.fillStyle = '#1E293B';
    ctx.font = '600 28px Kanit, sans-serif';
    ctx.fillText('แผนภาพสรุปแนวคิดสำคัญ', width / 2, height / 2 + 40);
  }
  const dataUrl = canvas.toDataURL('image/png');
  return {
    dataUrl,
    bytes: dataUrlToBytes(dataUrl),
    width,
    height,
  };
}

/**
 * Guarantees a genuine raster PNG (`data:image/png;base64,...` + raw PNG bytes)
 * from any Stage 5 SVG illustration or raster data URL so Google Docs, Word, and PDF
 * NEVER drop images (Google Docs silently strips SVG data URLs).
 */
export async function rasterizeIllustrationToPng(
  svgOrDataUrl: string,
  fallbackTitle = '',
  fallbackCaption = ''
): Promise<RasterizedPngResult> {
  const trimmed = (svgOrDataUrl || '').trim();

  // If already a PNG data URL, measure natural dimensions and return directly
  if (trimmed.startsWith('data:image/png;base64,')) {
    const dims = await new Promise<{ w: number; h: number }>((resolve) => {
      const img = new Image();
      img.onload = () =>
        resolve({ w: img.naturalWidth || 1200, h: img.naturalHeight || 660 });
      img.onerror = () => resolve({ w: 1200, h: 660 });
      img.src = trimmed;
    });
    return {
      dataUrl: trimmed,
      bytes: dataUrlToBytes(trimmed),
      width: dims.w,
      height: dims.h,
    };
  }

  // If JPEG/WebP data URL, re-encode cleanly onto canvas as PNG for uniform OOXML/PDF embedding
  if (trimmed.startsWith('data:image/')) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const w = img.naturalWidth || 1200;
          const h = img.naturalHeight || 660;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(drawFallbackCanvasPng(fallbackTitle, fallbackCaption));
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const png = canvas.toDataURL('image/png');
          resolve({ dataUrl: png, bytes: dataUrlToBytes(png), width: w, height: h });
        } catch {
          resolve(drawFallbackCanvasPng(fallbackTitle, fallbackCaption));
        }
      };
      img.onerror = () => resolve(drawFallbackCanvasPng(fallbackTitle, fallbackCaption));
      img.src = trimmed;
    });
  }

  const { svg, width, height } = sanitizeSvgForRaster(trimmed);

  // Try rasterizing SVG via Blob URL first, then via base64 SVG URL if Blob fails
  const attemptLoad = (src: string, revokeAfter = false): Promise<RasterizedPngResult | null> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            if (revokeAfter) URL.revokeObjectURL(src);
            resolve(null);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const png = canvas.toDataURL('image/png');
          if (revokeAfter) URL.revokeObjectURL(src);
          resolve({ dataUrl: png, bytes: dataUrlToBytes(png), width, height });
        } catch {
          if (revokeAfter) URL.revokeObjectURL(src);
          resolve(null);
        }
      };
      img.onerror = () => {
        if (revokeAfter) URL.revokeObjectURL(src);
        resolve(null);
      };
      img.src = src;
    });

  try {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const fromBlob = await attemptLoad(blobUrl, true);
    if (fromBlob) return fromBlob;
  } catch {
    // try data URL next
  }

  try {
    const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    const fromData = await attemptLoad(svgDataUrl, false);
    if (fromData) return fromData;
  } catch {
    // fall through to canvas fallback
  }

  return drawFallbackCanvasPng(fallbackTitle, fallbackCaption, width, height);
}
