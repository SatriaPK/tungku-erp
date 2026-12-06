<?php

use App\Models\Invoice;
use App\Models\User;

test('manager workspace loads client choices and invoices', function () {
    $manager = User::factory()->manager()->create();
    $client = User::factory()->client()->create();
    $invoice = Invoice::factory()->create(['client_id' => $client->id]);

    $this->actingAs($manager)->getJson('/api/v1/manager/clients')->assertOk()
        ->assertJsonFragment(['id' => $client->id, 'name' => $client->name]);
    $this->getJson('/api/v1/manager/invoices')->assertOk()
        ->assertJsonFragment(['id' => $invoice->id]);
});

test('manager invoice list searches by client and filters by invoice status', function () {
    $manager = User::factory()->manager()->create();
    $nara = User::factory()->client()->create(['name' => 'Nara Pratama']);
    $other = User::factory()->client()->create(['name' => 'Dita Laras']);
    $paid = Invoice::factory()->create(['client_id' => $nara->id, 'status' => 'paid']);
    $draft = Invoice::factory()->create(['client_id' => $other->id, 'status' => 'draft']);

    $this->actingAs($manager)->getJson('/api/v1/manager/invoices?search=Nara')->assertOk()
        ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $paid->id)->assertJsonPath('data.0.client.name', 'Nara Pratama');
    $this->getJson('/api/v1/manager/invoices?status=draft')->assertOk()
        ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $draft->id);
    $this->getJson('/api/v1/manager/invoices?status=bogus')->assertUnprocessable();
});

test('manager creates a client account without crm consent', function () {
    $manager = User::factory()->manager()->create();
    $this->actingAs($manager)->postJson('/api/v1/manager/clients', [
        'name' => 'Alya Pramesti', 'email' => 'ALYA@example.com', 'phone' => '0812 3456 7890', 'password' => 'Ts8!kR2#vP6x',
    ])->assertCreated()->assertJsonPath('data.role', 'client')->assertJsonPath('data.crm_consent', false);
    $client = User::where('email', 'alya@example.com')->firstOrFail();
    expect($client->phone)->toBe('6281234567890')->and($client->is_active)->toBeTrue();
    $this->postJson('/api/v1/manager/clients', ['name' => 'X', 'email' => 'alya@example.com', 'phone' => '081234567890', 'password' => 'short'])
        ->assertUnprocessable()->assertJsonValidationErrors(['email', 'password']);
    $operator = User::factory()->operator()->create();
    $this->actingAs($operator)->postJson('/api/v1/manager/clients', [])->assertForbidden();
});

test('manager can edit and remove an unassigned operator', function () {
    $manager = User::factory()->manager()->create();
    $operator = User::factory()->operator()->create();

    $this->actingAs($manager)->putJson("/api/v1/manager/operators/{$operator->id}", [
        'name' => 'Operator Baru', 'email' => $operator->email, 'phone' => '081234567890',
    ])->assertOk()->assertJsonPath('data.name', 'Operator Baru');
    expect($operator->refresh()->phone)->toBe('6281234567890');

    $this->deleteJson("/api/v1/manager/operators/{$operator->id}")->assertNoContent();
});
