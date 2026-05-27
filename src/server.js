import express from 'express';
import { rateLimit } from 'express-rate-limit';
import pinoHttp from 'pino-http';
import { cancelReminder, isDuplicateEvent, upsertReminder } from './db.js';
import { logger } from './logger.js';
import {
  assertWebhookAuth,
  fingerprintPayload,
  parseGhlTaskEvent,
  toReminderRecord,
} from './webhook.js';

const TASK_CREATE_EVENTS = new Set(['TaskCreate', 'task.create', 'TASK_CREATE']);
const TASK_CANCEL_EVENTS = new Set(['TaskComplete', 'TaskDelete', 'task.complete', 'task.delete']);

export function createServer(config) {
  const app = express();
  const webhookLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: config.webhookRateLimitPerMinute,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(pinoHttp({ logger }));

  app.get('/health', (_req, res) => {
    res.status(200).json({ ok: true, service: 'ghl-task-reminder-worker' });
  });

  app.post('/webhooks/ghl/tasks', webhookLimiter, (req, res) => {
    try {
      if (!assertWebhookAuth(req, config)) {
        return res.status(401).json({ ok: false, message: 'Unauthorized webhook' });
      }

      const payload = req.body ?? {};
      if (config.logWebhookPayload) {
        logger.info({ payload }, 'Payload bruto recebido do webhook');
      }

      const event = parseGhlTaskEvent(payload);
      const hasSchedulableDueDate = Boolean(event.dueAt);

      if (TASK_CREATE_EVENTS.has(event.type) || hasSchedulableDueDate) {
        const reminder = toReminderRecord(event);
        const fingerprint = fingerprintPayload({
          type: event.type ?? 'implicit.upsert',
          taskId: reminder.taskId,
          dueDate: reminder.dueAtUtc,
          contactId: reminder.contactId,
        });
        const duplicated = isDuplicateEvent(fingerprint);
        if (duplicated) {
          return res.status(200).json({ ok: true, duplicated: true });
        }

        upsertReminder(reminder);
        logger.info(
          {
            eventType: event.type ?? 'implicit.upsert',
            usedFallbackTaskId: !event.taskId,
            taskId: reminder.taskId,
            dueAtUtc: reminder.dueAtUtc,
            remindAtUtc: reminder.remindAtUtc,
          },
          'Task agendada/reagendada para lembrete'
        );
        return res.status(200).json({ ok: true, action: 'scheduled' });
      }

      if (TASK_CANCEL_EVENTS.has(event.type)) {
        if (!event.taskId) {
          logger.warn({ payload, eventType: event.type }, 'Cancelamento ignorado por falta de taskId');
          return res.status(202).json({ ok: true, ignored: true });
        }
        cancelReminder(String(event.taskId));
        logger.info({ eventType: event.type, taskId: event.taskId }, 'Task cancelada/completa');
        return res.status(200).json({ ok: true, action: 'cancelled' });
      }

      logger.info({ eventType: event.type }, 'Evento recebido sem ação');
      return res.status(202).json({ ok: true, ignored: true, eventType: event.type });
    } catch (error) {
      logger.error({ error, body: req.body }, 'Erro ao processar webhook');
      return res.status(400).json({ ok: false, message: error.message });
    }
  });

  return app;
}
