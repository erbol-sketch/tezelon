import { router } from "expo-router";
import { useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AdGrid } from "@/components/AdGrid";
import { EmptyState, T } from "@/components/ui";
import { useFavorites } from "@/hooks/useFavorites";
import { useI18n } from "@/i18n";

export default function FavoritesScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { items } = useFavorites();

  return (
    <View style={{ flex: 1 }}>
      <AdGrid
        items={items}
        columns={width >= 700 ? 3 : 2}
        header={
          <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 6, paddingBottom: 8 }}>
            <T v="h1">{t("nav.favorites")}</T>
          </View>
        }
        empty={
          <EmptyState
            icon="heart-outline"
            title={t("favorites.empty")}
            text={t("favorites.emptyText")}
            action={{ title: t("favorites.browse"), onPress: () => router.navigate("/") }}
          />
        }
      />
    </View>
  );
}
