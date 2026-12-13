import { Router } from 'express';
import { mapAdvertisements } from '../controllers/map.controller.js';
import validate from '../middleware/validate.middleware.js';
import { mapValidator } from '../validators/advertisement.validator.js';

const router = Router();

/**
 * @openapi
 * /map/advertisements:
 *   get:
 *     tags: [Map]
 *     summary: Map markers — active advertisements grouped by physical location
 *     description: |
 *       Returns only locations that currently have at least one active, non-expired advertisement.
 *       Counts are computed live from advertisements, so expirations and deletions are reflected immediately.
 *       Marker colors — 1–2 neutral, 3–5 green, 6–10 orange, 11–20 red.
 *       Filter by `bbox` (minLng,minLat,maxLng,maxLat) or by `lat`+`lng`+`radius`.
 *     parameters:
 *       - { in: query, name: bbox, schema: { type: string, example: '69.20,41.27,69.32,41.35' } }
 *       - { in: query, name: lat, schema: { type: number } }
 *       - { in: query, name: lng, schema: { type: number } }
 *       - { in: query, name: radius, schema: { type: number, default: 5000, maximum: 100000 }, description: Meters }
 *       - { in: query, name: categoryId, schema: { type: string } }
 *       - { in: query, name: type, schema: { type: string, enum: [virtual_paper, graffiti, photo] } }
 *     responses:
 *       200:
 *         description: Map locations
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/Success'
 *                 - properties:
 *                     data: { type: array, items: { $ref: '#/components/schemas/MapLocation' } }
 *       400: { $ref: '#/components/responses/ValidationError' }
 */
router.get('/advertisements', validate(mapValidator), mapAdvertisements);

export default router;
