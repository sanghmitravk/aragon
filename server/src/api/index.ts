import { prisma } from '../lib/db.js';
import { logger } from '../lib/logger.js';
import { stopBoss } from '../lib/queue.js';
import { startApi, stopApi } from './start.js';

const server = await startApi();

const shutdown = async (signal: string) => {
  logger.info({ signal }, 'Shutting down API');
  await stopApi(server);
  await stopBoss();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
