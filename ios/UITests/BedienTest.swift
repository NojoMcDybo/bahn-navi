import XCTest

/// Einmal durch den Alltag: drucken, sammeln, Sammlung ansehen, 3D auf und zu
@MainActor final class BedienTest: XCTestCase {
    private let app = XCUIApplication()
    private func bild(_ name: String) { let a = XCTAttachment(screenshot: app.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }
    private func tippe(_ name: String, _ warten: Double = 6) { let k = app.buttons[name].firstMatch; XCTAssertTrue(k.waitForExistence(timeout: warten), name); k.tap() }

    /// Das Gerät steht auf dem Gegenteil: Hell und Dunkel folgen der Sonne, nicht der Einstellung.
    private func starten(_ licht: String, beispiel: Bool = true) {
        continueAfterFailure = false
        XCUIDevice.shared.appearance = licht == "tag" ? .dark : .light
        app.launchArguments = ["-licht", licht] + (beispiel ? ["-beispiel"] : [])
        app.launch()
    }
    private var rad: XCUIElement { app.descendants(matching: .any)["Abfahrten"].firstMatch }
    private var zeit: String { rad.value as? String ?? "" }
    /// Punkt auf der Scheibe, gemessen von ihrer Mitte am linken Rand
    private func punkt(_ x: Double, _ y: Double) -> XCUICoordinate { app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: rad.frame.minX + x, dy: rad.frame.midY + y)) }

    func testDruckenUndSammeln() {
        starten("tag")
        XCTAssertTrue(app.buttons["Fahrplan drucken"].waitForExistence(timeout: 10))
        sleep(3); bild("1-start")
        tippe("Fahrplan drucken")
        sleep(1); bild("2-druckt")
        XCTAssertTrue(app.buttons["Sammeln"].waitForExistence(timeout: 8)); sleep(2)
        bild("3-karte")
        XCTAssertTrue(app.buttons["Live-Hilfe"].isHittable)
        // Papier exakt mittig: 20 Punkte Rand links, 26 rechts unter der Scheibe
        let links = app.staticTexts["IC 2442"].firstMatch.frame.minX - 20, rechts = app.staticTexts["kein Fahrausweis"].firstMatch.frame.maxX + 26
        XCTAssertEqual((links + rechts) / 2, app.frame.midX, accuracy: 1.5)
        XCTAssertEqual(rad.frame.height, 290, accuracy: 1); XCTAssertEqual(rad.frame.minX, rechts - 22, accuracy: 2)

        let erste = zeit
        punkt(45, 50).tap() // die nächste Zeit unter dem Fenster
        XCTAssertTrue(app.buttons["Sammeln"].isHittable && app.buttons["Neue Suche"].isHittable, "Knöpfe bleiben beim Neudrucken stehen")
        bild("3b-dreht")
        XCTAssertTrue(app.staticTexts["RE7, RE4"].waitForExistence(timeout: 6)); XCTAssertNotEqual(zeit, erste)
        sleep(3); bild("3c-andere-abfahrt")
        let zweite = zeit
        punkt(45, 60).press(forDuration: 0.05, thenDragTo: punkt(45, -60)); bild("3d-gedreht")
        XCTAssertTrue(app.staticTexts["RE7, RE4"].waitForNonExistence(timeout: 6)); XCTAssertNotEqual(zeit, zweite)
        sleep(3); bild("3e-spaetere-abfahrt")
        tippe("Sammeln")
        XCTAssertTrue(app.buttons["Fahrplan drucken"].waitForExistence(timeout: 6)); sleep(1)
        bild("4-danach")
        tippe("Sammlung")
        XCTAssertTrue(app.staticTexts["1 geplant"].waitForExistence(timeout: 4))
        bild("5-sammlung")
    }

    func testNacht() {
        starten("nacht")
        XCTAssertTrue(app.buttons["Fahrplan drucken"].waitForExistence(timeout: 10))
        sleep(3); bild("8-nacht-start")
        tippe("Fahrplan drucken")
        XCTAssertTrue(app.buttons["Sammeln"].waitForExistence(timeout: 8)); sleep(3)
        bild("9-nacht-karte")
        app.tabBars.buttons["Karte"].tap()
        XCTAssertTrue(app.webViews.descendants(matching: .any)["Deutschlandticket"].firstMatch.waitForExistence(timeout: 20))
        sleep(10); bild("10-nacht-netz")
    }

    /// Echter Zug, also mit Netz. Kommt keiner, bleibt der Test ehrlich ausgelassen statt grün.
    func testDreiD() throws {
        starten("tag", beispiel: false)
        let zug = app.buttons.matching(NSPredicate(format: "label CONTAINS 'nächster Halt'")).firstMatch
        guard zug.waitForExistence(timeout: 40) else { bild("11-kein-zug"); throw XCTSkip("Kein laufender Zug vom Fahrplandienst") }
        zug.tap()
        // Den Namen setzt welt.js, also laufen three.js und die Kachelleser
        XCTAssertTrue(app.webViews.descendants(matching: .any)["Zurück zur Startseite"].firstMatch.waitForExistence(timeout: 40))
        sleep(30); bild("11-3d") // der Simulator lädt 3D langsam
        func knopf(_ name: String) -> XCUIElement { app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == %@", name)).firstMatch }
        for (name, danach) in [("Ansicht", "Tag"), ("Tag", "Fertig"), ("Fertig", "Ansicht")] {
            knopf(name).tap() // zeichnet der Simulator sehr langsam, geht ein Tipp verloren, dann genau einmal nachfassen
            if !knopf(danach).waitForExistence(timeout: 15) { knopf(name).tap() }
            XCTAssertTrue(knopf(danach).waitForExistence(timeout: 15), "\(name) öffnet \(danach)")
        }
        sleep(12); bild("11b-3d-tag"); sleep(30); bild("11c-3d-spaeter")
    }

    /// Die eingebetteten Seiten liegen im Paket und laufen. Ob Fahrdaten kommen, hängt am Netz und zeigt sich nur im Bild.
    func testKarteUndLiveHilfe() {
        starten("tag")
        let karte = app.tabBars.buttons["Karte"]
        XCTAssertTrue(karte.waitForExistence(timeout: 10)); karte.tap()
        XCTAssertTrue(app.webViews.descendants(matching: .any)["Deutschlandticket"].firstMatch.waitForExistence(timeout: 20))
        sleep(12); bild("6-karte")
        let feld = app.webViews.textFields.firstMatch
        XCTAssertTrue(feld.waitForExistence(timeout: 5)); feld.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5), "Tastatur für die Zugsuche")
        app.typeText("ICE"); sleep(2)
        XCTAssertEqual(feld.value as? String, "ICE")
        XCTAssertLessThan(feld.frame.maxY, app.keyboards.firstMatch.frame.minY); XCTAssertGreaterThan(feld.frame.minY, 0)
        bild("6b-zugsuche")
        app.typeText("\n"); XCTAssertTrue(app.keyboards.firstMatch.waitForNonExistence(timeout: 5))
        app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS 'GeoBasis'")).firstMatch.tap()
        let lizenzen = app.webViews.links["Lizenzen der Bibliotheken"].firstMatch
        XCTAssertTrue(lizenzen.waitForExistence(timeout: 5)); lizenzen.tap()
        XCTAssertTrue(app.navigationBars["Lizenzen"].waitForExistence(timeout: 5)); sleep(1); bild("6c-lizenzen")
        tippe("Fertig"); XCTAssertTrue(app.navigationBars["Lizenzen"].waitForNonExistence(timeout: 5))
        XCTAssertEqual(feld.value as? String, "ICE", "die Karte darunter bleibt stehen")
        app.tabBars.buttons["Fahren"].tap(); XCTAssertTrue(app.buttons["Fahrplan drucken"].waitForExistence(timeout: 5)); karte.tap()
        XCTAssertTrue(feld.waitForExistence(timeout: 5)); XCTAssertEqual(feld.value as? String, "ICE", "beim Reiterwechsel lädt die Karte nicht neu"); bild("6d-zurueck")
        app.tabBars.buttons["Fahren"].tap()
        tippe("Fahrplan drucken")
        tippe("Live-Hilfe", 12)
        XCTAssertTrue(app.webViews.descendants(matching: .any)["Dein Ziel"].firstMatch.waitForExistence(timeout: 20))
        sleep(4); bild("7-live-hilfe")
    }
}
