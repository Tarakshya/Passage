import { describe, expect, it } from 'vitest';
import { findDuplicate } from '../lib/booking-ledger';
import { fromToolInput } from '../lib/scan-prompt';
import { BookingScanSchema } from '../lib/schema';
import type { Reservation, Trip } from '../lib/types';

const outbound = { id: 'r-out', type: 'flight', title: 'Bengaluru → Goa', startLocal: '2027-01-08T06:10', confirmation: 'K7QX2P' } as Reservation;
const trip = { reservations: [outbound] } as unknown as Trip;

describe('round-trip tickets', () => {
  it('lets the return on the same reference through', () => {
    expect(findDuplicate(trip, { id: 'new', type: 'flight', title: 'Goa → Bengaluru', startLocal: '2027-01-12T21:40', confirmation: 'K7QX2P' })).toBeUndefined();
  });
  it('lets a same-day return through', () => {
    expect(findDuplicate(trip, { id: 'new', type: 'flight', title: 'Goa → Bengaluru', startLocal: '2027-01-08T20:00', confirmation: 'K7QX2P' })).toBeUndefined();
  });
  it('still stops the same outbound being added twice', () => {
    expect(findDuplicate(trip, { id: 'new', type: 'flight', title: 'Bengaluru → Goa', startLocal: '2027-01-08T06:10', confirmation: 'k7qx2p' })?.id).toBe('r-out');
    expect(findDuplicate(trip, { id: 'new', type: 'flight', title: 'Bengaluru → Goa', startLocal: '2027-01-08T06:15', confirmation: 'K7QX2P' })?.id).toBe('r-out');
  });
  it('reads the journey back from the reader’s reply', () => {
    const f = (value: string, confidence = 'high') => ({ value, confidence });
    const reply = {
      isBooking: true, reason: '', type: f('flight'), title: f('Bengaluru → Goa'), startLocal: f('2027-01-08T06:10'), startTz: f('Asia/Kolkata'),
      endLocal: f('2027-01-08T07:20'), endTz: f('Asia/Kolkata'), address: f(''), city: f('Goa'), route: f('BLR → GOI'), service: f('6E 501'),
      seat: f(''), confirmation: f('K7QX2P'), price: f('9840'), currency: f('INR'), cancelBy: f(''), suggestedStopId: f(''), suggestedLegId: f('l1'),
      returnTrip: { title: f('Goa → Bengaluru'), startLocal: f('2027-01-12T21:40'), startTz: f('Asia/Kolkata'), endLocal: f('2027-01-12T22:55'),
        endTz: f('Asia/Kolkata'), route: f('GOI → BLR'), service: f('6E 504'), seat: f(''), suggestedLegId: f('l2', 'low') },
    };
    const parsed = BookingScanSchema.parse(fromToolInput(reply, ['price', 'total']));
    expect(parsed.price.value).toBe(9840);
    expect(parsed.returnTrip?.startLocal.value).toBe('2027-01-12T21:40');
    expect(parsed.returnTrip?.seat.value).toBeNull();
  });
  it('still reads a one-way reply with no journey back', () => {
    const f = (value: string) => ({ value, confidence: 'high' });
    const keys = ['type','title','startLocal','startTz','endLocal','endTz','address','route','service','seat','confirmation','price','currency','cancelBy','suggestedStopId','suggestedLegId'];
    const reply: Record<string, unknown> = { isBooking: true, reason: '' };
    for (const k of keys) reply[k] = f('');
    reply.type = f('hotel');
    expect(BookingScanSchema.safeParse(fromToolInput(reply, ['price'])).success).toBe(true);
  });
});
