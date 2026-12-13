import { createReport } from '../services/moderation.service.js';
import ApiResponse from '../utils/ApiResponse.js';
import asyncHandler from '../utils/asyncHandler.js';

export const create = asyncHandler(async (req, res) => {
  const report = await createReport(req.user, req.validated.body);
  ApiResponse.created(res, report, 'Report submitted');
});
