import CoreLocation
import WebKit

/// Gibt der Live-Hilfe, was eine Seite unter bahnnavi:// nicht darf: laufenden Standort, wachen Bildschirm und Teilen. Die andere Hälfte ist ios/web/standort.js.
/// Nur solange die Live-Hilfe offen ist. CLLocationManager statt liveUpdates wie im Dienst: Der schweigt, wenn man still steht, und gerade am Bahnsteig zählt jede Meldung.
@MainActor final class Standortbruecke: NSObject, WKScriptMessageHandlerWithReply, CLLocationManagerDelegate {
    weak var ansicht: WKWebView?
    private let ortung = CLLocationManager()
    private var laeuft = false

    override init() {
        super.init()
        ortung.delegate = self; ortung.desiredAccuracy = kCLLocationAccuracyBest
        ortung.activityType = .otherNavigation; ortung.pausesLocationUpdatesAutomatically = false
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) async -> (Any?, String?) {
        let d = m.body as? [String: Any] ?? [:]
        switch d["was"] as? String {
        case "recht": return (recht, nil)
        case "start": laeuft = true; weiter()
        case "stopp": laeuft = false; ortung.stopUpdatingLocation()
        case "wach": UIApplication.shared.isIdleTimerDisabled = d["an"] as? Bool == true
        case "teilen":
            guard let name = d["name"] as? String, let text = d["text"] as? String else { return (nil, "Datei fehlt") }
            do { try teilen(name, text) } catch { return (nil, error.localizedDescription) }
        default: return (nil, "Unbekannte Nachricht")
        }
        return (true, nil)
    }
    /// Die Live-Hilfe ist zu: Ortung aus, der Bildschirm darf wieder ausgehen
    func ende() { laeuft = false; ortung.stopUpdatingLocation(); UIApplication.shared.isIdleTimerDisabled = false }

    /// Wie der Browser es nennt
    private var recht: String {
        switch ortung.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways: "granted"
        case .notDetermined: "prompt"
        default: "denied"
        }
    }
    /// Nach dem Einschalten und nach jeder Antwort auf die Frage von iOS
    private func weiter() {
        guard laeuft else { return }
        switch recht {
        case "granted": ortung.startUpdatingLocation()
        case "prompt": ortung.requestWhenInUseAuthorization()
        default: ansicht?.evaluateJavaScript("window.standortBruecke?.verboten()")
        }
    }
    /// Der erste Standort nach dem Start ist oft ein alter aus dem Speicher von iOS
    func melden(_ o: CLLocation) {
        guard o.horizontalAccuracy >= 0, abs(o.timestamp.timeIntervalSinceNow) < 10 else { return }
        ansicht?.evaluateJavaScript("window.standortBruecke?.ort(\(o.coordinate.latitude), \(o.coordinate.longitude), \(o.horizontalAccuracy))")
    }
    // iOS ruft auf dem Thread zurück, auf dem die Ortung entstanden ist, also auf dem Hauptthread
    nonisolated func locationManagerDidChangeAuthorization(_ m: CLLocationManager) { MainActor.assumeIsolated { weiter() } }
    nonisolated func locationManager(_ m: CLLocationManager, didUpdateLocations orte: [CLLocation]) { if let o = orte.last { MainActor.assumeIsolated { melden(o) } } }
    nonisolated func locationManager(_ m: CLLocationManager, didFailWithError e: any Error) {} // kein Empfang: iOS sucht selbst weiter, ein Verbot meldet weiter()

    /// Die Datei enthält den genauen Weg und verschwindet, sobald das Teilen-Menü zu ist.
    private func teilen(_ name: String, _ text: String) throws {
        guard let oben = Netzseite.oben(ansicht) else { throw Dienst.Fehler(text: "Die Live-Hilfe ist nicht zu sehen.") }
        let d = URL.temporaryDirectory.appending(path: (name as NSString).lastPathComponent)
        try Data(text.utf8).write(to: d, options: [.atomic, .completeFileProtection])
        let menue = UIActivityViewController(activityItems: [d], applicationActivities: nil)
        menue.completionWithItemsHandler = { art, fertig, _, _ in if fertig || art == nil { try? FileManager.default.removeItem(at: d) } }
        oben.present(menue, animated: true)
    }
}
