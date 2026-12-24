import ActivityKit
import Foundation
import Observation
import UserNotifications

/// Zeigt die Mitteilung auch, wenn die App gerade offen ist. iOS verschluckt sie sonst.
private final class Vorne: NSObject, UNUserNotificationCenterDelegate {
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler fertig: @escaping (UNNotificationPresentationOptions) -> Void) { fertig([.banner, .sound]) }
}
/// Eine Fahrt begleiten: Live-Aktivität auf Sperrbildschirm und Insel, dazu eine Mitteilung vor jedem Ausstieg.
/// Ohne Server gibt es Neues nur, solange die App offen ist. Danach zählen die Minuten weiter, und iOS wechselt einmal auf die nächste Lage.
@MainActor @Observable final class Begleitung {
    private struct Gemerkt: Codable { var karte: Karte; var aktiv: String? }
    private(set) var karte: Karte?
    @ObservationIgnored private var aktiv: String?
    @ObservationIgnored private var gezeigt: Fahrt.ContentState?
    @ObservationIgnored private var gefragt = 0.0
    @ObservationIgnored private let vorne = Vorne()
    private static let schluessel = "begleitet"

    init() {
        UNUserNotificationCenter.current().delegate = vorne
        guard !Beispiel.frisch, let d = UserDefaults.standard.data(forKey: Self.schluessel), let g = try? JSONDecoder().decode(Gemerkt.self, from: d) else { return }
        karte = g.karte; aktiv = g.aktiv
    }
    private func merken() {
        guard !Beispiel.frisch else { return }
        UserDefaults.standard.set(karte.flatMap { try? JSONEncoder().encode(Gemerkt(karte: $0, aktiv: aktiv)) }, forKey: Self.schluessel)
    }
    private var aktivitaet: Activity<Fahrt>? { Activity<Fahrt>.activities.first { $0.id == aktiv } }

    /// Der Rückgabetext sagt, was fehlt. Alles andere läuft trotzdem.
    func starten(_ k: Karte) async -> String? {
        await beenden()
        guard let b = Kern.begleitung(k) else { return "Diese Fahrt lässt sich nicht begleiten." }
        karte = k; gefragt = k.stand
        var fehlt: String?
        do { aktiv = try Activity.request(attributes: Fahrt(id: k.id), content: inhalt(b)).id; gezeigt = b.zustand } catch { fehlt = "Live-Aktivitäten sind für Bahn-Navi aus. Du kannst sie in den Einstellungen erlauben." }
        merken()
        // Gefragt wird erst hier, beim ersten Begleiten
        let erlaubt = (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) ?? false
        if karte?.id == k.id { mitteilungen() }
        return fehlt.map { erlaubt ? "\($0) Vor dem Ausstieg bekommst du trotzdem eine Mitteilung." : $0 }
    }
    func beenden() async {
        guard karte != nil else { return }
        let a = aktivitaet
        vergessen()
        await a?.end(nil, dismissalPolicy: .immediate)
    }
    private func vergessen() {
        karte = nil; aktiv = nil; gezeigt = nil; merken()
        UNUserNotificationCenter.current().removeAllPendingNotificationRequests()
    }
    /// Alle 20 Sekunden und beim Öffnen der App. Zeiten und Gleise holt sie höchstens einmal in der Minute neu.
    func nachsehen() async {
        guard let k = karte else { return }
        // Vom Sperrbildschirm gewischt heißt: nicht mehr begleiten
        if aktiv != nil, aktivitaet.map({ $0.activityState == .dismissed || $0.activityState == .ended }) ?? true { return vergessen() }
        if jetzt - gefragt >= 60_000 {
            gefragt = jetzt
            var antworten: [String] = []
            for id in Kern.gefragt(k) { if let t = try? await Dienst.hole("v6/trip", ["tripId": id]) { antworten.append("\(Kern.json(id)):\(t)") } }
            guard karte?.id == k.id else { return }
            if !antworten.isEmpty, let neu = Kern.auffrischen(k, "{\(antworten.joined(separator: ","))}"), neu != k { karte = neu; merken(); mitteilungen() }
        }
        guard let k = karte, let b = Kern.begleitung(k) else { return }
        let a = aktivitaet
        if b.da.art == .da {
            vergessen()
            await a?.end(inhalt(b), dismissalPolicy: .after(.now + 900)) // der Stempel bleibt noch eine Viertelstunde
        } else if b.zustand != gezeigt { gezeigt = b.zustand; await a?.update(inhalt(b)) }
    }
    private func inhalt(_ b: Begleitstand) -> ActivityContent<Fahrt.ContentState> { ActivityContent(state: b.zustand, staleDate: b.wechsel.map(datum)) }
    private func mitteilungen() {
        guard let karte else { return }
        let z = UNUserNotificationCenter.current(), t = jetzt
        z.removeAllPendingNotificationRequests() // andere verschickt die App nicht
        for m in Kern.meldungen(karte) {
            let c = UNMutableNotificationContent(); c.title = m.titel; c.body = m.text; c.sound = .default
            z.add(UNNotificationRequest(identifier: "raus-\(Int(m.t))", content: c, trigger: UNTimeIntervalNotificationTrigger(timeInterval: max(1, (m.t - t) / 1000), repeats: false)))
        }
    }
}
