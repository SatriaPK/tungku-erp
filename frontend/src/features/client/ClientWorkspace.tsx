import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Badge, Button } from '../../components/ui'
import { getApiErrorMessage } from '../../lib/auth-api'
import {
  previewCoupon, type CouponPreview, checkAvailability, getPackages, getBookings, getQuotations, getRooms, holdBooking, offerDate, rupiah,
  type BookingAvailability, type ClientBooking, type Collection, type Quotation,
} from './client-api'
import './client-workspace.css'
import { BookingCalendar } from './BookingCalendar'
import { ClientDashboard, ClientProjectDetail, ClientProjects, ClientTransactions } from './ClientPages'

type View = 'dashboard' | 'booking' | 'penawaran' | 'project' | 'project-detail' | 'transaksi'

function useCollection<T>(fetcher: (page: number) => Promise<Collection<T>>, page = 1) {
  const [data, setData] = useState<T[]>([])
  const [meta, setMeta] = useState<Collection<T>['meta']>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let active = true
    void fetcher(page).then((result) => {
      if (active) { setData(result.data); setMeta(result.meta); setLoading(false) }
    }).catch((failure: unknown) => {
      if (active) { setError(getApiErrorMessage(failure)); setLoading(false) }
    })
    return () => { active = false }
  }, [fetcher, page, version])
  return { data, meta, loading, error, reload: () => { setError(''); setLoading(true); setVersion((current) => current + 1) } }
}

function State({ loading, error, reload, empty, count }: { loading: boolean; error: string; reload: () => void; empty: string; count: number }) {
  if (loading) return <p className="client-workspace-state" role="status">Memuat data…</p>
  if (error) return <div className="client-workspace-state"><p role="alert">{error}</p><Button variant="text" onClick={reload}>Coba lagi</Button></div>
  if (!count) return <p className="client-workspace-state">{empty}</p>
  return null
}

function PageHead({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="client-workspace-head"><div><h1>{title}</h1><p>{description}</p></div>{action}</div>
}

function Pager({ current, last, onChange }: { current: number; last: number; onChange: (next: number) => void }) {
  if (last <= 1) return null
  return <nav className="client-workspace-pager" aria-label="Halaman data"><button disabled={current <= 1} onClick={() => onChange(current - 1)}>Sebelumnya</button><span>{current} / {last}</span><button disabled={current >= last} onClick={() => onChange(current + 1)}>Berikutnya</button></nav>
}

function BookingPage() {
  const [page, setPage] = useState(1)
  const bookings = useCollection(getBookings, page)
  const rooms = useCollection(getRooms)
  const quotes = useCollection(getQuotations)
  const [params] = useSearchParams()
  const [roomId, setRoomId] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [target, setTarget] = useState(params.get('package') ? `package:${params.get('package')}` : '')
  const [couponCode, setCouponCode] = useState('')
  const [coupon, setCoupon] = useState<CouponPreview | null>(null)
  const [couponError, setCouponError] = useState('')
  async function applyCoupon() {
    if (!target || !couponCode.trim() || busy) return
    setBusy(true); setCouponError(''); setCoupon(null)
    const [type, id] = target.split(':')
    try { setCoupon((await previewCoupon(couponCode.trim().toUpperCase(), type === 'package' ? { package_id: Number(id) } : { quotation_id: Number(id) })).data) }
    catch (failure) { setCouponError(getApiErrorMessage(failure)) }
    finally { setBusy(false) }
  }
  const [available, setAvailable] = useState<BookingAvailability | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState(false)
  const packages = useCollection(getPackages)
  const accepted = quotes.data.filter((quote) => quote.status === 'accepted')
  function timestamp(value: string) { return `${value}:00+07:00` }
  async function check(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage(''); setAvailable(null)
    try {
      const result = await checkAvailability(Number(roomId), timestamp(start), timestamp(end))
      setAvailable(result.data)
      setMessage(result.data.available ? 'Slot tersedia. Lanjutkan untuk menahan jadwal sementara.' : (result.data.reason ?? 'Slot tidak tersedia.'))
    } catch (failure) { setError(getApiErrorMessage(failure)) }
    finally { setBusy(false) }
  }
  async function hold() {
    if (!available?.available || !target || busy) return
    const [type, id] = target.split(':')
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await holdBooking(Number(roomId), timestamp(start), timestamp(end), { ...(type === 'package' ? { package_id: Number(id) } : { quotation_id: Number(id) }), ...(coupon ? { coupon_code: coupon.code } : {}) })
      setCreated(true); bookings.reload(); setCalendarVersion((value) => value + 1)
      setMessage(`Jadwal berhasil ditahan${result.data.held_until ? ` sampai ${offerDate(result.data.held_until)}` : ''}. Selesaikan pembayaran melalui invoice agar booking dikonfirmasi.`)
    } catch (failure) { setError(getApiErrorMessage(failure)); setAvailable(null) }
    finally { setBusy(false) }
  }
  const [calendarVersion, setCalendarVersion] = useState(0)
  function pickDay(date: string) {
    setStart(`${date}T10:00`); setEnd(`${date}T12:00`); setAvailable(null); setCreated(false)
    document.getElementById('buat-booking')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const invalidDates = !start || !end || new Date(timestamp(end)).getTime() - new Date(timestamp(start)).getTime() < 60 * 60 * 1000
  return <><BookingCalendar version={calendarVersion} onPickDay={pickDay} />
    <section className="client-workspace-panel client-booking-form" id="buat-booking"><h2>Buat Booking</h2><form onSubmit={check}><label>Paket atau penawaran<select disabled={busy} value={target} required onChange={(event) => { setTarget(event.target.value); setAvailable(null); setCoupon(null); setCouponError(''); setCreated(false) }}><option value="">Pilih paket atau penawaran</option>{packages.data.map((item) => <option key={item.id} value={`package:${item.id}`}>{item.name} · {rupiah(item.price)}</option>)}{accepted.map((item) => <option key={item.id} value={`quotation:${item.id}`}>{item.name} · Disetujui</option>)}</select></label>
      <label>Ruang rekaman<select value={roomId} required onChange={(event) => { setRoomId(event.target.value); setAvailable(null); setCreated(false) }}><option value="">Pilih ruang</option>{rooms.data.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}</select></label>
      <label>Mulai<input type="datetime-local" value={start} required onChange={(event) => { setStart(event.target.value); setAvailable(null); setCreated(false) }} /></label><label>Selesai<input type="datetime-local" value={end} required onChange={(event) => { setEnd(event.target.value); setAvailable(null); setCreated(false) }} /></label>
      <div className="client-coupon-field"><label>Kode kupon (opsional)<input value={couponCode} maxLength={24} placeholder="Masukkan kode kupon" disabled={busy || created} onChange={event => { setCouponCode(event.target.value.toUpperCase()); setCoupon(null); setCouponError('') }} /></label><Button variant="outlined" disabled={busy || created || !target || !couponCode.trim()} onClick={() => void applyCoupon()}>Terapkan Kupon</Button>{coupon && <Button variant="text" disabled={busy || created} onClick={() => { setCoupon(null); setCouponCode('') }}>Hapus Kupon</Button>}{couponError && <p role="alert" className="client-workspace-error">{couponError}</p>}{coupon && <div className="client-coupon-summary" role="status"><p>Kupon <strong>{coupon.code}</strong> berhasil diterapkan.</p><dl><dt>Harga awal</dt><dd>{rupiah(coupon.subtotal)}</dd><dt>Potongan kupon</dt><dd>-{rupiah(coupon.discount)}</dd><dt>Total setelah diskon</dt><dd><strong>{rupiah(coupon.total)}</strong></dd></dl><small>Satu kode berlaku untuk satu booking. Kode tidak dapat digunakan ulang setelah booking berhasil dibuat. Tagihan minimal Rp1.</small></div>}</div>
      <div className="client-booking-actions"><Button type="submit" disabled={busy || invalidDates || !target || !roomId}>Periksa Ketersediaan</Button><Button disabled={busy || !available?.available || created || (!!couponCode.trim() && !coupon)} onClick={() => void hold()}>Tahan Jadwal</Button></div></form>
      {error && <p className="client-workspace-error" role="alert">{error}</p>}{message && <p className={available?.available || created ? 'client-workspace-success' : 'client-workspace-error'} role="status">{message}</p>}{created && <Link className="client-inline-link" to="/client/transaksi">Lihat Transaksi →</Link>}
      {(packages.error || rooms.error || quotes.error) && <p className="client-workspace-error" role="alert">{packages.error || rooms.error || quotes.error}</p>}
    </section>
    <section className="client-workspace-panel"><header><h2>Booking Saya</h2></header><State loading={bookings.loading} error={bookings.error} reload={bookings.reload} empty="Belum ada booking." count={bookings.data.length} /><div className="client-record-grid">{bookings.data.map((booking: ClientBooking) => <article key={booking.id}><div><h3>{booking.room_name}</h3><Badge tone={booking.status === 'confirmed' ? 'success' : 'primary'}>{booking.status_label}</Badge></div><p>{offerDate(booking.start_at)}</p><small>{new Intl.DateTimeFormat('id-ID', { timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(booking.start_at))}–{new Intl.DateTimeFormat('id-ID', { timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(booking.end_at))} WIB</small></article>)}</div><Pager current={page} last={bookings.meta?.last_page ?? 1} onChange={setPage} /></section>
  </>
}

function QuotationsPage() {
  const [page, setPage] = useState(1)
  const quotations = useCollection(getQuotations, page)
  return <><PageHead title="Penawaran Saya" description="Lihat penawaran, tanggapi studio, dan pantau harga yang disepakati." action={<Link className="ts-button" to="/client/packages?buat=1">Buat Penawaran</Link>} />
    <State loading={quotations.loading} error={quotations.error} reload={quotations.reload} empty="Belum ada penawaran. Buat penawaran dari halaman paket." count={quotations.data.length} />
    <div className="client-record-grid">{quotations.data.map((item: Quotation) => <article key={item.id}><div><h3>{item.name}</h3><Badge tone={item.status === 'accepted' ? 'success' : item.status === 'declined' ? 'error' : 'primary'}>{item.status_label}</Badge></div><p>{offerDate(item.created_at)}</p><strong>{rupiah(item.agreed_price ?? item.latest_offer?.price ?? item.auto_price)}</strong><Link to={`/client/packages?penawaran=${item.id}#riwayat-penawaran`}>{item.status === 'awaiting_client' ? 'Tanggapi Penawaran' : 'Lihat Revisi'} →</Link></article>)}</div>
    <Pager current={page} last={quotations.meta?.last_page ?? 1} onChange={setPage} />
  </>
}

export function ClientWorkspace({ view, name = '' }: { view: View; name?: string }) {
  if (view === 'booking') return <BookingPage />
  if (view === 'penawaran') return <QuotationsPage />
  if (view === 'project') return <ClientProjects />
  if (view === 'project-detail') return <ClientProjectDetail />
  if (view === 'transaksi') return <ClientTransactions />
  return <ClientDashboard name={name} />
}
