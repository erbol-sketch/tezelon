import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getCategories } from "@/api/services";
import { Button, type IconName, T } from "@/components/ui";
import { useQuery } from "@/hooks/useQuery";
import { categoryIcon, categoryLabel } from "@/lib/category";
import { colors, fonts, radius } from "@/theme";

/** Компактный выбор категории со списком из GET /categories. Пустая строка — все категории. */
export function CategorySelect({ value, onChange, style }: { value: string; onChange: (categoryId: string) => void; style?: StyleProp<ViewStyle> }) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const categories = useQuery("categories", () => getCategories());
  const selected = categories.data?.find((c) => c._id === value);
  const label = selected ? categoryLabel(selected) : "Категории";

  const show = () => {
    if (categories.error) categories.refetch();
    setOpen(true);
  };
  const choose = (id: string) => {
    setOpen(false);
    if (id !== value) onChange(id);
  };

  const option = (id: string, title: string, icon: IconName) => {
    const active = id === value;
    return (
      <Pressable
        key={id || "all"}
        accessibilityRole="radio"
        accessibilityState={{ checked: active }}
        onPress={() => choose(id)}
        style={({ pressed }) => [styles.option, (active || pressed) && { backgroundColor: colors.brand50 }]}
      >
        <Ionicons name={icon} size={20} color={colors.brand600} />
        <T numberOfLines={1} style={[styles.optionText, active && { color: colors.brand700 }]}>
          {title}
        </T>
        {active && <Ionicons name="checkmark" size={20} color={colors.brand600} />}
      </Pressable>
    );
  };

  return (
    <View style={[styles.control, style]}>
      <Pressable accessibilityRole="button" accessibilityLabel={selected ? `Категория: ${label}` : "Выбрать категорию"} onPress={show} style={styles.trigger}>
        <T numberOfLines={1} style={[styles.triggerText, selected && { color: colors.brand700 }]}>
          {label}
        </T>
        {!value && <Ionicons name="chevron-down" size={16} color={colors.ink500} />}
      </Pressable>
      {!!value && (
        <Pressable accessibilityRole="button" accessibilityLabel="Сбросить категорию" hitSlop={{ top: 10, bottom: 10, right: 12 }} onPress={() => onChange("")} style={styles.reset}>
          <Ionicons name="close-circle" size={18} color={colors.brand600} />
        </Pressable>
      )}

      <Modal visible={open} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable accessibilityLabel="Закрыть" onPress={() => setOpen(false)} style={StyleSheet.absoluteFill} />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
            <T v="h2" style={styles.title}>
              Категория
            </T>
            <ScrollView style={{ flexShrink: 1 }}>
              {option("", "Все категории", "apps-outline")}
              {categories.data?.map((c) => option(c._id, categoryLabel(c), categoryIcon(c)))}
              {!categories.data &&
                (categories.error ? (
                  <View style={styles.state}>
                    <T v="caption">Не удалось загрузить категории</T>
                    <Button title="Повторить" variant="secondary" onPress={categories.refetch} style={{ alignSelf: "stretch" }} />
                  </View>
                ) : (
                  <ActivityIndicator style={styles.state} color={colors.brand600} />
                ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  control: { flexDirection: "row", alignItems: "center" },
  trigger: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 4, height: "100%" },
  triggerText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.ink700 },
  reset: { paddingLeft: 6, height: "100%", justifyContent: "center" },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.overlay },
  sheet: { maxHeight: "80%", backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: 20, paddingHorizontal: 12 },
  title: { paddingHorizontal: 12, paddingBottom: 8 },
  option: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50, paddingHorizontal: 12, borderRadius: radius.md },
  optionText: { flex: 1, fontFamily: fonts.semibold, fontSize: 16 },
  state: { padding: 16, gap: 10, alignItems: "center" },
});
