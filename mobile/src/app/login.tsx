import { router } from "expo-router";
import { useState } from "react";
import { FormMessage, FormScreen } from "@/components/Form";
import { Button, Field, T } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { errorMessage, useI18n } from "@/i18n";

export default function LoginScreen() {
  const { t } = useI18n();
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!email.trim() || !password) return setError(t("auth.enterBoth"));
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      router.back();
    } catch (e) {
      setError(errorMessage(e, t, "login"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen>
      <T v="h1">{t("auth.welcomeBack")}</T>
      <T v="caption">{t("auth.sameAccount")}</T>
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" />
      <Field label={t("auth.password")} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
      <FormMessage text={error} />
      <Button title={t("auth.signIn")} loading={busy} onPress={submit} />
      <Button title={t("auth.noAccount")} variant="ghost" onPress={() => router.replace("/register")} />
    </FormScreen>
  );
}
