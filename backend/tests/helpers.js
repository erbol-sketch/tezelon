import request from 'supertest';
import app from '../src/app.js';
import Category from '../src/models/Category.js';
import User from '../src/models/User.js';
import generateToken from '../src/utils/generateToken.js';

export const api = () => request(app);

// Тестовые координаты (только для автотестов)
export const TEST_POINT = Object.freeze({ latitude: 41.3111, longitude: 69.2797 });

// Минимальный валидный PNG 1x1
export const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

let seq = 0;

export const createUser = async ({ role = 'user', password = 'Password123', ...rest } = {}) => {
  seq += 1;
  const user = await User.create({
    name: `Test User ${seq}`,
    username: `user_${seq}_${Date.now()}`,
    email: `user${seq}_${Date.now()}@example.com`,
    password,
    role,
    ...rest,
  });
  return { user, token: generateToken(user), password };
};

export const auth = (token) => ({ Authorization: `Bearer ${token}` });

export const getCategoryId = async (slug = 'services') => (await Category.findOne({ slug }).lean())._id.toString();

/** Поверхность, созданная администратором (сразу approved). */
export const createApprovedLocation = async (adminToken, overrides = {}) => {
  const res = await api()
    .post('/api/v1/locations')
    .set(auth(adminToken))
    .send({
      name: 'Bus stop wall',
      surfaceType: 'bus_stop',
      address: 'Test street 1',
      latitude: TEST_POINT.latitude,
      longitude: TEST_POINT.longitude,
      ...overrides,
    });
  if (res.status !== 201) throw new Error(`createApprovedLocation failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
};

/** Метаданные съёмки рядом с поверхностью. */
export const captureFields = (location, overrides = {}) => {
  const [lng, lat] = location.coordinates.coordinates;
  return {
    capturedAt: new Date().toISOString(),
    latitude: lat + 0.0001, // ~11 м
    longitude: lng,
    accuracy: 10,
    captureMethod: 'in_app_camera',
    ...overrides,
  };
};

export const startSession = async (token, locationId) => {
  const res = await api().post('/api/v1/publications').set(auth(token)).send({ locationId });
  if (res.status !== 201) throw new Error(`startSession failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
};

export const uploadCapture = (token, sessionId, fields, file = PNG_1X1, filename = 'capture.png', contentType = 'image/png') => {
  let req = api()
    .post('/api/v1/upload/image')
    .set(auth(token))
    .field('publicationSessionId', sessionId)
    .field('purpose', 'capture');
  for (const [k, v] of Object.entries(fields)) req = req.field(k, String(v));
  return req.attach('image', file, { filename, contentType });
};

export const uploadContent = (token, sessionId, file = PNG_1X1) =>
  api()
    .post('/api/v1/upload/image')
    .set(auth(token))
    .field('publicationSessionId', sessionId)
    .field('purpose', 'content')
    .attach('image', file, { filename: 'ad.png', contentType: 'image/png' });

/** Полный сценарий: сессия → проверенный снимок → (изображение) → готовая сессия. */
export const createVerifiedSession = async (token, location, { withContent = false } = {}) => {
  const session = await startSession(token, location._id);
  const cap = await uploadCapture(token, session._id, captureFields(location));
  if (cap.status !== 201) throw new Error(`uploadCapture failed: ${cap.status} ${JSON.stringify(cap.body)}`);
  if (withContent) {
    const c = await uploadContent(token, session._id);
    if (c.status !== 201) throw new Error(`uploadContent failed: ${c.status} ${JSON.stringify(c.body)}`);
  }
  return session._id;
};

export const postAdvertisement = (token, body) => api().post('/api/v1/advertisements').set(auth(token)).send(body);

/** Создаёт объявление через полный сценарий публикации. */
export const publishAdvertisement = async (token, location, overrides = {}) => {
  const publicationSessionId = await createVerifiedSession(token, location, {
    withContent: ['photo', 'graffiti'].includes(overrides.type),
  });
  return postAdvertisement(token, {
    publicationSessionId,
    title: 'Plumber services',
    description: 'Fast and reliable',
    categoryId: await getCategoryId(),
    type: 'virtual_paper',
    ...overrides,
  });
};
