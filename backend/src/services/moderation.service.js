import Advertisement from '../models/Advertisement.js';
import Location from '../models/Location.js';
import Report from '../models/Report.js';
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

export const createReport = async (user, { advertisementId, reason, description }) => {
  const ad = await Advertisement.findOne({ _id: advertisementId, ...publicAdvertisementMatch() })
    .select('user')
    .lean();
  if (!ad) throw ApiError.notFound('Advertisement not found');
  if (String(ad.user) === String(user._id)) throw ApiError.badRequest('You cannot report your own advertisement');

  let report;
  try {
    report = await Report.create({ advertisement: advertisementId, reportedBy: user._id, reason, description });
  } catch (err) {
    if (err?.code === 11000) throw ApiError.conflict('You have already reported this advertisement');
    throw err;
  }
  await Advertisement.updateOne({ _id: advertisementId }, { $inc: { reportsCount: 1 } });
  return report;
};

export const listReports = async ({ status, advertisementId }, pagination) => {
  const filter = {};
  if (status) filter.status = status;
  if (advertisementId) filter.advertisement = advertisementId;
  const [items, total] = await Promise.all([
    Report.find(filter)
      .sort({ createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .populate('advertisement', 'title status user location reportsCount')
      .populate('reportedBy', 'username name')
      .lean(),
    Report.countDocuments(filter),
  ]);
  return { items, meta: buildPageMeta(pagination, total) };
};

/** Обработка жалобы; при removeAdvertisement объявление отклоняется. */
export const reviewReport = async (reportId, admin, { status, resolutionNote, removeAdvertisement = false }) => {
  const report = await Report.findById(reportId);
  if (!report) throw ApiError.notFound('Report not found');

  let advertisement = null;
  if (removeAdvertisement) {
    const ad = await Advertisement.findById(report.advertisement).select('status').lean();
    if (ad && ['pending', 'active'].includes(ad.status)) {
      advertisement = await rejectAdvertisement(report.advertisement, admin, resolutionNote || `Report: ${report.reason}`);
    }
  }

  report.status = status;
  report.resolutionNote = resolutionNote;
  report.reviewedBy = admin._id;
  report.reviewedAt = new Date();
  await report.save();
  return { report, advertisement };
};
