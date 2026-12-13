import * as publicationService from '../services/publication.service.js';
import ApiResponse from '../utils/ApiResponse.js';
import asyncHandler from '../utils/asyncHandler.js';

/**
 * Загрузка изображения возможна только в рамках сессии публикации:
 *  purpose=capture — снимок поверхности камерой приложения + метаданные;
 *  purpose=content — изображение объявления (в т.ч. AI-сгенерированное).
 */
export const uploadImage = asyncHandler(async (req, res) => {
  const { publicationSessionId, purpose, ...metadata } = req.validated.body;
  const session =
    purpose === 'capture'
      ? await publicationService.attachCaptureImage(req.user, publicationSessionId, req.file, metadata)
      : await publicationService.attachContentImage(req.user, publicationSessionId, req.file);

  const image = purpose === 'capture' ? session.captureImage : session.contentImage;
  ApiResponse.created(
    res,
    {
      publicationSessionId: session._id,
      purpose,
      imageUrl: image.url,
      imagePublicId: image.publicId,
      sessionStatus: session.status,
      verification: purpose === 'capture' ? session.verification : undefined,
    },
    'Image uploaded'
  );
});

export const deleteImage = asyncHandler(async (req, res) => {
  const { publicationSessionId, purpose } = req.validated.body;
  const session = await publicationService.removeSessionImage(req.user, publicationSessionId, purpose);
  ApiResponse.ok(res, { publicationSessionId: session._id, sessionStatus: session.status }, 'Image deleted');
});
