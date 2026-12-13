import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectTransactionSupport, overrideTransactionSupport, supportsTransactions } from '../src/config/db.js';
import config from '../src/config/env.js';
import Advertisement from '../src/models/Advertisement.js';
import Location from '../src/models/Location.js';
import {
  api,
  auth,
  createApprovedLocation,
  createUser,
  createVerifiedSession,
  getCategoryId,
  postAdvertisement,
  publishAdvertisement,
} from './helpers.js';

const counterOf = async (locationId) => (await Location.findById(locationId).lean()).activeAdvertisementsCount;
const activeCount = (locationId) => Advertisement.countDocuments({ location: locationId, status: 'active' });

/** Готовит n пользователей с проверенными сессиями публикации на одной поверхности. */
const prepareSessions = async (location, n) => {
  const result = [];
  for (let i = 0; i < n; i += 1) {
    const { token } = await createUser();
    result.push({ token, publicationSessionId: await createVerifiedSession(token, location) });
  }
  return result;
};

describe('Location capacity (auto-publish mode)', () => {
  beforeEach(() => {
    config.advertisements.requireApproval = false;
  });
  afterEach(() => {
    config.advertisements.requireApproval = true;
  });

  it('accepts 20 active advertisements and rejects the 21st', async () => {
    const admin = await createUser({ role: 'admin' });
    const location = await createApprovedLocation(admin.token);
    const author = await createUser();

    for (let i = 0; i < 20; i += 1) {
      const res = await publishAdvertisement(author.token, location, { title: `Ad number ${i}` });
      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe('active');
    }
    expect(await counterOf(location._id)).toBe(20);

    const res = await publishAdvertisement(author.token, location, { title: 'One too many' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('LOCATION_FULL');
    expect(await counterOf(location._id)).toBe(20);
    expect(await activeCount(location._id)).toBe(20);

    // Удаление освобождает место
    const any = await Advertisement.findOne({ location: location._id, status: 'active' }).lean();
    await api().delete(`/api/v1/advertisements/${any._id}`).set(auth(author.token)).expect(200);
    expect(await counterOf(location._id)).toBe(19);
    const retry = await publishAdvertisement(author.token, location, { title: 'Fits now' });
    expect(retry.status).toBe(201);
    expect(await counterOf(location._id)).toBe(20);
  });

  it('respects a lower per-location limit', async () => {
    const admin = await createUser({ role: 'admin' });
    const location = await createApprovedLocation(admin.token, { maxAdvertisements: 2 });
    const author = await createUser();
    expect((await publishAdvertisement(author.token, location)).status).toBe(201);
    expect((await publishAdvertisement(author.token, location)).status).toBe(201);
    expect((await publishAdvertisement(author.token, location)).status).toBe(409);
  });

  it('never exceeds 20 under concurrent publication attempts', async () => {
    const admin = await createUser({ role: 'admin' });
    const location = await createApprovedLocation(admin.token);
    const categoryId = await getCategoryId();
    const sessions = await prepareSessions(location, 30);

    const responses = await Promise.all(
      sessions.map(({ token, publicationSessionId }, i) =>
        postAdvertisement(token, { publicationSessionId, title: `Concurrent ${i}`, categoryId, type: 'virtual_paper' })
      )
    );

    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(20);
    expect(statuses.filter((s) => s === 409)).toHaveLength(10);
    expect(await counterOf(location._id)).toBe(20);
    expect(await activeCount(location._id)).toBe(20);
  });
});

describe('Location capacity (moderation mode)', () => {
  it('pending advertisements do not occupy capacity; concurrent approvals stop at 20', async () => {
    const admin = await createUser({ role: 'admin' });
    const location = await createApprovedLocation(admin.token);
    const categoryId = await getCategoryId();
    const sessions = await prepareSessions(location, 25);

    const ids = [];
    for (const [i, { token, publicationSessionId }] of sessions.entries()) {
      const res = await postAdvertisement(token, { publicationSessionId, title: `Pending ${i}`, categoryId, type: 'virtual_paper' });
      expect(res.status).toBe(201);
      ids.push(res.body.data._id);
    }
    expect(await counterOf(location._id)).toBe(0);

    const approvals = await Promise.all(
      ids.map((id) => api().patch(`/api/v1/admin/advertisements/${id}/approve`).set(auth(admin.token)))
    );
    const statuses = approvals.map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(20);
    expect(statuses.filter((s) => s === 409)).toHaveLength(5);
    expect(await counterOf(location._id)).toBe(20);
    expect(await activeCount(location._id)).toBe(20);
    expect(await Advertisement.countDocuments({ location: location._id, status: 'pending' })).toBe(5);
  });

  it('rejecting an active advertisement frees exactly one slot; rejecting again is refused', async () => {
    const admin = await createUser({ role: 'admin' });
    const location = await createApprovedLocation(admin.token);
    const author = await createUser();
    const created = await publishAdvertisement(author.token, location);
    const id = created.body.data._id;
    await api().patch(`/api/v1/admin/advertisements/${id}/approve`).set(auth(admin.token)).expect(200);
    expect(await counterOf(location._id)).toBe(1);

    const [r1, r2] = await Promise.all([
      api().patch(`/api/v1/admin/advertisements/${id}/reject`).set(auth(admin.token)).send({ reason: 'Spam content' }),
      api().patch(`/api/v1/admin/advertisements/${id}/reject`).set(auth(admin.token)).send({ reason: 'Spam content' }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    expect(await counterOf(location._id)).toBe(0);
  });
});

describe('Location capacity without MongoDB transactions (standalone fallback)', () => {
  beforeEach(() => {
    config.advertisements.requireApproval = false;
    overrideTransactionSupport(false);
  });
  afterEach(async () => {
    config.advertisements.requireApproval = true;
    await detectTransactionSupport();
  });

  it('atomic conditional updates still never exceed 20 under concurrency', async () => {
    expect(supportsTransactions()).toBe(false);
    const admin = await createUser({ role: 'admin' });
    const location = await createApprovedLocation(admin.token);
    const categoryId = await getCategoryId();
    const sessions = await prepareSessions(location, 26);

    const responses = await Promise.all(
      sessions.map(({ token, publicationSessionId }, i) =>
        postAdvertisement(token, { publicationSessionId, title: `Fallback ${i}`, categoryId, type: 'virtual_paper' })
      )
    );
    expect(responses.filter((r) => r.status === 201)).toHaveLength(20);
    expect(responses.filter((r) => r.status === 409)).toHaveLength(6);
    expect(await counterOf(location._id)).toBe(20);
    expect(await activeCount(location._id)).toBe(20);
  });
});
