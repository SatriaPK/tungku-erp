<?php

namespace App\Http\Controllers\Api\V1\Client;

use App\Enum\ProjectStatus;
use App\Http\Controllers\Controller;
use App\Models\Package;
use App\Models\Project;
use Illuminate\Support\Collection;
use App\Http\Resources\PackageCatalogResource;
use App\Services\PackageRecommendationClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class PackageRecommendationController extends Controller
{
    public function __invoke(Request $request, PackageRecommendationClient $ml): JsonResponse
    {
        $profile = null;
        if ($request->query('source') === 'history') {
            $request->validate(['budget' => ['nullable', 'integer', 'min:1', 'max:2147483647']]);
            $profile = $this->historyProfile((int) $request->user()->id);
            if ($profile === null) {
                throw ValidationException::withMessages([
                    'source' => ['Belum ada riwayat pesanan untuk dijadikan dasar rekomendasi.'],
                ]);
            }
            $input = [
                'track_count' => $profile['track_count'],
                'recording_hours' => $profile['recording_hours'],
                'stages' => $profile['stages'],
                'budget' => $request->filled('budget') ? (int) $request->query('budget') : $profile['average_price'],
            ];
        } else {
            $input = $request->validate([
                'track_count' => ['required', 'integer', 'min:1', 'max:255'],
                'recording_hours' => ['required', 'integer', 'min:0', 'max:255'],
                'stages' => ['required', 'array', 'min:1', 'max:4'],
                'stages.*' => ['required', 'distinct', 'in:recording,editing,mixing,mastering'],
                'budget' => ['nullable', 'integer', 'min:1', 'max:2147483647'],
            ]);
        }
        if (in_array('recording', $input['stages'], true) && $input['recording_hours'] < 1) {
            throw ValidationException::withMessages([
                'recording_hours' => ['Durasi rekaman minimal satu jam.'],
            ]);
        }

        $catalog = $ml->catalog();
        try {
            $prediction = $ml->recommend($catalog, $input);
        } catch (\RuntimeException) {
            return response()->json(['message' => 'Layanan rekomendasi sedang tidak tersedia. Silakan coba lagi.'], 503);
        }
        $results = $this->matches($catalog, $prediction, $input, $request);

        $meta = $prediction['meta'];
        if ($profile !== null) {
            $meta['source'] = 'history';
            $meta['profile'] = $profile + ['budget' => $input['budget']];
        }

        return response()->json([
            'data' => $results,
            'meta' => $meta,
        ]);
    }

    /**
     * Automatic recommendations with no client input:
     * - knn: k-NN over the catalog with the accumulated order history as the query;
     * - collaborative: item-based collaborative filtering over every client's orders;
     * - popular: most ordered packages, the cold-start fallback for clients without history.
     */
    public function personal(Request $request, PackageRecommendationClient $ml): JsonResponse
    {
        $clientId = (int) $request->user()->id;
        $catalog = $ml->catalog();
        $eligible = $catalog->reject(fn (Package $p): bool => (bool) preg_match('/\b(demo|dummy|test|testing|contoh)\b/i', $p->name))->keyBy('id');
        $orders = Project::query()
            ->where('status', '!=', ProjectStatus::Cancelled->value)
            ->whereNotNull('package_id')
            ->get(['client_id', 'package_id']);
        $clientsByPackage = $orders->groupBy('package_id')->map(fn (Collection $rows) => $rows->pluck('client_id')->unique()->values());
        $resource = fn (Package $p): array => (new PackageCatalogResource($p))->resolve($request);

        $profile = $this->historyProfile($clientId);
        $knn = [];
        $knnAvailable = true;
        if ($profile !== null) {
            $input = [
                'track_count' => $profile['track_count'], 'recording_hours' => $profile['recording_hours'],
                'stages' => $profile['stages'], 'budget' => $profile['average_price'],
            ];
            try {
                $knn = $this->matches($catalog, $ml->recommend($catalog, $input), $input, $request)->all();
            } catch (\RuntimeException) {
                $knnAvailable = false;
            }
        }

        $mine = $orders->where('client_id', $clientId)->pluck('package_id')->unique();
        $collaborative = [];
        if ($mine->isNotEmpty()) {
            foreach ($eligible as $id => $package) {
                if ($mine->contains($id) || ! $clientsByPackage->has($id)) {
                    continue;
                }
                $buyers = $clientsByPackage->get($id)->reject(fn ($c) => $c === $clientId);
                $best = 0.0;
                $shared = 0;
                foreach ($mine as $owned) {
                    $ownedBuyers = ($clientsByPackage->get($owned) ?? collect())->reject(fn ($c) => $c === $clientId);
                    $co = $buyers->intersect($ownedBuyers)->count();
                    if ($co === 0) {
                        continue;
                    }
                    $similarity = $co / sqrt($buyers->count() * $ownedBuyers->count());
                    if ($similarity > $best) {
                        $best = $similarity;
                        $shared = $co;
                    }
                }
                if ($best > 0) {
                    $collaborative[] = ['package' => $resource($package), 'score' => (int) round($best * 100), 'clients' => $shared];
                }
            }
            usort($collaborative, fn (array $a, array $b): int => [$b['score'], $b['clients']] <=> [$a['score'], $a['clients']]);
            $collaborative = array_slice($collaborative, 0, 3);
        }

        $popular = $eligible
            ->map(fn (Package $p): array => ['package' => $resource($p), 'clients' => ($clientsByPackage->get($p->id) ?? collect())->count()])
            ->filter(fn (array $row): bool => $row['clients'] > 0)
            ->sortByDesc('clients')->take(3)->values()->all();

        return response()->json(['data' => [
            'mode' => $profile === null ? 'popular' : 'history',
            'profile' => $profile,
            'knn' => $knn,
            'knn_available' => $knnAvailable,
            'collaborative' => $collaborative,
            'popular' => $popular,
        ]]);
    }

    private function matches(Collection $catalog, array $prediction, array $input, Request $request): Collection
    {
        $byId = $catalog->keyBy('id');

        return collect($prediction['data'])->map(function (array $row) use ($byId, $input, $request): array {
            $package = $byId->get($row['package_id']);
            $budget = $input['budget'] ?? null;
            $withinBudget = $row['within_budget'];
            $score = $row['score'];

            return [
                'package' => (new PackageCatalogResource($package))->resolve($request),
                'score' => $score,
                'within_budget' => $withinBudget,
                'reasons' => [
                    'Mencakup semua tahap produksi yang dipilih.',
                    "Kapasitas {$package->track_count} lagu untuk kebutuhan {$input['track_count']} lagu.",
                    in_array('recording', $input['stages'], true)
                        ? "Termasuk {$package->recording_hours} jam rekaman."
                        : 'Kebutuhan tanpa rekaman studio telah diperhitungkan.',
                    $budget === null ? 'Anggaran belum ditentukan.' : ($withinBudget ? 'Harga sesuai anggaran.' : 'Harga melebihi anggaran; pertimbangkan penawaran kustom.'),
                ],
            ];
        })->values();
    }

    /**
     * Accumulates every non-cancelled order of the client into one needs vector:
     * average track count and recording hours, stages ordered in at least half
     * of the orders, and the average price as the default budget.
     *
     * @return array{orders: int, track_count: int, recording_hours: int, stages: list<string>, average_price: int}|null
     */
    private function historyProfile(int $clientId): ?array
    {
        $projects = Project::query()
            ->where('client_id', $clientId)
            ->where('status', '!=', ProjectStatus::Cancelled->value)
            ->withCount('tracks')
            ->get();
        if ($projects->isEmpty()) {
            return null;
        }

        $orders = $projects->count();
        $stageCounts = array_fill_keys(['recording', 'editing', 'mixing', 'mastering'], 0);
        $tracks = $hours = $hourOrders = $price = 0;
        foreach ($projects as $project) {
            $snapshot = $project->package_snapshot ?? [];
            $stages = $project->includedStageValues();
            foreach ($stages as $stage) {
                if (isset($stageCounts[$stage])) {
                    $stageCounts[$stage]++;
                }
            }
            $tracks += max(1, (int) ($snapshot['track_count'] ?? $project->tracks_count));
            if (in_array('recording', $stages, true)) {
                $hours += (int) ($snapshot['recording_hours'] ?? 0);
                $hourOrders++;
            }
            $price += (int) $project->price;
        }

        $stages = array_keys(array_filter($stageCounts, fn (int $count): bool => $count * 2 >= $orders));
        if ($stages === []) {
            arsort($stageCounts);
            $stages = [array_key_first($stageCounts)];
        }
        $recordingHours = $hourOrders > 0 ? (int) round($hours / $hourOrders) : 0;
        if (in_array('recording', $stages, true)) {
            $recordingHours = max(1, $recordingHours);
        }

        return [
            'orders' => $orders,
            'track_count' => min(255, max(1, (int) round($tracks / $orders))),
            'recording_hours' => min(255, $recordingHours),
            'stages' => array_values($stages),
            'average_price' => max(1, min(2147483647, (int) round($price / $orders))),
        ];
    }
}
