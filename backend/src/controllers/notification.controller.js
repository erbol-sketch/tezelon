import * as notifications from '../services/notification.service.js';
import ApiResponse from '../utils/ApiResponse.js';
import asyncHandler from '../utils/asyncHandler.js';
import { getPagination } from '../utils/pagination.js';

export const list = asyncHandler(async (req, res) => {
  const { items, meta } = await notifications.listNotifications(req.user._id, getPagination(req.validated.query));
  ApiResponse.ok(res, items, 'OK', meta);
});

export const unreadCount = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, { count: await notifications.countUnread(req.user._id) });
});

export const markRead = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, await notifications.markAsRead(req.user._id, req.validated.params.id), 'Notification marked as read');
});

export const markAllRead = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, await notifications.markAllAsRead(req.user._id), 'All notifications marked as read');
});

export const broadcast = asyncHandler(async (req, res) => {
  const result = await notifications.broadcastToAllUsers(req.user, req.validated.body);
  if (result.duplicate) return ApiResponse.ok(res, result.broadcast, 'Broadcast was already sent');
  ApiResponse.created(res, result.broadcast, 'Broadcast sent');
});

export const listBroadcasts = asyncHandler(async (req, res) => {
  const { items, meta } = await notifications.listBroadcasts(getPagination(req.validated.query));
  ApiResponse.ok(res, items, 'OK', meta);
});
