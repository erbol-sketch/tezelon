"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Alert } from "@/components/ui/States";
import { useI18n } from "@/i18n";
import { errorMessage } from "@/i18n/shared";
import { REPORT_COMMENT_MAX, REPORT_REASONS, type ReportReason, reportPayload, singleFlight, validateReport } from "@/i18n/shared/report";
import { cn } from "@/lib/cn";
import { createReport } from "@/services/advertisements.service";

/**
 * Форма жалобы на объявление: причина (обязательно) и комментарий (обязателен только для «Другое»).
 * Пока запрос выполняется, форму нельзя отправить повторно или закрыть; после успеха — подтверждение.
 */
export function ReportAdDialog({ advertisementId, onSent, onClose }: { advertisementId: string; onSent: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const id = useId();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [comment, setComment] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sent, setSent] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);

  const problem = validateReport({ reason, comment });
  // Подсказку показываем после попытки отправить или когда причина уже выбрана
  const hint = problem && (tried || reason) ? t(problem) : null;

  const close = () => {
    if (!busyRef.current) onClose();
  };
  const onEscape = useEffectEvent(close);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>("input, textarea, button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onEscape();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);

  const onSentRef = useRef(onSent);
  useEffect(() => {
    onSentRef.current = onSent;
  });

  const deliver = async (payload: ReturnType<typeof reportPayload>) => {
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await createReport(payload);
      setSent(true);
      onSentRef.current();
    } catch (e) {
      setError(e);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  // Один экземпляр на всё время жизни формы: повторное нажатие во время отправки игнорируется
  const sendRef = useRef<ReturnType<typeof singleFlight<[ReturnType<typeof reportPayload>], void>> | null>(null);

  const submit = () => {
    setTried(true);
    if (problem || !reason) return;
    sendRef.current ??= singleFlight(deliver);
    void sendRef.current(reportPayload(advertisementId, { reason, comment }));
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-night/50 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className="flex max-h-[92svh] w-full flex-col overflow-hidden rounded-t-card bg-surface shadow-card sm:max-w-lg sm:rounded-card"
      >
        <div className="flex items-start justify-between gap-3 border-b border-ink-200 px-5 pb-3 pt-4">
          <h2 id={`${id}-title`} className="text-lg font-extrabold">
            {sent ? t("reportForm.sent") : t("reportForm.title")}
          </h2>
          <button type="button" onClick={close} disabled={busy} aria-label={t("common.close")} className="-mr-2 grid h-9 w-9 place-items-center rounded-full text-ink-500 hover:bg-ink-100 hover:text-ink-900 disabled:opacity-50">
            <Icon name="x" size={20} />
          </button>
        </div>

        {sent ? (
          <div className="space-y-4 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
            <div role="status" className="flex gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-success-50 text-success-600">
                <Icon name="check" size={20} />
              </span>
              <p className="text-sm text-ink-700">{t("reportForm.sentText")}</p>
            </div>
            <Button className="w-full" onClick={onClose}>
              {t("common.close")}
            </Button>
          </div>
        ) : (
          <form
            noValidate
            className="flex min-h-0 flex-col"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div className="min-h-0 space-y-4 overflow-y-auto px-5 py-4">
              <p className="text-sm text-ink-500">{t("reportForm.intro")}</p>
              <fieldset disabled={busy}>
                <legend className="mb-2 text-sm font-bold">{t("reportForm.reason")}</legend>
                <div className="space-y-2">
                  {REPORT_REASONS.map((r) => (
                    <label
                      key={r}
                      className={cn(
                        "flex min-h-11 cursor-pointer items-center gap-3 rounded-control border px-3 py-2 text-sm transition-colors",
                        reason === r ? "border-brand-500 bg-brand-50 font-semibold text-ink-900" : "border-ink-200 hover:border-ink-300",
                      )}
                    >
                      <input type="radio" name={`${id}-reason`} value={r} checked={reason === r} onChange={() => setReason(r)} className="accent-brand-600" />
                      {t(`report.reason.${r}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div>
                <label htmlFor={`${id}-comment`} className="text-sm font-bold">
                  {t(reason === "other" ? "reportForm.commentRequired" : "reportForm.commentOptional", { now: comment.length, max: REPORT_COMMENT_MAX })}
                </label>
                <textarea
                  id={`${id}-comment`}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  maxLength={REPORT_COMMENT_MAX}
                  rows={4}
                  disabled={busy}
                  placeholder={t("reportForm.placeholder")}
                  aria-invalid={!!hint && reason !== null}
                  aria-describedby={hint ? `${id}-hint` : undefined}
                  className="mt-1 w-full rounded-control border border-ink-200 bg-surface px-3 py-2 text-sm text-ink-900 focus:border-brand-500 focus:outline-none disabled:opacity-60"
                />
              </div>
              {hint && (
                <p id={`${id}-hint`} className="text-sm font-semibold text-danger-600">
                  {hint}
                </p>
              )}
              {error != null && <Alert>{errorMessage(error, t)}</Alert>}
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-ink-200 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:flex-row sm:justify-end">
              <Button variant="ghost" onClick={close} disabled={busy}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" variant="danger" disabled={busy} aria-busy={busy}>
                <Icon name="flag" size={16} /> {busy ? t("reportForm.sending") : t("reportForm.send")}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
