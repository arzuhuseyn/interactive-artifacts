import Foundation

struct VideoTarget {
    let provider, url: String
    init?(_ value: String) {
        guard value.utf8.count <= 100 else { return nil }
        if value.range(of:#"\Ahttps://www\.youtube-nocookie\.com/embed/[A-Za-z0-9_-]{11}\z"#,options:.regularExpression) != nil {
            provider = "YouTube"
        } else if value.range(of:#"\Ahttps://player\.vimeo\.com/video/[1-9][0-9]{0,11}\z"#,options:.regularExpression) != nil {
            provider = "Vimeo"
        } else { return nil }
        url = value
    }
    var source: String { url + (provider == "Vimeo" ? "?dnt=1" : "") }
}
