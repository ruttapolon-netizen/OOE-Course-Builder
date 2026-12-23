import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

export interface Stage5PdfExportResult {
  blob: Blob;
  fileName: string;
  pageCount: number;
  embeddedImageCount: number;
}

/**
 * Renders self-contained A4 HTML (pure hex CSS + Kanit font + rasterized PNG illustrations)
 * inside an isolated off-screen iframe (preventing Tailwind v4 oklch() parse errors in html2canvas),
 * captures each top-level section/article cleanly so even 30+ page textbooks never hit canvas height limits,
 * downloads a crisp multi-page A4 PDF file directly, and returns metadata + Blob for post-export verification.
 */
export async function exportStage5HtmlToPdf(params: {
  html: string;
  fileName: string;
  orientation?: 'portrait' | 'landscape';
  onProgress?: (statusText: string) => void;
}): Promise<Stage5PdfExportResult> {
  const { html, fileName, orientation = 'portrait', onProgress } = params;
  const isLandscape = orientation === 'landscape';
  const iframeWidthPx = isLandscape ? 1123 : 794; // A4 at 96 DPI
  const iframeMinHeightPx = isLandscape ? 794 : 1123;
  const contentWidthPx = isLandscape ? 1035 : 714;
  const safeFileName = fileName.toLowerCase().endsWith('.pdf')
    ? fileName
    : `${fileName.replace(/\.[^.]+$/, '')}.pdf`;

  onProgress?.(
    isLandscape
      ? 'กำลังจัดเตรียมหน้าเอกสาร A4 แนวนอน (Landscape) สำหรับสร้างไฟล์ PDF...'
      : 'กำลังจัดเตรียมหน้าเอกสาร A4 และภาพประกอบสำหรับสร้างไฟล์ PDF...'
  );

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = `${iframeWidthPx}px`;
  iframe.style.height = `${iframeMinHeightPx}px`;
  iframe.style.border = '0';
  iframe.style.background = '#ffffff';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      throw new Error('ไม่สามารถเตรียมพื้นที่สร้างไฟล์ PDF ได้');
    }

    // Inject clean PDF-optimized CSS overrides inside the isolated iframe (matching Web Preview & Word)
    const pdfSafeHtml = html.replace(
      '</head>',
      `<style>
        html, body {
          background: #ffffff !important;
          width: ${iframeWidthPx}px !important;
          margin: 0 !important;
          padding: 0 !important;
          box-sizing: border-box !important;
        }
        div.WordSection1 {
          width: ${contentWidthPx}px !important;
          margin: 0 auto !important;
          padding: 18px 0 !important;
          background: #ffffff !important;
          box-sizing: border-box !important;
          font-size: ${isLandscape ? '14.5pt' : '14pt'} !important;
          line-height: 1.65 !important;
        }
        img {
          max-width: 100% !important;
          height: auto !important;
        }
        figure {
          page-break-inside: avoid !important;
          break-inside: avoid !important;
        }
        figcaption {
          text-align: center !important;
          font-size: ${isLandscape ? '14.5pt' : '14pt'} !important;
          font-weight: 600 !important;
          color: #1e293b !important;
          margin-top: 8pt !important;
          text-indent: 0 !important;
        }
        table {
          width: 100% !important;
          border-collapse: collapse !important;
          table-layout: auto !important;
          margin: 10pt 0 !important;
          font-size: ${isLandscape ? '13.5pt' : '13pt'} !important;
        }
        th {
          background-color: #e2e8f0 !important;
          color: #0f172a !important;
          font-weight: 700 !important;
          border: 1px solid #94a3b8 !important;
          padding: 7pt 9pt !important;
          font-size: ${isLandscape ? '13.5pt' : '13pt'} !important;
        }
        td {
          border: 1px solid #cbd5e1 !important;
          padding: 6.5pt 9pt !important;
          color: #1e293b !important;
          word-break: break-word !important;
          font-size: ${isLandscape ? '13pt' : '12.5pt'} !important;
          line-height: 1.55 !important;
        }
      </style></head>`
    );

    doc.open();
    doc.write(pdfSafeHtml);
    doc.close();

    // Wait for Kanit webfont and all embedded PNG images to finish decoding
    if (doc.fonts && typeof doc.fonts.ready?.then === 'function') {
      await Promise.race([
        doc.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 3500)),
      ]);
    }
    const imgs = Array.from(doc.querySelectorAll('img'));
    await Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete && img.naturalWidth > 0) {
              resolve();
              return;
            }
            const timer = setTimeout(resolve, 3000);
            img.onload = () => {
              clearTimeout(timer);
              resolve();
            };
            img.onerror = () => {
              clearTimeout(timer);
              resolve();
            };
          })
      )
    );
    const embeddedImageCount = imgs.filter((img) => img.naturalWidth > 0).length;
    await new Promise((resolve) => setTimeout(resolve, 120));

    const container = (doc.querySelector('div.WordSection1') as HTMLElement) || doc.body;
    const directChildren = Array.from(container.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el.offsetHeight > 0
    );

    // Group small contiguous elements into manageable render chunks (< 4200px each)
    // and split on major <section>/<article> boundaries so page breaks feel natural
    const chunks: HTMLElement[][] = [];
    let currentGroup: HTMLElement[] = [];
    let currentHeight = 0;

    for (const child of directChildren) {
      const tag = child.tagName.toLowerCase();
      const isMajorBreak =
        child.classList.contains('a4-section-break') ||
        tag === 'section' ||
        tag === 'article';
      const h = child.offsetHeight || 0;

      if ((isMajorBreak && currentGroup.length > 0) || (currentHeight + h > 4200 && currentGroup.length > 0)) {
        chunks.push(currentGroup);
        currentGroup = [child];
        currentHeight = h;
      } else {
        currentGroup.push(child);
        currentHeight += h;
      }
    }
    if (currentGroup.length > 0) {
      chunks.push(currentGroup);
    }

    const pdf = new jsPDF({
      orientation: isLandscape ? 'landscape' : 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidthMm = isLandscape ? 297 : 210;
    const pageHeightMm = isLandscape ? 210 : 297;
    const marginXMm = isLandscape ? 12 : 14;
    const marginTopMm = isLandscape ? 12 : 14;
    const marginBottomMm = isLandscape ? 12 : 14;
    const usableWidthMm = pageWidthMm - marginXMm * 2;
    const usableHeightMm = pageHeightMm - marginTopMm - marginBottomMm;

    let isFirstPage = true;
    let pageCounter = 0;

    // Render each chunk cleanly into a temporary wrapper inside the same iframe
    const renderSandbox = doc.createElement('div');
    renderSandbox.style.width = `${contentWidthPx}px`;
    renderSandbox.style.background = '#ffffff';
    renderSandbox.style.padding = '8px 0';
    renderSandbox.style.boxSizing = 'border-box';
    doc.body.appendChild(renderSandbox);

    for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
      onProgress?.(`กำลังสร้างไฟล์ PDF (${cIdx + 1}/${chunks.length} ส่วน)...`);
      renderSandbox.innerHTML = '';
      for (const el of chunks[cIdx]) {
        renderSandbox.appendChild(el.cloneNode(true));
      }

      // Ensure iframe height covers sandbox so html2canvas captures full height
      iframe.style.height = `${Math.max(iframeMinHeightPx, renderSandbox.scrollHeight + 80)}px`;
      await new Promise((resolve) => setTimeout(resolve, 40));

      const canvas = await html2canvas(renderSandbox, {
        scale: 2,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        logging: false,
        windowWidth: iframeWidthPx,
      });

      const pxPerMm = canvas.width / usableWidthMm;
      const sliceHeightPx = Math.floor(usableHeightMm * pxPerMm);
      let yOffsetPx = 0;

      while (yOffsetPx < canvas.height) {
        const remainingPx = canvas.height - yOffsetPx;
        const currentSlicePx = Math.min(sliceHeightPx, remainingPx);
        // Skip tiny blank trailing slivers (< 8px)
        if (currentSlicePx < 8 && yOffsetPx > 0) break;

        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = canvas.width;
        pageCanvas.height = currentSlicePx;
        const pCtx = pageCanvas.getContext('2d');
        if (pCtx) {
          pCtx.fillStyle = '#ffffff';
          pCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          pCtx.drawImage(
            canvas,
            0,
            yOffsetPx,
            canvas.width,
            currentSlicePx,
            0,
            0,
            canvas.width,
            currentSlicePx
          );
        }

        const sliceHeightMm = currentSlicePx / pxPerMm;
        if (!isFirstPage) {
          pdf.addPage();
        }
        isFirstPage = false;
        pageCounter += 1;

        const imgData = pageCanvas.toDataURL('image/jpeg', 0.92);
        pdf.addImage(imgData, 'JPEG', marginXMm, marginTopMm, usableWidthMm, sliceHeightMm, undefined, 'FAST');

        // Subtle A4 page number footer
        pdf.setFontSize(9);
        pdf.setTextColor(100, 116, 139);
        pdf.text(String(pageCounter), pageWidthMm / 2, pageHeightMm - 6.5, { align: 'center' });

        yOffsetPx += currentSlicePx;
      }
    }

    onProgress?.('กำลังบันทึกและตรวจสอบความสมบูรณ์ของไฟล์ PDF...');
    const blob = pdf.output('blob');
    pdf.save(safeFileName);
    return {
      blob,
      fileName: safeFileName,
      pageCount: pageCounter,
      embeddedImageCount,
    };
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}
