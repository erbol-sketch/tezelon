"use client";

import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/States";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/i18n";
import type { User } from "@/types/domain";

/** Раздел профиля только для вошедших; иначе — вход с возвратом на этот раздел (?next=). */
export function RequireAuth({ next, children }: { next: string; children: (user: User) => ReactNode }) {
  const { t } = useI18n();
  const { status, user } = useAuth();
  if (status === "loading") return <div className="h-64 animate-pulse rounded-card bg-ink-100" aria-busy="true" />;
  if (!user) {
    return (
      <EmptyState
        icon="user"
        title={t("auth.required")}
        text={t("auth.requiredText")}
        action={<ButtonLink href={`/profile?next=${encodeURIComponent(next)}`}>{t("auth.signIn")}</ButtonLink>}
      />
    );
  }
  return children(user);
}
