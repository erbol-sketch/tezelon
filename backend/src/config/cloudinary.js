import { v2 as cloudinary } from 'cloudinary';
import config from './env.js';

const { cloudName, apiKey, apiSecret } = config.cloudinary;
const configured = Boolean(cloudName && apiKey && apiSecret);

if (configured) {
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
}

export const isCloudinaryConfigured = () => configured;

/**
 * Загрузка буфера изображения в Cloudinary (без сохранения файла на диск
 * и без хранения бинарных данных в MongoDB).
 */
export const uploadBufferToCloudinary = (buffer, options = {}) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: config.cloudinary.folder,
        resource_type: 'image',
        allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
        ...options,
      },
      (error, result) => {
        if (error) return reject(error);
        resolve({ url: result.secure_url, publicId: result.public_id });
      }
    );
    stream.end(buffer);
  });

export const destroyFromCloudinary = async (publicId) => {
  const result = await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
  return result?.result === 'ok' || result?.result === 'not found';
};
