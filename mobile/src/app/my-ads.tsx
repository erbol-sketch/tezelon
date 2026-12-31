import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ScrollView, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { listMyAdvertisements } from "@/api/services";
import { AdGrid } from "@/components/AdGrid";
import { EmptyState, ErrorState, Loading, T } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@/hooks/useQuery";
import { type MessageKey, useI18n } from "@/i18n";
import { fonts, radius, themed } from "@/theme";
import type { AdStatus } from "@/types/domain";

const FILTERS: { key: AdStatus | ""; label: MessageKey }[] = [
  { key: "", label: "common.all" },
  { key: "active", label: "myAds.active" },
  { key: "pending", label: "adStatus.pending" },
  { key: "rejected", label: "myAds.rejected" },
  { key: "expired", label: "myAds.expired" },
];

export default function MyAdsScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { status } = useAuth();
  const { width } = useWindowDimensions();
  const [filter, setFilter] = useState<AdStatus | "">("");
  const q = useQuery(status === "authenticated" ? `my:${filter}` : null, () => listMyAdvertisements(1, filter || undefined));

  // После публикации возвращаемся сюда — обновляем список
  const seen = useRef(false);
  const { refetch } = q;
  useFocusEffect(
    useCallback(() => {
      if (seen.current) refetch();
      seen.current = true;
    }, [refetch]),
  );

  if (status !== "authenticated") return <EmptyState icon="person-outline" title={t("auth.signInTitle")} />;

  return (
    <View style={{ flex: 1 }}>
      <AdGrid
        items={q.data?.items ?? []}
        columns={width >= 700 ? 3 : 2}
        refreshing={q.refreshing}
        onRefresh={q.refetch}
        header={
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, padding: 6, paddingBottom: 10 }}>
            {FILTERS.map((f) => (
              <Pressable key={f.key || "all"} onPress={() => setFilter(f.key)} style={[styles.chip, filter === f.key && styles.chipOn]}>
                <T style={[styles.chipText, filter === f.key && { color: "#fff" }]}>{t(f.label)}</T>
              </Pressable>
            ))}
          </ScrollView>
        }
        empty={
          q.loading ? (
            <Loading />
          ) : q.error ? (
            <ErrorState error={q.error} onRetry={q.refetch} />
          ) : (
            <EmptyState icon="albums-outline" title={t("myAds.none")} text={t("myAds.noneText")} />
          )
        }
      />
    </View>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    chip: { paddingHorizontal: 14, height: 36, borderRadius: radius.full, borderWidth: 1, borderColor: colors.ink100, backgroundColor: colors.surface, justifyContent: "center" },
    chipOn: { backgroundColor: colors.brand600, borderColor: colors.brand600 },
    chipText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink700 },
  }),
);
