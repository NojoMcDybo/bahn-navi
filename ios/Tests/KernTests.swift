import XCTest
@testable import BahnNavi

@MainActor final class KernTests: XCTestCase {
    private func karten() async throws -> [Karte] {
        let roh = try XCTUnwrap(Beispiel.antwort("v6/plan"))
        let v: Verbindungen = try Kern.ruf("verbindungen", roh, Kern.json(Beispiel.hamm), Kern.json(Beispiel.koeln), Kern.json(jetzt))
        return v.karten
    }
    func testZeichnung() {
        XCTAssertEqual(Zeichnung.landschaft.count, 5)
        XCTAssertTrue(Zeichnung.landschaft.allSatisfy { !$0.bunde.isEmpty })
        XCTAssertGreaterThan(Zeichnung.zug(nil)?.laenge ?? 0, 100)
    }
    func testKarteUndWeg() async throws {
        let k = try await karten()
        XCTAssertEqual(k.count, 4); XCTAssertEqual(k[0].spaetAb, 7); XCTAssertEqual(k[0].fahrten.first?.gleisAb, "10")
        let w = Kern.weg(k[1])
        XCTAssertEqual(w.zeilen.count, 7); XCTAssertEqual(w.zeilen[3].text, "3 min umsteigen, knapp"); XCTAssertEqual(w.zeilen[3].knapp, true)
        XCTAssertEqual(Kern.zugDerKarte(k[0])?.tripId, "IC 2442")
        XCTAssertEqual(Kern.ortsname("Köln Hbf"), "Köln")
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
    func testSammlungBleibtUndUeberschreibtNichtsUnlesbares() async throws {
        let ordner = URL.temporaryDirectory.appending(path: UUID().uuidString), datei = ordner.appending(path: "sammlung.json")
        let k = try await karten()[0]
        XCTAssertTrue(Ablage.schreiben([k], datei)); XCTAssertEqual(Ablage.lesen(datei), [k])
        try Data("kaputt".utf8).write(to: datei)
        XCTAssertEqual(Ablage.lesen(datei), [])
        let rest = try FileManager.default.contentsOfDirectory(atPath: ordner.path())
        XCTAssertEqual(rest.count, 1); XCTAssertTrue(rest[0].hasPrefix("sammlung-unlesbar"))
    }
    /// Die 3D-Karte und die Live-Hilfe müssen im Paket liegen
    func testWebseitenSindDabei() {
        for n in ["karte.html", "karte.js", "routen.js", "routennetz.js", "teile.js", "welt.html", "welt.js", "index.html", "app.js", "stil.css", "kern.js"] { XCTAssertNotNil(Bundle.main.url(forResource: n, withExtension: nil, subdirectory: "web"), n) }
    }
}
