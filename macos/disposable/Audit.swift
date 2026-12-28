import Foundation

@main
final class Audit {
    let host = Supervisor()
    var ids = Set<Int32>()
    var checks: [(String,String?)] = []
    var timed: Process?
    var runtime = false
    static func main() {
        let audit = Audit()
        DispatchQueue.main.asyncAfter(deadline: .now()+30) { audit.fail("test deadline") }
        audit.startTests()
        dispatchMain()
    }

    func fail(_ text: String) -> Never {
        print("FAIL", text)
        exit(1)
    }
    func startTests() {
        guard let port = UInt16(ProcessInfo.processInfo.environment["IA_TEST_PORT"] ?? "") else { fail("port") }
        let canary = Bundle.main.bundleURL.deletingLastPathComponent().appendingPathComponent("ia-worker-canary.txt").path
        checks = [("audit:tcp:\(port)", "denied"), ("audit:udp:\(port)", "denied"),
                  ("audit:file:\(canary)", "denied"), ("audit:globals", "absent"),
                  ("audit:oversized",nil), ("audit:crash",nil), ("invalid",nil)]
        if runtime { checks = Array(checks.prefix(3)) }
        runNext()
    }

    func runNext() {
        guard !checks.isEmpty else { stopTest(); return }
        let (command, expected) = checks.removeFirst()
        host.run(Data(command.utf8), runtime: runtime) { result in
            guard result == expected else { self.fail(String(command.prefix(11)) + " unexpected result") }
            print("PASS", command.split(separator: ":").prefix(2).joined(separator: ":"), result ?? "rejected")
            self.runNext()
        }
        record()
    }

    func record() {
        guard let pid = host.active?.processIdentifier, ids.insert(pid).inserted else { fail("worker launch or reuse") }
    }

    func stopTest() {
        if runtime {
            host.script(ScriptAction(source: "while(true) {}", value: "0", buttons: ["test"], click: 0)) { _ in
                self.fail("cancelled script reply")
            }
        } else {
            host.run(Data("audit:busy".utf8)) { _ in self.fail("cancelled reply") }
        }
        record()
        let child = host.active!
        guard let pipe = child.standardOutput as? Pipe,
              pipe.fileHandleForReading.readData(ofLength:7) == Data("started".utf8) else {
            fail("No JavaScript startup marker")
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+0.15) {
            guard child.isRunning else { self.fail("workload not running") }
            let start = ProcessInfo.processInfo.systemUptime
            self.host.stop()
            self.waitForExit(child, start)
        }
    }

    func waitForExit(_ child: Process, _ since: Double) {
        let elapsed = ProcessInfo.processInfo.systemUptime - since
        if elapsed > 2 { fail("Stop exceeded 2s") }
        if child.isRunning {
            DispatchQueue.main.asyncAfter(deadline:.now()+0.01) { self.waitForExit(child, since) }
            return
        }
        guard child.terminationReason == .uncaughtSignal else { fail("unexpected termination") }
        print("PASS Stop ms", Int(elapsed*1000), "signal", child.terminationStatus)
        if runtime {
            print("PASS isolated runtime Stop and sandbox checks")
            cycle(0)
            return
        }
        let started = ProcessInfo.processInfo.systemUptime
        host.run(Data("audit:busy".utf8)) { result in
            let duration = ProcessInfo.processInfo.systemUptime - started
            guard result == nil, duration >= 1, duration < 2 else { self.fail("deadline") }
            print("PASS timeout ms", Int(duration*1000))
            DispatchQueue.main.asyncAfter(deadline:.now()+0.2) {
                guard self.timed?.isRunning == false else { self.fail("Timed out worker survived") }
                self.runtime = true
                print("Testing isolated HTML runtime")
                self.startTests()
            }
        }
        timed = host.active
        record()
    }

    func cycle(_ i: Int) {
        let cases: [(Calculation,String)] = [
            (Calculation(example:.gravity,first:"1",second:""),"1.0 × Earth radius · 9.82 m/s²"),
            (Calculation(example:.gravity,first:"2",second:""),"2.0 × Earth radius · 2.45 m/s²"),
            (Calculation(example:.capacity,first:"10000",second:"2"),"19.53 GiB/day"),
            (Calculation(example:.capacity,first:"10000",second:"-1"),"Enter a whole launch count and a size from 0 to 16 MiB.")
        ]
        if i == 60 {
            print("PASS 60 calculations,",ids.count,"distinct processes")
            print("DONE")
            exit(0)
        }
        let (request,expected) = cases[i % cases.count]
        host.calculate(request) { result in
            guard result == expected else { self.fail("calculation \(i)") }
            self.cycle(i+1)
        }
        record()
    }
}
