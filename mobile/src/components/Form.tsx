import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "@/components/ui";
import { radius, useTheme } from "@/theme";

/** Экран-форма: прокрутка, отступ под клавиатуру и Safe Area. */
export function FormScreen({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 24 }}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function FormMessage({ text, tone = "error" }: { text: string | null; tone?: "error" | "success" }) {
  const { colors } = useTheme();
  if (!text) return null;
  const ok = tone === "success";
  return (
    <View style={[styles.box, { backgroundColor: ok ? colors.brand50 : colors.danger50 }]}>
      <T style={{ color: ok ? colors.brand700 : colors.danger600 }}>{text}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.md, padding: 12 },
});
