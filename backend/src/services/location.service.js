import mongoose from 'mongoose';
import config from '../config/env.js';
import Advertisement from '../models/Advertisement.js';
import Location from '../models/Location.js';
import PublicationSession from '../models/PublicationSession.js';
import ApiError from '../utils/ApiError.js';
import { toGeoPoint } from '../utils/geo.js';
import { getMarkerColor } from '../utils/markerColor.js';
import { buildPageMeta } from '../utils/pagination.js';
import { countLiveActiveAdvertisements } from './lifecycle.service.js';
import { countGroupSlots } from './group.service.js';

// Публично видны только одобренные и активные поверхности
export const PUBLIC_LOCATION_FILTER = Object.freeze({ status: 'active', permissionStatus: 'approved' });

const isAdmin = (user) => user?.role === 'admin';
const isOwner = (user, location) => user && String(location.createdBy) === String(user._id);

const DUPLICATE_RADIUS_METERS = config.locationDuplicateRadiusMeters;

/**
 * Создание поверхности. Одна физическая поверхность = один документ Location,
 * поэтому рядом (в радиусе LOCATION_DUPLICATE_RADIUS_METERS) с поверхностью
 * того же типа вторую создать нельзя — нужно использовать существующую.
 * Поверхность от обычного пользователя ждёт одобрения (permissionStatus=pending),
 * от администратора — сразу одобрена.
 */
export const createLocation = async (user, data) => {
  const point = toGeoPoint(data.longitude, data.latitude);

  if (DUPLICATE_RADIUS_METERS > 0) {
    const duplicate = await Location.findOne({
      surfaceType: data.surfaceType,
      permissionStatus: { $ne: 'rejected' },
      coordinates: { $nearSphere: { $geometry: point, $maxDistance: DUPLICATE_RADIUS_METERS } },
    })
      .select('_id')
      .lean();
    if (duplicate) {
      throw ApiError.conflict('A surface of this type already exists at this place', {
        code: 'LOCATION_DUPLICATE',
        details: { existingLocationId: duplicate._id },
      });
    }
  }

  const admin = isAdmin(user);
  const location = await Location.create({
    name: data.name,
    description: data.description,
    address: data.address,
    surfaceType: data.surfaceType,
    coordinates: point,
    anchorData: data.anchorData,
    createdBy: user._id,
    maxAdvertisements: admin && data.maxAdvertisements ? data.maxAdvertisements : config.maxLocationCapacity,
    permissionStatus: admin ? 'approved' : 'pending',
  });
  return location;
};

export const listLocations = async (viewer, query, pagination) => {
  const filter = {};
  if (isAdmin(viewer)) {
    if (query.status) filter.status = query.status;
    if (query.permissionStatus) filter.permissionStatus = query.permissionStatus;
  } else if (query.mine && viewer) {
    filter.createdBy = viewer._id;
  } else {
    Object.assign(filter, PUBLIC_LOCATION_FILTER);
  }
  if (query.surfaceType) filter.surfaceType = query.surfaceType;

  const [items, total] = await Promise.all([
    Location.find(filter).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    Location.countDocuments(filter),
  ]);
  return { items, meta: buildPageMeta(pagination, total) };
};

/** Поиск ближайших публичных поверхностей ($geoNear по 2dsphere-индексу). */
export const findNearbyLocations = async ({ latitude, longitude, radius, surfaceType }, pagination) => {
  const query = { ...PUBLIC_LOCATION_FILTER };
  if (surfaceType) query.surfaceType = surfaceType;

  const [result] = await Location.aggregate([
    {
      $geoNear: {
        near: toGeoPoint(longitude, latitude),
        distanceField: 'distanceMeters',
        maxDistance: radius,
        spherical: true,
        query,
        key: 'coordinates',
      },
    },
    {
      $facet: {
        items: [{ $skip: pagination.skip }, { $limit: pagination.limit }, { $project: { __v: 0 } }],
        total: [{ $count: 'count' }],
      },
    },
  ]);
  const total = result.total[0]?.count ?? 0;
  // Dynamic Ad Groups: заполненность группы — pending + active (как при публикации),
  // счётчик activeAdvertisementsCount учитывает только опубликованные
  await Promise.all(
    result.items.filter((l) => l.kind === 'group').map(async (l) => {
      l.occupiedSlots = await countGroupSlots(l._id);
    })
  );
  return { items: result.items, meta: buildPageMeta(pagination, total) };
};

export const getLocationById = async (id, viewer) => {
  const location = await Location.findById(id).lean();
  const visible =
    location &&
    ((location.status === 'active' && location.permissionStatus === 'approved') ||
      isAdmin(viewer) ||
      isOwner(viewer, location));
  if (!visible) throw ApiError.notFound('Location not found');

  // Живое количество (не зависит от того, отработала ли фоновая задача истечения)
  const liveCount = await countLiveActiveAdvertisements(location._id);
  return {
    ...location,
    activeAdvertisementsCount: liveCount,
    availableSlots: Math.max(0, location.maxAdvertisements - liveCount),
    markerColor: getMarkerColor(liveCount),
  };
};

const OWNER_EDITABLE = ['name', 'description', 'address', 'anchorData'];
const ADMIN_EDITABLE = [...OWNER_EDITABLE, 'surfaceType', 'status', 'permissionStatus', 'maxAdvertisements'];

/**
 * Владелец может редактировать описательные поля, пока поверхность не одобрена.
 * Администратор может менять всё, включая координаты, статус и лимит.
 */
export const updateLocation = async (id, user, data) => {
  const location = await Location.findById(id);
  if (!location) throw ApiError.notFound('Location not found');

  const admin = isAdmin(user);
  if (!admin) {
    if (!isOwner(user, location)) throw ApiError.forbidden('You can only modify your own locations');
    if (location.permissionStatus === 'approved') {
      throw ApiError.forbidden('Approved locations can only be modified by an administrator');
    }
  }

  const allowed = admin ? ADMIN_EDITABLE : OWNER_EDITABLE;
  const forbiddenFields = Object.keys(data).filter(
    (k) => !allowed.includes(k) && !(admin && (k === 'latitude' || k === 'longitude'))
  );
  if (forbiddenFields.length) {
    throw ApiError.forbidden(`You are not allowed to modify: ${forbiddenFields.join(', ')}`);
  }

  for (const key of allowed) {
    if (data[key] !== undefined) location[key] = data[key];
  }

  let coordinatesChanged = false;
  if (admin && (data.latitude !== undefined || data.longitude !== undefined)) {
    if (data.latitude === undefined || data.longitude === undefined) {
      throw ApiError.badRequest('Both latitude and longitude are required to move a location');
    }
    location.coordinates = toGeoPoint(data.longitude, data.latitude);
    coordinatesChanged = true;
  }

  await location.save();

  // Координаты объявлений — копия координат поверхности, синхронизируем
  if (coordinatesChanged) {
    await Advertisement.updateMany({ location: location._id }, { $set: { coordinates: location.coordinates } });
  }
  return location;
};

/**
 * Удаление поверхности возможно, только если на ней нет активных
 * или ожидающих модерации объявлений.
 */
export const deleteLocation = async (id, user) => {
  const location = await Location.findById(id);
  if (!location) throw ApiError.notFound('Location not found');

  if (!isAdmin(user)) {
    if (!isOwner(user, location)) throw ApiError.forbidden('You can only delete your own locations');
    if (location.permissionStatus === 'approved') {
      throw ApiError.forbidden('Approved locations can only be deleted by an administrator');
    }
  }

  const hasAds = await Advertisement.exists({
    location: location._id,
    $or: [{ status: 'pending' }, { status: 'active', expiresAt: { $gt: new Date() } }],
  });
  if (hasAds) {
    throw ApiError.conflict('Location has active or pending advertisements. Block it instead of deleting.');
  }

  await PublicationSession.updateMany(
    { location: location._id, status: { $in: ['started', 'verified'] } },
    { $set: { status: 'cancelled' } }
  );
  await location.deleteOne();
};

export const getPublicLocationOrFail = async (id) => {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound('Location not found');
  const location = await Location.findOne({ _id: id, ...PUBLIC_LOCATION_FILTER }).lean();
  if (!location) throw ApiError.notFound('Location not found');
  return location;
};
