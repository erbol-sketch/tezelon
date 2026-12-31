import { Router } from 'express';
import * as admin from '../controllers/admin.controller.js';
import * as notifications from '../controllers/notification.controller.js';
import * as wallet from '../controllers/wallet.controller.js';
import { adminOnly } from '../middleware/admin.middleware.js';
import { protect } from '../middleware/auth.middleware.js';
import validate from '../middleware/validate.middleware.js';
import {
  blockUserValidator,
  listReportsValidator,
  listUsersValidator,
  rejectAdvertisementValidator,
  reportIdValidator,
  reviewReportValidator,
} from '../validators/advertisement.validator.js';
import { mongoIdParam, paginationQuery } from '../validators/common.validator.js';
import { broadcastValidator } from '../validators/notification.validator.js';
import {
  adjustBalanceValidator,
  adminListTransactionsValidator,
  financePeriodValidator,
  refundValidator,
  transactionRefParam,
} from '../validators/wallet.validator.js';

const router = Router();

// Все маршруты администратора требуют JWT и роль admin
router.use(protect, adminOnly);

/**
 * @openapi
 * /admin/advertisements/pending:
 *   get:
 *     tags: [Admin]
 *     summary: Moderation queue (oldest first, includes capture metadata)
 *     security: [{ bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/Page' }, { $ref: '#/components/parameters/Limit' } ]
 *     responses:
 *       200: { $ref: '#/components/responses/AdvertisementList' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 */
router.get('/advertisements/pending', validate(paginationQuery), admin.pendingAdvertisements);

/**
 * @openapi
 * /admin/advertisements/{id}/approve:
 *   patch:
 *     tags: [Admin]
 *     summary: Approve a pending advertisement (reserves a capacity slot atomically)
 *     description: |
 *       403 SELF_MODERATION_FORBIDDEN — an admin cannot approve their own advertisement.
 *       409 LOCATION_FULL — no free slot; the advertisement stays pending.
 *       422 LOCATION_UNAVAILABLE — the location is not approved or is blocked.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *       422: { $ref: '#/components/responses/Unprocessable' }
 */
router.patch('/advertisements/:id/approve', validate([mongoIdParam('id')]), admin.approveAdvertisement);

/**
 * @openapi
 * /admin/advertisements/{id}/reject:
 *   patch:
 *     tags: [Admin]
 *     summary: Reject a pending or active advertisement (frees a slot if it was active)
 *     security: [{ bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [reason]
 *             properties:
 *               reason: { type: string }
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.patch('/advertisements/:id/reject', validate(rejectAdvertisementValidator), admin.rejectAdvertisement);

/**
 * @openapi
 * /admin/reports:
 *   get:
 *     tags: [Admin]
 *     summary: List reports
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - $ref: '#/components/parameters/Page'
 *       - $ref: '#/components/parameters/Limit'
 *       - { in: query, name: status, schema: { type: string, enum: [pending, reviewed, resolved, rejected] }, description: 'pending = new, reviewed = in review' }
 *       - { in: query, name: advertisementId, schema: { type: string } }
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 */
router.get('/reports', validate(listReportsValidator), admin.listReports);

/**
 * @openapi
 * /admin/reports/{id}:
 *   get:
 *     tags: [Admin]
 *     summary: Report details (advertisement content, author, reporter, decision history, other reports on the same advertisement)
 *     security: [{ bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   patch:
 *     tags: [Admin]
 *     summary: Decide on a report; optionally take down the reported advertisement
 *     description: |
 *       Transitions: pending → reviewed; pending/reviewed → resolved | rejected. resolved and rejected are final
 *       (409 REPORT_ALREADY_DECIDED), so a repeated request never takes the advertisement down twice.
 *       removeAdvertisement is allowed only with status=resolved and uses the regular moderation rejection
 *       (frees the slot, keeps the advertisement and the report history). If the advertisement is no longer
 *       pending/active, the decision is saved and advertisementAlreadyInactive=true is returned.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [status]
 *             properties:
 *               status: { type: string, enum: [reviewed, resolved, rejected] }
 *               resolutionNote: { type: string, maxLength: 500 }
 *               removeAdvertisement: { type: boolean }
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.get('/reports/:id', validate(reportIdValidator), admin.getReport);
router.patch('/reports/:id', validate(reviewReportValidator), admin.reviewReport);

/**
 * @openapi
 * /admin/users:
 *   get:
 *     tags: [Admin]
 *     summary: List users
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - $ref: '#/components/parameters/Page'
 *       - $ref: '#/components/parameters/Limit'
 *       - { in: query, name: q, schema: { type: string } }
 *       - { in: query, name: isBlocked, schema: { type: boolean } }
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 */
router.get('/users', validate(listUsersValidator), admin.listUsers);

/**
 * @openapi
 * /admin/users/{id}/block:
 *   patch:
 *     tags: [Admin]
 *     summary: Block or unblock a user
 *     description: Blocked users cannot log in or publish; their tokens are revoked. With removeAdvertisements=true their pending/active advertisements are rejected.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               isBlocked: { type: boolean, default: true }
 *               reason: { type: string }
 *               removeAdvertisements: { type: boolean, default: false }
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.patch('/users/:id/block', validate(blockUserValidator), admin.blockUser);

/**
 * @openapi
 * /admin/locations/pending:
 *   get:
 *     tags: [Admin]
 *     summary: Locations waiting for permission approval
 *     security: [{ bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/Page' }, { $ref: '#/components/parameters/Limit' } ]
 *     responses:
 *       200: { $ref: '#/components/responses/LocationList' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 * /admin/locations/{id}/approve:
 *   patch:
 *     tags: [Admin]
 *     summary: Approve a location
 *     security: [{ bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       404: { $ref: '#/components/responses/NotFound' }
 * /admin/locations/{id}/reject:
 *   patch:
 *     tags: [Admin]
 *     summary: Reject a location
 *     security: [{ bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get('/locations/pending', validate(paginationQuery), admin.pendingLocations);
router.patch('/locations/:id/approve', validate([mongoIdParam('id')]), admin.approveLocation);
router.patch('/locations/:id/reject', validate([mongoIdParam('id')]), admin.rejectLocation);

/**
 * @openapi
 * /admin/notifications/broadcast:
 *   post:
 *     tags: [Admin]
 *     summary: Send an in-app notification to all registered (not blocked) users
 *     description: Delivered in batches. Repeating a request with the same idempotencyKey returns the existing broadcast (200) instead of sending again.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [title, message, idempotencyKey]
 *             properties:
 *               title: { type: string, minLength: 3, maxLength: 100 }
 *               message: { type: string, minLength: 1, maxLength: 1000 }
 *               idempotencyKey: { type: string, pattern: '^[A-Za-z0-9_-]{8,100}$' }
 *     responses:
 *       201: { description: Broadcast sent }
 *       200: { description: Same idempotencyKey — already sent }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       409: { description: idempotencyKey reused with different content }
 */
router.post('/notifications/broadcast', validate(broadcastValidator), notifications.broadcast);

/**
 * @openapi
 * /admin/notifications/broadcasts:
 *   get:
 *     tags: [Admin]
 *     summary: Broadcast history (newest first)
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/Page' }, { $ref: '#/components/parameters/Limit' }]
 *     responses:
 *       200: { description: Broadcasts }
 */
router.get('/notifications/broadcasts', validate(paginationQuery), notifications.listBroadcasts);

// Финансы и кошельки пользователей
router.get('/finance/summary', validate(financePeriodValidator), wallet.financeSummary);
router.get('/finance/daily', validate(financePeriodValidator), wallet.financeDaily);
router.get('/wallet/transactions', validate(adminListTransactionsValidator), wallet.adminTransactions);
router.get('/wallet/transactions/:id', validate(transactionRefParam), wallet.adminTransaction);
router.post('/wallet/transactions/:id/refund', validate(refundValidator), wallet.refundCharge);
router.get('/users/:id/wallet', validate([mongoIdParam('id')]), wallet.adminUserWallet);
router.post('/users/:id/wallet/adjustments', validate(adjustBalanceValidator), wallet.adjustBalance);

export default router;
