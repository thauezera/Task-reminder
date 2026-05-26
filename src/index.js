import { config } from './config.js';
import { logger } from './logger.js';
import { startScheduler } from './scheduler.js';
import { createServer } from './server.js';

const app = createServer(config);
const stopScheduler = startScheduler(config);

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

const shutdown = (signal) => {
  logger.info({ signal }, 'Encerrando worker');
  stopScheduler();
  server.close(() => {
    logger.info('HTTP server finalizado');
    process.exit(0);
  });

  setTimeout(() => {
    logger.error('Forçando encerramento');
    process.exit(1);
  }, 8000).unref();
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
