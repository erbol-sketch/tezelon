import { router } from "expo-router";
import { useState } from "react";
import { FormMessage, FormScreen } from "@/components/Form";
import { Button, Field, T } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { errorMessage } from "@/lib/errors";

export default function LoginScreen() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!email.trim() || !password) return setError("Введите email и пароль.");
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      router.back();
    } catch (e) {
      setError(errorMessage(e, "login"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen>
      <T v="h1">С возвращением</T>
      <T v="caption">Войдите тем же аккаунтом, что и на сайте TezElon.</T>
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" />
      <Field label="Пароль" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
      <FormMessage text={error} />
      <Button title="Войти" loading={busy} onPress={submit} />
      <Button title="Нет аккаунта? Зарегистрироваться" variant="ghost" onPress={() => router.replace("/register")} />
    </FormScreen>
  );
}
