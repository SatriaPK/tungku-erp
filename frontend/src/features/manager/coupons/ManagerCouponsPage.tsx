import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Badge, Button, Icon, Input, ManagerPackageStatCard } from '../../../components/ui'
import './ManagerCouponsPage.css'

type Coupon = { id: string; code: string; name: string; type: 'percent' | 'fixed'; value: number; minimum: number; maximum: number; start: string; end: string; limit: number; used?: number; enabled: boolean; kind?: 'general' | 'parent' | 'child' | 'legacy'; parent_id?: string; effective_enabled?: boolean; parent_name?: string; minimum_enabled?: boolean; maximum_enabled?: boolean; validity_enabled?: boolean; quota_enabled?: boolean; package_mode?: 'all' | 'whitelist' | 'blacklist'; package_ids?: number[]; created_at?: string }
type HistoryRow = { id: number; status: string; discount_amount: number; used_at: string | null; client_name: string | null; package_name: string | null; coupon?: { code: string }; rule_snapshot?: { code?: string } }
type HistoryPage = { data: HistoryRow[]; current_page: number; last_page: number; total: number }
type Kind = 'Semua' | 'Umum' | 'Khusus'

const apiOrigin = import.meta.env.VITE_API_ORIGIN ?? 'http://localhost:8000'
async function api<T>(path: string, method: 'GET' | 'POST' | 'PUT' = 'GET', body?: unknown): Promise<T> {
  if (method !== 'GET') {
    const session = await fetch(`${apiOrigin}/sanctum/csrf-cookie`, { credentials: 'include', headers: { Accept: 'application/json' } })
    if (!session.ok) throw new Error('Sesi tidak dapat diperbarui. Silakan masuk kembali.')
  }
  const token = document.cookie.split('; ').find(item => item.startsWith('XSRF-TOKEN='))?.slice(11)
  const response = await fetch(`${apiOrigin}/api/v1/manager/${path}`, { method, credentials: 'include', headers: { Accept: 'application/json', ...(method !== 'GET' ? { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token ? decodeURIComponent(token) : '' } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
  const result = await response.json().catch(() => null)
  if (!response.ok) throw new Error(result?.errors ? String(Object.values(result.errors).flat()[0]) : result?.message ?? 'Permintaan gagal. Coba lagi.')
  return result as T
}

const rupiah = (value: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value)
const longDate = (value?: string | null) => value ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date(value.length === 10 ? `${value}T00:00:00+07:00` : value)) : '-'
const shortDate = (value?: string | null) => value ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date(value)) : '-'
const today = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
const isKhusus = (coupon: Coupon) => coupon.kind === 'parent'
const kindLabel = (coupon: Coupon) => isKhusus(coupon) ? 'Khusus' : 'Umum'
const expired = (coupon: Coupon) => !!coupon.validity_enabled && coupon.end < today()
const status = (coupon: Coupon) => !(coupon.effective_enabled ?? coupon.enabled) ? 'Nonaktif' : expired(coupon) ? 'Kedaluwarsa' : coupon.validity_enabled && coupon.start > today() ? 'Terjadwal' : ((coupon.kind === 'child' || coupon.kind === 'legacy') && (coupon.used ?? 0) >= 1) || (coupon.kind === 'general' && coupon.quota_enabled && (coupon.used ?? 0) >= coupon.limit) ? 'Habis' : 'Aktif'
const statusTone = (value: string) => value === 'Aktif' ? 'success' : value === 'Terjadwal' ? 'warning' : value === 'Kedaluwarsa' ? 'error' : 'neutral'
const discountLabel = (coupon: Coupon) => coupon.type === 'percent' ? `${coupon.value}%${coupon.maximum_enabled && coupon.maximum > 0 ? `, Max ${rupiah(coupon.maximum)}` : ''}` : rupiah(coupon.value)
const emptyCoupon = (): Coupon => ({ id: crypto.randomUUID(), code: `TS-${crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`, name: '', kind: 'general', type: 'percent', value: 10, minimum: 0, maximum: 0, start: today(), end: '2099-12-31', limit: 1, enabled: true, minimum_enabled: false, maximum_enabled: false, validity_enabled: false, quota_enabled: false, package_mode: 'all', package_ids: [] })
const PAGE_SIZE = 8

function CopyButton({ value, label = 'Salin kode' }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  return <button type="button" className="coupon-copy" aria-label={`${label} ${value}`} title={copied ? 'Tersalin' : label} onClick={event => { event.stopPropagation(); void navigator.clipboard?.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1200) }) }}><Icon name={copied ? 'check' : 'file'} size={14} /></button>
}

function CodeChip({ code }: { code: string }) {
  return <span className="coupon-chip" title={code}><span>{code}</span><CopyButton value={code} /></span>
}

function Modal({ title, open, onClose, children, wide }: { title: string; open: boolean; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const node = ref.current; if (!node) return; if (open && !node.open) node.showModal(); if (!open && node.open) node.close() }, [open])
  return <dialog ref={ref} className={`coupon-modal${wide ? ' coupon-modal--wide' : ''}`} onCancel={event => { event.preventDefault(); onClose() }} onClick={event => { if (event.target === ref.current) onClose() }} aria-label={title}>
    {open && <div className="coupon-modal__body"><header><h2>{title}</h2><button type="button" className="coupon-icon-button" aria-label="Tutup" onClick={onClose}><Icon name="close" size={18} /></button></header>{children}</div>}
  </dialog>
}

function RowMenu({ items }: { items: { label: string; onSelect: () => void; disabled?: boolean }[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  return <div className="coupon-menu" ref={ref}>
    <button type="button" className="coupon-icon-button" aria-label="Aksi" aria-expanded={open} onClick={event => { event.stopPropagation(); setOpen(!open) }}><Icon name="ellipsis-vertical" size={18} /></button>
    {open && <ul role="menu">{items.map(item => <li key={item.label}><button type="button" role="menuitem" disabled={item.disabled} onClick={event => { event.stopPropagation(); setOpen(false); item.onSelect() }}>{item.label}</button></li>)}</ul>}
  </div>
}

function HistoryTable({ rows, empty }: { rows: HistoryRow[]; empty: string }) {
  if (!rows.length) return <p className="coupon-muted coupon-empty-small">{empty}</p>
  return <div className="coupon-table-wrap"><table className="coupon-table"><thead><tr><th>Klien</th><th>Paket</th><th>Kode</th><th>Tanggal</th><th>Potongan</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td>{row.client_name ?? '-'}</td><td className="coupon-ellipsis" title={row.package_name ?? ''}>{row.package_name ?? '-'}</td><td>{row.rule_snapshot?.code ?? row.coupon?.code ?? '-'}</td><td>{shortDate(row.used_at)}</td><td className="coupon-positive">{rupiah(row.discount_amount)}</td></tr>)}</tbody></table></div>
}

export default function ManagerCouponsPage() {
  const [coupons, setCoupons] = useState<Coupon[]>([])
  const [packages, setPackages] = useState<{ id: number; name: string }[]>([])
  const [fetching, setFetching] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<Kind>('Semua')
  const [sortAsc, setSortAsc] = useState(true)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [dateOpen, setDateOpen] = useState(false)
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [previewState, setPreview] = useState<{ query: string; rows: HistoryRow[] }>({ query: '', rows: [] })
  const [modal, setModal] = useState<null | 'packages' | 'history' | 'codes' | 'generate'>(null)
  const [historyPage, setHistoryPage] = useState<HistoryPage | null>(null)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [generateCount, setGenerateCount] = useState(5)
  const [draft, setDraft] = useState<Coupon | null>(null)
  const [formError, setFormError] = useState('')
  const formDialog = useRef<HTMLDialogElement>(null)

  const load = useCallback(async () => {
    setLoadError('')
    try { setCoupons((await api<{ data: Coupon[] }>('coupons')).data) }
    catch (failure) { setLoadError(failure instanceof Error ? failure.message : 'Kupon gagal dimuat.') }
    finally { setFetching(false) }
  }, [])
  useEffect(() => {
    let active = true
    void api<{ data: Coupon[] }>('coupons').then(result => { if (active) setCoupons(result.data) }).catch(failure => { if (active) setLoadError(failure instanceof Error ? failure.message : 'Kupon gagal dimuat.') }).finally(() => { if (active) setFetching(false) })
    return () => { active = false }
  }, [])
  useEffect(() => {
    let active = true
    void (async () => {
      const all: { id: number; name: string }[] = []; let current = 1; let last: number
      do { const result = await api<{ data: { id: number; name: string }[]; meta?: { last_page: number } }>(`packages?page=${current}`); all.push(...result.data); last = result.meta?.last_page ?? 1; current++ } while (current <= last)
      if (active) setPackages(all)
    })().catch(() => undefined)
    return () => { active = false }
  }, [])

  const mainCoupons = useMemo(() => coupons.filter(item => item.kind !== 'child'), [coupons])
  const childrenOf = useCallback((parentId: string) => coupons.filter(item => item.parent_id === parentId), [coupons])
  const visible = useMemo(() => mainCoupons
    .filter(item => `${item.code} ${item.name}`.toLowerCase().includes(query.toLowerCase().trim()))
    .filter(item => kind === 'Semua' || kindLabel(item) === kind)
    .filter(item => { const created = item.created_at?.slice(0, 10) ?? ''; return (!dateFrom || created >= dateFrom) && (!dateTo || created <= dateTo) })
    .sort((a, b) => sortAsc ? a.name.localeCompare(b.name, 'id') : b.name.localeCompare(a.name, 'id')), [mainCoupons, query, kind, dateFrom, dateTo, sortAsc])
  const lastPage = Math.max(1, Math.ceil(visible.length / PAGE_SIZE))
  const currentPage = Math.min(page, lastPage)
  const pageRows = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const selected = mainCoupons.find(item => item.id === selectedId) ?? visible[0] ?? null
  const historyQuery = selected ? `coupon_id=${selected.id}${isKhusus(selected) ? '&include_children=1' : ''}` : ''
  const preview = previewState.query === historyQuery ? previewState.rows : []

  useEffect(() => {
    if (!historyQuery) return
    let active = true
    void api<HistoryPage>(`coupon-history?${historyQuery}&per_page=3`).then(result => { if (active) setPreview({ query: historyQuery, rows: result.data }) }).catch(() => { if (active) setPreview({ query: historyQuery, rows: [] }) })
    return () => { active = false }
  }, [historyQuery, coupons])

  async function openHistory(target = 1) {
    if (!historyQuery) return
    setModal('history'); setHistoryLoading(true)
    try { setHistoryPage(await api<HistoryPage>(`coupon-history?${historyQuery}&per_page=10&page=${target}`)) }
    catch (failure) { setNotice(failure instanceof Error ? failure.message : 'Riwayat gagal dimuat.') }
    finally { setHistoryLoading(false) }
  }

  const stats = useMemo(() => ({
    all: mainCoupons.length,
    umum: mainCoupons.filter(item => !isKhusus(item)).length,
    khusus: mainCoupons.filter(isKhusus).length,
    used: coupons.reduce((sum, item) => sum + (item.kind === 'parent' ? 0 : item.used ?? 0), 0),
    expired: mainCoupons.filter(expired).length,
  }), [coupons, mainCoupons])

  async function persist(coupon: Coupon, exists: boolean) {
    setBusy(true)
    try { await api(exists ? `coupons/${coupon.id}` : 'coupons', exists ? 'PUT' : 'POST', coupon); await load(); return true }
    catch (failure) { const message = failure instanceof Error ? failure.message : 'Kupon gagal disimpan.'; setFormError(message); setNotice(message); return false }
    finally { setBusy(false) }
  }
  async function toggle(coupon: Coupon) {
    if (await persist({ ...coupon, enabled: !coupon.enabled }, true)) setNotice(`Kupon ${coupon.code} ${coupon.enabled ? 'dinonaktifkan' : 'diaktifkan'}.`)
  }
  async function generate(event: FormEvent) {
    event.preventDefault()
    if (!selected || !isKhusus(selected)) return
    setBusy(true)
    try { await api(`coupons/${selected.id}/generate`, 'POST', { count: generateCount }); await load(); setNotice(`${generateCount} kode baru untuk ${selected.name} dibuat.`); setModal('codes') }
    catch (failure) { setNotice(failure instanceof Error ? failure.message : 'Gagal membuat kode.') }
    finally { setBusy(false) }
  }
  function openForm(coupon: Coupon) { setDraft({ ...coupon }); setFormError(''); formDialog.current?.showModal() }
  function closeForm() { if (busy) return; formDialog.current?.close(); setDraft(null) }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft) return
    const next = { ...draft, code: draft.code.trim().toUpperCase(), name: draft.name.trim() }
    if (!next.name || !/^[A-Z0-9_-]{3,24}$/.test(next.code)) { setFormError('Isi nama dan kode 3–24 karakter berupa huruf, angka, tanda hubung, atau garis bawah.'); return }
    if (coupons.some(item => item.id !== next.id && item.code === next.code)) { setFormError('Kode kupon sudah digunakan. Gunakan kode lain.'); return }
    if (next.validity_enabled && next.end < next.start) { setFormError('Tanggal berakhir harus sama atau setelah tanggal mulai.'); return }
    if (next.value <= 0 || (next.type === 'percent' && next.value > 100) || next.minimum < 0 || next.maximum < 0 || next.limit < 1) { setFormError('Periksa nilai diskon dan batas penggunaan. Persentase maksimal 100%.'); return }
    const exists = coupons.some(item => item.id === next.id)
    if (await persist(next, exists)) { setNotice(`Kupon ${next.code} berhasil disimpan.`); setSelectedId(next.id); formDialog.current?.close(); setDraft(null) }
  }

  const selectedPackages = selected ? packages.filter(p => (selected.package_ids ?? []).includes(p.id)) : []
  const children = selected && isKhusus(selected) ? childrenOf(selected.id) : []
  const activeChildren = (parent: Coupon) => childrenOf(parent.id).filter(child => child.enabled && (child.used ?? 0) < 1).length
  const packageLabel = (coupon: Coupon) => coupon.package_mode === 'whitelist' ? 'Whitelist Paket' : coupon.package_mode === 'blacklist' ? 'Blacklist Paket' : 'Berlaku untuk'

  return <section className="coupons-page" aria-label="Manajemen kupon">
    <div className="coupon-stats">
      <ManagerPackageStatCard label="Semua Kupon" value={stats.all} icon="badge-check" tone="blue" onClick={() => { setKind('Semua'); setPage(1) }} />
      <ManagerPackageStatCard label="Kupon Umum" value={stats.umum} icon="sparkles" tone="warning" onClick={() => { setKind('Umum'); setPage(1) }} />
      <ManagerPackageStatCard label="Kupon Khusus" value={stats.khusus} icon="badge-check" tone="mastering" onClick={() => { setKind('Khusus'); setPage(1) }} />
      <ManagerPackageStatCard label="Total Kupon Terpakai" value={stats.used} icon="check" tone="success" onClick={() => undefined} />
      <ManagerPackageStatCard label="Total Kupon Kadaluarsa" value={stats.expired} icon="calendar" tone="primary" onClick={() => undefined} />
    </div>
    <p className="coupons-notice" role="status">{notice}</p>

    <div className="coupon-layout">
      <section className="coupon-card coupon-list">
        <div className="coupon-toolbar">
          <Input aria-label="Cari kupon" leadingIcon="search" placeholder="Cari kupon..." value={query} onChange={event => { setQuery(event.target.value); setPage(1) }} />
          <Button variant="outlined" onClick={() => setSortAsc(!sortAsc)} aria-label={`Urutkan ${sortAsc ? 'Z ke A' : 'A ke Z'}`}>{sortAsc ? 'A–Z' : 'Z–A'}</Button>
          <Button leadingIcon="plus" disabled={fetching || !!loadError || busy} onClick={() => openForm(emptyCoupon())}>Tambah Kupon</Button>
        </div>
        <div className="coupon-filters">
          {(['Semua', 'Umum', 'Khusus'] as Kind[]).map(option => <button type="button" key={option} className={`coupon-pill${kind === option ? ' is-active' : ''}`} onClick={() => { setKind(option); setPage(1) }}>{option === 'Semua' ? 'Semua Kupon' : `Kupon ${option}`} ({option === 'Semua' ? stats.all : option === 'Umum' ? stats.umum : stats.khusus})</button>)}
          <span className="coupon-divider" aria-hidden="true" />
          <div className="coupon-date-filter">
            <button type="button" className={`coupon-pill${dateFrom || dateTo ? ' is-active' : ''}`} aria-expanded={dateOpen} onClick={() => setDateOpen(!dateOpen)}><Icon name="filter" size={14} /> Filter Tanggal</button>
            {dateOpen && <div className="coupon-popover"><label>Dibuat dari<input type="date" value={dateFrom} onChange={e => { setDateFrom(e.target.value); setPage(1) }} /></label><label>Sampai<input type="date" min={dateFrom} value={dateTo} onChange={e => { setDateTo(e.target.value); setPage(1) }} /></label><div><Button variant="text" onClick={() => { setDateFrom(''); setDateTo('') }}>Reset</Button><Button variant="tonal" onClick={() => setDateOpen(false)}>Terapkan</Button></div></div>}
          </div>
        </div>
        {fetching ? <p role="status" className="coupon-muted">Memuat kupon...</p> : loadError ? <div role="alert" className="coupon-empty-small"><p>{loadError}</p><Button onClick={() => void load()}>Coba Lagi</Button></div> : !visible.length ? <div className="coupon-empty-small"><h3>{mainCoupons.length ? 'Kupon tidak ditemukan' : 'Belum ada kupon'}</h3><p className="coupon-muted">{mainCoupons.length ? 'Coba kata kunci atau filter lain.' : 'Buat kupon pertama untuk promo studio.'}</p></div> :
          <div className="coupon-table-wrap"><table className="coupon-table coupon-table--list"><thead><tr><th>Nama Kupon</th><th>Jenis</th><th>Kode Kupon</th><th>Tanggal Kadaluarsa</th><th>Status</th><th><span className="coupon-sr-only">Aksi</span></th></tr></thead>
            <tbody>{pageRows.map(coupon => <tr key={coupon.id} className={selected?.id === coupon.id ? 'is-selected' : ''} onClick={() => setSelectedId(coupon.id)}>
              <td><button type="button" className="coupon-link" onClick={() => setSelectedId(coupon.id)}>{coupon.name}</button></td>
              <td>{kindLabel(coupon)}</td>
              <td>{isKhusus(coupon) ? `${activeChildren(coupon)} kode aktif` : <CodeChip code={coupon.code} />}</td>
              <td>{coupon.validity_enabled ? longDate(coupon.end) : 'Tidak dibatasi'}</td>
              <td><Badge tone={statusTone(status(coupon))}>{status(coupon)}</Badge></td>
              <td><RowMenu items={[{ label: 'Lihat detail', onSelect: () => setSelectedId(coupon.id) }, { label: 'Edit', onSelect: () => openForm(coupon), disabled: busy }, { label: coupon.enabled ? 'Nonaktifkan' : 'Aktifkan', onSelect: () => void toggle(coupon), disabled: busy }]} /></td>
            </tr>)}</tbody></table></div>}
        <footer className="coupon-pager"><div><button type="button" className="coupon-icon-button" aria-label="Halaman sebelumnya" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}><Icon name="chevron-left" size={16} /></button><span className="coupon-page-number">{currentPage}</span><button type="button" className="coupon-icon-button" aria-label="Halaman berikutnya" disabled={currentPage >= lastPage} onClick={() => setPage(currentPage + 1)}><Icon name="chevron-right" size={16} /></button></div><span className="coupon-muted">{pageRows.length ? `${(currentPage - 1) * PAGE_SIZE + 1}–${(currentPage - 1) * PAGE_SIZE + pageRows.length}` : 0} dari {visible.length} kupon</span></footer>
      </section>

      <aside className="coupon-card coupon-detail" aria-label="Detail kupon">
        {!selected ? <p className="coupon-muted coupon-empty-small">Pilih kupon untuk melihat detail.</p> : <>
          <header className="coupon-detail__head"><h2>{selected.name}</h2><Badge tone={statusTone(status(selected))}>{status(selected)}</Badge></header>
          <dl className="coupon-facts">
            <div><dt>Jenis Kupon</dt><dd>{kindLabel(selected)}</dd></div>
            <div><dt>Besar Diskon</dt><dd className="coupon-accent">{discountLabel(selected)}</dd></div>
            <div><dt>Minimal Pembelian</dt><dd>{selected.minimum_enabled && selected.minimum > 0 ? rupiah(selected.minimum) : 'Tidak ada'}</dd></div>
            <div><dt>Tanggal Dibuat</dt><dd>{longDate(selected.created_at)}</dd></div>
            <div><dt>Tanggal Kadaluarsa</dt><dd>{selected.validity_enabled ? longDate(selected.end) : 'Tidak dibatasi'}</dd></div>
            <div><dt>{packageLabel(selected)}</dt><dd>{selected.package_mode && selected.package_mode !== 'all' ? <button type="button" className="coupon-link coupon-link--icon" onClick={() => setModal('packages')}>{selectedPackages.length} Paket <Icon name="package" size={14} /></button> : 'Semua paket'}</dd></div>
          </dl>

          {isKhusus(selected) ? <>
            <div className="coupon-section-head"><h3>Kode Kupon</h3><button type="button" className="coupon-link" onClick={() => setModal('codes')}>Lihat lengkap</button></div>
            <CodesTable codes={children.slice(0, 3)} coupon={selected} busy={busy} onToggle={child => void toggle(child)} />
            <Button className="coupon-block-button" disabled={busy || !selected.enabled} onClick={() => setModal('generate')}>Buat Kode Baru</Button>
            <div className="coupon-section-head"><h3>Riwayat Pemakaian</h3><button type="button" className="coupon-link" onClick={() => void openHistory(1)}>Lihat</button></div>
            <HistoryTable rows={preview} empty="Belum ada kode yang dipakai." />
          </> : <>
            <div className="coupon-code-box"><span>{selected.code}</span><CopyButton value={selected.code} /></div>
            <div className="coupon-section-head"><h3>Histori pemakaian</h3><button type="button" className="coupon-link" onClick={() => void openHistory(1)}>Lihat lengkap</button></div>
            <HistoryTable rows={preview} empty="Kupon ini belum pernah dipakai." />
          </>}
          <div className="coupon-detail__actions"><Button variant="outlined" leadingIcon="edit" disabled={busy} onClick={() => openForm(selected)}>Edit Kupon</Button><Button variant="text" disabled={busy} onClick={() => void toggle(selected)}>{selected.enabled ? 'Nonaktifkan' : 'Aktifkan'}</Button></div>
        </>}
      </aside>
    </div>

    <Modal title={selected ? `${packageLabel(selected)} — ${selected.name}` : 'Paket'} open={modal === 'packages'} onClose={() => setModal(null)}>
      <p className="coupon-muted">{selected?.package_mode === 'whitelist' ? 'Kupon hanya bisa dipakai untuk paket berikut.' : 'Kupon tidak bisa dipakai untuk paket berikut.'}</p>
      {selectedPackages.length ? <ul className="coupon-package-list">{selectedPackages.map(p => <li key={p.id}><Icon name="package" size={16} />{p.name}</li>)}</ul> : <p className="coupon-muted">Belum ada paket dipilih.</p>}
      <footer className="coupon-modal__foot"><Button variant="outlined" onClick={() => { setModal(null); if (selected) openForm(selected) }}>Ubah Paket</Button><Button onClick={() => setModal(null)}>Tutup</Button></footer>
    </Modal>

    <Modal title={selected ? `Riwayat Pemakaian — ${selected.name}` : 'Riwayat Pemakaian'} open={modal === 'history'} onClose={() => setModal(null)} wide>
      {historyLoading ? <p role="status" className="coupon-muted">Memuat riwayat...</p> : <HistoryTable rows={historyPage?.data ?? []} empty="Belum ada riwayat pemakaian." />}
      {historyPage && historyPage.last_page > 1 && <footer className="coupon-pager"><div><button type="button" className="coupon-icon-button" aria-label="Sebelumnya" disabled={historyPage.current_page <= 1 || historyLoading} onClick={() => void openHistory(historyPage.current_page - 1)}><Icon name="chevron-left" size={16} /></button><span className="coupon-page-number">{historyPage.current_page}</span><button type="button" className="coupon-icon-button" aria-label="Berikutnya" disabled={historyPage.current_page >= historyPage.last_page || historyLoading} onClick={() => void openHistory(historyPage.current_page + 1)}><Icon name="chevron-right" size={16} /></button></div><span className="coupon-muted">{historyPage.total} pemakaian</span></footer>}
    </Modal>

    <Modal title={selected ? `Kode Kupon — ${selected.name}` : 'Kode Kupon'} open={modal === 'codes'} onClose={() => setModal(null)} wide>
      {selected && <CodesTable codes={children} coupon={selected} busy={busy} onToggle={child => void toggle(child)} />}
      <footer className="coupon-modal__foot"><span className="coupon-muted">{children.filter(c => (c.used ?? 0) >= 1).length} dari {children.length} kode sudah dipakai</span><Button disabled={busy || !selected?.enabled} onClick={() => setModal('generate')}>Buat Kode Baru</Button></footer>
    </Modal>

    <Modal title="Buat Kode Baru" open={modal === 'generate'} onClose={() => setModal(null)}>
      <form onSubmit={generate} className="coupon-generate">
        <p className="coupon-muted">Kode sekali pakai mengikuti aturan {selected?.name}: diskon {selected ? discountLabel(selected) : ''}.</p>
        <label>Jumlah kode<input type="number" min={1} max={100} required value={generateCount} onChange={e => setGenerateCount(Number(e.target.value))} /></label>
        <footer className="coupon-modal__foot"><Button variant="outlined" onClick={() => setModal(null)}>Batal</Button><Button type="submit" disabled={busy || !Number.isInteger(generateCount) || generateCount < 1 || generateCount > 100}>{busy ? 'Membuat...' : `Buat ${generateCount} Kode`}</Button></footer>
      </form>
    </Modal>

    <dialog ref={formDialog} className="coupon-dialog" onCancel={event => { event.preventDefault(); closeForm() }} aria-labelledby="coupon-dialog-title">
      {draft && <form onSubmit={save}><header><div><h2 id="coupon-dialog-title">{coupons.some(item => item.id === draft.id) ? 'Edit Kupon' : 'Tambah Kupon'}</h2><p>Tentukan potongan dan syarat penggunaan promo.</p></div><Button variant="text" onClick={closeForm} aria-label="Tutup form kupon">Tutup</Button></header>
        <div className="coupon-form-grid">
          <label>Jenis kupon<select disabled={coupons.some(c => c.id === draft.id)} value={draft.kind ?? 'general'} onChange={e => setDraft({ ...draft, kind: e.target.value as Coupon['kind'] })}><option value="general">Umum — satu kode untuk semua klien</option><option value="parent">Khusus — kode unik sekali pakai</option>{draft.kind === 'legacy' && <option value="legacy">Kode lama</option>}</select></label>
          <label>Nama promo<input autoFocus required maxLength={80} value={draft.name} placeholder="Promo rekaman akhir tahun" onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
          <label>{draft.kind === 'parent' ? 'Kode aturan (internal)' : 'Kode kupon'}<input disabled={(draft.used ?? 0) > 0} required minLength={3} maxLength={24} pattern="[A-Za-z0-9_-]+" value={draft.code} placeholder="REKAMAN10" onChange={e => setDraft({ ...draft, code: e.target.value.toUpperCase() })} /><small>3–24 huruf, angka, tanda hubung, atau garis bawah.</small></label>
          <label>Jenis diskon<select value={draft.type} onChange={e => setDraft({ ...draft, type: e.target.value as Coupon['type'], value: 10 })}><option value="percent">Persentase (%)</option><option value="fixed">Nominal (Rp)</option></select></label>
          <label>Nilai diskon {draft.type === 'percent' ? '(%)' : '(Rp)'}<input required type="number" min={1} max={draft.type === 'percent' ? 100 : undefined} step={1} value={draft.value} onChange={e => setDraft({ ...draft, value: Number(e.target.value) })} /></label>
          {draft.type === 'percent' ? <label><span className="coupon-check"><input type="checkbox" checked={draft.maximum_enabled ?? false} onChange={e => setDraft({ ...draft, maximum_enabled: e.target.checked })} />Batas potongan maksimum (Rp)</span><input disabled={!draft.maximum_enabled} type="number" min={0} step={1} value={draft.maximum} onChange={e => setDraft({ ...draft, maximum: Number(e.target.value) })} /></label> : <span />}
          <label><span className="coupon-check"><input type="checkbox" checked={draft.minimum_enabled ?? false} onChange={e => setDraft({ ...draft, minimum_enabled: e.target.checked })} />Minimal pembelian (Rp)</span><input disabled={!draft.minimum_enabled} type="number" min={0} step={1} value={draft.minimum} onChange={e => setDraft({ ...draft, minimum: Number(e.target.value) })} /></label>
          {(draft.kind ?? 'general') === 'general' ? <label><span className="coupon-check"><input type="checkbox" checked={draft.quota_enabled ?? false} onChange={e => setDraft({ ...draft, quota_enabled: e.target.checked })} />Batasi kuota total</span><input disabled={!draft.quota_enabled} type="number" min={1} value={draft.limit} onChange={e => setDraft({ ...draft, limit: Number(e.target.value) })} /></label> : <span />}
          <label className="coupon-span"><span className="coupon-check"><input type="checkbox" checked={draft.validity_enabled ?? false} onChange={e => setDraft({ ...draft, validity_enabled: e.target.checked })} />Batasi masa berlaku</span></label>
          <label>Tanggal mulai<input disabled={!draft.validity_enabled} required type="date" value={draft.start} onChange={e => setDraft({ ...draft, start: e.target.value })} /></label>
          <label>Tanggal kadaluarsa<input disabled={!draft.validity_enabled} required type="date" min={draft.start} value={draft.end} onChange={e => setDraft({ ...draft, end: e.target.value })} /></label>
          <label className="coupon-span">Batas paket<select value={draft.package_mode ?? 'all'} onChange={e => setDraft({ ...draft, package_mode: e.target.value as Coupon['package_mode'] })}><option value="all">Semua paket</option><option value="whitelist">Whitelist — hanya paket terpilih</option><option value="blacklist">Blacklist — kecuali paket terpilih</option></select></label>
          {draft.package_mode && draft.package_mode !== 'all' && <fieldset className="coupon-span"><legend>{draft.package_mode === 'whitelist' ? 'Paket yang diperbolehkan' : 'Paket yang dikecualikan'}</legend>{packages.map(p => <label key={p.id} className="coupon-check"><input type="checkbox" checked={(draft.package_ids ?? []).includes(p.id)} onChange={e => setDraft({ ...draft, package_ids: e.target.checked ? [...(draft.package_ids ?? []), p.id] : (draft.package_ids ?? []).filter(id => id !== p.id) })} />{p.name}</label>)}</fieldset>}
          <label className="coupon-span coupon-check"><input type="checkbox" checked={draft.enabled} onChange={e => setDraft({ ...draft, enabled: e.target.checked })} />Aktifkan kupon</label>
          <p className="coupon-span coupon-muted">{draft.kind === 'parent' ? 'Setelah disimpan, buat kode unik dari panel detail dengan tombol "Buat Kode Baru". Tiap kode hanya bisa dipakai sekali.' : 'Kupon Umum dapat dipakai sekali oleh masing-masing klien.'}</p>
        </div>{formError && <p className="coupon-error" role="alert">{formError}</p>}<footer><Button variant="outlined" onClick={closeForm}>Batal</Button><Button type="submit" disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan Kupon'}</Button></footer>
      </form>}
    </dialog>
  </section>
}

function CodesTable({ codes, coupon, busy, onToggle }: { codes: Coupon[]; coupon: Coupon; busy: boolean; onToggle: (child: Coupon) => void }) {
  if (!codes.length) return <p className="coupon-muted coupon-empty-small">Belum ada kode. Klik “Buat Kode Baru”.</p>
  return <div className="coupon-table-wrap"><table className="coupon-table"><thead><tr><th>No.</th><th>Kode Kupon</th><th>Status</th><th>Potongan</th><th><span className="coupon-sr-only">Aksi</span></th></tr></thead>
    <tbody>{codes.map((child, index) => { const used = (child.used ?? 0) >= 1; return <tr key={child.id}><td>{index + 1}</td><td><CodeChip code={child.code} /></td><td className={used ? 'coupon-positive' : ''}>{used ? 'Redeemed' : child.enabled ? 'Unredeemed' : 'Nonaktif'}</td><td className="coupon-positive">{discountLabel(coupon)}</td><td><RowMenu items={[{ label: 'Salin kode', onSelect: () => void navigator.clipboard?.writeText(child.code) }, { label: child.enabled ? 'Nonaktifkan kode' : 'Aktifkan kode', onSelect: () => onToggle(child), disabled: busy || used }]} /></td></tr> })}</tbody></table></div>
}
