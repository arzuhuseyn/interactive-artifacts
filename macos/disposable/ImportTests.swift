import AppKit
import SwiftUI

@main
struct ImportTests {
    static func reject(_ reason: ImportFailure, _ attempt: () throws -> Void) throws {
        do { try attempt() }
        catch let failure as ImportFailure where failure == reason { return }
        fatalError("Expected rejection: \(reason)")
    }

    @MainActor
    static func wait(_ documents: Documents) async throws {
        for _ in 0..<5000 {
            if !documents.loading { return }
            try await Task.sleep(nanoseconds: 1_000_000)
        }
        fatalError("Reader timed out")
    }

    static func residentBytes() -> UInt64 {
        var info = mach_task_basic_info()
        var count = mach_msg_type_number_t(MemoryLayout.size(ofValue: info) / MemoryLayout<integer_t>.size)
        let result = withUnsafeMutablePointer(to: &info) { pointer in
            pointer.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
                task_info(mach_task_self_, task_flavor_t(MACH_TASK_BASIC_INFO), $0, &count)
            }
        }
        precondition(result == KERN_SUCCESS)
        return info.resident_size
    }

    @MainActor
    static func measure(_ resources: URL) async throws {
        let docs = Documents()
        var samples = [[String: Any]]()
        for index in 0...60 {
            let gust = index.isMultiple(of: 2)
            let name = gust ? "gust" : "bloom"
            let url = resources.appendingPathComponent(name + ".ia")
            let start = DispatchTime.now().uptimeNanoseconds
            docs.inspect(url)
            try await wait(docs)
            let elapsed = DispatchTime.now().uptimeNanoseconds - start
            guard let candidate = docs.pending else { fatalError("Missing review") }
            docs.approve(candidate)
            precondition(docs.current!.scene.document.scene.output == (gust ? "Fly" : "5 × 5"))
            docs.close()
            precondition(docs.current == nil && docs.pending == nil && !docs.loading)
            samples.append(["fixture": name, "ms": Double(elapsed)/1e6, "rss": residentBytes()])
        }
        var usage = rusage()
        precondition(getrusage(RUSAGE_CHILDREN, &usage) == 0)
        let data = try JSONSerialization.data(withJSONObject: [
            "samples": samples, "children_maxrss": usage.ru_maxrss
        ])
        print("METRICS " + String(decoding: data, as: UTF8.self))
    }

    static func checkCancellation() throws {
        let job = ReaderJob(), reader = Process(), input = Pipe()
        reader.executableURL = Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers/IAReader")
        reader.standardInput = input
        let done = DispatchSemaphore(value: 0)
        reader.terminationHandler = { _ in done.signal() }
        try job.launch(reader)
        job.cancel()
        precondition(done.wait(timeout: .now()+2) == .success)
        precondition(reader.terminationReason == .uncaughtSignal && !reader.isRunning)
        try reject(.helper) { try job.launch(Process()) }
        print("PASS cancellation while waiting for input")
    }

    @MainActor
    static func checkInteractive(_ resources: URL) async throws {
        let bytes = try SceneSnapshot.read(resources.appendingPathComponent("score.ia"))
        let snapshot = try SceneReader.verify(bytes)
        let doc = snapshot.scene.document
        guard let page = doc.scene.page else { fatalError("Missing HTML") }
        precondition(page.heading == "Race to 21")
        let view = NSHostingView(rootView: InteractivePage(page: page, document: doc))
        view.frame = NSRect(x: 0, y: 0, width: 700, height: 520)
        view.layoutSubtreeIfNeeded()
        let session = ActionSession(initial: doc.scene.output)
        for (index, expected) in [(1,"3"), (0,"4"), (2,"3"), (3,"0")] {
            session.click(index, on: page)
            for _ in 0..<2000 where session.busy { try await Task.sleep(nanoseconds: 1_000_000) }
            precondition(!session.failed && !session.busy && session.value == expected)
        }
        let host = Supervisor()
        func evaluate(_ source: String) async -> String? {
            await withCheckedContinuation { continuation in
                let setup = "const clicked=document.querySelector('#test'), output=document.querySelector('output');"
                host.script(ScriptAction(source: setup + source, value: "0", buttons: ["test"], click: 0)) {
                    continuation.resume(returning: $0)
                }
            }
        }
        let globals = await evaluate("""
            clicked.onclick = () => output.value =
              ['fetch','XMLHttpRequest','WebSocket','navigator','window','location','Date','performance',
               'require','process','std','os','File','localStorage','webkit','Worker','ia']
                .every(name => typeof globalThis[name] === 'undefined') ? 'absent' : 'present';
        """)
        precondition(globals == "absent")
        for source in ["throw Error()", "while(true) {}", "clicked.onclick=()=>output.value='<a>'",
                       "clicked.onclick=()=>output.value='a'.repeat(129)",
                       "clicked.onclick=()=>{const s='x'.repeat(32000000);output.value=s.length}",
                       "clicked.onclick=()=>{function f(){f()} f()}"] {
            let start = ProcessInfo.processInfo.systemUptime
            let result = await evaluate(source)
            precondition(result == nil && ProcessInfo.processInfo.systemUptime - start < 2)
        }
        for _ in 0..<10 {
            let value = await evaluate("clicked.onclick=()=>output.value=globalThis.saved ? 'old' : (globalThis.saved='new')")
            precondition(value == "new")
        }
        print("PASS isolated HTML, actions, globals, failures, deadlines and fresh state")
    }

    @MainActor
    static func main() async throws {
        let resources = Bundle.main.resourceURL!
        NSApplication.shared.setActivationPolicy(.prohibited)
        if CommandLine.arguments.contains("--test-connected-only") {
            try await checkConnected(resources)
            try await checkWebStorage(resources.appendingPathComponent("publishing"))
            print("DONE")
            return
        }
        let fixture = resources.appendingPathComponent("publishing/signed.ia")
        let signed = try SceneReader.verify(SceneSnapshot.read(fixture))
        precondition(signed.scene.document.publisher?.count == 64)
        precondition(signed.scene.document.rgba?.count == 640 * 400 * 4)
        precondition(ArtifactCover.galleryImage(signed.scene)?.width == 640)
        print("PASS signed publisher and full preview pipe")
        let gallery = Gallery()
        precondition(gallery.folder == nil && gallery.items.isEmpty)
        let home = NSHostingView(rootView: HomeView(open: {}, folder: {}, targeted: false))
        precondition(home.fittingSize.width <= 700 && home.fittingSize.height <= 610)
        gallery.load(resources)
        for _ in 0..<500 where gallery.status == "Checking files…" {
            try await Task.sleep(nanoseconds: 20_000_000)
        }
        precondition(gallery.items.filter { $0.snapshot != nil }.count == 12)
        precondition(gallery.items.contains { $0.id == "counter.ia" && $0.snapshot?.scene.web == true })
        for item in gallery.items {
            precondition((item.cover != nil) == (item.snapshot != nil))
            let view = NSHostingView(rootView: Thumbnail(item: item).frame(width: 230))
            precondition(view.fittingSize.height > 154)
        }
        gallery.close()
        precondition(gallery.items.isEmpty && gallery.folder == nil && gallery.title.isEmpty)
        print("PASS home, verified folder thumbnails, custom file and Back")
        try await measure(resources)
        try checkCancellation()
        try await checkInteractive(resources)
        let fm = FileManager.default
        let dir = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try fm.createDirectory(at: dir, withIntermediateDirectories: false)
        defer { try? fm.removeItem(at: dir) }
        let source = dir.appendingPathComponent("source.ia")
        let copy = dir.appendingPathComponent("copy.ia")
        let first = try SceneSnapshot.read(resources.appendingPathComponent("gust.ia"))
        let second = try SceneSnapshot.read(resources.appendingPathComponent("bloom.ia"))
        try first.write(to: source)
        let bytes = try SceneSnapshot.read(source)
        try second.write(to: source, options: .atomic)
        let snapshot = try SceneReader.verify(bytes)
        let open = Documents.openPanel()
        let save = Documents.savePanel(for: snapshot)
        precondition(!open.allowsMultipleSelection && !open.canChooseDirectories && !open.resolvesAliases)
        for panel in [open as NSSavePanel, save] {
            precondition(panel.allowedContentTypes.map { $0.preferredFilenameExtension } == ["ia"])
            precondition(!panel.allowsOtherFileTypes)
        }
        precondition(save.nameFieldStringValue == "artifact-\(snapshot.packageID.prefix(10)).ia")
        print("PASS panel configuration only")
        try snapshot.export(to: copy)
        let exported = try Data(contentsOf: copy)
        precondition(exported == first)
        try reject(.save) { try snapshot.export(to: source) }
        let unchanged = try Data(contentsOf: source)
        precondition(unchanged == second)
        print("PASS snapshot replacement, edits, exact export and overwrite refusal")

        let fifo = dir.appendingPathComponent("pipe.ia")
        precondition(mkfifo(fifo.path, 0o600) == 0)
        try reject(.file) { _ = try SceneSnapshot.read(fifo) }
        let link = dir.appendingPathComponent("link.ia")
        try fm.createSymbolicLink(at: link, withDestinationURL: source)
        try reject(.file) { _ = try SceneSnapshot.read(link) }
        let huge = dir.appendingPathComponent("huge.ia")
        try Data(count: SceneSnapshot.maxBytes + 1).write(to: huge)
        try reject(.limit) { _ = try SceneSnapshot.read(huge) }
        try reject(.invalid) { _ = try SceneReader.verify(Data(first.dropLast())) }
        try reject(.invalid) { _ = try SceneReader.verify(Data(count: SceneSnapshot.maxBytes)) }
        var corrupt = first
        corrupt[corrupt.range(of: Data("Launch".utf8))!.lowerBound] = 90
        try reject(.digest) { _ = try SceneReader.verify(corrupt) }
        let reply = try Data(contentsOf: resources.appendingPathComponent("reply.json"))
        try reject(.digest) { _ = try SceneSnapshot(bytes: second, reply: reply) }
        print("PASS path, size, malformed file and digest failures")

        let docs = Documents()
        docs.inspect(source)
        try await wait(docs)
        guard let candidate = docs.pending else { fatalError("Missing review") }
        precondition(docs.current == nil && candidate.scene.document.scene.output == "5 × 5")
        docs.approve(snapshot)
        precondition(docs.current == nil)
        docs.approve(candidate)
        precondition(docs.current?.id == candidate.id && docs.pending == nil)
        docs.inspect(resources.appendingPathComponent("counter.ia"))
        try await wait(docs)
        precondition(docs.error == nil && docs.current?.id == candidate.id && docs.pending?.scene.web == true)
        docs.cancel()
        docs.inspect(source)
        docs.cancel()
        docs.inspect(copy)
        try await wait(docs)
        precondition(docs.pending?.scene.document.scene.output == "Fly")
        docs.close()
        try await Task.sleep(nanoseconds: 200_000_000)
        precondition(docs.pending == nil && docs.current == nil)
        print("PASS two projects, review, stale result rejection, custom review and close")
        let playback = Playback()
        playback.warm()
        for _ in 0..<200 where !playback.idle { try await Task.sleep(nanoseconds: 50_000_000) }
        guard let helper = playback.running, playback.idle, playback.image == nil else {
            fatalError("Missing idle helper")
        }
        let names = ["night-shift", "koi", "slipstream", "gust", "bloom", "orbit", "shore", "waves", "print-run", "solar-system", "tide", "maximum", "counter", "access"]
        for name in names {
            let item = try SceneReader.verify(SceneSnapshot.read(resources.appendingPathComponent(name + ".ia")))
            if name == "maximum" { precondition(item.count == SceneSnapshot.maxBytes) }
            let opened = ProcessInfo.processInfo.systemUptime
            playback.start(item, remember: name == "access")
            for _ in 0..<160 where playback.running == nil { try await Task.sleep(nanoseconds: 50_000_000) }
            guard let app = playback.running else { fatalError(playback.status) }
            precondition(app.bundleIdentifier == "local.ia.player.engine")
            var visible = false
            for _ in 0..<120 {
                let windows = CGWindowListCopyWindowInfo(.optionOnScreenOnly, kCGNullWindowID) as? [[String:Any]] ?? []
                visible = windows.contains { ($0[kCGWindowOwnerPID as String] as? Int32) == app.processIdentifier &&
                    ($0[kCGWindowLayer as String] as? Int) == 0 }
                if visible || app.isTerminated || playback.ready { break }
                try await Task.sleep(nanoseconds: 50_000_000)
            }
            guard !visible && !app.isTerminated && playback.ready else {
                fatalError("Frame failed \(playback.status) visible=\(visible) exited=\(app.isTerminated)")
            }
            precondition(app.processIdentifier == helper.processIdentifier)
            print("Warm start to frame", name, Int((ProcessInfo.processInfo.systemUptime-opened)*1000), "ms")
            let host = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 720, height: 615),
                                styleMask: [.borderless], backing: .buffered, defer: false)
            let view = ArtifactView()
            view.playback = playback
            view.wantsLayer = true
            host.contentView = view
            playback.display = { [weak view] in view?.layer?.contents = $0 }
            view.setFrameSize(host.frame.size)
            func waitForPixels(_ width: Int, _ height: Int) async throws {
                for _ in 0..<100 {
                    if let frame = playback.image, frame.width == width && frame.height == height { return }
                    try await Task.sleep(nanoseconds: 50_000_000)
                }
                fatalError("Missing \(width) × \(height) frame for \(name), got \(playback.image?.width ?? 0)x\(playback.image?.height ?? 0) \(playback.status) terminated=\(app.isTerminated)")
            }
            let scale = Int(host.backingScaleFactor)
            try await waitForPixels(720 * scale, 615 * scale)
            // Simulate moving between displays without changing the CSS viewport.
            playback.resize(host.frame.size, backing: 1)
            try await waitForPixels(720, 615)
            playback.resize(host.frame.size, backing: 2)
            try await waitForPixels(1440, 1230)
            precondition(playback.viewport == host.frame.size)
            print("PASS 1x and Retina frames for " + name)
            if name == "counter" {
                let docs = Documents()
                docs.pending = item
                docs.approve(item)
                UserDefaults.standard.set(false,forKey:"showPlayerBar")
                let stage = NSHostingView(rootView: PlayerView(playback:playback, documents:docs))
                let window = NSWindow(contentRect:NSRect(x:0,y:0,width:980,height:700),
                    styleMask:[.titled,.closable,.resizable,.miniaturizable,.fullSizeContentView],backing:.buffered,defer:false)
                window.titleVisibility = .hidden
                window.titlebarAppearsTransparent = true
                window.contentView = stage
                func surface(_ node:NSView) -> ArtifactView? {
                    if let artifact = node as? ArtifactView { return artifact }
                    for child in node.subviews { if let match = surface(child) { return match } }
                    return nil
                }
                func checkAlignment() {
                    guard let host = header(stage), let metrics = host.metrics?.wrappedValue else { fatalError("Missing header") }
                    for kind in [NSWindow.ButtonType.closeButton,.miniaturizeButton,.zoomButton] {
                        let button = window.standardWindowButton(kind)!
                        let rect = button.convert(button.bounds,to:host)
                        precondition(abs(rect.midY-metrics.height/2) <= 0.5,"Misaligned navigation row")
                        precondition(rect.maxX+10 <= metrics.leading,"Traffic lights overlap controls")
                    }
                }
                for size in [NSSize(width:980,height:700), NSSize(width:480,height:360), NSSize(width:1080,height:800)] {
                    window.setContentSize(size)
                    window.display()
                    stage.layoutSubtreeIfNeeded()
                    try await Task.sleep(nanoseconds:350_000_000)
                    guard let display = surface(stage) else { fatalError("Missing canvas") }
                    let rect = display.convert(display.bounds,to:stage)
                    checkAlignment()
                    precondition(rect == stage.bounds,"Canvas \(rect) vs \(stage.bounds)")
                    precondition(playback.viewport == stage.bounds.size)
                }
                try await Task.sleep(nanoseconds:1_050_000_000)
                precondition(window.standardWindowButton(.closeButton)?.isHidden == true)
                func header(_ node:NSView) -> WindowButtons.Host? {
                    if let bar = node as? WindowButtons.Host { return bar }
                    for child in node.subviews { if let match = header(child) { return match } }
                    return nil
                }
                guard let bar = header(stage) else { fatalError("Missing header tracking") }
                bar.updateTrackingAreas()
                let areas = bar.trackingAreas.filter { $0.owner === bar && $0.rect.width == stage.bounds.width }
                precondition(areas.map { $0.rect.height }.sorted() == [32,52],"Missing header strips \(bar.bounds)")
                func move(_ x:CGFloat,_ y:CGFloat) {
                    let event = NSEvent.mouseEvent(with:.mouseMoved,location:bar.convert(NSPoint(x:x,y:y),to:nil),
                        modifierFlags:[],timestamp:0,windowNumber:window.windowNumber,context:nil,
                        eventNumber:1,clickCount:0,pressure:0)!
                    if y > 52 { bar.mouseExited(with:event) } else { bar.mouseMoved(with:event) }
                }
                move(12,24)
                try await Task.sleep(nanoseconds:80_000_000)
                precondition(window.standardWindowButton(.closeButton)?.isHidden == false,"Header failed to reveal")
                move(200,58)
                try await Task.sleep(nanoseconds:100_000_000)
                move(800,40)
                try await Task.sleep(nanoseconds:350_000_000)
                precondition(window.standardWindowButton(.closeButton)?.isHidden == false,"Header flickered on re-entry")
                move(800,90)
                try await Task.sleep(nanoseconds:450_000_000)
                precondition(window.standardWindowButton(.closeButton)?.isHidden == true,"Header failed to hide")
                print("PASS native header reveal, re-entry and delayed hide")
                UserDefaults.standard.set(true,forKey:"showPlayerBar")
                try await Task.sleep(nanoseconds:350_000_000)
                precondition(window.standardWindowButton(.closeButton)?.isHidden == false)
                precondition(playback.viewport.height == stage.bounds.height-(bar.metrics?.wrappedValue.height ?? 0),"Pinned bar must not cover the page")
                UserDefaults.standard.set(false,forKey:"showPlayerBar")
                print("PASS traffic light alignment, edge-to-edge canvas, compact resize, auto-hide and pin")
                window.contentView = nil
                try await Task.sleep(nanoseconds:150_000_000)
            }
            if name == "access" {
                func click(_ x:Int) async throws {
                    try await Task.sleep(nanoseconds:250_000_000)
                    for type in ["mouseDown","mouseUp"] {
                        playback.send(["type":type,"x":x,"y":50,"button":"left","clickCount":1,"modifiers":[]])
                    }
                    for _ in 0..<40 where playback.request == nil { try await Task.sleep(nanoseconds:50_000_000) }
                }
                playback.clearData()
                playback.setZoom(150)
                playback.setZoom(999)
                precondition(playback.zoom == 150)
                playback.send(["type":"reload"])
                try await Task.sleep(nanoseconds:450_000_000)
                try await click(240)
                guard let enlarged = playback.request, enlarged.operation == "storage.write" else {
                    fatalError("Zoomed pointer missed first button")
                }
                playback.finishAccess(enlarged,nil)
                playback.setZoom(100)
                precondition(UserDefaults.standard.object(forKey:"ia.zoom."+item.packageID) == nil)
                print("PASS 150% Retina zoom, reload, pointer mapping and reset")
                try await click(90)
                guard let write = playback.request, write.operation == "storage.write" else { fatalError("Missing permission") }
                playback.approve(write)
                precondition(UserDefaults.standard.string(forKey:playback.stateKey) == "My private note")
                try await click(260)
                guard let read = playback.request, read.operation == "storage.read" else { fatalError("Missing read") }
                playback.finishAccess(write,"stale")
                precondition(playback.request?.id == read.id)
                playback.blocked.insert(read.operation)
                playback.finishAccess(read,nil)
                try await click(260)
                precondition(playback.request == nil)
                playback.clearData()
                precondition(UserDefaults.standard.string(forKey:playback.stateKey) == nil)
                let token = UUID().uuidString
                playback.receiveAccess(["operation":"video.embed","value":"https://example.invalid/","token":token])
                precondition(playback.request == nil)
                let video = "https://www.youtube-nocookie.com/embed/IA_test-001"
                playback.receiveAccess(["operation":"video.embed","value":video,"token":UUID().uuidString])
                guard let consent = playback.request else { fatalError("Missing video consent") }
                playback.showVideo(consent,remember:true)
                for _ in 0..<100 where playback.request != nil { try await Task.sleep(nanoseconds:50_000_000) }
                try await Task.sleep(nanoseconds:800_000_000)
                guard let panel = playback.videoPanel, !panel.isTerminated else { fatalError("Missing video panel") }
                precondition(playback.videoGrants.contains(video))
                playback.forgetVideos()
                precondition(playback.videoGrants.isEmpty)
                Playback.closeVideo(panel)
                for _ in 0..<40 where !panel.isTerminated { try await Task.sleep(nanoseconds:50_000_000) }
                precondition(panel.isTerminated)
                print("PASS simulated video consent, panel launch and revocation")
                playback.receiveAccess(["operation":"network.get","value":"https://127.0.0.1/","token":token])
                precondition(playback.request == nil)
                playback.receiveAccess(["operation":"network.get","value":"https://example.invalid/","token":token])
                guard let net = playback.request else { fatalError("Missing broker request") }
                playback.approve(net)
                for _ in 0..<400 where playback.request != nil { try await Task.sleep(nanoseconds:50_000_000) }
                precondition(playback.request == nil && playback.brokerSucceeded == false, "Access helper failed")
                print("PASS gesture, private storage, denial, block, stale token and isolated access helper")
            }
            if name == "bloom" {
                // In the first garden the middle tile opens five flowers.
                try await Task.sleep(nanoseconds: 500_000_000)
                func centerRed() -> Int {
                    guard let image = playback.image, let data = image.dataProvider?.data else { return -1 }
                    return Int(CFDataGetBytePtr(data)[Int(Double(image.height)*0.566)*image.bytesPerRow + image.width/2*4+2])
                }
                let before = centerRed()
                let location = view.convert(NSPoint(x: 360, y: 348), to: nil)
                for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
                    let event = NSEvent.mouseEvent(with: type, location: location, modifierFlags: [], timestamp: 0,
                        windowNumber: host.windowNumber, context: nil, eventNumber: 1, clickCount: 1, pressure: 1)!
                    if type == .leftMouseDown { view.mouseDown(with: event) } else { view.mouseUp(with: event) }
                }
                try await Task.sleep(nanoseconds: 550_000_000)
                print("Bloom center red",before,centerRed())
                precondition(centerRed() > before, "Native click did not open flower")
            }
            if name == "gust" {
                try await Task.sleep(nanoseconds: 300_000_000)
                func panelBrightness() -> Int {
                    guard let image = playback.image, let data = image.dataProvider?.data else { return -1 }
                    return Int(CFDataGetBytePtr(data)[image.height/2*image.bytesPerRow + image.width/2*4+2])
                }
                let before = panelBrightness()
                view.keyDown(with: NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: 0,
                    windowNumber: host.windowNumber, context: nil, characters: " ", charactersIgnoringModifiers: " ",
                    isARepeat: false, keyCode: 49)!)
                try await Task.sleep(nanoseconds: 250_000_000)
                print("Gust center red",before,panelBrightness())
                precondition(panelBrightness() > before, "Space did not start game")
            }
            if name == "orbit" {
                // A large Retina animation previously hit the engine limit within two seconds.
                var frames = 0
                playback.display = { _ in frames += 1 }
                playback.resize(CGSize(width: 1420, height: 860), backing: 2)
                try await waitForPixels(2840, 1720)
                for _ in 0..<10 {
                    let before = frames
                    try await Task.sleep(nanoseconds: 1_000_000_000)
                    precondition(playback.ready && frames > before, "Animation stopped")
                }
                print("PASS sustained Retina animation", frames, "frames")
            }
            playback.stop()
            try await Task.sleep(nanoseconds: 150_000_000)
            precondition(!app.isTerminated && playback.idle && playback.image == nil)
            print("PASS in-window Chromium frame, resize and Stop for " + name)
        }
        playback.shutdown()
        for _ in 0..<80 where !helper.isTerminated { try await Task.sleep(nanoseconds: 50_000_000) }
        precondition(helper.isTerminated && playback.running == nil)
        print("PASS reused one idle helper and quit")
        try await checkWebStorage(resources.appendingPathComponent("publishing"))
        try await checkConnected(resources)
        print("DONE")
    }

    @MainActor
    static func checkConnected(_ resources: URL) async throws {
        let player = Playback()
        let item = try SceneReader.verify(SceneSnapshot.read(resources.appendingPathComponent("connected.ia")))
        func waitForColor(green: Bool) async throws {
            for _ in 0..<240 {
                if let image = player.image, let data = image.dataProvider?.data {
                    let pixel = CFDataGetBytePtr(data)! + image.height/2 * image.bytesPerRow + image.width/2 * 4
                    if green ? (pixel[1] > 170 && pixel[2] < 90) : (pixel[2] > 170 && pixel[1] < 90) { return }
                }
                try await Task.sleep(nanoseconds:50_000_000)
            }
            if let image = player.image, let data = image.dataProvider?.data {
                let pixel = CFDataGetBytePtr(data)! + image.height/2 * image.bytesPerRow + image.width/2 * 4
                fatalError("Color \(pixel[2]) \(pixel[1]) \(pixel[0]), online=\(player.online), expected green=\(green)")
            }
            fatalError("Missing connection result green=\(green) • \(player.status)")
        }
        func click(_ x:Int) async throws {
            try await Task.sleep(nanoseconds:220_000_000)
            for type in ["mouseDown","mouseUp"] {
                player.send(["type":type,"x":x,"y":32,"button":"left","clickCount":1,"modifiers":[]])
            }
        }
        func expect(_ operation:String) async throws -> AccessRequest {
            for _ in 0..<120 where player.request == nil { try await Task.sleep(nanoseconds:50_000_000) }
            guard let request = player.request, request.operation == operation else {
                fatalError("Expected \(operation), got \(player.request?.operation ?? player.status)")
            }
            return request
        }
        let forms = try SceneReader.verify(SceneSnapshot.read(resources.appendingPathComponent("forms.ia")))
        let actions = Set(PlaybackAccess.native(forms.scene.document))
        precondition(actions == ["camera.photo","microphone.clip","file.download","file.pick"])
        let suite = "ia.review.tests." + UUID().uuidString
        let prefs = UserDefaults(suiteName:suite)!
        defer { prefs.removePersistentDomain(forName:suite) }
        let selections = ReviewSelections(sites:["origin.code https://iafiles.com"],
                                          askOthers:true,useSaved:true,requested:["file.pick"],autoPlay:true,youtubeMedia:true)
        precondition(!selections.policy.youtubeSupport)
        precondition(!PlaybackAccess(youtubeSupport:true).forSession(item,remember:true).youtubeSupport)
        let stream = PlaybackAccess(youtubeMedia:true)
        let cdn = "https://rr1---sn-test.googlevideo.com"
        precondition(stream.allows("origin.data",cdn))
        precondition(!PlaybackAccess().allows("origin.data",cdn))
        precondition(!stream.allows("origin.code",cdn))
        for denied in [cdn+":8443",cdn+".example.org","https://evilgooglevideo.com","wss://rr.googlevideo.com"] {
            precondition(!stream.allows("origin.data",denied))
        }
        precondition(ReviewSelections.load(forms.packageID,defaults:prefs) == nil)
        ReviewSelections.store(selections,for:forms.packageID,defaults:prefs)
        precondition(ReviewSelections.load(forms.packageID,defaults:prefs) == selections)
        precondition(ReviewSelections.load("different",defaults:prefs) == nil)
        ReviewSelections.store(nil,for:forms.packageID,defaults:prefs)
        precondition(ReviewSelections.load(forms.packageID,defaults:prefs) == nil)
        let all = ReviewSelections.all(forms.scene.document,remember:true,hasSaved:false)
        precondition(all.requested == actions && all.autoPlay != true)
        let privateChoice = ReviewSelections.all(item.scene.document,remember:false,hasSaved:true)
        precondition(!privateChoice.policy.youtubeSupport)
        precondition(!privateChoice.useSaved && !privateChoice.askOthers)
        var mixed = ReviewSelections.all(item.scene.document,remember:true,hasSaved:false)
        precondition(mixed.useSaved && !mixed.askOthers && mixed.sites.contains("origin.code https://iafiles.com"))
        mixed.sites.remove("origin.code https://iafiles.com")
        mixed.askOthers = true // An explicit choice still survives reopening.
        mixed.confirm(for:item.packageID,remember:true,retain:true,defaults:prefs)
        let reopened = ReviewSelections.initial(item.packageID,remember:true,defaults:UserDefaults(suiteName:suite)!)
        precondition(reopened == mixed && reopened.sites.contains("origin.data https://iafiles.com"))
        precondition(ReviewSelections.initial(item.packageID,remember:false,defaults:prefs) == .empty)
        all.confirm(for:item.packageID,remember:false,retain:true,defaults:prefs)
        precondition(ReviewSelections.load(item.packageID,defaults:prefs) == mixed)
        ReviewSelections.empty.confirm(for:item.packageID,remember:true,retain:true,defaults:prefs)
        precondition(ReviewSelections.load(item.packageID,defaults:prefs) == .empty)
        mixed.confirm(for:item.packageID,remember:true,retain:false,defaults:prefs)
        precondition(ReviewSelections.load(item.packageID,defaults:prefs) == nil)
        print("PASS choose all, partial review restore, private isolation, clear all and forget")
        let review = NSHostingView(rootView: ReviewScene(snapshot:forms,cancel:{},approve:{_,_ in}))
        precondition(review.fittingSize.width <= 700 && review.fittingSize.height <= 610)
        let denied = PlaybackAccess(blocked:actions).forSession(forms,remember:false)
        player.start(forms,remember:false,policy:denied)
        for _ in 0..<160 where !player.ready { try await Task.sleep(nanoseconds:50_000_000) }
        try await click(80)
        try await Task.sleep(nanoseconds:350_000_000)
        precondition(player.ready && player.request == nil && player.blocked == actions)
        print("PASS initial review, detected device and file access, blocked before use")
        player.start(forms,remember:false)
        for _ in 0..<160 where !player.ready { try await Task.sleep(nanoseconds:50_000_000) }
        try await click(80)
        let pick = try await expect("file.pick")
        player.finishAccess(pick,#"{"name":"sample.txt","type":"text/plain","data":"YQ=="}"#)
        try await click(240)
        let photo = try await expect("camera.photo")
        player.finishAccess(photo,"data:image/jpeg;base64,YQ==")
        try await click(400)
        let audio = try await expect("microphone.clip")
        player.finishAccess(audio,"data:audio/mp4;base64,YQ==")
        try await click(560)
        let download = try await expect("file.download")
        precondition(download.download?.1 == Data("sample.txt, photo.jpg, clip.m4a".utf8))
        player.finishAccess(download,nil)
        print("PASS file input, simulated capture and generated download")
        player.start(item,remember:false)
        try await waitForColor(green:false)
        precondition(player.request == nil)
        let live = CommandLine.arguments.contains("--test-public-image")
        for allow in live ? [false,true] : [false] {
            let key = "ia.origins." + item.packageID
            UserDefaults.standard.removeObject(forKey:key)
            player.start(item,remember:allow,online:true)
            for _ in 0..<200 where player.request == nil { try await Task.sleep(nanoseconds:50_000_000) }
            guard let request = player.request, request.operation == "origin.data", request.value == "https://iafiles.com"
                else { fatalError("Missing website permission • \(player.status)") }
            if allow {
                try await Task.sleep(nanoseconds:4_500_000_000)
                precondition(player.request?.id == request.id)
                player.rememberOrigin(request)
                precondition(UserDefaults.standard.stringArray(forKey:key) == ["origin.data https://iafiles.com"])
            } else { player.finishAccess(request,nil) }
            try await waitForColor(green:allow)
            if allow {
                try await click(100)
                let frame = try await expect("origin.code")
                precondition(frame.value == "https://iafiles.com")
                player.approve(frame)
                let socket = try await expect("origin.data")
                precondition(socket.value == "wss://updates.example.org")
                player.finishAccess(socket,nil)
                let fetch = try await expect("origin.data")
                precondition(fetch.value == "https://api.example.org")
                player.finishAccess(fetch,nil)
                player.forgetOrigins()
                precondition(UserDefaults.standard.object(forKey:key) == nil)
                print("PASS frame request, separate code approval, WSS, fetch, remember and revoke")
            }
            player.stop()
            precondition(!player.online && player.running == nil)
        }
        let quiet = PlaybackAccess(sites:["origin.code https://iafiles.com"])
        player.start(item,remember:false,online:true,policy:quiet)
        try await waitForColor(green:false)
        precondition(player.request == nil)
        player.failed(limit:"memory")
        precondition(player.status.contains("memory") && !player.retryIfFailed(forms))
        precondition(player.retryIfFailed(item))
        try await waitForColor(green:false)
        precondition(player.request == nil && player.access.sites == quiet.sites &&
                     !player.access.askOthers && !player.remembersData && player.online)
        player.stop()
        precondition(!player.retryIfFailed(item))
        print("PASS silent website denial, memory status and exact-file private retry")
        if live {
            let origin = "origin.data https://iafiles.com"
            let key = "ia.origins." + item.packageID
            UserDefaults.standard.set([origin],forKey:key)
            defer { UserDefaults.standard.removeObject(forKey:key) }
            let saved = PlaybackAccess(useSaved:true)
            precondition(!saved.forSession(item,remember:false).online)
            precondition(!PlaybackAccess().forSession(item,remember:true).online)
            precondition(saved.forSession(item,remember:true).sites == [origin])
            let choices = PlaybackAccess(sites:[origin,"origin.code https://not-listed.example.org"]).forSession(item,remember:false)
            precondition(choices.sites == [origin])
            player.start(item,remember:false,online:choices.online,policy:choices)
            try await waitForColor(green:true)
            precondition(player.request == nil)
            player.receiveAccess(["operation":"origin.code","value":"https://iafiles.com","token":UUID().uuidString])
            precondition(player.request == nil && !player.access.sites.contains("origin.code https://iafiles.com"))
            player.stop()
            precondition(!player.access.online)
            print("PASS upfront origin grant, private isolation, explicit saved consent and teardown")
        }
        print("PASS offline, permission prompt, denial, teardown, live image=\(live)")
    }

    @MainActor
    static func checkWebStorage(_ fixtures: URL) async throws {
        let player = Playback()
        func open(_ name: String, saved: Bool, remember: Bool = true, reset: Bool = false) async throws {
            let item = try SceneReader.verify(SceneSnapshot.read(fixtures.appendingPathComponent(name + ".ia")))
            player.start(item, remember: remember, reset: reset)
            for _ in 0..<140 {
                if let image = player.image, let data = image.dataProvider?.data {
                    let point = image.height/2 * image.bytesPerRow + image.width/2 * 4
                    let pixel = CFDataGetBytePtr(data)! + point
                    // The fixture only paints after the IndexedDB transaction completes.
                    if saved ? (pixel[2] > 170 && pixel[1] < 90) : (pixel[1] > 170 && pixel[2] < 90) {
                        if !remember {
                            player.receiveAccess(["operation":"storage.read","value":"","token":UUID().uuidString])
                            precondition(player.request == nil)
                        }
                        return
                    }
                }
                try await Task.sleep(nanoseconds: 50_000_000)
            }
            fatalError("ready=\(player.ready) frame=\(player.image?.width ?? 0) Unexpected storage state for \(name), saved=\(saved), remember=\(remember), reset=\(reset) · \(player.status)")
        }
        let testPassword = UUID().uuidString
        func backup(_ action:String, data:Data = Data(), point:String = "") async throws {
            player.backup(action,password:testPassword,point:point,data:data)
            for _ in 0..<160 where player.backups.busy {
                try await Task.sleep(nanoseconds:50_000_000)
            }
            precondition(!player.backups.busy && player.ready, "Backup timeout")
        }
        try await open("first", saved:false, reset:true)
        try await Task.sleep(nanoseconds:2_600_000_000)
        try await backup("list")
        guard let point = player.backups.points.first, let process = player.running else {
            fatalError("Missing recovery point")
        }
        // Drop the transport without sending Stop. The sandboxed Player
        // cannot signal a process launched by a different XPC service.
        player.failed()
        for _ in 0..<120 where player.ready || !process.isTerminated {
            try await Task.sleep(nanoseconds:50_000_000)
        }
        precondition(process.isTerminated)
        try await open("first",saved:true)
        try await backup("recover",point:point.id)
        precondition(player.backups.message.hasPrefix("Restored"),player.backups.message)
        print("PASS automatic recovery after interrupted helper connection")
        try await backup("export")
        let copy = player.backups.exported
        precondition(copy.starts(with:"IABACK01".utf8),player.backups.message)
        try await open("second", saved:true)
        try await backup("import",data:copy)
        precondition(player.backups.points.contains(where:{$0.undo}),player.backups.message)
        let undo = player.backups.points.first(where:{$0.undo})!
        try await backup("recover",point:undo.id)
        precondition(player.backups.message.hasPrefix("Restored"),player.backups.message)
        print("PASS encrypted backup, signed update restore and local undo")
        try await open("first", saved:false, remember:false)
        try await open("first", saved:false, remember:false)
        try await backup("export")
        precondition(player.backups.exported.isEmpty)
        try await open("other", saved:false)
        try await backup("import",data:copy)
        precondition(player.backups.message.hasPrefix("Could not restore"))
        try await open("foreign", saved:false)
        let old = player.running
        player.shutdown()
        for _ in 0..<80 where old?.isTerminated == false { try await Task.sleep(nanoseconds:50_000_000) }
        try await open("first", saved:true)
        try await open("second", saved:false, reset:true)
        try await backup("list")
        precondition(!player.backups.points.contains(where:{$0.undo}))
        player.shutdown()
        print("PASS signed update, private sessions, project isolation, helper restart and reset")
    }
}
