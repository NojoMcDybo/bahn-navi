import SwiftUI

/// Start oder Ziel suchen
struct OrtWahl: View {
    let titel: String, mitStandort: Bool
    let waehlen: (Ort) -> Void
    @Environment(Lager.self) private var lager
    @Environment(\.dismiss) private var zu
    @State private var text = ""
    @State private var offen = true
    @State private var treffer: [Treffer] = []
    @State private var hinweis: String?
    @State private var ortet = false

    var body: some View {
        NavigationStack {
            List {
                if text.isEmpty {
                    if mitStandort {
                        Button { orten() } label: { Label(ortet ? "Wird gesucht …" : "Mein Standort", systemImage: "location.fill") }.disabled(ortet)
                    }
                    if !bekannt.isEmpty { Section("Aus deiner Sammlung") { ForEach(bekannt, id: \.id) { o in Button(Kern.ortsname(o.name)) { nehmen(o) } } } }
                } else {
                    ForEach(treffer, id: \.self) { t in
                        Button { nehmen(t.ort) } label: { LabeledContent(t.ort.name, value: t.neben) }
                    }
                }
                if let hinweis { Text(hinweis).foregroundStyle(.secondary) }
            }
            .foregroundStyle(.primary)
            .searchable(text: $text, isPresented: $offen, placement: .navigationBarDrawer(displayMode: .always), prompt: "Bahnhof, Haltestelle, Adresse")
            .autocorrectionDisabled()
            .navigationTitle(titel).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { zu() } } }
            .task(id: text) { await suchen() }
            .onSubmit(of: .search) { if let t = treffer.first { nehmen(t.ort) } }
        }
    }
    private var bekannt: [Ort] {
        var gesehen = Set<String>()
        return Array(Kern.stapel(lager.sammlung).flatMap { [$0.karte.von, $0.karte.nach] }.filter { gesehen.insert(Kern.ortsname($0.name)).inserted }.prefix(6))
    }
    private func nehmen(_ o: Ort) { waehlen(o); zu() }
    private func suchen() async {
        let t = text.trimmingCharacters(in: .whitespaces); hinweis = nil
        guard t.count >= 3 else { treffer = []; return }
        do {
            try await Task.sleep(for: .milliseconds(300))
            let roh = try await Dienst.hole("v1/geocode", ["text": t, "language": "de"])
            try Task.checkCancellation()
            treffer = try Kern.ruf("treffer", roh)
            if treffer.isEmpty { hinweis = "Nichts gefunden." }
        } catch { if !Task.isCancelled { hinweis = error.localizedDescription } }
    }
    private func orten() {
        ortet = true; hinweis = nil
        Task { do { nehmen(try await Dienst.standort()) } catch { hinweis = error.localizedDescription }; ortet = false }
    }
}

struct ZeitWahl: View {
    @Environment(Lager.self) private var lager
    @Environment(\.dismiss) private var zu
    var body: some View {
        @Bindable var lager = lager
        NavigationStack {
            Form {
                Picker("Zeit", selection: $lager.zeitart) { ForEach(Zeitart.allCases, id: \.self) { Text($0.rawValue) } }.pickerStyle(.segmented).listRowBackground(Color.clear).listRowInsets(EdgeInsets())
                if lager.zeitart != .jetzt { DatePicker(lager.zeitart == .ab ? "Abfahrt ab" : "Ankunft bis", selection: $lager.zeit).environment(\.locale, Locale(identifier: "de_DE")) }
                Section { Toggle("Nur Nahverkehr", isOn: $lager.nurNah).tint(.rot) } footer: { Text("Alles, was mit dem Deutschlandticket fährt, ohne ICE und IC.") }
            }
            .navigationTitle("Wann und womit?").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fertig") { zu() } } }
        }
        .presentationDetents([.medium])
        .onChange(of: lager.zeitart) { alt, _ in if alt == .jetzt { lager.zeit = .now } }
    }
}
