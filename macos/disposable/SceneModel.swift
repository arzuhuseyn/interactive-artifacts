import Foundation

// Decode only normalized models from the verified reader.
struct SceneModel {
    static let maxReply = 1_400_000
    struct Page: Decodable {
        struct Button: Decodable { let id, label: String }
        let heading, source: String
        let buttons: [Button]
    }
    struct Layout: Decodable {
        let page: Page?
        let display, output: String
    }
    struct Document: Decodable {
        let accessHints: [String]?
        let origins: [String]?
        let project: String?
        let publisher: String?
        let rgba: Data?
        let packageID: String?
        let profile, title, description: String
        let scene: Layout
    }
    let document: Document
    var web: Bool { ["offline-web","web"].contains(document.profile) }
    private static func plain(_ text: String, _ limit: Int) -> Bool {
        guard text.unicodeScalars.count <= limit,
              !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return false }
        return text.unicodeScalars.allSatisfy {
            switch $0.value {
            case 0...31, 60, 62, 127...159, 0x061c, 0x200b...0x200f, 0x2028...0x202e,
                 0x2060...0x206f, 0xfeff: return false
            default: return true
            }
        }
    }

    init?(_ bytes: Data) {
        guard bytes.count <= Self.maxReply, let doc = try? JSONDecoder().decode(Document.self, from: bytes),
              Self.plain(doc.title, 100), Self.plain(doc.description, 500), Self.plain(doc.scene.output, doc.scene.page == nil ? 48 : 128) else { return nil }
        if let project = doc.project, doc.publisher == nil || !Self.plain(project,64) { return nil }
        if let key = doc.publisher, key.utf8.count != 64 || !key.utf8.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) }) { return nil }
        if let rgba = doc.rgba, rgba.count != 640 * 400 * 4 { return nil }
        if let page = doc.scene.page {
            guard doc.profile == "isolated-html-v1", doc.scene.display == "interactive", Self.plain(page.heading, 64), (1...2048).contains(page.source.utf8.count),
                  !page.source.utf8.contains(0), (1...4).contains(page.buttons.count),
                  Set(page.buttons.map(\.id)).count == page.buttons.count,
                  page.buttons.allSatisfy({ (1...16).contains($0.id.utf8.count)
                      && $0.id.utf8.allSatisfy({ (97...122).contains($0) }) && Self.plain($0.label, 32) })
            else { return nil }
        } else {
            guard ["offline-web","web"].contains(doc.profile), Self.plain(doc.scene.display, 32) else { return nil }
        }
        document = doc
    }
}
