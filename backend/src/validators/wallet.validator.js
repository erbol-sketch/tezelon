import { body, param, query } from 'express-validator';
import { TRANSACTION_STATUSES, TRANSACTION_TYPES } from '../models/WalletTransaction.js';
import { FINANCE_PERIODS } from '../services/finance.service.js';
import { ADJUSTMENT_MAX, TOPUP_LIMITS } from '../services/wallet.service.js';
import { mongoIdParam, paginationQuery } from './common.validator.js';

const txFilters = [
  query('type').optional().isIn(TRANSACTION_TYPES),
  query('status').optional().isIn(TRANSACTION_STATUSES),
  query('q').optional().isString().trim().isLength({ min: 1, max: 40 }).matches(/^[A-Za-z0-9-]+$/).withMessage('q must be a transaction ID'),
  query('from').optional().isISO8601(),
  query('to').optional().isISO8601(),
];

export const listTransactionsValidator = [...paginationQuery, ...txFilters];

export const adminListTransactionsValidator = [...paginationQuery, ...txFilters, query('userId').optional().isMongoId()];

export const transactionRefParam = [
  param('id').isString().isLength({ min: 3, max: 40 }).matches(/^[A-Za-z0-9-]+$/).withMessage('id must be a transaction id or code'),
];

export const createTopUpValidator = [
  body('amount')
    .isInt({ min: TOPUP_LIMITS.min, max: TOPUP_LIMITS.max })
    .withMessage(`amount must be an integer between ${TOPUP_LIMITS.min} and ${TOPUP_LIMITS.max}`)
    .toInt(),
  body('provider').isString().trim().isLength({ min: 1, max: 40 }),
];

export const testConfirmValidator = [mongoIdParam('id'), body('outcome').isIn(['success', 'fail'])];

export const financePeriodValidator = [query('period').optional().isIn(FINANCE_PERIODS)];

export const adjustBalanceValidator = [
  mongoIdParam('id'),
  body('amount')
    .isInt({ min: -ADJUSTMENT_MAX, max: ADJUSTMENT_MAX })
    .withMessage(`amount must be an integer between -${ADJUSTMENT_MAX} and ${ADJUSTMENT_MAX}`)
    .custom((v) => Number(v) !== 0)
    .withMessage('amount must not be zero')
    .toInt(),
  body('reason').isString().trim().isLength({ min: 5, max: 300 }).withMessage('reason must be 5-300 characters'),
  // Явное подтверждение: без него операция не выполняется
  body('confirm').custom((v) => v === true).withMessage('confirm must be true'),
  body('idempotencyKey')
    .isString()
    .matches(/^[A-Za-z0-9_-]{8,100}$/)
    .withMessage('idempotencyKey must be 8-100 characters: letters, digits, "-" or "_"'),
];

export const refundValidator = [
  mongoIdParam('id'),
  body('reason').isString().trim().isLength({ min: 5, max: 300 }).withMessage('reason must be 5-300 characters'),
  body('confirm').custom((v) => v === true).withMessage('confirm must be true'),
];
