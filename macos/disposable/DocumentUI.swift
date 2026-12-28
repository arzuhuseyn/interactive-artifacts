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
    let approve: (Bool, PlaybackAccess) -> Void
    @State private var choices = PlaybackAccess()
    @State private var requested = Set<String>()
    @State private var remember = true
    @State private var details = false

    private var doc: SceneModel.Document { snapshot.scene.document }
    private var native: [String] { PlaybackAccess.native(doc) }
    private var saved: [String] {
        let defaults = UserDefaults.standard
        let origins = defaults.stringArray(forKey:"ia.origins." + snapshot.packageID) ?? []
        let videos = defaults.stringArray(forKey:"ia.videos." + snapshot.packageID) ?? []
        return origins.map { $0.replacingOccurrences(of:"origin.data ",with:"Data · ").replacingOccurrences(of:"origin.code ",with:"Code · ") } + videos
    }
    private func selection(_ key:String, in values:Binding<Set<String>>) -> Binding<Bool> {
        Binding(get:{ values.wrappedValue.contains(key) },set:{ value in
            if value { values.wrappedValue.insert(key) } else { values.wrappedValue.remove(key) }
        })
    }

    @ViewBuilder private var websites: some View {
        let origins = doc.origins ?? []
        Divider()
        Label("Website access",systemImage:"globe").font(.headline)
        if origins.isEmpty {
            Text("No sites listed. The page may build addresses while running.").font(.callout)
        } else {
            Text("Choose what to allow this time. Sites can receive your IP and artifact data. Remote scripts can read or change the page.")
                .font(.callout).fixedSize(horizontal:false,vertical:true)
            ForEach(origins,id: \.self) { origin in
                VStack(alignment:.leading,spacing:8) {
                    Text(verbatim:origin).font(.system(.body,design:.monospaced)).textSelection(.enabled)
                        .fixedSize(horizontal:false,vertical:true)
                    HStack(spacing:18) {
                        Toggle(origin.hasPrefix("wss:") ? "WebSocket" : "Data and media",
                               isOn:selection("origin.data " + origin,in:$choices.sites))
                        if origin.hasPrefix("https:") {
                            Toggle("Scripts, styles and frames",isOn:selection("origin.code " + origin,in:$choices.sites))
                        }
                    }
                }.frame(maxWidth:.infinity,alignment:.leading).padding(12)
                    .background(.white.opacity(0.06),in:RoundedRectangle(cornerRadius:12))
            }
        }
        Toggle("Ask during playback for other website access",isOn:$choices.askOthers)
        Text("Unselected connections are blocked unless you enable prompts or use saved approvals.")
            .font(.caption).foregroundStyle(.secondary).fixedSize(horizontal:false,vertical:true)
    }

    @ViewBuilder private var privileges: some View {
        if remember && !saved.isEmpty {
            Toggle("Use saved approvals for this file",isOn:$choices.useSaved)
            ForEach(saved,id: \.self) { grant in
                Text(verbatim:grant).font(.caption.monospaced()).fixedSize(horizontal:false,vertical:true)
            }
        }
        if !native.isEmpty {
            Divider()
            Label("Requests found in this file",systemImage:"hand.raised").font(.headline)
            Text("Select which requests to see. You'll confirm the action when used. Unchecked requests are blocked.")
                .font(.callout).fixedSize(horizontal:false,vertical:true)
            ForEach(native,id: \.self) { key in
                Toggle(AccessRequest.labels[key] ?? key,isOn:selection(key,in:$requested))
                    .disabled(!remember && key.hasPrefix("storage."))
            }
        }
        if doc.accessHints?.contains("media.live") == true {
            Text("Live camera and microphone streams are unavailable.").font(.callout)
        }
        if doc.profile == "web" { websites }
        if native.isEmpty && (doc.origins ?? []).isEmpty {
            Text("No additional permissions detected.").foregroundStyle(.secondary)
        }
        Text("Code can make other requests at runtime. New device and file actions always need your approval.")
            .font(.caption).foregroundStyle(.secondary).fixedSize(horizontal:false,vertical:true)
    }

    var body: some View {
        let web = snapshot.scene.web
        VStack(alignment:.leading,spacing:14) {
            Label(web ? "Review permissions" : "Review artifact",systemImage:"lock.shield")
                .font(.headline).foregroundStyle(Palette.mint)
            HStack(spacing:14) {
                if let cover = ArtifactCover.galleryImage(snapshot.scene) {
                    Image(decorative:cover,scale:2).resizable().frame(width:96,height:60).clipShape(RoundedRectangle(cornerRadius:9))
                }
                VStack(alignment:.leading,spacing:5) {
                    Text(verbatim:doc.title).font(.title2.bold()).lineLimit(2)
                    Text(doc.publisher.map { "Signed by key " + $0.prefix(12) + "… · Verify in File Details" } ?? "Unverified author · Only open files you trust")
                        .font(.callout).foregroundStyle(.secondary)
                }
            }
            Divider()
            ScrollView {
                VStack(alignment:.leading,spacing:12) {
                    if web {
                        Toggle("Remember data on this Mac",isOn:$remember).font(.headline)
                        Text(remember ? (doc.project.map { "Shared with signed updates of " + $0 } ?? "Identical copies can read saved progress.") : "Private session · Saved data and approvals stay untouched")
                            .font(.caption).foregroundStyle(.secondary)
                        privileges
                    } else {
                        Text("Each button runs JavaScript in a separate process. No website or device access.")
                    }
                    DisclosureGroup("File Details",isExpanded:$details) {
                        FileInfo(snapshot:snapshot,showAuthor:false).padding(.top,8)
                    }.padding(12).background(.white.opacity(0.055),in:RoundedRectangle(cornerRadius:12))
                }.toggleStyle(.checkbox).frame(maxWidth:.infinity,alignment:.leading).padding(.trailing,10)
            }.frame(height:web ? 320 : 155)
            Divider()
            HStack {
                Button("Cancel",action:cancel).keyboardShortcut(.cancelAction)
                Spacer()
                Button(web ? "Play with these choices" : "Open interactive file") {
                    var policy = choices
                    policy.blocked = Set(native).subtracting(requested)
                    approve(web && remember,policy.forSession(snapshot,remember:remember))
                }.buttonStyle(PlayerButton(primary:true))
            }
        }.buttonStyle(PlayerButton()).padding(24).frame(width:510)
    }
}
