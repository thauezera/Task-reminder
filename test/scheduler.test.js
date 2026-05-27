import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_PATH = process.env.DB_PATH || '/tmp/task-reminder-scheduler-test.db';
process.env.NOTIFICATION_MODE = process.env.NOTIFICATION_MODE || 'workflow_webhook';
process.env.NOTIFICATION_WEBHOOK_URL = process.env.NOTIFICATION_WEBHOOK_URL || 'https://example.com/hook';

const { backoffSeconds } = await import('../src/scheduler.js');

test('backoffSeconds aplica exponencial com teto de 3600s', () => {
  assert.equal(backoffSeconds(1, 30), 30);
  assert.equal(backoffSeconds(2, 30), 60);
  assert.equal(backoffSeconds(3, 30), 120);
  assert.equal(backoffSeconds(20, 30), 3600);
});
