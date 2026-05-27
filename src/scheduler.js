import { getDueReminders, markReminderError, markReminderSent } from './db.js';
import { logger } from './logger.js';
import { sendInternalNotification } from './notifier.js';

export function backoffSeconds(attempt, baseSeconds) {
  const raw = baseSeconds * 2 ** Math.max(0, attempt - 1);
  return Math.min(raw, 3600);
}

export function startScheduler(config) {
  let running = false;
  let inFlight = Promise.resolve();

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

  const runTick = () => {
    inFlight = tick().catch((error) => {
      logger.error({ error }, 'Erro não tratado no scheduler');
    });
    return inFlight;
  };

  const interval = setInterval(() => {
    runTick();
  }, config.scanIntervalSeconds * 1000);

  runTick();

  return {
    stop() {
      clearInterval(interval);
    },
    getInFlight() {
      return inFlight;
    },
    async waitForIdle() {
      await inFlight;
    },
  };
}
