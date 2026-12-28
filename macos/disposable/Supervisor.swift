import Foundation

struct ScriptAction: Encodable {
    let source, value: String
    let buttons: [String]
    let click: Int
}

// Main queue owns the active process. A reply is accepted only from that instance.
final class Supervisor {
    private(set) var active: Process?

    func stop() {
        let old = active
        active = nil
        if let old, old.isRunning { old.terminate() }
    }

    func calculate(_ request: Calculation, reply: @escaping (String?) -> Void) {
        guard request.valid, let data = try? JSONEncoder().encode(request) else {
            stop()
            reply(nil)
            return
        }
        run(data, reply: reply)
    }

    func script(_ action: ScriptAction, reply: @escaping (String?) -> Void) {
        guard let data = try? JSONEncoder().encode(action) else { reply(nil); return }
        run(data, runtime: true, reply: reply)
    }

    func run(_ data: Data, runtime: Bool = false, reply: @escaping (String?) -> Void) {
        stop()
        guard data.count <= (runtime ? 6144 : Wire.maxBytes) else { reply(nil); return }
        let task = Process()
        let input = Pipe(), output = Pipe()
        task.executableURL = Bundle.main.bundleURL.appendingPathComponent(runtime ? "Contents/Helpers/IARuntime" : "Contents/Helpers/IAWorker")
        task.standardInput = input
        task.standardOutput = output
        task.standardError = FileHandle.nullDevice
        task.environment = [:]
        task.terminationHandler = { [weak self] ended in
            let bytes = output.fileHandleForReading.readData(ofLength: Wire.maxBytes + 1)
            DispatchQueue.main.async {
                guard let self, self.active === ended else { return }
                self.active = nil
                guard ended.terminationReason == .exit, ended.terminationStatus == 0,
                      let text = Wire.decode(bytes), !runtime || (bytes.count <= 128 &&
                      bytes.allSatisfy({ (32...126).contains($0) && $0 != 60 && $0 != 62 }) &&
                      !text.trimmingCharacters(in: .whitespaces).isEmpty) else { reply(nil); return }
                reply(text)
            }
        }
        do {
            let writer = input.fileHandleForWriting
            guard fcntl(writer.fileDescriptor, F_SETNOSIGPIPE, 1) != -1 else { reply(nil); return }
            try task.run()
            active = task
            DispatchQueue.global().async {
                defer { try? writer.close() }
                try? writer.write(contentsOf: data)
            }
        } catch { reply(nil); return }
        DispatchQueue.main.asyncAfter(deadline: .now()+1) { [weak self, weak task] in
            guard let self, let task, self.active === task else { return }
            self.stop()
            reply(nil)
        }
    }

    deinit { stop() }
}
