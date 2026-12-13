import mongoose from 'mongoose';
import { isValidLatitude, isValidLongitude } from '../utils/geo.js';

/**
 * GeoJSON Point. Порядок координат строго [longitude, latitude].
 */
const pointSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (v) => Array.isArray(v) && v.length === 2 && isValidLongitude(v[0]) && isValidLatitude(v[1]),
        message: 'coordinates must be [longitude, latitude] within valid ranges',
      },
    },
  },
  { _id: false }
);

export default pointSchema;
