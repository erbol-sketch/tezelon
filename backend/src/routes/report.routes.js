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
 *     summary: Report a published advertisement (one report per user per advertisement)
 *     description: |
 *       400 REPORT_OWN_ADVERTISEMENT — own advertisement; 400 REPORT_COMMENT_REQUIRED — reason "other" needs a description (≥ 5 characters);
 *       404 — the advertisement does not exist or is not published; 409 REPORT_DUPLICATE — already reported;
 *       429 REPORT_RATE_LIMITED — more than 10 reports per hour. A report never takes an advertisement down by itself.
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
 *               reason: { type: string, enum: [offensive, inappropriate, fraud, spam, misleading, other] }
 *               description: { type: string, maxLength: 1000 }
 *     responses:
 *       201: { $ref: '#/components/responses/Success' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *       429: { $ref: '#/components/responses/TooManyRequests' }
 */
router.post('/', protect, validate(createReportValidator), reports.create);

export default router;
