import * as adService from '../services/advertisement.service.js';
import ApiResponse from '../utils/ApiResponse.js';
import asyncHandler from '../utils/asyncHandler.js';
import { getPagination } from '../utils/pagination.js';

export const createAdvertisement = asyncHandler(async (req, res) => {
  const ad = await adService.createAdvertisement(req.user, req.validated.body);
  if (ad.status === 'rejected') {
    // Автоматический отказ (hybrid): запись сохранена для аудита, сессию можно использовать повторно
    return ApiResponse.created(res, { ...ad.toJSON(), publication: ad.$locals.autoRejection }, 'Advertisement rejected by automatic moderation');
  }
  ApiResponse.created(res, ad, ad.status === 'active' ? 'Advertisement published' : 'Advertisement submitted for moderation');
});

export const listAdvertisements = asyncHandler(async (req, res) => {
  const q = req.validated.query;
  const { items, meta } = await adService.listPublicAdvertisements(q, getPagination(q));
  ApiResponse.ok(res, items, 'OK', meta);
});

export const nearbyAdvertisements = asyncHandler(async (req, res) => {
  const q = req.validated.query;
  const { items, meta } = await adService.listNearbyAdvertisements(
    { latitude: q.lat, longitude: q.lng, radius: q.radius, categoryId: q.categoryId, type: q.type, q: q.q },
    getPagination(q)
  );
  ApiResponse.ok(res, items, 'OK', meta);
});

export const locationAdvertisements = asyncHandler(async (req, res) => {
  const q = req.validated.query;
  const { items, meta } = await adService.listLocationAdvertisements(
    req.validated.params.locationId,
    q,
    getPagination(q)
  );
  ApiResponse.ok(res, items, 'OK', meta);
});

export const getAdvertisement = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, await adService.getAdvertisementById(req.validated.params.id, req.user));
});

export const updateAdvertisement = asyncHandler(async (req, res) => {
  const ad = await adService.updateAdvertisement(req.validated.params.id, req.user, req.validated.body);
  ApiResponse.ok(res, ad, 'Advertisement updated');
});

export const deleteAdvertisement = asyncHandler(async (req, res) => {
  await adService.deleteAdvertisement(req.validated.params.id, req.user);
  ApiResponse.ok(res, null, 'Advertisement deleted');
});
