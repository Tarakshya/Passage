import { describe, expect, it } from 'vitest';
import { monthGrid, shiftMonth, startMonth } from '../lib/calendar';

const trip = (arrive: string, depart: string, flights: { date: string; route: string }[] = []) =>
  ({ stops: [{ name: 'X', arrive, depart, tz: 'UTC', lat: 0, lng: 0 }], flights });

describe('travel calendar', () => {
  it('lays a month out Monday first', () => {
    const weeks = monthGrid('2026-12', []);
    expect(weeks[0][0].date).toBe('2026-11-30'); // 1 Dec 2026 is a Tuesday
    expect(weeks.flat().filter(d => d.inMonth)).toHaveLength(31);
  });
  it('bands a trip across its days and marks flight days', () => {
    const weeks = monthGrid('2026-12', [trip('2026-12-09', '2026-12-12', [{ date: '2026-12-09', route: 'BLR → CMB' }])]);
    const days = weeks.flat();
    const on = days.filter(d => d.trip === 0).map(d => d.date);
    expect(on).toEqual(['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']);
    expect(days.find(d => d.date === '2026-12-09')).toMatchObject({ start: true, end: false, flights: ['BLR → CMB'] });
    expect(days.find(d => d.date === '2026-12-12')?.end).toBe(true);
  });
  it('rounds the band at the end of each week row', () => {
    const days = monthGrid('2026-12', [trip('2026-12-12', '2026-12-16')]).flat();
    expect(days.find(d => d.date === '2026-12-13')?.end).toBe(true); // Sunday
    expect(days.find(d => d.date === '2026-12-14')?.start).toBe(true); // Monday
  });
  it('opens on a trip under way, else a trip coming up soon, else this month', () => {
    expect(startMonth([trip('2026-11-26', '2026-12-11')], '2026-12-01')).toBe('2026-12');
    expect(startMonth([trip('2027-01-05', '2027-01-09')], '2026-12-01')).toBe('2027-01');
    expect(startMonth([trip('2027-08-05', '2027-08-09')], '2026-12-01')).toBe('2026-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });
});
