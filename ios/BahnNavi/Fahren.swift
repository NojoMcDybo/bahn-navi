import SwiftUI

/// Startseite: oben der Zug, den man wahrscheinlich als Nächstes nimmt, vor dem echten Ort (Szene), darunter die Suche. Beim Drucken fährt die Karte aus der Kante unter dem Zug nach unten.
struct Fahren: View {
    @Environment(Lager.self) private var lager
    @Environment(\.accessibilityReduceMotion) private var ruhig
    @Environment(\.scenePhase) private var phase

    private enum Blatt: String, Identifiable { case von, nach, zeit, quellen; var id: String { rawValue } }
    private struct Wer: Equatable { let zug: Abschnitt?; let karte: String? }
    private struct Hilfe: Identifiable { let id = UUID(); let zug: Abschnitt; let ziel: Ort }

    @State private var blatt: Blatt?
    @State private var hilfe: Hilfe?
    @State private var szene = Szene()
    @State private var gezeigt: Karte?
    @State private var gedruckt = 0.0
    @State private var hoehe: CGFloat = 0
    @State private var fertig = false
    @State private var faltet = false
    @State private var fliegt = false
    @State private var gesammelt = 0

    private struct Mass {
        let g: CGSize, oben, unten: CGFloat
        /// Punkte je Zeichnungseinheit, bei 393 Punkten Breite genau 1,25
        var e: CGFloat { g.width / 314.4 }
        var ruhe: CGFloat { g.height * 0.344 }
        /// So weit rückt das Bild beim Drucken hoch: Nur Himmel fällt weg, der Zug bleibt frei.
        var hub: CGFloat { max(0, ruhe - (oben + 88 * e)) }
        let leiste: CGFloat = 60
        /// Karte und Knöpfe passen so unter den Zug, ohne dass man scrollen muss
        var karte: CGFloat { min(g.width - 104, 289) }
        /// Sichtbarer Teil der Drehscheibe: Sie liegt 22 Punkte über dem Papierrand und ragt rechts aus dem Bild
        var rad: CGFloat { (g.width - karte) / 2 + 22 }
    }

    /// Der echte Ort hält an, solange ihn niemand sieht
    private var verdeckt: Bool { phase != .active || blatt != nil || hilfe != nil }

    private var buehne: some View {
        GeometryReader { aussen in
            let i = aussen.safeAreaInsets
            let m = Mass(g: CGSize(width: aussen.size.width + i.leading + i.trailing, height: aussen.size.height + i.top + i.bottom), oben: i.top, unten: i.bottom)
            let zu = szene.stufe == .zu, hub = zu && gezeigt != nil ? m.hub : 0, kante = zu ? m.ruhe - hub + m.leiste : m.g.height + 40
            ZStack(alignment: .top) {
                // Nur bis die Webansicht da ist, sie zeichnet genau dasselbe noch einmal
                ZStack(alignment: .topLeading) { Himmel(ruhe: m.ruhe, schiene: m.ruhe); Ersatzbild(eigen: lager.ersatzbild, breit: m.g.width, e: m.e, ruhe: m.ruhe) }.compositingGroup().environment(\.colorScheme, lager.nacht ? .dark : .light).offset(y: -hub).accessibilityHidden(true)
                if let seite = szene.seite {
                    NetzAnsicht(seite: seite).id(ObjectIdentifier(seite)).frame(width: m.g.width, height: m.g.height).offset(y: -hub)
                        .allowsHitTesting(szene.stufe == .frei).accessibilityHidden(szene.stufe != .frei)
                }
                Text("Wohin?").font(.largeTitle.bold()).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 20).padding(.top, m.oben + 4)
                    .opacity(zu && gezeigt == nil ? 1 : 0).allowsHitTesting(false).accessibilityHidden(!zu || gezeigt != nil).accessibilityAddTraits(.isHeader)
                // Fährt mit dem Pult hinaus und wieder hoch, hinaus wird es dabei schnell blass
                bildknopf(m).animation(zu ? nil : .easeOut(duration: 0.2)) { $0.opacity(zu ? 1 : 0) }.allowsHitTesting(zu).accessibilityHidden(!zu).padding(.top, kante - m.leiste - 100 * m.e)
                if szene.wartet { warten(m) }
                bogen(m).accessibilityHidden(!zu).padding(.top, kante)
            }
            .onChange(of: Szene.Mass(w: m.g.width, h: m.g.height, e: m.e, ruhe: m.ruhe, oben: m.oben, unten: m.unten, nacht: lager.nacht), initial: true) { szene.mass = $1 }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .ignoresSafeArea()
        }
    }
    var body: some View {
        buehne
        .background(Color.grund.ignoresSafeArea())
        .toolbar(szene.stufe == .zu ? .visible : .hidden, for: .tabBar)
        .statusBarHidden(false)
        .task(id: phase) {
            guard phase == .active else { return }
            szene.wieder() // hatte iOS die Ansicht im Hintergrund beendet, lädt sie jetzt neu
            lager.standort()
            await lager.zugWaehlen()
            while !Task.isCancelled { try? await Task.sleep(for: .seconds(20)); await lager.nachruecken() }
        }
        .onAppear {
            szene.bilderSetzen((lager.gemerkt.tag, lager.gemerkt.nacht))
            szene.neuesBild = { [lager] in lager.bildMerken($0, nacht: $1) }
            szene.reiter(true)
        }
        .onDisappear { szene.reiter(false); lager.offen = false }
        .onChange(of: verdeckt, initial: true) { szene.ruhen($1) }
        .onChange(of: szene.offen) { lager.offen = $1 }
        .onChange(of: lager.gemerkt.tag == nil && lager.gemerkt.nacht == nil) { if $1 { szene.bilderSetzen((nil, nil)) } }
        .task(id: Wer(zug: lager.zug, karte: lager.zugKarte?.id)) {
            guard let z = lager.zug else { return }
            let sparen = await Szene.sparsam()
            if !Task.isCancelled { szene.zeigen(z, lager.zugKarte, sparen: sparen) }
        }
        .task(id: lager.karte?.id) { await drucken() }
        .onChange(of: lager.aufgeschlagen) { if !$1.isEmpty { blatt = nil; hilfe = nil } } // sonst läge das offene Blatt über der Karte aus dem Widget
        .sheet(item: $blatt) { b in
            switch b {
            case .von: OrtWahl(titel: "Von", mitStandort: true) { lager.von = $0; lager.meldung = nil }
            case .nach: OrtWahl(titel: "Nach", mitStandort: false) { lager.nach = $0; lager.meldung = nil }
            case .zeit: ZeitWahl()
            case .quellen: Quellen()
            }
        }
        .sheet(item: $hilfe) { LiveHilfe(zug: $0.zug, ziel: $0.ziel, lichtOrt: lager.lichtOrt) }
        .sensoryFeedback(.impact(weight: .light, intensity: 0.6), trigger: Int(gedruckt * 9))
        .sensoryFeedback(.success, trigger: gesammelt)
    }

    // MARK: Zug und Anzeige
    private func bildknopf(_ m: Mass) -> some View {
        Button { szene.oeffnen() } label: {
            VStack(spacing: 0) {
                Color.clear.frame(height: 100 * m.e)
                TimelineView(.everyMinute) { _ in anzeige }.padding(.horizontal, 20).frame(height: m.leiste)
                    .background(alignment: .top) { Himmel.boden.frame(height: m.leiste + 40) } // reicht bis unter die runden Ecken des Pults
            }.contentShape(.rect)
        }
        .buttonStyle(Bildknopf()).disabled(lager.zug?.tripId == nil).accessibilityHint("Zeigt den Zug in 3D")
    }
    private var anzeige: some View {
        let z = lager.zug, spaet = z?.spaetAb ?? 0, leise = Color.white.opacity(0.7), von = Kern.ortsname(z?.von ?? "")
        return HStack(spacing: 16) {
            VStack(alignment: .leading, spacing: 0) {
                Text(z.map { [$0.name, nachText($0)].compactMap { $0 }.joined(separator: " ") } ?? "Suche einen Zug …").fontWeight(.semibold)
                if let z, z.tripId == nil {
                    Text("ab \(von), Abfahrt \(lager.abfahrtFehlt ? "nicht abrufbar" : "wird geladen …")").font(.footnote).foregroundStyle(leise)
                } else if let z, let ab = z.ab {
                    let bis = minuten(ab, jetzt)
                    HStack(spacing: 4) {
                        Text(zeitZeile(bis, ab, z.an, ort: lager.vermutet == nil ? "" : " ab \(von)")).foregroundStyle(leise)
                        if bis > 0, spaet > 0 { Text("\(spaet) min später").foregroundStyle(Color(red: 1, green: 0.62, blue: 0.56)) } else if bis > 0, z.live == true { Text("pünktlich").foregroundStyle(.green) }
                    }.font(.footnote)
                    if bis > 0, !szene.wo.isEmpty { Text(szene.wo).font(.footnote).foregroundStyle(leise) }
                } else if let z { Text("Gerade unterwegs, nächster Halt \(z.naechster ?? "")").font(.footnote).foregroundStyle(leise) }
            }.lineLimit(1).minimumScaleFactor(0.8)
            Spacer(minLength: 0)
            if let g = z?.gleisAb, !g.isEmpty { VStack(spacing: 0) { Text("Gleis").font(.footnote).foregroundStyle(.white.opacity(0.7)); Text(g).font(.title3.weight(.semibold)) } }
            if z?.tripId != nil { Text("3D").font(.footnote.weight(.bold)).padding(.horizontal, 10).frame(height: 28).overlay(Capsule().strokeBorder(.white.opacity(0.5))) }
        }.foregroundStyle(.white).dynamicTypeSize(...DynamicTypeSize.xLarge)
    }

    private func zeitZeile(_ bis: Int, _ ab: Double, _ an: Double?, ort: String) -> String {
        if bis > 90 { return "Abfahrt \(tagText(ab)), \(uhr(ab))" }
        if bis <= 0, let an { return "Ankunft \(uhr(an))" }
        return "Abfahrt in \(bis) min\(ort)"
    }
    /// Manche Fahrten haben in den Daten kein Ziel
    private func nachText(_ z: Abschnitt) -> String? { z.richtung.flatMap { $0.isEmpty ? nil : "nach \($0)" } }

    // MARK: Bogen unter dem Zug
    private func bogen(_ m: Mass) -> some View {
        ZStack(alignment: .top) {
            formular(m).opacity(gezeigt == nil ? 1 : 0).offset(y: gezeigt == nil ? 0 : 60).allowsHitTesting(gezeigt == nil).accessibilityHidden(gezeigt != nil)
            if let k = gezeigt { ausgabe(k, m) }
            if gezeigt != nil, !faltet { // Mitte auf Höhe des Knicks
                Abfahrtsrad(start: lager.karten.firstIndex { $0.id == lager.karte?.id } ?? 0).frame(width: m.rad)
                    .transition(Abfahrtsrad.Herein(breite: m.rad, ruhig: ruhig))
                    .frame(maxWidth: .infinity, alignment: .trailing).padding(.top, 14 + m.karte / CGFloat(2).squareRoot() - Abfahrtsrad.r)
            }
            Capsule().fill(gezeigt == nil ? Color(uiColor: .systemGray4) : .black).stroke(.gray.opacity(gezeigt == nil ? 0 : 0.27), lineWidth: 1).frame(height: 8).padding(.horizontal, 28).padding(.top, 10).accessibilityHidden(true)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Color.grund, in: .rect(topLeadingRadius: 34, topTrailingRadius: 34, style: .continuous))
    }
    private func formular(_ m: Mass) -> some View {
        ScrollView {
            VStack(spacing: 12) {
                VStack(spacing: 0) {
                    ort("Von", lager.von) { blatt = .von }
                    Divider().padding(.leading, 20).padding(.trailing, 76)
                    ort("Nach", lager.nach) { blatt = .nach }
                }
                .overlay(alignment: .trailing) {
                    Button { let a = lager.von; lager.von = lager.nach; lager.nach = a?.hier == true ? nil : a } label: { Image(systemName: "arrow.up.arrow.down").fontWeight(.semibold).frame(width: 44, height: 44).contentShape(.circle) }
                        .glas(.circle).padding(.trailing, 16).accessibilityLabel("Start und Ziel tauschen")
                }
                .blattKarte()
                Button { blatt = .zeit } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "clock").foregroundStyle(.secondary); Text(zeitText).fontWeight(.medium); Spacer()
                        Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                    }.padding(.horizontal, 20).frame(minHeight: 52).contentShape(.rect)
                }.blattKarte()
                Button { Task { await lager.suchen() } } label: { if lager.laedt { ProgressView().tint(.white).accessibilityLabel("Sucht") } else { Text("Fahrplan drucken") } }
                    .buttonStyle(Hauptknopf()).disabled(lager.laedt)
                if let t = lager.meldung { Text(t).font(.subheadline).foregroundStyle(Color.rotText).multilineTextAlignment(.center) }
                if let k = lager.begleitung.karte {
                    HStack {
                        VStack(alignment: .leading, spacing: 1) { Text("Wird begleitet").font(.footnote).foregroundStyle(.secondary); Text("\(Kern.ortsname(k.von.name)) nach \(Kern.ortsname(k.nach.name))").fontWeight(.semibold).lineLimit(1).minimumScaleFactor(0.8) }
                        Spacer()
                        Button("Beenden") { Task { await lager.begleitung.beenden() } }.fontWeight(.semibold).foregroundStyle(Color.rotText).frame(minHeight: 44).contentShape(.rect)
                    }.padding(.horizontal, 20).frame(minHeight: 66).blattKarte()
                }
                if lager.standortFragbar {
                    Button { lager.standort(fragen: true) } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "location").foregroundStyle(.secondary)
                            VStack(alignment: .leading, spacing: 1) { Text("Standort nutzen").fontWeight(.medium); Text("Dann steht oben dein nächster Zug").font(.footnote).foregroundStyle(.secondary) }
                            Spacer()
                        }.padding(.horizontal, 20).frame(minHeight: 60).contentShape(.rect)
                    }.blattKarte()
                }
                ForEach(Kern.stapel(lager.sammlung).prefix(2), id: \.karte.id) { s in
                    Button { Task { await lager.nochmal(s.karte) } } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(s.zahl == 1 ? "Zuletzt" : "Zuletzt, \(s.zahl) Fahrten").font(.footnote).foregroundStyle(.secondary)
                            Text("\(Kern.ortsname(s.karte.von.name)) nach \(Kern.ortsname(s.karte.nach.name))").fontWeight(.semibold).lineLimit(1).minimumScaleFactor(0.8)
                        }.padding(.horizontal, 20).frame(maxWidth: .infinity, minHeight: 66, alignment: .leading).contentShape(.rect)
                    }.blattKarte().accessibilityHint("Druckt die Strecke für jetzt neu")
                }
                Text("Daten: [Transitous](https://transitous.org/sources/), [© OpenStreetMap](https://www.openstreetmap.org/copyright), [© GeoBasis-DE / BKG](https://www.bkg.bund.de) (Daten verändert). Ohne Gewähr. [Alle Quellen](bahnnavi://quellen)")
                    .environment(\.openURL, OpenURLAction { u in if u.scheme == "bahnnavi" { blatt = .quellen; return .handled }; return .systemAction })
                    .font(.caption).foregroundStyle(.secondary).tint(.secondary).multilineTextAlignment(.center).padding(.top, 4)
            }
            .buttonStyle(.plain).padding(.horizontal, 16).padding(.top, 28).padding(.bottom, m.unten + 16)
        }.scrollBounceBehavior(.basedOnSize)
    }
    private func ort(_ titel: String, _ o: Ort?, _ tun: @escaping () -> Void) -> some View {
        Button(action: tun) {
            VStack(alignment: .leading, spacing: 1) {
                Text(titel).font(.footnote).foregroundStyle(.secondary)
                Text(o.map { Kern.ortsname($0.name) } ?? "Bahnhof oder Adresse").font(.title3.weight(o == nil ? .regular : .semibold)).foregroundStyle(o == nil ? .secondary : .primary).lineLimit(1)
            }.padding(.leading, 20).padding(.trailing, 76).frame(maxWidth: .infinity, minHeight: 64, alignment: .leading).contentShape(.rect)
        }
    }
    private var zeitText: String {
        let t = lager.zeit.timeIntervalSince1970 * 1000
        return (lager.zeitart == .jetzt ? "Jetzt" : "\(lager.zeitart.rawValue) \(tagText(t)), \(uhr(t))") + (lager.nurNah ? ", nur Nahverkehr" : ", alle Züge")
    }

    // MARK: Drucken und Sammeln
    private func ausgabe(_ k: Karte, _ m: Mass) -> some View {
        ScrollView {
            Fahrkarte(karte: k, breite: m.karte, gefaltet: faltet, rechts: 26)
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { hoehe = $0 }
                .opacity(gedruckt > 0 ? 1 : 0).offset(y: -(1 - gedruckt) * max(hoehe, 300))
                .scaleEffect(fliegt ? 0.3 : 1).offset(x: fliegt ? m.g.width * 0.28 : 0, y: fliegt ? m.g.height * 0.55 : 0).opacity(fliegt ? 0 : 1)
                .frame(maxWidth: .infinity).padding(.bottom, 24)
        }
        .scrollDisabled(!fertig).scrollIndicators(.hidden).scrollBounceBehavior(.basedOnSize)
        .safeAreaInset(edge: .bottom, spacing: 0) { taten(lager.karte ?? k).padding(.top, 24).padding(.bottom, m.unten + 8).background { LinearGradient(stops: [.init(color: .grund.opacity(0), location: 0), .init(color: .grund, location: 0.25)], startPoint: .top, endPoint: .bottom).ignoresSafeArea() }.opacity(faltet ? 0 : 1).allowsHitTesting(!faltet) } // bleibt auch stehen, während eine andere Abfahrt gedruckt wird
        .padding(.top, 14)
    }
    private func taten(_ k: Karte) -> some View {
        let da = lager.sammlung.contains { $0.id == k.id }
        return VStack(spacing: 8) {
            HStack(spacing: 12) {
                Button { lager.schliessen() } label: { Image(systemName: "xmark").fontWeight(.semibold).frame(width: 50, height: 50).contentShape(.circle) }.buttonStyle(.plain).glas(.circle).accessibilityLabel("Neue Suche")
                Button(da ? "Liegt bereit" : "Sammeln") { Task { await sammeln(k) } }.buttonStyle(Hauptknopf()).disabled(da).opacity(da ? 0.5 : 1)
                if let z = lager.zug, lager.zugKarte?.id == k.id { Button("Live-Hilfe") { hilfe = Hilfe(zug: z, ziel: k.nach) }.buttonStyle(Nebenknopf()) }
            }.padding(.horizontal, 16)
            if lager.begleitung.karte?.id == k.id {
                Button("Nicht mehr begleiten") { Task { await lager.begleitung.beenden() } }.buttonStyle(Nebenknopf()).padding(.horizontal, 16)
            } else if Kern.begleitbar(k) {
                Button("Begleiten") { Task { await lager.begleiten(k) } }.buttonStyle(Nebenknopf()).padding(.horizontal, 16).accessibilityHint("Zeigt die Fahrt auf dem Sperrbildschirm und meldet sich vor dem Ausstieg")
            }
            if let t = lager.meldung { Text(t).font(.footnote).foregroundStyle(Color.rotText) }
        }.dynamicTypeSize(...DynamicTypeSize.xLarge)
    }
    /// Zeile für Zeile, jede mit einem kleinen Ruck
    private func drucken() async {
        guard gezeigt != nil || lager.karte != nil else { return }
        if fertig, gezeigt == lager.karte { return } // nur vom anderen Reiter zurück
        fertig = false
        if gezeigt != nil, !fliegt {
            withAnimation(ruhig ? nil : .easeIn(duration: 0.25)) { gedruckt = 0 }
            if !ruhig { try? await Task.sleep(for: .seconds(0.27)) }
        }
        gedruckt = 0
        let weich: Animation? = ruhig ? nil : .smooth(duration: 0.6)
        guard let k = lager.karte else {
            withAnimation(weich) { gezeigt = nil }
            faltet = false; fliegt = false
            return await lager.zugWaehlen()
        }
        faltet = false; fliegt = false
        let neu = gezeigt == nil
        withAnimation(weich) { gezeigt = k }
        if lager.karten.suffix(2).contains(where: { $0.id == k.id }) { Task { await lager.spaeter() } }
        do {
            if ruhig { gedruckt = 1; fertig = true } else {
                try await Task.sleep(for: .seconds(neu ? 0.45 : 0.06))
                for i in 1...28 where !faltet { gedruckt = Double(i) / 28; try await Task.sleep(for: .milliseconds(55)) }
                withAnimation(.easeOut(duration: 0.25)) { fertig = true }
            }
            lager.gedruckt(k)
        } catch { return } // eine andere Karte ist dran
    }
    private func sammeln(_ k: Karte) async {
        guard lager.sammeln(k) else { return }
        lager.verweilen(auf: nil)
        gesammelt += 1
        withAnimation(.easeOut(duration: 0.2)) { fertig = false }
        if !ruhig {
            withAnimation(.easeIn(duration: 0.35)) { faltet = true; gedruckt = 1 }
            try? await Task.sleep(for: .seconds(0.35))
            withAnimation(.easeIn(duration: 0.45)) { fliegt = true }
            try? await Task.sleep(for: .seconds(0.45))
        }
        lager.schliessen()
    }

    // MARK: Übergang in die 3D-Karte
    private func warten(_ m: Mass) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(lager.zug?.name ?? "").font(.largeTitle.bold())
            if let t = lager.zug.flatMap(nachText) { Text(t) }
            HStack { ProgressView().tint(.white); Text("Karte wird geladen") }.padding(.top, 8)
            Button("Abbrechen") { szene.zurueck() }.buttonStyle(.plain).fontWeight(.semibold).frame(minHeight: 44).padding(.top, 8)
        }
        .foregroundStyle(.white).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 24).padding(.top, m.g.height / 2 + 40)
        .transition(ruhig ? .identity : .asymmetric(insertion: .opacity.animation(.easeIn(duration: 0.4).delay(0.95)), removal: .opacity)) // nur wer wirklich wartet, sieht den Hinweis
    }
}

/// Drehscheibe mit den Abfahrten über dem rechten Papierrand, Maße wie `#rad` in start.css. Oben drehen sich die Zeiten hinaus, unten herein.
/// Gescrollt werden unsichtbare Stufen, die Scheibe darüber dreht sich nur mit.
struct Abfahrtsrad: View {
    @Environment(Lager.self) private var lager
    @Environment(\.accessibilityReduceMotion) private var ruhig
    @State private var rolle: ScrollPosition
    /// Stellung in Stufen: 1,5 liegt zwischen der zweiten und der dritten Abfahrt
    @State private var y: Double
    /// Die nächste Stellung kommt vom Antippen, dann dreht sich die Scheibe weich dorthin
    @State private var springt = false
    nonisolated static let r = 145.0, stufe = 56.0, winkel = 28.0

    init(start: Int) { _y = State(initialValue: Double(start)); _rolle = State(initialValue: ScrollPosition(y: Double(start) * Self.stufe)) }

    nonisolated static func stelle(_ y: Double, _ anzahl: Int) -> Int { max(0, min(anzahl - 1, Int(y.rounded()))) }
    /// Die Zeit unter dem Finger. `p` zählt ab der linken oberen Ecke der Scheibe.
    nonisolated static func getippt(_ p: CGPoint, _ y: Double) -> Int { Int((y + atan2(p.y - r, r - p.x) * 180 / .pi / winkel).rounded()) }

    private var mitte: Int { Self.stelle(y, lager.karten.count) }
    private var gewaehlt: Karte? { lager.karten.indices.contains(mitte) ? lager.karten[mitte] : nil }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) { ForEach(lager.karten) { _ in Color.clear.frame(height: Self.stufe) } }.padding(.vertical, Self.r - Self.stufe / 2)
        }
        .scrollIndicators(.hidden).scrollTargetBehavior(Rasten()).scrollPosition($rolle)
        .onScrollGeometryChange(for: Double.self) { $0.contentOffset.y / Self.stufe } action: { _, neu in
            withAnimation(springt && !ruhig ? .smooth(duration: 0.35) : nil) { y = neu }
            springt = false
        }
        .onTapGesture { p in tippen(Self.getippt(p, y)) }
        .background(alignment: .leading) { Scheibe(y: y, karten: lager.karten) }
        .frame(height: 2 * Self.r)
        .onChange(of: y) { lager.verweilen(auf: gewaehlt) }
        .onChange(of: mitte) { if mitte >= lager.karten.count - 2 { Task { await lager.spaeter() } } }
        .onChange(of: lager.karte?.id) { _, neu in if let i = lager.karten.firstIndex(where: { $0.id == neu }), i != mitte { hin(i) } }
        .onChange(of: lager.offen) { _, offen in if !offen { tippen(mitte) } } // am Rad gedreht und gleich den Zug angetippt: gedruckt wird erst nach dem Rückweg
        .sensoryFeedback(.selection, trigger: mitte)
        .accessibilityElement(children: .ignore).accessibilityLabel("Abfahrten").accessibilityValue(gewaehlt.map(ansage) ?? "")
        .accessibilityHint("Druckt den Fahrplan, wenn du auf einer Zeit bleibst")
        .accessibilityAdjustableAction { hin(mitte + ($0 == .increment ? 1 : -1)) }
        .accessibilityAction { tippen(mitte) }
    }
    private func hin(_ i: Int) {
        guard lager.karten.indices.contains(i), y != Double(i) else { return }
        springt = true; rolle.scrollTo(y: Double(i) * Self.stufe)
    }
    /// Eine andere Zeit dreht sich in die Mitte, die gewählte wird sofort gedruckt
    private func tippen(_ i: Int) {
        guard i == mitte else { return hin(i) }
        if let k = gewaehlt, lager.karte != nil, lager.karte?.id != k.id { lager.zeigen(k) }
    }
    private func ansage(_ x: Karte) -> String {
        [uhr(x.ab), x.spaetAb > 0 ? "\(x.spaetAb) Minuten verspätet" : nil, dauer(minuten(x.an, x.ab)), x.umstiege == 0 ? "ohne Umstieg" : x.umstiege == 1 ? "1 Umstieg" : "\(x.umstiege) Umstiege"].compactMap { $0 }.joined(separator: ", ")
    }

    /// Hält immer genau auf einer Zeit
    private struct Rasten: ScrollTargetBehavior {
        func updateTarget(_ ziel: inout ScrollTarget, context: TargetContext) { ziel.rect.origin.y = (ziel.rect.minY / Abfahrtsrad.stufe).rounded() * Abfahrtsrad.stufe }
    }
    /// Dreht sich vom rechten Bildschirmrand herein, `breite` ist der sichtbare Teil
    struct Herein: Transition {
        let breite: CGFloat, ruhig: Bool
        func body(content: Content, phase: TransitionPhase) -> some View {
            let weg = !phase.isIdentity && !ruhig
            content.rotationEffect(.degrees(weg ? 60 : 0), anchor: UnitPoint(x: Abfahrtsrad.r / breite, y: 0.5)).offset(x: weg ? 130 : 0).opacity(phase.isIdentity ? 1 : 0)
        }
    }
}
/// Das Bild der Scheibe. Eigene Ansicht, damit SwiftUI beim Antippen jede Zwischenstellung zeichnet.
private struct Scheibe: View, Animatable {
    var y: Double
    let karten: [Karte]
    var animatableData: Double { get { y } set { y = newValue } }

    var body: some View {
        let r = Abfahrtsrad.r, winkel = Abfahrtsrad.winkel, mitte = Abfahrtsrad.stelle(y, karten.count)
        return ZStack {
            Circle().fill(Color(hell: 0xFFFFFF, dunkel: 0x2C2C2E).shadow(.drop(color: .black.opacity(0.18), radius: 14, y: 8)))
            Circle().strokeBorder(Color.primary.opacity(0.13), lineWidth: 0.5)
            Circle().inset(by: 4).stroke(Color(hell: 0xC9C9CE, dunkel: 0x48484A), style: StrokeStyle(lineWidth: 4, dash: [2, 11.3])).rotationEffect(.degrees(y * winkel))
            RoundedRectangle(cornerRadius: 15).fill(Color.primary).frame(width: 63, height: 42).padding(.leading, 8).frame(maxWidth: .infinity, alignment: .leading)
            // Nach einer Umdrehung lägen sonst zwei Zeiten übereinander
            ForEach(Array(karten.enumerated()).filter { abs(Double($0.offset) - y) < 5 }, id: \.element.id) { i, x in
                zeit(x, i == mitte).padding(.leading, 8).frame(maxWidth: .infinity, alignment: .leading).rotationEffect(.degrees((y - Double(i)) * winkel))
            }
        }
        .frame(width: 2 * r, height: 2 * r)
    }
    private func zeit(_ x: Karte, _ an: Bool) -> some View {
        VStack(spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 1) {
                Text(uhr(x.ab)).font(.system(size: 17, weight: .semibold))
                if x.spaetAb > 0 { Text("+\(x.spaetAb)").font(.system(size: 10, weight: .semibold)).foregroundStyle(an ? Color(hell: 0xFF8A80, dunkel: 0xD70015) : .rotText) }
            }.animation(.easeOut(duration: 0.15)) { $0.offset(y: an ? 0 : 7) } // nur die Lage, die Farbe wechselt sofort, sonst steht das Fenster kurz leer
            Text(dauer(minuten(x.an, x.ab))).font(.system(size: 11)).animation(.easeOut(duration: 0.15)) { $0.opacity(an ? 1 : 0) }
        }
        .lineLimit(1).minimumScaleFactor(0.7).monospacedDigit().foregroundStyle(an ? Color(uiColor: .systemBackground) : .primary)
        .padding(.horizontal, 3).frame(width: 63, height: 44)
    }
}
/// Ohne Abfahrt gibt es nichts zu öffnen, die Zeile darüber bleibt trotzdem gut lesbar.
private struct Bildknopf: ButtonStyle { func makeBody(configuration: Configuration) -> some View { configuration.label.opacity(configuration.isPressed ? 0.75 : 1) } }
