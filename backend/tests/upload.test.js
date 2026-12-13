import { describe, expect, it } from 'vitest';
import * as cloudinary from '../src/config/cloudinary.js';
import PublicationSession from '../src/models/PublicationSession.js';
import {
  PNG_1X1,
  api,
  auth,
  captureFields,
  createApprovedLocation,
  createUser,
  startSession,
  uploadCapture,
  uploadContent,
} from './helpers.js';

const setup = async () => {
  const admin = await createUser({ role: 'admin' });
  const author = await createUser();
  const location = await createApprovedLocation(admin.token);
  const session = await startSession(author.token, location._id);
  return { author, location, session };
};

describe('Image upload validation', () => {
  it('uploads a valid PNG capture to the image storage', async () => {
    const { author, location, session } = await setup();
    const res = await uploadCapture(author.token, session._id, captureFields(location));
    expect(res.status).toBe(201);
    expect(res.body.data.imageUrl).toMatch(/^https:\/\/res\.cloudinary\.com\//);
    expect(res.body.data.imagePublicId).toBeTypeOf('string');
    expect(cloudinary.uploadBufferToCloudinary).toHaveBeenCalled();

    // В MongoDB хранится только URL и publicId, не бинарные данные
    const stored = await PublicationSession.findById(session._id).lean();
    expect(stored.captureImage).toEqual({ url: res.body.data.imageUrl, publicId: res.body.data.imagePublicId });
  });

  it('rejects unsupported MIME types', async () => {
    const { author, location, session } = await setup();
    const res = await uploadCapture(
      author.token,
      session._id,
      captureFields(location),
      Buffer.from('GIF89a....'),
      'image.gif',
      'image/gif'
    );
    expect(res.status).toBe(400);
  });

  it('rejects files whose content does not match an image signature', async () => {
    const { author, location, session } = await setup();
    const fake = Buffer.from('<?php echo "not an image"; ?>');
    const res = await uploadCapture(author.token, session._id, captureFields(location), fake, 'evil.png', 'image/png');
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/not a valid/i);
  });

  it('rejects content that does not match the declared type', async () => {
    const { author, location, session } = await setup();
    const res = await uploadCapture(author.token, session._id, captureFields(location), PNG_1X1, 'x.jpg', 'image/jpeg');
    expect(res.status).toBe(400);
  });

  it('rejects files larger than 5 MB', async () => {
    const { author, location, session } = await setup();
    const big = Buffer.concat([PNG_1X1, Buffer.alloc(5 * 1024 * 1024 + 10)]);
    const res = await uploadCapture(author.token, session._id, captureFields(location), big);
    expect(res.status).toBe(413);
  });

  it('requires a file, a session and authentication', async () => {
    const { author, location, session } = await setup();
    const noFile = await api()
      .post('/api/v1/upload/image')
      .set(auth(author.token))
      .field('publicationSessionId', session._id)
      .field('purpose', 'content');
    expect(noFile.status).toBe(400);

    const noSession = await api()
      .post('/api/v1/upload/image')
      .set(auth(author.token))
      .field('purpose', 'content')
      .attach('image', PNG_1X1, { filename: 'a.png', contentType: 'image/png' });
    expect(noSession.status).toBe(400);

    const anon = await api()
      .post('/api/v1/upload/image')
      .field('publicationSessionId', session._id)
      .field('purpose', 'capture')
      .attach('image', PNG_1X1, { filename: 'a.png', contentType: 'image/png' });
    expect(anon.status).toBe(401);

    const missingMeta = await api()
      .post('/api/v1/upload/image')
      .set(auth(author.token))
      .field('publicationSessionId', session._id)
      .field('purpose', 'capture')
      .attach('image', PNG_1X1, { filename: 'a.png', contentType: 'image/png' });
    expect(missingMeta.status).toBe(400);
    expect(location).toBeDefined();
  });

  it("cannot upload into another user's session", async () => {
    const { location, session } = await setup();
    const intruder = await createUser();
    const res = await uploadCapture(intruder.token, session._id, captureFields(location));
    expect(res.status).toBe(422);
  });

  it('deletes an uploaded image from the session and the storage', async () => {
    const { author, location, session } = await setup();
    await uploadCapture(author.token, session._id, captureFields(location)).expect(201);
    const content = await uploadContent(author.token, session._id);
    expect(content.status).toBe(201);

    const del = await api()
      .delete('/api/v1/upload/image')
      .set(auth(author.token))
      .send({ publicationSessionId: session._id, purpose: 'capture' });
    expect(del.status).toBe(200);
    expect(del.body.data.sessionStatus).toBe('started');
    expect(cloudinary.destroyFromCloudinary).toHaveBeenCalled();

    const stored = await PublicationSession.findById(session._id).lean();
    expect(stored.captureImage).toBeUndefined();
    expect(stored.contentImage).toBeDefined();
  });

  it('returns 503 when image storage is not configured', async () => {
    const { author, location, session } = await setup();
    cloudinary.isCloudinaryConfigured.mockReturnValueOnce(false);
    const res = await uploadCapture(author.token, session._id, captureFields(location));
    expect(res.status).toBe(503);
  });
});
