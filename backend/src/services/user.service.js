import Advertisement from '../models/Advertisement.js';
import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import generateToken from '../utils/generateToken.js';
import { buildPageMeta } from '../utils/pagination.js';
import { toSafeUser } from './auth.service.js';

export const updateProfile = async (userId, { name, phone, avatar }) => {
  const update = {};
  if (name !== undefined) update.name = name;
  if (phone !== undefined) update.phone = phone;
  if (avatar !== undefined) update.avatar = avatar;

  const user = await User.findByIdAndUpdate(userId, { $set: update }, { returnDocument: 'after', runValidators: true });
  if (!user) throw ApiError.notFound('User not found');
  return toSafeUser(user);
};

export const changePassword = async (userId, { currentPassword, newPassword }) => {
  const user = await User.findById(userId).select('+password +tokenVersion');
  if (!user) throw ApiError.notFound('User not found');
  if (!(await user.comparePassword(currentPassword))) {
    throw ApiError.unauthorized('Current password is incorrect');
  }
  user.password = newPassword;
  // Смена пароля завершает все остальные сессии
  user.tokenVersion += 1;
  await user.save();
  return { user: toSafeUser(user), token: generateToken(user) };
};

export const getPublicProfile = async (userId) => {
  const user = await User.findById(userId).select('name username avatar reputationScore createdAt isBlocked').lean();
  if (!user || user.isBlocked) throw ApiError.notFound('User not found');
  delete user.isBlocked;
  return user;
};

/** Объявления текущего пользователя во всех статусах (личный кабинет). */
export const listOwnAdvertisements = async (userId, { status }, pagination) => {
  const filter = { user: userId };
  if (status) filter.status = status;
  const [items, total] = await Promise.all([
    Advertisement.find(filter)
      .sort({ createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .populate('location', 'name address coordinates surfaceType')
      .populate('category', 'name slug icon')
      .lean(),
    Advertisement.countDocuments(filter),
  ]);
  // Объявление со статусом active, но истёкшим сроком, показываем как expired
  const now = new Date();
  for (const ad of items) {
    if (ad.status === 'active' && ad.expiresAt && ad.expiresAt <= now) ad.status = 'expired';
  }
  return { items, meta: buildPageMeta(pagination, total) };
};
