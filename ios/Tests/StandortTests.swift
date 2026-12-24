import CoreLocation
import WebKit
import XCTest
@testable import BahnNavi

/// Die Standortbrücke im echten WebKit: Kommt an, was die Live-Hilfe braucht?
@MainActor final class StandortTests: XCTestCase {
    private func js(_ w: WKWebView, _ text: String) async throws -> Any? { try await w.callAsyncJavaScript(text, contentWorld: .page) }
    private func warte(_ was: String, _ bis: () async throws -> Bool) async throws {
        for _ in 0..<150 { if try await bis() { return }; try await Task.sleep(for: .milliseconds(200)) }
        XCTFail(was)
    }
    func testDateienSindDabei() {
        for n in ["standort.js", "mitfahrt.js", "aufnahme.js", "flotte.js"] { XCTAssertNotNil(Bundle.main.url(forResource: n, withExtension: nil, subdirectory: "web"), n) }
    }
    func testBruecke() async throws {
        let seite = Netzseite("index.html", standort: true), w = seite.ansicht
        defer { seite.ende() }
        try await warte("Schalter") { try await js(w, "return document.getElementById('mitzeile')?.hidden === false") as? Bool == true }
        let recht = try await js(w, "return (await navigator.permissions.query({ name: 'geolocation' })).state") as? String
        XCTAssertTrue(["granted", "prompt", "denied"].contains(recht), recht ?? "keine Antwort")
        // Der Speicher für die Aufnahme muss auch unter bahnnavi:// gehen
        let speicher = try await js(w, "return await new Promise((ok) => { const r = indexedDB.open('probe', 1); r.onsuccess = () => { r.result.close(); indexedDB.deleteDatabase('probe'); ok('geht'); }; r.onerror = () => ok(String(r.error)); })") as? String
        XCTAssertEqual(speicher, "geht")
        _ = try await js(w, "window.orte = []; const o = window.standortBruecke.ort; window.standortBruecke.ort = (...x) => { orte.push(x.join()); o(...x); }")
        func ort(_ alter: Double, _ genau: Double) -> CLLocation { CLLocation(coordinate: CLLocationCoordinate2D(latitude: 51.5, longitude: 7.25), altitude: 0, horizontalAccuracy: genau, verticalAccuracy: -1, timestamp: .now.addingTimeInterval(-alter)) }
        let b = Standortbruecke(); b.ansicht = w
        b.melden(ort(60, 10)); b.melden(ort(0, -1)); b.melden(ort(0, 10))
        try await warte("Standort") { try await js(w, "return orte.length") as? Int == 1 }
        let kam = try await js(w, "return orte[0]") as? String
        XCTAssertEqual(kam, "51.5,7.25,10", "alte und ungültige Standorte kommen nicht an")
        _ = try await js(w, "await navigator.wakeLock.request('screen')"); XCTAssertTrue(UIApplication.shared.isIdleTimerDisabled)
        seite.ende(); XCTAssertFalse(UIApplication.shared.isIdleTimerDisabled)
    }
    /// Karte und Kopfbild bekommen die Brücke nicht
    func testNurDieLiveHilfe() async throws {
        let w = Netzseite("karte.html").ansicht
        try await warte("Karte") { try await js(w, "return document.readyState") as? String == "complete" }
        let da = try await js(w, "return typeof window.standortBruecke + typeof window.webkit?.messageHandlers?.standort") as? String
        XCTAssertEqual(da, "undefinedundefined")
    }
}
