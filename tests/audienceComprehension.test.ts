import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAudienceDraftsToStage6Slides,
  computeSlideLineDiff,
  convertStage6SlidesToDrafts,
  evaluateComprehensionGate,
  getMissingInputFields,
  parseSlidesFromDelimitedText,
  serializeSlidesToDelimitedText,
} from '../src/utils/audienceComprehensionCore.ts';
import type { AudienceEvaluateResponse } from '../src/types/audienceComprehension.ts';
import type { Stage6SlidesData } from '../src/types/studio.ts';

function makePassingEval(): AudienceEvaluateResponse {
  return {
    simulation: [
      {
        slide_no: 1,
        slide_title: 'บทนำสู่การตลาดดิจิทัล',
        learners: [
          {
            id: 'A',
            understood_as: 'ฉันเข้าใจว่าสไลด์นี้บอกว่าการตลาดดิจิทัลคืออะไร',
            confusing_points: [],
            questions: [],
            misconceptions: [],
            score: 5,
          },
          {
            id: 'B',
            understood_as: 'ฉันเข้าใจว่าสไลด์นี้บอกว่าการตลาดดิจิทัลใช้ช่องทางออนไลน์',
            confusing_points: [],
            questions: [],
            misconceptions: [],
            score: 4.5,
          },
          {
            id: 'C',
            understood_as: 'ฉันเข้าใจว่าสไลด์นี้บอกว่าการขายผ่านมือถือและโซเชียล',
            confusing_points: [],
            questions: [],
            misconceptions: [],
            score: 4,
          },
        ],
      },
      {
        slide_no: 2,
        slide_title: 'กรณีศึกษาร้านกาแฟชุมชน',
        learners: [
          {
            id: 'A',
            understood_as: 'ฉันเข้าใจว่าสไลด์นี้บอกว่าวิธีวิเคราะห์กลุ่มลูกค้า',
            confusing_points: [],
            questions: [],
            misconceptions: [],
            score: 4.5,
          },
          {
            id: 'B',
            understood_as: 'ฉันเข้าใจว่าสไลด์นี้บอกว่าตัวอย่างร้านกาแฟเลือกสื่อออนไลน์',
            confusing_points: [],
            questions: [],
            misconceptions: [],
            score: 4,
          },
          {
            id: 'C',
            understood_as: 'ฉันเข้าใจว่าสไลด์นี้บอกว่าการตั้งกลุ่มเป้าหมายอย่างง่าย',
            confusing_points: [],
            questions: [],
            misconceptions: [],
            score: 3.5,
          },
        ],
      },
    ],
    alignment: [
      {
        slide_no: 1,
        key_idea: 'นิยามการตลาดดิจิทัล',
        lo: ['LO1'],
        clo: ['CLO1'],
        slo: ['SLO1'],
        bloom_slide: 'Understand',
        bloom_required: 'Understand',
        status: 'aligned',
        note: 'สอดคล้องชัดเจน',
      },
      {
        slide_no: 2,
        key_idea: 'วิเคราะห์กลุ่มลูกค้าจากกรณีศึกษา',
        lo: ['LO2'],
        clo: ['CLO1'],
        slo: ['SLO2'],
        bloom_slide: 'Analyze',
        bloom_required: 'Analyze',
        status: 'aligned',
        note: 'มีคำถามวิเคราะห์',
      },
    ],
    gaps: [],
    issues_summary: [],
  };
}

describe('Audience Comprehension Gate Engine (Step 4)', () => {
  it('passes when all 6 criteria meet thresholds', () => {
    const gate = evaluateComprehensionGate(makePassingEval());
    assert.equal(gate.passed, true);
    assert.equal(gate.avgScoreB, 4.25);
    assert.equal(gate.avgScoreC, 3.75);
    assert.equal(gate.gapsCount, 0);
    assert.equal(gate.bloomMismatchCount, 0);
    assert.equal(gate.misconceptionCount, 0);
    assert.equal(gate.criteria.every((c) => c.passed), true);
  });

  it('fails if learner B average < 4.0', () => {
    const ev = makePassingEval();
    ev.simulation[0].learners[1].score = 3.5;
    ev.simulation[1].learners[1].score = 3.5;
    const gate = evaluateComprehensionGate(ev);
    assert.equal(gate.passed, false);
    assert.equal(gate.criteria.find((c) => c.id === 'avg_b')?.passed, false);
  });

  it('fails if learner C average < 3.5', () => {
    const ev = makePassingEval();
    ev.simulation[0].learners[2].score = 3.0;
    ev.simulation[1].learners[2].score = 3.2;
    const gate = evaluateComprehensionGate(ev);
    assert.equal(gate.passed, false);
    assert.equal(gate.criteria.find((c) => c.id === 'avg_c')?.passed, false);
  });

  it('fails if ANY slide has score < 3 from ANY learner even if averages pass', () => {
    const ev = makePassingEval();
    ev.simulation[0].learners[2].score = 5;
    ev.simulation[1].learners[2].score = 2.5; // avg C = 3.75 >= 3.5, but < 3 on slide 2!
    const gate = evaluateComprehensionGate(ev);
    assert.equal(gate.passed, false);
    assert.equal(gate.criteria.find((c) => c.id === 'avg_c')?.passed, true);
    assert.equal(gate.criteria.find((c) => c.id === 'min_score')?.passed, false);
    assert.equal(gate.lowScoreSlides.length, 1);
  });

  it('fails if gaps, bloom_mismatch, or misconceptions exist', () => {
    const ev = makePassingEval();
    ev.gaps.push({ outcome_type: 'SLO', outcome: 'SLO3', reason: 'ยังไม่มีสไลด์รองรับ' });
    ev.alignment[1].status = 'bloom_mismatch';
    ev.simulation[1].learners[2].misconceptions.push('เข้าใจผิดว่าต้องยิงแอดอย่างเดียว');
    const gate = evaluateComprehensionGate(ev);
    assert.equal(gate.passed, false);
    assert.equal(gate.criteria.find((c) => c.id === 'no_gaps')?.passed, false);
    assert.equal(gate.criteria.find((c) => c.id === 'no_bloom_mismatch')?.passed, false);
    assert.equal(gate.criteria.find((c) => c.id === 'no_misconceptions')?.passed, false);
  });
});

describe('Slide Delimited Parser, Diff, and Stage 6 Round-Trip', () => {
  it('parses --- separated slides including speaker notes', () => {
    const text = `สไลด์ที่ 1: ความหมายของข้อมูล\n- ข้อมูลคือข้อเท็จจริง\n- แบ่งได้ 2 ประเภท\nบันทึกผู้สอน: ยกตัวอย่างใบเสร็จร้านกาแฟ\n\n---\n\nสไลด์ที่ 2: การวิเคราะห์\n- ตั้งคำถามก่อนเก็บข้อมูล`;
    const parsed = parseSlidesFromDelimitedText(text);
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].title, 'ความหมายของข้อมูล');
    assert.equal(parsed[0].on_slide_text.length, 2);
    assert.equal(parsed[0].speaker_notes, 'ยกตัวอย่างใบเสร็จร้านกาแฟ');
    assert.equal(parsed[1].slide_no, 2);
    const reserialized = serializeSlidesToDelimitedText(parsed);
    assert.ok(reserialized.includes('---'));
  });

  it('detects missing required form inputs cleanly', () => {
    const missing = getMissingInputFields({
      audience: {
        gradeOrYear: '',
        major: 'IT',
        priorKnowledge: 'พื้นฐาน',
        languageSkill: 'ไทยดี',
        additionalNotes: '',
      },
      cloText: 'CLO1',
      loText: '',
      sloText: 'SLO1',
      rawSlidesText: '',
    });
    assert.ok(missing.includes('ระดับชั้น/ชั้นปี'));
    assert.ok(missing.includes('LO (อย่างน้อย 1 ข้อ)'));
    assert.ok(missing.includes('เนื้อหาสไลด์ (อย่างน้อย 1 หน้า)'));
  });

  it('preserves existing Stage 6 layouts and attribution slide when applying revised drafts back', () => {
    const stage6: Stage6SlidesData = {
      weekNumber: 1,
      weekLabel: 'สัปดาห์ที่ 1',
      topicTitle: 'บทที่ 1',
      targetSlideCount: 2,
      totalDurationMinutes: 90,
      themeNote: 'clean',
      generatedAt: '2026-01-01T00:00:00.000Z',
      deckVersion: 1,
      slides: [
        {
          id: 's1',
          slideNumber: 1,
          phase: 'Intro & Hook',
          slideRole: 'cover',
          sectionTag: 'ปก',
          layout: 'hero-3cards',
          title: 'หัวข้อเดิม',
          bulletPoints: ['ข้อเดิม 1'],
          speakerNotes: 'โน้ตเดิม',
          visualCue: 'cue',
          durationMinutes: 5,
          alignedSlo: 'SLO1',
          imageUrl: 'https://example.com/photo.jpg',
        },
        {
          id: 's-src',
          slideNumber: 2,
          phase: 'Wrap-up & Q&A',
          slideRole: 'image-sources',
          sectionTag: 'แหล่งที่มา',
          layout: 'comparison-table',
          title: 'แหล่งที่มาภาพ',
          bulletPoints: [],
          speakerNotes: '',
          visualCue: '',
          durationMinutes: 1,
          alignedSlo: '-',
        },
      ],
    };

    const { drafts } = convertStage6SlidesToDrafts(stage6);
    assert.equal(drafts.length, 1); // attribution slide excluded from audience check

    const revised = [
      { ...drafts[0], title: 'หัวข้อใหม่ที่เข้าใจง่าย', on_slide_text: ['ข้อใหม่ 1', 'ข้อใหม่ 2'] },
      {
        slide_no: 2,
        title: 'สไลด์ใหม่ปิด gap',
        on_slide_text: ['กิจกรรมฝึกปฏิบัติ'],
        speaker_notes: 'ให้ผู้เรียนลองทำ',
        is_new: true,
      },
    ];

    const merged = applyAudienceDraftsToStage6Slides(stage6, revised);
    assert.equal(merged.deckVersion, 2);
    assert.equal(merged.slides.length, 3); // 1 original updated + 1 new + 1 attribution kept at end
    assert.equal(merged.slides[0].layout, 'hero-3cards');
    assert.equal(merged.slides[0].imageUrl, 'https://example.com/photo.jpg');
    assert.equal(merged.slides[0].title, 'หัวข้อใหม่ที่เข้าใจง่าย');
    assert.equal(merged.slides[1].title, 'สไลด์ใหม่ปิด gap');
    assert.equal(merged.slides[2].slideRole, 'image-sources');
    assert.equal(merged.slides[2].slideNumber, 3);
  });

  it('computes line diffs for before/after highlight', () => {
    const diff = computeSlideLineDiff(['A', 'B'], ['A', 'C']);
    assert.equal(diff.before[0].kind, 'same');
    assert.equal(diff.before[1].kind, 'removed');
    assert.equal(diff.after[0].kind, 'same');
    assert.equal(diff.after[1].kind, 'added');
  });
});
