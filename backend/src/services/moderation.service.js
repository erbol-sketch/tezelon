import Advertisement from '../models/Advertisement.js';
import Location from '../models/Location.js';
import Report, { REPORT_STATUSES } from '../models/Report.js';
import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import { buildPageMeta } from '../utils/pagination.js';
import { activatePendingAdvertisement, transitionAdvertisement } from './lifecycle.service.js';
import { publicAdvertisementMatch } from './advertisement.service.js';

const REPUTATION_ON_APPROVE = 1;
const REPUTATION_ON_REJECT = -2;

const adminAdPopulate = (query) =>
  query
    .populate('user', 'username name email reputationScore isBlocked')
    .populate('location', 'name address coordinates surfaceType')
    .populate('category', 'name slug');

// ───────────── Объявления ─────────────

export const listPendingAdvertisements = async (pagination) => {
  const filter = { status: 'pending' };
  const [items, total] = await Promise.all([
    adminAdPopulate(
      // Администратору видны и совпавшие термины автоматической модерации (hybrid)
      Advertisement.find(filter).select('+autoModeration.reasons +autoModeration.matchedTerms').sort({ createdAt: 1 }).skip(pagination.skip).limit(pagination.limit)
    ).lean(),
    Advertisement.countDocuments(filter),
  ]);
  return { items, meta: buildPageMeta(pagination, total) };
};

/** Одобрение: pending → active с атомарным резервированием места (409, если мест нет). */
export const approveAdvertisement = async (adId, admin) => {
  // Автор не может одобрить собственное объявление, даже будучи администратором:
  // иначе премодерация обходится, а репутация начисляется самому себе.
  // (Отклонить своё объявление можно — это равносильно его снятию.)
  const target = await Advertisement.findById(adId).select('user').lean();
  if (target && String(target.user) === String(admin._id)) {
    throw ApiError.forbidden('You cannot approve your own advertisement', { code: 'SELF_MODERATION_FORBIDDEN' });
  }
  const ad = await activatePendingAdvertisement(adId, { moderationStatus: 'approved', reviewedBy: admin._id });
  await User.updateOne({ _id: ad.user }, { $inc: { reputationScore: REPUTATION_ON_APPROVE } });
  return ad;
};

/**
 * Отклонение: pending/active → rejected. Если объявление было активным,
 * место на поверхности освобождается ровно один раз.
 */
export const rejectAdvertisement = async (adId, admin, reason) => {
  const result = await transitionAdvertisement(adId, {
    fromStatuses: ['pending', 'active'],
    toStatus: 'rejected',
    set: {
      moderationStatus: 'rejected',
      'moderation.reviewedBy': admin._id,
      'moderation.reviewedAt': new Date(),
      'moderation.reason': reason,
    },
  });
  if (!result) {
    const exists = await Advertisement.exists({ _id: adId });
    if (!exists) throw ApiError.notFound('Advertisement not found');
    throw ApiError.conflict('Only pending or active advertisements can be rejected');
  }
  await User.updateOne({ _id: result.advertisement.user }, { $inc: { reputationScore: REPUTATION_ON_REJECT } });
  return result.advertisement;
};

// ───────────── Пользователи ─────────────

export const listUsers = async ({ q, isBlocked }, pagination) => {
  const filter = {};
  if (isBlocked !== undefined) filter.isBlocked = isBlocked;
  if (q) {
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ email: re }, { username: re }, { name: re }];
  }
  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit),
    User.countDocuments(filter),
  ]);
  return { items: items.map((u) => u.toJSON()), meta: buildPageMeta(pagination, total) };
};

/**
 * Блокировка пользователя. Заблокированный пользователь не может войти
 * и публиковать объявления; его текущие токены отзываются.
 * При removeAdvertisements все его pending/active объявления отклоняются.
 */
export const setUserBlocked = async (userId, admin, { isBlocked, reason, removeAdvertisements = false }) => {
  if (String(userId) === String(admin._id)) throw ApiError.badRequest('You cannot block yourself');

  const target = await User.findById(userId);
  if (!target) throw ApiError.notFound('User not found');
  if (target.role === 'admin' && isBlocked) throw ApiError.forbidden('Administrators cannot be blocked');

  const update = isBlocked
    ? { $set: { isBlocked: true, blockedReason: reason }, $inc: { tokenVersion: 1 } }
    : { $set: { isBlocked: false }, $unset: { blockedReason: 1 } };
  const user = await User.findByIdAndUpdate(userId, update, { returnDocument: 'after' });

  let rejectedAdvertisements = 0;
  if (isBlocked && removeAdvertisements) {
    const ads = await Advertisement.find({ user: userId, status: { $in: ['pending', 'active'] } })
      .select('_id')
      .lean();
    for (const { _id } of ads) {
      const res = await transitionAdvertisement(_id, {
        fromStatuses: ['pending', 'active'],
        toStatus: 'rejected',
        set: {
          moderationStatus: 'rejected',
          'moderation.reviewedBy': admin._id,
          'moderation.reviewedAt': new Date(),
          'moderation.reason': 'Author blocked',
        },
      });
      if (res) rejectedAdvertisements += 1;
    }
  }
  return { user: user.toJSON(), rejectedAdvertisements };
};

// ───────────── Поверхности ─────────────

export const listLocationsByPermission = async (permissionStatus, pagination) => {
  const filter = { permissionStatus };
  const [items, total] = await Promise.all([
    Location.find(filter)
      .sort({ createdAt: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .populate('createdBy', 'username name')
      .lean(),
    Location.countDocuments(filter),
  ]);
  return { items, meta: buildPageMeta(pagination, total) };
};

export const setLocationPermission = async (locationId, permissionStatus) => {
  const location = await Location.findByIdAndUpdate(
    locationId,
    { $set: { permissionStatus } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!location) throw ApiError.notFound('Location not found');
  return location;
};

// ───────────── Жалобы ─────────────
//
// Жалоба никогда не снимает объявление сама по себе (ни одна, ни много):
// окончательное решение принимает только администратор через reviewReport.

/** Не больше REPORT_RATE_LIMIT жалоб от одного пользователя за REPORT_RATE_WINDOW_MS. */
export const REPORT_RATE_LIMIT = 10;
export const REPORT_RATE_WINDOW_MS = 60 * 60 * 1000;
/** Для причины «Другое» пояснение обязательно: минимум символов после обрезки пробелов. */
export const REPORT_OTHER_MIN_LENGTH = 5;

// Допустимые переходы статуса жалобы: окончательные решения (resolved, rejected) не меняются,
// поэтому повторный запрос администратора не снимет объявление второй раз.
const REPORT_TRANSITIONS = {
  reviewed: ['pending'],
  resolved: ['pending', 'reviewed'],
  rejected: ['pending', 'reviewed'],
};

export const createReport = async (user, { advertisementId, reason, description }) => {
  const comment = typeof description === 'string' ? description.trim() : '';
  if (reason === 'other' && comment.length < REPORT_OTHER_MIN_LENGTH) {
    throw ApiError.badRequest(`Please describe the problem (at least ${REPORT_OTHER_MIN_LENGTH} characters)`, {
      code: 'REPORT_COMMENT_REQUIRED',
    });
  }

  // Жаловаться можно только на опубликованное (видимое) объявление
  const ad = await Advertisement.findOne({ _id: advertisementId, ...publicAdvertisementMatch() })
    .select('user')
    .lean();
  if (!ad) throw ApiError.notFound('Advertisement not found');
  if (String(ad.user) === String(user._id)) {
    throw ApiError.badRequest('You cannot report your own advertisement', { code: 'REPORT_OWN_ADVERTISEMENT' });
  }

  const rateLimited = () =>
    new ApiError(429, 'Too many reports, please try again later', { code: 'REPORT_RATE_LIMITED' });
  const recentFilter = () => ({ reportedBy: user._id, createdAt: { $gt: new Date(Date.now() - REPORT_RATE_WINDOW_MS) } });
  if ((await Report.countDocuments(recentFilter())) >= REPORT_RATE_LIMIT) throw rateLimited();

  const now = new Date();
  let report;
  try {
    report = await Report.create({
      advertisement: advertisementId,
      reportedBy: user._id,
      advertisementOwner: ad.user,
      reason,
      description: comment || undefined,
      history: [{ status: 'pending', by: user._id, at: now }],
    });
  } catch (err) {
    // Уникальный индекс { advertisement, reportedBy }: повтор, в том числе одновременный, получает 409
    if (err?.code === 11000) {
      throw ApiError.conflict('You have already reported this advertisement', { code: 'REPORT_DUPLICATE' });
    }
    throw err;
  }

  // Повторная проверка после записи: одновременные запросы не превысят лимит
  // (каждый видит все уже записанные жалобы, лишние удаляются).
  if ((await Report.countDocuments(recentFilter())) > REPORT_RATE_LIMIT) {
    await Report.deleteOne({ _id: report._id });
    throw rateLimited();
  }

  await Advertisement.updateOne({ _id: advertisementId }, { $inc: { reportsCount: 1 } });
  return report;
};

const reportPopulate = (query, { detailed = false } = {}) =>
  query
    .populate({
      path: 'advertisement',
      select: detailed
        ? 'title description status type user imageUrl captureImage location category reportsCount moderation moderationStatus activatedAt expiresAt createdAt'
        : 'title status type user imageUrl captureImage reportsCount',
      populate: [
        { path: 'user', select: 'username name' },
        ...(detailed
          ? [
              { path: 'location', select: 'name address surfaceType' },
              { path: 'category', select: 'name slug' },
            ]
          : []),
      ],
    })
    .populate('advertisementOwner', 'username name')
    .populate('reportedBy', 'username name')
    .populate('reviewedBy', 'username name');

/**
 * Жалобы, созданные до появления истории решений, не содержат history, advertisementOwner
 * и advertisementRemoved (lean() не подставляет значения по умолчанию) — дополняем их.
 */
const normalizeReport = (report) => ({
  ...report,
  advertisementOwner: report.advertisementOwner ?? report.advertisement?.user ?? null,
  advertisementRemoved: report.advertisementRemoved === true,
});

export const listReports = async ({ status, advertisementId }, pagination) => {
  const filter = {};
  if (status) filter.status = status;
  if (advertisementId) filter.advertisement = advertisementId;
  const [items, total] = await Promise.all([
    reportPopulate(
      Report.find(filter).select('-history').sort({ createdAt: -1, _id: -1 }).skip(pagination.skip).limit(pagination.limit)
    ).lean(),
    Report.countDocuments(filter),
  ]);
  return { items: items.map(normalizeReport), meta: buildPageMeta(pagination, total) };
};

/** Подробности жалобы: объявление с содержанием, история решений и другие жалобы на то же объявление. */
export const getReport = async (reportId) => {
  const report = await reportPopulate(Report.findById(reportId), { detailed: true })
    .populate('history.by', 'username name')
    .lean();
  if (!report) throw ApiError.notFound('Report not found');

  const adId = report.advertisement?._id;
  const byStatus = adId
    ? await Report.aggregate([{ $match: { advertisement: adId } }, { $group: { _id: '$status', n: { $sum: 1 } } }])
    : [];
  const advertisementReports = Object.fromEntries(REPORT_STATUSES.map((s) => [s, 0]));
  for (const { _id, n } of byStatus) advertisementReports[_id] = n;
  const history = Array.isArray(report.history) ? report.history : [];
  return { ...normalizeReport(report), history, advertisementReports };
};

/**
 * Решение по жалобе. Переход статуса — атомарный условный update: из двух одновременных
 * запросов применяется только один, второй получает 409.
 * removeAdvertisement (только со status=resolved) снимает объявление существующим механизмом
 * модерации (rejectAdvertisement): освобождается место, история и связанные данные сохраняются.
 */
export const reviewReport = async (reportId, admin, { status, resolutionNote, removeAdvertisement = false }) => {
  if (removeAdvertisement && status !== 'resolved') {
    throw ApiError.badRequest('removeAdvertisement is allowed only with status "resolved"');
  }
  const fromStatuses = REPORT_TRANSITIONS[status];
  if (!fromStatuses) throw ApiError.badRequest('Invalid report status');

  const note = typeof resolutionNote === 'string' && resolutionNote.trim() ? resolutionNote.trim() : undefined;
  const now = new Date();
  const entry = { status, by: admin._id, at: now, ...(note ? { note } : {}) };

  const previous = await Report.findOneAndUpdate(
    { _id: reportId, status: { $in: fromStatuses } },
    {
      $set: { status, reviewedBy: admin._id, reviewedAt: now, ...(note ? { resolutionNote: note } : {}) },
      ...(note ? {} : { $unset: { resolutionNote: 1 } }),
      $push: { history: entry },
    },
    { returnDocument: 'before' }
  ).lean();

  if (!previous) {
    const existing = await Report.findById(reportId).select('status').lean();
    if (!existing) throw ApiError.notFound('Report not found');
    throw ApiError.conflict(`The report is already ${existing.status}`, { code: 'REPORT_ALREADY_DECIDED' });
  }

  let advertisement = null;
  if (removeAdvertisement) {
    try {
      advertisement = await rejectAdvertisement(previous.advertisement, admin, note || `Report: ${previous.reason}`);
    } catch (err) {
      // Объявление уже снято, удалено автором или истекло — повторно не трогаем,
      // решение по жалобе остаётся в силе.
      if (!(err instanceof ApiError && [404, 409].includes(err.statusCode))) {
        // Непредвиденная ошибка: возвращаем жалобу в прежнее состояние, чтобы решение можно было повторить
        const restore = { status: previous.status };
        const clear = {};
        for (const field of ['reviewedBy', 'reviewedAt', 'resolutionNote']) {
          if (previous[field] !== undefined) restore[field] = previous[field];
          else clear[field] = 1;
        }
        await Report.updateOne({ _id: reportId, status }, { $set: restore, ...(Object.keys(clear).length ? { $unset: clear } : {}), $pop: { history: 1 } });
        throw err;
      }
    }
    if (advertisement) {
      await Report.updateOne(
        { _id: reportId },
        { $set: { advertisementRemoved: true, 'history.$[last].advertisementRemoved': true } },
        { arrayFilters: [{ 'last.at': now, 'last.status': status }] }
      );
    }
  }

  const report = await Report.findById(reportId).select('-history').lean();
  return {
    report: { ...report, advertisementRemoved: report.advertisementRemoved === true },
    advertisement,
    advertisementAlreadyInactive: removeAdvertisement && !advertisement,
  };
};
