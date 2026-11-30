<?php

use App\Http\Controllers\Api\V1\Auth\AuthController;
use App\Http\Controllers\Api\V1\Auth\AvatarController;
use Illuminate\Support\Facades\Route;

Route::prefix('auth')->group(function () {
    Route::post('register', [AuthController::class, 'register'])->middleware('throttle:register');
    Route::post('login', [AuthController::class, 'login'])->middleware('throttle:login');
    Route::get('avatars/{user}', [AvatarController::class, 'show'])->whereNumber('user')->middleware('throttle:120,1')->name('auth.avatar.show');

    Route::middleware('auth:sanctum')->group(function () {
        // Logout tidak diberi middleware active, supaya akun nonaktif tetap bisa keluar
        Route::post('logout', [AuthController::class, 'logout']);
        Route::get('me', [AuthController::class, 'me'])->middleware('active');
        Route::put('profile', [AuthController::class, 'updateProfile'])->middleware('active');
        Route::post('profile/avatar', [AvatarController::class, 'store'])->middleware(['active', 'throttle:10,1']);
        Route::delete('profile/avatar', [AvatarController::class, 'destroy'])->middleware('active');
        Route::delete('crm-consent', [AuthController::class, 'revokeCrmConsent'])->middleware('active')->name('auth.crm-consent.destroy');
    });
});
