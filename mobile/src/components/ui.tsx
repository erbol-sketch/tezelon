import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps, ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  Text,
  type TextInputProps,
  type TextProps,
  TextInput,
  View,
  type ViewStyle,
} from "react-native";
import { ApiError } from "@/api/client";
import { errorMessage, useI18n } from "@/i18n";
import { type Colors, fonts, radius, shadow, type Theme, themed, useTheme } from "@/theme";

export type IconName = ComponentProps<typeof Ionicons>["name"];

type Variant = keyof Theme["type"];

/** Текст с начертанием Onest по роли (h1, title, body, caption…). */
export function T({ v = "body", style, ...rest }: TextProps & { v?: Variant }) {
  const { type } = useTheme();
  return <Text {...rest} style={[type[v], style]} />;
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

interface ButtonProps extends Omit<PressableProps, "style" | "children"> {
  title: string;
  variant?: ButtonVariant;
  icon?: IconName;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

const buttonColors = (colors: Colors): Record<ButtonVariant, { bg: string; fg: string; border?: string }> => ({
  primary: { bg: colors.brand600, fg: "#fff" },
  secondary: { bg: colors.surface, fg: colors.ink900, border: colors.ink100 },
  ghost: { bg: "transparent", fg: colors.brand700 },
  danger: { bg: colors.danger50, fg: colors.danger600 },
});

export function Button({ title, variant = "primary", icon, loading, disabled, style, ...rest }: ButtonProps) {
  const { colors, type } = useTheme();
  const styles = useStyles();
  const c = buttonColors(colors)[variant];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      {...rest}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: c.bg, borderColor: c.border ?? "transparent", opacity: off ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={c.fg} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={20} color={c.fg} />}
          <Text style={[type.button, { color: c.fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Field({ label, error, ...rest }: TextInputProps & { label: string; error?: string }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={{ gap: 6 }}>
      <T v="label">{label}</T>
      <TextInput
        placeholderTextColor={colors.placeholder}
        {...rest}
        style={[styles.input, error ? { borderColor: colors.danger600 } : null]}
      />
      {error ? <T v="caption" style={{ color: colors.danger600 }}>{error}</T> : null}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.brandFg} />
      {label ? <T v="caption">{label}</T> : null}
    </View>
  );
}

/** Пустое состояние или ошибка с действием («Повторить», «Войти»). */
export function EmptyState({
  icon = "albums-outline",
  title,
  text,
  action,
}: {
  icon?: IconName;
  title: string;
  text?: string;
  action?: { title: string; onPress: () => void };
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.center}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={30} color={colors.brandFg} />
      </View>
      <T v="h2" style={{ textAlign: "center" }}>{title}</T>
      {text ? <T style={{ textAlign: "center", color: colors.ink500 }}>{text}</T> : null}
      {action ? <Button title={action.title} onPress={action.onPress} style={{ marginTop: 8, alignSelf: "stretch" }} /> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useI18n();
  const gone = error instanceof ApiError && error.status === 404;
  return <EmptyState icon="cloud-offline-outline" title={t(gone ? "error.notFound" : "error.loadTitle")} text={gone ? t("error.notFoundText") : errorMessage(error, t)} action={{ title: t("common.retry"), onPress: onRetry }} />;
}

/** Строка меню профиля: иконка, подпись, стрелка. */
export function MenuRow({ icon, title, hint, onPress, danger }: { icon: IconName; title: string; hint?: string; onPress: () => void; danger?: boolean }) {
  const { colors, type } = useTheme();
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.ink50 }]}>
      <View style={[styles.rowIcon, danger && { backgroundColor: colors.danger50 }]}>
        <Ionicons name={icon} size={20} color={danger ? colors.danger600 : colors.brandFg} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[type.title, { fontFamily: fonts.semibold }, danger && { color: colors.danger600 }]}>{title}</Text>
        {hint ? <T v="caption">{hint}</T> : null}
      </View>
      {!danger && <Ionicons name="chevron-forward" size={18} color={colors.ink300} />}
    </Pressable>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    button: {
      minHeight: 52,
      borderRadius: radius.md,
      paddingHorizontal: 18,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      borderWidth: 1,
    },
    card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 16, ...shadow.card },
    input: {
      minHeight: 50,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.ink100,
      backgroundColor: colors.surface,
      paddingHorizontal: 14,
      fontFamily: fonts.medium,
      fontSize: 16,
      color: colors.ink900,
    },
    center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: 24 },
    emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.brand50, alignItems: "center", justifyContent: "center" },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 64 },
    rowIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.brand50, alignItems: "center", justifyContent: "center" },
  }),
);
