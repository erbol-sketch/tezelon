import config from '../config/env.js';
import Location from '../models/Location.js';
import PublicationSession from '../models/PublicationSession.js';
import ApiError from '../utils/ApiError.js';
import { PUBLIC_LOCATION_FILTER } from './location.service.js';
import { verifyPresence } from './presence.service.js';
import { deleteImage, ensureStorageConfigured, uploadImage, validateImageFile } from './upload.service.js';

const MAX_OPEN_SESSIONS_PER_USER = 3;
const OPEN_STATUSES = ['started', 'verified'];

const sessionTtlMs = () => config.presence.sessionTtlMinutes * 60 * 1000;

const openSessionFilter = (sessionId, userId) => ({
  _id: sessionId,
  user: userId,
  status: { $in: OPEN_STATUSES },
  expiresAt: { $gt: new Date() },
});

/** Шаг 1: открыть сессию публикации для одобренной активной поверхности. */
export const startSession = async (user, locationId) => {
  if (user.isBlocked) throw ApiError.forbidden('Blocked users cannot publish advertisements');

  // Без locationId — публикация в динамическую группу (группа определится по снимку)
  let location = null;
  if (locationId) {
    // Несуществующая поверхность — 404; существующая, но не одобренная/заблокированная — 422
    location = await Location.findById(locationId).lean();
    if (!location) throw ApiError.notFound('Location not found');
    if (location.status !== PUBLIC_LOCATION_FILTER.status || location.permissionStatus !== PUBLIC_LOCATION_FILTER.permissionStatus) {
      throw ApiError.unprocessable('Location is not available for publishing', { code: 'LOCATION_UNAVAILABLE' });
    }
    // В группу объявления попадают только через групповую публикацию (лимит считает pending)
    if (location.kind === 'group') {
      throw ApiError.unprocessable('Advertisement groups accept publications only without locationId', {
        code: 'GROUP_PUBLICATION_REQUIRED',
      });
    }
  }

  const openCount = await PublicationSession.countDocuments({
    user: user._id,
    status: { $in: OPEN_STATUSES },
    expiresAt: { $gt: new Date() },
  });
  if (openCount >= MAX_OPEN_SESSIONS_PER_USER) {
    throw new ApiError(429, 'Too many open publication sessions. Finish or cancel an existing one.');
  }

  return PublicationSession.create({
    user: user._id,
    location: location?._id ?? null,
    expiresAt: new Date(Date.now() + sessionTtlMs()),
  });
};

export const getSession = async (sessionId, user) => {
  const session = await PublicationSession.findOne({ _id: sessionId, user: user._id });
  if (!session) throw ApiError.notFound('Publication session not found');
  return session;
};

const getOpenSessionOrFail = async (sessionId, user) => {
  const session = await PublicationSession.findOne(openSessionFilter(sessionId, user._id));
  if (!session) throw ApiError.unprocessable('Publication session is not open (expired, consumed or not found)');
  return session;
};

/**
 * Шаг 2: снимок поверхности камерой приложения + метаданные съёмки.
 * Сначала проверяются метаданные (без загрузки файла), затем содержимое
 * файла, затем изображение загружается в Cloudinary.
 */
export const attachCaptureImage = async (user, sessionId, file, metadata) => {
  if (user.isBlocked) throw ApiError.forbidden('Blocked users cannot publish advertisements');
  ensureStorageConfigured();
  validateImageFile(file);

  // Атомарно учитываем попытку (защита от подбора координат)
  const session = await PublicationSession.findOneAndUpdate(
    { ...openSessionFilter(sessionId, user._id), captureAttempts: { $lt: config.presence.maxCaptureAttempts } },
    { $inc: { captureAttempts: 1 } },
    { returnDocument: 'after' }
  );
  if (!session) {
    await getOpenSessionOrFail(sessionId, user);
    throw new ApiError(429, 'Maximum number of capture attempts reached for this session');
  }

  // Группа: точки привязки ещё нет — проверяем снимок без расстояния, но со строгой точностью GPS
  const isGroup = !session.location;
  let location = null;
  if (!isGroup) {
    location = await Location.findOne({ _id: session.location, ...PUBLIC_LOCATION_FILTER }).lean();
    if (!location) throw ApiError.unprocessable('Location is no longer available for publishing');
  }
  const maxGpsAccuracyMeters = isGroup ? config.groups.maxGpsAccuracyMeters : config.presence.maxGpsAccuracyMeters;

  const verification = verifyPresence({ location, metadata, sessionStartedAt: session.createdAt, maxGpsAccuracyMeters });
  if (!verification.passed) {
    await PublicationSession.updateOne(
      { _id: session._id },
      { $set: { 'verification.failureReasons': verification.failureReasons } }
    );
    throw ApiError.unprocessable('Physical presence verification failed', {
      code: 'PRESENCE_VERIFICATION_FAILED',
      details: {
        reasons: verification.failureReasons,
        distanceMeters: verification.distanceMeters,
        maxDistanceMeters: isGroup ? config.groups.radiusMeters : config.presence.maxDistanceMeters,
        maxGpsAccuracyMeters,
      },
    });
  }

  const uploaded = await uploadImage(file);
  const previousPublicId = session.captureImage?.publicId;

  const updated = await PublicationSession.findOneAndUpdate(
    openSessionFilter(sessionId, user._id),
    {
      $set: {
        status: 'verified',
        captureImage: uploaded,
        captureMetadata: {
          capturedAt: new Date(metadata.capturedAt),
          latitude: metadata.latitude,
          longitude: metadata.longitude,
          accuracy: metadata.accuracy,
          captureMethod: metadata.captureMethod,
        },
        verification: {
          passed: true,
          level: verification.level,
          distanceMeters: verification.distanceMeters,
          captureAgeSeconds: verification.captureAgeSeconds,
          failureReasons: [],
          verifiedAt: new Date(),
          attestation: { provider: null, verified: false },
        },
      },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    // Сессия закрылась параллельно — не оставляем «сиротское» изображение
    await deleteImage(uploaded.publicId);
    throw ApiError.conflict('Publication session was closed during upload');
  }
  if (previousPublicId) await deleteImage(previousPublicId);
  return updated;
};

/**
 * Шаг 3 (опционально): изображение самого объявления. Для type=photo это
 * может быть заранее подготовленное (в т.ч. AI-сгенерированное) изображение —
 * но опубликовать его можно только в рамках сессии с проверенным снимком
 * на месте, обхода через галерею нет.
 */
export const attachContentImage = async (user, sessionId, file) => {
  if (user.isBlocked) throw ApiError.forbidden('Blocked users cannot publish advertisements');
  ensureStorageConfigured();
  validateImageFile(file);
  const session = await getOpenSessionOrFail(sessionId, user);

  const uploaded = await uploadImage(file);
  const previousPublicId = session.contentImage?.publicId;
  const updated = await PublicationSession.findOneAndUpdate(
    openSessionFilter(sessionId, user._id),
    { $set: { contentImage: uploaded } },
    { returnDocument: 'after' }
  );
  if (!updated) {
    await deleteImage(uploaded.publicId);
    throw ApiError.conflict('Publication session was closed during upload');
  }
  if (previousPublicId) await deleteImage(previousPublicId);
  return updated;
};

/** Удаление загруженного изображения из сессии (пересъёмка / замена). */
export const removeSessionImage = async (user, sessionId, purpose) => {
  const session = await getOpenSessionOrFail(sessionId, user);
  const field = purpose === 'capture' ? 'captureImage' : 'contentImage';
  const publicId = session[field]?.publicId;
  if (!publicId) throw ApiError.notFound('No image of this type in the session');

  const update = { $unset: { [field]: 1 } };
  if (purpose === 'capture') {
    // Без снимка сессия снова не проверена
    update.$set = { status: 'started', 'verification.passed': false, 'verification.level': 'none' };
    update.$unset.captureMetadata = 1;
  }
  const updated = await PublicationSession.findOneAndUpdate(openSessionFilter(sessionId, user._id), update, {
    returnDocument: 'after',
  });
  if (!updated) throw ApiError.conflict('Publication session was closed');
  await deleteImage(publicId);
  return updated;
};

export const cancelSession = async (user, sessionId) => {
  const session = await PublicationSession.findOneAndUpdate(
    { _id: sessionId, user: user._id, status: { $in: OPEN_STATUSES } },
    { $set: { status: 'cancelled' } },
    { returnDocument: 'after' }
  );
  if (!session) throw ApiError.notFound('Open publication session not found');
  await Promise.all([deleteImage(session.captureImage?.publicId), deleteImage(session.contentImage?.publicId)]);
  return session;
};

/**
 * Очистка просроченных/отменённых сессий, изображения которых так и не
 * стали объявлениями (чтобы не копить мусор в Cloudinary).
 */
export const cleanupStaleSessions = async ({ batchSize = 200 } = {}) => {
  const now = new Date();
  const stale = await PublicationSession.find({
    $or: [
      { status: { $in: OPEN_STATUSES }, expiresAt: { $lte: now } },
      { status: { $in: ['cancelled', 'failed'] } },
    ],
  })
    .limit(batchSize)
    .lean();

  let removed = 0;
  for (const s of stale) {
    // Удаляем документ только если он всё ещё не потреблён
    const res = await PublicationSession.deleteOne({ _id: s._id, status: { $ne: 'consumed' } });
    if (res.deletedCount) {
      await Promise.all([deleteImage(s.captureImage?.publicId), deleteImage(s.contentImage?.publicId)]);
      removed += 1;
    }
  }
  return removed;
};
