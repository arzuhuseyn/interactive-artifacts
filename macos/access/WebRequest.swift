import Foundation
import Network

// Pin the connection to the checked address, retaining TLS verification for the original host.
enum WebRequest {
    static func address(_ host:String) -> IPv4Address? {
        var list: UnsafeMutablePointer<addrinfo>?
        guard getaddrinfo(host,nil,nil,&list) == 0 else { return nil }
        defer { freeaddrinfo(list) }
        var node = list
        while let record = node?.pointee {
            node = record.ai_next
            guard record.ai_family == AF_INET else { continue }
            let ipv4 = record.ai_addr.withMemoryRebound(to:sockaddr_in.self,capacity:1) { $0.pointee.sin_addr }
            guard let ip = IPv4Address(withUnsafeBytes(of:ipv4) { Data($0) }) else { continue }
            let a = ip.rawValue[0], b = ip.rawValue[1]
            guard ![0,10,127].contains(a), a < 224,
                  !(a == 100 && (64...127).contains(b)), !(a == 169 && b == 254),
                  !(a == 172 && (16...31).contains(b)), !(a == 192 && [0,168].contains(b)),
                  !(a == 198 && [18,19,51].contains(b)), !(a == 203 && b == 0) else { continue }
            return ip
        }
        return nil
    }

    static func fetch(_ url:URL) async -> String? {
        guard let host = url.host, let ip = address(host) else { return nil }
        let tls = NWProtocolTLS.Options()
        sec_protocol_options_set_tls_server_name(tls.securityProtocolOptions,host)
        let connection = NWConnection(host:.ipv4(ip),port:.https,using:NWParameters(tls:tls))
        defer { connection.cancel() }
        return await withTaskCancellationHandler(operation:{
            guard !Task.isCancelled else { return nil }
            return await read(connection,host,url)
        },onCancel:{ connection.cancel() })
    }

    private static func read(_ connection:NWConnection,_ host:String,_ url:URL) async -> String? {
        connection.start(queue:DispatchQueue(label:"ia.https"))
        let path = url.absoluteString.dropFirst(host.count+8)
        let request = "GET \(path.isEmpty ? "/" : String(path)) HTTP/1.0\r\nHost: \(host)\r\nConnection: close\r\nAccept-Encoding: identity\r\n\r\n"
        let sent = await withCheckedContinuation { reply in
            connection.send(content:Data(request.utf8),completion:.contentProcessed { error in reply.resume(returning:error == nil) })
        }
        guard sent else { return nil }
        var bytes = Data()
        while bytes.count < 49152 {
            let (part,done) = await withCheckedContinuation { reply in
                connection.receive(minimumIncompleteLength:1,maximumLength:8192) { data,_,end,error in
                    reply.resume(returning:(error == nil ? data : nil,end))
                }
            }
            if let part { bytes.append(part) }
            else if !done { return nil }
            if done { return body(bytes) }
        }
        return nil
    }

    static func body(_ bytes:Data) -> String? {
        guard let cut = bytes.range(of:Data("\r\n\r\n".utf8)), cut.lowerBound <= 16384,
              let header = String(data:bytes[..<cut.lowerBound],encoding:.utf8),
              header.hasPrefix("HTTP/1.1 200 ") || header.hasPrefix("HTTP/1.0 200 "),
              !header.lowercased().contains("transfer-encoding:") else { return nil }
        let data = bytes[cut.upperBound...]
        guard data.count <= 32768 else { return nil }
        return String(data:data,encoding:.utf8)
    }
}
