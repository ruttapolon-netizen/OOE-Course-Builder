export type PriorKnowledgeLevel = 'ไม่มี' | 'พื้นฐาน' | 'ปานกลาง' | 'ดี';

export interface TargetAudienceProfile {
  gradeOrYear: string;
  major: string;
  priorKnowledge: PriorKnowledgeLevel;
  languageSkill: string;
  additionalNotes: string;
}

export interface AudienceSlideChange {
  what: string;
  why: string;
}

export interface AudienceSlideDraft {
  slide_no: number;
  title: string;
  on_slide_text: string[];
  speaker_notes: string;
  changes?: AudienceSlideChange[];
  is_new?: boolean;
  needs_verification?: boolean;
  /** Optional link back to original Stage 6 SlideItem.id so sending back preserves images/layouts */
  sourceSlideId?: string;
}

export interface LearnerSimulationEntry {
  id: 'A' | 'B' | 'C';
  understood_as: string;
  confusing_points: string[];
  questions: string[];
  misconceptions: string[];
  score: number;
}

export interface SlideSimulationResult {
  slide_no: number;
  slide_title: string;
  learners: LearnerSimulationEntry[];
}

export type AlignmentStatus = 'aligned' | 'bloom_mismatch' | 'irrelevant';

export interface AlignmentMatrixRow {
  slide_no: number;
  key_idea: string;
  lo: string[];
  clo: string[];
  slo: string[];
  bloom_slide: string;
  bloom_required: string;
  status: AlignmentStatus;
  note: string;
}

export interface AlignmentGapItem {
  outcome_type: 'LO' | 'CLO' | 'SLO';
  outcome: string;
  reason: string;
}

export interface IssueSummaryItem {
  priority: 'high' | 'medium' | 'low';
  slide_no: number;
  issue: string;
}

export interface AudienceEvaluateResponse {
  simulation: SlideSimulationResult[];
  alignment: AlignmentMatrixRow[];
  gaps: AlignmentGapItem[];
  issues_summary: IssueSummaryItem[];
}

export interface AudienceReviseResponse {
  revised_slides: AudienceSlideDraft[];
  decisions_for_instructor: string[];
}

export interface GateCriterionResult {
  id:
    | 'avg_b'
    | 'avg_c'
    | 'min_score'
    | 'no_gaps'
    | 'no_bloom_mismatch'
    | 'no_misconceptions';
  label: string;
  targetDescription: string;
  actualValue: string;
  passed: boolean;
  details?: string;
}

export interface ComprehensionGateEvaluation {
  passed: boolean;
  avgScoreA: number;
  avgScoreB: number;
  avgScoreC: number;
  minSlideScore: number;
  lowScoreSlides: Array<{ slide_no: number; learner_id: 'A' | 'B' | 'C'; score: number }>;
  gapsCount: number;
  bloomMismatchCount: number;
  misconceptionCount: number;
  criteria: GateCriterionResult[];
  remainingIssues: string[];
}

export type VersionDecisionStatus = 'initial' | 'passed' | 'needs_revision' | 'instructor_decision';

export interface AudienceVersionSnapshot {
  id: string;
  versionNumber: number;
  label: string;
  createdAt: string;
  round: number;
  scope: 'full' | 'single-slide';
  targetSlideNo?: number;
  audience: TargetAudienceProfile;
  additionalFeedback?: string;
  slides: AudienceSlideDraft[];
  previousSlides?: AudienceSlideDraft[];
  evaluation: AudienceEvaluateResponse;
  gate: ComprehensionGateEvaluation;
  decisionsForInstructor: string[];
  status: VersionDecisionStatus;
}

export interface AudienceComprehensionPersistedState {
  audience: TargetAudienceProfile;
  cloText: string;
  loText: string;
  sloText: string;
  rawSlidesText: string;
  sourceLabel: string;
  sourceSlideIds: string[];
  versions: AudienceVersionSnapshot[];
  activeVersionId: string | null;
  baselineVersionId: string | null;
  updatedAt: string;
}

export type WorkflowPhase =
  | 'idle'
  | 'extract_pdf'
  | 'evaluate_initial'
  | 'revise'
  | 'reevaluate'
  | 'decide'
  | 'done';
