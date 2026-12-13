import { Router } from 'express';
import * as locations from '../controllers/location.controller.js';
import { optionalAuth, protect } from '../middleware/auth.middleware.js';
import validate from '../middleware/validate.middleware.js';
import {
  createLocationValidator,
  listLocationsValidator,
  locationIdValidator,
  nearbyLocationsValidator,
  updateLocationValidator,
} from '../validators/location.validator.js';

const router = Router();

/**
 * @openapi
 * /locations:
 *   post:
 *     tags: [Locations]
 *     summary: Register a physical advertising surface
 *     description: |
 *       Surfaces created by regular users start with permissionStatus=pending and must be approved by an admin.
 *       Surfaces created by admins are approved immediately. A second surface of the same type cannot be created
 *       within LOCATION_DUPLICATE_RADIUS_METERS of an existing one (409, code LOCATION_DUPLICATE).
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LocationInput' }
 *     responses:
 *       201: { description: Created, content: { application/json: { schema: { allOf: [ { $ref: '#/components/schemas/Success' }, { properties: { data: { $ref: '#/components/schemas/Location' } } } ] } } } }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       409: { $ref: '#/components/responses/Conflict' }
 *   get:
 *     tags: [Locations]
 *     summary: List locations
 *     description: Public users see only approved and active locations. Admins may filter by status/permissionStatus; authenticated users can pass mine=true.
 *     security: [{}, { bearerAuth: [] }]
 *     parameters:
 *       - $ref: '#/components/parameters/Page'
 *       - $ref: '#/components/parameters/Limit'
 *       - { in: query, name: surfaceType, schema: { type: string, enum: [wall, pole, bus_stop, building, other] } }
 *       - { in: query, name: status, schema: { type: string, enum: [active, blocked] }, description: Admin only }
 *       - { in: query, name: permissionStatus, schema: { type: string, enum: [pending, approved, rejected] }, description: Admin only }
 *       - { in: query, name: mine, schema: { type: boolean } }
 *     responses:
 *       200: { $ref: '#/components/responses/LocationList' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 */
router.post('/', protect, validate(createLocationValidator), locations.createLocation);
router.get('/', optionalAuth, validate(listLocationsValidator), locations.listLocations);

/**
 * @openapi
 * /locations/nearby:
 *   get:
 *     tags: [Locations]
 *     summary: Public locations near a point, sorted by distance
 *     parameters:
 *       - $ref: '#/components/parameters/Lat'
 *       - $ref: '#/components/parameters/Lng'
 *       - $ref: '#/components/parameters/Radius'
 *       - $ref: '#/components/parameters/Page'
 *       - $ref: '#/components/parameters/Limit'
 *       - { in: query, name: surfaceType, schema: { type: string, enum: [wall, pole, bus_stop, building, other] } }
 *     responses:
 *       200: { $ref: '#/components/responses/LocationList' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 */
router.get('/nearby', validate(nearbyLocationsValidator), locations.nearbyLocations);

/**
 * @openapi
 * /locations/{id}:
 *   get:
 *     tags: [Locations]
 *     summary: Location details with live active advertisement count and marker color
 *     security: [{}, { bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     responses:
 *       200: { description: Location, content: { application/json: { schema: { allOf: [ { $ref: '#/components/schemas/Success' }, { properties: { data: { $ref: '#/components/schemas/Location' } } } ] } } } }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   patch:
 *     tags: [Locations]
 *     summary: Update a location
 *     description: Owners may edit name/description/address/anchorData of a not-yet-approved location. Admins may edit all fields, including coordinates, status, permissionStatus and maxAdvertisements (≤ 20).
 *     security: [{ bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string }
 *               description: { type: string }
 *               address: { type: string }
 *               anchorData: { type: object }
 *               surfaceType: { type: string, enum: [wall, pole, bus_stop, building, other] }
 *               status: { type: string, enum: [active, blocked] }
 *               permissionStatus: { type: string, enum: [pending, approved, rejected] }
 *               maxAdvertisements: { type: integer, minimum: 1, maximum: 20 }
 *               latitude: { type: number }
 *               longitude: { type: number }
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *   delete:
 *     tags: [Locations]
 *     summary: Delete a location (only without active or pending advertisements)
 *     security: [{ bearerAuth: [] }]
 *     parameters: [ { $ref: '#/components/parameters/IdPath' } ]
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       409: { $ref: '#/components/responses/Conflict' }
 */
router.get('/:id', optionalAuth, validate(locationIdValidator), locations.getLocation);
router.patch('/:id', protect, validate(updateLocationValidator), locations.updateLocation);
router.delete('/:id', protect, validate(locationIdValidator), locations.deleteLocation);

export default router;
