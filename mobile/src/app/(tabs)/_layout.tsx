import { Ionicons } from "@expo/vector-icons";
import { router, Tabs } from "expo-router";
import { type ColorValue, StyleSheet, View } from "react-native";
import { TabButton } from "@/components/TabButton";
import type { IconName } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { colors, fonts } from "@/theme";

const icon = (name: IconName, active: IconName) => {
  const TabIcon = ({ color, focused }: { color: ColorValue; focused: boolean }) => <Ionicons name={focused ? active : name} size={24} color={color as string} />;
  return TabIcon;
};

/** Нижняя навигация: пять пунктов, «Разместить» по центру открывает полноэкранный процесс публикации. */
export default function TabsLayout() {
  const { status } = useAuth();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brand600,
        tabBarInactiveTintColor: colors.ink500,
        tabBarLabelPosition: "below-icon",
        tabBarButton: (props) => <TabButton {...props} />,
        tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 11 },
        tabBarStyle: { backgroundColor: colors.canvas, borderTopWidth: 0, elevation: 0 },
        sceneStyle: { backgroundColor: colors.canvas },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Главная", tabBarIcon: icon("home-outline", "home") }} />
      <Tabs.Screen name="map" options={{ title: "Карта", tabBarIcon: icon("map-outline", "map") }} />
      <Tabs.Screen
        name="create"
        options={{
          title: "Разместить",
          tabBarIcon: () => (
            <View style={styles.fab}>
              <Ionicons name="add" size={28} color="#fff" />
            </View>
          ),
          tabBarButton: (props) => <TabButton {...props} highlight={false} />,
          tabBarActiveTintColor: colors.ink500,
        }}
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
            router.push(status === "authenticated" ? "/publish" : "/login");
          },
        }}
      />
      <Tabs.Screen name="favorites" options={{ title: "Избранное", tabBarIcon: icon("heart-outline", "heart") }} />
      <Tabs.Screen name="profile" options={{ title: "Профиль", tabBarIcon: icon("person-outline", "person") }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  fab: {
    width: 46,
    height: 46,
    borderRadius: 23,
    marginTop: -12,
    backgroundColor: colors.brand600,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.brand600,
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
});
