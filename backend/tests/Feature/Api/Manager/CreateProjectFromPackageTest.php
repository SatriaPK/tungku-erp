<?php

use App\Models\Package;
use App\Models\Project;
use App\Models\User;

beforeEach(function () {
    $this->manager = User::factory()->manager()->create();
    $this->client = User::factory()->client()->create();
    $this->package = Package::factory()->create(['track_count' => 3, 'include_mastering' => false]);
});

it('creates a project with tracks, stages and an issued invoice', function () {
    $response = $this->actingAs($this->manager)->postJson('/api/v1/manager/projects', [
        'package_id' => $this->package->id, 'client_id' => $this->client->id, 'name' => 'Album Senja',
    ])->assertCreated();

    $project = Project::findOrFail($response->json('data.project.id'));
    expect($project->name)->toBe('Album Senja')
        ->and($project->client_id)->toBe($this->client->id)
        ->and($project->tracks()->count())->toBe(3)
        ->and($project->stages()->count())->toBe(3)
        ->and($response->json('data.project.status'))->toBe('pending_payment')
        ->and($response->json('data.invoice.status'))->toBe('issued')
        ->and((int) $response->json('data.invoice.total'))->toBeGreaterThan(0);
});

it('rejects inactive packages and non clients', function () {
    $inactive = Package::factory()->create(['is_active' => false]);
    $this->actingAs($this->manager)->postJson('/api/v1/manager/projects', [
        'package_id' => $inactive->id, 'client_id' => $this->client->id, 'name' => 'X',
    ])->assertStatus(422);

    $this->actingAs($this->manager)->postJson('/api/v1/manager/projects', [
        'package_id' => $this->package->id, 'client_id' => $this->manager->id, 'name' => 'X',
    ])->assertStatus(422);
});

it('forbids clients from creating projects', function () {
    $this->actingAs($this->client)->postJson('/api/v1/manager/projects', [
        'package_id' => $this->package->id, 'client_id' => $this->client->id, 'name' => 'X',
    ])->assertForbidden();
});

it('lists clients with their last project time', function () {
    Project::factory()->create(['client_id' => $this->client->id]);
    $row = collect($this->actingAs($this->manager)->getJson('/api/v1/manager/clients')->assertOk()->json('data'))
        ->firstWhere('id', $this->client->id);
    expect($row['last_project_at'])->not->toBeNull();
});
