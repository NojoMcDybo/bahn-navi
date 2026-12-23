import SwiftUI

/// Startseite: oben der gezeichnete Zug, darunter die Suche. Beim Drucken fährt die Karte aus der Kante unter dem Zug nach unten.
struct Fahren: View {
    @Environment(Lager.self) private var lager
    @Environment(\.accessibilityReduceMotion) private var ruhig
    @Environment(\.scenePhase) private var phase

    private enum Blatt: String, Identifiable { case von, nach, zeit; var id: String { rawValue } }
    /// zu: Startseite, gross: Zeichnung füllt den Bildschirm, gefaltet: Landschaft weggeklappt, frei: nur noch die 3D-Karte
    private enum Stufe { case zu, gross, gefaltet, frei }
    private struct Hilfe: Identifiable { let id = UUID(); let zug: Abschnitt; let ziel: Ort }

    @State private var blatt: Blatt?
    @State private var hilfe: Hilfe?
    @State private var bild: Zeichnung.Zug?
    @State private var einfahrt = 0.0
    @State private var gezeigt: Karte?
    @State private var gedruckt = 0.0
    @State private var hoehe: CGFloat = 0
    @State private var fertig = false
    @State private var faltet = false
    @State private var fliegt = false
    @State private var gesammelt = 0
    @State private var stufe = Stufe.zu
    @State private var welt: Netzseite?
    @State private var bereit: CGPoint?
    @State private var gemeldet = false
    @State private var schliesst = false
    @State private var versatz = CGSize.zero

    private struct Mass {
        let g: CGSize, oben, unten: CGFloat
        /// Punkte je Zeichnungseinheit, bei 393 Punkten Breite genau 1,25
        var e: CGFloat { g.width / 314.4 }
        var ruhe: CGFloat { g.height * 0.344 }
        /// So weit rückt die Landschaft beim Drucken hoch: Nur Himmel fällt weg, der Zug bleibt frei.
        var hub: CGFloat { max(0, ruhe - (oben + 88 * e)) }
        var spitze: CGFloat { g.width * 0.8 }
        let leiste: CGFloat = 60
        /// Karte und Knöpfe passen so unter den Zug, ohne dass man scrollen muss
        var karte: CGFloat { min(g.width - 104, 289) }
        /// Links die Karte, rechts daneben das Rad mit den Abfahrten
        var rand: CGFloat { max(16, (g.width - karte - 88) / 2) }
    }

    var body: some View {
        GeometryReader { aussen in
            let i = aussen.safeAreaInsets
            let m = Mass(g: CGSize(width: aussen.size.width + i.leading + i.trailing, height: aussen.size.height + i.top + i.bottom), oben: i.top, unten: i.bottom)
            let kante = (stufe == .zu ? m.ruhe - (gezeigt == nil ? 0 : m.hub) + m.leiste : m.g.height + 40)
            ZStack(alignment: .top) {
                if let welt { NetzAnsicht(seite: welt).opacity(stufe == .gefaltet || stufe == .frei ? 1 : 0).accessibilityHidden(stufe != .frei) }
                Landschaft(lage: lage(m), zug: bild, ruhe: m.ruhe, laeuft: phase == .active && !ruhig && stufe != .frei && lager.bereich == .fahren && blatt == nil && hilfe == nil)
                    .allowsHitTesting(stufe != .frei).accessibilityHidden(true)
                Text("Wohin?").font(.largeTitle.bold()).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 20).padding(.top, m.oben + 4)
                    .opacity(stufe == .zu && gezeigt == nil ? 1 : 0).accessibilityAddTraits(.isHeader)
                if stufe == .zu { bildknopf(m).padding(.top, kante - m.leiste - 100 * m.e) }
                if stufe == .gross, !schliesst { warten(m) }
                bogen(m).padding(.top, kante)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .ignoresSafeArea()
        }
        .background(Color.grund.ignoresSafeArea())
        .toolbar(stufe == .zu ? .visible : .hidden, for: .tabBar)
        .statusBarHidden(false)
        .task(id: phase) { if phase == .active { await lager.zugWaehlen() } }
        .task(id: lager.zug?.tripId) { await einfahren() }
        .task(id: lager.karte?.id) { await drucken() }
        .sheet(item: $blatt) { b in
            switch b {
            case .von: OrtWahl(titel: "Von", mitStandort: true) { lager.von = $0; lager.meldung = nil }
            case .nach: OrtWahl(titel: "Nach", mitStandort: false) { lager.nach = $0; lager.meldung = nil }
            case .zeit: ZeitWahl()
            }
        }
        .sheet(item: $hilfe) { LiveHilfe(zug: $0.zug, ziel: $0.ziel) }
        .sensoryFeedback(.impact(weight: .light, intensity: 0.6), trigger: Int(gedruckt * 9))
        .sensoryFeedback(.success, trigger: gesammelt)
    }

    // MARK: Zug und Anzeige
    private func lage(_ m: Mass) -> Lage {
        var l = Lage()
        l.e = m.e * (stufe == .zu ? 1 : 1.6)
        l.schiene = stufe == .zu ? m.ruhe - (gezeigt == nil ? 0 : m.hub) : m.g.height / 2
        l.spitze = m.spitze
        l.zugX = einfahrt * (einfahrt < 0 ? m.g.width + 60 : (bild?.laenge ?? 0) * 10 * m.e + m.g.width * 0.2) + versatz.width; // hinaus muss auch der letzte Wagen
        l.zugY = versatz.height
        l.falten = stufe == .gefaltet || stufe == .frei ? 1 : 0
        l.zugDa = stufe == .frei ? 0 : 1
        return l
    }
    /// Der alte Zug fährt nach rechts hinaus, der neue kommt von links.
    private func einfahren() async {
        guard let z = lager.zug else { return }
        let neu = Zeichnung.zug(z)
        if ruhig { bild = neu; return }
        if bild != nil {
            withAnimation(.easeIn(duration: 0.9)) { einfahrt = 1 }
            do { try await Task.sleep(for: .seconds(0.9)) } catch { einfahrt = 0; bild = neu; return }
        }
        bild = neu; einfahrt = -1
        try? await Task.sleep(for: .milliseconds(30))
        withAnimation(.easeOut(duration: 1.1)) { einfahrt = 0 }
    }
    private func bildknopf(_ m: Mass) -> some View {
        Button { Task { await oeffnen(m) } } label: {
            VStack(spacing: 0) {
                Color.clear.frame(height: 100 * m.e)
                TimelineView(.everyMinute) { _ in anzeige }.padding(.horizontal, 20).frame(height: m.leiste)
            }.contentShape(.rect)
        }
        .buttonStyle(.plain).disabled(lager.zug == nil).accessibilityHint("Zeigt den Zug in 3D")
    }
    private var anzeige: some View {
        let z = lager.zug, meiner = lager.zugKarte != nil, spaet = z?.spaetAb ?? 0
        return HStack(spacing: 16) {
            VStack(alignment: .leading, spacing: 1) {
                Text(z.map { [$0.name, $0.richtung.map { "nach \($0)" }].compactMap { $0 }.joined(separator: " ") } ?? "Suche einen Zug …").fontWeight(.semibold)
                if let z, meiner {
                    let bis = minuten(z.ab ?? jetzt, jetzt)
                    HStack(spacing: 4) {
                        Text(bis > 90 ? "Abfahrt \(tagText(z.ab ?? 0)), \(uhr(z.ab ?? 0))" : bis > 0 ? "Abfahrt in \(bis) min" : "Ankunft \(uhr(z.an ?? 0))").foregroundStyle(.white.opacity(0.7))
                        if bis > 0, spaet > 0 { Text("\(spaet) min später").foregroundStyle(Color(red: 1, green: 0.62, blue: 0.56)) } else if bis > 0, z.live == true { Text("pünktlich").foregroundStyle(.green) }
                    }.font(.footnote)
                } else if let z { Text("Gerade unterwegs, nächster Halt \(z.naechster ?? "")").font(.footnote).foregroundStyle(.white.opacity(0.7)) }
            }.lineLimit(1).minimumScaleFactor(0.8)
            Spacer(minLength: 0)
            if meiner, let g = z?.gleisAb, !g.isEmpty { VStack(spacing: 0) { Text("Gleis").font(.footnote).foregroundStyle(.white.opacity(0.7)); Text(g).font(.title3.weight(.semibold)) } }
            if z != nil { Text("3D").font(.footnote.weight(.bold)).padding(.horizontal, 10).frame(height: 28).overlay(Capsule().strokeBorder(.white.opacity(0.5))) }
        }.foregroundStyle(.white).dynamicTypeSize(...DynamicTypeSize.xLarge)
    }

    // MARK: Bogen unter dem Zug
    private func bogen(_ m: Mass) -> some View {
        ZStack(alignment: .top) {
            formular(m).opacity(gezeigt == nil ? 1 : 0).offset(y: gezeigt == nil ? 0 : 60).allowsHitTesting(gezeigt == nil).accessibilityHidden(gezeigt != nil)
            if let k = gezeigt { ausgabe(k, m) }
            Capsule().fill(gezeigt == nil ? Color(uiColor: .systemGray4) : .black).frame(height: 8).padding(.horizontal, 28).padding(.top, 10).accessibilityHidden(true)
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
                ForEach(Kern.stapel(lager.sammlung).prefix(2), id: \.karte.id) { s in
                    Button { Task { await lager.nochmal(s.karte) } } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(s.zahl == 1 ? "Zuletzt" : "Zuletzt, \(s.zahl) Fahrten").font(.footnote).foregroundStyle(.secondary)
                            Text("\(Kern.ortsname(s.karte.von.name)) nach \(Kern.ortsname(s.karte.nach.name))").fontWeight(.semibold).lineLimit(1).minimumScaleFactor(0.8)
                        }.padding(.horizontal, 20).frame(maxWidth: .infinity, minHeight: 66, alignment: .leading).contentShape(.rect)
                    }.blattKarte().accessibilityHint("Druckt die Strecke für jetzt neu")
                }
                Text("Fahrplan und Echtzeit: [Transitous und Quellen](https://transitous.org/sources/), [© OpenStreetMap](https://www.openstreetmap.org/copyright). Ohne Gewähr.")
                    .font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.center).padding(.top, 4)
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
            Fahrkarte(karte: k, breite: m.karte, gefaltet: faltet)
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { hoehe = $0 }
                .opacity(gedruckt > 0 ? 1 : 0).offset(y: -(1 - gedruckt) * max(hoehe, 300))
                .scaleEffect(fliegt ? 0.3 : 1).offset(x: fliegt ? m.g.width * 0.78 - m.rand - m.karte / 2 : 0, y: fliegt ? m.g.height * 0.55 : 0).opacity(fliegt ? 0 : 1)
                .frame(maxWidth: .infinity, alignment: .leading).padding(.leading, m.rand).padding(.bottom, 24)
        }
        .scrollDisabled(!fertig).scrollIndicators(.hidden).scrollBounceBehavior(.basedOnSize)
        .safeAreaInset(edge: .bottom, spacing: 0) { taten(lager.karte ?? k).padding(.top, 24).padding(.bottom, m.unten + 8).background { LinearGradient(stops: [.init(color: .grund.opacity(0), location: 0), .init(color: .grund, location: 0.25)], startPoint: .top, endPoint: .bottom).ignoresSafeArea() }.opacity(faltet ? 0 : 1).allowsHitTesting(!faltet) } // bleibt auch stehen, während eine andere Abfahrt gedruckt wird
        .overlay(alignment: .topTrailing) { Abfahrtsrad(start: k.id).padding(.top, 12).padding(.trailing, max(4, m.rand - 12)).opacity(faltet ? 0 : 1).allowsHitTesting(!faltet) }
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
            if let t = lager.meldung { Text(t).font(.footnote).foregroundStyle(Color.rotText) }
        }.dynamicTypeSize(...DynamicTypeSize.xLarge)
    }
    /// Zeile für Zeile, jede mit einem kleinen Ruck
    private func drucken() async {
        guard gezeigt != nil || lager.karte != nil else { return }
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
        if ruhig { gedruckt = 1; fertig = true; return }
        do {
            try await Task.sleep(for: .seconds(neu ? 0.45 : 0.06))
            for i in 1...28 where !faltet { gedruckt = Double(i) / 28; try await Task.sleep(for: .milliseconds(55)) }
        } catch { return } // eine andere Karte ist dran
        withAnimation(.easeOut(duration: 0.25)) { fertig = true }
    }
    private func sammeln(_ k: Karte) async {
        guard lager.sammeln(k) else { return }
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
            if let r = lager.zug?.richtung { Text("nach \(r)") }
            HStack { ProgressView().tint(.white); Text("Karte wird geladen") }.padding(.top, 8)
            Button("Abbrechen") { schliessen() }.buttonStyle(.plain).fontWeight(.semibold).frame(minHeight: 44).padding(.top, 8)
        }
        .foregroundStyle(.white).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 24).padding(.top, m.g.height / 2 + 40).transition(.opacity)
    }
    private func oeffnen(_ m: Mass) async {
        guard stufe == .zu, welt == nil, let z = lager.zug, let trip = z.tripId else { return }
        let je = m.e * 1.6 * 10
        var p = ["trip": trip, "bild": "1", "je": String(format: "%.2f", Double(je)), "kopf": "\(Int(m.spitze - m.g.width / 2))"]
        if let k = lager.zugKarte {
            if let ab = z.ab { p["zeit"] = "\(Int(ab))" }
            let f = k.fahrten // Umstieg nach diesem Zug, damit die Karte ihn zeigen kann
            if let i = f.firstIndex(where: { $0.tripId == trip }), i + 1 < f.count, let um = f[i + 1].tripId { p["halt"] = z.nach; p["um"] = um; p["von"] = f[i + 1].von; p["nach"] = f[i + 1].nach; p["linie"] = f[i + 1].name }
        }
        let seite = Netzseite("welt.html", p, huelle: true)
        bereit = nil; gemeldet = false
        seite.nachricht = { x in
            if x as? String == "zu" { schliessen() }
            if let d = x as? [String: Any], d["bereit"] != nil {
                if let x = d["x"] as? Double, let y = d["y"] as? Double { bereit = CGPoint(x: x, y: y) }
                gemeldet = true
            }
        }
        welt = seite
        withAnimation(ruhig ? nil : .smooth(duration: 0.9)) { stufe = .gross }
        let start = Date.now
        while !gemeldet || Date.now.timeIntervalSince(start) < (ruhig ? 0 : 1.5) {
            try? await Task.sleep(for: .milliseconds(80))
            guard welt === seite else { return }
            if Date.now.timeIntervalSince(start) > 25 { break }
        }
        let zug = bereit.map { CGSize(width: $0.x - m.spitze, height: $0.y - m.g.height / 2) } ?? .zero // genau auf den 3D-Zug legen
        withAnimation(ruhig ? nil : .easeInOut(duration: 1)) { stufe = .gefaltet; versatz = zug }
        if !ruhig { try? await Task.sleep(for: .seconds(1)) }
        guard welt === seite else { return }
        withAnimation(ruhig ? nil : .easeInOut(duration: 0.4)) { stufe = .frei }
        if !ruhig { try? await Task.sleep(for: .seconds(0.4)) }
        guard welt === seite else { return }
        seite.js("window.postMessage('los', location.origin)")
    }
    private func schliessen() {
        guard let alt = welt, !schliesst else { return }
        schliesst = true
        withAnimation(ruhig ? nil : .easeInOut(duration: 0.45)) { stufe = .gross; versatz = .zero } completion: {
            schliesst = false
            guard welt === alt else { return }
            welt = nil
            withAnimation(ruhig ? nil : .smooth(duration: 0.7)) { stufe = .zu }
        }
    }
}

/// Rad mit den Abfahrten: Was in der Mitte stehen bleibt, wird gedruckt. Am unteren Ende kommen spätere von selbst dazu.
private struct Abfahrtsrad: View {
    @Environment(Lager.self) private var lager
    @Environment(\.accessibilityReduceMotion) private var ruhig
    @State private var mitte: String?
    private static let stufe: CGFloat = 56, hoch: CGFloat = 280

    init(start: String) { _mitte = State(initialValue: start) }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) { ForEach(lager.karten) { zeile($0) } }.scrollTargetLayout()
            if lager.laedtMehr { ProgressView().frame(height: Self.stufe) }
        }
        .contentMargins(.vertical, (Self.hoch - Self.stufe) / 2, for: .scrollContent)
        .scrollTargetBehavior(.viewAligned).scrollPosition(id: $mitte, anchor: .center).scrollIndicators(.hidden)
        .onScrollPhaseChange { _, phase in
            if phase == .idle, let k = lager.karten.first(where: { $0.id == mitte }), lager.karte != nil, lager.karte?.id != k.id { lager.zeigen(k) }
        }
        .onChange(of: lager.karte?.id) { _, neu in if let neu, neu != mitte { mitte = neu } }
        .coordinateSpace(.named("rad"))
        .frame(width: 84, height: Self.hoch)
        .mask { LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.28), .init(color: .black, location: 0.72), .init(color: .clear, location: 1)], startPoint: .top, endPoint: .bottom) }
        .sensoryFeedback(.selection, trigger: mitte)
        .dynamicTypeSize(...DynamicTypeSize.large)
        .accessibilityElement(children: .contain).accessibilityLabel("Abfahrten")
    }
    private func zeile(_ x: Karte) -> some View {
        let an = x.id == mitte, still = ruhig, stufe = Self.stufe, halb = Self.hoch / 2
        return Button { withAnimation(ruhig ? nil : .smooth(duration: 0.3)) { mitte = x.id }; if lager.karte?.id != x.id { lager.zeigen(x) } } label: {
            VStack(spacing: 0) {
                HStack(alignment: .firstTextBaseline, spacing: 2) {
                    Text(uhr(x.ab)).font(.system(size: 19, weight: .semibold))
                    if x.spaetAb > 0 { Text("+\(x.spaetAb)").font(.system(size: 12, weight: .semibold)).foregroundStyle(an ? Color(uiColor: .systemBackground) : .rotText) }
                }
                Text(dauer(minuten(x.an, x.ab))).font(.system(size: 12))
            }
            .lineLimit(1).minimumScaleFactor(0.8).monospacedDigit()
            .foregroundStyle(an ? Color(uiColor: .systemBackground) : .primary)
            .frame(width: 76, height: stufe).background(an ? Color.primary : .clear, in: .rect(cornerRadius: 20)).contentShape(.rect)
        }
        .buttonStyle(.plain)
        .visualEffect { inhalt, g in
            let d = still ? 0 : max(-3, min(3, (g.frame(in: .named("rad")).midY - halb) / stufe))
            return inhalt.rotation3DEffect(.degrees(-d * 24), axis: (1, 0, 0), perspective: 0.3).scaleEffect(1 - abs(d) * 0.06).opacity(1 - max(0, abs(d) - 0.5) * 0.3)
        }
        .accessibilityLabel("Abfahrt \(uhr(x.ab))\(x.spaetAb > 0 ? ", \(x.spaetAb) Minuten verspätet" : ""), \(dauer(minuten(x.an, x.ab))), \(x.umstiege) Umstiege").accessibilityAddTraits(an ? .isSelected : [])
    }
}
