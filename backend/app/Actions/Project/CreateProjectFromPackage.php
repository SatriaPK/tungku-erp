<?php

namespace App\Actions\Project;

use App\Actions\Audit\AuditActor;
use App\Actions\Audit\RecordBusinessChange;
use App\Actions\Booking\ApplyBookingCoupon;
use App\Actions\Booking\CouponPaymentLifecycle;
use App\Actions\Invoice\GenerateInvoice;
use App\Actions\Invoice\IssueInvoice;
use App\Actions\Notification\NotifyBusinessEvent;
use App\Enum\PaymentProvider;
use App\Enum\PaymentStatus;
use App\Enum\PaymentType;
use App\Enum\ProjectStatus;
use App\Models\Invoice;
use App\Models\Package;
use App\Models\Payment;
use App\Models\Project;
use App\Models\ProjectStage;
use App\Models\ProjectTrack;
use App\Models\StudioSetting;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

/**
 * A manager creates a project for a client from a package ("Buat Project").
 *
 * The project starts as PendingPayment with an issued invoice for the package
 * price, exactly like a project created from an accepted quotation, so the
 * client can pay it from the client portal (or the manager records cash).
 *
 * Opsi "Detail & Pembayaran" (semua opsional, default = perilaku lama):
 * - coupon_code   : potongan kupon memakai aturan kupon yang sama dengan booking klien.
 * - payment_plan  : 'full' (lunas) atau 'dp'. DP menagih po_percentage (default 50%) di
 *                   invoice pertama; sisanya ditagih otomatis sebagai pembayaran akhir.
 * - payment_method: 'cash' | 'transfer' | 'qris' | 'ewallet'. Tunai langsung membuat
 *                   pembayaran tunai yang menunggu konfirmasi Manager; metode lain dibayar
 *                   klien lewat gateway dari portal klien.
 */
class CreateProjectFromPackage
{
    public function __construct(
        private readonly GenerateInvoice $generateInvoice,
        private readonly IssueInvoice $issueInvoice,
    ) {}

    /**
     * @param  array{coupon_code?: ?string, payment_plan?: ?string, payment_method?: ?string}  $options
     * @return array{project: Project, invoice: Invoice, payment: ?Payment}
     */
    public function execute(User $manager, Package $package, User $client, string $name, array $options = []): array
    {
        $plan = $options['payment_plan'] ?? 'full';
        $method = $options['payment_method'] ?? null;
        $couponCode = trim((string) ($options['coupon_code'] ?? ''));
        if (! $package->is_active) {
            throw new InvalidArgumentException('Paket tidak aktif.');
        }
        if (! $client->isClient() || ! $client->is_active) {
            throw new InvalidArgumentException('Pilih klien yang aktif.');
        }
        if ($package->price <= 0) {
            throw new InvalidArgumentException('Harga paket harus lebih dari nol.');
        }

        return DB::transaction(function () use ($manager, $package, $client, $name, $plan, $method, $couponCode): array {
            $project = Project::create([
                'code' => 'PRJ-'.strtoupper(bin2hex(random_bytes(6))),
                'client_id' => $client->id,
                'package_id' => $package->id,
                'name' => trim($name),
                'package_snapshot' => [
                    'source' => 'package', 'package_id' => $package->id,
                    'name' => $package->name,
                    'track_count' => $package->track_count,
                    'recording_hours' => $package->recording_hours,
                    'include_recording' => $package->include_recording,
                    'include_editing' => $package->include_editing,
                    'include_mixing' => $package->include_mixing,
                    'include_mastering' => $package->include_mastering,
                    'price' => $package->price,
                ],
                'price' => $package->price,
                'po_amount' => $package->price,
                'status' => ProjectStatus::PendingPayment,
            ]);

            for ($position = 1; $position <= max(1, (int) $package->track_count); $position++) {
                ProjectTrack::create(['project_id' => $project->id, 'title' => "Track {$position}", 'position' => $position]);
            }
            foreach ($package->includedStages() as $sequence => $stage) {
                ProjectStage::create(['project_id' => $project->id, 'stage' => $stage, 'sequence' => $sequence + 1]);
            }

            app(RecordBusinessChange::class)->handle($project, 'project.created', [], AuditActor::user($manager));

            $invoice = $this->generateInvoice->fromProject($project);

            if ($couponCode !== '') {
                app(ApplyBookingCoupon::class)->apply($invoice, $couponCode, $package->id);
                $invoice->refresh();
                $project->refresh();
            }

            $poPercentage = null;
            if ($plan === 'dp') {
                $poPercentage = (float) (StudioSetting::query()->where('key', 'po_percentage')->value('value') ?? 50);
                $poPercentage = min(100, max(1, $poPercentage));
                $poAmount = min((int) $project->price, max(1, (int) round($project->price * $poPercentage / 100)));
                $project->update(['po_amount' => $poAmount]);
                $this->billDownPayment($invoice, $poAmount, $poPercentage);
            }

            $invoice->update(['metadata' => array_merge($invoice->metadata ?? [], array_filter([
                'payment_plan' => $plan,
                'payment_method' => $method,
                'po_percentage' => $poPercentage,
            ], fn ($value) => $value !== null))]);

            $invoice = $this->issueInvoice->execute($invoice->fresh());

            $payment = null;
            if ($method === 'cash') {
                $payment = Payment::create([
                    'project_id' => $project->id,
                    'invoice_id' => $invoice->id,
                    'type' => PaymentType::Po,
                    'amount' => $invoice->total,
                    'status' => PaymentStatus::PendingManualConfirmation,
                    'provider' => PaymentProvider::Cash,
                    'payment_method' => 'cash',
                    'order_id' => sprintf('INV-%s-%05d-%s', now()->format('Ymd'), $invoice->id, Str::upper(Str::random(8))),
                    'notes' => 'Pembayaran tunai di studio, dibuat dari Buat Project.',
                ]);
                app(CouponPaymentLifecycle::class)->reserve($payment);
                app(RecordBusinessChange::class)->handle($payment, 'payment.created', [], AuditActor::user($manager));
            }

            app(NotifyBusinessEvent::class)->project($project, 'project_created');

            return ['project' => $project->fresh(['client', 'stages']), 'invoice' => $invoice->fresh(), 'payment' => $payment];
        });
    }

    /**
     * Invoice pertama hanya menagih DP; nilai kupon tetap tercatat di metadata
     * agar reservasi/penebusan kupon berjalan seperti biasa saat dibayar.
     */
    private function billDownPayment(Invoice $invoice, int $poAmount, float $poPercentage): void
    {
        $label = rtrim(rtrim(number_format($poPercentage, 2, '.', ''), '0'), '.');
        $items = $invoice->items()->orderBy('id')->get();
        foreach ($items as $index => $item) {
            $amount = $index === 0 ? $poAmount : 0;
            $item->update([
                'description' => $index === 0 ? "DP {$label}% - {$item->description}" : $item->description,
                'unit_price' => $amount,
                'quantity' => 1,
                'subtotal' => $amount,
                'discount_amount' => 0,
                'total' => $amount,
            ]);
        }
        $invoice->update(['subtotal' => $poAmount, 'discount_amount' => 0, 'total' => $poAmount]);
    }
}