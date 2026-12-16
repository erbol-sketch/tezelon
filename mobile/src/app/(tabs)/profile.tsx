import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Alert, Linking, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getMe } from "@/api/services";
import { Button, Card, EmptyState, MenuRow, T } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { useUnreadCount } from "@/hooks/useUnreadCount";
import { SUPPORT_PHONE, SUPPORT_PHONE_LABEL, SUPPORT_TELEGRAM } from "@/lib/config";
import { colors, fonts } from "@/theme";

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { status, user, logout, updateUser } = useAuth();

  // Приложение запустили без сети — профиль и роль догружаются при открытии вкладки
  const missing = status === "authenticated" && !user;
  useFocusEffect(
    useCallback(() => {
      if (!missing) return;
      let active = true;
      getMe()
        .then((me) => active && updateUser(me))
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, [missing, updateUser]),
  );

  const unread = useUnreadCount();

  const support = (
    <Card style={{ padding: 0, overflow: "hidden" }}>
      <MenuRow icon="call-outline" title="Поддержка" hint={SUPPORT_PHONE_LABEL} onPress={() => Linking.openURL(`tel:${SUPPORT_PHONE}`)} />
      <View style={styles.sep} />
      <MenuRow icon="paper-plane-outline" title="Telegram" hint="@tezellon" onPress={() => Linking.openURL(SUPPORT_TELEGRAM)} />
    </Card>
  );

  if (status !== "authenticated") {
    return (
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 8, gap: 16, flexGrow: 1 }}>
        <T v="h1">Профиль</T>
        <Card>
          <EmptyState
            icon="person-circle-outline"
            title="Войдите в аккаунт"
            text="Чтобы размещать объявления, получать уведомления и управлять своими объявлениями."
          />
          <View style={{ gap: 10 }}>
            <Button title="Войти" onPress={() => router.push("/login")} />
            <Button title="Создать аккаунт" variant="secondary" onPress={() => router.push("/register")} />
          </View>
        </Card>
        {support}
      </ScrollView>
    );
  }

  const confirmLogout = () =>
    Alert.alert("Выйти из аккаунта?", "Вы выйдете на всех устройствах.", [
      { text: "Отмена", style: "cancel" },
      { text: "Выйти", style: "destructive", onPress: () => logout() },
    ]);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 8, gap: 16 }}>
      <T v="h1">Профиль</T>
      <Card style={styles.userCard}>
        <View style={styles.avatar}>
          <T style={styles.avatarText}>{(user?.name ?? "?").trim().charAt(0).toUpperCase()}</T>
        </View>
        <View style={{ flex: 1 }}>
          <T v="h2" numberOfLines={1}>
            {user?.name ?? "Профиль"}
          </T>
          <T v="caption" numberOfLines={1}>
            @{user?.username}
            {user?.phone ? ` · ${user.phone}` : ""}
          </T>
        </View>
        <Ionicons name="create-outline" size={22} color={colors.brand600} onPress={() => router.push("/profile-edit")} accessibilityLabel="Редактировать профиль" />
      </Card>

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <MenuRow icon="albums-outline" title="Мои объявления" hint="Статусы и модерация" onPress={() => router.push("/my-ads")} />
        <View style={styles.sep} />
        <MenuRow
          icon="notifications-outline"
          title="Уведомления"
          hint={unread ? `Непрочитанных: ${unread}` : "Новых нет"}
          onPress={() => router.push("/notifications")}
        />
        <View style={styles.sep} />
        <MenuRow icon="person-outline" title="Редактировать профиль" onPress={() => router.push("/profile-edit")} />
        <View style={styles.sep} />
        <MenuRow icon="shield-checkmark-outline" title="Настройки и безопасность" hint="Пароль, разрешения" onPress={() => router.push("/settings")} />
      </Card>

      {user?.role === "admin" && (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <MenuRow icon="construct-outline" title="Админ-панель" hint="Модерация, жалобы, пользователи" onPress={() => router.push("/admin")} />
        </Card>
      )}

      {support}

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <MenuRow icon="log-out-outline" title="Выйти" danger onPress={confirmLogout} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  userCard: { flexDirection: "row", alignItems: "center", gap: 14 },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.brand600, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#fff", fontFamily: fonts.extrabold, fontSize: 22, lineHeight: 26 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.ink100, marginLeft: 66 },
});
