import type { SyllabusExtractedData, TqfExtractedData } from '../types/document.ts';

function asStr(val: unknown): string {
  return typeof val === 'string' ? val : val === null || val === undefined ? '' : String(val);
}

function asStrArr(val: unknown): string[] {
  if (typeof val === 'string') {
    return val
      .split(/\r?\n/)
      .map((s) => s.replace(/^[-•*]\s*/, '').trim())
      .filter(Boolean);
  }
  if (!Array.isArray(val)) return [];
  return val.map((item) => asStr(item).trim()).filter((s) => s !== '');
}

function parsePercentageNumber(rawPct: unknown, pctText: string): number | null {
  if (typeof rawPct === 'number' && Number.isFinite(rawPct)) return rawPct;
  if (typeof rawPct === 'string' && rawPct.trim() !== '') {
    const cleaned = rawPct.replace(/[๐-๙]/g, (ch) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(ch))).replace(/[^\d.]/g, '');
    const n = Number(cleaned);
    if (Number.isFinite(n) && cleaned !== '') return n;
  }
  if (pctText) {
    const thaiNorm = pctText.replace(/[๐-๙]/g, (ch) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(ch)));
    const match = thaiNorm.match(/(\d+(?:\.\d+)?)\s*%?/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

export function normalizeTqfData(rawInput: unknown): TqfExtractedData {
  const raw = (rawInput && typeof rawInput === 'object' ? rawInput : {}) as Partial<TqfExtractedData>;
  const gi = (raw.generalInfo && typeof raw.generalInfo === 'object' ? raw.generalInfo : {}) as Partial<
    TqfExtractedData['generalInfo']
  >;
  const ao = (raw.aimsAndObjectives && typeof raw.aimsAndObjectives === 'object'
    ? raw.aimsAndObjectives
    : {}) as Partial<TqfExtractedData['aimsAndObjectives']>;
  const no = (raw.natureAndOperation && typeof raw.natureAndOperation === 'object'
    ? raw.natureAndOperation
    : {}) as Partial<TqfExtractedData['natureAndOperation']>;
  const lod = (raw.learningOutcomesDevelopment && typeof raw.learningOutcomesDevelopment === 'object'
    ? raw.learningOutcomesDevelopment
    : {}) as Partial<TqfExtractedData['learningOutcomesDevelopment']>;
  const tap = (raw.teachingAndAssessmentPlan && typeof raw.teachingAndAssessmentPlan === 'object'
    ? raw.teachingAndAssessmentPlan
    : {}) as Partial<TqfExtractedData['teachingAndAssessmentPlan']>;
  const lr = (raw.learningResources && typeof raw.learningResources === 'object'
    ? raw.learningResources
    : {}) as Partial<TqfExtractedData['learningResources']>;
  const ei = (raw.evaluationAndImprovement && typeof raw.evaluationAndImprovement === 'object'
    ? raw.evaluationAndImprovement
    : {}) as Partial<TqfExtractedData['evaluationAndImprovement']>;

  return {
    documentType: asStr(raw.documentType),
    institution: asStr(raw.institution),
    campusOrFaculty: asStr(raw.campusOrFaculty),
    programName: asStr(raw.programName),
    generalInfo: {
      courseCode: asStr(gi.courseCode),
      courseTitleTh: asStr(gi.courseTitleTh),
      courseTitleEn: asStr(gi.courseTitleEn),
      credits: asStr(gi.credits),
      curriculumAndType: asStr(gi.curriculumAndType),
      responsibleInstructors: asStrArr(gi.responsibleInstructors),
      lecturers: asStrArr(gi.lecturers),
      semesterAndYear: asStr(gi.semesterAndYear),
      prerequisites: asStr(gi.prerequisites),
      corequisites: asStr(gi.corequisites),
      location: asStr(gi.location),
      lastUpdatedDate: asStr(gi.lastUpdatedDate),
    },
    aimsAndObjectives: {
      courseDescriptionTh: asStr(ao.courseDescriptionTh),
      courseDescriptionEn: asStr(ao.courseDescriptionEn),
      courseAims: asStrArr(ao.courseAims),
      developmentObjectives: asStr(ao.developmentObjectives),
      clos: Array.isArray(ao.clos)
        ? ao.clos
            .map((c) => {
              const rawSource = asStr((c as { source?: string })?.source).trim();
              const validSource: 'document' | 'ai_generated' | 'manual' | undefined =
                rawSource === 'document' || rawSource === 'ai_generated' || rawSource === 'manual'
                  ? rawSource
                  : undefined;
              return {
                code: asStr(c?.code).trim(),
                description: asStr(c?.description).trim(),
                ploMapping: asStr(c?.ploMapping).trim(),
                domainOrLevel: asStr(c?.domainOrLevel).trim(),
                ...(validSource ? { source: validSource } : {}),
              };
            })
            .filter((c) => {
              const desc = c.description.replace(/^[-–—•*\s]+$/, '').trim();
              const code = c.code.replace(/^[-–—•*\s]+$/, '').trim();
              if (!desc && !code) return false;
              if (
                (!desc || /^(ไม่มี|ไม่ระบุ|ไม่ปรากฏ|n\/a|none|-)$/i.test(desc)) &&
                (!code || /^(ไม่มี|ไม่ระบุ|ไม่ปรากฏ|n\/a|none|-)$/i.test(code))
              ) {
                return false;
              }
              if (/^(ไม่มี|ไม่ระบุ|ไม่ปรากฏ|n\/a|none|-)$/i.test(desc)) {
                return false;
              }
              return true;
            })
        : [],
      ...(ao.cloSource === 'document' ||
      ao.cloSource === 'ai_generated' ||
      ao.cloSource === 'manual'
        ? { cloSource: ao.cloSource }
        : {}),
      ...(asStr(ao.cloAnalysisNote).trim()
        ? { cloAnalysisNote: asStr(ao.cloAnalysisNote).trim() }
        : {}),
    },
    natureAndOperation: {
      lectureHours: asStr(no.lectureHours),
      tutorialHours: asStr(no.tutorialHours),
      labOrFieldHours: asStr(no.labOrFieldHours),
      selfStudyHours: asStr(no.selfStudyHours),
      totalHoursText: asStr(no.totalHoursText),
      consultationHoursPerWeek: asStr(no.consultationHoursPerWeek),
    },
    learningOutcomesDevelopment: {
      domains: Array.isArray(lod.domains)
        ? lod.domains
            .map((d) => ({
              domainName: asStr(d?.domainName),
              outcomes: asStrArr(d?.outcomes),
              teachingMethods: asStrArr(d?.teachingMethods),
              assessmentMethods: asStrArr(d?.assessmentMethods),
            }))
            .filter(
              (d) =>
                d.domainName.trim() !== '' ||
                d.outcomes.length > 0 ||
                d.teachingMethods.length > 0 ||
                d.assessmentMethods.length > 0
            )
        : [],
    },
    teachingAndAssessmentPlan: {
      weeklyPlan: Array.isArray(tap.weeklyPlan)
        ? tap.weeklyPlan.map((w, idx) => ({
            id: asStr(w?.id) || `week-${Date.now()}-${idx}`,
            week: asStr(w?.week) || `สัปดาห์ที่ ${idx + 1}`,
            topic: asStr(w?.topic),
            learningOutcomes: asStrArr(w?.learningOutcomes),
            ...(w?.learningOutcomeSource === 'document' ||
            w?.learningOutcomeSource === 'document_recheck' ||
            w?.learningOutcomeSource === 'bloom_generated' ||
            w?.learningOutcomeSource === 'clo_reanalyzed'
              ? { learningOutcomeSource: w.learningOutcomeSource }
              : {}),
            ...(asStr(w?.bloomTaxonomyLevel).trim()
              ? { bloomTaxonomyLevel: asStr(w?.bloomTaxonomyLevel).trim() }
              : {}),
            hours: asStr(w?.hours),
            activitiesAndMedia: asStr(w?.activitiesAndMedia),
            instructor: asStr(w?.instructor),
          }))
        : [],
      assessmentPlan: Array.isArray(tap.assessmentPlan)
        ? tap.assessmentPlan
            .map((a) => {
              const pctText = asStr(a?.percentageText);
              const pctNum = parsePercentageNumber(a?.percentage, pctText);
              return {
                learningOutcome: asStr(a?.learningOutcome),
                assessmentMethod: asStr(a?.assessmentMethod),
                assessmentWeek: asStr(a?.assessmentWeek),
                percentage: pctNum,
                percentageText: pctText || (pctNum !== null ? `${pctNum}%` : ''),
              };
            })
            .filter(
              (a) =>
                a.learningOutcome.trim() !== '' ||
                a.assessmentMethod.trim() !== '' ||
                a.percentage !== null ||
                a.percentageText.trim() !== ''
            )
        : [],
      gradingCriteria: asStr(tap.gradingCriteria),
    },
    learningResources: {
      requiredTextbooks: asStrArr(lr.requiredTextbooks),
      importantDocuments: asStrArr(lr.importantDocuments),
      recommendedResources: asStrArr(lr.recommendedResources),
    },
    evaluationAndImprovement: {
      studentEvaluationStrategies: asStrArr(ei.studentEvaluationStrategies),
      teachingEvaluationStrategies: asStrArr(ei.teachingEvaluationStrategies),
      teachingImprovement: asStrArr(ei.teachingImprovement),
      achievementVerification: asStrArr(ei.achievementVerification),
      reviewAndPlanning: asStrArr(ei.reviewAndPlanning),
    },
    additionalSections: Array.isArray(raw.additionalSections)
      ? raw.additionalSections
          .map((s) => ({
            sectionTitle: asStr(s?.sectionTitle),
            content: asStr(s?.content),
          }))
          .filter((s) => s.sectionTitle.trim() !== '' || s.content.trim() !== '')
      : [],
    extractionSummary: asStr(raw.extractionSummary),
  };
}

export function normalizeSyllabusData(rawInput: unknown): SyllabusExtractedData {
  const raw = (rawInput && typeof rawInput === 'object' ? rawInput : {}) as Partial<SyllabusExtractedData>;
  const ci = (raw.courseInfo && typeof raw.courseInfo === 'object' ? raw.courseInfo : {}) as Partial<
    SyllabusExtractedData['courseInfo']
  >;
  const ge = (raw.gradingAndEvaluation && typeof raw.gradingAndEvaluation === 'object'
    ? raw.gradingAndEvaluation
    : {}) as Partial<SyllabusExtractedData['gradingAndEvaluation']>;
  const cp = (raw.coursePolicies && typeof raw.coursePolicies === 'object'
    ? raw.coursePolicies
    : {}) as Partial<SyllabusExtractedData['coursePolicies']>;
  const mr = (raw.materialsAndResources && typeof raw.materialsAndResources === 'object'
    ? raw.materialsAndResources
    : {}) as Partial<SyllabusExtractedData['materialsAndResources']>;

  return {
    documentTitle: asStr(raw.documentTitle),
    courseInfo: {
      courseCode: asStr(ci.courseCode),
      courseTitleTh: asStr(ci.courseTitleTh),
      courseTitleEn: asStr(ci.courseTitleEn),
      credits: asStr(ci.credits),
      semester: asStr(ci.semester),
      academicYear: asStr(ci.academicYear),
      facultyOrDepartment: asStr(ci.facultyOrDepartment),
      scheduleTime: asStr(ci.scheduleTime),
      classroomOrPlatform: asStr(ci.classroomOrPlatform),
      prerequisites: asStr(ci.prerequisites),
    },
    instructors: Array.isArray(raw.instructors)
      ? raw.instructors.map((inst) => ({
          name: asStr(inst?.name),
          role: asStr(inst?.role),
          email: asStr(inst?.email),
          phoneOrContact: asStr(inst?.phoneOrContact),
          officeLocation: asStr(inst?.officeLocation),
          officeHours: asStr(inst?.officeHours),
        }))
      : [],
    courseDescription: asStr(raw.courseDescription),
    courseObjectives: asStrArr(raw.courseObjectives),
    learningOutcomes: Array.isArray(raw.learningOutcomes)
      ? raw.learningOutcomes.map((lo) => ({
          code: asStr(lo?.code),
          description: asStr(lo?.description),
          ploMapping: asStr(lo?.ploMapping),
          teachingMethods: asStrArr(lo?.teachingMethods),
          assessmentMethods: asStrArr(lo?.assessmentMethods),
          relatedWeeks: asStrArr(lo?.relatedWeeks),
        }))
      : [],
    weeklySchedule: Array.isArray(raw.weeklySchedule)
      ? raw.weeklySchedule.map((w, idx) => {
          const validLoDetails = Array.isArray(w?.loDetails)
            ? w.loDetails
                .map((d) => {
                  const text = asStr(d?.text);
                  const rawDomain = asStr(d?.domain);
                  const domain: 'Cognitive' | 'Affective' | 'Psychomotor' =
                    rawDomain === 'Affective' || rawDomain === 'Psychomotor' ? rawDomain : 'Cognitive';
                  const alignedClos = asStrArr(d?.alignedClos);
                  return {
                    text,
                    domain,
                    bloomLevel: asStr(d?.bloomLevel),
                    actionVerb: asStr(d?.actionVerb),
                    ...(alignedClos.length > 0 ? { alignedClos } : {}),
                  };
                })
                .filter((d) => d.text !== '')
            : [];
          const loSource =
            w?.loSource === 'obe_guideline' ||
            w?.loSource === 'tqf_aligned' ||
            w?.loSource === 'document' ||
            w?.loSource === 'manual'
              ? w.loSource
              : undefined;
          const rawAd =
            w?.assessmentDetails && typeof w.assessmentDetails === 'object'
              ? w.assessmentDetails
              : null;
          const assessmentText = rawAd ? asStr(rawAd.assessmentText) : '';
          const rawAssessmentType = rawAd ? asStr(rawAd.assessmentType) : '';
          const assessmentType: 'Formative' | 'Summative' | 'Formative & Summative' =
            rawAssessmentType === 'Summative' || rawAssessmentType === 'Formative & Summative'
              ? rawAssessmentType
              : 'Formative';
          const assessmentDetails =
            rawAd && assessmentText
              ? {
                  assessmentType,
                  methodCategory: asStr(rawAd.methodCategory),
                  scoringTool: asStr(rawAd.scoringTool),
                  ...(asStr(rawAd.activitiesText) ? { activitiesText: asStr(rawAd.activitiesText) } : {}),
                  assessmentText,
                }
              : undefined;
          const assessmentSource =
            w?.assessmentSource === 'obe_guideline' ||
            w?.assessmentSource === 'document' ||
            w?.assessmentSource === 'manual'
              ? w.assessmentSource
              : undefined;
          const validSubtopicEntries = Array.isArray(w?.subtopicEntries)
            ? w.subtopicEntries
                .map((se, seIdx) => {
                  const subtopic = asStr(se?.subtopic);
                  const clos = asStrArr(se?.clos);
                  const los = asStrArr(se?.los);
                  const slos = asStrArr(se?.slos);
                  const activitiesAndAssessment = asStr(se?.activitiesAndAssessment);
                  const assessmentMethod = asStr(se?.assessmentMethod);
                  const assessmentEvidence = asStr(se?.assessmentEvidence);
                  return {
                    id: asStr(se?.id) || `w${idx + 1}-s${seIdx + 1}`,
                    subtopic,
                    clos,
                    los,
                    slos,
                    activitiesAndAssessment,
                    ...(assessmentMethod ? { assessmentMethod } : {}),
                    ...(assessmentEvidence ? { assessmentEvidence } : {}),
                  };
                })
                .filter(
                  (se) =>
                    se.subtopic !== '' ||
                    se.clos.length > 0 ||
                    se.los.length > 0 ||
                    se.slos.length > 0 ||
                    se.activitiesAndAssessment !== ''
                )
            : [];
          const rawReport =
            w?.cloLoSloReport && typeof w.cloLoSloReport === 'object'
              ? w.cloLoSloReport
              : null;
          const cloLoSloReport = rawReport
            ? {
                assumptionsAndScope: asStr(rawReport.assumptionsAndScope),
                cloLoLinks: Array.isArray(rawReport.cloLoLinks)
                  ? rawReport.cloLoLinks
                      .map((link) => {
                        const rawLvl = asStr(link?.alignmentLevel);
                        const alignmentLevel: 'โดยตรง' | 'ทางอ้อม' | 'ไม่เชื่อมโยงโดยตรง' =
                          rawLvl === 'โดยตรง' || rawLvl === 'ทางอ้อม'
                            ? rawLvl
                            : 'ไม่เชื่อมโยงโดยตรง';
                        return {
                          cloOriginal: asStr(link?.cloOriginal),
                          supportingLo: asStr(link?.supportingLo),
                          alignmentLevel,
                          rationale: asStr(link?.rationale),
                        };
                      })
                      .filter((link) => link.cloOriginal !== '' || link.supportingLo !== '')
                  : [],
                topicLos: asStrArr(rawReport.topicLos),
                sloTable: Array.isArray(rawReport.sloTable)
                  ? rawReport.sloTable
                      .map((row) => ({
                        lo: asStr(row?.lo),
                        slo: asStr(row?.slo),
                        assessmentMethod: asStr(row?.assessmentMethod),
                        evidenceOrCriteria: asStr(row?.evidenceOrCriteria),
                      }))
                      .filter((row) => row.lo !== '' || row.slo !== '')
                  : [],
                applicationSummary: asStr(rawReport.applicationSummary),
                additionalSuggestions: asStr(rawReport.additionalSuggestions),
              }
            : undefined;
          const hasReportContent =
            cloLoSloReport &&
            (cloLoSloReport.assumptionsAndScope !== '' ||
              cloLoSloReport.cloLoLinks.length > 0 ||
              cloLoSloReport.topicLos.length > 0 ||
              cloLoSloReport.sloTable.length > 0 ||
              cloLoSloReport.applicationSummary !== '' ||
              cloLoSloReport.additionalSuggestions !== '');
          return {
            week: asStr(w?.week) || `สัปดาห์ที่ ${idx + 1}`,
            dateRange: asStr(w?.dateRange),
            topics: asStr(w?.topics),
            subtopics: asStrArr(w?.subtopics),
            ...(validSubtopicEntries.length > 0 ? { subtopicEntries: validSubtopicEntries } : {}),
            ...(hasReportContent ? { cloLoSloReport } : {}),
            activitiesOrAssignments: asStr(w?.activitiesOrAssignments),
            readings: asStr(w?.readings),
            instructor: asStr(w?.instructor),
            learningOutcomes: asStrArr(w?.learningOutcomes),
            ...(validLoDetails.length > 0 ? { loDetails: validLoDetails } : {}),
            ...(loSource ? { loSource } : {}),
            ...(assessmentDetails ? { assessmentDetails } : {}),
            ...(assessmentSource ? { assessmentSource } : {}),
            ...(w?.customLearningOutcomes === true ? { customLearningOutcomes: true } : {}),
          };
        })
      : [],
    gradingAndEvaluation: {
      components: Array.isArray(ge.components)
        ? ge.components.map((c) => ({
            item: asStr(c?.item),
            description: asStr(c?.description),
            percentage: typeof c?.percentage === 'number' && !Number.isNaN(c.percentage) ? c.percentage : null,
            percentageText: asStr(c?.percentageText),
            dueDateOrWeek: asStr(c?.dueDateOrWeek),
            alignedClos: asStrArr(c?.alignedClos),
          }))
        : [],
      gradeScale: Array.isArray(ge.gradeScale)
        ? ge.gradeScale.map((g) => ({
            grade: asStr(g?.grade),
            scoreRange: asStr(g?.scoreRange),
            description: asStr(g?.description),
          }))
        : [],
      evaluationNotes: asStr(ge.evaluationNotes),
    },
    relationshipMappings: Array.isArray(raw.relationshipMappings)
      ? raw.relationshipMappings.map((r) => ({
          cloCode: asStr(r?.cloCode),
          ploCode: asStr(r?.ploCode),
          relatedWeeks: asStr(r?.relatedWeeks),
          teachingStrategies: asStr(r?.teachingStrategies),
          assessmentItems: asStr(r?.assessmentItems),
          weightPercentage: asStr(r?.weightPercentage),
        }))
      : [],
    coursePolicies: {
      attendancePolicy: asStr(cp.attendancePolicy),
      lateSubmissionPolicy: asStr(cp.lateSubmissionPolicy),
      academicIntegrityPolicy: asStr(cp.academicIntegrityPolicy),
      aiAndDevicePolicy: asStr(cp.aiAndDevicePolicy),
      makeupExamPolicy: asStr(cp.makeupExamPolicy),
      otherPolicies: asStrArr(cp.otherPolicies),
    },
    materialsAndResources: {
      requiredTextbooks: asStrArr(mr.requiredTextbooks),
      recommendedReadings: asStrArr(mr.recommendedReadings),
      onlinePlatformsAndTools: asStrArr(mr.onlinePlatformsAndTools),
    },
    additionalSections: Array.isArray(raw.additionalSections)
      ? raw.additionalSections.map((s) => ({
          sectionTitle: asStr(s?.sectionTitle),
          content: asStr(s?.content),
        }))
      : [],
    extractionSummary: asStr(raw.extractionSummary),
  };
}
