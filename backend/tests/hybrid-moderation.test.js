import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { destroyFromCloudinary } from '../src/config/cloudinary.js';
import config from '../src/config/env.js';
import Advertisement from '../src/models/Advertisement.js';
import Location from '../src/models/Location.js';
import PublicationSession from '../src/models/PublicationSession.js';
import User from '../src/models/User.js';
import {
  RULES_VERSION,
  VERDICTS,
  classifyAdvertisement,
  getModerationMode,
  normalizeText,
} from '../src/services/autoModeration.service.js';
import {
  api,
  auth,
  createApprovedLocation,
  createUser,
  createVerifiedSession,
  getCategoryId,
  postAdvertisement,
} from './helpers.js';

/**
 * ГИБРИДНАЯ МОДЕРАЦИЯ: SAFE / REVIEW / REJECT.
 * Временная MongoDB, Cloudinary — mock (tests/setup.js).
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const BLOCK = ['counterfeit', 'stolen goods', 'fake documents'];
const REVIEW_TERMS = ['crypto'];
const CLEAN_TEXT = { title: 'Fresh bread every morning', description: 'Bakery around the corner, open from 7 am' };
const ONE_TERM = { title: 'Counterfeit check service', description: 'We detect counterfeit banknotes for shops' };
const TWO_TERMS = { title: 'Counterfeit watches and stolen goods', description: 'Cheap, no questions asked' };

const DEFAULT_RULES = { ...config.moderation };
const destroyedIds = () => vi.mocked(destroyFromCloudinary).mock.calls.map(([id]) => id);
const counterOf = async (id) => (await Location.findById(id).lean()).activeAdvertisementsCount;
const reputationOf = async (id) => (await User.findById(id).lean()).reputationScore;
const detailedReasons = async (id) => (await Advertisement.findById(id).select('+autoModeration.reasons').lean()).autoModeration.reasons;

/** Доверенный автор: репутация и возраст аккаунта выше порогов. */
const createTrustedUser = async (overrides = {}) => {
  const u = await createUser({ reputationScore: 10, ...overrides });
  await User.collection.updateOne({ _id: u.user._id }, { $set: { createdAt: new Date(Date.now() - 60 * DAY_MS) } });
  return u;
};

const submit = async (token, publicationSessionId, text = CLEAN_TEXT, extra = {}) =>
  postAdvertisement(token, { publicationSessionId, categoryId: await getCategoryId(), type: 'virtual_paper', ...text, ...extra });

const publishHybrid = async (token, location, text = CLEAN_TEXT, extra = {}) => {
  const withContent = ['photo', 'graffiti'].includes(extra.type);
  const sessionId = await createVerifiedSession(token, location, { withContent });
  return { sessionId, res: await submit(token, sessionId, text, extra) };
};

const enableHybrid = () => {
  config.advertisements.moderationMode = 'hybrid';
  Object.assign(config.moderation, DEFAULT_RULES, { blocklist: BLOCK, reviewlist: REVIEW_TERMS });
};
const resetModeration = () => {
  config.advertisements.moderationMode = undefined;
  config.advertisements.requireApproval = true;
  Object.assign(config.moderation, DEFAULT_RULES);
};

// ─────────────────────────── Классификатор (чистая функция) ───────────────────────────
describe('classifyAdvertisement (pure rules)', () => {
  const rules = { ...DEFAULT_RULES, blocklist: BLOCK, reviewlist: REVIEW_TERMS };
  const trusted = { reputationScore: 10, accountAgeDays: 60, recentRejections: 0 };
  const run = (overrides = {}, author = trusted) =>
    classifyAdvertisement({ ...CLEAN_TEXT, type: 'virtual_paper', ...overrides, author }, rules);

  it('SAFE only when every condition holds', () => {
    expect(run()).toMatchObject({ verdict: VERDICTS.SAFE, reasons: [], rulesVersion: RULES_VERSION });
  });

  it.each([
    ['low reputation', { reputationScore: 2 }, 'LOW_REPUTATION'],
    ['new account', { accountAgeDays: 1 }, 'NEW_ACCOUNT'],
    ['recent human rejection', { recentRejections: 1 }, 'RECENT_REJECTIONS'],
  ])('%s → REVIEW', (_n, authorPatch, reason) => {
    const r = run({}, { ...trusted, ...authorPatch });
    expect(r.verdict).toBe(VERDICTS.REVIEW);
    expect(r.reasons).toContain(reason);
  });

  it.each(['photo', 'graffiti'])('%s is always REVIEW, even for a trusted author', (type) => {
    const r = run({ type });
    expect(r.verdict).toBe(VERDICTS.REVIEW);
    expect(r.reasons).toEqual(['IMAGE_CONTENT_NOT_ANALYZED']);
  });

  it('a single stop-word match is REVIEW, never REJECT', () => {
    const r = run(ONE_TERM);
    expect(r.verdict).toBe(VERDICTS.REVIEW);
    expect(r.reasons).toContain('BLOCKLIST_SINGLE_TERM');
  });

  it('the same stop-word repeated is still one distinct term → REVIEW', () => {
    expect(run({ title: 'counterfeit counterfeit counterfeit', description: 'COUNTERFEIT' }).verdict).toBe(VERDICTS.REVIEW);
  });

  it('two distinct stop-words → REJECT (also for photo and for untrusted authors)', () => {
    expect(run(TWO_TERMS)).toMatchObject({ verdict: VERDICTS.REJECT, reasons: ['BLOCKLIST_MULTIPLE_TERMS'] });
    expect(run({ ...TWO_TERMS, type: 'photo' }, { reputationScore: 0, accountAgeDays: 0, recentRejections: 3 }).verdict).toBe(VERDICTS.REJECT);
    expect(run(TWO_TERMS).matchedTerms.sort()).toEqual(['counterfeit', 'stolen goods']);
  });

  it('matches whole words/phrases only, after Unicode normalization', () => {
    expect(run({ title: 'Counterfeiters club', description: 'stolengoods' }).verdict).toBe(VERDICTS.SAFE);
    // Полноширинные символы и регистр нормализуются (NFKC)
    expect(run({ title: 'ＣＯＵＮＴＥＲＦＥＩＴ and STOLEN   GOODS', description: '' }).verdict).toBe(VERDICTS.REJECT);
    expect(normalizeText('Ёлка  ЁЖ')).toBe('елка еж');
  });

  it('links and review-list terms → REVIEW', () => {
    expect(run({ description: 'details at www.example.com' }).reasons).toContain('CONTAINS_LINK');
    expect(run({ description: 'pay in crypto' }).reasons).toContain('REVIEWLIST_TERM');
  });

  it('empty lists never REJECT', () => {
    const r = classifyAdvertisement({ ...TWO_TERMS, type: 'virtual_paper', author: trusted }, { ...DEFAULT_RULES, blocklist: [], reviewlist: [] });
    expect(r.verdict).toBe(VERDICTS.SAFE);
  });
});

describe('moderation mode selection', () => {
  afterEach(resetModeration);

  it('defaults to manual; derives auto from AD_REQUIRE_APPROVAL=false; explicit mode wins', () => {
    expect(getModerationMode()).toBe('manual');
    config.advertisements.requireApproval = false;
    expect(getModerationMode()).toBe('auto');
    config.advertisements.moderationMode = 'hybrid';
    expect(getModerationMode()).toBe('hybrid');
  });

  it('in manual mode the rules are not applied: everything goes to the queue', async () => {
    Object.assign(config.moderation, { blocklist: BLOCK });
    const admin = await createUser({ role: 'admin' });
    const location = await createApprovedLocation(admin.token);
    const author = await createTrustedUser();
    const { res } = await publishHybrid(author.token, location, TWO_TERMS);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: 'pending', moderationStatus: 'pending' });
    expect(res.body.data.autoModeration).toBeUndefined();
  });
});

// ─────────────────────────── Вердикты через полный цикл ───────────────────────────
describe('Hybrid mode: verdicts through the full publication flow', () => {
  let admin;
  let location;
  beforeEach(async () => {
    enableHybrid();
    admin = await createUser({ role: 'admin' });
    location = await createApprovedLocation(admin.token);
  });
  afterEach(resetModeration);

  it('SAFE: published immediately, slot reserved, public, reputation unchanged', async () => {
    const author = await createTrustedUser();
    const { sessionId, res } = await publishHybrid(author.token, location);
    expect(res.status).toBe(201);
    expect(res.body.message).toBe('Advertisement published');
    expect(res.body.data).toMatchObject({ status: 'active', moderationStatus: 'auto_approved' });
    expect(res.body.data.autoModeration).toMatchObject({ verdict: 'SAFE', reasons: [] });
    expect(res.body.data.expiresAt).not.toBeNull();
    expect(await counterOf(location._id)).toBe(1);
    expect(await reputationOf(author.user._id)).toBe(10);
    expect((await PublicationSession.findById(sessionId).lean()).status).toBe('consumed');

    const pub = await api().get(`/api/v1/advertisements/${res.body.data._id}`);
    expect(pub.status).toBe(200);
    expect(pub.body.data.autoModeration).toBeUndefined();
  });

  it('REVIEW: new author → pending with reasons; admin sees matched terms, author does not', async () => {
    const author = await createUser();
    const { res } = await publishHybrid(author.token, location, ONE_TERM);
    expect(res.status).toBe(201);
    expect(res.body.message).toBe('Advertisement submitted for moderation');
    expect(res.body.data).toMatchObject({ status: 'pending', moderationStatus: 'pending' });
    expect(res.body.data.autoModeration.verdict).toBe('REVIEW');
    // Автору — только общий код; подробные причины сохранены для администратора
    expect(res.body.data.autoModeration.reasons).toEqual(['CONTENT_REQUIRES_REVIEW']);
    expect(res.body.data.autoModeration.matchedTerms).toBeUndefined();
    expect((await detailedReasons(res.body.data._id))).toEqual(expect.arrayContaining(['BLOCKLIST_SINGLE_TERM', 'NEW_ACCOUNT', 'LOW_REPUTATION']));
    expect(await counterOf(location._id)).toBe(0);
    expect((await api().get(`/api/v1/advertisements/${res.body.data._id}`)).status).toBe(404);

    const own = await api().get(`/api/v1/advertisements/${res.body.data._id}`).set(auth(author.token));
    expect(own.body.data.autoModeration.matchedTerms).toBeUndefined();

    const queue = await api().get('/api/v1/admin/advertisements/pending').set(auth(admin.token));
    expect(queue.body.data[0].autoModeration).toMatchObject({ verdict: 'REVIEW', matchedTerms: ['counterfeit'] });

    // Ручное одобрение — как раньше (+1 репутации начисляет человек, не автомат)
    await api().patch(`/api/v1/admin/advertisements/${res.body.data._id}/approve`).set(auth(admin.token)).expect(200);
    expect(await reputationOf(author.user._id)).toBe(1);
    expect(await counterOf(location._id)).toBe(1);
  });

  it('REVIEW: photo from a trusted author always goes to manual review', async () => {
    const author = await createTrustedUser();
    const { res } = await publishHybrid(author.token, location, CLEAN_TEXT, { type: 'photo' });
    expect(res.body.data.status).toBe('pending');
    expect(res.body.data.autoModeration.reasons).toEqual(['CONTENT_REQUIRES_REVIEW']);
    expect(await detailedReasons(res.body.data._id)).toEqual(['IMAGE_CONTENT_NOT_ANALYZED']);
  });

  it('REVIEW: a recent human rejection removes SAFE eligibility; an automatic rejection does not', async () => {
    const author = await createTrustedUser();
    // Автоматический отказ не влияет на доверие
    await publishHybrid(author.token, location, TWO_TERMS);
    expect((await publishHybrid(author.token, location)).res.body.data.status).toBe('active');

    // Отклонение модератором — влияет
    const second = (await publishHybrid(author.token, location, { title: 'Garage sale on Sunday', description: 'Old furniture' })).res;
    await api().patch(`/api/v1/admin/advertisements/${second.body.data._id}/reject`).set(auth(admin.token)).send({ reason: 'Duplicate' }).expect(200);
    const third = (await publishHybrid(author.token, location)).res;
    expect(third.body.data.status).toBe('pending');
    expect(await detailedReasons(third.body.data._id)).toContain('RECENT_REJECTIONS');
  });

  it('REJECT: stored for audit, takes no slot, no images, reputation unchanged, session stays reusable', async () => {
    const author = await createTrustedUser();
    const { sessionId, res } = await publishHybrid(author.token, location, TWO_TERMS);
    expect(res.status).toBe(201);
    expect(res.body.message).toBe('Advertisement rejected by automatic moderation');
    const ad = res.body.data;
    expect(ad).toMatchObject({ status: 'rejected', moderationStatus: 'auto_rejected', expiresAt: null });
    expect(ad.autoModeration).toMatchObject({ verdict: 'REJECT', reasons: ['CONTENT_REJECTED'], publicationSession: sessionId });
    expect(ad.autoModeration.matchedTerms).toBeUndefined();
    expect(ad.moderation.reason).toBe('Rejected by automatic moderation');
    expect(await detailedReasons(ad._id)).toEqual(['BLOCKLIST_MULTIPLE_TERMS']);
    expect(ad.publicationSession).toBeUndefined();
    expect(ad.imageUrl).toBeUndefined();
    expect(ad.captureImage).toBeUndefined();
    expect(ad.publication).toMatchObject({ publicationSessionStatus: 'verified', remainingAttempts: 2 });

    expect(await counterOf(location._id)).toBe(0);
    expect(await reputationOf(author.user._id)).toBe(10);
    expect((await api().get(`/api/v1/advertisements/${ad._id}`)).status).toBe(404);
    const stored = await Advertisement.findById(ad._id).select('+autoModeration.matchedTerms').lean();
    expect(stored.autoModeration.matchedTerms.sort()).toEqual(['counterfeit', 'stolen goods']);

    const session = await PublicationSession.findById(sessionId).lean();
    expect(session).toMatchObject({ status: 'verified', autoRejectCount: 1 });
    expect(session.advertisement).toBeUndefined();

    const mine = await api().get('/api/v1/users/me/advertisements').set(auth(author.token));
    expect(mine.body.data.map((a) => a.status)).toEqual(['rejected']);
  });

  it('after a REJECT the same session publishes a corrected text without a new GPS check — exactly once', async () => {
    const author = await createTrustedUser();
    const { sessionId } = await publishHybrid(author.token, location, TWO_TERMS);
    const before = (await PublicationSession.findById(sessionId).lean()).captureAttempts;

    const fixed = await submit(author.token, sessionId, CLEAN_TEXT);
    expect(fixed.status).toBe(201);
    expect(fixed.body.data.status).toBe('active');
    const session = await PublicationSession.findById(sessionId).lean();
    expect(session).toMatchObject({ status: 'consumed', captureAttempts: before });
    expect(String(session.advertisement)).toBe(fixed.body.data._id);

    // Повторное использование потреблённой сессии невозможно
    const again = await submit(author.token, sessionId, { title: 'Another ad', description: 'Same session' });
    expect(again.status).toBe(422);
    expect(again.body.code).toBe('CAPTURE_NOT_VERIFIED');
    const rejectAfterConsume = await submit(author.token, sessionId, TWO_TERMS);
    expect(rejectAfterConsume.status).toBe(422);
    expect(await Advertisement.countDocuments({ status: { $ne: 'rejected' } })).toBe(1);
  });

  it('the last allowed REJECT closes the session and deletes its Cloudinary files; earlier ones keep them', async () => {
    const author = await createTrustedUser();
    const { sessionId, res: first } = await publishHybrid(author.token, location, TWO_TERMS, { type: 'photo' });
    const { captureImage, contentImage } = await PublicationSession.findById(sessionId).lean();
    expect(first.body.data.publication.remainingAttempts).toBe(2);

    expect((await submit(author.token, sessionId, TWO_TERMS, { type: 'photo' })).body.data.publication.remainingAttempts).toBe(1);
    expect(destroyedIds()).not.toContain(captureImage.publicId);
    expect(destroyedIds()).not.toContain(contentImage.publicId);

    const last = await submit(author.token, sessionId, TWO_TERMS, { type: 'photo' });
    expect(last.status).toBe(201);
    expect(last.body.data.publication).toMatchObject({ publicationSessionStatus: 'failed', remainingAttempts: 0 });
    expect(destroyedIds().filter((id) => id === captureImage.publicId)).toHaveLength(1);
    expect(destroyedIds().filter((id) => id === contentImage.publicId)).toHaveLength(1);
    expect((await PublicationSession.findById(sessionId).lean()).status).toBe('failed');

    const after = await submit(author.token, sessionId, CLEAN_TEXT);
    expect(after.status).toBe(422);
    // Ни одна отклонённая запись не ссылается на удалённые файлы
    const rejected = await Advertisement.find({ status: 'rejected' }).lean();
    expect(rejected).toHaveLength(3);
    for (const r of rejected) {
      expect(r.imagePublicId).toBeUndefined();
      expect(r.captureImage).toBeUndefined();
    }
  });

  it('REJECT is recorded even on a full location, without touching capacity; SAFE/REVIEW get 409 and keep the session', async () => {
    const author = await createTrustedUser();
    for (let i = 0; i < 20; i += 1) {
      expect((await publishHybrid(author.token, location, { title: `Clean ad ${i}`, description: 'ok' })).res.body.data.status).toBe('active');
    }
    expect(await counterOf(location._id)).toBe(20);

    const rejected = (await publishHybrid(author.token, location, TWO_TERMS)).res;
    expect(rejected.status).toBe(201);
    expect(rejected.body.data.status).toBe('rejected');
    expect(await counterOf(location._id)).toBe(20);

    const { sessionId, res: safe } = await publishHybrid(author.token, location);
    expect(safe.status).toBe(409);
    expect(safe.body.code).toBe('LOCATION_FULL');
    expect((await PublicationSession.findById(sessionId).lean()).status).toBe('verified');

    const newcomer = await createUser();
    const review = (await publishHybrid(newcomer.token, location)).res;
    expect(review.status).toBe(409);
    expect(await Advertisement.countDocuments({ location: location._id, status: 'active' })).toBe(20);
  });
});

// ─────────────────────────── Редактирование ───────────────────────────
describe('Hybrid mode: editing re-runs automatic moderation', () => {
  let admin;
  let location;
  beforeEach(async () => {
    enableHybrid();
    admin = await createUser({ role: 'admin' });
    location = await createApprovedLocation(admin.token);
  });
  afterEach(resetModeration);

  const edit = (token, id, body) => api().patch(`/api/v1/advertisements/${id}`).set(auth(token)).send(body);

  it('a SAFE edit of an active advertisement is applied and re-audited', async () => {
    const author = await createTrustedUser();
    const ad = (await publishHybrid(author.token, location)).res.body.data;
    const res = await edit(author.token, ad._id, { title: 'Fresh bread and pastries' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ title: 'Fresh bread and pastries', status: 'active' });
    expect(res.body.data.autoModeration.verdict).toBe('SAFE');
    expect(new Date(res.body.data.autoModeration.checkedAt) >= new Date(ad.autoModeration.checkedAt)).toBe(true);
    expect(await counterOf(location._id)).toBe(1);
  });

  it.each([
    ['one stop-word (REVIEW)', { description: 'Now also counterfeit detection' }, 'REVIEW'],
    ['two stop-words (REJECT)', { title: 'Counterfeit bags', description: 'and stolen goods' }, 'REJECT'],
    ['a link (REVIEW)', { description: 'Order at www.example.com' }, 'REVIEW'],
  ])('a non-SAFE edit (%s) is refused and the active version stays unchanged', async (_n, body, verdict) => {
    const author = await createTrustedUser();
    const ad = (await publishHybrid(author.token, location)).res.body.data;
    const res = await edit(author.token, ad._id, body);
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('EDIT_NOT_AUTO_APPROVED');
    expect(res.body.errors.verdict).toBe(verdict);
    expect(res.body.errors.matchedTerms).toBeUndefined();

    const stored = await Advertisement.findById(ad._id).lean();
    expect(stored).toMatchObject({ title: ad.title, description: ad.description, status: 'active' });
    expect(stored.autoModeration.verdict).toBe('SAFE');
    expect(await counterOf(location._id)).toBe(1);
    expect((await api().get(`/api/v1/advertisements/${ad._id}`)).body.data.title).toBe(ad.title);
  });

  it('an untrusted author cannot edit an active (manually approved) advertisement', async () => {
    const author = await createUser();
    const ad = (await publishHybrid(author.token, location)).res.body.data;
    await api().patch(`/api/v1/admin/advertisements/${ad._id}/approve`).set(auth(admin.token)).expect(200);
    const res = await edit(author.token, ad._id, { title: 'Totally harmless title' });
    expect(res.status).toBe(422);
    expect(res.body.errors.reasons).toEqual(['CONTENT_REQUIRES_REVIEW']);
    expect((await Advertisement.findById(ad._id).lean()).title).toBe(ad.title);
  });

  it('editing a pending advertisement is allowed and refreshes the audit for the moderator', async () => {
    const author = await createUser();
    const ad = (await publishHybrid(author.token, location)).res.body.data;
    const res = await edit(author.token, ad._id, { description: 'Now with counterfeit detection' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('pending');
    const queue = await api().get('/api/v1/admin/advertisements/pending').set(auth(admin.token));
    expect(queue.body.data[0].autoModeration.reasons).toContain('BLOCKLIST_SINGLE_TERM');
    expect(queue.body.data[0].autoModeration.matchedTerms).toEqual(['counterfeit']);
  });

  it('an admin editing someone else’s advertisement acts as moderator (no automatic check)', async () => {
    const author = await createTrustedUser();
    const ad = (await publishHybrid(author.token, location)).res.body.data;
    const res = await edit(admin.token, ad._id, { description: 'Edited by moderator: counterfeit warning' });
    expect(res.status).toBe(200);
    expect(res.body.data.description).toMatch(/moderator/);
  });

  it('auto-rejected advertisements cannot be edited', async () => {
    const author = await createTrustedUser();
    const ad = (await publishHybrid(author.token, location, TWO_TERMS)).res.body.data;
    expect((await edit(author.token, ad._id, CLEAN_TEXT)).status).toBe(409);
  });
});

// ─────────────────────────── Повторные и конкурентные запросы ───────────────────────────
describe('Hybrid mode: repeated and concurrent requests', () => {
  let admin;
  let location;
  beforeEach(async () => {
    enableHybrid();
    admin = await createUser({ role: 'admin' });
    location = await createApprovedLocation(admin.token);
  });
  afterEach(resetModeration);

  it('30 concurrent SAFE publications → exactly 20 active, 10 LOCATION_FULL', async () => {
    const categoryId = await getCategoryId();
    const prepared = [];
    for (let i = 0; i < 30; i += 1) {
      const u = await createTrustedUser();
      prepared.push({ token: u.token, sessionId: await createVerifiedSession(u.token, location) });
    }
    const res = await Promise.all(
      prepared.map(({ token, sessionId }, i) =>
        postAdvertisement(token, { publicationSessionId: sessionId, categoryId, type: 'virtual_paper', title: `Concurrent ${i}`, description: 'ok' })
      )
    );
    expect(res.filter((r) => r.status === 201)).toHaveLength(20);
    expect(res.filter((r) => r.status === 409 && r.body.code === 'LOCATION_FULL')).toHaveLength(10);
    expect(await counterOf(location._id)).toBe(20);
    expect(await Advertisement.countDocuments({ location: location._id, status: 'active' })).toBe(20);
  });

  it('mixed concurrent SAFE / REVIEW / REJECT keep the capacity invariant; REJECT never takes a slot', async () => {
    const categoryId = await getCategoryId();
    const jobs = [];
    for (let i = 0; i < 24; i += 1) {
      const u = await createTrustedUser();
      jobs.push({ kind: 'SAFE', token: u.token, sessionId: await createVerifiedSession(u.token, location), text: { title: `Safe ${i}`, description: 'ok' } });
    }
    for (let i = 0; i < 6; i += 1) {
      const u = await createTrustedUser();
      jobs.push({ kind: 'REJECT', token: u.token, sessionId: await createVerifiedSession(u.token, location), text: TWO_TERMS });
    }
    for (let i = 0; i < 6; i += 1) {
      const u = await createUser();
      jobs.push({ kind: 'REVIEW', token: u.token, sessionId: await createVerifiedSession(u.token, location), text: { title: `Review ${i}`, description: 'ok' } });
    }
    const res = await Promise.all(
      jobs.map((j) => postAdvertisement(j.token, { publicationSessionId: j.sessionId, categoryId, type: 'virtual_paper', ...j.text }))
    );
    const byKind = (kind) => res.filter((_, i) => jobs[i].kind === kind);
    expect(byKind('SAFE').filter((r) => r.status === 201)).toHaveLength(20);
    expect(byKind('REJECT').every((r) => r.status === 201 && r.body.data.status === 'rejected')).toBe(true);
    expect(byKind('REVIEW').every((r) => [201, 409].includes(r.status))).toBe(true);

    expect(await counterOf(location._id)).toBe(20);
    expect(await Advertisement.countDocuments({ location: location._id, status: 'active' })).toBe(20);
    expect(await Advertisement.countDocuments({ location: location._id, status: 'rejected' })).toBe(6);
  });

  it('one session hit concurrently by a clean and several rejected submissions yields at most one accepted advertisement', async () => {
    const author = await createTrustedUser();
    const sessionId = await createVerifiedSession(author.token, location);
    const res = await Promise.all([
      submit(author.token, sessionId, CLEAN_TEXT),
      submit(author.token, sessionId, CLEAN_TEXT),
      submit(author.token, sessionId, TWO_TERMS),
      submit(author.token, sessionId, TWO_TERMS),
    ]);
    const accepted = res.filter((r) => r.status === 201 && r.body.data.status !== 'rejected');
    expect(accepted).toHaveLength(1);
    expect(res.every((r) => [201, 409, 422].includes(r.status))).toBe(true);

    const session = await PublicationSession.findById(sessionId).lean();
    expect(session.status).toBe('consumed');
    expect(String(session.advertisement)).toBe(accepted[0].body.data._id);
    expect(await Advertisement.countDocuments({ publicationSession: sessionId })).toBe(1);
    expect(await counterOf(location._id)).toBe(1);
  });

  it('concurrent REJECTs on one session never exceed the per-session limit and delete files exactly once', async () => {
    const author = await createTrustedUser();
    const sessionId = await createVerifiedSession(author.token, location, { withContent: true });
    const { captureImage } = await PublicationSession.findById(sessionId).lean();
    const res = await Promise.all(Array.from({ length: 6 }, () => submit(author.token, sessionId, TWO_TERMS, { type: 'photo' })));

    const recorded = res.filter((r) => r.status === 201);
    expect(recorded).toHaveLength(config.moderation.maxAutoRejectionsPerSession);
    expect(res.filter((r) => r.status !== 201).every((r) => [409, 422].includes(r.status))).toBe(true);
    const session = await PublicationSession.findById(sessionId).lean();
    expect(session).toMatchObject({ status: 'failed', autoRejectCount: 3 });
    expect(await Advertisement.countDocuments({ 'autoModeration.publicationSession': sessionId })).toBe(3);
    expect(destroyedIds().filter((id) => id === captureImage.publicId)).toHaveLength(1);
  });
});
