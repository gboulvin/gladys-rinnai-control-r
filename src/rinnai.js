// -----------------------------------------------------------------------------
// Rinnai Control-R cloud client.
//
// Reads go through the AppSync GraphQL API (one query lists the account's
// heaters with their shadow and live info); commands PATCH the heater's device
// shadow. Both are authenticated with the Cognito ID token (see cognito.js).
// The endpoints and the public API key are those of the Rinnai mobile app.
// The cloud speaks Fahrenheit: this module converts at its boundary, so the
// rest of the code only knows Celsius.
// -----------------------------------------------------------------------------

import { CognitoError, refreshTokens, signIn } from './cognito.js';

const GRAPHQL_URL =
  'https://s34ox7kri5dsvdr43bfgp6qh6i.appsync-api.us-east-1.amazonaws.com/graphql';
const SHADOW_URL =
  'https://698suy4zs3.execute-api.us-east-1.amazonaws.com/Prod/thing/{thing}/shadow';
const API_KEY = 'da2-dm2g4rqvjbaoxcpo4eccs3k5he';

export const MIN_TEMPERATURE_C = 38;
export const MAX_TEMPERATURE_C = 60;
export const MIN_RECIRCULATION_MINUTES = 1;
export const MAX_RECIRCULATION_MINUTES = 60;

const HEATERS_QUERY = `query GetUserByEmail($email: String) {
  getUserByEmail(email: $email) {
    items {
      devices {
        items {
          thing_name
          device_name
          model
          firmware
          shadow {
            set_domestic_temperature
            set_operation_enabled
            operation_enabled
            recirculation_enabled
            recirculation_duration
            recirculation_not_configured
            minimum_domestic_temperature
            maximum_domestic_temperature
          }
          info {
            domestic_combustion
            domestic_temperature
            m02_outlet_temperature
            lime_scale_error
          }
        }
      }
    }
  }
}`;

export const fahrenheitToCelsius = (f) => Math.round((((f - 32) * 5) / 9) * 10) / 10;
export const celsiusToFahrenheit = (c) => Math.round((c * 9) / 5 + 32);

// The cloud mixes booleans and "true"/"false" strings.
const toBool = (value) => value === true || String(value).toLowerCase() === 'true';
const toNumber = (value) => {
  const n = typeof value === 'string' && value.trim() === '' ? NaN : Number(value);
  return Number.isFinite(n) ? n : null;
};
const toCelsius = (value) => {
  const f = toNumber(value);
  return f === null ? null : fahrenheitToCelsius(f);
};

/** Flatten one cloud device into the heater snapshot the integration works on. */
export function normalizeHeater(raw) {
  const shadow = raw.shadow ?? {};
  const info = raw.info ?? {};
  return {
    id: raw.thing_name,
    name: raw.device_name || raw.model || raw.thing_name,
    model: raw.model ?? null,
    firmware: raw.firmware ?? null,
    operationEnabled: toBool(shadow.operation_enabled ?? shadow.set_operation_enabled),
    heating: toBool(info.domestic_combustion),
    targetTemperature: toCelsius(shadow.set_domestic_temperature ?? info.domestic_temperature),
    outletTemperature: toCelsius(info.m02_outlet_temperature),
    recirculation: toBool(shadow.recirculation_enabled),
    recirculationAvailable: !toBool(shadow.recirculation_not_configured),
    limeScaleError: toBool(info.lime_scale_error),
  };
}

export class RinnaiAuthError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RinnaiAuthError';
  }
}

const AUTH_ERRORS = new Set([
  'NotAuthorizedException',
  'UserNotFoundException',
  'UserNotConfirmedException',
  'PasswordResetRequiredException',
]);

export class RinnaiClient {
  constructor({ email, password, fetchImpl = fetch } = {}) {
    this.email = email;
    this.password = password;
    this.fetchImpl = fetchImpl;
    this.tokens = null;
  }

  async ensureToken() {
    if (this.tokens && Date.now() < this.tokens.expiresAt) {
      return this.tokens.idToken;
    }
    if (!this.email || !this.password) {
      throw new RinnaiAuthError('E-mail and password are required.');
    }
    try {
      if (this.tokens?.refreshToken) {
        try {
          this.tokens = await refreshTokens(this.tokens.refreshToken, {
            fetchImpl: this.fetchImpl,
          });
          return this.tokens.idToken;
        } catch {
          // Refresh token expired or revoked: fall through to a full sign-in.
        }
      }
      this.tokens = await signIn(this.email, this.password, { fetchImpl: this.fetchImpl });
    } catch (err) {
      this.tokens = null;
      if (err instanceof CognitoError && AUTH_ERRORS.has(err.code)) {
        throw new RinnaiAuthError(`Rinnai refused the sign-in (${err.code}).`);
      }
      throw err;
    }
    return this.tokens.idToken;
  }

  async request(url, { method, body, headers }) {
    const idToken = await this.ensureToken();
    const response = await this.fetchImpl(url, {
      method,
      body,
      headers: { ...headers, Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status === 401 || response.status === 403) {
      this.tokens = null; // stale token: sign in again at the next call
    }
    if (!response.ok) {
      throw new Error(`Rinnai cloud answered HTTP ${response.status}`);
    }
    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch {
      return text; // the shadow endpoint answers a bare "success"
    }
  }

  /** The account's water heaters, normalized. */
  async listHeaters() {
    const payload = await this.request(GRAPHQL_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
      body: JSON.stringify({ query: HEATERS_QUERY, variables: { email: this.email } }),
    });
    if (payload?.errors?.length) {
      throw new Error(`Rinnai GraphQL error: ${payload.errors.map((e) => e.message).join('; ')}`);
    }
    const user = payload?.data?.getUserByEmail?.items?.[0];
    return (user?.devices?.items ?? []).filter((d) => d?.thing_name).map(normalizeHeater);
  }

  async setShadow(thingName, settings) {
    await this.request(SHADOW_URL.replace('{thing}', encodeURIComponent(thingName)), {
      method: 'PATCH',
      headers: {
        'User-Agent': 'okhttp/3.12.1',
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json, text/plain, */*',
      },
      body: JSON.stringify(settings),
    });
  }

  setOperation(thingName, enabled) {
    return this.setShadow(thingName, { set_operation_enabled: Boolean(enabled) });
  }

  setTemperature(thingName, celsius) {
    const value = Number(celsius);
    if (!(value >= MIN_TEMPERATURE_C && value <= MAX_TEMPERATURE_C)) {
      throw new RangeError(
        `Temperature must be between ${MIN_TEMPERATURE_C} and ${MAX_TEMPERATURE_C} °C.`,
      );
    }
    return this.setShadow(thingName, {
      set_priority_status: true,
      set_domestic_temperature: celsiusToFahrenheit(value),
    });
  }

  startRecirculation(thingName, minutes) {
    const value = Math.round(Number(minutes));
    if (!(value >= MIN_RECIRCULATION_MINUTES && value <= MAX_RECIRCULATION_MINUTES)) {
      throw new RangeError(
        `Recirculation must last ${MIN_RECIRCULATION_MINUTES} to ${MAX_RECIRCULATION_MINUTES} minutes.`,
      );
    }
    return this.setShadow(thingName, {
      recirculation_duration: String(value),
      set_recirculation_enabled: true,
    });
  }

  stopRecirculation(thingName) {
    return this.setShadow(thingName, { set_recirculation_enabled: false });
  }
}
