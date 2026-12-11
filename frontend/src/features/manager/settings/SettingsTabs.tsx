import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Button, Icon, Switch, type IconName } from '../../../components/ui'
import { getApiErrorMessage, getCurrentUser, updateAvatar, updateProfile, type ApiError, type AuthUser } from '../../../lib/auth-api'
import { managerRequest } from '../workspace/manager-api'

const toLocalPhone = (phone?: string) => phone?.startsWith('62') ? `0${phone.slice(2)}` : (phone ?? '')
const toApiPhone = (phone: string) => { const digits = phone.replace(/\D/g, ''); return digits.startsWith('0') ? `62${digits.slice(1)}` : digits.startsWith('62') ? digits : `62${digits}` }
function firstError(error: unknown) {
  const errors = (error as ApiError)?.errors
  const first = errors ? Object.values(errors).flat()[0] : undefined
  return typeof first === 'string' ? first : getApiErrorMessage(error)
}

function Status({ error, notice }: { error: string; notice: string }) {
  if (error) return <span className="set-error" role="alert">{error}</span>
  if (notice) return <span className="set-ok" role="status">{notice}</span>
  return null
}

/* ---------- Profil ---------- */
export function ProfileTab() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [form, setForm] = useState({ name: '', email: '', phone: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [changing, setChanging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    getCurrentUser().then((u) => { if (active) { setUser(u); setForm({ name: u.name, email: u.email, phone: toLocalPhone(u.phone) }) } })
      .catch((e: unknown) => { if (active) setError(getApiErrorMessage(e)) })
    return () => { active = false }
  }, [])

  async function save(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError(''); setNotice('')
    try { const u = await updateProfile({ name: form.name.trim(), email: form.email.trim(), phone: toApiPhone(form.phone) }); setUser(u); setNotice('Profil tersimpan.'); window.dispatchEvent(new CustomEvent('auth:user-updated', { detail: u })) }
    catch (e) { setError(firstError(e)) } finally { setBusy(false) }
  }

  async function changeAvatar(file: File | null) {
    if (file && file.size > 2 * 1024 * 1024) { setError('Ukuran foto maksimal 2 MB.'); return }
    setUploading(true); setError(''); setNotice('')
    try {
      const u = await updateAvatar(file); setUser(u)
      setNotice(file ? 'Foto profil diperbarui.' : 'Foto profil dihapus.')
      window.dispatchEvent(new CustomEvent('auth:user-updated', { detail: u }))
    } catch (e) { setError(firstError(e)) } finally { setUploading(false) }
  }
  const pickFile = (e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void changeAvatar(f) }

  if (!user) return <p className="set-state" role="status">{error || 'Memuat profil…'}</p>
  const initials = user.name.split(' ').slice(0, 2).map((p) => p[0]).join('').toUpperCase()
  return <form onSubmit={(e) => void save(e)}>
    <header className="set-section__head"><h2>Informasi Profil</h2></header>
    <div className="set-profile">
      <div className="set-profile__who">
        {user.avatar_url ? <img src={user.avatar_url} alt="" /> : <span className="set-profile__initials">{initials}</span>}
        <strong>{user.name}</strong><small>{user.role_label === 'Manager' ? 'Manajer' : user.role_label}</small>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pickFile} />
        <div className="set-profile__photo">
          <Button type="button" variant="outlined" disabled={uploading} onClick={() => fileRef.current?.click()}>{uploading ? 'Mengunggah…' : user.avatar_url ? 'Ganti Foto' : 'Unggah Foto'}</Button>
          {user.avatar_url && <button type="button" className="set-text-btn" disabled={uploading} onClick={() => void changeAvatar(null)}>Hapus Foto</button>}
        </div>
        <small className="set-profile__hint">JPG, PNG, atau WEBP · maks. 2 MB</small>
      </div>
      <div className="set-profile__fields">
        <div className="set-grid-2">
          <label className="set-label">Nama<input required maxLength={255} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="set-label">Email<input required type="email" maxLength={255} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        </div>
        <label className="set-label set-label--narrow">Nomor Telepon<input required inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="0812 0000 0000" /></label>
        <div className="set-password-row"><strong>Kata Sandi</strong><Button type="button" variant="outlined" onClick={() => setChanging(true)}>Ganti Kata Sandi</Button></div>
      </div>
    </div>
    <footer className="set-save"><Status error={error} notice={notice} /><Button type="submit" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan Perubahan'}</Button></footer>
    {changing && <PasswordModal user={user} close={() => setChanging(false)} done={() => { setChanging(false); setNotice('Kata sandi berhasil diganti.') }} />}
  </form>
}

function PasswordField({ label, value, onChange, placeholder, autoComplete }: { label: string; value: string; onChange: (v: string) => void; placeholder: string; autoComplete: string }) {
  const [show, setShow] = useState(false)
  return <label className="set-label">{label}<span className="set-password"><input required type={show ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    <button type="button" aria-label={show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'} onClick={() => setShow(!show)}><Icon name={show ? 'eye-off' : 'eye'} size={20} /></button></span></label>
}

function PasswordModal({ user, close, done }: { user: AuthUser; close: () => void; done: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    event.stopPropagation()
    if (next !== confirm) { setError('Konfirmasi kata sandi baru tidak sama.'); return }
    if (next.length < 8) { setError('Kata sandi baru minimal 8 karakter.'); return }
    setBusy(true); setError('')
    try { await updateProfile({ name: user.name, email: user.email, phone: user.phone, current_password: current, password: next, password_confirmation: confirm }); done() }
    catch (e) { setError(firstError(e)) } finally { setBusy(false) }
  }
  return <div className="set-overlay" role="presentation" onClick={close}><form className="set-modal set-modal--md" role="dialog" aria-modal="true" aria-label="Ganti kata sandi" onClick={(e) => e.stopPropagation()} onSubmit={(e) => void submit(e)}>
    <div className="set-modal__head set-modal__head--rule"><h2>Ganti Kata Sandi</h2><button type="button" aria-label="Tutup" onClick={close}><Icon name="close" size={22} /></button></div>
    <PasswordField label="Kata sandi saat ini" value={current} onChange={setCurrent} placeholder="Masukkan kata sandi saat ini" autoComplete="current-password" />
    <PasswordField label="Kata sandi baru" value={next} onChange={setNext} placeholder="Masukkan kata sandi baru" autoComplete="new-password" />
    <PasswordField label="Konfirmasi kata sandi baru" value={confirm} onChange={setConfirm} placeholder="Ulangi kata sandi baru" autoComplete="new-password" />
    {error && <p className="set-error" role="alert">{error}</p>}
    <div className="set-modal__foot set-modal__foot--rule"><Button type="button" variant="outlined" onClick={close}>Batal</Button><Button type="submit" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan Kata Sandi'}</Button></div>
  </form></div>
}

/* ---------- Studio ---------- */
const DAYS = [['monday', 'Senin'], ['tuesday', 'Selasa'], ['wednesday', 'Rabu'], ['thursday', 'Kamis'], ['friday', 'Jumat'], ['saturday', 'Sabtu'], ['sunday', 'Minggu']] as const
type DayKey = typeof DAYS[number][0]
type Day = { open: string; close: string; on: boolean }
const CLOSED = '00:00-00:00'
const HOLD_OPTIONS = [10, 15, 20, 25, 30]

export function StudioTab() {
  const [hours, setHours] = useState<Record<DayKey, Day> | null>(null)
  const [initial, setInitial] = useState<Record<string, string>>({})
  const [hold, setHold] = useState('')
  const [po, setPo] = useState('')
  const [profit, setProfit] = useState('')
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    managerRequest<{ data: { key: string; value: unknown }[] }>('settings').then((r) => {
      if (!active) return
      const get = (k: string) => r.data.find((s) => s.key === k)?.value
      let raw = get('operating_hours')
      if (typeof raw === 'string') { try { raw = JSON.parse(raw) } catch { raw = {} } }
      const map = (raw ?? {}) as Record<string, string>
      const parsed = Object.fromEntries(DAYS.map(([key]) => {
        const value = map[key] ?? '09:00-21:00'
        const [open, close] = value.split('-')
        return [key, value === CLOSED ? { open: '09:00', close: '21:00', on: false } : { open, close, on: true }]
      })) as Record<DayKey, Day>
      setHours(parsed)
      const vals = { hold: String(get('hold_duration_minutes') ?? '15'), po: String(get('po_percentage') ?? '50'), profit: String(get('studio_profit_percentage') ?? '50').replace(/\.00$/, '') }
      setHold(vals.hold); setPo(vals.po); setProfit(vals.profit)
      setInitial({ hours: JSON.stringify(parsed), ...vals })
    }).catch((e: unknown) => { if (active) setError(getApiErrorMessage(e)) })
    return () => { active = false }
  }, [])

  async function save() {
    if (!hours) return
    const bad = DAYS.find(([k]) => hours[k].on && hours[k].open >= hours[k].close)
    if (bad) { setError(`Jam tutup ${bad[1]} harus setelah jam buka.`); return }
    setBusy(true); setError(''); setNotice('')
    try {
      const changes: [string, unknown, boolean][] = [
        ['operating_hours', JSON.stringify(Object.fromEntries(DAYS.map(([k]) => [k, hours[k].on ? `${hours[k].open}-${hours[k].close}` : CLOSED]))), JSON.stringify(hours) !== initial.hours],
        ['hold_duration_minutes', Number(hold), hold !== initial.hold],
        ['po_percentage', Number(po), po !== initial.po],
        ['studio_profit_percentage', profit, profit !== initial.profit],
      ]
      for (const [key, value, changed] of changes) if (changed) await managerRequest(`settings/${key}`, 'PUT', { value })
      setInitial({ hours: JSON.stringify(hours), hold, po, profit }); setNotice('Pengaturan studio tersimpan.')
    } catch (e) { setError(getApiErrorMessage(e)) } finally { setBusy(false) }
  }

  if (!hours) return <p className="set-state" role="status">{error || 'Memuat pengaturan…'}</p>
  const setDay = (k: DayKey, patch: Partial<Day>) => setHours({ ...hours, [k]: { ...hours[k], ...patch } })
  return <>
    <div className="set-studio-grid">
      <section>
        <header className="set-section__head"><h2>Jam Operasional</h2></header>
        <table className="set-table set-hours">
          <thead><tr><th>Hari</th><th>Buka</th><th>Tutup</th><th>Operasional</th></tr></thead>
          <tbody>{DAYS.map(([k, label]) => <tr key={k}>
            <td>{label}</td>
            <td>{hours[k].on ? <input className="set-time" type="time" aria-label={`Jam buka ${label}`} value={hours[k].open} onChange={(e) => setDay(k, { open: e.target.value })} /> : <span className="set-time set-time--off">—</span>}</td>
            <td>{hours[k].on ? <input className="set-time" type="time" aria-label={`Jam tutup ${label}`} value={hours[k].close} onChange={(e) => setDay(k, { close: e.target.value })} /> : <span className="set-time set-time--off">—</span>}</td>
            <td><Switch checked={hours[k].on} onChange={(on) => setDay(k, { on })} aria-label={`${label} buka`} /></td>
          </tr>)}</tbody>
        </table>
      </section>
      <section className="set-rules">
        <header className="set-section__head"><h2>Aturan Studio</h2></header>
        <div className="set-rules__body">
          <div className="set-label">Durasi penahanan slot
            <button type="button" className="set-select" onClick={() => setPicking(true)}>{hold} menit<Icon name="chevron-down" size={20} /></button>
            <small>Rentang 10–30 menit</small>
          </div>
          <label className="set-label">Persentase PO<span className="set-suffix"><input type="number" min={30} max={70} value={po} onChange={(e) => setPo(e.target.value)} /><em>%</em></span><small>Rentang 30–70%</small></label>
          <label className="set-label">Bagian Laba Studio<span className="set-suffix"><input type="number" min={0} max={100} step="0.01" value={profit} onChange={(e) => setProfit(e.target.value)} /><em>%</em></span></label>
        </div>
      </section>
    </div>
    <footer className="set-save set-save--outside"><Status error={error} notice={notice} /><Button disabled={busy} onClick={() => void save()}>{busy ? 'Menyimpan…' : 'Simpan Perubahan'}</Button></footer>
    {picking && <div className="set-overlay" role="presentation" onClick={() => setPicking(false)}><div className="set-modal set-modal--sm" role="dialog" aria-modal="true" aria-label="Durasi penahanan slot" onClick={(e) => e.stopPropagation()}>
      <div><h2 className="set-modal__title-sm">Durasi Penahanan Slot</h2><p className="set-muted">Rentang 10–30 menit</p></div>
      <div className="set-options">{HOLD_OPTIONS.map((m) => <button type="button" key={m} className={String(m) === hold ? 'is-active' : ''} onClick={() => { setHold(String(m)); setPicking(false) }}>{m} menit</button>)}</div>
      <button type="button" className="set-text-btn" onClick={() => setPicking(false)}>Batal</button>
    </div></div>}
  </>
}

/* ---------- Harga & Layanan ---------- */
type Price = { stage: string; stage_label: string; unit_label: string; price: number }
const STAGE_ICON: Record<string, { icon: IconName; tone: string }> = {
  recording: { icon: 'microphone', tone: 'red' }, editing: { icon: 'scissors', tone: 'green' },
  mixing: { icon: 'sliders', tone: 'orange' }, mastering: { icon: 'activity', tone: 'neutral' },
}

export function PricesTab() {
  const [prices, setPrices] = useState<Price[] | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const apply = (list: Price[]) => { setPrices(list); setValues(Object.fromEntries(list.map((p) => [p.stage, String(p.price)]))) }

  useEffect(() => {
    let active = true
    managerRequest<{ data: Price[] }>('base-prices').then((r) => { if (active) apply(r.data) }).catch((e: unknown) => { if (active) setError(getApiErrorMessage(e)) })
    return () => { active = false }
  }, [])

  async function save() {
    if (!prices) return
    setBusy(true); setError(''); setNotice('')
    try { const r = await managerRequest<{ data: Price[] }>('base-prices', 'PUT', { prices: Object.fromEntries(prices.map((p) => [p.stage, Number(values[p.stage] || 0)])) }); apply(r.data); setNotice('Harga dasar tersimpan.') }
    catch (e) { setError(getApiErrorMessage(e)) } finally { setBusy(false) }
  }

  if (!prices) return <p className="set-state" role="status">{error || 'Memuat harga…'}</p>
  const fmt = (v: string) => v ? new Intl.NumberFormat('id-ID').format(Number(v)) : ''
  return <>
    <header className="set-section__head"><h2>Harga Dasar Layanan</h2></header>
    <table className="set-table set-prices">
      <thead><tr><th>Layanan</th><th>Harga Dasar</th><th>Satuan</th></tr></thead>
      <tbody>{prices.map((p) => { const meta = STAGE_ICON[p.stage] ?? { icon: 'music' as IconName, tone: 'neutral' }; return <tr key={p.stage}>
        <td><span className="set-service"><span className={`set-service__icon set-service__icon--${meta.tone}`}><Icon name={meta.icon} size={22} /></span>{p.stage_label}</span></td>
        <td><span className="set-money"><em>Rp</em><input inputMode="numeric" aria-label={`Harga dasar ${p.stage_label}`} value={fmt(values[p.stage])} onChange={(e) => setValues({ ...values, [p.stage]: e.target.value.replace(/\D/g, '').slice(0, 10) })} /></span></td>
        <td>{p.unit_label}</td>
      </tr> })}</tbody>
    </table>
    <footer className="set-save"><Status error={error} notice={notice} /><Button disabled={busy} onClick={() => void save()}>{busy ? 'Menyimpan…' : 'Simpan Perubahan'}</Button></footer>
  </>
}
