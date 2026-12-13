import crypto from 'node:crypto';
import config from '../config/env.js';
import Advertisement from '../models/Advertisement.js';
import GroupLock from '../models/GroupLock.js';
import Location from '../models/Location.js';
import ApiError from '../utils/ApiError.js';
import { haversineDistanceMeters, toGeoPoint } from '../utils/geo.js';

/**
 * DYNAMIC AD GROUPS — группы объявлений, которые создают пользователи при публикации.
 *
 *  - Группа — документ Location с kind = 'group' (сразу approved/active, до 20 объявлений).
 *  - Объявление присоединяется к ближайшей доступной группе в радиусе GROUP_RADIUS_METERS
 *    от проверенной точки снимка; если групп рядом нет — создаётся новая в этой точке.
 *  - Группы не бывают ближе радиуса друг к другу: создание выполняется только под
 *    общей блокировкой 'group-create' и только если рядом нет ни одной группы (любого статуса).
 *  - Лимит считает ВСЕ объявления группы: pending + active с неистёкшим сроком.
 *    Подсчёт и создание объявления выполняются под блокировкой конкретной группы,
 *    поэтому параллельные публикации не превысят лимит. Место освобождается само,
 *    как только объявление отклонено, удалено или истекло (оно перестаёт попадать в подсчёт).
 *  - Старые поверхности (kind = surface) здесь не участвуют.
 *
 * Блокировка — документ с уникальным _id (GroupLock) и сроком аренды: работает одинаково
 * с транзакциями MongoDB и без них.
 */

const CREATE_LOCK = 'group-create';
const FULL = Symbol('GROUP_FULL');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Выполняет fn под блокировкой key; ждёт освобождения не дольше GROUP_LOCK_WAIT_MS. */
export const withGroupLock = async (key, fn) => {
  const owner = crypto.randomUUID();
  const deadline = Date.now() + config.groups.lockWaitMs;
  for (;;) {
    try {
      await GroupLock.create({ _id: key, owner, expiresAt: new Date(Date.now() + config.groups.lockLeaseMs) });
      break;
    } catch (err) {
      if (err?.code !== 11000) throw err;
      // Аренда упавшего процесса истекла — снимаем её и пробуем снова
      await GroupLock.deleteOne({ _id: key, expiresAt: { $lte: new Date() } });
      if (Date.now() > deadline) {
        throw ApiError.conflict('Too many simultaneous publications here, please retry', { code: 'GROUP_BUSY' });
      }
      await sleep(15 + Math.random() * 45);
    }
  }
  try {
    return await fn();
  } finally {
    await GroupLock.deleteOne({ _id: key, owner });
  }
};

/** Все группы (любого статуса) в радиусе от точки, ближайшие первыми. */
const findNearbyGroups = (point) =>
  Location.find({
    kind: 'group',
    coordinates: { $nearSphere: { $geometry: point, $maxDistance: config.groups.radiusMeters } },
  }).lean();

/** Занятые места группы: pending + active с неистёкшим сроком. */
export const countGroupSlots = (locationId, now = new Date()) =>
  Advertisement.countDocuments({
    location: locationId,
    $or: [{ status: 'pending' }, { status: 'active', expiresAt: { $gt: now } }],
  });

const groupCapacity = (group) => Math.min(group.maxAdvertisements, config.hardLocationCapacityLimit);

/**
 * Находит или создаёт группу для проверенной точки снимка и, удерживая место,
 * вызывает fn(group, distanceMeters) — создание объявления. Возвращает результат fn.
 * Ошибки: 409 GROUP_FULL (все группы рядом заполнены), 422 LOCATION_UNAVAILABLE
 * (группа рядом заблокирована), 409 GROUP_BUSY (не дождались блокировки).
 */
export const withGroupSlot = async (user, pubSession, fn) => {
  const { latitude, longitude } = pubSession.captureMetadata ?? {};
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw ApiError.unprocessable('Publication session has no verified on-location capture', { code: 'CAPTURE_NOT_VERIFIED' });
  }
  const point = toGeoPoint(longitude, latitude);

  let groups = await findNearbyGroups(point);
  if (groups.length === 0) {
    groups = await withGroupLock(CREATE_LOCK, async () => {
      // Повторная проверка под блокировкой: группу мог только что создать другой запрос
      const again = await findNearbyGroups(point);
      if (again.length) return again;
      const created = await Location.create({
        kind: 'group',
        name: 'Группа объявлений',
        surfaceType: 'other',
        coordinates: point,
        maxAdvertisements: config.hardLocationCapacityLimit,
        status: 'active',
        permissionStatus: 'approved',
        createdBy: user._id,
      });
      return [created.toObject()];
    });
  }

  const available = groups.filter((g) => g.status === 'active' && g.permissionStatus === 'approved');
  if (available.length === 0) {
    throw ApiError.unprocessable('The advertisement group at this place is not available for publishing', { code: 'LOCATION_UNAVAILABLE' });
  }

  for (const group of available) {
    const result = await withGroupLock(`group:${group._id}`, async () => {
      if ((await countGroupSlots(group._id)) >= groupCapacity(group)) return FULL;
      const [gLng, gLat] = group.coordinates.coordinates;
      const distanceMeters = Math.round(haversineDistanceMeters(latitude, longitude, gLat, gLng) * 100) / 100;
      return { value: await fn(group, distanceMeters) };
    });
    if (result !== FULL) return result.value;
  }

  throw ApiError.conflict('All advertisement groups at this place are full', {
    code: 'GROUP_FULL',
    details: { radiusMeters: config.groups.radiusMeters, capacity: config.hardLocationCapacityLimit },
  });
};
