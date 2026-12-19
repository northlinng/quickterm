import Foundation
import CryptoKit

enum ParsedKey {
    case ed25519(Curve25519.Signing.PrivateKey)
    case p256(P256.Signing.PrivateKey)
}

private struct Reader {
    let data: [UInt8]
    var pos = 0

    init(_ data: [UInt8]) { self.data = data }

    mutating func u32() throws -> Int {
        guard pos + 4 <= data.count else { throw SyncError("Ключ повреждён") }
        let v = (Int(data[pos]) << 24) | (Int(data[pos + 1]) << 16) | (Int(data[pos + 2]) << 8) | Int(data[pos + 3])
        pos += 4
        return v
    }

    mutating func bytes() throws -> [UInt8] {
        let n = try u32()
        guard pos + n <= data.count else { throw SyncError("Ключ повреждён") }
        let r = Array(data[pos..<(pos + n)])
        pos += n
        return r
    }

    mutating func string() throws -> String {
        return String(decoding: try bytes(), as: UTF8.self)
    }
}

// Разбор приватного ключа в формате OpenSSH (его создаёт десктопный QuickTerm)
// Поддержаны ed25519 и ECDSA P-256 без пароля. RSA и ключи с паролем пока нет.
enum OpenSSHKey {
    static func parse(_ pem: String) throws -> ParsedKey {
        let lines = pem.split(whereSeparator: { $0.isNewline }).map { String($0) }
        guard let first = lines.first, first.hasPrefix("-----BEGIN OPENSSH PRIVATE KEY-----") else {
            if pem.contains("BEGIN RSA PRIVATE KEY") || pem.contains("BEGIN PRIVATE KEY") {
                throw SyncError("Ключи RSA в iOS-версии пока не поддерживаются, нужен ed25519")
            }
            throw SyncError("Неизвестный формат ключа")
        }
        let b64 = lines.filter { !$0.hasPrefix("-----") }.joined()
        guard let raw = Data(base64Encoded: b64) else { throw SyncError("Ключ повреждён") }

        let magic = Array("openssh-key-v1".utf8) + [0]
        var r = Reader([UInt8](raw))
        guard r.data.count > magic.count, Array(r.data[0..<magic.count]) == magic else {
            throw SyncError("Ключ повреждён")
        }
        r.pos = magic.count

        let cipher = try r.string()
        let kdf = try r.string()
        _ = try r.bytes()
        guard cipher == "none", kdf == "none" else {
            throw SyncError("Ключ защищён паролем: такие ключи в iOS-версии пока не поддерживаются")
        }
        guard try r.u32() == 1 else { throw SyncError("В файле должен быть один ключ") }
        _ = try r.bytes()

        var p = Reader(try r.bytes())
        let check1 = try p.u32()
        let check2 = try p.u32()
        guard check1 == check2 else { throw SyncError("Ключ повреждён") }

        let type = try p.string()
        switch type {
        case "ssh-ed25519":
            _ = try p.bytes()
            let priv = try p.bytes()
            guard priv.count == 64 else { throw SyncError("Ключ повреждён") }
            let key = try Curve25519.Signing.PrivateKey(rawRepresentation: Data(priv[0..<32]))
            return .ed25519(key)
        case "ecdsa-sha2-nistp256":
            _ = try p.string()
            _ = try p.bytes()
            var scalar = try p.bytes()
            while scalar.count > 32, scalar.first == 0 { scalar.removeFirst() }
            while scalar.count < 32 { scalar.insert(0, at: 0) }
            let key = try P256.Signing.PrivateKey(rawRepresentation: Data(scalar))
            return .p256(key)
        case "ssh-rsa":
            throw SyncError("Ключи RSA в iOS-версии пока не поддерживаются, нужен ed25519")
        default:
            throw SyncError("Тип ключа \(type) в iOS-версии пока не поддерживается")
        }
    }
}
