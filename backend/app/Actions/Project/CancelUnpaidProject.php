<?php

namespace App\Actions\Project;

use App\Actions\Audit\AuditActor;
use App\Actions\Audit\RecordBusinessChange;
use App\Actions\Booking\CouponPaymentLifecycle;
use App\Enum\InvoiceStatus;
use App\Enum\PaymentStatus;
use App\Enum\ProjectStatus;
use App\Enum\SessionStatus;
use App\Models\Project;
use Illuminate\Support\Facades\DB;

/**
 * Project dari "Buat Project" yang PO-nya tidak dibayar (batas waktu lewat, pembayaran
 * gagal, atau dibatalkan Manager) dianggap tidak jadi dibuat: pembayaran yang masih
 * menunggu ditutup, kupon dilepas, slot rekaman dilepas, invoice dibatalkan, dan project
 * berstatus Cancelled. Project ini disembunyikan dari daftar project Manager.
 */
class CancelUnpaidProject
{
    /** @return bool true bila project benar-benar dibatalkan */
    public function execute(Project $project, PaymentStatus $paymentOutcome = PaymentStatus::Expired, ?AuditActor $actor = null): bool
    {
        return DB::transaction(function () use ($project, $paymentOutcome, $actor): bool {
            $project = Project::query()->whereKey($project->id)->lockForUpdate()->first();
            if ($project === null || $project->status !== ProjectStatus::PendingPayment || $project->payment_due_at === null) {
                return false;
            }
            if ($project->payments()->where('status', PaymentStatus::Paid)->exists()) {
                return false;
            }
            $actor ??= AuditActor::system(self::class);
            $audit = app(RecordBusinessChange::class);

            foreach ($project->payments()->whereIn('status', [PaymentStatus::Pending, PaymentStatus::PendingManualConfirmation])->lockForUpdate()->get() as $payment) {
                $before = $audit->snapshot($payment);
                $payment->update(['status' => $paymentOutcome]);
                app(CouponPaymentLifecycle::class)->release($payment);
                $audit->handle($payment, 'payment.'.$paymentOutcome->value, $before, $actor);
            }

            foreach ($project->recordingSessions()->where('status', SessionStatus::Held)->lockForUpdate()->get() as $session) {
                $before = $audit->snapshot($session);
                $session->update(['status' => SessionStatus::Expired, 'held_until' => null]);
                $audit->handle($session, 'booking.expired', $before, $actor);
            }

            foreach ($project->invoices()->whereIn('status', [InvoiceStatus::Draft, InvoiceStatus::Issued])->lockForUpdate()->get() as $invoice) {
                $before = $audit->snapshot($invoice);
                $invoice->update(['status' => InvoiceStatus::Cancelled]);
                $audit->handle($invoice, 'invoice.cancelled', $before, $actor);
            }

            $before = $audit->snapshot($project);
            $project->update(['status' => ProjectStatus::Cancelled]);
            $audit->handle($project, 'project.payment_timed_out', $before, $actor);

            return true;
        });
    }
}
