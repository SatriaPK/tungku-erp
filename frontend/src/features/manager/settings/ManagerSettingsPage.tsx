import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Badge, Button, Icon } from '../../../components/ui'
import { managerRequest, type Collection } from '../workspace/manager-api'
import type { Category } from '../expenses/expense-api'
import { PricesTab, ProfileTab, StudioTab } from './SettingsTabs'
import './ManagerSettingsPage.css'

const TABS = [['profile', 'Profil'], ['studio', 'Studio'], ['prices', 'Harga & Layanan'], ['expenses', 'Pengeluaran']] as const
type Tab = typeof TABS[number][0]

export default function ManagerSettingsPage() {
  const [tab, setTab] = useState<Tab>('profile')
  return <section className="set-page">
    <div className="set-card">
      <nav className="set-tabs" role="tablist" aria-label="Bagian pengaturan">
        {TABS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'is-active' : ''} onClick={() => setTab(key)}>{label}</button>)}
      </nav>
      {tab === 'profile' ? <ProfileTab /> : tab === 'studio' ? <StudioTab /> : tab === 'prices' ? <PricesTab /> : <ExpenseCategories />}
    </div>
  </section>
}

function ExpenseCategories() {
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [state, setState] = useState<{ key: string; rows: Category[]; meta?: Collection['meta']; error: string }>({ key: '', rows: [], error: '' })
  const stateKey = `${page}|${version}`
  const loading = state.key !== stateKey
  const [menu, setMenu] = useState<number | null>(null)
  const [form, setForm] = useState<{ item: Category | null } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<Category | null>(null)
  const [actionError, setActionError] = useState('')
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    managerRequest<Collection>(`expense-categories?page=${page}`)
      .then((r) => { if (active) setState({ key: stateKey, rows: r.data as unknown as Category[], meta: r.meta, error: '' }) })
      .catch((f: unknown) => { if (active) setState({ key: stateKey, rows: [], error: f instanceof Error ? f.message : 'Gagal memuat kategori.' }) })
    return () => { active = false }
  }, [page, stateKey])

  useEffect(() => {
    if (menu === null) return
    const close = (event: MouseEvent) => { if (!menuRef.current?.contains(event.target as Node)) setMenu(null) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [menu])

  const reload = () => { setForm(null); setConfirmDelete(null); setVersion((v) => v + 1) }
  async function toggle(item: Category) {
    setMenu(null); setActionError('')
    try { await managerRequest(`expense-categories/${item.id}`, 'PUT', { name: item.name, is_active: !item.is_active }); reload() }
    catch (f) { setActionError(f instanceof Error ? f.message : 'Gagal mengubah status.') }
  }
  const activeCount = state.rows.filter((r) => r.is_active).length

  return <div className="set-section">
    <header className="set-section__head"><h2>Kategori Pengeluaran</h2><Button leadingIcon="plus" onClick={() => setForm({ item: null })}>Tambah Kategori</Button></header>
    {actionError && <p className="set-error" role="alert">{actionError}</p>}
    {loading ? <p className="set-state" role="status">Memuat kategori…</p>
      : state.error ? <div className="set-state"><p role="alert">{state.error}</p><Button variant="text" onClick={() => setVersion((v) => v + 1)}>Coba lagi</Button></div>
        : <table className="set-table">
          <thead><tr><th>Nama kategori</th><th className="set-status">Status</th><th className="set-menu-col" aria-label="Aksi" /></tr></thead>
          <tbody>{state.rows.length === 0 ? <tr><td colSpan={3} className="set-state">Belum ada kategori. Tambahkan kategori pertama.</td></tr> : state.rows.map((row) => <tr key={row.id}>
            <td>{row.name}</td>
            <td className="set-status"><Badge tone={row.is_active ? 'success' : 'neutral'}>{row.is_active ? 'Aktif' : 'Nonaktif'}</Badge></td>
            <td className="set-menu-col"><div className="set-menu" ref={menu === row.id ? menuRef : undefined}>
              <button type="button" aria-label={`Aksi ${row.name}`} aria-expanded={menu === row.id} onClick={() => setMenu(menu === row.id ? null : row.id)}><Icon name="ellipsis-vertical" size={20} /></button>
              {menu === row.id && <div className="set-menu__list" role="menu">
                <button type="button" role="menuitem" onClick={() => { setMenu(null); setForm({ item: row }) }}><Icon name="edit" size={16} />Ubah nama</button>
                <button type="button" role="menuitem" onClick={() => void toggle(row)}><Icon name={row.is_active ? 'eye-off' : 'eye'} size={16} />{row.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>
                <button type="button" role="menuitem" className="is-danger" onClick={() => { setMenu(null); setConfirmDelete(row) }}><Icon name="delete" size={16} />Hapus</button>
              </div>}
            </div></td>
          </tr>)}</tbody>
        </table>}
    <footer className="set-foot">
      <div className="set-pager"><button type="button" aria-label="Halaman sebelumnya" disabled={page <= 1} onClick={() => setPage(page - 1)}><Icon name="chevron-left" size={16} /></button><span>{page}</span><button type="button" aria-label="Halaman berikutnya" disabled={page >= (state.meta?.last_page ?? 1)} onClick={() => setPage(page + 1)}><Icon name="chevron-right" size={16} /></button></div>
      <span>{activeCount} kategori aktif{state.meta && state.meta.last_page > 1 ? ' di halaman ini' : ''}</span>
    </footer>
    {form && <CategoryForm item={form.item} close={() => setForm(null)} saved={reload} />}
    {confirmDelete && <DeleteCategory item={confirmDelete} close={() => setConfirmDelete(null)} deleted={reload} />}
  </div>
}

function CategoryForm({ item, close, saved }: { item: Category | null; close: () => void; saved: () => void }) {
  const [name, setName] = useState(item?.name ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError('')
    try { await managerRequest(item ? `expense-categories/${item.id}` : 'expense-categories', item ? 'PUT' : 'POST', { name: name.trim(), is_active: item?.is_active ?? true }); saved() }
    catch (f) { setError(f instanceof Error ? f.message : 'Gagal menyimpan kategori.') } finally { setBusy(false) }
  }
  return <div className="set-overlay" role="presentation" onClick={close}><form className="set-modal" role="dialog" aria-modal="true" aria-label={item ? 'Ubah kategori' : 'Tambah kategori'} onClick={(e) => e.stopPropagation()} onSubmit={(e) => void submit(e)}>
    <div className="set-modal__head"><h2>{item ? 'Ubah Kategori' : 'Tambah Kategori'}</h2><button type="button" aria-label="Tutup" onClick={close}><Icon name="close" size={22} /></button></div>
    <label className="set-label">Nama Kategori<input required autoFocus maxLength={50} value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Perawatan alat" /></label>
    {error && <p className="set-error" role="alert">{error}</p>}
    <div className="set-modal__foot"><Button type="button" variant="outlined" onClick={close}>Batal</Button><Button type="submit" disabled={busy || !name.trim()}>{busy ? 'Menyimpan…' : item ? 'Simpan Kategori' : 'Tambah Kategori'}</Button></div>
  </form></div>
}

function DeleteCategory({ item, close, deleted }: { item: Category; close: () => void; deleted: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function remove() {
    setBusy(true); setError('')
    try { await managerRequest(`expense-categories/${item.id}`, 'DELETE'); deleted() }
    catch (f) { setError(f instanceof Error ? f.message : 'Gagal menghapus kategori.') } finally { setBusy(false) }
  }
  return <div className="set-overlay" role="presentation" onClick={close}><div className="set-modal" role="alertdialog" aria-modal="true" aria-label="Hapus kategori" onClick={(e) => e.stopPropagation()}>
    <div className="set-modal__head"><h2>Hapus Kategori?</h2></div>
    <p>Kategori “{item.name}” akan dihapus permanen. Kategori yang sudah dipakai di pengeluaran tidak bisa dihapus, nonaktifkan saja.</p>
    {error && <p className="set-error" role="alert">{error}</p>}
    <div className="set-modal__foot"><Button variant="outlined" onClick={close}>Batal</Button><Button disabled={busy} onClick={() => void remove()}>{busy ? 'Menghapus…' : 'Hapus'}</Button></div>
  </div></div>
}
