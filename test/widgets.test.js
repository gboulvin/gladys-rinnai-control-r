import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { FEATURE, heaterIds } from '../src/devices/waterHeater.js';
import { HEATERS_WIDGET, WIDGETS, refreshWidgets } from '../src/widgets.js';
import { FakeClient, heater, makeService } from './helpers.js';

const widget = WIDGETS[HEATERS_WIDGET];

async function content(heaters = [heater()]) {
  const gladys = createFakeGladys();
  const { service } = makeService(new FakeClient(heaters));
  await service.refresh(gladys, { force: true });
  return { gladys, service, content: await widget.get(gladys, { settings: {}, service }) };
}

test('the water_heaters content is rendered exactly as sent', async () => {
  // [] = nothing the core would drop, truncate or trim to the content budget.
  const { content: c } = await content();
  assert.deepEqual(validateWidgetContent(c), []);
  const many = await content([
    heater({ id: 'a', limeScaleError: true }),
    heater({ id: 'b', name: 'A very long water heater name that gets truncated', heating: true }),
    heater({ id: 'c', operationEnabled: false }),
    heater({ id: 'd' }),
  ]);
  assert.deepEqual(validateWidgetContent(many.content), []);
});

test('the status row follows the heater: off, idle, heating', async () => {
  const value = async (h) =>
    (await content([h])).content.components.find((c) => c.type === 'status').items[0].value.en;
  assert.equal(await value(heater({ operationEnabled: false })), 'Off');
  assert.equal(await value(heater()), 'Idle');
  assert.equal(await value(heater({ heating: true })), 'Heating');
});

test('the live tiles reference features the heater publishes', async () => {
  const { gladys, content: c } = await content();
  const tile = c.components.find((x) => x.device_feature);
  assert.equal(tile.device_feature, heaterIds(gladys, heater()).feature(FEATURE.OUTLET));
});

test('without an account, or without heater, the widget explains what to do', async () => {
  const gladys = createFakeGladys();
  const { service } = makeService();
  service.configure({ ...service.config, email: '' });
  const unset = await widget.get(gladys, { settings: {}, service });
  assert.equal(unset.components[0].type, 'text');
  assert.deepEqual(validateWidgetContent(unset), []);
  const empty = await content([]);
  assert.match(empty.content.components[0].text.en, /No water heater/);
});

test('every button action of the content is handled and answers a short toast', async () => {
  const { gladys, service, content: c } = await content();
  const buttons = c.components.filter((x) => x.type === 'button' && x.action);
  assert.ok(buttons.length >= 2, 'recirculate and refresh');
  for (const { action } of buttons) {
    const message = await widget.action(gladys, {
      actionKey: action.key,
      params: action.params ?? {},
      service,
    });
    for (const lang of ['en', 'fr', 'de', 'es']) {
      assert.ok(message[lang] && message[lang].length <= 200);
    }
  }
});

test('a heater without recirculation gets no recirculate button', async () => {
  const { content: c } = await content([heater({ recirculationAvailable: false })]);
  const keys = c.components.filter((x) => x.type === 'button').map((b) => b.action.key);
  assert.deepEqual(keys, ['refresh']);
});

test('an unknown widget action fails, so the user sees the error', async () => {
  const { gladys, service } = await content();
  await assert.rejects(
    widget.action(gladys, { actionKey: 'unknown', params: {}, service }),
    /Unknown widget action/,
  );
  await assert.rejects(
    widget.action(gladys, { actionKey: 'recirculate_1', params: { device: 'x' }, service }),
    /Unknown water heater/,
  );
});

test('refreshWidgets nudges every widget', () => {
  const fresh = createFakeGladys();
  refreshWidgets(fresh);
  assert.deepEqual(fresh.fake.widgetRefreshes, Object.keys(WIDGETS));
});
