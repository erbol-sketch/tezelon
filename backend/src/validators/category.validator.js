import { body } from 'express-validator';
import { mongoIdParam } from './common.validator.js';

export const createCategoryValidator = [
  body('name').isString().trim().isLength({ min: 2, max: 60 }).matches(/[A-Za-z0-9]/),
  body('description').optional().isString().trim().isLength({ max: 300 }),
  body('icon').optional().isString().trim().isLength({ max: 100 }),
  body('isActive').optional().isBoolean().toBoolean(),
];

export const updateCategoryValidator = [
  mongoIdParam('id'),
  body('name').optional().isString().trim().isLength({ min: 2, max: 60 }).matches(/[A-Za-z0-9]/),
  body('description').optional().isString().trim().isLength({ max: 300 }),
  body('icon').optional().isString().trim().isLength({ max: 100 }),
  body('isActive').optional().isBoolean().toBoolean(),
];

export const categoryIdValidator = [mongoIdParam('id')];
