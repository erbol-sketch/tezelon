import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import Advertisement from '../src/models/Advertisement.js';
import Location from '../src/models/Location.js';
import Report from '../src/models/Report.js';
import User from '../src/models/User.js';
import { REPORT_RATE_LIMIT } from '../src/services/moderation.service.js';
import { api, auth, createApprovedLocation, createUser, publishAdvertisement } from './helpers.js';

/** Опубликованное (одобренное) объявление, его автор, администратор и пользователь, который жалуется. */
const setup = async () => {
  const admin = await createUser({ role: 'admin' });
  const author = await createUser();
  const reporter = await createUser();
  const location = await createApprovedLocation(admin.token);
  const res = await publishAdvertisement(author.token, location);
  const adId = res.body.data._id;
  await api().patch(`/api/v1/admin/advertisements/${adId}/approve`).set(auth(admin.token)).expect(200);
  return { admin, author, reporter, location, adId };
};

const report = (token, body) => {
  const req = api().post('/api/v1/reports');
  return (token ? req.set(auth(token)) : req).send(body);
};

const review = (token, id, body) => api().patch(`/api/v1/admin/reports/${id}`).set(auth(token)).send(body);

describe('Submitting a report', () => {
  it('saves the report with reporter, author, reason, comment and pending status', async () => {
    const { author, reporter, adId } = await setup();
    const res = await report(reporter.token, { advertisementId: adId, reason: 'fraud', description: '  Asks for prepayment  ' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: 'pending', reason: 'fraud', description: 'Asks for prepayment', advertisementRemoved: false });

    const saved = await Report.findById(res.body.data._id).lean();
    expect(String(saved.advertisement)).toBe(adId);
    expect(String(saved.reportedBy)).toBe(String(reporter.user._id));
    expect(String(saved.advertisementOwner)).toBe(String(author.user._id));
    expect(saved.createdAt).toBeInstanceOf(Date);
    expect(saved.history).toHaveLength(1);
    expect(saved.history[0]).toMatchObject({ status: 'pending' });
    expect((await Advertisement.findById(adId).lean()).reportsCount).toBe(1);
  });

  it('accepts every reason from the form and a report without a comment', async () => {
    const { admin, location } = await setup();
    const reasons = ['offensive', 'inappropriate', 'fraud', 'spam', 'misleading'];
    for (const reason of reasons) {
      const author = await createUser();
      const reporter = await createUser();
      const ad = (await publishAdvertisement(author.token, location)).body.data._id;
      await api().patch(`/api/v1/admin/advertisements/${ad}/approve`).set(auth(admin.token)).expect(200);
      const res = await report(reporter.token, { advertisementId: ad, reason });
      expect(res.status, reason).toBe(201);
    }
  });

  it('ignores reporter and status fields sent by the client', async () => {
    const { admin, reporter, adId } = await setup();
    const res = await report(reporter.token, {
      advertisementId: adId,
      reason: 'spam',
      reportedBy: String(admin.user._id),
      status: 'resolved',
      reviewedBy: String(admin.user._id),
      advertisementRemoved: true,
    });
    expect(res.status).toBe(201);
    const saved = await Report.findById(res.body.data._id).lean();
    expect(String(saved.reportedBy)).toBe(String(reporter.user._id));
    expect(saved.status).toBe('pending');
    expect(saved.reviewedBy).toBeUndefined();
    expect(saved.advertisementRemoved).toBe(false);
  });

  it('requires authentication', async () => {
    const { adId } = await setup();
    expect((await report(null, { advertisementId: adId, reason: 'spam' })).status).toBe(401);
    expect(await Report.countDocuments()).toBe(0);
  });

  it('rejects reports on the own advertisement', async () => {
    const { author, adId } = await setup();
    const res = await report(author.token, { advertisementId: adId, reason: 'spam' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('REPORT_OWN_ADVERTISEMENT');
  });

  it('returns 404 for a missing, deleted or unpublished advertisement', async () => {
    const { author, reporter, adId, location } = await setup();
    const missing = await report(reporter.token, { advertisementId: new mongoose.Types.ObjectId().toString(), reason: 'spam' });
    expect(missing.status).toBe(404);

    const pending = (await publishAdvertisement(author.token, location)).body.data._id;
    expect((await report(reporter.token, { advertisementId: pending, reason: 'spam' })).status).toBe(404);

    await api().delete(`/api/v1/advertisements/${adId}`).set(auth(author.token)).expect(200);
    expect((await report(reporter.token, { advertisementId: adId, reason: 'spam' })).status).toBe(404);
  });

  it('validates the reason and the comment length', async () => {
    const { reporter, adId } = await setup();
    for (const reason of ['boring', '', undefined, 'wrong_location']) {
      expect((await report(reporter.token, { advertisementId: adId, reason })).status, String(reason)).toBe(400);
    }
    expect((await report(reporter.token, { advertisementId: 'abc', reason: 'spam' })).status).toBe(400);
    const tooLong = await report(reporter.token, { advertisementId: adId, reason: 'spam', description: 'x'.repeat(1001) });
    expect(tooLong.status).toBe(400);
    const ok = await report(reporter.token, { advertisementId: adId, reason: 'spam', description: 'x'.repeat(1000) });
    expect(ok.status).toBe(201);
  });

  it('requires an explanation for the reason "other"', async () => {
    const { reporter, adId } = await setup();
    for (const description of [undefined, '', '    ', 'abc']) {
      const res = await report(reporter.token, { advertisementId: adId, reason: 'other', description });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('REPORT_COMMENT_REQUIRED');
    }
    const ok = await report(reporter.token, { advertisementId: adId, reason: 'other', description: 'Wrong phone number' });
    expect(ok.status).toBe(201);
  });

  it('accepts only one report per user and advertisement, even for simultaneous requests', async () => {
    const { reporter, adId } = await setup();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => report(reporter.token, { advertisementId: adId, reason: 'spam' }))
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    expect(results.find((r) => r.status === 409).body.code).toBe('REPORT_DUPLICATE');
    expect(await Report.countDocuments({ advertisement: adId })).toBe(1);
    expect((await Advertisement.findById(adId).lean()).reportsCount).toBe(1);

    const again = await report(reporter.token, { advertisementId: adId, reason: 'fraud', description: 'another reason' });
    expect(again.status).toBe(409);
  });

  it('accepts reports from different users on the same advertisement', async () => {
    const { adId } = await setup();
    for (let i = 0; i < 3; i += 1) {
      const user = await createUser();
      expect((await report(user.token, { advertisementId: adId, reason: 'spam' })).status).toBe(201);
    }
    expect((await Advertisement.findById(adId).lean()).reportsCount).toBe(3);
    // Жалобы не снимают объявление автоматически
    expect((await Advertisement.findById(adId).lean()).status).toBe('active');
    expect((await api().get(`/api/v1/advertisements/${adId}`)).status).toBe(200);
  });

  it('limits how many reports one user can send per hour', async () => {
    const { reporter, adId } = await setup();
    await Report.insertMany(
      Array.from({ length: REPORT_RATE_LIMIT }, () => ({
        advertisement: new mongoose.Types.ObjectId(),
        reportedBy: reporter.user._id,
        reason: 'spam',
      }))
    );
    const res = await report(reporter.token, { advertisementId: adId, reason: 'spam' });
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('REPORT_RATE_LIMITED');
    expect(await Report.countDocuments({ advertisement: adId })).toBe(0);
    expect((await Advertisement.findById(adId).lean()).reportsCount).toBe(0);

    // Старые жалобы (вне окна) лимит не занимают; другие пользователи не затронуты
    // createdAt в Mongoose неизменяем — меняем напрямую в коллекции
    await Report.collection.updateMany({ reportedBy: reporter.user._id }, { $set: { createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000) } });
    expect((await report(reporter.token, { advertisementId: adId, reason: 'spam' })).status).toBe(201);
  });

  it('never lets simultaneous requests exceed the hourly limit', async () => {
    const { admin, reporter, location } = await setup();
    await Report.insertMany(
      Array.from({ length: REPORT_RATE_LIMIT - 1 }, () => ({
        advertisement: new mongoose.Types.ObjectId(),
        reportedBy: reporter.user._id,
        reason: 'spam',
      }))
    );
    const ads = [];
    for (let i = 0; i < 3; i += 1) {
      const author = await createUser();
      const id = (await publishAdvertisement(author.token, location)).body.data._id;
      await api().patch(`/api/v1/admin/advertisements/${id}/approve`).set(auth(admin.token)).expect(200);
      ads.push(id);
    }
    await Promise.all(ads.map((id) => report(reporter.token, { advertisementId: id, reason: 'spam' })));
    expect(await Report.countDocuments({ reportedBy: reporter.user._id })).toBeLessThanOrEqual(REPORT_RATE_LIMIT);
  });
});

describe('Admin report processing', () => {
  const withReport = async () => {
    const ctx = await setup();
    const res = await report(ctx.reporter.token, { advertisementId: ctx.adId, reason: 'offensive', description: 'Insults in the text' });
    expect(res.status).toBe(201);
    return { ...ctx, reportId: res.body.data._id };
  };

  it('admin sees reports with advertisement, image, author, reporter, reason, comment, date and status', async () => {
    const { admin, author, reporter, adId, reportId } = await withReport();
    const list = await api().get('/api/v1/admin/reports').set(auth(admin.token));
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(1);
    const [item] = list.body.data;
    expect(item).toMatchObject({ _id: reportId, reason: 'offensive', description: 'Insults in the text', status: 'pending' });
    expect(item.createdAt).toBeDefined();
    expect(item.advertisement).toMatchObject({ _id: adId, title: 'Plumber services', status: 'active' });
    expect(item.advertisement.user.username).toBe(author.user.username);
    expect(item.advertisementOwner.username).toBe(author.user.username);
    expect(item.reportedBy.username).toBe(reporter.user.username);
    expect(item.reportedBy.email).toBeUndefined();

    const detail = await api().get(`/api/v1/admin/reports/${reportId}`).set(auth(admin.token));
    expect(detail.status).toBe(200);
    expect(detail.body.data.advertisement.description).toBe('Fast and reliable');
    expect(detail.body.data.advertisement.location.name).toBeDefined();
    expect(detail.body.data.history[0].by.username).toBe(reporter.user.username);
    expect(detail.body.data.advertisementReports).toEqual({ pending: 1, reviewed: 0, resolved: 0, rejected: 0 });

    expect((await api().get(`/api/v1/admin/reports/${new mongoose.Types.ObjectId()}`).set(auth(admin.token))).status).toBe(404);
  });

  it('filters reports by status', async () => {
    const { admin, reportId, adId } = await withReport();
    const other = await createUser();
    const second = (await report(other.token, { advertisementId: adId, reason: 'spam' })).body.data._id;
    await review(admin.token, second, { status: 'rejected' }).expect(200);

    const ids = async (status) =>
      (await api().get('/api/v1/admin/reports').query(status ? { status } : {}).set(auth(admin.token))).body.data.map((r) => r._id);
    expect(await ids()).toHaveLength(2);
    expect(await ids('pending')).toEqual([reportId]);
    expect(await ids('rejected')).toEqual([second]);
    expect(await ids('reviewed')).toEqual([]);
    expect((await api().get('/api/v1/admin/reports').query({ status: 'weird' }).set(auth(admin.token))).status).toBe(400);
  });

  it('regular users cannot list, view or decide on reports', async () => {
    const { reporter, author, reportId, adId } = await withReport();
    for (const user of [reporter, author]) {
      expect((await api().get('/api/v1/admin/reports').set(auth(user.token))).status).toBe(403);
      expect((await api().get(`/api/v1/admin/reports/${reportId}`).set(auth(user.token))).status).toBe(403);
      expect((await review(user.token, reportId, { status: 'resolved', removeAdvertisement: true })).status).toBe(403);
    }
    expect((await api().get(`/api/v1/admin/reports/${reportId}`)).status).toBe(401);
    expect((await api().patch(`/api/v1/admin/reports/${reportId}`).send({ status: 'rejected' })).status).toBe(401);
    expect((await Report.findById(reportId).lean()).status).toBe('pending');
    expect((await Advertisement.findById(adId).lean()).status).toBe('active');
  });

  it('moves a report to review, keeps the decision history and cannot go back', async () => {
    const { admin, reportId } = await withReport();
    const res = await review(admin.token, reportId, { status: 'reviewed', resolutionNote: 'Checking with the author' });
    expect(res.status).toBe(200);
    expect(res.body.data.report).toMatchObject({ status: 'reviewed', resolutionNote: 'Checking with the author' });
    expect(res.body.data.advertisement).toBeNull();

    const again = await review(admin.token, reportId, { status: 'reviewed' });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('REPORT_ALREADY_DECIDED');

    const saved = await Report.findById(reportId).lean();
    expect(String(saved.reviewedBy)).toBe(String(admin.user._id));
    expect(saved.history.map((h) => h.status)).toEqual(['pending', 'reviewed']);
  });

  it('rejects a report: it stays in the database, the advertisement stays published', async () => {
    const { admin, reportId, adId } = await withReport();
    await review(admin.token, reportId, { status: 'reviewed' }).expect(200);
    const res = await review(admin.token, reportId, { status: 'rejected', resolutionNote: 'No violation' });
    expect(res.status).toBe(200);
    expect(res.body.data.report.status).toBe('rejected');

    const saved = await Report.findById(reportId).lean();
    expect(saved).not.toBeNull();
    expect(saved.history.map((h) => h.status)).toEqual(['pending', 'reviewed', 'rejected']);
    expect((await Advertisement.findById(adId).lean()).status).toBe('active');

    // Окончательное решение не меняется
    expect((await review(admin.token, reportId, { status: 'resolved', removeAdvertisement: true })).status).toBe(409);
    expect((await Advertisement.findById(adId).lean()).status).toBe('active');
  });

  it('confirms a violation and takes the advertisement down, keeping the history', async () => {
    const { admin, author, reportId, adId, location } = await withReport();
    const res = await review(admin.token, reportId, { status: 'resolved', resolutionNote: 'Insulting text', removeAdvertisement: true });
    expect(res.status).toBe(200);
    expect(res.body.data.report).toMatchObject({ status: 'resolved', advertisementRemoved: true, resolutionNote: 'Insulting text' });
    expect(res.body.data.advertisement.status).toBe('rejected');
    expect(res.body.data.advertisementAlreadyInactive).toBe(false);

    // Существующий механизм модерации: место освобождено, причина и модератор записаны, объявление скрыто
    const ad = await Advertisement.findById(adId).lean();
    expect(ad).toMatchObject({ status: 'rejected', moderationStatus: 'rejected' });
    expect(ad.moderation.reason).toBe('Insulting text');
    expect(String(ad.moderation.reviewedBy)).toBe(String(admin.user._id));
    expect((await Location.findById(location._id).lean()).activeAdvertisementsCount).toBe(0);
    expect((await api().get(`/api/v1/advertisements/${adId}`)).status).toBe(404);
    // Репутация автора: +1 за одобрение, −2 за снятие
    expect((await User.findById(author.user._id).lean()).reputationScore).toBe(-1);

    // История жалобы сохраняется и доступна после снятия объявления
    const saved = await Report.findById(reportId).lean();
    expect(String(saved.reviewedBy)).toBe(String(admin.user._id));
    expect(saved.history.map((h) => h.status)).toEqual(['pending', 'resolved']);
    expect(saved.history[1]).toMatchObject({ note: 'Insulting text', advertisementRemoved: true });
    const detail = await api().get(`/api/v1/admin/reports/${reportId}`).set(auth(admin.token));
    expect(detail.body.data.advertisement).toMatchObject({ _id: adId, status: 'rejected' });

    // Повторный запрос не снимает объявление второй раз
    const again = await review(admin.token, reportId, { status: 'resolved', removeAdvertisement: true });
    expect(again.status).toBe(409);
    expect((await User.findById(author.user._id).lean()).reputationScore).toBe(-1);
  });

  it('simultaneous decisions on one report are applied once', async () => {
    const { admin, author, reportId, adId } = await withReport();
    const results = await Promise.all(
      Array.from({ length: 3 }, () => review(admin.token, reportId, { status: 'resolved', removeAdvertisement: true }))
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect((await Advertisement.findById(adId).lean()).status).toBe('rejected');
    expect((await User.findById(author.user._id).lean()).reputationScore).toBe(-1);
    expect((await Report.findById(reportId).lean()).history).toHaveLength(2);
  });

  it('handles an advertisement that is already gone: the decision is saved, nothing is removed twice', async () => {
    const { admin, author, adId, reportId } = await withReport();
    const second = await createUser();
    const secondId = (await report(second.token, { advertisementId: adId, reason: 'spam' })).body.data._id;

    await review(admin.token, reportId, { status: 'resolved', removeAdvertisement: true }).expect(200);
    const res = await review(admin.token, secondId, { status: 'resolved', removeAdvertisement: true });
    expect(res.status).toBe(200);
    expect(res.body.data.advertisement).toBeNull();
    expect(res.body.data.advertisementAlreadyInactive).toBe(true);
    expect(res.body.data.report).toMatchObject({ status: 'resolved', advertisementRemoved: false });
    expect((await User.findById(author.user._id).lean()).reputationScore).toBe(-1);
  });

  it('handles an advertisement deleted by its author', async () => {
    const { admin: admin2, author: author2, reporter: reporter2, adId: ad2 } = await setup();
    const r2 = (await report(reporter2.token, { advertisementId: ad2, reason: 'spam' })).body.data._id;
    await api().delete(`/api/v1/advertisements/${ad2}`).set(auth(author2.token)).expect(200);
    const res2 = await review(admin2.token, r2, { status: 'resolved', removeAdvertisement: true });
    expect(res2.status).toBe(200);
    expect(res2.body.data.advertisementAlreadyInactive).toBe(true);
    expect((await Advertisement.findById(ad2).lean()).status).toBe('deleted');
  });

  it('validates decisions', async () => {
    const { admin, reportId, adId } = await withReport();
    expect((await review(admin.token, reportId, { status: 'pending' })).status).toBe(400);
    expect((await review(admin.token, reportId, {})).status).toBe(400);
    expect((await review(admin.token, reportId, { status: 'rejected', removeAdvertisement: true })).status).toBe(400);
    expect((await review(admin.token, reportId, { status: 'reviewed', removeAdvertisement: true })).status).toBe(400);
    expect((await review(admin.token, reportId, { status: 'resolved', resolutionNote: 'x'.repeat(501) })).status).toBe(400);
    expect((await review(admin.token, new mongoose.Types.ObjectId().toString(), { status: 'rejected' })).status).toBe(404);
    expect((await Report.findById(reportId).lean()).status).toBe('pending');
    expect((await Advertisement.findById(adId).lean()).status).toBe('active');
  });

  it('confirming without removal keeps the advertisement published', async () => {
    const { admin, reportId, adId } = await withReport();
    const res = await review(admin.token, reportId, { status: 'resolved' });
    expect(res.status).toBe(200);
    expect(res.body.data.report).toMatchObject({ status: 'resolved', advertisementRemoved: false });
    expect((await Advertisement.findById(adId).lean()).status).toBe('active');
  });

  it('supports legacy reports created before the decision history existed', async () => {
    const { admin, author, reporter, adId } = await setup();
    // Старая жалоба: записана напрямую, без history, advertisementOwner и advertisementRemoved
    const now = new Date();
    const { insertedId } = await Report.collection.insertOne({
      advertisement: new mongoose.Types.ObjectId(adId),
      reportedBy: reporter.user._id,
      reason: 'illegal',
      description: 'Old report',
      status: 'reviewed',
      createdAt: now,
      updatedAt: now,
    });
    const id = String(insertedId);
    expect((await Report.collection.findOne({ _id: insertedId })).history).toBeUndefined();

    const detail = await api().get(`/api/v1/admin/reports/${id}`).set(auth(admin.token));
    expect(detail.status).toBe(200);
    expect(detail.body.data).toMatchObject({ _id: id, reason: 'illegal', status: 'reviewed', history: [], advertisementRemoved: false });
    expect(detail.body.data.advertisementOwner.username).toBe(author.user.username);
    expect(detail.body.data.advertisement).toMatchObject({ _id: adId, description: 'Fast and reliable' });
    expect(detail.body.data.advertisementReports).toEqual({ pending: 0, reviewed: 1, resolved: 0, rejected: 0 });

    const list = await api().get('/api/v1/admin/reports').set(auth(admin.token));
    expect(list.status).toBe(200);
    const item = list.body.data.find((r) => r._id === id);
    expect(item).toMatchObject({ advertisementRemoved: false });
    expect(item.advertisementOwner.username).toBe(author.user.username);

    // Решение по старой жалобе: история начинается с него, объявление снимается
    const res = await review(admin.token, id, { status: 'resolved', removeAdvertisement: true });
    expect(res.status).toBe(200);
    expect(res.body.data.report).toMatchObject({ status: 'resolved', advertisementRemoved: true });
    expect(res.body.data.advertisement.status).toBe('rejected');
    const after = await api().get(`/api/v1/admin/reports/${id}`).set(auth(admin.token));
    expect(after.body.data.history).toHaveLength(1);
    expect(after.body.data.history[0]).toMatchObject({ status: 'resolved', advertisementRemoved: true });
  });
});
