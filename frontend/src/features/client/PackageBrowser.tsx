import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { request, type ClientPackage, type Stage } from './client-api'
import { stages } from './assets'
import './package-browser.css'

type Personal = {
  mode: 'history' | 'popular'
  knn: { package: ClientPackage }[]
  knn_available: boolean
  collaborative: { package: ClientPackage }[]
  popular: { package: ClientPackage }[]
}

type Filters = { q: string; stages: Stage[]; hoursMin: string; hoursMax: string; tracksMin: string; tracksMax: string; budgetMin: string; budgetMax: string }
const empty: Filters = { q: '', stages: [], hoursMin: '', hoursMax: '', tracksMin: '', tracksMax: '', budgetMin: '', budgetMax: '' }
const PER_PAGE = 9

const num = (value: string) => (value.trim() === '' ? null : Number(value.replace(/\D/g, '')))
const digits = (value: string) => value.replace(/\D/g, '')
const thousands = (value: string) => (value === '' ? '' : Number(value).toLocaleString('id-ID'))

function matches(item: ClientPackage, f: Filters) {
  const q = f.q.trim().toLocaleLowerCase('id')
  if (q && !`${item.name} ${item.description ?? ''}`.toLocaleLowerCase('id').includes(q)) return false
  if (!f.stages.every((stage) => item[`include_${stage}`])) return false
  const checks: [number, number | null, number | null][] = [
    [item.recording_hours, num(f.hoursMin), num(f.hoursMax)],
    [item.track_count, num(f.tracksMin), num(f.tracksMax)],
    [Number(item.price), num(f.budgetMin), num(f.budgetMax)],
  ]
  return checks.every(([value, min, max]) => (min === null || value >= min) && (max === null || value <= max))
}

export function PackageBrowser({ packages, headerSearch, onClearHeaderSearch, renderCard }: {
  packages: ClientPackage[]
  headerSearch: string
  onClearHeaderSearch: () => void
  renderCard: (item: ClientPackage) => ReactNode
}) {
  const [draft, setDraft] = useState<Filters>(empty)
  const [applied, setApplied] = useState<Filters>(empty)
  const [page, setPage] = useState(1)
  const [forYou, setForYou] = useState<ClientPackage[]>([])

  useEffect(() => {
    let active = true
    request<{ data: Personal }>('package-recommendations/personal').then(({ data }) => {
      if (!active) return
      const seen = new Set<number>()
      const rows = [...(data.knn_available ? data.knn : []), ...data.collaborative, ...data.popular].map((row) => row.package)
      setForYou(rows.filter((item) => !seen.has(item.id) && seen.add(item.id)).slice(0, 3))
    }).catch(() => { if (active) setForYou([]) })
    return () => { active = false }
  }, [])

  const effective = useMemo(() => ({ ...applied, q: headerSearch || applied.q }), [applied, headerSearch])
  const searching = JSON.stringify(effective) !== JSON.stringify(empty)
  const results = useMemo(() => packages.filter((item) => matches(item, effective)), [packages, effective])
  const lastPage = Math.max(1, Math.ceil(results.length / PER_PAGE))
  const current = Math.min(page, lastPage)
  const shown = results.slice((current - 1) * PER_PAGE, current * PER_PAGE)

  const bounds = useMemo(() => {
    const values = packages.map((item) => Number(item.price))
    return values.length ? [Math.min(...values), Math.max(...values)] as const : [0, 0] as const
  }, [packages])
  const sliderMin = num(draft.budgetMin) ?? bounds[0]
  const sliderMax = num(draft.budgetMax) ?? bounds[1]

  const set = (patch: Partial<Filters>) => setDraft((value) => ({ ...value, ...patch }))
  const apply = () => { setApplied(draft); setPage(1); if (headerSearch) onClearHeaderSearch() }
  const clearAll = () => { setDraft(empty); setApplied(empty); setPage(1); onClearHeaderSearch() }

  const Range = ({ label, min, max, unit, onMin, onMax, onClear }: { label: string; min: string; max: string; unit: string; onMin: (v: string) => void; onMax: (v: string) => void; onClear: () => void }) => (
    <div className="pb-group">
      <div className="pb-group__head"><span>{label}</span><button type="button" onClick={onClear}>Hapus</button></div>
      <div className="pb-range">
        <label><input inputMode="numeric" aria-label={`${label} minimum`} value={min} onChange={(event) => onMin(digits(event.target.value))} /><small>{unit}</small></label>
        <span>sampai</span>
        <label><input inputMode="numeric" aria-label={`${label} maksimum`} value={max} onChange={(event) => onMax(digits(event.target.value))} /><small>{unit}</small></label>
      </div>
    </div>
  )

  return (
    <div className="pb">
      <aside className="pb-side" aria-label="Pencarian paket">
        <div className="pb-side__head"><h2>Pencarian</h2><button type="button" onClick={clearAll}>Hapus semua</button></div>
        <label className="pb-search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input type="search" placeholder="Cari paket..." aria-label="Cari paket" value={draft.q} onChange={(event) => set({ q: event.target.value })} onKeyDown={(event) => { if (event.key === 'Enter') apply() }} /></label>
        <div className="pb-group">
          <div className="pb-group__head"><span>Tahapan</span><button type="button" onClick={() => set({ stages: [] })}>Hapus</button></div>
          <div className="pb-chips">{stages.map((stage) => {
            const on = draft.stages.includes(stage.key as Stage)
            return <button type="button" key={stage.key} aria-pressed={on} className={on ? 'is-on' : ''} onClick={() => set({ stages: on ? draft.stages.filter((key) => key !== stage.key) : [...draft.stages, stage.key as Stage] })}>{stage.name}</button>
          })}</div>
        </div>
        {Range({ label: 'Durasi Recording', min: draft.hoursMin, max: draft.hoursMax, unit: 'jam', onMin: (v) => set({ hoursMin: v }), onMax: (v) => set({ hoursMax: v }), onClear: () => set({ hoursMin: '', hoursMax: '' }) })}
        {Range({ label: 'Jumlah Track', min: draft.tracksMin, max: draft.tracksMax, unit: 'track', onMin: (v) => set({ tracksMin: v }), onMax: (v) => set({ tracksMax: v }), onClear: () => set({ tracksMin: '', tracksMax: '' }) })}
        <div className="pb-group">
          <div className="pb-group__head"><span>Budget</span><button type="button" onClick={() => set({ budgetMin: '', budgetMax: '' })}>Hapus</button></div>
          <div className="pb-range pb-range--money">
            <label><small>Rp</small><input inputMode="numeric" aria-label="Budget minimum" value={thousands(draft.budgetMin)} onChange={(event) => set({ budgetMin: digits(event.target.value) })} /></label>
            <span>-</span>
            <label><small>Rp</small><input inputMode="numeric" aria-label="Budget maksimum" value={thousands(draft.budgetMax)} onChange={(event) => set({ budgetMax: digits(event.target.value) })} /></label>
          </div>
          {bounds[1] > bounds[0] && <div className="pb-slider">
            <input type="range" aria-label="Geser budget minimum" min={bounds[0]} max={bounds[1]} step={50000} value={Math.min(sliderMin, sliderMax)} onChange={(event) => set({ budgetMin: String(Math.min(Number(event.target.value), sliderMax)) })} />
            <input type="range" aria-label="Geser budget maksimum" min={bounds[0]} max={bounds[1]} step={50000} value={Math.max(sliderMax, sliderMin)} onChange={(event) => set({ budgetMax: String(Math.max(Number(event.target.value), sliderMin)) })} />
          </div>}
        </div>
        <button type="button" className="pb-submit" onClick={apply}>Cari Paket</button>
      </aside>

      <div className="pb-main">
        {searching ? <>
          <div className="pb-title"><h2>{effective.q ? <>Hasil pencarian untuk “{effective.q}”</> : 'Hasil pencarian'}</h2><small>{results.length} hasil</small></div>
          {shown.length ? <div className="pb-grid">{shown.map(renderCard)}</div> : <p className="pb-empty">Tidak ada paket yang cocok. Ubah filter atau buat penawaran kustom di bawah.</p>}
        </> : <>
          {forYou.length > 0 && <><div className="pb-title"><h2>Untuk Kamu</h2></div><div className="pb-grid">{forYou.map(renderCard)}</div></>}
          <div className="pb-title"><h2>Tersedia</h2></div>
          {shown.length ? <div className="pb-grid">{shown.map(renderCard)}</div> : <p className="pb-empty">Belum ada paket yang tersedia. Kamu tetap bisa membuat penawaran kustom.</p>}
        </>}
        {lastPage > 1 && <nav className="pb-pager" aria-label="Halaman paket">
          <button type="button" aria-label="Sebelumnya" disabled={current <= 1} onClick={() => setPage(current - 1)}>‹</button>
          {Array.from({ length: lastPage }, (_, index) => index + 1).map((n) => <button type="button" key={n} aria-current={n === current ? 'page' : undefined} className={n === current ? 'is-on' : ''} onClick={() => setPage(n)}>{n}</button>)}
          <button type="button" aria-label="Berikutnya" disabled={current >= lastPage} onClick={() => setPage(current + 1)}>›</button>
        </nav>}
      </div>
    </div>
  )
}
