import type { SyllabusExtractedData, TqfExtractedData } from '../types/document';

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function downloadTextFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function tqfWeeklyToCsv(data: TqfExtractedData): string {
  const headers = [
    'สัปดาห์ที่',
    'หัวข้อ/รายละเอียด',
    'ผลลัพธ์การเรียนรู้ (LO) ประจำสัปดาห์',
    'จำนวนชั่วโมง',
    'กิจกรรมการเรียนการสอนและสื่อที่ใช้',
    'อาจารย์ผู้สอน',
  ];
  const rows = data.teachingAndAssessmentPlan.weeklyPlan.map((row) => [
    escapeCsvCell(row.week),
    escapeCsvCell(row.topic),
    escapeCsvCell((row.learningOutcomes || []).join(' | ')),
    escapeCsvCell(row.hours),
    escapeCsvCell(row.activitiesAndMedia),
    escapeCsvCell(row.instructor),
  ]);
  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export function syllabusWeeklyToCsv(data: SyllabusExtractedData): string {
  const headers = [
    'สัปดาห์ที่',
    'ช่วงวันที่',
    'หัวข้อการสอน',
    'หัวข้อย่อยประจำสัปดาห์',
    'CLO',
    'LO',
    'SLO',
    'กิจกรรม / งาน / การประเมิน',
    'เอกสารอ่านประกอบ',
    'ผู้สอน',
  ];
  const rows: string[][] = [];
  for (const row of data.weeklySchedule) {
    if (row.subtopicEntries && row.subtopicEntries.length > 0) {
      for (const se of row.subtopicEntries) {
        rows.push([
          escapeCsvCell(row.week),
          escapeCsvCell(row.dateRange),
          escapeCsvCell(row.topics),
          escapeCsvCell(se.subtopic),
          escapeCsvCell((se.clos || []).join(' | ')),
          escapeCsvCell((se.los || []).join(' | ')),
          escapeCsvCell((se.slos || []).join(' | ')),
          escapeCsvCell(se.activitiesAndAssessment || row.activitiesOrAssignments),
          escapeCsvCell(row.readings),
          escapeCsvCell(row.instructor),
        ]);
      }
    } else if (row.subtopics && row.subtopics.length > 0) {
      row.subtopics.forEach((sub, idx) => {
        rows.push([
          escapeCsvCell(row.week),
          escapeCsvCell(row.dateRange),
          escapeCsvCell(row.topics),
          escapeCsvCell(sub),
          escapeCsvCell(''),
          escapeCsvCell(idx === 0 ? (row.learningOutcomes || []).join(' | ') : ''),
          escapeCsvCell(''),
          escapeCsvCell(idx === 0 ? row.activitiesOrAssignments : ''),
          escapeCsvCell(row.readings),
          escapeCsvCell(row.instructor),
        ]);
      });
    } else {
      rows.push([
        escapeCsvCell(row.week),
        escapeCsvCell(row.dateRange),
        escapeCsvCell(row.topics),
        escapeCsvCell(''),
        escapeCsvCell(''),
        escapeCsvCell((row.learningOutcomes || []).join(' | ')),
        escapeCsvCell(''),
        escapeCsvCell(row.activitiesOrAssignments),
        escapeCsvCell(row.readings),
        escapeCsvCell(row.instructor),
      ]);
    }
  }
  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export function tqfToMarkdown(data: TqfExtractedData): string {
  const lines: string[] = [];
  lines.push(`# ${data.documentType || 'เอกสาร มคอ.'}`);
  lines.push(`**สถาบัน:** ${data.institution || '-'} | **คณะ/ภาควิชา:** ${data.campusOrFaculty || '-'} | **หลักสูตร:** ${data.programName || '-'}`);
  lines.push('');
  lines.push('## หมวดที่ 1 ข้อมูลทั่วไป');
  lines.push(`- **รหัสวิชา:** ${data.generalInfo.courseCode || '-'}`);
  lines.push(`- **ชื่อวิชา (ไทย):** ${data.generalInfo.courseTitleTh || '-'}`);
  lines.push(`- **ชื่อวิชา (อังกฤษ):** ${data.generalInfo.courseTitleEn || '-'}`);
  lines.push(`- **หน่วยกิต:** ${data.generalInfo.credits || '-'}`);
  lines.push(`- **หลักสูตรและประเภทของรายวิชา:** ${data.generalInfo.curriculumAndType || '-'}`);
  lines.push(`- **อาจารย์ผู้รับผิดชอบรายวิชา:** ${data.generalInfo.responsibleInstructors.join(', ') || '-'}`);
  lines.push(`- **อาจารย์ผู้สอน:** ${data.generalInfo.lecturers.join(', ') || '-'}`);
  lines.push(`- **ภาคการศึกษา / ชั้นปี:** ${data.generalInfo.semesterAndYear || '-'}`);
  lines.push(`- **รายวิชาที่ต้องเรียนมาก่อน:** ${data.generalInfo.prerequisites || '-'}`);
  lines.push(`- **รายวิชาที่ต้องเรียนพร้อมกัน:** ${data.generalInfo.corequisites || '-'}`);
  lines.push(`- **สถานที่เรียน:** ${data.generalInfo.location || '-'}`);
  lines.push(`- **วันที่จัดทำ/ปรับปรุงล่าสุด:** ${data.generalInfo.lastUpdatedDate || '-'}`);
  lines.push('');
  lines.push('## หมวดที่ 2 จุดมุ่งหมายและวัตถุประสงค์');
  if (data.aimsAndObjectives.courseDescriptionTh) {
    lines.push(`**คำอธิบายรายวิชา (ไทย):** ${data.aimsAndObjectives.courseDescriptionTh}`);
  }
  if (data.aimsAndObjectives.courseDescriptionEn) {
    lines.push(`**คำอธิบายรายวิชา (อังกฤษ):** ${data.aimsAndObjectives.courseDescriptionEn}`);
  }
  if (data.aimsAndObjectives.courseAims.length > 0) {
    lines.push('### จุดมุ่งหมายของรายวิชา');
    data.aimsAndObjectives.courseAims.forEach((a, i) => lines.push(`${i + 1}. ${a}`));
  }
  if (data.aimsAndObjectives.clos.length > 0) {
    lines.push('### ผลลัพธ์การเรียนรู้ของรายวิชา (CLOs)');
    data.aimsAndObjectives.clos.forEach((c) => {
      lines.push(`- **${c.code}**: ${c.description}${c.ploMapping ? ` (PLO: ${c.ploMapping})` : ''}`);
    });
  }
  lines.push('');
  lines.push('## หมวดที่ 3 ลักษณะและการดำเนินการ');
  lines.push(
    `- บรรยาย: ${data.natureAndOperation.lectureHours || '-'} | สอนเสริม: ${data.natureAndOperation.tutorialHours || '-'} | ปฏิบัติ/ภาคสนาม: ${data.natureAndOperation.labOrFieldHours || '-'} | ศึกษาด้วยตนเอง: ${data.natureAndOperation.selfStudyHours || '-'}`
  );
  lines.push(`- เวลาให้คำปรึกษารายสัปดาห์: ${data.natureAndOperation.consultationHoursPerWeek || '-'}`);
  lines.push('');
  lines.push('## หมวดที่ 4 การพัฒนาผลการเรียนรู้ของนักศึกษา');
  data.learningOutcomesDevelopment.domains.forEach((d) => {
    lines.push(`### ${d.domainName}`);
    if (d.outcomes.length) lines.push(`- ผลการเรียนรู้: ${d.outcomes.join(' / ')}`);
    if (d.teachingMethods.length) lines.push(`- วิธีการสอน: ${d.teachingMethods.join(' / ')}`);
    if (d.assessmentMethods.length) lines.push(`- วิธีการประเมินผล: ${d.assessmentMethods.join(' / ')}`);
  });
  lines.push('');
  lines.push('## หมวดที่ 5 แผนการสอนและการประเมินผล');
  lines.push(`จำนวนสัปดาห์ในแผนการสอน: ${data.teachingAndAssessmentPlan.weeklyPlan.length}`);
  data.teachingAndAssessmentPlan.weeklyPlan.forEach((w) => {
    const los = w.learningOutcomes && w.learningOutcomes.length > 0 ? w.learningOutcomes.join(', ') : '-';
    lines.push(`- **${w.week}**: ${w.topic} | **LO:** ${los} | ชั่วโมง: ${w.hours || '-'}`);
  });
  lines.push(`รายการประเมินผล: ${data.teachingAndAssessmentPlan.assessmentPlan.length}`);
  return lines.join('\n');
}

export function syllabusToMarkdown(data: SyllabusExtractedData): string {
  const lines: string[] = [];
  lines.push(`# ${data.documentTitle || 'ประมวลรายวิชา (Course Syllabus)'}`);
  lines.push(`- **รหัสวิชา:** ${data.courseInfo.courseCode || '-'}`);
  lines.push(`- **ชื่อวิชา (ไทย):** ${data.courseInfo.courseTitleTh || '-'}`);
  lines.push(`- **ชื่อวิชา (อังกฤษ):** ${data.courseInfo.courseTitleEn || '-'}`);
  lines.push(`- **หน่วยกิต:** ${data.courseInfo.credits || '-'}`);
  lines.push(`- **ภาค/ปีการศึกษา:** ${data.courseInfo.semester || '-'} ${data.courseInfo.academicYear || ''}`);
  lines.push(`- **วัน-เวลาเรียน:** ${data.courseInfo.scheduleTime || '-'}`);
  lines.push(`- **สถานที่/ห้องเรียน:** ${data.courseInfo.classroomOrPlatform || '-'}`);
  lines.push('');
  if (data.instructors.length > 0) {
    lines.push('## อาจารย์ผู้สอน');
    data.instructors.forEach((inst) => {
      lines.push(`- **${inst.name}** (${inst.role || 'ผู้สอน'}) — อีเมล: ${inst.email || '-'} | Office Hours: ${inst.officeHours || '-'}`);
    });
    lines.push('');
  }
  lines.push('## คำอธิบายรายวิชา');
  lines.push(data.courseDescription || '-');
  lines.push('');
  if (data.weeklySchedule.length > 0) {
    lines.push('## แผนการเรียนและหัวข้อย่อยประจำสัปดาห์ (CLO / LO / SLO / การประเมิน)');
    data.weeklySchedule.forEach((w) => {
      if (w.subtopicEntries && w.subtopicEntries.length > 0) {
        lines.push(`### ${w.week}: ${w.topics}`);
        w.subtopicEntries.forEach((se) => {
          lines.push(
            `- **หัวข้อย่อย:** ${se.subtopic || '-'} | **CLO:** ${(se.clos || []).join('; ') || '-'} | **LO:** ${(se.los || []).join('; ') || '-'} | **SLO:** ${(se.slos || []).join('; ') || '-'} | **กิจกรรม/การประเมิน:** ${se.activitiesAndAssessment || '-'}`
          );
        });
      } else {
        const subs = w.subtopics && w.subtopics.length > 0 ? ` | หัวข้อย่อย: ${w.subtopics.join('; ')}` : '';
        const los = w.learningOutcomes && w.learningOutcomes.length > 0 ? ` | LO: ${w.learningOutcomes.join('; ')}` : '';
        lines.push(`- **${w.week}**: ${w.topics}${subs}${los}`);
      }
    });
    lines.push('');
  }
  if (data.gradingAndEvaluation.components.length > 0) {
    lines.push('## สัดส่วนการประเมินผล');
    data.gradingAndEvaluation.components.forEach((c) => {
      lines.push(`- **${c.item}**: ${c.percentageText || (c.percentage !== null ? `${c.percentage}%` : '-')} (${c.description || '-'})`);
    });
  }
  return lines.join('\n');
}
