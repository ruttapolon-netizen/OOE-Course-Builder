import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  SyllabusExtractedData,
  TextbookGeneratedData,
  TqfExtractedData,
} from '../src/types/document.ts';
import type { Stage6SlidesData } from '../src/types/studio.ts';
import type { InstructorReviewOptions } from '../src/types/instructorReview.ts';
import {
  applySelectedChangesWithLockProtection,
  buildReviewSnapshot,
  calculateTeachingTimeFromDocument,
  checkSlideSyncWithDocument,
  computeDocumentContentHash,
  evaluateReadyAndStopConditions,
  rollbackDeckVersion,
  rollbackDocumentVersion,
  runDeterministicAudit,
} from '../src/utils/instructorReviewCore.ts';
import {
  auditStage5BeforeExport,
  sanitizeStage5LearnerMarkdown,
} from '../src/utils/stage5DocumentAudit.ts';
import {
  ReviewCancelledError,
  runInstructorReviewCycle,
  type ReviewerAiCaller,
} from '../server/instructorReviewer.ts';

function makeSampleTqf(): TqfExtractedData {
  return {
    documentType: 'มคอ.3',
    institution: 'มหาวิทยาลัยศรีปทุม',
    campusOrFaculty: 'วิทยาลัยโลจิสติกส์และซัพพลายเชน',
    programName: 'บริหารธุรกิจบัณฑิต',
    generalInfo: {
      courseCode: 'LSM201',
      courseTitleTh: 'การจัดการโลจิสติกส์และซัพพลายเชน',
      courseTitleEn: 'Logistics and Supply Chain Management',
      credits: '3(3-0-6)',
      curriculumAndType: 'บริหารธุรกิจบัณฑิต',
      responsibleInstructors: ['อ.สมชาย'],
      lecturers: ['อ.สมชาย'],
      semesterAndYear: '1/2569',
      prerequisites: '-',
      corequisites: '-',
      location: 'มหาวิทยาลัยศรีปทุม',
      lastUpdatedDate: '2569',
    },
    aimsAndObjectives: {
      courseDescriptionTh: 'ศึกษาแนวคิดการจัดการคลังสินค้า การควบคุมสินค้าคงคลัง และ EOQ',
      courseDescriptionEn: 'Warehouse management and inventory control',
      courseAims: ['เข้าใจและวิเคราะห์โครงสร้างโซ่อุปทานได้'],
      developmentObjectives: 'พัฒนาผู้เรียนตาม OBE',
      clos: [
        {
          code: 'CLO 1',
          description: 'อธิบายหลักการจัดการคลังสินค้าและการควบคุมสินค้าคงคลังได้',
          ploMapping: 'PLO 1',
          domainOrLevel: 'Understand',
        },
        {
          code: 'CLO 2',
          description: 'วิเคราะห์ต้นทุนสินค้าคงคลังด้วยวิธี EOQ และ ABC Analysis ได้',
          ploMapping: 'PLO 2',
          domainOrLevel: 'Analyze',
        },
      ],
    },
    natureAndOperation: {
      lectureHours: '45',
      tutorialHours: '0',
      labOrFieldHours: '0',
      selfStudyHours: '90',
      totalHoursText: '135',
      consultationHoursPerWeek: '2 ชั่วโมง/สัปดาห์',
    },
    learningOutcomesDevelopment: {
      domains: [],
    },
    teachingAndAssessmentPlan: {
      weeklyPlan: [
        {
          week: 'สัปดาห์ที่ 1',
          topic: 'การจัดการสินค้าคงคลังและ EOQ',
          learningOutcomes: ['LO 1.1', 'LO 1.2'],
          hours: '3',
          activitiesAndMedia: 'บรรยายและ Workshop',
          instructor: 'อ.สมชาย',
        },
      ],
      assessmentPlan: [
        {
          learningOutcome: 'CLO 1, CLO 2',
          assessmentMethod: 'แบบฝึกหัดและกรณีศึกษา',
          assessmentWeek: '1',
          percentage: 10,
          percentageText: '10%',
        },
      ],
      gradingCriteria: 'อิงเกณฑ์',
    },
    learningResources: {
      requiredTextbooks: [],
      importantDocuments: [],
      recommendedResources: [],
    },
    evaluationAndImprovement: {
      studentEvaluationStrategies: [],
      teachingEvaluationStrategies: [],
      teachingImprovement: [],
      achievementVerification: [],
      reviewAndPlanning: [],
    },
    additionalSections: [],
    extractionSummary: 'สรุป มคอ.3',
  };
}

function makeSampleSyllabus(includeSlo = true): SyllabusExtractedData {
  return {
    documentTitle: 'Course Syllabus LSM201',
    courseInfo: {
      courseCode: 'LSM201',
      courseTitleTh: 'การจัดการโลจิสติกส์และซัพพลายเชน',
      courseTitleEn: 'Logistics and Supply Chain Management',
      credits: '3(3-0-6)',
      semester: '1',
      academicYear: '2569',
      facultyOrDepartment: 'วิทยาลัยโลจิสติกส์และซัพพลายเชน',
      scheduleTime: 'จันทร์ 09:00-12:00',
      classroomOrPlatform: 'ห้อง 501',
      prerequisites: '-',
    },
    instructors: [],
    courseDescription: 'ศึกษาการควบคุมสินค้าคงคลัง ABC Analysis และ EOQ',
    courseObjectives: [],
    learningOutcomes: [],
    weeklySchedule: [
      {
        week: 'สัปดาห์ที่ 1',
        dateRange: '1 มิ.ย. 2569',
        topics: 'การจัดการสินค้าคงคลังและ EOQ',
        subtopics: ['การจำแนกสินค้าคงคลังแบบ ABC Analysis', 'การคำนวณปริมาณสั่งซื้อที่ประหยัด (EOQ)'],
        learningOutcomes: [
          'LO 1.1: อธิบายหลักการจำแนกสินค้าคงคลังแบบ ABC Analysis ได้ถูกต้อง',
          'LO 1.2: วิเคราะห์และคำนวณปริมาณสั่งซื้อที่ประหยัด (EOQ) จากข้อมูลกรณีศึกษาได้',
        ],
        subtopicEntries: [
          {
            subtopic: 'การจำแนกสินค้าคงคลังแบบ ABC Analysis',
            clos: ['CLO 1'],
            los: ['LO 1.1'],
            slos: includeSlo ? ['SLO 1.1: จำแนกกลุ่มสินค้า A, B, C ตามมูลค่าการใช้งานประจำปีได้'] : [],
            activitiesAndAssessment: 'Workshop และแบบฝึกหัด',
          },
          {
            subtopic: 'การคำนวณปริมาณสั่งซื้อที่ประหยัด (EOQ)',
            clos: ['CLO 2'],
            los: ['LO 1.2'],
            slos: includeSlo ? ['SLO 1.2: คำนวณจุดสั่งซื้อประหยัด EOQ และต้นทุนรวมได้'] : [],
            activitiesAndAssessment: 'กรณีศึกษาคำนวณ EOQ และรูบริก',
          },
        ],
        activitiesOrAssignments: 'บรรยายร่วมกับ Workshop กรณีศึกษาและแบบฝึกหัดคำนวณ',
        readings: 'Chopra (2023)',
        instructor: 'อ.สมชาย',
      },
    ],
    gradingAndEvaluation: {
      components: [],
      gradeScale: [],
      evaluationNotes: '',
    },
    coursePolicies: {
      attendancePolicy: '',
      lateSubmissionPolicy: '',
      academicIntegrityPolicy: '',
      aiAndDevicePolicy: '',
      makeupExamPolicy: '',
      otherPolicies: [],
    },
    materialsAndResources: {
      requiredTextbooks: [],
      recommendedReadings: [],
      onlinePlatformsAndTools: [],
    },
    additionalSections: [],
    extractionSummary: 'สรุปแผนการสอน',
  };
}

const VALID_5_REFS_MD = `
## บรรณานุกรม (References)

1. Chopra, S. (2023). *Supply Chain Management: Strategy, Planning, and Operation* (8th ed.). Pearson Education.
2. Ballou, R. H. (2021). *Business Logistics/Supply Chain Management*. Prentice Hall.
3. Christopher, M. (2022). *Logistics & Supply Chain Management* (6th ed.). FT Publishing.
4. Heizer, J., Render, B., & Munson, C. (2023). *Operations Management* (14th ed.). Pearson.
5. ศูนย์วิจัยกสิกรไทย. (2567). *แนวโน้มต้นทุนโลจิสติกส์ไทยและคลังสินค้าดิจิทัล*. สืบค้นจาก https://www.kasikornresearch.com
`;

function makeBlueprintWithMinutes(slots: Array<[string, number, string, string]>): string {
  const rows = slots
    .map(([phase, min, content, act]) => `| ${phase} | ${min} นาที | ${content} | ${act} |`)
    .join('\n');
  return `## แผนบริหารการสอนประจำสัปดาห์

| ช่วงการสอน | เวลา | เนื้อหา | กิจกรรม |
| --- | --- | --- | --- |
${rows}
`;
}

function makeSampleTextbook(overrides?: Partial<TextbookGeneratedData>): TextbookGeneratedData {
  const blueprintMd = makeBlueprintWithMinutes([
    ['ช่วงที่ 1 นำเข้าสู่บทเรียน', 15, 'บทบาทของสินค้าคงคลัง', 'ถาม-ตอบกระตุ้นคิด'],
    ['ช่วงที่ 2 เนื้อหาหลักตอนที่ 1', 30, 'การจำแนกสินค้าคงคลังแบบ ABC Analysis', 'บรรยายพร้อมตัวอย่าง'],
    ['ช่วงที่ 3 เนื้อหาหลักและ Workshop', 30, 'การคำนวณปริมาณสั่งซื้อที่ประหยัด (EOQ)', 'Workshop กรณีศึกษา'],
    ['ช่วงที่ 4 ประเมินผลและสรุป', 15, 'แบบทดสอบประยุกต์และรูบริก', 'ตรวจคำตอบและสรุป'],
  ]);

  const sections = overrides?.sections ?? [
    {
      number: 1,
      title: 'บทที่ 1 การจำแนกสินค้าคงคลังแบบ ABC Analysis',
      markdown: `## การจำแนกสินค้าคงคลังแบบ ABC Analysis\n\nเนื้อหาครอบคลุม LO 1.1 อธิบายหลักการจำแนกสินค้าคงคลังแบบ ABC Analysis ตามกฎพาเรโต (80/20) โดยกลุ่ม A มีมูลค่าสูง กลุ่ม B ปานกลาง และกลุ่ม C ต่ำ (Chopra, 2023).\n\n### กิจกรรม Workshop\nให้นักศึกษาร่วมกันจัดกลุ่มสินค้าคงคลังจากกรณีศึกษาสมมติเพื่อการเรียนรู้`,
      targetPages: 7,
      wordCount: 1500,
      illustrations: [
        {
          figureId: '1.1',
          title: 'แผนภาพ ABC Analysis',
          caption: 'ที่มา: สร้างโดยผู้สอน',
          cc0Keywords: 'abc inventory chart',
          cc0Source: 'จัดทำโดยผู้สอน',
          svgMarkup: '<svg viewBox="0 0 200 100"><rect width="200" height="100"/></svg>',
        },
      ],
    },
    {
      number: 2,
      title: 'บทที่ 2 การคำนวณปริมาณสั่งซื้อที่ประหยัด (EOQ) และการประเมินผล',
      markdown: `## การคำนวณปริมาณสั่งซื้อที่ประหยัด (EOQ)\n\nเนื้อหาครอบคลุม LO 1.2 วิเคราะห์และคำนวณปริมาณสั่งซื้อที่ประหยัด (EOQ) ด้วยสูตร EOQ = sqrt(2DS/H) พร้อมกรณีศึกษาสมมติเพื่อการเรียนรู้.\n\n### กิจกรรมกรณีศึกษาและแบบฝึกปฏิบัติ\nให้นักศึกษาวิเคราะห์ข้อมูลคำสั่งซื้อและคำนวณ EOQ เพื่อตอบโจทย์ LO 1.1 และ LO 1.2\n\n### การประเมินผลและคำถามท้ายบท\n1. จงอธิบายและจำแนกสินค้าคงคลังแบบ ABC Analysis (วัด LO 1.1)\n2. จงวิเคราะห์และคำนวณปริมาณสั่งซื้อที่ประหยัด (EOQ) จากกรณีศึกษา (วัด LO 1.2)\n\n### เฉลยแนวคำตอบและรูบริกการให้คะแนน (Rubric)\nเกณฑ์การให้คะแนนระดับ 1-4 สำหรับ LO 1.1 และ LO 1.2\n${VALID_5_REFS_MD}`,
      targetPages: 13,
      wordCount: 2500,
      illustrations: [],
    },
  ];

  const doc: TextbookGeneratedData = {
    title: 'เอกสารประกอบการสอน สัปดาห์ที่ 1: การจัดการสินค้าคงคลังและ EOQ',
    subtitle: 'LSM201 · สัปดาห์ที่ 1',
    weekLabel: 'สัปดาห์ที่ 1',
    selectedWeekIndex: 0,
    activeSubtopicIndex: 0,
    generatedAt: '2026-06-01T08:00:00.000Z',
    blueprint: {
      title: 'เอกสารประกอบการสอน สัปดาห์ที่ 1: การจัดการสินค้าคงคลังและ EOQ',
      subtitle: 'LSM201 · สัปดาห์ที่ 1',
      weekLabel: 'สัปดาห์ที่ 1',
      subtopicIndex: 0,
      subtopicTitle: 'การจำแนกสินค้าคงคลังแบบ ABC Analysis',
      targetPages: 20,
      estimatedWords: 8000,
      blueprintMarkdown: blueprintMd,
      chapters: [],
      generatedAt: '2026-06-01T08:00:00.000Z',
    },
    sections,
    fullMarkdown: sections.map((s) => s.markdown).join('\n\n'),
    documentVersion: 1,
    documentContentHash: computeDocumentContentHash({ blueprintMarkdown: blueprintMd, sections }),
    ...overrides,
  };
  return doc;
}

function makeSampleSlides(doc: TextbookGeneratedData, syncedVersion = 1): Stage6SlidesData {
  return {
    weekNumber: 1,
    weekLabel: 'สัปดาห์ที่ 1',
    topicTitle: 'การจัดการสินค้าคงคลังและ EOQ',
    totalDurationMinutes: 90,
    targetSlideCount: 4,
    themeNote: 'light',
    deckVersion: 1,
    syncedDocumentVersion: syncedVersion,
    syncedDocumentHash: doc.documentContentHash,
    generatedAt: '2026-06-01T09:00:00.000Z',
    slides: [
      {
        id: 'sl-1',
        slideNumber: 1,
        slideRole: 'cover',
        phase: 'Intro & Hook',
        sectionTag: 'ปกหน้า',
        layout: 'title',
        title: 'การจัดการสินค้าคงคลังและ EOQ',
        subtitle: 'สัปดาห์ที่ 1',
        bulletPoints: [],
        visualCue: '',
        speakerNotes: 'กล่าวเปิดบทเรียน',
        durationMinutes: 5,
        alignedSlo: 'SLO 1.1',
      },
      {
        id: 'sl-2',
        slideNumber: 2,
        slideRole: 'content',
        phase: 'Core Content',
        sectionTag: 'เนื้อหา',
        layout: 'two-column',
        title: 'การจำแนกสินค้าคงคลังแบบ ABC Analysis',
        bulletPoints: ['หลักการ 80/20', 'การจัดกลุ่ม A B C'],
        visualCue: 'กราฟ ABC',
        speakerNotes: 'อธิบาย ABC',
        durationMinutes: 35,
        alignedSlo: 'SLO 1.1',
      },
      {
        id: 'sl-3',
        slideNumber: 3,
        slideRole: 'content',
        phase: 'Core Content',
        sectionTag: 'เนื้อหา',
        layout: 'two-column',
        title: 'หัวข้อเก่าที่ถูกลบออกไปแล้วจากเอกสาร',
        bulletPoints: ['เนื้อหาล้าสมัย'],
        visualCue: 'กราฟเก่า',
        speakerNotes: 'หมายเหตุเดิม',
        durationMinutes: 35,
        alignedSlo: 'SLO 1.2',
      },
      {
        id: 'sl-4',
        slideNumber: 4,
        slideRole: 'back-cover',
        phase: 'Wrap-up & Q&A',
        sectionTag: 'ปกหลัง',
        layout: 'title',
        title: 'สรุปและถาม-ตอบ',
        bulletPoints: [],
        visualCue: '',
        speakerNotes: 'ปิดท้าย',
        durationMinutes: 15,
        alignedSlo: 'SLO 1.2',
      },
    ],
  };
}

const DEFAULT_OPTS: InstructorReviewOptions = {
  scope: 'full_document',
  mode: 'review_and_fix',
  maxRounds: 3,
  targetDurationMinutes: 90,
};

// =========================================================================
// CASE 1: Backward compatibility & regression for existing Stage 1-6 utilities
// =========================================================================
test('1. Regression: existing Stage 5 sanitizer & pre-export audit still work unchanged', () => {
  const raw = '## บทที่ 1 แนวคิด [CLO 1 | LO 1.1]\nAI Image Prompt: draw diagram\nเนื้อหาหลักอธิบาย ABC Analysis (Chopra, 2023).';
  const cleaned = sanitizeStage5LearnerMarkdown(raw);
  assert.ok(!cleaned.includes('AI Image Prompt'));
  assert.ok(!cleaned.includes('[CLO 1'));
  const audit = auditStage5BeforeExport({
    title: 'เอกสาร [CLO 1]',
    sections: makeSampleTextbook().sections,
  });
  assert.equal(audit.stats.sectionCount, 2);
  assert.equal(audit.stats.hasReferencesSection, true);
});

// =========================================================================
// CASE 2: LO without assessment -> detected as CRITICAL and fixed in cycle
// =========================================================================
test('2. Detects LO missing assessment (CRITICAL) and fixes it to READY in iterative loop', async () => {
  const doc = makeSampleTextbook({
    sections: [
      {
        number: 1,
        title: 'บทที่ 1 การจำแนกสินค้าคงคลังแบบ ABC Analysis และ EOQ',
        markdown: `## การจำแนกสินค้าคงคลังแบบ ABC Analysis\nอธิบาย LO 1.1 การจำแนกสินค้าคงคลังแบบ ABC Analysis\n## การคำนวณปริมาณสั่งซื้อที่ประหยัด (EOQ)\nอธิบาย LO 1.2 การคำนวณปริมาณสั่งซื้อที่ประหยัด (EOQ)\n### กิจกรรม Workshop\nฝึกปฏิบัติจำแนกสินค้า ABC Analysis และคำนวณ EOQ\n${VALID_5_REFS_MD}`,
        targetPages: 20,
        wordCount: 3000,
        illustrations: [],
      },
    ],
  });

  const mockAi: ReviewerAiCaller = async ({ phase }) => {
    if (phase === 'REVIEWING' || phase === 'RE_REVIEWING') {
      return { rawText: JSON.stringify({ findings: [], summaryNote: 'ตรวจแล้ว' }), modelUsed: 'mock' };
    }
    return {
      rawText: JSON.stringify({
        edits: [
          {
            targetType: 'section',
            sectionNumber: 1,
            summary: 'เพิ่มแบบทดสอบประยุกต์และรูบริกประเมินผลสำหรับ LO 1.1 และ LO 1.2',
            criterion: 'A',
            relatedIssueIds: ['A_ASSESS_1', 'A_ASSESS_2'],
            updatedMarkdown: `${doc.sections[0].markdown}\n\n## การประเมินผลและคำถามท้ายบท\n1. จงอธิบายและจำแนกสินค้าคงคลังแบบ ABC Analysis (LO 1.1)\n2. จงวิเคราะห์และคำนวณปริมาณสั่งซื้อที่ประหยัด (EOQ) จากกรณีศึกษา (LO 1.2)\n\n### เฉลยและรูบริกการให้คะแนน (Rubric)\nเกณฑ์ 4 ระดับวัด LO 1.1 และ LO 1.2 ครบถ้วน`,
          },
        ],
      }),
      modelUsed: 'mock',
    };
  };

  const report = await runInstructorReviewCycle({
    tqfData: makeSampleTqf(),
    syllabusData: makeSampleSyllabus(true),
    stage5Textbook: doc,
    weekNumber: 1,
    options: DEFAULT_OPTS,
    aiCaller: mockAi,
  });

  assert.ok(report.beforeCounts.critical >= 2, 'Should detect missing assessments as CRITICAL');
  assert.equal(report.status, 'READY');
  assert.equal(report.afterCounts.critical, 0);
  assert.equal(report.afterCounts.major, 0);
  assert.ok(report.changes.length >= 1);
});

// =========================================================================
// CASE 3: Missing must-teach item -> detected and restored
// =========================================================================
test('3. Detects missing must-teach topic (CRITICAL) and restores it', async () => {
  const base = makeSampleTextbook();
  const docMissingEoq = makeSampleTextbook({
    sections: [
      {
        ...base.sections[0],
        markdown: `${base.sections[0].markdown}\n### การประเมินผล\nคำถามและเฉลยรูบริกสำหรับ LO 1.1\n${VALID_5_REFS_MD}`,
      },
    ],
  });

  const snap = buildReviewSnapshot({
    tqfData: makeSampleTqf(),
    syllabusData: makeSampleSyllabus(true),
    stage5Textbook: docMissingEoq,
    weekNumber: 1,
    options: DEFAULT_OPTS,
  });
  const det = runDeterministicAudit(snap, docMissingEoq, null);
  const mustTeachIssue = det.issues.find((i) => i.criterion === 'B' && i.problem.includes('EOQ'));
  assert.ok(mustTeachIssue, 'Should flag missing must-teach item EOQ');
  assert.equal(mustTeachIssue.severity, 'CRITICAL');

  const mockAi: ReviewerAiCaller = async ({ phase }) => {
    if (phase !== 'REVISING') {
      return { rawText: JSON.stringify({ findings: [] }) };
    }
    return {
      rawText: JSON.stringify({
        edits: [
          {
            targetType: 'section',
            sectionNumber: 1,
            summary: 'เพิ่มเนื้อหาและโจทย์วิเคราะห์ EOQ ให้ครบหัวข้อที่ต้องสอนและ LO 1.2',
            criterion: 'B',
            relatedIssueIds: [mustTeachIssue.id],
            updatedMarkdown: `${docMissingEoq.sections[0].markdown}\n\n## การคำนวณปริมาณสั่งซื้อที่ประหยัด (EOQ)\nอธิบายและวิเคราะห์ปริมาณสั่งซื้อที่ประหยัด (EOQ) สำหรับ LO 1.2 พร้อมกิจกรรมกรณีศึกษาและเฉลยรูบริกวัดผล LO 1.2`,
          },
        ],
      }),
    };
  };

  const report = await runInstructorReviewCycle({
    tqfData: makeSampleTqf(),
    syllabusData: makeSampleSyllabus(true),
    stage5Textbook: docMissingEoq,
    weekNumber: 1,
    options: DEFAULT_OPTS,
    aiCaller: mockAi,
  });

  assert.equal(report.status, 'READY');
  assert.ok(report.proposedSections?.[0].markdown.includes('EOQ'));
});

// =========================================================================
// CASE 4: Over-time document -> moves supplementary content to appendix without cutting must-teach
// =========================================================================
test('4. Over-time doc moves supplementary content to appendix without cutting must-teach items', async () => {
  const overBp = makeBlueprintWithMinutes([
    ['ช่วงที่ 1 นำเข้า', 20, 'บทนำ', 'ถามตอบ'],
    ['ช่วงที่ 2 ABC Analysis', 40, 'การจำแนกสินค้าคงคลังแบบ ABC Analysis', 'บรรยาย'],
    ['ช่วงที่ 3 EOQ', 40, 'การคำนวณปริมาณสั่งซื้อที่ประหยัด (EOQ)', 'Workshop'],
    ['ช่วงที่ 4 เนื้อหาเสริมประวัติโลจิสติกส์ยุคโบราณ', 30, 'ประวัติศาสตร์เสริม', 'อ่านเพิ่มเติม'],
  ]); // Total = 130 min > 99 min (+10% of 90)
  const doc = makeSampleTextbook({
    blueprint: { ...makeSampleTextbook().blueprint!, blueprintMarkdown: overBp },
  });

  const timeCheckBefore = calculateTeachingTimeFromDocument({
    blueprintMarkdown: overBp,
    sections: doc.sections,
    targetMinutes: 90,
  });
  assert.equal(timeCheckBefore.totalMinutes, 130);
  assert.equal(timeCheckBefore.status, 'over');

  const fixedBp = makeBlueprintWithMinutes([
    ['ช่วงที่ 1 นำเข้า', 15, 'บทนำ', 'ถามตอบ'],
    ['ช่วงที่ 2 ABC Analysis', 30, 'การจำแนกสินค้าคงคลังแบบ ABC Analysis', 'บรรยาย'],
    ['ช่วงที่ 3 EOQ', 35, 'การคำนวณปริมาณสั่งซื้อที่ประหยัด (EOQ)', 'Workshop'],
    ['ช่วงที่ 4 ประเมินผลและสรุป', 15, 'สรุปและประเมิน LO 1.1-1.2', 'รูบริกและเฉลย'],
  ]); // Total = 95 min (within 90..99!)

  const mockAi: ReviewerAiCaller = async ({ phase }) => {
    if (phase !== 'REVISING') return { rawText: JSON.stringify({ findings: [] }) };
    return {
      rawText: JSON.stringify({
        edits: [
          {
            targetType: 'blueprint',
            summary: 'ปรับเวลาสอนรวมจาก 130 นาทีเหลือ 95 นาที โดยย้ายเนื้อหาเสริมไปภาคผนวก',
            criterion: 'D',
            updatedMarkdown: fixedBp,
          },
          {
            targetType: 'appendix',
            sectionNumber: 3,
            title: 'ภาคผนวกและแหล่งอ่านเพิ่มเติม',
            summary: 'ย้ายเนื้อหาเสริมประวัติโลจิสติกส์มาไว้ในภาคผนวกโดยไม่ตัดหัวข้อต้องสอน',
            criterion: 'D',
            updatedMarkdown: '## ภาคผนวก: เนื้อหาเสริมสำหรับศึกษาด้วยตนเอง\nประวัติศาสตร์โลจิสติกส์เพิ่มเติมสำหรับผู้สนใจ',
          },
        ],
      }),
    };
  };

  const report = await runInstructorReviewCycle({
    tqfData: makeSampleTqf(),
    syllabusData: makeSampleSyllabus(true),
    stage5Textbook: doc,
    weekNumber: 1,
    options: DEFAULT_OPTS,
    aiCaller: mockAi,
  });

  assert.equal(report.timeAudit.totalMinutes, 95);
  assert.equal(report.timeAudit.status, 'pass');
  assert.equal(report.status, 'READY');
  assert.ok(report.changes.some((c) => c.targetType === 'appendix'));
  const combinedText = (report.proposedSections || []).map((s) => s.markdown).join('\n');
  assert.ok(combinedText.includes('ABC Analysis'), 'Must-teach ABC must remain intact');
  assert.ok(combinedText.includes('EOQ'), 'Must-teach EOQ must remain intact');
});

// =========================================================================
// CASE 5: Under-time document -> adds in-scope practice/example
// =========================================================================
test('5. Under-time doc detected by code and fixed by adding in-scope activity/example', async () => {
  const underBp = makeBlueprintWithMinutes([
    ['ช่วงที่ 1 บรรยายสั้น', 30, 'ABC Analysis และ EOQ', 'บรรยาย'],
    ['ช่วงที่ 2 สรุป', 20, 'สรุปเนื้อหา', 'ถามตอบ'],
  ]); // Total = 50 min < 90 min
  const doc = makeSampleTextbook({
    blueprint: { ...makeSampleTextbook().blueprint!, blueprintMarkdown: underBp },
  });

  const fixedBp = makeBlueprintWithMinutes([
    ['ช่วงที่ 1 นำเข้า', 15, 'บทบาทสินค้าคงคลัง', 'ถามตอบ'],
    ['ช่วงที่ 2 ABC Analysis', 25, 'การจำแนกสินค้าคงคลังแบบ ABC Analysis', 'บรรยายพร้อมตัวอย่าง'],
    ['ช่วงที่ 3 กรณีศึกษา EOQ เพิ่มเติม', 35, 'การคำนวณ EOQ เชิงปฏิบัติ', 'Workshop กรณีศึกษาในขอบเขต LO 1.2'],
    ['ช่วงที่ 4 ประเมินผล', 15, 'ประเมิน LO 1.1 และ LO 1.2', 'ตรวจเฉลยและรูบริก'],
  ]); // Total = 90 min

  const mockAi: ReviewerAiCaller = async ({ phase }) => {
    if (phase !== 'REVISING') return { rawText: JSON.stringify({ findings: [] }) };
    return {
      rawText: JSON.stringify({
        edits: [
          {
            targetType: 'blueprint',
            summary: 'เพิ่มเวลาช่วงกรณีศึกษาและแบบฝึกปฏิบัติ EOQ รวมเป็น 90 นาที',
            criterion: 'D',
            updatedMarkdown: fixedBp,
          },
          {
            targetType: 'section',
            sectionNumber: 2,
            summary: 'เพิ่มแบบฝึกปฏิบัติคำนวณ EOQ เชิงประยุกต์ในขอบเขต LO 1.2',
            criterion: 'D',
            updatedMarkdown: `${doc.sections[1].markdown}\n\n### ตัวอย่างประยุกต์เพิ่มเติม (กรณีศึกษาสมมติเพื่อการเรียนรู้)\nฝึกคำนวณ EOQ กรณีความต้องการสินค้า 10,000 ชิ้นต่อปี`,
          },
        ],
      }),
    };
  };

  const report = await runInstructorReviewCycle({
    tqfData: makeSampleTqf(),
    syllabusData: makeSampleSyllabus(true),
    stage5Textbook: doc,
    weekNumber: 1,
    options: DEFAULT_OPTS,
    aiCaller: mockAi,
  });

  assert.equal(report.timeAudit.totalMinutes, 90);
  assert.equal(report.timeAudit.status, 'pass');
  assert.equal(report.status, 'READY');
});

// =========================================================================
// CASE 6: Document without SLO -> NEVER fabricates SLO as original
// =========================================================================
test('6. Document without SLO explicitly reports missing SLO and never fabricates original SLO', async () => {
  const doc = makeSampleTextbook();
  const syllabusWithoutSlo = makeSampleSyllabus(false);

  const mockAi: ReviewerAiCaller = async () => ({
    rawText: JSON.stringify({
      findings: [],
      suggestedSloProposals: ['SLO 1.1 (ข้อเสนอ): คำนวณ EOQ ได้ถูกต้องภายใน 15 นาที'],
    }),
  });

  const report = await runInstructorReviewCycle({
    tqfData: makeSampleTqf(),
    syllabusData: syllabusWithoutSlo,
    stage5Textbook: doc,
    weekNumber: 1,
    options: DEFAULT_OPTS,
    aiCaller: mockAi,
  });

  assert.equal(report.sloMissingInSource, true);
  assert.ok(report.sloNotice?.includes('ไม่พบ SLO ในเอกสาร'));
  assert.ok(
    report.alignmentMatrix.every((row) => row.slo === 'ไม่พบ SLO ในเอกสาร'),
    'Alignment matrix must never display fabricated SLO as original'
  );
  const aiProp = report.userConfirmations.find((c) => c.aiProposalTag === 'ข้อเสนอของ AI');
  assert.ok(aiProp, 'Optional AI SLO suggestion must be tagged explicitly as ข้อเสนอของ AI');
});

// =========================================================================
// CASE 7: Loop stops when READY, stops at maxRounds, and stops when severe count fails to decrease
// =========================================================================
test('7. Loop stops cleanly on READY, at maxRounds, and when severe count does not decrease', async () => {
  // 7a. Stops immediately on round 1 when already READY
  let callCountReady = 0;
  const readyReport = await runInstructorReviewCycle({
    tqfData: makeSampleTqf(),
    syllabusData: makeSampleSyllabus(true),
    stage5Textbook: makeSampleTextbook(),
    weekNumber: 1,
    options: { ...DEFAULT_OPTS, maxRounds: 3 },
    aiCaller: async () => {
      callCountReady++;
      return { rawText: JSON.stringify({ findings: [] }) };
    },
  });
  assert.equal(readyReport.status, 'READY');
  assert.equal(readyReport.roundsExecuted, 1);
  assert.equal(callCountReady, 1);

  // 7b. Stops when severe issue count does NOT decrease (never falsely READY)
  const badDoc = makeSampleTextbook({
    blueprint: {
      ...makeSampleTextbook().blueprint!,
      blueprintMarkdown: makeBlueprintWithMinutes([['บรรยาย', 30, 'ABC', 'บรรยาย']]),
    },
  });
  const stalledReport = await runInstructorReviewCycle({
    tqfData: makeSampleTqf(),
    syllabusData: makeSampleSyllabus(true),
    stage5Textbook: badDoc,
    weekNumber: 1,
    options: { ...DEFAULT_OPTS, maxRounds: 3 },
    aiCaller: async ({ phase }) => {
      if (phase === 'REVISING') {
        return { rawText: JSON.stringify({ edits: [] }) };
      }
      return { rawText: JSON.stringify({ findings: [] }) };
    },
  });
  assert.equal(stalledReport.status, 'NEEDS_FURTHER_REVIEW');
  assert.equal(stalledReport.roundsExecuted, 1, 'Must stop immediately when severe count does not decrease');

  // 7c. Direct stop evaluator check at maxRounds
  const stopMax = evaluateReadyAndStopConditions({
    round: 3,
    maxRounds: 3,
    mode: 'review_and_fix',
    issues: [
      {
        id: 'x',
        criterion: 'A',
        location: 'ส่วนที่ 1',
        severity: 'CRITICAL',
        problem: 'ขาดการประเมิน',
        reason: '-',
        evidence: '-',
        fixApplied: '',
        status: 'open',
      },
    ],
    alignmentMatrix: [],
    timeAudit: {
      rows: [],
      totalMinutes: 90,
      targetMinutes: 90,
      minAllowedMinutes: 90,
      maxAllowedMinutes: 99,
      status: 'pass',
      summary: 'pass',
    },
    missingCriticalData: [],
    previousSevereCount: 2,
  });
  assert.equal(stopMax.shouldStop, true);
  assert.equal(stopMax.status, 'NEEDS_FURTHER_REVIEW');
});

// =========================================================================
// CASE 8: User-edited / locked sections are NOT overwritten automatically
// =========================================================================
test('8. Locked and user-edited sections are never auto-overwritten; proposed for confirmation instead', async () => {
  const lockedDoc = makeSampleTextbook({
    lockedSectionNumbers: [1],
    userEditedSectionNumbers: [1],
    sections: [
      {
        number: 1,
        title: 'บทที่ 1 การจำแนกสินค้าคงคลังแบบ ABC Analysis',
        markdown: 'เนื้อหาที่อาจารย์เขียนเองอย่างตั้งใจ มีข้อความ เพิ่มตัวอย่างที่นี่ ชั่วคราว\nABC Analysis LO 1.1',
        targetPages: 7,
        wordCount: 500,
        illustrations: [],
      },
      makeSampleTextbook().sections[1],
    ],
  });

  const mockAi: ReviewerAiCaller = async ({ phase }) => {
    if (phase !== 'REVISING') return { rawText: JSON.stringify({ findings: [] }) };
    return {
      rawText: JSON.stringify({
        edits: [
          {
            targetType: 'section',
            sectionNumber: 1,
            summary: 'เสนอแก้ข้อความ placeholder ในส่วนที่ 1',
            criterion: 'G',
            updatedMarkdown: 'เนื้อหาที่ AI เสนอปรับปรุงใหม่สำหรับส่วนที่ 1 แทนข้อความค้างแก้',
          },
        ],
      }),
    };
  };

  const report = await runInstructorReviewCycle({
    tqfData: makeSampleTqf(),
    syllabusData: makeSampleSyllabus(true),
    stage5Textbook: lockedDoc,
    weekNumber: 1,
    options: DEFAULT_OPTS,
    aiCaller: mockAi,
  });

  // Working proposedSections must still hold user's original locked section 1 text
  assert.ok(report.proposedSections?.[0].markdown.includes('เนื้อหาที่อาจารย์เขียนเองอย่างตั้งใจ'));
  const lockedChange = report.changes.find((c) => c.sectionNumber === 1);
  assert.ok(lockedChange, 'Should still produce a reviewable proposal');
  assert.equal(lockedChange.blockedByLock, true);
  assert.ok(
    report.userConfirmations.some((u) => u.category === 'locked_section_proposal'),
    'Should emit user confirmation item for locked section'
  );

  // Applying without explicit override must NOT overwrite section 1
  const applyRes = applySelectedChangesWithLockProtection({
    currentDoc: lockedDoc,
    report,
    selectedChangeIds: [lockedChange.id],
  });
  assert.equal(applyRes.appliedChangeIds.length, 0);
  assert.equal(applyRes.blockedProposals.length, 1);
  assert.ok(applyRes.updatedDoc.sections[0].markdown.includes('เนื้อหาที่อาจารย์เขียนเองอย่างตั้งใจ'));
});

// =========================================================================
// CASE 9: Cancellation stops review cleanly without modifying original doc
// =========================================================================
test('9. Cancellation aborts running review cycle cleanly without corrupting document', async () => {
  const doc = makeSampleTextbook();
  const originalSnapshot = JSON.stringify(doc);
  let cancelled = false;

  const mockAi: ReviewerAiCaller = async () => {
    cancelled = true;
    return { rawText: JSON.stringify({ findings: [] }) };
  };

  await assert.rejects(
    () =>
      runInstructorReviewCycle({
        tqfData: makeSampleTqf(),
        syllabusData: makeSampleSyllabus(true),
        stage5Textbook: doc,
        weekNumber: 1,
        options: DEFAULT_OPTS,
        isCancelled: () => cancelled,
        aiCaller: mockAi,
      }),
    ReviewCancelledError
  );

  assert.equal(JSON.stringify(doc), originalSnapshot, 'Original document must remain untouched');
});

// =========================================================================
// CASE 10: Accept all, accept selected, reject, and version rollback work
// =========================================================================
test('10. Accept all, selective accept, version bump, and rollback preserve full history', async () => {
  const doc = makeSampleTextbook();
  const slides = makeSampleSlides(doc, 1);

  const mockReport = await runInstructorReviewCycle({
    tqfData: makeSampleTqf(),
    syllabusData: makeSampleSyllabus(true),
    stage5Textbook: makeSampleTextbook({
      sections: [
        { ...doc.sections[0], markdown: `${doc.sections[0].markdown}\nเพิ่มตัวอย่างที่นี่` },
        { ...doc.sections[1], markdown: `${doc.sections[1].markdown}\nTODO` },
      ],
    }),
    stage6Slides: slides,
    weekNumber: 1,
    options: { ...DEFAULT_OPTS, scope: 'document_and_slides' },
    aiCaller: async ({ phase }) => {
      if (phase !== 'REVISING') return { rawText: JSON.stringify({ findings: [] }) };
      return {
        rawText: JSON.stringify({
          edits: [
            {
              targetType: 'section',
              sectionNumber: 1,
              summary: 'ลบ placeholder ส่วนที่ 1',
              criterion: 'G',
              updatedMarkdown: doc.sections[0].markdown + '\nแก้ไขส่วนที่ 1 แล้ว',
            },
            {
              targetType: 'section',
              sectionNumber: 2,
              summary: 'ลบ TODO ส่วนที่ 2',
              criterion: 'G',
              updatedMarkdown: doc.sections[1].markdown + '\nแก้ไขส่วนที่ 2 แล้ว',
            },
          ],
        }),
      };
    },
  });

  assert.equal(mockReport.changes.length, 2);

  // Selective accept: accept ONLY first change
  const partial = applySelectedChangesWithLockProtection({
    currentDoc: doc,
    currentSlides: slides,
    report: mockReport,
    selectedChangeIds: [mockReport.changes[0].id],
  });
  assert.equal(partial.newDocumentVersion, 2);
  assert.ok(partial.updatedDoc.sections[0].markdown.includes('แก้ไขส่วนที่ 1 แล้ว'));
  assert.ok(!partial.updatedDoc.sections[1].markdown.includes('แก้ไขส่วนที่ 2 แล้ว'));
  assert.equal(partial.updatedDoc.versionHistory?.length, 1);
  assert.equal(partial.updatedDoc.versionHistory?.[0].version, 1);

  // Rollback back to v1 -> creates v3 with v1 content while keeping v1 and v2 in history
  const rolledBack = rollbackDocumentVersion(partial.updatedDoc, 1);
  assert.ok(rolledBack);
  assert.equal(rolledBack.documentVersion, 3);
  assert.ok(!rolledBack.sections[0].markdown.includes('แก้ไขส่วนที่ 1 แล้ว'));
  assert.equal(rolledBack.versionHistory?.length, 2);

  // Slide deck rollback check
  const slidesV2: Stage6SlidesData = {
    ...slides,
    deckVersion: 2,
    slides: slides.slides.map((s, i) => (i === 1 ? { ...s, title: 'ชื่อสไลด์ใหม่ v2' } : s)),
    deckVersionHistory: [
      {
        version: 1,
        savedAt: '2026-06-01T09:00:00.000Z',
        reason: 'v1',
        slides: slides.slides,
      },
    ],
  };
  const deckRolled = rollbackDeckVersion(slidesV2, 1);
  assert.ok(deckRolled);
  assert.equal(deckRolled.deckVersion, 3);
  assert.equal(deckRolled.slides[1].title, 'การจำแนกสินค้าคงคลังแบบ ABC Analysis');
});

// =========================================================================
// CASE 11: Slides out-of-sync with latest Stage 5 doc -> warning + affected slides
// =========================================================================
test('11. Detects slides out-of-sync with latest Stage 5 document and identifies affected slides', () => {
  const docV1 = makeSampleTextbook({ documentVersion: 1 });
  const slidesSyncedV1 = makeSampleSlides(docV1, 1);

  // Simulate Stage 5 updated to v2
  const docV2: TextbookGeneratedData = {
    ...docV1,
    documentVersion: 2,
    documentContentHash: 'doc_new_hash_v2',
  };

  const sync = checkSlideSyncWithDocument(docV2, slidesSyncedV1);
  assert.equal(sync.hasSlides, true);
  assert.equal(sync.isOutOfSync, true);
  assert.equal(sync.latestDocumentVersion, 2);
  assert.equal(sync.syncedDocumentVersion, 1);
  assert.ok(sync.affectedSlideNumbers.includes(3), 'Should pinpoint mismatched slide #3');
  assert.ok(sync.affectedSlideIds.includes('sl-3'));
});

// =========================================================================
// CASE 12: API error, timeout, and 429 quota NEVER lose existing document data
// =========================================================================
test('12. API error, ETIMEDOUT, and 429 RESOURCE_EXHAUSTED never mutate or lose existing document', async () => {
  const doc = makeSampleTextbook();
  const originalJson = JSON.stringify(doc);

  const errorCases = [
    new Error('429 RESOURCE_EXHAUSTED: GenerateRequestsPerDayPerProjectPerModel-FreeTier'),
    new Error('ETIMEDOUT: โมเดลใช้เวลาตอบกลับนานเกิน 75 วินาที'),
    new Error('500 INTERNAL server error'),
  ];

  for (const simulatedErr of errorCases) {
    await assert.rejects(
      () =>
        runInstructorReviewCycle({
          tqfData: makeSampleTqf(),
          syllabusData: makeSampleSyllabus(true),
          stage5Textbook: doc,
          weekNumber: 1,
          options: DEFAULT_OPTS,
          aiCaller: async () => {
            throw simulatedErr;
          },
        }),
      Error
    );
    assert.equal(
      JSON.stringify(doc),
      originalJson,
      `Document must remain completely intact after ${simulatedErr.message}`
    );
  }
});
