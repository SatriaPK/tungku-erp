import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge, Button, Icon, type BadgeTone } from '../../../components/ui'
import { managerRequest } from '../workspace/manager-api'

type Item = { id: number; description: string; details?: string | null; unit_price: number; quantity: number; discount_amount: number; total: number }
type Payment = { id: number; type: string | null; status: string; status_label: string; amount: number; provider: string | null; method: string | null; order_id: string; paid_at: string | null; expires_at: string | null; created_at: string | null }
export type InvoiceDetail = {
  id: number; invoice_number: string; status: string; status_label: string
  subtotal: number; discount_amount: number; tax_amount: number; total: number; notes: string | null
  issue_date: string | null; due_date: string | null; paid_at: string | null; is_overdue: boolean
  coupon: { code?: string } | null
  client: { name: string; email: string | null; phone: string | null } | null
  project: { id: number; code: string; name: string; status: string | null; status_label: string | null; price: number; po_amount: number; package_name: string | null; payment_due_at: string | null } | null
  recording_session: { room_name: string | null; start_at: string | null; end_at: string | null } | null
  items: Item[]; payments: Payment[]
  payment_plan: 'dp' | 'full' | null; payment_method: string | null; po_percentage: number | null
  studio_name: string
}

const origin = import.meta.env.VITE_API_ORIGIN ?? 'http://localhost:8000'
const rupiah = (v: number) => `Rp ${new Intl.NumberFormat('id-ID').format(Number(v) || 0)}`
const dateLong = (v: string | null) => { if (!v) return '—'; const d = new Date(v.length === 10 ? `${v}T00:00:00` : v); return Number.isNaN(d.getTime()) ? v : new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(d) }
const dateTime = (v: string | null) => { if (!v) return '—'; const d = new Date(v); return Number.isNaN(d.getTime()) ? v : new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d) }
const timeOnly = (v: string | null) => v ? new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' }).format(new Date(v)) : ''
const METHOD: Record<string, string> = { cash: 'Tunai di studio', transfer: 'Transfer / Virtual Account', qris: 'QRIS', ewallet: 'E-Wallet' }
const PAY_TONE: Record<string, BadgeTone> = { paid: 'success', pending: 'orange', pending_manual_confirmation: 'orange', failed: 'error', expired: 'error', cancelled: 'error', refunded: 'error' }

function countdown(ms: number) {
  if (ms <= 0) return 'Waktu habis'
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  return d > 0 ? `${d} hari ${h} jam ${m} menit` : `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export function ManagerInvoiceDetail({ id, onBack }: { id: number; onBack: () => void }) {
  const navigate = useNavigate()
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let alive = true
    managerRequest<{ data: InvoiceDetail }>(`invoices/${id}`).then((r) => { if (alive) { setInvoice(r.data); setError('') } })
      .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : 'Invoice tidak dapat dimuat.') })
    return () => { alive = false }
  }, [id, version])

  return <div className="inv-page">
    <button type="button" className="inv-back" onClick={onBack}><Icon name="chevron-left" size={16} aria-hidden="true" /> Kembali ke Invoice</button>
    {error ? <div className="inv-card inv-state" role="alert">{error} <Button variant="text" onClick={() => setVersion((v) => v + 1)}>Coba lagi</Button></div>
      : !invoice ? <div className="inv-card inv-state" role="status">Memuat invoice…</div>
        : invoice.status === 'issued' ? <Checkout invoice={invoice} onChanged={setInvoice} onProject={(pid) => navigate(`/project/${pid}`)} />
          : <Paper invoice={invoice} onProject={(pid) => navigate(`/project/${pid}`)} />}
  </div>
}

/* ---------- Belum dibayar: halaman pembayaran ala checkout ---------- */
function Checkout({ invoice, onChanged, onProject }: { invoice: InvoiceDetail; onChanged: (i: InvoiceDetail) => void; onProject: (id: number) => void }) {
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t) }, [])

  const deadline = invoice.project?.payment_due_at ?? invoice.payments.find((p) => p.status.startsWith('pending'))?.expires_at ?? (invoice.due_date ? `${invoice.due_date}T23:59:59` : null)
  const left = deadline ? new Date(deadline).getTime() - now : null
  const pending = invoice.payments.find((p) => p.status === 'pending' || p.status === 'pending_manual_confirmation')
  const dp = invoice.payment_plan === 'dp' && invoice.project
  const remaining = dp && invoice.project ? Math.max(0, invoice.project.price - invoice.total) : 0

  async function payCash() {
    setBusy(true); setError('')
    try { const r = await managerRequest<{ data: InvoiceDetail }>(`invoices/${invoice.id}/record-cash`, 'POST', {}); onChanged(r.data) }
    catch (e) { setError(e instanceof Error ? e.message : 'Pembayaran gagal dicatat.') } finally { setBusy(false); setAsk(false) }
  }

  return <div className="ivd-checkout">
    <div className="ivd-checkout__main">
      <section className="inv-card ivd-banner">
        <div><span className="ivd-banner__label">Menunggu Pembayaran</span><strong>{rupiah(invoice.total)}</strong><small>{invoice.invoice_number} · diterbitkan {dateLong(invoice.issue_date)}</small></div>
        {left !== null && <div className={`ivd-banner__timer${left <= 0 ? ' is-late' : left < 3600000 ? ' is-urgent' : ''}`}><span>Bayar sebelum</span><strong>{countdown(left)}</strong><small>{dateTime(deadline)}</small></div>}
      </section>

      <section className="inv-card ivd-block">
        <header><h3>Rincian Pesanan</h3>{invoice.project && <button type="button" className="inv-link" onClick={() => onProject(invoice.project!.id)}>Lihat Project <Icon name="arrow-right" size={16} aria-hidden="true" /></button>}</header>
        <div className="ivd-order">
          <span className="ivd-order__icon"><Icon name="music" size={24} aria-hidden="true" /></span>
          <div><strong>{invoice.project?.name ?? invoice.invoice_number}</strong><small>{invoice.project?.package_name ?? 'Sesi rekaman'}{invoice.project ? ` · ${invoice.project.code}` : ''}</small></div>
          <b>{rupiah(invoice.project?.price ?? invoice.subtotal)}</b>
        </div>
        <ul className="ivd-lines">{invoice.items.map((item) => <li key={item.id}><div><span>{item.description}</span>{item.details && <small>{item.details}</small>}</div><em>{item.quantity} × {rupiah(item.unit_price)}</em><b>{rupiah(item.total)}</b></li>)}</ul>
      </section>

      <div className="ivd-two">
        <section className="inv-card ivd-block"><header><h3>Klien</h3></header>
          <dl className="ivd-facts"><div><dt>Nama</dt><dd>{invoice.client?.name ?? '—'}</dd></div><div><dt>Email</dt><dd>{invoice.client?.email ?? '—'}</dd></div><div><dt>No. HP</dt><dd>{invoice.client?.phone ?? '—'}</dd></div></dl>
        </section>
        <section className="inv-card ivd-block"><header><h3>Jadwal Rekaman</h3></header>
          {invoice.recording_session?.start_at ? <dl className="ivd-facts"><div><dt>Tanggal</dt><dd>{dateLong(invoice.recording_session.start_at)}</dd></div><div><dt>Jam</dt><dd>{timeOnly(invoice.recording_session.start_at)}–{timeOnly(invoice.recording_session.end_at)} WIB</dd></div><div><dt>Ruangan</dt><dd>{invoice.recording_session.room_name ?? '—'}</dd></div></dl>
            : <p className="ivd-muted">Tidak ada sesi rekaman pada invoice ini.</p>}
        </section>
      </div>
    </div>

    <aside className="inv-card ivd-summary">
      <h3>Ringkasan Pembayaran</h3>
      <dl>
        <div><dt>Harga project</dt><dd>{rupiah(invoice.project?.price ?? invoice.subtotal)}</dd></div>
        {invoice.discount_amount > 0 && <div><dt>Diskon{invoice.coupon?.code ? ` (${invoice.coupon.code})` : ''}</dt><dd className="is-discount">− {rupiah(invoice.discount_amount)}</dd></div>}
        <div><dt>Jenis pembayaran</dt><dd>{dp ? `DP ${invoice.po_percentage ?? 50}%` : 'Lunas'}</dd></div>
        <div><dt>Metode</dt><dd>{METHOD[invoice.payment_method ?? ''] ?? 'Belum dipilih'}</dd></div>
      </dl>
      <div className="ivd-summary__total"><span>Total tagihan</span><strong>{rupiah(invoice.total)}</strong></div>
      {dp && remaining > 0 && <p className="ivd-note">Sisa {rupiah(remaining)} ditagih setelah produksi selesai.</p>}
      {pending && <p className="ivd-status"><Badge tone={PAY_TONE[pending.status] ?? 'neutral'}>{pending.status_label}</Badge>{pending.provider === 'cash' ? 'Tunai menunggu konfirmasi' : `Klien memulai pembayaran ${METHOD[pending.method ?? ''] ?? ''}`.trim()}</p>}
      {error && <p className="inv-error" role="alert">{error}</p>}
      {ask ? <div className="ivd-ask"><p>Konfirmasi uang tunai <b>{rupiah(invoice.total)}</b> sudah diterima dari {invoice.client?.name ?? 'klien'}?</p><div><Button variant="outlined" disabled={busy} onClick={() => setAsk(false)}>Batal</Button><Button disabled={busy} onClick={() => void payCash()}>{busy ? 'Menyimpan…' : 'Ya, Sudah Diterima'}</Button></div></div>
        : <Button className="ivd-summary__cta" disabled={busy || (left !== null && left <= 0 && Boolean(invoice.project?.payment_due_at))} onClick={() => setAsk(true)}>Terima Pembayaran Tunai</Button>}
      <Button className="ivd-summary__cta" variant="outlined" onClick={() => { void navigator.clipboard?.writeText(invoice.invoice_number); setCopied(true); window.setTimeout(() => setCopied(false), 1500) }}>{copied ? 'Nomor invoice disalin' : 'Salin Nomor Invoice'}</Button>
      <p className="ivd-muted">Untuk transfer, QRIS, atau e-wallet, klien membayar invoice ini dari portal klien. Status berubah otomatis setelah pembayaran berhasil.</p>
    </aside>
  </div>
}

/* ---------- Sudah dibayar (DP/Lunas) atau ditutup: kertas invoice ---------- */
function Paper({ invoice, onProject }: { invoice: InvoiceDetail; onProject: (id: number) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dp = invoice.payment_plan === 'dp' && invoice.project && invoice.project.price > invoice.total
  const stamp = invoice.status === 'paid' ? (dp ? 'DP LUNAS' : 'LUNAS') : invoice.status === 'cancelled' ? 'DIBATALKAN' : invoice.status === 'refunded' ? 'DIKEMBALIKAN' : 'DRAFT'
  const paid = invoice.payments.filter((p) => p.status === 'paid')

  async function download() {
    setBusy(true); setError('')
    try {
      const res = await fetch(`${origin}/api/v1/manager/invoices/${invoice.id}/pdf`, { credentials: 'include', headers: { Accept: 'application/pdf' } })
      if (!res.ok) throw new Error('PDF gagal diunduh.')
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a'); a.href = url; a.download = `${invoice.invoice_number}.pdf`; a.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) { setError(e instanceof Error ? e.message : 'PDF gagal diunduh.') } finally { setBusy(false) }
  }

  return <div className="ivd-paper-wrap">
    <div className="ivd-paper-tools">
      {invoice.project && <Button variant="outlined" onClick={() => onProject(invoice.project!.id)}>Lihat Project</Button>}
      <Button variant="outlined" leadingIcon="file" onClick={() => window.print()}>Cetak</Button>
      <Button leadingIcon="download" disabled={busy} onClick={() => void download()}>{busy ? 'Mengunduh…' : 'Unduh PDF'}</Button>
    </div>
    {error && <p className="inv-error" role="alert">{error}</p>}
    <article className="ivd-paper" aria-label={`Invoice ${invoice.invoice_number}`}>
      <span className={`ivd-stamp is-${invoice.status}`}>{stamp}</span>
      <header className="ivd-paper__head">
        <div><strong className="ivd-paper__brand">{invoice.studio_name}</strong><small>Studio Rekaman &amp; Produksi Musik</small></div>
        <div className="ivd-paper__title"><h2>INVOICE</h2><span>{invoice.invoice_number}</span></div>
      </header>
      <div className="ivd-paper__meta">
        <div><h4>Ditagihkan kepada</h4><p><b>{invoice.client?.name ?? '—'}</b><br />{invoice.client?.email}{invoice.client?.phone ? <><br />{invoice.client.phone}</> : null}</p></div>
        <dl><div><dt>Tanggal terbit</dt><dd>{dateLong(invoice.issue_date)}</dd></div><div><dt>Jatuh tempo</dt><dd>{dateLong(invoice.due_date)}</dd></div>{invoice.paid_at && <div><dt>Tanggal bayar</dt><dd>{dateLong(invoice.paid_at)}</dd></div>}{invoice.project && <div><dt>Project</dt><dd>{invoice.project.name} ({invoice.project.code})</dd></div>}</dl>
      </div>
      <table className="ivd-paper__table">
        <thead><tr><th>#</th><th>Deskripsi</th><th>Qty</th><th>Harga</th><th>Jumlah</th></tr></thead>
        <tbody>{invoice.items.map((item, i) => <tr key={item.id}><td>{i + 1}</td><td>{item.description}{item.details && <small>{item.details}</small>}</td><td>{item.quantity}</td><td>{rupiah(item.unit_price)}</td><td>{rupiah(item.total)}</td></tr>)}</tbody>
      </table>
      <div className="ivd-paper__totals">
        <dl>
          <div><dt>Subtotal</dt><dd>{rupiah(invoice.subtotal)}</dd></div>
          {invoice.discount_amount > 0 && <div><dt>Diskon{invoice.coupon?.code ? ` (${invoice.coupon.code})` : ''}</dt><dd>− {rupiah(invoice.discount_amount)}</dd></div>}
          {invoice.tax_amount > 0 && <div><dt>Pajak</dt><dd>{rupiah(invoice.tax_amount)}</dd></div>}
          <div className="is-total"><dt>Total</dt><dd>{rupiah(invoice.total)}</dd></div>
          {dp && invoice.project && <div className="is-muted"><dt>Sisa pelunasan</dt><dd>{rupiah(invoice.project.price - invoice.total)}</dd></div>}
        </dl>
      </div>
      {paid.length > 0 && <section className="ivd-paper__payments"><h4>Riwayat Pembayaran</h4>
        <table><tbody>{paid.map((p) => <tr key={p.id}><td>{dateTime(p.paid_at)}</td><td>{METHOD[p.method ?? ''] ?? p.provider ?? '—'}</td><td>{p.order_id}</td><td>{rupiah(p.amount)}</td></tr>)}</tbody></table>
      </section>}
      <footer className="ivd-paper__foot">Terima kasih telah mempercayakan produksi musik Anda kepada {invoice.studio_name}.{invoice.notes ? ` ${invoice.notes}` : ''}</footer>
    </article>
  </div>
}
