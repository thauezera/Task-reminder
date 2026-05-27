import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config.js';
import { nowIso } from './time.js';

const dir = path.dirname(config.dbPath);
fs.mkdirSync(dir, { recursive: true });

const db = new Database(config.dbPath);
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS reminders (
  task_id TEXT PRIMARY KEY,
  location_id TEXT,
  contact_id TEXT,
  assigned_to TEXT,
  owner_user_id TEXT,
  owner_name TEXT,
  owner_email TEXT,
  owner_phone TEXT,
  contact_phone TEXT,
  task_title TEXT,
  task_body TEXT,
  due_at_utc TEXT NOT NULL,
  remind_at_utc TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at_utc TEXT,
  last_error TEXT,
  sent_at_utc TEXT,
  cancelled_at_utc TEXT,
  created_at_utc TEXT NOT NULL,
  updated_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_events (
  fingerprint TEXT PRIMARY KEY,
  received_at_utc TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reminders_due
  ON reminders(status, remind_at_utc, next_attempt_at_utc);
`);

const reminderColumns = new Set(db.prepare('PRAGMA table_info(reminders)').all().map((c) => c.name));

if (!reminderColumns.has('owner_user_id')) db.exec('ALTER TABLE reminders ADD COLUMN owner_user_id TEXT');
if (!reminderColumns.has('owner_name')) db.exec('ALTER TABLE reminders ADD COLUMN owner_name TEXT');
if (!reminderColumns.has('owner_email')) db.exec('ALTER TABLE reminders ADD COLUMN owner_email TEXT');
if (!reminderColumns.has('owner_phone')) db.exec('ALTER TABLE reminders ADD COLUMN owner_phone TEXT');
if (!reminderColumns.has('contact_phone')) db.exec('ALTER TABLE reminders ADD COLUMN contact_phone TEXT');

const insertEventStmt = db.prepare(`
  INSERT INTO webhook_events(fingerprint, received_at_utc)
  VALUES (?, ?)
`);

const purgeWebhookEventsStmt = db.prepare(`
  DELETE FROM webhook_events
  WHERE received_at_utc < ?
`);

const upsertReminderStmt = db.prepare(`
  INSERT INTO reminders (
    task_id, location_id, contact_id, assigned_to,
    owner_user_id, owner_name, owner_email, owner_phone, contact_phone,
    task_title, task_body,
    due_at_utc, remind_at_utc, status, attempts, next_attempt_at_utc,
    last_error, sent_at_utc, cancelled_at_utc, created_at_utc, updated_at_utc
  ) VALUES (
    @taskId, @locationId, @contactId, @assignedTo,
    @ownerUserId, @ownerName, @ownerEmail, @ownerPhone, @contactPhone,
    @taskTitle, @taskBody,
    @dueAtUtc, @remindAtUtc, 'scheduled', 0, @nextAttemptAtUtc,
    NULL, NULL, NULL, @nowUtc, @nowUtc
  )
  ON CONFLICT(task_id) DO UPDATE SET
    location_id = excluded.location_id,
    contact_id = excluded.contact_id,
    assigned_to = excluded.assigned_to,
    owner_user_id = excluded.owner_user_id,
    owner_name = excluded.owner_name,
    owner_email = excluded.owner_email,
    owner_phone = excluded.owner_phone,
    contact_phone = excluded.contact_phone,
    task_title = excluded.task_title,
    task_body = excluded.task_body,
    due_at_utc = excluded.due_at_utc,
    remind_at_utc = excluded.remind_at_utc,
    status = CASE WHEN reminders.status = 'sent' THEN reminders.status ELSE 'scheduled' END,
    attempts = CASE
      WHEN reminders.status = 'sent' THEN reminders.attempts
      WHEN reminders.status = 'scheduled' AND reminders.attempts > 0 THEN reminders.attempts
      ELSE 0
    END,
    next_attempt_at_utc = CASE
      WHEN reminders.status = 'sent' THEN reminders.next_attempt_at_utc
      WHEN reminders.status = 'scheduled' AND reminders.attempts > 0 THEN reminders.next_attempt_at_utc
      ELSE excluded.next_attempt_at_utc
    END,
    last_error = NULL,
    cancelled_at_utc = NULL,
    updated_at_utc = excluded.updated_at_utc
`);

const cancelReminderStmt = db.prepare(`
  UPDATE reminders
  SET status = 'cancelled',
      cancelled_at_utc = @nowUtc,
      updated_at_utc = @nowUtc
  WHERE task_id = @taskId AND status != 'sent'
`);

const dueRemindersStmt = db.prepare(`
  SELECT *
  FROM reminders
  WHERE status = 'scheduled'
    AND sent_at_utc IS NULL
    AND remind_at_utc <= @nowUtc
    AND (next_attempt_at_utc IS NULL OR next_attempt_at_utc <= @nowUtc)
  ORDER BY remind_at_utc ASC
  LIMIT @limit
`);

const markSentStmt = db.prepare(`
  UPDATE reminders
  SET status = 'sent',
      sent_at_utc = @nowUtc,
      updated_at_utc = @nowUtc,
      last_error = NULL
  WHERE task_id = @taskId
`);

const markRetryStmt = db.prepare(`
  UPDATE reminders
  SET attempts = attempts + 1,
      next_attempt_at_utc = @nextAttemptAtUtc,
      last_error = @lastError,
      updated_at_utc = @nowUtc
  WHERE task_id = @taskId
`);

const markFailedStmt = db.prepare(`
  UPDATE reminders
  SET status = 'failed',
      attempts = attempts + 1,
      next_attempt_at_utc = NULL,
      last_error = @lastError,
      updated_at_utc = @nowUtc
  WHERE task_id = @taskId
`);

const getReminderStmt = db.prepare(`SELECT * FROM reminders WHERE task_id = ?`);

export function isDuplicateEvent(fingerprint) {
  try {
    insertEventStmt.run(fingerprint, nowIso());
    return false;
  } catch (error) {
    if (
      error.code === 'SQLITE_CONSTRAINT_PRIMARYKEY' ||
      error.code === 'SQLITE_CONSTRAINT_UNIQUE'
    ) {
      return true;
    }
    throw error;
  }
}

export function upsertReminder(task) {
  const nowUtc = nowIso();
  upsertReminderStmt.run({
    ...task,
    nowUtc,
    nextAttemptAtUtc: task.remindAtUtc,
  });
}

export function cancelReminder(taskId) {
  cancelReminderStmt.run({ taskId, nowUtc: nowIso() });
}

export function getDueReminders(limit = 50) {
  return dueRemindersStmt.all({ nowUtc: nowIso(), limit });
}

export function markReminderSent(taskId) {
  markSentStmt.run({ taskId, nowUtc: nowIso() });
}

export function markReminderError(taskId, message, shouldFail, delaySeconds) {
  const nowUtc = nowIso();
  if (shouldFail) {
    markFailedStmt.run({ taskId, lastError: message, nowUtc });
    return;
  }

  const nextAttemptAtUtc = new Date(Date.now() + delaySeconds * 1000).toISOString();
  markRetryStmt.run({
    taskId,
    lastError: message,
    nextAttemptAtUtc,
    nowUtc,
  });
}

export function getReminder(taskId) {
  return getReminderStmt.get(taskId);
}

export function purgeOldWebhookEvents(ttlDays = 7) {
  const cutoff = new Date(Date.now() - ttlDays * 24 * 60 * 60 * 1000).toISOString();
  const result = purgeWebhookEventsStmt.run(cutoff);
  return result.changes;
}

export function startWebhookEventsPurgeJob({ ttlDays = 7, intervalMs = 60 * 60 * 1000, logger }) {
  const run = () => {
    try {
      const changes = purgeOldWebhookEvents(ttlDays);
      if (changes > 0) {
        logger?.info({ changes, ttlDays }, 'Purge de webhook_events executado');
      }
    } catch (error) {
      logger?.error({ error }, 'Falha no purge de webhook_events');
    }
  };

  const timer = setInterval(run, intervalMs);
  run();

  return () => clearInterval(timer);
}
