import * as locationService from '../services/location.service.js';
import ApiResponse from '../utils/ApiResponse.js';
import asyncHandler from '../utils/asyncHandler.js';
import { getPagination } from '../utils/pagination.js';

export const createLocation = asyncHandler(async (req, res) => {
  const location = await locationService.createLocation(req.user, req.validated.body);
  ApiResponse.created(
    res,
    location,
    location.permissionStatus === 'approved' ? 'Location created' : 'Location submitted for approval'
  );
});

export const listLocations = asyncHandler(async (req, res) => {
  const q = req.validated.query;
  const { items, meta } = await locationService.listLocations(req.user, q, getPagination(q));
  ApiResponse.ok(res, items, 'OK', meta);
});

export const nearbyLocations = asyncHandler(async (req, res) => {
  const q = req.validated.query;
  const { items, meta } = await locationService.findNearbyLocations(
    { latitude: q.lat, longitude: q.lng, radius: q.radius, surfaceType: q.surfaceType },
    getPagination(q)
  );
  ApiResponse.ok(res, items, 'OK', meta);
});

export const getLocation = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, await locationService.getLocationById(req.validated.params.id, req.user));
});

export const updateLocation = asyncHandler(async (req, res) => {
  const location = await locationService.updateLocation(req.validated.params.id, req.user, req.validated.body);
  ApiResponse.ok(res, location, 'Location updated');
});

export const deleteLocation = asyncHandler(async (req, res) => {
  await locationService.deleteLocation(req.validated.params.id, req.user);
  ApiResponse.ok(res, null, 'Location deleted');
});
