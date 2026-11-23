import type { Cc0ImageCandidate } from '../src/types/studio.ts';

const REQUEST_TIMEOUT_MS = 8500;
const USER_AGENT = 'AICourseStudio/1.0 (Educational CC0 Presentation Studio)';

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
  // Reject raw IPv4 private / loopback / link-local / metadata ranges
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

async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        ...(init.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function searchPexelsCc0(query: string, limit: number): Promise<Cc0ImageCandidate[]> {
  const apiKey = process.env.PEXELS_API_KEY?.trim();
  if (!apiKey) return [];
  try {
    const res = await fetchWithTimeout(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=landscape&per_page=${Math.min(limit, 12)}`,
      { headers: { Authorization: apiKey } }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      photos?: Array<{
        id: number;
        alt?: string;
        photographer?: string;
        src?: { large?: string; medium?: string };
      }>;
    };
    return (json.photos || [])
      .filter((p) => p.src?.large)
      .map((p) => ({
        id: `pexels-${p.id}`,
        url: p.src!.large!,
        thumbUrl: p.src!.medium || p.src!.large!,
        title: p.alt || query,
        credit: `Pexels · ${p.photographer || 'CC0'}`,
        source: 'Pexels',
        license: 'CC0 / Pexels License',
      }));
  } catch {
    return [];
  }
}

async function searchPixabayCc0(query: string, limit: number): Promise<Cc0ImageCandidate[]> {
  const apiKey = process.env.PIXABAY_API_KEY?.trim();
  if (!apiKey) return [];
  try {
    const res = await fetchWithTimeout(
      `https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(query)}&image_type=photo&orientation=horizontal&safesearch=true&per_page=${Math.min(Math.max(limit, 3), 12)}`
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      hits?: Array<{
        id: number;
        tags?: string;
        user?: string;
        webformatURL?: string;
        largeImageURL?: string;
      }>;
    };
    return (json.hits || [])
      .filter((h) => h.largeImageURL || h.webformatURL)
      .map((h) => ({
        id: `pixabay-${h.id}`,
        url: h.largeImageURL || h.webformatURL!,
        thumbUrl: h.webformatURL || h.largeImageURL!,
        title: h.tags || query,
        credit: `Pixabay · ${h.user || 'CC0'}`,
        source: 'Pixabay',
        license: 'CC0 / Pixabay License',
      }));
  } catch {
    return [];
  }
}

async function searchOpenverseCc0(query: string, limit: number): Promise<Cc0ImageCandidate[]> {
  try {
    const url =
      `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}` +
      `&license=cc0,pdm&aspect_ratio=wide&page_size=${Math.min(limit + 4, 14)}`;
    const res = await fetchWithTimeout(url, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      results?: Array<{
        id: string;
        title?: string;
        creator?: string;
        url?: string;
        thumbnail?: string;
        source?: string;
        license?: string;
      }>;
    };

    const items: Cc0ImageCandidate[] = [];
    for (const r of json.results || []) {
      const candidateUrl = r.url || r.thumbnail;
      if (!candidateUrl || !candidateUrl.startsWith('https://')) continue;
      if (/\.(svg|tif|tiff|pdf)$/i.test(candidateUrl)) continue;
      items.push({
        id: `ov-${r.id}`,
        url: r.thumbnail && r.thumbnail.startsWith('https://') ? r.thumbnail : candidateUrl,
        thumbUrl: r.thumbnail || candidateUrl,
        title: (r.title || query).slice(0, 100),
        credit: `${r.source ? r.source.toUpperCase() : 'Openverse'} · ${r.creator || 'Public Domain'} (CC0)`,
        source: r.source || 'Openverse',
        license: (r.license || 'CC0').toUpperCase(),
      });
      if (items.length >= limit) break;
    }
    return items;
  } catch {
    return [];
  }
}

async function searchWikimediaCommonsCc0(query: string, limit: number): Promise<Cc0ImageCandidate[]> {
  try {
    const url =
      'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6' +
      `&gsrsearch=${encodeURIComponent(query + ' filetype:bitmap')}` +
      `&gsrlimit=${Math.min(limit + 6, 15)}` +
      '&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=1200&format=json&origin=*';
    const res = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            pageid: number;
            title?: string;
            imageinfo?: Array<{
              url?: string;
              thumburl?: string;
              mime?: string;
              extmetadata?: {
                LicenseShortName?: { value?: string };
                Artist?: { value?: string };
              };
            }>;
          }
        >;
      };
    };

    const pages = Object.values(json.query?.pages || {});
    const results: Cc0ImageCandidate[] = [];
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const mime = (info.mime || '').toLowerCase();
      if (!mime.includes('jpeg') && !mime.includes('jpg') && !mime.includes('png') && !mime.includes('webp')) {
        continue;
      }
      const imgUrl = info.thumburl || info.url;
      if (!imgUrl || !imgUrl.startsWith('https://')) continue;
      const licenseRaw = (info.extmetadata?.LicenseShortName?.value || 'CC0 / Public Domain').replace(/<[^>]+>/g, '');
      const artistRaw = (info.extmetadata?.Artist?.value || 'Wikimedia Commons')
        .replace(/<[^>]+>/g, '')
        .trim()
        .slice(0, 50);

      results.push({
        id: `wm-${page.pageid}`,
        url: imgUrl,
        thumbUrl: imgUrl,
        title: (page.title || query).replace(/^File:/i, '').replace(/\.[^.]+$/, ''),
        credit: `Wikimedia Commons · ${artistRaw || 'CC0'} (${licenseRaw})`,
        source: 'Wikimedia Commons',
        license: licenseRaw || 'CC0',
      });
      if (results.length >= limit) break;
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * Searches verified CC0 / open-license landscape images using Pexels/Pixabay (if configured),
 * Openverse CC0/PDM API (primary zero-key), and Wikimedia Commons (fallback).
 */
export async function searchCc0Images(rawQuery: string, limit = 6): Promise<Cc0ImageCandidate[]> {
  const cleaned = rawQuery
    .replace(/[^\w\s,-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const query = cleaned || 'university classroom modern learning';

  const pexels = await searchPexelsCc0(query, limit);
  if (pexels.length >= limit) return pexels.slice(0, limit);

  const pixabay = await searchPixabayCc0(query, limit - pexels.length);
  const combinedPaid = [...pexels, ...pixabay];
  if (combinedPaid.length >= limit) return combinedPaid.slice(0, limit);

  const openverse = await searchOpenverseCc0(query, limit - combinedPaid.length);
  const withOv = [...combinedPaid, ...openverse];
  if (withOv.length >= Math.min(limit, 3)) return withOv.slice(0, limit);

  const wikimedia = await searchWikimediaCommonsCc0(query, limit - withOv.length);
  const finalList = [...withOv, ...wikimedia];

  // Broad fallback if hyper-specific keyword returned 0 hits
  if (finalList.length === 0 && query.split(' ').length > 2) {
    const broader = query.split(' ').slice(0, 2).join(' ');
    const broadOv = await searchOpenverseCc0(broader, limit);
    if (broadOv.length > 0) return broadOv.slice(0, limit);
    const broadWm = await searchWikimediaCommonsCc0(broader, limit);
    if (broadWm.length > 0) return broadWm.slice(0, limit);
  }

  return finalList.slice(0, limit);
}

/**
 * SSRF-safe server-side proxy that fetches a remote HTTPS image and converts it
 * to a base64 Data URL so PptxGenJS can embed CC0 photos cleanly without CORS failures.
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
    headers: { Accept: 'image/jpeg,image/png,*/*;q=0.8' },
  });
  if (!response.ok) {
    throw new Error(`ไม่สามารถดาวน์โหลดรูปภาพได้ (HTTP ${response.status})`);
  }

  const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!contentType.startsWith('image/')) {
    throw new Error('ปลายทางไม่ใช่ไฟล์รูปภาพ');
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > 6 * 1024 * 1024) {
    throw new Error('ขนาดรูปภาพเกิน 6 MB');
  }

  return {
    dataUrl: `data:${contentType};base64,${buffer.toString('base64')}`,
    mimeType: contentType,
  };
}
