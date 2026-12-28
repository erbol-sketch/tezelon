import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import config from '../src/config/env.js';
import { detectTransactionSupport, overrideTransactionSupport, supportsTransactions } from '../src/config/db.js';
import Advertisement from '../src/models/Advertisement.js';
import Notification from '../src/models/Notification.js';
import PublicationSession from '../src/models/PublicationSession.js';
import TopUpOrder from '../src/models/TopUpOrder.js';
import Wallet from '../src/models/Wallet.js';
import WalletTransaction from '../src/models/WalletTransaction.js';
import { getFinanceDaily, startOfDay } from '../src/services/finance.service.js';
import { PUBLICATION_PRICE } from '../src/services/wallet.service.js';
import {
  api,
  auth,
  createApprovedLocation,
  createUser,
  createVerifiedSession,
  getCategoryId,
  postAdvertisement,
  publishAdvertisement,
  TEST_POINT,
} from './helpers.js';

const W = '/api/v1/wallet';
const A = '/api/v1/admin';

/** Тестовое пополнение через API (создание заказа + подтверждение). */
const topUp = async (token, amount) => {
  const created = await api().post(`${W}/topups`).set(auth(token)).send({ amount, provider: 'test' });
  if (created.status !== 201) throw new Error(`topUp create: ${created.status} ${JSON.stringify(created.body)}`);
  const confirmed = await api().post(`${W}/topups/${created.body.data.order._id}/test-confirm`).set(auth(token)).send({ outcome: 'success' });
  if (confirmed.status !== 200) throw new Error(`topUp confirm: ${confirmed.status} ${JSON.stringify(confirmed.body)}`);
  return confirmed.body.data;
};

const balanceOf = async (userId) => (await Wallet.findOne({ user: userId }).lean())?.balance ?? 0;

/** Остаток кошелька обязан совпадать с суммой завершённых операций журнала. */
const expectLedgerConsistent = async (userId) => {
  const txs = await WalletTransaction.find({ user: userId, status: 'completed' }).lean();
  const sum = txs.reduce((s, t) => s + (t.direction === 'credit' ? t.amount : -t.amount), 0);
  expect(await balanceOf(userId)).toBe(sum);
  expect(sum).toBeGreaterThanOrEqual(0);
};

const adBody = async (publicationSessionId, overrides = {}) => ({
  publicationSessionId,
  title: 'Plumber services',
  description: 'Fast and reliable',
  categoryId: await getCategoryId(),
  type: 'virtual_paper',
  ...overrides,
});

let prevCharge;
beforeEach(() => {
  prevCharge = config.wallet.chargeEnabled;
  config.wallet.chargeEnabled = true;
});
afterEach(() => {
  config.wallet.chargeEnabled = prevCharge;
  config.advertisements.requireApproval = true;
});

// ─────────────────────────── Кошелёк и пополнение ───────────────────────────
describe('Wallet: balance and test top-up', () => {
  it('requires authentication', async () => {
    expect((await api().get(W)).status).toBe(401);
    expect((await api().get(`${W}/transactions`)).status).toBe(401);
    expect((await api().post(`${W}/topups`).send({ amount: 5000, provider: 'test' })).status).toBe(401);
  });

  it('creates a wallet with zero balance on first access', async () => {
    const { user, token } = await createUser();
    const res = await api().get(W).set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ balance: 0, currency: 'UZS', publicationPrice: 500, chargeEnabled: true, testTopUpEnabled: true });
    expect(await Wallet.countDocuments({ user: user._id })).toBe(1);
    // повторное обращение не создаёт второй кошелёк
    await Promise.all([api().get(W).set(auth(token)), api().get(W).set(auth(token))]);
    expect(await Wallet.countDocuments({ user: user._id })).toBe(1);
  });

  it('test top-up credits the balance once, records a test ledger entry and notifies', async () => {
    const { user, token } = await createUser();
    const order = await topUp(token, 5000);
    expect(order).toMatchObject({ status: 'paid', isTest: true, amount: 5000 });
    expect((await api().get(W).set(auth(token))).body.data.balance).toBe(5000);

    const tx = await WalletTransaction.findOne({ user: user._id }).lean();
    expect(tx).toMatchObject({ type: 'topup', direction: 'credit', status: 'completed', amount: 5000, isTest: true, balanceAfter: 5000 });
    expect(tx.code).toMatch(/^TX-/);

    // повторное подтверждение того же заказа ничего не зачисляет
    const again = await api().post(`${W}/topups/${order._id}/test-confirm`).set(auth(token)).send({ outcome: 'success' });
    expect(again.status).toBe(200);
    expect(await balanceOf(user._id)).toBe(5000);
    expect(await WalletTransaction.countDocuments({ user: user._id })).toBe(1);

    const notes = await Notification.find({ user: user._id }).lean();
    expect(notes.map((n) => n.title)).toEqual(['Тестовое пополнение']);
    await expectLedgerConsistent(user._id);
  });

  it('parallel confirmations of one order credit exactly once', async () => {
    const { user, token } = await createUser();
    const created = await api().post(`${W}/topups`).set(auth(token)).send({ amount: 3000, provider: 'test' });
    const id = created.body.data.order._id;
    const res = await Promise.all(
      Array.from({ length: 8 }, () => api().post(`${W}/topups/${id}/test-confirm`).set(auth(token)).send({ outcome: 'success' }))
    );
    expect(res.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(1);
    expect(await balanceOf(user._id)).toBe(3000);
    expect(await WalletTransaction.countDocuments({ user: user._id, type: 'topup' })).toBe(1);
  });

  it('failed test payment leaves the balance unchanged and shows a failed entry', async () => {
    const { user, token } = await createUser();
    const created = await api().post(`${W}/topups`).set(auth(token)).send({ amount: 2000, provider: 'test' });
    const res = await api().post(`${W}/topups/${created.body.data.order._id}/test-confirm`).set(auth(token)).send({ outcome: 'fail' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('failed');
    expect(await balanceOf(user._id)).toBe(0);
    const tx = await WalletTransaction.findOne({ user: user._id }).lean();
    expect(tx).toMatchObject({ type: 'topup', status: 'failed', amount: 2000 });
    // закрытый заказ нельзя потом подтвердить
    const later = await api().post(`${W}/topups/${created.body.data.order._id}/test-confirm`).set(auth(token)).send({ outcome: 'success' });
    expect(later.status).toBe(409);
    expect(await balanceOf(user._id)).toBe(0);
  });

  it('validates the amount and the provider; real providers are not connected', async () => {
    const { token } = await createUser();
    for (const amount of [0, -100, 999, 10_000_001, 1500.5, '1e4', 'abc']) {
      expect((await api().post(`${W}/topups`).set(auth(token)).send({ amount, provider: 'test' })).status).toBe(400);
    }
    expect((await api().post(`${W}/topups`).set(auth(token)).send({ amount: 5000, provider: 'nope' })).status).toBe(400);
    for (const provider of ['payme', 'click', 'uzum']) {
      const res = await api().post(`${W}/topups`).set(auth(token)).send({ amount: 5000, provider });
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('PROVIDER_UNAVAILABLE');
    }
    const providers = await api().get(`${W}/providers`).set(auth(token));
    expect(providers.body.data.find((p) => p.id === 'payme')).toMatchObject({ available: false });
  });

  it('a user cannot see or confirm someone else\'s top-up or transaction', async () => {
    const a = await createUser();
    const b = await createUser();
    const created = await api().post(`${W}/topups`).set(auth(a.token)).send({ amount: 5000, provider: 'test' });
    const id = created.body.data.order._id;
    expect((await api().get(`${W}/topups/${id}`).set(auth(b.token))).status).toBe(404);
    expect((await api().post(`${W}/topups/${id}/test-confirm`).set(auth(b.token)).send({ outcome: 'success' })).status).toBe(404);
    await topUp(a.token, 5000);
    const tx = await WalletTransaction.findOne({ user: a.user._id }).lean();
    expect((await api().get(`${W}/transactions/${tx._id}`).set(auth(b.token))).status).toBe(404);
    expect((await api().get(`${W}/transactions/${tx.code}`).set(auth(a.token))).status).toBe(200);
    expect((await api().get(`${W}/transactions`).set(auth(b.token))).body.data).toEqual([]);
  });

  it('test top-up is impossible when disabled (production behaviour)', async () => {
    const { user, token } = await createUser();
    const created = await api().post(`${W}/topups`).set(auth(token)).send({ amount: 5000, provider: 'test' });
    const prev = config.wallet.testTopUpEnabled;
    config.wallet.testTopUpEnabled = false;
    try {
      const res = await api().post(`${W}/topups/${created.body.data.order._id}/test-confirm`).set(auth(token)).send({ outcome: 'success' });
      expect(res.status).toBe(403);
      expect((await api().post(`${W}/topups`).set(auth(token)).send({ amount: 5000, provider: 'test' })).status).toBe(422);
      expect((await api().get(`${W}/providers`).set(auth(token))).body.data.some((p) => p.id === 'test')).toBe(false);
    } finally {
      config.wallet.testTopUpEnabled = prev;
    }
    expect(await balanceOf(user._id)).toBe(0);
  });

  it('test orders are never credited in production even if confirmed', async () => {
    const { user, token } = await createUser();
    const created = await api().post(`${W}/topups`).set(auth(token)).send({ amount: 5000, provider: 'test' });
    const { completeTopUp } = await import('../src/services/wallet.service.js');
    config.isProduction = true;
    try {
      await expect(completeTopUp(created.body.data.order._id)).rejects.toMatchObject({ statusCode: 403 });
    } finally {
      config.isProduction = false;
    }
    expect(await balanceOf(user._id)).toBe(0);
    expect((await TopUpOrder.findById(created.body.data.order._id).lean()).status).toBe('pending');
  });

  it('expired orders cannot be paid', async () => {
    const { user, token } = await createUser();
    const created = await api().post(`${W}/topups`).set(auth(token)).send({ amount: 5000, provider: 'test' });
    await TopUpOrder.collection.updateOne({ _id: TopUpOrder.castObject({ _id: created.body.data.order._id })._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await api().post(`${W}/topups/${created.body.data.order._id}/test-confirm`).set(auth(token)).send({ outcome: 'success' });
    expect(res.status).toBe(409);
    expect((await api().get(`${W}/topups/${created.body.data.order._id}`).set(auth(token))).body.data.status).toBe('expired');
    expect(await balanceOf(user._id)).toBe(0);
  });
});

// ─────────────────────────── Списание 500 сумов ───────────────────────────
describe('Publication charge: 500 UZS', () => {
  const setup = async () => {
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const location = await createApprovedLocation(admin.token);
    return { admin, author, location };
  };

  it('a successful publication charges exactly 500 UZS with the ad ID and reason', async () => {
    const { author, location } = await setup();
    await topUp(author.token, 1000);
    const res = await publishAdvertisement(author.token, location);
    expect(res.status).toBe(201);
    expect(await balanceOf(author.user._id)).toBe(500);
    const charge = await WalletTransaction.findOne({ user: author.user._id, type: 'charge' }).lean();
    expect(charge).toMatchObject({ direction: 'debit', amount: PUBLICATION_PRICE, status: 'completed', reason: 'Размещение объявления', balanceAfter: 500 });
    expect(String(charge.advertisement)).toBe(res.body.data._id);
    const titles = (await Notification.find({ user: author.user._id }).lean()).map((n) => n.title);
    expect(titles).toContain('Оплата размещения');
    await expectLedgerConsistent(author.user._id);
  });

  it('the client cannot set the price', async () => {
    const { author, location } = await setup();
    await topUp(author.token, 1000);
    const sid = await createVerifiedSession(author.token, location);
    const res = await postAdvertisement(author.token, { ...(await adBody(sid)), amount: 1, price: 1 });
    expect(res.status).toBe(201);
    expect(await balanceOf(author.user._id)).toBe(500);
  });

  it('insufficient funds: no advertisement, session stays usable, clear error with the missing amount', async () => {
    const { author, location } = await setup();
    const sid = await createVerifiedSession(author.token, location);
    const res = await postAdvertisement(author.token, await adBody(sid));
    expect(res.status).toBe(402);
    expect(res.body.code).toBe('INSUFFICIENT_FUNDS');
    expect(res.body.errors).toMatchObject({ balance: 0, price: 500, missing: 500, currency: 'UZS' });
    expect(await Advertisement.countDocuments()).toBe(0);
    expect((await PublicationSession.findById(sid).lean()).status).toBe('verified');
    expect(await balanceOf(author.user._id)).toBe(0);

    // повторная попытка без денег не плодит записи/уведомления
    await postAdvertisement(author.token, await adBody(sid));
    expect(await WalletTransaction.countDocuments({ user: author.user._id, status: 'failed', type: 'charge' })).toBe(1);
    expect(await Notification.countDocuments({ user: author.user._id, title: 'Недостаточно средств' })).toBe(1);

    // после пополнения та же сессия (та же форма) публикуется
    await topUp(author.token, 1000);
    const ok = await postAdvertisement(author.token, await adBody(sid));
    expect(ok.status).toBe(201);
    expect(await balanceOf(author.user._id)).toBe(500);
    await expectLedgerConsistent(author.user._id);
  });

  it('a partial balance reports the missing amount', async () => {
    const { author, admin, location } = await setup();
    await api()
      .post(`${A}/users/${author.user._id}/wallet/adjustments`)
      .set(auth(admin.token))
      .send({ amount: 300, reason: 'Начальный бонус', confirm: true, idempotencyKey: 'bonus-0001' });
    const sid = await createVerifiedSession(author.token, location);
    const res = await postAdvertisement(author.token, await adBody(sid));
    expect(res.status).toBe(402);
    expect(res.body.errors).toMatchObject({ balance: 300, missing: 200 });
  });

  it('a repeated request for the same session never charges twice', async () => {
    const { author, location } = await setup();
    await topUp(author.token, 5000);
    const sid = await createVerifiedSession(author.token, location);
    const first = await postAdvertisement(author.token, await adBody(sid));
    const second = await postAdvertisement(author.token, await adBody(sid));
    expect(first.status).toBe(201);
    expect(second.status).not.toBe(201);
    expect(await balanceOf(author.user._id)).toBe(4500);
    expect(await WalletTransaction.countDocuments({ type: 'charge', status: 'completed' })).toBe(1);
  });

  it('editing or deleting an advertisement does not charge', async () => {
    const { author, location } = await setup();
    await topUp(author.token, 1000);
    const res = await publishAdvertisement(author.token, location);
    const id = res.body.data._id;
    expect((await api().patch(`/api/v1/advertisements/${id}`).set(auth(author.token)).send({ title: 'New title here' })).status).toBe(200);
    expect(await balanceOf(author.user._id)).toBe(500);
    await api().delete(`/api/v1/advertisements/${id}`).set(auth(author.token));
    expect(await balanceOf(author.user._id)).toBe(500);
    expect(await WalletTransaction.countDocuments({ type: 'charge' })).toBe(1);
  });

  it('a failed publication (location full) does not charge', async () => {
    const { admin, author } = await setup();
    const tiny = await createApprovedLocation(admin.token, { maxAdvertisements: 1, latitude: TEST_POINT.latitude + 0.01 });
    config.advertisements.requireApproval = false;
    await topUp(author.token, 5000);
    expect((await publishAdvertisement(author.token, tiny)).status).toBe(201);
    const sid = await createVerifiedSession(author.token, tiny);
    const res = await postAdvertisement(author.token, await adBody(sid));
    expect(res.status).toBe(409);
    expect(await balanceOf(author.user._id)).toBe(4500);
    expect(await WalletTransaction.countDocuments({ type: 'charge', status: 'completed' })).toBe(1);
    await expectLedgerConsistent(author.user._id);
  });

  it('a database error while creating the advertisement rolls the charge back', async () => {
    const { author, location } = await setup();
    await topUp(author.token, 1000);
    const spy = vi.spyOn(Advertisement, 'create').mockRejectedValueOnce(new Error('simulated DB failure'));
    try {
      const res = await publishAdvertisement(author.token, location);
      expect(res.status).toBe(500);
    } finally {
      spy.mockRestore();
    }
    expect(await balanceOf(author.user._id)).toBe(1000);
    expect(await WalletTransaction.countDocuments({ type: 'charge', status: 'completed' })).toBe(0);
    await expectLedgerConsistent(author.user._id);
  });

  it('charging is skipped when WALLET_CHARGE_ENABLED is off', async () => {
    const { author, location } = await setup();
    config.wallet.chargeEnabled = false;
    const res = await publishAdvertisement(author.token, location);
    expect(res.status).toBe(201);
    expect(await WalletTransaction.countDocuments()).toBe(0);
  });
});

describe.each([
  ['with transactions', true],
  ['without transactions (standalone fallback)', false],
])('Publication charge concurrency %s', { timeout: 240_000 }, (_name, withTx) => {
  beforeEach(() => {
    if (!withTx) overrideTransactionSupport(false);
  });
  afterEach(async () => {
    await detectTransactionSupport();
  });

  it('parallel publications never overdraw: 700 UZS pays for exactly 1 of 3', async () => {
    expect(supportsTransactions()).toBe(withTx);
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const location = await createApprovedLocation(admin.token);
    await topUp(author.token, 1000);
    await api()
      .post(`${A}/users/${author.user._id}/wallet/adjustments`)
      .set(auth(admin.token))
      .send({ amount: -300, reason: 'Подготовка теста', confirm: true, idempotencyKey: 'prep-0001' });
    // не больше 3 открытых сессий публикации на пользователя
    const sids = [];
    for (let i = 0; i < 3; i += 1) sids.push(await createVerifiedSession(author.token, location));
    const res = await Promise.all(sids.map(async (sid, i) => postAdvertisement(author.token, await adBody(sid, { title: `Parallel ${i}` }))));
    expect(res.filter((r) => r.status === 201)).toHaveLength(1);
    expect(res.filter((r) => r.status === 402)).toHaveLength(2);
    expect(await Advertisement.countDocuments()).toBe(1);
    expect(await balanceOf(author.user._id)).toBe(200);
    await expectLedgerConsistent(author.user._id);
    // сессии отказанных публикаций остались пригодными
    expect(await PublicationSession.countDocuments({ status: 'verified' })).toBe(2);
  });

  it('many users publishing in parallel are each charged exactly once', async () => {
    const admin = await createUser({ role: 'admin' });
    const location = await createApprovedLocation(admin.token);
    const authors = [];
    for (let i = 0; i < 5; i += 1) {
      const a = await createUser();
      await topUp(a.token, 1000);
      authors.push({ ...a, sid: await createVerifiedSession(a.token, location) });
    }
    const res = await Promise.all(authors.map(async (a) => postAdvertisement(a.token, await adBody(a.sid))));
    expect(res.every((r) => r.status === 201)).toBe(true);
    for (const a of authors) {
      expect(await balanceOf(a.user._id)).toBe(500);
      await expectLedgerConsistent(a.user._id);
    }
  });

  it('a DB failure after the charge leaves the balance intact and the ledger consistent', async () => {
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const location = await createApprovedLocation(admin.token);
    await topUp(author.token, 1000);
    const spy = vi.spyOn(Advertisement, 'create').mockRejectedValueOnce(new Error('simulated DB failure'));
    try {
      expect((await publishAdvertisement(author.token, location)).status).toBe(500);
    } finally {
      spy.mockRestore();
    }
    expect(await balanceOf(author.user._id)).toBe(1000);
    await expectLedgerConsistent(author.user._id);
    // с транзакцией списание откатывается целиком; без неё — записывается связанный возврат
    const charges = await WalletTransaction.find({ type: 'charge', status: 'completed' }).lean();
    const reversals = await WalletTransaction.find({ type: 'refund' }).lean();
    expect(charges).toHaveLength(withTx ? 0 : 1);
    expect(reversals).toHaveLength(withTx ? 0 : 1);
    if (!withTx) expect(String(reversals[0].relatedTransaction)).toBe(String(charges[0]._id));
    expect((await PublicationSession.findOne().lean()).status).toBe('verified');
  });

  it('the same session sent in parallel is charged at most once', async () => {
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const location = await createApprovedLocation(admin.token);
    await topUp(author.token, 5000);
    const sid = await createVerifiedSession(author.token, location);
    const body = await adBody(sid);
    const res = await Promise.all(Array.from({ length: 6 }, () => postAdvertisement(author.token, body)));
    expect(res.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await balanceOf(author.user._id)).toBe(4500);
    expect(await WalletTransaction.countDocuments({ type: 'charge', status: 'completed' })).toBe(1);
    await expectLedgerConsistent(author.user._id);
  });
});

// ─────────────────────────── Журнал ───────────────────────────
describe('Ledger immutability and history', () => {
  it('ledger records cannot be updated or deleted through the model', async () => {
    const { user, token } = await createUser();
    await topUp(token, 1000);
    const tx = await WalletTransaction.findOne({ user: user._id });
    await expect(WalletTransaction.updateOne({ _id: tx._id }, { $set: { amount: 1 } })).rejects.toThrow(/immutable/);
    await expect(WalletTransaction.deleteOne({ _id: tx._id })).rejects.toThrow(/immutable/);
    await expect(WalletTransaction.findOneAndUpdate({ _id: tx._id }, { amount: 1 })).rejects.toThrow(/immutable/);
    tx.amount = 1;
    await expect(tx.save()).rejects.toThrow(/immutable/);
    expect((await WalletTransaction.findById(tx._id).lean()).amount).toBe(1000);
  });

  it('history is paginated and filterable by type and status', async () => {
    const { user, token } = await createUser();
    for (let i = 0; i < 3; i += 1) await topUp(token, 1000 + i);
    const failed = await api().post(`${W}/topups`).set(auth(token)).send({ amount: 2000, provider: 'test' });
    await api().post(`${W}/topups/${failed.body.data.order._id}/test-confirm`).set(auth(token)).send({ outcome: 'fail' });

    const page1 = await api().get(`${W}/transactions?limit=2`).set(auth(token));
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.meta).toMatchObject({ total: 4, totalPages: 2 });
    expect(page1.body.data[0].idempotencyKey).toBeUndefined();
    const page2 = await api().get(`${W}/transactions?limit=2&page=2`).set(auth(token));
    expect(page2.body.data).toHaveLength(2);

    expect((await api().get(`${W}/transactions?status=failed`).set(auth(token))).body.data).toHaveLength(1);
    expect((await api().get(`${W}/transactions?type=charge`).set(auth(token))).body.data).toHaveLength(0);
    expect((await api().get(`${W}/transactions?type=bad`).set(auth(token))).status).toBe(400);
    // операторы MongoDB в запросе вырезаются санитайзером: фильтр не применяется, чужие данные не видны
    const injected = await api().get(`${W}/transactions?status[$ne]=x`).set(auth(token));
    expect(injected.body.meta.total).toBe(4);
    await expectLedgerConsistent(user._id);
  });
});

// ─────────────────────────── Администратор ───────────────────────────
describe('Admin: finance, transactions, adjustments, refunds', () => {
  it('admin wallet routes reject anonymous (401) and regular users (403)', async () => {
    const { token, user } = await createUser();
    const routes = [
      ['get', `${A}/finance/summary`],
      ['get', `${A}/finance/daily`],
      ['get', `${A}/wallet/transactions`],
      ['get', `${A}/users/${user._id}/wallet`],
      ['post', `${A}/users/${user._id}/wallet/adjustments`],
      ['post', `${A}/wallet/transactions/507f1f77bcf86cd799439011/refund`],
    ];
    for (const [method, url] of routes) {
      expect((await api()[method](url)).status).toBe(401);
      expect((await api()[method](url).set(auth(token)).send({ amount: 1000, reason: 'Hack attempt', confirm: true, idempotencyKey: 'xxxxxxxx' })).status).toBe(403);
    }
    expect(await WalletTransaction.countDocuments()).toBe(0);
  });

  it('manual adjustment requires a reason and confirmation, logs the admin and cannot go negative', async () => {
    const admin = await createUser({ role: 'admin' });
    const { user, token } = await createUser();
    const url = `${A}/users/${user._id}/wallet/adjustments`;
    const send = (body) => api().post(url).set(auth(admin.token)).send(body);

    expect((await send({ amount: 1000, confirm: true, idempotencyKey: 'adj-00001' })).status).toBe(400);
    expect((await send({ amount: 1000, reason: 'Компенсация', idempotencyKey: 'adj-00001' })).status).toBe(400);
    expect((await send({ amount: 0, reason: 'Компенсация', confirm: true, idempotencyKey: 'adj-00001' })).status).toBe(400);

    const ok = await send({ amount: 1000, reason: 'Компенсация за сбой', confirm: true, idempotencyKey: 'adj-00001' });
    expect(ok.status).toBe(201);
    expect(ok.body.data).toMatchObject({ type: 'adjustment', direction: 'credit', amount: 1000, description: 'Компенсация за сбой' });
    expect(String(ok.body.data.createdBy)).toBe(String(admin.user._id));
    // повтор с тем же ключом не применяется второй раз
    const dup = await send({ amount: 1000, reason: 'Компенсация за сбой', confirm: true, idempotencyKey: 'adj-00001' });
    expect(dup.status).toBe(200);
    expect(await balanceOf(user._id)).toBe(1000);

    const negative = await send({ amount: -5000, reason: 'Ошибочное списание', confirm: true, idempotencyKey: 'adj-00002' });
    expect(negative.status).toBe(402);
    expect(await balanceOf(user._id)).toBe(1000);
    expect((await send({ amount: -400, reason: 'Исправление ошибки', confirm: true, idempotencyKey: 'adj-00003' })).status).toBe(201);
    expect(await balanceOf(user._id)).toBe(600);

    // видно в истории пользователя
    const history = await api().get(`${W}/transactions?type=adjustment`).set(auth(token));
    expect(history.body.data).toHaveLength(2);
    await expectLedgerConsistent(user._id);
  });

  it('refund only for a rejected advertisement and only once', async () => {
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const location = await createApprovedLocation(admin.token);
    await topUp(author.token, 1000);
    const ad = await publishAdvertisement(author.token, location);
    const charge = await WalletTransaction.findOne({ type: 'charge' }).lean();
    const refund = () => api().post(`${A}/wallet/transactions/${charge._id}/refund`).set(auth(admin.token)).send({ reason: 'Отклонено модерацией', confirm: true });

    // объявление ещё на модерации — возврат запрещён
    expect((await refund()).status).toBe(422);
    // отклонение модератором само по себе деньги не возвращает
    await api().patch(`${A}/advertisements/${ad.body.data._id}/reject`).set(auth(admin.token)).send({ reason: 'Inappropriate content' });
    expect(await balanceOf(author.user._id)).toBe(500);

    expect((await api().post(`${A}/wallet/transactions/${charge._id}/refund`).set(auth(admin.token)).send({ reason: 'Отклонено' })).status).toBe(400);
    const first = await refund();
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({ type: 'refund', direction: 'credit', amount: 500 });
    expect(String(first.body.data.relatedTransaction)).toBe(String(charge._id));
    const parallel = await Promise.all([refund(), refund(), refund()]);
    expect(parallel.every((r) => r.status === 409)).toBe(true);
    expect(await balanceOf(author.user._id)).toBe(1000);
    expect(await WalletTransaction.countDocuments({ type: 'refund' })).toBe(1);

    const listed = await api().get(`${A}/wallet/transactions?type=charge`).set(auth(admin.token));
    expect(listed.body.data[0].refundedBy).toBe(first.body.data.code);
    const detail = await api().get(`${A}/wallet/transactions/${charge.code}`).set(auth(admin.token));
    expect(detail.body.data.related.map((r) => r.type)).toEqual(['refund']);
    await expectLedgerConsistent(author.user._id);
  });

  it('finance summary separates top-ups, spending, refunds, revenue and balances from real records', async () => {
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const location = await createApprovedLocation(admin.token);
    await topUp(author.token, 2000);
    const ad = await publishAdvertisement(author.token, location);
    await publishAdvertisement(author.token, location);
    await api().patch(`${A}/advertisements/${ad.body.data._id}/reject`).set(auth(admin.token)).send({ reason: 'Inappropriate content' });
    const charge = await WalletTransaction.findOne({ type: 'charge', advertisement: ad.body.data._id }).lean();
    await api().post(`${A}/wallet/transactions/${charge._id}/refund`).set(auth(admin.token)).send({ reason: 'Отклонено модерацией', confirm: true });

    const res = await api().get(`${A}/finance/summary?period=today`).set(auth(admin.token));
    expect(res.status).toBe(200);
    const d = res.body.data;
    // тестовые пополнения — отдельно, в реальные пополнения/доход не входят
    expect(d.periodTotals).toMatchObject({ topups: 0, testTopups: 2000, spent: 1000, refunds: 500, revenue: 500, paidPublications: 2 });
    expect(d.revenue).toMatchObject({ today: 500, week: 500, month: 500, all: 500 });
    expect(d.balances).toMatchObject({ outstanding: 1500, funded: 1 });
    expect(d.counts).toMatchObject({ transactions: 4, completed: 4, failed: 0 });

    const daily = await api().get(`${A}/finance/daily?period=7d`).set(auth(admin.token));
    expect(daily.body.data.days).toHaveLength(7);
    expect(daily.body.data.days.at(-1)).toMatchObject({ spent: 1000, refunds: 500, revenue: 500 });
    expect((await api().get(`${A}/finance/summary?period=year`).set(auth(admin.token))).status).toBe(400);

    const all = await api().get(`${A}/wallet/transactions?userId=${author.user._id}&type=charge`).set(auth(admin.token));
    expect(all.body.data).toHaveLength(2);
    expect(all.body.data[0].user.username).toBe(author.user.username);
    expect(all.body.data[0].advertisement.title).toBe('Plumber services');

    const userWallet = await api().get(`${A}/users/${author.user._id}/wallet`).set(auth(admin.token));
    expect(userWallet.body.data.wallet.balance).toBe(1500);
    expect(userWallet.body.data.user.password).toBeUndefined();
  });

  it('daily buckets follow Tashkent days', async () => {
    const now = new Date('2026-03-10T20:30:00Z'); // 01:30 11 марта в Ташкенте
    expect(startOfDay(now).toISOString()).toBe('2026-03-10T19:00:00.000Z');
    const { days } = await getFinanceDaily('7d', now);
    expect(days.at(-1).date).toBe('2026-03-11');
    expect(days[0].date).toBe('2026-03-05');
  });
});
