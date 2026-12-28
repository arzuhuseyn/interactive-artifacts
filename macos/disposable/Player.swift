import SwiftUI

#if !IMPORT_TEST
@main
struct IAPlayer: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) var delegate
    @StateObject private var playback = Playback()
    @AppStorage("keepPlayerReady") private var keepReady = true

    var body: some Scene {
        Window("IA Player", id: "player") {
            PlayerView(playback: playback)
                .onAppear {
                    delegate.playback = playback
                    playback.warm()
                }
                .frame(minWidth: playback.ready ? 480 : 700, minHeight: playback.ready ? 360 : 610)
        }
        .windowStyle(.hiddenTitleBar)
        .defaultSize(width: 1080, height: 800)
        .commands {
            CommandGroup(after: .toolbar) {
                Button("Zoom In") { playback.stepZoom(1) }.keyboardShortcut("=").disabled(!playback.ready || playback.zoom == 300)
                Button("Zoom Out") { playback.stepZoom(-1) }.keyboardShortcut("-").disabled(!playback.ready || playback.zoom == 50)
                Button("Actual Size") { playback.setZoom(100) }.keyboardShortcut("0").disabled(!playback.ready)
            }
            CommandGroup(after: .appSettings) {
                Toggle("Keep IA Player in Menu Bar", isOn: $keepReady)
            }
        }
        MenuBarExtra("IA Player", systemImage: "play.rectangle", isInserted: $keepReady) {
            PlayerMenu()
        }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    weak var playback: Playback?
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        playback?.stop()
        return UserDefaults.standard.object(forKey: "keepPlayerReady") as? Bool == false
    }
    func applicationWillTerminate(_ notification: Notification) { playback?.shutdown() }
}

struct PlayerMenu: View {
    @Environment(\.openWindow) private var openWindow
    var body: some View {
        Button("Show IA Player") {
            openWindow(id: "player")
            NSApp.activate(ignoringOtherApps: true)
        }
        Divider()
        Button("Quit IA Player") { NSApp.terminate(nil) }
    }
}

#endif

struct PlayerView: View {
    @StateObject private var gallery = Gallery()
    @ObservedObject var playback: Playback
    @StateObject private var documents: Documents
    init(playback: Playback, documents: Documents? = nil) {
        self.playback = playback
        _documents = StateObject(wrappedValue: documents ?? Documents())
    }
    @State private var resetID = UUID()
    @State private var paused = false
    @State private var targeted = false
    @State private var showInfo = false
    @State private var managing = false
    @State private var atEdge = false
    @State private var navigationMetrics = NavigationMetrics()
    @State private var hint = false
    @State private var zoomFeedback = false
    @AppStorage("showPlayerBar") private var pinned = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var canvas: Bool { documents.current?.scene.web == true && !paused }
    private var visible: Bool {
        pinned || hint || atEdge || showInfo || managing || documents.loading || playback.request != nil || !playback.ready
    }

    private var home: Bool { documents.current == nil && gallery.folder == nil }

    private func stop() {
        playback.stop()
        documents.cancel()
        paused = true
    }

    private func reload() {
        if playback.ready { playback.send(["type":"reload"]); return }
        if playback.starting { return }
        if let current = documents.current, playback.retryIfFailed(current) { return }
        if documents.current == nil {
            gallery.refresh(gallery.page)
        } else {
            stop()
            if let current = documents.current { documents.pending = current }
            resetID = UUID()
        }
    }

    private func back() {
        showInfo = false
        if documents.current != nil {
            playback.stop()
            documents.close()
            gallery.refresh(gallery.page)
        } else {
            gallery.close()
        }
    }

    private func review(_ snapshot: SceneSnapshot) -> some View {
        ReviewScene(snapshot: snapshot, cancel: documents.cancel, approve: { remember, policy in
            guard documents.pending?.id == snapshot.id else { return }
            paused = false
            showInfo = false
            resetID = UUID()
            gallery.cancel()
            documents.approve(snapshot)
            playback.start(snapshot, remember:remember, online:policy.online, policy:policy)
        }, canAutoPlay: documents.current?.id != snapshot.id)
        .id(snapshot.id)
        .onAppear {
            FileHandle.standardError.write(Data("IA Player: verified document review presented\n".utf8))
        }
    }

    var body: some View {
        ZStack {
            if !home && documents.current == nil {
                Color(white: 0.085).ignoresSafeArea()
            } else if !canvas || !playback.ready { PlayerBackdrop(home: home) }
            if home {
                if let snapshot = documents.pending {
                    review(snapshot).glassPanel(26).id(snapshot.id)
                } else if documents.loading {
                    VStack(spacing: 16) {
                        ProgressView("Checking artifact…")
                        Button("Cancel", action: documents.cancel).keyboardShortcut(.cancelAction)
                    }.padding(36).glassPanel()
                } else {
                    HomeView(open: documents.choose, folder: gallery.choose, targeted: targeted)
                        .onAppear {
                            FileHandle.standardError.write(Data("IA Player: home ready\n".utf8))
                        }
                }
            } else {
                workspace.sheet(item: $documents.pending) { snapshot in review(snapshot) }
                    .ignoresSafeArea(.container, edges: canvas ? .top : [])
            }
        }
        .buttonStyle(PlayerButton()).tint(Palette.mint).preferredColorScheme(.dark)
        .alert("IA Player", isPresented: Binding(get: { documents.error != nil },
                                                set: { if !$0 { documents.error = nil } })) {
            Button("OK") { documents.error = nil }
        } message: { Text(documents.error?.rawValue ?? "") }
        .dropDestination(for: URL.self) { urls, _ in
            guard home, !documents.loading, documents.pending == nil,
                  urls.count == 1, let url = urls.first, url.isFileURL else { return false }
            if url.hasDirectoryPath { gallery.load(url) } else { documents.inspect(url) }
            return true
        } isTargeted: { targeted = $0 }
        .onOpenURL { url in
            FileHandle.standardError.write(Data("IA Player: document received\n".utf8))
            showInfo = false
            documents.inspect(url)
        }
        .onDisappear { gallery.close(); documents.close(); playback.stop() }
    }

    private var folderBar: some View {
        HStack(spacing: 14) {
            Button(action: back) { Label("Back", systemImage: "chevron.left") }
                .keyboardShortcut("[").help("Back")
            Label { Text(verbatim: gallery.title).lineLimit(1).truncationMode(.middle) }
                icon: { Image(systemName: "folder.fill").foregroundStyle(Palette.mint) }
                .labelStyle(.titleAndIcon).font(.system(size: 17, weight: .semibold))
            Spacer()
            if documents.loading {
                ProgressView().controlSize(.small)
                Button("Cancel", action: documents.cancel).keyboardShortcut(.cancelAction)
            } else {
                Button(action: gallery.choose) { Label("Open Folder", systemImage: "folder") }
                    .keyboardShortcut("o", modifiers: [.command, .shift]).help("Open Folder")
                Button(action: reload) { Label("Reload", systemImage: "arrow.clockwise") }
                    .keyboardShortcut("r").help("Reload")
                Button(action: documents.choose) { Label("Open File", systemImage: "doc") }
                    .labelStyle(.titleAndIcon).buttonStyle(PlayerButton(primary: true, compact: true))
                    .keyboardShortcut("o")
            }
        }
        .labelStyle(.iconOnly).buttonStyle(CanvasButton())
        .padding(.horizontal, 24).frame(height: 60)
    }

    private var navigation: some View {
        HStack(spacing: 10) {
            Button { if playback.canGoBack { playback.send(["type":"back"]) } else { back() } }
                label: { Image(systemName: "chevron.left").frame(width: 13) }
                .help("Back").accessibilityLabel("Back").keyboardShortcut("[")
            if let snapshot = documents.current {
                if playback.canGoBack || playback.canGoForward {
                    Button { playback.send(["type":"forward"]) } label: { Image(systemName: "chevron.right") }
                        .help("Forward").accessibilityLabel("Forward").keyboardShortcut("]").disabled(!playback.canGoForward)
                    Button(action: back) { Image(systemName: "xmark") }
                        .help("Close Artifact").accessibilityLabel("Close Artifact")
                }
                Button { showInfo.toggle() } label: { Image(systemName: "info.circle") }
                    .accessibilityLabel("File Info").help("File Info").keyboardShortcut("i")
                    .popover(isPresented: $showInfo) {
                        FileInfo(snapshot: snapshot).padding(20).frame(width: 370)
                    }
            } else {
                Label { Text(verbatim: gallery.title).lineLimit(1).truncationMode(.middle) }
                    icon: { Image(systemName: "folder.fill").foregroundStyle(Palette.mint) }
                    .font(.headline)
            }
            Spacer()
            if documents.loading {
                ProgressView().controlSize(.small)
                Button("Cancel", action: documents.cancel).keyboardShortcut(.cancelAction)
            } else {
                if documents.current != nil {
                    Button(action: documents.exportOriginal) { Image(systemName: "square.and.arrow.up") }
                        .keyboardShortcut("s", modifiers: [.command, .shift])
                        .help("Export Original").accessibilityLabel("Export Original")
                    Button(action: stop) { Image(systemName: "stop.fill") }
                        .disabled(paused).keyboardShortcut(".", modifiers: .command)
                        .help("Stop").accessibilityLabel("Stop")
                } else {
                    Button(action: gallery.choose) { Image(systemName: "folder") }
                        .keyboardShortcut("o", modifiers: [.command, .shift])
                        .help("Open Folder").accessibilityLabel("Open Folder")
                }
                Button(action: reload) { Image(systemName: "arrow.clockwise") }
                    .keyboardShortcut("r").help("Reload").accessibilityLabel("Reload")
                Button(action: documents.choose) { Label("Open File", systemImage: "doc") }
                    .buttonStyle(PlayerButton(primary: true, compact: true)).keyboardShortcut("o")
            }
        }.buttonStyle(PlayerButton(compact: true))
            .padding(9).glassPanel(28).padding(.horizontal, 22).padding(.vertical, 10)
    }

    private func controls(_ snapshot: SceneSnapshot) -> some View {
        NavigationRow {
            HStack(spacing: 3) {
                Button { if playback.canGoBack { playback.send(["type":"back"]) } else { back() } }
                    label: { Label(playback.canGoBack ? "Back" : "Close Artifact", systemImage:"chevron.left") }
                    .keyboardShortcut("[").help(playback.canGoBack ? "Back" : "Close Artifact")
                Button { playback.send(["type":"forward"]) }
                    label: { Label("Forward",systemImage:"chevron.right") }
                    .keyboardShortcut("]").disabled(!playback.canGoForward).help("Forward")
                Button(action:reload) { Label("Reload",systemImage:"arrow.clockwise") }
                    .keyboardShortcut("r").help("Reload")
                Button(action:stop) { Label("Stop",systemImage:"stop.fill") }
                    .keyboardShortcut(".").help("Stop  ⌘.")
            }.padding(.leading,navigationMetrics.leading)
            Text(verbatim:snapshot.scene.document.title)
                .font(.system(size:13,weight:.medium)).lineLimit(1).truncationMode(.middle)
                .foregroundStyle(.white.opacity(0.85))
                .frame(maxWidth:.infinity,maxHeight:.infinity)
                .contentShape(Rectangle()).gesture(WindowDragGesture())
            HStack(spacing: 3) {
                HStack(spacing:0) {
                    Button { playback.stepZoom(-1) } label: { Label("Zoom Out",systemImage:"minus") }
                        .disabled(playback.zoom == 50).help("Zoom Out  ⌘−")
                    Button { playback.setZoom(100) } label: {
                        Text("\(playback.zoom)%").font(.system(size:12,weight:.medium)).monospacedDigit().frame(width:42)
                    }.help("Actual Size  ⌘0").accessibilityLabel("Reset zoom to actual size").accessibilityValue("\(playback.zoom) percent")
                    Button { playback.stepZoom(1) } label: { Label("Zoom In",systemImage:"plus") }
                        .disabled(playback.zoom == 300).help("Zoom In  ⌘=")
                }.background(.white.opacity(0.09),in:Capsule()).disabled(!playback.ready)
                AccessControls(playback:playback,managing:$managing,web:snapshot.scene.document.profile == "web",restart:{ online in
                    guard documents.current?.id == snapshot.id else { return }
                    if online { documents.pending = snapshot }
                    else { playback.start(snapshot,remember:playback.remembersData,policy:PlaybackAccess(blocked:playback.blocked)) }
                }) {
                    guard documents.current?.id == snapshot.id else { return }
                    playback.clearData()
                    playback.start(snapshot, reset:true, online:playback.online, policy:PlaybackAccess(blocked:playback.blocked))
                }
                Button { pinned.toggle() } label: {
                    Label(pinned ? "Auto-Hide Controls" : "Keep Controls Visible",systemImage:pinned ? "pin.fill" : "pin")
                }.keyboardShortcut("\\").help(pinned ? "Auto-Hide Controls" : "Keep Controls Visible")
                Menu {
                    Button("Open File…",action:documents.choose).keyboardShortcut("o")
                    Button("File Info") { showInfo = true }.keyboardShortcut("i")
                    Button("Export Original…",action:documents.exportOriginal).keyboardShortcut("s",modifiers:[.command,.shift])
                    Divider()
                    Button("Toggle Full Screen") { NSApp.keyWindow?.toggleFullScreen(nil) }
                    Button("Close Artifact",action:back).keyboardShortcut("w",modifiers:[.command,.shift])
                } label: { Image(systemName:"ellipsis.circle").frame(width:26,height:24) }
                    .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().tint(.white).help("More Actions")
                    .accessibilityLabel("More Actions")
                    .popover(isPresented:$showInfo) {
                        FileInfo(snapshot:snapshot).padding(20).frame(width:370).labelStyle(.titleAndIcon)
                    }
            }.padding(.trailing,8)
        }
        .labelStyle(.iconOnly).buttonStyle(CanvasButton())
        .font(.system(size:13,weight:.medium)).foregroundStyle(.white)
        .frame(maxWidth:.infinity).frame(height:navigationMetrics.height)
        .background(.ultraThinMaterial).background(Color.black.opacity(0.68))
        .overlay(alignment:.bottom) { Color.white.opacity(0.13).frame(height:1) }
    }

    private func stage(_ snapshot:SceneSnapshot) -> some View {
        PlaybackView(playback:playback,snapshot:snapshot,reload:reload)
            .padding(.top,pinned ? navigationMetrics.height : 0)
            .overlay(alignment:.top) {
                controls(snapshot)
                    .opacity(visible ? 1 : 0)
                    .allowsHitTesting(visible)
                    .animation(reduceMotion || visible ? nil : .easeOut(duration:0.12),value:visible)
            }
            .overlay(alignment:.bottom) {
                if zoomFeedback && !visible {
                    Text("\(playback.zoom)%").font(.callout.monospacedDigit().weight(.medium))
                        .padding(.horizontal,16).padding(.vertical,8)
                        .background(.black.opacity(0.78),in:Capsule()).padding(.bottom,20)
                        .allowsHitTesting(false)
                }
            }
            .onChange(of:playback.zoom) { _,_ in zoomFeedback = !visible }
            .task(id:playback.zoom) {
                try? await Task.sleep(nanoseconds:850_000_000)
                if !Task.isCancelled { zoomFeedback = false }
            }
            .background(WindowButtons(visible:visible, atEdge:$atEdge, metrics:$navigationMetrics))
            .task(id:snapshot.id) {
                hint = true
                try? await Task.sleep(nanoseconds:1_800_000_000)
                if !Task.isCancelled { hint = false }
            }
            .onDisappear { atEdge = false; managing = false; zoomFeedback = false }
    }

    @ViewBuilder private var workspace: some View {
        if canvas, let snapshot = documents.current {
            stage(snapshot)
        } else {
            standardWorkspace
        }
    }

    private var standardWorkspace: some View {
        VStack(spacing: 0) {
            if let snapshot = documents.current {
                navigation
                if paused {
                    Spacer()
                    VStack(spacing: 18) {
                        Text("Session stopped").font(.title2.bold())
                        Button("Restart", action: reload).buttonStyle(PlayerButton(primary: true))
                    }
                    Spacer()
                } else if let page = snapshot.scene.document.scene.page {
                    InteractivePage(page: page, document: snapshot.scene.document).id(resetID)
                } else {
                    PlaybackView(playback: playback, snapshot: snapshot, reload: reload)
                }
            } else {
                folderBar
                Divider()
                GalleryView(gallery: gallery) { snapshot in
                    documents.cancel()
                    documents.pending = snapshot
                }
            }
        }
    }
}
