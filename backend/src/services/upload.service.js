import {
  destroyFromCloudinary,
  isCloudinaryConfigured,
  uploadBufferToCloudinary,
} from '../config/cloudinary.js';
import ApiError from '../utils/ApiError.js';

/**
 * Проверка содержимого файла по сигнатуре (magic bytes), а не только
 * по заявленному клиентом MIME-типу.
 */
const SIGNATURES = {
  'image/jpeg': (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) =>
    b.length > 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a,
  'image/webp': (b) =>
    b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
};

export const detectImageType = (buffer) => {
  for (const [mime, check] of Object.entries(SIGNATURES)) {
    if (check(buffer)) return mime;
  }
  return null;
};

export const validateImageFile = (file) => {
  if (!file || !file.buffer?.length) throw ApiError.badRequest('Image file is required (field "image")');
  const detected = detectImageType(file.buffer);
  if (!detected) throw ApiError.badRequest('File content is not a valid JPG, PNG or WEBP image');
  if (detected !== file.mimetype) {
    throw ApiError.badRequest('File content does not match its declared type');
  }
  return detected;
};

export const ensureStorageConfigured = () => {
  if (!isCloudinaryConfigured()) {
    throw ApiError.serviceUnavailable(
      'Image storage is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.'
    );
  }
};

export const uploadImage = async (file) => {
  ensureStorageConfigured();
  validateImageFile(file);
  try {
    return await uploadBufferToCloudinary(file.buffer);
  } catch (err) {
    console.error('[upload] Cloudinary upload failed:', err?.message);
    throw new ApiError(502, 'Image upload failed. Please try again.');
  }
};

/** Удаление изображения. Ошибки логируются, но не ломают основной сценарий. */
export const deleteImage = async (publicId) => {
  if (!publicId || !isCloudinaryConfigured()) return false;
  try {
    return await destroyFromCloudinary(publicId);
  } catch (err) {
    console.error(`[upload] Failed to delete image ${publicId}:`, err?.message);
    return false;
  }
};
