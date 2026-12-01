'use client';

// The travel calendar at the top of the home screen: a month at a glance, each trip a coloured
// band across its days, a plane on every day you fly, and a button to paste flight details.

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { monthGrid, monthTitle, shiftMonth, startMonth, tripSpan } from '@/lib/calendar';
import { ticketRange, type TripSummary } from '@/lib/home';
import { Icon } from './ui';

export const TRIP_COLORS = ['var(--lagoon)', 'var(--gold)', '#A9B8FF', '#F2A7C3', '#FFB37A', '#9FD8FF'];
const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function Calendar({ trips, today, onPaste }: { trips: TripSummary[]; today: string; onPaste: () => void }) {
  const [month, setMonth] = useState(() => startMonth(trips, today));
  // The phone's date arrives after the first render; open on the right month once it does.
  useEffect(() => setMonth(startMonth(trips, today)), [today.slice(0, 7), trips.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const weeks = monthGrid(month, trips);
  const shown = trips
    .map((t, i) => ({ t, i, span: tripSpan(t) }))
    .filter(x => x.span && x.span.from.slice(0, 7) <= month && month <= x.span.to.slice(0, 7));

  return (
    <section className="cal" aria-label="Travel calendar">
      <div className="cal-head">
        <button className="cal-nav" aria-label="Previous month" onClick={() => setMonth(m => shiftMonth(m, -1))}><Icon name="chevron_left" /></button>
        <h2 aria-live="polite">{monthTitle(month)}</h2>
        <button className="cal-nav" aria-label="Next month" onClick={() => setMonth(m => shiftMonth(m, 1))}><Icon name="chevron_right" /></button>
      </div>
      <div className="cal-grid" role="grid">
        <div className="cal-row wk" role="row">{WEEK.map((w, i) => <span key={i} role="columnheader">{w}</span>)}</div>
        {weeks.map(week => (
          <div className="cal-row" role="row" key={week[0].date}>
            {week.map(d => {
              const t = d.trip >= 0 ? trips[d.trip] : null;
              const label = `${Number(d.date.slice(8))} ${monthTitle(d.date.slice(0, 7))}${t ? `, ${t.name}` : ''}${d.flights.length ? `, flight ${d.flights.join(', ')}` : ''}`;
              const cls = ['cal-day', d.inMonth ? '' : 'out', t ? 'on' : '', d.start ? 's' : '', d.end ? 'e' : '', d.date === today ? 'today' : ''].join(' ');
              const style = t ? ({ '--c': TRIP_COLORS[d.trip % TRIP_COLORS.length] } as React.CSSProperties) : undefined;
              const inner = (
                <>
                  <span className="n">{Number(d.date.slice(8))}</span>
                  {d.flights.length > 0 && <Icon name="flight" className="cal-fly" />}
                </>
              );
              return t
                ? <Link key={d.date} href={`/t/${t.token}`} className={cls} style={style} role="gridcell" aria-label={label} draggable={false}>{inner}</Link>
                : <span key={d.date} className={cls} role="gridcell" aria-label={label}>{inner}</span>;
            })}
          </div>
        ))}
      </div>
      {shown.length > 0 && (
        <div className="cal-keys">
          {shown.map(({ t, i, span }) => (
            <Link key={t.token} href={`/t/${t.token}`} className="cal-key" style={{ '--c': TRIP_COLORS[i % TRIP_COLORS.length] } as React.CSSProperties}>
              <i aria-hidden="true" />{t.name}<small>{ticketRange(span!.from, span!.to)}</small>
            </Link>
          ))}
        </div>
      )}
      <button className="cal-paste" onClick={onPaste}>
        <Icon name="content_paste" />
        <span>Paste flight details<small>From an email, a text or WhatsApp. Passage adds them to your calendar.</small></span>
      </button>
    </section>
  );
}
