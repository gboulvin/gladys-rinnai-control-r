# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.2.1] - 2026-12-24

### Security

- Runtime dependency `ws` updated to 8.23.4 (GHSA-37g9-w4hg-h9qr: memory exhaustion through unbounded automatic pong replies).

## [1.2.0] - 2026-12-11

## [1.1.0] - 2026-12-11

### Added

- Rinnai Control-R integration, reproducing the Home Assistant one: sign in with the Rinnai app account (AWS Cognito SRP, cloud only) and find the account's water heaters automatically.
- Water heater device: power, target temperature (38 to 60 °C), heating state, outlet temperature and, when a recirculation loop is wired, a recirculation switch.
- Scene triggers _Heating started or stopped_ and _Descaling needed_, scene actions _Set the water temperature_, _Start recirculation_, _Stop recirculation_ and _Refresh the water heaters_, and the _Water heaters_ dashboard widget.
- _Test the connection_ button, connection status and refresh interval in the configuration.
- Manifest texts and documentation in English, French, German and Spanish; the manifest declares the cloud transport and the countries US and CA.

### Changed

- The Gladys integration SDK is at its latest version (`0.16.1`, already the one of the template).

### Removed

- The demonstration devices, scene trigger, action and widget, and the Open-Meteo example of the template.

[Unreleased]: https://github.com/gboulvin/gladys-rinnai-control-r/compare/v1.2.1...HEAD
[1.2.1]: https://github.com/gboulvin/gladys-rinnai-control-r/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/gboulvin/gladys-rinnai-control-r/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/gboulvin/gladys-rinnai-control-r/releases/tag/v1.1.0
