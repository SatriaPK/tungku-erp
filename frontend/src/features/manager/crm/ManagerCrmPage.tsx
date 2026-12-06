import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Badge, Button, Icon, type BadgeTone, type IconName } from '../../../components/ui'
import { managerRequest, type Collection } from '../workspace/manager-api'
import './ManagerCrmPage.css'

type Tab = 'clients' | 'recommendations' | 'campaigns'
type Client = { id: number; name: string; email: string; phone?: string; is_active: boolean; crm_consent: boolean }
type Recommendation = { id: number; name: string; email: string; last_paid_at: string | null }
type CampaignStatus = 'draft' | 'sending' | 'sent' | 'failed'
type Campaign = { id: number; name: string; message: string; package_id: number | null; status: CampaignStatus; created_at: string; recipient_counts: { total: number; pending: number; sent: number; failed: number } }
type Pkg = { id: number; name: string; price: number; is_active?: boolean }

const CAMPAIGN_STATUS: Record<CampaignStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  sending: { label: 'Diproses', tone: 'orange' },
  sent: { label: 'Terkirim', tone: 'success' },
  failed: { label: 'Gagal', tone: 'error' },
}
const MAX_RECIPIENTS = 500
const dateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
const formatDate = (value?: string | null) => { if (!value) return '—'; const d = new Date(value); return Number.isNaN(d.getTime()) ? value : dateFmt.format(d) }
const rupiah = (value: number) => `Rp ${new Intl.NumberFormat('id-ID').format(Math.round(value))}`
const daysSince = (value: string | null) => value ? Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000)) : null
const errorText = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback

export default function ManagerCrmPage() {
  const [tab, setTab] = useState<Tab>('clients')
  const [wizard, setWizard] = useState<{ preselect: number[] } | null>(null)
  const [campaignVersion, setCampaignVersion] = useState(0)

  return (
    <div className="crm-page">
      <section className="crm-card">
        <nav className="crm-tabs" role="tablist" aria-label="CRM">
          {([['clients', 'Klien'], ['recommendations', 'Rekomendasi'], ['campaigns', 'Kampanye']] as const).map(([value, label]) => (
            <button key={value} type="button" role="tab" aria-selected={tab === value} className={tab === value ? 'is-active' : ''} onClick={() => setTab(value)}>{label}</button>
          ))}
        </nav>
        {tab === 'clients' && <ClientsTab />}
        {tab === 'recommendations' && <RecommendationsTab pick={(id) => setWizard({ preselect: [id] })} />}
        {tab === 'campaigns' && <CampaignsTab version={campaignVersion} create={() => setWizard({ preselect: [] })} />}
      </section>
      {wizard && <CampaignWizard preselect={wizard.preselect} close={() => setWizard(null)} done={() => { setWizard(null); setTab('campaigns'); setCampaignVersion((v) => v + 1) }} />}
    </div>
  )
}

function useClients(version = 0) {
  const [state, setState] = useState<{ version: number; rows: Client[]; error: string } | null>(null)
  useEffect(() => {
    let active = true
    void managerRequest<{ data: Client[] }>('clients').then((r) => { if (active) setState({ version, rows: r.data ?? [], error: '' }) })
      .catch((cause: unknown) => { if (active) setState({ version, rows: [], error: errorText(cause, 'Klien tidak dapat dimuat.') }) })
    return () => { active = false }
  }, [version])
  return { rows: state?.rows ?? [], error: state?.error ?? '', loading: state?.version !== version }
}

function ClientsTab() {
  const [version, setVersion] = useState(0)
  const { rows, error, loading } = useClients(version)
  const [search, setSearch] = useState('')
  const [account, setAccount] = useState<'' | 'active' | 'inactive'>('')
  const [consent, setConsent] = useState<'' | 'yes' | 'no'>('')
  const [detail, setDetail] = useState<Client | null>(null)
  const [adding, setAdding] = useState(false)
  const q = search.trim().toLowerCase()
  const filtered = rows.filter((c) => (!q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q))
    && (!account || (account === 'active') === c.is_active) && (!consent || (consent === 'yes') === c.crm_consent))

  return (
    <>
      <div className="crm-toolbar">
        <label className="crm-search"><Icon name="search" size={20} aria-hidden="true" /><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama atau email" aria-label="Cari nama atau email" /></label>
        <select className="crm-select" value={account} onChange={(e) => setAccount(e.target.value as typeof account)} aria-label="Status akun">
          <option value="">Status akun: Semua</option><option value="active">Status akun: Aktif</option><option value="inactive">Status akun: Nonaktif</option>
        </select>
        <select className="crm-select" value={consent} onChange={(e) => setConsent(e.target.value as typeof consent)} aria-label="Persetujuan email">
          <option value="">Persetujuan email: Semua</option><option value="yes">Persetujuan email: Setuju</option><option value="no">Persetujuan email: Belum/Dicabut</option>
        </select>
        <Button leadingIcon="plus" className="crm-primary" onClick={() => setAdding(true)}>Tambah Klien</Button>
      </div>
      <div className="crm-table-scroll">
        <table className="crm-table">
          <thead><tr><th>Nama</th><th>Email</th><th>Status akun</th><th>Persetujuan email</th><th>Aksi</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={5} className="crm-state">Memuat klien...</td></tr>
              : error ? <tr><td colSpan={5} className="crm-state" role="alert">{error}</td></tr>
                : filtered.length === 0 ? <tr><td colSpan={5} className="crm-state">Tidak ada klien yang cocok.</td></tr>
                  : filtered.map((c) => (
                    <tr key={c.id}>
                      <td>{c.name}</td><td>{c.email}</td>
                      <td><AccountBadge active={c.is_active} /></td>
                      <td><ConsentBadge consent={c.crm_consent} /></td>
                      <td><button type="button" className="crm-link" onClick={() => setDetail(c)}>Detail</button></td>
                    </tr>
                  ))}
          </tbody>
        </table>
      </div>
      <p className="crm-count">{filtered.length} klien</p>
      {detail && <ClientDetail client={detail} close={() => setDetail(null)} />}
      {adding && <AddClient close={() => setAdding(false)} saved={() => { setAdding(false); setVersion((v) => v + 1) }} />}
    </>
  )
}

function AccountBadge({ active }: { active: boolean }) {
  return <Badge tone={active ? 'success' : 'neutral'} className="crm-badge">{active ? 'Aktif' : 'Nonaktif'}</Badge>
}
function ConsentBadge({ consent }: { consent: boolean }) {
  return <Badge tone={consent ? 'success' : 'neutral'} className="crm-badge">{consent ? 'Setuju' : 'Belum setuju'}</Badge>
}

function ClientDetail({ client, close }: { client: Client; close: () => void }) {
  const eligible = client.is_active && client.crm_consent
  return (
    <Modal title="Detail Klien" close={close} footer={<Button onClick={close}>Tutup</Button>}>
      <dl className="crm-dl">
        <div className="crm-dl__full"><dt>Nama lengkap</dt><dd>{client.name}</dd></div>
        <div className="crm-dl__full"><dt>Email</dt><dd>{client.email}</dd></div>
        <div><dt>Status akun</dt><dd>{client.is_active ? 'Aktif' : 'Nonaktif'}</dd></div>
        <div><dt>Persetujuan email</dt><dd>{client.crm_consent ? 'Setuju' : 'Belum setuju'}</dd></div>
      </dl>
      <p className="crm-note">{eligible ? 'Klien memenuhi syarat persetujuan email.' : client.is_active ? 'Klien belum menyetujui email CRM, jadi tidak dapat dipilih untuk kampanye.' : 'Akun nonaktif tidak dapat menerima kampanye.'}</p>
    </Modal>
  )
}

function randomPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!#$%&*'
  const bytes = new Uint32Array(12)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}

function AddClient({ close, saved }: { close: () => void; saved: () => void }) {
  const [form, setForm] = useState({ name: '', email: '', password: randomPassword(), phone: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))
  async function submit() {
    setBusy(true); setErrors({})
    try {
      await managerRequest('clients', 'POST', form)
      saved()
    } catch (cause) {
      const fields = (cause as { errors?: Record<string, string[]> })?.errors
      setErrors(fields ? Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v[0]])) : { form: errorText(cause, 'Akun tidak dapat dibuat.') })
      setBusy(false)
    }
  }
  return (
    <Modal title="Tambah Klien" close={close} footer={<><Button variant="outlined" onClick={close}>Batal</Button><Button disabled={busy || !form.name || !form.email || !form.phone || form.password.length < 8} onClick={() => void submit()}>{busy ? 'Membuat...' : 'Buat Akun'}</Button></>}>
      <div className="crm-form">
        <label>Nama Lengkap<input value={form.name} onChange={set('name')} placeholder="Masukkan nama lengkap" maxLength={255} />{errors.name && <small role="alert">{errors.name}</small>}</label>
        <label>Email<input type="email" value={form.email} onChange={set('email')} placeholder="nama@contoh.com" />{errors.email && <small role="alert">{errors.email}</small>}</label>
        <label>Kata sandi
          <span className="crm-form__inline"><input value={form.password} onChange={set('password')} autoComplete="new-password" /><button type="button" className="crm-outline" onClick={() => setForm((f) => ({ ...f, password: randomPassword() }))}>Acak ulang</button></span>
          <span className="crm-hint">Dibuat otomatis dan bisa diedit.</span>{errors.password && <small role="alert">{errors.password}</small>}
        </label>
        <label>Nomor Telepon<input inputMode="tel" value={form.phone} onChange={set('phone')} placeholder="08xx xxxx xxxx" />{errors.phone && <small role="alert">{errors.phone}</small>}</label>
        <p className="crm-note">Akun baru belum memiliki persetujuan email CRM.</p>
        {errors.form && <p className="crm-error" role="alert">{errors.form}</p>}
      </div>
    </Modal>
  )
}

function RecommendationsTab({ pick }: { pick: (id: number) => void }) {
  const [state, setState] = useState<{ rows: Recommendation[]; error: string } | null>(null)
  useEffect(() => {
    void managerRequest<Collection>('crm/recommendations?per_page=100').then((r) => setState({ rows: (r.data ?? []) as unknown as Recommendation[], error: '' }))
      .catch((cause: unknown) => setState({ rows: [], error: errorText(cause, 'Rekomendasi tidak dapat dimuat.') }))
  }, [])
  const rows = state?.rows ?? []
  return (
    <>
      <div className="crm-rec-head">
        <div><strong>Klien tidak bertransaksi ≥ 90 hari</strong><span>Berdasarkan transaksi lunas terakhir.</span></div>
        <div className="crm-rec-head__count"><span>{rows.length} klien</span><span>{rows.length} memenuhi syarat kirim</span></div>
      </div>
      <div className="crm-subhead"><strong>Klien yang direkomendasikan</strong><span>Per {dateFmt.format(new Date())}</span></div>
      <div className="crm-table-scroll">
        <table className="crm-table">
          <thead><tr><th>Nama</th><th>Transaksi lunas terakhir</th><th>Tidak bertransaksi</th><th>Persetujuan email</th><th>Aksi</th></tr></thead>
          <tbody>
            {state === null ? <tr><td colSpan={5} className="crm-state">Memuat rekomendasi...</td></tr>
              : state.error ? <tr><td colSpan={5} className="crm-state" role="alert">{state.error}</td></tr>
                : rows.length === 0 ? <tr><td colSpan={5} className="crm-state">Belum ada klien yang perlu disapa kembali.</td></tr>
                  : rows.map((r) => (
                    <tr key={r.id}>
                      <td>{r.name}</td><td>{formatDate(r.last_paid_at)}</td><td>{daysSince(r.last_paid_at) ?? '—'} hari</td>
                      <td><ConsentBadge consent /></td>
                      <td><button type="button" className="crm-outline crm-outline--sm" onClick={() => pick(r.id)}>Pilih untuk kampanye</button></td>
                    </tr>
                  ))}
          </tbody>
        </table>
      </div>
      <p className="crm-count">{rows.length} klien</p>
    </>
  )
}

function CampaignsTab({ version, create }: { version: number; create: () => void }) {
  const [state, setState] = useState<{ version: number; rows: Campaign[]; error: string } | null>(null)
  const [detail, setDetail] = useState<Campaign | null>(null)
  useEffect(() => {
    let active = true
    void managerRequest<Collection>('crm/campaigns?per_page=100').then((r) => { if (active) setState({ version, rows: (r.data ?? []) as unknown as Campaign[], error: '' }) })
      .catch((cause: unknown) => { if (active) setState({ version, rows: [], error: errorText(cause, 'Kampanye tidak dapat dimuat.') }) })
    return () => { active = false }
  }, [version])
  const rows = state?.rows ?? []
  const count = (s: CampaignStatus) => rows.filter((r) => r.status === s).length
  const stats: { label: string; status: CampaignStatus; icon: IconName }[] = [
    { label: 'Draft', status: 'draft', icon: 'file' }, { label: 'Diproses', status: 'sending', icon: 'clock' },
    { label: 'Terkirim', status: 'sent', icon: 'check' }, { label: 'Gagal', status: 'failed', icon: 'error-outline' },
  ]
  return (
    <>
      <div className="crm-stats">
        {stats.map((s) => <article key={s.status} className="crm-stat"><div><span>{s.label}</span><strong>{state ? count(s.status) : '—'}</strong></div><span className={`crm-stat__icon crm-stat__icon--${s.status}`}><Icon name={s.icon} size={24} aria-hidden="true" /></span></article>)}
      </div>
      <div className="crm-subhead crm-subhead--action"><strong>Daftar kampanye</strong><Button leadingIcon="plus" className="crm-primary" onClick={create}>Buat Kampanye</Button></div>
      <div className="crm-table-scroll">
        <table className="crm-table">
          <thead><tr><th>Nama kampanye</th><th>Tanggal dibuat</th><th>Status</th><th>Penerima</th><th>Aksi</th></tr></thead>
          <tbody>
            {state?.version !== version ? <tr><td colSpan={5} className="crm-state">Memuat kampanye...</td></tr>
              : state.error ? <tr><td colSpan={5} className="crm-state" role="alert">{state.error}</td></tr>
                : rows.length === 0 ? <tr><td colSpan={5} className="crm-state">Belum ada kampanye.</td></tr>
                  : rows.map((c) => (
                    <tr key={c.id}>
                      <td>{c.name}</td><td>{formatDate(c.created_at)}</td>
                      <td><Badge tone={CAMPAIGN_STATUS[c.status].tone} className="crm-badge">{CAMPAIGN_STATUS[c.status].label}</Badge></td>
                      <td>{c.recipient_counts?.total ?? 0}</td>
                      <td><button type="button" className="crm-link" onClick={() => setDetail(c)}>Detail</button></td>
                    </tr>
                  ))}
          </tbody>
        </table>
      </div>
      <p className="crm-count">{rows.length} kampanye</p>
      {detail && <CampaignDetail campaign={detail} close={() => setDetail(null)} />}
    </>
  )
}

function CampaignDetail({ campaign, close }: { campaign: Campaign; close: () => void }) {
  const [full, setFull] = useState<Campaign>(campaign)
  useEffect(() => { void managerRequest<{ data: Campaign }>(`crm/campaigns/${campaign.id}`).then((r) => setFull(r.data)).catch(() => undefined) }, [campaign.id])
  const counts = full.recipient_counts ?? { total: 0, pending: 0, sent: 0, failed: 0 }
  return (
    <Modal title="Detail Kampanye" close={close} footer={<Button onClick={close}>Tutup</Button>}>
      <h3 className="crm-detail__name">{full.name}</h3>
      <dl className="crm-dl crm-dl--three">
        <div><dt>Dibuat</dt><dd>{formatDate(full.created_at)}</dd></div>
        <div><dt>Status</dt><dd>{CAMPAIGN_STATUS[full.status].label}</dd></div>
        <div><dt>Penerima</dt><dd>{counts.total}</dd></div>
      </dl>
      <hr className="crm-hr" />
      <h4 className="crm-detail__sub">Hasil pengiriman</h4>
      <div className="crm-result">
        <div className="crm-result--sent"><span>Terkirim</span><strong>{counts.sent}</strong></div>
        <div className="crm-result--failed"><span>Gagal</span><strong>{counts.failed}</strong></div>
        <div className="crm-result--pending"><span>Tertunda</span><strong>{counts.pending}</strong></div>
      </div>
    </Modal>
  )
}

const STEPS = ['Konten', 'Penerima', 'Paket', 'Pratinjau', 'Konfirmasi'] as const
const STEP_TITLES = ['Konten email', 'Pilih penerima', 'Sertakan paket', 'Pratinjau email', 'Konfirmasi pengiriman'] as const

function CampaignWizard({ preselect, close, done }: { preselect: number[]; close: () => void; done: () => void }) {
  const [step, setStep] = useState(0)
  const [name, setName] = useState('Sapa Kembali dari Tungku Studio')
  const [message, setMessage] = useState('Halo! Sudah lama kita tidak bertemu. Kalau kamu siap mulai rekaman lagi, kami siap membantu di Tungku Studio.')
  const [selected, setSelected] = useState<number[]>(preselect)
  const [packageId, setPackageId] = useState<number | null>(null)
  const [packages, setPackages] = useState<Pkg[]>([])
  const [choosing, setChoosing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [queued, setQueued] = useState<number | null>(null)
  const { rows: clients, loading } = useClients()
  const eligible = useMemo(() => clients.filter((c) => c.is_active), [clients])
  const pkg = packages.find((p) => p.id === packageId) ?? null
  useEffect(() => { void managerRequest<Collection>('packages?per_page=100').then((r) => setPackages(((r.data ?? []) as unknown as Pkg[]).filter((p) => p.is_active !== false))).catch(() => undefined) }, [])

  const canNext = step === 0 ? name.trim().length > 0 && message.trim().length > 0 : step === 1 ? selected.length > 0 : true
  async function send() {
    setBusy(true); setError('')
    try {
      const created = await managerRequest<{ data: { id: number } }>('crm/campaigns', 'POST', { name: name.trim(), message: message.trim(), channels: ['email'], client_ids: selected, package_id: packageId })
      await managerRequest(`crm/campaigns/${created.data.id}/dispatch`, 'POST', {})
      setQueued(selected.length)
    } catch (cause) { setError(errorText(cause, 'Kampanye tidak dapat dikirim.')); setBusy(false) }
  }

  if (queued !== null) {
    return (
      <Modal title="Kampanye masuk antrean" close={done} footer={<Button onClick={done}>Lihat Kampanye</Button>}>
        <p className="crm-box"><strong>{queued}</strong> penerima dijadwalkan</p>
        <p className="crm-status-line">Status: Diproses</p>
      </Modal>
    )
  }

  const footer = (
    <>
      <Button variant="outlined" onClick={() => (step === 0 ? close() : setStep(step - 1))}>{step === 0 ? 'Batal' : 'Kembali'}</Button>
      {step < 4 ? <Button disabled={!canNext} onClick={() => setStep(step + 1)}>{step === 3 ? 'Lanjut ke Konfirmasi' : 'Lanjut'}</Button>
        : <Button disabled={busy} onClick={() => void send()}>{busy ? 'Mengirim...' : 'Kirim Kampanye'}</Button>}
    </>
  )

  return (
    <Modal eyebrow="Buat Kampanye" title={STEP_TITLES[step]} close={close} footer={footer} wide>
      <ol className="crm-steps">{STEPS.map((label, i) => <li key={label} className={i <= step ? 'is-done' : ''} aria-current={i === step ? 'step' : undefined}>{i + 1}. {label}</li>)}</ol>
      {step === 0 && (
        <div className="crm-form">
          <label>Nama kampanye<input value={name} onChange={(e) => setName(e.target.value)} maxLength={150} /></label>
          <label>Pesan email<textarea rows={5} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={5000} /></label>
        </div>
      )}
      {step === 1 && (
        <>
          <p className="crm-box"><strong>{selected.length}</strong> / {MAX_RECIPIENTS} penerima dipilih</p>
          <ul className="crm-recipients">
            {loading ? <li className="crm-state">Memuat klien...</li> : eligible.map((c) => {
              const checked = selected.includes(c.id)
              const disabled = !c.crm_consent || (!checked && selected.length >= MAX_RECIPIENTS)
              return (
                <li key={c.id} className={disabled ? 'is-disabled' : ''}>
                  <label>
                    <input type="checkbox" checked={checked} disabled={disabled} onChange={() => setSelected((s) => checked ? s.filter((id) => id !== c.id) : [...s, c.id])} />
                    <span><strong>{c.name}</strong><small>{c.email}</small></span>
                    <em className={c.crm_consent ? 'is-yes' : 'is-no'}>{c.crm_consent ? 'Setuju' : 'Belum setuju'}</em>
                  </label>
                </li>
              )
            })}
          </ul>
          <p className="crm-hint">Pilih minimal 1 klien. Persetujuan email wajib aktif.</p>
        </>
      )}
      {step === 2 && (
        <div className="crm-pkg">
          <p className="crm-hint">Paket bersifat opsional.</p>
          <label className="crm-radio"><input type="radio" checked={packageId === null} onChange={() => setPackageId(null)} /> Tanpa paket</label>
          {choosing ? (
            <ul className="crm-pkg__list">
              {packages.length === 0 ? <li className="crm-state">Belum ada paket aktif.</li> : packages.map((p) => (
                <li key={p.id}><label className="crm-radio"><input type="radio" checked={packageId === p.id} onChange={() => setPackageId(p.id)} /> <span>{p.name}</span><em>{rupiah(p.price)}</em></label></li>
              ))}
            </ul>
          ) : <button type="button" className="crm-pkg__pick" onClick={() => setChoosing(true)}>{pkg ? `${pkg.name} · ${rupiah(pkg.price)}` : 'Pilih paket'}</button>}
        </div>
      )}
      {step === 3 && (
        <div className="crm-preview">
          <span>Dari: Tungku Studio</span>
          <h3>{name}</h3>
          <p>{message}</p>
          {pkg && <div className="crm-preview__pkg">{pkg.name} · {rupiah(pkg.price)}</div>}
          <hr className="crm-hr" />
          <small>Berhenti berlangganan</small>
        </div>
      )}
      {step === 4 && (
        <div className="crm-confirm">
          <dl className="crm-dl"><div className="crm-dl__full"><dt>Nama kampanye</dt><dd>{name}</dd></div></dl>
          <p className="crm-box"><strong>{selected.length}</strong> penerima</p>
          <dl className="crm-dl"><div className="crm-dl__full"><dt>Paket</dt><dd>{pkg?.name ?? 'Tanpa paket'}</dd></div></dl>
          <p className="crm-note">Persetujuan diperiksa lagi saat pengiriman. Persetujuan yang dicabut akan dikecualikan.</p>
          {error && <p className="crm-error" role="alert">{error}</p>}
        </div>
      )}
    </Modal>
  )
}

function Modal({ title, eyebrow, close, footer, wide, children }: { title: string; eyebrow?: string; close: () => void; footer: ReactNode; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])
  return (
    <div className="crm-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <div ref={ref} tabIndex={-1} className={`crm-modal${wide ? ' crm-modal--wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="crm-modal__head">
          <div>{eyebrow && <span>{eyebrow}</span>}<h2>{title}</h2></div>
          <button type="button" onClick={close} aria-label="Tutup"><Icon name="close" size={22} aria-hidden="true" /></button>
        </header>
        <div className="crm-modal__body">{children}</div>
        <footer className="crm-modal__foot">{footer}</footer>
      </div>
    </div>
  )
}
