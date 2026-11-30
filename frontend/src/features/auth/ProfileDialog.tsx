import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Button, Icon, Input } from '../../components/ui'
import { updateAvatar, updateProfile, type AuthUser, type ApiError } from '../../lib/auth-api'
import './profile-dialog.css'

const MAX_AVATAR_BYTES = 2 * 1024 * 1024
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?'

function PasswordInput({ label, value, onChange, autoComplete, error, required, minLength }: { label: string; value: string; onChange: (value: string) => void; autoComplete: string; error?: string; required?: boolean; minLength?: number }) {
  const [visible, setVisible] = useState(false)
  return <Input
    autoComplete={autoComplete}
    error={error}
    label={label}
    leadingIcon="lock"
    minLength={minLength}
    onChange={(event) => onChange(event.target.value)}
    required={required}
    trailingAction={<button aria-label={visible ? `Sembunyikan ${label.toLowerCase()}` : `Tampilkan ${label.toLowerCase()}`} aria-pressed={visible} className="profile-dialog__eye" onClick={() => setVisible((current) => !current)} type="button"><Icon name={visible ? 'eye-off' : 'eye'} size={20} /></button>}
    type={visible ? 'text' : 'password'}
    value={value}
  />
}

export default function ProfileDialog({ user, onClose, onSaved }: { user: AuthUser; onClose: () => void; onSaved: (user: AuthUser) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(user.name)
  const [email, setEmail] = useState(user.email)
  const [phone, setPhone] = useState(user.phone ?? '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [avatarUrl, setAvatarUrl] = useState(user.avatar_url ?? null)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [avatarError, setAvatarError] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [latest, setLatest] = useState<AuthUser>(user)
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close() }, [])

  async function changeAvatar(file: File | null) {
    setAvatarError('')
    if (file && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setAvatarError('Gunakan gambar JPG, PNG, atau WEBP.'); return }
    if (file && file.size > MAX_AVATAR_BYTES) { setAvatarError('Ukuran foto maksimal 2 MB.'); return }
    setAvatarBusy(true)
    try {
      const saved = await updateAvatar(file)
      setAvatarUrl(saved.avatar_url ?? null)
      setLatest(saved)
    } catch (cause) {
      setAvatarError((cause as ApiError).message)
    } finally {
      setAvatarBusy(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setErrors({})
    if (password && password !== confirmation) { setErrors({ password_confirmation: 'Konfirmasi kata sandi tidak cocok.' }); return }
    setBusy(true)
    try {
      const saved = await updateProfile({ name, email, phone, ...(password ? { current_password: currentPassword, password, password_confirmation: confirmation } : {}) })
      onSaved({ ...saved, avatar_url: saved.avatar_url ?? avatarUrl })
    } catch (cause) {
      const failure = cause as ApiError
      setErrors({ ...Object.fromEntries(Object.entries(failure.errors ?? {}).map(([field, messages]) => [field, messages[0]])), form: failure.message })
    } finally { setBusy(false) }
  }

  // Foto langsung tersimpan saat dipilih; menutup dialog tetap membawa foto terbaru ke pemanggil.
  const close = () => { if (busy || avatarBusy) return; if (latest !== user) onSaved({ ...latest, name: user.name, email: user.email, phone: user.phone }); else onClose() }

  return <dialog aria-labelledby="profile-dialog-title" className="profile-dialog" onCancel={(event) => { event.preventDefault(); close() }} ref={dialog}>
    <header className="profile-dialog__header">
      <div><span>Akun Saya</span><h2 id="profile-dialog-title">Edit Profil</h2><p>Perbarui data yang dipakai untuk masuk dan dihubungi studio.</p></div>
      <button aria-label="Tutup" className="profile-dialog__close" disabled={busy || avatarBusy} onClick={close} type="button"><Icon name="close" size={24} /></button>
    </header>
    <form className="profile-dialog__body" onSubmit={(event) => void submit(event)}>
      <section aria-label="Foto profil" className="profile-dialog__avatar-row">
        <div className="profile-dialog__avatar" aria-busy={avatarBusy}>
          {avatarUrl ? <img alt={`Foto profil ${user.name}`} src={avatarUrl} /> : <span aria-hidden="true">{initials(name)}</span>}
        </div>
        <div className="profile-dialog__avatar-copy">
          <strong>Foto Profil</strong>
          <small>JPG, PNG, atau WEBP. Maksimal 2 MB.</small>
          <div>
            <input accept="image/jpeg,image/png,image/webp" hidden onChange={(event: ChangeEvent<HTMLInputElement>) => void changeAvatar(event.target.files?.[0] ?? null)} ref={fileInput} type="file" />
            <Button disabled={avatarBusy} leadingIcon="edit" onClick={() => fileInput.current?.click()} variant="outlined">{avatarBusy ? 'Menyimpan…' : avatarUrl ? 'Ganti Foto' : 'Unggah Foto'}</Button>
            {avatarUrl && <Button disabled={avatarBusy} leadingIcon="delete" onClick={() => void changeAvatar(null)} variant="text">Hapus</Button>}
          </div>
          {avatarError && <p className="profile-dialog__error" role="alert">{avatarError}</p>}
        </div>
      </section>

      <div className="profile-dialog__separator" />
      <h3>Data Diri</h3>
      <Input autoFocus error={errors.name} label="Nama lengkap" leadingIcon="user" maxLength={255} onChange={(event) => setName(event.target.value)} required value={name} />
      <Input error={errors.email} label="Email"onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
      <Input error={errors.phone} inputMode="tel" label="Nomor telepon"onChange={(event) => setPhone(event.target.value)} placeholder="081234567890" required type="tel" value={phone} />

      <div className="profile-dialog__separator" />
      <h3>Ubah Kata Sandi <small>(opsional)</small></h3>
      <PasswordInput autoComplete="current-password" error={errors.current_password} label="Kata sandi saat ini" onChange={setCurrentPassword} required={Boolean(password)} value={currentPassword} />
      <PasswordInput autoComplete="new-password" error={errors.password} label="Kata sandi baru" minLength={8} onChange={setPassword} value={password} />
      <PasswordInput autoComplete="new-password" error={errors.password_confirmation} label="Ulangi kata sandi baru" onChange={setConfirmation} required={Boolean(password)} value={confirmation} />

      {errors.form && <p className="profile-dialog__error" role="alert">{errors.form}</p>}
      <footer className="profile-dialog__footer">
        <Button disabled={busy || avatarBusy} onClick={close} variant="outlined">Batal</Button>
        <Button disabled={busy || avatarBusy} type="submit">{busy ? 'Menyimpan…' : 'Simpan Perubahan'}</Button>
      </footer>
    </form>
  </dialog>
}
