import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { FEATURE, heaterIds } from '../src/devices/waterHeater.js';
import { FakeClient, heater, makeService } from './helpers.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);

test('discover publishes one device per heater and their states', async () => {
  const gladys = createFakeGladys();
  const { service } = makeService(
    new FakeClient([heater(), heater({ id: 'thing-2', name: 'Kitchen' })]),
  );
  const devices = await service.discover(gladys);
  await gladys.publishDiscoveredDevices(devices);
  assert.equal(devices.length, 2);
  const ids = heaterIds(gladys, heater());
  assert.equal(gladys.fake.lastState(ids.feature(FEATURE.OUTLET)), 21.5);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'a first read fires no event');
});

test('a heater starting to heat fires heating_changed once, with declared data only', async () => {
  const gladys = createFakeGladys();
  const client = new FakeClient();
  const { service } = makeService(client);
  await service.refresh(gladys, { force: true });
  client.heaters = [heater({ heating: true })];
  await service.refresh(gladys, { force: true });
  await service.refresh(gladys, { force: true });
  assert.equal(gladys.fake.sceneEvents.length, 1);
  const [{ key, data }] = gladys.fake.sceneEvents;
  assert.equal(key, 'heating_changed');
  const trigger = manifest.scene_triggers.find((t) => t.key === key);
  const declared = [...trigger.fields, ...trigger.variables].map((f) => f.key);
  for (const [field, value] of Object.entries(data)) {
    assert.ok(declared.includes(field), `data.${field} is not declared, the core would drop it`);
    assert.ok(value === null || typeof value !== 'object');
  }
  const options = trigger.fields.find((f) => f.key === 'state').options.map((o) => o.value);
  assert.ok(options.includes(data.state));
});

test('limescale_alert fires when the heater starts reporting the error', async () => {
  const gladys = createFakeGladys();
  const client = new FakeClient();
  const { service } = makeService(client);
  await service.refresh(gladys, { force: true });
  client.heaters = [heater({ limeScaleError: true })];
  await service.refresh(gladys, { force: true });
  assert.deepEqual(
    gladys.fake.sceneEvents.map((e) => e.key),
    ['limescale_alert'],
  );
});

test('refreshes closer than 20 s share one cloud call, and concurrent ones too', async () => {
  const gladys = createFakeGladys();
  const { service, client } = makeService();
  await Promise.all([service.refresh(gladys), service.refresh(gladys)]);
  await service.refresh(gladys);
  assert.equal(client.calls.filter(([name]) => name === 'listHeaters').length, 1);
});

test('poll reads the cloud at the configured interval only', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const gladys = createFakeGladys();
  const { service, client } = makeService(new FakeClient(), { poll_frequency: 300 });
  const reads = () => client.calls.filter(([name]) => name === 'listHeaters').length;
  assert.equal(await service.poll(gladys), true);
  t.mock.timers.tick(60_000);
  assert.equal(await service.poll(gladys), false);
  t.mock.timers.tick(250_000); // 310 s in: due
  assert.equal(await service.poll(gladys), true);
  assert.equal(reads(), 2);
});

test('a failed poll is retried at the next one', async () => {
  const gladys = createFakeGladys();
  const { service, client } = makeService();
  client.listHeaters = async () => {
    throw new Error('offline');
  };
  await assert.rejects(service.poll(gladys), /offline/);
  client.listHeaters = FakeClient.prototype.listHeaters;
  assert.equal(await service.poll(gladys), true);
});

test('commands go to the cloud, then publish the new state at once', async () => {
  const gladys = createFakeGladys();
  const { service, client } = makeService();
  await service.refresh(gladys, { force: true });
  const ids = heaterIds(gladys, heater());
  await service.setTemperature(gladys, 'thing-1', 52);
  await service.setPower(gladys, 'thing-1', false);
  await service.startRecirculation(gladys, 'thing-1', 5);
  assert.deepEqual(client.calls.slice(1), [
    ['setTemperature', 'thing-1', 52],
    ['setOperation', 'thing-1', false],
    ['startRecirculation', 'thing-1', 5],
  ]);
  assert.equal(gladys.fake.lastState(ids.feature(FEATURE.TARGET)), 52);
  assert.equal(gladys.fake.lastState(ids.feature(FEATURE.POWER)), 0);
  assert.equal(gladys.fake.lastState(ids.feature(FEATURE.RECIRCULATION)), 1);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'a command never fires a scene event');
});

test('a command on an unknown heater, or without an account, fails', async () => {
  const gladys = createFakeGladys();
  const { service } = makeService();
  await assert.rejects(service.setPower(gladys, 'nope', true), /Unknown heater/);
  service.configure({ ...service.config, email: '', password: '' });
  assert.equal(service.configured, false);
  await assert.rejects(service.refresh(gladys, { force: true }), /not configured/);
});
