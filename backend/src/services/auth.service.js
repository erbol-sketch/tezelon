import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import generateToken from '../utils/generateToken.js';

export const toSafeUser = (user) => {
  const obj = typeof user.toJSON === 'function' ? user.toJSON() : { ...user };
  delete obj.password;
  delete obj.tokenVersion;
  delete obj.__v;
  return obj;
};

export const register = async ({ name, username, email, password, phone }) => {
  const existing = await User.findOne({ $or: [{ email }, { username }] }).select('email username').lean();
  if (existing) {
    const field = existing.email === email ? 'email' : 'username';
    throw ApiError.conflict(`This ${field} is already registered`);
  }

  const user = await User.create({ name, username, email, password, phone });
  return { user: toSafeUser(user), token: generateToken(user) };
};

export const login = async ({ email, password }) => {
  const user = await User.findOne({ email }).select('+password +tokenVersion');
  // Одинаковое сообщение для неверного email и пароля — не раскрываем, существует ли аккаунт
  const valid = user ? await user.comparePassword(password) : false;
  if (!user || !valid) throw ApiError.unauthorized('Invalid email or password');
  if (user.isBlocked) throw ApiError.forbidden('Account is blocked');

  return { user: toSafeUser(user), token: generateToken(user) };
};

/** Logout: инвалидирует все выданные пользователю JWT (увеличение tokenVersion). */
export const logout = async (userId) => {
  await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
};
