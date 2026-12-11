// -----------------------------------------------------------------------------
// Scene actions (SDK v0.14+): commands a scene author places in a scene. Each is
// declared in the manifest `scene_actions` and handled here by the same `key`;
// index.js registers them with `gladys.onSceneAction`.
//
// Rules: `fields` arrive resolved (a `"source": "devices"` field is the device
// external_id); resolve the declared scalar `outputs`; throwing fails THIS
// action only; never fire a scene event as a consequence of an action (the
// scene bound to it would loop) — events come from the cloud reads only.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'scenes' });

function heaterOf(gladys, service, externalId) {
  const heater = service.findHeater(gladys, externalId);
  if (!heater) {
    throw new Error(`Unknown water heater ${externalId}`);
  }
  return heater;
}

export const SCENE_ACTIONS = {
  async set_temperature(gladys, { fields, service }) {
    const heater = heaterOf(gladys, service, fields.device);
    logger.info(`Scene action set_temperature <- ${heater.id}`);
    const updated = await service.setTemperature(gladys, heater.id, Number(fields.temperature));
    return { target_temperature: updated.targetTemperature };
  },

  async start_recirculation(gladys, { fields, service }) {
    const heater = heaterOf(gladys, service, fields.device);
    logger.info(`Scene action start_recirculation <- ${heater.id}`);
    const minutes = fields.duration ?? service.config.recirculation_minutes;
    await service.startRecirculation(gladys, heater.id, minutes);
    return { duration: Number(minutes) };
  },

  async stop_recirculation(gladys, { fields, service }) {
    const heater = heaterOf(gladys, service, fields.device);
    logger.info(`Scene action stop_recirculation <- ${heater.id}`);
    await service.stopRecirculation(gladys, heater.id);
    return { stopped: true };
  },

  // Re-read the cloud now, e.g. before a scene condition looks at a state.
  async refresh_heaters(gladys, { service }) {
    logger.info('Scene action refresh_heaters');
    const heaters = await service.refresh(gladys, { force: true });
    return { heaters: heaters.length };
  },
};
