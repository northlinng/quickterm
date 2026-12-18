import XCTest
import CryptoKit
@testable import QuickTerm

// Ключи сгенерированы той же библиотекой ssh2, что и в десктопном QuickTerm (ios/QuickTermTests/keys.json)
final class SSHKeyTests: XCTestCase {
    private func keys() throws -> [String: [String: String]] {
        let url = Bundle(for: SSHKeyTests.self).url(forResource: "keys", withExtension: "json")!
        return try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as! [String: [String: String]]
    }

    // Публичный ключ из строки "ssh-xxx BASE64 comment": разбираем блоб и возвращаем последнюю строку-поле
    private func lastField(_ publicLine: String) -> [UInt8] {
        let blob = [UInt8](Data(base64Encoded: String(publicLine.split(separator: " ")[1]))!)
        var pos = 0
        var last: [UInt8] = []
        while pos + 4 <= blob.count {
            let n = (Int(blob[pos]) << 24) | (Int(blob[pos + 1]) << 16) | (Int(blob[pos + 2]) << 8) | Int(blob[pos + 3])
            pos += 4
            last = Array(blob[pos..<(pos + n)])
            pos += n
        }
        return last
    }

    func testEd25519() throws {
        let k = try keys()["ed"]!
        guard case .ed25519(let key) = try OpenSSHKey.parse(k["private"]!) else { return XCTFail("не ed25519") }
        XCTAssertEqual([UInt8](key.publicKey.rawRepresentation), lastField(k["public"]!))
    }

    func testP256() throws {
        let k = try keys()["p256"]!
        guard case .p256(let key) = try OpenSSHKey.parse(k["private"]!) else { return XCTFail("не P-256") }
        XCTAssertEqual([UInt8](key.publicKey.x963Representation), lastField(k["public"]!))
    }

    func testEncryptedKeyRejected() throws {
        XCTAssertThrowsError(try OpenSSHKey.parse(try keys()["enc"]!["private"]!)) { error in
            XCTAssertTrue(error.localizedDescription.contains("паролем"))
        }
    }

    func testRSARejected() throws {
        XCTAssertThrowsError(try OpenSSHKey.parse(try keys()["rsa"]!["private"]!)) { error in
            XCTAssertTrue(error.localizedDescription.contains("RSA"))
        }
    }

    func testGarbageRejected() {
        XCTAssertThrowsError(try OpenSSHKey.parse("не ключ"))
        XCTAssertThrowsError(try OpenSSHKey.parse("-----BEGIN OPENSSH PRIVATE KEY-----\nAAAA\n-----END OPENSSH PRIVATE KEY-----"))
    }
}
