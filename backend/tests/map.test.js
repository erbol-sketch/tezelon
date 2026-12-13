import { describe, expect, it } from 'vitest';
import Advertisement from '../src/models/Advertisement.js';
import { getMarkerColor } from '../src/utils/markerColor.js';
import { TEST_POINT, api, auth, createApprovedLocation, createUser, publishAdvertisement } from './helpers.js';

describe('Marker color calculation', () => {
  it.each([
    [0, null],
    [-1, null],
    [1, 'neutral'],
    [2, 'neutral'],
    [3, 'green'],
    [5, 'green'],
    [6, 'orange'],
    [10, 'orange'],
    [11, 'red'],
    [20, 'red'],
  ])('%i active advertisements → %s', (count, color) => {
    expect(getMarkerColor(count)).toBe(color);
  });
});

/** Создаёт n активных объявлений напрямую через API (публикация + одобрение). */
const fillLocation = async (admin, author, location, n) => {
  const ids = [];
  for (let i = 0; i < n; i += 1) {
    const res = await publishAdvertisement(author.token, location, { title: `Ad ${i} here` });
    await api().patch(`/api/v1/admin/advertisements/${res.body.data._id}/approve`).set(auth(admin.token)).expect(200);
    ids.push(res.body.data._id);
  }
  return ids;
};

describe('GET /api/v1/map/advertisements', () => {
  it('groups active advertisements by location with backend-calculated marker colors', async () => {
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const busy = await createApprovedLocation(admin.token, { name: 'Busy stop' });
    const quiet = await createApprovedLocation(admin.token, {
      name: 'Quiet pole',
      surfaceType: 'pole',
      latitude: TEST_POINT.latitude + 0.002,
    });
    const empty = await createApprovedLocation(admin.token, {
      name: 'Empty wall',
      surfaceType: 'wall',
      latitude: TEST_POINT.latitude - 0.002,
    });

    await fillLocation(admin, author, busy, 6);
    await fillLocation(admin, author, quiet, 1);
    // Ожидающее модерации объявление на пустой поверхности не должно её показать
    await publishAdvertisement(author.token, empty);

    const res = await api().get('/api/v1/map/advertisements');
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(res.body.data.map((l) => [l.locationId, l]));

    expect(Object.keys(byId).sort()).toEqual([busy._id, quiet._id].sort());
    expect(byId[busy._id]).toMatchObject({
      activeAdvertisementsCount: 6,
      markerColor: 'orange',
      surfaceType: 'bus_stop',
      address: 'Test street 1',
    });
    expect(byId[busy._id].coordinates.coordinates).toEqual(busy.coordinates.coordinates);
    expect(byId[busy._id].previews.length).toBeLessThanOrEqual(5);
    expect(byId[busy._id].previews[0].category.slug).toBe('services');
    expect(byId[quiet._id]).toMatchObject({ activeAdvertisementsCount: 1, markerColor: 'neutral' });
  });

  it('immediately reflects deletions and drops locations with zero advertisements', async () => {
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const location = await createApprovedLocation(admin.token);
    const ids = await fillLocation(admin, author, location, 3);

    let map = await api().get('/api/v1/map/advertisements');
    expect(map.body.data[0]).toMatchObject({ activeAdvertisementsCount: 3, markerColor: 'green' });

    await api().delete(`/api/v1/advertisements/${ids[0]}`).set(auth(author.token)).expect(200);
    map = await api().get('/api/v1/map/advertisements');
    expect(map.body.data[0]).toMatchObject({ activeAdvertisementsCount: 2, markerColor: 'neutral' });

    // Истёкшее (по времени) объявление тоже сразу пропадает
    await Advertisement.updateOne({ _id: ids[1] }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await api().delete(`/api/v1/advertisements/${ids[2]}`).set(auth(author.token)).expect(200);
    map = await api().get('/api/v1/map/advertisements');
    expect(map.body.data).toHaveLength(0);
  });

  it('hides locations that are blocked by an admin', async () => {
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const location = await createApprovedLocation(admin.token);
    await fillLocation(admin, author, location, 1);
    await api().patch(`/api/v1/locations/${location._id}`).set(auth(admin.token)).send({ status: 'blocked' }).expect(200);
    const map = await api().get('/api/v1/map/advertisements');
    expect(map.body.data).toHaveLength(0);
  });

  it('filters by radius and by bounding box', async () => {
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const location = await createApprovedLocation(admin.token);
    await fillLocation(admin, author, location, 1);

    const inside = await api()
      .get('/api/v1/map/advertisements')
      .query({ lat: TEST_POINT.latitude, lng: TEST_POINT.longitude, radius: 500 });
    expect(inside.body.data).toHaveLength(1);

    const outside = await api().get('/api/v1/map/advertisements').query({ lat: 40, lng: 60, radius: 500 });
    expect(outside.body.data).toHaveLength(0);

    const bbox = `${TEST_POINT.longitude - 0.01},${TEST_POINT.latitude - 0.01},${TEST_POINT.longitude + 0.01},${TEST_POINT.latitude + 0.01}`;
    expect((await api().get('/api/v1/map/advertisements').query({ bbox })).body.data).toHaveLength(1);
    expect((await api().get('/api/v1/map/advertisements').query({ bbox: '0,0,1,1' })).body.data).toHaveLength(0);
    expect((await api().get('/api/v1/map/advertisements').query({ bbox: 'bad' })).status).toBe(400);
  });
});
