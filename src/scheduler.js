import { getDueReminders, markReminderError, markReminderSent } from './db.js';
import { logger } from './logger.js';
import { sendInternalNotification } from './notifier.js';

function backoffSeconds(attempt, baseSeconds) {
  const raw = baseSeconds * 2 ** Math.max(0, attempt - 1);
  return Math.min(raw, 3600);
}

export function startScheduler(config) {
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;

    try {
      const due = getDueReminders(100);
      if (!due.length) return;

      logger.info({ due: due.length }, 'Processando lembretes pendentes');

      for (const reminder of due) {
        try {
          await sendInternalNotification(reminder, config);
          markReminderSent(reminder.task_id);
        } catch (error) {
          const currentAttempt = (reminder.attempts ?? 0) + 1;
          const shouldFail = currentAttempt >= config.maxRetryAttempts;
          const delay = backoffSeconds(currentAttempt, config.retryBaseSeconds);
          markReminderError(reminder.task_id, error.message, shouldFail, delay);

          logger.error(
            {
              taskId: reminder.task_id,
              attempt: currentAttempt,
              shouldFail,
              delay,
              error: error.message,
            },
            'Falha ao enviar lembrete'
          );
        }
      }
    } finally {
      running = false;
    }
  };

  const interval = setInterval(() => {
    tick().catch((error) => {
      logger.error({ error }, 'Erro não tratado no scheduler');
    });
  }, config.scanIntervalSeconds * 1000);

  tick().catch((error) => {
    logger.error({ error }, 'Erro no primeiro ciclo do scheduler');
  });

  return () => clearInterval(interval);
}
