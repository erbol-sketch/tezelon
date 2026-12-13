import mongoose from 'mongoose';
import config from '../config/env.js';
import pointSchema from './pointSchema.js';

export const SURFACE_TYPES = ['wall', 'pole', 'bus_stop', 'building', 'other'];
export const LOCATION_STATUSES = ['active', 'blocked'];
export const PERMISSION_STATUSES = ['pending', 'approved', 'rejected'];
// surface — поверхность, одобренная администратором (прежняя модель);
// group — динамическая группа объявлений, созданная пользователем при публикации
export const LOCATION_KINDS = ['surface', 'group'];

/**
 * Одна физическая рекламная поверхность (стена, столб, остановка...).
 * К одной поверхности может относиться несколько объявлений,
 * но не более maxAdvertisements (≤ 20) активных одновременно.
 */
const locationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 1000 },
    coordinates: { type: pointSchema, required: true },
    address: { type: String, trim: true, maxlength: 300 },
    surfaceType: { type: String, enum: SURFACE_TYPES, required: true },
    maxAdvertisements: {
      type: Number,
      default: () => config.maxLocationCapacity,
      min: 1,
      max: config.hardLocationCapacityLimit,
    },
    // Счётчик занятой ёмкости. Меняется только атомарно в lifecycle.service.
    activeAdvertisementsCount: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: LOCATION_STATUSES, default: 'active' },
    permissionStatus: { type: String, enum: PERMISSION_STATUSES, default: 'pending' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Зарезервировано для будущей AR-привязки (якоря, облачные anchor id и т.п.)
    anchorData: { type: mongoose.Schema.Types.Mixed, default: undefined },
    // Старые документы без поля читаются как surface (значение по умолчанию)
    kind: { type: String, enum: LOCATION_KINDS, default: 'surface' },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

locationSchema.index({ coordinates: '2dsphere' });
locationSchema.index({ status: 1, permissionStatus: 1, surfaceType: 1 });
locationSchema.index({ createdBy: 1 });

const Location = mongoose.model('Location', locationSchema);
export default Location;
