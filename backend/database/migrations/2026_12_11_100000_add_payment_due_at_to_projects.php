<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Batas waktu pembayaran PO untuk project yang dibuat Manager ("Buat Project").
 * Lewat batas ini dan belum dibayar, project dibatalkan dan tidak tampil di daftar.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('projects', function (Blueprint $table) {
            $table->dateTime('payment_due_at')->nullable()->after('status');
            $table->index(['status', 'payment_due_at']);
        });
    }

    public function down(): void
    {
        Schema::table('projects', function (Blueprint $table) {
            $table->dropIndex(['status', 'payment_due_at']);
            $table->dropColumn('payment_due_at');
        });
    }
};
