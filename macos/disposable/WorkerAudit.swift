import Foundation
import JavaScriptCore
import Darwin

// This file and all dispatch to it are excluded from the player helper.
func testWorker(_ message: String) throws {
    func send(_ text: String) throws { try FileHandle.standardOutput.write(contentsOf: Data(text.utf8)) }
    func denied(_ code: Int32) -> Bool { code == EPERM || code == EACCES }
    if message == "audit:busy" {
        let context = JSContext()!
        guard context.evaluateScript("let n=0; for(let i=0;i<100000;i++) n++; n")?.toInt32() == 100000 else { exit(68) }
        try send("started")
        context.evaluateScript("while(true) {}")
        exit(68)
    }
    if message == "audit:crash" { _exit(71) }
    if message == "audit:oversized" { try send(String(repeating: "x", count: 300)); return }
    if message == "audit:globals" {
        let context = JSContext()!
        let value = context.evaluateScript("""
            ['fetch','XMLHttpRequest','WebSocket','document','window','localStorage','require',
             'process','File','webkit','Worker','navigator'].every(k => typeof globalThis[k] === 'undefined')
        """)
        if value?.toBool() != true { exit(69) }
        try send("absent")
        return
    }
    if message.hasPrefix("audit:file:") {
        let path = String(message.dropFirst("audit:file:".count))
        guard path.hasSuffix("/ia-worker-canary.txt") else { exit(64) }
        for mode in [O_RDONLY, O_WRONLY] {
            let fd = open(path,mode)
            guard fd == -1, denied(errno) else { exit(72) }
        }
        try send("denied")
        return
    }
    let parts = message.split(separator: ":")
    guard parts.count == 3, let port = UInt16(parts[2]) else { exit(64) }
    let tcp = parts[1] == "tcp"
    let fd = socket(AF_INET, tcp ? SOCK_STREAM : SOCK_DGRAM, 0)
    if fd < 0 {
        guard denied(errno) else { exit(73) }
    } else {
        defer { close(fd) }
        var addr = sockaddr_in()
        addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        addr.sin_family = sa_family_t(AF_INET)
        addr.sin_port = port.bigEndian
        addr.sin_addr.s_addr = inet_addr("127.0.0.1")
        let rc = withUnsafePointer(to: &addr) { p in
            p.withMemoryRebound(to: sockaddr.self, capacity: 1) { dest in
                tcp ? Int(connect(fd, dest, socklen_t(MemoryLayout<sockaddr_in>.size))) :
                sendto(fd, "probe", 5, 0, dest, socklen_t(MemoryLayout<sockaddr_in>.size))
            }
        }
        guard rc == -1, denied(errno) else { exit(74) }
    }
    try send("denied")
}
