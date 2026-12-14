"use client";

import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Alert, EmptyState, ErrorState } from "@/components/ui/States";
import { useApiQuery } from "@/hooks/useApiQuery";
import { refreshUnreadCount } from "@/hooks/useUnreadNotifications";
import { errorMessage, validationMessages } from "@/lib/api/errors";
import { formatDate, pluralize } from "@/lib/format";
import { countUsers } from "@/services/admin.service";
import { listBroadcasts, sendBroadcast } from "@/services/notifications.service";
import type { NotificationBroadcast } from "@/types/domain";

const TITLE_MAX = 100;
const MESSAGE_MAX = 1000;
const FIELD = "mt-1 w-full rounded-control border border-ink-200 bg-surface px-3 text-sm font-medium focus:border-brand-500 focus:outline-none";

/** Ключ идемпотентности: новый для каждого нового текста, тот же — для повтора того же текста. */
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

const STATUS: Record<NotificationBroadcast["status"], { text: string; tone: "success" | "signal" | "neutral" }> = {
  completed: { text: "Доставлено", tone: "success" },
  sending: { text: "Отправляется", tone: "signal" },
  failed: { text: "Ошибка", tone: "neutral" },
};

/** Рассылка уведомления всем пользователям (POST /admin/notifications/broadcast) с подтверждением и историей. */
export function BroadcastView() {
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [key, setKey] = useState(newKey);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sent, setSent] = useState<NotificationBroadcast | null>(null);
  const users = useApiQuery("admin:count:users", countUsers);
  const history = useApiQuery("admin:broadcasts", listBroadcasts);

  const change = (set: (v: string) => void) => (v: string) => {
    set(v);
    setKey(newKey()); // другой текст — другая рассылка
    setConfirming(false);
    setSent(null);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setConfirming(true);
  };

  const send = async () => {
    setPending(true);
    setError(null);
    try {
      const result = await sendBroadcast({ title: title.trim(), message: message.trim(), idempotencyKey: key });
      setSent(result);
      setTitle("");
      setMessage("");
      setKey(newKey());
      setConfirming(false);
      history.reload();
      void refreshUnreadCount(); // администратор тоже получатель
    } catch (err) {
      setError(err); // ключ сохраняется: повтор не создаст вторую рассылку
    } finally {
      setPending(false);
    }
  };

  const details = error ? validationMessages(error) : [];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start">
      <form onSubmit={onSubmit} className="space-y-4 rounded-card border border-ink-200 bg-surface p-4 shadow-card sm:p-6">
        <div>
          <h2 className="text-lg font-extrabold">Новое уведомление</h2>
          <p className="mt-0.5 text-sm font-medium text-ink-500">Придёт всем зарегистрированным пользователям в раздел «Уведомления».</p>
        </div>
        <label className="block text-sm font-semibold">
          Заголовок
          <input value={title} onChange={(e) => change(setTitle)(e.target.value)} required minLength={3} maxLength={TITLE_MAX} className={`${FIELD} h-11`} />
          <span className="mt-1 block text-right text-xs font-medium text-ink-500">{title.length}/{TITLE_MAX}</span>
        </label>
        <label className="block text-sm font-semibold">
          Сообщение
          <textarea value={message} onChange={(e) => change(setMessage)(e.target.value)} required maxLength={MESSAGE_MAX} rows={5} className={`${FIELD} resize-y py-2.5`} />
          <span className="mt-1 block text-right text-xs font-medium text-ink-500">{message.length}/{MESSAGE_MAX}</span>
        </label>

        {error != null && <Alert>{details.length ? details.join("; ") : errorMessage(error)}</Alert>}
        {sent && <Alert tone="success">Уведомление отправлено: {pluralize(sent.recipientsCount, ["получатель", "получателя", "получателей"])}.</Alert>}

        {confirming ? (
          <div role="alertdialog" aria-labelledby="confirm-title" className="rounded-control border border-signal-500/40 bg-signal-100 p-4">
            <p id="confirm-title" className="font-bold text-signal-ink">Отправить уведомление всем пользователям?</p>
            <p className="mt-1 text-sm font-medium text-signal-ink">
              {users.data !== undefined ? `Зарегистрировано пользователей: ${users.data} (заблокированные не получат). ` : ""}Отменить рассылку после отправки нельзя.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={() => void send()} disabled={pending}>
                {pending ? "Отправляем…" : "Да, отправить"}
              </Button>
              <Button variant="outline" onClick={() => setConfirming(false)} disabled={pending}>
                Отмена
              </Button>
            </div>
          </div>
        ) : (
          <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={title.trim().length < 3 || !message.trim()}>
            Отправить всем
          </Button>
        )}
      </form>

      <section aria-labelledby="history-title">
        <h2 id="history-title" className="mb-3 text-lg font-extrabold">История рассылок</h2>
        {history.loading && <div className="h-32 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}
        {history.error != null && <ErrorState error={history.error} onRetry={history.reload} />}
        {history.data && history.data.length === 0 && <EmptyState icon="megaphone" title="Рассылок пока не было" />}
        {history.data && history.data.length > 0 && (
          <ul className="divide-y divide-ink-200 overflow-hidden rounded-card border border-ink-200 bg-surface shadow-card">
            {history.data.map((b) => (
              <li key={b._id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 break-words font-bold">{b.title}</p>
                  <Badge tone={STATUS[b.status].tone}>{STATUS[b.status].text}</Badge>
                </div>
                <p className="mt-1 line-clamp-2 whitespace-pre-line break-words text-sm text-ink-700">{b.message}</p>
                <p className="mt-2 text-xs font-medium text-ink-500">
                  {formatDate(b.createdAt)} · {pluralize(b.recipientsCount, ["получатель", "получателя", "получателей"])}
                  {typeof b.createdBy === "object" && b.createdBy ? ` · ${b.createdBy.name || b.createdBy.username}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
