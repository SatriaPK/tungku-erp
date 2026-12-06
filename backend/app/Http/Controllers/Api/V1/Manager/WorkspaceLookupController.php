<?php

namespace App\Http\Controllers\Api\V1\Manager;

use App\Http\Controllers\Controller;
use App\Http\Resources\InvoiceListResource;
use App\Http\Resources\UserResource;
use App\Models\Invoice;
use App\Models\User;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class WorkspaceLookupController extends Controller
{
    public function clients(): \Illuminate\Http\JsonResponse
    {
        $clients = User::query()->where('role', 'client')->orderBy('name')->get();
        $lastUsed = \App\Models\Project::query()->selectRaw('client_id, max(created_at) as last_at')
            ->whereIn('client_id', $clients->pluck('id'))->groupBy('client_id')->pluck('last_at', 'client_id');

        return response()->json(['data' => $clients->map(fn (User $c) => (new UserResource($c))->resolve() + [
            'is_active' => (bool) $c->is_active,
            'last_project_at' => $lastUsed[$c->id] ?? null,
        ])->values()]);
    }

    /** Daftar invoice: cari project/klien, filter status project & status invoice. */
    public function invoices(\Illuminate\Http\Request $request): AnonymousResourceCollection
    {
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'project_status' => ['nullable', 'in:pending_payment,awaiting_assignment,in_progress,awaiting_final_payment,completed,cancelled'],
            'status' => ['nullable', 'in:draft,issued,paid,cancelled,refunded'],
        ]);
        $search = $filters['search'] ?? null;

        return InvoiceListResource::collection(Invoice::query()->with(['project', 'client'])
            ->when($search, fn ($q) => $q->where(fn ($q) => $q
                ->whereHas('project', fn ($p) => $p->where('name', 'like', "%{$search}%"))
                ->orWhereHas('client', fn ($c) => $c->where('name', 'like', "%{$search}%"))
                ->orWhere('invoice_number', 'like', "%{$search}%")))
            ->when($filters['project_status'] ?? null, fn ($q, $s) => $q->whereHas('project', fn ($p) => $p->where('status', $s)))
            ->when($filters['status'] ?? null, fn ($q, $s) => $q->where('status', $s))
            ->latest()->paginate(15));
    }
}
