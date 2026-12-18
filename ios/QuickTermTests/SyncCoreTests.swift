import XCTest
import CryptoKit
@testable import QuickTerm

// Векторы из docs/SYNC.md и фикстура, зашифрованная Node-реализацией (ios/scripts/make-fixture.js)
final class SyncCoreTests: XCTestCase {
    private let vectorEntropy = Data([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])

    private func fixture() throws -> [String: Any] {
        let url = Bundle(for: SyncCoreTests.self).url(forResource: "fixture", withExtension: "json")!
        return try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as! [String: Any]
    }

    func testWordlist() throws {
        XCTAssertEqual(Wordlist.words.count, 2048)
        let url = Bundle(for: AppBundle.self).url(forResource: "wordlist-en", withExtension: "txt")!
        let hash = SHA256.hash(data: try Data(contentsOf: url)).map { String(format: "%02x", $0) }.joined()
        XCTAssertEqual(hash, "2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda")
    }

    func testVector() {
        XCTAssertEqual(Phrase.words(from: vectorEntropy).joined(separator: "-"),
                       "abandon-amount-liar-amount-expire-adjust-cage-candy")
        let d = Phrase.derive(vectorEntropy)
        XCTAssertEqual(d.topic, "qtsync-866a13b3ba81c2591d409932000e001f")
        let keyHex = d.key.withUnsafeBytes { Data($0) }.map { String(format: "%02x", $0) }.joined()
        XCTAssertEqual(keyHex, "588641d059286a517675fcb89b190aab2c30150d29351331f3ed2b07e75411f0")
    }

    func testWordsRoundTrip() {
        for _ in 0..<200 {
            let e = Phrase.newEntropy()
            XCTAssertEqual(Phrase.entropy(from: Phrase.words(from: e)), e)
        }
    }

    func testParse() throws {
        let phrase = "abandon-amount-liar-amount-expire-adjust-cage-candy"
        XCTAssertEqual(try Phrase.parse(phrase), vectorEntropy)
        XCTAssertEqual(try Phrase.parse("  Abandon amount, LIAR amount expire adjust cage candy "), vectorEntropy)
        XCTAssertEqual(try Phrase.parse("aban-amou-liar-amou-expi-adju-cage-cand"), vectorEntropy)
        XCTAssertEqual(try Phrase.parse("abandon\u{2013}amount\u{2013}liar\u{2013}amount\u{2013}expire\u{2013}adjust\u{2013}cage\u{2013}candy"), vectorEntropy)
        XCTAssertThrowsError(try Phrase.parse("abandon amount"))
        XCTAssertThrowsError(try Phrase.parse("abandon amount liar amount expire adjust cage candyy"))
        XCTAssertThrowsError(try Phrase.parse("abandon amount liar amount expire adjust cage cag"))
    }

    func testSealOpen() throws {
        let key = Phrase.derive(vectorEntropy).key
        let blob = try Wire.seal(key, json: Data("{\"a\":1}".utf8))
        XCTAssertEqual(String(decoding: try Wire.open(key, blob: blob), as: UTF8.self), "{\"a\":1}")
        var bad = blob
        bad[20] ^= 1
        XCTAssertThrowsError(try Wire.open(key, blob: bad))
        XCTAssertThrowsError(try Wire.open(Phrase.derive(Phrase.newEntropy()).key, blob: blob))
    }

    func testMessages() throws {
        let blob = Data((0..<20000).map { _ in UInt8.random(in: 0...255) })
        let msgs = try Wire.toMessages(blob, xfer: "aaaaaaaa")
        XCTAssertGreaterThan(msgs.count, 1)
        for m in msgs { XCTAssertLessThan(m.utf8.count, 4096) }
        let events = msgs.reversed().map { SyncEvent(time: 100, message: $0) }
        XCTAssertEqual(Wire.fromMessages(events), blob)
        XCTAssertNil(Wire.fromMessages([SyncEvent(time: 1, message: "мусор"), SyncEvent(time: 1, message: "qt1:zzzzzzzz:1/1:abc")]))
    }

    // Пакет из Node расшифровывается и разбирается так же
    func testNodeFixture() throws {
        let fx = try fixture()
        let phrase = fx["phrase"] as! String
        let derived = Phrase.derive(try Phrase.parse(phrase))
        XCTAssertEqual(derived.topic, fx["topic"] as! String)

        let messages = fx["messages"] as! [String]
        XCTAssertGreaterThan(messages.count, 1)
        let blob = Wire.fromMessages(messages.map { SyncEvent(time: 1, message: $0) })
        XCTAssertNotNil(blob)
        let json = try Wire.open(derived.key, blob: blob!)

        let got = try JSONSerialization.jsonObject(with: json) as! NSDictionary
        XCTAssertEqual(got, fx["bundle"] as! NSDictionary)

        let bundle = try JSONDecoder().decode(WireBundle.self, from: json)
        XCTAssertEqual(bundle.hosts.count, 3)
        XCTAssertEqual(bundle.hosts[0].port?.value, 22)       // порт строкой "22"
        XCTAssertEqual(bundle.hosts[1].port?.value, 2222)     // порт числом
        XCTAssertNil(bundle.hosts[2].port?.value)             // пустая строка
        XCTAssertEqual(bundle.hosts[0].password, "pa$$word-ü")
        XCTAssertEqual(bundle.keys[0].priv.hasPrefix("-----BEGIN FAKE KEY-----"), true)
        XCTAssertEqual(bundle.rules[0].srcPort?.value, 5432)
    }

    func testMergeFromNodeBundle() throws {
        let fx = try fixture()
        let data = try JSONSerialization.data(withJSONObject: fx["bundle"] as! NSDictionary)
        let bundle = try JSONDecoder().decode(WireBundle.self, from: data)

        let secrets = MemorySecrets()
        var local = Snapshot()
        local.known["203.0.113.7:22"] = "SHA256:LOCAL"
        local.hosts = [Host(id: "h1", name: "old", host: "x", port: nil, user: "u")]
        secrets.set("host:h2", "keep-me")

        let (snap, report) = try SyncMerge.apply(bundle, to: local, secrets: secrets)
        XCTAssertEqual(snap.hosts.count, 3)
        XCTAssertEqual(snap.hosts[0].name, "vps")                       // совпало по id: заменено
        XCTAssertEqual(snap.hosts[0].port, 22)
        XCTAssertNil(snap.hosts[2].port)
        XCTAssertEqual(secrets.get("host:h1"), "pa$$word-ü")
        XCTAssertEqual(secrets.get("host:h2"), "keep-me")               // в пакете нет пароля: локальный остался
        XCTAssertEqual(secrets.get("keypass:k1"), "pp")
        XCTAssertEqual(snap.known["203.0.113.7:22"], "SHA256:LOCAL")    // локальный отпечаток не перезаписан
        XCTAssertEqual(report.hosts, Counts(added: 2, updated: 1))
        XCTAssertEqual(report.knownConflicts, 1)
        XCTAssertEqual(snap.snippets.count, 2)

        // Пробное применение не трогает хранилище секретов
        let dry = MemorySecrets()
        _ = try SyncMerge.apply(bundle, to: Snapshot(), secrets: dry)
        XCTAssertEqual(dry.get("host:h1"), "pa$$word-ü")
    }

    func testBadVersionRejected() {
        let b = WireBundle(v: 2, created: nil, hosts: [], keys: [], snippets: [], rules: [], known: [:])
        XCTAssertThrowsError(try SyncMerge.apply(b, to: Snapshot(), secrets: MemorySecrets()))
    }

    // Круг через транспорт в памяти: iOS → iOS, и экспорт даёт то, что принимает слияние
    func testSendReceiveRoundTrip() async throws {
        let secrets = MemorySecrets()
        var snap = Snapshot()
        snap.hosts = [Host(id: "a", name: "A", host: "h", port: 2200, user: "u", keyId: "k", group: "G")]
        snap.keys = [KeyMeta(id: "k", name: "key", type: "ssh-ed25519", pub: "pub")]
        snap.known = ["h:2200": "SHA256:x"]
        secrets.set("host:a", "pw")
        secrets.set("key:k", "PRIVATE")

        let (bundle, info) = SyncMerge.export(snap, secrets: secrets)
        XCTAssertEqual(info.hosts, 1)
        XCTAssertEqual(info.keys, 1)

        let transport = MemoryTransport()
        let phrase = try await SyncClient.send(bundle, transport: transport)
        XCTAssertEqual(phrase.split(separator: "-").count, 8)

        let got = try await SyncClient.receive(phrase: phrase, transport: transport, tries: 1, delaySeconds: 0)
        let target = MemorySecrets()
        let (out, _) = try SyncMerge.apply(got, to: Snapshot(), secrets: target)
        XCTAssertEqual(out, snap)
        XCTAssertEqual(target.get("host:a"), "pw")
        XCTAssertEqual(target.get("key:k"), "PRIVATE")

        do {
            _ = try await SyncClient.receive(phrase: Phrase.words(from: Phrase.newEntropy()).joined(separator: " "),
                                             transport: transport, tries: 1, delaySeconds: 0)
            XCTFail("чужая фраза ничего не должна найти")
        } catch {}
    }
}

final class MemoryTransport: SyncTransport {
    var topics: [String: [SyncEvent]] = [:]

    func put(topic: String, messages: [String]) async throws {
        for m in messages { topics[topic, default: []].append(SyncEvent(time: 1, message: m)) }
    }

    func get(topic: String) async throws -> [SyncEvent] {
        return topics[topic] ?? []
    }
}
