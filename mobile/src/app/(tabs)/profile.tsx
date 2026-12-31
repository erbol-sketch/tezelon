import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Alert, Linking, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getMe } from "@/api/services";
import { Button, Card, EmptyState, MenuRow, T } from "@/components/ui";
import { BalancePill, useMoney } from "@/components/wallet";
import { useAuth } from "@/hooks/useAuth";
import { useUnreadCount } from "@/hooks/useUnreadCount";
import { useWallet } from "@/hooks/useWallet";
import { useI18n } from "@/i18n";
import { SUPPORT_PHONE, SUPPORT_PHONE_LABEL, SUPPORT_TELEGRAM } from "@/lib/config";
import { fonts, themed, useTheme } from "@/theme";

export default function ProfileScreen() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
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
  const wallet = useWallet();
  const money = useMoney();

  const support = (
    <Card style={{ padding: 0, overflow: "hidden" }}>
      <MenuRow icon="call-outline" title={t("profile.support")} hint={SUPPORT_PHONE_LABEL} onPress={() => Linking.openURL(`tel:${SUPPORT_PHONE}`)} />
      <View style={styles.sep} />
      <MenuRow icon="paper-plane-outline" title="Telegram" hint="@tezellon" onPress={() => Linking.openURL(SUPPORT_TELEGRAM)} />
    </Card>
  );

  if (status !== "authenticated") {
    return (
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 8, gap: 16, flexGrow: 1 }}>
        <T v="h1">{t("nav.profile")}</T>
        <Card>
          <EmptyState
            icon="person-circle-outline"
            title={t("auth.signInTitle")}
            text={t("profile.guestText")}
          />
          <View style={{ gap: 10 }}>
            <Button title={t("auth.signIn")} onPress={() => router.push("/login")} />
            <Button title={t("auth.createAccount")} variant="secondary" onPress={() => router.push("/register")} />
          </View>
        </Card>
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <MenuRow icon="settings-outline" title={t("settings.title")} hint={t("settings.hint")} onPress={() => router.push("/settings")} />
        </Card>
        {support}
      </ScrollView>
    );
  }

  const confirmLogout = () =>
    Alert.alert(t("profile.signOutTitle"), t("profile.signOutText"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("profile.signOut"), style: "destructive", onPress: () => logout() },
    ]);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 8, gap: 16 }}>
      <View style={styles.titleRow}>
        <T v="h1">{t("nav.profile")}</T>
        <BalancePill balance={wallet.data?.balance} />
      </View>
      <Card style={styles.userCard}>
        <View style={styles.avatar}>
          <T style={styles.avatarText}>{(user?.name ?? "?").trim().charAt(0).toUpperCase()}</T>
        </View>
        <View style={{ flex: 1 }}>
          <T v="h2" numberOfLines={1}>
            {user?.name ?? t("nav.profile")}
          </T>
          <T v="caption" numberOfLines={1}>
            @{user?.username}
            {user?.phone ? ` · ${user.phone}` : ""}
          </T>
        </View>
        <Ionicons name="create-outline" size={22} color={colors.brandFg} onPress={() => router.push("/profile-edit")} accessibilityLabel={t("title.editProfile")} />
      </Card>

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <MenuRow icon="albums-outline" title={t("profile.myAds")} hint={t("profile.myAdsHint")} onPress={() => router.push("/my-ads")} />
        <View style={styles.sep} />
        <MenuRow icon="wallet-outline" title={t("wallet.title")} hint={wallet.data ? t("wallet.profileHint", { amount: money(wallet.data.balance) }) : undefined} onPress={() => router.push("/wallet")} />
        <View style={styles.sep} />
        <MenuRow
          icon="notifications-outline"
          title={t("notifications.title")}
          hint={unread ? t("profile.unread", { n: unread }) : t("profile.noUnread")}
          onPress={() => router.push("/notifications")}
        />
        <View style={styles.sep} />
        <MenuRow icon="person-outline" title={t("title.editProfile")} onPress={() => router.push("/profile-edit")} />
        <View style={styles.sep} />
        <MenuRow icon="shield-checkmark-outline" title={t("settings.titleSecurity")} hint={t("settings.hintSecurity")} onPress={() => router.push("/settings")} />
      </Card>

      {user?.role === "admin" && (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <MenuRow icon="construct-outline" title={t("admin.title")} hint={t("profile.adminHint")} onPress={() => router.push("/admin")} />
        </Card>
      )}

      {support}

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <MenuRow icon="log-out-outline" title={t("profile.signOut")} danger onPress={confirmLogout} />
      </Card>
    </ScrollView>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    userCard: { flexDirection: "row", alignItems: "center", gap: 14 },
    titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
    avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.brand600, alignItems: "center", justifyContent: "center" },
    avatarText: { color: "#fff", fontFamily: fonts.extrabold, fontSize: 22, lineHeight: 26 },
    sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.ink100, marginLeft: 66 },
  }),
);
