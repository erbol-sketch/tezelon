import { Router } from 'express';
import * as notifications from '../controllers/notification.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import validate from '../middleware/validate.middleware.js';
import { mongoIdParam, paginationQuery } from '../validators/common.validator.js';

const router = Router();

// Только уведомления текущего пользователя (получатель — из JWT)
router.use(protect);

/**
 * @openapi
 * /notifications:
 *   get:
 *     tags: [Notifications]
 *     summary: Own notifications, newest first (meta.unreadCount included)
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/Page' }, { $ref: '#/components/parameters/Limit' }]
 *     responses:
 *       200: { description: Notifications }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.get('/', validate(paginationQuery), notifications.list);

/**
 * @openapi
 * /notifications/unread-count:
 *   get:
 *     tags: [Notifications]
 *     summary: Number of unread notifications ({ count })
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Unread count }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.get('/unread-count', notifications.unreadCount);

/**
 * @openapi
 * /notifications/read-all:
 *   patch:
 *     tags: [Notifications]
 *     summary: Mark all own notifications as read
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Number of updated notifications }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.patch('/read-all', notifications.markAllRead);

/**
 * @openapi
 * /notifications/{id}/read:
 *   patch:
 *     tags: [Notifications]
 *     summary: Mark own notification as read (404 for someone else's)
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ $ref: '#/components/parameters/IdPath' }]
 *     responses:
 *       200: { description: Updated notification }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { description: Not found }
 */
router.patch('/:id/read', validate([mongoIdParam('id')]), notifications.markRead);

export default router;
