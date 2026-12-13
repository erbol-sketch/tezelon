import { Router } from 'express';
import * as reports from '../controllers/report.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import validate from '../middleware/validate.middleware.js';
import { createReportValidator } from '../validators/advertisement.validator.js';

const router = Router();

/**
 * @openapi
 * /reports:
 *   post:
 *     tags: [Reports]
 *     summary: Report an advertisement (one report per user per advertisement)
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [advertisementId, reason]
 *             properties:
 *               advertisementId: { type: string }
 *               reason: { type: string, enum: [spam, fraud, offensive, illegal, misleading, wrong_location, other] }
 *               description: { type: string, maxLength: 1000 }
 *     responses:
 *       201: { $ref: '#/components/responses/Success' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.post('/', protect, validate(createReportValidator), reports.create);

export default router;
