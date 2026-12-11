import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Icon } from '../../../components/ui'
import { managerRequest } from '../workspace/manager-api'
import './ManagerReportsPage.css'

type Entry = { date: string; description: string; source: string; amount: number }
type Report = {
  status: 'draft' | 'finalized'
  totals: { revenue: number; expense: number; net: number; revenue_change: number | null; expense_change: number | null; net_change: number | null }
  trend: { year: number; month: number; revenue: number; expense: number }[]
  revenue_sources: { key: string; name: string; amount: number }[]
  expenses_by_category: { category_id: number; category_name: string; amount: number }[]
  latest_incomes: Entry[]
  latest_expenses: Entry[]
}
type Allocation = { operator_id: number; operator_name: string; jobs_count: number; recommended_percentage: string; percentage: string | null; amount: number }
type Payroll = { status: 'draft' | 'finalized'; studio_profit_percentage: string; studio_profit_amount: number; allocations: Allocation[] }
type Summary = { totals: { net_profit: number } }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const monthFmt = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' })
const now = new Date()
const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
const rp = (n: number) => `Rp${new Intl.NumberFormat('id-ID').format(Math.round(n))}`
const pct = (n: number) => `${Math.round(n * 100) / 100}%`
const shortDate = (d: string) => { const [, m, day] = d.split('-'); return `${day} ${MONTHS[Number(m) - 1] ?? ''}` }

function useLoad<T>(path: string) {
  const [state, setState] = useState<{ path: string; data: T | null; error: string }>({ path: '', data: null, error: '' })
  const [nonce, setNonce] = useState(0)
  const key = `${path}#${nonce}`
  useEffect(() => {
    let active = true
    managerRequest<{ data: T }>(path)
      .then((r) => { if (active) setState({ path: key, data: r.data, error: '' }) })
      .catch((f: unknown) => { if (active) setState({ path: key, data: null, error: f instanceof Error ? f.message : 'Gagal memuat data.' }) })
    return () => { active = false }
  }, [path, key])
  return { ...state, loading: state.path !== key, reload: () => setNonce((n) => n + 1), set: (data: T) => setState({ path: key, data, error: '' }) }
}

export default function ManagerReportsPage() {
  const [month, setMonth] = useState(thisMonth)
  const [tab, setTab] = useState<'finance' | 'payroll'>('finance')
  const [year, m] = month.split('-').map(Number)
  const query = `year=${year}&month=${m}`
  const report = useLoad<Report>(`finance/report?${query}`)
  const payroll = useLoad<Payroll>(`finance/payroll-allocations?${query}`)
  const summary = useLoad<Summary>(`finance/monthly-summary?${query}`)
  const finalized = (tab === 'payroll' ? payroll.data?.status : report.data?.status) === 'finalized'
  const ended = month < thisMonth
  const label = monthFmt.format(new Date(year, m - 1, 1))
  const reloadAll = () => { report.reload(); payroll.reload(); summary.reload() }

  return <section className="rep-page">
    {ended && tab === 'payroll' && <p className="rep-banner"><Icon name="lock" size={18} aria-hidden="true" />Periode berakhir.{!finalized && ' Payroll bulan ini sudah bisa difinalisasi.'}</p>}
    <div className="rep-card">
      <header className="rep-head">
        <div className="rep-head__title"><h2>{label}</h2><span className={`rep-status rep-status--${finalized ? 'final' : 'draft'}`}><Icon name={finalized ? 'lock' : 'file'} size={14} aria-hidden="true" />{finalized ? 'Final' : 'Draft'}</span></div>
        <div className="rep-head__tools">
          <label className="rep-month"><Icon name="calendar" size={18} aria-hidden="true" /><input type="month" aria-label="Periode laporan" value={month} max={thisMonth} onChange={(e) => { if (e.target.value) setMonth(e.target.value) }} /></label>
          <Button leadingIcon="download" onClick={() => window.print()}>Simpan PDF</Button>
        </div>
      </header>
      <nav className="rep-tabs" role="tablist" aria-label="Jenis laporan">
        <button type="button" role="tab" aria-selected={tab === 'finance'} className={tab === 'finance' ? 'is-active' : ''} onClick={() => setTab('finance')}>Laporan Keuangan</button>
        <button type="button" role="tab" aria-selected={tab === 'payroll'} className={tab === 'payroll' ? 'is-active' : ''} onClick={() => setTab('payroll')}>Payroll</button>
      </nav>
      {tab === 'finance'
        ? report.loading ? <p className="rep-state" role="status">Memuat laporan…</p> : report.error || !report.data ? <Failed message={report.error} retry={report.reload} /> : <Finance data={report.data} previous={monthFmt.format(new Date(year, m - 2, 1))} />
        : payroll.loading || summary.loading ? <p className="rep-state" role="status">Memuat payroll…</p> : payroll.error || !payroll.data ? <Failed message={payroll.error} retry={payroll.reload} />
          : <PayrollTab key={`${month}-${payroll.data.status}`} data={payroll.data} base={Math.max(0, summary.data?.totals.net_profit ?? 0)} year={year} month={m} ended={ended} onSaved={payroll.set} onFinalized={reloadAll} />}
    </div>
  </section>
}

function Failed({ message, retry }: { message: string; retry: () => void }) {
  return <div className="rep-state"><p role="alert">{message || 'Gagal memuat data.'}</p><Button variant="text" onClick={retry}>Coba lagi</Button></div>
}

function Change({ value, previous, invert = false }: { value: number | null; previous: string; invert?: boolean }) {
  if (value === null) return <small className="rep-change">Belum ada data {previous}</small>
  const good = invert ? value <= 0 : value >= 0
  return <small className={`rep-change ${good ? 'is-good' : 'is-bad'}`}><Icon name={value >= 0 ? 'trending-up' : 'trending-down'} size={14} aria-hidden="true" /><b>{Math.abs(value)}%</b> dari bulan {previous}</small>
}

function Finance({ data, previous }: { data: Report; previous: string }) {
  const revenueTotal = data.totals.revenue || 1
  const expenseTotal = data.totals.expense || 1
  const maxSource = Math.max(1, ...data.revenue_sources.map((s) => s.amount))
  const maxExpense = Math.max(1, ...data.expenses_by_category.map((c) => c.amount))
  return <>
    <div className="rep-stats rep-stats--3">
      <div><span>Total Pendapatan</span><strong className="rep-green">{rp(data.totals.revenue)}</strong><Change value={data.totals.revenue_change} previous={previous} /></div>
      <div><span>Total Pengeluaran</span><strong className="rep-red">{rp(data.totals.expense)}</strong><Change value={data.totals.expense_change} previous={previous} invert /></div>
      <div><span>Laba Bersih</span><strong>{rp(data.totals.net)}</strong><Change value={data.totals.net_change} previous={previous} /></div>
    </div>
    <Trend trend={data.trend} />
    <div className="rep-split">
      <div className="rep-panel">
        <div className="rep-panel__block"><div className="rep-panel__head"><h3>Sumber Pendapatan</h3><span>Proporsi</span></div>
          <ul className="rep-bars">{data.revenue_sources.map((s) => <li key={s.key}><span>{s.name}</span><div className="rep-bar"><i className="rep-bar--green" style={{ width: `${(s.amount / maxSource) * 100}%` }} /></div><b>{rp(s.amount)}</b><em>{Math.round((s.amount / revenueTotal) * 100)}%</em></li>)}</ul>
        </div>
        <Entries title="Pendapatan Masuk" link="/invoice" rows={data.latest_incomes} sourceLabel="Sumber" sign="+" />
      </div>
      <div className="rep-panel">
        <div className="rep-panel__block"><div className="rep-panel__head"><h3>Pengeluaran</h3><span>Proporsi</span></div>
          {data.expenses_by_category.length === 0 ? <p className="rep-muted">Belum ada pengeluaran bulan ini.</p>
            : <ul className="rep-bars">{data.expenses_by_category.map((c) => <li key={c.category_id}><span>{c.category_name}</span><div className="rep-bar"><i className="rep-bar--red" style={{ width: `${(c.amount / maxExpense) * 100}%` }} /></div><b>{rp(c.amount)}</b><em>{Math.round((c.amount / expenseTotal) * 100)}%</em></li>)}</ul>}
        </div>
        <Entries title="Pengeluaran tercatat" link="/pengeluaran" rows={data.latest_expenses} sourceLabel="Kategori" sign="-" />
      </div>
    </div>
  </>
}

function Entries({ title, link, rows, sourceLabel, sign }: { title: string; link: string; rows: Entry[]; sourceLabel: string; sign: '+' | '-' }) {
  return <div className="rep-panel__block rep-panel__block--table">
    <div className="rep-panel__head"><h3>{title}</h3><Link to={link}>Lihat Semua <Icon name="arrow-right" size={14} aria-hidden="true" /></Link></div>
    {rows.length === 0 ? <p className="rep-muted">Belum ada data bulan ini.</p> : <table className="rep-table">
      <thead><tr><th>Tanggal</th><th>Deskripsi</th><th>{sourceLabel}</th><th className="rep-num">Nominal</th></tr></thead>
      <tbody>{rows.map((r, i) => <tr key={`${r.date}-${i}`}><td>{shortDate(r.date)}</td><td>{r.description}</td><td>{r.source}</td><td className={`rep-num ${sign === '+' ? 'rep-green' : 'rep-red'}`}>{sign}{rp(r.amount)}</td></tr>)}</tbody>
    </table>}
  </div>
}

function Trend({ trend }: { trend: Report['trend'] }) {
  const W = 1200, H = 220, padL = 64, padB = 22
  const max = Math.max(1, ...trend.flatMap((t) => [t.revenue, t.expense]))
  const step = Math.pow(10, Math.floor(Math.log10(max)))
  const top = Math.ceil(max / step) * step
  const x = (i: number) => padL + 16 + (i * (W - padL - 40)) / Math.max(1, trend.length - 1)
  const y = (v: number) => 8 + (1 - v / top) * (H - padB - 8)
  const line = (key: 'revenue' | 'expense') => trend.map((t, i) => `${i ? 'L' : 'M'}${x(i)},${y(t[key])}`).join(' ')
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => top * f)
  const first = trend[0], last = trend[trend.length - 1]
  const axis = (v: number) => v >= 1e6 ? `Rp${Math.round(v / 1e5) / 10} jt` : v >= 1e3 ? `Rp${Math.round(v / 1e3)} rb` : `Rp${v}`
  return <div className="rep-trend">
    <div className="rep-trend__head"><h3>Tren bulanan <span>{first && last ? `${MONTHS[first.month - 1]}–${MONTHS[last.month - 1]} ${last.year}` : ''}</span></h3>
      <div className="rep-legend"><span className="is-green">Pendapatan</span><span className="is-red">Pengeluaran</span></div></div>
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Grafik pendapatan dan pengeluaran enam bulan terakhir">
      <rect x={x(trend.length - 1) - 24} y={0} width={48} height={H - padB} className="rep-trend__focus" />
      {ticks.map((t) => <g key={t}><line x1={padL} x2={W} y1={y(t)} y2={y(t)} className="rep-trend__grid" /><text x={padL - 10} y={y(t) + 4} textAnchor="end" className="rep-trend__axis">{axis(t)}</text></g>)}
      <path d={line('revenue')} className="rep-trend__line is-green" />
      <path d={line('expense')} className="rep-trend__line is-red" />
      {trend.map((t, i) => <g key={`${t.year}-${t.month}`}>
        <circle cx={x(i)} cy={y(t.revenue)} r={i === trend.length - 1 ? 5 : 3.5} className="is-green"><title>{`Pendapatan ${MONTHS[t.month - 1]}: ${rp(t.revenue)}`}</title></circle>
        <circle cx={x(i)} cy={y(t.expense)} r={i === trend.length - 1 ? 5 : 3.5} className="is-red"><title>{`Pengeluaran ${MONTHS[t.month - 1]}: ${rp(t.expense)}`}</title></circle>
        <text x={x(i)} y={H - 4} textAnchor="middle" className={`rep-trend__month${i === trend.length - 1 ? ' is-current' : ''}`}>{MONTHS[t.month - 1]}</text>
      </g>)}
    </svg>
  </div>
}

function PayrollTab({ data, base, year, month, ended, onSaved, onFinalized }: { data: Payroll; base: number; year: number; month: number; ended: boolean; onSaved: (p: Payroll) => void; onFinalized: () => void }) {
  const final = data.status === 'finalized'
  const [editing, setEditing] = useState(false)
  const [studio, setStudio] = useState(data.studio_profit_percentage)
  const [values, setValues] = useState<Record<number, string>>(() => Object.fromEntries(data.allocations.map((a) => [a.operator_id, a.percentage ?? a.recommended_percentage])))
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirming, setConfirming] = useState(false)
  const perPage = 10
  const num = (s: string | null | undefined) => { const n = Number(s); return Number.isFinite(n) ? n : 0 }
  const opPct = (a: Allocation) => final ? num(a.percentage) : num(values[a.operator_id])
  const studioPct = final ? num(data.studio_profit_percentage) : num(studio)
  const opTotal = data.allocations.reduce((s, a) => s + opPct(a), 0)
  const allocated = studioPct + opTotal
  const rest = Math.max(0, 100 - allocated)
  const amount = (p: number, a?: Allocation) => final && a ? a.amount : Math.floor((base * p) / 100)
  const studioAmount = final ? data.studio_profit_amount : amount(studioPct)
  const rows = data.allocations.slice((page - 1) * perPage, page * perPage)
  const lastPage = Math.max(1, Math.ceil(data.allocations.length / perPage))
  const valid = allocated <= 100.0001 && [studio, ...Object.values(values)].every((v) => /^\d{1,3}(\.\d{1,2})?$/.test(v) && Number(v) <= 100)

  async function save() {
    setBusy(true); setError(''); setNotice('')
    try {
      const r = await managerRequest<{ data: Payroll }>('finance/payroll-allocations', 'PUT', { year, month, studio_profit_percentage: studio, allocations: data.allocations.map((a) => ({ operator_id: a.operator_id, percentage: values[a.operator_id] })) })
      onSaved(r.data); setEditing(false); setNotice('Draft alokasi tersimpan.')
    } catch (f) { setError(f instanceof Error ? f.message : 'Gagal menyimpan alokasi.') } finally { setBusy(false) }
  }
  async function finalize() {
    setBusy(true); setError('')
    try { await managerRequest('finance/payroll-finalization', 'POST', { year, month }); setConfirming(false); onFinalized() }
    catch (f) { setError(f instanceof Error ? f.message : 'Gagal memfinalisasi payroll.'); setConfirming(false) } finally { setBusy(false) }
  }

  return <>
    <div className="rep-stats rep-stats--4">
      <div><span>Laba Bersih (dasar payroll)</span><strong>{rp(base)}</strong></div>
      <div><span>Bagian Studio <em>{pct(studioPct)}</em></span><strong>{rp(studioAmount)}</strong></div>
      <div><span>Total Alokasi Operator <em>{pct(opTotal)}</em></span><strong className="rep-green">{rp(final ? data.allocations.reduce((s, a) => s + a.amount, 0) : amount(opTotal))}</strong></div>
      <div><span>Sisa yang Belum Dialokasikan <em>{pct(rest)}</em></span><strong className="rep-red">{rp(amount(rest))}</strong></div>
    </div>
    <div className="rep-alloc">
      <div className="rep-panel__head"><h3>Alokasi Operator</h3>{!final && <button type="button" className="rep-link" onClick={() => setEditing(!editing)}>{editing ? 'Selesai mengatur' : 'Atur alokasi'}</button>}</div>
      {editing && <label className="rep-studio-input">Bagian Studio (%)<input inputMode="decimal" value={studio} onChange={(e) => setStudio(e.target.value)} /></label>}
      {data.allocations.length === 0 ? <p className="rep-muted">Belum ada operator yang mengerjakan project bulan ini.</p> : <table className="rep-table rep-table--alloc">
        <thead><tr><th>Operator</th><th>Pekerjaan bulan ini</th><th>Rekomendasi (%)</th><th>Alokasi (%)</th><th className="rep-num">Nominal</th></tr></thead>
        <tbody>{rows.map((a) => <tr key={a.operator_id}>
          <td>{a.operator_name}</td><td>{a.jobs_count}</td><td>{pct(num(a.recommended_percentage))}</td>
          <td>{editing ? <input className="rep-pct" aria-label={`Alokasi ${a.operator_name}`} inputMode="decimal" value={values[a.operator_id] ?? ''} onChange={(e) => setValues({ ...values, [a.operator_id]: e.target.value })} /> : pct(opPct(a))}</td>
          <td className="rep-num rep-green">{rp(amount(opPct(a), a))}</td>
        </tr>)}
          <tr className="rep-total"><td>Total</td><td>{data.allocations.reduce((s, a) => s + a.jobs_count, 0)}</td><td>{pct(data.allocations.reduce((s, a) => s + num(a.recommended_percentage), 0))}</td><td>{pct(opTotal)}</td><td className="rep-num rep-green">{rp(final ? data.allocations.reduce((s, a) => s + a.amount, 0) : amount(opTotal))}</td></tr>
        </tbody>
      </table>}
      <div className="rep-foot">
        <div className="rep-pager"><button type="button" aria-label="Halaman sebelumnya" disabled={page <= 1} onClick={() => setPage(page - 1)}><Icon name="chevron-left" size={16} /></button><span>{page}</span><button type="button" aria-label="Halaman berikutnya" disabled={page >= lastPage} onClick={() => setPage(page + 1)}><Icon name="chevron-right" size={16} /></button></div>
        <span>{rows.length} dari {data.allocations.length} operator</span>
      </div>
    </div>
    {!final && <div className="rep-actions">
      <span className={allocated > 100.0001 ? 'rep-red' : 'rep-green'}>Total alokasi: {pct(allocated)} dari 100%{allocated > 100.0001 ? ' — melebihi batas' : ''}</span>
      <div>{error && <span className="rep-error" role="alert">{error}</span>}{notice && <span className="rep-ok" role="status">{notice}</span>}
        <Button variant={ended ? 'outlined' : 'filled'} disabled={busy || !valid} onClick={() => void save()}>Simpan Draft</Button>
        {ended && <Button disabled={busy || editing} onClick={() => setConfirming(true)}>Finalisasi Payroll</Button>}</div>
    </div>}
    {confirming && <div className="rep-overlay" role="presentation" onClick={() => setConfirming(false)}><div className="rep-modal" role="alertdialog" aria-modal="true" aria-label="Finalisasi payroll" onClick={(e) => e.stopPropagation()}>
      <h2>Finalisasi Payroll?</h2>
      <p>Alokasi yang tersimpan akan dikunci dan nominal dihitung dari laba bersih bulan ini. Setelah final, pengeluaran di periode ini juga tidak bisa ditambah, diedit, atau dihapus. Tindakan ini tidak bisa dibatalkan.</p>
      <p className="rep-muted">Pastikan perubahan alokasi terakhir sudah disimpan dengan “Simpan Draft”.</p>
      <div className="rep-modal__foot"><Button variant="text" onClick={() => setConfirming(false)}>Batal</Button><Button disabled={busy} onClick={() => void finalize()}>{busy ? 'Memproses…' : 'Finalisasi'}</Button></div>
    </div></div>}
  </>
}
