import { useEffect, useMemo, useState } from 'react'
import { Badge, Button, Icon, ManagerPackageStageFilter, ManagerPackageStatCard } from '../../../components/ui'
import type { BadgeTone, IconName } from '../../../components/ui'
import { QuoteModal } from '../workspace/ManagerWorkspace'
import { managerRequest, money, value, type Collection, type Row } from '../workspace/manager-api'
import '../packages/ManagerPackagesPage.css'
import '../../../components/ui/manager-package-card/ManagerPackageCard.css'
import './ManagerQuotationsPage.css'

// Figma "Quotation (Card View)" 484:4454 & "Quotation (Table View)" 484:5952.
type StatusKey = 'all' | 'awaiting_studio' | 'awaiting_client' | 'accepted' | 'declined'
type SortMode = 'az' | 'latest'

const statusInfo: Array<{ key: Exclude<StatusKey, 'all'>; label: string; icon: IconName; tone: 'orange' | 'purple' | 'accepted' | 'declined'; badge: BadgeTone }> = [
  { key: 'awaiting_studio', label: 'Klien Menawarkan Harga', icon: 'microphone', tone: 'orange', badge: 'orange' },
  { key: 'awaiting_client', label: 'Tungku Menawarkan Harga', icon: 'scissors', tone: 'purple', badge: 'orange' },
  { key: 'accepted', label: 'Diterima', icon: 'thumb-up', tone: 'accepted', badge: 'success' },
  { key: 'declined', label: 'Ditolak', icon: 'thumb-down', tone: 'declined', badge: 'error' },
]
const stageInfo = [
  { key: 'recording', label: 'Recording', icon: 'microphone', tone: 'recording' },
  { key: 'editing', label: 'Editing', icon: 'scissors', tone: 'editing' },
  { key: 'mixing', label: 'Mixing', icon: 'sliders', tone: 'mixing' },
  { key: 'mastering', label: 'Mastering', icon: 'activity', tone: 'mastering' },
] as const
const number = new Intl.NumberFormat('id-ID')
const statusIcon: Record<string, IconName> = { awaiting_studio: 'handshake', awaiting_client: 'handshake', accepted: 'thumb-up', declined: 'thumb-down' }

const labelFor = (status: string) => statusInfo.find((item) => item.key === status)?.label ?? status
const priceOf = (row: Row) => Number(value(row, 'agreed_price') ?? value(row, 'latest_offer.price') ?? value(row, 'auto_price') ?? 0)
const stagesOf = (row: Row) => stageInfo.filter((stage) => Boolean(value(row, `specifications.include_${stage.key}`)))
const titleOf = (row: Row) => String(row.name ?? row.package_display_name ?? 'Penawaran')

export default function ManagerQuotationsPage() {
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusKey>('all')
  const [view, setView] = useState<'Kartu' | 'Tabel'>('Kartu')
  const [sort, setSort] = useState<SortMode>('az')
  const [selected, setSelected] = useState<Row | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [page, setPage] = useState(1)
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [respondFor, setRespondFor] = useState<Row | null>(null)

  useEffect(() => {
    if (!menuFor) return
    const closeMenu = () => setMenuFor(null)
    document.addEventListener('click', closeMenu)
    return () => document.removeEventListener('click', closeMenu)
  }, [menuFor])

  const menuItems = (row: Row) => {
    const items: Array<{ label: string; icon: IconName; danger?: boolean; run: () => void }> = [{ label: 'Lihat Detail', icon: 'eye', run: () => setSelected(row) }]
    const hasOffer = Boolean(value(row, 'latest_offer.id'))
    if (row.status === 'awaiting_client' && !hasOffer) items.push({ label: 'Kirim Harga Studio', icon: 'sell', run: () => setRespondFor(row) })
    if (row.status === 'awaiting_studio') {
      items.push({ label: 'Tanggapi / Tawar Balik', icon: 'handshake', run: () => setRespondFor(row) })
      if (hasOffer) {
        items.push({ label: 'Terima Penawaran', icon: 'thumb-up', run: () => { void quickRespond(row, 'accept') } })
        items.push({ label: 'Tolak Penawaran', icon: 'thumb-down', danger: true, run: () => { void quickRespond(row, 'decline') } })
      }
    }
    return items
  }
  const renderMenu = (row: Row) => menuFor === String(row.id) && <div className="manager-quotation-menu" onClick={(event) => event.stopPropagation()} role="menu">{menuItems(row).map((item) => <button className={item.danger ? 'is-danger' : undefined} key={item.label} onClick={() => { setMenuFor(null); item.run() }} role="menuitem" type="button"><Icon name={item.icon} size={20} /><span>{item.label}</span></button>)}</div>

  useEffect(() => {
    let alive = true
    const load = async () => {
      const all: Row[] = []
      for (let current = 1; current <= 10; current += 1) {
        const result = await managerRequest<Collection>(`quotations?page=${current}`)
        all.push(...result.data)
        if (!result.meta || current >= result.meta.last_page) break
      }
      return all
    }
    load()
      .then((all) => { if (alive) { setRows(all); setError('') } })
      .catch((cause: unknown) => { if (alive) setError(cause instanceof Error ? cause.message : 'Penawaran tidak dapat dimuat.') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [version])

  const counts = useMemo(() => {
    const result: Record<StatusKey, number> = { all: rows.length, awaiting_studio: 0, awaiting_client: 0, accepted: 0, declined: 0 }
    rows.forEach((row) => { const key = String(row.status) as StatusKey; if (key in result) result[key] += 1 })
    return result
  }, [rows])

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('id-ID')
    const filtered = rows.filter((row) => (status === 'all' || row.status === status) && (!needle || `${titleOf(row)} ${value(row, 'client.name') ?? ''}`.toLocaleLowerCase('id-ID').includes(needle)))
    return [...filtered].sort((a, b) => sort === 'az' ? titleOf(a).localeCompare(titleOf(b), 'id') : String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
  }, [rows, query, status, sort])

  const perPage = view === 'Kartu' ? 8 : 10
  const pageCount = Math.max(1, Math.ceil(visible.length / perPage))
  const currentPage = Math.min(page, pageCount)
  const pageRows = visible.slice((currentPage - 1) * perPage, currentPage * perPage)

  const quickRespond = async (row: Row, response: 'accept' | 'decline') => {
    setBusyId(Number(row.id))
    try {
      await managerRequest(`quotations/${row.id}/respond`, 'POST', { response_type: response, latest_offer_id: value(row, 'latest_offer.id'), note: '' })
      setVersion((current) => current + 1)
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Tanggapan gagal dikirim.')
    } finally {
      setBusyId(null)
    }
  }

  const stats = [
    { label: 'Semua Penawaran', value: counts.all, icon: 'handshake' as IconName, tone: 'blue' as const, key: 'all' as StatusKey },
    ...statusInfo.map((item) => ({ label: item.label, value: counts[item.key], icon: item.icon, tone: item.tone, key: item.key as StatusKey })),
  ]

  return (
    <div className="manager-packages-content manager-quotations">
      <section aria-label="Ringkasan penawaran" className="manager-package-stats">
        {stats.map((item) => <ManagerPackageStatCard icon={item.icon} key={item.key} label={item.label} onClick={() => { setStatus(item.key); setPage(1) }} tone={item.tone} value={item.value} />)}
      </section>

      <section className={`manager-package-main manager-package-main--${view === 'Kartu' ? 'cards' : 'table'}`} aria-label="Daftar penawaran">
        <div className="manager-package-controls">
          <div className="manager-package-main__toolbar manager-quotations__toolbar">
            <div className="ts-input-field"><div className="ts-input manager-package-search"><Icon aria-hidden="true" className="ts-input__icon" name="search" size={24} /><input aria-label="Cari penawaran" onChange={(event) => { setQuery(event.target.value); setPage(1) }} placeholder="Cari penawaran..." type="search" value={query} /></div></div>
            <div className="manager-package-view">
              <span>Mode Lihat:</span>
              <div aria-label="Mode lihat" className="manager-package-view__toggle" role="group">
                <button aria-pressed={view === 'Kartu'} className={`manager-package-view__option${view === 'Kartu' ? ' is-active' : ''}`} onClick={() => setView('Kartu')} type="button"><Icon aria-hidden="true" name="grid" size={24} /><span>Kartu</span></button>
                <button aria-pressed={view === 'Tabel'} className={`manager-package-view__option${view === 'Tabel' ? ' is-active' : ''}`} onClick={() => setView('Tabel')} type="button"><Icon aria-hidden="true" name="data-table" size={24} /><span>Tabel</span></button>
              </div>
              <span aria-hidden="true" className="manager-quotations__divider" />
              <div aria-label="Urutkan" className="manager-package-view__toggle" role="group">
                <button aria-pressed={sort === 'az'} className={`manager-package-view__option${sort === 'az' ? ' is-active' : ''}`} onClick={() => setSort('az')} type="button"><Icon aria-hidden="true" name="sort-alpha" size={24} /><span>A-Z</span></button>
                <button aria-pressed={sort === 'latest'} className={`manager-package-view__option${sort === 'latest' ? ' is-active' : ''}`} onClick={() => setSort('latest')} type="button"><Icon aria-hidden="true" name="sort" size={24} /><span>Terbaru</span></button>
              </div>
            </div>
          </div>
          <div aria-label="Filter status penawaran" className="manager-package-filters">
            <ManagerPackageStageFilter active={status === 'all'} count={counts.all} label="Semua Penawaran" onClick={() => { setStatus('all'); setPage(1) }} />
            {statusInfo.map((item) => <ManagerPackageStageFilter active={status === item.key} count={counts[item.key]} key={item.key} label={item.label} onClick={() => { setStatus(item.key); setPage(1) }} />)}
          </div>
        </div>

        {error && <p className="manager-quotations__error" role="alert">{error} <Button onClick={() => { setError(''); setVersion((current) => current + 1) }} variant="text">Coba lagi</Button></p>}
        {loading ? <p className="manager-packages-state">Memuat penawaran…</p> : visible.length === 0 ? <p className="manager-packages-state">No data</p> : view === 'Kartu' ? (
          <div aria-label="Kartu penawaran" className="manager-package-grid manager-quotations__grid">
            {pageRows.map((row) => {
              const key = String(row.status)
              return (
                <article aria-label={`Penawaran ${titleOf(row)}`} className={`manager-package-card manager-quotation-card is-${key}`} key={String(row.id)} onClick={() => setSelected(row)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(row) } }} role="button" tabIndex={0}>
                  <div className="manager-package-card__heading"><h3>{titleOf(row)}</h3><button aria-label={`Opsi penawaran ${titleOf(row)}`} className="manager-package-card__menu" aria-expanded={menuFor === String(row.id)} aria-haspopup="menu" onClick={(event) => { event.stopPropagation(); setMenuFor(menuFor === String(row.id) ? null : String(row.id)) }} type="button"><Icon name="ellipsis-vertical" size={24} /></button>{renderMenu(row)}</div>
                  <p className="manager-quotation-card__status">{labelFor(key)}</p>
                  <div aria-label="Tahap penawaran" className="manager-package-card__stages">{stagesOf(row).map((stage) => <Badge icon={stage.icon} key={stage.key} tone={stage.tone}>{stage.label}</Badge>)}</div>
                  <div className="manager-package-card__separator" />
                  <div className="manager-package-card__footer"><strong>{money(priceOf(row))}</strong><span><span>{number.format(Number(value(row, 'specifications.recording_hours') ?? 0))} Jam Rekaman</span><span>{number.format(Number(value(row, 'specifications.track_count') ?? 0))} Lagu</span></span></div>
                </article>
              )
            })}
          </div>
        ) : (
          <div className="manager-package-table-page">
            <div className="manager-package-table-wrap"><table className="manager-package-table manager-quotations__table">
              <thead><tr><th>Nama Klien</th><th>Tahapan</th><th>Durasi Rekaman</th><th>Banyak Lagu</th><th>Harga</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>{pageRows.map((row) => {
                const key = String(row.status)
                const info = statusInfo.find((item) => item.key === key)
                const hours = Number(value(row, 'specifications.recording_hours') ?? 0)
                return (
                  <tr className="manager-package-table__row" key={String(row.id)} onClick={() => setSelected(row)}>
                    <td className="manager-quotations__client">{String(value(row, 'client.name') ?? '—')}</td>
                    <td><div className="manager-package-table__stages">{stagesOf(row).map((stage) => <Badge icon={stage.icon} key={stage.key} tone={stage.tone}>{stage.label}</Badge>)}</div></td>
                    <td>{value(row, 'specifications.include_recording') ? `${number.format(hours)} Jam` : 'Tidak rekaman'}</td>
                    <td>{number.format(Number(value(row, 'specifications.track_count') ?? 0))} Lagu</td>
                    <td className="manager-package-table__price">{money(priceOf(row))}</td>
                    <td><Badge icon={statusIcon[key] ?? 'handshake'} tone={info?.badge ?? 'neutral'}>{labelFor(key)}</Badge></td>
                    <td><div className="manager-package-table__actions">
                      <span className="manager-quotation-menu-anchor"><button aria-expanded={menuFor === String(row.id)} aria-haspopup="menu" aria-label={`Opsi penawaran ${titleOf(row)}`} className="manager-package-table__action is-warning" onClick={(event) => { event.stopPropagation(); setMenuFor(menuFor === String(row.id) ? null : String(row.id)) }} type="button"><Icon name="circle-plus" size={24} /></button>{renderMenu(row)}</span>
                      {key === 'awaiting_studio' && value(row, 'latest_offer.id') ? <>
                        <button aria-label={`Terima penawaran ${titleOf(row)}`} className="manager-package-table__action is-success" disabled={busyId === Number(row.id)} onClick={(event) => { event.stopPropagation(); void quickRespond(row, 'accept') }} type="button"><Icon name="thumb-up" size={24} /></button>
                        <button aria-label={`Tolak penawaran ${titleOf(row)}`} className="manager-package-table__action is-danger" disabled={busyId === Number(row.id)} onClick={(event) => { event.stopPropagation(); void quickRespond(row, 'decline') }} type="button"><Icon name="thumb-down" size={24} /></button>
                      </> : null}
                    </div></td>
                  </tr>
                )
              })}</tbody>
            </table></div>
          </div>
        )}
        {!loading && visible.length > 0 && <div className="manager-package-table-footer manager-quotations__footer">
          <nav aria-label="Navigasi halaman penawaran" className="manager-package-pagination manager-package-pagination--table">
            <button aria-label="Halaman sebelumnya" className="manager-package-page-chevron" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} type="button"><Icon name="chevron-left" size={16} /></button>
            <span>{Array.from({ length: pageCount }, (_, index) => <button aria-current={currentPage === index + 1 ? 'page' : undefined} className={`manager-package-page-number${currentPage === index + 1 ? ' is-current' : ''}`} key={index} onClick={() => setPage(index + 1)} type="button">{index + 1}</button>)}</span>
            <button aria-label="Halaman berikutnya" className="manager-package-page-chevron" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)} type="button"><Icon name="chevron-right" size={16} /></button>
          </nav>
          <span>{number.format(pageRows.length)} dari {number.format(visible.length)} penawaran</span>
        </div>}
      </section>

      {respondFor && <QuoteModal close={() => setRespondFor(null)} quote={respondFor} saved={() => { setRespondFor(null); setVersion((current) => current + 1) }} />}
      {selected && <div className="manager-package-dialog-backdrop" onClick={() => setSelected(null)} role="presentation">
          <section aria-labelledby="manager-quotation-detail" aria-modal="true" className="manager-package-dialog manager-package-detail" onClick={(event) => event.stopPropagation()} role="dialog">
            <header className="manager-package-detail__header"><div><p>Detail Penawaran</p><h2 id="manager-quotation-detail">{titleOf(selected)}</h2></div><button aria-label="Tutup detail penawaran" onClick={() => setSelected(null)} type="button"><Icon name="close" size={20} /></button></header>
            <div className="manager-package-detail__stages">{stagesOf(selected).map((stage) => <Badge icon={stage.icon} key={stage.key} tone={stage.tone}>{stage.label}</Badge>)}</div>
            <dl className="manager-package-detail__facts">
              <div><dt>Klien</dt><dd>{String(value(selected, 'client.name') ?? '—')}</dd></div>
              <div><dt>Status</dt><dd>{labelFor(String(selected.status))}</dd></div>
              <div><dt>Jam rekaman</dt><dd>{number.format(Number(value(selected, 'specifications.recording_hours') ?? 0))} jam</dd></div>
              <div><dt>Jumlah lagu</dt><dd>{number.format(Number(value(selected, 'specifications.track_count') ?? 0))} lagu</dd></div>
            </dl>
            <div className="manager-package-detail__actions"><div className="manager-package-detail__price"><span>Harga</span><strong>{money(priceOf(selected))}</strong></div><button className="manager-package-detail__close" onClick={() => setSelected(null)} type="button">Tutup</button></div>
          </section>
        </div>}
    </div>
  )
}
