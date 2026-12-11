import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Badge, Button, LoadingScreen, PackageCard } from '../../components/ui'
import { getCurrentUser, getApiErrorMessage, logout, type AuthUser } from '../../lib/auth-api'
import ProfileDialog from '../auth/ProfileDialog'
import { assets, stages } from './assets'
import { ClientWorkspace } from './ClientWorkspace'
import { getPackages, getPrices, rupiah, type BasePrice, type ClientPackage } from './client-api'
import { PackageBrowser } from './PackageBrowser'
import { ClientProjectCreate } from './ClientProjectCreate'
import './client-portal.css'

function Notice({ children, success = false }: { children: ReactNode; success?: boolean }) {
  return <p className={`client-notice${success ? ' is-success' : ''}`} role={success ? 'status' : 'alert'}>{children}</p>
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={ref} className="client-modal" aria-labelledby="client-modal-title" onCancel={(event) => { event.preventDefault(); onClose() }}>
    <header><h2 id="client-modal-title">{title}</h2><button className="client-close" type="button" aria-label="Tutup" onClick={onClose}>×</button></header>
    {children}
  </dialog>
}

function ClientPackages({ user, onUserChange }: { user: AuthUser; onUserChange: (user: AuthUser) => void }) {
  const navigate = useNavigate()
  const location = useLocation()
  const isPackagePage = location.pathname === '/client/packages'
  const isCreatePage = location.pathname === '/client/buat-proyek'
  const view = location.pathname === '/client/booking' ? 'booking' : location.pathname === '/client/project' ? 'project' : location.pathname.startsWith('/client/project/') ? 'project-detail' : location.pathname === '/client/transaksi' ? 'transaksi' : 'dashboard'
  const [packages, setPackages] = useState<ClientPackage[]>([])
  const [prices, setPrices] = useState<BasePrice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [editingProfile, setEditingProfile] = useState(false)
  const [search, setSearch] = useState('')
  const [selectedPackage, setSelectedPackage] = useState<ClientPackage | null>(null)
  const account = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    if (!isPackagePage) return
    void Promise.all([getPackages(), getPrices()]).then(([catalog, rates]) => {
      if (cancelled) return
      setPackages(catalog.data)
      setPrices(rates.data)
      setLoading(false)
    }).catch((failure: unknown) => {
      if (!cancelled) { setError(getApiErrorMessage(failure)); setLoading(false) }
    })
    return () => { cancelled = true }
  }, [version, isPackagePage])

  useEffect(() => {
    function dismiss(event: PointerEvent) { if (!account.current?.contains(event.target as Node)) setAccountOpen(false) }
    function close(event: KeyboardEvent) { if (event.key === 'Escape') setAccountOpen(false) }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', close) }
  }, [])

  function retry() { setLoading(true); setError(''); setVersion((value) => value + 1) }
  const initials = user.name.split(' ').slice(0, 2).map((part) => part[0]).join('').toUpperCase()

  async function leave() {
    setBusy(true)
    try { await logout(); navigate('/login', { replace: true }) }
    catch (failure) { setActionError(getApiErrorMessage(failure)) }
    finally { setBusy(false) }
  }

  return <div className={`client-portal${isPackagePage ? ' client-portal--packages' : view === 'transaksi' ? ' client-portal--transactions' : isCreatePage ? ' client-portal--create' : ''}`}>
    <a className="client-skip" href="#client-content">Lewati navigasi</a>
    <header className="client-navbar" data-figma-node="656:5546">
      <div className="client-navbar-left"><Link className="client-brand" to="/client"><span className="client-brand-mark"><img src={assets.logo} alt="" /></span><span>Tungku Studio</span></Link>
        <nav aria-label="Navigasi klien">
          <NavLink to="/client" end>Dashboard</NavLink>
          <NavLink to="/client/booking">Jadwal Booking</NavLink>
          <NavLink to="/client/packages">Paket</NavLink>
          <NavLink to="/client/project">Project</NavLink>
          <NavLink to="/client/transaksi">Transaksi</NavLink>
        </nav>
      </div>
      <div className="client-navbar-actions"><Button onClick={() => navigate('/client/buat-proyek')}>Buat Proyek</Button>
        <label className="client-search"><img src={assets.search} alt="" /><input aria-label="Cari paket" placeholder="Cari paket..." type="search" value={search} onChange={(event) => { setSearch(event.target.value); if (!isPackagePage) navigate('/client/packages') }} /></label>
        <div className="client-popover-anchor" ref={account}><button className="client-avatar" type="button" aria-label={`Akun ${user.name}`} aria-expanded={accountOpen} onClick={() => setAccountOpen(!accountOpen)}>{initials}</button>
          {accountOpen && <div className="client-popover"><h3>{user.name}</h3><p>{user.email}</p><Button variant="text" onClick={() => { setAccountOpen(false); setEditingProfile(true) }}>Edit Profil</Button><Button variant="text" disabled={busy} onClick={() => void leave()}>Logout</Button></div>}
        </div>
      </div>
    </header>

    <main className="client-content" id="client-content">
      {isCreatePage ? <ClientProjectCreate /> : !isPackagePage ? <ClientWorkspace view={view} name={user.name} /> : <>
      <div className="client-page-heading"><h1>Paket yang Kami Sediakan</h1><p>Pilih paket siap pakai untuk proyek Anda. Setiap langkah sudah jelas agar tim dan manager bisa melanjutkan ke tahap berikutnya tanpa keraguan.</p></div>
      {actionError && <Notice>{actionError}</Notice>}
      {error ? <div className="client-load-state"><Notice>{error}</Notice><Button onClick={retry}>Coba lagi</Button></div> : loading ? <p className="client-load-state" role="status">Memuat paket…</p> : <>
        <PackageBrowser packages={packages} headerSearch={search} onClearHeaderSearch={() => setSearch('')} renderCard={(item) => <PackageCard key={item.id} name={item.name} description={item.description ?? ''} price={rupiah(item.price)} recordingHours={item.recording_hours} songCount={item.track_count}
          className="client-package" phases={stages.filter((stage) => item[`include_${stage.key}`]).map((stage) => stage.name)}
          phaseIcons={Object.fromEntries(stages.map((stage) => [stage.name, <img key={stage.key} src={stage.icon} alt="" />]))} menuIcon={<img src={assets.more} alt="" />}
          separator={<img src={assets.separator} alt="" />}
          onSelect={() => setSelectedPackage(item)} onMenuClick={() => setSelectedPackage(item)} />} />

      </>}
      </>}
    </main>
    <footer className="client-footer">© {new Date().getFullYear()} Studio Recording Tungku. All Rights Reserved</footer>

    {editingProfile && <ProfileDialog user={user} onClose={() => setEditingProfile(false)} onSaved={(saved) => { onUserChange(saved); setEditingProfile(false) }} />}
    {selectedPackage && <Modal title={selectedPackage.name} onClose={() => setSelectedPackage(null)}><div className="pkg-modal">
      <p className="client-package-description">{selectedPackage.description || 'Deskripsi tambahan belum disediakan studio.'}</p>
      <p className="pkg-modal__label">Layanan:</p>
      <div className="pkg-modal__chips">{stages.filter((stage) => selectedPackage[`include_${stage.key}`]).map((stage) => <Badge key={stage.key} tone={stage.key} icon={({ recording: 'microphone', editing: 'scissors', mixing: 'sliders', mastering: 'activity' } as const)[stage.key]}>{stage.name}</Badge>)}</div>
      <div className="pkg-modal__box">
        {stages.filter((stage) => selectedPackage[`include_${stage.key}`]).map((stage) => {
          const rate = Number(prices.find((item) => item.stage === stage.key)?.price ?? 0)
          const qty = stage.key === 'recording' ? selectedPackage.recording_hours : selectedPackage.track_count
          return <div key={stage.key} className="pkg-modal__row"><div><strong>{stage.name}</strong><small>{qty} {stage.unit} x {rupiah(rate)}</small></div><span>{rupiah(qty * rate)}</span></div>
        })}
        <div className="pkg-modal__total"><strong>Harga Paket</strong><span>{rupiah(selectedPackage.price)}</span></div>
      </div>
      <div className="pkg-modal__warn" role="note"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 7v6M12 16.5v.5" strokeLinecap="round" /></svg><p>Jam rekaman adalah durasi sesi di studio, bukan total waktu produksi. Jadwal ditahan sementara dan dikonfirmasi setelah pembayaran pre-order.</p></div>
      <div className="pkg-modal__actions"><Button variant="text" onClick={() => setSelectedPackage(null)}>Batal</Button><Button onClick={() => { navigate(`/client/buat-proyek?package=${selectedPackage.id}`); setSelectedPackage(null) }}>Booking Paket</Button></div>
    </div></Modal>}
  </div>
}

export default function ClientPortal() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'guest' | 'error'>('loading')
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void getCurrentUser().then((current) => { if (active) { setUser(current); setStatus('ready') } }).catch((failure: unknown) => {
      if (!active) return
      if (failure instanceof Error && 'status' in failure && failure.status === 401) setStatus('guest')
      else { setError(getApiErrorMessage(failure)); setStatus('error') }
    })
    return () => { active = false }
  }, [])
  if (status === 'guest') return <Navigate to="/login" replace />
  if (status === 'loading') return <LoadingScreen label="Memeriksa sesi klien" />
  if (status === 'error') return <div className="client-portal client-access"><Notice>{error}</Notice><Button onClick={() => window.location.reload()}>Coba lagi</Button></div>
  if (!user || user.role !== 'client') return <div className="client-portal client-access"><h1>Portal Klien</h1><p>Halaman ini untuk akun Klien. Akun Manager dan Operator dapat masuk melalui portal Studio.</p><a href="/staff/login">Buka portal Studio</a></div>
  return <ClientPackages user={user} onUserChange={setUser} />
}
