// POST /api/flights — read pasted flight details with Claude. Body: { token, text, today }.
// `token` is the trip (or, on the home screen, this phone's paste key) the daily scan quota counts against.

import Anthropic from '@anthropic-ai/sdk';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { FlightsReadSchema } from '@/lib/flights';
import { FLIGHTS_MODEL, FLIGHTS_SCHEMA, FLIGHTS_SYSTEM } from '@/lib/flights-prompt';
import { takeScan } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 30;

const Body = z.object({
  token: z.string().min(4).max(64),
  text: z.string().min(1).max(4000),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const fail = (status: number, message: string) => NextResponse.json({ ok: false, message }, { status });

function replyJson(content: Anthropic.ContentBlock[]): unknown {
  const text = content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map(b => b.text).join('').trim();
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a === -1 || b <= a) return null;
  try { return JSON.parse(text.slice(a, b + 1)); } catch { return null; }
}

export async function POST(req: Request) {
  const started = Date.now();
  if (!process.env.ANTHROPIC_API_KEY) return fail(503, 'Reading flights is not set up on this server yet.');

  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch {
    return fail(400, 'That text is too long. Paste just the flight details.');
  }
  if (!(await takeScan(body.token))) return fail(429, "You've used today's reads. Try again tomorrow, or add the flights by hand.");

  const client = new Anthropic({ timeout: 20_000, maxRetries: 1 });
  try {
    const msg = await client.messages.create({
      model: FLIGHTS_MODEL,
      max_tokens: 2000,
      system: [{ type: 'text', text: FLIGHTS_SYSTEM, cache_control: { type: 'ephemeral' } }],
      output_config: { format: { type: 'json_schema', schema: FLIGHTS_SCHEMA } },
      messages: [{ role: 'user', content: `Today is ${body.today}.\n\nPasted text:\n"""\n${body.text}\n"""` }],
    });
    const parsed = FlightsReadSchema.safeParse(replyJson(msg.content));
    console.log(JSON.stringify({
      event: 'flights', model: FLIGHTS_MODEL, ok: parsed.success, flights: parsed.success ? parsed.data.flights.length : 0,
      ms: Date.now() - started, input_tokens: msg.usage.input_tokens, output_tokens: msg.usage.output_tokens,
      cache_read: msg.usage.cache_read_input_tokens ?? 0,
    }));
    if (!parsed.success) return fail(502, "I couldn't read those flights. Check the text and try again.");
    return NextResponse.json({ ok: true, result: parsed.data, ms: Date.now() - started });
  } catch (err) {
    const timeout = err instanceof Anthropic.APIConnectionTimeoutError;
    console.error(JSON.stringify({ event: 'flights_error', ms: Date.now() - started, message: String(err) }));
    return fail(timeout ? 504 : 502, timeout ? 'That took too long. Try again.' : "Reading flights isn't available right now. Try again in a minute.");
  }
}
