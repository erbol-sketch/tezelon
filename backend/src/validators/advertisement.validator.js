import { body, query } from 'express-validator';
import config from '../config/env.js';
import { AD_STATUSES, AD_TYPES, CAPTURE_METHODS } from '../models/Advertisement.js';
import { REPORT_DESCRIPTION_MAX, REPORT_NOTE_MAX, REPORT_STATUSES, REPORT_SUBMIT_REASONS } from '../models/Report.js';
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
  // Новые жалобы — только с причинами из формы; устаревшие причины остаются лишь в истории
  body('reason').isIn(REPORT_SUBMIT_REASONS).withMessage(`reason must be one of: ${REPORT_SUBMIT_REASONS.join(', ')}`),
  body('description')
    .optional({ values: 'null' })
    .isString()
    .withMessage('description must be a string')
    .trim()
    .isLength({ max: REPORT_DESCRIPTION_MAX })
    .withMessage(`description must be at most ${REPORT_DESCRIPTION_MAX} characters`),
];

export const listReportsValidator = [
  ...paginationQuery,
  query('status').optional().isIn(REPORT_STATUSES),
  query('advertisementId').optional().isMongoId(),
];

export const reportIdValidator = [mongoIdParam('id')];

export const reviewReportValidator = [
  mongoIdParam('id'),
  body('status').isIn(['reviewed', 'resolved', 'rejected']).withMessage('status must be reviewed, resolved or rejected'),
  body('resolutionNote').optional({ values: 'null' }).isString().trim().isLength({ max: REPORT_NOTE_MAX }),
  body('removeAdvertisement')
    .optional()
    .isBoolean({ strict: true })
    .withMessage('removeAdvertisement must be a boolean')
    .toBoolean()
    // Снять объявление можно только вместе с подтверждением нарушения
    .custom((remove, { req }) => !remove || req.body.status === 'resolved')
    .withMessage('removeAdvertisement is allowed only with status "resolved"'),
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
