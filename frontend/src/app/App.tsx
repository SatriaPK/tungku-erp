import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import { Badge, Button, Card, CardHeader, Icon, Input, LoadingScreen, PackageCard, PhaseChip, ProjectCard, SegmentedButton, StatCard, Switch } from '../components/ui'
import type { ButtonVariant, IconName } from '../components/ui'
import AuthScreen from '../features/auth/AuthScreen'
const ManagerDashboard = lazy(() => import('../features/manager/dashboard/ManagerDashboard'))
const ManagerPackagesPage = lazy(() => import('../features/manager/packages/ManagerPackagesPage'))
const ManagerProjectsPage = lazy(() => import('../features/manager/projects/ManagerProjectsPage'))
const ManagerProjectCreatePage = lazy(() => import('../features/manager/projects/ManagerProjectCreatePage'))
const ManagerProjectDetailPage = lazy(() => import('../features/manager/projects/ManagerProjectDetailPage'))
const ManagerOperatorsPage = lazy(() => import('../features/manager/operators/ManagerOperatorsPage'))
const OperatorPortal = lazy(() => import('../features/operator/OperatorPortal'))
import ManagerPlaceholderPage from '../features/manager/placeholder/ManagerPlaceholderPage'
import { managerPages, type ManagerPagePath } from '../features/manager/placeholder/manager-pages'
import { getCurrentUser } from '../lib/auth-api'
import './App.css'

const buttonVariants: readonly ButtonVariant[] = ['filled', 'outlined', 'tonal', 'text', 'dark']

const previewIcons: readonly IconName[] = [
  'activity', 'arrow-right', 'badge-check', 'bell', 'box', 'calendar', 'chart', 'check', 'chevron-down',
  'chevron-left', 'chevron-right', 'chevron-up', 'circle-plus', 'clock', 'credit-card', 'dollar', 'download',
  'edit', 'file', 'filter', 'folder', 'grid', 'handshake', 'home', 'inventory', 'logout', 'menu', 'microphone',
  'more', 'music', 'package', 'plus', 'search', 'scissors', 'settings', 'sliders', 'sparkles', 'trending-down',
  'trending-up', 'user', 'users',
]

function ComponentShowcase() {
  const [selectedFilter, setSelectedFilter] = useState('Semua Project')
  const [switchChecked, setSwitchChecked] = useState(true)
  const [notificationsEnabled, setNotificationsEnabled] = useState(false)

  return (
    <main className="app-root component-showcase">
      <header className="showcase-header">
        <img alt="" className="showcase-logo" src="/tungku-icon.svg" />
        <div>
          <p className="showcase-eyebrow">Tungku Studio · UI KIT</p>
          <h1>Komponen UI</h1>
          <p className="showcase-description">Pustaka komponen reusable berdasarkan desain manajemen operasional Tungku Studio.</p>
        </div>
      </header>

      <section aria-labelledby="button-heading" className="showcase-section">
        <div className="showcase-section__heading">
          <p>01 · Aksi</p>
          <h2 id="button-heading">Buttons</h2>
          <span>Filled, outlined, tonal, text, dan tombol dengan ikon.</span>
        </div>
        <div className="showcase-panel showcase-button-grid">
          {buttonVariants.map((variant) => (
            <div className="showcase-example" key={variant}>
              <code>{variant}</code>
              <Button variant={variant}>Text Here</Button>
            </div>
          ))}
          <div className="showcase-example">
            <code>leadingIcon</code>
            <Button leadingIcon="circle-plus">Buat Project</Button>
          </div>
          <div className="showcase-example">
            <code>trailingIcon</code>
            <Button trailingIcon="arrow-right" variant="outlined">Lihat Detail</Button>
          </div>
        </div>
      </section>

      <section aria-labelledby="input-heading" className="showcase-section">
        <div className="showcase-section__heading">
          <p>02 · Formulir</p>
          <h2 id="input-heading">Inputs</h2>
          <span>Field mendukung label, pencarian dengan ikon, pesan bantuan, dan validasi.</span>
        </div>
        <div className="showcase-panel showcase-input-grid">
          <Input aria-label="Nama project" placeholder="Nama project" />
          <Input aria-label="Cari project" leadingIcon="search" placeholder="Cari project, klien, operator..." />
          <Input aria-label="Project dengan validasi" error="Nama project wajib diisi." leadingIcon="search" placeholder="Cari project..." />
        </div>
      </section>

      <section aria-labelledby="badge-heading" className="showcase-section">
        <div className="showcase-section__heading">
          <p>03 · Status</p>
          <h2 id="badge-heading">Badges &amp; filter</h2>
          <span>Warna tahap produksi dan kontrol filter.</span>
        </div>
        <div className="showcase-panel showcase-column">
          <div className="showcase-chip-row">
            <Badge>Default</Badge>
            <Badge tone="primary">Utama</Badge>
            <Badge tone="success">Selesai</Badge>
            <Badge tone="warning">Menunggu</Badge>
            <Badge tone="error">Ditolak</Badge>
          </div>
          <div className="showcase-chip-row">
            <PhaseChip phase="Recording" />
            <PhaseChip phase="Editing" />
            <PhaseChip phase="Mixing" />
            <PhaseChip phase="Mastering" />
          </div>
          <SegmentedButton
            onChange={setSelectedFilter}
            options={['Semua Project', 'Recording', 'Editing', 'Mixing', 'Mastering']}
            value={selectedFilter}
          />
        </div>
      </section>

      <section aria-labelledby="switch-heading" className="showcase-section">
        <div className="showcase-section__heading">
          <p>04 · Preferensi</p>
          <h2 id="switch-heading">Switch</h2>
          <span>Kontrol pilihan on/off yang mendukung keyboard dan teknologi bantu.</span>
        </div>
        <div className="showcase-panel showcase-column showcase-switches">
          <Switch aria-label="Notifikasi email" checked={switchChecked} onChange={setSwitchChecked} />
          <Switch aria-label="Notifikasi SMS" checked={notificationsEnabled} onChange={setNotificationsEnabled} />
        </div>
      </section>

      <section aria-labelledby="cards-heading" className="showcase-section">
        <div className="showcase-section__heading">
          <p>05 · Informasi</p>
          <h2 id="cards-heading">Cards</h2>
          <span>Kartu dashboard, proyek, paket, dan container umum.</span>
        </div>
        <div className="showcase-stat-grid">
          <StatCard icon="trending-up" label="Pendapatan Bulan Ini" tone="success" trend={{ direction: 'up', value: '7%' }} value="Rp 1.243.000" />
          <StatCard icon="trending-down" label="Pengeluaran Bulan Ini" tone="error" trend={{ direction: 'down', value: '5%' }} value="Rp 321.000" />
          <StatCard icon="credit-card" label="Pembayaran Belum Lunas" tone="blue" value="Rp 649.000" />
          <StatCard icon="folder" label="Project Aktif" tone="purple" value={3} />
        </div>
        <div className="showcase-card-grid">
          <ProjectCard
            client="Nadine Aulia"
            date="26 Sep 2026"
            name="Album Senja di Kota"
            onDetails={() => undefined}
            operators={[{ name: 'Raka' }, { name: 'Dimas' }, { name: 'Ayu' }]}
            phase="Recording"
            progress={35}
            progressLabel="Recording berjalan"
          />
          <ProjectCard
            client="Mawar Melati"
            name="Single — Ruang Rindu"
            operators={[{ name: 'Budi' }, { name: 'Sari' }]}
            phase="Editing"
            progress={70}
          />
          <PackageCard
            description="Paket lengkap untuk satu lagu, dari rekaman sampai siap dirilis."
            name="Paket Lengkap A"
            onMenuClick={() => undefined}
            phases={['Recording', 'Editing', 'Mixing', 'Mastering']}
            price="Rp 970.000"
            recordingHours={6}
            songCount={1}
          />
          <Card className="showcase-card-example">
            <CardHeader action={<Button aria-label="Buka semua aktivitas" iconOnly leadingIcon="arrow-right" variant="text">Semua</Button>} title="Aktivitas terbaru" />
            <div className="showcase-card-example__content">
              <Icon className="showcase-card-example__icon" name="badge-check" size={22} />
              <div>
                <strong>Rekaman berhasil diselesaikan</strong>
                <p>Project Album Senja · 2 jam lalu</p>
              </div>
            </div>
          </Card>
        </div>
      </section>

      <section aria-labelledby="icon-heading" className="showcase-section">
        <div className="showcase-section__heading">
          <p>06 · Navigasi</p>
          <h2 id="icon-heading">Icons</h2>
          <span>Ikon Lucide, di-resolve on-demand oleh unplugin-icons.</span>
        </div>
        <div className="showcase-panel showcase-icon-grid">
          {previewIcons.map((name) => (
            <span className="showcase-icon-example" key={name} title={name}>
              <Icon name={name} size={20} />
              <code>{name}</code>
            </span>
          ))}
        </div>
      </section>

      <footer className="showcase-footer">Tungku Studio · Design system components</footer>
    </main>
  )
}

function ManagerDashboardRoute() {
  const [state, setState] = useState<{ status: 'loading' | 'allowed' | 'denied'; message?: string }>({ status: 'loading' })

  useEffect(() => {
    let mounted = true
    void getCurrentUser().then((user) => {
      if (mounted) setState({ status: user.role === 'manager' ? 'allowed' : 'denied' })
    }).catch(() => {
      if (mounted) setState({ status: 'denied', message: 'Silakan login sebagai Manager untuk membuka dashboard ini.' })
    })
    return () => { mounted = false }
  }, [])

  if (state.status === 'loading') return <LoadingScreen label="Memeriksa sesi Manager" />
  if (state.status === 'denied') return <main className="app-root"><p role="alert">{state.message ?? 'Halaman ini hanya tersedia untuk Manager.'}</p><a href="/staff/login">Masuk portal Studio</a></main>
  return <Suspense fallback={<LoadingScreen label="Memuat dashboard" />}><ManagerDashboard /></Suspense>
}

function ManagerPackagesRoute() {
  const [state, setState] = useState<{ status: 'loading' | 'allowed' | 'denied'; message?: string }>({ status: 'loading' })

  useEffect(() => {
    let mounted = true
    void getCurrentUser().then((user) => {
      if (mounted) setState({ status: user.role === 'manager' ? 'allowed' : 'denied' })
    }).catch(() => {
      if (mounted) setState({ status: 'denied', message: 'Silakan login sebagai Manager untuk membuka halaman ini.' })
    })
    return () => { mounted = false }
  }, [])

  if (state.status === 'loading') return <LoadingScreen label="Memeriksa sesi Manager" />
  if (state.status === 'denied') return <main className="app-root"><p role="alert">{state.message ?? 'Halaman ini hanya tersedia untuk Manager.'}</p><a href="/staff/login">Masuk portal Studio</a></main>
  return <Suspense fallback={<LoadingScreen label="Memuat manajemen paket" />}><ManagerPackagesPage /></Suspense>
}

function ManagerProjectsRoute({ create = false, detail = false }: { create?: boolean; detail?: boolean }) {
  const [state, setState] = useState<{ status: 'loading' | 'allowed' | 'denied'; message?: string }>({ status: 'loading' })

  useEffect(() => {
    let mounted = true
    void getCurrentUser().then((user) => {
      if (mounted) setState({ status: user.role === 'manager' ? 'allowed' : 'denied' })
    }).catch(() => {
      if (mounted) setState({ status: 'denied', message: 'Silakan login sebagai Manager untuk membuka halaman ini.' })
    })
    return () => { mounted = false }
  }, [])

  if (state.status === 'loading') return <LoadingScreen label="Memeriksa sesi Manager" />
  if (state.status === 'denied') return <main className="app-root"><p role="alert">{state.message ?? 'Halaman ini hanya tersedia untuk Manager.'}</p><a href="/staff/login">Masuk portal Studio</a></main>
  return <Suspense fallback={<LoadingScreen label="Memuat project manager" />}>{create ? <ManagerProjectCreatePage /> : detail ? <ManagerProjectDetailPage /> : <ManagerProjectsPage />}</Suspense>
}

function ManagerPlaceholderRoute({ path }: { path: ManagerPagePath }) {
  const [state, setState] = useState<{ status: 'loading' | 'allowed' | 'denied'; message?: string }>({ status: 'loading' })

  useEffect(() => {
    let mounted = true
    void getCurrentUser().then((user) => {
      if (mounted) setState({ status: user.role === 'manager' ? 'allowed' : 'denied' })
    }).catch(() => {
      if (mounted) setState({ status: 'denied', message: 'Silakan login sebagai Manager untuk membuka halaman ini.' })
    })
    return () => { mounted = false }
  }, [])

  if (state.status === 'loading') return <LoadingScreen label="Memeriksa sesi Manager" />
  if (state.status === 'denied') return <main className="app-root"><p role="alert">{state.message ?? 'Halaman ini hanya tersedia untuk Manager.'}</p><a href="/staff/login">Masuk portal Studio</a></main>
  return <ManagerPlaceholderPage path={path} />
}

function ManagerOperatorsRoute() {
  const [state, setState] = useState<{ status: 'loading' | 'allowed' | 'denied'; message?: string }>({ status: 'loading' })

  useEffect(() => {
    let mounted = true
    void getCurrentUser().then((user) => {
      if (mounted) setState({ status: user.role === 'manager' ? 'allowed' : 'denied' })
    }).catch(() => {
      if (mounted) setState({ status: 'denied', message: 'Silakan login sebagai Manager untuk membuka halaman ini.' })
    })
    return () => { mounted = false }
  }, [])

  if (state.status === 'loading') return <LoadingScreen label="Memeriksa sesi Manager" />
  if (state.status === 'denied') return <main className="app-root"><p role="alert">{state.message ?? 'Halaman ini hanya tersedia untuk Manager.'}</p><a href="/staff/login">Masuk portal Studio</a></main>
  return <Suspense fallback={<LoadingScreen label="Memuat halaman Operator" />}><ManagerOperatorsPage /></Suspense>
}

function ManagerNavigationFeedback() {
  const location = useLocation()
  const [pendingPath, setPendingPath] = useState('')
  const isNavigating = pendingPath !== '' && pendingPath !== location.pathname

  useEffect(() => {
    if (!isNavigating) return
    const timeout = window.setTimeout(() => setPendingPath(''), 5000)
    return () => window.clearTimeout(timeout)
  }, [isNavigating])

  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const target = event.target
      if (!(target instanceof Element)) return
      const anchor = target.closest('a')
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return
      const destination = new URL(anchor.href, window.location.href)
      if (destination.origin !== window.location.origin || destination.pathname === location.pathname) return
      if (destination.pathname !== '/dashboard' && !(destination.pathname in managerPages)) return
      setPendingPath(destination.pathname)
    }

    document.addEventListener('click', handleClick)
    return () => document.removeEventListener('click', handleClick)
  }, [location.pathname])

  if (!isNavigating) return null
  return <LoadingScreen label="Membuka halaman Manager" />
}

function ManagerRoutes() {
  return (
    <>
      <ManagerNavigationFeedback />
      <Routes>
        <Route element={<ManagerDashboardRoute />} path="/dashboard" />
        <Route element={<ManagerPackagesRoute />} path="/manajemen-paket" />
        <Route element={<ManagerProjectsRoute />} path="/project" />
        <Route element={<ManagerProjectsRoute create />} path="/project/buat" />
        <Route element={<ManagerProjectsRoute detail />} path="/project/:id" />
        <Route element={<ManagerOperatorsRoute />} path="/operator" />
        <Route element={<Suspense fallback={<LoadingScreen label="Memuat tugas Operator" />}><OperatorPortal /></Suspense>} path="/operator/workspace" />
        {Object.keys(managerPages).filter((path) => path !== '/manajemen-paket' && path !== '/project').map((path) => (
          <Route element={<ManagerPlaceholderRoute path={path as ManagerPagePath} />} key={path} path={path} />
        ))}
        <Route element={<AuthScreen />} path="*" />
      </Routes>
    </>
  )
}

export default function App() {
  const showComponentShowcase = new URLSearchParams(window.location.search).has('ui-kit')

  if (showComponentShowcase) return <ComponentShowcase />

  return (
    <BrowserRouter>
      <ManagerRoutes />
    </BrowserRouter>
  )
}
