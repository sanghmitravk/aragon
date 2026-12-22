import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as images from '../services/imageService.js';
import { createUploadsBody, idParams } from './schemas.js';

const uploadLimiter = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many upload requests, slow down' } },
});

export const router = Router();

router.post('/photo-sets', async (_req, res) => {
  res.status(201).json(await images.createPhotoSet());
});

router.get('/photo-sets/:id', async (req, res) => {
  const { id } = idParams.parse(req.params);
  res.json(await images.getPhotoSet(id));
});

router.post('/photo-sets/:id/images', uploadLimiter, async (req, res) => {
  const { id } = idParams.parse(req.params);
  const body = createUploadsBody.parse(req.body);
  res.status(201).json(await images.createUploads(id, body));
});

router.post('/images/:id/complete', uploadLimiter, async (req, res) => {
  const { id } = idParams.parse(req.params);
  res.status(202).json(await images.completeUpload(id));
});

router.get('/images/:id', async (req, res) => {
  const { id } = idParams.parse(req.params);
  res.json(await images.getImage(id));
});

router.delete('/images/:id', async (req, res) => {
  const { id } = idParams.parse(req.params);
  await images.deleteImage(id);
  res.status(204).end();
});
