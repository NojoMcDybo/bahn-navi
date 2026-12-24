import Foundation
import JavaScriptCore

struct Punkt: Codable, Hashable { var lat, lon: Double }
struct Ort: Codable, Hashable { var name: String; var lat, lon: Double; var id: String; var hier: Bool? = nil }
/// Ein Stück der Reise. `art` ist „fahrt“ oder „fuss“, beim Fußweg ist nur `min` gefüllt.
struct Abschnitt: Codable, Hashable {
    var art: String? = nil
    var min: Int? = nil
    var name: String? = nil, voll: String? = nil, tripId: String? = nil, mode: String? = nil, linie: String? = nil, betreiber: String? = nil, richtung: String? = nil
    var von: String? = nil, nach: String? = nil
    var ort: Punkt? = nil
    var ab: Double? = nil, an: Double? = nil
    var spaetAb: Int? = nil, spaetAn: Int? = nil
    var gleisAb: String? = nil, gleisAn: String? = nil
    var halte: Int? = nil
    var live: Bool? = nil
    var naechster: String? = nil
    var ausfall: Bool? = nil
}
/// Zeiten sind Millisekunden seit 1970, wie im gemeinsamen Rechenkern.
struct Karte: Codable, Hashable, Identifiable {
    var id: String
    var von, nach: Ort
    var ab, an, stand: Double
    var spaetAb, spaetAn, umstiege, km: Int
    var abschnitte: [Abschnitt]
    var striche: [[Double]]
    var fahrten: [Abschnitt] { abschnitte.filter { $0.art == "fahrt" } }
}
struct Verbindungen: Decodable { let karten: [Karte]; let beste: Int; let weiter: String?; let zuFuss: Bool }
struct Treffer: Decodable, Hashable { let ort: Ort; let neben: String }
struct Stapel: Decodable, Hashable { let karte: Karte; let zahl: Int }
struct Summe: Decodable { let fahrten, km, min: Int }
struct Weg: Decodable {
    struct Zeile: Decodable, Hashable { let art, text: String; let zeit: Double?; let spaet: Int?; let gleis: String?; let knapp: Bool? }
    let zeilen: [Zeile]; let echtzeit: String
}

/// Was man sich von einer gedruckten Fahrt merkt (naechster.js). Die Startadresse ist nicht dabei.
struct Merkzettel: Codable, Hashable { var t, w: Double; var von, nach: Ort; var zug: Abschnitt }
/// Eine gewohnte Strecke, auf dem Rückweg ohne bekannten Zug
struct Strecke: Codable { let von, nach: Ort; let zug: Abschnitt? }
struct Naechster: Decodable { var karte: Karte?; var strecke: Strecke? }
struct Gewohnt: Decodable { let zug: Abschnitt; let karte: Karte }

/// Eine begleitete Fahrt (begleiten.js): was jetzt gilt, was danach kommt und wann
struct Begleitstand: Decodable {
    let da: Lage, dann: Lage?, wechsel: Double?, stand: Double
    var zustand: Fahrt.ContentState { .init(da: da, dann: dann, stand: stand) }
}
struct Meldung: Decodable { let t: Double; let titel, text: String }

/// Der gemeinsame Rechenkern der Webversion (kern.js), damit App und Webseite immer gleich rechnen.
@MainActor enum Kern {
    struct Fehler: LocalizedError { let text: String; var errorDescription: String? { text } }
    private static let kontext: JSContext = {
        let k = JSContext()!
        if let u = Bundle.main.url(forResource: "kern", withExtension: "js"), let t = try? String(contentsOf: u, encoding: .utf8) { k.evaluateScript(t) }
        return k
    }()
    /// Argumente sind fertige JSON-Texte. So gehen Antworten vom Server ohne Umweg hinein.
    static func ruf<T: Decodable>(_ name: String, _ argumente: String...) throws -> T {
        kontext.exception = nil
        let aus = kontext.objectForKeyedSubscript("ruf")?.call(withArguments: [name, "[\(argumente.joined(separator: ","))]"])
        if let f = kontext.exception { throw Fehler(text: "Rechenkern: \(f)") }
        guard let text = aus?.toString() else { throw Fehler(text: "Rechenkern antwortet nicht") }
        return try JSONDecoder().decode(T.self, from: Data(text.utf8))
    }
    static func json(_ x: some Encodable) -> String { (try? JSONEncoder().encode(x)).map { String(decoding: $0, as: UTF8.self) } ?? "null" }

    /// Nach Sonnenuntergang am Ort, ohne Ort in der Mitte Deutschlands
    static func istNacht(_ ort: Ort?, _ t: Double = jetzt) -> Bool { (try? ruf("istNacht", json(t), json(ort))) ?? false }
    static func ortsname(_ s: String) -> String { (try? ruf("ortsname", json(s))) ?? s }
    static func zustand(_ k: Karte, _ t: Double = jetzt) -> String { (try? ruf("zustand", json(k), json(t))) ?? "geplant" }
    static func zugDerKarte(_ k: Karte) -> Abschnitt? { (try? ruf("zugDerKarte", json(k), json(jetzt)) as Abschnitt?) ?? nil }
    /// Welchen Zug man wahrscheinlich als Nächstes nimmt
    static func naechster(_ sammlung: [Karte], _ verlauf: [Merkzettel], _ ort: Punkt?, _ t: Double) -> Naechster {
        struct Lage: Encodable { let sammlung: [Karte]; let verlauf: [Merkzettel]; let ort: Punkt?; let jetzt: Double }
        return (try? ruf("naechster", json(Lage(sammlung: sammlung, verlauf: verlauf, ort: ort, jetzt: t)))) ?? Naechster()
    }
    static func merkeFahrt(_ verlauf: [Merkzettel], _ k: Karte) -> [Merkzettel] {
        let e = (try? ruf("merkzettel", json(k)) as Merkzettel?) ?? nil
        return (try? ruf("merkeFahrt", json(verlauf), json(e))) ?? verlauf
    }
    static func begleitbar(_ k: Karte, _ t: Double = jetzt) -> Bool { (try? ruf("begleitbar", json(k), json(t))) ?? false }
    static func begleitung(_ k: Karte, _ t: Double = jetzt) -> Begleitstand? { try? ruf("begleitung", json(k), json(t)) }
    static func meldungen(_ k: Karte, _ t: Double = jetzt) -> [Meldung] { (try? ruf("meldungen", json(k), json(t))) ?? [] }
    static func gefragt(_ k: Karte, _ t: Double = jetzt) -> [String] { (try? ruf("gefragt", json(k), json(t))) ?? [] }
    /// `antworten`: fertiges JSON, Fahrt-ID zu Antwort vom Fahrplandienst
    static func auffrischen(_ k: Karte, _ antworten: String, _ t: Double = jetzt) -> Karte? { try? ruf("auffrischen", json(k), antworten, json(t)) }
    static func stapel(_ s: [Karte]) -> [Stapel] { (try? ruf("stapel", json(s))) ?? [] }
    static func summe(_ s: [Karte]) -> Summe { (try? ruf("summe", json(s), json(jetzt))) ?? Summe(fahrten: 0, km: 0, min: 0) }
    static func weg(_ k: Karte) -> Weg { (try? ruf("weg", json(k))) ?? Weg(zeilen: [], echtzeit: "") }
}

var jetzt: Double { (Date.now.timeIntervalSince1970 * 1000).rounded() }
func tagText(_ ms: Double) -> String { datum(ms).formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated).locale(deutsch)) }
func dauer(_ min: Int) -> String { min < 60 ? "\(min) min" : "\(min / 60) h \(min % 60) min" }
func minuten(_ a: Double, _ b: Double) -> Int { Int(((a - b) / 60000).rounded()) }
