import { Ionicons } from "@expo/vector-icons";
import { router, Tabs } from "expo-router";
import { type ColorValue, StyleSheet, View } from "react-native";
import { TabButton } from "@/components/TabButton";
import type { IconName } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/i18n";
import { fonts, themed, useTheme } from "@/theme";

const icon = (name: IconName, active: IconName) => {
  const TabIcon = ({ color, focused }: { color: ColorValue; focused: boolean }) => <Ionicons name={focused ? active : name} size={24} color={color as string} />;
  return TabIcon;
};

/** Нижняя навигация: пять пунктов, «Разместить» по центру открывает полноэкранный процесс публикации. */
export default function TabsLayout() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
  const { status } = useAuth();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brandFg,
        tabBarInactiveTintColor: colors.ink500,
        tabBarLabelPosition: "below-icon",
        tabBarButton: (props) => <TabButton {...props} />,
        tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 11 },
        tabBarStyle: { backgroundColor: colors.canvas, borderTopWidth: 0, elevation: 0 },
        sceneStyle: { backgroundColor: colors.canvas },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t("nav.home"), tabBarIcon: icon("home-outline", "home") }} />
      <Tabs.Screen name="map" options={{ title: t("nav.map"), tabBarIcon: icon("map-outline", "map") }} />
      <Tabs.Screen
        name="create"
        options={{
          title: t("nav.create"),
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
      <Tabs.Screen name="favorites" options={{ title: t("nav.favorites"), tabBarIcon: icon("heart-outline", "heart") }} />
      <Tabs.Screen name="profile" options={{ title: t("nav.profile"), tabBarIcon: icon("person-outline", "person") }} />
    </Tabs>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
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
  }),
);
