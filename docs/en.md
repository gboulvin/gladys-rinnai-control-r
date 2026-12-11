# Rinnai Control-R

Control your Rinnai Control-R tankless water heaters from Gladys, through the Rinnai cloud.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **Rinnai Control-R** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

Open the **Configuration** tab and enter the **e-mail** and **password** of your Rinnai Control-R app account (the same ones as in the mobile app). Optionally set the refresh interval (60 to 3600 s, 120 by default) and the recirculation duration (1 to 60 min, 10 by default). Save, then use **Test the connection**: the integration tells how many water heaters it found. Your credentials stay in Gladys and are only sent to the Rinnai cloud.

## Devices

Go to **Integrations → Rinnai Control-R → Discovery** and add your water heaters. Each one has: **Power** (on/off), **Target temperature** (38 to 60 °C), **Heating** (burner on, read-only), **Outlet temperature** (read-only) and, when the heater is wired to a recirculation loop, a **Recirculation** switch that runs the pump for the configured duration. The Rinnai cloud works in Fahrenheit: values are converted to Celsius.

## Scenes and dashboards

**Triggers**: _Heating started or stopped_ (filter by heater and by change; variables: heater name, change, outlet temperature) and _Descaling needed_.

**Actions**: _Set the water temperature_, _Start recirculation_, _Stop recirculation_ and _Refresh the water heaters_.

**Widget**: _Water heaters_ shows the outlet temperature live, the state of each heater (off, idle, heating, descaling needed) and buttons to start the recirculation and refresh.

## Limits

The integration reads the Rinnai cloud (no local access): it needs an Internet connection and states are as fresh as the refresh interval. It is meant for the United States and Canada, where Control-R is sold. Rinnai may change its cloud without notice.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/gboulvin/gladys-rinnai-control-r/issues).
