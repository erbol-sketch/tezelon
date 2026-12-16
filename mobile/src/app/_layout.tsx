import { Onest_500Medium, Onest_600SemiBold, Onest_700Bold, Onest_800ExtraBold, useFonts } from "@expo-google-fonts/onest";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "@/hooks/useAuth";
import { FavoritesProvider } from "@/hooks/useFavorites";
import { colors, fonts } from "@/theme";

SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  // Onest встроен в приложение: без загрузки из сети и без «прыжка» шрифта после старта
  const [loaded, error] = useFonts({ Onest_500Medium, Onest_600SemiBold, Onest_700Bold, Onest_800ExtraBold });

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync().catch(() => undefined);
  }, [loaded, error]);

  if (!loaded && !error) return null;

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <FavoritesProvider>
          <StatusBar style="dark" />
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
            <Stack.Screen name="ads/[id]" options={{ title: "Объявление" }} />
            <Stack.Screen name="notifications" options={{ title: "Уведомления" }} />
            <Stack.Screen name="my-ads" options={{ title: "Мои объявления" }} />
            <Stack.Screen name="profile-edit" options={{ title: "Редактирование профиля" }} />
            <Stack.Screen name="settings" options={{ title: "Настройки и безопасность" }} />
            <Stack.Screen name="admin/index" options={{ title: "Админ-панель" }} />
            <Stack.Screen name="admin/moderation" options={{ title: "Модерация" }} />
            <Stack.Screen name="admin/reports" options={{ title: "Жалобы" }} />
            <Stack.Screen name="admin/locations" options={{ title: "Поверхности" }} />
            <Stack.Screen name="admin/users" options={{ title: "Пользователи" }} />
            <Stack.Screen name="admin/broadcast" options={{ title: "Рассылка" }} />
            <Stack.Screen name="login" options={{ title: "Вход", presentation: "modal" }} />
            <Stack.Screen name="register" options={{ title: "Регистрация", presentation: "modal" }} />
            <Stack.Screen name="publish" options={{ headerShown: false, presentation: "fullScreenModal", gestureEnabled: false }} />
          </Stack>
        </FavoritesProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
