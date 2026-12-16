import { router } from "expo-router";
import { useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AdGrid } from "@/components/AdGrid";
import { EmptyState, T } from "@/components/ui";
import { useFavorites } from "@/hooks/useFavorites";

export default function FavoritesScreen() {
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
            <T v="h1">Избранное</T>
          </View>
        }
        empty={
          <EmptyState
            icon="heart-outline"
            title="Пока пусто"
            text="Нажмите на сердечко на карточке, чтобы сохранить объявление."
            action={{ title: "Смотреть объявления", onPress: () => router.navigate("/") }}
          />
        }
      />
    </View>
  );
}
