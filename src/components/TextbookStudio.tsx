import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  LogOut,
  Pencil,
  Play,
  Plus,
  Printer,
  RefreshCw,
  Save,
  ShieldCheck,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CourseObeAnalysisData,
  Step4SavedProjectFile,
  SubtopicTextbookRecord,
  SyllabusExtractedData,
  TextbookBlueprintData,
  TextbookGeneratedData,
  TextbookIllustration,
  TextbookInputConfig,
  TextbookSection,
  TqfExtractedData,
  UploadedGoogleDocEntry,
  WeekTextbookRecord,
  WeeklyObeAnalysisRow,
} from '../types/document';
import JSZip from 'jszip';
import { downloadTextFile } from '../utils/exportHelpers';
import {
  DEFAULT_DRIVE_FOLDER_ID,
  DEFAULT_DRIVE_FOLDER_URL,
  GoogleDriveUploadError,
  buildDriveFolderUrl,
  clearCachedGoogleAccessToken,
  deleteGoogleDriveFile,
  ensureCourseStageDriveFolder,
  exportGoogleDocAsBlob,
  extractDriveFolderId,
  formatDriveWeekFolderName,
  getCachedGoogleAccessToken,
  getGoogleWorkspaceAuthSnapshot,
  getStageDriveSubfolderName,
  normalizeDriveFolderInput,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  subscribeGoogleWorkspaceAuth,
  uploadDocxAsGoogleDoc,
  type GoogleAccountProfile,
} from '../utils/googleDriveDocs';
import { rasterizeIllustrationToPng } from '../utils/stage5IllustrationPng';
import {
  buildStage5DocxBlob,
  type Stage5DocxBuildInput,
  type Stage5DocxSectionInput,
} from '../utils/stage5DocxBuilder';
import { exportStage5HtmlToPdf } from '../utils/stage5PdfExport';
import { fetchApiJson, pollApiJob } from '../utils/apiClient';
import { parseUploadedProjectJson, type ParsedUploadedProject } from '../utils/projectFile';
import { normalizeThaiAcademicMarkdown } from '../utils/thaiTypography';
import { sanitizeStage5ExportText } from '../utils/exportUtils';
import {
  analyzeCrossWeekObeRecurrence,
  auditStage5BeforeExport,
  buildStage5AutoTocEntries,
  buildStage5LoSloRelationshipTableMarkdown,
  extractStage5TeachingPlanMarkdown,
  formatStage5FigureLabel,
  sanitizeStage5LearnerMarkdown,
  stripCloTagsFromHeading,
  verifyStage5ExportedBlob,
  type Stage5PostExportVerificationResult,
} from '../utils/stage5DocumentAudit';
import { AcademicMarkdown, type FigureRegenerateRequest } from './AcademicMarkdown';
import { InstructorReviewPanel } from './InstructorReviewPanel';
import { computeDocumentContentHash } from '../utils/instructorReviewCore';

import type {
  Stage3MappingData,
  Stage4CourseOutlineData,
  Stage6SlidesData,
} from '../types/studio';

interface TextbookStudioProps {
  tqf: TqfExtractedData;
  syllabus: SyllabusExtractedData;
  tqfFileName: string;
  syllabusFileName: string;
  generatedTextbook: TextbookGeneratedData | null;
  onGenerateSuccess: (data: TextbookGeneratedData) => void;
  onRestoreFullProject?: (parsed: ParsedUploadedProject, fileName: string) => void;
  parseApiJson: <T>(response: Response, fallbackError: string) => Promise<T>;
  externalSelectedWeekIndex?: number;
  onSelectedWeekIndexChange?: (weekIdx: number) => void;
  stage3Mapping?: Stage3MappingData | null;
  stage4Outline?: Stage4CourseOutlineData | null;
  sharedDriveRootFolderInput?: string;
  sharedDriveRootFolderId?: string;
  sharedCourseFolderName?: string;
  onDriveDocUploaded?: (record: {
    fileId: string;
    name: string;
    webViewLink: string;
    folderPath: string;
    savedAt: string;
    mode: 'all' | 'active';
    weekNumber?: number;
  }) => void;
  stage5DriveRecords?: Array<{
    fileId: string;
    name: string;
    webViewLink: string;
    savedAt: string;
    weekNumber?: number;
  }>;
  onDriveDocDeleted?: (fileId: string) => void;
  onApproveAllGeneratedWeeks?: () => void;
  approvedWeeksCount?: number;
  stage6Slides?: Stage6SlidesData | null;
  onUpdateStage6Slides?: (updated: Stage6SlidesData) => void;
}

interface PendingDriveUpload {
  mode: 'all' | 'active' | 'merged-parts' | 'all-completed-weeks';
  title: string;
  folderId: string;
  saveToMyDriveRoot: boolean;
  summaryText: string;
  completedWeekNumbers?: number[];
}

interface PendingProjectImport {
  fileName: string;
  parsed: ParsedUploadedProject;
  data: Step4SavedProjectFile;
  weekCount: number;
  generatedSubtopicCount: number;
  googleDocLinkCount: number;
}

const GoogleGLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4 shrink-0' }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
    <path
      fill="#EA4335"
      d="M12 5.04c1.62 0 3.07.56 4.21 1.64l3.15-3.15C17.45 1.69 14.97.6 12 .6 7.31.6 3.25 3.29 1.28 7.21l3.66 2.84C5.8 7.45 8.65 5.04 12 5.04z"
    />
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.17-2 3.71-4.94 3.71-8.7z"
    />
    <path
      fill="#FBBC05"
      d="M4.94 14.95A6.96 6.96 0 0 1 4.58 12c0-1.03.18-2.02.36-2.95L1.28 6.21A11.4 11.4 0 0 0 .6 12c0 1.85.44 3.6 1.22 5.15l3.12-2.2z"
    />
    <path
      fill="#34A853"
      d="M12 23.4c3.24 0 5.95-1.08 7.93-2.91l-3.71-2.88c-1.08.72-2.45 1.16-4.22 1.16-3.35 0-6.2-2.41-7.06-5.56l-3.12 2.2C3.81 20.13 7.6 23.4 12 23.4z"
    />
  </svg>
);

const TEXTBOOK_BLOOM_OPTIONS = [
  { id: 'Remember (จำ)', short: 'Remember', th: 'จำ' },
  { id: 'Understand (เข้าใจ)', short: 'Understand', th: 'เข้าใจ' },
  { id: 'Apply (ประยุกต์ใช้)', short: 'Apply', th: 'ประยุกต์ใช้' },
  { id: 'Analyze (วิเคราะห์)', short: 'Analyze', th: 'วิเคราะห์' },
  { id: 'Evaluate (ประเมินค่า)', short: 'Evaluate', th: 'ประเมินค่า' },
  { id: 'Create (สร้างสรรค์)', short: 'Create', th: 'สร้างสรรค์' },
];

const DEFAULT_TEXTBOOK_BLOOM_LEVELS = [
  'Understand (เข้าใจ)',
  'Apply (ประยุกต์ใช้)',
  'Analyze (วิเคราะห์)',
];

const TEXTBOOK_AUDIENCE_LANGUAGE_PRESETS = [
  'ภาษาไทยวิชาการเข้าใจง่าย กระชับ เป็นระบบ เหมาะกับนักศึกษา',
  'ภาษาไทยร่วมสมัย เป็นกันเอง ยกตัวอย่างใกล้ตัว Gen Z',
  'ภาษาไทยเชิงปฏิบัติการ ตรงประเด็น เหมาะกับวัยทำงาน/ผู้บริหาร',
  'สองภาษา (ไทย–อังกฤษ) พร้อมศัพท์เทคนิคและคำอธิบายเชิงลึก',
];

const LANGUAGE_OPTIONS = [
  'ภาษาไทยเชิงวิชาการที่อ่านง่าย (ใช้ศัพท์เทคนิคภาษาอังกฤษกำกับในวงเล็บ)',
  'ภาษาไทยร่วมสมัย เป็นกันเองแต่ถูกต้องตามหลักวิชาการ',
  'ภาษาไทยทางการระดับอุดมศึกษาและกฎหมาย',
  'ภาษาอังกฤษเชิงวิชาการ (Academic English)',
  'สองภาษา ไทย–อังกฤษ (Bilingual Academic)',
];

const AUDIENCE_OPTIONS = [
  'ผู้เรียน Gen Z (อายุ 18–24 ปี: กระชับ ทันสมัย ยกตัวอย่างดิจิทัลและกรณีศึกษาจริง)',
  'ผู้เรียน Gen Y / วัยทำงาน (อายุ 25–40 ปี: เน้นการประยุกต์ใช้เชิงธุรกิจและการแก้ปัญหาหน้างาน)',
  'ผู้เรียน Gen X / ผู้บริหาร (อายุ 41+ ปี: เชิงระบบ เป็นทางการ วิเคราะห์เชิงกลยุทธ์และกฎหมาย)',
  'ผู้เรียนหลากหลายเจเนอเรชัน (Gen X, Gen Y, Gen Z: สมดุลทั้งทฤษฎี ตัวอย่างธุรกิจ และภาษาที่เข้าใจง่าย)',
];

function countWordsClient(text: string): number {
  const cleaned = text.replace(/[#*|`>-]/g, ' ').trim();
  if (!cleaned) return 0;
  try {
    const SegmenterCtor = (Intl as unknown as {
      Segmenter?: new (
        locale: string,
        opts: { granularity: 'word' }
      ) => { segment: (input: string) => Iterable<{ isWordLike?: boolean }> };
    }).Segmenter;
    if (SegmenterCtor) {
      const segmenter = new SegmenterCtor('th', { granularity: 'word' });
      let count = 0;
      for (const seg of segmenter.segment(cleaned)) {
        if (seg.isWordLike) count++;
      }
      return count;
    }
  } catch {
    // fallback below
  }
  return Math.round(cleaned.length / 5);
}

function buildSubtopicMarkdown(
  blueprint: TextbookBlueprintData,
  config: TextbookInputConfig,
  sections: TextbookSection[]
): string {
  const parts: string[] = [
    `# ${blueprint.title}`,
    `**รายวิชา:** ${config.courseLabel}  \n**สัปดาห์:** ${config.weekLabel}  \n**หัวข้อหลักประจำสัปดาห์:** ${config.mainTopic}  \n**หัวข้อย่อย:** ${blueprint.subtopicTitle}  \n**ภาษาและกลุ่มผู้เรียน:** ${config.communicationLanguage} · ${config.learnerAudience}  \n**เป้าหมายความยาวเฉพาะหัวข้อย่อยนี้:** ไม่น้อยกว่า ${blueprint.targetPages} หน้า A4 (ฟอนต์ Kanit หัวข้อหลักตัวหนา 14 pt · หัวข้อย่อยตัวหนา 12 pt · ตัวอ่าน 12 pt)`,
    `## โครงร่างเอกสาร แผนผังจำนวนหน้า และแผนภาพประกอบ (เฟสที่ 1)\n\n${blueprint.blueprintMarkdown}`,
  ];
  for (const sec of [...sections].sort((a, b) => a.number - b.number)) {
    parts.push(`## ${sec.title}\n\n${sec.markdown}`);
  }
  return parts.join('\n\n---\n\n');
}

function buildAllWeeksMarkdown(weekRecords: Record<number, WeekTextbookRecord>): string {
  const parts: string[] = [];
  const sortedWeeks = Object.values(weekRecords).sort((a, b) => a.weekIndex - b.weekIndex);
  for (const wk of sortedWeeks) {
    const subRecs = Object.values(wk.subtopicRecords)
      .filter((r) => r.blueprint || r.sections.length > 0)
      .sort((a, b) => a.subtopicIndex - b.subtopicIndex);
    if (subRecs.length === 0) continue;
    parts.push(`# ${wk.weekLabel}: ${wk.mainTopic}`);
    for (const rec of subRecs) {
      if (rec.blueprint) {
        parts.push(buildSubtopicMarkdown(rec.blueprint, rec.config, rec.sections));
      }
    }
  }
  return parts.join('\n\n========================================\n\n');
}

function estimateA4PagesFromRecord(record: SubtopicTextbookRecord | undefined): number {
  if (!record || (!record.blueprint && record.sections.length === 0)) return 0;
  const totalWords = record.sections.reduce((sum, s) => sum + (s.wordCount || 0), 0);
  const totalImages = record.sections.reduce((sum, s) => sum + (s.illustrations?.length || 0), 0);
  const blueprintPages = record.blueprint ? 2 : 0;
  const contentPages = Math.ceil(totalWords / 360 + totalImages * 0.42);
  return Math.max(blueprintPages, blueprintPages + contentPages);
}

function isSubtopicComplete(record: SubtopicTextbookRecord | undefined): boolean {
  if (!record?.blueprint || record.blueprint.chapters.length === 0) return false;
  return record.blueprint.chapters.every((ch) =>
    record.sections.some((sec) => sec.number === ch.chapterNumber)
  );
}

async function svgMarkupToPngDataUrl(
  svgMarkup: string,
  fallbackTitle?: string,
  fallbackCaption?: string
): Promise<string> {
  const png = await rasterizeIllustrationToPng(svgMarkup, fallbackTitle, fallbackCaption);
  return png.dataUrl;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inlineMdToHtml(text: string): string {
  return escapeHtml(text)
    .replace(/&lt;br\s*\/?&gt;/gi, '<br />')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

async function markdownWithIllustrationsToWordHtml(
  markdown: string,
  illustrations: TextbookIllustration[] = [],
  options?: {
    groundingSources?: TextbookSection['groundingSources'];
    keepPreChapterAdmin?: boolean;
  }
): Promise<string> {
  const normalizedMarkdown = sanitizeStage5LearnerMarkdown(sanitizeStage5ExportText(markdown), {
    groundingSources: options?.groundingSources,
    preserveFigureMarkers: true,
    stripPreChapterAdmin: !options?.keepPreChapterAdmin,
    keepAlignmentNoteLines: Boolean(options?.keepPreChapterAdmin),
  });
  const lines = normalizedMarkdown.replace(/\r\n/g, '\n').split('\n');
  const htmlParts: string[] = [];
  const usedIllustrationIndices = new Set<number>();
  let i = 0;
  let figureIdx = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i++;
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      htmlParts.push('<hr />');
      i++;
      continue;
    }

    const unquotedTrimmed = trimmed.replace(/^>\s*/, '').trim();
    if (
      /^\*{0,2}(?:คำบรรยาย(?:ใต้)?ภาพ|คำอธิบาย(?:ใต้)?ภาพ|รายละเอียด(?:ประกอบ)?ภาพ|สาระสำคัญของภาพประกอบ)[^:：]*[:：]/i.test(
        unquotedTrimmed
      ) ||
      /^\*{0,2}คำค้นหาภาพ\s*CC0/i.test(unquotedTrimmed) ||
      /^\*{0,2}(?:AI\s*Image\s*Prompt|Prompt\s*สำหรับสร้างภาพ)/i.test(unquotedTrimmed)
    ) {
      i++;
      continue;
    }

    const cleanFigMarker = trimmed.match(/^\[\[FIGURE:([^|\]]+)(?:\|([^\]]*))?\]\]$/i);
    const newFigMatch = unquotedTrimmed.match(/^\*{0,2}\[ตำแหน่งวางภาพที่\s*([^\]]+)\]\*{0,2}$/);
    const legacyFigMatch = trimmed.match(/^\[แทรกภาพที่\s*([^\]]+)\]$/);

    if (cleanFigMarker || newFigMatch || legacyFigMatch) {
      let parsedId = `${figureIdx + 1}`;
      let parsedTitle = '';
      let caption = '';

      if (cleanFigMarker) {
        parsedId = cleanFigMarker[1].trim() || `${figureIdx + 1}`;
        parsedTitle = (cleanFigMarker[2] || '').trim();
        i++;
      } else if (newFigMatch) {
        const inside = newFigMatch[1].trim();
        const idMatch = inside.match(/^(\d+(?:\.\d+)?)\s*[:：-]?\s*(.*)$/);
        parsedId = idMatch ? idMatch[1] : `${figureIdx + 1}`;
        parsedTitle = (idMatch ? idMatch[2] : inside).trim() || inside;

        let cursor = i + 1;
        while (cursor < lines.length) {
          const rawNext = lines[cursor].trim();
          if (!rawNext) {
            let peek = cursor + 1;
            while (peek < lines.length && !lines[peek].trim()) peek++;
            const peekClean = peek < lines.length ? lines[peek].trim().replace(/^>\s*/, '').trim() : '';
            if (
              peekClean &&
              (/^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ/i.test(peekClean) ||
                /คำค้นหาภาพ\s*CC0|คำค้นหา\s*CC0/i.test(peekClean) ||
                /AI\s*Image\s*Prompt|Prompt\s*สำหรับสร้างภาพ/i.test(peekClean))
            ) {
              cursor = peek;
              continue;
            }
            break;
          }
          const nextClean = rawNext.replace(/^>\s*/, '').trim();
          if (/^\*{0,2}\[ตำแหน่งวางภาพที่/.test(nextClean)) break;
          if (/^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ/i.test(nextClean)) {
            caption = nextClean
              .replace(/^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ[^:：]*[:：]\*{0,2}\s*/i, '')
              .replace(/^\*+|\*+$/g, '')
              .trim();
            cursor++;
          } else if (
            /คำค้นหาภาพ\s*CC0|คำค้นหา\s*CC0/i.test(nextClean) ||
            /AI\s*Image\s*Prompt|Prompt\s*สำหรับสร้างภาพ/i.test(nextClean)
          ) {
            cursor++;
          } else {
            break;
          }
        }
        i = cursor;
      } else if (legacyFigMatch) {
        const parts = legacyFigMatch[1].split('|').map((p) => p.trim());
        const firstPart = parts[0] || '';
        const idMatch = firstPart.match(/^(\d+(?:\.\d+)?)\s*[:：-]?\s*(.*)$/);
        parsedId = idMatch ? idMatch[1] : `${figureIdx + 1}`;
        parsedTitle = (idMatch ? idMatch[2] : firstPart).trim() || firstPart;

        let lookAhead = i + 1;
        while (lookAhead < lines.length && lines[lookAhead].trim() === '') lookAhead++;
        if (lookAhead < lines.length && /^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ/.test(lines[lookAhead].trim())) {
          caption = lines[lookAhead]
            .trim()
            .replace(/^\*{0,2}คำบรรยาย(?:ใต้)?ภาพ[^:：]*[:：]\*{0,2}\s*/, '')
            .replace(/\*\*/g, '')
            .trim();
          i = lookAhead + 1;
        } else {
          i++;
        }
      }

      const normalizedParsedId = parsedId.trim();
      let matchedIndex = illustrations.findIndex(
        (ill, idx) =>
          !usedIllustrationIndices.has(idx) &&
          (ill.figureId || '').trim() === normalizedParsedId
      );
      if (matchedIndex === -1 && figureIdx < illustrations.length && !usedIllustrationIndices.has(figureIdx)) {
        matchedIndex = figureIdx;
      }
      if (matchedIndex === -1) {
        matchedIndex = illustrations.findIndex((_, idx) => !usedIllustrationIndices.has(idx));
      }
      const matched = matchedIndex >= 0 ? illustrations[matchedIndex] : undefined;
      if (matchedIndex >= 0) {
        usedIllustrationIndices.add(matchedIndex);
      }
      figureIdx++;
      const figureLabel = formatStage5FigureLabel(parsedId, parsedTitle || matched?.title || '');

      if (matched?.svgMarkup) {
        const pngDataUrl = await svgMarkupToPngDataUrl(
          matched.svgMarkup,
          matched.title || parsedTitle,
          ''
        );
        htmlParts.push(
          `<figure style="margin:12pt 0; text-align:center; page-break-inside:avoid;">` +
            `<img src="${pngDataUrl}" width="560" style="width:155mm; height:auto; display:block; margin:0 auto;" alt="${escapeHtml(figureLabel)}" />` +
            `<figcaption style="margin-top:8pt; text-align:center; font-family:'Kanit', sans-serif; font-size:14pt; font-weight:600; color:#1e293b; text-indent:0;">${escapeHtml(figureLabel)}</figcaption>` +
            `</figure>`
        );
      }
      continue;
    }

    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = Math.min(4, Math.max(1, hMatch[1].length));
      htmlParts.push(`<h${level}>${inlineMdToHtml(stripCloTagsFromHeading(hMatch[2]))}</h${level}>`);
      i++;
      continue;
    }

    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/.test(lines[i + 1].trim())
    ) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseRow(lines[i]);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        bodyRows.push(parseRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${inlineMdToHtml(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${bodyRows
        .map((r) => `<tr>${headers.map((_, idx) => `<td>${inlineMdToHtml(r[idx] ?? '')}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      htmlParts.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      htmlParts.push(
        `<blockquote>${quoteLines
          .map((ql) => `<p class="no-indent">${inlineMdToHtml(ql)}</p>`)
          .join('')}</blockquote>`
      );
      continue;
    }

    if (trimmed.startsWith('```')) {
      i++;
      const codeLines: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      htmlParts.push(`<pre>${escapeHtml(codeLines.join('\n'))}</pre>`);
      continue;
    }

    if (/^(\[[ xX]\]|[-*•]\s+)/.test(trimmed) || /^-\s+\[[ xX]\]/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const t = lines[i].trim();
        const checkMatch = t.match(/^(?:[-*]\s+)?\[([ xX])\]\s*(.+)$/);
        const ulMatch = t.match(/^[-*•]\s+(.+)$/);
        if (checkMatch) {
          const mark = checkMatch[1].toLowerCase() === 'x' ? '☑ ' : '☐ ';
          items.push(`${mark}${checkMatch[2]}`);
          i++;
        } else if (ulMatch) {
          items.push(ulMatch[1]);
          i++;
        } else {
          break;
        }
      }
      htmlParts.push(`<ul>${items.map((it) => `<li>${inlineMdToHtml(it)}</li>`).join('')}</ul>`);
      continue;
    }

    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i++;
      }
      htmlParts.push(`<ol>${items.map((it) => `<li>${inlineMdToHtml(it)}</li>`).join('')}</ol>`);
      continue;
    }

    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s+|[-*•]\s+|\d+[.)]\s+|>\s?|```|---|\*\*\*|\[\[FIGURE:|\[แทรกภาพที่|\*{0,2}\[ตำแหน่งวางภาพที่)/.test(
        lines[i].trim()
      ) &&
      !(
        lines[i].trim().includes('|') &&
        i + 1 < lines.length &&
        /^\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/.test(lines[i + 1].trim())
      )
    ) {
      para.push(lines[i].trim());
      i++;
    }
    htmlParts.push(`<p class="body-para">${inlineMdToHtml(para.join(' '))}</p>`);
  }

  // Append any generated illustrations that were not referenced by an inline placeholder tag
  for (let idx = 0; idx < illustrations.length; idx++) {
    if (usedIllustrationIndices.has(idx)) continue;
    const ill = illustrations[idx];
    if (!ill?.svgMarkup) continue;
    const figId = ill.figureId || `${idx + 1}`;
    const figTitle = ill.title || '';
    const figureLabel = formatStage5FigureLabel(figId, figTitle);
    const pngDataUrl = await svgMarkupToPngDataUrl(ill.svgMarkup, figTitle, '');

    htmlParts.push(
      `<figure style="margin:12pt 0; text-align:center; page-break-inside:avoid;">` +
        `<img src="${pngDataUrl}" width="560" style="width:155mm; height:auto; display:block; margin:0 auto;" alt="${escapeHtml(figureLabel)}" />` +
        `<figcaption style="margin-top:8pt; text-align:center; font-family:'Kanit', sans-serif; font-size:14pt; font-weight:600; color:#1e293b; text-indent:0;">${escapeHtml(figureLabel)}</figcaption>` +
        `</figure>`
    );
  }

  return htmlParts.join('\n');
}

function wrapWordDocumentHtml(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="th">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Kanit:wght@400;500;600;700&display=swap" rel="stylesheet" />
<!--[if gte mso 9]>
<xml>
  <w:WordDocument>
    <w:View>Print</w:View>
    <w:Zoom>100</w:Zoom>
    <w:DoNotOptimizeForBrowser/>
  </w:WordDocument>
</xml>
<![endif]-->
<style>
@page WordSection1 {
  size: 210mm 297mm;
  margin: 25.4mm 25.4mm 25.4mm 25.4mm;
  mso-header-margin: 12.7mm;
  mso-footer-margin: 12.7mm;
  mso-paper-source: 0;
}
@page {
  size: A4 portrait;
  margin: 25.4mm;
}
div.WordSection1 {
  page: WordSection1;
}
body {
  font-family: "Kanit", sans-serif;
  font-size: 14pt;
  line-height: 1.5;
  color: #0f172a;
  margin: 0;
  padding: 0;
}
h1 {
  font-family: "Kanit", sans-serif;
  font-size: 18pt;
  font-weight: bold;
  line-height: 1.35;
  color: #0f172a;
  text-align: left;
  text-indent: 0;
  margin-top: 14pt;
  margin-bottom: 6pt;
  page-break-after: avoid;
}
.doc-cover h1 {
  text-align: center;
}
h2 {
  font-family: "Kanit", sans-serif;
  font-size: 16pt;
  font-weight: bold;
  line-height: 1.35;
  color: #0f172a;
  text-align: left;
  text-indent: 0;
  margin-top: 12pt;
  margin-bottom: 6pt;
  page-break-after: avoid;
}
h3 {
  font-family: "Kanit", sans-serif;
  font-size: 15pt;
  font-weight: bold;
  line-height: 1.45;
  color: #0f172a;
  text-align: left;
  text-indent: 0;
  margin-top: 10pt;
  margin-bottom: 4pt;
  page-break-after: avoid;
}
h4 {
  font-family: "Kanit", sans-serif;
  font-size: 15pt;
  font-weight: bold;
  line-height: 1.45;
  color: #1e293b;
  text-align: left;
  text-indent: 0;
  margin-top: 8pt;
  margin-bottom: 4pt;
  page-break-after: avoid;
}
p, p.body-para {
  font-family: "Kanit", sans-serif;
  font-size: 14pt;
  font-weight: normal;
  line-height: 1.5;
  text-align: justify;
  text-justify: inter-character;
  text-indent: 1.25cm;
  margin-top: 0;
  margin-bottom: 7pt;
  mso-pagination: widow-orphan;
}
p.no-indent, header p, .doc-cover p, blockquote p, th p, td p, figcaption p {
  text-align: left;
  text-indent: 0;
}
.doc-cover p {
  text-align: center;
}
ul, ol {
  font-family: "Kanit", sans-serif;
  font-size: 14pt;
  line-height: 1.5;
  margin-top: 0;
  margin-bottom: 7pt;
  padding-left: 1.25cm;
  text-align: left;
  text-indent: 0;
}
li {
  font-family: "Kanit", sans-serif;
  font-size: 14pt;
  line-height: 1.5;
  text-align: left;
  text-indent: 0;
  margin-bottom: 4pt;
}
table {
  border-collapse: collapse;
  width: 100%;
  margin: 10pt 0;
  font-family: "Kanit", sans-serif;
  font-size: 13pt;
  line-height: 1.45;
}
th, td {
  border: 1px solid #64748b;
  padding: 5.5pt 7.5pt;
  vertical-align: top;
  text-align: left;
  text-indent: 0;
  font-family: "Kanit", sans-serif;
  font-size: 13pt;
  line-height: 1.45;
}
th {
  background-color: #f1f5f9;
  font-weight: bold;
}
figure {
  border: 1px solid #cbd5e1;
  background: #ffffff;
  padding: 10pt 12pt;
  margin: 12pt 0;
  text-align: center;
  page-break-inside: avoid;
}
figcaption {
  font-family: "Kanit", sans-serif;
  font-size: 14pt;
  font-weight: 600;
  line-height: 1.4;
  color: #1e293b;
  margin-top: 8pt;
  text-align: center;
  text-indent: 0;
}
blockquote {
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  padding: 8pt 10pt;
  margin: 8pt 0;
  font-family: "Kanit", sans-serif;
  font-size: 14pt;
  text-align: left;
  text-indent: 0;
}
pre {
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  padding: 8pt 10pt;
  margin: 8pt 0;
  font-family: "Consolas", "Courier New", monospace;
  font-size: 11pt;
  line-height: 1.25;
  white-space: pre-wrap;
  text-align: left;
  text-indent: 0;
}
.a4-section-break {
  page-break-before: always;
}
</style>
</head>
<body><div class="WordSection1">${bodyHtml}</div></body>
</html>`;
}

interface SubtopicEditDraft {
  weekIndex: number;
  subtopicIndex: number;
  title: string;
  blueprintMarkdown: string;
  sections: Array<{ number: number; title: string; markdown: string }>;
}

export const TextbookStudio: React.FC<TextbookStudioProps> = ({
  tqf,
  syllabus,
  tqfFileName,
  syllabusFileName,
  generatedTextbook,
  onGenerateSuccess,
  onRestoreFullProject,
  parseApiJson,
  externalSelectedWeekIndex,
  onSelectedWeekIndexChange,
  stage3Mapping,
  stage4Outline,
  sharedDriveRootFolderInput,
  sharedDriveRootFolderId,
  sharedCourseFolderName,
  onDriveDocUploaded,
  stage5DriveRecords,
  onDriveDocDeleted,
  onApproveAllGeneratedWeeks,
  approvedWeeksCount = 0,
  stage6Slides = null,
  onUpdateStage6Slides,
}) => {
  const [instructorReviewTriggerCount, setInstructorReviewTriggerCount] = useState(0);
  const weeksList = useMemo(() => {
    if (syllabus.weeklySchedule.length > 0) {
      return syllabus.weeklySchedule.map((w, idx) => {
        const extractedSubtopics = Array.isArray(w.subtopics)
          ? w.subtopics.map((s) => s.trim()).filter(Boolean)
          : [];
        const fallbackSubtopics =
          extractedSubtopics.length > 0
            ? extractedSubtopics
            : w.topics
              ? [w.topics.trim()]
              : [`หัวข้อย่อยที่ 1 ของ ${w.week || `สัปดาห์ที่ ${idx + 1}`}`];
        const weekLabelText = w.week || `สัปดาห์ที่ ${idx + 1}`;
        const weekNumMatch = weekLabelText.match(/\d+/);
        const matchedTqf =
          (weekNumMatch
            ? tqf.teachingAndAssessmentPlan.weeklyPlan.find((tw) => {
                const m = (tw.week || '').match(/\d+/);
                return m && m[0] === weekNumMatch[0];
              })
            : undefined) || tqf.teachingAndAssessmentPlan.weeklyPlan[idx];
        const tqfTopic = (matchedTqf?.topic || '').trim();
        const scheduleTopic = (w.topics || '').trim();
        const norm = (s: string) => s.toLowerCase().replace(/[\s\-–—•:,;.()\[\]]+/g, '');
        const hasTopicMismatch =
          Boolean(tqfTopic && scheduleTopic) &&
          norm(tqfTopic) !== norm(scheduleTopic) &&
          !norm(scheduleTopic).includes(norm(tqfTopic).slice(0, 14)) &&
          !norm(tqfTopic).includes(norm(scheduleTopic).slice(0, 14));

        return {
          index: idx,
          week: weekLabelText,
          dateRange: w.dateRange || '',
          label: `${weekLabelText}${w.topics ? `: ${w.topics}` : ''}`,
          mainTopic: scheduleTopic,
          tqfTopic,
          hasTopicMismatch,
          subtopics: fallbackSubtopics,
          activities: w.activitiesOrAssignments || matchedTqf?.activitiesAndMedia || '',
          readings: w.readings || '',
          syllabusClos: Array.isArray(w.learningOutcomes) ? w.learningOutcomes.filter(Boolean) : [],
          tqfClos: Array.isArray(matchedTqf?.learningOutcomes) ? matchedTqf.learningOutcomes.filter(Boolean) : [],
        };
      });
    }
    return tqf.teachingAndAssessmentPlan.weeklyPlan.map((w, idx) => ({
      index: idx,
      week: w.week || `สัปดาห์ที่ ${idx + 1}`,
      dateRange: '',
      label: `${w.week || `สัปดาห์ที่ ${idx + 1}`}${w.topic ? `: ${w.topic}` : ''}`,
      mainTopic: w.topic || '',
      tqfTopic: (w.topic || '').trim(),
      hasTopicMismatch: false,
      subtopics: w.topic ? [w.topic.trim()] : [`หัวข้อย่อยที่ 1 ของสัปดาห์ที่ ${idx + 1}`],
      activities: w.activitiesAndMedia || '',
      readings: '',
      syllabusClos: Array.isArray(w.learningOutcomes) ? w.learningOutcomes.filter(Boolean) : [],
      tqfClos: Array.isArray(w.learningOutcomes) ? w.learningOutcomes.filter(Boolean) : [],
    }));
  }, [syllabus.weeklySchedule, tqf.teachingAndAssessmentPlan.weeklyPlan]);

  const courseFolderName = useMemo(() => {
    return (
      sharedCourseFolderName?.trim() ||
      tqf.generalInfo.courseCode?.trim() ||
      syllabus.courseInfo.courseCode?.trim() ||
      'รายวิชาทั่วไป'
    );
  }, [sharedCourseFolderName, tqf.generalInfo.courseCode, syllabus.courseInfo.courseCode]);

  const stage5DriveSubfolderName =
    getStageDriveSubfolderName(5) || '03-สร้างเอกสารประกอบการสอนประจำสัปดาห์';

  const courseDisplay = useMemo(() => {
    const code = syllabus.courseInfo.courseCode || tqf.generalInfo.courseCode;
    const title =
      syllabus.courseInfo.courseTitleTh ||
      tqf.generalInfo.courseTitleTh ||
      syllabus.courseInfo.courseTitleEn ||
      tqf.generalInfo.courseTitleEn;
    return [code, title].filter(Boolean).join(' ') || syllabusFileName;
  }, [syllabus.courseInfo, tqf.generalInfo, syllabusFileName]);

  const defaultClosForWeek = (idx: number): string => {
    const weekNum = idx + 1;
    const stage3Row = stage3Mapping?.mappings?.find((m) => m.weekNumber === weekNum);
    if (stage3Row) {
      const s3Lines = [
        ...stage3Row.cloItems.map((c) => `CLO: ${c}`),
        ...stage3Row.loItems.map((l) => `LO: ${l}`),
        ...stage3Row.sloItems.map((s) => `SLO: ${s}`),
      ].filter(Boolean);
      if (s3Lines.length > 0) return s3Lines.join('\n');
    }
    const sylWeek = syllabus.weeklySchedule[idx];
    const tqfWeek = tqf.teachingAndAssessmentPlan.weeklyPlan[idx];
    const lines: string[] = [];
    if (sylWeek?.learningOutcomes && sylWeek.learningOutcomes.length > 0) {
      lines.push(...sylWeek.learningOutcomes);
    }
    if (tqfWeek && tqfWeek.learningOutcomes.length > 0) {
      for (const lo of tqfWeek.learningOutcomes) {
        if (!lines.includes(lo)) lines.push(lo);
      }
    }
    if (lines.length > 0) return lines.join('\n');
    if (tqf.aimsAndObjectives.clos.length > 0) {
      return tqf.aimsAndObjectives.clos.map((c) => `${c.code}: ${c.description}`).join('\n');
    }
    if (syllabus.learningOutcomes.length > 0) {
      return syllabus.learningOutcomes.map((l) => `${l.code}: ${l.description}`).join('\n');
    }
    return '';
  };

  // Build initial persistent multi-week records across ALL weeks
  const buildInitialWeekRecords = (): Record<number, WeekTextbookRecord> => {
    const base: Record<number, WeekTextbookRecord> = {};
    weeksList.forEach((w) => {
      base[w.index] = {
        weekIndex: w.index,
        weekLabel: w.week,
        mainTopic: w.mainTopic,
        subtopics: [...w.subtopics],
        closAndIndicators: defaultClosForWeek(w.index),
        subtopicRecords: {},
        updatedAt: new Date().toISOString(),
      };
    });

    if (generatedTextbook?.weekRecords) {
      Object.entries(generatedTextbook.weekRecords).forEach(([k, val]) => {
        const idx = Number(k);
        if (!Number.isNaN(idx)) {
          base[idx] = {
            ...(base[idx] || {}),
            ...val,
            subtopicRecords: val.subtopicRecords || {},
          };
        }
      });
    } else if (generatedTextbook?.subtopicRecords) {
      const wIdx = generatedTextbook.selectedWeekIndex ?? 0;
      if (base[wIdx]) {
        base[wIdx] = {
          ...base[wIdx],
          mainTopic: generatedTextbook.config?.mainTopic || base[wIdx].mainTopic,
          subtopics:
            generatedTextbook.config?.subtopics?.length
              ? generatedTextbook.config.subtopics
              : base[wIdx].subtopics,
          closAndIndicators:
            generatedTextbook.config?.closAndIndicators || base[wIdx].closAndIndicators,
          subtopicRecords: generatedTextbook.subtopicRecords,
        };
      }
    }
    return base;
  };

  const initialConfig = generatedTextbook?.config;
  const initialWeekIdx = Math.min(
    externalSelectedWeekIndex ??
      generatedTextbook?.selectedWeekIndex ??
      initialConfig?.selectedWeekIndex ??
      0,
    Math.max(0, weeksList.length - 1)
  );

  const [weekRecords, setWeekRecords] = useState<Record<number, WeekTextbookRecord>>(buildInitialWeekRecords);
  const [selectedWeekIndex, setSelectedWeekIndex] = useState<number>(initialWeekIdx);
  const stage5WeekFolderName = formatDriveWeekFolderName(selectedWeekIndex + 1);
  const stage5DriveFolderPath = `${courseFolderName} / ${stage5DriveSubfolderName} / ${stage5WeekFolderName}`;
  const [activeSubtopicIndex, setActiveSubtopicIndex] = useState<number>(
    generatedTextbook?.activeSubtopicIndex ?? initialConfig?.activeSubtopicIndex ?? 0
  );
  const [newSubtopicInput, setNewSubtopicInput] = useState<string>('');

  // Keep internal selectedWeekIndex aligned when Stage 5's top Week Selector changes
  useEffect(() => {
    if (
      typeof externalSelectedWeekIndex === 'number' &&
      externalSelectedWeekIndex >= 0 &&
      externalSelectedWeekIndex < weeksList.length &&
      externalSelectedWeekIndex !== selectedWeekIndex
    ) {
      setSelectedWeekIndex(externalSelectedWeekIndex);
      setActiveSubtopicIndex(0);
    }
  }, [externalSelectedWeekIndex, weeksList.length]);

  // Shared course-level generation preferences
  const [communicationLanguage, setCommunicationLanguage] = useState<string>(
    generatedTextbook?.preferences?.communicationLanguage ??
      initialConfig?.communicationLanguage ??
      LANGUAGE_OPTIONS[0]
  );
  const [learnerAudience, setLearnerAudience] = useState<string>(
    generatedTextbook?.preferences?.learnerAudience ??
      initialConfig?.learnerAudience ??
      AUDIENCE_OPTIONS[0]
  );
  const [bloomTaxonomyLevels, setBloomTaxonomyLevels] = useState<string[]>(() => {
    const saved =
      generatedTextbook?.preferences?.bloomTaxonomyLevels ?? initialConfig?.bloomTaxonomyLevels;
    return Array.isArray(saved) && saved.length > 0
      ? [...saved]
      : [...DEFAULT_TEXTBOOK_BLOOM_LEVELS];
  });
  const [targetAudienceLanguage, setTargetAudienceLanguage] = useState<string>(
    generatedTextbook?.preferences?.targetAudienceLanguage ??
      initialConfig?.targetAudienceLanguage ??
      TEXTBOOK_AUDIENCE_LANGUAGE_PRESETS[0]
  );
  const toggleTextbookBloomLevel = (levelId: string) => {
    setBloomTaxonomyLevels((prev) => {
      const current = prev.length > 0 ? prev : [...DEFAULT_TEXTBOOK_BLOOM_LEVELS];
      const exists = current.includes(levelId);
      if (exists && current.length <= 1) {
        return current;
      }
      const next = exists ? current.filter((item) => item !== levelId) : [...current, levelId];
      return TEXTBOOK_BLOOM_OPTIONS.map((o) => o.id).filter((id) => next.includes(id));
    });
  };
  const [targetPages, setTargetPages] = useState<number>(
    Math.max(
      20,
      generatedTextbook?.preferences?.targetPages ?? initialConfig?.targetPages ?? 20
    )
  );
  const [additionalNotes, setAdditionalNotes] = useState<string>(
    generatedTextbook?.preferences?.additionalNotes ?? initialConfig?.additionalNotes ?? ''
  );
  const [integrateTqfMismatch, setIntegrateTqfMismatch] = useState<boolean>(
    generatedTextbook?.preferences?.integrateTqfMismatch ??
      initialConfig?.integrateTqfMismatch ??
      true
  );
  const [showStep1Analysis, setShowStep1Analysis] = useState<boolean>(true);
  const [obeAnalysis, setObeAnalysis] = useState<CourseObeAnalysisData | null>(
    generatedTextbook?.obeAnalysis ?? null
  );

  // Busy & Batch Generation Control
  const [busyMode, setBusyMode] = useState<
    | 'idle'
    | 'obe-analysis'
    | 'blueprint'
    | 'chapter'
    | 'subtopic'
    | 'week-batch'
    | 'all-weeks-batch'
    | 'exporting'
    | 'uploading-gdrive'
    | 'downloading-gdrive'
    | 'deleting-gdrive'
  >('idle');
  const [activeChapterNum, setActiveChapterNum] = useState<number | null>(null);
  const [batchProgressText, setBatchProgressText] = useState<string>('');
  const [batchProgressPercent, setBatchProgressPercent] = useState<number>(0);
  const [batchFailedWeeks, setBatchFailedWeeks] = useState<string[]>([]);
  const [regeneratingFigureKey, setRegeneratingFigureKey] = useState<string | null>(null);
  const [stageMessage, setStageMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  // Google Drive -> Google Docs state (shared in-memory OAuth session across all stages)
  const [googleUser, setGoogleUser] = useState<GoogleAccountProfile | null>(
    () => getGoogleWorkspaceAuthSnapshot().profile
  );
  const [hasGoogleToken, setHasGoogleToken] = useState<boolean>(
    () => getGoogleWorkspaceAuthSnapshot().hasAccessToken
  );
  const [isSigningInGoogle, setIsSigningInGoogle] = useState<boolean>(false);
  const [driveFolderInput, setDriveFolderInput] = useState<string>(
    normalizeDriveFolderInput(
      sharedDriveRootFolderInput || generatedTextbook?.preferences?.driveFolderInput
    )
  );

  useEffect(() => {
    if (sharedDriveRootFolderInput?.trim()) {
      setDriveFolderInput(normalizeDriveFolderInput(sharedDriveRootFolderInput));
    }
  }, [sharedDriveRootFolderInput]);
  const [pendingDriveUpload, setPendingDriveUpload] = useState<PendingDriveUpload | null>(null);
  const [uploadedGoogleDocs, setUploadedGoogleDocs] = useState<UploadedGoogleDocEntry[]>(
    generatedTextbook?.uploadedGoogleDocs ?? []
  );
  const allStage5GoogleDocs = useMemo<UploadedGoogleDocEntry[]>(() => {
    const merged: UploadedGoogleDocEntry[] = [];
    const seenIds = new Set<string>();
    for (const doc of uploadedGoogleDocs) {
      if (!doc.id || seenIds.has(doc.id)) continue;
      seenIds.add(doc.id);
      merged.push(doc);
    }
    for (const rec of stage5DriveRecords || []) {
      if (!rec.fileId || seenIds.has(rec.fileId)) continue;
      seenIds.add(rec.fileId);
      merged.push({
        id: rec.fileId,
        name: rec.name,
        webViewLink: rec.webViewLink,
        folderId: null,
        uploadedAt: rec.savedAt,
        mode: rec.weekNumber === undefined ? 'all' : 'active',
      });
    }
    return merged;
  }, [uploadedGoogleDocs, stage5DriveRecords]);
  const [copiedDocLinkId, setCopiedDocLinkId] = useState<string | null>(null);
  const [pendingDriveDelete, setPendingDriveDelete] = useState<UploadedGoogleDocEntry | null>(null);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);

  // Save & Upload Step 4 Project (.json) state
  const [lastSavedProjectInfo, setLastSavedProjectInfo] = useState<{
    fileName: string;
    savedAt: string;
  } | null>(null);
  const [lastUploadedProjectInfo, setLastUploadedProjectInfo] = useState<{
    fileName: string;
    loadedAt: string;
  } | null>(
    generatedTextbook?.restoredFileName
      ? {
          fileName: generatedTextbook.restoredFileName,
          loadedAt: generatedTextbook.restoredAt || generatedTextbook.generatedAt,
        }
      : null
  );
  const [pendingProjectImport, setPendingProjectImport] = useState<PendingProjectImport | null>(null);

  // Confirm regenerate inline (no window.confirm)
  const [confirmRegenSubtopicIdx, setConfirmRegenSubtopicIdx] = useState<number | null>(null);
  const [confirmRegenWeek, setConfirmRegenWeek] = useState(false);
  const [confirmRegenActiveDoc, setConfirmRegenActiveDoc] = useState(false);
  const [regenSelectedWeeksModalOpen, setRegenSelectedWeeksModalOpen] = useState(false);
  const [regenSelectedWeekIndices, setRegenSelectedWeekIndices] = useState<number[]>([]);
  const [confirmRegenAllWeeksModalOpen, setConfirmRegenAllWeeksModalOpen] = useState(false);

  // Inline Edit Mode for a subtopic
  const [editDraft, setEditDraft] = useState<SubtopicEditDraft | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(
    generatedTextbook?.restoredFileName
      ? `อัปโหลดและกู้คืนงานจากไฟล์ "${generatedTextbook.restoredFileName}" เรียบร้อยแล้ว พร้อมสร้างเอกสารในขั้นตอนที่ 5 ได้ทันที`
      : null
  );

  const stopRequestedRef = useRef<boolean>(false);
  const a4Ref = useRef<HTMLDivElement | null>(null);
  const previewAnchorRef = useRef<HTMLElement | null>(null);
  const editorAnchorRef = useRef<HTMLElement | null>(null);
  const gdocsResultRef = useRef<HTMLDivElement | null>(null);
  const projectFileInputRef = useRef<HTMLInputElement | null>(null);
  const [measuredDomPages, setMeasuredDomPages] = useState<number>(0);
  const [showTeachingPlanPreview, setShowTeachingPlanPreview] = useState<boolean>(false);
  const [lastExportVerification, setLastExportVerification] =
    useState<Stage5PostExportVerificationResult | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeGoogleWorkspaceAuth((profile, tokenAvailable) => {
      setGoogleUser(profile);
      setHasGoogleToken(tokenAvailable);
    });
    return () => unsubscribe();
  }, []);

  // Ensure current week always has a record
  const currentWeekRecord: WeekTextbookRecord = useMemo(() => {
    const existing = weekRecords[selectedWeekIndex];
    if (existing) return existing;
    const w = weeksList[selectedWeekIndex] || weeksList[0];
    return {
      weekIndex: selectedWeekIndex,
      weekLabel: w?.week || `สัปดาห์ที่ ${selectedWeekIndex + 1}`,
      mainTopic: w?.mainTopic || '',
      subtopics: w?.subtopics || [`หัวข้อย่อยที่ 1`],
      closAndIndicators: defaultClosForWeek(selectedWeekIndex),
      subtopicRecords: {},
      updatedAt: new Date().toISOString(),
    };
  }, [weekRecords, selectedWeekIndex, weeksList]);

  const subtopicsList = currentWeekRecord.subtopics;
  const subtopicRecords = currentWeekRecord.subtopicRecords;
  const safeActiveSubtopicIdx =
    subtopicsList.length > 0 ? Math.min(activeSubtopicIndex, subtopicsList.length - 1) : 0;
  const activeSubtopicTitle =
    subtopicsList[safeActiveSubtopicIdx] || currentWeekRecord.mainTopic || 'หัวข้อย่อยที่ 1';

  const activeRecord = subtopicRecords[safeActiveSubtopicIdx];
  const blueprint = activeRecord?.blueprint ?? null;
  const sections = activeRecord?.sections ?? [];
  const activeConfig = activeRecord?.config ?? null;

  const totalWordsActive = useMemo(
    () => sections.reduce((sum, sec) => sum + (sec.wordCount || 0), 0),
    [sections]
  );

  const totalIllustrationsActive = useMemo(
    () => sections.reduce((sum, sec) => sum + (sec.illustrations?.length || 0), 0),
    [sections]
  );

  // Course-wide statistics across ALL weeks
  const courseStats = useMemo(() => {
    let totalWeeks = weeksList.length;
    let completedWeeks = 0;
    let startedWeeks = 0;
    let totalSubtopics = 0;
    let completedSubtopics = 0;
    let generatedSubtopics = 0;
    let totalPages = 0;
    let totalWords = 0;
    let totalImages = 0;

    weeksList.forEach((w) => {
      const wRec = weekRecords[w.index];
      const subs = wRec?.subtopics || w.subtopics;
      totalSubtopics += subs.length;
      let weekDoneCount = 0;
      let weekHasAny = false;
      subs.forEach((_, sIdx) => {
        const sRec = wRec?.subtopicRecords?.[sIdx];
        if (sRec && (sRec.blueprint || sRec.sections.length > 0)) {
          generatedSubtopics++;
          weekHasAny = true;
          totalPages += estimateA4PagesFromRecord(sRec);
          totalWords += sRec.sections.reduce((acc, sec) => acc + (sec.wordCount || 0), 0);
          totalImages += sRec.sections.reduce((acc, sec) => acc + (sec.illustrations?.length || 0), 0);
        }
        if (isSubtopicComplete(sRec)) {
          completedSubtopics++;
          weekDoneCount++;
        }
      });
      if (weekHasAny) startedWeeks++;
      if (subs.length > 0 && weekDoneCount >= subs.length) completedWeeks++;
    });

    return {
      totalWeeks,
      completedWeeks,
      startedWeeks,
      totalSubtopics,
      completedSubtopics,
      generatedSubtopics,
      totalPages,
      totalWords,
      totalImages,
    };
  }, [weeksList, weekRecords]);

  // All weeks whose subtopics are 100% completed — ready to batch-save into week01, week02, ... on Google Drive
  const completedWeeksForDrive = useMemo(() => {
    return weeksList
      .map((w) => {
        const wRec = weekRecords[w.index];
        const subs = wRec?.subtopics || w.subtopics;
        if (!wRec || subs.length === 0) return null;
        const subRecords: SubtopicTextbookRecord[] = [];
        for (let sIdx = 0; sIdx < subs.length; sIdx++) {
          const sRec = wRec.subtopicRecords?.[sIdx];
          if (!isSubtopicComplete(sRec)) return null;
          if (sRec) subRecords.push(sRec);
        }
        const weekNumber = w.index + 1;
        const totalPages = subRecords.reduce((sum, r) => sum + estimateA4PagesFromRecord(r), 0);
        const totalImages = subRecords.reduce(
          (sum, r) => sum + r.sections.reduce((acc, sec) => acc + (sec.illustrations?.length || 0), 0),
          0
        );
        return {
          weekMeta: w,
          weekRec: wRec,
          weekNumber,
          weekFolderName: formatDriveWeekFolderName(weekNumber),
          subRecords,
          totalPages,
          totalImages,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [weeksList, weekRecords]);

  useEffect(() => {
    if (!a4Ref.current || (!blueprint && sections.length === 0)) {
      setMeasuredDomPages(0);
      return;
    }
    const measure = () => {
      if (!a4Ref.current) return;
      const heightPx = a4Ref.current.scrollHeight;
      setMeasuredDomPages(Math.max(1, Math.ceil(heightPx / 930)));
    };
    const timer = setTimeout(measure, 150);
    return () => clearTimeout(timer);
  }, [blueprint, sections, safeActiveSubtopicIdx, selectedWeekIndex]);

  const syncToParent = (
    nextWeekRecords: Record<number, WeekTextbookRecord>,
    focusWeekIdx: number,
    focusSubIdx: number,
    nextObeAnalysis?: CourseObeAnalysisData | null,
    nextDocs?: UploadedGoogleDocEntry[]
  ) => {
    const wk = nextWeekRecords[focusWeekIdx];
    const focus = wk?.subtopicRecords?.[focusSubIdx];
    const resolvedObe = nextObeAnalysis !== undefined ? nextObeAnalysis : obeAnalysis;
    const resolvedDocs = nextDocs !== undefined ? nextDocs : uploadedGoogleDocs;
    const focusSections = focus?.sections ?? [];
    const focusBpMd = focus?.blueprint?.blueprintMarkdown ?? '';
    const resolvedDocHash =
      focus?.documentContentHash ||
      computeDocumentContentHash({ blueprintMarkdown: focusBpMd, sections: focusSections });
    onGenerateSuccess({
      title: focus?.blueprint?.title || `ตำราประกอบการสอน ${courseDisplay}`,
      subtitle: focus?.blueprint?.subtitle || `${courseDisplay} · ${wk?.weekLabel || ''}`,
      weekLabel: wk?.weekLabel || `สัปดาห์ที่ ${focusWeekIdx + 1}`,
      selectedWeekIndex: focusWeekIdx,
      activeSubtopicIndex: focusSubIdx,
      generatedAt: new Date().toISOString(),
      config: focus?.config,
      blueprint: focus?.blueprint ?? undefined,
      sections: focusSections,
      subtopicRecords: wk?.subtopicRecords || {},
      weekRecords: nextWeekRecords,
      obeAnalysis: resolvedObe ?? undefined,
      preferences: {
        communicationLanguage,
        learnerAudience,
        bloomTaxonomyLevels,
        targetAudienceLanguage,
        targetPages,
        additionalNotes,
        integrateTqfMismatch,
        driveFolderInput,
      },
      uploadedGoogleDocs: resolvedDocs,
      fullMarkdown: buildAllWeeksMarkdown(nextWeekRecords),
      documentVersion: focus?.documentVersion ?? generatedTextbook?.documentVersion ?? 1,
      documentContentHash: resolvedDocHash,
      lockedSectionNumbers: focus?.lockedSectionNumbers ?? generatedTextbook?.lockedSectionNumbers,
      userEditedSectionNumbers:
        focus?.userEditedSectionNumbers ?? generatedTextbook?.userEditedSectionNumbers,
      lastManualEditAt: focus?.lastManualEditAt ?? generatedTextbook?.lastManualEditAt,
      versionHistory: focus?.versionHistory ?? generatedTextbook?.versionHistory,
      instructorReviewHistory:
        focus?.instructorReviewHistory ?? generatedTextbook?.instructorReviewHistory,
      latestReviewAt: focus?.latestReviewAt ?? generatedTextbook?.latestReviewAt,
      latestReviewDocVersion:
        focus?.latestReviewDocVersion ?? generatedTextbook?.latestReviewDocVersion,
    });
  };

  // Build immediate deterministic 5-column OBE rows with strict CLO (MKO.3) vs LO/SLO (Course Syllabus) separation
  const defaultObeWeeklyRows: WeeklyObeAnalysisRow[] = useMemo(() => {
    const exactTqfClos = (tqf.aimsAndObjectives.clos || []).filter(
      (c) => Boolean((c.code || '').trim() || (c.description || '').trim())
    );
    const cloLookup = new Map<string, string>();
    exactTqfClos.forEach((c, idx) => {
      const code = (c.code || `CLO ${idx + 1}`).trim();
      cloLookup.set(code.toLowerCase(), `${code}: ${c.description}`);
      const numMatch = code.match(/\d+/);
      if (numMatch) {
        cloLookup.set(`clo ${numMatch[0]}`, `${code}: ${c.description}`);
        cloLookup.set(`clo${numMatch[0]}`, `${code}: ${c.description}`);
      }
    });

    const tqfAssessments = tqf.teachingAndAssessmentPlan.assessmentPlan || [];

    return weeksList.map((w, idx) => {
      const weekNum = idx + 1;
      const sylWeek = syllabus.weeklySchedule[idx];
      const stage3Row = stage3Mapping?.mappings?.find((m) => m.weekNumber === weekNum);

      // 1) CLO strictly from MKO.3 (exact authoritative wording & count, never inventing CLOs)
      const rawCloRefs = Array.from(
        new Set([
          ...(stage3Row?.cloItems || []),
          ...(sylWeek?.subtopicEntries?.flatMap((e) => e.clos || []) || []),
          ...(sylWeek?.loDetails?.flatMap((d) => d.alignedClos || []) || []),
          ...(w.tqfClos || []),
          ...(w.syllabusClos || []).filter((ref) => /^CLO\s*\d+/i.test(ref.trim())),
        ])
      );
      const matchedCloSet = new Map<string, string>();
      for (const ref of rawCloRefs) {
        const cleanRef = ref.trim();
        if (!cleanRef) continue;
        const direct = cloLookup.get(cleanRef.toLowerCase());
        if (direct) {
          matchedCloSet.set(direct, direct);
          continue;
        }
        const matchedEntry = Array.from(cloLookup.entries()).find(([code]) =>
          cleanRef.toLowerCase().includes(code)
        );
        if (matchedEntry) {
          matchedCloSet.set(matchedEntry[1], matchedEntry[1]);
        }
      }
      const cloItems: string[] =
        matchedCloSet.size > 0
          ? Array.from(matchedCloSet.values())
          : exactTqfClos.length > 0
            ? [`${exactTqfClos[idx % exactTqfClos.length].code}: ${exactTqfClos[idx % exactTqfClos.length].description}`]
            : [];

      // 2) Weekly LO strictly from Course Syllabus / Stage 3 mapping (narrower scope than CLO — NEVER paste broad MKO.3 CLOs here)
      const syllabusRawLos: string[] = Array.from(
        new Set<string>(
          [
            ...(stage3Row?.loItems || []),
            ...(sylWeek?.loDetails?.map((d) => d.text) || []),
            ...(sylWeek?.cloLoSloReport?.topicLos || []),
            ...(sylWeek?.subtopicEntries?.flatMap((e) => e.los || []) || []),
            ...(sylWeek?.learningOutcomes || []).filter(
              (item) =>
                item.trim() &&
                !/^CLO\s*\d+/i.test(item.trim()) &&
                !exactTqfClos.some(
                  (c) =>
                    c.description &&
                    item.trim().toLowerCase() === c.description.trim().toLowerCase()
                )
            ),
          ]
            .map((s) => s.trim())
            .filter(Boolean)
        )
      );

      const loItems: string[] =
        syllabusRawLos.length > 0
          ? syllabusRawLos.map((lo, lIdx) =>
              /^(?:LO)\s*\d+/i.test(lo) ? lo : `LO ${weekNum}.${lIdx + 1}: ${lo}`
            )
          : [
              `LO ${weekNum}.1: อธิบายและเชื่อมโยงหลักการสำคัญของหัวข้อ "${w.mainTopic || w.week}" ตามขอบเขตแผนการสอนประจำสัปดาห์ได้`,
            ];

      // 3) Weekly SLO strictly from Course Syllabus subtopics / SLO table (measurable Bloom verbs, narrower than LO)
      const syllabusRawSlos: string[] = Array.from(
        new Set<string>(
          [
            ...(stage3Row?.sloItems || []),
            ...(sylWeek?.subtopicEntries?.flatMap((e) => e.slos || []) || []),
            ...(sylWeek?.cloLoSloReport?.sloTable?.map((r) => r.slo) || []),
          ]
            .map((s) => s.trim())
            .filter(Boolean)
        )
      );

      const sloItems: string[] =
        syllabusRawSlos.length > 0
          ? syllabusRawSlos.map((slo, sIdx) =>
              /^(?:SLO)\s*\d+/i.test(slo) ? slo : `SLO ${weekNum}.${sIdx + 1}: ${slo}`
            )
          : w.subtopics.length > 0
            ? w.subtopics.map(
                (sub, sIdx) =>
                  `SLO ${weekNum}.${sIdx + 1}: อธิบาย วิเคราะห์ และประยุกต์ใช้แนวคิดเรื่อง "${sub}" ได้อย่างถูกต้องตามหลักวิชาการ`
              )
            : [
                `SLO ${weekNum}.1: อธิบายและวิเคราะห์สาระสำคัญของหัวข้อ "${w.mainTopic || w.week}" ได้อย่างเป็นระบบ`,
              ];

      const assessmentItems: string[] = [];
      if (w.activities && w.activities.trim()) {
        assessmentItems.push(`Formative: ${w.activities.trim()}`);
      } else {
        assessmentItems.push('Formative: กิจกรรมกลุ่ม Active Learning Workshop (20 นาที) และใบงานประจำสัปดาห์');
      }
      assessmentItems.push('Formative: แบบทดสอบท้ายบท (Mini-Quiz) และการซักถามอภิปรายในชั้นเรียน');

      const matchedTqfAssess = tqfAssessments.filter((a) => {
        const wkStr = (a.assessmentWeek || '').toLowerCase();
        if (!wkStr) return false;
        const nums: string[] = wkStr.match(/\d+/g) || [];
        return (
          nums.includes(String(weekNum)) ||
          wkStr.includes('ตลอด') ||
          wkStr.includes('ทุกสัปดาห์') ||
          wkStr.includes('1-15') ||
          wkStr.includes('1–15')
        );
      });
      matchedTqfAssess.slice(0, 2).forEach((a) => {
        const weight = a.percentageText || (a.percentage !== null ? `${a.percentage}%` : '');
        assessmentItems.push(
          `Summative/TQF: ${a.assessmentMethod || 'การประเมินผล'}${weight ? ` (${weight})` : ''}${a.assessmentWeek ? ` — สัปดาห์ ${a.assessmentWeek}` : ''}`
        );
      });

      const mismatchNote = w.hasTopicMismatch
        ? `หัวข้อ มคอ.3 ("${w.tqfTopic}") แตกต่างจาก Course Syllabus ("${w.mainTopic}") — แนะนำบูรณาการโดยใช้ Course Syllabus เป็นแกนหลัก`
        : undefined;

      return {
        weekIndex: idx,
        weekLabel: w.week,
        cloCount: cloItems.length,
        cloItems,
        loCount: loItems.length,
        loItems,
        sloCount: sloItems.length,
        sloItems,
        assessmentCount: assessmentItems.length,
        assessmentItems,
        mismatchNote,
      };
    });
  }, [weeksList, tqf, syllabus.weeklySchedule, stage3Mapping]);

  // Normalize cross-week LO/SLO recurrence so repeated outcomes always preserve their canonical ID
  const crossWeekObeAnalysis = useMemo(() => {
    const baseRows: WeeklyObeAnalysisRow[] =
      obeAnalysis?.weeklyRows && obeAnalysis.weeklyRows.length > 0
        ? weeksList.map((_, idx) => {
            const aiRow =
              obeAnalysis.weeklyRows.find((r) => r.weekIndex === idx) || obeAnalysis.weeklyRows[idx];
            return aiRow || defaultObeWeeklyRows[idx];
          })
        : defaultObeWeeklyRows;
    return analyzeCrossWeekObeRecurrence(baseRows);
  }, [obeAnalysis, weeksList, defaultObeWeeklyRows]);

  const obeWeeklyTableRows: WeeklyObeAnalysisRow[] = crossWeekObeAnalysis.normalizedRows;

  // Live Pre-Export Quality Audit for the active subtopic textbook
  const activePreExportAudit = useMemo(() => {
    if (!blueprint) return null;
    return auditStage5BeforeExport({
      title: blueprint.title,
      sections,
    });
  }, [blueprint, sections]);

  const activeTeachingPlanMarkdown = useMemo(() => {
    if (!blueprint) return '';
    const basePlan = extractStage5TeachingPlanMarkdown(blueprint.blueprintMarkdown || '', sections);
    const weekObeRow =
      obeWeeklyTableRows.find((r) => r.weekIndex === selectedWeekIndex) ||
      obeWeeklyTableRows[selectedWeekIndex];
    const hasLoSloTable = /ความสัมพันธ์ระหว่าง\s*LO\s*และ\s*SLO/i.test(basePlan);
    if (!hasLoSloTable && weekObeRow) {
      const loSloMd = buildStage5LoSloRelationshipTableMarkdown(weekObeRow);
      if (loSloMd) {
        return `${basePlan}\n\n${loSloMd}`.trim();
      }
    }
    return basePlan;
  }, [blueprint, sections, obeWeeklyTableRows, selectedWeekIndex]);

  const updateCurrentWeekFields = (patch: Partial<WeekTextbookRecord>) => {
    setWeekRecords((prev) => {
      const curr = prev[selectedWeekIndex] || currentWeekRecord;
      const updatedWeek: WeekTextbookRecord = {
        ...curr,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      const next = { ...prev, [selectedWeekIndex]: updatedWeek };
      syncToParent(next, selectedWeekIndex, safeActiveSubtopicIdx);
      return next;
    });
  };

  const handleSelectWeek = (nextWeekIdx: number) => {
    setSelectedWeekIndex(nextWeekIdx);
    onSelectedWeekIndexChange?.(nextWeekIdx);
    setActiveSubtopicIndex(0);
    setEditDraft(null);
    setConfirmRegenSubtopicIdx(null);
    setErrorMessage(null);
  };

  const handleUpdateSubtopicTitle = (idx: number, nextTitle: string) => {
    const nextSubtopics = subtopicsList.map((item, i) => (i === idx ? nextTitle : item));
    const existingSubRec = subtopicRecords[idx];
    const nextSubRecords = existingSubRec
      ? {
          ...subtopicRecords,
          [idx]: {
            ...existingSubRec,
            subtopicTitle: nextTitle,
            config: {
              ...existingSubRec.config,
              subtopics: nextSubtopics,
              activeSubtopicTitle: nextTitle,
            },
            blueprint: existingSubRec.blueprint
              ? { ...existingSubRec.blueprint, subtopicTitle: nextTitle }
              : null,
          },
        }
      : subtopicRecords;

    updateCurrentWeekFields({
      subtopics: nextSubtopics,
      subtopicRecords: nextSubRecords,
    });
  };

  const handleAddSubtopic = () => {
    const clean = newSubtopicInput.trim();
    if (!clean) return;
    const nextIdx = subtopicsList.length;
    updateCurrentWeekFields({
      subtopics: [...subtopicsList, clean],
    });
    setNewSubtopicInput('');
    setActiveSubtopicIndex(nextIdx);
  };

  const handleRemoveSubtopic = (idx: number) => {
    if (subtopicsList.length <= 1) return;
    const nextSubtopics = subtopicsList.filter((_, i) => i !== idx);
    const nextSubRecords: Record<number, SubtopicTextbookRecord> = {};
    Object.entries(subtopicRecords).forEach(([k, val]) => {
      const num = Number(k);
      if (num < idx) nextSubRecords[num] = val;
      else if (num > idx) nextSubRecords[num - 1] = { ...val, subtopicIndex: num - 1 };
    });
    updateCurrentWeekFields({
      subtopics: nextSubtopics,
      subtopicRecords: nextSubRecords,
    });
    if (safeActiveSubtopicIdx >= idx && safeActiveSubtopicIdx > 0) {
      setActiveSubtopicIndex(safeActiveSubtopicIdx - 1);
    }
    if (editDraft && editDraft.weekIndex === selectedWeekIndex && editDraft.subtopicIndex === idx) {
      setEditDraft(null);
    }
  };

  const buildConfigForWeekSubtopic = (
    recordsMap: Record<number, WeekTextbookRecord>,
    weekIdx: number,
    subIdx: number
  ): TextbookInputConfig => {
    const wRec = recordsMap[weekIdx];
    const wMeta = weeksList[weekIdx];
    const cleanSubtopics = (wRec?.subtopics || wMeta?.subtopics || [])
      .map((s) => s.trim())
      .filter(Boolean);
    const weekLabel = wRec?.weekLabel || wMeta?.week || `สัปดาห์ที่ ${weekIdx + 1}`;
    const mainTopicVal = wRec?.mainTopic || wMeta?.mainTopic || weekLabel;
    const chosenTitle = cleanSubtopics[subIdx] || mainTopicVal || `หัวข้อย่อยที่ ${subIdx + 1}`;
    const safePages = Math.max(20, Math.min(60, Number(targetPages) || 20));
    const weekNum = weekIdx + 1;
    const stage4Mod = stage4Outline?.modules?.find((m) => m.weekNumber === weekNum);
    const stage4Context = stage4Mod
      ? `\n[บริบทจากโครงสร้างภาพรวมขั้นตอนที่ 4] โมดูล: ${stage4Mod.moduleTitle} | แนวคิดหลัก: ${stage4Mod.coreConcepts.join(', ')} | Key Takeaway: ${stage4Mod.keyTakeaway}`
      : '';
    const mergedNotes = `${additionalNotes.trim()}${stage4Context}`.trim();

    return {
      selectedWeekIndex: weekIdx,
      courseLabel: courseDisplay,
      weekLabel,
      mainTopic: mainTopicVal,
      subtopics: cleanSubtopics,
      activeSubtopicIndex: subIdx,
      activeSubtopicTitle: chosenTitle,
      closAndIndicators: (wRec?.closAndIndicators || defaultClosForWeek(weekIdx)).trim(),
      communicationLanguage,
      learnerAudience,
      bloomTaxonomyLevels,
      targetAudienceLanguage,
      targetPages: safePages,
      additionalNotes: mergedNotes,
      referenceSummary: `มคอ.3 (${tqfFileName}) และ Course Schedule (${syllabusFileName})`,
      integrateTqfMismatch,
      tqfMatchedTopic: wMeta?.tqfTopic || '',
      obeWeekAnalysis: obeWeeklyTableRows[weekIdx],
    };
  };

  const handleRunObeAnalysis = async () => {
    setErrorMessage(null);
    setBusyMode('obe-analysis');
    setBatchProgressText('');
    setStageMessage(
      `ขั้นตอนที่ 1 (OBE): กำลังวิเคราะห์ มคอ.3 และ Course Schedule เพื่อสกัด CLO, LO, SLO ตาม Bloom's Taxonomy และวิธีการประเมินผลรายข้อครบ ${weeksList.length} สัปดาห์...`
    );

    try {
      const startPayload = await fetchApiJson<{ jobId: string; stage?: string }>(
        '/api/generate/textbook/obe-analysis',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tqfData: tqf,
            syllabusData: syllabus,
          }),
        },
        'ไม่สามารถเริ่มวิเคราะห์ตาราง CLO / LO / SLO แบบ OBE ได้',
        {
          onRetry: (attempt, max) => {
            setStageMessage(`กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่อัตโนมัติ (${attempt}/${max})...`);
          },
        }
      );
      if (startPayload.stage) setStageMessage(startPayload.stage);

      const result = await pollJob<CourseObeAnalysisData>(startPayload.jobId);
      setObeAnalysis(result);
      setShowStep1Analysis(true);
      syncToParent(weekRecords, selectedWeekIndex, safeActiveSubtopicIdx, result);
      setSavedNotice(
        `วิเคราะห์ตาราง OBE (CLO / LO / SLO ตาม Bloom's Taxonomy และวิธีการวัดประเมินผลรายข้อ) ครบ ${result.weeklyRows.length} สัปดาห์เรียบร้อยแล้ว`
      );
      setTimeout(() => setSavedNotice(null), 6000);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'เกิดข้อผิดพลาดระหว่างวิเคราะห์ตาราง CLO / LO / SLO แบบ OBE'
      );
    } finally {
      setBusyMode('idle');
    }
  };

  const pollJob = async <T,>(jobId: string): Promise<T> => {
    const result = await pollApiJob<T>(jobId, {
      onStageUpdate: setStageMessage,
      fallbackError: 'ไม่สามารถติดตามสถานะการสร้างตำราคำสอนได้',
      maxPolls: 240,
      intervalMs: 1500,
    });
    return result.data;
  };

  // Low-level Phase 1 Blueprint helper that returns updated weekRecords map
  const executeBlueprintFor = async (
    recordsMap: Record<number, WeekTextbookRecord>,
    weekIdx: number,
    subIdx: number
  ): Promise<Record<number, WeekTextbookRecord>> => {
    const config = buildConfigForWeekSubtopic(recordsMap, weekIdx, subIdx);
    setStageMessage(
      `${config.weekLabel} · หัวข้อย่อยที่ ${subIdx + 1}: กำลังวางโครงร่าง ≥ ${config.targetPages} หน้า A4 สำหรับ "${config.activeSubtopicTitle}"...`
    );

    const startPayload = await fetchApiJson<{ jobId: string; stage?: string }>(
      '/api/generate/textbook/blueprint',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config,
          tqfData: tqf,
          syllabusData: syllabus,
        }),
      },
      'ไม่สามารถเริ่มต้นเฟสที่ 1 (วางโครงร่างตำราเรียน) ได้',
      {
        onRetry: (attempt, max) => {
          setStageMessage(`กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่อัตโนมัติ (${attempt}/${max})...`);
        },
      }
    );
    if (startPayload.stage) setStageMessage(startPayload.stage);

    const result = await pollJob<TextbookBlueprintData>(startPayload.jobId);
    const nextSubRecord: SubtopicTextbookRecord = {
      subtopicIndex: subIdx,
      subtopicTitle: config.activeSubtopicTitle,
      config,
      blueprint: result,
      sections: [],
      updatedAt: new Date().toISOString(),
    };

    const existingWeek = recordsMap[weekIdx] || {
      weekIndex: weekIdx,
      weekLabel: config.weekLabel,
      mainTopic: config.mainTopic,
      subtopics: config.subtopics,
      closAndIndicators: config.closAndIndicators,
      subtopicRecords: {},
      updatedAt: new Date().toISOString(),
    };
    const nextRecords: Record<number, WeekTextbookRecord> = {
      ...recordsMap,
      [weekIdx]: {
        ...existingWeek,
        subtopicRecords: {
          ...existingWeek.subtopicRecords,
          [subIdx]: nextSubRecord,
        },
        updatedAt: new Date().toISOString(),
      },
    };
    setWeekRecords(nextRecords);
    syncToParent(nextRecords, weekIdx, subIdx);
    return nextRecords;
  };

  // Low-level Phase 2 Chapter (+ SVG illustrations) helper
  const executeChapterFor = async (
    recordsMap: Record<number, WeekTextbookRecord>,
    weekIdx: number,
    subIdx: number,
    chapterNumber: number
  ): Promise<Record<number, WeekTextbookRecord>> => {
    const wk = recordsMap[weekIdx];
    const rec = wk?.subtopicRecords?.[subIdx];
    if (!rec?.blueprint) {
      throw new Error('กรุณาวางโครงร่างเฟสที่ 1 สำหรับหัวข้อย่อยนี้ก่อน');
    }

    setActiveChapterNum(chapterNumber);
    setStageMessage(
      `${rec.config.weekLabel} · หัวข้อย่อยที่ ${subIdx + 1}: กำลังเขียนตอนที่ ${chapterNumber} และวาดภาพประกอบสำหรับ "${rec.subtopicTitle}"...`
    );

    const previousChaptersSummary = rec.sections
      .filter((s) => s.number < chapterNumber)
      .sort((a, b) => a.number - b.number)
      .map((s) => `- ${s.title}: ${s.markdown.slice(0, 420).replace(/\n+/g, ' ')}...`)
      .join('\n');

    const startPayload = await fetchApiJson<{ jobId: string; stage?: string }>(
      '/api/generate/textbook/chapter',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: rec.config,
          blueprint: rec.blueprint,
          chapterNumber,
          previousChaptersSummary,
          tqfData: tqf,
          syllabusData: syllabus,
        }),
      },
      `ไม่สามารถเริ่มเขียนตอนที่ ${chapterNumber} ได้`,
      {
        onRetry: (attempt, max) => {
          setStageMessage(`กำลังเชื่อมต่อเซิร์ฟเวอร์ใหม่อัตโนมัติ (${attempt}/${max})...`);
        },
      }
    );
    if (startPayload.stage) setStageMessage(startPayload.stage);

    const newSection = await pollJob<TextbookSection>(startPayload.jobId);
    const updatedSections = [
      ...rec.sections.filter((s) => s.number !== newSection.number),
      newSection,
    ].sort((a, b) => a.number - b.number);

    const nextSubRecord: SubtopicTextbookRecord = {
      ...rec,
      sections: updatedSections,
      updatedAt: new Date().toISOString(),
    };

    const nextRecords: Record<number, WeekTextbookRecord> = {
      ...recordsMap,
      [weekIdx]: {
        ...wk,
        subtopicRecords: {
          ...wk.subtopicRecords,
          [subIdx]: nextSubRecord,
        },
        updatedAt: new Date().toISOString(),
      },
    };
    setWeekRecords(nextRecords);
    syncToParent(nextRecords, weekIdx, subIdx);
    return nextRecords;
  };

  // Phase 1 only for active subtopic
  const runBlueprintOnly = async (subIdx: number) => {
    setActiveSubtopicIndex(subIdx);
    setEditDraft(null);
    setConfirmRegenSubtopicIdx(null);
    setBusyMode('blueprint');
    setActiveChapterNum(null);
    setBatchProgressText('');
    setErrorMessage(null);
    try {
      await executeBlueprintFor(weekRecords, selectedWeekIndex, subIdx);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในเฟสที่ 1');
    } finally {
      setBusyMode('idle');
    }
  };

  // Full Create or Regenerate for a single subtopic (Blueprint + All chapters + Illustrations)
  const handleGenerateFullSubtopic = async (subIdx: number, forceRegenerate: boolean) => {
    setActiveSubtopicIndex(subIdx);
    setEditDraft(null);
    setConfirmRegenSubtopicIdx(null);
    setConfirmRegenWeek(false);
    setConfirmRegenActiveDoc(false);
    stopRequestedRef.current = false;
    setBusyMode('subtopic');
    setErrorMessage(null);

    let running = { ...weekRecords };
    try {
      const existing = running[selectedWeekIndex]?.subtopicRecords?.[subIdx];
      if (forceRegenerate || !existing?.blueprint) {
        setBatchProgressText(
          `${currentWeekRecord.weekLabel} · หัวข้อย่อยที่ ${subIdx + 1}/${subtopicsList.length} · กำลังวางโครงร่าง (เฟสที่ 1)`
        );
        running = await executeBlueprintFor(running, selectedWeekIndex, subIdx);
      }

      const rec = running[selectedWeekIndex]?.subtopicRecords?.[subIdx];
      if (!rec?.blueprint) return;
      const chaptersToWrite = rec.blueprint.chapters
        .slice()
        .sort((a, b) => a.chapterNumber - b.chapterNumber)
        .filter((ch) => forceRegenerate || !rec.sections.some((s) => s.number === ch.chapterNumber));

      for (let i = 0; i < chaptersToWrite.length; i++) {
        if (stopRequestedRef.current) break;
        const ch = chaptersToWrite[i];
        setBatchProgressText(
          `${currentWeekRecord.weekLabel} · หัวข้อย่อยที่ ${subIdx + 1}/${subtopicsList.length} · ตอนที่ ${ch.chapterNumber}/${rec.blueprint.chapters.length}`
        );
        running = await executeChapterFor(running, selectedWeekIndex, subIdx, ch.chapterNumber);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างสร้างเนื้อหาหัวข้อย่อย');
    } finally {
      setBusyMode('idle');
      setActiveChapterNum(null);
      setBatchProgressText('');
      stopRequestedRef.current = false;
    }
  };

  // Generate or Force-Regenerate ALL subtopics of the SELECTED WEEK
  const handleGenerateCurrentWeekAllSubtopics = async (forceRegenerate = false) => {
    stopRequestedRef.current = false;
    setEditDraft(null);
    setConfirmRegenSubtopicIdx(null);
    setConfirmRegenWeek(false);
    setConfirmRegenActiveDoc(false);
    setBusyMode('week-batch');
    setErrorMessage(null);

    let running = { ...weekRecords };
    try {
      const subs = running[selectedWeekIndex]?.subtopics || subtopicsList;
      for (let sIdx = 0; sIdx < subs.length; sIdx++) {
        if (stopRequestedRef.current) break;
        setActiveSubtopicIndex(sIdx);
        let sRec = running[selectedWeekIndex]?.subtopicRecords?.[sIdx];
        if (forceRegenerate || !sRec?.blueprint) {
          setBatchProgressText(
            `${currentWeekRecord.weekLabel} · หัวข้อย่อยที่ ${sIdx + 1}/${subs.length} · ${forceRegenerate ? 'สร้างโครงร่างใหม่' : 'วางโครงร่าง'}`
          );
          running = await executeBlueprintFor(running, selectedWeekIndex, sIdx);
          sRec = running[selectedWeekIndex]?.subtopicRecords?.[sIdx];
        }
        if (!sRec?.blueprint) continue;

        const targetChapters = sRec.blueprint.chapters
          .slice()
          .sort((a, b) => a.chapterNumber - b.chapterNumber)
          .filter((ch) => forceRegenerate || !sRec!.sections.some((sec) => sec.number === ch.chapterNumber));

        for (const ch of targetChapters) {
          if (stopRequestedRef.current) break;
          setBatchProgressText(
            `${currentWeekRecord.weekLabel} · หัวข้อย่อยที่ ${sIdx + 1}/${subs.length} · ${forceRegenerate ? 'สร้างใหม่ ' : ''}ตอนที่ ${ch.chapterNumber}/${sRec.blueprint.chapters.length}`
          );
          running = await executeChapterFor(running, selectedWeekIndex, sIdx, ch.chapterNumber);
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างสร้างเนื้อหาครบทุกหัวข้อย่อยของสัปดาห์นี้'
      );
    } finally {
      setBusyMode('idle');
      setActiveChapterNum(null);
      setBatchProgressText('');
      stopRequestedRef.current = false;
    }
  };

  // Generate ALL WEEKS or Force-Regenerate SELECTED/ALL WEEKS & ALL SUBTOPICS across the course (resilient per-week with Pause/Resume safety!)
  const handleGenerateAllWeeks = async (opts?: {
    targetWeekIndices?: number[];
    forceRegenerate?: boolean;
  }) => {
    const forceRegenerate = Boolean(opts?.forceRegenerate);
    const targetWeeks =
      opts?.targetWeekIndices && opts.targetWeekIndices.length > 0
        ? weeksList.filter((w) => opts.targetWeekIndices!.includes(w.index))
        : weeksList;
    if (targetWeeks.length === 0) return;

    const isSelectedSubset = Boolean(
      opts?.targetWeekIndices && opts.targetWeekIndices.length > 0
    );

    stopRequestedRef.current = false;
    setEditDraft(null);
    setConfirmRegenSubtopicIdx(null);
    setConfirmRegenWeek(false);
    setConfirmRegenActiveDoc(false);
    setRegenSelectedWeeksModalOpen(false);
    setConfirmRegenAllWeeksModalOpen(false);
    setBusyMode('all-weeks-batch');
    setErrorMessage(null);
    setBatchFailedWeeks([]);
    setBatchProgressPercent(2);

    let running = { ...weekRecords };
    const failedList: string[] = [];
    const totalSubCount = Math.max(
      1,
      targetWeeks.reduce((acc, w) => acc + (running[w.index]?.subtopics || w.subtopics).length, 0)
    );
    let processedSubCount = 0;

    try {
      for (let wPos = 0; wPos < targetWeeks.length; wPos++) {
        if (stopRequestedRef.current) break;
        const wMeta = targetWeeks[wPos];
        const wIdx = wMeta.index;
        setSelectedWeekIndex(wIdx);
        onSelectedWeekIndexChange?.(wIdx);

        const wRec = running[wIdx];
        const subs = wRec?.subtopics || wMeta.subtopics;
        for (let sIdx = 0; sIdx < subs.length; sIdx++) {
          if (stopRequestedRef.current) break;
          setActiveSubtopicIndex(sIdx);
          let sRec = running[wIdx]?.subtopicRecords?.[sIdx];
          if (!forceRegenerate && isSubtopicComplete(sRec)) {
            processedSubCount++;
            setBatchProgressPercent(Math.min(99, Math.round((processedSubCount / totalSubCount) * 100)));
            continue;
          }

          try {
            if (forceRegenerate || !sRec?.blueprint) {
              setBatchProgressText(
                `${forceRegenerate ? 'สร้างเนื้อหาใหม่ · ' : ''}สัปดาห์ที่ ${wPos + 1}/${targetWeeks.length} (${wMeta.week}) · หัวข้อย่อยที่ ${sIdx + 1}/${subs.length} · ${forceRegenerate ? 'วางโครงร่างใหม่' : 'วางโครงร่าง'}`
              );
              running = await executeBlueprintFor(running, wIdx, sIdx);
              sRec = running[wIdx]?.subtopicRecords?.[sIdx];
            }
            if (!sRec?.blueprint) {
              processedSubCount++;
              continue;
            }

            const targetChapters = sRec.blueprint.chapters
              .slice()
              .sort((a, b) => a.chapterNumber - b.chapterNumber)
              .filter(
                (ch) => forceRegenerate || !sRec!.sections.some((sec) => sec.number === ch.chapterNumber)
              );

            for (const ch of targetChapters) {
              if (stopRequestedRef.current) break;
              setBatchProgressText(
                `${forceRegenerate ? 'สร้างเนื้อหาใหม่ · ' : ''}สัปดาห์ที่ ${wPos + 1}/${targetWeeks.length} (${wMeta.week}) · หัวข้อย่อยที่ ${sIdx + 1}/${subs.length} · ตอนที่ ${ch.chapterNumber}/${sRec.blueprint.chapters.length}`
              );
              running = await executeChapterFor(running, wIdx, sIdx, ch.chapterNumber);
            }
          } catch (subErr) {
            const msg = subErr instanceof Error ? subErr.message : 'เกิดข้อผิดพลาด';
            failedList.push(`${wMeta.week} (หัวข้อย่อย ${sIdx + 1}): ${msg}`);
            setBatchFailedWeeks([...failedList]);
          } finally {
            processedSubCount++;
            setBatchProgressPercent(Math.min(100, Math.round((processedSubCount / totalSubCount) * 100)));
          }
        }
      }

      if (failedList.length > 0) {
        setErrorMessage(
          `${forceRegenerate ? 'สร้างเนื้อหาใหม่' : 'สร้างเอกสารครบทุกสัปดาห์'}เสร็จสิ้น (พบข้อผิดพลาด ${failedList.length} รายการ — กดปุ่มสร้างเนื้อหาอีกครั้งเพื่อทำเฉพาะส่วนที่ค้างได้ทันที)`
        );
      } else if (!stopRequestedRef.current) {
        setSavedNotice(
          isSelectedSubset
            ? `สร้างเนื้อหาใหม่สำหรับสัปดาห์ที่เลือก (${targetWeeks.length} สัปดาห์) เรียบร้อยแล้ว`
            : forceRegenerate
              ? `สร้างเนื้อหาใหม่ทั้งหมดครบทั้ง ${targetWeeks.length} สัปดาห์เรียบร้อยแล้ว`
              : `สร้างเอกสารประกอบการสอนครบทุกสัปดาห์ (${targetWeeks.length} สัปดาห์) เรียบร้อยแล้ว`
        );
        setTimeout(() => setSavedNotice(null), 6000);
      }
    } finally {
      setBusyMode('idle');
      setActiveChapterNum(null);
      setBatchProgressText('');
      setBatchProgressPercent(0);
      stopRequestedRef.current = false;
    }
  };

  const openRegenSelectedWeeksModal = () => {
    setRegenSelectedWeekIndices([selectedWeekIndex]);
    setRegenSelectedWeeksModalOpen(true);
  };

  // Single chapter write / rewrite inside active subtopic
  const handleGenerateChapter = async (chapterNumber: number) => {
    if (!blueprint || !activeConfig) return;
    setBusyMode('chapter');
    setErrorMessage(null);
    try {
      await executeChapterFor(weekRecords, selectedWeekIndex, safeActiveSubtopicIdx, chapterNumber);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : `เกิดข้อผิดพลาดในการเขียนตอนที่ ${chapterNumber}`
      );
    } finally {
      setBusyMode('idle');
      setActiveChapterNum(null);
    }
  };

  // Per-subtopic READ action
  const handleReadSubtopic = (subIdx: number) => {
    setActiveSubtopicIndex(subIdx);
    setEditDraft(null);
    setConfirmRegenSubtopicIdx(null);
    setTimeout(() => {
      previewAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  // Per-subtopic EDIT action (opens inline full-content editor for this subtopic)
  const handleOpenEditSubtopic = (subIdx: number) => {
    setActiveSubtopicIndex(subIdx);
    setConfirmRegenSubtopicIdx(null);
    const rec = subtopicRecords[subIdx];
    const subTitle = subtopicsList[subIdx] || `หัวข้อย่อยที่ ${subIdx + 1}`;
    if (rec?.blueprint) {
      setEditDraft({
        weekIndex: selectedWeekIndex,
        subtopicIndex: subIdx,
        title: rec.blueprint.title,
        blueprintMarkdown: rec.blueprint.blueprintMarkdown,
        sections: rec.sections
          .slice()
          .sort((a, b) => a.number - b.number)
          .map((sec) => ({
            number: sec.number,
            title: sec.title,
            markdown: sec.markdown,
          })),
      });
    } else {
      // Allow manual authoring even before AI generation
      setEditDraft({
        weekIndex: selectedWeekIndex,
        subtopicIndex: subIdx,
        title: `ตำราประกอบการสอน: ${subTitle}`,
        blueprintMarkdown: `### โครงร่างตำราเรียนประจำหัวข้อย่อย: ${subTitle}\n\n- สัปดาห์: ${currentWeekRecord.weekLabel}\n- เป้าหมายความยาว: ≥ ${targetPages} หน้า A4`,
        sections: [
          {
            number: 1,
            title: `ตอนที่ 1: เนื้อหาหลักของ ${subTitle}`,
            markdown: `## 1.1 นิยามและบริบท\n\nพิมพ์หรือวางเนื้อหาตำราเรียนที่นี่...`,
          },
        ],
      });
    }
    setTimeout(() => {
      editorAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleSaveEditDraft = () => {
    if (!editDraft) return;
    const { weekIndex, subtopicIndex, title, blueprintMarkdown, sections: draftSections } = editDraft;
    const existingWk = weekRecords[weekIndex] || currentWeekRecord;
    const existingSub = existingWk.subtopicRecords[subtopicIndex];
    const config = existingSub?.config || buildConfigForWeekSubtopic(weekRecords, weekIndex, subtopicIndex);

    const updatedSections: TextbookSection[] = draftSections.map((dSec, idx) => {
      const prevSec = existingSub?.sections.find((s) => s.number === dSec.number);
      return {
        number: dSec.number || idx + 1,
        title: dSec.title.trim() || `ตอนที่ ${idx + 1}`,
        markdown: dSec.markdown,
        targetPages: prevSec?.targetPages ?? 4,
        wordCount: countWordsClient(dSec.markdown),
        illustrations: prevSec?.illustrations ?? [],
      };
    });

    const updatedBlueprint: TextbookBlueprintData = existingSub?.blueprint
      ? (() => {
          const existingChapters = existingSub.blueprint.chapters.map((ch) => {
            const matchSec = updatedSections.find((s) => s.number === ch.chapterNumber);
            return matchSec ? { ...ch, title: matchSec.title } : ch;
          });
          const existingNums = new Set(existingChapters.map((ch) => ch.chapterNumber));
          const extraChapters = updatedSections
            .filter((s) => !existingNums.has(s.number))
            .map((s) => ({
              chapterNumber: s.number,
              title: s.title,
              targetPages: s.targetPages || 4,
              targetWords: Math.max(1500, s.wordCount || 1600),
              subtopicsCovered: [config.activeSubtopicTitle],
              isFinalSection: false,
            }));
          const mergedChapters = [...existingChapters, ...extraChapters].sort(
            (a, b) => a.chapterNumber - b.chapterNumber
          );
          return {
            ...existingSub.blueprint,
            title: title.trim() || existingSub.blueprint.title,
            blueprintMarkdown,
            chapters: mergedChapters.map((ch, idx) => ({
              ...ch,
              isFinalSection: idx === mergedChapters.length - 1,
            })),
          };
        })()
      : {
          title: title.trim() || `ตำราประกอบการสอน: ${config.activeSubtopicTitle}`,
          subtitle: `${config.courseLabel} · ${config.weekLabel} · หัวข้อย่อยที่ ${subtopicIndex + 1}`,
          weekLabel: config.weekLabel,
          subtopicIndex,
          subtopicTitle: config.activeSubtopicTitle,
          targetPages: Math.max(20, targetPages),
          estimatedWords: Math.max(20, targetPages) * 400,
          blueprintMarkdown,
          chapters: updatedSections.map((s, idx) => ({
            chapterNumber: s.number,
            title: s.title,
            targetPages: Math.max(4, Math.ceil(targetPages / Math.max(1, updatedSections.length))),
            targetWords: Math.max(1500, s.wordCount || 1600),
            subtopicsCovered: [config.activeSubtopicTitle],
            isFinalSection: idx === updatedSections.length - 1,
          })),
          generatedAt: new Date().toISOString(),
        };

    const nowIso = new Date().toISOString();
    const prevVersion = existingSub?.documentVersion ?? 1;
    const prevSections = existingSub?.sections || [];
    const prevBpMd = existingSub?.blueprint?.blueprintMarkdown || '';
    const changedSectionNumbers = updatedSections
      .filter((uSec) => {
        const prevSec = prevSections.find((p) => p.number === uSec.number);
        return !prevSec || prevSec.markdown !== uSec.markdown || prevSec.title !== uSec.title;
      })
      .map((uSec) => uSec.number);
    const nextUserEdited = Array.from(
      new Set([...(existingSub?.userEditedSectionNumbers || []), ...changedSectionNumbers])
    ).sort((a, b) => a - b);
    const nextVersion = existingSub ? prevVersion + 1 : 1;
    const prevHash =
      existingSub?.documentContentHash ||
      computeDocumentContentHash({ blueprintMarkdown: prevBpMd, sections: prevSections });
    const nextHash = computeDocumentContentHash({
      blueprintMarkdown: updatedBlueprint.blueprintMarkdown,
      sections: updatedSections,
    });
    const nextVersionHistory = existingSub
      ? [
          ...(existingSub.versionHistory || []).filter((h) => h.version !== prevVersion),
          {
            version: prevVersion,
            savedAt: nowIso,
            reason: `สำรองก่อนผู้ใช้แก้ไขด้วยตนเองเป็น v${nextVersion}`,
            contentHash: prevHash,
            title: existingSub.blueprint?.title || title,
            blueprintMarkdown: prevBpMd,
            sections: prevSections.map((s) => ({ ...s })),
          },
        ].slice(-12)
      : undefined;

    const nextSubRec: SubtopicTextbookRecord = {
      subtopicIndex,
      subtopicTitle: config.activeSubtopicTitle,
      config,
      blueprint: updatedBlueprint,
      sections: updatedSections,
      updatedAt: nowIso,
      documentVersion: nextVersion,
      documentContentHash: nextHash,
      lockedSectionNumbers: existingSub?.lockedSectionNumbers,
      userEditedSectionNumbers: nextUserEdited,
      lastManualEditAt: nowIso,
      versionHistory: nextVersionHistory,
      instructorReviewHistory: existingSub?.instructorReviewHistory,
      latestReviewAt: existingSub?.latestReviewAt,
      latestReviewDocVersion: existingSub?.latestReviewDocVersion,
    };

    const nextWeekRecords: Record<number, WeekTextbookRecord> = {
      ...weekRecords,
      [weekIndex]: {
        ...existingWk,
        subtopicRecords: {
          ...existingWk.subtopicRecords,
          [subtopicIndex]: nextSubRec,
        },
        updatedAt: nowIso,
      },
    };
    setWeekRecords(nextWeekRecords);
    syncToParent(nextWeekRecords, weekIndex, subtopicIndex);
    setEditDraft(null);
    setSavedNotice(
      `บันทึกการแก้ไข "${config.activeSubtopicTitle}" เรียบร้อยแล้ว (v${nextVersion} · ป้องกันไม่ให้ AI เขียนทับส่วนที่แก้ไขเอง)`
    );
    setTimeout(() => setSavedNotice(null), 3500);
  };

  const handleToggleSectionLock = (sectionNumber: number) => {
    const existingWk = weekRecords[selectedWeekIndex] || currentWeekRecord;
    const existingSub = existingWk.subtopicRecords[safeActiveSubtopicIdx];
    if (!existingSub) return;
    const currentLocks = existingSub.lockedSectionNumbers || [];
    const nextLocks = currentLocks.includes(sectionNumber)
      ? currentLocks.filter((n) => n !== sectionNumber)
      : [...currentLocks, sectionNumber].sort((a, b) => a - b);
    const nextSub: SubtopicTextbookRecord = {
      ...existingSub,
      lockedSectionNumbers: nextLocks,
    };
    const nextWeekRecords: Record<number, WeekTextbookRecord> = {
      ...weekRecords,
      [selectedWeekIndex]: {
        ...existingWk,
        subtopicRecords: {
          ...existingWk.subtopicRecords,
          [safeActiveSubtopicIdx]: nextSub,
        },
      },
    };
    setWeekRecords(nextWeekRecords);
    syncToParent(nextWeekRecords, selectedWeekIndex, safeActiveSubtopicIdx);
  };

  const handleInstructorReviewDocUpdate = (updatedDoc: TextbookGeneratedData) => {
    const existingWk = weekRecords[selectedWeekIndex] || currentWeekRecord;
    const existingSub = existingWk.subtopicRecords[safeActiveSubtopicIdx];
    if (!existingSub) {
      onGenerateSuccess(updatedDoc);
      return;
    }
    const updatedSubFromDoc =
      updatedDoc.weekRecords?.[selectedWeekIndex]?.subtopicRecords?.[safeActiveSubtopicIdx];
    const nextSub: SubtopicTextbookRecord = {
      ...existingSub,
      ...(updatedSubFromDoc || {}),
      blueprint: updatedDoc.blueprint ?? updatedSubFromDoc?.blueprint ?? existingSub.blueprint,
      sections: updatedDoc.sections?.length ? updatedDoc.sections : existingSub.sections,
      updatedAt: new Date().toISOString(),
      documentVersion: updatedDoc.documentVersion ?? existingSub.documentVersion,
      documentContentHash: updatedDoc.documentContentHash ?? existingSub.documentContentHash,
      lockedSectionNumbers: updatedDoc.lockedSectionNumbers ?? existingSub.lockedSectionNumbers,
      userEditedSectionNumbers:
        updatedDoc.userEditedSectionNumbers ?? existingSub.userEditedSectionNumbers,
      lastManualEditAt: updatedDoc.lastManualEditAt ?? existingSub.lastManualEditAt,
      versionHistory: updatedDoc.versionHistory ?? existingSub.versionHistory,
      instructorReviewHistory:
        updatedDoc.instructorReviewHistory ?? existingSub.instructorReviewHistory,
      latestReviewAt: updatedDoc.latestReviewAt ?? existingSub.latestReviewAt,
      latestReviewDocVersion:
        updatedDoc.latestReviewDocVersion ?? existingSub.latestReviewDocVersion,
    };
    const nextWeekRecords: Record<number, WeekTextbookRecord> = {
      ...weekRecords,
      [selectedWeekIndex]: {
        ...existingWk,
        subtopicRecords: {
          ...existingWk.subtopicRecords,
          [safeActiveSubtopicIdx]: nextSub,
        },
        updatedAt: new Date().toISOString(),
      },
    };
    setWeekRecords(nextWeekRecords);
    syncToParent(nextWeekRecords, selectedWeekIndex, safeActiveSubtopicIdx);
  };

  const handleAddDraftSection = () => {
    if (!editDraft) return;
    const nextNum =
      editDraft.sections.reduce((max, s) => Math.max(max, s.number), 0) + 1;
    setEditDraft({
      ...editDraft,
      sections: [
        ...editDraft.sections,
        {
          number: nextNum,
          title: `ตอนที่ ${nextNum}: หัวข้อเพิ่มเติม`,
          markdown: `## ${nextNum}.1 เนื้อหาเพิ่มเติม\n\n`,
        },
      ],
    });
  };

  const handleRegenerateIllustration = async (
    sectionNumber: number,
    chapterTitle: string,
    req: FigureRegenerateRequest
  ) => {
    if (!activeRecord) return;
    const key = `${sectionNumber}:${req.figureId}`;
    setRegeneratingFigureKey(key);
    setErrorMessage(null);
    try {
      const currentSec = activeRecord.sections.find((s) => s.number === sectionNumber);
      const currentIll = currentSec?.illustrations?.find((ill) => ill.figureId === req.figureId);
      const prevLayoutMatch = currentIll?.svgMarkup?.match(/data-stage5-infographic\s*=\s*["']([^"']+)["']/i);
      const previousLayout = prevLayoutMatch?.[1] || undefined;

      const startPayload = await fetchApiJson<{ jobId: string }>(
        '/api/generate/textbook/illustration',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...req,
            courseLabel: activeRecord.config.courseLabel,
            weekLabel: activeRecord.config.weekLabel,
            subtopicTitle: activeRecord.subtopicTitle,
            chapterTitle,
            previousLayout,
          }),
        },
        `ไม่สามารถสร้างภาพที่ ${req.figureId} ใหม่ได้`
      );
      const updatedIll = await pollJob<TextbookIllustration>(startPayload.jobId);

      const updatedSections = activeRecord.sections.map((sec) => {
        if (sec.number !== sectionNumber) return sec;
        const existing = sec.illustrations || [];
        const hasExisting = existing.some((ill) => ill.figureId === updatedIll.figureId);
        return {
          ...sec,
          illustrations: hasExisting
            ? existing.map((ill) => (ill.figureId === updatedIll.figureId ? updatedIll : ill))
            : [...existing, updatedIll],
        };
      });

      const nextSubRecord: SubtopicTextbookRecord = {
        ...activeRecord,
        sections: updatedSections,
        updatedAt: new Date().toISOString(),
      };
      const nextWeekRecords: Record<number, WeekTextbookRecord> = {
        ...weekRecords,
        [selectedWeekIndex]: {
          ...currentWeekRecord,
          subtopicRecords: {
            ...currentWeekRecord.subtopicRecords,
            [safeActiveSubtopicIdx]: nextSubRecord,
          },
          updatedAt: new Date().toISOString(),
        },
      };
      setWeekRecords(nextWeekRecords);
      syncToParent(nextWeekRecords, selectedWeekIndex, safeActiveSubtopicIdx);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : `ไม่สามารถวาดภาพที่ ${req.figureId} ใหม่ได้`
      );
    } finally {
      setRegeneratingFigureKey(null);
    }
  };

  // Shared HTML builder for ALL generated weeks & subtopics (reused by Word .doc and Google Docs)
  const buildAllWeeksWordHtmlPayload = async (): Promise<{
    title: string;
    safeFileName: string;
    html: string;
    weekCount: number;
    subtopicCount: number;
  } | null> => {
    const allGeneratedWeeks = weeksList
      .map((w) => {
        const wRec = weekRecords[w.index];
        const subs = Object.values(wRec?.subtopicRecords || {})
          .filter((r) => r.blueprint || r.sections.length > 0)
          .sort((a, b) => a.subtopicIndex - b.subtopicIndex);
        return { weekMeta: w, weekRec: wRec, subRecords: subs };
      })
      .filter((item) => item.subRecords.length > 0);

    if (allGeneratedWeeks.length === 0) return null;

    const tocRows: string[] = [];
    let totalIncludedSubtopics = 0;
    allGeneratedWeeks.forEach(({ weekMeta, weekRec, subRecords }) => {
      subRecords.forEach((rec) => {
        totalIncludedSubtopics++;
        const pages = estimateA4PagesFromRecord(rec);
        const imgs = rec.sections.reduce((s, sec) => s + (sec.illustrations?.length || 0), 0);
        tocRows.push(
          `<tr>` +
            `<td>${escapeHtml(weekRec?.weekLabel || weekMeta.week)}</td>` +
            `<td>หัวข้อย่อยที่ ${rec.subtopicIndex + 1}: ${escapeHtml(rec.subtopicTitle)}</td>` +
            `<td style="text-align:right;">${rec.sections.length} ตอน</td>` +
            `<td style="text-align:right;">≈ ${pages} หน้า (${imgs} ภาพ)</td>` +
            `</tr>`
        );
      });
    });

    const coverAndTocHtml =
      `<section>` +
      `<div class="doc-cover" style="text-align:center; padding-top:36pt; padding-bottom:24pt; border-bottom:2px solid #0f172a;">` +
      `<div style="font-family:'Kanit', sans-serif; font-size:12pt; color:#475569; text-align:center;">เอกสารประกอบการสอนฉบับสมบูรณ์ครบทุกสัปดาห์ (มาตรฐาน มคอ. · A4 ฟอนต์ Kanit หัวข้อหลัก 14 pt · หัวข้อย่อย 12 pt · ตัวอ่าน 12 pt)</div>` +
      `<h1 style="font-family:'Kanit', sans-serif; font-size:14pt; font-weight:bold; text-align:center; margin-top:12pt;">${escapeHtml(courseDisplay)}</h1>` +
      `<p class="no-indent" style="font-family:'Kanit', sans-serif; font-size:12pt; color:#334155; text-align:center;">รวม ${allGeneratedWeeks.length} สัปดาห์ · ${courseStats.generatedSubtopics} หัวข้อย่อย · ประมาณ ${courseStats.totalPages} หน้า A4 · ${courseStats.totalImages} ภาพประกอบวิชาการ</p>` +
      `<p class="no-indent" style="font-family:'Kanit', sans-serif; font-size:12pt; color:#64748b; text-align:center;">เอกสารอ้างอิงหลัก: ${escapeHtml(tqfFileName)} และ ${escapeHtml(syllabusFileName)}</p>` +
      `</div>` +
      `<h2 style="margin-top:20pt;">สารบัญรวมเอกสารประกอบการสอนทั้งรายวิชา</h2>` +
      `<table><thead><tr><th>สัปดาห์</th><th>หัวข้อย่อยประจำสัปดาห์</th><th>จำนวนตอน</th><th>ปริมาณเนื้อหา</th></tr></thead><tbody>${tocRows.join('')}</tbody></table>` +
      `</section>`;

    const bodySections: string[] = [coverAndTocHtml];

    for (const { weekMeta, weekRec, subRecords } of allGeneratedWeeks) {
      const wkLabel = weekRec?.weekLabel || weekMeta.week;
      const wkTopic = weekRec?.mainTopic || weekMeta.mainTopic;
      for (const rec of subRecords) {
        if (!rec.blueprint) continue;
        const sortedSecs = [...rec.sections].sort((a, b) => a.number - b.number);
        const secHtmlParts: string[] = [];
        for (let sIdx = 0; sIdx < sortedSecs.length; sIdx++) {
          const sec = sortedSecs[sIdx];
          const secBody = await markdownWithIllustrationsToWordHtml(
            sec.markdown,
            sec.illustrations || [],
            { groundingSources: sec.groundingSources }
          );
          secHtmlParts.push(
            `<article${sIdx > 0 ? ' class="a4-section-break"' : ''}><h2>${escapeHtml(stripCloTagsFromHeading(sanitizeStage5ExportText(sec.title)))}</h2>${secBody}</article>`
          );
        }

        // Only continuous learner textbook content (Teaching Plan / OBE admin is exported separately!)
        const fallbackBody =
          secHtmlParts.length > 0
            ? secHtmlParts.join('\n')
            : await markdownWithIllustrationsToWordHtml(rec.blueprint.blueprintMarkdown, [], {
                keepPreChapterAdmin: true,
              });

        bodySections.push(
          `<section class="a4-section-break">` +
            `<header style="border-bottom:2px solid #0f172a; padding-bottom:10pt; margin-bottom:14pt;">` +
            `<div style="font-family:'Kanit', sans-serif; font-size:12pt; color:#1e3a8a; font-weight:bold; text-align:left;">${escapeHtml(wkLabel)} · ${escapeHtml(wkTopic)}</div>` +
            `<h1>${escapeHtml(stripCloTagsFromHeading(sanitizeStage5ExportText(rec.blueprint.title)))}</h1>` +
            `<p class="no-indent" style="font-family:'Kanit', sans-serif; font-size:12pt; font-weight:bold; color:#334155;">หัวข้อย่อยที่ ${rec.subtopicIndex + 1}: ${escapeHtml(rec.subtopicTitle)}</p>` +
            `</header>` +
            fallbackBody +
            `</section>`
        );
      }
    }

    const safeCourse = courseDisplay.replace(/[^\wก-๙-]+/g, '_').slice(0, 48) || 'course';
    const docTitle = `เอกสารประกอบการสอนทั้งหมดทุกสัปดาห์ - ${courseDisplay}`;
    const docHtml = wrapWordDocumentHtml(docTitle, bodySections.join('\n'));
    return {
      title: docTitle,
      safeFileName: `เอกสารประกอบการสอนทั้งหมดทุกสัปดาห์_${safeCourse}_A4.doc`,
      html: docHtml,
      weekCount: allGeneratedWeeks.length,
      subtopicCount: totalIncludedSubtopics,
    };
  };

  // Shared HTML builder for the ACTIVE subtopic (CLEAN LEARNER TEXTBOOK — starting directly at บทที่ 1, no OBE admin plan mixed in!)
  const buildActiveSubtopicWordHtmlPayload = async (): Promise<{
    title: string;
    safeFileName: string;
    html: string;
    expectedImages: number;
  } | null> => {
    if (!blueprint) return null;

    const sortedSections = [...sections].sort((a, b) => a.number - b.number);
    const secHtmlParts: string[] = [];
    let expectedImages = 0;
    for (let idx = 0; idx < sortedSections.length; idx++) {
      const sec = sortedSections[idx];
      expectedImages += sec.illustrations?.length || 0;
      const secBody = await markdownWithIllustrationsToWordHtml(
        sec.markdown,
        sec.illustrations || [],
        { groundingSources: sec.groundingSources }
      );
      secHtmlParts.push(
        `<article${idx > 0 ? ' class="a4-section-break"' : ''}><h2>${escapeHtml(stripCloTagsFromHeading(sanitizeStage5ExportText(sec.title)))}</h2>${secBody}</article>`
      );
    }

    const buildHtmlAutoTocBlock = (
      secList: TextbookSection[]
    ): string => {
      const tocEntries = buildStage5AutoTocEntries(secList);
      if (tocEntries.length < 2) return '';
      const itemsHtml = tocEntries
        .slice(0, 45)
        .map((entry) => {
          const isTop = entry.level <= 2;
          return `<li style="margin:${isTop ? '4pt 0 2pt 0' : '1.5pt 0 1.5pt 16pt'}; font-weight:${isTop ? '600' : '400'}; font-size:${isTop ? '12.5pt' : '11.5pt'}; color:${isTop ? '#0f172a' : '#334155'}; list-style:none;">${isTop ? '• ' : '– '}${escapeHtml(entry.title)}</li>`;
        })
        .join('');
      return (
        `<section style="margin:0 0 16pt 0; padding:12pt 14pt; background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px;">` +
        `<h2 style="margin:0 0 8pt 0; font-size:14pt; color:#0f172a; border-bottom:1px solid #cbd5e1; padding-bottom:4pt;">สารบัญ</h2>` +
        `<ul style="margin:0; padding:0;">${itemsHtml}</ul>` +
        `</section>`
      );
    };

    const contentHtml =
      secHtmlParts.length > 0
        ? `${buildHtmlAutoTocBlock(sortedSections)}${secHtmlParts.join('\n')}`
        : await markdownWithIllustrationsToWordHtml(blueprint.blueprintMarkdown, [], {
            keepPreChapterAdmin: true,
          });

    const cleanTitle = stripCloTagsFromHeading(sanitizeStage5ExportText(blueprint.title));
    const cleanSubtitle = stripCloTagsFromHeading(sanitizeStage5ExportText(blueprint.subtitle));
    const headerMetaLine = [
      `${blueprint.weekLabel} · หัวข้อย่อยที่ ${safeActiveSubtopicIdx + 1}`,
      cleanSubtitle,
    ]
      .filter(Boolean)
      .join('  |  ');
    const bodyHtml =
      `<header style="border-bottom:2px solid #0f172a; padding-bottom:8pt; margin-bottom:14pt; text-align:left;">` +
      `<h1 style="margin:0 0 4pt 0; font-size:17pt; line-height:1.3; color:#0f172a; text-align:left;">${escapeHtml(cleanTitle)}</h1>` +
      `<p class="no-indent" style="margin:0; font-family:'Kanit', sans-serif; font-size:11.5pt; color:#475569; text-align:left;">${escapeHtml(headerMetaLine)}</p>` +
      `</header>` +
      contentHtml;

    const weekLabelStr = activeConfig?.weekLabel || currentWeekRecord.weekLabel || `สัปดาห์ที่ ${selectedWeekIndex + 1}`;
    const safeWeek = weekLabelStr.replace(/[^\wก-๙-]+/g, '_');
    const docTitle = `${weekLabelStr} หัวข้อย่อยที่ ${safeActiveSubtopicIdx + 1} - ${cleanTitle}`;
    const docHtml = wrapWordDocumentHtml(docTitle, bodyHtml);
    return {
      title: docTitle,
      safeFileName: `เอกสารประกอบการสอน_${safeWeek}_หัวข้อย่อยที่_${safeActiveSubtopicIdx + 1}_A4.docx`,
      html: docHtml,
      expectedImages,
    };
  };

  // Dedicated HTML builder for the SEPARATED Teaching Plan & OBE Alignment Guide (Landscape A4 for instructors)
  const buildTeachingPlanHtmlPayload = async (): Promise<{
    title: string;
    safeFileName: string;
    html: string;
    planMarkdown: string;
  } | null> => {
    if (!blueprint) return null;
    const planMd = activeTeachingPlanMarkdown || blueprint.blueprintMarkdown;
    if (!planMd.trim()) return null;

    const planBody = await markdownWithIllustrationsToWordHtml(planMd, [], {
      keepPreChapterAdmin: true,
    });
    const weekLabelStr = activeConfig?.weekLabel || currentWeekRecord.weekLabel || `สัปดาห์ที่ ${selectedWeekIndex + 1}`;
    const safeWeek = weekLabelStr.replace(/[^\wก-๙-]+/g, '_');
    const cleanTitle = stripCloTagsFromHeading(sanitizeStage5ExportText(blueprint.title));
    const docTitle = `แผนบริหารการสอนและตาราง OBE (แนวนอน) - ${weekLabelStr} - ${cleanTitle}`;

    const headerMetaLine = [
      courseDisplay,
      `${weekLabelStr} · หัวข้อย่อยที่ ${safeActiveSubtopicIdx + 1}: ${blueprint.subtopicTitle}`,
    ]
      .filter(Boolean)
      .join('  |  ');

    const bodyHtml =
      `<header style="border-bottom:2px solid #0f172a; padding-bottom:8pt; margin-bottom:14pt; text-align:left;">` +
      `<h1 style="margin:0 0 4pt 0; font-size:17pt; line-height:1.3; color:#0f172a; text-align:left;">แผนบริหารการสอน 90 นาที และตารางเชื่อมโยง OBE: ${escapeHtml(cleanTitle)}</h1>` +
      `<p class="no-indent" style="margin:0; font-family:'Kanit', sans-serif; font-size:11.5pt; color:#475569; text-align:left;">${escapeHtml(headerMetaLine)}</p>` +
      `</header>` +
      planBody;

    return {
      title: docTitle,
      safeFileName: `แผนบริหารการสอน_OBE_${safeWeek}_หัวข้อย่อยที่_${safeActiveSubtopicIdx + 1}_แนวนอน.docx`,
      html: wrapWordDocumentHtml(docTitle, bodyHtml),
      planMarkdown: planMd,
    };
  };

  // Shared HTML builder merging Part 1, Part 2, Part 3 (and any additional parts 4+) into ONE clean learner textbook file
  const buildMergedPartsWordHtmlPayload = async (): Promise<{
    title: string;
    safeFileName: string;
    html: string;
    partCount: number;
    partLabels: string;
    expectedImages: number;
  } | null> => {
    if (!blueprint) return null;
    const sortedSections = [...sections].sort((a, b) => a.number - b.number);
    if (sortedSections.length === 0) return null;

    const secHtmlParts: string[] = [];
    let expectedImages = 0;
    for (let idx = 0; idx < sortedSections.length; idx++) {
      const sec = sortedSections[idx];
      expectedImages += sec.illustrations?.length || 0;
      const cleanSecTitle = stripCloTagsFromHeading(sanitizeStage5ExportText(sec.title));
      const hasPartPrefix = /^\s*ส่วนที่\s*\d+/i.test(cleanSecTitle);
      const headingText = hasPartPrefix
        ? cleanSecTitle
        : `ส่วนที่ ${sec.number}: ${cleanSecTitle}`;
      const secBody = await markdownWithIllustrationsToWordHtml(
        sec.markdown,
        sec.illustrations || [],
        { groundingSources: sec.groundingSources }
      );
      secHtmlParts.push(
        `<article${idx > 0 ? ' class="a4-section-break"' : ''}>` +
          `<h2>${escapeHtml(headingText)}</h2>` +
          secBody +
          `</article>`
      );
    }

    const partLabels = sortedSections.map((s) => `ส่วนที่ ${s.number}`).join(', ');
    const weekLabelStr =
      activeConfig?.weekLabel || currentWeekRecord.weekLabel || `สัปดาห์ที่ ${selectedWeekIndex + 1}`;
    const safeWeek = weekLabelStr.replace(/[^\wก-๙-]+/g, '_');
    const cleanBpTitle = stripCloTagsFromHeading(sanitizeStage5ExportText(blueprint.title));
    const cleanBpSubtitle = stripCloTagsFromHeading(sanitizeStage5ExportText(blueprint.subtitle));
    const tocEntries = buildStage5AutoTocEntries(sortedSections);
    const tocHtml =
      tocEntries.length >= 2
        ? `<section style="margin:0 0 16pt 0; padding:12pt 14pt; background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px;">` +
          `<h2 style="margin:0 0 8pt 0; font-size:16pt; color:#0f172a; border-bottom:1px solid #cbd5e1; padding-bottom:4pt;">สารบัญ</h2>` +
          `<ul style="margin:0; padding:0;">${tocEntries
            .slice(0, 45)
            .map((entry) => {
              const isTop = entry.level <= 2;
              return `<li style="margin:${isTop ? '4pt 0 2pt 0' : '1.5pt 0 1.5pt 16pt'}; font-weight:${isTop ? '600' : '400'}; font-size:${isTop ? '14pt' : '13pt'}; color:${isTop ? '#0f172a' : '#334155'}; list-style:none;">${isTop ? '• ' : '– '}${escapeHtml(entry.title)}</li>`;
            })
            .join('')}</ul></section>`
        : '';

    const mergedMetaLine = [
      `${weekLabelStr} · หัวข้อย่อยที่ ${safeActiveSubtopicIdx + 1} (${partLabels})`,
      cleanBpSubtitle,
    ]
      .filter(Boolean)
      .join('  |  ');

    const bodyHtml =
      `<header style="border-bottom:2px solid #0f172a; padding-bottom:8pt; margin-bottom:14pt; text-align:left;">` +
      `<h1 style="margin:0 0 4pt 0; font-size:18pt; line-height:1.3; color:#0f172a; text-align:left;">${escapeHtml(cleanBpTitle)}</h1>` +
      `<p class="no-indent" style="margin:0; font-family:'Kanit', sans-serif; font-size:13pt; color:#475569; text-align:left;">${escapeHtml(mergedMetaLine)}</p>` +
      `</header>` +
      tocHtml +
      secHtmlParts.join('\n');

    const docTitle = `${weekLabelStr} - ${cleanBpTitle} (รวมครบ ${sortedSections.length} ส่วน)`;
    const docHtml = wrapWordDocumentHtml(docTitle, bodyHtml);
    return {
      title: docTitle,
      safeFileName: `เอกสารประกอบการสอน_${safeWeek}_รวมครบ_${sortedSections.length}_ส่วน_A4.docx`,
      html: docHtml,
      partCount: sortedSections.length,
      partLabels,
      expectedImages,
    };
  };

  // Helper: build clean OOXML .docx for a single subtopic record (used for weekly Google Drive batch save)
  const buildStage5DocxForSubtopicRecord = async (
    weekMeta: { index: number; week: string; mainTopic: string },
    weekRec: WeekTextbookRecord,
    rec: SubtopicTextbookRecord
  ): Promise<{
    title: string;
    docxBlob: Blob;
    totalIllustrations: number;
  } | null> => {
    if (!rec.blueprint) return null;
    const sortedSections = [...rec.sections].sort((a, b) => a.number - b.number);
    let totalIllustrations = 0;
    const docxSections: Stage5DocxSectionInput[] = [];

    if (sortedSections.length > 0) {
      sortedSections.forEach((sec, idx) => {
        const secIllustrations = sec.illustrations || [];
        totalIllustrations += secIllustrations.length;
        docxSections.push({
          heading: stripCloTagsFromHeading(sanitizeStage5ExportText(sec.title)),
          markdown: sanitizeStage5ExportText(sec.markdown),
          illustrations: secIllustrations,
          groundingSources: sec.groundingSources,
          pageBreakBefore: idx > 0,
        });
      });
    } else {
      docxSections.push({
        heading: 'โครงร่างเอกสารประกอบการสอน',
        markdown: sanitizeStage5ExportText(rec.blueprint.blueprintMarkdown),
        illustrations: [],
        keepPreChapterAdmin: true,
        pageBreakBefore: false,
      });
    }

    const weekLabelStr =
      rec.config?.weekLabel || weekRec.weekLabel || weekMeta.week || `สัปดาห์ที่ ${weekMeta.index + 1}`;
    const cleanBpTitle = stripCloTagsFromHeading(sanitizeStage5ExportText(rec.blueprint.title));
    const cleanBpSubtitle = stripCloTagsFromHeading(sanitizeStage5ExportText(rec.blueprint.subtitle));
    const docTitle = `${weekLabelStr} หัวข้อย่อยที่ ${rec.subtopicIndex + 1} - ${cleanBpTitle}`;

    const docxBlob = await buildStage5DocxBlob({
      title: cleanBpTitle,
      subtitle: cleanBpSubtitle || undefined,
      metaLines: [`${rec.blueprint.weekLabel || weekLabelStr} · หัวข้อย่อยที่ ${rec.subtopicIndex + 1}`],
      sections: docxSections,
    });

    return { title: docTitle, docxBlob, totalIllustrations };
  };

  // Native OOXML .docx builder for Google Docs upload (CLEAN LEARNER TEXTBOOK ONLY — Teaching Plan separated!)
  const buildStage5DocxForMode = async (
    mode: 'all' | 'active' | 'merged-parts'
  ): Promise<{
    title: string;
    docxBlob: Blob;
    totalIllustrations: number;
  } | null> => {
    if (mode === 'all') {
      const allGeneratedWeeks = weeksList
        .map((w) => {
          const wRec = weekRecords[w.index];
          const subs = Object.values(wRec?.subtopicRecords || {})
            .filter((r) => r.blueprint || r.sections.length > 0)
            .sort((a, b) => a.subtopicIndex - b.subtopicIndex);
          return { weekMeta: w, weekRec: wRec, subRecords: subs };
        })
        .filter((item) => item.subRecords.length > 0);

      if (allGeneratedWeeks.length === 0) return null;

      const tocRows: NonNullable<Stage5DocxBuildInput['tocRows']> = [];
      const docxSections: Stage5DocxSectionInput[] = [];
      let totalIllustrations = 0;

      for (const { weekMeta, weekRec, subRecords } of allGeneratedWeeks) {
        const wkLabel = weekRec?.weekLabel || weekMeta.week;
        const wkTopic = weekRec?.mainTopic || weekMeta.mainTopic;
        for (const rec of subRecords) {
          if (!rec.blueprint) continue;
          const pages = estimateA4PagesFromRecord(rec);
          const imgs = rec.sections.reduce((s, sec) => s + (sec.illustrations?.length || 0), 0);
          totalIllustrations += imgs;
          tocRows.push({
            week: wkLabel,
            subtopic: `หัวข้อย่อยที่ ${rec.subtopicIndex + 1}: ${rec.subtopicTitle}`,
            parts: `${rec.sections.length} ตอน`,
            summary: `≈ ${pages} หน้า (${imgs} ภาพ)`,
          });

          const sortedRecSections = [...rec.sections].sort((a, b) => a.number - b.number);
          if (sortedRecSections.length > 0) {
            sortedRecSections.forEach((sec, sIdx) => {
              docxSections.push({
                heading: stripCloTagsFromHeading(sanitizeStage5ExportText(sec.title)),
                subHeading:
                  sIdx === 0
                    ? `${wkLabel} · ${wkTopic} · หัวข้อย่อยที่ ${rec.subtopicIndex + 1}: ${rec.subtopicTitle}`
                    : undefined,
                markdown: sanitizeStage5ExportText(sec.markdown),
                illustrations: sec.illustrations || [],
                groundingSources: sec.groundingSources,
                pageBreakBefore: true,
              });
            });
          } else {
            docxSections.push({
              heading: stripCloTagsFromHeading(sanitizeStage5ExportText(rec.blueprint.title)),
              subHeading: `${wkLabel} · ${wkTopic} · หัวข้อย่อยที่ ${rec.subtopicIndex + 1}: ${rec.subtopicTitle}`,
              markdown: sanitizeStage5ExportText(rec.blueprint.blueprintMarkdown),
              illustrations: [],
              keepPreChapterAdmin: true,
              pageBreakBefore: true,
            });
          }
        }
      }

      const docTitle = `เอกสารประกอบการสอนทั้งหมดทุกสัปดาห์ - ${courseDisplay}`;
      const docxBlob = await buildStage5DocxBlob({
        title: courseDisplay,
        subtitle: 'เอกสารประกอบการสอนฉบับสมบูรณ์ครบทุกสัปดาห์ (A4 ฟอนต์ Kanit)',
        metaLines: [
          `รวม ${allGeneratedWeeks.length} สัปดาห์ · ${courseStats.generatedSubtopics} หัวข้อย่อย · ประมาณ ${courseStats.totalPages} หน้า A4 · ${courseStats.totalImages} ภาพประกอบวิชาการ`,
        ],
        tocRows,
        sections: docxSections,
      });

      return { title: docTitle, docxBlob, totalIllustrations };
    }

    if (mode === 'merged-parts') {
      if (!blueprint) return null;
      const sortedSections = [...sections].sort((a, b) => a.number - b.number);
      if (sortedSections.length === 0) return null;

      const partLabels = sortedSections.map((s) => `ส่วนที่ ${s.number}`).join(', ');
      const weekLabelStr =
        activeConfig?.weekLabel || currentWeekRecord.weekLabel || `สัปดาห์ที่ ${selectedWeekIndex + 1}`;
      const cleanBpTitle = stripCloTagsFromHeading(sanitizeStage5ExportText(blueprint.title));
      const cleanBpSubtitle = stripCloTagsFromHeading(sanitizeStage5ExportText(blueprint.subtitle));

      let totalIllustrations = 0;
      const docxSections: Stage5DocxSectionInput[] = sortedSections.map((sec, idx) => {
        const cleanSecTitle = stripCloTagsFromHeading(sanitizeStage5ExportText(sec.title));
        const hasPartPrefix = /^\s*ส่วนที่\s*\d+/i.test(cleanSecTitle);
        const headingText = hasPartPrefix ? cleanSecTitle : `ส่วนที่ ${sec.number}: ${cleanSecTitle}`;
        const secIllustrations = sec.illustrations || [];
        totalIllustrations += secIllustrations.length;
        return {
          heading: headingText,
          markdown: sanitizeStage5ExportText(sec.markdown),
          illustrations: secIllustrations,
          groundingSources: sec.groundingSources,
          pageBreakBefore: idx > 0,
        };
      });

      const docTitle = `${weekLabelStr} - ${cleanBpTitle} (รวมครบ ${sortedSections.length} ส่วน)`;
      const docxBlob = await buildStage5DocxBlob({
        title: cleanBpTitle,
        subtitle: cleanBpSubtitle || undefined,
        metaLines: [
          `${weekLabelStr} · หัวข้อย่อยที่ ${safeActiveSubtopicIdx + 1} · เอกสารประกอบการสอนฉบับสมบูรณ์ (${partLabels})`,
        ],
        sections: docxSections,
      });

      return { title: docTitle, docxBlob, totalIllustrations };
    }

    // mode === 'active' (Clean continuous learner textbook starting from บทที่ 1)
    if (!blueprint) return null;
    const sortedSections = [...sections].sort((a, b) => a.number - b.number);
    let totalIllustrations = 0;
    const docxSections: Stage5DocxSectionInput[] = [];

    if (sortedSections.length > 0) {
      sortedSections.forEach((sec, idx) => {
        const secIllustrations = sec.illustrations || [];
        totalIllustrations += secIllustrations.length;
        docxSections.push({
          heading: stripCloTagsFromHeading(sanitizeStage5ExportText(sec.title)),
          markdown: sanitizeStage5ExportText(sec.markdown),
          illustrations: secIllustrations,
          groundingSources: sec.groundingSources,
          pageBreakBefore: idx > 0,
        });
      });
    } else {
      docxSections.push({
        heading: 'โครงร่างเอกสารประกอบการสอน',
        markdown: sanitizeStage5ExportText(blueprint.blueprintMarkdown),
        illustrations: [],
        keepPreChapterAdmin: true,
        pageBreakBefore: false,
      });
    }

    const weekLabelStr =
      activeConfig?.weekLabel || currentWeekRecord.weekLabel || `สัปดาห์ที่ ${selectedWeekIndex + 1}`;
    const cleanBpTitle = stripCloTagsFromHeading(sanitizeStage5ExportText(blueprint.title));
    const cleanBpSubtitle = stripCloTagsFromHeading(sanitizeStage5ExportText(blueprint.subtitle));
    const docTitle = `${weekLabelStr} หัวข้อย่อยที่ ${safeActiveSubtopicIdx + 1} - ${cleanBpTitle}`;

    const docxBlob = await buildStage5DocxBlob({
      title: cleanBpTitle,
      subtitle: cleanBpSubtitle || undefined,
      metaLines: [`${blueprint.weekLabel || weekLabelStr} · หัวข้อย่อยที่ ${safeActiveSubtopicIdx + 1}`],
      sections: docxSections,
    });

    return { title: docTitle, docxBlob, totalIllustrations };
  };

  // DOWNLOAD 1: ALL WEEKS & ALL SUBTOPICS COMBINED (Native OOXML .docx with embedded PNG illustrations, tables & TOC)
  const handleDownloadAllDocumentsWordA4 = async () => {
    if (courseStats.generatedSubtopics === 0) return;

    setErrorMessage(null);
    setBusyMode('exporting');
    setStageMessage('กำลังสร้างไฟล์ Word มาตรฐาน (.docx) พร้อมฝังภาพประกอบและตารางทุกสัปดาห์...');
    try {
      const docxPayload = await buildStage5DocxForMode('all');
      if (!docxPayload) return;
      const safeCourse = courseDisplay.replace(/[^\wก-๙-]+/g, '_').slice(0, 48) || 'course';
      const fileName = `เอกสารประกอบการสอนทั้งหมดทุกสัปดาห์_${safeCourse}_A4.docx`;
      triggerBlobDownload(docxPayload.docxBlob, fileName);
      const verified = await verifyStage5ExportedBlob({
        blob: docxPayload.docxBlob,
        format: 'docx',
        fileName,
        expectedImages: docxPayload.totalIllustrations,
      });
      setLastExportVerification(verified);
      setSavedNotice(
        `บันทึกและตรวจสอบไฟล์ Word "${fileName}" เรียบร้อยแล้ว (ฝังภาพประกอบครบ ${verified.embeddedImages} ภาพ)`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'ไม่สามารถสร้างไฟล์ Word (.docx) ได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setBusyMode('idle');
    }
  };

  // DOWNLOAD 1B: ALL WEEKS & ALL SUBTOPICS COMBINED (.pdf A4 with embedded PNG illustrations + Post-Export Verification)
  const handleDownloadAllDocumentsPdfA4 = async () => {
    if (courseStats.generatedSubtopics === 0) return;

    setErrorMessage(null);
    setSavedNotice(null);
    setBusyMode('exporting');
    setStageMessage('กำลังรวบรวมเอกสารทุกสัปดาห์และภาพประกอบทั้งหมดเพื่อสร้างไฟล์ PDF (.pdf)...');
    try {
      const payload = await buildAllWeeksWordHtmlPayload();
      if (!payload) return;
      const pdfFileName = payload.safeFileName.replace(/\.docx?$/i, '.pdf');
      const pdfRes = await exportStage5HtmlToPdf({
        html: payload.html,
        fileName: pdfFileName,
        onProgress: (msg) => setStageMessage(msg),
      });
      const verified = await verifyStage5ExportedBlob({
        blob: pdfRes.blob,
        format: 'pdf',
        fileName: pdfRes.fileName,
        expectedImages: courseStats.totalImages,
        pdfPageCount: pdfRes.pageCount,
        pdfEmbeddedImages: pdfRes.embeddedImageCount,
      });
      setLastExportVerification(verified);
      setSavedNotice(
        `บันทึกและตรวจสอบไฟล์ PDF "${pdfRes.fileName}" เรียบร้อยแล้ว (${pdfRes.pageCount} หน้า A4 · ภาพประกอบ ${pdfRes.embeddedImageCount} ภาพ)`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'ไม่สามารถบันทึกไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setBusyMode('idle');
    }
  };

  // DOWNLOAD 2: ALL WEEKS COMBINED (.md)
  const handleDownloadAllDocumentsMarkdown = () => {
    const md = buildAllWeeksMarkdown(weekRecords);
    if (!md) return;
    const safeCourse = courseDisplay.replace(/[^\wก-๙-]+/g, '_').slice(0, 48) || 'course';
    downloadTextFile(md, `เอกสารคำสอนทั้งหมดทุกสัปดาห์_${safeCourse}.md`, 'text/markdown;charset=utf-8');
  };

  // DOWNLOAD 3: Active Subtopic Only (Native OOXML .docx with embedded PNG illustrations, tables & Auto TOC)
  const handleDownloadActiveWordA4 = async () => {
    if (!blueprint) return;
    setErrorMessage(null);
    setBusyMode('exporting');
    setStageMessage('กำลังสร้างไฟล์ Word มาตรฐาน (.docx) พร้อมฝังภาพประกอบ ตาราง และสารบัญอัตโนมัติ...');
    try {
      const docxPayload = await buildStage5DocxForMode('active');
      if (!docxPayload) return;
      const weekLabelStr =
        activeConfig?.weekLabel || currentWeekRecord.weekLabel || `สัปดาห์ที่ ${selectedWeekIndex + 1}`;
      const safeWeek = weekLabelStr.replace(/[^\wก-๙-]+/g, '_');
      const fileName = `เอกสารประกอบการสอน_${safeWeek}_หัวข้อย่อยที่_${safeActiveSubtopicIdx + 1}_A4.docx`;
      triggerBlobDownload(docxPayload.docxBlob, fileName);
      const verified = await verifyStage5ExportedBlob({
        blob: docxPayload.docxBlob,
        format: 'docx',
        fileName,
        expectedImages: docxPayload.totalIllustrations,
      });
      setLastExportVerification(verified);
      setSavedNotice(
        `บันทึกและตรวจสอบไฟล์ Word "${fileName}" เรียบร้อยแล้ว (ฝังภาพประกอบครบ ${verified.embeddedImages} ภาพ)`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'ไม่สามารถสร้างไฟล์ Word (.docx) ได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setBusyMode('idle');
    }
  };

  // DOWNLOAD 3B: Active Subtopic Only (.pdf A4 with embedded PNG illustrations + Auto TOC + Post-Export Verification)
  const handleDownloadActivePdfA4 = async () => {
    if (!blueprint) return;
    setErrorMessage(null);
    setSavedNotice(null);
    setBusyMode('exporting');
    setStageMessage('กำลังสร้างไฟล์ PDF (.pdf) พร้อมสารบัญและภาพประกอบทั้งหมดของหัวข้อย่อยนี้...');
    try {
      const payload = await buildActiveSubtopicWordHtmlPayload();
      if (!payload) return;
      const pdfFileName = payload.safeFileName.replace(/\.docx?$/i, '.pdf');
      const pdfRes = await exportStage5HtmlToPdf({
        html: payload.html,
        fileName: pdfFileName,
        onProgress: (msg) => setStageMessage(msg),
      });
      const verified = await verifyStage5ExportedBlob({
        blob: pdfRes.blob,
        format: 'pdf',
        fileName: pdfRes.fileName,
        expectedImages: payload.expectedImages,
        pdfPageCount: pdfRes.pageCount,
        pdfEmbeddedImages: pdfRes.embeddedImageCount,
      });
      setLastExportVerification(verified);
      setSavedNotice(
        `บันทึกและตรวจสอบไฟล์ PDF "${pdfRes.fileName}" เรียบร้อยแล้ว (${pdfRes.pageCount} หน้า A4 · ภาพประกอบ ${pdfRes.embeddedImageCount} ภาพ)`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'ไม่สามารถบันทึกไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setBusyMode('idle');
    }
  };

  // DOWNLOAD 3C: Merged Parts (.pdf A4 with embedded PNG illustrations + Auto TOC + Post-Export Verification)
  const handleDownloadMergedPartsPdfA4 = async () => {
    if (!blueprint || sections.length === 0) return;
    setErrorMessage(null);
    setSavedNotice(null);
    setBusyMode('exporting');
    setStageMessage(`กำลังรวมเนื้อหาทั้ง ${sections.length} ส่วนและภาพประกอบทั้งหมดเพื่อสร้างไฟล์ PDF (.pdf)...`);
    try {
      const payload = await buildMergedPartsWordHtmlPayload();
      if (!payload) return;
      const pdfFileName = payload.safeFileName.replace(/\.docx?$/i, '.pdf');
      const pdfRes = await exportStage5HtmlToPdf({
        html: payload.html,
        fileName: pdfFileName,
        onProgress: (msg) => setStageMessage(msg),
      });
      const verified = await verifyStage5ExportedBlob({
        blob: pdfRes.blob,
        format: 'pdf',
        fileName: pdfRes.fileName,
        expectedImages: payload.expectedImages,
        pdfPageCount: pdfRes.pageCount,
        pdfEmbeddedImages: pdfRes.embeddedImageCount,
      });
      setLastExportVerification(verified);
      setSavedNotice(
        `บันทึกและตรวจสอบไฟล์ PDF "${pdfRes.fileName}" เรียบร้อยแล้ว (${pdfRes.pageCount} หน้า A4 · ภาพประกอบ ${pdfRes.embeddedImageCount} ภาพ)`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'ไม่สามารถบันทึกไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setBusyMode('idle');
    }
  };

  // DOWNLOAD 3D: SEPARATED Teaching Management Plan & OBE Alignment Table (Landscape A4 PDF or Native .docx)
  const handleDownloadTeachingPlanSeparate = async (format: 'pdf' | 'doc') => {
    if (!blueprint) return;
    setErrorMessage(null);
    setSavedNotice(null);
    setBusyMode('exporting');
    setStageMessage(
      format === 'pdf'
        ? 'กำลังสร้างไฟล์ PDF แนวนอน (Landscape) แผนบริหารการสอนและตาราง OBE...'
        : 'กำลังสร้างไฟล์ Word (.docx แนวนอน) แผนบริหารการสอนและตาราง OBE...'
    );
    try {
      const payload = await buildTeachingPlanHtmlPayload();
      if (!payload) return;
      if (format === 'pdf') {
        const pdfFileName = payload.safeFileName.replace(/\.docx?$/i, '.pdf');
        const pdfRes = await exportStage5HtmlToPdf({
          html: payload.html,
          fileName: pdfFileName,
          orientation: 'landscape',
          onProgress: (msg) => setStageMessage(msg),
        });
        const verified = await verifyStage5ExportedBlob({
          blob: pdfRes.blob,
          format: 'pdf',
          fileName: pdfRes.fileName,
          expectedImages: 0,
          pdfPageCount: pdfRes.pageCount,
          pdfEmbeddedImages: 0,
        });
        setLastExportVerification(verified);
        setSavedNotice(
          `บันทึกแผนบริหารการสอนแนวนอน "${pdfRes.fileName}" เรียบร้อยแล้ว (${pdfRes.pageCount} หน้า A4 แนวนอน)`
        );
      } else {
        const weekLabelStr =
          activeConfig?.weekLabel || currentWeekRecord.weekLabel || `สัปดาห์ที่ ${selectedWeekIndex + 1}`;
        const cleanTitle = stripCloTagsFromHeading(sanitizeStage5ExportText(blueprint.title));
        const docxBlob = await buildStage5DocxBlob({
          title: `แผนบริหารการสอน 90 นาที และตารางเชื่อมโยง OBE: ${cleanTitle}`,
          subtitle: `${courseDisplay} · ${weekLabelStr} · หัวข้อย่อยที่ ${safeActiveSubtopicIdx + 1}`,
          orientation: 'landscape',
          fontScale: 'large',
          includeAutoToc: false,
          sections: [
            {
              markdown: payload.planMarkdown,
              keepPreChapterAdmin: true,
              pageBreakBefore: false,
            },
          ],
        });
        triggerBlobDownload(docxBlob, payload.safeFileName);
        const verified = await verifyStage5ExportedBlob({
          blob: docxBlob,
          format: 'docx',
          fileName: payload.safeFileName,
          expectedImages: 0,
        });
        setLastExportVerification(verified);
        setSavedNotice(
          `บันทึกแผนบริหารการสอนแนวนอน "${payload.safeFileName}" (.docx) เรียบร้อยแล้ว`
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'ไม่สามารถส่งออกแผนบริหารการสอนได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setBusyMode('idle');
    }
  };

  // DOWNLOAD 4: Active Subtopic (.md)
  const handleDownloadActiveMarkdown = () => {
    if (!blueprint || !activeConfig) return;
    const md = buildSubtopicMarkdown(blueprint, activeConfig, sections);
    const safeWeek = (activeConfig.weekLabel || `week_${selectedWeekIndex + 1}`).replace(
      /[^\wก-๙-]+/g,
      '_'
    );
    downloadTextFile(
      md,
      `ตำราคำสอน_${safeWeek}_หัวข้อย่อยที่_${safeActiveSubtopicIdx + 1}.md`,
      'text/markdown;charset=utf-8'
    );
  };

  const handleCopyActive = async () => {
    if (!blueprint || !activeConfig) return;
    await navigator.clipboard.writeText(buildSubtopicMarkdown(blueprint, activeConfig, sections));
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 1800);
  };

  // GOOGLE DRIVE -> GOOGLE DOCS EXPORT HANDLERS
  const resolvedDriveFolderId = useMemo(
    () => extractDriveFolderId(driveFolderInput),
    [driveFolderInput]
  );

  const handleSignInGoogle = async (forceConsent = false): Promise<string | null> => {
    setErrorMessage(null);
    setIsSigningInGoogle(true);
    try {
      const { profile, accessToken } = await signInWithGoogleDrive(forceConsent);
      setGoogleUser(profile);
      setHasGoogleToken(true);
      return accessToken;
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'ไม่สามารถลงชื่อเข้าใช้ Google Drive ได้'
      );
      return null;
    } finally {
      setIsSigningInGoogle(false);
    }
  };

  const handleSignOutGoogle = async () => {
    setErrorMessage(null);
    try {
      await signOutGoogleDrive();
      setGoogleUser(null);
      setHasGoogleToken(false);
      setPendingDriveUpload(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'ไม่สามารถออกจากระบบ Google ได้');
    }
  };

  const handleRequestSendToGoogleDocs = async (
    mode: 'all' | 'active' | 'merged-parts' | 'all-completed-weeks'
  ) => {
    setErrorMessage(null);
    if (mode === 'all-completed-weeks' && completedWeeksForDrive.length === 0) {
      setErrorMessage(
        'ยังไม่มีสัปดาห์ที่สร้างเนื้อหาครบทุกหัวข้อย่อย กรุณาสร้างเนื้อหาให้ครบอย่างน้อย 1 สัปดาห์ก่อนบันทึกไปที่ Google Drive'
      );
      return;
    }
    if (mode === 'all' && courseStats.generatedSubtopics === 0) {
      setErrorMessage('ยังไม่มีเนื้อหาตำราที่สร้างไว้ กรุณาสร้างเอกสารอย่างน้อย 1 หัวข้อย่อยก่อนส่งไป Google Docs');
      return;
    }
    if ((mode === 'active' || mode === 'merged-parts') && !blueprint) {
      setErrorMessage('หัวข้อย่อยนี้ยังไม่มีเนื้อหา กรุณาสร้างเนื้อหาก่อนส่งไป Google Docs');
      return;
    }
    if (mode === 'merged-parts' && sections.length === 0) {
      setErrorMessage('ยังไม่มีเนื้อหาส่วนที่เขียนเสร็จในตาราง กรุณาเขียนอย่างน้อย 1 ส่วนก่อนส่งไป Google Docs');
      return;
    }

    // Ensure valid in-memory OAuth access token before opening confirmation dialog
    let token = getCachedGoogleAccessToken();
    if (!token) {
      token = await handleSignInGoogle(false);
      if (!token) return;
    }

    const folderId = resolvedDriveFolderId || DEFAULT_DRIVE_FOLDER_ID;
    const sortedParts = [...sections].sort((a, b) => a.number - b.number);
    const partLabelsText = sortedParts.map((s) => `ส่วนที่ ${s.number}`).join(', ');
    const weekLabelStr = activeConfig?.weekLabel || currentWeekRecord.weekLabel;

    if (mode === 'all-completed-weeks') {
      const totalFiles = completedWeeksForDrive.reduce((s, item) => s + item.subRecords.length, 0);
      const totalPages = completedWeeksForDrive.reduce((s, item) => s + item.totalPages, 0);
      const totalImgs = completedWeeksForDrive.reduce((s, item) => s + item.totalImages, 0);
      const weekFoldersPreview = completedWeeksForDrive
        .map((item) => `สัปดาห์ที่ ${item.weekNumber} (${item.weekFolderName})`)
        .join(', ');

      setPendingDriveUpload({
        mode: 'all-completed-weeks',
        title: `บันทึกเนื้อหาที่ทำครบ ${completedWeeksForDrive.length} สัปดาห์ (${totalFiles} ไฟล์แยกตามโฟลเดอร์รายสัปดาห์)`,
        folderId,
        saveToMyDriveRoot: false,
        completedWeekNumbers: completedWeeksForDrive.map((item) => item.weekNumber),
        summaryText: `เนื้อหาที่ทำครบแล้ว ${completedWeeksForDrive.length}/${courseStats.totalWeeks} สัปดาห์ · รวม ${totalFiles} หัวข้อย่อย (≈ ${totalPages} หน้า A4 · ${totalImgs} ภาพประกอบ) — แยกเก็บอัตโนมัติในโฟลเดอร์: ${weekFoldersPreview}`,
      });
      return;
    }

    const defaultTitle =
      mode === 'all'
        ? `เอกสารคำสอนทั้งหมดทุกสัปดาห์ - ${courseDisplay}`
        : mode === 'merged-parts'
          ? `${weekLabelStr} - ${blueprint?.title || activeSubtopicTitle} (รวมครบ ${sortedParts.length} ส่วน)`
          : `${weekLabelStr} หัวข้อย่อยที่ ${safeActiveSubtopicIdx + 1} - ${blueprint?.title || activeSubtopicTitle}`;

    const summaryText =
      mode === 'all'
        ? `เอกสารคำสอนรวม ${courseStats.startedWeeks} สัปดาห์ · ${courseStats.generatedSubtopics} หัวข้อย่อย (ประมาณ ${courseStats.totalPages} หน้า A4 · ${courseStats.totalImages} ภาพประกอบ)`
        : mode === 'merged-parts'
          ? `รวมเนื้อหาตามตารางครบทั้ง ${sortedParts.length} ส่วน (${partLabelsText}) เป็นเอกสาร Google Docs ไฟล์เดียว · ≈ ${estimatedPagesDisplay} หน้า A4 · ${totalIllustrationsActive} ภาพประกอบ`
          : `${currentWeekRecord.weekLabel} · หัวข้อย่อยที่ ${safeActiveSubtopicIdx + 1}: ${activeSubtopicTitle} (${sections.length} ตอน · ${totalIllustrationsActive} ภาพประกอบ)`;

    setPendingDriveUpload({
      mode,
      title: defaultTitle,
      folderId,
      saveToMyDriveRoot: false,
      summaryText,
    });
  };

  const handleConfirmSendToGoogleDocs = async () => {
    if (!pendingDriveUpload) return;

    const uploadRequest = { ...pendingDriveUpload };
    let accessToken = getCachedGoogleAccessToken();
    if (!accessToken) {
      accessToken = await handleSignInGoogle(false);
      if (!accessToken) return;
    }

    setPendingDriveUpload(null);
    setErrorMessage(null);
    setSavedNotice(null);
    setBusyMode('uploading-gdrive');

    // Batch-save ALL completed weeks organized into week01, week02, ... folders on Google Drive
    if (uploadRequest.mode === 'all-completed-weeks') {
      stopRequestedRef.current = false;
      setBatchProgressText('');
      setBatchProgressPercent(0);
      setBatchFailedWeeks([]);

      const targetWeeks = completedWeeksForDrive;
      const totalFiles = targetWeeks.reduce((sum, item) => sum + item.subRecords.length, 0);
      if (targetWeeks.length === 0 || totalFiles === 0) {
        setBusyMode('idle');
        setErrorMessage('ไม่พบสัปดาห์ที่ทำเนื้อหาครบสำหรับบันทึกไปที่ Google Drive');
        return;
      }

      const rootTargetFolderId =
        uploadRequest.folderId || sharedDriveRootFolderId || DEFAULT_DRIVE_FOLDER_ID;
      let nextDocs = [...uploadedGoogleDocs];
      let savedFilesCount = 0;
      let savedImagesCount = 0;
      const savedWeekLabels: string[] = [];
      const failedItems: string[] = [];
      let processedFiles = 0;

      try {
        for (let wIdx = 0; wIdx < targetWeeks.length; wIdx++) {
          if (stopRequestedRef.current) break;
          const wkItem = targetWeeks[wIdx];
          let targetFolderId: string | null = null;
          let targetFolderPath = 'My Drive';

          if (!uploadRequest.saveToMyDriveRoot) {
            setStageMessage(
              `กำลังเตรียมโฟลเดอร์ Google Drive สำหรับสัปดาห์ที่ ${wkItem.weekNumber} (${wkItem.weekFolderName})...`
            );
            const ensured = await ensureCourseStageDriveFolder({
              accessToken,
              rootFolderId: rootTargetFolderId,
              courseFolderName,
              stageNumber: 5,
              weekNumber: wkItem.weekNumber,
            });
            targetFolderId = ensured.folderId;
            targetFolderPath = ensured.folderPath;
          }

          let weekSavedAny = false;
          for (let rIdx = 0; rIdx < wkItem.subRecords.length; rIdx++) {
            if (stopRequestedRef.current) break;
            const rec = wkItem.subRecords[rIdx];
            processedFiles++;
            const pct = Math.min(99, Math.round(((processedFiles - 1) / totalFiles) * 100));
            setBatchProgressPercent(Math.max(5, pct));
            setBatchProgressText(
              `กำลังบันทึกสัปดาห์ที่ ${wkItem.weekNumber} (${wkItem.weekFolderName}) · หัวข้อย่อยที่ ${rec.subtopicIndex + 1}/${wkItem.subRecords.length} (${processedFiles}/${totalFiles} ไฟล์)`
            );
            setStageMessage(
              `กำลังแปลงเนื้อหาและฝังรูปภาพประกอบของ "${rec.subtopicTitle}" เพื่อบันทึกเป็น Google Docs ในโฟลเดอร์ ${wkItem.weekFolderName}...`
            );

            try {
              const docxPayload = await buildStage5DocxForSubtopicRecord(
                wkItem.weekMeta,
                wkItem.weekRec,
                rec
              );
              if (!docxPayload) {
                failedItems.push(`สัปดาห์ที่ ${wkItem.weekNumber} หัวข้อย่อยที่ ${rec.subtopicIndex + 1} (ไม่พบเนื้อหา)`);
                continue;
              }

              const verifiedDocx = await verifyStage5ExportedBlob({
                blob: docxPayload.docxBlob,
                format: 'docx',
                fileName: `${docxPayload.title}.docx`,
                expectedImages: docxPayload.totalIllustrations,
              });
              setLastExportVerification(verifiedDocx);

              const createdDoc = await uploadDocxAsGoogleDoc({
                accessToken,
                title: docxPayload.title,
                docxBlob: docxPayload.docxBlob,
                folderId: targetFolderId,
              });

              const entry: UploadedGoogleDocEntry = {
                ...createdDoc,
                mode: 'active',
              };
              nextDocs = [entry, ...nextDocs];
              setUploadedGoogleDocs(nextDocs);
              onDriveDocUploaded?.({
                fileId: createdDoc.id,
                name: createdDoc.name,
                webViewLink: createdDoc.webViewLink,
                folderPath: targetFolderPath,
                savedAt: createdDoc.uploadedAt,
                mode: 'active',
                weekNumber: wkItem.weekNumber,
              });

              savedFilesCount++;
              savedImagesCount += docxPayload.totalIllustrations;
              weekSavedAny = true;
            } catch (err) {
              if (err instanceof GoogleDriveUploadError && err.code === 'UNAUTHENTICATED') {
                throw err;
              }
              failedItems.push(
                `สัปดาห์ที่ ${wkItem.weekNumber} หัวข้อย่อยที่ ${rec.subtopicIndex + 1}: ${
                  err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ'
                }`
              );
              setBatchFailedWeeks([...failedItems]);
            }
          }

          if (weekSavedAny) {
            savedWeekLabels.push(wkItem.weekFolderName);
          }
        }

        setBatchProgressPercent(100);
        syncToParent(
          { ...weekRecords, [selectedWeekIndex]: currentWeekRecord },
          selectedWeekIndex,
          safeActiveSubtopicIdx,
          obeAnalysis,
          nextDocs
        );

        if (savedFilesCount === 0) {
          throw new Error('ไม่สามารถบันทึกเอกสารสัปดาห์ใดไปยัง Google Drive ได้ กรุณาลองใหม่อีกครั้ง');
        }

        const folderSummary = savedWeekLabels.join(', ');
        const stopSuffix = stopRequestedRef.current ? ' (หยุดชั่วคราวตามคำสั่งผู้ใช้)' : '';
        const failSuffix =
          failedItems.length > 0 ? ` — พบข้อผิดพลาด ${failedItems.length} รายการ` : '';
        setSavedNotice(
          `บันทึกเนื้อหาที่ทำครบแล้วจำนวน ${savedWeekLabels.length} สัปดาห์ (${savedFilesCount} ไฟล์ Google Docs · ${savedImagesCount} ภาพประกอบ) ไปยังโฟลเดอร์ ${folderSummary} บน Google Drive เรียบร้อยแล้ว${stopSuffix}${failSuffix}`
        );
        setTimeout(() => {
          gdocsResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 120);
      } catch (err) {
        if (err instanceof GoogleDriveUploadError && err.code === 'UNAUTHENTICATED') {
          clearCachedGoogleAccessToken();
          setHasGoogleToken(false);
        }
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'เกิดข้อผิดพลาดระหว่างบันทึกเนื้อหาทุกสัปดาห์ไปยัง Google Drive'
        );
      } finally {
        setBusyMode('idle');
        setBatchProgressText('');
        setBatchProgressPercent(0);
      }
      return;
    }

    setStageMessage(
      uploadRequest.mode === 'all'
        ? 'กำลังรวบรวมเอกสารทุกสัปดาห์ ฝังรูปภาพประกอบทุกภาพเป็นไฟล์ Word (.docx) และสร้างไฟล์ Google Docs บน Google Drive...'
        : uploadRequest.mode === 'merged-parts'
          ? `กำลังรวมเนื้อหาทุกส่วน (${sections.length} ส่วน) พร้อมฝังรูปภาพประกอบทั้งหมด และสร้างไฟล์ Google Docs ไฟล์เดียว...`
          : 'กำลังแปลงเนื้อหาและฝังรูปภาพประกอบทุกภาพของหัวข้อย่อยนี้ เพื่อสร้างไฟล์ Google Docs บน Google Drive...'
    );

    try {
      const docxPayload = await buildStage5DocxForMode(uploadRequest.mode);

      if (!docxPayload) {
        throw new Error('ไม่พบเนื้อหาเอกสารสำหรับส่งไปยัง Google Drive');
      }

      // Post-build OOXML (.docx) verification before uploading to Google Drive
      const verifiedDocx = await verifyStage5ExportedBlob({
        blob: docxPayload.docxBlob,
        format: 'docx',
        fileName: `${uploadRequest.title.trim() || docxPayload.title}.docx`,
        expectedImages: docxPayload.totalIllustrations,
      });
      setLastExportVerification(verifiedDocx);

      const rootTargetFolderId =
        uploadRequest.folderId || sharedDriveRootFolderId || DEFAULT_DRIVE_FOLDER_ID;
      let targetFolderId: string | null = null;
      let targetFolderPath = 'My Drive';

      if (!uploadRequest.saveToMyDriveRoot) {
        // Save into `Root Folder / <Course> / 03-สร้างเอกสารประกอบการสอนประจำสัปดาห์ / week01` (for weekly files)
        const ensured = await ensureCourseStageDriveFolder({
          accessToken,
          rootFolderId: rootTargetFolderId,
          courseFolderName,
          stageNumber: 5,
          weekNumber: uploadRequest.mode === 'all' ? undefined : selectedWeekIndex + 1,
        });
        targetFolderId = ensured.folderId;
        targetFolderPath = ensured.folderPath;
      }

      const createdDoc = await uploadDocxAsGoogleDoc({
        accessToken,
        title: uploadRequest.title.trim() || docxPayload.title,
        docxBlob: docxPayload.docxBlob,
        folderId: targetFolderId,
      });

      const entryMode: 'all' | 'active' = uploadRequest.mode === 'all' ? 'all' : 'active';
      const entry: UploadedGoogleDocEntry = {
        ...createdDoc,
        mode: entryMode,
      };

      const nextDocs = [entry, ...uploadedGoogleDocs];
      setUploadedGoogleDocs(nextDocs);
      syncToParent(
        { ...weekRecords, [selectedWeekIndex]: currentWeekRecord },
        selectedWeekIndex,
        safeActiveSubtopicIdx,
        obeAnalysis,
        nextDocs
      );
      onDriveDocUploaded?.({
        fileId: createdDoc.id,
        name: createdDoc.name,
        webViewLink: createdDoc.webViewLink,
        folderPath: targetFolderPath,
        savedAt: createdDoc.uploadedAt,
        mode: entryMode,
        weekNumber: uploadRequest.mode === 'all' ? undefined : selectedWeekIndex + 1,
      });
      setSavedNotice(
        docxPayload.totalIllustrations > 0
          ? `ส่งเอกสาร "${entry.name}" พร้อมฝังรูปภาพประกอบครบทั้ง ${docxPayload.totalIllustrations} ภาพ ไปยังโฟลเดอร์ "${targetFolderPath}" เป็น Google Docs เรียบร้อยแล้ว`
          : `ส่งเอกสาร "${entry.name}" ไปยังโฟลเดอร์ "${targetFolderPath}" เป็น Google Docs เรียบร้อยแล้ว`
      );
      setTimeout(() => {
        gdocsResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 120);
    } catch (err) {
      if (err instanceof GoogleDriveUploadError && err.code === 'UNAUTHENTICATED') {
        clearCachedGoogleAccessToken();
        setHasGoogleToken(false);
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'เกิดข้อผิดพลาดระหว่างส่งเอกสารไปยัง Google Drive (Google Docs)'
      );
    } finally {
      setBusyMode('idle');
    }
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  // Download ALL documents sent to Google Docs in one click (no need to pick individual sections)
  const handleDownloadAllUploadedGoogleDocs = async (format: 'docx' | 'pdf' = 'docx') => {
    if (allStage5GoogleDocs.length === 0) {
      setErrorMessage('ยังไม่มีเอกสารที่ส่งไปยัง Google Docs กรุณาส่งเอกสารไป Google Docs ก่อนดาวน์โหลด');
      return;
    }

    setErrorMessage(null);
    setSavedNotice(null);

    let accessToken = getCachedGoogleAccessToken();
    if (!accessToken) {
      accessToken = await handleSignInGoogle(false);
      if (!accessToken) return;
    }

    const ext = format === 'pdf' ? 'pdf' : 'docx';
    const total = allStage5GoogleDocs.length;

    setBusyMode('downloading-gdrive');
    setBatchProgressText('');
    setBatchProgressPercent(0);
    setStageMessage(
      total === 1
        ? `กำลังดาวน์โหลดเอกสารจาก Google Docs (.${ext}): "${allStage5GoogleDocs[0].name}"...`
        : `กำลังดาวน์โหลดเอกสารทั้งหมดที่ส่งไป Google Docs (${total} ไฟล์ .${ext}) รวมเป็นไฟล์เดียว...`
    );

    try {
      if (total === 1) {
        const doc = allStage5GoogleDocs[0];
        const blob = await exportGoogleDocAsBlob({
          accessToken,
          fileId: doc.id,
          format,
        });
        const safeName =
          (doc.name || 'เอกสาร_Google_Docs').replace(/[\\/:*?"<>|]+/g, '_').trim().slice(0, 120) ||
          'เอกสาร_Google_Docs';
        triggerBlobDownload(blob, `${safeName}.${ext}`);
        setSavedNotice(`ดาวน์โหลดเอกสาร "${doc.name}" จาก Google Docs (.${ext}) เรียบร้อยแล้ว`);
        return;
      }

      const zip = new JSZip();
      const usedNames = new Set<string>();
      const failedDocs: string[] = [];
      let downloadedCount = 0;

      for (let i = 0; i < total; i++) {
        const doc = allStage5GoogleDocs[i];
        setBatchProgressText(`กำลังดึงไฟล์ที่ ${i + 1}/${total} จาก Google Docs: ${doc.name}`);
        setBatchProgressPercent(Math.round((i / total) * 90));
        try {
          const blob = await exportGoogleDocAsBlob({
            accessToken,
            fileId: doc.id,
            format,
          });
          const prefix = String(i + 1).padStart(2, '0');
          const cleanBase =
            (doc.name || `เอกสาร_${prefix}`).replace(/[\\/:*?"<>|]+/g, '_').trim().slice(0, 100) ||
            `เอกสาร_${prefix}`;
          let entryName = `${prefix}_${cleanBase}.${ext}`;
          let dup = 2;
          while (usedNames.has(entryName.toLowerCase())) {
            entryName = `${prefix}_${cleanBase}_${dup}.${ext}`;
            dup++;
          }
          usedNames.add(entryName.toLowerCase());
          zip.file(entryName, blob);
          downloadedCount++;
        } catch (err) {
          if (err instanceof GoogleDriveUploadError && err.code === 'UNAUTHENTICATED') {
            throw err;
          }
          failedDocs.push(doc.name);
        }
      }

      if (downloadedCount === 0) {
        throw new Error(
          'ไม่สามารถดาวน์โหลดไฟล์ใดจาก Google Docs ได้ กรุณาตรวจสอบว่าไฟล์ยังอยู่บน Google Drive และบัญชี @spu.ac.th มีสิทธิ์เข้าถึง'
        );
      }

      setBatchProgressText(`กำลังรวมไฟล์ทั้งหมด ${downloadedCount} ไฟล์เป็นไฟล์ .zip...`);
      setBatchProgressPercent(95);
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const safeCourse = courseDisplay.replace(/[^\wก-๙-]+/g, '_').slice(0, 48) || 'course';
      triggerBlobDownload(
        zipBlob,
        `เอกสารทั้งหมดที่ส่งไป_Google_Docs_${safeCourse}_${ext}.zip`
      );
      setBatchProgressPercent(100);

      if (failedDocs.length > 0) {
        setSavedNotice(
          `ดาวน์โหลดเอกสารที่ส่งไป Google Docs สำเร็จ ${downloadedCount}/${total} ไฟล์ (รวมเป็น .zip แล้ว) — ไม่พบหรือไม่สามารถดึง ${failedDocs.length} ไฟล์: ${failedDocs.join(', ')}`
        );
      } else {
        setSavedNotice(
          `ดาวน์โหลดเอกสารทั้งหมดที่ส่งไป Google Docs ครบทั้ง ${downloadedCount} ไฟล์ (.${ext} ในไฟล์ .zip) เรียบร้อยแล้ว`
        );
      }
    } catch (err) {
      if (err instanceof GoogleDriveUploadError && err.code === 'UNAUTHENTICATED') {
        clearCachedGoogleAccessToken();
        setHasGoogleToken(false);
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'เกิดข้อผิดพลาดระหว่างดาวน์โหลดเอกสารจาก Google Docs'
      );
    } finally {
      setBusyMode('idle');
      setBatchProgressText('');
      setBatchProgressPercent(0);
    }
  };

  const handleCopyGoogleDocLink = async (doc: UploadedGoogleDocEntry) => {
    try {
      await navigator.clipboard.writeText(doc.webViewLink);
      setCopiedDocLinkId(doc.id);
      setTimeout(() => {
        setCopiedDocLinkId((current) => (current === doc.id ? null : current));
      }, 2000);
    } catch {
      setErrorMessage('ไม่สามารถคัดลอกลิงก์ได้อัตโนมัติ กรุณาคัดลอก URL จากช่องแสดงลิงก์โดยตรง');
    }
  };

  const handleDeleteGoogleDocLinkOnly = (doc: UploadedGoogleDocEntry) => {
    const nextDocs = uploadedGoogleDocs.filter((item) => item.id !== doc.id);
    setUploadedGoogleDocs(nextDocs);
    onDriveDocDeleted?.(doc.id);
    syncToParent(
      { ...weekRecords, [selectedWeekIndex]: currentWeekRecord },
      selectedWeekIndex,
      safeActiveSubtopicIdx,
      obeAnalysis,
      nextDocs
    );
    setPendingDriveDelete(null);
    setErrorMessage(null);
    setSavedNotice(
      `ลบลิงก์เอกสาร "${doc.name}" ออกจากรายการหน้าจอแล้ว (ไฟล์ต้นฉบับบน Google Drive ยังคงอยู่)`
    );
    setTimeout(() => setSavedNotice(null), 5000);
  };

  const handleConfirmDeleteGoogleDocAndFile = async (doc: UploadedGoogleDocEntry) => {
    setErrorMessage(null);
    let token = getCachedGoogleAccessToken();
    if (!token) {
      token = await handleSignInGoogle(false);
    }
    if (!token) {
      return;
    }

    setDeletingDocId(doc.id);
    setBusyMode('deleting-gdrive');
    setBatchProgressText('');
    setStageMessage(`กำลังลบไฟล์ "${doc.name}" บน Google Drive และลบลิงก์ออกจากรายการ...`);

    try {
      const result = await deleteGoogleDriveFile({
        accessToken: token,
        fileId: doc.id,
      });

      const nextDocs = uploadedGoogleDocs.filter((item) => item.id !== doc.id);
      setUploadedGoogleDocs(nextDocs);
      onDriveDocDeleted?.(doc.id);
      syncToParent(
        { ...weekRecords, [selectedWeekIndex]: currentWeekRecord },
        selectedWeekIndex,
        safeActiveSubtopicIdx,
        obeAnalysis,
        nextDocs
      );
      setPendingDriveDelete(null);

      if (result.outcome === 'deleted') {
        setSavedNotice(`ลบไฟล์ "${doc.name}" บน Google Drive และลบลิงก์ออกจากรายการเรียบร้อยแล้ว`);
      } else if (result.outcome === 'trashed') {
        setSavedNotice(
          `ย้ายไฟล์ "${doc.name}" ไปยังถังขยะบน Google Drive และลบลิงก์ออกจากรายการเรียบร้อยแล้ว`
        );
      } else {
        setSavedNotice(
          `ไม่พบไฟล์ "${doc.name}" บน Google Drive แล้ว (อาจถูกลบไปก่อนหน้า) จึงลบลิงก์ออกจากรายการเรียบร้อยแล้ว`
        );
      }
      setTimeout(() => setSavedNotice(null), 6000);
    } catch (err) {
      if (err instanceof GoogleDriveUploadError && err.code === 'UNAUTHENTICATED') {
        clearCachedGoogleAccessToken();
        setHasGoogleToken(false);
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถลบไฟล์บน Google Drive ได้ กรุณาตรวจสอบสิทธิ์หรือเลือก "ลบเฉพาะลิงก์ในหน้าจอ"'
      );
    } finally {
      setDeletingDocId(null);
      setBusyMode('idle');
    }
  };

  // SAVE & UPLOAD STEP 4 PROJECT (.json — complete self-contained bundle, strictly no OAuth tokens stored)
  const handleSaveStep4Project = () => {
    setErrorMessage(null);
    const savedAt = new Date().toISOString();
    const mergedWeekRecords: Record<number, WeekTextbookRecord> = {
      ...weekRecords,
      [selectedWeekIndex]: currentWeekRecord,
    };

    const payload: Step4SavedProjectFile = {
      formatVersion: 'tqf-step4-project-v1',
      savedAt,
      courseLabel: courseDisplay,
      tqfFileName,
      syllabusFileName,
      tqfData: tqf,
      syllabusData: syllabus,
      selectedWeekIndex,
      activeSubtopicIndex: safeActiveSubtopicIdx,
      preferences: {
        communicationLanguage,
        learnerAudience,
        bloomTaxonomyLevels,
        targetAudienceLanguage,
        targetPages,
        additionalNotes,
        integrateTqfMismatch,
        driveFolderInput,
      },
      weekRecords: mergedWeekRecords,
      uploadedGoogleDocs: uploadedGoogleDocs.map((doc) => ({
        id: doc.id,
        name: doc.name,
        webViewLink: doc.webViewLink,
        folderId: doc.folderId,
        uploadedAt: doc.uploadedAt,
        mode: doc.mode,
      })),
      obeAnalysis: obeAnalysis ?? null,
    };

    const safeCourse = (courseDisplay || 'textbook')
      .replace(/[^\w\u0E00-\u0E7F-]+/g, '_')
      .slice(0, 48);
    const now = new Date();
    const dateStamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate()
    ).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const fileName = `งานขั้นตอนที่4_${safeCourse}_${dateStamp}.json`;

    downloadTextFile(
      JSON.stringify(payload, null, 2),
      fileName,
      'application/json;charset=utf-8'
    );

    syncToParent(
      mergedWeekRecords,
      selectedWeekIndex,
      safeActiveSubtopicIdx,
      obeAnalysis,
      uploadedGoogleDocs
    );

    setLastSavedProjectInfo({ fileName, savedAt });
    setSavedNotice(
      `บันทึกไฟล์งานขั้นตอนที่ 5 เรียบร้อยแล้ว (${fileName}) รวมข้อมูล มคอ./ซิลลาบัส, ${courseStats.generatedSubtopics} หัวข้อย่อย และ ${uploadedGoogleDocs.length} ลิงก์ Google Docs — สามารถอัปโหลดกลับมาทำงานต่อในขั้นตอนที่ 5 ได้ทันที`
    );
    setTimeout(() => setSavedNotice(null), 6000);
  };

  const applyImportedProject = (parsed: ParsedUploadedProject, fileName: string) => {
    setPendingProjectImport(null);

    // When the uploaded JSON includes TQF & Syllabus course data, restore full project at App level
    // so Step 4 remounts cleanly with the exact course data and is ready to generate documents immediately.
    if (onRestoreFullProject && parsed.hasEmbeddedCourseDocs) {
      onRestoreFullProject(parsed, fileName);
      return;
    }

    const project = parsed.step4Project;
    const normalizedRecords: Record<number, WeekTextbookRecord> = {};

    // Start with baseline records for current syllabus weeks so untouched weeks stay structured
    weeksList.forEach((w) => {
      normalizedRecords[w.index] = {
        weekIndex: w.index,
        weekLabel: w.week,
        mainTopic: w.mainTopic,
        subtopics: [...w.subtopics],
        closAndIndicators: defaultClosForWeek(w.index),
        subtopicRecords: {},
        updatedAt: project.savedAt || new Date().toISOString(),
      };
    });

    // Overlay all saved week records from the uploaded JSON project
    Object.entries(project.weekRecords || {}).forEach(([rawKey, rec]) => {
      const idx = Number(rawKey);
      if (!Number.isFinite(idx) || !rec || typeof rec !== 'object') return;
      normalizedRecords[idx] = {
        ...rec,
        weekIndex: idx,
        subtopics: Array.isArray(rec.subtopics) ? rec.subtopics : [],
        subtopicRecords: rec.subtopicRecords || {},
        updatedAt: rec.updatedAt || project.savedAt || new Date().toISOString(),
      };
    });

    const availableWeekIndices = Object.keys(normalizedRecords)
      .map(Number)
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b);

    const requestedWeekIdx = Number.isFinite(project.selectedWeekIndex)
      ? project.selectedWeekIndex
      : 0;
    const nextWeekIdx =
      normalizedRecords[requestedWeekIdx] !== undefined
        ? requestedWeekIdx
        : availableWeekIndices[0] ?? 0;

    const targetWeekSubs = normalizedRecords[nextWeekIdx]?.subtopics || [];
    const requestedSubIdx = Number.isFinite(project.activeSubtopicIndex)
      ? project.activeSubtopicIndex
      : 0;
    const nextSubIdx = Math.max(
      0,
      Math.min(requestedSubIdx, Math.max(0, targetWeekSubs.length - 1))
    );

    setCommunicationLanguage(project.preferences.communicationLanguage);
    setLearnerAudience(project.preferences.learnerAudience);
    if (
      Array.isArray(project.preferences.bloomTaxonomyLevels) &&
      project.preferences.bloomTaxonomyLevels.length > 0
    ) {
      setBloomTaxonomyLevels([...project.preferences.bloomTaxonomyLevels]);
    }
    if (
      typeof project.preferences.targetAudienceLanguage === 'string' &&
      project.preferences.targetAudienceLanguage.trim()
    ) {
      setTargetAudienceLanguage(project.preferences.targetAudienceLanguage);
    }
    setTargetPages(Math.max(20, project.preferences.targetPages));
    setAdditionalNotes(project.preferences.additionalNotes);
    setIntegrateTqfMismatch(project.preferences.integrateTqfMismatch);
    setDriveFolderInput(normalizeDriveFolderInput(project.preferences.driveFolderInput));

    const restoredDocs = project.uploadedGoogleDocs;
    const restoredObe = project.obeAnalysis ?? null;

    setWeekRecords(normalizedRecords);
    setSelectedWeekIndex(nextWeekIdx);
    setActiveSubtopicIndex(nextSubIdx);
    setUploadedGoogleDocs(restoredDocs);
    if (restoredObe) {
      setObeAnalysis(restoredObe);
    }
    setEditDraft(null);
    setConfirmRegenSubtopicIdx(null);
    setErrorMessage(null);
    syncToParent(
      normalizedRecords,
      nextWeekIdx,
      nextSubIdx,
      restoredObe ?? obeAnalysis,
      restoredDocs
    );

    const loadedAt = new Date().toISOString();
    setLastUploadedProjectInfo({ fileName, loadedAt });
    setSavedNotice(
      `อัปโหลดและกู้คืนงานขั้นตอนที่ 5 จากไฟล์ "${fileName}" เรียบร้อยแล้ว (ลิงก์ Google Docs ${restoredDocs.length} รายการ)`
    );
    setTimeout(() => setSavedNotice(null), 6000);
  };

  const handleUploadStep4ProjectFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setErrorMessage(null);
    try {
      const rawText = await file.text();
      const parsed = parseUploadedProjectJson(rawText, file.name, {
        existingTqf: tqf,
        existingSyllabus: syllabus,
        existingTqfFileName: tqfFileName,
        existingSyllabusFileName: syllabusFileName,
      });

      // Ask confirmation only if the user already has generated work or saved Google Docs links on screen
      if (courseStats.generatedSubtopics > 0 || uploadedGoogleDocs.length > 0) {
        setPendingProjectImport({
          fileName: file.name,
          parsed,
          data: parsed.step4Project,
          weekCount: parsed.weekCount,
          generatedSubtopicCount: parsed.generatedSubtopicCount,
          googleDocLinkCount: parsed.googleDocLinkCount,
        });
      } else {
        applyImportedProject(parsed, file.name);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถอ่านไฟล์งาน .json ได้ ไฟล์อาจเสียหายหรือไม่ใช่รูปแบบ JSON ที่บันทึกจากระบบ'
      );
    }
  };

  const nextPendingChapter = useMemo(() => {
    if (!blueprint) return null;
    return (
      blueprint.chapters
        .slice()
        .sort((a, b) => a.chapterNumber - b.chapterNumber)
        .find((ch) => !sections.some((s) => s.number === ch.chapterNumber)) || null
    );
  }, [blueprint, sections]);

  const completedChapterCount = sections.length;
  const totalChapterCount = blueprint?.chapters.length ?? 0;
  const isAllChaptersDone = Boolean(
    blueprint && totalChapterCount > 0 && completedChapterCount >= totalChapterCount
  );

  const isBusy = busyMode !== 'idle';
  const estimatedPagesDisplay = Math.max(
    measuredDomPages,
    estimateA4PagesFromRecord(activeRecord)
  );

  const isEditingCurrentSubtopic = Boolean(
    editDraft &&
      editDraft.weekIndex === selectedWeekIndex &&
      editDraft.subtopicIndex === safeActiveSubtopicIdx
  );

  return (
    <div className="space-y-8">
      {/* SECTION 1: ALL-WEEKS MASTER CONTROL & DOWNLOAD ALL BAR */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 md:p-8 space-y-6 no-print">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Master All-Weeks Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleGenerateAllWeeks()}
              title={`สร้างเนื้อหาเอกสารประกอบการสอนครบทั้ง ${courseStats.totalWeeks} สัปดาห์ต่อเนื่องอัตโนมัติ (ข้ามสัปดาห์ที่ทำครบแล้ว)`}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
            >
              {busyMode === 'all-weeks-batch' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Layers className="w-4 h-4" />
              )}
              <span>
                สร้างเนื้อหาครบสัปดาห์ ({courseStats.completedWeeks}/{courseStats.totalWeeks} สัปดาห์)
              </span>
            </button>

            <button
              type="button"
              disabled={isBusy || weeksList.length === 0}
              onClick={openRegenSelectedWeeksModal}
              title="เลือกสัปดาห์ที่ต้องการเพื่อสร้างเนื้อหาเอกสารประกอบการสอนขึ้นมาใหม่ทั้งหมดในสัปดาห์ที่เลือก"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {busyMode === 'all-weeks-batch' ? (
                <Loader2 className="w-4 h-4 animate-spin text-amber-700" />
              ) : (
                <RefreshCw className="w-4 h-4 text-amber-700" />
              )}
              <span>สร้างเนื้อหาใหม่ (เลือกสัปดาห์)</span>
            </button>

            <button
              type="button"
              disabled={isBusy || weeksList.length === 0}
              onClick={() => setConfirmRegenAllWeeksModalOpen(true)}
              title={`สร้างเนื้อหาเอกสารประกอบการสอนใหม่ทั้งหมดทุกสัปดาห์ (${courseStats.totalWeeks} สัปดาห์) ทับเนื้อหาเดิม`}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-rose-800 bg-rose-50 border border-rose-300 rounded-lg hover:bg-rose-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {busyMode === 'all-weeks-batch' ? (
                <Loader2 className="w-4 h-4 animate-spin text-rose-700" />
              ) : (
                <RefreshCw className="w-4 h-4 text-rose-700" />
              )}
              <span>สร้างเนื้อหาใหม่ทั้งหมด</span>
            </button>

            {onApproveAllGeneratedWeeks && courseStats.startedWeeks > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={onApproveAllGeneratedWeeks}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
                title="อนุมัติขั้นตอนที่ 5 ให้ทุกสัปดาห์ที่มีเอกสารแล้ว เพื่อปลดล็อกขั้นตอนที่ 6 ทันที"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>
                  อนุมัติครบทุกสัปดาห์ที่สร้างแล้ว ({approvedWeeksCount}/{courseStats.startedWeeks})
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={isBusy || courseStats.generatedSubtopics === 0}
              onClick={() => void handleDownloadAllDocumentsWordA4()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                ดาวน์โหลดเอกสารทั้งหมด (.doc A4)
                {courseStats.generatedSubtopics > 0
                  ? ` · ${courseStats.generatedSubtopics}/${courseStats.totalSubtopics}`
                  : ''}
              </span>
            </button>

            <button
              type="button"
              disabled={isBusy || isSigningInGoogle || completedWeeksForDrive.length === 0}
              onClick={() => void handleRequestSendToGoogleDocs('all-completed-weeks')}
              title="บันทึกเนื้อหาเอกสารประกอบการสอนของทุกสัปดาห์ที่ทำครบแล้วไปยัง Google Drive โดยแยกเก็บอัตโนมัติตามโฟลเดอร์รายสัปดาห์ (week01, week02, ...)"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
            >
              {busyMode === 'uploading-gdrive' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4" />
              )}
              <span>
                บันทึกเนื้อหาที่ทำครบทุกสัปดาห์ไป Google Drive ({completedWeeksForDrive.length}/{courseStats.totalWeeks} สัปดาห์)
              </span>
            </button>

            <button
              type="button"
              disabled={isBusy || isSigningInGoogle || courseStats.generatedSubtopics === 0}
              onClick={() => void handleRequestSendToGoogleDocs('all')}
              title="ส่งเอกสารคำสอนทั้งหมดรวมเป็นไฟล์ Google Docs ไฟล์เดียวไปยัง Google Drive"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium text-blue-800 bg-white border border-blue-300 rounded-lg hover:bg-blue-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {busyMode === 'uploading-gdrive' ? (
                <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
              ) : (
                <CloudUpload className="w-4 h-4 text-blue-700" />
              )}
              <span>ส่งทั้งหมดไป Google Docs</span>
            </button>

            {allStage5GoogleDocs.length > 0 && (
              <button
                type="button"
                disabled={isBusy || isSigningInGoogle}
                onClick={() => void handleDownloadAllUploadedGoogleDocs('docx')}
                title="ดาวน์โหลดเอกสารทั้งหมดที่ส่งไป Google Docs ในครั้งเดียวโดยไม่ต้องเลือกทีละส่วน"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
              >
                {busyMode === 'downloading-gdrive' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>
                  ดาวน์โหลดทั้งหมดที่ส่งไป Google Docs ({allStage5GoogleDocs.length})
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Course-wide KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-slate-200">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">ความคืบหน้ารายสัปดาห์</div>
            <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
              {courseStats.completedWeeks} / {courseStats.totalWeeks} สัปดาห์
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              เริ่มสร้างแล้ว {courseStats.startedWeeks} สัปดาห์
            </div>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">ความคืบหน้ารายหัวข้อย่อย</div>
            <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
              {courseStats.completedSubtopics} / {courseStats.totalSubtopics} หัวข้อย่อย
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              มีเนื้อหาแล้ว {courseStats.generatedSubtopics} หัวข้อย่อย
            </div>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">ปริมาณเอกสารรวมทุกสัปดาห์</div>
            <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
              ≈ {courseStats.totalPages.toLocaleString()} หน้า A4
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {courseStats.totalWords.toLocaleString()} คำ
            </div>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">ภาพประกอบวิชาการรวม</div>
            <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
              {courseStats.totalImages.toLocaleString()} ภาพ
            </div>
            <div className="text-[11px] text-slate-500">ฝังลง Word (.doc) และ Google Docs อัตโนมัติ</div>
          </div>
        </div>

        {/* All-Weeks Selector Grid */}
        {weeksList.length > 0 && (
          <div className="space-y-2.5 pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-700">
                เลือกสัปดาห์เพื่อจัดการหัวข้อย่อย (ข้อมูลทุกสัปดาห์จะถูกบันทึกเก็บไว้ครบทั้งหมด)
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">ทั้งหมด {weeksList.length} สัปดาห์</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 max-h-64 overflow-y-auto pr-1">
              {weeksList.map((w) => {
                const wRec = weekRecords[w.index];
                const subs = wRec?.subtopics || w.subtopics;
                let doneSubs = 0;
                let anySubs = 0;
                let wPages = 0;
                subs.forEach((_, idx) => {
                  const sr = wRec?.subtopicRecords?.[idx];
                  if (sr && (sr.blueprint || sr.sections.length > 0)) {
                    anySubs++;
                    wPages += estimateA4PagesFromRecord(sr);
                  }
                  if (isSubtopicComplete(sr)) doneSubs++;
                });
                const isSelected = w.index === selectedWeekIndex;
                const isWeekComplete = subs.length > 0 && doneSubs >= subs.length;

                return (
                  <button
                    key={w.index}
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleSelectWeek(w.index)}
                    className={`text-left p-3 rounded-lg border transition-colors cursor-pointer disabled:opacity-70 ${
                      isSelected
                        ? 'bg-blue-50/70 border-blue-700 ring-1 ring-blue-700/15'
                        : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold tabular-nums ${
                          isSelected ? 'text-blue-800' : 'text-slate-700'
                        }`}
                      >
                        {w.week}
                      </span>
                      <span
                        className={`text-[11px] font-medium tabular-nums ${
                          isWeekComplete
                            ? 'text-emerald-700'
                            : anySubs > 0
                              ? 'text-blue-700'
                              : 'text-slate-400'
                        }`}
                      >
                        {isWeekComplete
                          ? `ครบ ${doneSubs}/${subs.length}`
                          : anySubs > 0
                            ? `${doneSubs}/${subs.length} (≈${wPages} น.)`
                            : `0/${subs.length} หัวข้อ`}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-800 font-medium line-clamp-2 leading-snug">
                      {wRec?.mainTopic || w.mainTopic || 'ไม่ระบุหัวข้อหลัก'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Shared Course Preferences Row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-4 border-t border-slate-200">
          <div className="lg:col-span-3">
            <label htmlFor="tb-target-pages" className="block text-xs font-semibold text-slate-700 mb-1.5">
              จำนวนหน้าต่อ 1 หัวข้อย่อย (≥ 20 หน้า A4)
            </label>
            <input
              id="tb-target-pages"
              type="number"
              min={20}
              max={60}
              step={2}
              value={targetPages}
              onChange={(e) => setTargetPages(Math.max(20, Number(e.target.value) || 20))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
            />
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="tb-language" className="block text-xs font-semibold text-slate-700 mb-1.5">
              ภาษาที่ใช้สื่อสารในตำราเรียน
            </label>
            <select
              id="tb-language"
              value={communicationLanguage}
              onChange={(e) => setCommunicationLanguage(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="tb-audience" className="block text-xs font-semibold text-slate-700 mb-1.5">
              กลุ่มผู้เรียน (Gen X / Gen Y / Gen Z)
            </label>
            <select
              id="tb-audience"
              value={learnerAudience}
              onChange={(e) => setLearnerAudience(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
            >
              {AUDIENCE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="tb-notes" className="block text-xs font-semibold text-slate-700 mb-1.5">
              จุดเน้นเพิ่มเติมสำหรับผู้สอน
            </label>
            <input
              id="tb-notes"
              type="text"
              value={additionalNotes}
              onChange={(e) => setAdditionalNotes(e.target.value)}
              placeholder="เช่น เน้นกรณีศึกษาไทย, กฎหมาย PDPA..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
            />
          </div>
        </div>

        {/* Bloom's Taxonomy & Target Audience Language Style Controls (Stage 5) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-4 border-t border-slate-200">
          <div className="lg:col-span-6 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-700">
                กำหนดเนื้อหาตาม Bloom&apos;s Taxonomy
              </label>
              <span className="text-[11px] text-slate-500 tabular-nums">
                เลือกแล้ว {bloomTaxonomyLevels.length}/6 ระดับ
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {TEXTBOOK_BLOOM_OPTIONS.map((opt) => {
                const active = bloomTaxonomyLevels.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleTextbookBloomLevel(opt.id)}
                    className={`px-2.5 py-2 rounded-lg border text-xs text-left cursor-pointer transition-colors ${
                      active
                        ? 'bg-blue-50 border-blue-600 text-blue-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <div className="truncate">
                      {opt.short} ({opt.th})
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500">
              AI จะออกแบบความลึกของเนื้อหา กรณีศึกษา คำถามชวนคิด และแบบฝึกหัดให้ไต่ระดับตาม Bloom&apos;s Taxonomy ที่เลือก
            </p>
          </div>

          <div className="lg:col-span-6 space-y-2">
            <label
              htmlFor="tb-target-audience-lang"
              className="block text-xs font-semibold text-slate-700"
            >
              ภาษาที่ใช้กับกลุ่มเป้าหมาย
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {TEXTBOOK_AUDIENCE_LANGUAGE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTargetAudienceLanguage(preset)}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] text-left leading-snug cursor-pointer transition-colors ${
                    targetAudienceLanguage === preset
                      ? 'bg-teal-50 border-teal-600 text-teal-900 font-semibold'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              id="tb-target-audience-lang"
              type="text"
              value={targetAudienceLanguage}
              onChange={(e) => setTargetAudienceLanguage(e.target.value)}
              placeholder="หรือพิมพ์ระบุระดับภาษา/สำนวนที่เหมาะกับกลุ่มเป้าหมายเอง..."
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
            />
          </div>
        </div>

        {/* Save & Upload Step 4 Project (.json) Panel */}
        <div className="pt-5 border-t border-slate-200 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Save className="w-4 h-4 text-slate-800 shrink-0" />
                <span>บันทึกงาน และ อัปโหลดงาน (Save / Upload ไฟล์งานขั้นตอนที่ 5)</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                บันทึกความคืบหน้าตำราคำสอนทุกสัปดาห์ ทุกหัวข้อย่อย การแก้ไขข้อความ ภาพประกอบ การตั้งค่า และรายการลิงก์ Google Docs ลงเป็นไฟล์ <strong className="font-mono text-slate-800">.json</strong> เพื่อเก็บไว้ใช้งานต่อหรืออัปโหลดกลับมาทำต่อได้ทุกเมื่อ (ไม่เก็บโทเค็นบัญชี Google ในไฟล์)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <input
                ref={projectFileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleUploadStep4ProjectFile(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={isBusy}
                onClick={handleSaveStep4Project}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>บันทึกงาน (Save .json)</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => projectFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4 text-blue-700" />
                <span>อัปโหลดงาน (Upload .json)</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 tabular-nums">
            <span>
              ข้อมูลพร้อมบันทึก: <strong className="text-slate-700">{courseStats.generatedSubtopics}</strong>/{courseStats.totalSubtopics} หัวข้อย่อย ·{' '}
              <strong className="text-slate-700">~{courseStats.totalPages}</strong> หน้า A4 ·{' '}
              <strong className="text-slate-700">{uploadedGoogleDocs.length}</strong> ลิงก์ Google Docs
            </span>
            {lastSavedProjectInfo && (
              <span className="text-emerald-700 font-medium">
                บันทึกล่าสุด: {lastSavedProjectInfo.fileName} (
                {new Date(lastSavedProjectInfo.savedAt).toLocaleTimeString('th-TH', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
                )
              </span>
            )}
            {lastUploadedProjectInfo && (
              <span className="text-blue-700 font-medium">
                อัปโหลดล่าสุด: {lastUploadedProjectInfo.fileName} (
                {new Date(lastUploadedProjectInfo.loadedAt).toLocaleTimeString('th-TH', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
                )
              </span>
            )}
          </div>
        </div>

        {/* Google Drive -> Google Docs Export Panel */}
        <div
          ref={gdocsResultRef}
          className="pt-5 border-t border-slate-200 space-y-4"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <FolderOpen className="w-4 h-4 text-blue-700 shrink-0" />
                <span>ส่งเอกสารคำสอนไป Google Drive (สร้างเป็น Google Docs พร้อมส่งลิงก์ URL กลับ)</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                ต้องเข้าสู่ระบบด้วยอีเมลมหาวิทยาลัยศรีปทุม (<strong>@spu.ac.th</strong>) เพื่อบันทึกตำราคำสอนเป็นไฟล์ <strong>Google Docs</strong> ลงในโฟลเดอร์ Google Drive ปลายทางโดยตรง และรับลิงก์ URL สำหรับเปิดอ่านหรือแชร์ทันที
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {googleUser && hasGoogleToken ? (
                <div className="flex flex-wrap items-center gap-2.5 px-3 py-1.5 bg-emerald-50/70 border border-emerald-200 rounded-lg text-xs">
                  <GoogleGLogo className="w-4 h-4 shrink-0" />
                  <div className="text-slate-700">
                    <span className="font-medium text-emerald-900">{googleUser.displayName}</span>
                    {googleUser.email && (
                      <span className="ml-1.5 text-emerald-700">({googleUser.email})</span>
                    )}
                    <span className="ml-2 text-[11px] font-medium text-emerald-700">
                      · เชื่อมต่อแล้วทุกขั้นตอน
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleSignOutGoogle()}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 cursor-pointer"
                  >
                    <LogOut className="w-3 h-3" />
                    <span>ออกจากระบบ</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isSigningInGoogle || isBusy}
                  onClick={() => void handleSignInGoogle(false)}
                  className="inline-flex items-center gap-2.5 px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg shadow-xs hover:bg-slate-50 active:bg-slate-100 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {isSigningInGoogle ? (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                  ) : (
                    <GoogleGLogo className="w-4 h-4" />
                  )}
                  <span>
                    {googleUser && !hasGoogleToken
                      ? 'Sign in with Google (@spu.ac.th) เพื่อต่ออายุสิทธิ์ Drive'
                      : 'Sign in with Google (@spu.ac.th)'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Target Google Drive Folder URL Input */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-9">
              <label
                htmlFor="tb-gdrive-folder"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                ลิงก์โฟลเดอร์ Google Drive ปลายทาง (ค่าเริ่มต้นตามที่ระบุไว้)
              </label>
              <input
                id="tb-gdrive-folder"
                type="text"
                value={driveFolderInput}
                onChange={(e) => setDriveFolderInput(e.target.value)}
                placeholder={DEFAULT_DRIVE_FOLDER_URL}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-blue-700"
              />
            </div>
            <div className="lg:col-span-3 flex items-center gap-2">
              <a
                href={buildDriveFolderUrl(resolvedDriveFolderId || DEFAULT_DRIVE_FOLDER_ID)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>เปิดโฟลเดอร์ Drive</span>
              </a>
              {driveFolderInput !== DEFAULT_DRIVE_FOLDER_URL && (
                <button
                  type="button"
                  onClick={() => setDriveFolderInput(DEFAULT_DRIVE_FOLDER_URL)}
                  className="px-2.5 py-2 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                >
                  ค่าเริ่มต้น
                </button>
              )}
            </div>
          </div>

          <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              โฟลเดอร์บันทึกปลายทาง:{' '}
              <strong className="text-slate-900">{stage5DriveFolderPath}</strong>
            </span>
            <span className="font-mono tabular-nums text-slate-500">
              (Root Folder ID:{' '}
              <span className="text-slate-700 font-semibold">
                {resolvedDriveFolderId || sharedDriveRootFolderId || DEFAULT_DRIVE_FOLDER_ID}
              </span>
              )
            </span>
          </div>

          {/* Returned Google Docs URL Result Cards */}
          {allStage5GoogleDocs.length > 0 && (
            <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-lg space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                  <Link2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    ลิงก์เอกสาร Google Docs ที่สร้างและส่งกลับ ({allStage5GoogleDocs.length} รายการ)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy || isSigningInGoogle}
                    onClick={() => void handleDownloadAllUploadedGoogleDocs('docx')}
                    title="ดาวน์โหลดเอกสารทั้งหมดที่ส่งไป Google Docs ในครั้งเดียวโดยไม่ต้องเลือกทีละส่วน"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap cursor-pointer tabular-nums"
                  >
                    {busyMode === 'downloading-gdrive' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>
                      ดาวน์โหลดทั้งหมดที่ส่งไป Google Docs ({allStage5GoogleDocs.length} ไฟล์
                      {allStage5GoogleDocs.length > 1 ? ' .zip/.docx' : ' .docx'})
                    </span>
                  </button>
                </div>
              </div>
              <div className="space-y-2.5">
                {allStage5GoogleDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-3 bg-white border border-emerald-200/80 rounded-lg flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {doc.name}
                      </div>
                      <a
                        href={doc.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-xs font-mono text-blue-700 hover:underline break-all"
                      >
                        {doc.webViewLink}
                      </a>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {doc.mode === 'all' ? 'เอกสารรวมทุกสัปดาห์' : 'เอกสารรายหัวข้อย่อย'} · บันทึกเมื่อ{' '}
                        {new Date(doc.uploadedAt).toLocaleTimeString('th-TH', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                        {doc.folderId ? ` · โฟลเดอร์ ${doc.folderId}` : ' · My Drive'}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href={doc.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>เปิดใน Google Docs</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopyGoogleDocLink(doc)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                      >
                        {copiedDocLinkId === doc.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>คัดลอกลิงก์แล้ว</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>คัดลอกลิงก์ URL</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || deletingDocId === doc.id}
                        onClick={() => setPendingDriveDelete(doc)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        {deletingDocId === doc.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        <span>ลบไฟล์และลิงก์</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ACTIVE PROGRESS / STOP BAR */}
      {isBusy && (
        <section className="bg-white border border-blue-200 rounded-xl p-6 space-y-3 no-print">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-sm font-medium text-slate-900">
              <Loader2 className="w-5 h-5 animate-spin text-blue-700 shrink-0" />
              <div>
                {batchProgressText && (
                  <div className="text-xs font-semibold text-blue-800 tabular-nums">
                    {batchProgressText}
                  </div>
                )}
                <div>{stageMessage}</div>
              </div>
            </div>

            {(busyMode === 'subtopic' ||
              busyMode === 'week-batch' ||
              busyMode === 'all-weeks-batch' ||
              (busyMode === 'uploading-gdrive' && batchProgressPercent > 0)) && (
              <button
                type="button"
                onClick={() => {
                  stopRequestedRef.current = true;
                  setStageMessage('กำลังหยุดชั่วคราวหลังจบรายการปัจจุบัน (ข้อมูลที่ดำเนินการแล้วจะถูกเก็บไว้ครบ)...');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer w-fit"
              >
                <Square className="w-3.5 h-3.5" />
                <span>หยุดชั่วคราว</span>
              </button>
            )}
          </div>
          {(busyMode === 'all-weeks-batch' || busyMode === 'uploading-gdrive') &&
            batchProgressPercent > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                  <span>
                    {busyMode === 'uploading-gdrive'
                      ? 'ความคืบหน้าการบันทึกทุกสัปดาห์ไป Google Drive'
                      : 'ความคืบหน้ารวมทุกสัปดาห์'}
                  </span>
                  <span className="font-semibold text-teal-700">{batchProgressPercent}%</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-teal-600 transition-all duration-300"
                    style={{ width: `${batchProgressPercent}%` }}
                  />
                </div>
              </div>
            )}
          {batchFailedWeeks.length > 0 && (
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 space-y-1">
              <div className="font-semibold">รายการที่เกิดข้อผิดพลาดระหว่างสร้าง (ระบบจะดำเนินการสัปดาห์ถัดไปต่อ):</div>
              <ul className="list-disc list-inside space-y-0.5">
                {batchFailedWeeks.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="space-y-2 animate-pulse">
            <div className="h-3 bg-slate-100 rounded w-1/3" />
            <div className="h-3 bg-slate-100 rounded w-2/3" />
          </div>
        </section>
      )}

      {errorMessage && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 leading-relaxed no-print">
          {errorMessage}
        </div>
      )}

      {savedNotice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-medium flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* WORKFLOW STEP 1 (INSIDE STEP 4): OBE 5-COLUMN CLO / LO / SLO / ASSESSMENT ANALYSIS TABLE */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
        <div className="px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setShowStep1Analysis((prev) => !prev)}
            className="flex-1 text-left space-y-0.5 cursor-pointer"
          >
            <div className="text-xs font-semibold text-blue-800 tabular-nums">
              ขั้นตอนที่ 1 (OBE) · วิเคราะห์ไฟล์ มคอ.3 และ Course Schedule จัดทำตาราง CLO, LO, SLO และวิธีการประเมินผลรายข้อ (สัปดาห์ที่ 1–{weeksList.length})
            </div>
            <div className="text-sm font-semibold text-slate-900">
              ตารางวิเคราะห์ผลลัพธ์การเรียนรู้ 5 คอลัมน์ (สัปดาห์ | CLO | LO | SLO | วิธีการวัดและประเมินผลในแต่ละสัปดาห์)
            </div>
          </button>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isBusy || weeksList.length === 0}
              onClick={() => void handleRunObeAnalysis()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {busyMode === 'obe-analysis' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>กำลังวิเคราะห์ OBE ด้วย AI...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>
                    {obeAnalysis
                      ? 'วิเคราะห์ตาราง OBE ใหม่ด้วย AI'
                      : "วิเคราะห์ OBE รายข้อด้วย AI (Bloom's Taxonomy)"}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowStep1Analysis((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <span>{showStep1Analysis ? 'ซ่อนตารางวิเคราะห์' : 'แสดงตารางวิเคราะห์'}</span>
              {showStep1Analysis ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {showStep1Analysis && (
          <div className="px-6 pb-6 pt-4 border-t border-slate-200 space-y-5">
            {/* 1. Course Metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-500">รหัสและชื่อรายวิชา</div>
                <div className="mt-0.5 font-semibold text-slate-900">{courseDisplay}</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-500">จำนวนหน่วยกิต</div>
                <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                  {tqf.generalInfo.credits || syllabus.courseInfo.credits || 'ไม่ระบุ'}
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-500">หลักสูตร / ชั้นปี / ภาคการศึกษา</div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {tqf.generalInfo.curriculumAndType || tqf.generalInfo.semesterAndYear || syllabus.courseInfo.semester || 'ไม่ระบุ'}
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-500">สถานะหัวข้อ มคอ.3 vs Course Schedule</div>
                <div className="mt-0.5 font-semibold tabular-nums text-slate-900">
                  {weeksList.filter((w) => w.hasTopicMismatch).length > 0 ? (
                    <span className="text-amber-700">
                      พบความต่าง {weeksList.filter((w) => w.hasTopicMismatch).length} สัปดาห์ (พร้อมบูรณาการ)
                    </span>
                  ) : (
                    <span className="text-emerald-700">สอดคล้องกันทุกสัปดาห์</span>
                  )}
                </div>
              </div>
            </div>

            {/* 2. Summary of ALL Course CLOs (Count + Per-Item + Assessment Weights & Weeks) & LO Overview */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-xs font-semibold text-slate-800">
                  <span>สรุป CLO หลักของรายวิชาทั้งหมด (พร้อมสัดส่วนคะแนนและสัปดาห์ประเมินจาก มคอ.3)</span>
                  <span className="font-mono text-blue-800 tabular-nums shrink-0">
                    {obeAnalysis?.cloSummaryCount || tqf.aimsAndObjectives.clos.length} ข้อ
                  </span>
                </div>
                <div className="p-3.5 space-y-2.5 text-xs max-h-56 overflow-y-auto">
                  {obeAnalysis?.cloSummaryItems && obeAnalysis.cloSummaryItems.length > 0 ? (
                    <ol className="list-decimal pl-4 space-y-1.5 text-slate-700 leading-relaxed">
                      {obeAnalysis.cloSummaryItems.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ol>
                  ) : tqf.aimsAndObjectives.clos.length > 0 ? (
                    <ul className="space-y-1.5 text-slate-700">
                      {tqf.aimsAndObjectives.clos.map((c, idx) => (
                        <li key={idx} className="leading-relaxed">
                          <strong className="font-mono text-slate-900">{c.code}:</strong> {c.description}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="text-slate-500">ไม่พบรายการ CLO ใน มคอ.3</div>
                  )}
                  {(tqf.teachingAndAssessmentPlan.assessmentPlan || []).length > 0 && (
                    <div className="pt-2 border-t border-slate-200">
                      <div className="font-semibold text-slate-800 mb-1">
                        สัดส่วนคะแนนและสัปดาห์ประเมิน (หมวด 5 มคอ.3):
                      </div>
                      <ul className="space-y-1 text-slate-600 tabular-nums">
                        {tqf.teachingAndAssessmentPlan.assessmentPlan.map((a, idx) => (
                          <li key={idx}>
                            • {a.assessmentMethod || 'การประเมินผล'}:{' '}
                            <strong className="text-slate-800">
                              {a.percentageText || (a.percentage !== null ? `${a.percentage}%` : '-')}
                            </strong>
                            {a.assessmentWeek ? ` · สัปดาห์ ${a.assessmentWeek}` : ''}
                            {a.learningOutcome ? ` (${a.learningOutcome})` : ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-xs font-semibold text-slate-800">
                  <span>หลักการแยกแยะ CLO (มคอ.3) · LO และ SLO (Course Syllabus)</span>
                  <span className="font-mono text-emerald-700 tabular-nums shrink-0">
                    เชื่อมโยงซ้ำข้ามสัปดาห์ {crossWeekObeAnalysis.recurringItems.length} รายการ
                  </span>
                </div>
                <div className="p-3.5 space-y-2.5 text-xs max-h-56 overflow-y-auto text-slate-700 leading-relaxed">
                  <div className="grid grid-cols-1 gap-2">
                    <div className="p-2.5 rounded-md bg-slate-50 border border-slate-200">
                      <div className="font-semibold text-slate-900">1. CLO (ภาพรวมระดับรายวิชา — จาก มคอ.3 เท่านั้น)</div>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        อ้างอิงตามจำนวนข้อจริงใน มคอ.3 ({tqf.aimsAndObjectives.clos.length} ข้อ) ไม่เพิ่มหรือลดจำนวนข้อเอง และไม่คัดลอก CLO ไปวางแทน LO ประจำสัปดาห์
                      </p>
                    </div>
                    <div className="p-2.5 rounded-md bg-blue-50/60 border border-blue-200/80">
                      <div className="font-semibold text-blue-950">2. LO ประจำสัปดาห์ (ดึงจาก Course Syllabus — แคบกว่า CLO)</div>
                      <p className="text-[11px] text-slate-700 mt-0.5">
                        สกัดเฉพาะผลลัพธ์การเรียนรู้ประจำสัปดาห์จาก Course Syllabus หาก LO ข้อเดิมถูกใช้ซ้ำในหลายสัปดาห์ ระบบจะคงรหัสเดิมไว้ให้ตรงกันทุกสัปดาห์
                      </p>
                    </div>
                    <div className="p-2.5 rounded-md bg-emerald-50/60 border border-emerald-200/80">
                      <div className="font-semibold text-emerald-950">3. SLO ระดับหัวข้อย่อย (Bloom&apos;s Taxonomy — แคบกว่า LO)</div>
                      <p className="text-[11px] text-slate-700 mt-0.5">
                        สกัดจากหัวข้อย่อยและกิจกรรมใน Course Syllabus ด้วยคำกริยาที่วัดผลได้จริง พร้อมติดตามความเชื่อมโยงข้ามสัปดาห์
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Mismatch Observation Banner (if TQF and Course Schedule differ) */}
            {(obeAnalysis?.mismatchOverview || weeksList.some((w) => w.hasTopicMismatch)) && (
              <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-lg text-xs text-amber-950 space-y-1">
                <div className="flex items-center gap-2 font-semibold text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>ข้อสังเกตความสอดคล้องของหัวข้อระหว่าง มคอ.3 และ Course Schedule</span>
                </div>
                <p className="pl-6 text-slate-700 leading-relaxed">
                  {obeAnalysis?.mismatchOverview ||
                    `พบหัวข้อที่ไม่ตรงกันระหว่าง มคอ.3 และ Course Schedule จำนวน ${weeksList.filter((w) => w.hasTopicMismatch).length} สัปดาห์ — ระบบเสนอแนวทางบูรณาการโดยใช้หัวข้อจาก Course Schedule เป็นแกนหลัก แล้วดึงหัวข้อที่เกี่ยวข้องพร้อม CLO จาก มคอ.3 มาผนวกเข้าด้วยกัน`}
                </p>
              </div>
            )}

            {/* 3. Mandatory 5-Column Weekly OBE Analysis Table (Weeks 1–15) */}
            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="font-semibold text-slate-800">
                  ตารางวิเคราะห์ผลลัพธ์การเรียนรู้และการประเมินผลรายสัปดาห์ (สัปดาห์ที่ 1–{weeksList.length}) — คลิกแถวเพื่อเลือกสัปดาห์
                </div>
                <div className="text-[11px] text-slate-500 tabular-nums">
                  {obeAnalysis
                    ? `วิเคราะห์เชิงลึกด้วย AI แล้วเมื่อ ${new Date(obeAnalysis.generatedAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}`
                    : 'แสดงโครงสร้างเบื้องต้นจาก มคอ.3 + Course Schedule (กดปุ่มด้านบนเพื่อสกัด Bloom\'s Taxonomy เชิงลึกด้วย AI)'}
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-[28rem] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[960px]">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-800 font-semibold">
                      <th className="py-2.5 px-3 w-44">สัปดาห์</th>
                      <th className="py-2.5 px-3 w-52">CLO</th>
                      <th className="py-2.5 px-3 w-56">LO</th>
                      <th className="py-2.5 px-3 w-64">SLO (Bloom&apos;s Taxonomy)</th>
                      <th className="py-2.5 px-3">วิธีการวัดและประเมินผลในแต่ละสัปดาห์</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {weeksList.map((w, idx) => {
                      const isSel = w.index === selectedWeekIndex;
                      const row = obeWeeklyTableRows[idx];
                      return (
                        <tr
                          key={w.index}
                          onClick={() => !isBusy && handleSelectWeek(w.index)}
                          className={`align-top transition-colors ${
                            isSel
                              ? 'bg-blue-50/70'
                              : 'hover:bg-slate-50/80 cursor-pointer'
                          }`}
                        >
                          <td className="py-2.5 px-3 space-y-1">
                            <div className="font-mono font-semibold text-slate-900 tabular-nums">
                              {row?.weekLabel || w.week}
                            </div>
                            {isSel && (
                              <div className="text-[11px] font-semibold text-blue-800">
                                กำลังเลือกสัปดาห์นี้
                              </div>
                            )}
                            <div className="text-[11px] text-slate-700 leading-snug font-medium">
                              {w.mainTopic || '-'}
                            </div>
                            {w.hasTopicMismatch && (
                              <div className="text-[11px] text-amber-700 leading-snug">
                                มคอ.3: {w.tqfTopic}
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-slate-700 leading-relaxed space-y-1">
                            <div className="text-[11px] font-semibold text-slate-900 tabular-nums">
                              CLO หลักประจำสัปดาห์: มีทั้งหมด {row?.cloCount ?? 0} ข้อ
                            </div>
                            <ol className="list-decimal pl-4 space-y-1 text-[11px]">
                              {(row?.cloItems || []).map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ol>
                          </td>

                          <td className="py-2.5 px-3 text-slate-700 leading-relaxed space-y-1">
                            <div className="text-[11px] font-semibold text-slate-900 tabular-nums">
                              LO ประจำสัปดาห์ (Syllabus): {row?.loCount ?? 0} ข้อ
                            </div>
                            <ol className="list-decimal pl-4 space-y-1 text-[11px]">
                              {(row?.loItems || []).map((item, i) => {
                                const codeMatch = item.match(/^(LO\s*\d+(?:\.\d+)?)/i);
                                const codeKey = codeMatch
                                  ? `LO:${codeMatch[1].replace(/\s+/g, ' ').toUpperCase()}`
                                  : '';
                                const sharedWeeks = codeKey
                                  ? crossWeekObeAnalysis.itemWeeksByKey[codeKey]
                                  : undefined;
                                return (
                                  <li key={i}>
                                    <span>{item}</span>
                                    {sharedWeeks && sharedWeeks.length >= 2 && (
                                      <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[10px] font-medium text-blue-800 tabular-nums">
                                        ซ้ำกับสัปดาห์ {sharedWeeks.join(', ')}
                                      </span>
                                    )}
                                  </li>
                                );
                              })}
                            </ol>
                          </td>

                          <td className="py-2.5 px-3 text-slate-800 leading-relaxed space-y-1">
                            <div className="text-[11px] font-semibold text-blue-900 tabular-nums">
                              SLO หัวข้อย่อย (Bloom&apos;s): {row?.sloCount ?? 0} ข้อ
                            </div>
                            <ol className="list-decimal pl-4 space-y-1 text-[11px]">
                              {(row?.sloItems || []).map((item, i) => {
                                const codeMatch = item.match(/^(SLO\s*\d+(?:\.\d+)?)/i);
                                const codeKey = codeMatch
                                  ? `SLO:${codeMatch[1].replace(/\s+/g, ' ').toUpperCase()}`
                                  : '';
                                const sharedWeeks = codeKey
                                  ? crossWeekObeAnalysis.itemWeeksByKey[codeKey]
                                  : undefined;
                                return (
                                  <li key={i}>
                                    <span>{item}</span>
                                    {sharedWeeks && sharedWeeks.length >= 2 && (
                                      <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-medium text-emerald-800 tabular-nums">
                                        ซ้ำกับสัปดาห์ {sharedWeeks.join(', ')}
                                      </span>
                                    )}
                                  </li>
                                );
                              })}
                            </ol>
                          </td>

                          <td className="py-2.5 px-3 text-slate-700 leading-relaxed space-y-1">
                            <div className="text-[11px] font-semibold text-emerald-900 tabular-nums">
                              การวัดและประเมินผล: {row?.assessmentCount ?? 0} วิธี
                            </div>
                            <ol className="list-decimal pl-4 space-y-1 text-[11px]">
                              {(row?.assessmentItems || []).map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ol>
                            {row?.mismatchNote && (
                              <div className="pt-1 text-[11px] text-amber-800">
                                ข้อสังเกต: {row.mismatchNote}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Cross-Week LO/SLO Linkage Visualization (Shows recurring LO/SLO codes preserved across weeks) */}
              {crossWeekObeAnalysis.recurringItems.length > 0 && (
                <div className="border border-blue-200 bg-blue-50/40 rounded-lg p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-blue-950">
                      <GitBranch className="w-4 h-4 text-blue-700 shrink-0" />
                      <span>
                        แผนภาพเชื่อมโยงความสัมพันธ์ LO / SLO ที่ใช้ซ้ำข้ามสัปดาห์ (คงรหัสเดิมเมื่อเกิดซ้ำ ·{' '}
                        {crossWeekObeAnalysis.recurringItems.length} รายการ)
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-600">
                      แสดงผลลัพธ์การเรียนรู้ที่พัฒนาต่อเนื่องหลายสัปดาห์ในรายวิชา
                    </span>
                  </div>
                  <div className="overflow-x-auto bg-white border border-slate-200 rounded-md">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                          <th className="py-2 px-3 w-28 whitespace-nowrap">รหัสเดิม (คงที่)</th>
                          <th className="py-2 px-3">รายละเอียดผลลัพธ์การเรียนรู้</th>
                          <th className="py-2 px-3 w-64 whitespace-nowrap">สัปดาห์ที่เชื่อมโยงร่วมกัน</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {crossWeekObeAnalysis.recurringItems.slice(0, 12).map((link, idx) => (
                          <tr key={idx} className="align-top">
                            <td className="py-2 px-3 font-mono font-semibold text-blue-900 whitespace-nowrap">
                              {link.canonicalCode}
                            </td>
                            <td className="py-2 px-3 text-slate-700 leading-relaxed">{link.text}</td>
                            <td className="py-2 px-3">
                              <div className="flex flex-wrap gap-1">
                                {link.weeks.map((wkNum) => (
                                  <button
                                    key={wkNum}
                                    type="button"
                                    onClick={() => !isBusy && handleSelectWeek(wkNum - 1)}
                                    className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 cursor-pointer tabular-nums"
                                  >
                                    ส.{wkNum}
                                  </button>
                                ))}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Step 1 Interactive Decision Prompt */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 leading-relaxed">
                <strong className="text-slate-900">รอการยืนยันเลือกสัปดาห์:</strong>{' '}
                &ldquo;ต้องการเลือกสร้างเอกสารประกอบการสอนของสัปดาห์ใด? (และหากหัวข้อใน มคอ.3 กับ Course Syllabus ต่างกัน ต้องการให้บูรณาการทั้ง 2 หัวข้อเข้าด้วยกันหรือไม่?)&rdquo; — คลิกเลือกสัปดาห์จากตารางด้านบน แล้วกดวางโครงร่าง (Blueprint) หรือสร้างฉบับเต็มได้ในส่วนถัดไป
              </div>
            </div>
          </div>
        )}
      </section>

      {/* SECTION 2: SELECTED WEEK DETAILS & PER-SUBTOPIC TABLE (READ / EDIT / REGENERATE) */}
      {weeksList.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 no-print">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <div className="text-xs font-medium text-blue-800">
                กำลังจัดการ: {currentWeekRecord.weekLabel} ({subtopicsList.length} หัวข้อย่อยจากขั้นตอนที่ 2)
              </div>
              <h3 className="mt-0.5 text-lg font-semibold text-slate-900">
                {currentWeekRecord.mainTopic || currentWeekRecord.weekLabel}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleGenerateAllWeeks()}
                title={`สร้างเนื้อหาเอกสารประกอบการสอนครบทั้ง ${courseStats.totalWeeks} สัปดาห์ต่อเนื่องอัตโนมัติ`}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
              >
                {busyMode === 'all-weeks-batch' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Layers className="w-3.5 h-3.5" />
                )}
                <span>สร้างเนื้อหาครบสัปดาห์ ({courseStats.completedWeeks}/{courseStats.totalWeeks})</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleGenerateCurrentWeekAllSubtopics(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>สร้างเนื้อหาครบทุกหัวข้อย่อยในสัปดาห์นี้</span>
              </button>

              {confirmRegenWeek ? (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-300">
                  <span className="text-xs font-medium text-amber-900 whitespace-nowrap">
                    ยืนยันสร้างเนื้อหาสัปดาห์นี้ใหม่ทั้งหมด?
                  </span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleGenerateCurrentWeekAllSubtopics(true)}
                    className="px-2.5 py-1 rounded text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    ยืนยัน
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setConfirmRegenWeek(false)}
                    className="px-2 py-1 rounded text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                  >
                    ยกเลิก
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    const weekHasAnyContent = Object.values(
                      currentWeekRecord.subtopicRecords || {}
                    ).some((r) => Boolean(r?.blueprint) || (r?.sections?.length || 0) > 0);
                    if (weekHasAnyContent) {
                      setConfirmRegenWeek(true);
                    } else {
                      void handleGenerateCurrentWeekAllSubtopics(true);
                    }
                  }}
                  title="สร้างเนื้อหาเอกสารประกอบการสอนของสัปดาห์นี้ใหม่อีกครั้งทั้งหมด (เขียนทับเนื้อหาเดิม)"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {busyMode === 'week-batch' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>สร้างเนื้อหาใหม่อีกครั้ง</span>
                </button>
              )}
            </div>
          </div>

          {/* Week main topic + CLOs quick edit */}
          {weeksList[selectedWeekIndex]?.hasTopicMismatch && (
            <div className="p-3.5 bg-amber-50/80 border border-amber-200 rounded-lg space-y-2 text-xs">
              <div className="flex items-start gap-2 text-amber-900 font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  แจ้งเตือน: หัวข้อใน มคอ.3 และ Course Schedule ของ {currentWeekRecord.weekLabel} ไม่ตรงกัน
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pl-6 text-slate-700">
                <div>
                  <strong className="text-slate-900">Course Schedule (แกนหลัก):</strong>{' '}
                  {weeksList[selectedWeekIndex]?.mainTopic || '-'}
                </div>
                <div>
                  <strong className="text-slate-900">มคอ.3:</strong>{' '}
                  {weeksList[selectedWeekIndex]?.tqfTopic || '-'}
                </div>
              </div>
              <label className="pl-6 flex items-center gap-2 text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={integrateTqfMismatch}
                  onChange={(e) => setIntegrateTqfMismatch(e.target.checked)}
                  className="rounded border-amber-400 text-blue-800 focus:ring-blue-700"
                />
                <span>
                  บูรณาการโดยใช้หัวข้อจาก <strong>Course Schedule</strong> เป็นแกนหลัก และดึงหัวข้อที่เกี่ยวข้องพร้อม <strong>CLO จาก มคอ.3</strong> มาผนวกเข้าด้วยกัน (แนะนำ)
                </span>
              </label>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tb-week-topic" className="block text-xs font-semibold text-slate-700 mb-1">
                หัวข้อการสอนหลักประจำ {currentWeekRecord.weekLabel}
              </label>
              <input
                id="tb-week-topic"
                type="text"
                value={currentWeekRecord.mainTopic}
                onChange={(e) => updateCurrentWeekFields({ mainTopic: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label htmlFor="tb-week-clos" className="block text-xs font-semibold text-slate-700 mb-1">
                ผลลัพธ์การเรียนรู้ประจำสัปดาห์นี้ (CLO / LO / SLO)
              </label>
              <input
                id="tb-week-clos"
                type="text"
                value={currentWeekRecord.closAndIndicators.replace(/\n+/g, ' | ')}
                onChange={(e) => updateCurrentWeekFields({ closAndIndicators: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          {/* Per-Subtopic Action Table: READ · EDIT · REGENERATE */}
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-2.5 px-3 w-20 whitespace-nowrap">ลำดับ</th>
                  <th className="py-2.5 px-3">หัวข้อย่อยประจำสัปดาห์ (ขั้นตอนที่ 2)</th>
                  <th className="py-2.5 px-3 w-44 whitespace-nowrap">สถานะตำรา (≥ {targetPages} หน้า)</th>
                  <th className="py-2.5 px-3 w-24 text-right whitespace-nowrap">ภาพประกอบ</th>
                  <th className="py-2.5 px-3 w-72 text-right whitespace-nowrap">อ่าน · แก้ไข · สร้างใหม่</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subtopicsList.map((subTitle, idx) => {
                  const rec = subtopicRecords[idx];
                  const isActive = idx === safeActiveSubtopicIdx;
                  const chDone = rec?.sections.length || 0;
                  const chTotal = rec?.blueprint?.chapters.length || 0;
                  const imgCount =
                    rec?.sections.reduce((s, sec) => s + (sec.illustrations?.length || 0), 0) || 0;
                  const estPages = estimateA4PagesFromRecord(rec);
                  const hasContent = Boolean(rec?.blueprint || chDone > 0);
                  const isFull = isSubtopicComplete(rec);
                  const isConfirmingRegen = confirmRegenSubtopicIdx === idx;

                  return (
                    <tr
                      key={idx}
                      className={`align-middle transition-colors ${
                        isActive ? 'bg-blue-50/60' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        หัวข้อย่อย {idx + 1}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={subTitle}
                          onChange={(e) => handleUpdateSubtopicTitle(idx, e.target.value)}
                          onFocus={() => setActiveSubtopicIndex(idx)}
                          className="w-full px-2.5 py-1.5 text-xs sm:text-sm bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-blue-700"
                        />
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap tabular-nums">
                        {isFull ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              ครบ {chDone}/{chTotal} ตอน (≈ {estPages} หน้า)
                            </span>
                          </span>
                        ) : rec?.blueprint ? (
                          <span className="text-blue-800 font-medium">
                            เขียนแล้ว {chDone}/{chTotal} ตอน (≈ {estPages} หน้า)
                          </span>
                        ) : (
                          <span className="text-slate-500">ยังไม่สร้างเนื้อหา</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 justify-end">
                          <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
                          <span>{imgCount} ภาพ</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {isConfirmingRegen ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="text-[11px] text-amber-800 font-medium">ยืนยันสร้างใหม่?</span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleGenerateFullSubtopic(idx, true)}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 rounded-md disabled:opacity-50 cursor-pointer"
                            >
                              ยืนยัน
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRegenSubtopicIdx(null)}
                              className="px-2 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                            >
                              ยกเลิก
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            {/* ปุ่มอ่าน */}
                            <button
                              type="button"
                              disabled={!hasContent}
                              onClick={() => handleReadSubtopic(idx)}
                              title="อ่านเอกสารตำราของหัวข้อย่อยนี้"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-blue-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>อ่าน</span>
                            </button>

                            {/* ปุ่มแก้ไข */}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleOpenEditSubtopic(idx)}
                              title="แก้ไขเนื้อหาตำราของหัวข้อย่อยนี้"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-blue-800 disabled:opacity-40 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>แก้ไข</span>
                            </button>

                            {/* ปุ่มสร้างใหม่ / สร้างเนื้อหา */}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                if (hasContent) {
                                  setConfirmRegenSubtopicIdx(idx);
                                } else {
                                  void handleGenerateFullSubtopic(idx, false);
                                }
                              }}
                              title={
                                hasContent
                                  ? 'สร้างเนื้อหาตำราและภาพประกอบของหัวข้อย่อยนี้ใหม่ทั้งหมด'
                                  : 'สร้างตำราเรียนฉบับเต็ม ≥ 20 หน้า พร้อมภาพประกอบสำหรับหัวข้อย่อยนี้'
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors disabled:opacity-50 cursor-pointer ${
                                hasContent
                                  ? 'text-blue-800 bg-white border-blue-200 hover:bg-blue-50'
                                  : 'text-white bg-blue-800 border-blue-800 hover:bg-blue-900'
                              }`}
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>{hasContent ? 'สร้างใหม่' : 'สร้างเนื้อหา'}</span>
                            </button>

                            {subtopicsList.length > 1 && (
                              <button
                                type="button"
                                disabled={isBusy}
                                title="ลบหัวข้อย่อยนี้"
                                onClick={() => handleRemoveSubtopic(idx)}
                                className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-40 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Add Subtopic inline */}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newSubtopicInput}
              onChange={(e) => setNewSubtopicInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddSubtopic();
                }
              }}
              placeholder={`เพิ่มหัวข้อย่อยใหม่ใน ${currentWeekRecord.weekLabel}...`}
              className="flex-1 px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
            />
            <button
              type="button"
              onClick={handleAddSubtopic}
              disabled={!newSubtopicInput.trim() || isBusy}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>เพิ่มหัวข้อย่อย</span>
            </button>
          </div>
        </section>
      )}

      {/* SECTION 3: INLINE SUBTOPIC CONTENT EDITOR (WHEN "แก้ไข" IS CLICKED) */}
      {isEditingCurrentSubtopic && editDraft && (
        <section
          ref={editorAnchorRef}
          id="tb-editor-panel"
          className="bg-white border-2 border-blue-700/30 rounded-xl p-6 space-y-5 scroll-mt-24 no-print"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <div className="text-xs font-semibold text-blue-800">
                โหมดแก้ไขเนื้อหา · {currentWeekRecord.weekLabel} · หัวข้อย่อยที่ {safeActiveSubtopicIdx + 1}
              </div>
              <h3 className="mt-0.5 text-lg font-semibold text-slate-900">
                แก้ไขตำราเรียน: {activeSubtopicTitle}
              </h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSaveEditDraft}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>บันทึกการแก้ไข</span>
              </button>
              <button
                type="button"
                onClick={() => setEditDraft(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>ยกเลิก</span>
              </button>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ชื่อเอกสารตำราเรียนของหัวข้อย่อยนี้
              </label>
              <input
                type="text"
                value={editDraft.title}
                onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ส่วนที่ 1: โครงร่าง แผนผังจำนวนหน้า และแผนภาพประกอบ (Markdown)
              </label>
              <textarea
                rows={6}
                value={editDraft.blueprintMarkdown}
                onChange={(e) => setEditDraft({ ...editDraft, blueprintMarkdown: e.target.value })}
                className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-slate-50/40 border border-slate-300 rounded-lg text-slate-900 leading-relaxed focus:outline-none focus:border-blue-700"
              />
            </div>

            <div className="space-y-4 pt-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-900">
                  เนื้อหาตำราเรียนแต่ละตอน ({editDraft.sections.length} ตอน)
                </h4>
                <button
                  type="button"
                  onClick={handleAddDraftSection}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-800 bg-white border border-blue-200 rounded-md hover:bg-blue-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มตอนใหม่</span>
                </button>
              </div>

              {editDraft.sections.map((dSec, sIdx) => (
                <div
                  key={dSec.number}
                  className="p-4 bg-slate-50/60 border border-slate-200 rounded-lg space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <input
                      type="text"
                      value={dSec.title}
                      onChange={(e) => {
                        const nextSecs = editDraft.sections.map((item, i) =>
                          i === sIdx ? { ...item, title: e.target.value } : item
                        );
                        setEditDraft({ ...editDraft, sections: nextSecs });
                      }}
                      className="flex-1 px-3 py-1.5 text-sm font-semibold bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-blue-700"
                    />
                    <span className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                      {countWordsClient(dSec.markdown).toLocaleString()} คำ
                    </span>
                  </div>
                  <textarea
                    rows={12}
                    value={dSec.markdown}
                    onChange={(e) => {
                      const nextSecs = editDraft.sections.map((item, i) =>
                        i === sIdx ? { ...item, markdown: e.target.value } : item
                      );
                      setEditDraft({ ...editDraft, sections: nextSecs });
                    }}
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 leading-relaxed focus:outline-none focus:border-blue-700"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditDraft(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={handleSaveEditDraft}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>บันทึกการแก้ไขทั้งหมด</span>
            </button>
          </div>
        </section>
      )}

      {/* SECTION 4: ACTIVE SUBTOPIC BLUEPRINT & CHAPTER CONTROL */}
      {!blueprint && !isEditingCurrentSubtopic && weeksList.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3 no-print">
          <div className="text-sm font-semibold text-slate-900">
            {currentWeekRecord.weekLabel} · หัวข้อย่อยที่ {safeActiveSubtopicIdx + 1}: "{activeSubtopicTitle}"
          </div>
          <p className="text-xs text-slate-600 max-w-xl mx-auto leading-relaxed">
            ยังไม่มีเนื้อหาตำราสำหรับหัวข้อย่อยนี้ เลือกสร้างแบบ <strong>2 เฟส (วางโครงร่างก่อน)</strong> หรือ{' '}
            <strong>สร้างเนื้อหาฉบับเต็ม ≥ {targetPages} หน้า A4 พร้อมภาพประกอบทันที</strong>
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleGenerateFullSubtopic(safeActiveSubtopicIdx, false)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 disabled:opacity-60 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>สร้างตำราฉบับเต็มทันที (≥ {targetPages} หน้า + ภาพประกอบ)</span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void runBlueprintOnly(safeActiveSubtopicIdx)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-blue-800 bg-white border border-blue-200 rounded-lg hover:bg-blue-50 disabled:opacity-60 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>วางโครงร่างเฟสที่ 1 ก่อน</span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleOpenEditSubtopic(safeActiveSubtopicIdx)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>เขียน/แก้ไขเอง</span>
            </button>
          </div>
        </section>
      )}

      {blueprint && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 no-print">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-lg font-semibold text-slate-900">
                {currentWeekRecord.weekLabel || `สัปดาห์ที่ ${selectedWeekIndex + 1}`}
              </h3>
            </div>

            {/* Active Subtopic Export & Edit Toolbar */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleOpenEditSubtopic(safeActiveSubtopicIdx)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>แก้ไขเนื้อหา</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleDownloadActiveWordA4()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Word หัวข้อย่อยนี้ (.doc A4)</span>
              </button>

              <button
                type="button"
                disabled={isBusy || isSigningInGoogle}
                onClick={() => void handleRequestSendToGoogleDocs('active')}
                title="ส่งหัวข้อย่อยนี้ไปยังโฟลเดอร์ Google Drive เป็นไฟล์ Google Docs พร้อมส่งลิงก์ URL กลับ"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-800 bg-white border border-blue-300 rounded-lg hover:bg-blue-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {busyMode === 'uploading-gdrive' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5 text-blue-700" />
                )}
                <span>ส่งไป Google Docs</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleDownloadTeachingPlanSeparate('doc')}
                title="ส่งออกแผนบริหารการสอน 90 นาทีและตารางเชื่อมโยง OBE แยกเป็นเอกสารต่างหาก (ไม่ปนกับตำราเรียนผู้เรียน)"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 text-slate-600" />
                <span>ส่งออกแผนการสอน/OBE (แยกชุด Word)</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => setInstructorReviewTriggerCount((c) => c + 1)}
                title="เปิดอาจารย์ผู้ตรวจและปรับปรุงเนื้อหาเพื่อตรวจความสอดคล้อง LO/CLO/SLO และแก้ไขเฉพาะจุด"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>ตรวจสอบและปรับปรุงอีกครั้ง</span>
              </button>

              {allStage5GoogleDocs.length > 0 && (
                <button
                  type="button"
                  disabled={isBusy || isSigningInGoogle}
                  onClick={() => void handleDownloadAllUploadedGoogleDocs('docx')}
                  title="ดาวน์โหลดเอกสารทั้งหมดที่ส่งไป Google Docs ในครั้งเดียวโดยไม่ต้องเลือกทีละส่วน"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
                >
                  {busyMode === 'downloading-gdrive' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>
                    ดาวน์โหลดทั้งหมดที่ส่งไป Google Docs ({allStage5GoogleDocs.length})
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Pre-Export Quality Audit & Post-Export Verification Panel */}
          {activePreExportAudit && sections.length > 0 && (
            <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/80 space-y-2.5 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <ShieldCheck
                    className={`w-4 h-4 shrink-0 ${
                      activePreExportAudit.passed ? 'text-emerald-700' : 'text-amber-600'
                    }`}
                  />
                  <span>
                    ตรวจสอบความสมบูรณ์ของเอกสารก่อนส่งออก (คะแนนความพร้อม {activePreExportAudit.score}/100)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 tabular-nums">
                  <span>ตัด Prompt/โค้ดดิบ &amp; ป้าย CLO ในหัวข้อแล้ว</span>
                  <span aria-hidden="true">·</span>
                  <span>ตาราง {activePreExportAudit.stats.tableCount} ตาราง</span>
                  <span aria-hidden="true">·</span>
                  <span>ภาพประกอบ {activePreExportAudit.stats.illustrationCount} ภาพ</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    อ้างอิงในเนื้อหา {activePreExportAudit.stats.inTextCitationCount} จุด
                    {activePreExportAudit.stats.hasReferencesSection ? ' · มีบรรณานุกรม APA 7th' : ''}
                  </span>
                </div>
              </div>

              {activePreExportAudit.issues.length > 0 && (
                <ul className="space-y-1 text-[11px] pl-6">
                  {activePreExportAudit.issues.map((issue, idx) => (
                    <li
                      key={idx}
                      className={
                        issue.severity === 'auto-fixed' ? 'text-emerald-800' : 'text-amber-800 font-medium'
                      }
                    >
                      {issue.severity === 'auto-fixed' ? '✓ ' : '⚠ '}
                      {issue.message}
                    </li>
                  ))}
                </ul>
              )}

              {lastExportVerification && (
                <div
                  className={`mt-2 p-2.5 rounded-md border text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    lastExportVerification.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="font-semibold">
                      ผลตรวจสอบไฟล์หลังส่งออกล่าสุด ({lastExportVerification.format.toUpperCase()}):{' '}
                      {lastExportVerification.fileName}
                    </div>
                    <div className="text-slate-700">
                      {lastExportVerification.verifiedChecks.join(' · ')}
                      {lastExportVerification.warnings.length > 0
                        ? ` · คำเตือน: ${lastExportVerification.warnings.join(', ')}`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLastExportVerification(null)}
                    className="text-slate-500 hover:text-slate-800 self-end sm:self-center cursor-pointer"
                    aria-label="ปิดแถบผลตรวจ"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Instructor Content Reviewer & Refiner Panel (Constructive Alignment + Iterative Fix) */}
          {(blueprint || sections.length > 0) && (
            <InstructorReviewPanel
              context="stage5"
              weekNumber={selectedWeekIndex + 1}
              subtopicIndex={safeActiveSubtopicIdx}
              tqfData={tqf}
              syllabusData={syllabus}
              stage3Mapping={stage3Mapping ?? null}
              stage5Textbook={
                activeRecord
                  ? {
                      title: activeRecord.blueprint?.title || `ตำราประกอบการสอน ${courseDisplay}`,
                      subtitle: activeRecord.blueprint?.subtitle || currentWeekRecord.weekLabel,
                      weekLabel: currentWeekRecord.weekLabel,
                      selectedWeekIndex,
                      activeSubtopicIndex: safeActiveSubtopicIdx,
                      generatedAt: activeRecord.updatedAt,
                      config: activeRecord.config,
                      blueprint: activeRecord.blueprint ?? undefined,
                      sections: activeRecord.sections,
                      subtopicRecords: currentWeekRecord.subtopicRecords,
                      weekRecords,
                      fullMarkdown: activeRecord.sections.map((s) => s.markdown).join('\n\n'),
                      documentVersion: activeRecord.documentVersion ?? 1,
                      documentContentHash: activeRecord.documentContentHash,
                      lockedSectionNumbers: activeRecord.lockedSectionNumbers,
                      userEditedSectionNumbers: activeRecord.userEditedSectionNumbers,
                      lastManualEditAt: activeRecord.lastManualEditAt,
                      versionHistory: activeRecord.versionHistory,
                      instructorReviewHistory: activeRecord.instructorReviewHistory,
                      latestReviewAt: activeRecord.latestReviewAt,
                      latestReviewDocVersion: activeRecord.latestReviewDocVersion,
                    }
                  : generatedTextbook
              }
              stage6Slides={stage6Slides}
              onUpdateStage5Textbook={handleInstructorReviewDocUpdate}
              onUpdateStage6Slides={onUpdateStage6Slides}
              onToggleSectionLock={handleToggleSectionLock}
              externalTriggerCount={instructorReviewTriggerCount}
            />
          )}

          {/* 3-Part (or More) Generation Table (Step 3 of Workflow) */}
          {(() => {
            const extraSectionChapters = sections
              .filter((s) => !blueprint.chapters.some((ch) => ch.chapterNumber === s.number))
              .map((s) => ({
                chapterNumber: s.number,
                title: s.title,
                targetPages: s.targetPages || 4,
                targetWords: Math.max(1500, s.wordCount || 1600),
                subtopicsCovered: [] as string[],
                isFinalSection: false,
              }));
            const tableChapters = [...blueprint.chapters, ...extraSectionChapters].sort(
              (a, b) => a.chapterNumber - b.chapterNumber
            );
            const sortedWrittenSections = [...sections].sort((a, b) => a.number - b.number);
            const mergedPartLabel =
              sortedWrittenSections.length > 0
                ? sortedWrittenSections.map((s) => `ส่วนที่ ${s.number}`).join(', ')
                : '';

            return (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600">
                    {completedChapterCount === 0
                      ? `ยืนยันโครงร่าง ${blueprint.targetPages} หน้า A4 และแผนการสอน 90 นาทีนี้ เพื่อเริ่มเขียนเนื้อหาฉบับเต็มส่วนที่ 1 หรือไม่?`
                      : nextPendingChapter
                        ? `เขียนแล้ว ${completedChapterCount}/${tableChapters.length} ส่วน (${totalIllustrationsActive} ภาพประกอบ) — กด "ต่อ" เพื่อเขียน "${nextPendingChapter.title}" หรือไม่?`
                        : `เขียนเอกสารฉบับเต็มครบทั้ง ${tableChapters.length} ส่วนแล้ว (≈ ${estimatedPagesDisplay} หน้า A4 · ${totalIllustrationsActive} ภาพประกอบ · ข้อมูลและอ้างอิง APA 7th ≥ 10 แหล่ง ไม่เกิน 10 ปี ค.ศ. ${new Date().getFullYear() - 10}–${new Date().getFullYear()})`}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {confirmRegenActiveDoc ? (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-300">
                        <span className="text-xs font-medium text-amber-900 whitespace-nowrap">
                          ยืนยันสร้างเนื้อหาหัวข้อนี้ใหม่?
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleGenerateFullSubtopic(safeActiveSubtopicIdx, true)}
                          className="px-2.5 py-1 rounded text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                        >
                          ยืนยัน
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmRegenActiveDoc(false)}
                          className="px-2 py-1 rounded text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmRegenActiveDoc(true)}
                        title="สร้างโครงร่างและเนื้อหาเอกสารประกอบการสอนของหัวข้อนี้ใหม่อีกครั้งทั้งหมด"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {busyMode === 'subtopic' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>สร้างเนื้อหาใหม่อีกครั้ง</span>
                      </button>
                    )}

                    {sortedWrittenSections.length > 0 && (
                      <button
                        type="button"
                        disabled={isBusy || isSigningInGoogle}
                        onClick={() => void handleRequestSendToGoogleDocs('merged-parts')}
                        title={`รวม ${mergedPartLabel} ทั้งหมดพร้อมภาพประกอบเป็นเอกสาร Google Docs ไฟล์เดียวกัน`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer tabular-nums"
                      >
                        {busyMode === 'uploading-gdrive' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CloudUpload className="w-3.5 h-3.5" />
                        )}
                        <span>
                          ส่งไป Google Docs ทั้งหมดรวมไฟล์เดียว ({sortedWrittenSections.length} ส่วน)
                        </span>
                      </button>
                    )}

                    {nextPendingChapter && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleGenerateChapter(nextPendingChapter.chapterNumber)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>
                            {completedChapterCount === 0
                              ? 'ยืนยันและเขียนส่วนที่ 1'
                              : `ต่อ: เขียนส่วนที่ ${nextPendingChapter.chapterNumber}`}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleGenerateFullSubtopic(safeActiveSubtopicIdx, false)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>เขียนต่อจนครบทุกส่วน</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                        <th className="py-2.5 px-3 w-20 whitespace-nowrap">ส่วนที่</th>
                        <th className="py-2.5 px-3">โครงสร้างบทเรียนและองค์ประกอบในแต่ละส่วน</th>
                        <th className="py-2.5 px-3 w-24 text-right whitespace-nowrap">โควตาหน้า</th>
                        <th className="py-2.5 px-3 w-24 text-right whitespace-nowrap">ภาพประกอบ</th>
                        <th className="py-2.5 px-3 w-40 whitespace-nowrap">สถานะ</th>
                        <th className="py-2.5 px-3 w-44 text-right whitespace-nowrap">ดำเนินการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tableChapters.map((ch) => {
                    const written = sections.find((s) => s.number === ch.chapterNumber);
                    const isGeneratingThis = activeChapterNum === ch.chapterNumber;
                    return (
                      <tr key={ch.chapterNumber} className="hover:bg-slate-50/60 align-top">
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                          ส่วนที่ {ch.chapterNumber}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">{ch.title}</div>
                          {ch.subtopicsCovered.length > 0 && (
                            <div className="mt-0.5 text-slate-500 leading-relaxed">
                              {ch.subtopicsCovered.join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                          {ch.targetPages} หน้า
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                          {written ? `${written.illustrations?.length || 0} ภาพ` : '2 ภาพ'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {isGeneratingThis ? (
                            <span className="inline-flex items-center gap-1.5 text-blue-700 font-medium">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>กำลังเขียนและวาดภาพ...</span>
                            </span>
                          ) : written ? (
                            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium tabular-nums">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{(written.wordCount || 0).toLocaleString()} คำ</span>
                            </span>
                          ) : (
                            <span className="text-slate-500">รอคำสั่งเขียน</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {written ? (
                            <div className="inline-flex items-center gap-2">
                              <a
                                href={`#tb-chapter-${ch.chapterNumber}`}
                                className="text-blue-800 hover:underline font-medium"
                              >
                                อ่าน
                              </a>
                              <span className="text-slate-300">|</span>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleOpenEditSubtopic(safeActiveSubtopicIdx)}
                                className="text-slate-700 hover:text-blue-800 disabled:opacity-50 cursor-pointer"
                              >
                                แก้ไข
                              </button>
                              <span className="text-slate-300">|</span>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleGenerateChapter(ch.chapterNumber)}
                                className="text-slate-600 hover:text-slate-900 disabled:opacity-50 cursor-pointer"
                              >
                                สร้างใหม่
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleGenerateChapter(ch.chapterNumber)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-blue-800 bg-white border border-slate-200 rounded-md hover:bg-blue-50 hover:border-blue-300 disabled:opacity-50 cursor-pointer"
                            >
                              <span>เขียนส่วนนี้</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {sortedWrittenSections.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 bg-emerald-50/70 border border-emerald-200 rounded-lg text-xs">
                <span className="text-emerald-900">
                  พร้อมรวม <strong className="font-semibold">{mergedPartLabel}</strong> ทั้งหมด ({sortedWrittenSections.length} ส่วน) เป็นเอกสาร Google Docs ไฟล์เดียวกัน
                </span>
                <button
                  type="button"
                  disabled={isBusy || isSigningInGoogle}
                  onClick={() => void handleRequestSendToGoogleDocs('merged-parts')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
                >
                  {busyMode === 'uploading-gdrive' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5" />
                  )}
                  <span>ส่งรวมทั้งหมดไป Google Docs (ไฟล์เดียว)</span>
                </button>
              </div>
            )}
          </div>
            );
          })()}

          {/* Quick section jump links */}
          <nav className="pt-3 border-t border-slate-200 flex items-center gap-4 overflow-x-auto text-xs font-medium text-slate-600 pb-1">
            <a
              href="#tb-blueprint"
              className="text-blue-800 font-semibold hover:text-blue-900 whitespace-nowrap shrink-0"
            >
              ขั้นตอนที่ 2: โครงร่าง 20+ หน้า &amp; แผนการสอน 90 นาที
            </a>
            {sections.map((sec) => (
              <a
                key={sec.number}
                href={`#tb-chapter-${sec.number}`}
                className="hover:text-blue-800 whitespace-nowrap shrink-0"
              >
                {sec.title}
              </a>
            ))}
          </nav>
        </section>
      )}

      {/* SECTION 5: A4 PAPER PREVIEW & PRINTABLE TEXTBOOK */}
      {blueprint && (
        <section
          ref={previewAnchorRef}
          id="tb-a4-preview"
          className="bg-slate-200/70 p-4 sm:p-8 rounded-xl scroll-mt-24 print:bg-white print:p-0"
        >
          <div
            ref={a4Ref}
            className="a4-print-container stage5-kanit-doc font-['Kanit',sans-serif] w-full max-w-[210mm] mx-auto bg-white border border-slate-300 shadow-sm px-8 py-10 sm:px-[20mm] sm:py-[20mm] space-y-8"
          >
            {/* A4 Preview Mode Switcher: Clean Learner Textbook vs Separated Teaching Plan */}
            <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200">
              <div className="inline-flex items-center rounded-lg bg-slate-100 p-1 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setShowTeachingPlanPreview(false)}
                  className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                    !showTeachingPlanPreview
                      ? 'bg-white text-blue-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ตำราเรียนสำหรับผู้เรียน (เริ่มบทที่ 1 · ตรงกับไฟล์ Word/Docs)
                </button>
                <button
                  type="button"
                  onClick={() => setShowTeachingPlanPreview(true)}
                  className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                    showTeachingPlanPreview
                      ? 'bg-white text-blue-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  แผนบริหารการสอน 90 นาที &amp; ตาราง OBE (แยกชุดสำหรับผู้สอน)
                </button>
              </div>
            </div>

            {/* A4 Cover Header */}
            <header className="pb-6 border-b-2 border-slate-900">
              <div className="text-[13pt] font-medium text-slate-500">
                {showTeachingPlanPreview
                  ? `แผนบริหารการสอนและตาราง OBE แยกชุด (${blueprint.weekLabel} · หัวข้อย่อยที่ ${safeActiveSubtopicIdx + 1})`
                  : `เอกสารประกอบการสอน (${blueprint.weekLabel} · หัวข้อย่อยที่ ${safeActiveSubtopicIdx + 1})`}
              </div>
              <h1 className="mt-2 text-[18pt] font-bold text-slate-950 leading-snug">
                {stripCloTagsFromHeading(blueprint.title)}
              </h1>
              <p className="mt-2 text-[14pt] text-slate-700 leading-relaxed">
                {stripCloTagsFromHeading(blueprint.subtitle)}
              </p>
              {activeConfig && (
                <div className="mt-4 text-[14pt] text-slate-600 space-y-1 leading-relaxed">
                  <div>
                    <strong className="font-bold text-slate-800">หัวข้อการสอนหลักประจำสัปดาห์:</strong>{' '}
                    {activeConfig.mainTopic}
                  </div>
                  <div>
                    <strong className="font-bold text-slate-800">หัวข้อย่อย:</strong> {blueprint.subtopicTitle}
                  </div>
                </div>
              )}
            </header>

            {showTeachingPlanPreview ? (
              /* Separated Instructor Teaching Management Plan & OBE Guide */
              <article id="tb-blueprint" className="scroll-mt-24">
                <h2 className="text-[16pt] font-bold text-slate-950 pb-2 mb-4 border-b border-slate-200 leading-snug">
                  แผนบริหารการสอน 90 นาที ตารางเชื่อมโยง OBE และโครงสร้างเนื้อหา
                </h2>
                <AcademicMarkdown
                  content={activeTeachingPlanMarkdown || blueprint.blueprintMarkdown}
                  variant="stage5-kanit"
                  keepPreChapterAdmin={true}
                />
              </article>
            ) : sections.length === 0 ? (
              <div className="p-6 rounded-lg border border-dashed border-slate-300 bg-slate-50 text-center space-y-2">
                <div className="text-sm font-semibold text-slate-800">
                  ยังไม่ได้เขียนเนื้อหาบทที่ 1 ของตัวตำราเรียน
                </div>
                <p className="text-xs text-slate-600">
                  กดปุ่ม &ldquo;ยืนยันและเขียนส่วนที่ 1&rdquo; ด้านบนเพื่อสร้างเนื้อหาตำราเรียนต่อเนื่องตั้งแต่บทที่ 1 หรือสลับไปดูแท็บ &ldquo;แผนบริหารการสอน 90 นาที &amp; ตาราง OBE&rdquo;
                </p>
              </div>
            ) : (
              /* Continuous Clean Learner Textbook (Part 1 -> Part 2 -> Part 3, matching PDF/Word/Google Docs 100%) */
              sections.map((sec, idx) => (
                <article
                  key={sec.number}
                  id={`tb-chapter-${sec.number}`}
                  className={`scroll-mt-24 ${idx > 0 ? 'pt-6 border-t border-slate-200 a4-section-break' : ''}`}
                >
                  <div className="flex items-baseline justify-between gap-4 pb-2 mb-4 border-b border-slate-200">
                    <h2 className="text-[16pt] font-bold text-slate-950 leading-snug">
                      {stripCloTagsFromHeading(sec.title)}
                    </h2>
                    <span className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap no-print">
                      {(sec.wordCount || 0).toLocaleString()} คำ · {sec.illustrations?.length || 0} ภาพประกอบ
                    </span>
                  </div>
                  <AcademicMarkdown
                    content={sanitizeStage5LearnerMarkdown(sec.markdown, {
                      groundingSources: sec.groundingSources,
                      preserveFigureMarkers: true,
                      stripPreChapterAdmin: true,
                    })}
                    illustrations={sec.illustrations || []}
                    variant="stage5-kanit"
                    onRegenerateIllustration={(req) =>
                      void handleRegenerateIllustration(sec.number, sec.title, req)
                    }
                    regeneratingFigureId={
                      regeneratingFigureKey?.startsWith(`${sec.number}:`)
                        ? regeneratingFigureKey.slice(`${sec.number}:`.length)
                        : null
                    }
                  />
                </article>
              ))
            )}

            {/* Bottom Navigation Prompt */}
            {!isBusy && (
              <div className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
                {nextPendingChapter ? (
                  <>
                    <div className="text-sm text-slate-700">
                      {completedChapterCount === 0
                        ? `ยืนยันโครงร่างนี้เพื่อเริ่มเขียนเนื้อหาฉบับเต็ม "${nextPendingChapter.title}" หรือไม่?`
                        : `จบส่วนที่ ${sections[sections.length - 1]?.number} แล้ว — ต้องการกด "ต่อ" เพื่อเขียน "${nextPendingChapter.title}" หรือไม่?`}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleGenerateChapter(nextPendingChapter.chapterNumber)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
                    >
                      <span>
                        {completedChapterCount === 0
                          ? 'ยืนยันและเขียนส่วนที่ 1'
                          : `ต่อ: เขียนส่วนที่ ${nextPendingChapter.chapterNumber}`}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : safeActiveSubtopicIdx + 1 < subtopicsList.length ? (
                  <>
                    <div className="text-sm text-emerald-800 font-medium">
                      หัวข้อย่อยที่ {safeActiveSubtopicIdx + 1} ครบแล้ว — ไปสร้างหัวข้อย่อยที่ {safeActiveSubtopicIdx + 2} ต่อหรือไม่?
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleGenerateFullSubtopic(safeActiveSubtopicIdx + 1, false)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
                    >
                      <span>ไปต่อ: หัวข้อย่อยที่ {safeActiveSubtopicIdx + 2}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : selectedWeekIndex + 1 < weeksList.length ? (
                  <>
                    <div className="text-sm text-emerald-800 font-medium">
                      {currentWeekRecord.weekLabel} เสร็จสมบูรณ์ครบทุกหัวข้อย่อยแล้ว — ไปยัง {weeksList[selectedWeekIndex + 1].week} ต่อหรือไม่?
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSelectWeek(selectedWeekIndex + 1)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
                    >
                      <span>ไปยัง {weeksList[selectedWeekIndex + 1].week}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <>
                    <div className="text-sm text-emerald-800 font-medium">
                      สร้างเอกสารครบถึงสัปดาห์สุดท้ายแล้ว สามารถดาวน์โหลดหรือส่งเอกสารทั้งหมดไปยัง Google Drive (Google Docs) ได้ทันที
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDownloadAllDocumentsWordA4()}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>ดาวน์โหลดเอกสารทั้งหมด (.doc A4)</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || isSigningInGoogle}
                        onClick={() => void handleRequestSendToGoogleDocs('all')}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-blue-800 bg-white border border-blue-300 rounded-lg hover:bg-blue-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
                      >
                        <CloudUpload className="w-3.5 h-3.5" />
                        <span>ส่งทั้งหมดไป Google Docs</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* MANDATORY CONFIRMATION MODAL BEFORE CREATING GOOGLE DOCS IN USER'S GOOGLE DRIVE */}
      {pendingDriveUpload && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gdrive-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 no-print"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-lg p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-blue-800">
                  ยืนยันการส่งเอกสารไปยัง Google Drive (Google Docs)
                </div>
                <h3 id="gdrive-confirm-title" className="text-base font-semibold text-slate-900">
                  ตรวจสอบรายละเอียดก่อนสร้างไฟล์ Google Docs
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingDriveUpload(null)}
                aria-label="ปิดหน้าต่างยืนยัน"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs text-slate-700">
              {pendingDriveUpload.mode !== 'all-completed-weeks' && (
                <div>
                  <label
                    htmlFor="gdrive-doc-title"
                    className="block font-semibold text-slate-800 mb-1"
                  >
                    ชื่อไฟล์ Google Docs ที่จะสร้าง
                  </label>
                  <input
                    id="gdrive-doc-title"
                    type="text"
                    value={pendingDriveUpload.title}
                    onChange={(e) =>
                      setPendingDriveUpload({ ...pendingDriveUpload, title: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
                  />
                </div>
              )}

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div>
                  <span className="font-semibold text-slate-800">ขอบเขตเนื้อหา: </span>
                  <span>{pendingDriveUpload.summaryText}</span>
                </div>
                <div>
                  <span className="font-semibold text-slate-800">รูปแบบไฟล์ปลายทาง: </span>
                  <span>Google Docs (แปลงหัวข้อ ตาราง และฝังรูปภาพประกอบทุกภาพลงในเอกสารอัตโนมัติ)</span>
                </div>
                {googleUser?.email && (
                  <div>
                    <span className="font-semibold text-slate-800">บัญชี Google ที่ใช้งาน: </span>
                    <span className="font-mono text-slate-900">{googleUser.email}</span>
                  </div>
                )}
                <div>
                  <span className="font-semibold text-slate-800">โฟลเดอร์ปลายทาง: </span>
                  {pendingDriveUpload.saveToMyDriveRoot ? (
                    <span>My Drive (หน้าหลักของฉัน)</span>
                  ) : pendingDriveUpload.mode === 'all-completed-weeks' ? (
                    <span>
                      <strong className="text-slate-900">
                        {courseFolderName} / {stage5DriveSubfolderName} /{' '}
                        {pendingDriveUpload.completedWeekNumbers && pendingDriveUpload.completedWeekNumbers.length > 0
                          ? pendingDriveUpload.completedWeekNumbers.map((w) => formatDriveWeekFolderName(w)).join(', ')
                          : 'week01, week02, ...'}
                      </strong>{' '}
                      <span className="text-slate-500">แยกเก็บอัตโนมัติตามสัปดาห์ภายใต้ </span>
                      <a
                        href={buildDriveFolderUrl(pendingDriveUpload.folderId)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-blue-700 hover:underline break-all"
                      >
                        {buildDriveFolderUrl(pendingDriveUpload.folderId)}
                      </a>
                    </span>
                  ) : (
                    <span>
                      <strong className="text-slate-900">{stage5DriveFolderPath}</strong>{' '}
                      <span className="text-slate-500">ภายใต้ </span>
                      <a
                        href={buildDriveFolderUrl(pendingDriveUpload.folderId)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-blue-700 hover:underline break-all"
                      >
                        {buildDriveFolderUrl(pendingDriveUpload.folderId)}
                      </a>
                    </span>
                  )}
                </div>
              </div>

              <div className="text-[11px] text-slate-600 bg-blue-50/70 border border-blue-200 rounded-lg px-3 py-2">
                ระบบจะบันทึกไฟล์เข้าสู่โฟลเดอร์ปลายทางด้านบนโดยตรงด้วยบัญชี <strong>@spu.ac.th</strong> ที่เชื่อมต่ออยู่
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDriveUpload(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={!pendingDriveUpload.title.trim()}
                onClick={() => void handleConfirmSendToGoogleDocs()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 disabled:opacity-50 cursor-pointer"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>ยืนยันส่งไป Google Drive (Google Docs)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXPLICIT CONFIRMATION MODAL BEFORE DELETING GOOGLE DOC FILE & LINK */}
      {pendingDriveDelete && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gdrive-delete-modal-title"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <h3
                    id="gdrive-delete-modal-title"
                    className="text-base font-semibold text-slate-900"
                  >
                    ยืนยันการลบไฟล์ Google Docs และลิงก์
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    เลือกวิธีลบที่ต้องการ: ลบทั้งไฟล์จริงบน Google Drive พร้อมลบลิงก์ หรือลบเฉพาะลิงก์ในหน้าจอนี้
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingDocId === pendingDriveDelete.id}
                onClick={() => setPendingDriveDelete(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md disabled:opacity-50 cursor-pointer"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 bg-red-50/70 border border-red-200 rounded-lg space-y-2 text-xs">
              <div className="font-semibold text-slate-900">{pendingDriveDelete.name}</div>
              <a
                href={pendingDriveDelete.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="block font-mono text-blue-700 hover:underline break-all"
              >
                {pendingDriveDelete.webViewLink}
              </a>
              <div className="text-[11px] font-mono text-slate-600 tabular-nums">
                Document ID: {pendingDriveDelete.id}
              </div>
              <p className="text-[11px] text-red-800 leading-relaxed pt-1 border-t border-red-200/80">
                คำเตือน: การกดปุ่ม <strong>"ลบไฟล์บน Drive และลบลิงก์"</strong> จะสั่งลบไฟล์เอกสารนี้บน Google Drive ของคุณทันที (หรือย้ายลงถังขยะหากเป็น Shared Drive) และลบลิงก์ออกจากรายการ
              </p>
            </div>

            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingDocId === pendingDriveDelete.id}
                onClick={() => setPendingDriveDelete(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deletingDocId === pendingDriveDelete.id}
                onClick={() => handleDeleteGoogleDocLinkOnly(pendingDriveDelete)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                ลบเฉพาะลิงก์ในหน้าจอ
              </button>
              <button
                type="button"
                disabled={deletingDocId === pendingDriveDelete.id}
                onClick={() => void handleConfirmDeleteGoogleDocAndFile(pendingDriveDelete)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50 cursor-pointer"
              >
                {deletingDocId === pendingDriveDelete.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>ลบไฟล์บน Drive และลบลิงก์</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXPLICIT CONFIRMATION MODAL BEFORE REPLACING EXISTING STEP 4 WORK FROM UPLOADED JSON */}
      {pendingProjectImport && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-project-modal-title"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="import-project-modal-title"
                  className="text-base font-semibold text-slate-900"
                >
                  ยืนยันการอัปโหลดไฟล์งานขั้นตอนที่ 5
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ข้อมูลงานในขั้นตอนที่ 5 ที่แสดงอยู่บนหน้าจอปัจจุบันจะถูกแทนที่ด้วยข้อมูลจากไฟล์ที่อัปโหลด
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingProjectImport(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5 text-xs text-slate-700">
              <div>
                <span className="text-slate-500">ชื่อไฟล์:</span>{' '}
                <strong className="text-slate-900 font-mono break-all">
                  {pendingProjectImport.fileName}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">รายวิชาในไฟล์:</span>{' '}
                <strong className="text-slate-900">{pendingProjectImport.data.courseLabel}</strong>
              </div>
              <div className="tabular-nums">
                <span className="text-slate-500">บันทึกเมื่อ:</span>{' '}
                <span>
                  {new Date(pendingProjectImport.data.savedAt).toLocaleString('th-TH')}
                </span>
              </div>
              <div className="pt-1.5 border-t border-slate-200 tabular-nums">
                พบข้อมูล <strong>{pendingProjectImport.weekCount}</strong> สัปดาห์ ·{' '}
                <strong>{pendingProjectImport.generatedSubtopicCount}</strong> หัวข้อย่อยที่สร้างแล้ว ·{' '}
                <strong>{pendingProjectImport.googleDocLinkCount}</strong> ลิงก์ Google Docs
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingProjectImport(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() =>
                  applyImportedProject(pendingProjectImport.parsed, pendingProjectImport.fileName)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>ยืนยันอัปโหลดและแทนที่งานปัจจุบัน</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: REGENERATE SELECTED WEEKS PICKER */}
      {regenSelectedWeeksModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="regen-selected-weeks-modal-title"
        >
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="regen-selected-weeks-modal-title"
                  className="text-base font-semibold text-slate-900"
                >
                  เลือกสัปดาห์ที่ต้องการสร้างเนื้อหาใหม่
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  เลือกได้ตั้งแต่ 1 สัปดาห์ขึ้นไป ระบบจะวางโครงร่างและเขียนเนื้อหาใหม่ทั้งหมดเฉพาะสัปดาห์ที่คุณเลือก (สามารถกดหยุดกลางคันได้ทุกเมื่อ)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRegenSelectedWeeksModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRegenSelectedWeekIndices([selectedWeekIndex])}
                  className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 font-medium text-slate-700 cursor-pointer"
                >
                  เฉพาะสัปดาห์ปัจจุบัน ({currentWeekRecord.weekLabel})
                </button>
                <button
                  type="button"
                  onClick={() => setRegenSelectedWeekIndices(weeksList.map((w) => w.index))}
                  className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 font-medium text-slate-700 cursor-pointer"
                >
                  เลือกทุกสัปดาห์ ({weeksList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRegenSelectedWeekIndices([])}
                  className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 font-medium text-slate-600 cursor-pointer"
                >
                  ล้างการเลือก
                </button>
              </div>
              <span className="font-semibold text-amber-800 tabular-nums">
                เลือกแล้ว {regenSelectedWeekIndices.length}/{weeksList.length} สัปดาห์
              </span>
            </div>

            <div className="max-h-80 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-200">
              {weeksList.map((w) => {
                const isChecked = regenSelectedWeekIndices.includes(w.index);
                const wRec = weekRecords[w.index];
                const subs = wRec?.subtopics || w.subtopics;
                const doneCount = subs.filter((_, sIdx) =>
                  isSubtopicComplete(wRec?.subtopicRecords?.[sIdx])
                ).length;
                const hasAny = subs.some(
                  (_, sIdx) => (wRec?.subtopicRecords?.[sIdx]?.sections?.length || 0) > 0
                );
                return (
                  <label
                    key={w.index}
                    className={`flex items-start gap-3 p-3 text-xs cursor-pointer transition-colors ${
                      isChecked ? 'bg-amber-50/70' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() =>
                        setRegenSelectedWeekIndices((prev) =>
                          prev.includes(w.index)
                            ? prev.filter((idx) => idx !== w.index)
                            : [...prev, w.index].sort((a, b) => a - b)
                        )
                      }
                      className="mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{w.week}</span>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          ({subs.length} หัวข้อย่อย)
                        </span>
                        {doneCount === subs.length && subs.length > 0 ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                            ทำครบแล้ว
                          </span>
                        ) : hasAny ? (
                          <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-semibold">
                            มีเนื้อหาบางส่วน ({doneCount}/{subs.length})
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                            ยังไม่ได้สร้าง
                          </span>
                        )}
                      </div>
                      <div className="text-slate-600 mt-0.5 line-clamp-1">
                        {w.mainTopic || w.tqfTopic || w.label}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setRegenSelectedWeeksModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={regenSelectedWeekIndices.length === 0 || isBusy}
                onClick={() =>
                  void handleGenerateAllWeeks({
                    targetWeekIndices: regenSelectedWeekIndices,
                    forceRegenerate: true,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50 cursor-pointer tabular-nums"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>ยืนยันสร้างเนื้อหาใหม่ ({regenSelectedWeekIndices.length} สัปดาห์)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRM REGENERATE ALL WEEKS */}
      {confirmRegenAllWeeksModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-regen-all-weeks-modal-title"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="confirm-regen-all-weeks-modal-title"
                  className="text-base font-semibold text-slate-900"
                >
                  ยืนยันการสร้างเนื้อหาใหม่ทั้งหมด ({courseStats.totalWeeks} สัปดาห์)
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  ระบบจะวางโครงร่างและเขียนเอกสารประกอบการสอนขึ้นมาใหม่ทั้งหมดครบทั้ง{' '}
                  <strong>{courseStats.totalWeeks} สัปดาห์</strong> ({courseStats.totalSubtopics}{' '}
                  หัวข้อย่อย) โดยจะสร้างทับเนื้อหาเดิมที่เคยสร้างไว้ทั้งหมด
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmRegenAllWeeksModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {courseStats.generatedSubtopics > 0 && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
                <div className="font-semibold">
                  ปัจจุบันมีเนื้อหาที่สร้างไว้แล้ว {courseStats.generatedSubtopics} หัวข้อย่อย (ครบ{' '}
                  {courseStats.completedWeeks}/{courseStats.totalWeeks} สัปดาห์)
                </div>
                <div>
                  แนะนำให้กดบันทึกไฟล์งาน (.json) หรือสำรองเข้า Google Drive ไว้ก่อน หากต้องการเก็บฉบับเดิมไว้เปรียบเทียบ
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmRegenAllWeeksModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void handleGenerateAllWeeks({
                    forceRegenerate: true,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-700 rounded-lg hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>ยืนยันสร้างเนื้อหาใหม่ทั้งหมด</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
