import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { changePassword } from "@/api/services";
import { FormMessage, FormScreen } from "@/components/Form";
import { Button, Card, Field, type IconName, MenuRow, T } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { errorMessage, LANGUAGES, type MessageKey, THEME_LABEL, type ThemeChoice, THEMES, useI18n } from "@/i18n";
import { setLang, setThemeChoice, useThemeChoice } from "@/lib/preferences";
import { fonts, radius, shadow, themed, useTheme } from "@/theme";

const THEME_ICON: Record<ThemeChoice, IconName> = { light: "sunny-outline", dark: "moon-outline", system: "phone-portrait-outline" };

/** Настройки: тема и язык доступны всем, смена пароля — только вошедшим. */
export default function SettingsScreen() {
  const { t } = useI18n();
  const { user } = useAuth();

  return (
    <FormScreen>
      <ThemeSetting />
      <LanguageSetting />

      <View style={{ height: 8 }} />
      {user && (
        <>
          <PasswordForm />
          <View style={{ height: 8 }} />
        </>
      )}

      <T v="h2">{t("settings.permissions")}</T>
      <T v="caption">{t("settings.permissionsText")}</T>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <MenuRow icon="settings-outline" title={t("settings.openPhone")} onPress={() => Linking.openSettings()} />
      </Card>
    </FormScreen>
  );
}

function ThemeSetting() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
  const choice = useThemeChoice();
  return (
    <>
      <T v="h2">{t("settings.theme")}</T>
      <View accessibilityRole="radiogroup" accessibilityLabel={t("settings.theme")} style={styles.segments}>
        {THEMES.map((value) => {
          const active = value === choice;
          return (
            <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: active }} onPress={() => setThemeChoice(value)} style={[styles.segment, active && styles.segmentOn]}>
              <Ionicons name={THEME_ICON[value]} size={20} color={active ? colors.brandFg : colors.ink500} />
              <T numberOfLines={1} style={[styles.segmentText, active && { color: colors.ink900 }]}>
                {t(THEME_LABEL[value])}
              </T>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

function LanguageSetting() {
  const { t, lang } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <>
      <T v="h2">{t("settings.language")}</T>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <View accessibilityRole="radiogroup" accessibilityLabel={t("settings.language")}>
          {LANGUAGES.map((l, i) => {
            const active = l.code === lang;
            return (
              <Pressable
                key={l.code}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => setLang(l.code)}
                style={({ pressed }) => [styles.lang, i > 0 && styles.langBorder, pressed && { backgroundColor: colors.ink50 }]}
              >
                <T style={[styles.langText, active && { color: colors.brand700 }]}>{l.label}</T>
                {active && <Ionicons name="checkmark" size={20} color={colors.brandFg} />}
              </Pressable>
            );
          })}
        </View>
      </Card>
    </>
  );
}

function PasswordForm() {
  const { t } = useI18n();
  const { replaceToken } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  // Храним ключ или саму ошибку, а не текст: язык меняется на этом же экране
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState<{ key: MessageKey } | { error: unknown } | null>(null);

  const submit = async () => {
    setDone(false);
    if (!current) return setProblem({ key: "settings.enterCurrent" });
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) return setProblem({ key: "settings.badNew" });
    setBusy(true);
    setProblem(null);
    try {
      const r = await changePassword(current, next);
      await replaceToken(r.token, r.user);
      setCurrent("");
      setNext("");
      setDone(true);
    } catch (error) {
      setProblem({ error });
    } finally {
      setBusy(false);
    }
  };

  const text = problem ? ("key" in problem ? t(problem.key) : errorMessage(problem.error, t)) : done ? t("settings.passwordChanged") : null;

  return (
    <>
      <T v="h2">{t("settings.password")}</T>
      <Field label={t("settings.currentPassword")} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
      <Field label={t("settings.newPassword")} value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
      <FormMessage text={text} tone={problem ? "error" : "success"} />
      <Button title={t("settings.changePassword")} loading={busy} onPress={submit} />
    </>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    segments: { flexDirection: "row", gap: 4, padding: 4, borderRadius: radius.lg, backgroundColor: colors.ink100 },
    segment: { flex: 1, minHeight: 60, alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 4, borderRadius: radius.md },
    segmentOn: { backgroundColor: colors.surface, ...shadow.card },
    segmentText: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 17, color: colors.ink500 },
    lang: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 54, paddingHorizontal: 16 },
    langBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.ink100 },
    langText: { fontFamily: fonts.semibold, fontSize: 16 },
  }),
);
