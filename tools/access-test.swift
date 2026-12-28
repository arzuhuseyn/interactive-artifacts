import Foundation
@main struct AccessTests {
    static func main() async {
        let embed = "https://www.youtube-nocookie.com/embed/IA_test-001"
        precondition(VideoTarget(embed)?.provider == "YouTube")
        precondition(VideoTarget("https://player.vimeo.com/video/1")?.source == "https://player.vimeo.com/video/1?dnt=1")
        for invalid in [embed+"?x=1",embed+"#x",embed+"\n",embed+"/",embed+"X","https://player.vimeo.com/video/../1","http://player.vimeo.com/video/1","https://127.0.0.1/"] {
            precondition(VideoTarget(invalid) == nil)
        }
        let safe = AccessURL.parse("https://example.com/")!
        for value in ["http://example.com/", "https://127.0.0.1/", "https://localhost/", "https://host.local/",
                      "https://example.com@attacker.com/", "https://example.com:8080/", "https://example.com/\nX-Bad: 1",
                      "https://example.com/#fragment", "https://[::1]/"] {
            precondition(AccessURL.parse(value) == nil,value)
        }
        for value in ["10.1.1.1","127.0.0.1","172.16.0.1","192.168.1.2","169.254.169.254","0.0.0.0"] {
            precondition(WebRequest.address(value) == nil)
        }
        func body(_ status:String,_ message:String) -> String? {
            WebRequest.body(Data("HTTP/1.1 \(status)\r\n\r\n\(message)".utf8))
        }
        precondition(body("302 Found","redirect") == nil)
        precondition(body("200 OK","test") == "test")
        precondition(body("200 OK",String(repeating:"x",count:32769)) == nil)
        print("PASS HTTPS policy and bounded text replies")
        if CommandLine.arguments.contains("--online") {
            alarm(20)
            guard let text = await WebRequest.fetch(safe), text.contains("Example Domain") else { exit(1) }
            print("PASS example.com public HTTPS GET")
        }
    }
}
