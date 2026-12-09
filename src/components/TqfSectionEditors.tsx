import React, { useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import type {
  TqfAssessmentItem,
  TqfCloItem,
  TqfExtractedData,
  TqfLearningDomain,
} from '../types/document';

export type EditableTqfSection = 'sec1' | 'sec2' | 'sec3' | 'sec4' | 'sec5_2' | 'sec6' | 'sec7';

const arrToLines = (arr: string[]): string => (arr || []).filter(Boolean).join('\n');

const linesToArr = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-•*]\s+/, '').trim())
    .filter(Boolean);

const parsePercentage = (val: string): { percentage: number | null; percentageText: string } => {
  const trimmed = val.trim();
  if (!trimmed) return { percentage: null, percentageText: '' };
  const thaiDigits = '๐๑๒๓๔๕๖๗๘๙';
  const normalized = trimmed.replace(/[๐-๙]/g, (ch) => String(thaiDigits.indexOf(ch)));
  const match = normalized.match(/(\d+(?:\.\d+)?)/);
  if (!match) return { percentage: null, percentageText: trimmed };
  const num = Number(match[1]);
  const pct = Number.isFinite(num) ? num : null;
  const pctText = trimmed.includes('%') ? trimmed : pct !== null ? `${pct}%` : trimmed;
  return { percentage: pct, percentageText: pctText };
};

interface SectionEditorBarProps {
  title: string;
  onSave: () => void;
  onCancel: () => void;
}

const SectionEditorHeader: React.FC<SectionEditorBarProps> = ({ title, onSave, onCancel }) => (
  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-blue-200/80">
    <h4 className="text-sm font-semibold text-slate-900">แก้ไข{title}</h4>
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
        <span>ยกเลิก</span>
      </button>
      <button
        type="button"
        onClick={onSave}
        className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
      >
        <Check className="w-3.5 h-3.5" />
        <span>บันทึกการแก้ไข</span>
      </button>
    </div>
  </div>
);

interface SectionEditorProps {
  data: TqfExtractedData;
  onSave: (updated: TqfExtractedData) => void;
  onCancel: () => void;
}

export const Section1Editor: React.FC<SectionEditorProps> = ({ data, onSave, onCancel }) => {
  const [institution, setInstitution] = useState(data.institution);
  const [campusOrFaculty, setCampusOrFaculty] = useState(data.campusOrFaculty);
  const [programName, setProgramName] = useState(data.programName);
  const [courseCode, setCourseCode] = useState(data.generalInfo.courseCode);
  const [courseTitleTh, setCourseTitleTh] = useState(data.generalInfo.courseTitleTh);
  const [courseTitleEn, setCourseTitleEn] = useState(data.generalInfo.courseTitleEn);
  const [credits, setCredits] = useState(data.generalInfo.credits);
  const [curriculumAndType, setCurriculumAndType] = useState(data.generalInfo.curriculumAndType);
  const [responsibleText, setResponsibleText] = useState(arrToLines(data.generalInfo.responsibleInstructors));
  const [lecturersText, setLecturersText] = useState(arrToLines(data.generalInfo.lecturers));
  const [semesterAndYear, setSemesterAndYear] = useState(data.generalInfo.semesterAndYear);
  const [prerequisites, setPrerequisites] = useState(data.generalInfo.prerequisites);
  const [corequisites, setCorequisites] = useState(data.generalInfo.corequisites);
  const [location, setLocation] = useState(data.generalInfo.location);
  const [lastUpdatedDate, setLastUpdatedDate] = useState(data.generalInfo.lastUpdatedDate);

  const handleSave = () => {
    onSave({
      ...data,
      institution: institution.trim(),
      campusOrFaculty: campusOrFaculty.trim(),
      programName: programName.trim(),
      generalInfo: {
        courseCode: courseCode.trim(),
        courseTitleTh: courseTitleTh.trim(),
        courseTitleEn: courseTitleEn.trim(),
        credits: credits.trim(),
        curriculumAndType: curriculumAndType.trim(),
        responsibleInstructors: linesToArr(responsibleText),
        lecturers: linesToArr(lecturersText),
        semesterAndYear: semesterAndYear.trim(),
        prerequisites: prerequisites.trim(),
        corequisites: corequisites.trim(),
        location: location.trim(),
        lastUpdatedDate: lastUpdatedDate.trim(),
      },
    });
  };

  return (
    <div className="mt-3 p-5 border border-blue-200 bg-blue-50/30 rounded-xl space-y-4">
      <SectionEditorHeader title="หมวดที่ 1 ข้อมูลทั่วไป" onSave={handleSave} onCancel={onCancel} />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">สถาบันอุดมศึกษา</label>
          <input
            type="text"
            value={institution}
            onChange={(e) => setInstitution(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">วิทยาเขต / คณะ / ภาควิชา</label>
          <input
            type="text"
            value={campusOrFaculty}
            onChange={(e) => setCampusOrFaculty(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">ชื่อหลักสูตร</label>
          <input
            type="text"
            value={programName}
            onChange={(e) => setProgramName(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">1. รหัสวิชา</label>
          <input
            type="text"
            value={courseCode}
            onChange={(e) => setCourseCode(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">ชื่อวิชา (ภาษาไทย)</label>
          <input
            type="text"
            value={courseTitleTh}
            onChange={(e) => setCourseTitleTh(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">ชื่อวิชา (ภาษาอังกฤษ)</label>
          <input
            type="text"
            value={courseTitleEn}
            onChange={(e) => setCourseTitleEn(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">2. จำนวนหน่วยกิต</label>
          <input
            type="text"
            value={credits}
            onChange={(e) => setCredits(e.target.value)}
            placeholder="เช่น 3 (3-0-6)"
            className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">3. หลักสูตรและประเภทของรายวิชา</label>
          <input
            type="text"
            value={curriculumAndType}
            onChange={(e) => setCurriculumAndType(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">4.1 อาจารย์ผู้รับผิดชอบรายวิชา (1 ชื่อต่อบรรทัด)</label>
          <textarea
            rows={2}
            value={responsibleText}
            onChange={(e) => setResponsibleText(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">4.2 อาจารย์ผู้สอน (1 ชื่อต่อบรรทัด)</label>
          <textarea
            rows={2}
            value={lecturersText}
            onChange={(e) => setLecturersText(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">5. ภาคการศึกษา / ชั้นปีที่เรียน</label>
          <input
            type="text"
            value={semesterAndYear}
            onChange={(e) => setSemesterAndYear(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">6. รายวิชาที่ต้องเรียนมาก่อน (Pre-requisite)</label>
          <input
            type="text"
            value={prerequisites}
            onChange={(e) => setPrerequisites(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">7. รายวิชาที่ต้องเรียนพร้อมกัน (Co-requisite)</label>
          <input
            type="text"
            value={corequisites}
            onChange={(e) => setCorequisites(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">8. สถานที่เรียน</label>
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1 md:col-span-2">
          <label className="block text-xs font-medium text-slate-600">9. วันที่จัดทำหรือปรับปรุงรายละเอียดของรายวิชาครั้งล่าสุด</label>
          <input
            type="text"
            value={lastUpdatedDate}
            onChange={(e) => setLastUpdatedDate(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
      </div>
    </div>
  );
};

export const Section2Editor: React.FC<SectionEditorProps> = ({ data, onSave, onCancel }) => {
  const [courseDescriptionTh, setCourseDescriptionTh] = useState(data.aimsAndObjectives.courseDescriptionTh);
  const [courseDescriptionEn, setCourseDescriptionEn] = useState(data.aimsAndObjectives.courseDescriptionEn);
  const [courseAimsText, setCourseAimsText] = useState(arrToLines(data.aimsAndObjectives.courseAims));
  const [developmentObjectives, setDevelopmentObjectives] = useState(data.aimsAndObjectives.developmentObjectives);
  const [clos, setClos] = useState<TqfCloItem[]>(
    data.aimsAndObjectives.clos.map((c) => ({ ...c }))
  );

  const updateClo = (idx: number, field: keyof TqfCloItem, value: string) => {
    setClos((prev) => prev.map((c, i) => (i === idx ? { ...c, [field]: value } : c)));
  };

  const addClo = () => {
    setClos((prev) => [
      ...prev,
      { code: `CLO ${prev.length + 1}`, description: '', ploMapping: '', domainOrLevel: '' },
    ]);
  };

  const removeClo = (idx: number) => {
    setClos((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = () => {
    onSave({
      ...data,
      aimsAndObjectives: {
        courseDescriptionTh: courseDescriptionTh.trim(),
        courseDescriptionEn: courseDescriptionEn.trim(),
        courseAims: linesToArr(courseAimsText),
        developmentObjectives: developmentObjectives.trim(),
        clos: clos
          .map((c) => ({
            code: c.code.trim(),
            description: c.description.trim(),
            ploMapping: c.ploMapping.trim(),
            domainOrLevel: c.domainOrLevel.trim(),
          }))
          .filter((c) => c.code !== '' || c.description !== ''),
      },
    });
  };

  return (
    <div className="mt-3 p-5 border border-blue-200 bg-blue-50/30 rounded-xl space-y-5">
      <SectionEditorHeader title="หมวดที่ 2 จุดมุ่งหมายและวัตถุประสงค์" onSave={handleSave} onCancel={onCancel} />
      <div className="space-y-4">
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">คำอธิบายรายวิชา (ภาษาไทย)</label>
          <textarea
            rows={3}
            value={courseDescriptionTh}
            onChange={(e) => setCourseDescriptionTh(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">คำอธิบายรายวิชา (ภาษาอังกฤษ)</label>
          <textarea
            rows={3}
            value={courseDescriptionEn}
            onChange={(e) => setCourseDescriptionEn(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">
            1. จุดมุ่งหมายของรายวิชา (1 ข้อต่อบรรทัด)
          </label>
          <textarea
            rows={4}
            value={courseAimsText}
            onChange={(e) => setCourseAimsText(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">
            2. วัตถุประสงค์ในการพัฒนา/ปรับปรุงรายวิชา
          </label>
          <textarea
            rows={3}
            value={developmentObjectives}
            onChange={(e) => setDevelopmentObjectives(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>

        <div className="space-y-2 pt-2 border-t border-blue-200/70">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                ผลลัพธ์การเรียนรู้ที่คาดหวังของรายวิชา (CLOs)
              </label>
              <p className="text-[11px] text-blue-800 mt-0.5">
                เมื่อเพิ่ม แก้ไข หรือลบ CLOs แล้วกด &ldquo;บันทึกการแก้ไข&rdquo; ระบบจะวิเคราะห์ข้อมูลในหมวดที่ 5.1 แผนการสอนรายสัปดาห์และผลลัพธ์การเรียนรู้ (LO) ใหม่อีกครั้งโดยอัตโนมัติ
              </p>
            </div>
            <button
              type="button"
              onClick={addClo}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-800 bg-white border border-blue-200 rounded-md hover:bg-blue-50 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>เพิ่ม CLO</span>
            </button>
          </div>
          {clos.length === 0 ? (
            <p className="text-xs text-slate-500">ยังไม่มีรายการ CLO กดปุ่ม &ldquo;เพิ่ม CLO&rdquo; เพื่อสร้างรายการใหม่</p>
          ) : (
            <div className="space-y-2">
              {clos.map((clo, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 md:grid-cols-12 gap-2 p-3 bg-white border border-slate-200 rounded-lg items-start"
                >
                  <div className="md:col-span-2">
                    <input
                      type="text"
                      value={clo.code}
                      onChange={(e) => updateClo(idx, 'code', e.target.value)}
                      placeholder="CLO 1"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="md:col-span-5">
                    <textarea
                      rows={2}
                      value={clo.description}
                      onChange={(e) => updateClo(idx, 'description', e.target.value)}
                      placeholder="รายละเอียดผลลัพธ์การเรียนรู้..."
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <input
                      type="text"
                      value={clo.ploMapping}
                      onChange={(e) => updateClo(idx, 'ploMapping', e.target.value)}
                      placeholder="PLO ที่เชื่อมโยง"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <input
                      type="text"
                      value={clo.domainOrLevel}
                      onChange={(e) => updateClo(idx, 'domainOrLevel', e.target.value)}
                      placeholder="ด้าน / ระดับ"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="md:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => removeClo(idx)}
                      className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      aria-label="ลบ CLO"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const Section3Editor: React.FC<SectionEditorProps> = ({ data, onSave, onCancel }) => {
  const [courseDescriptionTh, setCourseDescriptionTh] = useState(data.aimsAndObjectives.courseDescriptionTh);
  const [courseDescriptionEn, setCourseDescriptionEn] = useState(data.aimsAndObjectives.courseDescriptionEn);
  const [lectureHours, setLectureHours] = useState(data.natureAndOperation.lectureHours);
  const [tutorialHours, setTutorialHours] = useState(data.natureAndOperation.tutorialHours);
  const [labOrFieldHours, setLabOrFieldHours] = useState(data.natureAndOperation.labOrFieldHours);
  const [selfStudyHours, setSelfStudyHours] = useState(data.natureAndOperation.selfStudyHours);
  const [totalHoursText, setTotalHoursText] = useState(data.natureAndOperation.totalHoursText);
  const [consultationHoursPerWeek, setConsultationHoursPerWeek] = useState(
    data.natureAndOperation.consultationHoursPerWeek
  );

  const handleSave = () => {
    onSave({
      ...data,
      aimsAndObjectives: {
        ...data.aimsAndObjectives,
        courseDescriptionTh: courseDescriptionTh.trim(),
        courseDescriptionEn: courseDescriptionEn.trim(),
      },
      natureAndOperation: {
        lectureHours: lectureHours.trim(),
        tutorialHours: tutorialHours.trim(),
        labOrFieldHours: labOrFieldHours.trim(),
        selfStudyHours: selfStudyHours.trim(),
        totalHoursText: totalHoursText.trim(),
        consultationHoursPerWeek: consultationHoursPerWeek.trim(),
      },
    });
  };

  return (
    <div className="mt-3 p-5 border border-blue-200 bg-blue-50/30 rounded-xl space-y-4">
      <SectionEditorHeader title="หมวดที่ 3 ลักษณะและการดำเนินการ" onSave={handleSave} onCancel={onCancel} />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1 md:col-span-2">
          <label className="block text-xs font-medium text-slate-600">3.1 คำอธิบายรายวิชา (ภาษาไทย)</label>
          <textarea
            rows={2}
            value={courseDescriptionTh}
            onChange={(e) => setCourseDescriptionTh(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>
        <div className="space-y-1 md:col-span-2">
          <label className="block text-xs font-medium text-slate-600">3.1 คำอธิบายรายวิชา (ภาษาอังกฤษ)</label>
          <textarea
            rows={2}
            value={courseDescriptionEn}
            onChange={(e) => setCourseDescriptionEn(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">3.2 ชั่วโมงบรรยายต่อภาคการศึกษา</label>
          <input
            type="text"
            value={lectureHours}
            onChange={(e) => setLectureHours(e.target.value)}
            placeholder="เช่น 45 ชั่วโมง"
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">3.2 ชั่วโมงสอนเสริมต่อภาคการศึกษา</label>
          <input
            type="text"
            value={tutorialHours}
            onChange={(e) => setTutorialHours(e.target.value)}
            placeholder="เช่น ตามความต้องการของนักศึกษา"
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">3.2 ชั่วโมงฝึกปฏิบัติ / ภาคสนาม / สหกิจ</label>
          <input
            type="text"
            value={labOrFieldHours}
            onChange={(e) => setLabOrFieldHours(e.target.value)}
            placeholder="เช่น 0 ชั่วโมง หรือ 30 ชั่วโมง"
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">3.2 ชั่วโมงการศึกษาด้วยตนเอง</label>
          <input
            type="text"
            value={selfStudyHours}
            onChange={(e) => setSelfStudyHours(e.target.value)}
            placeholder="เช่น 90 ชั่วโมง"
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">สรุปชั่วโมงรวมต่อภาคการศึกษา</label>
          <input
            type="text"
            value={totalHoursText}
            onChange={(e) => setTotalHoursText(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">
            3.3 จำนวนชั่วโมงต่อสัปดาห์ที่ให้คำปรึกษาแก่นักศึกษา
          </label>
          <input
            type="text"
            value={consultationHoursPerWeek}
            onChange={(e) => setConsultationHoursPerWeek(e.target.value)}
            placeholder="เช่น 1 ชั่วโมง/สัปดาห์ หรือผ่านช่องทางออนไลน์"
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>
      </div>
    </div>
  );
};

interface DomainDraft {
  domainName: string;
  outcomesText: string;
  teachingMethodsText: string;
  assessmentMethodsText: string;
}

const DEFAULT_DOMAINS = [
  '1. คุณธรรม จริยธรรม',
  '2. ความรู้',
  '3. ทักษะทางปัญญา',
  '4. ทักษะความสัมพันธ์ระหว่างบุคคลและความรับผิดชอบ',
  '5. ทักษะการวิเคราะห์เชิงตัวเลข การสื่อสาร และการใช้เทคโนโลยีสารสนเทศ',
];

export const Section4Editor: React.FC<SectionEditorProps> = ({ data, onSave, onCancel }) => {
  const [domains, setDomains] = useState<DomainDraft[]>(
    data.learningOutcomesDevelopment.domains.map((d) => ({
      domainName: d.domainName,
      outcomesText: arrToLines(d.outcomes),
      teachingMethodsText: arrToLines(d.teachingMethods),
      assessmentMethodsText: arrToLines(d.assessmentMethods),
    }))
  );

  const updateDomain = (idx: number, field: keyof DomainDraft, value: string) => {
    setDomains((prev) => prev.map((d, i) => (i === idx ? { ...d, [field]: value } : d)));
  };

  const addDomain = () => {
    const suggestedName = DEFAULT_DOMAINS[domains.length] || `ด้านที่ ${domains.length + 1}`;
    setDomains((prev) => [
      ...prev,
      { domainName: suggestedName, outcomesText: '', teachingMethodsText: '', assessmentMethodsText: '' },
    ]);
  };

  const removeDomain = (idx: number) => {
    setDomains((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = () => {
    const nextDomains: TqfLearningDomain[] = domains
      .map((d) => ({
        domainName: d.domainName.trim(),
        outcomes: linesToArr(d.outcomesText),
        teachingMethods: linesToArr(d.teachingMethodsText),
        assessmentMethods: linesToArr(d.assessmentMethodsText),
      }))
      .filter(
        (d) =>
          d.domainName !== '' ||
          d.outcomes.length > 0 ||
          d.teachingMethods.length > 0 ||
          d.assessmentMethods.length > 0
      );

    onSave({
      ...data,
      learningOutcomesDevelopment: {
        domains: nextDomains,
      },
    });
  };

  return (
    <div className="mt-3 p-5 border border-blue-200 bg-blue-50/30 rounded-xl space-y-4">
      <SectionEditorHeader title="หมวดที่ 4 การพัฒนาผลการเรียนรู้ของนักศึกษา" onSave={handleSave} onCancel={onCancel} />
      <div className="space-y-4">
        {domains.map((domain, idx) => (
          <div key={idx} className="p-4 bg-white border border-slate-200 rounded-lg space-y-3">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={domain.domainName}
                onChange={(e) => updateDomain(idx, 'domainName', e.target.value)}
                placeholder="ชื่อด้านผลการเรียนรู้ เช่น 1. คุณธรรม จริยธรรม"
                className="flex-1 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
              <button
                type="button"
                onClick={() => removeDomain(idx)}
                className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                aria-label="ลบด้านผลการเรียนรู้นี้"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-500">ผลการเรียนรู้ (1 ข้อ/บรรทัด)</label>
                <textarea
                  rows={4}
                  value={domain.outcomesText}
                  onChange={(e) => updateDomain(idx, 'outcomesText', e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-500">วิธีการสอน (1 ข้อ/บรรทัด)</label>
                <textarea
                  rows={4}
                  value={domain.teachingMethodsText}
                  onChange={(e) => updateDomain(idx, 'teachingMethodsText', e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-500">วิธีการประเมินผล (1 ข้อ/บรรทัด)</label>
                <textarea
                  rows={4}
                  value={domain.assessmentMethodsText}
                  onChange={(e) => updateDomain(idx, 'assessmentMethodsText', e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
                />
              </div>
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={addDomain}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-white border border-blue-200 rounded-md hover:bg-blue-50 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>เพิ่มด้านผลการเรียนรู้</span>
        </button>
      </div>
    </div>
  );
};

interface AssessmentDraft {
  learningOutcome: string;
  assessmentMethod: string;
  assessmentWeek: string;
  pctInput: string;
}

export const Section5AssessmentEditor: React.FC<SectionEditorProps> = ({ data, onSave, onCancel }) => {
  const [rows, setRows] = useState<AssessmentDraft[]>(
    data.teachingAndAssessmentPlan.assessmentPlan.map((item) => ({
      learningOutcome: item.learningOutcome,
      assessmentMethod: item.assessmentMethod,
      assessmentWeek: item.assessmentWeek,
      pctInput:
        item.percentageText || (item.percentage !== null ? `${item.percentage}%` : ''),
    }))
  );
  const [gradingCriteria, setGradingCriteria] = useState(data.teachingAndAssessmentPlan.gradingCriteria);

  const updateRow = (idx: number, field: keyof AssessmentDraft, value: string) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
  };

  const addRow = () => {
    setRows((prev) => [
      ...prev,
      { learningOutcome: '', assessmentMethod: '', assessmentWeek: '', pctInput: '' },
    ]);
  };

  const removeRow = (idx: number) => {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const draftTotal = rows.reduce((sum, r) => {
    const parsed = parsePercentage(r.pctInput);
    return sum + (parsed.percentage ?? 0);
  }, 0);

  const handleSave = () => {
    const nextAssessmentPlan: TqfAssessmentItem[] = rows
      .map((r) => {
        const parsed = parsePercentage(r.pctInput);
        return {
          learningOutcome: r.learningOutcome.trim(),
          assessmentMethod: r.assessmentMethod.trim(),
          assessmentWeek: r.assessmentWeek.trim(),
          percentage: parsed.percentage,
          percentageText: parsed.percentageText,
        };
      })
      .filter((r) => r.assessmentMethod !== '' || r.learningOutcome !== '' || r.percentage !== null);

    onSave({
      ...data,
      teachingAndAssessmentPlan: {
        ...data.teachingAndAssessmentPlan,
        assessmentPlan: nextAssessmentPlan,
        gradingCriteria: gradingCriteria.trim(),
      },
    });
  };

  return (
    <div className="mt-3 p-5 border border-blue-200 bg-blue-50/30 rounded-xl space-y-4">
      <SectionEditorHeader title="หมวดที่ 5.2 แผนการประเมินผลการเรียนรู้" onSave={handleSave} onCancel={onCancel} />
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span>สัดส่วนคะแนนรวมปัจจุบัน: <strong className="font-mono tabular-nums text-slate-900">{draftTotal}%</strong></span>
        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-800 bg-white border border-blue-200 rounded-md hover:bg-blue-50 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>เพิ่มรายการประเมิน</span>
        </button>
      </div>

      <div className="space-y-2">
        {rows.map((row, idx) => (
          <div
            key={idx}
            className="grid grid-cols-1 md:grid-cols-12 gap-2 p-3 bg-white border border-slate-200 rounded-lg items-start"
          >
            <div className="md:col-span-3">
              <input
                type="text"
                value={row.learningOutcome}
                onChange={(e) => updateRow(idx, 'learningOutcome', e.target.value)}
                placeholder="ผลการเรียนรู้ / CLO"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
            <div className="md:col-span-4">
              <input
                type="text"
                value={row.assessmentMethod}
                onChange={(e) => updateRow(idx, 'assessmentMethod', e.target.value)}
                placeholder="วิธีการประเมิน (เช่น สอบกลางภาค)"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
            <div className="md:col-span-2">
              <input
                type="text"
                value={row.assessmentWeek}
                onChange={(e) => updateRow(idx, 'assessmentWeek', e.target.value)}
                placeholder="สัปดาห์ที่ประเมิน"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
            <div className="md:col-span-2">
              <input
                type="text"
                value={row.pctInput}
                onChange={(e) => updateRow(idx, 'pctInput', e.target.value)}
                placeholder="เช่น 30%"
                className="w-full px-2.5 py-1.5 text-xs font-mono text-right bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
            <div className="md:col-span-1 flex justify-end">
              <button
                type="button"
                onClick={() => removeRow(idx)}
                className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                aria-label="ลบรายการประเมินนี้"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-1 pt-2 border-t border-blue-200/70">
        <label className="block text-xs font-medium text-slate-600">เกณฑ์การประเมินผล / การตัดเกรด</label>
        <textarea
          rows={3}
          value={gradingCriteria}
          onChange={(e) => setGradingCriteria(e.target.value)}
          placeholder="เช่น อิงเกณฑ์ A >= 80, B+ >= 75..."
          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
        />
      </div>
    </div>
  );
};

export const Section6Editor: React.FC<SectionEditorProps> = ({ data, onSave, onCancel }) => {
  const [requiredText, setRequiredText] = useState(arrToLines(data.learningResources.requiredTextbooks));
  const [importantText, setImportantText] = useState(arrToLines(data.learningResources.importantDocuments));
  const [recommendedText, setRecommendedText] = useState(arrToLines(data.learningResources.recommendedResources));

  const handleSave = () => {
    onSave({
      ...data,
      learningResources: {
        requiredTextbooks: linesToArr(requiredText),
        importantDocuments: linesToArr(importantText),
        recommendedResources: linesToArr(recommendedText),
      },
    });
  };

  return (
    <div className="mt-3 p-5 border border-blue-200 bg-blue-50/30 rounded-xl space-y-4">
      <SectionEditorHeader title="หมวดที่ 6 ทรัพยากรประกอบการเรียนการสอน" onSave={handleSave} onCancel={onCancel} />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">6.1 ตำราและเอกสารหลัก (1 รายการ/บรรทัด)</label>
          <textarea
            rows={5}
            value={requiredText}
            onChange={(e) => setRequiredText(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">6.2 เอกสารและข้อมูลสำคัญ (1 รายการ/บรรทัด)</label>
          <textarea
            rows={5}
            value={importantText}
            onChange={(e) => setImportantText(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">6.3 เอกสารและข้อมูลแนะนำ (1 รายการ/บรรทัด)</label>
          <textarea
            rows={5}
            value={recommendedText}
            onChange={(e) => setRecommendedText(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>
      </div>
    </div>
  );
};

export const Section7Editor: React.FC<SectionEditorProps> = ({ data, onSave, onCancel }) => {
  const [s71, setS71] = useState(arrToLines(data.evaluationAndImprovement.studentEvaluationStrategies));
  const [s72, setS72] = useState(arrToLines(data.evaluationAndImprovement.teachingEvaluationStrategies));
  const [s73, setS73] = useState(arrToLines(data.evaluationAndImprovement.teachingImprovement));
  const [s74, setS74] = useState(arrToLines(data.evaluationAndImprovement.achievementVerification));
  const [s75, setS75] = useState(arrToLines(data.evaluationAndImprovement.reviewAndPlanning));

  const handleSave = () => {
    onSave({
      ...data,
      evaluationAndImprovement: {
        studentEvaluationStrategies: linesToArr(s71),
        teachingEvaluationStrategies: linesToArr(s72),
        teachingImprovement: linesToArr(s73),
        achievementVerification: linesToArr(s74),
        reviewAndPlanning: linesToArr(s75),
      },
    });
  };

  return (
    <div className="mt-3 p-5 border border-blue-200 bg-blue-50/30 rounded-xl space-y-4">
      <SectionEditorHeader
        title="หมวดที่ 7 การประเมินและปรับปรุงการดำเนินการของรายวิชา"
        onSave={handleSave}
        onCancel={onCancel}
      />
      <div className="space-y-3">
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">
            7.1 กลยุทธ์การประเมินประสิทธิผลของรายวิชาโดยนักศึกษา (1 ข้อ/บรรทัด)
          </label>
          <textarea
            rows={3}
            value={s71}
            onChange={(e) => setS71(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">
            7.2 กลยุทธ์การประเมินการสอน (1 ข้อ/บรรทัด)
          </label>
          <textarea
            rows={3}
            value={s72}
            onChange={(e) => setS72(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">
            7.3 การปรับปรุงการสอน (1 ข้อ/บรรทัด)
          </label>
          <textarea
            rows={3}
            value={s73}
            onChange={(e) => setS73(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">
            7.4 การทวนสอบมาตรฐานผลสัมฤทธิ์ของนักศึกษาในรายวิชา (1 ข้อ/บรรทัด)
          </label>
          <textarea
            rows={3}
            value={s74}
            onChange={(e) => setS74(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">
            7.5 การดำเนินการทบทวนและการวางแผนปรับปรุงประสิทธิผลของรายวิชา (1 ข้อ/บรรทัด)
          </label>
          <textarea
            rows={3}
            value={s75}
            onChange={(e) => setS75(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700 leading-relaxed"
          />
        </div>
      </div>
    </div>
  );
};
