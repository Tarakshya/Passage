'use client';

// Place search for the trip form and address pins. The phone asks Passage's own server
// (/api/places), which asks Photon and falls back to Open-Meteo (lib/places-server.ts).
// Time zones come from tz-lookup, offline, so a stop's zone never depends on a network call.

import tzlookup from 'tz-lookup';

export interface PlaceHit { name: string; detail: string; country: string; lat: number; lng: number; tz: string }

export function tzFor(lat: number, lng: number): string {
  try { return tzlookup(lat, lng); } catch { return 'UTC'; }
}

export async function searchPlaces(q: string, signal?: AbortSignal): Promise<PlaceHit[]> {
  if (q.trim().length < 2) return [];
  const res = await fetch(`/api/places?q=${encodeURIComponent(q.trim())}`, { signal });
  if (!res.ok) throw new Error(`Place search ${res.status}`);
  const data = (await res.json()) as { hits?: Omit<PlaceHit, 'tz'>[] };
  return (data.hits ?? []).map(h => ({ ...h, tz: tzFor(h.lat, h.lng) }));
}

/** Best-effort pin for a street address near a known point. Null on any failure. */
export async function geocodeAddress(address: string, near: { lat: number; lng: number }): Promise<{ lat: number; lng: number } | null> {
  try {
    const res = await fetch(`/api/places?q=${encodeURIComponent(address)}&lat=${near.lat}&lng=${near.lng}`);
    if (!res.ok) return null;
    const p = ((await res.json()) as { point?: { lat: number; lng: number } | null }).point;
    if (!p) return null;
    // Ignore matches more than 60 km away: they are the wrong "Bahnhofstraße".
    const far = Math.abs(p.lat - near.lat) > 0.6 || Math.abs(p.lng - near.lng) > 0.9;
    return far ? null : p;
  } catch {
    return null;
  }
}
