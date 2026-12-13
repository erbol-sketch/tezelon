import config from '../config/env.js';
import { CAPTURE_METHODS } from '../models/Advertisement.js';
import { haversineDistanceMeters } from '../utils/geo.js';

/**
 * ПРОВЕРКА ФИЗИЧЕСКОГО ПРИСУТСТВИЯ
 *
 * ВАЖНО: все входные данные (GPS, точность, время съёмки, способ съёмки)
 * присылает мобильный клиент. Их можно подделать (fake GPS, модифицированный
 * клиент). Поэтому результат этой проверки имеет уровень "client_reported" —
 * это фильтр против случайных и простых злоупотреблений, а НЕ доказательство
 * присутствия.
 *
 * Функция чистая и расширяемая: сюда можно добавить проверки аттестации
 * устройства (Play Integrity / App Attest), подписи снимка, EXIF, сравнения
 * снимка с эталонным изображением поверхности, анализа истории перемещений.
 *
 * Dynamic Ad Groups: location = null — точки привязки ещё нет (группа определится
 * при создании объявления по этой точке снимка), поэтому расстояние не проверяется,
 * а допустимая погрешность GPS задаётся строже (maxGpsAccuracyMeters).
 */
export const verifyPresence = ({ location, metadata, sessionStartedAt, now = new Date(), maxGpsAccuracyMeters: accuracyLimit }) => {
  const reasons = [];
  const { maxDistanceMeters, maxCaptureAgeSeconds, maxClockSkewSeconds } = config.presence;
  const maxGpsAccuracyMeters = accuracyLimit ?? config.presence.maxGpsAccuracyMeters;

  let distanceMeters = null;
  if (location) {
    const [locLng, locLat] = location.coordinates.coordinates;
    distanceMeters = haversineDistanceMeters(metadata.latitude, metadata.longitude, locLat, locLng);
  }

  if (!CAPTURE_METHODS.includes(metadata.captureMethod)) {
    reasons.push('CAPTURE_METHOD_NOT_ALLOWED');
  }

  if (!(metadata.accuracy >= 0) || metadata.accuracy > maxGpsAccuracyMeters) {
    reasons.push('GPS_ACCURACY_TOO_LOW');
  }

  // Строгая проверка: погрешность GPS не добавляется к допустимому расстоянию
  if (location && !(distanceMeters <= maxDistanceMeters)) {
    reasons.push('TOO_FAR_FROM_LOCATION');
  }

  const capturedAt = new Date(metadata.capturedAt);
  const captureAgeSeconds = (now.getTime() - capturedAt.getTime()) / 1000;
  if (Number.isNaN(captureAgeSeconds)) {
    reasons.push('INVALID_CAPTURE_TIMESTAMP');
  } else {
    if (captureAgeSeconds < -maxClockSkewSeconds) reasons.push('CAPTURE_TIMESTAMP_IN_FUTURE');
    if (captureAgeSeconds > maxCaptureAgeSeconds) reasons.push('CAPTURE_TOO_OLD');
    // Снимок должен быть сделан в рамках текущей сессии публикации
    if (sessionStartedAt && capturedAt.getTime() < sessionStartedAt.getTime() - maxClockSkewSeconds * 1000) {
      reasons.push('CAPTURE_BEFORE_SESSION_START');
    }
  }

  return {
    passed: reasons.length === 0,
    level: 'client_reported',
    distanceMeters: distanceMeters === null ? null : Math.round(distanceMeters * 100) / 100,
    captureAgeSeconds: Number.isNaN(captureAgeSeconds) ? null : Math.round(captureAgeSeconds),
    failureReasons: reasons,
  };
};
