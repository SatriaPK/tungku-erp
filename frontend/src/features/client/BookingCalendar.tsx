import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../../components/ui'
import { getBookings, type ClientBooking } from './client-api'
import './booking-calendar.css'

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const DAYS = ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU', 'MINGGU']
const time = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' })
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' })
const pad = (value: number) => String(value).padStart(2, '0')

export function BookingCalendar({ version, onPickDay }: { version: number; onPickDay: (date: string) => void }) {
  const [cursor, setCursor] = useState(() => { const now = new Date(); return { year: now.getFullYear(), month: now.getMonth() } })
  const [state, setState] = useState<{ key: number; items: ClientBooking[] }>({ key: -1, items: [] })
  const [expanded, setExpanded] = useState<string | null>(null)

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
  const move = (delta: number) => setCursor(({ year, month }) => { const next = new Date(year, month + delta, 1); return { year: next.getFullYear(), month: next.getMonth() } })
  const loading = state.key !== version

  return (
    <section className="bcal" aria-label="Kalender booking">
      <header className="bcal__head">
        <div className="bcal__nav">
          <div className="bcal__arrows">
            <button type="button" aria-label="Bulan sebelumnya" onClick={() => move(-1)}><Icon name="chevron-left" size={16} /></button>
            <button type="button" aria-label="Bulan berikutnya" onClick={() => move(1)}><Icon name="chevron-right" size={16} /></button>
          </div>
          <button type="button" className="bcal__chip" onClick={() => { const now = new Date(); setCursor({ year: now.getFullYear(), month: now.getMonth() }) }}>Hari ini</button>
        </div>
        <h2 className="bcal__title">{MONTHS[cursor.month]} <span>{cursor.year}</span></h2>
        <div className="bcal__nav bcal__nav--end">{loading && <small role="status">Memuat…</small>}</div>
      </header>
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
                  <div key={booking.id} className={`bcal__event${isToday ? ' bcal__event--active' : ''}`} title={`${booking.room_name} · ${booking.status_label}`}>
                    <span>{booking.room_name}</span>
                    <time>{time.format(new Date(booking.start_at))} - {time.format(new Date(booking.end_at))}</time>
                  </div>
                )
              })}
              {items.length > 2 && !open && <button type="button" className="bcal__more" onClick={() => setExpanded(key)}>+{items.length - 2}</button>}
            </div>
          )
        })}
      </div>
    </section>
  )
}
