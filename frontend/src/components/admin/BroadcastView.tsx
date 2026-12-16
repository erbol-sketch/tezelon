"use client";

import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Alert, EmptyState, ErrorState } from "@/components/ui/States";
import { useApiQuery } from "@/hooks/useApiQuery";
import { refreshUnreadCount } from "@/hooks/useUnreadNotifications";
import { useI18n } from "@/i18n";
import { errorMessage, fieldErrors } from "@/i18n/shared";
import { countUsers } from "@/services/admin.service";
import { listBroadcasts, sendBroadcast } from "@/services/notifications.service";
import type { NotificationBroadcast } from "@/types/domain";

const TITLE_MAX = 100;
const MESSAGE_MAX = 1000;
const FIELD = "mt-1 w-full rounded-control border border-ink-200 bg-surface px-3 text-sm font-medium focus:border-brand-500 focus:outline-none";

/** Ключ идемпотентности: новый для каждого нового текста, тот же — для повтора того же текста. */
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

const TONE = { completed: "success", sending: "signal", failed: "neutral" } as const;

/** Рассылка уведомления всем пользователям (POST /admin/notifications/broadcast) с подтверждением и историей. */
export function BroadcastView() {
  const i18n = useI18n();
  const { t } = i18n;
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

  const details = error ? fieldErrors(error, t) : [];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start">
      <form onSubmit={onSubmit} className="space-y-4 rounded-card border border-ink-200 bg-surface p-4 shadow-card sm:p-6">
        <div>
          <h2 className="text-lg font-extrabold">{t("bc.new")}</h2>
          <p className="mt-0.5 text-sm font-medium text-ink-500">{t("bc.newText")}</p>
        </div>
        <label className="block text-sm font-semibold">
          {t("bc.title")}
          <input value={title} onChange={(e) => change(setTitle)(e.target.value)} required minLength={3} maxLength={TITLE_MAX} className={`${FIELD} h-11`} />
          <span className="mt-1 block text-right text-xs font-medium text-ink-500">{title.length}/{TITLE_MAX}</span>
        </label>
        <label className="block text-sm font-semibold">
          {t("bc.message")}
          <textarea value={message} onChange={(e) => change(setMessage)(e.target.value)} required maxLength={MESSAGE_MAX} rows={5} className={`${FIELD} resize-y py-2.5`} />
          <span className="mt-1 block text-right text-xs font-medium text-ink-500">{message.length}/{MESSAGE_MAX}</span>
        </label>

        {error != null && <Alert>{details.length ? details.join("; ") : errorMessage(error, t, "admin")}</Alert>}
        {sent && <Alert tone="success">{t("bc.sent", { recipients: t("common.recipients", { n: sent.recipientsCount }) })}</Alert>}

        {confirming ? (
          <div role="alertdialog" aria-labelledby="confirm-title" className="rounded-control border border-signal-500/40 bg-signal-100 p-4">
            <p id="confirm-title" className="font-bold text-signal-ink">{t("bc.confirmTitle")}</p>
            <p className="mt-1 text-sm font-medium text-signal-ink">
              {t("bc.warning")} {users.data !== undefined && t("bc.warningCount", { n: users.data })}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={() => void send()} disabled={pending}>
                {pending ? t("bc.sendingNow") : t("bc.sendAll")}
              </Button>
              <Button variant="outline" onClick={() => setConfirming(false)} disabled={pending}>
                {t("common.cancel")}
              </Button>
            </div>
          </div>
        ) : (
          <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={title.trim().length < 3 || !message.trim()}>
            {t("bc.sendAll")}
          </Button>
        )}
      </form>

      <section aria-labelledby="history-title">
        <h2 id="history-title" className="mb-3 text-lg font-extrabold">{t("bc.history")}</h2>
        {history.loading && <div className="h-32 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}
        {history.error != null && <ErrorState error={history.error} onRetry={history.reload} />}
        {history.data && history.data.length === 0 && <EmptyState icon="megaphone" title={t("bc.none")} />}
        {history.data && history.data.length > 0 && (
          <ul className="divide-y divide-ink-200 overflow-hidden rounded-card border border-ink-200 bg-surface shadow-card">
            {history.data.map((b) => (
              <li key={b._id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 break-words font-bold">{b.title}</p>
                  <Badge tone={TONE[b.status]}>{t(`bc.${b.status}`)}</Badge>
                </div>
                <p className="mt-1 line-clamp-2 whitespace-pre-line break-words text-sm text-ink-700">{b.message}</p>
                <p className="mt-2 text-xs font-medium text-ink-500">
                  {i18n.date(b.createdAt)} · {t("common.recipients", { n: b.recipientsCount })}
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
