import type { Server } from 'http';
import { createApp } from './app';
import { connectDB, disconnectDB } from './config/db';
import { env } from './config/env';
import { logger } from './utils/logger';

let server: Server;

async function bootstrap() {
  await connectDB();
  server = createApp().listen(env.PORT, () => logger.info(`API listening on :${env.PORT} (${env.NODE_ENV})`));
}

async function shutdown(signal: string, code = 0) {
  logger.info(`${signal} received, shutting down gracefully`);
  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();
  try {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectDB();
  } finally {
    process.exit(code);
  }
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'Unhandled rejection');
  void shutdown('unhandledRejection', 1);
});
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception');
  void shutdown('uncaughtException', 1);
});

bootstrap().catch((err) => {
  logger.fatal({ err }, 'Failed to start server');
  process.exit(1);
});
