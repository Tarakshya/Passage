'use client';

// A photo for the top of a stop's plans, credited with a link back to Wikipedia.
// First choice: the most-viewed landmark with a photo within 10 km of the stop (London → the
// Houses of Parliament and Big Ben, North Goa → a beach or fort), from Wikipedia's map search and
// page views. If none fits, the city's own page photo. Remembered on the phone for a week.

export interface CityPhoto { src: string; page: string; title?: string }

const WEEK = 7 * 864e5;
// "photo2": the landmark search replaced the older city-only lookup, so earlier "no photo" answers
// (such as for North Goa) are not reused.
const key = (name: string, country: string) => `passage:photo2:${name.toLowerCase()}|${country}`;

interface GeoPage {
  pageid: number; title: string; description?: string;
  thumbnail?: { source: string; width: number; height: number };
  pageviews?: Record<string, number | null>;
}

/** Not a photo of a place: maps, flags, seals, logos, diagrams. */
const NOT_A_PHOTO = /(?:^|[^a-z])(map|locator|flag|seal|logo|coat[_ ]of[_ ]arms|emblem|diagram)(?:[^a-z]|$)|\.svg/i;
/** Pages that are areas, not landmarks: districts, wards, villages, constituencies. */
const NOT_A_LANDMARK = /(district|taluka|tehsil|constituency|ward|village|census town|municipality|neighbourhood|suburb|railway station|bus station)/i;

/** The page with a photo that people read most, near a point. Exported for tests. */
export function pickLandmark(pages: GeoPage[]): GeoPage | null {
  const views = (p: GeoPage) => Object.values(p.pageviews ?? {}).reduce<number>((a, v) => a + (v ?? 0), 0);
  const ok = pages.filter(p => p.thumbnail && p.thumbnail.width >= 600 && p.thumbnail.width >= p.thumbnail.height * 0.75
    && !NOT_A_PHOTO.test(decodeURIComponent(p.thumbnail.source.split('/').pop() ?? ''))
    && !NOT_A_LANDMARK.test(`${p.title} ${p.description ?? ''}`));
  ok.sort((a, b) => views(b) - views(a));
  return ok[0] ?? null;
}

async function landmark(lat: number, lng: number): Promise<CityPhoto | null> {
  const q = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*',
    generator: 'geosearch', ggscoord: `${lat}|${lng}`, ggsradius: '10000', ggslimit: '40',
    prop: 'pageimages|pageviews|description', piprop: 'thumbnail', pithumbsize: '1200', pilicense: 'free', pvipdays: '30',
  });
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${q}`, { headers: { accept: 'application/json' } });
  if (!res.ok) return null;
  const pages = ((await res.json()) as { query?: { pages?: GeoPage[] } }).query?.pages ?? [];
  const best = pickLandmark(pages);
  if (!best?.thumbnail || !/^https:\/\/upload\.wikimedia\.org\//.test(best.thumbnail.source)) return null;
  return { src: best.thumbnail.source, page: `https://en.m.wikipedia.org/?curid=${best.pageid}`, title: best.title };
}

interface Summary {
  type?: string; title?: string; description?: string; extract?: string;
  thumbnail?: { source: string; width: number }; originalimage?: { source: string; width: number };
  content_urls?: { mobile?: { page?: string }; desktop?: { page?: string } };
}

/** A big-enough version of the page's lead image, never wider than the original. */
function sized(s: Summary): string | null {
  const o = s.originalimage, t = s.thumbnail;
  if (!o && !t) return null;
  if (o && o.width <= 1400) return o.source;
  if (t && /\/\d+px-/.test(t.source)) return t.source.replace(/\/\d+px-/, '/1200px-');
  return o?.source ?? t?.source ?? null;
}

async function summary(title: string): Promise<Summary | null> {
  const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`, { headers: { accept: 'application/json' } });
  return res.ok ? ((await res.json()) as Summary) : null;
}

export async function cityPhoto(name: string, country: string, countryLabel: string, at?: { lat: number; lng: number }): Promise<CityPhoto | null> {
  const k = key(name, country);
  try {
    const hit = JSON.parse(localStorage.getItem(k) ?? 'null') as { at: number; photo: CityPhoto | null } | null;
    if (hit && Date.now() - hit.at < WEEK) return hit.photo;
  } catch { /* ignore */ }
  let photo: CityPhoto | null = null;
  try {
    if (at && Number.isFinite(at.lat) && Number.isFinite(at.lng)) photo = await landmark(at.lat, at.lng);
  } catch { /* fall back to the city's own page photo */ }
  try {
    if (!photo)
    // "Split" alone is a disambiguation page; "Split, Croatia" isn't. Only accept a page that is
    // about a place in the right country.
    for (const title of [name, `${name}, ${countryLabel}`]) {
      const s = await summary(title);
      if (!s || s.type === 'disambiguation') continue;
      const about = `${s.description ?? ''} ${s.extract ?? ''}`;
      if (!about.includes(countryLabel)) continue;
      const src = sized(s);
      if (src && /^https:\/\/upload\.wikimedia\.org\//.test(src)) {
        photo = { src, page: s.content_urls?.mobile?.page ?? s.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}` };
        break;
      }
    }
  } catch { return null; } // offline: try again next time, don't remember
  try { localStorage.setItem(k, JSON.stringify({ at: Date.now(), photo })); } catch { /* ignore */ }
  return photo;
}
