import * as moderation from '../services/moderation.service.js';
import ApiResponse from '../utils/ApiResponse.js';
import asyncHandler from '../utils/asyncHandler.js';
import { getPagination } from '../utils/pagination.js';

export const pendingAdvertisements = asyncHandler(async (req, res) => {
  const { items, meta } = await moderation.listPendingAdvertisements(getPagination(req.validated.query));
  ApiResponse.ok(res, items, 'OK', meta);
});

export const approveAdvertisement = asyncHandler(async (req, res) => {
  const ad = await moderation.approveAdvertisement(req.validated.params.id, req.user);
  ApiResponse.ok(res, ad, 'Advertisement approved');
});

export const rejectAdvertisement = asyncHandler(async (req, res) => {
  const ad = await moderation.rejectAdvertisement(req.validated.params.id, req.user, req.validated.body.reason);
  ApiResponse.ok(res, ad, 'Advertisement rejected');
});

export const listReports = asyncHandler(async (req, res) => {
  const q = req.validated.query;
  const { items, meta } = await moderation.listReports(q, getPagination(q));
  ApiResponse.ok(res, items, 'OK', meta);
});

export const getReport = asyncHandler(async (req, res) => {
  const report = await moderation.getReport(req.validated.params.id);
  ApiResponse.ok(res, report);
});

export const reviewReport = asyncHandler(async (req, res) => {
  const result = await moderation.reviewReport(req.validated.params.id, req.user, req.validated.body);
  ApiResponse.ok(res, result, 'Report updated');
});

export const listUsers = asyncHandler(async (req, res) => {
  const q = req.validated.query;
  const { items, meta } = await moderation.listUsers(q, getPagination(q));
  ApiResponse.ok(res, items, 'OK', meta);
});

export const blockUser = asyncHandler(async (req, res) => {
  const result = await moderation.setUserBlocked(req.validated.params.id, req.user, req.validated.body);
  ApiResponse.ok(res, result, result.user.isBlocked ? 'User blocked' : 'User unblocked');
});

export const pendingLocations = asyncHandler(async (req, res) => {
  const { items, meta } = await moderation.listLocationsByPermission('pending', getPagination(req.validated.query));
  ApiResponse.ok(res, items, 'OK', meta);
});

export const approveLocation = asyncHandler(async (req, res) => {
  const location = await moderation.setLocationPermission(req.validated.params.id, 'approved');
  ApiResponse.ok(res, location, 'Location approved');
});

export const rejectLocation = asyncHandler(async (req, res) => {
  const location = await moderation.setLocationPermission(req.validated.params.id, 'rejected');
  ApiResponse.ok(res, location, 'Location rejected');
});
