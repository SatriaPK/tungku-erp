<?php

namespace App\Http\Resources;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin User
 */
class UserResource extends JsonResource
{
    /**
     * Hanya field yang aman dikirim ke frontend.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'phone' => $this->phone,
            'avatar_url' => $this->avatar_path ? route('auth.avatar.show', ['user' => $this->id, 'v' => substr(md5($this->avatar_path), 0, 8)]) : null,
            'role' => $this->role->value,
            'role_label' => $this->role->label(),
            'crm_consent' => $this->crm_consent_at !== null,
            'created_at' => $this->created_at?->copy()->setTimezone(config('app.timezone'))->toIso8601String(),
        ];
    }
}
