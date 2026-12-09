import type { SyllabusExtractedData, SyllabusScheduleItem, TqfWeeklyPlanItem } from '../types/document.ts';

function toArabicDigits(text: string): string {
  const thaiDigits = '๐๑๒๓๔๕๖๗๘๙';
  return text.replace(/[๐-๙]/g, (ch) => String(thaiDigits.indexOf(ch)));
}

/**
 * Extracts all week numbers referenced in a week label (e.g. "สัปดาห์ที่ 3" -> [3], "Week 2-3" -> [2, 3]).
 */
export function extractWeekNumbers(label: string): number[] {
  const normalized = toArabicDigits(label || '').trim();
  if (!normalized) return [];

  const rangeMatch = normalized.match(
    /(?:สัปดาห์(?:ที่)?|ครั้งที่|week(?:s)?|wk)?\s*(\d{1,2})\s*(?:-|–|—|ถึง|to)\s*(\d{1,2})/i
  );
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    if (start >= 1 && end >= start && end - start <= 20) {
      const nums: number[] = [];
      for (let w = start; w <= end; w++) nums.push(w);
      return nums;
    }
  }

  const matches = normalized.match(/\d{1,2}/g);
  if (!matches) return [];
  return Array.from(
    new Set(
      matches
        .map((m) => Number(m))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 30)
    )
  );
}

/**
 * Finds the matching Step 1 TQF weekly LO list for a given Step 2 syllabus schedule row.
 */
export function findMatchingTqfWeeklyLos(
  row: SyllabusScheduleItem,
  rowIndex: number,
  tqfWeeklyPlan?: TqfWeeklyPlanItem[]
): { los: string[]; matchedFromTqf: boolean; matchedWeeks: string[] } {
  if (
    row.customLearningOutcomes ||
    (row.loSource === 'obe_guideline' && Array.isArray(row.learningOutcomes) && row.learningOutcomes.length > 0)
  ) {
    return { los: row.learningOutcomes || [], matchedFromTqf: false, matchedWeeks: [] };
  }
  if (!tqfWeeklyPlan || tqfWeeklyPlan.length === 0) {
    return { los: row.learningOutcomes || [], matchedFromTqf: false, matchedWeeks: [] };
  }

  // Build map from week number -> TQF item(s)
  const byWeekNum = new Map<number, TqfWeeklyPlanItem[]>();
  for (const tqfRow of tqfWeeklyPlan) {
    const nums = extractWeekNumbers(tqfRow.week);
    for (const num of nums) {
      const list = byWeekNum.get(num) || [];
      list.push(tqfRow);
      byWeekNum.set(num, list);
    }
  }

  const rowNums = extractWeekNumbers(row.week);
  const collectedLos: string[] = [];
  const matchedWeeks: string[] = [];

  if (rowNums.length > 0) {
    for (const num of rowNums) {
      const tqfMatches = byWeekNum.get(num);
      if (tqfMatches) {
        for (const tqfItem of tqfMatches) {
          if (tqfItem.week) matchedWeeks.push(tqfItem.week);
          for (const lo of tqfItem.learningOutcomes || []) {
            const trimmed = lo.trim();
            if (trimmed && !collectedLos.includes(trimmed)) {
              collectedLos.push(trimmed);
            }
          }
        }
      }
    }
  }

  // Positional fallback when week labels lack numbers (e.g. custom text rows)
  if (collectedLos.length === 0 && rowNums.length === 0 && tqfWeeklyPlan[rowIndex]) {
    const fallbackItem = tqfWeeklyPlan[rowIndex];
    const fallbackLos = (fallbackItem.learningOutcomes || []).map((l) => l.trim()).filter(Boolean);
    if (fallbackLos.length > 0) {
      return {
        los: fallbackLos,
        matchedFromTqf: true,
        matchedWeeks: fallbackItem.week ? [fallbackItem.week] : [],
      };
    }
  }

  if (collectedLos.length > 0) {
    return {
      los: collectedLos,
      matchedFromTqf: true,
      matchedWeeks: Array.from(new Set(matchedWeeks)),
    };
  }

  return {
    los: row.learningOutcomes || [],
    matchedFromTqf: false,
    matchedWeeks: [],
  };
}

/**
 * Returns a new SyllabusExtractedData where each weeklySchedule row's learningOutcomes
 * is aligned with Step 1's TQF weekly LO list when available.
 */
export function alignSyllabusWithTqfWeeklyLo(
  syllabus: SyllabusExtractedData,
  tqfWeeklyPlan?: TqfWeeklyPlanItem[]
): SyllabusExtractedData {
  if (!tqfWeeklyPlan || tqfWeeklyPlan.length === 0) {
    return syllabus;
  }

  return {
    ...syllabus,
    weeklySchedule: syllabus.weeklySchedule.map((row, idx) => {
      const { los, matchedFromTqf } = findMatchingTqfWeeklyLos(row, idx, tqfWeeklyPlan);
      return matchedFromTqf ? { ...row, learningOutcomes: los } : row;
    }),
  };
}
