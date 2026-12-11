import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, DEFAULT_CONFIG } from '../src/config.js';

test('normalizeConfig returns the defaults and an empty account with no argument', () => {
  assert.deepEqual(normalizeConfig(), { ...DEFAULT_CONFIG, email: '', password: '' });
});

test('normalizeConfig keeps the account and trims the e-mail', () => {
  const config = normalizeConfig({ email: ' me@example.com ', password: 'p w' });
  assert.equal(config.email, 'me@example.com');
  assert.equal(config.password, 'p w');
});

test('normalizeConfig coerces numeric strings and keeps them in range', () => {
  assert.equal(normalizeConfig({ poll_frequency: '600' }).poll_frequency, 600);
  assert.equal(normalizeConfig({ poll_frequency: 5 }).poll_frequency, 60);
  assert.equal(normalizeConfig({ poll_frequency: 99999 }).poll_frequency, 3600);
  assert.equal(normalizeConfig({ recirculation_minutes: '0' }).recirculation_minutes, 1);
  assert.equal(normalizeConfig({ recirculation_minutes: 'abc' }).recirculation_minutes, 10);
});
