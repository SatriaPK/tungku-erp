<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Foto profil disimpan di disk lokal (bukan folder public) lalu dialirkan lewat
 * route ini, jadi tidak bergantung pada `php artisan storage:link` di server.
 */
class AvatarController extends Controller
{
    private const DISK = 'local';

    public function store(Request $request): UserResource
    {
        $request->validate([
            'avatar' => ['required', 'file', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048', 'dimensions:max_width=4000,max_height=4000'],
        ]);

        $user = $request->user();
        $old = $user->avatar_path;
        $user->avatar_path = $request->file('avatar')->store('avatars', self::DISK);
        $user->save();
        if ($old) {
            Storage::disk(self::DISK)->delete($old);
        }

        return new UserResource($user->refresh());
    }

    public function destroy(Request $request): UserResource
    {
        $user = $request->user();
        if ($user->avatar_path) {
            Storage::disk(self::DISK)->delete($user->avatar_path);
            $user->avatar_path = null;
            $user->save();
        }

        return new UserResource($user->refresh());
    }

    public function show(User $user): StreamedResponse
    {
        abort_unless($user->avatar_path && Storage::disk(self::DISK)->exists($user->avatar_path), 404);

        return Storage::disk(self::DISK)->response($user->avatar_path, null, [
            'Cache-Control' => 'public, max-age=86400',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
