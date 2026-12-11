import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Badge, Button, PackageCard } from '../../components/ui'
import { getApiErrorMessage } from '../../lib/auth-api'
import { assets, stages } from './assets'
import {
  checkAvailability, getPackages, getPrices, getRooms, holdBooking, previewCoupon, rupiah,
  type BasePrice, type BookingHold, type ClientPackage, type ClientRoom, type CouponPreview, type Stage,
} from './client-api'
import './client-project-create.css'

const FIRST_HOUR = 7
const LAST_HOUR = 22 // jam tutup (slot terakhir 21:00–22:00)
const MAX_SESSION = 12 // batas backend per sesi
const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const badgeIcon = { recording: 'microphone', editing: 'scissors', mixing: 'sliders', mastering: 'activity' } as const
const pad = (value: number) => String(value).padStart(2, '0')

type Step = 'paket' | 'jadwal' | 'detail' | 'pembayaran'
type Slot = { date: string; start: number; hours: number }

/** Tanggal hari ini di Asia/Jakarta sebagai Date UTC tengah malam. */
function jakartaToday(): Date {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000)
const keyOf = (date: Date) => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
const iso = (date: string, hour: number) => `${date}T${pad(hour)}:00:00+07:00`
const shortDate = (date: Date) => `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`

function stageRows(item: ClientPackage, prices: BasePrice[]) {
  return stages.filter((stage) => item[`include_${stage.key}`]).map((stage) => {
    const rate = Number(prices.find((price) => price.stage === stage.key)?.price ?? 0)
    const qty = stage.key === 'recording' ? item.recording_hours : item.track_count
    return { ...stage, qty, rate, total: qty * rate }
  })
}

function Summary({ item, prices, compact = false }: { item: ClientPackage | null; prices: BasePrice[]; compact?: boolean }) {
  if (!item) return <div className="cpc-summary__empty"><p>Belum ada paket yang dipilih.<br />Pilih paket di sebelah kiri.</p></div>
  return <div className="cpc-summary__body">
    <h3>{item.name}</h3>
    <p className="cpc-summary__desc">{item.description || 'Deskripsi tambahan belum disediakan studio.'}</p>
    <p className="cpc-summary__label">Layanan</p>
    <div className="cpc-summary__chips">{stages.filter((stage) => item[`include_${stage.key}`]).map((stage) => <Badge key={stage.key} tone={stage.key} icon={badgeIcon[stage.key]}>{stage.name}</Badge>)}</div>
    {!compact && <>
      <div className="cpc-summary__box">
        {stageRows(item, prices).map((row) => <div key={row.key} className="cpc-summary__row"><div><strong>{row.name}</strong><small>{row.qty} {row.unit} x {rupiah(row.rate)}</small></div><span>{rupiah(row.total)}</span></div>)}
        <div className="cpc-summary__total"><strong>Harga Paket</strong><span>{rupiah(item.price)}</span></div>
      </div>
      <div className="cpc-summary__warn" role="note"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 7v6M12 16.5v.5" strokeLinecap="round" /></svg><p>Harga sudah termasuk pemakaian peralatan (mikrofon, headphone, audio interface) serta fasilitas ruang studio.</p></div>
    </>}
  </div>
}

function Stepper({ step }: { step: Step }) {
  const order: Exclude<Step, 'paket'>[] = ['jadwal', 'detail', 'pembayaran']
  const labels = { jadwal: 'Jadwal Recording', detail: 'Detail Proyek', pembayaran: 'Pembayaran' } as const
  const active = order.indexOf(step as Exclude<Step, 'paket'>)
  return <ol className="cpc-stepper" aria-label="Tahapan pembuatan project">{order.map((key, index) => <li key={key} className={index <= active ? 'is-done' : ''} aria-current={index === active ? 'step' : undefined}>{labels[key]}</li>)}</ol>
}

function PackageStep({ packages, prices, selected, onSelect, onConfirm }: { packages: ClientPackage[]; prices: BasePrice[]; selected: ClientPackage | null; onSelect: (item: ClientPackage) => void; onConfirm: () => void }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Stage | 'all'>('all')
  const [asc, setAsc] = useState(true)
  const count = (stage: Stage | 'all') => packages.filter((item) => stage === 'all' || item[`include_${stage}`]).length
  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('id')
    return packages
      .filter((item) => (filter === 'all' || item[`include_${filter}`]) && (!q || `${item.name} ${item.description ?? ''}`.toLocaleLowerCase('id').includes(q)))
      .sort((a, b) => (asc ? 1 : -1) * a.name.localeCompare(b.name, 'id'))
  }, [packages, query, filter, asc])

  return <div className="cpc-layout">
    <section className="cpc-card cpc-packages" aria-label="Daftar paket">
      <div className="cpc-toolbar">
        <label className="cpc-search"><img src={assets.search} alt="" /><input type="search" placeholder="Cari paket..." aria-label="Cari paket" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <button type="button" className="cpc-sort" aria-label={asc ? 'Urutkan Z ke A' : 'Urutkan A ke Z'} onClick={() => setAsc(!asc)}>{asc ? 'A–Z' : 'Z–A'}</button>
      </div>
      <div className="cpc-filters" role="group" aria-label="Filter layanan">
        {(['all', ...stages.map((stage) => stage.key)] as const).map((key) => <button key={key} type="button" aria-pressed={filter === key} className={filter === key ? 'is-on' : ''} onClick={() => setFilter(key)}>
          {key === 'all' ? 'Semua Paket' : stages.find((stage) => stage.key === key)?.name} ({count(key)})
        </button>)}
      </div>
      <div className="cpc-grid">
        {shown.length === 0 && <p className="cpc-muted">Tidak ada paket yang cocok.</p>}
        {shown.map((item) => <PackageCard key={item.id} name={item.name} description={item.description ?? ''} price={rupiah(item.price)} recordingHours={item.recording_hours} songCount={item.track_count}
          className={`client-package cpc-package${selected?.id === item.id ? ' is-selected' : ''}`} aria-current={selected?.id === item.id ? 'true' : undefined}
          phases={stages.filter((stage) => item[`include_${stage.key}`]).map((stage) => stage.name)}
          phaseIcons={Object.fromEntries(stages.map((stage) => [stage.name, <img key={stage.key} src={stage.icon} alt="" />]))}
          separator={<img src={assets.separator} alt="" />} onSelect={() => onSelect(item)} />)}
      </div>
    </section>
    <aside className="cpc-card cpc-summary" aria-label="Ringkasan paket">
      <h2>Ringkasan Paket</h2>
      <Summary item={selected} prices={prices} />
      <Button className="cpc-confirm" disabled={!selected} onClick={onConfirm}>Konfirmasi</Button>
    </aside>
  </div>
}

function WeekCalendar({ slot, hours, unavailable, onChange }: { slot: Slot | null; hours: number; unavailable: boolean; onChange: (slot: Slot | null) => void }) {
  const today = jakartaToday()
  const [weekStart, setWeekStart] = useState(() => today)
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
  const rows = Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, index) => FIRST_HOUR + index)
  const grid = useRef<HTMLDivElement>(null)
  const [now] = useState(() => Date.now())
  const isPast = (date: string, hour: number) => new Date(iso(date, hour)).getTime() <= now

  function place(date: string, hour: number) {
    if (isPast(date, hour)) return
    onChange({ date, start: hour, hours: Math.max(1, Math.min(hours, LAST_HOUR - hour)) })
  }

  function startResize(event: ReactPointerEvent) {
    if (!slot || !grid.current) return
    event.preventDefault(); event.stopPropagation()
    const rowHeight = grid.current.querySelector<HTMLElement>('.cpc-week__cell')?.offsetHeight ?? 32
    const originY = event.clientY
    const originHours = slot.hours
    const move = (moveEvent: PointerEvent) => {
      const next = Math.round(originHours + (moveEvent.clientY - originY) / rowHeight)
      onChange({ ...slot, hours: Math.max(1, Math.min(next, hours, MAX_SESSION, LAST_HOUR - slot.start)) })
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return <section className="cpc-card cpc-week" aria-label="Tentukan jadwal recording">
    <header className="cpc-week__head"><h2>Tentukan Jadwal Recording</h2>
      <div className="cpc-week__nav">
        <button type="button" aria-label="Minggu sebelumnya" disabled={weekStart.getTime() <= today.getTime()} onClick={() => setWeekStart(addDays(weekStart, -7))}>‹</button>
        <span>{shortDate(days[0])} – {shortDate(days[6])}</span>
        <button type="button" aria-label="Minggu berikutnya" onClick={() => setWeekStart(addDays(weekStart, 7))}>›</button>
      </div>
    </header>
    <div className="cpc-week__scroll">
      <div className="cpc-week__grid" ref={grid} role="grid" aria-label="Kalender mingguan">
        <div className="cpc-week__corner" />
        {days.map((day) => <div key={keyOf(day)} className="cpc-week__day" role="columnheader"><small>{DAY_NAMES[day.getUTCDay()]}</small><strong>{day.getUTCDate()}</strong></div>)}
        {rows.map((hour) => <div key={hour} className="cpc-week__row" role="row">
          <div className="cpc-week__time">{pad(hour)}:00</div>
          {days.map((day) => {
            const date = keyOf(day)
            const past = isPast(date, hour)
            const isStart = slot?.date === date && slot.start === hour
            return <div key={date} role="gridcell" className={`cpc-week__cell${past ? ' is-past' : ''}`}>
              {!past && <button type="button" className="cpc-week__pick" aria-label={`Pilih ${DAY_NAMES[day.getUTCDay()]} ${shortDate(day)} pukul ${pad(hour)}:00`} onClick={() => place(date, hour)} />}
              {isStart && slot && <div className={`cpc-week__block${unavailable ? ' is-unavailable' : ''}`} style={{ height: `calc(${slot.hours * 100}% + ${slot.hours - 1}px)` }}>
                <span>{pad(slot.start)}:00 – {pad(slot.start + slot.hours)}:00</span>
                <button type="button" className="cpc-week__remove" aria-label="Hapus jadwal" onClick={() => onChange(null)}>×</button>
                <button type="button" className="cpc-week__handle" aria-label="Seret untuk mengubah durasi" onPointerDown={startResize} onKeyDown={(event) => {
                  if (event.key === 'ArrowDown') onChange({ ...slot, hours: Math.min(slot.hours + 1, hours, MAX_SESSION, LAST_HOUR - slot.start) })
                  if (event.key === 'ArrowUp') onChange({ ...slot, hours: Math.max(1, slot.hours - 1) })
                }} />
              </div>}
            </div>
          })}
        </div>)}
      </div>
    </div>
  </section>
}

export function ClientProjectCreate() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [packages, setPackages] = useState<ClientPackage[]>([])
  const [prices, setPrices] = useState<BasePrice[]>([])
  const [rooms, setRooms] = useState<ClientRoom[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [step, setStep] = useState<Step>('paket')
  const [selected, setSelected] = useState<ClientPackage | null>(null)
  const [slot, setSlot] = useState<Slot | null>(null)
  const [roomId, setRoomId] = useState(0)
  const [availability, setAvailability] = useState<{ ok: boolean; reason: string } | null>(null)
  const [couponCode, setCouponCode] = useState('')
  const [coupon, setCoupon] = useState<CouponPreview | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [hold, setHold] = useState<BookingHold | null>(null)

  useEffect(() => {
    let active = true
    void Promise.all([getPackages(), getPrices(), getRooms()]).then(([catalog, rates, roomList]) => {
      if (!active) return
      setPackages(catalog.data); setPrices(rates.data)
      const open = roomList.data.filter((room) => room.is_active)
      setRooms(open); setRoomId(open[0]?.id ?? 0)
      const preset = catalog.data.find((item) => String(item.id) === params.get('package'))
      if (preset) { setSelected(preset); setStep(preset.include_recording ? 'jadwal' : 'detail') }
      setLoading(false)
    }).catch((failure: unknown) => { if (active) { setLoadError(getApiErrorMessage(failure)); setLoading(false) } })
    return () => { active = false }
  }, [params])

  // Periksa ketersediaan setiap kali jadwal atau ruang berubah.
  useEffect(() => {
    if (!slot || !roomId) return
    let active = true
    const timer = setTimeout(() => {
      void checkAvailability(roomId, iso(slot.date, slot.start), iso(slot.date, slot.start + slot.hours))
        .then((result) => { if (active) setAvailability({ ok: result.data.available, reason: result.data.reason ?? '' }) })
        .catch((failure: unknown) => { if (active) setAvailability({ ok: false, reason: getApiErrorMessage(failure) }) })
    }, 300)
    return () => { active = false; clearTimeout(timer) }
  }, [slot, roomId])

  const changeSlot = (next: Slot | null) => { setSlot(next); setAvailability(null); setError('') }

  if (loading) return <p className="cpc-muted" role="status">Memuat paket…</p>
  if (loadError) return <div className="cpc-muted"><p role="alert">{loadError}</p><Button variant="text" onClick={() => window.location.reload()}>Coba lagi</Button></div>

  const needsSchedule = !!selected?.include_recording
  const packageHours = selected?.recording_hours ?? 0
  const tooLong = needsSchedule && packageHours > MAX_SESSION

  async function applyCoupon() {
    if (!selected || !couponCode.trim()) return
    setBusy(true); setError(''); setCoupon(null)
    try { setCoupon((await previewCoupon(couponCode.trim().toUpperCase(), { package_id: selected.id })).data) }
    catch (failure) { setError(getApiErrorMessage(failure)) }
    finally { setBusy(false) }
  }

  async function submit() {
    if (!selected || !slot || busy) return
    setBusy(true); setError('')
    try {
      const result = await holdBooking(roomId, iso(slot.date, slot.start), iso(slot.date, slot.start + slot.hours), { package_id: selected.id, ...(coupon ? { coupon_code: coupon.code } : {}) })
      setHold(result.data); setStep('pembayaran')
    } catch (failure) { setError(getApiErrorMessage(failure)); setAvailability(null) }
    finally { setBusy(false) }
  }

  if (step === 'paket') return <div className="cpc">
    <div className="cpc-heading"><h1>Buat Proyek Baru</h1></div>
    <PackageStep packages={packages} prices={prices} selected={selected} onSelect={(item) => { setSelected(item); changeSlot(null); setCoupon(null) }} onConfirm={() => setStep(needsSchedule ? 'jadwal' : 'detail')} />
  </div>

  const roomName = rooms.find((room) => room.id === roomId)?.name ?? '-'
  const slotLabel = slot ? `${new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${slot.date}T00:00:00Z`))}, ${pad(slot.start)}:00 – ${pad(slot.start + slot.hours)}:00 WIB` : '-'

  return <div className="cpc">
    <div className="cpc-heading cpc-heading--steps"><h1>Pengaturan Project</h1><Stepper step={step} /></div>
    {step === 'jadwal' && <div className="cpc-layout">
      <WeekCalendar slot={slot} hours={Math.min(packageHours, MAX_SESSION)} unavailable={availability?.ok === false} onChange={changeSlot} />
      <div className="cpc-side">
        <aside className="cpc-card cpc-summary cpc-summary--compact" aria-label="Ringkasan paket"><h2>Ringkasan Paket</h2><Summary item={selected} prices={prices} compact /><Button variant="text" onClick={() => setStep('paket')}>Ganti paket</Button></aside>
        <aside className="cpc-card cpc-schedule" aria-label="Jadwal recording">
          <h2>Jadwal Recording</h2>
          {rooms.length > 1 && <label className="cpc-field">Ruang studio<select value={roomId} onChange={(event) => { setRoomId(Number(event.target.value)); setAvailability(null) }}>{rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}</select></label>}
          <div className="cpc-field"><span>Durasi diambil</span><div className="cpc-duration"><output>{slot?.hours ?? 0}<small>jam</small></output><span>dari</span><output>{packageHours}<small>jam</small></output></div></div>
          {!slot && <p className="cpc-hint">Klik jam pada kalender untuk memilih sesi. Tarik bagian bawah blok untuk mengubah durasi.</p>}
          {slot && availability === null && <p className="cpc-hint" role="status">Memeriksa ketersediaan…</p>}
          {slot && availability?.ok && <p className="cpc-ok" role="status">Slot tersedia di {roomName}.</p>}
          {slot && availability?.ok === false && <p className="cpc-error" role="alert">{availability.reason || 'Slot tidak tersedia. Pilih jam lain.'}</p>}
          {tooLong && <p className="cpc-hint">Satu sesi maksimal {MAX_SESSION} jam. Sisa jam rekaman dapat dijadwalkan bersama manager setelah project dibuat.</p>}
          {!roomId && <p className="cpc-error" role="alert">Belum ada ruang studio yang aktif.</p>}
          <Button className="cpc-confirm" disabled={!slot || !availability?.ok} onClick={() => setStep('detail')}>Konfirmasi</Button>
        </aside>
      </div>
    </div>}

    {step === 'detail' && <div className="cpc-layout">
      <section className="cpc-card cpc-detail" aria-label="Detail proyek">
        <h2>Detail Proyek</h2>
        <dl className="cpc-dl">
          <div><dt>Paket</dt><dd>{selected?.name}</dd></div>
          <div><dt>Jadwal recording</dt><dd>{slotLabel}</dd></div>
          <div><dt>Ruang studio</dt><dd>{roomName}</dd></div>
          <div><dt>Jumlah lagu</dt><dd>{selected?.track_count} lagu</dd></div>
        </dl>
        {!needsSchedule && <p className="cpc-error" role="alert">Paket tanpa recording belum dapat dibuat dari portal klien. Silakan hubungi manager studio.</p>}
        <div className="cpc-coupon"><label className="cpc-field">Kode kupon (opsional)<input value={couponCode} maxLength={24} placeholder="Masukkan kode kupon" disabled={busy} onChange={(event) => { setCouponCode(event.target.value.toUpperCase()); setCoupon(null) }} /></label><Button variant="outlined" disabled={busy || !couponCode.trim()} onClick={() => void applyCoupon()}>Terapkan</Button></div>
        {error && <p className="cpc-error" role="alert">{error}</p>}
      </section>
      <aside className="cpc-card cpc-summary" aria-label="Ringkasan pembayaran">
        <h2>Ringkasan Pembayaran</h2>
        <div className="cpc-summary__box">
          <div className="cpc-summary__row"><strong>Harga paket</strong><span>{rupiah(selected?.price ?? 0)}</span></div>
          {coupon && <div className="cpc-summary__row"><strong>Kupon {coupon.code}</strong><span>-{rupiah(coupon.discount)}</span></div>}
          <div className="cpc-summary__total"><strong>Total</strong><span>{rupiah(coupon?.total ?? selected?.price ?? 0)}</span></div>
        </div>
        <p className="cpc-hint">Jadwal ditahan sementara setelah konfirmasi. Selesaikan pembayaran sebelum batas waktu agar jadwal tidak dilepas.</p>
        <div className="cpc-actions"><Button variant="text" onClick={() => setStep(needsSchedule ? 'jadwal' : 'paket')}>Kembali</Button><Button disabled={busy || !needsSchedule || !slot || (!!couponCode.trim() && !coupon)} onClick={() => void submit()}>{busy ? 'Memproses…' : 'Konfirmasi & Bayar'}</Button></div>
      </aside>
    </div>}

    {step === 'pembayaran' && hold && <section className="cpc-card cpc-done" aria-live="polite">
      <h2>Jadwal berhasil ditahan</h2>
      <p>{selected?.name} · {slotLabel}</p>
      {hold.held_until && <p>Selesaikan pembayaran sebelum <strong>{new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(hold.held_until))} WIB</strong>. Jika lewat, jadwal dilepas dan project tidak dibuat.</p>}
      <div className="cpc-actions"><Button onClick={() => navigate('/client/transaksi')}>Bayar Sekarang</Button><Link className="cpc-link" to="/client/booking">Lihat Jadwal Booking</Link></div>
    </section>}
  </div>
}
