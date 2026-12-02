<?php

namespace App\Http\Controllers\Api\V1\Manager;

use App\Actions\Project\CreateProjectFromPackage;
use App\Actions\Project\LoadProjectCardProgress;
use App\Http\Controllers\Controller;
use App\Http\Requests\Manager\ProjectIndexRequest;
use App\Http\Resources\Manager\ProjectDetailResource;
use App\Http\Resources\Manager\ProjectIndexResource;
use App\Models\Package;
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
        ]);

        try {
            $result = $action->execute($request->user(), Package::findOrFail($data['package_id']), User::findOrFail($data['client_id']), $data['name']);
        } catch (InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json(['data' => [
            'project' => $result['project']->only(['id', 'code', 'name', 'price']) + ['status' => $result['project']->status?->value, 'client_name' => $result['project']->client?->name],
            'invoice' => $result['invoice']->only(['id', 'invoice_number', 'total']) + ['status' => $result['invoice']->status?->value, 'due_date' => $result['invoice']->due_date?->toDateString()],
        ]], 201);
    }
}
