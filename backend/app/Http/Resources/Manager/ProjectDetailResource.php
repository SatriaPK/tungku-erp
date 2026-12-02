<?php

namespace App\Http\Resources\Manager;

use App\Enum\PaymentStatus;
use App\Enum\PaymentType;
use App\Models\Project;
use App\Models\ProjectStage;
use App\Models\TrackStageProgress;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Detail satu project untuk halaman Manager "Detail Project":
 * pipeline tahap, lagu per tahap beserta kiriman terakhir, dan operator per tahap.
 *
 * @mixin Project
 */
class ProjectDetailResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $tz = config('app.timezone');
        $time = fn ($value) => $value?->copy()->setTimezone($tz)->toIso8601String();
        $person = fn (?User $user) => $user === null ? null : [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'avatar_url' => $user->avatarUrl(),
        ];

        $paid = $this->payments->where('status', PaymentStatus::Paid);
        $finalPaid = $paid->contains(fn ($payment) => $payment->type === PaymentType::Final);
        $poPaid = $paid->contains(fn ($payment) => $payment->type === PaymentType::Po);
        [$paymentKey, $paymentLabel] = match (true) {
            $finalPaid || ($poPaid && (int) $this->final_payment_amount === 0) => ['paid', 'Lunas'],
            $poPaid => ['po_paid', 'PO Lunas'],
            default => ['unpaid', 'Belum Dibayar'],
        };

        return [
            'id' => $this->id,
            'code' => $this->code,
            'name' => $this->name,
            'status' => $this->status->value,
            'status_label' => $this->status->label(),
            'price' => (int) $this->price,
            'created_at' => $time($this->created_at),
            'started_at' => $time($this->stages->whereNotNull('started_at')->sortBy('started_at')->first()?->started_at),
            'client' => $person($this->client),
            'package' => [
                'id' => $this->package_id,
                'name' => $this->package?->name ?? data_get($this->package_snapshot, 'name'),
            ],
            'payment' => ['status' => $paymentKey, 'label' => $paymentLabel],
            'stages' => $this->stages->sortBy('sequence')->values()->map(function (ProjectStage $stage) use ($time, $person): array {
                $tracks = $stage->trackProgress;
                $approved = $tracks->filter(fn (TrackStageProgress $progress) => $progress->status->value === 'approved')->count();

                return [
                    'id' => $stage->id,
                    'stage' => $stage->stage->value,
                    'stage_label' => $stage->stage->label(),
                    'status' => $stage->status->value,
                    'status_label' => $stage->status->label(),
                    'progress_percent' => $tracks->count() > 0 ? (int) round($approved / $tracks->count() * 100) : 0,
                    'started_at' => $time($stage->started_at),
                    'deadline_at' => $time($stage->deadline_at),
                    'completed_at' => $time($stage->completed_at),
                    'operator' => $stage->operator === null ? null : $person($stage->operator) + [
                        // Keahlian = tahap yang pernah ditugaskan, sama seperti halaman Operator.
                        'skills' => $stage->operator->stageAssignments()->distinct()->pluck('stage')->map(fn ($value) => $value instanceof \BackedEnum ? $value->value : $value)->values(),
                    ],
                    'tracks' => $tracks->map(function (TrackStageProgress $progress) use ($time): array {
                        $latest = $progress->submissions->sortByDesc('version')->first();

                        return [
                            'progress_id' => $progress->id,
                            'track_id' => $progress->track?->id,
                            'title' => $progress->track?->title,
                            'status' => $progress->status->value,
                            'status_label' => $progress->status->label(),
                            'version' => $latest?->version ?? $progress->current_version,
                            'result_url' => $latest?->result_url ?? $progress->result_url,
                            'review_notes' => $progress->review_notes,
                            'submission_id' => $latest?->id,
                            'submitted_at' => $time($latest?->submitted_at ?? $progress->submitted_at),
                            'approved_at' => $time($progress->approved_at),
                            // Penyetuju, atau peninjau terakhir bila diminta revisi.
                            'approved_by' => $progress->approver?->name ?? $latest?->reviewedBy?->name,
                        ];
                    })->values(),
                ];
            }),
        ];
    }
}
