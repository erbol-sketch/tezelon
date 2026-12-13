import Advertisement from '../models/Advertisement.js';
import Category, { DEFAULT_CATEGORIES, slugify } from '../models/Category.js';
import ApiError from '../utils/ApiError.js';

/** Идемпотентно создаёт стартовые категории (без перезаписи существующих). */
export const ensureDefaultCategories = async () => {
  await Category.bulkWrite(
    DEFAULT_CATEGORIES.map((c) => ({
      updateOne: { filter: { slug: c.slug }, update: { $setOnInsert: c }, upsert: true },
    }))
  );
};

export const listCategories = ({ includeInactive = false } = {}) =>
  Category.find(includeInactive ? {} : { isActive: true })
    .sort({ name: 1 })
    .lean();

export const getActiveCategory = async (categoryId) => {
  const category = await Category.findOne({ _id: categoryId, isActive: true }).lean();
  if (!category) throw ApiError.unprocessable('Category not found or inactive');
  return category;
};

export const createCategory = async ({ name, description, icon, isActive }) =>
  Category.create({ name, slug: slugify(name), description, icon, isActive });

export const updateCategory = async (id, { name, description, icon, isActive }) => {
  const update = {};
  if (name !== undefined) Object.assign(update, { name, slug: slugify(name) });
  if (description !== undefined) update.description = description;
  if (icon !== undefined) update.icon = icon;
  if (isActive !== undefined) update.isActive = isActive;
  const category = await Category.findByIdAndUpdate(id, { $set: update }, { returnDocument: 'after', runValidators: true });
  if (!category) throw ApiError.notFound('Category not found');
  return category;
};

/** Категорию с объявлениями не удаляем физически, а деактивируем. */
export const deleteCategory = async (id) => {
  const category = await Category.findById(id);
  if (!category) throw ApiError.notFound('Category not found');
  const inUse = await Advertisement.exists({ category: id });
  if (inUse) {
    category.isActive = false;
    await category.save();
    return { deleted: false, deactivated: true };
  }
  await category.deleteOne();
  return { deleted: true, deactivated: false };
};
