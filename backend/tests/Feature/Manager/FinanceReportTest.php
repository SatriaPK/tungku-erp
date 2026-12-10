<?php

use App\Enum\PaymentStatus;
use App\Enum\PaymentType;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Models\Inventory;
use App\Models\InventoryCategory;
use App\Models\Payment;
use App\Models\User;
use Laravel\Sanctum\Sanctum;

beforeEach(function () {
    Sanctum::actingAs(User::factory()->manager()->create());
});

it('reports totals, change, trend, revenue sources and latest entries for a month', function () {
    $paid = fn (int $amount, string $at, PaymentType $type = PaymentType::Po) => Payment::factory()->create(['amount' => $amount, 'status' => PaymentStatus::Paid, 'paid_at' => $at, 'type' => $type]);
    $paid(10000000, '2026-12-09 10:00:00', PaymentType::Final);
    $paid(5000000, '2026-11-20 10:00:00');
    $paid(1000000, '2026-07-01 10:00:00');
    Payment::factory()->create(['amount' => 999999, 'status' => PaymentStatus::Pending, 'paid_at' => null]);
    $ops = ExpenseCategory::create(['name' => 'Operasional', 'is_active' => true]);
    $trans = ExpenseCategory::create(['name' => 'Transportasi', 'is_active' => true]);
    foreach ([[$ops, 1500000, '2026-12-31'], [$trans, 500000, '2026-12-02'], [$ops, 1000000, '2026-11-02']] as [$c, $amount, $date]) {
        Expense::create(['expense_category_id' => $c->id, 'recorded_by' => auth()->id(), 'description' => 'x', 'amount' => $amount, 'spent_on' => $date]);
    }
    $cat = InventoryCategory::create(['name' => 'Kategori Uji Laporan', 'is_active' => true]);
    Inventory::create(['code' => 'AST-1', 'name' => 'Mikrofon', 'inventory_category_id' => $cat->id, 'purchase_date' => '2025-01-01', 'purchase_price' => 3000000, 'residual_value' => 0, 'useful_life_months' => 24, 'status' => 'sold', 'disposed_on' => '2026-12-07', 'disposal_value' => 2000000, 'created_by' => auth()->id()]);

    $this->getJson('/api/v1/manager/finance/report?year=2026&month=12')
        ->assertOk()
        ->assertJsonPath('data.status', 'draft')
        ->assertJsonPath('data.totals.revenue', 12000000)
        ->assertJsonPath('data.totals.expense', 2000000)
        ->assertJsonPath('data.totals.net', 10000000)
        ->assertJsonPath('data.totals.revenue_change', 140)
        ->assertJsonPath('data.totals.expense_change', 100)
        ->assertJsonPath('data.totals.net_change', 150)
        ->assertJsonCount(6, 'data.trend')
        ->assertJsonPath('data.trend.0.month', 7)
        ->assertJsonPath('data.trend.0.revenue', 1000000)
        ->assertJsonPath('data.trend.5.expense', 2000000)
        ->assertJsonPath('data.revenue_sources.0.amount', 10000000)
        ->assertJsonPath('data.revenue_sources.1.amount', 2000000)
        ->assertJsonPath('data.expenses_by_category.0.category_name', 'Operasional')
        ->assertJsonPath('data.latest_incomes.0.source', 'Operasional')
        ->assertJsonPath('data.latest_incomes.1.description', 'Penjualan Mikrofon')
        ->assertJsonPath('data.latest_expenses.0.amount', 1500000);

    $this->getJson('/api/v1/manager/finance/report?year=2026&month=0')->assertUnprocessable();
});
