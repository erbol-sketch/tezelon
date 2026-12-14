import { body } from 'express-validator';
import { NOTIFICATION_MESSAGE_MAX, NOTIFICATION_TITLE_MAX } from '../models/Notification.js';

export const broadcastValidator = [
  body('title')
    .isString()
    .withMessage('title must be a string')
    .trim()
    .isLength({ min: 3, max: NOTIFICATION_TITLE_MAX })
    .withMessage(`title must be 3-${NOTIFICATION_TITLE_MAX} characters long`),
  body('message')
    .isString()
    .withMessage('message must be a string')
    .trim()
    .isLength({ min: 1, max: NOTIFICATION_MESSAGE_MAX })
    .withMessage(`message must be 1-${NOTIFICATION_MESSAGE_MAX} characters long`),
  body('idempotencyKey')
    .isString()
    .withMessage('idempotencyKey is required')
    .matches(/^[A-Za-z0-9_-]{8,100}$/)
    .withMessage('idempotencyKey must be 8-100 characters: letters, digits, "-" or "_"'),
];
