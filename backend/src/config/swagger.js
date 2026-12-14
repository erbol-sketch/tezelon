import path from 'node:path';
import { fileURLToPath } from 'node:url';
import swaggerJsdoc from 'swagger-jsdoc';
import config from './env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const errorResponse = (description) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
});

const listResponse = (description, itemRef) => ({
  description,
  content: {
    'application/json': {
      schema: {
        allOf: [
          { $ref: '#/components/schemas/Success' },
          {
            properties: {
              data: { type: 'array', items: { $ref: itemRef } },
              meta: { $ref: '#/components/schemas/PageMeta' },
            },
          },
        ],
      },
    },
  },
});

const definition = {
  openapi: '3.0.3',
  info: {
    title: 'Virtual City Advertising API',
    version: '1.0.0',
    description:
      'REST API of the location-based virtual advertising platform. ' +
      'All coordinates in GeoJSON objects use [longitude, latitude] order. ' +
      'Responses use the format { success, message, data, meta? }; errors use { success: false, message, code?, errors? }.',
  },
  servers: [{ url: '/api/v1', description: 'API v1' }],
  tags: [
    { name: 'Auth' },
    { name: 'Users' },
    { name: 'Locations', description: 'Physical advertising surfaces' },
    { name: 'Advertisements' },
    { name: 'Publication flow', description: 'Physical presence verification and image uploads' },
    { name: 'Map' },
    { name: 'Categories' },
    { name: 'Reports' },
    { name: 'Notifications', description: 'In-app notifications of the current user' },
    { name: 'Admin', description: 'Moderation (admin role required)' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    parameters: {
      IdPath: { in: 'path', name: 'id', required: true, schema: { type: 'string' }, description: 'MongoDB ObjectId' },
      Page: { in: 'query', name: 'page', schema: { type: 'integer', minimum: 1, default: 1 } },
      Limit: { in: 'query', name: 'limit', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
      Lat: { in: 'query', name: 'lat', required: true, schema: { type: 'number', minimum: -90, maximum: 90 } },
      Lng: { in: 'query', name: 'lng', required: true, schema: { type: 'number', minimum: -180, maximum: 180 } },
      Radius: {
        in: 'query',
        name: 'radius',
        schema: { type: 'number', default: 1000, maximum: 50000 },
        description: 'Search radius in meters',
      },
    },
    schemas: {
      Success: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          message: { type: 'string' },
          data: {},
        },
      },
      Error: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string' },
          code: { type: 'string', example: 'LOCATION_FULL' },
          errors: {},
        },
      },
      PageMeta: {
        type: 'object',
        properties: {
          page: { type: 'integer' },
          limit: { type: 'integer' },
          total: { type: 'integer' },
          totalPages: { type: 'integer' },
        },
      },
      GeoPoint: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['Point'] },
          coordinates: {
            type: 'array',
            items: { type: 'number' },
            minItems: 2,
            maxItems: 2,
            description: '[longitude, latitude]',
            example: [69.2401, 41.2995],
          },
        },
      },
      User: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          name: { type: 'string' },
          username: { type: 'string' },
          email: { type: 'string' },
          phone: { type: 'string' },
          avatar: { type: 'string' },
          role: { type: 'string', enum: ['user', 'admin'] },
          isBlocked: { type: 'boolean' },
          reputationScore: { type: 'number' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      AuthResponse: {
        allOf: [
          { $ref: '#/components/schemas/Success' },
          {
            properties: {
              data: {
                type: 'object',
                properties: { user: { $ref: '#/components/schemas/User' }, token: { type: 'string' } },
              },
            },
          },
        ],
      },
      LocationInput: {
        type: 'object',
        required: ['name', 'surfaceType', 'latitude', 'longitude'],
        properties: {
          name: { type: 'string' },
          description: { type: 'string' },
          address: { type: 'string' },
          surfaceType: { type: 'string', enum: ['wall', 'pole', 'bus_stop', 'building', 'other'] },
          latitude: { type: 'number', minimum: -90, maximum: 90 },
          longitude: { type: 'number', minimum: -180, maximum: 180 },
          maxAdvertisements: { type: 'integer', minimum: 1, maximum: 20, description: 'Admin only' },
          anchorData: { type: 'object', description: 'Reserved for future AR anchors' },
        },
      },
      Location: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          name: { type: 'string' },
          description: { type: 'string' },
          coordinates: { $ref: '#/components/schemas/GeoPoint' },
          address: { type: 'string' },
          surfaceType: { type: 'string', enum: ['wall', 'pole', 'bus_stop', 'building', 'other'] },
          kind: { type: 'string', enum: ['surface', 'group'], description: 'surface — admin-approved surface; group — dynamic ad group created by users' },
          occupiedSlots: { type: 'integer', description: 'Groups only (GET /locations/nearby): pending + active advertisements, out of maxAdvertisements' },
          maxAdvertisements: { type: 'integer', maximum: 20 },
          activeAdvertisementsCount: { type: 'integer' },
          availableSlots: { type: 'integer', description: 'Only in GET /locations/{id}' },
          markerColor: { type: 'string', nullable: true, enum: ['neutral', 'green', 'orange', 'red'] },
          distanceMeters: { type: 'number', description: 'Only in /nearby' },
          status: { type: 'string', enum: ['active', 'blocked'] },
          permissionStatus: { type: 'string', enum: ['pending', 'approved', 'rejected'] },
          createdBy: { type: 'string' },
          anchorData: { type: 'object' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      Category: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          name: { type: 'string' },
          slug: { type: 'string' },
          description: { type: 'string' },
          icon: { type: 'string' },
          isActive: { type: 'boolean' },
        },
      },
      Advertisement: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
          user: { description: 'User id or { _id, username, name, avatar }' },
          location: { description: 'Location id or a location summary' },
          category: { description: 'Category id or { _id, name, slug, icon }' },
          type: { type: 'string', enum: ['virtual_paper', 'graffiti', 'photo'] },
          imageUrl: { type: 'string' },
          status: { type: 'string', enum: ['pending', 'active', 'rejected', 'deleted', 'expired'] },
          moderationStatus: { type: 'string', enum: ['pending', 'approved', 'auto_approved', 'rejected', 'auto_rejected'] },
          autoModeration: {
            type: 'object',
            description: 'Automatic moderation audit (MODERATION_MODE=hybrid). Visible only to the owner and admins; matched terms only to admins',
            properties: {
              verdict: { type: 'string', enum: ['SAFE', 'REVIEW', 'REJECT'] },
              reasons: {
                type: 'array',
                items: { type: 'string' },
                description: 'Detailed reason codes for admins; the author sees only CONTENT_REQUIRES_REVIEW / CONTENT_REJECTED',
              },
              rulesVersion: { type: 'string' },
              checkedAt: { type: 'string', format: 'date-time' },
              publicationSession: { type: 'string', description: 'Only for auto-rejected records' },
            },
          },
          coordinates: { $ref: '#/components/schemas/GeoPoint' },
          captureMetadata: {
            type: 'object',
            description: 'Visible only to the owner and admins',
            properties: {
              capturedAt: { type: 'string', format: 'date-time' },
              latitude: { type: 'number' },
              longitude: { type: 'number' },
              accuracy: { type: 'number' },
              captureMethod: { type: 'string', enum: ['in_app_camera'] },
              distanceMeters: { type: 'number' },
              verificationLevel: { type: 'string' },
            },
          },
          durationDays: { type: 'integer' },
          activatedAt: { type: 'string', format: 'date-time' },
          expiresAt: { type: 'string', format: 'date-time', nullable: true },
          distanceMeters: { type: 'number', description: 'Only in /nearby' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      MapLocation: {
        type: 'object',
        properties: {
          locationId: { type: 'string' },
          name: { type: 'string' },
          coordinates: { $ref: '#/components/schemas/GeoPoint' },
          address: { type: 'string' },
          surfaceType: { type: 'string' },
          maxAdvertisements: { type: 'integer' },
          activeAdvertisementsCount: { type: 'integer', minimum: 1, maximum: 20 },
          markerColor: { type: 'string', enum: ['neutral', 'green', 'orange', 'red'] },
          previews: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                _id: { type: 'string' },
                title: { type: 'string' },
                type: { type: 'string' },
                imageUrl: { type: 'string' },
                category: { $ref: '#/components/schemas/Category' },
                expiresAt: { type: 'string', format: 'date-time' },
              },
            },
          },
        },
      },
      PublicationSession: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          location: { type: 'string', nullable: true, description: 'null — publication into a dynamic ad group' },
          status: { type: 'string', enum: ['started', 'verified', 'consumed', 'failed', 'cancelled'] },
          expiresAt: { type: 'string', format: 'date-time' },
          captureAttempts: { type: 'integer' },
          captureImage: { type: 'object', properties: { url: { type: 'string' }, publicId: { type: 'string' } } },
          contentImage: { type: 'object', properties: { url: { type: 'string' }, publicId: { type: 'string' } } },
          verification: {
            type: 'object',
            properties: {
              passed: { type: 'boolean' },
              level: { type: 'string', enum: ['none', 'client_reported', 'device_attested'] },
              distanceMeters: { type: 'number' },
              captureAgeSeconds: { type: 'number' },
              failureReasons: { type: 'array', items: { type: 'string' } },
            },
          },
        },
      },
    },
    responses: {
      Success: {
        description: 'Success',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Success' } } },
      },
      ValidationError: errorResponse('Validation failed (errors contains field details)'),
      Unauthorized: errorResponse('Missing, invalid, expired or revoked token'),
      Forbidden: errorResponse('Insufficient permissions or blocked account'),
      NotFound: errorResponse('Resource not found'),
      Conflict: errorResponse('Conflict, e.g. LOCATION_FULL or duplicate'),
      Unprocessable: errorResponse('Business rule violation, e.g. PRESENCE_VERIFICATION_FAILED'),
      TooManyRequests: errorResponse('Rate limit exceeded'),
      AdvertisementList: listResponse('Paginated advertisements', '#/components/schemas/Advertisement'),
      LocationList: listResponse('Paginated locations', '#/components/schemas/Location'),
    },
  },
};

export const swaggerSpec = swaggerJsdoc({
  definition,
  apis: [path.join(__dirname, '../routes/*.js').replace(/\\/g, '/')],
});

export const swaggerEnabled = () => !config.isProduction || process.env.SWAGGER_ENABLED === 'true';
