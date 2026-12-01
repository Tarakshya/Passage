'use client';

// "Paste flight details": the text goes to Claude (/api/flights), you check what it read, then the
// flights are added to the trip they belong to, or a new trip is sketched from them.

import { useState } from 'react';
import { searchPlaces } from '@/lib/geo';
import {
  alreadyBooked, draftFromFlights, fitTripToFlight, flightBooking, flightLine, legForFlight, placeFor, sameCity, tripForFlights, usableFlights,
  type FlightRead, type FlightsRead,
} from '@/lib/flights';
import type { TripSummary } from '@/lib/home';
import { rememberTrip } from '@/lib/hooks';
import { newId, newToken } from '@/lib/mutations';
import { storeFor } from '@/lib/store';
import { todayIn } from '@/lib/time';
import { sortedStops } from '@/lib/trip';
import type { Currency, Place, Reservation, Trip } from '@/lib/types';
import type { FormDraft } from './TripForm';
import { Icon, Sheet } from './ui';

const EXAMPLE = `Flight: 6E 1183
Date: 9th Dec 26
Departure: BLR (T1) at 19:20  Arrival: CMB at 20:50

Return: 6E 1168, 12th Dec 26
CMB 13:25 → BLR 15:00`;

/** Reads on the home screen count against one key per phone (the server pools unknown keys). */
function pasteKey(): string {
  try {
    const k = localStorage.getItem('passage:pastekey');
    if (k) return k;
    const n = newToken();
    localStorage.setItem('passage:pastekey', n);
    return n;
  } catch { return newToken(); }
}

const CURRENCY_OF: Record<string, Currency> = { IN: 'INR', US: 'USD', GB: 'GBP', JP: 'JPY', CH: 'CHF' };

async function findPlace(city: string, country: string): Promise<Place | null> {
  if (!city) return null;
  try {
    const hits = await searchPlaces(city);
    return placeFor(hits.find(h => h.country === country.toUpperCase()) ?? hits[0]);
  } catch { return null; }
}

type Step =
  | { k: 'paste'; error?: string }
  | { k: 'busy' }
  | { k: 'check'; flights: FlightRead[]; trip?: TripSummary }
  | { k: 'working' }
  | { k: 'done'; token: string; name: string; added: number; skipped: string[]; same: number; moved: boolean };

export function PasteFlights({ trips, onClose, onDraft, onOpen }: {
  trips: TripSummary[];
  onClose: () => void;
  onDraft: (d: FormDraft) => void;
  onOpen: (token: string) => void;
}) {
  const [text, setText] = useState('');
  const [step, setStep] = useState<Step>({ k: 'paste' });

  async function read() {
    if (!text.trim()) return;
    setStep({ k: 'busy' });
    const today = todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone);
    let res: { ok: true; result: FlightsRead } | { ok: false; message: string };
    try {
      const r = await fetch('/api/flights', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: pasteKey(), text: text.slice(0, 4000), today }) });
      res = await r.json();
    } catch {
      setStep({ k: 'paste', error: "You're offline. Reading flights needs a connection." });
      return;
    }
    if (!res.ok) { setStep({ k: 'paste', error: res.message }); return; }
    const flights = usableFlights(res.result);
    if (!res.result.isFlights || !flights.length) {
      setStep({ k: 'paste', error: res.result.reason || 'I couldn’t find a flight with a date and time in that text.' });
      return;
    }
    setStep({ k: 'check', flights, trip: tripForFlights(trips, flights) });
  }

  async function addTo(summary: TripSummary, flights: FlightRead[]) {
    setStep({ k: 'working' });
    const store = storeFor(summary.token);
    let trip: Trip | null = null;
    try { trip = await store.load(summary.token); } catch { /* offline */ }
    if (!trip) { setStep({ k: 'paste', error: 'Couldn’t open that trip just now. Try again in a moment.' }); return; }
    const stops = sortedStops(trip);
    const tzOf = (city: string) => (sameCity(city, trip!.home.name) ? trip!.home.tz : stops.find(s => sameCity(s.name, city))?.tz ?? stops[0]?.tz ?? trip!.home.tz);
    const skipped: string[] = [];
    let added = 0;
    let same = 0;
    let moved = false;
    for (const f of flights) {
      if (alreadyBooked(trip, f)) { same++; continue; }
      const leg = legForFlight(trip, f);
      if (!leg) { skipped.push(`${f.service || 'Flight'} ${f.from.code || f.from.city} → ${f.to.code || f.to.city}`); continue; }
      const fitted = fitTripToFlight(trip, leg, f);
      if (fitted !== trip) {
        try { await store.apply(summary.token, { kind: 'replaceTrip', trip: fitted }); } catch { /* queued offline */ }
        trip = fitted;
        moved = true;
      }
      const r: Reservation = { ...flightBooking(f, { from: tzOf(f.from.city), to: tzOf(f.to.city) }), id: newId('r'), legId: leg.id };
      try { await store.apply(summary.token, { kind: 'upsertReservation', reservation: r }); } catch { /* queued offline */ }
      trip = { ...trip, reservations: [...trip.reservations, r] };
      added++;
    }
    rememberTrip(trip);
    setStep({ k: 'done', token: summary.token, name: trip.name, added, skipped, same, moved });
  }

  async function newTrip(flights: FlightRead[]) {
    setStep({ k: 'working' });
    const d = draftFromFlights(flights, () => newId('s'));
    const cities = [d.home, ...d.stops.map(s => ({ city: s.city, country: s.country }))];
    const places = await Promise.all(cities.map(c => findPlace(c.city, c.country)));
    const home = places[0];
    // Time zones: the airport's own (from Claude) first, else the city found on the map.
    const tzFor = (city: string) => [home, ...places.slice(1)].find(p => p && sameCity(p.name, city))?.tz ?? home?.tz ?? 'UTC';
    const legBookings = Object.fromEntries(Object.entries(d.legFlights).map(([k, fs]) => [k, fs.map(f => flightBooking(f, { from: tzFor(f.from.city), to: tzFor(f.to.city) }))]));
    onDraft({
      name: d.name,
      home, homeHint: d.home.city,
      stops: d.stops.map((s, i) => ({ id: s.id, place: places[i + 1], hint: s.city, arrive: s.arrive, depart: s.depart })),
      modes: d.modes,
      legBookings,
      currency: CURRENCY_OF[(home?.country ?? d.home.country).toUpperCase()] ?? 'EUR',
    });
  }

  const busy = step.k === 'busy' || step.k === 'working';
  const footer = step.k === 'paste' || step.k === 'busy'
    ? <button className="btn-primary" onClick={read} disabled={busy || !text.trim()}>{busy ? 'Reading…' : 'Read flights'}</button>
    : step.k === 'check'
      ? (
        <div className="paste-actions">
          {step.trip
            ? <>
                <button className="btn-primary" onClick={() => addTo(step.trip!, step.flights)}>Add to {step.trip.name}</button>
                <button className="btn-line" onClick={() => newTrip(step.flights)}>Make a new trip instead</button>
              </>
            : <button className="btn-primary" onClick={() => newTrip(step.flights)}>Make a trip from these<Icon name="arrow_forward" /></button>}
        </div>
      )
      : step.k === 'done'
        ? <button className="btn-primary" onClick={() => onOpen(step.token)}>Open {step.name}<Icon name="arrow_forward" /></button>
        : <button className="btn-primary" disabled>Working…</button>;

  return (
    <Sheet label="Paste flight details" title="Paste flight details" onClose={onClose} tall footer={footer}>
      {(step.k === 'paste' || step.k === 'busy') && (
        <>
          <p className="help" style={{ fontSize: 14.5, marginTop: 0 }}>Paste the flights from your booking email, the airline’s text or a WhatsApp message. Any layout works.</p>
          <textarea className="input paste-box" value={text} onChange={e => setText(e.target.value)} placeholder={EXAMPLE} rows={9}
            aria-label="Flight details" autoCorrect="off" spellCheck={false} disabled={busy} />
          {typeof navigator !== 'undefined' && 'clipboard' in navigator && !text && (
            <button className="chip small" style={{ marginTop: 10 }} onClick={async () => { try { setText(await navigator.clipboard.readText()); } catch { /* not allowed */ } }}>
              <Icon name="content_paste" />Paste from clipboard
            </button>
          )}
          {step.k === 'paste' && step.error && <div className="scan-note bad"><Icon name="error" fill /><span>{step.error}</span></div>}
          <p className="sheet-tip">Passage reads the text. You check every flight before anything is saved.</p>
        </>
      )}
      {step.k === 'check' && (
        <>
          <p className="help" style={{ fontSize: 14.5, marginTop: 0 }}>
            {step.flights.length === 1 ? 'Found 1 flight.' : `Found ${step.flights.length} flights.`}{' '}
            {step.trip ? <>They fit your trip <b>{step.trip.name}</b>.</> : 'No trip of yours covers these dates yet.'}
          </p>
          <ol className="paste-list">
            {step.flights.map((f, i) => {
              const l = flightLine(f);
              return (
                <li key={i}>
                  <Icon name="flight" className="fly" />
                  <div>
                    <div className="r">{l.route}</div>
                    <div className="w">{l.when}</div>
                    <div className="m">{l.what}{f.confirmation && ` · PNR ${f.confirmation}`}</div>
                    {f.unsure && <div className="u">Check: {f.unsure}</div>}
                  </div>
                </li>
              );
            })}
          </ol>
          <button className="quiet-link" onClick={() => setStep({ k: 'paste' })}>Edit the text</button>
        </>
      )}
      {step.k === 'working' && <div className="skeleton" style={{ height: 120 }} />}
      {step.k === 'done' && (
        <div className="paste-done">
          <Icon name="check_circle" fill />
          <p>
            {step.added ? `Added ${step.added === 1 ? 'the flight' : `${step.added} flights`} to ${step.name}, marked booked.` : `Nothing new to add to ${step.name}.`}
            {step.same > 0 && ` ${step.same === 1 ? 'One flight was' : `${step.same} flights were`} already there.`}
            {step.moved && ' The trip’s dates were moved to match the flights.'}
          </p>
          {step.skipped.length > 0 && (
            <div className="scan-note bad"><Icon name="error" fill /><span>Couldn’t tell where these go in the trip: {step.skipped.join('; ')}. Open the trip and add them with +.</span></div>
          )}
        </div>
      )}
    </Sheet>
  );
}
