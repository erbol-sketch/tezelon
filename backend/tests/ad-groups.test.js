import mongoose from 'mongoose';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectTransactionSupport, overrideTransactionSupport, supportsTransactions } from '../src/config/db.js';
import config from '../src/config/env.js';
import Advertisement from '../src/models/Advertisement.js';
import GroupLock from '../src/models/GroupLock.js';
import Location from '../src/models/Location.js';
import PublicationSession from '../src/models/PublicationSession.js';
import { countGroupSlots } from '../src/services/group.service.js';
import { haversineDistanceMeters } from '../src/utils/geo.js';
import {
  TEST_POINT,
  api,
  auth,
  createApprovedLocation,
  createUser,
  createVerifiedSession,
  getCategoryId,
  postAdvertisement,
  uploadCapture,
} from './helpers.js';

/**
 * DYNAMIC AD GROUPS. Временная MongoDB, Cloudinary — mock (tests/setup.js).
 * Режим модерации — manual (по умолчанию): объявления создаются как pending.
 */

const M_LAT = 1 / 111_320;
const M_LNG = 1 / (111_320 * Math.cos((TEST_POINT.latitude * Math.PI) / 180));
/** Точка в north/east метрах от TEST_POINT. */
const at = (north = 0, east = 0) => ({ latitude: TEST_POINT.latitude + north * M_LAT, longitude: TEST_POINT.longitude + east * M_LNG });

const startGroupSession = async (token) => {
  const res = await api().post('/api/v1/publications').set(auth(token)).send({});
  expect(res.status).toBe(201);
  expect(res.body.data.location).toBeNull();
  return res.body.data._id;
};

const captureAt = (token, sessionId, pos, accuracy = 5) =>
  uploadCapture(token, sessionId, { capturedAt: new Date().toISOString(), latitude: pos.latitude, longitude: pos.longitude, accuracy, captureMethod: 'in_app_camera' });

/** Пользователь с проверенной групповой сессией в точке pos. */
const verifiedGroupSession = async (pos) => {
  const u = await createUser();
  const sessionId = await startGroupSession(u.token);
  const cap = await captureAt(u.token, sessionId, pos);
  if (cap.status !== 201) throw new Error(`capture failed: ${cap.status} ${JSON.stringify(cap.body)}`);
  return { ...u, sessionId };
};

const submit = async ({ token, sessionId }, title = 'Group advertisement') =>
  postAdvertisement(token, { publicationSessionId: sessionId, title, categoryId: await getCategoryId(), type: 'virtual_paper' });

const publishAt = async (pos, title) => {
  const s = await verifiedGroupSession(pos);
  return { ...s, res: await submit(s, title) };
};

const groups = () => Location.find({ kind: 'group' }).lean();
const minPairDistance = (list) => {
  let min = Infinity;
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const [a1, a2] = list[i].coordinates.coordinates;
      const [b1, b2] = list[j].coordinates.coordinates;
      min = Math.min(min, haversineDistanceMeters(a2, a1, b2, b1));
    }
  }
  return min;
};

// ─────────────────────────── Базовые сценарии ───────────────────────────
describe('Dynamic Ad Groups: create, join, full, release', { timeout: 240_000 }, () => {
  it('creates a new group at the verified capture point; the ad is pending inside it', async () => {
    const { res, sessionId } = await publishAt(at(0, 0), 'First in a new group');
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: 'pending', moderationStatus: 'pending' });

    const [group] = await groups();
    expect(group).toMatchObject({ kind: 'group', status: 'active', permissionStatus: 'approved', maxAdvertisements: 20, surfaceType: 'other' });
    const [lng, lat] = group.coordinates.coordinates;
    expect(lat).toBeCloseTo(TEST_POINT.latitude, 6);
    expect(lng).toBeCloseTo(TEST_POINT.longitude, 6);
    expect(String(res.body.data.location._id ?? res.body.data.location)).toBe(String(group._id));
    expect(res.body.data.captureMetadata.distanceMeters).toBe(0);
    expect((await PublicationSession.findById(sessionId).lean()).status).toBe('consumed');
    expect(await countGroupSlots(group._id)).toBe(1);
  });

  it('joins an existing group within 10 m; 12 m away a separate group is created (≥ 10 m apart)', async () => {
    await publishAt(at(0, 0));
    const near = await publishAt(at(6, 0));
    expect(near.res.status).toBe(201);
    expect(await Location.countDocuments({ kind: 'group' })).toBe(1);
    expect(near.res.body.data.captureMetadata.distanceMeters).toBeGreaterThan(5);
    expect(near.res.body.data.captureMetadata.distanceMeters).toBeLessThanOrEqual(10);

    const far = await publishAt(at(-12, 0));
    expect(far.res.status).toBe(201);
    const list = await groups();
    expect(list).toHaveLength(2);
    expect(minPairDistance(list)).toBeGreaterThanOrEqual(10);
  });

  it('20 pending advertisements fill a group; the 21st gets 409 GROUP_FULL and keeps its session', async () => {
    for (let i = 0; i < 20; i += 1) {
      expect((await publishAt(at(0, (i % 5) - 2), `Pending ${i}`)).res.status).toBe(201);
    }
    const [group] = await groups();
    expect(await Advertisement.countDocuments({ location: group._id, status: 'pending' })).toBe(20);
    expect(await countGroupSlots(group._id)).toBe(20);
    // pending не трогают счётчик активных (он считает только опубликованные)
    expect((await Location.findById(group._id).lean()).activeAdvertisementsCount).toBe(0);

    const extra = await verifiedGroupSession(at(3, 3));
    const res = await submit(extra, 'Twenty first');
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('GROUP_FULL');
    expect((await PublicationSession.findById(extra.sessionId).lean()).status).toBe('verified');
    // новая группа рядом не создана
    expect(await Location.countDocuments({ kind: 'group' })).toBe(1);
  });

  it('rejection and deletion release a slot; approval keeps it occupied; expired ads stop counting', async () => {
    const admin = await createUser({ role: 'admin' });
    const ads = [];
    for (let i = 0; i < 20; i += 1) ads.push((await publishAt(at(0, 1), `Ad ${i}`)).res.body.data);
    const [group] = await groups();
    const waiting = await verifiedGroupSession(at(1, 1));
    expect((await submit(waiting)).body.code).toBe('GROUP_FULL');

    // Одобрение: место остаётся занятым, счётчик активных +1
    await api().patch(`/api/v1/admin/advertisements/${ads[0]._id}/approve`).set(auth(admin.token)).expect(200);
    expect(await countGroupSlots(group._id)).toBe(20);
    expect((await Location.findById(group._id).lean()).activeAdvertisementsCount).toBe(1);
    expect((await submit(waiting)).body.code).toBe('GROUP_FULL');

    // Отклонение освобождает место — та же сессия теперь проходит
    await api().patch(`/api/v1/admin/advertisements/${ads[1]._id}/reject`).set(auth(admin.token)).send({ reason: 'Not allowed' }).expect(200);
    expect(await countGroupSlots(group._id)).toBe(19);
    expect((await submit(waiting, 'After reject')).status).toBe(201);
    expect(await countGroupSlots(group._id)).toBe(20);

    // Удаление автором освобождает место
    const ownerOf2 = await Advertisement.findById(ads[2]._id).lean();
    expect(ownerOf2.status).toBe('pending');
    await Advertisement.updateOne({ _id: ads[2]._id }, { $set: { status: 'deleted' } });
    expect(await countGroupSlots(group._id)).toBe(19);

    // Истёкшее активное объявление не занимает место, даже до фоновой задачи
    await Advertisement.updateOne({ _id: ads[0]._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await countGroupSlots(group._id)).toBe(18);
    expect((await publishAt(at(0, 2))).res.status).toBe(201);
  });

  it('deletion through the API frees the slot', async () => {
    const first = await publishAt(at(0, 0));
    for (let i = 1; i < 20; i += 1) await publishAt(at(0, 0), `Fill ${i}`);
    const waiting = await verifiedGroupSession(at(0, 0));
    expect((await submit(waiting)).body.code).toBe('GROUP_FULL');
    await api().delete(`/api/v1/advertisements/${first.res.body.data._id}`).set(auth(first.token)).expect(200);
    expect((await submit(waiting)).status).toBe(201);
  });

  it('with several groups nearby, a full one is skipped and the next available is used; all full → GROUP_FULL', async () => {
    await publishAt(at(0, 0)); // A
    await publishAt(at(0, 12)); // B (12 м восточнее)
    const [a, b] = (await groups()).sort((x, y) => x.coordinates.coordinates[0] - y.coordinates.coordinates[0]);
    for (let i = 1; i < 20; i += 1) await publishAt(at(0, -3), `Fill A ${i}`); // заполняем A точками ближе к A
    expect(await countGroupSlots(a._id)).toBe(20);

    // Точка в 6 м от обеих групп (ближе к A): A заполнена → B
    const between = await publishAt(at(0, 5.5));
    expect(between.res.status).toBe(201);
    expect(String(between.res.body.data.location._id ?? between.res.body.data.location)).toBe(String(b._id));

    for (let i = 2; i < 20; i += 1) await publishAt(at(0, 15), `Fill B ${i}`);
    expect(await countGroupSlots(b._id)).toBe(20);
    const last = await publishAt(at(0, 6));
    expect(last.res.status).toBe(409);
    expect(last.res.body.code).toBe('GROUP_FULL');
    expect(await Location.countDocuments({ kind: 'group' })).toBe(2);
  });

  it('GET /locations/nearby reports group occupancy including pending (occupiedSlots)', async () => {
    for (let i = 0; i < 12; i += 1) await publishAt(at(0, 0), `Occupancy ${i}`);
    const res = await api().get('/api/v1/locations/nearby').query({ lat: TEST_POINT.latitude, lng: TEST_POINT.longitude, radius: 10 });
    expect(res.status).toBe(200);
    const group = res.body.data.find((l) => l.kind === 'group');
    expect(group).toMatchObject({ occupiedSlots: 12, maxAdvertisements: 20, activeAdvertisementsCount: 0 });
  });

  it('a blocked group nearby prevents publishing and creating a group next to it', async () => {
    await publishAt(at(0, 0));
    await Location.updateOne({ kind: 'group' }, { $set: { status: 'blocked' } });
    const { res } = await publishAt(at(2, 0));
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('LOCATION_UNAVAILABLE');
    expect(await Location.countDocuments({ kind: 'group' })).toBe(1);
  });
});

// ─────────────────────────── GPS ───────────────────────────
describe('Dynamic Ad Groups: GPS checks', { timeout: 240_000 }, () => {
  it(`GPS accuracy worse than ${config.groups.maxGpsAccuracyMeters} m is refused before upload; the user can retry`, async () => {
    const u = await createUser();
    const sessionId = await startGroupSession(u.token);
    const bad = await captureAt(u.token, sessionId, at(0, 0), config.groups.maxGpsAccuracyMeters + 5);
    expect(bad.status).toBe(422);
    expect(bad.body.code).toBe('PRESENCE_VERIFICATION_FAILED');
    expect(bad.body.errors.reasons).toEqual(['GPS_ACCURACY_TOO_LOW']);
    expect(bad.body.errors.maxGpsAccuracyMeters).toBe(config.groups.maxGpsAccuracyMeters);
    expect((await PublicationSession.findById(sessionId).lean()).status).toBe('started');

    const good = await captureAt(u.token, sessionId, at(0, 0), config.groups.maxGpsAccuracyMeters);
    expect(good.status).toBe(201);
    expect(good.body.data.sessionStatus).toBe('verified');
  });

  it('other presence checks still apply to group captures (method, timestamp)', async () => {
    const u = await createUser();
    const sessionId = await startGroupSession(u.token);
    const old = await uploadCapture(u.token, sessionId, {
      capturedAt: new Date(Date.now() - 3600_000).toISOString(),
      ...at(0, 0),
      accuracy: 5,
      captureMethod: 'in_app_camera',
    });
    expect(old.status).toBe(422);
    expect(old.body.errors.reasons).toEqual(expect.arrayContaining(['CAPTURE_TOO_OLD']));
  });

  it('a group session cannot create an advertisement without a verified capture', async () => {
    const u = await createUser();
    const sessionId = await startGroupSession(u.token);
    const res = await submit({ token: u.token, sessionId });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('CAPTURE_NOT_VERIFIED');
    expect(await Location.countDocuments({ kind: 'group' })).toBe(0);
  });
});

// ─────────────────────────── Совместимость ───────────────────────────
describe('Dynamic Ad Groups: compatibility with approved surfaces', { timeout: 240_000 }, () => {
  it('the old locationId flow still works and creates no group; surfaces are not joined as groups', async () => {
    const admin = await createUser({ role: 'admin' });
    const surface = await createApprovedLocation(admin.token); // в TEST_POINT
    const u = await createUser();
    const sessionId = await createVerifiedSession(u.token, surface);
    const legacy = await postAdvertisement(u.token, { publicationSessionId: sessionId, title: 'Legacy surface ad', categoryId: await getCategoryId(), type: 'virtual_paper' });
    expect(legacy.status).toBe(201);
    expect(String(legacy.body.data.location._id ?? legacy.body.data.location)).toBe(String(surface._id));
    expect(await Location.countDocuments({ kind: 'group' })).toBe(0);
    expect((await Location.findById(surface._id).lean()).kind).toBe('surface');

    // Групповая публикация в той же точке создаёт группу, а не присоединяется к поверхности
    const { res } = await publishAt(at(0, 0));
    expect(res.status).toBe(201);
    const [group] = await groups();
    expect(String(res.body.data.location._id ?? res.body.data.location)).toBe(String(group._id));
  });

  it('documents without kind are treated as surfaces', async () => {
    const admin = await createUser({ role: 'admin' });
    const surface = await createApprovedLocation(admin.token);
    await Location.collection.updateOne({ _id: new mongoose.Types.ObjectId(surface._id) }, { $unset: { kind: '' } });
    const { res } = await publishAt(at(0, 0));
    expect(res.status).toBe(201);
    expect(await Location.countDocuments({ kind: 'group' })).toBe(1);
  });

  it('a group cannot be used through the old locationId flow (GROUP_PUBLICATION_REQUIRED)', async () => {
    await publishAt(at(0, 0));
    const [group] = await groups();
    const u = await createUser();
    const res = await api().post('/api/v1/publications').set(auth(u.token)).send({ locationId: String(group._id) });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('GROUP_PUBLICATION_REQUIRED');
  });

  it('an expired lock lease (crashed process) is taken over', async () => {
    await GroupLock.create({ _id: 'group-create', owner: 'crashed', expiresAt: new Date(Date.now() - 1000) });
    const { res } = await publishAt(at(0, 0));
    expect(res.status).toBe(201);
    expect(await GroupLock.countDocuments()).toBe(0);
  });
});

// ─────────────────────────── Конкурентность: с транзакциями и без ───────────────────────────
describe.each([
  ['with transactions', true],
  ['without transactions (standalone fallback)', false],
])('Dynamic Ad Groups concurrency %s', { timeout: 240_000 }, (_name, withTx) => {
  beforeEach(() => {
    if (!withTx) overrideTransactionSupport(false);
  });
  afterEach(async () => {
    await detectTransactionSupport();
  });

  it('parallel publications within a few metres create exactly one group', async () => {
    expect(supportsTransactions()).toBe(withTx);
    const sessions = [];
    for (let i = 0; i < 10; i += 1) sessions.push(await verifiedGroupSession(at((i % 3) - 1, (i % 4) - 1.5)));
    const res = await Promise.all(sessions.map((s, i) => submit(s, `Parallel ${i}`)));
    expect(res.every((r) => r.status === 201)).toBe(true);
    const list = await groups();
    expect(list).toHaveLength(1);
    expect(await countGroupSlots(list[0]._id)).toBe(10);
    expect(await GroupLock.countDocuments()).toBe(0);
  });

  it('parallel publications spread over 40 m never produce two groups closer than 10 m', async () => {
    const sessions = [];
    for (let i = 0; i < 16; i += 1) sessions.push(await verifiedGroupSession(at(((i * 7) % 11) - 5, ((i * 13) % 41) - 20)));
    const res = await Promise.all(sessions.map((s, i) => submit(s, `Spread ${i}`)));
    expect(res.filter((r) => r.status === 201)).toHaveLength(16);
    const list = await groups();
    expect(list.length).toBeGreaterThan(1);
    expect(minPairDistance(list)).toBeGreaterThanOrEqual(10);
    // каждое объявление в пределах 10 м от своей группы
    for (const r of res) expect(r.body.data.captureMetadata.distanceMeters).toBeLessThanOrEqual(10);
  });

  it('25 parallel publications into one place reserve exactly 20 slots; 5 get GROUP_FULL', async () => {
    const sessions = [];
    for (let i = 0; i < 25; i += 1) sessions.push(await verifiedGroupSession(at(0, (i % 5) - 2)));
    const res = await Promise.all(sessions.map((s, i) => submit(s, `Race ${i}`)));
    expect(res.filter((r) => r.status === 201)).toHaveLength(20);
    const full = res.filter((r) => r.status !== 201);
    expect(full).toHaveLength(5);
    expect(full.every((r) => r.status === 409 && r.body.code === 'GROUP_FULL')).toBe(true);
    const list = await groups();
    expect(list).toHaveLength(1);
    expect(await countGroupSlots(list[0]._id)).toBe(20);
    expect(await Advertisement.countDocuments({ location: list[0]._id })).toBe(20);
  });

  it('parallel approvals of 20 pending ads in a full group all succeed without exceeding 20 active', async () => {
    const admin = await createUser({ role: 'admin' });
    const ids = [];
    for (let i = 0; i < 20; i += 1) ids.push((await publishAt(at(0, 0), `To approve ${i}`)).res.body.data._id);
    const res = await Promise.all(ids.map((id) => api().patch(`/api/v1/admin/advertisements/${id}/approve`).set(auth(admin.token))));
    expect(res.every((r) => r.status === 200)).toBe(true);
    const [group] = await groups();
    expect((await Location.findById(group._id).lean()).activeAdvertisementsCount).toBe(20);
    expect(await countGroupSlots(group._id)).toBe(20);
  });
});
