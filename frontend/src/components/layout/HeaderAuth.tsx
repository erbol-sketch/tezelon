"use client";

import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { useAuth } from "@/hooks/useAuth";

export function HeaderAuth() {
  const { status, user } = useAuth();

  if (status === "authenticated" && user) {
    return (
      <>
        {/* Только администраторам (role из /auth/me); доступ к разделу дополнительно проверяют AdminGuard и backend */}
        {user.role === "admin" && (
          <ButtonLink href="/admin" variant="ghost" size="sm" className="md:h-10" aria-label="Администрирование">
            <Icon name="shield" size={18} className="text-brand-700" />
            <span className="hidden sm:inline">Админ</span>
          </ButtonLink>
        )}
        <ButtonLink href="/profile" variant="ghost" size="sm" className="md:h-10">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-brand-50 text-xs font-extrabold text-brand-700">
          {(user.name || user.username).slice(0, 1).toUpperCase()}
        </span>
        <span className="hidden max-w-32 truncate sm:inline">{user.name || user.username}</span>
        </ButtonLink>
      </>
    );
  }

  return (
    <>
      <ButtonLink href="/profile" variant="ghost" size="sm" className="md:h-10" aria-disabled={status === "loading"}>
        <Icon name="login" size={18} /> Войти
      </ButtonLink>
      <ButtonLink href="/profile?mode=register" variant="outline" size="sm" className="max-sm:hidden md:h-10">
        Регистрация
      </ButtonLink>
    </>
  );
}
