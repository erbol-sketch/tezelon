import { Router } from 'express';
import * as publications from '../controllers/publication.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import validate from '../middleware/validate.middleware.js';
import { startPublicationValidator } from '../validators/advertisement.validator.js';
import { mongoIdParam } from '../validators/common.validator.js';

const router = Router();

/**
 * @openapi
 * /publications:
 *   post:
 *     tags: [Publication flow]
 *     summary: Start a publication session — in a dynamic ad group or at an approved surface (step 1)
 *     description: |
 *       Flow — (1) start a session → (2) upload the in-app camera capture with GPS metadata
 *       (POST /upload/image, purpose=capture) → (3) optionally upload the advertisement image
 *       (purpose=content) → (4) POST /advertisements with publicationSessionId.
 *       Sessions expire after PUBLICATION_SESSION_TTL_MINUTES.
 *
 *       **Dynamic Ad Groups** (no `locationId`): the group is chosen when the advertisement is created, from the
 *       verified capture point: the nearest group within GROUP_RADIUS_METERS (10) with a free slot is joined,
 *       otherwise a new group is created there. Groups are never closer than the radius to each other and hold
 *       at most 20 advertisements, pending included. The capture needs GPS accuracy ≤ GROUP_MAX_GPS_ACCURACY_METERS.
 *       With `locationId` — the previous flow for admin-approved surfaces (groups cannot be targeted this way).
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               locationId: { type: string, description: 'Approved surface; omit to publish into a dynamic ad group' }
 *     responses:
 *       201: { description: Session started, content: { application/json: { schema: { allOf: [ { $ref: '#/components/schemas/Success' }, { properties: { data: { $ref: '#/components/schemas/PublicationSession' } } } ] } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { description: Location not found }
 *       422: { description: 'LOCATION_UNAVAILABLE — the location is not approved or is blocked; GROUP_PUBLICATION_REQUIRED — locationId points to a group' }
 *       429: { $ref: '#/components/responses/TooManyRequests' }
 */
router.post('/', protect, validate(startPublicationValidator), publications.startPublication);

/**
 * @openapi
 * /publications/{id}:
 *   get:
 *     tags: [Publication flow]
 *     summary: Get own publication session state
 *     security: [{ bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     responses:
 *       200: { description: Session, content: { application/json: { schema: { allOf: [ { $ref: '#/components/schemas/Success' }, { properties: { data: { $ref: '#/components/schemas/PublicationSession' } } } ] } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   delete:
 *     tags: [Publication flow]
 *     summary: Cancel an open session and delete its uploaded images
 *     security: [{ bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get('/:id', protect, validate([mongoIdParam('id')]), publications.getPublication);
router.delete('/:id', protect, validate([mongoIdParam('id')]), publications.cancelPublication);

export default router;
