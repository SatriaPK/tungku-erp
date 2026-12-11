import { useEffect, useState, type FormEvent } from 'react'
import { Button, Icon } from '../../../components/ui'
import { managerRequest, money, type Collection } from '../workspace/manager-api'
import { fetchAllCategories, type Category } from './expense-api'
import './ManagerExpensesPage.css'

type Summary = { status: 'draft' | 'finalized'; total: number; previous_total: number; change_percent: number | null; by_category: { id: number; name: string; total: number }[] }
type Expense = { id: number; expense_category_id: number; category?: Category; recorder?: { name: string }; description: string; amount: number; spent_on: string }
type Dialog = { kind: 'form'; item: Expense | null } | { kind: 'view'; item: Expense } | { kind: 'delete'; item: Expense } | null

const BAR_TONES = ['red', 'dark', 'gold', 'green'] as const
const monthFmt = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' })
const dayFmt = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })
const today = new Date()
const currentMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
const todayIso = `${currentMonth}-${String(today.getDate()).padStart(2, '0')}`

function monthBounds(month: string) {
  const [year, m] = month.split('-').map(Number)
  const last = new Date(year, m, 0).getDate()
  return { year, month: m, from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}`, label: monthFmt.format(new Date(year, m - 1, 1)), previous: monthFmt.format(new Date(year, m - 2, 1)) }
}
const shortDay = (value: string) => { const d = new Date(`${value.slice(0, 10)}T00:00:00`); return Number.isNaN(d.getTime()) ? value : new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(d) }
const formatDay = (value: string) => { const d = new Date(`${value.slice(0, 10)}T00:00:00`); return Number.isNaN(d.getTime()) ? value : dayFmt.format(d) }

export default function ManagerExpensesPage() {
  const [month, setMonth] = useState(currentMonth)
  const [categoryId, setCategoryId] = useState('')
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [categories, setCategories] = useState<Category[]>([])
  const [summary, setSummary] = useState<Summary | null>(null)
  const [list, setList] = useState<{ key: string; rows: Expense[]; meta?: Collection['meta']; error: string }>({ key: '', rows: [], error: '' })
  const [dialog, setDialog] = useState<Dialog>(null)
  const bounds = monthBounds(month)
  const locked = summary?.status === 'finalized'

  useEffect(() => { void fetchAllCategories().then(setCategories).catch(() => undefined) }, [version])
  const listKey = `${month}|${categoryId}|${page}|${version}`
  const loading = list.key !== listKey
  useEffect(() => {
    let active = true
    const params = new URLSearchParams({ date_from: bounds.from, date_to: bounds.to, page: String(page) })
    if (categoryId) params.set('expense_category_id', categoryId)
    Promise.all([
      managerRequest<{ data: Summary }>(`expenses/summary?year=${bounds.year}&month=${bounds.month}`),
      managerRequest<Collection>(`expenses?${params}`),
    ]).then(([s, l]) => { if (active) { setSummary(s.data); setList({ key: listKey, rows: l.data as unknown as Expense[], meta: l.meta, error: '' }) } })
      .catch((failure: unknown) => { if (active) setList({ key: listKey, rows: [], error: failure instanceof Error ? failure.message : 'Gagal memuat pengeluaran.' }) })
    return () => { active = false }
  }, [bounds.from, bounds.to, bounds.year, bounds.month, categoryId, page, listKey])

  const reload = () => { setDialog(null); setVersion((v) => v + 1) }
  const maxCategory = Math.max(1, ...(summary?.by_category.map((c) => c.total) ?? [1]))
  const change = summary?.change_percent

  return <section className="exp-page">
    <div className="exp-card">
      <header className="exp-head">
        <div className="exp-head__title"><h2>{bounds.label}</h2><span className={`exp-period exp-period--${locked ? 'final' : 'draft'}`}><Icon name={locked ? 'lock' : 'file'} size={14} aria-hidden="true" />{locked ? 'Final' : 'Draft'}</span></div>
        <div className="exp-head__tools">
          <label className="exp-field"><Icon name="calendar" size={18} aria-hidden="true" /><input type="month" aria-label="Periode" value={month} onChange={(e) => { if (e.target.value) { setMonth(e.target.value); setPage(1) } }} /></label>
          <select className="exp-select" aria-label="Kategori" value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1) }}>
            <option value="">Semua Kategori</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.is_active ? '' : ' (nonaktif)'}</option>)}
          </select>
          <Button leadingIcon="plus" disabled={locked} onClick={() => setDialog({ kind: 'form', item: null })}>Tambah Pengeluaran</Button>
        </div>
      </header>

      <div className="exp-overview">
        <div className="exp-total"><span>Total pengeluaran</span><strong>{money(summary?.total ?? 0)}</strong>
          <small className={!change ? 'is-flat' : change > 0 ? 'is-up' : 'is-down'}>{change ? <Icon name={change > 0 ? 'trending-up' : 'trending-down'} size={14} aria-hidden="true" /> : <Icon name="minus" size={14} aria-hidden="true" />}<b>{Math.abs(change ?? 0)}%</b> dari bulan {bounds.previous}</small>
        </div>
        <div className="exp-breakdown"><h3>Rincian per kategori</h3>
          {(() => { const rows = summary && summary.by_category.length > 0 ? summary.by_category : categories.filter((c) => c.is_active).slice(0, 8).map((c) => ({ id: c.id, name: c.name, total: 0 }))
            return rows.length > 0 ? <ul>{rows.map((c, i) => <li key={c.id}><span title={c.name}>{c.name}</span><div className="exp-bar"><i className={`exp-bar--${BAR_TONES[i % BAR_TONES.length]}`} style={{ width: `${(c.total / maxCategory) * 100}%` }} /></div><b>{money(c.total)}</b></li>)}</ul> : <p className="exp-muted">Belum ada kategori pengeluaran.</p> })()}
        </div>
      </div>

      {loading ? <p className="exp-state" role="status">Memuat pengeluaran…</p>
        : list.error ? <div className="exp-state"><p role="alert">{list.error}</p><Button variant="text" onClick={() => setVersion((v) => v + 1)}>Coba lagi</Button></div>
          : <div className="exp-table-wrap"><table className="exp-table">
            <thead><tr><th>Tanggal Pengeluaran</th><th>Kategori</th><th>Deskripsi</th><th>Jumlah (Rupiah)</th><th>Dicatat oleh</th><th>Aksi</th></tr></thead>
            <tbody>{list.rows.length === 0 ? <tr><td colSpan={6} className="exp-empty"><h3>Belum ada pengeluaran</h3><p>{locked ? 'Tidak ada transaksi pada periode ini.' : 'Tambahkan transaksi untuk periode ini.'}</p>{!locked && <Button variant="outlined" leadingIcon="plus" onClick={() => setDialog({ kind: 'form', item: null })}>Tambah Pengeluaran</Button>}</td></tr> : list.rows.map((row) => <tr key={row.id}>
              <td>{formatDay(row.spent_on)}</td><td>{row.category?.name ?? '—'}</td><td>{row.description}</td><td>{money(row.amount)}</td><td>{row.recorder?.name ?? '—'}</td>
              <td className="exp-actions"><button type="button" onClick={() => setDialog({ kind: 'view', item: row })}>Lihat</button>
                {!locked && <><button type="button" onClick={() => setDialog({ kind: 'form', item: row })}>Edit</button><button type="button" onClick={() => setDialog({ kind: 'delete', item: row })}>Hapus</button></>}</td>
            </tr>)}</tbody>
          </table></div>}

      <footer className="exp-foot">
        <div className="exp-pager"><button type="button" aria-label="Halaman sebelumnya" disabled={page <= 1} onClick={() => setPage(page - 1)}><Icon name="chevron-left" size={16} aria-hidden="true" /></button><span>{page}</span><button type="button" aria-label="Halaman berikutnya" disabled={page >= (list.meta?.last_page ?? 1)} onClick={() => setPage(page + 1)}><Icon name="chevron-right" size={16} aria-hidden="true" /></button></div>
        <span>{list.rows.length} dari {list.meta?.total ?? list.rows.length} transaksi</span>
      </footer>
    </div>

    {locked && <p className="exp-locked"><Icon name="lock" size={16} aria-hidden="true" />Periode final. Transaksi tidak dapat ditambah, diedit, atau dihapus.</p>}

    {dialog?.kind === 'form' && <ExpenseForm item={dialog.item} month={month} categories={categories} close={() => setDialog(null)} saved={reload} />}
    {dialog?.kind === 'view' && <div className="exp-overlay" role="presentation" onClick={() => setDialog(null)}><div className="exp-modal" role="dialog" aria-modal="true" aria-label="Detail pengeluaran" onClick={(e) => e.stopPropagation()}>
      <div className="exp-modal__head"><h2>Detail Pengeluaran</h2><button type="button" aria-label="Tutup" onClick={() => setDialog(null)}><Icon name="close" size={22} /></button></div>
      <span className="exp-chip">{bounds.label}</span>
      <dl className="exp-detail"><div><dt>Tanggal Pengeluaran</dt><dd>{formatDay(dialog.item.spent_on)}</dd></div><div><dt>Kategori</dt><dd>{dialog.item.category?.name ?? '—'}</dd></div><div><dt>Deskripsi</dt><dd>{dialog.item.description}</dd></div><div><dt>Jumlah (Rupiah)</dt><dd className="exp-detail__amount">{money(dialog.item.amount).replace('Rp ', 'Rp')}</dd></div><div><dt>Dicatat oleh</dt><dd>{dialog.item.recorder?.name ?? '—'}</dd></div></dl>
      {locked && <p className="exp-note"><Icon name="lock" size={18} aria-hidden="true" />Periode final. Transaksi tidak dapat diubah.</p>}
      <div className="exp-modal__foot"><Button variant="outlined" onClick={() => setDialog(null)}>Tutup</Button></div>
    </div></div>}
    {dialog?.kind === 'delete' && <DeleteExpense item={dialog.item} close={() => setDialog(null)} deleted={reload} />}
  </section>
}

function ExpenseForm({ item, month, categories, close, saved }: { item: Expense | null; month: string; categories: Category[]; close: () => void; saved: () => void }) {
  const options = categories.filter((c) => c.is_active || c.id === item?.expense_category_id)
  const [categoryId, setCategoryId] = useState(item ? String(item.expense_category_id) : '')
  const [description, setDescription] = useState(item?.description ?? '')
  const [amount, setAmount] = useState(item ? String(item.amount) : '')
  const [date, setDate] = useState(item?.spent_on.slice(0, 10) ?? (month === currentMonth ? todayIso : `${month}-01`))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      await managerRequest(item ? `expenses/${item.id}` : 'expenses', item ? 'PUT' : 'POST', { expense_category_id: Number(categoryId), description: description.trim(), amount: Number(amount), spent_on: date })
      saved()
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Gagal menyimpan pengeluaran.') } finally { setBusy(false) }
  }

  return <div className="exp-overlay" role="presentation" onClick={close}><form className="exp-modal" role="dialog" aria-modal="true" aria-label={item ? 'Edit pengeluaran' : 'Tambah pengeluaran'} onClick={(e) => e.stopPropagation()} onSubmit={(e) => void submit(e)}>
    <div className="exp-modal__head"><h2>{item ? 'Edit Pengeluaran' : 'Tambah Pengeluaran'}</h2><button type="button" aria-label="Tutup" onClick={close}><Icon name="close" size={22} /></button></div>
    <label className="exp-label">Tanggal Pengeluaran<span className="exp-input-icon"><Icon name="calendar" size={20} aria-hidden="true" /><input required type="date" value={date} onChange={(e) => setDate(e.target.value)} /></span></label>
    <label className="exp-label">Kategori<select required value={categoryId} onChange={(e) => setCategoryId(e.target.value)}><option value="" disabled>{options.length === 0 ? 'Belum ada kategori aktif' : 'Pilih kategori'}</option>{options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label className="exp-label">Deskripsi<textarea required maxLength={255} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Tulis deskripsi" /></label>
    <label className="exp-label">Jumlah (Rupiah)<span className="exp-input-icon exp-input-icon--rp"><em>Rp</em><input required inputMode="numeric" value={amount ? new Intl.NumberFormat('id-ID').format(Number(amount)) : ''} placeholder="0" onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 12))} /></span></label>
    {error && <p className="exp-error" role="alert">{error}</p>}
    <div className="exp-modal__foot"><Button type="button" variant="outlined" onClick={close}>Batal</Button><Button type="submit" disabled={busy || !categoryId || !Number(amount)}>{busy ? 'Menyimpan…' : item ? 'Simpan Perubahan' : 'Tambah Pengeluaran'}</Button></div>
  </form></div>
}

function DeleteExpense({ item, close, deleted }: { item: Expense; close: () => void; deleted: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function remove() {
    setBusy(true); setError('')
    try { await managerRequest(`expenses/${item.id}`, 'DELETE'); deleted() } catch (failure) { setError(failure instanceof Error ? failure.message : 'Gagal menghapus.') } finally { setBusy(false) }
  }
  return <div className="exp-overlay" role="presentation" onClick={close}><div className="exp-modal" role="alertdialog" aria-modal="true" aria-label="Hapus pengeluaran" onClick={(e) => e.stopPropagation()}>
    <div className="exp-modal__head"><h2>Hapus Pengeluaran?</h2><button type="button" aria-label="Tutup" onClick={close}><Icon name="close" size={22} /></button></div>
    <p className="exp-muted">Transaksi yang dihapus tidak dapat dipulihkan.</p>
    <div className="exp-delete-card"><strong>{item.description}</strong><small>{shortDay(item.spent_on)} · {item.category?.name ?? '—'}</small><b>{money(item.amount).replace('Rp ', 'Rp')}</b></div>
    {error && <p className="exp-error" role="alert">{error}</p>}
    <div className="exp-modal__foot"><Button variant="outlined" onClick={close}>Batal</Button><button type="button" className="exp-danger" disabled={busy} onClick={() => void remove()}>{busy ? 'Menghapus…' : 'Hapus Pengeluaran'}</button></div>
  </div></div>
}

