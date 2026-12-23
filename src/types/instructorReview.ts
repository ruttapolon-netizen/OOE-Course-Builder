import type {
  TextbookBlueprintData,
  TextbookGeneratedData,
  TextbookIllustration,
  TextbookSection,
} from './document.ts';
import type { SlideItem, Stage6SlidesData } from './studio.ts';

export type ReviewStatus =
  | 'READY'
  | 'NEEDS_FURTHER_REVIEW'
  | 'NEEDS_USER_INPUT'
  | 'CANCELLED';

export type ReviewPhase =
  | 'REVIEWING'
  | 'PLANNING_FIX'
  | 'REVISING'
  | 'RE_REVIEWING';

export type ReviewSeverity = 'CRITICAL' | 'MAJOR' | 'MINOR';

export type ReviewCriterionCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

export type ReviewScope =
  | 'full_document'
  | 'selected_sections'
  | 'slides_only'
  | 'document_and_slides';

export type ReviewMode = 'review_only' | 'review_and_fix';

export type ReviewIssueStatus =
  | 'open'
  | 'fixed'
  | 'proposed_for_user'
  | 'needs_user_decision';

export interface OutcomeEntry {
  code: string;
  text: string;
  origin: 'original_tqf' | 'original_syllabus' | 'original_stage3' | 'ai_proposed';
  sourceLabel: string;
}

export interface ReviewReferenceItem {
  citation: string;
  url?: string;
  verifiedSource?: boolean;
  location: string;
}

export interface ReviewIllustrationItem {
  figureId: string;
  title: string;
  sectionNumber: number;
  hasRenderableAsset: boolean;
  hasSource: boolean;
  sourceNote?: string;
}

export interface ReviewSnapshot {
  snapshotId: string;
  createdAt: string;
  courseCode: string;
  courseName: string;
  weekNumber: number;
  weekLabel: string;
  subtopicIndex: number;
  topic: string;
  description: string;
  subtopics: string[];
  mustTeachItems: string[];
  teachingFormat: string;
  targetDurationMinutes: number;
  clos: OutcomeEntry[];
  los: OutcomeEntry[];
  slos: OutcomeEntry[];
  sloMissingInSource: boolean;
  sloNotice: string | null;
  hierarchyAmbiguous: boolean;
  hierarchyAmbiguityNote: string | null;
  missingCriticalData: string[];
  documentVersion: number;
  documentContentHash: string;
  lockedSectionNumbers: number[];
  userEditedSectionNumbers: number[];
  blueprintMarkdown: string;
  sections: TextbookSection[];
  references: ReviewReferenceItem[];
  illustrations: ReviewIllustrationItem[];
  slides: SlideItem[] | null;
  deckVersion: number | null;
  syncedDocumentVersion: number | null;
  syncedDocumentHash: string | null;
}

export interface ReviewAlignmentRow {
  clo: string;
  slo: string;
  lo: string;
  contentTopics: string;
  activity: string;
  assessment: string;
  bloomLevelExpected?: string;
  bloomLevelObserved?: string;
  status: 'aligned' | 'partial' | 'missing' | 'mismatch';
  evidenceLocation: string;
}

export interface ReviewTimeSlotRow {
  phase: string;
  minutes: number;
  content: string;
  activity: string;
  sourceLocation: string;
  isBreak?: boolean;
}

export interface ReviewTimeAudit {
  rows: ReviewTimeSlotRow[];
  totalMinutes: number;
  targetMinutes: number;
  minAllowedMinutes: number;
  maxAllowedMinutes: number;
  status: 'pass' | 'under' | 'over' | 'missing' | 'impossible_short';
  summary: string;
}

export interface ReviewIssue {
  id: string;
  criterion: ReviewCriterionCode;
  location: string;
  severity: ReviewSeverity;
  problem: string;
  reason: string;
  evidence: string;
  fixApplied: string;
  status: ReviewIssueStatus;
  sectionNumber?: number;
  slideNumber?: number;
  requiresUserDecision?: boolean;
}

export interface ReviewChangeProposal {
  id: string;
  targetType: 'section' | 'blueprint' | 'slide' | 'appendix';
  targetKey: string;
  sectionNumber?: number;
  slideNumber?: number;
  slideId?: string;
  title: string;
  summary: string;
  criterion: ReviewCriterionCode;
  relatedIssueIds: string[];
  beforeText: string;
  afterText: string;
  beforeSlide?: SlideItem;
  afterSlide?: SlideItem;
  blockedByLock: boolean;
  lockReason?: string;
  appliedAutomatically: boolean;
}

export interface ReviewUserConfirmationItem {
  id: string;
  category:
    | 'missing_slo'
    | 'hierarchy_ambiguity'
    | 'locked_section_proposal'
    | 'time_constraint_conflict'
    | 'source_conflict'
    | 'missing_critical_data'
    | 'slide_sync';
  title: string;
  description: string;
  aiProposal?: string;
  aiProposalTag?: 'ข้อเสนอของ AI';
  relatedChangeId?: string;
  sectionNumber?: number;
  resolved?: boolean;
}

export interface ReviewSeverityCounts {
  critical: number;
  major: number;
  minor: number;
}

export interface ReviewRoundSummary {
  round: number;
  beforeCounts: ReviewSeverityCounts;
  afterCounts: ReviewSeverityCounts;
  timeTotalMinutes: number;
  timePassed: boolean;
  changesMade: number;
  note: string;
}

export interface SlideSyncStatus {
  hasSlides: boolean;
  isOutOfSync: boolean;
  latestDocumentVersion: number;
  syncedDocumentVersion: number | null;
  affectedSlideNumbers: number[];
  affectedSlideIds: string[];
  reason: string;
}

export interface InstructorReviewOptions {
  scope: ReviewScope;
  selectedSectionNumbers?: number[];
  affectedSlideIds?: string[];
  mode: ReviewMode;
  maxRounds: number;
  targetDurationMinutes: number;
}

export interface InstructorReviewReport {
  reportId: string;
  jobId?: string;
  createdAt: string;
  completedAt: string;
  status: ReviewStatus;
  statusLabel: string;
  stopReason: string;
  roundsExecuted: number;
  maxRounds: number;
  options: InstructorReviewOptions;
  baseDocumentVersion: number;
  baseDocumentHash: string;
  baseDeckVersion: number | null;
  beforeCounts: ReviewSeverityCounts;
  afterCounts: ReviewSeverityCounts;
  sloMissingInSource: boolean;
  sloNotice: string | null;
  alignmentMatrix: ReviewAlignmentRow[];
  timeAudit: ReviewTimeAudit;
  issues: ReviewIssue[];
  changes: ReviewChangeProposal[];
  userConfirmations: ReviewUserConfirmationItem[];
  roundHistory: ReviewRoundSummary[];
  slideSyncStatus: SlideSyncStatus;
  proposedBlueprintMarkdown?: string;
  proposedSections?: TextbookSection[];
  proposedSlides?: SlideItem[] | null;
  modelUsed?: string;
}

export interface InstructorReviewHistoryEntry {
  reportId: string;
  createdAt: string;
  status: ReviewStatus;
  statusLabel: string;
  roundsExecuted: number;
  beforeCounts: ReviewSeverityCounts;
  afterCounts: ReviewSeverityCounts;
  baseDocumentVersion: number;
  appliedVersion?: number;
  decision?: 'pending' | 'accepted_all' | 'accepted_partial' | 'rejected';
  report: InstructorReviewReport;
}

export interface InstructorDocVersionEntry {
  version: number;
  savedAt: string;
  reason: string;
  contentHash: string;
  title: string;
  blueprintMarkdown: string;
  sections: TextbookSection[];
}

export interface InstructorDeckVersionEntry {
  version: number;
  savedAt: string;
  reason: string;
  syncedDocumentVersion?: number;
  syncedDocumentHash?: string;
  slides: SlideItem[];
}

export interface InstructorReviewApiPayload {
  tqfData: unknown;
  syllabusData: unknown;
  stage3Mapping?: unknown;
  stage5Textbook: TextbookGeneratedData;
  stage6Slides?: Stage6SlidesData | null;
  weekNumber: number;
  subtopicIndex?: number;
  options: InstructorReviewOptions;
}

export interface ApplyChangesResult {
  updatedDoc: TextbookGeneratedData;
  updatedSlides: Stage6SlidesData | null;
  appliedChangeIds: string[];
  blockedProposals: ReviewUserConfirmationItem[];
  newDocumentVersion: number;
  newDeckVersion: number | null;
}

export type TextbookSectionRef = TextbookSection;
export type TextbookBlueprintRef = TextbookBlueprintData;
export type TextbookIllustrationRef = TextbookIllustration;
