import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGhlTaskEvent } from '../src/webhook.js';

test('parseGhlTaskEvent extrai campos principais do payload de workflow', () => {
  const event = parseGhlTaskEvent({
    location: { id: 'loc_1' },
    contact_id: 'contact_1',
    user: {
      firstName: 'Adriano',
      lastName: 'Moreti',
      email: 'adriano@example.com',
      phone: '+5511999999999',
    },
    task: {
      title: 'Retornar cliente',
      body: 'Ligar para confirmar proposta',
      dueDate: '2026-05-27T11:00:00',
    },
  });

  assert.equal(event.locationId, 'loc_1');
  assert.equal(event.contactId, 'contact_1');
  assert.equal(event.title, 'Retornar cliente');
  assert.equal(event.body, 'Ligar para confirmar proposta');
  assert.equal(event.dueAt, '2026-05-27T11:00:00');
  assert.equal(event.ownerEmail, 'adriano@example.com');
  assert.equal(event.ownerPhone, '+5511999999999');
  assert.equal(event.ownerName, 'Adriano Moreti');
  assert.equal(event.assignedTo, 'adriano@example.com');
});
