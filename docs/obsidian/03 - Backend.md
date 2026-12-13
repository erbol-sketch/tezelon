---
tags: [tezelon, backend]
updated: 2026-12-13
---

# Backend

← [[00 - Главная]] · см. также [[02 - Архитектура]], [[05 - API]], [[04 - База данных]]

## Технологии

Версии из `backend/package.json` (диапазоны `^`):

| Пакет | Версия | Назначение |
|---|---|---|
| Node.js | ≥ 20 (проверялось на v24.13.0) | Среда выполнения, **ES Modules** (`"type": "module"`), без TypeScript |
| express | ^5.3.0 | HTTP-сервер (Express **5**) |
| mongoose | ^9.13.4 | ODM для MongoDB (Mongoose **9**) |
| jsonwebtoken | ^9.0.3 | JWT |
| bcryptjs | ^3.0.3 | Хеширование паролей |
| cloudinary | ^2.11.0 | Хранение изображений |
| multer | ^2.5.0 | Приём multipart-файлов (в памяти) |
| express-validator | ^7.3.2 | Валидация входных данных |
| helmet | ^9.0.0 | Заголовки безопасности |
| cors | ^2.8.6 | CORS |
| express-rate-limit | ^8.7.6 | Ограничение частоты запросов |
| morgan | ^1.12.1 | Журнал HTTP-запросов |
| dotenv | ^18.0.10 | Загрузка `.env` |
| swagger-jsdoc / swagger-ui-express | ^6.3.0 / ^5.0.1 | OpenAPI-документация |
| **dev:** vitest, supertest, mongodb-memory-server, nodemon | ^5.1.2, ^7.3.2, ^12.0.0, ^3.1.14 | Тесты и разработка |

## Структура папок

```
backend/
├── .env                 # локальные секреты (в .gitignore, не коммитить)
├── .env.example         # шаблон без реальных значений
├── package.json
├── vitest.config.js
├── README.md            # англоязычная документация backend
├── src/
│   ├── app.js           # сборка Express-приложения (middleware, маршруты, Swagger)
│   ├── server.js        # запуск: БД → категории → jobs → listen → graceful shutdown
│   ├── config/          # env.js, db.js, cloudinary.js, swagger.js
│   ├── controllers/     # 10 контроллеров
│   ├── jobs/            # expireAdvertisements.js, cleanupPublicationSessions.js
│   ├── middleware/      # auth, admin, cors, error, rateLimit, sanitize, upload, validate
│   ├── models/          # User, Location, Advertisement, Category, Report, PublicationSession, pointSchema
│   ├── routes/          # 10 роутеров + index.js (/health)
│   ├── scripts/         # seedCategories.js, makeAdmin.js
│   ├── services/        # 12 сервисов с бизнес-логикой (включая autoModeration)
│   ├── utils/           # ApiError, ApiResponse, asyncHandler, generateToken, geo, markerColor, pagination, transaction
│   └── validators/      # common, auth, location, advertisement, category
└── tests/               # 11 файлов тестов + globalSetup, setup, helpers
```

## Команды

| Команда | Что делает |
|---|---|
| `npm run dev` | Запуск через nodemon (перезапуск при изменении файлов; в окне можно ввести `rs`) |
| `npm start` | Обычный запуск `node src/server.js` |
| `npm test` | Все тесты (Vitest + временная MongoDB в памяти) |
| `npm run test:watch` | Тесты в режиме наблюдения |
| `npm run seed` | Создать стартовые категории (идемпотентно) |
| `npm run make-admin -- user@example.com` | Выдать роль `admin` существующему пользователю по email |

## Запуск сервера (`src/server.js`)

1. `connectDB()`: подключение к MongoDB. Если задано `DNS_SERVERS`, сначала вызывается `dns.setServers` (см. [[11 - Проблемы и решения]]). Затем определяется поддержка транзакций (команда `hello`: `setName` или `isdbgrid`) и вызывается `syncIndexes`.
2. `ensureDefaultCategories()`: upsert 7 категорий через `$setOnInsert`, существующие не перезаписываются.
3. Если Cloudinary не настроен, выводится предупреждение. Эндпоинты загрузки тогда отвечают **503**.
4. Если `JOBS_ENABLED`, запускаются фоновые задачи.
5. `app.listen(PORT)`. Обработка `SIGINT`/`SIGTERM`: остановка задач, закрытие сервера и соединения с БД, принудительный выход через 10 с.

## Переменные окружения

Проверяются в `src/config/env.js` при старте. При ошибке сервер не запускается и сообщает `Invalid environment configuration`. **Значения секретов в документации не приводятся.**

| Переменная | По умолчанию | Описание |
|---|---|---|
| `PORT` | 5000 | Порт |
| `NODE_ENV` | development | `development` / `production` / `test` |
| `MONGODB_URI` | — (**обязательна**) | Строка подключения MongoDB |
| `DNS_SERVERS` | пусто | DNS для SRV-запросов `mongodb+srv://`, например `8.8.8.8,1.1.1.1` |
| `JWT_SECRET` | — (**обязательна**; в production ≥ 32 символов) | Секрет подписи JWT |
| `JWT_EXPIRES_IN` | 7d | Срок жизни токена |
| `CLIENT_URL` | `http://localhost:3000` (в production **обязательна**) | Разрешённые CORS-адреса через запятую, `*` запрещён |
| `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` | пусто | Доступ к Cloudinary (без них загрузка → 503) |
| `CLOUDINARY_FOLDER` | virtual-ads | Папка в Cloudinary |
| `MAX_LOCATION_CAPACITY` | 20 (1–20) | Ёмкость новых поверхностей по умолчанию; больше 20 задать нельзя |
| `LOCATION_DUPLICATE_RADIUS_METERS` | 3 (0–100) | Радиус, в котором нельзя создать вторую поверхность того же типа (0 — проверка выключена) |
| `MAX_UPLOAD_SIZE_MB` | 5 (1–5) | Максимальный размер файла |
| `MAX_LOCATION_DISTANCE_METERS` | 50 | Максимальное расстояние снимка от поверхности |
| `MAX_GPS_ACCURACY_METERS` | 30 | Максимальная погрешность GPS |
| `MAX_CAPTURE_AGE_SECONDS` | 300 | Максимальный «возраст» снимка |
| `MAX_CLOCK_SKEW_SECONDS` | 30 | Допуск расхождения часов клиента |
| `PUBLICATION_SESSION_TTL_MINUTES` | 15 (1–120) | Время жизни сессии публикации |
| `MAX_CAPTURE_ATTEMPTS` | 5 (1–50) | Попыток снимка на одну сессию |
| `AD_DEFAULT_DURATION_DAYS` | 14 | Срок объявления по умолчанию |
| `AD_MAX_DURATION_DAYS` | 30 | Максимальный срок (default не может быть больше max) |
| `AD_REQUIRE_APPROVAL` | true | `true` — премодерация (`pending`); `false` — публикация сразу (`active`). Используется, если `MODERATION_MODE` не задан |
| `MODERATION_MODE` | не задан → из `AD_REQUIRE_APPROVAL` | `manual` / `hybrid` / `auto`, см. [[12 - Гибридная модерация]] |
| `AUTO_MODERATION_MIN_REPUTATION` | 3 | Порог репутации для SAFE |
| `AUTO_MODERATION_MIN_ACCOUNT_AGE_DAYS` | 7 | Минимальный возраст аккаунта для SAFE |
| `AUTO_MODERATION_REJECTION_LOOKBACK_DAYS` | 30 | Период, за который ищутся отклонения модератором |
| `AUTO_MODERATION_REJECT_MIN_TERMS` | 2 (2–10) | Сколько **разных** стоп-слов нужно для REJECT |
| `MAX_AUTO_REJECTIONS_PER_SESSION` | 3 (1–10) | Автоматических отказов на одну сессию |
| `MODERATION_BLOCKLIST` / `MODERATION_REVIEWLIST` | пусто | Термины через запятую (совпадение целым словом) |
| `MAP_PREVIEW_LIMIT` | 5 (1–20) | Сколько превью объявлений отдавать на маркер карты |
| `JOBS_ENABLED` | true (в тестах false) | Фоновые задачи |
| `EXPIRATION_JOB_INTERVAL_MS` | 60000 | Интервал задачи истечения |
| `SESSION_CLEANUP_INTERVAL_MS` | 300000 | Интервал очистки сессий |
| `RATE_LIMIT_WINDOW_MS` | 900000 (15 мин) | Окно rate limit |
| `RATE_LIMIT_MAX` | 300 | Запросов к `/api/v1` за окно с одного IP |
| `AUTH_RATE_LIMIT_MAX` | 20 | Попыток входа и регистрации за окно |
| `SWAGGER_ENABLED` | — | В production Swagger включается только при `true` |

## Сервисы и бизнес-логика

### `lifecycle.service.js` — ёмкость и жизненный цикл (критически важный модуль)

- `reserveCapacity(locationId, session)` — атомарно занимает место:
  ```js
  Location.findOneAndUpdate(
    { _id, status: 'active', permissionStatus: 'approved',
      $expr: { $lt: ['$activeAdvertisementsCount', { $min: ['$maxAdvertisements', 20] }] } },
    { $inc: { activeAdvertisementsCount: 1 } })
  ```
  Если ничего не обновилось: `404` (нет поверхности), `422 LOCATION_UNAVAILABLE` (не одобрена или заблокирована) или `409 LOCATION_FULL`.
- `releaseCapacity` — `$inc: -1` только при `count > 0`, поэтому счётчик не уходит в минус.
- `transitionAdvertisement(id, {fromStatuses, toStatus})` — атомарный условный переход статуса. Если предыдущий статус был `active`, освобождает **ровно одно** место. Повторный переход не срабатывает, двойного декремента не бывает.
- `activatePendingAdvertisement` — одобрение: сначала истекают просроченные объявления этой поверхности, затем в одной транзакции резервируется место и объявление переходит `pending → active` с расчётом `expiresAt = activatedAt + durationDays`.
- `expireDueAdvertisements({locationId})` — переводит просроченные `active` в `expired`. Вызывается фоновой задачей **и** перед каждым резервированием места.
- `countLiveActiveAdvertisements` — «живой» подсчёт (`active` и `expiresAt > now`).

### `advertisement.service.js`

- Публичные выборки — агрегации с фильтром видимости и `$lookup` только к одобренным активным поверхностям. Из ответа **исключаются** `captureMetadata`, `captureImage`, `publicationSession`, `moderation`, `imagePublicId`, `reportsCount`: точные GPS-данные автора не раскрываются.
- Фильтры: `categoryId`, `type`, `locationId`, `q` (регулярное выражение без учёта регистра по заголовку и описанию, спецсимволы экранируются). Сортировка: `newest`, `oldest`, `expiring`. Поиск рядом — `$geoNear`.
- `getAdvertisementById`: владелец и администратор видят объявление в любом статусе с метаданными. Остальные — только публично видимое, иначе 404.
- `createAdvertisement` — финальный шаг публикации:
  1. Проверки: пользователь не заблокирован; сессия его, в статусе `verified`, есть снимок, срок не истёк; для `photo`/`graffiti` загружено изображение; категория активна; поверхность одобрена.
  2. Истечение просроченных объявлений поверхности.
  3. Режим `hybrid`: вердикт классификатора. REJECT уходит в отдельный путь `recordAutoRejection` без резерва места и без расхода сессии, см. [[12 - Гибридная модерация]].
  4. Для объявлений, которые станут `pending`, — мягкая проверка: если поверхность уже заполнена, сразу `409 LOCATION_FULL`. Pending место не занимает.
  5. Транзакция: атомарно «потребить» сессию (`verified → consumed`) → (в режиме `auto` или при вердикте SAFE) `reserveCapacity` → создать объявление → привязать сессию. Без транзакций при ошибке выполняется компенсация.
- `updateAdvertisement`: менять можно только `title`, `description`, `categoryId`, и только если объявление в статусе `pending` или активно и не истекло. Иначе 409. Счётчик не меняется. В режиме `hybrid` правку автора активного объявления повторно проверяет классификатор; если вердикт не SAFE — `422 EDIT_NOT_AUTO_APPROVED`, изменения не применяются. Если объявление изменилось во время проверки — `409 EDIT_CONFLICT` (оптимистическая блокировка по `title` и `description`).
- `deleteAdvertisement` — мягкое удаление (`deleted`), освобождение места, удаление изображений из Cloudinary.

### `publication.service.js` — сессия публикации

- `startSession`: несуществующая поверхность → 404; поверхность должна быть одобрена и активна, иначе `422 LOCATION_UNAVAILABLE`; не больше **3** открытых сессий на пользователя, иначе 429; срок жизни — `PUBLICATION_SESSION_TTL_MINUTES`.
- `attachCaptureImage` (`purpose=capture`):
  1. Проверка файла.
  2. Атомарный учёт попытки: больше `MAX_CAPTURE_ATTEMPTS` → 429.
  3. `verifyPresence` (при неудаче — `422 PRESENCE_VERIFICATION_FAILED` с причинами). Проверка идёт **до** загрузки в Cloudinary.
  4. Загрузка, условное обновление сессии. Если сессия закрылась параллельно, загруженный файл удаляется. Предыдущий снимок удаляется.
- `attachContentImage` (`purpose=content`) — изображение объявления, тоже только в открытой сессии.
- `removeSessionImage`: удаление снимка возвращает сессию в `started`.
- `cancelSession`: отмена и удаление изображений.
- `cleanupStaleSessions`: удаление просроченных, отменённых и неудачных сессий вместе с их изображениями (не трогает `consumed`).

### `presence.service.js` — проверка присутствия

Чистая функция `verifyPresence`. Причины отказа:
`CAPTURE_METHOD_NOT_ALLOWED`, `GPS_ACCURACY_TOO_LOW`, `TOO_FAR_FROM_LOCATION` (строго `distance ≤ max`, погрешность не добавляется), `INVALID_CAPTURE_TIMESTAMP`, `CAPTURE_TIMESTAMP_IN_FUTURE`, `CAPTURE_TOO_OLD`, `CAPTURE_BEFORE_SESSION_START`.
Расстояние считается по формуле гаверсинуса. Результат всегда имеет уровень `client_reported`, см. [[06 - Безопасность]].

### `location.service.js`

- `createLocation`: проверка дубликата через `$nearSphere` (та же `surfaceType` в радиусе `LOCATION_DUPLICATE_RADIUS_METERS`) → `409 LOCATION_DUPLICATE` с `existingLocationId`. Поверхность администратора одобряется сразу, пользователя — `pending`. Своё значение `maxAdvertisements` может задать только администратор.
- `listLocations`: администратор видит все (фильтры `status`, `permissionStatus`); пользователь с `mine=true` — свои; остальные — только публичные.
- `getLocationById`: отдаёт живой счётчик, `availableSlots` и `markerColor`. Неодобренную поверхность видят только владелец и администратор.
- `updateLocation`: владелец меняет `name`, `description`, `address`, `anchorData`, и только пока поверхность не одобрена. Администратор может менять всё, включая координаты: тогда синхронизируются координаты объявлений.
- `deleteLocation`: 409, если есть `pending` или живые `active` объявления. Открытые сессии отменяются.

### `map.service.js`

`getMapLocations({bbox | near, categoryId, type})`: агрегация публичных объявлений → группировка по поверхности → `$lookup` к публичным поверхностям → превью (`MAP_PREVIEW_LIMIT`) → не больше 1000 поверхностей. Цвет маркера вычисляется на сервере (`utils/markerColor.js`). Для `bbox` используется `$geoWithin` с полигоном, для радиуса — `$centerSphere`.

### `moderation.service.js`

- Объявления: список `pending`; одобрение (+1 к `reputationScore` автора; **автор не может одобрить своё объявление**, даже будучи администратором → `403 SELF_MODERATION_FORBIDDEN`); отклонение `pending/active → rejected` (−2 к репутации, место освобождается).
- Пользователи: список с поиском; блокировка (нельзя заблокировать себя или администратора; блокировка увеличивает `tokenVersion`, опция `removeAdvertisements` отклоняет все `pending/active` объявления пользователя).
- Поверхности: список `pending`, одобрение и отклонение.
- Жалобы: создание (только на публично видимое объявление; не на своё; одна жалоба на объявление от пользователя, повтор → 409; увеличивает `reportsCount`); список; рассмотрение (`reviewed`/`resolved`/`rejected`, опция `removeAdvertisement`).

### `autoModeration.service.js` — гибридная модерация

Чистая функция `classifyAdvertisement`, сбор сигналов о доверии к автору (`getAuthorSignals`), выбор режима (`getModerationMode`). Подробно — в [[12 - Гибридная модерация]].

### Остальные сервисы

- `auth.service.js`: регистрация (409 при занятом email или username), вход (одинаковое сообщение для неверного email и пароля), logout (`tokenVersion++`).
- `user.service.js`: профиль, смена пароля (выдаёт новый токен, старые отзываются), публичный профиль (заблокированного пользователя — 404), «мои объявления» во всех статусах.
- `category.service.js`: CRUD. Категорию, которая используется в объявлениях, сервис не удаляет, а деактивирует.
- `upload.service.js`: проверка сигнатуры файла, загрузка и удаление, см. [[07 - Cloudinary]].

## Фоновые задачи (`src/jobs`)

| Задача | Интервал | Что делает |
|---|---|---|
| `expireAdvertisements` | `EXPIRATION_JOB_INTERVAL_MS` (60 с) | Партиями по 500 переводит просроченные объявления в `expired` и освобождает места. Повторный запуск при незавершённом предыдущем пропускается |
| `cleanupPublicationSessions` | `SESSION_CLEANUP_INTERVAL_MS` (5 мин) | Удаляет устаревшие сессии и их изображения |

Задачи работают внутри процесса (`setInterval`). Даже при нескольких экземплярах сервера каждое объявление истекает ровно один раз: это обеспечивает атомарный переход статуса. **Публичная выдача от задачи не зависит.**

## Статус возможностей backend

| Возможность | Статус |
|---|---|
| Регистрация, вход, logout, `/auth/me` | ✅ |
| Профиль (`PATCH /users/me`) | ✅ (вызывается в CORS-тесте) |
| Смена пароля, публичный профиль `GET /users/:id` | 🟡 нет отдельных автотестов |
| Поверхности: создание, поиск рядом, права, удаление, дубликаты | ✅ |
| Одобрение и отклонение поверхности администратором | ✅ |
| Публикация через сессию, проверка присутствия, типы объявлений | ✅ (включая сквозной тест полного цикла, см. [[08 - Тестирование]]) |
| `GET /publications/:id`, `DELETE /publications/:id` | ✅ |
| Лимит 20, конкурентность, режим без транзакций | ✅ + отдельный стресс-тест на временной базе, см. [[08 - Тестирование]] |
| Истечение (сразу скрывается, задача, освобождение мест) | ✅ |
| Карта, цвета маркеров, bbox и радиус | ✅ |
| Модерация объявлений (включая запрет самоодобрения), блокировка, жалобы | ✅ |
| Список пользователей (`GET /admin/users`) | 🟡 проверен только запрет доступа (401/403), не сама выдача |
| Категории: чтение | ✅; создание, изменение, удаление — 🟡 |
| Сортировка `sort` и текстовый поиск `q` в списках | 🟡 явных проверок в тестах не найдено |
| Очистка сессий (`cleanupStaleSessions`) | 🟡 |
| Загрузка в Cloudinary | ✅ (с заглушкой) + 🧪 реальная загрузка |
| Гибридная модерация (SAFE / REVIEW / REJECT, повтор сессии, очистка файлов, редактирование) | ✅ на временной базе с mock; ⛔ на Atlas не проверялась |
