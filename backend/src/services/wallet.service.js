import mongoose from 'mongoose';
import config from '../config/env.js';
import Advertisement from '../models/Advertisement.js';
import TopUpOrder from '../models/TopUpOrder.js';
import User from '../models/User.js';
import Wallet, { WALLET_CURRENCY } from '../models/Wallet.js';
import WalletTransaction from '../models/WalletTransaction.js';
import ApiError from '../utils/ApiError.js';
import { buildPageMeta } from '../utils/pagination.js';
import { runInTransaction } from '../utils/transaction.js';
import { notifyUser } from './notification.service.js';
import { getProvider, listProviders } from './payments/index.js';

/**
 * ВНУТРЕННИЙ КОШЕЛЁК (UZS, целые сумы).
 *
 * Правила:
 *  - остаток меняется только функцией postEntry: условное атомарное обновление Wallet + запись в журнале
 *    WalletTransaction в одной транзакции MongoDB. Без поддержки транзакций (standalone mongod) — то же
 *    условное обновление и компенсация при ошибке записи журнала;
 *  - отрицательный остаток невозможен: списание выполняется только при balance ≥ amount;
 *  - каждое событие имеет idempotencyKey (уникальный индекс): повторная обработка не меняет остаток;
 *  - журнал неизменяем; исправление — новая связанная операция (refund / adjustment).
 */

/** Стоимость размещения одного объявления — бизнес-правило. */
export const PUBLICATION_PRICE = 500;
export const TOPUP_LIMITS = Object.freeze({ min: 1_000, max: 10_000_000 });
export const ADJUSTMENT_MAX = 10_000_000;
/** Защитный предел остатка одного кошелька */
export const MAX_BALANCE = 1_000_000_000;
const TOPUP_TTL_MS = 30 * 60 * 1000;
const MAX_PENDING_TOPUPS = 5;

const isAdmin = (user) => user?.role === 'admin';
export const formatUzs = (n) => `${Number(n).toLocaleString('ru-RU')} сум`;

export const insufficientFunds = (balance, price = PUBLICATION_PRICE) =>
  new ApiError(402, 'Insufficient wallet balance', {
    code: 'INSUFFICIENT_FUNDS',
    details: { balance, price, missing: Math.max(0, price - balance), currency: WALLET_CURRENCY },
  });

// ───────────── Кошелёк ─────────────

/** Кошелёк пользователя; создаётся с нулевым остатком при первом обращении. */
export const ensureWallet = async (userId, session = null) => {
  const upsert = () =>
    Wallet.findOneAndUpdate(
      { user: userId },
      { $setOnInsert: { balance: 0, currency: WALLET_CURRENCY } },
      { upsert: true, returnDocument: 'after', session }
    ).lean();
  try {
    return await upsert();
  } catch (err) {
    // Два параллельных upsert: второй получает E11000 — кошелёк уже создан
    if (err?.code === 11000) return upsert();
    throw err;
  }
};

export const getBalance = async (userId) => (await ensureWallet(userId)).balance;

/** Сводка для интерфейса пользователя. */
export const getWalletSummary = async (userId) => {
  const wallet = await ensureWallet(userId);
  return {
    balance: wallet.balance,
    currency: WALLET_CURRENCY,
    publicationPrice: PUBLICATION_PRICE,
    chargeEnabled: config.wallet.chargeEnabled,
    testTopUpEnabled: getProvider('test').available(),
    topUpLimits: TOPUP_LIMITS,
  };
};

// ───────────── Журнал ─────────────

/**
 * Проводка: изменение остатка + запись в журнале. Вызывается внутри runInTransaction (session)
 * или с session = null (без транзакций — с компенсацией).
 * Повтор с тем же idempotencyKey возвращает уже существующую запись (replay: true), остаток не меняется.
 */
const postEntry = async (entry, session = null) => {
  const { user, direction, amount, idempotencyKey } = entry;
  if (!Number.isSafeInteger(amount) || amount <= 0) throw ApiError.badRequest('Amount must be a positive integer');

  const existing = await WalletTransaction.findOne({ idempotencyKey }).session(session).lean();
  if (existing) return { tx: existing, replay: true };

  await ensureWallet(user, session);
  const delta = direction === 'credit' ? amount : -amount;
  const condition = direction === 'credit' ? { balance: { $lte: MAX_BALANCE - amount } } : { balance: { $gte: amount } };
  const wallet = await Wallet.findOneAndUpdate({ user, ...condition }, { $inc: { balance: delta } }, { returnDocument: 'after', session }).lean();
  if (!wallet) {
    const current = await Wallet.findOne({ user }).session(session).lean();
    if (direction === 'debit') throw insufficientFunds(current?.balance ?? 0, amount);
    throw ApiError.unprocessable('Wallet balance limit exceeded', { code: 'WALLET_LIMIT' });
  }

  try {
    const [tx] = await WalletTransaction.create([{ ...entry, currency: WALLET_CURRENCY, status: 'completed', balanceAfter: wallet.balance }], { session });
    return { tx: tx.toObject(), replay: false };
  } catch (err) {
    if (!session) {
      // Без транзакции: журнал не записан — возвращаем остаток (условие не нужно: это откат нашей же проводки)
      await Wallet.updateOne({ user }, { $inc: { balance: -delta } });
      if (err?.code === 11000) {
        const again = await WalletTransaction.findOne({ idempotencyKey }).lean();
        if (again) return { tx: again, replay: true };
      }
    }
    if (err?.code === 11000) throw ApiError.conflict('This operation has already been processed', { code: 'DUPLICATE_OPERATION' });
    throw err;
  }
};

/** Запись о неуспешной операции (остаток не меняется). Возвращает false, если такая запись уже есть. */
const recordFailed = async (entry) => {
  try {
    await WalletTransaction.create({ ...entry, currency: WALLET_CURRENCY, status: 'failed' });
    return true;
  } catch (err) {
    if (err?.code === 11000) return false;
    throw err;
  }
};

/**
 * Проводка в собственной транзакции. Кошелёк создаётся заранее, вне транзакции: конфликт двух
 * параллельных созданий (E11000) внутри транзакции прервал бы её.
 */
const runEntry = async (entry) => {
  await ensureWallet(entry.user);
  return runInTransaction((session) => postEntry(entry, session));
};

// ───────────── Списание за размещение ─────────────

/**
 * Быстрая проверка до начала публикации (не резерв!). Окончательная проверка — атомарно при списании.
 * При нехватке средств фиксирует неуспешную операцию (один раз на сессию публикации) и уведомляет.
 */
export const assertCanAffordPublication = async (user, publicationSessionId) => {
  if (!config.wallet.chargeEnabled) return;
  const balance = await getBalance(user._id);
  if (balance >= PUBLICATION_PRICE) return;
  const recorded = await recordFailed({
    user: user._id,
    type: 'charge',
    direction: 'debit',
    amount: PUBLICATION_PRICE,
    reason: 'Размещение объявления',
    description: 'Недостаточно средств',
    publicationSession: publicationSessionId,
    idempotencyKey: `charge-failed:${publicationSessionId}`,
  });
  if (recorded) {
    await notifyUser(
      user._id,
      'Недостаточно средств',
      `Для размещения объявления нужно ${formatUzs(PUBLICATION_PRICE)}, на балансе ${formatUzs(balance)}. Пополните кошелёк, чтобы продолжить.`
    );
  }
  throw insufficientFunds(balance);
};

/**
 * Списание 500 сумов за размещение. Вызывается ВНУТРИ транзакции создания объявления, поэтому
 * при любой ошибке размещения списание откатывается вместе с ним. Ключ — ID объявления:
 * одно объявление — одно списание (а одно объявление на сессию публикации гарантирует уникальный индекс).
 * Возвращает null, если списание выключено (WALLET_CHARGE_ENABLED=false).
 */
export const chargeForPublication = async ({ userId, advertisementId, publicationSessionId, title }, session = null) => {
  if (!config.wallet.chargeEnabled) return null;
  const { tx } = await postEntry(
    {
      user: userId,
      type: 'charge',
      direction: 'debit',
      amount: PUBLICATION_PRICE,
      reason: 'Размещение объявления',
      description: title ? `«${String(title).slice(0, 120)}»` : undefined,
      advertisement: advertisementId,
      publicationSession: publicationSessionId,
      idempotencyKey: `charge:${advertisementId}`,
    },
    session
  );
  return tx;
};

/**
 * Только без транзакций MongoDB: размещение не завершилось после списания — возвращаем деньги
 * связанной операцией (журнал не переписывается).
 */
export const reverseCharge = async (charge) =>
  runEntry({
    user: charge.user,
    type: 'refund',
    direction: 'credit',
    amount: charge.amount,
    reason: 'Отмена списания: размещение не завершено',
    advertisement: charge.advertisement,
    publicationSession: charge.publicationSession,
    relatedTransaction: charge._id,
    idempotencyKey: `reversal:${charge._id}`,
  });

export const notifyCharged = (userId, tx) =>
  notifyUser(userId, 'Оплата размещения', `Списано ${formatUzs(tx.amount)} за размещение объявления ${tx.description ?? ''}. Остаток: ${formatUzs(tx.balanceAfter)}.`.replace(' .', '.'));

// ───────────── Пополнение ─────────────

const orderView = (o) => ({
  _id: o._id,
  code: o.code,
  amount: o.amount,
  currency: o.currency,
  provider: o.provider,
  status: o.status,
  isTest: o.isTest,
  transaction: o.transaction ?? null,
  failureReason: o.failureReason ?? null,
  paidAt: o.paidAt ?? null,
  expiresAt: o.expiresAt,
  createdAt: o.createdAt,
});

export const getProviders = () => listProviders();

export const createTopUp = async (user, { amount, provider: providerId }) => {
  if (user.isBlocked) throw ApiError.forbidden('Account is blocked');
  if (!Number.isSafeInteger(amount) || amount < TOPUP_LIMITS.min || amount > TOPUP_LIMITS.max) {
    throw ApiError.badRequest(`amount must be between ${TOPUP_LIMITS.min} and ${TOPUP_LIMITS.max} UZS`);
  }
  const provider = getProvider(providerId);
  if (!provider) throw ApiError.badRequest('Unknown payment provider');
  if (!provider.available()) throw ApiError.unprocessable('This payment method is not available yet', { code: 'PROVIDER_UNAVAILABLE' });

  const open = await TopUpOrder.countDocuments({ user: user._id, status: 'pending', expiresAt: { $gt: new Date() } });
  if (open >= MAX_PENDING_TOPUPS) throw new ApiError(429, 'Too many unfinished top-ups. Finish or wait for the existing ones.');

  const order = await TopUpOrder.create({
    user: user._id,
    amount,
    provider: provider.id,
    isTest: provider.isTest,
    expiresAt: new Date(Date.now() + TOPUP_TTL_MS),
  });
  const payment = await provider.createPayment(order);
  return { order: orderView(order), payment };
};

/** Просроченный незавершённый заказ переводится в expired при чтении. */
const expireIfDue = async (order) => {
  if (order.status !== 'pending' || order.expiresAt > new Date()) return order;
  return (await TopUpOrder.findOneAndUpdate({ _id: order._id, status: 'pending' }, { $set: { status: 'expired' } }, { returnDocument: 'after' }).lean()) ?? order;
};

export const getTopUp = async (user, orderId) => {
  const order = await TopUpOrder.findOne({ _id: orderId, user: user._id }).lean();
  if (!order) throw ApiError.notFound('Top-up not found');
  return orderView(await expireIfDue(order));
};

/**
 * Зачисление по заказу: pending → paid и проводка — атомарно. Повторный вызов (повторное уведомление
 * провайдера) не зачисляет сумму второй раз. Точка входа и для будущих провайдеров.
 */
export const completeTopUp = async (orderId, { providerPaymentId } = {}) => {
  const owner = await TopUpOrder.findById(orderId).select('user').lean();
  if (!owner) throw ApiError.notFound('Top-up not found');
  await ensureWallet(owner.user);
  const result = await runInTransaction(async (session) => {
    const now = new Date();
    const order = await TopUpOrder.findOneAndUpdate(
      { _id: orderId, status: 'pending', expiresAt: { $gt: now } },
      { $set: { status: 'paid', paidAt: now, ...(providerPaymentId ? { providerPaymentId } : {}) } },
      { returnDocument: 'after', session }
    ).lean();
    if (!order) {
      const current = await TopUpOrder.findById(orderId).session(session).lean();
      if (current?.status === 'paid') return { order: current, replay: true };
      throw ApiError.conflict('Top-up is not awaiting payment', { code: 'TOPUP_NOT_PENDING' });
    }
    // Тестовые деньги никогда не зачисляются в production
    if (order.isTest && config.isProduction) throw ApiError.forbidden('Test top-ups are disabled in production');

    try {
      const { tx } = await postEntry(
        {
          user: order.user,
          type: 'topup',
          direction: 'credit',
          amount: order.amount,
          reason: order.isTest ? 'Тестовое пополнение' : 'Пополнение баланса',
          description: order.isTest ? 'Тестовый режим: без настоящих денег' : undefined,
          provider: order.provider,
          topUpOrder: order._id,
          isTest: order.isTest,
          idempotencyKey: `topup:${order._id}`,
        },
        session
      );
      await TopUpOrder.updateOne({ _id: order._id }, { $set: { transaction: tx._id } }, { session });
      return { order: { ...order, transaction: tx._id }, tx, replay: false };
    } catch (err) {
      if (!session) {
        await TopUpOrder.updateOne({ _id: order._id, status: 'paid', transaction: { $exists: false } }, { $set: { status: 'pending' }, $unset: { paidAt: 1 } });
      }
      throw err;
    }
  });

  if (!result.replay) {
    await notifyUser(
      result.order.user,
      result.order.isTest ? 'Тестовое пополнение' : 'Баланс пополнен',
      `Зачислено ${formatUzs(result.order.amount)}. Баланс: ${formatUzs(result.tx.balanceAfter)}.${result.order.isTest ? ' Тестовый режим: без настоящих денег.' : ''}`
    );
  }
  return result;
};

/** Неуспешная оплата: заказ закрывается, в истории — операция со статусом «ошибка», остаток не меняется. */
export const failTopUp = async (orderId, reason = 'Платёж не прошёл') => {
  const order = await TopUpOrder.findOneAndUpdate(
    { _id: orderId, status: 'pending' },
    { $set: { status: 'failed', failureReason: reason } },
    { returnDocument: 'after' }
  ).lean();
  if (!order) throw ApiError.conflict('Top-up is not awaiting payment', { code: 'TOPUP_NOT_PENDING' });
  await recordFailed({
    user: order.user,
    type: 'topup',
    direction: 'credit',
    amount: order.amount,
    reason: order.isTest ? 'Тестовое пополнение' : 'Пополнение баланса',
    description: reason,
    provider: order.provider,
    topUpOrder: order._id,
    isTest: order.isTest,
    idempotencyKey: `topup-failed:${order._id}`,
  });
  await notifyUser(order.user, 'Ошибка пополнения', `Пополнение на ${formatUzs(order.amount)} не выполнено: ${reason}. Баланс не изменился.`);
  return order;
};

/** Тестовый режим (только development/test): пользователь сам подтверждает или отклоняет свой тестовый заказ. */
export const confirmTestTopUp = async (user, orderId, outcome) => {
  if (!getProvider('test').available()) throw ApiError.forbidden('Test top-ups are disabled', { code: 'TEST_TOPUP_DISABLED' });
  const order = await TopUpOrder.findOne({ _id: orderId, user: user._id }).lean();
  if (!order) throw ApiError.notFound('Top-up not found');
  if (!order.isTest || order.provider !== 'test') throw ApiError.forbidden('Only test top-ups can be confirmed this way');
  if (outcome === 'fail') return orderView(await failTopUp(order._id, 'Тестовая оплата отклонена'));
  const { order: paid } = await completeTopUp(order._id);
  return orderView(paid);
};

// ───────────── История ─────────────

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const buildTxFilter = ({ userId, type, status, q, from, to }) => {
  const filter = {};
  if (userId) filter.user = new mongoose.Types.ObjectId(String(userId));
  if (type) filter.type = type;
  if (status) filter.status = status;
  if (q) filter.code = new RegExp(`^${escapeRegex(q.trim().toUpperCase())}`);
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) filter.createdAt.$lte = new Date(to);
  }
  return filter;
};

const TX_PUBLIC_FIELDS = '-idempotencyKey -__v';

export const listTransactions = async (query, pagination, { admin = false } = {}) => {
  const filter = buildTxFilter(query);
  let find = WalletTransaction.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip(pagination.skip)
    .limit(pagination.limit)
    .select(TX_PUBLIC_FIELDS)
    .populate('advertisement', 'title status');
  if (admin) find = find.populate('user', 'username name email').populate('createdBy', 'username name');
  const [items, total] = await Promise.all([find.lean(), WalletTransaction.countDocuments(filter)]);
  if (admin) {
    // Для кнопки возврата: какие списания на странице уже возвращены
    const charges = items.filter((t) => t.type === 'charge' && t.status === 'completed').map((t) => t._id);
    const refunds = charges.length
      ? await WalletTransaction.find({ type: 'refund', relatedTransaction: { $in: charges } }).select('relatedTransaction code').lean()
      : [];
    const byCharge = new Map(refunds.map((r) => [String(r.relatedTransaction), r.code]));
    for (const t of items) if (byCharge.has(String(t._id))) t.refundedBy = byCharge.get(String(t._id));
  }
  return { items, meta: buildPageMeta(pagination, total) };
};

/** Операция по ID записи или читаемому коду. Пользователь видит только свои. */
export const getTransaction = async (viewer, idOrCode) => {
  const byId = mongoose.isValidObjectId(idOrCode) ? { _id: idOrCode } : { code: String(idOrCode).toUpperCase() };
  const filter = isAdmin(viewer) ? byId : { ...byId, user: viewer._id };
  let find = WalletTransaction.findOne(filter).select(TX_PUBLIC_FIELDS).populate('advertisement', 'title status');
  if (isAdmin(viewer)) find = find.populate('user', 'username name email').populate('createdBy', 'username name');
  const tx = await find.lean();
  if (!tx) throw ApiError.notFound('Transaction not found');
  const related = await WalletTransaction.find({ $or: [{ relatedTransaction: tx._id }, ...(tx.relatedTransaction ? [{ _id: tx.relatedTransaction }] : [])] })
    .select(TX_PUBLIC_FIELDS)
    .sort({ createdAt: 1 })
    .lean();
  return { ...tx, related };
};

// ───────────── Администратор ─────────────

/** Пользователь и его кошелёк для админ-панели. */
export const getUserWallet = async (userId) => {
  const user = await User.findById(userId);
  if (!user) throw ApiError.notFound('User not found');
  const wallet = await ensureWallet(user._id);
  return { user: user.toJSON(), wallet: { balance: wallet.balance, currency: wallet.currency, createdAt: wallet.createdAt, updatedAt: wallet.updatedAt } };
};

/**
 * Ручная корректировка остатка администратором: обязательная причина, ID администратора в журнале,
 * уведомление пользователю. Уменьшить остаток ниже нуля нельзя. Повтор с тем же ключом не применяется дважды.
 */
export const adjustBalance = async (admin, userId, { amount, reason, idempotencyKey }) => {
  if (!Number.isSafeInteger(amount) || amount === 0 || Math.abs(amount) > ADJUSTMENT_MAX) {
    throw ApiError.badRequest(`amount must be a non-zero integer up to ${ADJUSTMENT_MAX} UZS`);
  }
  const target = await User.exists({ _id: userId });
  if (!target) throw ApiError.notFound('User not found');

  const { tx, replay } = await runEntry({
    user: userId,
    type: 'adjustment',
    direction: amount > 0 ? 'credit' : 'debit',
    amount: Math.abs(amount),
    reason: 'Корректировка баланса администратором',
    description: reason,
    createdBy: admin._id,
    idempotencyKey: `adjust:${admin._id}:${idempotencyKey}`,
  });
  if (!replay) {
    await notifyUser(
      userId,
      'Корректировка баланса',
      `Администратор ${amount > 0 ? 'зачислил' : 'списал'} ${formatUzs(Math.abs(amount))}. Причина: ${reason}. Баланс: ${formatUzs(tx.balanceAfter)}.`
    );
  }
  return { transaction: tx, duplicate: replay };
};

/**
 * Возврат списания за размещение — вручную администратором, только для объявления, отклонённого
 * модерацией. Один возврат на списание (ключ refund:<ID списания>).
 */
export const refundCharge = async (admin, transactionId, { reason }) => {
  const charge = await WalletTransaction.findOne({ _id: transactionId, type: 'charge', status: 'completed' }).lean();
  if (!charge) throw ApiError.notFound('Completed charge not found');
  const ad = charge.advertisement ? await Advertisement.findById(charge.advertisement).select('status title').lean() : null;
  if (!ad || ad.status !== 'rejected') {
    throw ApiError.unprocessable('Only charges for advertisements rejected by moderation can be refunded', { code: 'REFUND_NOT_ALLOWED' });
  }
  const { tx, replay } = await runEntry({
    user: charge.user,
    type: 'refund',
    direction: 'credit',
    amount: charge.amount,
    reason: 'Возврат за отклонённое объявление',
    description: reason,
    advertisement: charge.advertisement,
    publicationSession: charge.publicationSession,
    relatedTransaction: charge._id,
    createdBy: admin._id,
    idempotencyKey: `refund:${charge._id}`,
  });
  if (replay) throw ApiError.conflict('This charge has already been refunded', { code: 'ALREADY_REFUNDED' });
  await notifyUser(charge.user, 'Возврат средств', `Возвращено ${formatUzs(tx.amount)} за отклонённое объявление «${ad.title}». Баланс: ${formatUzs(tx.balanceAfter)}.`);
  return tx;
};
