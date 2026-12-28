import mongoose from 'mongoose';
import config from '../config/env.js';
import Advertisement from '../models/Advertisement.js';
import Category from '../models/Category.js';
import Location from '../models/Location.js';
import PublicationSession from '../models/PublicationSession.js';
import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import { toGeoPoint } from '../utils/geo.js';
import { buildPageMeta } from '../utils/pagination.js';
import { runInTransaction } from '../utils/transaction.js';
import { VERDICTS, evaluateAdvertisement, getModerationMode, toAuditRecord, toAuthorReasons } from './autoModeration.service.js';
import { getActiveCategory } from './category.service.js';
import { withGroupSlot } from './group.service.js';
import {
  computeExpiresAt,
  countLiveActiveAdvertisements,
  expireDueAdvertisements,
  releaseCapacity,
  reserveCapacity,
  transitionAdvertisement,
} from './lifecycle.service.js';
import { PUBLIC_LOCATION_FILTER, getPublicLocationOrFail } from './location.service.js';
import { deleteImage } from './upload.service.js';
import { assertCanAffordPublication, chargeForPublication, notifyCharged, reverseCharge } from './wallet.service.js';

const isAdmin = (user) => user?.role === 'admin';
const isOwner = (user, ad) => user && String(ad.user?._id ?? ad.user) === String(user._id);

// Типы, для которых обязательна загрузка изображения объявления
const TYPES_REQUIRING_CONTENT_IMAGE = ['photo', 'graffiti'];

/**
 * ПУБЛИЧНАЯ ВИДИМОСТЬ: только active и expiresAt > now.
 * Проверка срока выполняется в каждом запросе, поэтому истёкшее объявление
 * не попадёт в выдачу, даже если фоновая задача ещё не перевела его в expired.
 */
export const publicAdvertisementMatch = (now = new Date()) => ({ status: 'active', expiresAt: { $gt: now } });

const visibleLocationLookup = () => [
  {
    $lookup: {
      from: Location.collection.name,
      localField: 'location',
      foreignField: '_id',
      as: 'location',
      pipeline: [
        { $match: { ...PUBLIC_LOCATION_FILTER } },
        { $project: { name: 1, address: 1, coordinates: 1, surfaceType: 1 } },
      ],
    },
  },
  { $unwind: '$location' },
];

const publicPopulateStages = () => [
  {
    $lookup: {
      from: Category.collection.name,
      localField: 'category',
      foreignField: '_id',
      as: 'category',
      pipeline: [{ $project: { name: 1, slug: 1, icon: 1 } }],
    },
  },
  { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
  {
    $lookup: {
      from: User.collection.name,
      localField: 'user',
      foreignField: '_id',
      as: 'user',
      pipeline: [{ $project: { username: 1, name: 1, avatar: 1 } }],
    },
  },
  { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
  // Точные GPS-координаты пользователя и служебные поля публично не отдаём
  {
    $project: {
      captureMetadata: 0,
      captureImage: 0,
      publicationSession: 0,
      moderation: 0,
      imagePublicId: 0,
      reportsCount: 0,
      autoModeration: 0,
      __v: 0,
    },
  },
];

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const buildFilterMatch = ({ categoryId, type, locationId, q }) => {
  const match = {};
  if (categoryId) match.category = new mongoose.Types.ObjectId(categoryId);
  if (type) match.type = type;
  if (locationId) match.location = new mongoose.Types.ObjectId(locationId);
  if (q) {
    const re = new RegExp(escapeRegex(q), 'i');
    match.$or = [{ title: re }, { description: re }];
  }
  return match;
};

const SORTS = {
  newest: { activatedAt: -1, _id: -1 },
  oldest: { activatedAt: 1, _id: 1 },
  expiring: { expiresAt: 1, _id: 1 },
};

const runPublicQuery = async ({ firstStages, sort, pagination }) => {
  const [result] = await Advertisement.aggregate([
    ...firstStages,
    ...visibleLocationLookup(),
    ...(sort ? [{ $sort: sort }] : []),
    {
      $facet: {
        items: [{ $skip: pagination.skip }, { $limit: pagination.limit }, ...publicPopulateStages()],
        total: [{ $count: 'count' }],
      },
    },
  ]);
  const total = result.total[0]?.count ?? 0;
  return { items: result.items, meta: buildPageMeta(pagination, total) };
};

/** Публичный список активных объявлений с фильтрами и пагинацией. */
export const listPublicAdvertisements = (filters, pagination) =>
  runPublicQuery({
    firstStages: [{ $match: { ...publicAdvertisementMatch(), ...buildFilterMatch(filters) } }],
    sort: SORTS[filters.sort] || SORTS.newest,
    pagination,
  });

/** Активные объявления конкретной поверхности. */
export const listLocationAdvertisements = async (locationId, filters, pagination) => {
  await getPublicLocationOrFail(locationId);
  return listPublicAdvertisements({ ...filters, locationId }, pagination);
};

/** Ближайшие активные объявления, отсортированные по расстоянию. */
export const listNearbyAdvertisements = ({ latitude, longitude, radius, ...filters }, pagination) =>
  runPublicQuery({
    firstStages: [
      {
        $geoNear: {
          near: toGeoPoint(longitude, latitude),
          distanceField: 'distanceMeters',
          maxDistance: radius,
          spherical: true,
          key: 'coordinates',
          query: { ...publicAdvertisementMatch(), ...buildFilterMatch(filters) },
        },
      },
    ],
    sort: null, // $geoNear уже отсортировал по расстоянию
    pagination,
  });

/**
 * Одно объявление. Публично — только если оно видно на карте;
 * владелец и администратор видят его в любом статусе, включая метаданные съёмки.
 */
export const getAdvertisementById = async (id, viewer) => {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound('Advertisement not found');

  if (viewer) {
    const ad = await Advertisement.findById(id)
      // Подробные причины автоматической модерации — только администратору
      .select(isAdmin(viewer) ? '+autoModeration.reasons' : '')
      .populate('location', 'name address coordinates surfaceType status permissionStatus')
      .populate('category', 'name slug icon')
      .populate('user', 'username name avatar')
      .lean();
    if (ad && (isAdmin(viewer) || isOwner(viewer, ad))) {
      if (ad.status === 'active' && ad.expiresAt && ad.expiresAt <= new Date()) ad.status = 'expired';
      return ad;
    }
  }

  const [publicAd] = await Advertisement.aggregate([
    { $match: { _id: new mongoose.Types.ObjectId(id), ...publicAdvertisementMatch() } },
    ...visibleLocationLookup(),
    ...publicPopulateStages(),
  ]);
  if (!publicAd) throw ApiError.notFound('Advertisement not found');
  return publicAd;
};

/**
 * СОЗДАНИЕ ОБЪЯВЛЕНИЯ (финальный шаг сессии публикации).
 *
 * Требования:
 *  - сессия публикации принадлежит пользователю, проверена (verified) и не истекла;
 *  - снимок поверхности сделан и загружен в этой сессии;
 *  - поверхность одобрена и активна;
 *  - в режиме без пре-модерации — атомарно резервируется место (≤ 20).
 *
 * Потребление сессии, резервирование места и создание объявления выполняются
 * в одной транзакции: при конкурентной публикации на одну поверхность
 * MongoDB либо сериализует операции, либо повторяет транзакцию
 * (WriteConflict), и лимит никогда не превышается.
 */
export const createAdvertisement = async (user, data) => {
  if (user.isBlocked) throw ApiError.forbidden('Blocked users cannot publish advertisements');

  const pubSession = await PublicationSession.findOne({ _id: data.publicationSessionId, user: user._id }).lean();
  if (!pubSession) throw ApiError.notFound('Publication session not found');
  if (pubSession.status !== 'verified' || !pubSession.verification?.passed || !pubSession.captureImage) {
    throw ApiError.unprocessable('Publication session has no verified on-location capture', {
      code: 'CAPTURE_NOT_VERIFIED',
    });
  }
  if (pubSession.expiresAt <= new Date()) throw ApiError.unprocessable('Publication session has expired');
  if (TYPES_REQUIRING_CONTENT_IMAGE.includes(data.type) && !pubSession.contentImage) {
    throw ApiError.unprocessable(`Advertisement type "${data.type}" requires an uploaded advertisement image`);
  }

  await getActiveCategory(data.categoryId);

  // DYNAMIC AD GROUPS: сессия без поверхности — группа определяется по проверенной
  // точке снимка (присоединение или создание), место удерживается под блокировкой группы
  if (!pubSession.location) {
    return withGroupSlot(user, pubSession, (group, distanceMeters) =>
      createForLocation(user, data, { ...pubSession, verification: { ...pubSession.verification, distanceMeters } }, group)
    );
  }

  const location = await Location.findOne({ _id: pubSession.location, ...PUBLIC_LOCATION_FILTER }).lean();
  if (!location) throw ApiError.unprocessable('Location is no longer available for publishing');
  return createForLocation(user, data, pubSession, location);
};

/** Общий путь создания объявления на известной поверхности или в группе. */
const createForLocation = async (user, data, pubSession, location) => {
  // Режим модерации: manual — всё в очередь; auto — всё сразу; hybrid — по вердикту
  const mode = getModerationMode();
  let evaluation = null;
  if (mode === 'hybrid') {
    evaluation = await evaluateAdvertisement({ user, title: data.title, description: data.description, type: data.type });
    // REJECT не занимает место и не расходует сессию — отдельный путь без резервирования
    if (evaluation.verdict === VERDICTS.REJECT) {
      return recordAutoRejection({ user, data, pubSession, location, evaluation });
    }
  }

  // КОШЕЛЁК: без 500 сумов объявление не создаётся (быстрая проверка; окончательная — атомарно при списании)
  await assertCanAffordPublication(user, pubSession._id);

  // Освобождаем места истёкших объявлений до проверки ёмкости
  await expireDueAdvertisements({ locationId: location._id });

  const autoActivate = mode === 'auto' || (mode === 'hybrid' && evaluation.verdict === VERDICTS.SAFE);
  if (!autoActivate) {
    // Pending не занимает ёмкость, но не принимаем объявления на заведомо заполненную поверхность
    const liveCount = await countLiveActiveAdvertisements(location._id);
    if (liveCount >= Math.min(location.maxAdvertisements, config.hardLocationCapacityLimit)) {
      throw ApiError.conflict('This location has reached its maximum number of active advertisements', {
        code: 'LOCATION_FULL',
      });
    }
  }

  const durationDays = data.durationDays ?? config.advertisements.defaultDurationDays;
  const meta = pubSession.captureMetadata;

  let charge = null;
  const ad = await runInTransaction(async (session) => {
    const now = new Date();
    charge = null;
    // ID объявления заранее: им помечается списание (одно объявление — одно списание)
    const advertisementId = new mongoose.Types.ObjectId();
    // 1. Атомарно потребляем сессию — одна сессия = одно объявление
    const consumed = await PublicationSession.findOneAndUpdate(
      { _id: pubSession._id, user: user._id, status: 'verified', expiresAt: { $gt: now } },
      { $set: { status: 'consumed', consumedAt: now } },
      { returnDocument: 'after', session }
    );
    if (!consumed) throw ApiError.conflict('Publication session is no longer valid');

    let reserved = false;
    try {
      // 2. Резервируем место (только если объявление сразу становится активным)
      if (autoActivate) {
        await reserveCapacity(location._id, session);
        reserved = true;
      }

      // 3. Списываем стоимость размещения (в той же транзакции: ошибка размещения откатывает списание)
      charge = await chargeForPublication(
        { userId: user._id, advertisementId, publicationSessionId: pubSession._id, title: data.title },
        session
      );

      // 4. Создаём объявление
      const [created] = await Advertisement.create(
        [
          {
            _id: advertisementId,
            title: data.title,
            description: data.description,
            user: user._id,
            location: location._id,
            category: data.categoryId,
            type: data.type,
            imageUrl: pubSession.contentImage?.url,
            imagePublicId: pubSession.contentImage?.publicId,
            captureImage: pubSession.captureImage,
            coordinates: location.coordinates,
            captureMetadata: {
              capturedAt: meta.capturedAt,
              latitude: meta.latitude,
              longitude: meta.longitude,
              accuracy: meta.accuracy,
              captureMethod: meta.captureMethod,
              distanceMeters: pubSession.verification.distanceMeters,
              verificationLevel: pubSession.verification.level,
            },
            publicationSession: pubSession._id,
            durationDays,
            status: autoActivate ? 'active' : 'pending',
            moderationStatus: autoActivate ? 'auto_approved' : 'pending',
            activatedAt: autoActivate ? now : undefined,
            expiresAt: autoActivate ? computeExpiresAt(now, durationDays) : null,
            autoModeration: evaluation ? toAuditRecord(evaluation) : undefined,
          },
        ],
        { session }
      );

      await PublicationSession.updateOne({ _id: pubSession._id }, { $set: { advertisement: created._id } }, { session });
      return created;
    } catch (err) {
      // Компенсация для MongoDB без транзакций
      if (!session) {
        if (reserved) await releaseCapacity(location._id);
        if (charge) await reverseCharge(charge);
        await PublicationSession.updateOne(
          { _id: pubSession._id, status: 'consumed' },
          { $set: { status: 'verified' }, $unset: { consumedAt: 1 } }
        );
      }
      throw err;
    }
  });

  if (charge) await notifyCharged(user._id, charge);
  return toAuthorView(ad);
};

/**
 * Ответ автору: подробные причины и совпавшие термины — только администратору,
 * автор видит вердикт и общий код (CONTENT_REQUIRES_REVIEW / CONTENT_REJECTED).
 * Иначе по кодам причин можно было бы перебором выяснить состав стоп-листа.
 */
const toAuthorView = (ad) => {
  if (ad?.autoModeration) {
    ad.autoModeration.matchedTerms = undefined;
    ad.autoModeration.reasons = toAuthorReasons(ad.autoModeration.verdict);
  }
  return ad;
};

/**
 * АВТОМАТИЧЕСКИЙ ОТКАЗ (REJECT, режим hybrid).
 *
 *  - Запись объявления сохраняется со статусом rejected / auto_rejected (аудит),
 *    место на поверхности НЕ резервируется, репутация НЕ меняется.
 *  - Сессия публикации НЕ расходуется: пользователь может исправить текст и
 *    отправить объявление снова без повторной съёмки на месте (защита от ложных
 *    срабатываний). Число отказов на сессию ограничено; счётчик меняется атомарно.
 *  - Одна сессия по-прежнему даёт не больше одного принятого объявления:
 *    принятие возможно только через атомарное потребление verified → consumed
 *    и уникальный индекс publicationSession. Отклонённая запись это поле не занимает.
 *  - Отклонённая запись НЕ ссылается на файлы Cloudinary — ими владеет сессия.
 *    На последнем допустимом отказе сессия переводится в failed, и её файлы
 *    удаляются сразу (без «сиротских» файлов). Истёкшие/отменённые сессии
 *    очищаются существующими механизмами (cancelSession, cleanupStaleSessions).
 */
const recordAutoRejection = async ({ user, data, pubSession, location, evaluation }) => {
  const max = config.moderation.maxAutoRejectionsPerSession;
  const durationDays = data.durationDays ?? config.advertisements.defaultDurationDays;
  const meta = pubSession.captureMetadata;

  const { ad, attempt, failedSession } = await runInTransaction(async (session) => {
    const now = new Date();
    const counted = await PublicationSession.findOneAndUpdate(
      {
        _id: pubSession._id,
        user: user._id,
        status: 'verified',
        expiresAt: { $gt: now },
        $or: [{ autoRejectCount: { $lt: max } }, { autoRejectCount: { $exists: false } }],
      },
      { $inc: { autoRejectCount: 1 } },
      { returnDocument: 'after', session }
    );
    if (!counted) throw ApiError.conflict('Publication session is no longer valid');

    try {
      const [created] = await Advertisement.create(
        [
          {
            title: data.title,
            description: data.description,
            user: user._id,
            location: location._id,
            category: data.categoryId,
            type: data.type,
            coordinates: location.coordinates,
            captureMetadata: {
              capturedAt: meta.capturedAt,
              latitude: meta.latitude,
              longitude: meta.longitude,
              accuracy: meta.accuracy,
              captureMethod: meta.captureMethod,
              distanceMeters: pubSession.verification.distanceMeters,
              verificationLevel: pubSession.verification.level,
            },
            durationDays,
            status: 'rejected',
            moderationStatus: 'auto_rejected',
            expiresAt: null,
            // Подробные причины — в autoModeration.reasons (видит только администратор)
            moderation: { reason: 'Rejected by automatic moderation' },
            autoModeration: toAuditRecord(evaluation, pubSession._id),
          },
        ],
        { session }
      );

      // Лимит отказов исчерпан — закрываем сессию (только если её никто не потребил)
      let closed = null;
      if (counted.autoRejectCount >= max) {
        closed = await PublicationSession.findOneAndUpdate(
          { _id: pubSession._id, status: 'verified' },
          { $set: { status: 'failed' } },
          { returnDocument: 'after', session }
        ).lean();
      }
      return { ad: created, attempt: counted.autoRejectCount, failedSession: closed };
    } catch (err) {
      // Компенсация без транзакций: возвращаем попытку
      if (!session) {
        await PublicationSession.updateOne({ _id: pubSession._id, autoRejectCount: { $gt: 0 } }, { $inc: { autoRejectCount: -1 } });
      }
      throw err;
    }
  });

  // После фиксации: файлы закрытой сессии больше никому не нужны
  if (failedSession) {
    await Promise.all([deleteImage(failedSession.captureImage?.publicId), deleteImage(failedSession.contentImage?.publicId)]);
  }

  ad.$locals.autoRejection = {
    publicationSessionId: pubSession._id,
    publicationSessionStatus: failedSession ? 'failed' : 'verified',
    remainingAttempts: failedSession ? 0 : Math.max(0, max - attempt),
  };
  return toAuthorView(ad);
};

const EDITABLE_STATUSES = ['pending', 'active'];

/**
 * Редактирование содержимого. Статус не меняется, поэтому счётчик ёмкости
 * не затрагивается (повторного инкремента нет).
 */
export const updateAdvertisement = async (id, user, data) => {
  const ad = await Advertisement.findById(id).lean();
  if (!ad) throw ApiError.notFound('Advertisement not found');
  if (!isAdmin(user) && !isOwner(user, ad)) throw ApiError.forbidden('You can only edit your own advertisements');

  const update = {};
  if (data.title !== undefined) update.title = data.title;
  if (data.description !== undefined) update.description = data.description;
  if (data.categoryId !== undefined) {
    await getActiveCategory(data.categoryId);
    update.category = data.categoryId;
  }
  if (!Object.keys(update).length) throw ApiError.badRequest('Nothing to update');

  // HYBRID: правку автора повторно проверяет автоматическая модерация.
  // Активное объявление меняется только при вердикте SAFE; иначе правка
  // отклоняется, а старая активная версия остаётся без изменений.
  // Правка администратором чужого объявления — действие модератора, без проверки.
  let checked = null;
  if (getModerationMode() === 'hybrid' && isOwner(user, ad) && EDITABLE_STATUSES.includes(ad.status)) {
    const evaluation = await evaluateAdvertisement({
      user,
      title: update.title ?? ad.title,
      description: update.description !== undefined ? update.description : ad.description,
      type: ad.type,
    });
    if (ad.status === 'active' && evaluation.verdict !== VERDICTS.SAFE) {
      throw ApiError.unprocessable('Changes require moderation and were not applied; the current version stays published', {
        code: 'EDIT_NOT_AUTO_APPROVED',
        details: { verdict: evaluation.verdict, reasons: toAuthorReasons(evaluation.verdict) },
      });
    }
    const audit = toAuditRecord(evaluation);
    for (const [key, value] of Object.entries(audit)) update[`autoModeration.${key}`] = value;
    // ОПТИМИСТИЧЕСКАЯ БЛОКИРОВКА: запись выполняется, только если объявление
    // осталось тем, что видел классификатор. Иначе две одновременные правки
    // (заголовка и описания), каждая проверенная со старым значением другого
    // поля, сложились бы в текст, который никто не проверял. Статус фиксируется
    // так же: одобренная между проверкой и записью правка не станет активной.
    checked = {
      status: ad.status,
      title: ad.title,
      description: ad.description ?? null, // null совпадает и с отсутствующим полем
      verdict: evaluation.verdict,
    };
  }

  // Условие по статусу и сроку — защита от гонки с истечением/удалением
  const updated = await Advertisement.findOneAndUpdate(
    {
      _id: id,
      ...(checked
        ? { status: checked.status, title: checked.title, description: checked.description }
        : { status: { $in: EDITABLE_STATUSES } }),
      $or: [{ status: 'pending' }, { expiresAt: { $gt: new Date() } }],
    },
    { $set: update },
    { returnDocument: 'after', runValidators: true }
  )
    .populate('location', 'name address coordinates surfaceType')
    .populate('category', 'name slug icon');
  if (!updated && checked) {
    throw ApiError.conflict('Advertisement was changed while your edit was being checked; reload it and try again', {
      code: 'EDIT_CONFLICT',
    });
  }
  if (!updated) throw ApiError.conflict(`Advertisement cannot be edited in its current state`);
  if (checked && updated.autoModeration) updated.autoModeration.reasons = toAuthorReasons(checked.verdict);
  return updated;
};

/** Удаление (мягкое): статус deleted, освобождение места, удаление изображений. */
export const deleteAdvertisement = async (id, user) => {
  const ad = await Advertisement.findById(id).lean();
  if (!ad) throw ApiError.notFound('Advertisement not found');
  if (!isAdmin(user) && !isOwner(user, ad)) throw ApiError.forbidden('You can only delete your own advertisements');

  const result = await transitionAdvertisement(id, {
    fromStatuses: ['pending', 'active'],
    toStatus: 'deleted',
  });
  if (!result) throw ApiError.conflict(`Advertisement is already ${ad.status}`);

  await Promise.all([deleteImage(ad.imagePublicId), deleteImage(ad.captureImage?.publicId)]);
  return result.advertisement;
};
