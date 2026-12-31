// КОПИЯ: не редактировать. Исходник — mobile/src/i18n/shared/index.ts, обновление — node scripts/i18n-sync.mjs
/**
 * Общее ядро переводов и настроек интерфейса для приложения и сайта (без React и без зависимостей).
 * Исходник — mobile/src/i18n/shared, копия — frontend/src/i18n/shared (scripts/i18n-sync.mjs): правьте только исходник.
 */
import { type MessageKey, messages } from "./messages";
import type { TopUpStatus, TxStatus, TxType } from "./wallet";

export type { MessageKey };

// ───────────── Настройки: одинаковые ключи, значения и правила на обеих платформах ─────────────

export const LANGUAGES = [
  { code: "ru", label: "Русский" },
  { code: "en", label: "English" },
  { code: "uz", label: "O‘zbekcha" },
] as const;
export type Lang = (typeof LANGUAGES)[number]["code"];
export const DEFAULT_LANG: Lang = "ru";
export const LANG_STORAGE_KEY = "tezelon-lang";
export const isLang = (v: unknown): v is Lang => LANGUAGES.some((l) => l.code === v);

export const THEMES = ["light", "dark", "system"] as const;
export type ThemeChoice = (typeof THEMES)[number];
export const DEFAULT_THEME: ThemeChoice = "system";
export const THEME_STORAGE_KEY = "tezelon-theme";
export const isThemeChoice = (v: unknown): v is ThemeChoice => (THEMES as readonly unknown[]).includes(v);
export const THEME_LABEL = { light: "settings.themeLight", dark: "settings.themeDark", system: "settings.themeSystem" } as const satisfies Record<ThemeChoice, MessageKey>;

/** Подписи операций и пополнений кошелька (значения backend). */
export const TX_TYPE_LABEL = { topup: "tx.type.topup", charge: "tx.type.charge", refund: "tx.type.refund", adjustment: "tx.type.adjustment" } as const satisfies Record<TxType, MessageKey>;
export const TX_STATUS_LABEL = { completed: "tx.status.completed", failed: "tx.status.failed" } as const satisfies Record<TxStatus, MessageKey>;
export const TOPUP_STATUS_LABEL = {
  pending: "topup.status.pending",
  paid: "topup.status.paid",
  failed: "topup.status.failed",
  cancelled: "topup.status.cancelled",
  expired: "topup.status.expired",
} as const satisfies Record<TopUpStatus, MessageKey>;

// ───────────── Перевод ─────────────

export type Params = Record<string, string | number>;
/** Сообщение для отложенного показа: хранится ключ, а не текст, поэтому смена языка переводит и его. */
export type Message = { key: MessageKey; params?: Params };
export type Translate = (key: MessageKey, params?: Params) => string;

const INDEX: Record<Lang, 0 | 1 | 2> = { ru: 0, en: 1, uz: 2 };

const pluralIndex = (lang: Lang, n: number) => {
  if (lang === "uz") return 0;
  if (lang === "en") return n === 1 ? 0 : 1;
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 0;
  return m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 1 : 2;
};

export function translate(lang: Lang, key: MessageKey, params: Params = {}): string {
  const forms = messages[key][INDEX[lang]].split("|");
  const text = forms[pluralIndex(lang, Number(params.n ?? 0))] ?? forms[forms.length - 1];
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all));
}

export interface I18n {
  lang: Lang;
  t: Translate;
  /** «17 декабря» */
  date: (iso: string) => string;
  /** «17 декабря в 14:05» */
  dateTime: (iso: string) => string;
  /** «14:05» */
  time: (iso: string) => string;
  /** «40 м», «1,2 км» */
  distance: (meters: number) => string;
  /** Дробное число с разделителем языка */
  decimal: (n: number, digits?: number) => string;
}

/**
 * Даты собираются из словаря, а не через Intl: узбекская локаль есть не во всех браузерах и телефонах.
 * utc — для разметки сервера: он не знает часовой пояс пользователя.
 */
export function createI18n(lang: Lang, { utc = false } = {}): I18n {
  const t: Translate = (key, params) => translate(lang, key, params);
  const pad = (n: number) => String(n).padStart(2, "0");
  const date = (iso: string) => {
    const d = new Date(iso);
    const month = (utc ? d.getUTCMonth() : d.getMonth()) + 1;
    return t("date.dayMonth", { day: utc ? d.getUTCDate() : d.getDate(), month: t(`month.${month}` as MessageKey) });
  };
  const time = (iso: string) => {
    const d = new Date(iso);
    return `${pad(utc ? d.getUTCHours() : d.getHours())}:${pad(utc ? d.getUTCMinutes() : d.getMinutes())}`;
  };
  const decimal = (n: number, digits = 1) => (lang === "en" ? n.toFixed(digits) : n.toFixed(digits).replace(".", ","));
  return {
    lang,
    t,
    date,
    time,
    dateTime: (iso) => t("date.withTime", { date: date(iso), time: time(iso) }),
    decimal,
    distance: (m) => (m < 1000 ? t("unit.meters", { n: Math.round(m / 10) * 10 }) : t("unit.kilometers", { n: decimal(m / 1000) })),
  };
}

// ───────────── Подписи данных backend ─────────────

const has = (key: string): key is MessageKey => Object.prototype.hasOwnProperty.call(messages, key);

/** Категории backend английские (Services, Jobs…), slug стабилен; категорию без перевода показываем как есть. */
export const categoryName = (t: Translate, c?: { slug?: string; name?: string } | null) => {
  if (!c) return "";
  const key = `category.${c.slug}`;
  return c.slug && has(key) ? t(key) : (c.name ?? "");
};

/** Название, которое backend сам даёт группе; названия от пользователей не переводятся. */
const GROUP_NAME = messages["place.group"][0];
export const placeName = (t: Translate, name: string) => (name === GROUP_NAME ? t("place.group") : name);

/** Причина отклонения: текст автопроверки backend переводим, причину от администратора показываем как есть. */
export const rejectReason = (t: Translate, reason: string) => (reason === "Rejected by automatic moderation" ? t("ad.autoRejected") : reason);

// ───────────── Ошибки ─────────────

/** Ошибка самого приложения (камера, геолокация, проверка формы): хранит ключ перевода. */
export class LocalizedError extends Error {
  readonly key: MessageKey;
  constructor(key: MessageKey) {
    super(key);
    this.key = key;
  }
}

/** Ответ backend с ошибкой. status 0 — нет связи. */
export interface ApiErrorLike {
  status: number;
  message?: string;
  code?: string;
  errors?: unknown;
}
export type ErrorContext = "default" | "login" | "register" | "admin";

const isApiError = (e: unknown): e is ApiErrorLike => typeof e === "object" && e !== null && typeof (e as ApiErrorLike).status === "number";

const CODE: Record<string, MessageKey> = {
  GROUP_FULL: "error.groupFull",
  GROUP_BUSY: "error.groupBusy",
  GROUP_PUBLICATION_REQUIRED: "error.groupRequired",
  LOCATION_FULL: "error.locationFull",
  LOCATION_UNAVAILABLE: "error.locationUnavailable",
  CAPTURE_NOT_VERIFIED: "error.notVerified",
  SELF_MODERATION_FORBIDDEN: "error.selfModeration",
  IDEMPOTENCY_KEY_REUSED: "error.keyReused",
  PRESENCE_VERIFICATION_FAILED: "error.presence",
  INSUFFICIENT_FUNDS: "error.insufficientFunds",
  PROVIDER_UNAVAILABLE: "error.providerUnavailable",
  ALREADY_REFUNDED: "error.alreadyRefunded",
  REFUND_NOT_ALLOWED: "error.refundNotAllowed",
  TOPUP_NOT_PENDING: "error.topUpClosed",
  TEST_TOPUP_DISABLED: "error.testTopUpOff",
  WALLET_LIMIT: "error.walletLimit",
  REPORT_OWN_ADVERTISEMENT: "error.reportOwn",
  REPORT_DUPLICATE: "error.reportDuplicate",
  REPORT_RATE_LIMITED: "error.reportTooMany",
  REPORT_COMMENT_REQUIRED: "reportForm.explain",
  REPORT_ALREADY_DECIDED: "error.reportDecided",
  UNKNOWN: "error.loadTitle",
};

/** Причины отказа проверки присутствия (backend services/presence.service.js). */
const PRESENCE: Record<string, MessageKey> = {
  GPS_ACCURACY_TOO_LOW: "presence.accuracy",
  TOO_FAR_FROM_LOCATION: "presence.tooFar",
  CAPTURE_TOO_OLD: "presence.tooOld",
  CAPTURE_TIMESTAMP_IN_FUTURE: "presence.future",
  CAPTURE_BEFORE_SESSION_START: "presence.beforeStart",
  INVALID_CAPTURE_TIMESTAMP: "presence.badTime",
  CAPTURE_METHOD_NOT_ALLOWED: "presence.method",
};

const FIELD: Record<string, { label: MessageKey; hint?: MessageKey }> = {
  name: { label: "auth.name", hint: "auth.badName" },
  username: { label: "auth.username", hint: "auth.badUsername" },
  email: { label: "common.email", hint: "auth.badEmail" },
  password: { label: "auth.password", hint: "auth.badPassword" },
  newPassword: { label: "settings.newPassword", hint: "auth.badPassword" },
  currentPassword: { label: "settings.currentPassword" },
  phone: { label: "common.phone", hint: "auth.badPhone" },
  title: { label: "bc.title" },
  message: { label: "bc.message" },
  description: { label: "publish.description" },
  categoryId: { label: "category.one" },
  durationDays: { label: "publish.termDays" },
  reason: { label: "admin.reason" },
};

/** Публикация больше не действует: её нужно начать заново. */
export const isPublicationExpired = (e: unknown) => isApiError(e) && /not open|expired|consumed|no longer valid|was closed/i.test(e.message ?? "");

export const presenceReasons = (e: unknown, t: Translate): string[] => {
  const reasons = isApiError(e) ? (e.errors as { reasons?: unknown } | null | undefined)?.reasons : undefined;
  return Array.isArray(reasons) ? reasons.filter((r) => PRESENCE[String(r)]).map((r) => t(PRESENCE[String(r)])) : [];
};

/** Ошибки полей [{ field, message }]: тексты backend английские, поэтому показываем свои подсказки. */
export const fieldErrors = (e: unknown, t: Translate): string[] => {
  if (!isApiError(e) || !Array.isArray(e.errors)) return [];
  const lines = (e.errors as { field?: string }[]).map(({ field = "" }) => {
    const f = FIELD[field.split(".").pop() ?? ""];
    if (!f) return t("error.badRequest");
    return f.hint ? `${t(f.label)}: ${t(f.hint)}` : t("error.field", { field: t(f.label) });
  });
  return [...new Set(lines)];
};

function errorKey(e: ApiErrorLike, context: ErrorContext): MessageKey {
  const message = e.message ?? "";
  if (e.code && CODE[e.code]) return CODE[e.code];
  if (e.status === 0) return "error.network";
  if (/^current password/i.test(message)) return "error.wrongPassword";
  if ((e.status === 409 || e.status === 422) && isPublicationExpired(e)) return "error.publishExpired";
  if (e.status === 429) {
    if (/capture attempts/i.test(message)) return "error.tooManyShots";
    return /publication sessions/i.test(message) ? "error.tooManySessions" : "error.tooMany";
  }
  if (e.status === 401) return context === "login" || /^invalid email/i.test(message) ? "error.invalidCredentials" : "error.sessionExpired";
  if (e.status === 409 && context === "register") return "error.accountTaken";
  if (e.status === 409 && context === "admin") return "error.adminConflict";
  if (e.status === 403) return context === "admin" ? "error.adminForbidden" : "error.forbidden";
  if (e.status === 400) return "error.badRequest";
  if (e.status === 404) return "error.notFound";
  if (e.status === 413) return "error.tooLarge";
  return e.status >= 500 ? "error.server" : "error.failed";
}

/** Понятное пользователю сообщение. Тексты backend — английские, поэтому переводим по статусу и коду. */
export function errorMessage(e: unknown, t: Translate, context: ErrorContext = "default"): string {
  if (e instanceof LocalizedError) return t(e.key);
  return isApiError(e) ? t(errorKey(e, context)) : t("error.unknown");
}
