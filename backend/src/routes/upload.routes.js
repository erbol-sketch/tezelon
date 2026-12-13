import { Router } from 'express';
import * as upload from '../controllers/upload.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { uploadLimiter } from '../middleware/rateLimit.middleware.js';
import { uploadSingleImage } from '../middleware/upload.middleware.js';
import validate from '../middleware/validate.middleware.js';
import { deleteImageValidator, uploadImageValidator } from '../validators/advertisement.validator.js';

const router = Router();

/**
 * @openapi
 * /upload/image:
 *   post:
 *     tags: [Publication flow]
 *     summary: Upload an image within a publication session (steps 2–3)
 *     description: |
 *       `purpose=capture` — photo of the surface taken with the in-app camera, plus capture metadata.
 *       The server checks distance to the location (MAX_LOCATION_DISTANCE_METERS), GPS accuracy
 *       (MAX_GPS_ACCURACY_METERS), capture recency (MAX_CAPTURE_AGE_SECONDS) and that the capture was made
 *       during the current session. Only `captureMethod=in_app_camera` is accepted; there is no gallery bypass.
 *
 *       **Security note:** GPS values and timestamps are reported by the client and can be spoofed.
 *       Passing verification (level `client_reported`) does not prove physical presence; it is a filter that is
 *       designed to be extended with device attestation and anti-spoofing checks.
 *
 *       `purpose=content` — the advertisement image (e.g. an AI-generated image prepared outside the app).
 *
 *       JPG, JPEG, PNG and WEBP up to MAX_UPLOAD_SIZE_MB (5 MB). File content is validated by signature.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [image, publicationSessionId, purpose]
 *             properties:
 *               image: { type: string, format: binary }
 *               publicationSessionId: { type: string }
 *               purpose: { type: string, enum: [capture, content] }
 *               capturedAt: { type: string, format: date-time, description: Required for capture }
 *               latitude: { type: number, description: Required for capture }
 *               longitude: { type: number, description: Required for capture }
 *               accuracy: { type: number, description: GPS accuracy in meters, required for capture }
 *               captureMethod: { type: string, enum: [in_app_camera], description: Required for capture }
 *     responses:
 *       201: { $ref: '#/components/responses/Success' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       413: { description: File too large, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *       422: { $ref: '#/components/responses/Unprocessable' }
 *       429: { $ref: '#/components/responses/TooManyRequests' }
 *       502: { description: Image storage provider error, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *       503: { description: Image storage not configured, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *   delete:
 *     tags: [Publication flow]
 *     summary: Delete an uploaded image from an open publication session
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [publicationSessionId, purpose]
 *             properties:
 *               publicationSessionId: { type: string }
 *               purpose: { type: string, enum: [capture, content] }
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       422: { $ref: '#/components/responses/Unprocessable' }
 */
// multer должен идти до валидации: он разбирает multipart-поля в req.body
router.post('/image', protect, uploadLimiter, uploadSingleImage, validate(uploadImageValidator), upload.uploadImage);
router.delete('/image', protect, validate(deleteImageValidator), upload.deleteImage);

export default router;
