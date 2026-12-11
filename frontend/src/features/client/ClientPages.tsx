import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Badge, Button, Icon, PackageCard, type IconName } from '../../components/ui'
import { getApiErrorMessage } from '../../lib/auth-api'
import { assets, stages } from './assets'
import studioPhoto from '../../assets/client/studio-session.png'
import {
  downloadInvoicePdf, getBookings, getDelivery, getInvoice, getInvoices, getPackages, getProjects, initiateInvoicePayment, rupiah,
  type ClientBooking, type ClientInvoice, type ClientPackage, type ClientProject, type Delivery,
} from './client-api'
import './client-pages.css'

const STAGE_LABEL: Record<string, string> = { recording: 'Recording', editing: 'Editing', mixing: 'Mixing', mastering: 'Mastering' }
const longDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
const shortDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })
const fmt = (value: string | null | undefined, f = longDate) => { if (!value) return '—'; const d = new Date(value); return Number.isNaN(d.getTime()) ? value : f.format(d) }

type Group = 'active' | 'done' | 'pending'
function projectGroup(project: ClientProject): Group {
  if (project.status === 'completed') return 'done'
  if (project.status === 'pending_payment' || project.status === 'awaiting_assignment' || project.status === 'cancelled') return 'pending'
  return 'active'
}
function progress(project: ClientProject) {
  if (project.status === 'completed') return 100
  const total = project.stages.length
  return total ? Math.round(project.stages.filter((s) => s.status === 'completed').length / total * 100) : 0
}
function currentStage(project: ClientProject) {
  if (project.status === 'completed') return 'Project selesai'
  if (project.status === 'pending_payment') return 'Menunggu pembayaran DP'
  if (project.status === 'awaiting_assignment') return 'Menunggu penugasan tim'
  if (project.status === 'awaiting_final_payment') return 'Menunggu pelunasan'
  const stage = project.stages.find((s) => s.status !== 'completed')
  return stage ? STAGE_LABEL[stage.stage] ?? stage.stage : project.status_label
}

/** Muat semua halaman koleksi klien (dibatasi agar tetap ringan). */
function useAll<T>(fetcher: (page: number) => Promise<{ data: T[]; meta?: { last_page: number } }>, version = 0) {
  const [state, setState] = useState<{ version: number; data: T[]; error: string } | null>(null)
  useEffect(() => {
    let active = true
    void (async () => {
      const first = await fetcher(1)
      const pages = Math.min(first.meta?.last_page ?? 1, 5)
      const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => fetcher(i + 2)))
      return [first, ...rest].flatMap((r) => r.data)
    })().then((data) => { if (active) setState({ version, data, error: '' }) })
      .catch((failure: unknown) => { if (active) setState({ version, data: [], error: getApiErrorMessage(failure) }) })
    return () => { active = false }
  }, [fetcher, version])
  return { data: state?.data ?? [], error: state?.error ?? '', loading: state?.version !== version }
}

function Stat({ label, value, icon, tone }: { label: string; value: string | number; icon: IconName; tone: string }) {
  return <article className="cp-stat"><div><span>{label}</span><strong>{value}</strong></div><span className={`cp-stat__icon cp-stat__icon--${tone}`}><Icon name={icon} size={22} aria-hidden="true" /></span></article>
}

function unpaidTotal(invoices: ClientInvoice[]) {
  return invoices.filter((i) => i.status === 'issued').reduce((sum, i) => sum + Number(i.total), 0)
}

/* ------------------------------ Dashboard ------------------------------ */

export function ClientDashboard({ name }: { name: string }) {
  const projects = useAll(getProjects)
  const invoices = useAll(getInvoices)
  const [packages, setPackages] = useState<ClientPackage[]>([])
  const navigate = useNavigate()
  useEffect(() => { void getPackages().then((r) => setPackages(r.data)).catch(() => undefined) }, [])
  const list = projects.data
  const featured = list.filter((p) => p.status !== 'cancelled').slice(0, 3)
  const firstName = name.split(' ')[0]
  return (
    <div className="cp-page">
      <h1 className="cp-hello">Halo {firstName}!<br />Selamat Datang di <span>Tungku Studio</span></h1>
      <div className="cp-stats cp-stats--4">
        <Stat label="Total Project Anda" value={projects.loading ? '…' : list.length} icon="folder" tone="red" />
        <Stat label="Project Dalam Pengerjaan" value={projects.loading ? '…' : list.filter((p) => projectGroup(p) === 'active').length} icon="sliders" tone="green" />
        <Stat label="Project Selesai" value={projects.loading ? '…' : list.filter((p) => p.status === 'completed').length} icon="inventory" tone="orange" />
        <Stat label="Total Pembayaran Belum Lunas" value={invoices.loading ? '…' : rupiah(unpaidTotal(invoices.data))} icon="file" tone="pink" />
      </div>

      {projects.error ? <p className="cp-state" role="alert">{projects.error}</p> : projects.loading ? <p className="cp-state" role="status">Memuat project…</p> : featured.length === 0 ? (
        <div className="cp-empty-hero" style={{ backgroundImage: `linear-gradient(rgb(0 0 0 / 62%), rgb(0 0 0 / 62%)), url(${studioPhoto})` }}>
          <h2>Belum ada project</h2><p>Pilih paket di bawah untuk memulai produksi pertamamu.</p>
          <Button onClick={() => navigate('/client/buat-proyek')}>Buat Proyek</Button>
        </div>
      ) : (
        <div className={`cp-featured${featured.length === 1 ? ' is-single' : ''}`}>
          {featured.map((p, i) => <ProjectHero key={p.id} project={p} large={i === 0} />)}
        </div>
      )}

      <section className="cp-section">
        <header className="cp-section__head"><h2>Paket Tersedia</h2><Link to="/client/packages">Lihat lainnya</Link></header>
        <div className="cp-packages">
          {packages.slice(0, 4).map((item) => (
            <PackageCard key={item.id} name={item.name} description={item.description ?? ''} price={rupiah(item.price)} recordingHours={item.recording_hours} songCount={item.track_count}
              phases={stages.filter((s) => item[`include_${s.key}`]).map((s) => s.name)}
              phaseIcons={Object.fromEntries(stages.map((s) => [s.name, <img key={s.key} src={s.icon} alt="" />]))}
              menuIcon={<img src={assets.more} alt="" />} separator={<img src={assets.separator} alt="" />}
              onSelect={() => navigate(`/client/buat-proyek?package=${item.id}`)} onMenuClick={() => navigate(`/client/buat-proyek?package=${item.id}`)} />
          ))}
        </div>
      </section>
    </div>
  )
}

function ProjectHero({ project, large }: { project: ClientProject; large: boolean }) {
  const navigate = useNavigate()
  const pct = progress(project)
  const tracks = project.stages
  const shown = large ? tracks.slice(0, 5) : tracks.slice(0, 1)
  const extra = tracks.length - shown.length
  return (
    <article className={`cp-hero${large ? ' cp-hero--large' : ''}`} style={{ backgroundImage: `linear-gradient(rgb(20 14 13 / 70%), rgb(20 14 13 / 78%)), url(${studioPhoto})` }}>
      <header>
        <div><h3>{project.name}</h3><p>{fmt(project.created_at)}</p></div>
        <span className={`cp-chip cp-chip--${project.status === 'completed' ? 'done' : 'stage'}`}>{project.status === 'completed' ? 'Selesai' : currentStage(project)}</span>
      </header>
      <div className="cp-hero__foot">
        <div className="cp-hero__bar" aria-label={`Progress ${pct}%`}><span style={{ width: `${pct}%` }} /></div>
        <div className="cp-hero__tracks">
          {shown.map((s, i) => <div key={s.stage}><span>Tahap {i + 1}</span><strong>{STAGE_LABEL[s.stage] ?? s.stage}</strong></div>)}
          {extra > 0 && <div className="cp-hero__more">+{extra}</div>}
          <Button className="cp-hero__btn" onClick={() => navigate(`/client/project/${project.id}`)}>Lihat Progress</Button>
        </div>
      </div>
    </article>
  )
}

/* ------------------------------ Project Saya ------------------------------ */

export function ClientProjects() {
  const { data, error, loading } = useAll(getProjects)
  const bookings = useAll(getBookings)
  const [filter, setFilter] = useState<'all' | Group>('all')
  const navigate = useNavigate()
  const count = (g: Group) => data.filter((p) => projectGroup(p) === g).length
  const shown = data.filter((p) => filter === 'all' || projectGroup(p) === filter)
  const sessionOf = (p: ClientProject) => bookings.data.find((b) => b.status !== 'cancelled' && new Date(b.start_at).getTime() >= new Date(p.created_at).getTime() - 7 * 86_400_000)
  return (
    <div className="cp-page">
      <div className="cp-head"><h1>Project Saya</h1><p>Pantau status dan progres setiap project recording Anda.</p></div>
      <div className="cp-sum">
        <article className="cp-sum__card cp-sum__card--active"><span className="cp-sum__icon"><Icon name="microphone" size={20} aria-hidden="true" /></span><div><span>Aktif</span><strong>{loading ? '…' : count('active')}</strong><small>Sedang berjalan</small></div></article>
        <article className="cp-sum__card cp-sum__card--done"><span className="cp-sum__icon"><Icon name="check" size={20} aria-hidden="true" /></span><div><span>Selesai</span><strong>{loading ? '…' : count('done')}</strong><small>Sudah rampung dan diserahkan</small></div></article>
        <article className="cp-sum__card cp-sum__card--pending"><span className="cp-sum__icon"><Icon name="clock" size={20} aria-hidden="true" /></span><div><span>Pending</span><strong>{loading ? '…' : count('pending')}</strong><small>Menunggu pembayaran atau konfirmasi</small></div></article>
      </div>
      <div className="cp-pills" role="group" aria-label="Filter project">
        {([['all', 'Semua'], ['active', 'Aktif'], ['done', 'Selesai'], ['pending', 'Pending']] as const).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={filter === value} className={filter === value ? 'is-active' : ''} onClick={() => setFilter(value)}>{label}</button>
        ))}
      </div>
      {error ? <p className="cp-state" role="alert">{error}</p> : loading ? <p className="cp-state" role="status">Memuat project…</p> : shown.length === 0 ? (
        <p className="cp-state">{data.length === 0 ? 'Belum ada project. Project dibuat setelah booking dan pembayaran awal.' : 'Tidak ada project pada filter ini.'}</p>
      ) : (
        <div className="cp-grid">
          {shown.map((p) => {
            const g = projectGroup(p)
            const pct = progress(p)
            const session = sessionOf(p)
            return (
              <button type="button" key={p.id} className={`cp-pcard cp-pcard--${g}`} onClick={() => navigate(`/client/project/${p.id}`)}>
                <div className="cp-pcard__top"><div><h3>{p.name}</h3><p>{p.package_name ?? 'Paket Kustom'}</p></div><span className={`cp-tag cp-tag--${g}`}>{g === 'active' ? 'Aktif' : g === 'done' ? 'Selesai' : 'Pending'}</span></div>
                <p className="cp-pcard__when"><Icon name="clock" size={14} aria-hidden="true" /> {g === 'done' ? `${fmt(p.completed_at ?? p.created_at)} • Project Completed` : session ? `${fmt(session.start_at)} • ${timeRange(session)}` : `Dibuat ${fmt(p.created_at)}`}</p>
                <span className="cp-pcard__label">{g === 'done' ? 'Status akhir' : 'Tahap saat ini'}</span>
                <strong className="cp-pcard__stage">{currentStage(p)}</strong>
                <div className="cp-pcard__progress"><span>Progress</span><em>{pct}%</em></div>
                <div className="cp-bar"><span style={{ width: `${pct}%` }} /></div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

const timeFmt = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
function timeRange(b: ClientBooking) { return `${timeFmt.format(new Date(b.start_at))} - ${timeFmt.format(new Date(b.end_at))} WIB` }

/* ------------------------------ Detail Project ------------------------------ */

export function ClientProjectDetail() {
  const { id } = useParams()
  const [loadedAt] = useState(() => Date.now())
  const navigate = useNavigate()
  const projects = useAll(getProjects)
  const invoices = useAll(getInvoices)
  const bookings = useAll(getBookings)
  const [delivery, setDelivery] = useState<Delivery[] | null>(null)
  const [payError, setPayError] = useState('')
  const [paying, setPaying] = useState(false)
  const project = projects.data.find((p) => String(p.id) === id)
  useEffect(() => {
    if (project?.status !== 'completed') return
    void getDelivery(project.id).then((r) => setDelivery(r.data)).catch(() => setDelivery([]))
  }, [project?.id, project?.status])

  if (projects.loading) return <div className="cp-page"><p className="cp-state" role="status">Memuat project…</p></div>
  if (projects.error || !project) return <div className="cp-page"><Link className="cp-back" to="/client/project"><Icon name="chevron-left" size={16} aria-hidden="true" /> Kembali ke Project Saya</Link><p className="cp-state" role="alert">{projects.error || 'Project tidak ditemukan.'}</p></div>

  const g = projectGroup(project)
  const pct = progress(project)
  const projectInvoices = invoices.data.filter((i) => i.project?.id === project.id)
  const paid = projectInvoices.filter((i) => i.status === 'paid').reduce((s, i) => s + Number(i.total), 0)
  const openInvoice = projectInvoices.find((i) => i.status === 'issued')
  const remaining = Math.max(0, Number(project.price) - paid)
  const sessions = bookings.data.filter((b) => b.status !== 'cancelled').sort((a, b) => a.start_at.localeCompare(b.start_at))
  const nowRef = loadedAt
  const upcoming = sessions.filter((b) => new Date(b.end_at).getTime() >= nowRef).slice(0, 3)
  const past = sessions.filter((b) => new Date(b.end_at).getTime() < nowRef).slice(-3).reverse()
  const activeIndex = project.stages.findIndex((s) => s.status !== 'completed')

  async function pay() {
    if (!openInvoice) return
    setPaying(true); setPayError('')
    try {
      const detail = await getInvoice(openInvoice.id) as { data: { payment?: { status?: string; payment_url: string | null } } }
      const existing = detail.data.payment
      const url = existing?.payment_url && (!existing.status || existing.status === 'pending') ? existing.payment_url : (await initiateInvoicePayment(openInvoice.id, 'xendit')).data.payment_url
      if (url) window.location.assign(url)
      else setPayError('Tautan pembayaran belum tersedia. Coba lagi dari halaman Transaksi.')
    } catch (failure) { setPayError(getApiErrorMessage(failure)) }
    finally { setPaying(false) }
  }

  return (
    <div className="cp-page cp-detail">
      <Link className="cp-back" to="/client/project"><Icon name="chevron-left" size={16} aria-hidden="true" /> Kembali ke Project Saya</Link>
      <div className="cp-detail__head">
        <div><h1>{project.name} <span className={`cp-tag cp-tag--${g}`}>{g === 'active' ? 'Aktif' : g === 'done' ? 'Selesai' : 'Pending'}</span></h1><p>{project.package_name ?? 'Paket Kustom'} • <strong>#{project.code}</strong></p></div>
        <div className="cp-detail__actions"><Button onClick={() => navigate('/client/transaksi')}>Lihat Invoice</Button></div>
      </div>

      <section className="cp-box">
        <div className="cp-pcard__progress cp-pcard__progress--lg"><span>Progress Keseluruhan</span><em>{pct}%</em></div>
        <div className="cp-bar cp-bar--lg"><span style={{ width: `${pct}%` }} /></div>
        <div className="cp-detail__now"><div><span>Tahap saat ini</span><strong>{currentStage(project)}</strong></div><div><span>Status project</span><strong>{project.status_label}</strong></div></div>
      </section>

      <div className="cp-info">
        <div><span>Tanggal mulai</span><p><Icon name="clock" size={14} aria-hidden="true" /> {fmt(project.created_at)}</p></div>
        <div><span>{project.completed_at ? 'Tanggal selesai' : 'Jadwal sesi berikutnya'}</span><p><Icon name="calendar" size={14} aria-hidden="true" /> {project.completed_at ? fmt(project.completed_at) : upcoming[0] ? fmt(upcoming[0].start_at) : 'Belum dijadwalkan'}</p></div>
        <div><span>Paket</span><p><Icon name="package" size={14} aria-hidden="true" /> {project.package_name ?? 'Paket Kustom'}</p></div>
        <div><span>Lokasi studio</span><p><Icon name="microphone" size={14} aria-hidden="true" /> {upcoming[0]?.room_name ?? past[0]?.room_name ?? 'Tungku Studio'}</p></div>
      </div>

      <section className="cp-box">
        <h2 className="cp-box__title">Timeline Tahapan Project</h2>
        <ol className="cp-timeline">
          {project.stages.map((s, i) => {
            const state = s.status === 'completed' ? 'done' : i === activeIndex && g === 'active' ? 'active' : 'todo'
            return (
              <li key={s.stage} className={`is-${state}`}>
                <span className="cp-timeline__dot">{state === 'done' ? <Icon name="check" size={14} aria-hidden="true" /> : state === 'active' ? <span className="cp-timeline__play" /> : String(i + 1).padStart(2, '0')}</span>
                <strong>{STAGE_LABEL[s.stage] ?? s.stage}</strong>
                <small>{state === 'done' ? 'Selesai' : state === 'active' ? 'Sedang Berjalan' : 'Belum'}</small>
              </li>
            )
          })}
        </ol>
      </section>

      <div className="cp-detail__cols">
        <div className="cp-detail__col">
          <section className="cp-panel">
            <h2>Jadwal Sesi Mendatang</h2>
            {upcoming.length === 0 ? <p className="cp-panel__empty">Belum ada sesi yang dijadwalkan.</p> : upcoming.map((b) => {
              const d = new Date(b.start_at)
              return (
                <div key={b.id} className="cp-session">
                  <span className="cp-session__date"><small>{new Intl.DateTimeFormat('id-ID', { month: 'short', timeZone: 'Asia/Jakarta' }).format(d).toUpperCase()}</small><strong>{new Intl.DateTimeFormat('id-ID', { day: 'numeric', timeZone: 'Asia/Jakarta' }).format(d)}</strong></span>
                  <div><strong>Sesi Rekaman</strong><small>{timeRange(b)} • {b.room_name}</small></div>
                  <span className={`cp-tag cp-tag--${b.status === 'confirmed' ? 'done' : 'pending'}`}>{b.status === 'confirmed' ? 'Terkonfirmasi' : 'Menunggu'}</span>
                </div>
              )
            })}
          </section>
          <section className="cp-panel">
            <h2>Riwayat Sesi Selesai</h2>
            {past.length === 0 ? <p className="cp-panel__empty">Belum ada sesi yang selesai.</p> : past.map((b) => <div key={b.id} className="cp-row"><span>{fmt(b.start_at, shortDate)} - {b.room_name}</span><span>Selesai</span></div>)}
          </section>
        </div>
        <div className="cp-detail__col">
          <section className="cp-panel">
            <h2>Ringkasan Pembayaran</h2>
            <div className="cp-row"><span>Total Nilai Project</span><strong>{rupiah(project.price)}</strong></div>
            <div className="cp-row"><span>Sudah Dibayar</span><span>{rupiah(paid)}</span></div>
            <div className="cp-row cp-row--total"><strong>Sisa Tagihan</strong><strong className="cp-red">{rupiah(remaining)}</strong></div>
            {remaining > 0 && !openInvoice && <p className="cp-warn"><Icon name="clock" size={14} aria-hidden="true" /> Pelunasan ditagih otomatis setelah tahap produksi selesai.</p>}
            {payError && <p className="cp-error" role="alert">{payError}</p>}
            {openInvoice && <button type="button" className="cp-pay" disabled={paying} onClick={() => void pay()}>{paying ? 'Membuka pembayaran…' : `Bayar Tagihan ${rupiah(openInvoice.total)}`}</button>}
          </section>
          {project.status === 'completed' && (
            <section className="cp-panel">
              <h2>Hasil Akhir</h2>
              {delivery === null ? <p className="cp-panel__empty">Memuat hasil…</p> : delivery.length === 0 ? <p className="cp-panel__empty">Hasil akhir tersedia setelah pelunasan terverifikasi.</p>
                : delivery.map((d) => <div key={`${d.track_id}-${d.version}`} className="cp-row"><span>{d.track_title} · v{d.version}</span>{d.result_url ? <a href={d.result_url} target="_blank" rel="noopener noreferrer">Buka <Icon name="download" size={14} aria-hidden="true" /></a> : <span>—</span>}</div>)}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

/* ------------------------------ Transaksi ------------------------------ */

type InvoiceDetail = ClientInvoice & { payment?: { status?: string; status_label: string; payment_url: string | null; provider_label: string }; items?: { id: number; description: string; total: number }[] }

export function ClientTransactions() {
  const [version, setVersion] = useState(0)
  const { data, error, loading } = useAll(getInvoices, version)
  const [detail, setDetail] = useState<InvoiceDetail | null>(null)
  const [detailError, setDetailError] = useState('')
  const [busy, setBusy] = useState(false)
  const paymentReturn = new URLSearchParams(window.location.search).get('payment')
  const processing = data.filter((i) => i.status === 'issued').length
  async function show(id: number) {
    setBusy(true); setDetailError('')
    try { setDetail((await getInvoice(id)).data as InvoiceDetail) } catch (failure) { setDetailError(getApiErrorMessage(failure)) } finally { setBusy(false) }
  }
  async function download(id: number, number: string) {
    setDetailError('')
    try { await downloadInvoicePdf(id, number) } catch (failure) { setDetailError(getApiErrorMessage(failure)) }
  }
  async function pay(id: number) {
    setBusy(true); setDetailError('')
    try { const r = await initiateInvoicePayment(id, 'xendit'); if (r.data.payment_url) window.location.assign(r.data.payment_url); else setVersion((v) => v + 1) }
    catch (failure) { setDetailError(getApiErrorMessage(failure)) } finally { setBusy(false) }
  }
  const tone = (s: string, overdue: boolean) => s === 'paid' ? 'success' : s === 'cancelled' || s === 'refunded' || overdue ? 'error' : s === 'draft' ? 'neutral' : 'warning'
  return (
    <div className="cp-page cp-page--transactions">
      <div className="cp-head"><h1>Transaksi Saya</h1><p>Lihat invoice, jumlah tagihan, dan status pembayaran terbaru dari studio.</p></div>
      {paymentReturn === 'success' && <p role="status" className="cp-ok">Pembayaran diterima. Status invoice diperbarui otomatis dalam beberapa saat.</p>}
      {paymentReturn === 'failed' && <p role="alert" className="cp-error">Pembayaran belum berhasil. Silakan buka invoice dan coba lagi.</p>}
      <div className="cp-stats cp-stats--5">
        <Stat label="Total Invoice" value={loading ? '…' : data.length} icon="folder" tone="red" />
        <Stat label="Diproses" value={loading ? '…' : processing} icon="sliders" tone="green" />
        <Stat label="Selesai" value={loading ? '…' : data.filter((i) => i.status === 'paid').length} icon="inventory" tone="orange" />
        <Stat label="Dibatalkan" value={loading ? '…' : data.filter((i) => i.status === 'cancelled' || i.status === 'refunded').length} icon="file" tone="pink" />
        <Stat label="Nominal Belum Selesai" value={loading ? '…' : rupiah(unpaidTotal(data))} icon="file" tone="pink" />
      </div>
      <section className="cp-table-card">
        <div className="cp-table-scroll">
          <table className="cp-table">
            <thead><tr><th>No. Invoice</th><th>Project</th><th>Terbit</th><th>Jatuh tempo</th><th>Total</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={7} className="cp-state">Memuat invoice…</td></tr>
                : error ? <tr><td colSpan={7} className="cp-state" role="alert">{error}</td></tr>
                  : data.length === 0 ? <tr><td colSpan={7} className="cp-state">Belum ada invoice. Tagihan muncul setelah booking dibuat.</td></tr>
                    : data.map((i) => (
                      <tr key={i.id}>
                        <td>{i.invoice_number}</td><td>{i.project?.name ?? 'Booking Rekaman'}</td>
                        <td>{fmt(i.issue_date, shortDate)}</td><td>{fmt(i.due_date, shortDate)}</td><td>{rupiah(i.total)}</td>
                        <td><Badge tone={tone(i.status, i.is_overdue)} className="cp-badge">{i.is_overdue && i.status === 'issued' ? 'Lewat jatuh tempo' : i.status_label}</Badge></td>
                        <td className="cp-actions"><button type="button" onClick={() => void show(i.id)}>Lihat Rincian</button>{i.status !== 'draft' && <button type="button" onClick={() => void download(i.id, i.invoice_number)}>Unduh PDF</button>}</td>
                      </tr>
                    ))}
            </tbody>
          </table>
        </div>
        <p className="cp-count">{data.length} invoice</p>
      </section>
      {detailError && !detail && <p className="cp-error" role="alert">{detailError}</p>}
      {detail && (
        <div className="cp-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setDetail(null) }}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label={`Rincian ${detail.invoice_number}`}>
            <header><h2>Rincian Invoice</h2><button type="button" onClick={() => setDetail(null)} aria-label="Tutup">×</button></header>
            <div className="cp-modal__hero"><div><strong>{detail.invoice_number}</strong><small>{detail.project?.name ?? 'Booking Rekaman'}</small></div><Badge tone={tone(detail.status, detail.is_overdue)} className="cp-badge">{detail.status_label}</Badge></div>
            {detail.items?.map((item) => <div key={item.id} className="cp-row"><span>{item.description}</span><span>{rupiah(item.total)}</span></div>)}
            {detail.coupon && <div className="cp-row"><span>Kupon {detail.coupon.code}</span><span className="cp-green">-{rupiah(detail.coupon.discount)}</span></div>}
            <div className="cp-row cp-row--total"><strong>Total</strong><strong className="cp-red">{rupiah(detail.total)}</strong></div>
            {detail.payment && <p className="cp-muted">Status pembayaran: {detail.payment.status_label} · {detail.payment.provider_label}</p>}
            {detailError && <p className="cp-error" role="alert">{detailError}</p>}
            <footer>
              {detail.status !== 'draft' && <Button variant="outlined" onClick={() => void download(detail.id, detail.invoice_number)}>Unduh PDF</Button>}
              {detail.status === 'issued' && (detail.payment?.payment_url && (!detail.payment.status || detail.payment.status === 'pending')
                ? <a className="ts-button ts-button--filled" href={detail.payment.payment_url}>Buka Pembayaran</a>
                : <Button disabled={busy} onClick={() => void pay(detail.id)}>Bayar Sekarang</Button>)}
            </footer>
          </div>
        </div>
      )}
    </div>
  )
}
