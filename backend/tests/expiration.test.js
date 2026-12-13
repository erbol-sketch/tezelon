import { describe, expect, it } from 'vitest';
import { runExpirationOnce } from '../src/jobs/expireAdvertisements.js';
import Advertisement from '../src/models/Advertisement.js';
import Location from '../src/models/Location.js';
import { api, auth, createApprovedLocation, createUser, publishAdvertisement } from './helpers.js';

const counterOf = async (locationId) => (await Location.findById(locationId).lean()).activeAdvertisementsCount;

const publishActive = async (admin, author, location, overrides) => {
  const res = await publishAdvertisement(author.token, location, overrides);
  await api().patch(`/api/v1/admin/advertisements/${res.body.data._id}/approve`).set(auth(admin.token)).expect(200);
  return res.body.data._id;
};

const backdate = (id) => Advertisement.updateOne({ _id: id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

describe('Advertisement expiration', () => {
  it('sets expiresAt on activation from durationDays', async () => {
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const location = await createApprovedLocation(admin.token);
    const id = await publishActive(admin, author, location, { durationDays: 3 });
    const ad = await Advertisement.findById(id).lean();
    const days = (ad.expiresAt - ad.activatedAt) / (24 * 60 * 60 * 1000);
    expect(days).toBeCloseTo(3, 5);
  });

  it('rejects durations above the configured maximum', async () => {
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const location = await createApprovedLocation(admin.token);
    const res = await publishAdvertisement(author.token, location, { durationDays: 365 });
    expect(res.status).toBe(400);
  });

  it('hides an expired advertisement immediately, before the job runs', async () => {
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const location = await createApprovedLocation(admin.token);
    const expiredId = await publishActive(admin, author, location, { title: 'Old offer' });
    await publishActive(admin, author, location, { title: 'Fresh offer' });
    await backdate(expiredId);

    // Статус ещё active, но публично объявления уже нет
    expect((await Advertisement.findById(expiredId).lean()).status).toBe('active');

    const list = await api().get('/api/v1/advertisements');
    expect(list.body.data.map((a) => a.title)).toEqual(['Fresh offer']);
    expect((await api().get(`/api/v1/advertisements/${expiredId}`)).status).toBe(404);
    const byLoc = await api().get(`/api/v1/advertisements/location/${location._id}`);
    expect(byLoc.body.data).toHaveLength(1);

    const map = await api().get('/api/v1/map/advertisements');
    expect(map.body.data[0].activeAdvertisementsCount).toBe(1);

    const loc = await api().get(`/api/v1/locations/${location._id}`);
    expect(loc.body.data.activeAdvertisementsCount).toBe(1);
  });

  it('the job marks advertisements expired and decrements the counter exactly once', async () => {
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const location = await createApprovedLocation(admin.token);
    const a = await publishActive(admin, author, location);
    const b = await publishActive(admin, author, location);
    await publishActive(admin, author, location);
    expect(await counterOf(location._id)).toBe(3);

    await backdate(a);
    await backdate(b);

    // Параллельные запуски (как при нескольких экземплярах сервера)
    await Promise.all([runExpirationOnce(), runExpirationOnce()]);
    expect(await runExpirationOnce()).toBe(0);

    expect((await Advertisement.findById(a).lean()).status).toBe('expired');
    expect((await Advertisement.findById(b).lean()).status).toBe('expired');
    expect(await counterOf(location._id)).toBe(1);
  });

  it('expired advertisements cannot be edited or deleted', async () => {
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const location = await createApprovedLocation(admin.token);
    const id = await publishActive(admin, author, location);
    await backdate(id);

    const edit = await api().patch(`/api/v1/advertisements/${id}`).set(auth(author.token)).send({ title: 'Revive me' });
    expect(edit.status).toBe(409);
    await runExpirationOnce();
    const del = await api().delete(`/api/v1/advertisements/${id}`).set(auth(author.token));
    expect(del.status).toBe(409);
    expect(await counterOf(location._id)).toBe(0);
  });

  it('frees slots of overdue advertisements before checking capacity', async () => {
    const admin = await createUser({ role: 'admin' });
    const author = await createUser();
    const location = await createApprovedLocation(admin.token, { maxAdvertisements: 1 });
    const old = await publishActive(admin, author, location);
    await backdate(old);

    // Фоновая задача не запускалась — место всё равно должно освободиться
    const pending = await publishAdvertisement(author.token, location);
    expect(pending.status).toBe(201);
    await api().patch(`/api/v1/admin/advertisements/${pending.body.data._id}/approve`).set(auth(admin.token)).expect(200);
    expect(await counterOf(location._id)).toBe(1);
    expect((await Advertisement.findById(old).lean()).status).toBe('expired');
  });
});
