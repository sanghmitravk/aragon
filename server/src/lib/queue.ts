import PgBoss from 'pg-boss';
import { env } from '../config/env.js';
import { logger } from './logger.js';

export const PROCESS_IMAGE_QUEUE = 'process-image';

export interface ProcessImageJob {
  imageId: string;
}

const RETRY_LIMIT = 3;

let bossPromise: Promise<PgBoss> | null = null;

export function getBoss(): Promise<PgBoss> {
  if (!bossPromise) {
    bossPromise = (async () => {
      const boss = new PgBoss({ connectionString: env.DATABASE_URL, schema: 'pgboss' });
      boss.on('error', (err) => logger.error({ err }, 'pg-boss error'));
      await boss.start();
      await boss.createQueue(PROCESS_IMAGE_QUEUE, {
        name: PROCESS_IMAGE_QUEUE,
        retryLimit: RETRY_LIMIT,
        retryDelay: 5,
        retryBackoff: true,
        expireInMinutes: 5,
      });
      return boss;
    })();
  }
  return bossPromise;
}

export async function enqueueProcessImage(imageId: string): Promise<void> {
  const boss = await getBoss();
  // singletonKey makes a repeated /complete call a no-op while the job is queued.
  await boss.send(PROCESS_IMAGE_QUEUE, { imageId } satisfies ProcessImageJob, {
    singletonKey: imageId,
  });
}

export async function stopBoss(): Promise<void> {
  if (!bossPromise) return;
  const boss = await bossPromise;
  await boss.stop({ graceful: true, timeout: 10_000 });
  bossPromise = null;
}
