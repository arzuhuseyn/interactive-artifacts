import SwiftUI
import UniformTypeIdentifiers

@MainActor
final class Documents: ObservableObject {
    @Published var pending: SceneSnapshot?
    @Published private(set) var current: SceneSnapshot?
    @Published private(set) var loading = false
    @Published var error: ImportFailure?
    private var job: ReaderJob?

    func cancel() {
        job?.cancel()
        job = nil
        loading = false
        pending = nil
    }

    func close() {
        cancel()
        current = nil
    }

    func approve(_ snapshot: SceneSnapshot) {
        guard pending?.id == snapshot.id else { return }
        current = snapshot
        pending = nil
    }

    static func openPanel() -> NSOpenPanel {
        let panel = NSOpenPanel()
        panel.title = "Inspect an Interactive Artifact"
        panel.prompt = "Inspect"
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false
        panel.resolvesAliases = false
        panel.allowedContentTypes = [UTType(filenameExtension: "ia") ?? .data]
        panel.allowsOtherFileTypes = false
        return panel
    }

    func choose() {
        guard !loading, pending == nil else { return }
        let panel = Self.openPanel()
        panel.begin { response in
            guard response == .OK, let url = panel.url else { return }
            self.inspect(url)
        }
    }

    func inspect(_ url: URL) {
        cancel()
        let request = ReaderJob()
        job = request
        loading = true
        error = nil
        Task {
            let outcome = await Task.detached(priority: .userInitiated) { () -> Result<SceneSnapshot,ImportFailure> in
                do { return .success(try SceneReader.verify(SceneSnapshot.read(url), job: request)) }
                catch let cause as ImportFailure { return .failure(cause) }
                catch { return .failure(.file) }
            }.value
            guard job === request else { return }
            job = nil
            loading = false
            switch outcome {
            case .success(let snapshot): pending = snapshot
            case .failure(let cause): error = cause
            }
        }
    }

    static func savePanel(for snapshot: SceneSnapshot) -> NSSavePanel {
        let panel = NSSavePanel()
        panel.title = "Export original bytes"
        panel.prompt = "Export"
        panel.allowedContentTypes = [UTType(filenameExtension: "ia") ?? .data]
        panel.nameFieldStringValue = "artifact-\(snapshot.packageID.prefix(10)).ia"
        panel.allowsOtherFileTypes = false
        return panel
    }

    func exportOriginal() {
        guard let snapshot = current else { return }
        let panel = Self.savePanel(for: snapshot)
        panel.begin { response in
            guard response == .OK, let url = panel.url else { return }
            do { try snapshot.export(to: url) } catch { self.error = .save }
        }
    }
}

struct FileInfo: View {
    let snapshot: SceneSnapshot
    var showAuthor = true
    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            if let publisher = snapshot.scene.document.publisher {
                Text("Publisher key · SHA-256").font(.caption.bold())
                Text(verbatim: publisher).font(.system(.caption, design: .monospaced))
                    .textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
            } else if showAuthor {
                Label("Unverified author", systemImage: "person.crop.circle.badge.questionmark")
                    .font(.headline)
            }
            Text("\(snapshot.scene.document.profile) · \(snapshot.count) bytes")
            Text("SHA-256").font(.caption.bold()).foregroundStyle(.secondary)
            Text(verbatim: snapshot.packageID).font(.system(.caption, design: .monospaced))
                .textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct ReviewScene: View {
    let snapshot: SceneSnapshot
    let cancel: () -> Void
    let approve: (Bool, Bool) -> Void
    @State private var online = false
    @State private var remember = true
    @State private var details = false

    var body: some View {
        let web = snapshot.scene.web
        VStack(alignment: .leading, spacing: 16) {
            Label("Review artifact", systemImage: "doc.text.magnifyingglass")
                .font(.headline).foregroundStyle(Palette.mint)
            HStack(spacing: 14) {
                if let cover = ArtifactCover.galleryImage(snapshot.scene) {
                    Image(decorative: cover, scale: 2).resizable()
                        .frame(width: 128, height: 80).clipShape(RoundedRectangle(cornerRadius: 10))
                }
                Text(verbatim: snapshot.scene.document.title)
                    .font(.system(size: 25, weight: .bold)).lineLimit(2)
            }
            Label(web ? "Runs local HTML, CSS and JavaScript. External access requires your approval." :
                  "Experimental JavaScript. Each button runs code from this file in a separate process.",
                  systemImage: "lock.shield").fixedSize(horizontal: false, vertical: true)
            if let key = snapshot.scene.document.publisher {
                Label("Signed by key \(key.prefix(12))… · Verify the fingerprint in File Details", systemImage: "signature")
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                Label("Unverified author · Only open files you trust", systemImage: "person.crop.circle.badge.questionmark")
            }
            if web {
                Toggle(isOn: $remember) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Remember data on this Mac").font(.headline)
                        Text(remember ? (snapshot.scene.document.project.map { "Shared with signed updates of " + $0 } ?? "Shared by identical copies of this file") : "Private session · Saved data stays untouched")
                            .font(.caption).foregroundStyle(.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }.toggleStyle(.switch)
            }
            if snapshot.scene.document.profile == "web" {
                Toggle("Ask before connecting to websites",isOn:$online).toggleStyle(.switch)
                if online {
                    let origins = snapshot.scene.document.origins ?? []
                    Text("Saved permissions apply to this exact file when remembering data. Other sites may be requested during playback.")
                        .font(.caption).foregroundStyle(.secondary)
                    if !origins.isEmpty {
                        ScrollView { Text(verbatim:origins.joined(separator:"\n")).frame(maxWidth:.infinity,alignment:.leading) }
                            .font(.caption.monospaced()).frame(maxHeight:62)
                    }
                }
            }
            DisclosureGroup("File Details", isExpanded: $details) {
                FileInfo(snapshot: snapshot, showAuthor: false).padding(.top, 8)
            }.padding(14).background(.white.opacity(0.055), in: RoundedRectangle(cornerRadius: 14))
            HStack {
                Button("Cancel", action: cancel).keyboardShortcut(.cancelAction)
                Spacer()
                Button(web ? (remember ? "Play" : "Play Privately") : "Open interactive file") { approve(web && remember, online) }
                    .buttonStyle(PlayerButton(primary: true))
            }.padding(.top, 6)
        }.buttonStyle(PlayerButton()).padding(30).frame(width: 472)
    }
}
