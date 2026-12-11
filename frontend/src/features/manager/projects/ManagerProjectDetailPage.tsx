import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ManagerSideNav, UpperNavBar } from '../../../components/layout'
import { Badge, Button, Icon, LoadingScreen } from '../../../components/ui'
import type { BadgeTone, IconName } from '../../../components/ui'
import { managerRequest, type Row } from '../workspace/manager-api'
import { AssignOperatorModal } from '../workspace/ManagerWorkspace'
import '../dashboard/ManagerDashboard.css'
import './ManagerProjectDetailPage.css'

// Figma "Project" (968:5394) + status kartu lagu (Frame 191–194).
type StageKey = 'recording' | 'editing' | 'mixing' | 'mastering'
type TrackStatus = 'pending' | 'in_review' | 'revision' | 'approved'
interface Person { id: number; name: string; email: string; avatar_url: string | null }
interface Track { progress_id: number; track_id: number | null; title: string | null; status: TrackStatus; status_label: string; version: number | null; result_url: string | null; review_notes: string | null; submission_id: number | null; submitted_at: string | null; approved_at: string | null; approved_by: string | null }
interface Stage { id: number; stage: StageKey; stage_label: string; status: 'locked' | 'ready' | 'in_progress' | 'completed'; status_label: string; progress_percent: number; started_at: string | null; deadline_at: string | null; completed_at: string | null; operator: (Person & { skills: StageKey[] }) | null; tracks: Track[] }
interface ProjectDetail { id: number; code: string; name: string; status: string; status_label: string; price: number; created_at: string | null; started_at: string | null; client: Person | null; package: { id: number | null; name: string | null }; payment: { status: 'paid' | 'po_paid' | 'unpaid'; label: string }; stages: Stage[] }
interface HistoryItem { id: number; version: number; result_url: string; review_notes: string | null; review_decision: string | null; submitted_at: string | null; reviewed_at: string | null }

const stageMeta: Record<StageKey, { icon: IconName; tone: BadgeTone }> = {
  recording: { icon: 'microphone', tone: 'recording' },
  editing: { icon: 'scissors', tone: 'editing' },
  mixing: { icon: 'sliders', tone: 'mixing' },
  mastering: { icon: 'activity', tone: 'mastering' },
}
const trackMeta: Record<TrackStatus, { label: string; icon: IconName; tone: string }> = {
  pending: { label: 'On Progress', icon: 'clock-loader', tone: 'progress' },
  in_review: { label: 'Perlu Review', icon: 'search', tone: 'review' },
  revision: { label: 'Revisi', icon: 'cancel', tone: 'revision' },
  approved: { label: 'Approved', icon: 'check', tone: 'approved' },
}
const filters: Array<{ key: 'all' | TrackStatus; label: string }> = [
  { key: 'all', label: 'Semua' }, { key: 'pending', label: 'On Progress' }, { key: 'in_review', label: 'Perlu Review' }, { key: 'revision', label: 'Revisi' }, { key: 'approved', label: 'Disetujui' },
]
const dateLong = (value: string | null) => value ? new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date(value)) : '—'
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')
const ago = (since: number, now: number) => { const minutes = Math.max(0, Math.round((now - since) / 60000)); return minutes < 1 ? 'baru saja' : minutes < 60 ? `${minutes} menit yang lalu` : `${Math.round(minutes / 60)} jam yang lalu` }

function Avatar({ person, size = 32 }: { person: Person | null; size?: number }) {
  if (!person) return null
  return person.avatar_url
    ? <img alt="" className="pd-avatar" height={size} src={person.avatar_url} width={size} />
    : <span aria-hidden="true" className="pd-avatar pd-avatar--initials" style={{ width: size, height: size, fontSize: size * 0.38 }}>{initials(person.name)}</span>
}

export default function ManagerProjectDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [project, setProject] = useState<ProjectDetail | null>(null)
  const [error, setError] = useState('')
  const [loadedAt, setLoadedAt] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [refreshing, setRefreshing] = useState(false)
  const [selectedStage, setSelectedStage] = useState<StageKey | null>(null)
  const [filter, setFilter] = useState<'all' | TrackStatus>('all')
  const [busyTrack, setBusyTrack] = useState<number | null>(null)
  const [revisionFor, setRevisionFor] = useState<Track | null>(null)
  const [historyFor, setHistoryFor] = useState<{ stage: Stage; track: Track } | null>(null)
  const [actionError, setActionError] = useState('')
  const [assignOpen, setAssignOpen] = useState(false)

  const [version, setVersion] = useState(0)
  const load = useCallback(() => { setRefreshing(true); setVersion((current) => current + 1) }, [])

  useEffect(() => {
    let alive = true
    managerRequest<{ data: ProjectDetail }>(`projects/${id}`)
      .then((response) => { if (alive) { setProject(response.data); setError(''); setLoadedAt(Date.now()) } })
      .catch((cause: unknown) => { if (alive) setError(cause instanceof Error ? cause.message : 'Project tidak dapat dimuat.') })
      .finally(() => { if (alive) setRefreshing(false) })
    return () => { alive = false }
  }, [id, version])
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 30000); return () => window.clearInterval(timer) }, [])

  const currentStage = useMemo(() => project?.stages.find((stage) => stage.status === 'in_progress' || stage.status === 'ready') ?? project?.stages.find((stage) => stage.status !== 'completed') ?? project?.stages.at(-1) ?? null, [project])
  const stage = project?.stages.find((item) => item.stage === selectedStage) ?? currentStage
  const counts = useMemo(() => {
    const result: Record<'all' | TrackStatus, number> = { all: 0, pending: 0, in_review: 0, revision: 0, approved: 0 }
    stage?.tracks.forEach((track) => { result.all += 1; result[track.status] += 1 })
    return result
  }, [stage])
  const visibleTracks = stage?.tracks.filter((track) => filter === 'all' || track.status === filter) ?? []

  async function review(track: Track, decision: 'approve' | 'request_revision', notes?: string) {
    if (!track.submission_id) return
    setBusyTrack(track.progress_id)
    setActionError('')
    try {
      await managerRequest(`track-progress/${track.progress_id}/submissions/${track.submission_id}/review`, 'POST', { decision, review_notes: decision === 'request_revision' ? notes : null })
      setRevisionFor(null)
      load()
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Review gagal disimpan.')
    } finally {
      setBusyTrack(null)
    }
  }

  if (!project && !error) return <LoadingScreen label="Memuat detail project" />

  const daysLeft = stage?.deadline_at ? Math.ceil((new Date(stage.deadline_at).getTime() - now) / 86400000) : null

  return (
    <div className="manager-shell">
      <ManagerSideNav managerName="Manager" />
      <main className="manager-main pd-page">
        <UpperNavBar breadcrumb={`Operasional / Project / ${project?.code ?? ''}`} path="/project" title={project?.code ?? 'Project'} />
        <div className="pd-content">
          <div className="pd-toolbar">
            <Button className="pd-back" leadingIcon="arrow-right" onClick={() => navigate('/project')} variant="outlined">Kembali</Button>
            {loadedAt > 0 && <span className="pd-sync">Terakhir disinkronkan: {ago(loadedAt, now)}<button aria-label="Sinkronkan ulang" disabled={refreshing} onClick={load} type="button"><Icon className={refreshing ? 'is-spinning' : undefined} name="sync" size={20} /></button></span>}
          </div>

          {error && <p className="pd-error" role="alert">{error} <Button onClick={() => load()} variant="text">Coba lagi</Button></p>}
          {project && <>
            {project.status === 'awaiting_assignment' && <div className="pd-assign-banner" role="status">
              <span className="pd-assign-banner__icon"><Icon name="account-box" size={24} /></span>
              <div><strong>Project ini perlu operator</strong><p>Pembayaran sudah diterima. Tugaskan operator agar produksi bisa dimulai.</p></div>
              <Button leadingIcon="account-box" onClick={() => setAssignOpen(true)}>Pilih Operator</Button>
            </div>}
            <section className="pd-card pd-summary" aria-label="Ringkasan project">
              <div className="pd-summary__top">
                <div><h2>{project.name}</h2><span>{project.code}</span></div>
                <div className="pd-summary__meta">
                  {currentStage && project.status === 'in_progress' ? <Badge icon={stageMeta[currentStage.stage].icon} tone="orange">On Progress</Badge> : <Badge tone={project.status === 'completed' ? 'success' : 'neutral'}>{project.status_label}</Badge>}
                  <span>Tanggal mulai: {dateLong(project.started_at ?? project.created_at)}</span>
                </div>
              </div>
              <div className="pd-summary__row">
                <span className="pd-client"><Avatar person={project.client} />{project.client?.name ?? 'Klien tidak tersedia'}</span>
                <span>Paket: <b>{project.package.name ?? '—'}</b></span>
                <span>Status Pembayaran: <b className={`is-${project.payment.status}`}>{project.payment.label}</b></span>
              </div>
            </section>

            <section className="pd-card pd-pipeline" aria-label="Pipeline produksi audio">
              <h3>Pipeline Produksi Audio</h3>
              <ol>
                {project.stages.map((item, index) => {
                  const state = item.status === 'completed' ? 'done' : item === currentStage ? 'active' : 'waiting'
                  const next = project.stages[index + 1]
                  return (
                    <li className={`is-${state}${item.stage === stage?.stage ? ' is-selected' : ''}`} key={item.id}>
                      {state === 'active' && <span className="pd-pipeline__percent">{item.progress_percent}%</span>}
                      <button aria-label={`Lihat tahap ${item.stage_label}`} aria-pressed={item.stage === stage?.stage} onClick={() => { setSelectedStage(item.stage); setFilter('all') }} type="button"><Icon name={stageMeta[item.stage].icon} size={24} /></button>
                      <strong>{item.stage_label}</strong>
                      <small>{state === 'done' ? 'Selesai' : state === 'active' ? 'Proses' : 'Menunggu'}</small>
                      {next && <span aria-hidden="true" className={`pd-pipeline__line${state === 'done' ? ' is-done' : ''}`} />}
                    </li>
                  )
                })}
              </ol>
            </section>

            {stage && <div className="pd-bottom">
              <section className="pd-card pd-tracks" aria-label={`Tahap ${stage.stage_label}`}>
                <header>
                  <h3>Tahap {stage.stage_label}</h3>
                  <div className="pd-filters" role="group" aria-label="Filter status lagu">{filters.map((item) => <button aria-pressed={filter === item.key} className={filter === item.key ? 'is-active' : ''} key={item.key} onClick={() => setFilter(item.key)} type="button">{item.label} ({counts[item.key]})</button>)}</div>
                </header>
                {actionError && <p className="pd-error" role="alert">{actionError}</p>}
                {visibleTracks.length === 0 ? <p className="pd-empty">{stage.tracks.length ? 'Tidak ada lagu dengan status ini.' : 'Belum ada lagu pada tahap ini.'}</p> : <div className="pd-track-grid">
                  {visibleTracks.map((track) => {
                    const meta = trackMeta[track.status]
                    const busy = busyTrack === track.progress_id
                    return (
                      <article className={`pd-track is-${meta.tone}`} key={track.progress_id}>
                        <div className="pd-track__head">
                          <span aria-hidden="true" className="pd-track__icon"><Icon name="play-circle" size={32} /></span>
                          <div className="pd-track__title"><strong>{track.title ?? 'Lagu'}</strong><span>Versi: {track.version ? `${track.version}.0` : '—'}</span></div>
                          <div className="pd-track__status">
                            <span className={`pd-chip is-${meta.tone}`}><Icon name={meta.icon} size={16} />{meta.label}</span>
                            <span>{track.status === 'approved' || track.status === 'revision' ? <>{track.status === 'approved' ? 'Distujui' : 'Direview'} oleh <b>{track.approved_by ?? 'Manager'}</b></> : track.status === 'in_review' ? 'Menunggu review Manager' : 'Sedang dalam proses pengerjaan'}</span>
                          </div>
                        </div>
                        <div className="pd-track__link">{track.result_url ? <><a href={track.result_url} rel="noopener noreferrer" target="_blank">{track.result_url}</a><button aria-label="Salin link hasil" onClick={() => void navigator.clipboard?.writeText(track.result_url ?? '')} type="button"><Icon name="link" size={20} /></button></> : <span>Belum ada hasil yang dikirim.</span>}</div>
                        {track.status === 'revision' && track.review_notes && <div className="pd-track__note"><Icon name="notes" size={20} /><p><b>Catatan revisi:</b> {track.review_notes}</p></div>}
                        <footer>
                          <button className="pd-track__history" disabled={!track.track_id} onClick={() => setHistoryFor({ stage, track })} type="button"><Icon name="history" size={20} />Riwayat Track</button>
                          <div>
                            {track.status === 'approved' ? <button className="pd-btn is-approve" disabled type="button">Telah Disetujui</button>
                              : track.status === 'revision' ? <button className="pd-btn is-revise" disabled type="button">Permintaan Revisi Telah Dikirim</button>
                                : <>
                                  <button className="pd-btn is-revise" disabled={track.status !== 'in_review' || !track.submission_id || busy} onClick={() => setRevisionFor(track)} type="button">Minta Revisi</button>
                                  <button className="pd-btn is-approve" disabled={track.status !== 'in_review' || !track.submission_id || busy} onClick={() => void review(track, 'approve')} type="button">{busy ? 'Menyimpan…' : 'Setujui Track'}</button>
                                </>}
                          </div>
                        </footer>
                      </article>
                    )
                  })}
                </div>}
              </section>

              <aside className="pd-card pd-operator" aria-label={`Operator ${stage.stage_label}`}>
                <header><h3>Operator {stage.stage_label}</h3></header>
                {stage.operator ? <div className="pd-operator__body">
                  <div className="pd-operator__person"><Avatar person={stage.operator} size={48} /><div><strong>{stage.operator.name}</strong><span>{stage.operator.email}</span></div></div>
                  <div className="pd-operator__skills">{(stage.operator.skills.length ? stage.operator.skills : [stage.stage]).map((skill) => <Badge icon={stageMeta[skill].icon} key={skill} tone={stageMeta[skill].tone}>{skill[0].toUpperCase() + skill.slice(1)}</Badge>)}</div>
                  <dl className="pd-operator__dates">
                    <div><dt>Tanggal Mulai</dt><dd>{dateLong(stage.started_at)}</dd></div>
                    <div><dt>Target Deadline</dt><dd className="is-deadline">{dateLong(stage.deadline_at)}</dd></div>
                    <div className="pd-operator__left"><dt>Sisa Waktu</dt><dd><span className={daysLeft !== null && daysLeft < 0 ? 'is-late' : ''}>{stage.status === 'completed' ? 'Selesai' : daysLeft === null ? 'Belum ada tenggat' : daysLeft < 0 ? `Terlambat ${Math.abs(daysLeft)} hari` : `${daysLeft} hari tersisa`}</span></dd></div>
                  </dl>
                </div> : <div className="pd-operator__none"><p className="pd-empty">Belum ada operator untuk tahap ini.</p>{project.status === 'awaiting_assignment' && <Button leadingIcon="account-box" onClick={() => setAssignOpen(true)}>Pilih Operator</Button>}</div>}
              </aside>
            </div>}
          </>}
        </div>
      </main>

      {assignOpen && project && <AssignOperatorModal close={() => setAssignOpen(false)} project={project as unknown as Row} saved={() => { setAssignOpen(false); load() }} />}
      {revisionFor && <RevisionDialog busy={busyTrack === revisionFor.progress_id} onClose={() => setRevisionFor(null)} onSubmit={(notes) => void review(revisionFor, 'request_revision', notes)} track={revisionFor} />}
      {historyFor && project && <HistoryDialog onClose={() => setHistoryFor(null)} projectId={project.id} stage={historyFor.stage} track={historyFor.track} />}
    </div>
  )
}

function RevisionDialog({ track, busy, onClose, onSubmit }: { track: Track; busy: boolean; onClose: () => void; onSubmit: (notes: string) => void }) {
  const [notes, setNotes] = useState('')
  const submit = (event: FormEvent) => { event.preventDefault(); if (notes.trim().length >= 10) onSubmit(notes.trim()) }
  return <div className="pd-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose() }} role="presentation">
    <form aria-labelledby="pd-revision-title" aria-modal="true" className="pd-dialog" onSubmit={submit} role="dialog">
      <header><h2 id="pd-revision-title">Minta Revisi — {track.title}</h2><button aria-label="Tutup" disabled={busy} onClick={onClose} type="button"><Icon name="close" size={24} /></button></header>
      <label>Catatan revisi untuk operator<textarea autoFocus maxLength={5000} minLength={10} onChange={(event) => setNotes(event.target.value)} placeholder="Contoh: Volume suara Host terlalu dominan dibanding Guest." required rows={4} value={notes} /><small>Minimal 10 karakter.</small></label>
      <footer><Button disabled={busy} onClick={onClose} variant="text">Batal</Button><Button disabled={busy || notes.trim().length < 10} type="submit">{busy ? 'Mengirim…' : 'Kirim Revisi'}</Button></footer>
    </form>
  </div>
}

function HistoryDialog({ projectId, stage, track, onClose }: { projectId: number; stage: Stage; track: Track; onClose: () => void }) {
  const [items, setItems] = useState<HistoryItem[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    managerRequest<{ data: HistoryItem[] }>(`projects/${projectId}/stages/${stage.id}/tracks/${track.track_id}/history`)
      .then((response) => { if (alive) setItems(response.data) })
      .catch((cause: unknown) => { if (alive) setError(cause instanceof Error ? cause.message : 'Riwayat tidak dapat dimuat.') })
    return () => { alive = false }
  }, [projectId, stage.id, track.track_id])
  return <div className="pd-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }} role="presentation">
    <section aria-labelledby="pd-history-title" aria-modal="true" className="pd-dialog" role="dialog">
      <header><h2 id="pd-history-title">Riwayat {track.title} — {stage.stage_label}</h2><button aria-label="Tutup" onClick={onClose} type="button"><Icon name="close" size={24} /></button></header>
      {error ? <p className="pd-error" role="alert">{error}</p> : !items ? <p className="pd-empty">Memuat riwayat…</p> : items.length === 0 ? <p className="pd-empty">Belum ada kiriman.</p> : <ol className="pd-history">
        {items.map((item) => <li key={item.id}><div><strong>Versi {item.version}.0</strong><span>{dateLong(item.submitted_at)}</span></div><a href={item.result_url} rel="noopener noreferrer" target="_blank">{item.result_url}</a>{item.review_decision && <small className={item.review_decision === 'approve' ? 'is-approved' : 'is-revision'}>{item.review_decision === 'approve' ? 'Disetujui' : 'Diminta revisi'}{item.review_notes ? `: ${item.review_notes}` : ''}</small>}</li>)}
      </ol>}
      <footer><Button onClick={onClose} variant="outlined">Tutup</Button></footer>
    </section>
  </div>
}
