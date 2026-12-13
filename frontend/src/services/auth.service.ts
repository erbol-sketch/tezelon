import { apiFetch } from "@/lib/api/client";
import type { AuthResult, User } from "@/types/domain";

export interface RegisterInput {
  name: string;
  username: string;
  email: string;
  password: string;
  phone?: string;
}

export const login = async (email: string, password: string) =>
  (await apiFetch<AuthResult>("/auth/login", { method: "POST", body: { email, password }, anonymous: true })).data;

export const register = async (input: RegisterInput) =>
  (await apiFetch<AuthResult>("/auth/register", { method: "POST", body: input, anonymous: true })).data;

export const getMe = async () => (await apiFetch<User>("/auth/me")).data;

/** POST /auth/logout — отзывает все выданные пользователю токены. */
export const logout = async () => {
  await apiFetch<null>("/auth/logout", { method: "POST" });
};
