import { config } from './config.js';
import { startWebhookEventsPurgeJob } from './db.js';
import { logger } from './logger.js';
import { startScheduler } from './scheduler.js';
import { createServer } from './server.js';

const app = createServer(config);
const scheduler = startScheduler(config);
const stopWebhookPurge = startWebhookEventsPurgeJob({
  ttlDays: config.webhookEventsTtlDays,
  intervalMs: config.webhookEventsPurgeIntervalMs,
  logger,
});

const server = app.listen(config.port, () => {
  logger.info(
    {
      port: config.port,
      scanIntervalSeconds: config.scanIntervalSeconds,
      timezone: config.timezone,
      locationId: config.subaccountLocationId,
    },
    'Worker iniciado'
  );
});

let isShuttingDown = false;

const shutdown = async (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info({ signal }, 'Encerrando worker');

  scheduler.stop();
  stopWebhookPurge();

  try {
    await scheduler.waitForIdle();
  } catch (error) {
    logger.error({ error }, 'Erro aguardando scheduler finalizar');
  }

  server.close(() => {
    logger.info('HTTP server finalizado');
    process.exit(0);
  });

  setTimeout(() => {
    logger.error('Forçando encerramento');
    process.exit(1);
  }, 8000).unref();
};

process.on('SIGINT', () => {
  shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
