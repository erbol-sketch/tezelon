"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { AuthForm } from "@/components/auth/AuthForm";
import { MenuGroup, MenuRow } from "@/components/profile/ProfileMenu";
import { SellerCard, SupportGroup } from "@/components/profile/SupportCards";
import { UserCard } from "@/components/profile/UserCard";
import { useAuth } from "@/hooks/useAuth";

/** Возврат после входа: только внутренний путь этого сайта (не //host и не внешний URL). */
const safeNext = (v: string | null) => (v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : null);

/** Профиль: вход/регистрация или карточка пользователя и меню разделов. */
export function ProfileView() {
  const { status, user, logout } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const next = safeNext(params.get("next"));
  useEffect(() => {
    if (status === "authenticated" && next) router.replace(next);
  }, [status, next, router]);

  if (status === "loading") return <div className="h-64 animate-pulse rounded-card bg-ink-100" aria-busy="true" />;

  if (status === "anonymous" || !user) {
    return (
      <div className="mx-auto max-w-md space-y-4">
        <div className="rounded-card border border-ink-200 bg-surface p-5 shadow-card sm:p-8">
          <p className="mb-5 text-sm text-ink-500">Войдите, чтобы размещать объявления и следить за модерацией.</p>
          <AuthForm initialMode={params.get("mode") === "register" ? "register" : "login"} />
        </div>
        <MenuGroup>
          <MenuRow icon="sliders" label="Настройки" hint="Тема оформления" href="/profile/settings" />
        </MenuGroup>
        <SupportGroup />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-6">
      <div className="space-y-4">
        <UserCard user={user} />
        <MenuGroup>
          <MenuRow icon="pencil" label="Редактировать профиль" hint="Имя и телефон" href="/profile/edit" />
          <MenuRow icon="paper" label="Мои объявления" hint="Опубликованные сейчас" href="/profile/ads?status=active" />
          <MenuRow icon="heart" label="Избранное" href="/favorites" />
          <MenuRow icon="clock" label="История публикаций" hint="Все объявления и статусы модерации" href="/profile/ads" />
        </MenuGroup>
        <MenuGroup>
          <MenuRow icon="sliders" label="Настройки" hint="Тема оформления" href="/profile/settings" />
          <MenuRow icon="lock" label="Безопасность и устройства" hint="Пароль и выход со всех устройств" href="/profile/security" />
          {user.role === "admin" && <MenuRow icon="shield" label="Панель администратора" hint="Модерация и жалобы" href="/admin" />}
        </MenuGroup>
      </div>
      <div className="space-y-4">
        <SellerCard />
        <SupportGroup />
        <MenuGroup>
          <MenuRow icon="logout" label="Выйти" danger onClick={() => void logout()} />
        </MenuGroup>
      </div>
    </div>
  );
}
