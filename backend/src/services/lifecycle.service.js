import config from '../config/env.js';
import Advertisement from '../models/Advertisement.js';
import Location from '../models/Location.js';
import ApiError from '../utils/ApiError.js';
import { runInTransaction } from '../utils/transaction.js';

/**
 * ЖИЗНЕННЫЙ ЦИКЛ ОБЪЯВЛЕНИЯ И ЁМКОСТЬ ПОВЕРХНОСТИ
 *
 * Это единственный модуль, который меняет Location.activeAdvertisementsCount
 * и переводит объявления в статус active / из статуса active.
 *
 * Гарантии:
 *  - Резервирование ёмкости — атомарный условный $inc:
 *      findOneAndUpdate({ _id, count < max }, { $inc: { count: 1 } })
 *    MongoDB выполняет его атомарно на уровне документа, поэтому при
 *    одновременной публикации на одну поверхность больше max не пройдёт.
 *  - Уход из active (expired / deleted / rejected) — атомарный условный
 *    переход findOneAndUpdate({ _id, status: 'active' }, ...). Он срабатывает
 *    ровно один раз, поэтому и декремент счётчика выполняется ровно один раз.
 *  - Декремент защищён условием count > 0 — счётчик не уходит в минус.
 *  - Создание/изменение объявления и изменение счётчика выполняются в одной
 *    транзакции (если MongoDB — replica set), иначе — с компенсацией.
 */

const activeAdvertisementTarget = () => config.hardLocationCapacityLimit;

/** Атомарно занимает одно место на поверхности или бросает ошибку. */
export const reserveCapacity = async (locationId, session = null) => {
  const location = await Location.findOneAndUpdate(
    {
      _id: locationId,
      status: 'active',
      permissionStatus: 'approved',
      // count < min(maxAdvertisements, 20) — жёсткий лимит дублируется на сервере
      $expr: {
        $lt: ['$activeAdvertisementsCount', { $min: ['$maxAdvertisements', activeAdvertisementTarget()] }],
      },
    },
    { $inc: { activeAdvertisementsCount: 1 } },
    { returnDocument: 'after', session }
  );

  if (location) return location;

  const existing = await Location.findById(locationId).session(session).lean();
  if (!existing) throw ApiError.notFound('Location not found');
  if (existing.status !== 'active' || existing.permissionStatus !== 'approved') {
    throw ApiError.unprocessable('Location is not available for publishing', { code: 'LOCATION_UNAVAILABLE' });
  }
  throw ApiError.conflict('This location has reached its maximum number of active advertisements', {
    code: 'LOCATION_FULL',
  });
};

/** Освобождает одно место. Никогда не опускает счётчик ниже нуля. */
export const releaseCapacity = async (locationId, session = null) => {
  await Location.updateOne(
    { _id: locationId, activeAdvertisementsCount: { $gt: 0 } },
    { $inc: { activeAdvertisementsCount: -1 } },
    { session }
  );
};

export const computeExpiresAt = (from, durationDays) => new Date(from.getTime() + durationDays * 24 * 60 * 60 * 1000);

/**
 * Переводит объявление pending → active (одобрение модератором).
 * Ёмкость резервируется в той же транзакции; если мест нет — объявление
 * остаётся в pending, возвращается 409.
 */
export const activatePendingAdvertisement = async (advertisementId, { moderationStatus, reviewedBy } = {}) => {
  const ad = await Advertisement.findById(advertisementId).select('location status').lean();
  if (!ad) throw ApiError.notFound('Advertisement not found');
  if (ad.status !== 'pending') {
    throw ApiError.conflict(`Only pending advertisements can be approved (current status: ${ad.status})`);
  }

  // Освобождаем места, занятые уже истёкшими объявлениями, даже если фоновая задача ещё не отработала
  await expireDueAdvertisements({ locationId: ad.location });

  return runInTransaction(async (session) => {
    await reserveCapacity(ad.location, session);
    try {
      const now = new Date();
      const current = await Advertisement.findOne({ _id: advertisementId, status: 'pending' })
        .select('durationDays')
        .session(session)
        .lean();
      if (!current) throw ApiError.conflict('Advertisement is no longer pending');

      const updated = await Advertisement.findOneAndUpdate(
        { _id: advertisementId, status: 'pending' },
        {
          $set: {
            status: 'active',
            moderationStatus: moderationStatus || 'approved',
            activatedAt: now,
            expiresAt: computeExpiresAt(now, current.durationDays),
            ...(reviewedBy ? { 'moderation.reviewedBy': reviewedBy, 'moderation.reviewedAt': now } : {}),
          },
        },
        { returnDocument: 'after', session }
      );
      if (!updated) throw ApiError.conflict('Advertisement is no longer pending');
      return updated;
    } catch (err) {
      // Без транзакции откатываем резерв вручную (компенсация)
      if (!session) await releaseCapacity(ad.location);
      throw err;
    }
  });
};

/**
 * Атомарный переход объявления из одного из fromStatuses в toStatus.
 * Если объявление было active — освобождает ровно одно место.
 * Возвращает { previousStatus, advertisement } или null, если переход не применим.
 */
export const transitionAdvertisement = async (
  advertisementId,
  { fromStatuses, toStatus, set = {}, extraFilter = {} }
) =>
  runInTransaction(async (session) => {
    const previous = await Advertisement.findOneAndUpdate(
      { _id: advertisementId, status: { $in: fromStatuses }, ...extraFilter },
      { $set: { status: toStatus, ...set } },
      { returnDocument: 'before', session }
    );
    if (!previous) return null;

    if (previous.status === 'active' && toStatus !== 'active') {
      await releaseCapacity(previous.location, session);
    }

    const advertisement = await Advertisement.findById(advertisementId).session(session);
    return { previousStatus: previous.status, advertisement };
  });

/**
 * Переводит истёкшие active-объявления в expired и освобождает ёмкость.
 * Используется фоновой задачей, а также перед резервированием места
 * на конкретной поверхности.
 */
export const expireDueAdvertisements = async ({ locationId, batchSize = 500 } = {}) => {
  const now = new Date();
  const filter = { status: 'active', expiresAt: { $lte: now } };
  if (locationId) filter.location = locationId;

  const due = await Advertisement.find(filter).select('_id').limit(batchSize).lean();
  let expired = 0;
  for (const { _id } of due) {
    const result = await transitionAdvertisement(_id, {
      fromStatuses: ['active'],
      toStatus: 'expired',
      // Повторная проверка срока внутри атомарного перехода
      extraFilter: { expiresAt: { $lte: now } },
    });
    if (result) expired += 1;
  }
  return expired;
};

/** Живое количество активных неистёкших объявлений на поверхности. */
export const countLiveActiveAdvertisements = (locationId) =>
  Advertisement.countDocuments({ location: locationId, status: 'active', expiresAt: { $gt: new Date() } });
