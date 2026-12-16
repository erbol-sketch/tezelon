import { router } from "expo-router";
import { useState } from "react";
import { updateProfile } from "@/api/services";
import { FormMessage, FormScreen } from "@/components/Form";
import { Button, EmptyState, Field } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { errorMessage, useI18n } from "@/i18n";

export default function ProfileEditScreen() {
  const { t } = useI18n();
  const { user, updateUser } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) return <EmptyState icon="person-outline" title={t("auth.signInTitle")} />;

  const submit = async () => {
    if (name.trim().length < 2) return setError(t("auth.badName"));
    if (phone.trim() && !/^\+?[0-9\s\-()]{6,20}$/.test(phone.trim())) return setError(t("auth.badPhone"));
    setBusy(true);
    setError(null);
    try {
      updateUser(await updateProfile({ name: name.trim(), ...(phone.trim() ? { phone: phone.trim() } : {}) }));
      router.back();
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen>
      <Field label={t("auth.name")} value={name} onChangeText={setName} autoComplete="name" />
      <Field label={t("common.phone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="+998" />
      <Field label="Email" value={user.email} editable={false} />
      <Field label={t("auth.username")} value={`@${user.username}`} editable={false} />
      <FormMessage text={error} />
      <Button title={t("common.save")} loading={busy} onPress={submit} />
    </FormScreen>
  );
}
