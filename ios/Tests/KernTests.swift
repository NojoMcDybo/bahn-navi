import SwiftUI
import WebKit
import XCTest
@testable import BahnNavi

@MainActor final class KernTests: XCTestCase {
    private func karten() async throws -> [Karte] {
        let roh = try XCTUnwrap(Beispiel.antwort("v6/plan"))
        let v: Verbindungen = try Kern.ruf("verbindungen", roh, Kern.json(Beispiel.hamm), Kern.json(Beispiel.koeln), Kern.json(jetzt))
        return v.karten
    }
    func testKarteUndWeg() async throws {
        let k = try await karten()
        XCTAssertEqual(k.count, 4); XCTAssertEqual(k[0].spaetAb, 7); XCTAssertEqual(k[0].fahrten.first?.gleisAb, "10")
        let w = Kern.weg(k[1])
        XCTAssertEqual(w.zeilen.count, 7); XCTAssertEqual(w.zeilen[3].text, "3 min umsteigen, knapp"); XCTAssertEqual(w.zeilen[3].knapp, true)
        XCTAssertEqual(Kern.zugDerKarte(k[0])?.tripId, "IC 2442")
        XCTAssertEqual(Kern.ortsname("Köln Hbf"), "Köln"); XCTAssertEqual(Kern.ortsname("Hauptbahnhof"), "Hauptbahnhof")
    }
    func testLichtFolgtDerSonne() throws {
        let mittag = try Date("2026-12-23T12:00:00Z", strategy: .iso8601).timeIntervalSince1970 * 1000, stunde = 3_600_000.0
        for ort in [Beispiel.hamm, nil] {
            XCTAssertFalse(Kern.istNacht(ort, mittag)); XCTAssertTrue(Kern.istNacht(ort, mittag + 6 * stunde)); XCTAssertTrue(Kern.istNacht(ort, mittag - 6 * stunde))
        }
    }
    func testRadFindetDieZeitUnterDemFinger() {
        let r = Abfahrtsrad.r
        XCTAssertEqual(Abfahrtsrad.getippt(CGPoint(x: 40, y: r), 2), 2)
        XCTAssertEqual(Abfahrtsrad.getippt(CGPoint(x: r - 105 * cos(28 * .pi / 180), y: r + 105 * sin(28 * .pi / 180)), 2), 3) // unten die spätere
        XCTAssertEqual(Abfahrtsrad.getippt(CGPoint(x: r - 105 * cos(56 * .pi / 180), y: r - 105 * sin(56 * .pi / 180)), 2), 0)
        XCTAssertEqual([-0.4, 1.4, 1.6, 9].map { Abfahrtsrad.stelle($0, 4) }, [0, 1, 2, 3])
    }
    /// Beim Durchscrollen wird nichts gedruckt, erst die Abfahrt, auf der man stehen bleibt. Die nächsten kommen dazu.
    func testGedrucktWirdErstBeimVerweilen() async throws {
        let lager = Lager(); await lager.suchen()
        let k = lager.karten, erste = try XCTUnwrap(lager.karte).id
        XCTAssertEqual(k.count, 4); XCTAssertEqual(erste, k[0].id)
        var gesehen: [String] = []
        func warten(_ schritte: Int) async throws { for _ in 0..<schritte { try await Task.sleep(for: .milliseconds(20)); if let id = lager.karte?.id, id != gesehen.last { gesehen.append(id) } } }
        lager.verweilen(auf: k[1]); try await warten(8); lager.verweilen(auf: k[2]); try await warten(8); lager.verweilen(auf: k[3])
        XCTAssertEqual(gesehen, [erste]); try await warten(70)
        XCTAssertEqual(gesehen, [erste, k[3].id])
        lager.verweilen(auf: k[1]); lager.schliessen(); try await warten(50)
        XCTAssertNil(lager.karte, "nach dem Schließen druckt nichts mehr")
        await lager.suchen(); await lager.spaeter()
        XCTAssertEqual(lager.karten.count, 8); XCTAssertNil(lager.weiter)
    }
    /// Solange 3D offen ist, wird nichts gedruckt. Was in der Zeit fertig wird, kommt danach.
    func testBeiOffenem3DBleibtDieKarteStehen() async throws {
        let lager = Lager(); await lager.suchen()
        let k = lager.karten, erste = try XCTUnwrap(lager.karte).id
        lager.verweilen(auf: k[1]); lager.offen = true; try await Task.sleep(for: .seconds(1))
        XCTAssertEqual(lager.karte?.id, erste, "am Rad gedreht und gleich getippt")
        lager.verweilen(auf: k[2]); lager.zeigen(k[3]); try await Task.sleep(for: .seconds(1))
        XCTAssertEqual(lager.karte?.id, erste); XCTAssertEqual(lager.zugKarte?.id, erste)
        lager.offen = false
        XCTAssertEqual(lager.karte?.id, k[3].id); XCTAssertEqual(lager.zugKarte?.id, k[3].id)
    }
    func testSammlungBleibtUndUeberschreibtNichtsUnlesbares() async throws {
        let ordner = URL.temporaryDirectory.appending(path: UUID().uuidString), datei = ordner.appending(path: "sammlung.json")
        let k = try await karten()[0]
        XCTAssertTrue(Ablage.schreiben([k], datei)); XCTAssertEqual(Ablage.lesen(datei), [k])
        try Data("kaputt".utf8).write(to: datei)
        XCTAssertEqual(Ablage.lesen(datei), [])
        let rest = try FileManager.default.contentsOfDirectory(atPath: ordner.path())
        XCTAssertEqual(rest.count, 1); XCTAssertTrue(rest[0].hasPrefix("sammlung-unlesbar"))
    }
    func testPaketLiefertNurAusWeb() throws {
        func datei(_ s: String) throws -> URL? { Netzseite.datei(try XCTUnwrap(URL(string: "bahnnavi://app/\(s)"))) }
        for n in ["bib/three.module.min.js", "bib/maplibre-gl.js", "bib/lizenzen.txt", "karte.html?trip=1"] { XCTAssertTrue(FileManager.default.fileExists(atPath: try XCTUnwrap(datei(n)).path()), n) }
        for n in ["../kern.js", "bib/../../Info.plist", "%2e%2e/kern.js", "bib/%2e%2e%2f%2e%2e%2fkern.js", "..", ""] {
            if let d = try datei(n) { XCTAssertTrue(d.path().contains("/web/"), n); XCTAssertFalse(FileManager.default.fileExists(atPath: d.path()), n) }
        }
    }
    /// Ohne eigene Fahrten in Bottrop die S9, obwohl der RE14 früher fährt. Eine gewohnte Strecke geht vor, und alles lässt sich vergessen.
    func testDerNaechsteZug() async throws {
        let ordner = URL.temporaryDirectory.appending(path: UUID().uuidString), datei = ordner.appending(path: "gemerkt.json")
        let lager = Lager(gedaechtnis: datei)
        await lager.zugWaehlen(); XCTAssertEqual(lager.zug?.name, "ICE 241", "ohne Wissen ein laufender ICE"); XCTAssertNil(lager.vermutet)
        await lager.ortSetzen(Punkt(lat: 51.5123, lon: 6.9412)); XCTAssertEqual(lager.zug?.tripId, "S9 11"); XCTAssertNil(lager.zugKarte); XCTAssertEqual(lager.zug?.von, "Bottrop Hbf")
        let k = try await karten()[0]
        lager.gedruckt(k); lager.gedruckt(k); XCTAssertEqual(lager.gemerkt.verlauf.count, 1)
        XCTAssertEqual(Gedaechtnis.lesen(datei), lager.gemerkt)
        XCTAssertEqual(try ordner.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup, true, "nicht im Backup")
        let neu = Lager(gedaechtnis: datei)
        await neu.zugWaehlen(); XCTAssertEqual(neu.zug?.name, "IC 2442"); XCTAssertNotNil(neu.vermutet); XCTAssertNotNil(neu.zugKarte); XCTAssertFalse(neu.abfahrtFehlt)
        await neu.suchen(); XCTAssertNil(neu.vermutet, "selbst gesucht ist nicht vermutet")
        neu.vergessen(); XCTAssertEqual(neu.gemerkt, Gedaechtnis()); XCTAssertFalse(FileManager.default.fileExists(atPath: datei.path()))
    }
    /// Sperrbildschirm und Insel in jeder Lage: Bilder zum Ansehen, höchstens 160 Punkte hoch und klein genug für iOS (4 KB)
    func testLiveAktivitaetInJederLage() async throws {
        let k = try await karten()[1] // RE7, dann RE4
        let min = 60_000.0, ab1 = try XCTUnwrap(k.fahrten[0].ab), an1 = try XCTUnwrap(k.fahrten[0].an), ab2 = try XCTUnwrap(k.fahrten[1].ab), an2 = try XCTUnwrap(k.fahrten[1].an)
        let zeiten: [(String, Double)] = [("1-einsteigen", ab1 - 5 * min), ("2-im-zug", ab1 + 9 * min), ("3-raus", an1 - min), ("4-umsteigen", an1 + min), ("5-zweiter-zug", ab2 + 20 * min), ("6-angekommen", an2)]
        XCTAssertTrue(Kern.begleitbar(k)); XCTAssertEqual(Kern.meldungen(k).count, 2)
        for (name, t) in zeiten {
            let b = try XCTUnwrap(Kern.begleitung(k, t)), z = b.zustand
            XCTAssertLessThan(try JSONEncoder().encode(z).count, 4000)
            // iOS hält beim Verkleinern das Seitenverhältnis, dabei fehlt manchmal ein Pixel
            let spitze = try XCTUnwrap(Zugbilder.spitze(b.da.bild, breite: 52, hoehe: 27), b.da.bild).size; XCTAssertEqual(spitze.width, 156, accuracy: 1); XCTAssertEqual(spitze.height, 81, accuracy: 1)
            XCTAssertEqual(b.dann == nil, name.hasPrefix("6"))
            for veraltet in [false, true] {
                try ablegen(LiveKarte(stand: z, veraltet: veraltet).frame(width: 371).clipShape(.rect(cornerRadius: 24)), "20-\(name)-karte\(veraltet ? "-veraltet" : "")")
                try ablegen(LiveInsel(stand: z, veraltet: veraltet).frame(width: 349).padding(.top, 37).background(.black), "20-\(name)-insel\(veraltet ? "-veraltet" : "")")
            }
            try ablegen(HStack { LiveLinks(l: b.da); Spacer(); LiveMinuten(l: b.da); LiveMinuten(l: b.da, winzig: true) }.frame(width: 270, height: 37).background(.black), "20-\(name)-klein")
        }
        XCTAssertEqual(Kern.begleitung(k, ab1 + 9 * min)?.da.art, .zug); XCTAssertEqual(Kern.begleitung(k, an2)?.da.art, .da)
        XCTAssertEqual(Kern.auffrischen(k, "{}")?.id, k.id)
    }
    /// Minuten statt „11:59“, das liest sich wie eine Uhrzeit
    func testRestzeitInMinuten() {
        let d = Date(timeIntervalSince1970: 1_800_000_000)
        for (min, text) in [(0.0, "0 min"), (0.9, "0 min"), (1, "1 min"), (12.5, "12 min"), (59.9, "59 min"), (117, "1 h 57 min")] {
            XCTAssertEqual(dauerform.format(d..<d.addingTimeInterval(min * 60)).replacingOccurrences(of: "\u{A0}", with: " ").replacingOccurrences(of: "\u{202F}", with: " "), text)
        }
        XCTAssertTrue(mitStunde(jetzt + 3_600_000)); XCTAssertFalse(mitStunde(jetzt + 3_500_000))
    }
    /// Widgets vom gemeinsamen Ordner bis zum Bild: leere Zustände, Einträge im Voraus, hell, dunkel und getönt
    func testWidgetsInJederLage() async throws {
        let ordner = URL.temporaryDirectory.appending(path: UUID().uuidString), t = jetzt
        defer { try? FileManager.default.removeItem(at: ordner) }
        func leer(_ art: Widgetart, _ soll: Leer) async { if case .leer(let l) = await Zeitplan.machen(art, ort: nil, ordner, t).eintraege[0].inhalt { XCTAssertEqual(l, soll) } else { XCTFail("\(art) ist nicht leer") } }
        await leer(.zug, .app)
        Gruppe.schreiben(Geteilt(), "app.json", ordner); await leer(.zug, .strecke); await leer(.tafel, .bahnhof)
        // Eine gewohnte Strecke ab Bottrop, dazu der echte Ort hinter dem Zug
        Gruppe.schreiben(Geteilt(verlauf: [Beispiel.s9]), "app.json", ordner)
        let gruen = UIGraphicsImageRenderer(size: CGSize(width: 1200, height: 300)).image { UIColor.systemGreen.setFill(); $0.fill(CGRect(x: 0, y: 200, width: 1200, height: 100)) }
        for nacht in [false, true] { Gruppe.ortsbild(gruen, breite: 96, an: Punkt(lat: 51.5096, lon: 6.9369), nacht: nacht, ordner) }
        XCTAssertNotNil(Gruppe.ortsbild(an: Punkt(lat: 51.512, lon: 6.937), nacht: false, ordner)); XCTAssertNil(Gruppe.ortsbild(an: Punkt(lat: 51.45, lon: 7.01), nacht: false, ordner), "ein fremder Ort steht nie im Widget")
        var alle: [(String, Widgetart, Eintrag)] = []
        for art in [Widgetart.zug, .weg, .tafel] {
            let p = await Zeitplan.machen(art, ort: nil, ordner, t)
            XCTAssertGreaterThan(p.eintraege.count, 2); XCTAssertEqual(p.eintraege.map(\.date), p.eintraege.map(\.date).sorted()); XCTAssertGreaterThanOrEqual(p.wieder, datum(t + 900_000))
            alle.append(("\(art)", art, p.eintraege[0])); alle.append(("\(art)-alt", art, try XCTUnwrap(p.eintraege.first { !$0.stand.isEmpty })))
        }
        // Die letzte Fahrkarte liegt am Ende der Sammlung, der Tipp führt genau zu ihr
        await leer(.karte, .sammlung); await leer(.druck, .sammlung)
        let gesammelt = try await karten()
        Gruppe.schreiben(Geteilt(sammlung: Array(gesammelt.prefix(2))), "app.json", ordner)
        let letzteKarte = await Zeitplan.machen(.karte, ort: nil, ordner, t).eintraege[0]
        guard case .karte(let kk) = letzteKarte.inhalt else { return XCTFail("keine Karte") }
        XCTAssertEqual(kk.id, gesammelt[1].id); XCTAssertEqual(kk.linien, "RE7, RE4"); XCTAssertEqual(kk.striche.filter(\.um).count, 2)
        let lager = Lager(), davor = lager.sammlung
        for k in gesammelt.prefix(2) { lager.sammeln(k) }
        lager.aufschlagen(try XCTUnwrap(kk.link)); XCTAssertEqual(lager.bereich, .sammlung); XCTAssertEqual(lager.aufgeschlagen.map(\.id), [kk.id])
        for k in gesammelt.prefix(2) { lager.loeschen(k) }
        lager.aufschlagen(try XCTUnwrap(kk.link)); XCTAssertEqual(lager.aufgeschlagen, []); XCTAssertEqual(lager.sammlung, davor)
        if case .karte(let d) = await Zeitplan.machen(.druck, ort: nil, ordner, t).eintraege[0].inhalt { XCTAssertEqual(d.id, kk.id) } else { XCTFail("keine Karte im Schlitz") }
        let lang = KarteInhalt(id: "x", linien: "2 Umstiege", datum: "28. Sep.", tag: "28.9.", ab: "17:37", an: "23:58", von: "Garmisch-Partenkirchen Klinikum", nach: "Frankfurt Flughafen Fernbahnhof", dauer: "6 h 21 min", gleis: "", satz: "Test", striche: (0...24).map { KarteInhalt.Strich(x: Double($0) / 24, um: [7, 8, 15, 16].contains($0)) })
        for art in [Widgetart.karte, .druck] {
            alle += [("\(art)", art, letzteKarte), ("\(art)-lang", art, Eintrag(date: .now, inhalt: .karte(lang)))]
            // Das kleinste Widget, das es gibt (iPhone SE)
            let klein = HomeWidget(e: Eintrag(date: .now, inhalt: .karte(lang)), art: art, s: Aussehen())
            try ablegen(klein.frame(width: 148, height: 148).background(klein.grund), "30-\(art)-lang-se")
        }
        alle += [Widgetart.karte, .druck].map { ("\($0)-leer", $0, Eintrag(date: .now, inhalt: .leer(.sammlung))) }
        let weg = [Stueck(linie: "RB89", min: 27), Stueck(linie: "", min: 7), Stueck(linie: "RE6", min: 46), Stueck(linie: "", min: 11), Stueck(linie: "S9", min: 16)]
        let letzte = Eintrag(date: .now, inhalt: .weg(WegInhalt(los: true, zaehlen: true, bis: t + 720_000, an: t + 7_140_000, ab: t + 720_000, wann: "um 23:10", linie: "RB89", richtung: "Paderborn", hier: "Münster", gleis: "3", steig: "Gleis", bild: "flirt3-1-privat", ziel: "in Bottrop", umstieg: "Umstieg Hamm und Essen", stelle: nil, spaet: 0, letzte: true, weg: weg)))
        let zeilen = [("S9", "Hagen", "1", false), ("RE44", "Moers", "2", false), ("RE14", "Borken", "", false), ("S9", "Recklinghausen", "3", true)].enumerated().map { Abfahrt(id: "\($0)", ab: t + Double($0) * 300_000, linie: $1.0, richtung: $1.1, gleis: $1.2, spaet: 0, dein: $1.3) }
        alle += [("zug-letzte", .zug, letzte), ("weg-letzte", .weg, letzte), ("tafel-dein", .tafel, Eintrag(date: .now, inhalt: .tafel(TafelInhalt(name: "Bottrop Hbf", klein: Array(zeilen.suffix(3)), mittel: zeilen, eins: zeilen[3]))))]
        alle += [Leer.app, .strecke, .hier, .bahnhof, .netz, .ende, .sammlung].map { ("leer-\($0)", Widgetart.zug, Eintrag(date: .now, inhalt: .leer($0))) }
        for (name, art, e) in alle {
            XCTAssertFalse(e.ansage.isEmpty)
            for (licht, dunkel, farbig) in [("hell", false, true), ("dunkel", true, true), ("getoent", true, false)] {
                for mittel in art.istKarte ? [false] : [false, true] {
                    let w = HomeWidget(e: e, art: art, s: Aussehen(dunkel: dunkel, farbig: farbig, mittel: mittel), ordner: ordner)
                    try ablegen(w.frame(width: mittel ? 338 : 158, height: 158).background(farbig ? w.grund : Color(0x26324A)).environment(\.colorScheme, dunkel ? .dark : .light), "30-\(name)-\(mittel ? "mittel" : "klein")-\(licht)")
                }
            }
            if !art.istKarte { try ablegen(HStack { RundWidget(e: e, art: art).frame(width: 72, height: 72).background(.white.opacity(0.2), in: .circle); EckWidget(e: e, art: art).frame(width: 160, height: 72) }.padding(8).background(Color(0x26324A)).environment(\.colorScheme, .dark), "30-\(name)-sperre") }
        }
    }
    private func ablegen(_ v: some View, _ name: String) throws {
        let r = ImageRenderer(content: v); r.scale = 3
        let b = try XCTUnwrap(r.uiImage, name); XCTAssertLessThanOrEqual(b.size.height, 160, name)
        let a = XCTAttachment(image: b); a.name = name; a.lifetime = .keepAlways; add(a)
    }
    func testErsatzbild() throws {
        for n in [false, true] { XCTAssertEqual(try XCTUnwrap(Ortsbild.mitgeliefert(nacht: n)).size.width, 1680) }
        let punkt = UIGraphicsImageRenderer(size: CGSize(width: 4, height: 2)).image { _ in }.jpegData(compressionQuality: 0.8)!
        XCTAssertNotNil(Ortsbild(bild: "data:image/jpeg;base64,\(punkt.base64EncodedString())", je: 1, b: 4).ui); XCTAssertNil(Ortsbild(bild: "kaputt", je: 1, b: 4).ui)
    }
    private func warte(_ was: String, _ bis: () async throws -> Bool) async throws {
        for _ in 0..<450 { if try await bis() { return }; try await Task.sleep(for: .milliseconds(200)) }
        XCTFail(was)
    }
    private func js(_ w: WKWebView, _ text: String) async throws -> Any? { try await w.callAsyncJavaScript(text, contentWorld: .page) }
    /// MapLibre und three.js kommen ohne Netz aus dem Paket
    func testBibliothekenLaufenAusDemPaket() async throws {
        let seite = Netzseite("karte.html"), w = seite.ansicht
        try await warte("MapLibre") { try await js(w, "return typeof maplibregl") as? String == "object" }
        let da = try await js(w, "return performance.getEntriesByType('resource').map((x) => x.name).filter((x) => /jsdelivr|unpkg/.test(x)).length + (await import('./bib/three.core.js')).REVISION") as? String
        XCTAssertEqual(da, "0188")
    }
    /// Beim Reiterwechsel bleibt die Karte offen und ruht
    func testKarteBleibtOffenUndRuht() async throws {
        // Auf „Fahren“ liegt eine eigene Webansicht für das Kopfbild
        func netz(_ v: UIView) -> WKWebView? {
            if let w = v as? WKWebView, w.url?.path() == "/karte.html" { return w }
            return v.subviews.lazy.compactMap(netz).first
        }
        let lager = Lager(), szene = try XCTUnwrap(UIApplication.shared.connectedScenes.first as? UIWindowScene), fenster = UIWindow(windowScene: szene)
        fenster.rootViewController = UIHostingController(rootView: Schale().environment(lager)); fenster.makeKeyAndVisible()
        defer { fenster.isHidden = true }
        lager.bereich = .karte
        var w: WKWebView!
        try await warte("Karte") { w = netz(fenster); return w != nil }
        try await warte("sichtbar") { try await js(w, "return !document.hidden && typeof maplibregl === 'object' && document.readyState === 'complete' && (window.marke = 7) === 7") as? Bool == true }
        lager.bereich = .fahren
        try await warte("ruht") { try await js(w, "return document.hidden") as? Bool == true }
        lager.bereich = .karte
        try await warte("wieder da") { try await js(w, "return !document.hidden && window.marke === 7") as? Bool == true }
        XCTAssertTrue(netz(fenster) === w)
    }
    /// Hüllseite, Rahmen und App reden miteinander: Eine Fahrt, die es nicht gibt, öffnet trotzdem, sagt was los ist, und der Rückweg führt zum Kopfbild. Der Zug ist das 3D-Modell, nicht die Zeichnung.
    func testSzeneOeffnetUndKommtZurueck() async throws {
        let szene = Szene()
        szene.mass = Szene.Mass(w: 393, h: 852, e: 1.25, ruhe: 293, oben: 59, unten: 34, nacht: false)
        szene.zeigen(Abschnitt(name: "ICE 1", tripId: "gibt-es-nicht"), nil, sparen: true)
        let seite = try XCTUnwrap(szene.seite), rahmen = "return document.querySelectorAll('iframe').length"
        let fenster = UIWindow(windowScene: try XCTUnwrap(UIApplication.shared.connectedScenes.first as? UIWindowScene))
        fenster.rootViewController = UIHostingController(rootView: NetzAnsicht(seite: seite)); fenster.makeKeyAndVisible()
        defer { fenster.isHidden = true }
        try await warte("Hüllseite") { try await js(seite.ansicht, "return !!window.huelle") as? Bool == true }
        let vorher = try await js(seite.ansicht, rahmen) as? Int
        XCTAssertEqual(vorher, 0, "im Datensparmodus lädt noch nichts")
        try await warte("Modell") { try await js(seite.ansicht, "return !!document.querySelector('#zug .modell canvas') && document.body.classList.contains('da')") as? Bool == true }
        // Der Himmel im Ersatzbild ist durchsichtig, die Häuser nicht: Sonne und Mond bleiben zu sehen
        let sicht = try await js(seite.ansicht, "const c = document.querySelector('#fueller canvas'), z = c.getContext('2d'), a = (x, y) => z.getImageData(x, y, 1, 1).data[3]; return [a(700, 5), a(700, c.height - 100)].join()") as? String
        XCTAssertEqual(sicht, "0,255")
        szene.oeffnen(); XCTAssertTrue(szene.offen)
        try await warte("offen") { szene.stufe == .frei }
        let offen = try await js(seite.ansicht, rahmen) as? Int
        XCTAssertEqual(offen, 1)
        szene.zurueck()
        try await warte("zurück") { szene.stufe == .zu && !szene.offen }
        szene.reiter(false)
        try await warte("anderer Reiter") { try await js(seite.ansicht, rahmen) as? Int == 0 }
        let zug = try await js(seite.ansicht, "return !!document.querySelector('#zug .modell')") as? Bool
        XCTAssertEqual(zug, true, "der Zug bleibt stehen")
    }
    /// Die 3D-Karte und die Live-Hilfe müssen im Paket liegen
    func testWebseitenSindDabei() {
        for n in ["karte.html", "karte.js", "routen.js", "routennetz.js", "teile.js", "welt.html", "welt.js", "index.html", "app.js", "stil.css", "kern.js", "vorrat.js", "route.js", "sbahn.js", "bahnrand.js", "huelle.html", "huelle.js", "zugmodell.js", "zuege3d.js", "bilder/welt-karte.webp", "bilder/ort-tag.webp", "bilder/ort-nacht.webp"] { XCTAssertNotNil(Bundle.main.url(forResource: n, withExtension: nil, subdirectory: "web"), n) }
    }
}
