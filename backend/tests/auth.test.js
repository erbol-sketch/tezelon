import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { api, auth, createUser } from './helpers.js';

const validUser = {
  name: 'Aynur',
  username: 'aynur_01',
  email: 'aynur@example.com',
  password: 'Secret123',
};

describe('Auth: registration and login', () => {
  it('registers a user and never returns the password hash', async () => {
    const res = await api().post('/api/v1/auth/register').send(validUser);
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeTypeOf('string');
    expect(res.body.data.user).toMatchObject({ email: 'aynur@example.com', username: 'aynur_01', role: 'user' });
    expect(res.body.data.user.password).toBeUndefined();
    expect(res.body.data.user.tokenVersion).toBeUndefined();
  });

  it('rejects duplicate email and duplicate username', async () => {
    await api().post('/api/v1/auth/register').send(validUser).expect(201);
    const dupEmail = await api()
      .post('/api/v1/auth/register')
      .send({ ...validUser, username: 'other_name' });
    expect(dupEmail.status).toBe(409);
    const dupUsername = await api()
      .post('/api/v1/auth/register')
      .send({ ...validUser, email: 'other@example.com' });
    expect(dupUsername.status).toBe(409);
  });

  it('validates email and password strength', async () => {
    const res = await api()
      .post('/api/v1/auth/register')
      .send({ ...validUser, email: 'not-an-email', password: 'short' });
    expect(res.status).toBe(400);
    const fields = res.body.errors.map((e) => e.field);
    expect(fields).toEqual(expect.arrayContaining(['email', 'password']));
  });

  it('logs in with valid credentials and rejects invalid ones', async () => {
    await api().post('/api/v1/auth/register').send(validUser).expect(201);

    const ok = await api().post('/api/v1/auth/login').send({ email: validUser.email, password: validUser.password });
    expect(ok.status).toBe(200);
    expect(ok.body.data.token).toBeTypeOf('string');
    expect(ok.body.data.user.password).toBeUndefined();

    const bad = await api().post('/api/v1/auth/login').send({ email: validUser.email, password: 'Wrong1234' });
    expect(bad.status).toBe(401);
    const unknown = await api().post('/api/v1/auth/login').send({ email: 'nobody@example.com', password: 'Wrong1234' });
    expect(unknown.status).toBe(401);
    expect(unknown.body.message).toBe(bad.body.message);
  });

  it('rejects NoSQL injection payloads in login', async () => {
    const res = await api()
      .post('/api/v1/auth/login')
      .send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(400);
  });
});

describe('Auth: JWT protection', () => {
  it('returns the current user for a valid token', async () => {
    const { user, token } = await createUser();
    const res = await api().get('/api/v1/auth/me').set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.data._id).toBe(user._id.toString());
    expect(res.body.data.password).toBeUndefined();
  });

  it('rejects requests without a token (401)', async () => {
    const res = await api().get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('rejects an invalid or tampered token (401)', async () => {
    const res = await api().get('/api/v1/auth/me').set(auth('not.a.jwt'));
    expect(res.status).toBe(401);

    const { user } = await createUser();
    const forged = jwt.sign({ sub: user._id.toString(), tv: 0 }, 'some-other-secret');
    const res2 = await api().get('/api/v1/auth/me').set(auth(forged));
    expect(res2.status).toBe(401);
  });

  it('rejects an expired token (401)', async () => {
    const { user } = await createUser();
    const expired = jwt.sign({ sub: user._id.toString(), tv: 0 }, process.env.JWT_SECRET, { expiresIn: -10 });
    const res = await api().get('/api/v1/auth/me').set(auth(expired));
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Token expired');
  });

  it('logout revokes the token', async () => {
    const { token } = await createUser();
    await api().post('/api/v1/auth/logout').set(auth(token)).expect(200);
    const res = await api().get('/api/v1/auth/me').set(auth(token));
    expect(res.status).toBe(401);
  });

  it('blocked users cannot log in', async () => {
    const { user, password } = await createUser({ isBlocked: true });
    const res = await api().post('/api/v1/auth/login').send({ email: user.email, password });
    expect(res.status).toBe(403);
  });
});

describe('Security basics', () => {
  it('returns 404 JSON for unknown routes and sets security headers', async () => {
    const res = await api().get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('allows the configured frontend origin and blocks others', async () => {
    const ok = await api().get('/api/v1/categories').set('Origin', 'http://localhost:3000');
    expect(ok.status).toBe(200);
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:3000');

    const blocked = await api().get('/api/v1/categories').set('Origin', 'https://evil.example');
    expect(blocked.status).toBe(403);
  });

  it('exposes the OpenAPI document', async () => {
    const res = await api().get('/api-docs.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining(['/auth/register', '/advertisements', '/map/advertisements', '/admin/reports'])
    );
  });
});
