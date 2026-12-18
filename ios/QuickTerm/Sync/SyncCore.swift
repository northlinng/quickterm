import Foundation
import CryptoKit

// Протокол синхронизации v1: см. docs/SYNC.md. Эталон: src/sync/index.js

struct SyncError: LocalizedError {
    let text: String
    init(_ text: String) { self.text = text }
    var errorDescription: String? { text }
}

// Нужен, чтобы найти ресурсы приложения и из тестов
final class AppBundle {}

enum Wordlist {
    static let words: [String] = {
        guard let url = Bundle(for: AppBundle.self).url(forResource: "wordlist-en", withExtension: "txt"),
              let text = try? String(contentsOf: url, encoding: .utf8) else { return [] }
        return text.split(whereSeparator: { $0.isNewline }).map { String($0) }
    }()

    static func ensureLoaded() throws {
        guard words.count == 2048 else { throw SyncError("Не найден список слов в приложении") }
    }

    static let index: [String: Int] = {
        var d: [String: Int] = [:]
        for (i, w) in words.enumerated() { d[w] = i }
        return d
    }()
}

struct Derived {
    let topic: String
    let key: SymmetricKey
}

struct SyncEvent {
    var time: Double
    var message: String
}

protocol SyncTransport {
    func put(topic: String, messages: [String]) async throws
    func get(topic: String) async throws -> [SyncEvent]
}

// MARK: - Фраза и ключи

enum Phrase {
    static let wordCount = 8
    static let entropyBytes = 11
    private static let salt = Data("quickterm-sync-v1".utf8)

    static func newEntropy() -> Data {
        var bytes: [UInt8] = []
        for _ in 0..<entropyBytes { bytes.append(UInt8.random(in: 0...255)) }
        return Data(bytes)
    }

    // 88 бит, по 11 бит на слово, старшие биты первыми
    static func words(from entropy: Data) -> [String] {
        let bytes = [UInt8](entropy)
        var out: [String] = []
        for i in 0..<wordCount {
            var idx = 0
            for b in 0..<11 {
                let bit = i * 11 + b
                let v = (bytes[bit / 8] >> UInt8(7 - bit % 8)) & 1
                idx = (idx << 1) | Int(v)
            }
            out.append(Wordlist.words[idx])
        }
        return out
    }

    static func entropy(from words: [String]) -> Data {
        var bytes = [UInt8](repeating: 0, count: entropyBytes)
        for (i, w) in words.enumerated() {
            let idx = Wordlist.index[w] ?? 0
            for b in 0..<11 {
                let bit = i * 11 + b
                if (idx >> (10 - b)) & 1 == 1 {
                    bytes[bit / 8] |= UInt8(1 << (7 - bit % 8))
                }
            }
        }
        return Data(bytes)
    }

    // Слова через пробел, дефис или запятую; достаточно первых 4 букв
    static func parse(_ text: String) throws -> Data {
        try Wordlist.ensureLoaded()
        let separators = CharacterSet(charactersIn: " \t\n\r,.;:_-\u{2013}\u{2014}")
        let parts = text.lowercased().components(separatedBy: separators).filter { !$0.isEmpty }
        guard parts.count == wordCount else {
            throw SyncError("Во фразе должно быть \(wordCount) слов, а у тебя \(parts.count)")
        }
        var words: [String] = []
        for p in parts {
            if Wordlist.index[p] != nil {
                words.append(p)
                continue
            }
            let hits = p.count >= 4 ? Wordlist.words.filter { $0.hasPrefix(p) } : []
            guard hits.count == 1 else { throw SyncError("Слова «\(p)» нет в списке, проверь опечатку") }
            words.append(hits[0])
        }
        return entropy(from: words)
    }

    static func derive(_ entropy: Data) -> Derived {
        func hkdf(_ info: String, _ length: Int) -> SymmetricKey {
            return HKDF<SHA256>.deriveKey(
                inputKeyMaterial: SymmetricKey(data: entropy),
                salt: salt,
                info: Data(info.utf8),
                outputByteCount: length)
        }
        let id = hkdf("id", 16).withUnsafeBytes { Data($0) }
        let hex = id.map { String(format: "%02x", $0) }.joined()
        return Derived(topic: "qtsync-" + hex, key: hkdf("key", 32))
    }
}

// MARK: - Шифрование и сообщения

enum Wire {
    static let chunkSize = 3000
    static let maxChunks = 400
    private static let aad = Data("quickterm-sync-v1".utf8)

    // 0x01 | nonce (12) | шифртекст | тег (16)
    static func seal(_ key: SymmetricKey, json: Data) throws -> Data {
        let box = try AES.GCM.seal(json, using: key, authenticating: aad)
        guard let combined = box.combined else { throw SyncError("Не удалось зашифровать данные") }
        var out = Data([1])
        out.append(combined)
        return out
    }

    static func open(_ key: SymmetricKey, blob: Data) throws -> Data {
        guard blob.count >= 1 + 12 + 16, blob[blob.startIndex] == 1 else {
            throw SyncError("Неизвестный формат данных")
        }
        do {
            let box = try AES.GCM.SealedBox(combined: blob.dropFirst())
            return try AES.GCM.open(box, using: key, authenticating: aad)
        } catch {
            throw SyncError("Не удалось расшифровать: данные повреждены или фраза не та")
        }
    }

    static func base64url(_ d: Data) -> String {
        return d.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    static func fromBase64url(_ s: String) -> Data? {
        var t = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while t.count % 4 != 0 { t += "=" }
        return Data(base64Encoded: t)
    }

    // qt1:<передача>:<номер>/<всего>:<кусок>
    static func toMessages(_ blob: Data, xfer: String? = nil) throws -> [String] {
        var id = xfer ?? ""
        if id.isEmpty {
            for _ in 0..<4 { id += String(format: "%02x", UInt8.random(in: 0...255)) }
        }
        let chars = Array(base64url(blob))
        var parts: [String] = []
        var i = 0
        while i < chars.count {
            parts.append(String(chars[i..<min(i + chunkSize, chars.count)]))
            i += chunkSize
        }
        guard parts.count <= maxChunks else { throw SyncError("Данных слишком много для синхронизации") }
        var out: [String] = []
        for (n, p) in parts.enumerated() {
            out.append("qt1:\(id):\(n + 1)/\(parts.count):\(p)")
        }
        return out
    }

    private struct Group {
        var n: Int
        var parts: [Int: String] = [:]
        var time: Double = 0
    }

    // Самая свежая полная передача из кэша топика; мусор и неполные группы пропускаются
    static func fromMessages(_ events: [SyncEvent]) -> Data? {
        var groups: [String: Group] = [:]
        for e in events {
            let f = e.message.split(separator: ":", maxSplits: 3, omittingEmptySubsequences: false)
            guard f.count == 4, f[0] == "qt1", f[1].count == 8, f[1].allSatisfy({ $0.isHexDigit }) else { continue }
            let ixn = f[2].split(separator: "/")
            guard ixn.count == 2, let i = Int(ixn[0]), let n = Int(ixn[1]),
                  n >= 1, n <= maxChunks, i >= 1, i <= n else { continue }
            let data = String(f[3])
            guard !data.isEmpty,
                  data.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-" || $0 == "_") }) else { continue }
            let key = String(f[1])
            var g = groups[key] ?? Group(n: n)
            if g.n != n { continue }
            g.parts[i] = data
            g.time = max(g.time, e.time)
            groups[key] = g
        }
        let complete = groups.values.filter { $0.parts.count == $0.n }.sorted { $0.time > $1.time }
        guard let best = complete.first else { return nil }
        var joined = ""
        for k in 1...best.n { joined += best.parts[k] ?? "" }
        return fromBase64url(joined)
    }
}

// MARK: - Верхний уровень

enum SyncClient {
    static func send(_ bundle: WireBundle, transport: SyncTransport) async throws -> String {
        try Wordlist.ensureLoaded()
        let entropy = Phrase.newEntropy()
        let derived = Phrase.derive(entropy)
        let json = try JSONEncoder().encode(bundle)
        let blob = try Wire.seal(derived.key, json: json)
        try await transport.put(topic: derived.topic, messages: try Wire.toMessages(blob))
        return Phrase.words(from: entropy).joined(separator: "-")
    }

    static func receive(phrase: String, transport: SyncTransport,
                        tries: Int = 3, delaySeconds: Double = 2) async throws -> WireBundle {
        let derived = Phrase.derive(try Phrase.parse(phrase))
        for attempt in 0..<tries {
            let events = try await transport.get(topic: derived.topic)
            if let blob = Wire.fromMessages(events) {
                let json = try Wire.open(derived.key, blob: blob)
                do {
                    return try JSONDecoder().decode(WireBundle.self, from: json)
                } catch {
                    throw SyncError("Пакет повреждён или от другой версии QuickTerm")
                }
            }
            if attempt < tries - 1 {
                try await Task.sleep(nanoseconds: UInt64(delaySeconds * 1_000_000_000))
            }
        }
        throw SyncError("По этой фразе ничего не нашлось. Проверь слова, нажато ли «Отправить» на первом устройстве и не прошло ли больше пары часов")
    }
}
