import SwiftUI

@MainActor
final class Playback: ObservableObject {
    @Published private(set) var status = "Opening artifact…"
    @Published private(set) var running: NSRunningApplication?
    @Published private(set) var starting = false
    @Published private(set) var ready = false
    @Published private(set) var canGoBack = false
    @Published private(set) var canGoForward = false
    @Published var request: AccessRequest?
    var access = PlaybackAccess()
    @Published var blocked = Set<String>()
    @Published var processing = false
    var videoPanel: NSRunningApplication?
    @Published var videoGrants = Set<String>()
    var brokerSucceeded: Bool?
    var accessChannel: NSXPCConnection?
    @Published private(set) var online = false
    @Published var originGrants = Set<String>()
    var digest = ""
    @Published private(set) var remembersData = true
    private var resetOnStart = false
    private var retry: (digest:String, remember:Bool, online:Bool, policy:PlaybackAccess)?
    static let zoomSteps = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300]
    @Published private(set) var zoom = 100

    func setZoom(_ percent: Int) {
        guard ready, Self.zoomSteps.contains(percent), zoom != percent else { return }
        zoom = percent
        let key = "ia.zoom." + digest
        if percent == 100 { UserDefaults.standard.removeObject(forKey:key) }
        else { UserDefaults.standard.set(percent,forKey:key) }
        send(["type":"zoom","percent":percent])
    }

    func stepZoom(_ step:Int) {
        guard let index = Self.zoomSteps.firstIndex(of:zoom), Self.zoomSteps.indices.contains(index + step) else { return }
        setZoom(Self.zoomSteps[index + step])
    }

    private var surface: Surface?
    private var launcher: NSXPCConnection?
    private var launchID: UUID?
    private var connected = false
    var idle: Bool { connected && !ready && !starting }
    private var pending: SceneSnapshot?
    private var generation: UInt32 = 0
    private var deadline: Task<Void, Never>?
    private(set) var image: CGImage?
    var display: ((CGImage) -> Void)?
    private(set) var viewport = CGSize(width: 920, height: 680)
    private var backingScale = NSScreen.main?.backingScaleFactor ?? 1

    private var dimensions: [String:Any] {
        ["width":Int(viewport.width), "height":Int(viewport.height), "scale":backingScale >= 2 ? 2 : 1]
    }

    func resize(_ size: CGSize, backing: CGFloat? = nil) {
        let oldScale = backingScale, oldSize = viewport
        if let backing { backingScale = backing }
        guard size.width > 0, size.height > 0 else { return }
        let scale = min(1, 2048 / max(size.width, size.height))
        viewport = CGSize(width: max(1, round(size.width*scale)), height: max(1, round(size.height*scale)))
        if viewport != oldSize || oldScale != backingScale {
            var event = dimensions
            event["type"] = "resize"
            send(event)
        }
    }

    func send(_ event: [String:Any]) {
        guard connected, pending == nil, ready || starting else { return }
        var message = event
        message["id"] = generation
        surface?.send(message)
    }

    let backups = Backups()
    func backup(_ action:String, password:String = "", point:String = "", data:Data = Data()) {
        guard ready, connected, remembersData, !backups.busy, let surface else {
            backups.message = "Open a remembered session first."
            return
        }
        backups.busy = true
        backups.message = ""
        backups.exported = Data()
        surface.send(["type":"backup","action":action,"point":point,"password":password,
                      "length":data.count,"id":generation],archive:data)
    }

    func stop() {
        backups.reset()
        retry = nil
        if online { shutdown(); return }
        access = PlaybackAccess()
        originGrants.removeAll()
        cancelAccess()
        Self.closeVideo(videoPanel)
        videoPanel = nil
        videoGrants.removeAll()
        digest = ""
        blocked.removeAll()
        deadline?.cancel()
        let playing = ready || starting
        canGoBack = false
        canGoForward = false
        ready = false
        starting = false
        pending = nil
        image = nil
        if playing && connected { surface?.send(["type":"stop"]) }
    }

    func shutdown() {
        online = false
        launchID = nil
        connected = false
        surface?.stop()
        surface = nil
        launcher?.invalidate()
        launcher = nil
        running = nil
        stop()
    }

    func failed(limit: String? = nil) {
        // Keep only the active file’s choices for a user-initiated retry.
        // Never replay an individual device action or a temporary site grant.
        var prior = (digest:digest,remember:remembersData,online:online,policy:access)
        prior.policy.blocked = blocked
        shutdown()
        if !prior.digest.isEmpty { retry = prior }
        switch limit {
        case "memory": status = "Playback reached its memory limit. Reload to restart."
        case "unresponsive": status = "The artifact stopped responding. Reload to restart."
        case nil: status = "Playback ended unexpectedly. Try Reload."
        default: status = "The artifact exceeded its execution limit. Reload to restart."
        }
    }

    func retryIfFailed(_ snapshot: SceneSnapshot) -> Bool {
        guard let retry, retry.digest == snapshot.packageID else { return false }
        start(snapshot,remember:retry.remember,online:retry.online,policy:retry.policy)
        return true
    }

    func warm(allowNetwork: Bool = false) {
        if online != allowNetwork { shutdown() }
        if running?.isTerminated == true { shutdown() }
        guard launchID == nil else { return }
        let id = UUID()
        launchID = id
        online = allowNetwork
        let connection = NSXPCConnection(serviceName:online ? "local.ia.player.connected" : "local.ia.player.launcher")
        launcher = connection
        connection.remoteObjectInterface = NSXPCInterface(with:EngineProtocol.self)
        connection.resume()
        let proxy = connection.remoteObjectProxyWithErrorHandler { [weak self] _ in
            Task { @MainActor in if self?.launchID == id { self?.failed() } }
        } as? EngineProtocol
        proxy?.launch { [weak self] pid, handle in
            Task { @MainActor in
                guard let self, self.launchID == id else { return }
                guard pid > 0, let handle else { self.failed(); return }
                self.connect(pid,handle)
            }
        }
        Task { [weak self] in
            try? await Task.sleep(nanoseconds:10_000_000_000)
            if let self, self.launchID == id && !self.connected { self.failed() }
        }
    }

    private func connect(_ pid: pid_t,_ handle:FileHandle) {
        let channel = Surface()
        surface = channel
        channel.onFailure = { [weak self, weak channel] in
            guard let self, self.surface === channel else { return }
            self.failed()
        }
        channel.onConnect = { [weak self, weak channel] in
            guard let self, self.surface === channel else { return }
            self.running = NSRunningApplication(processIdentifier:pid)
            self.connected = true
            self.submit()
        }
        channel.onMessage = { [weak self] id, message in
            guard let self, id == self.generation, self.ready || self.starting else { return }
            if let type = message["type"] as? String, ["request","cancel"].contains(type) {
                self.receiveAccess(message)
            }
            if message["type"] as? String == "backup" { self.backups.receive(message) }
            if message["type"] as? String == "limit" {
                self.failed(limit:message["reason"] as? String ?? "execution")
            }
            if message["type"] as? String == "history" {
                self.canGoBack = message["back"] as? Bool == true
                self.canGoForward = message["forward"] as? Bool == true
            }
        }
        channel.onFrame = { [weak self] id, image in
            guard let self, id == self.generation, self.ready || self.starting else { return }
            self.image = image
            self.display?(image)
            if !self.ready {
                self.deadline?.cancel()
                self.ready = true
                self.starting = false
            }
        }
        channel.begin(handle)
    }

    func start(_ snapshot: SceneSnapshot, remember: Bool = true, reset: Bool = false, online: Bool = false, policy: PlaybackAccess? = nil) {
        stop()
        guard snapshot.scene.web else { return }
        warm(allowNetwork:online && snapshot.scene.document.profile == "web")
        guard launchID != nil else { return }
        access = policy ?? PlaybackAccess(askOthers:online)
        blocked = access.blocked
        generation = generation == .max ? 1 : generation + 1
        status = "Opening artifact…"
        starting = true
        digest = snapshot.packageID
        videoGrants = remember && !reset ? Set(UserDefaults.standard.stringArray(forKey:videoKey) ?? []) : []
        remembersData = remember
        if remember && !reset { originGrants = Set(UserDefaults.standard.stringArray(forKey:originKey) ?? []) }
        resetOnStart = reset && remember
        let saved = UserDefaults.standard.integer(forKey:"ia.zoom." + digest)
        zoom = Self.zoomSteps.contains(saved) ? saved : 100
        pending = snapshot
        deadline = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 12_000_000_000)
            if !Task.isCancelled, self?.starting == true, self?.online == false { self?.failed() }
        }
        submit()
    }

    private func submit() {
        guard connected, let snapshot = pending else { return }
        pending = nil
        var request = dimensions
        request["type"] = "start"
        request["percent"] = zoom
        request["length"] = snapshot.count
        request["id"] = generation
        request["digest"] = snapshot.packageID
        request["youtubeSupport"] = online && access.youtubeSupport
        request["storage"] = remembersData ? (resetOnStart ? "reset" : "remember") : "private"
        resetOnStart = false
        surface?.send(request, archive:snapshot.playbackBytes)
    }
}
struct PlaybackView: View {
    @ObservedObject var playback: Playback
    let snapshot: SceneSnapshot
    let reload: () -> Void
    var body: some View {
        ZStack {
            if playback.ready || playback.starting {
                ArtifactSurface(playback: playback)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .opacity(playback.ready ? 1 : 0)
            }
            if !playback.ready {
                VStack(spacing: 18) {
                    Text(verbatim: snapshot.scene.document.title).font(.title.bold()).lineLimit(2)
                    Text(playback.status).foregroundStyle(.secondary)
                    if playback.starting { ProgressView() }
                    else { Button("Reload", action: reload) }
                }.padding(42).glassPanel()
            }
        }.frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

struct ArtifactSurface: NSViewRepresentable {
    let playback: Playback
    func makeNSView(context: Context) -> ArtifactView {
        let view = ArtifactView()
        view.wantsLayer = true
        view.playback = playback
        view.layer?.contentsGravity = .resizeAspect
        view.layer?.contents = playback.image
        playback.display = { [weak view] image in view?.layer?.contents = image }
        return view
    }
    func updateNSView(_ view: ArtifactView, context: Context) {}
}

// Keep macOS commands in the trusted toolbar. Only forward input delivered
// to this view, in Chromium logical coordinates (independent of Retina scale).
final class ArtifactView: NSView {
    weak var playback: Playback?
    override var isFlipped: Bool { true }
    override var acceptsFirstResponder: Bool { true }
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        updateResolution()
        window?.makeFirstResponder(self)
    }
    override func viewDidChangeBackingProperties() {
        super.viewDidChangeBackingProperties()
        updateResolution()
    }
    private func updateResolution() {
        guard let window else { return }
        layer?.contentsScale = window.backingScaleFactor
        playback?.resize(bounds.size, backing: window.backingScaleFactor)
    }
    override func setFrameSize(_ newSize: NSSize) {
        super.setFrameSize(newSize)
        playback?.resize(newSize, backing: window?.backingScaleFactor)
    }
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        for area in trackingAreas where area.owner === self { removeTrackingArea(area) }
        addTrackingArea(NSTrackingArea(rect: .zero, options: [.inVisibleRect,.activeInKeyWindow,.mouseMoved,.mouseEnteredAndExited],
                                       owner: self, userInfo: nil))
    }
    private func modifiers(_ event: NSEvent) -> [String] {
        var keys = [String]()
        if event.modifierFlags.contains(.shift) { keys.append("shift") }
        if event.modifierFlags.contains(.control) { keys.append("control") }
        if event.modifierFlags.contains(.option) { keys.append("alt") }
        if event.modifierFlags.contains(.command) { keys.append("meta") }
        if event.type == .leftMouseDragged { keys.append("leftButtonDown") }
        return keys
    }
    private func pointer(_ event: NSEvent, _ type: String) {
        guard let playback, bounds.width > 0, bounds.height > 0 else { return }
        let p = convert(event.locationInWindow, from: nil)
        var input: [String:Any] = ["type":type, "modifiers":modifiers(event),
            "x":Int(p.x * playback.viewport.width / bounds.width),
            "y":Int(p.y * playback.viewport.height / bounds.height)]
        if type == "mouseWheel" {
            let scale: CGFloat = event.hasPreciseScrollingDeltas ? 1 : 32
            input["deltaX"] = event.scrollingDeltaX * scale
            input["deltaY"] = event.scrollingDeltaY * scale
            input["canScroll"] = true
        } else if type != "mouseMove" {
            input["button"] = "left"
            input["clickCount"] = min(3,max(1,event.clickCount))
        }
        playback.send(input)
    }
    override func mouseDown(with event: NSEvent) {
        window?.makeFirstResponder(self)
        pointer(event, "mouseDown")
    }
    override func mouseUp(with event: NSEvent) { pointer(event, "mouseUp") }
    override func mouseDragged(with event: NSEvent) { pointer(event, "mouseMove") }
    override func mouseMoved(with event: NSEvent) { pointer(event, "mouseMove") }
    override func mouseExited(with event: NSEvent) { pointer(event, "mouseMove") }
    override func scrollWheel(with event: NSEvent) { pointer(event, "mouseWheel") }

    private func key(_ event: NSEvent, down: Bool) {
        guard !event.modifierFlags.contains(.command) else { return }
        let special: [UInt16:String] = [36:"Enter",76:"Enter",48:"Tab",49:"Space",51:"Backspace",
            53:"Escape",115:"Home",116:"PageUp",117:"Delete",119:"End",121:"PageDown",
            123:"Left",124:"Right",125:"Down",126:"Up"]
        let value = event.characters ?? ""
        let code = special[event.keyCode] ?? event.charactersIgnoringModifiers ?? ""
        if special[event.keyCode] != nil || (code.count == 1 && code.utf8.count == 1) {
            playback?.send(["type": down ? "keyDown" : "keyUp","keyCode":code,"modifiers":modifiers(event)])
        }
        if down && !event.modifierFlags.contains(.control) {
            if event.keyCode == 49 || event.keyCode == 36 || event.keyCode == 76 {
                playback?.send(["type":"char","keyCode":event.keyCode == 49 ? " " : "\r","modifiers":modifiers(event)])
            } else if special[event.keyCode] == nil && !value.isEmpty {
                playback?.send(["type":"text","text":value])
            }
        }
    }
    override func keyDown(with event: NSEvent) { key(event, down: true) }
    override func keyUp(with event: NSEvent) { key(event, down: false) }
}
