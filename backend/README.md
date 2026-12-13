# Virtual City Ads — Backend API

REST API for a location-based virtual advertising platform: digital advertisements replace paper ads on
walls, poles and bus stops. Each physical surface is a **Location**; up to **20 active advertisements**
can be attached to one surface. Clients (Next.js web frontend, future mobile app) consume this API.

**Stack:** Node.js (≥ 20, tested on 24) · Express 5 · MongoDB + Mongoose 9 · JWT · Cloudinary · Multer ·
express-validator · Helmet · CORS · express-rate-limit · Swagger · Vitest + Supertest + mongodb-memory-server.

---

## Quick start

```bash
cd backend
npm install
cp .env.example .env      # then fill MONGODB_URI, JWT_SECRET, Cloudinary keys
npm run seed              # optional: default categories are also created on startup
npm run dev               # development with nodemon
npm start                 # production
npm test                  # automated tests (in-memory MongoDB, never touches your database)
```

- API base URL: `http://localhost:5000/api/v1`
- Swagger UI: `http://localhost:5000/api-docs` (raw spec: `/api-docs.json`). Disabled when `NODE_ENV=production` unless `SWAGGER_ENABLED=true`.
- Health check: `GET /api/v1/health`

Create the first administrator: register a normal user through the API, then run

```bash
npm run make-admin -- you@example.com
```

## Environment

All variables are documented in [`.env.example`](.env.example). They are validated on startup: the server
refuses to start with a missing `MONGODB_URI`/`JWT_SECRET`, malformed numbers, or (in production) a
`JWT_SECRET` shorter than 32 characters or a missing `CLIENT_URL`.

| Variable | Default | Purpose |
|---|---|---|
| `MONGODB_URI` | — | MongoDB connection string (required) |
| `JWT_SECRET` / `JWT_EXPIRES_IN` | — / `7d` | Token signing |
| `CLIENT_URL` | `http://localhost:3000` | Allowed CORS origins (comma-separated), i.e. the Next.js frontend |
| `CLOUDINARY_*` | — | Image storage. Without it, upload endpoints answer `503` |
| `MAX_LOCATION_CAPACITY` | `20` | Active ads per surface (can only be lowered; hard limit 20) |
| `MAX_UPLOAD_SIZE_MB` | `5` | Upload limit (max 5) |
| `MAX_LOCATION_DISTANCE_METERS` | `50` | Max distance between capture GPS and the surface |
| `MAX_GPS_ACCURACY_METERS` | `30` | Max reported GPS accuracy radius |
| `MAX_CAPTURE_AGE_SECONDS` | `300` | Capture must be this recent |
| `PUBLICATION_SESSION_TTL_MINUTES` | `15` | Lifetime of a publication session |
| `AD_DEFAULT_DURATION_DAYS` / `AD_MAX_DURATION_DAYS` | `14` / `30` | Advertisement lifetime |
| `AD_REQUIRE_APPROVAL` | `true` | `true`: new ads are `pending` until an admin approves. `false`: published immediately |
| `MODERATION_MODE` | derived | `manual` / `hybrid` / `auto`. Empty → derived from `AD_REQUIRE_APPROVAL`. `hybrid` = automatic SAFE / REVIEW / REJECT |
| `AUTO_MODERATION_MIN_REPUTATION` / `_MIN_ACCOUNT_AGE_DAYS` / `_REJECTION_LOOKBACK_DAYS` | `3` / `7` / `30` | Conditions for SAFE (hybrid) |
| `AUTO_MODERATION_REJECT_MIN_TERMS` | `2` | Distinct blocklist terms needed for REJECT (≥ 2; one match → REVIEW) |
| `MAX_AUTO_REJECTIONS_PER_SESSION` | `3` | Automatic rejections allowed per publication session before it is closed |
| `MODERATION_BLOCKLIST` / `MODERATION_REVIEWLIST` | empty | Comma-separated terms (whole-word match) |
| `EXPIRATION_JOB_INTERVAL_MS` | `60000` | Expiration job interval |

### MongoDB

Use a **replica set** — MongoDB Atlas (any tier, including the free M0) is one out of the box. The capacity
logic then runs inside multi-document transactions.

- **Atlas:** create a cluster → Database Access (user) → Network Access (your IP) → Connect → Drivers →
  copy the `mongodb+srv://...` string into `MONGODB_URI` and add a database name, e.g. `/virtual_ads`.
- **Local:** start `mongod --replSet rs0`, run `rs.initiate()` once in `mongosh`, and use
  `mongodb://127.0.0.1:27017/virtual_ads?replicaSet=rs0`.
- A standalone `mongod` also works. The server detects it and falls back to atomic conditional updates with
  compensation, and logs a warning. The 20-ad limit holds in this mode too (it is tested).

Indexes (2dsphere on locations and advertisements, unique email/username, etc.) are built automatically on startup.

### Cloudinary

Create a free account at cloudinary.com, open the Dashboard (API Keys), and copy **Cloud name**, **API Key** and
**API Secret** into `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET`. Images go into
the `CLOUDINARY_FOLDER` folder. MongoDB stores only the URL and the `public_id`, never the image bytes.

---

## Architecture

```
backend/
├── src/
│   ├── app.js                  Express app (security middleware, routes, error handling)
│   ├── server.js               DB connection, category seeding, background jobs, graceful shutdown
│   ├── config/                 env.js (validated config), db.js, cloudinary.js, swagger.js
│   ├── models/                 User, Location, Advertisement, Category, Report, PublicationSession
│   ├── routes/                 *.routes.js with OpenAPI annotations, index.js mounts /api/v1
│   ├── controllers/            Thin HTTP layer
│   ├── services/               Business logic
│   │   ├── lifecycle.service.js     ★ capacity + status transitions (the only place touching the counter)
│   │   ├── advertisement.service.js publication, public queries, edit/delete
│   │   ├── publication.service.js   publication sessions, capture/content images
│   │   ├── presence.service.js      physical presence checks
│   │   ├── map.service.js           map grouping + marker colors
│   │   ├── moderation.service.js    approve/reject, reports, user blocking, location approval
│   │   └── auth / user / location / category / upload services
│   ├── middleware/             auth (JWT), admin (roles), validate, sanitize, upload, rateLimit, error
│   ├── validators/             express-validator chains
│   ├── jobs/                   expireAdvertisements.js, cleanupPublicationSessions.js
│   ├── scripts/                seedCategories.js, makeAdmin.js
│   └── utils/                  ApiError, ApiResponse, asyncHandler, generateToken, geo, markerColor, pagination, transaction
└── tests/                      Vitest + Supertest suites, in-memory MongoDB replica set
```

Tests live in `backend/tests` rather than `src/tests`, so test code stays out of the deployable source tree.

**Response format.** Success: `{ success: true, message, data, meta? }`, where `meta` holds pagination
(`page, limit, total, totalPages`). Error: `{ success: false, message, code?, errors? }`, with stack traces only outside production.

**GeoJSON.** Stored coordinates are always `[longitude, latitude]`. The API accepts `latitude`/`longitude`
(body) and `lat`/`lng` (query) as separate named fields, so the order can't be mixed up.

### Location capacity (critical rule)

- The counter `Location.activeAdvertisementsCount` is changed **only** in `lifecycle.service.js`.
- **Reserve:** one atomic `findOneAndUpdate({ _id, approved, active, count < min(max, 20) }, { $inc: 1 })`.
  MongoDB applies it atomically per document, so concurrent publishers cannot push the count past the limit.
- **Release:** the status change away from `active` is itself an atomic conditional update
  (`{ _id, status: 'active' } → expired/deleted/rejected`). Only one caller can win it, so the
  decrement runs **exactly once**. The decrement is guarded by `count > 0`.
- Consuming the publication session, reserving the slot and creating the ad run in **one transaction**
  (retried automatically on write conflicts). Without transaction support, they run with compensation.
- `pending`, `rejected`, `deleted` and `expired` ads never occupy capacity. Editing an active ad does not
  change its status, so it never touches the counter.
- Before reserving, overdue ads of that location are expired, so a slot is never blocked by an ad
  that has already expired but hasn't been processed by the job yet.

### Expiration

`expiresAt` is set on activation (`activatedAt + durationDays`). Every public query filters
`status: 'active' AND expiresAt > now`, so an expired ad disappears **immediately**, even before the
background job runs. The job (every `EXPIRATION_JOB_INTERVAL_MS`) switches such ads to `expired` and frees the slot exactly once.
It is safe to run on several server instances.

### Map

`GET /api/v1/map/advertisements` aggregates **live** active, non-expired ads grouped by location (it does not use
the stored counter), joined with approved and active locations. Locations with 0 ads are never returned.
Marker colors are computed on the backend: 1–2 `neutral`, 3–5 `green`, 6–10 `orange`, 11–20 `red`.
Optional filters: `bbox=minLng,minLat,maxLng,maxLat`, or `lat`, `lng`, `radius`, plus `categoryId` and `type`.

### Publication flow and physical presence verification

```
1. POST /api/v1/publications            { locationId }  → session (15 min)
2. POST /api/v1/upload/image            multipart: image, publicationSessionId, purpose=capture,
                                        capturedAt, latitude, longitude, accuracy, captureMethod=in_app_camera
   → the server checks distance ≤ MAX_LOCATION_DISTANCE_METERS, accuracy ≤ MAX_GPS_ACCURACY_METERS,
     capture recency, capture taken after the session started, and that the location is approved and active;
     only then does it upload to Cloudinary. Limited attempts per session.
3. POST /api/v1/upload/image            purpose=content (the ad image; required for photo/graffiti;
                                        may be an AI-generated image prepared outside the app)
4. POST /api/v1/advertisements          { publicationSessionId, title, description, categoryId, type, durationDays }
```

An advertisement can only be created from a session with a verified capture uploaded **in that session**. There
is no endpoint that accepts an arbitrary image URL, and `captureMethod` other than `in_app_camera` (e.g. `gallery`) is
rejected. There is no gallery bypass.

> ⚠️ **Security note.** GPS coordinates, accuracy, timestamps and capture method are **reported by the client and
> can be spoofed** (fake-GPS apps, modified clients). Passing verification is stored as
> `verification.level = "client_reported"`. It is a filter, **not proof of physical presence**. The design leaves
> room for stronger checks: `verification.attestation` is reserved for device attestation
> (Play Integrity / App Attest), and `presence.service.js` is the place to add anti-spoofing signals.

---

## API endpoints (`/api/v1`)

| Method | Path | Access |
|---|---|---|
| POST | `/auth/register`, `/auth/login` | public (rate limited) |
| POST | `/auth/logout` | user — revokes all of the user's tokens |
| GET | `/auth/me` | user |
| PATCH | `/users/me`, `/users/me/password` | user |
| GET | `/users/me/advertisements` | user — own ads in all statuses |
| GET | `/users/:id` | public profile |
| POST | `/locations` | user (pending approval) / admin (approved) |
| GET | `/locations`, `/locations/nearby`, `/locations/:id` | public (approved and active only) |
| PATCH / DELETE | `/locations/:id` | owner (while not approved) / admin |
| POST | `/publications` · GET/DELETE `/publications/:id` | user |
| POST / DELETE | `/upload/image` | user |
| POST | `/advertisements` | user (not blocked) |
| GET | `/advertisements`, `/advertisements/nearby`, `/advertisements/location/:locationId`, `/advertisements/:id` | public (active and not expired); owner/admin see any status |
| PATCH / DELETE | `/advertisements/:id` | owner / admin |
| GET | `/map/advertisements` | public |
| GET | `/categories` · POST/PATCH/DELETE `/categories[/:id]` | public · admin |
| POST | `/reports` | user |
| GET | `/admin/reports` · PATCH `/admin/reports/:id` | admin |
| GET | `/admin/advertisements/pending` | admin |
| PATCH | `/admin/advertisements/:id/approve`, `/admin/advertisements/:id/reject` | admin |
| GET | `/admin/users` · PATCH `/admin/users/:id/block` | admin |
| GET | `/admin/locations/pending` · PATCH `/admin/locations/:id/approve`, `/reject` | admin |

Full request/response schemas and error codes are in Swagger.

Notable error codes: `LOCATION_FULL` (409), `LOCATION_DUPLICATE` (409), `LOCATION_UNAVAILABLE` (422),
`PRESENCE_VERIFICATION_FAILED` (422, with `errors.reasons`), `CAPTURE_NOT_VERIFIED` (422).

## Security

Helmet headers · CORS allow-list from `CLIENT_URL` · rate limits (general, stricter for auth and uploads) · bcrypt
(12 rounds) · JWT with `tokenVersion` revocation (logout, password change, blocking) · express-validator on every input ·
removal of `$`/`.` keys from body, query and params (NoSQL injection) plus `strictQuery` · 100 kB JSON body limit · image
signature (magic-byte) validation in addition to MIME type · password hash and token version never serialized ·
exact capture GPS hidden from public responses · safe error messages without stack traces in production.

## Tests

`npm test` starts a temporary in-memory MongoDB **replica set** (`mongodb-memory-server`) and never touches a real
database. The first run downloads a MongoDB binary (~100 MB). Cloudinary is mocked in tests.

Covered: registration and login, invalid/expired/revoked JWT, unauthorized and forbidden access, location creation,
GeoJSON order, geospatial nearby queries, pagination and filters, publication flow, presence verification failures,
the 20-ad limit, **concurrent publication** (parallel requests → exactly 20 succeed, with and without
transactions), concurrent approvals, expiration (immediate hiding and exactly-once decrement), deletion disappearing
from the map, marker colors, admin moderation, reports, user blocking, and image upload validation (type, signature,
size, ownership, deletion).

## Known limitations and next steps

- **Presence verification is client-reported.** Next: device attestation (Play Integrity / App Attest), signed
  captures, comparing captures with the surface's reference image, and movement-plausibility checks.
- AR rendering, AR anchors (`Location.anchorData` is reserved) and AI image generation are out of scope for this phase.
- Logout uses `tokenVersion` (revokes all of a user's sessions at once). Per-device sessions or refresh tokens and
  httpOnly cookies for the Next.js frontend can be added later.
- Text search uses a case-insensitive regex. Switch to Atlas Search for large volumes.
- Background jobs run in-process with `setInterval`. Exactly-once is guaranteed by atomic updates, but for
  many instances a dedicated worker or queue (e.g. Agenda/BullMQ) is cleaner.
- On a standalone MongoDB (no transactions), a crash between the status change and the counter update can
  over-count by one (never under-count). Use a replica set in production.
- `npm audit` reports moderate advisories in `swagger-jsdoc`'s transitive `glob`/`minimatch`. They are used only to read
  the project's own route files at startup, never on user input. Revisit when swagger-jsdoc publishes a fix.
- Rate limiting uses in-memory storage. Use a shared store (Redis) when running several instances.
