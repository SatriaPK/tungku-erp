<?php

use App\Models\Package;
use App\Models\Project;
use App\Models\RecordingSession;
use App\Models\Room;
use App\Models\User;
use Database\Seeders\StudioSettingSeeder;

beforeEach(function () {
    $this->seed(StudioSettingSeeder::class);
    $this->manager = User::factory()->manager()->create();
    $this->client = User::factory()->client()->create();
    $this->room = Room::factory()->create(['is_active' => true]);
    $this->package = Package::factory()->create(['track_count' => 2, 'include_recording' => true]);
    $day = now()->addDays(3)->setTimezone(config('app.timezone'))->format('Y-m-d');
    $this->slot = ['room_id' => $this->room->id, 'start_at' => "{$day} 10:00:00", 'end_at' => "{$day} 13:00:00"];
});

function createHeld($test, array $extra = [])
{
    return $test->actingAs($test->manager)->postJson('/api/v1/manager/projects', array_merge([
        'package_id' => $test->package->id, 'client_id' => $test->client->id, 'name' => 'Album Hold',
        'payment_method' => 'cash', 'recording' => $test->slot, 'track_titles' => ['Intro', ''],
    ], $extra));
}

it('requires a recording schedule for recording packages', function () {
    createHeld($this, ['recording' => null])->assertStatus(422);
});

it('holds the slot, names tracks, and hides the project until paid', function () {
    $response = createHeld($this)->assertCreated();
    $project = Project::findOrFail($response->json('data.project.id'));

    expect($project->payment_due_at)->not->toBeNull()
        ->and($project->tracks()->orderBy('position')->pluck('title')->all())->toBe(['Intro', 'Track 2'])
        ->and(RecordingSession::where('project_id', $project->id)->value('status')->value)->toBe('held');

    $ids = collect($this->getJson('/api/v1/manager/projects')->assertOk()->json('data'))->pluck('id');
    expect($ids)->not->toContain($project->id);

    $this->postJson('/api/v1/manager/projects/check-slot', $this->slot)->assertOk()->assertJsonPath('data.available', false);
    createHeld($this)->assertStatus(422);
});

it('moves to awaiting assignment and shows in the list once cash is confirmed', function () {
    $response = createHeld($this)->assertCreated();
    $projectId = $response->json('data.project.id');
    $this->postJson('/api/v1/manager/payments/'.$response->json('data.payment.id').'/confirm', ['note' => 'Tunai diterima'])->assertOk();

    $this->getJson("/api/v1/manager/projects/{$projectId}/payment-hold")->assertOk()->assertJsonPath('data.status', 'awaiting_assignment');
    expect(RecordingSession::where('project_id', $projectId)->value('status')->value)->toBe('confirmed');
    $ids = collect($this->getJson('/api/v1/manager/projects')->json('data'))->pluck('id');
    expect($ids)->toContain($projectId);
});

it('cancels the project and frees the slot when the hold times out', function () {
    $response = createHeld($this)->assertCreated();
    $project = Project::findOrFail($response->json('data.project.id'));
    $this->travel(16)->minutes();

    $this->artisan('project:cancel-unpaid')->assertSuccessful();
    $project->refresh();
    expect($project->status->value)->toBe('cancelled')
        ->and(RecordingSession::where('project_id', $project->id)->value('status')->value)->toBe('expired')
        ->and($project->invoices()->value('status')->value)->toBe('cancelled');
    $this->postJson('/api/v1/manager/projects/check-slot', $this->slot)->assertJsonPath('data.available', true);
});

it('lets the manager cancel a pending project', function () {
    $id = createHeld($this)->assertCreated()->json('data.project.id');
    $this->postJson("/api/v1/manager/projects/{$id}/cancel-pending")->assertOk();
    expect(Project::find($id)->status->value)->toBe('cancelled');
    $this->postJson("/api/v1/manager/projects/{$id}/cancel-pending")->assertStatus(422);
});
