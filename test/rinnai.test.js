import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RinnaiAuthError,
  RinnaiClient,
  celsiusToFahrenheit,
  fahrenheitToCelsius,
  normalizeHeater,
} from '../src/rinnai.js';

test('temperatures convert between the cloud Fahrenheit and Celsius', () => {
  assert.equal(fahrenheitToCelsius(120), 48.9);
  assert.equal(celsiusToFahrenheit(49), 120);
  assert.equal(celsiusToFahrenheit(fahrenheitToCelsius(140)), 140);
});

test('normalizeHeater reads booleans and numbers whatever their cloud encoding', () => {
  const heater = normalizeHeater({
    thing_name: 'abc',
    device_name: 'Basement',
    model: 'RE180',
    shadow: {
      set_domestic_temperature: '120',
      operation_enabled: 'true',
      recirculation_enabled: false,
      recirculation_not_configured: 'true',
    },
    info: { domestic_combustion: 'true', m02_outlet_temperature: '104', lime_scale_error: 'false' },
  });
  assert.deepEqual(heater, {
    id: 'abc',
    name: 'Basement',
    model: 'RE180',
    firmware: null,
    operationEnabled: true,
    heating: true,
    targetTemperature: 48.9,
    outletTemperature: 40,
    recirculation: false,
    recirculationAvailable: false,
    limeScaleError: false,
  });
});

test('normalizeHeater tolerates missing readings', () => {
  const heater = normalizeHeater({ thing_name: 'abc' });
  assert.equal(heater.name, 'abc');
  assert.equal(heater.targetTemperature, null);
  assert.equal(heater.outletTemperature, null);
  assert.equal(heater.heating, false);
});

// A client whose sign-in is bypassed: a valid token is already in hand.
function clientWith(handler) {
  const calls = [];
  const client = new RinnaiClient({
    email: 'me@example.com',
    password: 'pw',
    fetchImpl: async (url, init) => {
      calls.push({ url, ...init });
      return handler(url, init);
    },
  });
  client.tokens = { idToken: 'ID', refreshToken: 'R', expiresAt: Date.now() + 60_000 };
  return { client, calls };
}
const json = (body, status = 200) => ({
  ok: status < 400,
  status,
  text: async () => JSON.stringify(body),
});

test('listHeaters queries the account and normalizes its devices', async () => {
  const { client, calls } = clientWith(() =>
    json({
      data: {
        getUserByEmail: {
          items: [
            {
              devices: {
                items: [{ thing_name: 't1', device_name: 'One', shadow: {}, info: {} }, null],
              },
            },
          ],
        },
      },
    }),
  );
  const heaters = await client.listHeaters();
  assert.deepEqual(
    heaters.map((h) => h.id),
    ['t1'],
  );
  assert.equal(calls[0].headers.Authorization, 'Bearer ID');
  assert.equal(JSON.parse(calls[0].body).variables.email, 'me@example.com');
});

test('listHeaters surfaces GraphQL errors', async () => {
  const { client } = clientWith(() => json({ errors: [{ message: 'boom' }] }));
  await assert.rejects(client.listHeaters(), /boom/);
});

test('commands PATCH the shadow in Fahrenheit, and validate their range', async () => {
  const { client, calls } = clientWith(() => ({
    ok: true,
    status: 200,
    text: async () => 'success',
  }));
  await client.setTemperature('t 1', 49);
  assert.equal(calls[0].method, 'PATCH');
  assert.ok(calls[0].url.endsWith('/thing/t%201/shadow'));
  assert.deepEqual(JSON.parse(calls[0].body), {
    set_priority_status: true,
    set_domestic_temperature: 120,
  });
  await client.startRecirculation('t1', 15);
  assert.deepEqual(JSON.parse(calls[1].body), {
    recirculation_duration: '15',
    set_recirculation_enabled: true,
  });
  await client.stopRecirculation('t1');
  assert.deepEqual(JSON.parse(calls[2].body), { set_recirculation_enabled: false });
  await client.setOperation('t1', false);
  assert.deepEqual(JSON.parse(calls[3].body), { set_operation_enabled: false });
  assert.throws(() => client.setTemperature('t1', 70), RangeError);
  assert.throws(() => client.startRecirculation('t1', 0), RangeError);
  assert.equal(calls.length, 4, 'a refused value is never sent');
});

test('a refused token is dropped so the next call signs in again', async () => {
  const { client } = clientWith(() => json({}, 401));
  await assert.rejects(client.listHeaters(), /HTTP 401/);
  assert.equal(client.tokens, null);
});

test('a refused sign-in is a RinnaiAuthError', async () => {
  const client = new RinnaiClient({
    email: 'me@example.com',
    password: 'bad',
    fetchImpl: async () => ({
      ok: false,
      status: 400,
      json: async () => ({ __type: 'NotAuthorizedException', message: 'no' }),
    }),
  });
  await assert.rejects(client.listHeaters(), RinnaiAuthError);
});

test('a missing account fails before any request', async () => {
  const client = new RinnaiClient({ fetchImpl: () => assert.fail('no request expected') });
  await assert.rejects(client.listHeaters(), RinnaiAuthError);
});
