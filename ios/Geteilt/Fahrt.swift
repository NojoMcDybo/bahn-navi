import ActivityKit
import SwiftUI

/// Was gerade gilt, fertig gerechnet von begleiten.js. Die Erweiterung hat keinen Rechenkern, sie zeigt nur an.
struct Lage: Codable, Hashable {
    /// gleis: einsteigen oder umsteigen, stopp: Ausfall oder verpasster Anschluss
    enum Art: String, Codable { case gleis, zug, raus, stopp, da }
    let art: Art
    /// Bis hierhin zählt die Uhr
    let bis: Double?
    let titel, zusatz, linie, richtung, bild, von, nach: String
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
extension Color {
    init(_ h: UInt32) { self.init(red: Double(h >> 16 & 255) / 255, green: Double(h >> 8 & 255) / 255, blue: Double(h & 255) / 255) }
}
