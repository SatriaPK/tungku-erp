<?php

namespace App\Http\Controllers\Api\V1\Manager;

use App\Actions\Audit\AuditActor;
use App\Actions\Audit\RecordBusinessChange;
use App\Actions\Booking\CouponPaymentLifecycle;
use App\Actions\Payment\ConfirmManualPayment;
use App\Enum\InvoiceStatus;
use App\Enum\PaymentProvider;
use App\Enum\PaymentStatus;
use App\Enum\PaymentType;
use App\Http\Controllers\Controller;
use App\Http\Resources\InvoiceResource;
use App\Models\Invoice;
use App\Models\Payment;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

/**
 * Detail invoice untuk Manager.
 * - Terbit (belum dibayar): halaman pembayaran (ringkasan pesanan, batas waktu, catat tunai).
 * - Sudah dibayar (DP/lunas): kertas invoice + unduh PDF.
 */
class InvoiceController extends Controller
{
    public function show(Invoice $invoice): JsonResponse
    {
        $invoice->load(['client', 'project.package', 'recordingSession.room', 'items', 'latestPayment', 'payments']);
        $project = $invoice->project;
        $session = $invoice->recordingSession;
        $meta = $invoice->metadata ?? [];

        return response()->json(['data' => array_merge((new InvoiceResource($invoice))->resolve(), [
            'client' => $invoice->client ? ['id' => $invoice->client->id, 'name' => $invoice->client->name, 'email' => $invoice->client->email, 'phone' => $invoice->client->phone] : null,
            'project' => $project ? [
                'id' => $project->id, 'code' => $project->code, 'name' => $project->name,
                'status' => $project->status?->value, 'status_label' => $project->status?->label(),
                'price' => (int) $project->price, 'po_amount' => (int) $project->po_amount,
                'package_name' => $project->package_snapshot['name'] ?? $project->package?->name,
                'payment_due_at' => $project->payment_due_at?->copy()->setTimezone(config('app.timezone'))->toIso8601String(),
            ] : null,
            'recording_session' => $session ? [
                'id' => $session->id, 'room_name' => $session->room?->name,
                'start_at' => $session->start_at?->copy()->setTimezone(config('app.timezone'))->toIso8601String(),
                'end_at' => $session->end_at?->copy()->setTimezone(config('app.timezone'))->toIso8601String(),
            ] : null,
            'payment_plan' => $meta['payment_plan'] ?? null,
            'payment_method' => $meta['payment_method'] ?? null,
            'po_percentage' => $meta['po_percentage'] ?? null,
            'payments' => $invoice->payments->sortByDesc('id')->values()->map(fn (Payment $p) => [
                'id' => $p->id, 'type' => $p->type?->value, 'status' => $p->status->value, 'status_label' => $p->status->label(),
                'amount' => (int) $p->amount, 'provider' => $p->provider?->value, 'method' => $p->payment_method,
                'order_id' => $p->order_id,
                'paid_at' => $p->paid_at?->copy()->setTimezone(config('app.timezone'))->toIso8601String(),
                'expires_at' => $p->expires_at?->copy()->setTimezone(config('app.timezone'))->toIso8601String(),
                'created_at' => $p->created_at?->copy()->setTimezone(config('app.timezone'))->toIso8601String(),
            ]),
            'studio_name' => config('app.name') === 'Laravel' ? 'Tungku Studio' : config('app.name'),
        ])]);
    }

    public function pdf(Invoice $invoice): Response
    {
        $invoice->load(['client', 'project', 'items']);

        return Pdf::loadView('pdf.invoice', [
            'invoice' => $invoice,
            'studioName' => config('app.name') === 'Laravel' ? 'Tungku Studio' : config('app.name'),
        ])->setPaper('a4')->download($invoice->invoice_number.'.pdf');
    }

    /** Catat pembayaran tunai yang diterima di studio untuk invoice yang masih Terbit. */
    public function recordCash(Request $request, Invoice $invoice): JsonResponse
    {
        $data = $request->validate(['note' => ['nullable', 'string', 'max:500']]);
        if ($invoice->status !== InvoiceStatus::Issued || $invoice->total <= 0) {
            return response()->json(['message' => 'Hanya invoice berstatus Terbit yang bisa dibayar.'], 422);
        }
        $projectId = $invoice->project_id ?? $invoice->recordingSession?->project_id;

        try {
            $payment = DB::transaction(function () use ($invoice, $projectId, $request): Payment {
                $locked = Invoice::query()->whereKey($invoice->id)->lockForUpdate()->firstOrFail();
                if ($locked->payments()->where('status', PaymentStatus::Paid)->exists()) {
                    throw new InvalidArgumentException('Invoice ini sudah dibayar.');
                }
                $pending = $locked->payments()->where('provider', PaymentProvider::Cash)
                    ->whereIn('status', [PaymentStatus::Pending, PaymentStatus::PendingManualConfirmation])->latest('id')->first();
                if ($pending) {
                    return $pending;
                }
                $type = $locked->payments()->latest('id')->value('type');
                $payment = Payment::create([
                    'project_id' => $projectId,
                    'invoice_id' => $locked->id,
                    'type' => $type instanceof PaymentType ? $type : ($type ? PaymentType::from($type) : PaymentType::Po),
                    'amount' => $locked->total,
                    'status' => PaymentStatus::PendingManualConfirmation,
                    'provider' => PaymentProvider::Cash,
                    'payment_method' => 'cash',
                    'order_id' => sprintf('INV-%s-%05d-%s', now()->format('Ymd'), $locked->id, Str::upper(Str::random(8))),
                    'notes' => 'Pembayaran tunai dicatat dari detail invoice.',
                ]);
                app(CouponPaymentLifecycle::class)->reserve($payment);
                app(RecordBusinessChange::class)->handle($payment, 'payment.created', [], AuditActor::user($request->user()));

                return $payment;
            });
            app(ConfirmManualPayment::class)->execute($payment, $data['note'] ?? "Pembayaran tunai diterima di studio ({$invoice->invoice_number}).");
        } catch (InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return $this->show($invoice->fresh());
    }
}
