import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge, Button, PhaseChip } from '../../components/ui'
import { getApiErrorMessage } from '../../lib/auth-api'
import { request, rupiah, type ClientPackage, type Stage } from './client-api'

type Knn = { package: ClientPackage; score: number; within_budget: boolean; reasons: string[] }
type Collab = { package: ClientPackage; score: number; clients: number }
type Popular = { package: ClientPackage; clients: number }
type Profile = { orders: number; track_count: number; recording_hours: number; stages: Stage[]; average_price: number }
type Personal = { mode: 'history' | 'popular'; profile: Profile | null; knn: Knn[]; knn_available: boolean; collaborative: Collab[]; popular: Popular[] }

const stageNames = { recording: 'Recording', editing: 'Editing', mixing: 'Mixing', mastering: 'Mastering' } as const satisfies Record<Stage, string>
const stageKeys = Object.keys(stageNames) as Stage[]

function Card({ item, best, badge, score, lines, onDetails }: { item: ClientPackage; best: boolean; badge: string; score?: number; lines: string[]; onDetails: (item: ClientPackage) => void }) {
  const navigate = useNavigate()
  return <article className={best ? 'is-best' : undefined}>
    <div className="client-recommendation-head">{best ? <Badge tone="primary">{badge}</Badge> : <span className="client-recommendation-rank">{badge}</span>}</div>
    <h3>{item.name}</h3>
    <div className="client-recommendation-chips">{stageKeys.filter((stage) => item[`include_${stage}`]).map((stage) => <PhaseChip key={stage} phase={stageNames[stage]} />)}</div>
    <strong className="client-recommendation-price">{rupiah(item.price)}</strong>
    {score !== undefined && <div className="client-recommendation-score" aria-label={`Kecocokan ${score} dari 100`}>
      <span>Kecocokan</span><b>{score}%</b>
      <div className="client-recommendation-bar"><i style={{ width: `${score}%` }} /></div>
    </div>}
    <ul>{lines.map((line) => <li key={line}>{line}</li>)}</ul>
    <div className="client-recommendation-actions">
      <Button variant="outlined" onClick={() => onDetails(item)}>Detail</Button>
      <Button onClick={() => navigate(`/client/booking?package=${item.id}`)}>Booking Paket</Button>
    </div>
  </article>
}

export default function PackageRecommendations({ onDetails }: { onDetails: (item: ClientPackage) => void }) {
  const [data, setData] = useState<Personal | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    request<{ data: Personal }>('package-recommendations/personal')
      .then((response) => { if (active) { setData(response.data); setError('') } })
      .catch((failure) => { if (active) setError(getApiErrorMessage(failure)) })
    return () => { active = false }
  }, [attempt])

  const profile = data?.profile
  return <section className="client-recommendations" aria-labelledby="recommendations-heading">
    <h2 id="recommendations-heading">Rekomendasi untuk Anda</h2>
    {error ? <><p role="alert">{error}</p><Button variant="outlined" onClick={() => { setError(''); setAttempt((n) => n + 1) }}>Coba lagi</Button></>
      : !data ? <p role="status">Menyiapkan rekomendasi…</p>
        : data.mode === 'popular' ? <>
          <p>Anda belum memiliki riwayat pesanan, jadi kami tampilkan paket yang paling sering dipesan klien lain. Setelah Anda memesan, rekomendasi akan menyesuaikan riwayat Anda.</p>
          {data.popular.length === 0 ? <p className="client-recommendation-empty">Belum ada data pesanan. Lihat daftar paket di atas atau buat penawaran kustom.</p>
            : <div className="client-recommendation-grid">{data.popular.map((row, index) => <Card key={row.package.id} item={row.package} best={index === 0} badge={index === 0 ? 'Terpopuler' : `#${index + 1}`} lines={[`Dipesan oleh ${row.clients} klien.`]} onDetails={onDetails} />)}</div>}
        </> : <>
          {profile && <p className="client-recommendation-profile">Berdasarkan {profile.orders} pesanan Anda sebelumnya: rata-rata {profile.track_count} lagu · {profile.recording_hours} jam rekaman · {profile.stages.map((stage) => stageNames[stage]).join(', ')} · sekitar {rupiah(profile.average_price)}.</p>}
          <h3 className="client-recommendation-subhead">Mirip dengan pesanan Anda</h3>
          {!data.knn_available ? <p className="client-recommendation-empty">Layanan rekomendasi sedang tidak tersedia. Silakan coba lagi nanti.</p>
            : data.knn.length === 0 ? <p className="client-recommendation-empty">Belum ada paket katalog yang sesuai dengan riwayat Anda. Buat penawaran kustom di bawah.</p>
              : <div className="client-recommendation-grid">{data.knn.map((row, index) => <Card key={row.package.id} item={row.package} best={index === 0} badge={index === 0 ? 'Paling Cocok' : `#${index + 1}`} score={row.score} lines={row.reasons} onDetails={onDetails} />)}</div>}
          {data.collaborative.length > 0 && <>
            <h3 className="client-recommendation-subhead">Klien yang memesan paket seperti Anda juga memesan</h3>
            <div className="client-recommendation-grid">{data.collaborative.map((row, index) => <Card key={row.package.id} item={row.package} best={false} badge={`#${index + 1}`} score={row.score} lines={[`${row.clients} klien dengan pesanan serupa juga memesan paket ini.`]} onDetails={onDetails} />)}</div>
          </>}
        </>}
    <p className="client-recommendation-note">Skor menunjukkan kemiripan, bukan jaminan hasil produksi. Paket demo tidak disertakan.</p>
  </section>
}
