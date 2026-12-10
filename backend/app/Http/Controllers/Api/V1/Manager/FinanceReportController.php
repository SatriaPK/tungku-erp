<?php

namespace App\Http\Controllers\Api\V1\Manager;

use App\Actions\Finance\GetMonthlySummary;
use App\Enum\InventoryStatus;
use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Models\Inventory;
use App\Models\Payment;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Data for the Laporan Keuangan tab: totals vs last month, 6-month trend, revenue sources, latest entries. */
class FinanceReportController extends Controller
{
    public function show(Request $request, GetMonthlySummary $summary): JsonResponse
    {
        $input = $request->validate([
            'year' => ['required', 'integer', 'min:2000', 'max:2100'],
            'month' => ['required', 'integer', 'min:1', 'max:12'],
        ]);
        $start = CarbonImmutable::create((int) $input['year'], (int) $input['month'], 1, 0, 0, 0, config('app.timezone'));
        $current = $this->totals($start, $summary);
        $previous = $this->totals($start->subMonth(), $summary);
        $change = fn (int $now, int $before): ?float => $before > 0 ? round(($now - $before) / $before * 100, 1) : null;

        $trend = [];
        for ($i = 5; $i >= 0; $i--) {
            $month = $start->subMonths($i);
            $totals = $i === 0 ? $current : ($i === 1 ? $previous : $this->totals($month, $summary));
            $trend[] = ['year' => $month->year, 'month' => $month->month, 'revenue' => $totals['revenue'], 'expense' => $totals['expense']];
        }

        [$from, $to] = [$start->toDateString(), $start->addMonth()->toDateString()];
        $payments = Payment::query()->paid()->whereNotNull('paid_at')
            ->where('paid_at', '>=', $start->toDateTimeString())->where('paid_at', '<', $start->addMonth()->toDateTimeString())
            ->with('project:id,name')->orderByDesc('paid_at')->limit(5)->get()
            ->map(fn (Payment $p): array => [
                'date' => $p->paid_at?->toDateString(),
                'description' => ($p->getRawOriginal('type') === 'final' ? 'Pelunasan' : 'Pembayaran PO').' · '.($p->project?->name ?? 'Project'),
                'source' => 'Operasional', 'amount' => (int) $p->amount,
            ]);
        $sales = $this->assetSales($from, $to)->orderByDesc('disposed_on')->limit(5)->get(['name', 'disposed_on', 'disposal_value'])
            ->map(fn (Inventory $inv): array => [
                'date' => substr((string) $inv->getRawOriginal('disposed_on'), 0, 10),
                'description' => 'Penjualan '.$inv->name, 'source' => 'Penjualan Aset', 'amount' => (int) $inv->disposal_value,
            ]);
        $incomes = $payments->concat($sales)->sortByDesc('date')->take(5)->values();

        $expenses = Expense::query()->with('category:id,name')
            ->where('spent_on', '>=', $from)->where('spent_on', '<', $to)
            ->orderByDesc('spent_on')->orderByDesc('id')->limit(5)->get()
            ->map(fn (Expense $e): array => [
                'date' => substr((string) $e->getRawOriginal('spent_on'), 0, 10),
                'description' => $e->description, 'source' => $e->category?->name ?? '—', 'amount' => (int) $e->amount,
            ]);
        $byCategory = collect($current['expenses_by_category'])->sortByDesc('amount')->values();

        return response()->json(['data' => [
            'period' => ['year' => $start->year, 'month' => $start->month],
            'status' => $current['status'],
            'totals' => [
                'revenue' => $current['revenue'], 'expense' => $current['expense'], 'net' => $current['revenue'] - $current['expense'],
                'revenue_change' => $change($current['revenue'], $previous['revenue']),
                'expense_change' => $change($current['expense'], $previous['expense']),
                'net_change' => $change($current['revenue'] - $current['expense'], $previous['revenue'] - $previous['expense']),
            ],
            'trend' => $trend,
            'revenue_sources' => [
                ['key' => 'operational', 'name' => 'Operasional', 'amount' => $current['operational']],
                ['key' => 'asset_sales', 'name' => 'Penjualan Aset', 'amount' => $current['asset_sales']],
            ],
            'expenses_by_category' => $byCategory,
            'latest_incomes' => $incomes,
            'latest_expenses' => $expenses,
        ]]);
    }

    /** @return array{revenue: int, operational: int, asset_sales: int, expense: int, status: string, expenses_by_category: array<int, array{category_id: int, category_name: string, amount: int}>} */
    private function totals(CarbonImmutable $start, GetMonthlySummary $summary): array
    {
        $monthly = $summary->handle($start->year, $start->month);
        $categories = $monthly['expenses_by_category'];
        if ($monthly['status'] === 'finalized') {
            $categories = Expense::query()
                ->join('expense_categories', 'expenses.expense_category_id', '=', 'expense_categories.id')
                ->where('expenses.spent_on', '>=', $start->toDateString())->where('expenses.spent_on', '<', $start->addMonth()->toDateString())
                ->groupBy('expense_categories.id', 'expense_categories.name')
                ->selectRaw('expense_categories.id as category_id, expense_categories.name as category_name, SUM(expenses.amount) as amount')
                ->get()->map(fn ($r): array => ['category_id' => (int) $r->category_id, 'category_name' => (string) $r->category_name, 'amount' => (int) $r->amount])->all();
        }
        $assetSales = (int) $this->assetSales($start->toDateString(), $start->addMonth()->toDateString())->sum('disposal_value');
        $operational = (int) $monthly['totals']['revenue'];

        return [
            'revenue' => $operational + $assetSales, 'operational' => $operational, 'asset_sales' => $assetSales,
            'expense' => (int) $monthly['totals']['expense'], 'status' => $monthly['status'], 'expenses_by_category' => $categories,
        ];
    }

    private function assetSales(string $from, string $to)
    {
        return Inventory::withTrashed()
            ->where('status', InventoryStatus::Sold->value)
            ->whereNotNull('disposal_value')
            ->where('disposed_on', '>=', $from)->where('disposed_on', '<', $to);
    }
}
