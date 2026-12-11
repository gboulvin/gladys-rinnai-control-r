# Rinnai Control-R

Steuern Sie Ihre Rinnai Control-R Durchlauferhitzer über die Rinnai-Cloud aus Gladys.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store für externe Integrationen.
2. Suchen Sie **Rinnai Control-R** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

Öffnen Sie den Tab **Konfiguration** und geben Sie **E-Mail** und **Passwort** Ihres Rinnai Control-R App-Kontos ein (dieselben wie in der mobilen App). Optional stellen Sie das Aktualisierungsintervall (60 bis 3600 s, standardmäßig 120) und die Zirkulationsdauer (1 bis 60 Min., standardmäßig 10) ein. Speichern Sie und nutzen Sie **Verbindung testen**: Die Integration meldet, wie viele Warmwasserbereiter sie gefunden hat. Ihre Zugangsdaten bleiben in Gladys und werden nur an die Rinnai-Cloud gesendet.

## Geräte

Gehen Sie zu **Integrationen → Rinnai Control-R → Erkennung** und fügen Sie Ihre Warmwasserbereiter hinzu. Jeder hat: **Ein/Aus**, **Solltemperatur** (38 bis 60 °C), **Heizen** (Brenner an, nur lesbar), **Auslauftemperatur** (nur lesbar) und, wenn das Gerät an eine Zirkulationsleitung angeschlossen ist, einen Schalter **Zirkulation**, der die Pumpe für die eingestellte Dauer startet. Die Rinnai-Cloud arbeitet in Fahrenheit: Die Werte werden in Celsius umgerechnet.

## Szenen und Dashboards

**Auslöser**: _Heizen gestartet oder beendet_ (Filter nach Gerät und Änderung; Variablen: Name, Änderung, Auslauftemperatur) und _Entkalkung nötig_.

**Aktionen**: _Wassertemperatur einstellen_, _Zirkulation starten_, _Zirkulation stoppen_ und _Warmwasserbereiter aktualisieren_.

**Widget**: _Warmwasserbereiter_ zeigt die Auslauftemperatur live, den Zustand jedes Geräts (aus, bereit, heizt, Entkalkung nötig) und Schaltflächen zum Starten der Zirkulation und zum Aktualisieren.

## Grenzen

Die Integration liest die Rinnai-Cloud (kein lokaler Zugriff): Sie braucht eine Internetverbindung, und die Zustände sind so aktuell wie das Aktualisierungsintervall. Sie ist für die USA und Kanada gedacht, wo Control-R verkauft wird. Rinnai kann seine Cloud ohne Vorankündigung ändern.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Gladys-Community-Forum](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/gboulvin/gladys-rinnai-control-r/issues).
