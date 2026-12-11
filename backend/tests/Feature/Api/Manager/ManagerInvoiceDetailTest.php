<?php

use App\Models\Package;
use App\Models\User;

beforeEach(function () {
    $this->manager = User::factory()->manager()->create();
    $this->client = User::factory()->client()->create();
    $this->package = Package::factory()->create(['track_count' => 2, 'include_recording' => false]);
});

it('shows an issued invoice and records a cash payment from it', function () {
    $created = $this->actingAs($this->manager)->postJson('/api/v1/manager/projects', [
        'package_id' => $this->package->id, 'client_id' => $this->client->id, 'name' => 'Album Invoice',
        'payment_plan' => 'dp', 'payment_method' => 'transfer',
    ])->assertCreated();
    $id = $created->json('data.invoice.id');

    $this->getJson("/api/v1/manager/invoices/{$id}")->assertOk()
        ->assertJsonPath('data.status', 'issued')
        ->assertJsonPath('data.payment_plan', 'dp')
        ->assertJsonPath('data.project.name', 'Album Invoice')
        ->assertJsonPath('data.client.name', $this->client->name);

    $this->postJson("/api/v1/manager/invoices/{$id}/record-cash")->assertOk()
        ->assertJsonPath('data.status', 'paid')
        ->assertJsonPath('data.project.status', 'awaiting_assignment')
        ->assertJsonPath('data.payments.0.status', 'paid');

    $this->postJson("/api/v1/manager/invoices/{$id}/record-cash")->assertStatus(422);
    $this->get("/api/v1/manager/invoices/{$id}/pdf")->assertOk();
});

it('forbids clients from the manager invoice detail', function () {
    $created = $this->actingAs($this->manager)->postJson('/api/v1/manager/projects', [
        'package_id' => $this->package->id, 'client_id' => $this->client->id, 'name' => 'X',
    ])->assertCreated();
    $this->actingAs($this->client)->getJson('/api/v1/manager/invoices/'.$created->json('data.invoice.id'))->assertForbidden();
});
