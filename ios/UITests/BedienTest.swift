import CoreLocation
import UIKit
import XCTest

/// Einmal durch den Alltag: drucken, sammeln, Sammlung ansehen, 3D auf und zu
@MainActor final class BedienTest: XCTestCase {
    private let app = XCUIApplication()
    private func bild(_ name: String) { let a = XCTAttachment(screenshot: app.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }
    private func tippe(_ name: String, _ warten: Double = 6) { let k = app.buttons[name].firstMatch; XCTAssertTrue(k.waitForExistence(timeout: warten), name); k.tap() }

    /// Das Gerät steht auf dem Gegenteil: Hell und Dunkel folgen der Sonne, nicht der Einstellung.
    private func starten(_ licht: String, beispiel: Bool = true, _ mehr: String...) {
        continueAfterFailure = false
        XCUIDevice.shared.appearance = licht == "tag" ? .dark : .light
        app.launchArguments = ["-licht", licht] + (beispiel ? ["-beispiel"] : []) + mehr
        app.resetAuthorizationStatus(for: .location) // sonst gilt die Erlaubnis aus einem anderen Test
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
        starten("tag", beispiel: false, "-frisch")
        let zug = app.buttons.matching(NSPredicate(format: "label CONTAINS 'nächster Halt'")).firstMatch
        guard zug.waitForExistence(timeout: 40) else { bild("11-kein-zug"); throw XCTSkip("Kein laufender Zug vom Fahrplandienst") }
        zug.tap()
        // Den Namen setzt welt.js, also laufen three.js und die Kachelleser
        XCTAssertTrue(app.webViews.descendants(matching: .any)["Zurück zur Startseite"].firstMatch.waitForExistence(timeout: 40))
        sleep(30); bild("11-3d") // der Simulator lädt 3D langsam
        func knopf(_ name: String) -> XCUIElement { app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == %@", name)).firstMatch }
        for (name, danach) in [("Ansicht", "Tag"), ("Tag", "Fertig")] {
            knopf(name).tap() // zeichnet der Simulator sehr langsam, geht ein Tipp verloren, dann genau einmal nachfassen
            if !knopf(danach).waitForExistence(timeout: 15) { knopf(name).tap() }
            XCTAssertTrue(knopf(danach).waitForExistence(timeout: 15), "\(name) öffnet \(danach)")
        }
        knopf("Fertig").tap() // das Menü liegt über der Leiste und geht wieder zu
        if !knopf("Tag").waitForNonExistence(timeout: 15) { knopf("Fertig").tap() }
        XCTAssertTrue(knopf("Tag").waitForNonExistence(timeout: 15), "Fertig schließt das Menü")
        sleep(12); bild("11b-3d-tag"); sleep(30); bild("11c-3d-spaeter")
    }

    private var kopfbild: XCUIElement { app.buttons.matching(NSPredicate(format: "label CONTAINS '3D'")).firstMatch }
    private func zurueck() {
        let k = app.webViews.descendants(matching: .any)["Zurück zur Startseite"].firstMatch
        XCTAssertTrue(k.waitForExistence(timeout: 60), "3D ist offen"); k.tap()
        XCTAssertTrue(app.buttons["Sammeln"].waitForExistence(timeout: 20)); sleep(4)
    }
    /// Am Rad gedreht und sofort den Zug angetippt: 3D geht auf, die gedrehte Abfahrt wird erst nach dem Rückweg gedruckt.
    func testGedrehtUndGleichGetippt() {
        starten("tag"); tippe("Fahrplan drucken", 10)
        XCTAssertTrue(app.buttons["Sammeln"].waitForExistence(timeout: 8)); sleep(3)
        let vorher = zeit
        punkt(45, 50).tap(); kopfbild.tap(); sleep(2); bild("13-getippt")
        zurueck(); bild("13b-danach")
        XCTAssertNotEqual(zeit, vorher); XCTAssertTrue(app.staticTexts["RE7, RE4"].waitForExistence(timeout: 6))
    }
    /// Zugwechsel mit echten Orten. Dass der Horizont nie leer ist, prüft huelle.test.js, hier zeigen es die Bilder der Reihe nach.
    func testZugwechsel() throws {
        starten("tag", beispiel: false, "-strecke"); tippe("Fahrplan drucken", 10)
        guard app.buttons["Sammeln"].waitForExistence(timeout: 40) else { bild("14-keine-fahrt"); throw XCTSkip("Keine Antwort vom Fahrplandienst") }
        sleep(2); bild("14-modell"); sleep(45); bild("14-ort") // Zug vor und nach der Übernahme gleich. Der Simulator lädt 3D langsam
        let vorher = zeit
        punkt(45, 50).tap()
        for i in 0..<12 { bild("14-wechsel-\(i < 10 ? "0" : "")\(i)"); usleep(250_000) }
        XCTAssertNotEqual(zeit, vorher); XCTAssertTrue(app.buttons["Sammeln"].isHittable)
        sleep(30); bild("14b-neuer-ort")
        kopfbild.tap(); usleep(700_000); bild("14c-schwenk"); sleep(4); bild("14d-3d")
        zurueck(); bild("14e-zurueck")
        XCTAssertTrue(kopfbild.isHittable)
    }

    /// Die ersten Bilder nach dem Start: Hinter dem Zug ist nie leer.
    func testErsteBilder() {
        for (licht, name) in [("tag", "15-tag"), ("nacht", "15-nacht")] {
            starten(licht)
            for i in 0..<10 { bild("\(name)-\(i)"); usleep(200_000) }
            sleep(3); bild("\(name)-steht"); app.terminate()
        }
    }
    /// In Bottrop ohne eigene Fahrten: gefragt wird erst auf Knopfdruck, dann steht oben die S9. Danach der echte Ort und beim nächsten Öffnen ein Bild davon.
    func testBottrop() throws {
        XCUIDevice.shared.location = XCUILocation(location: CLLocation(latitude: 51.5096, longitude: 6.9369))
        starten("tag", beispiel: false)
        XCTAssertTrue(app.buttons["Fahrplan drucken"].waitForExistence(timeout: 10)); sleep(2); bild("16-vorher")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Standort nutzen'")).firstMatch.tap()
        let frage = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        XCTAssertTrue(frage.waitForExistence(timeout: 10)); bild("16-frage"); frage.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'using' OR label CONTAINS[c] 'verwend'")).firstMatch.tap()
        let s9 = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'S9' AND label CONTAINS '3D'")).firstMatch
        guard s9.waitForExistence(timeout: 40) else { bild("16-keine-s9"); throw XCTSkip("Keine S9 vom Fahrplandienst") }
        XCTAssertTrue(s9.label.contains("Bottrop")); XCTAssertFalse(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Standort nutzen'")).firstMatch.exists)
        sleep(3); bild("16-s9-modell"); sleep(50); bild("16-s9-ort")
        app.terminate(); app.launch()
        for i in 0..<8 { bild("16-wieder-\(i)"); usleep(200_000) }
        sleep(4); bild("16-wieder-steht")
        app.tabBars.buttons["Sammlung"].tap(); XCTAssertTrue(app.buttons["Vergessen"].waitForExistence(timeout: 5)); sleep(1); bild("16-vergessen")
        app.buttons["Vergessen"].tap(); XCTAssertTrue(app.buttons["Vergessen"].waitForNonExistence(timeout: 5)); XCTAssertTrue(app.staticTexts["Noch keine Fahrpläne"].exists)
    }
    /// Ohne Netz: der gewohnte Zug mit ehrlicher Zeile statt eines fremden ICE.
    func testOhneNetz() {
        starten("nacht", beispiel: false, "-ohnenetz")
        let s9 = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Abfahrt nicht abrufbar'")).firstMatch
        XCTAssertTrue(s9.waitForExistence(timeout: 15)); XCTAssertTrue(s9.label.hasPrefix("S9")); XCTAssertFalse(s9.isEnabled); sleep(4); bild("17-ohne-netz")
    }

    /// Begleiten: Nach der Erlaubnis wird erst jetzt gefragt, dann steht die Fahrt in der Insel und auf dem Sperrbildschirm. Beenden räumt auf.
    func testBegleiten() {
        starten("tag"); tippe("Fahrplan drucken", 10); tippe("Begleiten", 10)
        let brett = XCUIApplication(bundleIdentifier: "com.apple.springboard"), frage = brett.alerts.firstMatch
        if frage.waitForExistence(timeout: 8) { ganz("18-frage"); frage.buttons.element(boundBy: frage.buttons.count - 1).tap() }
        XCTAssertTrue(app.buttons["Nicht mehr begleiten"].waitForExistence(timeout: 8)); sleep(1); bild("18-begleitet")
        XCUIDevice.shared.press(.home); sleep(5)
        // Beim ersten Mal lädt der Simulator die Insel langsam, einmal waren es 50 Sekunden
        let ende = Date.now + 90; var gefuellt = 0
        while gefuellt < 2, Date.now < ende { sleep(2); gefuellt = inselGefuellt() ? gefuellt + 1 : 0 } // zweimal, sonst zählt das Ausklappen
        XCTAssertEqual(gefuellt, 2, "zugeklappte Insel ist leer"); ganz("18-insel")
        brett.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.03)).press(forDuration: 1.2); sleep(2); ganz("18-insel-offen")
        let sperren = NSSelectorFromString("pressLockButton") // nicht öffentlich, nur für das Bild
        XCUIDevice.shared.press(.home); if XCUIDevice.shared.responds(to: sperren) { XCUIDevice.shared.perform(sperren) }; sleep(2); XCUIDevice.shared.press(.home); sleep(3); ganz("18-sperrbildschirm")
        app.activate(); if !app.buttons["Nicht mehr begleiten"].waitForExistence(timeout: 8) { brett.swipeUp(); app.activate() }
        tippe("Nicht mehr begleiten", 10); XCTAssertTrue(app.buttons["Begleiten"].waitForExistence(timeout: 5))
    }
    /// Steht links in der zugeklappten Insel etwas Helles auf Schwarz? Ohne Schwarz ist es das Hintergrundbild.
    private func inselGefuellt() -> Bool {
        guard let b = XCUIScreen.main.screenshot().image.cgImage, let c = CGContext(data: nil, width: 40, height: 8, bitsPerComponent: 8, bytesPerRow: 40, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0) else { return false }
        let w = CGFloat(b.width), h = CGFloat(b.height)
        guard let teil = b.cropping(to: CGRect(x: w * 0.19, y: h * 0.027, width: w * 0.15, height: h * 0.02)) else { return false }
        c.draw(teil, in: CGRect(x: 0, y: 0, width: 40, height: 8))
        guard let d = c.data else { return false }
        let grau = UnsafeRawBufferPointer(start: d, count: 320)
        return grau.contains { $0 > 128 } && grau.contains { $0 < 20 }
    }
    private func ganz(_ name: String) { let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }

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
