"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/States";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/i18n";
import { errorMessage, fieldErrors } from "@/i18n/shared";
import { cn } from "@/lib/cn";

export type AuthMode = "login" | "register";

const FIELD = "h-11 w-full rounded-control border border-ink-200 bg-surface px-3 text-sm focus:border-brand-500 focus:outline-none";

/** Вход (POST /auth/login) и регистрация (POST /auth/register). */
export function AuthForm({ initialMode = "login", onSuccess }: { initialMode?: AuthMode; onSuccess?: () => void }) {
  const { t } = useI18n();
  const { login, register } = useAuth();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "").trim();
    setPending(true);
    setError(null);
    try {
      if (mode === "login") await login(get("email"), String(f.get("password") ?? ""));
      else
        await register({
          name: get("name"),
          username: get("username").toLowerCase(),
          email: get("email"),
          password: String(f.get("password") ?? ""),
          phone: get("phone") || undefined,
        });
      onSuccess?.();
    } catch (err) {
      setError(err);
    } finally {
      setPending(false);
    }
  };

  const details = error ? fieldErrors(error, t) : [];

  return (
    <div>
      <div className="mb-5 grid grid-cols-2 rounded-control bg-ink-100 p-1" role="tablist" aria-label={t("auth.tabsLabel")}>
        {(["login", "register"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => {
              setMode(m);
              setError(null);
            }}
            className={cn("h-9 rounded-md text-sm font-bold", mode === m ? "bg-surface text-ink-900 shadow-card" : "text-ink-500")}
          >
            {m === "login" ? t("title.signIn") : t("title.register")}
          </button>
        ))}
      </div>

      <form onSubmit={onSubmit} className="space-y-3" noValidate={false}>
        {mode === "register" && (
          <>
            <label className="block text-sm font-semibold">
              {t("auth.name")}
              <input name="name" required minLength={2} maxLength={80} autoComplete="name" className={cn(FIELD, "mt-1")} />
            </label>
            <label className="block text-sm font-semibold">
              {t("auth.username")}
              <input name="username" required minLength={3} maxLength={30} pattern="[A-Za-z0-9_.]+" autoComplete="username" className={cn(FIELD, "mt-1")} />
              <span className="mt-1 block text-xs font-medium text-ink-500">{t("auth.usernameHint")}</span>
            </label>
          </>
        )}
        <label className="block text-sm font-semibold">
          Email
          <input name="email" type="email" required autoComplete="email" className={cn(FIELD, "mt-1")} />
        </label>
        <label className="block text-sm font-semibold">
          {t("auth.password")}
          <input
            name="password"
            type="password"
            required
            minLength={mode === "register" ? 8 : 1}
            maxLength={128}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            className={cn(FIELD, "mt-1")}
          />
          {mode === "register" && <span className="mt-1 block text-xs font-medium text-ink-500">{t("auth.passwordHint")}</span>}
        </label>
        {mode === "register" && (
          <label className="block text-sm font-semibold">
            {t("common.phone")} <span className="font-medium text-ink-500">{t("common.optional")}</span>
            <input name="phone" type="tel" maxLength={20} autoComplete="tel" className={cn(FIELD, "mt-1")} />
          </label>
        )}

        {error != null && (
          <Alert>
            {details.length ? (
              <ul className="list-disc pl-4">
                {details.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            ) : (
              errorMessage(error, t, mode)
            )}
          </Alert>
        )}

        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? t("auth.wait") : mode === "login" ? t("auth.signIn") : t("auth.signUp")}
        </Button>
      </form>
    </div>
  );
}
