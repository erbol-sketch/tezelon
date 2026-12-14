import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import Notification from "../src/models/Notification.js";
import NotificationBroadcast from "../src/models/NotificationBroadcast.js";
import User from "../src/models/User.js";
import { BROADCAST_BATCH_SIZE } from "../src/services/notification.service.js";
import { api, auth, createUser } from "./helpers.js";

const BROADCAST = "/api/v1/admin/notifications/broadcast";
let keySeq = 0;
const payload = (overrides = {}) => ({ title: "Обновление TezElon", message: "Новые поверхности на карте.", idempotencyKey: `test-key-${++keySeq}-${Date.now()}`, ...overrides });
const send = (token, body = payload()) => api().post(BROADCAST).set(auth(token)).send(body);
const unread = async (token) => (await api().get("/api/v1/notifications/unread-count").set(auth(token)).expect(200)).body.data.count;

describe("Notifications: admin broadcast", () => {
  it("requires authentication and the admin role; nothing is stored for a regular user", async () => {
    const { token } = await createUser();
    await api().post(BROADCAST).send(payload()).expect(401);
    const res = await send(token);
    expect(res.status).toBe(403);
    await api().get("/api/v1/admin/notifications/broadcasts").set(auth(token)).expect(403);
    expect(await NotificationBroadcast.countDocuments()).toBe(0);
    expect(await Notification.countDocuments()).toBe(0);
  });

  it("delivers one notification to every registered, not blocked user (including admins)", async () => {
    const admin = await createUser({ role: "admin" });
    const a = await createUser();
    const b = await createUser();
    await createUser({ isBlocked: true });

    const res = await send(admin.token, payload({ title: "  Привет  ", message: "Текст" }));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ title: "Привет", status: "completed", recipientsCount: 3 });
    expect(res.body.data.idempotencyKey).toBeDefined(); // ответ автору; в истории ключ скрыт

    for (const u of [admin, a, b]) {
      const list = await api().get("/api/v1/notifications").set(auth(u.token)).expect(200);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0]).toMatchObject({ title: "Привет", message: "Текст", readAt: null });
      expect(list.body.data[0].user).toBeUndefined();
      expect(list.body.meta.unreadCount).toBe(1);
    }
    expect(await Notification.countDocuments()).toBe(3);

    const history = await api().get("/api/v1/admin/notifications/broadcasts").set(auth(admin.token)).expect(200);
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0].idempotencyKey).toBeUndefined();
    expect(history.body.data[0].createdBy.name).toBe(admin.user.name);
  });

  it("validates title, message and idempotencyKey", async () => {
    const { token } = await createUser({ role: "admin" });
    const tooLong = await send(token, payload({ title: "x".repeat(101), message: "y".repeat(1001) }));
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.errors.map((e) => e.field).sort()).toEqual(["message", "title"]);
    expect((await send(token, payload({ message: "   " }))).status).toBe(400);
    expect((await send(token, payload({ idempotencyKey: undefined }))).status).toBe(400);
    expect((await send(token, payload({ idempotencyKey: "bad key!" }))).status).toBe(400);
    expect(await Notification.countDocuments()).toBe(0);
  });

  it("does not send twice for a repeated request; a reused key with other text is rejected", async () => {
    const admin = await createUser({ role: "admin" });
    await createUser();
    const body = payload();
    const first = await send(admin.token, body);
    expect(first.status).toBe(201);
    const again = await send(admin.token, body);
    expect(again.status).toBe(200);
    expect(again.body.data._id).toBe(first.body.data._id);
    const parallel = await Promise.all([send(admin.token, body), send(admin.token, body)]);
    expect(parallel.map((r) => r.status)).toEqual([200, 200]);
    expect(await NotificationBroadcast.countDocuments()).toBe(1);
    expect(await Notification.countDocuments()).toBe(2);

    const reused = await send(admin.token, { ...body, message: "Другой текст" });
    expect(reused.status).toBe(409);
    expect(reused.body.code).toBe("IDEMPOTENCY_KEY_REUSED");
  });

  it("completes an interrupted broadcast on retry without duplicates and without later-registered users", async () => {
    const admin = await createUser({ role: "admin" });
    const a = await createUser();
    const b = await createUser();
    const body = payload();
    // Сбой после доставки части получателей
    const broadcast = await NotificationBroadcast.create({ ...body, createdBy: admin.user._id, status: "failed", createdAt: new Date(Date.now() + 1000) });
    await Notification.create({ user: a.user._id, broadcast: broadcast._id, title: body.title, message: body.message });
    await new Promise((r) => setTimeout(r, 1100));
    const late = await createUser();

    const res = await send(admin.token, body);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: "completed", recipientsCount: 3 });
    expect(await Notification.countDocuments({ broadcast: broadcast._id, user: a.user._id })).toBe(1);
    expect(await unread(b.token)).toBe(1);
    expect(await unread(late.token)).toBe(0);
  });

  it(`writes in batches of ${BROADCAST_BATCH_SIZE} and reaches every user`, async () => {
    const admin = await createUser({ role: "admin" });
    const n = BROADCAST_BATCH_SIZE * 2 + 37;
    const now = new Date(Date.now() - 1000);
    await User.collection.insertMany(
      Array.from({ length: n }, (_, i) => ({ name: `Bulk ${i}`, username: `bulk_${i}`, email: `bulk${i}@example.com`, password: "x", role: "user", isBlocked: false, createdAt: now, updatedAt: now }))
    );
    const spy = [];
    const original = Notification.bulkWrite.bind(Notification);
    Notification.bulkWrite = (ops, opts) => (spy.push(ops.length), original(ops, opts));
    try {
      const res = await send(admin.token);
      expect(res.status).toBe(201);
      expect(res.body.data.recipientsCount).toBe(n + 1);
    } finally {
      Notification.bulkWrite = original;
    }
    expect(Math.max(...spy)).toBeLessThanOrEqual(BROADCAST_BATCH_SIZE);
    expect(spy.reduce((x, y) => x + y, 0)).toBe(n + 1);
    expect(await Notification.countDocuments()).toBe(n + 1);
  });
});

describe("Notifications: recipient", () => {
  const setup = async () => {
    const admin = await createUser({ role: "admin" });
    const a = await createUser();
    const b = await createUser();
    await send(admin.token, payload({ title: "Первое" })).expect(201);
    await send(admin.token, payload({ title: "Второе" })).expect(201);
    return { admin, a, b };
  };

  it("requires authentication", async () => {
    await api().get("/api/v1/notifications").expect(401);
    await api().get("/api/v1/notifications/unread-count").expect(401);
    await api().patch("/api/v1/notifications/read-all").expect(401);
    await api().patch(`/api/v1/notifications/${new mongoose.Types.ObjectId()}/read`).expect(401);
  });

  it("lists only own notifications, newest first; a user id in the query is ignored", async () => {
    const { a, b } = await setup();
    const own = await api().get("/api/v1/notifications").set(auth(a.token)).expect(200);
    expect(own.body.data.map((n) => n.title)).toEqual(["Второе", "Первое"]);
    const spoof = await api().get(`/api/v1/notifications?user=${b.user._id}`).set(auth(a.token)).expect(200);
    const ownIds = (await Notification.find({ user: a.user._id }).lean()).map((n) => String(n._id)).sort();
    expect(spoof.body.data.map((n) => n._id).sort()).toEqual(ownIds);
  });

  it("marks as read, updates the unread counter and cannot touch someone else's notification", async () => {
    const { a, b } = await setup();
    expect(await unread(a.token)).toBe(2);
    const [first] = (await api().get("/api/v1/notifications").set(auth(a.token))).body.data;

    const foreign = await api().patch(`/api/v1/notifications/${first._id}/read`).set(auth(b.token));
    expect(foreign.status).toBe(404);
    expect((await Notification.findById(first._id).lean()).readAt).toBeNull();
    expect(await unread(b.token)).toBe(2);

    const read = await api().patch(`/api/v1/notifications/${first._id}/read`).set(auth(a.token)).expect(200);
    expect(read.body.data.readAt).toBeTypeOf("string");
    expect(await unread(a.token)).toBe(1);
    const again = await api().patch(`/api/v1/notifications/${first._id}/read`).set(auth(a.token)).expect(200);
    expect(again.body.data.readAt).toBe(read.body.data.readAt);
    await api().patch("/api/v1/notifications/not-an-id/read").set(auth(a.token)).expect(400);

    const all = await api().patch("/api/v1/notifications/read-all").set(auth(a.token)).expect(200);
    expect(all.body.data.updated).toBe(1);
    expect(await unread(a.token)).toBe(0);
    expect(await unread(b.token)).toBe(2);
  });

  it("keeps notifications and their read state after logout and a new login", async () => {
    const { a } = await setup();
    const [first] = (await api().get("/api/v1/notifications").set(auth(a.token))).body.data;
    await api().patch(`/api/v1/notifications/${first._id}/read`).set(auth(a.token)).expect(200);
    await api().post("/api/v1/auth/logout").set(auth(a.token)).expect(200);
    await api().get("/api/v1/notifications").set(auth(a.token)).expect(401);

    const login = await api().post("/api/v1/auth/login").send({ email: a.user.email, password: a.password }).expect(200);
    const list = await api().get("/api/v1/notifications").set(auth(login.body.data.token)).expect(200);
    expect(list.body.data).toHaveLength(2);
    expect(list.body.meta.unreadCount).toBe(1);
  });
});
