import { useId, useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { TrendingDown, TriangleAlert } from 'lucide-react';
import { Segmented, cx } from './ui.jsx';
import { formatCents, pow10 } from '../lib/money.js';
import { formatDate, shortDate } from '../lib/dates.js';
import { projectionSeries } from '../lib/ledger.js';

function compact(cents, currency) {
  const major = cents / pow10(currency?.decimals ?? 2);
  const abs = Math.abs(major);
  const sym = currency?.symbol ?? '';
  const sign = major < 0 ? '-' : '';
  if (currency?.code === 'INR') {
    if (abs >= 1e7) return `${sign}${sym}${(abs / 1e7).toFixed(abs >= 1e8 ? 0 : 1)}Cr`;
    if (abs >= 1e5) return `${sign}${sym}${(abs / 1e5).toFixed(abs >= 1e6 ? 0 : 1)}L`;
    if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}k`;
    return `${sign}${sym}${Math.round(abs)}`;
  }
  if (abs >= 1e9) return `${sign}${sym}${(abs / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}k`;
  return `${sign}${sym}${Math.round(abs)}`;
}

/**
 * Projected Ending balance, day by day, for one or more accounts sharing a currency.
 * The area turns red below zero and the first overdraft date is called out.
 */
export default function ProjectionChart({ accounts, txIndex, schedules, today, currency, dateFormat, title, height = 220 }) {
  const [days, setDays] = useState(30);
  const gradId = useId().replace(/:/g, '');
  const series = useMemo(
    () => projectionSeries(accounts, txIndex, schedules, today, days),
    [accounts, txIndex, schedules, today, days]
  );

  const { min, max, firstNeg, lowest } = useMemo(() => {
    let mn = Infinity;
    let mx = -Infinity;
    let fn = null;
    let low = series[0];
    for (const p of series) {
      mn = Math.min(mn, p.balanceCents);
      mx = Math.max(mx, p.balanceCents);
      if (p.balanceCents < 0 && !fn) fn = p;
      if (p.balanceCents < low.balanceCents) low = p;
    }
    return { min: mn, max: mx, firstNeg: fn, lowest: low };
  }, [series]);

  // Where zero sits inside the gradient (0 = top, 1 = bottom).
  const zeroOffset = max <= 0 ? 0 : min >= 0 ? 1 : max / (max - min);
  const end = series[series.length - 1];
  const start = series[0];
  const delta = end.balanceCents - start.balanceCents;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-muted">{title || 'Cashflow projection'}</div>
          <div className="mt-0.5 text-sm">
            <span className="num font-semibold">{formatCents(end.balanceCents, currency)}</span>
            <span className="text-muted"> in {days} days </span>
            <span className={cx('num text-xs', delta < 0 ? 'text-neg' : 'text-pos')}>({formatCents(delta, currency, { sign: true })})</span>
          </div>
        </div>
        <Segmented size="sm" value={days} onChange={setDays} options={[{ value: 30, label: '30d' }, { value: 60, label: '60d' }, { value: 90, label: '90d' }]} />
      </div>

      <div style={{ height }} className="-ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={`fill-${gradId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset={0} stopColor="var(--c-accent)" stopOpacity={0.28} />
                <stop offset={zeroOffset} stopColor="var(--c-accent)" stopOpacity={0.06} />
                <stop offset={zeroOffset} stopColor="var(--c-neg)" stopOpacity={0.12} />
                <stop offset={1} stopColor="var(--c-neg)" stopOpacity={0.32} />
              </linearGradient>
              <linearGradient id={`stroke-${gradId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset={zeroOffset} stopColor="var(--c-accent)" />
                <stop offset={zeroOffset} stopColor="var(--c-neg)" />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--c-line)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={shortDate}
              tick={{ fill: 'var(--c-muted)', fontSize: 11 }}
              axisLine={{ stroke: 'var(--c-line)' }}
              tickLine={false}
              minTickGap={24}
            />
            <YAxis
              tickFormatter={(v) => compact(v, currency)}
              tick={{ fill: 'var(--c-muted)', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={60}
              domain={[(dataMin) => Math.min(0, dataMin), 'auto']}
            />
            <Tooltip
              cursor={{ stroke: 'var(--c-line-strong)' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload;
                return (
                  <div className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs shadow-lg">
                    <div className="text-muted">{formatDate(p.date, dateFormat)}</div>
                    <div className={cx('num text-sm font-semibold', p.balanceCents < 0 && 'text-neg')}>
                      {formatCents(p.balanceCents, currency)}
                    </div>
                    {p.changeCents !== 0 && (
                      <div className={cx('num', p.changeCents < 0 ? 'text-neg' : 'text-pos')}>
                        {formatCents(p.changeCents, currency, { sign: true })} that day
                      </div>
                    )}
                  </div>
                );
              }}
            />
            {min < 0 && <ReferenceLine y={0} stroke="var(--c-neg)" strokeDasharray="4 3" />}
            <Area
              type="stepAfter"
              dataKey="balanceCents"
              stroke={min >= 0 ? 'var(--c-accent)' : max <= 0 ? 'var(--c-neg)' : `url(#stroke-${gradId})`}
              strokeWidth={2}
              fill={`url(#fill-${gradId})`}
              isAnimationActive={false}
            />
            {firstNeg && <ReferenceDot x={firstNeg.date} y={firstNeg.balanceCents} r={4} fill="var(--c-neg)" stroke="var(--c-surface)" />}
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {firstNeg ? (
        <div className="mt-2 flex items-start gap-2 rounded-md border border-neg/50 bg-neg/8 px-3 py-2 text-xs">
          <TriangleAlert size={14} className="mt-0.5 shrink-0 text-neg" />
          <span>
            <strong className="text-neg">Overdraft warning:</strong> balance drops below zero on{' '}
            <strong>{formatDate(firstNeg.date, dateFormat)}</strong> ({formatCents(firstNeg.balanceCents, currency)}). Lowest point{' '}
            <strong className="num">{formatCents(lowest.balanceCents, currency)}</strong> on {formatDate(lowest.date, dateFormat)}.
          </span>
        </div>
      ) : (
        lowest.balanceCents < start.balanceCents && (
          <div className="mt-2 flex items-center gap-2 text-xs text-muted">
            <TrendingDown size={13} /> Lowest point {formatCents(lowest.balanceCents, currency)} on {formatDate(lowest.date, dateFormat)} — stays above zero.
          </div>
        )
      )}
    </div>
  );
}
