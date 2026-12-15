// GET /api/keepalive — Supabase pauses free projects after 7 days without activity, which breaks
// shared trips. A daily Vercel cron (vercel.json) calls this; it makes one harmless read
// (get_trip for a token that never exists), which counts as activity. Nothing is written.
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return NextResponse.json({ ok: false, message: 'No database configured.' }, { status: 503 });
  const db = createClient(url, anon, { auth: { persistSession: false } });
  const { error } = await db.rpc('get_trip', { p_token: 'keepalive' });
  if (error) {
    console.error(JSON.stringify({ event: 'keepalive_error', message: error.message }));
    return NextResponse.json({ ok: false }, { status: 502 });
  }
  return NextResponse.json({ ok: true, at: new Date().toISOString() });
}
