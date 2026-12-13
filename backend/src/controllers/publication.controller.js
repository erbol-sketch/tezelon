import * as publicationService from '../services/publication.service.js';
import ApiResponse from '../utils/ApiResponse.js';
import asyncHandler from '../utils/asyncHandler.js';

export const startPublication = asyncHandler(async (req, res) => {
  const session = await publicationService.startSession(req.user, req.validated.body.locationId);
  ApiResponse.created(res, session, 'Publication session started');
});

export const getPublication = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, await publicationService.getSession(req.validated.params.id, req.user));
});

export const cancelPublication = asyncHandler(async (req, res) => {
  await publicationService.cancelSession(req.user, req.validated.params.id);
  ApiResponse.ok(res, null, 'Publication session cancelled');
});
