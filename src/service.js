// -----------------------------------------------------------------------------
// The integration's state: the cloud client, the last snapshot of the heaters,
// and everything that moves data between them and Gladys (discovery, states,
// scene events). index.js, scenes.js and widgets.js all go through it, so a
// command or a read is written once.
// -----------------------------------------------------------------------------

import { DEVICE_POLL_FREQUENCIES, createLogger } from '@gladysassistant/integration-sdk';
import { RinnaiClient } from './rinnai.js';
import { buildDevice, heaterIds, sceneEventsFor, stateEntries } from './devices/waterHeater.js';

const logger = createLogger({ name: 'service' });

// Gladys polls each device once a minute and a read lists every heater: reads
// closer than this share one cloud call.
const MIN_REFRESH_MS = 20_000;
// Gladys' poll ticks drift by a few milliseconds: a read due within the next
// half-minute runs now, so a 120 s interval does not slip to 180 s.
const POLL_TOLERANCE_MS = DEVICE_POLL_FREQUENCIES.EVERY_MINUTES / 2;
// Re-sent every 30 minutes even when unchanged, so history stays recent.
const HEARTBEAT_MS = 30 * 60 * 1000;

export function createService({ createClient = (config) => new RinnaiClient(config) } = {}) {
  let client = null;
  let config = null;
  let heaters = new Map();
  let lastRefresh = 0;
  let inFlight = null;
  let lastPoll = 0;

  const requireClient = () => {
    if (!client) {
      throw new Error('The integration is not configured: fill in the Rinnai account.');
    }
    return client;
  };

  // Send a command, then reflect it locally and publish it right away: the
  // cloud only reports it after a few seconds, and the next poll confirms it.
  async function command(gladys, id, send, patch) {
    const heater = heaters.get(id);
    if (!heater) {
      throw new Error(`Unknown heater ${id}`);
    }
    await send(requireClient());
    const updated = { ...heater, ...patch };
    heaters.set(id, updated);
    await gladys.publishChangedStates(stateEntries(gladys, updated));
    return updated;
  }

  const service = {
    /** (Re)create the cloud client from the user's config. */
    configure(newConfig) {
      config = newConfig;
      client = newConfig.email && newConfig.password ? createClient(newConfig) : null;
      lastRefresh = 0;
      lastPoll = 0;
    },

    get config() {
      return config;
    },

    get configured() {
      return client !== null;
    },

    heaters() {
      return [...heaters.values()];
    },

    heater(id) {
      return heaters.get(id);
    },

    /** The heater a Gladys device (or its external_id) stands for. */
    findHeater(gladys, deviceOrExternalId) {
      const externalId = deviceOrExternalId?.external_id ?? deviceOrExternalId;
      return service.heaters().find((h) => heaterIds(gladys, h).device === externalId);
    },

    /**
     * Read the heaters, publish what changed and fire the scene events.
     * Throws when the cloud cannot be reached or refuses the account.
     */
    async refresh(gladys, { force = false } = {}) {
      if (inFlight) {
        return inFlight;
      }
      if (!force && heaters.size > 0 && Date.now() - lastRefresh < MIN_REFRESH_MS) {
        return service.heaters();
      }
      inFlight = (async () => {
        const fresh = await requireClient().listHeaters();
        const previous = heaters;
        heaters = new Map(fresh.map((h) => [h.id, h]));
        lastRefresh = Date.now();
        await gladys.publishChangedStates(
          fresh.flatMap((h) => stateEntries(gladys, h)),
          { heartbeat: HEARTBEAT_MS },
        );
        for (const heater of fresh) {
          for (const event of sceneEventsFor(gladys, previous.get(heater.id), heater)) {
            try {
              await gladys.publishSceneEvent(event.key, event.data);
            } catch (err) {
              logger.error(`Scene event ${event.key} failed`, err);
            }
          }
        }
        return service.heaters();
      })().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },

    /**
     * Gladys polls every device once a minute; the cloud is read at the
     * interval the user chose (`poll_frequency`), by skipping the polls in
     * between. Resolves `true` when the cloud was read. A failed read throws
     * and is retried at the next poll.
     */
    async poll(gladys) {
      if (Date.now() - lastPoll < config.poll_frequency * 1000 - POLL_TOLERANCE_MS) {
        return false;
      }
      await service.refresh(gladys, { force: true });
      lastPoll = Date.now();
      return true;
    },

    /** The discovery payload: one device per heater of the account. */
    async discover(gladys) {
      const list = await service.refresh(gladys, { force: true });
      return list.map((heater) => buildDevice(gladys, heater));
    },

    /** Check the account and count its heaters, without publishing anything. */
    async testConnection() {
      return (await requireClient().listHeaters()).length;
    },

    // --- Commands: the cloud first, then the optimistic local state ---------
    setPower(gladys, id, on) {
      return command(gladys, id, (c) => c.setOperation(id, on), {
        operationEnabled: Boolean(on),
      });
    },

    setTemperature(gladys, id, celsius) {
      return command(gladys, id, (c) => c.setTemperature(id, celsius), {
        targetTemperature: Number(celsius),
      });
    },

    startRecirculation(gladys, id, minutes) {
      return command(gladys, id, (c) => c.startRecirculation(id, minutes), {
        recirculation: true,
      });
    },

    stopRecirculation(gladys, id) {
      return command(gladys, id, (c) => c.stopRecirculation(id), {
        recirculation: false,
      });
    },
  };
  return service;
}
