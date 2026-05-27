import test from 'node:test';
import assert from 'node:assert/strict';
import { computeReminderAt } from '../src/time.js';

test('computeReminderAt retorna exatamente 1 hora antes', () => {
  const due = '2026-05-27T18:00:00.000Z';
  const remindAt = computeReminderAt(due);

  assert.equal(remindAt, '2026-05-27T17:00:00.000Z');
});
