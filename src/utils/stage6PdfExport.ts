import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import type { SlideItem, Stage6SlidesData } from '../types/studio';
import { getSpuLogoPngDataUrl } from './stage6SpuLogo';
import { sanitizeStage6SlidesData } from './stage6ExportAudit';
import { resolveEffectiveSlideBackground } from './stage6Backgrounds';

export interface Stage6PdfBuildResult {
  blob: Blob;
  filename: string;
  pageCount: number;
  embeddedImageCount: number;
  missingImageSlides: number[];
}

function escapeHtml(raw: string): string {
  return (raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function splitTitleBody(raw: string): { head: string; body: string } {
  const clean = (raw || '').trim();
  const idx = clean.search(/[:：—]/);
  if (idx > 0 && idx < 46) {
    return { head: clean.slice(0, idx).trim(), body: clean.slice(idx + 1).trim() };
  }
  return { head: '', body: clean };
}

async function resolveImageUrlToDataUrl(url?: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:image/')) return url;
  if (!url.startsWith('http://') && !url.startsWith('https://')) return null;
  try {
    const resp = await fetch(`/api/studio/stage6-image-proxy?url=${encodeURIComponent(url)}`);
    if (!resp.ok) return null;
    const json = (await resp.json()) as { dataUrl?: string };
    return json.dataUrl && json.dataUrl.startsWith('data:image/') ? json.dataUrl : null;
  } catch {
    return null;
  }
}

function buildSingleSlidePdfHtml(params: {
  slide: SlideItem;
  index: number;
  total: number;
  data: Stage6SlidesData;
  resolvedImage?: string | null;
  resolvedBgImage?: string | null;
  resolvedGallery: Array<string | null>;
  resolvedCardImages: Array<string | null>;
  spuLogoLight: string;
  spuLogoDark: string;
}): string {
  const {
    slide,
    index,
    total,
    data,
    resolvedImage,
    resolvedBgImage,
    resolvedGallery,
    resolvedCardImages,
    spuLogoLight,
    spuLogoDark,
  } = params;

  const bgStyle = resolveEffectiveSlideBackground({
    slide,
    designConfig: data.designConfig,
    theme: data.designConfig?.theme,
  });

  const primary = bgStyle.primaryHex;
  const accent = bgStyle.accentHex;
  const gold = bgStyle.heroGoldHex;
  const bullets = (slide.bulletPoints || []).filter((b) => b.trim());
  const isCover = slide.slideRole === 'cover' || (index === 0 && slide.layout === 'title-hero');
  const isImageSources = slide.slideRole === 'image-sources';
  const hasCustomBg = bgStyle.mode !== 'theme' || bgStyle.patternId !== 'none';

  const makeBgLayerHtml = (defaultBgCss: string) => {
    const baseStyle = hasCustomBg
      ? `background-color:${bgStyle.baseBgHex};${bgStyle.gradientCss ? `background-image:${bgStyle.gradientCss};` : ''}`
      : `background:${defaultBgCss};`;
    const imgHtml =
      bgStyle.mode === 'image' && resolvedBgImage
        ? `<img src="${resolvedBgImage}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:${bgStyle.imageFit};z-index:0;" />`
        : '';
    const scrimHtml =
      bgStyle.mode === 'image' && resolvedBgImage && bgStyle.overlayOpacity > 0
        ? `<div style="position:absolute;inset:0;z-index:1;background:${
            bgStyle.overlayTone === 'dark'
              ? `rgba(11,17,32,${bgStyle.overlayOpacity})`
              : `rgba(255,255,255,${bgStyle.overlayOpacity})`
          };"></div>`
        : '';
    const patHtml = bgStyle.patternCss
      ? `<div style="position:absolute;inset:0;z-index:2;background-image:${bgStyle.patternCss};background-repeat:repeat;"></div>`
      : '';
    return `<div style="position:absolute;inset:0;z-index:0;${baseStyle}"></div>${imgHtml}${scrimHtml}${patHtml}`;
  };

  const makeSpuBadgeHtml = (darkSurface: boolean) => {
    if (bgStyle.logoPosition === 'hidden') return '';
    const sideCss = bgStyle.logoPosition === 'top-left' ? 'left:26px;' : 'right:26px;';
    const logoSrc = darkSurface ? spuLogoDark : spuLogoLight;
    return `
      <div style="position:absolute;top:20px;${sideCss}z-index:25;">
        <img src="${logoSrc}" alt="SPU" style="height:34px;width:auto;display:block;object-fit:contain;" />
      </div>`;
  };

  const makePageNumHtml = (darkSurface: boolean) => {
    if (!bgStyle.showPageNumber) return '';
    return `
      <div style="position:absolute;bottom:16px;right:28px;z-index:25;font-size:14px;font-weight:700;padding:3px 10px;border-radius:8px;background:${
        darkSurface ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.75)'
      };color:${darkSurface ? '#E2E8F0' : '#475569'};border:1px solid ${
        darkSurface ? 'rgba(255,255,255,0.12)' : '#CBD5E1'
      };">${String(slide.slideNumber).padStart(2, '0')} / ${String(total).padStart(2, '0')}</div>`;
  };

  const headerPadSide =
    bgStyle.logoPosition === 'top-right'
      ? 'padding-right:210px;'
      : bgStyle.logoPosition === 'top-left'
        ? 'padding-left:210px;'
        : '';
  const headerBorderBottom =
    bgStyle.headerStyle === 'minimal-clean' ? `border-bottom:4px solid ${primary};` : '';

  const getCardBg = (darkCard: boolean) =>
    bgStyle.cardStyle === 'translucent'
      ? darkCard
        ? 'rgba(22,27,40,0.82)'
        : 'rgba(255,255,255,0.86)'
      : darkCard
        ? '#1E293B'
        : '#FFFFFF';
  const getCardBorder = (darkCard: boolean) =>
    darkCard ? 'rgba(255,255,255,0.18)' : '#CBD5E1';

  const bodyDark = bgStyle.isDarkCanvas;

  // Final Image Sources Slide (clean summary + links, zero text overflow)
  if (isImageSources) {
    const imgEntries = (data.slides || [])
      .filter((s) => s.slideRole !== 'image-sources' && Boolean(s.imageUrl))
      .slice(0, 8);
    const totalImages = (data.slides || []).filter(
      (s) => s.slideRole !== 'image-sources' && Boolean(s.imageUrl)
    ).length;

    const listRows = imgEntries
      .map(
        (s) => `
      <div style="display:flex;align-items:flex-start;gap:10px;padding:10px 14px;border-radius:12px;background:${getCardBg(
        bodyDark
      )};border:1px solid ${getCardBorder(bodyDark)};">
        <span style="min-width:34px;height:26px;border-radius:8px;background:${primary};color:#FFFFFF;font-weight:700;font-size:13px;display:flex;align-items:center;justify-content:center;">#${s.slideNumber}</span>
        <div style="flex:1;min-width:0;">
          <div style="font-size:15px;font-weight:700;color:${
            bodyDark ? '#F8FAFC' : '#0F172A'
          };line-height:1.3;">${escapeHtml(s.title)}</div>
          <div style="font-size:13px;font-weight:600;color:${
            bodyDark ? '#CBD5E1' : '#475569'
          };margin-top:2px;">${escapeHtml(s.imageCredit || 'Pixabay / Pexels (Free License)')}</div>
        </div>
      </div>`
      )
      .join('');

    return `
      <div class="slide-root" style="color:${bodyDark ? '#F8FAFC' : '#0F172A'};display:flex;flex-direction:column;">
        ${makeBgLayerHtml('linear-gradient(135deg,#F8FAFC 0%,#EFF6FF 100%)')}
        ${makeSpuBadgeHtml(bgStyle.headerIsDark)}
        <div style="position:relative;z-index:10;background:${bgStyle.headerBgHex};${headerBorderBottom}padding:22px 52px;${headerPadSide}flex-shrink:0;">
          <div style="font-size:13px;font-weight:700;color:${
            bgStyle.headerIsDark ? gold : primary
          };margin-bottom:4px;">${escapeHtml(data.topicTitle)} · แหล่งภาพ Pixabay &amp; Pexels (${totalImages} ภาพ)</div>
          <h1 style="margin:0;font-size:32px;font-weight:800;color:${bgStyle.headerTextHex};line-height:1.2;">${escapeHtml(slide.title)}</h1>
        </div>
        <div style="position:relative;z-index:10;flex:1;padding:20px 52px 36px;display:flex;flex-direction:column;justify-content:space-between;">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
            ${
              listRows ||
              `<div style="grid-column:1/-1;padding:24px;border-radius:14px;background:${getCardBg(
                bodyDark
              )};border:1px solid ${getCardBorder(
                bodyDark
              )};font-size:17px;font-weight:600;color:${
                bodyDark ? '#F8FAFC' : '#334155'
              };">ภาพประกอบทั้งหมดคัดเลือกจาก Pixabay และ Pexels และรวบรวมไว้ใน Google Sheet และโฟลเดอร์ Asset</div>`
            }
          </div>
          <div style="display:flex;gap:16px;align-items:center;padding:16px 20px;border-radius:16px;background:${getCardBg(
            bodyDark
          )};border:2px solid ${primary}44;">
            <div style="flex:1;">
              <div style="font-size:15px;font-weight:800;color:${
                bodyDark ? gold : primary
              };">ตารางแหล่งที่มาฉบับเต็ม (Google Sheet) &amp; โฟลเดอร์ Asset ประจำรายวิชา</div>
              <div style="font-size:13.5px;font-weight:600;color:${
                bodyDark ? '#CBD5E1' : '#475569'
              };margin-top:4px;word-break:break-all;">
                ${
                  data.attributionSheetUrl
                    ? `Google Sheet: ${escapeHtml(data.attributionSheetUrl)}`
                    : 'ดูรายการแหล่งที่มาภาพและลิงก์ต้นฉบับครบทุกหน้าในไฟล์ Google Sheet แหล่งที่มาภาพ'
                }
                ${data.assetFolderUrl ? `<br/>โฟลเดอร์ Asset: ${escapeHtml(data.assetFolderUrl)}` : ''}
              </div>
            </div>
            ${
              totalImages > imgEntries.length
                ? `<div style="padding:8px 14px;border-radius:10px;background:${primary};font-size:14px;font-weight:700;color:#FFFFFF;white-space:nowrap;">+ อีก ${totalImages - imgEntries.length} ภาพใน Sheet</div>`
                : ''
            }
          </div>
        </div>
        ${makePageNumHtml(bodyDark)}
      </div>`;
  }

  // Cover / Back Cover Slide
  if (isCover || slide.slideRole === 'back-cover') {
    const canvasDark = bgStyle.mode !== 'theme' ? bgStyle.isDarkCanvas : true;
    return `
      <div class="slide-root" style="color:${canvasDark ? '#FFFFFF' : '#0F172A'};">
        ${makeBgLayerHtml(`linear-gradient(135deg,${primary} 0%, #0F172A 100%)`)}
        ${makeSpuBadgeHtml(canvasDark)}
        <div style="position:relative;z-index:10;height:100%;padding:64px 64px 48px;display:flex;align-items:center;gap:42px;">
          <div style="flex:1.15;background:${getCardBg(canvasDark)};border:2px solid ${getCardBorder(
            canvasDark
          )};border-radius:24px;padding:38px 40px;display:flex;flex-direction:column;justify-content:center;gap:18px;box-shadow:0 20px 44px rgba(0,0,0,0.22);">
            <div style="width:76px;height:6px;border-radius:999px;background:${canvasDark ? gold : primary};"></div>
            <h1 style="margin:0;font-size:46px;font-weight:800;line-height:1.18;color:${
              canvasDark ? '#FFFFFF' : '#0F172A'
            };word-break:break-word;">${escapeHtml(slide.title)}</h1>
            <p style="margin:0;font-size:24px;font-weight:700;line-height:1.4;color:${
              canvasDark ? gold : primary
            };word-break:break-word;">${escapeHtml(slide.subtitle || data.topicTitle)}</p>
          </div>
          ${
            resolvedImage
              ? `<div style="flex:0.85;display:flex;align-items:center;justify-content:center;">
                   <div style="width:100%;height:420px;border-radius:24px;background:${
                     canvasDark ? 'rgba(18,21,30,0.86)' : 'rgba(255,255,255,0.92)'
                   };border:2px solid ${getCardBorder(
                     canvasDark
                   )};padding:14px;display:flex;align-items:center;justify-content:center;box-shadow:0 24px 48px rgba(0,0,0,0.25);">
                     <img src="${resolvedImage}" alt="" style="max-width:100%;max-height:100%;object-fit:contain;border-radius:14px;" />
                   </div>
                 </div>`
              : ''
          }
        </div>
        ${makePageNumHtml(canvasDark)}
      </div>`;
  }

  // Comparison Table (including Q&A)
  if (slide.layout === 'comparison-table') {
    const headers =
      slide.tableHeaders && slide.tableHeaders.length >= 2
        ? slide.tableHeaders.slice(0, 3)
        : slide.slideRole === 'questions'
          ? ['คำถามท้ายบท (Questions)', 'คำตอบ / เฉลย (Answers)']
          : ['ประเด็นเปรียบเทียบ', 'รายละเอียดสำคัญ'];
    const rows =
      slide.tableRows && slide.tableRows.length > 0
        ? slide.tableRows.slice(0, 4)
        : bullets.slice(0, 4).map((b, i) => {
            const p = splitTitleBody(b);
            return [p.head || `ข้อที่ ${i + 1}`, p.body];
          });

    return `
      <div class="slide-root" style="color:${bodyDark ? '#F8FAFC' : '#0F172A'};display:flex;flex-direction:column;">
        ${makeBgLayerHtml('#FBF5EA')}
        ${makeSpuBadgeHtml(bgStyle.headerIsDark)}
        <div style="position:relative;z-index:10;background:${bgStyle.headerBgHex};${headerBorderBottom}padding:22px 52px;${headerPadSide}flex-shrink:0;">
          <h1 style="margin:0;font-size:33px;font-weight:800;color:${bgStyle.headerTextHex};line-height:1.22;word-break:break-word;">${escapeHtml(slide.title)}</h1>
        </div>
        <div style="position:relative;z-index:10;flex:1;padding:24px 52px 40px;display:flex;flex-direction:column;justify-content:center;">
          <table style="width:100%;border-collapse:separate;border-spacing:0;border-radius:18px;overflow:hidden;border:2px solid ${getCardBorder(
            bodyDark
          )};box-shadow:0 10px 24px rgba(15,23,42,0.08);background:${getCardBg(bodyDark)};">
            <thead>
              <tr>
                ${headers
                  .map(
                    (h, hi) =>
                      `<th style="padding:16px 22px;text-align:left;font-size:19px;font-weight:800;color:#FFFFFF;background:${
                        hi === 0 ? primary : accent
                      };">${escapeHtml(h)}</th>`
                  )
                  .join('')}
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (row, ri) => `
                <tr style="background:${
                  ri % 2 === 0
                    ? getCardBg(bodyDark)
                    : bodyDark
                      ? 'rgba(30,41,59,0.72)'
                      : 'rgba(248,250,252,0.88)'
                };">
                  ${headers
                    .map(
                      (_, ci) =>
                        `<td style="padding:16px 22px;font-size:17px;font-weight:${
                          ci === 0 ? '700' : '600'
                        };color:${
                          bodyDark ? '#F8FAFC' : '#1E293B'
                        };line-height:1.45;border-top:1px solid ${getCardBorder(
                          bodyDark
                        )};vertical-align:top;word-break:break-word;">${escapeHtml(
                          row[ci] || ''
                        )}</td>`
                    )
                    .join('')}
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
        ${makePageNumHtml(bodyDark)}
      </div>`;
  }

  // Hero 3 Cards / Outcomes
  if (slide.layout === 'hero-3cards' || slide.layout === 'card-grid') {
    const cards = bullets.slice(0, 3);
    return `
      <div class="slide-root" style="color:${bodyDark ? '#F8FAFC' : '#111827'};display:flex;flex-direction:column;">
        ${makeBgLayerHtml('#FBF5EA')}
        ${makeSpuBadgeHtml(bgStyle.headerIsDark)}
        <div style="position:relative;z-index:10;background:${bgStyle.headerBgHex};${headerBorderBottom}padding:24px 52px;${headerPadSide}flex-shrink:0;">
          <h1 style="margin:0;font-size:33px;font-weight:800;color:${bgStyle.headerTextHex};line-height:1.22;word-break:break-word;">${escapeHtml(slide.title)}</h1>
        </div>
        <div style="position:relative;z-index:10;flex:1;padding:28px 48px 36px;display:grid;grid-template-columns:repeat(${Math.max(1, cards.length)},1fr);gap:24px;align-items:stretch;min-height:0;">
          ${cards
            .map((b, ci) => {
              const { head, body } = splitTitleBody(b);
              const cardImg = resolvedCardImages[ci] || null;
              const isSparse = `${head} ${body}`.trim().length <= 210;
              return `
                <div style="background:${getCardBg(bodyDark)};border-radius:20px;border:2px solid ${getCardBorder(
                  bodyDark
                )};padding:24px 22px;display:flex;flex-direction:column;justify-content:space-between;gap:14px;box-shadow:0 8px 20px rgba(15,23,42,0.06);overflow:hidden;">
                  <div style="display:flex;flex-direction:column;gap:10px;">
                    <div style="width:52px;height:6px;border-radius:999px;background:${
                      bodyDark ? gold : primary
                    };"></div>
                    ${
                      head
                        ? `<div style="font-size:20px;font-weight:800;color:${
                            bodyDark ? gold : primary
                          };line-height:1.3;word-break:break-word;">${ci + 1}. ${escapeHtml(head.replace(/^\d+\.\s*/, ''))}</div>
                           <div style="font-size:17.5px;font-weight:700;color:${
                             bodyDark ? '#F8FAFC' : '#111827'
                           };line-height:1.45;word-break:break-word;">${escapeHtml(body)}</div>`
                        : `<div style="font-size:19px;font-weight:800;color:${
                            bodyDark ? '#F8FAFC' : '#111827'
                          };line-height:1.45;word-break:break-word;">${ci + 1}. ${escapeHtml(body.replace(/^\d+\.\s*/, ''))}</div>`
                    }
                  </div>
                  ${
                    cardImg && isSparse
                      ? `<div style="flex:1;min-height:0;display:flex;align-items:flex-end;justify-content:center;padding-top:6px;">
                           <img src="${cardImg}" alt="" style="max-width:100%;max-height:230px;width:auto;height:auto;object-fit:contain;border-radius:10px;" />
                         </div>`
                      : ''
                  }
                </div>`;
            })
            .join('')}
        </div>
        ${makePageNumHtml(bodyDark)}
      </div>`;
  }

  // Four Column Grid
  if (slide.layout === 'four-col-grid') {
    const items = bullets.slice(0, 4);
    return `
      <div class="slide-root" style="color:${bodyDark ? '#F8FAFC' : '#111827'};display:flex;flex-direction:column;">
        ${makeBgLayerHtml('#FBF5EA')}
        ${makeSpuBadgeHtml(bgStyle.headerIsDark)}
        <div style="position:relative;z-index:10;background:${bgStyle.headerBgHex};${headerBorderBottom}padding:24px 52px;${headerPadSide}flex-shrink:0;">
          <h1 style="margin:0;font-size:33px;font-weight:800;color:${bgStyle.headerTextHex};line-height:1.22;word-break:break-word;">${escapeHtml(slide.title)}</h1>
        </div>
        <div style="position:relative;z-index:10;flex:1;padding:28px 52px 36px;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:22px;align-items:stretch;min-height:0;">
          ${items
            .map((b, ci) => {
              const { head, body } = splitTitleBody(b);
              const barColor = ci % 2 === 0 ? (bodyDark ? gold : primary) : accent;
              const cardImg = resolvedCardImages[ci] || null;
              const isSparse = `${head} ${body}`.trim().length <= 165;
              return `
                <div style="background:${getCardBg(bodyDark)};border-radius:20px;border:2px solid ${getCardBorder(
                  bodyDark
                )};border-left:10px solid ${barColor};padding:20px 22px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;overflow:hidden;">
                  <div style="display:flex;flex-direction:column;gap:8px;">
                    <div style="font-size:21px;font-weight:800;color:${barColor};line-height:1.28;word-break:break-word;">${ci + 1}. ${escapeHtml((head || `มิติที่ ${ci + 1}`).replace(/^\d+\.\s*/, ''))}</div>
                    <div style="font-size:17.5px;font-weight:700;color:${
                      bodyDark ? '#F8FAFC' : '#111827'
                    };line-height:1.42;word-break:break-word;">${escapeHtml(body)}</div>
                  </div>
                  ${
                    cardImg && isSparse
                      ? `<div style="flex:1;min-height:0;display:flex;align-items:flex-end;justify-content:flex-end;">
                           <img src="${cardImg}" alt="" style="max-width:165px;max-height:105px;width:auto;height:auto;object-fit:contain;border-radius:10px;" />
                         </div>`
                      : ''
                  }
                </div>`;
            })
            .join('')}
        </div>
        ${makePageNumHtml(bodyDark)}
      </div>`;
  }

  // Timeline / Process Steps
  if (slide.layout === 'timeline-steps' || slide.layout === 'process-steps') {
    const steps = bullets.slice(0, 4);
    return `
      <div class="slide-root" style="color:${bodyDark ? '#F8FAFC' : '#0F172A'};display:flex;flex-direction:column;">
        ${makeBgLayerHtml('#FFFFFF')}
        ${makeSpuBadgeHtml(bodyDark)}
        <div style="position:relative;z-index:10;padding:36px 52px 44px;height:100%;display:flex;flex-direction:column;">
          <div style="${headerPadSide}margin-bottom:26px;">
            <h1 style="margin:0;font-size:34px;font-weight:800;color:${
              bodyDark ? '#FFFFFF' : primary
            };line-height:1.2;word-break:break-word;">${escapeHtml(slide.title)}</h1>
            <div style="width:68px;height:5px;border-radius:999px;background:${
              bodyDark ? gold : accent
            };margin-top:10px;"></div>
          </div>
          <div style="flex:1;display:grid;grid-template-columns:repeat(${Math.max(1, steps.length)},1fr);gap:18px;align-items:stretch;min-height:0;">
            ${steps
              .map((b, ci) => {
                const { head, body } = splitTitleBody(b);
                const cardImg = resolvedCardImages[ci] || null;
                const isSparse = `${head} ${body}`.trim().length <= 155;
                return `
                  <div style="background:${getCardBg(bodyDark)};border-radius:20px;border:2px solid ${getCardBorder(
                    bodyDark
                  )};padding:22px 18px;display:flex;flex-direction:column;justify-content:space-between;gap:10px;overflow:hidden;">
                    <div style="display:flex;flex-direction:column;gap:10px;">
                      <div style="display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:50%;background:${
                        bodyDark ? gold : primary
                      };color:${bodyDark ? '#161922' : '#FFFFFF'};font-size:19px;font-weight:800;">0${ci + 1}</div>
                      ${
                        head
                          ? `<div style="font-size:18.5px;font-weight:800;color:${
                              bodyDark ? gold : primary
                            };line-height:1.3;word-break:break-word;">${escapeHtml(head)}</div>`
                          : ''
                      }
                      <div style="font-size:16px;font-weight:600;color:${
                        bodyDark ? '#E2E8F0' : '#1E293B'
                      };line-height:1.45;word-break:break-word;">${escapeHtml(body)}</div>
                    </div>
                    ${
                      cardImg && isSparse
                        ? `<div style="flex:1;min-height:0;display:flex;align-items:flex-end;justify-content:center;">
                             <img src="${cardImg}" alt="" style="max-width:100%;max-height:135px;width:auto;height:auto;object-fit:contain;border-radius:10px;" />
                           </div>`
                        : ''
                    }
                  </div>`;
              })
              .join('')}
          </div>
        </div>
        ${makePageNumHtml(bodyDark)}
      </div>`;
  }

  // Big Stat
  if (slide.layout === 'big-stat') {
    return `
      <div class="slide-root" style="color:${bodyDark ? '#F8FAFC' : '#0F172A'};">
        ${makeBgLayerHtml('#F8FAFC')}
        ${makeSpuBadgeHtml(bodyDark)}
        <div style="position:relative;z-index:10;padding:36px 52px 44px;height:100%;display:flex;flex-direction:column;">
          <div style="${headerPadSide}margin-bottom:20px;">
            <h1 style="margin:0;font-size:34px;font-weight:800;color:${
              bodyDark ? '#FFFFFF' : primary
            };line-height:1.2;word-break:break-word;">${escapeHtml(slide.title)}</h1>
            <div style="width:68px;height:5px;border-radius:999px;background:${
              bodyDark ? gold : accent
            };margin-top:10px;"></div>
          </div>
          <div style="flex:1;display:flex;align-items:center;gap:32px;">
            <div style="flex:1.1;background:${getCardBg(bodyDark)};border-radius:24px;border:2px solid ${getCardBorder(
              bodyDark
            )};padding:30px;display:flex;flex-direction:column;justify-content:center;gap:16px;box-shadow:0 12px 28px rgba(15,23,42,0.08);">
              <div style="display:flex;gap:18px;">
                <div style="flex:1;padding:18px 20px;border-radius:16px;background:${primary};color:#FFFFFF;">
                  <div style="font-size:46px;font-weight:900;line-height:1.1;">${escapeHtml(slide.bigStatValue || '85%')}</div>
                  <div style="font-size:16px;font-weight:700;margin-top:6px;opacity:0.95;">${escapeHtml(slide.bigStatLabel || 'ตัวชี้วัดหลัก')}</div>
                </div>
                ${
                  slide.bigStatValue2
                    ? `<div style="flex:1;padding:18px 20px;border-radius:16px;background:${accent};color:#FFFFFF;">
                         <div style="font-size:46px;font-weight:900;line-height:1.1;">${escapeHtml(slide.bigStatValue2)}</div>
                         <div style="font-size:16px;font-weight:700;margin-top:6px;opacity:0.95;">${escapeHtml(slide.bigStatLabel2 || '')}</div>
                       </div>`
                    : ''
                }
              </div>
              <div style="display:flex;flex-direction:column;gap:10px;margin-top:4px;">
                ${bullets
                  .slice(0, 3)
                  .map(
                    (b) =>
                      `<div style="display:flex;gap:10px;align-items:flex-start;font-size:17.5px;font-weight:600;color:${
                        bodyDark ? '#F8FAFC' : '#1E293B'
                      };line-height:1.45;">
                         <span style="width:10px;height:10px;border-radius:50%;background:${
                           bodyDark ? gold : accent
                         };margin-top:9px;flex-shrink:0;"></span>
                         <span>${escapeHtml(b)}</span>
                       </div>`
                  )
                  .join('')}
              </div>
            </div>
            ${
              resolvedImage
                ? `<div style="flex:0.8;height:410px;border-radius:22px;background:${getCardBg(
                    bodyDark
                  )};border:2px solid ${getCardBorder(
                    bodyDark
                  )};padding:12px;display:flex;align-items:center;justify-content:center;">
                     <img src="${resolvedImage}" alt="" style="max-width:100%;max-height:100%;object-fit:contain;border-radius:14px;" />
                   </div>`
                : ''
            }
          </div>
        </div>
        ${makePageNumHtml(bodyDark)}
      </div>`;
  }

  // Quote Takeaway
  if (slide.layout === 'quote-takeaway') {
    return `
      <div class="slide-root" style="color:${bodyDark ? '#F8FAFC' : '#0F172A'};">
        ${makeBgLayerHtml('linear-gradient(135deg,#F8FAFC 0%,#EEF2FF 100%)')}
        ${makeSpuBadgeHtml(bodyDark)}
        <div style="position:relative;z-index:10;padding:44px 56px;height:100%;display:flex;align-items:center;gap:36px;">
          <div style="flex:1.15;background:${getCardBg(bodyDark)};border-radius:26px;border:2px solid ${getCardBorder(
            bodyDark
          )};border-left:10px solid ${bodyDark ? gold : primary};padding:38px 36px;display:flex;flex-direction:column;justify-content:center;gap:18px;box-shadow:0 16px 36px rgba(15,23,42,0.1);">
            <h1 style="margin:0;font-size:32px;font-weight:800;color:${
              bodyDark ? gold : primary
            };line-height:1.22;">${escapeHtml(slide.title)}</h1>
            <p style="margin:0;font-size:24px;font-weight:700;color:${
              bodyDark ? '#FFFFFF' : '#0F172A'
            };line-height:1.48;word-break:break-word;">“${escapeHtml(
              slide.quoteText || bullets[0] || slide.title
            )}”</p>
            ${
              slide.quoteAuthor
                ? `<div style="font-size:17px;font-weight:700;color:${
                    bodyDark ? gold : accent
                  };">— ${escapeHtml(slide.quoteAuthor)}</div>`
                : ''
            }
          </div>
          ${
            resolvedImage
              ? `<div style="flex:0.8;height:410px;border-radius:22px;background:${getCardBg(
                  bodyDark
                )};border:2px solid ${getCardBorder(
                  bodyDark
                )};padding:12px;display:flex;align-items:center;justify-content:center;box-shadow:0 12px 26px rgba(15,23,42,0.08);">
                   <img src="${resolvedImage}" alt="" style="max-width:100%;max-height:100%;object-fit:contain;border-radius:14px;" />
                 </div>`
              : ''
          }
        </div>
        ${makePageNumHtml(bodyDark)}
      </div>`;
  }

  // Grid Gallery
  if (slide.layout === 'grid-gallery') {
    const imgs = (resolvedGallery.length > 0 ? resolvedGallery : [resolvedImage]).filter(Boolean) as string[];
    return `
      <div class="slide-root" style="color:${bodyDark ? '#F8FAFC' : '#0F172A'};display:flex;flex-direction:column;">
        ${makeBgLayerHtml('#FFFFFF')}
        ${makeSpuBadgeHtml(bgStyle.headerIsDark)}
        <div style="position:relative;z-index:10;background:${bgStyle.headerBgHex};${headerBorderBottom}padding:22px 52px;${headerPadSide}flex-shrink:0;">
          <h1 style="margin:0;font-size:33px;font-weight:800;color:${bgStyle.headerTextHex};line-height:1.2;">${escapeHtml(slide.title)}</h1>
        </div>
        <div style="position:relative;z-index:10;flex:1;padding:24px 52px 40px;display:flex;flex-direction:column;gap:16px;">
          <div style="flex:1;display:grid;grid-template-columns:repeat(${Math.max(1, Math.min(3, imgs.length || 1))},1fr);gap:18px;">
            ${imgs
              .slice(0, 3)
              .map(
                (src) => `
              <div style="background:${getCardBg(bodyDark)};border-radius:18px;border:2px solid ${getCardBorder(
                bodyDark
              )};padding:10px;display:flex;align-items:center;justify-content:center;overflow:hidden;">
                <img src="${src}" alt="" style="max-width:100%;max-height:290px;object-fit:contain;border-radius:12px;" />
              </div>`
              )
              .join('')}
          </div>
          <div style="display:grid;grid-template-columns:repeat(${Math.max(1, Math.min(3, bullets.length || 1))},1fr);gap:14px;">
            ${bullets
              .slice(0, 3)
              .map(
                (b) =>
                  `<div style="padding:12px 16px;border-radius:14px;background:${getCardBg(
                    bodyDark
                  )};border:1px solid ${getCardBorder(
                    bodyDark
                  )};font-size:16px;font-weight:700;color:${
                    bodyDark ? '#F8FAFC' : '#1E293B'
                  };line-height:1.4;">${escapeHtml(b)}</div>`
              )
              .join('')}
          </div>
        </div>
        ${makePageNumHtml(bodyDark)}
      </div>`;
  }

  // Visual Top-Bottom
  if (slide.layout === 'visual-top-bottom') {
    return `
      <div class="slide-root" style="color:${bodyDark ? '#F8FAFC' : '#0F172A'};display:flex;flex-direction:column;">
        ${makeBgLayerHtml('#F8FAFC')}
        ${makeSpuBadgeHtml(bgStyle.headerIsDark)}
        <div style="position:relative;z-index:10;background:${bgStyle.headerBgHex};${headerBorderBottom}padding:22px 52px;${headerPadSide}flex-shrink:0;">
          <h1 style="margin:0;font-size:33px;font-weight:800;color:${bgStyle.headerTextHex};line-height:1.2;">${escapeHtml(slide.title)}</h1>
        </div>
        <div style="position:relative;z-index:10;flex:1;padding:20px 52px 38px;display:flex;flex-direction:column;gap:16px;">
          ${
            resolvedImage
              ? `<div style="height:265px;border-radius:20px;background:${getCardBg(
                  bodyDark
                )};border:2px solid ${getCardBorder(
                  bodyDark
                )};padding:10px;display:flex;align-items:center;justify-content:center;">
                   <img src="${resolvedImage}" alt="" style="max-width:100%;max-height:100%;object-fit:contain;border-radius:12px;" />
                 </div>`
              : ''
          }
          <div style="flex:1;display:grid;grid-template-columns:repeat(${Math.max(1, Math.min(3, bullets.length || 1))},1fr);gap:16px;">
            ${bullets
              .slice(0, 3)
              .map(
                (b, idx) => `
              <div style="background:${getCardBg(bodyDark)};border-radius:18px;border:2px solid ${getCardBorder(
                bodyDark
              )};border-top:5px solid ${
                idx % 2 === 0 ? (bodyDark ? gold : primary) : accent
              };padding:16px 18px;display:flex;align-items:center;font-size:17px;font-weight:700;color:${
                bodyDark ? '#F8FAFC' : '#0F172A'
              };line-height:1.42;word-break:break-word;">
                ${escapeHtml(b)}
              </div>`
              )
              .join('')}
          </div>
        </div>
        ${makePageNumHtml(bodyDark)}
      </div>`;
  }

  // Default & Split Left-Right
  const imageFirst = slide.splitDirection === 'image-left';
  const textCardHtml = `
    <div style="flex:1.18;background:${getCardBg(bodyDark)};border-radius:24px;border:2px solid ${getCardBorder(
      bodyDark
    )};border-top:6px solid ${bodyDark ? gold : primary};padding:30px 32px;display:flex;flex-direction:column;justify-content:center;gap:16px;box-shadow:0 14px 32px rgba(15,23,42,0.09);">
      ${
        slide.slideRole === 'case-study'
          ? `<div style="display:inline-flex;align-self:flex-start;padding:5px 14px;border-radius:999px;background:${accent};color:#FFFFFF;font-size:14px;font-weight:800;">กรณีศึกษา</div>`
          : slide.slideRole === 'summary'
            ? `<div style="display:inline-flex;align-self:flex-start;padding:5px 14px;border-radius:999px;background:${accent};color:#FFFFFF;font-size:14px;font-weight:800;">สรุปประเด็นสำคัญ</div>`
            : ''
      }
      <h1 style="margin:0;font-size:32px;font-weight:800;color:${
        bodyDark ? '#FFFFFF' : primary
      };line-height:1.22;word-break:break-word;">${escapeHtml(slide.title)}</h1>
      <div style="display:flex;flex-direction:column;gap:13px;">
        ${bullets
          .slice(0, 4)
          .map((b, bi) => {
            const { head, body } = splitTitleBody(b);
            return `
              <div style="display:flex;align-items:flex-start;gap:12px;">
                <span style="min-width:28px;height:28px;border-radius:9px;background:${
                  bodyDark ? gold : primary
                };color:${bodyDark ? '#161922' : '#FFFFFF'};font-size:14px;font-weight:800;display:flex;align-items:center;justify-content:center;margin-top:2px;">${bi + 1}</span>
                <div style="flex:1;font-size:18px;font-weight:600;color:${
                  bodyDark ? '#E2E8F0' : '#1E293B'
                };line-height:1.45;word-break:break-word;">
                  ${
                    head
                      ? `<strong style="font-weight:800;color:${
                          bodyDark ? '#FFFFFF' : '#0F172A'
                        };">${escapeHtml(head)}:</strong> `
                      : ''
                  }${escapeHtml(body)}
                </div>
              </div>`;
          })
          .join('')}
      </div>
    </div>`;

  const imageFrameHtml = resolvedImage
    ? `<div style="flex:0.82;height:440px;background:${getCardBg(
        bodyDark
      )};border-radius:24px;border:2px solid ${getCardBorder(
        bodyDark
      )};padding:14px;display:flex;align-items:center;justify-content:center;box-shadow:0 12px 26px rgba(15,23,42,0.08);">
         <img src="${resolvedImage}" alt="" style="max-width:100%;max-height:100%;object-fit:contain;border-radius:14px;" />
       </div>`
    : '';

  return `
    <div class="slide-root" style="color:${bodyDark ? '#F8FAFC' : '#0F172A'};">
      ${makeBgLayerHtml('linear-gradient(135deg,#F8FAFC 0%,#F1F5F9 100%)')}
      ${makeSpuBadgeHtml(bodyDark)}
      <div style="position:relative;z-index:10;padding:72px 52px 48px;height:100%;display:flex;align-items:center;gap:30px;">
        ${imageFirst ? `${imageFrameHtml}${textCardHtml}` : `${textCardHtml}${imageFrameHtml}`}
      </div>
      ${makePageNumHtml(bodyDark)}
    </div>`;
}

/**
 * Generates a high-resolution 16:9 landscape PDF of ALL Stage 6 slides with:
 * - Every remote Pexels/Pixabay image & custom background image pre-resolved via server proxy
 * - Sripatum University (SPU) logo embedded on every page according to user position setting
 * - Bold Kanit typography, diverse backgrounds, framed images, zero text clipping
 */
export async function buildStage6PdfBlob(params: {
  data: Stage6SlidesData;
  courseCode?: string;
  onProgress?: (msg: string) => void;
}): Promise<Stage6PdfBuildResult> {
  const { data: rawData, courseCode, onProgress } = params;
  const { data } = sanitizeStage6SlidesData(rawData);
  const slides = data.slides || [];
  const total = slides.length;

  onProgress?.('กำลังเตรียมโลโก้มหาวิทยาลัยศรีปทุม พื้นหลัง และดาวน์โหลดภาพประกอบทุกสไลด์...');
  const [spuLogoLight, spuLogoDark, resolvedDeckBg] = await Promise.all([
    getSpuLogoPngDataUrl('light'),
    getSpuLogoPngDataUrl('dark'),
    resolveImageUrlToDataUrl(data.designConfig?.backgroundImageUrl),
  ]);

  const resolvedImages = new Map<string, string | null>();
  const resolvedBgImages = new Map<string, string | null>();
  const resolvedGalleries = new Map<string, Array<string | null>>();
  const resolvedCardImagesMap = new Map<string, Array<string | null>>();
  const missingImageSlides: number[] = [];
  let embeddedImageCount = 0;

  const imgBatch = 4;
  for (let i = 0; i < slides.length; i += imgBatch) {
    const chunk = slides.slice(i, i + imgBatch);
    onProgress?.(
      `กำลังฝังภาพประกอบลงสไลด์ (${Math.min(total, i + chunk.length)}/${total} หน้า)...`
    );
    await Promise.all(
      chunk.map(async (slide) => {
        if (slide.imageUrl) {
          const dataUrl = await resolveImageUrlToDataUrl(slide.imageUrl);
          resolvedImages.set(slide.id, dataUrl);
          if (dataUrl) {
            embeddedImageCount += 1;
          } else {
            missingImageSlides.push(slide.slideNumber);
          }
        }
        if (slide.backgroundImageUrl) {
          const bgUrl = await resolveImageUrlToDataUrl(slide.backgroundImageUrl);
          resolvedBgImages.set(slide.id, bgUrl);
        }
        if (slide.galleryItems && slide.galleryItems.length > 0) {
          const gList = await Promise.all(
            slide.galleryItems.slice(0, 3).map((g) => resolveImageUrlToDataUrl(g.url))
          );
          resolvedGalleries.set(slide.id, gList);
        }
        if (slide.cardImages && slide.cardImages.length > 0) {
          const cList = await Promise.all(
            slide.cardImages.slice(0, 4).map((c) => resolveImageUrlToDataUrl(c.url))
          );
          resolvedCardImagesMap.set(slide.id, cList);
          embeddedImageCount += cList.filter(Boolean).length;
        }
      })
    );
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = '1280px';
  iframe.style.height = '720px';
  iframe.style.border = 'none';
  document.body.appendChild(iframe);

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: [960, 540],
    compress: true,
  });

  try {
    const doc = iframe.contentDocument!;
    doc.open();
    doc.write(`<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="utf-8" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Kanit:wght@400;600;700;800;900&display=swap" rel="stylesheet" />
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; width: 1280px; height: 720px; overflow: hidden; background: #FFFFFF; font-family: 'Kanit', 'Noto Sans Thai', sans-serif; }
  .slide-root { position: relative; width: 1280px; height: 720px; overflow: hidden; font-family: 'Kanit', 'Noto Sans Thai', sans-serif; }
</style>
</head>
<body><div id="mount"></div></body>
</html>`);
    doc.close();

    await new Promise<void>((resolve) => setTimeout(resolve, 350));
    if (doc.fonts?.ready) {
      await doc.fonts.ready.catch(() => {});
    }

    const mount = doc.getElementById('mount')!;

    for (let i = 0; i < slides.length; i++) {
      const slide = slides[i];
      onProgress?.(`กำลังสร้างหน้า PDF ที่ ${i + 1}/${total}...`);

      mount.innerHTML = buildSingleSlidePdfHtml({
        slide,
        index: i,
        total,
        data,
        resolvedImage: resolvedImages.get(slide.id) || null,
        resolvedBgImage: resolvedBgImages.get(slide.id) ?? resolvedDeckBg ?? null,
        resolvedGallery: resolvedGalleries.get(slide.id) || [],
        resolvedCardImages: resolvedCardImagesMap.get(slide.id) || [],
        spuLogoLight,
        spuLogoDark,
      });

      const imgs = Array.from(mount.querySelectorAll('img'));
      await Promise.all(
        imgs.map(
          (img) =>
            img.complete
              ? Promise.resolve()
              : new Promise<void>((res) => {
                  img.onload = () => res();
                  img.onerror = () => res();
                })
        )
      );

      const canvas = await html2canvas(mount.firstElementChild as HTMLElement, {
        scale: 2,
        width: 1280,
        height: 720,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#FFFFFF',
        logging: false,
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.93);
      if (i > 0) {
        pdf.addPage([960, 540], 'landscape');
      }
      pdf.addImage(imgData, 'JPEG', 0, 0, 960, 540, undefined, 'FAST');
    }
  } finally {
    document.body.removeChild(iframe);
  }

  const blob = pdf.output('blob');
  const safeCode = (courseCode || 'COURSE').replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `${safeCode}_Week${String(data.weekNumber).padStart(2, '0')}_Slides_16x9.pdf`;

  return {
    blob,
    filename,
    pageCount: total,
    embeddedImageCount,
    missingImageSlides,
  };
}

