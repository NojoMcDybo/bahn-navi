import ActivityKit
import SwiftUI
import WidgetKit

/// Die Erweiterung der App. Weitere Widgets kommen einfach mit in dieses Bündel.
@main struct BahnNaviWidgets: WidgetBundle {
    var body: some Widget { LiveFahrt() }
}
struct LiveFahrt: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: Fahrt.self) { c in
            LiveKarte(stand: c.state, veraltet: c.isStale).activityBackgroundTint(.white).activitySystemActionForegroundColor(.black)
        } dynamicIsland: { c in
            let l = c.state.jetzt(veraltet: c.isStale)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.bottom) { LiveInsel(stand: c.state, veraltet: c.isStale) }
            } compactLeading: { LiveLinks(l: l) } compactTrailing: { LiveMinuten(l: l) } minimal: { LiveMinuten(l: l, winzig: true) }
                .contentMargins(.horizontal, 0, for: .expanded)
        }
    }
}
