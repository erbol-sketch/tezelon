import { apiFetch } from "@/lib/api/client";
import type { User } from "@/types/domain";

export interface ProfileUpdate {
  name?: string;
  phone?: string;
}

/** PATCH /users/me — имя и телефон. */
export const updateProfile = async (input: ProfileUpdate) => (await apiFetch<User>("/users/me", { method: "PATCH", body: input })).data;

/** PATCH /users/me/password — завершает остальные сессии и выдаёт новый токен. */
export const changePassword = async (currentPassword: string, newPassword: string) =>
  (await apiFetch<{ user: User; token: string }>("/users/me/password", { method: "PATCH", body: { currentPassword, newPassword } })).data;
