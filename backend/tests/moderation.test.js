import { describe, expect, it } from 'vitest';
import Advertisement from '../src/models/Advertisement.js';
import Location from '../src/models/Location.js';
import User from '../src/models/User.js';
import { api, auth, createApprovedLocation, createUser, publishAdvertisement } from './helpers.js';

const setup = async () => {
  const admin = await createUser({ role: 'admin' });
  const author = await createUser();
  const location = await createApprovedLocation(admin.token);
  const res = await publishAdvertisement(author.token, location);
  return { admin, author, location, adId: res.body.data._id };
};

describe('Admin routes: authorization', () => {
  it('rejects anonymous (401) and non-admin users (403)', async () => {
    const { token } = await createUser();
    const routes = [
      ['get', '/api/v1/admin/reports'],
      ['get', '/api/v1/admin/advertisements/pending'],
      ['patch', '/api/v1/admin/advertisements/507f1f77bcf86cd799439011/approve'],
      ['patch', '/api/v1/admin/users/507f1f77bcf86cd799439011/block'],
    ];
    for (const [method, url] of routes) {
      expect((await api()[method](url)).status).toBe(401);
      expect((await api()[method](url).set(auth(token))).status).toBe(403);
    }
  });
});

describe('Advertisement moderation', () => {
  it('lists pending advertisements and approves them', async () => {
    const { admin, author, adId } = await setup();
    const pending = await api().get('/api/v1/admin/advertisements/pending').set(auth(admin.token));
    expect(pending.status).toBe(200);
    expect(pending.body.data.map((a) => a._id)).toEqual([adId]);
    expect(pending.body.data[0].captureMetadata).toBeDefined();

    const res = await api().patch(`/api/v1/admin/advertisements/${adId}/approve`).set(auth(admin.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'active', moderationStatus: 'approved' });
    expect((await User.findById(author.user._id).lean()).reputationScore).toBe(1);

    const again = await api().patch(`/api/v1/admin/advertisements/${adId}/approve`).set(auth(admin.token));
    expect(again.status).toBe(409);
  });

  it('rejected advertisements never appear publicly and do not take capacity', async () => {
    const { admin, adId, location } = await setup();
    const noReason = await api().patch(`/api/v1/admin/advertisements/${adId}/reject`).set(auth(admin.token)).send({});
    expect(noReason.status).toBe(400);

    const res = await api()
      .patch(`/api/v1/admin/advertisements/${adId}/reject`)
      .set(auth(admin.token))
      .send({ reason: 'Inappropriate content' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('rejected');

    expect((await api().get(`/api/v1/advertisements/${adId}`)).status).toBe(404);
    expect((await api().get('/api/v1/advertisements')).body.data).toHaveLength(0);
    expect((await api().get('/api/v1/map/advertisements')).body.data).toHaveLength(0);
    expect((await Location.findById(location._id).lean()).activeAdvertisementsCount).toBe(0);

    const approve = await api().patch(`/api/v1/admin/advertisements/${adId}/approve`).set(auth(admin.token));
    expect(approve.status).toBe(409);
  });

  it('blocking a user can reject all their advertisements and frees capacity', async () => {
    const { admin, author, adId, location } = await setup();
    await api().patch(`/api/v1/admin/advertisements/${adId}/approve`).set(auth(admin.token)).expect(200);
    await publishAdvertisement(author.token, location); // ещё одно pending

    const res = await api()
      .patch(`/api/v1/admin/users/${author.user._id}/block`)
      .set(auth(admin.token))
      .send({ isBlocked: true, reason: 'Spam', removeAdvertisements: true });
    expect(res.status).toBe(200);
    expect(res.body.data.user.isBlocked).toBe(true);
    expect(res.body.data.rejectedAdvertisements).toBe(2);
    expect((await Location.findById(location._id).lean()).activeAdvertisementsCount).toBe(0);
    expect(await Advertisement.countDocuments({ status: { $in: ['active', 'pending'] } })).toBe(0);

    // Пользователь больше не может работать с API
    expect((await api().get('/api/v1/auth/me').set(auth(author.token))).status).toBe(401);

    const unblock = await api()
      .patch(`/api/v1/admin/users/${author.user._id}/block`)
      .set(auth(admin.token))
      .send({ isBlocked: false });
    expect(unblock.body.data.user.isBlocked).toBe(false);
  });

  it('admins cannot block themselves or other admins', async () => {
    const admin = await createUser({ role: 'admin' });
    const other = await createUser({ role: 'admin' });
    expect((await api().patch(`/api/v1/admin/users/${admin.user._id}/block`).set(auth(admin.token)).send({})).status).toBe(400);
    expect((await api().patch(`/api/v1/admin/users/${other.user._id}/block`).set(auth(admin.token)).send({})).status).toBe(403);
  });
});

describe('Reports', () => {
  const activeAd = async () => {
    const ctx = await setup();
    await api().patch(`/api/v1/admin/advertisements/${ctx.adId}/approve`).set(auth(ctx.admin.token)).expect(200);
    return ctx;
  };

  it('users report advertisements once; admins review and remove them', async () => {
    const { admin, author, adId, location } = await activeAd();
    const reporter = await createUser();

    const unauth = await api().post('/api/v1/reports').send({ advertisementId: adId, reason: 'spam' });
    expect(unauth.status).toBe(401);

    const own = await api().post('/api/v1/reports').set(auth(author.token)).send({ advertisementId: adId, reason: 'spam' });
    expect(own.status).toBe(400);

    const invalid = await api().post('/api/v1/reports').set(auth(reporter.token)).send({ advertisementId: adId, reason: 'boring' });
    expect(invalid.status).toBe(400);

    const created = await api()
      .post('/api/v1/reports')
      .set(auth(reporter.token))
      .send({ advertisementId: adId, reason: 'fraud', description: 'Asks for prepayment' });
    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe('pending');

    const dup = await api().post('/api/v1/reports').set(auth(reporter.token)).send({ advertisementId: adId, reason: 'spam' });
    expect(dup.status).toBe(409);

    const list = await api().get('/api/v1/admin/reports').query({ status: 'pending' }).set(auth(admin.token));
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].advertisement.reportsCount).toBe(1);

    const reviewed = await api()
      .patch(`/api/v1/admin/reports/${created.body.data._id}`)
      .set(auth(admin.token))
      .send({ status: 'resolved', resolutionNote: 'Confirmed fraud', removeAdvertisement: true });
    expect(reviewed.status).toBe(200);
    expect(reviewed.body.data.report.status).toBe('resolved');
    expect(reviewed.body.data.advertisement.status).toBe('rejected');
    expect((await Location.findById(location._id).lean()).activeAdvertisementsCount).toBe(0);
  });

  it('cannot report advertisements that are not public', async () => {
    const { adId } = await setup(); // pending
    const reporter = await createUser();
    const res = await api().post('/api/v1/reports').set(auth(reporter.token)).send({ advertisementId: adId, reason: 'spam' });
    expect(res.status).toBe(404);
  });
});

describe('Location moderation', () => {
  it('admins approve user-submitted locations', async () => {
    const admin = await createUser({ role: 'admin' });
    const { token } = await createUser();
    const created = await api()
      .post('/api/v1/locations')
      .set(auth(token))
      .send({ name: 'New wall', surfaceType: 'wall', latitude: 41.25, longitude: 69.2 });
    const id = created.body.data._id;

    const pending = await api().get('/api/v1/admin/locations/pending').set(auth(admin.token));
    expect(pending.body.data.map((l) => l._id)).toContain(id);

    await api().patch(`/api/v1/admin/locations/${id}/approve`).set(auth(admin.token)).expect(200);
    const pub = await api().get(`/api/v1/locations/${id}`);
    expect(pub.status).toBe(200);
    expect(pub.body.data).toMatchObject({ permissionStatus: 'approved', activeAdvertisementsCount: 0, markerColor: null });
  });
});
