import AppKit

// Spawn Chromium under a dedicated sandbox with no access to the Player's
// user-selected files. Transfer only one endpoint of an anonymous socket pair.
@main
final class Launcher: NSObject, NSXPCListenerDelegate, EngineProtocol {
    static let service = Launcher()
    static let parent = Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    static func main() {
        let listener = NSXPCListener.service()
        listener.delegate = service
        listener.resume()
    }

    func listener(_ listener:NSXPCListener, shouldAcceptNewConnection peer:NSXPCConnection) -> Bool {
        guard let app = NSRunningApplication(processIdentifier:peer.processIdentifier),
              app.bundleURL?.standardizedFileURL.path == Self.parent.standardizedFileURL.path else { return false }
        peer.exportedInterface = NSXPCInterface(with:EngineProtocol.self)
        peer.exportedObject = self
        peer.resume()
        return true
    }

    func launch(reply:@escaping (Int32,FileHandle?) -> Void) {
        let online = Bundle.main.bundleIdentifier == "local.ia.player.connected"
        let bundle = Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers/IA Playback.app")
        var sockets:[Int32] = [-1,-1]
        let executable = bundle.appendingPathComponent("Contents/MacOS/Electron")
        guard socketpair(AF_UNIX,SOCK_STREAM,0,&sockets) == 0 else { reply(0,nil); return }
        let host = FileHandle(fileDescriptor:sockets[0],closeOnDealloc:true)
        let child = FileHandle(fileDescriptor:sockets[1],closeOnDealloc:true)
        let task = Process()
        task.executableURL = executable
        if online { task.arguments = ["--ia-connected"] }
        task.standardInput = child
        task.standardOutput = FileHandle.nullDevice
        task.standardError = FileHandle.nullDevice
        do {
            try task.run()
            try? child.close()
            NSXPCConnection.current()?.invalidationHandler = { if task.isRunning { task.terminate() } }
            reply(task.processIdentifier,host)
        } catch { reply(0,nil) }
    }
}
