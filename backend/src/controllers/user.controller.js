import * as userService from '../services/user.service.js';
import ApiResponse from '../utils/ApiResponse.js';
import asyncHandler from '../utils/asyncHandler.js';
import { getPagination } from '../utils/pagination.js';

export const updateMe = asyncHandler(async (req, res) => {
  const user = await userService.updateProfile(req.user._id, req.validated.body);
  ApiResponse.ok(res, user, 'Profile updated');
});

export const changePassword = asyncHandler(async (req, res) => {
  const result = await userService.changePassword(req.user._id, req.validated.body);
  ApiResponse.ok(res, result, 'Password changed');
});

export const myAdvertisements = asyncHandler(async (req, res) => {
  const { items, meta } = await userService.listOwnAdvertisements(
    req.user._id,
    req.validated.query,
    getPagination(req.validated.query)
  );
  ApiResponse.ok(res, items, 'OK', meta);
});

export const getPublicProfile = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, await userService.getPublicProfile(req.validated.params.id));
});
