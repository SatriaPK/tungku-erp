<?php

namespace App\Http\Controllers\Api\V1\Manager;

use App\Actions\Audit\AuditActor;
use App\Actions\Booking\ApplyBookingCoupon;
use App\Actions\Booking\CheckAvailability;
use App\Actions\Project\CancelUnpaidProject;
use App\Actions\Project\CreateProjectFromPackage;
use App\Actions\Project\LoadProjectCardProgress;
use App\Http\Controllers\Controller;
use App\Http\Requests\Manager\ProjectIndexRequest;
use App\Http\Resources\Manager\ProjectDetailResource;
use App\Http\Resources\Manager\ProjectIndexResource;
use App\Enum\PaymentStatus;
use App\Enum\ProjectStatus;
use App\Models\Package;
use App\Models\Room;
use Carbon\Carbon;
use App\Models\Project;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use InvalidArgumentException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/** @tags Project */
class ProjectController extends Controller
{
    /**
     * List projects for Manager project cards. Newest and oldest sorting use project creation date.
     */
    public function index(ProjectIndexRequest $request): AnonymousResourceCollection
    {
        $filters = $request->validated();
        $stageValue = $filters['stage'] ?? null;

        $projects = Project::query()
            ->select('projects.*')
            ->with(['client:id,name', 'currentStage.operator:id,name'])
            ->withCount('tracks')
            // Project "Buat Project" baru tampil setelah PO dibayar; yang batal karena tidak dibayar disembunyikan.
            ->where(fn (Builder $query) => $query->whereNull('payment_due_at')
                ->orWhereNotIn('status', [ProjectStatus::PendingPayment->value, ProjectStatus::Cancelled->value]))
            ->when(isset($filters['search']), fn (Builder $query) => $query->where(function (Builder $query) use ($filters): void {
                $query->where('name', 'like', '%'.$filters['search'].'%')
                    ->orWhereHas('client', fn (Builder $client) => $client->where('name', 'like', '%'.$filters['search'].'%'));
            }))
            ->when(isset($filters['status']), fn (Builder $query) => $query->where('status', $filters['status']))
            ->when($stageValue !== null, fn (Builder $query) => $query->whereHas('stages', fn (Builder $stage) => $stage->where('stage', $stageValue)))
            ->when(($filters['sort'] ?? 'newest') === 'oldest', fn (Builder $query) => $query->orderBy('created_at')->orderBy('id'), function (Builder $query) use ($filters): void {
                if (($filters['sort'] ?? 'newest') === 'name_asc') {
                    $query->orderBy('name')->orderBy('id');
                } elseif (($filters['sort'] ?? 'newest') === 'name_desc') {
                    $query->orderByDesc('name')->orderByDesc('id');
                } else {
                    $query->orderByDesc('created_at')->orderByDesc('id');
                }
            })
            ->paginate($filters['per_page'] ?? 15);

        app(LoadProjectCardProgress::class)->execute($projects->getCollection(), $stageValue);

        return ProjectIndexResource::collection($projects);
    }

    public function show(Project $project): ProjectDetailResource
    {
        $project->load([
            'client', 'package', 'payments',
            'stages.operator',
            'stages.trackProgress.track',
            'stages.trackProgress.approver:id,name',
            'stages.trackProgress.submissions.reviewedBy:id,name',
        ]);

        return new ProjectDetailResource($project);
    }

    /**
     * Create a project for a client from a package, with an issued invoice.
     */
    public function store(Request $request, CreateProjectFromPackage $action): JsonResponse
    {
        $data = $request->validate([
            'package_id' => ['required', 'integer', 'exists:packages,id'],
            'client_id' => ['required', 'integer', 'exists:users,id'],
            'name' => ['required', 'string', 'max:120'],
            'coupon_code' => ['nullable', 'string', 'max:24'],
            'payment_plan' => ['nullable', 'in:full,dp'],
            'payment_method' => ['nullable', 'in:cash,transfer,qris,ewallet'],
            'track_titles' => ['nullable', 'array', 'max:100'],
            'track_titles.*' => ['nullable', 'string', 'max:150'],
            'recording' => ['nullable', 'array'],
            'recording.room_id' => ['required_with:recording', 'integer', 'exists:rooms,id'],
            'recording.start_at' => ['required_with:recording', 'date'],
            'recording.end_at' => ['required_with:recording', 'date', 'after:recording.start_at'],
        ]);

        try {
            $result = $action->execute($request->user(), Package::findOrFail($data['package_id']), User::findOrFail($data['client_id']), $data['name'], [
                'coupon_code' => $data['coupon_code'] ?? null,
                'payment_plan' => $data['payment_plan'] ?? 'full',
                'payment_method' => $data['payment_method'] ?? null,
                'track_titles' => $data['track_titles'] ?? [],
                'recording' => $data['recording'] ?? null,
            ]);
        } catch (InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json(['data' => [
            'project' => $result['project']->only(['id', 'code', 'name', 'price', 'po_amount']) + ['status' => $result['project']->status?->value, 'client_name' => $result['project']->client?->name, 'payment_due_at' => $result['project']->payment_due_at?->toIso8601String()],
            'invoice' => $result['invoice']->only(['id', 'invoice_number', 'total']) + ['status' => $result['invoice']->status?->value, 'due_date' => $result['invoice']->due_date?->toDateString()],
            'payment' => $result['payment'] === null ? null : $result['payment']->only(['id', 'amount', 'order_id']) + ['status' => $result['payment']->status->value],
        ]], 201);
    }

    /** Cek slot rekaman di langkah "Jadwal & Track" sebelum project dibuat. */
    public function checkSlot(Request $request, CheckAvailability $availability): JsonResponse
    {
        $data = $request->validate([
            'room_id' => ['required', 'integer', 'exists:rooms,id'],
            'start_at' => ['required', 'date'],
            'end_at' => ['required', 'date', 'after:start_at'],
        ]);
        $tz = config('app.timezone');
        $startAt = Carbon::parse($data['start_at'], $tz);
        if ($startAt->isPast()) {
            return response()->json(['data' => ['available' => false, 'reason' => 'Jadwal rekaman tidak boleh di masa lalu.']]);
        }
        if (! Room::query()->whereKey($data['room_id'])->where('is_active', true)->exists()) {
            return response()->json(['data' => ['available' => false, 'reason' => 'Ruangan tidak aktif.']]);
        }
        $result = $availability->handle((int) $data['room_id'], $startAt, Carbon::parse($data['end_at'], $tz));

        return response()->json(['data' => [
            'available' => $result['available'],
            'reason' => $result['available'] ? null : (str_contains((string) $result['reason'], 'operating hours') ? 'Di luar jam operasional studio.' : 'Bentrok dengan booking lain.'),
        ]]);
    }

    /** Status penahanan pembayaran project yang baru dibuat (dipoll halaman Buat Project). */
    public function paymentHold(Project $project, CancelUnpaidProject $cancel): JsonResponse
    {
        if ($project->status === ProjectStatus::PendingPayment && $project->payment_due_at?->isPast()) {
            $cancel->execute($project);
            $project->refresh();
        }
        $payment = $project->payments()->latest('id')->first();

        return response()->json(['data' => [
            'status' => $project->status->value,
            'payment_due_at' => $project->payment_due_at?->toIso8601String(),
            'payment' => $payment === null ? null : ['id' => $payment->id, 'status' => $payment->status->value, 'method' => $payment->payment_method, 'amount' => (int) $payment->amount],
        ]]);
    }

    /** Manager membatalkan project yang sedang menunggu pembayaran (pembayaran gagal/dibatalkan). */
    public function cancelPending(Request $request, Project $project, CancelUnpaidProject $cancel): JsonResponse
    {
        if (! $cancel->execute($project, PaymentStatus::Cancelled, AuditActor::user($request->user()))) {
            return response()->json(['message' => 'Project ini tidak sedang menunggu pembayaran.'], 422);
        }

        return response()->json(['data' => ['status' => ProjectStatus::Cancelled->value]]);
    }

    /** Pratinjau kupon di langkah "Detail & Pembayaran" sebelum project dibuat. */
    public function previewCoupon(Request $request, ApplyBookingCoupon $coupons): JsonResponse
    {
        $data = $request->validate([
            'coupon_code' => ['required', 'string', 'max:24'],
            'package_id' => ['required', 'integer', 'exists:packages,id'],
            'client_id' => ['required', 'integer', 'exists:users,id'],
        ]);
        $subtotal = (int) Package::findOrFail($data['package_id'])->price;
        $coupon = $coupons->find($data['coupon_code']);
        $discount = $coupons->discount($coupon, $subtotal, (int) $data['client_id'], (int) $data['package_id']);
        if ($discount < 1) {
            return response()->json(['message' => 'Kupon tidak memberikan potongan untuk paket ini.', 'errors' => ['coupon_code' => ['Kupon tidak memberikan potongan untuk paket ini.']]], 422);
        }

        return response()->json(['data' => ['code' => $coupon->code, 'subtotal' => $subtotal, 'discount' => $discount, 'total' => $subtotal - $discount]]);
    }
}
