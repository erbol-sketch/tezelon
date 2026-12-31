"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { RequireAuth } from "@/components/profile/RequireAuth";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/States";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/i18n";
import { errorMessage, fieldErrors } from "@/i18n/shared";
import { changePassword } from "@/services/users.service";
import { FIELD } from "../edit/EditProfileForm";

/** Смена пароля (PATCH /users/me/password) и выход со всех устройств (POST /auth/logout отзывает все токены). */
export function SecurityView() {
  return (
    <RequireAuth next="/profile/security">
      {() => (
        <div className="space-y-4">
          <PasswordForm />
          <SignOutEverywhere />
        </div>
      )}
    </RequireAuth>
  );
}

function PasswordForm() {
  const { t } = useI18n();
  const { updateUser } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setPending(true);
    setError(null);
    setDone(false);
    try {
      const r = await changePassword(String(f.get("currentPassword") ?? ""), String(f.get("newPassword") ?? ""));
      updateUser(r.user, r.token); // эта сессия продолжается с новым токеном
      form.reset();
      setDone(true);
    } catch (err) {
      setError(err);
    } finally {
      setPending(false);
    }
  };

  const details = error ? fieldErrors(error, t) : [];

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-card border border-ink-200 bg-surface p-4 shadow-card sm:p-6">
      <h2 className="text-lg font-extrabold">{t("settings.password")}</h2>
      <label className="block text-sm font-semibold">
        {t("settings.currentPassword")}
        <input name="currentPassword" type="password" required autoComplete="current-password" className={FIELD} />
      </label>
      <label className="block text-sm font-semibold">
        {t("settings.newPassword")}
        <input name="newPassword" type="password" required minLength={8} maxLength={128} autoComplete="new-password" className={FIELD} />
        <span className="mt-1 block text-xs font-medium text-ink-500">{t("auth.passwordHint")}</span>
      </label>
      {error != null && (
        <Alert>{details.length ? details.join("; ") : errorMessage(error, t)}</Alert>
      )}
      {done && <Alert tone="success">{t("settings.passwordChanged")}</Alert>}
      <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={pending}>
        {pending ? t("common.saving") : t("settings.changePassword")}
      </Button>
    </form>
  );
}

function SignOutEverywhere() {
  const { t } = useI18n();
  const { logout } = useAuth();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <section className="rounded-card border border-ink-200 bg-surface p-4 shadow-card sm:p-6">
      <h2 className="text-lg font-extrabold">{t("settings.devices")}</h2>
      <p className="mt-1 text-sm text-ink-500">{t("settings.devicesText")}</p>
      <Button
        variant="outline"
        className="mt-4 w-full text-danger-600 sm:w-auto"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          await logout().catch(() => undefined);
          router.push("/profile");
        }}
      >
        {t("settings.signOutAll")}
      </Button>
    </section>
  );
}
