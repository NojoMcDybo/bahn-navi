import ActivityKit
import CoreLocation
import SwiftUI
import WidgetKit

/// Die Erweiterung der App. Weitere Widgets kommen einfach mit in dieses Bündel.
@main struct BahnNaviWidgets: WidgetBundle {
    var body: some Widget { ZugKachel(); TafelKachel(); WegKachel(); KartenKachel(); DruckKachel(); LiveFahrt() }
}

// MARK: Widgets
struct ZugKachel: Widget {
    var body: some WidgetConfiguration { kachel(.zug, "Dein nächster Zug", "Der Zug, den du von hier meistens nimmst, so wie er aussieht.") }
}
struct TafelKachel: Widget {
    var body: some WidgetConfiguration { kachel(.tafel, "Abfahrtstafel", "Die nächsten Züge an deinem Bahnhof, deiner ist markiert.") }
}
struct WegKachel: Widget {
    var body: some WidgetConfiguration { kachel(.weg, "Dein Weg", "Wann du da bist, mit allen Umstiegen.") }
}
struct KartenKachel: Widget {
    var body: some WidgetConfiguration { kachel(.karte, "Letzte Fahrkarte", "Die Karte, die du zuletzt gesammelt hast, randvoll auf weißem Papier.", [.systemSmall]) }
}
struct DruckKachel: Widget {
    var body: some WidgetConfiguration { kachel(.druck, "Frisch gedruckt", "Deine letzte Karte, wie sie gerade aus dem roten Schlitz kommt.", [.systemSmall]) }
}
@MainActor private func kachel(_ art: Widgetart, _ name: String, _ text: String, _ groessen: [WidgetFamily] = [.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular]) -> some WidgetConfiguration {
    StaticConfiguration(kind: art.rawValue, provider: Planer(art: art)) { Kachel(e: $0, art: art) }
        .configurationDisplayName(name).description(text).supportedFamilies(groessen).contentMarginsDisabled()
}
private struct Kachel: View {
    let e: Eintrag, art: Widgetart
    @Environment(\.widgetFamily) private var groesse
    @Environment(\.colorScheme) private var schema
    @Environment(\.widgetRenderingMode) private var malen
    var body: some View {
        let home = HomeWidget(e: e, art: art, s: Aussehen(dunkel: schema == .dark, farbig: malen == .fullColor, mittel: groesse == .systemMedium))
        switch groesse {
        case .accessoryCircular: RundWidget(e: e, art: art).frame(maxWidth: .infinity, maxHeight: .infinity).background { AccessoryWidgetBackground().clipShape(.circle) }.containerBackground(.clear, for: .widget)
        case .accessoryRectangular: EckWidget(e: e, art: art).containerBackground(.clear, for: .widget)
        default: home.containerBackground(home.grund, for: .widget).widgetURL(link)
        }
    }
    private var link: URL? { if case .karte(let k) = e.inhalt { k.link } else { nil } }
}
private struct Planer: TimelineProvider {
    let art: Widgetart
    func placeholder(in context: Context) -> Eintrag { Eintrag(date: .now, inhalt: .leer(.strecke)) }
    func getSnapshot(in context: Context, completion: @escaping (Eintrag) -> Void) { Task { @MainActor in completion(await Zeitplan.machen(art, ort: nil).eintraege[0]) } }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Eintrag>) -> Void) {
        Task { @MainActor in
            let p = await Zeitplan.machen(art, ort: art.istKarte ? nil : await Ortung.eine.ort())
            completion(Timeline(entries: p.eintraege, policy: .after(p.wieder)))
        }
    }
}
/// Der Standort für die Widgets, nur mit Erlaubnis. Er dreht die Richtung um, wenn man am Ziel ist. Für die Suche verlässt er das iPhone nur gerundet.
@MainActor private final class Ortung: NSObject, CLLocationManagerDelegate {
    static let eine = Ortung()
    private let m = CLLocationManager()
    private var warten: [CheckedContinuation<Punkt?, Never>] = []
    func ort() async -> Punkt? {
        guard m.isAuthorizedForWidgetUpdates else { return nil }
        if let l = m.location, l.timestamp.timeIntervalSinceNow > -600 { return punkt(l) }
        m.delegate = self; m.desiredAccuracy = kCLLocationAccuracyHundredMeters
        return await withCheckedContinuation { c in
            warten.append(c)
            guard warten.count == 1 else { return }
            m.requestLocation()
            Task { try? await Task.sleep(for: .seconds(6)); fertig(nil) } // sonst gilt der letzte bekannte
        }
    }
    private func punkt(_ l: CLLocation) -> Punkt { Punkt(lat: l.coordinate.latitude, lon: l.coordinate.longitude) }
    private func fertig(_ l: CLLocation?) {
        let p = (l ?? m.location).flatMap { $0.timestamp.timeIntervalSinceNow > -3600 ? punkt($0) : nil }, alle = warten
        warten = []; alle.forEach { $0.resume(returning: p) }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) { let l = locations.last; Task { @MainActor in self.fertig(l) } }
    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) { Task { @MainActor in self.fertig(nil) } }
}

// MARK: Live-Aktivität
struct LiveFahrt: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: Fahrt.self) { c in
            LiveKarte(stand: c.state, veraltet: c.isStale).activityBackgroundTint(.white).activitySystemActionForegroundColor(.black)
        } dynamicIsland: { c in
            let l = c.state.jetzt(veraltet: c.isStale)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.bottom) { LiveInsel(stand: c.state, veraltet: c.isStale) }
            } compactLeading: { LiveLinks(l: l) } compactTrailing: { LiveMinuten(l: l) } minimal: { LiveMinuten(l: l, winzig: true) }
                .contentMargins(.horizontal, 0, for: .expanded)
        }
    }
}
