"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { AdPoster } from "@/components/ads/AdPoster";
import { StatusBadge } from "@/components/ads/StatusBadge";
import { AuthForm } from "@/components/auth/AuthForm";
import { ThemeSetting } from "@/components/theme/ThemeSetting";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useAuth } from "@/hooks/useAuth";
import { categoryLabel } from "@/lib/categoryStyle";
import { formatDate } from "@/lib/format";
import { listMyAdvertisements } from "@/services/advertisements.service";

/** Возврат после входа: только внутренний путь этого сайта (не //host и не внешний URL). */
const safeNext = (v: string | null) => (v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : null);

/** Личный кабинет: вход/регистрация или профиль + «Мои объявления» (GET /users/me/advertisements). */
export function ProfileView() {
  const { status, user, logout } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const next = safeNext(params.get("next"));
  useEffect(() => {
    if (status === "authenticated" && next) router.replace(next);
  }, [status, next, router]);
  const mine = useApiQuery(user ? `my-ads:${user._id}` : null, () => listMyAdvertisements());

  if (status === "loading") return <div className="h-64 animate-pulse rounded-card bg-ink-100" aria-busy="true" />;

  if (status === "anonymous" || !user) {
    return (
      <>
        <div className="mx-auto max-w-md rounded-card border border-ink-200 bg-surface p-5 shadow-card sm:p-8">
          <h1 className="mb-1 hidden text-xl font-extrabold tracking-tight sm:text-2xl lg:block">Профиль</h1>
          <p className="mb-5 text-sm text-ink-500">Войдите, чтобы размещать объявления и следить за модерацией.</p>
          <AuthForm initialMode={params.get("mode") === "register" ? "register" : "login"} />
        </div>
        <div className="mx-auto max-w-md">
          <ThemeSetting />
        </div>
      </>
    );
  }

  return (
    <>
      <div className="rounded-card border border-ink-200 bg-surface p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-brand-50 text-xl font-extrabold text-brand-700">
            {(user.name || user.username).slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-extrabold tracking-tight sm:text-2xl">{user.name}</h1>
            <p className="truncate text-sm text-ink-500">
              @{user.username} · {user.email}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void logout()}>
            <Icon name="login" size={16} className="rotate-180" /> Выйти
          </Button>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-ink-200 pt-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-ink-500">Репутация</dt>
            <dd className="text-lg font-extrabold">{user.reputationScore}</dd>
          </div>
          <div>
            <dt className="text-ink-500">Объявлений</dt>
            <dd className="text-lg font-extrabold">{mine.data?.meta?.total ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-ink-500">На TezElon с</dt>
            <dd className="font-bold">{formatDate(user.createdAt)}</dd>
          </div>
        </dl>
      </div>

      {user.role === "admin" && (
        <Link
          href="/admin"
          className="mt-4 flex items-center gap-3 rounded-card border border-brand-200 bg-brand-50 p-4 text-brand-700 transition-colors hover:border-brand-500"
        >
          <Icon name="shield" size={22} />
          <span className="min-w-0 flex-1">
            <span className="block font-extrabold">Панель администратора</span>
            <span className="block text-sm text-ink-700">Модерация объявлений и жалобы</span>
          </span>
          <span aria-hidden>→</span>
        </Link>
      )}

      <section className="mt-6">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold">Мои объявления</h2>
          <ButtonLink href="/publish" size="sm">
            <Icon name="plus" size={16} /> Разместить
          </ButtonLink>
        </div>
        {mine.loading && <div className="h-40 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}
        {mine.error != null && <ErrorState error={mine.error} onRetry={mine.reload} />}
        {mine.data && mine.data.items.length === 0 && (
          <EmptyState icon="paper" title="Объявлений пока нет" text="Выберите поверхность на карте и разместите первое объявление." />
        )}
        {mine.data && mine.data.items.length > 0 && (
          <ul className="divide-y divide-ink-200 overflow-hidden rounded-card border border-ink-200 bg-surface shadow-card">
            {mine.data.items.map((ad) => (
              <li key={ad._id}>
                <Link href={`/ads/${ad._id}`} className="flex items-center gap-3 p-3 hover:bg-ink-50 sm:gap-4">
                  <AdPoster ad={ad} className="h-16 w-20 shrink-0 rounded-control" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{ad.title}</span>
                    <span className="block truncate text-xs text-ink-500">
                      {categoryLabel(ad.category)} · {ad.location?.name ?? "—"} · {formatDate(ad.createdAt)}
                    </span>
                    {ad.status === "rejected" && ad.moderation?.reason && (
                      <span className="mt-0.5 block truncate text-xs text-danger-600">Причина: {ad.moderation.reason}</span>
                    )}
                  </span>
                  <StatusBadge status={ad.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ThemeSetting />
    </>
  );
}
