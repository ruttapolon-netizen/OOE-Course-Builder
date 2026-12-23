/**
 * Multi-Layout Academic Studio Infographic SVG Renderer for Stage 5 Textbooks.
 *
 * All 6 layouts share one cohesive, publication-grade visual language inspired by
 * clean modern Thai academic infographics:
 * - Soft luminous light studio canvas (1400px wide, dynamic height, zero clipping)
 * - Bold centered Thai title + crisp subtitle at top
 * - Rounded white cards with subtle elevation shadow, solid colored header bars (pure white bold text),
 *   bold subheadings, and cleanly word-wrapped Thai/English bullets (Intl.Segmenter)
 * - Crisp teal flat-vector geometric icons & solid colored connector capsule badges
 * - Strict 3-layer SVG z-order (Backdrop -> Graphics -> Topmost Text)
 * - Zero DOM dependencies (100% Node 22 native ESM & Browser compatible)
 *
 * Supported Layouts:
 * 1. `hub-spoke`     — 4 corner cards around a dual-ring center focal hub (ecosystems, relationships, governance)
 * 2. `process-flow`  — 3–4 horizontal step cards with circular step progress track + outcome bar (workflows, procedures)
 * 3. `pillars-3`     — 3 architectural pillar cards supporting a top capstone banner over a solid foundation bar
 * 4. `compare-dual`  — 2 wide side-by-side comparison cards + center bridge medallion + synthesis banner (A vs B, Gap Analysis)
 * 5. `cycle-4`       — 4-stage clockwise continuous cycle in 2x2 quadrants around a compact cycle emblem (PDCA, loops)
 * 6. `layered-stack` — 3–4 full-width horizontal architecture tiers paired with a right-side integration spine (hierarchies)
 */

export type Stage5InfographicLayout =
  | 'hub-spoke'
  | 'process-flow'
  | 'pillars-3'
  | 'compare-dual'
  | 'cycle-4'
  | 'layered-stack';

export const ALL_STAGE5_INFOGRAPHIC_LAYOUTS: readonly Stage5InfographicLayout[] = [
  'hub-spoke',
  'process-flow',
  'pillars-3',
  'compare-dual',
  'cycle-4',
  'layered-stack',
];

export type Stage5InfographicIcon =
  | 'network-cube'
  | 'workflow'
  | 'shield'
  | 'chart'
  | 'globe'
  | 'book'
  | 'scale'
  | 'layers'
  | 'target'
  | 'gears';

export interface Stage5InfographicCard {
  /** Colored header text, e.g. "1. กฎหมายและกฎระเบียบบังคับ" */
  header: string;
  /** Bold subheading inside white card body, e.g. "Mandatory Regulations" */
  subHeading: string;
  /** 2 to 3 concise bullet points inside the card */
  bullets: string[];
  /** Short connector pill label (2-3 words, <= 16 chars), e.g. "ข้อบังคับพื้นฐาน" */
  connectorLabel: string;
  /** Arrow direction relative to center hub (used in hub-spoke): 'in' or 'out' */
  arrowDirection?: 'in' | 'out';
}

export interface Stage5InfographicSpec {
  /** Selected infographic layout; defaults cleanly to 'hub-spoke' if omitted */
  layout?: Stage5InfographicLayout;
  /** Clean Thai main heading (NEVER includes "ภาพที่ X.X" — placed centered below image) */
  title: string;
  /** Concise English or Thai academic subtitle right under the main heading */
  subtitle?: string;
  /** Focal concept / capstone / outcome / spine metadata */
  center: {
    /** Bold Thai title for center hub, capstone, outcome bar, or spine */
    title: string;
    /** Subtle English/Thai subtitle */
    subtitle?: string;
    /** Short highlight pill badge (2-3 words), e.g. "ประสิทธิภาพ & ความราบรื่น" */
    badge?: string;
    /** Crisp flat-vector geometric icon */
    icon?: Stage5InfographicIcon;
  };
  /** 2 to 4 balanced cards depending on layout */
  cards: Stage5InfographicCard[];
  /** Optional concise bottom takeaway / foundation bar text (used in pillars-3, compare-dual, process-flow) */
  footerSummary?: string;
}

interface CardPalette {
  headerFill: string;
  borderStroke: string;
  arrowStroke: string;
  pillFill: string;
  tintFill: string;
  arrowMarkerId: string;
}

const CARD_PALETTES: readonly CardPalette[] = [
  // 0: Deep Royal Blue
  {
    headerFill: '#1D4ED8',
    borderStroke: '#1D4ED8',
    arrowStroke: '#1E40AF',
    pillFill: '#1E40AF',
    tintFill: '#EFF6FF',
    arrowMarkerId: 's5-arrow-blue',
  },
  // 1: Ocean Sky Blue
  {
    headerFill: '#0284C7',
    borderStroke: '#0284C7',
    arrowStroke: '#0284C7',
    pillFill: '#0284C7',
    tintFill: '#F0F9FF',
    arrowMarkerId: 's5-arrow-sky',
  },
  // 2: Emerald Teal
  {
    headerFill: '#047857',
    borderStroke: '#047857',
    arrowStroke: '#047857',
    pillFill: '#047857',
    tintFill: '#ECFDF5',
    arrowMarkerId: 's5-arrow-emerald',
  },
  // 3: Deep Indigo
  {
    headerFill: '#3730A3',
    borderStroke: '#3730A3',
    arrowStroke: '#4338CA',
    pillFill: '#3730A3',
    tintFill: '#EEF2FF',
    arrowMarkerId: 's5-arrow-indigo',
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

function normalizeArabicDigits(str: string): string {
  const thai = '๐๑๒๓๔๕๖๗๘๙';
  return (str || '').replace(/[๐-๙]/g, (ch) => {
    const idx = thai.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

function cleanPhrase(raw: string | undefined): string {
  if (!raw) return '';
  return normalizeArabicDigits(raw)
    .replace(/\*\*/g, '')
    .replace(/^ภาพ(?:ประกอบ)?ที่\s*\d+(?:\.\d+)?\s*[:：\-–—]?\s*/i, '')
    .replace(/^(?:คำอธิบาย(?:ใต้)?ภาพ|คำบรรยาย(?:ใต้)?ภาพ|รายละเอียด(?:ประกอบ)?ภาพ|สาระสำคัญของภาพประกอบ)\s*[:：]\s*/i, '')
    .replace(/\s*\[[^\]]*\b(?:CLO|LO|SLO)\b[^\]]*\]/gi, '')
    .replace(/^[•\-–—*]+\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Estimates visual character width for Thai + English Kanit typography.
 * Ignores zero-width combining Thai vowels and tone marks so line wrapping is accurate.
 */
function measureVisualUnits(text: string): number {
  let units = 0;
  for (const ch of text) {
    if (/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(ch)) {
      continue;
    }
    if (ch === ' ') {
      units += 0.45;
    } else if (/[ilI1.,:;!|()[\]'"/]/.test(ch)) {
      units += 0.5;
    } else if (/[MW@%#&]/.test(ch)) {
      units += 1.2;
    } else if (/[A-Z]/.test(ch)) {
      units += 0.92;
    } else if (/[a-z0-9]/.test(ch)) {
      units += 0.78;
    } else if (/[\u0E00-\u0E7F]/.test(ch)) {
      units += 0.92;
    } else {
      units += 0.95;
    }
  }
  return units;
}

/**
 * Wraps Thai and English text cleanly at real word boundaries using Intl.Segmenter('th').
 */
export function wrapInfographicText(text: string, maxUnits: number, maxLines: number): string[] {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (measureVisualUnits(clean) <= maxUnits) return [clean];

  let tokens: string[] = [];
  try {
    const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
    for (const seg of segmenter.segment(clean)) {
      tokens.push(seg.segment);
    }
  } catch {
    tokens = clean.split(/(\s+)/);
  }

  const lines: string[] = [];
  let current = '';

  const pushCurrent = () => {
    const trimmed = current.trim();
    if (trimmed) lines.push(trimmed);
    current = '';
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!current && /^\s+$/.test(tok)) continue;

    const candidate = current + tok;
    if (measureVisualUnits(candidate.trim()) <= maxUnits) {
      current = candidate;
      continue;
    }

    if (current.trim()) {
      pushCurrent();
      if (lines.length >= maxLines) break;
      if (!/^\s+$/.test(tok)) {
        current = tok;
      }
    } else {
      const chars = Array.from(tok);
      let slice = '';
      for (const ch of chars) {
        const next = slice + ch;
        if (measureVisualUnits(next) > maxUnits && slice && !/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(ch)) {
          lines.push(slice.trim());
          if (lines.length >= maxLines) break;
          slice = ch;
        } else {
          slice = next;
        }
      }
      current = lines.length < maxLines ? slice : '';
      if (lines.length >= maxLines) break;
    }
  }

  if (current.trim() && lines.length < maxLines) {
    lines.push(current.trim());
  }

  if (lines.length > 0) {
    const lastIdx = lines.length - 1;
    let last = lines[lastIdx];
    if (measureVisualUnits(last) > maxUnits + 0.8) {
      const chars = Array.from(last);
      while (chars.length > 4 && measureVisualUnits(chars.join('') + '…') > maxUnits) {
        chars.pop();
        while (chars.length > 4 && /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(chars[chars.length - 1])) {
          chars.pop();
        }
      }
      last = `${chars.join('').trim()}…`;
      lines[lastIdx] = last;
    }
  }

  return lines.slice(0, maxLines);
}

/**
 * Selects a semantically fitting, visually diverse layout for a Stage 5 figure,
 * avoiding layouts already used by neighboring figures or the previous layout on regenerate.
 */
export function pickDiverseStage5Layout(
  title: string,
  caption: string = '',
  figureIndex: number = 0,
  avoidLayouts: readonly string[] = []
): Stage5InfographicLayout {
  const combined = `${title || ''} ${caption || ''}`.toLowerCase();
  const avoidSet = new Set(avoidLayouts.map((s) => s.toLowerCase()));

  const scores: Record<Stage5InfographicLayout, number> = {
    'process-flow': 0,
    'pillars-3': 0,
    'compare-dual': 0,
    'cycle-4': 0,
    'layered-stack': 0,
    'hub-spoke': 0,
  };

  if (/(?:เปรียบเทียบ|ความแตกต่าง|เทียบกับ|ช่องว่าง|ข้อดี|ข้อเสีย|vs\b|versus|compare|comparison|gap\s*analysis|as-is|to-be|บังคับ.*สมัครใจ)/i.test(combined)) {
    scores['compare-dual'] += 5;
  }
  if (/(?:วงจร|วัฏจักร|ต่อเนื่อง|ย้อนกลับ|pdca|cycle|loop|continuous|feedback|บริหารความเสี่ยง|ตรวจสอบ.*ปรับปรุง)/i.test(combined)) {
    scores['cycle-4'] += 5;
  }
  if (/(?:กระบวนการ|ขั้นตอน|ลำดับ|เวิร์กโฟลว์|เส้นทาง|การดำเนินงาน|จุดควบคุม|ปฏิบัติการ|process|workflow|step|pipeline|stage|operation|flow)/i.test(combined)) {
    scores['process-flow'] += 5;
  }
  if (/(?:ลำดับชั้น|ระดับ|สถาปัตยกรรม|ชั้น|ยุทธศาสตร์|กลยุทธ์|ชั้นบังคับ|layer|tier|hierarchy|architecture|stack|pyramid|level)/i.test(combined)) {
    scores['layered-stack'] += 5;
  }
  if (/(?:เสาหลัก|รากฐาน|3\s*(?:ประการ|ด้าน|มิติ|องค์ประกอบ|เสา)|esg|pillar|foundation|core\s*components|triad|หลักการสำคัญ)/i.test(combined)) {
    scores['pillars-3'] += 5;
  }
  if (/(?:ความสัมพันธ์|ระบบนิเวศ|แกนกลาง|การกำกับดูแล|บูรณาการ|โครงสร้าง.*และ|relationship|ecosystem|governance|hub|framework)/i.test(combined)) {
    scores['hub-spoke'] += 4;
  }

  // Deterministic variety rotation order starting from figureIndex so even generic titles vary cleanly
  const rotationOrder: Stage5InfographicLayout[] = [
    'process-flow',
    'pillars-3',
    'layered-stack',
    'compare-dual',
    'cycle-4',
    'hub-spoke',
  ];
  const offset = ((figureIndex % rotationOrder.length) + rotationOrder.length) % rotationOrder.length;
  const rotated = [...rotationOrder.slice(offset), ...rotationOrder.slice(0, offset)];

  // Sort by semantic score desc, breaking ties by rotated diverse order
  const ranked = [...rotated].sort((a, b) => scores[b] - scores[a]);

  const nonAvoided = ranked.find((l) => !avoidSet.has(l));
  return nonAvoided || ranked[0];
}

/**
 * Renders crisp teal flat-vector geometric icon centered at (cx, cy), fitting within ~60x60 at scale=1.
 */
function renderCenterIconSvg(icon: Stage5InfographicIcon, cx: number, cy: number, scale: number = 1): string {
  const stroke = '#0F766E';
  const fillLight = '#CCFBF1';
  const accent = '#0D9488';
  const tf = scale === 1 ? `translate(${cx}, ${cy})` : `translate(${cx}, ${cy}) scale(${scale})`;

  switch (icon) {
    case 'network-cube':
      return `<g transform="${tf}">
        <line x1="0" y1="-26" x2="0" y2="-13" stroke="${stroke}" stroke-width="2.2" />
        <line x1="-22" y1="-13" x2="-12" y2="-7" stroke="${stroke}" stroke-width="2.2" />
        <line x1="22" y1="-13" x2="12" y2="-7" stroke="${stroke}" stroke-width="2.2" />
        <line x1="-22" y1="13" x2="-12" y2="7" stroke="${stroke}" stroke-width="2.2" />
        <line x1="22" y1="13" x2="12" y2="7" stroke="${stroke}" stroke-width="2.2" />
        <line x1="0" y1="26" x2="0" y2="14" stroke="${stroke}" stroke-width="2.2" />
        <line x1="-22" y1="-13" x2="-22" y2="13" stroke="${stroke}" stroke-width="2" />
        <line x1="22" y1="-13" x2="22" y2="13" stroke="${stroke}" stroke-width="2" />
        <line x1="-22" y1="-13" x2="0" y2="-26" stroke="${stroke}" stroke-width="2" />
        <line x1="22" y1="-13" x2="0" y2="-26" stroke="${stroke}" stroke-width="2" />
        <line x1="-22" y1="13" x2="0" y2="26" stroke="${stroke}" stroke-width="2" />
        <line x1="22" y1="13" x2="0" y2="26" stroke="${stroke}" stroke-width="2" />
        <polygon points="0,-13 12,-6 0,1 -12,-6" fill="${fillLight}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round" />
        <polygon points="-12,-6 0,1 0,14 -12,7" fill="#99F6E4" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round" />
        <polygon points="12,-6 0,1 0,14 12,7" fill="#5EEAD4" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round" />
        <circle cx="0" cy="-26" r="4.5" fill="${fillLight}" stroke="${stroke}" stroke-width="2" />
        <circle cx="22" cy="-13" r="4.5" fill="${fillLight}" stroke="${stroke}" stroke-width="2" />
        <circle cx="22" cy="13" r="4.5" fill="${fillLight}" stroke="${stroke}" stroke-width="2" />
        <circle cx="0" cy="26" r="4.5" fill="${fillLight}" stroke="${stroke}" stroke-width="2" />
        <circle cx="-22" cy="13" r="4.5" fill="${fillLight}" stroke="${stroke}" stroke-width="2" />
        <circle cx="-22" cy="-13" r="4.5" fill="${fillLight}" stroke="${stroke}" stroke-width="2" />
      </g>`;

    case 'shield':
      return `<g transform="${tf}">
        <path d="M 0,-26 L 22,-17 L 22,0 C 22,14 12,23 0,28 C -12,23 -22,14 -22,0 L -22,-17 Z" fill="${fillLight}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round" />
        <path d="M -9,1 L -2,8 L 11,-7" fill="none" stroke="${stroke}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
      </g>`;

    case 'chart':
      return `<g transform="${tf}">
        <rect x="-22" y="4" width="10" height="18" rx="2.5" fill="#99F6E4" stroke="${stroke}" stroke-width="2.2" />
        <rect x="-5" y="-6" width="10" height="28" rx="2.5" fill="#5EEAD4" stroke="${stroke}" stroke-width="2.2" />
        <rect x="12" y="-18" width="10" height="40" rx="2.5" fill="${fillLight}" stroke="${stroke}" stroke-width="2.2" />
        <path d="M -22,-4 L -4,-15 L 18,-25" fill="none" stroke="${accent}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
        <circle cx="18" cy="-25" r="3.5" fill="${stroke}" />
      </g>`;

    case 'globe':
      return `<g transform="${tf}">
        <circle cx="0" cy="0" r="24" fill="${fillLight}" stroke="${stroke}" stroke-width="2.4" />
        <ellipse cx="0" cy="0" rx="11" ry="24" fill="none" stroke="${stroke}" stroke-width="2" />
        <line x1="-24" y1="0" x2="24" y2="0" stroke="${stroke}" stroke-width="2" />
        <path d="M -20,-12 Q 0,-7 20,-12" fill="none" stroke="${stroke}" stroke-width="1.8" />
        <path d="M -20,12 Q 0,7 20,12" fill="none" stroke="${stroke}" stroke-width="1.8" />
      </g>`;

    case 'scale':
      return `<g transform="${tf}">
        <line x1="0" y1="-22" x2="0" y2="22" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round" />
        <line x1="-14" y1="22" x2="14" y2="22" stroke="${stroke}" stroke-width="2.8" stroke-linecap="round" />
        <line x1="-22" y1="-12" x2="22" y2="-12" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round" />
        <path d="M -22,-12 L -28,4 L -16,4 Z" fill="${fillLight}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" />
        <path d="M 22,-12 L 16,4 L 28,4 Z" fill="${fillLight}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" />
        <circle cx="0" cy="-12" r="4" fill="${accent}" />
      </g>`;

    case 'layers':
      return `<g transform="${tf}">
        <polygon points="0,-24 24,-12 0,0 -24,-12" fill="${fillLight}" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round" />
        <polyline points="-24,0 0,12 24,0" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
        <polyline points="-24,12 0,24 24,12" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
      </g>`;

    case 'target':
      return `<g transform="${tf}">
        <circle cx="0" cy="0" r="24" fill="${fillLight}" stroke="${stroke}" stroke-width="2.4" />
        <circle cx="0" cy="0" r="14" fill="#FFFFFF" stroke="${stroke}" stroke-width="2.4" />
        <circle cx="0" cy="0" r="5.5" fill="${accent}" />
      </g>`;

    case 'book':
      return `<g transform="${tf}">
        <path d="M 0,-16 C -8,-21 -18,-21 -24,-17 L -24,17 C -18,13 -8,13 0,18 Z" fill="${fillLight}" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round" />
        <path d="M 0,-16 C 8,-21 18,-21 24,-17 L 24,17 C 18,13 8,13 0,18 Z" fill="#99F6E4" stroke="${stroke}" stroke-width="2.3" stroke-linejoin="round" />
      </g>`;

    case 'gears':
      return `<g transform="${tf}">
        <circle cx="-6" cy="4" r="14" fill="${fillLight}" stroke="${stroke}" stroke-width="2.4" />
        <circle cx="-6" cy="4" r="5.5" fill="#FFFFFF" stroke="${stroke}" stroke-width="2.2" />
        <circle cx="14" cy="-12" r="9.5" fill="#99F6E4" stroke="${stroke}" stroke-width="2.2" />
        <circle cx="14" cy="-12" r="3.5" fill="#FFFFFF" stroke="${stroke}" stroke-width="2" />
      </g>`;

    case 'workflow':
    default:
      return `<g transform="${tf}">
        <rect x="-24" y="-20" width="18" height="14" rx="4" fill="${fillLight}" stroke="${stroke}" stroke-width="2.2" />
        <rect x="6" y="-20" width="18" height="14" rx="4" fill="#99F6E4" stroke="${stroke}" stroke-width="2.2" />
        <rect x="-9" y="8" width="18" height="14" rx="4" fill="#5EEAD4" stroke="${stroke}" stroke-width="2.2" />
        <line x1="-6" y1="-13" x2="6" y2="-13" stroke="${stroke}" stroke-width="2.2" />
        <line x1="-15" y1="-6" x2="-4" y2="8" stroke="${stroke}" stroke-width="2.2" />
        <line x1="15" y1="-6" x2="4" y2="8" stroke="${stroke}" stroke-width="2.2" />
      </g>`;
  }
}

function buildTopRoundedRectPath(x: number, y: number, w: number, h: number, r: number): string {
  return `M ${x + r},${y} H ${x + w - r} A ${r},${r} 0 0 1 ${x + w},${y + r} V ${y + h} H ${x} V ${y + r} A ${r},${r} 0 0 1 ${x + r},${y} Z`;
}

function buildLeftRoundedRectPath(x: number, y: number, w: number, h: number, r: number): string {
  return `M ${x + r},${y} H ${x + w} V ${y + h} H ${x + r} A ${r},${r} 0 0 1 ${x},${y + h - r} V ${y + r} A ${r},${r} 0 0 1 ${x + r},${y} Z`;
}

const DEFAULT_FALLBACK_CARDS: readonly Stage5InfographicCard[] = [
  {
    header: '1. หลักการและกรอบแนวคิด',
    subHeading: 'Core Principles',
    bullets: ['นิยามและขอบเขตสำคัญ', 'มาตรฐานและข้อกำหนดพื้นฐาน', 'โครงสร้างการกำกับดูแล'],
    connectorLabel: 'รากฐานหลัก',
    arrowDirection: 'in',
  },
  {
    header: '2. มาตรฐานและการยกระดับ',
    subHeading: 'Standards & Quality',
    bullets: ['ระบบบริหารคุณภาพสากล', 'มาตรฐานความปลอดภัยและตรวจสอบ', 'กรอบการพัฒนาอย่างยั่งยืน'],
    connectorLabel: 'ยกระดับคุณภาพ',
    arrowDirection: 'in',
  },
  {
    header: '3. แนวปฏิบัติและการประยุกต์',
    subHeading: 'Operational Practices',
    bullets: ['กระบวนการทำงานเชิงระบบ', 'ธรรมาภิบาลและความโปร่งใส', 'การควบคุมความเสี่ยงหน้างาน'],
    connectorLabel: 'สร้างมาตรฐาน',
    arrowDirection: 'in',
  },
  {
    header: '4. ผลลัพธ์และคุณค่าที่ยั่งยืน',
    subHeading: 'Strategic Impact',
    bullets: ['ลดความเสี่ยงและต้นทุนแฝง', 'เพิ่มความรวดเร็วและแม่นยำ', 'สร้างความน่าเชื่อถือในระดับสากล'],
    connectorLabel: 'ส่งผลต่อ',
    arrowDirection: 'out',
  },
];

function normalizeCards(rawCards: Stage5InfographicCard[] | undefined, count: number): Stage5InfographicCard[] {
  const source = Array.isArray(rawCards) ? rawCards.filter((c) => c && (c.header || c.subHeading)) : [];
  return Array.from({ length: count }, (_, idx) => {
    const fallback = DEFAULT_FALLBACK_CARDS[idx % DEFAULT_FALLBACK_CARDS.length];
    const raw = source[idx] || fallback;
    const cleanBullets = (Array.isArray(raw.bullets) ? raw.bullets : [])
      .map((b) => cleanPhrase(b))
      .filter(Boolean)
      .slice(0, 3);
    const defaultDir: 'in' | 'out' = idx === count - 1 ? 'out' : 'in';
    return {
      header: cleanPhrase(raw.header) || fallback.header,
      subHeading: cleanPhrase(raw.subHeading) || '',
      bullets: cleanBullets.length > 0 ? cleanBullets : fallback.bullets,
      connectorLabel: cleanPhrase(raw.connectorLabel) || fallback.connectorLabel,
      arrowDirection: raw.arrowDirection === 'out' || raw.arrowDirection === 'in' ? raw.arrowDirection : defaultDir,
    };
  });
}

interface HeaderBlockMetrics {
  cleanTitle: string;
  cleanSubtitle: string;
  contentTopY: number;
}

function renderCanvasHeader(
  W: number,
  spec: Stage5InfographicSpec,
  textEls: string[]
): HeaderBlockMetrics {
  const cx = W / 2;
  const cleanTitle = cleanPhrase(spec.title) || 'โครงสร้างแนวคิดและองค์ประกอบหลัก';
  const cleanSubtitle = cleanPhrase(spec.subtitle);
  const titleLines = wrapInfographicText(cleanTitle, 52, 2);
  const titleFontSize = titleLines.length > 1 ? 30 : 34;

  const titleStartY = titleLines.length > 1 ? 54 : 66;
  const subtitleY = titleLines.length > 1 ? 124 : 104;
  const contentTopY = cleanSubtitle
    ? titleLines.length > 1
      ? 156
      : 142
    : titleLines.length > 1
      ? 136
      : 118;

  titleLines.forEach((line, idx) => {
    textEls.push(
      `<text x="${cx}" y="${titleStartY + idx * 38}" text-anchor="middle" fill="#0F172A" font-family="Kanit, sans-serif" font-size="${titleFontSize}" font-weight="700">${escapeXml(line)}</text>`
    );
  });

  if (cleanSubtitle) {
    const subLines = wrapInfographicText(cleanSubtitle, 76, 1);
    textEls.push(
      `<text x="${cx}" y="${subtitleY}" text-anchor="middle" fill="#475569" font-family="Kanit, sans-serif" font-size="19" font-weight="400">${escapeXml(subLines[0] || '')}</text>`
    );
  }

  return { cleanTitle, cleanSubtitle, contentTopY };
}

function renderConnectorPill(
  cx: number,
  cy: number,
  label: string,
  fill: string,
  maxUnits: number,
  minW: number,
  maxW: number,
  graphicEls: string[],
  textEls: string[],
  fontSize: number = 15.5
): { w: number; h: number } {
  const pillLabel = wrapInfographicText(label, maxUnits, 1)[0] || label;
  const labelUnits = measureVisualUnits(pillLabel);
  const pillW = Math.max(minW, Math.min(maxW, Math.round(labelUnits * (fontSize * 0.68) + 28)));
  const pillH = 34;
  const pillLeft = Math.round(cx - pillW / 2);
  const pillTop = Math.round(cy - pillH / 2);

  graphicEls.push(
    `<rect x="${pillLeft}" y="${pillTop}" width="${pillW}" height="${pillH}" rx="17" fill="${fill}" filter="url(#s5-pill-shadow)" />`
  );
  textEls.push(
    `<text x="${Math.round(cx)}" y="${Math.round(cy + 5.5)}" text-anchor="middle" fill="#FFFFFF" font-family="Kanit, sans-serif" font-size="${fontSize}" font-weight="600">${escapeXml(pillLabel)}</text>`
  );
  return { w: pillW, h: pillH };
}

interface StandardCardLayout {
  card: Stage5InfographicCard;
  headerLines: string[];
  headerFontSize: number;
  subHeadingLines: string[];
  wrappedBullets: string[][];
  requiredH: number;
  headerH: number;
}

function measureStandardCard(
  card: Stage5InfographicCard,
  cardW: number,
  minH: number = 224,
  bulletFontSize: number = 16.5
): StandardCardLayout {
  const innerW = cardW - 44;
  const headerMaxUnits = Math.max(16, Math.floor(innerW / 11.4));
  const headerUnits = measureVisualUnits(card.header);
  const headerFontSize =
    headerUnits > headerMaxUnits * 0.92 ? 17 : headerUnits > headerMaxUnits * 0.78 ? 18.5 : 19.5;
  const headerLines = wrapInfographicText(card.header, Math.floor(innerW / (headerFontSize * 0.56)), 1);
  const subMaxUnits = Math.max(18, Math.floor(innerW / 10.6));
  const subHeadingLines = card.subHeading ? wrapInfographicText(card.subHeading, subMaxUnits, 1) : [];
  const bulletMaxUnits = Math.max(17, Math.floor((innerW - 22) / (bulletFontSize * 0.62)));
  const wrappedBullets = card.bullets.map((b) => wrapInfographicText(b, bulletMaxUnits, 2));

  const headerH = 54;
  const lineH = Math.round(bulletFontSize * 1.5);
  let bodyH = 22;
  if (subHeadingLines.length > 0) {
    bodyH += 34;
  }
  for (const bLines of wrappedBullets) {
    bodyH += bLines.length * lineH + 11;
  }
  bodyH += 14;

  return {
    card,
    headerLines,
    headerFontSize,
    subHeadingLines,
    wrappedBullets,
    requiredH: Math.max(minH, headerH + bodyH),
    headerH,
  };
}

function drawStandardCard(
  m: StandardCardLayout,
  x: number,
  y: number,
  w: number,
  h: number,
  pal: CardPalette,
  graphicEls: string[],
  textEls: string[],
  bulletFontSize: number = 16.5
): void {
  const radius = 16;
  const lineH = Math.round(bulletFontSize * 1.5);

  graphicEls.push(
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="#FFFFFF" stroke="${pal.borderStroke}" stroke-width="2.2" filter="url(#s5-card-shadow)" />`,
    `<path d="${buildTopRoundedRectPath(x, y, w, m.headerH, radius)}" fill="${pal.headerFill}" />`
  );

  textEls.push(
    `<text x="${x + 22}" y="${y + 34}" fill="#FFFFFF" font-family="Kanit, sans-serif" font-size="${m.headerFontSize}" font-weight="700">${escapeXml(m.headerLines[0] || '')}</text>`
  );

  let cursorY = y + m.headerH + 34;

  if (m.subHeadingLines.length > 0) {
    textEls.push(
      `<text x="${x + 22}" y="${cursorY}" fill="#0F172A" font-family="Kanit, sans-serif" font-size="18" font-weight="700">${escapeXml(m.subHeadingLines[0])}</text>`
    );
    cursorY += 32;
  }

  m.wrappedBullets.forEach((bLines) => {
    graphicEls.push(`<circle cx="${x + 28}" cy="${cursorY - 5}" r="3.4" fill="${pal.headerFill}" />`);
    bLines.forEach((ln, lIdx) => {
      textEls.push(
        `<text x="${x + 42}" y="${cursorY + lIdx * lineH}" fill="#1E293B" font-family="Kanit, sans-serif" font-size="${bulletFontSize}" font-weight="400">${escapeXml(ln)}</text>`
      );
    });
    cursorY += bLines.length * lineH + 11;
  });
}

function assembleSvgDocument(
  layout: Stage5InfographicLayout,
  W: number,
  totalH: number,
  cleanTitle: string,
  backdropEls: string[],
  graphicEls: string[],
  textEls: string[]
): string {
  backdropEls.unshift(
    `<rect x="0" y="0" width="${W}" height="${totalH}" rx="18" fill="url(#s5-studio-bg)" />`,
    `<rect x="1" y="1" width="${W - 2}" height="${totalH - 2}" rx="18" fill="none" stroke="#E2E8F0" stroke-width="1.5" />`
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" data-stage5-infographic="${layout}" viewBox="0 0 ${W} ${totalH}" width="${W}" height="${totalH}" role="img" aria-label="${escapeXml(cleanTitle)}">
  <defs>
    <radialGradient id="s5-studio-bg" cx="50%" cy="44%" r="68%">
      <stop offset="0%" stop-color="#FFFFFF" />
      <stop offset="70%" stop-color="#F8FAFC" />
      <stop offset="100%" stop-color="#EDF4FA" />
    </radialGradient>
    <radialGradient id="s5-hub-inner-bg" cx="50%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#FFFFFF" />
      <stop offset="100%" stop-color="#F2FBF8" />
    </radialGradient>
    <linearGradient id="s5-center-ring-grad" x1="0%" y1="15%" x2="100%" y2="85%">
      <stop offset="0%" stop-color="#10B981" />
      <stop offset="52%" stop-color="#0D9488" />
      <stop offset="100%" stop-color="#0284C7" />
    </linearGradient>
    <linearGradient id="s5-banner-grad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#0F172A" />
      <stop offset="55%" stop-color="#1E3A8A" />
      <stop offset="100%" stop-color="#0F766E" />
    </linearGradient>
    <linearGradient id="s5-out-arrow-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#99F6E4" />
      <stop offset="48%" stop-color="#3730A3" />
      <stop offset="100%" stop-color="#4338CA" />
    </linearGradient>
    <filter id="s5-card-shadow" x="-6%" y="-6%" width="112%" height="118%">
      <feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#0F172A" flood-opacity="0.08" />
    </filter>
    <filter id="s5-hub-shadow" x="-12%" y="-12%" width="124%" height="128%">
      <feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#0F766E" flood-opacity="0.14" />
    </filter>
    <filter id="s5-pill-shadow" x="-10%" y="-15%" width="120%" height="140%">
      <feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#0F172A" flood-opacity="0.16" />
    </filter>
    <marker id="s5-arrow-blue" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="6.5" markerHeight="6.5" orient="auto">
      <path d="M 1 1.5 L 11 6 L 1 10.5 L 3.4 6 Z" fill="#1E40AF" />
    </marker>
    <marker id="s5-arrow-sky" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="6.5" markerHeight="6.5" orient="auto">
      <path d="M 1 1.5 L 11 6 L 1 10.5 L 3.4 6 Z" fill="#0284C7" />
    </marker>
    <marker id="s5-arrow-emerald" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="6.5" markerHeight="6.5" orient="auto">
      <path d="M 1 1.5 L 11 6 L 1 10.5 L 3.4 6 Z" fill="#047857" />
    </marker>
    <marker id="s5-arrow-indigo" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="6.5" markerHeight="6.5" orient="auto">
      <path d="M 1 1.5 L 11 6 L 1 10.5 L 3.4 6 Z" fill="#4338CA" />
    </marker>
    <marker id="s5-arrow-teal" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="6.5" markerHeight="6.5" orient="auto">
      <path d="M 1 1.5 L 11 6 L 1 10.5 L 3.4 6 Z" fill="#0D9488" />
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

// ============================================================================
// LAYOUT 1: HUB-AND-SPOKE (4 Corner Cards Around Dual-Ring Center Hub)
// ============================================================================
function renderHubSpokeLayout(spec: Stage5InfographicSpec): string {
  const W = 1400;
  const sideMargin = 46;
  const cardW = 376;
  const leftCardX = sideMargin;
  const rightCardX = W - sideMargin - cardW;

  const backdropEls: string[] = [];
  const graphicEls: string[] = [];
  const textEls: string[] = [];

  const { cleanTitle, contentTopY: topRowY } = renderCanvasHeader(W, spec, textEls);
  const cards = normalizeCards(spec.cards, 4);
  const measured = cards.map((card) => measureStandardCard(card, cardW, 228, 16.5));

  const topRowH = Math.max(measured[0].requiredH, measured[1].requiredH);
  const bottomRowH = Math.max(measured[2].requiredH, measured[3].requiredH);
  const rowGap = 114;
  const bottomRowY = topRowY + topRowH + rowGap;
  const totalH = bottomRowY + bottomRowH + 46;

  const cx = W / 2;
  const cy = Math.round(topRowY + topRowH + rowGap / 2);
  const innerCircleR = 136;
  const mainRingR = 145;
  const outerRingR = 166;

  const centerTitle = cleanPhrase(spec.center?.title) || cleanTitle;
  const centerSubtitle = cleanPhrase(spec.center?.subtitle);
  const centerBadge = cleanPhrase(spec.center?.badge);
  const centerIcon: Stage5InfographicIcon = spec.center?.icon || 'network-cube';

  const centerTitleLines = wrapInfographicText(centerTitle, 17.5, 2);
  const centerSubLines = centerSubtitle ? wrapInfographicText(centerSubtitle, 23, 1) : [];
  const centerBadgeClean = centerBadge ? wrapInfographicText(centerBadge, 21, 1)[0] || '' : '';

  const connectorConfigs = [
    {
      cardX: leftCardX + cardW,
      cardY: topRowY + Math.min(108, Math.round(topRowH * 0.44)),
      ringX: cx - 122,
      ringY: cy - 118,
      ctrlX: 522,
      ctrlY: topRowY + Math.min(108, Math.round(topRowH * 0.44)),
      pillX: 506,
      pillY: topRowY + Math.min(112, Math.round(topRowH * 0.46)),
    },
    {
      cardX: rightCardX,
      cardY: topRowY + Math.min(108, Math.round(topRowH * 0.44)),
      ringX: cx + 122,
      ringY: cy - 118,
      ctrlX: 878,
      ctrlY: topRowY + Math.min(108, Math.round(topRowH * 0.44)),
      pillX: 894,
      pillY: topRowY + Math.min(112, Math.round(topRowH * 0.46)),
    },
    {
      cardX: leftCardX + cardW,
      cardY: bottomRowY + Math.min(130, Math.round(bottomRowH * 0.54)),
      ringX: cx - 122,
      ringY: cy + 118,
      ctrlX: 522,
      ctrlY: bottomRowY + Math.min(130, Math.round(bottomRowH * 0.54)),
      pillX: 506,
      pillY: bottomRowY + Math.min(126, Math.round(bottomRowH * 0.52)),
    },
    {
      cardX: rightCardX,
      cardY: bottomRowY + Math.min(130, Math.round(bottomRowH * 0.54)),
      ringX: cx + 122,
      ringY: cy + 118,
      ctrlX: 878,
      ctrlY: bottomRowY + Math.min(130, Math.round(bottomRowH * 0.54)),
      pillX: 894,
      pillY: bottomRowY + Math.min(126, Math.round(bottomRowH * 0.52)),
    },
  ];

  connectorConfigs.forEach((cfg, idx) => {
    const pal = CARD_PALETTES[idx];
    const card = cards[idx];
    const isOut = card.arrowDirection === 'out';
    const isLeft = idx === 0 || idx === 2;
    const cardEdgeX = isLeft ? cfg.cardX + 2 : cfg.cardX - 2;
    const cardTipX = isLeft ? cfg.cardX + 10 : cfg.cardX - 10;
    const ringEdgeX = isLeft ? cfg.ringX - 6 : cfg.ringX + 6;
    const ringEdgeY = idx < 2 ? cfg.ringY - 6 : cfg.ringY + 6;

    const pathD = isOut
      ? `M ${ringEdgeX},${ringEdgeY} Q ${cfg.ctrlX},${cfg.ctrlY} ${cardTipX},${cfg.cardY}`
      : `M ${cardEdgeX},${cfg.cardY} Q ${cfg.ctrlX},${cfg.ctrlY} ${ringEdgeX},${ringEdgeY}`;

    const strokeAttr = isOut && idx === 3 ? 'url(#s5-out-arrow-grad)' : pal.arrowStroke;
    graphicEls.push(
      `<path d="${pathD}" fill="none" stroke="${strokeAttr}" stroke-width="6.5" stroke-linecap="round" marker-end="url(#${pal.arrowMarkerId})" />`
    );

    const pillLabel = wrapInfographicText(card.connectorLabel, 13, 1)[0] || card.connectorLabel;
    const estPillW = Math.max(98, Math.min(146, Math.round(measureVisualUnits(pillLabel) * 11 + 26)));
    const adjustedPillX =
      isOut && !isLeft ? Math.min(cfg.pillX - 14, cfg.cardX - estPillW / 2 - 24) : cfg.pillX;
    renderConnectorPill(adjustedPillX, cfg.pillY, pillLabel, pal.pillFill, 13, 98, 146, graphicEls, textEls, 16);
  });

  graphicEls.push(
    `<circle cx="${cx}" cy="${cy}" r="${outerRingR}" fill="none" stroke="url(#s5-center-ring-grad)" stroke-width="3" opacity="0.72" />`,
    `<circle cx="${cx}" cy="${cy}" r="${mainRingR}" fill="#FFFFFF" filter="url(#s5-hub-shadow)" />`,
    `<circle cx="${cx}" cy="${cy}" r="${mainRingR}" fill="none" stroke="url(#s5-center-ring-grad)" stroke-width="11" />`,
    `<circle cx="${cx}" cy="${cy}" r="${innerCircleR}" fill="url(#s5-hub-inner-bg)" />`,
    renderCenterIconSvg(centerIcon, cx, cy - 58)
  );

  const hubTitleBaseY = centerTitleLines.length > 1 ? cy + 8 : cy + 16;
  centerTitleLines.forEach((line, idx) => {
    textEls.push(
      `<text x="${cx}" y="${hubTitleBaseY + idx * 28}" text-anchor="middle" fill="#064E3B" font-family="Kanit, sans-serif" font-size="${centerTitleLines.length > 1 ? 20.5 : 22.5}" font-weight="700">${escapeXml(line)}</text>`
    );
  });

  const hubSubY = centerTitleLines.length > 1 ? cy + 56 : cy + 44;
  if (centerSubLines.length > 0) {
    textEls.push(
      `<text x="${cx}" y="${hubSubY}" text-anchor="middle" fill="#475569" font-family="Kanit, sans-serif" font-size="15" font-weight="400">${escapeXml(centerSubLines[0])}</text>`
    );
  }

  if (centerBadgeClean) {
    const badgeY = centerSubLines.length > 0 ? hubSubY + 26 : hubSubY + 12;
    const badgeW = Math.max(124, Math.min(206, Math.round(measureVisualUnits(centerBadgeClean) * 10 + 28)));
    graphicEls.push(
      `<rect x="${Math.round(cx - badgeW / 2)}" y="${badgeY - 20}" width="${badgeW}" height="30" rx="15" fill="#E6F7F2" stroke="#99F6E4" stroke-width="1" />`
    );
    textEls.push(
      `<text x="${cx}" y="${badgeY}" text-anchor="middle" fill="#065F46" font-family="Kanit, sans-serif" font-size="15" font-weight="600">${escapeXml(centerBadgeClean)}</text>`
    );
  }

  const cardCoords = [
    { x: leftCardX, y: topRowY, h: topRowH },
    { x: rightCardX, y: topRowY, h: topRowH },
    { x: leftCardX, y: bottomRowY, h: bottomRowH },
    { x: rightCardX, y: bottomRowY, h: bottomRowH },
  ];
  measured.forEach((m, idx) => {
    drawStandardCard(m, cardCoords[idx].x, cardCoords[idx].y, cardW, cardCoords[idx].h, CARD_PALETTES[idx], graphicEls, textEls, 16.5);
  });

  return assembleSvgDocument('hub-spoke', W, totalH, cleanTitle, backdropEls, graphicEls, textEls);
}

// ============================================================================
// LAYOUT 2: PROCESS-FLOW (3-4 Horizontal Step Cards + Step Track + Outcome Bar)
// ============================================================================
function renderProcessFlowLayout(spec: Stage5InfographicSpec): string {
  const W = 1400;
  const backdropEls: string[] = [];
  const graphicEls: string[] = [];
  const textEls: string[] = [];

  const { cleanTitle, contentTopY } = renderCanvasHeader(W, spec, textEls);
  const rawCount = Array.isArray(spec.cards) ? spec.cards.filter((c) => c && c.header).length : 4;
  const stepCount = rawCount === 3 ? 3 : 4;
  const cards = normalizeCards(spec.cards, stepCount);

  const sideMargin = stepCount === 3 ? 52 : 38;
  const cardGap = stepCount === 3 ? 64 : 38;
  const cardW = Math.floor((W - sideMargin * 2 - cardGap * (stepCount - 1)) / stepCount);
  const bulletFontSize = stepCount === 3 ? 16.5 : 15.5;
  const measured = cards.map((card) => measureStandardCard(card, cardW, 250, bulletFontSize));
  const cardH = Math.max(...measured.map((m) => m.requiredH));

  // Top horizontal step progress track sits cleanly above the cards
  const trackY = contentTopY + 34;
  const cardTopY = trackY + 62;
  const outcomeTopY = cardTopY + cardH + 46;
  const outcomeH = 92;
  const totalH = outcomeTopY + outcomeH + 42;

  const cardCentersX = cards.map((_, idx) => sideMargin + idx * (cardW + cardGap) + Math.round(cardW / 2));

  // Subtle horizontal step guide connectors + arrows + transition pills between step badges
  for (let i = 0; i < stepCount - 1; i++) {
    const pal = CARD_PALETTES[i % CARD_PALETTES.length];
    const startX = cardCentersX[i] + 34;
    const endX = cardCentersX[i + 1] - 40;
    const midX = Math.round((startX + endX) / 2);

    graphicEls.push(
      `<line x1="${startX}" y1="${trackY}" x2="${endX}" y2="${trackY}" stroke="${pal.arrowStroke}" stroke-width="5.5" stroke-linecap="round" marker-end="url(#${pal.arrowMarkerId})" />`
    );

    const maxPillW = Math.max(96, endX - startX - 44);
    renderConnectorPill(
      midX,
      trackY,
      cards[i].connectorLabel,
      pal.pillFill,
      stepCount === 3 ? 16 : 12,
      88,
      Math.min(168, maxPillW),
      graphicEls,
      textEls,
      14.5
    );
  }

  // Step circles, vertical drops to cards, and cards themselves
  cards.forEach((_, idx) => {
    const pal = CARD_PALETTES[idx % CARD_PALETTES.length];
    const cx = cardCentersX[idx];
    const x = sideMargin + idx * (cardW + cardGap);

    // Subtle vertical connector line from step circle down to card top
    graphicEls.push(
      `<line x1="${cx}" y1="${trackY + 28}" x2="${cx}" y2="${cardTopY}" stroke="${pal.borderStroke}" stroke-width="3" stroke-dasharray="5 4" opacity="0.7" />`,
      `<circle cx="${cx}" cy="${trackY}" r="31" fill="#FFFFFF" stroke="${pal.headerFill}" stroke-width="4" filter="url(#s5-pill-shadow)" />`,
      `<circle cx="${cx}" cy="${trackY}" r="24" fill="${pal.headerFill}" />`
    );
    textEls.push(
      `<text x="${cx}" y="${trackY + 7.5}" text-anchor="middle" fill="#FFFFFF" font-family="Kanit, sans-serif" font-size="22" font-weight="700">${idx + 1}</text>`
    );

    drawStandardCard(measured[idx], x, cardTopY, cardW, cardH, pal, graphicEls, textEls, bulletFontSize);

    // Subtle vertical tick from card bottom down to outcome bar
    graphicEls.push(
      `<line x1="${cx}" y1="${cardTopY + cardH + 2}" x2="${cx}" y2="${outcomeTopY - 8}" stroke="#0D9488" stroke-width="3" stroke-linecap="round" marker-end="url(#s5-arrow-teal)" opacity="0.75" />`
    );
  });

  // Bottom Full-Width Studio Outcome / Synthesis Bar
  const outcomeX = sideMargin;
  const outcomeW = W - sideMargin * 2;
  const outcomeTitle = cleanPhrase(spec.center?.title) || cleanTitle;
  const outcomeSub = cleanPhrase(spec.footerSummary) || cleanPhrase(spec.center?.subtitle) || 'ผลลัพธ์เชิงระบบและคุณค่าหลักของกระบวนการ';
  const outcomeBadge = cleanPhrase(spec.center?.badge);
  const outcomeIcon: Stage5InfographicIcon = spec.center?.icon || 'workflow';

  graphicEls.push(
    `<rect x="${outcomeX}" y="${outcomeTopY}" width="${outcomeW}" height="${outcomeH}" rx="16" fill="#FFFFFF" stroke="url(#s5-center-ring-grad)" stroke-width="2.6" filter="url(#s5-card-shadow)" />`,
    `<path d="${buildLeftRoundedRectPath(outcomeX, outcomeTopY, 16, outcomeH, 16)}" fill="url(#s5-center-ring-grad)" />`,
    `<circle cx="${outcomeX + 66}" cy="${outcomeTopY + outcomeH / 2}" r="32" fill="#E6F7F2" stroke="#99F6E4" stroke-width="1.5" />`,
    renderCenterIconSvg(outcomeIcon, outcomeX + 66, outcomeTopY + outcomeH / 2, 0.78)
  );

  const hasRightBadge = Boolean(outcomeBadge);
  const textMaxUnits = hasRightBadge ? 52 : 68;
  const outTitleLine = wrapInfographicText(outcomeTitle, textMaxUnits, 1)[0] || outcomeTitle;
  const outSubLine = wrapInfographicText(outcomeSub, textMaxUnits + 10, 1)[0] || outcomeSub;

  textEls.push(
    `<text x="${outcomeX + 116}" y="${outcomeTopY + 41}" fill="#064E3B" font-family="Kanit, sans-serif" font-size="22" font-weight="700">${escapeXml(outTitleLine)}</text>`,
    `<text x="${outcomeX + 116}" y="${outcomeTopY + 70}" fill="#475569" font-family="Kanit, sans-serif" font-size="16.5" font-weight="400">${escapeXml(outSubLine)}</text>`
  );

  if (hasRightBadge) {
    const cleanBadge = wrapInfographicText(outcomeBadge, 20, 1)[0] || outcomeBadge;
    const badgeW = Math.max(150, Math.min(240, Math.round(measureVisualUnits(cleanBadge) * 10.5 + 34)));
    const bx = outcomeX + outcomeW - badgeW - 24;
    const by = outcomeTopY + Math.round((outcomeH - 40) / 2);
    graphicEls.push(
      `<rect x="${bx}" y="${by}" width="${badgeW}" height="40" rx="20" fill="#047857" filter="url(#s5-pill-shadow)" />`
    );
    textEls.push(
      `<text x="${Math.round(bx + badgeW / 2)}" y="${by + 25.5}" text-anchor="middle" fill="#FFFFFF" font-family="Kanit, sans-serif" font-size="15.5" font-weight="600">${escapeXml(cleanBadge)}</text>`
    );
  }

  return assembleSvgDocument('process-flow', W, totalH, cleanTitle, backdropEls, graphicEls, textEls);
}

// ============================================================================
// LAYOUT 3: PILLARS-3 (Top Capstone Banner + 3 Architectural Pillars + Base Bar)
// ============================================================================
function renderPillars3Layout(spec: Stage5InfographicSpec): string {
  const W = 1400;
  const sideMargin = 50;
  const gap = 46;
  const cardW = Math.floor((W - sideMargin * 2 - gap * 2) / 3); // 402px

  const backdropEls: string[] = [];
  const graphicEls: string[] = [];
  const textEls: string[] = [];

  const { cleanTitle, contentTopY } = renderCanvasHeader(W, spec, textEls);
  const cards = normalizeCards(spec.cards, 3);
  const measured = cards.map((card) => measureStandardCard(card, cardW, 258, 16.5));
  const pillarH = Math.max(...measured.map((m) => m.requiredH));

  // Top Capstone Banner supported by the 3 pillars
  const capW = 1040;
  const capX = Math.round((W - capW) / 2);
  const capY = contentTopY + 6;
  const capH = 98;

  const connectorGap = 86;
  const pillarsTopY = capY + capH + connectorGap;
  const foundationTopY = pillarsTopY + pillarH + 28;
  const foundationH = 66;
  const totalH = foundationTopY + foundationH + 42;

  const centerTitle = cleanPhrase(spec.center?.title) || cleanTitle;
  const centerSub = cleanPhrase(spec.center?.subtitle) || 'เป้าหมายและกรอบบูรณาการหลัก';
  const centerBadge = cleanPhrase(spec.center?.badge);
  const centerIcon: Stage5InfographicIcon = spec.center?.icon || 'layers';

  // Capstone Card
  graphicEls.push(
    `<rect x="${capX}" y="${capY}" width="${capW}" height="${capH}" rx="18" fill="#FFFFFF" stroke="url(#s5-center-ring-grad)" stroke-width="3" filter="url(#s5-hub-shadow)" />`,
    `<path d="${buildLeftRoundedRectPath(capX, capY, 16, capH, 18)}" fill="url(#s5-center-ring-grad)" />`,
    `<circle cx="${capX + 68}" cy="${capY + capH / 2}" r="34" fill="#E6F7F2" stroke="#99F6E4" stroke-width="1.5" />`,
    renderCenterIconSvg(centerIcon, capX + 68, capY + capH / 2, 0.82)
  );

  const capTitleLine = wrapInfographicText(centerTitle, centerBadge ? 38 : 54, 1)[0] || centerTitle;
  const capSubLine = wrapInfographicText(centerSub, centerBadge ? 48 : 64, 1)[0] || centerSub;
  textEls.push(
    `<text x="${capX + 120}" y="${capY + 44}" fill="#064E3B" font-family="Kanit, sans-serif" font-size="24" font-weight="700">${escapeXml(capTitleLine)}</text>`,
    `<text x="${capX + 120}" y="${capY + 74}" fill="#475569" font-family="Kanit, sans-serif" font-size="16.5" font-weight="400">${escapeXml(capSubLine)}</text>`
  );

  if (centerBadge) {
    const cleanB = wrapInfographicText(centerBadge, 18, 1)[0] || centerBadge;
    const bW = Math.max(146, Math.min(220, Math.round(measureVisualUnits(cleanB) * 10.2 + 32)));
    const bX = capX + capW - bW - 22;
    const bY = capY + Math.round((capH - 38) / 2);
    graphicEls.push(
      `<rect x="${bX}" y="${bY}" width="${bW}" height="38" rx="19" fill="#E6F7F2" stroke="#5EEAD4" stroke-width="1.4" />`
    );
    textEls.push(
      `<text x="${Math.round(bX + bW / 2)}" y="${bY + 24}" text-anchor="middle" fill="#065F46" font-family="Kanit, sans-serif" font-size="15.5" font-weight="600">${escapeXml(cleanB)}</text>`
    );
  }

  // 3 Pillars + Upward Supporting Arrows & Pills
  cards.forEach((card, idx) => {
    const pal = CARD_PALETTES[idx];
    const x = sideMargin + idx * (cardW + gap);
    const cx = x + Math.round(cardW / 2);
    // Align arrow target cleanly inside capstone horizontal span
    const targetX = idx === 0 ? Math.max(cx, capX + 130) : idx === 2 ? Math.min(cx, capX + capW - 130) : cx;

    const arrowStartY = pillarsTopY - 2;
    const arrowEndY = capY + capH + 10;
    const midY = Math.round((arrowStartY + arrowEndY) / 2);

    graphicEls.push(
      `<path d="M ${cx},${arrowStartY} C ${cx},${midY} ${targetX},${midY} ${targetX},${arrowEndY}" fill="none" stroke="${pal.arrowStroke}" stroke-width="6" stroke-linecap="round" marker-end="url(#${pal.arrowMarkerId})" />`
    );

    renderConnectorPill(
      Math.round((cx + targetX) / 2),
      midY + 2,
      card.connectorLabel,
      pal.pillFill,
      15,
      110,
      180,
      graphicEls,
      textEls,
      15.5
    );

    drawStandardCard(measured[idx], x, pillarsTopY, cardW, pillarH, pal, graphicEls, textEls, 16.5);

    // Small architectural footing pedestal connecting pillar to foundation base
    graphicEls.push(
      `<rect x="${cx - 46}" y="${pillarsTopY + pillarH}" width="92" height="28" fill="${pal.tintFill}" stroke="${pal.borderStroke}" stroke-width="1.6" />`
    );
  });

  // Solid Architectural Foundation Bar at Bottom
  const foundationText =
    cleanPhrase(spec.footerSummary) ||
    (centerBadge ? `รากฐานความสำเร็จ: ${centerTitle} (${centerBadge})` : `รากฐานและโครงสร้างสนับสนุน: ${centerTitle}`);
  const cleanFoundation = wrapInfographicText(foundationText, 64, 1)[0] || foundationText;

  graphicEls.push(
    `<rect x="${sideMargin}" y="${foundationTopY}" width="${W - sideMargin * 2}" height="${foundationH}" rx="16" fill="url(#s5-banner-grad)" filter="url(#s5-card-shadow)" />`
  );
  textEls.push(
    `<text x="${W / 2}" y="${foundationTopY + 40}" text-anchor="middle" fill="#FFFFFF" font-family="Kanit, sans-serif" font-size="20" font-weight="600">${escapeXml(cleanFoundation)}</text>`
  );

  return assembleSvgDocument('pillars-3', W, totalH, cleanTitle, backdropEls, graphicEls, textEls);
}

// ============================================================================
// LAYOUT 4: COMPARE-DUAL (2 Wide Comparison Cards + Center Bridge + Takeaway)
// ============================================================================
function renderCompareDualLayout(spec: Stage5InfographicSpec): string {
  const W = 1400;
  const sideMargin = 46;
  const cardW = 524;
  const leftCardX = sideMargin; // 46..570
  const rightCardX = W - sideMargin - cardW; // 830..1354 -> wide 260px center bridge gutter!

  const backdropEls: string[] = [];
  const graphicEls: string[] = [];
  const textEls: string[] = [];

  const { cleanTitle, contentTopY } = renderCanvasHeader(W, spec, textEls);
  const cards = normalizeCards(spec.cards, 2);
  const measured = cards.map((card) => measureStandardCard(card, cardW, 294, 17));
  const cardH = Math.max(294, measured[0].requiredH, measured[1].requiredH);

  const cardsTopY = contentTopY + 12;
  const synthesisTopY = cardsTopY + cardH + 40;
  const synthesisH = 96;
  const totalH = synthesisTopY + synthesisH + 42;

  const cx = W / 2;
  const cardMidY = cardsTopY + Math.round(cardH / 2);
  const topConnectorY = cardsTopY + 46;
  const bottomConnectorY = cardsTopY + cardH - 44;

  // Center subtle vertical comparison axis
  graphicEls.push(
    `<line x1="${cx}" y1="${cardsTopY + 14}" x2="${cx}" y2="${cardsTopY + cardH - 14}" stroke="#CBD5E1" stroke-width="2.5" stroke-dasharray="6 6" />`
  );

  // Top horizontal arrow Left -> Right + Pill (e.g., comparison axis / transition)
  graphicEls.push(
    `<line x1="${leftCardX + cardW + 4}" y1="${topConnectorY}" x2="${rightCardX - 10}" y2="${topConnectorY}" stroke="${CARD_PALETTES[0].arrowStroke}" stroke-width="5.5" stroke-linecap="round" marker-end="url(#${CARD_PALETTES[0].arrowMarkerId})" />`
  );
  renderConnectorPill(
    cx,
    topConnectorY,
    cards[0].connectorLabel,
    CARD_PALETTES[0].pillFill,
    14,
    112,
    182,
    graphicEls,
    textEls,
    15
  );

  // Bottom horizontal arrow Right -> Left + Pill
  graphicEls.push(
    `<line x1="${rightCardX - 4}" y1="${bottomConnectorY}" x2="${leftCardX + cardW + 10}" y2="${bottomConnectorY}" stroke="${CARD_PALETTES[2].arrowStroke}" stroke-width="5.5" stroke-linecap="round" marker-end="url(#${CARD_PALETTES[2].arrowMarkerId})" />`
  );
  renderConnectorPill(
    cx,
    bottomConnectorY,
    cards[1].connectorLabel,
    CARD_PALETTES[2].pillFill,
    14,
    112,
    182,
    graphicEls,
    textEls,
    15
  );

  // Center Dual-Ring Bridge Medallion (mathematically centered between top & bottom pills with generous air gap)
  const medR = 64;
  const centerIcon: Stage5InfographicIcon = spec.center?.icon || 'scale';
  const medLabel = cleanPhrase(spec.center?.badge) || 'เปรียบเทียบ';
  const cleanMedLabel = wrapInfographicText(medLabel, 11, 1)[0] || medLabel;

  graphicEls.push(
    `<circle cx="${cx}" cy="${cardMidY}" r="${medR + 10}" fill="none" stroke="url(#s5-center-ring-grad)" stroke-width="2.4" opacity="0.65" />`,
    `<circle cx="${cx}" cy="${cardMidY}" r="${medR}" fill="#FFFFFF" stroke="url(#s5-center-ring-grad)" stroke-width="7" filter="url(#s5-hub-shadow)" />`,
    renderCenterIconSvg(centerIcon, cx, cardMidY - 14, 0.72)
  );
  textEls.push(
    `<text x="${cx}" y="${cardMidY + 34}" text-anchor="middle" fill="#064E3B" font-family="Kanit, sans-serif" font-size="15.5" font-weight="700">${escapeXml(cleanMedLabel)}</text>`
  );

  // 2 Wide Comparison Cards (Royal Blue vs Emerald)
  drawStandardCard(measured[0], leftCardX, cardsTopY, cardW, cardH, CARD_PALETTES[0], graphicEls, textEls, 17);
  drawStandardCard(measured[1], rightCardX, cardsTopY, cardW, cardH, CARD_PALETTES[2], graphicEls, textEls, 17);

  // Bottom Full-Width Synthesis / Key Takeaway Card
  const synTitle = cleanPhrase(spec.center?.title) || 'ข้อสรุปและแนวทางการบูรณาการ';
  const synSub =
    cleanPhrase(spec.footerSummary) ||
    cleanPhrase(spec.center?.subtitle) ||
    'เชื่อมโยงจุดแข็งของทั้งสองมิติเพื่อยกระดับประสิทธิภาพและลดความเสี่ยงอย่างยั่งยืน';
  const synTitleLine = wrapInfographicText(synTitle, 58, 1)[0] || synTitle;
  const synSubLine = wrapInfographicText(synSub, 72, 1)[0] || synSub;

  graphicEls.push(
    `<rect x="${sideMargin}" y="${synthesisTopY}" width="${W - sideMargin * 2}" height="${synthesisH}" rx="16" fill="#FFFFFF" stroke="#3730A3" stroke-width="2.4" filter="url(#s5-card-shadow)" />`,
    `<path d="${buildLeftRoundedRectPath(sideMargin, synthesisTopY, 170, synthesisH, 16)}" fill="#3730A3" />`
  );
  textEls.push(
    `<text x="${sideMargin + 85}" y="${synthesisTopY + 45}" text-anchor="middle" fill="#FFFFFF" font-family="Kanit, sans-serif" font-size="18.5" font-weight="700">ข้อสรุปสำคัญ</text>`,
    `<text x="${sideMargin + 85}" y="${synthesisTopY + 70}" text-anchor="middle" fill="#C7D2FE" font-family="Kanit, sans-serif" font-size="14" font-weight="500">Key Synthesis</text>`,
    `<text x="${sideMargin + 198}" y="${synthesisTopY + 42}" fill="#0F172A" font-family="Kanit, sans-serif" font-size="20.5" font-weight="700">${escapeXml(synTitleLine)}</text>`,
    `<text x="${sideMargin + 198}" y="${synthesisTopY + 72}" fill="#334155" font-family="Kanit, sans-serif" font-size="16.5" font-weight="400">${escapeXml(synSubLine)}</text>`
  );

  return assembleSvgDocument('compare-dual', W, totalH, cleanTitle, backdropEls, graphicEls, textEls);
}

// ============================================================================
// LAYOUT 5: CYCLE-4 (Clockwise 4-Stage Continuous Loop in 2x2 Quadrants)
// ============================================================================
function renderCycle4Layout(spec: Stage5InfographicSpec): string {
  const W = 1400;
  const sideMargin = 48;
  const cardW = 476;
  const leftCardX = sideMargin; // 48..524
  const rightCardX = W - sideMargin - cardW; // 876..1352 (352px center horizontal gutter!)

  const backdropEls: string[] = [];
  const graphicEls: string[] = [];
  const textEls: string[] = [];

  const { cleanTitle, contentTopY: topRowY } = renderCanvasHeader(W, spec, textEls);
  const cards = normalizeCards(spec.cards, 4);
  const measured = cards.map((card) => measureStandardCard(card, cardW, 224, 16.5));

  // Clockwise assignment:
  // idx 0 -> Top-Left, idx 1 -> Top-Right, idx 2 -> Bottom-Right, idx 3 -> Bottom-Left
  const topRowH = Math.max(measured[0].requiredH, measured[1].requiredH);
  const bottomRowH = Math.max(measured[2].requiredH, measured[3].requiredH);
  const rowGap = 154;
  const bottomRowY = topRowY + topRowH + rowGap;
  const totalH = bottomRowY + bottomRowH + 46;

  const cx = W / 2;
  const midRowY = Math.round(topRowY + topRowH + rowGap / 2);
  const topMidY = topRowY + Math.round(topRowH * 0.52);
  const bottomMidY = bottomRowY + Math.round(bottomRowH * 0.52);
  const leftColMidX = leftCardX + Math.round(cardW / 2);
  const rightColMidX = rightCardX + Math.round(cardW / 2);

  // Subtle dashed outer cycle guide rectangle connecting the 4 quadrant centers cleanly in backdrop
  backdropEls.push(
    `<rect x="${leftColMidX}" y="${topMidY}" width="${rightColMidX - leftColMidX}" height="${bottomMidY - topMidY}" rx="48" fill="none" stroke="#CBD5E1" stroke-width="2" stroke-dasharray="8 8" opacity="0.65" />`
  );

  // 1. Top Gutter Arrow: Stage 1 (Top-Left) -> Stage 2 (Top-Right)
  graphicEls.push(
    `<line x1="${leftCardX + cardW + 4}" y1="${topMidY}" x2="${rightCardX - 10}" y2="${topMidY}" stroke="${CARD_PALETTES[0].arrowStroke}" stroke-width="6.5" stroke-linecap="round" marker-end="url(#${CARD_PALETTES[0].arrowMarkerId})" />`
  );
  renderConnectorPill(cx, topMidY, cards[0].connectorLabel, CARD_PALETTES[0].pillFill, 15, 114, 186, graphicEls, textEls, 15.5);

  // 2. Right Gutter Arrow: Stage 2 (Top-Right) -> Stage 3 (Bottom-Right)
  graphicEls.push(
    `<line x1="${rightColMidX}" y1="${topRowY + topRowH + 4}" x2="${rightColMidX}" y2="${bottomRowY - 10}" stroke="${CARD_PALETTES[1].arrowStroke}" stroke-width="6.5" stroke-linecap="round" marker-end="url(#${CARD_PALETTES[1].arrowMarkerId})" />`
  );
  renderConnectorPill(rightColMidX, midRowY, cards[1].connectorLabel, CARD_PALETTES[1].pillFill, 15, 114, 186, graphicEls, textEls, 15.5);

  // 3. Bottom Gutter Arrow: Stage 3 (Bottom-Right) -> Stage 4 (Bottom-Left)
  graphicEls.push(
    `<line x1="${rightCardX - 4}" y1="${bottomMidY}" x2="${leftCardX + cardW + 10}" y2="${bottomMidY}" stroke="${CARD_PALETTES[2].arrowStroke}" stroke-width="6.5" stroke-linecap="round" marker-end="url(#${CARD_PALETTES[2].arrowMarkerId})" />`
  );
  renderConnectorPill(cx, bottomMidY, cards[2].connectorLabel, CARD_PALETTES[2].pillFill, 15, 114, 186, graphicEls, textEls, 15.5);

  // 4. Left Gutter Arrow: Stage 4 (Bottom-Left) -> Stage 1 (Top-Left)
  graphicEls.push(
    `<line x1="${leftColMidX}" y1="${bottomRowY - 4}" x2="${leftColMidX}" y2="${topRowY + topRowH + 10}" stroke="${CARD_PALETTES[3].arrowStroke}" stroke-width="6.5" stroke-linecap="round" marker-end="url(#${CARD_PALETTES[3].arrowMarkerId})" />`
  );
  renderConnectorPill(leftColMidX, midRowY, cards[3].connectorLabel, CARD_PALETTES[3].pillFill, 15, 114, 186, graphicEls, textEls, 15.5);

  // Compact Center Continuous-Cycle Emblem (strictly inside the central open space)
  const emblemR = 82;
  const centerIcon: Stage5InfographicIcon = spec.center?.icon || 'gears';
  const centerTitle = cleanPhrase(spec.center?.title) || 'วงจรพัฒนาต่อเนื่อง';
  const centerBadge = cleanPhrase(spec.center?.badge);
  const cycleTitleLines = wrapInfographicText(centerTitle, 14, 2);

  graphicEls.push(
    `<circle cx="${cx}" cy="${midRowY}" r="${emblemR + 12}" fill="none" stroke="url(#s5-center-ring-grad)" stroke-width="3" stroke-dasharray="18 8" opacity="0.78" />`,
    `<circle cx="${cx}" cy="${midRowY}" r="${emblemR}" fill="#FFFFFF" stroke="url(#s5-center-ring-grad)" stroke-width="8" filter="url(#s5-hub-shadow)" />`,
    `<circle cx="${cx}" cy="${midRowY}" r="${emblemR - 7}" fill="url(#s5-hub-inner-bg)" />`,
    renderCenterIconSvg(centerIcon, cx, midRowY - 30, 0.72)
  );

  const cycleBaseY = cycleTitleLines.length > 1 ? midRowY + 14 : midRowY + 22;
  cycleTitleLines.forEach((ln, idx) => {
    textEls.push(
      `<text x="${cx}" y="${cycleBaseY + idx * 23}" text-anchor="middle" fill="#064E3B" font-family="Kanit, sans-serif" font-size="16.5" font-weight="700">${escapeXml(ln)}</text>`
    );
  });

  if (centerBadge && cycleTitleLines.length === 1) {
    const cleanB = wrapInfographicText(centerBadge, 14, 1)[0] || centerBadge;
    textEls.push(
      `<text x="${cx}" y="${midRowY + 46}" text-anchor="middle" fill="#0F766E" font-family="Kanit, sans-serif" font-size="13.5" font-weight="600">${escapeXml(cleanB)}</text>`
    );
  }

  // Draw the 4 quadrant cards in clockwise order
  const quadCoords = [
    { x: leftCardX, y: topRowY, h: topRowH }, // 0: Top-Left
    { x: rightCardX, y: topRowY, h: topRowH }, // 1: Top-Right
    { x: rightCardX, y: bottomRowY, h: bottomRowH }, // 2: Bottom-Right
    { x: leftCardX, y: bottomRowY, h: bottomRowH }, // 3: Bottom-Left
  ];

  measured.forEach((m, idx) => {
    drawStandardCard(m, quadCoords[idx].x, quadCoords[idx].y, cardW, quadCoords[idx].h, CARD_PALETTES[idx], graphicEls, textEls, 16.5);
  });

  return assembleSvgDocument('cycle-4', W, totalH, cleanTitle, backdropEls, graphicEls, textEls);
}

// ============================================================================
// LAYOUT 6: LAYERED-STACK (3-4 Full-Width Horizontal Tiers + Right Integration Spine)
// ============================================================================
function renderLayeredStackLayout(spec: Stage5InfographicSpec): string {
  const W = 1400;
  const sideMargin = 48;
  const tierX = sideMargin;
  const tierW = 1094; // 48..1142
  const leftBlockW = 356;
  const spineX = 1178; // 1178..1352 (174px wide)
  const spineW = W - sideMargin - spineX;

  const backdropEls: string[] = [];
  const graphicEls: string[] = [];
  const textEls: string[] = [];

  const { cleanTitle, contentTopY } = renderCanvasHeader(W, spec, textEls);
  const rawCount = Array.isArray(spec.cards) ? spec.cards.filter((c) => c && c.header).length : 4;
  const tierCount = rawCount === 3 ? 3 : 4;
  const cards = normalizeCards(spec.cards, tierCount);

  interface MeasuredTier {
    card: Stage5InfographicCard;
    headerLines: string[];
    subLines: string[];
    wrappedBullets: string[][];
    height: number;
  }

  const measuredTiers: MeasuredTier[] = cards.map((card) => {
    const headerLines = wrapInfographicText(card.header, 22, 2);
    const subLines = card.subHeading ? wrapInfographicText(card.subHeading, 25, 1) : [];
    const wrappedBullets = card.bullets.map((b) => wrapInfographicText(b, 56, 2));

    let rightBodyH = 26;
    for (const bLines of wrappedBullets) {
      rightBodyH += bLines.length * 25 + 10;
    }
    rightBodyH += 14;

    const leftBodyH = 44 + headerLines.length * 28 + (subLines.length > 0 ? 28 : 0) + 22;
    return {
      card,
      headerLines,
      subLines,
      wrappedBullets,
      height: Math.max(122, rightBodyH, leftBodyH),
    };
  });

  const tierGap = 40;
  let cursorY = contentTopY + 8;
  const tierYs: number[] = [];
  measuredTiers.forEach((mt) => {
    tierYs.push(cursorY);
    cursorY += mt.height + tierGap;
  });

  const stackTopY = tierYs[0];
  const stackBottomY = tierYs[tierCount - 1] + measuredTiers[tierCount - 1].height;
  const totalH = stackBottomY + 46;

  // Vertical connectors + pills between adjacent tiers
  for (let i = 0; i < tierCount - 1; i++) {
    const pal = CARD_PALETTES[i % CARD_PALETTES.length];
    const startY = tierYs[i] + measuredTiers[i].height + 1;
    const endY = tierYs[i + 1] - 7;
    const midY = Math.round((startY + endY) / 2);
    const bridgeX = tierX + Math.round(leftBlockW / 2);

    graphicEls.push(
      `<line x1="${bridgeX}" y1="${startY}" x2="${bridgeX}" y2="${endY}" stroke="${pal.arrowStroke}" stroke-width="5" marker-end="url(#${pal.arrowMarkerId})" />`
    );

    // Place pill slightly right of the arrow cleanly in the inter-tier gutter
    renderConnectorPill(
      tierX + leftBlockW + 112,
      midY + 2,
      cards[i].connectorLabel,
      pal.pillFill,
      16,
      116,
      196,
      graphicEls,
      textEls,
      14.5
    );
  }

  // Draw Horizontal Tier Cards + Right Tick Connectors to Spine
  measuredTiers.forEach((mt, idx) => {
    const pal = CARD_PALETTES[idx % CARD_PALETTES.length];
    const y = tierYs[idx];
    const h = mt.height;
    const midY = y + Math.round(h / 2);

    // Horizontal tick arrow linking tier -> right integration spine
    graphicEls.push(
      `<line x1="${tierX + tierW + 2}" y1="${midY}" x2="${spineX - 8}" y2="${midY}" stroke="${pal.arrowStroke}" stroke-width="4.5" stroke-linecap="round" marker-end="url(#${pal.arrowMarkerId})" />`,
      // Main tier white card
      `<rect x="${tierX}" y="${y}" width="${tierW}" height="${h}" rx="16" fill="#FFFFFF" stroke="${pal.borderStroke}" stroke-width="2.2" filter="url(#s5-card-shadow)" />`,
      // Solid colored left title block
      `<path d="${buildLeftRoundedRectPath(tierX, y, leftBlockW, h, 16)}" fill="${pal.headerFill}" />`,
      // Crisp level badge circle
      `<circle cx="${tierX + 38}" cy="${midY}" r="20" fill="#FFFFFF" opacity="0.2" />`
    );

    textEls.push(
      `<text x="${tierX + 38}" y="${midY + 6.5}" text-anchor="middle" fill="#FFFFFF" font-family="Kanit, sans-serif" font-size="18" font-weight="700">0${idx + 1}</text>`
    );

    // Left colored block text (vertically centered cleanly)
    const textBlockH = mt.headerLines.length * 27 + (mt.subLines.length > 0 ? 24 : 0);
    let leftTextY = Math.round(midY - textBlockH / 2 + 19);
    mt.headerLines.forEach((ln) => {
      textEls.push(
        `<text x="${tierX + 72}" y="${leftTextY}" fill="#FFFFFF" font-family="Kanit, sans-serif" font-size="19" font-weight="700">${escapeXml(ln)}</text>`
      );
      leftTextY += 27;
    });
    if (mt.subLines.length > 0) {
      textEls.push(
        `<text x="${tierX + 72}" y="${leftTextY + 2}" fill="#E2E8F0" font-family="Kanit, sans-serif" font-size="14.5" font-weight="400">${escapeXml(mt.subLines[0])}</text>`
      );
    }

    // Right white zone bullets (vertically centered cleanly)
    const bulletsTotalH = mt.wrappedBullets.reduce((acc, bLines) => acc + bLines.length * 25 + 10, -10);
    let bY = Math.round(midY - bulletsTotalH / 2 + 16);
    const bulletStartX = tierX + leftBlockW + 30;

    mt.wrappedBullets.forEach((bLines) => {
      graphicEls.push(`<circle cx="${bulletStartX}" cy="${bY - 5}" r="3.6" fill="${pal.headerFill}" />`);
      bLines.forEach((ln, lIdx) => {
        textEls.push(
          `<text x="${bulletStartX + 16}" y="${bY + lIdx * 25}" fill="#1E293B" font-family="Kanit, sans-serif" font-size="16.5" font-weight="400">${escapeXml(ln)}</text>`
        );
      });
      bY += bLines.length * 25 + 10;
    });
  });

  // Right Vertical Integration Spine Card
  const spineH = stackBottomY - stackTopY;
  const spineCx = spineX + Math.round(spineW / 2);
  const spineMidY = stackTopY + Math.round(spineH / 2);
  const spineIcon: Stage5InfographicIcon = spec.center?.icon || 'layers';
  const spineTitle = cleanPhrase(spec.center?.title) || 'การบูรณาการเชิงระบบ';
  const spineSub = cleanPhrase(spec.center?.subtitle) || 'System Integration';
  const spineBadge = cleanPhrase(spec.center?.badge);

  const spineTitleLines = wrapInfographicText(spineTitle, 11.5, 3);
  const spineSubLines = wrapInfographicText(spineSub, 14, 2);

  graphicEls.push(
    `<rect x="${spineX}" y="${stackTopY}" width="${spineW}" height="${spineH}" rx="18" fill="url(#s5-hub-inner-bg)" stroke="url(#s5-center-ring-grad)" stroke-width="2.8" filter="url(#s5-hub-shadow)" />`,
    `<circle cx="${spineCx}" cy="${stackTopY + 70}" r="38" fill="#FFFFFF" stroke="url(#s5-center-ring-grad)" stroke-width="4" />`,
    renderCenterIconSvg(spineIcon, spineCx, stackTopY + 70, 0.85),
    `<line x1="${spineCx}" y1="${stackTopY + 124}" x2="${spineCx}" y2="${spineMidY - 54}" stroke="#0D9488" stroke-width="2.5" stroke-dasharray="5 5" opacity="0.65" />`
  );

  let stY = spineMidY - Math.round((spineTitleLines.length * 26) / 2);
  spineTitleLines.forEach((ln) => {
    textEls.push(
      `<text x="${spineCx}" y="${stY}" text-anchor="middle" fill="#064E3B" font-family="Kanit, sans-serif" font-size="18.5" font-weight="700">${escapeXml(ln)}</text>`
    );
    stY += 26;
  });

  spineSubLines.forEach((ln, idx) => {
    textEls.push(
      `<text x="${spineCx}" y="${stY + 6 + idx * 20}" text-anchor="middle" fill="#475569" font-family="Kanit, sans-serif" font-size="14" font-weight="400">${escapeXml(ln)}</text>`
    );
  });

  if (spineBadge) {
    const cleanB = wrapInfographicText(spineBadge, 12, 1)[0] || spineBadge;
    const bW = Math.min(spineW - 22, Math.max(116, Math.round(measureVisualUnits(cleanB) * 9.8 + 22)));
    const bY = stackBottomY - 56;
    graphicEls.push(
      `<rect x="${Math.round(spineCx - bW / 2)}" y="${bY}" width="${bW}" height="34" rx="17" fill="#047857" filter="url(#s5-pill-shadow)" />`
    );
    textEls.push(
      `<text x="${spineCx}" y="${bY + 22}" text-anchor="middle" fill="#FFFFFF" font-family="Kanit, sans-serif" font-size="14" font-weight="600">${escapeXml(cleanB)}</text>`
    );
  }

  return assembleSvgDocument('layered-stack', W, totalH, cleanTitle, backdropEls, graphicEls, textEls);
}

/**
 * Primary multi-layout dispatcher: renders any of the 6 clean studio academic infographic layouts.
 */
export function renderStage5InfographicSvg(spec: Stage5InfographicSpec): string {
  const layout: Stage5InfographicLayout = spec.layout || 'hub-spoke';
  switch (layout) {
    case 'process-flow':
      return renderProcessFlowLayout(spec);
    case 'pillars-3':
      return renderPillars3Layout(spec);
    case 'compare-dual':
      return renderCompareDualLayout(spec);
    case 'cycle-4':
      return renderCycle4Layout(spec);
    case 'layered-stack':
      return renderLayeredStackLayout(spec);
    case 'hub-spoke':
    default:
      return renderHubSpokeLayout(spec);
  }
}

/**
 * Backward-compatible export preserving hub-spoke rendering when called directly.
 */
export function renderStage5HubInfographicSvg(spec: Stage5InfographicSpec): string {
  return renderStage5InfographicSvg({ ...spec, layout: spec.layout || 'hub-spoke' });
}
