import { createGhlClient } from './ghl-client.js';
import { fetchWithTimeout } from './http.js';
import { logger } from './logger.js';
import { sendWazzapMessage } from './wazzap-client.js';

function formatDueLocal(iso, timezone) {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: timezone,
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function renderTemplate(template, reminder, config) {
  const dueAtLocal = formatDueLocal(reminder.due_at_utc, config.timezone);
  const safeTaskBody = reminder.task_body ? String(reminder.task_body).trim() : 'Sem descrição';
  const safeOwnerName = reminder.owner_name ? String(reminder.owner_name).trim() : 'Sem responsável';
  const safeOwnerEmail = reminder.owner_email ? String(reminder.owner_email).trim() : 'sem-email';
  const safeOwnerPhone = reminder.owner_phone ? String(reminder.owner_phone).trim() : 'sem-telefone';
  const safeContactPhone = reminder.contact_phone ? String(reminder.contact_phone).trim() : 'sem-telefone';
  const replacements = {
    taskTitle: reminder.task_title ?? 'Sem título',
    taskBody: safeTaskBody,
    dueAtUtc: reminder.due_at_utc,
    dueAtLocal,
    contactId: reminder.contact_id ?? '',
    contactPhone: safeContactPhone,
    ownerName: safeOwnerName,
    ownerEmail: safeOwnerEmail,
    ownerPhone: safeOwnerPhone,
    locationId: reminder.location_id ?? '',
    taskId: reminder.task_id,
  };

  return template.replace(/\{(\w+)\}/g, (_, key) => replacements[key] ?? '');
}

async function sendViaWorkflowWebhook(reminder, config) {
  const payload = {
    source: 'ghl-task-reminder-worker',
    reminderType: 'TASK_DUE_IN_ONE_HOUR',
    createdAt: new Date().toISOString(),
    task: {
      id: reminder.task_id,
      title: reminder.task_title,
      body: reminder.task_body,
      dueAt: reminder.due_at_utc,
      remindAt: reminder.remind_at_utc,
    },
    context: {
      locationId: reminder.location_id,
      contactId: reminder.contact_id,
      assignedUserId: reminder.assigned_to,
      owner: {
        userId: reminder.owner_user_id,
        name: reminder.owner_name,
        email: reminder.owner_email,
        phone: reminder.owner_phone,
      },
    },
  };

  const headers = { 'content-type': 'application/json' };
  if (config.notificationWebhookBearerToken) {
    headers.authorization = `Bearer ${config.notificationWebhookBearerToken}`;
  }

  const response = await fetchWithTimeout(
    config.notificationWebhookUrl,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    },
    config.fetchTimeoutMs
  );

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Falha webhook notificação: HTTP ${response.status} - ${body.slice(0, 300)}`);
  }

  logger.info({ taskId: reminder.task_id, status: response.status }, 'Notificação enviada por workflow webhook');
}

const ghlClientByToken = new Map();

function getGhlClient(config) {
  const key = `${config.ghlApiBaseUrl}|${config.ghlApiVersion}|${config.ghlApiToken}`;
  if (!ghlClientByToken.has(key)) {
    ghlClientByToken.set(key, createGhlClient(config));
  }
  return ghlClientByToken.get(key);
}

async function sendViaGhlApi(reminder, config) {
  if (!reminder.contact_id) {
    throw new Error(`Task ${reminder.task_id} sem contact_id; impossível enviar InternalComment via API.`);
  }

  const client = getGhlClient(config);

  let ownerUserId = reminder.owner_user_id || null;
  let ownerDisplayName = reminder.owner_name || 'Dono do contato';

  if (!ownerUserId) {
    const matchedUser = await client.findUserByOwner({
      locationId: reminder.location_id,
      ownerEmail: reminder.owner_email,
      ownerPhone: reminder.owner_phone,
      ownerName: reminder.owner_name,
    });

    if (matchedUser?.id) {
      ownerUserId = matchedUser.id;
      ownerDisplayName = matchedUser.name || ownerDisplayName;
    }
  }

  const baseMessage = renderTemplate(config.notificationMessageTemplate, reminder, config);
  const message = ownerUserId
    ? `@${ownerDisplayName}<userId>${ownerUserId}</userId> ${baseMessage}`
    : baseMessage;

  await client.sendInternalComment({
    contactId: reminder.contact_id,
    message,
    mentionUserId: ownerUserId,
  });

  logger.info(
    {
      taskId: reminder.task_id,
      contactId: reminder.contact_id,
      ownerUserId,
      ownerEmail: reminder.owner_email,
      ownerPhone: reminder.owner_phone,
    },
    'Notificação enviada via GHL API'
  );
}

async function sendViaWazzapApi(reminder, config) {
  const toPhone = reminder.owner_phone || reminder.contact_phone;
  if (!toPhone) {
    throw new Error(`Task ${reminder.task_id} sem owner_phone/contact_phone para envio via Wazzap.`);
  }

  const message = renderTemplate(config.notificationMessageTemplate, reminder, config);
  await sendWazzapMessage({
    config,
    toPhone,
    message,
  });

  logger.info(
    {
      taskId: reminder.task_id,
      toPhone,
      ownerPhone: reminder.owner_phone,
      contactPhone: reminder.contact_phone,
    },
    'Notificação enviada via Wazzap API'
  );
}

export async function sendInternalNotification(reminder, config) {
  if (config.notificationMode === 'workflow_webhook') {
    return sendViaWorkflowWebhook(reminder, config);
  }

  if (config.notificationMode === 'wazzap_api') {
    return sendViaWazzapApi(reminder, config);
  }

  return sendViaGhlApi(reminder, config);
}
