# Bahn-Navi (Prototyp)

Privates, nicht kommerzielles Projekt. © 2026 NojoMcDybo. Code unter der [GNU GPL, nur Version 3](LICENSE) (GPL-3.0-only); Stände bis einschließlich `55efe33` stehen unter MIT. Kontakt über die Issues dieses Repositorys.

Zwei Seiten ohne Build-Schritt:

- `index.html`: Vergleicht für den eigenen Zug alle nächsten Ausstiege und empfiehlt den schnellsten Weg zum Ziel. „Mitfahrt erkennen“ vergleicht den Standort mit den Strecken der Züge (`mitfahrt.js`): ob man im Zug sitzt, in einem anderen oder nicht mehr. Geprüft mit simulierten Fahrten, noch nicht in einem echten Zug. „Fahrt aufzeichnen“ (`aufnahme.js`) speichert echte Fahrten im Browser, `node werkzeug/nachspielen.mjs <Datei>` spielt sie nach. Die Dateien enthalten genaue Wege und gehören nach `fahrten/`, der Ordner wird nicht eingecheckt.
- `strecke.html?trip=ID`: Der Zug in 3D mit Zeitleiste und Vorspulen.

Start: `python -m http.server 5178 --bind 127.0.0.1`, dann http://localhost:5178 öffnen. Tests: `node --test`.

## Regeln der Datenquellen

- Fahrten: [Transitous](https://transitous.org/sources/), nur für offene, nicht kommerzielle Projekte. Ab 720 Routenabfragen am Tag vorher absprechen.
- 3D-Gebäude (BKG): Testphase, Quellenangabe muss sichtbar bleiben, Daten nicht speichern.
- Luftbilder gibt es bisher nur für NRW, sonst erscheint die Karte von basemap.de.
