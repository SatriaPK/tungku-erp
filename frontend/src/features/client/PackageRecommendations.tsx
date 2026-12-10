import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge, Button, Input, PhaseChip } from '../../components/ui'
import { getApiErrorMessage } from '../../lib/auth-api'
import { request, rupiah, type ClientPackage, type Specifications, type Stage } from './client-api'

type Match = { package: ClientPackage; score: number; within_budget: boolean; reasons: string[] }
type Profile = { orders: number; track_count: number; recording_hours: number; stages: Stage[]; budget: number }
const stageNames = { recording: 'Recording', editing: 'Editing', mixing: 'Mixing', mastering: 'Mastering' } as const satisfies Record<Stage, string>

export default function PackageRecommendations({ spec, onDetails }: { spec: Specifications; onDetails: (item: ClientPackage) => void }) {
  const navigate = useNavigate()
  const [budget, setBudget] = useState('')
  const [results, setResults] = useState<Match[] | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [lastInput, setLastInput] = useState('')
  const [profile, setProfile] = useState<Profile | null>(null)
  const requestId = useRef(0)
  const selectedStages = (Object.keys(stageNames) as Stage[]).filter((stage) => spec[`include_${stage}`])
  const signature = JSON.stringify({ spec, budget })
  const stale = lastInput !== signature
  const validBudget = budget === '' || (Number.isSafeInteger(Number(budget)) && Number(budget) > 0 && Number(budget) <= 2147483647)

  async function recommend(fromHistory = false) {
    const id = ++requestId.current
    setBusy(true); setError(''); setResults(null); setProfile(null); setLastInput(signature)
    const params = fromHistory ? new URLSearchParams({ source: 'history' }) : new URLSearchParams({ track_count: String(spec.track_count), recording_hours: String(spec.recording_hours) })
    if (!fromHistory) selectedStages.forEach((stage) => params.append('stages[]', stage))
    if (budget) params.set('budget', budget)
    try {
      const response = await request<{ data: Match[]; meta: { message: string; profile?: Profile } }>(`package-recommendations?${params}`)
      if (id === requestId.current) { setResults(response.data); setMessage(response.meta.message); setProfile(response.meta.profile ?? null) }
    } catch (failure) { if (id === requestId.current) setError(getApiErrorMessage(failure)) }
    finally { if (id === requestId.current) setBusy(false) }
  }

  return <section className="client-recommendations" aria-labelledby="recommendations-heading">
    <h2 id="recommendations-heading">Rekomendasi Paket</h2>
    <p>Rekomendasi menggunakan katalog studio sesuai tahap, jumlah lagu, durasi, dan anggaran Anda. Paket demo tidak disertakan. Skor menunjukkan kemiripan kebutuhan, bukan jaminan hasil produksi.</p>
    <p>Kebutuhan: {spec.track_count} lagu · {spec.include_recording ? spec.recording_hours : 0} jam rekaman · {selectedStages.map((stage) => stageNames[stage]).join(', ') || 'Belum ada tahap dipilih'}.</p>
    <Input label="Anggaran Maksimal (Rp, opsional)" type="number" min={1} max={2147483647} step={1} value={budget} onChange={(event) => setBudget(event.target.value)} />
    {!validBudget && <p role="alert">Anggaran harus berupa bilangan bulat positif maksimal Rp 2.147.483.647.</p>}
    <div className="client-recommendation-buttons"><Button disabled={busy || !validBudget || !selectedStages.length} onClick={() => { void recommend() }}>{busy ? 'Mencari paket…' : 'Cari Rekomendasi'}</Button>
    <Button variant="outlined" disabled={busy || !validBudget} onClick={() => { void recommend(true) }}>Dari Riwayat Pesanan</Button></div>
    {!stale && error && <p role="alert">{error}</p>}
    {!stale && results && <div aria-live="polite">{profile && <p className="client-recommendation-profile">Berdasarkan {profile.orders} pesanan Anda sebelumnya: rata-rata {profile.track_count} lagu · {profile.recording_hours} jam rekaman · {profile.stages.map((stage) => stageNames[stage]).join(', ')} · anggaran {rupiah(profile.budget)}.</p>}<p>{message}</p>
      {results.length === 0 ? <p className="client-recommendation-empty">Belum ada paket yang memenuhi semua kebutuhan ini. Coba kurangi jumlah lagu atau durasi, atau buat penawaran kustom di bawah.</p> : <div className="client-recommendation-grid">{results.map((match, index) => <article className={index === 0 ? 'is-best' : undefined} key={match.package.id}>
        <div className="client-recommendation-head">
          {index === 0 ? <Badge tone="primary">Paling Cocok</Badge> : <span className="client-recommendation-rank">#{index + 1}</span>}
          {budget ? <Badge tone={match.within_budget ? 'success' : 'warning'}>{match.within_budget ? 'Sesuai anggaran' : 'Melebihi anggaran'}</Badge> : null}
        </div>
        <h3>{match.package.name}</h3>
        <div className="client-recommendation-chips">{(Object.keys(stageNames) as Stage[]).filter((stage) => match.package[`include_${stage}`]).map((stage) => <PhaseChip key={stage} phase={stageNames[stage]} />)}</div>
        <strong className="client-recommendation-price">{rupiah(match.package.price)}</strong>
        <div className="client-recommendation-score" aria-label={`Kecocokan ${match.score} dari 100`}>
          <span>Kecocokan</span><b>{match.score}%</b>
          <div className="client-recommendation-bar"><i style={{ width: `${match.score}%` }} /></div>
        </div>
        <ul>{match.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
        <div className="client-recommendation-actions">
          <Button variant="outlined" onClick={() => onDetails(match.package)}>Detail</Button>
          <Button onClick={() => navigate(`/client/booking?package=${match.package.id}`)}>Booking Paket</Button>
        </div>
      </article>)}</div>}</div>}
    {stale && results && <p role="status">Kebutuhan berubah. Cari ulang untuk memperbarui rekomendasi.</p>}
  </section>
}
