<?php

use App\Actions\Booking\ApplyBookingCoupon;
use App\Models\Coupon;
use App\Models\Invoice;
use App\Models\Package;
use App\Models\RecordingSession;
use App\Models\Room;
use App\Models\User;
use Database\Seeders\StudioSettingSeeder;

function couponData(array $overrides = []): array
{
    return array_merge(['code' => 'STUDIO10', 'name' => 'Promo Studio', 'type' => 'percent', 'value' => 10, 'minimum' => 1000, 'maximum' => 50000, 'start' => now()->subDay()->toDateString(), 'end' => now()->addDay()->toDateString(), 'limit' => 1, 'enabled' => true], $overrides);
}
test('manager creates shared coupon and clients cannot administer coupons', function () {
    $client = User::factory()->client()->create();
    $this->actingAs($client)->postJson('/api/v1/manager/coupons', couponData())->assertForbidden();
    $this->actingAs(User::factory()->manager()->create())->postJson('/api/v1/manager/coupons', couponData(['maximum_enabled' => true]))->assertCreated();
    $package = Package::factory()->manualPrice(1000000)->create();
    $this->actingAs($client)->postJson('/api/v1/client/coupons/preview', ['coupon_code' => 'studio10', 'package_id' => $package->id])->assertOk()->assertJsonPath('data.discount', 50000)->assertJsonPath('data.total', 950000);
    $this->assertDatabaseHas('coupons', ['code' => 'STUDIO10', 'used' => 0]);
});
test('coupon rules reject expired disabled future minimum and exhausted coupons', function () {
    $client = User::factory()->client()->create();
    $package = Package::factory()->manualPrice(1000000)->create();
    foreach ([['enabled' => false], ['end' => now()->subDay()->toDateString()], ['start' => now()->addDay()->toDateString()], ['minimum' => 2000000], ['used' => 1]] as $overrides) {
        Coupon::query()->delete();
        $coupon = Coupon::create(couponData());
        $coupon->forceFill($overrides)->save();
        $this->actingAs($client)->postJson('/api/v1/client/coupons/preview', ['coupon_code' => 'STUDIO10', 'package_id' => $package->id])->assertUnprocessable()->assertJsonValidationErrors('coupon_code');
    }
});
test('booking writes discounted invoice without consuming quota', function () {
    $this->seed(StudioSettingSeeder::class);
    $client = User::factory()->client()->create();
    $room = Room::factory()->create();
    $package = Package::factory()->manualPrice(1000000)->create();
    Coupon::create(couponData());
    $payload = ['room_id' => $room->id, 'package_id' => $package->id, 'start_at' => now()->addDays(2)->setTime(10, 0)->toIso8601String(), 'end_at' => now()->addDays(2)->setTime(12, 0)->toIso8601String(), 'coupon_code' => 'STUDIO10'];
    $this->actingAs($client)->postJson('/api/v1/client/bookings/hold', $payload)->assertCreated();
    $invoice = Invoice::firstOrFail();
    expect($invoice->total)->toBe(950000)->and($invoice->discount_amount)->toBe(50000)->and((int) $invoice->items()->sum('total'))->toBe(950000);
    $payload['room_id'] = Room::factory()->create()->id;
    $this->postJson('/api/v1/client/bookings/hold', $payload)->assertCreated();
    expect(Invoice::count())->toBe(2)->and(RecordingSession::count())->toBe(2)->and(Coupon::first()->used)->toBe(0);
});
test('fixed discount keeps invoice positive and validates duplicate code', function () {
    $this->actingAs(User::factory()->manager()->create());
    $this->postJson('/api/v1/manager/coupons', couponData(['type' => 'fixed', 'value' => 500000]))->assertCreated();
    $this->postJson('/api/v1/manager/coupons', couponData())->assertUnprocessable();
    $coupon = Coupon::first();
    expect(app(ApplyBookingCoupon::class)->discount($coupon, 100000))->toBe(99999);
});

test('historically used legacy coupon remains unavailable', function () {
    $coupon = Coupon::create(couponData(['limit' => 100]));
    $coupon->forceFill(['used' => 1])->save();
    $client = User::factory()->client()->create();
    $package = Package::factory()->manualPrice(1000000)->create();
    $this->actingAs($client)->postJson('/api/v1/client/coupons/preview', ['coupon_code' => 'STUDIO10', 'package_id' => $package->id])->assertUnprocessable();
});

test('coupon history of a khusus coupon includes its child codes with client and package names', function () {
    $manager = User::factory()->manager()->create();
    $client = User::factory()->client()->create(['name' => 'Klien Riwayat']);
    $package = Package::factory()->manualPrice(1000000)->create(['name' => 'Paket Riwayat']);
    $parent = Coupon::create(couponData(['code' => 'INDUK1', 'kind' => 'parent']));
    $child = Coupon::create(couponData(['code' => 'ANAK1', 'kind' => 'child', 'parent_id' => $parent->id]));
    $other = Coupon::create(couponData(['code' => 'LAIN1']));
    $invoice = Invoice::factory()->create(['client_id' => $client->id]);
    \App\Models\InvoiceItem::factory()->create(['invoice_id' => $invoice->id, 'package_id' => $package->id]);
    foreach ([$child, $other] as $coupon) {
        \App\Models\CouponRedemption::create(['coupon_id' => $coupon->id, 'client_id' => $client->id, 'invoice_id' => $invoice->id, 'status' => 'redeemed', 'discount_amount' => 50000, 'rule_snapshot' => ['code' => $coupon->code], 'redeemed_at' => now()]);
    }

    $this->actingAs($manager)->getJson("/api/v1/manager/coupon-history?coupon_id={$parent->id}&include_children=1")
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.coupon.code', 'ANAK1')
        ->assertJsonPath('data.0.client_name', 'Klien Riwayat')
        ->assertJsonPath('data.0.package_name', 'Paket Riwayat');

    $this->getJson("/api/v1/manager/coupon-history?coupon_id={$parent->id}")->assertOk()->assertJsonCount(0, 'data');
});
