<?php

namespace App\Http\Controllers\Api\V1\Manager;

use App\Actions\Expense\DeleteExpense;
use App\Actions\Expense\ListExpenses;
use App\Actions\Expense\SaveExpense;
use App\Http\Controllers\Controller;
use App\Http\Requests\Manager\ExpenseRequest;
use App\Http\Resources\Manager\ExpenseResource;
use App\Enum\PayrollStatus;
use App\Models\Expense;
use App\Models\Payroll;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class ExpenseController extends Controller
{
    public function index(Request $request, ListExpenses $action): AnonymousResourceCollection
    {
        $filters = $request->validate([
            'expense_category_id' => ['sometimes', 'integer', 'exists:expense_categories,id'],
            'date_from' => ['sometimes', 'date_format:Y-m-d'],
            'date_to' => ['sometimes', 'date_format:Y-m-d', 'after_or_equal:date_from'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);

        return ExpenseResource::collection($action->handle($filters));
    }

    /** Monthly overview for the Pengeluaran page: period status, total, change vs last month, per-category totals. */
    public function summary(Request $request): JsonResponse
    {
        $input = $request->validate([
            'year' => ['required', 'integer', 'min:2000', 'max:2100'],
            'month' => ['required', 'integer', 'min:1', 'max:12'],
        ]);
        $start = Carbon::create($input['year'], $input['month'], 1, 0, 0, 0, config('app.timezone'));
        $previous = $start->copy()->subMonth();
        $total = fn (Carbon $from): int => (int) Expense::query()
            ->where('spent_on', '>=', $from->toDateString())->where('spent_on', '<', $from->copy()->addMonth()->toDateString())
            ->sum('amount');
        $current = $total($start);
        $before = $total($previous);
        $byCategory = Expense::query()
            ->join('expense_categories', 'expense_categories.id', '=', 'expenses.expense_category_id')
            ->where('spent_on', '>=', $start->toDateString())->where('spent_on', '<', $start->copy()->addMonth()->toDateString())
            ->groupBy('expense_categories.id', 'expense_categories.name')
            ->orderByDesc(DB::raw('SUM(expenses.amount)'))
            ->get(['expense_categories.id', 'expense_categories.name', DB::raw('SUM(expenses.amount) as total')])
            ->map(fn ($row): array => ['id' => (int) $row->id, 'name' => $row->name, 'total' => (int) $row->total]);
        $status = Payroll::query()
            ->where('period_year', $input['year'])->where('period_month', $input['month'])
            ->value('status');

        return response()->json(['data' => [
            'year' => (int) $input['year'],
            'month' => (int) $input['month'],
            'status' => ($status instanceof PayrollStatus ? $status->value : $status) === 'finalized' ? 'finalized' : 'draft',
            'total' => $current,
            'previous_total' => $before,
            'change_percent' => $before > 0 ? round(($current - $before) / $before * 100, 1) : null,
            'by_category' => $byCategory->values(),
        ]]);
    }

    public function store(ExpenseRequest $request, SaveExpense $action): JsonResponse
    {
        $expense = $action->handle($request->validated(), $request->user());

        return (new ExpenseResource($expense))->response()->setStatusCode(201);
    }

    public function show(Expense $expense): ExpenseResource
    {
        return new ExpenseResource($expense->load(['category', 'recorder']));
    }

    public function update(ExpenseRequest $request, Expense $expense, SaveExpense $action): ExpenseResource
    {
        return new ExpenseResource($action->handle($request->validated(), $request->user(), $expense));
    }

    public function destroy(Expense $expense, DeleteExpense $action): Response
    {
        $action->handle($expense);

        return response()->noContent();
    }
}
