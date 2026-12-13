import { body, query } from 'express-validator';
import config from '../config/env.js';
import { LOCATION_STATUSES, PERMISSION_STATUSES, SURFACE_TYPES } from '../models/Location.js';
import { geoQuery, mongoIdParam, paginationQuery } from './common.validator.js';

const anchorDataRule = body('anchorData')
  .optional()
  .isObject()
  .withMessage('anchorData must be an object')
  .custom((v) => JSON.stringify(v).length <= 10_000)
  .withMessage('anchorData is too large');

export const createLocationValidator = [
  body('name').isString().trim().isLength({ min: 2, max: 120 }).withMessage('name must be 2-120 characters'),
  body('description').optional().isString().trim().isLength({ max: 1000 }),
  body('address').optional().isString().trim().isLength({ max: 300 }),
  body('surfaceType').isIn(SURFACE_TYPES).withMessage(`surfaceType must be one of: ${SURFACE_TYPES.join(', ')}`),
  body('latitude').isFloat({ min: -90, max: 90 }).withMessage('latitude must be between -90 and 90').toFloat(),
  body('longitude').isFloat({ min: -180, max: 180 }).withMessage('longitude must be between -180 and 180').toFloat(),
  body('maxAdvertisements')
    .optional()
    .isInt({ min: 1, max: config.hardLocationCapacityLimit })
    .withMessage(`maxAdvertisements must be between 1 and ${config.hardLocationCapacityLimit}`)
    .toInt(),
  anchorDataRule,
];

export const updateLocationValidator = [
  mongoIdParam('id'),
  body('name').optional().isString().trim().isLength({ min: 2, max: 120 }),
  body('description').optional().isString().trim().isLength({ max: 1000 }),
  body('address').optional().isString().trim().isLength({ max: 300 }),
  body('surfaceType').optional().isIn(SURFACE_TYPES),
  body('status').optional().isIn(LOCATION_STATUSES),
  body('permissionStatus').optional().isIn(PERMISSION_STATUSES),
  body('maxAdvertisements').optional().isInt({ min: 1, max: config.hardLocationCapacityLimit }).toInt(),
  body('latitude').optional().isFloat({ min: -90, max: 90 }).toFloat(),
  body('longitude').optional().isFloat({ min: -180, max: 180 }).toFloat(),
  anchorDataRule,
];

export const listLocationsValidator = [
  ...paginationQuery,
  query('surfaceType').optional().isIn(SURFACE_TYPES),
  query('status').optional().isIn(LOCATION_STATUSES),
  query('permissionStatus').optional().isIn(PERMISSION_STATUSES),
  query('mine').optional().isBoolean().toBoolean(),
];

export const nearbyLocationsValidator = [
  ...geoQuery({ required: true }),
  ...paginationQuery,
  query('surfaceType').optional().isIn(SURFACE_TYPES),
];

export const locationIdValidator = [mongoIdParam('id')];
