import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartColumn, FileDown, FileSpreadsheet, Printer } from 'lucide-react';
import { Button, Card, CategoryAvatar, EmptyState, Input, SectionTitle, Select, cx } from '../components/ui.jsx';
import { formatCents } from '../lib/money.js';
import { formatDate } from '../lib/dates.js';
import { categoryLook } from '../lib/categories.js';
import { MODE_LOOK, amountInWords, compactINR } from '../lib/india.js';
import { PERIODS, buildReport, periodRange } from '../lib/reports.js';
import { downloadReportCsv, downloadReportHtml, printReport } from '../lib/reportExport.js';
import { isNative } from '../lib/native.js';
import { useLedger } from '../lib/hooks.js';

function Stat({ label, cents, currency, tone, note }) {
  return (
    <Card className="p-3 sm:p-4">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
        {tone && <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: `var(--chart-${tone})` }} aria-hidden="true" />}
        {label}
      </p>
      <p className={cx('num mt-1 font-display text-xl font-semibold leading-tight sm:text-2xl', cents < 0 && 'text-neg')}>{formatCents(cents, currency)}</p>
      {note && <p className="mt-0.5 text-xs text-muted">{note}</p>}
    </Card>
  );
}

function BarList({ rows, total, currency, look }) {
  const max = rows[0]?.[1] || 1;
  return (
    <ul className="space-y-3">
      {rows.map(([name, cents]) => {
        const l = look(name);
        return (
          <li key={name}>
            <div className="flex items-center gap-2 text-sm">
              <span aria-hidden="true">{l.emoji}</span>
              <span className="min-w-0 flex-1 truncate">{name}</span>
              <span className="num text-xs text-muted">{total ? Math.round((cents / total) * 100) : 0}%</span>
              <span className="num w-24 text-right font-medium">{formatCents(cents, currency)}</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(3, (cents / max) * 100)}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function MonthTooltip({ active, payload, currency }) {
  if (!active || !payload?.length) return null;
  const m = payload[0].payload;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold">{m.label}</p>
      <p className="flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-sm" style={{ background: 'var(--chart-in)' }} /> In <span className="num ml-auto pl-3">{formatCents(m.in, currency)}</span>
      </p>
      <p className="flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-sm" style={{ background: 'var(--chart-out)' }} /> Out <span className="num ml-auto pl-3">{formatCents(m.out, currency)}</span>
      </p>
      <p className="mt-1 border-t border-line pt-1">
        Net <span className={cx('num float-right pl-3 font-semibold', m.in - m.out < 0 && 'text-neg')}>{formatCents(m.in - m.out, currency)}</span>
      </p>
    </div>
  );
}

export default function Reports() {
  const { accounts, transactions, currencyByCode, settings, today } = useLedger();
  const [period, setPeriod] = useState('this-month');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [scope, setScope] = useState('all');
  const [showTable, setShowTable] = useState(false);

  const code = accounts.some((a) => a.currencyCode === settings.defaultCurrencyCode) ? settings.defaultCurrencyCode : accounts[0]?.currencyCode;
  const currency = currencyByCode[code] || { code: 'INR', symbol: '₹', decimals: 2 };
  const scopeAccounts = useMemo(() => {
    const inCur = accounts.filter((a) => a.currencyCode === code);
    return scope === 'all' ? inCur : inCur.filter((a) => a.id === scope);
  }, [accounts, code, scope]);
  const ids = useMemo(() => new Set(scopeAccounts.map((a) => a.id)), [scopeAccounts]);
  const earliest = useMemo(() => transactions.reduce((m, t) => (t.date < m ? t.date : m), today), [transactions, today]);
  const range = periodRange(period, today, custom, earliest);
  const report = useMemo(() => buildReport(transactions, ids, range.from, range.to), [transactions, ids, range.from, range.to]);
  const scopeLabel = scope === 'all' ? `All ${code} accounts` : scopeAccounts[0]?.name || '';

  // Statement rows with a running balance. For one account it is the real account balance
  // (transfers included); for all accounts it is the running net of cash in minus cash out.
  const { entries, openingCents } = useMemo(() => {
    const names = new Map(accounts.map((a) => [a.id, a.name]));
    const single = scope !== 'all' ? scopeAccounts[0] : null;
    let run = 0;
    if (single) {
      run = single.openingBalanceCents;
      for (const t of transactions) if (t.accountId === single.id && t.date < range.from) run += t.amountCents;
    }
    const opening = run;
    const rows = transactions
      .filter((t) => ids.has(t.accountId) && (single || !t.linkedTransferId) && t.date >= range.from && t.date <= range.to)
      .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : (a.time || '') < (b.time || '') ? -1 : (a.time || '') > (b.time || '') ? 1 : (a.sameDayOrder || 0) - (b.sameDayOrder || 0)))
      .map((t) => {
        run += t.amountCents;
        return { ...t, accountName: names.get(t.accountId), runningCents: run };
      });
    return { entries: rows, openingCents: single ? opening : null };
  }, [transactions, ids, range.from, range.to, accounts, scope, scopeAccounts]);

  if (!accounts.length) {
    return <EmptyState icon={ChartColumn} title="No reports yet">Add an account and a few entries to see where your money goes.</EmptyState>;
  }

  const exportOpts = { title: `ArthaFlow report — ${range.label}`, scopeLabel, currency, dateFormat: settings.dateFormat, rows: entries, openingCents };
  const showMonths = report.months.length > 1;

  return (
    <div className="space-y-5 pb-24">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto font-display text-2xl font-semibold">Reports</h1>
        <div className="no-print flex flex-wrap gap-2">
          {!isNative && (
            <Button size="sm" variant="primary" onClick={() => printReport(report, exportOpts) || window.print()} title="Opens the statement; choose Save as PDF">
              <Printer size={13} /> PDF
            </Button>
          )}
          <Button size="sm" onClick={() => downloadReportHtml(report, exportOpts)} title="A report file you can open, print or send">
            <FileDown size={13} /> {isNative ? 'Share report' : 'Report file'}
          </Button>
          <Button size="sm" onClick={() => downloadReportCsv(report, exportOpts)} disabled={!entries.length}>
            <FileSpreadsheet size={13} /> CSV
          </Button>
        </div>
      </div>

      <div className="no-print space-y-2">
        <div className="scrollbar-thin -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Period">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              role="tab"
              aria-selected={period === p.value}
              onClick={() => setPeriod(p.value)}
              className={cx(
                'h-8 shrink-0 rounded-full border px-3 text-xs font-medium transition-colors',
                period === p.value ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface text-muted hover:text-fg'
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={scope} onChange={(e) => setScope(e.target.value)} className="h-8 w-52 text-xs" aria-label="Accounts">
            <option value="all">All {code} accounts</option>
            {accounts
              .filter((a) => a.currencyCode === code)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </Select>
          {period === 'custom' && (
            <>
              <Input type="date" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} className="h-8 w-40 text-xs" aria-label="From" />
              <Input type="date" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} className="h-8 w-40 text-xs" aria-label="To" />
            </>
          )}
          <span className="text-xs text-muted">
            {formatDate(range.from, settings.dateFormat)} – {formatDate(range.to, settings.dateFormat)} · {report.count} entries
          </span>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3" aria-label="Totals">
        <Stat label="Cash in" cents={report.cashIn} currency={currency} tone="in" />
        <Stat label="Cash out" cents={report.cashOut} currency={currency} tone="out" />
        <Stat
          label="Net"
          cents={report.net}
          currency={currency}
          note={report.savingsRate !== null ? `${report.savingsRate >= 0 ? 'Saved' : 'Overspent'} ${Math.abs(report.savingsRate)}% of income` : 'No income in this period'}
        />
        <Stat label="Average spend a day" cents={report.dailyAvgOut} currency={currency} note={`over ${report.days} days`} />
      </section>
      {report.net !== 0 && amountInWords(Math.abs(report.net), currency) && (
        <p className="-mt-3 text-xs italic text-muted">
          Net {report.net < 0 ? 'outflow' : 'saving'}: {amountInWords(Math.abs(report.net), currency)}
        </p>
      )}

      {(report.gstPaid > 0 || report.gstCollected > 0) && (
        <Card className="flex flex-wrap items-center gap-x-6 gap-y-1 p-3 text-sm">
          <span>🧾 GST paid inside your expenses <strong className="num">{formatCents(report.gstPaid, currency)}</strong></span>
          {report.gstCollected > 0 && (
            <span>
              GST in money received <strong className="num">{formatCents(report.gstCollected, currency)}</strong>
            </span>
          )}
          <span className="text-xs text-muted">Useful when claiming input tax credit.</span>
        </Card>
      )}

      {report.count === 0 ? (
        <Card>
          <EmptyState icon={ChartColumn} title="Nothing in this period">Pick a longer period or another account.</EmptyState>
        </Card>
      ) : (
        <>
          {showMonths && (
            <section>
              <SectionTitle>Month by month</SectionTitle>
              <Card className="p-4">
                <div className="mb-2 flex gap-4 text-xs text-muted" aria-hidden="true">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: 'var(--chart-in)' }} /> Cash in
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: 'var(--chart-out)' }} /> Cash out
                  </span>
                </div>
                <div className="h-56" role="img" aria-label={`Cash in and cash out for ${report.months.length} months`}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={report.months} barGap={2} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="var(--c-line)" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--c-muted)' }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                      <YAxis
                        tick={{ fontSize: 11, fill: 'var(--c-muted)' }}
                        axisLine={false}
                        tickLine={false}
                        width={52}
                        tickFormatter={(v) => compactINR(v, currency)}
                      />
                      <Tooltip cursor={{ fill: 'var(--c-surface-2)' }} content={<MonthTooltip currency={currency} />} />
                      <Bar dataKey="in" name="Cash in" fill="var(--chart-in)" radius={[4, 4, 0, 0]} maxBarSize={22} />
                      <Bar dataKey="out" name="Cash out" fill="var(--chart-out)" radius={[4, 4, 0, 0]} maxBarSize={22} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <button className="no-print mt-2 text-xs font-medium text-accent hover:underline" onClick={() => setShowTable((v) => !v)}>
                  {showTable ? 'Hide table' : 'Show as table'}
                </button>
                {showTable && (
                  <table className="mt-2 w-full text-sm">
                    <thead className="text-xs text-muted">
                      <tr>
                        <th className="py-1 text-left font-medium">Month</th>
                        <th className="text-right font-medium">In</th>
                        <th className="text-right font-medium">Out</th>
                        <th className="text-right font-medium">Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {report.months.map((m) => (
                        <tr key={m.ym}>
                          <td className="py-1">{m.label}</td>
                          <td className="num text-right">{formatCents(m.in, currency)}</td>
                          <td className="num text-right">{formatCents(m.out, currency)}</td>
                          <td className={cx('num text-right', m.in - m.out < 0 && 'text-neg')}>{formatCents(m.in - m.out, currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Card>
            </section>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <section className="min-w-0">
              <SectionTitle>Where the money went</SectionTitle>
              <Card className="p-4">
                {report.outByCat.length ? (
                  <BarList rows={report.outByCat.slice(0, 10)} total={report.cashOut} currency={currency} look={(c) => categoryLook(c)} />
                ) : (
                  <p className="text-sm text-muted">No spending in this period.</p>
                )}
                {report.outByCat.length > 10 && <p className="mt-3 text-xs text-muted">+ {report.outByCat.length - 10} smaller categories (in the report file)</p>}
              </Card>
            </section>

            <section className="min-w-0">
              <SectionTitle>Where it came from</SectionTitle>
              <Card className="p-4">
                {report.inByCat.length ? (
                  <BarList rows={report.inByCat.slice(0, 8)} total={report.cashIn} currency={currency} look={(c) => categoryLook(c, { amountCents: 1 })} />
                ) : (
                  <p className="text-sm text-muted">No money received in this period.</p>
                )}
              </Card>
            </section>

            <section className="min-w-0">
              <SectionTitle>By payment mode</SectionTitle>
              <Card className="divide-y divide-line overflow-hidden">
                {report.byMode.map(([mode, v]) => (
                  <div key={mode} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-full"
                      style={{ background: `color-mix(in srgb, var(--${MODE_LOOK[mode]?.color || 'note-500'}) 26%, transparent)` }}
                      aria-hidden="true"
                    >
                      {MODE_LOOK[mode]?.emoji || '❔'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{mode}</span>
                      <span className="block text-xs text-muted">{v.count} entries</span>
                    </span>
                    <span className="text-right text-xs">
                      {v.out > 0 && <span className="num block">Out {formatCents(v.out, currency)}</span>}
                      {v.in > 0 && <span className="num block text-muted">In {formatCents(v.in, currency)}</span>}
                    </span>
                  </div>
                ))}
              </Card>
            </section>

            <section className="min-w-0">
              <SectionTitle>Biggest expenses</SectionTitle>
              <Card className="divide-y divide-line overflow-hidden">
                {report.biggest.length === 0 && <p className="p-4 text-sm text-muted">No spending in this period.</p>}
                {report.biggest.map((t) => (
                  <div key={t.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                    <CategoryAvatar category={t.category} payee={t.payee} amountCents={t.amountCents} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{t.payee || t.category || 'Untitled'}</span>
                      <span className="block truncate text-xs text-muted">
                        {formatDate(t.date, settings.dateFormat)} · {t.category || 'Uncategorised'}
                      </span>
                    </span>
                    <span className="num font-medium">{formatCents(-t.amountCents, currency)}</span>
                  </div>
                ))}
                {report.topPayees.length > 1 && (
                  <div className="bg-surface-2/60 px-3 py-2 text-xs text-muted">
                    Paid most to:{' '}
                    {report.topPayees.map(([p, c], i) => (
                      <span key={p}>
                        {i > 0 && ', '}
                        <strong className="text-fg">{p}</strong> {formatCents(c, currency)}
                      </span>
                    ))}
                  </div>
                )}
              </Card>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
