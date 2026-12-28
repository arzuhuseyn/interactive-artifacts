import SwiftUI

@MainActor
final class ActionSession: ObservableObject {
    private let host = Supervisor()
    @Published private(set) var value: String
    @Published private(set) var busy = false
    @Published private(set) var failed = false

    init(initial: String) { value = initial }

    func click(_ i: Int, on page: SceneModel.Page) {
        guard !busy, page.buttons.indices.contains(i) else { return }
        busy = true
        failed = false
        let request = ScriptAction(source: page.source, value: value, buttons: page.buttons.map(\.id), click: i)
        host.script(request) { [weak self] result in
            guard let self else { return }
            self.busy = false
            if let result { self.value = result } else { self.failed = true }
        }
    }

    func stop() {
        host.stop()
        busy = false
    }
}

struct InteractivePage: View {
    let page: SceneModel.Page
    let description: String
    @StateObject private var session: ActionSession

    init(page: SceneModel.Page, document: SceneModel.Document) {
        self.page = page
        description = document.description
        _session = StateObject(wrappedValue: ActionSession(initial: document.scene.output))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Label("Isolated JavaScript", systemImage: "lock.shield")
                    .font(.caption.bold()).tracking(1).foregroundStyle(.mint)
                Text(verbatim: page.heading).font(.system(size: 38, weight: .bold))
                Text(verbatim: description).foregroundStyle(.secondary)
                Text(verbatim: session.value).font(.system(size: 64, weight: .bold, design: .rounded))
                    .monospacedDigit().minimumScaleFactor(0.35).multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity, minHeight: 128)
                    .background(.white.opacity(0.075), in: RoundedRectangle(cornerRadius: 20))
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
                    ForEach(page.buttons.indices, id: \.self) { i in
                        Button { session.click(i, on: page) } label: {
                            Text(verbatim: page.buttons[i].label).font(.headline)
                                .frame(maxWidth: .infinity, minHeight: 34)
                        }.buttonStyle(PlayerButton())
                    }
                }.disabled(session.busy)
                if session.failed {
                    Text("Action failed or exceeded its limits. The last result was kept.").foregroundStyle(.orange)
                }
            }.frame(maxWidth: 570, alignment: .leading).padding(36)
        }.onDisappear { session.stop() }
    }
}
