import { router } from "expo-router";
import type { ReactNode } from "react";
import { getMe } from "@/api/services";
import { EmptyState, ErrorState, Loading } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@/hooks/useQuery";

/**
 * Доступ к экрану администратора. Им обёрнут каждый экран app/admin/*, включая открытые по прямой ссылке.
 * Роль при открытии заново запрашивается у backend (/auth/me); до подтверждения содержимое экрана
 * не монтируется и запросы к /admin не отправляются. Каждый запрос к /admin backend проверяет сам.
 */
export function AdminGuard({ children }: { children: ReactNode }) {
  const { status, user, updateUser } = useAuth();
  const denied = !!user && user.role !== "admin";
  const me = useQuery(status === "authenticated" && !denied ? "admin:me" : null, async () => {
    const fresh = await getMe();
    updateUser(fresh);
    return fresh;
  });

  if (status === "loading") return <Loading />;
  if (status === "guest") {
    return <EmptyState icon="lock-closed-outline" title="Войдите в аккаунт" action={{ title: "Войти", onPress: () => router.push("/login") }} />;
  }
  if (denied) {
    return (
      <EmptyState
        icon="shield-outline"
        title="Нет доступа"
        text="Этот раздел доступен только администраторам TezElon."
        action={{ title: "На главную", onPress: () => router.replace("/(tabs)") }}
      />
    );
  }
  if (me.error && !me.data) return <ErrorState error={me.error} onRetry={me.refetch} />;
  // me.data мог остаться от прошлого входа — сверяем с текущим пользователем
  if (!user || me.data?._id !== user._id) return <Loading label="Проверяем доступ…" />;
  return <>{children}</>;
}
