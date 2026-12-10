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
