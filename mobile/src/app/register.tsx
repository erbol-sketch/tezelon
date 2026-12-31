import { router } from "expo-router";
import { useState } from "react";
import { FormMessage, FormScreen } from "@/components/Form";
import { Button, Field, T } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { errorMessage, type MessageKey, useI18n } from "@/i18n";

/** Те же правила, что в backend validators/auth.validator.js — ошибка видна до отправки. */
const validate = (f: { name: string; username: string; email: string; password: string; phone: string }) => {
  const e: Partial<Record<keyof typeof f, MessageKey>> = {};
  if (f.name.trim().length < 2) e.name = "auth.badName";
  if (!/^[a-z0-9_.]{3,30}$/.test(f.username)) e.username = "auth.badUsername";
  if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = "auth.badEmail";
  if (f.password.length < 8 || !/[A-Za-z]/.test(f.password) || !/\d/.test(f.password)) e.password = "auth.badPassword";
  if (f.phone && !/^\+?[0-9\s\-()]{6,20}$/.test(f.phone)) e.phone = "auth.badPhone";
  return e;
};

export default function RegisterScreen() {
  const { t } = useI18n();
  const { register } = useAuth();
  const [form, setForm] = useState({ name: "", username: "", email: "", password: "", phone: "" });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errors = touched ? validate(form) : {};
  const hint = (k: keyof typeof form) => errors[k] && t(errors[k]);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: k === "username" ? v.toLowerCase().trim() : v }));

  const submit = async () => {
    setTouched(true);
    if (Object.keys(validate(form)).length) return;
    setBusy(true);
    setError(null);
    try {
      await register({ name: form.name.trim(), username: form.username, email: form.email.trim(), password: form.password, phone: form.phone.trim() || undefined });
      router.back();
    } catch (e) {
      setError(errorMessage(e, t, "register"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen>
      <T v="h1">{t("auth.newAccount")}</T>
      <Field label={t("auth.name")} value={form.name} onChangeText={set("name")} autoComplete="name" error={hint("name")} />
      <Field label={t("auth.username")} value={form.username} onChangeText={set("username")} autoCapitalize="none" autoCorrect={false} error={hint("username")} />
      <Field label="Email" value={form.email} onChangeText={set("email")} autoCapitalize="none" keyboardType="email-address" autoComplete="email" error={hint("email")} />
      <Field label={t("auth.phoneOptional")} value={form.phone} onChangeText={set("phone")} keyboardType="phone-pad" autoComplete="tel" placeholder="+998" error={hint("phone")} />
      <Field label={t("auth.password")} value={form.password} onChangeText={set("password")} secureTextEntry autoComplete="new-password" textContentType="newPassword" error={hint("password")} />
      <FormMessage text={error} />
      <Button title={t("auth.signUp")} loading={busy} onPress={submit} />
      <Button title={t("auth.haveAccount")} variant="ghost" onPress={() => router.replace("/login")} />
    </FormScreen>
  );
}
