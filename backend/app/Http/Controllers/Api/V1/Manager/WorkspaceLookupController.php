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

    public function invoices(): AnonymousResourceCollection
    {
        return InvoiceListResource::collection(Invoice::query()->with(['project', 'client'])->latest()->paginate(15));
    }
}
