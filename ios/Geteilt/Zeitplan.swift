import Foundation
import WidgetKit

// Holt für die Widgets die Abfahrten und legt die Einträge im Voraus an. Gerechnet wird in widgets.js.

struct Stueck: Decodable, Hashable { let linie: String; let min: Int }
/// Für „Dein nächster Zug“ und „Dein Weg“
struct WegInhalt: Decodable {
    /// Vor der Abfahrt, sonst sitzt man schon drin und `bis` ist die Ankunft
    let los: Bool
    /// Erst in der letzten Stunde läuft die Uhr, davor steht die Uhrzeit
    let zaehlen: Bool
    let bis, an, ab: Double
    let wann, linie, richtung, hier, gleis, steig, bild, ziel, umstieg: String
    let stelle: Punkt?
    let spaet: Int
    let letzte: Bool
    let weg: [Stueck]
}
struct Abfahrt: Codable, Hashable { let id: String; let ab: Double; let linie, richtung, gleis: String; let spaet: Int; var dein: Bool? = nil }
struct TafelInhalt: Decodable { let name: String; let klein, mittel: [Abfahrt]; let eins: Abfahrt }
/// Die zuletzt gesammelte Fahrkarte
struct KarteInhalt: Decodable {
    struct Strich: Decodable, Hashable { let x: Double; let um: Bool }
    /// `datum` „24. Dez.“, `tag` „24.12.“
    let id, linien, datum, tag, ab, an, von, nach, dauer, gleis, satz: String
    let striche: [Strich]
    /// Ein Tipp öffnet genau diese Karte in der Sammlung
    var link: URL? { var u = URLComponents(string: "bahnnavi://sammlung"); u?.queryItems = [URLQueryItem(name: "karte", value: id)]; return u?.url }
}
enum Widgetart: String {
    case zug, tafel, weg, karte, druck
    /// Zeigt die letzte Fahrkarte, fragt also weder Fahrplan noch Standort
    var istKarte: Bool { self == .karte || self == .druck }
}
/// Warum nichts zu sehen ist
enum Leer: String { case app, strecke, hier, bahnhof, netz, ende, sammlung }
struct Eintrag: TimelineEntry {
    enum Inhalt { case weg(WegInhalt), tafel(TafelInhalt), karte(KarteInhalt), leer(Leer) }
    let date: Date
    let inhalt: Inhalt
    /// „Stand 17:09“, sobald die Angaben älter als eine halbe Stunde sind
    var stand = ""
}
private struct Blatt: Decodable {
    let t: Double, stand: String, inhalt: Eintrag.Inhalt
    enum Schluessel: CodingKey { case t, stand, leer, name }
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: Schluessel.self)
        t = try c.decode(Double.self, forKey: .t); stand = try c.decode(String.self, forKey: .stand)
        inhalt = c.contains(.leer) ? .leer(.ende) : c.contains(.name) ? .tafel(try TafelInhalt(from: d)) : .weg(try WegInhalt(from: d))
    }
}
private struct Plan: Decodable { let blaetter: [Blatt]; let wieder: Double }
private struct Halt: Codable { let name: String; let lat, lon: Double }
private struct Wahl: Decodable { let karte: Karte?; let von, nach: Ort?; let plan: [String: String]?; let halt: Halt?; let leer: String? }

@MainActor enum Zeitplan {
    private struct Lage: Encodable { let sammlung: [Karte]; let verlauf: [Merkzettel]; let ort: Punkt?; let jetzt: Double }
    private struct Nacht: Codable { let t: Double; let letzte: String? }
    /// Die letzte Antwort bleibt liegen, für alle Widgets zusammen und für die Zeit ohne Netz
    private struct Wege: Codable { let fuer: String; var karten: [Karte]; var stand: Double; let gesammelt: Bool; var letzte: String?; var nacht: Nacht? }
    private struct Zuege: Codable { let fuer, name: String; let zuege: [Abfahrt]; let stand: Double }
    private struct Tafel: Encodable { let name: String; let zuege: [Abfahrt]; let karten: [Karte]; let gesammelt: Bool; let stand: Double }
    private static let frisch = 600_000.0 // zehn Minuten lang wird nicht neu gefragt
    /// Mehrere Widgets fragen gleichzeitig, geholt wird nur einmal
    private static var laufWege: Task<Wege?, Never>?, laufZuege: Task<Zuege?, Never>?

    static func machen(_ art: Widgetart, ort: Punkt?, _ ordner: URL? = Gruppe.ordner, _ t: Double = jetzt) async -> (eintraege: [Eintrag], wieder: Date) {
        func leer(_ l: Leer, _ min: Double = 60) -> (eintraege: [Eintrag], wieder: Date) { ([Eintrag(date: datum(t), inhalt: .leer(l))], datum(t + min * 60_000)) }
        guard let g: Geteilt = Gruppe.lesen("app.json", ordner) else { return leer(.app) }
        if art.istKarte { // ändert sich nur, wenn die App etwas sammelt oder löscht, und die stößt das Widget selbst an
            guard let k = g.sammlung.last, let x: KarteInhalt = try? Kern.ruf("kleineKarte", Kern.json(k)) else { return leer(.sammlung, 1440) }
            return ([Eintrag(date: datum(t), inhalt: .karte(x))], datum(t + 86_400_000))
        }
        // Der Ort aus der App gilt nur eine Stunde, danach entscheidet die Uhrzeit, wohin es geht
        let hier = ort ?? g.ort.flatMap { t - $0.t < 3_600_000 ? Punkt(lat: $0.lat, lon: $0.lon) : nil }
        guard let w: Wahl = try? Kern.ruf("wahl", Kern.json(Lage(sammlung: g.sammlung, verlauf: g.verlauf, ort: hier, jetzt: t))) else { return leer(.strecke) }
        var wege: Wege?
        if w.leer == nil {
            if laufWege == nil { laufWege = Task { await holeWege(w, g, ordner, t) } }
            wege = await laufWege?.value; laufWege = nil
        } else if art != .tafel { return leer(Leer(rawValue: w.leer ?? "") ?? .strecke) }

        var plan: Plan?
        if art == .tafel {
            guard let halt = w.halt else { return leer(.bahnhof) }
            if laufZuege == nil { laufZuege = Task { await holeZuege(halt, ordner, t) } }
            let z = await laufZuege?.value; laufZuege = nil
            guard let z else { return leer(.netz, 15) }
            plan = try? Kern.ruf("zeitplan", Kern.json(art.rawValue), Kern.json(Tafel(name: z.name, zuege: z.zuege, karten: wege?.karten ?? [], gesammelt: wege?.gesammelt ?? false, stand: z.stand)), Kern.json(t))
        } else {
            guard let wege else { return leer(.netz, 15) }
            plan = try? Kern.ruf("zeitplan", Kern.json(art.rawValue), Kern.json(wege), Kern.json(t))
        }
        guard let plan, !plan.blaetter.isEmpty else { return leer(.ende) }
        return (plan.blaetter.map { Eintrag(date: datum($0.t), inhalt: $0.inhalt, stand: $0.stand) }, datum(plan.wieder))
    }

    private static func holeWege(_ w: Wahl, _ g: Geteilt, _ ordner: URL?, _ t: Double) async -> Wege? {
        let fuer = w.karte?.id ?? "\(w.von?.id ?? "")|\(w.nach?.id ?? "")|\(g.nurNah)", alt = (Gruppe.lesen("wege.json", ordner) as Wege?).flatMap { $0.fuer == fuer ? $0 : nil }
        if let alt, t - alt.stand < frisch, alt.karten.contains(where: { $0.an > t }) { return alt }
        var neu: Wege
        if let k = w.karte {
            // Eine gesammelte Fahrkarte: nur ihre Züge nachfragen
            neu = alt ?? Wege(fuer: fuer, karten: [k], stand: k.stand, gesammelt: true)
            var antworten: [String] = []
            for id in Kern.gefragt(neu.karten[0], t) { if let a = try? await Dienst.hole("v6/trip", ["tripId": id]) { antworten.append("\(Kern.json(id)):\(a)") } }
            guard !antworten.isEmpty, let k = Kern.auffrischen(neu.karten[0], "{\(antworten.joined(separator: ","))}", t) else { return neu }
            neu.karten = [k]; neu.stand = k.stand
        } else {
            guard let von = w.von, let nach = w.nach, var p = w.plan else { return alt }
            p["numItineraries"] = "8"; p["language"] = "de"; p["detailedLegs"] = "false"
            if g.nurNah { p["transitModes"] = Dienst.nahverkehr }
            func suche(_ mehr: [String: String]) async -> [Karte]? {
                guard let a = try? await Dienst.hole("v6/plan", p.merging(mehr) { $1 }), let v: Verbindungen = try? Kern.ruf("verbindungen", a, Kern.json(von), Kern.json(nach), Kern.json(t), "8") else { return nil }
                return v.karten
            }
            guard let karten = await suche(["time": datum(t).formatted(.iso8601)]) else { return alt }
            neu = Wege(fuer: fuer, karten: karten, stand: t, gesammelt: false, nacht: alt?.nacht)
            // Welche Fahrt die letzte gute ist, ändert sich selten: nur abends und alle zwei Stunden fragen
            if let bis = (try? Kern.ruf("nachtFrage", Kern.json(karten), Kern.json(t)) as Double?) ?? nil {
                if t - (neu.nacht?.t ?? 0) > 7_200_000, let spaete = await suche(["time": datum(bis).formatted(.iso8601), "arriveBy": "true"]), !spaete.isEmpty {
                    neu.nacht = Nacht(t: t, letzte: (try? Kern.ruf("letzteGute", Kern.json(karten), Kern.json(spaete)) as String?) ?? nil)
                }
                neu.letzte = neu.nacht?.letzte
            }
        }
        Gruppe.schreiben(neu, "wege.json", ordner)
        return neu
    }
    private static func holeZuege(_ halt: Halt, _ ordner: URL?, _ t: Double) async -> Zuege? {
        guard var p: [String: String] = try? Kern.ruf("tafelFrage", Kern.json(halt)) else { return nil }
        let fuer = "\(halt.name)|\(p["center"] ?? "")", alt = (Gruppe.lesen("tafel.json", ordner) as Zuege?).flatMap { $0.fuer == fuer ? $0 : nil }
        if let alt, t - alt.stand < frisch, alt.zuege.contains(where: { $0.ab > t }) { return alt }
        p["n"] = "60"; p["mode"] = Dienst.zuege; p["time"] = datum(t).formatted(.iso8601); p["language"] = "de"
        struct Antwort: Decodable { let name: String; let zuege: [Abfahrt] }
        guard let a = try? await Dienst.hole("v6/stoptimes", p), let x: Antwort = try? Kern.ruf("abfahrten", a, Kern.json(halt)) else { return alt }
        let neu = Zuege(fuer: fuer, name: x.name, zuege: x.zuege, stand: t)
        Gruppe.schreiben(neu, "tafel.json", ordner)
        return neu
    }
}
