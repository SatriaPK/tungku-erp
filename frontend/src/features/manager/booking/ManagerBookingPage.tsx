import { useEffect, useMemo, useState } from 'react'
import { Badge, Button, Icon } from '../../../components/ui'
import { managerRequest, type Collection, type Row } from '../workspace/manager-api'
import './ManagerBookingPage.css'

// Figma "Booking" (node 216:2932): kalender bulan + Jadwal Minggu Ini di kiri, jadwal mingguan 10:00–22:00 di kanan.
type Session = { id: number; clientName: string; roomName: string; start: Date; end: Date; status: string; statusLabel: string }

const HOUR_START = 10
const HOUR_END = 22
const HOUR_HEIGHT = 128
const dayLetters = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const dayShort = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const monthLong = new Intl.DateTimeFormat('en-US', { month: 'long' })
const monthYear = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' })
const longDate = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const tones = ['blue', 'yellow', 'red', 'green'] as const

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
const startOfWeek = (date: Date) => addDays(startOfDay(date), -date.getDay())
const timeRange = (session: Session) => `${clock.format(session.start)} - ${clock.format(session.end)}`

function toSession(row: Row): Session {
  return {
    id: Number(row.id),
    clientName: String(row.client_name ?? 'Klien'),
    roomName: String(row.room_name ?? 'Studio'),
    start: new Date(String(row.start_at)),
    end: new Date(String(row.end_at)),
    status: String(row.status ?? ''),
    statusLabel: String(row.status_label ?? ''),
  }
}

export default function ManagerBookingPage() {
  const today = startOfDay(new Date())
  const [selected, setSelected] = useState(today)
  const [month, setMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1))
  const [sessions, setSessions] = useState<Session[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [active, setActive] = useState<Session | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let alive = true
    // API manager mengembalikan 15 sesi terbaru per halaman; ambil beberapa halaman agar minggu berjalan terisi.
    const load = async () => {
      const rows: Row[] = []
      for (let page = 1; page <= 4; page += 1) {
        const result = await managerRequest<Collection>(`bookings?page=${page}`)
        rows.push(...result.data)
        if (!result.meta || page >= result.meta.last_page) break
      }
      return rows
    }
    load()
      .then((rows) => { if (alive) { setSessions(rows.map(toSession).filter((item) => item.status !== 'cancelled')); setError('') } })
      .catch((cause: unknown) => { if (alive) setError(cause instanceof Error ? cause.message : 'Jadwal booking tidak dapat dimuat.') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [version])

  const weekStart = startOfWeek(selected)
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
  const weekOfMonth = Math.ceil((selected.getDate() + new Date(selected.getFullYear(), selected.getMonth(), 1).getDay()) / 7)

  const monthCells = useMemo(() => {
    const first = startOfWeek(month)
    return Array.from({ length: 42 }, (_, index) => addDays(first, index))
  }, [month])
  const daysWithSessions = useMemo(() => new Set(sessions.map((item) => startOfDay(item.start).getTime())), [sessions])
  const weekSessions = sessions
    .filter((item) => item.start >= weekStart && item.start < addDays(weekStart, 7))
    .sort((a, b) => a.start.getTime() - b.start.getTime())
  const groupedWeek = weekDays.map((day) => ({ day, items: weekSessions.filter((item) => sameDay(item.start, day)) })).filter((group) => group.items.length)

  const selectDate = (date: Date) => {
    setSelected(date)
    setMonth(new Date(date.getFullYear(), date.getMonth(), 1))
  }
  const shiftWeek = (weeks: number) => selectDate(addDays(selected, weeks * 7))

  const cancelBooking = async () => {
    if (!active) return
    setCancelling(true)
    try {
      await managerRequest(`bookings/${active.id}`, 'DELETE')
      setActive(null)
      setVersion((current) => current + 1)
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Booking tidak dapat dibatalkan.')
    } finally {
      setCancelling(false)
    }
  }

  const rows = weekDays.slice(0, 7)
  const lastRow = monthCells.reduce((last, cell, index) => (cell.getMonth() === month.getMonth() ? index : last), 0)
  const visibleCells = monthCells.slice(0, Math.ceil((lastRow + 1) / 7) * 7)

  return (
    <div className="manager-booking">
      <aside className="manager-booking__side" aria-label="Kalender booking">
        <section className="manager-booking__calendar">
          <header>
            <h2>{monthLong.format(month)} {month.getFullYear()}</h2>
            <div>
              <button aria-label="Bulan sebelumnya" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} type="button"><Icon name="chevron-left" size={24} /></button>
              <button aria-label="Bulan berikutnya" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} type="button"><Icon name="chevron-right" size={24} /></button>
            </div>
          </header>
          <div className="manager-booking__grid" role="grid">
            {dayLetters.map((letter, index) => <span className="manager-booking__weekday" key={index}>{letter}</span>)}
            {visibleCells.map((cell) => {
              const outside = cell.getMonth() !== month.getMonth()
              const isToday = sameDay(cell, today)
              const hasSession = daysWithSessions.has(cell.getTime())
              const isSelected = sameDay(cell, selected)
              const state = isToday ? 'is-today' : hasSession && isSelected ? 'is-project is-selected' : hasSession ? 'is-project' : isSelected ? 'is-selected' : ''
              return <button aria-label={longDate.format(cell)} aria-pressed={isSelected} className={`manager-booking__day ${outside ? 'is-outside' : ''} ${state}`} key={cell.toISOString()} onClick={() => selectDate(cell)} type="button">{cell.getDate()}</button>
            })}
          </div>
        </section>
        <div className="manager-booking__separator" />
        <h2 className="manager-booking__week-title">Jadwal Minggu Ini</h2>
        <div className="manager-booking__week-list">
          {loading ? <p className="manager-booking__empty">Memuat jadwal…</p> : groupedWeek.length === 0 ? <p className="manager-booking__empty">Belum ada jadwal minggu ini.</p> : groupedWeek.map((group) => (
            <section className="manager-booking__week-day" key={group.day.toISOString()}>
              <h3>{longDate.format(group.day)}</h3>
              {group.items.map((item) => (
                <button className="manager-booking__project-card" key={item.id} onClick={() => setActive(item)} type="button">
                  <strong>{item.roomName}</strong>
                  <span>{item.clientName}</span>
                  <Badge icon="clock" tone="neutral">{timeRange(item)}</Badge>
                </button>
              ))}
            </section>
          ))}
        </div>
      </aside>

      <section className="manager-booking__schedule" aria-label="Jadwal mingguan">
        <header className="manager-booking__schedule-header">
          <h2>{monthYear.format(selected).replace(' ', ', ')}</h2>
          <div>
            <button aria-label="Minggu sebelumnya" onClick={() => shiftWeek(-1)} type="button"><Icon name="chevron-left" size={24} /></button>
            <span>Minggu {weekOfMonth}</span>
            <button aria-label="Minggu berikutnya" onClick={() => shiftWeek(1)} type="button"><Icon name="chevron-right" size={24} /></button>
          </div>
        </header>
        {error && <p className="manager-booking__error" role="alert">{error} <Button onClick={() => { setError(''); setVersion((current) => current + 1) }} variant="text">Coba lagi</Button></p>}
        <div className="manager-booking__scroll">
          <div className="manager-booking__columns">
            <span className="manager-booking__tz">UTC+7</span>
            {rows.map((day) => <span className={`manager-booking__date${sameDay(day, today) ? ' is-today' : ''}`} key={day.toISOString()}><b>{day.getDate()}</b> {dayShort[day.getDay()]}</span>)}
          </div>
          <div className="manager-booking__matrix" style={{ height: (HOUR_END - HOUR_START) * HOUR_HEIGHT + 24 }}>
            <div className="manager-booking__hours">{Array.from({ length: HOUR_END - HOUR_START + 1 }, (_, index) => <span key={index} style={{ top: index * HOUR_HEIGHT }}>{String(HOUR_START + index).padStart(2, '0')}:00</span>)}</div>
            {rows.map((day) => {
              const items = weekSessions.filter((item) => sameDay(item.start, day))
              const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate(), HOUR_START)
              const offset = (date: Date) => Math.max(0, Math.min(HOUR_END - HOUR_START, (date.getTime() - dayStart.getTime()) / 3_600_000)) * HOUR_HEIGHT
              // Slot kosong di antara sesi, seperti kartu "Kosong" di Figma.
              const blocks: Array<{ top: number; height: number; session?: Session }> = []
              let cursor = 0
              items.forEach((item) => {
                const top = offset(item.start)
                const bottom = offset(item.end)
                if (top - cursor >= 48) blocks.push({ top: cursor, height: top - cursor - 8 })
                if (bottom > top) blocks.push({ top, height: bottom - top - 8, session: item })
                cursor = Math.max(cursor, bottom)
              })
              const end = (HOUR_END - HOUR_START) * HOUR_HEIGHT
              if (end - cursor >= 48) blocks.push({ top: cursor, height: end - cursor })
              return (
                <div className="manager-booking__day-column" key={day.toISOString()}>
                  {blocks.map((block, index) => block.session
                    ? <button className={`manager-booking__slot is-${tones[block.session.id % tones.length]}`} key={block.session.id} onClick={() => setActive(block.session ?? null)} style={{ top: block.top, height: block.height }} type="button"><span>{timeRange(block.session).replace(/\./g, ':')}</span><strong>{block.session.roomName}</strong><small>{block.session.clientName}</small></button>
                    : <div className="manager-booking__slot is-empty" key={`empty-${index}`} style={{ top: block.top, height: block.height }}>Kosong</div>)}
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {active && <div className="manager-booking__backdrop" onClick={() => !cancelling && setActive(null)} role="presentation">
        <section aria-labelledby="manager-booking-detail" aria-modal="true" className="manager-booking__dialog" onClick={(event) => event.stopPropagation()} role="dialog">
          <header><h2 id="manager-booking-detail">{active.roomName}</h2><button aria-label="Tutup" onClick={() => setActive(null)} type="button"><Icon name="close" size={24} /></button></header>
          <dl>
            <div><dt>Klien</dt><dd>{active.clientName}</dd></div>
            <div><dt>Tanggal</dt><dd>{longDate.format(active.start)}</dd></div>
            <div><dt>Waktu</dt><dd>{timeRange(active)}</dd></div>
            <div><dt>Status</dt><dd>{active.statusLabel || '—'}</dd></div>
          </dl>
          <footer>
            <Button onClick={() => setActive(null)} variant="outlined">Tutup</Button>
            {!['cancelled', 'completed'].includes(active.status) && <Button disabled={cancelling} onClick={() => void cancelBooking()}>{cancelling ? 'Membatalkan…' : 'Batalkan Booking'}</Button>}
          </footer>
        </section>
      </div>}
    </div>
  )
}
