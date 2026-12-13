import multer from 'multer';
import config from '../config/env.js';
import ApiError from '../utils/ApiError.js';

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Файл хранится только в памяти (буфер) до загрузки в Cloudinary.
 * Проверка MIME-типа здесь — первая линия; содержимое (сигнатура файла)
 * дополнительно проверяется в upload.service.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.upload.maxSizeMb * 1024 * 1024,
    files: 1,
    fields: 20,
  },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
      return cb(ApiError.badRequest('Unsupported file type. Allowed: JPG, JPEG, PNG, WEBP'));
    }
    cb(null, true);
  },
});

export const uploadSingleImage = upload.single('image');
