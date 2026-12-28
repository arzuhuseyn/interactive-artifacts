import SwiftUI

// Only the embedded engine launcher can return the private socket.
@MainActor
final class Surface {
    private var peer: Int32 = -1
    private var active = false
    private var output = Data()
    private var writable: DispatchSourceWrite?
    var onMessage: ((UInt32, [String:Any]) -> Void)?
    var onConnect: (() -> Void)?
    var onFrame: ((UInt32, CGImage) -> Void)?
    var onFailure: (() -> Void)?

    func begin(_ handle:FileHandle) {
        let client = dup(handle.fileDescriptor)
        guard client >= 0 else { onFailure?(); return }
        var yes: Int32 = 1
        guard setsockopt(client, SOL_SOCKET, SO_NOSIGPIPE, &yes, 4) == 0 else {
            close(client); onFailure?(); return
        }
        peer = client
        active = true
        var capacity: Int32 = 2 * 1024 * 1024
        _ = setsockopt(peer, SOL_SOCKET, SO_RCVBUF, &capacity, 4)
        let fd = peer
        DispatchQueue.global(qos: .userInteractive).async { [weak self] in
            defer { close(fd) }
            var marker: UInt8 = 0
            guard recv(fd,&marker,1,0) == 1, marker == 82 else {
                DispatchQueue.main.sync { [weak self] in self?.onFailure?() }
                return
            }
            DispatchQueue.main.sync { [weak self] in self?.onConnect?() }
            while let (id, packet) = Self.readFrame(fd) {
                let more = DispatchQueue.main.sync { [weak self] in
                    guard let self, self.active else { return false }
                    switch packet {
                    case .frame(let image):
                        self.onFrame?(id, image)
                        self.send(["type":"ack","id":id])
                    case .message(let data):
                        if let record = try? JSONSerialization.jsonObject(with: data) as? [String:Any] {
                            self.onMessage?(id, record)
                        }
                    }
                    return self.active
                }
                if !more { return }
            }
            DispatchQueue.main.sync { [weak self] in
                guard let self, self.active else { return }
                self.onFailure?()
            }
        }
    }

    private enum Packet { case frame(CGImage), message(Data) }
    nonisolated private static func readFrame(_ fd: Int32) -> (UInt32, Packet)? {
        func receive(_ buffer: UnsafeMutableRawPointer, _ count: Int) -> Bool {
            var offset = 0
            while offset < count {
                let n = recv(fd, buffer.advanced(by: offset), count-offset, 0)
                if n < 0 && errno == EINTR { continue }
                guard n > 0 else { return false }
                offset += n
            }
            return true
        }
        var header = [UInt32](repeating: 0, count: 3)
        guard receive(&header, 12) else { return nil }
        let w = Int(header[0]), h = Int(header[1])
        if w == 0 && (1...1420000).contains(h) {
            var data = Data(count: h)
            guard data.withUnsafeMutableBytes({ receive($0.baseAddress!, h) }) else { return nil }
            return (header[2], .message(data))
        }
        guard (1...4096).contains(w), (1...4096).contains(h) else { return nil }
        let count = w * h * 4
        guard let pixels = malloc(count) else { return nil }
        guard receive(pixels, count),
              let source = CGDataProvider(dataInfo: nil, data: pixels, size: count,
                  releaseData: { _, bytes, _ in free(UnsafeMutableRawPointer(mutating: bytes)) }) else {
            free(pixels)
            return nil
        }
        guard let image = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w*4,
                       space: CGColorSpaceCreateDeviceRGB(),
                       bitmapInfo: [.byteOrder32Little, CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedFirst.rawValue)],
                       provider: source, decode: nil, shouldInterpolate: true, intent: .defaultIntent) else { return nil }
        return (header[2], .frame(image))
    }

    // A package can be larger than the socket send buffer. Resume short
    // writes on readiness, without blocking input or losing event boundaries.
    func send(_ event: [String:Any], archive:Data = Data()) {
        guard active, let data = try? JSONSerialization.data(withJSONObject: event, options: .withoutEscapingSlashes) else { return }
        guard data.count < 1420000, archive.count <= SceneSnapshot.maxBytes,
              output.count + data.count + archive.count < 2 * SceneSnapshot.maxBytes + 1048576 else { onFailure?(); return }
        output.append(data)
        output.append(10)
        output.append(archive)
        if writable == nil { flush() }
    }

    private func flush() {
        guard active else { return }
        while !output.isEmpty {
            let n = output.withUnsafeBytes { Darwin.send(peer, $0.baseAddress, $0.count, MSG_DONTWAIT) }
            if n > 0 { output.removeFirst(n); continue }
            if n < 0 && errno == EINTR { continue }
            guard n < 0 && errno == EAGAIN else { onFailure?(); return }
            if writable == nil {
                let source = DispatchSource.makeWriteSource(fileDescriptor: peer, queue: .main)
                source.setEventHandler { [weak self] in self?.flush() }
                writable = source
                source.resume()
            }
            return
        }
        writable?.cancel()
        writable = nil
    }

    func stop() {
        writable?.cancel()
        writable = nil
        output = Data()
        if peer >= 0 {
            shutdown(peer, SHUT_RDWR)
            if !active { close(peer) }
        }
        active = false
        peer = -1
    }
}
