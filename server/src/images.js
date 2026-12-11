import multer from 'multer';
import crypto from 'node:crypto';
import { saveFile, openFile } from './storage.js';

/**
 * Pictures the administrator uploads: a project's photograph, a unit's photograph and the
 * picture at the top of the app. They are stored beside the documents, under a name that
 * changes with every upload, so a link to one can be kept by a phone or browser for good.
 */
export const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => (IMAGE_TYPES[file.mimetype] ? cb(null, true) : cb(new Error('Use a JPEG, PNG or WebP picture.'))),
});

/** Wraps a route that receives one picture in the "image" field. An unusable upload is answered here. */
export const withImage = (handler) => (req, res, next) => {
  upload.single('image')(req, res, async (err) => {
    try {
      if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'The picture is larger than 8 MB' : err.message });
      if (!req.file) return res.status(400).json({ error: 'No picture uploaded' });
      await handler(req, res);
    } catch (e) {
      next(e);
    }
  });
};

/** Saves an uploaded picture and returns the name it was stored under, e.g. "unit-13-…​.jpg". */
export async function storeImage(prefix, file) {
  const fileName = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${IMAGE_TYPES[file.mimetype]}`;
  await saveFile(fileName, file.buffer, file.mimetype);
  return fileName;
}

/** Streams a stored picture. `shared` lets anyone's cache keep it: only for pictures that need no sign-in. */
export async function sendImage(res, fileName, { shared = false } = {}) {
  const stream = fileName ? await openFile(fileName) : null;
  if (!stream) return res.status(404).json({ error: 'No picture' });
  res.setHeader('Content-Type', Object.keys(IMAGE_TYPES).find(t => fileName.endsWith(IMAGE_TYPES[t])) || 'image/jpeg');
  res.setHeader('Cache-Control', `${shared ? 'public' : 'private'}, max-age=31536000, immutable`); // the link changes with the picture
  stream.on('error', (e) => { console.error(e); if (!res.headersSent) res.status(500).end(); else res.end(); });
  stream.pipe(res);
}

/** Swaps a unit's stored file name for the link its picture is served at. */
export const unitPicture = ({ image_file, ...item }) => ({
  ...item, image_url: image_file ? `/api/items/${item.id}/image?v=${encodeURIComponent(image_file)}` : null,
});
