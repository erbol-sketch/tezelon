/**
 * Назначает роль admin существующему пользователю.
 * Использование: npm run make-admin -- user@example.com
 */
import { connectDB, disconnectDB } from '../config/db.js';
import User from '../models/User.js';

const email = process.argv[2]?.trim().toLowerCase();

if (!email) {
  console.error('Usage: npm run make-admin -- <email>');
  process.exit(1);
}

try {
  await connectDB();
  const user = await User.findOneAndUpdate({ email }, { $set: { role: 'admin' } }, { returnDocument: 'after' });
  if (!user) {
    console.error(`[make-admin] user with email ${email} not found`);
    process.exitCode = 1;
  } else {
    console.log(`[make-admin] ${user.username} is now an admin`);
  }
} catch (err) {
  console.error('[make-admin] failed:', err.message);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
