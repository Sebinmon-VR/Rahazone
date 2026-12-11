import { Router } from 'express';
import { requireAuth, requireAdmin } from '../auth.js';
import { cached } from '../cache.js';
import { deleteFiles } from '../storage.js';
import { withImage, storeImage, sendImage } from '../images.js';
import { coverUrl, getSetting, setSetting } from './settings.js';

/**
 * What the app shows before anyone has signed in: the company's name and the picture at the top
 * of the sign-in screen. Reading it needs no login; only the administrator can change it.
 */
const r = Router();

const cover = () => cached('branding:cover', () => getSetting('cover_file'), 60_000);

r.get('/', async (_req, res) => {
  const [file, company] = await Promise.all([cover(), cached('branding:company', () => getSetting('company_name'), 60_000)]);
  res.json({ company_name: company || 'Rahazone', cover_url: coverUrl(file) });
});

r.get('/cover', async (_req, res) => sendImage(res, await cover(), { shared: true }));

r.post('/cover', requireAuth, requireAdmin, withImage(async (req, res) => {
  const before = await getSetting('cover_file');
  const fileName = await storeImage('cover', req.file);
  await setSetting('cover_file', fileName);
  if (before) await deleteFiles([before]);
  res.status(201).json({ cover_url: coverUrl(fileName) });
}));

r.delete('/cover', requireAuth, requireAdmin, async (_req, res) => {
  const before = await getSetting('cover_file');
  await setSetting('cover_file', null);
  if (before) await deleteFiles([before]);
  res.json({ ok: true });
});

export default r;
