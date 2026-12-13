import { body, query } from 'express-validator';
import config from '../config/env.js';
import { AD_STATUSES, AD_TYPES, CAPTURE_METHODS } from '../models/Advertisement.js';
import { REPORT_REASONS, REPORT_STATUSES } from '../models/Report.js';
import { geoQuery, mongoIdParam, paginationQuery } from './common.validator.js';

const SORT_OPTIONS = ['newest', 'oldest', 'expiring'];

const filterQuery = [
  query('categoryId').optional().isMongoId(),
  query('type').optional().isIn(AD_TYPES),
  query('q').optional().isString().trim().isLength({ min: 1, max: 100 }),
];

export const createAdvertisementValidator = [
  body('publicationSessionId').isMongoId().withMessage('publicationSessionId is required'),
  body('title').isString().trim().isLength({ min: 3, max: 120 }).withMessage('title must be 3-120 characters'),
  body('description').optional().isString().trim().isLength({ max: 2000 }),
  body('categoryId').isMongoId().withMessage('categoryId must be a valid id'),
  body('type').isIn(AD_TYPES).withMessage(`type must be one of: ${AD_TYPES.join(', ')}`),
  body('durationDays')
    .optional()
    .isInt({ min: 1, max: config.advertisements.maxDurationDays })
    .withMessage(`durationDays must be between 1 and ${config.advertisements.maxDurationDays}`)
    .toInt(),
];

export const updateAdvertisementValidator = [
  mongoIdParam('id'),
  body('title').optional().isString().trim().isLength({ min: 3, max: 120 }),
  body('description').optional().isString().trim().isLength({ max: 2000 }),
  body('categoryId').optional().isMongoId(),
];

export const listAdvertisementsValidator = [
  ...paginationQuery,
  ...filterQuery,
  query('locationId').optional().isMongoId(),
  query('sort').optional().isIn(SORT_OPTIONS),
];

export const locationAdvertisementsValidator = [
  mongoIdParam('locationId'),
  ...paginationQuery,
  ...filterQuery,
  query('sort').optional().isIn(SORT_OPTIONS),
];

export const nearbyAdvertisementsValidator = [...geoQuery({ required: true }), ...paginationQuery, ...filterQuery];

export const mapValidator = [
  ...geoQuery({ required: false, maxRadius: 100_000, defaultRadius: 5000 }),
  query('bbox')
    .optional()
    .isString()
    .custom((v) => {
      const parts = v.split(',').map(Number);
      if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return false;
      const [minLng, minLat, maxLng, maxLat] = parts;
      return (
        minLng >= -180 && maxLng <= 180 && minLat >= -90 && maxLat <= 90 && minLng < maxLng && minLat < maxLat
      );
    })
    .withMessage('bbox must be "minLng,minLat,maxLng,maxLat"'),
  query('categoryId').optional().isMongoId(),
  query('type').optional().isIn(AD_TYPES),
];

export const ownAdvertisementsValidator = [...paginationQuery, query('status').optional().isIn(AD_STATUSES)];

export const advertisementIdValidator = [mongoIdParam('id')];

// ───────────── Сессия публикации и загрузка ─────────────

// locationId — старый сценарий (поверхность); без него — публикация в динамическую группу
export const startPublicationValidator = [body('locationId').optional().isMongoId().withMessage('locationId must be a valid id')];

export const uploadImageValidator = [
  body('publicationSessionId').isMongoId().withMessage('publicationSessionId is required'),
  body('purpose').isIn(['capture', 'content']).withMessage('purpose must be "capture" or "content"'),
  // Метаданные съёмки обязательны для снимка на месте
  body('capturedAt')
    .if(body('purpose').equals('capture'))
    .isISO8601({ strict: true })
    .withMessage('capturedAt must be an ISO 8601 timestamp'),
  body('latitude')
    .if(body('purpose').equals('capture'))
    .isFloat({ min: -90, max: 90 })
    .withMessage('latitude must be between -90 and 90')
    .toFloat(),
  body('longitude')
    .if(body('purpose').equals('capture'))
    .isFloat({ min: -180, max: 180 })
    .withMessage('longitude must be between -180 and 180')
    .toFloat(),
  body('accuracy')
    .if(body('purpose').equals('capture'))
    .isFloat({ min: 0, max: 100_000 })
    .withMessage('accuracy (meters) is required')
    .toFloat(),
  body('captureMethod')
    .if(body('purpose').equals('capture'))
    .isIn(CAPTURE_METHODS)
    .withMessage(`captureMethod must be one of: ${CAPTURE_METHODS.join(', ')} (gallery uploads are not allowed)`),
];

export const deleteImageValidator = [
  body('publicationSessionId').isMongoId().withMessage('publicationSessionId is required'),
  body('purpose').isIn(['capture', 'content']).withMessage('purpose must be "capture" or "content"'),
];

// ───────────── Жалобы и модерация ─────────────

export const createReportValidator = [
  body('advertisementId').isMongoId().withMessage('advertisementId must be a valid id'),
  body('reason').isIn(REPORT_REASONS).withMessage(`reason must be one of: ${REPORT_REASONS.join(', ')}`),
  body('description').optional().isString().trim().isLength({ max: 1000 }),
];

export const listReportsValidator = [
  ...paginationQuery,
  query('status').optional().isIn(REPORT_STATUSES),
  query('advertisementId').optional().isMongoId(),
];

export const reviewReportValidator = [
  mongoIdParam('id'),
  body('status').isIn(['reviewed', 'resolved', 'rejected']),
  body('resolutionNote').optional().isString().trim().isLength({ max: 500 }),
  body('removeAdvertisement').optional().isBoolean().toBoolean(),
];

export const rejectAdvertisementValidator = [
  mongoIdParam('id'),
  body('reason').isString().trim().isLength({ min: 3, max: 500 }).withMessage('reason must be 3-500 characters'),
];

export const blockUserValidator = [
  mongoIdParam('id'),
  body('isBlocked').optional().isBoolean().toBoolean(),
  body('isBlocked').default(true),
  body('reason').optional().isString().trim().isLength({ max: 500 }),
  body('removeAdvertisements').optional().isBoolean().toBoolean(),
];

export const listUsersValidator = [
  ...paginationQuery,
  query('q').optional().isString().trim().isLength({ max: 100 }),
  query('isBlocked').optional().isBoolean().toBoolean(),
];
