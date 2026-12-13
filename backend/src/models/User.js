import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

// В тестах уменьшаем стоимость хеширования, чтобы ускорить прогон
const SALT_ROUNDS = process.env.NODE_ENV === 'test' ? 4 : 12;

export const USER_ROLES = ['user', 'admin'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      minlength: 3,
      maxlength: 30,
      match: /^[a-z0-9_.]+$/,
    },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 254 },
    password: { type: String, required: true, minlength: 8, select: false },
    phone: { type: String, trim: true, maxlength: 20 },
    avatar: { type: String, trim: true, maxlength: 500 },
    role: { type: String, enum: USER_ROLES, default: 'user' },
    isBlocked: { type: Boolean, default: false },
    blockedReason: { type: String, maxlength: 500 },
    reputationScore: { type: Number, default: 0 },
    // Увеличивается при logout/смене пароля — инвалидирует ранее выданные JWT
    tokenVersion: { type: Number, default: 0, select: false },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => {
        delete ret.password;
        delete ret.tokenVersion;
        delete ret.__v;
        return ret;
      },
    },
  }
);

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

const User = mongoose.model('User', userSchema);
export default User;
