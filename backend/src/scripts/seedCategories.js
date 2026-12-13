import { connectDB, disconnectDB } from '../config/db.js';
import Category from '../models/Category.js';
import { ensureDefaultCategories } from '../services/category.service.js';

try {
  await connectDB();
  await ensureDefaultCategories();
  const count = await Category.countDocuments();
  console.log(`[seed] default categories ensured (${count} categories in database)`);
} catch (err) {
  console.error('[seed] failed:', err.message);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
