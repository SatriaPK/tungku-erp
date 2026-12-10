import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../../components/ui'
import { getBookings, type ClientBooking } from './client-api'
import './booking-calendar.css'

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const DAYS = ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU', 'MINGGU']
const time = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' })
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' })
const dayNum = new Intl.DateTimeFormat('id-ID', { day: '2-digit', timeZone: 'Asia/Jakarta' })
const monShort = new Intl.DateTimeFormat('id-ID', { month: 'short', timeZone: 'Asia/Jakarta' })
const longDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
const label = (booking: ClientBooking) => booking.project_name || booking.package_name || booking.room_name
const pad = (value: number) => String(value).padStart(2, '0')

export function BookingCalendar({ version, onPickDay }: { version: number; onPickDay: (date: string) => void }) {
  const [cursor, setCursor] = useState(() => { const now = new Date(); return { year: now.getFullYear(), month: now.getMonth() } })
  const [state, setState] = useState<{ key: number; items: ClientBooking[] }>({ key: -1, items: [] })
  const [expanded, setExpanded] = useState<string | null>(null)
  const [loadedAt] = useState(() => Date.now())
  const [detail, setDetail] = useState<ClientBooking | null>(null)

  useEffect(() => {
    let active = true
    void (async () => {
      const items: ClientBooking[] = []
      let page = 1
      let last: number
      do {
        const result = await getBookings(page)
        items.push(...result.data)
        last = result.meta?.last_page ?? 1
        page += 1
      } while (page <= last && page <= 10)
      if (active) setState({ key: version, items })
    })().catch(() => { if (active) setState({ key: version, items: [] }) })
    return () => { active = false }
  }, [version])

  const byDay = useMemo(() => {
    const map = new Map<string, ClientBooking[]>()
    for (const booking of state.items) {
      if (booking.status === 'cancelled') continue
      const key = dayKey.format(new Date(booking.start_at))
      map.set(key, [...(map.get(key) ?? []), booking])
    }
    for (const list of map.values()) list.sort((a, b) => a.start_at.localeCompare(b.start_at))
    return map
  }, [state.items])

  const cells = useMemo(() => {
    const first = new Date(cursor.year, cursor.month, 1)
    const offset = (first.getDay() + 6) % 7
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(cursor.year, cursor.month, 1 - offset + index)
      return { date, key: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`, inMonth: date.getMonth() === cursor.month }
    })
  }, [cursor])

  const todayKey = dayKey.format(new Date())
  const upcoming = useMemo(() => {
    return state.items.filter((booking) => booking.status !== 'cancelled' && new Date(booking.end_at).getTime() >= loadedAt)
      .sort((a, b) => a.start_at.localeCompare(b.start_at)).slice(0, 8)
  }, [state.items, loadedAt])
  const move = (delta: number) => setCursor(({ year, month }) => { const next = new Date(year, month + delta, 1); return { year: next.getFullYear(), month: next.getMonth() } })
  const loading = state.key !== version

  return (
    <section className="bcal" aria-label="Kalender booking">
      <header className="bcal__head">
        <button type="button" className="bcal__arrow" aria-label="Bulan sebelumnya" onClick={() => move(-1)}><Icon name="chevron-left" size={18} /></button>
        <h2 className="bcal__title">{MONTHS[cursor.month]} <span>{cursor.year}</span></h2>
        <button type="button" className="bcal__arrow" aria-label="Bulan berikutnya" onClick={() => move(1)}><Icon name="chevron-right" size={18} /></button>
        {loading && <small className="bcal__loading" role="status">Memuat…</small>}
      </header>
      <div className="bcal__body">
      <div className="bcal__grid" role="grid">
        {DAYS.map((day) => <div key={day} className="bcal__dow" role="columnheader">{day}</div>)}
        {cells.map(({ date, key, inMonth }) => {
          const items = byDay.get(key) ?? []
          const open = expanded === key
          const shown = open ? items : items.slice(0, 2)
          const isToday = key === todayKey
          return (
            <div key={key} role="gridcell" className={`bcal__cell${inMonth ? '' : ' bcal__cell--muted'}`}>
              <button type="button" className={`bcal__date${isToday ? ' bcal__date--today' : ''}`} aria-label={`Booking tanggal ${date.getDate()} ${MONTHS[date.getMonth()]}`} onClick={() => onPickDay(key)}>{date.getDate()}</button>
              {shown.map((booking) => {
                return (
                  <button type="button" key={booking.id} className={`bcal__event${isToday ? ' bcal__event--active' : ''}`} title={`${label(booking)} · ${booking.status_label}`} onClick={() => setDetail(booking)}>
                    <span>{label(booking)}</span>
                    <time>{time.format(new Date(booking.start_at))} - {time.format(new Date(booking.end_at))}</time>
                  </button>
                )
              })}
              {items.length > 2 && !open && <button type="button" className="bcal__more" onClick={() => setExpanded(key)}>+{items.length - 2}</button>}
            </div>
          )
        })}
      </div>
      <aside className="bcal__agenda" aria-label="Agenda">
        <h3>Agenda</h3>
        <p>Booking mendatang</p>
        {upcoming.length === 0 && <small className="bcal__empty">{loading ? 'Memuat…' : 'Belum ada booking mendatang.'}</small>}
        <ul>{upcoming.map((booking) => {
          const start = new Date(booking.start_at)
          return <li key={booking.id}><button type="button" onClick={() => setDetail(booking)}>
            <span className="bcal__tile"><strong>{dayNum.format(start)}</strong><small>{monShort.format(start).toUpperCase().replace('.', '')}</small></span>
            <span className="bcal__agenda-text"><strong>{label(booking)}</strong><small>{time.format(start)} - {time.format(new Date(booking.end_at))}</small></span>
            {dayKey.format(start) === todayKey && <span className="bcal__today-badge">Hari ini</span>}
          </button></li>
        })}</ul>
      </aside>
      </div>
      {detail && <div className="bcal__overlay" role="presentation" onClick={() => setDetail(null)}>
        <div className="bcal__modal" role="dialog" aria-modal="true" aria-labelledby="bcal-detail-title" onClick={(event) => event.stopPropagation()}>
          <header><div><small>Detail Booking</small><h3 id="bcal-detail-title">{label(detail)}</h3></div><button type="button" aria-label="Tutup" onClick={() => setDetail(null)}><span aria-hidden="true" style={{ fontSize: 20, lineHeight: 1 }}>×</span></button></header>
          <dl>
            <div><dt>Tanggal</dt><dd>{longDate.format(new Date(detail.start_at))}</dd></div>
            <div><dt>Jam</dt><dd>{time.format(new Date(detail.start_at))} - {time.format(new Date(detail.end_at))} WIB</dd></div>
            <div><dt>Studio</dt><dd>{detail.room_name}</dd></div>
            <div><dt>Durasi Rekaman</dt><dd>{Math.round((new Date(detail.end_at).getTime() - new Date(detail.start_at).getTime()) / 36e5 * 10) / 10} Jam</dd></div>
            <div><dt>Status</dt><dd>{detail.status_label}</dd></div>
          </dl>
          <footer><button type="button" onClick={() => setDetail(null)}>Tutup</button></footer>
        </div>
      </div>}
    </section>
  )
}
