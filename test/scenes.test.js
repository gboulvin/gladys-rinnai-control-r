import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { heaterIds } from '../src/devices/waterHeater.js';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { heater, makeService } from './helpers.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const outputKeys = (key) =>
  manifest.scene_actions.find((a) => a.key === key).outputs.map((o) => o.key);

async function setup() {
  const gladys = createFakeGladys();
  const { service, client } = makeService();
  await service.refresh(gladys, { force: true });
  return { gladys, service, client, device: heaterIds(gladys, heater()).device };
}

function assertDeclared(key, outputs) {
  for (const output of Object.keys(outputs)) {
    assert.ok(outputKeys(key).includes(output), `output "${output}" is not declared`);
  }
}

test('set_temperature sets the target and returns it', async () => {
  const { gladys, service, client, device } = await setup();
  const outputs = await SCENE_ACTIONS.set_temperature(gladys, {
    fields: { device, temperature: 55 },
    service,
  });
  assert.deepEqual(outputs, { target_temperature: 55 });
  assertDeclared('set_temperature', outputs);
  assert.deepEqual(client.calls.at(-1), ['setTemperature', 'thing-1', 55]);
});

test('start_recirculation uses the configured duration when none is given', async () => {
  const { gladys, service, client, device } = await setup();
  assert.deepEqual(
    await SCENE_ACTIONS.start_recirculation(gladys, { fields: { device }, service }),
    { duration: 10 },
  );
  assert.deepEqual(client.calls.at(-1), ['startRecirculation', 'thing-1', 10]);
  const outputs = await SCENE_ACTIONS.start_recirculation(gladys, {
    fields: { device, duration: 3 },
    service,
  });
  assert.deepEqual(outputs, { duration: 3 });
  assertDeclared('start_recirculation', outputs);
});

test('stop_recirculation and refresh_heaters return their declared outputs', async () => {
  const { gladys, service, client, device } = await setup();
  const stopped = await SCENE_ACTIONS.stop_recirculation(gladys, { fields: { device }, service });
  assert.deepEqual(stopped, { stopped: true });
  assertDeclared('stop_recirculation', stopped);
  assert.deepEqual(client.calls.at(-1), ['stopRecirculation', 'thing-1']);
  const refreshed = await SCENE_ACTIONS.refresh_heaters(gladys, { service });
  assert.deepEqual(refreshed, { heaters: 1 });
  assertDeclared('refresh_heaters', refreshed);
});

test('an action on an unknown device fails that action', async () => {
  const { gladys, service } = await setup();
  await assert.rejects(
    SCENE_ACTIONS.set_temperature(gladys, {
      fields: { device: 'ext:x:nope', temperature: 50 },
      service,
    }),
    /Unknown water heater/,
  );
});
