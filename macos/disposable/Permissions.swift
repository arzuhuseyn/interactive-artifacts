import SwiftUI
import UniformTypeIdentifiers

// The Player owns this state. Packages can suggest permissions, never set them.
struct PlaybackAccess {
    var sites = Set<String>()
    var askOthers = false
    var useSaved = false
    var blocked = Set<String>()
    var online: Bool { askOthers || !sites.isEmpty }

    static func native(_ document: SceneModel.Document) -> [String] {
        (document.accessHints ?? []).filter {
            AccessRequest.labels[$0] != nil && !$0.hasPrefix("origin.") &&
            (document.profile == "web" || !["file.pick","file.download"].contains($0))
        }
    }

    func forSession(_ snapshot: SceneSnapshot, remember: Bool) -> Self {
        var result = self
        let origins = snapshot.scene.document.origins ?? []
        let declared = Set(origins.flatMap { origin in
            origin.hasPrefix("https://") ? ["origin.data " + origin, "origin.code " + origin] : ["origin.data " + origin]
        })
        result.sites.formIntersection(declared)
        result.useSaved = remember && useSaved
        if result.useSaved {
            result.sites.formUnion(UserDefaults.standard.stringArray(forKey:"ia.origins." + snapshot.packageID) ?? [])
        }
        return result
    }
}

struct AccessRequest: Identifiable {
    static let labels = [
        "origin.code":"Load external code, styles or frames for this session",
        "origin.data":"Exchange data with this site for this session",
        "storage.read":"Read data saved by this version",
        "storage.write":"Save data on this Mac",
        "file.pick":"Read a file you select (up to 1 MiB)",
        "file.download":"Save a new file from this page",
        "file.open":"Read one text file you choose",
        "file.save":"Create a new text file you choose",
        "clipboard.read":"Read text from your clipboard",
        "clipboard.write":"Replace your clipboard with text",
        "camera.photo":"Take one low-resolution photo",
        "microphone.clip":"Record two seconds of audio",
        "video.embed":"Load an external video",
        "network.get":"Send this HTTPS request and read the reply"
    ]
    let id, operation, value: String
    var download: (String,Data)? {
        guard operation == "file.download", let sep = value.firstIndex(of:":") else { return nil }
        let ext = String(value[..<sep])
        guard ["txt","json","csv","png","jpg","webp","pdf"].contains(ext),
              let data = Data(base64Encoded:String(value[value.index(after:sep)...])), data.count <= 1048576 else { return nil }
        return (ext,data)
    }
    var isOrigin: Bool { operation.hasPrefix("origin.") }
    var key: String { operation + " " + value }
    var label: String { Self.labels[operation] ?? "" }

    init?(_ message: [String:Any]) {
        guard let id = message["token"] as? String, UUID(uuidString:id) != nil,
              let operation = message["operation"] as? String, Self.labels[operation] != nil,
              let value = message["value"] as? String, value.utf8.count <= (operation == "file.download" ? 1398200 : 8192) else { return nil }
        self.id = id
        self.operation = operation
        self.value = value
    }
}

extension Playback {
    var originKey: String { "ia.origins." + digest }
    func forgetOrigins() {
        originGrants.removeAll()
        access.sites.removeAll()
        UserDefaults.standard.removeObject(forKey:originKey)
    }
    func rememberOrigin(_ item: AccessRequest) {
        guard item.isOrigin, request?.id == item.id, online, remembersData, originGrants.count < 64 else { return }
        originGrants.insert(item.key)
        access.sites.insert(item.key)
        UserDefaults.standard.set(Array(originGrants),forKey:originKey)
        finishAccess(item,"")
    }
    var stateKey: String { "ia.state." + digest }
    var videoKey: String { "ia.videos." + digest }
    func forgetVideos() {
        videoGrants.removeAll()
        UserDefaults.standard.removeObject(forKey:videoKey)
    }
    func clearData() {
        forgetOrigins()
        forgetVideos()
        UserDefaults.standard.removeObject(forKey:stateKey)
    }
    static func closeVideo(_ panel: NSRunningApplication?) {
        guard let panel else { return }
        // A sandboxed app cannot terminate another process directly. A late
        // launch may still be installing its notification observer.
        Task { @MainActor in
            let name = Notification.Name("local.ia.video.stop." + String(panel.processIdentifier))
            for _ in 0..<20 {
                if panel.isTerminated { return }
                DistributedNotificationCenter.default().postNotificationName(name,object:nil,userInfo:nil,deliverImmediately:true)
                try? await Task.sleep(nanoseconds:150_000_000)
            }
        }
    }
    func showVideo(_ item: AccessRequest, remember: Bool) {
        guard request?.id == item.id, !processing, item.operation == "video.embed",
              let target = VideoTarget(item.value) else { return }
        processing = true
        let config = NSWorkspace.OpenConfiguration()
        config.createsNewApplicationInstance = true
        let input = URL(string:"ia-player-video://panel/" + target.url)!
        let helper = Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers/IA Video.app")
        LSRegisterURL(helper as CFURL,true)
        NSWorkspace.shared.open([input],withApplicationAt:helper,configuration:config) { [weak self] app,_ in
            Task { @MainActor in
                guard let self, self.request?.id == item.id else { Self.closeVideo(app); return }
                if let app {
                    Self.closeVideo(self.videoPanel)
                    self.videoPanel = app
                    if remember && self.remembersData && self.videoGrants.count < 32 {
                        self.videoGrants.insert(target.url)
                        UserDefaults.standard.set(Array(self.videoGrants),forKey:self.videoKey)
                    }
                }
                self.finishAccess(item,app == nil ? nil : "")
            }
        }
    }
    func cancelAccess() {
        accessChannel?.invalidate()
        accessChannel = nil
        request = nil
        processing = false
    }
    func receiveAccess(_ message: [String:Any]) {
        if message["type"] as? String == "cancel" {
            if let request, message["token"] as? String == request.id { cancelAccess() }
            return
        }
        guard !digest.isEmpty, let item = AccessRequest(message) else { return }
        guard request == nil else {
            send(["type":"permissionResult","token":item.id,"ok":false,"value":""])
            return
        }
        request = item
        if item.isOrigin {
            guard online, item.value.utf8.count <= 267,
                  item.value.range(of:"^(https|wss)://[a-z0-9.-]+[.][a-z][a-z0-9-]*(:[0-9]{1,5})?$",options:.regularExpression) != nil
            else { finishAccess(item,nil); return }
            if access.sites.contains(item.key) { finishAccess(item,"") }
            else if !access.askOthers { finishAccess(item,nil) }
            return
        }
        if (!remembersData && item.operation.hasPrefix("storage.")) || blocked.contains(item.operation) ||
            (item.operation == "file.download" && item.download == nil) ||
            (item.operation == "network.get" && AccessURL.parse(item.value) == nil) ||
            (item.operation == "video.embed" && VideoTarget(item.value) == nil) { finishAccess(item,nil); return }
        if item.operation == "video.embed", access.useSaved, remembersData, videoGrants.contains(item.value) {
            showVideo(item,remember:false)
        }
    }
    func finishAccess(_ item: AccessRequest, _ result: String?) {
        guard request?.id == item.id else { return }
        cancelAccess()
        send(["type":"permissionResult","token":item.id,"ok":result != nil,"value":result ?? ""])
    }
    func approve(_ item: AccessRequest) {
        guard request?.id == item.id, !processing else { return }
        if item.isOrigin { finishAccess(item,""); return }
        if item.operation == "video.embed" { showVideo(item,remember:false); return }
        processing = true
        let value = item.value
        var result: String?
        switch item.operation {
        case "storage.read": result = UserDefaults.standard.string(forKey:stateKey) ?? ""
        case "storage.write":
            UserDefaults.standard.set(value,forKey:stateKey)
            result = ""
        case "clipboard.read":
            if let text = NSPasteboard.general.string(forType:.string), text.utf8.count <= 32768 { result = text }
        case "clipboard.write":
            NSPasteboard.general.clearContents()
            if NSPasteboard.general.setString(value,forType:.string) { result = "" }
        case "file.pick":
            let panel = NSOpenPanel()
            panel.resolvesAliases = false
            if panel.runModal() == .OK, request?.id == item.id, let url = panel.url,
               (try? url.resourceValues(forKeys:[.volumeIsLocalKey]).volumeIsLocal) == true {
                let fd = open(url.path,O_RDONLY | O_NONBLOCK | O_NOFOLLOW)
                if fd >= 0 {
                    let file = FileHandle(fileDescriptor:fd,closeOnDealloc:true)
                    var info = stat()
                    if fstat(fd,&info) == 0, info.st_mode & S_IFMT == S_IFREG, info.st_size <= 1048576,
                       let bytes = try? file.read(upToCount:1048577) ?? Data(), bytes.count == info.st_size {
                        let record = ["name":url.lastPathComponent,"data":bytes.base64EncodedString(),
                                      "type":UTType(filenameExtension:url.pathExtension)?.preferredMIMEType ?? "application/octet-stream"]
                        if let json = try? JSONSerialization.data(withJSONObject:record,options:.withoutEscapingSlashes) {
                            result = String(data:json,encoding:.utf8)
                        }
                    }
                }
            }
        case "file.download":
            if let (ext,data) = item.download, let type = UTType(filenameExtension:ext) {
                let panel = NSSavePanel()
                panel.allowedContentTypes = [type]
                panel.nameFieldStringValue = "Export." + ext
                if panel.runModal() == .OK, request?.id == item.id, let url = panel.url,
                   url.pathExtension.lowercased() == ext,
                   (try? url.deletingLastPathComponent().resourceValues(forKeys:[.volumeIsLocalKey]).volumeIsLocal) == true {
                    do { try data.write(to:url,options:.withoutOverwriting); result = "" } catch {}
                }
            }
        case "file.open":
            let panel = NSOpenPanel()
            panel.allowedContentTypes = [.plainText]
            panel.resolvesAliases = false
            if panel.runModal() == .OK, request?.id == item.id, let url = panel.url,
               (try? url.resourceValues(forKeys:[.volumeIsLocalKey]).volumeIsLocal) == true {
                let fd = open(url.path,O_RDONLY | O_NONBLOCK | O_NOFOLLOW)
                if fd >= 0 {
                    let file = FileHandle(fileDescriptor:fd,closeOnDealloc:true)
                    var info = stat()
                    if fstat(fd,&info) == 0, info.st_mode & S_IFMT == S_IFREG,
                       info.st_size <= 32768, let bytes = try? file.read(upToCount:32769),
                       bytes.count <= 32768 { result = String(data:bytes,encoding:.utf8) }
                    else if info.st_mode & S_IFMT == S_IFREG && info.st_size == 0 { result = "" }
                }
            }
        case "file.save":
            let panel = NSSavePanel()
            panel.allowedContentTypes = [.plainText]
            panel.nameFieldStringValue = "Export.txt"
            if panel.runModal() == .OK, request?.id == item.id, let url = panel.url,
               url.pathExtension.lowercased() == "txt",
               (try? url.deletingLastPathComponent().resourceValues(forKeys:[.volumeIsLocalKey]).volumeIsLocal) == true {
                do { try Data(value.utf8).write(to:url,options:.withoutOverwriting); result = "" } catch {}
            }
        case "camera.photo", "microphone.clip", "network.get":
            brokerSucceeded = nil
            Task { await runHelper(item) }
            return
        default: break
        }
        finishAccess(item,result)
    }

    private func runHelper(_ item: AccessRequest) async {
        guard request?.id == item.id else { return }
        let channel = NSXPCConnection(serviceName:"local.ia.player.access")
        accessChannel = channel
        channel.remoteObjectInterface = NSXPCInterface(with:AccessProtocol.self)
        channel.resume()
        let proxy = channel.remoteObjectProxyWithErrorHandler { [weak self] _ in
            Task { @MainActor in self?.finishAccess(item,nil) }
        } as? AccessProtocol
        proxy?.perform(item.operation,value:item.value) { [weak self] value in
            Task { @MainActor in
                guard let self, self.request?.id == item.id else { return }
                self.brokerSucceeded = value != nil
                self.finishAccess(item,value)
            }
        }
        try? await Task.sleep(nanoseconds:item.operation == "network.get" ? 15_000_000_000 : 45_000_000_000)
        finishAccess(item,nil)
    }
}

struct AccessControls: View {
    @ObservedObject var playback: Playback
    @Binding var managing: Bool
    let web: Bool
    let restart: (Bool) -> Void
    let reset: () -> Void
    @State private var confirmingReset = false
    var body: some View {
        Button { managing.toggle() } label: { Label("Access", systemImage:"lock.shield") }
            .help("Artifact permissions")
            .popover(isPresented:$managing) {
                VStack(alignment:.leading,spacing:12) {
                    Text("Artifact permissions").font(.headline)
                    Text("Native requests need your approval. Blocks last until playback ends.")
                    ForEach(playback.blocked.sorted(),id:\.self) { key in
                        Button("Unblock · " + (AccessRequest.labels[key] ?? key)) { playback.blocked.remove(key) }
                    }
                    if web {
                        Label(playback.online ? "Website access enabled" : "Offline",systemImage:"globe")
                        Text("Restarting ends this session and discards unsaved work.").font(.caption)
                        Button(playback.online ? "Restart offline" : "Review website access…") {
                            managing = false
                            restart(!playback.online)
                        }
                        if !playback.originGrants.isEmpty {
                            Button("Forget website permissions and restart offline") {
                                managing = false
                                playback.forgetOrigins()
                                restart(false)
                            }
                        }
                    }
                    if !playback.videoGrants.isEmpty {
                        Button("Forget video permissions") { playback.forgetVideos() }
                    }
                    Divider()
                    Label(playback.remembersData ? "Remembering data on this Mac" : "Private session",
                          systemImage: playback.remembersData ? "internaldrive" : "eye.slash")
                    if playback.remembersData {
                        Button("Clear saved data…", role: .destructive) { confirmingReset = true }
                            .confirmationDialog("Clear saved data and restart?", isPresented: $confirmingReset) {
                                Button("Clear and Restart", role: .destructive) {
                                    managing = false
                                    reset()
                                }
                                Button("Cancel", role: .cancel) {}
                            } message: {
                                Text("This clears the current playback mode’s browser data, including copies and signed updates sharing it, and removes remembered permissions for this file. The .ia file stays unchanged.")
                            }
                    } else {
                        Text("Browser data will be discarded when you close the artifact.").font(.caption)
                    }
                }.padding(20).frame(width:350)
            }
            .sheet(item: Binding(get:{ playback.request },set:{ _ in })) { item in
                VStack(alignment:.leading,spacing:16) {
                    Label("IA Player  ·  Permission request",systemImage:"lock.shield").foregroundStyle(.secondary)
                    Text(item.label + "?").font(.title2.bold())
                    Text(verbatim:"Artifact " + String(playback.digest.prefix(12))).font(.caption.monospaced())
                    if let (ext,data) = item.download {
                        Text("Export." + ext + " · " + String(data.count) + " bytes").font(.body.monospaced())
                        Text("Only save and open files from sources you trust. The file type is supplied by the page.")
                    } else if !item.value.isEmpty {
                        ScrollView { Text(verbatim:item.value).font(.body.monospaced()).textSelection(.enabled).frame(maxWidth:.infinity,alignment:.leading) }
                            .frame(height:110).padding(10).background(.quaternary,in:RoundedRectangle(cornerRadius:10))
                    }
                    if playback.online && !item.isOrigin {
                        Text("This page could send the result to websites you approve.").foregroundStyle(.orange)
                    }
                    if item.isOrigin {
                        Text("This site can receive your IP address and data from this artifact. Code from the site could read or change saved data. Only allow sites you trust.")
                        if playback.remembersData && playback.originGrants.count < 64 {
                            Button("Always allow this access for this exact file") { playback.rememberOrigin(item) }
                        }
                    } else if item.operation == "video.embed", let target = VideoTarget(item.value) {
                        Text(target.provider + " will receive your IP address, the video ID and app identity. Its player may contact other services. Closing the panel discards its temporary browser data.")
                        if playback.remembersData && playback.videoGrants.count < 32 && !playback.processing {
                            Button("Always allow this video for this file") { playback.showVideo(item,remember:true) }
                        }
                    } else {
                        Text("Only allow requests you trust. The artifact can use the result until you close it.")
                    }
                    HStack {
                        if playback.processing { ProgressView().controlSize(.small) }
                        else if item.isOrigin {
                            Button("Restart offline") { restart(false) }
                        } else {
                            Button("Block for session") { playback.blocked.insert(item.operation); playback.finishAccess(item,nil) }
                        }
                        Spacer()
                        Button(playback.processing ? "Cancel" : "Deny") { playback.finishAccess(item,nil) }.keyboardShortcut(.cancelAction)
                        if !playback.processing { Button(item.isOrigin ? "Allow this session" : "Allow once") { playback.approve(item) }.buttonStyle(.borderedProminent) }
                    }
                }.padding(24).frame(width:470).labelStyle(.titleAndIcon).buttonStyle(.automatic).interactiveDismissDisabled()
            }
    }
}
