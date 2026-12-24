import Network
import SwiftUI

/// Der echte Ort hinter dem Zug und die 3D-Ansicht dazu. Beides läuft in einer einzigen Webansicht (web/huelle.html), auch der Zugwechsel mit zwei Orten.
/// Hier steht nur, was die App davon wissen muss. Reihenfolge und Zeiten kommen aus huelle.js.
@MainActor @Observable final class Szene {
    /// zu: Startseite, gross: Das Pult ist weg und die Kamera schwenkt oder es wird noch geladen, frei: nur noch die 3D-Ansicht
    enum Stufe: String { case zu, gross, frei }
    /// Maße des Kopfbilds, gleiche Namen wie in start.js
    struct Mass: Encodable, Equatable { let w, h, e, ruhe, oben, unten: Double; let nacht: Bool }

    private(set) var seite: Netzseite?
    private(set) var stufe = Stufe.zu
    /// Der gezeichnete Zug ist zu sehen. Aus, sobald das 3D-Modell genau an seiner Stelle steht.
    private(set) var zugDa = true
    private(set) var wartet = false
    /// Vom Antippen bis die Startseite wieder ganz steht
    private(set) var offen = false
    /// Ein Ort ist im Bild. Beim Zugwechsel bleibt er stehen.
    private(set) var steht = false
    /// Wo der Zug gerade ist, zum Beispiel „Jetzt vor Düsseldorf“
    private(set) var wo = ""
    /// Fahrt, deren Ort fertig geladen ist
    @ObservationIgnored private(set) var da: String?
    @ObservationIgnored var mass: Mass? { didSet { if let mass, mass != oldValue { ruf("mass", Kern.json(mass)) } } }
    @ObservationIgnored private var zug: (z: Abschnitt, k: Karte?, sparen: Bool, steht: Bool)?
    @ObservationIgnored private var ruht = false
    @ObservationIgnored private var geladen = false
    @ObservationIgnored private var schlange: [String] = []

    /// Im Datensparmodus und in Beispielbildern lädt der Ort erst beim Antippen.
    static func sparsam() async -> Bool { if Beispiel.an { return true }; return await NWPathMonitor().first(where: { _ in true })?.isConstrained ?? false }

    // MARK: Was die App sagt
    /// Ein anderer Zug. `erster`: Es fährt keiner hinaus.
    func zeigen(_ z: Abschnitt, _ k: Karte?, sparen: Bool, erster: Bool) {
        zug = (z, k, sparen, false); zugDa = true; wo = ""; da = nil
        starten(); ruf("zeigen", Kern.json(z), Kern.json(k), "\(sparen)", "\(erster)")
    }
    /// Der neue Zug kommt jetzt ins Bild.
    func kommt() { ruf("kommt") }
    /// Er steht an seinem Platz, das Modell darf übernehmen.
    func angekommen() { zug?.steht = true; ruf("angekommen") }
    /// Derselbe Zug, andere Fahrkarte: 3D zeigt dann deren Route.
    func karte(_ z: Abschnitt?, _ k: Karte?) { if let z, zug?.z.tripId == z.tripId { zug?.k = k; ruf("karte", Kern.json(k)) } }
    func ruhen(_ x: Bool) { ruht = x; ruf("ruhen", "\(x)") }
    func oeffnen() {
        guard zug != nil, !offen else { return }
        if seite == nil { wieder(sparen: true) }
        offen = true; ruf("oeffnen")
    }
    func zurueck() { ruf("zurueck") }
    /// Auf anderen Reitern geht die Ansicht zu, zwei Karten auf einmal kosten zu viel Speicher. Ebenso, wenn iOS sie beendet hat: Dann steht wieder der gezeichnete Zug da.
    func weg() { seite = nil; geladen = false; schlange = []; da = nil; steht = false; zugDa = true; wartet = false; stufe = .zu; offen = false }
    func wieder(sparen: Bool? = nil) {
        guard seite == nil, let zug else { return }
        starten(); ruf("zeigen", Kern.json(zug.z), Kern.json(zug.k), "\(sparen ?? zug.sparen)", "true")
        if zug.steht { ruf("angekommen") }
    }

    private func starten() {
        guard seite == nil else { return }
        let s = Netzseite("huelle.html", huelle: true)
        s.nachricht = { [weak self, weak s] x in if let self, let s, self.seite === s { self.hoeren(x) } }
        s.beendet = { [weak self] in self?.weg() }
        seite = s
        if let mass { ruf("mass", Kern.json(mass)) }
        ruf("ruhen", "\(ruht)")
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
        if let t = d["trip"] as? String, t == zug?.z.tripId {
            if let ort = d["wo"] as? String { wo = ort }
            if d["da"] as? Bool == true { da = t }
        }
        guard let s = (d["stufe"] as? String).flatMap({ Stufe(rawValue: $0) }), let w = d["warten"] as? Bool, let z = d["zug"] as? Bool, let o = d["offen"] as? Bool, let st = d["steht"] as? Bool else { return }
        let ruhig = UIAccessibility.isReduceMotionEnabled
        if z != zugDa { withAnimation(z || ruhig ? nil : .linear(duration: 0.12)) { zugDa = z } } // liegt genau über dem Modell
        if s != stufe || w != wartet {
            // Nach dem Schwenk fährt das Pult langsam unter dem Zug hoch, nach „Abbrechen“ zügig
            let a: Animation = s == .gross ? .smooth(duration: 0.9) : s == .zu ? (z ? .smooth(duration: 0.7) : .timingCurve(0.4, 0, 0.15, 1, duration: 1.125)) : .easeOut(duration: 0.12)
            withAnimation(ruhig ? nil : a) { stufe = s; wartet = w }
        }
        if st != steht { steht = st }
        if o != offen { offen = o }
    }
}
