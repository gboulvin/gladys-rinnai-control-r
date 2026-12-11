// -----------------------------------------------------------------------------
// Device type: RINNAI WATER HEATER (one Gladys device per heater of the account).
//
// The platform id is the cloud `thing_name` (unique per heater, never the
// display name the user can rename): it is the root of every external id.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';
import { MAX_TEMPERATURE_C, MIN_TEMPERATURE_C } from '../rinnai.js';

export const DEVICE_TYPE = 'water-heater';

export const FEATURE = {
  POWER: 'power',
  TARGET: 'target-temperature',
  HEATING: 'heating',
  OUTLET: 'outlet-temperature',
  RECIRCULATION: 'recirculation',
};

export const HEATING_CHANGED_TRIGGER = 'heating_changed';
export const LIMESCALE_ALERT_TRIGGER = 'limescale_alert';
export const SCENE_TRIGGER_KEYS = [HEATING_CHANGED_TRIGGER, LIMESCALE_ALERT_TRIGGER];

export const heaterIds = (gladys, heater) => gladys.externalIds(DEVICE_TYPE, heater.id);

/** The discovery payload of one heater. */
export function buildDevice(gladys, heater) {
  const ids = heaterIds(gladys, heater);
  const features = [
    {
      name: 'Power',
      external_id: ids.feature(FEATURE.POWER),
      category: DEVICE_FEATURE_CATEGORIES.WATER_HEATER,
      type: DEVICE_FEATURE_TYPES.WATER_HEATER.BINARY,
      min: 0,
      max: 1,
      read_only: false,
      has_feedback: true,
      keep_history: true,
    },
    {
      name: 'Target temperature',
      external_id: ids.feature(FEATURE.TARGET),
      category: DEVICE_FEATURE_CATEGORIES.WATER_HEATER,
      type: DEVICE_FEATURE_TYPES.WATER_HEATER.TARGET_TEMPERATURE,
      unit: DEVICE_FEATURE_UNITS.CELSIUS,
      min: MIN_TEMPERATURE_C,
      max: MAX_TEMPERATURE_C,
      read_only: false,
      has_feedback: true,
      keep_history: true,
    },
    {
      name: 'Heating',
      external_id: ids.feature(FEATURE.HEATING),
      category: DEVICE_FEATURE_CATEGORIES.WATER_HEATER,
      type: DEVICE_FEATURE_TYPES.WATER_HEATER.HEATING,
      min: 0,
      max: 1,
      read_only: true,
      has_feedback: false,
      keep_history: true,
    },
    {
      name: 'Outlet temperature',
      external_id: ids.feature(FEATURE.OUTLET),
      category: DEVICE_FEATURE_CATEGORIES.TEMPERATURE_SENSOR,
      type: DEVICE_FEATURE_TYPES.SENSOR.DECIMAL,
      unit: DEVICE_FEATURE_UNITS.CELSIUS,
      min: 0,
      max: 100,
      read_only: true,
      has_feedback: false,
      keep_history: true,
    },
  ];
  // Only heaters wired to a recirculation loop get the pump switch.
  if (heater.recirculationAvailable) {
    features.push({
      name: 'Recirculation',
      external_id: ids.feature(FEATURE.RECIRCULATION),
      category: DEVICE_FEATURE_CATEGORIES.SWITCH,
      type: DEVICE_FEATURE_TYPES.SWITCH.BINARY,
      min: 0,
      max: 1,
      read_only: false,
      has_feedback: true,
      keep_history: true,
    });
  }
  return {
    name: heater.name,
    external_id: ids.device,
    model: heater.model ?? undefined,
    should_poll: true,
    poll_frequency: DEVICE_POLL_FREQUENCIES.EVERY_MINUTES,
    features,
  };
}

/** The states to publish for a heater (null readings are left out). */
export function stateEntries(gladys, heater) {
  const ids = heaterIds(gladys, heater);
  const entries = [
    { key: FEATURE.POWER, state: heater.operationEnabled ? 1 : 0 },
    { key: FEATURE.HEATING, state: heater.heating ? 1 : 0 },
    { key: FEATURE.TARGET, state: heater.targetTemperature },
    { key: FEATURE.OUTLET, state: heater.outletTemperature },
  ];
  if (heater.recirculationAvailable) {
    entries.push({ key: FEATURE.RECIRCULATION, state: heater.recirculation ? 1 : 0 });
  }
  return entries
    .filter((entry) => entry.state !== null && entry.state !== undefined)
    .map((entry) => ({ device_feature_external_id: ids.feature(entry.key), state: entry.state }));
}

/**
 * The scene events a change between two reads of the same heater calls for.
 * A first read (no `previous`) fires nothing: it is not a change.
 */
export function sceneEventsFor(gladys, previous, next) {
  if (!previous) {
    return [];
  }
  const { device } = heaterIds(gladys, next);
  const events = [];
  if (previous.heating !== next.heating) {
    events.push({
      key: HEATING_CHANGED_TRIGGER,
      data: {
        device,
        device_name: next.name,
        state: next.heating ? 'started' : 'stopped',
        outlet_temperature: next.outletTemperature,
      },
    });
  }
  if (!previous.limeScaleError && next.limeScaleError) {
    events.push({ key: LIMESCALE_ALERT_TRIGGER, data: { device, device_name: next.name } });
  }
  return events;
}
