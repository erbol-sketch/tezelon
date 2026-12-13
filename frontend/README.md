# TezElon — frontend

Next.js 16 (App Router, Cache Components) + React 19 + TypeScript + Tailwind 4. Работает только через REST API backend (`../backend`).

## Локальный запуск обоих проектов

```bash
# 1. Backend (порт 5000). Фоновые задачи можно выключить на время разработки:
cd backend
npm install
npm run dev                 # или: JOBS_ENABLED=false npm run dev  (bash)

# 2. Frontend (порт 3000) — во втором терминале
cd frontend
cp .env.example .env.local  # NEXT_PUBLIC_API_URL=http://localhost:5000/api/v1
npm install
npm run dev                 # http://localhost:3000
```

`http://localhost:3000` уже разрешён в `CLIENT_URL` backend. Камера и геолокация (публикация) работают только в защищённом контексте: `localhost` или `https`. С телефона по IP локальной сети нужен https.

Проверки: `npm run lint`, `npm run typecheck`, `npm run build`.

## Что откуда берётся

| Раздел | Источник |
|---|---|
| Главная: свежие объявления | `GET /advertisements` (на сервере, в Suspense) |
| Превью карты, карта `/map` | `GET /map/advertisements`; список у карты — `GET /advertisements?locationId&q&categoryId&type` |
| Объявление `/ads/[id]` | `GET /advertisements/:id` (публично на сервере; автору неопубликованного — повтор с токеном) |
| Категории | `GET /categories` (названия переводятся на русский по slug) |
| Вход, регистрация, профиль | `/auth/login`, `/auth/register`, `/auth/me`, `/auth/logout`, `/users/me/advertisements` |
| Публикация `/publish` | `/locations/nearby`, `POST /publications`, `POST /upload/image` (capture + content), `POST /advertisements` |
| Избранное | **localStorage**: endpoint избранного в backend нет; объявления загружаются по id |

JWT хранится в `localStorage` (backend отдаёт токен в теле ответа). Просроченный токен удаляется до запроса; ответ 401 на запрос с токеном (истёк или отозван) переводит интерфейс в состояние «не вошёл».

## Структура

```
src/
  app/          страницы (App Router)
  components/   UI (ui/, layout/, ads/, map/, home/, auth/, publish/)
  hooks/        useApiQuery, useAuth (AuthProvider), useFavorites
  lib/          api/client.ts (apiFetch), api/errors.ts, auth/tokenStore.ts, geo, geolocation, format
  services/     функции обращения к endpoint'ам backend
  types/        domain.ts — типы API, api.ts — конверт ответа
  mocks/        прежние mock-данные (страницами больше не используются)
```
