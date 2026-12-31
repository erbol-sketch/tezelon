import type { ReactElement } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { AdCard, type CardAd } from "@/components/AdCard";
import { useTheme } from "@/theme";

/** Сетка объявлений в две колонки (на планшетах — три). */
export function AdGrid({
  items,
  header,
  empty,
  refreshing,
  onRefresh,
  onEndReached,
  footer,
  columns = 2,
}: {
  items: CardAd[];
  header?: ReactElement;
  empty?: ReactElement;
  refreshing?: boolean;
  onRefresh?: () => void;
  onEndReached?: () => void;
  footer?: ReactElement | null;
  columns?: number;
}) {
  const { colors } = useTheme();
  return (
    <FlatList
      key={columns}
      data={items}
      keyExtractor={(a) => a._id}
      numColumns={columns}
      renderItem={({ item }) => (
        <View style={{ flex: 1 / columns, padding: 6 }}>
          <AdCard ad={item} />
        </View>
      )}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ListFooterComponent={footer ?? undefined}
      contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 24, flexGrow: 1 }}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.5}
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.brandFg} colors={[colors.brandFg]} progressBackgroundColor={colors.surface} /> : undefined}
    />
  );
}
