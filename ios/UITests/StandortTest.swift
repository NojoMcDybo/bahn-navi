import CoreLocation
import XCTest

/// Erlaubt man den Standort in der Live-Hilfe, läuft die Erkennung, beim nächsten Mal ohne weiteren Tipp.
@MainActor final class StandortTest: XCTestCase {
    private let app = XCUIApplication()
    private func bild(_ name: String) { let a = XCTAttachment(screenshot: app.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }
    private func netz(_ anfang: String) -> XCUIElement { app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", anfang)).firstMatch }
    private func hilfe() {
        let drucken = app.buttons["Fahrplan drucken"].firstMatch; XCTAssertTrue(drucken.waitForExistence(timeout: 10)); drucken.tap()
        let k = app.buttons["Live-Hilfe"].firstMatch; XCTAssertTrue(k.waitForExistence(timeout: 12)); k.tap()
        XCTAssertTrue(netz("Mitfahrt erkennen").waitForExistence(timeout: 20))
    }
    func testErlaubenSchaltetEin() {
        continueAfterFailure = false
        XCUIDevice.shared.location = XCUILocation(location: CLLocation(latitude: 51.678, longitude: 7.808))
        app.launchArguments = ["-licht", "tag", "-beispiel"]; app.resetAuthorizationStatus(for: .location); app.launch()
        hilfe(); XCTAssertFalse(netz("Fahrt aufzeichnen").exists, "ohne Erlaubnis läuft nichts"); bild("18-vorher")
        netz("Mitfahrt erkennen").tap()
        let frage = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        XCTAssertTrue(frage.waitForExistence(timeout: 10)); bild("18-frage"); frage.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'using' OR label CONTAINS[c] 'verwend'")).firstMatch.tap()
        XCTAssertTrue(netz("Fahrt aufzeichnen").waitForExistence(timeout: 10)); sleep(5); bild("18-laeuft")
        netz("Aufnahme starten").tap(); XCTAssertTrue(netz("Aufnahme läuft").waitForExistence(timeout: 5)); sleep(5); netz("Beenden").tap()
        XCTAssertTrue(netz("Datei sichern").waitForExistence(timeout: 5)); netz("Datei sichern").tap(); sleep(4); bild("18-teilen")
        app.terminate(); app.launch(); hilfe()
        XCTAssertTrue(netz("Aufnahme fertig").waitForExistence(timeout: 10), "die Aufnahme übersteht das Beenden der App"); sleep(3); bild("18-wieder")
        netz("Löschen").tap(); let ok = app.alerts.buttons["OK"].firstMatch; XCTAssertTrue(ok.waitForExistence(timeout: 5)); ok.tap()
        XCTAssertTrue(netz("Fahrt aufzeichnen").waitForExistence(timeout: 5), "gelöscht, und die Erkennung läuft ohne neuen Tipp")
    }
}
