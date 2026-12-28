import Foundation

enum Example: String, Codable, CaseIterable {
    case gravity, capacity
    var title: String { self == .gravity ? "Gravity Lab" : "Capacity Desk" }
}

struct Calculation: Codable {
    let example: Example
    let first: String
    let second: String

    var valid: Bool {
        let fields = [first, second]
        guard fields.allSatisfy({ field in
            field.utf8.count <= 20 && field.utf8.allSatisfy { (48...57).contains($0) || $0 == 46 || $0 == 45 }
        }) else { return false }
        if example == .gravity {
            guard let radius = Double(first), (0.5...2).contains(radius), second.isEmpty else { return false }
        }
        return true
    }
}

enum Wire {
    static let maxBytes = 256
    static func decode(_ data: Data) -> String? {
        guard !data.isEmpty, data.count <= maxBytes, let text = String(data: data, encoding: .utf8),
              text.unicodeScalars.allSatisfy({ (32...126).contains($0.value) || "×·²".unicodeScalars.contains($0) })
        else { return nil }
        return text
    }
}
