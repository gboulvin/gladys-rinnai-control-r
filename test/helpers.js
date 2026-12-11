// Shared test doubles: a fake Rinnai client and heater snapshots. No network.
import { createService } from '../src/service.js';
import { normalizeConfig } from '../src/config.js';

export const heater = (overrides = {}) => ({
  id: 'thing-1',
  name: 'Garage heater',
  model: 'RE199',
  firmware: '1.0',
  operationEnabled: true,
  heating: false,
  targetTemperature: 49,
  outletTemperature: 21.5,
  recirculation: false,
  recirculationAvailable: true,
  limeScaleError: false,
  ...overrides,
});

export class FakeClient {
  constructor(heaters = [heater()]) {
    this.heaters = heaters;
    this.calls = [];
  }
  async listHeaters() {
    this.calls.push(['listHeaters']);
    return this.heaters.map((h) => ({ ...h }));
  }
  async setOperation(id, on) {
    this.calls.push(['setOperation', id, on]);
  }
  async setTemperature(id, c) {
    this.calls.push(['setTemperature', id, c]);
  }
  async startRecirculation(id, minutes) {
    this.calls.push(['startRecirculation', id, minutes]);
  }
  async stopRecirculation(id) {
    this.calls.push(['stopRecirculation', id]);
  }
}

export function makeService(client = new FakeClient(), raw = {}) {
  const service = createService({ createClient: () => client });
  service.configure(normalizeConfig({ email: 'me@example.com', password: 'secret', ...raw }));
  return { service, client };
}
