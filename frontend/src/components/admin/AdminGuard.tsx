"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/States";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/i18n";

/**
 * Доступ к /admin/*: только role === "admin" (из /auth/me через useAuth).
 * Не вошёл — переход ко входу с возвратом обратно; обычный пользователь — «Нет доступа».
 * Дочерние компоненты (и их запросы к /admin API) не монтируются без прав; окончательно права проверяет backend.
 */
export function AdminGuard({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { status, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "anonymous") router.replace(`/profile?next=${encodeURIComponent(window.location.pathname)}`);
  }, [status, router]);

  if (status === "anonymous") return <p className="py-10 text-center text-sm text-ink-500">{t("admin.redirecting")}</p>;
  if (status === "loading" || !user) return <div className="h-64 animate-pulse rounded-card bg-ink-100" aria-busy="true" aria-label={t("admin.checking")} />;
  if (user.role !== "admin") {
    return (
      <EmptyState
        icon="shield"
        title={t("admin.noAccess")}
        text={t("admin.noAccessText")}
        action={<ButtonLink href="/">{t("common.toHome")}</ButtonLink>}
      />
    );
  }
  return <>{children}</>;
}
