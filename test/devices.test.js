import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  FEATURE,
  buildDevice,
  heaterIds,
  sceneEventsFor,
  stateEntries,
} from '../src/devices/waterHeater.js';
import { heater } from './helpers.js';

const gladys = createFakeGladys();

test('Gladys accepts the discovery payload', async () => {
  // The SDK fake checks the payload like the host API does (external_id
  // prefix, known category/type/unit, poll_frequency, NOT NULL columns).
  const fresh = createFakeGladys();
  await fresh.publishDiscoveredDevices([buildDevice(fresh, heater())]);
  assert.equal(fresh.fake.discoveredDevices.length, 1);
});

test('every feature carries the columns Gladys needs to create it', () => {
  for (const feature of buildDevice(gladys, heater()).features) {
    assert.ok(feature.name, `${feature.external_id}: name`);
    assert.ok(Number.isFinite(feature.min), `${feature.external_id}: min`);
    assert.ok(Number.isFinite(feature.max) && feature.min <= feature.max, 'max');
    assert.equal(typeof feature.read_only, 'boolean');
    assert.equal(typeof feature.has_feedback, 'boolean');
  }
});

test('external ids are rooted in the cloud thing name, not the display name', () => {
  const a = buildDevice(gladys, heater({ name: 'Old name' }));
  const b = buildDevice(gladys, heater({ name: 'Renamed' }));
  assert.equal(a.external_id, b.external_id);
  assert.notEqual(a.external_id, buildDevice(gladys, heater({ id: 'thing-2' })).external_id);
});

test('the recirculation switch only exists on a heater with a loop', () => {
  const ids = (h) => buildDevice(gladys, h).features.map((f) => f.external_id);
  const recirculation = heaterIds(gladys, heater()).feature(FEATURE.RECIRCULATION);
  assert.ok(ids(heater()).includes(recirculation));
  assert.ok(!ids(heater({ recirculationAvailable: false })).includes(recirculation));
});

test('stateEntries publishes every known reading and leaves unknown ones out', () => {
  const ids = heaterIds(gladys, heater());
  const entries = stateEntries(gladys, heater({ heating: true, outletTemperature: null }));
  const byId = Object.fromEntries(entries.map((e) => [e.device_feature_external_id, e.state]));
  assert.equal(byId[ids.feature(FEATURE.POWER)], 1);
  assert.equal(byId[ids.feature(FEATURE.HEATING)], 1);
  assert.equal(byId[ids.feature(FEATURE.TARGET)], 49);
  assert.equal(byId[ids.feature(FEATURE.RECIRCULATION)], 0);
  assert.ok(!(ids.feature(FEATURE.OUTLET) in byId));
});

test('scene events: none on a first read, one per change', () => {
  assert.deepEqual(sceneEventsFor(gladys, undefined, heater({ heating: true })), []);
  assert.deepEqual(sceneEventsFor(gladys, heater(), heater()), []);
  const [started] = sceneEventsFor(gladys, heater(), heater({ heating: true }));
  assert.equal(started.key, 'heating_changed');
  assert.equal(started.data.state, 'started');
  assert.equal(started.data.device, heaterIds(gladys, heater()).device);
  const [stopped] = sceneEventsFor(gladys, heater({ heating: true }), heater());
  assert.equal(stopped.data.state, 'stopped');
  const [alert] = sceneEventsFor(gladys, heater(), heater({ limeScaleError: true }));
  assert.equal(alert.key, 'limescale_alert');
  assert.deepEqual(
    sceneEventsFor(gladys, heater({ limeScaleError: true }), heater({ limeScaleError: true })),
    [],
  );
});
