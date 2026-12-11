// -----------------------------------------------------------------------------
// Integration configuration, filled in by the user in Gladys from the
// `config_schema` of the manifest (`gladys.getConfig()` / `onConfigUpdated`).
// This module only provides defaults and normalizes the received object.
// -----------------------------------------------------------------------------

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest. `email` and `password` have none.
export const DEFAULT_CONFIG = {
  // Seconds between two reads of the Rinnai cloud. Gladys polls at most once a
  // minute: slower intervals are applied by skipping polls (see createPoller).
  poll_frequency: 120,
  // Minutes the recirculation pump runs when started from Gladys (1 to 60).
  recirculation_minutes: 10,
};

const clamp = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  return {
    email: String(raw.email ?? '').trim(),
    password: String(raw.password ?? ''),
    poll_frequency: clamp(raw.poll_frequency, 60, 3600, DEFAULT_CONFIG.poll_frequency),
    recirculation_minutes: clamp(
      raw.recirculation_minutes,
      1,
      60,
      DEFAULT_CONFIG.recirculation_minutes,
    ),
  };
}
