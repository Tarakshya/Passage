// The travel calendar on the home screen: a month of days, which trip covers each day, and the
// days you fly. Pure, so it can be tested; weeks start on Monday.

import type { TripSummary } from './home';
import { addDays } from './time';

export interface CalDay {
  date: string; // YYYY-MM-DD
  inMonth: boolean;
  /** Index into the trips list of the trip on this day (first one wins), or -1. */
  trip: number;
  /** This day starts / ends that trip's band (rounded ends). */
  start: boolean;
  end: boolean;
  flights: string[]; // "BLR → CMB"
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function monthTitle(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** "2026-12" → "2027-01" (n = 1) or "2026-11" (n = -1). */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/** A trip's span on the calendar: first arrival to last departure. Null for an undated trip. */
export function tripSpan(t: Pick<TripSummary, 'stops'>): { from: string; to: string } | null {
  if (!t.stops.length) return null;
  return { from: t.stops[0].arrive, to: t.stops.at(-1)!.depart };
}

/** Six rows of seven days covering `month` ("YYYY-MM"), Monday first. */
export function monthGrid(month: string, trips: Pick<TripSummary, 'stops' | 'flights'>[]): CalDay[][] {
  const first = `${month}-01`;
  const [y, m] = month.split('-').map(Number);
  const weekday = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday = 0
  const spans = trips.map(tripSpan);
  const weeks: CalDay[][] = [];
  let d = addDays(first, -weekday);
  for (let w = 0; w < 6; w++) {
    const week: CalDay[] = [];
    for (let i = 0; i < 7; i++) {
      const trip = spans.findIndex(s => s !== null && s.from <= d && d <= s.to);
      const span = trip >= 0 ? spans[trip]! : null;
      week.push({
        date: d,
        inMonth: d.slice(0, 7) === month,
        trip,
        start: !!span && (d === span.from || i === 0),
        end: !!span && (d === span.to || i === 6),
        flights: trips.flatMap(t => (t.flights ?? []).filter(f => f.date === d).map(f => f.route)),
      });
      d = addDays(d, 1);
    }
    weeks.push(week);
  }
  // Drop a sixth row that belongs wholly to the next month.
  if (weeks[5].every(x => !x.inMonth)) weeks.pop();
  return weeks;
}

/** The month to open on: the one with a trip under way, else the next trip's, else this month. */
export function startMonth(trips: Pick<TripSummary, 'stops'>[], today: string): string {
  const spans = trips.map(tripSpan).filter((s): s is { from: string; to: string } => s !== null);
  if (spans.some(s => s.from <= today && today <= s.to)) return today.slice(0, 7);
  const next = spans.filter(s => s.from > today).sort((a, b) => a.from.localeCompare(b.from))[0];
  return (next && next.from.slice(0, 7) <= addDays(today, 62).slice(0, 7) ? next.from : today).slice(0, 7);
}
