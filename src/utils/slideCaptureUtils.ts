import { StoryboardScene, SlideItem, Stage6SlidesData } from '../types/studio';

/**
 * Wraps Thai/English text across lines so it fits within `maxWidth` on a 2D Canvas.
 */
function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] {
  const clean = (text || '').trim();
  if (!clean) return [];

  // Segment by spaces or Thai cluster boundaries (~1 char fallback when no spaces)
  const hasSpaces = clean.includes(' ');
  const tokens = hasSpaces ? clean.split(/\s+/) : Array.from(clean);
  const sep = hasSpaces ? ' ' : '';

  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < tokens.length; i++) {
    const candidate = current ? `${current}${sep}${tokens[i]}` : tokens[i];
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length >= maxLines) {
          const lastIdx = lines.length - 1;
          lines[lastIdx] = lines[lastIdx].slice(0, Math.max(1, lines[lastIdx].length - 2)) + '…';
          return lines;
        }
      }
      current = tokens[i];
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string,
  stroke?: string,
  lineWidth = 1.5
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

async function loadImageSafe(url?: string): Promise<HTMLImageElement | null> {
  if (!url) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 1800);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Renders an authentic 16:9 Slide Screen Capture (960x540 PNG Data URL)
 * from a StoryboardScene + optional matching Stage 6 SlideItem.
 * Matches both the BUS22667-W02-C25-Storyboard-Version-B.pdf slide thumbnails
 * and actual Stage 6 16:9 presentation slides.
 */
export async function captureSlideSceneToDataUrl(params: {
  scene: StoryboardScene;
  matchedSlide?: SlideItem | null;
  courseCode: string;
  weekPad: string;
  clipCode: string;
}): Promise<string> {
  const { scene, matchedSlide, courseCode, weekPad, clipCode } = params;
  const W = 960;
  const H = 540;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const fontStack = '"Sarabun", "TH Sarabun New", "Prompt", sans-serif';
  const numPad = String(scene.slideNumber || scene.sceneNumber || 1).padStart(2, '0');
  const rawLines = (scene.onScreenText || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const slideTitle =
    matchedSlide?.title ||
    scene.sceneTitle ||
    rawLines[0] ||
    `สไลด์ที่ ${numPad}`;

  const bullets =
    matchedSlide?.bulletPoints && matchedSlide.bulletPoints.length > 0
      ? matchedSlide.bulletPoints
      : rawLines.length > 1
        ? rawLines.slice(1)
        : [
            scene.coreEssence || 'ประเด็นสำคัญที่ 1: ตรวจสอบหลักฐานและเกณฑ์การตัดสินใจ',
            'ประเด็นสำคัญที่ 2: เปรียบเทียบความเสี่ยงและผลกระทบทางกฎหมาย',
            'ประเด็นสำคัญที่ 3: สรุปข้อเท็จจริงและเงื่อนไขที่ทำให้คำตอบเปลี่ยน',
          ];

  const kind =
    scene.draftLayoutKind ||
    (['comparison', 'weights-table', 'calculation', 'flowchart', 'checklist'][
      (scene.sceneNumber - 1) % 5
    ] as StoryboardScene['draftLayoutKind']);

  // 1. Slide Background
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, W, H);

  // Outer frame border
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);

  // 2. Top Navy Slide Header Bar (#1e3a5f)
  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(0, 0, W, 76);

  // Gold accent bar under header
  ctx.fillStyle = '#d97706';
  ctx.fillRect(0, 76, W, 4);

  // Header Title Text
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 24px ${fontStack}`;
  const titleLines = wrapCanvasText(ctx, slideTitle, W - 160, 1);
  ctx.fillText(titleLines[0] || slideTitle, 28, 47);

  // Top-right Slide Number Badge ("01", "02", ...)
  drawRoundedRect(ctx, W - 86, 16, 58, 44, 8, '#d97706');
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 22px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.fillText(numPad, W - 57, 46);
  ctx.textAlign = 'left';

  // Sub-header bar (SLO + Media Type + Scene Code)
  drawRoundedRect(ctx, 28, 94, W - 56, 34, 6, '#eef2f6', '#cbd5e1', 1);
  ctx.fillStyle = '#1e3a5f';
  ctx.font = `bold 14px ${fontStack}`;
  const sloText = scene.sloCode || matchedSlide?.alignedSlo || `SLO ${weekPad}.3`;
  const phaseTag = matchedSlide?.phase || scene.mediaTypeLabel || 'ภาพประกอบการสอน 16:9';
  ctx.fillText(
    `${scene.sceneCode || `W${weekPad}-${clipCode}-S${numPad}`}  ·  ${sloText}  ·  ${phaseTag}`,
    42,
    116
  );

  // Optional Stage 6 Slide Illustration Image
  const imgUrl = scene.slideSourceImageUrl || matchedSlide?.imageUrl;
  const loadedImg = await loadImageSafe(imgUrl);

  // 3. Main Slide Body Area (y = 140 .. 475)
  if (loadedImg) {
    // Left Column: Structured Content Cards; Right Column: Captured Stage 6 Visual Image
    const leftW = 540;
    drawRoundedRect(ctx, 28, 142, leftW, 332, 12, '#ffffff', '#cbd5e1', 1.5);

    ctx.fillStyle = '#1e3a5f';
    ctx.font = `bold 18px ${fontStack}`;
    ctx.fillText('สาระสำคัญบนสไลด์ (On-Screen Content)', 48, 174);

    bullets.slice(0, 4).forEach((b, idx) => {
      const cardY = 192 + idx * 66;
      drawRoundedRect(
        ctx,
        46,
        cardY,
        leftW - 36,
        56,
        8,
        idx % 2 === 0 ? '#f0f7ff' : '#fffbeb',
        idx % 2 === 0 ? '#bfdbfe' : '#fde68a',
        1.2
      );
      drawRoundedRect(
        ctx,
        58,
        cardY + 14,
        28,
        28,
        14,
        idx % 2 === 0 ? '#1e3a5f' : '#d97706'
      );
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 14px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(idx + 1), 72, cardY + 33);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#0f172a';
      ctx.font = `600 15px ${fontStack}`;
      const bLines = wrapCanvasText(ctx, b, leftW - 105, 2);
      bLines.forEach((line, lIdx) => {
        ctx.fillText(line, 96, cardY + 25 + lIdx * 19);
      });
    });

    // Right image frame
    const rightX = 584;
    const rightW = W - rightX - 28;
    drawRoundedRect(ctx, rightX, 142, rightW, 332, 12, '#ffffff', '#cbd5e1', 1.5);
    ctx.save();
    drawRoundedRect(ctx, rightX + 10, 152, rightW - 20, 268, 8);
    ctx.clip();
    ctx.drawImage(loadedImg, rightX + 10, 152, rightW - 20, 268);
    ctx.restore();

    ctx.fillStyle = '#334155';
    ctx.font = `bold 13px ${fontStack}`;
    const capLines = wrapCanvasText(
      ctx,
      matchedSlide?.visualCue || scene.visualDescription || 'ภาพประกอบสไลด์ 16:9',
      rightW - 28,
      2
    );
    capLines.forEach((cl, ci) => {
      ctx.fillText(cl, rightX + 14, 442 + ci * 17);
    });
  } else if (kind === 'comparison') {
    // 2 Side-by-Side Comparison Cards + Bottom Decision Banner (Matches Scene 01 of PDF)
    const cardW = (W - 76) / 2;
    // Left Option Card (Blue)
    drawRoundedRect(ctx, 28, 144, cardW, 246, 12, '#f0f7ff', '#93c5fd', 2);
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(28, 144, cardW, 42);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 18px ${fontStack}`;
    const leftHeader = (bullets[0] || 'ทางเลือกที่ 1: ห้างหุ้นส่วนจำกัด').split(':')[0];
    ctx.fillText(leftHeader.slice(0, 32), 46, 171);

    ctx.fillStyle = '#1e293b';
    ctx.font = `600 17px ${fontStack}`;
    const leftBody = wrapCanvasText(
      ctx,
      bullets[0] || 'ทางเลือก 1: ห้างหุ้นส่วนจำกัด — ตั้งง่าย ใช้ทุนเริ่มต้นน้อย คล่องตัวสูง',
      cardW - 36,
      3
    );
    leftBody.forEach((l, i) => ctx.fillText(l, 46, 218 + i * 26));

    drawRoundedRect(ctx, 46, 316, cardW - 36, 54, 8, '#dbeafe', '#60a5fa', 1);
    ctx.fillStyle = '#1e3a8a';
    ctx.font = `bold 14px ${fontStack}`;
    ctx.fillText('จุดสังเกต: หุ้นส่วนไม่จำกัดความรับผิดรับความเสี่ยงเต็ม', 60, 348);

    // Right Option Card (Amber)
    const rightX = 28 + cardW + 20;
    drawRoundedRect(ctx, rightX, 144, cardW, 246, 12, '#fffbeb', '#fcd34d', 2);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(rightX, 144, cardW, 42);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 18px ${fontStack}`;
    const rightHeader = (bullets[1] || 'ทางเลือกที่ 2: บริษัทจำกัด').split(':')[0];
    ctx.fillText(rightHeader.slice(0, 32), rightX + 18, 171);

    ctx.fillStyle = '#1e293b';
    ctx.font = `600 17px ${fontStack}`;
    const rightBody = wrapCanvasText(
      ctx,
      bullets[1] || 'ทางเลือก 2: บริษัทจำกัด — จำกัดความรับผิดของผู้ถือหุ้น แยกบัญชีชัดเจน',
      cardW - 36,
      3
    );
    rightBody.forEach((l, i) => ctx.fillText(l, rightX + 18, 218 + i * 26));

    drawRoundedRect(ctx, rightX + 18, 316, cardW - 36, 54, 8, '#fef3c7', '#f59e0b', 1);
    ctx.fillStyle = '#92400e';
    ctx.font = `bold 14px ${fontStack}`;
    ctx.fillText('จุดสังเกต: มีค่าใช้จ่ายจัดตั้งและหน้าที่ส่งงบการเงิน', rightX + 32, 348);

    // Bottom Callout Banner
    drawRoundedRect(ctx, 28, 406, W - 56, 66, 10, '#fef3c7', '#d97706', 2);
    ctx.fillStyle = '#78350f';
    ctx.font = `bold 18px ${fontStack}`;
    const bottomText =
      bullets[2] || scene.coreEssence || 'ต้องตั้งเกณฑ์ก่อน แล้วค่อยตัดสินจากหลักฐาน';
    const bLines = wrapCanvasText(ctx, `ประเด็นหลัก: ${bottomText}`, W - 96, 2);
    bLines.forEach((l, i) => ctx.fillText(l, 48, 436 + i * 22));
  } else if (kind === 'weights-table') {
    // Structured Criteria Weights Table (Matches Scene 02 of PDF)
    const tableW = 610;
    drawRoundedRect(ctx, 28, 144, tableW, 328, 10, '#ffffff', '#94a3b8', 1.5);

    // Table Header
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(28, 144, tableW, 46);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 16px ${fontStack}`;
    ctx.fillText('เกณฑ์การพิจารณา', 46, 173);
    ctx.fillText('น้ำหนัก', 270, 173);
    ctx.fillText('ทางเลือก 1 (หจก.)', 365, 173);
    ctx.fillText('ทางเลือก 2 (บจก.)', 505, 173);

    const rowData = [
      {
        label: bullets[0] || 'เงินทุนตั้งต้น 30%',
        weight: '30%',
        c1: 'ได้เปรียบ (ตั้งง่าย)',
        c2: 'ต้นทุนจัดตั้งสูงกว่า',
      },
      {
        label: bullets[1] || 'อำนาจตัดสินใจ 20%',
        weight: '20%',
        c1: 'ยืดหยุ่นสูง',
        c2: 'ตามสัดส่วนหุ้น/มติ',
      },
      {
        label: bullets[2] || 'ความรับผิดต่อหนี้ 50%',
        weight: '50%',
        c1: 'เสี่ยงไม่จำกัด',
        c2: 'จำกัดไม่เกินค่าหุ้น',
      },
    ];

    rowData.forEach((r, idx) => {
      const ry = 190 + idx * 92;
      ctx.fillStyle = idx % 2 === 0 ? '#f8fafc' : '#eff6ff';
      ctx.fillRect(29, ry, tableW - 2, 90);
      ctx.strokeStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(28, ry);
      ctx.lineTo(28 + tableW, ry);
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = `bold 16px ${fontStack}`;
      const lbl = wrapCanvasText(ctx, r.label, 210, 2);
      lbl.forEach((l, li) => ctx.fillText(l, 44, ry + 36 + li * 22));

      drawRoundedRect(ctx, 265, ry + 22, 72, 36, 6, '#1e3a5f');
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 16px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(r.weight, 301, ry + 46);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#1e3a8a';
      ctx.font = `600 15px ${fontStack}`;
      ctx.fillText(r.c1, 365, ry + 46);

      ctx.fillStyle = '#92400e';
      ctx.fillText(r.c2, 505, ry + 46);
    });

    // Right Explanatory Note Box
    const noteX = 656;
    const noteW = W - noteX - 28;
    drawRoundedRect(ctx, noteX, 144, noteW, 328, 12, '#fffbeb', '#f59e0b', 2);
    ctx.fillStyle = '#b45309';
    ctx.font = `bold 18px ${fontStack}`;
    ctx.fillText('ทำไมต้องประกาศน้ำหนักก่อน?', noteX + 18, 182);

    ctx.fillStyle = '#334155';
    ctx.font = `600 15px ${fontStack}`;
    const noteLines = wrapCanvasText(
      ctx,
      scene.coreEssence ||
        'การกำหนดน้ำหนักล่วงหน้าช่วยให้คนอื่นตรวจสอบเหตุผลย้อนกลับได้ และป้องกันการเลือกคำตอบไว้ในใจก่อนให้คะแนน',
      noteW - 36,
      7
    );
    noteLines.forEach((l, i) => ctx.fillText(l, noteX + 18, 218 + i * 24));
  } else if (kind === 'calculation') {
    // Score Calculation Comparison (Matches Scene 03 of PDF)
    const cardW = (W - 76) / 2;
    drawRoundedRect(ctx, 28, 144, cardW, 250, 12, '#f0f7ff', '#60a5fa', 2);
    ctx.fillStyle = '#1e3a5f';
    ctx.font = `bold 20px ${fontStack}`;
    ctx.fillText('ห้างหุ้นส่วนจำกัด (คะแนนรอบแรก)', 48, 184);

    ctx.fillStyle = '#334155';
    ctx.font = `600 16px ${fontStack}`;
    ctx.fillText(bullets[0] || 'คะแนนรายช่อง: 4, 4, 1.6  →  รวม 2.80', 48, 222);

    // Progress bar 2.80 / 5.0
    drawRoundedRect(ctx, 48, 248, cardW - 40, 26, 13, '#dbeafe');
    drawRoundedRect(ctx, 48, 248, (cardW - 40) * 0.56, 26, 13, '#1e3a5f');
    ctx.fillStyle = '#1e3a5f';
    ctx.font = `bold 28px ${fontStack}`;
    ctx.fillText('2.80 / 5.00 คะแนน', 48, 318);
    ctx.font = `14px ${fontStack}`;
    ctx.fillStyle = '#475569';
    ctx.fillText('เสียเปรียบในหมวดความรับผิดต่อหนี้ (น้ำหนัก 50%)', 48, 352);

    const rightX = 28 + cardW + 20;
    drawRoundedRect(ctx, rightX, 144, cardW, 250, 12, '#fffbeb', '#f59e0b', 2);
    ctx.fillStyle = '#b45309';
    ctx.font = `bold 20px ${fontStack}`;
    ctx.fillText('บริษัทจำกัด (คะแนนรอบแรก)', rightX + 20, 184);

    ctx.fillStyle = '#334155';
    ctx.font = `600 16px ${fontStack}`;
    ctx.fillText(bullets[1] || 'คะแนนรายช่อง: 3, 3, 4.8  →  รวม 3.90', rightX + 20, 222);

    // Progress bar 3.90 / 5.0
    drawRoundedRect(ctx, rightX + 20, 248, cardW - 40, 26, 13, '#fef3c7');
    drawRoundedRect(ctx, rightX + 20, 248, (cardW - 40) * 0.78, 26, 13, '#d97706');
    ctx.fillStyle = '#b45309';
    ctx.font = `bold 28px ${fontStack}`;
    ctx.fillText('3.90 / 5.00 คะแนน', rightX + 20, 318);
    ctx.font = `14px ${fontStack}`;
    ctx.fillStyle = '#475569';
    ctx.fillText('นำในรอบแรกเพราะจำกัดความรับผิดของผู้ถือหุ้น', rightX + 20, 352);

    // Formula footer box
    drawRoundedRect(ctx, 28, 410, W - 56, 62, 10, '#f1f5f9', '#94a3b8', 1.5);
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold 17px ${fontStack}`;
    ctx.fillText(
      bullets[2] || 'สูตรคำนวณโปร่งใส: ผลรวม = Σ (คะแนนแต่ละเกณฑ์ × น้ำหนักความสำคัญ)',
      48,
      447
    );
  } else if (kind === 'flowchart') {
    // 3-Step Sensitivity Flowchart (Matches Scene 04 of PDF)
    const stepW = (W - 96) / 3;
    const steps = [
      {
        num: 'STEP 01',
        title: 'เปลี่ยนเงื่อนไข 1 ข้อ',
        detail: bullets[0] || 'ธนาคารขอให้กรรมการค้ำประกันส่วนตัว',
        bg: '#eff6ff',
        border: '#60a5fa',
        badge: '#1e3a5f',
      },
      {
        num: 'STEP 02',
        title: 'ผลกระทบต่อความเสี่ยง',
        detail: bullets[1] || 'คะแนนความเสี่ยงของบริษัทจำกัดลดจาก 4 เหลือ 2',
        bg: '#fffbeb',
        border: '#f59e0b',
        badge: '#d97706',
      },
      {
        num: 'STEP 03',
        title: 'เปรียบเทียบผลรวมใหม่',
        detail: bullets[2] || 'ผลรวมใหม่ใกล้กันมาก: 2.80 เทียบกับ 2.90',
        bg: '#ecfdf5',
        border: '#34d399',
        badge: '#059669',
      },
    ];

    steps.forEach((st, idx) => {
      const sx = 28 + idx * (stepW + 20);
      drawRoundedRect(ctx, sx, 148, stepW, 240, 12, st.bg, st.border, 2);
      drawRoundedRect(ctx, sx + 18, 166, 92, 28, 6, st.badge);
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 13px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(st.num, sx + 64, 185);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#0f172a';
      ctx.font = `bold 19px ${fontStack}`;
      ctx.fillText(st.title, sx + 18, 224);

      ctx.fillStyle = '#334155';
      ctx.font = `600 16px ${fontStack}`;
      const dLines = wrapCanvasText(ctx, st.detail, stepW - 36, 4);
      dLines.forEach((l, li) => ctx.fillText(l, sx + 18, 260 + li * 24));
    });

    drawRoundedRect(ctx, 28, 406, W - 56, 66, 10, '#fef2f2', '#f87171', 1.5);
    ctx.fillStyle = '#991b1b';
    ctx.font = `bold 17px ${fontStack}`;
    const warnLines = wrapCanvasText(
      ctx,
      `บทเรียนสำคัญ: ${scene.coreEssence || 'สัญญาการเงินหรือการค้ำประกันส่วนตัว 1 ข้อ สามารถเปลี่ยนความได้เปรียบของโครงสร้างองค์กรได้ทันที'}`,
      W - 96,
      2
    );
    warnLines.forEach((l, i) => ctx.fillText(l, 48, 434 + i * 22));
  } else {
    // Checklist / Verification Cards (Matches Scene 05 of PDF)
    bullets.slice(0, 3).forEach((b, idx) => {
      const cy = 148 + idx * 106;
      drawRoundedRect(
        ctx,
        28,
        cy,
        W - 56,
        92,
        12,
        idx === 0 ? '#f0f7ff' : idx === 1 ? '#fffbeb' : '#ecfdf5',
        idx === 0 ? '#93c5fd' : idx === 1 ? '#fcd34d' : '#6ee7b7',
        2
      );
      drawRoundedRect(
        ctx,
        48,
        cy + 22,
        48,
        48,
        24,
        idx === 0 ? '#1e3a5f' : idx === 1 ? '#d97706' : '#059669'
      );
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 20px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(idx + 1), 72, cy + 53);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#0f172a';
      ctx.font = `bold 19px ${fontStack}`;
      const bLines = wrapCanvasText(ctx, b, W - 180, 2);
      bLines.forEach((l, li) => ctx.fillText(l, 114, cy + 44 + li * 24));
    });
  }

  // 4. Bottom Slide Footer Bar
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, H - 44, W, 44);
  ctx.strokeStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(0, H - 44);
  ctx.lineTo(W, H - 44);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = `bold 13px ${fontStack}`;
  ctx.fillText(
    `${courseCode} / W${weekPad} ${clipCode} / ภาพร่างประกอบการผลิต (Captured Slide 16:9)`,
    28,
    H - 17
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#1e3a5f';
  ctx.font = `bold 14px ${fontStack}`;
  ctx.fillText(`Slide ${numPad}`, W - 28, H - 17);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

/**
 * Batch-captures all scenes in a VideoClip and returns the updated storyboard array
 * with `slideCaptureDataUrl` populated for every slide.
 */
export async function captureAllClipSlidesToDataUrls(params: {
  scenes: StoryboardScene[];
  stage6Slides?: Stage6SlidesData | null;
  courseCode: string;
  weekPad: string;
  clipCode: string;
  forceRecapture?: boolean;
}): Promise<StoryboardScene[]> {
  const { scenes, stage6Slides, courseCode, weekPad, clipCode, forceRecapture = false } = params;
  const slideMap = new Map<number, SlideItem>();
  stage6Slides?.slides?.forEach((s, idx) => {
    slideMap.set(s.slideNumber || idx + 1, s);
  });

  const updated: StoryboardScene[] = [];
  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    if (sc.slideCaptureDataUrl && !forceRecapture) {
      updated.push(sc);
      continue;
    }
    const slideNum = sc.slideNumber || sc.sceneNumber || i + 1;
    const matchedSlide = slideMap.get(slideNum) || stage6Slides?.slides?.[i] || null;
    const dataUrl = await captureSlideSceneToDataUrl({
      scene: sc,
      matchedSlide,
      courseCode,
      weekPad,
      clipCode,
    });
    updated.push({
      ...sc,
      slideCaptureDataUrl: dataUrl || sc.slideCaptureDataUrl,
    });
  }
  return updated;
}
