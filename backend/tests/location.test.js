import { describe, expect, it } from 'vitest';
import Location from '../src/models/Location.js';
import { TEST_POINT, api, auth, createApprovedLocation, createUser } from './helpers.js';

describe('Locations: creation', () => {
  it('stores coordinates in GeoJSON [longitude, latitude] order', async () => {
    const { token } = await createUser({ role: 'admin' });
    const location = await createApprovedLocation(token);
    expect(location.coordinates).toEqual({
      type: 'Point',
      coordinates: [TEST_POINT.longitude, TEST_POINT.latitude],
    });
    expect(location.maxAdvertisements).toBe(20);
    expect(location.activeAdvertisementsCount).toBe(0);
    expect(location.permissionStatus).toBe('approved');
  });

  it('user-created locations wait for approval and are not public', async () => {
    const { token } = await createUser();
    const res = await api()
      .post('/api/v1/locations')
      .set(auth(token))
      .send({ name: 'Pole near school', surfaceType: 'pole', latitude: 41.3, longitude: 69.25 });
    expect(res.status).toBe(201);
    expect(res.body.data.permissionStatus).toBe('pending');

    const pub = await api().get('/api/v1/locations');
    expect(pub.body.data).toHaveLength(0);
    const single = await api().get(`/api/v1/locations/${res.body.data._id}`);
    expect(single.status).toBe(404);
    // Владелец свою заявку видит
    const own = await api().get(`/api/v1/locations/${res.body.data._id}`).set(auth(token));
    expect(own.status).toBe(200);
  });

  it('requires authentication and validates input', async () => {
    const unauth = await api().post('/api/v1/locations').send({ name: 'x' });
    expect(unauth.status).toBe(401);

    const { token } = await createUser();
    const invalid = await api()
      .post('/api/v1/locations')
      .set(auth(token))
      .send({ name: 'Bad', surfaceType: 'roof', latitude: 120, longitude: 200 });
    expect(invalid.status).toBe(400);
    expect(invalid.body.errors.map((e) => e.field)).toEqual(
      expect.arrayContaining(['surfaceType', 'latitude', 'longitude'])
    );
  });

  it('rejects maxAdvertisements above 20', async () => {
    const { token } = await createUser({ role: 'admin' });
    const res = await api()
      .post('/api/v1/locations')
      .set(auth(token))
      .send({ name: 'Big wall', surfaceType: 'wall', latitude: 41.3, longitude: 69.2, maxAdvertisements: 25 });
    expect(res.status).toBe(400);
  });

  it('prevents a duplicate surface of the same type at the same place', async () => {
    const { token } = await createUser({ role: 'admin' });
    await createApprovedLocation(token);
    const res = await api()
      .post('/api/v1/locations')
      .set(auth(token))
      .send({ name: 'Same stop', surfaceType: 'bus_stop', latitude: TEST_POINT.latitude, longitude: TEST_POINT.longitude });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('LOCATION_DUPLICATE');
  });
});

describe('Locations: geospatial queries, filtering and pagination', () => {
  const seed = async (token) => {
    // ~0 м, ~550 м, ~5.5 км от тестовой точки
    const near = await createApprovedLocation(token, { name: 'Near wall', surfaceType: 'wall' });
    const mid = await createApprovedLocation(token, {
      name: 'Mid pole',
      surfaceType: 'pole',
      latitude: TEST_POINT.latitude + 0.005,
    });
    const far = await createApprovedLocation(token, {
      name: 'Far wall',
      surfaceType: 'wall',
      latitude: TEST_POINT.latitude + 0.05,
    });
    return { near, mid, far };
  };

  it('finds nearby locations sorted by distance within the radius', async () => {
    const { token } = await createUser({ role: 'admin' });
    const { near, mid } = await seed(token);

    const res = await api()
      .get('/api/v1/locations/nearby')
      .query({ lat: TEST_POINT.latitude, lng: TEST_POINT.longitude, radius: 1000 });
    expect(res.status).toBe(200);
    expect(res.body.data.map((l) => l._id)).toEqual([near._id, mid._id]);
    expect(res.body.data[0].distanceMeters).toBeLessThan(1);
    expect(res.body.data[1].distanceMeters).toBeGreaterThan(500);
    expect(res.body.data[1].distanceMeters).toBeLessThan(600);
  });

  it('filters nearby search by surfaceType and paginates', async () => {
    const { token } = await createUser({ role: 'admin' });
    const { near, far } = await seed(token);

    const res = await api()
      .get('/api/v1/locations/nearby')
      .query({ lat: TEST_POINT.latitude, lng: TEST_POINT.longitude, radius: 10000, surfaceType: 'wall' });
    expect(res.body.data.map((l) => l._id)).toEqual([near._id, far._id]);

    const page2 = await api().get('/api/v1/locations').query({ limit: 2, page: 2 });
    expect(page2.body.data).toHaveLength(1);
    expect(page2.body.meta).toMatchObject({ page: 2, limit: 2, total: 3, totalPages: 2 });
  });

  it('requires valid lat/lng for nearby search', async () => {
    const res = await api().get('/api/v1/locations/nearby').query({ lat: 'abc' });
    expect(res.status).toBe(400);
  });

  it('hides blocked locations from public lists', async () => {
    const { token } = await createUser({ role: 'admin' });
    const { near } = await seed(token);
    await api().patch(`/api/v1/locations/${near._id}`).set(auth(token)).send({ status: 'blocked' }).expect(200);

    const res = await api().get('/api/v1/locations');
    expect(res.body.data.map((l) => l._id)).not.toContain(near._id);
  });
});

describe('Locations: authorization', () => {
  it('users cannot modify approved or foreign locations; admins can', async () => {
    const { token: adminToken } = await createUser({ role: 'admin' });
    const { token: userToken } = await createUser();
    const { token: otherToken } = await createUser();
    const approved = await createApprovedLocation(adminToken);

    const denied = await api().patch(`/api/v1/locations/${approved._id}`).set(auth(userToken)).send({ name: 'Hacked' });
    expect(denied.status).toBe(403);

    const own = await api()
      .post('/api/v1/locations')
      .set(auth(userToken))
      .send({ name: 'My pole', surfaceType: 'pole', latitude: 41.2, longitude: 69.1 });
    const foreign = await api().patch(`/api/v1/locations/${own.body.data._id}`).set(auth(otherToken)).send({ name: 'Not yours' });
    expect(foreign.status).toBe(403);

    const selfEdit = await api()
      .patch(`/api/v1/locations/${own.body.data._id}`)
      .set(auth(userToken))
      .send({ name: 'My better pole' });
    expect(selfEdit.status).toBe(200);

    const escalate = await api()
      .patch(`/api/v1/locations/${own.body.data._id}`)
      .set(auth(userToken))
      .send({ permissionStatus: 'approved' });
    expect(escalate.status).toBe(403);

    const adminEdit = await api()
      .patch(`/api/v1/locations/${approved._id}`)
      .set(auth(adminToken))
      .send({ latitude: 41.32, longitude: 69.28, maxAdvertisements: 10 });
    expect(adminEdit.status).toBe(200);
    expect(adminEdit.body.data.coordinates.coordinates).toEqual([69.28, 41.32]);
    expect(adminEdit.body.data.maxAdvertisements).toBe(10);
  });

  it('admin can delete an empty location', async () => {
    const { token } = await createUser({ role: 'admin' });
    const loc = await createApprovedLocation(token);
    await api().delete(`/api/v1/locations/${loc._id}`).set(auth(token)).expect(200);
    expect(await Location.findById(loc._id)).toBeNull();
  });
});
