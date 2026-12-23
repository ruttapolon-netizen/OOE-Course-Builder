export interface TqfCloItem {
  code: string;
  description: string;
  ploMapping: string;
  domainOrLevel: string;
  source?: 'document' | 'ai_generated' | 'manual';
}

export interface TqfLearningDomain {
  domainName: string;
  outcomes: string[];
  teachingMethods: string[];
  assessmentMethods: string[];
}

export interface TqfWeeklyPlanItem {
  id?: string;
  week: string;
  topic: string;
  learningOutcomes: string[];
  learningOutcomeSource?: 'document' | 'document_recheck' | 'bloom_generated' | 'clo_reanalyzed';
  bloomTaxonomyLevel?: string;
  hours: string;
  activitiesAndMedia: string;
  instructor: string;
}

export interface TqfAssessmentItem {
  learningOutcome: string;
  assessmentMethod: string;
  assessmentWeek: string;
  percentage: number | null;
  percentageText: string;
}

export interface ExtraSectionItem {
  sectionTitle: string;
  content: string;
}

export interface TqfExtractedData {
  documentType: string;
  institution: string;
  campusOrFaculty: string;
  programName: string;
  generalInfo: {
    courseCode: string;
    courseTitleTh: string;
    courseTitleEn: string;
    credits: string;
    curriculumAndType: string;
    responsibleInstructors: string[];
    lecturers: string[];
    semesterAndYear: string;
    prerequisites: string;
    corequisites: string;
    location: string;
    lastUpdatedDate: string;
  };
  aimsAndObjectives: {
    courseDescriptionTh: string;
    courseDescriptionEn: string;
    courseAims: string[];
    developmentObjectives: string;
    clos: TqfCloItem[];
    cloSource?: 'document' | 'ai_generated' | 'manual';
    cloAnalysisNote?: string;
  };
  natureAndOperation: {
    lectureHours: string;
    tutorialHours: string;
    labOrFieldHours: string;
    selfStudyHours: string;
    totalHoursText: string;
    consultationHoursPerWeek: string;
  };
  learningOutcomesDevelopment: {
    domains: TqfLearningDomain[];
  };
  teachingAndAssessmentPlan: {
    weeklyPlan: TqfWeeklyPlanItem[];
    assessmentPlan: TqfAssessmentItem[];
    gradingCriteria: string;
  };
  learningResources: {
    requiredTextbooks: string[];
    importantDocuments: string[];
    recommendedResources: string[];
  };
  evaluationAndImprovement: {
    studentEvaluationStrategies: string[];
    teachingEvaluationStrategies: string[];
    teachingImprovement: string[];
    achievementVerification: string[];
    reviewAndPlanning: string[];
  };
  additionalSections: ExtraSectionItem[];
  extractionSummary: string;
}

export interface SyllabusInstructor {
  name: string;
  role: string;
  email: string;
  phoneOrContact: string;
  officeLocation: string;
  officeHours: string;
}

export interface SyllabusOutcomeItem {
  code: string;
  description: string;
  ploMapping?: string;
  teachingMethods?: string[];
  assessmentMethods?: string[];
  relatedWeeks?: string[];
}

export interface SyllabusWeeklyLoDetail {
  text: string;
  domain: 'Cognitive' | 'Affective' | 'Psychomotor';
  bloomLevel: string;
  actionVerb: string;
  alignedClos?: string[];
}

export interface SyllabusWeeklyAssessmentDetail {
  assessmentType: 'Formative' | 'Summative' | 'Formative & Summative';
  methodCategory: string;
  scoringTool: string;
  activitiesText?: string;
  assessmentText: string;
}

export interface SyllabusSubtopicEntry {
  id?: string;
  subtopic: string;
  clos: string[];
  los: string[];
  slos: string[];
  activitiesAndAssessment: string;
  assessmentMethod?: string;
  assessmentEvidence?: string;
}

export interface SyllabusWeekCloLoSloReport {
  assumptionsAndScope: string;
  cloLoLinks: Array<{
    cloOriginal: string;
    supportingLo: string;
    alignmentLevel: 'โดยตรง' | 'ทางอ้อม' | 'ไม่เชื่อมโยงโดยตรง';
    rationale: string;
  }>;
  topicLos: string[];
  sloTable: Array<{
    lo: string;
    slo: string;
    assessmentMethod: string;
    evidenceOrCriteria: string;
  }>;
  applicationSummary: string;
  additionalSuggestions: string;
}

export interface SyllabusScheduleItem {
  week: string;
  dateRange: string;
  topics: string;
  subtopics?: string[];
  subtopicEntries?: SyllabusSubtopicEntry[];
  cloLoSloReport?: SyllabusWeekCloLoSloReport;
  activitiesOrAssignments: string;
  readings: string;
  instructor: string;
  learningOutcomes?: string[];
  loDetails?: SyllabusWeeklyLoDetail[];
  loSource?: 'obe_guideline' | 'tqf_aligned' | 'document' | 'manual';
  assessmentDetails?: SyllabusWeeklyAssessmentDetail;
  assessmentSource?: 'obe_guideline' | 'document' | 'manual';
  customLearningOutcomes?: boolean;
}

export interface SyllabusGradingComponent {
  item: string;
  description: string;
  percentage: number | null;
  percentageText: string;
  dueDateOrWeek: string;
  alignedClos?: string[];
}

export interface SyllabusGradeScaleItem {
  grade: string;
  scoreRange: string;
  description: string;
}

export interface SyllabusRelationshipMapping {
  cloCode: string;
  ploCode: string;
  relatedWeeks: string;
  teachingStrategies: string;
  assessmentItems: string;
  weightPercentage: string;
}

export interface SyllabusExtractedData {
  documentTitle: string;
  courseInfo: {
    courseCode: string;
    courseTitleTh: string;
    courseTitleEn: string;
    credits: string;
    semester: string;
    academicYear: string;
    facultyOrDepartment: string;
    scheduleTime: string;
    classroomOrPlatform: string;
    prerequisites: string;
  };
  instructors: SyllabusInstructor[];
  courseDescription: string;
  courseObjectives: string[];
  learningOutcomes: SyllabusOutcomeItem[];
  weeklySchedule: SyllabusScheduleItem[];
  gradingAndEvaluation: {
    components: SyllabusGradingComponent[];
    gradeScale: SyllabusGradeScaleItem[];
    evaluationNotes: string;
  };
  relationshipMappings?: SyllabusRelationshipMapping[];
  coursePolicies: {
    attendancePolicy: string;
    lateSubmissionPolicy: string;
    academicIntegrityPolicy: string;
    aiAndDevicePolicy: string;
    makeupExamPolicy: string;
    otherPolicies: string[];
  };
  materialsAndResources: {
    requiredTextbooks: string[];
    recommendedReadings: string[];
    onlinePlatformsAndTools: string[];
  };
  additionalSections: ExtraSectionItem[];
  extractionSummary: string;
}

export type ExtractionStatus = 'idle' | 'extracting' | 'completed' | 'error';

export interface UploadedDocMeta {
  fileName: string;
  fileSize: number;
  mimeType: string;
  previewUrl: string;
  extractedAt?: string;
}

export interface TextbookIllustration {
  figureId: string;
  title: string;
  caption: string;
  cc0Keywords: string;
  cc0Source: string;
  aiImagePrompt?: string;
  svgMarkup: string;
}

export interface TextbookChapterPlan {
  chapterNumber: number;
  title: string;
  targetPages: number;
  targetWords: number;
  subtopicsCovered: string[];
  isFinalSection?: boolean;
}

export interface WeeklyObeAnalysisRow {
  weekIndex: number;
  weekLabel: string;
  cloCount: number;
  cloItems: string[];
  loCount: number;
  loItems: string[];
  sloCount: number;
  sloItems: string[];
  assessmentCount: number;
  assessmentItems: string[];
  mismatchNote?: string;
}

export interface CourseObeAnalysisData {
  courseSummary: string;
  cloSummaryCount: number;
  cloSummaryItems: string[];
  mismatchOverview: string;
  weeklyRows: WeeklyObeAnalysisRow[];
  generatedAt: string;
}

export interface TextbookInputConfig {
  selectedWeekIndex: number;
  courseLabel: string;
  weekLabel: string;
  mainTopic: string;
  subtopics: string[];
  activeSubtopicIndex: number;
  activeSubtopicTitle: string;
  closAndIndicators: string;
  communicationLanguage: string;
  learnerAudience: string;
  bloomTaxonomyLevels?: string[];
  targetAudienceLanguage?: string;
  targetPages: number;
  additionalNotes: string;
  referenceSummary: string;
  integrateTqfMismatch?: boolean;
  tqfMatchedTopic?: string;
  obeWeekAnalysis?: WeeklyObeAnalysisRow;
}

export interface TextbookBlueprintData {
  title: string;
  subtitle: string;
  weekLabel: string;
  subtopicIndex: number;
  subtopicTitle: string;
  targetPages: number;
  estimatedWords: number;
  blueprintMarkdown: string;
  chapters: TextbookChapterPlan[];
  generatedAt: string;
}

export interface TextbookGroundingSource {
  title: string;
  uri: string;
}

export interface TextbookSection {
  number: number;
  title: string;
  markdown: string;
  targetPages?: number;
  wordCount?: number;
  illustrations?: TextbookIllustration[];
  groundingSources?: TextbookGroundingSource[];
}

export interface SubtopicTextbookRecord {
  subtopicIndex: number;
  subtopicTitle: string;
  config: TextbookInputConfig;
  blueprint: TextbookBlueprintData | null;
  sections: TextbookSection[];
  updatedAt: string;
  documentVersion?: number;
  documentContentHash?: string;
  lockedSectionNumbers?: number[];
  userEditedSectionNumbers?: number[];
  lastManualEditAt?: string;
  versionHistory?: import('./instructorReview.ts').InstructorDocVersionEntry[];
  instructorReviewHistory?: import('./instructorReview.ts').InstructorReviewHistoryEntry[];
  latestReviewAt?: string;
  latestReviewDocVersion?: number;
}

export interface WeekTextbookRecord {
  weekIndex: number;
  weekLabel: string;
  mainTopic: string;
  subtopics: string[];
  closAndIndicators: string;
  subtopicRecords: Record<number, SubtopicTextbookRecord>;
  updatedAt: string;
}

export interface UploadedGoogleDocEntry {
  id: string;
  name: string;
  webViewLink: string;
  folderId: string | null;
  uploadedAt: string;
  mode: 'all' | 'active';
}

export interface Step4ProjectPreferences {
  communicationLanguage: string;
  learnerAudience: string;
  bloomTaxonomyLevels?: string[];
  targetAudienceLanguage?: string;
  targetPages: number;
  additionalNotes: string;
  integrateTqfMismatch: boolean;
  driveFolderInput: string;
}

export interface Step4SavedProjectFile {
  formatVersion: 'tqf-step4-project-v1';
  savedAt: string;
  courseLabel: string;
  tqfFileName: string;
  syllabusFileName: string;
  tqfData?: TqfExtractedData;
  syllabusData?: SyllabusExtractedData;
  selectedWeekIndex: number;
  activeSubtopicIndex: number;
  preferences: Step4ProjectPreferences;
  weekRecords: Record<number, WeekTextbookRecord>;
  uploadedGoogleDocs: UploadedGoogleDocEntry[];
  obeAnalysis?: CourseObeAnalysisData | null;
}

export interface TextbookGeneratedData {
  title: string;
  subtitle: string;
  weekLabel: string;
  selectedWeekIndex: number;
  activeSubtopicIndex?: number;
  generatedAt: string;
  config?: TextbookInputConfig;
  blueprint?: TextbookBlueprintData;
  sections: TextbookSection[];
  subtopicRecords?: Record<number, SubtopicTextbookRecord>;
  weekRecords?: Record<number, WeekTextbookRecord>;
  obeAnalysis?: CourseObeAnalysisData;
  preferences?: Step4ProjectPreferences;
  uploadedGoogleDocs?: UploadedGoogleDocEntry[];
  restoredFileName?: string;
  restoredAt?: string;
  fullMarkdown: string;
  documentVersion?: number;
  documentContentHash?: string;
  lockedSectionNumbers?: number[];
  userEditedSectionNumbers?: number[];
  lastManualEditAt?: string;
  versionHistory?: import('./instructorReview.ts').InstructorDocVersionEntry[];
  instructorReviewHistory?: import('./instructorReview.ts').InstructorReviewHistoryEntry[];
  latestReviewAt?: string;
  latestReviewDocVersion?: number;
}

export interface CloLoSloAlignmentRow {
  id: string;
  clo: string;
  lo: string;
  slo: string;
  relationshipLevel: string;
  rationale: string;
}

export interface CloLoSloUnlinkedItem {
  id: string;
  category: 'CLO' | 'LO' | 'SLO';
  itemText: string;
  reason: string;
}

export interface CloLoSloAnalysisData {
  scaleLegend: string;
  clarificationNotes: string;
  cloCatalog?: string[];
  loCatalog?: string[];
  sloCatalog?: string[];
  rows: CloLoSloAlignmentRow[];
  unlinkedItems: CloLoSloUnlinkedItem[];
  observations: string[];
  recommendations: string[];
  analyzedAt: string;
}

