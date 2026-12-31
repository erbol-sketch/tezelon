import { Ionicons } from "@expo/vector-icons";
import type { ReactElement, ReactNode } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FormMessage } from "@/components/Form";
import { Button, EmptyState, ErrorState, type IconName, Loading, T } from "@/components/ui";
import type { PagedQuery } from "@/hooks/usePagedQuery";
import { errorMessage, useI18n } from "@/i18n";
import { type Colors, fonts, radius, themed, useTheme } from "@/theme";

interface ListProps<T> {
  query: PagedQuery<T>;
  renderItem: (item: T) => ReactElement;
  header?: ReactElement;
  /** Сообщение об успешном действии */
  flash: string | null;
  empty: { icon: IconName; title: string; text?: string };
}

/** Список раздела: загрузка, ошибка, пустое состояние, обновление жестом и страницы. */
export function AdminList<T extends { _id: string }>({ query: q, renderItem, header, flash, empty }: ListProps<T>) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <FlatList
      data={q.items}
      keyExtractor={(i) => i._id}
      renderItem={({ item }) => renderItem(item)}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1, paddingBottom: insets.bottom + 24 }}
      refreshControl={<RefreshControl refreshing={q.refreshing} onRefresh={q.refetch} tintColor={colors.brandFg} colors={[colors.brandFg]} progressBackgroundColor={colors.surface} />}
      ListHeaderComponent={
        <View style={{ gap: 12 }}>
          <FormMessage text={flash} tone="success" />
          {header}
          {q.loaded && q.error ? <FormMessage text={t("admin.refreshFailed", { error: errorMessage(q.error, t, "admin") })} /> : null}
          {q.loaded && q.total ? <T v="caption">{t("common.total", { n: q.total })}</T> : null}
        </View>
      }
      ListEmptyComponent={q.loaded ? <EmptyState {...empty} /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : <Loading />}
      ListFooterComponent={
        q.totalPages > 1 ? (
          <View style={styles.pager}>
            <Button title={t("common.back")} variant="secondary" disabled={q.page <= 1} onPress={() => q.setPage(q.page - 1)} />
            <T v="label">
              {t("common.pageOf", { page: q.page, total: q.totalPages })}
            </T>
            <Button title={t("common.next")} variant="secondary" disabled={q.page >= q.totalPages} onPress={() => q.setPage(q.page + 1)} />
          </View>
        ) : undefined
      }
    />
  );
}

const tones = (colors: Colors) => ({
  brand: { bg: colors.brand50, fg: colors.brand700 },
  neutral: { bg: colors.ink100, fg: colors.ink700 },
  warning: { bg: colors.warning50, fg: colors.warning600 },
  danger: { bg: colors.danger50, fg: colors.danger600 },
});

export function Badge({ text, tone = "neutral" }: { text: string; tone?: keyof ReturnType<typeof tones> }) {
  const styles = useStyles();
  const { bg, fg } = tones(useTheme().colors)[tone];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <T v="label" style={{ color: fg, fontSize: 12 }}>
        {text}
      </T>
    </View>
  );
}

interface ChipsProps<V extends string> {
  value: V;
  options: { value: V; label: string }[];
  onChange: (v: V) => void;
  /** Переносить на новую строку вместо прокрутки */
  wrap?: boolean;
}

/** Фильтр или выбор одного варианта. */
export function Chips<V extends string>({ value, options, onChange, wrap }: ChipsProps<V>) {
  const styles = useStyles();
  const chips = options.map((o) => {
    const active = o.value === value;
    return (
      <Pressable key={o.value || "all"} accessibilityRole="radio" accessibilityState={{ checked: active }} onPress={() => onChange(o.value)} style={[styles.chip, active && styles.chipOn]}>
        <T style={[styles.chipText, active && { color: "#fff" }]}>{o.label}</T>
      </Pressable>
    );
  });
  if (wrap) return <View style={[parts.row, { gap: 8 }]}>{chips}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
      {chips}
    </ScrollView>
  );
}

export function Info({ label, children }: { label: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <T v="caption" style={{ width: 96 }}>
        {label}
      </T>
      <T v="caption" selectable style={{ flex: 1, color: colors.ink900 }}>
        {children}
      </T>
    </View>
  );
}

export function Toggle({ title, value, onChange }: { title: string; value: boolean; onChange: (v: boolean) => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.toggle}>
      <T style={{ flex: 1 }}>{title}</T>
      <Switch accessibilityLabel={title} value={value} onValueChange={onChange} trackColor={{ true: colors.brand600, false: colors.ink300 }} thumbColor="#fff" />
    </View>
  );
}

export function Warning({ text }: { text: string }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.warning}>
      <Ionicons name="warning" size={22} color={colors.warning600} />
      <T style={{ flex: 1, fontFamily: fonts.semibold }}>{text}</T>
    </View>
  );
}

export const parts = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  actions: { flexDirection: "row", gap: 10 },
  grow: { flex: 1, paddingHorizontal: 8 },
  area: { minHeight: 96, paddingTop: 12, textAlignVertical: "top" },
});

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    pager: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
    badge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
    chip: { paddingHorizontal: 14, height: 36, borderRadius: radius.full, borderWidth: 1, borderColor: colors.ink100, backgroundColor: colors.surface, justifyContent: "center" },
    chipOn: { backgroundColor: colors.brand600, borderColor: colors.brand600 },
    chipText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink700 },
    toggle: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
    warning: { flexDirection: "row", gap: 10, backgroundColor: colors.warning50, borderRadius: radius.md, padding: 12 },
  }),
);
