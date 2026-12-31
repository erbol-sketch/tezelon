// КОПИЯ: не редактировать. Исходник — mobile/src/i18n/shared/wallet.ts, обновление — node scripts/i18n-sync.mjs
/**
 * Кошелёк: форматирование сумм и разбор ответов backend. Общий для приложения и сайта.
 * Суммы — целые сумы (UZS). Тексты — в словаре messages.ts, подписи типов и статусов — в index.ts.
 */
export const TX_TYPES = ["topup", "charge", "refund", "adjustment"] as const;
export type TxType = (typeof TX_TYPES)[number];
export const TX_STATUSES = ["completed", "failed"] as const;
export type TxStatus = (typeof TX_STATUSES)[number];
export type TopUpStatus = "pending" | "paid" | "failed" | "cancelled" | "expired";

/** Быстрый выбор суммы пополнения */
export const QUICK_AMOUNTS = [5_000, 10_000, 20_000, 50_000, 100_000] as const;

const trim = (n: number) => String(Number(n.toFixed(1))).replace(".0", "");

/** Краткая сумма для бейджа: 950, 12.5K, 125K, 1.2M. Разделитель — точка во всех языках (как K/M). */
export const compactAmount = (value: number): string => {
  const n = Math.max(0, Math.trunc(value));
  if (n < 1_000) return String(n);
  if (n < 10_000) return `${trim(Math.floor(n / 100) / 10)}K`;
  if (n < 1_000_000) return `${Math.floor(n / 1_000)}K`;
  if (n < 1_000_000_000) return `${trim(Math.floor(n / 100_000) / 10)}M`;
  return `${trim(Math.floor(n / 100_000_000) / 10)}B`;
};

/** Полная сумма с разделением разрядов неразрывным пробелом: 1 250 000 */
export const groupDigits = (value: number): string => {
  const sign = value < 0 ? "−" : "";
  return sign + String(Math.abs(Math.trunc(value))).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
};

/** Разбор строки суммы, которую ввёл пользователь: только цифры (пробелы допустимы). null — не число. */
export const parseAmount = (text: string): number | null => {
  const digits = text.replace(/[\s ]/g, "");
  if (!/^\d{1,12}$/.test(digits)) return null;
  return Number(digits);
};

/** Сумма корректировки администратора: целое со знаком. */
export const parseSignedAmount = (text: string): number | null => {
  const s = text.replace(/[\s ]/g, "").replace("−", "-");
  if (!/^[-+]?\d{1,12}$/.test(s)) return null;
  return Number(s);
};

export interface InsufficientFunds {
  balance: number;
  price: number;
  missing: number;
}

/** Ответ 402 INSUFFICIENT_FUNDS: сколько на балансе и сколько не хватает. Иначе null. */
export const insufficientFunds = (e: unknown): InsufficientFunds | null => {
  if (typeof e !== "object" || e === null) return null;
  const { code, errors } = e as { code?: unknown; errors?: unknown };
  if (code !== "INSUFFICIENT_FUNDS" || typeof errors !== "object" || errors === null) return null;
  const d = errors as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return { balance: num(d.balance), price: num(d.price), missing: num(d.missing) };
};

/** Знак суммы операции в истории: «+» зачисление, «−» списание; неуспешная операция без знака. */
export const txSign = (tx: { direction: "credit" | "debit"; status: TxStatus }) => (tx.status !== "completed" ? "" : tx.direction === "credit" ? "+" : "−");

/** Тон строки истории: пополнение — зелёный, списание — обычный, возврат — свой, ошибка — красный. */
export type TxTone = "credit" | "debit" | "refund" | "failed";
export const txTone = (tx: { type: TxType; direction: "credit" | "debit"; status: TxStatus }): TxTone => {
  if (tx.status !== "completed") return "failed";
  if (tx.type === "refund") return "refund";
  return tx.direction === "credit" ? "credit" : "debit";
};


/** Безопасный внутренний адрес возврата (только путь этого же приложения/сайта). */
export const safeReturnPath = (value: unknown, fallback: string): string => {
  if (typeof value !== "string") return fallback;
  if (!/^\/(?!\/)[A-Za-z0-9/_\-?=&.%]*$/.test(value) || value.includes("\\") || value.startsWith("/\\")) return fallback;
  return value;
};
