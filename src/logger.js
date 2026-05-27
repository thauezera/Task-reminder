import pino from 'pino';
import { config } from './config.js';

export const logger = pino({
  level: config.logLevel,
  redact: {
    paths: [
      'req.body',
      'body',
      'payload',
      '*.payload',
      'payload.ownerEmail',
      'payload.ownerPhone',
      'payload.contactPhone',
      'payload.user.email',
      'payload.user.phone',
      'context.owner.email',
      'context.owner.phone',
      '*.ownerEmail',
      '*.ownerPhone',
      '*.contactPhone',
      'ghlApiToken',
      'wazzapApiKey',
      'config.ghlApiToken',
      'config.wazzapApiKey',
    ],
    censor: '[Redacted]',
  },
  transport:
    process.env.NODE_ENV === 'production'
      ? undefined
      : {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'SYS:standard' },
        },
});
