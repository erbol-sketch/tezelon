import { describe, expect, it } from 'vitest';
import Advertisement from '../src/models/Advertisement.js';
import Location from '../src/models/Location.js';
import User from '../src/models/User.js';
import generateToken from '../src/utils/generateToken.js';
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
} from './helpers.js';

const counterOf = async (locationId) => (await Location.findById(locationId).lean()).activeAdvertisementsCount;

const setup = async () => {
  const admin = await createUser({ role: 'admin' });
  const author = await createUser();
  const location = await createApprovedLocation(admin.token);
  return { admin, author, location };
};

describe('Advertisements: publication flow', () => {
  it('creates a pending advertisement that is not public until approved', async () => {
    const { admin, author, location } = await setup();
    const res = await publishAdvertisement(author.token, location);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: 'pending', moderationStatus: 'pending', type: 'virtual_paper' });
    expect(res.body.data.coordinates.coordinates).toEqual(location.coordinates.coordinates);
    expect(res.body.data.captureMetadata.captureMethod).toBe('in_app_camera');
    expect(await counterOf(location._id)).toBe(0); // pending не занимает место

    const list = await api().get('/api/v1/advertisements');
    expect(list.body.data).toHaveLength(0);

    await api().patch(`/api/v1/admin/advertisements/${res.body.data._id}/approve`).set(auth(admin.token)).expect(200);
    expect(await counterOf(location._id)).toBe(1);

    const after = await api().get('/api/v1/advertisements');
    expect(after.body.data).toHaveLength(1);
    const pub = after.body.data[0];
    expect(pub.status).toBe('active');
    expect(pub.category.slug).toBe('services');
    expect(pub.location._id).toBe(location._id);
    // Точные координаты съёмки публично не раскрываются
    expect(pub.captureMetadata).toBeUndefined();
    expect(pub.captureImage).toBeUndefined();
  });

  it('supports all three advertisement types; photo/graffiti require an advertisement image', async () => {
    const { author, location } = await setup();
    const categoryId = await getCategoryId();

    const sessionWithoutImage = await createVerifiedSession(author.token, location);
    const missing = await postAdvertisement(author.token, {
      publicationSessionId: sessionWithoutImage,
      title: 'AI poster',
      categoryId,
      type: 'photo',
    });
    expect(missing.status).toBe(422);

    for (const type of ['virtual_paper', 'graffiti', 'photo']) {
      const res = await publishAdvertisement(author.token, location, { type, title: `Ad ${type}` });
      expect(res.status).toBe(201);
      expect(res.body.data.type).toBe(type);
      if (type !== 'virtual_paper') expect(res.body.data.imageUrl).toMatch(/^https:\/\//);
    }
  });

  it('one publication session can be used only once', async () => {
    const { author, location } = await setup();
    const publicationSessionId = await createVerifiedSession(author.token, location);
    const body = { publicationSessionId, title: 'Once', categoryId: await getCategoryId(), type: 'virtual_paper' };
    expect((await postAdvertisement(author.token, body)).status).toBe(201);
    expect((await postAdvertisement(author.token, body)).status).toBe(422);
  });

  it('rejects publishing without a verified on-location capture', async () => {
    const { author, location } = await setup();
    const session = await startSession(author.token, location._id);
    const res = await postAdvertisement(author.token, {
      publicationSessionId: session._id,
      title: 'No capture',
      categoryId: await getCategoryId(),
      type: 'virtual_paper',
    });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('CAPTURE_NOT_VERIFIED');
  });

  it('validates input', async () => {
    const { author } = await setup();
    const res = await postAdvertisement(author.token, { title: 'x', type: 'poster' });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((e) => e.field)).toEqual(
      expect.arrayContaining(['publicationSessionId', 'title', 'categoryId', 'type'])
    );
  });

  it('blocked users cannot publish', async () => {
    const { admin, author, location } = await setup();
    const publicationSessionId = await createVerifiedSession(author.token, location);
    await api()
      .patch(`/api/v1/admin/users/${author.user._id}/block`)
      .set(auth(admin.token))
      .send({ isBlocked: true })
      .expect(200);
    const body = { publicationSessionId, title: 'Blocked', categoryId: await getCategoryId(), type: 'virtual_paper' };

    // Блокировка отзывает ранее выданные токены
    expect((await postAdvertisement(author.token, body)).status).toBe(401);

    // Даже со свежим токеном заблокированный пользователь получает 403
    const fresh = generateToken(await User.findById(author.user._id).select('+tokenVersion'));
    expect((await postAdvertisement(fresh, body)).status).toBe(403);
    expect(await Advertisement.countDocuments()).toBe(0);
  });
});

describe('Advertisements: physical presence verification', () => {
  const attempt = async (overrides) => {
    const { author, location } = await setup();
    const session = await startSession(author.token, location._id);
    return uploadCapture(author.token, session._id, captureFields(location, overrides));
  };

  it('accepts a capture close to the location', async () => {
    const res = await attempt({});
    expect(res.status).toBe(201);
    expect(res.body.data.sessionStatus).toBe('verified');
    expect(res.body.data.verification.level).toBe('client_reported');
    expect(res.body.data.verification.distanceMeters).toBeLessThan(50);
  });

  it('rejects a capture too far from the location', async () => {
    const res = await attempt({ latitude: TEST_POINT.latitude + 0.01 }); // ~1.1 км
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('PRESENCE_VERIFICATION_FAILED');
    expect(res.body.errors.reasons).toContain('TOO_FAR_FROM_LOCATION');
  });

  it('rejects poor GPS accuracy', async () => {
    const res = await attempt({ accuracy: 150 });
    expect(res.status).toBe(422);
    expect(res.body.errors.reasons).toContain('GPS_ACCURACY_TOO_LOW');
  });

  it('rejects an old capture timestamp', async () => {
    const res = await attempt({ capturedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString() });
    expect(res.status).toBe(422);
    expect(res.body.errors.reasons).toEqual(expect.arrayContaining(['CAPTURE_TOO_OLD']));
  });

  it('rejects gallery uploads (no gallery bypass)', async () => {
    const res = await attempt({ captureMethod: 'gallery' });
    expect(res.status).toBe(400);
  });

  it('rejects publishing to a location that is not approved', async () => {
    const { token } = await createUser();
    const pending = await api()
      .post('/api/v1/locations')
      .set(auth(token))
      .send({ name: 'Pending wall', surfaceType: 'wall', latitude: 41.2, longitude: 69.2 });
    const res = await api().post('/api/v1/publications').set(auth(token)).send({ locationId: pending.body.data._id });
    expect(res.status).toBe(422);
  });

  it('limits capture attempts per session', async () => {
    const { author, location } = await setup();
    const session = await startSession(author.token, location._id);
    const far = captureFields(location, { latitude: TEST_POINT.latitude + 0.01 });
    for (let i = 0; i < 5; i += 1) {
      expect((await uploadCapture(author.token, session._id, far)).status).toBe(422);
    }
    expect((await uploadCapture(author.token, session._id, captureFields(location))).status).toBe(429);
  });
});

describe('Advertisements: ownership, editing and deletion', () => {
  const activeAd = async () => {
    const ctx = await setup();
    const res = await publishAdvertisement(ctx.author.token, ctx.location);
    await api().patch(`/api/v1/admin/advertisements/${res.body.data._id}/approve`).set(auth(ctx.admin.token)).expect(200);
    return { ...ctx, ad: res.body.data };
  };

  it('owner edits an active advertisement without changing capacity', async () => {
    const { author, location, ad } = await activeAd();
    expect(await counterOf(location._id)).toBe(1);
    const res = await api()
      .patch(`/api/v1/advertisements/${ad._id}`)
      .set(auth(author.token))
      .send({ title: 'Updated title', categoryId: await getCategoryId('jobs') });
    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe('Updated title');
    expect(res.body.data.status).toBe('active');
    expect(await counterOf(location._id)).toBe(1);
  });

  it('other users cannot edit or delete; admins can', async () => {
    const { admin, ad, location } = await activeAd();
    const stranger = await createUser();
    expect((await api().patch(`/api/v1/advertisements/${ad._id}`).set(auth(stranger.token)).send({ title: 'Mine now' })).status).toBe(403);
    expect((await api().delete(`/api/v1/advertisements/${ad._id}`).set(auth(stranger.token))).status).toBe(403);
    expect((await api().patch(`/api/v1/advertisements/${ad._id}`).send({ title: 'anon' })).status).toBe(401);

    expect((await api().patch(`/api/v1/advertisements/${ad._id}`).set(auth(admin.token)).send({ title: 'Moderated' })).status).toBe(200);
    expect((await api().delete(`/api/v1/advertisements/${ad._id}`).set(auth(admin.token))).status).toBe(200);
    expect(await counterOf(location._id)).toBe(0);
  });

  it('deleting decrements the counter exactly once', async () => {
    const { author, ad, location } = await activeAd();
    await api().delete(`/api/v1/advertisements/${ad._id}`).set(auth(author.token)).expect(200);
    expect(await counterOf(location._id)).toBe(0);
    const again = await api().delete(`/api/v1/advertisements/${ad._id}`).set(auth(author.token));
    expect(again.status).toBe(409);
    expect(await counterOf(location._id)).toBe(0);
    expect((await Advertisement.findById(ad._id).lean()).status).toBe('deleted');

    const pub = await api().get(`/api/v1/advertisements/${ad._id}`);
    expect(pub.status).toBe(404);
    const own = await api().get(`/api/v1/advertisements/${ad._id}`).set(auth(author.token));
    expect(own.body.data.status).toBe('deleted');
  });

  it('lists advertisements by location, nearby and with filters', async () => {
    const { location, author } = await activeAd();
    const byLocation = await api().get(`/api/v1/advertisements/location/${location._id}`);
    expect(byLocation.body.data).toHaveLength(1);

    const nearby = await api()
      .get('/api/v1/advertisements/nearby')
      .query({ lat: TEST_POINT.latitude, lng: TEST_POINT.longitude, radius: 200 });
    expect(nearby.body.data).toHaveLength(1);
    expect(nearby.body.data[0].distanceMeters).toBeLessThan(1);

    const farAway = await api().get('/api/v1/advertisements/nearby').query({ lat: 40, lng: 60, radius: 1000 });
    expect(farAway.body.data).toHaveLength(0);

    const filtered = await api().get('/api/v1/advertisements').query({ categoryId: await getCategoryId('jobs') });
    expect(filtered.body.data).toHaveLength(0);
    const search = await api().get('/api/v1/advertisements').query({ q: 'plumber' });
    expect(search.body.data).toHaveLength(1);

    const mine = await api().get('/api/v1/users/me/advertisements').set(auth(author.token));
    expect(mine.body.data).toHaveLength(1);
    expect(mine.body.data[0].captureMetadata).toBeDefined();
  });
});
