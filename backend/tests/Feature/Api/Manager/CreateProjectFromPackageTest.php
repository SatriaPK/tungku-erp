<?php

use App\Models\Package;
use App\Models\Project;
use App\Models\User;

beforeEach(function () {
    $this->manager = User::factory()->manager()->create();
    $this->client = User::factory()->client()->create();
    $this->package = Package::factory()->create(['track_count' => 3, 'include_mastering' => false, 'include_recording' => false]);
});

it('creates a project with tracks, stages and an issued invoice', function () {
    $response = $this->actingAs($this->manager)->postJson('/api/v1/manager/projects', [
        'package_id' => $this->package->id, 'client_id' => $this->client->id, 'name' => 'Album Senja',
    ])->assertCreated();

    $project = Project::findOrFail($response->json('data.project.id'));
    expect($project->name)->toBe('Album Senja')
        ->and($project->client_id)->toBe($this->client->id)
        ->and($project->tracks()->count())->toBe(3)
        ->and($project->stages()->count())->toBe(2)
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

it('bills only the down payment on the first invoice when DP is chosen', function () {
    $this->package->update(['manual_price' => 1000000, 'is_price_manual' => true]);
    $this->package->refresh();
    $response = $this->actingAs($this->manager)->postJson('/api/v1/manager/projects', [
        'package_id' => $this->package->id, 'client_id' => $this->client->id, 'name' => 'Album DP',
        'payment_plan' => 'dp', 'payment_method' => 'transfer',
    ])->assertCreated();

    $project = Project::findOrFail($response->json('data.project.id'));
    expect((int) $project->price)->toBe((int) $this->package->price)
        ->and((int) $project->po_amount)->toBe((int) round($this->package->price / 2))
        ->and((int) $response->json('data.invoice.total'))->toBe((int) $project->po_amount)
        ->and($response->json('data.payment'))->toBeNull();
    $invoice = \App\Models\Invoice::findOrFail($response->json('data.invoice.id'));
    expect($invoice->metadata['payment_plan'])->toBe('dp')->and($invoice->metadata['payment_method'])->toBe('transfer');
});

it('creates a cash payment waiting for manager confirmation and applies a coupon', function () {
    \App\Models\Coupon::create(['code' => 'HEMAT10', 'name' => 'Hemat', 'kind' => 'general', 'type' => 'fixed', 'value' => 10000, 'minimum' => 0, 'maximum' => 0, 'start' => '2000-01-01', 'end' => '2099-12-31', 'limit' => 10, 'enabled' => true, 'quota_enabled' => false]);
    $price = (int) $this->package->price;

    $this->actingAs($this->manager)->postJson('/api/v1/manager/projects/coupon-preview', [
        'coupon_code' => 'hemat10', 'package_id' => $this->package->id, 'client_id' => $this->client->id,
    ])->assertOk()->assertJsonPath('data.discount', 10000)->assertJsonPath('data.total', $price - 10000);

    $response = $this->postJson('/api/v1/manager/projects', [
        'package_id' => $this->package->id, 'client_id' => $this->client->id, 'name' => 'Album Tunai',
        'payment_plan' => 'full', 'payment_method' => 'cash', 'coupon_code' => 'HEMAT10',
    ])->assertCreated();

    expect((int) $response->json('data.invoice.total'))->toBe($price - 10000)
        ->and($response->json('data.payment.status'))->toBe('pending_manual_confirmation')
        ->and((int) $response->json('data.payment.amount'))->toBe($price - 10000);
    expect(\App\Models\CouponRedemption::where('payment_id', $response->json('data.payment.id'))->value('status'))->toBe('reserved');
});

it('rejects unknown coupons and payment options', function () {
    $this->actingAs($this->manager)->postJson('/api/v1/manager/projects', [
        'package_id' => $this->package->id, 'client_id' => $this->client->id, 'name' => 'X', 'payment_method' => 'bitcoin',
    ])->assertUnprocessable()->assertJsonValidationErrors('payment_method');
    $this->postJson('/api/v1/manager/projects', [
        'package_id' => $this->package->id, 'client_id' => $this->client->id, 'name' => 'X', 'coupon_code' => 'TIDAKADA',
    ])->assertUnprocessable()->assertJsonValidationErrors('coupon_code');
    expect(Project::where('name', 'X')->exists())->toBeFalse();
});
