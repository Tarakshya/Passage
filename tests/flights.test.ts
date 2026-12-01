import { describe, expect, it } from 'vitest';
import {
  alreadyBooked, draftFromFlights, flightBooking, FlightsReadSchema, legForFlight, sameCity, tripForFlights, usableFlights, type FlightRead,
} from '../lib/flights';
import type { TripSummary } from '../lib/home';
import type { Trip } from '../lib/types';

const ap = (code: string, city: string, country: string, tz: string, terminal = '') => ({ code, city, country, terminal, tz });
const BLR = ap('BLR', 'Bengaluru', 'IN', 'Asia/Kolkata', 'T1');
const CMB = ap('CMB', 'Colombo', 'LK', 'Asia/Colombo');
const fl = (service: string, from: FlightRead['from'], to: FlightRead['to'], dep: string, arr: string): FlightRead =>
  ({ service, airline: 'IndiGo', from, to, departLocal: dep, arriveLocal: arr, confirmation: '', unsure: '' });

// T's example: out 9 Dec, back 12 Dec.
const OUT = fl('6E 1183', BLR, CMB, '2026-12-09T19:20', '2026-12-09T20:50');
const BACK = fl('6E 1168', { ...CMB }, { ...BLR, terminal: '' }, '2026-12-12T13:25', '2026-12-12T15:00');

const trip: Trip = {
  id: 't', token: 'tok', name: 'Colombo', isDemo: false, adminId: 'p', baseCurrency: 'INR',
  home: { name: 'Bangalore', country: 'IN', lat: 12.97, lng: 77.59, tz: 'Asia/Kolkata' },
  travelers: [{ id: 'p', name: 'T', color: '#fff' }],
  stops: [{ id: 's1', order: 1, name: 'Colombo', country: 'LK', lat: 6.93, lng: 79.85, tz: 'Asia/Colombo', arrive: '2026-12-09', depart: '2026-12-12' }],
  legs: [
    { id: 'out', from: null, to: 's1', mode: 'flight', title: 'Outbound flight' },
    { id: 'back', from: 's1', to: null, mode: 'flight', title: 'Return flight' },
  ],
  reservations: [], expenses: [],
};
const summary = (over: Partial<TripSummary>): TripSummary => ({
  token: 'tok', name: 'Colombo', home: 'Bangalore', crew: ['T'], booked: 0, total: 3,
  stops: [{ name: 'Colombo', arrive: '2026-12-09', depart: '2026-12-12', tz: 'Asia/Colombo', lat: 0, lng: 0 }], ...over,
});

describe('reading pasted flights', () => {
  it('keeps flights with a departure time, in flying order', () => {
    const read = FlightsReadSchema.parse({ isFlights: true, reason: '', flights: [BACK, { ...OUT, departLocal: '' }, OUT] });
    expect(usableFlights(read).map(f => f.service)).toEqual(['6E 1183', '6E 1168']);
    expect(usableFlights(read).map(f => f.departLocal)).toEqual(['2026-12-09T19:20', '2026-12-12T13:25']);
  });
  it('treats Bangalore and Bengaluru as one city', () => {
    expect(sameCity('Bangalore', 'Bengaluru')).toBe(true);
    expect(sameCity('Colombo', 'Bengaluru')).toBe(false);
  });
});

describe('adding flights to a trip', () => {
  it('finds the trip whose dates hold the flights, never a sample', () => {
    expect(tripForFlights([summary({})], [OUT, BACK])?.token).toBe('tok');
    expect(tripForFlights([summary({ isDemo: true })], [OUT, BACK])).toBeUndefined();
    expect(tripForFlights([summary({ stops: [{ name: 'Goa', arrive: '2027-01-02', depart: '2027-01-05', tz: 'Asia/Kolkata', lat: 0, lng: 0 }] })], [OUT])).toBeUndefined();
  });
  it('files each flight under the leg it flies', () => {
    expect(legForFlight(trip, OUT)?.id).toBe('out');
    expect(legForFlight(trip, BACK)?.id).toBe('back');
  });
  it('makes a booked flight with terminals, times and zones', () => {
    const r = flightBooking(OUT, { from: 'UTC', to: 'UTC' });
    expect(r).toMatchObject({
      type: 'flight', status: 'booked', title: 'Bengaluru → Colombo', route: 'BLR T1 → CMB', service: 'IndiGo 6E 1183',
      startLocal: '2026-12-09T19:20', startTz: 'Asia/Kolkata', endLocal: '2026-12-09T20:50', endTz: 'Asia/Colombo', address: 'BLR Terminal 1',
    });
  });
  it('falls back to the trip’s zone when Claude’s is not a real zone', () => {
    expect(flightBooking({ ...OUT, from: { ...BLR, tz: 'India time' } }, { from: 'Asia/Kolkata', to: 'UTC' }).startTz).toBe('Asia/Kolkata');
  });
  it('does not add the same flight twice', () => {
    const withOut: Trip = { ...trip, reservations: [{ ...flightBooking(OUT, { from: 'UTC', to: 'UTC' }), id: 'r', legId: 'out' }] };
    expect(alreadyBooked(withOut, OUT)).toBe(true);
    expect(alreadyBooked(withOut, BACK)).toBe(false);
  });
});

describe('a new trip from flights', () => {
  let n = 0;
  const id = () => `s${++n}`;
  it('round trip: one stop for the nights away, flights on the out and back legs', () => {
    n = 0;
    const d = draftFromFlights([OUT, BACK], id);
    expect(d.name).toBe('Colombo');
    expect(d.home.city).toBe('Bengaluru');
    expect(d.stops).toEqual([{ id: 's1', city: 'Colombo', country: 'LK', arrive: '2026-12-09', depart: '2026-12-12' }]);
    expect(Object.keys(d.legFlights)).toEqual(['null>s1', 's1>null']);
    expect(d.modes).toEqual({ 'null>s1': 'flight', 's1>null': 'flight' });
  });
  it('a same-day change of planes is not a stop', () => {
    n = 0;
    const DXB = ap('DXB', 'Dubai', 'AE', 'Asia/Dubai');
    const VIE = ap('VIE', 'Vienna', 'AT', 'Europe/Vienna');
    const d = draftFromFlights([
      fl('EK 569', BLR, DXB, '2027-03-01T04:20', '2027-03-01T07:00'),
      fl('EK 127', DXB, VIE, '2027-03-01T09:00', '2027-03-01T13:30'),
    ], id);
    expect(d.stops.map(s => s.city)).toEqual(['Vienna']);
    expect(d.legFlights['null>s1'].map(f => f.service)).toEqual(['EK 569', 'EK 127']);
  });
  it('an overnight arrival lands the stop on the next day', () => {
    n = 0;
    const d = draftFromFlights([fl('AI 131', BLR, ap('LHR', 'London', 'GB', 'Europe/London'), '2027-05-10T23:30', '2027-05-11T05:10')], id);
    expect(d.stops[0]).toMatchObject({ city: 'London', arrive: '2027-05-11' });
  });
});

describe('fitting a trip to a later return flight', () => {
  it('moves the last day out to the return flight, and only when needed', async () => {
    const { fitTripToFlight } = await import('../lib/flights');
    const short: Trip = { ...trip, stops: [{ ...trip.stops[0], depart: '2026-12-09' }] };
    expect(tripForFlights([summary({ stops: [{ ...summary({}).stops[0], depart: '2026-12-09' }] })], [OUT, BACK])?.token).toBe('tok');
    const back = legForFlight(short, BACK)!;
    expect(back.id).toBe('back');
    expect(fitTripToFlight(short, back, BACK).stops[0].depart).toBe('2026-12-12');
    expect(fitTripToFlight(trip, back, BACK)).toBe(trip);
  });
});
