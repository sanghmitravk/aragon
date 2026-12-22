import { ImageStatus } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../lib/db.js';
import { loadFaceModel } from '../lib/faceModel.js';
import { logger } from '../lib/logger.js';
import { getBoss, PROCESS_IMAGE_QUEUE, stopBoss, type ProcessImageJob } from '../lib/queue.js';
import { deleteObjects } from '../lib/s3.js';
import { markFailed, processImage } from './processImage.js';

const CLEANUP_QUEUE = 'cleanup-stale-uploads';

await loadFaceModel();
const boss = await getBoss();

for (let i = 0; i < env.WORKER_CONCURRENCY; i++) {
  await boss.work<ProcessImageJob>(
    PROCESS_IMAGE_QUEUE,
    { batchSize: 1, includeMetadata: true, pollingIntervalSeconds: 0.5 },
    async ([job]) => {
      if (!job) return;
      const { imageId } = job.data;
      try {
        await processImage(imageId);
      } catch (err) {
        logger.error({ err, imageId, attempt: job.retryCount + 1 }, 'Image processing failed');
        if (job.retryCount >= job.retryLimit) await markFailed(imageId, err);
        throw err;
      }
    },
  );
}

// Presigned uploads the browser never completed leave PENDING_UPLOAD rows (and maybe objects).
await boss.createQueue(CLEANUP_QUEUE, { name: CLEANUP_QUEUE });
await boss.schedule(CLEANUP_QUEUE, '0 * * * *');
await boss.work(CLEANUP_QUEUE, async () => {
  const stale = await prisma.image.findMany({
    where: {
      status: ImageStatus.PENDING_UPLOAD,
      deletedAt: null,
      createdAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    },
    select: { id: true, s3KeyOriginal: true },
    take: 1000,
  });
  if (stale.length === 0) return;
  await deleteObjects(stale.map((s) => s.s3KeyOriginal));
  await prisma.image.updateMany({
    where: { id: { in: stale.map((s) => s.id) } },
    data: { deletedAt: new Date() },
  });
  logger.info({ count: stale.length }, 'Cleaned up stale pending uploads');
});

logger.info({ concurrency: env.WORKER_CONCURRENCY }, 'Worker started');

const shutdown = async (signal: string) => {
  logger.info({ signal }, 'Shutting down worker');
  await stopBoss();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
