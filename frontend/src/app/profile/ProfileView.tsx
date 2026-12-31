"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { AuthForm } from "@/components/auth/AuthForm";
import { MenuGroup, MenuRow } from "@/components/profile/ProfileMenu";
import { SellerCard, SupportGroup } from "@/components/profile/SupportCards";
import { UserCard } from "@/components/profile/UserCard";
import { BalancePill, useMoney, useWallet } from "@/components/wallet/WalletParts";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/i18n";

/** Возврат после входа: только внутренний путь этого сайта (не //host и не внешний URL). */
const safeNext = (v: string | null) => (v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : null);

/** Профиль: вход/регистрация или карточка пользователя и меню разделов. */
export function ProfileView() {
  const { t } = useI18n();
  const { status, user, logout } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const next = safeNext(params.get("next"));
  const wallet = useWallet();
  const money = useMoney();
  useEffect(() => {
    if (status === "authenticated" && next) router.replace(next);
  }, [status, next, router]);

  if (status === "loading") return <div className="h-64 animate-pulse rounded-card bg-ink-100" aria-busy="true" />;

  if (status === "anonymous" || !user) {
    return (
      <div className="mx-auto max-w-md space-y-4">
        <div className="rounded-card border border-ink-200 bg-surface p-5 shadow-card sm:p-8">
          <p className="mb-5 text-sm text-ink-500">{t("profile.guestTextWeb")}</p>
          <AuthForm initialMode={params.get("mode") === "register" ? "register" : "login"} />
        </div>
        <MenuGroup>
          <MenuRow icon="sliders" label={t("settings.title")} hint={t("settings.hint")} href="/profile/settings" />
        </MenuGroup>
        <SupportGroup />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-6">
      <div className="space-y-4">
        <div className="flex justify-end">
          <BalancePill balance={wallet.data?.balance} from="/profile" />
        </div>
        <UserCard user={user} />
        <MenuGroup>
          <MenuRow icon="pencil" label={t("title.editProfile")} hint={t("profile.editHint")} href="/profile/edit" />
          <MenuRow icon="paper" label={t("profile.myAds")} hint={t("profile.myAdsHintWeb")} href="/profile/ads?status=active" />
          <MenuRow icon="wallet" label={t("wallet.title")} hint={wallet.data ? t("wallet.profileHint", { amount: money(wallet.data.balance) }) : undefined} href="/wallet" />
          <MenuRow icon="heart" label={t("nav.favorites")} href="/favorites" />
          <MenuRow icon="clock" label={t("profile.history")} hint={t("profile.historyHint")} href="/profile/ads" />
        </MenuGroup>
        <MenuGroup>
          <MenuRow icon="sliders" label={t("settings.title")} hint={t("settings.hint")} href="/profile/settings" />
          <MenuRow icon="lock" label={t("profile.security")} hint={t("profile.securityHint")} href="/profile/security" />
          {user.role === "admin" && <MenuRow icon="shield" label={t("admin.title")} hint={t("profile.adminHint")} href="/admin" />}
        </MenuGroup>
      </div>
      <div className="space-y-4">
        <SellerCard />
        <SupportGroup />
        <MenuGroup>
          <MenuRow icon="logout" label={t("profile.signOut")} danger onClick={() => void logout()} />
        </MenuGroup>
      </div>
    </div>
  );
}
