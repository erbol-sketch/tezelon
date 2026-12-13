import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCorsMiddleware } from '../src/middleware/cors.middleware.js';
import { errorHandler } from '../src/middleware/error.middleware.js';
import { api, auth, createApprovedLocation, createUser } from './helpers.js';

// В tests/setup.js CLIENT_URL = http://localhost:3000
const FRONTEND = 'http://localhost:3000';
const EVIL = 'https://evil.example';

const expectAllowed = (res, origin = FRONTEND) => {
  expect(res.headers['access-control-allow-origin']).toBe(origin);
  expect(res.headers['access-control-allow-credentials']).toBe('true');
};

describe('CORS: allowed frontend origin', () => {
  it('GET', async () => {
    const res = await api().get('/api/v1/categories').set('Origin', FRONTEND);
    expect(res.status).toBe(200);
    expectAllowed(res);
  });

  it('POST', async () => {
    const res = await api().post('/api/v1/auth/register').set('Origin', FRONTEND).send({
      name: 'Cors User',
      username: 'cors_user',
      email: 'cors@example.com',
      password: 'Password123',
    });
    expect(res.status).toBe(201);
    expectAllowed(res);
  });

  it('PATCH', async () => {
    const { token } = await createUser();
    const res = await api().patch('/api/v1/users/me').set('Origin', FRONTEND).set(auth(token)).send({ name: 'Renamed' });
    expect(res.status).toBe(200);
    expectAllowed(res);
  });

  it('DELETE', async () => {
    const { token } = await createUser({ role: 'admin' });
    const location = await createApprovedLocation(token);
    const res = await api().delete(`/api/v1/locations/${location._id}`).set('Origin', FRONTEND).set(auth(token));
    expect(res.status).toBe(200);
    expectAllowed(res);
  });

  it('accepts the configured origin regardless of case or trailing slash in the request', async () => {
    const res = await api().get('/api/v1/categories').set('Origin', 'HTTP://LOCALHOST:3000');
    expect(res.status).toBe(200);
  });
});

describe('CORS: preflight', () => {
  it('answers OPTIONS preflight for an allowed origin with 204 and the allowed methods/headers', async () => {
    const res = await api()
      .options('/api/v1/locations/507f1f77bcf86cd799439011')
      .set('Origin', FRONTEND)
      .set('Access-Control-Request-Method', 'DELETE')
      .set('Access-Control-Request-Headers', 'authorization,content-type');
    expect(res.status).toBe(204);
    expectAllowed(res);
    const methods = res.headers['access-control-allow-methods'];
    for (const m of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) expect(methods).toContain(m);
    expect(res.headers['access-control-allow-headers']).toMatch(/authorization/i);
  });

  it('rejects OPTIONS preflight from an unknown origin', async () => {
    const res = await api()
      .options('/api/v1/auth/register')
      .set('Origin', EVIL)
      .set('Access-Control-Request-Method', 'POST');
    expect(res.status).toBe(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('CORS: blocked and same-origin requests', () => {
  it('rejects POST from an unknown origin without executing the handler', async () => {
    const res = await api().post('/api/v1/auth/register').set('Origin', EVIL).send({
      name: 'Evil User',
      username: 'evil_user',
      email: 'evil@example.com',
      password: 'Password123',
    });
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Origin not allowed by CORS');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();

    // Пользователь не создан
    const login = await api().post('/api/v1/auth/login').send({ email: 'evil@example.com', password: 'Password123' });
    expect(login.status).toBe(401);
  });

  it('allows same-origin POST (Swagger UI served by the API itself)', async () => {
    const res = await api()
      .post('/api/v1/auth/register')
      .set('Host', 'localhost:5000')
      .set('Origin', 'http://localhost:5000')
      .send({ name: 'Swagger User', username: 'swagger_user', email: 'swagger@example.com', password: 'Password123' });
    expect(res.status).toBe(201);
    expectAllowed(res, 'http://localhost:5000');
  });

  it('does not treat a different port on the same host as same-origin', async () => {
    const res = await api()
      .get('/api/v1/categories')
      .set('Host', 'localhost:5000')
      .set('Origin', 'http://localhost:5001');
    expect(res.status).toBe(403);
  });

  it('allows requests without Origin (curl, mobile app)', async () => {
    const res = await api().get('/api/v1/categories');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('never responds with a wildcard origin', async () => {
    const res = await api().get('/api/v1/categories').set('Origin', FRONTEND);
    expect(res.headers['access-control-allow-origin']).not.toBe('*');
  });
});

describe('CORS: production configuration', () => {
  // Та же фабрика, что и в app.js, с production-подобным списком origin
  const prodApp = express();
  prodApp.use(createCorsMiddleware({ allowedOrigins: ['https://urbanspace.example'] }));
  prodApp.all('/ping', (req, res) => res.json({ ok: true }));
  prodApp.use(errorHandler);

  it('blocks unknown origins, including localhost dev origins', async () => {
    for (const origin of [EVIL, FRONTEND, 'https://urbanspace.example.evil.com']) {
      const res = await request(prodApp).post('/ping').set('Origin', origin);
      expect(res.status).toBe(403);
    }
  });

  it('allows the configured production frontend', async () => {
    const res = await request(prodApp).post('/ping').set('Origin', 'https://urbanspace.example');
    expect(res.status).toBe(200);
    expectAllowed(res, 'https://urbanspace.example');
  });
});

describe('CORS: configuration validation', () => {
  const original = process.env.CLIENT_URL;
  afterEach(() => {
    process.env.CLIENT_URL = original;
    vi.resetModules();
  });

  it('refuses a wildcard CLIENT_URL', async () => {
    process.env.CLIENT_URL = 'http://localhost:3000,*';
    vi.resetModules();
    await expect(import('../src/config/env.js')).rejects.toThrow(/"\*" is not allowed/);
  });
});
