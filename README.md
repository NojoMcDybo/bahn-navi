# Bahn-Navi (Prototyp)

Privates, nicht kommerzielles Projekt. Code unter MIT-Lizenz, Kontakt über die Issues dieses Repositorys.

Drei Seiten ohne Build-Schritt:

- `index.html`: Vergleicht für den eigenen Zug alle nächsten Ausstiege und empfiehlt den schnellsten Weg zum Ziel.
- `start.html` (Prototyp der neuen Startseite, noch nicht verlinkt): gezeichneter Zug in Ebenen (`zeichnung.js`), darunter ein Automat, der die gesuchte Verbindung als Fahrkarte druckt (`fahrkarte.js`), und eine Sammlung der abgerissenen Karten im Speicher des Browsers. Kein gültiger Fahrausweis. Ein Tipp auf den Zug klappt die Zeichnung auf und übergibt an `welt.html`: Die 3D-Seite meldet, wo die Zugspitze steht, die Zeichnung legt sich genau darüber. Alle Maße folgen 1 : √2 (DIN 476), dadurch ist die gefaltete Karte genau ein Sammelabschnitt.
- `test.html`: Testpult für die Startseite im Browser: Gerätegröße, Hell/Dunkel, Zeitlupe und Dauer jeder Abfrage. `start.html` hat denselben Aufbau und denselben Rechenkern wie die iPhone-App.
- `ios/`: iPhone-App in SwiftUI (ab iOS 18). Oberfläche, Zeichnung und Animationen sind nativ. Rechenregeln und Formen der Zeichnung kommen aus denselben Modulen wie hier: `node ios/werkzeug/kern.mjs` packt sie zu `ios/BahnNavi/kern.js`, nach Änderungen an `kern.js`, `fahrkarte.js`, `zugarten.js` oder `zeichnung.js` neu ausführen (ein Test merkt, wenn man es vergisst). 3D-Karte und Live-Hilfe sind die Webseiten von hier, beim Bauen eingepackt. Gebaut wird auf dem Mac-Runner: `.github/workflows/iphone.yml`. Ein Tag `testflight-<nummer>` lädt zu TestFlight hoch.
- `welt.html?trip=ID`: Der Zug auf einer 3D-Karte aus echten Kartendaten, mit Zeitleiste und Vorspulen. Umschaltbar: Karte (sachlich, mit eigenen Nachtfarben), Teppich, Sparsam, Holz und Strecke, von oben oder mitfahrend, Tag oder Nacht, klar oder gemalt. Stufenlos zoombar vom Zug bis zur ganzen Strecke, dafür wechselt die Karte zwischen fünf Kartenstufen; beim Teppich rollen neue Stücke aus. `welt.js` steuert Zug, Kamera und Licht, `kacheln.js` baut die Stadt, `zugarten.js` kennt die übliche Baureihe je Linie, `zuege3d.js` baut daraus die Zugmodelle. `gleise.js` setzt jeden Zug auf ein Gleis der Karte: Zweigleisige Strecken bekommen zwei Gleise mit Rechtsverkehr, belegte Gleise werden umfahren. Welches Gleis ein Zug wirklich nimmt, steht nicht in den Daten, das ist eine Annahme. Findet sich kein freies Gleis, werden Wagen des weniger wichtigen Zuges ausgeblendet. Züge behalten beim Zoomen ihre Länge. Erst wenn der Zug auf dem Bildschirm schmaler als etwa 3,5 Punkte ist, kommt mit eigener Animation ein Zeichen je Welt dazu (Luftballon, Wimpel, Spielfigur, Knopf, Pfeil). Entwürfe ohne Menüeintrag: `&welt=modell` oder `leitstand`.
- `strecke.html?trip=ID`: Ältere 3D-Ansicht mit Luftbildern (nicht mehr verlinkt).

Start: `python -m http.server 5178 --bind 127.0.0.1`, dann http://localhost:5178 öffnen. Tests: `node --test`.

## Regeln der Datenquellen

- Fahrten: [Transitous](https://transitous.org/sources/), nur für offene, nicht kommerzielle Projekte. Ab 720 Routenabfragen am Tag vorher absprechen.
- Karte der Spielzeugwelt: basemap.de Vektorkacheln, © GeoBasis-DE / BKG, CC BY 4.0. Quellenangabe mit "Daten verändert" muss sichtbar bleiben. Gibt es nur für Deutschland.
- Baureihen in `zugarten.js`: Die Linientabellen stammen aus den Wikipedia-Artikeln [Liste der Intercity-Express-Linien](https://de.wikipedia.org/wiki/Liste_der_Intercity-Express-Linien), [Liste der Intercity-Linien](https://de.wikipedia.org/wiki/Liste_der_Intercity-Linien_(Deutschland)) und [Liste der SPNV-Linien in Nordrhein-Westfalen](https://de.wikipedia.org/wiki/Liste_der_SPNV-Linien_in_Nordrhein-Westfalen), gekürzt, Stand 23.12.2026. Dieser Teil steht unter CC BY-SA 4.0, nicht unter MIT. Eine echte Wagenreihung je Fahrt ist nicht dabei, die App nennt deshalb immer nur das Übliche.
- 3D-Gebäude in `strecke.html` (BKG): Testphase, Quellenangabe muss sichtbar bleiben, Daten nicht speichern.
- Luftbilder in `strecke.html` gibt es bisher nur für NRW, sonst erscheint die Karte von basemap.de.
