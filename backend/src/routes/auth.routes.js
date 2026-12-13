import { Router } from 'express';
import * as auth from '../controllers/auth.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authLimiter } from '../middleware/rateLimit.middleware.js';
import validate from '../middleware/validate.middleware.js';
import { loginValidator, registerValidator } from '../validators/auth.validator.js';

const router = Router();

/**
 * @openapi
 * /auth/register:
 *   post:
 *     tags: [Auth]
 *     summary: Register a new user
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, username, email, password]
 *             properties:
 *               name: { type: string, example: Aynur }
 *               username: { type: string, example: aynur_01 }
 *               email: { type: string, format: email }
 *               password: { type: string, format: password, minLength: 8, description: Must contain a letter and a digit }
 *               phone: { type: string }
 *     responses:
 *       201: { description: Registered, content: { application/json: { schema: { $ref: '#/components/schemas/AuthResponse' } } } }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       409: { description: Email or username already registered, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *       429: { $ref: '#/components/responses/TooManyRequests' }
 */
router.post('/register', authLimiter, validate(registerValidator), auth.register);

/**
 * @openapi
 * /auth/login:
 *   post:
 *     tags: [Auth]
 *     summary: Log in with email and password
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email: { type: string, format: email }
 *               password: { type: string, format: password }
 *     responses:
 *       200: { description: Logged in, content: { application/json: { schema: { $ref: '#/components/schemas/AuthResponse' } } } }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { description: Invalid email or password, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *       403: { description: Account is blocked, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *       429: { $ref: '#/components/responses/TooManyRequests' }
 */
router.post('/login', authLimiter, validate(loginValidator), auth.login);

/**
 * @openapi
 * /auth/logout:
 *   post:
 *     tags: [Auth]
 *     summary: Log out (revokes all tokens previously issued to the user)
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { $ref: '#/components/responses/Success' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.post('/logout', protect, auth.logout);

/**
 * @openapi
 * /auth/me:
 *   get:
 *     tags: [Auth]
 *     summary: Current user profile
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Current user, content: { application/json: { schema: { allOf: [ { $ref: '#/components/schemas/Success' }, { properties: { data: { $ref: '#/components/schemas/User' } } } ] } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 */
router.get('/me', protect, auth.me);

export default router;
