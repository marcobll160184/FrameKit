# FrameKit

Deutschsprachige Homescreen-Web-App für Foto-Equipment. Das eigene Inventar und das Beispielinventar liegen in getrennten IndexedDB-Datenbanken. Die statische App hat keine Serverdatenbank und lädt ihre Inhalte und Schriften lokal.

## Start

FrameKit über [GitHub Pages](https://marcobll160184.github.io/FrameKit/) öffnen. Auf dem iPhone die App in Safari öffnen und über das Teilen-Menü **Zum Home-Bildschirm** wählen. Nach dem ersten vollständigen Laden kann die App auch ohne Internet starten.

Zum lokalen Testen vom Projektverzeichnis aus:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

[Inventar öffnen](http://127.0.0.1:8765/) oder [Beispielinventar öffnen](http://127.0.0.1:8765/?demo=1).

## Inventar

- Einträge erfassen, bearbeiten, als verkauft markieren und löschen.
- Suche nach Name, Händler, Kategorie und Notizen. Filter für Kategorien und Bestandsstatus.
- Gesamtkaufsumme und Kategoriesummen enthalten den Kaufpreis verkaufter Ausrüstung. Gelöschte Einträge fallen aus den Summen heraus.
- Sicherung per JSON exportieren und wieder importieren. Ein Import ersetzt nach Bestätigung das aktuell geöffnete Inventar.
- Hell-, Dunkel- und Nachtmodus sowie ein Rechner für Brennweiten und gängige Crop-Faktoren.

Datensicherungen enthalten die eingegebenen Inventardaten im Klartext. Daten beim Wechsel der Website-Adresse oder des Geräts per Export und Import übertragen.

## GitHub Pages

In **Settings → Pages** die Quelle **Deploy from a branch** wählen und `main` sowie `/ (root)` auswählen. Beim Update von Dateien im Offline-Cache in `sw.js` den Cache-Versionsnamen erhöhen.
