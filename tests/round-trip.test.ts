import { describe, expect, it } from 'vitest';
import { findDuplicate } from '../lib/booking-ledger';
import { fromToolInput } from '../lib/scan-prompt';
import { BookingScanSchema, ReturnScanSchema } from '../lib/schema';
import { BOOKING_TOOL, RETURN_TOOL } from '../lib/scan-prompt';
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
  it('reads the journey back from the second, small read', () => {
    const f = (value: string, confidence = 'high') => ({ value, confidence });
    const reply = { hasReturn: true, title: f('Goa → Bengaluru'), startLocal: f('2027-01-12T21:40'), startTz: f('Asia/Kolkata'), endLocal: f('2027-01-12T22:55'),
      endTz: f('Asia/Kolkata'), route: f('GOI → BLR'), service: f('6E 504'), seat: f(''), suggestedLegId: f('l2', 'low') };
    const parsed = ReturnScanSchema.parse(fromToolInput(reply, []));
    expect(parsed.startLocal.value).toBe('2027-01-12T21:40');
    expect(parsed.seat.value).toBeNull();
  });
  it('keeps the booking reader exactly as it was (the larger one was refused by the API)', () => {
    const props = Object.keys((BOOKING_TOOL.input_schema as { properties: object }).properties);
    expect(props).not.toContain('returnTrip');
    expect(props).toHaveLength(19);
    expect(Object.keys((RETURN_TOOL.input_schema as { properties: object }).properties)).toHaveLength(10);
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
