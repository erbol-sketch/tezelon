import { Router } from 'express';
import * as users from '../controllers/user.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import validate from '../middleware/validate.middleware.js';
import { ownAdvertisementsValidator } from '../validators/advertisement.validator.js';
import { changePasswordValidator, updateProfileValidator } from '../validators/auth.validator.js';
import { mongoIdParam } from '../validators/common.validator.js';

const router = Router();

/**
 * @openapi
 * /users/me:
 *   patch:
 *     tags: [Users]
 *     summary: Update own profile
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string }
 *               phone: { type: string }
 *               avatar: { type: string, format: uri, description: https URL }
 *     responses:
 *       200: { description: Updated user, content: { application/json: { schema: { allOf: [ { $ref: '#/components/schemas/Success' }, { properties: { data: { $ref: '#/components/schemas/User' } } } ] } } } }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.patch('/me', protect, validate(updateProfileValidator), users.updateMe);

/**
 * @openapi
 * /users/me/password:
 *   patch:
 *     tags: [Users]
 *     summary: Change password (revokes other sessions, returns a new token)
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [currentPassword, newPassword]
 *             properties:
 *               currentPassword: { type: string, format: password }
 *               newPassword: { type: string, format: password }
 *     responses:
 *       200: { description: Password changed, content: { application/json: { schema: { $ref: '#/components/schemas/AuthResponse' } } } }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.patch('/me/password', protect, validate(changePasswordValidator), users.changePassword);

/**
 * @openapi
 * /users/me/advertisements:
 *   get:
 *     tags: [Users]
 *     summary: Own advertisements in all statuses
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - $ref: '#/components/parameters/Page'
 *       - $ref: '#/components/parameters/Limit'
 *       - { in: query, name: status, schema: { type: string, enum: [pending, active, rejected, deleted, expired] } }
 *     responses:
 *       200: { $ref: '#/components/responses/AdvertisementList' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.get('/me/advertisements', protect, validate(ownAdvertisementsValidator), users.myAdvertisements);

/**
 * @openapi
 * /users/{id}:
 *   get:
 *     tags: [Users]
 *     summary: Public user profile
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get('/:id', validate([mongoIdParam('id')]), users.getPublicProfile);

export default router;
