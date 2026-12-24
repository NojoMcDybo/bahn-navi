import Foundation
import Observation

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
    /// Der gezeichnete Zug und die Fahrkarte, zu der er gehört. Ohne Karte fährt irgendein ICE.
    private(set) var zug: Abschnitt?
    private(set) var zugKarte: Karte?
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

    init() {
        von = Self.lesen("von"); nach = Self.lesen("nach"); nurNah = Self.lesen("nurNah") ?? false
        sammlung = Ablage.lesen(datei)
        #if DEBUG
        if Beispiel.an { von = Beispiel.hamm; nach = Beispiel.koeln; sammlung = [] }
        if Beispiel.strecke { von = Beispiel.hamm; von?.id = "51.678,7.808"; nach = Beispiel.koeln; nach?.id = "50.943,6.958"; nurNah = false; sammlung = [] }
        #endif
        lichtPruefen()
    }
    func lichtPruefen() {
        let n = Beispiel.licht.map { $0 == "nacht" } ?? Kern.istNacht(von)
        if n != nacht { nacht = n }
    }
    /// Startort für die eingebetteten Seiten, die ihr Licht damit selbst nachführen. Auf etwa 10 km gerundet, der Standort bleibt privat.
    var lichtOrt: String { Kern.json(von.map { Punkt(lat: ($0.lat * 10).rounded() / 10, lon: ($0.lon * 10).rounded() / 10) }) }
    private static func lesen<T: Decodable>(_ k: String) -> T? { UserDefaults.standard.data(forKey: k).flatMap { try? JSONDecoder().decode(T.self, from: $0) } }
    private func merken(_ k: String, _ x: some Encodable) { if !Beispiel.an { UserDefaults.standard.set(try? JSONEncoder().encode(x), forKey: k) } }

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
        if nurNah { p["transitModes"] = "REGIONAL_FAST_RAIL,REGIONAL_RAIL,SUBURBAN,SUBWAY,TRAM,BUS,FERRY" }
        if let seite { p["pageCursor"] = seite }
        return try await Kern.ruf("verbindungen", Dienst.hole("v6/plan", p), Kern.json(von), Kern.json(nach), Kern.json(jetzt))
    }
    /// Gedruckt wird erst, wenn man auf einer Abfahrt verweilt. Jede Bewegung am Rad fängt von vorn an.
    func verweilen(auf k: Karte?) {
        uhrwerk?.cancel()
        guard let k, !offen, karte != nil, karte?.id != k.id else { return }
        uhrwerk = Task { do { try await Task.sleep(for: .seconds(0.65)); zeigen(k) } catch {} }
    }
    func zeigen(_ k: Karte) { uhrwerk?.cancel(); if offen { spaeterZeigen = k; return }; karte = k; meldung = nil; zugSetzen(Kern.zugDerKarte(k), k) }
    func schliessen() { uhrwerk?.cancel(); karte = nil; lauf += 1; laedt = false }
    func nochmal(_ k: Karte) async { von = k.von; nach = k.nach; zeitart = .jetzt; karte = nil; bereich = .fahren; await suchen() }

    // MARK: Sammlung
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
    private func zugSetzen(_ z: Abschnitt?, _ k: Karte?) { guard let z else { return }; zug = z; zugKarte = k; zugStand = jetzt }
    /// Ist man ausgestiegen, zeigt das Kopfbild den nächsten Zug der Route.
    func umsteigen() {
        guard !offen, let k = zugKarte, let z = Kern.zugDerKarte(k), z.tripId != zug?.tripId else { return }
        zugSetzen(z, k)
    }
    /// Erst die nächste gespeicherte Fahrt, egal wie weit sie weg ist, sonst ein ICE, der gerade wirklich unterwegs ist.
    func zugWaehlen() async {
        guard !offen else { return }
        let t = jetzt
        if let karte { return zugSetzen(Kern.zugDerKarte(karte), karte) }
        if let nah = sammlung.filter({ $0.an > t }).min(by: { $0.ab < $1.ab }), let z = Kern.zugDerKarte(nah) { return zugSetzen(z, nah) }
        if zug != nil, zugKarte == nil, t - zugStand < 300_000 { return }
        let p = ["zoom": "7", "min": "50.2,6.4", "max": "53,11.5", "startTime": datum(t).formatted(.iso8601), "endTime": datum(t + 60000).formatted(.iso8601), "precision": "5"]
        guard let text = try? await Dienst.hole("v6/map/trips", p), karte == nil, !offen else { return }
        let z: Abschnitt? = try? Kern.ruf("laufend", text, Kern.json(t))
        zugSetzen(z, nil)
    }
}
