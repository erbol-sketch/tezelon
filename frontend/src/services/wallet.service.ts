/**
 * Кошелёк: маршруты backend /api/v1/wallet/* (свой кошелёк, пользователь — из JWT)
 * и /api/v1/admin/finance|wallet|users/:id/wallet (только администратор, права проверяет backend).
 * Сумма списания за размещение задаётся только на backend.
 */
import type { TopUpStatus, TxStatus, TxType } from "@/i18n/shared/wallet";
import { apiFetch } from "@/lib/api/client";
import type { PageMeta } from "@/types/api";
import type { User } from "@/types/domain";

export interface Paged<T> {
  items: T[];
  meta?: PageMeta;
}

const PAGE_SIZE = 20;

export interface WalletSummary {
  balance: number;
  currency: "UZS";
  publicationPrice: number;
  chargeEnabled: boolean;
  testTopUpEnabled: boolean;
  topUpLimits: { min: number; max: number };
}

type Person = { _id: string; username: string; name: string; email?: string };

export interface WalletTx {
  _id: string;
  code: string;
  user: string | Person;
  type: TxType;
  direction: "credit" | "debit";
  amount: number;
  currency: "UZS";
  status: TxStatus;
  balanceAfter?: number;
  reason: string;
  description?: string;
  advertisement?: { _id: string; title: string; status: string } | null;
  relatedTransaction?: string;
  createdBy?: string | Person | null;
  provider?: string;
  isTest?: boolean;
  createdAt: string;
}

export interface WalletTxDetails extends WalletTx {
  related: WalletTx[];
}

export interface PaymentProvider {
  id: string;
  title: string;
  isTest: boolean;
  available: boolean;
}

export interface TopUpOrder {
  _id: string;
  code: string;
  amount: number;
  provider: string;
  status: TopUpStatus;
  isTest: boolean;
  failureReason: string | null;
  createdAt: string;
}

export interface TxFilters {
  type?: TxType;
  status?: TxStatus;
  q?: string;
}

const paged = async <T>(path: string, page: number, query: Record<string, string | undefined>, signal?: AbortSignal, limit = PAGE_SIZE): Promise<Paged<T>> => {
  const r = await apiFetch<T[]>(path, { query: { page, limit, ...query }, signal });
  return { items: r.data, meta: r.meta };
};

// ───────────── Пользователь ─────────────

export const getWallet = async (signal?: AbortSignal) => (await apiFetch<WalletSummary>("/wallet", { signal })).data;

export const listMyTransactions = (page: number, filters: TxFilters = {}, signal?: AbortSignal, limit?: number) =>
  paged<WalletTx>("/wallet/transactions", page, { ...filters }, signal, limit);

export const getMyTransaction = async (id: string, signal?: AbortSignal) => (await apiFetch<WalletTxDetails>(`/wallet/transactions/${encodeURIComponent(id)}`, { signal })).data;

export const listProviders = async (signal?: AbortSignal) => (await apiFetch<PaymentProvider[]>("/wallet/providers", { signal })).data;

export const createTopUp = async (amount: number, provider: string) =>
  (await apiFetch<{ order: TopUpOrder; payment: { action: "test_confirm" | "redirect"; url?: string } }>("/wallet/topups", { method: "POST", body: { amount, provider } })).data;

export const getTopUp = async (id: string) => (await apiFetch<TopUpOrder>(`/wallet/topups/${id}`)).data;

/** Только тестовый режим (development/test): backend отказывает в production. */
export const confirmTestTopUp = async (id: string, outcome: "success" | "fail") =>
  (await apiFetch<TopUpOrder>(`/wallet/topups/${id}/test-confirm`, { method: "POST", body: { outcome } })).data;

// ───────────── Администратор ─────────────

export type FinancePeriod = "today" | "7d" | "30d" | "all";

export interface FinanceSummary {
  period: FinancePeriod;
  periodTotals: { topups: number; testTopups: number; spent: number; refunds: number; revenue: number; adjustmentsIn: number; adjustmentsOut: number; paidPublications: number };
  topups: { today: number; week: number; month: number; all: number };
  revenue: { today: number; week: number; month: number; all: number };
  counts: { transactions: number; completed: number; failed: number };
  balances: { outstanding: number; wallets: number; funded: number };
}

export interface FinanceDay {
  date: string;
  topups: number;
  spent: number;
  refunds: number;
  revenue: number;
  transactions: number;
}

export const getFinanceSummary = async (period: FinancePeriod, signal?: AbortSignal) => (await apiFetch<FinanceSummary>("/admin/finance/summary", { query: { period }, signal })).data;

export const getFinanceDaily = async (period: FinancePeriod, signal?: AbortSignal) => (await apiFetch<{ days: FinanceDay[] }>("/admin/finance/daily", { query: { period }, signal })).data.days;

export const listAllTransactions = (page: number, filters: TxFilters & { userId?: string } = {}, signal?: AbortSignal) =>
  paged<WalletTx>("/admin/wallet/transactions", page, { ...filters }, signal);

export const getAnyTransaction = async (id: string, signal?: AbortSignal) => (await apiFetch<WalletTxDetails>(`/admin/wallet/transactions/${encodeURIComponent(id)}`, { signal })).data;

export const getUserWallet = async (userId: string, signal?: AbortSignal) =>
  (await apiFetch<{ user: User & { isBlocked?: boolean; createdAt?: string }; wallet: { balance: number } }>(`/admin/users/${userId}/wallet`, { signal })).data;

/** amount со знаком: плюс — зачисление, минус — списание. idempotencyKey защищает от двойной отправки. */
export const adjustBalance = async (userId: string, input: { amount: number; reason: string; idempotencyKey: string }) =>
  (await apiFetch<WalletTx>(`/admin/users/${userId}/wallet/adjustments`, { method: "POST", body: { ...input, confirm: true } })).data;

export const refundCharge = async (txId: string, reason: string) =>
  (await apiFetch<WalletTx>(`/admin/wallet/transactions/${txId}/refund`, { method: "POST", body: { reason, confirm: true } })).data;

/** Ключ повтора для одной формы корректировки. */
export const newIdempotencyKey = () => `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
