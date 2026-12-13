import * as authService from '../services/auth.service.js';
import ApiResponse from '../utils/ApiResponse.js';
import asyncHandler from '../utils/asyncHandler.js';

export const register = asyncHandler(async (req, res) => {
  const result = await authService.register(req.validated.body);
  ApiResponse.created(res, result, 'Registration successful');
});

export const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.validated.body);
  ApiResponse.ok(res, result, 'Login successful');
});

export const logout = asyncHandler(async (req, res) => {
  await authService.logout(req.user._id);
  ApiResponse.ok(res, null, 'Logged out');
});

export const me = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, authService.toSafeUser(req.user));
});
