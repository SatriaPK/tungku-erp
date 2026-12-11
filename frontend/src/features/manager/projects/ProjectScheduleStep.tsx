import { useEffect, useState } from 'react'
import { Button, Icon } from '../../../components/ui'
import type { ManagerPackage } from '../../../lib/manager-packages-api'
import { managerRequest } from '../workspace/manager-api'
import { scheduleComplete, slotPayload, todayLocal, type ScheduleValue, type SlotState } from './project-schedule'

/** Langkah 2 "Jadwal & Track": sesi rekaman pertama (bila paket berisi rekaman) dan nama track opsional. */
export function ProjectScheduleStep({ pkg, schedule, setSchedule, slot, setSlot, titles, setTitles, onBack, onNext }: {
  pkg: ManagerPackage
  schedule: ScheduleValue
  setSchedule: (v: ScheduleValue) => void
  slot: SlotState
  setSlot: (s: SlotState) => void
  titles: string[]
  setTitles: (t: string[]) => void
  onBack: () => void
  onNext: () => void
}) {
  const [rooms, setRooms] = useState<{ id: number; name: string }[]>([])
  const needsRecording = pkg.include_recording

  useEffect(() => {
    if (!needsRecording) return
    let alive = true
    managerRequest<{ data: { id: number; name: string }[] }>('rooms').then((r) => {
      if (!alive) return
      setRooms(r.data)
      if (!schedule.roomId && r.data.length === 1) setSchedule({ ...schedule, roomId: String(r.data[0].id) })
    }).catch(() => undefined)
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsRecording])

  // Cek ketersediaan otomatis setiap kali jadwal berubah (debounce 400 ms).
  const key = `${schedule.roomId}|${schedule.date}|${schedule.start}|${schedule.end}`
  useEffect(() => {
    if (!needsRecording) return
    if (!scheduleComplete(schedule)) { setSlot(schedule.end && schedule.start && schedule.end <= schedule.start ? { kind: 'bad', reason: 'Jam selesai harus setelah jam mulai.' } : { kind: 'idle' }); return }
    let alive = true
    setSlot({ kind: 'checking' })
    const timer = window.setTimeout(() => {
      managerRequest<{ data: { available: boolean; reason: string | null } }>('projects/check-slot', 'POST', slotPayload(schedule))
        .then((r) => { if (alive) setSlot(r.data.available ? { kind: 'ok' } : { kind: 'bad', reason: r.data.reason ?? 'Slot tidak tersedia.' }) })
        .catch((e: unknown) => { if (alive) setSlot({ kind: 'bad', reason: e instanceof Error ? e.message : 'Gagal memeriksa slot.' }) })
    }, 400)
    return () => { alive = false; window.clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, needsRecording])

  const canNext = !needsRecording || slot.kind === 'ok'
  const hours = scheduleComplete(schedule) ? (() => { const [sh, sm] = schedule.start.split(':').map(Number); const [eh, em] = schedule.end.split(':').map(Number); return ((eh * 60 + em) - (sh * 60 + sm)) / 60 })() : 0

  return <div className="pc-schedule">
    {needsRecording && <section className="pc-box" aria-label="Jadwal rekaman">
      <h3 className="pc-box__title">Jadwal Rekaman</h3>
      <p className="pc-box__hint">Pilih hari dan jam sesi rekaman pertama. Slot ditahan sampai pembayaran selesai. Paket ini berisi {pkg.recording_hours} jam rekaman; sisa jam bisa dijadwalkan nanti di menu Booking.</p>
      <div className="pc-schedule__grid">
        <label className="pc-label">Ruangan<select className="pc-input" value={schedule.roomId} onChange={(e) => setSchedule({ ...schedule, roomId: e.target.value })}><option value="">Pilih ruangan</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
        <label className="pc-label">Tanggal<input className="pc-input" min={todayLocal()} type="date" value={schedule.date} onChange={(e) => setSchedule({ ...schedule, date: e.target.value })} /></label>
        <label className="pc-label">Jam mulai<input className="pc-input" step={1800} type="time" value={schedule.start} onChange={(e) => setSchedule({ ...schedule, start: e.target.value })} /></label>
        <label className="pc-label">Jam selesai<input className="pc-input" step={1800} type="time" value={schedule.end} onChange={(e) => setSchedule({ ...schedule, end: e.target.value })} /></label>
      </div>
      <p className={`pc-slot pc-slot--${slot.kind}`} role="status">
        {slot.kind === 'checking' ? 'Memeriksa ketersediaan…'
          : slot.kind === 'ok' ? <><Icon name="check" size={16} />Slot tersedia · {hours} jam</>
            : slot.kind === 'bad' ? <><Icon name="close" size={16} />{slot.reason}</>
              : 'Lengkapi ruangan, tanggal, dan jam untuk memeriksa slot.'}
      </p>
    </section>}

    <section className="pc-box" aria-label="Nama track">
      <h3 className="pc-box__title">Nama Track <span className="pc-optional">(opsional)</span></h3>
      <p className="pc-box__hint">Kosongkan bila belum tahu. Nama bawaannya "Track 1", "Track 2", dst., dan bisa diubah nanti.</p>
      <ol className="pc-tracks">
        {titles.map((title, index) => <li key={index}><span>{index + 1}</span><input aria-label={`Nama track ${index + 1}`} className="pc-input" maxLength={150} onChange={(e) => setTitles(titles.map((t, i) => (i === index ? e.target.value : t)))} placeholder={`Track ${index + 1}`} value={title} /></li>)}
      </ol>
    </section>

    <div className="pc-schedule__actions">
      <Button onClick={onBack} variant="outlined">Kembali</Button>
      <Button disabled={!canNext} onClick={onNext}>Lanjut ke Pembayaran</Button>
    </div>
  </div>
}
