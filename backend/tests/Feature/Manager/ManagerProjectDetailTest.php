<?php

use App\Enum\ProjectStatus;
use App\Enum\StageStatus;
use App\Enum\StageType;
use App\Enum\TrackProgressStatus;
use App\Models\Project;
use App\Models\ProjectTrack;
use App\Models\TrackStageProgress;
use App\Models\TrackStageSubmission;
use App\Models\User;
use Laravel\Sanctum\Sanctum;

it('returns the project pipeline with tracks, latest submission and operator', function () {
    Sanctum::actingAs(User::factory()->manager()->create());
    $client = User::factory()->client()->create(['name' => 'Klien Aruna']);
    $operator = User::factory()->operator()->create(['name' => 'Operator Bima']);
    $project = Project::factory()->create(['client_id' => $client->id, 'name' => 'Album Senja', 'status' => ProjectStatus::InProgress]);
    $recording = $project->stages()->create(['stage' => StageType::Recording, 'sequence' => 1, 'operator_id' => $operator->id, 'status' => StageStatus::Completed, 'started_at' => '2026-11-09 09:00:00']);
    $editing = $project->stages()->create(['stage' => StageType::Editing, 'sequence' => 2, 'operator_id' => $operator->id, 'status' => StageStatus::InProgress, 'deadline_at' => '2026-11-15 17:00:00']);
    $track = ProjectTrack::create(['project_id' => $project->id, 'title' => 'Midnight Drive', 'position' => 1]);
    TrackStageProgress::create(['project_stage_id' => $recording->id, 'project_track_id' => $track->id, 'status' => TrackProgressStatus::Approved]);
    $progress = TrackStageProgress::create(['project_stage_id' => $editing->id, 'project_track_id' => $track->id, 'status' => TrackProgressStatus::InReview]);
    TrackStageSubmission::create(['track_stage_progress_id' => $progress->id, 'version' => 1, 'result_url' => 'https://example.test/v1', 'submitted_by' => $operator->id, 'submitted_at' => now()->subDay()]);
    $latest = TrackStageSubmission::create(['track_stage_progress_id' => $progress->id, 'version' => 2, 'result_url' => 'https://example.test/v2', 'submitted_by' => $operator->id, 'submitted_at' => now()]);

    $this->getJson("/api/v1/manager/projects/{$project->id}")
        ->assertOk()
        ->assertJsonPath('data.name', 'Album Senja')
        ->assertJsonPath('data.client.name', 'Klien Aruna')
        ->assertJsonPath('data.payment.status', 'unpaid')
        ->assertJsonPath('data.stages.0.stage', 'recording')
        ->assertJsonPath('data.stages.0.progress_percent', 100)
        ->assertJsonPath('data.stages.1.operator.name', 'Operator Bima')
        ->assertJsonPath('data.stages.1.tracks.0.title', 'Midnight Drive')
        ->assertJsonPath('data.stages.1.tracks.0.version', 2)
        ->assertJsonPath('data.stages.1.tracks.0.result_url', 'https://example.test/v2')
        ->assertJsonPath('data.stages.1.tracks.0.submission_id', $latest->id);
});

it('hides project detail from non managers and returns 404 for unknown projects', function () {
    $project = Project::factory()->create();
    Sanctum::actingAs(User::factory()->client()->create());
    $this->getJson("/api/v1/manager/projects/{$project->id}")->assertForbidden();
    Sanctum::actingAs(User::factory()->manager()->create());
    $this->getJson('/api/v1/manager/projects/999999')->assertNotFound();
});
