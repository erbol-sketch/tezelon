import { Router } from 'express';
import * as ads from '../controllers/advertisement.controller.js';
import { optionalAuth, protect } from '../middleware/auth.middleware.js';
import validate from '../middleware/validate.middleware.js';
import {
  advertisementIdValidator,
  createAdvertisementValidator,
  listAdvertisementsValidator,
  locationAdvertisementsValidator,
  nearbyAdvertisementsValidator,
  updateAdvertisementValidator,
} from '../validators/advertisement.validator.js';

const router = Router();

/**
 * @openapi
 * /advertisements:
 *   post:
 *     tags: [Advertisements]
 *     summary: Publish an advertisement (final step of the publication flow)
 *     description: |
 *       Requires a publication session with a verified on-location camera capture
 *       (see POST /publications and POST /upload/image). Types `photo` and `graffiti` also require
 *       an uploaded content image (purpose=content).
 *
 *       With AD_REQUIRE_APPROVAL=true (default) the advertisement is created as `pending` and does not occupy
 *       capacity until approved. Otherwise it is created as `active` and a capacity slot is reserved atomically.
 *       A location holds at most 20 active advertisements; when full, 409 with code LOCATION_FULL is returned.
 *
 *       MODERATION_MODE=hybrid applies automatic moderation:
 *       SAFE → `active` (`auto_approved`, slot reserved); REVIEW → `pending` (manual review);
 *       REJECT → 201 with `status: rejected`, `moderationStatus: auto_rejected` (stored for audit, no slot, no images).
 *       After a REJECT the publication session is NOT consumed: the corrected text can be resubmitted with the same
 *       session (no new GPS check) up to MAX_AUTO_REJECTIONS_PER_SESSION times; `data.publication.remainingAttempts`
 *       shows how many are left. When exhausted, the session becomes `failed` and its images are deleted.
 *       Photo and graffiti always go to REVIEW (image content is not analysed).
 *
 *       Dynamic Ad Groups (session without locationId): the group is resolved here from the verified capture point.
 *       409 GROUP_FULL — every group within the radius has 20 advertisements (pending + active); the session is kept.
 *       409 GROUP_BUSY — too many simultaneous publications at this place, retry. 422 LOCATION_UNAVAILABLE — the group
 *       here is blocked.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [publicationSessionId, title, categoryId, type]
 *             properties:
 *               publicationSessionId: { type: string }
 *               title: { type: string, minLength: 3, maxLength: 120 }
 *               description: { type: string, maxLength: 2000 }
 *               categoryId: { type: string }
 *               type: { type: string, enum: [virtual_paper, graffiti, photo] }
 *               durationDays: { type: integer, minimum: 1, description: 'Defaults to AD_DEFAULT_DURATION_DAYS, max AD_MAX_DURATION_DAYS' }
 *     responses:
 *       201: { description: Created, content: { application/json: { schema: { allOf: [ { $ref: '#/components/schemas/Success' }, { properties: { data: { $ref: '#/components/schemas/Advertisement' } } } ] } } } }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *       422: { $ref: '#/components/responses/Unprocessable' }
 *   get:
 *     tags: [Advertisements]
 *     summary: Public list of active, non-expired advertisements
 *     parameters:
 *       - $ref: '#/components/parameters/Page'
 *       - $ref: '#/components/parameters/Limit'
 *       - { in: query, name: categoryId, schema: { type: string } }
 *       - { in: query, name: type, schema: { type: string, enum: [virtual_paper, graffiti, photo] } }
 *       - { in: query, name: locationId, schema: { type: string } }
 *       - { in: query, name: q, schema: { type: string }, description: Search in title and description }
 *       - { in: query, name: sort, schema: { type: string, enum: [newest, oldest, expiring], default: newest } }
 *     responses:
 *       200: { $ref: '#/components/responses/AdvertisementList' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 */
router.post('/', protect, validate(createAdvertisementValidator), ads.createAdvertisement);
router.get('/', validate(listAdvertisementsValidator), ads.listAdvertisements);

/**
 * @openapi
 * /advertisements/nearby:
 *   get:
 *     tags: [Advertisements]
 *     summary: Active advertisements near a point, sorted by distance
 *     parameters:
 *       - $ref: '#/components/parameters/Lat'
 *       - $ref: '#/components/parameters/Lng'
 *       - $ref: '#/components/parameters/Radius'
 *       - $ref: '#/components/parameters/Page'
 *       - $ref: '#/components/parameters/Limit'
 *       - { in: query, name: categoryId, schema: { type: string } }
 *       - { in: query, name: type, schema: { type: string, enum: [virtual_paper, graffiti, photo] } }
 *     responses:
 *       200: { $ref: '#/components/responses/AdvertisementList' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 */
router.get('/nearby', validate(nearbyAdvertisementsValidator), ads.nearbyAdvertisements);

/**
 * @openapi
 * /advertisements/location/{locationId}:
 *   get:
 *     tags: [Advertisements]
 *     summary: Active advertisements of one physical surface
 *     parameters:
 *       - { in: path, name: locationId, required: true, schema: { type: string } }
 *       - $ref: '#/components/parameters/Page'
 *       - $ref: '#/components/parameters/Limit'
 *     responses:
 *       200: { $ref: '#/components/responses/AdvertisementList' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
router.get('/location/:locationId', validate(locationAdvertisementsValidator), ads.locationAdvertisements);

/**
 * @openapi
 * /advertisements/{id}:
 *   get:
 *     tags: [Advertisements]
 *     summary: Advertisement details
 *     description: Anonymous users see only active, non-expired advertisements. The owner and admins see any status, including capture metadata.
 *     security: [{}, { bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     responses:
 *       200: { description: Advertisement, content: { application/json: { schema: { allOf: [ { $ref: '#/components/schemas/Success' }, { properties: { data: { $ref: '#/components/schemas/Advertisement' } } } ] } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   patch:
 *     tags: [Advertisements]
 *     summary: Edit title, description or category (owner or admin)
 *     description: |
 *       Status does not change, so location capacity is not affected.
 *       MODERATION_MODE=hybrid: an owner's edit is re-checked by automatic moderation. An active advertisement
 *       is changed only if the new version is SAFE; otherwise 422 EDIT_NOT_AUTO_APPROVED and the current
 *       version stays published unchanged. Edits of pending advertisements are applied and re-audited.
 *       The author gets only a generic reason code (CONTENT_REQUIRES_REVIEW / CONTENT_REJECTED).
 *       If the advertisement changed while the edit was being checked (e.g. a concurrent edit),
 *       nothing is saved and 409 EDIT_CONFLICT is returned: reload and retry.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               title: { type: string }
 *               description: { type: string }
 *               categoryId: { type: string }
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { description: 'Not editable in the current state, or EDIT_CONFLICT (hybrid mode: changed concurrently)' }
 *       422: { description: EDIT_NOT_AUTO_APPROVED (hybrid mode) }
 *   delete:
 *     tags: [Advertisements]
 *     summary: Delete an advertisement (owner or admin); frees one capacity slot if it was active
 *     security: [{ bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.get('/:id', optionalAuth, validate(advertisementIdValidator), ads.getAdvertisement);
router.patch('/:id', protect, validate(updateAdvertisementValidator), ads.updateAdvertisement);
router.delete('/:id', protect, validate(advertisementIdValidator), ads.deleteAdvertisement);

export default router;
