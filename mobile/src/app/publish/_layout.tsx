import { Ionicons } from "@expo/vector-icons";
import { router, Stack } from "expo-router";
import { Pressable } from "react-native";
import { PublishProvider } from "@/features/publish/PublishContext";
import { colors, fonts } from "@/theme";

const close = () => (router.canDismiss() ? router.dismissAll() : router.replace("/"));

/** Процесс публикации: объявление → AR-размещение → модерация. */
export default function PublishLayout() {
  return (
    <PublishProvider>
      <Stack
        screenOptions={{
          headerTintColor: colors.ink900,
          headerStyle: { backgroundColor: colors.canvas },
          headerShadowVisible: false,
          headerTitleStyle: { fontFamily: fonts.bold, fontSize: 17 },
          headerBackButtonDisplayMode: "minimal",
          contentStyle: { backgroundColor: colors.canvas },
          headerRight: () => (
            <Pressable accessibilityLabel="Закрыть" hitSlop={10} onPress={close}>
              <Ionicons name="close" size={26} color={colors.ink900} />
            </Pressable>
          ),
        }}
      >
        <Stack.Screen name="index" options={{ title: "Новое объявление" }} />
        <Stack.Screen name="ar" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="done" options={{ title: "Готово", headerBackVisible: false, gestureEnabled: false }} />
      </Stack>
    </PublishProvider>
  );
}
