<?php

namespace App\Actions\Project;

use App\Actions\Audit\AuditActor;
use App\Actions\Audit\RecordBusinessChange;
use App\Actions\Invoice\GenerateInvoice;
use App\Actions\Invoice\IssueInvoice;
use App\Actions\Notification\NotifyBusinessEvent;
use App\Enum\ProjectStatus;
use App\Models\Invoice;
use App\Models\Package;
use App\Models\Project;
use App\Models\ProjectStage;
use App\Models\ProjectTrack;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * A manager creates a project for a client from a package ("Buat Project").
 *
 * The project starts as PendingPayment with an issued invoice for the package
 * price, exactly like a project created from an accepted quotation, so the
 * client can pay it from the client portal (or the manager records cash).
 */
class CreateProjectFromPackage
{
    public function __construct(
        private readonly GenerateInvoice $generateInvoice,
        private readonly IssueInvoice $issueInvoice,
    ) {}

    /**
     * @return array{project: Project, invoice: Invoice}
     */
    public function execute(User $manager, Package $package, User $client, string $name): array
    {
        if (! $package->is_active) {
            throw new InvalidArgumentException('Paket tidak aktif.');
        }
        if (! $client->isClient() || ! $client->is_active) {
            throw new InvalidArgumentException('Pilih klien yang aktif.');
        }
        if ($package->price <= 0) {
            throw new InvalidArgumentException('Harga paket harus lebih dari nol.');
        }

        return DB::transaction(function () use ($manager, $package, $client, $name): array {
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
            $invoice = $this->issueInvoice->execute($invoice->fresh());

            app(NotifyBusinessEvent::class)->project($project, 'project_created');

            return ['project' => $project->fresh(['client', 'stages']), 'invoice' => $invoice];
        });
    }
}
