"use client";

import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/i18n";

export function HeaderAuth() {
  const { t } = useI18n();
  const { status, user } = useAuth();

  if (status === "authenticated" && user) {
    return (
      <>
        {/* Только администраторам (role из /auth/me); доступ к разделу дополнительно проверяют AdminGuard и backend */}
        {user.role === "admin" && (
          <ButtonLink href="/admin" variant="ghost" size="sm" className="md:h-10" aria-label={t("admin.title")}>
            <Icon name="shield" size={18} className="text-brand-700" />
            <span className="hidden sm:inline">{t("admin.short")}</span>
          </ButtonLink>
        )}
        <ButtonLink href="/profile" variant="ghost" size="sm" className="h-10 rounded-full px-0.5 sm:pr-3" aria-label={t("nav.profile")}>
        <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-600 text-base font-bold text-white">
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
        <Icon name="login" size={18} /> {t("auth.signIn")}
      </ButtonLink>
      <ButtonLink href="/profile?mode=register" variant="outline" size="sm" className="max-sm:hidden md:h-10">
        {t("title.register")}
      </ButtonLink>
    </>
  );
}
