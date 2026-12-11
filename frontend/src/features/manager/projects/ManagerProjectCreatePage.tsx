import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ManagerSideNav, UpperNavBar } from '../../../components/layout'
import { Button, Icon, ManagerPackageCard } from '../../../components/ui'
import { getCurrentUser } from '../../../lib/auth-api'
import { createManagerProject, getAllActiveManagerPackages, getManagerBasePrices, getManagerClientOptions, previewProjectCoupon } from '../../../lib/manager-packages-api'
import type { CreatedManagerProject, ManagerBasePrice, ManagerClientOption, ManagerPackage, ProjectCouponPreview, ProjectPaymentMethod, ProjectPaymentPlan } from '../../../lib/manager-packages-api'
import { managerRequest, type Collection } from '../workspace/manager-api'
import { ProjectPaymentHold, type HoldOutcome } from './ProjectPaymentHold'
import { ProjectScheduleStep } from './ProjectScheduleStep'
import { slotPayload, type ScheduleValue, type SlotState } from './project-schedule'
import '../dashboard/ManagerDashboard.css'
import './ManagerProjectCreatePage.css'

type StageKey = 'recording' | 'editing' | 'mixing' | 'mastering'
const STAGES: { key: StageKey; label: string }[] = [
  { key: 'recording', label: 'Recording' },
  { key: 'editing', label: 'Editing' },
  { key: 'mixing', label: 'Mixing' },
  { key: 'mastering', label: 'Mastering' },
]

const rupiah = (value: number) => `Rp ${new Intl.NumberFormat('id-ID').format(value)}`
const METHODS: { key: ProjectPaymentMethod; label: string; hint: string }[] = [
  { key: 'cash', label: 'Tunai', hint: 'Bayar langsung di studio' },
  { key: 'transfer', label: 'Transfer / VA', hint: 'Virtual account bank' },
  { key: 'qris', label: 'QRIS', hint: 'Scan QR semua e-wallet' },
  { key: 'ewallet', label: 'E-Wallet', hint: 'GoPay, OVO, DANA, dll.' },
]
const stageLabel = (key: StageKey) => STAGES.find((item) => item.key === key)?.label ?? key
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?'

function Avatar({ name }: { name: string }) {
  return <span aria-hidden="true" className="pc-avatar">{initials(name)}</span>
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
  const [wizard, setWizard] = useState<1 | 2 | 3>(1)
  const [schedule, setSchedule] = useState<ScheduleValue>({ roomId: '', date: '', start: '10:00', end: '13:00' })
  const [slot, setSlot] = useState<SlotState>({ kind: 'idle' })
  const [titles, setTitles] = useState<string[]>([])
  const [outcome, setOutcome] = useState<HoldOutcome | null>(null)
  const [basePrices, setBasePrices] = useState<ManagerBasePrice[]>([])
  const [poPercentage, setPoPercentage] = useState(50)
  const [method, setMethod] = useState<ProjectPaymentMethod>('cash')
  const [plan, setPlan] = useState<ProjectPaymentPlan>('dp')
  const [couponInput, setCouponInput] = useState('')
  const [coupon, setCoupon] = useState<ProjectCouponPreview | null>(null)
  const [couponError, setCouponError] = useState('')
  const [couponBusy, setCouponBusy] = useState(false)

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
    getManagerBasePrices().then((prices) => { if (mounted) setBasePrices(prices) }).catch(() => undefined)
    managerRequest<Collection>('settings').then((result) => {
      const value = Number(result.data.find((row) => row.key === 'po_percentage')?.value)
      if (mounted && value > 0 && value <= 100) setPoPercentage(value)
    }).catch(() => undefined)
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

  // Rincian harga per tahap (rumus sama dengan backend): Recording per jam, tahap lain per lagu.
  const breakdown = pkg ? STAGES.filter((item) => pkg[`include_${item.key}`]).map((item) => {
    const rate = basePrices.find((price) => price.stage === item.key)?.price ?? 0
    const perHour = item.key === 'recording'
    const quantity = perHour ? pkg.recording_hours : pkg.track_count
    return { key: item.key, label: item.label, quantity, unit: perHour ? 'Jam' : 'Lagu', rate, total: rate * quantity }
  }) : []
  const subtotal = pkg?.price ?? 0
  const discount = coupon?.discount ?? 0
  const total = Math.max(0, subtotal - discount)
  const payNow = plan === 'dp' ? Math.min(total, Math.max(1, Math.round(total * poPercentage / 100))) : total
  const poLabel = `${Number.isInteger(poPercentage) ? poPercentage : poPercentage.toFixed(1)}%`

  const applyCoupon = async () => {
    if (!pkg || !client || !couponInput.trim()) return
    setCouponBusy(true)
    setCouponError('')
    try {
      setCoupon(await previewProjectCoupon({ coupon_code: couponInput.trim(), package_id: pkg.id, client_id: client.id }))
    } catch (e) {
      setCoupon(null)
      const failure = e as Error & { errors?: Record<string, string[]> }
      setCouponError(failure.errors?.coupon_code?.[0] ?? failure.message)
    } finally {
      setCouponBusy(false)
    }
  }

  const confirm = async () => {
    if (!pkg || !client || !name.trim()) return
    setSaving(true)
    setError(null)
    try {
      setOutcome(null)
      setCreated(await createManagerProject({ package_id: pkg.id, client_id: client.id, name: name.trim(), payment_plan: plan, payment_method: method, track_titles: titles.map((t) => t.trim()), recording: pkg.include_recording ? slotPayload(schedule) : null, ...(coupon ? { coupon_code: coupon.code } : {}) }))
    } catch (e) {
      const failure = e as Error & { errors?: Record<string, string[]> }
      setError(failure.errors?.coupon_code?.[0] ?? failure.message)
    } finally {
      setSaving(false)
    }
  }

  const resetAll = () => { setCreated(null); setOutcome(null); setWizard(1); setTitles([]); setSlot({ kind: 'idle' }); setSchedule({ roomId: '', date: '', start: '10:00', end: '13:00' }); setPkg(null); setClient(null); setName(''); setCoupon(null); setCouponInput(''); setCouponError(''); setMethod('cash'); setPlan('dp') }
  const step = created ? 4 : wizard
  const retry = () => { setCreated(null); setOutcome(null); setWizard(2) }
  const steps = ['Paket & Klien', 'Jadwal & Track', 'Pembayaran', 'Tunggu Pembayaran']

  return (
    <div className="manager-shell">
      <ManagerSideNav managerName={managerName} />
      <main className="manager-main pc-page">
        <UpperNavBar path="/project" title="Buat Project" />
        <div className="pc-content">
          <div className="pc-top">
            {(wizard === 2 || wizard === 3) && !created
              ? <button className="pc-back pc-back--primary" onClick={() => setWizard(wizard === 3 ? 2 : 1)} type="button"><Icon name="arrow-right" size={20} /> Kembali ke {wizard === 3 ? 'jadwal & track' : 'pilih paket & klien'}</button>
              : <button className="pc-back" onClick={() => navigate('/project')} type="button"><Icon name="chevron-left" size={16} /> Kembali ke Daftar Project</button>}
            <ol aria-label="Langkah" className="pc-stepper">
              {steps.map((label, index) => { const n = index + 1; const done = step > n || (n === 4 && outcome === 'paid'); return <li className={done ? 'is-done' : step === n ? 'is-active' : ''} key={label}>{index > 0 && <i aria-hidden="true" className="pc-stepper__line" />}<span>{done ? <Icon name="check" size={16} /> : n}</span> {label}</li> })}
            </ol>
          </div>

          {error ? <p className="pc-error" role="alert">{error}</p> : null}

          {created && outcome === null ? (
            <ProjectPaymentHold created={created} onDone={setOutcome} />
          ) : created && outcome === 'cancelled' ? (
            <section className="pc-done pc-done--failed">
              <div className="pc-done__icon"><Icon name="close" size={32} /></div>
              <h2>Project tidak dibuat</h2>
              <p>Pembayaran untuk <strong>{created.project.name}</strong> tidak diterima sampai batas waktu atau dibatalkan. Slot rekaman sudah dilepas dan invoice {created.invoice.invoice_number} dibatalkan.</p>
              <div className="pc-done__actions">
                <Button onClick={() => navigate('/project')} variant="outlined">Ke Daftar Project</Button>
                <Button onClick={retry}>Ulangi Pembayaran</Button>
              </div>
            </section>
          ) : created ? (
            <section className="pc-done">
              <div className="pc-done__icon"><Icon name="badge-check" size={32} /></div>
              <h2>Project berhasil dibuat</h2>
              <p>Pembayaran diterima. <strong>{created.project.name}</strong> untuk {created.project.client_name} sekarang menunggu penugasan operator.</p>
              <dl>
                <div><dt>Kode Project</dt><dd>{created.project.code}</dd></div>
                <div><dt>No. Invoice</dt><dd>{created.invoice.invoice_number}</dd></div>
                <div><dt>Harga Project</dt><dd>{rupiah(Number(created.project.price))}</dd></div>
                <div><dt>Dibayar</dt><dd>{rupiah(Number(created.invoice.total))}</dd></div>
                <div><dt>Status</dt><dd>Perlu Assign Operator</dd></div>
              </dl>
              <div className="pc-done__actions">
                <Button onClick={resetAll} variant="outlined">Buat Project Lain</Button>
                <Button leadingIcon="account-box" onClick={() => navigate(`/project/${created.project.id}`)}>Pilih Operator</Button>
              </div>
            </section>
          ) : wizard === 2 && pkg && client ? (
            <ProjectScheduleStep onBack={() => setWizard(1)} onNext={() => { setError(null); setWizard(3) }} pkg={pkg} schedule={schedule} setSchedule={setSchedule} setSlot={setSlot} setTitles={setTitles} slot={slot} titles={titles} />
          ) : wizard === 3 && pkg && client ? (
            <div className="pc-grid pc-grid--detail">
              <div className="pc-detail-main">
                <div className="pc-detail-cards">
                  <section className="pc-box" aria-label="Detail paket">
                    <div className="pc-box__head"><h3>Detail Paket</h3>{breakdown[0] && <span className={`pc-stage-badge is-${breakdown[0].key}`}>{breakdown.length > 1 ? `${breakdown.length} tahap` : breakdown[0].label}</span>}</div>
                    <h4>{pkg.name}</h4>
                    <dl className="pc-facts">
                      <div><dt>Durasi</dt><dd>{pkg.include_recording ? `${pkg.recording_hours} jam` : 'Tanpa rekaman'}</dd></div>
                      <div><dt>Isi paket</dt><dd>{pkg.track_count} lagu</dd></div>
                      <div><dt>Tahapan</dt><dd>{breakdown.map((item) => stageLabel(item.key)).join(', ') || '—'}</dd></div>
                      <div><dt>Harga</dt><dd className="is-price">{rupiah(subtotal)}</dd></div>
                    </dl>
                  </section>
                  <section className="pc-box" aria-label="Detail klien">
                    <h3>Detail Klien</h3>
                    <div className="pc-detail-client"><Avatar name={client.name} /><strong>{client.name}</strong></div>
                    <dl className="pc-facts">
                      <div><dt>Email</dt><dd>{client.email ?? '—'}</dd></div>
                      <div><dt>No. HP</dt><dd>{client.phone ?? '—'}</dd></div>
                      <div><dt>Project</dt><dd>{name.trim()}</dd></div>
                    </dl>
                  </section>
                </div>
                <section className="pc-box" aria-label="Metode pembayaran">
                  <h3 className="pc-box__title">Metode Pembayaran</h3>
                  <p className="pc-box__hint">Pilih cara klien membayar proyek ini</p>
                  <div className="pc-methods" role="radiogroup" aria-label="Metode pembayaran">
                    {METHODS.map((item) => <label className={`pc-method${method === item.key ? ' is-selected' : ''}`} key={item.key}><input checked={method === item.key} name="pc-method" onChange={() => setMethod(item.key)} type="radio" /><strong>{item.label}</strong><small>{item.hint}</small></label>)}
                  </div>
                  <h4 className="pc-overline">Jenis Pembayaran</h4>
                  <p className="pc-box__hint">Bayar uang muka atau lunas di awal</p>
                  <div className="pc-plans" role="radiogroup" aria-label="Jenis pembayaran">
                    <button aria-checked={plan === 'dp'} className={plan === 'dp' ? 'is-active' : ''} onClick={() => setPlan('dp')} role="radio" type="button">DP {poLabel}</button>
                    <button aria-checked={plan === 'full'} className={plan === 'full' ? 'is-active' : ''} onClick={() => setPlan('full')} role="radio" type="button">Lunas</button>
                  </div>
                </section>
              </div>

              <aside className="pc-summary pc-pay">
                <h2>Ringkasan Pembayaran</h2>
                {breakdown.length > 0 && <div className="pc-breakdown">
                  {breakdown.map((item) => <div className="pc-breakdown__line" key={item.key}><div><strong>{item.label}</strong><small>{item.quantity} {item.unit} x {rupiah(item.rate)}</small></div><span>{rupiah(item.total)}</span></div>)}
                  <div className="pc-breakdown__total"><strong>Harga Paket</strong><span>{rupiah(subtotal)}</span></div>
                </div>}
                <label className="pc-overline" htmlFor="pc-coupon">Kode Kupon</label>
                <div className="pc-coupon">
                  <input className="pc-input" id="pc-coupon" maxLength={24} onChange={(e) => { setCouponInput(e.target.value.toUpperCase()); if (coupon) setCoupon(null); setCouponError('') }} placeholder="Masukkan kode" value={couponInput} />
                  <button className="pc-coupon__apply" disabled={!couponInput.trim() || couponBusy} onClick={() => void applyCoupon()} type="button">{couponBusy ? 'Memeriksa…' : 'Terapkan'}</button>
                </div>
                {couponError && <p className="pc-coupon__error" role="alert">{couponError}</p>}
                <dl className="pc-pay__rows">
                  <div><dt>Potongan kupon</dt><dd className="is-discount">{rupiah(discount)}</dd></div>
                  <div><dt>Metode</dt><dd>{METHODS.find((item) => item.key === method)?.label}</dd></div>
                </dl>
                <div className="pc-pay__total"><span>Total</span><strong>{rupiah(total)}</strong></div>
                <div className="pc-pay__now"><span>Dibayar sekarang</span><strong>{rupiah(payNow)}</strong></div>
                {plan === 'dp' && total > payNow && <p className="pc-pay__note">Sisa {rupiah(total - payNow)} ditagih otomatis saat produksi selesai.</p>}
                <Button className="pc-confirm" disabled={saving} onClick={() => void confirm()}>{saving ? 'Membuat...' : 'Buat & Tunggu Pembayaran'}</Button>
                <Button className="pc-confirm" disabled={saving} onClick={() => setWizard(2)} variant="outlined">Kembali</Button>
              </aside>
            </div>
          ) : (
            <div className="pc-grid">
              <section aria-label="Pilih paket" className="pc-packages">
                <div className="pc-toolbar">
                  <div className="pc-search">
                    <Icon name="search" size={16} />
                    <input aria-label="Cari paket" onChange={(e) => setQuery(e.target.value)} placeholder="Cari paket..." value={query} />
                  </div>
                  <button className="pc-sort" onClick={() => setSortAsc((v) => !v)} type="button"><Icon name={sortAsc ? 'arrow-down-right' : 'arrow-up-right'} size={14} /> {sortAsc ? 'A-Z' : 'Z-A'}</button>
                </div>
                <div className="pc-tabs" role="tablist">
                  {[{ key: 'all' as const, label: 'Semua Paket' }, ...STAGES].map((t) => (
                    <button aria-selected={stage === t.key} className={stage === t.key ? 'is-active' : ''} key={t.key} onClick={() => setStage(t.key)} role="tab" type="button">{t.label} ({t.key === 'all' ? packages.length : packages.filter((p) => p[`include_${t.key}`]).length})</button>
                  ))}
                </div>
                {loading ? <p className="pc-empty">Memuat paket...</p> : visible.length === 0 ? <p className="pc-empty">Tidak ada paket aktif yang cocok.</p> : (
                  <div className="pc-cards">
                    {visible.map((p) => (
                      <div className={`pc-card${pkg?.id === p.id ? ' is-selected' : ''}`} key={p.id}>
                        <ManagerPackageCard item={p} onMenu={() => setPkg(p)} onSelect={() => setPkg(p)} />
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <aside className="pc-summary">
                <h2>Ringkasan Proyek</h2>
                <div className="pc-summary__block">
                  <h3>Paket yang dipilih</h3>
                  {pkg ? (
                    <div className="pc-picked-package">
                      <ManagerPackageCard item={pkg} onMenu={() => setPkg(null)} onSelect={() => undefined} />
                      <button aria-label="Hapus paket" className="pc-icon-btn pc-picked-package__remove" onClick={() => setPkg(null)} type="button"><Icon name="close" size={14} /></button>
                    </div>
                  ) : (
                    <div className="pc-placeholder pc-placeholder--tall"><span>Belum ada paket yang dipilih.<br />Pilih paket disebelah kiri</span></div>
                  )}
                </div>
                <div className="pc-summary__block">
                  <div className="pc-summary__row">
                    <h3>Klien</h3>
                    {client ? <button className="pc-link" onClick={() => setPickerOpen(true)} type="button">Ganti</button> : null}
                  </div>
                  {client ? (
                    <div className="pc-picked pc-picked--client">
                      <Avatar name={client.name} />
                      <span className="pc-client-row__text"><strong>{client.name}</strong><small>{client.phone || client.email || '-'}</small></span>
                      <button aria-label="Hapus klien" className="pc-icon-btn" onClick={() => setClient(null)} type="button"><Icon name="close" size={14} /></button>
                    </div>
                  ) : (
                    <button className="pc-placeholder pc-placeholder--btn" onClick={() => setPickerOpen(true)} type="button">Pilih Klien</button>
                  )}
                </div>
                <div className="pc-summary__block">
                  <label className="pc-label" htmlFor="pc-name">Nama Project</label>
                  <input className="pc-input" id="pc-name" maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Album Senja" value={name} />
                </div>
                <Button className="pc-confirm" disabled={!canConfirm} onClick={() => { setError(null); if (pkg && titles.length !== pkg.track_count) setTitles(Array.from({ length: Math.max(1, pkg.track_count) }, (_, i) => titles[i] ?? '')); setWizard(2) }}>Lanjut</Button>
              </aside>
            </div>
          )}
        </div>
      </main>
      {pickerOpen ? <ClientPickerModal clients={clients} initial={client?.id ?? null} onClose={() => setPickerOpen(false)} onPick={(c) => { setClient(c); setPickerOpen(false) }} /> : null}
    </div>
  )
}
