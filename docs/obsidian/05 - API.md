---
tags: [tezelon, api]
updated: 2026-12-13
---

# API

← [[00 - Главная]] · см. также [[03 - Backend]], [[06 - Безопасность]]

- **Базовый URL:** `http://localhost:5000/api/v1`
- **Swagger UI:** `http://localhost:5000/api-docs`; **OpenAPI JSON:** `/api-docs.json` (OpenAPI 3.0.3)
- **Авторизация:** заголовок `Authorization: Bearer <JWT>`. Токен выдают `register`, `login` и `PATCH /users/me/password`.
- **Объём:** в коде 43 маршрута. В Swagger описаны 42 операции (32 пути); не описан только `GET /health`.

## Обозначения доступа

| Метка | Значение |
|---|---|
| 🌐 Публичный | Без токена |
| 🌐➕ Публичный + optionalAuth | Без токена работает. Если токен передан, он должен быть валидным, и ответ может зависеть от роли |
| 🔑 Пользователь | Нужен валидный JWT (заблокированный пользователь получает 403) |
| 🛡️ Админ | JWT + роль `admin` |

## Служебное

| Метод | Путь | Доступ | Назначение |
|---|---|---|---|
| GET | `/health` | 🌐 | Состояние сервера и БД: `200 {database: connected}` или `503` |

## Auth — `/auth`

| Метод | Путь | Доступ | Назначение |
|---|---|---|---|
| POST | `/auth/register` | 🌐 (authLimiter) | Регистрация: `name`, `username`, `email`, `password` (8–128, буква + цифра), `phone?`. Ответ `{user, token}`, 201 |
| POST | `/auth/login` | 🌐 (authLimiter) | Вход: `email`, `password`. Неверные данные → 401 с одним сообщением для любого случая; блокировка → 403 |
| POST | `/auth/logout` | 🔑 | Отзывает **все** токены пользователя (`tokenVersion++`) |
| GET | `/auth/me` | 🔑 | Текущий пользователь |

## Users — `/users`

| Метод | Путь | Доступ | Назначение |
|---|---|---|---|
| PATCH | `/users/me` | 🔑 | Изменить `name`, `phone`, `avatar` (только https URL) |
| PATCH | `/users/me/password` | 🔑 | `currentPassword`, `newPassword`. Возвращает новый токен, старые отзываются |
| GET | `/users/me/advertisements` | 🔑 | Мои объявления во всех статусах (фильтр `status`, пагинация) |
| GET | `/users/:id` | 🌐 | Публичный профиль: `name`, `username`, `avatar`, `reputationScore`, `createdAt`. Заблокированный пользователь → 404 |

## Locations — `/locations`

| Метод | Путь | Доступ | Назначение |
|---|---|---|---|
| POST | `/locations` | 🔑 | Создать поверхность: `name`, `surfaceType`, `latitude`, `longitude`, `description?`, `address?`, `maxAdvertisements?` (учитывается только для админа), `anchorData?`. Пользователь → `pending`, админ → `approved`. Дубликат рядом → `409 LOCATION_DUPLICATE` |
| GET | `/locations` | 🌐➕ | Список. Публично — только одобренные активные; `mine=true` — свои; админ видит всё (фильтры `status`, `permissionStatus`). Также `surfaceType` и пагинация |
| GET | `/locations/nearby` | 🌐 | `lat`, `lng` (обязательны), `radius` (1–50 000 м, по умолчанию 1000), `surfaceType`. Сортировка по расстоянию (`distanceMeters`) |
| GET | `/locations/:id` | 🌐➕ | Поверхность с живыми `activeAdvertisementsCount`, `availableSlots`, `markerColor`. Неодобренную видят только владелец и админ |
| PATCH | `/locations/:id` | 🔑 | Владелец — описательные поля до одобрения; админ — всё, включая координаты, `status`, `permissionStatus`, `maxAdvertisements` |
| DELETE | `/locations/:id` | 🔑 | Владелец (до одобрения) или админ. Если есть `pending` или активные объявления → 409 |

## Publications (сессия публикации) — `/publications`

| Метод | Путь | Доступ | Назначение |
|---|---|---|---|
| POST | `/publications` | 🔑 | Открыть сессию: `{locationId}`. Несуществующая поверхность → 404; не одобрена, отклонена или заблокирована → `422 LOCATION_UNAVAILABLE`; неверный формат id → 400. Больше 3 открытых сессий → 429 |
| GET | `/publications/:id` | 🔑 | Своя сессия |
| DELETE | `/publications/:id` | 🔑 | Отменить сессию и удалить её изображения |

## Upload — `/upload`

| Метод | Путь | Доступ | Назначение |
|---|---|---|---|
| POST | `/upload/image` | 🔑 (uploadLimiter) | `multipart/form-data`: `image` (JPG, PNG, WEBP, ≤ 5 MB), `publicationSessionId`, `purpose` = `capture` \| `content`. Для `capture` обязательны `capturedAt` (ISO 8601), `latitude`, `longitude`, `accuracy`, `captureMethod=in_app_camera` |
| DELETE | `/upload/image` | 🔑 | `{publicationSessionId, purpose}` — удалить изображение из сессии. После удаления `capture` сессия возвращается в `started` |

Ответ загрузки (201):
```json
{ "publicationSessionId": "…", "purpose": "capture", "imageUrl": "https://res.cloudinary.com/…",
  "imagePublicId": "virtual-ads/…", "sessionStatus": "verified",
  "verification": { "passed": true, "level": "client_reported", "distanceMeters": 11.1, "captureAgeSeconds": 0 } }
```

## Advertisements — `/advertisements`

| Метод | Путь | Доступ | Назначение |
|---|---|---|---|
| POST | `/advertisements` | 🔑 | Создать объявление из сессии: `publicationSessionId`, `title` (3–120), `categoryId`, `type`, `description?`, `durationDays?` (1–`AD_MAX_DURATION_DAYS`). Ответ 201: «submitted for moderation» (`pending`), «published» (`active`) или, в режиме hybrid, «rejected by automatic moderation» (`status: rejected`, `data.publication.remainingAttempts` — сколько раз ещё можно отправить с той же сессией). См. [[12 - Гибридная модерация]] |
| GET | `/advertisements` | 🌐 | Публичный список: `categoryId`, `type`, `q`, `locationId`, `sort` = `newest` \| `oldest` \| `expiring`, пагинация |
| GET | `/advertisements/nearby` | 🌐 | `lat`, `lng`, `radius`, фильтры. Сортировка по расстоянию |
| GET | `/advertisements/location/:locationId` | 🌐 | Активные объявления поверхности (404, если поверхность не публичная) |
| GET | `/advertisements/:id` | 🌐➕ | Публично — только видимое; владелец и админ — в любом статусе, с метаданными съёмки |
| PATCH | `/advertisements/:id` | 🔑 | Владелец или админ: `title`, `description`, `categoryId`. Только `pending` или активное неистёкшее, иначе 409. В режиме hybrid правка автора активного объявления применяется только при вердикте SAFE, иначе `422 EDIT_NOT_AUTO_APPROVED` (старая версия остаётся; в `errors.reasons` только общий код). Изменилось во время проверки → `409 EDIT_CONFLICT`, перечитать и повторить |
| DELETE | `/advertisements/:id` | 🔑 | Владелец или админ: мягкое удаление, освобождение места, удаление изображений. Повтор → 409 |

## Map — `/map`

| Метод | Путь | Доступ | Назначение |
|---|---|---|---|
| GET | `/map/advertisements` | 🌐 | Поверхности с активными объявлениями. Либо `bbox=minLng,minLat,maxLng,maxLat`, либо `lat`+`lng`+`radius` (до 100 000 м, по умолчанию 5000), иначе без гео-фильтра. Фильтры `categoryId`, `type`. В `meta.count` — число поверхностей |

Элемент ответа:
```json
{ "locationId": "…", "name": "…", "coordinates": {"type":"Point","coordinates":[lng,lat]},
  "address": "…", "surfaceType": "wall", "maxAdvertisements": 20,
  "activeAdvertisementsCount": 7, "markerColor": "orange",
  "previews": [ { "_id": "…", "title": "…", "type": "virtual_paper", "imageUrl": null,
                  "category": {"name":"Jobs","slug":"jobs","icon":"briefcase"}, "expiresAt": "…" } ] }
```

## Categories — `/categories`

| Метод | Путь | Доступ | Назначение |
|---|---|---|---|
| GET | `/categories` | 🌐➕ | Активные категории. Админ с `includeInactive=true` получает все |
| POST | `/categories` | 🛡️ | Создать (`name`, `description?`, `icon?`, `isActive?`); slug формируется из имени |
| PATCH | `/categories/:id` | 🛡️ | Изменить |
| DELETE | `/categories/:id` | 🛡️ | Удалить. Если категория используется, она деактивируется |

## Reports — `/reports`

| Метод | Путь | Доступ | Назначение |
|---|---|---|---|
| POST | `/reports` | 🔑 | Жалоба: `advertisementId`, `reason`, `description?`. Только на публично видимое и не своё объявление; повтор → 409 |

## Admin — `/admin` (все маршруты 🛡️)

| Метод | Путь | Назначение |
|---|---|---|
| GET | `/admin/advertisements/pending` | Очередь модерации (старые первыми) |
| PATCH | `/admin/advertisements/:id/approve` | Одобрить: `pending → active` с резервом места. Мест нет → `409 LOCATION_FULL` (объявление остаётся `pending`); поверхность недоступна → `422 LOCATION_UNAVAILABLE`; **своё объявление → `403 SELF_MODERATION_FORBIDDEN`** |
| PATCH | `/admin/advertisements/:id/reject` | Отклонить `pending` или `active` объявление: `{reason}` (3–500). Своё объявление отклонить можно — это равносильно снятию |
| GET | `/admin/reports` | Жалобы: фильтры `status`, `advertisementId` |
| PATCH | `/admin/reports/:id` | Рассмотреть: `{status: reviewed\|resolved\|rejected, resolutionNote?, removeAdvertisement?}` |
| GET | `/admin/users` | Пользователи: `q` (email, username, name), `isBlocked` |
| PATCH | `/admin/users/:id/block` | `{isBlocked (по умолчанию true), reason?, removeAdvertisements?}` |
| GET | `/admin/locations/pending` | Поверхности, ожидающие одобрения |
| PATCH | `/admin/locations/:id/approve` | Одобрить поверхность (тела запроса нет) |
| PATCH | `/admin/locations/:id/reject` | Отклонить поверхность (тела запроса нет) |

> [!warning] Исправление
> Во время аудита 2026-12-12 в чате ошибочно был назван путь `PATCH /admin/locations/:id/permission` с телом `{"permissionStatus": "approved"}`. **Такого маршрута нет.** Правильный путь — `PATCH /api/v1/admin/locations/:id/approve` без тела. Администратор также может изменить `permissionStatus` через `PATCH /locations/:id`.

## Полный сценарий публикации

```mermaid
sequenceDiagram
  participant C as Клиент
  participant API as Backend
  participant CL as Cloudinary
  C->>API: POST /publications {locationId}
  API-->>C: 201 session (started)
  C->>API: POST /upload/image purpose=capture + GPS/время/in_app_camera
  API->>API: verifyPresence (до загрузки)
  API->>CL: upload
  API-->>C: 201 imageUrl, sessionStatus=verified
  opt type = photo / graffiti
    C->>API: POST /upload/image purpose=content
    API->>CL: upload
  end
  C->>API: POST /advertisements {publicationSessionId, title, categoryId, type}
  API-->>C: 201 pending (или active в auto-режиме)
  Note over API: админ: PATCH /admin/advertisements/:id/approve → active
```

## Пагинация

Query `page` (≥ 1) и `limit` (1–100, по умолчанию 20). Ответ содержит `meta: {page, limit, total, totalPages}`.

## Коды ошибок

| HTTP | `code` / пример | Когда |
|---|---|---|
| 400 | `Validation failed` + `errors[]` | Ошибка валидации, неверный JSON, неподходящий файл |
| 401 | `Authentication required`, `Invalid token`, `Token expired` | Нет токена, токен неверный, истёк или отозван |
| 403 | `Insufficient permissions`, `Account is blocked`, `Origin not allowed by CORS`, `SELF_MODERATION_FORBIDDEN` | Нет прав, пользователь заблокирован, запрещённый Origin, попытка одобрить своё объявление |
| 404 | `Route not found …`, `… not found` | Нет ресурса или ресурс не виден этому пользователю |
| 409 | `LOCATION_FULL`, `LOCATION_DUPLICATE`, дубликат email или жалобы, недопустимый переход статуса | Конфликт состояния |
| 413 | — | Файл больше лимита или тело JSON больше 100 KB |
| 422 | `PRESENCE_VERIFICATION_FAILED` (+ `errors.reasons`), `CAPTURE_NOT_VERIFIED`, `LOCATION_UNAVAILABLE`, `EDIT_NOT_AUTO_APPROVED` (+ `errors.verdict`, `errors.reasons`) | Бизнес-правило не выполнено |
| 429 | — | Rate limit, больше 3 открытых сессий, превышены попытки снимка |
| 500 | `Internal server error` | Непредвиденная ошибка (в production без деталей) |
| 502 | `Image upload failed` | Ошибка Cloudinary |
| 503 | `Image storage is not configured`, `Database unavailable` | Cloudinary не настроен; БД недоступна (`/health`) |
