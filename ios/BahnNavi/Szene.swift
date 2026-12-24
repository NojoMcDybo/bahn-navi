import Network
import SwiftUI

/// Das Kopfbild und die 3D-Ansicht dazu. Zug, Ersatzbild und der echte Ort laufen in einer einzigen Webansicht (web/huelle.html), auch der Zugwechsel mit zwei Orten.
/// Hier steht nur, was die App davon wissen muss. Reihenfolge und Zeiten kommen aus huelle.js.
@MainActor @Observable final class Szene {
    /// zu: Startseite, gross: Das Pult ist weg und die Kamera schwenkt oder es wird noch geladen, frei: nur noch die 3D-Ansicht
    enum Stufe: String { case zu, gross, frei }
    /// Maße des Kopfbilds, gleiche Namen wie in start.js
    struct Mass: Encodable, Equatable { let w, h, e, ruhe, oben, unten: Double; let nacht: Bool }

    private(set) var seite: Netzseite?
    private(set) var stufe = Stufe.zu
    private(set) var wartet = false
    /// Vom Antippen bis die Startseite wieder ganz steht
    private(set) var offen = false
    /// Wo der Zug gerade ist, zum Beispiel „Jetzt vor Düsseldorf“
    private(set) var wo = ""
    @ObservationIgnored var mass: Mass? { didSet { if let mass, mass != oldValue { if seite == nil { wieder() } else { ruf("mass", Kern.json(mass)) } } } }
    /// Zuletzt gesehene Orte, die App bewahrt sie auf (Lager)
    @ObservationIgnored var bilder: (tag: Ortsbild?, nacht: Ortsbild?) = (nil, nil)
    @ObservationIgnored var neuesBild: ((Ortsbild, _ nacht: Bool) -> Void)?
    @ObservationIgnored private var zug: (z: Abschnitt, k: Karte?, sparen: Bool)?
    @ObservationIgnored private var ruht = false
    @ObservationIgnored private var geladen = false
    @ObservationIgnored private var schlange: [String] = []

    /// Im Datensparmodus und in Beispielbildern lädt der Ort erst beim Antippen.
    static func sparsam() async -> Bool { if Beispiel.an { return true }; return await NWPathMonitor().first(where: { _ in true })?.isConstrained ?? false }

    // MARK: Was die App sagt
    /// Ein anderer Zug fährt ein. Ist es derselbe, gilt nur die neue Fahrkarte: 3D zeigt dann deren Route.
    func zeigen(_ z: Abschnitt, _ k: Karte?, sparen: Bool) {
        if zug?.z.tripId != z.tripId { wo = "" }
        zug = (z, k, sparen)
        if seite == nil { wieder() } else { zugRufen(sparen) }
    }
    func ruhen(_ x: Bool) { ruht = x; ruf("ruhen", "\(x)") }
    func oeffnen() {
        guard zug?.z.tripId != nil, !offen else { return }
        wieder()
        guard seite != nil else { return }
        offen = true; ruf("oeffnen")
    }
    func zurueck() { ruf("zurueck") }
    /// Auf anderen Reitern geht der Ort zu, zwei Karten auf einmal kosten zu viel Speicher. Zug und Ersatzbild bleiben stehen.
    func reiter(_ da: Bool) { ruf("reiter", "\(da)") }
    /// Vergessen: Dann gilt wieder das mitgelieferte Bild.
    func bilderSetzen(_ x: (tag: Ortsbild?, nacht: Ortsbild?)) { bilder = x; ruf("fueller", Kern.json(x.tag), Kern.json(x.nacht)) }
    /// Lädt die Webansicht, wenn sie fehlt: beim Start und nachdem iOS sie beendet hat.
    func wieder(sparen: Bool? = nil) {
        guard seite == nil, let mass else { return }
        let s = Netzseite("huelle.html", huelle: true)
        s.nachricht = { [weak self, weak s] x in if let self, let s, self.seite === s { self.hoeren(x) } }
        s.beendet = { [weak self] in self?.beendet() }
        seite = s
        ruf("mass", Kern.json(mass)); bilderSetzen(bilder); ruf("ruhen", "\(ruht)")
        zugRufen(sparen)
    }

    private func zugRufen(_ sparen: Bool?) { if let zug { ruf("zeigen", Kern.json(zug.z), Kern.json(zug.k), "\(sparen ?? zug.sparen)") } }
    /// Wurde der Speicher knapp, solange man hinsieht, kommt der Zug sofort wieder, der große Ort erst beim nächsten Mal.
    private func beendet() {
        seite = nil; geladen = false; schlange = []; wartet = false; stufe = .zu; offen = false
        if !ruht { wieder(sparen: true) }
    }
    /// Was vor dem Laden der Seite kommt, wartet und geht danach in derselben Reihenfolge hinein.
    private func ruf(_ name: String, _ argumente: String...) {
        guard let seite else { return }
        let t = "huelle.\(name)(\(argumente.joined(separator: ","))); 0"
        if geladen { seite.js(t) } else { schlange.append(t) }
    }

    // MARK: Was die Seite meldet
    private func hoeren(_ x: Any) {
        guard let d = x as? [String: Any] else { return }
        if d["geladen"] != nil { geladen = true; schlange.forEach { seite?.js($0) }; schlange = [] }
        if let t = d["trip"] as? String, t == zug?.z.tripId, let ort = d["wo"] as? String { wo = ort }
        if let o = d["ortsbild"] as? [String: Any], let bild = o["bild"] as? String, let je = o["je"] as? Double, let b = o["b"] as? Double, je > 0, bild.hasPrefix("data:image/"), bild.count < 3_000_000 {
            let dort = (o["ort"] as? [String: Double]).flatMap { p in p["lat"].flatMap { lat in p["lon"].map { Punkt(lat: lat, lon: $0) } } }
            let neu = Ortsbild(bild: bild, je: je, b: b, ort: dort), nacht = d["nacht"] as? Bool == true
            if nacht { bilder.nacht = neu } else { bilder.tag = neu }
            neuesBild?(neu, nacht)
        }
        guard let s = (d["stufe"] as? String).flatMap({ Stufe(rawValue: $0) }), let w = d["warten"] as? Bool, let o = d["offen"] as? Bool else { return }
        if s != stufe || w != wartet {
            // Nach dem Schwenk fährt das Pult langsam unter dem Zug hoch, nach „Abbrechen“ zügig
            let a: Animation = s == .gross ? .smooth(duration: 0.9) : s == .frei ? .easeOut(duration: 0.12) : d["schwenk"] as? Bool == true ? .timingCurve(0.4, 0, 0.15, 1, duration: 1.125) : .smooth(duration: 0.7)
            withAnimation(UIAccessibility.isReduceMotionEnabled ? nil : a) { stufe = s; wartet = w }
        }
        if o != offen { offen = o }
    }
}
