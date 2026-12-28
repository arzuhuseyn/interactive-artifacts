import WebKit
import AppKit

// One ephemeral player per approval. No artifact bytes, IPC bridge or file access.
@main @MainActor
final class Panel: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    var window: NSWindow?
    var source = ""
    var opened = false
    static func main() {
        let delegate = Panel()
        let app = NSApplication.shared
        app.delegate = delegate
        withExtendedLifetime(delegate) { app.run() }
    }
    func applicationDidFinishLaunching(_ note: Notification) {
        if window == nil { NSApp.terminate(nil) }
    }
    func application(_ application:NSApplication, open urls:[URL]) {
        guard window == nil else { return }
        let prefix = "ia-player-video://panel/"
        guard urls.count == 1, let incoming = urls.first, incoming.absoluteString.hasPrefix(prefix),
              let target = VideoTarget(String(incoming.absoluteString.dropFirst(prefix.count))),
              let pid = NSAppleEventManager.shared().currentAppleEvent?.attributeDescriptor(forKeyword:keySenderPIDAttr)?.int32Value,
              let parent = NSRunningApplication(processIdentifier:pid),
              let parentURL = parent.bundleURL,
              parentURL.appendingPathComponent("Contents/Helpers/IA Video.app").standardizedFileURL.path ==
              Bundle.main.bundleURL.standardizedFileURL.path else { NSApp.terminate(nil); return }
        let close = Notification.Name("local.ia.video.stop." + String(ProcessInfo.processInfo.processIdentifier))
        DistributedNotificationCenter.default().addObserver(self,selector:#selector(stopVideo),name:close,object:nil)
        source = target.source
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.mediaTypesRequiringUserActionForPlayback = .all
        let view = WKWebView(frame:NSRect(x:0,y:0,width:800,height:450),configuration:config)
        view.navigationDelegate = self
        view.uiDelegate = self
        let panel = NSWindow(contentRect:view.frame,styleMask:[.titled,.closable,.resizable],backing:.buffered,defer:false)
        panel.title = "IA Player  ·  " + target.provider + "  ·  " + (source.components(separatedBy:"/").last ?? "")
        panel.contentView = view
        panel.minSize = NSSize(width:360,height:255)
        panel.isReleasedWhenClosed = false
        panel.center()
        panel.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
        window = panel
        let html = """
        <!doctype html><meta name="referrer" content="strict-origin-when-cross-origin">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src \(target.url); style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
        <style>body{margin:0;background:black}iframe{display:block;width:100%;height:100vh;border:0}</style>
        <iframe src="\(source)" sandbox="allow-scripts allow-same-origin allow-presentation"
        allow="fullscreen; camera 'none'; microphone 'none'; geolocation 'none'; clipboard-write 'none'"></iframe>
        """
        #if IMPORT_TEST
        view.loadHTMLString("<p>Simulated video</p>",baseURL:nil)
        #else
        view.loadHTMLString(html,baseURL:URL(string:"https://local.ia.player.video/"))
        #endif
        Task { @MainActor in
            while !parent.isTerminated { try? await Task.sleep(nanoseconds:500_000_000) }
            NSApp.terminate(nil)
        }
    }
    @objc func stopVideo() { NSApp.terminate(nil) }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication) -> Bool { true }
    func webView(_ view:WKWebView, decidePolicyFor action:WKNavigationAction,
                 decisionHandler:@escaping (WKNavigationActionPolicy)->Void) {
        guard let frame = action.targetFrame, !action.shouldPerformDownload else { decisionHandler(.cancel); return }
        if frame.isMainFrame {
            let initial = !opened && action.navigationType == .other
            opened = true
            decisionHandler(initial ? .allow : .cancel)
        } else {
            decisionHandler(action.request.url?.absoluteString == source ? .allow : .cancel)
        }
    }
    func webView(_ view:WKWebView, requestMediaCapturePermissionFor origin:WKSecurityOrigin,
                 initiatedByFrame frame:WKFrameInfo, type:WKMediaCaptureType,
                 decisionHandler:@escaping (WKPermissionDecision)->Void) { decisionHandler(.deny) }
    func webView(_ view:WKWebView, runOpenPanelWith parameters:WKOpenPanelParameters,
                 initiatedByFrame frame:WKFrameInfo, completionHandler:@escaping ([URL]?)->Void) { completionHandler(nil) }
}
