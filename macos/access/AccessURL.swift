import Foundation
enum AccessURL {
    static func parse(_ value:String) -> URL? {
        guard value.count <= 1024, value.hasPrefix("https://"),
              value.utf8.allSatisfy({ (33...126).contains($0) }),
              let url = URL(string:value), url.absoluteString == value,
              let host = url.host, host.contains("."), host == host.lowercased(),
              host.split(separator:".",omittingEmptySubsequences:false).allSatisfy({ !$0.isEmpty && $0.count <= 63 }),
              !host.hasSuffix(".local"), !host.hasSuffix(".localhost"),
              host.last?.isLetter == true,
              host.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "." || $0 == "-") }),
              value.dropFirst(8).split(separator:"/",maxSplits:1).first == Substring(host),
              url.user == nil, url.password == nil, url.port == nil, url.fragment == nil else { return nil }
        return url
    }
}

@objc(IAAccessProtocol) protocol AccessProtocol {
    func perform(_ operation:String, value:String, reply:@escaping (String?) -> Void)
}
