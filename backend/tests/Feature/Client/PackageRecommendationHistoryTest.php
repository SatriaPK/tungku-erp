<?php

use App\Enum\ProjectStatus;
use App\Models\Package;
use App\Models\Project;
use App\Models\User;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;

function fakeRecommender(?array &$sent): void
{
    Http::fake(function (Request $request) use (&$sent) {
        $sent = $request->data();
        $id = $sent['catalog'][0]['id'];

        return Http::response(['data' => [['package_id' => $id, 'score' => 80, 'within_budget' => true]], 'meta' => ['message' => 'ok']]);
    });
}

function historyOrder(User $client, array $snapshot, int $price, ProjectStatus $status = ProjectStatus::Completed): Project
{
    return Project::factory()->create([
        'client_id' => $client->id, 'price' => $price, 'status' => $status,
        'package_snapshot' => $snapshot + ['include_recording' => true, 'include_editing' => true, 'include_mixing' => true, 'include_mastering' => false],
    ]);
}

test('history recommendations accumulate every non-cancelled order into the needs', function () {
    Package::factory()->create();
    $client = User::factory()->create(['role' => 'client']);
    historyOrder($client, ['track_count' => 1, 'recording_hours' => 2], 1000000);
    historyOrder($client, ['track_count' => 3, 'recording_hours' => 6, 'include_mastering' => true], 3000000);
    historyOrder($client, ['track_count' => 2, 'recording_hours' => 4, 'include_editing' => false], 2000000);
    historyOrder($client, ['track_count' => 50, 'recording_hours' => 99], 90000000, ProjectStatus::Cancelled);
    $sent = null;
    fakeRecommender($sent);

    $this->actingAs($client)->getJson('/api/v1/client/package-recommendations?source=history')
        ->assertOk()
        ->assertJsonPath('meta.source', 'history')
        ->assertJsonPath('meta.profile.orders', 3)
        ->assertJsonPath('meta.profile.budget', 2000000);

    expect($sent['needs'])->toBe([
        'track_count' => 2, 'recording_hours' => 4,
        'stages' => ['recording', 'editing', 'mixing'], 'budget' => 2000000,
    ]);
});

test('history recommendations accept a budget override', function () {
    Package::factory()->create();
    $client = User::factory()->create(['role' => 'client']);
    historyOrder($client, ['track_count' => 1, 'recording_hours' => 2], 1000000);
    $sent = null;
    fakeRecommender($sent);

    $this->actingAs($client)->getJson('/api/v1/client/package-recommendations?source=history&budget=5000000')->assertOk();
    expect($sent['needs']['budget'])->toBe(5000000);
});

test('history recommendations need at least one order', function () {
    $client = User::factory()->create(['role' => 'client']);
    historyOrder($client, ['track_count' => 1], 1000000, ProjectStatus::Cancelled);

    $this->actingAs($client)->getJson('/api/v1/client/package-recommendations?source=history')
        ->assertUnprocessable()->assertJsonValidationErrors('source');
});

function orderPackage(User $client, Package $package, ProjectStatus $status = ProjectStatus::Completed): Project
{
    return Project::factory()->create([
        'client_id' => $client->id, 'package_id' => $package->id, 'status' => $status, 'price' => 1000000,
        'package_snapshot' => ['track_count' => 1, 'recording_hours' => 2, 'include_recording' => true, 'include_editing' => true, 'include_mixing' => true, 'include_mastering' => false],
    ]);
}

test('personal recommendations fall back to popular packages for clients without history', function () {
    $sent = null;
    fakeRecommender($sent);
    [$a, $b] = Package::factory()->count(2)->create(['name' => 'Paket Reguler']);
    $demo = Package::factory()->create(['name' => 'DEMO Paket']);
    $others = User::factory()->count(3)->create(['role' => 'client']);
    $others->each(fn (User $u) => orderPackage($u, $b));
    orderPackage($others[0], $a);
    orderPackage($others[1], $demo);
    $me = User::factory()->create(['role' => 'client']);

    $response = $this->actingAs($me)->getJson('/api/v1/client/package-recommendations/personal')
        ->assertOk()
        ->assertJsonPath('data.mode', 'popular')
        ->assertJsonPath('data.knn', [])
        ->assertJsonPath('data.collaborative', [])
        ->assertJsonPath('data.popular.0.package.id', $b->id)
        ->assertJsonPath('data.popular.0.clients', 3)
        ->assertJsonPath('data.popular.1.package.id', $a->id);
    expect(collect($response->json('data.popular'))->pluck('package.id'))->not->toContain($demo->id);
    expect($sent)->toBeNull();
});

test('personal recommendations combine history knn with collaborative filtering', function () {
    $sent = null;
    fakeRecommender($sent);
    [$owned, $together, $unrelated] = Package::factory()->count(3)->create(['name' => 'Paket Reguler']);
    $me = User::factory()->create(['role' => 'client']);
    orderPackage($me, $owned);
    $similar = User::factory()->create(['role' => 'client']);
    orderPackage($similar, $owned);
    orderPackage($similar, $together);
    $stranger = User::factory()->create(['role' => 'client']);
    orderPackage($stranger, $unrelated);
    $cancelled = User::factory()->create(['role' => 'client']);
    orderPackage($cancelled, $owned, ProjectStatus::Cancelled);
    orderPackage($cancelled, $unrelated, ProjectStatus::Cancelled);

    $this->actingAs($me)->getJson('/api/v1/client/package-recommendations/personal')
        ->assertOk()
        ->assertJsonPath('data.mode', 'history')
        ->assertJsonPath('data.profile.orders', 1)
        ->assertJsonCount(1, 'data.knn')
        ->assertJsonCount(1, 'data.collaborative')
        ->assertJsonPath('data.collaborative.0.package.id', $together->id)
        ->assertJsonPath('data.collaborative.0.clients', 1)
        ->assertJsonPath('data.collaborative.0.score', 100);
    expect($sent['needs']['track_count'])->toBe(1);
});
