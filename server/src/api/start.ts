import type { Server } from 'node:http';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { getBoss } from '../lib/queue.js';
import { createApp } from './app.js';

export async function startApi(): Promise<Server> {
  await getBoss();

  return await new Promise((resolve) => {
    const server = createApp().listen(env.PORT, () => {
      logger.info(`API listening on http://localhost:${env.PORT}`);
      resolve(server);
    });
  });
}

export function stopApi(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}
