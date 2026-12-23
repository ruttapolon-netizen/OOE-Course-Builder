import type { Cc0ImageCandidate } from '../src/types/studio.ts';

const REQUEST_TIMEOUT_MS = 9000;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const NOISY_IMAGE_TERMS = [
  'coat of arms',
  'flag of',
  'european union',
  'eu flag',
  'eu logo',
  'euro flag',
  'europe flag',
  'european parliament',
  'brussels',
  'c40',
  'flag',
  'politics',
  'election',
  'protest',
  'gravestone',
  'tombstone',
  'cemetery',
  'herbarium',
  'specimen',
  'holotype',
  'signature of',
  'autograph',
  'postage stamp',
  'coin obverse',
  'screenshot',
  'locator map',
  'blank map',
  'logo',
  'emblem',
  'seal of',
  'mugshot',
  'watermark',
  'vector icon',
  'clipart',
];

const PEOPLE_VISUAL_TERMS = new Set([
  'student',
  'students',
  'people',
  'person',
  'team',
  'teamwork',
  'employee',
  'employees',
  'worker',
  'workers',
  'customer',
  'customers',
  'businessperson',
  'professionals',
  'entrepreneur',
  'meeting',
  'collaboration',
  'doctor',
  'nurse',
  'chef',
  'teacher',
  'presenter',
  'manager',
  'leader',
  'woman',
  'man',
  'youth',
]);

const REGION_ALREADY_SPECIFIED = new Set([
  'asian',
  'thai',
  'thailand',
  'bangkok',
  'southeast',
  'japanese',
  'korean',
  'chinese',
]);

function isAllowedPexelsOrPixabayUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return (
      host === 'images.pexels.com' ||
      host.endsWith('.pexels.com') ||
      host === 'pexels.com' ||
      host === 'cdn.pixabay.com' ||
      host.endsWith('.pixabay.com') ||
      host === 'pixabay.com'
    );
  } catch {
    return false;
  }
}

const GENERIC_STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'into',
  'about',
  'photo',
  'photos',
  'image',
  'images',
  'picture',
  'pictures',
  'stock',
  'free',
  'download',
  'best',
  'royalty',
  'pexels',
  'pixabay',
  'hd',
  '4k',
  'scene',
  'concept',
  'modern',
  'clean',
  'minimal',
  'editorial',
  'background',
]);

// Thai-to-English visual keyword dictionary so Thai slide titles & Thai search terms match Pixabay/Pexels accurately
const THAI_VISUAL_TERMS: Array<[RegExp, string]> = [
  [/วัตถุระเบิด|ดินระเบิด|ระเบิด|ดอกไม้ไฟ|ประทัด/g, 'explosive fireworks spark industrial hazard'],
  [/ก๊าซไวไฟ|ก๊าซพิษ|ถังก๊าซ|ก๊าซธรรมชาติ|แก๊ส|ก๊าซ/g, 'industrial gas cylinders tanks pipeline'],
  [/ของเหลวไวไฟ|ปิโตรเลียม|น้ำมันเชื้อเพลิง|น้ำมันดิบ|โรงกลั่น|น้ำมัน/g, 'oil refinery petroleum fuel tanker barrels'],
  [/วัตถุไวไฟ|ของแข็งไวไฟ|ติดไฟง่าย|อัคคีภัย|เพลิงไหม้/g, 'fire flame industrial fire safety extinguisher'],
  [/สารออกซิไดซ์|เปอร์ออกไซด์|ออกซิไดส์/g, 'chemical laboratory flasks oxidation industrial'],
  [/สารพิษ|วัตถุมีพิษ|สารติดเชื้อ|ชีวภาพ/g, 'biohazard laboratory protective suit chemical'],
  [/กัมมันตรังสี|นิวเคลียร์|รังสี/g, 'radiation nuclear safety industrial plant'],
  [/สารกัดกร่อน|กรด|ด่าง|แบตเตอรี่/g, 'industrial chemical drums acid laboratory battery'],
  [/วัตถุอันตราย|สินค้าอันตราย|สารเคมีอันตราย|สารเคมี|เคมีภัณฑ์/g, 'chemical hazard drums industrial tanker'],
  [/มาตรฐาน\s*ISO|ISO\s*\d+|รับรองมาตรฐาน|การรับรองคุณภาพ/gi, 'iso certification quality audit inspection'],
  [/ห้องเย็น|ควบคุมอุณหภูมิ|โซ่ความเย็น|แช่แข็ง/g, 'cold storage refrigerated truck logistics'],
  [/รถไฟ|ขนส่งทางราง|ทางราง/g, 'freight cargo train railway logistics'],
  [/โลจิสติกส์|ซัพพลายเชน|ห่วงโซ่อุปทาน/g, 'logistics supply chain'],
  [/คลังสินค้า|สต็อก|สินค้าคงคลัง/g, 'warehouse storage shelves'],
  [/ตู้คอนเทนเนอร์|คอนเทนเนอร์/g, 'cargo shipping containers'],
  [/ท่าเรือ|ขนส่งทางเรือ|เดินเรือ/g, 'cargo ship container port'],
  [/ขนส่งทางอากาศ|เครื่องบินขนส่ง/g, 'air cargo freight airplane'],
  [/รถบรรทุก|ขนส่งทางบก|การขนส่ง|จัดส่ง/g, 'freight delivery truck highway'],
  [/ศุลกากร|นำเข้า|ส่งออก|ผ่านแดน/g, 'customs shipping port logistics'],
  [/บรรจุภัณฑ์|แพ็คเกจ|กล่องพัสดุ|พัสดุ/g, 'cardboard shipping boxes packaging'],
  [/ฉลาก|สัญลักษณ์เตือน|ป้ายเตือน|เครื่องหมาย/g, 'warning safety sign industrial label'],
  [/กฎระเบียบ|กฎหมาย|ข้อบังคับ|นโยบาย|สัญญา/g, 'legal contract signing documents'],
  [/มาตรฐาน|คุณภาพ|ตรวจสอบ/gi, 'quality inspection checklist'],
  [/ความปลอดภัย|อาชีวอนามัย|อุปกรณ์ป้องกัน/g, 'industrial safety helmet vest'],
  [/การสื่อสารด้วยภาพ|สื่อสารด้วยภาพ/g, 'visual communication graphic design'],
  [/กราฟิก|ออกแบบ|ดีไซน์|จัดหน้า/g, 'graphic design studio workspace'],
  [/ถ่ายภาพ|กล้อง|ภาพถ่าย|องค์ประกอบภาพ/g, 'camera photography studio'],
  [/สี|ทฤษฎีสี|โทนสี/g, 'color palette swatches design'],
  [/ตัวอักษร|ฟอนต์|ไทโปกราฟี/g, 'typography print design'],
  [/วิดีโอ|ตัดต่อ|ภาพยนตร์|สตอรี่บอร์ด/g, 'video editing filmmaking camera'],
  [/สื่อดิจิทัล|โซเชียลมีเดีย|ออนไลน์/g, 'social media digital smartphone'],
  [/การตลาด|โฆษณา|แบรนด์|ผู้บริโภค/g, 'digital marketing strategy laptop'],
  [/ลูกค้า|บริการ|ค้าปลีก|ร้านค้า/g, 'retail customer shopping store'],
  [/การเงิน|บัญชี|งบการเงิน|ต้นทุน|ภาษี|งบประมาณ/g, 'financial accounting calculator desk'],
  [/การลงทุน|หุ้น|เศรษฐกิจ|ธนาคาร/g, 'finance stock market chart'],
  [/ข้อมูล|วิเคราะห์ข้อมูล|สถิติ|แดชบอร์ด|บิ๊กดาต้า/g, 'data analytics dashboard laptop'],
  [/ปัญญาประดิษฐ์|เอไอ|อัตโนมัติ|หุ่นยนต์/g, 'artificial intelligence futuristic technology'],
  [/คอมพิวเตอร์|ซอฟต์แวร์|โปรแกรม|โค้ด|เทคโนโลยี/g, 'software coding computer screen'],
  [/ความปลอดภัยไซเบอร์|ไซเบอร์|เครือข่าย/g, 'cybersecurity network server'],
  [/บริหาร|จัดการ|กลยุทธ์|วางแผน|องค์กร|ผู้นำ/g, 'business strategy planning meeting'],
  [/ทีมงาน|ประชุม|ระดมสมอง|ร่วมมือ/g, 'business team collaboration meeting'],
  [/ผู้ประกอบการ|สตาร์ทอัพ|ธุรกิจ|การค้า/g, 'entrepreneur startup office'],
  [/ทรัพยากรมนุษย์|บุคลากร|พนักงาน/g, 'office teamwork professionals'],
  [/ความเสี่ยง|วิกฤต|ปัญหา|แก้ไขปัญหา/g, 'business risk analysis planning'],
  [/สิ่งแวดล้อม|ยั่งยืน|สีเขียว|พลังงาน/g, 'sustainable green energy environment'],
  [/โรงงาน|การผลิต|อุตสาหกรรม|เครื่องจักร/g, 'industrial factory manufacturing'],
  [/การเกษตร|เกษตร|ฟาร์ม/g, 'modern agriculture farm field'],
  [/อาหาร|โภชนาการ|ครัว|เชฟ/g, 'fresh food culinary kitchen'],
  [/สุขภาพ|การแพทย์|โรงพยาบาล|พยาบาล/g, 'medical healthcare hospital doctor'],
  [/ท่องเที่ยว|โรงแรม|การบิน|บริการ/g, 'travel tourism hotel hospitality'],
  [/สถาปัตยกรรม|ก่อสร้าง|วิศวกรรม|อาคาร/g, 'architecture engineering blueprint'],
  [/นวัตกรรม|สร้างสรรค์|ไอเดีย/g, 'creative innovation workspace'],
  [/กรณีศึกษา|ตัวอย่าง|ปฏิบัติจริง/g, 'case study business analysis desk'],
  [/สรุป|ทบทวน|คำถาม|แบบฝึกหัด/g, 'notebook checklist review desk'],
];

/**
 * Extracts a canonical photo identity from Pexels/Pixabay URLs so different resolution
 * query parameters of the exact same photo are strictly deduplicated across a slide deck.
 */
export function extractCanonicalPhotoId(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  const pexelsMatch =
    trimmed.match(/pexels-photo-(\d+)/i) || trimmed.match(/pexels\.com\/photos\/(\d+)/i);
  if (pexelsMatch) return `pexels-${pexelsMatch[1]}`;
  const pixabayMatch =
    trimmed.match(/cdn\.pixabay\.com\/photo\/[^?]+\/([^/?#]+?)(?:_\d+)?\.[a-z]+/i) ||
    trimmed.match(/pixabay\.com\/photos\/[^/?#]*-(\d+)\/?/i);
  if (pixabayMatch) return `pixabay-${pixabayMatch[1].toLowerCase()}`;
  try {
    const u = new URL(trimmed);
    return `${u.hostname.toLowerCase()}${u.pathname.toLowerCase()}`;
  } catch {
    return trimmed.toLowerCase();
  }
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().trim();
  if (
    lower === 'localhost' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9',
        ...(init.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Converts a mixed Thai/English slide keyword or title into clean, concise English
 * photography search keywords optimized for Pexels and Pixabay.
 */
export function buildEnglishPhotoQuery(rawQuery: string): string {
  const input = (rawQuery || '').trim();
  if (!input) return 'business desk notebook';

  // Extract existing ASCII English words first
  const englishWords = input
    .replace(/[^a-zA-Z0-9\s-]+/g, ' ')
    .replace(/\b[A-Z]{2,6}\d{3,6}\b/g, ' ') // strip course codes like LSM13267
    .replace(/\b(?:SLO|CLO|LO)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Extract English translations for any Thai domain terms present
  const thaiMapped: string[] = [];
  if (/[\u0E00-\u0E7F]/.test(input)) {
    for (const [pattern, english] of THAI_VISUAL_TERMS) {
      pattern.lastIndex = 0;
      if (pattern.test(input)) {
        thaiMapped.push(english);
        if (thaiMapped.length >= 2) break;
      }
    }
  }

  const combined = `${englishWords} ${thaiMapped.join(' ')}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !GENERIC_STOP_WORDS.has(w));

  const deduped: string[] = [];
  for (const w of combined) {
    if (!deduped.includes(w)) deduped.push(w);
    if (deduped.length >= 5) break;
  }

  // Bias human/character scenes toward relatable Asian/Thai contexts when no region is specified
  const hasPeopleTerm = deduped.some((w) => PEOPLE_VISUAL_TERMS.has(w));
  const hasRegionTerm = deduped.some((w) => REGION_ALREADY_SPECIFIED.has(w));
  if (hasPeopleTerm && !hasRegionTerm) {
    deduped.unshift('asian');
    if (deduped.length > 5) deduped.pop();
  }

  return deduped.join(' ') || 'business desk notebook';
}

function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !GENERIC_STOP_WORDS.has(w));
}

function isNoisyCandidateTitle(title: string, queryLower: string): boolean {
  const lower = (title || '').toLowerCase();
  for (const term of NOISY_IMAGE_TERMS) {
    if (lower.includes(term) && !queryLower.includes(term)) {
      return true;
    }
  }
  return false;
}

function scoreCandidateRelevance(
  candidate: Cc0ImageCandidate,
  tokens: string[],
  extraHaystack = '',
  width?: number,
  height?: number
): number {
  const haystack = `${candidate.title || ''} ${candidate.sourceUrl || ''} ${extraHaystack}`.toLowerCase();
  let score = 0;
  let matchedCount = 0;

  for (const token of tokens) {
    if (haystack.includes(token)) {
      score += 14;
      matchedCount += 1;
    } else if (token.length >= 5 && haystack.includes(token.slice(0, token.length - 1))) {
      score += 7;
      matchedCount += 1;
    }
  }

  // Reward candidates that match multiple query keywords simultaneously
  if (matchedCount >= 2) score += 12;
  if (matchedCount >= 3) score += 10;

  // Reward Asian / Thai relatable photography when depicting people and heavily penalize EU/flag/C40 imagery
  if (/\b(?:asian|thai|thailand|bangkok|east asian|southeast asian)\b/.test(haystack)) {
    score += 14;
  }
  if (/\b(?:european union|eu flag|eu logo|c40|brussels|flag)\b/.test(haystack)) {
    score -= 60;
  }

  // Prefer crisp horizontal editorial photography for 16:9 slides
  if (width && height && width > 0 && height > 0) {
    const ratio = width / height;
    if (ratio >= 1.25 && ratio <= 2.0) {
      score += 10;
    } else if (ratio >= 1.0 && ratio < 1.25) {
      score += 3;
    } else if (ratio < 0.85) {
      score -= 10;
    }
    if (width >= 900) score += 4;
  }

  return score;
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function humanizeSlug(slug: string): string {
  return slug
    .replace(/[-_]+/g, ' ')
    .replace(/\b\d+\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanPhotographerName(raw: string): string {
  const cleaned = raw
    .replace(/^pexels-/i, '')
    .replace(/-\d+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  if (!cleaned) return 'Photographer';
  return cleaned
    .split(' ')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

// =============================================================================
// 1. OFFICIAL API SEARCH (used automatically when PEXELS_API_KEY / PIXABAY_API_KEY exist)
// =============================================================================
async function searchPexelsOfficialApi(
  query: string,
  limit: number,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Cc0ImageCandidate[]> {
  const apiKey = process.env.PEXELS_API_KEY?.trim();
  if (!apiKey) return [];
  try {
    const res = await fetchWithTimeout(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=landscape&per_page=${Math.min(limit + 6, 20)}`,
      { headers: { Authorization: apiKey } },
      timeoutMs
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      photos?: Array<{
        id: number;
        url?: string;
        alt?: string;
        width?: number;
        height?: number;
        photographer?: string;
        src?: { large2x?: string; large?: string; medium?: string };
      }>;
    };
    const tokens = tokenizeQuery(query);
    return (json.photos || [])
      .filter((p) => p.src?.large || p.src?.large2x)
      .map((p) => {
        const item: Cc0ImageCandidate = {
          id: `pexels-${p.id}`,
          url: p.src!.large2x || p.src!.large!,
          thumbUrl: p.src!.medium || p.src!.large!,
          title: p.alt || query,
          credit: `Pexels · ${p.photographer || 'Photographer'}`,
          source: 'Pexels',
          license: 'Pexels Free License (CC0)',
          sourceUrl: p.url || `https://www.pexels.com/photo/${p.id}/`,
        };
        return { item, score: scoreCandidateRelevance(item, tokens, p.url || '', p.width, p.height) };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((x) => x.item);
  } catch {
    return [];
  }
}

async function searchPixabayOfficialApi(
  query: string,
  limit: number,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Cc0ImageCandidate[]> {
  const apiKey = process.env.PIXABAY_API_KEY?.trim();
  if (!apiKey) return [];
  try {
    const res = await fetchWithTimeout(
      `https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(query)}&image_type=photo&orientation=horizontal&safesearch=true&per_page=${Math.min(Math.max(limit + 6, 8), 20)}`,
      {},
      timeoutMs
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      hits?: Array<{
        id: number;
        pageURL?: string;
        tags?: string;
        user?: string;
        imageWidth?: number;
        imageHeight?: number;
        webformatURL?: string;
        largeImageURL?: string;
      }>;
    };
    const tokens = tokenizeQuery(query);
    return (json.hits || [])
      .filter((h) => h.largeImageURL || h.webformatURL)
      .map((h) => {
        const item: Cc0ImageCandidate = {
          id: `pixabay-${h.id}`,
          url: h.largeImageURL || h.webformatURL!,
          thumbUrl: h.webformatURL || h.largeImageURL!,
          title: h.tags || query,
          credit: `Pixabay · ${h.user || 'Contributor'}`,
          source: 'Pixabay',
          license: 'Pixabay Content License (CC0)',
          sourceUrl: h.pageURL || `https://pixabay.com/photos/${h.id}/`,
        };
        return {
          item,
          score: scoreCandidateRelevance(item, tokens, h.pageURL || '', h.imageWidth, h.imageHeight),
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((x) => x.item);
  } catch {
    return [];
  }
}

// =============================================================================
// 2. LIVE PEXELS & PIXABAY PHOTO INDEX SEARCH (zero-key, strictly Pexels & Pixabay CDN)
// =============================================================================
interface BingImageHit {
  murl: string;
  purl?: string;
  t?: string;
}

async function queryBingImageIndex(
  searchPhrase: string,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<BingImageHit[]> {
  try {
    const url =
      `https://www.bing.com/images/search?q=${encodeURIComponent(searchPhrase)}` +
      `&qft=+filterui:aspect-wide+filterui:photo-photo`;
    const res = await fetchWithTimeout(
      url,
      {
        headers: { Accept: 'text/html,application/xhtml+xml' },
      },
      timeoutMs
    );
    if (!res.ok) return [];
    const html = await res.text();
    const matches = [...html.matchAll(/\bm="(\{&quot;[^"]+\})"/g)];
    const hits: BingImageHit[] = [];
    for (const m of matches) {
      try {
        const obj = JSON.parse(decodeHtmlEntities(m[1])) as {
          murl?: string;
          purl?: string;
          t?: string;
        };
        if (obj.murl && obj.murl.startsWith('https://')) {
          hits.push({ murl: obj.murl, purl: obj.purl, t: obj.t });
        }
      } catch {
        // ignore malformed item
      }
    }
    return hits;
  } catch {
    return [];
  }
}

async function searchPexelsIndexed(
  query: string,
  limit: number,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Cc0ImageCandidate[]> {
  const hits = await queryBingImageIndex(`${query} pexels`, timeoutMs);
  const queryLower = query.toLowerCase();
  const tokens = tokenizeQuery(query);
  const seenIds = new Set<string>();
  const scored: Array<{ item: Cc0ImageCandidate; score: number }> = [];

  for (let idx = 0; idx < hits.length; idx++) {
    const hit = hits[idx];
    // Strictly accept verified Pexels CDN photographs ONLY
    const idMatch = hit.murl.match(
      /^https:\/\/images\.pexels\.com\/photos\/(\d+)\/pexels-photo-\1\.(?:jpeg|jpg|png|webp)/i
    );
    if (!idMatch) continue;
    const photoId = idMatch[1];
    if (seenIds.has(photoId)) continue;
    seenIds.add(photoId);

    const rawTitle = (hit.t || '').trim();
    if (isNoisyCandidateTitle(rawTitle, queryLower)) continue;

    // Extract photographer from dl=pexels-<photographer>-<id>.jpg if available
    const dlMatch = hit.murl.match(/dl=([^&]+)/i);
    const photographer = dlMatch
      ? cleanPhotographerName(decodeURIComponent(dlMatch[1]).replace(/\.[a-z]+$/i, ''))
      : 'Photographer';

    // Extract descriptive slug from purl if it points to a photo page
    let slugTitle = '';
    const pageSlugMatch = (hit.purl || '').match(/pexels\.com\/photo\/([a-z0-9-]+)-\d+/i);
    if (pageSlugMatch) {
      slugTitle = humanizeSlug(pageSlugMatch[1]);
    }

    const cleanTitle =
      slugTitle ||
      rawTitle
        .replace(/·\s*100%\s*Free Download.*/i, '')
        .replace(/Download\s+The\s+BEST\s+Free.*/i, '')
        .replace(/\s*[-|·]\s*Pexels.*$/i, '')
        .trim() ||
      query;

    const normalizedUrl = `https://images.pexels.com/photos/${photoId}/pexels-photo-${photoId}.jpeg?auto=compress&cs=tinysrgb&w=1260`;
    const thumbUrl = `https://images.pexels.com/photos/${photoId}/pexels-photo-${photoId}.jpeg?auto=compress&cs=tinysrgb&w=600`;
    const sourceUrl =
      hit.purl && /pexels\.com\/photo\//i.test(hit.purl)
        ? hit.purl
        : `https://www.pexels.com/photo/${photoId}/`;

    const item: Cc0ImageCandidate = {
      id: `pexels-${photoId}`,
      url: normalizedUrl,
      thumbUrl,
      title: cleanTitle.slice(0, 100),
      credit: `Pexels · ${photographer}`,
      source: 'Pexels',
      license: 'Pexels Free License (CC0)',
      sourceUrl,
    };

    // Preserve search engine topical rank while boosting direct keyword matches
    const rankBonus = Math.max(0, 18 - idx);
    const relevance = scoreCandidateRelevance(item, tokens, `${rawTitle} ${hit.purl || ''} ${slugTitle}`);
    scored.push({ item, score: relevance + rankBonus });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.item);
}

async function searchPixabayIndexed(
  query: string,
  limit: number,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Cc0ImageCandidate[]> {
  const hits = await queryBingImageIndex(`${query} pixabay`, timeoutMs);
  const queryLower = query.toLowerCase();
  const tokens = tokenizeQuery(query);
  const seenIds = new Set<string>();
  const scored: Array<{ item: Cc0ImageCandidate; score: number }> = [];

  for (let idx = 0; idx < hits.length; idx++) {
    const hit = hits[idx];
    // Strictly accept verified Pixabay CDN photos ONLY
    if (!/^https:\/\/cdn\.pixabay\.com\/photo\/\d{4}\/\d{2}\/\d{2}\//i.test(hit.murl)) continue;
    // Skip video thumbnails and vector/clipart pages to keep crisp real photography
    if (/pixabay\.com\/(?:videos|vectors|gifs)\//i.test(hit.purl || '')) continue;
    if (/\.(svg|gif)$/i.test(hit.murl)) continue;

    const idMatch =
      hit.murl.match(/-(\d+)_(?:1280|960_720|640)\.(?:jpg|jpeg|png|webp)$/i) ||
      (hit.purl || '').match(/-(\d+)\/?$/);
    const photoId = idMatch ? idMatch[1] : `idx-${idx}`;
    if (seenIds.has(photoId)) continue;
    seenIds.add(photoId);

    const rawTitle = (hit.t || '').trim();
    if (/stock video|free video/i.test(rawTitle)) continue;
    if (isNoisyCandidateTitle(rawTitle, queryLower)) continue;

    // Pixabay photo page URLs carry ultra-descriptive tags right in the slug!
    const slugMatch = (hit.purl || '').match(/pixabay\.com\/(?:photos|illustrations)\/([a-z0-9-]+)-\d+/i);
    const slugWords = slugMatch ? humanizeSlug(slugMatch[1]) : '';
    const filenameMatch = hit.murl.match(/\/([a-z0-9-]+)-\d+_/i);
    const fileWord = filenameMatch ? humanizeSlug(filenameMatch[1]) : '';

    const cleanTitle =
      slugWords ||
      rawTitle
        .replace(/\s*[-–|]\s*Free\s+(?:photo|image|stock).*$/i, '')
        .replace(/^Download\s+/i, '')
        .replace(/\s*[-–|]\s*Pixabay.*$/i, '')
        .trim() ||
      fileWord ||
      query;

    const isIllustration = /pixabay\.com\/illustrations\//i.test(hit.purl || '');
    const isHighRes = /_1280\.|_960_720\./i.test(hit.murl);

    const item: Cc0ImageCandidate = {
      id: `pixabay-${photoId}`,
      url: hit.murl,
      thumbUrl: hit.murl,
      title: cleanTitle.slice(0, 100),
      credit: 'Pixabay',
      source: 'Pixabay',
      license: 'Pixabay Content License (CC0)',
      sourceUrl:
        hit.purl && /pixabay\.com\//i.test(hit.purl)
          ? hit.purl
          : `https://pixabay.com/photos/${photoId}/`,
    };

    const rankBonus = Math.max(0, 18 - idx) + (isHighRes ? 6 : 0) - (isIllustration ? 8 : 0);
    const relevance = scoreCandidateRelevance(
      item,
      tokens,
      `${slugWords} ${fileWord} ${rawTitle}`
    );
    scored.push({ item, score: relevance + rankBonus });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.item);
}

function interleaveAndDedupe(
  pexelsList: Cc0ImageCandidate[],
  pixabayList: Cc0ImageCandidate[],
  limit: number
): Cc0ImageCandidate[] {
  const seen = new Set<string>();
  const out: Cc0ImageCandidate[] = [];
  const maxLen = Math.max(pexelsList.length, pixabayList.length);

  for (let i = 0; i < maxLen && out.length < limit; i++) {
    for (const candidate of [pexelsList[i], pixabayList[i]]) {
      if (!candidate) continue;
      if (!isAllowedPexelsOrPixabayUrl(candidate.url)) continue;
      const key = candidate.id || candidate.url;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(candidate);
      if (out.length >= limit) break;
    }
  }
  return out;
}

async function runPexelsAndPixabaySearch(
  query: string,
  limit: number,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Cc0ImageCandidate[]> {
  const half = Math.max(4, Math.ceil(limit * 0.65));

  // 1) Try official Pexels + Pixabay APIs in parallel if API keys are configured
  const [apiPexels, apiPixabay] = await Promise.all([
    searchPexelsOfficialApi(query, half, timeoutMs),
    searchPixabayOfficialApi(query, half, timeoutMs),
  ]);
  const apiCombined = interleaveAndDedupe(apiPexels, apiPixabay, limit);
  if (apiCombined.length >= Math.min(limit, 6)) {
    return apiCombined;
  }

  // 2) Live Pexels + Pixabay photo index search (strictly images.pexels.com & cdn.pixabay.com)
  const [idxPexels, idxPixabay] = await Promise.all([
    apiPexels.length >= half ? Promise.resolve(apiPexels) : searchPexelsIndexed(query, half, timeoutMs),
    apiPixabay.length >= half ? Promise.resolve(apiPixabay) : searchPixabayIndexed(query, half, timeoutMs),
  ]);

  return interleaveAndDedupe(idxPexels, idxPixabay, limit);
}

const DIVERSE_SAFE_FALLBACK_QUERIES = [
  'asian professionals office laptop',
  'modern architecture workspace desk',
  'industrial logistics cargo container',
  'data analytics computer screen',
  'asian university students library study',
  'quality inspection warehouse clipboard',
  'technology innovation laboratory workspace',
  'sustainable city infrastructure aerial',
  'business team strategy whiteboard asian',
  'delivery transport highway bridge',
];

export interface SearchCc0Options {
  timeoutMs?: number;
  maxFallbacks?: number;
}

/**
 * Searches verified, content-matched landscape photographs strictly from
 * Pexels and Pixabay ONLY (never Openverse or Wikimedia).
 * Supports `excludeIds` so callers can guarantee zero duplicate photos across a full deck.
 */
export async function searchCc0Images(
  rawQuery: string,
  limit = 8,
  excludeIds?: Set<string>,
  options?: SearchCc0Options
): Promise<Cc0ImageCandidate[]> {
  const timeoutMs = options?.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const maxFallbacks = options?.maxFallbacks;

  const isExcluded = (cand: Cc0ImageCandidate): boolean => {
    if (!excludeIds || excludeIds.size === 0) return false;
    const canon = extractCanonicalPhotoId(cand.url);
    return excludeIds.has(cand.id) || excludeIds.has(cand.url) || (Boolean(canon) && excludeIds.has(canon));
  };

  const primaryQuery = buildEnglishPhotoQuery(rawQuery);
  const fetchSize = excludeIds && excludeIds.size > 0 ? Math.min(24, limit + 10) : limit;
  const rawResults = await runPexelsAndPixabaySearch(primaryQuery, fetchSize, timeoutMs);

  const merged: Cc0ImageCandidate[] = [];
  const seen = new Set<string>();
  const addItems = (items: Cc0ImageCandidate[]) => {
    for (const item of items) {
      const canon = extractCanonicalPhotoId(item.url) || item.id;
      if (seen.has(item.id) || seen.has(canon) || isExcluded(item)) continue;
      seen.add(item.id);
      seen.add(canon);
      merged.push(item);
      if (merged.length >= limit) break;
    }
  };

  addItems(rawResults);
  if (merged.length >= Math.min(limit, 4) || maxFallbacks === 0) {
    return merged.slice(0, limit);
  }

  // Smart broader fallback (STILL strictly Pexels & Pixabay) using core concrete nouns
  const words = primaryQuery.split(/\s+/).filter((w) => w.length >= 3);
  const fallbackQueries: string[] = [];
  if (words.length >= 3) {
    fallbackQueries.push(words.slice(0, 2).join(' '));
    fallbackQueries.push(words.slice(-2).join(' '));
  } else if (words.length === 2) {
    fallbackQueries.push(words[0]);
    fallbackQueries.push(words[1]);
  }
  // If we still need fresh unique photos when excludeIds is large, add rotating safe queries
  if (excludeIds && excludeIds.size > 0) {
    const startIdx = excludeIds.size % DIVERSE_SAFE_FALLBACK_QUERIES.length;
    fallbackQueries.push(
      DIVERSE_SAFE_FALLBACK_QUERIES[startIdx],
      DIVERSE_SAFE_FALLBACK_QUERIES[(startIdx + 3) % DIVERSE_SAFE_FALLBACK_QUERIES.length]
    );
  }

  const effectiveFallbacks =
    typeof maxFallbacks === 'number' && maxFallbacks >= 0
      ? fallbackQueries.slice(0, maxFallbacks)
      : fallbackQueries;

  for (const fq of effectiveFallbacks) {
    if (merged.length >= limit) break;
    const more = await runPexelsAndPixabaySearch(fq, Math.min(16, limit * 2), timeoutMs);
    addItems(more);
  }

  return merged.slice(0, limit);
}

function detectImageMimeFromBuffer(buffer: Buffer, fallbackUrl: string): string | null {
  if (buffer.byteLength >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.byteLength >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    buffer.byteLength >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buffer.byteLength >= 6 && buffer.toString('ascii', 0, 3) === 'GIF') {
    return 'image/gif';
  }
  if (/\.png(?:\?|$)/i.test(fallbackUrl)) return 'image/png';
  if (/\.webp(?:\?|$)/i.test(fallbackUrl)) return 'image/webp';
  if (/\.(?:jpe?g)(?:\?|$)/i.test(fallbackUrl)) return 'image/jpeg';
  return null;
}

/**
 * SSRF-safe server-side proxy that fetches a remote HTTPS image (including Pexels & Pixabay CDN)
 * and converts it to a base64 Data URL so PptxGenJS can embed photos cleanly without CORS issues.
 */
export async function fetchSafeImageAsDataUrl(rawUrl: string): Promise<{
  dataUrl: string;
  mimeType: string;
}> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL รูปภาพไม่ถูกต้อง');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('อนุญาตเฉพาะลิงก์รูปภาพ HTTPS เท่านั้น');
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new Error('ไม่อนุญาตให้เข้าถึงโฮสต์ภายในเครือข่าย');
  }

  const response = await fetchWithTimeout(parsed.toString(), {
    headers: { Accept: 'image/jpeg,image/png,image/webp,*/*;q=0.8' },
  });
  if (!response.ok) {
    throw new Error(`ไม่สามารถดาวน์โหลดรูปภาพได้ (HTTP ${response.status})`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > 6 * 1024 * 1024) {
    throw new Error('ขนาดรูปภาพเกิน 6 MB');
  }

  const headerType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const mimeType = headerType.startsWith('image/')
    ? headerType
    : detectImageMimeFromBuffer(buffer, parsed.pathname);

  if (!mimeType) {
    throw new Error('ปลายทางไม่ใช่ไฟล์รูปภาพ');
  }

  return {
    dataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`,
    mimeType,
  };
}
