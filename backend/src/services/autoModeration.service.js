import config from '../config/env.js';
import Advertisement from '../models/Advertisement.js';

/**
 * АВТОМАТИЧЕСКАЯ (ГИБРИДНАЯ) МОДЕРАЦИЯ
 *
 * Вердикты:
 *  SAFE   — объявление публикуется сразу (место резервируется как в авто-режиме);
 *  REVIEW — ручная проверка администратором (обычный pending);
 *  REJECT — автоматический отказ (запись сохраняется для аудита).
 *
 * Принципы:
 *  - SAFE только для virtual_paper и только при выполнении ВСЕХ условий доверия
 *    к автору и отсутствии сомнительных признаков в тексте;
 *  - REJECT только при однозначном нарушении: не менее
 *    AUTO_MODERATION_REJECT_MIN_TERMS (≥ 2) разных терминов из MODERATION_BLOCKLIST.
 *    Одно совпадение — это REVIEW, а не REJECT;
 *  - всё сомнительное — REVIEW;
 *  - изображения не анализируются, поэтому photo/graffiti — всегда REVIEW;
 *  - вердикты не меняют reputationScore;
 *  - автору возвращается только общий код причины (CONTENT_REQUIRES_REVIEW /
 *    CONTENT_REJECTED), подробные причины и совпавшие термины — только администратору.
 *
 * classifyAdvertisement — чистая функция (легко тестировать и расширять,
 * например внешним сервисом модерации: при его ошибке/таймауте — REVIEW, не SAFE).
 */

export const VERDICTS = Object.freeze({ SAFE: 'SAFE', REVIEW: 'REVIEW', REJECT: 'REJECT' });
export const RULES_VERSION = 'hybrid-rules-v1';
const DAY_MS = 24 * 60 * 60 * 1000;
const TYPES_ELIGIBLE_FOR_SAFE = ['virtual_paper'];

/** Действующий режим: явный MODERATION_MODE, иначе — из AD_REQUIRE_APPROVAL. */
export const getModerationMode = () =>
  config.advertisements.moderationMode || (config.advertisements.requireApproval ? 'manual' : 'auto');

/** Нормализация текста: Unicode NFKC, нижний регистр, ё → е, единичные пробелы. */
export const normalizeText = (value = '') =>
  String(value).normalize('NFKC').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const regexCache = new Map();
/** Совпадение только целым словом/фразой: «ass» не найдётся внутри «class». */
const termRegex = (term) => {
  if (!regexCache.has(term)) {
    regexCache.set(term, new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(term)}(?![\\p{L}\\p{N}])`, 'gu'));
  }
  return regexCache.get(term);
};

/**
 * Возвращает разные термины из списка, найденные в тексте.
 * Вхождения не должны перекрываться: более длинные термины проверяются первыми,
 * и фрагмент текста, уже занятый одним термином, не засчитывается другому.
 * Поэтому «stolen goods» при списке [stolen, stolen goods] — одно совпадение,
 * а не два разных нарушения.
 */
export const findTerms = (normalizedText, terms = []) => {
  const unique = [...new Set(terms.map(normalizeText).filter(Boolean))].sort((a, b) => b.length - a.length);
  const taken = []; // занятые фрагменты [start, end)
  const found = [];
  for (const term of unique) {
    let counted = false;
    for (const m of normalizedText.matchAll(termRegex(term))) {
      const start = m.index;
      const end = start + m[0].length;
      if (taken.some(([s, e]) => start < e && s < end)) continue;
      taken.push([start, end]);
      counted = true;
    }
    if (counted) found.push(term);
  }
  return found;
};

/*
 * Ссылки и контакты. Цель — не пропустить, а не точно распознать:
 * любой сомнительный фрагмент отправляет объявление в REVIEW (ложное
 * срабатывание стоит модератору одной проверки, пропуск — публикации).
 */
const OBFUSCATED_TLD = '(?:com|net|org|ru|рф|uz|kz|io|me|co|info|shop|online|site)(?![\\p{L}\\p{N}])';
const LINK_PATTERNS = [
  /(?:https?:\/\/|www\.)/u, // явная ссылка
  /[\p{L}\p{N}-]+\.(?:[a-z]{2,}|рф|рус)/u, // любой домен: bit.ly, shop.kz, магазин.рф, почта@site.com
  /[[(]\s*(?:\.|dot|точка)\s*[\])]/u, // example[.]com, example(dot)com
  new RegExp(`(?:\\s\\.\\s*|\\s*\\.\\s|\\s(?:dot|точка)\\s+)${OBFUSCATED_TLD}`, 'u'), // example . com, example dot com
];
const CONTACT_PATTERNS = [
  /(?<![\p{L}\p{N}_])@[\p{L}\p{N}_]{3,}/u, // @handle в мессенджерах
  /(?:\+?\d[\s\-().]{0,2}){9,}/u, // телефон: 9+ цифр с разделителями
  /(?<![\p{L}\p{N}])(?:telegram|whatsapp|viber|instagram|телеграм|ватсап|вотсап|вайбер|инстаграм)/u,
];
const matchesAny = (patterns, text) => patterns.some((re) => re.test(text));

/** Общий код причины для автора: правила модерации не раскрываются. */
export const AUTHOR_REASON_CODES = Object.freeze({
  [VERDICTS.REVIEW]: 'CONTENT_REQUIRES_REVIEW',
  [VERDICTS.REJECT]: 'CONTENT_REJECTED',
});
export const toAuthorReasons = (verdict) => (AUTHOR_REASON_CODES[verdict] ? [AUTHOR_REASON_CODES[verdict]] : []);

/**
 * Чистая классификация.
 * @param {{title, description, type, author: {reputationScore, accountAgeDays, recentRejections}}} input
 * @param {object} rules — config.moderation
 */
export const classifyAdvertisement = ({ title, description, type, author = {} }, rules = config.moderation) => {
  const text = normalizeText(`${title || ''} ${description || ''}`);
  const blockHits = findTerms(text, rules.blocklist);

  if (blockHits.length >= rules.rejectMinDistinctTerms) {
    return { verdict: VERDICTS.REJECT, reasons: ['BLOCKLIST_MULTIPLE_TERMS'], matchedTerms: blockHits, rulesVersion: RULES_VERSION };
  }

  const reasons = [];
  const reviewHits = findTerms(text, rules.reviewlist);
  if (blockHits.length) reasons.push('BLOCKLIST_SINGLE_TERM');
  if (reviewHits.length) reasons.push('REVIEWLIST_TERM');
  if (matchesAny(LINK_PATTERNS, text)) reasons.push('CONTAINS_LINK');
  if (matchesAny(CONTACT_PATTERNS, text)) reasons.push('CONTAINS_CONTACT');
  if (!TYPES_ELIGIBLE_FOR_SAFE.includes(type)) reasons.push('IMAGE_CONTENT_NOT_ANALYZED');
  if (!(author.reputationScore >= rules.minReputation)) reasons.push('LOW_REPUTATION');
  if (!(author.accountAgeDays >= rules.minAccountAgeDays)) reasons.push('NEW_ACCOUNT');
  // Только достоверный ноль допускает SAFE: undefined, null, NaN, строка — REVIEW
  if (author.recentRejections !== 0) reasons.push('RECENT_REJECTIONS');

  return {
    verdict: reasons.length ? VERDICTS.REVIEW : VERDICTS.SAFE,
    reasons,
    matchedTerms: [...blockHits, ...reviewHits],
    rulesVersion: RULES_VERSION,
  };
};

/**
 * Сигналы доверия к автору. Недавние отклонения считаются только
 * подтверждённые человеком (moderationStatus = rejected): ложный
 * автоматический отказ не должен понижать доверие к автору.
 */
export const getAuthorSignals = async (user, now = new Date()) => {
  const since = new Date(now.getTime() - config.moderation.rejectionLookbackDays * DAY_MS);
  const recentRejections = await Advertisement.countDocuments({
    user: user._id,
    status: 'rejected',
    moderationStatus: 'rejected',
    'moderation.reviewedAt': { $gte: since },
  });
  return {
    reputationScore: user.reputationScore ?? 0,
    accountAgeDays: user.createdAt ? (now.getTime() - new Date(user.createdAt).getTime()) / DAY_MS : 0,
    recentRejections,
  };
};

/** Полная оценка объявления: сигналы автора + чистая классификация. */
export const evaluateAdvertisement = async ({ user, title, description, type }) => {
  const now = new Date();
  const author = await getAuthorSignals(user, now);
  return { ...classifyAdvertisement({ title, description, type, author }), checkedAt: now };
};

/** Запись аудита для поля Advertisement.autoModeration. */
export const toAuditRecord = (evaluation, publicationSessionId) => ({
  verdict: evaluation.verdict,
  reasons: evaluation.reasons,
  matchedTerms: evaluation.matchedTerms,
  rulesVersion: evaluation.rulesVersion,
  checkedAt: evaluation.checkedAt,
  ...(publicationSessionId ? { publicationSession: publicationSessionId } : {}),
});
