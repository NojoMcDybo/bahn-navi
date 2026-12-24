# Gestaltung

**Stimmung:** ruhig, mechanisch, Bahnhof.

**Farben** (Werte in `grund.css`, in der App in `BahnNaviApp.swift`)
- Rot `#d70015`: der eigene Zug, die gewählte Strecke, Schnellzüge, die eine wichtigste Taste. Sonst nirgends.
- Schwarz (nachts Weiß): Züge mit Deutschlandticket, Anzeigetafel, gewählter Eintrag.
- Grau: alles, was nur Hintergrund ist. Die Karte hat keine eigene Farbe.
- Farbe steht nie allein: Schnellzüge sind auf der Karte auch größer und tragen ihren Namen.

**Schrift:** die Systemschrift des Geräts, Ziffern gleich breit. Es wird keine Schrift ausgeliefert.

**Form:** weiche Blätter, Tasten als Pillen. Papier folgt 1 : √2 (DIN 476), Knicke liegen im Raster.

**Bewegung** erklärt, woher etwas kommt: Papier kommt zeilenweise aus dem Schlitz, der alte Zug fährt hinaus und der neue herein, die Drehscheibe mit den Abfahrten dreht die Zeiten oben hinaus und unten herein. Was man zum Weitermachen braucht, bleibt dabei stehen. „Bewegung reduzieren“ schaltet alles ab.

**Karte von oben:** alle befahrenen Strecken dünn, Züge als Pfeil in Fahrtrichtung, ab Zoomstufe 12,5 als Umriss in echter Länge auf dem Gleis. Ist ein Zug gewählt, werden die übrigen Strecken blass, die Züge bleiben klar. Namen teilen sich nur dann eine Blase („RE3 / RB43“), wenn sie sich an ihrem eigenen Platz überdecken würden, höchstens drei und dann „+2“. Die Blase bleibt bei ihren Zügen, stößt sie an, rückt sie darunter. Der Wechsel von Rot zu Schwarz läuft schräg wie der Schrägstrich. Tram-, U- und S-Bahn-Namen kommen ab Zoomstufe 11. **Zugsuche:** Die schwarze Zeile mit der Zuganzahl ist zugleich ein Textfeld, ohne Lupe. Beim Suchen bleiben nur die Treffer mit Namen stehen, die Strecken werden blass, die Filter machen Platz. Fehlt der Zug im Bild, kommt „In ganz Deutschland suchen“. Bis zur ersten Suche blinkt hinter der Zahl kurz eine rote Schreibmarke, höchstens dreimal je Öffnen. Vorlesegeräte bekommen die Beschriftung sofort.

Quellen stehen auf der Karte als eine leise Zeile unten, der volle Text einen Tipp entfernt.

**Hell und Dunkel** wechseln mit Sonnenauf- und -untergang am Startort, nicht mit der Einstellung des Geräts.

**Zugfenster:** der echte Ort des Zuges, gezeichnet wie der Rest: flächig, vorn dunkel, hinten hell, Rot nur für Zug, einzelne Dächer und Sonne. Wenige Ebenen: Vom Wald bleiben die ersten gut 100 Meter neben dem Gleis, vorn dunkel, dahinter heller, Häuser verschwinden nach gut 600 Metern. Wahrzeichen bleiben von fern sichtbar (Kirchen, Bahnhöfe, Türme, Schornsteine, Windräder, Kühltürme aus basemap.de). Nennt die Karte keine Höhe, gilt eine übliche. Vor dem Zug steht nie etwas: Was näher an der Kamera ist, wird weggeschnitten, Masten und Signale rücken dahinter.

**Am Gleis:** Oberleitung in den sachlichen Welten überall, wo die Karte das Gleis als elektrifiziert nennt, Masten alle 60 Meter (nicht die echten Standorte). Signale, Kilometer- und Tempotafeln stehen am echten Ort. Ob ein Signal gerade Rot oder Grün zeigt, ist nicht öffentlich: Wir zeigen Grün vor dem Zug und Rot dahinter, weil das Gleis dort belegt ist. Signale der Gegenrichtung bleiben dunkel. Im Kopfbild drehen sie sich zum Betrachter.

**Route in 3D:** Wer eine Route gewählt hat, sieht in 3D die ganze Route, nicht nur den ersten Zug. Die Kamera fährt mit bis zum Umstieg, gleitet dort zum anderen Bahnsteig, wartet auf den Anschluss und fährt mit ihm weiter, auch mit dem Bus. Die Leiste reicht vom Einstieg bis zum Ziel, der Umstieg ist darauf so lang wie die Wartezeit, ein Tipp auf den Namen springt hin. „Ganze Strecke“ zeigt nur den eigenen Weg, nicht den Rest der Linie.

**Nie leer:** nie einblenden, nie ohne Hintergrund. Bis der echte Ort geladen ist, steht hinter dem Zug ein Ersatzbild: der zuletzt gesehene echte Ort, beim allerersten Öffnen ein mitgelieferter (Winterberg, `bilder/ort-*.webp`). Die Seite nimmt es selbst auf, ohne Zug und Sonne, je eins für Tag und Nacht, und behält es auf dem Gerät. Der Übergang ist derselbe wie beim Zugwechsel. Klappt der Ort weg (Vorspulen, Ladefehler), steht das Ersatzbild wieder auf. Eine erfundene Landschaft gibt es nicht mehr.

**Zugwechsel:** nahtlos, ohne Leere und ohne Kante, die durchs Bild läuft. Der alte Zug fährt nach rechts hinaus, der neue folgt direkt dahinter. Der alte Ort bleibt stehen, die neuen Häuser wachsen zwischen ihm hoch, erst dann sinken die alten weg. Technisch liegen beide Ansichten übereinander, tags gewinnt der dunklere, nachts der hellere Punkt, so ist der Himmel durchsichtig. Lädt der neue Ort langsam, fährt der Zug schon im alten ein. Lässt er sich nicht laden, kommt das Ersatzbild.

**Welcher Zug oben steht:** der, den man wahrscheinlich als Nächstes nimmt (`naechster.js`). 1. eine gespeicherte Fahrt, die läuft oder in den nächsten drei Stunden beginnt, 2. die gewohnte Strecke in der Nähe: gewichtet nach Häufigkeit, Alter (nach 45 Tagen halb), Uhrzeit, Werktag oder Wochenende und Entfernung zum Bahnhof, am Ziel auch der Rückweg, 3. die nächste gespeicherte Fahrt, 4. ohne Gewohnheit die häufigste Linie am Standort, bei fast gleich vielen Fahrten die S-Bahn, 5. ein ICE, der gerade fährt. Als gefahren zählt eine gesammelte Karte nach ihrer Abfahrt dreifach, ein gedruckter Fahrplan einfach. Alles liegt nur auf dem Gerät und lässt sich in der Sammlung vergessen. An den Fahrplandienst geht der Standort nur auf etwa 100 Meter gerundet. Nach dem Standort fragt die Seite nur auf Knopfdruck.

**Mitfahrt:** Der Fahrplandienst nennt Abfahrten nur als Vorhersage. Dass ein Zug weg ist, sagt die Seite deshalb nie allein nach der Uhr. Sie wechselt von selbst nur, wenn der Standort eindeutig ist: Er folgt einem anderen Zug, oder man ist zu Fuß weg vom Gleis. Das lässt sich immer mit „Stimmt nicht“ zurücknehmen. Steht man noch am Bahnhof, obwohl der Zug weg sein müsste, heißt es erst „steht vermutlich noch“, nach drei Minuten fragt sie. Passen zwei Züge ähnlich gut, fragt sie auch. Nach einem „Ja“ ist zehn Minuten Ruhe. Gemessene Verspätung zählt ab zwei Minuten, nie nach vorn. Der Standort bleibt auf dem Gerät, an den Fahrplandienst geht er nur auf etwa 100 Meter gerundet. Wer den Standort erlaubt, bekommt die Erkennung ohne weiteren Schalter. Ausgeschaltet bleibt sie aus. Die Erlaubnis gilt nur für das Erkennen auf dem Gerät: Aufgezeichnet wird erst nach einem eigenen Tipp, und keine Aufnahme geht von allein hinaus.

**Fahrt in der Zukunft:** Oben ist immer jetzt. Gezeigt wird der Zug dort, wo er gerade ist, dazu eine Zeile wie „Jetzt vor Düsseldorf“ oder „Startet um 06:01 in Recklinghausen“. Fährt er noch nicht, steht er am Startbahnhof.

**Zugfarben:** Vom ersten Moment an ist es das 3D-Modell, vorab als Bild gemalt (`zugmodell.js`, gleiche Kamera, gleiche Flächen). Übernimmt die 3D-Ansicht, ändert sich nichts. Die Zeichnung ist nur noch Ersatz ohne WebGL. Der Zug trägt seine echte Lackierung, auch im Rot-Weiß-Schwarz der Zeichnung. S-Bahnen nach Netz und Linie (`sbahn.js`), Zeichnung und 3D-Modell teilen sich Farben, Türen und Fenster. Züge mit Stromschiene haben keinen Stromabnehmer und keine Oberleitung.

**Übergang in 3D:** derselbe Zug bleibt im Bild, die Kamera schwenkt, Farbe und Wald wachsen hinein. Nie kürzer als 1,5 Sekunden. **Zurück** derselbe Schwenk rückwärts, das Pult fährt von unten hoch und verdeckt den Zug nie. Währenddessen wird keine Kachel gebaut, sonst ruckelt es.

**Streckenleiste:** Die Fahrt als Linie mit einem Punkt je Halt, der Zug fährt darauf, Gefahrenes ist rot. Beim Ziehen nennt eine Blase Zeit und Halt. **Ansichtsmenü:** Welten als kleine Bilder aus der eigenen 3D-Ansicht (Kartendaten © GeoBasis-DE / BKG, CC BY 4.0), „Fertig“ unten, ein Klick daneben schließt. Der Zug rückt solange ins Freie.

**Nicht:** Logos, Nachbau einer Bahn-App, Verläufe als Schmuck, etwas, das den Zug verdeckt.
