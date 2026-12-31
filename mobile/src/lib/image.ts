import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

/**
 * Приводит изображение к JPEG ≤ maxSide px. Backend сверяет сигнатуру файла с заявленным
 * MIME-типом и принимает до 5 МБ, а iOS может отдать HEIC, а снимок AR — PNG.
 * Перекодирование меняет только формат и размер, не содержимое кадра.
 */
export async function toUploadJpeg(uri: string, maxSide = 2048, width?: number, height?: number) {
  const fileUri = uri.startsWith("file://") || uri.startsWith("content://") || uri.startsWith("ph://") ? uri : `file://${uri}`;
  const ctx = ImageManipulator.manipulate(fileUri);
  if (width && height && Math.max(width, height) > maxSide) {
    ctx.resize(width >= height ? { width: maxSide } : { height: maxSide });
  }
  const ref = await ctx.renderAsync();
  // Без размеров заранее: уменьшаем по факту
  if (!width || !height) {
    if (Math.max(ref.width, ref.height) > maxSide) {
      const ctx2 = ImageManipulator.manipulate(fileUri);
      ctx2.resize(ref.width >= ref.height ? { width: maxSide } : { height: maxSide });
      const ref2 = await ctx2.renderAsync();
      return (await ref2.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 })).uri;
    }
  }
  return (await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 })).uri;
}
