import Foundation
import Observation
import UIKit

enum Zeitart: String, CaseIterable { case jetzt = "Jetzt", ab = "Abfahrt", an = "Ankunft" }
enum Bereich: Hashable { case fahren, karte, sammlung }

/// Die Sammlung als Datei auf dem iPhone, sie ist damit auch im Backup.
enum Ablage {
    static func lesen(_ datei: URL) -> [Karte] {
        guard let d = try? Data(contentsOf: datei) else { return [] }
        if let s = try? JSONDecoder().decode([Karte].self, from: d) { return s }
        // Nie überschreiben, was wir nicht lesen können
        try? FileManager.default.moveItem(at: datei, to: datei.deletingLastPathComponent().appending(path: "sammlung-unlesbar-\(Int(jetzt)).json"))
        return []
    }
    static func schreiben(_ s: [Karte], _ datei: URL) -> Bool {
        do {
            try FileManager.default.createDirectory(at: datei.deletingLastPathComponent(), withIntermediateDirectories: true)
            try JSONEncoder().encode(s).write(to: datei, options: .atomic); return true
        } catch { return false }
    }
}

/// Woraus die App den nächsten Zug rät, dazu die Ersatzbilder. Bleibt auf diesem iPhone, auch nicht im Backup, und lässt sich in der Sammlung vergessen.
struct Gedaechtnis: Codable, Equatable {
    var verlauf: [Merkzettel] = []
    var ort: Stelle?
    var tag, nacht: Ortsbild?

    static func lesen(_ datei: URL) -> Gedaechtnis { (try? Data(contentsOf: datei)).flatMap { try? JSONDecoder().decode(Self.self, from: $0) } ?? Self() }
    /// Klappt es nicht, merkt sich die App diese Fahrt eben nicht.
    func schreiben(_ datei: URL) {
        var ordner = datei.deletingLastPathComponent(), nurHier = URLResourceValues(); nurHier.isExcludedFromBackup = true
        try? FileManager.default.createDirectory(at: ordner, withIntermediateDirectories: true)
        guard (try? ordner.setResourceValues(nurHier)) != nil else { return }
        try? JSONEncoder().encode(self).write(to: datei, options: .atomic)
    }
}

/// Alles, was die App weiß: Suche, gedruckte Karte, Sammlung und der Zug im Bild.
@MainActor @Observable final class Lager {
    var bereich = Bereich.fahren
    var von: Ort? { didSet { if von?.hier != true { merken("von", von) }; lichtPruefen() } }
    var nach: Ort? { didSet { merken("nach", nach) } }
    var zeitart = Zeitart.jetzt
    var zeit = Date.now
    var nurNah: Bool { didSet { merken("nurNah", nurNah) } }
    private(set) var karten: [Karte] = []
    private(set) var weiter: String?
    var karte: Karte?
    var meldung: String?
    private(set) var laedt = false
    private(set) var laedtMehr = false
    private(set) var sammlung: [Karte] = []
    /// Der Zug im Kopfbild und die Fahrkarte, zu der er gehört. Ohne `tripId` ist es erst der gewohnte Zug, seine Abfahrt folgt.
    private(set) var zug: Abschnitt?
    private(set) var zugKarte: Karte?
    /// Der Fahrplandienst hat für den gewohnten Zug nicht geantwortet, der nächste Versuch kommt von selbst
    private(set) var abfahrtFehlt = false
    struct Vermutet { let id: String; let t: Double }
    /// Die App hat diesen Zug selbst ausgesucht, `t` ist die Zeit der Abfrage
    private(set) var vermutet: Vermutet?
    private(set) var gemerkt = Gedaechtnis()
    private var bildTag: UIImage?
    private var bildNacht: UIImage?
    /// Standort für die Wahl des Zuges, nur mit Erlaubnis
    private(set) var ort: Punkt?
    /// Der Knopf „Standort nutzen“ ist zu sehen, bis man gefragt wurde
    private(set) var standortFragbar = false
    @ObservationIgnored private var ortung: Task<Void, Never>?
    @ObservationIgnored private var wahlNr = 0
    /// Hell und Dunkel folgen der Sonne am Startort, nicht der Geräteeinstellung
    private(set) var nacht = false
    private var zugStand = 0.0
    /// Solange 3D offen ist, bleiben Zug und Fahrkarte, wie sie sind. Was in der Zeit fertig wird, kommt danach.
    var offen = false {
        didSet {
            guard offen != oldValue else { return }
            if offen { uhrwerk?.cancel() } else if let k = spaeterZeigen { spaeterZeigen = nil; zeigen(k) } else { umsteigen() }
        }
    }
    @ObservationIgnored private var spaeterZeigen: Karte?
    @ObservationIgnored private var uhrwerk: Task<Void, Never>?
    private var lauf = 0
    private let datei = Beispiel.an ? URL.temporaryDirectory.appending(path: "beispiel.json") : URL.applicationSupportDirectory.appending(path: "sammlung.json")
    private let gedaechtnis: URL

    /// `gedaechtnis`: andere Datei für Tests
    init(gedaechtnis: URL? = nil) {
        self.gedaechtnis = gedaechtnis ?? (Beispiel.frisch ? URL.temporaryDirectory.appending(path: "\(UUID().uuidString)/gemerkt.json") : URL.applicationSupportDirectory.appending(path: "nur-hier/gemerkt.json"))
        von = Self.lesen("von"); nach = Self.lesen("nach"); nurNah = Self.lesen("nurNah") ?? false
        sammlung = Ablage.lesen(datei)
        #if DEBUG
        if Beispiel.an { von = Beispiel.hamm; nach = Beispiel.koeln; sammlung = [] }
        if Beispiel.strecke { von = Beispiel.hamm; von?.id = "51.678,7.808"; nach = Beispiel.koeln; nach?.id = "50.943,6.958"; nurNah = false; sammlung = [] }
        if Beispiel.ohneNetz { sammlung = [] }
        #endif
        lichtPruefen()
        gemerkt = Gedaechtnis.lesen(self.gedaechtnis); bildTag = gemerkt.tag?.ui; bildNacht = gemerkt.nacht?.ui
        #if DEBUG
        if Beispiel.ohneNetz { gemerkt.verlauf = [Beispiel.s9] }
        #endif
    }
    /// Das Ersatzbild für das jetzige Licht, wenn schon ein Ort zu sehen war
    var ersatzbild: (Ortsbild, UIImage)? { guard let b = nacht ? gemerkt.nacht : gemerkt.tag, let ui = nacht ? bildNacht : bildTag else { return nil }; return (b, ui) }
    func bildMerken(_ b: Ortsbild, nacht: Bool) {
        guard let ui = b.ui else { return }
        if nacht { gemerkt.nacht = b; bildNacht = ui } else { gemerkt.tag = b; bildTag = ui }
        gemerkt.schreiben(gedaechtnis)
        if let p = b.ort, !Beispiel.frisch { Gruppe.ortsbild(ui, breite: b.b / b.je, an: p, nacht: nacht) }
    }
    /// Kopie für die Widgets, sie raten damit denselben Zug wie das Kopfbild
    var geteilt: Geteilt { Geteilt(sammlung: sammlung, verlauf: gemerkt.verlauf, ort: gemerkt.ort, nurNah: nurNah) }
    /// Die Karte liegt fertig gedruckt da
    func gedruckt(_ k: Karte) {
        let neu = Kern.merkeFahrt(gemerkt.verlauf, k)
        if neu != gemerkt.verlauf { gemerkt.verlauf = neu; gemerkt.schreiben(gedaechtnis) }
    }
    func vergessen() {
        ortung?.cancel(); gemerkt = Gedaechtnis(); bildTag = nil; bildNacht = nil; ort = nil
        try? FileManager.default.removeItem(at: gedaechtnis)
        if !Beispiel.frisch { Gruppe.vergessen() }
    }
    func lichtPruefen() {
        let n = Beispiel.licht.map { $0 == "nacht" } ?? Kern.istNacht(von)
        if n != nacht { nacht = n }
    }
    /// Startort für die eingebetteten Seiten, die ihr Licht damit selbst nachführen. Auf etwa 10 km gerundet, der Standort bleibt privat.
    var lichtOrt: String { Kern.json(von.map { Punkt(lat: ($0.lat * 10).rounded() / 10, lon: ($0.lon * 10).rounded() / 10) }) }
    private static func lesen<T: Decodable>(_ k: String) -> T? { UserDefaults.standard.data(forKey: k).flatMap { try? JSONDecoder().decode(T.self, from: $0) } }
    private func merken(_ k: String, _ x: some Encodable) { if !Beispiel.an { UserDefaults.standard.set(try? JSONEncoder().encode(x), forKey: k) } }

    let begleitung = Begleitung()
    func begleiten(_ k: Karte) async { meldung = await begleitung.starten(k) }

    // MARK: Suche
    func suchen() async {
        guard let von else { meldung = "Wo startest du?"; return }
        guard let nach else { meldung = "Wohin soll es gehen?"; return }
        lauf += 1; let meiner = lauf
        laedt = true; meldung = nil
        defer { if meiner == lauf { laedt = false } }
        do {
            let v = try await abfragen(von, nach)
            guard meiner == lauf else { return }
            guard !v.karten.isEmpty else {
                meldung = v.zuFuss ? "Das ist so nah, dass du zu Fuß gehen kannst." : "Keine Verbindung gefunden. Versuch eine andere Zeit."; return
            }
            karten = v.karten; weiter = v.weiter
            zeigen(v.karten[zeitart == .an ? v.karten.count - 1 : v.beste])
        } catch { if meiner == lauf, !(error is CancellationError) { meldung = error.localizedDescription } }
    }
    /// Spätere Abfahrten unten ans Rad hängen
    func spaeter() async {
        guard let seite = weiter, let von, let nach, !laedt, !laedtMehr else { return }
        let meiner = lauf
        laedtMehr = true; defer { laedtMehr = false }
        do {
            let v = try await abfragen(von, nach, seite: seite)
            guard meiner == lauf else { return }
            karten += v.karten.filter { x in !karten.contains { $0.id == x.id } }; weiter = v.weiter
        } catch {
            if meiner == lauf, !(error is CancellationError) { meldung = error.localizedDescription }
            try? await Task.sleep(for: .seconds(5)) // nicht bei jedem Dreh neu fragen
        }
    }
    private func abfragen(_ von: Ort, _ nach: Ort, seite: String? = nil) async throws -> Verbindungen {
        var p = ["fromPlace": von.id, "toPlace": nach.id, "time": (zeitart == .jetzt ? Date.now : zeit).formatted(.iso8601), "numItineraries": "4", "language": "de"]
        if zeitart == .an { p["arriveBy"] = "true" }
        if nurNah { p["transitModes"] = Dienst.nahverkehr }
        if let seite { p["pageCursor"] = seite }
        return try await Kern.ruf("verbindungen", Dienst.hole("v6/plan", p), Kern.json(von), Kern.json(nach), Kern.json(jetzt))
    }
    /// Gedruckt wird erst, wenn man auf einer Abfahrt verweilt. Jede Bewegung am Rad fängt von vorn an.
    func verweilen(auf k: Karte?) {
        uhrwerk?.cancel()
        guard let k, !offen, karte != nil, karte?.id != k.id else { return }
        uhrwerk = Task { do { try await Task.sleep(for: .seconds(0.65)); zeigen(k) } catch {} }
    }
    func zeigen(_ k: Karte) { uhrwerk?.cancel(); if offen { spaeterZeigen = k; return }; karte = k; meldung = nil; zugDrucken(k) }
    func schliessen() { uhrwerk?.cancel(); karte = nil; lauf += 1; laedt = false }
    func nochmal(_ k: Karte) async { von = k.von; nach = k.nach; zeitart = .jetzt; karte = nil; bereich = .fahren; await suchen() }

    // MARK: Sammlung
    /// Die offene Karte im Reiter Sammlung
    var aufgeschlagen: [Karte] = []
    /// Tipp auf das Fahrkarten-Widget. Ist die Karte inzwischen gelöscht, öffnet sich nur die Sammlung.
    func aufschlagen(_ link: URL) {
        guard link.host() == "sammlung" else { return }
        let id = URLComponents(url: link, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "karte" }?.value
        bereich = .sammlung; aufgeschlagen = sammlung.filter { $0.id == id }
    }
    @discardableResult func sammeln(_ k: Karte) -> Bool {
        var neu = sammlung
        if let i = neu.firstIndex(where: { $0.id == k.id }) { neu[i] = k } else { neu.append(k) }
        return ablegen(neu)
    }
    @discardableResult func loeschen(_ k: Karte) -> Bool { ablegen(sammlung.filter { $0.id != k.id }) }
    private func ablegen(_ neu: [Karte]) -> Bool {
        guard Ablage.schreiben(neu, datei) else { meldung = "Die Karte konnte nicht gespeichert werden. Ist der Speicher voll?"; return false }
        sammlung = neu; return true
    }

    // MARK: Zug im Bild
    private func zugSetzen(_ z: Abschnitt?, _ k: Karte?) { guard let z else { return }; zug = z; zugKarte = k; zugStand = jetzt; if z.tripId != nil { abfahrtFehlt = false } }
    private func zugDrucken(_ k: Karte) { guard let z = Kern.zugDerKarte(k) else { return }; wahlNr += 1; vermutet = nil; zugSetzen(z, k) }
    /// Ist man ausgestiegen, zeigt das Kopfbild den nächsten Zug der Route.
    func umsteigen() {
        guard !offen, vermutet == nil, let k = zugKarte, let z = Kern.zugDerKarte(k), z.tripId != zug?.tripId else { return }
        zugSetzen(z, k)
    }
    /// Alle 20 Sekunden: Ist der vermutete Zug weg oder kam noch keiner, rückt der nächste nach.
    func nachruecken() async {
        umsteigen()
        if vermutet != nil || zug == nil, (zug?.ab ?? 0) <= jetzt - 60_000 { await zugWaehlen() }
    }
    /// Der Zug, den man wahrscheinlich als Nächstes nimmt (naechster.js). Weiß die App nichts, ist es ein ICE, der gerade wirklich unterwegs ist. Ablauf wie zugWaehlen in start.js.
    func zugWaehlen() async {
        guard !offen else { return }
        if let karte { return zugDrucken(karte) }
        wahlNr += 1
        let t = jetzt, nr = wahlNr, w = Kern.naechster(sammlung, gemerkt.verlauf, ort, t)
        func gilt() -> Bool { nr == wahlNr && karte == nil && !offen && !Task.isCancelled }
        if let k = w.karte, let z = Kern.zugDerKarte(k) { vermutet = nil; return zugSetzen(z, k) }
        if let s = w.strecke {
            let id = "\(s.von.name)|\(s.nach.name)"
            if let v = vermutet, v.id == id, (zug?.ab ?? 0) > t, t - v.t < 120_000 { return }
            if var z = s.zug, zug?.tripId == nil {
                if vermutet?.id != id { abfahrtFehlt = false }
                vermutet = Vermutet(id: id, t: 0); z.von = s.von.name; zugSetzen(z, nil)
            }
            do {
                var p = ["fromPlace": s.von.id, "toPlace": s.nach.id, "time": datum(t).formatted(.iso8601), "numItineraries": "4", "language": "de"]
                if nurNah { p["transitModes"] = Dienst.nahverkehr }
                let a: Gewohnt? = try await Kern.ruf("gewohnt", Dienst.hole("v6/plan", p), Kern.json(s), Kern.json(t))
                guard gilt() else { return }
                if let a { vermutet = Vermutet(id: id, t: t); return zugSetzen(a.zug, a.karte) }
            } catch {
                guard gilt() else { return }
                if let zug, zug.tripId == nil { abfahrtFehlt = true; return } // der gewohnte Zug bleibt stehen
            }
        }
        if let ort {
            // Auf drei Nachkommastellen gerundet, der genaue Standort bleibt hier
            let p = ["center": String(format: "%.3f,%.3f", ort.lat, ort.lon), "radius": "1500", "n": "30", "mode": Dienst.zuege, "time": datum(t).formatted(.iso8601), "language": "de"]
            let z = try? await Kern.ruf("inDerNaehe", Dienst.hole("v6/stoptimes", p), Kern.json(t)) as Abschnitt?
            guard gilt() else { return }
            if let z { vermutet = Vermutet(id: z.von ?? "", t: t); return zugSetzen(z, nil) }
        }
        if zug?.tripId != nil, zugKarte == nil, vermutet == nil, t - zugStand < 300_000 { return }
        let p = ["zoom": "7", "min": "50.2,6.4", "max": "53,11.5", "startTime": datum(t).formatted(.iso8601), "endTime": datum(t + 60000).formatted(.iso8601), "precision": "5"]
        guard let text = try? await Dienst.hole("v6/map/trips", p), gilt(), let z = (try? Kern.ruf("laufend", text, Kern.json(t)) as Abschnitt?) ?? nil else { return }
        vermutet = nil; zugSetzen(z, nil)
    }
    /// Ist der Standort schon erlaubt, gilt sofort der letzte, der neue folgt. Gefragt wird nur auf Knopfdruck.
    func standort(fragen: Bool = false) {
        let recht = Dienst.standortRecht, erlaubt = recht == .authorizedWhenInUse || recht == .authorizedAlways
        standortFragbar = recht == .notDetermined
        if !erlaubt { ort = nil }
        guard erlaubt || fragen else { return }
        if ort == nil, erlaubt, let alt = gemerkt.ort, jetzt - alt.t < 43_200_000 { ort = Punkt(lat: alt.lat, lon: alt.lon) }
        ortung?.cancel()
        ortung = Task {
            do {
                let o = try await Dienst.standort()
                try Task.checkCancellation()
                await ortSetzen(Punkt(lat: o.lat, lon: o.lon))
            } catch { if fragen, !Task.isCancelled, !(error is CancellationError) { meldung = error.localizedDescription } }
            if !Task.isCancelled { standortFragbar = Dienst.standortRecht == .notDetermined }
        }
    }
    func ortSetzen(_ neu: Punkt) async {
        let war = ort
        ort = neu; gemerkt.ort = .init(lat: neu.lat, lon: neu.lon, t: jetzt); gemerkt.schreiben(gedaechtnis)
        if war.map({ hypot($0.lat - neu.lat, $0.lon - neu.lon) > 0.008 }) ?? true { await zugWaehlen() }
    }
}
