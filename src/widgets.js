// -----------------------------------------------------------------------------
// Dashboard widgets (SDK v0.14+, Gladys 5.1+).
//
// The manifest `widgets` field declares the identity (key, label, icon); at
// runtime the integration returns a DECLARATIVE content that the core renders
// with its own theme and translations. Each WIDGETS entry exposes:
//   - get(gladys, { settings, language, units, service }): the content;
//   - action(gladys, { actionKey, params, settings, service }): a tapped button.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { FEATURE, heaterIds } from './devices/waterHeater.js';

const logger = createLogger({ name: 'widgets' });

export const HEATERS_WIDGET = 'water_heaters';

// Action keys are unique within a content: one recirculate_<n> per heater.
const ACTIONS = { RECIRCULATE: 'recirculate', REFRESH: 'refresh' };

// The budget of a widget content: 4 buttons, 6 tiles, 10 status rows.
const MAX_HEATERS = 3;

const TEXTS = {
  heating: { en: 'Heating', fr: 'Chauffe', de: 'Heizt', es: 'Calentando' },
  idle: { en: 'Idle', fr: 'Au repos', de: 'Bereit', es: 'En reposo' },
  off: { en: 'Off', fr: 'Éteint', de: 'Aus', es: 'Apagado' },
  limescale: {
    en: 'Descaling needed',
    fr: 'Détartrage requis',
    de: 'Entkalkung nötig',
    es: 'Requiere desincrustar',
  },
  refresh: { en: 'Refresh', fr: 'Actualiser', de: 'Aktualisieren', es: 'Actualizar' },
  notConfigured: {
    en: 'Fill in your Rinnai account in the integration settings.',
    fr: "Renseignez votre compte Rinnai dans la configuration de l'intégration.",
    de: 'Tragen Sie Ihr Rinnai-Konto in den Einstellungen der Integration ein.',
    es: 'Introduzca su cuenta Rinnai en la configuración de la integración.',
  },
  noHeater: {
    en: 'No water heater found on this Rinnai account.',
    fr: 'Aucun chauffe-eau trouvé sur ce compte Rinnai.',
    de: 'Kein Warmwasserbereiter in diesem Rinnai-Konto gefunden.',
    es: 'No se encontró ningún calentador en esta cuenta Rinnai.',
  },
};

const recirculateLabel = (name) => ({
  en: `Recirculate ${name}`.slice(0, 24),
  fr: `Recircul. ${name}`.slice(0, 24),
  de: `Zirkul. ${name}`.slice(0, 24),
  es: `Recircul. ${name}`.slice(0, 24),
});

function statusOf(heater) {
  if (!heater.operationEnabled) {
    return { value: TEXTS.off, color: WIDGET_COLORS.NEUTRAL };
  }
  return heater.heating
    ? { value: TEXTS.heating, color: WIDGET_COLORS.WARNING }
    : { value: TEXTS.idle, color: WIDGET_COLORS.SUCCESS };
}

export const WIDGETS = {
  [HEATERS_WIDGET]: {
    async get(gladys, { service }) {
      logger.debug(`onWidgetGet <- ${HEATERS_WIDGET}`);
      if (!service.configured) {
        return { components: [{ type: 'text', text: TEXTS.notConfigured }] };
      }
      const heaters = service.heaters().slice(0, MAX_HEATERS);
      if (heaters.length === 0) {
        return { components: [{ type: 'text', text: TEXTS.noHeater }] };
      }
      const rows = heaters.map((heater) => ({
        label: heater.name.slice(0, 40),
        icon: 'droplet',
        ...statusOf(heater),
      }));
      for (const heater of heaters.filter((h) => h.limeScaleError)) {
        rows.push({
          label: heater.name.slice(0, 40),
          icon: 'alert-triangle',
          value: TEXTS.limescale,
          color: WIDGET_COLORS.DANGER,
        });
      }
      return {
        // States are polled from the cloud: index.js nudges the widget after
        // each read, the TTL is the safety net.
        ttl_seconds: 120,
        components: [
          // Live tiles follow the published states, no TTL involved.
          ...heaters.map((heater) => ({
            type: 'value',
            label: heater.name.slice(0, 24),
            icon: 'thermometer',
            device_feature: heaterIds(gladys, heater).feature(FEATURE.OUTLET),
          })),
          { type: 'status', items: rows },
          // `params` are declared HERE and sent back as-is: the handler never
          // receives user input.
          ...heaters
            .filter((heater) => heater.recirculationAvailable)
            .slice(0, 2)
            .map((heater, index) => ({
              type: 'button',
              label: recirculateLabel(heater.name),
              icon: 'repeat',
              style: 'secondary',
              action: {
                key: `${ACTIONS.RECIRCULATE}_${index + 1}`,
                params: { device: heaterIds(gladys, heater).device },
              },
            })),
          {
            type: 'button',
            label: TEXTS.refresh,
            icon: 'refresh-cw',
            style: 'secondary',
            action: { key: ACTIONS.REFRESH },
          },
        ],
      };
    },

    // Resolve an optional toast (multi-language object, ≤ 200 characters).
    async action(gladys, { actionKey, params, service }) {
      logger.info(`onWidgetAction <- ${HEATERS_WIDGET}.${actionKey}`);
      if (actionKey.startsWith(`${ACTIONS.RECIRCULATE}_`)) {
        const heater = service.findHeater(gladys, params.device);
        if (!heater) {
          throw new Error('Unknown water heater');
        }
        await service.startRecirculation(gladys, heater.id, service.config.recirculation_minutes);
        return {
          en: 'Recirculation started.',
          fr: 'Recirculation lancée.',
          de: 'Zirkulation gestartet.',
          es: 'Recirculación iniciada.',
        };
      }
      if (actionKey === ACTIONS.REFRESH) {
        await service.refresh(gladys, { force: true });
        return {
          en: 'Data refreshed.',
          fr: 'Données actualisées.',
          de: 'Daten aktualisiert.',
          es: 'Datos actualizados.',
        };
      }
      // Throwing acks the action as failed: the message reaches the user.
      throw new Error(`Unknown widget action: ${actionKey}`);
    },
  },
};

/**
 * Freshness nudge: ask the core to re-pull every widget NOW instead of waiting
 * for the TTL (fire-and-forget, rate-limited core-side, dropped while the
 * socket is down: also call it after every (re)connection).
 */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
