// Place search, run on Passage's own server (app/api/places). The phone only ever calls
// /api/places, so a browser privacy setting or content blocker can't stop the city search.
// Photon (OpenStreetMap) answers first; if it fails or finds nothing, Open-Meteo's geocoder
// (also free, no key) answers instead. Time zones are still worked out on the phone (lib/geo.ts).

export interface RawHit { name: string; detail: string; country: string; lat: number; lng: number }

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: { name?: string; state?: string; country?: string; countrycode?: string };
}

interface MeteoResult { name?: string; admin1?: string; country?: string; country_code?: string; latitude?: number; longitude?: number }

const UA = 'Passage trip planner (https://passage-cyan.vercel.app)';
const TIMEOUT_MS = 4000;

export function fromPhoton(data: { features?: PhotonFeature[] }): RawHit[] {
  return (data.features ?? [])
    .filter(f => f.properties?.name && f.properties.countrycode && f.geometry?.coordinates)
    .map(f => {
      const [lng, lat] = f.geometry.coordinates;
      const p = f.properties;
      return { name: p.name!, detail: [p.state, p.country].filter(Boolean).join(', '), country: p.countrycode!.toUpperCase(), lat, lng };
    });
}

export function fromMeteo(data: { results?: MeteoResult[] }): RawHit[] {
  return (data.results ?? [])
    .filter(r => r.name && r.country_code && typeof r.latitude === 'number' && typeof r.longitude === 'number')
    .map(r => ({
      name: r.name!,
      detail: [r.admin1 && r.admin1 !== r.name ? r.admin1 : null, r.country].filter(Boolean).join(', '),
      country: r.country_code!.toUpperCase(),
      lat: r.latitude!, lng: r.longitude!,
    }));
}

/** Same city listed twice (Photon often does this) shows once. */
export function dedupe(hits: RawHit[]): RawHit[] {
  const seen = new Set<string>();
  return hits.filter(h => {
    const k = `${h.name}|${h.detail}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

async function getJSON(url: string, fetcher: typeof fetch): Promise<unknown> {
  const res = await fetcher(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Cities matching what was typed. Throws only if both services are unreachable. */
export async function findCities(q: string, fetcher: typeof fetch = fetch): Promise<{ hits: RawHit[]; source: string }> {
  let photonFailed = false;
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=en&layer=city&layer=locality&layer=district&layer=county`;
    const hits = dedupe(fromPhoton((await getJSON(url, fetcher)) as { features?: PhotonFeature[] }));
    if (hits.length) return { hits, source: 'photon' };
  } catch { photonFailed = true; }
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
    return { hits: dedupe(fromMeteo((await getJSON(url, fetcher)) as { results?: MeteoResult[] })), source: 'open-meteo' };
  } catch (e) {
    if (photonFailed) throw e;
    return { hits: [], source: 'photon' }; // Photon answered with no match and the backup is down.
  }
}

/** One street address near a known point (hotel pins). Null on any failure. */
export async function findAddress(q: string, lat: number, lng: number, fetcher: typeof fetch = fetch): Promise<{ lat: number; lng: number } | null> {
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=1&lat=${lat}&lon=${lng}`;
    const f = ((await getJSON(url, fetcher)) as { features?: PhotonFeature[] }).features?.[0];
    if (!f) return null;
    const [x, y] = f.geometry.coordinates;
    return { lat: y, lng: x };
  } catch {
    return null;
  }
}
