import ApiError from '../utils/ApiError.js';

/** Ролевая авторизация: authorize('admin'). Используется после protect. */
export const authorize =
  (...roles) =>
  (req, res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) return next(ApiError.forbidden('Insufficient permissions'));
    next();
  };

export const adminOnly = authorize('admin');
