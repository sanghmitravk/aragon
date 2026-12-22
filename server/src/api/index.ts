import { env } from '../config/env.js';
import { prisma } from '../lib/db.js';
import { logger } from '../lib/logger.js';
import { getBoss, stopBoss } from '../lib/queue.js';
import { createApp } from './app.js';

await getBoss();

const server = createApp().listen(env.PORT, () => {
  logger.info(`API listening on http://localhost:${env.PORT}`);
});

const shutdown = async (signal: string) => {
  logger.info({ signal }, 'Shutting down API');
  server.close();
  await stopBoss();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
