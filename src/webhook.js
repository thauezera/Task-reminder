import crypto from 'node:crypto';
import { computeReminderAt, isValidDate } from './time.js';

function readFirst(obj, keys) {
  for (const key of keys) {
    const value = obj?.[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function buildFallbackTaskId(event) {
  const seed = [
    event.locationId ?? '',
    event.contactId ?? '',
    event.title ?? '',
    event.body ?? '',
    event.ownerEmail ?? '',
    event.ownerPhone ?? '',
    event.ownerName ?? '',
  ].join('|');

  const hash = crypto.createHash('sha256').update(seed).digest('hex').slice(0, 20);
  return `fallback-${hash}`;
}

export function assertWebhookAuth(req, config) {
  const expectedSecret = config.webhookSharedSecret;
  const expectedBearer = config.webhookBearerToken;

  if (!expectedSecret && !expectedBearer) {
    return true;
  }

  const headerSecret = req.get('x-webhook-secret');
  if (expectedSecret && headerSecret === expectedSecret) {
    return true;
  }

  const auth = req.get('authorization') || '';
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : undefined;
  if (expectedBearer && token === expectedBearer) {
    return true;
  }

  return false;
}

export function fingerprintPayload(payload) {
  const json = JSON.stringify(payload);
  return crypto.createHash('sha256').update(json).digest('hex');
}

export function parseGhlTaskEvent(payload) {
  const type = readFirst(payload, ['type', 'eventType', 'event', 'triggerType']);
  const data = payload?.data && typeof payload.data === 'object' ? payload.data : payload;
  const task = data?.task && typeof data.task === 'object' ? data.task : {};
  const user = data?.user && typeof data.user === 'object' ? data.user : {};
  const location = data?.location && typeof data.location === 'object' ? data.location : {};

  const taskId = readFirst(data, ['id', 'taskId', 'task_id']) ?? readFirst(task, ['id', 'taskId']);
  const locationId =
    readFirst(data, ['locationId', 'location_id']) ?? readFirst(location, ['id', 'locationId']);
  const contactId =
    readFirst(data, ['contactId', 'contact_id']) ?? readFirst(task, ['contactId', 'contact_id']);
  const title = readFirst(data, ['title', 'name']) ?? readFirst(task, ['title', 'name']);
  const body =
    readFirst(data, ['body', 'description', 'notes']) ??
    readFirst(task, ['body', 'description', 'notes']);
  const dueAt = readFirst(data, ['dueDate', 'dueAt', 'due_date']) ?? readFirst(task, ['dueDate']);
  const contactPhone = readFirst(data, ['phone', 'contactPhone', 'contact_phone']);

  const ownerUserId =
    readFirst(user, ['id', 'userId']) ?? readFirst(data, ['assignedTo', 'assignedUserId', 'userId']);
  const ownerEmail = readFirst(user, ['email']);
  const ownerPhone = readFirst(user, ['phone']);
  const ownerName =
    readFirst(user, ['fullName']) ??
    ([readFirst(user, ['firstName']), readFirst(user, ['lastName'])]
      .filter(Boolean)
      .join(' ')
      .trim() ||
      undefined);

  return {
    type,
    taskId,
    locationId,
    contactId,
    assignedTo: ownerUserId ?? ownerEmail ?? null,
    title,
    body,
    dueAt,
    ownerUserId,
    ownerEmail,
    ownerPhone,
    ownerName,
    contactPhone,
  };
}

export function toReminderRecord(event) {
  const taskId = event.taskId ? String(event.taskId) : buildFallbackTaskId(event);

  if (!event.dueAt || !isValidDate(event.dueAt)) {
    throw new Error(`Task ${taskId} sem dueDate válida.`);
  }

  const dueAtUtc = new Date(event.dueAt).toISOString();
  return {
    taskId,
    locationId: event.locationId ? String(event.locationId) : null,
    contactId: event.contactId ? String(event.contactId) : null,
    assignedTo: event.assignedTo ? String(event.assignedTo) : null,
    taskTitle: event.title ? String(event.title) : null,
    taskBody: event.body ? String(event.body) : null,
    ownerUserId: event.ownerUserId ? String(event.ownerUserId) : null,
    ownerEmail: event.ownerEmail ? String(event.ownerEmail) : null,
    ownerPhone: event.ownerPhone ? String(event.ownerPhone) : null,
    ownerName: event.ownerName ? String(event.ownerName) : null,
    contactPhone: event.contactPhone ? String(event.contactPhone) : null,
    dueAtUtc,
    remindAtUtc: computeReminderAt(dueAtUtc),
  };
}
