import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDbPath = path.join(os.tmpdir(), `task-reminder-test-${Date.now()}-${Math.random()}.db`);

process.env.DB_PATH = tempDbPath;
process.env.NOTIFICATION_MODE = 'workflow_webhook';
process.env.NOTIFICATION_WEBHOOK_URL = 'https://example.com/hook';

const { isDuplicateEvent } = await import('../src/db.js');

test('isDuplicateEvent marca fingerprint repetido', () => {
  const fingerprint = `fp-${crypto.randomUUID()}`;

  assert.equal(isDuplicateEvent(fingerprint), false);
  assert.equal(isDuplicateEvent(fingerprint), true);
});

test.after(() => {
  try {
    fs.unlinkSync(tempDbPath);
  } catch {}
  try {
    fs.unlinkSync(`${tempDbPath}-wal`);
  } catch {}
  try {
    fs.unlinkSync(`${tempDbPath}-shm`);
  } catch {}
});
