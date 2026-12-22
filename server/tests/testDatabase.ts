import { userInfo } from 'node:os';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  `postgresql://${userInfo().username}@localhost:5432/aragon_test?schema=public`;
