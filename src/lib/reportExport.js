// A self-contained, printable HTML statement of a report. Opens in any browser; "Print → Save as PDF" makes a PDF.
import { formatCents } from './money.js';
import { formatDate } from './dates.js';
import { amountInWords, formatTime } from './india.js';
import { toCSV, downloadText } from './csv.js';
import { centsToPlain } from './money.js';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function reportToHtml(r, { title, scopeLabel, currency, dateFormat, rows, openingCents = null }) {
  const f = (c) => esc(formatCents(c, currency));
  const table = (head, body) =>
    `<table><thead><tr>${head.map((h, i) => `<th${i ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body
      .map((cells) => `<tr>${cells.map((c, i) => `<td${i ? ' class="n"' : ''}>${c}</td>`).join('')}</tr>`)
      .join('')}</tbody></table>`;
  const pct = (c, total) => (total ? `${Math.round((c / total) * 100)}%` : '');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1e1a33;max-width:820px;margin:24px auto;padding:0 16px;font-size:14px}
h1{font-size:22px;margin:0}h2{font-size:15px;margin:22px 0 6px;border-bottom:2px solid #5b45c9;padding-bottom:3px}
.sub{color:#6b6585;margin:2px 0 14px}.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.card{border:1px solid #e3def2;border-radius:10px;padding:10px}.card b{display:block;font-size:18px;margin-top:2px}
table{width:100%;border-collapse:collapse}th,td{padding:5px 6px;border-bottom:1px solid #eee;text-align:left}
th{font-size:12px;color:#6b6585}.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.meta{display:flex;justify-content:space-between;margin:8px 0 4px;font-size:13px}.dur{background:#f5f3fb;border:1px solid #e3def2;border-radius:6px;padding:6px 10px;margin:0 0 12px;font-size:13px}.in{color:#138a5b}.out{color:#d2335c}thead th{background:#f0edf9}
.words{color:#6b6585;font-style:italic;font-size:12px}.foot{margin-top:24px;color:#6b6585;font-size:11px}
@media print{body{margin:0}}
</style></head><body>
<h1>${esc(title)}</h1>
<div class="meta"><span>Book: <b>${esc(scopeLabel)}</b></span><span>Generated: ${esc(new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }))}</span></div>
<p class="dur">Duration: ${esc(formatDate(r.from, dateFormat))} – ${esc(formatDate(r.to, dateFormat))} · ${r.count} entries</p>
<div class="cards">
<div class="card">Total cash in<b class="in">${f(r.cashIn)}</b></div>
<div class="card">Total cash out<b class="out">${f(r.cashOut)}</b></div>
<div class="card">Net<b>${f(r.net)}</b></div>
</div>
<p class="words">Net: ${esc(amountInWords(Math.abs(r.net), currency) || '')}${r.net < 0 ? ' (more spent than received)' : ''}</p>
${r.gstPaid || r.gstCollected ? `<p>GST paid (inside expenses): <b>${f(r.gstPaid)}</b>${r.gstCollected ? ` · GST collected: <b>${f(r.gstCollected)}</b>` : ''}</p>` : ''}
<h2>Month by month</h2>
${table(['Month', 'Cash in', 'Cash out', 'Net'], r.months.map((m) => [esc(m.label), f(m.in), f(m.out), f(m.in - m.out)]))}
<h2>Spending by category</h2>
${table(['Category', 'Amount', 'Share'], r.outByCat.map(([c, v]) => [esc(c), f(v), pct(v, r.cashOut)]))}
${r.inByCat.length ? `<h2>Money received by category</h2>${table(['Category', 'Amount', 'Share'], r.inByCat.map(([c, v]) => [esc(c), f(v), pct(v, r.cashIn)]))}` : ''}
<h2>By payment mode</h2>
${table(['Mode', 'Cash in', 'Cash out', 'Entries'], r.byMode.map(([m, v]) => [esc(m), f(v.in), f(v.out), String(v.count)]))}
${rows?.length ? `<h2>All entries</h2>${openingCents !== null ? `<p>Opening balance: <b>${f(openingCents)}</b></p>` : ''}${table(
    ['Date', 'Remarks', 'Mode', 'Cash in', 'Cash out', openingCents !== null ? 'Balance' : 'Running net'],
    rows.map((t) => [
      esc(formatDate(t.date, dateFormat)) + (t.time ? `<br><small>${esc(formatTime(t.time))}</small>` : ''),
      esc([t.payee || t.notes || 'No remarks', t.category, openingCents === null ? t.accountName : ''].filter(Boolean).join(' · ')),
      esc(t.paymentMode || ''),
      t.amountCents > 0 ? `<span class="in">${f(t.amountCents)}</span>` : '',
      t.amountCents < 0 ? `<span class="out">${f(-t.amountCents)}</span>` : '',
      f(t.runningCents),
    ])
  )}${openingCents !== null ? `<p>Closing balance: <b>${f(rows[rows.length - 1].runningCents)}</b></p>` : ''}` : ''}
<p class="foot">Made with ArthaFlow on ${esc(new Date().toLocaleString('en-IN'))}. Transfers between your own accounts are not counted as cash in or out.</p>
</body></html>`;
}

export function downloadReportHtml(r, opts) {
  downloadText(`arthaflow-report-${r.from}-to-${r.to}.html`, reportToHtml(r, opts), 'text/html');
}

export function downloadReportCsv(r, { currency, rows }) {
  const d = currency.decimals;
  const body = rows.map((t) => [
    t.date,
    t.accountName,
    t.payee,
    t.category,
    t.paymentMode || '',
    centsToPlain(t.amountCents, d),
    t.amountCents > 0 ? 'Cash in' : 'Cash out',
    t.gstRate || '',
    t.notes,
    t.time || '',
    centsToPlain(t.runningCents ?? 0, d),
  ]);
  downloadText(
    `arthaflow-entries-${r.from}-to-${r.to}.csv`,
    toCSV([['Date', 'Account', 'Payee', 'Category', 'Payment Mode', 'Amount', 'Type', 'GST %', 'Notes', 'Time', 'Balance'], ...body]),
    'text/csv'
  );
}

/** Open the statement in a new tab and bring up the print dialog ("Save as PDF"). Web only. */
export function printReport(r, opts) {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write(reportToHtml(r, opts).replace('</body>', '<script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body>'));
  w.document.close();
  return true;
}
