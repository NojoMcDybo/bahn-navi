import XCTest

/// Einmal durch den Alltag: drucken, sammeln, Sammlung ansehen, 3D auf und zu
@MainActor final class BedienTest: XCTestCase {
    private let app = XCUIApplication()
    private func bild(_ name: String) { let a = XCTAttachment(screenshot: app.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }
    private func tippe(_ name: String, _ warten: Double = 6) { let k = app.buttons[name].firstMatch; XCTAssertTrue(k.waitForExistence(timeout: warten), name); k.tap() }

    func testDruckenUndSammeln() {
        continueAfterFailure = false
        app.launchArguments = ["-beispiel"]
        app.launch()
        XCTAssertTrue(app.buttons["Fahrplan drucken"].waitForExistence(timeout: 10))
        sleep(3); bild("1-start")
        tippe("Fahrplan drucken")
        sleep(1); bild("2-druckt")
        XCTAssertTrue(app.buttons["Sammeln"].waitForExistence(timeout: 8)); sleep(2)
        bild("3-karte")
        XCTAssertTrue(app.buttons["Live-Hilfe"].isHittable)
        let abfahrten = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Abfahrt '"))
        XCTAssertGreaterThan(abfahrten.count, 2); abfahrten.element(boundBy: 1).tap()
        XCTAssertTrue(app.buttons["Sammeln"].isHittable && app.buttons["Neue Suche"].isHittable, "Knöpfe bleiben beim Neudrucken stehen")
        bild("3b-druckt-neu"); sleep(3); bild("3c-andere-abfahrt")
        tippe("Sammeln")
        XCTAssertTrue(app.buttons["Fahrplan drucken"].waitForExistence(timeout: 6)); sleep(1)
        bild("4-danach")
        tippe("Sammlung")
        XCTAssertTrue(app.staticTexts["1 geplant"].waitForExistence(timeout: 4))
        bild("5-sammlung")
    }

    /// Die eingebetteten Seiten liegen im Paket und laufen. Ob Fahrdaten kommen, hängt am Netz und zeigt sich nur im Bild.
    func testKarteUndLiveHilfe() {
        continueAfterFailure = false
        app.launchArguments = ["-beispiel"]
        app.launch()
        let karte = app.tabBars.buttons["Karte"]
        XCTAssertTrue(karte.waitForExistence(timeout: 10)); karte.tap()
        XCTAssertTrue(app.webViews.descendants(matching: .any)["Deutschlandticket"].firstMatch.waitForExistence(timeout: 20))
        sleep(12); bild("6-karte")
        app.tabBars.buttons["Fahren"].tap()
        tippe("Fahrplan drucken")
        tippe("Live-Hilfe", 12)
        XCTAssertTrue(app.webViews.descendants(matching: .any)["Dein Ziel"].firstMatch.waitForExistence(timeout: 20))
        sleep(4); bild("7-live-hilfe")
    }
}
