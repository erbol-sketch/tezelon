import Wallet from '../models/Wallet.js';
import WalletTransaction from '../models/WalletTransaction.js';

/**
 * ФИНАНСОВАЯ АНАЛИТИКА — только по реальным записям журнала WalletTransaction.
 *
 * Деньги разделены по смыслу:
 *  - пополнения (topup)                — деньги пользователей, НЕ доход TezElon;
 *  - списания за размещение (charge)   — потрачено пользователями;
 *  - возвраты (refund)                 — возвращено пользователям;
 *  - доход от услуг                    = списания − возвраты;
 *  - корректировки администратора      — отдельно, в доход не входят;
 *  - неизрасходованные остатки          = сумма остатков всех кошельков (обязательства перед пользователями).
 * Тестовые пополнения (isTest) показываются отдельно и в «реальные» пополнения не входят.
 *
 * Границы дней — по времени Ташкента (UTC+5, без перехода на летнее время).
 */
export const FINANCE_TIMEZONE = 'Asia/Tashkent';
const TZ_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
export const FINANCE_PERIODS = ['today', '7d', '30d', 'all'];
const PERIOD_DAYS = { today: 1, '7d': 7, '30d': 30 };
const MAX_CHART_DAYS = 366;

/** Начало дня (Ташкент), отстоящего на daysAgo дней от now. */
export const startOfDay = (now = new Date(), daysAgo = 0) => {
  const local = now.getTime() + TZ_OFFSET_MS;
  return new Date(Math.floor(local / DAY_MS) * DAY_MS - TZ_OFFSET_MS - daysAgo * DAY_MS);
};

export const periodStart = (period, now = new Date()) => (period === 'all' ? null : startOfDay(now, PERIOD_DAYS[period] - 1));

const sumIf = (cond) => ({ $sum: { $cond: [cond, '$amount', 0] } });
const countIf = (cond) => ({ $sum: { $cond: [cond, 1, 0] } });
const and = (...c) => ({ $and: c });
const eq = (a, b) => ({ $eq: [a, b] });
const since = (d) => ({ $gte: ['$createdAt', d] });

const realTopup = and(eq('$type', 'topup'), eq('$status', 'completed'), { $ne: ['$isTest', true] });
const testTopup = and(eq('$type', 'topup'), eq('$status', 'completed'), eq('$isTest', true));
const charge = and(eq('$type', 'charge'), eq('$status', 'completed'));
const refund = and(eq('$type', 'refund'), eq('$status', 'completed'));
const adjustIn = and(eq('$type', 'adjustment'), eq('$status', 'completed'), eq('$direction', 'credit'));
const adjustOut = and(eq('$type', 'adjustment'), eq('$status', 'completed'), eq('$direction', 'debit'));

/** Сводка: выбранный период + фиксированные окна (сегодня / 7 / 30 дней / всё время). */
export const getFinanceSummary = async (period = '30d', now = new Date()) => {
  const start = periodStart(period, now);
  const windows = { today: startOfDay(now, 0), week: startOfDay(now, 6), month: startOfDay(now, 29) };
  const inPeriod = start ? since(start) : true;

  const [row = {}] = await WalletTransaction.aggregate([
    {
      $group: {
        _id: null,
        // Выбранный период
        topups: sumIf(and(realTopup, inPeriod)),
        testTopups: sumIf(and(testTopup, inPeriod)),
        charges: sumIf(and(charge, inPeriod)),
        refunds: sumIf(and(refund, inPeriod)),
        adjustmentsIn: sumIf(and(adjustIn, inPeriod)),
        adjustmentsOut: sumIf(and(adjustOut, inPeriod)),
        chargesCount: countIf(and(charge, inPeriod)),
        transactions: countIf(inPeriod),
        completed: countIf(and(eq('$status', 'completed'), inPeriod)),
        failed: countIf(and(eq('$status', 'failed'), inPeriod)),
        // Пополнения и доход по фиксированным окнам
        topupsToday: sumIf(and(realTopup, since(windows.today))),
        topupsWeek: sumIf(and(realTopup, since(windows.week))),
        topupsMonth: sumIf(and(realTopup, since(windows.month))),
        topupsAll: sumIf(realTopup),
        chargesToday: sumIf(and(charge, since(windows.today))),
        chargesWeek: sumIf(and(charge, since(windows.week))),
        chargesMonth: sumIf(and(charge, since(windows.month))),
        chargesAll: sumIf(charge),
        refundsToday: sumIf(and(refund, since(windows.today))),
        refundsWeek: sumIf(and(refund, since(windows.week))),
        refundsMonth: sumIf(and(refund, since(windows.month))),
        refundsAll: sumIf(refund),
      },
    },
  ]);
  const [wallets = {}] = await Wallet.aggregate([{ $group: { _id: null, balance: { $sum: '$balance' }, count: { $sum: 1 }, funded: countIf({ $gt: ['$balance', 0] }) } }]);

  const n = (k) => row[k] ?? 0;
  return {
    period,
    from: start,
    to: now,
    currency: 'UZS',
    timezone: FINANCE_TIMEZONE,
    periodTotals: {
      topups: n('topups'),
      testTopups: n('testTopups'),
      spent: n('charges'),
      refunds: n('refunds'),
      revenue: n('charges') - n('refunds'),
      adjustmentsIn: n('adjustmentsIn'),
      adjustmentsOut: n('adjustmentsOut'),
      paidPublications: n('chargesCount'),
    },
    topups: { today: n('topupsToday'), week: n('topupsWeek'), month: n('topupsMonth'), all: n('topupsAll') },
    revenue: {
      today: n('chargesToday') - n('refundsToday'),
      week: n('chargesWeek') - n('refundsWeek'),
      month: n('chargesMonth') - n('refundsMonth'),
      all: n('chargesAll') - n('refundsAll'),
    },
    spentAll: n('chargesAll'),
    refundsAll: n('refundsAll'),
    counts: { transactions: n('transactions'), completed: n('completed'), failed: n('failed') },
    balances: { outstanding: wallets.balance ?? 0, wallets: wallets.count ?? 0, funded: wallets.funded ?? 0 },
  };
};

/** Активность по дням (Ташкент) за период; дни без операций заполняются нулями. */
export const getFinanceDaily = async (period = '30d', now = new Date()) => {
  let start = periodStart(period, now);
  if (!start) {
    const first = await WalletTransaction.findOne().sort({ createdAt: 1 }).select('createdAt').lean();
    start = first ? startOfDay(first.createdAt) : startOfDay(now);
  }
  const earliest = startOfDay(now, MAX_CHART_DAYS - 1);
  if (start < earliest) start = earliest;

  const rows = await WalletTransaction.aggregate([
    { $match: { createdAt: { $gte: start }, status: 'completed' } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: FINANCE_TIMEZONE } },
        topups: sumIf(realTopup),
        spent: sumIf(charge),
        refunds: sumIf(refund),
        transactions: { $sum: 1 },
      },
    },
  ]);
  const byDay = new Map(rows.map((r) => [r._id, r]));
  const days = [];
  for (let t = start.getTime(); t <= now.getTime(); t += DAY_MS) {
    const key = new Date(t + TZ_OFFSET_MS).toISOString().slice(0, 10);
    const r = byDay.get(key);
    days.push({
      date: key,
      topups: r?.topups ?? 0,
      spent: r?.spent ?? 0,
      refunds: r?.refunds ?? 0,
      revenue: (r?.spent ?? 0) - (r?.refunds ?? 0),
      transactions: r?.transactions ?? 0,
    });
  }
  return { period, timezone: FINANCE_TIMEZONE, days };
};
