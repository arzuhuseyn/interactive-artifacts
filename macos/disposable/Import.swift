import Foundation
import CryptoKit
import Darwin

enum ImportFailure: String, Error {
    case file = "Choose a regular local .ia file."
    case limit = "The file exceeds a validation limit. IA Player accepts archives up to 16 MiB."
    case profile = "This file needs a supported profile. Update IA Player if it was created by a newer version."
    case invalid = "The archive or its scene is invalid."
    case digest = "The package failed its integrity check."
    case helper = "The reader failed or timed out. No scene was opened."
    case save = "Could not save the copy. Choose a new filename in a writable folder."
}

// One immutable copy supplies both verification and export. Never retain the source path.
struct SceneSnapshot: Identifiable {
    static let maxBytes = 16 * 1024 * 1024
    let id = UUID()
    let packageID: String
    let scene: SceneModel
    private let original: Data
    var count: Int { original.count }

    static func read(_ url: URL) throws -> Data {
        guard url.isFileURL, url.pathExtension.lowercased() == "ia" else { throw ImportFailure.file }
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        let fd = url.withUnsafeFileSystemRepresentation { path in
            path.map { Darwin.open($0, O_RDONLY | O_NONBLOCK | O_CLOEXEC | O_NOFOLLOW) } ?? -1
        }
        guard fd >= 0 else { throw ImportFailure.file }
        let file = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        defer { try? file.close() }
        var info = stat()
        guard fstat(fd, &info) == 0, (info.st_mode & S_IFMT) == S_IFREG else { throw ImportFailure.file }
        var volume = statfs()
        guard fstatfs(fd, &volume) == 0, (volume.f_flags & UInt32(MNT_LOCAL)) != 0 else {
            throw ImportFailure.file
        }
        guard info.st_size <= maxBytes else { throw ImportFailure.limit }
        var bytes = Data()
        while let chunk = try file.read(upToCount: maxBytes + 1 - bytes.count), !chunk.isEmpty {
            bytes.append(chunk)
            guard bytes.count <= maxBytes else { throw ImportFailure.limit }
        }
        guard bytes.count == info.st_size else { throw ImportFailure.file }
        return bytes
    }

    init(bytes: Data, reply: Data) throws {
        guard bytes.count <= Self.maxBytes, let model = SceneModel(reply) else { throw ImportFailure.invalid }
        let digest = SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
        guard model.document.packageID == digest else { throw ImportFailure.digest }
        original = bytes
        packageID = digest
        scene = model
    }

    var playbackBytes: Data { original }

    func export(to url: URL) throws {
        guard url.isFileURL, url.pathExtension.lowercased() == "ia" else { throw ImportFailure.save }
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        do { try original.write(to: url, options: .withoutOverwriting) }
        catch { throw ImportFailure.save }
    }
}

#if !THUMBNAIL
// One owner per inspection. Cancellation can race with Process.run().
final class ReaderJob: @unchecked Sendable {
    private let lock = NSLock()
    private var child: Process?
    private var cancelled = false

    func launch(_ task: Process) throws {
        guard !lock.withLock({ cancelled }) else { throw ImportFailure.helper }
        do { try task.run() } catch { throw ImportFailure.helper }
        lock.withLock {
            child = task
            if cancelled && task.isRunning { task.terminate() }
        }
    }

    func cancel() {
        lock.withLock {
            cancelled = true
            if let child, child.isRunning { child.terminate() }
        }
    }
}

// Run only off the main queue. Input is bounded before launching a fixed-purpose child.
// Drain concurrently. A full-size preview is larger than a pipe buffer.
private final class ReplyBuffer: @unchecked Sendable {
    private let lock = NSLock()
    private var bytes = Data()
    func drain(_ file: FileHandle) {
        defer { try? file.close() }
        var result = Data()
        while result.count <= SceneModel.maxReply {
            guard let part = try? file.read(upToCount: 65536), !part.isEmpty else { break }
            result.append(part)
        }
        lock.withLock { bytes = result }
    }
    var data: Data { lock.withLock { bytes } }
}

enum SceneReader {
    static func verify(_ bytes: Data, job: ReaderJob = ReaderJob()) throws -> SceneSnapshot {
        guard bytes.count <= SceneSnapshot.maxBytes else { throw ImportFailure.limit }
        let task = Process(), input = Pipe(), output = Pipe()
        task.executableURL = Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers/IAReader")
        task.standardInput = input
        task.standardOutput = output
        task.standardError = FileHandle.nullDevice
        task.environment = [:]
        let writer = input.fileHandleForWriting
        guard fcntl(writer.fileDescriptor, F_SETNOSIGPIPE, 1) != -1 else { throw ImportFailure.helper }
        let finished = DispatchGroup()
        let reply = ReplyBuffer()
        finished.enter()
        task.terminationHandler = { _ in finished.leave() }
        try job.launch(task)
        finished.enter()
        DispatchQueue.global().async {
            reply.drain(output.fileHandleForReading)
            finished.leave()
        }
        DispatchQueue.global().async {
            defer { try? writer.close() }
            try? writer.write(contentsOf: bytes)
        }
        guard finished.wait(timeout: .now()+10) == .success else {
            job.cancel()
            throw ImportFailure.helper
        }
        guard task.terminationReason == .exit else { throw ImportFailure.helper }
        switch task.terminationStatus {
        case 0: break
        case 64: throw ImportFailure.invalid
        case 65: throw ImportFailure.profile
        case 66: throw ImportFailure.limit
        case 67: throw ImportFailure.digest
        default: throw ImportFailure.helper
        }
        return try SceneSnapshot(bytes: bytes, reply: reply.data)
    }
}
#endif
