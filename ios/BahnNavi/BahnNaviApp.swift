import SwiftUI

@main struct BahnNaviApp: App {
    @State private var lager = Lager()
    var body: some Scene { WindowGroup { Schale().environment(lager).tint(.rotText) } }
}

struct Schale: View {
    @Environment(Lager.self) private var lager
    @Environment(\.scenePhase) private var phase
    var body: some View {
        @Bindable var lager = lager
        TabView(selection: $lager.bereich) {
            Tab("Fahren", systemImage: "point.topleft.down.to.point.bottomright.curvepath", value: Bereich.fahren) { Fahren() }
            Tab("Karte", systemImage: "map", value: Bereich.karte) { KartenSeite() }
            Tab("Sammlung", systemImage: "ticket", value: Bereich.sammlung) { SammlungSeite() }
        }
        .sensoryFeedback(.selection, trigger: lager.bereich)
        .preferredColorScheme(lager.nacht ? .dark : .light)
        .task(id: phase) { while phase == .active, !Task.isCancelled { lager.lichtPruefen(); try? await Task.sleep(for: .seconds(30)) } }
        .task(id: phase) { while phase == .active, !Task.isCancelled { await lager.begleitung.nachsehen(); try? await Task.sleep(for: .seconds(20)) } }
        .onOpenURL { lager.aufschlagen($0) }
        .onChange(of: lager.geteilt, initial: true) { if !Beispiel.frisch { Gruppe.teilen($1) } }
    }
}

// MARK: Farben und Formen
extension Color {
    init(hell: UInt32, dunkel: UInt32) {
        self.init(uiColor: UIColor { t in
            let h = t.userInterfaceStyle == .dark ? dunkel : hell
            return UIColor(red: CGFloat(h >> 16 & 255) / 255, green: CGFloat(h >> 8 & 255) / 255, blue: CGFloat(h & 255) / 255, alpha: 1)
        })
    }
    /// Fläche mit weißer Schrift, 5,4 : 1
    static let rot = Color(hell: 0xD70015, dunkel: 0xD70015)
    /// Rote Schrift, im Dunkeln heller, damit sie lesbar bleibt
    static let rotText = Color(hell: 0xD70015, dunkel: 0xFF6961)
    static let grund = Color(uiColor: .systemGroupedBackground)
    static let blatt = Color(uiColor: .secondarySystemGroupedBackground)
}
extension View {
    func blattKarte(_ rund: CGFloat = 26) -> some View { background(Color.blatt, in: .rect(cornerRadius: rund)).shadow(color: .black.opacity(0.05), radius: 9, y: 4) }
    /// Liquid Glass ab iOS 26, davor Material
    @ViewBuilder func glas(_ form: some Shape) -> some View {
        if #available(iOS 26.0, *) { glassEffect(.regular.interactive(), in: form) } else { background(.regularMaterial, in: form).shadow(color: .black.opacity(0.12), radius: 6, y: 2) }
    }
}
struct Hauptknopf: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.fontWeight(.semibold).foregroundStyle(.white).frame(maxWidth: .infinity, minHeight: 54).background(Color.rot, in: .capsule)
            .scaleEffect(configuration.isPressed ? 0.97 : 1).animation(.snappy(duration: 0.2), value: configuration.isPressed)
    }
}
struct Nebenknopf: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.fontWeight(.semibold).foregroundStyle(.primary).frame(maxWidth: .infinity, minHeight: 50).contentShape(.capsule).glas(.capsule)
    }
}
