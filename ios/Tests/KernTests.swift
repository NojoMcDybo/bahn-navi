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
        XCTAssertEqual(k.count, 5); XCTAssertEqual(k[0].spaetAb, 7); XCTAssertEqual(k[0].fahrten.first?.gleisAb, "10")
        let w = Kern.weg(k[1])
        XCTAssertEqual(w.zeilen.count, 7); XCTAssertEqual(w.zeilen[3].text, "3 min umsteigen, knapp"); XCTAssertEqual(w.zeilen[3].knapp, true)
        XCTAssertEqual(Kern.zugDerKarte(k[0])?.tripId, "IC 2442")
        XCTAssertEqual(Kern.ortsname("Köln Hbf"), "Köln")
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
        for n in ["karte.html", "karte.js", "routen.js", "welt.html", "welt.js", "index.html", "app.js", "stil.css", "kern.js"] { XCTAssertNotNil(Bundle.main.url(forResource: n, withExtension: nil, subdirectory: "web"), n) }
    }
}
