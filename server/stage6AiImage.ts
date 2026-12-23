import { ThinkingLevel } from '@google/genai';
import {
  generateWithResilientFallback,
  getGeminiClient,
  STAGE6_SLIDE_MODEL_CASCADE,
} from './geminiClient.ts';

export type Stage6AiImageStyle =
  | 'infographic'
  | 'editorial-vector'
  | 'diagram-flowchart'
  | 'minimal-scene';

export interface Stage6AiImageRequest {
  prompt: string;
  slideTitle: string;
  bulletPoints?: string[];
  courseLabel?: string;
  weekLabel?: string;
  style?: Stage6AiImageStyle;
  target?: 'illustration' | 'background';
  themeColors?: {
    primaryHex?: string;
    accentHex?: string;
    bgHex?: string;
    surfaceHex?: string;
    textHex?: string;
  };
}

export interface Stage6AiImageResult {
  imageDataUrl: string;
  svgMarkup: string;
  style: Stage6AiImageStyle;
  promptUsed: string;
  credit: string;
  license: string;
}

const STYLE_INSTRUCTIONS: Record<Stage6AiImageStyle, string> = {
  infographic:
    'Modern academic infographic illustration with structured visual cards, clean geometric icons, directional flow arrows, clear visual hierarchy, and crisp typography.',
  'editorial-vector':
    'Modern flat editorial vector illustration (Notion / Stripe / Kurzgesagt inspired) with expressive abstract geometric objects, layered soft shapes, subtle gradients, clean focal visual, and minimal text.',
  'diagram-flowchart':
    'Clean conceptual process diagram / mind-map / flowchart with rounded nodes, crisp arrows with arrowhead markers, numbered step badges, and balanced negative space.',
  'minimal-scene':
    'Clean minimalist visual backdrop / abstract educational artwork with soft layered geometric shapes, gentle diagonal gradients, light dot-grid texture, and generous breathing room so foreground slide text stays highly legible.',
};

const SVG_SYSTEM_PROMPT = `You are an award-winning presentation visual designer and SVG illustrator for university teaching slides (16:9 ratio).
Output ONLY raw valid SVG markup starting with <svg and ending with </svg>. Do NOT wrap in markdown code fences or add explanations.

STRICT SVG REQUIREMENTS:
1. Root tag MUST be: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540">
2. Include clean <defs> with linearGradient / radialGradient and subtle soft drop shadows where appropriate.
3. NEVER use <script>, <foreignObject>, <image href="http...">, event attributes (onload, onclick), or javascript: URLs.
4. Use clean sans-serif font stack: font-family="'Kanit', 'Noto Sans Thai', 'Segoe UI', Arial, sans-serif".
5. Use ONLY Arabic numerals (0-9). Never use Thai digits.
6. Ensure every <text> stays comfortably inside its container and inside 0..960 x 0..540 with ZERO overlapping labels. Keep text concise (short headings/keywords, max 3–6 words per node).
7. Make the visual genuinely rich, polished, and tailored to the exact lesson topic — use custom vector icons (paths, circles, rects, polygons), connecting lines, badges, and balanced visual composition.
8. Whenever depicting people, students, or professionals, make them relatable to Thai/Asian university learners. NEVER include EU flags, foreign political emblems, or unrelated organization logos (such as C40).`;

function sanitizeGeneratedSvg(raw: string): string {
  if (!raw) return '';
  let text = raw.trim();
  const fenced = text.match(/```(?:svg|xml|html)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    text = fenced[1].trim();
  }
  const startIdx = text.indexOf('<svg');
  const endIdx = text.lastIndexOf('</svg>');
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return '';
  }
  let svg = text.slice(startIdx, endIdx + 6);

  // Security sanitization: strip executable/external elements and handlers
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:href|xlink:href)\s*=\s*(?:"(?:javascript:|https?:)[^"]*"|'(?:javascript:|https?:)[^']*')/gi, '');

  // Ensure xmlns and viewBox are present
  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/viewBox\s*=/i.test(svg)) {
    svg = svg.replace('<svg', '<svg viewBox="0 0 960 540"');
  }

  return svg;
}

export async function generateStage6AiIllustration(
  req: Stage6AiImageRequest
): Promise<Stage6AiImageResult> {
  const ai = getGeminiClient();
  const style: Stage6AiImageStyle = req.style || 'infographic';
  const target = req.target || 'illustration';
  const primary = req.themeColors?.primaryHex || '#0F766E';
  const accent = req.themeColors?.accentHex || '#0284C7';
  const bg = req.themeColors?.bgHex || '#FFFFFF';
  const surface = req.themeColors?.surfaceHex || '#F8FAFC';
  const textHex = req.themeColors?.textHex || '#0F172A';

  const cleanPrompt = (req.prompt || '').trim() || req.slideTitle.trim();
  const bullets = (req.bulletPoints || [])
    .map((b) => b.trim())
    .filter(Boolean)
    .slice(0, 4);

  const userPrompt = `Create a crisp 16:9 SVG ${
    target === 'background' ? 'presentation slide background artwork' : 'educational slide illustration'
  } (viewBox="0 0 960 540") for this university lesson slide:

- Course / Context: ${req.courseLabel || 'University Course'} ${req.weekLabel ? `(${req.weekLabel})` : ''}
- Slide Title: ${req.slideTitle || 'Teaching Slide'}
- Visual Prompt / Concept: ${cleanPrompt}
- Key Slide Points: ${bullets.length > 0 ? bullets.join(' | ') : '(visual representation of the title)'}
- Desired Visual Style: ${STYLE_INSTRUCTIONS[style]}
- Color Palette: primary=${primary}, accent=${accent}, surface=${surface}, background=${bg}, ink=${textHex}
${
  target === 'background'
    ? '- IMPORTANT (Background Mode): Do NOT include busy central text boxes. Create an elegant, clean visual backdrop with soft geometric shapes, subtle academic motifs near edges/corners, and calm open space in the center so slide text overlaid on top remains crystal clear.'
    : '- IMPORTANT (Illustration Mode): Create a clear visual focal illustration with concise Thai or English labels matching the slide topic so students immediately grasp the concept visually.'
}`;

  const svgMarkup = await generateWithResilientFallback<string>({
    ai,
    contents: userPrompt,
    baseConfig: {
      systemInstruction: SVG_SYSTEM_PROMPT,
    },
    stageLabel: 'กำลังสร้างภาพประกอบจาก AI (Gemini Vector Studio)...',
    logTag: 'stage6-ai-image',
    preferredThinkingLevel: ThinkingLevel.LOW,
    attemptTimeoutMs: 70_000,
    modelCascade: STAGE6_SLIDE_MODEL_CASCADE,
    parseResponse: (response) => {
      const cleaned = sanitizeGeneratedSvg(response.text || '');
      if (!cleaned) {
        throw new Error('AI ไม่ได้ส่งคืนโครงสร้างภาพ SVG ที่สมบูรณ์ กรุณาลองกดสร้างใหม่อีกครั้ง');
      }
      return cleaned;
    },
  });

  const base64Svg = Buffer.from(svgMarkup, 'utf-8').toString('base64');
  const imageDataUrl = `data:image/svg+xml;base64,${base64Svg}`;

  return {
    imageDataUrl,
    svgMarkup,
    style,
    promptUsed: cleanPrompt,
    credit: `AI Generated (${style === 'infographic' ? 'Infographic' : style === 'diagram-flowchart' ? 'Diagram' : style === 'minimal-scene' ? 'Minimal Scene' : 'Editorial Vector'} · Gemini)`,
    license: 'AI Generated for Educational Use (สร้างด้วย AI ในระบบ)',
  };
}
