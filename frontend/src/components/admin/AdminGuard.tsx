"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/States";
import { useAuth } from "@/hooks/useAuth";

/**
 * Доступ к /admin/*: только role === "admin" (из /auth/me через useAuth).
 * Не вошёл — переход ко входу с возвратом обратно; обычный пользователь — «Нет доступа».
 * Дочерние компоненты (и их запросы к /admin API) не монтируются без прав; окончательно права проверяет backend.
 */
export function AdminGuard({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "anonymous") router.replace(`/profile?next=${encodeURIComponent(window.location.pathname)}`);
  }, [status, router]);

  if (status === "anonymous") return <p className="py-10 text-center text-sm text-ink-500">Перенаправляем на страницу входа…</p>;
  if (status === "loading" || !user) return <div className="h-64 animate-pulse rounded-card bg-ink-100" aria-busy="true" aria-label="Проверка доступа" />;
  if (user.role !== "admin") {
    return (
      <EmptyState
        icon="shield"
        title="Нет доступа"
        text="Этот раздел доступен только администраторам TezElon."
        action={<ButtonLink href="/">На главную</ButtonLink>}
      />
    );
  }
  return <>{children}</>;
}
