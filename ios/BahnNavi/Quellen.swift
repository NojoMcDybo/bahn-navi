import SwiftUI

/// Woher Daten, Karte und Farben kommen und unter welcher Lizenz, dazu die Lizenztexte der Bibliotheken aus dem Paket.
struct Quellen: View {
    @Environment(\.dismiss) private var zu
    private let bibliotheken = URL(string: "bahnnavi://app/bib/lizenzen.txt").flatMap(Netzseite.datei).flatMap { try? String(contentsOf: $0, encoding: .utf8) }
    var body: some View {
        NavigationStack {
            List {
                Section("Karte") { Text("© GeoBasis-DE / [BKG](https://www.bkg.bund.de) 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), Daten verändert. Daraus auch die Bilder hinter dem Zug.") }
                Section("Fahrten und Strecken") { Text("[Transitous](https://transitous.org/sources/), [© OpenStreetMap](https://www.openstreetmap.org/copyright), [ODbL](https://opendatacommons.org/licenses/odbl/). Auch Signale, Kilometer- und Tempotafeln. Rot und Grün sind aus der Fahrt dieses Zuges abgeleitet, nicht live.") }
                Section("Züge") {
                    Text("Baureihen je Linie: [Wikipedia](https://de.wikipedia.org/wiki/Liste_der_Intercity-Express-Linien), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.de), bearbeitet.")
                    Text("S-Bahnen: Fahrzeuge je Linie aus den [Wikipedia](https://de.wikipedia.org/wiki/Liste_der_S-Bahn-Systeme_in_Deutschland)-Artikeln der einzelnen Netze. Die Tabelle daraus steht ebenfalls unter [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.de). Farben nach Fotos nachempfunden.")
                    Text("Der echte Zug kann abweichen. Orte berechnet, ohne Gewähr.")
                }
                Section("App") { Text("Bahn-Navi ist freie Software unter der [GPL-3.0](https://www.gnu.org/licenses/gpl-3.0.html), ohne jede Gewährleistung.") }
                if let bibliotheken { Section("Bibliotheken") { Text(bibliotheken).font(.caption.monospaced()) } }
            }
            .font(.subheadline).navigationTitle("Quellen").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fertig") { zu() } } }
        }
    }
}
