import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ManagerSideNav, UpperNavBar } from '../../../components/layout'
import { Badge, Button, Icon } from '../../../components/ui'
import { getCurrentUser } from '../../../lib/auth-api'
import { createManagerProject, getAllActiveManagerPackages, getManagerClientOptions } from '../../../lib/manager-packages-api'
import type { CreatedManagerProject, ManagerClientOption, ManagerPackage } from '../../../lib/manager-packages-api'
import '../dashboard/ManagerDashboard.css'
import './ManagerProjectCreatePage.css'

type StageKey = 'recording' | 'editing' | 'mixing' | 'mastering'
const STAGES: { key: StageKey; label: string }[] = [
  { key: 'recording', label: 'Recording' },
  { key: 'editing', label: 'Editing' },
  { key: 'mixing', label: 'Mixing' },
  { key: 'mastering', label: 'Mastering' },
]

const STAGE_ICON = { recording: 'microphone', editing: 'scissors', mixing: 'sliders', mastering: 'activity' } as const
const rupiah = (value: number) => `Rp${new Intl.NumberFormat('id-ID').format(value)}`
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?'
const stagesOf = (pkg: ManagerPackage): StageKey[] => STAGES.filter((s) => pkg[`include_${s.key}`]).map((s) => s.key)

function Avatar({ name }: { name: string }) {
  return <span aria-hidden="true" className="pc-avatar">{initials(name)}</span>
}

function StageChips({ pkg }: { pkg: ManagerPackage }) {
  return <div className="pc-chips">{stagesOf(pkg).map((s) => <Badge icon={STAGE_ICON[s]} key={s} tone={s}>{STAGES.find((x) => x.key === s)?.label}</Badge>)}</div>
}

function PackageMeta({ pkg }: { pkg: ManagerPackage }) {
  return (
    <div className="pc-meta">
      {pkg.include_recording ? <span><Icon name="clock" size={14} /> {pkg.recording_hours} jam rekaman</span> : null}
      <span><Icon name="music" size={14} /> {pkg.track_count} lagu</span>
    </div>
  )
}

function ClientPickerModal({ clients, initial, onClose, onPick }: { clients: ManagerClientOption[]; initial: number | null; onClose: () => void; onPick: (c: ManagerClientOption) => void }) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<number | null>(initial)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return clients.filter((c) => c.is_active !== false && (!q || [c.name, c.email, c.phone].some((v) => v?.toLowerCase().includes(q))))
  }, [clients, query])
  const recent = filtered.filter((c) => c.last_project_at).sort((a, b) => (b.last_project_at ?? '').localeCompare(a.last_project_at ?? '')).slice(0, 5)
  const others = filtered.filter((c) => !recent.includes(c))
  const chosen = clients.find((c) => c.id === selected)

  const row = (c: ManagerClientOption) => (
    <li key={c.id}>
      <label className={`pc-client-row${selected === c.id ? ' is-selected' : ''}`}>
        <Avatar name={c.name} />
        <span className="pc-client-row__text">
          <strong>{c.name}</strong>
          <small>{[c.email, c.phone].filter(Boolean).join(' • ') || '-'}</small>
        </span>
        <input checked={selected === c.id} name="pc-client" onChange={() => setSelected(c.id)} type="radio" />
      </label>
    </li>
  )

  return (
    <div className="pc-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div aria-labelledby="pc-client-title" aria-modal="true" className="pc-modal" role="dialog">
        <header className="pc-modal__head">
          <div>
            <h2 id="pc-client-title">Pilih Klien</h2>
            <p>Pilih klien untuk project ini.</p>
          </div>
          <button aria-label="Tutup" className="pc-icon-btn" onClick={onClose} type="button"><Icon name="close" size={18} /></button>
        </header>
        <div className="pc-search">
          <Icon name="search" size={16} />
          <input autoFocus aria-label="Cari klien" onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama, email, atau nomor telepon" value={query} />
        </div>
        <div className="pc-modal__sub">
          <span>{filtered.length} klien tersedia</span>
          <span>Terakhir digunakan lebih dulu</span>
        </div>
        <div className="pc-modal__list">
          {recent.length ? <><h3>TERAKHIR DIGUNAKAN</h3><ul>{recent.map(row)}</ul></> : null}
          {others.length ? <><h3>{recent.length ? 'KLIEN LAINNYA' : 'SEMUA KLIEN'}</h3><ul>{others.map(row)}</ul></> : null}
          {!filtered.length ? <p className="pc-empty">Klien tidak ditemukan.</p> : null}
        </div>
        <footer className="pc-modal__foot">
          <span>{chosen ? <><strong>{chosen.name}</strong> dipilih</> : 'Belum ada klien dipilih'}</span>
          <div>
            <Button onClick={onClose} variant="outlined">Batal</Button>
            <Button disabled={!chosen} onClick={() => chosen && onPick(chosen)}>Pilih Klien</Button>
          </div>
        </footer>
      </div>
    </div>
  )
}

export default function ManagerProjectCreatePage() {
  const navigate = useNavigate()
  const [managerName, setManagerName] = useState('Manager')
  const [packages, setPackages] = useState<ManagerPackage[]>([])
  const [clients, setClients] = useState<ManagerClientOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [stage, setStage] = useState<StageKey | 'all'>('all')
  const [sortAsc, setSortAsc] = useState(true)
  const [pkg, setPkg] = useState<ManagerPackage | null>(null)
  const [client, setClient] = useState<ManagerClientOption | null>(null)
  const [name, setName] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [created, setCreated] = useState<CreatedManagerProject | null>(null)

  useEffect(() => {
    let mounted = true
    Promise.all([getCurrentUser(), getAllActiveManagerPackages(), getManagerClientOptions()])
      .then(([user, pkgs, cls]) => {
        if (!mounted) return
        setManagerName(user.name)
        setPackages(pkgs)
        setClients(cls)
      })
      .catch((e: Error) => { if (mounted) setError(e.message) })
      .finally(() => { if (mounted) setLoading(false) })
    return () => { mounted = false }
  }, [])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return packages
      .filter((p) => stage === 'all' || p[`include_${stage}`])
      .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.description ?? '').toLowerCase().includes(q))
      .sort((a, b) => (sortAsc ? 1 : -1) * a.name.localeCompare(b.name, 'id'))
  }, [packages, query, stage, sortAsc])

  const canConfirm = Boolean(pkg && client && name.trim()) && !saving

  const confirm = async () => {
    if (!pkg || !client || !name.trim()) return
    setSaving(true)
    setError(null)
    try {
      setCreated(await createManagerProject({ package_id: pkg.id, client_id: client.id, name: name.trim() }))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const step = created ? 2 : 1

  return (
    <div className="manager-shell">
      <ManagerSideNav managerName={managerName} />
      <main className="manager-main pc-page">
        <UpperNavBar path="/project" title="Buat Project" />
        <div className="pc-content">
          <div className="pc-top">
            <button className="pc-back" onClick={() => navigate('/project')} type="button"><Icon name="chevron-left" size={16} /> Kembali ke Daftar Project</button>
            <ol aria-label="Langkah" className="pc-stepper">
              <li className={step === 1 ? 'is-active' : 'is-done'}><span>{step > 1 ? <Icon name="check" size={14} /> : 1}</span> Paket &amp; Klien</li>
              <li aria-hidden="true" className="pc-stepper__line" />
              <li className={step === 2 ? 'is-active' : ''}><span>2</span> Detail &amp; Pembayaran</li>
            </ol>
          </div>

          {error ? <p className="pc-error" role="alert">{error}</p> : null}

          {created ? (
            <section className="pc-done">
              <div className="pc-done__icon"><Icon name="badge-check" size={32} /></div>
              <h2>Project berhasil dibuat</h2>
              <p><strong>{created.project.name}</strong> untuk {created.project.client_name}. Invoice sudah diterbitkan dan bisa dibayar klien dari portal client.</p>
              <dl>
                <div><dt>Kode Project</dt><dd>{created.project.code}</dd></div>
                <div><dt>No. Invoice</dt><dd>{created.invoice.invoice_number}</dd></div>
                <div><dt>Total</dt><dd>{rupiah(Number(created.invoice.total))}</dd></div>
                <div><dt>Jatuh Tempo</dt><dd>{created.invoice.due_date ?? '-'}</dd></div>
                <div><dt>Status</dt><dd>Menunggu Pembayaran</dd></div>
              </dl>
              <div className="pc-done__actions">
                <Button onClick={() => navigate('/project')} variant="outlined">Ke Daftar Project</Button>
                <Button onClick={() => { setCreated(null); setPkg(null); setClient(null); setName('') }}>Buat Project Lain</Button>
              </div>
            </section>
          ) : (
            <div className="pc-grid">
              <section aria-label="Pilih paket" className="pc-packages">
                <div className="pc-toolbar">
                  <div className="pc-search">
                    <Icon name="search" size={16} />
                    <input aria-label="Cari paket" onChange={(e) => setQuery(e.target.value)} placeholder="Cari paket..." value={query} />
                  </div>
                  <button className="pc-sort" onClick={() => setSortAsc((v) => !v)} type="button"><Icon name="sliders" size={14} /> {sortAsc ? 'A-Z' : 'Z-A'}</button>
                </div>
                <div className="pc-tabs" role="tablist">
                  {[{ key: 'all' as const, label: 'Semua Paket' }, ...STAGES].map((t) => (
                    <button aria-selected={stage === t.key} className={stage === t.key ? 'is-active' : ''} key={t.key} onClick={() => setStage(t.key)} role="tab" type="button">{t.label}</button>
                  ))}
                </div>
                {loading ? <p className="pc-empty">Memuat paket...</p> : visible.length === 0 ? <p className="pc-empty">Tidak ada paket aktif yang cocok.</p> : (
                  <div className="pc-cards">
                    {visible.map((p) => (
                      <button aria-pressed={pkg?.id === p.id} className={`pc-card${pkg?.id === p.id ? ' is-selected' : ''}`} key={p.id} onClick={() => setPkg(p)} type="button">
                        <span className="pc-card__head">
                          <strong>{p.name}</strong>
                          {pkg?.id === p.id ? <span className="pc-card__check"><Icon name="check" size={14} /></span> : null}
                        </span>
                        <span className="pc-card__desc">{p.description || 'Tanpa deskripsi'}</span>
                        <StageChips pkg={p} />
                        <span className="pc-card__price">{rupiah(p.price)}</span>
                        <PackageMeta pkg={p} />
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <aside className="pc-summary">
                <h2>Ringkasan Proyek</h2>
                <div className="pc-summary__block">
                  <h3>Paket yang dipilih</h3>
                  {pkg ? (
                    <div className="pc-picked">
                      <div className="pc-picked__head">
                        <strong>{pkg.name}</strong>
                        <button aria-label="Hapus paket" className="pc-icon-btn" onClick={() => setPkg(null)} type="button"><Icon name="close" size={14} /></button>
                      </div>
                      <StageChips pkg={pkg} />
                      <PackageMeta pkg={pkg} />
                      <span className="pc-card__price">{rupiah(pkg.price)}</span>
                    </div>
                  ) : (
                    <div className="pc-placeholder"><Icon name="package" size={22} /><span>Kamu belum memilih paket</span></div>
                  )}
                </div>
                <div className="pc-summary__block">
                  <div className="pc-summary__row">
                    <h3>Klien</h3>
                    <button className="pc-link" onClick={() => setPickerOpen(true)} type="button">{client ? 'Ganti' : 'Pilih Klien'}</button>
                  </div>
                  {client ? (
                    <div className="pc-picked pc-picked--client">
                      <Avatar name={client.name} />
                      <span className="pc-client-row__text"><strong>{client.name}</strong><small>{client.phone || client.email || '-'}</small></span>
                      <button aria-label="Hapus klien" className="pc-icon-btn" onClick={() => setClient(null)} type="button"><Icon name="close" size={14} /></button>
                    </div>
                  ) : (
                    <button className="pc-placeholder pc-placeholder--btn" onClick={() => setPickerOpen(true)} type="button"><Icon name="user" size={22} /><span>Belum ada klien dipilih</span></button>
                  )}
                </div>
                <div className="pc-summary__block">
                  <label className="pc-label" htmlFor="pc-name">Nama Project</label>
                  <input className="pc-input" id="pc-name" maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Album Senja" value={name} />
                </div>
                <Button className="pc-confirm" disabled={!canConfirm} onClick={() => void confirm()}>{saving ? 'Membuat...' : 'Konfirmasi'}</Button>
              </aside>
            </div>
          )}
        </div>
      </main>
      {pickerOpen ? <ClientPickerModal clients={clients} initial={client?.id ?? null} onClose={() => setPickerOpen(false)} onPick={(c) => { setClient(c); setPickerOpen(false) }} /> : null}
    </div>
  )
}
