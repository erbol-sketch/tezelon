import { Onest_500Medium, Onest_600SemiBold, Onest_700Bold, Onest_800ExtraBold, useFonts } from "@expo-google-fonts/onest";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "@/hooks/useAuth";
import { FavoritesProvider } from "@/hooks/useFavorites";
import { useI18n } from "@/i18n";
import { loadPreferences } from "@/lib/preferences";
import { fonts, useTheme } from "@/theme";

SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  // Onest встроен в приложение: без загрузки из сети и без «прыжка» шрифта после старта
  const [loaded, error] = useFonts({ Onest_500Medium, Onest_600SemiBold, Onest_700Bold, Onest_800ExtraBold });

  // Сохранённые тема и язык читаются под заставкой: первый кадр сразу в нужном виде
  const [prefsReady, setPrefsReady] = useState(false);
  const ready = prefsReady && (loaded || !!error);

  useEffect(() => {
    loadPreferences().finally(() => setPrefsReady(true));
  }, []);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return null;

  return <App />;
}

function App() {
  const { t } = useI18n();
  const { colors, scheme } = useTheme();

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <FavoritesProvider>
          <StatusBar style={scheme === "dark" ? "light" : "dark"} />
          <Stack
            screenOptions={{
              headerTintColor: colors.ink900,
              headerStyle: { backgroundColor: colors.canvas },
              headerShadowVisible: false,
              headerTitleStyle: { fontFamily: fonts.bold, fontSize: 17 },
              headerBackButtonDisplayMode: "minimal",
              contentStyle: { backgroundColor: colors.canvas },
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="ads/[id]" options={{ title: t("title.ad") }} />
            <Stack.Screen name="notifications" options={{ title: t("notifications.title") }} />
            <Stack.Screen name="my-ads" options={{ title: t("profile.myAds") }} />
            <Stack.Screen name="profile-edit" options={{ title: t("title.editProfile") }} />
            <Stack.Screen name="settings" options={{ title: t("settings.titleSecurity") }} />
            <Stack.Screen name="admin/index" options={{ title: t("admin.title") }} />
            <Stack.Screen name="admin/moderation" options={{ title: t("admin.moderation") }} />
            <Stack.Screen name="admin/reports" options={{ title: t("admin.reports") }} />
            <Stack.Screen name="admin/locations" options={{ title: t("admin.locations") }} />
            <Stack.Screen name="admin/users" options={{ title: t("admin.users") }} />
            <Stack.Screen name="admin/broadcast" options={{ title: t("admin.broadcast") }} />
            <Stack.Screen name="admin/finance" options={{ title: t("admin.finance") }} />
            <Stack.Screen name="admin/transactions" options={{ title: t("admin.transactions") }} />
            <Stack.Screen name="admin/user/[id]" options={{ title: t("admin.userTitle") }} />
            <Stack.Screen name="wallet/index" options={{ title: t("wallet.title") }} />
            <Stack.Screen name="wallet/history" options={{ title: t("wallet.history") }} />
            <Stack.Screen name="wallet/tx/[id]" options={{ title: t("tx.details") }} />
            {/* Поверх экрана, с которого открыто (в том числе поверх публикации): «Назад» возвращает туда же */}
            <Stack.Screen name="wallet/top-up" options={{ title: t("topup.title"), presentation: "modal" }} />
            <Stack.Screen name="login" options={{ title: t("title.signIn"), presentation: "modal" }} />
            <Stack.Screen name="register" options={{ title: t("title.register"), presentation: "modal" }} />
            <Stack.Screen name="publish" options={{ headerShown: false, presentation: "fullScreenModal", gestureEnabled: false }} />
          </Stack>
        </FavoritesProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
