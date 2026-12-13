import { rateLimit } from 'express-rate-limit';
import config from '../config/env.js';

const skip = () => config.isTest;

const message = (text) => ({ success: false, message: text });

export const apiLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  limit: config.rateLimit.max,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: message('Too many requests, please try again later'),
});

// Более строгий лимит для входа/регистрации (защита от перебора паролей)
export const authLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  limit: config.rateLimit.authMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: message('Too many authentication attempts, please try again later'),
});

export const uploadLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: message('Too many uploads, please try again later'),
});
