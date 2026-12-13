import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { verifyToken } from '../utils/generateToken.js';

const extractToken = (req) => {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
};

const resolveUser = async (token) => {
  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    const message = err.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token';
    throw ApiError.unauthorized(message);
  }

  const user = await User.findById(payload.sub).select('+tokenVersion');
  // Токен отозван (logout) или пользователь удалён
  if (!user || user.tokenVersion !== payload.tv) {
    throw ApiError.unauthorized('Invalid token');
  }
  if (user.isBlocked) {
    throw ApiError.forbidden('Account is blocked');
  }
  return user;
};

/** Требует валидный JWT в заголовке Authorization: Bearer <token>. */
export const protect = asyncHandler(async (req, res, next) => {
  const token = extractToken(req);
  if (!token) throw ApiError.unauthorized('Authentication required');
  req.user = await resolveUser(token);
  next();
});

/**
 * Необязательная аутентификация: если токен передан, он должен быть валидным;
 * без токена запрос обрабатывается как анонимный.
 */
export const optionalAuth = asyncHandler(async (req, res, next) => {
  const token = extractToken(req);
  if (token) req.user = await resolveUser(token);
  next();
});
