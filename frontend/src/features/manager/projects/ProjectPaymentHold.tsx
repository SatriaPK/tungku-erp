import { useEffect, useState } from 'react'
import { Button, Icon } from '../../../components/ui'
import type { CreatedManagerProject } from '../../../lib/manager-packages-api'
import { managerRequest } from '../workspace/manager-api'

type Hold = { status: string; payment_due_at: string | null; payment: { id: number; status: string; method: string | null; amount: number } | null }
export type HoldOutcome = 'paid' | 'cancelled'

const rupiah = (value: number) => `Rp ${new Intl.NumberFormat('id-ID').format(value)}`
const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` }

/**
 * Langkah "Tunggu Pembayaran": project ditahan sampai PO dibayar.
 * Tunai → Manager mengonfirmasi uang diterima di sini. Metode lain → klien membayar
 * invoice dari portal; halaman ini memeriksa status tiap 5 detik.
 * Lewat batas waktu / dibatalkan → project tidak jadi dibuat.
 */
export function ProjectPaymentHold({ created, onDone }: { created: CreatedManagerProject; onDone: (outcome: HoldOutcome) => void }) {
  const [hold, setHold] = useState<Hold>({ status: created.project.status, payment_due_at: created.project.payment_due_at ?? null, payment: created.payment ? { id: created.payment.id, status: created.payment.status, method: 'cash', amount: Number(created.payment.amount) } : null })
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState<'confirm' | 'cancel' | null>(null)
  const [askCancel, setAskCancel] = useState(false)
  const [error, setError] = useState('')
  const id = created.project.id
  const cash = hold.payment?.method === 'cash'
  const left = hold.payment_due_at ? new Date(hold.payment_due_at).getTime() - now : 0

  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t) }, [])
  useEffect(() => {
    let alive = true
    const poll = () => managerRequest<{ data: Hold }>(`projects/${id}/payment-hold`).then((r) => { if (alive) setHold(r.data) }).catch(() => undefined)
    const t = window.setInterval(poll, 5000)
    return () => { alive = false; window.clearInterval(t) }
  }, [id])
  // Saat hitung mundur habis, minta server memutuskan (server membatalkan bila belum dibayar).
  useEffect(() => {
    if (left > 0 || !hold.payment_due_at || hold.status !== 'pending_payment') return
    managerRequest<{ data: Hold }>(`projects/${id}/payment-hold`).then((r) => setHold(r.data)).catch(() => undefined)
  }, [left <= 0, hold.payment_due_at, hold.status, id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (hold.status === 'pending_payment') return
    onDone(hold.status === 'cancelled' ? 'cancelled' : 'paid')
  }, [hold.status]) // eslint-disable-line react-hooks/exhaustive-deps

  async function confirmCash() {
    if (!hold.payment) return
    setBusy('confirm'); setError('')
    try {
      await managerRequest(`payments/${hold.payment.id}/confirm`, 'POST', { note: `Pembayaran tunai diterima di studio (Buat Project ${created.project.code}).` })
      const r = await managerRequest<{ data: Hold }>(`projects/${id}/payment-hold`)
      setHold(r.data)
    } catch (e) { setError(e instanceof Error ? e.message : 'Konfirmasi gagal.') } finally { setBusy(null) }
  }

  async function cancel() {
    setBusy('cancel'); setError('')
    try { await managerRequest(`projects/${id}/cancel-pending`, 'POST'); setHold({ ...hold, status: 'cancelled' }) }
    catch (e) { setError(e instanceof Error ? e.message : 'Gagal membatalkan.') } finally { setBusy(null); setAskCancel(false) }
  }

  return <section className="pc-done pc-hold" aria-live="polite">
    <div className="pc-done__icon pc-hold__icon"><Icon name="history" size={32} /></div>
    <h2>Menunggu Pembayaran</h2>
    <p>Project <strong>{created.project.name}</strong> untuk {created.project.client_name} belum dibuat. {hold.payment_due_at ? 'Slot dan project ditahan sampai pembayaran diterima.' : ''}</p>
    {hold.payment_due_at && <div className={`pc-hold__timer${left < 60000 ? ' is-urgent' : ''}`}><span>Sisa waktu</span><strong>{clock(left)}</strong></div>}
    <dl>
      <div><dt>No. Invoice</dt><dd>{created.invoice.invoice_number}</dd></div>
      <div><dt>Ditagih Sekarang</dt><dd>{rupiah(Number(created.invoice.total))}</dd></div>
      <div><dt>Metode</dt><dd>{cash ? 'Tunai di studio' : 'Dibayar klien lewat portal'}</dd></div>
    </dl>
    <p className="pc-hold__note">{cash
      ? 'Terima uang dari klien, lalu tekan "Konfirmasi Pembayaran Diterima".'
      : 'Minta klien membuka portal Tungku dan membayar invoice ini. Halaman ini otomatis lanjut setelah pembayaran berhasil.'}</p>
    {error && <p className="pc-error" role="alert">{error}</p>}
    {askCancel ? <div className="pc-hold__ask">
      <p>Batalkan project ini? Slot rekaman akan dilepas dan project tidak dibuat.</p>
      <div className="pc-done__actions"><Button onClick={() => setAskCancel(false)} variant="outlined">Tidak</Button><Button disabled={busy !== null} onClick={() => void cancel()}>{busy === 'cancel' ? 'Membatalkan…' : 'Ya, Batalkan'}</Button></div>
    </div> : <div className="pc-done__actions">
      <Button disabled={busy !== null} onClick={() => setAskCancel(true)} variant="outlined">Pembayaran Gagal / Batalkan</Button>
      {cash && <Button disabled={busy !== null || left <= 0} onClick={() => void confirmCash()}>{busy === 'confirm' ? 'Mengonfirmasi…' : 'Konfirmasi Pembayaran Diterima'}</Button>}
    </div>}
  </section>
}
