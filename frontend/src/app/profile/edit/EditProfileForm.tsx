"use client";

import { useState, type FormEvent } from "react";
import { RequireAuth } from "@/components/profile/RequireAuth";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/States";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/i18n";
import { errorMessage, fieldErrors } from "@/i18n/shared";
import { cn } from "@/lib/cn";
import { updateProfile, type ProfileUpdate } from "@/services/users.service";
import type { User } from "@/types/domain";

export const FIELD = "mt-1 h-11 w-full rounded-control border border-ink-200 bg-surface px-3 text-sm font-medium focus:border-brand-500 focus:outline-none disabled:bg-ink-50 disabled:text-ink-500";

/** Редактирование профиля (PATCH /users/me): имя и телефон. Email и имя пользователя не меняются. */
export function EditProfileForm() {
  return <RequireAuth next="/profile/edit">{(user) => <Form key={user._id} user={user} />}</RequireAuth>;
}

function Form({ user }: { user: User }) {
  const { t } = useI18n();
  const { updateUser } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("name") ?? "").trim();
    const phone = String(f.get("phone") ?? "").trim();
    const input: ProfileUpdate = { name };
    if (phone) input.phone = phone;
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      updateUser(await updateProfile(input));
      setSaved(true);
    } catch (err) {
      setError(err);
    } finally {
      setPending(false);
    }
  };

  const details = error ? fieldErrors(error, t) : [];

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-card border border-ink-200 bg-surface p-4 shadow-card sm:p-6">
      <label className="block text-sm font-semibold">
        {t("auth.name")}
        <input name="name" defaultValue={user.name} required minLength={2} maxLength={80} autoComplete="name" className={FIELD} />
      </label>
      <label className="block text-sm font-semibold">
        {t("common.phone")}
        <input
          name="phone"
          type="tel"
          defaultValue={user.phone ?? ""}
          maxLength={20}
          pattern="\+?[0-9\s\-\(\)]{6,20}"
          placeholder="+998 90 123 45 67"
          autoComplete="tel"
          className={FIELD}
        />
      </label>
      <label className="block text-sm font-semibold">
        Email
        <input value={user.email} disabled className={FIELD} />
      </label>
      <label className="block text-sm font-semibold">
        {t("auth.username")}
        <input value={`@${user.username}`} disabled className={FIELD} />
      </label>

      {error != null && <Alert>{details.length ? details.join("; ") : errorMessage(error, t)}</Alert>}
      {saved && <Alert tone="success">{t("profile.saved")}</Alert>}

      <Button type="submit" size="lg" className={cn("w-full sm:w-auto")} disabled={pending}>
        {pending ? t("common.saving") : t("common.save")}
      </Button>
    </form>
  );
}
