/**
 * Deterministic, publication-grade Stage 5 Academic SVG Diagram Renderer.
 * Guarantees:
 * 1. Text is ALWAYS rendered in the topmost SVG layer (`<g id="layer-text">`) so no box,
 *    icon, connector, or arrow can ever obscure a single character.
 * 2. Thai word-boundary wrapping via `Intl.Segmenter('th', { granularity: 'word' })`
 *    measuring visual base characters (ignoring combining Thai vowels/tone marks) so text
 *    reads naturally and never overflows or overlaps.
 * 3. Clean, balanced visual composition across 5 academic diagram layouts with crisp
 *    flat-vector icons, generous padding, and dynamic vertical sizing.
 * 4. Strictly NO "ภาพที่ X.X", NO image description, and NO course name/code inside the SVG.
 */

export type Stage5DiagramLayout =
  | 'flow-steps'
  | 'grid-2x2'
  | 'layered-pillars'
  | 'compare-dual'
  | 'cycle-4';

export type Stage5DiagramIcon =
  | 'book'
  | 'layers'
  | 'workflow'
  | 'shield'
  | 'chart'
  | 'target'
  | 'users'
  | 'gear'
  | 'check'
  | 'globe'
  | 'scale'
  | 'lightbulb';

export interface Stage5DiagramNode {
  badge?: string;
  heading: string;
  points: string[];
  icon?: Stage5DiagramIcon;
}

export interface Stage5DiagramSpec {
  layout: Stage5DiagramLayout;
  diagramTitle: string;
  centerLabel?: string;
  foundationLabel?: string;
  nodes: Stage5DiagramNode[];
}

interface ColorToken {
  bg: string;
  border: string;
  accent: string;
  titleFg: string;
  iconBg: string;
  iconFg: string;
}

const NODE_PALETTE: ColorToken[] = [
  {
    bg: '#f0f7ff',
    border: '#3b82f6',
    accent: '#1d4ed8',
    titleFg: '#1e3a8a',
    iconBg: '#dbeafe',
    iconFg: '#1d4ed8',
  },
  {
    bg: '#ecfdf5',
    border: '#10b981',
    accent: '#059669',
    titleFg: '#065f46',
    iconBg: '#d1fae5',
    iconFg: '#047857',
  },
  {
    bg: '#f0f9ff',
    border: '#0284c7',
    accent: '#0369a1',
    titleFg: '#0c4a6e',
    iconBg: '#e0f2fe',
    iconFg: '#0369a1',
  },
  {
    bg: '#f0fdfa',
    border: '#14b8a6',
    accent: '#0d9488',
    titleFg: '#115e59',
    iconBg: '#ccfbf1',
    iconFg: '#0f766e',
  },
];

function escapeXml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeArabicDigits(text: string): string {
  const thaiDigits = '๐๑๒๓๔๕๖๗๘๙';
  return (text || '').replace(/[๐-๙]/g, (ch) => {
    const idx = thaiDigits.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

function sanitizeDiagramPhrase(raw: string): string {
  return normalizeArabicDigits(raw || '')
    .replace(/\*\*/g, '')
    .replace(/\[(?:CLO|LO|SLO)\s*\d[^\]]*\]/gi, '')
    .replace(/^\s*(?:ตำแหน่งวาง)?ภาพที่\s*\d+(?:\.\d+)?\s*[:：\-–—]?\s*/i, '')
    .replace(/^\s*(?:Figure|Fig\.?)\s*\d+(?:\.\d+)?\s*[:：\-–—]?\s*/i, '')
    .replace(/(?:รหัสวิชา|ชื่อวิชา|รายวิชา)\s*[:：]?\s*[^|\n]+/gi, '')
    .replace(/\b[A-Z]{2,6}[\s-]?\d{3,6}[A-Z]?\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Estimates visual horizontal width in "character units", ignoring zero-width Thai
 * combining marks (upper/lower vowels & tone marks) so wrapping matches real glyph widths.
 */
function visualCharUnits(text: string): number {
  let units = 0;
  for (const ch of text) {
    if (/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(ch)) {
      continue;
    }
    if (/[A-ZWM]/.test(ch)) {
      units += 1.15;
    } else if (/[\s.,:;!|()[\]{}'"`/\\il1I]/.test(ch)) {
      units += 0.5;
    } else {
      units += 1.0;
    }
  }
  return units;
}

/**
 * Wraps Thai & English text cleanly along real Thai word boundaries (`Intl.Segmenter`)
 * so words are never broken awkwardly mid-syllable and always fit inside their container.
 */
export function wrapThaiWordsCleanly(
  rawText: string,
  maxVisualUnits: number,
  maxLines: number
): string[] {
  const clean = sanitizeDiagramPhrase(rawText);
  if (!clean) return [];

  let segments: string[] = [];
  try {
    const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
    for (const seg of segmenter.segment(clean)) {
      segments.push(seg.segment);
    }
  } catch {
    segments = clean.split(/(\s+)/).filter(Boolean);
  }

  const lines: string[] = [];
  let current = '';
  let truncated = false;

  for (let i = 0; i < segments.length; i++) {
    const token = segments[i];
    if (!current && /^\s+$/.test(token)) continue;

    const candidate = current + token;
    if (visualCharUnits(candidate.trimEnd()) <= maxVisualUnits) {
      current = candidate;
      continue;
    }

    if (current.trim()) {
      lines.push(current.trim());
      if (lines.length >= maxLines) {
        truncated = true;
        current = '';
        break;
      }
      current = /^\s+$/.test(token) ? '' : token;
    } else {
      // Single very long token fallback: split cleanly near maxVisualUnits
      let buf = '';
      for (const ch of token) {
        if (visualCharUnits(buf + ch) > maxVisualUnits && buf) {
          lines.push(buf.trim());
          buf = ch;
          if (lines.length >= maxLines) {
            truncated = true;
            buf = '';
            break;
          }
        } else {
          buf += ch;
        }
      }
      current = buf;
      if (truncated) break;
    }
  }

  if (!truncated && current.trim() && lines.length < maxLines) {
    lines.push(current.trim());
  } else if (current.trim() && lines.length >= maxLines) {
    truncated = true;
  }

  if (truncated && lines.length > 0) {
    let last = lines[lines.length - 1].replace(/[.,:;…\s]+$/, '');
    while (visualCharUnits(last + '…') > maxVisualUnits && last.length > 3) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[lines.length - 1] = `${last}…`;
  }

  return lines.slice(0, maxLines);
}

/**
 * Renders a crisp, minimal flat-vector academic icon inside a 24x24 coordinate space
 * centered at (cx, cy). Strictly graphical (no text inside).
 */
function renderVectorIcon(
  icon: Stage5DiagramIcon | undefined,
  cx: number,
  cy: number,
  strokeColor: string
): string {
  const tx = cx - 12;
  const ty = cy - 12;
  const common = `fill="none" stroke="${strokeColor}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"`;

  let inner = '';
  switch (icon) {
    case 'book':
      inner = `<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v18H6.5A2.5 2.5 0 0 1 4 18.5z" ${common}/><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H12v18h5.5a2.5 2.5 0 0 0 2.5-2.5z" ${common}/>`;
      break;
    case 'layers':
      inner = `<polygon points="12 3 3 8 12 13 21 8 12 3" ${common}/><polyline points="3 13 12 18 21 13" ${common}/><polyline points="3 17.5 12 22 21 17.5" ${common}/>`;
      break;
    case 'workflow':
      inner = `<rect x="3" y="4" width="6" height="6" rx="1.5" ${common}/><rect x="15" y="4" width="6" height="6" rx="1.5" ${common}/><rect x="9" y="14" width="6" height="6" rx="1.5" ${common}/><path d="M9 7h6M12 10v4" ${common}/>`;
      break;
    case 'shield':
      inner = `<path d="M12 3l7 3v5.5c0 4.5-3 7.8-7 9.5-4-1.7-7-5-7-9.5V6l7-3z" ${common}/><polyline points="9 12 11 14 15.5 9.5" ${common}/>`;
      break;
    case 'chart':
      inner = `<line x1="4" y1="20" x2="20" y2="20" ${common}/><rect x="5.5" y="12" width="3" height="8" rx="0.8" ${common}/><rect x="10.5" y="8" width="3" height="12" rx="0.8" ${common}/><rect x="15.5" y="4" width="3" height="16" rx="0.8" ${common}/>`;
      break;
    case 'target':
      inner = `<circle cx="12" cy="12" r="9" ${common}/><circle cx="12" cy="12" r="5" ${common}/><circle cx="12" cy="12" r="1.5" fill="${strokeColor}"/>`;
      break;
    case 'users':
      inner = `<circle cx="9" cy="8" r="3" ${common}/><path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5" ${common}/><circle cx="16.5" cy="9" r="2.2" ${common}/><path d="M16.5 14c2.2 0 4 1.5 4 4" ${common}/>`;
      break;
    case 'gear':
      inner = `<circle cx="12" cy="12" r="3.5" ${common}/><circle cx="12" cy="12" r="7.5" stroke-dasharray="3.5 3.5" ${common}/>`;
      break;
    case 'check':
      inner = `<circle cx="12" cy="12" r="9" ${common}/><polyline points="8 12.5 11 15.5 16.5 9" ${common}/>`;
      break;
    case 'globe':
      inner = `<circle cx="12" cy="12" r="9" ${common}/><ellipse cx="12" cy="12" rx="4" ry="9" ${common}/><line x1="3" y1="12" x2="21" y2="12" ${common}/>`;
      break;
    case 'scale':
      inner = `<line x1="12" y1="4" x2="12" y2="20" ${common}/><line x1="5" y1="8" x2="19" y2="8" ${common}/><path d="M5 8l-2 5h4l-2-5zM19 8l-2 5h4l-2-5z" ${common}/><line x1="8" y1="20" x2="16" y2="20" ${common}/>`;
      break;
    case 'lightbulb':
    default:
      inner = `<path d="M9 17h6M10 20h4M12 3a6 6 0 0 0-3.5 10.9c.7.6 1 1.3 1 2.1h5c0-.8.3-1.5 1-2.1A6 6 0 0 0 12 3z" ${common}/>`;
      break;
  }

  return `<g transform="translate(${tx}, ${ty})">${inner}</g>`;
}

function buildTextSvg(params: {
  x: number;
  y: number;
  text: string;
  fontSize: number;
  fontWeight?: number;
  fill: string;
  anchor?: 'start' | 'middle' | 'end';
}): string {
  const anchorAttr = params.anchor && params.anchor !== 'start' ? ` text-anchor="${params.anchor}"` : '';
  const weightAttr = params.fontWeight ? ` font-weight="${params.fontWeight}"` : '';
  return `<text x="${params.x}" y="${params.y}"${anchorAttr} fill="${params.fill}" font-family="Kanit, sans-serif" font-size="${params.fontSize}"${weightAttr}>${escapeXml(params.text)}</text>`;
}

/**
 * Renders a complete, balanced 3-layer SVG diagram (Backdrop -> Graphics -> Topmost Text).
 */
export function renderStructuredStage5DiagramSvg(spec: Stage5DiagramSpec): string {
  const W = 960;
  const padX = 32;
  const innerW = W - padX * 2; // 896

  const cleanTitle = sanitizeDiagramPhrase(spec.diagramTitle) || 'แผนภาพสรุปแนวคิดสำคัญ';
  const titleLines = wrapThaiWordsCleanly(cleanTitle, 38, 2);
  const headerH = titleLines.length > 1 ? 102 : 76;

  // Normalize nodes (2 to 4 nodes cleanly)
  const rawNodes = Array.isArray(spec.nodes) ? spec.nodes.filter((n) => n && n.heading) : [];
  const defaultIcons: Stage5DiagramIcon[] = ['book', 'workflow', 'chart', 'check'];
  const fallbackNodes: Stage5DiagramNode[] = [
    {
      heading: 'กรอบแนวคิดและหลักการ',
      points: ['นิยามและองค์ประกอบหลัก', 'ความสัมพันธ์ของปัจจัยสำคัญ'],
      icon: 'book',
    },
    {
      heading: 'โครงสร้างและกระบวนการ',
      points: ['ลำดับขั้นตอนการดำเนินงาน', 'จุดควบคุมและมาตรฐานงาน'],
      icon: 'workflow',
    },
    {
      heading: 'การวิเคราะห์เชิงประยุกต์',
      points: ['การประเมินช่องว่างและปัญหา', 'การเชื่อมโยงกับกรณีศึกษา'],
      icon: 'chart',
    },
    {
      heading: 'การประเมินและปรับปรุง',
      points: ['เกณฑ์วัดผลลัพธ์อย่างเป็นระบบ', 'แนวทางพัฒนาอย่างต่อเนื่อง'],
      icon: 'check',
    },
  ];
  const sourceNodes: Stage5DiagramNode[] = rawNodes.length >= 2 ? rawNodes.slice(0, 4) : fallbackNodes;
  const normalizedNodes: Stage5DiagramNode[] = sourceNodes.map((n, idx) => ({
    badge: n.badge ? sanitizeDiagramPhrase(n.badge) : String(idx + 1),
    heading: sanitizeDiagramPhrase(n.heading) || `องค์ประกอบที่ ${idx + 1}`,
    points: (Array.isArray(n.points) ? n.points : [])
      .map((p) => sanitizeDiagramPhrase(p))
      .filter(Boolean)
      .slice(0, 3),
    icon: n.icon || defaultIcons[idx % defaultIcons.length],
  }));

  // Pick effective layout based on node count so composition is always symmetrical and spacious
  let layout: Stage5DiagramLayout = spec.layout || 'grid-2x2';
  if (normalizedNodes.length === 2) {
    layout = 'compare-dual';
  } else if (normalizedNodes.length === 3 && (layout === 'grid-2x2' || layout === 'cycle-4')) {
    layout = 'flow-steps';
  } else if (normalizedNodes.length === 4 && layout === 'compare-dual') {
    layout = 'grid-2x2';
  }

  const backdropEls: string[] = [];
  const graphicEls: string[] = [];
  const textEls: string[] = [];

  // Title text (added to TOPMOST text layer!)
  if (titleLines.length === 1) {
    textEls.push(
      buildTextSvg({
        x: W / 2,
        y: 18 + headerH / 2 + 9,
        text: titleLines[0],
        fontSize: 25,
        fontWeight: 700,
        fill: '#ffffff',
        anchor: 'middle',
      })
    );
  } else {
    textEls.push(
      buildTextSvg({
        x: W / 2,
        y: 18 + 39,
        text: titleLines[0],
        fontSize: 23,
        fontWeight: 700,
        fill: '#ffffff',
        anchor: 'middle',
      })
    );
    textEls.push(
      buildTextSvg({
        x: W / 2,
        y: 18 + 76,
        text: titleLines[1],
        fontSize: 21,
        fontWeight: 600,
        fill: '#dbeafe',
        anchor: 'middle',
      })
    );
  }

  const contentTopY = 18 + headerH + 28;
  let contentBottomY = contentTopY + 380;

  // Helper to prepare card text lines & compute exact needed height
  const prepareCardContent = (
    node: Stage5DiagramNode,
    cardW: number,
    headingFontSize: number,
    bodyFontSize: number,
    maxPointLinesEach: number
  ) => {
    // Generous horizontal padding (24px each side) + icon clearance where needed
    const headingUnits = Math.max(12, Math.floor((cardW - 108) / (headingFontSize * 0.56)));
    const bodyUnits = Math.max(14, Math.floor((cardW - 60) / (bodyFontSize * 0.54)));

    const headingLines = wrapThaiWordsCleanly(node.heading, headingUnits, 2);
    const pointBlocks = (node.points.length > 0 ? node.points : ['สรุปสาระสำคัญของหัวข้อ']).map((pt) =>
      wrapThaiWordsCleanly(pt, bodyUnits, maxPointLinesEach)
    );

    const headingLineH = Math.round(headingFontSize * 1.42);
    const bodyLineH = Math.round(bodyFontSize * 1.5);
    const headerZoneH = Math.max(54, 18 + headingLines.length * headingLineH);
    const totalPointLines = pointBlocks.reduce((sum, blk) => sum + blk.length, 0);
    const pointGaps = Math.max(0, pointBlocks.length - 1) * 10;
    const neededH = 18 + headerZoneH + 14 + totalPointLines * bodyLineH + pointGaps + 24;

    return {
      headingLines,
      pointBlocks,
      headingLineH,
      bodyLineH,
      headerZoneH,
      neededH,
    };
  };

  // Helper to paint a single structured card (shapes -> graphicEls, text -> textEls!)
  const drawCard = (params: {
    x: number;
    y: number;
    w: number;
    h: number;
    node: Stage5DiagramNode;
    palette: ColorToken;
    headingFontSize: number;
    bodyFontSize: number;
    prepared: ReturnType<typeof prepareCardContent>;
    showNumberBadge?: boolean;
  }) => {
    const { x, y, w, h, node, palette, headingFontSize, bodyFontSize, prepared, showNumberBadge = true } = params;

    // 1. Card background & subtle accent strip (layer-graphics)
    graphicEls.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${palette.bg}" stroke="${palette.border}" stroke-width="2" rx="14" filter="url(#card-shadow)" />`,
      `<rect x="${x}" y="${y}" width="${w}" height="8" fill="${palette.accent}" rx="14" />`,
      `<rect x="${x}" y="${y + 4}" width="${w}" height="6" fill="${palette.accent}" />`
    );

    // 2. Icon badge circle on top-left inside card (layer-graphics)
    const iconCx = x + 38;
    const iconCy = y + 42;
    graphicEls.push(
      `<circle cx="${iconCx}" cy="${iconCy}" r="22" fill="${palette.iconBg}" stroke="${palette.border}" stroke-width="1.5" />`,
      renderVectorIcon(node.icon, iconCx, iconCy, palette.iconFg)
    );

    // Optional compact step badge on top-right corner of card
    if (showNumberBadge && node.badge) {
      const badgeCx = x + w - 28;
      const badgeCy = y + 36;
      graphicEls.push(
        `<circle cx="${badgeCx}" cy="${badgeCy}" r="15" fill="${palette.accent}" />`
      );
      textEls.push(
        buildTextSvg({
          x: badgeCx,
          y: badgeCy + 6,
          text: node.badge.slice(0, 3),
          fontSize: 15,
          fontWeight: 700,
          fill: '#ffffff',
          anchor: 'middle',
        })
      );
    }

    // Divider line between heading and points (layer-graphics)
    const dividerY = y + 18 + prepared.headerZoneH;
    graphicEls.push(
      `<line x1="${x + 20}" y1="${dividerY}" x2="${x + w - 20}" y2="${dividerY}" stroke="${palette.border}" stroke-opacity="0.35" stroke-width="1.2" />`
    );

    // 3. Heading lines (layer-text — TOPMOST!)
    const headingX = x + 72;
    const headingStartY =
      prepared.headingLines.length === 1
        ? iconCy + Math.round(headingFontSize * 0.34)
        : y + 36;
    prepared.headingLines.forEach((ln, idx) => {
      textEls.push(
        buildTextSvg({
          x: headingX,
          y: headingStartY + idx * prepared.headingLineH,
          text: ln,
          fontSize: headingFontSize,
          fontWeight: 700,
          fill: palette.titleFg,
        })
      );
    });

    // 4. Bullet points (bullet dot in layer-graphics, text in layer-text!)
    let cursorY = dividerY + 26;
    prepared.pointBlocks.forEach((blk) => {
      if (blk.length === 0) return;
      graphicEls.push(
        `<circle cx="${x + 26}" cy="${cursorY - 5}" r="3.5" fill="${palette.accent}" />`
      );
      blk.forEach((ln, lIdx) => {
        textEls.push(
          buildTextSvg({
            x: x + 38,
            y: cursorY + lIdx * prepared.bodyLineH,
            text: ln,
            fontSize: bodyFontSize,
            fontWeight: 500,
            fill: '#1e293b',
          })
        );
      });
      cursorY += blk.length * prepared.bodyLineH + 10;
    });
  };

  // ============================================================================
  // LAYOUT 1: COMPARE-DUAL (2 wide side-by-side cards with central bridge arrow)
  // ============================================================================
  if (layout === 'compare-dual') {
    const nodes = normalizedNodes.slice(0, 2);
    const bridgeW = 56;
    const cardW = Math.floor((innerW - bridgeW) / 2); // 420
    const preps = nodes.map((n) => prepareCardContent(n, cardW, 21, 18, 2));
    const cardH = Math.max(290, ...preps.map((p) => p.neededH));
    const x1 = padX;
    const x2 = padX + cardW + bridgeW;

    drawCard({
      x: x1,
      y: contentTopY,
      w: cardW,
      h: cardH,
      node: nodes[0],
      palette: NODE_PALETTE[0],
      headingFontSize: 21,
      bodyFontSize: 18,
      prepared: preps[0],
    });
    drawCard({
      x: x2,
      y: contentTopY,
      w: cardW,
      h: cardH,
      node: nodes[1],
      palette: NODE_PALETTE[1],
      headingFontSize: 21,
      bodyFontSize: 18,
      prepared: preps[1],
    });

    // Bidirectional comparison bridge in center gap (never touches text!)
    const midY = contentTopY + Math.round(cardH / 2);
    graphicEls.push(
      `<line x1="${x1 + cardW + 8}" y1="${midY}" x2="${x2 - 8}" y2="${midY}" stroke="#1d4ed8" stroke-width="3.2" marker-start="url(#arrow-head)" marker-end="url(#arrow-head)" />`
    );
    contentBottomY = contentTopY + cardH;
  }

  // ============================================================================
  // LAYOUT 2: FLOW-STEPS (3 cards horizontally OR 4 cards in 2x2 numbered flow)
  // ============================================================================
  else if (layout === 'flow-steps' && normalizedNodes.length === 3) {
    const nodes = normalizedNodes.slice(0, 3);
    const arrowGap = 34;
    const cardW = Math.floor((innerW - arrowGap * 2) / 3); // 276
    const preps = nodes.map((n) => prepareCardContent(n, cardW, 19, 17, 2));
    const cardH = Math.max(300, ...preps.map((p) => p.neededH));

    nodes.forEach((node, idx) => {
      const x = padX + idx * (cardW + arrowGap);
      drawCard({
        x,
        y: contentTopY,
        w: cardW,
        h: cardH,
        node,
        palette: NODE_PALETTE[idx % NODE_PALETTE.length],
        headingFontSize: 19,
        bodyFontSize: 17,
        prepared: preps[idx],
      });
      if (idx < nodes.length - 1) {
        const midY = contentTopY + Math.round(cardH / 2);
        graphicEls.push(
          `<line x1="${x + cardW + 4}" y1="${midY}" x2="${x + cardW + arrowGap - 6}" y2="${midY}" stroke="#1d4ed8" stroke-width="3" marker-end="url(#arrow-head)" />`
        );
      }
    });
    contentBottomY = contentTopY + cardH;
  }

  // ============================================================================
  // LAYOUT 3: LAYERED-PILLARS (3–4 pillars resting on a strong foundation bar)
  // ============================================================================
  else if (layout === 'layered-pillars') {
    const nodes = normalizedNodes.slice(0, 3);
    const gap = 24;
    const cardW = Math.floor((innerW - gap * (nodes.length - 1)) / nodes.length);
    const preps = nodes.map((n) => prepareCardContent(n, cardW, 19, 17, 2));
    const cardH = Math.max(250, ...preps.map((p) => p.neededH));

    nodes.forEach((node, idx) => {
      const x = padX + idx * (cardW + gap);
      drawCard({
        x,
        y: contentTopY,
        w: cardW,
        h: cardH,
        node,
        palette: NODE_PALETTE[idx % NODE_PALETTE.length],
        headingFontSize: 19,
        bodyFontSize: 17,
        prepared: preps[idx],
      });
      // Vertical connector pillar down to foundation
      const cx = x + Math.round(cardW / 2);
      graphicEls.push(
        `<line x1="${cx}" y1="${contentTopY + cardH}" x2="${cx}" y2="${contentTopY + cardH + 22}" stroke="#1e3a8a" stroke-width="3" />`
      );
    });

    // Clean foundation bar at bottom
    const baseY = contentTopY + cardH + 22;
    const baseH = 66;
    const baseLabel =
      sanitizeDiagramPhrase(spec.foundationLabel || spec.centerLabel || '') ||
      'รากฐานและหลักการบูรณาการร่วมกัน';
    const baseLines = wrapThaiWordsCleanly(baseLabel, 44, 1);

    graphicEls.push(
      `<rect x="${padX}" y="${baseY}" width="${innerW}" height="${baseH}" fill="#1e3a8a" rx="12" />`
    );
    textEls.push(
      buildTextSvg({
        x: W / 2,
        y: baseY + 41,
        text: baseLines[0] || baseLabel,
        fontSize: 20,
        fontWeight: 700,
        fill: '#ffffff',
        anchor: 'middle',
      })
    );
    contentBottomY = baseY + baseH;
  }

  // ============================================================================
  // LAYOUT 4: CYCLE-4 (4 balanced cards in 2x2 clockwise cycle with arrows)
  // ============================================================================
  else if (layout === 'cycle-4') {
    const nodes = normalizedNodes.slice(0, 4);
    const colGap = 52;
    const rowGap = 44;
    const cardW = Math.floor((innerW - colGap) / 2); // 422
    const preps = nodes.map((n) => prepareCardContent(n, cardW, 20, 17, 2));
    const row1H = Math.max(185, preps[0].neededH, preps[1].neededH);
    const row2H = Math.max(185, preps[2]?.neededH || 185, preps[3]?.neededH || 185);

    const xLeft = padX;
    const xRight = padX + cardW + colGap;
    const yTop = contentTopY;
    const yBot = contentTopY + row1H + rowGap;

    // Clockwise placement: 1 (top-left) -> 2 (top-right) -> 3 (bottom-right) -> 4 (bottom-left) -> 1
    drawCard({
      x: xLeft,
      y: yTop,
      w: cardW,
      h: row1H,
      node: nodes[0],
      palette: NODE_PALETTE[0],
      headingFontSize: 20,
      bodyFontSize: 17,
      prepared: preps[0],
    });
    drawCard({
      x: xRight,
      y: yTop,
      w: cardW,
      h: row1H,
      node: nodes[1],
      palette: NODE_PALETTE[1],
      headingFontSize: 20,
      bodyFontSize: 17,
      prepared: preps[1],
    });
    if (nodes[2]) {
      drawCard({
        x: xRight,
        y: yBot,
        w: cardW,
        h: row2H,
        node: nodes[2],
        palette: NODE_PALETTE[2],
        headingFontSize: 20,
        bodyFontSize: 17,
        prepared: preps[2],
      });
    }
    if (nodes[3]) {
      drawCard({
        x: xLeft,
        y: yBot,
        w: cardW,
        h: row2H,
        node: nodes[3],
        palette: NODE_PALETTE[3],
        headingFontSize: 20,
        bodyFontSize: 17,
        prepared: preps[3],
      });
    }

    // 4 crisp cycle arrows cleanly inside the gutters (never crossing cards!)
    const topMidY = yTop + Math.round(row1H / 2);
    const botMidY = yBot + Math.round(row2H / 2);
    const leftMidX = xLeft + Math.round(cardW / 2);
    const rightMidX = xRight + Math.round(cardW / 2);

    graphicEls.push(
      // 1 -> 2 (left to right)
      `<line x1="${xLeft + cardW + 6}" y1="${topMidY}" x2="${xRight - 8}" y2="${topMidY}" stroke="#1d4ed8" stroke-width="3" marker-end="url(#arrow-head)" />`,
      // 2 -> 3 (top to bottom)
      `<line x1="${rightMidX}" y1="${yTop + row1H + 6}" x2="${rightMidX}" y2="${yBot - 8}" stroke="#059669" stroke-width="3" marker-end="url(#arrow-head-green)" />`,
      // 3 -> 4 (right to left)
      `<line x1="${xRight - 6}" y1="${botMidY}" x2="${xLeft + cardW + 8}" y2="${botMidY}" stroke="#0284c7" stroke-width="3" marker-end="url(#arrow-head)" />`,
      // 4 -> 1 (bottom to top)
      `<line x1="${leftMidX}" y1="${yBot - 6}" x2="${leftMidX}" y2="${yTop + row1H + 8}" stroke="#0d9488" stroke-width="3" marker-end="url(#arrow-head-green)" />`
    );

    contentBottomY = yBot + row2H;
  }

  // ============================================================================
  // LAYOUT 5 (DEFAULT): GRID-2X2 / 4-STEP FLOW (Spacious 2x2 Matrix with Flow Arrows)
  // ============================================================================
  else {
    const nodes = normalizedNodes.slice(0, 4);
    const colGap = 44;
    const rowGap = 36;
    const cardW = Math.floor((innerW - colGap) / 2); // 426
    const preps = nodes.map((n) => prepareCardContent(n, cardW, 20, 17, 2));
    const row1H = Math.max(185, preps[0].neededH, preps[1]?.neededH || 185);
    const row2H = Math.max(185, preps[2]?.neededH || 185, preps[3]?.neededH || 185);

    const xLeft = padX;
    const xRight = padX + cardW + colGap;
    const yTop = contentTopY;
    const yBot = contentTopY + row1H + rowGap;

    const positions = [
      { x: xLeft, y: yTop, h: row1H },
      { x: xRight, y: yTop, h: row1H },
      { x: xLeft, y: yBot, h: row2H },
      { x: xRight, y: yBot, h: row2H },
    ];

    nodes.forEach((node, idx) => {
      const pos = positions[idx];
      drawCard({
        x: pos.x,
        y: pos.y,
        w: cardW,
        h: pos.h,
        node,
        palette: NODE_PALETTE[idx % NODE_PALETTE.length],
        headingFontSize: 20,
        bodyFontSize: 17,
        prepared: preps[idx],
      });
    });

    // Subtle flow arrows for flow-steps (4-node) inside the clean gutters
    if (layout === 'flow-steps' && nodes.length >= 3) {
      const topMidY = yTop + Math.round(row1H / 2);
      const botMidY = yBot + Math.round(row2H / 2);
      graphicEls.push(
        `<line x1="${xLeft + cardW + 6}" y1="${topMidY}" x2="${xRight - 8}" y2="${topMidY}" stroke="#1d4ed8" stroke-width="3" marker-end="url(#arrow-head)" />`,
        `<line x1="${xLeft + cardW + 6}" y1="${botMidY}" x2="${xRight - 8}" y2="${botMidY}" stroke="#1d4ed8" stroke-width="3" marker-end="url(#arrow-head)" />`
      );
    }

    contentBottomY = yBot + row2H;
  }

  const totalH = Math.max(520, contentBottomY + 38);

  // Layer 1: Backdrop frame + top header bar (drawn FIRST)
  backdropEls.push(
    `<rect x="0" y="0" width="${W}" height="${totalH}" fill="#ffffff" rx="14" />`,
    `<rect x="18" y="18" width="${W - 36}" height="${totalH - 36}" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.8" rx="14" />`,
    `<rect x="18" y="18" width="${W - 36}" height="${headerH}" fill="url(#header-grad)" rx="14" />`,
    `<rect x="18" y="${18 + headerH - 18}" width="${W - 36}" height="18" fill="url(#header-grad)" />`
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${totalH}" width="${W}" height="${totalH}" role="img" aria-label="${escapeXml(cleanTitle)}">
  <defs>
    <linearGradient id="header-grad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#1e3a8a" />
      <stop offset="100%" stop-color="#0369a1" />
    </linearGradient>
    <filter id="card-shadow" x="-3%" y="-4%" width="106%" height="112%">
      <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#0f172a" flood-opacity="0.06" />
    </filter>
    <marker id="arrow-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#1d4ed8" />
    </marker>
    <marker id="arrow-head-green" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#059669" />
    </marker>
  </defs>
  <g id="layer-backdrop">
    ${backdropEls.join('\n    ')}
  </g>
  <g id="layer-graphics">
    ${graphicEls.join('\n    ')}
  </g>
  <g id="layer-text">
    ${textEls.join('\n    ')}
  </g>
</svg>`;
}
