import 'dotenv/config';

const toInt = (value, fallback) => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isNaN(parsed) ? fallback : parsed;
};

const clean = (value) => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : undefined;
};

const toBool = (value, fallback = false) => {
  if (value == null) return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return fallback;
};

export const config = {
  port: toInt(process.env.PORT, 8080),
  logLevel: clean(process.env.LOG_LEVEL) ?? 'info',
  timezone: clean(process.env.TIMEZONE) ?? 'UTC',
  dbPath: clean(process.env.DB_PATH) ?? './data/reminders.db',
  fetchTimeoutMs: Math.max(1000, toInt(process.env.FETCH_TIMEOUT_MS, 15000)),
  scanIntervalSeconds: Math.max(5, toInt(process.env.SCAN_INTERVAL_SECONDS, 30)),
  maxRetryAttempts: Math.max(1, toInt(process.env.MAX_RETRY_ATTEMPTS, 8)),
  retryBaseSeconds: Math.max(10, toInt(process.env.RETRY_BASE_SECONDS, 30)),
  webhookSharedSecret: clean(process.env.WEBHOOK_SHARED_SECRET),
  webhookBearerToken: clean(process.env.WEBHOOK_BEARER_TOKEN),
  allowUnauthenticatedWebhook: toBool(process.env.ALLOW_UNAUTHENTICATED_WEBHOOK, false),
  webhookRateLimitPerMinute: Math.max(1, toInt(process.env.WEBHOOK_RATE_LIMIT_PER_MINUTE, 60)),
  notificationMode: clean(process.env.NOTIFICATION_MODE) ?? 'ghl_api',
  notificationWebhookUrl: clean(process.env.NOTIFICATION_WEBHOOK_URL),
  notificationWebhookBearerToken: clean(process.env.NOTIFICATION_WEBHOOK_BEARER_TOKEN),
  ghlApiBaseUrl: clean(process.env.GHL_API_BASE_URL) ?? 'https://services.leadconnectorhq.com',
  ghlApiVersion: clean(process.env.GHL_API_VERSION) ?? '2023-02-21',
  ghlApiToken: clean(process.env.GHL_API_TOKEN),
  wazzapApiUrl:
    clean(process.env.WAZZAP_API_URL) ?? 'https://api21.wazzap.ai/api/wazzap/send-message',
  wazzapApiKey: clean(process.env.WAZZAP_API_KEY),
  wazzapDisableAiResponse: toBool(process.env.WAZZAP_DISABLE_AI_RESPONSE, true),
  notificationMessageTemplate:
    clean(process.env.NOTIFICATION_MESSAGE_TEMPLATE) ??
    [
      'Lembrete interno para o vendedor: faltam 1 hora para a task.',
      'Título: {taskTitle}',
      'Descrição: {taskBody}',
      'Vencimento: {dueAtLocal}',
      'Contato: {contactId}',
      'Responsável: {ownerName} ({ownerEmail})',
    ].join('\n'),
  subaccountLocationId: clean(process.env.SUBACCOUNT_LOCATION_ID),
  logWebhookPayload: toBool(process.env.LOG_WEBHOOK_PAYLOAD, false),
  webhookEventsTtlDays: Math.max(1, toInt(process.env.WEBHOOK_EVENTS_TTL_DAYS, 7)),
  webhookEventsPurgeIntervalMs: Math.max(
    60 * 1000,
    toInt(process.env.WEBHOOK_EVENTS_PURGE_INTERVAL_MS, 60 * 60 * 1000)
  ),
};

const validNotificationModes = new Set(['ghl_api', 'workflow_webhook', 'wazzap_api']);
if (!validNotificationModes.has(config.notificationMode)) {
  throw new Error('NOTIFICATION_MODE inválido. Use ghl_api, workflow_webhook ou wazzap_api.');
}

if (config.notificationMode === 'workflow_webhook' && !config.notificationWebhookUrl) {
  throw new Error('NOTIFICATION_WEBHOOK_URL é obrigatório quando NOTIFICATION_MODE=workflow_webhook.');
}

if (config.notificationMode === 'ghl_api' && !config.ghlApiToken) {
  throw new Error('GHL_API_TOKEN é obrigatório quando NOTIFICATION_MODE=ghl_api.');
}

if (config.notificationMode === 'wazzap_api' && !config.wazzapApiKey) {
  throw new Error('WAZZAP_API_KEY é obrigatório quando NOTIFICATION_MODE=wazzap_api.');
}
