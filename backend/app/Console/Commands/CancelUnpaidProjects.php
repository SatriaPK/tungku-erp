<?php

namespace App\Console\Commands;

use App\Actions\Project\CancelUnpaidProject;
use App\Enum\ProjectStatus;
use App\Models\Project;
use Illuminate\Console\Command;

class CancelUnpaidProjects extends Command
{
    protected $signature = 'project:cancel-unpaid {--limit=100}';

    protected $description = 'Batalkan project Buat Project yang PO-nya tidak dibayar sampai batas waktu';

    public function handle(CancelUnpaidProject $action): int
    {
        $count = 0;
        Project::query()
            ->where('status', ProjectStatus::PendingPayment)
            ->whereNotNull('payment_due_at')
            ->where('payment_due_at', '<=', now())
            ->limit((int) $this->option('limit'))
            ->get()
            ->each(function (Project $project) use ($action, &$count): void {
                if ($action->execute($project)) {
                    $count++;
                }
            });
        $this->info("Dibatalkan: {$count} project.");

        return self::SUCCESS;
    }
}
