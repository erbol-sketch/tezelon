// КОПИЯ: не редактировать. Исходник — mobile/src/i18n/shared/report.ts, обновление — node scripts/i18n-sync.mjs
/**
 * Жалоба на объявление: причины, ограничения и проверка формы. Общий для приложения и сайта.
 * Значения и ограничения совпадают с backend (models/Report.js, services/moderation.service.js);
 * окончательная проверка всегда на сервере.
 */
import type { MessageKey } from "./messages";

/** Причины в порядке формы. */
export const REPORT_REASONS = ["offensive", "inappropriate", "fraud", "spam", "misleading", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
/** Причины старых жалоб: показываются в панели администратора, в форме их нет. */
export type AnyReportReason = ReportReason | "illegal" | "wrong_location";

export const REPORT_STATUSES = ["pending", "reviewed", "resolved", "rejected"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];
/** Окончательные решения: менять их нельзя. */
export const isReportFinal = (status: ReportStatus) => status === "resolved" || status === "rejected";

export const REPORT_COMMENT_MAX = 1000;
/** Для «Другое» пояснение обязательно: не короче стольких символов. */
export const REPORT_OTHER_MIN = 5;

export const isReportReason = (v: unknown): v is ReportReason => (REPORT_REASONS as readonly unknown[]).includes(v);

export interface ReportForm {
  reason: ReportReason | null;
  comment: string;
}

/** Ошибка формы (ключ перевода) или null, если жалобу можно отправить. */
export function validateReport({ reason, comment }: ReportForm): MessageKey | null {
  if (!reason || !isReportReason(reason)) return "reportForm.pickReason";
  const text = comment.trim();
  if (text.length > REPORT_COMMENT_MAX) return "reportForm.tooLong";
  if (reason === "other" && text.length < REPORT_OTHER_MIN) return "reportForm.explain";
  return null;
}

/** Тело запроса POST /reports: комментарий без пробелов по краям, пустой — не отправляется. */
export function reportPayload(advertisementId: string, { reason, comment }: ReportForm) {
  const description = comment.trim();
  return { advertisementId, reason: reason as ReportReason, ...(description ? { description } : {}) };
}

/** Пожаловаться можно на опубликованное чужое объявление. Гостю предлагаем войти. */
export function reportAvailability(ad: { status: string; user?: unknown }, viewerId: string | null | undefined): "available" | "signIn" | "hidden" {
  if (ad.status !== "active") return "hidden";
  const authorId = typeof ad.user === "object" && ad.user !== null ? (ad.user as { _id?: string })._id : ad.user;
  if (viewerId && authorId && String(authorId) === viewerId) return "hidden";
  return viewerId ? "available" : "signIn";
}

/**
 * Одна отправка за раз: повторные вызовы, пока предыдущий не завершился, ничего не делают
 * и возвращают undefined (двойное нажатие, Enter во время отправки).
 */
export function singleFlight<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  let running = false;
  const run = async (...args: A): Promise<R | undefined> => {
    if (running) return undefined;
    running = true;
    try {
      return await fn(...args);
    } finally {
      running = false;
    }
  };
  return Object.assign(run, { isRunning: () => running });
}
