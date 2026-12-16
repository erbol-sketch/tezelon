import { useState } from "react";
import { View } from "react-native";
import { type Broadcast, countUsers, listBroadcasts, sendBroadcast } from "@/api/admin";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { ConfirmSheet } from "@/components/admin/ConfirmSheet";
import { AdminList, Badge, parts, Toggle, Warning } from "@/components/admin/parts";
import { Button, Card, Field, T } from "@/components/ui";
import { usePagedQuery } from "@/hooks/usePagedQuery";
import { useQuery } from "@/hooks/useQuery";
import { formatDateTime, pluralize } from "@/lib/format";
import { colors } from "@/theme";

const TITLE_MIN = 3;
const TITLE_MAX = 100;
const MESSAGE_MAX = 1000;
const STATUS = {
  completed: { text: "Доставлено", tone: "brand" },
  sending: { text: "Отправляется", tone: "warning" },
  failed: { text: "Ошибка", tone: "danger" },
} as const;

/** Новый для каждого нового текста, тот же — для повтора того же текста (backend не отправит его дважды). */
const newKey = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
const recipients = (n: number) => pluralize(n, ["получатель", "получателя", "получателей"]);

function Broadcasts() {
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [key, setKey] = useState(newKey);
  const [confirming, setConfirming] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [failed, setFailed] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const users = useQuery("admin:count:users", countUsers);
  const history = usePagedQuery("admin:broadcasts", listBroadcasts);

  const edit = (set: (v: string) => void) => (v: string) => {
    set(v);
    setKey(newKey());
    setFlash(null);
    setFailed(false);
  };

  const review = () => {
    setUnderstood(false);
    setFlash(null);
    setConfirming(true);
  };

  const send = async () => {
    const sent = await sendBroadcast({ title: title.trim(), message: message.trim(), idempotencyKey: key });
    setConfirming(false);
    setTitle("");
    setMessage("");
    setKey(newKey());
    setFailed(false);
    setFlash(sent.status === "completed" ? `Уведомление отправлено: ${recipients(sent.recipientsCount)}.` : "Рассылка принята, доставка продолжается. Статус — в истории.");
    history.refetch();
  };

  const form = (
    <View style={{ gap: 16 }}>
      <Card style={{ gap: 14 }}>
        <T v="h2">Новое уведомление</T>
        <T v="caption">Придёт всем пользователям в раздел «Уведомления».</T>
        <Field label={`Заголовок (${title.length}/${TITLE_MAX})`} value={title} onChangeText={edit(setTitle)} maxLength={TITLE_MAX} />
        <Field label={`Сообщение (${message.length}/${MESSAGE_MAX})`} value={message} onChangeText={edit(setMessage)} maxLength={MESSAGE_MAX} multiline style={parts.area} />
        <Button title="Проверить и отправить" icon="megaphone-outline" disabled={title.trim().length < TITLE_MIN || !message.trim()} onPress={review} />
      </Card>
      <T v="h2">История рассылок</T>
    </View>
  );

  const card = (b: Broadcast) => (
    <Card style={{ gap: 8 }}>
      <View style={parts.row}>
        <Badge text={STATUS[b.status].text} tone={STATUS[b.status].tone} />
        <T v="caption">{formatDateTime(b.createdAt)}</T>
      </View>
      <T v="title">{b.title}</T>
      <T style={{ color: colors.ink700 }}>{b.message}</T>
      <T v="caption">
        {recipients(b.recipientsCount)}
        {b.createdBy && typeof b.createdBy === "object" ? ` · ${b.createdBy.name || b.createdBy.username}` : ""}
      </T>
    </Card>
  );

  return (
    <>
      <AdminList query={history} renderItem={card} header={form} flash={flash} empty={{ icon: "megaphone-outline", title: "Рассылок пока не было" }} />
      {confirming && (
        <ConfirmSheet
          title="Отправить всем пользователям?"
          confirmTitle="Отправить всем"
          danger
          disabled={!understood}
          onConfirm={send}
          onError={() => {
            setFailed(true);
            history.refetch();
          }}
          onClose={() => setConfirming(false)}
        >
          <Warning
            text={`Это реальная отправка: уведомление сразу получат все пользователи TezElon${users.data === undefined ? "" : ` (зарегистрировано: ${users.data}, заблокированные не получат)`}. Отменить или удалить рассылку нельзя.`}
          />
          <Card style={{ gap: 6, backgroundColor: colors.ink50 }}>
            <T v="title">{title.trim()}</T>
            <T>{message.trim()}</T>
          </Card>
          {failed && (
            <T v="caption">
              Рассылка могла уйти, даже если ответ не пришёл. Повтор с тем же текстом на этом экране не создаст вторую. Если выйдете или измените текст, сначала проверьте историю.
            </T>
          )}
          <Toggle title="Понимаю, что уведомление уйдёт всем пользователям" value={understood} onChange={setUnderstood} />
        </ConfirmSheet>
      )}
    </>
  );
}

export default function AdminBroadcastScreen() {
  return (
    <AdminGuard>
      <Broadcasts />
    </AdminGuard>
  );
}
