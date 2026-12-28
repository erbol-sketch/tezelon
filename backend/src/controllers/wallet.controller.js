import * as finance from '../services/finance.service.js';
import * as wallet from '../services/wallet.service.js';
import ApiResponse from '../utils/ApiResponse.js';
import asyncHandler from '../utils/asyncHandler.js';
import { getPagination } from '../utils/pagination.js';

// ───── Пользователь (всегда свой кошелёк: пользователь берётся из JWT) ─────

export const summary = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, await wallet.getWalletSummary(req.user._id));
});

export const transactions = asyncHandler(async (req, res) => {
  const q = req.validated.query;
  const { items, meta } = await wallet.listTransactions({ ...q, userId: req.user._id }, getPagination(q));
  ApiResponse.ok(res, items, 'OK', meta);
});

export const transaction = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, await wallet.getTransaction(req.user, req.validated.params.id));
});

export const providers = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, wallet.getProviders());
});

export const createTopUp = asyncHandler(async (req, res) => {
  ApiResponse.created(res, await wallet.createTopUp(req.user, req.validated.body), 'Top-up created');
});

export const getTopUp = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, await wallet.getTopUp(req.user, req.validated.params.id));
});

export const confirmTestTopUp = asyncHandler(async (req, res) => {
  const order = await wallet.confirmTestTopUp(req.user, req.validated.params.id, req.validated.body.outcome);
  ApiResponse.ok(res, order, order.status === 'paid' ? 'Test top-up completed' : 'Test top-up failed');
});

// ───── Администратор ─────

export const financeSummary = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, await finance.getFinanceSummary(req.validated.query.period ?? '30d'));
});

export const financeDaily = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, await finance.getFinanceDaily(req.validated.query.period ?? '30d'));
});

export const adminTransactions = asyncHandler(async (req, res) => {
  const q = req.validated.query;
  const { items, meta } = await wallet.listTransactions(q, getPagination(q), { admin: true });
  ApiResponse.ok(res, items, 'OK', meta);
});

export const adminTransaction = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, await wallet.getTransaction(req.user, req.validated.params.id));
});

export const adminUserWallet = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, await wallet.getUserWallet(req.validated.params.id));
});

export const adjustBalance = asyncHandler(async (req, res) => {
  const result = await wallet.adjustBalance(req.user, req.validated.params.id, req.validated.body);
  if (result.duplicate) return ApiResponse.ok(res, result.transaction, 'Adjustment was already applied');
  ApiResponse.created(res, result.transaction, 'Balance adjusted');
});

export const refundCharge = asyncHandler(async (req, res) => {
  ApiResponse.created(res, await wallet.refundCharge(req.user, req.validated.params.id, req.validated.body), 'Charge refunded');
});
