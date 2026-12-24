import SwiftUI

struct SammlungSeite: View {
    @Environment(Lager.self) private var lager
    @State private var alle = false
    var body: some View {
        @Bindable var lager = lager
        NavigationStack(path: $lager.aufgeschlagen) {
            ScrollView {
                if !lager.sammlung.isEmpty {
                    VStack(alignment: .leading, spacing: 16) {
                        Text(zusammen).foregroundStyle(.secondary)
                        Picker("Ansicht", selection: $alle) { Text("Strecken").tag(false); Text("Alle Fahrten").tag(true) }.pickerStyle(.segmented)
                        LazyVGrid(columns: [GridItem(spacing: 12), GridItem()], spacing: 12) {
                            if alle {
                                ForEach(lager.sammlung.sorted { $0.ab > $1.ab }) { k in NavigationLink(value: k) { Abriss(karte: k, oben: zustand(k), rechts: tagText(k.ab)) } }
                            } else {
                                ForEach(Kern.stapel(lager.sammlung), id: \.karte.id) { s in
                                    Button { Task { await lager.nochmal(s.karte) } } label: { Abriss(karte: s.karte, oben: s.zahl == 1 ? "1 Fahrt" : "\(s.zahl) Fahrten", rechts: "") }
                                        .accessibilityHint("Druckt die Strecke für jetzt neu")
                                }
                            }
                        }.buttonStyle(.plain)
                        if !alle { Text("Ein Tipp druckt die Strecke für jetzt neu.").font(.footnote).foregroundStyle(.secondary) }
                        vergessen
                    }.padding(16)
                } else {
                    ContentUnavailableView("Noch keine Fahrpläne", systemImage: "ticket", description: Text("Druck einen Fahrplan und tipp auf „Sammeln“, dann liegt er hier.")).padding(.top, 80)
                    vergessen.padding(16).padding(.top, 48)
                }
            }
            .background(Color.grund)
            .navigationTitle("Sammlung").navigationDestination(for: Karte.self) { AlteKarte(karte: $0) }
        }
    }
    /// Was sich die App für den nächsten Zug merkt, lässt sich hier löschen
    @ViewBuilder private var vergessen: some View {
        if !lager.gemerkt.verlauf.isEmpty || lager.gemerkt.ort != nil {
            VStack(alignment: .leading, spacing: 0) {
                Text("Gedruckte Strecken und den letzten Standort merkt sich die App nur auf diesem iPhone, damit oben dein nächster Zug steht.").foregroundStyle(.secondary)
                Button("Vergessen") { lager.vergessen() }.fontWeight(.semibold).foregroundStyle(Color.rotText).frame(minHeight: 44).contentShape(.rect)
            }.font(.footnote).multilineTextAlignment(.leading)
        }
    }
    private func zustand(_ k: Karte) -> String { ["geplant": "Geplant", "unterwegs": "Unterwegs"][Kern.zustand(k)] ?? "Gefahren" }
    private var zusammen: String {
        let s = Kern.summe(lager.sammlung), offen = lager.sammlung.count - s.fahrten
        return [s.fahrten > 0 ? "\(s.fahrten) \(s.fahrten == 1 ? "Fahrt" : "Fahrten"), \(s.km) km, \(dauer(s.min))" : nil, offen > 0 ? "\(offen) geplant" : nil].compactMap { $0 }.joined(separator: ", ")
    }
}
/// Gefaltete Karte: genau ein halbes Blatt, also wieder 1 zu √2
struct Abriss: View {
    let karte: Karte, oben: String, rechts: String
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack { Text(oben).foregroundStyle(Color.rotText).fontWeight(.semibold); Spacer(); Text(rechts).foregroundStyle(.secondary) }.font(.caption).lineLimit(1).minimumScaleFactor(0.8)
            Text(Kern.ortsname(karte.von.name)).font(.headline).padding(.top, 2)
            Text(Kern.ortsname(karte.nach.name)).font(.headline)
            Spacer(minLength: 4)
            Strichcode(striche: karte.striche).frame(height: 18).padding(.horizontal, 6).padding(.vertical, 4).background(.white, in: .rect(cornerRadius: 6)).padding(.horizontal, -6)
        }
        .lineLimit(1).minimumScaleFactor(0.8).padding(14).aspectRatio(CGFloat(2).squareRoot(), contentMode: .fit).blattKarte(18).contentShape(.rect(cornerRadius: 18))
        .accessibilityElement(children: .ignore).accessibilityLabel("\(Kern.ortsname(karte.von.name)) nach \(Kern.ortsname(karte.nach.name)), \(oben) \(rechts)").accessibilityAddTraits(.isButton)
    }
}
struct AlteKarte: View {
    let karte: Karte
    @Environment(Lager.self) private var lager
    @Environment(\.dismiss) private var zu
    @State private var fragen = false
    var body: some View {
        ScrollView {
            VStack(spacing: 24) {
                Fahrkarte(karte: karte, breite: 313)
                Button("Nochmal drucken") { Task { await lager.nochmal(karte) } }.buttonStyle(Hauptknopf()).frame(width: 313)
            }.frame(maxWidth: .infinity).padding(.vertical, 24)
        }
        .background(Color.grund).navigationTitle(tagText(karte.ab)).navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem { Button("Löschen", systemImage: "trash") { fragen = true } } }
        .confirmationDialog("Diesen Fahrplan aus der Sammlung löschen?", isPresented: $fragen, titleVisibility: .visible) { Button("Löschen", role: .destructive) { if lager.loeschen(karte) { zu() } } }
    }
}
