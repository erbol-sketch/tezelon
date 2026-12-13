import { afterEach, describe, expect, it, vi } from 'vitest';
import { uploadBufferToCloudinary } from '../src/config/cloudinary.js';
import config from '../src/config/env.js';
import Advertisement from '../src/models/Advertisement.js';
import Location from '../src/models/Location.js';
import PublicationSession from '../src/models/PublicationSession.js';
import User from '../src/models/User.js';
import {
  TEST_POINT,
  api,
  auth,
  captureFields,
  createApprovedLocation,
  createUser,
  createVerifiedSession,
  getCategoryId,
  postAdvertisement,
  publishAdvertisement,
  startSession,
  uploadCapture,
  uploadContent,
} from './helpers.js';

/**
 * ПОЛНЫЙ ЦИКЛ ПУБЛИКАЦИИ И МОДЕРАЦИИ (Этап 1).
 * Временная MongoDB (mongodb-memory-server), Cloudinary — mock из tests/setup.js.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const FAKE_ID = '507f1f77bcf86cd799439011';
const uploadCalls = () => vi.mocked(uploadBufferToCloudinary).mock.calls.length;
const counterOf = async (id) => (await Location.findById(id).lean()).activeAdvertisementsCount;
const approve = (token, id) => api().patch(`/api/v1/admin/advertisements/${id}/approve`).set(auth(token));
const reject = (token, id, reason = 'Not allowed here') =>
  api().patch(`/api/v1/admin/advertisements/${id}/reject`).set(auth(token)).send({ reason });

const setup = async () => {
  const admin = await createUser({ role: 'admin' });
  const author = await createUser();
  const location = await createApprovedLocation(admin.token);
  return { admin, author, location, categoryId: await getCategoryId('jobs') };
};

describe('Full publication → moderation → public visibility (moderation mode)', () => {
  it('walks through every step and checks state after each one', async () => {
    const { admin, author, location, categoryId } = await setup();
    const stranger = await createUser();
    const uploadsBefore = uploadCalls();

    // 1. Сессия публикации
    const started = await api().post('/api/v1/publications').set(auth(author.token)).send({ locationId: location._id });
    expect(started.status).toBe(201);
    const session = started.body.data;
    expect(session).toMatchObject({ status: 'started', location: location._id, captureAttempts: 0 });
    const ttlMs = new Date(session.expiresAt) - Date.now();
    expect(ttlMs).toBeGreaterThan((config.presence.sessionTtlMinutes - 1) * 60_000);
    expect(ttlMs).toBeLessThanOrEqual(config.presence.sessionTtlMinutes * 60_000);

    // Сессию видит только владелец
    expect((await api().get(`/api/v1/publications/${session._id}`).set(auth(author.token))).status).toBe(200);
    expect((await api().get(`/api/v1/publications/${session._id}`).set(auth(stranger.token))).status).toBe(404);

    // 2. Снимок на месте: проверка присутствия + загрузка в Cloudinary (mock)
    const capture = await uploadCapture(author.token, session._id, captureFields(location));
    expect(capture.status).toBe(201);
    expect(capture.body.data).toMatchObject({ purpose: 'capture', sessionStatus: 'verified' });
    expect(capture.body.data.imageUrl).toMatch(/^https:\/\/res\.cloudinary\.com\//);
    expect(capture.body.data.verification).toMatchObject({ passed: true, level: 'client_reported', failureReasons: [] });
    expect(capture.body.data.verification.distanceMeters).toBeLessThanOrEqual(config.presence.maxDistanceMeters);
    expect(uploadCalls()).toBe(uploadsBefore + 1);

    // 3. Изображение объявления (обязательно для type=photo)
    const content = await uploadContent(author.token, session._id);
    expect(content.status).toBe(201);
    expect(uploadCalls()).toBe(uploadsBefore + 2);

    // 4. Создание объявления
    const created = await postAdvertisement(author.token, {
      publicationSessionId: session._id,
      title: 'Hiring a barista',
      description: 'Part-time, near the bus stop',
      categoryId,
      type: 'photo',
      durationDays: 7,
    });
    expect(created.status).toBe(201);
    expect(created.body.message).toBe('Advertisement submitted for moderation');
    const ad = created.body.data;
    expect(ad).toMatchObject({ status: 'pending', moderationStatus: 'pending', durationDays: 7, expiresAt: null });
    expect(ad.imageUrl).toBe(content.body.data.imageUrl);
    expect(ad.captureImage.url).toBe(capture.body.data.imageUrl);
    expect(ad.captureMetadata).toMatchObject({ captureMethod: 'in_app_camera', verificationLevel: 'client_reported' });

    // Сессия потреблена и связана с объявлением
    const consumed = await api().get(`/api/v1/publications/${session._id}`).set(auth(author.token));
    expect(consumed.body.data).toMatchObject({ status: 'consumed', advertisement: ad._id });

    // 5. Статус до модерации: виден только автору и админу, место не занято
    const ownView = await api().get(`/api/v1/advertisements/${ad._id}`).set(auth(author.token));
    expect(ownView.body.data).toMatchObject({ status: 'pending' });
    expect(ownView.body.data.captureMetadata).toBeDefined();
    expect((await api().get(`/api/v1/advertisements/${ad._id}`)).status).toBe(404);
    expect((await api().get(`/api/v1/advertisements/${ad._id}`).set(auth(stranger.token))).status).toBe(404);
    const mine = await api().get('/api/v1/users/me/advertisements').set(auth(author.token));
    expect(mine.body.data.map((a) => [a._id, a.status])).toEqual([[ad._id, 'pending']]);
    expect((await api().get('/api/v1/advertisements')).body.data).toHaveLength(0);
    expect((await api().get(`/api/v1/advertisements/location/${location._id}`)).body.data).toHaveLength(0);
    expect((await api().get('/api/v1/map/advertisements')).body.data).toHaveLength(0);
    expect(await counterOf(location._id)).toBe(0);

    // 6. Очередь модерации
    const queue = await api().get('/api/v1/admin/advertisements/pending').set(auth(admin.token));
    expect(queue.body.data.map((a) => a._id)).toEqual([ad._id]);
    expect(queue.body.meta.total).toBe(1);

    // 7. Одобрение
    const approved = await approve(admin.token, ad._id);
    expect(approved.status).toBe(200);
    const active = approved.body.data;
    expect(active).toMatchObject({ status: 'active', moderationStatus: 'approved' });
    expect(String(active.moderation.reviewedBy)).toBe(String(admin.user._id));
    expect(new Date(active.expiresAt) - new Date(active.activatedAt)).toBe(7 * DAY_MS);
    expect(await counterOf(location._id)).toBe(1);
    expect((await User.findById(author.user._id).lean()).reputationScore).toBe(1);
    expect((await api().get('/api/v1/admin/advertisements/pending').set(auth(admin.token))).body.data).toHaveLength(0);

    // 8. Публичный API
    const assertPublicShape = (item) => {
      expect(item._id).toBe(ad._id);
      expect(item.status).toBe('active');
      expect(item.imageUrl).toBe(content.body.data.imageUrl);
      expect(item.category.slug).toBe('jobs');
      expect(item.user.username).toBe(author.user.username);
      for (const hidden of ['captureMetadata', 'captureImage', 'publicationSession', 'moderation', 'imagePublicId', 'reportsCount']) {
        expect(item[hidden]).toBeUndefined();
      }
      expect(item.user.email).toBeUndefined();
    };
    const single = await api().get(`/api/v1/advertisements/${ad._id}`);
    expect(single.status).toBe(200);
    assertPublicShape(single.body.data);
    assertPublicShape((await api().get('/api/v1/advertisements')).body.data[0]);
    assertPublicShape((await api().get(`/api/v1/advertisements/location/${location._id}`)).body.data[0]);
    const nearby = await api()
      .get('/api/v1/advertisements/nearby')
      .query({ lat: TEST_POINT.latitude, lng: TEST_POINT.longitude, radius: 500 });
    assertPublicShape(nearby.body.data[0]);
    expect((await api().get('/api/v1/advertisements').query({ categoryId })).body.data).toHaveLength(1);

    const map = await api().get('/api/v1/map/advertisements');
    expect(map.body.data).toHaveLength(1);
    expect(map.body.data[0]).toMatchObject({ locationId: location._id, activeAdvertisementsCount: 1, markerColor: 'neutral' });
    expect(map.body.data[0].previews[0]).toMatchObject({ _id: ad._id, title: 'Hiring a barista' });

    const loc = await api().get(`/api/v1/locations/${location._id}`);
    expect(loc.body.data).toMatchObject({ activeAdvertisementsCount: 1, availableSlots: 19, markerColor: 'neutral' });
  });

  it('a rejected advertisement keeps its moderation reason for the author and never becomes public', async () => {
    const { admin, author, location } = await setup();
    const adId = (await publishAdvertisement(author.token, location)).body.data._id;
    const res = await reject(admin.token, adId, 'Duplicate offer');
    expect(res.status).toBe(200);
    const own = await api().get(`/api/v1/advertisements/${adId}`).set(auth(author.token));
    expect(own.body.data).toMatchObject({ status: 'rejected', moderationStatus: 'rejected' });
    expect(own.body.data.moderation.reason).toBe('Duplicate offer');
    expect((await api().get(`/api/v1/advertisements/${adId}`)).status).toBe(404);
    expect((await User.findById(author.user._id).lean()).reputationScore).toBe(-2);
  });
});

describe('Full publication in auto-publish mode (AD_REQUIRE_APPROVAL=false)', () => {
  afterEach(() => {
    config.advertisements.requireApproval = true;
  });

  it('publishes immediately, reserves a slot and is public without moderation', async () => {
    config.advertisements.requireApproval = false;
    const { author, location } = await setup();
    const res = await publishAdvertisement(author.token, location, { durationDays: 3 });
    expect(res.status).toBe(201);
    expect(res.body.message).toBe('Advertisement published');
    expect(res.body.data).toMatchObject({ status: 'active', moderationStatus: 'auto_approved' });
    expect(new Date(res.body.data.expiresAt) - new Date(res.body.data.activatedAt)).toBe(3 * DAY_MS);
    expect(await counterOf(location._id)).toBe(1);
    expect((await api().get(`/api/v1/advertisements/${res.body.data._id}`)).status).toBe(200);
  });
});

describe('Negative: authentication and authorization', () => {
  it('every publication step requires authentication', async () => {
    const { location } = await setup();
    expect((await api().post('/api/v1/publications').send({ locationId: location._id })).status).toBe(401);
    expect((await api().get(`/api/v1/publications/${FAKE_ID}`)).status).toBe(401);
    expect((await api().delete(`/api/v1/publications/${FAKE_ID}`)).status).toBe(401);
    expect((await api().post('/api/v1/upload/image').field('publicationSessionId', FAKE_ID)).status).toBe(401);
    expect((await api().delete('/api/v1/upload/image')).status).toBe(401);
    expect((await api().post('/api/v1/advertisements').send({ publicationSessionId: FAKE_ID })).status).toBe(401);
    expect(await PublicationSession.countDocuments()).toBe(0);
  });

  it('a regular user cannot call any admin endpoint (403), anonymous gets 401', async () => {
    const { author, location } = await setup();
    const adId = (await publishAdvertisement(author.token, location)).body.data._id;
    const routes = [
      ['get', '/api/v1/admin/advertisements/pending'],
      ['patch', `/api/v1/admin/advertisements/${adId}/approve`],
      ['patch', `/api/v1/admin/advertisements/${adId}/reject`],
      ['get', '/api/v1/admin/reports'],
      ['patch', `/api/v1/admin/reports/${FAKE_ID}`],
      ['get', '/api/v1/admin/users'],
      ['patch', `/api/v1/admin/users/${author.user._id}/block`],
      ['get', '/api/v1/admin/locations/pending'],
      ['patch', `/api/v1/admin/locations/${location._id}/approve`],
      ['patch', `/api/v1/admin/locations/${location._id}/reject`],
    ];
    for (const [method, url] of routes) {
      expect((await api()[method](url)).status, `${method} ${url} anonymous`).toBe(401);
      const res = await api()[method](url).set(auth(author.token)).send({ reason: 'Self approval', status: 'resolved' });
      expect(res.status, `${method} ${url} as user`).toBe(403);
    }
    // Ничего не изменилось
    expect((await Advertisement.findById(adId).lean()).status).toBe('pending');
    expect((await User.findById(author.user._id).lean()).isBlocked).toBe(false);
    expect((await Location.findById(location._id).lean()).permissionStatus).toBe('approved');
  });

  it('the author cannot moderate their own advertisement, even as an admin', async () => {
    const { admin, author, location } = await setup();

    // Обычный пользователь: эндпоинт модерации закрыт ролью
    const userAdId = (await publishAdvertisement(author.token, location)).body.data._id;
    expect((await approve(author.token, userAdId)).status).toBe(403);
    expect((await Advertisement.findById(userAdId).lean()).status).toBe('pending');

    // Администратор-автор не может одобрить своё объявление (обход премодерации)
    const adminAdId = (await publishAdvertisement(admin.token, location, { title: 'Admin own ad' })).body.data._id;
    const self = await approve(admin.token, adminAdId);
    expect(self.status).toBe(403);
    expect(self.body.code).toBe('SELF_MODERATION_FORBIDDEN');
    const stillPending = await Advertisement.findById(adminAdId).lean();
    expect(stillPending.status).toBe('pending');
    expect(await counterOf(location._id)).toBe(0);
    expect((await User.findById(admin.user._id).lean()).reputationScore).toBe(0);

    // Другой администратор — может
    const secondAdmin = await createUser({ role: 'admin' });
    expect((await approve(secondAdmin.token, adminAdId)).status).toBe(200);
    expect(await counterOf(location._id)).toBe(1);
  });
});

describe('Negative: location', () => {
  it('a non-existent location → 404, a malformed id → 400', async () => {
    const { author } = await setup();
    const missing = await api().post('/api/v1/publications').set(auth(author.token)).send({ locationId: FAKE_ID });
    expect(missing.status).toBe(404);
    const malformed = await api().post('/api/v1/publications').set(auth(author.token)).send({ locationId: 'abc' });
    expect(malformed.status).toBe(400);
    expect(malformed.body.errors[0].field).toBe('locationId');
    expect(await PublicationSession.countDocuments()).toBe(0);
  });

  it('pending, rejected and blocked locations cannot receive publications (422 LOCATION_UNAVAILABLE)', async () => {
    const { admin, author } = await setup();
    const make = async (name, latitude) =>
      (
        await api()
          .post('/api/v1/locations')
          .set(auth(author.token))
          .send({ name, surfaceType: 'pole', latitude, longitude: TEST_POINT.longitude })
      ).body.data;
    const pending = await make('Pending pole', 41.32);
    const rejected = await make('Rejected pole', 41.33);
    await api().patch(`/api/v1/admin/locations/${rejected._id}/reject`).set(auth(admin.token)).expect(200);
    const blocked = await createApprovedLocation(admin.token, { name: 'Blocked wall', latitude: 41.34 });
    await api().patch(`/api/v1/locations/${blocked._id}`).set(auth(admin.token)).send({ status: 'blocked' }).expect(200);

    for (const loc of [pending, rejected, blocked]) {
      const res = await api().post('/api/v1/publications').set(auth(author.token)).send({ locationId: loc._id });
      expect(res.status, loc.name).toBe(422);
      expect(res.body.code, loc.name).toBe('LOCATION_UNAVAILABLE');
    }
    expect(await PublicationSession.countDocuments()).toBe(0);
  });

  it('a location blocked after capture refuses the advertisement; a pending ad on it cannot be approved', async () => {
    const { admin, author, location, categoryId } = await setup();
    const pendingAdId = (await publishAdvertisement(author.token, location)).body.data._id;
    const publicationSessionId = await createVerifiedSession(author.token, location);
    await api().patch(`/api/v1/locations/${location._id}`).set(auth(admin.token)).send({ status: 'blocked' }).expect(200);

    const create = await postAdvertisement(author.token, { publicationSessionId, title: 'Too late', categoryId, type: 'virtual_paper' });
    expect(create.status).toBe(422);

    const res = await approve(admin.token, pendingAdId);
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('LOCATION_UNAVAILABLE');
    expect((await Advertisement.findById(pendingAdId).lean()).status).toBe('pending');
    expect(await counterOf(location._id)).toBe(0);
  });
});

describe('Negative: invalid publication session', () => {
  it('unknown, foreign, cancelled and expired sessions are refused at upload and at creation', async () => {
    const { author, location, categoryId } = await setup();
    const other = await createUser();
    const body = (publicationSessionId) => ({ publicationSessionId, title: 'Invalid session', categoryId, type: 'virtual_paper' });

    // Несуществующая
    expect((await postAdvertisement(author.token, body(FAKE_ID))).status).toBe(404);
    expect((await uploadCapture(author.token, FAKE_ID, captureFields(location))).status).toBe(422);

    // Чужая (проверенная другим пользователем)
    const foreign = await createVerifiedSession(other.token, location);
    expect((await postAdvertisement(author.token, body(foreign))).status).toBe(404);
    expect((await uploadContent(author.token, foreign)).status).toBe(422);

    // Отменённая
    const cancelledId = await createVerifiedSession(author.token, location);
    expect((await api().delete(`/api/v1/publications/${cancelledId}`).set(auth(author.token))).status).toBe(200);
    expect((await api().delete(`/api/v1/publications/${cancelledId}`).set(auth(author.token))).status).toBe(404);
    expect((await uploadCapture(author.token, cancelledId, captureFields(location))).status).toBe(422);
    const cancelledCreate = await postAdvertisement(author.token, body(cancelledId));
    expect(cancelledCreate.status).toBe(422);
    expect(cancelledCreate.body.code).toBe('CAPTURE_NOT_VERIFIED');

    // Истёкшая (срок сессии прошёл)
    const expiredId = await createVerifiedSession(author.token, location);
    await PublicationSession.updateOne({ _id: expiredId }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await uploadContent(author.token, expiredId)).status).toBe(422);
    const expiredCreate = await postAdvertisement(author.token, body(expiredId));
    expect(expiredCreate.status).toBe(422);
    expect(expiredCreate.body.message).toMatch(/expired/i);

    expect(await Advertisement.countDocuments()).toBe(0);
  });

  it('removing the capture un-verifies the session, so it can no longer publish', async () => {
    const { author, location, categoryId } = await setup();
    const sessionId = await createVerifiedSession(author.token, location);
    const del = await api()
      .delete('/api/v1/upload/image')
      .set(auth(author.token))
      .send({ publicationSessionId: sessionId, purpose: 'capture' });
    expect(del.status).toBe(200);
    expect(del.body.data.sessionStatus).toBe('started');
    const res = await postAdvertisement(author.token, { publicationSessionId: sessionId, title: 'No capture now', categoryId, type: 'virtual_paper' });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('CAPTURE_NOT_VERIFIED');
  });

  it('limits a user to 3 open sessions', async () => {
    const { author, location } = await setup();
    for (let i = 0; i < 3; i += 1) await startSession(author.token, location._id);
    const fourth = await api().post('/api/v1/publications').set(auth(author.token)).send({ locationId: location._id });
    expect(fourth.status).toBe(429);
  });
});

describe('Negative: capture coordinates and metadata', () => {
  it.each([
    ['latitude above 90', { latitude: 91 }, 'latitude'],
    ['latitude below -90', { latitude: -90.5 }, 'latitude'],
    ['longitude above 180', { longitude: 181 }, 'longitude'],
    ['non-numeric longitude', { longitude: 'abc' }, 'longitude'],
    ['negative accuracy', { accuracy: -1 }, 'accuracy'],
    ['non-ISO timestamp', { capturedAt: '12/12/2026' }, 'capturedAt'],
    ['gallery upload', { captureMethod: 'gallery' }, 'captureMethod'],
  ])('rejects %s with 400 and does not upload the file', async (_name, overrides, field) => {
    const { author, location } = await setup();
    const session = await startSession(author.token, location._id);
    const before = uploadCalls();
    const res = await uploadCapture(author.token, session._id, captureFields(location, overrides));
    expect(res.status).toBe(400);
    expect(res.body.errors.map((e) => e.field)).toContain(field);
    expect(uploadCalls()).toBe(before);
  });

  it('rejects missing coordinates with 400', async () => {
    const { author, location } = await setup();
    const session = await startSession(author.token, location._id);
    const { latitude, longitude, ...rest } = captureFields(location);
    const res = await uploadCapture(author.token, session._id, rest);
    expect(res.status).toBe(400);
    expect(res.body.errors.map((e) => e.field)).toEqual(expect.arrayContaining(['latitude', 'longitude']));
  });

  it('valid but distant coordinates fail presence verification before anything is uploaded', async () => {
    const { author, location, categoryId } = await setup();
    const session = await startSession(author.token, location._id);
    const before = uploadCalls();
    const [lng, lat] = location.coordinates.coordinates;
    const res = await uploadCapture(author.token, session._id, captureFields(location, { latitude: lat + 0.01, longitude: lng }));
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('PRESENCE_VERIFICATION_FAILED');
    expect(res.body.errors.reasons).toContain('TOO_FAR_FROM_LOCATION');
    expect(res.body.errors.distanceMeters).toBeGreaterThan(1000);
    expect(uploadCalls()).toBe(before);

    const stored = await PublicationSession.findById(session._id).lean();
    expect(stored).toMatchObject({ status: 'started', captureAttempts: 1 });
    expect(stored.verification.failureReasons).toContain('TOO_FAR_FROM_LOCATION');
    expect(stored.captureImage).toBeUndefined();

    const create = await postAdvertisement(author.token, { publicationSessionId: session._id, title: 'Far away', categoryId, type: 'virtual_paper' });
    expect(create.status).toBe(422);
  });

  it('rejects a capture timestamp in the future and one taken before the session started', async () => {
    const { author, location } = await setup();
    const future = await startSession(author.token, location._id);
    const r1 = await uploadCapture(author.token, future._id, captureFields(location, { capturedAt: new Date(Date.now() + 120_000).toISOString() }));
    expect(r1.status).toBe(422);
    expect(r1.body.errors.reasons).toContain('CAPTURE_TIMESTAMP_IN_FUTURE');

    const early = await startSession(author.token, location._id);
    const r2 = await uploadCapture(author.token, early._id, captureFields(location, { capturedAt: new Date(Date.now() - 120_000).toISOString() }));
    expect(r2.status).toBe(422);
    expect(r2.body.errors.reasons).toContain('CAPTURE_BEFORE_SESSION_START');
  });
});

describe('Negative: 20-advertisement limit through the full flow (moderation mode)', () => {
  it('approves 20, refuses the 21st approval, refuses new submissions while full, accepts again after a slot frees up', async () => {
    const { admin, author, location, categoryId } = await setup();

    // 21 объявление в очереди: pending не занимает место
    const ids = [];
    for (let i = 0; i < 21; i += 1) {
      const res = await publishAdvertisement(author.token, location, { title: `Queued ad ${i}`, categoryId });
      expect(res.status).toBe(201);
      ids.push(res.body.data._id);
    }
    expect(await counterOf(location._id)).toBe(0);

    for (const id of ids.slice(0, 20)) expect((await approve(admin.token, id)).status).toBe(200);
    expect(await counterOf(location._id)).toBe(20);

    const over = await approve(admin.token, ids[20]);
    expect(over.status).toBe(409);
    expect(over.body.code).toBe('LOCATION_FULL');
    expect((await Advertisement.findById(ids[20]).lean()).status).toBe('pending');

    // Новую заявку на заполненную поверхность не принимаем; сессия не потребляется
    const sessionId = await createVerifiedSession(author.token, location);
    const full = await postAdvertisement(author.token, { publicationSessionId: sessionId, title: 'No room', categoryId, type: 'virtual_paper' });
    expect(full.status).toBe(409);
    expect(full.body.code).toBe('LOCATION_FULL');
    expect((await PublicationSession.findById(sessionId).lean()).status).toBe('verified');

    const loc = await api().get(`/api/v1/locations/${location._id}`);
    expect(loc.body.data).toMatchObject({ activeAdvertisementsCount: 20, availableSlots: 0, markerColor: 'red' });
    expect((await api().get(`/api/v1/advertisements/location/${location._id}?limit=100`)).body.data).toHaveLength(20);

    // Освобождаем место — ожидающее объявление одобряется, та же сессия снова пригодна
    await reject(admin.token, ids[0], 'Outdated offer').expect(200);
    expect(await counterOf(location._id)).toBe(19);
    expect((await approve(admin.token, ids[20])).status).toBe(200);
    expect(await counterOf(location._id)).toBe(20);
    await reject(admin.token, ids[1], 'Outdated offer').expect(200);
    const retry = await postAdvertisement(author.token, { publicationSessionId: sessionId, title: 'Room now', categoryId, type: 'virtual_paper' });
    expect(retry.status).toBe(201);
    expect(retry.body.data.status).toBe('pending');
  });
});
