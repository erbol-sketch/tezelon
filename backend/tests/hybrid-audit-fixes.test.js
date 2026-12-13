import mongoose from 'mongoose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import config from '../src/config/env.js';
import Advertisement from '../src/models/Advertisement.js';
import User from '../src/models/User.js';
import { VERDICTS, classifyAdvertisement, findTerms, normalizeText } from '../src/services/autoModeration.service.js';
import { api, auth, createApprovedLocation, createUser, createVerifiedSession, getCategoryId, postAdvertisement } from './helpers.js';

/**
 * Исправления по аудиту гибридной модерации:
 *  #1 HIGH   — гонка одновременных правок (оптимистическая блокировка, 409 EDIT_CONFLICT);
 *  #2 MEDIUM — вложенные стоп-слова не считаются двумя нарушениями;
 *  #3 MEDIUM — усиленное обнаружение ссылок и контактов (сомнительное → REVIEW);
 *  #5 MEDIUM — автору только общий код причины, подробности — администратору;
 *  #8 LOW    — неизвестное значение recentRejections → REVIEW, не SAFE.
 * Временная MongoDB, Cloudinary — mock (tests/setup.js).
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_RULES = { ...config.moderation };
const TRUSTED = Object.freeze({ reputationScore: 10, accountAgeDays: 60, recentRejections: 0 });
const CLEAN_TEXT = { title: 'Fresh bread every morning', description: 'Bakery around the corner, open from 7 am' };

const classify = (text, rules = {}, author = TRUSTED, type = 'virtual_paper') =>
  classifyAdvertisement({ ...text, type, author }, { ...DEFAULT_RULES, blocklist: [], reviewlist: [], ...rules });

const createTrustedUser = async () => {
  const u = await createUser({ reputationScore: 10 });
  await User.collection.updateOne({ _id: u.user._id }, { $set: { createdAt: new Date(Date.now() - 60 * DAY_MS) } });
  return u;
};

const enableHybrid = (rules) => {
  config.advertisements.moderationMode = 'hybrid';
  Object.assign(config.moderation, DEFAULT_RULES, rules);
};
const resetModeration = () => {
  config.advertisements.moderationMode = undefined;
  config.advertisements.requireApproval = true;
  Object.assign(config.moderation, DEFAULT_RULES);
};

const publish = async (token, location, text = CLEAN_TEXT) => {
  const sessionId = await createVerifiedSession(token, location);
  return postAdvertisement(token, { publicationSessionId: sessionId, categoryId: await getCategoryId(), type: 'virtual_paper', ...text });
};
const edit = (token, id, body) => api().patch(`/api/v1/advertisements/${id}`).set(auth(token)).send(body);
const stored = (id) => Advertisement.findById(id).select('+autoModeration.reasons +autoModeration.matchedTerms').lean();

// ─────────────────────────── #2 Вложенные стоп-слова ───────────────────────────
describe('#2 nested stop-words are one violation, not two', () => {
  const NESTED = { blocklist: ['stolen', 'stolen goods', 'counterfeit'] };

  it('a single phrase covering a nested term is one match → REVIEW, not REJECT', () => {
    const r = classify({ title: 'Buy stolen goods here', description: '' }, NESTED);
    expect(r.verdict).toBe(VERDICTS.REVIEW);
    expect(r.reasons).toContain('BLOCKLIST_SINGLE_TERM');
    expect(r.matchedTerms).toEqual(['stolen goods']);
  });

  it('the order of terms in the list does not matter', () => {
    const r = classify({ title: 'Buy stolen goods here', description: '' }, { blocklist: ['stolen goods', 'stolen'] });
    expect(r.verdict).toBe(VERDICTS.REVIEW);
    expect(findTerms(normalizeText('Buy STOLEN goods'), ['stolen', 'stolen goods'])).toEqual(['stolen goods']);
  });

  it('partially overlapping phrases share text → one match', () => {
    const r = classify({ title: 'stolen goods sale', description: '' }, { blocklist: ['stolen goods', 'goods sale'] });
    expect(r.verdict).toBe(VERDICTS.REVIEW);
  });

  it('two genuinely separate violations still REJECT', () => {
    expect(classify({ title: 'stolen goods and counterfeit bags', description: '' }, NESTED).verdict).toBe(VERDICTS.REJECT);
    // Короткий термин отдельно от длинной фразы — самостоятельное совпадение
    const r = classify({ title: 'stolen goods', description: 'also a stolen bike' }, NESTED);
    expect(r.verdict).toBe(VERDICTS.REJECT);
    expect(r.matchedTerms.sort()).toEqual(['stolen', 'stolen goods']);
  });

  it('through the API: one nested phrase goes to the review queue and keeps the session', async () => {
    enableHybrid(NESTED);
    try {
      const admin = await createUser({ role: 'admin' });
      const location = await createApprovedLocation(admin.token);
      const author = await createTrustedUser();
      const res = await publish(author.token, location, { title: 'We do not buy stolen goods', description: 'Honest pawn shop' });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ status: 'pending', moderationStatus: 'pending' });
      expect(res.body.data.autoModeration.verdict).toBe('REVIEW');
    } finally {
      resetModeration();
    }
  });
});

// ─────────────────────────── #3 Ссылки и контакты ───────────────────────────
describe('#3 links and contacts send the advertisement to REVIEW', () => {
  it.each([
    ['short link', 'more at bit.ly/abc123', 'CONTAINS_LINK'],
    ['.co domain', 'visit example.co', 'CONTAINS_LINK'],
    ['.kz domain', 'order at shop.kz', 'CONTAINS_LINK'],
    ['.shop domain', 'best.shop', 'CONTAINS_LINK'],
    ['cyrillic domain', 'заходите на магазин.рф', 'CONTAINS_LINK'],
    ['single-letter domain', 'follow us on x.com', 'CONTAINS_LINK'],
    ['bracketed dot', 'example[.]com', 'CONTAINS_LINK'],
    ['bracketed dot word', 'example(dot)com', 'CONTAINS_LINK'],
    ['spelled dot', 'example dot com', 'CONTAINS_LINK'],
    ['spaced dot', 'example . com', 'CONTAINS_LINK'],
    ['russian spelled dot', 'пример точка ру и пример точка рф', 'CONTAINS_LINK'],
    ['explicit url', 'https://example.org/page', 'CONTAINS_LINK'],
    ['email', 'write to seller@gmail.com', 'CONTAINS_LINK'],
    ['messenger handle', 'telegram: @cheap_deals', 'CONTAINS_CONTACT'],
    ['bare handle', 'DM @cheap_deals', 'CONTAINS_CONTACT'],
    ['international phone', 'call +998 90 123 45 67', 'CONTAINS_CONTACT'],
    ['local phone', 'call 90-123-45-67', 'CONTAINS_CONTACT'],
    ['messenger name', 'пишите в телеграм', 'CONTAINS_CONTACT'],
    ['whatsapp', 'whatsapp only', 'CONTAINS_CONTACT'],
  ])('%s → REVIEW', (_n, description, reason) => {
    const r = classify({ title: 'Nice offer', description });
    expect(r.verdict).toBe(VERDICTS.REVIEW);
    expect(r.reasons).toContain(reason);
  });

  it.each([
    ['plain text', CLEAN_TEXT.description],
    ['price with spaces', 'Price 1 500 000 sum, discount 10%'],
    ['working hours and date', 'Open 9:00-18:00, until 31.12.2026'],
    ['russian abbreviations', 'т.е. скидка, и т.д., г. Ташкент, ул. Навои 5, г.ташкент'],
    ['decimals', 'Only 2.50 per kg, v2.0 recipe'],
    ['russian word «точка»', 'Точка продаж у метро'],
  ])('%s stays SAFE (no false positive)', (_n, description) => {
    expect(classify({ title: 'Nice offer', description }).verdict).toBe(VERDICTS.SAFE);
  });
});

// ─────────────────────────── #8 recentRejections ───────────────────────────
describe('#8 unknown recentRejections never yields SAFE', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['NaN', Number.NaN],
    ['string "0"', '0'],
    ['negative', -1],
    ['positive', 2],
  ])('%s → REVIEW', (_n, recentRejections) => {
    const r = classify(CLEAN_TEXT, {}, { ...TRUSTED, recentRejections });
    expect(r.verdict).toBe(VERDICTS.REVIEW);
    expect(r.reasons).toContain('RECENT_REJECTIONS');
  });

  it('only an explicit 0 allows SAFE', () => {
    expect(classify(CLEAN_TEXT, {}, TRUSTED).verdict).toBe(VERDICTS.SAFE);
  });

  it('missing author signals → REVIEW, no crash', () => {
    const r = classifyAdvertisement({ ...CLEAN_TEXT, type: 'virtual_paper' }, { ...DEFAULT_RULES, blocklist: [], reviewlist: [] });
    expect(r.verdict).toBe(VERDICTS.REVIEW);
    expect(r.reasons).toEqual(expect.arrayContaining(['LOW_REPUTATION', 'NEW_ACCOUNT', 'RECENT_REJECTIONS']));
  });
});

// ─────────────────────────── API: #1 и #5 ───────────────────────────
describe('Hybrid API fixes', () => {
  let admin;
  let location;
  beforeEach(async () => {
    enableHybrid({ blocklist: ['counterfeit', 'stolen goods', 'fake documents'], reviewlist: ['crypto'] });
    admin = await createUser({ role: 'admin' });
    location = await createApprovedLocation(admin.token);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    resetModeration();
  });

  // ── #1 Оптимистическая блокировка ──
  describe('#1 concurrent edits cannot combine into an unchecked text', () => {
    it('a change made while the edit is being classified → 409 EDIT_CONFLICT, nothing saved', async () => {
      const author = await createTrustedUser();
      const ad = (await publish(author.token, location)).body.data;

      // Пока классификатор считает сигналы автора, другая правка меняет описание
      const original = Advertisement.countDocuments.bind(Advertisement);
      vi.spyOn(Advertisement, 'countDocuments').mockImplementationOnce(async (...args) => {
        await Advertisement.collection.updateOne({ _id: new mongoose.Types.ObjectId(ad._id) }, { $set: { description: 'goods are sold here' } });
        return original(...args);
      });

      const res = await edit(author.token, ad._id, { title: 'Bike shop selling stolen' });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('EDIT_CONFLICT');

      const doc = await stored(ad._id);
      expect(doc.title).toBe(ad.title); // заголовок не изменён
      expect(doc.description).toBe('goods are sold here');
      expect(doc.status).toBe('active');
      expect(normalizeText(`${doc.title} ${doc.description}`)).not.toContain('stolen goods');
    });

    it('two simultaneous SAFE edits never publish a combined text with a stop phrase', async () => {
      const author = await createTrustedUser();
      for (let round = 0; round < 5; round += 1) {
        const ad = (await publish(author.token, location, { title: `Garage sale ${round}`, description: 'Old furniture' })).body.data;
        const [a, b] = await Promise.all([
          edit(author.token, ad._id, { title: 'Bike shop selling stolen' }),
          edit(author.token, ad._id, { description: 'goods are not sold here' }),
        ]);
        // Каждая правка либо применена, либо отклонена (409 гонка / 422 проверка с уже новым соседним полем)
        for (const r of [a, b]) expect([200, 409, 422]).toContain(r.status);
        expect([a, b].some((r) => r.status === 200)).toBe(true);

        const doc = await stored(ad._id);
        expect(doc.status).toBe('active');
        expect(normalizeText(`${doc.title} ${doc.description}`)).not.toContain('stolen goods');
      }
    });

    it('a sequential second edit is re-checked against the saved first one', async () => {
      const author = await createTrustedUser();
      const ad = (await publish(author.token, location)).body.data;
      expect((await edit(author.token, ad._id, { title: 'Bike shop selling stolen' })).status).toBe(200);
      const second = await edit(author.token, ad._id, { description: 'goods are not sold here' });
      expect(second.status).toBe(422);
      expect(second.body.code).toBe('EDIT_NOT_AUTO_APPROVED');
      expect((await stored(ad._id)).description).toBe(CLEAN_TEXT.description);
    });

    it('manual mode is unaffected: no lock, plain edits work as before', async () => {
      resetModeration();
      const author = await createUser();
      const ad = (await publish(author.token, location)).body.data;
      const [a, b] = await Promise.all([edit(author.token, ad._id, { title: 'New title one' }), edit(author.token, ad._id, { description: 'New description' })]);
      expect([a.status, b.status]).toEqual([200, 200]);
    });
  });

  // ── #5 Общий код причины для автора ──
  describe('#5 the author sees only a generic reason; admins see details', () => {
    const assertGeneric = (autoModeration, code) => {
      expect(autoModeration.reasons).toEqual(code ? [code] : []);
      expect(autoModeration.matchedTerms).toBeUndefined();
    };

    it('create, own view, own list and PATCH responses carry no rule details', async () => {
      const author = await createUser();
      const res = await publish(author.token, location, { title: 'Counterfeit check service', description: 'pay in crypto' });
      assertGeneric(res.body.data.autoModeration, 'CONTENT_REQUIRES_REVIEW');
      const id = res.body.data._id;

      const own = await api().get(`/api/v1/advertisements/${id}`).set(auth(author.token));
      expect(own.body.data.autoModeration.verdict).toBe('REVIEW');
      expect(own.body.data.autoModeration.reasons).toBeUndefined();
      expect(own.body.data.autoModeration.matchedTerms).toBeUndefined();

      const mine = await api().get('/api/v1/users/me/advertisements').set(auth(author.token));
      expect(mine.body.data[0].autoModeration.reasons).toBeUndefined();
      expect(mine.body.data[0].autoModeration.matchedTerms).toBeUndefined();

      const patched = await edit(author.token, id, { description: 'now with discounts, pay in crypto' });
      expect(patched.status).toBe(200);
      assertGeneric(patched.body.data.autoModeration, 'CONTENT_REQUIRES_REVIEW');
      expect(JSON.stringify(patched.body)).not.toMatch(/BLOCKLIST|REVIEWLIST|matchedTerms/);
    });

    it('probing via PATCH gives identical answers for stop-words and harmless words (no oracle)', async () => {
      const author = await createUser();
      const id = (await publish(author.token, location)).body.data._id;
      const strip = (body) => ({ ...body.data.autoModeration, checkedAt: undefined });
      const answers = [];
      for (const word of ['counterfeit', 'bicycle', 'stolen goods', 'lamp', 'crypto']) {
        answers.push(strip((await edit(author.token, id, { description: `I sell ${word}` })).body));
      }
      for (const a of answers) expect(a).toEqual(answers[0]);
    });

    it('a refused edit of an active advertisement returns only the generic code', async () => {
      const author = await createTrustedUser();
      const ad = (await publish(author.token, location)).body.data;
      for (const [body, code] of [
        [{ description: 'Now also counterfeit detection' }, 'CONTENT_REQUIRES_REVIEW'],
        [{ description: 'Order at www.example.com' }, 'CONTENT_REQUIRES_REVIEW'],
        [{ title: 'Counterfeit bags', description: 'and stolen goods' }, 'CONTENT_REJECTED'],
      ]) {
        const res = await edit(author.token, ad._id, body);
        expect(res.status).toBe(422);
        expect(res.body.errors.reasons).toEqual([code]);
        expect(JSON.stringify(res.body)).not.toMatch(/BLOCKLIST|CONTAINS_LINK|counterfeit/i);
      }
    });

    it('an auto-rejected record shows the author a generic reason; the admin sees the details', async () => {
      const author = await createTrustedUser();
      const res = await publish(author.token, location, { title: 'Counterfeit watches and stolen goods', description: 'Cheap' });
      assertGeneric(res.body.data.autoModeration, 'CONTENT_REJECTED');
      expect(res.body.data.moderation.reason).toBe('Rejected by automatic moderation');

      const own = await api().get(`/api/v1/advertisements/${res.body.data._id}`).set(auth(author.token));
      expect(JSON.stringify(own.body)).not.toMatch(/BLOCKLIST|matchedTerms/);
      expect(own.body.data.autoModeration.reasons).toBeUndefined();

      const asAdmin = await api().get(`/api/v1/advertisements/${res.body.data._id}`).set(auth(admin.token));
      expect(asAdmin.body.data.autoModeration.reasons).toEqual(['BLOCKLIST_MULTIPLE_TERMS']);
      expect((await stored(res.body.data._id)).autoModeration.matchedTerms.sort()).toEqual(['counterfeit', 'stolen goods']);
    });

    it('the admin review queue still shows detailed reasons and matched terms', async () => {
      const author = await createUser();
      await publish(author.token, location, { title: 'Counterfeit check service', description: 'details at shop.kz' });
      const queue = await api().get('/api/v1/admin/advertisements/pending').set(auth(admin.token));
      expect(queue.body.data[0].autoModeration.reasons).toEqual(
        expect.arrayContaining(['BLOCKLIST_SINGLE_TERM', 'CONTAINS_LINK', 'NEW_ACCOUNT', 'LOW_REPUTATION'])
      );
      expect(queue.body.data[0].autoModeration.matchedTerms).toEqual(['counterfeit']);
    });
  });
});
