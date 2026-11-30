<?php

use App\Models\User;
use Illuminate\Support\Facades\Hash;

it('updates account details without changing role or password', function () {
    $manager = User::factory()->create(['role' => 'manager', 'password' => 'old-password']);
    $this->actingAs($manager)->putJson('/api/v1/auth/profile', [
        'name' => 'Manager Baru', 'email' => 'NEW@studio.test', 'phone' => '081234567890', 'role' => 'client',
    ])->assertOk()->assertJsonPath('data.name', 'Manager Baru')->assertJsonPath('data.email', 'new@studio.test')->assertJsonPath('data.role', 'manager');
    $manager->refresh();
    expect($manager->phone)->toBe('6281234567890');
    expect(Hash::check('old-password', $manager->password))->toBeTrue();
});

it('requires current password before changing password', function () {
    $operator = User::factory()->create(['role' => 'operator', 'password' => 'old-password']);
    $details = ['name' => $operator->name, 'email' => $operator->email, 'phone' => $operator->phone,
        'password' => 'new-password', 'password_confirmation' => 'new-password'];
    $this->actingAs($operator)->putJson('/api/v1/auth/profile', $details + ['current_password' => 'wrong'])
        ->assertUnprocessable()->assertJsonValidationErrors('current_password');
    $this->putJson('/api/v1/auth/profile', $details + ['current_password' => 'old-password'])->assertOk();
    expect(Hash::check('new-password', $operator->refresh()->password))->toBeTrue();
});

it('rejects duplicate email and unauthenticated edits', function () {
    $client = User::factory()->create();
    $other = User::factory()->create();
    $this->putJson('/api/v1/auth/profile', ['name' => 'A'])->assertUnauthorized();
    $this->actingAs($client)->putJson('/api/v1/auth/profile', ['name' => 'A', 'email' => $other->email, 'phone' => $client->phone])
        ->assertUnprocessable()->assertJsonValidationErrors('email');
});

// PNG 1x1 asli; tidak memakai UploadedFile::fake()->image() agar tes tidak butuh ekstensi GD.
function tinyPng(string $name): \Illuminate\Http\UploadedFile
{
    return \Illuminate\Http\UploadedFile::fake()->createWithContent($name, base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='));
}

it('uploads, serves, replaces and removes a profile photo', function () {
    \Illuminate\Support\Facades\Storage::fake('local');
    $user = User::factory()->create();
    $first = $this->actingAs($user)->post('/api/v1/auth/profile/avatar', ['avatar' => tinyPng('a.png')], ['Accept' => 'application/json'])
        ->assertOk()->json('data.avatar_url');
    expect($first)->toContain('/api/v1/auth/avatars/'.$user->id);
    $oldPath = $user->refresh()->avatar_path;
    \Illuminate\Support\Facades\Storage::disk('local')->assertExists($oldPath);
    $this->get('/api/v1/auth/avatars/'.$user->id)->assertOk();

    $this->post('/api/v1/auth/profile/avatar', ['avatar' => tinyPng('b.png')], ['Accept' => 'application/json'])->assertOk();
    \Illuminate\Support\Facades\Storage::disk('local')->assertMissing($oldPath);

    $this->deleteJson('/api/v1/auth/profile/avatar')->assertOk()->assertJsonPath('data.avatar_url', null);
    $this->get('/api/v1/auth/avatars/'.$user->id)->assertNotFound();
});

it('rejects non-image avatars and guests', function () {
    \Illuminate\Support\Facades\Storage::fake('local');
    $this->postJson('/api/v1/auth/profile/avatar')->assertUnauthorized();
    $user = User::factory()->create();
    $this->actingAs($user)->post('/api/v1/auth/profile/avatar', ['avatar' => \Illuminate\Http\UploadedFile::fake()->create('x.pdf', 10, 'application/pdf')], ['Accept' => 'application/json'])
        ->assertUnprocessable()->assertJsonValidationErrors('avatar');
});
