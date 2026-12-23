import type {
  SlideItem,
  SlideMediaSourceType,
  SlideVideoSourceType,
  Stage6ExtraMediaAsset,
  Stage6SlidesData,
} from '../types/studio';

export interface ParsedSlideVideoInfo {
  provider: SlideVideoSourceType;
  providerLabel: string;
  embedUrl?: string;
  directVideoUrl?: string;
  originalUrl: string;
  thumbnailUrl?: string;
  isPlayableInline: boolean;
}

function parseStartSeconds(startTime?: string): number {
  const raw = (startTime || '').trim();
  if (!raw) return 0;
  if (/^\d+$/.test(raw)) return Number(raw);
  const parts = raw.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

/**
 * Parses YouTube, Vimeo, Google Drive, direct MP4/WebM, or uploaded blob URLs
 * into an inline playable representation for the 16:9 slide canvas and Google Sites embed.
 */
export function parseSlideVideoUrl(
  rawUrl?: string,
  startTime?: string
): ParsedSlideVideoInfo | null {
  const url = (rawUrl || '').trim();
  if (!url) return null;

  const startSec = parseStartSeconds(startTime);

  // Blob or data video uploaded from local device
  if (url.startsWith('blob:') || url.startsWith('data:video/')) {
    return {
      provider: 'upload',
      providerLabel: 'วิดีโออัปโหลดจากเครื่อง',
      directVideoUrl: url,
      originalUrl: url,
      isPlayableInline: true,
    };
  }

  // Direct MP4 / WebM / OGG / MOV video file URL
  if (/\.(mp4|webm|ogg|mov)(?:[?#].*)?$/i.test(url)) {
    return {
      provider: 'url',
      providerLabel: 'ไฟล์วิดีโอโดยตรง (MP4/WebM)',
      directVideoUrl: url,
      originalUrl: url,
      isPlayableInline: true,
    };
  }

  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();

    // YouTube (youtube.com/watch?v=, youtu.be/, youtube.com/shorts/, youtube.com/embed/)
    if (
      host.includes('youtube.com') ||
      host.includes('youtu.be') ||
      host.includes('youtube-nocookie.com')
    ) {
      let videoId = '';
      if (host.includes('youtu.be')) {
        videoId = parsed.pathname.replace(/^\//, '').split('/')[0] || '';
      } else if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.split('/')[2] || '';
      } else if (parsed.pathname.startsWith('/shorts/')) {
        videoId = parsed.pathname.split('/')[2] || '';
      } else {
        videoId = parsed.searchParams.get('v') || '';
      }
      videoId = videoId.replace(/[^a-zA-Z0-9_-]/g, '');
      if (videoId) {
        const startQuery = startSec > 0 ? `?start=${startSec}` : '';
        return {
          provider: 'youtube',
          providerLabel: 'YouTube',
          embedUrl: `https://www.youtube.com/embed/${videoId}${startQuery}`,
          originalUrl: url,
          thumbnailUrl: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
          isPlayableInline: true,
        };
      }
    }

    // Vimeo (vimeo.com/123456789 or player.vimeo.com/video/123456789)
    if (host.includes('vimeo.com')) {
      const m = parsed.pathname.match(/\/(?:video\/)?(\d+)/);
      if (m && m[1]) {
        const hashTime = startSec > 0 ? `#t=${startSec}s` : '';
        return {
          provider: 'vimeo',
          providerLabel: 'Vimeo',
          embedUrl: `https://player.vimeo.com/video/${m[1]}${hashTime}`,
          originalUrl: url,
          isPlayableInline: true,
        };
      }
    }

    // Google Drive video link (/file/d/FILE_ID/view or /preview)
    if (host.includes('drive.google.com')) {
      const m = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      const id = m?.[1] || parsed.searchParams.get('id') || '';
      if (id) {
        return {
          provider: 'google-drive',
          providerLabel: 'Google Drive Video',
          embedUrl: `https://drive.google.com/file/d/${id}/preview`,
          originalUrl: url,
          isPlayableInline: true,
        };
      }
    }
  } catch {
    // Non-URL or malformed input; fallback below
  }

  return {
    provider: 'url',
    providerLabel: 'ลิงก์วิดีโอภายนอก',
    originalUrl: url,
    isPlayableInline: false,
  };
}

export interface Stage6MediaAttributionEntry {
  index: number;
  id: string;
  slideLabel: string;
  slideNumber?: number;
  slideTitle: string;
  assetCategory: string;
  mediaKind: 'image' | 'video' | 'background' | 'document' | 'other';
  titleOrCaption: string;
  sourceTypeLabel: string;
  creditOrAuthor: string;
  license: string;
  sourceReference: string;
  driveWebViewLink?: string;
  previewUrl?: string;
  fileName?: string;
  notes?: string;
}

function getSourceTypeLabel(
  sourceType?: SlideMediaSourceType | SlideVideoSourceType,
  url?: string,
  credit?: string
): string {
  if (sourceType === 'ai-generated') return 'สร้างด้วย AI (Gemini Vector Studio)';
  if (sourceType === 'cc0') return 'คลังภาพลิขสิทธิ์ฟรี (CC0)';
  if (sourceType === 'upload') return 'ไฟล์อัปโหลดจากเครื่องผู้สอน';
  if (sourceType === 'youtube') return 'วิดีโอ YouTube';
  if (sourceType === 'vimeo') return 'วิดีโอ Vimeo';
  if (sourceType === 'google-drive') return 'วิดีโอ Google Drive';
  if (sourceType === 'url') return 'ลิงก์สื่อออนไลน์ (URL)';

  const lowerCredit = (credit || '').toLowerCase();
  const lowerUrl = (url || '').toLowerCase();
  if (lowerCredit.includes('ai generated') || lowerUrl.startsWith('data:image/svg+xml')) {
    return 'สร้างด้วย AI (Gemini Vector Studio)';
  }
  if (
    lowerCredit.includes('cc0') ||
    lowerCredit.includes('pexels') ||
    lowerCredit.includes('pixabay') ||
    lowerUrl.includes('pexels') ||
    lowerUrl.includes('pixabay')
  ) {
    return 'คลังภาพ Pixabay / Pexels (Free License)';
  }
  if (lowerUrl.startsWith('data:') || lowerUrl.startsWith('blob:')) {
    return 'ไฟล์อัปโหลดจากเครื่องผู้สอน';
  }
  if (lowerUrl.includes('youtube.com') || lowerUrl.includes('youtu.be')) {
    return 'วิดีโอ YouTube';
  }
  if (lowerUrl.includes('vimeo.com')) {
    return 'วิดีโอ Vimeo';
  }
  if (lowerUrl.includes('drive.google.com')) {
    return 'Google Drive';
  }
  return 'ลิงก์สื่อออนไลน์ (URL)';
}

function inferLicenseLabel(
  explicitLicense: string | undefined,
  sourceTypeLabel: string,
  credit?: string
): string {
  if (explicitLicense && explicitLicense.trim()) return explicitLicense.trim();
  if (sourceTypeLabel.includes('AI')) return 'AI Generated — เพื่อการศึกษา (Educational Use)';
  if (sourceTypeLabel.includes('CC0')) return 'CC0 / Public Domain (ใช้งานเพื่อการศึกษาได้ฟรี)';
  if (sourceTypeLabel.includes('อัปโหลด')) return 'สิทธิ์ของผู้สอน / สื่อประกอบการสอนภายในรายวิชา';
  if (sourceTypeLabel.includes('YouTube') || sourceTypeLabel.includes('Vimeo')) {
    return 'Standard Video Embed License (อ้างอิงแหล่งต้นทางเพื่อการศึกษา)';
  }
  if (credit && /cc\s*by|cc0|public domain/i.test(credit)) return credit;
  return 'อ้างอิงเพื่อการศึกษา (Fair Use / Educational Reference)';
}

function formatSourceReference(
  url?: string,
  sourceUrl?: string,
  prompt?: string,
  fileName?: string
): string {
  const cleanSourceUrl = (sourceUrl || '').trim();
  if (cleanSourceUrl && /^https?:\/\//i.test(cleanSourceUrl)) return cleanSourceUrl;
  const cleanUrl = (url || '').trim();
  if (cleanUrl && /^https?:\/\//i.test(cleanUrl)) return cleanUrl;
  if (cleanUrl.startsWith('data:image/svg+xml') && prompt?.trim()) {
    return `AI Prompt: ${prompt.trim()}`;
  }
  if (fileName?.trim()) return `ไฟล์ท้องถิ่น: ${fileName.trim()}`;
  if (cleanUrl.startsWith('data:') || cleanUrl.startsWith('blob:')) {
    return 'ไฟล์แนบจากเครื่องผู้สอน (Data/Local File)';
  }
  if (prompt?.trim()) return `AI Prompt: ${prompt.trim()}`;
  return '-';
}

/**
 * Scans the entire Stage 6 slide deck (deck background, per-slide backgrounds,
 * primary illustrations, AI-generated images, gallery items, videos, and extra assets)
 * to produce a complete Media Attribution & Source Inventory table.
 */
export function collectStage6MediaAttribution(
  data: Stage6SlidesData | null | undefined,
  driveLinkOverrides?: Record<string, string>
): Stage6MediaAttributionEntry[] {
  if (!data) return [];
  const entries: Stage6MediaAttributionEntry[] = [];
  let seq = 1;

  const lookupDriveLink = (key: string, existing?: string): string | undefined =>
    driveLinkOverrides?.[key] || existing || undefined;

  // 1. Deck-level background image
  const deckBgUrl = data.designConfig?.backgroundImageUrl?.trim();
  if (deckBgUrl) {
    const srcLabel = getSourceTypeLabel(
      data.designConfig?.backgroundImageSourceType,
      deckBgUrl,
      data.designConfig?.backgroundImageCredit
    );
    entries.push({
      index: seq++,
      id: 'deck-bg',
      slideLabel: 'ทุกสไลด์ (พื้นหลังหลัก)',
      slideTitle: data.topicTitle || 'ชุดสไลด์ประจำสัปดาห์',
      assetCategory: 'ภาพพื้นหลังชุดสไลด์ (Deck Background)',
      mediaKind: 'background',
      titleOrCaption: data.designConfig?.backgroundImageFileName || 'ภาพพื้นหลังหลักทุกหน้า',
      sourceTypeLabel: srcLabel,
      creditOrAuthor: data.designConfig?.backgroundImageCredit || 'ผู้สอน / คลังภาพ',
      license: inferLicenseLabel(
        data.designConfig?.backgroundImageLicense,
        srcLabel,
        data.designConfig?.backgroundImageCredit
      ),
      sourceReference: formatSourceReference(
        deckBgUrl,
        data.designConfig?.backgroundImageSourceUrl,
        undefined,
        data.designConfig?.backgroundImageFileName
      ),
      driveWebViewLink: lookupDriveLink('deck-bg'),
      previewUrl: deckBgUrl,
      fileName: data.designConfig?.backgroundImageFileName,
    });
  }

  // 2. Per-slide media (background, primary image, gallery images, video)
  for (const s of data.slides || []) {
    const slideLabel = `สไลด์ที่ ${s.slideNumber}`;

    // 2a. Slide-specific background image
    if (s.backgroundImageUrl?.trim()) {
      const url = s.backgroundImageUrl.trim();
      const key = `${s.id}::bg`;
      const srcLabel = getSourceTypeLabel(
        s.backgroundImageSourceType,
        url,
        s.backgroundImageCredit
      );
      entries.push({
        index: seq++,
        id: key,
        slideLabel,
        slideNumber: s.slideNumber,
        slideTitle: s.title,
        assetCategory: 'ภาพพื้นหลังเฉพาะหน้า',
        mediaKind: 'background',
        titleOrCaption: s.backgroundImageFileName || `พื้นหลังสไลด์ที่ ${s.slideNumber}`,
        sourceTypeLabel: srcLabel,
        creditOrAuthor: s.backgroundImageCredit || 'ผู้สอน / คลังภาพ',
        license: inferLicenseLabel(s.backgroundImageLicense, srcLabel, s.backgroundImageCredit),
        sourceReference: formatSourceReference(
          url,
          s.backgroundImageSourceUrl,
          s.aiImagePrompt,
          s.backgroundImageFileName
        ),
        driveWebViewLink: lookupDriveLink(key),
        previewUrl: url,
        fileName: s.backgroundImageFileName,
      });
    }

    // 2b. Primary slide illustration (AI / CC0 / Uploaded / URL)
    if (s.imageUrl?.trim()) {
      const url = s.imageUrl.trim();
      const key = `${s.id}::img`;
      const srcLabel = getSourceTypeLabel(s.imageSourceType, url, s.imageCredit);
      entries.push({
        index: seq++,
        id: key,
        slideLabel,
        slideNumber: s.slideNumber,
        slideTitle: s.title,
        assetCategory: 'ภาพประกอบเนื้อหา',
        mediaKind: 'image',
        titleOrCaption: s.imageCaption || s.imageFileName || `ภาพประกอบ: ${s.title}`,
        sourceTypeLabel: srcLabel,
        creditOrAuthor: s.imageCredit || 'ผู้สอน / คลังภาพ',
        license: inferLicenseLabel(s.imageLicense, srcLabel, s.imageCredit),
        sourceReference: formatSourceReference(
          url,
          s.imageSourceUrl,
          s.aiImagePrompt,
          s.imageFileName
        ),
        driveWebViewLink: lookupDriveLink(key, s.imageDriveLink),
        previewUrl: url,
        fileName: s.imageFileName,
      });
    }

    // 2c. Gallery images (skip slot 0 if identical to primary imageUrl)
    if (Array.isArray(s.galleryItems)) {
      s.galleryItems.slice(0, 3).forEach((item, gIdx) => {
        const gUrl = item?.url?.trim();
        if (!gUrl) return;
        if (gIdx === 0 && s.imageUrl?.trim() === gUrl) return;
        const key = `${s.id}::gallery-${gIdx}`;
        const srcLabel = getSourceTypeLabel(item.sourceType, gUrl, item.credit);
        entries.push({
          index: seq++,
          id: key,
          slideLabel,
          slideNumber: s.slideNumber,
          slideTitle: s.title,
          assetCategory: `ภาพแกลเลอรี (ช่องที่ ${gIdx + 1})`,
          mediaKind: 'image',
          titleOrCaption: item.caption || item.fileName || `ภาพแกลเลอรีที่ ${gIdx + 1}`,
          sourceTypeLabel: srcLabel,
          creditOrAuthor: item.credit || 'ผู้สอน / คลังภาพ',
          license: inferLicenseLabel(item.license, srcLabel, item.credit),
          sourceReference: formatSourceReference(gUrl, item.sourceUrl, undefined, item.fileName),
          driveWebViewLink: lookupDriveLink(key),
          previewUrl: gUrl,
          fileName: item.fileName,
        });
      });
    }

    // 2c-bis. Per-card contextual images (used inside sparse-text card layouts)
    if (Array.isArray(s.cardImages)) {
      s.cardImages.slice(0, 4).forEach((item, cIdx) => {
        const cUrl = item?.url?.trim();
        if (!cUrl) return;
        const key = `${s.id}::card-${cIdx}`;
        const srcLabel = getSourceTypeLabel(item.sourceType, cUrl, item.credit);
        entries.push({
          index: seq++,
          id: key,
          slideLabel,
          slideNumber: s.slideNumber,
          slideTitle: s.title,
          assetCategory: `ภาพประกอบในการ์ด (การ์ดที่ ${cIdx + 1})`,
          mediaKind: 'image',
          titleOrCaption: item.caption || item.fileName || `ภาพประกอบการ์ดที่ ${cIdx + 1}`,
          sourceTypeLabel: srcLabel,
          creditOrAuthor: item.credit || 'ผู้สอน / คลังภาพ',
          license: inferLicenseLabel(item.license, srcLabel, item.credit),
          sourceReference: formatSourceReference(cUrl, item.sourceUrl, undefined, item.fileName),
          driveWebViewLink: lookupDriveLink(key),
          previewUrl: cUrl,
          fileName: item.fileName,
        });
      });
    }

    // 2d. Video attachment on slide
    if (s.videoUrl?.trim()) {
      const vUrl = s.videoUrl.trim();
      const key = `${s.id}::video`;
      const parsedVideo = parseSlideVideoUrl(vUrl, s.videoStartTime);
      const srcLabel = getSourceTypeLabel(
        s.videoSourceType || parsedVideo?.provider,
        vUrl,
        s.videoCredit
      );
      entries.push({
        index: seq++,
        id: key,
        slideLabel,
        slideNumber: s.slideNumber,
        slideTitle: s.title,
        assetCategory: 'วิดีโอประกอบเนื้อหา',
        mediaKind: 'video',
        titleOrCaption:
          s.videoTitle || s.videoFileName || `วิดีโอประกอบ: ${s.title}`,
        sourceTypeLabel: srcLabel,
        creditOrAuthor:
          s.videoCredit || parsedVideo?.providerLabel || 'เจ้าของช่อง / ผู้จัดทำวิดีโอ',
        license: inferLicenseLabel(s.videoLicense, srcLabel, s.videoCredit),
        sourceReference: s.videoDriveLink || formatSourceReference(vUrl, undefined, undefined, s.videoFileName),
        driveWebViewLink: lookupDriveLink(key, s.videoDriveLink),
        fileName: s.videoFileName,
        notes: s.videoStartTime ? `เริ่มเล่นที่ ${s.videoStartTime}` : undefined,
      });
    }
  }

  // 3. Extra manually added media assets / supplementary files
  for (const extra of data.extraMediaAssets || []) {
    const key = `extra::${extra.id}`;
    const srcLabel = getSourceTypeLabel(extra.sourceType, extra.sourceUrl, extra.credit);
    entries.push({
      index: seq++,
      id: key,
      slideLabel: extra.slideNumber ? `สไลด์ที่ ${extra.slideNumber}` : 'สื่อประกอบรวมทั้งสัปดาห์',
      slideNumber: extra.slideNumber,
      slideTitle: extra.title,
      assetCategory:
        extra.assetType === 'video'
          ? 'วิดีโอเสริมเพิ่มเติม'
          : extra.assetType === 'image'
            ? 'ภาพประกอบเพิ่มเติม'
            : extra.assetType === 'audio'
              ? 'ไฟล์เสียงประกอบ'
              : 'เอกสาร / สื่อประกอบเพิ่มเติม',
      mediaKind:
        extra.assetType === 'video'
          ? 'video'
          : extra.assetType === 'image'
            ? 'image'
            : extra.assetType === 'document'
              ? 'document'
              : 'other',
      titleOrCaption: extra.title || extra.fileName || 'สื่อประกอบเพิ่มเติม',
      sourceTypeLabel: srcLabel,
      creditOrAuthor: extra.credit || 'ผู้สอน / แหล่งอ้างอิงเพิ่มเติม',
      license: inferLicenseLabel(extra.license, srcLabel, extra.credit),
      sourceReference: extra.driveWebViewLink || extra.sourceUrl || extra.fileName || '-',
      driveWebViewLink: lookupDriveLink(key, extra.driveWebViewLink),
      fileName: extra.fileName,
      notes: extra.notes,
    });
  }

  return entries;
}

function escapeHtml(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function csvCell(text: string): string {
  const safe = (text || '').replace(/\r?\n/g, ' ').replace(/"/g, '""');
  return `"${safe}"`;
}

/**
 * Generates a formatted HTML document (compatible with both Google Docs upload
 * and Word .doc download) listing every image, video, AI artwork, and media file
 * used in the Stage 6 slide deck along with credits, licenses, URLs, and Drive links.
 */
export function buildStage6MediaAttributionHtml(params: {
  data: Stage6SlidesData;
  courseLabel: string;
  entries: Stage6MediaAttributionEntry[];
  driveFolderUrl?: string;
}): string {
  const { data, courseLabel, entries, driveFolderUrl } = params;
  const nowStr = new Date().toLocaleString('th-TH', {
    dateStyle: 'long',
    timeStyle: 'short',
  });

  const imageCount = entries.filter((e) => e.mediaKind === 'image' || e.mediaKind === 'background').length;
  const videoCount = entries.filter((e) => e.mediaKind === 'video').length;
  const aiCount = entries.filter((e) => e.sourceTypeLabel.includes('AI')).length;
  const otherCount = entries.filter((e) => e.mediaKind === 'document' || e.mediaKind === 'other').length;

  const rowsHtml =
    entries.length > 0
      ? entries
          .map((item) => {
            const refIsUrl = /^https?:\/\//i.test(item.sourceReference);
            const refCell = refIsUrl
              ? `<a href="${escapeHtml(item.sourceReference)}" target="_blank">${escapeHtml(item.sourceReference)}</a>`
              : escapeHtml(item.sourceReference);
            const driveCell = item.driveWebViewLink
              ? `<a href="${escapeHtml(item.driveWebViewLink)}" target="_blank">เปิดไฟล์บน Google Drive</a>`
              : '-';

            return `<tr>
              <td style="text-align:center;font-weight:bold;">${item.index}</td>
              <td><strong>${escapeHtml(item.slideLabel)}</strong><br/><span style="color:#475569;font-size:11px;">${escapeHtml(item.slideTitle)}</span></td>
              <td>${escapeHtml(item.assetCategory)}</td>
              <td><strong>${escapeHtml(item.titleOrCaption)}</strong>${item.notes ? `<br/><span style="color:#64748B;font-size:11px;">${escapeHtml(item.notes)}</span>` : ''}</td>
              <td>${escapeHtml(item.sourceTypeLabel)}</td>
              <td>${escapeHtml(item.creditOrAuthor)}</td>
              <td>${escapeHtml(item.license)}</td>
              <td style="word-break:break-all;font-size:11px;">${refCell}</td>
              <td style="font-size:11px;">${driveCell}</td>
            </tr>`;
          })
          .join('\n')
      : `<tr><td colspan="9" style="text-align:center;padding:18px;color:#64748B;">ยังไม่มีการแทรกรูปภาพ วิดีโอ หรือไฟล์สื่อเพิ่มเติมในชุดสไลด์นี้</td></tr>`;

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <title>เอกสารแหล่งที่มาของสื่อประกอบสไลด์ — ${escapeHtml(data.weekLabel)} ${escapeHtml(data.topicTitle)}</title>
  <style>
    body { font-family: 'Sarabun', 'Kanit', Arial, sans-serif; color: #0F172A; line-height: 1.55; margin: 28px; }
    h1 { color: #0F172A; font-size: 20px; margin: 0 0 6px; }
    h2 { color: #1E3A8A; font-size: 15px; margin: 18px 0 8px; }
    .meta { background: #F8FAFC; border: 1px solid #CBD5E1; border-radius: 8px; padding: 12px 16px; margin-bottom: 16px; font-size: 13px; }
    .meta p { margin: 3px 0; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
    th, td { border: 1px solid #CBD5E1; padding: 8px 9px; vertical-align: top; text-align: left; }
    th { background: #1E3A8A; color: #FFFFFF; font-weight: bold; }
    tr:nth-child(even) td { background: #F8FAFC; }
    .footer-note { margin-top: 18px; font-size: 11px; color: #475569; border-top: 1px solid #E2E8F0; padding-top: 10px; }
  </style>
</head>
<body>
  <h1>เอกสารแสดงแหล่งที่มาของภาพ วิดีโอ และสื่อประกอบการสอน (Media Attribution &amp; Asset Log)</h1>
  <div class="meta">
    <p><strong>รายวิชา:</strong> ${escapeHtml(courseLabel || '-')}</p>
    <p><strong>สัปดาห์ / หัวข้อการสอน:</strong> ${escapeHtml(data.weekLabel)} — ${escapeHtml(data.topicTitle)}</p>
    <p><strong>จำนวนสไลด์ทั้งหมด:</strong> ${data.slides.length} หน้า | <strong>สรุปสื่อที่นำมาประกอบ:</strong> ทั้งหมด ${entries.length} รายการ (ภาพ/พื้นหลัง ${imageCount} · วิดีโอ ${videoCount} · สร้างด้วย AI ${aiCount} · สื่อ/เอกสารเสริม ${otherCount})</p>
    ${driveFolderUrl ? `<p><strong>โฟลเดอร์จัดเก็บสื่อบน Google Drive:</strong> <a href="${escapeHtml(driveFolderUrl)}">${escapeHtml(driveFolderUrl)}</a></p>` : ''}
    <p><strong>วันที่จัดทำเอกสาร:</strong> ${escapeHtml(nowStr)}</p>
  </div>

  <h2>ตารางรายการแหล่งที่มาและสิทธิ์การใช้งานสื่อประกอบสไลด์ 16:9</h2>
  <table>
    <thead>
      <tr>
        <th style="width:4%;text-align:center;">ที่</th>
        <th style="width:14%;">สไลด์ / หัวข้อ</th>
        <th style="width:11%;">ประเภทสื่อ</th>
        <th style="width:14%;">ชื่อสื่อ / คำบรรยาย</th>
        <th style="width:11%;">แหล่งที่ได้มา</th>
        <th style="width:11%;">เครดิต / เจ้าของผลงาน</th>
        <th style="width:12%;">ลิขสิทธิ์ / เงื่อนไขการใช้</th>
        <th style="width:15%;">ลิงก์แหล่งที่มา / AI Prompt</th>
        <th style="width:8%;">ไฟล์บน Drive</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="footer-note">
    หมายเหตุ: เอกสารนี้จัดทำอัตโนมัติจากขั้นตอนที่ 6 (สร้างสไลด์ประกอบการสอน 16:9) เพื่อใช้ตรวจสอบความถูกต้องทางลิขสิทธิ์และการอ้างอิงแหล่งที่มาของสื่อการสอนตามมาตรฐานการศึกษา
  </div>
</body>
</html>`;
}

/**
 * Generates a Markdown attribution document (.md) for Stage 6 media sources.
 */
export function buildStage6MediaAttributionMarkdown(params: {
  data: Stage6SlidesData;
  courseLabel: string;
  entries: Stage6MediaAttributionEntry[];
  driveFolderUrl?: string;
}): string {
  const { data, courseLabel, entries, driveFolderUrl } = params;
  const lines: string[] = [
    `# เอกสารแหล่งที่มาของภาพ วิดีโอ และสื่อประกอบการสอน`,
    ``,
    `- **รายวิชา:** ${courseLabel || '-'}`,
    `- **สัปดาห์ / หัวข้อ:** ${data.weekLabel} — ${data.topicTitle}`,
    `- **จำนวนสไลด์:** ${data.slides.length} หน้า`,
    `- **จำนวนสื่อประกอบทั้งหมด:** ${entries.length} รายการ`,
    ...(driveFolderUrl ? [`- **โฟลเดอร์จัดเก็บไฟล์บน Google Drive:** ${driveFolderUrl}`] : []),
    `- **จัดทำเมื่อ:** ${new Date().toLocaleString('th-TH')}`,
    ``,
    `| ที่ | สไลด์ | ประเภทสื่อ | ชื่อสื่อ / คำบรรยาย | แหล่งที่ได้มา | เครดิต | สิทธิ์การใช้งาน | แหล่งที่มา / Prompt | ลิงก์ Drive |`,
    `|---:|---|---|---|---|---|---|---|---|`,
  ];

  if (entries.length === 0) {
    lines.push(`| - | - | - | ยังไม่มีสื่อประกอบในชุดสไลด์นี้ | - | - | - | - | - |`);
  } else {
    for (const e of entries) {
      const cleanPipe = (v: string) => (v || '-').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
      lines.push(
        `| ${e.index} | ${cleanPipe(`${e.slideLabel}: ${e.slideTitle}`)} | ${cleanPipe(e.assetCategory)} | ${cleanPipe(e.titleOrCaption)} | ${cleanPipe(e.sourceTypeLabel)} | ${cleanPipe(e.creditOrAuthor)} | ${cleanPipe(e.license)} | ${cleanPipe(e.sourceReference)} | ${cleanPipe(e.driveWebViewLink || '-')} |`
      );
    }
  }

  return lines.join('\n');
}

/**
 * Generates a UTF-8 BOM CSV file (.csv) compatible with Excel and Google Sheets.
 */
export function buildStage6MediaAttributionCsv(
  entries: Stage6MediaAttributionEntry[]
): string {
  const header = [
    'ลำดับ',
    'สไลด์',
    'หัวข้อสไลด์',
    'ประเภทสื่อ',
    'ชื่อสื่อ / คำบรรยาย',
    'แหล่งที่ได้มา',
    'เครดิต / เจ้าของผลงาน',
    'สิทธิ์การใช้งาน / License',
    'URL แหล่งที่มา / AI Prompt',
    'ลิงก์ไฟล์บน Google Drive',
    'หมายเหตุ',
  ];
  const rows = entries.map((e) =>
    [
      String(e.index),
      e.slideLabel,
      e.slideTitle,
      e.assetCategory,
      e.titleOrCaption,
      e.sourceTypeLabel,
      e.creditOrAuthor,
      e.license,
      e.sourceReference,
      e.driveWebViewLink || '',
      e.notes || '',
    ]
      .map(csvCell)
      .join(',')
  );
  return '\uFEFF' + [header.map(csvCell).join(','), ...rows].join('\n');
}

/**
 * Converts a `data:image/svg+xml...` Data URL into a crisp 16:9 PNG Data URL
 * using an offscreen HTML5 Canvas so PowerPoint (.pptx) and Drive image uploads
 * render AI-generated vector illustrations cleanly across all presentation apps.
 */
export async function rasterizeSvgDataUrlToPng(
  svgDataUrl: string,
  width = 1280,
  height = 720
): Promise<string> {
  if (!svgDataUrl.startsWith('data:image/svg+xml')) {
    return svgDataUrl;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return svgDataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(svgDataUrl);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(svgDataUrl);
      }
    };
    img.onerror = () => resolve(svgDataUrl);
    img.src = svgDataUrl;
  });
}

/**
 * Converts a Data URL (e.g. uploaded image or AI-generated image) into a Blob for Google Drive upload.
 */
export function dataUrlToBlob(dataUrl: string): { blob: Blob; mimeType: string; ext: string } {
  const match = dataUrl.match(/^data:([^;,]+)(;base64)?,(.*)$/s);
  if (!match) {
    throw new Error('รูปแบบข้อมูลภาพไม่ถูกต้อง');
  }
  const mimeType = match[1] || 'application/octet-stream';
  const isBase64 = Boolean(match[2]);
  const rawPayload = match[3] || '';
  let bytes: Uint8Array;
  if (isBase64) {
    const binary = atob(rawPayload);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
  } else {
    bytes = new TextEncoder().encode(decodeURIComponent(rawPayload));
  }
  const ext = mimeType.includes('png')
    ? 'png'
    : mimeType.includes('jpeg') || mimeType.includes('jpg')
      ? 'jpg'
      : mimeType.includes('webp')
        ? 'webp'
        : mimeType.includes('svg')
          ? 'svg'
          : mimeType.includes('mp4')
            ? 'mp4'
            : 'bin';
  return {
    blob: new Blob([bytes.buffer as ArrayBuffer], { type: mimeType }),
    mimeType,
    ext,
  };
}

/**
 * Collects all downloadable/uploadable binary media items present in the Stage 6 deck
 * (data URLs from uploaded/AI images, plus local video/extra files passed in via Maps).
 */
export interface Stage6DriveMediaUploadItem {
  attributionKey: string;
  fileName: string;
  mimeType: string;
  getBlob: () => Promise<Blob>;
  label: string;
}

async function resolveAnyImageToBlob(url: string): Promise<Blob> {
  if (url.startsWith('data:image/svg+xml')) {
    const pngDataUrl = await rasterizeSvgDataUrlToPng(url);
    return dataUrlToBlob(pngDataUrl).blob;
  }
  if (url.startsWith('data:image/')) {
    return dataUrlToBlob(url).blob;
  }
  if (url.startsWith('http://') || url.startsWith('https://')) {
    const res = await fetch(`/api/studio/stage6-image-proxy?url=${encodeURIComponent(url)}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`ไม่สามารถดึงไฟล์ภาพต้นฉบับได้ (HTTP ${res.status})`);
    }
    const json = (await res.json()) as { dataUrl?: string };
    if (!json.dataUrl || !json.dataUrl.startsWith('data:image/')) {
      throw new Error('ข้อมูลภาพที่ได้รับไม่สมบูรณ์');
    }
    return dataUrlToBlob(json.dataUrl).blob;
  }
  throw new Error('รองรับเฉพาะไฟล์ภาพแบบ Data URL หรือ HTTPS');
}

function inferImageExtAndMime(url: string, fallbackName?: string): { ext: string; mime: string } {
  const lower = `${url} ${fallbackName || ''}`.toLowerCase();
  if (lower.includes('image/jpeg') || /\.(?:jpe?g)(?:\?|$)/.test(lower)) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (lower.includes('image/webp') || /\.webp(?:\?|$)/.test(lower)) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return { ext: 'png', mime: 'image/png' };
}

export function buildStage6UploadableMediaItems(params: {
  data: Stage6SlidesData;
  localVideoFiles: Map<string, File>;
  extraLocalFiles: Map<string, File>;
  includeRemoteStockImages?: boolean;
}): Stage6DriveMediaUploadItem[] {
  const { data, localVideoFiles, extraLocalFiles, includeRemoteStockImages = true } = params;
  const items: Stage6DriveMediaUploadItem[] = [];
  const safeWeek = `Week${String(data.weekNumber).padStart(2, '0')}`;

  const isCollectableImageUrl = (url?: string): url is string => {
    const u = (url || '').trim();
    if (!u) return false;
    if (u.startsWith('data:image/')) return true;
    return includeRemoteStockImages && (u.startsWith('https://') || u.startsWith('http://'));
  };

  // Deck background image (data URL or remote stock)
  const deckBg = data.designConfig?.backgroundImageUrl?.trim();
  if (isCollectableImageUrl(deckBg)) {
    const rawName = data.designConfig?.backgroundImageFileName;
    const { ext, mime } = inferImageExtAndMime(deckBg, rawName);
    items.push({
      attributionKey: 'deck-bg',
      fileName: rawName || `${safeWeek}_Deck_Background.${ext}`,
      mimeType: mime,
      label: 'ภาพพื้นหลังหลักชุดสไลด์',
      getBlob: async () => resolveAnyImageToBlob(deckBg),
    });
  }

  for (const s of data.slides || []) {
    if (s.slideRole === 'image-sources') continue;
    const prefix = `${safeWeek}_Slide${String(s.slideNumber).padStart(2, '0')}`;

    // Slide-specific background
    const sBg = s.backgroundImageUrl?.trim();
    if (isCollectableImageUrl(sBg)) {
      const { ext, mime } = inferImageExtAndMime(sBg, s.backgroundImageFileName);
      items.push({
        attributionKey: `${s.id}::bg`,
        fileName: s.backgroundImageFileName || `${prefix}_Background.${ext}`,
        mimeType: mime,
        label: `พื้นหลังสไลด์ที่ ${s.slideNumber}`,
        getBlob: async () => resolveAnyImageToBlob(sBg),
      });
    }

    // Slide primary illustration (Pixabay/Pexels stock, uploaded, or AI-generated)
    const sImg = s.imageUrl?.trim();
    if (isCollectableImageUrl(sImg)) {
      const isAi = s.imageSourceType === 'ai-generated' || sImg.startsWith('data:image/svg+xml');
      const isStock = sImg.startsWith('http://') || sImg.startsWith('https://');
      const { ext, mime } = inferImageExtAndMime(sImg, s.imageFileName);
      const sourceTag = isAi ? 'AI_Illustration' : isStock ? 'Stock_Photo' : 'Uploaded_Image';
      items.push({
        attributionKey: `${s.id}::img`,
        fileName: s.imageFileName || `${prefix}_${sourceTag}.${ext}`,
        mimeType: mime,
        label: `ภาพประกอบสไลด์ที่ ${s.slideNumber}`,
        getBlob: async () => resolveAnyImageToBlob(sImg),
      });
    }

    // Gallery images (Pixabay/Pexels stock, uploaded, or AI)
    if (Array.isArray(s.galleryItems)) {
      s.galleryItems.slice(0, 3).forEach((g, gIdx) => {
        const gUrl = g?.url?.trim();
        if (!isCollectableImageUrl(gUrl)) return;
        if (gIdx === 0 && gUrl === sImg) return;
        const { ext, mime } = inferImageExtAndMime(gUrl, g.fileName);
        items.push({
          attributionKey: `${s.id}::gallery-${gIdx}`,
          fileName: g.fileName || `${prefix}_Gallery${gIdx + 1}.${ext}`,
          mimeType: mime,
          label: `ภาพแกลเลอรี ${gIdx + 1} สไลด์ที่ ${s.slideNumber}`,
          getBlob: async () => resolveAnyImageToBlob(gUrl),
        });
      });
    }

    // Local uploaded video file for this slide
    const localVideo = localVideoFiles.get(s.id);
    if (localVideo) {
      items.push({
        attributionKey: `${s.id}::video`,
        fileName: `${prefix}_Video_${localVideo.name}`,
        mimeType: localVideo.type || 'video/mp4',
        label: `วิดีโอประกอบสไลด์ที่ ${s.slideNumber}`,
        getBlob: async () => localVideo,
      });
    }
  }

  // Extra manually attached local files
  for (const extra of data.extraMediaAssets || []) {
    const file = extraLocalFiles.get(extra.id);
    if (file) {
      items.push({
        attributionKey: `extra::${extra.id}`,
        fileName: `${safeWeek}_Media_${file.name}`,
        mimeType: file.type || extra.mimeType || 'application/octet-stream',
        label: `สื่อแนบเพิ่มเติม: ${extra.title || file.name}`,
        getBlob: async () => file,
      });
    }
  }

  return items;
}
