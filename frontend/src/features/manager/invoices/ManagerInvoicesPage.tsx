import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Badge, Icon, type BadgeTone } from '../../../components/ui'
import { managerRequest, type Collection, type Row } from '../workspace/manager-api'
import ManagerWorkspace from '../workspace/ManagerWorkspace'
import { ManagerInvoiceDetail } from './ManagerInvoiceDetail'
import './ManagerInvoicesPage.css'

const PROJECT_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  pending_payment: { label: 'Pembayaran PO', tone: 'orange' },
  awaiting_assignment: { label: 'Penugasan', tone: 'neutral' },
  in_progress: { label: 'In Progress', tone: 'orange' },
  awaiting_final_payment: { label: 'Pelunasan', tone: 'orange' },
  completed: { label: 'Selesai', tone: 'success' },
  cancelled: { label: 'Dibatalkan', tone: 'error' },
}
const INVOICE_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  issued: { label: 'Terbit', tone: 'orange' },
  paid: { label: 'Lunas', tone: 'success' },
  cancelled: { label: 'Dibatalkan', tone: 'error' },
  refunded: { label: 'Dikembalikan', tone: 'error' },
}

const dateFmt = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
function formatDate(value: unknown) {
  if (typeof value !== 'string' || !value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : dateFmt.format(date)
}

type ProjectInfo = { id?: number; name?: string; status?: string; package_name?: string; created_at?: string }

export default function ManagerInvoicesPage() {
  const [params, setParams] = useSearchParams()
  const detailId = Number(params.get('detail')) || null
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [projectStatus, setProjectStatus] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [payments, setPayments] = useState(false)
  const [state, setState] = useState<{ key: string; rows: Row[]; total: number; lastPage: number; error: string }>({ key: '', rows: [], total: 0, lastPage: 1, error: '' })

  useEffect(() => {
    const timer = window.setTimeout(() => { setQuery(search.trim()); setPage(1) }, 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const listParams = new URLSearchParams({ page: String(page) })
  if (query) listParams.set('search', query)
  if (projectStatus) listParams.set('project_status', projectStatus)
  if (status) listParams.set('status', status)
  const key = listParams.toString()

  useEffect(() => {
    let active = true
    void managerRequest<Collection>(`invoices?${key}`).then((response) => {
      if (active) setState({ key, rows: response.data ?? [], total: response.meta?.total ?? response.data?.length ?? 0, lastPage: response.meta?.last_page ?? 1, error: '' })
    }).catch((cause: unknown) => {
      if (active) setState({ key, rows: [], total: 0, lastPage: 1, error: cause instanceof Error ? cause.message : 'Invoice tidak dapat dimuat.' })
    })
    return () => { active = false }
  }, [key, detailId])

  if (detailId) return <ManagerInvoiceDetail id={detailId} onBack={() => setParams({})} />

  if (payments) {
    return (
      <div className="inv-page">
        <button type="button" className="inv-back" onClick={() => setPayments(false)}><Icon name="chevron-left" size={16} aria-hidden="true" /> Kembali ke Invoice</button>
        <ManagerWorkspace section="invoice" />
      </div>
    )
  }

  const loading = state.key !== key
  return (
    <div className="inv-page">
      <section className="inv-card inv-toolbar">
        <label className="inv-search">
          <Icon name="search" size={20} aria-hidden="true" />
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari project atau klien..." aria-label="Cari project atau klien" />
        </label>
        <select className="inv-select" value={projectStatus} onChange={(event) => { setProjectStatus(event.target.value); setPage(1) }} aria-label="Status Project">
          <option value="">Status Project</option>
          {Object.entries(PROJECT_STATUS).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
        </select>
        <select className="inv-select" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }} aria-label="Status Pembayaran">
          <option value="">Status Pembayaran</option>
          {Object.entries(INVOICE_STATUS).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
        </select>
      </section>

      <section className="inv-card inv-table-card">
        <div className="inv-table-scroll">
          <table className="inv-table">
            <thead><tr><th>Nama Project</th><th>Nama Klien</th><th>Paket</th><th>Tanggal Buat</th><th>Status Project</th><th>Status Pembayaran</th><th>Aksi</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={7} className="inv-state">Memuat invoice...</td></tr>
                : state.error ? <tr><td colSpan={7} className="inv-state" role="alert">{state.error}</td></tr>
                  : state.rows.length === 0 ? <tr><td colSpan={7} className="inv-state">{query || status || projectStatus ? 'Tidak ada invoice yang cocok.' : 'Belum ada invoice.'}</td></tr>
                    : state.rows.map((row) => {
                      const project = (row.project ?? {}) as ProjectInfo
                      const client = (row.client ?? {}) as { name?: string }
                      const ps = PROJECT_STATUS[project.status ?? '']
                      const is = INVOICE_STATUS[String(row.status ?? '')]
                      return (
                        <tr key={String(row.id)}>
                          <td title={String(row.invoice_number ?? '')}>{project.name ?? String(row.invoice_number ?? '—')}</td>
                          <td>{client.name ?? '—'}</td>
                          <td>{project.package_name ?? '—'}</td>
                          <td>{formatDate(project.created_at ?? row.issue_date ?? row.created_at)}</td>
                          <td>{ps ? <Badge tone={ps.tone} className="inv-badge">{ps.label}</Badge> : '—'}</td>
                          <td>{is ? <Badge tone={is.tone} className="inv-badge">{is.label}</Badge> : '—'}</td>
                          <td><button type="button" className="inv-link" onClick={() => setParams({ detail: String(row.id) })}>{row.status === 'issued' ? 'Bayar' : 'Lihat Invoice'} <Icon name="arrow-right" size={16} aria-hidden="true" /></button></td>
                        </tr>
                      )
                    })}
            </tbody>
          </table>
        </div>
        <footer className="inv-foot">
          <nav className="inv-pages" aria-label="Halaman invoice">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Halaman sebelumnya"><Icon name="chevron-left" size={16} aria-hidden="true" /></button>
            <span aria-current="page">{page}</span>
            <button type="button" disabled={page >= state.lastPage} onClick={() => setPage(page + 1)} aria-label="Halaman berikutnya"><Icon name="chevron-right" size={16} aria-hidden="true" /></button>
          </nav>
          <button type="button" className="inv-link inv-link--muted" onClick={() => setPayments(true)}>Konfirmasi pembayaran tunai</button>
          <span>{state.rows.length} dari {state.total} invoice</span>
        </footer>
      </section>
    </div>
  )
}
