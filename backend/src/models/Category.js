import mongoose from 'mongoose';

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true, maxlength: 60 },
    slug: { type: String, required: true, trim: true, lowercase: true, unique: true, match: /^[a-z0-9-]+$/ },
    description: { type: String, trim: true, maxlength: 300 },
    icon: { type: String, trim: true, maxlength: 100 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

export const slugify = (text) =>
  String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const DEFAULT_CATEGORIES = [
  { name: 'Services', icon: 'wrench', description: 'Repairs, cleaning, beauty and other services' },
  { name: 'Jobs', icon: 'briefcase', description: 'Vacancies and job offers' },
  { name: 'Real Estate', icon: 'home', description: 'Rent and sale of property' },
  { name: 'Buy and Sell', icon: 'tag', description: 'Goods for sale and wanted items' },
  { name: 'Education', icon: 'book', description: 'Courses, tutoring and lessons' },
  { name: 'Transport', icon: 'car', description: 'Vehicles, rides and delivery' },
  { name: 'Other', icon: 'dots', description: 'Everything else' },
].map((c) => ({ ...c, slug: slugify(c.name) }));

const Category = mongoose.model('Category', categorySchema);
export default Category;
