// GET /api/places?q=Bangalore — city search for the trip form (lib/places-server.ts).
// GET /api/places?q=<street address>&lat=..&lng=.. — one address near a point, for hotel pins.
// Answers are cached at the edge for a day: city names don't move.

import { NextResponse } from 'next/server';
import { findAddress, findCities } from '@/lib/places-server';

const CACHE = { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' };

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const q = (p.get('q') ?? '').trim();
  if (q.length < 2 || q.length > 120) return NextResponse.json({ ok: true, hits: [] });

  const lat = Number(p.get('lat'));
  const lng = Number(p.get('lng'));
  if (p.has('lat') && p.has('lng') && Number.isFinite(lat) && Number.isFinite(lng)) {
    return NextResponse.json({ ok: true, point: await findAddress(q, lat, lng) }, { headers: CACHE });
  }

  try {
    const { hits, source } = await findCities(q);
    return NextResponse.json({ ok: true, hits, source }, { headers: CACHE });
  } catch (e) {
    console.error(JSON.stringify({ event: 'places_error', message: (e as Error).message }));
    return NextResponse.json({ ok: false, message: 'City search is unavailable' }, { status: 502 });
  }
}
