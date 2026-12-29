// A Google Maps link for a booking: the hotel, venue or departure station or airport.
// Opens the Google Maps app on a phone that has it, the website otherwise.

import type { Reservation } from './types';

const TRANSIT = new Set(['flight', 'train', 'ferry', 'bus', 'car']);

export function mapsQuery(r: Pick<Reservation, 'type' | 'title' | 'address' | 'route'>, city?: string): string {
  if (TRANSIT.has(r.type)) {
    // Where you leave from: the address the booking gave (a station or airport), else the route's start.
    if (r.address) return r.address;
    const from = (r.route ?? r.title).split('→')[0].trim();
    return [from, r.type === 'flight' ? 'airport' : r.type === 'train' ? 'station' : r.type === 'ferry' ? 'port' : ''].filter(Boolean).join(' ');
  }
  const name = r.title.split(' · ')[0];
  return [name, r.address ?? city].filter(Boolean).join(', ');
}

export function mapsUrl(r: Pick<Reservation, 'type' | 'title' | 'address' | 'route'>, city?: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery(r, city))}`;
}
