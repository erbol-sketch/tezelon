import { getMapLocations } from '../services/map.service.js';
import ApiResponse from '../utils/ApiResponse.js';
import asyncHandler from '../utils/asyncHandler.js';

export const mapAdvertisements = asyncHandler(async (req, res) => {
  const q = req.validated.query;
  const filters = { categoryId: q.categoryId, type: q.type };
  if (q.bbox) {
    const [minLng, minLat, maxLng, maxLat] = q.bbox.split(',').map(Number);
    filters.bbox = { minLng, minLat, maxLng, maxLat };
  } else if (q.lat !== undefined && q.lng !== undefined) {
    filters.near = { latitude: q.lat, longitude: q.lng, radius: q.radius };
  }
  const locations = await getMapLocations(filters);
  ApiResponse.ok(res, locations, 'OK', { count: locations.length });
});
