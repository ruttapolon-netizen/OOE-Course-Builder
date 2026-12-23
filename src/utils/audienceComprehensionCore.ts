import type {
  AlignmentGapItem,
  AlignmentMatrixRow,
  AudienceEvaluateResponse,
  AudienceSlideDraft,
  AudienceVersionSnapshot,
  ComprehensionGateEvaluation,
  GateCriterionResult,
  LearnerSimulationEntry,
  SlideSimulationResult,
  TargetAudienceProfile,
} from '../types/audienceComprehension';
import type { SlideItem, Stage6SlidesData } from '../types/studio';

export const MAX_AUDIENCE_ROUNDS = 3;

export const DEFAULT_TARGET_AUDIENCE: TargetAudienceProfile = {
  gradeOrYear: 'นักศึกษาระดับปริญญาตรี ชั้นปีที่ 1–2',
  major: 'บริหารธุรกิจ / การจัดการสมัยใหม่',
  priorKnowledge: 'พื้นฐาน',
  languageSkill: 'ภาษาไทยดี อ่านศัพท์ภาษาอังกฤษพื้นฐานได้',
  additionalNotes: '',
};

/**
 * Splits a multi-line textarea into clean non-empty outcome items (1 per line).
 */
export function parseOutcomeLines(text: string): string[] {
  return (text || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*•]\s*/, '').trim())
    .filter(Boolean);
}

/**
 * Parses slide text separated by "---" into structured AudienceSlideDraft[].
 */
export function parseSlidesFromDelimitedText(
  rawText: string,
  sourceSlideIds: string[] = []
): AudienceSlideDraft[] {
  const normalized = (rawText || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const blocks = normalized
    .split(/\n\s*---+\s*\n|^---+\s*\n|\n\s*---+\s*$/m)
    .map((b) => b.trim())
    .filter(Boolean);

  return blocks.map((block, idx) => {
    const lines = block.split('\n');
    const speakerLines: string[] = [];
    const contentLines: string[] = [];
    let inSpeakerNotes = false;

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        if (inSpeakerNotes) speakerLines.push('');
        continue;
      }
      const speakerHeaderMatch = trimmed.match(
        /^(?:บันทึกผู้สอน|บทพูดผู้สอน|Speaker\s*Notes?)\s*[:：]\s*(.*)$/i
      );
      if (speakerHeaderMatch) {
        inSpeakerNotes = true;
        if (speakerHeaderMatch[1]?.trim()) {
          speakerLines.push(speakerHeaderMatch[1].trim());
        }
        continue;
      }
      if (inSpeakerNotes) {
        speakerLines.push(trimmed);
      } else {
        contentLines.push(trimmed);
      }
    }

    const rawFirst = contentLines[0] || `สไลด์ที่ ${idx + 1}`;
    const cleanedTitle = rawFirst
      .replace(/^#+\s*/, '')
      .replace(/^(?:สไลด์(?:ที่)?|Slide)\s*\d+\s*[:：.\-–—]\s*/i, '')
      .trim();
    const title = cleanedTitle || `สไลด์ที่ ${idx + 1}`;
    const bodyLines = contentLines
      .slice(1)
      .map((l) => l.replace(/^\s*[-*•]\s*/, '').trim())
      .filter(Boolean);

    return {
      slide_no: idx + 1,
      title,
      on_slide_text: bodyLines.length > 0 ? bodyLines : [title],
      speaker_notes: speakerLines.join('\n').trim(),
      is_new: false,
      needs_verification: false,
      sourceSlideId: sourceSlideIds[idx],
    };
  });
}

/**
 * Serializes AudienceSlideDraft[] back into "---" delimited text for display, editing, or clipboard copy.
 */
export function serializeSlidesToDelimitedText(slides: AudienceSlideDraft[]): string {
  return slides
    .map((s, idx) => {
      const num = s.slide_no || idx + 1;
      const badges: string[] = [];
      if (s.is_new) badges.push('[สไลด์ใหม่]');
      if (s.needs_verification) badges.push('[ผู้สอนต้องตรวจสอบข้อมูล]');
      const badgeSuffix = badges.length > 0 ? ` ${badges.join(' ')}` : '';
      const header = `สไลด์ที่ ${num}: ${s.title}${badgeSuffix}`;
      const bullets = (s.on_slide_text || [])
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => `- ${line}`);
      const parts = [header, ...bullets];
      if (s.speaker_notes && s.speaker_notes.trim()) {
        parts.push(`บันทึกผู้สอน: ${s.speaker_notes.trim()}`);
      }
      return parts.join('\n');
    })
    .join('\n\n---\n\n');
}

/**
 * Converts existing Stage 6 slides into AudienceSlideDraft[] (skipping image-sources attribution slide).
 */
export function convertStage6SlidesToDrafts(data: Stage6SlidesData): {
  drafts: AudienceSlideDraft[];
  delimitedText: string;
  sourceSlideIds: string[];
} {
  const usableSlides = (data.slides || []).filter((s) => s.slideRole !== 'image-sources');
  const drafts: AudienceSlideDraft[] = usableSlides.map((s, idx) => {
    const lines: string[] = [];
    if (s.subtitle && s.subtitle.trim()) {
      lines.push(s.subtitle.trim());
    }
    if (Array.isArray(s.bulletPoints)) {
      for (const b of s.bulletPoints) {
        const cleaned = (b || '').trim();
        if (cleaned) lines.push(cleaned);
      }
    }
    if (s.bigStatValue) {
      lines.push(`${s.bigStatValue}${s.bigStatLabel ? ` — ${s.bigStatLabel}` : ''}`);
    }
    if (s.bigStatValue2) {
      lines.push(`${s.bigStatValue2}${s.bigStatLabel2 ? ` — ${s.bigStatLabel2}` : ''}`);
    }
    if (s.quoteText) {
      lines.push(`"${s.quoteText.trim()}"`);
    }
    if (Array.isArray(s.tableHeaders) && s.tableHeaders.length > 0) {
      lines.push(`ตาราง: ${s.tableHeaders.join(' | ')}`);
      for (const row of (s.tableRows || []).slice(0, 4)) {
        if (Array.isArray(row) && row.length > 0) {
          lines.push(row.join(' | '));
        }
      }
    }

    return {
      slide_no: idx + 1,
      title: (s.title || `สไลด์ที่ ${idx + 1}`).trim(),
      on_slide_text: lines.length > 0 ? lines : [(s.title || '').trim()].filter(Boolean),
      speaker_notes: (s.speakerNotes || '').trim(),
      is_new: false,
      needs_verification: false,
      sourceSlideId: s.id,
    };
  });

  return {
    drafts,
    delimitedText: serializeSlidesToDelimitedText(drafts),
    sourceSlideIds: drafts.map((d) => d.sourceSlideId || ''),
  };
}

/**
 * Merges revised AudienceSlideDraft[] back into Stage6SlidesData while preserving
 * existing layouts, theme, images, and attribution slide.
 */
export function applyAudienceDraftsToStage6Slides(
  existing: Stage6SlidesData,
  drafts: AudienceSlideDraft[]
): Stage6SlidesData {
  const existingById = new Map<string, SlideItem>();
  const editableExisting: SlideItem[] = [];
  const attributionSlides: SlideItem[] = [];

  for (const s of existing.slides || []) {
    if (s.slideRole === 'image-sources') {
      attributionSlides.push(s);
    } else {
      editableExisting.push(s);
      existingById.set(s.id, s);
    }
  }

  const nextEditable: SlideItem[] = drafts.map((draft, idx) => {
    const matched =
      (draft.sourceSlideId ? existingById.get(draft.sourceSlideId) : undefined) ||
      (!draft.is_new ? editableExisting[idx] : undefined);

    const cleanBullets = (draft.on_slide_text || [])
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 6);

    if (matched) {
      return {
        ...matched,
        slideNumber: idx + 1,
        title: draft.title.trim() || matched.title,
        bulletPoints: cleanBullets.length > 0 ? cleanBullets : matched.bulletPoints,
        speakerNotes: draft.speaker_notes.trim() || matched.speakerNotes,
      };
    }

    // Newly added slide to cover an alignment gap
    return {
      id: `slide-aud-${Date.now()}-${idx + 1}`,
      slideNumber: idx + 1,
      phase: 'Core Content',
      slideRole: 'content',
      sectionTag: 'เนื้อหาเสริมตามผลลัพธ์การเรียนรู้',
      layout: 'split-left-right',
      splitDirection: idx % 2 === 0 ? 'image-right' : 'image-left',
      title: draft.title.trim() || `สไลด์ใหม่ที่ ${idx + 1}`,
      subtitle: draft.needs_verification
        ? 'เนื้อหาเพิ่มเติมเพื่อปิดช่องว่างผลลัพธ์การเรียนรู้ (โปรดตรวจสอบข้อมูล)'
        : 'เนื้อหาเพิ่มเติมเพื่อปิดช่องว่างผลลัพธ์การเรียนรู้',
      bulletPoints: cleanBullets,
      speakerNotes: draft.speaker_notes.trim(),
      visualCue: `แผนภาพประกอบหัวข้อ ${draft.title}`,
      durationMinutes: 5,
      alignedSlo: 'ปิดช่องว่างผลลัพธ์การเรียนรู้ตามการตรวจความเข้าใจ',
      imageKeyword: 'university students discussion learning modern classroom',
    };
  });

  const mergedSlides: SlideItem[] = [
    ...nextEditable,
    ...attributionSlides.map((s, offset) => ({
      ...s,
      slideNumber: nextEditable.length + offset + 1,
    })),
  ];

  return {
    ...existing,
    slides: mergedSlides,
    deckVersion: (existing.deckVersion || 1) + 1,
    designConfig: existing.designConfig
      ? {
          ...existing.designConfig,
          targetSlideCount: mergedSlides.length,
        }
      : existing.designConfig,
  };
}

/**
 * Validates required form fields and returns a list of missing Thai field labels.
 */
export function getMissingInputFields(params: {
  audience: TargetAudienceProfile;
  cloText: string;
  loText: string;
  sloText: string;
  rawSlidesText: string;
}): string[] {
  const missing: string[] = [];
  if (!params.audience.gradeOrYear.trim()) missing.push('ระดับชั้น/ชั้นปี');
  if (!params.audience.major.trim()) missing.push('สาขา');
  if (!params.audience.priorKnowledge) missing.push('ความรู้พื้นฐานเดิม');
  if (!params.audience.languageSkill.trim()) missing.push('ทักษะภาษา');
  if (parseOutcomeLines(params.cloText).length === 0) missing.push('CLO (อย่างน้อย 1 ข้อ)');
  if (parseOutcomeLines(params.loText).length === 0) missing.push('LO (อย่างน้อย 1 ข้อ)');
  if (parseOutcomeLines(params.sloText).length === 0) missing.push('SLO (อย่างน้อย 1 ข้อ)');
  if (parseSlidesFromDelimitedText(params.rawSlidesText).length === 0) {
    missing.push('เนื้อหาสไลด์ (อย่างน้อย 1 หน้า)');
  }
  return missing;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function cleanNonEmptyList(items?: string[]): string[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((x) => String(x || '').trim())
    .filter((x) => {
      if (!x) return false;
      const lower = x.toLowerCase();
      return lower !== 'ไม่มี' && lower !== 'none' && lower !== '-' && lower !== 'n/a';
    });
}

/**
 * STEP 4 — Deterministic pass/fail gate computed purely by application code (NEVER AI).
 * All 6 criteria must pass:
 * 1. Avg score of learner B >= 4.0
 * 2. Avg score of learner C >= 3.5
 * 3. No slide receives score < 3 from ANY learner (A, B, or C)
 * 4. gaps is empty
 * 5. No alignment row has status === 'bloom_mismatch' (⚠️)
 * 6. misconceptions is empty on EVERY slide for EVERY learner
 */
export function evaluateComprehensionGate(
  evaluation: AudienceEvaluateResponse
): ComprehensionGateEvaluation {
  const simulations: SlideSimulationResult[] = Array.isArray(evaluation?.simulation)
    ? evaluation.simulation
    : [];
  const alignments: AlignmentMatrixRow[] = Array.isArray(evaluation?.alignment)
    ? evaluation.alignment
    : [];
  const gaps: AlignmentGapItem[] = Array.isArray(evaluation?.gaps) ? evaluation.gaps : [];

  const scoresA: number[] = [];
  const scoresB: number[] = [];
  const scoresC: number[] = [];
  const lowScoreSlides: Array<{ slide_no: number; learner_id: 'A' | 'B' | 'C'; score: number }> = [];
  let minSlideScore = simulations.length > 0 ? 5 : 0;
  let misconceptionCount = 0;
  const misconceptionSlideNos = new Set<number>();

  for (const sim of simulations) {
    const learners: LearnerSimulationEntry[] = Array.isArray(sim.learners) ? sim.learners : [];
    for (const learner of learners) {
      const rawScore = Number(learner.score);
      const score = Number.isFinite(rawScore) ? Math.min(5, Math.max(1, rawScore)) : 1;
      if (learner.id === 'A') scoresA.push(score);
      if (learner.id === 'B') scoresB.push(score);
      if (learner.id === 'C') scoresC.push(score);

      if (score < minSlideScore) minSlideScore = score;
      if (score < 3) {
        lowScoreSlides.push({
          slide_no: sim.slide_no,
          learner_id: learner.id,
          score,
        });
      }

      const realMisconceptions = cleanNonEmptyList(learner.misconceptions);
      if (realMisconceptions.length > 0) {
        misconceptionCount += realMisconceptions.length;
        misconceptionSlideNos.add(sim.slide_no);
      }
    }
  }

  const avg = (arr: number[]) =>
    arr.length > 0 ? round2(arr.reduce((sum, v) => sum + v, 0) / arr.length) : 0;

  const avgScoreA = avg(scoresA);
  const avgScoreB = avg(scoresB);
  const avgScoreC = avg(scoresC);

  const bloomMismatchRows = alignments.filter((a) => a.status === 'bloom_mismatch');
  const bloomMismatchCount = bloomMismatchRows.length;
  const gapsCount = gaps.length;

  const c1Passed = scoresB.length > 0 && avgScoreB >= 4.0;
  const c2Passed = scoresC.length > 0 && avgScoreC >= 3.5;
  const c3Passed = simulations.length > 0 && lowScoreSlides.length === 0;
  const c4Passed = gapsCount === 0;
  const c5Passed = bloomMismatchCount === 0;
  const c6Passed = misconceptionCount === 0;

  const criteria: GateCriterionResult[] = [
    {
      id: 'avg_b',
      label: '1. คะแนนเฉลี่ยของผู้เรียน B (พื้นฐานกลาง)',
      targetDescription: '≥ 4.0 / 5.0',
      actualValue: `${avgScoreB.toFixed(2)} / 5.00`,
      passed: c1Passed,
    },
    {
      id: 'avg_c',
      label: '2. คะแนนเฉลี่ยของผู้เรียน C (พื้นฐานอ่อน)',
      targetDescription: '≥ 3.5 / 5.0',
      actualValue: `${avgScoreC.toFixed(2)} / 5.00`,
      passed: c2Passed,
    },
    {
      id: 'min_score',
      label: '3. ไม่มีสไลด์ใดได้คะแนน < 3 จากผู้เรียนคนใดเลย',
      targetDescription: 'ทุกสไลด์และทุกคน ≥ 3',
      actualValue:
        lowScoreSlides.length === 0
          ? `ต่ำสุด ${minSlideScore.toFixed(1)} (ผ่าน)`
          : `พบ ${lowScoreSlides.length} จุดต่ำกว่า 3 (ต่ำสุด ${minSlideScore.toFixed(1)})`,
      passed: c3Passed,
      details:
        lowScoreSlides.length > 0
          ? lowScoreSlides
              .slice(0, 6)
              .map((x) => `สไลด์ ${x.slide_no} (ผู้เรียน ${x.learner_id}: ${x.score})`)
              .join(', ')
          : undefined,
    },
    {
      id: 'no_gaps',
      label: '4. ผลลัพธ์การเรียนรู้ครบถ้วน (gaps ว่าง)',
      targetDescription: '0 รายการที่ขาด',
      actualValue: gapsCount === 0 ? 'ครบทุก LO/CLO/SLO (0 gaps)' : `ขาด ${gapsCount} ข้อ`,
      passed: c4Passed,
    },
    {
      id: 'no_bloom_mismatch',
      label: '5. ไม่มีสถานะระดับ Bloom ไม่ตรง (⚠️)',
      targetDescription: '0 สไลด์ที่มี ⚠️',
      actualValue:
        bloomMismatchCount === 0 ? '0 สไลด์' : `พบ ${bloomMismatchCount} สไลด์`,
      passed: c5Passed,
      details:
        bloomMismatchCount > 0
          ? `สไลด์ ${bloomMismatchRows.map((r) => r.slide_no).join(', ')}`
          : undefined,
    },
    {
      id: 'no_misconceptions',
      label: '6. ไม่มีความเข้าใจผิด (misconceptions ว่างทุกสไลด์)',
      targetDescription: '0 ความเข้าใจผิด',
      actualValue:
        misconceptionCount === 0
          ? '0 รายการ'
          : `พบ ${misconceptionCount} จุด (สไลด์ ${Array.from(misconceptionSlideNos).sort((a, b) => a - b).join(', ')})`,
      passed: c6Passed,
    },
  ];

  const remainingIssues: string[] = [];
  if (!c1Passed) {
    remainingIssues.push(`คะแนนเฉลี่ยผู้เรียน B อยู่ที่ ${avgScoreB.toFixed(2)} (ต้อง ≥ 4.0)`);
  }
  if (!c2Passed) {
    remainingIssues.push(`คะแนนเฉลี่ยผู้เรียน C อยู่ที่ ${avgScoreC.toFixed(2)} (ต้อง ≥ 3.5)`);
  }
  if (!c3Passed) {
    remainingIssues.push(
      `มีสไลด์ที่ได้คะแนน < 3: ${lowScoreSlides
        .map((x) => `สไลด์ ${x.slide_no} (ผู้เรียน ${x.learner_id}=${x.score})`)
        .join(', ')}`
    );
  }
  if (!c4Passed) {
    remainingIssues.push(
      `ยังมีผลลัพธ์การเรียนรู้ที่ไม่มีสไลด์รองรับ ${gapsCount} ข้อ: ${gaps
        .map((g) => `[${g.outcome_type}] ${g.outcome}`)
        .join(' ; ')}`
    );
  }
  if (!c5Passed) {
    remainingIssues.push(
      `มีสไลด์ที่ระดับ Bloom ไม่ตรง ${bloomMismatchCount} หน้า (สไลด์ ${bloomMismatchRows
        .map((r) => r.slide_no)
        .join(', ')})`
    );
  }
  if (!c6Passed) {
    remainingIssues.push(
      `ยังพบจุดที่ผู้เรียนเข้าใจผิด ${misconceptionCount} จุด ในสไลด์ ${Array.from(
        misconceptionSlideNos
      )
        .sort((a, b) => a - b)
        .join(', ')}`
    );
  }

  const passed = c1Passed && c2Passed && c3Passed && c4Passed && c5Passed && c6Passed;

  return {
    passed,
    avgScoreA,
    avgScoreB,
    avgScoreC,
    minSlideScore,
    lowScoreSlides,
    gapsCount,
    bloomMismatchCount,
    misconceptionCount,
    criteria,
    remainingIssues,
  };
}

/**
 * Simple word/line diff helper for highlighting added/changed lines between before and after slide text.
 */
export interface DiffLineSegment {
  text: string;
  kind: 'same' | 'added' | 'removed';
}

export function computeSlideLineDiff(
  beforeLines: string[],
  afterLines: string[]
): { before: DiffLineSegment[]; after: DiffLineSegment[] } {
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ');
  const beforeSet = new Set(beforeLines.map(norm));
  const afterSet = new Set(afterLines.map(norm));

  const before: DiffLineSegment[] = beforeLines.map((line) => ({
    text: line,
    kind: afterSet.has(norm(line)) ? 'same' : 'removed',
  }));

  const after: DiffLineSegment[] = afterLines.map((line) => ({
    text: line,
    kind: beforeSet.has(norm(line)) ? 'same' : 'added',
  }));

  return { before, after };
}

/**
 * Builds a clean storage key per course/week for localStorage persistence.
 */
export function buildAudienceStorageKey(courseLabel: string, weekNumber: number): string {
  const slug = (courseLabel || 'default')
    .toLowerCase()
    .replace(/[^a-z0-9ก-๙]+/gi, '_')
    .slice(0, 48);
  return `tqf_stage6_audience_check_v1_${slug}_w${weekNumber}`;
}

/**
 * Trims version history safely so localStorage never overflows quota.
 */
export function trimVersionsForStorage(
  versions: AudienceVersionSnapshot[],
  maxCount = 12
): AudienceVersionSnapshot[] {
  if (versions.length <= maxCount) return versions;
  return [versions[0], ...versions.slice(-(maxCount - 1))];
}
