import { prisma } from '../lib/db.js';
import { logger } from '../lib/logger.js';
import { stopBoss } from '../lib/queue.js';
import { startWorker } from './start.js';

await startWorker();

const shutdown = async (signal: string) => {
  logger.info({ signal }, 'Shutting down worker');
  await stopBoss();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
