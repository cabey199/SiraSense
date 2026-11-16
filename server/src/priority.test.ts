import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePriority, normalizeConfirmations } from './priority.js';

test('new reports receive a neutral community baseline', () => {
  assert.equal(normalizeConfirmations(0), 50);
});

test('confirmation influence increases without dominating the score', () => {
  assert.ok(normalizeConfirmations(9) > normalizeConfirmations(1));
  assert.ok(normalizeConfirmations(50) <= 100);
});

test('priority calculation stays within the 0-100 range', () => {
  assert.equal(calculatePriority({ severity: 'CRITICAL', urgency: 100, confirmations: 10000, proximityScore: 100 }), 100);
  assert.ok(calculatePriority({ severity: 'LOW', urgency: 0, confirmations: 0, proximityScore: 50 }) >= 0);
});
