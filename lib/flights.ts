// Pasted flight details → bookings. Claude reads the text (/api/flights); everything here is pure
// so it can be tested: checking the reply, finding the trip and leg each flight belongs to, and
// sketching a new trip when none fits.

import { z } from 'zod';
import type { TripSummary } from './home';
import { addDays, daysBetween } from './time';
import { sortedStops } from './trip';
import type { Leg, Mode, Place, Reservation, Trip } from './types';

const airport = z.object({ code: z.string(), city: z.string(), country: z.string(), terminal: z.string(), tz: z.string() });

export const FlightsReadSchema = z.object({
  isFlights: z.boolean(),
  reason: z.string(),
  flights: z.array(z.object({
    service: z.string(), airline: z.string(), from: airport, to: airport,
    departLocal: z.string(), arriveLocal: z.string(), confirmation: z.string(), unsure: z.string(),
  })).max(12),
});
export type FlightsRead = z.infer<typeof FlightsReadSchema>;
export type FlightRead = FlightsRead['flights'][number];

const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export const validTz = (tz: string | null | undefined): tz is string => {
  if (!tz) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
};

/** A flight the app can use: it has a departure date and time, and the list is in flying order. */
export function usableFlights(read: FlightsRead): FlightRead[] {
  return read.flights.filter(f => LOCAL.test(f.departLocal)).sort((a, b) => a.departLocal.localeCompare(b.departLocal));
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
// Cities that go by two names in English.
const SAME: string[][] = [['bengaluru', 'bangalore'], ['mumbai', 'bombay'], ['kolkata', 'calcutta'], ['chennai', 'madras'], ['vienna', 'wien'], ['munich', 'munchen'], ['prague', 'praha'], ['newdelhi', 'delhi']];
export function sameCity(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x === y || x.startsWith(y) || y.startsWith(x)) return true;
  return SAME.some(g => g.includes(x) && g.includes(y));
}

const day = (local: string) => local.slice(0, 10);

/**
 * The trip on this phone these flights belong to: one (not a sample) whose dates, give or take a
 * day, hold at least one of the flights. (A return flight pasted later can fall after a trip whose
 * dates were sketched from the outbound flight alone.) Undefined when none does.
 */
export function tripForFlights(trips: TripSummary[], flights: FlightRead[]): TripSummary | undefined {
  if (!flights.length) return undefined;
  return trips.find(t => {
    if (t.isDemo || !t.stops.length) return false;
    const start = addDays(t.stops[0].arrive, -1);
    const end = addDays(t.stops.at(-1)!.depart, 1);
    return flights.some(f => start <= day(f.departLocal) && day(f.departLocal) <= end);
  });
}

/**
 * Which leg of `trip` a flight travels. Place names win (it lands in Colombo → the leg into
 * Colombo); dates break ties and cover names that don't match.
 */
export function legForFlight(trip: Trip, f: FlightRead): Leg | undefined {
  const stops = sortedStops(trip);
  const name = (id: string | null) => (id === null ? trip.home.name : stops.find(s => s.id === id)?.name ?? '');
  const d = day(f.departLocal);
  const scored = trip.legs.map(leg => {
    let score = 0;
    if (sameCity(name(leg.to), f.to.city)) score += 2;
    if (sameCity(name(leg.from), f.from.city)) score += 2;
    // Dates: the leg's departure day is when the stop it leaves ends (or, from home, when the next one starts).
    const leaves = leg.from === null ? stops.find(s => s.id === leg.to)?.arrive : stops.find(s => s.id === leg.from)?.depart;
    if (leaves && Math.abs(daysBetween(leaves, d)) <= 1) score += leaves === d ? 2 : 1;
    if (leg.mode === 'flight') score += 0.5;
    return { leg, score };
  }).filter(x => x.score >= 2).sort((a, b) => b.score - a.score);
  return scored[0]?.leg;
}

/**
 * The trip with the stop at either end of `leg` stretched to fit the flight: you can't leave a
 * city before you've arrived, so a later return flight moves the last day out, and an earlier
 * landing moves the first day in. Unchanged when the flight already fits.
 */
export function fitTripToFlight(trip: Trip, leg: Leg, f: FlightRead): Trip {
  const leaves = day(f.departLocal);
  const lands = LOCAL.test(f.arriveLocal) ? day(f.arriveLocal) : leaves;
  const stops = sortedStops(trip);
  let changed = false;
  const next = trip.stops.map(s => {
    if (s.id === leg.from && s.depart < leaves) {
      const after = stops[stops.findIndex(x => x.id === s.id) + 1];
      if (!after || after.arrive >= leaves) { changed = true; return { ...s, depart: leaves }; }
    }
    if (s.id === leg.to && s.arrive > lands && lands <= s.depart) { changed = true; return { ...s, arrive: lands }; }
    return s;
  });
  return changed ? { ...trip, stops: next } : trip;
}

const terminal = (t: string) => (t ? (/^t/i.test(t) ? t.toUpperCase() : `T${t}`) : '');
const end = (a: FlightRead['from']) => [a.code || a.city, terminal(a.terminal)].filter(Boolean).join(' ');

/** The booked flight, ready to file under a leg. Time zones: Claude's if valid, else the fallback. */
export function flightBooking(f: FlightRead, tz: { from: string; to: string }): Omit<Reservation, 'id' | 'legId'> {
  const startTz = validTz(f.from.tz) ? f.from.tz : tz.from;
  const endTz = validTz(f.to.tz) ? f.to.tz : tz.to;
  const arrive = LOCAL.test(f.arriveLocal) ? f.arriveLocal : null;
  return {
    type: 'flight',
    status: 'booked',
    stopId: null,
    title: `${f.from.city || f.from.code} → ${f.to.city || f.to.code}`,
    startLocal: f.departLocal,
    startTz,
    endLocal: arrive,
    endTz: arrive ? endTz : null,
    address: f.from.terminal ? `${f.from.code || f.from.city} Terminal ${f.from.terminal.replace(/^t/i, '')}` : null,
    lat: null,
    lng: null,
    route: `${end(f.from)} → ${end(f.to)}`,
    service: [f.airline, f.service].filter(Boolean).join(' ') || null,
    seat: null,
    confirmation: f.confirmation || null,
    price: null,
    currency: null,
    cancelBy: null,
    source: 'scan',
  };
}

/** Same flight already booked on this trip (same number and day)? Then pasting again changes nothing. */
export function alreadyBooked(trip: Trip, f: FlightRead): boolean {
  const num = f.service.replace(/\s+/g, '').toUpperCase();
  return trip.reservations.some(r => r.type === 'flight' && day(r.startLocal) === day(f.departLocal)
    && (r.service ?? '').replace(/\s+/g, '').toUpperCase().endsWith(num) && num.length > 0);
}

// ---------- A new trip from flights ----------

export interface DraftStop { id: string; city: string; country: string; arrive: string; depart: string }
export interface TripDraft {
  name: string;
  home: { city: string; country: string };
  stops: DraftStop[];
  /** Keyed like the trip form's legs: `${fromStopId|null}>${toStopId|null}`. */
  legFlights: Record<string, FlightRead[]>;
  modes: Record<string, Mode>;
}

/**
 * Where these flights go: home is where the first one leaves from; every city you stay in for a
 * night or more becomes a stop; a same-day change of planes is not a stop.
 */
export function draftFromFlights(flights: FlightRead[], id: () => string): TripDraft {
  const home = { city: flights[0].from.city || flights[0].from.code, country: flights[0].from.country };
  const stops: DraftStop[] = [];
  const legFlights: Record<string, FlightRead[]> = {};
  let at: string | null = null; // stop id we're at; null = home
  let pending: FlightRead[] = [];
  flights.forEach((f, i) => {
    pending.push(f);
    const next = flights[i + 1];
    const lands = LOCAL.test(f.arriveLocal) ? day(f.arriveLocal) : day(f.departLocal);
    const city = f.to.city || f.to.code;
    const layover = next && day(next.departLocal) <= lands && sameCity(next.from.city || next.from.code, city);
    if (layover) return;
    let to: string | null;
    if (sameCity(city, home.city)) to = null;
    else {
      const s: DraftStop = { id: id(), city, country: f.to.country, arrive: lands, depart: next ? day(next.departLocal) : lands };
      stops.push(s);
      to = s.id;
    }
    legFlights[`${at}>${to}`] = pending;
    pending = [];
    at = to;
  });
  const modes = Object.fromEntries(Object.keys(legFlights).map(k => [k, 'flight' as Mode]));
  const names = [...new Set(stops.map(s => s.city))];
  const name = names.length === 0 ? `Flights from ${home.city}` : names.length <= 2 ? names.join(' & ') : `${names[0]} – ${names.at(-1)}`;
  return { name, home, stops, legFlights, modes };
}

export function placeFor(hit: Place | undefined): Place | null {
  return hit ? { name: hit.name, country: hit.country, lat: hit.lat, lng: hit.lng, tz: hit.tz } : null;
}

/** "9 DEC · 6E 1183 · BLR → CMB" — one line per flight in the check list. */
export function flightLine(f: FlightRead): { when: string; what: string; route: string } {
  const [, m, d] = f.departLocal.slice(0, 10).split('-').map(Number);
  const MO = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const arr = LOCAL.test(f.arriveLocal) ? f.arriveLocal.slice(11, 16) : '';
  const nextDay = arr && day(f.arriveLocal) > day(f.departLocal) ? ' +1' : '';
  return {
    when: `${d} ${MO[m - 1]} · ${f.departLocal.slice(11, 16)}${arr ? ` – ${arr}${nextDay}` : ''}`,
    what: [f.service, f.airline].filter(Boolean).join(' · ') || 'Flight',
    route: `${end(f.from)} → ${end(f.to)}`,
  };
}
