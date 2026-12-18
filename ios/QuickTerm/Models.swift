import Foundation

// Целое, которое в пакете может прийти и числом, и строкой ("22"): поля форм в десктопной версии строковые
struct FlexInt: Codable, Equatable {
    var value: Int?

    init(_ value: Int?) { self.value = value }

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() {
            value = nil
        } else if let i = try? c.decode(Int.self) {
            value = i
        } else if let s = try? c.decode(String.self) {
            value = Int(s.trimmingCharacters(in: .whitespaces))
        } else {
            value = nil
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        if let v = value { try c.encode(v) } else { try c.encodeNil() }
    }
}

// MARK: - Локальное хранилище (секреты лежат отдельно, в Keychain)

struct Host: Codable, Identifiable, Equatable {
    var id: String
    var name: String
    var host: String
    var port: Int?
    var user: String
    var keyId: String?
    var startSnippet: String?
    var color: String?
    var group: String?
    var tags: String?

    var displayPort: Int { port ?? 22 }
}

struct KeyMeta: Codable, Identifiable, Equatable {
    var id: String
    var name: String
    var type: String
    var pub: String
}

struct Snippet: Codable, Identifiable, Equatable {
    var title: String
    var cmd: String
    var id: String { title }
}

struct Rule: Codable, Identifiable, Equatable {
    var id: String
    var name: String
    var hostId: String
    var type: String
    var srcPort: Int?
    var dstHost: String
    var dstPort: Int?
}

struct Snapshot: Codable, Equatable {
    var hosts: [Host] = []
    var keys: [KeyMeta] = []
    var snippets: [Snippet] = []
    var rules: [Rule] = []
    var known: [String: String] = [:]
}

// MARK: - Пакет синхронизации (docs/SYNC.md)

struct WireHost: Codable {
    var id: String
    var name: String
    var host: String
    var port: FlexInt?
    var user: String?
    var password: String?
    var keyId: String?
    var startSnippet: String?
    var color: String?
    var group: String?
    var tags: String?
}

struct WireKey: Codable {
    var id: String
    var name: String?
    var type: String?
    var pub: String?
    var priv: String
    var passphrase: String?

    enum CodingKeys: String, CodingKey {
        case id, name, type, pub, passphrase
        case priv = "private"
    }
}

struct WireSnippet: Codable {
    var title: String
    var cmd: String
}

struct WireRule: Codable {
    var id: String
    var name: String?
    var hostId: String?
    var type: String?
    var srcPort: FlexInt?
    var dstHost: String?
    var dstPort: FlexInt?
}

struct WireBundle: Codable {
    var v: Int
    var created: Double?
    var hosts: [WireHost]
    var keys: [WireKey]
    var snippets: [WireSnippet]
    var rules: [WireRule]
    var known: [String: String]
}
