<?php

use App\Http\Controllers\Api\V1\Manager\BasePriceController;
use App\Http\Controllers\Api\V1\Manager\BookingController;
use App\Http\Controllers\Api\V1\Manager\ClientRecommendationController;
use App\Http\Controllers\Api\V1\Manager\CouponController;
use App\Http\Controllers\Api\V1\Manager\CRMCampaignController;
use App\Http\Controllers\Api\V1\Manager\DashboardController;
use App\Http\Controllers\Api\V1\Manager\ExpenseCategoryController;
use App\Http\Controllers\Api\V1\Manager\ExpenseController;
use App\Http\Controllers\Api\V1\Manager\InventoryCategoryController;
use App\Http\Controllers\Api\V1\Manager\InventoryController;
use App\Http\Controllers\Api\V1\Manager\MonthlyFinanceSummaryController;
use App\Http\Controllers\Api\V1\Manager\MonthlyPayrollFinalizationController;
use App\Http\Controllers\Api\V1\Manager\OperatorController;
use App\Http\Controllers\Api\V1\Manager\PackageController;
use App\Http\Controllers\Api\V1\Manager\PaymentController;
use App\Http\Controllers\Api\V1\Manager\PayrollAllocationController;
use App\Http\Controllers\Api\V1\Manager\ProjectAssignmentController;
use App\Http\Controllers\Api\V1\Manager\ProjectController;
use App\Http\Controllers\Api\V1\Manager\QuotationController;
use App\Http\Controllers\Api\V1\Manager\StudioSettingController;
use App\Http\Controllers\Api\V1\Manager\TrackStageReviewController;
use App\Http\Controllers\Api\V1\Manager\TrackStageSubmissionHistoryController;
use App\Http\Controllers\Api\V1\Manager\WorkspaceLookupController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'active', 'role:manager'])
    ->prefix('manager')
    ->group(function () {
        Route::get('coupons', [CouponController::class, 'index']);
        Route::get('coupon-history', [CouponController::class, 'history']);
        Route::post('coupons/{coupon}/generate', [CouponController::class, 'generate'])->middleware('throttle:bulk-write');
        Route::post('coupons', [CouponController::class, 'store']);
        Route::put('coupons/{coupon}', [CouponController::class, 'update']);
        Route::get('dashboard', [DashboardController::class, 'show']);
        Route::get('clients', [WorkspaceLookupController::class, 'clients']);
        Route::post('clients', [WorkspaceLookupController::class, 'storeClient'])->middleware('throttle:20,1');
        Route::get('invoices', [WorkspaceLookupController::class, 'invoices']);
        Route::get('invoices/{invoice}', [\App\Http\Controllers\Api\V1\Manager\InvoiceController::class, 'show'])->whereNumber('invoice');
        Route::get('invoices/{invoice}/pdf', [\App\Http\Controllers\Api\V1\Manager\InvoiceController::class, 'pdf'])->whereNumber('invoice');
        Route::post('invoices/{invoice}/record-cash', [\App\Http\Controllers\Api\V1\Manager\InvoiceController::class, 'recordCash'])->whereNumber('invoice')->middleware('throttle:finance-write');
        Route::get('dashboard/operator-activities', [DashboardController::class, 'activities']);
        Route::get('operators', [OperatorController::class, 'index']);
        Route::post('operators', [OperatorController::class, 'store']);
        Route::put('operators/{operator}', [OperatorController::class, 'update'])->whereNumber('operator');
        Route::delete('operators/{operator}', [OperatorController::class, 'destroy'])->whereNumber('operator');
        Route::patch('operators/{operator}/status', [OperatorController::class, 'updateStatus'])->whereNumber('operator');
        Route::get('base-prices', [BasePriceController::class, 'index']);
        Route::put('base-prices', [BasePriceController::class, 'update']);
        Route::get('crm/recommendations', [ClientRecommendationController::class, 'index']);
        Route::get('crm/campaigns', [CRMCampaignController::class, 'index']);
        Route::post('crm/campaigns', [CRMCampaignController::class, 'store']);
        Route::get('crm/campaigns/{campaign}', [CRMCampaignController::class, 'show'])->whereNumber('campaign');
        Route::post('crm/campaigns/{campaign}/dispatch', [CRMCampaignController::class, 'dispatch'])->whereNumber('campaign')->middleware('throttle:bulk-write');

        Route::apiResource('expense-categories', ExpenseCategoryController::class);
        Route::get('expenses/summary', [ExpenseController::class, 'summary']);
        Route::apiResource('expenses', ExpenseController::class);
        Route::apiResource('inventory-categories', InventoryCategoryController::class)
            ->parameters(['inventory-categories' => 'inventory_category'])
            ->whereNumber('inventory_category');
        Route::get('inventories/summary', [InventoryController::class, 'summary']);
        Route::get('rooms', [InventoryController::class, 'rooms']);
        Route::apiResource('inventories', InventoryController::class)->whereNumber('inventory');
        Route::post('inventories/{inventory}/dispose', [InventoryController::class, 'dispose'])->whereNumber('inventory');
        Route::get('finance/monthly-summary', [MonthlyFinanceSummaryController::class, 'show'])->middleware('throttle:expensive-read');
        Route::get('finance/report', [\App\Http\Controllers\Api\V1\Manager\FinanceReportController::class, 'show'])->middleware('throttle:expensive-read');
        Route::post('finance/payroll-finalization', [MonthlyPayrollFinalizationController::class, 'store']);
        Route::get('finance/payroll-allocations', [PayrollAllocationController::class, 'show']);
        Route::put('finance/payroll-allocations', [PayrollAllocationController::class, 'update']);

        // Harus didaftarkan sebelum apiResource supaya tidak dibaca sebagai {package}
        Route::post('packages/calculate-price', [PackageController::class, 'calculatePrice']);
        Route::get('packages/summary', [PackageController::class, 'summary']);
        Route::apiResource('packages', PackageController::class);

        Route::get('settings', [StudioSettingController::class, 'index']);
        Route::put('settings/{key}', [StudioSettingController::class, 'update']);

        Route::prefix('bookings')->group(function () {
            Route::get('/', [BookingController::class, 'index']);
            Route::get('{id}', [BookingController::class, 'show'])
                ->whereNumber('id');
            Route::delete('{id}', [BookingController::class, 'destroy'])
                ->whereNumber('id');
        });

        // Payment management routes

        Route::prefix('quotations')->group(function () {
            Route::get('/', [QuotationController::class, 'index']);
            Route::get('{quotation}', [QuotationController::class, 'show']);
            Route::post('{quotation}/send-missing-offer', [QuotationController::class, 'sendMissingOffer']);
            Route::post('{quotation}/respond', [QuotationController::class, 'respond']);
        });

        Route::post('projects/{project}/assignments', [ProjectAssignmentController::class, 'store'])
            ->whereNumber('project');
        Route::get('projects', [ProjectController::class, 'index']);
        Route::get('projects/{project}', [ProjectController::class, 'show'])->whereNumber('project');
        Route::post('projects', [ProjectController::class, 'store']);
        Route::post('projects/coupon-preview', [ProjectController::class, 'previewCoupon'])->middleware('throttle:30,1');
        Route::post('projects/check-slot', [ProjectController::class, 'checkSlot'])->middleware('throttle:60,1');
        Route::get('projects/{project}/payment-hold', [ProjectController::class, 'paymentHold'])->whereNumber('project');
        Route::post('projects/{project}/cancel-pending', [ProjectController::class, 'cancelPending'])->whereNumber('project');

        Route::post('track-progress/{progress}/submissions/{submission}/review', [TrackStageReviewController::class, 'store'])
            ->whereNumber(['progress', 'submission']);
        Route::get('projects/{project}/stages/{stage}/tracks/{track}/history', [TrackStageSubmissionHistoryController::class, 'index'])
            ->whereNumber(['project', 'stage', 'track']);

        Route::prefix('payments')->group(function () {
            Route::get('/', [PaymentController::class, 'index']);
            Route::get('{payment}', [PaymentController::class, 'show']);
            Route::post('{payment}/confirm', [PaymentController::class, 'confirm'])->middleware('throttle:finance-write');
            Route::post('{payment}/refund', [PaymentController::class, 'refund']);
            Route::post('{payment}/cancel', [PaymentController::class, 'cancel']);
        });
    });
