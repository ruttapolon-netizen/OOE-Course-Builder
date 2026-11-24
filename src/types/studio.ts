export * from './document.ts';

import type {
  SyllabusExtractedData,
  TextbookGeneratedData,
  TqfExtractedData,
} from './document.ts';

export type StageNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type StageStatus = 'pending' | 'in_review' | 'approved' | 'saved_to_drive';

export interface DriveSavedRecord {
  id: string;
  fileId: string;
  name: string;
  webViewLink: string;
  folderPath: string;
  stageNumber: StageNumber;
  weekNumber?: number;
  fileFormat: 'gdoc' | 'pptx' | 'gslides' | 'docx' | 'md';
  savedAt: string;
}

export interface DriveSettings {
  rootFolderId: string;
  rootFolderInput: string;
  customClientId: string;
}

/* ============================================================
   STAGE 3: CLO / LO / SLO & 15-WEEK MAPPING
   ============================================================ */
export interface Stage3CloEntry {
  id: string;
  code: string;
  description: string;
  ploMapping: string;
  weightPercentage: string;
  assessmentWeeks: string;
}

export interface Stage3LoEntry {
  id: string;
  code: string;
  domain: string;
  description: string;
  relatedCloCodes: string;
}

export interface Stage3SloEntry {
  id: string;
  code: string;
  weekNumber: number;
  bloomLevel: string;
  description: string;
  measurableVerb: string;
  relatedLoCodes: string;
}

export interface Stage3MappingRow {
  id: string;
  weekNumber: number;
  weekLabel: string;
  topic: string;
  cloItems: string[];
  loItems: string[];
  sloItems: string[];
  assessmentMethods: string[];
  alignmentNote: string;
}

export interface Stage3MappingData {
  courseSummary: string;
  clos: Stage3CloEntry[];
  los: Stage3LoEntry[];
  slos: Stage3SloEntry[];
  mappings: Stage3MappingRow[];
  summaryNote: string;
  generatedAt: string;
}

/* ============================================================
   STAGE 4: MASTER COURSE CONTENT OUTLINE
   ============================================================ */
export interface Stage4ModuleItem {
  id: string;
  weekNumber: number;
  weekLabel: string;
  moduleTitle: string;
  coreConcepts: string[];
  alignedCodes: string;
  keyTakeaway: string;
}

export interface Stage4CourseOutlineData {
  courseTitle: string;
  executiveOverview: string;
  generationalStrategy: {
    genX: string;
    genY: string;
    genZ: string;
  };
  pedagogicalApproach: string;
  modules: Stage4ModuleItem[];
  coreReferences: string[];
  markdownOverview: string;
  generatedAt: string;
}

/* ============================================================
   STAGE 6: PRESENTATION SLIDES (16:9) + CC0 + DESIGN PRESETS
   ============================================================ */
export type SlideLayoutType =
  | 'title'
  | 'two-column'
  | 'big-stat'
  | 'comparison-table'
  | 'split-screen';

export type SlidePhaseType =
  | 'Intro & Hook'
  | 'Core Content'
  | 'Case Study & Workshop'
  | 'Wrap-up & Q&A';

export type SlideThemePresetId =
  | 'modern-academic'
  | 'genz-vibrant'
  | 'minimal-clean'
  | 'custom';

export type SlideFontFamily = 'Kanit' | 'Prompt' | 'TH Sarabun New';

export interface SlideThemeConfig {
  presetId: SlideThemePresetId;
  primaryHex: string;
  accentHex: string;
  bgHex: string;
  surfaceHex: string;
  textHex: string;
  fontFamily: SlideFontFamily;
}

export interface SlideDesignConfig {
  audience: string;
  languageStyle?: string;
  bloomLevels?: string[];
  durationMinutes: number;
  targetSlideCount: number;
  theme: SlideThemeConfig;
}

export interface Cc0ImageCandidate {
  id: string;
  url: string;
  thumbUrl: string;
  title: string;
  credit: string;
  source: string;
  license: string;
}

export interface Stage6ParsedWeekOption {
  weekNumber: number;
  weekLabel: string;
  mainTopic: string;
  subtopics: string[];
}

export const SLIDE_THEME_PRESETS: Record<
  Exclude<SlideThemePresetId, 'custom'>,
  {
    name: string;
    subtitle: string;
    primaryHex: string;
    accentHex: string;
    bgHex: string;
    surfaceHex: string;
    textHex: string;
  }
> = {
  'modern-academic': {
    name: 'Modern Academic',
    subtitle: 'ขาว · น้ำเงินกรมท่า · ฟ้า',
    primaryHex: '#1E3A8A',
    accentHex: '#0284C7',
    bgHex: '#FFFFFF',
    surfaceHex: '#EFF6FF',
    textHex: '#0F172A',
  },
  'genz-vibrant': {
    name: 'Gen Z Vibrant',
    subtitle: 'ขาว · ชมพู · ส้ม · พาสเทล',
    primaryHex: '#DB2777',
    accentHex: '#F97316',
    bgHex: '#FFFFFF',
    surfaceHex: '#FDF2F8',
    textHex: '#1E1B4B',
  },
  'minimal-clean': {
    name: 'Minimal Clean',
    subtitle: 'ขาว · เทาอ่อน · เขียวมินต์',
    primaryHex: '#0F766E',
    accentHex: '#14B8A6',
    bgHex: '#FFFFFF',
    surfaceHex: '#F1F5F9',
    textHex: '#0F172A',
  },
};

export interface SlideItem {
  id: string;
  slideNumber: number;
  phase?: SlidePhaseType;
  sectionTag: string;
  layout?: SlideLayoutType;
  title: string;
  bulletPoints: string[];
  visualCue: string;
  imageKeywords?: string;
  imageUrl?: string;
  imageCredit?: string;
  imageCaption?: string;
  bigStatValue?: string;
  bigStatLabel?: string;
  tableHeaders?: string[];
  tableRows?: string[][];
  speakerNotes: string;
  durationMinutes: number;
  alignedSlo: string;
}

export interface Stage6SlidesData {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  totalDurationMinutes: number;
  targetSlideCount: number;
  themeNote: string;
  designConfig?: SlideDesignConfig;
  slides: SlideItem[];
  generatedAt: string;
}

/* ============================================================
   STAGE 7: WEEKLY LESSON PLAN (90 MIN)
   ============================================================ */
export interface LessonPlanEntry {
  id: string;
  timeRange: string;
  durationMinutes: number;
  phase: string;
  topic: string;
  onsiteActivity: string;
  onlineActivity: string;
  mediaAndTools: string;
  alignedSlo: string;
  assessmentMethod: string;
}

export interface Stage7LessonPlanData {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  totalDurationMinutes: number;
  learningObjectives: string[];
  entries: LessonPlanEntry[];
  assessmentSummary: string;
  preparationChecklist: string[];
  generatedAt: string;
}

/* ============================================================
   STAGE 8: PRE-TEST & POST-TEST
   ============================================================ */
export type ExamDifficultyLabel = 'ง่าย' | 'ปานกลาง' | 'ยาก';

export interface Stage8QuestionConfig {
  easyCount: number;
  mediumCount: number;
  hardCount: number;
}

export interface ExamQuestion {
  id: string;
  questionNumber: number;
  type: 'mcq' | 'essay';
  difficulty?: ExamDifficultyLabel;
  sloCode: string;
  bloomLevel: string;
  prompt: string;
  choices: string[];
  correctAnswer: string;
  explanation: string;
  points: number;
}

export interface Stage8AssessmentData {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  instructions: string;
  questionConfig?: Stage8QuestionConfig;
  preTest: ExamQuestion[];
  postTest: ExamQuestion[];
  scoringGuide: string;
  generatedAt: string;
}

/* ============================================================
   STAGE 9: WEEKLY ACTIVE LEARNING ACTIVITY & RUBRIC
   ============================================================ */
export interface RubricCriterion {
  id: string;
  criterion: string;
  sloCode: string;
  weightPoints: number;
  excellent: string;
  good: string;
  fair: string;
  needsImprovement: string;
}

export interface Stage9ActivityData {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  activityTitle: string;
  activityType: string;
  groupMode: string;
  durationMinutes: number;
  alignedSloCodes: string[];
  scenarioOrPrompt: string;
  stepByStepInstructions: string[];
  worksheetTemplateMarkdown: string;
  rubric: RubricCriterion[];
  generatedAt: string;
}

/* ============================================================
   STAGE 10: VIDEO PRODUCTION PACKAGE
   ============================================================ */
export interface StoryboardScene {
  id: string;
  sceneNumber: number;
  timecode: string;
  shotType: 'Presenter' | 'Slide' | 'Split-Screen' | 'B-Roll' | 'Demo';
  visualDescription: string;
  onScreenText: string;
  narrationExcerpt: string;
}

export interface VideoClip {
  id: string;
  clipNumber: number;
  title: string;
  targetDurationMinutes: number;
  alignedSlo: string;
  avatarPromptNote: string;
  narrationScript: string;
  storyboard: StoryboardScene[];
}

export interface Stage10VideoPackageData {
  weekNumber: number;
  weekLabel: string;
  topicTitle: string;
  totalDurationMinutes: number;
  productionOverview: string;
  clips: VideoClip[];
  postProductionNotes: string;
  generatedAt: string;
}

/* ============================================================
   WEEKLY PRODUCTION CONTAINER (STAGE 5 - 10)
   ============================================================ */
export interface WeeklyStageBundle {
  weekNumber: number;
  stage5Textbook: TextbookGeneratedData | null;
  stage6Slides: Stage6SlidesData | null;
  stage7LessonPlan: Stage7LessonPlanData | null;
  stage8Assessment: Stage8AssessmentData | null;
  stage9Activity: Stage9ActivityData | null;
  stage10Video: Stage10VideoPackageData | null;
  statuses: Record<5 | 6 | 7 | 8 | 9 | 10, StageStatus>;
}

/* ============================================================
   COMPLETE STUDIO PROJECT STATE (LOCALSTORAGE PERSISTED)
   ============================================================ */
export interface StudioProjectState {
  version: number;
  updatedAt: string;
  activeStage: StageNumber;
  selectedWeek: number;
  tqfFileName: string;
  syllabusFileName: string;
  tqfData: TqfExtractedData | null;
  syllabusData: SyllabusExtractedData | null;
  stage3Mapping: Stage3MappingData | null;
  stage4Outline: Stage4CourseOutlineData | null;
  globalStatuses: Record<1 | 2 | 3 | 4, StageStatus>;
  weeklyData: Record<number, WeeklyStageBundle>;
  driveRecords: DriveSavedRecord[];
  driveSettings: DriveSettings;
}

export interface StageMetaDefinition {
  stage: StageNumber;
  shortTitle: string;
  title: string;
  subtitle: string;
  group: 'course' | 'weekly';
  hasDriveSave: boolean;
}

export const STUDIO_STAGES: StageMetaDefinition[] = [
  {
    stage: 1,
    shortTitle: 'Upload มคอ.',
    title: 'ขั้นตอนที่ 1: อัปโหลดเอกสาร มคอ.3',
    subtitle: 'สกัดโครงสร้างรายวิชา CLO, LO และแผนการสอนด้วย Gemini Multimodal',
    group: 'course',
    hasDriveSave: false,
  },
  {
    stage: 2,
    shortTitle: 'Upload Course Schedule',
    title: 'ขั้นตอนที่ 2: อัปโหลด Course Schedule',
    subtitle: 'สกัดแผนจัดการเรียนรู้รายสัปดาห์ 1–15 พร้อมตรวจสอบความสอดคล้องกับ มคอ.3',
    group: 'course',
    hasDriveSave: false,
  },
  {
    stage: 3,
    shortTitle: 'ตาราง CLO / LO / SLO & Mapping',
    title: 'ขั้นตอนที่ 3: ตาราง CLO, LO, SLO และ Mapping',
    subtitle: 'ตาราง CLO · ตาราง LO · ตาราง SLO (Bloom) · ตาราง Mapping ครบ 15 สัปดาห์',
    group: 'course',
    hasDriveSave: true,
  },
  {
    stage: 4,
    shortTitle: 'สร้างเนื้อหาการสอน (ภาพรวม)',
    title: 'ขั้นตอนที่ 4: โครงสร้างเนื้อหาการสอนภาพรวมทั้งรายวิชา',
    subtitle: 'Master Course Content Outline · แนวทางสื่อสาร Gen X / Y / Z · แหล่งอ้างอิงหลัก',
    group: 'course',
    hasDriveSave: true,
  },
  {
    stage: 5,
    shortTitle: 'เนื้อหาแต่ละสัปดาห์ (20+ หน้า)',
    title: 'ขั้นตอนที่ 5: สร้างเอกสารประกอบการสอนประจำสัปดาห์',
    subtitle: 'เนื้อหาละเอียด ≥ 90 นาที · เป้าหมาย ≥ 20 หน้า A4 · ภาพประกอบ 4–6 ภาพ · APA 7th ≥ 10 แหล่ง',
    group: 'weekly',
    hasDriveSave: true,
  },
  {
    stage: 6,
    shortTitle: 'สไลด์เนื้อหา (16:9)',
    title: 'ขั้นตอนที่ 6: สร้างสไลด์ประกอบการสอน 16:9',
    subtitle: 'โครงสร้างสไลด์ 90 นาที · Bullet Points กระชับ · Visual Cue · Speaker Notes · ส่งออก .pptx',
    group: 'weekly',
    hasDriveSave: true,
  },
  {
    stage: 7,
    shortTitle: 'แผนการสอนรายสัปดาห์',
    title: 'ขั้นตอนที่ 7: สร้างแผนการสอนประจำสัปดาห์ (90 นาที)',
    subtitle: 'ตารางบริหารเวลารายนาที · กิจกรรม On-site / Online · สื่อการสอน · SLO และการประเมินผล',
    group: 'weekly',
    hasDriveSave: true,
  },
  {
    stage: 8,
    shortTitle: 'คำถามก่อน และ หลัง',
    title: 'ขั้นตอนที่ 8: ชุดข้อสอบ Pre-test และ Post-test',
    subtitle: 'ข้อสอบคู่ขนาน (ปรนัย + อัตนัย) พร้อมเฉลย คำอธิบายเหตุผล และรหัส SLO กำกับทุกข้อ',
    group: 'weekly',
    hasDriveSave: true,
  },
  {
    stage: 9,
    shortTitle: 'กิจกรรมรายสัปดาห์',
    title: 'ขั้นตอนที่ 9: กิจกรรม Active Learning & ใบงาน + รูบริก',
    subtitle: 'กิจกรรม PBL / Case / Workshop · ใบงานแม่แบบ (Worksheet) · Scoring Rubric เชื่อมโยง SLO',
    group: 'weekly',
    hasDriveSave: true,
  },
  {
    stage: 10,
    shortTitle: 'จัดทำวิดีโอ & สรุปผล',
    title: 'ขั้นตอนที่ 10: ชุดผลิตวิดีโอการสอน & สรุปผลประจำสัปดาห์',
    subtitle: 'บทพูดบรรยาย Micro-learning (AI Avatar) · Storyboard & Cut Scenes · Summary Dashboard',
    group: 'weekly',
    hasDriveSave: true,
  },
];

export function createEmptyWeeklyBundle(weekNumber: number): WeeklyStageBundle {
  return {
    weekNumber,
    stage5Textbook: null,
    stage6Slides: null,
    stage7LessonPlan: null,
    stage8Assessment: null,
    stage9Activity: null,
    stage10Video: null,
    statuses: {
      5: 'pending',
      6: 'pending',
      7: 'pending',
      8: 'pending',
      9: 'pending',
      10: 'pending',
    },
  };
}
