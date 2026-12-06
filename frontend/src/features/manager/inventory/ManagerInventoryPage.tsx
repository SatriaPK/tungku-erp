import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Badge, Button, Icon, type BadgeTone, type IconName } from '../../../components/ui'
import { managerRequest, type Collection } from '../workspace/manager-api'
import './ManagerInventoryPage.css'

type Status = 'active' | 'in_repair' | 'sold' | 'disposed'
const STATUS: Record<Status, { label: string; tone: BadgeTone }> = {
  active: { label: 'Aktif', tone: 'success' },
  in_repair: { label: 'Dalam Perbaikan', tone: 'orange' },
  sold: { label: 'Terjual', tone: 'warning' },
  disposed: { label: 'Dibuang', tone: 'neutral' },
}
type Asset = {
  id: number; code: string; name: string; inventory_category_id: number; category?: { id: number; name: string }
  brand?: string | null; model?: string | null; serial_number?: string | null; purchase_date: string; purchase_price: number
  residual_value: number; useful_life_months: number; monthly_depreciation: number; book_value: number; status: Status
  room_id?: number | null; room?: { id: number; name: string } | null; expense_id?: number | null
  expense?: { id: number; description: string } | null; notes?: string | null; deleted_at?: string | null
}
type Option = { id: number; name: string }
type Summary = { total: number; in_repair: number; book_value_total: number; monthly_depreciation_total: number }

const rupiah = (value: number | null | undefined) => `Rp${new Intl.NumberFormat('id-ID').format(Math.round(Number(value ?? 0)))}`
const dateFmt = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
const formatDate = (value?: string | null) => { if (!value) return '—'; const d = new Date(value); return Number.isNaN(d.getTime()) ? value : dateFmt.format(d) }
const today = () => new Date().toISOString().slice(0, 10)
const errorText = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback

export default function ManagerInventoryPage() {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<Status | ''>('')
  const [category, setCategory] = useState('')
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [categories, setCategories] = useState<Option[]>([])
  const [summary, setSummary] = useState<Summary | null>(null)
  const [list, setList] = useState<{ key: string; rows: Asset[]; total: number; lastPage: number; error: string }>({ key: '', rows: [], total: 0, lastPage: 1, error: '' })
  const [menu, setMenu] = useState<{ asset: Asset; top: number; left: number } | null>(null)
  const [dialog, setDialog] = useState<{ kind: 'detail' | 'form' | 'sell' | 'dispose' | 'history'; asset?: Asset } | null>(null)

  useEffect(() => { const t = window.setTimeout(() => { setQuery(search.trim()); setPage(1) }, 300); return () => window.clearTimeout(t) }, [search])
  useEffect(() => {
    void managerRequest<Collection>('inventory-categories?per_page=100').then((r) => setCategories((r.data ?? []) as unknown as Option[])).catch(() => undefined)
  }, [])
  useEffect(() => {
    let active = true
    void managerRequest<{ data: Summary }>('inventories/summary').then((r) => { if (active) setSummary(r.data) }).catch(() => undefined)
    return () => { active = false }
  }, [version])

  const params = new URLSearchParams({ page: String(page) })
  if (query) params.set('search', query)
  if (status) params.set('status', status)
  if (category) params.set('inventory_category_id', category)
  const key = `${params.toString()}#${version}`
  useEffect(() => {
    let active = true
    void managerRequest<Collection>(`inventories?${params.toString()}`).then((r) => {
      if (active) setList({ key, rows: (r.data ?? []) as unknown as Asset[], total: r.meta?.total ?? 0, lastPage: r.meta?.last_page ?? 1, error: '' })
    }).catch((cause: unknown) => { if (active) setList({ key, rows: [], total: 0, lastPage: 1, error: errorText(cause, 'Aset tidak dapat dimuat.') }) })
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    window.addEventListener('click', close)
    window.addEventListener('scroll', close, true)
    return () => { window.removeEventListener('click', close); window.removeEventListener('scroll', close, true) }
  }, [menu])

  const refresh = () => { setDialog(null); setVersion((v) => v + 1) }
  const loading = list.key !== key
  const stats: { label: string; value: string; icon: IconName; tone: string }[] = [
    { label: 'Jumlah aset', value: String(summary?.total ?? '—'), icon: 'inventory', tone: 'neutral' },
    { label: 'Aset dalam perbaikan', value: String(summary?.in_repair ?? '—'), icon: 'settings', tone: 'orange' },
    { label: 'Nilai buku total', value: summary ? rupiah(summary.book_value_total) : '—', icon: 'credit-card', tone: 'green' },
    { label: 'Total penyusutan bulanan', value: summary ? rupiah(summary.monthly_depreciation_total) : '—', icon: 'trending-down', tone: 'yellow' },
  ]

  return (
    <div className="ast-page">
      <section className="ast-stats">
        {stats.map((stat) => (
          <article key={stat.label} className="ast-card ast-stat">
            <div><span>{stat.label}</span><strong>{stat.value}</strong></div>
            <span className={`ast-stat__icon ast-stat__icon--${stat.tone}`}><Icon name={stat.icon} size={24} aria-hidden="true" /></span>
          </article>
        ))}
      </section>

      <section className="ast-card ast-toolbar">
        <div className="ast-toolbar__row">
          <label className="ast-search"><Icon name="search" size={20} aria-hidden="true" /><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama atau kode aset..." aria-label="Cari nama atau kode aset" /></label>
          <select className="ast-select" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1) }} aria-label="Kategori">
            <option value="">Semua kategori</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button type="button" className="ast-outline-btn" onClick={() => setDialog({ kind: 'history' })}><Icon name="history" size={18} aria-hidden="true" /> Histori Aset</button>
          <Button className="ast-add" leadingIcon="plus" onClick={() => setDialog({ kind: 'form' })}>Tambah Aset</Button>
        </div>
        <div className="ast-chips" role="group" aria-label="Status">
          <span>Status</span>
          {([['', 'Semua'], ['active', 'Aktif'], ['in_repair', 'Dalam Perbaikan'], ['sold', 'Terjual'], ['disposed', 'Dibuang']] as const).map(([value, label]) => (
            <button key={value} type="button" className={status === value ? 'is-active' : ''} aria-pressed={status === value} onClick={() => { setStatus(value); setPage(1) }}>{label}</button>
          ))}
        </div>
      </section>

      <section className="ast-card ast-table-card">
        <div className="ast-table-scroll">
          <table className="ast-table">
            <thead><tr><th>Nama aset</th><th>Kategori</th><th>Lokasi</th><th>Status</th><th>Tanggal pembelian</th><th className="is-num">Nilai buku</th><th>Aksi</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={7} className="ast-state">Memuat aset...</td></tr>
                : list.error ? <tr><td colSpan={7} className="ast-state" role="alert">{list.error}</td></tr>
                  : list.rows.length === 0 ? <tr><td colSpan={7} className="ast-state">Belum ada aset yang cocok.</td></tr>
                    : list.rows.map((asset) => (
                      <tr key={asset.id}>
                        <td><button type="button" className="ast-name" onClick={() => setDialog({ kind: 'detail', asset })}><strong>{asset.name}</strong><small>{asset.code}</small></button></td>
                        <td>{asset.category?.name ?? '—'}</td>
                        <td>{asset.room?.name ?? '—'}</td>
                        <td><Badge tone={STATUS[asset.status].tone} className="ast-badge">{STATUS[asset.status].label}</Badge></td>
                        <td>{formatDate(asset.purchase_date)}</td>
                        <td className="is-num">{rupiah(asset.status === 'sold' || asset.status === 'disposed' ? 0 : asset.book_value)}</td>
                        <td>
                          <button type="button" className="ast-kebab" aria-label={`Aksi untuk ${asset.name}`} aria-haspopup="menu" onClick={(e) => {
                            e.stopPropagation()
                            const r = e.currentTarget.getBoundingClientRect()
                            setMenu(menu?.asset.id === asset.id ? null : { asset, top: r.bottom + 4, left: Math.max(8, r.right - 188) })
                          }}><Icon name="ellipsis-vertical" size={20} aria-hidden="true" /></button>
                        </td>
                      </tr>
                    ))}
            </tbody>
          </table>
        </div>
        <footer className="ast-foot">
          <nav className="ast-pages" aria-label="Halaman aset">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Halaman sebelumnya"><Icon name="chevron-left" size={16} aria-hidden="true" /></button>
            <span aria-current="page">{page}</span>
            <button type="button" disabled={page >= list.lastPage} onClick={() => setPage(page + 1)} aria-label="Halaman berikutnya"><Icon name="chevron-right" size={16} aria-hidden="true" /></button>
          </nav>
          <span>{list.rows.length} dari {list.total} aset</span>
        </footer>
      </section>

      {menu && (
        <div className="ast-menu" role="menu" style={{ top: menu.top, left: menu.left }} onClick={(e) => e.stopPropagation()}>
          <button role="menuitem" type="button" onClick={() => { setDialog({ kind: 'detail', asset: menu.asset }); setMenu(null) }}><Icon name="eye" size={18} aria-hidden="true" /> Lihat Detail</button>
          {!['sold', 'disposed'].includes(menu.asset.status) && <>
            <button role="menuitem" type="button" onClick={() => { setDialog({ kind: 'form', asset: menu.asset }); setMenu(null) }}><Icon name="edit" size={18} aria-hidden="true" /> Edit Aset</button>
            <hr />
            <button role="menuitem" type="button" onClick={() => { setDialog({ kind: 'sell', asset: menu.asset }); setMenu(null) }}><Icon name="sell" size={18} aria-hidden="true" /> Jual Aset</button>
            <button role="menuitem" type="button" className="is-danger" onClick={() => { setDialog({ kind: 'dispose', asset: menu.asset }); setMenu(null) }}><Icon name="delete" size={18} aria-hidden="true" /> Buang Aset</button>
          </>}
        </div>
      )}

      {dialog?.kind === 'detail' && dialog.asset && <DetailDialog asset={dialog.asset} close={() => setDialog(null)} edit={() => setDialog({ kind: 'form', asset: dialog.asset })} />}
      {dialog?.kind === 'form' && <AssetForm asset={dialog.asset} categories={categories} close={() => setDialog(null)} saved={refresh} />}
      {(dialog?.kind === 'sell' || dialog?.kind === 'dispose') && dialog.asset && <DisposeDialog asset={dialog.asset} type={dialog.kind === 'sell' ? 'sold' : 'disposed'} close={() => setDialog(null)} saved={refresh} />}
      {dialog?.kind === 'history' && <HistoryDialog close={() => setDialog(null)} />}
    </div>
  )
}

function Modal({ title, icon, iconTone, wide, close, children }: { title: string; icon?: IconName; iconTone?: string; wide?: boolean; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])
  return (
    <div className="ast-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <div ref={ref} tabIndex={-1} className={`ast-modal${wide ? ' ast-modal--wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="ast-modal__head">
          {icon && <span className={`ast-modal__icon ast-modal__icon--${iconTone ?? 'neutral'}`}><Icon name={icon} size={20} aria-hidden="true" /></span>}
          <h2>{title}</h2>
          <button type="button" className="ast-modal__close" onClick={close} aria-label="Tutup"><Icon name="close" size={20} aria-hidden="true" /></button>
        </header>
        {children}
      </div>
    </div>
  )
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return <div className="ast-kv"><span>{label}</span><strong>{value || '—'}</strong></div>
}

function DetailDialog({ asset, close, edit }: { asset: Asset; close: () => void; edit: () => void }) {
  const gone = asset.status === 'sold' || asset.status === 'disposed'
  return (
    <Modal title="Detail Aset" wide close={close}>
      <div className="ast-detail__hero"><div><strong>{asset.name}</strong><small>{asset.code}</small></div><Badge tone={STATUS[asset.status].tone} className="ast-badge">{STATUS[asset.status].label}</Badge></div>
      <div className="ast-detail__grid">
        <section><h3>Identitas aset</h3><Field label="Kode" value={asset.code} /><Field label="Nama" value={asset.name} /><Field label="Merk" value={asset.brand} /><Field label="Model" value={asset.model} /><Field label="Nomor Seri" value={asset.serial_number} /></section>
        <section><h3>Penempatan</h3><Field label="Kategori" value={asset.category?.name} /><Field label="Ruangan" value={asset.room?.name} /></section>
      </div>
      <div className="ast-detail__grid">
        <section><h3>Pembelian</h3><Field label="Tanggal" value={formatDate(asset.purchase_date)} /><Field label="Harga Beli" value={rupiah(asset.purchase_price)} /><Field label="Umur manfaat" value={`${asset.useful_life_months} bulan`} /><Field label="Nilai sisa" value={rupiah(asset.residual_value)} /></section>
        <section><h3>Penyusutan</h3><Field label="Penyusutan per bulan" value={rupiah(asset.monthly_depreciation)} /><Field label="Nilai buku terkini" value={rupiah(gone ? 0 : asset.book_value)} /></section>
      </div>
      <div className="ast-detail__grid ast-detail__grid--last">
        <section><h3>Referensi pengeluaran</h3><p className="ast-ref">{asset.expense ? <><Icon name="receipt" size={16} aria-hidden="true" /> {asset.expense.description}</> : '—'}</p></section>
        <section><h3>Catatan</h3><p>{asset.notes || '—'}</p></section>
      </div>
      <footer className="ast-modal__foot"><Button variant="outlined" onClick={close}>Tutup</Button>{!gone && <Button onClick={edit}>Edit Aset</Button>}</footer>
    </Modal>
  )
}

function AssetForm({ asset, categories, close, saved }: { asset?: Asset; categories: Option[]; close: () => void; saved: () => void }) {
  const [form, setForm] = useState({
    code: asset?.code ?? '', name: asset?.name ?? '', brand: asset?.brand ?? '', model: asset?.model ?? '', serial_number: asset?.serial_number ?? '',
    inventory_category_id: asset ? String(asset.inventory_category_id) : '', room_id: asset?.room_id ? String(asset.room_id) : '',
    purchase_date: asset?.purchase_date ?? '', purchase_price: asset ? String(asset.purchase_price) : '', useful_life_months: asset ? String(asset.useful_life_months) : '',
    residual_value: asset ? String(asset.residual_value) : '', expense_id: asset?.expense_id ? String(asset.expense_id) : '', notes: asset?.notes ?? '',
  })
  const [rooms, setRooms] = useState<Option[]>([])
  const [expenses, setExpenses] = useState<{ id: number; description: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    void managerRequest<{ data: Option[] }>('rooms').then((r) => setRooms(r.data ?? [])).catch(() => undefined)
    void managerRequest<Collection>('expenses?per_page=100').then((r) => setExpenses((r.data ?? []) as unknown as { id: number; description: string }[])).catch(() => undefined)
  }, [])
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const digits = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value.replace(/\D/g, '') }))

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError('')
    const body = {
      code: form.code.trim(), name: form.name.trim(), brand: form.brand.trim() || null, model: form.model.trim() || null, serial_number: form.serial_number.trim() || null,
      inventory_category_id: Number(form.inventory_category_id), room_id: form.room_id ? Number(form.room_id) : null,
      purchase_date: form.purchase_date, purchase_price: Number(form.purchase_price || 0), useful_life_months: Number(form.useful_life_months || 0),
      residual_value: Number(form.residual_value || 0), expense_id: form.expense_id ? Number(form.expense_id) : null, notes: form.notes.trim() || null,
    }
    try {
      await managerRequest(asset ? `inventories/${asset.id}` : 'inventories', asset ? 'PUT' : 'POST', body)
      saved()
    } catch (cause) { setError(errorText(cause, 'Aset tidak dapat disimpan.')); setBusy(false) }
  }

  return (
    <Modal title={asset ? 'Edit Aset' : 'Tambah Aset'} wide close={close}>
      <form className="ast-form" onSubmit={(e) => void submit(e)}>
        <div className="ast-form__cols">
          <div>
            <h3>Identitas aset</h3>
            <div className="ast-form__row"><label>Kode<input required maxLength={30} value={form.code} onChange={set('code')} placeholder="Contoh: AST-007" /></label><label>Nama<input required maxLength={100} value={form.name} onChange={set('name')} placeholder="Nama aset" /></label></div>
            <div className="ast-form__row"><label>Merk<input maxLength={50} value={form.brand} onChange={set('brand')} placeholder="Merk aset" /></label><label>Model<input maxLength={50} value={form.model} onChange={set('model')} placeholder="Model aset" /></label></div>
            <label>Nomor Seri<input maxLength={100} value={form.serial_number} onChange={set('serial_number')} placeholder="Nomor seri aset" /></label>
            <h3>Penempatan</h3>
            <div className="ast-form__row">
              <label>Kategori<select required value={form.inventory_category_id} onChange={set('inventory_category_id')}><option value="">Pilih kategori</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              <label>Ruangan<select value={form.room_id} onChange={set('room_id')}><option value="">Pilih ruangan</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
            </div>
          </div>
          <div>
            <h3>Pembelian</h3>
            <div className="ast-form__row"><label>Tanggal<input required type="date" max={today()} value={form.purchase_date} onChange={set('purchase_date')} /></label><label>Harga Beli<input required inputMode="numeric" value={form.purchase_price} onChange={digits('purchase_price')} placeholder="Rp0" /></label></div>
            <div className="ast-form__row"><label>Umur manfaat<input required inputMode="numeric" value={form.useful_life_months} onChange={digits('useful_life_months')} placeholder="Dalam bulan" /></label><label>Nilai sisa<input inputMode="numeric" value={form.residual_value} onChange={digits('residual_value')} placeholder="Rp0" /></label></div>
            <h3>Dokumentasi</h3>
            <label>Referensi pengeluaran<select value={form.expense_id} onChange={set('expense_id')}><option value="">Pilih referensi</option>{expenses.map((x) => <option key={x.id} value={x.id}>{x.description}</option>)}</select></label>
            <label>Catatan<textarea rows={3} value={form.notes} onChange={set('notes')} placeholder="Tulis catatan" /></label>
          </div>
        </div>
        {error && <p className="ast-error" role="alert">{error}</p>}
        <footer className="ast-modal__foot ast-modal__foot--line"><Button type="button" variant="outlined" onClick={close}>Batal</Button><Button type="submit" disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan Aset'}</Button></footer>
      </form>
    </Modal>
  )
}

function DisposeDialog({ asset, type, close, saved }: { asset: Asset; type: 'sold' | 'disposed'; close: () => void; saved: () => void }) {
  const [value, setValue] = useState(type === 'sold' ? String(asset.book_value) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sell = type === 'sold'
  async function confirm() {
    setBusy(true); setError('')
    try {
      await managerRequest(`inventories/${asset.id}/dispose`, 'POST', { type, disposed_on: today(), ...(sell ? { disposal_value: Number(value || 0) } : {}) })
      saved()
    } catch (cause) { setError(errorText(cause, 'Status aset tidak dapat diubah.')); setBusy(false) }
  }
  return (
    <Modal title={sell ? 'Jual aset?' : 'Buang aset?'} icon={sell ? 'sell' : 'delete'} iconTone={sell ? 'yellow' : 'red'} close={close}>
      <p className="ast-confirm">{asset.name} ({asset.code}) akan berstatus {sell ? 'Terjual' : 'Dibuang'}.</p>
      {sell && <label className="ast-form ast-confirm__field">Nilai jual<input inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))} placeholder="Rp0" /></label>}
      {error && <p className="ast-error" role="alert">{error}</p>}
      <footer className="ast-modal__foot"><Button variant="outlined" onClick={close}>Batal</Button><Button disabled={busy} onClick={() => void confirm()}>{sell ? 'Jual Aset' : 'Buang Aset'}</Button></footer>
    </Modal>
  )
}

function HistoryDialog({ close }: { close: () => void }) {
  const [rows, setRows] = useState<Asset[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    void managerRequest<Collection>('inventories?only_deleted=1&per_page=100').then((r) => setRows((r.data ?? []) as unknown as Asset[])).catch((cause: unknown) => setError(errorText(cause, 'Histori tidak dapat dimuat.')))
  }, [])
  return (
    <Modal title="Histori Aset" icon="history" close={close}>
      <p className="ast-sub">Aset yang dihapus</p>
      <div className="ast-history">
        <table>
          <thead><tr><th>Nama aset</th><th>Kode</th><th>Tanggal dihapus</th></tr></thead>
          <tbody>
            {error ? <tr><td colSpan={3} role="alert">{error}</td></tr>
              : rows === null ? <tr><td colSpan={3}>Memuat histori...</td></tr>
                : rows.length === 0 ? <tr><td colSpan={3}>Belum ada aset yang dihapus.</td></tr>
                  : rows.map((r) => <tr key={r.id}><td>{r.name}</td><td>{r.code}</td><td>{formatDate(r.deleted_at)}</td></tr>)}
          </tbody>
        </table>
      </div>
      <footer className="ast-modal__foot"><Button variant="outlined" onClick={close}>Tutup</Button></footer>
    </Modal>
  )
}
