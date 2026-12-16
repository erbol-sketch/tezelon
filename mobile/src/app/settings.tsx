import { useState } from "react";
import { Linking, View } from "react-native";
import { changePassword } from "@/api/services";
import { FormMessage, FormScreen } from "@/components/Form";
import { Button, Card, EmptyState, Field, MenuRow, T } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { errorMessage } from "@/lib/errors";

export default function SettingsScreen() {
  const { user, replaceToken } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "error" | "success" } | null>(null);

  if (!user) return <EmptyState icon="person-outline" title="Войдите в аккаунт" />;

  const submit = async () => {
    if (!current) return setMsg({ text: "Введите текущий пароль.", tone: "error" });
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) return setMsg({ text: "Новый пароль: минимум 8 символов, буква и цифра.", tone: "error" });
    setBusy(true);
    setMsg(null);
    try {
      const r = await changePassword(current, next);
      await replaceToken(r.token, r.user);
      setCurrent("");
      setNext("");
      setMsg({ text: "Пароль изменён. На других устройствах потребуется войти заново.", tone: "success" });
    } catch (e) {
      setMsg({ text: errorMessage(e, "login").replace("email или пароль", "текущий пароль"), tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen>
      <T v="h2">Смена пароля</T>
      <Field label="Текущий пароль" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
      <Field label="Новый пароль" value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
      <FormMessage text={msg?.text ?? null} tone={msg?.tone} />
      <Button title="Изменить пароль" loading={busy} onPress={submit} />

      <View style={{ height: 8 }} />
      <T v="h2">Разрешения</T>
      <T v="caption">Камера и геолокация нужны только для размещения объявлений. Изменить доступ можно в настройках телефона.</T>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <MenuRow icon="settings-outline" title="Открыть настройки телефона" onPress={() => Linking.openSettings()} />
      </Card>
    </FormScreen>
  );
}
