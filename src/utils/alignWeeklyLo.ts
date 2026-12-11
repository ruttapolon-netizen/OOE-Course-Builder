import type {
  SyllabusExtractedData,
  SyllabusScheduleItem,
  SyllabusSubtopicEntry,
  SyllabusWeekCloLoSloReport,
  TqfCloItem,
  TqfExtractedData,
  TqfWeeklyPlanItem,
} from '../types/document.ts';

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

interface FormattedOfficialClo {
  num: number;
  code: string;
  description: string;
  fullText: string;
}

function buildOfficialCloList(
  tqfData: TqfExtractedData | null,
  existingSyllabus: SyllabusExtractedData | null
): FormattedOfficialClo[] {
  const rawTqfClos: TqfCloItem[] = tqfData?.aimsAndObjectives?.clos || [];
  if (rawTqfClos.length > 0) {
    return rawTqfClos.map((c, idx) => {
      const code = (c.code || '').trim() || `CLO ${idx + 1}`;
      const numMatch = toArabicDigits(code).match(/\d+/);
      const num = numMatch ? Number(numMatch[0]) : idx + 1;
      const desc = (c.description || '').trim();
      const normalizedCode = /^CLO/i.test(code) ? code : `CLO ${num}`;
      return {
        num,
        code: normalizedCode,
        description: desc || `ผลลัพธ์การเรียนรู้ประจำรายวิชาข้อที่ ${num}`,
        fullText: desc ? `${normalizedCode}: ${desc}` : normalizedCode,
      };
    });
  }

  const sylOutcomes = existingSyllabus?.learningOutcomes || [];
  if (sylOutcomes.length > 0) {
    return sylOutcomes.map((c, idx) => {
      const code = (c.code || '').trim() || `CLO ${idx + 1}`;
      const numMatch = toArabicDigits(code).match(/\d+/);
      const num = numMatch ? Number(numMatch[0]) : idx + 1;
      const desc = (c.description || '').trim();
      const normalizedCode = /^CLO/i.test(code) ? code : `CLO ${num}`;
      return {
        num,
        code: normalizedCode,
        description: desc || `ผลลัพธ์การเรียนรู้ประจำรายวิชาข้อที่ ${num}`,
        fullText: desc ? `${normalizedCode}: ${desc}` : normalizedCode,
      };
    });
  }

  const courseName =
    tqfData?.generalInfo?.courseTitleTh ||
    existingSyllabus?.courseInfo?.courseTitleTh ||
    tqfData?.generalInfo?.courseTitleEn ||
    existingSyllabus?.courseInfo?.courseTitleEn ||
    'รายวิชา';

  const defaults = [
    `อธิบายแนวคิด ทฤษฎี หลักการพื้นฐาน และองค์ความรู้สำคัญของ${courseName}ได้อย่างถูกต้อง`,
    `วิเคราะห์ปัญหา เชื่อมโยงหลักการ และจำแนกองค์ประกอบของกรณีศึกษาใน${courseName}ได้อย่างเป็นระบบ`,
    `ประยุกต์ใช้เครื่องมือ เทคนิค และกระบวนการปฏิบัติงานใน${courseName}เพื่อแก้ไขปัญหาได้อย่างเหมาะสม`,
    `ออกแบบ สร้างสรรค์ หรือจัดทำชิ้นงาน/โครงงานใน${courseName}ร่วมกับผู้อื่นอย่างมืออาชีพและมีจริยธรรม`,
  ];

  return defaults.map((desc, idx) => ({
    num: idx + 1,
    code: `CLO ${idx + 1}`,
    description: desc,
    fullText: `CLO ${idx + 1}: ${desc}`,
  }));
}

/**
 * Resolves the exact CLO(s) of a given week according to มคอ.3.
 */
function resolveWeekTqfClosClient(
  weekPlanItem: {
    week: string;
    topic: string;
    learningOutcomes: string[];
    activitiesAndMedia: string;
  },
  weekIdx: number,
  totalWeeks: number,
  officialClos: FormattedOfficialClo[]
): FormattedOfficialClo[] {
  const matchedNums = new Set<number>();
  const combinedTexts = [
    ...(weekPlanItem.learningOutcomes || []),
    weekPlanItem.topic || '',
  ];

  for (const raw of combinedTexts) {
    const normalized = toArabicDigits(raw || '');
    const cloRegex = /CLO\s*[-:.]?\s*0*(\d{1,2})/gi;
    let m: RegExpExecArray | null;
    while ((m = cloRegex.exec(normalized)) !== null) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 30) matchedNums.add(n);
    }
  }

  // If no explicit "CLO X", check if learningOutcomes mentions just numbers like "1, 2" or "ข้อ 1"
  if (matchedNums.size === 0) {
    for (const raw of weekPlanItem.learningOutcomes || []) {
      const normalized = toArabicDigits(raw || '').trim();
      if (/^(?:ข้อ(?:ที่)?\s*)?\d+(?:\s*[,/และ-]\s*\d+)*$/.test(normalized)) {
        const nums = normalized.match(/\d+/g) || [];
        for (const numStr of nums) {
          const n = Number(numStr);
          if (n >= 1 && n <= officialClos.length) matchedNums.add(n);
        }
      }
    }
  }

  const matchedClos: FormattedOfficialClo[] = [];
  for (const num of matchedNums) {
    const found = officialClos.find((c) => c.num === num) || officialClos[num - 1];
    if (found && !matchedClos.some((item) => item.fullText === found.fullText)) {
      matchedClos.push(found);
    }
  }

  // Also check substring / description match in weekPlanItem.learningOutcomes
  if (matchedClos.length === 0 && (weekPlanItem.learningOutcomes || []).length > 0) {
    for (const rawOut of weekPlanItem.learningOutcomes) {
      const cleanOut = rawOut.trim();
      if (!cleanOut) continue;
      const found = officialClos.find(
        (c) =>
          (c.description && cleanOut.includes(c.description.slice(0, 22))) ||
          (c.description && c.description.includes(cleanOut.slice(0, 22)))
      );
      if (found && !matchedClos.some((item) => item.fullText === found.fullText)) {
        matchedClos.push(found);
      }
    }
  }

  // Keyword overlap scoring between week topic and official CLOs
  if (matchedClos.length === 0 && officialClos.length > 0) {
    const topicText = `${weekPlanItem.topic} ${(weekPlanItem.learningOutcomes || []).join(' ')}`;
    let bestClo: FormattedOfficialClo | null = null;
    let bestScore = 0;

    for (const clo of officialClos) {
      const tokens = clo.description
        .split(/[\s,./()\-:]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 4);
      let score = 0;
      for (const tok of tokens) {
        if (topicText.includes(tok)) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        bestClo = clo;
      }
    }

    if (bestClo && bestScore > 0) {
      matchedClos.push(bestClo);
    }
  }

  // Progressive fallback across the semester so every week is linked to an official CLO from มคอ.3
  if (matchedClos.length === 0 && officialClos.length > 0) {
    const idx = Math.min(
      officialClos.length - 1,
      Math.floor((weekIdx / Math.max(1, totalWeeks)) * officialClos.length)
    );
    matchedClos.push(officialClos[idx]);
  }

  return matchedClos;
}

/**
 * Analyzes a weekly topic from มคอ.3 into at least 3 concrete teaching content subtopics (>= 3 หัวข้อต่อสัปดาห์).
 */
function analyzeTopicIntoSubtopics(
  rawTopic: string,
  weekNum: number,
  existingSubtopics?: string[]
): string[] {
  const cleanedTopic = (rawTopic || '')
    .replace(/^(?:สัปดาห์ที่|ครั้งที่|บทที่|หน่วยที่|Week)\s*\d+\s*[:.-]?\s*/i, '')
    .trim();

  const mainTopic = cleanedTopic || `เนื้อหาการเรียนรู้ประจำสัปดาห์ที่ ${weekNum}`;

  // Collect candidate sub-clauses from existing subtopics or by splitting the มคอ.3 weekly topic
  const candidates: string[] = [];

  // First split by lines / bullets / numbered items in rawTopic
  const lineParts = mainTopic
    .split(/\r?\n|[•▪●]|(?:\s+-\s+)|[;；]/)
    .map((s) =>
      s
        .replace(/^\s*(?:\d+(?:\.\d+)*|[ก-ฮ]|[a-zA-Z])[.)]\s*/, '')
        .replace(/^\s*[-–—*]\s*/, '')
        .trim()
    )
    .filter((s) => s.length >= 4);

  if (lineParts.length > 1) {
    for (const part of lineParts) {
      if (!candidates.includes(part)) candidates.push(part);
    }
  } else {
    // Split by commas or Thai academic connectors ("และ", "รวมถึง", "ตลอดจน", "ได้แก่", "พร้อมทั้ง")
    const clauseParts = mainTopic
      .split(/\s*(?:,|،|รวมถึง|ตลอดจน|ได้แก่|พร้อมทั้ง|และ)\s*/g)
      .map((s) => s.trim())
      .filter((s) => s.length >= 5);

    if (clauseParts.length >= 2) {
      for (const part of clauseParts) {
        if (!candidates.includes(part)) candidates.push(part);
      }
    }
  }

  // Also include any existing subtopics if they were already specific
  if (candidates.length < 3 && Array.isArray(existingSubtopics) && existingSubtopics.length > 0) {
    for (const sub of existingSubtopics) {
      const cleanSub = sub
        .replace(/^\s*\d+(?:\.\d+)*\s*[:.)-]?\s*/, '')
        .trim();
      if (cleanSub.length >= 4 && !candidates.includes(cleanSub)) {
        candidates.push(cleanSub);
      }
    }
  }

  // Exam week detection (Midterm / Final)
  const isExamWeek = /(?:สอบกลางภาค|สอบปลายภาค|midterm|final\s*exam)/i.test(mainTopic);
  if (isExamWeek && candidates.length < 3) {
    return [
      `${weekNum}.1 ทบทวนกรอบแนวคิด ทฤษฎี และสรุปสาระสำคัญตามเป้าหมายผลลัพธ์การเรียนรู้ของรายวิชา`,
      `${weekNum}.2 การประเมินผลสมรรถนะและวิเคราะห์โจทย์บูรณาการ (${mainTopic})`,
      `${weekNum}.3 การตรวจสอบความเข้าใจ สะท้อนผลการเรียนรู้ และวางแนวทางพัฒนาต่อยอดตามเกณฑ์ มคอ.3`,
    ];
  }

  const finalSubtopics: string[] = [];

  if (candidates.length >= 3) {
    for (let i = 0; i < candidates.length; i++) {
      const item = candidates[i];
      const prefix = `${weekNum}.${i + 1}`;
      // If the candidate clause is very short, enrich it with academic teaching framing
      if (item.length < 18 && !item.includes(mainTopic)) {
        if (i === 0) {
          finalSubtopics.push(`${prefix} แนวคิดและหลักการสำคัญของ${item}`);
        } else if (i === 1) {
          finalSubtopics.push(`${prefix} การวิเคราะห์องค์ประกอบและกระบวนการของ${item}`);
        } else {
          finalSubtopics.push(`${prefix} การประยุกต์ใช้และกรณีศึกษาด้าน${item}`);
        }
      } else {
        finalSubtopics.push(`${prefix} ${item}`);
      }
    }
    return finalSubtopics;
  }

  if (candidates.length === 2) {
    const [part1, part2] = candidates;
    return [
      `${weekNum}.1 แนวคิด ทฤษฎี และหลักการพื้นฐานของ${part1}`,
      `${weekNum}.2 การวิเคราะห์องค์ประกอบ ขั้นตอน และแนวทางของ${part2}`,
      `${weekNum}.3 การประยุกต์ใช้ กรณีศึกษา และการฝึกปฏิบัติบูรณาการ (${part1} และ ${part2})`,
    ];
  }

  // Single unified topic in มคอ.3 -> analyze into 3 progressive teaching subtopics
  return [
    `${weekNum}.1 แนวคิดพื้นฐาน ทฤษฎี และหลักการสำคัญของ${mainTopic}`,
    `${weekNum}.2 องค์ประกอบ กระบวนการวิเคราะห์ และแนวทางการดำเนินงานเรื่อง${mainTopic}`,
    `${weekNum}.3 กรณีศึกษา การประยุกต์ใช้จริง และการฝึกปฏิบัติเรื่อง${mainTopic}`,
  ];
}

function summarizeCloCore(desc: string): string {
  const clean = (desc || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'ผลลัพธ์การเรียนรู้ของรายวิชา';
  return clean.length > 75 ? `${clean.slice(0, 72).trim()}...` : clean;
}

/**
 * Synthesizes a complete Course Schedule (SyllabusExtractedData) from มคอ.3 weekly plan,
 * creating at least 3 teaching content subtopics per week along with LOs directly aligned
 * to that week's CLO from มคอ.3.
 */
export function synthesizeCourseScheduleFromTqf(
  tqfData: TqfExtractedData | null,
  existingSyllabus: SyllabusExtractedData | null,
  weekIndex?: number
): SyllabusExtractedData {
  const officialClos = buildOfficialCloList(tqfData, existingSyllabus);
  const rawTqfWeeks = tqfData?.teachingAndAssessmentPlan?.weeklyPlan || [];
  const existingWeeks = existingSyllabus?.weeklySchedule || [];

  // Determine the weekly source plan (from มคอ.3 weeklyPlan, or existingSyllabus, or 15 standard weeks)
  const sourceWeeks: Array<{
    week: string;
    topic: string;
    learningOutcomes: string[];
    hours: string;
    activitiesAndMedia: string;
    instructor: string;
  }> =
    rawTqfWeeks.length > 0
      ? rawTqfWeeks.map((w, idx) => ({
          week: w.week || `สัปดาห์ที่ ${idx + 1}`,
          topic: w.topic || existingWeeks[idx]?.topics || `หัวข้อการเรียนรู้สัปดาห์ที่ ${idx + 1}`,
          learningOutcomes: Array.isArray(w.learningOutcomes) ? w.learningOutcomes : [],
          hours: w.hours || '3',
          activitiesAndMedia:
            w.activitiesAndMedia ||
            existingWeeks[idx]?.activitiesOrAssignments ||
            'บรรยาย อภิปราย วิเคราะห์กรณีศึกษา และฝึกปฏิบัติ',
          instructor:
            w.instructor ||
            existingWeeks[idx]?.instructor ||
            tqfData?.generalInfo?.responsibleInstructors?.[0] ||
            tqfData?.generalInfo?.lecturers?.[0] ||
            '',
        }))
      : existingWeeks.length > 0
        ? existingWeeks.map((w, idx) => ({
            week: w.week || `สัปดาห์ที่ ${idx + 1}`,
            topic: w.topics || `หัวข้อการเรียนรู้สัปดาห์ที่ ${idx + 1}`,
            learningOutcomes: Array.isArray(w.learningOutcomes) ? w.learningOutcomes : [],
            hours: '3',
            activitiesAndMedia:
              w.activitiesOrAssignments || 'บรรยาย อภิปราย วิเคราะห์กรณีศึกษา และฝึกปฏิบัติ',
            instructor: w.instructor || '',
          }))
        : Array.from({ length: 15 }, (_, idx) => {
            const wNum = idx + 1;
            const defaultTopics = [
              'บทนำ แนวคิดพื้นฐาน และขอบเขตของรายวิชา',
              'ทฤษฎีและหลักการสำคัญในการวิเคราะห์ระบบงาน',
              'องค์ประกอบและโครงสร้างพื้นฐานของเนื้อหารายวิชา',
              'กระบวนการวางแผนและการกำหนดกลยุทธ์เชิงระบบ',
              'เครื่องมือและเทคนิคการวิเคราะห์ข้อมูลเพื่อการตัดสินใจ',
              'การออกแบบและพัฒนากระบวนการปฏิบัติงาน',
              'การประยุกต์ใช้แนวคิดสู่กรณีศึกษาในภาคปฏิบัติ',
              'การทบทวนความรู้และประเมินผลกลางภาค (Midterm Review & Assessment)',
              'การบริหารจัดการโครงการและการทำงานร่วมกันเป็นทีม',
              'การวิเคราะห์ปัญหาและการออกแบบแนวทางแก้ไขเชิงสร้างสรรค์',
              'การประเมินคุณภาพ มาตรฐาน และจริยธรรมวิชาชีพ',
              'กรณีศึกษาขั้นสูงและการบูรณาการเทคโนโลยีสมัยใหม่',
              'การฝึกปฏิบัติจัดทำโครงงานและพัฒนาต้นแบบผลงาน',
              'การนำเสนอผลงานโครงงาน การวิพากษ์ และการปรับปรุงผลงาน',
              'การสรุปบทเรียน การประเมินผลรวบยอด และแนวโน้มในอนาคต',
            ];
            return {
              week: `สัปดาห์ที่ ${wNum}`,
              topic: defaultTopics[idx] || `หัวข้อการเรียนรู้สัปดาห์ที่ ${wNum}`,
              learningOutcomes: [officialClos[idx % officialClos.length]?.code || 'CLO 1'],
              hours: '3',
              activitiesAndMedia: 'บรรยาย อภิปราย วิเคราะห์กรณีศึกษา และฝึกปฏิบัติใบงาน',
              instructor: '',
            };
          });

  const totalWeeks = sourceWeeks.length;
  const isSingleWeek =
    typeof weekIndex === 'number' && weekIndex >= 0 && weekIndex < totalWeeks;

  const defaultReadings =
    tqfData?.learningResources?.requiredTextbooks?.[0] ||
    tqfData?.learningResources?.importantDocuments?.[0] ||
    'เอกสารประกอบการสอนและสไลด์ประจำสัปดาห์';

  const generatedSchedule: SyllabusScheduleItem[] = sourceWeeks.map((srcWeek, wIdx) => {
    const existingRow = existingWeeks[wIdx];
    if (isSingleWeek && wIdx !== weekIndex && existingRow) {
      return existingRow;
    }

    const weekNum = wIdx + 1;
    const weekLabel = srcWeek.week?.trim() || `สัปดาห์ที่ ${weekNum}`;
    const mainTopic =
      srcWeek.topic?.trim() ||
      existingRow?.topics?.trim() ||
      `หัวข้อการเรียนรู้สัปดาห์ที่ ${weekNum}`;

    // 1. Resolve exact CLO(s) of this week from มคอ.3
    const weekClos = resolveWeekTqfClosClient(srcWeek, wIdx, totalWeeks, officialClos);
    const weekCloTexts = weekClos.map((c) => c.fullText);

    // 2. Analyze the week's topic from มคอ.3 into at least 3 teaching content subtopics (>= 3 หัวข้อต่อสัปดาห์)
    const subtopicTitles = analyzeTopicIntoSubtopics(
      mainTopic,
      weekNum,
      existingRow?.subtopics
    );

    // Extract any non-CLO weekly learning outcome notes from มคอ.3 if present
    const rawNonCloLos = (srcWeek.learningOutcomes || [])
      .map((l) => l.trim())
      .filter((l) => l.length > 10 && !/^CLO\s*\d+\s*$/i.test(toArabicDigits(l)));

    // 3. Build subtopicEntries (>= 3 subtopics) with LOs directly aligned to that week's CLO from มคอ.3
    const baseActivity =
      srcWeek.activitiesAndMedia?.trim() ||
      existingRow?.activitiesOrAssignments?.trim() ||
      'บรรยายเชิงรุก (Active Lecture) อภิปราย และฝึกปฏิบัติกรณีศึกษา';

    const subtopicEntries: SyllabusSubtopicEntry[] = subtopicTitles.map((subTitle, sIdx) => {
      const targetClo = weekClos[sIdx % weekClos.length] || weekClos[0];
      const cloCode = targetClo?.code || 'CLO 1';
      const cloSummary = summarizeCloCore(targetClo?.description || '');
      const cleanSubCore = subTitle.replace(/^\s*\d+(?:\.\d+)*\s*[:.)-]?\s*/, '').trim();

      let loText: string;
      let slo1: string;
      let slo2: string;
      let assessmentMethod: string;
      let assessmentEvidence: string;

      if (sIdx === 0) {
        loText = `LO ${weekNum}.1: อธิบายแนวคิด ทฤษฎี และจำแนกองค์ประกอบสำคัญของ "${cleanSubCore}" ให้สอดคล้องกับ ${cloCode} (${cloSummary}) ได้อย่างถูกต้อง`;
        slo1 = `SLO ${weekNum}.1.1: ระบุและอธิบายนิยาม หลักการ และองค์ประกอบของ "${cleanSubCore}" ตามกรอบ ${cloCode} ได้อย่างน้อย 3 ประเด็น`;
        slo2 = `SLO ${weekNum}.1.2: จำแนกความเชื่อมโยงของ "${cleanSubCore}" กับบริบทของรายวิชาพร้อมยกตัวอย่างประกอบได้ชัดเจน`;
        assessmentMethod = 'การซักถามในชั้นเรียน แบบทดสอบย่อย (Quiz) และตรวจสรุปแนวคิด';
        assessmentEvidence = 'คำตอบแบบทดสอบ/ใบงานสรุปแนวคิด ผ่านเกณฑ์ความถูกต้องร้อยละ 70 ขึ้นไป';
      } else if (sIdx === 1) {
        loText = `LO ${weekNum}.2: วิเคราะห์กระบวนการ ขั้นตอน และเปรียบเทียบแนวทางการดำเนินงานในหัวข้อ "${cleanSubCore}" ตามเป้าหมาย ${cloCode} ได้อย่างเป็นระบบ`;
        slo1 = `SLO ${weekNum}.2.1: วิเคราะห์ขั้นตอนหรือปัจจัยสำคัญของ "${cleanSubCore}" โดยอ้างอิงหลักการตาม ${cloCode} ได้อย่างมีเหตุผล`;
        slo2 = `SLO ${weekNum}.2.2: เปรียบเทียบข้อดี ข้อจำกัด หรือแนวทางแก้ไขปัญหาในหัวข้อ "${cleanSubCore}" ได้อย่างถูกต้อง`;
        assessmentMethod = 'การวิเคราะห์ใบงาน (Worksheet) และการอภิปรายแลกเปลี่ยนในชั้นเรียน';
        assessmentEvidence = 'ใบงานวิเคราะห์กระบวนการและการมีส่วนร่วมตามเกณฑ์ Rubric';
      } else {
        const extraHint = rawNonCloLos[sIdx - 2] ? ` (${rawNonCloLos[sIdx - 2]})` : '';
        loText = `LO ${weekNum}.${sIdx + 1}: ประยุกต์ใช้ความรู้และปฏิบัติการวิเคราะห์กรณีศึกษาเรื่อง "${cleanSubCore}" เพื่อบรรลุผลลัพธ์การเรียนรู้ ${cloCode} ตาม มคอ.3 ได้อย่างเหมาะสม${extraHint}`;
        slo1 = `SLO ${weekNum}.${sIdx + 1}.1: ประยุกต์ใช้หลักการของ "${cleanSubCore}" ในการแก้โจทย์หรือวิเคราะห์กรณีศึกษาตามเกณฑ์ ${cloCode} ได้ครบถ้วน`;
        slo2 = `SLO ${weekNum}.${sIdx + 1}.2: สรุปและนำเสนอผลลัพธ์จากการฝึกปฏิบัติหัวข้อ "${cleanSubCore}" พร้อมข้อเสนอแนะที่นำไปใช้ได้จริง`;
        assessmentMethod = 'การฝึกปฏิบัติกรณีศึกษา (Case Study) และการนำเสนอผลงานย่อย';
        assessmentEvidence = 'ผลงานวิเคราะห์กรณีศึกษา/ชิ้นงานประจำสัปดาห์ ผ่านเกณฑ์ Rubric';
      }

      const entryClos =
        weekCloTexts.length > 1
          ? [targetClo.fullText, ...weekCloTexts.filter((c) => c !== targetClo.fullText)]
          : weekCloTexts;

      return {
        id: `w${weekNum}-s${sIdx + 1}`,
        subtopic: subTitle,
        clos: entryClos,
        los: [loText],
        slos: [slo1, slo2],
        activitiesAndAssessment: `กิจกรรม/งาน: ${baseActivity} (${cleanSubCore})\nวิธีประเมินผล: ${assessmentMethod}\nหลักฐาน/เกณฑ์: ${assessmentEvidence}`,
        assessmentMethod,
        assessmentEvidence,
      };
    });

    const allWeekLos = subtopicEntries.flatMap((e) => e.los);

    // 4. Build 6-Section CLO-LO-SLO Report for this week
    const cloLoLinks: SyllabusWeekCloLoSloReport['cloLoLinks'] = officialClos.map((clo) => {
      const isDirect = weekClos.some((wc) => wc.num === clo.num || wc.code === clo.code);
      if (isDirect) {
        return {
          cloOriginal: clo.fullText,
          supportingLo: allWeekLos.join('\n'),
          alignmentLevel: 'โดยตรง',
          rationale: `แผนการสอนรายสัปดาห์ใน มคอ.3 (${weekLabel}) กำหนดให้หัวข้อ "${mainTopic}" และหัวข้อย่อยทั้ง ${subtopicEntries.length} หัวข้อ พัฒนาผลลัพธ์การเรียนรู้ ${clo.code} โดยตรง`,
        };
      }
      return {
        cloOriginal: clo.fullText,
        supportingLo: 'ไม่เชื่อมโยงโดยตรงในหัวข้อนี้',
        alignmentLevel: 'ไม่เชื่อมโยงโดยตรง',
        rationale: `สัปดาห์นี้มุ่งเน้น ${weekClos.map((c) => c.code).join(', ')} ตามแผนการสอน มคอ.3`,
      };
    });

    const sloTable: SyllabusWeekCloLoSloReport['sloTable'] = subtopicEntries.flatMap((entry) => {
      const primaryLo = entry.los[0] || '';
      return entry.slos.map((slo) => ({
        lo: primaryLo,
        slo,
        assessmentMethod: entry.assessmentMethod || 'การตรวจใบงานและประเมินการปฏิบัติ',
        evidenceOrCriteria: entry.assessmentEvidence || 'ผ่านเกณฑ์การประเมินตาม Rubric ร้อยละ 70 ขึ้นไป',
      }));
    });

    const report: SyllabusWeekCloLoSloReport = {
      assumptionsAndScope: `วิเคราะห์จากแผนการสอนรายสัปดาห์ในเอกสาร มคอ.3 (${weekLabel}: ${mainTopic} · ${srcWeek.hours || '3'} ชั่วโมง) โดยแตกเนื้อหาเป็น ${subtopicEntries.length} หัวข้อย่อย และออกแบบ LO/SLO ให้ตรงตาม ${weekClos.map((c) => c.code).join(', ')} ของสัปดาห์นี้`,
      cloLoLinks,
      topicLos: allWeekLos,
      sloTable,
      applicationSummary: `ใช้หัวข้อย่อยทั้ง ${subtopicEntries.length} หัวข้อของ ${weekLabel} เป็นโครงสร้างการจัดการเรียนการสอน การจัดทำสื่อ และใบงานวัดผลตาม ${weekClos.map((c) => c.code).join(', ')}`,
      additionalSuggestions: `ผู้สอนสามารถแก้ไข เพิ่ม หรือลบหัวข้อย่อยและ LO/SLO ในตารางให้สอดคล้องกับบริบทของผู้เรียนและกรณีศึกษาจริงได้ทันที`,
    };

    return {
      week: weekLabel,
      dateRange: existingRow?.dateRange || '',
      topics: mainTopic,
      subtopics: subtopicEntries.map((e) => e.subtopic),
      subtopicEntries,
      cloLoSloReport: report,
      activitiesOrAssignments: baseActivity,
      readings: existingRow?.readings || defaultReadings,
      instructor: srcWeek.instructor || existingRow?.instructor || '',
      learningOutcomes: allWeekLos,
      loSource: 'obe_guideline',
      assessmentSource: 'obe_guideline',
      customLearningOutcomes: true,
    };
  });

  // Parse semester and year from มคอ.3 if available
  const semYearRaw = tqfData?.generalInfo?.semesterAndYear || '';
  const semParts = semYearRaw.split(/[\/|-]/).map((s) => s.trim());

  const instructorNames = Array.from(
    new Set([
      ...(tqfData?.generalInfo?.responsibleInstructors || []),
      ...(tqfData?.generalInfo?.lecturers || []),
    ].filter(Boolean))
  );

  const instructors =
    existingSyllabus?.instructors && existingSyllabus.instructors.length > 0
      ? existingSyllabus.instructors
      : instructorNames.map((name, idx) => ({
          name,
          role: idx === 0 ? 'อาจารย์ผู้รับผิดชอบรายวิชา / ผู้สอน' : 'อาจารย์ผู้สอน',
          email: '',
          phoneOrContact: '',
          officeLocation: '',
          officeHours: tqfData?.natureAndOperation?.consultationHoursPerWeek || '',
        }));

  const gradingComponents =
    existingSyllabus?.gradingAndEvaluation?.components &&
    existingSyllabus.gradingAndEvaluation.components.length > 0
      ? existingSyllabus.gradingAndEvaluation.components
      : (tqfData?.teachingAndAssessmentPlan?.assessmentPlan || []).map((a) => ({
          item: a.assessmentMethod || 'การประเมินผลตามแผน มคอ.3',
          description: a.learningOutcome ? `วัดผลลัพธ์การเรียนรู้: ${a.learningOutcome}` : '',
          percentage: a.percentage,
          percentageText: a.percentageText || (a.percentage !== null ? `${a.percentage}%` : ''),
          dueDateOrWeek: a.assessmentWeek || '',
          alignedClos: a.learningOutcome ? [a.learningOutcome] : [],
        }));

  const relationshipMappings =
    existingSyllabus?.relationshipMappings && existingSyllabus.relationshipMappings.length > 0
      ? existingSyllabus.relationshipMappings
      : officialClos.map((clo) => {
          const matchingWeeks = generatedSchedule
            .filter((w) =>
              (w.subtopicEntries || []).some((e) =>
                (e.clos || []).some((c) => c.startsWith(clo.code))
              )
            )
            .map((w) => w.week);
          return {
            cloCode: clo.code,
            ploCode: '',
            relatedWeeks:
              matchingWeeks.length > 0 ? matchingWeeks.join(', ') : 'สัปดาห์ที่ 1–15',
            teachingStrategies: 'บรรยายเชิงรุก อภิปราย วิเคราะห์กรณีศึกษา และฝึกปฏิบัติ',
            assessmentItems: 'ใบงาน แบบฝึกหัด การนำเสนอ และการสอบประเมินผล',
            weightPercentage: '',
          };
        });

  const totalSubtopicsCount = generatedSchedule.reduce(
    (sum, w) => sum + (w.subtopicEntries?.length ?? 0),
    0
  );

  return {
    documentTitle:
      existingSyllabus?.documentTitle ||
      `Course Schedule รายสัปดาห์ (วิเคราะห์จากแผนการสอน มคอ.3 · ${tqfData?.generalInfo?.courseCode || ''})`.trim(),
    courseInfo: {
      courseCode:
        existingSyllabus?.courseInfo?.courseCode || tqfData?.generalInfo?.courseCode || '',
      courseTitleTh:
        existingSyllabus?.courseInfo?.courseTitleTh || tqfData?.generalInfo?.courseTitleTh || '',
      courseTitleEn:
        existingSyllabus?.courseInfo?.courseTitleEn || tqfData?.generalInfo?.courseTitleEn || '',
      credits: existingSyllabus?.courseInfo?.credits || tqfData?.generalInfo?.credits || '',
      semester: existingSyllabus?.courseInfo?.semester || semParts[0] || '',
      academicYear: existingSyllabus?.courseInfo?.academicYear || semParts[1] || '',
      facultyOrDepartment:
        existingSyllabus?.courseInfo?.facultyOrDepartment ||
        [tqfData?.campusOrFaculty, tqfData?.programName].filter(Boolean).join(' · '),
      scheduleTime: existingSyllabus?.courseInfo?.scheduleTime || '',
      classroomOrPlatform:
        existingSyllabus?.courseInfo?.classroomOrPlatform || tqfData?.generalInfo?.location || '',
      prerequisites:
        existingSyllabus?.courseInfo?.prerequisites || tqfData?.generalInfo?.prerequisites || '',
    },
    instructors,
    courseDescription:
      existingSyllabus?.courseDescription ||
      tqfData?.aimsAndObjectives?.courseDescriptionTh ||
      tqfData?.aimsAndObjectives?.courseDescriptionEn ||
      '',
    courseObjectives:
      existingSyllabus?.courseObjectives && existingSyllabus.courseObjectives.length > 0
        ? existingSyllabus.courseObjectives
        : tqfData?.aimsAndObjectives?.courseAims || [],
    learningOutcomes: officialClos.map((c) => ({
      code: c.code,
      description: c.description,
    })),
    weeklySchedule: generatedSchedule,
    gradingAndEvaluation: {
      components: gradingComponents,
      gradeScale: existingSyllabus?.gradingAndEvaluation?.gradeScale || [],
      evaluationNotes:
        existingSyllabus?.gradingAndEvaluation?.evaluationNotes ||
        tqfData?.teachingAndAssessmentPlan?.gradingCriteria ||
        '',
    },
    relationshipMappings,
    coursePolicies: existingSyllabus?.coursePolicies || {
      attendancePolicy: '',
      lateSubmissionPolicy: '',
      academicIntegrityPolicy: '',
      aiAndDevicePolicy: '',
      makeupExamPolicy: '',
      otherPolicies: [],
    },
    materialsAndResources: {
      requiredTextbooks:
        existingSyllabus?.materialsAndResources?.requiredTextbooks?.length
          ? existingSyllabus.materialsAndResources.requiredTextbooks
          : tqfData?.learningResources?.requiredTextbooks || [],
      recommendedReadings:
        existingSyllabus?.materialsAndResources?.recommendedReadings?.length
          ? existingSyllabus.materialsAndResources.recommendedReadings
          : [
              ...(tqfData?.learningResources?.importantDocuments || []),
              ...(tqfData?.learningResources?.recommendedResources || []),
            ],
      onlinePlatformsAndTools:
        existingSyllabus?.materialsAndResources?.onlinePlatformsAndTools || [],
    },
    additionalSections: existingSyllabus?.additionalSections || [],
    extractionSummary: `สร้างเนื้อหา Course Schedule รายสัปดาห์จากการวิเคราะห์แผนการสอน มคอ.3 ครบ ${generatedSchedule.length} สัปดาห์ (รวม ${totalSubtopicsCount} หัวข้อเนื้อหาการสอนย่อย · อย่างน้อย 3 หัวข้อต่อสัปดาห์ พร้อมทั้ง LO ที่มีความสัมพันธ์ตรงตาม CLO ของสัปดาห์นั้นตาม มคอ.3) สามารถแก้ไข เพิ่ม หรือลบได้ทุกหัวข้อ`,
  };
}
