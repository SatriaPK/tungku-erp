export interface ScheduleValue { roomId: string; date: string; start: string; end: string }
export type SlotState = { kind: 'idle' | 'checking' | 'ok' } | { kind: 'bad'; reason: string }

const pad = (n: number) => String(n).padStart(2, '0')
export const todayLocal = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
export const slotPayload = (v: ScheduleValue) => ({ room_id: Number(v.roomId), start_at: `${v.date} ${v.start}:00`, end_at: `${v.date} ${v.end}:00` })
export const scheduleComplete = (v: ScheduleValue) => Boolean(v.roomId && v.date && v.start && v.end && v.end > v.start)
