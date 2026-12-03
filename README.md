# FrameKit

Deutschsprachige Homescreen-Web-App für Foto-Equipment. Das eigene Inventar und das Beispielinventar liegen in getrennten IndexedDB-Datenbanken. Die statische App hat keine Serverdatenbank. Die Himmelsberechnung läuft auf dem Gerät. Optional geladene Kartenkacheln kommen von OpenStreetMap.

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

## Himmel und Fotowerkzeuge

- **Verlauf** zeigt Winkel, aktuelle Positionen, Auf- und Untergänge, Kulmination und Dämmerung für GPS- oder manuell gewählte Koordinaten. Alle Ortszeiten werden in der Gerätezeitzone angezeigt.
- **Schatten** zeigt Richtung und Länge für senkrechte Objekte auf ebenem Boden. Das Ortsraster funktioniert offline. Die optionale OpenStreetMap-Karte lädt nur Kacheln für den sichtbaren Ausschnitt.
- **Kalender** berechnet Mondphasen, Mond- und Sonnenfinsternisse sowie scheinbare Planetenannäherungen bis 5°. Die lokale Beurteilung einer Annäherung bezieht sich auf den Zeitpunkt des kleinsten Abstands.
- **Sterne & AR** zeigt Sternbilder im manuellen Himmel und über dem Kamerabild mit Kompassfreigabe. Die AR-Ausrichtung ist näherungsweise. Bildwinkel und Richtung sind korrigierbar. Kamera und GPS starten erst nach Antippen der jeweiligen Schaltfläche.
- **Werkzeuge** enthält den Crop-Rechner und den ND-Belichtungsrechner.

- **Gutes Licht** zeigt goldene und blaue Stunde, mondlose Dunkelheit und das Galaktische Zentrum. Mit dem Zeitregler und den Zeitfenstern springst du direkt zu einer Aufnahmezeit.
- **Aufnahmepläne** speichern Orte, Zeitpunkte und Notizen in einer lokalen IndexedDB. Beispielansicht und eigenes Inventar haben jeweils eigene Pläne.
- **Schärfe & Bildausschnitt** berechnet Nah-/Fernpunkt, Hyperfokaldistanz, Bildwinkel und Motivfläche. Der Stern-Rechner schätzt die Belichtungsgrenze anhand Pixelgröße, Deklination und zulässiger Bewegung. Dazu kommen Belichtungsumrechnung, Zeitraffer und Countdown.
- **Rotlicht** ist über das Mondsymbol erreichbar. Die Stufe unter Einstellungen ändert die Farben und die Darstellung von Kamera und Karte innerhalb von FrameKit.

Als funktionale Referenz diente der [PhotoPills User Guide](https://www.photopills.com/user-guide). Nicht alle Algorithmen oder Definitionen sind identisch.

Astronomische Berechnungen mit [Astronomy Engine 2.1.19](https://github.com/cosinekitty/astronomy) ([MIT-Lizenz](astronomy-LICENSE.txt)). Sternbildlinien und Namen aus [d3-celestial](https://github.com/ofrohn/d3-celestial/tree/master/data), zusammengestellt in `constellations.json` ([BSD-Lizenz](celestial-LICENSE.txt)). Position des galaktischen Zentrums nach [NASA Science](https://science.nasa.gov/asset/hubble/compass-and-scale-image-for-milky-way-center/). Kartenmaterial © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright).

## GitHub Pages

In **Settings → Pages** die Quelle **Deploy from a branch** wählen und `main` sowie `/ (root)` auswählen. Beim Update von Dateien im Offline-Cache in `sw.js` den Cache-Versionsnamen erhöhen.
