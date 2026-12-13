import mongoose from 'mongoose';
import multer from 'multer';
import config from '../config/env.js';
import ApiError from '../utils/ApiError.js';

export const notFound = (req, res, next) => {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
};

/** Приводит известные типы ошибок к ApiError с корректным HTTP-статусом. */
const normalizeError = (err) => {
  if (err instanceof ApiError) return err;

  if (err instanceof mongoose.Error.CastError) {
    return ApiError.badRequest(`Invalid value for field "${err.path}"`);
  }
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    return ApiError.badRequest('Validation failed', { details });
  }
  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || 'field';
    return ApiError.conflict(`A record with this ${field} already exists`);
  }
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return new ApiError(413, `File is too large. Maximum size is ${config.upload.maxSizeMb} MB`);
    }
    return ApiError.badRequest(`Upload error: ${err.message}`);
  }
  if (err?.type === 'entity.parse.failed') {
    return ApiError.badRequest('Malformed JSON body');
  }
  if (err?.type === 'entity.too.large') {
    return new ApiError(413, 'Request body is too large');
  }
  return null;
};

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
  const apiError = normalizeError(err);

  if (!apiError) {
    // Непредвиденная ошибка: логируем полностью, клиенту — безопасное сообщение
    console.error('[error]', err);
    const body = { success: false, message: 'Internal server error' };
    if (!config.isProduction) {
      body.error = err?.message;
      body.stack = err?.stack;
    }
    return res.status(500).json(body);
  }

  const body = { success: false, message: apiError.message };
  if (apiError.code) body.code = apiError.code;
  if (apiError.details) body.errors = apiError.details;
  return res.status(apiError.statusCode).json(body);
};
