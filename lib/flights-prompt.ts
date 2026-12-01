// Prompt and output schema for /api/flights: reading pasted flight details (an airline text, an
// email, a WhatsApp message) into a list of flights. Server-only.
//
// Same rules as the booking scan (lib/scan-prompt.ts): structured outputs, nothing nullable
// ("not stated" is an empty string), and the instructions never change so they are cached.

import type Anthropic from '@anthropic-ai/sdk';

export { SCAN_MODEL as FLIGHTS_MODEL } from './scan-prompt';

type JSONSchema = Record<string, unknown>;
const text = (description: string): JSONSchema => ({ type: 'string', description });
const obj = (properties: Record<string, JSONSchema>): JSONSchema => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false,
});

const LOCAL = 'Local wall-clock time at that airport, format YYYY-MM-DDTHH:mm. 24-hour clock: "1:25pm" and "13:25pm" are both 13:25.';

const airport = (end: string) => obj({
  code: text(`IATA airport code of the ${end} airport in capitals, e.g. "BLR". Use the code you know for a named airport or city; empty if you can't tell.`),
  city: text(`City the ${end} airport serves, in English, e.g. "Bengaluru", "Colombo".`),
  country: text('ISO 3166-1 alpha-2 country code of that city, e.g. "IN", "LK".'),
  terminal: text('Terminal exactly as written, e.g. "T1", "2". Empty if not stated.'),
  tz: text('IANA time zone of that airport, e.g. "Asia/Kolkata".'),
});

export const FLIGHTS_SCHEMA: JSONSchema = obj({
  isFlights: { type: 'boolean', description: 'False if the text contains no flight with at least a date.' },
  reason: text('When isFlights is false: one short, friendly sentence saying what the text looks like instead.'),
  flights: {
    type: 'array',
    description: 'Every flight in the text, in the order flown. A return flight is its own entry.',
    items: obj({
      service: text('Flight number with airline code, normalised to "6E 1183" style (code, space, number).'),
      airline: text('Airline name if stated or certain from the code, e.g. "IndiGo" for 6E. Empty if unsure.'),
      from: airport('departure'),
      to: airport('arrival'),
      departLocal: text(`Departure. ${LOCAL}`),
      arriveLocal: text(`Arrival. ${LOCAL} If only a time is given and it is earlier than the departure time, it is the next day. Empty if no arrival time.`),
      confirmation: text('Booking reference / PNR, copied exactly. Empty if not stated.'),
      unsure: text('Empty if everything was stated clearly. Otherwise a few words on what you assumed, e.g. "year assumed", "arrival date assumed next day".'),
    }),
  },
});

export const FLIGHTS_SYSTEM = `You read flight details that someone pasted into Passage, a trip planner, and list each flight in the JSON format you are given.

Rules:
- Copy what the text says. Never invent a flight number, time or booking reference: if it is not in the text, use an empty string "".
- You may fill in what any traveller would know for certain: the IATA code, city, country and time zone of a named airport or city, and the airline for a flight-number prefix.
- Dates: "9th Dec 26" means 9 December 2026. With no year, use the first such date on or after today (given in the message). Note any assumption in "unsure".
- Times are local at each airport. Do not convert time zones. Fix contradictions like "13:25pm" to 13:25.
- A "Return Flight" goes from the destination back to the origin; the text may name only one end, so use the outbound flight to fill the other.
- If the text holds no flight, set isFlights to false, give a one-sentence reason, and return an empty flights list.`;

/** The model's reply, before the app checks it (lib/flights.ts validates it again). */
export type FlightsReply = Anthropic.Messages.Message;
