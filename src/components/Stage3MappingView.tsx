import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Info,
  ListOrdered,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Table2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  deriveCloLoSloKsecMatrix,
  formatKsecSummaryLabel,
  getEffectiveCloLoSloKsecMatrix,
  type Stage3CloEntry,
  type Stage3CloLoSloKsecRow,
  type Stage3KsecAnalysisRow,
  type Stage3LoEntry,
  type Stage3MappingData,
  type Stage3MappingRow,
  type Stage3SloEntry,
} from '../types/studio';

interface Stage3MappingViewProps {
  data: Stage3MappingData | null;
  isGenerating: boolean;
  stageMessage: string;
  error: string | null;
  isManualEditing: boolean;
  onGenerate: () => void;
  onChange: (updated: Stage3MappingData) => void;
}

type Stage3SubTab = 'relation' | 'ksec' | 'mapping' | 'clo' | 'lo' | 'slo';

type DeletedUndoState =
  | { kind: 'relation'; index: number; item: Stage3CloLoSloKsecRow; label: string }
  | { kind: 'ksec'; index: number; item: Stage3KsecAnalysisRow; label: string }
  | { kind: 'mapping'; index: number; item: Stage3MappingRow; label: string }
  | { kind: 'clo'; index: number; item: Stage3CloEntry; label: string }
  | { kind: 'lo'; index: number; item: Stage3LoEntry; label: string }
  | { kind: 'slo'; index: number; item: Stage3SloEntry; label: string };

function linesToArray(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const KSEC_PRESETS = [
  'K – Knowledge (ด้านความรู้)',
  'S – Skills (ด้านทักษะ)',
  'E – Ethics (ด้านจริยธรรม)',
  'C – Character (ด้านลักษณะบุคคล)',
];

export const Stage3MappingView: React.FC<Stage3MappingViewProps> = ({
  data,
  isGenerating,
  stageMessage,
  error,
  isManualEditing,
  onGenerate,
  onChange,
}) => {
  const [activeTab, setActiveTab] = useState<Stage3SubTab>('relation');
  const [lastDeleted, setLastDeleted] = useState<DeletedUndoState | null>(null);

  // Course summary inline editor
  const [editingSummary, setEditingSummary] = useState(false);
  const [draftSummary, setDraftSummary] = useState('');
  const [draftMissingNotice, setDraftMissingNotice] = useState('');

  // CLO-LO-SLO-KSEC Relationship Matrix inline add/edit
  const [editingRelIdx, setEditingRelIdx] = useState<number | null>(null);
  const [draftRel, setDraftRel] = useState<Stage3CloLoSloKsecRow | null>(null);
  const [isAddingRel, setIsAddingRel] = useState(false);
  const [newRelDraft, setNewRelDraft] = useState<Stage3CloLoSloKsecRow | null>(null);

  // KSEC Analysis inline add/edit
  const [editingKsecIdx, setEditingKsecIdx] = useState<number | null>(null);
  const [draftKsec, setDraftKsec] = useState<{
    ksecCategory: string;
    cloText: string;
    loText: string;
    sloText: string;
    relatedWeeks: string;
  } | null>(null);
  const [isAddingKsec, setIsAddingKsec] = useState(false);
  const [newKsecDraft, setNewKsecDraft] = useState<{
    ksecCategory: string;
    cloText: string;
    loText: string;
    sloText: string;
    relatedWeeks: string;
  } | null>(null);

  // Weekly Mapping inline add/edit
  const [editingMapIdx, setEditingMapIdx] = useState<number | null>(null);
  const [draftMap, setDraftMap] = useState<{
    weekNumber: number;
    weekLabel: string;
    topic: string;
    ksecText: string;
    cloText: string;
    loText: string;
    sloText: string;
    assessText: string;
    alignmentNote: string;
  } | null>(null);
  const [isAddingMap, setIsAddingMap] = useState(false);
  const [newMapDraft, setNewMapDraft] = useState<{
    weekNumber: number;
    weekLabel: string;
    topic: string;
    ksecText: string;
    cloText: string;
    loText: string;
    sloText: string;
    assessText: string;
    alignmentNote: string;
  } | null>(null);

  // CLO inline add/edit
  const [editingCloIdx, setEditingCloIdx] = useState<number | null>(null);
  const [draftClo, setDraftClo] = useState<Stage3CloEntry | null>(null);
  const [isAddingClo, setIsAddingClo] = useState(false);
  const [newCloDraft, setNewCloDraft] = useState<Stage3CloEntry | null>(null);

  // LO inline add/edit
  const [editingLoIdx, setEditingLoIdx] = useState<number | null>(null);
  const [draftLo, setDraftLo] = useState<Stage3LoEntry | null>(null);
  const [isAddingLo, setIsAddingLo] = useState(false);
  const [newLoDraft, setNewLoDraft] = useState<Stage3LoEntry | null>(null);

  // SLO inline add/edit
  const [editingSloIdx, setEditingSloIdx] = useState<number | null>(null);
  const [draftSlo, setDraftSlo] = useState<Stage3SloEntry | null>(null);
  const [isAddingSlo, setIsAddingSlo] = useState(false);
  const [newSloDraft, setNewSloDraft] = useState<Stage3SloEntry | null>(null);

  // Gap Analysis & Summary Note inline editor
  const [editingGap, setEditingGap] = useState(false);
  const [draftGap, setDraftGap] = useState<{
    ethicsCoverageStatus: string;
    characterCoverageStatus: string;
    missingDataNotice: string;
    recommendationsText: string;
    summaryNote: string;
  } | null>(null);

  const ksecRows = data?.ksecAnalysis || [];
  const relationRows = data ? getEffectiveCloLoSloKsecMatrix(data) : [];

  const handleCreateManualStage3 = () => {
    const ts = Date.now();
    onChange({
      courseSummary: 'สรุปรายวิชา (สร้างและแก้ไขด้วยตนเอง)',
      ksecAnalysis: KSEC_PRESETS.map((cat, idx) => ({
        id: `ksec-${ts}-${idx + 1}`,
        ksecCategory: cat,
        cloItems: [],
        loItems: [],
        sloItems: [],
        relatedWeeks: '',
      })),
      cloLoSloKsecMatrix: [
        {
          id: `rel-${ts}-1`,
          clo: 'CLO1: ผลลัพธ์การเรียนรู้ระดับรายวิชาข้อที่ 1',
          lo: 'LO1.1: ผลลัพธ์การเรียนรู้ระดับหน่วยการเรียน',
          slo: 'SLO1.1: ผลลัพธ์การเรียนรู้เฉพาะรายสัปดาห์',
          ksecK: true,
          ksecS: true,
          ksecE: false,
          ksecC: false,
          ksecNote: 'K, S',
          relatedWeek: 'สัปดาห์ที่ 1',
          assessmentMethod: 'การอภิปรายและแบบฝึกหัดในชั้นเรียน',
        },
      ],
      clos: [
        {
          id: `clo-${ts}-1`,
          code: 'CLO1',
          ksecDomain: 'K – Knowledge',
          description: '',
          ploMapping: '',
          weightPercentage: '',
          assessmentWeeks: '',
        },
      ],
      los: [
        {
          id: `lo-${ts}-1`,
          code: 'LO1',
          domain: 'K – Knowledge (ด้านความรู้)',
          ksecCategory: 'K',
          description: '',
          relatedCloCodes: 'CLO1',
        },
      ],
      slos: [
        {
          id: `slo-${ts}-1`,
          code: 'SLO1.1',
          weekNumber: 1,
          ksecCategory: 'K – Knowledge',
          bloomLevel: 'เข้าใจ (Understand)',
          description: '',
          measurableVerb: 'อธิบาย',
          relatedLoCodes: 'LO1',
          isAiDraft: false,
        },
      ],
      mappings: [
        {
          id: `map-${ts}-1`,
          weekNumber: 1,
          weekLabel: 'สัปดาห์ที่ 1',
          topic: '',
          ksecDomains: ['K – ด้านความรู้'],
          cloItems: ['CLO1'],
          loItems: ['LO1'],
          sloItems: ['SLO1.1'],
          assessmentMethods: [],
          alignmentNote: '',
        },
      ],
      ksecGapAnalysis: {
        ethicsCoverageStatus: '',
        characterCoverageStatus: '',
        missingDataNotice: '',
        recommendations: [],
      },
      summaryNote: '',
      generatedAt: new Date().toISOString(),
    });
  };

  // --- Undo Delete ---
  const handleUndoDelete = () => {
    if (!data || !lastDeleted) return;
    if (lastDeleted.kind === 'relation') {
      const next = [...relationRows];
      next.splice(Math.min(lastDeleted.index, next.length), 0, lastDeleted.item);
      onChange({ ...data, cloLoSloKsecMatrix: next });
    } else if (lastDeleted.kind === 'ksec') {
      const next = [...(data.ksecAnalysis || [])];
      next.splice(Math.min(lastDeleted.index, next.length), 0, lastDeleted.item);
      onChange({ ...data, ksecAnalysis: next });
    } else if (lastDeleted.kind === 'mapping') {
      const next = [...data.mappings];
      next.splice(Math.min(lastDeleted.index, next.length), 0, lastDeleted.item);
      onChange({ ...data, mappings: next });
    } else if (lastDeleted.kind === 'clo') {
      const next = [...data.clos];
      next.splice(Math.min(lastDeleted.index, next.length), 0, lastDeleted.item);
      onChange({ ...data, clos: next });
    } else if (lastDeleted.kind === 'lo') {
      const next = [...data.los];
      next.splice(Math.min(lastDeleted.index, next.length), 0, lastDeleted.item);
      onChange({ ...data, los: next });
    } else if (lastDeleted.kind === 'slo') {
      const next = [...data.slos];
      next.splice(Math.min(lastDeleted.index, next.length), 0, lastDeleted.item);
      onChange({ ...data, slos: next });
    }
    setLastDeleted(null);
  };

  // --- Bulk Update Helpers (used when isManualEditing is active) ---
  const updateRelationRowDirect = (index: number, patch: Partial<Stage3CloLoSloKsecRow>) => {
    if (!data) return;
    const next = [...relationRows];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, cloLoSloKsecMatrix: next });
  };

  const handleSyncRelationFromTables = () => {
    if (!data) return;
    setEditingRelIdx(null);
    setDraftRel(null);
    onChange({
      ...data,
      cloLoSloKsecMatrix: deriveCloLoSloKsecMatrix(data),
    });
  };

  const openAddRelationRow = () => {
    if (!data) return;
    setEditingRelIdx(null);
    setDraftRel(null);
    const defaultClo = data.clos[0]
      ? `${data.clos[0].code}${data.clos[0].description ? `: ${data.clos[0].description}` : ''}`
      : 'CLO1';
    const defaultLo = data.los[0]
      ? `${data.los[0].code}${data.los[0].description ? `: ${data.los[0].description}` : ''}`
      : 'LO1.1';
    setNewRelDraft({
      id: `rel-${Date.now()}`,
      clo: defaultClo,
      lo: defaultLo,
      slo: `SLO${relationRows.length + 1}: `,
      ksecK: true,
      ksecS: true,
      ksecE: false,
      ksecC: false,
      ksecNote: '',
      relatedWeek: `สัปดาห์ที่ ${Math.min(relationRows.length + 1, 15)}`,
      assessmentMethod: '',
    });
    setIsAddingRel(true);
  };

  const saveNewRelationRow = () => {
    if (!data || !newRelDraft) return;
    const row: Stage3CloLoSloKsecRow = {
      ...newRelDraft,
      id: `rel-${Date.now()}`,
      clo: newRelDraft.clo.trim() || 'CLO1',
      lo: newRelDraft.lo.trim() || 'LO1.1',
      slo: newRelDraft.slo.trim() || 'SLO1.1',
      ksecNote: (newRelDraft.ksecNote || '').trim(),
      relatedWeek: (newRelDraft.relatedWeek || '').trim(),
      assessmentMethod: (newRelDraft.assessmentMethod || '').trim(),
    };
    onChange({ ...data, cloLoSloKsecMatrix: [...relationRows, row] });
    setIsAddingRel(false);
    setNewRelDraft(null);
  };

  const startEditRelationRow = (idx: number) => {
    const row = relationRows[idx];
    if (!row) return;
    setIsAddingRel(false);
    setNewRelDraft(null);
    setEditingRelIdx(idx);
    setDraftRel({ ...row });
  };

  const saveEditRelationRow = () => {
    if (!data || editingRelIdx === null || !draftRel) return;
    const next = [...relationRows];
    next[editingRelIdx] = {
      ...draftRel,
      clo: draftRel.clo.trim() || next[editingRelIdx].clo,
      lo: draftRel.lo.trim() || next[editingRelIdx].lo,
      slo: draftRel.slo.trim() || next[editingRelIdx].slo,
      ksecNote: (draftRel.ksecNote || '').trim(),
      relatedWeek: (draftRel.relatedWeek || '').trim(),
      assessmentMethod: (draftRel.assessmentMethod || '').trim(),
    };
    onChange({ ...data, cloLoSloKsecMatrix: next });
    setEditingRelIdx(null);
    setDraftRel(null);
  };

  const removeRelationRow = (idx: number) => {
    if (!data) return;
    const target = relationRows[idx];
    if (!target) return;
    if (editingRelIdx === idx) {
      setEditingRelIdx(null);
      setDraftRel(null);
    } else if (editingRelIdx !== null && editingRelIdx > idx) {
      setEditingRelIdx(editingRelIdx - 1);
    }
    setLastDeleted({
      kind: 'relation',
      index: idx,
      item: target,
      label: target.slo.slice(0, 40) || target.clo.slice(0, 40) || 'แถวตารางความสัมพันธ์ CLO–LO–SLO–KSEC',
    });
    onChange({
      ...data,
      cloLoSloKsecMatrix: relationRows.filter((_, i) => i !== idx),
    });
  };

  const updateKsecRowDirect = (index: number, patch: Partial<Stage3KsecAnalysisRow>) => {
    if (!data) return;
    const next = [...(data.ksecAnalysis || [])];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, ksecAnalysis: next });
  };

  const updateCloDirect = (index: number, patch: Partial<Stage3CloEntry>) => {
    if (!data) return;
    const next = [...data.clos];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, clos: next });
  };

  const updateLoDirect = (index: number, patch: Partial<Stage3LoEntry>) => {
    if (!data) return;
    const next = [...data.los];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, los: next });
  };

  const updateSloDirect = (index: number, patch: Partial<Stage3SloEntry>) => {
    if (!data) return;
    const next = [...data.slos];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, slos: next });
  };

  const updateMappingDirect = (index: number, patch: Partial<Stage3MappingRow>) => {
    if (!data) return;
    const next = [...data.mappings];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, mappings: next });
  };

  // --- Summary Edit ---
  const openEditSummary = () => {
    if (!data) return;
    setDraftSummary(data.courseSummary || '');
    setDraftMissingNotice(data.ksecGapAnalysis?.missingDataNotice || '');
    setEditingSummary(true);
  };

  const saveEditSummary = () => {
    if (!data) return;
    onChange({
      ...data,
      courseSummary: draftSummary.trim(),
      ksecGapAnalysis: {
        ethicsCoverageStatus: data.ksecGapAnalysis?.ethicsCoverageStatus || '',
        characterCoverageStatus: data.ksecGapAnalysis?.characterCoverageStatus || '',
        missingDataNotice: draftMissingNotice.trim(),
        recommendations: data.ksecGapAnalysis?.recommendations || [],
      },
    });
    setEditingSummary(false);
  };

  // --- KSEC CRUD ---
  const openAddKsec = () => {
    setEditingKsecIdx(null);
    setDraftKsec(null);
    const used = new Set(ksecRows.map((r) => r.ksecCategory));
    const nextPreset = KSEC_PRESETS.find((p) => !used.has(p)) || KSEC_PRESETS[0];
    setNewKsecDraft({
      ksecCategory: nextPreset,
      cloText: '',
      loText: '',
      sloText: '',
      relatedWeeks: '',
    });
    setIsAddingKsec(true);
  };

  const saveNewKsec = () => {
    if (!data || !newKsecDraft) return;
    const item: Stage3KsecAnalysisRow = {
      id: `ksec-${Date.now()}`,
      ksecCategory: newKsecDraft.ksecCategory.trim() || 'K – Knowledge (ด้านความรู้)',
      cloItems: linesToArray(newKsecDraft.cloText),
      loItems: linesToArray(newKsecDraft.loText),
      sloItems: linesToArray(newKsecDraft.sloText),
      relatedWeeks: newKsecDraft.relatedWeeks.trim(),
    };
    onChange({ ...data, ksecAnalysis: [...ksecRows, item] });
    setIsAddingKsec(false);
    setNewKsecDraft(null);
  };

  const startEditKsec = (idx: number) => {
    const row = ksecRows[idx];
    if (!row) return;
    setIsAddingKsec(false);
    setNewKsecDraft(null);
    setEditingKsecIdx(idx);
    setDraftKsec({
      ksecCategory: row.ksecCategory || '',
      cloText: (row.cloItems || []).join('\n'),
      loText: (row.loItems || []).join('\n'),
      sloText: (row.sloItems || []).join('\n'),
      relatedWeeks: row.relatedWeeks || '',
    });
  };

  const saveEditKsec = () => {
    if (!data || editingKsecIdx === null || !draftKsec) return;
    const next = [...ksecRows];
    next[editingKsecIdx] = {
      ...next[editingKsecIdx],
      ksecCategory: draftKsec.ksecCategory.trim() || next[editingKsecIdx].ksecCategory,
      cloItems: linesToArray(draftKsec.cloText),
      loItems: linesToArray(draftKsec.loText),
      sloItems: linesToArray(draftKsec.sloText),
      relatedWeeks: draftKsec.relatedWeeks.trim(),
    };
    onChange({ ...data, ksecAnalysis: next });
    setEditingKsecIdx(null);
    setDraftKsec(null);
  };

  const removeKsecRow = (idx: number) => {
    if (!data) return;
    const target = ksecRows[idx];
    if (!target) return;
    if (editingKsecIdx === idx) {
      setEditingKsecIdx(null);
      setDraftKsec(null);
    } else if (editingKsecIdx !== null && editingKsecIdx > idx) {
      setEditingKsecIdx(editingKsecIdx - 1);
    }
    setLastDeleted({ kind: 'ksec', index: idx, item: target, label: target.ksecCategory || 'แถว KSEC' });
    onChange({ ...data, ksecAnalysis: ksecRows.filter((_, i) => i !== idx) });
  };

  // --- Mapping CRUD ---
  const openAddMap = () => {
    if (!data) return;
    setEditingMapIdx(null);
    setDraftMap(null);
    const nextWeek = data.mappings.length + 1;
    setNewMapDraft({
      weekNumber: nextWeek,
      weekLabel: `สัปดาห์ที่ ${nextWeek}`,
      topic: '',
      ksecText: 'K – ด้านความรู้',
      cloText: '',
      loText: '',
      sloText: '',
      assessText: '',
      alignmentNote: '',
    });
    setIsAddingMap(true);
  };

  const saveNewMap = () => {
    if (!data || !newMapDraft) return;
    const row: Stage3MappingRow = {
      id: `map-${Date.now()}`,
      weekNumber: Number(newMapDraft.weekNumber) || data.mappings.length + 1,
      weekLabel: newMapDraft.weekLabel.trim() || `สัปดาห์ที่ ${data.mappings.length + 1}`,
      topic: newMapDraft.topic.trim(),
      ksecDomains: linesToArray(newMapDraft.ksecText),
      cloItems: linesToArray(newMapDraft.cloText),
      loItems: linesToArray(newMapDraft.loText),
      sloItems: linesToArray(newMapDraft.sloText),
      assessmentMethods: linesToArray(newMapDraft.assessText),
      alignmentNote: newMapDraft.alignmentNote.trim(),
    };
    onChange({ ...data, mappings: [...data.mappings, row] });
    setIsAddingMap(false);
    setNewMapDraft(null);
  };

  const startEditMap = (idx: number) => {
    if (!data) return;
    const row = data.mappings[idx];
    if (!row) return;
    setIsAddingMap(false);
    setNewMapDraft(null);
    setEditingMapIdx(idx);
    setDraftMap({
      weekNumber: row.weekNumber || idx + 1,
      weekLabel: row.weekLabel || `สัปดาห์ที่ ${idx + 1}`,
      topic: row.topic || '',
      ksecText: (row.ksecDomains || []).join('\n'),
      cloText: (row.cloItems || []).join('\n'),
      loText: (row.loItems || []).join('\n'),
      sloText: (row.sloItems || []).join('\n'),
      assessText: (row.assessmentMethods || []).join('\n'),
      alignmentNote: row.alignmentNote || '',
    });
  };

  const saveEditMap = () => {
    if (!data || editingMapIdx === null || !draftMap) return;
    const next = [...data.mappings];
    next[editingMapIdx] = {
      ...next[editingMapIdx],
      weekNumber: Number(draftMap.weekNumber) || editingMapIdx + 1,
      weekLabel: draftMap.weekLabel.trim() || `สัปดาห์ที่ ${editingMapIdx + 1}`,
      topic: draftMap.topic.trim(),
      ksecDomains: linesToArray(draftMap.ksecText),
      cloItems: linesToArray(draftMap.cloText),
      loItems: linesToArray(draftMap.loText),
      sloItems: linesToArray(draftMap.sloText),
      assessmentMethods: linesToArray(draftMap.assessText),
      alignmentNote: draftMap.alignmentNote.trim(),
    };
    onChange({ ...data, mappings: next });
    setEditingMapIdx(null);
    setDraftMap(null);
  };

  const removeMappingRow = (idx: number) => {
    if (!data) return;
    const target = data.mappings[idx];
    if (!target) return;
    if (editingMapIdx === idx) {
      setEditingMapIdx(null);
      setDraftMap(null);
    } else if (editingMapIdx !== null && editingMapIdx > idx) {
      setEditingMapIdx(editingMapIdx - 1);
    }
    setLastDeleted({ kind: 'mapping', index: idx, item: target, label: target.weekLabel || `สัปดาห์ที่ ${idx + 1}` });
    onChange({ ...data, mappings: data.mappings.filter((_, i) => i !== idx) });
  };

  const handleRenumberMappingWeeks = () => {
    if (!data) return;
    setEditingMapIdx(null);
    setDraftMap(null);
    onChange({
      ...data,
      mappings: data.mappings.map((m, idx) => ({
        ...m,
        weekNumber: idx + 1,
        weekLabel: `สัปดาห์ที่ ${idx + 1}`,
      })),
    });
  };

  // --- CLO CRUD ---
  const openAddClo = () => {
    if (!data) return;
    setEditingCloIdx(null);
    setDraftClo(null);
    const idx = data.clos.length + 1;
    setNewCloDraft({
      id: `clo-${Date.now()}`,
      code: `CLO${idx}`,
      ksecDomain: 'K – Knowledge',
      description: '',
      ploMapping: '',
      weightPercentage: '',
      assessmentWeeks: '',
    });
    setIsAddingClo(true);
  };

  const saveNewClo = () => {
    if (!data || !newCloDraft) return;
    onChange({
      ...data,
      clos: [
        ...data.clos,
        {
          ...newCloDraft,
          code: newCloDraft.code.trim() || `CLO${data.clos.length + 1}`,
          ksecDomain: (newCloDraft.ksecDomain || '').trim(),
          description: newCloDraft.description.trim(),
          ploMapping: newCloDraft.ploMapping.trim(),
          weightPercentage: newCloDraft.weightPercentage.trim(),
          assessmentWeeks: newCloDraft.assessmentWeeks.trim(),
        },
      ],
    });
    setIsAddingClo(false);
    setNewCloDraft(null);
  };

  const startEditClo = (idx: number) => {
    if (!data) return;
    const item = data.clos[idx];
    if (!item) return;
    setIsAddingClo(false);
    setNewCloDraft(null);
    setEditingCloIdx(idx);
    setDraftClo({ ...item });
  };

  const saveEditClo = () => {
    if (!data || editingCloIdx === null || !draftClo) return;
    const next = [...data.clos];
    next[editingCloIdx] = {
      ...draftClo,
      code: draftClo.code.trim() || `CLO${editingCloIdx + 1}`,
      ksecDomain: (draftClo.ksecDomain || '').trim(),
      description: draftClo.description.trim(),
      ploMapping: draftClo.ploMapping.trim(),
      weightPercentage: draftClo.weightPercentage.trim(),
      assessmentWeeks: draftClo.assessmentWeeks.trim(),
    };
    onChange({ ...data, clos: next });
    setEditingCloIdx(null);
    setDraftClo(null);
  };

  const removeClo = (idx: number) => {
    if (!data) return;
    const target = data.clos[idx];
    if (!target) return;
    if (editingCloIdx === idx) {
      setEditingCloIdx(null);
      setDraftClo(null);
    } else if (editingCloIdx !== null && editingCloIdx > idx) {
      setEditingCloIdx(editingCloIdx - 1);
    }
    setLastDeleted({ kind: 'clo', index: idx, item: target, label: target.code || 'CLO' });
    onChange({ ...data, clos: data.clos.filter((_, i) => i !== idx) });
  };

  // --- LO CRUD ---
  const openAddLo = () => {
    if (!data) return;
    setEditingLoIdx(null);
    setDraftLo(null);
    const idx = data.los.length + 1;
    setNewLoDraft({
      id: `lo-${Date.now()}`,
      code: `LO${idx}`,
      domain: 'K – Knowledge (ด้านความรู้)',
      ksecCategory: 'K',
      description: '',
      relatedCloCodes: data.clos[0]?.code || 'CLO1',
    });
    setIsAddingLo(true);
  };

  const saveNewLo = () => {
    if (!data || !newLoDraft) return;
    onChange({
      ...data,
      los: [
        ...data.los,
        {
          ...newLoDraft,
          code: newLoDraft.code.trim() || `LO${data.los.length + 1}`,
          domain: newLoDraft.domain.trim(),
          ksecCategory: (newLoDraft.ksecCategory || '').trim(),
          description: newLoDraft.description.trim(),
          relatedCloCodes: newLoDraft.relatedCloCodes.trim(),
        },
      ],
    });
    setIsAddingLo(false);
    setNewLoDraft(null);
  };

  const startEditLo = (idx: number) => {
    if (!data) return;
    const item = data.los[idx];
    if (!item) return;
    setIsAddingLo(false);
    setNewLoDraft(null);
    setEditingLoIdx(idx);
    setDraftLo({ ...item });
  };

  const saveEditLo = () => {
    if (!data || editingLoIdx === null || !draftLo) return;
    const next = [...data.los];
    next[editingLoIdx] = {
      ...draftLo,
      code: draftLo.code.trim() || `LO${editingLoIdx + 1}`,
      domain: draftLo.domain.trim(),
      ksecCategory: (draftLo.ksecCategory || '').trim(),
      description: draftLo.description.trim(),
      relatedCloCodes: draftLo.relatedCloCodes.trim(),
    };
    onChange({ ...data, los: next });
    setEditingLoIdx(null);
    setDraftLo(null);
  };

  const removeLo = (idx: number) => {
    if (!data) return;
    const target = data.los[idx];
    if (!target) return;
    if (editingLoIdx === idx) {
      setEditingLoIdx(null);
      setDraftLo(null);
    } else if (editingLoIdx !== null && editingLoIdx > idx) {
      setEditingLoIdx(editingLoIdx - 1);
    }
    setLastDeleted({ kind: 'lo', index: idx, item: target, label: target.code || 'LO' });
    onChange({ ...data, los: data.los.filter((_, i) => i !== idx) });
  };

  // --- SLO CRUD ---
  const openAddSlo = () => {
    if (!data) return;
    setEditingSloIdx(null);
    setDraftSlo(null);
    const nextWeek = data.slos.length > 0 ? data.slos[data.slos.length - 1].weekNumber : 1;
    setNewSloDraft({
      id: `slo-${Date.now()}`,
      code: `SLO${nextWeek}.${data.slos.filter((s) => s.weekNumber === nextWeek).length + 1}`,
      weekNumber: nextWeek,
      ksecCategory: 'S – Skills',
      bloomLevel: 'ประยุกต์ใช้ (Apply)',
      description: '',
      measurableVerb: 'ประยุกต์ใช้',
      relatedLoCodes: data.los[0]?.code || 'LO1',
      isAiDraft: false,
    });
    setIsAddingSlo(true);
  };

  const saveNewSlo = () => {
    if (!data || !newSloDraft) return;
    onChange({
      ...data,
      slos: [
        ...data.slos,
        {
          ...newSloDraft,
          code: newSloDraft.code.trim() || `SLO${newSloDraft.weekNumber}.1`,
          weekNumber: Number(newSloDraft.weekNumber) || 1,
          ksecCategory: (newSloDraft.ksecCategory || '').trim(),
          bloomLevel: newSloDraft.bloomLevel.trim(),
          measurableVerb: newSloDraft.measurableVerb.trim(),
          description: newSloDraft.description.trim(),
          relatedLoCodes: newSloDraft.relatedLoCodes.trim(),
          isAiDraft: Boolean(newSloDraft.isAiDraft),
        },
      ],
    });
    setIsAddingSlo(false);
    setNewSloDraft(null);
  };

  const startEditSlo = (idx: number) => {
    if (!data) return;
    const item = data.slos[idx];
    if (!item) return;
    setIsAddingSlo(false);
    setNewSloDraft(null);
    setEditingSloIdx(idx);
    setDraftSlo({ ...item });
  };

  const saveEditSlo = () => {
    if (!data || editingSloIdx === null || !draftSlo) return;
    const next = [...data.slos];
    next[editingSloIdx] = {
      ...draftSlo,
      code: draftSlo.code.trim() || `SLO${draftSlo.weekNumber}.1`,
      weekNumber: Number(draftSlo.weekNumber) || 1,
      ksecCategory: (draftSlo.ksecCategory || '').trim(),
      bloomLevel: draftSlo.bloomLevel.trim(),
      measurableVerb: draftSlo.measurableVerb.trim(),
      description: draftSlo.description.trim(),
      relatedLoCodes: draftSlo.relatedLoCodes.trim(),
      isAiDraft: Boolean(draftSlo.isAiDraft),
    };
    onChange({ ...data, slos: next });
    setEditingSloIdx(null);
    setDraftSlo(null);
  };

  const removeSlo = (idx: number) => {
    if (!data) return;
    const target = data.slos[idx];
    if (!target) return;
    if (editingSloIdx === idx) {
      setEditingSloIdx(null);
      setDraftSlo(null);
    } else if (editingSloIdx !== null && editingSloIdx > idx) {
      setEditingSloIdx(editingSloIdx - 1);
    }
    setLastDeleted({ kind: 'slo', index: idx, item: target, label: target.code || 'SLO' });
    onChange({ ...data, slos: data.slos.filter((_, i) => i !== idx) });
  };

  // --- Gap Analysis Edit ---
  const openEditGap = () => {
    if (!data) return;
    setDraftGap({
      ethicsCoverageStatus: data.ksecGapAnalysis?.ethicsCoverageStatus || '',
      characterCoverageStatus: data.ksecGapAnalysis?.characterCoverageStatus || '',
      missingDataNotice: data.ksecGapAnalysis?.missingDataNotice || '',
      recommendationsText: (data.ksecGapAnalysis?.recommendations || []).join('\n'),
      summaryNote: data.summaryNote || '',
    });
    setEditingGap(true);
  };

  const saveEditGap = () => {
    if (!data || !draftGap) return;
    onChange({
      ...data,
      ksecGapAnalysis: {
        ethicsCoverageStatus: draftGap.ethicsCoverageStatus.trim(),
        characterCoverageStatus: draftGap.characterCoverageStatus.trim(),
        missingDataNotice: draftGap.missingDataNotice.trim(),
        recommendations: linesToArray(draftGap.recommendationsText),
      },
      summaryNote: draftGap.summaryNote.trim(),
    });
    setEditingGap(false);
    setDraftGap(null);
  };

  const updateGapFieldDirect = (
    field: 'ethicsCoverageStatus' | 'characterCoverageStatus' | 'missingDataNotice',
    value: string
  ) => {
    if (!data) return;
    const current = data.ksecGapAnalysis || {
      ethicsCoverageStatus: '',
      characterCoverageStatus: '',
      missingDataNotice: '',
      recommendations: [],
    };
    onChange({
      ...data,
      ksecGapAnalysis: { ...current, [field]: value },
    });
  };

  const updateGapRecommendationsDirect = (text: string) => {
    if (!data) return;
    const current = data.ksecGapAnalysis || {
      ethicsCoverageStatus: '',
      characterCoverageStatus: '',
      missingDataNotice: '',
      recommendations: [],
    };
    onChange({
      ...data,
      ksecGapAnalysis: {
        ...current,
        recommendations: linesToArray(text),
      },
    });
  };

  return (
    <div className="space-y-5">
      {/* Header Action Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-800">
            <Table2 className="w-4 h-4 text-teal-600" />
            <span>กรอบมาตรฐานผลลัพธ์การเรียนรู้ 4 ด้าน (KSEC พ.ศ. 2565) · CLO · LO · SLO · Mapping รายสัปดาห์</span>
          </div>
          <p className="text-sm text-slate-600">
            วิเคราะห์และเชื่อมโยง CLO, LO และ SLO เข้ากับกรอบ KSEC พร้อมสามารถเพิ่ม ลบ และแก้ไขข้อมูลได้โดยตรงทุกตาราง
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!data && !isGenerating && (
            <button
              type="button"
              onClick={handleCreateManualStage3}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>สร้างตารางด้วยตนเอง</span>
            </button>
          )}
          <button
            type="button"
            onClick={onGenerate}
            disabled={isGenerating}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 w-fit"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>กำลังวิเคราะห์กรอบ KSEC...</span>
              </>
            ) : data ? (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>วิเคราะห์และสร้างตาราง KSEC ใหม่ด้วย AI</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>สร้างตาราง KSEC · CLO / LO / SLO & Mapping</span>
              </>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-red-800">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {isGenerating && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="flex items-center gap-3 text-sm font-medium text-slate-800">
            <Loader2 className="w-5 h-5 animate-spin text-blue-700 shrink-0" />
            <span>
              {stageMessage ||
                'กำลังวิเคราะห์ CLO, LO, SLO ตามกรอบ KSEC (พ.ศ. 2565) และสร้างตาราง Mapping รายสัปดาห์...'}
            </span>
          </div>
          <div className="space-y-3 animate-pulse">
            <div className="h-4 bg-slate-100 rounded w-1/3" />
            <div className="h-24 bg-slate-100 rounded w-full" />
            <div className="h-24 bg-slate-100 rounded w-full" />
          </div>
        </div>
      )}

      {!isGenerating && !data && (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800">
            ยังไม่ได้สร้างตารางวิเคราะห์ KSEC และ CLO / LO / SLO Mapping
          </p>
          <p className="text-xs text-slate-500 max-w-xl mx-auto leading-relaxed">
            กดปุ่ม &ldquo;สร้างตาราง KSEC · CLO / LO / SLO & Mapping&rdquo; เพื่อให้ AI วิเคราะห์จาก มคอ.3 และ Course Schedule
            หรือกด &ldquo;สร้างตารางด้วยตนเอง&rdquo; เพื่อเริ่มเพิ่ม แก้ไข และจัดทำตารางเองได้ทันที
          </p>
        </div>
      )}

      {!isGenerating && data && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* 1. ข้อมูลสรุปรายวิชา */}
          <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
              <span className="font-semibold text-slate-900">1. ข้อมูลสรุปรายวิชาและภาพรวม KSEC</span>
              <div className="flex items-center gap-3">
                <span>
                  {ksecRows.length > 0 ? `${ksecRows.length} ด้าน KSEC · ` : ''}
                  {data.clos.length} CLO · {data.los.length} LO · {data.slos.length} SLO ·{' '}
                  {data.mappings.length} สัปดาห์ Mapping
                </span>
                {!isManualEditing && !editingSummary && (
                  <button
                    type="button"
                    onClick={openEditSummary}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>แก้ไขสรุปรายวิชา</span>
                  </button>
                )}
              </div>
            </div>

            {isManualEditing ? (
              <textarea
                rows={3}
                value={data.courseSummary}
                onChange={(e) => onChange({ ...data, courseSummary: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            ) : editingSummary ? (
              <div className="space-y-2.5 bg-white border border-blue-200 rounded-lg p-3.5">
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600">ข้อมูลสรุปรายวิชา</label>
                  <textarea
                    rows={3}
                    value={draftSummary}
                    onChange={(e) => setDraftSummary(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600">
                    หมายเหตุข้อมูลต้นฉบับ / ร่างโดย AI (ไม่บังคับ)
                  </label>
                  <input
                    type="text"
                    value={draftMissingNotice}
                    onChange={(e) => setDraftMissingNotice(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingSummary(false)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={saveEditSummary}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>บันทึก</span>
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {data.courseSummary || <span className="text-slate-400">ยังไม่ได้ระบุข้อมูลสรุปรายวิชา</span>}
              </p>
            )}

            {!editingSummary && data.ksecGapAnalysis?.missingDataNotice && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 flex items-start gap-2 text-xs text-amber-900 leading-relaxed">
                <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">หมายเหตุข้อมูลจากเอกสารต้นฉบับ / ร่างโดย AI: </span>
                  <span>{data.ksecGapAnalysis.missingDataNotice}</span>
                </div>
              </div>
            )}
          </div>

          {/* Undo Bar */}
          {lastDeleted && (
            <div className="mx-6 mt-4 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3 text-xs text-slate-700">
              <span>
                ลบรายการ <strong className="font-semibold text-slate-900">{lastDeleted.label}</strong> ออกแล้ว
              </span>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleUndoDelete}
                  className="inline-flex items-center gap-1 font-medium text-blue-800 hover:text-blue-900 cursor-pointer whitespace-nowrap"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>กู้คืนรายการนี้</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLastDeleted(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="ปิดการแจ้งเตือน"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Sub-Tabs aligned with Output Format */}
          <div className="px-6 pt-3 border-b border-slate-200 flex flex-wrap gap-1 bg-white">
            {[
              {
                id: 'relation' as const,
                label: `2. ตารางความสัมพันธ์ CLO – LO – SLO – KSEC (${relationRows.length})`,
              },
              { id: 'ksec' as const, label: `3. ตารางวิเคราะห์ KSEC (${ksecRows.length})` },
              {
                id: 'mapping' as const,
                label: `4. ตาราง Mapping รายสัปดาห์ (${data.mappings.length} สัปดาห์)`,
              },
              { id: 'clo' as const, label: `ตาราง CLO (${data.clos.length})` },
              { id: 'lo' as const, label: `ตาราง LO (${data.los.length})` },
              { id: 'slo' as const, label: `ตาราง SLO (${data.slos.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                  activeTab === tab.id
                    ? 'border-blue-800 text-blue-800'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* ================= TAB 0: CLO - LO - SLO - KSEC RELATIONSHIP MATRIX ================= */}
          {activeTab === 'relation' && (
            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    ตารางความสัมพันธ์ CLO – LO – SLO – KSEC
                  </h3>
                  <p className="text-xs text-slate-600">
                    แสดงความเชื่อมโยงเชิงโครงสร้างจากผลลัพธ์การเรียนรู้รายวิชา (CLO) สู่ผลลัพธ์ระดับหน่วย (LO) สู่ผลลัพธ์เฉพาะ (SLO) และมิติ KSEC ทั้ง 4 ด้าน (K ความรู้ · S ทักษะ · E จริยธรรม · C ลักษณะบุคคล)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleSyncRelationFromTables}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                    title="สร้างหรืออัปเดตตารางความสัมพันธ์จากข้อมูลตาราง CLO, LO, SLO และ Mapping ปัจจุบัน"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-blue-700" />
                    <span>ซิงค์จากตาราง CLO / LO / SLO</span>
                  </button>
                  <button
                    type="button"
                    onClick={openAddRelationRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มแถวความสัมพันธ์</span>
                  </button>
                </div>
              </div>

              {isAddingRel && newRelDraft && (
                <div className="border border-blue-300 bg-blue-50/35 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-900">
                      เพิ่มแถวใหม่ในตารางความสัมพันธ์ CLO – LO – SLO – KSEC
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingRel(false);
                        setNewRelDraft(null);
                      }}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-4 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">
                        CLO (ผลลัพธ์การเรียนรู้รายวิชา)
                      </label>
                      <textarea
                        rows={2}
                        value={newRelDraft.clo}
                        onChange={(e) => setNewRelDraft({ ...newRelDraft, clo: e.target.value })}
                        placeholder="เช่น CLO1: อธิบายหลักการและแนวคิด..."
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="md:col-span-4 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">
                        LO (ผลลัพธ์การเรียนรู้ระดับหน่วย)
                      </label>
                      <textarea
                        rows={2}
                        value={newRelDraft.lo}
                        onChange={(e) => setNewRelDraft({ ...newRelDraft, lo: e.target.value })}
                        placeholder="เช่น LO1.1: อธิบายองค์ประกอบและทฤษฎี..."
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="md:col-span-4 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">
                        SLO (ผลลัพธ์การเรียนรู้เฉพาะ)
                      </label>
                      <textarea
                        rows={2}
                        value={newRelDraft.slo}
                        onChange={(e) => setNewRelDraft({ ...newRelDraft, slo: e.target.value })}
                        placeholder="เช่น SLO1.1: อธิบายแนวคิดพื้นฐาน..."
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="md:col-span-5 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">
                        ความสอดคล้องกรอบ KSEC (เลือกได้หลายด้าน)
                      </label>
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        {(
                          [
                            { key: 'ksecK', label: 'K (ความรู้)' },
                            { key: 'ksecS', label: 'S (ทักษะ)' },
                            { key: 'ksecE', label: 'E (จริยธรรม)' },
                            { key: 'ksecC', label: 'C (ลักษณะบุคคล)' },
                          ] as const
                        ).map((dim) => (
                          <label
                            key={dim.key}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md px-2.5 py-1 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={newRelDraft[dim.key]}
                              onChange={(e) =>
                                setNewRelDraft({ ...newRelDraft, [dim.key]: e.target.checked })
                              }
                            />
                            <span>{dim.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <div className="md:col-span-2 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">
                        หมายเหตุ KSEC / Bloom
                      </label>
                      <input
                        value={newRelDraft.ksecNote || ''}
                        onChange={(e) => setNewRelDraft({ ...newRelDraft, ksecNote: e.target.value })}
                        placeholder="เช่น Apply"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="md:col-span-2 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">สัปดาห์ที่สอน</label>
                      <input
                        value={newRelDraft.relatedWeek || ''}
                        onChange={(e) => setNewRelDraft({ ...newRelDraft, relatedWeek: e.target.value })}
                        placeholder="สัปดาห์ที่ 1"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="md:col-span-3 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">การวัดและประเมินผล</label>
                      <input
                        value={newRelDraft.assessmentMethod || ''}
                        onChange={(e) =>
                          setNewRelDraft({ ...newRelDraft, assessmentMethod: e.target.value })
                        }
                        placeholder="เช่น กรณีศึกษา / แบบทดสอบ"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingRel(false);
                        setNewRelDraft(null);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      onClick={saveNewRelationRow}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>บันทึก</span>
                    </button>
                  </div>
                </div>
              )}

              {relationRows.length === 0 ? (
                <div className="border border-dashed border-slate-300 rounded-lg p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-800">
                    ยังไม่มีรายการในตารางความสัมพันธ์ CLO – LO – SLO – KSEC
                  </p>
                  <p className="text-xs text-slate-500">
                    กดปุ่ม &ldquo;ซิงค์จากตาราง CLO / LO / SLO&rdquo; หรือ &ldquo;เพิ่มแถวความสัมพันธ์&rdquo; ด้านบน
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                        <th className="py-3 px-3.5 w-52">CLO (ผลลัพธ์รายวิชา)</th>
                        <th className="py-3 px-3.5 w-52">LO (ผลลัพธ์ระดับหน่วย)</th>
                        <th className="py-3 px-3.5 min-w-56">SLO (ผลลัพธ์การเรียนรู้เฉพาะ)</th>
                        <th className="py-3 px-2 w-12 text-center" title="K – Knowledge (ด้านความรู้)">
                          K
                        </th>
                        <th className="py-3 px-2 w-12 text-center" title="S – Skills (ด้านทักษะ)">
                          S
                        </th>
                        <th className="py-3 px-2 w-12 text-center" title="E – Ethics (ด้านจริยธรรม)">
                          E
                        </th>
                        <th className="py-3 px-2 w-12 text-center" title="C – Character (ด้านลักษณะบุคคล)">
                          C
                        </th>
                        <th className="py-3 px-3.5 w-44">สรุปมิติ KSEC</th>
                        <th className="py-3 px-3.5 w-44">สัปดาห์ / การประเมินผล</th>
                        <th className="py-3 px-3 w-28 text-right whitespace-nowrap">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {relationRows.map((row, idx) => {
                        if (!isManualEditing && editingRelIdx === idx && draftRel) {
                          return (
                            <tr key={row.id || idx} className="bg-blue-50/35 align-top">
                              <td className="p-2.5">
                                <textarea
                                  rows={3}
                                  value={draftRel.clo}
                                  onChange={(e) => setDraftRel({ ...draftRel, clo: e.target.value })}
                                  className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                                />
                              </td>
                              <td className="p-2.5">
                                <textarea
                                  rows={3}
                                  value={draftRel.lo}
                                  onChange={(e) => setDraftRel({ ...draftRel, lo: e.target.value })}
                                  className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                                />
                              </td>
                              <td className="p-2.5">
                                <textarea
                                  rows={3}
                                  value={draftRel.slo}
                                  onChange={(e) => setDraftRel({ ...draftRel, slo: e.target.value })}
                                  className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                                />
                              </td>
                              <td className="p-2.5 text-center align-middle">
                                <input
                                  type="checkbox"
                                  checked={draftRel.ksecK}
                                  onChange={(e) => setDraftRel({ ...draftRel, ksecK: e.target.checked })}
                                  className="cursor-pointer"
                                />
                              </td>
                              <td className="p-2.5 text-center align-middle">
                                <input
                                  type="checkbox"
                                  checked={draftRel.ksecS}
                                  onChange={(e) => setDraftRel({ ...draftRel, ksecS: e.target.checked })}
                                  className="cursor-pointer"
                                />
                              </td>
                              <td className="p-2.5 text-center align-middle">
                                <input
                                  type="checkbox"
                                  checked={draftRel.ksecE}
                                  onChange={(e) => setDraftRel({ ...draftRel, ksecE: e.target.checked })}
                                  className="cursor-pointer"
                                />
                              </td>
                              <td className="p-2.5 text-center align-middle">
                                <input
                                  type="checkbox"
                                  checked={draftRel.ksecC}
                                  onChange={(e) => setDraftRel({ ...draftRel, ksecC: e.target.checked })}
                                  className="cursor-pointer"
                                />
                              </td>
                              <td className="p-2.5">
                                <input
                                  value={draftRel.ksecNote || ''}
                                  onChange={(e) => setDraftRel({ ...draftRel, ksecNote: e.target.value })}
                                  placeholder="หมายเหตุ KSEC / Bloom"
                                  className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                                />
                              </td>
                              <td className="p-2.5 space-y-1.5">
                                <input
                                  value={draftRel.relatedWeek || ''}
                                  onChange={(e) =>
                                    setDraftRel({ ...draftRel, relatedWeek: e.target.value })
                                  }
                                  placeholder="สัปดาห์ที่สอน"
                                  className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                                />
                                <input
                                  value={draftRel.assessmentMethod || ''}
                                  onChange={(e) =>
                                    setDraftRel({ ...draftRel, assessmentMethod: e.target.value })
                                  }
                                  placeholder="การประเมินผล"
                                  className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                                />
                              </td>
                              <td className="p-2.5 text-right">
                                <div className="flex flex-col gap-1 items-end">
                                  <button
                                    type="button"
                                    onClick={saveEditRelationRow}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 whitespace-nowrap cursor-pointer"
                                  >
                                    <Check className="w-3 h-3" />
                                    <span>บันทึก</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingRelIdx(null);
                                      setDraftRel(null);
                                    }}
                                    className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                                  >
                                    ยกเลิก
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr key={row.id || idx} className="align-top hover:bg-slate-50/50">
                            <td className="py-3 px-3.5 font-semibold text-blue-900 leading-relaxed whitespace-pre-line">
                              {isManualEditing ? (
                                <textarea
                                  rows={2}
                                  value={row.clo}
                                  onChange={(e) => updateRelationRowDirect(idx, { clo: e.target.value })}
                                  className="w-full border border-slate-300 rounded px-2 py-1 text-xs font-normal"
                                />
                              ) : (
                                row.clo || '-'
                              )}
                            </td>
                            <td className="py-3 px-3.5 text-slate-800 leading-relaxed whitespace-pre-line">
                              {isManualEditing ? (
                                <textarea
                                  rows={2}
                                  value={row.lo}
                                  onChange={(e) => updateRelationRowDirect(idx, { lo: e.target.value })}
                                  className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                                />
                              ) : (
                                row.lo || '-'
                              )}
                            </td>
                            <td className="py-3 px-3.5 text-slate-800 leading-relaxed whitespace-pre-line">
                              {isManualEditing ? (
                                <textarea
                                  rows={2}
                                  value={row.slo}
                                  onChange={(e) => updateRelationRowDirect(idx, { slo: e.target.value })}
                                  className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                                />
                              ) : (
                                row.slo || '-'
                              )}
                            </td>
                            <td className="py-3 px-2 text-center">
                              {isManualEditing ? (
                                <input
                                  type="checkbox"
                                  checked={row.ksecK}
                                  onChange={(e) =>
                                    updateRelationRowDirect(idx, { ksecK: e.target.checked })
                                  }
                                  className="cursor-pointer"
                                />
                              ) : row.ksecK ? (
                                <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-blue-100 text-blue-800 font-bold">
                                  ✓
                                </span>
                              ) : (
                                <span className="text-slate-300">-</span>
                              )}
                            </td>
                            <td className="py-3 px-2 text-center">
                              {isManualEditing ? (
                                <input
                                  type="checkbox"
                                  checked={row.ksecS}
                                  onChange={(e) =>
                                    updateRelationRowDirect(idx, { ksecS: e.target.checked })
                                  }
                                  className="cursor-pointer"
                                />
                              ) : row.ksecS ? (
                                <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-teal-100 text-teal-800 font-bold">
                                  ✓
                                </span>
                              ) : (
                                <span className="text-slate-300">-</span>
                              )}
                            </td>
                            <td className="py-3 px-2 text-center">
                              {isManualEditing ? (
                                <input
                                  type="checkbox"
                                  checked={row.ksecE}
                                  onChange={(e) =>
                                    updateRelationRowDirect(idx, { ksecE: e.target.checked })
                                  }
                                  className="cursor-pointer"
                                />
                              ) : row.ksecE ? (
                                <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-amber-100 text-amber-800 font-bold">
                                  ✓
                                </span>
                              ) : (
                                <span className="text-slate-300">-</span>
                              )}
                            </td>
                            <td className="py-3 px-2 text-center">
                              {isManualEditing ? (
                                <input
                                  type="checkbox"
                                  checked={row.ksecC}
                                  onChange={(e) =>
                                    updateRelationRowDirect(idx, { ksecC: e.target.checked })
                                  }
                                  className="cursor-pointer"
                                />
                              ) : row.ksecC ? (
                                <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-purple-100 text-purple-800 font-bold">
                                  ✓
                                </span>
                              ) : (
                                <span className="text-slate-300">-</span>
                              )}
                            </td>
                            <td className="py-3 px-3.5 text-teal-900 font-medium leading-relaxed">
                              {isManualEditing ? (
                                <input
                                  value={row.ksecNote || ''}
                                  onChange={(e) =>
                                    updateRelationRowDirect(idx, { ksecNote: e.target.value })
                                  }
                                  placeholder="หมายเหตุ KSEC"
                                  className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                                />
                              ) : (
                                formatKsecSummaryLabel(row)
                              )}
                            </td>
                            <td className="py-3 px-3.5 text-slate-700 leading-relaxed">
                              {isManualEditing ? (
                                <div className="space-y-1">
                                  <input
                                    value={row.relatedWeek || ''}
                                    onChange={(e) =>
                                      updateRelationRowDirect(idx, { relatedWeek: e.target.value })
                                    }
                                    placeholder="สัปดาห์"
                                    className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                                  />
                                  <input
                                    value={row.assessmentMethod || ''}
                                    onChange={(e) =>
                                      updateRelationRowDirect(idx, { assessmentMethod: e.target.value })
                                    }
                                    placeholder="การประเมิน"
                                    className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                                  />
                                </div>
                              ) : (
                                <div className="space-y-0.5">
                                  {row.relatedWeek && (
                                    <div className="font-medium text-slate-800">{row.relatedWeek}</div>
                                  )}
                                  {row.assessmentMethod && (
                                    <div className="text-[11px] text-slate-600">
                                      การประเมิน: {row.assessmentMethod}
                                    </div>
                                  )}
                                  {!row.relatedWeek && !row.assessmentMethod && (
                                    <span className="text-slate-400">-</span>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {!isManualEditing && (
                                  <button
                                    type="button"
                                    onClick={() => startEditRelationRow(idx)}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>แก้ไข</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => removeRelationRow(idx)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 cursor-pointer"
                                  aria-label="ลบแถวความสัมพันธ์ CLO-LO-SLO-KSEC"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>ลบ</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 1: KSEC ANALYSIS ================= */}
          {activeTab === 'ksec' && (
            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  ตารางความสัมพันธ์ตามกรอบมาตรฐานผลลัพธ์การเรียนรู้ 4 ด้าน (KSEC) · สามารถเพิ่ม ลบ หรือแก้ไขแต่ละด้านได้โดยตรง
                </p>
                <button
                  type="button"
                  onClick={openAddKsec}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มแถว KSEC</span>
                </button>
              </div>

              {isAddingKsec && newKsecDraft && (
                <div className="border border-blue-300 bg-blue-50/35 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-900">เพิ่มแถววิเคราะห์ KSEC ใหม่</h4>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingKsec(false);
                        setNewKsecDraft(null);
                      }}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-6 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">ด้านตามกรอบ KSEC</label>
                      <input
                        type="text"
                        value={newKsecDraft.ksecCategory}
                        onChange={(e) => setNewKsecDraft({ ...newKsecDraft, ksecCategory: e.target.value })}
                        placeholder="เช่น K – Knowledge (ด้านความรู้)"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div className="md:col-span-6 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">แผนการสอนรายสัปดาห์ที่เกี่ยวข้อง</label>
                      <input
                        type="text"
                        value={newKsecDraft.relatedWeeks}
                        onChange={(e) => setNewKsecDraft({ ...newKsecDraft, relatedWeeks: e.target.value })}
                        placeholder="เช่น สัปดาห์ที่ 1–5"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div className="md:col-span-4 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">CLO (1 ข้อต่อบรรทัด)</label>
                      <textarea
                        rows={3}
                        value={newKsecDraft.cloText}
                        onChange={(e) => setNewKsecDraft({ ...newKsecDraft, cloText: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div className="md:col-span-4 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">LO (1 ข้อต่อบรรทัด)</label>
                      <textarea
                        rows={3}
                        value={newKsecDraft.loText}
                        onChange={(e) => setNewKsecDraft({ ...newKsecDraft, loText: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div className="md:col-span-4 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">SLO (1 ข้อต่อบรรทัด)</label>
                      <textarea
                        rows={3}
                        value={newKsecDraft.sloText}
                        onChange={(e) => setNewKsecDraft({ ...newKsecDraft, sloText: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingKsec(false);
                        setNewKsecDraft(null);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      onClick={saveNewKsec}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>บันทึก</span>
                    </button>
                  </div>
                </div>
              )}

              {ksecRows.length === 0 ? (
                <div className="border border-dashed border-slate-300 rounded-lg p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-800">
                    ยังไม่มีแถวตารางวิเคราะห์ตามกรอบ KSEC
                  </p>
                  <p className="text-xs text-slate-500">
                    กดปุ่ม &ldquo;เพิ่มแถว KSEC&rdquo; ด้านบนเพื่อเพิ่มเอง หรือกด &ldquo;วิเคราะห์และสร้างตาราง KSEC ใหม่ด้วย AI&rdquo;
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                        <th className="py-3 px-3.5 w-48">ด้านตามกรอบ KSEC</th>
                        <th className="py-3 px-3.5">CLO</th>
                        <th className="py-3 px-3.5">LO</th>
                        <th className="py-3 px-3.5">SLO</th>
                        <th className="py-3 px-3.5 w-40">แผนการสอนรายสัปดาห์</th>
                        <th className="py-3 px-3 w-28 text-right whitespace-nowrap">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {ksecRows.map((row, idx) => {
                        if (!isManualEditing && editingKsecIdx === idx && draftKsec) {
                          return (
                            <tr key={row.id || idx} className="bg-blue-50/35 align-top">
                              <td className="p-2.5">
                                <input
                                  value={draftKsec.ksecCategory}
                                  onChange={(e) => setDraftKsec({ ...draftKsec, ksecCategory: e.target.value })}
                                  className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs font-semibold"
                                />
                              </td>
                              <td className="p-2.5">
                                <textarea
                                  rows={3}
                                  value={draftKsec.cloText}
                                  onChange={(e) => setDraftKsec({ ...draftKsec, cloText: e.target.value })}
                                  className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                                />
                              </td>
                              <td className="p-2.5">
                                <textarea
                                  rows={3}
                                  value={draftKsec.loText}
                                  onChange={(e) => setDraftKsec({ ...draftKsec, loText: e.target.value })}
                                  className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                                />
                              </td>
                              <td className="p-2.5">
                                <textarea
                                  rows={3}
                                  value={draftKsec.sloText}
                                  onChange={(e) => setDraftKsec({ ...draftKsec, sloText: e.target.value })}
                                  className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                                />
                              </td>
                              <td className="p-2.5">
                                <input
                                  value={draftKsec.relatedWeeks}
                                  onChange={(e) => setDraftKsec({ ...draftKsec, relatedWeeks: e.target.value })}
                                  className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                                />
                              </td>
                              <td className="p-2.5 text-right">
                                <div className="flex flex-col gap-1 items-end">
                                  <button
                                    type="button"
                                    onClick={saveEditKsec}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 whitespace-nowrap cursor-pointer"
                                  >
                                    <Check className="w-3 h-3" />
                                    <span>บันทึก</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingKsecIdx(null);
                                      setDraftKsec(null);
                                    }}
                                    className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                                  >
                                    ยกเลิก
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr key={row.id || idx} className="align-top hover:bg-slate-50/50">
                            <td className="py-3 px-3.5 font-semibold text-blue-900">
                              {isManualEditing ? (
                                <input
                                  value={row.ksecCategory}
                                  onChange={(e) => updateKsecRowDirect(idx, { ksecCategory: e.target.value })}
                                  className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                                />
                              ) : (
                                row.ksecCategory
                              )}
                            </td>
                            <td className="py-3 px-3.5 text-slate-800 leading-relaxed">
                              {isManualEditing ? (
                                <textarea
                                  rows={3}
                                  value={row.cloItems.join('\n')}
                                  onChange={(e) =>
                                    updateKsecRowDirect(idx, { cloItems: linesToArray(e.target.value) })
                                  }
                                  className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                                />
                              ) : row.cloItems.length > 0 ? (
                                <ul className="space-y-1">
                                  {row.cloItems.map((item, i) => (
                                    <li key={i}>• {item}</li>
                                  ))}
                                </ul>
                              ) : (
                                <span className="text-slate-400">ไม่ระบุในเอกสาร</span>
                              )}
                            </td>
                            <td className="py-3 px-3.5 text-slate-800 leading-relaxed">
                              {isManualEditing ? (
                                <textarea
                                  rows={3}
                                  value={row.loItems.join('\n')}
                                  onChange={(e) =>
                                    updateKsecRowDirect(idx, { loItems: linesToArray(e.target.value) })
                                  }
                                  className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                                />
                              ) : row.loItems.length > 0 ? (
                                <ul className="space-y-1">
                                  {row.loItems.map((item, i) => (
                                    <li key={i}>• {item}</li>
                                  ))}
                                </ul>
                              ) : (
                                <span className="text-slate-400">ไม่ระบุในเอกสาร</span>
                              )}
                            </td>
                            <td className="py-3 px-3.5 text-slate-800 leading-relaxed">
                              {isManualEditing ? (
                                <textarea
                                  rows={3}
                                  value={row.sloItems.join('\n')}
                                  onChange={(e) =>
                                    updateKsecRowDirect(idx, { sloItems: linesToArray(e.target.value) })
                                  }
                                  className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                                />
                              ) : row.sloItems.length > 0 ? (
                                <ul className="space-y-1">
                                  {row.sloItems.map((item, i) => (
                                    <li key={i}>• {item}</li>
                                  ))}
                                </ul>
                              ) : (
                                <span className="text-slate-400">ไม่ระบุในเอกสาร</span>
                              )}
                            </td>
                            <td className="py-3 px-3.5 text-slate-700 tabular-nums leading-relaxed">
                              {isManualEditing ? (
                                <input
                                  value={row.relatedWeeks}
                                  onChange={(e) => updateKsecRowDirect(idx, { relatedWeeks: e.target.value })}
                                  className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                                />
                              ) : (
                                row.relatedWeeks || '-'
                              )}
                            </td>
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {!isManualEditing && (
                                  <button
                                    type="button"
                                    onClick={() => startEditKsec(idx)}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>แก้ไข</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => removeKsecRow(idx)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 cursor-pointer"
                                  aria-label="ลบแถว KSEC"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>ลบ</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 2: WEEKLY MAPPING ================= */}
          {activeTab === 'mapping' && (
            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  ตาราง Mapping แผนการสอนรายสัปดาห์ (สัปดาห์ | หัวข้อ | KSEC | CLO | LO | SLO | การประเมินผล)
                </p>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {data.mappings.length > 0 && (
                    <button
                      type="button"
                      onClick={handleRenumberMappingWeeks}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                    >
                      <ListOrdered className="w-3.5 h-3.5" />
                      <span>เรียงเลขสัปดาห์ 1–{data.mappings.length}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openAddMap}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มสัปดาห์ในตาราง Mapping</span>
                  </button>
                </div>
              </div>

              {isAddingMap && newMapDraft && (
                <div className="border border-blue-300 bg-blue-50/35 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-900">เพิ่มสัปดาห์ใหม่ในตาราง Mapping</h4>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingMap(false);
                        setNewMapDraft(null);
                      }}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-3 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">สัปดาห์</label>
                      <input
                        value={newMapDraft.weekLabel}
                        onChange={(e) => setNewMapDraft({ ...newMapDraft, weekLabel: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="md:col-span-5 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">หัวข้อการสอน</label>
                      <input
                        value={newMapDraft.topic}
                        onChange={(e) => setNewMapDraft({ ...newMapDraft, topic: e.target.value })}
                        placeholder="ระบุหัวข้อประจำสัปดาห์"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="md:col-span-4 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">KSEC (1 ด้านต่อบรรทัด)</label>
                      <textarea
                        rows={2}
                        value={newMapDraft.ksecText}
                        onChange={(e) => setNewMapDraft({ ...newMapDraft, ksecText: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="md:col-span-3 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">CLO (1 ข้อต่อบรรทัด)</label>
                      <textarea
                        rows={3}
                        value={newMapDraft.cloText}
                        onChange={(e) => setNewMapDraft({ ...newMapDraft, cloText: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="md:col-span-3 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">LO (1 ข้อต่อบรรทัด)</label>
                      <textarea
                        rows={3}
                        value={newMapDraft.loText}
                        onChange={(e) => setNewMapDraft({ ...newMapDraft, loText: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="md:col-span-3 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">SLO (1 ข้อต่อบรรทัด)</label>
                      <textarea
                        rows={3}
                        value={newMapDraft.sloText}
                        onChange={(e) => setNewMapDraft({ ...newMapDraft, sloText: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="md:col-span-3 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">วิธีการวัดและประเมินผล (1 ข้อต่อบรรทัด)</label>
                      <textarea
                        rows={3}
                        value={newMapDraft.assessText}
                        onChange={(e) => setNewMapDraft({ ...newMapDraft, assessText: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingMap(false);
                        setNewMapDraft(null);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      onClick={saveNewMap}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>บันทึกสัปดาห์ใหม่</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                      <th className="py-3 px-3.5 w-44">สัปดาห์ / หัวข้อ</th>
                      <th className="py-3 px-3.5 w-32">KSEC</th>
                      <th className="py-3 px-3.5">CLO</th>
                      <th className="py-3 px-3.5">LO</th>
                      <th className="py-3 px-3.5">SLO</th>
                      <th className="py-3 px-3.5">วิธีการวัดและประเมินผล</th>
                      <th className="py-3 px-3 w-28 text-right whitespace-nowrap">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.mappings.map((row, idx) => {
                      if (!isManualEditing && editingMapIdx === idx && draftMap) {
                        return (
                          <tr key={row.id || idx} className="bg-blue-50/35 align-top">
                            <td className="p-2.5 space-y-1.5">
                              <input
                                value={draftMap.weekLabel}
                                onChange={(e) => setDraftMap({ ...draftMap, weekLabel: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs font-semibold"
                              />
                              <textarea
                                rows={2}
                                value={draftMap.topic}
                                onChange={(e) => setDraftMap({ ...draftMap, topic: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <textarea
                                rows={3}
                                value={draftMap.ksecText}
                                onChange={(e) => setDraftMap({ ...draftMap, ksecText: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <textarea
                                rows={3}
                                value={draftMap.cloText}
                                onChange={(e) => setDraftMap({ ...draftMap, cloText: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <textarea
                                rows={3}
                                value={draftMap.loText}
                                onChange={(e) => setDraftMap({ ...draftMap, loText: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <textarea
                                rows={3}
                                value={draftMap.sloText}
                                onChange={(e) => setDraftMap({ ...draftMap, sloText: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <textarea
                                rows={3}
                                value={draftMap.assessText}
                                onChange={(e) => setDraftMap({ ...draftMap, assessText: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5 text-right">
                              <div className="flex flex-col gap-1 items-end">
                                <button
                                  type="button"
                                  onClick={saveEditMap}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 whitespace-nowrap cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>บันทึก</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMapIdx(null);
                                    setDraftMap(null);
                                  }}
                                  className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                                >
                                  ยกเลิก
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr key={row.id || idx} className="align-top hover:bg-slate-50/50">
                          <td className="py-3 px-3.5">
                            {isManualEditing ? (
                              <div className="space-y-1.5">
                                <input
                                  value={row.weekLabel}
                                  onChange={(e) => updateMappingDirect(idx, { weekLabel: e.target.value })}
                                  className="w-full border border-slate-300 rounded px-2 py-1 text-xs font-semibold"
                                />
                                <textarea
                                  rows={2}
                                  value={row.topic}
                                  onChange={(e) => updateMappingDirect(idx, { topic: e.target.value })}
                                  className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                                />
                              </div>
                            ) : (
                              <div>
                                <div className="font-semibold text-blue-800 tabular-nums">{row.weekLabel}</div>
                                <div className="mt-0.5 text-slate-800 font-medium leading-snug">
                                  {row.topic || <span className="text-slate-400 font-normal">ยังไม่ได้ระบุหัวข้อ</span>}
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-teal-800 font-medium leading-relaxed">
                            {isManualEditing ? (
                              <textarea
                                rows={3}
                                value={(row.ksecDomains || []).join('\n')}
                                onChange={(e) =>
                                  updateMappingDirect(idx, { ksecDomains: linesToArray(e.target.value) })
                                }
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : row.ksecDomains && row.ksecDomains.length > 0 ? (
                              <ul className="space-y-1">
                                {row.ksecDomains.map((k, i) => (
                                  <li key={i}>{k}</li>
                                ))}
                              </ul>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-slate-700 leading-relaxed">
                            {isManualEditing ? (
                              <textarea
                                rows={3}
                                value={row.cloItems.join('\n')}
                                onChange={(e) =>
                                  updateMappingDirect(idx, { cloItems: linesToArray(e.target.value) })
                                }
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              <ul className="space-y-1">
                                {row.cloItems.map((item, i) => (
                                  <li key={i}>{item}</li>
                                ))}
                              </ul>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-slate-700 leading-relaxed">
                            {isManualEditing ? (
                              <textarea
                                rows={3}
                                value={row.loItems.join('\n')}
                                onChange={(e) =>
                                  updateMappingDirect(idx, { loItems: linesToArray(e.target.value) })
                                }
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              <ul className="space-y-1">
                                {row.loItems.map((item, i) => (
                                  <li key={i}>{item}</li>
                                ))}
                              </ul>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-slate-700 leading-relaxed">
                            {isManualEditing ? (
                              <textarea
                                rows={3}
                                value={row.sloItems.join('\n')}
                                onChange={(e) =>
                                  updateMappingDirect(idx, { sloItems: linesToArray(e.target.value) })
                                }
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              <ul className="space-y-1">
                                {row.sloItems.map((item, i) => (
                                  <li key={i}>{item}</li>
                                ))}
                              </ul>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-slate-700 leading-relaxed">
                            {isManualEditing ? (
                              <textarea
                                rows={3}
                                value={row.assessmentMethods.join('\n')}
                                onChange={(e) =>
                                  updateMappingDirect(idx, { assessmentMethods: linesToArray(e.target.value) })
                                }
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              <ul className="space-y-1">
                                {row.assessmentMethods.map((item, i) => (
                                  <li key={i}>• {item}</li>
                                ))}
                              </ul>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {!isManualEditing && (
                                <button
                                  type="button"
                                  onClick={() => startEditMap(idx)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>แก้ไข</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => removeMappingRow(idx)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 cursor-pointer"
                                aria-label="ลบแถว Mapping"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>ลบ</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= TAB 3: CLO TABLE ================= */}
          {activeTab === 'clo' && (
            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  รายการผลลัพธ์การเรียนรู้ระดับรายวิชา (CLO) พร้อมด้าน KSEC, PLO, น้ำหนักคะแนน และสัปดาห์ประเมิน
                </p>
                <button
                  type="button"
                  onClick={openAddClo}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มรายการ CLO</span>
                </button>
              </div>

              {isAddingClo && newCloDraft && (
                <div className="border border-blue-300 bg-blue-50/35 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-900">เพิ่มรายการ CLO ใหม่</h4>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingClo(false);
                        setNewCloDraft(null);
                      }}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">รหัส CLO</label>
                      <input
                        value={newCloDraft.code}
                        onChange={(e) => setNewCloDraft({ ...newCloDraft, code: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-3 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">ด้าน KSEC</label>
                      <input
                        value={newCloDraft.ksecDomain || ''}
                        onChange={(e) => setNewCloDraft({ ...newCloDraft, ksecDomain: e.target.value })}
                        placeholder="K, S"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">PLO ที่เชื่อมโยง</label>
                      <input
                        value={newCloDraft.ploMapping}
                        onChange={(e) => setNewCloDraft({ ...newCloDraft, ploMapping: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">น้ำหนักคะแนน</label>
                      <input
                        value={newCloDraft.weightPercentage}
                        onChange={(e) => setNewCloDraft({ ...newCloDraft, weightPercentage: e.target.value })}
                        placeholder="20%"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-3 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">สัปดาห์ที่ประเมิน</label>
                      <input
                        value={newCloDraft.assessmentWeeks}
                        onChange={(e) => setNewCloDraft({ ...newCloDraft, assessmentWeeks: e.target.value })}
                        placeholder="สัปดาห์ที่ 8, 15"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-12 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">คำอธิบาย CLO</label>
                      <textarea
                        rows={2}
                        value={newCloDraft.description}
                        onChange={(e) => setNewCloDraft({ ...newCloDraft, description: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingClo(false);
                        setNewCloDraft(null);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      onClick={saveNewClo}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>บันทึก</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                      <th className="py-3 px-3.5 w-24">รหัส CLO</th>
                      <th className="py-3 px-3.5 w-36">ด้าน KSEC</th>
                      <th className="py-3 px-3.5">คำอธิบายผลลัพธ์การเรียนรู้ระดับรายวิชา (CLO)</th>
                      <th className="py-3 px-3.5 w-28">PLO</th>
                      <th className="py-3 px-3.5 w-24">น้ำหนัก</th>
                      <th className="py-3 px-3.5 w-32">สัปดาห์ประเมิน</th>
                      <th className="py-3 px-3 w-28 text-right whitespace-nowrap">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.clos.map((clo, idx) => {
                      if (!isManualEditing && editingCloIdx === idx && draftClo) {
                        return (
                          <tr key={clo.id || idx} className="bg-blue-50/35 align-top">
                            <td className="p-2.5">
                              <input
                                value={draftClo.code}
                                onChange={(e) => setDraftClo({ ...draftClo, code: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                value={draftClo.ksecDomain || ''}
                                onChange={(e) => setDraftClo({ ...draftClo, ksecDomain: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <textarea
                                rows={2}
                                value={draftClo.description}
                                onChange={(e) => setDraftClo({ ...draftClo, description: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                value={draftClo.ploMapping}
                                onChange={(e) => setDraftClo({ ...draftClo, ploMapping: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                value={draftClo.weightPercentage}
                                onChange={(e) => setDraftClo({ ...draftClo, weightPercentage: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                value={draftClo.assessmentWeeks}
                                onChange={(e) => setDraftClo({ ...draftClo, assessmentWeeks: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5 text-right">
                              <div className="flex flex-col gap-1 items-end">
                                <button
                                  type="button"
                                  onClick={saveEditClo}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 whitespace-nowrap cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>บันทึก</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCloIdx(null);
                                    setDraftClo(null);
                                  }}
                                  className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                                >
                                  ยกเลิก
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr key={clo.id || idx} className="align-top hover:bg-slate-50/50">
                          <td className="py-3 px-3.5 font-semibold text-blue-800 tabular-nums">
                            {isManualEditing ? (
                              <input
                                value={clo.code}
                                onChange={(e) => updateCloDirect(idx, { code: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              clo.code
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-teal-800 text-xs font-medium">
                            {isManualEditing ? (
                              <input
                                value={clo.ksecDomain || ''}
                                onChange={(e) => updateCloDirect(idx, { ksecDomain: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              clo.ksecDomain || '-'
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-slate-800 leading-relaxed">
                            {isManualEditing ? (
                              <textarea
                                rows={2}
                                value={clo.description}
                                onChange={(e) => updateCloDirect(idx, { description: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              clo.description || <span className="text-slate-400">ยังไม่ได้ระบุ</span>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-slate-700 text-xs">
                            {isManualEditing ? (
                              <input
                                value={clo.ploMapping}
                                onChange={(e) => updateCloDirect(idx, { ploMapping: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              clo.ploMapping || '-'
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-slate-700 text-xs tabular-nums">
                            {isManualEditing ? (
                              <input
                                value={clo.weightPercentage}
                                onChange={(e) => updateCloDirect(idx, { weightPercentage: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              clo.weightPercentage || '-'
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-slate-700 text-xs tabular-nums">
                            {isManualEditing ? (
                              <input
                                value={clo.assessmentWeeks}
                                onChange={(e) => updateCloDirect(idx, { assessmentWeeks: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              clo.assessmentWeeks || '-'
                            )}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {!isManualEditing && (
                                <button
                                  type="button"
                                  onClick={() => startEditClo(idx)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>แก้ไข</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => removeClo(idx)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 cursor-pointer"
                                aria-label="ลบแถว CLO"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>ลบ</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= TAB 4: LO TABLE ================= */}
          {activeTab === 'lo' && (
            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  รายการผลลัพธ์การเรียนรู้ (LO) จัดหมวดหมู่ตามกรอบ KSEC และเชื่อมโยงกับ CLO
                </p>
                <button
                  type="button"
                  onClick={openAddLo}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มรายการ LO</span>
                </button>
              </div>

              {isAddingLo && newLoDraft && (
                <div className="border border-blue-300 bg-blue-50/35 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-900">เพิ่มรายการ LO ใหม่</h4>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingLo(false);
                        setNewLoDraft(null);
                      }}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">รหัส LO</label>
                      <input
                        value={newLoDraft.code}
                        onChange={(e) => setNewLoDraft({ ...newLoDraft, code: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-5 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">ด้านตามกรอบ KSEC</label>
                      <input
                        value={newLoDraft.domain}
                        onChange={(e) => setNewLoDraft({ ...newLoDraft, domain: e.target.value })}
                        placeholder="K – Knowledge (ด้านความรู้)"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-5 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">CLO ที่เชื่อมโยง</label>
                      <input
                        value={newLoDraft.relatedCloCodes}
                        onChange={(e) => setNewLoDraft({ ...newLoDraft, relatedCloCodes: e.target.value })}
                        placeholder="CLO1, CLO2"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-12 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">คำอธิบาย LO</label>
                      <textarea
                        rows={2}
                        value={newLoDraft.description}
                        onChange={(e) => setNewLoDraft({ ...newLoDraft, description: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingLo(false);
                        setNewLoDraft(null);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      onClick={saveNewLo}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>บันทึก</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                      <th className="py-3 px-3.5 w-24">รหัส LO</th>
                      <th className="py-3 px-3.5 w-48">ด้านตามกรอบ KSEC</th>
                      <th className="py-3 px-3.5">คำอธิบายผลลัพธ์การเรียนรู้ (LO)</th>
                      <th className="py-3 px-3.5 w-32">CLO ที่เชื่อมโยง</th>
                      <th className="py-3 px-3 w-28 text-right whitespace-nowrap">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.los.map((lo, idx) => {
                      if (!isManualEditing && editingLoIdx === idx && draftLo) {
                        return (
                          <tr key={lo.id || idx} className="bg-blue-50/35 align-top">
                            <td className="p-2.5">
                              <input
                                value={draftLo.code}
                                onChange={(e) => setDraftLo({ ...draftLo, code: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                value={draftLo.domain}
                                onChange={(e) => setDraftLo({ ...draftLo, domain: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <textarea
                                rows={2}
                                value={draftLo.description}
                                onChange={(e) => setDraftLo({ ...draftLo, description: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                value={draftLo.relatedCloCodes}
                                onChange={(e) => setDraftLo({ ...draftLo, relatedCloCodes: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5 text-right">
                              <div className="flex flex-col gap-1 items-end">
                                <button
                                  type="button"
                                  onClick={saveEditLo}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 whitespace-nowrap cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>บันทึก</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingLoIdx(null);
                                    setDraftLo(null);
                                  }}
                                  className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                                >
                                  ยกเลิก
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr key={lo.id || idx} className="align-top hover:bg-slate-50/50">
                          <td className="py-3 px-3.5 font-semibold text-blue-800 tabular-nums">
                            {isManualEditing ? (
                              <input
                                value={lo.code}
                                onChange={(e) => updateLoDirect(idx, { code: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              lo.code
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-teal-800 text-xs font-medium">
                            {isManualEditing ? (
                              <input
                                value={lo.domain}
                                onChange={(e) => updateLoDirect(idx, { domain: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              lo.domain || lo.ksecCategory || '-'
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-slate-800 leading-relaxed">
                            {isManualEditing ? (
                              <textarea
                                rows={2}
                                value={lo.description}
                                onChange={(e) => updateLoDirect(idx, { description: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              lo.description || <span className="text-slate-400">ยังไม่ได้ระบุ</span>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-slate-700 text-xs font-medium">
                            {isManualEditing ? (
                              <input
                                value={lo.relatedCloCodes}
                                onChange={(e) => updateLoDirect(idx, { relatedCloCodes: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              lo.relatedCloCodes || '-'
                            )}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {!isManualEditing && (
                                <button
                                  type="button"
                                  onClick={() => startEditLo(idx)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>แก้ไข</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => removeLo(idx)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 cursor-pointer"
                                aria-label="ลบแถว LO"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>ลบ</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= TAB 5: SLO TABLE ================= */}
          {activeTab === 'slo' && (
            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  รายการผลลัพธ์การเรียนรู้เฉพาะรายสัปดาห์ (SLO) พร้อมกรอบ KSEC และระดับ Bloom&apos;s Taxonomy
                </p>
                <button
                  type="button"
                  onClick={openAddSlo}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มรายการ SLO</span>
                </button>
              </div>

              {isAddingSlo && newSloDraft && (
                <div className="border border-blue-300 bg-blue-50/35 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-900">เพิ่มรายการ SLO ใหม่</h4>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingSlo(false);
                        setNewSloDraft(null);
                      }}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">สัปดาห์ที่</label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={newSloDraft.weekNumber}
                        onChange={(e) => setNewSloDraft({ ...newSloDraft, weekNumber: Number(e.target.value) || 1 })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">รหัส SLO</label>
                      <input
                        value={newSloDraft.code}
                        onChange={(e) => setNewSloDraft({ ...newSloDraft, code: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">ด้าน KSEC</label>
                      <input
                        value={newSloDraft.ksecCategory || ''}
                        onChange={(e) => setNewSloDraft({ ...newSloDraft, ksecCategory: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-3 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">ระดับ Bloom&apos;s Taxonomy</label>
                      <input
                        value={newSloDraft.bloomLevel}
                        onChange={(e) => setNewSloDraft({ ...newSloDraft, bloomLevel: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-3 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">คำกริยาที่วัดได้ / LO เชื่อมโยง</label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          value={newSloDraft.measurableVerb}
                          onChange={(e) => setNewSloDraft({ ...newSloDraft, measurableVerb: e.target.value })}
                          placeholder="คำกริยา"
                          className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                        />
                        <input
                          value={newSloDraft.relatedLoCodes}
                          onChange={(e) => setNewSloDraft({ ...newSloDraft, relatedLoCodes: e.target.value })}
                          placeholder="LO1"
                          className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-12 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">คำอธิบาย SLO</label>
                      <textarea
                        rows={2}
                        value={newSloDraft.description}
                        onChange={(e) => setNewSloDraft({ ...newSloDraft, description: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingSlo(false);
                        setNewSloDraft(null);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      onClick={saveNewSlo}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>บันทึก</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                      <th className="py-3 px-3.5 w-24">สัปดาห์</th>
                      <th className="py-3 px-3.5 w-24">รหัส SLO</th>
                      <th className="py-3 px-3.5 w-32">ด้าน KSEC</th>
                      <th className="py-3 px-3.5 w-36">ระดับ Bloom</th>
                      <th className="py-3 px-3.5">คำอธิบายผลลัพธ์การเรียนรู้เฉพาะ (SLO)</th>
                      <th className="py-3 px-3.5 w-28">LO เชื่อมโยง</th>
                      <th className="py-3 px-3 w-28 text-right whitespace-nowrap">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.slos.map((slo, idx) => {
                      if (!isManualEditing && editingSloIdx === idx && draftSlo) {
                        return (
                          <tr key={slo.id || idx} className="bg-blue-50/35 align-top">
                            <td className="p-2.5">
                              <input
                                type="number"
                                min={1}
                                max={20}
                                value={draftSlo.weekNumber}
                                onChange={(e) =>
                                  setDraftSlo({ ...draftSlo, weekNumber: Number(e.target.value) || 1 })
                                }
                                className="w-16 border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                value={draftSlo.code}
                                onChange={(e) => setDraftSlo({ ...draftSlo, code: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                value={draftSlo.ksecCategory || ''}
                                onChange={(e) => setDraftSlo({ ...draftSlo, ksecCategory: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5 space-y-1">
                              <input
                                value={draftSlo.bloomLevel}
                                onChange={(e) => setDraftSlo({ ...draftSlo, bloomLevel: e.target.value })}
                                placeholder="ระดับ Bloom"
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                              <input
                                value={draftSlo.measurableVerb}
                                onChange={(e) => setDraftSlo({ ...draftSlo, measurableVerb: e.target.value })}
                                placeholder="คำกริยา"
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5 space-y-1.5">
                              <textarea
                                rows={2}
                                value={draftSlo.description}
                                onChange={(e) => setDraftSlo({ ...draftSlo, description: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(draftSlo.isAiDraft)}
                                  onChange={(e) => setDraftSlo({ ...draftSlo, isAiDraft: e.target.checked })}
                                />
                                <span>ติดป้ายร่างโดย AI</span>
                              </label>
                            </td>
                            <td className="p-2.5">
                              <input
                                value={draftSlo.relatedLoCodes}
                                onChange={(e) => setDraftSlo({ ...draftSlo, relatedLoCodes: e.target.value })}
                                className="w-full border border-slate-300 bg-white rounded px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-2.5 text-right">
                              <div className="flex flex-col gap-1 items-end">
                                <button
                                  type="button"
                                  onClick={saveEditSlo}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 whitespace-nowrap cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>บันทึก</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingSloIdx(null);
                                    setDraftSlo(null);
                                  }}
                                  className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                                >
                                  ยกเลิก
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr key={slo.id || idx} className="align-top hover:bg-slate-50/50">
                          <td className="py-3 px-3.5 text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap">
                            {isManualEditing ? (
                              <input
                                type="number"
                                min={1}
                                max={20}
                                value={slo.weekNumber}
                                onChange={(e) =>
                                  updateSloDirect(idx, { weekNumber: Number(e.target.value) || 1 })
                                }
                                className="w-16 border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              `สัปดาห์ที่ ${slo.weekNumber}`
                            )}
                          </td>
                          <td className="py-3 px-3.5 font-semibold text-blue-800 text-xs tabular-nums whitespace-nowrap">
                            {isManualEditing ? (
                              <input
                                value={slo.code}
                                onChange={(e) => updateSloDirect(idx, { code: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              slo.code
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-xs font-medium text-teal-800">
                            {isManualEditing ? (
                              <input
                                value={slo.ksecCategory || ''}
                                onChange={(e) => updateSloDirect(idx, { ksecCategory: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              slo.ksecCategory || '-'
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-xs">
                            {isManualEditing ? (
                              <div className="space-y-1">
                                <input
                                  value={slo.bloomLevel}
                                  onChange={(e) => updateSloDirect(idx, { bloomLevel: e.target.value })}
                                  className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                                />
                                <input
                                  value={slo.measurableVerb}
                                  onChange={(e) => updateSloDirect(idx, { measurableVerb: e.target.value })}
                                  className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                                />
                              </div>
                            ) : (
                              <div>
                                <div className="font-medium text-teal-800">{slo.bloomLevel}</div>
                                {slo.measurableVerb && (
                                  <div className="text-[11px] text-slate-500">กริยา: {slo.measurableVerb}</div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-slate-800 leading-relaxed">
                            {isManualEditing ? (
                              <textarea
                                rows={2}
                                value={slo.description}
                                onChange={(e) => updateSloDirect(idx, { description: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              <div className="space-y-1">
                                {slo.isAiDraft && (
                                  <div className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-0.5 w-fit">
                                    ร่างโดย AI จากหัวข้อรายสัปดาห์
                                  </div>
                                )}
                                <div>{slo.description || <span className="text-slate-400">ยังไม่ได้ระบุ</span>}</div>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-slate-700 text-xs font-medium">
                            {isManualEditing ? (
                              <input
                                value={slo.relatedLoCodes}
                                onChange={(e) => updateSloDirect(idx, { relatedLoCodes: e.target.value })}
                                className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                              />
                            ) : (
                              slo.relatedLoCodes || '-'
                            )}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {!isManualEditing && (
                                <button
                                  type="button"
                                  onClick={() => startEditSlo(idx)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>แก้ไข</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => removeSlo(idx)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 cursor-pointer"
                                aria-label="ลบแถว SLO"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>ลบ</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. ข้อสังเกตและข้อเสนอแนะในการปรับปรุงหลักสูตร (KSEC Gap Analysis) */}
          <div className="px-6 py-5 bg-slate-50/70 border-t border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <ShieldCheck className="w-4 h-4 text-blue-800 shrink-0" />
                <span>4. ข้อสังเกตและข้อเสนอแนะในการปรับปรุงหลักสูตร (KSEC Gap Analysis)</span>
              </div>
              {!isManualEditing && !editingGap && (
                <button
                  type="button"
                  onClick={openEditGap}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  <span>แก้ไข Gap Analysis และข้อเสนอแนะ</span>
                </button>
              )}
            </div>

            {!isManualEditing && editingGap && draftGap ? (
              <div className="bg-white border border-blue-200 rounded-xl p-4 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">
                      ความครอบคลุมด้าน E – Ethics (ด้านจริยธรรม)
                    </label>
                    <textarea
                      rows={2}
                      value={draftGap.ethicsCoverageStatus}
                      onChange={(e) => setDraftGap({ ...draftGap, ethicsCoverageStatus: e.target.value })}
                      className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600">
                      ความครอบคลุมด้าน C – Character (ด้านลักษณะบุคคล)
                    </label>
                    <textarea
                      rows={2}
                      value={draftGap.characterCoverageStatus}
                      onChange={(e) => setDraftGap({ ...draftGap, characterCoverageStatus: e.target.value })}
                      className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600">
                    ข้อเสนอแนะในการปรับปรุงหลักสูตร (1 ข้อต่อ 1 บรรทัด)
                  </label>
                  <textarea
                    rows={3}
                    value={draftGap.recommendationsText}
                    onChange={(e) => setDraftGap({ ...draftGap, recommendationsText: e.target.value })}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600">สรุปข้อสังเกตเชิงวิชาการ</label>
                  <textarea
                    rows={2}
                    value={draftGap.summaryNote}
                    onChange={(e) => setDraftGap({ ...draftGap, summaryNote: e.target.value })}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingGap(false);
                      setDraftGap(null);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={saveEditGap}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 rounded-md hover:bg-blue-900 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>บันทึก</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {(data.ksecGapAnalysis || isManualEditing) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                        <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                        <span>ความครอบคลุมด้าน E – Ethics (ด้านจริยธรรม)</span>
                      </div>
                      {isManualEditing ? (
                        <textarea
                          rows={2}
                          value={data.ksecGapAnalysis?.ethicsCoverageStatus || ''}
                          onChange={(e) => updateGapFieldDirect('ethicsCoverageStatus', e.target.value)}
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                        />
                      ) : (
                        <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                          {data.ksecGapAnalysis?.ethicsCoverageStatus || '-'}
                        </p>
                      )}
                    </div>

                    <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                        <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                        <span>ความครอบคลุมด้าน C – Character (ด้านลักษณะบุคคล)</span>
                      </div>
                      {isManualEditing ? (
                        <textarea
                          rows={2}
                          value={data.ksecGapAnalysis?.characterCoverageStatus || ''}
                          onChange={(e) => updateGapFieldDirect('characterCoverageStatus', e.target.value)}
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                        />
                      ) : (
                        <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                          {data.ksecGapAnalysis?.characterCoverageStatus || '-'}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {((data.ksecGapAnalysis?.recommendations && data.ksecGapAnalysis.recommendations.length > 0) ||
                  isManualEditing) && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-700">
                      ข้อเสนอแนะในการปรับปรุงและเติมเต็มกรอบ KSEC
                    </div>
                    {isManualEditing ? (
                      <textarea
                        rows={3}
                        value={(data.ksecGapAnalysis?.recommendations || []).join('\n')}
                        onChange={(e) => updateGapRecommendationsDirect(e.target.value)}
                        placeholder="ระบุข้อเสนอแนะ 1 ข้อต่อ 1 บรรทัด"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    ) : (
                      <ul className="space-y-1 text-xs text-slate-700 list-disc list-inside leading-relaxed">
                        {(data.ksecGapAnalysis?.recommendations || []).map((rec, i) => (
                          <li key={i}>{rec}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {(data.summaryNote || isManualEditing) && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200/80">
                    <div className="text-xs font-semibold text-slate-700">สรุปข้อสังเกตเชิงวิชาการ</div>
                    {isManualEditing ? (
                      <textarea
                        rows={2}
                        value={data.summaryNote}
                        onChange={(e) => onChange({ ...data, summaryNote: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    ) : (
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                        {data.summaryNote}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
