import { body } from 'express-validator';

const passwordRule = (field = 'password') =>
  body(field)
    .isString()
    .withMessage(`${field} must be a string`)
    .isLength({ min: 8, max: 128 })
    .withMessage(`${field} must be 8-128 characters long`)
    .matches(/[A-Za-z]/)
    .withMessage(`${field} must contain a letter`)
    .matches(/\d/)
    .withMessage(`${field} must contain a digit`);

export const registerValidator = [
  body('name').isString().trim().isLength({ min: 2, max: 80 }).withMessage('name must be 2-80 characters'),
  body('username')
    .isString()
    .trim()
    .toLowerCase()
    .isLength({ min: 3, max: 30 })
    .withMessage('username must be 3-30 characters')
    .matches(/^[a-z0-9_.]+$/)
    .withMessage('username may contain only letters, digits, "_" and "."'),
  body('email').isString().trim().isEmail().withMessage('A valid email is required').normalizeEmail({ gmail_remove_dots: false }),
  passwordRule(),
  body('phone')
    .optional()
    .isString()
    .trim()
    .matches(/^\+?[0-9\s\-()]{6,20}$/)
    .withMessage('phone has an invalid format'),
];

export const loginValidator = [
  body('email').isString().trim().isEmail().withMessage('A valid email is required').normalizeEmail({ gmail_remove_dots: false }),
  body('password').isString().notEmpty().withMessage('password is required').isLength({ max: 128 }),
];

export const updateProfileValidator = [
  body('name').optional().isString().trim().isLength({ min: 2, max: 80 }),
  body('phone')
    .optional()
    .isString()
    .trim()
    .matches(/^\+?[0-9\s\-()]{6,20}$/)
    .withMessage('phone has an invalid format'),
  body('avatar').optional().isURL({ protocols: ['https'], require_protocol: true }).withMessage('avatar must be an https URL'),
];

export const changePasswordValidator = [
  body('currentPassword').isString().notEmpty().withMessage('currentPassword is required'),
  passwordRule('newPassword'),
];
