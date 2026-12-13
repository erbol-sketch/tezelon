import mongoose from 'mongoose';
import config from '../config/env.js';
import Advertisement from '../models/Advertisement.js';
import Category from '../models/Category.js';
import Location from '../models/Location.js';
import { getMarkerColor } from '../utils/markerColor.js';
import { PUBLIC_LOCATION_FILTER } from './location.service.js';
import { publicAdvertisementMatch } from './advertisement.service.js';

const EARTH_RADIUS_METERS = 6_378_100;
const MAX_MAP_LOCATIONS = 1000;

const bboxToPolygon = ({ minLng, minLat, maxLng, maxLat }) => ({
  type: 'Polygon',
  coordinates: [
    [
      [minLng, minLat],
      [maxLng, minLat],
      [maxLng, maxLat],
      [minLng, maxLat],
      [minLng, minLat],
    ],
  ],
});

/**
 * КАРТА: объявления сгруппированы по физическим поверхностям.
 *
 * Количество считается «вживую» агрегацией по объявлениям со статусом active
 * и expiresAt > now (а не по счётчику Location), поэтому истечение и удаление
 * отражаются на карте сразу. Поверхности с 0 активных объявлений не попадают
 * в результат, т.к. группировка идёт от объявлений.
 */
export const getMapLocations = async ({ bbox, near, categoryId, type } = {}) => {
  const match = { ...publicAdvertisementMatch() };
  if (categoryId) match.category = new mongoose.Types.ObjectId(categoryId);
  if (type) match.type = type;
  if (bbox) {
    match.coordinates = { $geoWithin: { $geometry: bboxToPolygon(bbox) } };
  } else if (near) {
    match.coordinates = {
      $geoWithin: { $centerSphere: [[near.longitude, near.latitude], near.radius / EARTH_RADIUS_METERS] },
    };
  }

  const previewLimit = config.advertisements.mapPreviewLimit;

  const groups = await Advertisement.aggregate([
    { $match: match },
    { $sort: { activatedAt: -1 } },
    {
      $group: {
        _id: '$location',
        activeAdvertisementsCount: { $sum: 1 },
        previews: {
          $push: {
            _id: '$_id',
            title: '$title',
            type: '$type',
            imageUrl: '$imageUrl',
            category: '$category',
            expiresAt: '$expiresAt',
          },
        },
      },
    },
    {
      $lookup: {
        from: Location.collection.name,
        localField: '_id',
        foreignField: '_id',
        as: 'location',
        pipeline: [{ $match: { ...PUBLIC_LOCATION_FILTER } }],
      },
    },
    { $unwind: '$location' },
    { $match: { activeAdvertisementsCount: { $gt: 0 } } },
    { $sort: { activeAdvertisementsCount: -1, _id: 1 } },
    { $limit: MAX_MAP_LOCATIONS },
    {
      $project: {
        _id: 0,
        locationId: '$_id',
        name: '$location.name',
        coordinates: '$location.coordinates',
        address: '$location.address',
        surfaceType: '$location.surfaceType',
        maxAdvertisements: '$location.maxAdvertisements',
        activeAdvertisementsCount: 1,
        previews: { $slice: ['$previews', previewLimit] },
      },
    },
  ]);

  const categoryIds = [...new Set(groups.flatMap((g) => g.previews.map((p) => String(p.category))))];
  const categories = await Category.find({ _id: { $in: categoryIds } })
    .select('name slug icon')
    .lean();
  const byId = new Map(categories.map((c) => [String(c._id), c]));

  // Цвет маркера вычисляется на сервере по текущему количеству
  return groups.map((g) => ({
    ...g,
    markerColor: getMarkerColor(g.activeAdvertisementsCount),
    previews: g.previews.map((p) => ({ ...p, category: byId.get(String(p.category)) ?? null })),
  }));
};
