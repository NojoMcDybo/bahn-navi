import ActivityKit
import SwiftUI

/// Was gerade gilt, fertig gerechnet von begleiten.js. Die Erweiterung hat keinen Rechenkern, sie zeigt nur an.
struct Lage: Codable, Hashable {
    /// gleis: einsteigen oder umsteigen, stopp: Ausfall oder verpasster Anschluss
    enum Art: String, Codable { case gleis, zug, raus, stopp, da }
    let art: Art
    /// Bis hierhin zählt die Uhr
    let bis: Double?
    /// `kurz` ist der Zusatz für die Insel, dort ist weniger Platz
    let titel, zusatz, kurz, linie, richtung, bild, von, nach: String
    let ab, an: Double
    let spaet: Int
    /// „Gleis 1“ oder „Steig 2“, leer solange es keins gibt
    let gleis: String
    /// Fortschritt dieser Fahrt, 0 bis 1
    let p: Double
    let halte, vorbei: Int
}
struct Fahrt: ActivityAttributes {
    /// iOS wechselt ohne die App ein einziges Mal, und zwar wenn die Angaben als veraltet gelten. Dann ist `dann` dran.
    struct ContentState: Codable, Hashable {
        let da: Lage
        let dann: Lage?
        /// Von wann die Angaben sind
        let stand: Double
        func jetzt(veraltet: Bool) -> Lage { veraltet ? dann ?? da : da }
    }
    let id: String
}

// MARK: Zeiten und Farben für App und Erweiterung
let deutsch = Locale(identifier: "de_DE")
func datum(_ ms: Double) -> Date { Date(timeIntervalSince1970: ms / 1000) }
func uhr(_ ms: Double) -> String { datum(ms).formatted(.dateTime.hour(.twoDigits(amPM: .omitted)).minute(.twoDigits).locale(deutsch)) }
private let dauersprache = Locale(identifier: "it_IT")
/// „12 min“, ab einer Stunde „1 h 57 min“. Italienisch, weil iOS nur dort und in wenigen anderen Sprachen genau so abkürzt, auf Deutsch hieße es „1 Std., 57 Min.“.
let dauerform = Date.ComponentsFormatStyle(style: .narrow, locale: dauersprache, calendar: Calendar(identifier: .gregorian), fields: [.hour, .minute])
/// Die Minuten bis `bis`. iOS zählt sie in Widget und Live-Aktivität selbst herunter, am Ziel bleibt „0 min“ stehen. Gerundet wie in der App.
/// Der Text macht sich so breit wie möglich, neben anderem braucht er einen festen Rahmen.
func restText(_ bis: Double) -> Text { Text(TimeDataSource<Range<Date>>.dateRange(endingAt: datum(bis + 30_000)), format: dauerform) }
/// Ab hier braucht `restText` Platz für die Stunde
func mitStunde(_ bis: Double) -> Bool { datum(bis).timeIntervalSinceNow >= 3570 }
extension View {
    /// Schrift, die bei Platzmangel schrumpft, aber nie unter 11 Punkte. Danach wird gekürzt.
    /// Die Sprache gilt nur für `restText`: Text nimmt für sein Format die der Umgebung, nicht die aus `dauerform`.
    func schrift(_ g: CGFloat, _ w: Font.Weight = .regular) -> some View { font(.system(size: g, weight: w)).minimumScaleFactor(min(1, 11 / g)).environment(\.locale, dauersprache) }
}
extension Color {
    init(_ h: UInt32) { self.init(red: Double(h >> 16 & 255) / 255, green: Double(h >> 8 & 255) / 255, blue: Double(h & 255) / 255) }
}
