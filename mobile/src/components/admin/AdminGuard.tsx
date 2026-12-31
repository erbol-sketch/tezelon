import { router } from "expo-router";
import type { ReactNode } from "react";
import { getMe } from "@/api/services";
import { EmptyState, ErrorState, Loading } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@/hooks/useQuery";
import { useI18n } from "@/i18n";

/**
 * Доступ к экрану администратора. Им обёрнут каждый экран app/admin/*, включая открытые по прямой ссылке.
 * Роль при открытии заново запрашивается у backend (/auth/me); до подтверждения содержимое экрана
 * не монтируется и запросы к /admin не отправляются. Каждый запрос к /admin backend проверяет сам.
 */
export function AdminGuard({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { status, user, updateUser } = useAuth();
  const denied = !!user && user.role !== "admin";
  const me = useQuery(status === "authenticated" && !denied ? "admin:me" : null, async () => {
    const fresh = await getMe();
    updateUser(fresh);
    return fresh;
  });

  if (status === "loading") return <Loading />;
  if (status === "guest") {
    return <EmptyState icon="lock-closed-outline" title={t("auth.signInTitle")} action={{ title: t("auth.signIn"), onPress: () => router.push("/login") }} />;
  }
  if (denied) {
    return (
      <EmptyState
        icon="shield-outline"
        title={t("admin.noAccess")}
        text={t("admin.noAccessText")}
        action={{ title: t("common.toHome"), onPress: () => router.replace("/(tabs)") }}
      />
    );
  }
  if (me.error && !me.data) return <ErrorState error={me.error} onRetry={me.refetch} />;
  // me.data мог остаться от прошлого входа — сверяем с текущим пользователем
  if (!user || me.data?._id !== user._id) return <Loading label={t("admin.checking")} />;
  return <>{children}</>;
}
