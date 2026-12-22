import { prisma } from './lib/db.js';
import { logger } from './lib/logger.js';
import { stopBoss } from './lib/queue.js';
import { startApi, stopApi } from './api/start.js';
import { startWorker } from './worker/start.js';

const server = await startApi();
await startWorker();
logger.info('API and worker started in one process');

const shutdown = async (signal: string) => {
  logger.info({ signal }, 'Shutting down API and worker');
  await stopApi(server);
  await stopBoss();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
