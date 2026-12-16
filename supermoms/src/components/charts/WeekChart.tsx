'use client';

import s from './WeekChart.module.css';

/* Views by the week a video was posted: one series, one colour, value on hover or focus.
   Used by the admin Dashboard and a Super Mom's own Dashboard. */

const compact = (n: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const full = (n: number) => new Intl.NumberFormat('en-UG').format(n);

export function WeekChart({ weeks, values, platform }: { weeks: Date[]; values: number[]; platform: string }) {
  const max = Math.max(...values, 1);
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / step) * step;
  const label = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (
    <div className={s.chart}>
      <div className={s.plot} role="img" aria-label={`Views of ${platform} videos by the week they were posted, last 12 weeks. Highest week: ${full(Math.max(...values))}.`}>
        {[1, 0.5].map((g) => <div key={g} className={s.gridLine} style={{ bottom: `${g * 100}%` }}><span>{compact(top * g)}</span></div>)}
        <div className={s.bars}>
          {values.map((v, i) => (
            <div key={weeks[i].toISOString()} className={s.barSlot} tabIndex={0} aria-label={`Week of ${label(weeks[i])}: ${full(v)} views`}>
              <div className={s.bar} style={{ height: `${(v / top) * 100}%` }} />
              <div className={s.tip}><b>{full(v)} views</b><span>Week of {label(weeks[i])}</span></div>
            </div>
          ))}
        </div>
      </div>
      <div className={s.axis}>{weeks.map((w, i) => <span key={w.toISOString()}>{i % 2 === 0 ? label(w) : ''}</span>)}</div>
    </div>
  );
}

/** The last 12 weeks, Monday to Sunday (UTC), oldest first. */
export function last12Weeks() {
  const DAY = 86400_000;
  const monday = new Date(); monday.setUTCHours(0, 0, 0, 0); monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return Array.from({ length: 12 }, (_, i) => new Date(monday.getTime() - (11 - i) * 7 * DAY));
}
