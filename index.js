// -----------------------------------------------------------------------------
// Entry point of the Rinnai Control-R integration.
//
// SDK wiring only: the cloud client, the heaters and the commands live in
// src/. This file:
//   1. instantiates the SDK (connection, auth, reconnection: handled for you);
//   2. registers the event handlers BEFORE connect();
//   3. connects, reads the config and publishes the heaters of the account.
//
// The Gladys supervisor provides GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN
// and GLADYS_INTEGRATION_SELECTOR: `new GladysIntegration()` reads them.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './src/config.js';
import { createService } from './src/service.js';
import { FEATURE, heaterIds } from './src/devices/waterHeater.js';
import { SCENE_ACTIONS } from './src/scenes.js';
import { WIDGETS, refreshWidgets } from './src/widgets.js';

const gladys = new GladysIntegration();
const service = createService();
service.configure(normalizeConfig());

const NOT_CONFIGURED = {
  en: 'Fill in your Rinnai account in the configuration.',
  fr: 'Renseignez votre compte Rinnai dans la configuration.',
  de: 'Tragen Sie Ihr Rinnai-Konto in der Konfiguration ein.',
  es: 'Introduzca su cuenta Rinnai en la configuración.',
};
const SIGN_IN_REFUSED = {
  en: 'Rinnai refused the e-mail or password.',
  fr: "Rinnai a refusé l'e-mail ou le mot de passe.",
  de: 'Rinnai hat E-Mail oder Passwort abgelehnt.',
  es: 'Rinnai rechazó el correo o la contraseña.',
};
const CLOUD_UNREACHABLE = {
  en: 'The Rinnai cloud cannot be reached, retrying.',
  fr: 'Le cloud Rinnai est injoignable, nouvelle tentative en cours.',
  de: 'Die Rinnai-Cloud ist nicht erreichbar, neuer Versuch läuft.',
  es: 'No se puede acceder a la nube de Rinnai, reintentando.',
};

// Report the outcome of a cloud call as the connection status shown in the
// Configuration screen (the container can be RUNNING while the account is not).
async function reportStatus(error) {
  if (!error) {
    await gladys.setConnectionStatus(true);
  } else if (!service.configured) {
    await gladys.setConnectionStatus(false, NOT_CONFIGURED);
  } else {
    await gladys.setConnectionStatus(
      false,
      error.name === 'RinnaiAuthError' ? SIGN_IN_REFUSED : CLOUD_UNREACHABLE,
    );
  }
}

// Publish the heaters of the account (idempotent upsert by external_id).
async function publishHeaters() {
  if (!service.configured) {
    await reportStatus(new Error('not configured'));
    return;
  }
  try {
    await gladys.publishDiscoveredDevices(await service.discover(gladys));
    await reportStatus(null);
  } catch (err) {
    logger.error('Reading the Rinnai cloud failed', err);
    await reportStatus(err).catch(() => {});
  }
  refreshWidgets(gladys);
}

// --- Discovery: Gladys asks for the list of devices --------------------------
gladys.onScanRequest(async () => {
  logger.info('onScanRequest -> publishing the heaters');
  await publishHeaters();
});

// --- Command: the user acts on a controllable feature ------------------------
gladys.onSetValue(async (device, feature, value) => {
  logger.info(`onSetValue <- ${feature.external_id} = ${value}`);
  const heater = service.findHeater(gladys, device);
  if (!heater) {
    // Throw: the SDK sends a success:false acknowledgement to Gladys.
    throw new Error(`Unknown water heater ${device.external_id}`);
  }
  const ids = heaterIds(gladys, heater);
  switch (feature.external_id) {
    case ids.feature(FEATURE.POWER):
      await service.setPower(gladys, heater.id, value === 1);
      break;
    case ids.feature(FEATURE.TARGET):
      await service.setTemperature(gladys, heater.id, value);
      break;
    case ids.feature(FEATURE.RECIRCULATION):
      if (value === 1) {
        await service.startRecirculation(gladys, heater.id, service.config.recirculation_minutes);
      } else {
        await service.stopRecirculation(gladys, heater.id);
      }
      break;
    default:
      throw new Error(`Feature ${feature.external_id} is read-only`);
  }
  refreshWidgets(gladys);
});

// --- Polling: Gladys asks to refresh a device --------------------------------
// One cloud read serves every heater: see service.poll.
gladys.onPoll(async () => {
  try {
    if (await service.poll(gladys)) {
      await reportStatus(null);
      refreshWidgets(gladys);
    }
  } catch (err) {
    logger.error('Poll failed', err);
    await reportStatus(err).catch(() => {});
    throw err;
  }
});

// --- Manifest action: the "Test the connection" button -----------------------
gladys.onAction('test_connection', async () => {
  if (!service.configured) {
    return NOT_CONFIGURED;
  }
  try {
    const count = await service.testConnection();
    return {
      en: `Connected: ${count} water heater(s) found.`,
      fr: `Connecté : ${count} chauffe-eau trouvé(s).`,
      de: `Verbunden: ${count} Warmwasserbereiter gefunden.`,
      es: `Conectado: ${count} calentador(es) encontrado(s).`,
    };
  } catch (err) {
    logger.error('Connection test failed', err);
    return err.name === 'RinnaiAuthError' ? SIGN_IN_REFUSED : CLOUD_UNREACHABLE;
  }
});

// --- Scene actions (Gladys 5.1+) ---------------------------------------------
// Scene TRIGGERS need no handler: service.refresh fires them with
// publishSceneEvent when a heater starts or stops heating (src/service.js).
for (const [actionKey, handler] of Object.entries(SCENE_ACTIONS)) {
  gladys.onSceneAction(actionKey, (fields) => handler(gladys, { fields, service }));
}

// --- Dashboard widgets (Gladys 5.1+) -----------------------------------------
for (const [widgetKey, widget] of Object.entries(WIDGETS)) {
  gladys.onWidgetGet(widgetKey, (request) => widget.get(gladys, { ...request, service }));
  if (typeof widget.action === 'function') {
    gladys.onWidgetAction(widgetKey, (actionKey, params, { settings }) =>
      widget.action(gladys, { actionKey, params, settings, service }),
    );
  }
}

// --- Configuration updated by the user ---------------------------------------
gladys.onConfigUpdated(async (newConfig) => {
  logger.info('onConfigUpdated -> new configuration received');
  service.configure(normalizeConfig(newConfig));
  await publishHeaters();
});

// --- Connection lifecycle ----------------------------------------------------
gladys.on('connected', async () => {
  try {
    service.configure(normalizeConfig(await gladys.getConfig()));
    await publishHeaters();
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
    await gladys
      .setConnectionStatus(false, {
        en: 'Initialization failed, check the integration logs.',
        fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
        de: 'Initialisierung fehlgeschlagen, siehe Logs der Integration.',
        es: 'La inicialización falló, consulte los registros de la integración.',
      })
      .catch(() => {});
  }
});

// --- Graceful shutdown -------------------------------------------------------
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
});

// --- Startup -----------------------------------------------------------------
logger.info('Starting the Rinnai Control-R integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
